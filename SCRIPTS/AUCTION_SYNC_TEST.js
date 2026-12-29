import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auctionMinNextBid, buildHourlyLots, ownsAuctionLot, parisHourSeed, AUCTION_ACTIVE_LOTS, AUCTION_DURATION_MS } from "../SRC/DATA/AUCTION.js";

test("lots horaires : 33 lots fixes (23 + 10 Base de Combat), sans Xénocide, ticket dernier", () => {
  const item = (id, price = 1000000) => ({ id, name: id, icon: "", price, give: {} });
  const catalog = {
    ammo: [item("ammo_x2"), item("ammo_x3"), item("ammo_x4"), { ...item("ammo_x6"), give: { ammo: { x6: 1000 } } }, { ...item("ammo_abl"), give: { ammo: { abl: 1000 } } }],
    shields: [item("shd_sg3nb02")],
    gens: [item("spd_g3n7900")],
    lasers: [item("laser_lf2"), item("laser_lf3"), item("laser_lf4"), item("laser_lf5"), item("laser_lf6")],
    drones: [item("drone_iris")],
    rockets: [{ ...item("rocket_plt3030"), give: { rockets: { plt3030: 10 } } }, { ...item("rocket_plt2021"), give: { rockets: { plt2021: 10 } } }],
    boosters: [item("booster_ep"), item("booster_dmg"), item("booster_hp"), item("booster_shd")],
    ships: [item("ship_goliath"), item("ship_vengeance"), item("ship_leonov")],
    designs: [{ id: "design_x", name: "Design X", icon: "", price: 1000, design: { id: "design_x" } }],
    tickets: [item("ticket_module_reroll")],
  };
  const lots = buildHourlyLots(catalog, {}, Date.now(), () => 0.5);
  assert.equal(lots.length, 33, "33 lots fixes (23 + 10 Base de Combat)");
  assert.equal(lots.length, AUCTION_ACTIVE_LOTS, "cap = lots réels");
  assert.equal(lots.filter((l) => l.kind === "resources").length, 10, "10 lots Base de Combat");
  assert.ok(lots.every((l) => l.catalogId !== "laser_lf6"), "pas de Xénocide aux enchères");
  assert.ok(lots.some((l) => l.catalogId === "laser_lf5"), "LF-5 toujours là");
  assert.equal(lots[lots.length - 1].catalogId, "ticket_module_reroll", "ticket toujours dernier");
});

// --- Serveur : base temporaire, vrais comptes ---
const directory = mkdtempSync(join(tmpdir(), "orbit-auction-"));
process.env.ORBIT_DATA_DIR = directory;
process.env.ORBIT_AUCTION_FILE = join(directory, "auction_state.json");
const accounts = await import("./ACCOUNT_SERVER.js");
const room = await import("./AUCTION_ROOM.js");
const HOUR = AUCTION_DURATION_MS;
let now = Math.ceil(Date.now() / HOUR) * HOUR + 10 * 60000;
const START = 1_000_000_000;
const ids = {};
const account = (who) => accounts.auctionTransaction((tx) => structuredClone({ ...tx.user(ids[who]), inventory: { ...tx.user(ids[who]).inventory, shipModules: undefined } }));
const credits = (who) => account(who).credits;
const edit = (who, change) => accounts.auctionTransaction((tx) => { change(tx.user(ids[who])); tx.pay(ids[who], 0); });
const bid = (who, key, amount, cycle = parisHourSeed(now)) => {
  now += 1000;
  return room.handleAuctionBid({ key, amount, cycle }, { accountId: ids[who], pseudo: who }, now);
};

test("reprise des anciennes mises : tête gardée, dépassé remboursé, gagnant absent livré, une seule fois", async () => {
  for (const who of ["Alice", "Bob", "Chloe"]) {
    const made = await accounts.adminGenerateAccount({ pseudo: who, password: "test-password-123" });
    assert.equal(made.ok, true, made.error);
    ids[who] = String(made.id || made.accountId || accounts.findUserByPseudo(who).id).replace(/^u_/, "");
    edit(who, (data) => { data.credits = START; });
  }
  const cycle = parisHourSeed(now), lot = (c, key, myBid) => ({ id: `net_${c}_${key}`, catalogId: key, myBid });
  edit("Alice", (data) => { data.auction = { lots: [lot(cycle, "ammo_x2", 5000000)] }; });
  edit("Bob", (data) => { data.auction = { lots: [lot(cycle, "ammo_x2", 4000000)] }; });
  edit("Chloe", (data) => { data.auction = { settled: 0, lots: [lot(cycle - 3, "booster_ep", 700)] }; });
  writeFileSync(process.env.ORBIT_AUCTION_FILE, JSON.stringify({ cycle,
    bids: { ammo_x2: { topBid: 5000000, topBidder: "Alice", topBidderId: `u_${ids.Alice}`, bids: 2 } },
    history: [{ cycle: cycle - 3, key: "booster_ep", name: "Booster", winner: "Chloe", winnerId: `u_${ids.Chloe}`, amount: 700, qty: 10 }] }));
  const sync = room.getAuctionSync(now, true);
  assert.equal(sync.lots.find((l) => l.key === "ammo_x2").topBid, 5000000);
  assert.equal(credits("Alice"), START);
  assert.equal(credits("Bob"), START + 4000000);
  assert.equal(credits("Chloe"), START);
  const boosters = Object.values(account("Chloe").boosters.active);
  assert.ok(boosters.some((end) => end > Date.now() + 9 * HOUR), "10 h de booster livrées");
  for (const who of Object.keys(ids)) { assert.equal(account(who).auction, undefined); edit(who, (data) => { data.credits = START; }); }
});

test("mise débitée, surenchère remboursée, relance personnelle à la différence", () => {
  assert.equal(bid("Alice", "ammo_x3", 10000000).ok, true);
  assert.equal(credits("Alice"), START - 10000000);
  const raised = bid("Alice", "ammo_x3", 15000000);
  assert.equal(raised.user.credits, START - 15000000);
  assert.equal(bid("Bob", "ammo_x3", 20000000).ok, true);
  assert.equal(credits("Alice"), START);
  assert.equal(credits("Bob"), START - 20000000);
});

test("mises refusées : sans les crédits, trop basse, invalide, heure passée, lot possédé ; rien n'est débité", () => {
  const before = room.getAuctionSync(now).lots;
  assert.equal(bid("Alice", "ammo_x4", 999999999999).error, "Crédits insuffisants.");
  assert.match(bid("Alice", "ammo_x3", 20000001).error, /^Mise minimale/);
  for (const wrong of [NaN, -5, "abc", 1e300, null, 20000000.5]) assert.equal(bid("Alice", "ammo_x4", wrong).ok, false);
  assert.equal(bid("Alice", "ammo_x4", 9000000, parisHourSeed(now) - 1).error, "Enchère terminée.");
  assert.equal(bid("Alice", "rien", 9000000).error, "Lot introuvable.");
  edit("Alice", (data) => { data.inventory.ships.push("goliath"); });
  assert.equal(bid("Alice", "ship_goliath", 900000000).error, "Lot indisponible.");
  assert.equal(credits("Alice"), START);
  assert.deepEqual(room.getAuctionSync(now).lots, before);
});

test("heure pile : lots livrés par le serveur, une seule fois, lot déjà possédé remboursé", () => {
  assert.equal(bid("Chloe", "ship_vengeance", 400000000).ok, true);
  assert.equal(bid("Chloe", "station_core", 300000000).ok, true);
  assert.equal(bid("Alice", "ship_leonov", 500000000).ok, true);
  assert.equal(bid("Bob", "ammo_x6", 90000000).ok, true);
  edit("Alice", (data) => { data.inventory.ships.push("leonov"); });
  const x3 = account("Bob").ammo.x3 || 0, x6 = account("Bob").ammo.x6 || 0, core = account("Chloe").inventory.resources?.station_core || 0;
  now = (parisHourSeed(now) + 1) * HOUR + 1000;
  room.getAuctionSync(now); // une connexion à :00 pile ne fait rien perdre
  assert.equal(account("Bob").ammo.x3, x3 + 10000);
  assert.equal(account("Bob").ammo.x6, x6 + 2500);
  assert.ok(account("Chloe").inventory.ships.includes("vengeance"));
  assert.ok(account("Chloe").hangars.some((hangar) => hangar.shipId === "vengeance"));
  assert.equal(account("Chloe").inventory.resources.station_core, core + 1);
  assert.equal(credits("Alice"), START);
  assert.equal(credits("Chloe"), START - 700000000);
  const rolled = room.pollAuctionCycle(now + 3000);
  assert.equal(rolled.sold.length, 6);
  assert.equal(rolled.sync.history.find((h) => h.key === "ship_leonov").refunded, true);
  assert.equal(room.pollAuctionCycle(now + 8000), null);
  assert.equal(account("Bob").ammo.x3, x3 + 10000);
  assert.equal(accounts.loadAuctionState().cycle, parisHourSeed(now));
});

test("erreur pendant l'écriture : ni crédits ni mise modifiés", () => {
  const saved = accounts.loadAuctionState();
  assert.throws(() => accounts.auctionTransaction((tx) => { tx.pay(ids.Bob, -1000); tx.save({ cycle: 1 }); throw new Error("coupure"); }));
  assert.deepEqual(accounts.loadAuctionState(), saved);
  assert.equal(credits("Bob"), START - 20000000 - 90000000);
});

// --- Jeu : affichage de l'état du serveur ---
const source = readFileSync(new URL("../SRC/CORE/AUCTION_NET.js", import.meta.url), "utf8")
  .replace(/\r/g, "").replace(/^import [\s\S]*? from .*?;\n/gm, "").replace(/^export /gm, "");
function client(answer = {}, storage = new Map()) {
  const inbox = [], sent = []; let refreshes = 0;
  const api = vm.createContext({ Date, auctionMinNextBid, ownsAuctionLot, AUCTION_DURATION_MS, findCatalogItem: () => null,
    drainNetAuctionInbox: () => inbox.splice(0), netIsAuthed: () => true, netMyId: () => "u_moi",
    refreshNetUser: async () => { refreshes++; },
    apiAuctionBid: async (key, amount, cycle) => { sent.push({ key, amount, cycle }); return answer; },
    localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) },
  });
  vm.runInContext(source, api);
  const lot = (topBid = 0, id = "", topBidder = id) => ({ key: "ammo_x3", catalogId: "ammo_x3", name: "MCB-50", startPrice: 100, endsAt: Date.now() + 60000, topBid, topBidderId: id && `u_${id}`, topBidder });
  const message = (msg) => { inbox.push(msg); return api.pumpSharedAuction().events; };
  message({ t: "auctionState", cycle: 123, lots: [lot()], history: [] });
  return { api, sent, lot, message, refreshes: () => refreshes, lots: () => api.getAuctionLots() };
}

test("surenchère annoncée une fois et compte relu ; une mise plus ancienne est ignorée", () => {
  const c = client(), update = (...args) => c.message({ t: "auctionLot", cycle: 123, lot: c.lot(...args) });
  assert.equal(update(1000, "moi").length, 0);
  assert.equal(c.lots()[0].topBidder, "you"); assert.equal(c.lots()[0].myBid, 1000);
  assert.match(update(2500, "x", "Nova")[0].text, /Nova/);
  assert.equal(c.refreshes(), 1);
  assert.equal(update(1000, "moi").length, 0); assert.equal(c.lots()[0].topBid, 2500);
  assert.equal(c.message({ t: "auctionState", cycle: 123, lots: [c.lot(2500, "x", "Nova")] }).length, 0);
});

test("gain annoncé une seule fois, même au retour d'une absence", () => {
  const storage = new Map(), c = client({}, storage);
  const won = { cycle: 123, key: "ammo_x3", name: "MCB-50", winnerId: "u_moi", amount: 1000, bidders: ["u_moi"] };
  const state = { t: "auctionState", cycle: 128, lots: [c.lot()], history: [won] };
  assert.deepEqual([...c.message(state)].map((e) => e.type), ["won"]);
  assert.equal(c.message(state).length, 0);
  assert.equal(client({}, storage).message(state).length, 0);
  assert.equal(c.api.getAuctionHistory()[0].mine, "won");
});

test("mise envoyée avec son heure, refus transmis avec l'état réel du lot", async () => {
  const c = client(); const answer = client({ ok: false, error: "Crédits insuffisants.", lot: c.lot(700, "x", "Nova") });
  const out = await answer.api.placeSharedBid(answer.lots()[0].id, 500);
  assert.equal(out.error, "Crédits insuffisants."); assert.deepEqual({ ...answer.sent[0] }, { key: "ammo_x3", amount: 500, cycle: 123 });
  assert.equal(answer.lots()[0].topBid, 700);
  assert.match((await answer.api.placeSharedBid(answer.lots()[0].id, 500)).error, /^Mise minimale/);
});
