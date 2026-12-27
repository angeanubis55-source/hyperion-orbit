import { COLLECTABLE_PICKUP_HOLD_SEC, PET_GEAR_PICK_DELAY } from "../SRC/CORE/COLLECTION_TIMING.js";
import test from "node:test";
import assert from "node:assert/strict";
import { acMoveTake, acBucket, acPoolResize, acHealTake, acAuditWindow, acAuditScore, acRecordViolation, acRecordCollection } from "./ANTICHEAT.js";
import { combatProfile, validateCombatHit, syncDeclaredFormation, accountWithFormation } from "./COMBAT_PROFILE.js";
import { loadServerMaps, mapTransition, validArrival, reviveArrival } from "./MAP_RULES.js";
import { damageEnemyLayers } from "../COMBAT/COMBAT_RULES.js";
import { CATALOG } from "../SRC/CORE/CATALOG.js";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { GROUP_BOOSTER_BONUS } from "../SRC/DATA/BOOSTERS.js";
import { activeAbility } from "./ABILITY_RUNTIME.js";
import { syncDisarrayShield } from "./DISRUPTOR_RULES.js";

const items = Object.values(CATALOG).flat().filter(i => i && typeof i === "object");
const laser = items.find(i => i.module?.type === "laser" && !i.petOnly);
const shield = items.find(i => i.module?.type === "shield" && !i.petOnly);
const fixture = () => ({
  faction: "mmo", hangars: [{ id: "h1", shipId: "PhoenixBleu", active: true, activeConfig: 1,
    fits: { "1": { lasers: [laser.id], gens: [shield.id], extras: [], shipMods: [] },
      "2": { lasers: [], gens: [], extras: [], shipMods: [] } } }],
  inventory: { shipModules: [] }, drones: { items: [] }, rockets: { ric3: 2 },
});

test("des positions répétées ne débloquent pas un saut hors budget", t => {
  t.mock.method(console, "log", () => {});
  const state = { x: 0, y: 0, moveBuck: 0, moveBuckT: 10000 };
  for (let i = 0; i < 100; i++) assert.equal(acMoveTake(state, 100000, 0, 10000).accepted, false);
  assert.equal(acMoveTake(state, 100000, 0, 16000).accepted, false);
});

test("les rejets conservent la recharge et la vitesse vient du serveur", () => {
  const state = { x: 0, y: 0, moveSpeed: 400, moveBuck: 0, moveBuckT: 10000, vmax: 5000 };
  assert.equal(acMoveTake(state, 5000, 0, 10500).accepted, false);
  assert.equal(state.moveBuck, 200);
  assert.equal(acMoveTake(state, 400, 0, 11000).accepted, true);
  assert.equal(state.moveBuck, 0);
});

test("un déplacement normal et une rafale après un lag restent possibles", () => {
  const state = { x: 1000, y: 1000, moveSpeed: 500, moveBuck: 0, moveBuckT: 10000 };
  assert.equal(acMoveTake(state, 1050, 1000, 10100).accepted, true);
  assert.equal(acMoveTake(state, 2000, 1000, 12100).accepted, true);
});

test("des coordonnées non finies ne corrompent pas le budget", () => {
  const state = { x: 10, y: 20, moveBuck: 20, moveBuckT: 10000 };
  for (const x of [NaN, Infinity, -Infinity]) assert.equal(acMoveTake(state, x, 0, 10000).accepted, false);
  assert.equal(state.moveBuck, 20);
});

test("changer un maximum ne soigne pas et n'efface pas une mort", () => {
  const state = { _init: true, hpMax: 1000, shMax: 1000, hp: 1, sh: 0,
    pvpDead: true, dmgBlockUntil: 99999, healBudHp: 500, healBudSh: 500 };
  for (const max of [1001, 1000, 1001]) acPoolResize(state, max, 1000);
  assert.equal(state.hp, 1);
  assert.equal(state.sh, 0);
  assert.equal(state.pvpDead, true);
  state.hp = 0;
  acPoolResize(state, 2000, 2000);
  assert.equal(state.hp, 0);
});

test("la réparation ne dépasse jamais le budget ni le maximum", () => {
  const state = { budget: 30 };
  assert.equal(acHealTake(state, 50, 1000, 100, "budget"), 80);
  assert.equal(state.budget, 0);
  assert.equal(acHealTake(state, 80, 100, 100, "budget"), 80);
});

test("l'audit attend 10 secondes même pour le premier kill", () => {
  const a = { t: 10000, kills: 1, boxes: 0, dmg: 0, score: 0 };
  assert.equal(acAuditWindow(a, 10010), null);
  assert.equal(a.kills, 1);
  const r = acAuditWindow(a, 20000);
  assert.equal(r.rates.kills, 1);
  assert.equal(r.score, 0);
});

// Recolte maximale reelle sur 10 s : une box toutes les COLLECTABLE_PICKUP_HOLD_SEC
// pour le vaisseau, et pour chaque collecteur du PET au rythme de son gear.
const naturalCollections = (petCollectors = 0) => Math.floor(10 / COLLECTABLE_PICKUP_HOLD_SEC)
  + petCollectors * Math.floor(10 / Math.max(COLLECTABLE_PICKUP_HOLD_SEC, PET_GEAR_PICK_DELAY));

test("la recolte normale du vaisseau, du PET et de Triple barrage ne cumule aucun soupcon", () => {
  const cases = [
    { profile: { petOwned: false }, collections: naturalCollections(0) },
    { profile: { petOwned: true, petCollectors: 1 }, collections: Math.floor(naturalCollections(1) * 0.4) },
    { profile: { petOwned: true, petCollectors: 1 }, collections: naturalCollections(1) },
    { profile: { petOwned: true, petCollectors: 3 }, collections: naturalCollections(3) },
  ];
  for (const { profile, collections } of cases) {
    const audit = { t: 10000, score: 0 };
    for (let window = 0; window < 12; window++) {
      for (let i = 0; i < collections; i++) acRecordCollection(audit, profile);
      const result = acAuditWindow(audit, 20000 + window * 10000);
      assert.equal(result.score, 0);
      assert.equal(result.punish, false);
      assert.deepEqual(result.triggers, []);
      assert.equal(audit.boxes, 0);
      assert.equal(audit.boxLimit, 0);
    }
  }
});

test("des collectes hors cadence restent sanctionnees, meme avec un PET", () => {
  for (const profile of [{ petOwned: false }, { petOwned: true, petCollectors: 1 }, { petOwned: true, petCollectors: 3 }]) {
    const audit = { t: 10000, score: 0 };
    for (let window = 0; window < 2; window++) {
      for (let i = 0; i < 500; i++) acRecordCollection(audit, profile);
      const result = acAuditWindow(audit, 20000 + window * 10000);
      assert.equal(result.score, (window + 1) * 50);
      assert.ok(result.triggers.some(trigger => trigger.startsWith("boxes/10s")));
      assert.equal(result.punish, window === 1);
    }
  }
});

test("l'audit conserve les collecteurs de la fenetre sans les reporter sur la suivante", () => {
  const audit = { t: 10000, score: 0 };
  const withPet = naturalCollections(1);
  for (let i = 0; i < withPet; i++) acRecordCollection(audit, { petOwned: true, petCollectors: 1 });
  acRecordCollection(audit, { petOwned: false });
  assert.equal(acAuditWindow(audit, 20000).score, 0);
  for (let i = 0; i < withPet; i++) acRecordCollection(audit, { petOwned: false, petCollectors: 999 });
  const result = acAuditWindow(audit, 30000);
  assert.equal(result.score, 15, "sans PET possede, aucune capacite supplementaire");
});

test("les collecteurs PET viennent des aptitudes du hangar serveur", () => {
  const user = fixture();
  user.pet = { owned: true };
  assert.equal(combatProfile(user, "1-1").petCollectors, 1);
  user.hangars[0].shipId = "zephyr";
  assert.equal(combatProfile(user, "1-1").petCollectors, 3);
  user.pet.owned = false;
  assert.equal(combatProfile(user, "1-1").petCollectors, 0);
});

test("des téléportations seules font monter le score jusqu'au gel", () => {
  let score = 0;
  for (let i = 0; i < 10; i++) score = acAuditScore(score, { teleports: 25 }).score;
  assert.equal(score, 100);
  assert.equal(acAuditScore(score, { teleports: 1 }).punish, true);
  assert.equal(acAuditScore(score, {}).score, 90);
});

test("l'audit normalise une fenêtre longue et remet ses compteurs à zéro", () => {
  const a = { t: 10000, kills: 40, boxes: 0, dmg: 0, score: 0, teleAt: 10 };
  const r = acAuditWindow(a, 30000, 12);
  assert.equal(r.rates.kills, 20);
  assert.equal(r.rates.teleports, 2);
  assert.equal(r.score, 10);
  assert.equal(a.kills, 0);
  assert.equal(a.teleAt, 12);
});

test("un rejet isole est visible sans score, meme apres une rafale de paquets de lag", () => {
  const s = { _audit: { t: 10000, score: 0 } };
  for (let i = 0; i < 200; i++) acRecordViolation(s, "movement", 11000, { distance: 1000 });
  assert.equal(s._security.total, 200);
  assert.equal(s._security.history.length, 1);
  assert.equal(acAuditWindow(s._audit, 20000).score, 0);
});

test("des rejets de petits sauts repetes font monter le score et gardent des details bornes", t => {
  t.mock.method(console, "log", () => {});
  const s = { x: 0, y: 0, moveSpeed: 400, moveBuck: 0, moveBuckT: 10000,
    _audit: { t: 10000, score: 0 } };
  for (let window = 0; window < 2; window++) {
    for (let i = 1; i <= 100; i++) {
      const now = 10000 + window * 10000 + i * 100;
      assert.equal(acMoveTake(s, 3000, 0, now).accepted, false);
    }
    const audit = acAuditWindow(s._audit, 20000 + window * 10000);
    assert.equal(audit.score, (window + 1) * 50);
    assert.equal(audit.rates.teleports, 0, "aucun saut ne depasse 4000 u");
    assert.ok(audit.triggers.some(t => t.includes("mouvements refusés")));
    assert.equal(s._audit.movementRejected, 0);
  }
  assert.ok(s._security.history.length <= 24);
  assert.equal(s._security.last.distance, 3000);
  assert.equal(s._security.last.speed, 400);
  assert.equal(s._audit.score, 100);
});

test("une declaration d'horloge client reste informative, sans gel automatique", () => {
  const s = { _audit: { t: 10000, score: 0 } };
  for (let i = 0; i < 10; i++) acRecordViolation(s, "clock", 10000 + i * 1000, { scale: 50, declared: true });
  assert.equal(acAuditWindow(s._audit, 20000).score, 0);
  assert.equal(s._security.last.declared, true);
});

test("un effet de combat encore local ne provoque pas de gel sur un rejet de profil seul", () => {
  const s = { _audit: { t: 10000, score: 0 } };
  for (let i = 0; i < 100; i++) acRecordViolation(s, "profile", 10000 + i * 100, { unverified: true });
  assert.equal(acAuditWindow(s._audit, 20000).score, 0);
  assert.equal(s._security.last.unverified, true);
});

test("les stats dépendent du hangar et de sa configuration", () => {
  const user = fixture();
  const a = combatProfile(user, "1-1", 1), b = combatProfile(user, "1-1", 2);
  assert.ok(a.hpMax > 1);
  assert.ok(a.shMax > 0);
  assert.equal(b.shMax, 0);
  assert.equal(a.hpMax, b.hpMax);
  const forged = combatProfile({ ...user, hpMax: 1e12, range: 1e12, evade: 1, absorb: 1 }, "1-1", 1);
  assert.deepEqual(forged, a);
});

test("les malus de formation et les boosters de groupe restent appliqués", () => {
  const user = fixture();
  const normal = combatProfile(user, "1-1");
  user.drones = { activeFormation: "diamond", items: Array.from({ length: 4 }, () => ({ level: 1, fit: { equipment: [] } })) };
  const diamond = combatProfile(user, "1-1");
  assert.equal(diamond.hpMax, Math.floor(normal.hpMax * 0.7));
  const boosted = combatProfile(user, "1-1", 1, { hp2: 2, shd2: 1 });
  assert.ok(boosted.hpMax > diamond.hpMax);
  assert.ok(boosted.shMax > diamond.shMax);
});

test('activation serveur : seuls les hangars possedes et leur position sauvegardee donnent droit au transfert', () => {
  const source = readFileSync(new URL('./MULTI_SERVER.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const from = source.indexOf('function handleHangarArrivalRequest('), to = source.indexOf('\n}', from);
  assert.ok(from >= 0 && to > from);
  for (const map of ['1-1', '1-2']) {
    const replies = [], user = { faction: 'mmo', hangars: [
      { id: 'current', active: true }, { id: 'target', lastMap: map, lastPos: { x: 4200, y: 3500 } },
    ] };
    const state = { x: 1500, y: 1500, hp: 100, safe: true }, ws = { readyState: 1, send: text => replies.push(JSON.parse(text)) };
    const c = vm.createContext({ Date: { now: () => 10000 },
      npcSims: new Map([['1-1', { inSafe: () => true }]]), getAccountGameplayData: () => user,
      serverMaps: new Map([['1-1', { world: { w: 10000, h: 10000 } }], ['1-2', { world: { w: 10000, h: 10000 } }]]),
      baseArrival: () => ({ x: 1500, y: 1500 }), getFactionHomeMap: () => '1-1',
      removeFromAllRooms: () => {}, roomFor: () => new Map(), ensureNpcSim: () => {}, sendBoxSync: () => {}, HANGAR_SESSION_MAPS: new Set(['winter', 'low', 'qz', 'hades']),
    });
    vm.runInContext(source.slice(from, to + 2), c);
    const activate = key => c.handleHangarArrivalRequest(ws, { id: 'player', state }, 'account', '1-1', key, () => {});
    activate('unknown'); assert.equal(replies.at(-1).ok, false); assert.equal(state.x, 1500);
    activate('current'); assert.equal(replies.at(-1).ok, false); assert.equal(state.x, 1500);
    state.safe = false; activate('target'); assert.equal(replies.at(-1).ok, false);
    state.safe = true; state.npcAt = 9900; activate('target'); assert.equal(replies.at(-1).ok, false);
    state.npcAt = 0; activate('target'); assert.equal(replies.at(-1).ok, true);
    assert.equal(state.x, 4200); assert.equal(state.y, 3500); assert.equal(state.serverMap, map);
    assert.equal(state.teleportSeq, 1);
    activate('target'); assert.equal(replies.at(-1).reason, 'cooldown');
  }
});

test("le changement de configuration serveur conserve les PV et les boucliers déjà dépensés", () => {
  const source = readFileSync(new URL("./MULTI_SERVER.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const start = source.indexOf("function refreshCombatProfile(");
  const end = source.indexOf("\n}", start);
  assert.ok(start >= 0 && end > start);
  const user = fixture();
  let now = 10000;
  const context = vm.createContext({ state: { id: "u_test" }, message: {}, Date: { now: () => now },
    getAccountGameplayData: () => user, socialDescribeGroup: () => null, describePeer: () => null,
    findPeerState: () => null, combatProfile, syncDeclaredFormation, accountWithFormation, acPoolResize, SERVER_VMAX: 1500, GROUP_BOOSTER_BONUS, activeAbility, syncDisarrayShield,
    swapFxRemaining: () => 0 });
  vm.runInContext(source.slice(start, end + 2), context);
  vm.runInContext('refreshCombatProfile(state, "test", "1-1", message)', context);
  const firstCombatSeq = context.state._combatProfileSeq;
  context.state.hp = 100; context.state.sh = 0;
  now = 10001; context.message = { config: 2, hpMax: 1e9 };
  vm.runInContext('refreshCombatProfile(state, "test", "1-1", message)', context);
  assert.equal(context.state.hp, 100);
  assert.equal(context.state._combat.config, 2);
  assert.ok(context.state._combatProfileSeq > firstCombatSeq, "un changement de configuration publie un nouveau profil");
  now = 10002; context.message = { config: 1 };
  vm.runInContext('refreshCombatProfile(state, "test", "1-1", message)', context);
  assert.equal(context.state._combat.config, 2, "le cooldown ne dépend pas du nombre de paquets");
  now = 16000;
  vm.runInContext('refreshCombatProfile(state, "test", "1-1", message)', context);
  assert.equal(context.state._combat.config, 1);
  assert.equal(context.state.hp, 100);
  assert.equal(context.state.sh, 0);
});

test("un paquet de position de l'ancienne config ne peut pas écraser le bouclier après le switch", () => {
  const source = readFileSync(new URL("./MULTI_SERVER.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const start = source.indexOf("function shieldTelemetryIsCurrent(");
  const end = source.indexOf("\n}", start);
  assert.ok(start >= 0 && end > start);
  const context = vm.createContext({ state: { _disarraySeq: 0, _shieldBuffSeq: 0 }, profile: { config: 2, formationId: "standard" } });
  vm.runInContext(source.slice(start, end + 2), context);
  assert.equal(vm.runInContext('shieldTelemetryIsCurrent(state, profile, { config: 1, shPct: 0, dform: "standard" })', context), false);
  assert.equal(vm.runInContext('shieldTelemetryIsCurrent(state, profile, { config: 2, shPct: 0, dform: "standard" })', context), true);
  assert.equal(vm.runInContext('shieldTelemetryIsCurrent(state, profile, { config: 2, dform: "ring" })', context), false);
});

test("les coefficients forgés sont remplacés avant application et débit du budget", () => {
  const profile = combatProfile(fixture(), "1-1");
  const safe = validateCombatHit(profile, { dmg: 1, critChance: 1, critMult: 1000000,
    pen: 1, weaken: 10, freezeSec: 5, slowPct: 95, slowSec: 30 });
  assert.equal(safe.critChance, profile.critChance);
  assert.equal(safe.critMult, profile.critMult);
  assert.equal(safe.pen, profile.penetration);
  assert.equal(safe.weaken, 0);
  assert.equal(safe.freezeSec, 0);
  const enemy = { hp: 1000000, sh: 0 };
  damageEnemyLayers(enemy, safe.dmg, { critChance: safe.critChance, critMultiplier: safe.critMult, variance: 0, random: () => 0 });
  assert.equal(enemy.hp, 1000000 - profile.critMult);
  assert.equal(validateCombatHit(profile, { dmg: profile.maxDamage + 1 }), null);
  for (const dmg of [NaN, Infinity, -1]) assert.equal(validateCombatHit(profile, { dmg }), null);
});

test("le poll serveur ne reconstruit pas le profil inchange mais suit compte, boosters et groupe", () => {
  const source = readFileSync(new URL("./MULTI_SERVER.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const start = source.indexOf("function refreshCombatProfile("), end = source.indexOf("\n}", start);
  let now = 10000, builds = 0;
  let user = { ...fixture(), id: 'test', revision: 1, boosters: { active: { dmg: 40000 } } };
  const member = { _account: { boosters: { active: {} } } };
  const c = vm.createContext({ Date: { now: () => now },
    getAccountGameplayData: () => user,
    socialDescribeGroup: () => ({ members: [{ id: 'other', online: true, map: '1-1' }] }),
    describePeer() {}, findPeerState: () => member,
    combatProfile: (...args) => { builds++; return combatProfile(...args); }, syncDeclaredFormation, accountWithFormation, acPoolResize, GROUP_BOOSTER_BONUS, activeAbility, syncDisarrayShield,
    swapFxRemaining: () => 0,
  });
  vm.runInContext(source.slice(start, end + 2), c);
  const state = { id: 'u_test' };
  const refresh = () => c.refreshCombatProfile(state, 'test', '1-1');
  const first = refresh();
  for (let second = 1; second <= 25; second++) { now += 1000; assert.equal(refresh(), first); }
  assert.equal(builds, 1, '25 polls, un seul calcul d equipement');
  user = { ...user, revision: 2 }; now += 1000;
  assert.notEqual(refresh(), first); assert.equal(builds, 2);
  now = 41000; refresh(); assert.equal(builds, 3, 'expiration du booster');
  member._account.boosters.active.dmg2 = 50000; now += 1000;
  refresh(); assert.equal(builds, 4, 'nouveau bonus de groupe');
  now = 51000; refresh(); assert.equal(builds, 5, 'expiration du bonus partage');
});

test("la formation declaree par le client s'applique si le compte la possede, au plus toutes les 2 s", () => {
  const account = { drones: { activeFormation: "ring", formations: ["standard", "ring", "drill"], items: Array(10).fill({}) } };
  const state = { _account: account };
  syncDeclaredFormation(state, { dform: "drill" }, 10000);
  assert.equal(state._declaredFormation, "drill", "formation possedee adoptee");
  syncDeclaredFormation(state, { dform: "standard" }, 11000);
  assert.equal(state._declaredFormation, "drill", "pas plus d'un changement toutes les 2 s");
  syncDeclaredFormation(state, { dform: "standard" }, 12000);
  assert.equal(state._declaredFormation, "standard");
  syncDeclaredFormation(state, { dform: "wheel" }, 20000);
  assert.equal(state._declaredFormation, "standard", "formation non possedee refusee");
  syncDeclaredFormation(state, {}, 30000);
  assert.equal(state._declaredFormation, "standard", "paquet sans formation : derniere declaration conservee");
  const patched = accountWithFormation(account, "drill");
  assert.equal(patched.drones.activeFormation, "drill");
  assert.equal(account.drones.activeFormation, "ring", "le compte serveur n'est pas modifie");
  assert.equal(accountWithFormation(account, null), account);
});

test("le cache gameplay verifie la revision et ne sert pas un autre compte ou un compte supprime", () => {
  const source = readFileSync(new URL('./ACCOUNT_SERVER.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  const start = source.indexOf('export function getAccountGameplayData('), end = source.indexOf('\n}', start);
  let row = { data: JSON.stringify({ id: 'test', hangars: [{ id: 'h1' }] }), faction: 'mmo', revision: 1 };
  let fullReads = 0;
  const stubDb = { prepare: sql => ({ get: () => {
    if (!row) return undefined;
    if (sql.startsWith('SELECT revision')) return { revision: row.revision };
    fullReads++; return row;
  } }) };
  const c = vm.createContext({ initAccountDb() {}, db: stubDb, rawDb: stubDb, npcAccounts: new Map(),
    mountedShipModules: () => [], withNpcRewards: previous => previous });
  vm.runInContext(source.slice(start, end + 2).replace(/^export /, ''), c);
  const first = c.getAccountGameplayData('test');
  for (let i = 0; i < 30; i++) assert.equal(c.getAccountGameplayData('test', first), first);
  assert.equal(fullReads, 1);
  row = { ...row, revision: 2, data: JSON.stringify({ id: 'test', hangars: [{ id: 'new-hangar' }] }) };
  const updated = c.getAccountGameplayData('test', first);
  assert.equal(updated.hangars[0].id, 'new-hangar'); assert.equal(updated.revision, 2);
  assert.notEqual(c.getAccountGameplayData('other', updated), updated, 'identite differente ne reutilise pas le cache');
  row = null; assert.equal(c.getAccountGameplayData('test', updated), null);
});

test("le gel vient d'une roquette possédée avec son propre cooldown serveur", () => {
  const p = combatProfile(fixture(), "1-1"), state = {};
  const message = { dmg: 0, rocket: "ric3", freezeSec: 999, slowPct: 95 };
  assert.equal(validateCombatHit(p, message, state, 10000).freezeSec, 2);
  assert.equal(validateCombatHit(p, message, state, 10001), null);
  assert.equal(validateCombatHit(p, message, state, 40000).freezeSec, 2);
  assert.equal(validateCombatHit(p, { dmg: 0, rocket: "rc100" }), null);
  assert.equal(validateCombatHit(p, { dmg: 0, freezeSec: 999 }), null);
});

test("un projectile déjà lancé conserve ses droits après consommation du dernier stock", () => {
  const p = combatProfile(fixture(), "1-1");
  p.rocketIds = [];
  const state = { _launchedRocketIds: { ric3: 20000 } };
  assert.equal(validateCombatHit(p, { dmg: 0, rocket: "ric3" }, state, 10000).freezeSec, 2);
  assert.equal(validateCombatHit(p, { dmg: 0, rocket: "ric3" }, state, 20001), null);
});

test("le seau limite une rafale et se recharge avec l'horloge serveur", () => {
  const state = {};
  assert.equal(acBucket(state, "hits", 10000, 2, 1, 2), true);
  assert.equal(acBucket(state, "hits", 10000, 2, 1, 1), false);
  assert.equal(acBucket(state, "hits", 11000, 2, 1, 1), true);
});

test("les portails réels autorisent seulement leur destination et leur arrivée", async () => {
  const maps = await loadServerMaps();
  const portal = maps.get("1-2").portals.find(p => p.toMap === "1-1");
  const state = { x: portal.x, y: portal.y, hp: 100 };
  const arrival = mapTransition(maps, state, "1-2", "1-1", "mmo", 10000);
  assert.ok(arrival);
  assert.ok(validArrival({ ...arrival, until: 20000 }, arrival.x, arrival.y, 10000));
  assert.equal(validArrival({ ...arrival, until: 20000 }, 999999, 999999, 10000), false);
  assert.equal(mapTransition(maps, state, "1-2", "4-5", "mmo", 10000), null);
  assert.equal(mapTransition(maps, { ...state, x: 5500, y: 3500 }, "1-2", "1-1", "mmo", 10000), null);
  assert.equal(mapTransition(maps, state, "1-2", "unknown", "mmo", 10000), null);
});

test("le flag dead du client ne donne pas un droit de résurrection ou de téléportation", async () => {
  const maps = await loadServerMaps();
  const alive = { x: 5500, y: 3500, hp: 100, dead: true };
  assert.equal(reviveArrival(maps, alive, "1-2", "mmo", 5000, 3500), null);
  assert.equal(mapTransition(maps, alive, "1-2", "1-1", "mmo", 10000), null);
  const dead = { ...alive, hp: 0, pvpDead: true };
  assert.ok(reviveArrival(maps, dead, "1-2", "mmo", dead.x, dead.y));
  assert.equal(reviveArrival(maps, dead, "1-2", "mmo", 999999, 999999), null);
  assert.ok(mapTransition(maps, dead, "1-2", "1-1", "mmo", 10000)?.revive);
});

test("4-5 : une mort permet la réparation sur place ou au portail, avec retour base en 1-8", async () => {
  const maps = await loadServerMaps();
  const dead = { x: 17807, y: 10300, hp: 0, pvpDead: true };
  assert.ok(reviveArrival(maps, dead, "4-5", "mmo", dead.x, dead.y), "sur place doit réanimer le pool serveur");
  const nearest = maps.get("4-5").portals.filter(p => !p.hidden && /^[123]-5$/.test(p.toMap))
    .sort((a, b) => Math.hypot(a.x - dead.x, a.y - dead.y) - Math.hypot(b.x - dead.x, b.y - dead.y))[0];
  assert.ok(reviveArrival(maps, dead, "4-5", "mmo", nearest.x, nearest.y));
  assert.ok(mapTransition(maps, dead, "4-5", "1-8", "mmo", 10000)?.revive);
  assert.equal(reviveArrival(maps, { ...dead, hp: 100, pvpDead: false }, "4-5", "mmo", dead.x, dead.y), null);
  assert.equal(reviveArrival(maps, dead, "4-5", "mmo", 500, 500), null);
  assert.equal(reviveArrival(maps, dead, "low", "mmo", dead.x, dead.y), null);
  assert.equal(reviveArrival(maps, dead, "maudite", "mmo", dead.x, dead.y), null);
});
