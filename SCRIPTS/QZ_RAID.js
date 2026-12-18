// SCRIPTS/QZ_RAID.js — QZ en groupe (3 à 10 joueurs), même système que la Low.
// Déroulement (disposition : MAPS/BLIGHTED_MAP/SPAWNS.js) :
//  - sas fermé à l'entrée ; départ quand un groupe de 3+ est entièrement
//    sur la map (5 s) ;
//  - garde initiale (50 Viral Kristallon) + Gygerim Overlord : le boss est
//    invulnérable tant que la garde (et ses renforts) vit ;
//  - chaque 1/10 de durabilité perdue, le boss redevient invulnérable et un
//    groupe de paliers apparaît autour de lui ; groupe abattu → reprise ;
//  - mort du boss → fin façon GG (3-2-1 → récompense → retour base mère),
//    récompense QZ complète pour chaque participant présent ;
//  - plus aucun participant vivant sur la map → QZ perdue.
// Une instance par groupe (rooms "qz#<n>"), chacune avec son propre état.

import { awardNpcKill } from "./ACCOUNT_SERVER.js";
import { socialDescribeGroup } from "./SOCIAL_ROOM.js";
import {
  QZ_RAID_MIN, QZ_RAID_MAX, QZ_PHASE_GROUPS, QZ_BOSS_TYPE,
  QZ_GUARD_PHASE, QZ_BOSS_PHASE, qzGroupPhase,
} from "../MAPS/BLIGHTED_MAP/SPAWNS.js";

export { QZ_RAID_MIN, QZ_RAID_MAX };
export const QZ_RAID_COUNTDOWN_MS = 5000;
export const QZ_RAID_WIPE_MS = 4000;
export const QZ_RAID_REWARD_TYPE = "npc_Qz_Raid_Cache";
export const QZ_RAID_DONE_MS = 20000;
export const QZ_RAID_REWARD_DELAY_MS = 3000;
export const QZ_RAID_FAILED_MS = 10000;
const GROUPS = QZ_PHASE_GROUPS.length;
// Reprise après redémarrage serveur : le temps que tout le monde revienne
// (aucun échec « groupe absent » pendant ce délai).
const RESTORE_GRACE_MS = 180000;

function newRaid() { return {
  key: "",
  everRun: false,
  phase: "idle", // idle | countdown | run | done | failed
  groupId: null,
  participants: new Set(),
  finished: new Set(),
  sub: "", // guard | boss | phase
  guardDone: false,
  groupNo: 0, // dernier palier déclenché (0..10)
  groupActive: false, // palier en cours (boss invulnérable)
  seen: new Set(),
  phaseOnAt: new Map(),
  runAt: 0,
  sawBoss: false,
  lastAliveAt: 0,
  wiped: false,
  doneAt: 0,
  rewarded: false,
  endsAt: 0,
  raidSeq: 0,
  readyCount: 0,
  readyNeed: 0,
  lastSent: "",
  lastTick: 0,
  restorePending: false, // reprise : phases à reposer au premier tick
  restoredUntil: 0,
  restoreBoss: null, // reprise : { hp, sh } du boss à réappliquer
}; }

const raids = new Map();
let raid = newRaid();
function useRaid(key) {
  const k = String(key || "qz");
  let r = raids.get(k);
  if (!r) { r = newRaid(); r.key = k; raids.set(k, r); }
  raid = r;
  return r;
}

export function qzRaidJoinable(key) {
  const r = raids.get(String(key || ""));
  if (!r) return true;
  if (r.phase === "countdown" || r.phase === "run") return true;
  return r.phase === "idle" && r.everRun !== true;
}

export function qzRaidIdle(key) {
  const r = raids.get(String(key || ""));
  return !r || (r.phase === "idle" && r.everRun !== true);
}

export function dropQzRaid(key) {
  raids.delete(String(key || ""));
}

// Sauvegarde d'une instance en cours (redémarrage serveur) : progression du
// palier + durabilité du boss. null si rien à reprendre.
export function exportQzRaid(key, sim) {
  const r = raids.get(String(key || ""));
  if (!r || r.phase !== "run") return null;
  let boss = r.restoreBoss;
  try {
    const b = sim?.raidPhaseEntry?.(QZ_BOSS_PHASE, QZ_BOSS_TYPE);
    if (b) boss = { hp: Math.max(1, Number(b.hp) || 0), sh: Math.max(0, Number(b.sh) || 0) };
  } catch {}
  return {
    phase: "run", groupId: r.groupId, participants: [...r.participants],
    guardDone: r.guardDone === true, groupNo: r.groupNo, groupActive: r.groupActive === true,
    raidSeq: r.raidSeq, boss: boss || null,
  };
}

// Reprise : même palier, même durabilité du boss. La vague en cours (garde
// ou groupe du palier) réapparaît entière au retour des joueurs.
export function importQzRaid(key, data, now = Date.now()) {
  if (!data || data.phase !== "run") return false;
  const r = useRaid(key);
  Object.assign(r, newRaid(), {
    key: String(key),
    everRun: true,
    phase: "run",
    groupId: data.groupId != null ? String(data.groupId) : null,
    participants: new Set((Array.isArray(data.participants) ? data.participants : []).map(String)),
    guardDone: data.guardDone === true,
    groupNo: Math.max(0, Math.min(GROUPS, Math.floor(Number(data.groupNo) || 0))),
    groupActive: data.groupActive === true,
    raidSeq: Math.max(0, Math.floor(Number(data.raidSeq) || 0)),
    sub: data.guardDone !== true ? "guard" : data.groupActive === true ? "phase" : "boss",
    runAt: now,
    lastAliveAt: now,
    restorePending: true,
    restoredUntil: now + RESTORE_GRACE_MS,
    restoreBoss: Number(data.boss?.hp) > 0 ? { hp: Number(data.boss.hp), sh: Math.max(0, Number(data.boss.sh) || 0) } : null,
  });
  if (r.groupActive && r.groupNo < 1) r.groupActive = false;
  return true;
}

function aliveState(s) {
  return !!s && s.pvpDead !== true && Number(s.hp) > 0;
}

function roomPlayers(room) {
  const list = [];
  for (const [pid, entry] of room) {
    const s = entry?.state;
    if (!s || s._posOk !== true) continue;
    list.push({ pid: String(pid), alive: aliveState(s) });
  }
  return list;
}

function describeGroup(pid, ctx) {
  try { return socialDescribeGroup(pid, { describe: (x) => ctx.describe(x) }); } catch { return null; }
}

function groupsHere(players, ctx) {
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

function groupSize(k) {
  return (QZ_PHASE_GROUPS[k - 1] || []).reduce((n, s) => n + (Number(s.count) || 0), 0);
}

function statePayload() {
  const run = raid.phase === "run";
  return {
    t: "lowRaid",
    raid: "qz",
    phase: raid.phase,
    step: run ? Math.max(0, raid.groupNo - (raid.groupActive ? 1 : 0)) : 0, // paliers nettoyés
    sub: run ? raid.sub : "",
    totalSteps: GROUPS,
    boss: run && raid.guardDone,
    relay: 0,
    discovered: [],
    cleared: [],
    relaysDone: 0,
    relayCount: 1,
    group: run ? raid.groupNo : 0,
    groupSize: run && raid.groupActive ? groupSize(raid.groupNo) : 0,
    point: 0,
    px: 0,
    py: 0,
    endsAt: raid.endsAt,
    wipeEndsAt: run && raid.wiped ? raid.lastAliveAt + QZ_RAID_WIPE_MS : 0,
    ready: raid.readyCount,
    need: raid.readyNeed,
    participants: raid.participants.size,
    min: QZ_RAID_MIN,
    max: QZ_RAID_MAX,
  };
}

function broadcastState(ctx) {
  const payload = statePayload();
  const key = JSON.stringify(payload);
  if (key === raid.lastSent) return;
  raid.lastSent = key;
  try { ctx.broadcast(payload); } catch {}
}

// Retour direct à la base mère (fin du raid, sans portail).
export function qzRaidHomeReturnOpen(instanceKey, pid) {
  useRaid(instanceKey);
  const key = String(pid || "");
  if (!key) return false;
  if (raid.phase === "done" && raid.participants.has(key)) return true;
  return raid.finished.has(key);
}

export function getQzRaidState(instanceKey) {
  useRaid(instanceKey);
  return statePayload();
}

export function tickQzRaid(instanceKey, room, sim, ctx) {
  useRaid(instanceKey);
  try {
    tickInner(room, sim, ctx);
  } finally {
    try { broadcastState(ctx); } catch {}
  }
}

function setPhases(sim, phases, now, opts) {
  for (const ph of phases) if (!raid.phaseOnAt.has(ph)) raid.phaseOnAt.set(ph, now);
  try { sim.setRaidPhases(phases, opts || {}); } catch {}
}

function phaseAlive(sim, phase) {
  try { return Number(sim.raidPhaseStatus(phase)?.alive) || 0; } catch { return 0; }
}

// Phase nettoyée : NPC vus puis tous morts, renforts éventuels (NPC sans
// camp) compris. Repli : rien n'est apparu après 8 s.
function phaseCleared(sim, phase, now) {
  const alive = phaseAlive(sim, phase);
  if (alive > 0) { raid.seen.add(phase); return false; }
  let extra = 0;
  try { extra = Number(sim.countCamplessAlive?.()) || 0; } catch { extra = 0; }
  if (extra > 0) return false;
  const on = raid.phaseOnAt.get(phase) || now;
  if (now - on < 1500) return false;
  return raid.seen.has(phase) || now - on > 8000;
}

function bossEntry(sim) {
  try { return sim.raidPhaseEntry?.(QZ_BOSS_PHASE, QZ_BOSS_TYPE) || null; } catch { return null; }
}

// Plancher de durabilité du palier k : le boss s'y arrête (invulnérable).
function floorFor(boss, k) {
  if (k > GROUPS) return 0;
  const max = Math.max(1, (Number(boss.hpMax) || 0) + (Number(boss.shMax) || 0));
  return Math.max(1, Math.floor(max * (1 - k / GROUPS)));
}

function finishRaid(sim, now) {
  try { sim.explodeRaidWave?.(); } catch {}
  for (const pid of raid.participants) raid.finished.add(pid);
  raid.phase = "done";
  raid.sub = "";
  raid.doneAt = now;
  raid.rewarded = false;
  raid.endsAt = now + QZ_RAID_DONE_MS;
}

// Récompense QZ complète pour chaque participant présent à la fin.
function payRewards(players, sim, ctx, now) {
  raid.rewarded = true;
  try { sim.setRaidWave(0); } catch {}
  const recipients = players.filter((p) => raid.participants.has(p.pid) && p.pid.startsWith("u_"));
  raid.raidSeq += 1;
  const seq = raid.raidSeq;
  for (const m of recipients) {
    const accountId = m.pid.slice(2);
    const txKey = `qzraid:${raid.key || "qz"}:${now}:${seq}:${accountId}`;
    let reward = null;
    try { reward = awardNpcKill(accountId, QZ_RAID_REWARD_TYPE, "qz", 100, false, txKey); } catch { reward = null; }
    if (!reward || reward.duplicate) continue;
    try {
      ctx.sendTo(m.pid, {
        t: "npcReward", map: "qz", uid: "low-raid-cache", seq,
        killer: "", percent: 100, share: 1, raid: "qz", ...reward, txKey,
      });
    } catch {}
  }
}

function failRaid(sim, now) {
  try { sim.setRaidWave(0); } catch {}
  raid.phase = "failed";
  raid.sub = "";
  raid.endsAt = now + QZ_RAID_FAILED_MS;
}

function resetRaid(sim) {
  raid.phase = "idle";
  raid.groupId = null;
  raid.participants = new Set();
  raid.sub = "";
  raid.guardDone = false;
  raid.groupNo = 0;
  raid.groupActive = false;
  raid.seen = new Set();
  raid.phaseOnAt = new Map();
  raid.sawBoss = false;
  raid.wiped = false;
  raid.doneAt = 0;
  raid.rewarded = false;
  raid.endsAt = 0;
  raid.readyCount = 0;
  raid.readyNeed = 0;
  try { sim?.setRaidWave?.(0); } catch {}
}

function tickRun(players, sim, ctx, now) {
  for (const p of players) {
    if (raid.participants.has(p.pid)) continue;
    const g = describeGroup(p.pid, ctx);
    if (g && String(g.id) === String(raid.groupId)) raid.participants.add(p.pid);
  }
  const parts = players.filter((p) => raid.participants.has(p.pid));
  const alive = parts.filter((p) => p.alive);
  raid.readyNeed = parts.length;
  raid.readyCount = alive.length;
  if (alive.length > 0) {
    raid.lastAliveAt = now;
    raid.wiped = false;
  } else if (now < raid.restoredUntil) {
    // Reprise : les joueurs se reconnectent encore, pas d'échec.
    raid.lastAliveAt = now;
    raid.wiped = false;
  } else {
    raid.wiped = true;
    if (now - raid.lastAliveAt >= QZ_RAID_WIPE_MS) { failRaid(sim, now); return; }
  }

  const boss = bossEntry(sim);
  // Reprise : durabilité et plancher du boss d'avant le redémarrage.
  if (boss && raid.restoreBoss) {
    const saved = raid.restoreBoss;
    raid.restoreBoss = null;
    boss.hp = Math.max(1, Math.min(Number(boss.hpMax) || saved.hp, saved.hp));
    boss.sh = Math.max(0, Math.min(Number(boss.shMax) || 0, saved.sh));
    if (raid.guardDone && !raid.groupActive) {
      boss.raidShieldOn = false;
      boss.raidFloor = floorFor(boss, raid.groupNo + 1);
    }
  }
  if (!boss) {
    // Boss abattu (ou jamais apparu : repli pour ne jamais bloquer le run).
    if ((raid.sawBoss && now - raid.runAt > 1500) || (!raid.sawBoss && now - raid.runAt > 15000)) finishRaid(sim, now);
    return;
  }
  raid.sawBoss = true;

  if (!raid.guardDone) {
    boss.raidShieldOn = true;
    boss.raidFloor = 0;
    raid.sub = "guard";
    if (phaseCleared(sim, QZ_GUARD_PHASE, now)) {
      raid.guardDone = true;
      boss.raidShieldOn = false;
      boss.raidFloor = floorFor(boss, 1);
      raid.sub = "boss";
      setPhases(sim, [QZ_BOSS_PHASE], now);
    }
    return;
  }

  if (raid.groupActive) {
    boss.raidShieldOn = true;
    raid.sub = "phase";
    if (phaseCleared(sim, qzGroupPhase(raid.groupNo), now)) {
      raid.groupActive = false;
      boss.raidShieldOn = false;
      boss.raidFloor = floorFor(boss, raid.groupNo + 1);
      raid.sub = "boss";
      setPhases(sim, [QZ_BOSS_PHASE], now);
    }
    return;
  }

  // Combat : palier atteint (le sim bloque la durabilité au plancher et
  // pose raidShieldOn) → groupe suivant autour du boss.
  raid.sub = "boss";
  const dur = Math.max(0, Number(boss.hp) || 0) + Math.max(0, Number(boss.sh) || 0);
  const floor = Number(boss.raidFloor) || 0;
  if (raid.groupNo < GROUPS && (boss.raidShieldOn === true || (floor > 0 && dur <= floor))) {
    raid.groupNo += 1;
    raid.groupActive = true;
    boss.raidShieldOn = true;
    raid.sub = "phase";
    // Effectif de la vague : joueurs présents dans la QZ (groupe ou non).
    sim.raidPlayerCount = Math.max(1, players.length);
    setPhases(sim, [QZ_BOSS_PHASE, qzGroupPhase(raid.groupNo)], now);
    return;
  }
  boss.raidShieldOn = false;
}

function tickInner(room, sim, ctx) {
  const now = Date.now();
  if (now - raid.lastTick < 250) return;
  raid.lastTick = now;
  if (!sim || typeof sim.setRaidWave !== "function" || typeof sim.setRaidPhases !== "function"
    || typeof sim.raidPhaseStatus !== "function") return;

  const players = room ? roomPlayers(room) : [];
  const here = new Set(players.map((p) => p.pid));
  for (const pid of [...raid.finished]) if (!here.has(pid)) raid.finished.delete(pid);

  if (raid.phase === "done" && !raid.rewarded && now >= raid.doneAt + QZ_RAID_REWARD_DELAY_MS) {
    payRewards(players, sim, ctx, now);
  }
  if (raid.phase === "done" || raid.phase === "failed") {
    if (now >= raid.endsAt) resetRaid(sim);
    return;
  }
  if (raid.phase === "run" && raid.restorePending) {
    // Reprise : repose la vague en cours (nouvelle génération de NPC).
    raid.restorePending = false;
    raid.runAt = now;
    raid.seen = new Set();
    raid.phaseOnAt = new Map();
    const phases = !raid.guardDone ? [QZ_GUARD_PHASE, QZ_BOSS_PHASE]
      : raid.groupActive ? [QZ_BOSS_PHASE, qzGroupPhase(raid.groupNo)] : [QZ_BOSS_PHASE];
    sim.raidPlayerCount = Math.max(1, players.length);
    setPhases(sim, phases, now, { newRun: true });
    return;
  }
  if (raid.phase === "run") { tickRun(players, sim, ctx, now); return; }

  // idle | countdown : un groupe de 3+ entièrement sur la map.
  const candidates = players.filter((p) => p.alive && !raid.finished.has(p.pid));
  const groups = groupsHere(candidates, ctx);
  const ready = (g) => g.members.length >= QZ_RAID_MIN && g.members.length <= QZ_RAID_MAX
    && g.members.length >= g.online;
  const pinned = raid.groupId ? groups.find((g) => g.id === raid.groupId) : null;
  const shown = pinned || [...groups].sort((a, b) => b.members.length - a.members.length)[0] || null;
  raid.readyCount = shown ? shown.members.length : 0;
  raid.readyNeed = shown ? Math.max(QZ_RAID_MIN, shown.online) : QZ_RAID_MIN;

  if (raid.phase === "countdown") {
    if (!pinned || !ready(pinned)) {
      raid.phase = "idle";
      raid.groupId = null;
      raid.endsAt = 0;
      return;
    }
    if (now < raid.endsAt) return;
    raid.phase = "run";
    raid.everRun = true;
    raid.participants = new Set(pinned.members.map((m) => m.pid));
    raid.sub = "guard";
    raid.guardDone = false;
    raid.groupNo = 0;
    raid.groupActive = false;
    raid.seen = new Set();
    raid.phaseOnAt = new Map();
    raid.runAt = now;
    raid.sawBoss = false;
    raid.lastAliveAt = now;
    raid.wiped = false;
    raid.endsAt = 0;
    setPhases(sim, [QZ_GUARD_PHASE, QZ_BOSS_PHASE], now, { newRun: true });
    return;
  }

  const g = groups.find(ready);
  if (!g) return;
  raid.groupId = g.id;
  raid.phase = "countdown";
  raid.endsAt = now + QZ_RAID_COUNTDOWN_MS;
}
