"use strict";

// UI/UI_ADVENT.js — Calendrier de l'Avent (connexion journalière d'hiver).
// Du 1er au 24 décembre, à chaque chargement, le calendrier s'affiche DANS
// l'écran de chargement (à la place du logo, sans
// cacher DÉPART). Rien à cliquer : la porte du jour s'ouvre toute seule à
// l'entrée en jeu (adventOnGameStart, appelé par startGame) et le serveur
// donne la récompense. Portes ouvertes = gain affiché, manquées = givrées.

import { ADVENT_CATCHUP_DAYS, ADVENT_GRID, adventClaimableDays, adventParisDate, adventReward, adventRewardText, adventToday } from "../SRC/DATA/ADVENT_CALENDAR.js";
import { formatInteger } from "../SRC/CORE/NUMBER_FORMAT.js";
import { escapeHtml } from "./UI_DOM.js";

// Module chargé dès index.html (avant le moteur) : ACCOUNT_NET n'est importé
// qu'au besoin, pour que le calendrier s'affiche à la 1re image.
const net = () => import("../SRC/CORE/ACCOUNT_NET.js");

// Portes déjà ouvertes, mémorisées localement : le calendrier s'affiche
// juste tout de suite, le serveur corrige ensuite si besoin.
const OPENED_KEY = "orbit_advent_opened";
function cachedOpened(year) {
  try {
    const raw = JSON.parse(localStorage.getItem(OPENED_KEY) || "{}") || {};
    return Number(raw.year) === year && Array.isArray(raw.days) ? raw.days.map(Number) : [];
  } catch { return []; }
}
function rememberOpened() {
  try { if (state?.year) localStorage.setItem(OPENED_KEY, JSON.stringify({ year: state.year, days: [...state.opened] })); } catch {}
}

let panel = null;
let state = null; // { year, today, opened: Set }
let gameStarted = false;
let claimStarted = false;
let serverChecked = false;

// Montant court pour la porte : 2M, 500K, 3 000.
function shortQty(n) {
  const v = Math.max(0, Number(n) || 0);
  if (v >= 1e6) return `${+(v / 1e6).toFixed(v % 1e6 ? 1 : 0)}M`;
  if (v >= 1e5) return `${Math.round(v / 1e3)}K`;
  return formatInteger(v);
}

function rewardVisual(reward) {
  if (!reward) return "";
  if (reward.icon) return `<img src="${escapeHtml(reward.icon)}" alt="" draggable="false">`;
  const tag = reward.kind === "credits" ? "C" : reward.kind === "exp" ? "XP" : reward.kind === "honor" ? "H" : "?";
  return `<span class="adventBadge adventBadge-${escapeHtml(reward.kind)}">${tag}</span>`;
}

// Neige sur tout l'écran de chargement (CSS pur, positions aléatoires).
function snowHtml() {
  let out = "";
  for (let i = 0; i < 140; i++) {
    const size = 1.5 + Math.random() * 3.5;
    out += `<i style="left:${(Math.random() * 100).toFixed(1)}%;width:${size.toFixed(1)}px;height:${size.toFixed(1)}px;`
      + `--dur:${(9 + Math.random() * 12).toFixed(1)}s;--delay:-${(Math.random() * 20).toFixed(1)}s;`
      + `--drift:${(Math.random() * 60 - 30).toFixed(0)}px;opacity:${(0.35 + Math.random() * 0.55).toFixed(2)}"></i>`;
  }
  return `<div class="adventSnow" aria-hidden="true">${out}</div>`;
}

// Flocon dessiné (le caractère ❄ peut sortir en emoji mal centré).
const FLAKE_SVG = `<svg class="adventFlake" viewBox="-50 -50 100 100" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round">${
  [0, 60, 120].map((a) => `<g transform="rotate(${a})"><path d="M0-44V44"/><path d="M-11-33L0-22L11-33M-11 33L0 22L11 33"/></g>`).join("")
}</g></svg>`;

// Contenu d'une case récompense : petite icône + quantité discrète.
function rewardInner(reward) {
  if (!reward) return "";
  const qty = Number(reward.qty) || 0;
  let label = "";
  if (reward.kind === "credits" || reward.kind === "exp" || reward.kind === "honor") label = shortQty(qty);
  else if (reward.kind === "booster") label = `${qty} h`;
  else if (qty > 1) label = `×${formatInteger(qty)}`;
  return `${rewardVisual(reward)}${label ? `<span class="adventQty">${escapeHtml(label)}</span>` : ""}`;
}

function doorHtml(day) {
  const reward = adventReward(day);
  const today = state?.today || 0;
  const opened = state?.opened?.has(day);
  let cls = "adventDoor";
  let inner = `<span class="adventNum">${day}</span>`;
  if (opened) {
    cls += " isOpen";
    inner = rewardInner(reward);
  } else if (day === today || (day < today && ADVENT_CATCHUP_DAYS.includes(day))) {
    // Porte du jour : sa récompense est montrée, elle tombe à l'entrée en jeu.
    cls += " isToday";
    inner = rewardInner(reward);
  } else if (day < today) {
    cls += " isMissed";
    inner = FLAKE_SVG;
  } else {
    cls += " isLocked";
  }
  if (reward?.grand) cls += " isGrand";
  return `<div class="${cls}"><span class="adventDoorInner"><span class="adventContent">${inner}</span></span></div>`;
}

function render() {
  if (!panel) return;
  const rows = [];
  // Rangées 7-6-7-4 centrées : le centrage suffit à les décaler en nid d'abeille.
  let at = 0;
  for (const n of [7, 6, 7, 4]) { rows.push(`<div class="adventRow">${ADVENT_GRID.slice(at, at + n).map(doorHtml).join("")}</div>`); at += n; }
  panel.querySelector(".adventGrid").innerHTML = rows.join("");
}

function loadingEl() {
  return document.getElementById("loadingOverlay");
}

function loadingVisible() {
  const el = loadingEl();
  return !!el && el.style.display !== "none" && !el.classList.contains("isLeaving");
}

function show() {
  const host = loadingEl();
  if (panel || !host || gameStarted) return;
  // Déjà dessiné par une autre instance du module : on le réutilise.
  const existing = host.querySelector(".adventPanel");
  if (existing) { panel = existing; render(); return; }
  panel = document.createElement("div");
  panel.className = "adventPanel";
  panel.setAttribute("aria-label", "Calendrier de l'Avent");
  panel.innerHTML = `<div class="adventGrid"></div>`;
  // Juste les cases, sans cadre ; la neige couvre tout l'écran de chargement.
  if (!host.querySelector(".adventSnow")) host.insertAdjacentHTML("beforeend", snowHtml());
  host.appendChild(panel);
  host.classList.add("hasAdvent");
  render();
}

function hide() {
  // À l'entrée en jeu, l'écran part en fondu : on garde le logo en haut.
  if (!gameStarted) { try { loadingEl()?.classList.remove("hasAdvent"); } catch {} }
  panel = null;
  setTimeout(() => { try { document.querySelectorAll(".adventPanel, .adventSnow").forEach((el) => el.remove()); } catch {} }, 260);
}

async function fetchState() {
  const { apiAdventStatus, netActive } = await net();
  if (!netActive()) return false;
  const out = await apiAdventStatus();
  if (!out?.ok) return false;
  state = out.active && Number(out.today) > 0
    ? { year: Number(out.year) || 0, today: Number(out.today), opened: new Set((out.opened || []).map(Number)) }
    : { year: 0, today: 0, opened: new Set() };
  serverChecked = true;
  rememberOpened();
  return true;
}

// Ouvre la porte du jour côté serveur (quelques essais si une sauvegarde
// est en cours) puis annonce le gain en jeu.
async function claimToday(notify) {
  if (claimStarted) return;
  claimStarted = true;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      if (!serverChecked && !(await fetchState())) { await new Promise((r) => setTimeout(r, 3000)); continue; }
      if (!adventClaimableDays(state.today, state.opened).length) return;
      const { apiAdventClaim } = await net();
      const out = await apiAdventClaim();
      if (out?.ok) {
        const days = Array.isArray(out.days) && out.days.length ? out.days.map(Number) : [Number(out.day) || state.today];
        days.forEach((d) => state.opened.add(d));
        rememberOpened();
        days.forEach((d, i) => {
          const text = adventRewardText(out.rewards?.[i] || adventReward(d), formatInteger);
          try { notify?.([`Calendrier de l'Avent — jour ${d}`, `Vous avez reçu ${text}`], [text]); } catch {}
        });
        return;
      }
      if (/déjà ouverte|fermé/i.test(String(out?.error || ""))) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 3000));
  }
}

// Dès le chargement de la page : calendrier affiché tout de suite (date
// locale + portes mémorisées), puis état serveur dès que la session est là.
let initDone = false;
export function initAdventCalendar() {
  if (initDone) return;
  initDone = true;
  const today = adventToday();
  if (!today) return;
  const { year } = adventParisDate();
  state = { year, today, opened: new Set(cachedOpened(year)) };
  if (loadingVisible()) show();
  let tries = 0;
  const tick = async () => {
    if (gameStarted || serverChecked) return;
    tries++;
    let ok = false;
    try { ok = await fetchState(); } catch {}
    if (ok) {
      if (!state.today) hide();
      else render();
      return;
    }
    if (tries < 60) setTimeout(tick, 1500);
  };
  tick();
}

// Auto-démarrage : ce module est chargé directement par index.html.
if (typeof document !== "undefined") {
  if (document.getElementById("loadingOverlay")) initAdventCalendar();
  else document.addEventListener("DOMContentLoaded", initAdventCalendar, { once: true });
}

// Entrée en jeu (DÉPART) : le calendrier part avec l'écran de chargement et
// la porte du jour est récupérée automatiquement.
// notify(lines, goldTerms) : affichage en jeu fourni par le moteur.
export function adventOnGameStart(notify) {
  gameStarted = true;
  hide();
  if (!adventToday()) return;
  claimToday(notify);
}
