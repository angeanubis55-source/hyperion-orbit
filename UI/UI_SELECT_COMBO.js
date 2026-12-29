"use strict";

// Listes déroulantes au style de la liste des quantités de la boutique (à
// droite de « Montant : »), classes tdmShip*. Chaque <select> du conteneur est habillé : le
// <select> reste caché dans le combo et garde la valeur, les événements
// "change" et tout le code existant. Les <select> ajoutés plus tard (lignes
// recréées) sont habillés automatiquement.
//
// La liste ouverte est UNE seule liste partagée, attachée à <body> en
// position fixe : elle passe au-dessus de tout et n'est jamais coupée par
// une zone qui défile (contenu de fenêtre en overflow).

const valueDescriptor = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value");
const DEFAULT_MAX_HEIGHT = 264;
// Liste des langues : habillée par I18N.js (drapeaux).
const SELECT_QUERY = "select:not([data-combo]):not(#optLang)";
let popup = null;
let active = null; // { combo, select, btn, openedAt }

function escapeText(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function setImportant(el, styles) {
  for (const [prop, value] of Object.entries(styles)) el.style.setProperty(prop, value, "important");
}

function sharedPopup() {
  if (popup) return popup;
  popup = document.createElement("div");
  popup.className = "tdmShipPopup";
  popup.setAttribute("role", "listbox");
  popup.hidden = true;
  setImportant(popup, { position: "fixed", "z-index": "2147483647", right: "auto" });
  popup.addEventListener("click", (event) => {
    const opt = event.target.closest?.(".tdmShipOpt");
    if (!opt || !active || opt.getAttribute("aria-disabled") === "true") return;
    const { select } = active;
    closePopup();
    if (opt.dataset.value === valueDescriptor.get.call(select)) return;
    pickValue(select, opt.dataset.value);
  });
  document.body.appendChild(popup);
  return popup;
}

function pickValue(select, value) {
  select.value = value;
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

function closePopup() {
  if (!active) return;
  active.btn.setAttribute("aria-expanded", "false");
  active = null;
  if (popup) popup.hidden = true;
}

// Sous le bouton, ou au-dessus s'il n'y a pas la place en bas de l'écran.
function placePopup(btn, maxHeight) {
  const rect = btn.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - 8;
  const above = rect.top - 8;
  const height = Math.min(maxHeight, popup.scrollHeight);
  const openUp = below < height && above > below;
  setImportant(popup, {
    left: `${Math.round(rect.left)}px`,
    width: `${Math.round(rect.width)}px`,
    "max-height": `${Math.max(80, Math.min(maxHeight, openUp ? above : below))}px`,
    top: openUp ? "auto" : `${Math.round(rect.bottom + 4)}px`,
    bottom: openUp ? `${Math.round(window.innerHeight - rect.top + 4)}px` : "auto",
  });
}

function openPopup(combo, select, btn) {
  const list = sharedPopup();
  const current = valueDescriptor.get.call(select);
  const optionHtml = (o) => o.hidden ? "" :
    `<div class="tdmShipOpt${o.value === current ? " selected" : ""}" role="option" data-value="${escapeText(o.value)}"`
    + `${o.disabled ? ` aria-disabled="true"` : ""}${o.title ? ` title="${escapeText(o.title)}"` : ""} aria-selected="${o.value === current}">${escapeText(o.textContent)}</div>`;
  list.innerHTML = [...select.children].map((child) => child instanceof HTMLOptGroupElement
    ? `<div class="tdmShipGroup" role="presentation">${escapeText(child.label)}</div>${[...child.children].map(optionHtml).join("")}`
    : optionHtml(child)).join("");
  list.hidden = false;
  placePopup(btn, Number(combo.dataset.maxHeight) || DEFAULT_MAX_HEIGHT);
  active = { combo, select, btn, openedAt: performance.now() };
  btn.setAttribute("aria-expanded", "true");
  // Seule la liste défile jusqu'à l'élément choisi (jamais la fenêtre).
  const selected = list.querySelector(".selected");
  list.scrollTop = selected ? Math.max(0, selected.offsetTop - (list.clientHeight - selected.offsetHeight) / 2) : 0;
}

function enhance(select, maxHeight) {
  select.dataset.combo = "1";
  const combo = document.createElement("div");
  combo.className = "tdmShipCombo";
  if (maxHeight) combo.dataset.maxHeight = String(maxHeight);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "tdmShipBtn";
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  if (select.title) btn.title = select.title;
  const aria = select.getAttribute("aria-label");
  if (aria) btn.setAttribute("aria-label", aria);
  btn.innerHTML = `<span class="tdmShipBtnLabel"></span><span class="tdmShipChevron" aria-hidden="true">▾</span>`;
  select.replaceWith(combo);
  combo.append(select, btn);

  // hidden / disabled / display:none posés sur le <select> par le code :
  // le combo suit (le <select> lui-même est caché par style.css).
  const mirror = () => {
    combo.hidden = select.hidden || select.style.display === "none";
    btn.disabled = select.disabled;
    if (active?.combo === combo && (combo.hidden || btn.disabled)) closePopup();
  };
  new MutationObserver(mirror).observe(select, { attributes: true, attributeFilter: ["hidden", "disabled", "style"] });
  mirror();
  select.focus = (options) => btn.focus(options);
  // Après le clic en cours, sinon il refermerait aussitôt la liste.
  select.showPicker = () => setTimeout(() => {
    if (!btn.isConnected || btn.disabled) return;
    closePopup();
    openPopup(combo, select, btn);
  }, 0);

  const paint = () => {
    const label = btn.querySelector(".tdmShipBtnLabel");
    const text = select.selectedOptions[0]?.textContent || "";
    if (label && label.textContent !== text) label.textContent = text;
  };
  select._comboPaint = paint;
  // Valeur changée par le code (select.value = ...) : le bouton suit.
  Object.defineProperty(select, "value", {
    configurable: true,
    get() { return valueDescriptor.get.call(this); },
    set(v) { valueDescriptor.set.call(this, v); paint(); },
  });
  btn.addEventListener("click", () => {
    if (active?.combo === combo) { closePopup(); return; }
    closePopup();
    openPopup(combo, select, btn);
  });
  // Flèches haut / bas : option précédente / suivante, comme un <select>.
  btn.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    closePopup();
    const options = [...select.options].filter((o) => !o.disabled && !o.hidden);
    const next = options[options.indexOf(select.selectedOptions[0]) + step];
    if (next) pickValue(select, next.value);
  });
  paint();
}

export function enhanceSelects(root, { maxHeight = 0 } = {}) {
  if (!root) return;
  for (const select of root.querySelectorAll(SELECT_QUERY)) enhance(select, maxHeight);
}

// Habille le conteneur et tout <select> ajouté ensuite ; les options
// reconstruites (innerHTML) mettent aussi le bouton à jour.
export function watchSelects(root, options = {}) {
  if (!root || root.dataset.comboWatch) return;
  root.dataset.comboWatch = "1";
  enhanceSelects(root, options);
  new MutationObserver((records) => {
    for (const record of records) {
      const target = record.target;
      if (target instanceof HTMLSelectElement || target instanceof HTMLOptGroupElement) { target.closest("select")?._comboPaint?.(); continue; }
      for (const node of record.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.matches(SELECT_QUERY)) { if (node.isConnected) enhance(node, options.maxHeight || 0); }
        else if (node.firstElementChild) enhanceSelects(node, options);
      }
    }
    // Ligne recréée pendant que sa liste est ouverte : on la referme.
    if (active && !active.combo.isConnected) closePopup();
  }).observe(root, { childList: true, subtree: true });
}

document.addEventListener("click", (event) => {
  if (!active) return;
  if (active.combo.contains(event.target) || popup?.contains(event.target)) return;
  closePopup();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closePopup();
});
// La liste est en position fixe : si la fenêtre défile ou change de taille,
// elle ne suivrait plus son bouton, on la referme.
document.addEventListener("scroll", (event) => {
  if (!active || event.target === popup) return;
  // Défilement dû à l'ouverture elle-même (ligne amenée à l'écran) : on suit.
  if (performance.now() - active.openedAt < 250) placePopup(active.btn, Number(active.combo.dataset.maxHeight) || DEFAULT_MAX_HEIGHT);
  else closePopup();
}, true);
window.addEventListener("resize", () => closePopup());
