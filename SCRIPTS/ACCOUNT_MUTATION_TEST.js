import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { getCurrentUserFull, buyItem, sellCurrentUserOre, setPetMode, updateCurrentUserProgress,
  loadSkylabFromShip, chargeShipUpgradesAutomatically, craftCurrentUserRecipe, completeCurrentUserGalaxyGate,
  saveUser, saveHangarLoadout, saveCurrentUserDroneFits, getDroneFit, normalizeEternalGateState } from "../SRC/CORE/ACCOUNT.js";
import { createDrone } from '../DRONE/DRONE_TYPES.js';
import { GALAXY_GATE_DEFINITIONS, getGalaxySpinCreditCost, normalizeGalaxyGateState, setGalaxyEventForced } from "../SRC/CORE/GALAXY_GATES.js";

// Event du dimanche (spin -25 %, récompense finale x2) : heure fixée, mode
// test du jeu coupé. 1er novembre 2026 = dimanche (heure de Paris = UTC+1).
setGalaxyEventForced(false);
const MONDAY = Date.UTC(2026, 10, 2, 11);
const SUNDAY = Date.UTC(2026, 10, 1, 11);
import { GALAXY_GATE_DRONE_DESIGN_DROPS } from '../SRC/CORE/GALAXY_GATES.js';
import { CATALOG } from "../SRC/CORE/CATALOG.js";
import { EXTRA_PET_FUEL_THRESHOLD, EXTRA_PET_FUEL_BUY } from "../SRC/DATA/SHIP_EXTRAS.js";
import { ORE_SELL_PRICES } from "../SRC/DATA/RESOURCES.js";
import { battlepassObjectives, normalizeBattlepassState } from "../QUEST/BATTLEPASS.js";
// Objectifs du passe de la saison en cours (Halloween ou Hiver Éternel) :
// les tests de sauvegarde ne dépendent pas de la date du jour.
const passKill = (n) => battlepassObjectives().find((o) => o.id.endsWith(`_kill_${n}`)).id;
const K1 = passKill(1), K7 = passKill(7);


for (const key of ["localStorage", "window", "CustomEvent"]) {
  Object.defineProperty(globalThis, key, { value: undefined, writable: true, configurable: true });
}
const engine = readFileSync(new URL("../SRC/CORE/ORBIT_ENGINE.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
function engineFunction(name) {
  const start = engine.indexOf(`function ${name}(`);
  const end = start + engine.slice(start).search(/^}$/m);
  assert.ok(start >= 0 && end > start, name);
  return engine.slice(start, end + 1);
}

test("Eternal : le checkpoint de run et les kills par type survivent a la normalisation", () => {
  const restored = normalizeEternalGateState({
    deployed: true, inRun: true, loopsDone: 1, wave: 5,
    waveKills: { wave: 5, killed: 7, byType: { npc_Mordon_eternal: 7 } },
  });
  assert.equal(restored.inRun, true);
  assert.equal(restored.wave, 5);
  assert.deepEqual(restored.waveKills, {
    wave: 5, killed: 7, byType: { npc_Mordon_eternal: 7 },
  });
  assert.equal(normalizeEternalGateState({ deployed: true }).inRun, false,
    "une gate seulement posee ne force pas l'entree au boot");
});

function session(t) {
  const original = { schemaVersion: 4, id: `mutation-test-${t.name}`, pseudo: "MutationTest", email: "mutation@example.test",
    ship: "goliath", credits: 100_000_000, ammoActive: "x4", ammo: { x3: 100, x4: 100 }, rockets: { plt2026: 20 },
    inventory: { ships: ["goliath"], resources: { prometium: 100 } },
    hangars: [{ id: "h1", shipId: "goliath", active: true, activeConfig: 1, fits: { "1": {}, "2": {} } }],
    pet: { owned: true, active: true, fuel: 100, exp: 0, hp: 1000, sh: 0 },
  };
  const storage = new Map([["orbit_users", JSON.stringify([original])],
    ["orbit_current_user", JSON.stringify({ id: original.id, pseudo: original.pseudo, email: original.email })]]);
  t.mock.property(globalThis, "localStorage", { getItem: k => storage.get(k) ?? null,
    setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k) });
  const win = new EventTarget(); win.__CURRENT_MAP_ID__ = "1-1";
  t.mock.property(globalThis, "window", win);
  class Custom extends Event { constructor(type, options = {}) { super(type); this.detail = options.detail; } }
  t.mock.property(globalThis, "CustomEvent", Custom);
  const loaded = getCurrentUserFull();
  loaded.inventory.resources.prometium += 50;
  loaded.pet.hp = 5000; loaded.pet.fuel = 93;
  const ctx = vm.createContext({ started: true, window: win, CustomEvent: Custom,
    account: { user: loaded, dirty: true, saveCd: 15 },
    player: { credits: original.credits + 12_500, ammo: { active: "x4", x3: 80, x4: 80 }, rockets: { plt2026: 18 },
      x: 1500, y: 1500, dead: false },
    getCurrentUserFull, updateCurrentUserProgress, SESSION_HANGAR_ID: "h1", questState: loaded.quests,
    hangarLocationTransferPending: () => false, savedHpPct: () => 1, savedShPct: () => 0,
    AMMO: { x1: {}, x3: {}, x4: {} }, ROCKET_IDS: ["plt2026"], ROCKET_TYPES: { plt2026: {}, eco10: {} },
    ammoCount: key => ctx.player.ammo[key] || 0, phoneAutoOverride: () => null,
  });
  vm.runInContext(["sanitizeRocketsForSave", "saveProgressNowMeasured", "syncPlayerStocksFromAccount"].map(engineFunction).join("\n"), ctx);
  let flushes = 0;
  win.addEventListener("orbit:account-before-mutation", () => {
    if (ctx.account.dirty) { flushes++; ctx.saveProgressNowMeasured(); }
  });
  win.addEventListener("orbit:user-updated", e => {
    if (e.detail?.source === "progress") return;
    const fresh = getCurrentUserFull();
    ctx.player.credits = fresh.credits; ctx.syncPlayerStocksFromAccount(fresh); ctx.account.user = fresh;
  });
  return { ctx, original, flushes: () => flushes };
}

test("la sauvegarde réelle du moteur conserve le passe après remplacement du compte", t => {
  const { ctx } = session(t);
  ctx.account.user.battlepass = normalizeBattlepassState(null);
  ctx.account.user.battlepass.progress[K7] = 321;
  ctx.account.user.battlepass.claimed.push(K1);
  ctx.saveProgressNowMeasured();
  const saved = getCurrentUserFull();
  assert.equal(saved.battlepass.progress[K7], 321);
  assert.deepEqual(saved.battlepass.claimed, [K1]);
  // Un ancien patch ne doit pas faire reculer la progression persistée.
  const stale = normalizeBattlepassState(null);
  stale.progress[K7] = 20;
  const result = updateCurrentUserProgress({ credits: saved.credits, battlepass: stale });
  assert.equal(result.user.battlepass.progress[K7], 321);
  assert.deepEqual(result.user.battlepass.claimed, [K1]);
});

test("achat d'essence : conserve gains, tirs, minerais et réparation PET avant l'autosave", t => {
  const { ctx, original, flushes } = session(t);
  const result = buyItem("pet_fuel", 100); assert.equal(result.ok, true);
  assert.equal(result.user.credits, original.credits + 12_500 - result.totalPrice);
  assert.equal(result.user.pet.fuel, 193); assert.equal(result.user.pet.hp, 5000);
  assert.equal(result.user.inventory.resources.prometium, 150);
  assert.equal(result.user.ammo.x4, 80); assert.equal(result.user.rockets.plt2026, 18);
  assert.equal(flushes(), 1);
  ctx.saveProgressNowMeasured();
  assert.equal(getCurrentUserFull().credits, result.user.credits);
});

test("vente de minerais : vend aussi la collecte récente sans perdre les crédits", t => {
  const { ctx, original } = session(t);
  const result = sellCurrentUserOre("prometium"); assert.equal(result.ok, true);
  assert.equal(result.gained, 150 * ORE_SELL_PRICES.prometium);
  assert.equal(result.user.credits, original.credits + 12_500 + result.gained);
  ctx.saveProgressNowMeasured();
  assert.equal(getCurrentUserFull().inventory.resources.prometium || 0, 0);
});

test("achat de munitions après des tirs : le prochain save garde tout le nouveau stock", t => {
  const { ctx } = session(t);
  const item = Object.values(CATALOG).flat().find(i => Number(i?.give?.ammo?.x3) > 0);
  assert.ok(item);
  const result = buyItem(item.id, 1); assert.equal(result.ok, true);
  assert.ok(result.user.ammo.x3 > 80);
  assert.equal(ctx.player.ammo.x3, result.user.ammo.x3);
  ctx.saveProgressNowMeasured();
  assert.equal(getCurrentUserFull().ammo.x3, result.user.ammo.x3);
});

test("changer une sélection ou un mode PET conserve les consommations et les soins", t => {
  const { ctx, original } = session(t);
  assert.equal(updateCurrentUserProgress({ ammoActive: "x1" }).ok, true);
  let user = getCurrentUserFull();
  assert.equal(user.credits, original.credits + 12_500); assert.equal(user.ammo.x4, 80);
  assert.equal(user.pet.hp, 5000); assert.equal(user.pet.fuel, 93);
  const result = setPetMode("passive"); assert.equal(result.ok, true);
  ctx.saveProgressNowMeasured(); user = getCurrentUserFull();
  assert.equal(user.ammoActive, "x1"); assert.equal(user.pet.hp, 5000);
});

test("transport Skylab : n'efface pas les ressources encore présentes dans le moteur", t => {
  const { ctx, original } = session(t);
  const result = loadSkylabFromShip({ prometium: 40 }); assert.equal(result.ok, true);
  assert.equal(result.user.inventory.resources.prometium, 110);
  assert.equal(result.user.credits, original.credits + 12_500);
  ctx.saveProgressNowMeasured(); assert.equal(getCurrentUserFull().inventory.resources.prometium, 110);
});

test("les simples lectures du compte ne déclenchent pas de sauvegarde de combat", t => {
  const { flushes } = session(t);
  getCurrentUserFull(); getCurrentUserFull(); assert.equal(flushes(), 0);
});

test("cinq packs de Seprom restent en soute apres le craft et l'autosave", t => {
  const { ctx, original } = session(t);
  Object.assign(ctx.account.user.inventory.resources, { rinusk: 6250, blacklight_trace: 1250 });
  const result = craftCurrentUserRecipe("craft_seprom_5000", 5);
  assert.equal(result.ok, true);
  assert.equal(result.user.inventory.resources.seprom, 25000);
  assert.equal(result.user.inventory.resources.rinusk || 0, 0);
  assert.equal(result.user.inventory.resources.blacklight_trace || 0, 0);
  assert.equal(result.user.credits, original.credits + 12500 - 50000000);
  assert.equal(ctx.account.user.inventory.resources.seprom, 25000);
  ctx.saveProgressNowMeasured();
  assert.equal(getCurrentUserFull().inventory.resources.seprom, 25000);
});

test("le chargement automatique partage le minerai sans perdre les gains et consommations en cours", t => {
  const { ctx, original, flushes } = session(t);
  ctx.account.user.inventory.resources.seprom = 501;
  const result = chargeShipUpgradesAutomatically({ laser: 'seprom', rocket: 'seprom', shield: 'seprom', speed: 'seprom' });
  assert.equal(result.consumed, 501);
  assert.equal(flushes(), 1, 'une seule preparation pour les trois slots compatibles');
  for (const slot of ['laser', 'rocket', 'shield']) assert.equal(result.user.upgrades[slot].stock, 1670);
  assert.equal(result.user.upgrades.speed?.stock || 0, 0);
  assert.equal(result.user.inventory.resources.seprom || 0, 0);
  assert.equal(result.user.credits, original.credits + 12500);
  assert.equal(result.user.ammo.x4, 80); assert.equal(result.user.rockets.plt2026, 18);
  ctx.saveProgressNowMeasured();
  const saved = getCurrentUserFull();
  assert.equal(saved.upgrades.laser.stock, 1670);
  assert.equal(saved.inventory.resources.seprom || 0, 0);
});

test("consommer l'essence PET ne recharge pas un ancien compte et ne retire pas les soins", t => {
  const { ctx } = session(t);
  Object.assign(ctx, { petState: { fuelTickT: 0, fuelRest: 0 }, PET_FUEL_TICK_SEC: 2, PET_FUEL_ONESHOT: 3,
    petFuelTickCost: () => 1, petFuelEcoMult: () => 1, noteNetPetFuelConsumed() {},
    EXTRA_PET_FUEL_THRESHOLD, EXTRA_PET_FUEL_BUY, hasShipExtra: () => false,
    markProgressDirty: () => { ctx.account.dirty = true; } });
  vm.runInContext(["tickPetFuel", "consumePetOneshotFuel"].map(engineFunction).join("\n"), ctx);
  ctx.tickPetFuel(2);
  assert.equal(ctx.account.user.pet.hp, 5000); assert.equal(ctx.account.user.pet.fuel, 92);
  const result = ctx.consumePetOneshotFuel(ctx.account.user.pet, ctx.account.user);
  assert.equal(result.ok, true); assert.equal(result.have, 89);
  assert.equal(ctx.account.user.inventory.resources.prometium, 150);
  ctx.saveProgressNowMeasured();
  const saved = getCurrentUserFull();
  assert.equal(saved.pet.hp, 5000); assert.equal(saved.pet.fuel, 89);
  assert.equal(saved.inventory.resources.prometium, 150);
});

test("la synchronisation applique aussi une diminution du stock et revient sur x1 si épuisé", () => {
  const ctx = vm.createContext({ player: { ammo: { active: "x4", x4: 100 }, rockets: { plt2026: 20 } },
    AMMO: { x1: {}, x4: {} }, ROCKET_IDS: ["plt2026"], ROCKET_TYPES: { plt2026: {}, eco10: {} },
    ammoCount: key => ctx.player.ammo[key] || 0, phoneAutoOverride: () => null });
  vm.runInContext(engineFunction("syncPlayerStocksFromAccount"), ctx);
  ctx.syncPlayerStocksFromAccount({ ammoActive: "x4", ammo: { x4: 0 }, rockets: { plt2026: 2 } });
  assert.equal(ctx.player.ammo.x4, 0); assert.equal(ctx.player.ammo.active, "x1");
  assert.equal(ctx.player.rockets.plt2026, 2);
});

test('Kronos : progression par source sauvegardee et aucune piece sur une completion repetee', t => {
  const { ctx } = session(t);
  const user = ctx.account.user;
  user.galaxyGates = normalizeGalaxyGateState({ active: 'alpha' });
  const result = completeCurrentUserGalaxyGate('alpha', user, { deferReward: true, now: MONDAY });
  assert.equal(result.ok, true);
  assert.equal(result.user.galaxyGates.kronosParts.alpha, 1);
  assert.equal(getCurrentUserFull().galaxyGates.kronosParts.alpha, 1);
  assert.equal(getCurrentUserFull().galaxyGates.parts.kronos, 1);
  assert.equal(completeCurrentUserGalaxyGate('alpha', result.user).ok, false);
  assert.equal(getCurrentUserFull().galaxyGates.kronosParts.alpha, 1);
});

test("event du dimanche : spin -25 % de 00:01 à 23:59 (heure de Paris), lundi plein tarif", () => {
  assert.equal(getGalaxySpinCreditCost(SUNDAY), 93750);
  assert.equal(getGalaxySpinCreditCost(MONDAY), 125000);
  assert.equal(getGalaxySpinCreditCost(Date.UTC(2026, 9, 31, 23, 0, 30)), 125000, "dimanche 00:00 : pas encore");
  assert.equal(getGalaxySpinCreditCost(Date.UTC(2026, 10, 1, 22, 59, 30)), 93750, "dimanche 23:59 : encore");
});

for (const gateId of ["zeta", "kronos"]) {
  test(`event du dimanche : ${gateId}, récompense finale ${gateId === "kronos" ? "normale (Kronos exclue)" : "x2 sauf crédits"}`, t => {
    const { ctx } = session(t);
    const user = ctx.account.user;
    user.boosters = {};
    user.galaxyGates = normalizeGalaxyGateState({ active: gateId });
    const base = GALAXY_GATE_DEFINITIONS[gateId].completion;
    const factor = gateId === "kronos" ? 1 : 2;
    const result = completeCurrentUserGalaxyGate(gateId, user, { deferReward: true, now: SUNDAY, rng: () => 0 });
    assert.equal(result.ok, true);
    assert.equal(result.reward.credits, base.credits, "crédits jamais doublés");
    for (const key of ["exp", "honor", "x4", "xenomit"]) assert.equal(result.reward[key], base[key] * factor, key);
    assert.equal(result.reward.energy || 0, (base.energy || 0) * factor);
    // Minerais tirés (rng = 0 : minimum de la fourchette) puis doublés.
    for (const [id, amount] of Object.entries(base.resources)) assert.equal(result.reward.resources[id], (Array.isArray(amount) ? amount[0] : amount) * factor, id);
    if (gateId === "zeta") assert.equal(result.reward.droneDesign.amount, 2, "design tiré : x2");
  });
}

for (const gate of Object.values(GALAXY_GATE_DEFINITIONS)) for (const deferred of [false, true]) {
  test(`${gate.id} : Xénomit et minerais de fin, gain ${deferred ? 'différé' : 'immédiat'} et unique`, t => {
    const { ctx } = session(t);
    ctx.account.dirty = false;
    const user = ctx.account.user;
    user.inventory.resources = { prometium: 3000, xenomit: 17, kyhalon: 11, tetrathrin: 12, bifenon: 13, schism: 14, diametrion: 15 };
    user.galaxyGates = normalizeGalaxyGateState({ active: gate.id, energy: 17 });
    const before = { credits: user.credits, exp: user.stats.exp, honor: user.stats.honor, x4: user.ammo.x4 };
    const result = completeCurrentUserGalaxyGate(gate.id, user, { deferReward: deferred, now: MONDAY });
    const xenomit = gate.completion.xenomit || 0;
    assert.equal(result.ok, true, gate.id);
    const energy = gate.completion.energy || 0;
    assert.equal(result.reward.energy || 0, energy);
    assert.equal(result.user.galaxyGates.energy, 17 + (deferred ? 0 : energy));
    assert.equal(getCurrentUserFull().galaxyGates.energy, 17 + (deferred ? 0 : energy), 'energies sauvegardees');
    for (const key of ['credits', 'exp', 'honor', 'x4']) {
      const after = key === 'exp' || key === 'honor' ? result.user.stats[key] : key === 'x4' ? result.user.ammo.x4 : result.user.credits;
      assert.equal(after, (before[key] || 0) + (deferred ? 0 : gate.completion[key]), key + ': gain de base applique une fois');
    }
    assert.equal(result.reward.xenomit, xenomit, gate.id);
    assert.equal(result.user.inventory.resources.xenomit, 17 + (deferred ? 0 : xenomit), gate.id);
    assert.equal(result.user.inventory.resources.prometium, 3000);
    assert.equal(getCurrentUserFull().inventory.resources.xenomit, 17 + (deferred ? 0 : xenomit), 'gain sauvegardé');
    for (const [id, initial] of [['kyhalon', 11], ['tetrathrin', 12], ['bifenon', 13], ['schism', 14], ['diametrion', 15]]) {
      // Fourchette [min, max] tirée une fois, ou montant fixe ; absent = rien.
      const value = gate.completion.resources?.[id];
      const amount = result.reward.resources[id] || 0;
      const [min, max] = value == null ? [0, 0] : Array.isArray(value) ? value : [value, value];
      assert.ok(Number.isInteger(amount) && amount >= min && amount <= max, `${gate.id} : ${id} = ${amount} hors de [${min}, ${max}]`);
      assert.equal(result.user.inventory.resources[id], initial + (deferred ? 0 : amount));
      assert.equal(getCurrentUserFull().inventory.resources[id], initial + (deferred ? 0 : amount));
    }
    assert.equal(completeCurrentUserGalaxyGate(gate.id, result.user).ok, false, 'pas de récompense répétée');
    assert.equal(getCurrentUserFull().galaxyGates.energy, 17 + (deferred ? 0 : energy), 'pas de double gain energie');
    assert.equal(getCurrentUserFull().inventory.resources.xenomit, 17 + (deferred ? 0 : xenomit));
    for (const [id, initial] of [['kyhalon', 11], ['tetrathrin', 12], ['bifenon', 13], ['schism', 14], ['diametrion', 15]]) {
      assert.equal(getCurrentUserFull().inventory.resources[id], initial + (deferred ? 0 : result.reward.resources[id] || 0));
    }
  });
}

for (const deferred of [false, true]) for (const roll of [0.499, 0.5]) {
  test(`Epsilon : Anchorlock, tirage ${roll}, gain ${deferred ? 'differe' : 'immediat'} sauvegarde une seule fois`, t => {
    const { ctx } = session(t);
    const user = ctx.account.user;
    user.galaxyGates = normalizeGalaxyGateState({ active: 'epsilon' });
    user.inventory.counts.laser_lf5al = 2;
    let draws = 0;
    const result = completeCurrentUserGalaxyGate('epsilon', user, { deferReward: deferred, now: MONDAY, rng: () => { draws++; return roll; } });
    const amount = roll < 0.5 ? 1 : 0;
    assert.equal(result.ok, true);
    // Un tirage par minerai en fourchette, puis un seul pour l'Anchorlock.
    const oreDraws = Object.values(GALAXY_GATE_DEFINITIONS.epsilon.completion.resources).filter(Array.isArray).length;
    assert.equal(draws, oreDraws + 1);
    assert.deepEqual(result.reward.equipment, { itemId: 'laser_lf5al', amount });
    assert.equal(result.user.inventory.counts.laser_lf5al, 2 + (deferred ? 0 : amount));
    assert.equal(getCurrentUserFull().inventory.counts.laser_lf5al, 2 + (deferred ? 0 : amount));
    assert.equal(completeCurrentUserGalaxyGate('epsilon', result.user, { rng: () => { throw new Error('pas de seconde recompense'); } }).ok, false);
    assert.equal(getCurrentUserFull().inventory.counts.laser_lf5al, 2 + (deferred ? 0 : amount));
  });
}

test('Anchorlock : achat en boutique refuse sans retirer les lasers deja possedes', t => {
  const { ctx } = session(t);
  const user = ctx.account.user;
  user.inventory.counts.laser_lf5al = 3;
  saveUser(user);
  const credits = user.credits;
  assert.equal(buyItem('laser_lf5al').ok, false);
  assert.equal(getCurrentUserFull().credits, credits);
  assert.equal(getCurrentUserFull().inventory.counts.laser_lf5al, 3);
});

for (const [gateId, drop] of Object.entries(GALAXY_GATE_DRONE_DESIGN_DROPS)) for (const deferred of [false, true]) for (const roll of [0, 0.99]) {
  test(`${gateId} : design, tirage ${roll}, gain ${deferred ? 'differe' : 'immediat'}, stock unique`, t => {
    const { ctx } = session(t); ctx.account.dirty = false;
    const user = ctx.account.user;
    user.galaxyGates = normalizeGalaxyGateState({ active: gateId });
    user.inventory.counts[drop.itemId] = 4;
    const result = completeCurrentUserGalaxyGate(gateId, user, { deferReward: deferred, now: MONDAY, rng: () => roll });
    const amount = roll < drop.chance ? 1 : 0;
    assert.equal(result.ok, true);
    assert.deepEqual(result.reward.droneDesign, { itemId: drop.itemId, amount });
    assert.equal(result.user.inventory.counts[drop.itemId], 4 + (deferred ? 0 : amount));
    assert.equal(getCurrentUserFull().inventory.counts[drop.itemId], 4 + (deferred ? 0 : amount));
    assert.equal(completeCurrentUserGalaxyGate(gateId, result.user, { rng: () => { throw new Error('une gate deja terminee ne relance pas le tirage'); } }).ok, false);
    assert.equal(getCurrentUserFull().inventory.counts[drop.itemId], 4 + (deferred ? 0 : amount));
  });
}

test('designs drones : sauvegarde atomique, manque de stock et transfert sans duplication', t => {
  const { ctx } = session(t); ctx.account.dirty = false;
  const u = ctx.account.user;
  u.drones.items = [createDrone('iris', 'd1'), createDrone('apis', 'd2'), createDrone('zeus', 'd3')];
  u.inventory.counts.drone_design_admin = 2;
  saveUser(u, { source: 'progress' });
  const ship = getCurrentUserFull().hangars[0].fits['1'];
  const fit = { equipment: [null, null], ability: 'drone_design_admin' };
  assert.equal(saveHangarLoadout('h1', { ship, drones: { d1: fit, d2: fit } }, 1).ok, true);
  assert.equal(getDroneFit(getCurrentUserFull().drones.items[0], 'h1', 1).ability, 'drone_design_admin');
  assert.equal(getDroneFit(getCurrentUserFull().drones.items[0], 'h1', 2).ability, null);
  const before = structuredClone(getCurrentUserFull().drones);
  assert.equal(saveHangarLoadout('h1', { ship, drones: { d3: fit } }, 1).ok, false);
  assert.deepEqual(getCurrentUserFull().drones, before, 'pas de modification partielle quand le stock manque');
  assert.equal(saveCurrentUserDroneFits([
    { droneId: 'd1', hangarId: 'h1', configNo: 1, fit: { ...fit, ability: null } },
    { droneId: 'd3', hangarId: 'h1', configNo: 1, fit },
  ]).ok, true);
  const stored = getCurrentUserFull();
  assert.equal(getDroneFit(stored.drones.items[0], 'h1', 1).ability, null);
  assert.equal(getDroneFit(stored.drones.items[2], 'h1', 1).ability, 'drone_design_admin');
  assert.equal(stored.inventory.counts.drone_design_admin, 2);
});

test('designs drones legacy : migration du stock une seule fois et aliases conserves', t => {
  const { ctx } = session(t); ctx.account.dirty = false;
  const u = ctx.account.user;
  u.drones.designs = ['green', { name: 'Hermes', quantity: 3 }];
  saveUser(u, { source: 'progress' });
  for (let i = 0; i < 3; i++) {
    const current = getCurrentUserFull();
    assert.equal(current.inventory.counts.drone_design_admin, 1);
    assert.equal(current.inventory.counts.drone_design_hermes, 3);
    assert.deepEqual(current.drones.designs, []);
    saveUser(current, { source: 'progress' });
  }
});
