"use strict";
import { isWindowShown } from "../SRC/CORE/BACKGROUND_REFRESH.js";
import { escapeHtml } from "./UI_DOM.js";

// Fenêtre de confirmation commune : même présentation que « Copier sur un
// vaisseau » (icône et coin Réduire pour fermer, une seule action). Avec un
// hostId, elle ne bloque que le contenu de cette fenêtre du jeu et la suit ;
// sans hostId (portails), elle couvre tout l'écran.

const ICONS = {
  question: `<circle cx="12" cy="12" r="9"/><path d="M9.5 9.3a2.6 2.6 0 1 1 3.7 2.3c-.8.4-1.2.9-1.2 1.9"/><path d="M12 16.8v.1"/>`,
  cart: `<path d="M3 4h2l2.4 11h10.2L20 7H6"/><circle cx="9" cy="19.5" r="1.3"/><circle cx="16.5" cy="19.5" r="1.3"/>`,
  portal: `<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/>`,
  edit: `<path d="M4 20h4L19 9l-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>`,
};

const openDialogs = [];

// Voile sur le contenu de la fenêtre hôte (barre de titre libre, pour pouvoir
// la déplacer) et boîte centrée dessus. Même niveau que l'hôte : une autre
// fenêtre activée passe devant.
function placeOver(overlay, win, host) {
  const box = host.getBoundingClientRect();
  const top = host.querySelector(".gameWinBar")?.getBoundingClientRect().bottom ?? box.top;
  const clamp = (value, max) => Math.round(Math.max(8, Math.min(max, value)));
  const left = clamp(box.left + (box.width - win.offsetWidth) / 2, innerWidth - win.offsetWidth - 8);
  const y = clamp(top + (box.bottom - top - win.offsetHeight) / 2, innerHeight - win.offsetHeight - 8);
  let level = "";
  for (let node = host; node && node !== document.body; node = node.parentElement) {
    const z = getComputedStyle(node).zIndex;
    if (z !== "auto") level = z;
  }
  const put = (el, prop, value) => { if (el.style[prop] !== value) el.style[prop] = value; };
  put(overlay, "left", `${box.left}px`);
  put(overlay, "top", `${top}px`);
  put(overlay, "width", `${box.width}px`);
  put(overlay, "height", `${Math.max(0, box.bottom - top)}px`);
  put(overlay, "zIndex", level);
  put(win, "left", `${left - box.left}px`);
  put(win, "top", `${y - top}px`);
}

// Affiche un voile déjà construit (.cfmOverlay > .cfmWin) sur une fenêtre du
// jeu et le garde dessus ; onGone() quand elle est réduite ou fermée.
export function followWindow(overlay, hostId, onGone) {
  if (overlay.parentElement !== document.body) document.body.appendChild(overlay);
  overlay.hidden = false;
  const win = overlay.querySelector(".cfmWin");
  const step = () => {
    if (overlay.hidden || !overlay.isConnected) return;
    const host = document.getElementById(hostId);
    if (!isWindowShown(host)) { onGone(); return; }
    placeOver(overlay, win, host);
    overlay._follow = requestAnimationFrame(step);
  };
  cancelAnimationFrame(overlay._follow);
  step();
}

// Icône, coin Réduire et clic sur le voile : ferment la boîte.
export function wireDialogClose(overlay, close, hostId = "") {
  overlay.querySelector(".cfmClose")?.addEventListener("click", close);
  overlay.querySelector(".cfmIcon")?.addEventListener("click", close);
  overlay.addEventListener("pointerdown", (event) => {
    if (event.target === overlay) close();
    else if (hostId) {
      // Replacé tout de suite au-dessus : le clic en cours reste sur la boîte.
      window.GameWindowManager?.focus?.(hostId);
      placeOver(overlay, overlay.querySelector(".cfmWin"), document.getElementById(hostId));
    }
  });
}

if (typeof document !== "undefined") {
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !openDialogs.length) return;
    if (document.querySelector("body > .tdmShipPopup:not([hidden])")) return;
    event.preventDefault();
    event.stopPropagation();
    openDialogs.at(-1).close();
  }, true);
}

// text = message brut, html = contenu déjà sûr, input = { label, value, maxLength }.
// onOk(dialog) : renvoyer false garde la boîte ouverte. onClose : toujours
// appelé une fois, à la fermeture.
export function openDialog({
  hostId = "", title = "", icon = "question", text = "", html = "", input = null,
  okLabel = "Confirmer", okDisabled = false, danger = false, onOk = null, onClose = null,
}) {
  const host = hostId && isWindowShown(hostId) ? hostId : "";
  openDialogs.find((dialog) => dialog.host === host)?.close();
  const overlay = document.createElement("div");
  overlay.className = `cfmOverlay${host ? "" : " full"}`;
  overlay.dataset.noDrag = "1";
  overlay.innerHTML = `<div class="cfmWin" role="dialog" tabindex="-1" aria-label="${escapeHtml(title)}">
    <div class="cfmBar">
      <span class="cfmIcon" title="Fermer"><svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon] || ICONS.question}</svg></span>
      <span class="cfmTitle">${escapeHtml(title)}</span>
      <button class="gameWinMinBtn cfmClose" type="button" title="Réduire" aria-label="Réduire"></button>
    </div>
    <div class="cfmBody">
      <div class="cfmText">${html || escapeHtml(text)}</div>
      ${input ? `<label class="cfmField">${input.label ? `<span>${escapeHtml(input.label)}</span>` : ""}<input class="cfmInput" type="text" autocomplete="off" spellcheck="false"></label>` : ""}
      <div class="cfmError" role="alert" hidden></div>
    </div>
    <div class="cfmFoot"><button class="cfmGo${danger ? " danger" : ""}" type="button">${escapeHtml(okLabel)}</button></div>
  </div>`;
  const ok = overlay.querySelector(".cfmGo");
  const field = overlay.querySelector(".cfmInput");
  const error = overlay.querySelector(".cfmError");
  const previousFocus = document.activeElement;
  const dialog = {
    host, overlay, ok,
    get value() { return field ? field.value.trim() : ""; },
    fail(message) { error.textContent = message; error.hidden = !message; return false; },
    close() {
      const index = openDialogs.indexOf(dialog);
      if (index < 0) return;
      openDialogs.splice(index, 1);
      overlay.remove();
      if (previousFocus?.isConnected && previousFocus !== document.body) previousFocus.focus?.({ preventScroll: true });
      onClose?.();
    },
  };
  const accept = () => {
    if (ok.disabled || !openDialogs.includes(dialog)) return;
    if (onOk?.(dialog) !== false) dialog.close();
  };
  ok.disabled = okDisabled;
  ok.addEventListener("click", accept);
  wireDialogClose(overlay, () => dialog.close(), host);
  openDialogs.push(dialog);
  if (host) followWindow(overlay, host, () => dialog.close());
  else document.body.appendChild(overlay);
  if (field) {
    if (input.maxLength) field.maxLength = input.maxLength;
    field.value = input.value || "";
    field.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter") { event.preventDefault(); accept(); }
    });
    field.focus({ preventScroll: true });
    field.select();
  } else overlay.querySelector(".cfmWin").focus({ preventScroll: true });
  return dialog;
}

// Versions « await » : true/false, ou texte saisi (null si fermée).
export function confirmDialog(options) {
  return new Promise((resolve) => openDialog({ ...options, onOk: () => resolve(true), onClose: () => resolve(false) }));
}
export function promptDialog(options) {
  return new Promise((resolve) => openDialog({ ...options, onOk: (dialog) => resolve(dialog.value), onClose: () => resolve(null) }));
}
