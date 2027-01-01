"use strict";

// Récompense quotidienne : fenêtre temporaire au centre de l'écran (comme le
// Commerce, sans icône dans le dock), ouverte à chaque lancement (même déjà
// réclamée) sauf si « Ne plus afficher aujourd'hui » est cochée pour ce jour. Se ferme avec Réduire, avec son icône
// ou avec « Réclamer ». Calendrier lundi → dimanche tiré au sort chaque
// semaine ; un jour manqué est perdu. Le serveur décide seul du jour et donne
// les objets (SRC/DATA/DAILY_REWARD.js, /api/daily-reward). Hors connexion :
// rien.

import { apiDailyRewardClaim, apiDailyRewardState, netActive } from "../SRC/CORE/ACCOUNT_NET.js";
import { findCatalogItem } from "../SRC/CORE/CATALOG.js";
import { DAILY_REWARD_WEEKDAYS, dailyRewardDayKey } from "../SRC/DATA/DAILY_REWARD.js";
import { getCurrentUserFull } from "../SRC/CORE/ACCOUNT.js";
import { formatInteger } from "../SRC/CORE/NUMBER_FORMAT.js";
import { t } from "../SRC/I18N/I18N.js";

const WINDOW_ID = "dailyRewardWindow";
const ICON = `<img class="menuIconImg" src="ASSETS/UI/MENU/returnee_login_hover.png" alt="" draggable="false">`;

let started = false;
let root = null;
let state = null;
let claiming = false;
let nextTimer = 0;

// « Ne plus afficher aujourd'hui » : jour (Paris) mémorisé par compte.
const HIDE_PREFIX = "orbit_daily_reward_hide_";
function hideKey() {
  let id = "";
  try { id = String(getCurrentUserFull()?.id || ""); } catch {}
  return HIDE_PREFIX + (id || "guest");
}
function hiddenToday() {
  try { return localStorage.getItem(hideKey()) === dailyRewardDayKey(); } catch { return false; }
}
function setHiddenToday(on) {
  try {
    if (on) localStorage.setItem(hideKey(), dailyRewardDayKey());
    else localStorage.removeItem(hideKey());
  } catch {}
}

// Image et quantité affichée d'une récompense (pas de nom sous l'image ;
// le nom reste en info-bulle).
function rewardView(reward) {
  const item = findCatalogItem(reward.itemId);
  const quantity = Math.max(1, Math.floor(Number(reward.quantity) || 1));
  const ammo = Object.entries(item?.give?.ammo || {})[0];
  if (ammo) {
    return {
      icon: `/ASSETS/ITEMS/AMMO_${String(ammo[0]).toUpperCase()}.png`,
      amount: formatInteger((Number(ammo[1]) || 0) * quantity),
      name: item?.name || "",
      count: (Number(ammo[1]) || 0) * quantity,
      kind: "ammo",
    };
  }
  const rocket = Object.entries(item?.give?.rockets || {})[0];
  if (rocket) {
    const count = (Number(rocket[1]) || 0) * quantity;
    return { icon: item?.icon || "", amount: formatInteger(count), name: String(item?.name || "").replace(/^Roquette /, ""), count, kind: "rocket" };
  }
  return { icon: item?.icon || "", amount: `×${quantity}`, name: item?.fullName || item?.name || "", count: quantity, kind: "item" };
}

// Carte d'un jour : prise (grisée, contour vert), manquée (jour passé non pris, contour
// rouge), aujourd'hui (contour qui clignote) ou à venir.
function cardHtml(index, s) {
  const day = index + 1;
  const claimed = s.claimed.includes(day);
  const missed = !claimed && day < s.day;
  const today = s.claimable && day === s.day;
  const views = (s.rewards[index] || []).map(rewardView);
  const cls = ["drCard", claimed ? "drClaimed" : "", missed ? "drMissed" : "", today ? "drToday" : "", day === 7 ? "drGold drBig" : ""].filter(Boolean).join(" ");
  const items = views.map(v => `<span class="drItem"><img class="drImg" src="${v.icon}" alt="" title="${v.name}" draggable="false"><span class="drAmt">${v.amount}</span></span>`).join("");
  return `<div class="${cls}"><span class="drDay">${t(DAILY_REWARD_WEEKDAYS[index])}</span><span class="drItems">${items}</span></div>`;
}

function render() {
  if (!root || !state) return;
  const s = state;
  root.querySelector(".drRow").innerHTML = DAILY_REWARD_WEEKDAYS.map((_, i) => cardHtml(i, s)).join("");
  root.querySelector(".drStreak").innerHTML = [
    `<b>${t(`Récupérées cette semaine : ${s.claimed.length}/7`)}</b>`,
    `<span>${t("Nouvelles récompenses chaque lundi.")}</span>`,
    `<span class="drWarn">${t("Un jour manqué est perdu.")}</span>`,
  ].join("");
  const hide = root.querySelector(".drHideInput");
  if (hide) hide.checked = hiddenToday();
  const btn = root.querySelector(".drClaimBtn");
  btn.disabled = claiming || !s.claimable;
  btn.textContent = s.claimable ? t("Réclamer") : t("Réclamé");
}

function build() {
  if (root) return root;
  root = document.createElement("div");
  root.id = WINDOW_ID;
  root.className = "panel dailyRewardPanel";
  root.innerHTML = `
    <div class="drBody" translate="no">
      <div class="drRow"></div>
      <div class="drFoot">
        <div class="drStreak"></div>
        <div class="drActions">
          <label class="drHide"><input class="drHideInput" type="checkbox"><span>${t("Ne plus afficher aujourd'hui")}</span></label>
          <button class="drClaimBtn" type="button">${t("Réclamer")}</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(root);
  root.querySelector(".drClaimBtn").addEventListener("click", claim);
  root.querySelector(".drHideInput").addEventListener("change", (e) => setHiddenToday(e.target.checked));
  window.GameWindowManager?.register({
    id: WINDOW_ID, title: "Récompense quotidienne", icon: ICON,
    root, card: root, defaultOpen: false, dock: false,
  });
  try { window.GameWindowManager?.close?.(WINDOW_ID); } catch {}
  return root;
}

function isOpen() {
  return !!root && root.style.display !== "none" && !root.classList.contains("gameWinMinimized");
}

function open() {
  build();
  render();
  if (isOpen()) return;
  try { window.GameWindowManager?.restore(WINDOW_ID); } catch {}
  // Toujours au centre, comme une fenêtre temporaire (offsetWidth : taille
  // réelle, sans l'agrandissement de l'animation d'ouverture).
  requestAnimationFrame(() => {
    if (!root) return;
    root.style.left = `${Math.max(8, Math.round((innerWidth - root.offsetWidth) / 2))}px`;
    root.style.top = `${Math.max(8, Math.round((innerHeight - root.offsetHeight) / 2))}px`;
    root.style.right = "auto";
    root.style.bottom = "auto";
  });
}

function close() {
  try { window.GameWindowManager?.minimize(WINDOW_ID); } catch {}
}

function notify(text, type = "info") {
  const engine = window.__ORBIT_ENGINE__;
  try {
    if (engine?.showNotification) engine.showNotification(text, 3, type);
    else engine?.showToast?.(text, 2);
  } catch {}
}

async function claim() {
  if (claiming || !state?.claimable) return;
  claiming = true;
  render();
  const out = await apiDailyRewardClaim();
  claiming = false;
  if (out?.state) state = out.state;
  if (!out?.ok) {
    render();
    if (!out?.ignored) notify(out?.error || "Réclamation impossible, réessaie.", "error");
    if (out?.state && !out.state.claimable) close();
    return;
  }
  render();
  close();
  // Textes en français : showNotification les traduit (patterns {0}).
  notify("Récompense du jour réclamée !", "success");
  for (const reward of out.rewards || []) {
    const v = rewardView(reward);
    const n = formatInteger(v.count);
    notify(v.kind === "ammo" ? `Vous avez reçu ${n} munitions ${v.name}`
      : v.kind === "rocket" ? `Vous avez reçu ${n} roquettes ${v.name}`
        : `Vous avez reçu ${n} ${v.name}`, "success");
  }
  scheduleNext();
}

// Nouveau jour pendant la partie : la fenêtre se rouvre à minuit (Paris).
function scheduleNext() {
  clearTimeout(nextTimer);
  const wait = Math.max(5000, Math.min(Number(state?.msToNext) || 3_600_000, 2_147_000_000)) + 5000;
  nextTimer = setTimeout(check, wait);
}

async function check() {
  if (!netActive()) return;
  const out = await apiDailyRewardState();
  if (!out?.ok || !out.state) { clearTimeout(nextTimer); nextTimer = setTimeout(check, 600_000); return; }
  state = out.state;
  if (!hiddenToday()) open();
  else render();
  scheduleNext();
}

export function initDailyRewardUI() {
  if (started) return;
  started = true;
  // Attend que la partie ait démarré (fenêtres et compte prêts).
  const boot = setInterval(() => {
    const s = window.__ORBIT_ENGINE__?.getTutorialState?.();
    if (!s?.started || !window.GameWindowManager) return;
    clearInterval(boot);
    if (!netActive()) return;
    build();
    check();
  }, 1000);
}
