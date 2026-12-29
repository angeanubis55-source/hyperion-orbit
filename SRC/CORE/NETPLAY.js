// SRC/CORE/NETPLAY.js — Etape 1 multi : se voir a 2 sur la meme map.
// Le WebSocket est obligatoire sur les cartes partagees. Les Galaxy Gates
// restent des instances privees locales, avec la session serveur conservee.
// Protocole compatible SCRIPTS/MULTI_SERVER.js (rooms par map, snapshot 20 Hz).

import { netSalvoPlan } from "./NET_SALVO.js";
import { NETWORK_TIMING_GRACE_SEC } from "./NETWORK_TIMING.js";
import { sanitizeAbilityFxList } from "./ABILITY_FX.js";
import { reliableTimeout, safeReload } from "./SAFE_RELOAD.js";

// Tag d'aptitude des hits d'exécution (one-shots vérifiés serveur).
// Borné strictement : tout le reste est ignoré à l'envoi comme en réception.
const ABILITY_HIT_RE = /^ability_[a-z0-9_-]{1,64}$/;
function abilityHitTag(value) {
  const key = String(value || "").toLowerCase();
  return ABILITY_HIT_RE.test(key) ? key : "";
}

// Aptitudes camouflage : jamais affichées en distant (défense en
// profondeur — le serveur ne les diffuse déjà pas).
const ABILITY_CLOAK_SKILLS = new Set([
  "ability_admin-ultimate-cloaking",
  "ability_spearhead_ultimate-cloak",
  "ability_spearhead-plus_ultimate-cloak",
]);

let ws = null;
let myId = "";
let connected = false;
// Le temps de simulation en ligne est gagne avec les ticks du serveur.
// Accelerer performance.now()/les timers ne cree pas de temps de jeu.
let simulationServerAt = null;
let simulationCredit = 0;
let simulationRequested = 0;
let simulationWindowAt = null;
let simulationAbnormalWindows = 0;
let simulationBlocked = false;
export function netSpeedGuardActive() { return simulationBlocked; }
function setSimulationBlocked(blocked) {
  const previous = simulationBlocked;
  simulationBlocked = blocked === true;
  if (simulationBlocked) simulationCredit = 0;
  if (previous !== simulationBlocked) {
    try { window.dispatchEvent(new CustomEvent("orbit:speed-guard", { detail: { blocked: simulationBlocked, recovered: previous && !simulationBlocked } })); } catch {}
  }
}
function sanitizeVoltChain(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 10).filter(p => p && p.id && Number.isFinite(Number(p.x)) && Number.isFinite(Number(p.y)))
    .map(p => ({ id: String(p.id).slice(0, 64), x: Number(p.x), y: Number(p.y) }));
}
function readVoltLinkFx(value, now, serverNow, previous) {
  if (!value?.chain?.length) return null;
  if (Number(previous?.at) === Number(value.at)) return previous;
  return { at: Number(value.at), startedAt: now - Math.max(0, serverNow - Number(value.at)), chain: sanitizeVoltChain(value.chain) };
}
function readHyperionFx(value, now, serverNow, previous) {
  if (!value || !(Number(value.until) > serverNow)) return null;
  if (previous && previous.from === Number(value.from)) return previous;
  return { from: Number(value.from), startedAt: now - Math.max(0, serverNow - Number(value.from)),
    duration: Math.max(0, (Number(value.until) - Number(value.from)) / 1000),
    x: Number(value.x) || 0, y: Number(value.y) || 0, target: String(value.target || "").slice(0, 64) };
}
function readTbrClones(value, previous = []) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 2).map((point, index) => {
    if (!Array.isArray(point) || !point.slice(0, 3).every(n => Number.isFinite(Number(n))) || point.length !== 3) return null;
    const x = Number(point[0]), y = Number(point[1]), angle = Number(point[2]);
    const clone = previous[index] || {};
    const snap = !previous[index] || Math.hypot(x - Number(clone.rx), y - Number(clone.ry)) > 1500;
    Object.assign(clone, { x, y, angle,
      rx: snap ? x : clone.rx, ry: snap ? y : clone.ry,
      rangle: snap ? angle : clone.rangle });
    return clone;
  }).filter(Boolean);
}
function readHoloClones(value, previous = []) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 4).filter(p => Array.isArray(p) && p.length === 4 && p.slice(1).every(Number.isFinite)).map(p => {
    const old = previous.find(c => c.id === String(p[0]));
    return { id: String(p[0]), x: p[1], y: p[2], angle: p[3], rx: old?.rx ?? p[1], ry: old?.ry ?? p[2], rangle: old?.rangle ?? p[3] };
  });
}
function observeSimulationClock(at) {
  if (!Number.isFinite(at) || at <= 0) return;
  if (simulationServerAt === null) {
    simulationServerAt = at;
    simulationWindowAt = at;
    return;
  }
  if (at <= simulationServerAt) return; // doublon ou paquet ancien
  simulationCredit = simulationBlocked ? 0 : Math.min(1.25, simulationCredit + (at - simulationServerAt) / 1000);
  simulationServerAt = at;
  const seconds = (at - simulationWindowAt) / 1000;
  if (seconds >= 5) {
    const abnormal = simulationRequested > seconds * 3;
    // Une premiere fenetre peut se terminer sur un vieux paquet retenu
    // par le reseau. Confirmer sur la suivante avant de suspendre la session.
    simulationAbnormalWindows = abnormal ? simulationAbnormalWindows + 1 : 0;
    const confirmed = simulationAbnormalWindows >= 2;
    if (confirmed) setSimulationBlocked(true);
    if ((confirmed || simulationBlocked) && ws?.readyState === 1) {
      try { ws.send(JSON.stringify({ t: "clockReport", requestedSeconds: simulationRequested, serverSeconds: seconds })); } catch {}
    }
    simulationRequested = 0;
    simulationWindowAt = at;
  }
}
export function netSimulationStep(requestedSeconds) {
  const requested = Math.max(0, Math.min(1.25, Number(requestedSeconds) || 0));
  if (suspended) return 0;
  if (simulationServerAt === null) return netConnected() ? 0 : requested;
  simulationRequested += requested;
  if (simulationBlocked) return 0;
  // Dette fixe pour absorber aussi les retards ponctuels des snapshots a 20 Hz.
  // Elle est remboursee : frames et reconnexions ne multiplient pas la marge.
  const step = Math.min(requested, Math.max(0, simulationCredit + NETWORK_TIMING_GRACE_SEC));
  simulationCredit -= step;
  return step;
}
export function netGameTimeMs() {
  return simulationServerAt !== null ? simulationServerAt : Date.now();
}
// Génération du socket : un onclose périmé (ancien socket fermé après une
// reconnect déjà relancée) ne doit jamais purger l'état du nouveau socket
// ni ouvrir un doublon de connexion.
let wsGen = 0;
// Authentifie (token compte envoye au hello) : id stable, pseudo du compte.
let netAuthed = false;
export function netIsAuthed() {
  return netAuthed;
}
function netToken() {
  try { return String(localStorage.getItem("orbit_token") || ""); } catch { return ""; }
}
// Instance privee (ex : Galaxy Gates) : ni envoi ni etat partage.
let suspended = false;
export function suspendNetplay(v) {
  const nv = v === true;
  if (nv === suspended) return;
  suspended = nv;
  if (nv) {
    remotes.clear();
    netNpcs.clear();
    netDeaths.clear();
    netGone = [];
    netBoxes.clear();
    lastBoxSyncMs = 0;
    lastBoxFullSyncMap = "";
    netBoxInbox.length = 0;
    pendingNetBoxClaims.clear();
    netDmgInbox.length = 0; netHealInbox.length = 0;
    netStationDmgInbox.length = 0;
    netClanBases = [];
    netStationOwners = [];
    try { netStationDmgSeen.clear(); } catch {}
    netShotInbox.length = 0;
    netPvpKillInbox.length = 0;
    netNpcRewardReceipts.clear();
    try { netLowRaid = null; } catch {}
    netWinterGate = null;
    netWinterGateReward = null;
    netPvpPetKillInbox.length = 0;
    netPvpLootInbox.length = 0;
    netPvpLootTakeInbox.length = 0;
    netAdminKickInbox.length = 0;
    netAdminBoomInbox.length = 0;
    netAuctionInbox.length = 0;
    netGroup = null;
    netGroupInviteInbox.length = 0;
    netGroupNoticeInbox.length = 0;
    netGroupPingInbox.length = 0;
    netWhisperInbox.length = 0;
    netFriendRequestInbox.length = 0;
    netFriendsDirty = false;
    netFriendsOnline = [];
    netClanDirty = false;
    netMyClanTag = "";
    netDiploAlly.clear();
    netDiploNap.clear();
    netDiploWar.clear();
    lastNpcSnapMs = 0;
    try { if (ws && ws.readyState === 1) ws.close(); } catch {}
    ws = null;
    connectTried = false;
    connected = false;
    netAuthed = false;
    lastLatencyMs = null;
    netChatInbox.length = 0;
  }
}
export function netSuspended() {
  return suspended;
}
// Instance perso (Galaxy Gates) : socket GARDÉ pour les canaux globaux
// (tchat, enchères), gameplay partagé coupé (pas de présence, pas de
// NPC/PvP distants). Le gameplay gate reste 100 % local comme avant.
let instanceMode = false;
export function netInInstance() {
  return instanceMode === true;
}
export function netConnected() {
  try {
    return connected === true && !!ws && ws.readyState === 1;
  } catch {
    return false;
  }
}
// Heartbeat (vrai jeu multi) : ping 3 s serveur -> pong.
// lastPongMs = preuve de vie ; lastHelloAckMs = hello traité (sas d'entrée).
let lastPongMs = 0;
let lastHelloAckMs = 0;
let lastLatencyMs = null;
let lastServerMessageMs = 0;
let heartbeatTimer = null;
let lastDisconnect = null;
export function netServerMessageAge() {
  return lastServerMessageMs ? Math.max(0, Date.now() - lastServerMessageMs) : Infinity;
}
function stopHeartbeat() {
  if (heartbeatTimer != null) clearInterval(heartbeatTimer);
  heartbeatTimer = null;
}
// Version du serveur (pong) : le moteur recharge la page si elle diffère
// de celle du boot (mise à jour déployée : git pull + restart serveur).
let srvVersionSeen = "";
export function netServerVersion() {
  return srvVersionSeen;
}
export function netLatencyMs() {
  return netConnected() && Number.isFinite(lastLatencyMs) ? lastLatencyMs : null;
}
export function netPongAge() {
  try {
    if (!lastPongMs) return Infinity;
    return Math.max(0, Date.now() - lastPongMs);
  } catch {
    return Infinity;
  }
}
export function netHelloAckAge() {
  try {
    if (!lastHelloAckMs) return Infinity;
    return Math.max(0, Date.now() - lastHelloAckMs);
  } catch {
    return Infinity;
  }
}
export function sendPing() {
  if (suspended) return false;
  if (!ws || ws.readyState !== 1) return false;
  try {
    ws.send(JSON.stringify({ t: "ping", t0: Date.now() }));
    flushGameLogOutbox();
    return true;
  } catch {
    return false;
  }
}
// Journal du jeu : une copie part au serveur (lecture par l'admin), par
// paquets de 50 avec le battement de cœur. Hors ligne, les 500 dernières
// lignes attendent la reconnexion.
const gameLogOutbox = [];
export function queueGameLogForServer(text, type, at) {
  const value = String(text ?? "").trim().slice(0, 300);
  if (!value) return;
  gameLogOutbox.push({ text: value, type: String(type || "info").slice(0, 16), at: Number(at) || Date.now() });
  if (gameLogOutbox.length > 500) gameLogOutbox.splice(0, gameLogOutbox.length - 500);
}
function flushGameLogOutbox() {
  if (!gameLogOutbox.length || !ws || ws.readyState !== 1) return;
  const list = gameLogOutbox.splice(0, 50);
  try { ws.send(JSON.stringify({ t: "glog", list })); } catch { gameLogOutbox.unshift(...list); }
}
// Reconnexion volontaire (sas / écran de reconnexion) : casse le socket
// douteux puis relance le cycle (hello auto à l'ouverture).
export function forceNetReconnect() {
  if (noReconnect) return;
  // Socket en fermeture : attendre son onclose, seul a porter le code 4001
  // (session remplacee). Sinon l'ancien onglet reprendrait la main au nouveau.
  if (ws && ws.readyState === 2) {
    const now = Date.now();
    if (!socketClosingSince) socketClosingSince = now;
    if (now - socketClosingSince < SOCKET_CLOSING_GRACE_MS) return;
  }
  socketClosingSince = 0;
  stopHeartbeat();
  wsGen++; // Invalide aussi les callbacks executes pendant close().
  try {
    connectTried = false;
    connected = false;
    netAuthed = false;
    try {
      if (ws) ws.close();
    } catch {}
    ws = null;
  } catch {}
  try {
    ensureNetplayConnection();
  } catch {}
}
// Purge du gameplay partagé à l'entrée en instance (distants, NPC, box,
// tirs, PvP) : tchat + enchères conservés, socket conservé.
function clearInstanceGameplay() {
    remotes.clear();
    netNpcs.clear();
    netDeaths.clear();
    netGone = [];
    netBoxes.clear();
    lastBoxSyncMs = 0;
    lastBoxFullSyncMap = "";
    netBoxInbox.length = 0;
    pendingNetBoxClaims.clear();
    netDmgInbox.length = 0; netHealInbox.length = 0;
    netStationDmgInbox.length = 0;
    netClanBases = [];
    netStationOwners = [];
    try { netStationDmgSeen.clear(); } catch {}
    netShotInbox.length = 0;
    netSkillInbox.length = 0;
    netPvpKillInbox.length = 0;
    netNpcRewardReceipts.clear();
    try { netLowRaid = null; } catch {}
    netWinterGate = null;
    netWinterGateReward = null;
    netPvpPetKillInbox.length = 0;
    netPvpLootInbox.length = 0;
    netPvpLootTakeInbox.length = 0;
    netAdminKickInbox.length = 0;
    netAdminBoomInbox.length = 0;
  selfServ = null;
  lastNpcSnapMs = 0;
}
export function setNetInstanceMode(v) {
  const nv = v === true;
  if (nv === instanceMode) return;
  instanceMode = nv;
  if (nv) {
    try {
      clearInstanceGameplay();
    } catch {}
    // Force l'annonce {t:"map", instance:true} au prochain envoi.
    lastMapSent = "";
  } else {
    // Au retour : la room est rejointe via le prochain {t:"map"}.
    lastMapSent = "";
  }
}
let lastSendMs = 0;
let lastLocalBuildMs = -Infinity;
let pendingLocal = null;
let lastMapSent = "";
// Derniere correction serveur appliquee (renvoyee dans chaque pos).
let appliedCorrectionSeq = 0;
const remotes = new Map(); // id -> { ...state, rx, ry, lastSeen }
// NPC partages (serveur autoritaire) : uid -> snapshot + interpolation.
const netNpcs = new Map();
// Journal des kills serveur : uid -> { killer, at }. Survit au respawn
// instantane pour trancher les recompenses (le killer touche, l'autre non).
const netDeaths = new Map();
// Retraits sans mort (despawn de vague Cubikon) : purge immediate cote client.
let netGone = [];
export function drainNetGone() {
  if (!netGone.length) return [];
  const out = netGone;
  netGone = [];
  return out;
}
let lastNpcSnapMs = 0;
const NET_SEND_INTERVAL_MS = 50;
// Prediction visuelle des mouvements distants. Pleine vitesse pendant les
// petits trous reseau, puis freinage progressif : le joueur ne se fige pas
// net et ne repart pas par bonds lorsque sa connexion fluctue.
// Fenetre elargie pour les onglets en arriere-plan : un navigateur bride les
// timers d'un onglet masque (~1 Hz), donc les positions d'un joueur qui farme
// en onglet reduit arrivent 1x/s. Sans prediction longue, son vaisseau se fige
// puis "teleporte" a chaque paquet. A 20 Hz sain, l'age des samples reste
// sous ~150 ms : cet elargissement ne change rien pour les connexions saines.
const NET_PREDICTION_FULL_MS = 1100;
const NET_PREDICTION_BRAKE_MS = 900;
const NET_MAX_ESTIMATED_SPEED = 1500;
// Rendu fidele des joueurs distants : interpolation tamponnee.
// Chaque position recue porte l'instant ou le jeu de l'emetteur l'a produite
// (ct, son horloge, relayee par le serveur avec les 4 dernieres positions).
// Le vaisseau est rejoue un court instant dans le passe, ENTRE deux positions
// reellement vecues : position et orientation viennent du meme instant, sans
// virage devine ni prediction en avant (fini les cercles fantomes et le
// vaisseau tourne avant d'etre arrive). Le delai s'adapte a la regularite
// mesuree du flux : ~100 ms en 20 Hz sain, ~1 s pour un onglet reduit (1 Hz).
const NET_INTERP_MIN_DELAY_MS = 60;
const NET_INTERP_MAX_DELAY_MS = 1300;
const NET_INTERP_MARGIN_MS = 15;
// Paquet en retard : on prolonge la derniere vitesse au plus 120 ms, puis on
// attend (le petit ecart est ensuite resorbe en douceur, jamais teleporte).
const NET_INTERP_MAX_EXTRAP_MS = 120;
const NET_INTERP_MAX_SAMPLES = 64;
// Ecart visuel residuel (paquet tardif) : resorbe en ~0,1 s.
const NET_INTERP_ERROR_TAU = 0.1;
const netPerf = {
  messages: 0, snapshots: 0, bytes: 0, snapshotPlayers: 0, snapshotNpcs: 0,
  maxCorrection: 0, startedAt: Date.now(),
};

function netWrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function resetRemoteMotion(r, timeline, keepClock) {
  r.motionBuf = [];
  r.motionT = NaN;
  r.motionErrX = 0;
  r.motionErrY = 0;
  r.motionErrA = 0;
  if (!keepClock || r.motionTl !== timeline) {
    r.motionTl = timeline;
    r.motionClk = NaN;
    r.motionJit = 0;
    r.motionArrI = NET_SEND_INTERVAL_MS;
    r.motionArrAt = NaN;
    r.motionDelay = NaN;
  }
}

// Position + orientation du joueur distant a l'instant t (horloge emetteur).
function remoteMotionAt(r, t) {
  const buf = r.motionBuf;
  const n = Array.isArray(buf) ? buf.length : 0;
  if (!n) return null;
  const first = buf[0];
  if (!(t > first.t)) return { x: first.x, y: first.y, a: first.a };
  const last = buf[n - 1];
  if (t >= last.t) {
    const ext = Math.min(NET_INTERP_MAX_EXTRAP_MS, t - last.t) / 1000;
    let x = last.x + last.vx * ext, y = last.y + last.vy * ext;
    // Jamais au-dela de la destination connue.
    if (r.moving === true) {
      const tx = Number(r.dx) - last.x, ty = Number(r.dy) - last.y;
      if (tx * last.vx + ty * last.vy > 0 && Math.hypot(x - last.x, y - last.y) > Math.hypot(tx, ty)) {
        x = Number(r.dx);
        y = Number(r.dy);
      }
    }
    return { x, y, a: last.a };
  }
  let i = n - 1;
  while (i > 1 && buf[i - 1].t > t) i--;
  const a = buf[i - 1], b = buf[i];
  const span = Math.max(1, b.t - a.t);
  const u = Math.max(0, Math.min(1, (t - a.t) / span));
  // Hermite : la courbe passe par les deux positions vecues en respectant
  // leurs vitesses (virages arrondis comme en vrai). Tangentes bornees par
  // la corde : un depart/arret ne fait jamais deborder la trajectoire.
  const cap = Math.hypot(b.x - a.x, b.y - a.y) * 1.5;
  const tangent = (sample) => {
    let mx = sample.vx * span / 1000, my = sample.vy * span / 1000;
    const m = Math.hypot(mx, my);
    if (m > cap) {
      const f = m > 0 ? cap / m : 0;
      mx *= f;
      my *= f;
    }
    return [mx, my];
  };
  const [m0x, m0y] = tangent(a);
  const [m1x, m1y] = tangent(b);
  const u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  return {
    x: h00 * a.x + h10 * m0x + h01 * b.x + h11 * m1x,
    y: h00 * a.y + h10 * m0y + h01 * b.y + h11 * m1y,
    a: a.a + netWrapAngle(b.a - a.a) * u,
  };
}

// Range les positions recues dans le tampon du joueur distant.
function ingestRemoteMotion(r, p, ctx) {
  const now = ctx.now;
  const vmax = Math.max(50, Number(r.vmax) || 400);
  const frozen = ctx.frozen === true;
  let timeline = "s";
  let samples = null;
  const tr = p.tr;
  if (Array.isArray(tr) && tr.length >= 6 && tr.length <= 60 && tr.length % 6 === 0) {
    samples = [];
    for (let i = 0; i < tr.length; i += 6) {
      const t = Number(tr[i]), sx = Number(tr[i + 1]), sy = Number(tr[i + 2]);
      if (!Number.isFinite(t) || !Number.isFinite(sx) || !Number.isFinite(sy)) continue;
      let svx = frozen ? 0 : Number(tr[i + 3]) || 0;
      let svy = frozen ? 0 : Number(tr[i + 4]) || 0;
      const spd = Math.hypot(svx, svy);
      if (spd > vmax * 1.05) {
        svx *= vmax * 1.05 / spd;
        svy *= vmax * 1.05 / spd;
      }
      samples.push({ t, x: sx, y: sy, vx: svx, vy: svy, a: Number(tr[i + 5]) || 0 });
    }
    samples.sort((m, o) => m.t - o.t);
    if (samples.length) timeline = "c";
    else samples = null;
  }
  // Serveur sans trace (ancienne version) : position du snapshot, datee
  // par l'horloge serveur.
  if (!samples) {
    samples = [{ t: Number(ctx.sourceAt) || now, x: ctx.x, y: ctx.y, vx: ctx.vx, vy: ctx.vy, a: Number(p.angle) || 0 }];
  }
  const sameLine = !ctx.reset && r.motionTl === timeline && Array.isArray(r.motionBuf);
  const before = sameLine && Number.isFinite(r.motionT) ? remoteMotionAt(r, r.motionT) : null;
  if (!sameLine) resetRemoteMotion(r, timeline, ctx.reset && r.motionTl === timeline && Array.isArray(r.motionBuf));
  let snapped = !sameLine;
  let newest = null;
  for (const sample of samples) {
    const last = r.motionBuf[r.motionBuf.length - 1];
    if (last && sample.t <= last.t) {
      if (sample.t >= last.t - 3000) continue;
      // Horloge de l'emetteur repartie de zero (page rechargee).
      resetRemoteMotion(r, timeline, false);
      snapped = true;
    } else if (last) {
      const gap = Math.max(0.001, (sample.t - last.t) / 1000);
      if (Math.hypot(sample.x - last.x, sample.y - last.y) > Math.max(1500, vmax * gap * 2.5 + 200)) {
        // Saut impossible en vol (portail, reapparition) : pas de glissade.
        resetRemoteMotion(r, timeline, true);
        snapped = true;
      }
    }
    r.motionBuf.push(sample);
    newest = sample;
  }
  if (newest) {
    // Horloge emetteur -> horloge locale : le paquet le plus rapide fait
    // reference, le retard des autres mesure le jitter a absorber.
    const off = now - newest.t;
    if (!Number.isFinite(r.motionClk) || off < r.motionClk) r.motionClk = off;
    const lag = off - r.motionClk;
    if (lag > r.motionJit) r.motionJit += (lag - r.motionJit) * 0.5;
    if (Number.isFinite(r.motionArrAt)) {
      const gapA = Math.min(NET_INTERP_MAX_DELAY_MS, now - r.motionArrAt);
      if (gapA > r.motionArrI) r.motionArrI += (gapA - r.motionArrI) * 0.5;
    }
    r.motionArrAt = now;
  }
  const buf = r.motionBuf;
  const rt = Number.isFinite(r.motionT) ? r.motionT : -Infinity;
  let drop = 0;
  while (drop < buf.length - 2 && buf[drop + 1].t <= rt) drop++;
  drop = Math.max(drop, buf.length - NET_INTERP_MAX_SAMPLES);
  if (drop > 0) buf.splice(0, drop);
  if (snapped) {
    r.motionErrX = 0;
    r.motionErrY = 0;
    r.motionErrA = 0;
  } else if (before) {
    // Le rendu ne saute jamais : l'ecart entre l'ancienne et la nouvelle
    // estimation au meme instant est resorbe en douceur.
    const after = remoteMotionAt(r, r.motionT);
    if (after) {
      const ex = Number(r.motionErrX || 0) + before.x - after.x;
      const ey = Number(r.motionErrY || 0) + before.y - after.y;
      if (Math.hypot(ex, ey) < 800) {
        r.motionErrX = ex;
        r.motionErrY = ey;
        r.motionErrA = netWrapAngle(Number(r.motionErrA || 0) + netWrapAngle(before.a - after.a));
      } else {
        r.motionErrX = 0;
        r.motionErrY = 0;
        r.motionErrA = 0;
      }
    }
  }
}

// Position de rendu du joueur distant pour cette image.
function renderRemoteMotion(r, now, frameDt) {
  const buf = r.motionBuf;
  if (!Array.isArray(buf) || !buf.length || !Number.isFinite(r.motionClk)) {
    r.rx = Number(r.x) || 0;
    r.ry = Number(r.y) || 0;
    r.rangle = netWrapAngle(Number(r.angle) || 0);
    return;
  }
  const dtMs = frameDt * 1000;
  // Derive lente toleree entre les deux horloges.
  r.motionClk += dtMs * 0.001;
  r.motionJit *= Math.exp(-frameDt / 4);
  r.motionArrI = NET_SEND_INTERVAL_MS + (r.motionArrI - NET_SEND_INTERVAL_MS) * Math.exp(-frameDt / 4);
  const wanted = Math.max(NET_INTERP_MIN_DELAY_MS, Math.min(NET_INTERP_MAX_DELAY_MS,
    r.motionJit + r.motionArrI + NET_INTERP_MARGIN_MS));
  const delay = Number.isFinite(r.motionDelay) ? r.motionDelay : wanted;
  r.motionDelay = delay + (wanted - delay) * (1 - Math.exp(-(wanted > delay ? 6 : 0.7) * frameDt));
  const target = now - r.motionClk - r.motionDelay;
  let t = r.motionT;
  if (!Number.isFinite(t) || Math.abs(target - (t + dtMs)) > 600) {
    t = target;
  } else {
    // Le temps de rendu avance toujours ; il accelere/ralentit de 15 % au
    // plus pour suivre le delai voulu (aucun retour en arriere visible).
    const err = target - (t + dtMs);
    t += dtMs + Math.max(-0.15 * dtMs, Math.min(0.15 * dtMs, err * (1 - Math.exp(-3 * frameDt))));
  }
  r.motionT = t;
  const at = remoteMotionAt(r, t);
  const decay = Math.exp(-frameDt / NET_INTERP_ERROR_TAU);
  r.motionErrX = Number(r.motionErrX || 0) * decay;
  r.motionErrY = Number(r.motionErrY || 0) * decay;
  r.motionErrA = Number(r.motionErrA || 0) * decay;
  r.rx = at.x + r.motionErrX;
  r.ry = at.y + r.motionErrY;
  // Orientation instantanée (plus de virage de 0,1 s, comme notre vaisseau).
  r.rangle = netWrapAngle(at.a + r.motionErrA);
  const errD = Math.hypot(r.motionErrX, r.motionErrY);
  if (errD > netPerf.maxCorrection) netPerf.maxCorrection = Math.round(errD);
}

function predictionLeadSeconds(sampleAgeMs) {
  const age = Math.max(0, Number(sampleAgeMs) || 0);
  if (age <= NET_PREDICTION_FULL_MS) return age / 1000;
  const extra = Math.min(NET_PREDICTION_BRAKE_MS, age - NET_PREDICTION_FULL_MS);
  // Integrale d'une vitesse qui descend lineairement de 100 % a 0 %.
  const easedExtra = extra * (1 - extra / (2 * NET_PREDICTION_BRAKE_MS));
  return (NET_PREDICTION_FULL_MS + easedExtra) / 1000;
}

function estimateVelocity(prev, x, y, now, xKey = "x", yKey = "y", sourceAt = now) {
  if (!prev) return { vx: 0, vy: 0 };
  // L'horloge serveur evite les pics quand plusieurs snapshots retardes
  // arrivent en rafale dans la meme milliseconde sur le client.
  const previousAt = Number(prev.sourceAt || prev.sampleAt || prev.lastSeen || sourceAt);
  const elapsed = Math.max(1, Number(sourceAt) - previousAt) / 1000;
  const vx = (x - Number(prev[xKey] ?? x)) / elapsed;
  const vy = (y - Number(prev[yKey] ?? y)) / elapsed;
  const speed = Math.hypot(vx, vy);
  if (!(speed > NET_MAX_ESTIMATED_SPEED)) return { vx, vy };
  const scale = NET_MAX_ESTIMATED_SPEED / speed;
  return { vx: vx * scale, vy: vy * scale };
}

// Appelé par le moteur dès qu'un saut/respawn change de carte. La purge ne
// doit pas attendre le prochain paquet 20 Hz, sinon l'ancien snapshot peut
// être rendu une image sur la nouvelle carte.
export function clearNetplayGameplay() {
  clearInstanceGameplay();
  lastNpcSnapMs = performance.now();
  lastMapSent = "";
}
// Box ambiantes : miroir de l'etat entierement autoritaire du serveur.
const netBoxes = new Map(); // slotUid -> { type, x, y }
const netBoxInbox = [];
// Horodatage (performance.now) de la derniere preuve de vie box
// (boxesSync / list / spawn) : le moteur redemande une sync complete
// quand la map est vide sans nouvelles (sync initiale perdue au refresh).
let lastBoxSyncMs = 0;
let lastBoxFullSyncMap = "";
// Une collecte reste reservee localement jusqu'a la reponse autoritaire du
// serveur. Cela empeche une liste retardee de faire reapparaitre la box.
const pendingNetBoxClaims = new Set();
// Echo de soi pour le PvP (PV autoritaires serveur).
let selfServ = null;
export function getNetSelf() {
  if (!selfServ) return null;
  // Ne pas reappliquer la meme duree a chaque frame pendant un trou reseau.
  const elapsed = Math.max(0, (performance.now() - selfServ.at) / 1000);
  return { ...selfServ, slowT: Math.max(0, selfServ.slowT - elapsed),
    freezeT: Math.max(0, selfServ.freezeT - elapsed), iemT: Math.max(0, selfServ.iemT - elapsed),
    ishT: Math.max(0, selfServ.ishT - elapsed), jamT: Math.max(0, (selfServ.jamT || 0) - elapsed),
    jamxT: Math.max(0, (selfServ.jamxT || 0) - elapsed), abilityFxElapsed: elapsed,
    sprT: Math.max(0, (selfServ.sprT || 0) - elapsed),
    sprCastT: Math.max(0, (selfServ.sprCastT || 0) - elapsed),
    sprCd: Math.max(0, (selfServ.sprCd || 0) - elapsed),
    lastStandCd: Math.max(0, (selfServ.lastStandCd || 0) - elapsed),
    forcedLock: elapsed < selfServ.forcedLockT ? selfServ.forcedLock : "",
    redirectSilenceT: Math.max(0, (selfServ.redirectSilenceT || 0) - elapsed),
    disarrayT: Math.max(0, (selfServ.disarrayT || 0) - elapsed),
    voltBackupT: Math.max(0, (selfServ.voltBackupT || 0) - elapsed),
    voltBackupCd: Math.max(0, (selfServ.voltBackupCd || 0) - Math.max(0, elapsed - (selfServ.voltBackupT || 0))) };
}
// Feed degats allies : { uid, by, total } (chiffres sur la cible, sans effet).
const netDmgInbox = [];
// Feed réparation JPC : { uid, hp, sh } (chiffres +x sur le bot locké, sans effet).
const netHealInbox = [];
// Cargo du vaincu PvP : apparition a relayer + collectes a effacer.
const netPvpLootInbox = [];
// Kick admin : { reason } + explosions d'exclusion a afficher.
const netAdminKickInbox = [];
const netAdminBoomInbox = [];
export function drainNetAdminKickInbox() {
  if (!netAdminKickInbox.length) return [];
  return netAdminKickInbox.splice(0, netAdminKickInbox.length);
}
export function drainNetAdminBoomInbox() {
  if (!netAdminBoomInbox.length) return [];
  return netAdminBoomInbox.splice(0, netAdminBoomInbox.length);
}
// Deconnexion volontaire (kick) : ferme sans reconnect auto.
let noReconnect = false;
const SOCKET_CLOSING_GRACE_MS = 5000;
let socketClosingSince = 0;
export function netDisconnect() {
  noReconnect = true;
  stopHeartbeat();
  try { if (ws && ws.readyState === 1) ws.close(); } catch {}
  ws = null;
  connected = false;
}
// Bannissement temporaire : { reason, until } + popup bloquante moteur.
const netBannedInbox = [];
export function drainNetBannedInbox() {
  if (!netBannedInbox.length) return [];
  return netBannedInbox.splice(0, netBannedInbox.length);
}
// Sanction anticheat (kick + gel, modération) : { reason } + popup
// bloquante moteur, sans reconnect auto (comme un ban).
const netCheatInbox = [];
export function drainNetCheatInbox() {
  if (!netCheatInbox.length) return [];
  return netCheatInbox.splice(0, netCheatInbox.length);
}
const netPvpLootTakeInbox = [];
export function drainNetPvpLootInbox() {
  if (!netPvpLootInbox.length) return [];
  return netPvpLootInbox.splice(0, netPvpLootInbox.length);
}
export function drainNetPvpLootTakeInbox() {
  if (!netPvpLootTakeInbox.length) return [];
  return netPvpLootTakeInbox.splice(0, netPvpLootTakeInbox.length);
}
export function sendPvpLoot(ev) {
  if (suspended) return;
  if (!ws || ws.readyState !== 1 || !ev || typeof ev !== "object") return;
  try {
    const x = Math.round(Number(ev.x)), y = Math.round(Number(ev.y));
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (typeof ev.uid !== "string" || !ev.uid.startsWith("pvploot_")) return;
    if (typeof ev.onlyBy !== "string" || !ev.onlyBy) return;
    ws.send(JSON.stringify({ t: "pvpLoot", uid: ev.uid.slice(0, 64), x, y, onlyBy: String(ev.onlyBy).slice(0, 64) }));
  } catch {}
}
// GG Hades : portail de gauche entre deux phases (retour au sas, validé
// par le serveur qui renvoie une correction de position).
export function sendHadesContinue() {
  if (suspended) return;
  if (!ws || ws.readyState !== 1) return;
  try { ws.send(JSON.stringify({ t: "hadesContinue" })); } catch {}
}
export function sendPvpLootTake(ev) {
  if (suspended) return;
  if (!ws || ws.readyState !== 1 || !ev || typeof ev !== "object") return;
  try {
    if (typeof ev.uid !== "string" || !ev.uid.startsWith("pvploot_")) return;
    ws.send(JSON.stringify({ t: "pvpLootTake", uid: ev.uid.slice(0, 64) }));
  } catch {}
}
// Raid Low : dernier état broadcasté par le serveur (null si aucun).
let netLowRaid = null;
export function getNetLowRaid() {
  return netLowRaid;
}
// Run serveur (redémarrage détecté via welcome) : les joueurs sur la Low
// sont exclus vers le portail extérieur.
let netServerRun = "";
// Bouclier de redémarrage (voir ORBIT_ENGINE) : annoncé au serveur dans le
// hello et chaque pos. Lu au chargement : le refresh post-mise à jour le
// garde (sessionStorage) dès la toute première connexion.
let netRestartShield = (() => { try { return !!sessionStorage.getItem("orbit_restart_shield"); } catch { return false; } })();
export function setNetRestartShield(on) { netRestartShield = on === true; }
let netWelcomeAt = 0;
export function getNetWelcomeAt() { return netWelcomeAt; }
let netServerRestartAt = 0;
// Génération de restart consommée par le moteur (purge des entités réseau).
// Le seq serveur repart de zéro à chaque reboot : sans purge, un cadavre
// conservé (même uid, même seq) bloque la nouvelle incarnation et le NPC
// (ex : Empereur tué pendant son CD de 30 s) ne réapparaît jamais.
let netServerRestartGen = 0;
let netServerRestartSeen = 0;
export function getNetServerRestartAt() {
  return netServerRestartAt;
}
// Raid Low / QZ repris par le serveur après son redémarrage ("low" / "qz",
// "" sinon) : le joueur y reste au lieu d'être renvoyé dehors.
let netRaidResume = "";
export function getNetRaidResume() {
  return netRaidResume;
}
export function consumeNetServerRestart() {
  if (netServerRestartGen === netServerRestartSeen) return false;
  netServerRestartSeen = netServerRestartGen;
  return true;
}
// Recompenses PvP du serveur : { exp, honneur, mult, victim } a appliquer.
const netPvpKillInbox = [];
const netNpcRewardReceipts = new Map();
const netNpcRewardSeen = new Map();
let netNpcRewardHandler = null;
export function setNetNpcRewardHandler(handler) {
  netNpcRewardHandler = handler;
}
export function takeNetNpcReward(mapId, uid, seq) {
  const key = `${String(mapId || "").toLowerCase()}:${String(uid || "")}:${Number(seq) || 0}`;
  const reward = netNpcRewardReceipts.get(key) || null;
  if (reward) netNpcRewardReceipts.delete(key);
  return reward;
}
// Raid Low : récompense fixe de fin de run (uid low-raid-cache, seq variable).
// GG d'hiver : dernier état de la session (convoi, phase, chrono) et part
// de récompense de victoire (SCRIPTS/WINTER_GATE.js).
let netWinterGate = null;
let netWinterGateReward = null;
export function getNetWinterGate() {
  return netWinterGate;
}
export function takeNetWinterGateReward() {
  const reward = netWinterGateReward;
  netWinterGateReward = null;
  return reward;
}
export function takeNetLowRaidReward() {
  for (const [key, reward] of netNpcRewardReceipts) {
    if (String(key).includes(":low-raid-cache:")) {
      netNpcRewardReceipts.delete(key);
      return reward;
    }
  }
  return null;
}
// PET detruit : { victim, pet } pour le toast du tueur.
const netPvpPetKillInbox = [];
export function drainNetPvpPetKillInbox() {
  if (!netPvpPetKillInbox.length) return [];
  return netPvpPetKillInbox.splice(0, netPvpPetKillInbox.length);
}
export function drainNetPvpKillInbox() {
  if (!netPvpKillInbox.length) return [];
  return netPvpKillInbox.splice(0, netPvpKillInbox.length);
}
// Soleils personnels Invoke / Mindfire (top 10 dégâts) : { map, uid, seq,
// sunType, x, y }. Indépendant des récompenses de destruction (le joueur
// a pu quitter la map avant la mort).
const netSunInbox = [];
export function drainNetSunInbox() {
  if (!netSunInbox.length) return [];
  return netSunInbox.splice(0, netSunInbox.length);
}
// Mini-event dominical [ UFONIT ] : loterie module du top 10 dégâts
// ({ map, uid, seq, win, rarity, module }). Aucune soute ni récompense.
const netSundayInbox = [];
// Box Strike (Hitac enneigée) : tirage personnel à la mort d'un Hitac / Minion.
const netStrikeInbox = [];
export function drainNetStrikeInbox() {
  if (!netStrikeInbox.length) return [];
  return netStrikeInbox.splice(0, netStrikeInbox.length);
}
export function requestStrikeSync() {
  if (!ws || ws.readyState !== 1) return false;
  try { ws.send(JSON.stringify({ t: "strikeSyncReq" })); return true; } catch { return false; }
}
export function sendStrikeClaim(token) {
  if (!ws || ws.readyState !== 1) return false;
  const t = String(token || "").slice(0, 48);
  if (!t) return false;
  try { ws.send(JSON.stringify({ t: "strikeClaim", token: t })); return true; } catch { return false; }
}
export function drainNetSundayInbox() {
  if (!netSundayInbox.length) return [];
  return netSundayInbox.splice(0, netSundayInbox.length);
}
// Halos Mindfire : camouflage dissipé par le serveur ({ uid }).
const netDecloakInbox = [];
export function drainNetDecloakInbox() {
  if (!netDecloakInbox.length) return [];
  return netDecloakInbox.splice(0, netDecloakInbox.length);
}
// IEM d'un bot JPC : delock + anti-relock ({ by, x, y, until }).
const netIemHitInbox = [];
export function drainNetIemHitInbox() {
  if (!netIemHitInbox.length) return [];
  return netIemHitInbox.splice(0, netIemHitInbox.length);
}
// Bonhome Enneigée (GG d'hiver) : { kind: snow | iem | smb, by, x, y, radius, speed, targets }.
const netBossFxInbox = [];
export function drainNetBossFxInbox() {
  if (!netBossFxInbox.length) return [];
  return netBossFxInbox.splice(0, netBossFxInbox.length);
}
// Tirs allies exacts (vrais + faux) : { t:shot/rshot, ... } a jouer aussitot.
const netShotInbox = [];
// Canon à particules des autres joueurs (animation seulement).
const netPcannonInbox = [];
// IEM / ISH synchronises : evenement immediat pour casser les locks et
// demarrer les animations sans attendre le prochain snapshot.
const netSkillInbox = [];
export function drainNetSkillInbox() {
  if (!netSkillInbox.length) return [];
  return netSkillInbox.splice(0, netSkillInbox.length);
}
// Refus d'aptitude mouvement par le serveur : le client annule son effet
// local (convergence anti-rubber-band). { skill }.
const netSkillDenied = [];
export function drainNetSkillDenied() {
  if (!netSkillDenied.length) return [];
  return netSkillDenied.splice(0, netSkillDenied.length);
}
// Chat global : { from, text, at } recus ou rejoues (historique).
const netChatInbox = [];
// Un même message peut arriver une première fois en direct puis une seconde
// fois dans chatHistory lors d'une reconnexion/changement de carte. Le serveur
// conserve son timestamp (et son auteur) : on déduplique ici avant l'UI.
const netChatSeen = new Map();
export function drainNetChatInbox() {
  if (!netChatInbox.length) return [];
  return netChatInbox.splice(0, netChatInbox.length);
}
export function sendChat(text) {
  if (suspended) return false;
  if (!ws || ws.readyState !== 1) return false;
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!clean) return false;
  try {
    ws.send(JSON.stringify({ t: "chat", text: clean }));
    return true;
  } catch { return false; }
}
function pushChatMessage(m) {
  if (!m || typeof m !== "object") return;
  const from = String(m.from || "Pilote").slice(0, 20);
  const text = String(m.text || "").slice(0, 200);
  if (!text) return;
  const at = Number(m.at) || Date.now();
  const by = m.by != null ? String(m.by) : "";
  const key = `${by}\u0000${from}\u0000${at}\u0000${text}`;
  if (netChatSeen.has(key)) return;
  netChatSeen.set(key, at);
  // Limite mémoire : conserver assez d'entrées pour couvrir les historiques
  // rejoués, sans laisser la session grandir indéfiniment.
  while (netChatSeen.size > 500) netChatSeen.delete(netChatSeen.keys().next().value);
  if (netChatInbox.length > 100) netChatInbox.shift();
  netChatInbox.push({
    from, text, at, by, adminBlast: m.adminBlast === true,
    clan: String(m.clan || "").slice(0, 32),
    firm: String(m.firm || "").slice(0, 16),
  });
}
// Groupes + murmures + amis : canaux globaux comme le tchat
// (vivants même en Galaxy Gate, coupés seulement en suspend).
let netGroup = null; // null | { id, leader, members:[{id,pseudo,map,online}] }
const netGroupInviteInbox = [];
const netGroupNoticeInbox = [];
const netGroupPingInbox = []; // { map, x, y } : ping de groupe (point de rassemblement)
const netWhisperInbox = []; // { from, fromPseudo, toPseudo, text, at, mine }
let netFriendsOnline = []; // [{ id, pseudo }] (comptes suivis, en ligne)
export function getNetGroup() {
  return netGroup;
}
export function getNetFriendsOnline() {
  return netFriendsOnline.slice();
}
export function drainNetGroupInviteInbox() {
  if (!netGroupInviteInbox.length) return [];
  return netGroupInviteInbox.splice(0, netGroupInviteInbox.length);
}
export function drainNetGroupNoticeInbox() {
  if (!netGroupNoticeInbox.length) return [];
  return netGroupNoticeInbox.splice(0, netGroupNoticeInbox.length);
}
export function drainNetGroupPingInbox() {
  if (!netGroupPingInbox.length) return [];
  return netGroupPingInbox.splice(0, netGroupPingInbox.length);
}
export function drainNetWhisperInbox() {
  if (!netWhisperInbox.length) return [];
  return netWhisperInbox.splice(0, netWhisperInbox.length);
}
function sendSocialMsg(obj) {
  if (suspended) return false;
  if (!ws || ws.readyState !== 1 || !obj || typeof obj !== "object") return false;
  try { ws.send(JSON.stringify(obj)); return true; } catch { return false; }
}
export function sendGroupCreate() {
  return sendSocialMsg({ t: "groupCreate" });
}
export function sendGroupInvite(to) {
  const target = String(to || "").trim().slice(0, 20);
  if (!target) return false;
  return sendSocialMsg({ t: "groupInvite", to: target });
}
export function sendGroupAccept() {
  return sendSocialMsg({ t: "groupAccept" });
}
export function sendGroupDecline() {
  return sendSocialMsg({ t: "groupDecline" });
}
export function sendGroupLeave() {
  const had = !!netGroup;
  netGroup = null;
  sendSocialMsg({ t: "groupLeave" });
  return had;
}
export function sendGroupKick(target) {
  const id = String(target || "").slice(0, 64);
  if (!id) return false;
  return sendSocialMsg({ t: "groupKick", target: id });
}
export function sendGroupInviteLock(locked) {
  return sendSocialMsg({ t: "groupInviteLock", locked: locked === true });
}
// Ping de groupe officiel : le chef active le mode (bouton du groupe) puis
// clique un endroit de la carte ou de la mini-carte (voir le moteur).
// Deux sortes : "rally" (point de rassemblement, rond vert) et "danger"
// (triangle rouge).
let lastGroupRallyMs = 0;
let groupPingKind = null; // null | "rally" | "danger"
function amGroupLeader() {
  return !!(netGroup && String(netGroup.leader) === String(myId));
}
export function isGroupPingMode() {
  if (groupPingKind && (!amGroupLeader() || instanceMode === true)) groupPingKind = null;
  return !!groupPingKind;
}
export function getGroupPingKind() {
  return isGroupPingMode() ? groupPingKind : null;
}
export function setGroupPingMode(on, kind = "rally") {
  const ok = on === true && amGroupLeader() && instanceMode !== true;
  groupPingKind = ok ? (kind === "danger" ? "danger" : "rally") : null;
  try { document.body.classList.toggle("groupPingMode", !!groupPingKind); } catch {}
  return !!groupPingKind;
}
export function sendGroupRally(x, y, kind = "rally") {
  const px = Number(x), py = Number(y);
  const hasPos = Number.isFinite(px) && Number.isFinite(py);
  const danger = kind === "danger";
  const msg = hasPos ? { t: "groupRally", x: Math.round(px), y: Math.round(py) } : { t: "groupRally" };
  if (danger) msg.kind = "danger";
  const sent = sendSocialMsg(msg);
  // Le chef voit son ping tout de suite (sans attendre l'aller-retour
  // serveur) ; l'écho du serveur qui lui revient est ignoré.
  try {
    const now = Date.now();
    if (sent && amGroupLeader() && instanceMode !== true && (hasPos || pendingLocal) && now - lastGroupRallyMs >= 1500) {
      lastGroupRallyMs = now;
      if (netGroupPingInbox.length > 8) netGroupPingInbox.shift();
      netGroupPingInbox.push({
        map: currentMapId(),
        x: Math.round(hasPos ? px : Number(pendingLocal.x) || 0),
        y: Math.round(hasPos ? py : Number(pendingLocal.y) || 0),
        kind: danger ? "danger" : "rally",
      });
    }
  } catch {}
  return sent;
}
export function sendGroupChat(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!clean) return false;
  return sendSocialMsg({ t: "groupChat", text: clean });
}
export function sendGroupSync() {
  return sendSocialMsg({ t: "groupSync" });
}
export function sendWhisper(to, text) {
  const target = String(to || "").trim().slice(0, 20);
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!target || !clean) return false;
  return sendSocialMsg({ t: "whisper", to: target, text: clean });
}
// Demandes d'ami : notification live après le POST HTTP (la demande est
// vérifiée en base côté serveur) + rafraîchissement après accept/refus.
const netFriendRequestInbox = [];
let netFriendsDirty = false;
export function drainNetFriendRequestInbox() {
  if (!netFriendRequestInbox.length) return [];
  return netFriendRequestInbox.splice(0, netFriendRequestInbox.length);
}
export function consumeFriendsDirty() {
  const v = netFriendsDirty;
  netFriendsDirty = false;
  return v;
}
export function sendFriendPing(to) {
  const target = String(to || "").trim().slice(0, 20);
  if (!target) return false;
  return sendSocialMsg({ t: "friendPing", to: target });
}
export function sendFriendResponded(to) {
  const target = String(to || "").trim().slice(0, 20);
  if (!target) return false;
  return sendSocialMsg({ t: "friendResponded", to: target });
}
// Clans (canal global comme le tchat : vivant même en Galaxy Gate).
// Le roster passe par HTTP (/api/clans/me) ; le WS transporte le tchat,
// les notifications de changement et le tag en mémoire du serveur.
let netClanDirty = false;
let netMyClanTag = "";
const cleanClanTag = (tag) => String(tag || "").normalize("NFKC").slice(0, 32);
const clanTagKey = (tag) => cleanClanTag(tag).toLocaleLowerCase("fr");
// Tag en cache : le serveur ne pousse le tag qu'après connexion, ce qui
// retardait le bouton CBS. Le cache affiche le bouton aussitôt, le
// serveur corrige dès sa notification.
try {
  const cachedTag = localStorage.getItem("orbit_myclan_tag");
  if (cachedTag) netMyClanTag = cleanClanTag(cachedTag);
} catch {}
export function consumeClanDirty() {
  const v = netClanDirty;
  netClanDirty = false;
  return v;
}
export function getMyClanTag() {
  return netMyClanTag;
}
// Source HTTP directe (même endpoint que la fenêtre Clan) : utilisée au
// chargement du secteur pour ne pas attendre le push WS. Converge avec
// le WS dans tous les cas (les deux écrivent la même valeur).
export function setMyClanTag(tag) {
  try {
    netMyClanTag = cleanClanTag(tag);
    try {
      if (netMyClanTag) localStorage.setItem("orbit_myclan_tag", netMyClanTag);
      else localStorage.removeItem("orbit_myclan_tag");
    } catch {}
    netClanDirty = true;
    try {
      if (typeof window !== "undefined" && window.dispatchEvent) {
        window.dispatchEvent(new CustomEvent("orbit:clan-tag"));
      }
    } catch {}
  } catch {}
}
export function sendClanChat(text) {
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!clean) return false;
  return sendSocialMsg({ t: "clanChat", text: clean });
}
// Après une mutation HTTP : prévient les membres connectés (+ `to` pour
// un exclu ou un invité) et resynchronise le tag en mémoire du serveur.
export function sendClanNotify(to) {
  const target = String(to || "").trim().slice(0, 20);
  return sendSocialMsg(target ? { t: "clanNotify", to: target } : { t: "clanNotify" });
}
export function sendClanRefresh() {
  return sendSocialMsg({ t: "clanRefresh" });
}
// Diplomatie : relations connues (clés Unicode insensibles à la casse) pour colorer les
// vaisseaux distants (vert allié, jaune NAP, rouge guerre, façon DO).
// Alimenté par UI_CLAN.js depuis /api/clans/relations.
const netDiploAlly = new Set();
const netDiploNap = new Set();
const netDiploWar = new Set();
export function setNetDiplo(ally, nap, war) {
  try {
    netDiploAlly.clear(); netDiploNap.clear(); netDiploWar.clear();
    for (const tag of (Array.isArray(ally) ? ally : [])) {
      const clean = clanTagKey(tag);
      if (clean) netDiploAlly.add(clean);
    }
    for (const tag of (Array.isArray(nap) ? nap : [])) {
      const clean = clanTagKey(tag);
      if (clean) netDiploNap.add(clean);
    }
    for (const tag of (Array.isArray(war) ? war : [])) {
      const clean = clanTagKey(tag);
      if (clean) netDiploWar.add(clean);
    }
  } catch {}
}
export function getClanRelation(tag) {
  try {
    const clean = clanTagKey(tag);
    if (!clean) return null;
    if (netDiploWar.has(clean)) return "war";
    if (netDiploNap.has(clean)) return "nap";
    if (netDiploAlly.has(clean)) return "ally";
    return null;
  } catch { return null; }
}
// Après une mutation diplo HTTP : resync les deux clans + annonce.
export function sendDiploNotify(tag, text) {
  const other = cleanClanTag(tag);
  const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!other && !clean) return sendSocialMsg({ t: "diploNotify" });
  return sendSocialMsg({ t: "diploNotify", tag: other || undefined, text: clean || undefined });
}
// Enchères partagées (comme le tchat) : état complet et lots mis à jour,
// lus par SRC/CORE/AUCTION_NET.js.
const netAuctionInbox = [];
export function drainNetAuctionInbox() {
  if (!netAuctionInbox.length) return [];
  return netAuctionInbox.splice(0, netAuctionInbox.length);
}
function pushAuctionEvent(m) {
  if (!m || typeof m !== "object") return;
  if (netAuctionInbox.length > 24) netAuctionInbox.shift();
  netAuctionInbox.push(m);
}
// Bonus bases du clan (temps réel, toutes maps) : [{map, clan, dmg}].
// Mis à jour à chaque snapshot, vidé à la déconnexion.
let netClanBases = [];
export function getNetClanBases() {
  return Array.isArray(netClanBases) ? netClanBases : [];
}
// Proprios des bases construites (temps réel, toutes maps) :
// [{map, clan, firm}]. Sert la carte stellaire (pastille couleur relation).
// Mis à jour à chaque snapshot, vidé à la déconnexion.
let netStationOwners = [];
export function getNetStationOwners() {
  return Array.isArray(netStationOwners) ? netStationOwners : [];
}
// Base de Combat partagée : sync filtrée par clan + accusés + remboursements.
const netStationInbox = [];
export function drainNetStationInbox() {
  if (!netStationInbox.length) return [];
  return netStationInbox.splice(0, netStationInbox.length);
}
// Chiffres alliés sur station (comme netDmgInbox pour les NPC) : le client
// filtre ses propres tirs et n'affiche que la cible station verrouillée.
const netStationDmgInbox = [];
// Anti-doublons : un même sync est rediffusé ~2,5 s, chaque dégât ne doit
// s'afficher qu'une fois (le feed NPC, lui, est consommé par snapshot).
const netStationDmgSeen = new Set();
export function drainNetStationDmgInbox() {
  if (!netStationDmgInbox.length) return [];
  return netStationDmgInbox.splice(0, netStationDmgInbox.length);
}
function pushStationEvent(m) {
  if (!m || typeof m !== "object") return;
  if (netStationInbox.length > 24) netStationInbox.shift();
  netStationInbox.push(m);
}
function sendStationMsg(obj) {
  if (suspended) return false;
  if (!ws || ws.readyState !== 1 || !obj || typeof obj !== "object") return false;
  try { ws.send(JSON.stringify(obj)); return true; } catch { return false; }
}
export function requestStationSync(map) {
  const m = String(map || "").toLowerCase();
  if (!m) return false;
  return sendStationMsg({ t: "stationSyncReq", map: m });
}
export function sendStationInstall(map, slot, resourceId) {
  return sendStationMsg({
    t: "stationInstall",
    map: String(map || "").toLowerCase(),
    slot: String(slot || "").slice(0, 32),
    resourceId: String(resourceId || "").slice(0, 64),
  });
}
export function sendStationUninstall(map, slot) {
  return sendStationMsg({
    t: "stationUninstall",
    map: String(map || "").toLowerCase(),
    slot: String(slot || "").slice(0, 32),
  });
}
export function sendStationBuild(map) {
  const m = String(map || "").toLowerCase();
  if (!m) return false;
  return sendStationMsg({ t: "stationBuild", map: m });
}
export function sendStationReplace(map, slot, resourceId) {
  return sendStationMsg({
    t: "stationReplace",
    map: String(map || "").toLowerCase(),
    slot: String(slot || "").slice(0, 32),
    resourceId: String(resourceId || "").slice(0, 64),
  });
}
export function sendStationCancelReplace(map, slot) {
  return sendStationMsg({
    t: "stationCancelReplace",
    map: String(map || "").toLowerCase(),
    slot: String(slot || "").slice(0, 32),
  });
}
export function sendBaseRepair() {
  return sendStationMsg({ t: "baseRepair" });
}
export function sendStationRepair(map) {
  return sendStationMsg({
    t: "stationRepair",
    map: String(map || "").toLowerCase(),
  });
}
export function sendStationDeflectToggle(map) {
  return sendStationMsg({
    t: "stationDeflectToggle",
    map: String(map || "").toLowerCase(),
  });
}
export function sendStationHit(map, target, dmg) {
  const amount = Math.max(0, Math.min(10_000_000, Math.round(Number(dmg) || 0)));
  if (!(amount > 0)) return false;
  return sendStationMsg({
    t: "stationHit",
    map: String(map || "").toLowerCase(),
    target: String(target || "").slice(0, 32),
    dmg: amount,
  });
}
let connectTried = false;

function currentMapId() {
  // Minuscules : le serveur travaille en minuscules (rooms, snapshots) et
  // une seule map du registre est en majuscules (MAUDITE). Sans ça, tous
  // les snapshots/shots/box de la Maudite étaient jetés côté client.
  try {
    return String(window.__CURRENT_MAP_ID__ || "1-1").toLowerCase();
  } catch { return "1-1"; }
}

function wsUrl() {
  try {
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    return `${proto}//${location.host}/ws`;
  } catch { return ""; }
}

export function netplayStatus() {
  return { connected, sessionReplaced: lastDisconnect?.code === 4001, authed: netAuthed, myId, count: remotes.size, boxAuthority: "server", boxCount: netBoxes.size, instance: instanceMode === true, lastDisconnect };
}

function prune() {
  const now = performance.now();
  for (const [id, r] of remotes) {
    if (now - Number(r.lastSeen || 0) > 8000) remotes.delete(id);
  }
}

export function ensureNetplayConnection() {
  if (connectTried || noReconnect) return;
  // file:// et les previews sans serveur ne peuvent pas lancer une partie.
  try {
    if (!/^https?:$/.test(location.protocol)) return;
  } catch { return; }
  const url = wsUrl();
  if (!url) return;
  connectTried = true;
  try {
    ws = new WebSocket(url);
  } catch { ws = null; connectTried = false; return; }
  const myGen = ++wsGen;
  const socket = ws;

  ws.onopen = () => {
    if (myGen !== wsGen) return;
    connected = true;
    lastServerMessageMs = Date.now(); // Delai de connexion pour recevoir hello/pong.
    lastPongMs = 0;
    lastHelloAckMs = 0;
    lastLatencyMs = null;
    lastMapSent = "";
    try {
      ws.send(JSON.stringify({
        t: "hello",
        map: currentMapId(),
        instance: instanceMode === true ? true : undefined,
        pseudo: pendingLocal?.pseudo || "",
        shipId: pendingLocal?.shipId || "",
        token: netToken() || undefined,
        rsh: netRestartShield ? true : undefined,
      }));
      lastMapSent = currentMapId();
      sendPing();
    } catch {}
    stopHeartbeat();
    heartbeatTimer = setInterval(() => {
      if (myGen === wsGen) sendPing();
    }, 3000);
  };
  ws.onclose = (ev) => {
    if (myGen !== wsGen) return; // socket périmé (reconnect déjà relancée) : ignore
    stopHeartbeat();
    lastDisconnect = { at: Date.now(), code: Number(ev?.code || 1006), reason: String(ev?.reason || "").slice(0, 120) };
    if (lastDisconnect.code === 4001) {
      noReconnect = true;
    }
    connected = false;
    netAuthed = false;
    lastLatencyMs = null;
    // Coupure (restart serveur, réseau) : purge immédiate du partagé —
    if (hangarArrivalPending) {
      const pending = hangarArrivalPending;
      hangarArrivalPending = null;
      clearTimeout(pending.timer);
      pending.resolve({ ok: false, reason: 'offline' });
    }
    // aucun fantôme (distants, NPC, box, tirs, groupe, raid), partout.
    // La grâce 12 s ne concerne que le refresh d'un AUTRE joueur vu par
    // le serveur ; ici c'est NOUS qui sommes coupés : écran net aussitôt.
    try { clearInstanceGameplay(); } catch {}
    try { netGroup = null; } catch {}
    if (lastDisconnect.code === 4001) {
      netAdminKickInbox.push({ title: "Session ouverte ailleurs", reason: "Ce compte est connecté dans un autre onglet ou appareil. Actualise cette page pour reprendre ici." });
    }
    if (noReconnect) return;
    // Reconnect douce apres 3 s (serveur maison qui redemarre). Minuteur
    // Worker : fenêtre réduite, un setTimeout pouvait attendre ~1 min.
    reliableTimeout(() => {
      if (myGen !== wsGen) return; // une reconnect plus récente a déjà pris le relais
      connectTried = false;
      ensureNetplayConnection();
      if (pendingLocal) sendNow(pendingLocal, true);
    }, 3000);
  };
  ws.onerror = () => { if (myGen !== wsGen) return; try { socket.close(); } catch {} };
  ws.onmessage = (ev) => {
    if (myGen !== wsGen) return;
    netPerf.messages++;
    netPerf.bytes += typeof ev.data === "string" ? ev.data.length : Number(ev.data?.byteLength || 0);
    let msg = null;
    try { msg = JSON.parse(String(ev.data)); } catch { return; }
    if (!msg || typeof msg !== "object") return;
    lastServerMessageMs = Date.now();
    if (msg.t === "snapshot" || msg.t === "clock" || msg.t === "welcome" || msg.t === "pong") {
      observeSimulationClock(msg.at);
    }
    if (msg.t === "speedGuard") {
      if (typeof msg.blocked === "boolean") setSimulationBlocked(msg.blocked);
      return;
    }
    if (msg.t === "welcome" && msg.clockBlocked === true) setSimulationBlocked(true);
    if (msg.t === "clock") return;
    if (msg.t === "stateCorrection") {
      if (hangarArrivalPending || hangarArrivalApplying) return;
      if (!Number.isFinite(Number(msg.x)) || !Number.isFinite(Number(msg.y))) return;
      const seq = Number(msg.seq);
      const ack = () => { if (Number.isFinite(seq)) appliedCorrectionSeq = Math.max(appliedCorrectionSeq, seq); };
      try { window.dispatchEvent(new CustomEvent("orbit:server-position", { detail: { ...msg, ack } })); } catch {}
      return;
    }
    if (msg.t === "hangarArrival") {
      const pending = hangarArrivalPending;
      if (!pending || String(msg.hangarId) !== pending.hangarId) return;
      hangarArrivalPending = null;
      clearTimeout(pending.timer);
      hangarArrivalApplying = msg.ok === true;
      pending.resolve({ ...msg, ok: msg.ok === true });
      return;
    }
    // Réponse à requestStarJumpArrival : arrivée validée (ou refus) par le serveur.
    if (msg.t === "starJump") {
      const pending = starJumpPending;
      starJumpPending = null;
      try { if (pending?.timer) clearTimeout(pending.timer); } catch {}
      try {
        pending?.resolve({
          ok: msg.ok === true,
          x: Number(msg.x),
          y: Number(msg.y),
          map: String(msg.map || ""),
          reason: String(msg.reason || ""),
        });
      } catch {}
      return;
    }
    if (msg.t === "maintenance") {
      try { window.dispatchEvent(new CustomEvent("orbit:server-maintenance", { detail: msg })); } catch {}
      return;
    }
    if (msg.t === "welcome") {
      myId = String(msg.id || "");
      netRaidResume = String(msg.raidResume || "").toLowerCase().slice(0, 16);
      if (msg.authed === true) netWelcomeAt = Date.now();
      // Nouvelle connexion = nouvel etat serveur : numerotation repartie a 0.
      appliedCorrectionSeq = 0;
      if (msg.authed === true) netAuthed = true;
      // Redémarrage serveur : run différent du précédent (stocké en session).
      // Les joueurs sur la Low sont exclus vers le portail extérieur.
      try {
        const incomingRun = String(msg.run || "");
        if (incomingRun) {
          const prevRun = sessionStorage.getItem("orbit_server_run") || "";
          if (!prevRun) {
            sessionStorage.setItem("orbit_server_run", incomingRun);
          } else if (prevRun !== incomingRun) {
            sessionStorage.setItem("orbit_server_run", incomingRun);
            netServerRestartAt = Date.now();
            netLowRaid = null;
            try { window.dispatchEvent(new CustomEvent("orbit:server-restarted", { detail: { run: incomingRun } })); } catch {}
            // Filet si le moteur ne l'a pas déjà fait : recharge sûre (serveur
            // prêt), minuteur non bridé même fenêtre réduite.
            safeReload({ delayMs: 5000 });
            // Reboot serveur : sa simu NPC repart de zéro (seq remis à 1).
            // Purge déterministe du partagé + génération consommée par le
            // moteur (purge des cadavres réseau). Sans ça, un NPC tué avant
            // le reboot (même uid, même seq) bloque sa nouvelle incarnation.
            try {
              remotes.clear();
              netNpcs.clear();
              netDeaths.clear();
              netGone = [];
              netDmgInbox.length = 0; netHealInbox.length = 0;
              netShotInbox.length = 0;
              netSkillInbox.length = 0;
            } catch {}
            netServerRestartGen++;
          }
          netServerRun = incomingRun;
        }
      } catch {}
      return;
    }
    // Depart immediat (portail / changement de map) : supprime le vaisseau
    // sur-le-champ au lieu d'attendre le timeout de 8 s (le "clone" fantome).
    if (msg.t === "leave") {
      try {
        const goneId = String(msg.id || "");
        if (goneId) remotes.delete(goneId);
      } catch {}
      return;
    }
    if (msg.t === "chatMsg") {
      pushChatMessage(msg);
      return;
    }
    // Groupes + murmures + présence amis (miroir tchat pour l'affichage).
    if (msg.t === "groupUpdate") {
      netGroup = msg.group && typeof msg.group === "object" ? msg.group : null;
      return;
    }
    if (msg.t === "groupInvite") {
      if (netGroupInviteInbox.length > 4) netGroupInviteInbox.shift();
      netGroupInviteInbox.push({
        from: String(msg.from || "").slice(0, 64),
        fromPseudo: String(msg.fromPseudo || "Pilote").slice(0, 20),
        groupId: String(msg.groupId || "").slice(0, 16),
        expiresAt: Math.max(Date.now(), Number(msg.expiresAt) || (Date.now() + 15_000)),
      });
      return;
    }
    if (msg.t === "groupInviteSent") {
      if (netGroupNoticeInbox.length > 20) netGroupNoticeInbox.shift();
      netGroupNoticeInbox.push({ text: `Invitation envoyée à ${String(msg.toPseudo || "Pilote").slice(0, 20)}.`, expiresAt: Number(msg.expiresAt) || (Date.now() + 15_000) });
      return;
    }
    if (msg.t === "groupPing") {
      if (myId && String(msg.from || "") === String(myId)) return; // déjà affiché localement
      if (netGroupPingInbox.length > 8) netGroupPingInbox.shift();
      netGroupPingInbox.push({ map: String(msg.map || "").slice(0, 32), x: Number(msg.x) || 0, y: Number(msg.y) || 0, kind: msg.kind === "danger" ? "danger" : "rally" });
      return;
    }
    if (msg.t === "groupNotice") {
      if (netGroupNoticeInbox.length > 20) netGroupNoticeInbox.shift();
      netGroupNoticeInbox.push({ text: String(msg.text || "").slice(0, 160) });
      pushChatMessage({ from: "[Groupe]", text: String(msg.text || "").slice(0, 160), at: Date.now() });
      return;
    }
    if (msg.t === "groupMsg") {
      pushChatMessage({
        from: `[Groupe] ${String(msg.fromPseudo || "Pilote").slice(0, 20)}`,
        text: String(msg.text || "").slice(0, 200),
        at: Number(msg.at) || Date.now(),
        by: msg.from != null ? String(msg.from) : "",
      });
      return;
    }
    if (msg.t === "whisperMsg") {
      const entry = {
        from: String(msg.from || "").slice(0, 64),
        fromPseudo: String(msg.fromPseudo || "Pilote").slice(0, 20),
        text: String(msg.text || "").slice(0, 200),
        at: Number(msg.at) || Date.now(),
        mine: false,
      };
      if (netWhisperInbox.length > 60) netWhisperInbox.shift();
      netWhisperInbox.push(entry);
      pushChatMessage({ from: `[MP] ${entry.fromPseudo}`, text: entry.text, at: entry.at, by: entry.from });
      return;
    }
    if (msg.t === "whisperSent") {
      const entry = {
        toPseudo: String(msg.toPseudo || "Pilote").slice(0, 20),
        text: String(msg.text || "").slice(0, 200),
        at: Number(msg.at) || Date.now(),
        mine: true,
      };
      if (netWhisperInbox.length > 60) netWhisperInbox.shift();
      netWhisperInbox.push(entry);
      pushChatMessage({ from: `[MP → ${entry.toPseudo}]`, text: entry.text, at: entry.at, by: myId });
      return;
    }
    if (msg.t === "whisperNotice") {
      if (netGroupNoticeInbox.length > 20) netGroupNoticeInbox.shift();
      netGroupNoticeInbox.push({ text: String(msg.text || "").slice(0, 160) });
      return;
    }
    // Demande d'ami reçue : inbox + ligne tchat (accepter : fenêtre Amis).
    if (msg.t === "friendRequest") {
      const entry = {
        from: String(msg.from || "").slice(0, 64),
        fromPseudo: String(msg.fromPseudo || "Pilote").slice(0, 20),
        at: Number(msg.at) || Date.now(),
      };
      if (!netFriendRequestInbox.some((r) => r.from === entry.from)) {
        if (netFriendRequestInbox.length > 8) netFriendRequestInbox.shift();
        netFriendRequestInbox.push(entry);
      }
      netFriendsDirty = true;
      pushChatMessage({ from: "[Amis]", text: `Demande d'ami de ${entry.fromPseudo} (fenêtre Amis pour accepter).`, at: entry.at, by: entry.from });
      return;
    }
    if (msg.t === "friendPingAck") {
      pushChatMessage({ from: "[Amis]", text: `Demande envoyée à ${String(msg.to || "Pilote").slice(0, 20)}.`, at: Date.now(), by: myId });
      return;
    }
    if (msg.t === "friendsChanged") {
      netFriendsDirty = true;
      return;
    }
    // Tchat de clan : miroir tchat avec préfixe [Clan] (comme [MP]/[Groupe]).
    if (msg.t === "clanMsg") {
      pushChatMessage({
        from: `[Clan] ${String(msg.fromPseudo || "Pilote").slice(0, 20)}`,
        text: String(msg.text || "").slice(0, 200),
        at: Number(msg.at) || Date.now(),
        by: msg.from != null ? String(msg.from) : "",
      });
      return;
    }
    if (msg.t === "clanChanged") {
      netClanDirty = true;
      return;
    }
    if (msg.t === "clanTag") {
      setMyClanTag(msg.tag);
      return;
    }
    if (msg.t === "friendsSync" && Array.isArray(msg.online)) {
      netFriendsOnline = msg.online.slice(0, 200)
        .filter((f) => f && typeof f === "object")
        // Confidentialité : présence seule (ni map, ni vaisseau, ni groupe).
        .map((f) => ({ id: String(f.id || "").slice(0, 64), pseudo: String(f.pseudo || "Pilote").slice(0, 20) }));
      return;
    }
    if (msg.t === "friendOnline") {
      const fid = String(msg.id || "").slice(0, 64);
      if (!fid) return;
      if (msg.online === true) {
        const next = { id: fid, pseudo: String(msg.pseudo || "Pilote").slice(0, 20) };
        const index = netFriendsOnline.findIndex((f) => f.id === fid);
        if (index >= 0) netFriendsOnline[index] = next;
        else netFriendsOnline.push(next);
      } else {
        netFriendsOnline = netFriendsOnline.filter((f) => f.id !== fid);
      }
      return;
    }
    if (msg.t === "pong") {
      const now = Date.now();
      lastPongMs = now;
      const sentAt = Number(msg.t0);
      if (Number.isFinite(sentAt) && sentAt > 0 && sentAt <= now) {
        lastLatencyMs = Math.max(0, Math.round(now - sentAt));
      }
      if (typeof msg.v === "string" && msg.v) srvVersionSeen = msg.v.slice(0, 32);
      return;
    }
    if (msg.t === "auctionState" || msg.t === "auctionLot") {
      if (msg.t === "auctionState") lastHelloAckMs = Date.now();
      pushAuctionEvent(msg);
      return;
    }
    // Réparation payante en base (station de réparation) : réponse serveur
    // relayée au moteur. Les PV arrivent par le canal soin (skillFx heal).
    if (msg.t === "baseRepairOk" || msg.t === "baseRepairDenied") {
      try {
        window.dispatchEvent(new CustomEvent("orbit:base-repair", { detail: {
          ok: msg.t === "baseRepairOk",
          reason: String(msg.reason || "").slice(0, 120),
          cost: Math.max(0, Math.floor(Number(msg.cost) || 0)),
          credits: Number.isFinite(Number(msg.credits)) ? Math.max(0, Math.floor(Number(msg.credits))) : null,
          revision: Math.max(0, Math.floor(Number(msg.revision) || 0)),
        } }));
      } catch {}
      return;
    }
    if (msg.t === "stationSync" || msg.t === "stationInstallOk" || msg.t === "stationUninstallOk" || msg.t === "stationReplaceOk" || msg.t === "stationReplaceCancelOk" || msg.t === "stationBuildSettle" || msg.t === "stationReject") {
      pushStationEvent(msg);
      if (msg.t === "stationSync" && Array.isArray(msg.dmg)) {
        for (const d of msg.dmg.slice(0, 24)) {
          if (!d || !d.target || !(Number(d.total) > 0)) continue;
          if (d.by != null && String(d.by) === String(myId)) continue;
          const at = Number(d.at) || 0;
          const key = `${String(d.by || "")}|${String(d.target)}|${Math.round(Number(d.total))}|${at}`;
          if (netStationDmgSeen.has(key)) continue;
          netStationDmgSeen.add(key);
          if (netStationDmgSeen.size > 400) netStationDmgSeen.clear();
          if (netStationDmgInbox.length > 48) netStationDmgInbox.shift();
          netStationDmgInbox.push({ target: String(d.target).slice(0, 32), by: d.by != null ? String(d.by) : "", total: Math.round(Number(d.total)) });
        }
      }
      return;
    }
    if (msg.t === "adminKick") {
      if (netAdminKickInbox.length > 4) netAdminKickInbox.shift();
      netAdminKickInbox.push({ reason: String(msg.reason || "Comportement inapproprié.").slice(0, 200) });
      return;
    }
    if (msg.t === "banned") {
      if (netBannedInbox.length > 4) netBannedInbox.shift();
      netBannedInbox.push({
        reason: String(msg.reason || "Comportement inapproprié.").slice(0, 200),
        until: msg.until != null && Number.isFinite(Number(msg.until)) ? Math.max(0, Number(msg.until)) : null,
      });
      return;
    }
    if (msg.t === "cheatKick" || msg.t === "cheatHold") {
      if (netCheatInbox.length > 4) netCheatInbox.shift();
      netCheatInbox.push({
        reason: String(msg.reason || "Vous avez triché. La modération étudie actuellement votre cas. Si cela est avéré, vous serez définitivement banni.").slice(0, 300),
      });
      return;
    }
    if (msg.t === "adminBoom" && Number.isFinite(Number(msg.x)) && Number.isFinite(Number(msg.y))) {
      if (netAdminBoomInbox.length > 8) netAdminBoomInbox.shift();
      netAdminBoomInbox.push({ x: Math.round(Number(msg.x)), y: Math.round(Number(msg.y)) });
      return;
    }
    if (msg.t === "pvpLoot" && typeof msg.uid === "string" && msg.uid.startsWith("pvploot_")) {
      if (netPvpLootInbox.length > 8) netPvpLootInbox.shift();
      netPvpLootInbox.push({
        uid: String(msg.uid).slice(0, 64),
        x: Math.round(Number(msg.x) || 0),
        y: Math.round(Number(msg.y) || 0),
        onlyBy: typeof msg.onlyBy === "string" ? String(msg.onlyBy).slice(0, 64) : "",
      });
      return;
    }
    if (msg.t === "pvpLootTake" && typeof msg.uid === "string" && msg.uid.startsWith("pvploot_")) {
      if (netPvpLootTakeInbox.length > 16) netPvpLootTakeInbox.shift();
      netPvpLootTakeInbox.push(String(msg.uid).slice(0, 64));
      return;
    }
    if (msg.t === "petLinkDenied") {
      petLinkDenied = { cd: Math.max(0, Number(msg.cd) || 0) };
      return;
    }
    if (msg.t === "pvpKill") {
      if (netPvpKillInbox.length > 8) netPvpKillInbox.shift();
      netPvpKillInbox.push({
        exp: Math.max(0, Math.floor(Number(msg.exp) || 0)),
        honneur: Math.max(0, Math.floor(Number(msg.honneur) || 0)),
        mult: Number(msg.mult) > 0 ? Number(msg.mult) : 1,
        victim: String(msg.victim || "Pilote").slice(0, 20),
        // Récompense déjà créditée par le serveur : totaux après transaction.
        server: msg.server === true,
        revision: Math.max(0, Math.floor(Number(msg.revision) || 0)),
        totalExp: Number.isFinite(Number(msg.totalExp)) ? Math.max(0, Math.floor(Number(msg.totalExp))) : null,
        totalHonor: Number.isFinite(Number(msg.totalHonor)) ? Math.floor(Number(msg.totalHonor)) : null,
        petExp: Math.max(0, Number(msg.petExp) || 0),
      });
      return;
    }
    if (msg.t === "pvpPetKill") {
      if (netPvpPetKillInbox.length > 8) netPvpPetKillInbox.shift();
      netPvpPetKillInbox.push({
        victim: String(msg.victim || "Pilote").slice(0, 20),
        pet: String(msg.pet || "P.E.T").slice(0, 32),
      });
      return;
    }
    if (msg.t === "chatHistory" && Array.isArray(msg.list)) {
      for (const m of msg.list.slice(-50)) pushChatMessage(m);
      return;
    }
    if (msg.t === "mine" || msg.t === "mines" || msg.t === "mineBoom" || msg.t === "mineGone") {
      if (instanceMode || String(msg.map || "").toLowerCase() !== currentMapId()) return;
      if (netMineInbox.length >= 256) netMineInbox.shift();
      netMineInbox.push(msg);
      return;
    }
    if ((msg.t === "extraStock" || msg.t === "extraDenied") && typeof msg.key === "string") {
      if (netExtraInbox.length > 16) netExtraInbox.shift();
      netExtraInbox.push({ key: msg.key, ok: msg.t === "extraStock", stock: Math.max(0, Math.floor(Number(msg.stock) || 0)) });
      return;
    }
    if (msg.t === "mineDecloak") {
      if (netDecloakInbox.length > 16) netDecloakInbox.shift();
      netDecloakInbox.push({ uid: "", src: "mine" });
      return;
    }
    // Emotes / sprays : la carte est vérifiée à l'affichage (un spray peut
    // arriver juste avant la fin du chargement de la carte).
    if (msg.t === "emote" || msg.t === "spray" || msg.t === "emoteCd") {
      if (netEmoteInbox.length >= 128) netEmoteInbox.shift();
      netEmoteInbox.push(msg);
      return;
    }
    if (msg.t === "firework") {
      if (instanceMode || String(msg.map || "").toLowerCase() !== currentMapId()) return;
      if (netFireworkInbox.length >= 64) netFireworkInbox.shift();
      netFireworkInbox.push(msg);
      return;
    }
    if (msg.t === "pcannon") {
      try {
        const m = String(msg.map || "").toLowerCase();
        if (m && m !== currentMapId()) return;
      } catch {}
      if (netPcannonInbox.length > 32) netPcannonInbox.shift();
      netPcannonInbox.push(msg);
      return;
    }
    if (msg.t === "shot" || msg.t === "rshot") {
      // Tir allie : joue aussitot (map du tireur requise).
      try {
        const shotMap = String(msg.map || "").toLowerCase();
        if (shotMap && shotMap !== currentMapId()) return;
      } catch {}
      if (netShotInbox.length > 512) netShotInbox.shift();
      netShotInbox.push(msg);
      return;
    }
    if (msg.t === "npcReward") {      const key = `${String(msg.map || "").toLowerCase()}:${String(msg.uid || "")}:${Number(msg.seq) || 0}`;
      const transaction = String(msg.txKey || `${netServerRestartAt}:${key}`);
      const receivedAt = performance.now();
      for (const [seen, at] of netNpcRewardSeen) {
        if (receivedAt - at <= 10 * 60_000) break;
        netNpcRewardSeen.delete(seen);
      }
      if (netNpcRewardSeen.has(transaction)) return;
      netNpcRewardSeen.set(transaction, receivedAt);
      // Reçus déjà appliqués, conservés pour le visuel du cadavre :
      // aucune file de traitement ni nombre maximum par frame.
      for (const [receiptKey, receipt] of netNpcRewardReceipts) {
        if (receivedAt - receipt._receivedAt <= 10 * 60_000) break;
        netNpcRewardReceipts.delete(receiptKey);
      }
      const reward = {
        map: String(msg.map || "").toLowerCase(),
        uid: String(msg.uid || ""),
        seq: Number(msg.seq) || 0,
        type: String(msg.type || ""), killer: String(msg.killer || ""),
        killerPseudo: String(msg.killerPseudo || ""),
        x: Number(msg.x) || 0, y: Number(msg.y) || 0,
        credits: Math.max(0, Math.floor(Number(msg.credits) || 0)),
        exp: Math.max(0, Math.floor(Number(msg.exp) || 0)),
        honor: Math.max(0, Math.floor(Number(msg.honor) || 0)),
        baseExp: Math.max(0, Math.floor(Number(msg.baseExp) || 0)),
        baseHonor: Math.max(0, Math.floor(Number(msg.baseHonor) || 0)),
        petExp: Math.max(0, Number(msg.petExp) || 0),
        revision: Math.max(0, Math.floor(Number(msg.revision) || 0)),
        totalCredits: Number.isFinite(Number(msg.totalCredits)) ? Math.max(0, Math.floor(Number(msg.totalCredits))) : null,
        totalExp: Number.isFinite(Number(msg.totalExp)) ? Math.max(0, Math.floor(Number(msg.totalExp))) : null,
        totalHonor: Number.isFinite(Number(msg.totalHonor)) ? Math.floor(Number(msg.totalHonor)) : null,
        ownsKill: msg.ownsKill === true,
        percent: Math.max(0, Math.min(100, Number(msg.percent) || 0)),
        // Drops directs assemblage (rinusk, traceur...) : transmis tels quels
        // (sanitisés) pour le toast + le crédit solde côté client.
        direct: Array.isArray(msg.direct) ? msg.direct
          .filter((entry) => entry && typeof entry === "object")
          .map((entry) => ({
            resource: String(entry.resource || "").slice(0, 40),
            qty: Math.max(0, Math.floor(Number(entry.qty) || 0)),
          }))
          .filter((entry) => entry.resource && entry.qty > 0)
          .slice(0, 8) : [],
        // Box de fin de QZ : munitions / roquettes, laser, soute (le reste
        // passe par direct).
        qzBox: msg.qzBox && typeof msg.qzBox === "object" ? {
          ammo: msg.qzBox.ammo && typeof msg.qzBox.ammo === "object" ? {
            kind: msg.qzBox.ammo.kind === "rockets" ? "rockets" : "ammo",
            id: String(msg.qzBox.ammo.id || "").slice(0, 16),
            label: String(msg.qzBox.ammo.label || "").slice(0, 24),
            qty: Math.max(0, Math.floor(Number(msg.qzBox.ammo.qty) || 0)),
          } : null,
          laser: typeof msg.qzBox.laser === "string" ? String(msg.qzBox.laser).slice(0, 40) : null,
          oil: Math.max(0, Math.floor(Number(msg.qzBox.oil) || 0)),
          sepromBlocked: Math.max(0, Math.floor(Number(msg.qzBox.cargo?.seprom?.blocked) || 0)),
        } : null,
        // Soleil personnel Invoke / Mindfire (top 10 dégâts).
        sun: msg.sun === true,
        sunType: typeof msg.sunType === "string" ? String(msg.sunType).slice(0, 40) : null,
        sunX: Number.isFinite(Number(msg.sunX)) ? Math.round(Number(msg.sunX)) : 0,
        sunY: Number.isFinite(Number(msg.sunY)) ? Math.round(Number(msg.sunY)) : 0,
        _receivedAt: receivedAt,
      };
      netNpcRewardReceipts.set(key, reward);
      if (reward.uid !== "low-raid-cache" && netNpcRewardHandler) netNpcRewardHandler(reward);
      return;
    }
    if (msg.t === "npcSun" && msg && typeof msg === "object") {      if (netSunInbox.length > 32) netSunInbox.shift();
      netSunInbox.push({
        map: String(msg.map || "").toLowerCase(),
        uid: String(msg.uid || ""),
        seq: Number(msg.seq) || 0,
        sunType: typeof msg.sunType === "string" ? String(msg.sunType).slice(0, 40) : null,
        x: Number.isFinite(Number(msg.x)) ? Math.round(Number(msg.x)) : 0,
        y: Number.isFinite(Number(msg.y)) ? Math.round(Number(msg.y)) : 0,
      });
      return;
    }
    if (msg.t === "strikeDrop" && msg && typeof msg === "object") {
      if (netStrikeInbox.length > 32) netStrikeInbox.shift();
      const type = ["Strike_Box", "Strike_Box_Medium", "Strike_Box_Big"].includes(String(msg.type)) ? String(msg.type) : "";
      netStrikeInbox.push({
        win: msg.win === true && !!type,
        token: String(msg.token || "").slice(0, 48),
        type,
        map: String(msg.map || "").toLowerCase(),
        x: Number.isFinite(Number(msg.x)) ? Math.round(Number(msg.x)) : 0,
        y: Number.isFinite(Number(msg.y)) ? Math.round(Number(msg.y)) : 0,
        ttl: Math.max(0, Math.min(86400 * 2, Math.floor(Number(msg.ttl) || 0))),
      });
      return;
    }
    if (msg.t === "sundayModule" && msg && typeof msg === "object") {
      if (netSundayInbox.length > 16) netSundayInbox.shift();
      const mod = msg.module && typeof msg.module === "object" ? msg.module : null;
      const bonuses = mod && Array.isArray(mod.bonuses) ? mod.bonuses.slice(0, 4).map((b) => ({
        stat: String(b?.stat || "").slice(0, 24),
        pct: Math.max(-100, Math.min(100, Math.floor(Number(b?.pct) || 0))),
      })) : [];
      netSundayInbox.push({
        src: msg.src === "strike" ? "strike" : "",
        map: String(msg.map || "").toLowerCase(),
        uid: String(msg.uid || ""),
        seq: Number(msg.seq) || 0,
        win: msg.win === true,
        prize: msg.prize === "module" ? "module" : msg.prize === "ticket" ? "ticket" : msg.prize === "ammo" ? "ammo" : msg.prize === "bonus" ? "bonus" : null,
        bonusKind: ["energy", "reroll", "roll", "ice", "ric3"].includes(msg.bonusKind) ? msg.bonusKind : "",
        bonusQty: Math.max(0, Math.min(100000, Math.floor(Number(msg.bonusQty) || 0))),
        rarity: typeof msg.rarity === "string" ? String(msg.rarity).slice(0, 16) : "",
        ticketQty: Math.max(0, Math.min(99, Math.floor(Number(msg.ticketQty) || 0))),
        ammoQty: Math.max(0, Math.min(1000000, Math.floor(Number(msg.ammoQty) || 0))),
        module: mod ? {
          id: String(mod.id || "").slice(0, 64),
          kind: "shipModule",
          shipId: String(mod.shipId || "").slice(0, 64),
          familyId: String(mod.familyId || "").slice(0, 64),
          tier: String(mod.tier || "").slice(0, 8),
          type: String(mod.type || "").slice(0, 8),
          bonuses,
          rarity: String(mod.rarity || "").slice(0, 16),
          iconKey: String(mod.iconKey || "").slice(0, 32),
          rerolls: 0,
          rerollCredits: 0,
          createdAt: Math.floor(Number(mod.createdAt) || 0),
        } : null,
      });
      return;
    }
    if (msg.t === "mindfireDecloak" && msg && typeof msg === "object") {
      if (netDecloakInbox.length > 16) netDecloakInbox.shift();
      netDecloakInbox.push({ uid: String(msg.uid || ""), src: "mindfire" });
      return;
    }
    if (msg.t === "iemHit" && msg && typeof msg === "object") {
      if (netIemHitInbox.length > 8) netIemHitInbox.shift();
      netIemHitInbox.push({ by: String(msg.by || ""), x: Number(msg.x) || 0, y: Number(msg.y) || 0,
        until: Math.max(0, Number(msg.until) || 0) });
      return;
    }
    if (msg.t === "npcBossFx" && msg && typeof msg === "object") {
      if (netBossFxInbox.length > 32) netBossFxInbox.shift();
      netBossFxInbox.push({
        kind: String(msg.kind || ""), by: String(msg.by || ""),
        x: Number(msg.x) || 0, y: Number(msg.y) || 0,
        radius: Math.max(0, Number(msg.radius) || 0), speed: Math.max(0, Number(msg.speed) || 0),
        targets: Array.isArray(msg.targets) ? msg.targets.slice(0, 64).map(String) : [],
      });
      return;
    }
    if (msg.t === "winterGate" && msg && typeof msg === "object") {
      const num = (v) => Number(v) || 0;
      netWinterGate = {
        phase: String(msg.phase || "closed"),
        startAt: num(msg.startAt), endAt: num(msg.endAt), nextOpenAt: num(msg.nextOpenAt),
        wave: Math.max(1, Math.floor(num(msg.wave))),
        left: Math.max(0, Math.floor(num(msg.left))),
        reason: String(msg.reason || ""),
        convoy: Number.isFinite(Number(msg.x)) && Number.isFinite(Number(msg.y)) ? {
          x: num(msg.x), y: num(msg.y), vx: num(msg.vx), vy: num(msg.vy), angle: num(msg.angle),
          hp: Math.max(0, num(msg.hp)), hpMax: Math.max(1, num(msg.hpMax)),
        } : null,
        // Décalage d'horloge serveur -> client (chronos exacts).
        skew: Date.now() - num(msg.now),
        at: Date.now(),
      };
      return;
    }
    if (msg.t === "winterGateReward" && msg && typeof msg === "object") {
      const reward = msg.reward && typeof msg.reward === "object" ? msg.reward : {};
      netWinterGateReward = {
        reason: msg.reason === "destroyed" ? "destroyed" : "time",
        wave: Math.max(0, Math.floor(Number(msg.wave) || 0)),
        reward: Object.fromEntries(["credits", "exp", "honor", "ice"].map((k) => [k, Math.max(0, Math.floor(Number(reward[k]) || 0))])),
      };
      return;
    }
    if (msg.t === "lowRaid" && msg && typeof msg === "object") {
      // Raid Low : dernier état connu (phase, vague, compte à rebours).
      const int = (v, d = 0) => Math.max(0, Math.floor(Number(v) || d));
      netLowRaid = {
        raid: String(msg.raid || "low"),
        group: int(msg.group),
        groupSize: int(msg.groupSize),
        // Hades : étape (1..3) et apparition de la vague suivante.
        stage: int(msg.stage),
        nextAt: Math.max(0, Number(msg.nextAt) || 0),
        phase: String(msg.phase || "idle"),
        step: int(msg.step),
        sub: String(msg.sub || ""),
        totalSteps: Math.max(1, int(msg.totalSteps, 11)),
        boss: msg.boss === true,
        relay: int(msg.relay),
        discovered: Array.isArray(msg.discovered) ? msg.discovered.slice(0, 64).map((v) => int(v)) : [],
        cleared: Array.isArray(msg.cleared) ? msg.cleared.slice(0, 64).map((v) => int(v)) : [],
        relaysDone: int(msg.relaysDone),
        relayCount: Math.max(1, int(msg.relayCount, 4)),
        point: int(msg.point),
        px: Number(msg.px) || 0,
        py: Number(msg.py) || 0,
        endsAt: Math.max(0, Number(msg.endsAt) || 0),
        wipeEndsAt: Math.max(0, Number(msg.wipeEndsAt) || 0),
        ready: int(msg.ready),
        need: int(msg.need),
        participants: int(msg.participants),
        min: Math.max(1, int(msg.min, 3)),
        // Hades (entracte) : joueurs déjà passés par le portail de gauche.
        cont: Array.isArray(msg.cont) ? msg.cont.slice(0, 32).map((v) => String(v)) : [],
        at: Date.now(),
      };
      return;
    }
    if (msg.t === "skillDenied" && typeof msg.skill === "string") {
      const key = String(msg.skill).toLowerCase();
      if (/^ability_[a-z0-9_-]{1,64}$/.test(key)) {
        if (netSkillDenied.length > 8) netSkillDenied.shift();
        // Soi-même uniquement : le serveur ne l'envoie qu'au lanceur.
        netSkillDenied.push({ skill: key, cooldown: Math.max(0, Number(msg.cooldown) || 0), at: Date.now() });
      }
      return;
    }
    if (msg.t === "skillFx" && typeof msg.skill === "string") {
      const key = String(msg.skill).toLowerCase();
      const isAbility = key.startsWith("ability_") && !ABILITY_CLOAK_SKILLS.has(key);
      if (msg.skill === "iem" || msg.skill === "ish" || msg.skill === "smb" || isAbility) {
        if (netSkillInbox.length > 128) netSkillInbox.shift();
        netSkillInbox.push({
          skill: key,
          enabled: msg.enabled !== false,
          phase: ["heal", "unlink", "fire", "proc", "clones"].includes(msg.phase) ? msg.phase : "",
          forced: msg.forced === true,
          amount: Math.max(0, Math.min(1e9, Math.round(Number(msg.amount) || 0))),
          hp: Number.isFinite(Number(msg.hp)) ? Math.max(0, Number(msg.hp)) : undefined,
          sh: Number.isFinite(Number(msg.sh)) ? Math.max(0, Number(msg.sh)) : undefined,
          healSeq: Number(msg.healSeq) || 0,
          shMax: Number.isFinite(Number(msg.shMax)) ? Math.max(0, Number(msg.shMax)) : undefined,
          shield: msg.shield === true,
          by: String(msg.by || "").slice(0, 64),
          until: Math.max(0, Number(msg.until) || 0),
          at: Math.max(0, Number(msg.at) || Date.now()),
          x: Number.isFinite(Number(msg.x)) ? Math.round(Number(msg.x)) : 0,
          y: Number.isFinite(Number(msg.y)) ? Math.round(Number(msg.y)) : 0,
          target: String(msg.target || "").slice(0, 64),
          chain: sanitizeVoltChain(msg.chain),
          npc: msg.npc === true,
          soft: msg.soft === true,
          radius: Math.max(0, Math.min(5000, Number(msg.radius) || 0)),
        });
        dbgRecordSkillFx({ skill: key, by: String(msg.by || "") });
        return;
      }
      if (key.startsWith("ability_")) return; // cloak ou inconnu : ignoré silencieusement
    }
    if (msg.t === "boxesSync" && Array.isArray(msg.boxes)) {
      // Etat complet pour le nouveau venu (meme map uniquement).
      try {
        const syncMap = String(msg.map || "").toLowerCase();
        if (syncMap && syncMap !== currentMapId()) return;
      } catch {}
      netBoxes.clear();
      for (const b of msg.boxes) {
        if (!b || typeof b.uid !== "string" || typeof b.type !== "string") continue;
        if (!Number.isFinite(Number(b.x)) || !Number.isFinite(Number(b.y))) continue;
        const uid = b.uid.slice(0, 64);
        if (pendingNetBoxClaims.has(uid)) continue;
        netBoxes.set(uid, { type: String(b.type).slice(0, 32), x: Math.round(Number(b.x)), y: Math.round(Number(b.y)) });
      }
      lastBoxSyncMs = performance.now();
      lastBoxFullSyncMap = currentMapId();
      netBoxInbox.push({ op: "sync" });
      return;
    }
    if (msg.t === "box" && msg.op) {
      if (msg.op === "claim" && typeof msg.uid === "string") {
        const uid = msg.uid.slice(0, 64);
        pendingNetBoxClaims.delete(uid);
        netBoxes.delete(uid);
        const b = msg.box;
        if (msg.ok !== true && b && typeof b.type === "string" && Number.isFinite(Number(b.x)) && Number.isFinite(Number(b.y))) {
          netBoxes.set(uid, { type: String(b.type).slice(0, 32), x: Math.round(Number(b.x)), y: Math.round(Number(b.y)) });
        }
        const lot = Number.isInteger(msg.lot) && msg.lot >= 0 && msg.lot < 64 ? msg.lot : null;
        const g = msg.grant;
        let grant = g && (g.store === "mines" || g.store === "extras" || g.store === "item") && typeof g.key === "string"
          ? { store: g.store, key: g.key.slice(0, 32), qty: Math.max(0, Math.floor(Number(g.qty) || 0)), stock: Math.max(0, Math.floor(Number(g.stock) || 0)) }
          : null;
        // Lot spécial booty (design / drone Apis-Zeus / booster DLB 10 h).
        if (!grant && g && g.store === "special" && typeof g.key === "string" && ["design", "drone", "booster"].includes(g.kind)) {
          const d = g.drone;
          grant = {
            store: "special", kind: g.kind, key: g.key.slice(0, 48), name: String(g.name || "").slice(0, 64), qty: 1,
            stock: Math.max(0, Math.floor(Number(g.stock) || 0)), until: Math.max(0, Number(g.until) || 0), hours: Math.max(0, Number(g.hours) || 0),
            drone: d && typeof d === "object" && typeof d.id === "string" && typeof d.type === "string"
              ? { id: d.id.slice(0, 64), type: d.type.slice(0, 16), level: 1, exp: 0, fit: { equipment: Array.isArray(d.fit?.equipment) ? d.fit.equipment.map(() => null) : [null, null], ability: null } }
              : null,
          };
        }
        netBoxInbox.push({ op: "claim", uid, ok: msg.ok === true, lot, grant });
      } else if (msg.op === "collect" && typeof msg.uid === "string") {
        const uid = msg.uid.slice(0, 64);
        netBoxes.delete(uid);
        netBoxInbox.push({ op: "collect", uid });
      } else if (msg.op === "list" && Array.isArray(msg.boxes)) {
        netBoxes.clear();
        for (const b of msg.boxes) {
          if (!b || typeof b.uid !== "string" || typeof b.type !== "string") continue;
          if (!Number.isFinite(Number(b.x)) || !Number.isFinite(Number(b.y))) continue;
          const uid = b.uid.slice(0, 64);
          if (pendingNetBoxClaims.has(uid)) continue;
          netBoxes.set(uid, { type: String(b.type).slice(0, 32), x: Math.round(Number(b.x)), y: Math.round(Number(b.y)) });
        }
        lastBoxSyncMs = performance.now();
        lastBoxFullSyncMap = currentMapId();
        netBoxInbox.push({ op: "sync" });
      } else if (msg.op === "spawn" && msg.box && typeof msg.box.uid === "string") {
        const b = msg.box, uid = b.uid.slice(0, 64);
        if (!pendingNetBoxClaims.has(uid) && typeof b.type === "string" && Number.isFinite(Number(b.x)) && Number.isFinite(Number(b.y))) {
          const box = { type: String(b.type).slice(0, 32), x: Math.round(Number(b.x)), y: Math.round(Number(b.y)) };
          netBoxes.set(uid, box);
          netBoxInbox.push({ op: "spawn", uid, box });
          lastBoxSyncMs = performance.now();
        }
      } else if (msg.op === "unspawn" && Array.isArray(msg.uids)) {
        const uids = [];
        for (const u of msg.uids.slice(0, 200)) {
          if (typeof u !== "string") continue;
          const uid = u.slice(0, 64);
          netBoxes.delete(uid);
          uids.push(uid);
        }
        if (uids.length) netBoxInbox.push({ op: "unspawn", uids });
      }
      return;
    }
    if (msg.t === "snapshot" && Array.isArray(msg.players)) {
      netPerf.snapshots++;
      netPerf.snapshotPlayers += msg.players.length;
      netPerf.snapshotNpcs += Array.isArray(msg.npc?.list) ? msg.npc.list.length : 0;
      // Bonus bases du clan (temps réel, toutes maps).
      // Limite 32 : toutes les bases construites doivent passer (13+ vues).
      if (Array.isArray(msg.cbs)) {
        const clean = [];
        for (const b of msg.cbs.slice(0, 32)) {
          if (!b || typeof b !== "object") continue;
          clean.push({
            map: String(b.map || "").toLowerCase().slice(0, 16),
            clan: cleanClanTag(b.clan),
            dmg: b.dmg === true,
            hon: b.hon === true,
            exp: b.exp === true,
            rep: b.rep === true,
          });
        }
        netClanBases = clean;
      }
      // Proprios des bases construites (temps réel, toutes maps).
      if (Array.isArray(msg.cbsOwn)) {
        const clean = [];
        for (const b of msg.cbsOwn.slice(0, 32)) {
          if (!b || typeof b !== "object") continue;
          const mp = String(b.map || "").toLowerCase().slice(0, 16);
          const cl = cleanClanTag(b.clan);
          if (!mp || !cl) continue;
          clean.push({ map: mp, clan: cl, firm: String(b.firm || "").toLowerCase().slice(0, 16), builtAt: Math.max(0, Number(b.builtAt) || 0) });
        }
        netStationOwners = clean;
      }
      // Snapshot d'une autre map (changement en cours) : ignore.
      try {
        const snapMap = String(msg.map || "").toLowerCase();
        if (snapMap && snapMap !== currentMapId()) return;
      } catch {}
      const now = performance.now();
      const sourceAt = Number.isFinite(Number(msg.at)) ? Number(msg.at) : now;
      const seen = new Set();
      for (const p of msg.players) {
        if (!p || typeof p !== "object") continue;
        const id = String(p.id || "");
        // Echo de soi (PvP) : PV autoritaires + date du dernier coup recu.
        if (id && id === myId) {
          selfServ = {
            dead: p.dead === true,
            hp: Number(p.pvpHp), sh: Number(p.pvpSh), pvpAt: Number(p.pvpAt) || 0,
            hpMax: Math.max(1, Number(p.hpMax) || 1),
            shMax: Math.max(0, Number(p.shMax) || 0),
            combatSeq: Math.max(0, Math.floor(Number(p.combatSeq) || 0)),
            combatConfig: Number(p.combatConfig) === 2 ? 2 : 1,
            combatFormation: String(p.combatFormation || "standard"),
            disarrayT: Math.max(0, Number(p.disarrayT) || 0),
            disarraySeq: Number(p.disarraySeq) || 0,
            redirectSilenceT: Math.max(0, Number(p.redirectSilenceT) || 0),
            voltBackupAt: Number(p.vbAt) || 0,
            voltBackupT: Math.max(0, Number(p.vbT) || 0),
            voltBackupCd: Math.max(0, Number(p.vbCd) || 0),
            pvpFrom: p.pvpFrom != null ? String(p.pvpFrom) : null,
            npcAt: Number(p.npcAt) || 0,
            npcSeq: Math.max(0, Math.floor(Number(p.npcSeq) || 0)),
            npcFrom: p.npcFrom != null ? String(p.npcFrom) : null,
            // Tueur designe par le serveur (ecran de mort).
            killedBy: p.dead === true && p.kb && typeof p.kb === "object"
              ? { k: p.kb.k === "pilot" ? "pilot" : "npc", n: String(p.kb.n || "").slice(0, 32), t: String(p.kb.t || "").slice(0, 64) }
              : null,
            npcDamage: Math.max(0, Number(p.npcDamage) || 0),
            npcHpDamage: Math.max(0, Number(p.npcHpDamage) || 0),
            npcShDamage: Math.max(0, Number(p.npcShDamage) || 0),
            petHp: Number(p.pvpPetHp), petSh: Number(p.pvpPetSh),
            petPvpAt: Number(p.petPvpAt) || 0,
            slowPct: Math.max(0, Math.min(95, Number(p.slowPct) || 0)),
            slowT: Math.max(0, Number(p.slowT) || 0),
            freezeT: Math.max(0, Number(p.freezeT) || 0),
            iemT: Math.max(0, Number(p.iemT) || 0),
            ishT: Math.max(0, Number(p.ishT) || 0),
            // Conversion Orcus subie : +X verts à afficher (+ remontée).
            ohAt: Number(p.ohAt) || 0,
            ohAmt: Math.max(0, Math.round(Number(p.ohAmt) || 0)),
            // Brouillage subi (JAMX/Creed/Neutralizing) : verrou modules.
            jamT: Math.max(0, Number(p.jamT) || 0),
            jamxT: Math.max(0, Number(p.jamxT) || 0),
            jamAt: Number(p.jamAt) || 0,
            afx: sanitizeAbilityFxList(p.afx),
            shieldBuffSeq: Number(p.shieldBuffSeq) || 0,
            abilityHealSeq: Number(p.abilityHealSeq) || 0,
            stockCharges: Math.max(0, Math.min(10, Number(p.stockCharges) || 0)),
            sprT: Math.max(0, Number(p.sprT) || 0),
            sprCastT: Math.max(0, Number(p.sprCastT) || 0),
            sprCd: Math.max(0, Number(p.sprCd) || 0),
            forcedLock: String(p.forcedLock || "").slice(0, 64),
            forcedLockT: Math.max(0, Number(p.forcedLockT) || 0),
            lastStandReady: p.lastStandReady === true,
            lastStandCd: Math.max(0, Number(p.lastStandCd) || 0),
            lastStandAt: Number(p.lastStandAt) || 0,
            at: now,
          };
          continue;
        }
        if (!id) continue;
        seen.add(id);
        const prev = remotes.get(id);
        const x = Number(p.x) || 0, y = Number(p.y) || 0;
        const revived = !!prev && prev.dead === true && p.dead !== true;
        const vmax = Math.max(50, Math.min(7500, Number(p.vmax) || 400));
        const motionBlocked = p.motionBlocked === true;
        const teleportSeq = Number(p.teleportSeq) || 0;
        const teleported = revived || (!!prev && teleportSeq !== Number(prev.teleportSeq || 0));
        const rawVx = Number(p.vx) || 0, rawVy = Number(p.vy) || 0;
        const rawSpeed = Math.hypot(rawVx, rawVy);
        const velocityScale = rawSpeed > vmax ? vmax / rawSpeed : 1;
        const svx = p.dead === true || motionBlocked ? 0 : rawVx * velocityScale;
        const svy = p.dead === true || motionBlocked ? 0 : rawVy * velocityScale;
        // Destination de deplacement (0,0 + moving:false = sur place).
        const moving = p.moving === true && p.dead !== true && !motionBlocked;
        const dx = moving ? Math.round(Number(p.mx) || 0) : 0;
        const dy = moving ? Math.round(Number(p.my) || 0) : 0;
        const destChanged = !prev || moving !== (prev.moving === true)
          || dx !== Number(prev.dx || 0) || dy !== Number(prev.dy || 0);
        const positionChanged = !prev || x !== Number(prev.x) || y !== Number(prev.y)
          || Math.abs(rawVx * velocityScale - Number(prev.vx || 0)) > 1
          || Math.abs(rawVy * velocityScale - Number(prev.vy || 0)) > 1
          || destChanged;
        // Cadence d'envoi observee (ms entre snapshots DISTINCTS, lissee) :
        // ~50 ms onglet ouvert, ~1000 ms onglet reduit. Les snapshots repetes
        // par le serveur (20 Hz, memes valeurs) ne touchent a rien.
        let updateInterval = Number(prev?.updateInterval || 60);
        let updateJitter = Number(prev?.updateJitter || 0);
        if (!prev) {
          updateInterval = 60;
        } else if (positionChanged) {
          const gap = Math.max(1, now - Number(prev.sampleAt || now));
          const est = Math.max(50, Math.min(2000, updateInterval));
          // Monte vite (onglet qu'on reduit), descend doucement (retour a
          // 20 Hz : un plafond trop large ne gene pas, l'age reste < 50 ms).
          const kUp = gap > est ? 0.5 : 0.15;
          updateInterval = Math.max(50, Math.min(2000, est + (gap - est) * kUp));
          updateJitter += (Math.abs(gap - est) - updateJitter) * 0.25;
        }
        const petx = Number(p.petx) || 0, pety = Number(p.pety) || 0;
        const rawPetVelocity = estimateVelocity(prev, petx, pety, now, "petx", "pety", sourceAt);
        const petVelocity = prev ? {
          vx: Number(prev.petvx || 0) * 0.5 + rawPetVelocity.vx * 0.5,
          vy: Number(prev.petvy || 0) * 0.5 + rawPetVelocity.vy * 0.5,
        } : rawPetVelocity;
        const petPositionChanged = !prev || petx !== Number(prev.petx) || pety !== Number(prev.pety);
        const entry = prev || {};
        const swapDuration = Math.max(0.1, Math.min(3, Number(p.hswapDur) || 3));
        const swapRemaining = Math.max(0, Math.min(swapDuration, Number(p.hswap) || 0));
        const swapPaused = swapRemaining > 0 && p.hswapPaused === true;
        const swapId = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(Number(p.hswapId) || 0)));
        const swapElapsed = swapDuration - swapRemaining;
        const continuingSwap = prev && prev.hswap > 0 && prev.hswapDur === swapDuration && prev.hswapId === swapId;
        const sinceSwapTick = continuingSwap && !prev.hswapPaused
          ? Math.max(0, now - Number(prev._abilityFxAt ?? now)) / 1000 : 0;
        const previousSwapElapsed = Math.min(swapDuration, (Number(prev?.hswapElapsed) || 0) + sinceSwapTick);
        // Une horloge continue entre les paquets, sans retour de frame en cas de jitter.
        const renderedSwapElapsed = swapRemaining > 0 && continuingSwap && !swapPaused
          ? Math.max(previousSwapElapsed, previousSwapElapsed + (swapElapsed - previousSwapElapsed) * 0.2)
          : swapElapsed;
        Object.assign(entry, {
          id,
          pseudo: String(p.pseudo ?? prev?.pseudo ?? "Pilote").slice(0, 20),
          clan: cleanClanTag(p.clan ?? prev?.clan),
          shipId: String(p.shipId ?? prev?.shipId ?? ""),
          hswap: swapRemaining > 0 ? Math.max(0, swapDuration - renderedSwapElapsed) : 0,
          hswapDur: swapDuration,
          hswapElapsed: renderedSwapElapsed,
          hswapPaused: swapPaused,
          hswapId: swapId,
          x, y,
          motionBlocked, teleportSeq,
          // GG Hades : saut du portail de gauche en cours (masqué).
          hjump: p.hj === 1,
          vx: svx,
          vy: svy,
          // CPU CL04K-XL distant : vaisseau non rendu (point + proxy gardés).
          cloakCpu: p.cloakCpu === true,
          // Camouflage d'aptitude distant : ni sprite ni point minimap
          // (proxy gardé pour la résolution des cibles, lock coupé moteur).
          cloaked: p.cloaked === true,
          // Destination de deplacement (pilotage de la prediction).
          moving,
          dx, dy,
          updateInterval,
          updateJitter,
          vmax,
          angle: Number(p.angle) || 0,
          dead: p.dead === true,
          hpPct: Number.isFinite(Number(p.hpPct)) ? Math.max(0, Math.min(1, Number(p.hpPct))) : 1,
          shPct: Number.isFinite(Number(p.shPct)) ? Math.max(0, Math.min(1, Number(p.shPct))) : 1,
          collectUid: String(p.collectUid || "").slice(0, 64),
          collectPet: p.collectPet === true,
          background: p.bg === true,
          // Tir en cours + point vise (monde) : rend le laser du copain.
          atk: p.atk === true,
          tx: Number(p.tx) || 0,
          ty: Number(p.ty) || 0,
          ammo: String(p.ammo || "x1").slice(0, 16),
          drones: Math.max(0, Math.min(12, Number(p.drones ?? prev?.drones) || 0)),
          dform: String(p.dform ?? prev?.dform ?? "standard").slice(0, 32),
          // Cadence + vitesse pour les vrais projectiles visuels de l'allie.
          fint: Number(p.fint) > 0 ? Number(p.fint) : 0.25,
          bspd: Number(p.bspd) > 0 ? Number(p.bspd) : 4000,
          dslots: String(p.dslots ?? prev?.dslots ?? "").slice(0, 256),
          droneSlots: prev && p.dslots == null
            ? prev.droneSlots
            : prev && prev.dslots === String(p.dslots || "").slice(0, 256)
            ? prev.droneSlots
            : String(p.dslots || "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 12),
          gg: Number.isFinite(Number(p.gg)) ? Math.max(0, Math.min(127, Math.floor(Number(p.gg)))) : Math.max(0, Math.min(127, Math.floor(Number(prev?.gg) || 0))),
          alt: p.alt === true,
          shots: Math.max(0, Math.floor(Number(p.shots) || 0)),
          rank: String(p.rank ?? prev?.rank ?? "").slice(0, 64),
          firm: String(p.firm ?? prev?.firm ?? "").slice(0, 16),
          title: String(p.title ?? prev?.title ?? "").slice(0, 32),
          showTitle: p.title != null || p.showTitle != null ? (p.showTitle === true && String(p.title || "") !== "") : (prev?.showTitle === true),
          titleT: String(p.titleT ?? prev?.titleT ?? ""),
          titleC: /^#[0-9a-fA-F]{6}$/.test(String(p.titleC ?? prev?.titleC ?? "").trim()) ? String(p.titleC ?? prev?.titleC).trim().toLowerCase() : "",
          dind: String(p.dind ?? prev?.dind ?? "").slice(0, 256),
          ficon: String(p.ficon ?? prev?.ficon ?? "").slice(0, 128),
          mind: String(p.mind ?? prev?.mind ?? "").slice(0, 128),
          droneIndicators: prev && p.dind == null
            ? prev.droneIndicators
            : prev && prev.dind === String(p.dind || "").slice(0, 256)
            ? prev.droneIndicators
            : String(p.dind || "").split("|").map((s) => s.trim()).filter(Boolean),
          moduleIndicators: prev && p.mind == null
            ? prev.moduleIndicators
            : prev && prev.mind === String(p.mind || "").slice(0, 128)
            ? prev.moduleIndicators
            : String(p.mind || "").split("|").map((s) => s.trim()).filter(Boolean),
          rseq: Math.max(0, Math.floor(Number(p.rseq) || 0)),
          lvseq: Math.max(0, Math.floor(Number(p.lvseq) || 0)),
          rep: p.rep === true || p.rep === 1,
          rkind: String(p.rkind || "r310").slice(0, 16),
          rspd: Number(p.rspd) > 0 ? Number(p.rspd) : 1500,
          safe: p.safe === true,
          // PvP : max pour la cible + portee + dernier coup recu (anneau Ship_damage).
          hpMax: Math.max(1, Math.round(Number(p.hpMax) || 1)),
          shMax: Math.max(0, Math.round(Number(p.shMax) || 0)),
          pvpHp: Number.isFinite(Number(p.pvpHp)) ? Math.max(0, Number(p.pvpHp)) : null,
          pvpSh: Number.isFinite(Number(p.pvpSh)) ? Math.max(0, Number(p.pvpSh)) : null,
          voltBackupReady: p.vbReady === true,
          lastStandReady: p.lastStandReady === true,
          lastStandAt: Number(p.lastStandAt) || 0,
          lastStandT: Math.max(0, Number(p.lastStandT) || 0),
          holoClones: readHoloClones(p.holoClones, prev?.holoClones),
          holoBoomStartedAt: prev?.holoBoomStartedAt || 0,
          voltLinkFx: readVoltLinkFx(p.voltLink, now, sourceAt, prev?.voltLinkFx),
          range: Math.max(200, Math.min(5000, Number(p.range) || 800)),
          pvpAt: Number(p.pvpAt) || 0,
          pvpFrom: p.pvpFrom != null ? String(p.pvpFrom) : null,
          npcAt: Number(p.npcAt) || 0,
          npcFrom: p.npcFrom != null ? String(p.npcFrom) : null,
          npcDamage: Math.max(0, Number(p.npcDamage) || 0),
          rocketSlowPct: Math.max(0, Math.min(95, Number(p.slowPct) || 0)),
          rocketSlowT: Math.max(0, Number(p.slowT) || 0),
          keresSprT: Math.max(0, Number(p.sprT) || 0),
          freezeT: Math.max(0, Number(p.freezeT) || 0),
          iemT: Math.max(0, Number(p.iemT) || 0),
          ishT: Math.max(0, Number(p.ishT) || 0),
          jamxT: Math.max(0, Number(p.jamxT) || 0),
          // Auras d'aptitudes visibles (Phase 2) : [[code, secLeft, x, y]].
          afx: sanitizeAbilityFxList(p.afx),
          gaFx: readHyperionFx(p.gaFx, now, sourceAt, prev?.gaFx),
          qaFx: readHyperionFx(p.qaFx, now, sourceAt, prev?.qaFx),
          _abilityFxAt: now,
          // PET allie : actif, niveau, position.
          peta: p.peta === 1 ? 1 : 0,
          // Lien PV du P.E.T actif (éclair vaisseau <-> P.E.T chez les autres).
          hpl: p.hpl === 1,
          tbrClones: p.peta === 1 && Number(p.tbrT) > 0 ? readTbrClones(p.tbrClones, prev?.tbrClones) : [],
          tbrUntil: now + Math.max(0, Math.min(60, Number(p.tbrT) || 0)) * 1000,
          petl: Math.max(1, Math.min(32, Math.round(Number(p.petl ?? prev?.petl) || 1))),
          petx, pety,
          petvx: p.peta === 1 ? (petPositionChanged ? petVelocity.vx : Number(prev?.petvx || 0)) : 0,
          petvy: p.peta === 1 ? (petPositionChanged ? petVelocity.vy : Number(prev?.petvy || 0)) : 0,
          petd: Number(p.petd) || 0,
          petn: String(p.petn ?? prev?.petn ?? "").slice(0, 32),
          petf: String(p.petf ?? prev?.petf ?? "").slice(0, 16),
          petdz: String(p.petdz ?? prev?.petdz ?? "").slice(0, 48),
          petHp: Number.isFinite(Number(p.petHp)) ? Math.max(0, Math.min(1, Number(p.petHp))) : 1,
          petSh: Number.isFinite(Number(p.petSh)) ? Math.max(0, Math.min(1, Number(p.petSh))) : 1,
          petHpM: Math.max(1, Math.round(Number(p.petHpM) || 1)),
          petShM: Math.max(0, Math.round(Number(p.petShM) || 0)),
          // Pool PV du PET (barres du proxy = verite serveur, pas le local regenere).
          pvpPetHp: Math.max(0, Math.round(Number(p.pvpPetHp) || 0)),
          pvpPetSh: Math.max(0, Math.round(Number(p.pvpPetSh) || 0)),
          lastSeen: now,
          sampleAt: positionChanged ? now : Number(prev?.sampleAt || now),
          sourceAt,
          // Position de rendu (interpolee vers x/y pour eviter les sauts).
          rx: prev && !teleported ? Number(prev.rx ?? prev.x ?? p.x) : Number(p.x) || 0,
          ry: prev && !teleported ? Number(prev.ry ?? prev.y ?? p.y) : Number(p.y) || 0,
          rangle: prev && !teleported ? Number(prev.rangle ?? prev.angle ?? p.angle) : Number(p.angle) || 0,
          // PET : snap à l'activation (pas de lerp depuis une vieille
          // position : le tick tirait petrx vers (0,0) quand peta=0, puis
          // dash au retour). Tant qu'inactif, petrx = petx (0, proxy caché).
          petrx: (!prev || Number(prev.peta) !== 1) ? petx : Number(prev.petrx ?? prev.petx ?? petx),
          petry: (!prev || Number(prev.peta) !== 1) ? pety : Number(prev.petry ?? prev.pety ?? pety),
          _assetWarmSignature: prev?._assetWarmSignature || "",
        });
        if (!prev) remotes.set(id, entry);
        ingestRemoteMotion(entry, p, {
          now, sourceAt, x, y, vx: svx, vy: svy,
          reset: !prev || teleported,
          frozen: p.dead === true || motionBlocked,
        });
      }
      // Retire ceux qui ont quitte la map (absents du snapshot).
      for (const id of [...remotes.keys()]) {
        if (!seen.has(id)) {
          const r = remotes.get(id);
          // Un trou reseau ne doit pas faire disparaitre le joueur ni casser
          // le lock. Le serveur expire lui-meme les pairs silencieux a 10 s.
          if (r && now - Number(r.lastSeen || 0) > 8000) remotes.delete(id);
        }
      }
      // NPC partages (serveur autoritaire). Les morts restent avec leur
      // killer jusqu'au respawn pour trancher les recompenses.
      // Le journal `deaths` survit au respawn instantane des NPC normaux.
      if (msg.npc && typeof msg.npc === "object") {
        lastNpcSnapMs = now;
        if (Array.isArray(msg.npc.gone)) {
          for (const g of msg.npc.gone.slice(0, 200)) {
            if (typeof g !== "string" || !g) continue;
            netNpcs.delete(g.slice(0, 128));
            if (netGone.length < 200) netGone.push(g.slice(0, 128));
          }
        }
        if (!Array.isArray(msg.npc) && Array.isArray(msg.npc.dmg)) {
          for (const d of msg.npc.dmg.slice(0, 24)) {
            if (!d || !d.uid || !(Number(d.total) > 0)) continue;
            // Nos propres tirs : affichés en local (NPC). Sur un JOUEUR, on
            // garde le chiffre du serveur (vrais dégâts après défenses).
            if (d.by != null && String(d.by) === String(myId) && !String(d.uid).startsWith("u_")) continue;
            if (netDmgInbox.length > 48) netDmgInbox.shift();
            netDmgInbox.push({ uid: String(d.uid), by: d.by != null ? String(d.by) : "", total: Math.round(Number(d.total)), crit: d.crit === true, green: d.green === true });
          }
        }
        if (!Array.isArray(msg.npc) && Array.isArray(msg.npc.heal)) {
          for (const h of msg.npc.heal.slice(0, 24)) {
            if (!h || !h.uid || !(Number(h.hp) > 0 || Number(h.sh) > 0)) continue;
            if (netHealInbox.length > 48) netHealInbox.shift();
            netHealInbox.push({ uid: String(h.uid), hp: Math.round(Number(h.hp) || 0), sh: Math.round(Number(h.sh) || 0) });
          }
        }
        const list = Array.isArray(msg.npc) ? msg.npc : msg.npc.list;
        const seenNpc = new Set();
        for (const n of (Array.isArray(list) ? list : [])) {
          if (!n || typeof n !== "object" || !n.uid) continue;
          const uid = String(n.uid);
          seenNpc.add(uid);
          const prev = netNpcs.get(uid);
          const respawned = !!prev && n.alive !== false
            && (Number(prev.seq) || 0) !== (Number(n.seq) || 0);
          const x = Number(n.x) || 0, y = Number(n.y) || 0;
          const motionPrev = respawned ? null : prev;
          const rawVelocity = estimateVelocity(motionPrev, x, y, now, "x", "y", sourceAt);
          const velocity = motionPrev ? {
            vx: Number(prev.vx || 0) * 0.5 + rawVelocity.vx * 0.5,
            vy: Number(prev.vy || 0) * 0.5 + rawVelocity.vy * 0.5,
          } : rawVelocity;
          const positionChanged = !motionPrev || x !== Number(prev.x) || y !== Number(prev.y);
          // NPC figé par le serveur (Ice Meteoroid attaqué) : vitesse nulle
          // tout de suite, pas d'extrapolation sur l'ancienne trajectoire.
          const held = n.hold === 1;
          const stopped = n.alive === false || held || Number(n.freezeT) > 0;
          // Une position repetee est une confirmation d'arret, pas un trou
          // reseau. Une absence de la liste partielle n'entre pas ici.
          const updateInterval = motionPrev
            ? Math.max(50, Math.min(1000, sourceAt - Number(prev.sourceAt ?? sourceAt)))
            : 50;
          const npcEntry = prev || {};
          Object.assign(npcEntry, {
            uid,
            type: String(n.type || ""),
            x, y,
            vx: stopped ? 0 : n.jpc ? Number(n.jpVx) || 0 : (positionChanged ? velocity.vx : 0),
            vy: stopped ? 0 : n.jpc ? Number(n.jpVy) || 0 : (positionChanged ? velocity.vy : 0),
            hold: held,
            jpc: n.jpc === 1,
            jpSafe: typeof n.jpSafe === "boolean" ? n.jpSafe : null,
            jpPseudo: String(n.jpPseudo || "").slice(0, 32),
            jpDrones: Math.max(0, Math.min(12, Number(n.jpDrones) || 0)),
            jpForm: String(n.jpForm || "standard").slice(0, 32),
            jpLvl: Math.max(1, Math.min(6, Number(n.jpLvl) || 1)),
            jpDes: Array.isArray(n.jpDes) ? n.jpDes.slice(0, 12).map(d => String(d).slice(0, 32)) : [],
            jpIsh: n.jpIsh === 1 ? 1 : 0,
            npcIsh: n.npcIsh === 1 ? 1 : 0,
            nkS: n.nkS === 1 ? 1 : 0,
            lowDisc: n.lowDisc === 1 ? 1 : 0,
            jpSpeed: Math.max(40, Math.min(2000, Number(n.jpSpeed) || 300)),
            jpMode: String(n.jpMode || "farm").slice(0, 16),
            angle: Number(n.angle) || 0,
            hp: Number(n.hp) || 0,
            sh: Number(n.sh) || 0,
            hpMax: Number(n.hpMax) || 1,
            shMax: Number(n.shMax) || 0,
            alive: n.alive !== false,
            killer: n.killer != null ? String(n.killer) : null,
            cause: String(n.cause || "gun").slice(0, 8),
            seq: Number(n.seq) || 0,
            aggro: n.aggro != null ? String(n.aggro) : null,
            // Lock premier attaquant (visuel rouge / gris) : id du détenteur.
            lock: n.lock != null ? String(n.lock) : null,
            jpcBy: n.jpcBy != null ? String(n.jpcBy) : null,
            // Animation d'ouverture du Cubikon (vague partagee) : phase +
            // temps restant, miroir dans ORBIT_ENGINE (syncNetNpcs).
            cube: (n.cube === "delay" || n.cube === "open" || n.cube === "hold") ? String(n.cube) : null,
            cubeT: Math.max(0, Number(n.cubeT) || 0),
            rocketSlowPct: Math.max(0, Math.min(95, Number(n.slowPct) || 0)),
            rocketSlowT: Math.max(0, Number(n.slowT) || 0),
            keresSprT: Math.max(0, Number(n.sprT) || 0),
            jamT: Math.max(0, Number(n.jamT) || 0),
            freezeT: Math.max(0, Number(n.freezeT) || 0),
            lastSeen: now,
            sampleAt: now,
            updateInterval,
            sourceAt,
            rx: motionPrev ? Number(prev.rx ?? prev.x ?? n.x) : x,
            ry: motionPrev ? Number(prev.ry ?? prev.y ?? n.y) : y,
          });
          if (!prev) netNpcs.set(uid, npcEntry);
        }
        for (const [uid, npc] of [...netNpcs.entries()]) {
          // Une seule liste incomplete ou retardee ne doit jamais delocker un
          // NPC encore vivant. Les morts sont, elles, envoyees explicitement.
          if (!seenNpc.has(uid) && now - Number(npc?.lastSeen || 0) > 8000) netNpcs.delete(uid);
        }
        if (Array.isArray(msg.npc.deaths)) {
          for (const d of msg.npc.deaths) {
            if (!d || !d.uid || d.killer == null) continue;
            netDeaths.set(String(d.uid), {
              killer: String(d.killer), seq: Number(d.seq) || 0,
              cause: String(d.cause || "gun").slice(0, 8),
              x: Number(d.x) || 0, y: Number(d.y) || 0,
              at: now,
            });
          }
        }
        for (const [uid, d] of [...netDeaths.entries()]) {
          if (now - Number(d.at || 0) > 10000) netDeaths.delete(uid);
        }
      }
    }
  };
}

// Recharge portail serveur (SCRIPTS/MULTI_SERVER.js changeMap : 1 s),
// + marge de latence. 0 hors ligne / sans changement récent.
const SERVER_PORTAL_CD_MS = 1000 + 400;
let lastPortalMapChangeAt = 0;
export function netPortalCooldownLeftMs() {
  if (!ws || ws.readyState !== 1 || !lastPortalMapChangeAt) return 0;
  return Math.max(0, SERVER_PORTAL_CD_MS - (Date.now() - lastPortalMapChangeAt));
}

function sendNow(local, force = false) {
  if (hangarArrivalPending || hangarArrivalApplying) return;
  if (!ws || ws.readyState !== 1) return;
  const now = performance.now();
  if (!force && now - lastSendMs < NET_SEND_INTERVAL_MS) return; // 20 Hz max
  lastSendMs = now;
  const map = currentMapId();
  // Changement de map : annonce (+ flag instance pour les gates).
  // En instance : annonce seule, JAMAIS de pos (aucune présence).
  try {
    if (map !== lastMapSent) {
      // Retire l'ancienne room avant le premier rendu de la nouvelle carte.
      // Sans cette purge, syncNetNpcs pouvait recreer pendant quelques
      // images les NPC du secteur precedent (les "NPC fantomes").
      clearInstanceGameplay();
      // Pendant l'attente du premier snapshot, conserve le mode NPC serveur.
      // Une zone ne doit jamais fabriquer une population locale provisoire.
      if (instanceMode !== true) lastNpcSnapMs = performance.now();
      const out = { t: "map", map };
      if (instanceMode === true) out.instance = true;
      ws.send(JSON.stringify(out));
      // Le serveur bloque tout portail 1 s après un changement de map
      // (portalCdUntil) : le jeu applique le même délai (voir
      // netPortalCooldownLeftMs) au lieu de jouer un saut refusé.
      if (lastMapSent && instanceMode !== true) lastPortalMapChangeAt = Date.now();
      lastMapSent = map;
    }
  } catch {}
  if (instanceMode === true) return;
  try {
    ws.send(JSON.stringify({
      t: "pos",
      map,
      cseq: appliedCorrectionSeq,
      // Instant de cette position (horloge du jeu) : rendu fidele chez les autres.
      ct: Math.round(now),
      x: Math.round(Number(local.x) || 0),
      y: Math.round(Number(local.y) || 0),
      vx: Math.round((Number(local.vx) || 0) * 100) / 100,
      vy: Math.round((Number(local.vy) || 0) * 100) / 100,
      // Destination de deplacement (0,0 + moving:false = sur place).
      mx: Math.round(Number(local.mx) || 0),
      my: Math.round(Number(local.my) || 0),
      moving: local.moving === true,
      angle: Number(local.angle) || 0,
      shipId: String(local.shipId || ""),
      config: Number(local.config) === 2 ? 2 : 1,
      // B02 actifs (bonus de groupe) : ids synchronisés pour la fenêtre Boosters.
      b2: Array.isArray(local.b2) ? local.b2.map(String).slice(0, 16) : [],
      hswap: Math.max(0, Math.min(3, Number(local.hswap) || 0)),
      hswapDur: Math.max(0.1, Math.min(3, Number(local.hswapDur) || 3)),
      hswapPaused: local.hswapPaused === true,
      hswapId: Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(Number(local.hswapId) || 0))),
      pseudo: String(local.pseudo || "Pilote").slice(0, 20),
      dead: local.dead === true,
      cloakCpu: local.cloakCpu === true,
      cloaked: local.cloaked === true,
      hpPct: Number.isFinite(Number(local.hpPct)) ? local.hpPct : 1,
      shPct: Number.isFinite(Number(local.shPct)) ? local.shPct : 1,
      collectUid: String(local.collectUid || "").slice(0, 64),
      collectPet: local.collectPet === true,
      bg: local.background === true,
      bot: local.bot === true,
      safe: local.safe === true,
      atk: local.atk === true,
      combat: local.combat === "player" ? "player" : (local.combat === "npc" ? "npc" : ""),
      targetName: String(local.targetName || "").slice(0, 64),
      targetHpPct: Math.max(0, Math.min(1, Number(local.targetHpPct) || 0)),
      targetShPct: Math.max(0, Math.min(1, Number(local.targetShPct) || 0)),
      targetHpMax: Math.max(0, Math.round(Number(local.targetHpMax) || 0)),
      targetShMax: Math.max(0, Math.round(Number(local.targetShMax) || 0)),
      tx: Math.round(Number(local.tx) || 0),
      ty: Math.round(Number(local.ty) || 0),
      ammo: String(local.ammo || "x1").slice(0, 16),
      drones: Math.max(0, Math.min(12, Number(local.drones) || 0)),
      dform: String(local.dform || "standard").slice(0, 32),
      fint: Number(local.fint) > 0 ? Number(local.fint) : 0.25,
      bspd: Number(local.bspd) > 0 ? Number(local.bspd) : 4000,
      dslots: String(local.dslots || "").slice(0, 256),
      gg: Math.max(0, Math.min(127, Math.floor(Number(local.gg) || 0))),
      alt: local.alt === true,
      shots: Math.max(0, Math.floor(Number(local.shots) || 0)),
      rank: String(local.rank || "").slice(0, 64),
      firm: (netMyFirm = String(local.firm || "").slice(0, 16)),
      title: String(local.title || "").slice(0, 32),
      showTitle: local.showTitle === true,
      titleT: String(local.titleT || ""),
      titleC: /^#[0-9a-fA-F]{6}$/.test(String(local.titleC || "").trim()) ? String(local.titleC).trim().toLowerCase() : "",
      dind: String(local.dind || "").slice(0, 256),
      ficon: String(local.ficon || "").slice(0, 128),
      mind: String(local.mind || "").slice(0, 128),
      rseq: Math.max(0, Math.floor(Number(local.rseq) || 0)),
      rkind: String(local.rkind || "r310").slice(0, 16),
      rspd: Number(local.rspd) > 0 ? Number(local.rspd) : 1500,
      hpMax: Math.max(1, Math.round(Number(local.hpMax) || 1)),
      shMax: Math.max(0, Math.round(Number(local.shMax) || 0)),
      disarraySeq: Number(local.disarraySeq) || 0,
      lockedTarget: String(local.lockedTarget || "").slice(0, 64),
      shieldBuffSeq: Number(local.shieldBuffSeq) || 0,
      abilityHealSeq: Number(local.abilityHealSeq) || 0,
      lvseq: Math.max(0, Math.floor(Number(local.lvseq) || 0)),
      rep: Number(local.rep) === 1 ? 1 : 0,
      rsh: netRestartShield ? 1 : undefined,
      pvpSeen: Math.max(0, Number(local.pvpSeen) || 0),
      npcSeen: Math.max(0, Math.floor(Number(local.npcSeen) || 0)),
      range: Math.max(200, Math.min(5000, Number(local.range) || 800)),
      peta: local.peta === 1 ? 1 : 0,
      petl: Math.max(1, Math.min(32, Math.round(Number(local.petl) || 1))),
      vmax: Math.max(50, Math.min(5000, Math.round(Number(local.vmax) || 300))),
      petx: Math.round(Number(local.petx) || 0),
      pety: Math.round(Number(local.pety) || 0),
      petd: Number(local.petd) || 0,
      tbrClones: local.peta === 1 && Array.isArray(local.tbrClones)
        ? local.tbrClones.slice(0, 2).map(c => [Math.round(Number(c[0]) || 0), Math.round(Number(c[1]) || 0), Number(c[2]) || 0]) : [],
      holoClones: Array.isArray(local.holoClones) ? local.holoClones.slice(0, 4)
        .map(c => [String(c[0]).slice(0, 48), Math.round(Number(c[1]) || 0), Math.round(Number(c[2]) || 0), Number(c[3]) || 0]) : [],
      petn: String(local.petn || "").slice(0, 32),
      petf: String(local.petf || "").slice(0, 16),
      petdz: String(local.petdz || "").slice(0, 48),
      petHp: Number.isFinite(Number(local.petHp)) ? Math.max(0, Math.min(1, Number(local.petHp))) : 1,
      petSh: Number.isFinite(Number(local.petSh)) ? Math.max(0, Math.min(1, Number(local.petSh))) : 1,
      petHpMax: Math.max(1, Math.round(Number(local.petHpMax) || 1)),
      petShMax: Math.max(0, Math.round(Number(local.petShMax) || 0)),
    }));
  } catch {}
}

// Appele a chaque frame par ORBIT_ENGINE (cout negligeable, envoi throttle 20 Hz).
// En instance (gate) : socket gardé (tchat/enchères), annonce map seule,
// aucune présence partagée.
export function pushNetplayLocal(local) {
  if (!local || suspended) return;
  lastLocalBuildMs = performance.now();
  pendingLocal = local;
  try {
    const p = String(local.pseudo || "").slice(0, 20);
    if (p) myPseudo = p;
  } catch {}
  ensureNetplayConnection();
  if (instanceMode === true) {
    // Annonce {t:"map", instance:true} si besoin, sans pos.
    try {
      const map = currentMapId();
      if (ws && ws.readyState === 1 && map !== lastMapSent) {
        ws.send(JSON.stringify({ t: "map", map, instance: true }));
        lastMapSent = map;
      }
    } catch {}
    return;
  }
  sendNow(local);
  if ((prune._n = (prune._n || 0) + 1) % 60 === 0) prune();
}

// Firefox prive peut suspendre les timers des le changement d'onglet.
// Envoie l'etat d'arriere-plan sans attendre la prochaine frame du moteur.
export function sendNetplayBackgroundState(background) {
  if (!pendingLocal || suspended || instanceMode === true) return false;
  pendingLocal.background = background === true;
  sendNow(pendingLocal, true);
  return true;
}

export function getNetplayRemotes() {
  return remotes;
}

export function getNetNpcs() {
  return netNpcs;
}

export function getNetDeaths() {
  return netDeaths;
}

export function getNetBoxes() {
  return netBoxes;
}

// Evite au moteur de reconstruire l'etat reseau complet a chaque frame.
// La cadence d'envoi reste strictement identique (20 Hz maximum).
export function netplayLocalUpdateDue() {
  if (suspended) return false;
  const now = performance.now();
  return !pendingLocal || now - lastLocalBuildMs >= NET_SEND_INTERVAL_MS;
}

export function drainNetBoxInbox() {
  if (!netBoxInbox.length) return [];
  return netBoxInbox.splice(0, netBoxInbox.length);
}

export function drainNetDmgInbox() {
  if (!netDmgInbox.length) return [];
  return netDmgInbox.splice(0, netDmgInbox.length);
}

export function drainNetHealInbox() {
  if (!netHealInbox.length) return [];
  return netHealInbox.splice(0, netHealInbox.length);
}

export function drainNetShotEvents() {
  if (!netShotInbox.length) return [];
  return netShotInbox.splice(0, netShotInbox.length);
}

export function clearNetShots() {
  netShotInbox.length = 0;
  netPcannonInbox.length = 0;
}

export function drainNetPcannonInbox() {
  if (!netPcannonInbox.length) return [];
  return netPcannonInbox.splice(0, netPcannonInbox.length);
}

// Canon à particules : annonce l'animation aux joueurs de la map.
const netFireworkInbox = [];
// Mines (pose / explosion / expiration), diffusées par le serveur.
const netMineInbox = [];
export function drainNetMineInbox() {
  return netMineInbox.splice(0);
}

// Emotes et sprays des joueurs de la carte (les nôtres compris).
const netEmoteInbox = [];
export function drainNetEmoteInbox() {
  return netEmoteInbox.length ? netEmoteInbox.splice(0) : [];
}
// kind : "emote" | "spray". Le serveur vérifie la recharge et diffuse.
export function sendEmoteOrSpray(kind, id) {
  if (suspended || !ws || ws.readyState !== 1) return false;
  try {
    ws.send(JSON.stringify({ t: kind === "spray" ? "spray" : "emote", id: String(id || "") }));
    return true;
  } catch { return false; }
}

export function drainNetFireworkInbox() {
  return netFireworkInbox.splice(0);
}

export function sendPcannonFx(ev) {
  if (suspended || instanceMode === true) return;
  if (!ws || ws.readyState !== 1 || !ev || typeof ev !== "object") return;
  try {
    const o = { t: "pcannon", s: Math.max(0, Math.min(3, Math.floor(Number(ev.s) || 0))) };
    for (const k of ["ax", "ay", "tx", "ty"]) {
      if (!Number.isFinite(Number(ev[k]))) return;
      o[k] = Math.round(Number(ev[k]));
    }
    // Cible du rayon corrosif (id joueur ou uid NPC) : bonus de pénétration
    // appliqué par le serveur.
    if (ev.tid != null && String(ev.tid) !== "") o.tid = String(ev.tid).slice(0, 64);
    // Éclairs électriques : points visés (5 max), rejoués chez les autres.
    if (Array.isArray(ev.arcs) && ev.arcs.length) {
      const arcs = [];
      for (const a of ev.arcs.slice(0, 5)) {
        if (!Array.isArray(a) || !Number.isFinite(Number(a[0])) || !Number.isFinite(Number(a[1]))) continue;
        arcs.push([Math.round(Number(a[0])), Math.round(Number(a[1]))]);
      }
      if (arcs.length) o.arcs = arcs;
    }
    ws.send(JSON.stringify(o));
  } catch {}
}

// Evenement de tir exact vers le serveur (retransmis a la room, sans etat).
export function sendShotEvent(ev) {
  if (suspended || instanceMode === true) return;
  if (!ws || ws.readyState !== 1 || !ev || typeof ev !== "object") return;
  try {
    const o = { t: ev.t === "rshot" ? "rshot" : "shot" };
    if (typeof ev.key === "string") o.key = String(ev.key).slice(0, 16);
    if (typeof ev.kind === "string") o.kind = String(ev.kind).slice(0, 16);
    if (abilityHitTag(ev.ability)) o.ability = abilityHitTag(ev.ability);
    if (typeof ev.petTarget === "string") o.petTarget = String(ev.petTarget).slice(0, 64);
    if (typeof ev.stationTarget === "string") o.stationTarget = String(ev.stationTarget).slice(0, 32);
    if (ev.petSource === true) o.petSource = true;
    if (ev.petClone === 0 || ev.petClone === 1) o.petClone = ev.petClone;
    for (const k of ["x", "y", "ang", "tx", "ty", "spd", "arcScale", "arcBoost", "prange"]) {
      if (Number.isFinite(Number(ev[k]))) o[k] = Number(ev[k]);
    }
    if (Number.isFinite(Number(ev.n))) o.n = Math.max(1, Math.min(4, Math.round(Number(ev.n))));
    if (Number.isFinite(Number(ev.arcDir))) o.arcDir = Number(ev.arcDir) < 0 ? -1 : 1;
    if (ev.sab === true) o.sab = true;
    // MISS partage : le 2e ecran affiche MISS comme le tireur (meme cible lockee).
    if (ev.miss === true) o.miss = true;
    // Precision Targeter : cercle rouge sous la roquette, des deux cotes.
    if (ev.prec === true) o.prec = true;
    // Volley du tireur (deduplique l'affichage MISS, namespace par expediteur).
    if (Number.isFinite(Number(ev.v))) o.v = Math.max(0, Math.floor(Number(ev.v)));
    // Salve en un seul message : plan des faux tirs (rejoués par les allies),
    // retint au changement de munition (rt), arret de l'attaque (sc).
    const plan = netSalvoPlan(ev.sp);
    if (plan) o.sp = plan;
    if (typeof ev.rt === "string" && ev.rt) o.rt = String(ev.rt).slice(0, 16);
    if (ev.sc === 1 || ev.sc === true) o.sc = 1;
    if (ev.po === 1 && plan) o.po = 1;
    ws.send(JSON.stringify(o));
  } catch {}
}


export function clearNetBoxes() {
  netBoxes.clear();
  lastBoxFullSyncMap = "";
  netBoxInbox.length = 0;
  pendingNetBoxClaims.clear();
}

export function netBoxSnapshotReady() {
  try { return lastBoxFullSyncMap === currentMapId(); } catch { return false; }
}

// Reserve immediatement la box cote client, puis demande au serveur qui a
// gagne la course. La recompense ne doit etre versee qu'apres l'ack `claim`.
export function claimNetBox(uidValue) {
  if (suspended || instanceMode === true || !ws || ws.readyState !== 1) return false;
  const uid = String(uidValue || "").slice(0, 64);
  if (!uid || pendingNetBoxClaims.has(uid)) return false;
  pendingNetBoxClaims.add(uid);
  netBoxes.delete(uid);
  try {
    ws.send(JSON.stringify({ t: "box", op: "collect", uid }));
    return true;
  } catch {
    pendingNetBoxClaims.delete(uid);
    return false;
  }
}

export function netMyId() {
  return myId;
}

// Resync explicite de l'etat complet des box (sync initiale perdue au
// refresh, purge, paquet perdu). Throttle 3 s cote client (+ 2 s serveur).
let lastBoxSyncReqMs = 0;
export function requestBoxSync() {
  if (suspended || instanceMode === true || !ws || ws.readyState !== 1) return false;
  const now = performance.now();
  if (now - lastBoxSyncReqMs < 3000) return false;
  lastBoxSyncReqMs = now;
  try {
    ws.send(JSON.stringify({ t: "boxSyncReq" }));
    return true;
  } catch {
    return false;
  }
}

// Star jump (Carte Stellaire) : demande d'arrivée validée par le serveur.
// Retourne une promesse résolue par le dispatch "starJump", ou null si
// l'envoi est impossible (hors ligne / instance / requête déjà en cours).
let hangarArrivalPending = null;
let hangarArrivalApplying = false;
export function finishHangarArrival() {
  hangarArrivalApplying = false;
  pendingLocal = null;
}
export function requestHangarArrival(hangarId) {
  if (suspended || instanceMode || !netAuthed || !ws || ws.readyState !== 1
    || hangarArrivalPending || hangarArrivalApplying) return null;
  const key = String(hangarId || '').slice(0, 64);
  if (!key) return null;
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      if (hangarArrivalPending?.resolve !== resolve) return;
      hangarArrivalPending = null;
      resolve({ ok: false, reason: 'timeout' });
    }, 5000);
    timer.unref?.();
    hangarArrivalPending = { hangarId: key, resolve, timer };
    try { ws.send(JSON.stringify({ t: 'hangarArrival', hangarId: key })); }
    catch { clearTimeout(timer); hangarArrivalPending = null; resolve({ ok: false, reason: 'offline' }); }
  });
}

let starJumpPending = null;
export function requestStarJumpArrival(mapId) {
  if (suspended || instanceMode === true || !ws || ws.readyState !== 1) return null;
  if (starJumpPending) return null;
  const map = String(mapId || "").toLowerCase().slice(0, 32);
  if (!map) return null;
  try {
    ws.send(JSON.stringify({ t: "map", map, starJump: true }));
  } catch {
    return null;
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (starJumpPending?.resolve === resolve) starJumpPending = null;
      try { resolve({ ok: false, x: NaN, y: NaN, map, reason: "timeout" }); } catch {}
    }, 5000);
    try { timer.unref?.(); } catch {}
    starJumpPending = { resolve, timer, map };
  });
}

// Anciennete (ms) de la derniere preuve de vie box, Infinity si jamais recue.
export function netBoxSyncAgeMs() {
  try {
    if (!lastBoxSyncMs) return Infinity;
    return Math.max(0, performance.now() - lastBoxSyncMs);
  } catch {
    return Infinity;
  }
}

// Dernier pseudo envoye au serveur (stable entre deux refresh, contrairement a l'id).
let myPseudo = "";
export function netMyPseudo() {
  return myPseudo;
}
// Firme du joueur local (dernière envoyée) : couleur des pseudos du tchat.
let netMyFirm = "";
export function netMyFirmId() {
  return netMyFirm;
}

// NPC serveur sains : snapshot recent. Une tolerance de 8 s absorbe les
// micro-coupures sans purger les entites ni casser les locks en combat.
export function netNpcFresh() {
  if (suspended || instanceMode === true || !lastNpcSnapMs) return false;
  try {
    return performance.now() - lastNpcSnapMs < 8000;
  } catch { return false; }
}

// Degats PvP sur PET vers le serveur (cible = id joueur proprietaire).
export function sendPvpPetHit(hit) {
  if (suspended || instanceMode === true) return;
  if (!ws || ws.readyState !== 1 || !hit || !hit.target) return;
  try {
    const h = { t: "pvpPetHit", target: String(hit.target) };
    if (typeof hit.rocket === "string") h.rocket = hit.rocket.slice(0, 16);
    // Canon à particules : validé comme tel côté serveur.
    if (hit.ability === "ability_extra_raygun" || hit.ability === "ability_extra_aurum_burn" || hit.ability === "ability_extra_thermal_burst" || hit.ability === "ability_extra_electro_arc") h.ability = hit.ability;
    if (hit.kind === "sab") {
      h.kind = "sab";
      h.dmg = Math.max(0, Number(hit.dmg) || 0);
    } else {
      h.dmg = Math.max(0, Number(hit.dmg) || 0);
      h.pen = Math.max(0, Math.min(1, Number(hit.pen ?? 0)));
      if (Number.isFinite(Number(hit.critChance))) h.critChance = Number(hit.critChance);
      if (Number.isFinite(Number(hit.critMult))) h.critMult = Number(hit.critMult);
      if (Number(hit.slowPct) > 0) h.slowPct = Math.min(95, Number(hit.slowPct));
      if (Number(hit.slowSec) > 0) h.slowSec = Math.min(30, Number(hit.slowSec));
      if (Number(hit.freezeSec) > 0) h.freezeSec = Math.min(5, Number(hit.freezeSec));
    }
    const hasStatus = (h.slowPct > 0 && h.slowSec > 0) || h.freezeSec > 0 || (h.rocket && hit.accuracyPenaltyPct > 0);
    if ((!(h.dmg > 0) && !hasStatus) || h.dmg > 1e7) return;
    ws.send(JSON.stringify(h));
  } catch {}
}
// Degats PvP vers le serveur (cible = id joueur distant).
export function sendPvpHit(hit) {
  if (suspended || instanceMode === true) return;
  if (!ws || ws.readyState !== 1 || !hit || !hit.target) return;
  try {
    const h = { t: "pvpHit", target: String(hit.target) };
    const ability = abilityHitTag(hit.ability);
    // Hits d'exécution vérifiés serveur : plafond relevé (le serveur
    // tranche : enveloppe contournée uniquement sur droit frais).
    const dmgCap = ability ? 2e9 : 1e7;
    if (ability) h.ability = ability;
    if (typeof hit.rocket === "string") h.rocket = hit.rocket.slice(0, 16);
    if (hit.kind === "sab") {
      h.kind = "sab";
      h.dmg = Math.max(0, Number(hit.dmg) || 0);
    } else {
      h.dmg = Math.max(0, Number(hit.dmg) || 0);
      h.pen = Math.max(0, Math.min(1, Number(hit.pen ?? 0)));
      if (Number.isFinite(Number(hit.critChance))) h.critChance = Number(hit.critChance);
      if (Number.isFinite(Number(hit.critMult))) h.critMult = Number(hit.critMult);
      if (Number(hit.slowPct) > 0) h.slowPct = Math.min(95, Number(hit.slowPct));
      if (Number(hit.slowSec) > 0) h.slowSec = Math.min(30, Number(hit.slowSec));
      if (Number(hit.freezeSec) > 0) h.freezeSec = Math.min(5, Number(hit.freezeSec));
    }
    const hasStatus = (h.slowPct > 0 && h.slowSec > 0) || h.freezeSec > 0 || (h.rocket && hit.accuracyPenaltyPct > 0);
    if ((!(h.dmg > 0) && !hasStatus) || h.dmg > dmgCap) return;
    ws.send(JSON.stringify(h));
  } catch {}
}

// Degats sur NPC partage : le serveur tranche (HP, mort, killer).
// La prediction locale reste affichee, le snapshot corrige a 20 Hz.
export function sendNetHit(hit) {
  if (suspended || instanceMode === true) return;
  if (!ws || ws.readyState !== 1 || !hit || !hit.uid) return;
  try {
    const h = { t: "hit", uid: String(hit.uid) };
    // Incarnation visée : le serveur ignore l'impact si le NPC a respawné
    // entre-temps (sinon les tirs en vol tuaient le nouveau NPC = récompense
    // reçue plusieurs fois pour un seul kill).
    if (Number(hit.seq) > 0) h.seq = Math.floor(Number(hit.seq));
    // Critique tiré localement (affiché pareil chez les autres).
    if (typeof hit.crit === "boolean") h.crit = hit.crit;
    const ability = abilityHitTag(hit.ability);
    if (ability) h.ability = ability;
    if (hit.fromPet === true) h.pet = true;
    if (typeof hit.rocket === "string") h.rocket = hit.rocket.slice(0, 16);
    if (hit.kind === "sab") {
      h.kind = "sab";
      h.dmg = Math.max(0, Number(hit.dmg) || 0);
    } else {
      h.dmg = Math.max(0, Number(hit.dmg) || 0);
      h.pen = Math.max(0, Math.min(1, Number(hit.pen ?? 0)));
      if (Number.isFinite(Number(hit.critChance))) h.critChance = Number(hit.critChance);
      if (Number.isFinite(Number(hit.critMult))) h.critMult = Number(hit.critMult);
      if (Number(hit.weaken) > 0) h.weaken = Number(hit.weaken);
      if (Number(hit.slowPct) > 0) h.slowPct = Math.min(95, Number(hit.slowPct));
      if (Number(hit.slowSec) > 0) h.slowSec = Math.min(30, Number(hit.slowSec));
      if (Number(hit.freezeSec) > 0) h.freezeSec = Math.min(5, Number(hit.freezeSec));
    }
    const hasStatus = (h.slowPct > 0 && h.slowSec > 0) || h.freezeSec > 0;
    if (!(h.dmg > 0) && !hasStatus) return;
    ws.send(JSON.stringify(h));
    // Diagnostic multi (console) : hits envoyes par type.
    try {
      window.__NETHITS__ = window.__NETHITS__ || { sent: 0, sab: 0, direct: 0, lastDmg: 0, lastUid: "" };
      window.__NETHITS__.sent++;
      if (h.kind === "sab") window.__NETHITS__.sab++;
      else window.__NETHITS__.direct++;
      window.__NETHITS__.lastDmg = h.dmg;
      window.__NETHITS__.lastUid = h.uid;
    } catch {}
  } catch {}
}

// Rendu des joueurs distants (interpolation tamponnee) + PET/clones (avant dessin).
export function tickNetplayRemotes(dt = 0.016) {
  // Lissage independant des FPS.
  const frameDt = Math.max(0, Math.min(0.1, Number(dt) || 0));
  const k = 1 - Math.exp(-18 * frameDt);
  const now = performance.now();
  for (const r of remotes.values()) {
    // Expire les auras même entre les snapshots ou pendant un trou réseau.
    const fxElapsed = Math.max(0, now - Number(r._abilityFxAt ?? now)) / 1000;
    r._abilityFxAt = now;
    if (r.hswap > 0 && !r.hswapPaused) {
      r.hswapElapsed = Math.min(r.hswapDur, Number(r.hswapElapsed || 0) + fxElapsed);
      r.hswap = Math.max(0, r.hswapDur - r.hswapElapsed);
    }
    r.jamxT = Math.max(0, Number(r.jamxT || 0) - fxElapsed);
    if (Array.isArray(r.afx)) {
      let live = 0;
      for (const entry of r.afx) {
        entry[1] = Math.max(0, Number(entry[1]) - fxElapsed);
        if (entry[1] > 0) r.afx[live++] = entry;
      }
      r.afx.length = live;
    }
    if (r.dead || r.cloaked || r.cloakCpu) {
      r.afx = [];
      r.fxFlash = null;
    }
    if (r.dead) r.hswap = 0;
    if (r.dead || r.peta !== 1 || !(r.tbrUntil > now)) r.tbrClones = [];
    if (r.dead || !r.afx?.some(entry => Number(entry[0]) === 41 && Number(entry[1]) > 0)) r.holoClones = [];
    r.lastStandT = Math.max(0, Number(r.lastStandT || 0) - fxElapsed);
    r.keresSprT = Math.max(0, Number(r.keresSprT || 0) - fxElapsed);
    for (const clone of [...(r.tbrClones || []), ...(r.holoClones || [])]) {
      const dx = clone.x - clone.rx, dy = clone.y - clone.ry;
      const distance = Math.hypot(dx, dy);
      const cloneK = distance > 0 ? Math.min(k, NET_MAX_ESTIMATED_SPEED * frameDt / distance) : k;
      const moveX = dx * cloneK, moveY = dy * cloneK;
      clone.vx = frameDt > 0 ? moveX / frameDt : 0;
      clone.vy = frameDt > 0 ? moveY / frameDt : 0;
      clone.rx += moveX;
      clone.ry += moveY;
      clone.rangle += Math.atan2(Math.sin(clone.angle - clone.rangle), Math.cos(clone.angle - clone.rangle)) * k;
    }
    // Vaisseau : rejoue entre deux positions vecues (voir renderRemoteMotion).
    renderRemoteMotion(r, now, frameDt);
    const updateInterval = Math.max(50, Math.min(2000, Number(r.updateInterval || 60)));
    const lead = Math.min(predictionLeadSeconds(Math.max(0, now - Number(r.sampleAt || now))), (updateInterval + 120) / 1000);
    // PET : quasi pas d'extrapolation. Le PET tournoie autour de son
    // proprio (collecte, weave de combat) : predire loin devant avec la
    // vitesse estimee fait osciller le rendu en dashs dans tous les sens,
    // surtout si l'emetteur est à ~1 Hz (onglet reduit). On vise la position
    // snapshot, le lissage borne fait le reste.
    const petLead = Math.min(lead, 0.12);
    const petTargetX = Number(r.petx) + Number(r.petvx || 0) * petLead;
    const petTargetY = Number(r.pety) + Number(r.petvy || 0) * petLead;
    const prx = Number(r.petrx ?? r.petx), pry = Number(r.petry ?? r.pety);
    // Téléport du PET (recall vers le proprio, réactivation, changement de
    // map, position périmée) : on snappe direct. Sinon le lissage borné
    // ci-dessous mettrait plusieurs secondes à traverser l'écran en dash.
    if (Math.hypot(Number(r.petx) - prx, Number(r.pety) - pry) > 1500) {
      r.petrx = Number(r.petx);
      r.petry = Number(r.pety);
    } else {
      // Parité vaisseaux : plafond de correction par frame, sinon un trou
      // réseau ou une vitesse estimée en pic donne des gros dashs + allers-
      // retours instables (le lissage seul absorbe ~26 % par frame).
      const petCorrectionX = petTargetX - prx, petCorrectionY = petTargetY - pry;
      const petCorrectionDistance = Math.hypot(petCorrectionX, petCorrectionY);
      const petMaxCorrection = Math.max(1800, NET_MAX_ESTIMATED_SPEED * 2) * frameDt;
      const petK = petCorrectionDistance > 0
        ? Math.min(k, petMaxCorrection / petCorrectionDistance)
        : k;
      let nprx = prx + petCorrectionX * petK;
      let npry = pry + petCorrectionY * petK;
      // Garde-fou final : le PET distant ne dépasse JAMAIS 1500 px/s au
      // rendu (vitesse max réelle : ~1,75x celle du vaisseau). Tout dépassement
      // est un artefact réseau : il devient un rattrapage rapide mais fluide,
      // jamais un dash éclair. Fini les allers-retours instables.
      const stepX = nprx - prx, stepY = npry - pry;
      const stepD = Math.hypot(stepX, stepY);
      const maxStep = NET_MAX_ESTIMATED_SPEED * frameDt;
      if (stepD > maxStep && stepD > 0) {
        nprx = prx + (stepX / stepD) * maxStep;
        npry = pry + (stepY / stepD) * maxStep;
      }
      r.petrx = nprx;
      r.petry = npry;
    }
  }
  for (const n of netNpcs.values()) {
    // A 20 Hz, limiter la prediction aux petits retards. Les NPC lointains
    // (1 Hz) gardent une fenetre adaptee a leur propre cadence d'envoi.
    const leadCap = (Number(n.updateInterval || 50) + 100) / 1000;
    const lead = Math.min(leadCap, predictionLeadSeconds(now - Number(n.sampleAt || now)));
    if (n.jpc) {
      // Vitesse serveur explicite : un arrêt efface immédiatement l'ancienne
      // vitesse. Aucun retard d'interpolation ne s'accumule à la réparation.
      const tx = Number(n.x) + Number(n.vx || 0) * Math.min(0.1, lead);
      const ty = Number(n.y) + Number(n.vy || 0) * Math.min(0.1, lead);
      const rx = Number(n.rx ?? n.x), ry = Number(n.ry ?? n.y);
      const dx = tx - rx, dy = ty - ry, distance = Math.hypot(dx, dy);
      const step = Math.max(Number(n.jpSpeed) || 300, Math.hypot(n.vx || 0, n.vy || 0)) * frameDt;
      const ratio = distance > 0 ? Math.min(1, step / distance) : 0;
      n.rx = rx + dx * ratio; n.ry = ry + dy * ratio;
      continue;
    }
    const targetX = Number(n.x) + Number(n.vx || 0) * lead;
    const targetY = Number(n.y) + Number(n.vy || 0) * lead;
    const rx = Number(n.rx ?? n.x), ry = Number(n.ry ?? n.y);
    const dx = targetX - rx, dy = targetY - ry, distance = Math.hypot(dx, dy);
    const correctionK = distance > 0 ? Math.min(k, NET_MAX_ESTIMATED_SPEED * frameDt / distance) : k;
    n.rx = rx + dx * correctionK;
    n.ry = ry + dy * correctionK;
  }
}

// Soin de groupe (aptitude) vers un joueur : le serveur valide (vaisseau,
// aura active, rayon, montant, cadence) puis crédite la victime, qui affiche
// le +X via le flux ohAt/ohAmt. Plafond client large, le serveur tranche.
export function sendHealAlly(heal) {
  if (suspended || instanceMode === true) return false;
  if (!ws || ws.readyState !== 1 || !heal || !heal.target) return false;
  const ability = abilityHitTag(heal.ability);
  if (!ability) return false;
  const amt = Math.max(0, Math.min(300000, Math.round(Number(heal.amt) || 0)));
  if (!(amt > 0)) return false;
  try {
    ws.send(JSON.stringify({ t: "heal", target: String(heal.target).slice(0, 64),
      amt, ability, sh: heal.shield === true ? 1 : 0 }));
    return true;
  } catch { return false; }
}

// Lien PV du P.E.T (G-HPL) : activation / coupure, tranchées par le serveur.
let petLinkDenied = null;
export function sendPetLink(enabled) {
  if (suspended || instanceMode === true) return false;
  if (!ws || ws.readyState !== 1) return false;
  try { ws.send(JSON.stringify({ t: "petLink", enabled: enabled === true })); return true; } catch { return false; }
}
export function takePetLinkDenied() {
  const d = petLinkDenied;
  petLinkDenied = null;
  return d;
}

// Extras en jeu : activation du CL04K-XL, ou IEM / ISH / SMB en Galaxy
// Gate (pas de skillUse en instance) — le serveur décompte le stock.
export function sendExtraUse(key) {
  if (suspended || !ws || ws.readyState !== 1) return false;
  const k = String(key || "");
  if (k !== "iem" && k !== "ish" && k !== "smb" && k !== "cloak" && !/^tech:ability_tech_[a-z0-9_]{1,40}$/.test(k)) return false;
  try { ws.send(JSON.stringify({ t: "extraUse", key: k })); return true; } catch { return false; }
}
const netExtraInbox = [];
export function drainNetExtraInbox() {
  if (!netExtraInbox.length) return [];
  return netExtraInbox.splice(0, netExtraInbox.length);
}
export function sendSkillUse(skill, details = {}) {
  if (suspended || instanceMode === true) return false;
  if (!ws || ws.readyState !== 1) return false;
  const key = String(skill || "").toLowerCase();
  if (key !== "iem" && key !== "ish" && key !== "smb" && !/^ability_[a-z0-9_-]{1,56}$/.test(key)) return false;
  try {
    ws.send(JSON.stringify({ t: "skillUse", skill: key, enabled: details.enabled !== false,
      phase: details.phase === "heal" || details.phase === "unlink" || details.phase === "fire" ? details.phase : undefined,
      chargeSec: Number.isFinite(Number(details.chargeSec)) ? Math.max(0.5, Math.min(10, Number(details.chargeSec))) : undefined,
      amount: details.phase === "heal" ? Math.max(0, Math.min(35000, Math.round(Number(details.amount) || 0))) : undefined,
      target: String(details.target || "").slice(0, 64),
      rocket: typeof details.rocket === "string" ? details.rocket.slice(0, 16) : undefined,
      chain: (key === "ability_tempest_voltage-link" || key === "ability_tech_chain_impulse") && Array.isArray(details.chain)
        ? details.chain.slice(0, 10).map(id => String(id).slice(0, 64)) : undefined }));
    try {
      if (key.startsWith("ability_")) {
        dbgAbilitySent.unshift({ skill: key, at: Date.now() });
        if (dbgAbilitySent.length > 10) dbgAbilitySent.length = 10;
      }
    } catch {}
    return true;
  } catch { return false; }
}

// Diagnostic live des aptitudes réseau (console : window.__ABILITY_NET__).
// Permet de vérifier chaque maillon : émission lanceur, réception ami,
// auras snapshot par distant. Aucun impact gameplay.
const dbgAbilitySent = [];
const dbgAbilityFx = [];
function dbgRecordSkillFx(ev) {
  try {
    const sk = String(ev?.skill || "");
    if (!sk.startsWith("ability_")) return;
    dbgAbilityFx.unshift({ skill: sk, by: String(ev?.by || ""), at: Date.now() });
    if (dbgAbilityFx.length > 10) dbgAbilityFx.length = 10;
  } catch {}
}

// Le rendu des autres joueurs est dans ORBIT_ENGINE (acces aux sprites).
// Ce module ne fait que le reseau : envoi 20 Hz + snapshots + extrapolation.

try {
  window.__NETPLAY__ = { pushNetplayLocal, netplayLocalUpdateDue, getNetplayRemotes, getNetNpcs, getNetDeaths, getNetBoxes, drainNetBoxInbox, drainNetDmgInbox, drainNetStationDmgInbox, getNetClanBases, drainNetHealInbox, drainNetShotEvents, clearNetShots, sendShotEvent, sendPvpHit, getNetSelf, suspendNetplay, netSuspended, setNetInstanceMode, netInInstance, netConnected, sendPing, netPongAge, netHelloAckAge, netServerVersion, forceNetReconnect, clearNetBoxes, claimNetBox, requestBoxSync, requestStarJumpArrival, netBoxSyncAgeMs, netBoxSnapshotReady, sendNetHit, netMyId, netMyPseudo, netIsAuthed, netNpcFresh, netplayStatus, drainNetChatInbox, sendChat, drainNetAuctionInbox, drainNetStationInbox, requestStationSync, sendStationInstall, sendStationUninstall, sendStationBuild, sendStationReplace, sendStationCancelReplace, sendStationRepair, sendStationDeflectToggle, getNetStationOwners, drainNetPvpKillInbox, drainNetPvpPetKillInbox, sendPvpPetHit, sendPvpLoot, sendPvpLootTake, drainNetPvpLootInbox, drainNetPvpLootTakeInbox, drainNetAdminKickInbox, drainNetAdminBoomInbox, drainNetBannedInbox, netDisconnect, getNetGroup, getNetFriendsOnline, drainNetGroupInviteInbox, drainNetGroupNoticeInbox, drainNetWhisperInbox, sendGroupCreate, sendGroupInvite, sendGroupAccept, sendGroupDecline, sendGroupLeave, sendGroupKick, sendGroupChat, sendGroupSync, sendWhisper, drainNetFriendRequestInbox, consumeFriendsDirty, sendFriendPing, sendFriendResponded };
  window.__NETPLAY_REMOTES__ = remotes;
  window.__NETPLAY_NPCS__ = netNpcs;
  window.__NETPLAY_BOXES__ = netBoxes;
  window.__NETPERF__ = netPerf;
  // Diagnostic aptitudes : maillon émission / réception / auras par distant.
  window.__ABILITY_NET__ = {
    sent: () => dbgAbilitySent.slice(),
    recvFx: () => dbgAbilityFx.slice(),
    remotesAfx: () => {
      const out = {};
      try {
        for (const [rid, r] of remotes) out[String(rid)] = Array.isArray(r?.afx) ? r.afx.slice() : [];
      } catch {}
      return out;
    },
  };
} catch {}
