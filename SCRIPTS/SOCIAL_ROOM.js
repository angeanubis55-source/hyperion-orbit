// SCRIPTS/SOCIAL_ROOM.js — Groupes (escadrilles) + murmures inter-joueurs.
// Groupes éphémères cross-map (max 10, leader = créateur) + chat de groupe.
// Les amis persistants vivent dans ACCOUNT_SERVER.js (table friends) ;
// ici : invites, membership, relais des messages. Le câblage réseau
// (lookup par pseudo, envoi ciblé) est injecté par MULTI_SERVER.js.
//
// Contexte attendu :
//   {
//     id, state, authed,
//     send(obj),                    // -> ce socket
//     sendTo(pid, obj),             // -> un pilote (room ou instance)
//     findByPseudo(pseudo),         // -> { id, pseudo } | null (connecté)
//     describe(pid),                // -> { id, pseudo, map } | null
//     onGroupChanged(memberIds),    // hook optionnel (ex : resync)
//   }

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const GROUP_MAX = 10;
const INVITE_TTL_MS = 15_000;
const DISCONNECT_GRACE_MS = 12_000;
const RALLY_TTL_MS = 3_000;
const RALLY_MIN_MS = 1_500; // anti-spam du ping de groupe
const rallyLast = new Map();
const WHISPER_MIN_MS = 800;
const GROUP_CHAT_MIN_MS = 500;

let nextGroup = 1;
const groups = new Map(); // gid -> { id, leader, members: [pid], created }
const memberGroup = new Map(); // pid -> gid
const invites = new Map(); // targetPid -> { gid, from, fromPseudo, at }
const whisperLast = new Map(); // pid -> timestamp
const groupChatLast = new Map(); // pid -> timestamp
const disconnectTimers = new Map(); // pid -> timeout

const cleanPseudo = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 20);

function publicGroup(gid, ctx) {
  const g = groups.get(gid);
  if (!g) return null;
  // La fiche réseau peut manquer pendant une reconnexion. Ne pas remplacer
  // l'identité connue par « Pilote / ? », ni traiter le cache comme connecté.
  const details = g.memberDetails || (g.memberDetails = new Map());
  return {
    id: gid,
    leader: String(g.leader),
    invitesLocked: g.invitesLocked === true,
    rally: g.rally && Number(g.rally.expiresAt) > Date.now() ? { ...g.rally } : null,
    members: g.members.map((pid) => {
      const live = ctx.describe(pid);
      const previous = details.get(String(pid));
      const d = live || previous || {};
      const member = {
        id: String(pid), pseudo: cleanPseudo(d.pseudo) || previous?.pseudo || "Pilote", map: String(d.map || previous?.map || ""), online: !!live?.online,
        instance: d.instance === true, x: Number(d.x) || 0, y: Number(d.y) || 0,
        b2: Array.isArray(d.b2) ? d.b2.map((v) => String(v || "")).slice(0, 16) : [],
        hpPct: Math.max(0, Math.min(1, Number(d.hpPct ?? 1))), shPct: Math.max(0, Math.min(1, Number(d.shPct ?? 1))),
        hpMax: Math.max(1, Number(d.hpMax) || 1), shMax: Math.max(0, Number(d.shMax) || 0),
        dead: d.dead === true, shipId: String(d.shipId || "").slice(0, 64), petActive: d.petActive === true,
        combat: d.combat === "player" ? "player" : (d.combat === "npc" ? "npc" : ""),
        targetName: String(d.targetName || "").slice(0, 64),
        targetHpPct: Math.max(0, Math.min(1, Number(d.targetHpPct ?? 0))),
        targetShPct: Math.max(0, Math.min(1, Number(d.targetShPct ?? 0))),
        targetHpMax: Math.max(0, Number(d.targetHpMax) || 0),
        targetShMax: Math.max(0, Number(d.targetShMax) || 0),
      };
      if (live) details.set(String(pid), member);
      if (!member.online) {
        member.b2 = [];
        member.combat = "";
        member.targetName = "";
        member.targetHpPct = member.targetShPct = member.targetHpMax = member.targetShMax = 0;
      }
      return member;
    }),
  };
}

function pushGroup(gid, ctx, extra = {}) {
  const pub = publicGroup(gid, ctx);
  const g = groups.get(gid);
  if (!g) return;
  // Un groupe à un seul membre est seulement une préparation d'invitation :
  // il ne devient visible qu'au moment où un second joueur accepte.
  if (g.members.length <= 1) return;
  for (const pid of g.members) {
    try { ctx.sendTo(pid, { t: "groupUpdate", group: pub, ...extra }); } catch {}
  }
}

function leaveGroup(pid, ctx) {
  clearDisconnectTimer(pid);
  const gid = memberGroup.get(pid);
  if (!gid) return false;
  const g = groups.get(gid);
  if (!g) { memberGroup.delete(pid); return false; }
  g.members = g.members.filter((m) => String(m) !== String(pid));
  g.memberDetails?.delete(String(pid));
  memberGroup.delete(pid);
  if (g.members.length <= 1) {
    dissolveGroup(gid, ctx);
    return true;
  }
  if (String(g.leader) === String(pid)) g.leader = g.members[0];
  pushGroup(gid, ctx);
  return true;
}

// Plus d'escadrille : clôture, le dernier repart en solo aussi.
function dissolveGroup(gid, ctx) {
  try {
    const g = groups.get(gid);
    if (!g) return;
    for (const m of g.members) {
      clearDisconnectTimer(m);
      memberGroup.delete(String(m));
      try { ctx.sendTo(String(m), { t: "groupUpdate", group: null }); } catch {}
    }
    groups.delete(gid);
  } catch {}
}

// Escadrille solo restante (ex : invitation refusée) : clôture silencieuse.
function dissolveIfSolo(pid, ctx) {
  try {
    const gid = memberGroup.get(String(pid));
    const g = gid ? groups.get(gid) : null;
    if (!g || g.members.length > 1) return;
    dissolveGroup(gid, ctx);
  } catch {}
}

function pruneInvites(now, ctx) {
  for (const [pid, inv] of invites) {
    if (now - Number(inv?.at || 0) <= INVITE_TTL_MS) continue;
    invites.delete(pid);
    if (!ctx) continue;
    // L'invitant ne doit pas rester coincé dans un groupe solo fantôme
    // (invisible côté client, mais bloquant les futures invites) : on le
    // dissout, sauf si une autre invitation en cours référence encore
    // le même groupe.
    const gid = String(inv?.gid || "");
    let stillUsed = false;
    for (const other of invites.values()) {
      if (String(other?.gid) === gid && now - Number(other?.at || 0) <= INVITE_TTL_MS) { stillUsed = true; break; }
    }
    if (!stillUsed) {
      try { dissolveIfSolo(String(inv?.from || ""), ctx); } catch {}
    }
  }
}

// Un groupe à un seul membre est une préparation d'invitation invisible :
// seul un groupe de 2+ compte comme "être dans un groupe".
function inRealGroup(pid) {
  const gid = memberGroup.get(String(pid));
  if (!gid) return null;
  if ((groups.get(gid)?.members?.length || 0) <= 1) return null;
  return gid;
}

// Fantôme solo sans invitation sortante en cours : ménage silencieux
// (ex : toutes les invites ont expiré entre deux prunes).
function reapSoloGhost(pid, ctx) {
  try {
    const key = String(pid);
    const gid = memberGroup.get(key);
    const g = gid ? groups.get(gid) : null;
    if (!g || g.members.length > 1) return;
    const now = Date.now();
    for (const inv of invites.values()) {
      if (String(inv?.from) === key && String(inv?.gid) === String(gid) && now - Number(inv?.at || 0) <= INVITE_TTL_MS) return;
    }
    dissolveGroup(gid, ctx);
  } catch {}
}

export function socialGroupOf(pid) {
  return inRealGroup(pid);
}

export function socialDescribeGroup(pid, ctx) {
  const gid = memberGroup.get(String(pid));
  if (!gid) return null;
  if ((groups.get(gid)?.members?.length || 0) <= 1) return null;
  return publicGroup(gid, ctx);
}

// Changement de map / pseudo : rafraîchit la fiche groupe des coéquipiers.
export function socialPeerChanged(pid, ctx) {
  try {
    clearDisconnectTimer(pid);
    const gid = memberGroup.get(String(pid));
    if (gid && groups.has(gid)) pushGroup(gid, ctx);
  } catch {}
}

// Déconnexion : quitte le groupe + purge les invites le concernant.
function clearDisconnectTimer(pid) {
  const key = String(pid);
  const timer = disconnectTimers.get(key);
  if (timer != null) clearTimeout(timer);
  disconnectTimers.delete(key);
}

export function socialPeerGone(pid, ctx, { graceMs = DISCONNECT_GRACE_MS } = {}) {
  try {
    pruneInvites(Date.now(), ctx);
    for (const [target, inv] of invites) {
      if (String(target) === String(pid) || String(inv?.from) === String(pid)) invites.delete(target);
    }
    const key = String(pid);
    clearDisconnectTimer(key);
    // MULTI_SERVER a déjà conservé le socket pendant sa grâce de reconnexion.
    // À son expiration, quitter immédiatement plutôt que doubler ce délai.
    if (graceMs <= 0) { leaveGroup(key, ctx); return; }
    const gid = memberGroup.get(key);
    if (gid) pushGroup(gid, ctx);
    disconnectTimers.set(key, setTimeout(() => {
      disconnectTimers.delete(key);
      try { leaveGroup(key, ctx); } catch {}
    }, graceMs));
  } catch {}
}

export function handleSocialMessage(ctx, msg) {
  const t = msg?.t;
  if (t !== "groupCreate" && t !== "groupInvite" && t !== "groupAccept" && t !== "groupDecline"
    && t !== "groupLeave" && t !== "groupKick" && t !== "groupChat" && t !== "groupSync"
    && t !== "groupInviteLock" && t !== "groupRally" && t !== "whisper") {
    return false;
  }
  const me = String(ctx.id);
  try {
    if (t === "groupSync") {
      reapSoloGhost(me, ctx);
      ctx.send({ t: "groupUpdate", group: socialDescribeGroup(me, ctx) });
      const inv = invites.get(me);
      if (inv && Date.now() - Number(inv.at || 0) <= INVITE_TTL_MS) {
        ctx.send({ t: "groupInvite", from: String(inv.from), fromPseudo: cleanPseudo(inv.fromPseudo), groupId: String(inv.gid), expiresAt: Number(inv.at) + INVITE_TTL_MS });
      }
      return true;
    }
    if (t === "groupCreate") {
      // Bouton Créer retiré (création auto à l'invitation) : conservé
      // pour compatibilité protocole, silencieux.
      if (inRealGroup(me)) { ctx.send({ t: "groupNotice", text: "Tu es déjà dans un groupe." }); return true; }
      const gid = `g${nextGroup++}`;
      groups.set(gid, { id: gid, leader: me, members: [me], created: Date.now(), invitesLocked: false, rally: null });
      memberGroup.set(me, gid);
      pushGroup(gid, ctx);
      return true;
    }
    if (t === "groupInvite") {
      pruneInvites(Date.now(), ctx);
      const target = ctx.findByPseudo(msg.to);
      if (!target || ctx.blocked?.(String(target.id), me) === true) { ctx.send({ t: "groupNotice", text: "Pilote introuvable ou hors ligne." }); return true; }
      if (String(target.id) === me) { ctx.send({ t: "groupNotice", text: "Tu ne peux pas t'inviter toi-même." }); return true; }
      let gid = memberGroup.get(me);
      if (!gid) {
        gid = `g${nextGroup++}`;
        groups.set(gid, { id: gid, leader: me, members: [me], created: Date.now(), invitesLocked: false, rally: null });
        memberGroup.set(me, gid);
      }
      const g = groups.get(gid);
      if (g.invitesLocked === true && String(g.leader) !== me) { ctx.send({ t: "groupNotice", text: "Les invitations sont verrouillées par le chef." }); return true; }
      if (g.members.length >= GROUP_MAX) { ctx.send({ t: "groupNotice", text: `Groupe plein (${GROUP_MAX} max).` }); return true; }
      if (inRealGroup(String(target.id))) { ctx.send({ t: "groupNotice", text: `${target.pseudo} est déjà dans un groupe.` }); return true; }
      invites.set(String(target.id), { gid, from: me, fromPseudo: cleanPseudo(ctx.state?.pseudo), at: Date.now() });
      const expiresAt = Date.now() + INVITE_TTL_MS;
      ctx.sendTo(String(target.id), { t: "groupInvite", from: me, fromPseudo: cleanPseudo(ctx.state?.pseudo), groupId: gid, expiresAt });
      ctx.send({ t: "groupInviteSent", toPseudo: cleanPseudo(target.pseudo), expiresAt });
      return true;
    }
    if (t === "groupAccept") {
      pruneInvites(Date.now(), ctx);
      const inv = invites.get(me);
      if (!inv) { ctx.send({ t: "groupNotice", text: "Aucune invitation en attente." }); return true; }
      invites.delete(me);
      const g = groups.get(String(inv.gid));
      if (!g) { ctx.send({ t: "groupNotice", text: "Ce groupe n'existe plus." }); return true; }
      if (g.members.length >= GROUP_MAX) { ctx.send({ t: "groupNotice", text: "Groupe plein." }); return true; }
      leaveGroup(me, ctx);
      g.members.push(me);
      memberGroup.set(me, gidOf(g));
      pushGroup(gidOf(g), ctx);
      return true;
    }
    if (t === "groupDecline") {
      const inv = invites.get(me);
      invites.delete(me);
      if (inv) {
        try { ctx.sendTo(String(inv.from), { t: "groupNotice", text: `${cleanPseudo(ctx.state?.pseudo) || "Un pilote"} a refusé ton invitation.` }); } catch {}
        dissolveIfSolo(String(inv.from), ctx);
      }
      ctx.send({ t: "groupUpdate", group: socialDescribeGroup(me, ctx) });
      return true;
    }
    if (t === "groupLeave") {
      if (!leaveGroup(me, ctx)) ctx.send({ t: "groupUpdate", group: null });
      else ctx.send({ t: "groupUpdate", group: null });
      return true;
    }
    if (t === "groupKick") {
      const gid = memberGroup.get(me);
      const g = gid ? groups.get(gid) : null;
      if (!g || String(g.leader) !== me) { ctx.send({ t: "groupNotice", text: "Seul le chef peut exclure." }); return true; }
      const target = String(msg.target || "");
      if (!target || String(g.leader) === target) return true;
      if (!g.members.some((m) => String(m) === target)) { ctx.send({ t: "groupNotice", text: "Pas dans ton groupe." }); return true; }
      g.members = g.members.filter((m) => String(m) !== target);
      clearDisconnectTimer(target);
      g.memberDetails?.delete(target);
      memberGroup.delete(target);
      try { ctx.sendTo(target, { t: "groupUpdate", group: null }); } catch {}
      try { ctx.sendTo(target, { t: "groupNotice", text: "Tu as été exclu du groupe." }); } catch {}
      if (g.members.length <= 1) dissolveGroup(gid, ctx);
      else pushGroup(gid, ctx);
      return true;
    }
    if (t === "groupInviteLock") {
      const gid = memberGroup.get(me);
      const g = gid ? groups.get(gid) : null;
      if (!g || String(g.leader) !== me) { ctx.send({ t: "groupNotice", text: "Seul le chef peut régler les invitations." }); return true; }
      g.invitesLocked = msg.locked === true;
      pushGroup(gid, ctx);
      return true;
    }
    if (t === "groupRally") {
      const gid = memberGroup.get(me);
      const g = gid ? groups.get(gid) : null;
      if (!g || String(g.leader) !== me) { ctx.send({ t: "groupNotice", text: "Seul le chef peut poser un rassemblement." }); return true; }
      const d = ctx.describe(me) || {};
      if (d.instance === true) { ctx.send({ t: "groupNotice", text: "Rassemblement indisponible en Galaxy Gate." }); return true; }
      // Ping de groupe : diffusé une fois à chaque membre (rien de stocké,
      // donc aucune dépendance à l'horloge des clients).
      const now = Date.now();
      if (now - Number(rallyLast.get(me) || 0) < RALLY_MIN_MS) return true;
      rallyLast.set(me, now);
      // Point choisi par le chef (clic sur la carte), sinon sa position.
      const mx = Number(msg.x), my = Number(msg.y);
      const picked = Number.isFinite(mx) && Number.isFinite(my);
      const px = picked ? Math.max(0, Math.min(100000, mx)) : Number(d.x) || 0;
      const py = picked ? Math.max(0, Math.min(100000, my)) : Number(d.y) || 0;
      const ping = { t: "groupPing", from: me, map: String(d.map || ""), x: Math.round(px), y: Math.round(py) };
      // Ping « danger » (triangle rouge) ; sinon point de rassemblement.
      if (msg.kind === "danger") ping.kind = "danger";
      for (const m of g.members) {
        try { ctx.sendTo(m, ping); } catch {}
      }
      return true;
    }
    if (t === "groupChat") {
      const gid = memberGroup.get(me);
      if (!gid || !groups.has(gid)) { ctx.send({ t: "groupNotice", text: "Rejoins un groupe pour discuter." }); return true; }
      const now = Date.now();
      if (now - Number(groupChatLast.get(me) || 0) < GROUP_CHAT_MIN_MS) return true;
      const text = String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
      if (!text) return true;
      groupChatLast.set(me, now);
      const g = groups.get(gid);
      const entry = { t: "groupMsg", from: me, fromPseudo: cleanPseudo(ctx.state?.pseudo), text, at: now };
      for (const m of g.members) {
        try { ctx.sendTo(m, entry); } catch {}
      }
      return true;
    }
    if (t === "whisper") {
      const now = Date.now();
      if (now - Number(whisperLast.get(me) || 0) < WHISPER_MIN_MS) return true;
      const target = ctx.findByPseudo(msg.to);
      if (!target || ctx.blocked?.(String(target.id), me) === true) { ctx.send({ t: "whisperNotice", text: "Pilote introuvable ou hors ligne." }); return true; }
      const text = String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
      if (!text) return true;
      whisperLast.set(me, now);
      const entry = { t: "whisperMsg", from: me, fromPseudo: cleanPseudo(ctx.state?.pseudo), text, at: now };
      try { ctx.sendTo(String(target.id), entry); } catch {}
      // Accusé de réception (le client affiche son propre message).
      ctx.send({ t: "whisperSent", to: String(target.id), toPseudo: target.pseudo, text, at: now });
      return true;
    }
  } catch {}
  return true;
}

// --- Reprise après redémarrage serveur (mise à jour) ---------------------
// Les groupes (comptes u_* seulement) sont sauvegardés sur disque toutes les
// quelques secondes et à l'arrêt. Au démarrage, ils sont recréés tels quels
// (même id, même chef) ; un membre qui ne revient pas dans les 10 min le
// quitte comme après une déconnexion.
const RESTORE_MAX_AGE_MS = 15 * 60_000;
const RESTORE_GRACE_MS = 10 * 60_000;
let persistFrozen = false;
let lastPersisted = "";

// final : arrêt du serveur. La sauvegarde est figée, sinon les déconnexions
// de l'arrêt videraient les groupes avant la sortie.
export function persistSocialGroups(file, { final = false } = {}) {
  if (persistFrozen) return;
  if (final) persistFrozen = true;
  try {
    const list = [];
    for (const g of groups.values()) {
      const members = (g?.members || []).map(String).filter((pid) => pid.startsWith("u_"));
      if (members.length <= 1) continue;
      const details = {};
      for (const pid of members) {
        const d = g.memberDetails?.get(pid);
        if (d) details[pid] = { pseudo: cleanPseudo(d.pseudo), map: String(d.map || "").slice(0, 32) };
      }
      list.push({
        id: String(g.id), leader: members.includes(String(g.leader)) ? String(g.leader) : members[0],
        members, invitesLocked: g.invitesLocked === true, created: Number(g.created) || 0, details,
      });
    }
    const body = JSON.stringify({ nextGroup, groups: list });
    if (body === lastPersisted && !final) return;
    lastPersisted = body;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify({ v: 1, savedAt: Date.now(), nextGroup, groups: list }));
    renameSync(`${file}.tmp`, file);
  } catch {}
}

// ctx : { sendTo(pid, obj), describe(pid) } (comme les autres contextes).
export function restoreSocialGroups(file, ctx, now = Date.now()) {
  let restored = 0;
  try {
    const saved = JSON.parse(readFileSync(file, "utf8") || "{}");
    if (!(now - Number(saved?.savedAt || 0) <= RESTORE_MAX_AGE_MS)) return 0;
    let maxNo = Math.max(1, Math.floor(Number(saved.nextGroup) || 1));
    for (const raw of Array.isArray(saved.groups) ? saved.groups : []) {
      const gid = String(raw?.id || "");
      if (!/^g\d+$/.test(gid) || groups.has(gid)) continue;
      const members = [...new Set((Array.isArray(raw.members) ? raw.members : []).map(String)
        .filter((pid) => pid.startsWith("u_") && !memberGroup.has(pid)))].slice(0, GROUP_MAX);
      if (members.length <= 1) continue;
      const details = new Map();
      for (const pid of members) {
        const d = raw.details?.[pid];
        if (d) details.set(pid, { id: pid, pseudo: cleanPseudo(d.pseudo) || "Pilote", map: String(d.map || "").slice(0, 32) });
      }
      groups.set(gid, {
        id: gid, leader: members.includes(String(raw.leader)) ? String(raw.leader) : members[0],
        members, created: Number(raw.created) || now, invitesLocked: raw.invitesLocked === true,
        rally: null, memberDetails: details,
      });
      for (const pid of members) {
        memberGroup.set(pid, gid);
        // Pas revenu à temps : quitte le groupe (comme une déconnexion).
        disconnectTimers.set(pid, setTimeout(() => {
          disconnectTimers.delete(pid);
          try { leaveGroup(pid, ctx); } catch {}
        }, RESTORE_GRACE_MS));
      }
      maxNo = Math.max(maxNo, Number(gid.slice(1)) + 1);
      restored++;
    }
    nextGroup = Math.max(nextGroup, maxNo);
  } catch {}
  return restored;
}

function gidOf(g) {
  return String(g?.id || "");
}
