// SCRIPTS/HADES_RAID.js — Galaxy Gate Hades en groupe (3 à 10 joueurs),
// même système que la Low / QZ. Disposition : MAPS/HADES_MAP/SPAWNS.js.
//  - chaque joueur entre avec SA gate Hades construite (le client consomme
//    l'entrée au portail de la X-1 de sa firme ; 5 vies par gate) ;
//  - sas « en attente du groupe » : une phase démarre (5 s) quand tout le
//    groupe présent est vivant dans le sas ;
//  - 3 phases (Sibelon, Lordakium, Kristallon) : 40 normaux + 20 Boss +
//    10 Uber d'un coup sur un cercle autour de la map, puis 1 Emperor ;
//  - Emperor Lordakium : à 66 %, 33 % et 1 PV il explose et se divise en 3
//    (1 vrai + 2 faux à 1 PV / 1 bouclier) ; chaque faux tué rend 10 % des
//    PV au vrai ; vrai mort → les faux meurent sans effet ;
//  - Emperor mort → portails gauche (continuer : retour au sas) et droite
//    (base) ; la phase suivante attend tout le groupe dans le sas ;
//  - dernier Emperor mort → fin façon GG : chaque participant présent
//    valide SA gate (récompense de fin, côté compte du client) ;
//  - plus aucun participant vivant pendant une phase (2 min) → Hades perdue
//    pour cette instance (les gates gardent leurs vies restantes).
// Une instance par groupe (rooms "hades#<n>"), chacune avec son propre état.

import { socialDescribeGroup } from "./SOCIAL_ROOM.js";
import {
  HADES_RAID_MIN, HADES_RAID_MAX, HADES_STAGES, HADES_STAGE_COUNT, HADES_WAVE_SIZE,
  HADES_GATE_BOX, HADES_ENTRY_POINT, HADES_CONTINUE_PORTAL, HADES_CLONE_TYPE,
  HADES_SPLIT_AT, HADES_CLONE_HEAL, hadesMobPhase, hadesEmperorPhase,
} from "../MAPS/HADES_MAP/SPAWNS.js";

export { HADES_RAID_MIN, HADES_RAID_MAX };
export const HADES_RAID_COUNTDOWN_MS = 5000;
// Groupe entier mort pendant une phase : délai pour revenir.
export const HADES_RAID_WIPE_MS = 120000;
export const HADES_RAID_DONE_MS = 20000;
export const HADES_RAID_FAILED_MS = 10000;
// Entre deux phases : instance gardée 10 min même vide (retour par la X-1).
const INTERMISSION_KEEP_MS = 600000;
// Reprise après redémarrage serveur : le temps que tout le monde revienne.
const RESTORE_GRACE_MS = 180000;

function newRaid() { return {
  key: "",
  everRun: false,
  closed: false, // terminée / perdue : plus d'entrée
  phase: "idle", // idle | countdown | run | done | failed
  groupId: null,
  participants: new Set(),
  finished: new Set(),
  stage: 1, // phase en cours ou prochaine (1..3)
  stagesDone: 0,
  sub: "", // mobs | emperor
  seen: new Set(),
  phaseOnAt: new Map(),
  realUid: null, // Emperor Lordakium après éclatement
  clones: new Set(),
  splitNo: 0,
  lastAliveAt: 0,
  wiped: false,
  doneAt: 0,
  endsAt: 0,
  readyCount: 0,
  readyNeed: 0,
  lastSent: "",
  lastTick: 0,
  restoredUntil: 0,
  // Entracte : membres passés par le portail de gauche (continuer), et
  // présents sur la map à la fin de la phase (les autres reviennent par
  // le portail d'entrée : comptés dès qu'ils sont dans le sas).
  continued: new Set(),
  presentAtEnd: new Set(),
  // Joueurs sur la map déjà passés (portail de gauche ou retour par l'entrée).
  passedIds: [],
}; }

const raids = new Map();
let raid = newRaid();
function useRaid(key) {
  const k = String(key || "hades");
  let r = raids.get(k);
  if (!r) { r = newRaid(); r.key = k; raids.set(k, r); }
  raid = r;
  return r;
}

export function hadesRaidJoinable(key) {
  const r = raids.get(String(key || ""));
  if (!r) return true;
  if (r.closed) return false;
  return r.phase === "idle" || r.phase === "countdown" || r.phase === "run";
}

// Regroupement des joueurs entre instances : seulement avant la 1re phase.
export function hadesRaidIdle(key) {
  const r = raids.get(String(key || ""));
  return !r || (r.phase === "idle" && r.everRun !== true && !r.closed);
}

export function dropHadesRaid(key) {
  raids.delete(String(key || ""));
}

// Instance vide : gardée longtemps entre deux phases (retour par la X-1).
export function hadesRaidKeepMs(key) {
  const r = raids.get(String(key || ""));
  return r && !r.closed && r.everRun && r.phase === "idle" ? INTERMISSION_KEEP_MS : 10000;
}

// Portail gauche (continuer) : point d'arrivée dans le sas, ou null.
export function hadesRaidContinueSpot(key, state, pid = null) {
  const r = raids.get(String(key || ""));
  if (!r || r.closed || r.phase !== "idle" || !(r.stagesDone > 0)) return null;
  if (!state || state.pvpDead === true || !(Number(state.hp) > 0)) return null;
  if (Math.hypot(Number(state.x) - HADES_CONTINUE_PORTAL.x, Number(state.y) - HADES_CONTINUE_PORTAL.y) > 600) return null;
  if (pid != null) r.continued.add(String(pid));
  // Arrivée au centre du portail de retour X-1 (centre du sas) ; le bot /
  // le joueur se replace ensuite lui-même.
  return { x: Math.round(HADES_ENTRY_POINT.x), y: Math.round(HADES_ENTRY_POINT.y) };
}

// Sauvegarde (redémarrage serveur) : phases terminées. Reprise = attente
// dans le sas de la phase suivante.
export function exportHadesRaid(key) {
  const r = raids.get(String(key || ""));
  if (!r || r.closed || !r.everRun || (r.phase !== "run" && r.phase !== "idle" && r.phase !== "countdown")) return null;
  return { phase: "run", groupId: r.groupId, participants: [...r.participants], stagesDone: r.stagesDone };
}

export function importHadesRaid(key, data, now = Date.now()) {
  if (!data || data.phase !== "run") return false;
  const r = useRaid(key);
  const stagesDone = Math.max(0, Math.min(HADES_STAGE_COUNT - 1, Math.floor(Number(data.stagesDone) || 0)));
  Object.assign(r, newRaid(), {
    key: String(key),
    everRun: true,
    phase: "idle",
    groupId: data.groupId != null ? String(data.groupId) : null,
    participants: new Set((Array.isArray(data.participants) ? data.participants : []).map(String)),
    stagesDone,
    stage: stagesDone + 1,
    restoredUntil: now + RESTORE_GRACE_MS,
  });
  return true;
}

function aliveState(s) {
  return !!s && s.pvpDead !== true && Number(s.hp) > 0;
}

function inBox(s) {
  const b = HADES_GATE_BOX;
  const x = Number(s?.x), y = Number(s?.y);
  return x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2;
}

function roomPlayers(room) {
  const list = [];
  for (const [pid, entry] of room) {
    const s = entry?.state;
    if (!s || s._posOk !== true) continue;
    list.push({ pid: String(pid), alive: aliveState(s), inBox: inBox(s) });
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

function statePayload() {
  const run = raid.phase === "run";
  return {
    t: "lowRaid",
    raid: "hades",
    phase: raid.phase,
    step: raid.stagesDone, // phases terminées
    sub: run ? raid.sub : "",
    totalSteps: HADES_STAGE_COUNT,
    boss: run && raid.sub === "emperor",
    relay: raid.splitNo, // éclatements de l'Emperor Lordakium
    discovered: [],
    cleared: [],
    relaysDone: 0,
    relayCount: 1,
    group: raid.stage,
    groupSize: run && raid.sub === "mobs" ? HADES_WAVE_SIZE : run ? 1 : 0,
    stage: raid.stage,
    point: 0,
    px: 0,
    py: 0,
    endsAt: raid.endsAt,
    wipeEndsAt: run && raid.wiped ? raid.lastAliveAt + HADES_RAID_WIPE_MS : 0,
    ready: raid.readyCount,
    need: raid.readyNeed,
    // Entracte : joueurs passés de l'autre côté (murs du sas + visibilité).
    cont: (raid.phase === "idle" || raid.phase === "countdown") && raid.stagesDone > 0 ? raid.passedIds : [],
    participants: raid.participants.size,
    min: HADES_RAID_MIN,
    max: HADES_RAID_MAX,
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
export function hadesRaidHomeReturnOpen(instanceKey, pid) {
  useRaid(instanceKey);
  const key = String(pid || "");
  if (!key) return false;
  if (raid.phase === "done" && raid.participants.has(key)) return true;
  return raid.finished.has(key);
}

export function getHadesRaidState(instanceKey) {
  useRaid(instanceKey);
  return statePayload();
}

export function tickHadesRaid(instanceKey, room, sim, ctx) {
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

// Phase nettoyée : NPC vus puis tous morts, renforts (spores, NPC sans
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

function startStage(sim, now) {
  const s = raid.stage;
  raid.phase = "run";
  raid.everRun = true;
  raid.sub = "mobs";
  raid.seen = new Set();
  raid.phaseOnAt = new Map();
  raid.realUid = null;
  raid.clones = new Set();
  raid.splitNo = 0;
  raid.lastAliveAt = now;
  raid.wiped = false;
  raid.endsAt = 0;
  // Liste « passés de l'autre côté » de l'entracte précédent : remise à zéro,
  // sinon elle repartait telle quelle à la fin de la phase suivante et le jeu
  // croyait le joueur déjà passé (fond / murs de la phase suivante trop tôt).
  raid.passedIds = [];
  setPhases(sim, [hadesMobPhase(s)], now, { newRun: s === 1 });
}

function finishRaid(sim, now) {
  try { sim.setRaidWave(0); } catch {}
  for (const pid of raid.participants) raid.finished.add(pid);
  raid.phase = "done";
  raid.sub = "";
  raid.stagesDone = HADES_STAGE_COUNT;
  raid.doneAt = now;
  raid.endsAt = now + HADES_RAID_DONE_MS;
}

function failRaid(sim, now) {
  try { sim.killSilently?.([...raid.clones]); } catch {}
  try { sim.setRaidWave(0); } catch {}
  raid.phase = "failed";
  raid.sub = "";
  raid.endsAt = now + HADES_RAID_FAILED_MS;
}

function closeRaid(sim) {
  raid.phase = "idle";
  raid.closed = true;
  raid.sub = "";
  raid.endsAt = 0;
  raid.clones = new Set();
  raid.realUid = null;
  try { sim?.setRaidWave?.(0); } catch {}
}

// Seuil de durabilité du k-ième éclatement (dernier = 1 PV).
function splitFloor(e, k) {
  const frac = HADES_SPLIT_AT[k];
  if (frac == null) return 0;
  if (!(frac > 0)) return 1;
  const max = Math.max(1, (Number(e.hpMax) || 0) + (Number(e.shMax) || 0));
  return Math.max(1, Math.floor(max * frac));
}

function emperorEntry(sim) {
  if (raid.realUid) {
    const e = sim.entries?.get?.(raid.realUid);
    return e && e.hp > 0 ? e : null;
  }
  const type = HADES_STAGES[raid.stage - 1]?.emperor;
  try { return sim.raidPhaseEntry?.(hadesEmperorPhase(raid.stage), type) || null; } catch { return null; }
}

// Emperor Lordakium : éclatements + soin par faux tué.
function tickSplit(sim, e) {
  // Faux tués (par les joueurs) : +10 % de PV au vrai.
  for (const uid of [...raid.clones]) {
    const c = sim.entries?.get?.(uid);
    if (c && c.hp > 0) continue;
    raid.clones.delete(uid);
    e.hp = Math.min(Number(e.hpMax) || 1, (Number(e.hp) || 0) + (Number(e.hpMax) || 0) * HADES_CLONE_HEAL);
  }
  // Faux : mêmes PV / bouclier que le vrai à tout instant (barres identiques).
  for (const uid of raid.clones) {
    const c = sim.entries?.get?.(uid);
    if (!c || !(c.hp > 0)) continue;
    c.hp = Math.max(1, Number(e.hp) || 1);
    c.sh = Math.max(0, Number(e.sh) || 0);
    c.hpMax = e.hpMax;
    c.shMax = e.shMax;
  }
  if (raid.splitNo >= HADES_SPLIT_AT.length) return;
  if (!(Number(e.raidFloor) > 0)) {
    e.raidFloor = splitFloor(e, raid.splitNo);
    e.raidShieldOn = false;
  }
  // Palier atteint : pas de bulle affichée, il explose au tick suivant.
  e.raidNoIsh = true;
  if (e.raidShieldOn !== true) return;
  const res = sim.hadesSplit?.(e.uid, HADES_CLONE_TYPE, 2);
  if (!res?.real) return;
  raid.splitNo += 1;
  raid.realUid = res.real;
  for (const uid of res.clones) raid.clones.add(uid);
  const real = sim.entries.get(res.real);
  if (real) {
    real.raidShieldOn = false;
    real.raidFloor = raid.splitNo < HADES_SPLIT_AT.length ? splitFloor(real, raid.splitNo) : 0;
  }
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
  if (alive.length > 0 || now < raid.restoredUntil) {
    raid.lastAliveAt = now;
    raid.wiped = false;
  } else {
    raid.wiped = true;
    if (now - raid.lastAliveAt >= HADES_RAID_WIPE_MS) { failRaid(sim, now); return; }
  }

  const s = raid.stage;
  if (raid.sub === "mobs") {
    if (!phaseCleared(sim, hadesMobPhase(s), now)) return;
    raid.sub = "emperor";
    setPhases(sim, [hadesEmperorPhase(s)], now);
    return;
  }

  // Emperor.
  const e = emperorEntry(sim);
  if (e) {
    raid.seen.add(hadesEmperorPhase(s));
    if (HADES_STAGES[s - 1]?.split) tickSplit(sim, e);
    return;
  }
  if (!raid.realUid && !phaseCleared(sim, hadesEmperorPhase(s), now)) return;
  // Vrai Emperor mort : les faux meurent sans rien rendre.
  try { sim.killSilently?.([...raid.clones]); } catch {}
  raid.clones = new Set();
  raid.realUid = null;
  raid.stagesDone = s;
  if (s >= HADES_STAGE_COUNT) { finishRaid(sim, now); return; }
  // Entracte : portails gauche / droite, attente du groupe dans le sas.
  try { sim.setRaidPhases([], {}); } catch {}
  raid.phase = "idle";
  raid.sub = "";
  raid.stage = s + 1;
  raid.endsAt = 0;
  raid.continued = new Set();
  raid.passedIds = [];
  raid.presentAtEnd = new Set(players.map((p) => p.pid));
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

  if (raid.phase === "done" || raid.phase === "failed") {
    if (now >= raid.endsAt) closeRaid(sim);
    return;
  }
  if (raid.closed) return;
  if (raid.phase === "run") { tickRun(players, sim, ctx, now); return; }

  // idle | countdown : tout le groupe présent sur la map, vivant, dans le sas.
  const groups = groupsHere(players.filter((p) => !raid.finished.has(p.pid)), ctx);
  const first = !raid.everRun;
  // Entre deux phases : il faut avoir pris le portail de gauche (ou être
  // revenu par l'entrée) ; être simplement dans le sas ne suffit pas.
  const isIn = (m) => m.alive && m.inBox
    && (first || raid.continued.has(m.pid) || !raid.presentAtEnd.has(m.pid));
  const ready = (g) => {
    const inside = g.members.filter(isIn).length;
    if (inside < HADES_RAID_MIN || inside > HADES_RAID_MAX) return false;
    // 1re phase : tous les membres en ligne ; ensuite : tous ceux qui sont
    // sur la map (un membre resté à la base n'empêche pas de repartir).
    return first ? inside >= g.online : inside >= g.members.length;
  };
  const pinned = raid.groupId ? groups.find((g) => g.id === raid.groupId) : null;
  const shown = pinned || (first ? [...groups].sort((a, b) => b.members.length - a.members.length)[0] : null) || null;
  raid.readyCount = shown ? shown.members.filter(isIn).length : 0;
  raid.passedIds = first ? [] : players
    .filter((p) => raid.continued.has(p.pid) || !raid.presentAtEnd.has(p.pid))
    .map((p) => p.pid).sort();
  raid.readyNeed = shown ? Math.max(HADES_RAID_MIN, first ? shown.online : shown.members.length) : HADES_RAID_MIN;

  if (raid.phase === "countdown") {
    if (!pinned || !ready(pinned)) {
      raid.phase = "idle";
      if (first) raid.groupId = null;
      raid.endsAt = 0;
      return;
    }
    if (now < raid.endsAt) return;
    for (const m of pinned.members) raid.participants.add(m.pid);
    startStage(sim, now);
    return;
  }

  const g = first ? groups.find(ready) : (pinned && ready(pinned) ? pinned : null);
  if (!g) return;
  raid.groupId = g.id;
  raid.phase = "countdown";
  raid.endsAt = now + HADES_RAID_COUNTDOWN_MS;
}

// Point d'entrée par défaut (outil de diagnostic).
export const HADES_ENTRY = HADES_ENTRY_POINT;
