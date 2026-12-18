// SCRIPTS/LOW_RAID.js — Raid Low en groupe (3 à 10 joueurs), façon LoW.
// Déroulement (disposition : MAPS/LOW_MAP/SPAWNS.js) :
//  - départ quand un groupe de 3+ est entièrement sur la map (5 s) ;
//  - toutes les zones (points bleus + autour des relais) sont posées dès le
//    départ, en paquets immobiles ; chaque NPC se réveille seul (il bouge,
//    attaque et reste visible sur la minimap) dès qu'un joueur le voit ou
//    qu'il voit un joueur, ou qu'il est touché ;
//  - les relais apparaissent un par un : le relais N quand le relais N-1
//    est chargé ET que toutes les zones avant lui sont nettoyées ;
//  - 4 relais chargés + toutes les zones nettoyées → Century Falcon
//    + 20 Vagrant au point 14 (découverts d'office) ;
//  - groupe entier mort / absent pendant 5 min → raid perdu ;
//  - fin : récompense totale partagée à parts égales entre les
//    participants présents sur la map (même s'ils ont quitté le groupe).
// Le contrôleur est branché sur la boucle 50 ms de MULTI_SERVER : une
// instance par groupe (rooms "low#<n>"), chacune avec son propre état de raid.

import { awardNpcKill } from "./ACCOUNT_SERVER.js";
import { socialDescribeGroup } from "./SOCIAL_ROOM.js";
import {
  LOW_STEPS, LOW_RELAY_COUNT, LOW_RAID_MIN, LOW_RAID_MAX, LOW_TRIGGER_R,
  lowRelayPhase, lowWavePhase,
} from "../MAPS/LOW_MAP/SPAWNS.js";

export { LOW_RAID_MIN, LOW_RAID_MAX };
export const LOW_RAID_COUNTDOWN_MS = 5000;
// Plus aucun participant vivant sur la map : raid fermé (petite marge pour
// les transitions réseau).
export const LOW_RAID_WIPE_MS = 4000;
export const LOW_RAID_REWARD_TYPE = "npc_Low_Raid_Cache";
export const LOW_RAID_DONE_MS = 20000;
// Fin façon GG : 3-2-1 puis récompense (le client rentre à la base à 8,5 s).
export const LOW_RAID_REWARD_DELAY_MS = 3000;
const LOW_BOSS_TYPE = "npc_Century_Falcon";
const LOW_BOSS_ESCORT = "npc_Vagrant";
const LOW_BOSS_REFILL_AT = 3; // renfort de 20 Vagrant à 3 restants ou moins
export const LOW_RAID_FAILED_MS = 10000;
// Reprise après redémarrage serveur : le temps que tout le monde revienne
// (aucun échec « groupe absent » pendant ce délai).
const RESTORE_GRACE_MS = 180000;

function newRaid() { return {
  everRun: false, // un run a déjà démarré dans cette instance (plus réutilisable)
  phase: "idle", // idle | countdown | run | done | failed
  groupId: null,
  participants: new Set(), // pids engagés dans le run (récompense finale)
  finished: new Set(), // pids ayant fini : pas de nouveau run avant de ressortir
  step: 0, // index dans LOW_STEPS
  sub: "", // clear | relay | boss
  relaysDone: 0,
  discovered: new Set(), // phases de vague découvertes
  cleared: new Set(), // phases nettoyées
  seen: new Set(), // phases dont les NPC ont été vus vivants
  phaseOnAt: new Map(), // phase -> instant d'activation
  activeRelay: 0, // relais posé en attente de charge (0 = aucun)
  bossOn: false,
  bossRefillAt: 0,
  phaseAt: 0, // début de la sous-phase (ms)
  sawAlive: false, // la phase a bien vu ses NPC apparaître
  lastAliveAt: 0, // dernier instant avec un participant vivant sur la map
  wiped: false, // aucun participant vivant (fermeture imminente)
  sawBoss: false, // Century Falcon vu vivant (sa mort termine le raid)
  doneAt: 0, // mort du boss (début de la séquence de fin)
  rewarded: false,
  endsAt: 0, // fin du compte à rebours / de l'écran de fin
  raidSeq: 0, // identifiant du run (anti-rejeu récompense)
  readyCount: 0,
  readyNeed: 0,
  lastSent: "",
  lastTick: 0,
  restorePending: false, // reprise : phases à reposer au premier tick
  restoredUntil: 0,
  restoreBoss: null, // reprise : { hp, sh } du Century Falcon
}; }

// Un état de raid par instance (clé de room "low#<n>"). Les fonctions
// internes travaillent sur `raid`, sélectionné à chaque appel exporté.
const raids = new Map();
let raid = newRaid();
function useRaid(key) {
  const k = String(key || "low");
  let r = raids.get(k);
  if (!r) { r = newRaid(); r.key = k; raids.set(k, r); }
  raid = r;
  return r;
}

// Instance encore « ouverte » à son groupe : pas encore lancée, ou en cours.
// Une instance terminée / perdue n'est jamais réutilisée (nouvelle instance).
export function lowRaidJoinable(key) {
  const r = raids.get(String(key || ""));
  if (!r) return true;
  if (r.phase === "countdown" || r.phase === "run") return true;
  return r.phase === "idle" && r.everRun !== true;
}

// Instance pas encore lancée (regroupement des joueurs encore possible).
export function lowRaidIdle(key) {
  const r = raids.get(String(key || ""));
  return !r || (r.phase === "idle" && r.everRun !== true);
}

// Instance vidée : son état disparaît avec elle.
export function dropLowRaid(key) {
  raids.delete(String(key || ""));
}

// Sauvegarde d'une instance en cours (redémarrage serveur). null si rien à
// reprendre.
export function exportLowRaid(key, sim) {
  const r = raids.get(String(key || ""));
  if (!r || r.phase !== "run") return null;
  let boss = r.restoreBoss;
  try {
    const b = r.bossOn && BOSS_PHASE ? sim?.raidPhaseEntry?.(BOSS_PHASE, LOW_BOSS_TYPE) : null;
    if (b) boss = { hp: Math.max(1, Number(b.hp) || 0), sh: Math.max(0, Number(b.sh) || 0) };
  } catch {}
  return {
    phase: "run", groupId: r.groupId, participants: [...r.participants],
    relaysDone: r.relaysDone, activeRelay: r.activeRelay,
    discovered: [...r.discovered], cleared: [...r.cleared],
    bossOn: r.bossOn === true, raidSeq: r.raidSeq, boss: boss || null,
  };
}

// Reprise : zones nettoyées et relais chargés conservés ; les zones restantes
// (et le relais / le boss en cours) réapparaissent au retour des joueurs.
export function importLowRaid(key, data, now = Date.now()) {
  if (!data || data.phase !== "run") return false;
  const r = useRaid(key);
  const ints = (list) => new Set((Array.isArray(list) ? list : []).map((v) => Math.floor(Number(v) || 0)).filter((v) => v > 0));
  Object.assign(r, newRaid(), {
    key: String(key),
    everRun: true,
    phase: "run",
    groupId: data.groupId != null ? String(data.groupId) : null,
    participants: new Set((Array.isArray(data.participants) ? data.participants : []).map(String)),
    relaysDone: Math.max(0, Math.min(LOW_RELAY_COUNT, Math.floor(Number(data.relaysDone) || 0))),
    activeRelay: Math.max(0, Math.min(LOW_RELAY_COUNT, Math.floor(Number(data.activeRelay) || 0))),
    discovered: ints(data.discovered),
    cleared: ints(data.cleared),
    bossOn: data.bossOn === true,
    raidSeq: Math.max(0, Math.floor(Number(data.raidSeq) || 0)),
    phaseAt: now,
    lastAliveAt: now,
    restorePending: true,
    restoredUntil: now + RESTORE_GRACE_MS,
    restoreBoss: Number(data.boss?.hp) > 0 ? { hp: Number(data.boss.hp), sh: Math.max(0, Number(data.boss.sh) || 0) } : null,
  });
  return true;
}

function resetRaid(sim) {
  raid.phase = "idle";
  raid.groupId = null;
  raid.participants = new Set();
  raid.step = 0;
  raid.sub = "";
  raid.relaysDone = 0;
  raid.discovered = new Set();
  raid.cleared = new Set();
  raid.seen = new Set();
  raid.phaseOnAt = new Map();
  raid.activeRelay = 0;
  raid.bossOn = false;
  raid.bossRefillAt = 0;
  raid.phaseAt = 0;
  raid.sawAlive = false;
  raid.lastAliveAt = 0;
  raid.wiped = false;
  raid.sawBoss = false;
  raid.doneAt = 0;
  raid.rewarded = false;
  raid.endsAt = 0;
  raid.readyCount = 0;
  raid.readyNeed = 0;
  try { if (sim && typeof sim.setRaidWave === "function") sim.setRaidWave(0); } catch {}
}

function aliveState(s) {
  if (!s) return false;
  if (s.pvpDead === true) return false;
  if (!(Number(s.hp) > 0)) return false;
  return true;
}

// Joueurs positionnés de la room (vivants ou non).
function roomPlayers(room) {
  const list = [];
  for (const [pid, entry] of room) {
    const s = entry?.state;
    if (!s || s._posOk !== true) continue;
    list.push({ pid: String(pid), x: Number(s.x) || 0, y: Number(s.y) || 0, alive: aliveState(s) });
  }
  return list;
}

function describeGroup(pid, ctx) {
  try { return socialDescribeGroup(pid, { describe: (x) => ctx.describe(x) }); } catch { return null; }
}

// Regroupe les présents par groupe social (+ nombre de membres en ligne).
function groupsOnLow(players, ctx) {
  const byGroup = new Map();
  for (const p of players) {
    const g = describeGroup(p.pid, ctx);
    if (!g || !g.id) continue;
    const id = String(g.id);
    if (!byGroup.has(id)) {
      const online = (g.members || []).filter((m) => m && m.online !== false).length;
      byGroup.set(id, { id, members: [], online });
    }
    byGroup.get(id).members.push(p);
  }
  return [...byGroup.values()];
}

function currentStep() {
  return LOW_STEPS[raid.step] || null;
}

const BOSS_STEP = LOW_STEPS.find((s) => s.boss) || null;
const BOSS_PHASE = BOSS_STEP ? lowWavePhase(BOSS_STEP) : 0;
// Zones « normales » (tout sauf la vague du boss), posées dès le départ.
const ZONE_PHASES = LOW_STEPS.filter((s) => !s.boss).map((s) => lowWavePhase(s));
const relayStep = (k) => LOW_STEPS.find((s) => s.relay === k) || null;

// Objectif affiché : relais à charger, sinon le Century Falcon.
function objectiveOf() {
  if (raid.phase !== "run") return null;
  if (raid.bossOn && BOSS_STEP?.spawnAt) return { x: BOSS_STEP.spawnAt.x, y: BOSS_STEP.spawnAt.y, point: BOSS_STEP.spawnAt.point || BOSS_STEP.point };
  const rs = raid.activeRelay ? relayStep(raid.activeRelay) : null;
  if (rs) return { x: rs.x, y: rs.y, point: rs.point };
  return null;
}

function statePayload() {
  const run = raid.phase === "run";
  const obj = objectiveOf();
  return {
    t: "lowRaid",
    phase: raid.phase,
    step: run ? raid.cleared.size : 0, // zones nettoyées
    sub: run ? (raid.bossOn ? "boss" : raid.activeRelay ? "relay" : "clear") : "",
    totalSteps: ZONE_PHASES.length,
    boss: run && raid.bossOn,
    relay: run ? raid.activeRelay : 0,
    discovered: run ? [...raid.discovered].sort((a, b) => a - b) : [],
    cleared: run ? [...raid.cleared].sort((a, b) => a - b) : [],
    relaysDone: raid.relaysDone,
    relayCount: LOW_RELAY_COUNT,
    point: obj?.point || 0,
    px: obj ? obj.x : 0,
    py: obj ? obj.y : 0,
    endsAt: raid.endsAt,
    wipeEndsAt: raid.phase === "run" && raid.wiped ? raid.lastAliveAt + LOW_RAID_WIPE_MS : 0,
    ready: raid.readyCount,
    need: raid.readyNeed,
    participants: raid.participants.size,
    min: LOW_RAID_MIN,
    max: LOW_RAID_MAX,
  };
}

function broadcastState(ctx) {
  const payload = statePayload();
  const key = JSON.stringify(payload);
  if (key === raid.lastSent) return;
  raid.lastSent = key;
  try { ctx.broadcast(payload); } catch {}
}

// Retour direct à la base mère (fin du raid, sans portail) : autorisé aux
// participants d'un run terminé, tant qu'ils sont encore sur la Low.
// Sans ça, le serveur refusait le changement de map et renvoyait le joueur
// dans la Low (correction d'état).
export function lowRaidHomeReturnOpen(instanceKey, pid) {
  useRaid(instanceKey);
  const key = String(pid || "");
  if (!key) return false;
  if (raid.phase === "done" && raid.participants.has(key)) return true;
  return raid.finished.has(key);
}

export function getLowRaidPhase(instanceKey) {
  useRaid(instanceKey);
  return raid.phase;
}

// Dernier état (pour les nouveaux arrivants sur la map).
export function getLowRaidState(instanceKey) {
  useRaid(instanceKey);
  return statePayload();
}

export function tickLowRaid(instanceKey, room, sim, ctx) {
  useRaid(instanceKey);
  try {
    tickLowRaidInner(room, sim, ctx);
  } finally {
    // broadcastState déduplique : aucun spam quand rien ne bouge.
    try { broadcastState(ctx); } catch {}
  }
}

// Active l'ensemble des phases courantes (zones + relais posé + boss).
// Zones nettoyées et relais déjà chargés exclus : plus rien de vivant
// dedans, et une reprise (simu neuve) ne doit pas les refaire apparaître.
function applyPhases(sim, now, { newRun = false } = {}) {
  const zones = ZONE_PHASES.filter((ph) => !raid.cleared.has(ph));
  const phases = [...zones];
  const rs = raid.activeRelay ? relayStep(raid.activeRelay) : null;
  if (rs) phases.push(lowRelayPhase(rs));
  if (raid.bossOn && BOSS_PHASE) phases.push(BOSS_PHASE);
  for (const ph of phases) if (!raid.phaseOnAt.has(ph)) raid.phaseOnAt.set(ph, now);
  const dormant = newRun ? zones : [];
  try { sim.setRaidPhases(phases, { newRun, dormant }); } catch {}
}

function phaseStatus(sim, phase) {
  try { return sim.raidPhaseStatus(phase) || { alive: 0, hit: false }; } catch { return { alive: 0, hit: false }; }
}

// Phase nettoyée : NPC vus puis tous morts (repli : rien n'est jamais
// apparu après 8 s, pour ne jamais bloquer le run).
function phaseDone(phase, st, now) {
  if (st.alive > 0) { raid.seen.add(phase); return false; }
  const on = raid.phaseOnAt.get(phase) || now;
  if (now - on < 1500) return false;
  return raid.seen.has(phase) || now - on > 8000;
}

// Century Falcon abattu : les NPC restants explosent, puis fin façon GG
// (3-2-1 → récompense → 3-2-1 → retour base mère côté client).
function finishRaid(sim, now) {
  try { sim.explodeRaidWave?.(); } catch {}
  for (const pid of raid.participants) raid.finished.add(pid);
  raid.phase = "done";
  raid.sub = "";
  raid.doneAt = now;
  raid.rewarded = false;
  raid.endsAt = now + LOW_RAID_DONE_MS;
}

// Versement après le premier compte à rebours (comme une GG) : récompense
// totale partagée entre les participants encore présents sur la map.
function payRaidRewards(players, sim, ctx, now) {
  raid.rewarded = true;
  try { sim.setRaidWave(0); } catch {}
  const recipients = players.filter((p) => raid.participants.has(p.pid) && p.pid.startsWith("u_"));
  raid.raidSeq += 1;
  const seq = raid.raidSeq;
  const percent = recipients.length ? 100 / recipients.length : 0;
  for (const m of recipients) {
    const accountId = m.pid.slice(2);
    const txKey = `lowraid:${raid.key || "low"}:${now}:${seq}:${accountId}`;
    let reward = null;
    try { reward = awardNpcKill(accountId, LOW_RAID_REWARD_TYPE, "low", percent, false, txKey); } catch { reward = null; }
    if (!reward || reward.duplicate) continue;
    try {
      ctx.sendTo(m.pid, {
        t: "npcReward", map: "low", uid: "low-raid-cache", seq,
        killer: "", percent, share: recipients.length, ...reward, txKey,
      });
    } catch {}
  }
}

function failRaid(sim, now) {
  try { sim.setRaidWave(0); } catch {}
  raid.phase = "failed";
  raid.sub = "";
  raid.endsAt = now + LOW_RAID_FAILED_MS;
}

function tickLowRaidInner(room, sim, ctx) {
  const now = Date.now();
  // ~4 Hz suffisent (positions 20 Hz, compte à rebours à la seconde).
  if (now - raid.lastTick < 250) return;
  raid.lastTick = now;
  if (!sim || typeof sim.setRaidWave !== "function" || typeof sim.setRaidPhases !== "function"
    || typeof sim.raidPhaseStatus !== "function") return;

  const players = room ? roomPlayers(room) : [];
  // Les joueurs ayant fini un run peuvent en relancer un après être ressortis.
  const here = new Set(players.map((p) => p.pid));
  for (const pid of [...raid.finished]) if (!here.has(pid)) raid.finished.delete(pid);

  if (raid.phase === "done" && !raid.rewarded && now >= raid.doneAt + LOW_RAID_REWARD_DELAY_MS) {
    payRaidRewards(players, sim, ctx, now);
  }
  if (raid.phase === "done" || raid.phase === "failed") {
    if (now >= raid.endsAt) resetRaid(sim);
    return;
  }

  if (raid.phase === "run" && raid.restorePending) {
    // Reprise : repose les zones restantes (nouvelle génération de NPC).
    raid.restorePending = false;
    raid.seen = new Set();
    raid.phaseOnAt = new Map();
    raid.phaseAt = now;
    raid.sawBoss = false;
    applyPhases(sim, now, { newRun: true });
    return;
  }

  if (raid.phase === "run") {
    // Nouveaux membres du groupe du run qui arrivent : participants.
    for (const p of players) {
      if (raid.participants.has(p.pid)) continue;
      const g = describeGroup(p.pid, ctx);
      if (g && String(g.id) === String(raid.groupId)) raid.participants.add(p.pid);
    }
    const parts = players.filter((p) => raid.participants.has(p.pid));
    const alive = parts.filter((p) => p.alive);
    raid.readyNeed = parts.length;
    raid.readyCount = alive.length;
    // Groupe entier mort ou parti : la Low du groupe se ferme.
    if (alive.length > 0) {
      raid.lastAliveAt = now;
      raid.wiped = false;
    } else if (now < raid.restoredUntil) {
      // Reprise : les joueurs se reconnectent encore, pas d'échec.
      raid.lastAliveAt = now;
      raid.wiped = false;
    } else {
      raid.wiped = true;
      if (now - raid.lastAliveAt >= LOW_RAID_WIPE_MS) { failRaid(sim, now); return; }
    }
    // Zones : chaque NPC se réveille seul côté sim (vu par un joueur ou
    // voyant un joueur, ou touché). Ici : nettoyage de chaque zone.
    for (const step of LOW_STEPS) {
      if (step.boss) continue;
      const ph = lowWavePhase(step);
      if (raid.cleared.has(ph)) continue;
      if (phaseDone(ph, phaseStatus(sim, ph), now)) {
        raid.cleared.add(ph);
        raid.discovered.add(ph);
      }
    }
    // Relais posé : chargé (détruit) → la station de soin monte d'un cran.
    if (raid.activeRelay) {
      const rs = relayStep(raid.activeRelay);
      const rph = rs ? lowRelayPhase(rs) : 0;
      if (!rs || phaseDone(rph, phaseStatus(sim, rph), now)) {
        raid.relaysDone = Math.min(LOW_RELAY_COUNT, raid.relaysDone + 1);
        raid.activeRelay = 0;
      }
    }
    // Relais suivant : relais précédent chargé + zones avant lui nettoyées.
    if (!raid.activeRelay && raid.relaysDone < LOW_RELAY_COUNT) {
      const k = raid.relaysDone + 1;
      const rs = relayStep(k);
      const before = LOW_STEPS.filter((s) => !s.boss && rs && s.id < rs.id);
      if (rs && before.every((s) => raid.cleared.has(lowWavePhase(s)))) {
        raid.activeRelay = k;
        applyPhases(sim, now);
      }
    }
    // Century Falcon : tous les relais chargés + toutes les zones nettoyées.
    if (!raid.bossOn && raid.relaysDone >= LOW_RELAY_COUNT
      && ZONE_PHASES.every((ph) => raid.cleared.has(ph))) {
      raid.bossOn = true;
      if (BOSS_PHASE) raid.discovered.add(BOSS_PHASE);
      raid.sawBoss = false;
      raid.phaseAt = now;
      applyPhases(sim, now);
    }
    if (raid.bossOn) {
      // La mort du Century Falcon termine le raid, même s'il reste des
      // Vagrant (ils explosent).
      let falcons = 0;
      try { falcons = sim.raidWaveAliveOfType?.(LOW_BOSS_TYPE) || 0; } catch { falcons = 0; }
      if (falcons > 0) {
        raid.sawBoss = true;
        // Reprise : durabilité du Century Falcon d'avant le redémarrage.
        if (raid.restoreBoss) {
          const saved = raid.restoreBoss;
          raid.restoreBoss = null;
          try {
            const b = sim.raidPhaseEntry?.(BOSS_PHASE, LOW_BOSS_TYPE);
            if (b) {
              b.hp = Math.max(1, Math.min(Number(b.hpMax) || saved.hp, saved.hp));
              b.sh = Math.max(0, Math.min(Number(b.shMax) || 0, saved.sh));
            }
          } catch {}
        }
        // Façon Cubikon : dès qu'il ne reste que 3 Vagrant (ou moins),
        // 20 nouveaux arrivent autour du Century Falcon.
        const escorts = Math.max(0, phaseStatus(sim, BOSS_PHASE).alive - falcons);
        if (escorts <= LOW_BOSS_REFILL_AT && now >= raid.bossRefillAt) {
          const near = sim.raidPhaseFind?.(BOSS_PHASE, LOW_BOSS_TYPE) || null;
          let n = 0;
          try { n = sim.respawnRaidCamps?.(BOSS_PHASE, LOW_BOSS_ESCORT, near) || 0; } catch { n = 0; }
          // Laisse le temps aux renforts d'apparaître avant de recompter.
          raid.bossRefillAt = now + (n > 0 ? 4000 : 1000);
        }
      } else if ((raid.sawBoss && now - raid.phaseAt > 1500) || (!raid.sawBoss && now - raid.phaseAt > 15000)) {
        finishRaid(sim, now);
        return;
      }
    }
    return;
  }

  // idle | countdown : un groupe de 3+ entièrement sur la map.
  const candidates = players.filter((p) => p.alive && !raid.finished.has(p.pid));
  const groups = groupsOnLow(candidates, ctx);
  const ready = (g) => g.members.length >= LOW_RAID_MIN && g.members.length <= LOW_RAID_MAX
    && g.members.length >= g.online;
  const pinned = raid.groupId ? groups.find((g) => g.id === raid.groupId) : null;
  const shown = pinned || [...groups].sort((a, b) => b.members.length - a.members.length)[0] || null;
  raid.readyCount = shown ? shown.members.length : 0;
  raid.readyNeed = shown ? Math.max(LOW_RAID_MIN, shown.online) : LOW_RAID_MIN;

  if (raid.phase === "countdown") {
    if (!pinned || !ready(pinned)) {
      // Condition rompue (départ, mort, nouveau membre absent) : on annule.
      raid.phase = "idle";
      raid.groupId = null;
      raid.endsAt = 0;
      return;
    }
    if (now < raid.endsAt) return;
    raid.phase = "run";
    raid.everRun = true;
    raid.participants = new Set(pinned.members.map((m) => m.pid));
    raid.step = 0;
    raid.relaysDone = 0;
    raid.discovered = new Set();
    raid.cleared = new Set();
    raid.seen = new Set();
    raid.phaseOnAt = new Map();
    raid.activeRelay = 0;
    raid.bossOn = false;
    raid.bossRefillAt = 0;
    raid.lastAliveAt = now;
    raid.wiped = false;
    raid.endsAt = 0;
    applyPhases(sim, now, { newRun: true });
    return;
  }

  const g = groups.find(ready);
  if (!g) return;
  raid.groupId = g.id;
  raid.phase = "countdown";
  raid.endsAt = now + LOW_RAID_COUNTDOWN_MS;
}
