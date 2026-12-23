"use strict";
// Titres secrets (easter eggs) et notification des titres gagnés en jouant.
//
// Les titres secrets restent « ??? » dans la fenêtre Titres et le wiki tant
// qu'ils ne sont pas débloqués (voir TITLES.js, secret: true). Ceux de type
// "secret" ne se débloquent QUE par les déclencheurs de ce fichier ; les
// autres secrets (morts, solde exact, pacifiste) sont calculés dans TITLES.js
// et détectés par refreshCurrentUserTitles.
//
// Ne rien documenter côté joueur : ni wiki, ni infobulle, ni patchnote.

import { unlockCurrentUserTitle, refreshCurrentUserTitles, getCurrentUserFull } from "./ACCOUNT.js";
import { getTitleById } from "../DATA/TITLES.js";
import { getLang } from "../I18N/I18N.js";

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
const STATUE_SECONDS = 600;
const STATUE_MOVE_TOLERANCE = 6;
const WIKI_OPENS_NEEDED = 100;
const LANGS_NEEDED = 5;
const STATUE_LONG_SECONDS = 3600;
const RADIATION_SECONDS = 60;
const QUICK_DEATH_MS = 15000;
const RAGE_QUIT_MS = 15000;
const TITLE_SWAPS_NEEDED = 50;
const CHAT_MESSAGES_NEEDED = 500;
const SAME_MESSAGE_NEEDED = 5;
const LANG_SEEN_KEY = "orbit_lang_seen";
const TITLE_SWAPS_KEY = "orbit_title_swaps";
const CHAT_SENT_KEY = "orbit_chat_sent";
const WIKI_OPENS_KEY = "orbit_wiki_opens";

let started = false;
let deps = null;

function hasTitle(id) {
  try {
    const u = getCurrentUserFull();
    return Array.isArray(u?.titles?.unlocked) && u.titles.unlocked.map(String).includes(id);
  } catch { return false; }
}

function notifyTitles(ids) {
  const names = [];
  for (const id of ids) {
    const def = getTitleById(id);
    if (def) names.push(`Titre débloqué : ${def.name}`);
  }
  if (!names.length) return;
  try { deps?.notify?.(names.slice(0, 5)); } catch {}
  try { deps?.playSound?.(); } catch {}
}

function unlockSecret(id) {
  if (!deps?.isPlaying?.() || hasTitle(id)) return;
  try {
    const res = unlockCurrentUserTitle(id);
    if (!res?.ok) return;
    try { deps?.onUser?.(res.user); } catch {}
    try { deps?.markDirty?.(); } catch {}
    try { window.dispatchEvent(new CustomEvent("orbit:titles-updated")); } catch {}
    notifyTitles([id]);
  } catch {}
}

// --- Dates et heures (heure locale du joueur) ---
function checkCalendar() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  if (now.getHours() === 3) unlockSecret("insomniaque");
  if (month === 12 && day === 25) unlockSecret("esprit_noel");
  if (month === 1 && day === 1) unlockSecret("premier_vol_annee");
  if (month === 4 && day === 1) unlockSecret("poisson_avril");
  if (now.getDay() === 5 && day === 13) unlockSecret("superstitieux");
  if (month === 10 && day === 31 && now.getHours() >= 18) unlockSecret("nuit_citrouilles");
}

// --- Immobile 10 minutes (vivant, en jeu) ---
let statueAnchor = null;
let statueSeconds = 0;
function checkStatue(dtSec) {
  const p = deps?.getPlayer?.();
  if (!p || p.dead || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
    statueAnchor = null;
    statueSeconds = 0;
    return;
  }
  if (!statueAnchor || Math.hypot(p.x - statueAnchor.x, p.y - statueAnchor.y) > STATUE_MOVE_TOLERANCE) {
    statueAnchor = { x: p.x, y: p.y };
    statueSeconds = 0;
    return;
  }
  statueSeconds += dtSec;
  if (statueSeconds >= STATUE_SECONDS) unlockSecret("statue");
  if (statueSeconds >= STATUE_LONG_SECONDS) unlockSecret("statue_millenaire");
}

// --- Une minute d'affilée dans les radiations, vivant ---
let radiationSeconds = 0;
function checkRadiation(dtSec) {
  if (deps?.isInRadiation?.()) {
    radiationSeconds += dtSec;
    if (radiationSeconds >= RADIATION_SECONDS) unlockSecret("peau_de_plomb");
  } else radiationSeconds = 0;
}

// --- Vie / mort : mort express et rage quit ---
let aliveSince = null;
let lastDeathAt = 0;
function trackAlive() {
  const p = deps?.getPlayer?.();
  if (!p || p.dead) { aliveSince = null; return; }
  if (aliveSince == null) aliveSince = Date.now();
}

function onPlayerDied() {
  const now = Date.now();
  if (aliveSince != null && now - aliveSince < QUICK_DEATH_MS) unlockSecret("aller_simple");
  aliveSince = null;
  lastDeathAt = now;
  // Titres calculés liés à la mort (Kamikaze, radiations...) : tout de suite.
  window.setTimeout(refreshComputedTitles, 2500);
}

function onBeforeLogout() {
  if (lastDeathAt && Date.now() - lastDeathAt < RAGE_QUIT_MS) unlockSecret("rage_quit");
}

function bumpCounter(key) {
  try {
    const n = Math.max(0, Math.floor(Number(localStorage.getItem(key)) || 0)) + 1;
    localStorage.setItem(key, String(n));
    return n;
  } catch { return 0; }
}

function onTitleEquipped() {
  if (bumpCounter(TITLE_SWAPS_KEY) >= TITLE_SWAPS_NEEDED) unlockSecret("indecis");
}

function refreshComputedTitles() {
  if (!deps?.isPlaying?.()) return;
  try {
    const r = refreshCurrentUserTitles();
    if (r?.ok && r.user) deps?.onUser?.(r.user);
  } catch {}
}

// --- Langues essayées (chaque changement recharge la page) ---
function checkLanguages() {
  try {
    const seen = new Set(JSON.parse(localStorage.getItem(LANG_SEEN_KEY) || "[]").map(String));
    seen.add(String(getLang() || "fr"));
    localStorage.setItem(LANG_SEEN_KEY, JSON.stringify([...seen]));
    if (seen.size >= LANGS_NEEDED) unlockSecret("polyglotte");
  } catch {}
}

function onWikiOpened() {
  try {
    const n = Math.max(0, Math.floor(Number(localStorage.getItem(WIKI_OPENS_KEY)) || 0)) + 1;
    localStorage.setItem(WIKI_OPENS_KEY, String(n));
    if (n >= WIKI_OPENS_NEEDED) unlockSecret("rat_bibliotheque");
  } catch {}
}

let konamiPos = 0;
function onKeyDown(e) {
  const key = String(e?.key || "");
  const expected = KONAMI[konamiPos];
  if (key.toLowerCase() === expected.toLowerCase()) {
    konamiPos++;
    if (konamiPos >= KONAMI.length) {
      konamiPos = 0;
      unlockSecret("code_retro");
    }
  } else {
    konamiPos = key === KONAMI[0] ? 1 : 0;
  }
}

let lastChatText = "";
let sameChatCount = 0;
function onChatSent(e) {
  const text = String(e?.detail?.text || "").trim();
  if (text === "42") unlockSecret("la_reponse");
  const norm = text.toLowerCase();
  sameChatCount = norm && norm === lastChatText ? sameChatCount + 1 : 1;
  lastChatText = norm;
  if (sameChatCount >= SAME_MESSAGE_NEEDED) unlockSecret("disque_raye");
  if (bumpCounter(CHAT_SENT_KEY) >= CHAT_MESSAGES_NEEDED) unlockSecret("pipelette");
}

// deps : { isPlaying(), isInRadiation(), getPlayer(), notify(lines[]), playSound(), onUser(user), markDirty() }
export function initSecretTitles(options = {}) {
  if (started) return;
  started = true;
  deps = options;
  try {
    window.addEventListener("orbit:titles-unlocked", (e) => {
      const ids = Array.isArray(e?.detail?.ids) ? e.detail.ids.map(String) : [];
      if (!ids.length) return;
      notifyTitles(ids);
      try { window.dispatchEvent(new CustomEvent("orbit:titles-updated")); } catch {}
    });
    window.addEventListener("orbit:chat-sent", onChatSent);
    window.addEventListener("orbit:window-restoring", (e) => { if (e?.detail?.id === "wikiWindow") onWikiOpened(); });
    window.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("orbit:player-died", onPlayerDied);
    window.addEventListener("orbit:before-logout", onBeforeLogout);
    window.addEventListener("orbit:title-equipped", onTitleEquipped);
  } catch {}

  let languagesChecked = false;
  let refreshAcc = 0;
  const TICK = 1;
  window.setInterval(() => {
    if (!deps?.isPlaying?.()) return;
    if (!languagesChecked) { languagesChecked = true; checkLanguages(); }
    try { trackAlive(); } catch {}
    try { checkStatue(TICK); } catch {}
    try { checkRadiation(TICK); } catch {}
    try {
      const now = new Date();
      if (now.getHours() === 0 && now.getMinutes() === 0) unlockSecret("cendrillon");
    } catch {}
    refreshAcc += TICK;
    if (refreshAcc < 30) return;
    refreshAcc = 0;
    try { checkCalendar(); } catch {}
    // Titres calculés (morts, solde exact, temps de jeu...) : la différence
    // déclenche « orbit:titles-unlocked » (notification ci-dessus).
    refreshComputedTitles();
  }, TICK * 1000);
}
