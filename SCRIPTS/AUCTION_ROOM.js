// SCRIPTS/AUCTION_ROOM.js — Enchères PARTAGÉES (comme le tchat global).
// Lots canoniques identiques pour tous (même heure pile de Paris),
// mises en temps réel avec pseudos, règlement à :00.
// Persistance : SERVER_DATA/auction_state.json (mises du cycle en cours).
// Les crédits restent gérés côté client (comme avant) ; le serveur tranche
// l'ordre des mises (montant mini + horodatage) et désigne le gagnant.

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  AUCTION_ACTIVE_LOTS,
  auctionMinNextBid,
  buildHourlyLots,
  parisHourEndMs,
  parisHourSeed,
} from "../SRC/DATA/AUCTION.js";
import { CATALOG } from "../SRC/CORE/CATALOG.js";

const STATE_FILE = process.env.ORBIT_AUCTION_FILE || join(process.env.ORBIT_DATA_DIR || "SERVER_DATA", "auction_state.json");
const MAX_BID = 1000000000000; // 1e12 : garde-fou montants absurdes
const RECENT_KEPT = 8; // mises mémorisées par lot ("qui a parié")
const RECENT_SENT = 5; // pseudos récents envoyés aux clients
const BID_THROTTLE_MS = 800; // 1 mise / 800 ms / joueur (comme le tchat)
const BID_MINUTE_MAX = 60; // 60 mises / min / joueur

let cycle = 0;
let lotsMeta = []; // [{ key, catalogId, name, icon, shopPrice, qty, packQty, kind, droneType, formationId, ammoGive, rocketsGive, resourcesGive, noDiscount, startPrice, endsAt }]
let bids = new Map(); // key -> { topBid, topBidder, topBidderId, bids, recent: [{ pseudo, amount, at }] }
const throttle = new Map(); // bidderId -> { last, stamps: [ms] }
// Dernier règlement (anti perte de gain) : si un client manque le broadcast
// auctionSettle (déconnexion à :00, inbox pleine, onglet en veille), le sync
// suivant le contient et le client peut quand même toucher son lot.
// Persisté comme les mises (reboot serveur sans perte).
// Lots vendus des dernières heures (heures entières, les plus récentes à la
// fin) : onglet « Dernières enchères », le même pour tous les joueurs. Sert
// aussi à livrer un gagnant resté hors ligne pendant plusieurs heures.
let history = []; // [{ cycle, key, name, icon, kind, qty, packQty, resourcesGive, winner, winnerId, amount, bids, bidders: [id] }]
let pendingRoll = null; // clôture faite, pas encore diffusée (voir pollAuctionCycle)
const HISTORY_CYCLES = 48;
const HISTORY_MAX = 200;
const BIDDERS_KEPT = 40; // enchérisseurs différents mémorisés par lot
const HOUR_MS = 60 * 60 * 1000;
let lastSettle = null; // { cycle, results: [{ key, name, winner, winnerId, amount, bids }], at }

function lotKeyOf(lot) {
  return String(lot?.catalogId || "");
}

function buildCycle(now) {
  const seed = parisHourSeed(now);
  const endsAt = parisHourEndMs(now);
  const fresh = buildHourlyLots(CATALOG, {}, now).slice(0, AUCTION_ACTIVE_LOTS);
  lotsMeta = fresh.map((lot) => ({
    key: lotKeyOf(lot),
    catalogId: String(lot.catalogId || ""),
    name: String(lot.name || lot.catalogId || "Lot"),
    icon: String(lot.icon || ""),
    shopPrice: Math.max(1, Math.floor(Number(lot.shopPrice) || 0)),
    qty: Math.max(1, Math.floor(Number(lot.qty) || 1)),
    packQty: Math.max(0, Math.floor(Number(lot.packQty) || 0)),
    kind: String(lot.kind || "catalog"),
    droneType: String(lot.droneType || ""),
    formationId: String(lot.formationId || ""),
    ammoGive: lot.ammoGive && typeof lot.ammoGive === "object" ? { ...lot.ammoGive } : null,
    rocketsGive: lot.rocketsGive && typeof lot.rocketsGive === "object" ? { ...lot.rocketsGive } : null,
    resourcesGive: lot.resourcesGive && typeof lot.resourcesGive === "object" ? { ...lot.resourcesGive } : null,
    noDiscount: lot.noDiscount === true,
    startPrice: Math.max(1, Math.floor(Number(lot.startPrice) || 0)),
    endsAt,
  }));
  cycle = seed;
  bids = new Map();
  for (const m of lotsMeta) {
    bids.set(m.key, { topBid: 0, topBidder: "", topBidderId: "", bids: 0, recent: [], bidders: [] });
  }
}

function persist() {
  try {
    mkdirSync(dirname(STATE_FILE), { recursive: true });
    const data = { cycle, bids: {}, lastSettle, history };
    for (const [key, b] of bids) {
      data.bids[key] = {
        topBid: b.topBid, topBidder: b.topBidder, topBidderId: b.topBidderId,
        bids: b.bids, recent: b.recent.slice(-RECENT_KEPT), bidders: b.bidders,
      };
    }
    writeFileSync(STATE_FILE, JSON.stringify(data), "utf8");
  } catch {}
}

function restore(now) {
  buildCycle(now);
  try {
    const raw = JSON.parse(readFileSync(STATE_FILE, "utf8") || "{}");
    // Dernier règlement : rejouable après reboot (clients non notifiés).
    try {
      const ls = raw?.lastSettle;
      if (ls && typeof ls === "object" && Number.isFinite(Number(ls.cycle)) && Array.isArray(ls.results)) {
        lastSettle = { cycle: Math.floor(Number(ls.cycle)), results: ls.results.filter((r) => r && typeof r === "object").slice(0, AUCTION_ACTIVE_LOTS + 4), at: Math.max(0, Number(ls.at) || 0) };
      }
    } catch {}
    history = Array.isArray(raw?.history) ? raw.history.filter((h) => h && typeof h === "object" && Number(h.cycle) > 0 && h.key).slice(-HISTORY_MAX) : [];
    const savedCycle = Math.floor(Number(raw?.cycle) || 0);
    // Serveur arrêté pendant la fin de l'heure : on reprend les lots de cette
    // heure-là, puis ensureCycle() la clôture normalement.
    if (savedCycle > 0 && savedCycle < cycle) buildCycle(savedCycle * HOUR_MS + 1000);
    if (savedCycle !== cycle) { buildCycle(now); return; }
    const saved = raw?.bids;
    if (!saved || typeof saved !== "object") return;
    for (const [key, b] of Object.entries(saved)) {
      const cur = bids.get(String(key));
      if (!cur || !b || typeof b !== "object") continue;
      const topBid = Math.max(0, Math.min(MAX_BID, Math.floor(Number(b.topBid) || 0)));
      if (topBid <= 0) continue;
      cur.topBid = topBid;
      cur.topBidder = String(b.topBidder || "Pilote").slice(0, 20);
      cur.topBidderId = String(b.topBidderId || "").slice(0, 64);
      cur.bids = Math.max(1, Math.floor(Number(b.bids) || 1));
      cur.recent = Array.isArray(b.recent) ? b.recent.filter((r) => r && typeof r === "object").slice(-RECENT_KEPT).map((r) => ({
        pseudo: String(r.pseudo || "Pilote").slice(0, 20),
        amount: Math.max(0, Math.min(MAX_BID, Math.floor(Number(r.amount) || 0))),
        at: Math.max(0, Number(r.at) || 0),
      })) : [];
      cur.bidders = Array.isArray(b.bidders) ? b.bidders.map((id) => String(id).slice(0, 64)).slice(-BIDDERS_KEPT) : [cur.topBidderId];
    }
  } catch {}
}

function serializeLot(meta) {
  const b = bids.get(meta.key) || { topBid: 0, topBidder: "", topBidderId: "", bids: 0, recent: [] };
  return {
    ...meta,
    topBid: b.topBid,
    topBidder: b.topBidder,
    topBidderId: b.topBidderId,
    bids: b.bids,
    recent: b.recent.slice(-RECENT_SENT),
  };
}

// Etat complet pour un nouveau venu (comme chatHistory).
// Inclut le dernier règlement (rattrapage si le settle :00 a été manqué).
// withHistory : ventes récentes jointes (arrivée d'un joueur, nouvelle heure).
export function getAuctionSync(nowMs = Date.now(), withHistory = false) {
  const now = Number(nowMs) || Date.now();
  ensureCycle(now);
  return {
    t: "auctionSync",
    cycle,
    endsAt: parisHourEndMs(now),
    lots: lotsMeta.map(serializeLot),
    lastSettle,
    ...(withHistory ? { history } : {}),
  };
}

// Mise : compte authentifié uniquement (identité stable, anti-usurpation).
// Retourne { status: "ok", update } ou { status: "reject", reason, lot }.
export function handleAuctionBid({ key, amount, cycle: bidCycle }, { id, pseudo, authed }, nowMs = Date.now()) {
  const now = Number(nowMs) || Date.now();
  ensureCycle(now);
  const k = String(key || "").slice(0, 64);
  const meta = lotsMeta.find((l) => l.key === k);
  if (!meta) return { status: "reject", reason: "Lot introuvable.", lot: null };
  // Mise partie juste avant l'heure pile mais arrivée après : elle visait le
  // lot précédent, pas le nouveau.
  if (Number(bidCycle) > 0 && Number(bidCycle) !== cycle) return { status: "reject", reason: "Enchère terminée.", lot: serializeLot(meta) };
  if (now >= Number(meta.endsAt) || 0) return { status: "reject", reason: "Enchère terminée.", lot: serializeLot(meta) };
  if (authed !== true || !String(id || "").startsWith("u_")) {
    return { status: "reject", reason: "Connecte-toi pour miser en ligne.", lot: serializeLot(meta) };
  }
  const bidderId = String(id).slice(0, 64);
  const who = String(pseudo || "Pilote").slice(0, 20);
  // Anti-spam (comme le tchat).
  const th = throttle.get(bidderId) || { last: 0, stamps: [] };
  th.stamps = th.stamps.filter((s) => now - s < 60000);
  if (now - th.last < BID_THROTTLE_MS || th.stamps.length >= BID_MINUTE_MAX) {
    throttle.set(bidderId, th);
    return { status: "reject", reason: "Doucement sur les mises…", lot: serializeLot(meta) };
  }
  const bid = Math.max(0, Math.floor(Number(amount) || 0));
  const b = bids.get(k);
  const minimum = auctionMinNextBid({ topBid: b.topBid, startPrice: meta.startPrice });
  if (!(bid >= minimum)) {
    throttle.set(bidderId, th);
    return { status: "reject", reason: `Mise minimale : ${minimum.toLocaleString("fr-FR")} crédits.`, lot: serializeLot(meta) };
  }
  if (bid > MAX_BID) {
    throttle.set(bidderId, th);
    return { status: "reject", reason: "Montant refusé.", lot: serializeLot(meta) };
  }
  th.last = now;
  th.stamps.push(now);
  throttle.set(bidderId, th);
  b.topBid = bid;
  b.topBidder = who;
  b.topBidderId = bidderId;
  b.bids += 1;
  b.recent.push({ pseudo: who, amount: bid, at: now });
  if (b.recent.length > RECENT_KEPT) b.recent.splice(0, b.recent.length - RECENT_KEPT);
  if (!b.bidders.includes(bidderId)) b.bidders.push(bidderId);
  if (b.bidders.length > BIDDERS_KEPT) b.bidders.shift();
  persist();
  return { status: "ok", update: { t: "auctionUpdate", lot: serializeLot(meta) } };
}

// Toute lecture ou mise passe par ici : si l'heure est finie, elle est
// d'abord CLÔTURÉE. Avant, une connexion ou une synchro arrivée entre :00 et
// la vérification suivante remettait les lots à zéro sans désigner personne.
function ensureCycle(now) {
  if (cycle === 0) restore(now);
  if (cycle !== parisHourSeed(now)) closeCycle(now);
}

// A appeler périodiquement : clôt le cycle à :00 pile (gagnants)
// puis ouvre le suivant. Retourne null ou { settle, sync } à diffuser.
export function pollAuctionCycle(nowMs = Date.now()) {
  const now = Number(nowMs) || Date.now();
  ensureCycle(now);
  if (!pendingRoll) return null;
  const settle = pendingRoll;
  pendingRoll = null;
  return { settle, sync: getAuctionSync(now, true) };
}

function closeCycle(now) {
  const results = lotsMeta.map((meta) => {
    const b = bids.get(meta.key) || { topBid: 0, topBidder: "", topBidderId: "", bids: 0 };
    return {
      key: meta.key,
      name: meta.name,
      winner: b.topBid > 0 ? b.topBidder : "",
      winnerId: b.topBid > 0 ? b.topBidderId : "",
      amount: b.topBid,
      bids: b.bids,
    };
  });
  const oldCycle = cycle;
  // Mémorise le règlement AVANT diffusion : rejouable via le sync suivant
  // si un client manque le broadcast (à :00 pile, déconnexion, inbox pleine).
  // Sans ça, un gagnant seul sur son lot mais déconnecté à :00 ne recevait
  // jamais l'item (le sync remboursait en "surenchère").
  const settleMsg = { t: "auctionSettle", cycle: oldCycle, results };
  lastSettle = { cycle: oldCycle, results, at: now };
  pendingRoll = settleMsg;
  for (const meta of lotsMeta) {
    const b = bids.get(meta.key);
    if (!(b?.topBid > 0)) continue;
    history.push({
      cycle: oldCycle, key: meta.key, name: meta.name, icon: meta.icon, kind: meta.kind,
      qty: meta.qty, packQty: meta.packQty, resourcesGive: meta.resourcesGive,
      winner: b.topBidder, winnerId: b.topBidderId, amount: b.topBid, bids: b.bids, bidders: b.bidders,
    });
  }
  // Toujours des heures entières : une heure coupée en deux ferait croire à
  // un joueur que son lot n'a pas été vendu.
  history = history.filter((h) => h.cycle > oldCycle - HISTORY_CYCLES);
  while (history.length > HISTORY_MAX) { const oldest = history[0].cycle; history = history.filter((h) => h.cycle !== oldest); }
  // Commit le rollover AVANT de reconstruire : si buildCycle leve (lot
  // corrompu...), on ne doit JAMAIS re-diffuser le meme settle au poll
  // suivant (= double attribution des gains chez les gagnants).
  cycle = parisHourSeed(now);
  try {
    buildCycle(now);
  } catch (err) {
    try { console.warn("[multi:auction] buildCycle en echec, lots vides pour ce cycle :", err?.message || err); } catch {}
    try {
      lotsMeta = [];
      bids = new Map();
      cycle = parisHourSeed(now);
    } catch {}
  }
  persist();
}

export function auctionRoomStatus() {
  let withBids = 0;
  for (const b of bids.values()) if (b.topBid > 0) withBids++;
  return { cycle, lots: lotsMeta.length, withBids };
}
