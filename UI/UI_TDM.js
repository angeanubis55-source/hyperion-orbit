"use strict";
import { isWindowShown } from "../SRC/CORE/BACKGROUND_REFRESH.js";

// UI/UI_TDM.js — Fenêtre Inventaire : rend le même inventaire que l'Espace
// pilote (mêmes sections, icônes, quantités, tooltips — builders partagés de
// PUBLIC/PROFILE.js), de façon indépendante, avec switch par catégorie +
// recherche + filtre vaisseau (modules possédés) + pagination.

import { getCurrentUserFull, sellInventoryItem, sellShipModulesOnline, sellUnitPrice, shipModuleGroupKey } from "../SRC/CORE/ACCOUNT.js";
import { getShipPackById, getShipDesignBaseId } from "../SHIP/SHIP_PACKS.js";
import { inventoryPage } from "./UI_INVENTORY.js";
import { escapeHtml, stripNonDigits, wireDigitsOnly } from "./UI_DOM.js";
import { formatInteger } from "../SRC/CORE/NUMBER_FORMAT.js";

let started = false;
let buildersPromise = null;

const TABS = [
  { id: "all", label: "Tout (sauf modules)", kinds: ["ammo", "equipment", "tech", "ship", "shipDesign", "drone", "droneDesign", "droneFormation", "pet", "resource"] },
  { id: "ammo", label: "Munitions", kinds: ["ammo"] },
  { id: "equipment", label: "Équipements", kinds: ["equipment"] },
  { id: "techs", label: "Technologies", kinds: ["tech"] },
  { id: "modules", label: "Modules", kinds: ["module"] },
  { id: "ships", label: "Vaisseaux", kinds: ["ship", "shipDesign"] },
  { id: "drones", label: "Drones & P.E.T", kinds: ["drone", "droneDesign", "droneFormation", "pet"] },
  { id: "resources", label: "Ressources", kinds: ["resource"] },
];

let activeTab = "all";
let searchQuery = "";
let shipFilter = "";
// Faculté de module : "" (tous), "hp", "shd", "dmg" ou "spc".
let typeFilter = "";
const MODULE_TYPE_IDS = ["hp", "shd", "dmg", "spc"];
const MODULE_TYPE_NAMES = { hp: "HP · PV", shd: "SHD · Bouclier", dmg: "DMG · Dégâts", spc: "SPC · Spécial" };
let pageIndex = 0;
let lastSignature = "";
let lastShipOptionsKey = "";
// Sélection unique pour la vente : clé stable "kind:id".
const selectedKeys = new Set();
// Snapshot frais des entrées affichées (module objet inclus), par clé.
const entryByKey = new Map();

function slotKey(entry) {
  return `${entry?.kind || ""}:${entry?.id || ""}`;
}

function $(id) {
  return document.getElementById(id);
}

// Import dynamique depuis l'URL exacte du <script> PROFILE.js déjà chargé :
// même instance de module (pas de double exécution), même si le ?v= change.
function loadBuilders() {
  if (!buildersPromise) {
    buildersPromise = (async () => {
      let spec = "../PUBLIC/PROFILE.js";
      try {
        const tag = document.querySelector('script[src*="PUBLIC/PROFILE.js"]');
        const src = tag?.getAttribute("src");
        if (src) spec = new URL(src, document.baseURI).href;
      } catch {}
      return import(spec);
    })();
  }
  return buildersPromise;
}

function emptyHtml(text) {
  return `<div class="inventoryEmpty">${escapeHtml(text)}</div>`;
}

function slotHtml(b, entry) {
  const stacked = entry.stacked !== false && !["drone", "pet", "droneDesign", "droneFormation"].includes(entry.kind);
  const quantity = entry.quantityLabel || b.inventoryQuantityLabel(entry.quantity);
  const rarity = b.inventoryEntryRarity(entry);
  entry.rarity = rarity;
  const isMod = entry.kind === "module";
  const richTip = isMod
    ? b.htmlForDataAttr(b.inventoryModuleTooltipHtml(entry))
    : entry.kind === "ammo" && b.inventoryAmmoTooltipHtml
      ? b.htmlForDataAttr(b.inventoryAmmoTooltipHtml(entry))
      : "";
  const tip = b.inventoryTooltipText(entry);
  const key = slotKey(entry);
  const selected = selectedKeys.has(key) ? " selected" : "";
  return `<article class="inventorySlot rarity-${escapeHtml(rarity.id)}${selected}${isMod ? " is-module" : ""}" data-key="${escapeHtml(key)}" data-entry-id="${escapeHtml(String(entry.id ?? ""))}" data-quantity="${escapeHtml(String(entry.quantity ?? ""))}" data-rarity="${escapeHtml(rarity.id)}" data-kind="${escapeHtml(entry.kind)}" data-tooltip="${escapeHtml(tip)}"${richTip ? ` data-tooltip-html="${richTip}"` : ""} tabindex="0" aria-label="${escapeHtml(tip.replace(/\n/g, ". "))}">`
    + (isMod && b.inventoryModuleCardHtml ? b.inventoryModuleCardHtml(entry) : `<img src="${escapeHtml(b.inventoryItemIcon(entry))}" alt="" />`)
    + (entry.upgradeLevel > 1 ? `<span class="upgLvlBadge${entry.upgradeLevel >= 16 ? " isMax" : ""}">LVL.${escapeHtml(String(entry.upgradeLevel))}</span>` : "")
    + `${stacked ? `<span class="inventorySlotQuantity">${escapeHtml(quantity)}</span>` : ""}`
    + `</article>`;
}

function selectedEntry() {
  const key = [...selectedKeys][0];
  return key ? entryByKey.get(key) || null : null;
}

function updateSellBtn() {
  const btn = $("tdmSellBtn");
  if (!btn) return;
  // Resté désactivé tant que la sélection n'est pas vendable (mêmes règles
  // que le dialogue : catégorie, quantité, prix, tickets exclus).
  const entry = selectedEntry();
  let ok = false;
  if (entry) {
    try {
      ok = SELLABLE_KINDS.includes(entry.kind)
        && !entry.item?.ticket
        && !entry.item?.give?.logDisks
        && Math.floor(Number(entry.quantity) || 0) > 0
        && sellUnitPrice(entry.kind, entry.id, entry.module) > 0;
    } catch { ok = false; }
  }
  btn.disabled = !ok;
  btn.textContent = "Vendre";
}

function pruneSelection(filtered) {
  const allKeys = new Set();
  entryByKey.clear();
  for (const section of filtered) {
    for (const entry of section.items || []) {
      const key = slotKey(entry);
      allKeys.add(key);
      entryByKey.set(key, entry);
    }
  }
  for (const key of [...selectedKeys]) {
    if (!allKeys.has(key)) selectedKeys.delete(key);
  }
  updateSellBtn();
}

function sellSelected() {
  openSellDialog();
}

let sellDialog = null; // { id, name, maxQty, unitGain, usage }

function engineNotify(text, dur = 2.5, type = "info") {
  try {
    window.__ORBIT_ENGINE__?.showNotification?.(text, dur, type);
  } catch {}
}

function sellDialogQty() {
  const input = $("tdmSellQty");
  const max = Math.max(1, sellDialog?.maxQty || 1);
  let qty = Math.floor(Number(input?.value) || 0);
  if (!Number.isFinite(qty)) qty = max;
  return Math.max(1, Math.min(max, qty));
}

function refreshSellDialogTotal() {
  if (!sellDialog) return;
  const qty = sellDialogQty();
  const total = sellDialog.unitGain * qty;
  const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
  set("tdmSellUnit", `${formatInteger(sellDialog.unitGain)} crédits`);
  set("tdmSellTotal", `+${formatInteger(total)} crédits`);
  set("tdmSellAfter", `${formatInteger((Number(getCurrentUserFull()?.credits) || 0) + total)} crédits`);
  const input = $("tdmSellQty");
  // Champ vidé pendant la frappe : laissé vide, remis à 1 en le quittant.
  const typing = document.activeElement === input && !(Number(input.value) > 0);
  if (input && !typing && String(qty) !== String(input.value)) input.value = String(qty);
  const preset = $("tdmSellPreset");
  if (preset) {
    const value = qty === sellDialog.maxQty ? "max" : String(qty);
    preset.value = [...preset.options].some((o) => o.value === value) ? value : "";
  }
}

function sellDialogError(text) {
  const el = $("tdmSellError");
  if (!el) return;
  if (!text) {
    el.hidden = true;
    el.textContent = "";
  } else {
    el.hidden = false;
    el.textContent = text;
  }
}

function closeSellDialog() {
  sellDialog = null;
  const dlg = $("tdmSellDialog");
  if (dlg) dlg.hidden = true;
}

const SELL_PRESETS = [1, 10, 100, 1000, 10000];
const SELLABLE_KINDS = ["equipment", "ammo", "module"];

function openSellDialog() {
  const entry = selectedEntry();
  if (!entry) return;
  // Tout se vend sauf vaisseaux, designs, P.E.T, drones et ressources.
  if (!SELLABLE_KINDS.includes(entry.kind)) {
    engineNotify(`${entry.name || "Objet"} : non vendable (vaisseaux, designs, P.E.T, drones et ressources exclus).`, 3, "error");
    return;
  }
  // Logfiles (arbre pilote) : visibles dans l'inventaire, jamais vendables.
  if (entry.item?.give?.logDisks) {
    engineNotify(`${entry.name || "Objet"} : les Logfiles ne peuvent pas être vendus.`, 3, "error");
    return;
  }
  // Tickets (ex : relance module) : utilisables mais jamais vendables.
  if (entry.item?.ticket) {
    engineNotify(`${entry.name || "Objet"} : les tickets ne peuvent pas être vendus.`, 3, "error");
    return;
  }
  const unitGain = sellUnitPrice(entry.kind, entry.id, entry.module);
  if (!(unitGain > 0)) {
    engineNotify(`${entry.name || "Objet"} : sans prix de vente.`, 3, "error");
    return;
  }
  const maxQty = Math.floor(Number(entry.quantity) || 0);
  if (!Number.isFinite(maxQty) || maxQty <= 0) {
    engineNotify(`${entry.name || "Objet"} : quantité invendable.`, 3, "error");
    return;
  }
  // Vente directe : si l'objet est monté quelque part, il en est retiré
  // automatiquement (forçage), sans avertissement ni case à cocher.
  sellDialog = {
    id: entry.id,
    kind: entry.kind,
    name: entry.name || entry.id,
    module: entry.module || null,
    maxQty,
    unitGain,
  };
  hideTooltip();
  const dlg = $("tdmSellDialog");
  if (!dlg) return;
  const nameEl = $("tdmSellItem");
  if (nameEl) {
    nameEl.textContent = sellDialog.name;
    nameEl.style.color = entry.rarity?.color || "";
  }
  const stockEl = $("tdmSellStock");
  if (stockEl) stockEl.textContent = `En stock : ${formatInteger(maxQty)}`;
  const iconEl = $("tdmSellIcon"), statsEl = $("tdmSellStats");
  iconEl?.removeAttribute("src");
  if (statsEl) { statsEl.hidden = true; statsEl.innerHTML = ""; }
  void loadBuilders().then((b) => {
    if (sellDialog?.id !== entry.id) return;
    if (iconEl) iconEl.src = b.inventoryItemIcon(entry);
    // Module : famille, vaisseau et statistiques (sans répéter le nom).
    if (statsEl && entry.kind === "module") {
      statsEl.innerHTML = b.inventoryModuleTooltipHtml(entry);
      statsEl.querySelector(".ttModName")?.remove();
      statsEl.hidden = false;
    }
  }).catch(() => {});
  const presetEl = $("tdmSellPreset");
  if (presetEl) {
    presetEl.innerHTML = `<option value="" hidden>—</option>`
      + SELL_PRESETS.filter((n) => n < maxQty).map((n) => `<option value="${n}">${formatInteger(n)}</option>`).join("")
      + `<option value="max">Max</option>`;
  }
  const qtyInput = $("tdmSellQty");
  if (qtyInput) {
    qtyInput.max = String(maxQty);
    qtyInput.value = "1";
  }
  sellDialogError("");
  // Hors de l'Inventaire (dans <body>) : jamais coupée s'il est petit.
  if (dlg.parentElement !== document.body) document.body.appendChild(dlg);
  dlg.hidden = false;
  followInventory();
  refreshSellDialogTotal();
}

// Le voile ne couvre que le contenu de l'Inventaire (barre de titre libre :
// on peut le déplacer), le reste du jeu reste utilisable. La fenêtre Vendre
// est centrée dessus, peut en dépasser, et le suit tant qu'elle est ouverte.
function placeSellDialog() {
  const dlg = $("tdmSellDialog"), card = $("tdmWindow");
  const win = dlg?.querySelector(".sellWin");
  if (!win || !card) return;
  const inv = card.getBoundingClientRect();
  const top = card.querySelector(".gameWinBar")?.getBoundingClientRect().bottom ?? inv.top;
  const clamp = (v, max) => Math.round(Math.max(8, Math.min(max, v)));
  const left = clamp(inv.left + (inv.width - win.offsetWidth) / 2, innerWidth - win.offsetWidth - 8);
  const y = clamp(top + (inv.bottom - top - win.offsetHeight) / 2, innerHeight - win.offsetHeight - 8);
  const put = (el, prop, value) => { if (el.style[prop] !== value) el.style[prop] = value; };
  put(dlg, "left", `${inv.left}px`);
  put(dlg, "top", `${top}px`);
  put(dlg, "width", `${inv.width}px`);
  put(dlg, "height", `${Math.max(0, inv.bottom - top)}px`);
  // Même niveau que l'Inventaire : une autre fenêtre activée passe devant.
  put(dlg, "zIndex", getComputedStyle(card).zIndex);
  put(win, "left", `${left - inv.left}px`);
  put(win, "top", `${y - top}px`);
}

function followInventory() {
  if (!sellDialog) return;
  if (!isWindowShown("tdmWindow")) { closeSellDialog(); return; }
  placeSellDialog();
  requestAnimationFrame(followInventory);
}

let selling = false;
async function confirmSellDialog() {
  if (!sellDialog || selling) return;
  selling = true;
  const btn = $("tdmSellConfirm");
  if (btn) btn.disabled = true;
  try { await runSellDialog(); } finally {
    selling = false;
    if (btn) btn.disabled = false;
  }
}

async function runSellDialog() {
  const { id, kind, name, module } = sellDialog;
  const qty = sellDialogQty();
  let res = null;
  try {
    if (kind === "module") res = await sellShipModulesOnline(shipModuleGroupKey(module), qty, { force: true });
    else res = await sellInventoryItem(id, qty, { force: true });
  } catch (e) {
    res = { ok: false, error: String(e?.message || e) };
  }
  if (!res?.ok) {
    if (res?.silent) return;
    sellDialogError(res?.error || "Vente impossible.");
    return;
  }
  const stripped = Number(res.stripped) || 0;
  closeSellDialog();
  selectedKeys.clear();
  updateSellBtn();
  engineNotify(
    `Vente : ${formatInteger(qty)}× ${name} · +${formatInteger(Number(res.gain) || 0)} crédits${stripped > 0 ? ` · ${stripped} copie${stripped > 1 ? "s" : ""} retirée${stripped > 1 ? "s" : ""} des équipements` : ""}`,
    3.5,
    "info"
  );
  const eng = window.__ORBIT_ENGINE__ || {};
  // Resynchronise le joueur (crédits HUD) avant tout, sinon le tick
  // moteur réécraserait les gains avec l'ancien solde en mémoire.
  try {
    eng.syncPlayerFromAccount?.();
  } catch {}
  // Vente de munitions : recopie aussi le stock vers la session live.
  if (res.ammoSold) {
    try {
      eng.applyAccountAmmoToPlayer?.();
    } catch {}
  }
  try {
    window.dispatchEvent(new CustomEvent("orbit:profile-progress"));
  } catch {}
  try {
    void render();
  } catch {}
}

// Vaisseaux pour lesquels on possède des modules (triés par nom) + comptage.
// Un vaisseau sans module n'apparaît jamais dans la liste.
function moduleShipOptions(user) {
  const counts = new Map();
  for (const m of user?.inventory?.shipModules || []) {
    const id = String(m?.shipId || "");
    if (!id) continue;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([id, count]) => {
      let name = "";
      try { name = getShipPackById(id)?.name || ""; } catch {}
      return { id, name: name || id, count };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

// Nombre max de lignes visibles du menu déroulant (le reste via scrollbar).
const SHIP_FILTER_MAX_ROWS = 10;
let lastShipOptions = [];
let lastShipFilterShown = null;

// Libellé du bouton : "Tous les vaisseaux" ou "Nom (n)".
function shipFilterLabel(options) {
  if (!shipFilter) return "Tous les vaisseaux";
  const found = (options || lastShipOptions).find((o) => o.id === shipFilter);
  return found ? `${found.name} (${found.count})` : "Tous les vaisseaux";
}

// Reconstruit le menu déroulant vaisseaux (sans toucher au DOM si rien
// n'a changé). La sélection est conservée si elle existe encore, sinon
// retour à "Tous".
function refreshShipFilter(user) {
  const btn = $("tdmShipBtn");
  const popup = $("tdmShipPopup");
  const label = $("tdmShipBtnLabel");
  if (!btn || !popup) return;
  const options = moduleShipOptions(user);
  lastShipOptions = options;
  if (shipFilter && !options.some((o) => o.id === shipFilter)) shipFilter = "";
  const key = options.map((o) => `${o.id}:${o.count}`).join("|");
  if (key !== lastShipOptionsKey) {
    lastShipOptionsKey = key;
    popup.innerHTML = `<div class="tdmShipOpt" data-ship="" role="option" aria-selected="${!shipFilter}">Tous les vaisseaux</div>`
      + options.map((o) => `<div class="tdmShipOpt" data-ship="${escapeHtml(o.id)}" role="option" aria-selected="${o.id === shipFilter}">${escapeHtml(o.name)} (${o.count})</div>`).join("");
    lastShipFilterShown = shipFilter;
  } else if (lastShipFilterShown !== shipFilter) {
    lastShipFilterShown = shipFilter;
    for (const el of popup.querySelectorAll(".tdmShipOpt")) {
      const active = String(el.getAttribute("data-ship") || "") === shipFilter;
      el.classList.toggle("selected", active);
      el.setAttribute("aria-selected", String(active));
    }
  }
  if (label) {
    const text = shipFilterLabel(options);
    if (label.textContent !== text) label.textContent = text;
  }
}

// Ouverture / fermeture du menu (aria-expanded synchronisé).
function setShipPopupOpen(open) {
  const btn = $("tdmShipBtn");
  const popup = $("tdmShipPopup");
  if (!btn || !popup) return;
  popup.hidden = !open;
  btn.setAttribute("aria-expanded", String(!!open));
}

function isShipPopupOpen() {
  const popup = $("tdmShipPopup");
  return !!popup && !popup.hidden;
}

// Un filtre faculté actif ne garde que les modules de ce type
// (tout le reste est masqué, quel que soit l'onglet).
function entryMatchesType(entry) {
  if (!typeFilter) return true;
  if (!entry || typeof entry !== "object") return false;
  return entry.kind === "module" && String(entry.module?.type || "") === typeFilter;
}

// Un filtre vaisseau actif ne garde que le vaisseau lui-même, ses designs
// et ses modules (tout le reste est masqué, quel que soit l'onglet).
function entryMatchesShip(entry) {
  if (!shipFilter) return true;
  if (!entry || typeof entry !== "object") return false;
  if (entry.kind === "module") return String(entry.module?.shipId || "") === shipFilter;
  if (entry.kind === "ship") return String(entry.id || "") === shipFilter;
  if (entry.kind === "shipDesign") {
    const id = String(entry.id || "");
    if (id === shipFilter) return true;
    try { return String(getShipDesignBaseId(id) || "") === shipFilter; } catch { return false; }
  }
  return false;
}

// Fenetre fermee : aucun rebuild (avec des milliers de modules, chaque
// sauvegarde reconstruisait tout l inventaire en arriere-plan). L ouverture
// declenche orbit:window-restoring -> rendu complet a ce moment-la.
async function render() {
  if (!isWindowShown("tdmWindow")) return;
  const dst = $("tdmInventorySections");
  if (!dst) return;

  let user = null;
  try {
    user = getCurrentUserFull();
  } catch {}
  if (!user) {
    hideTooltip();
    dst.innerHTML = emptyHtml("Connecte-toi pour voir ton inventaire.");
    return;
  }

  let b = null;
  try {
    b = await loadBuilders();
  } catch {}
  if (!isWindowShown("tdmWindow")) return;
  if (!b?.buildInventorySections) {
    hideTooltip();
    dst.innerHTML = emptyHtml("Inventaire indisponible pour le moment.");
    return;
  }

  let sections = [];
  try {
    sections = b.buildInventorySections(user) || [];
  } catch {
    sections = [];
  }

  const tab = TABS.find((t) => t.id === activeTab) || TABS[0];
  const q = searchQuery.trim().toLocaleLowerCase("fr");
  refreshShipFilter(user);
  const filtered = sections.map((section) => ({
    ...section,
    items: (section.items || []).filter((entry) => {
      if (tab.kinds && !tab.kinds.includes(entry.kind)) return false;
      if (q && !`${entry.name} ${entry.detail} ${entry.id} ${entry.searchText || ""}`.toLocaleLowerCase("fr").includes(q)) return false;
      if (!entryMatchesShip(entry)) return false;
      if (!entryMatchesType(entry)) return false;
      return true;
    }),
  }));

  // Liste infinie : tout d'un coup, sans pagination (scroll vertical).
  const result = inventoryPage(filtered, 0, Number.MAX_SAFE_INTEGER);
  pageIndex = 0;
  try {
    dst.dataset.totalSlots = String(result.total);
  } catch {}
  pruneSelection(filtered);
  // Même optimisation que l'Espace pilote : données inchangées = pas de rebuild DOM.
  let signature = "";
  try {
    signature = JSON.stringify([activeTab, q, shipFilter, typeFilter, pageIndex, filtered]);
  } catch {}
  if (signature && signature === lastSignature) return;
  lastSignature = signature;
  hideTooltip();
  dst.innerHTML = result.slots.length
    ? result.slots.map((entry) => slotHtml(b, entry)).join("")
    : emptyHtml(q || shipFilter || typeFilter || activeTab !== "all" ? "Aucun résultat." : "Aucun élément possédé.");
}

function hideTooltip() {
  $("tdmInventoryTooltip")?.classList.remove("visible");
}

function showTooltipFor(el, event) {
  const tip = $("tdmInventoryTooltip");
  if (!tip || !el) return;
  const rich = el.getAttribute("data-tooltip-html");
  const plain = el.getAttribute("data-tooltip") || el.getAttribute("aria-label") || "";
  if (!rich && !plain) {
    hideTooltip();
    return;
  }
  const x = Number(event?.clientX);
  const y = Number(event?.clientY);
  // Le HTML riche est déjà échappé en amont (PROFILE.js), on le réinjecte tel quel.
  if (rich) {
    try {
      const wrapper = document.createElement("div");
      wrapper.innerHTML = rich.replace(/&quot;/g, '"');
      tip.innerHTML = wrapper.innerHTML || "";
    } catch {
      tip.textContent = plain;
    }
    tip.classList.add("visible");
    positionTooltip(tip, x, y);
    return;
  }
  const lines = String(plain).split("\n").filter(Boolean);
  tip.textContent = "";
  lines.forEach((line, i) => {
    const div = document.createElement("div");
    div.className = i === 0 ? "ttModName" : "ttModLine";
    div.textContent = line;
    tip.appendChild(div);
  });
  tip.classList.add("visible");
  positionTooltip(tip, x, y);
}

function positionTooltip(tip, x, y) {
  try {
    // Suit la souris comme dans l'Espace pilote, en restant dans l'écran.
    const margin = 14;
    const r = tip.getBoundingClientRect();
    const cx = Number.isFinite(x) ? x : window.innerWidth / 2;
    const cy = Number.isFinite(y) ? y : window.innerHeight / 2;
    const left = Math.max(margin, Math.min(window.innerWidth - r.width - margin, cx + margin));
    const top = Math.max(margin, Math.min(window.innerHeight - r.height - margin, cy + margin));
    tip.style.left = `${Math.round(left)}px`;
    tip.style.top = `${Math.round(top)}px`;
  } catch {}
}

export function initTdmUI() {
  if (started) return;
  started = true;

  const dst = $("tdmInventorySections");
  const search = $("tdmInventorySearch");
  const tabs = document.querySelectorAll("[data-tdm-tab]");
  if (!dst) return;

  tabs.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tdmTab === activeTab);
    btn.addEventListener("click", () => {
      activeTab = btn.dataset.tdmTab || "all";
      tabs.forEach((other) => other.classList.toggle("active", other === btn));
      pageIndex = 0;
      void render();
    });
  });

  search?.addEventListener("input", () => {
    searchQuery = search.value || "";
    pageIndex = 0;
    void render();
  });

  // Menu déroulant vaisseaux : ouvrir / fermer + sélection.
  $("tdmShipBtn")?.addEventListener("click", () => {
    setShipPopupOpen(!isShipPopupOpen());
  });
  $("tdmShipPopup")?.addEventListener("click", (event) => {
    const opt = event.target instanceof Element ? event.target.closest(".tdmShipOpt") : null;
    if (!opt) return;
    shipFilter = String(opt.getAttribute("data-ship") || "");
    pageIndex = 0;
    setShipPopupOpen(false);
    void render();
  });
  // Clic ailleurs / Échap : referme le menu.
  document.addEventListener("click", (event) => {
    if (!isShipPopupOpen()) return;
    const combo = document.getElementById("tdmShipCombo");
    if (combo && event.target instanceof Element && combo.contains(event.target)) return;
    setShipPopupOpen(false);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && isShipPopupOpen()) setShipPopupOpen(false);
  });

  // Faculté de module (HP / SHD / DMG / SPC) : natif, 5 options fixes.
  $("tdmTypeFilter")?.addEventListener("change", (event) => {
    const v = String(event?.target?.value || "").toLowerCase();
    typeFilter = MODULE_TYPE_IDS.includes(v) ? v : "";
    pageIndex = 0;
    void render();
  });

  // Infobulle au survol (comme l'espace pilote).
  dst.addEventListener("pointermove", (event) => {
    const slot = event.target instanceof Element ? event.target.closest(".inventorySlot") : null;
    if (!slot) {
      hideTooltip();
      return;
    }
    showTooltipFor(slot, event);
  });
  // Clic = sélection unique (comme l'équipement des hangars).
  dst.addEventListener("click", (event) => {
    const slot = event.target instanceof Element ? event.target.closest(".inventorySlot") : null;
    if (!slot || !dst.contains(slot)) return;
    const key = slot.getAttribute("data-key") || "";
    if (!key) return;
    if (selectedKeys.has(key)) {
      selectedKeys.delete(key);
      slot.classList.remove("selected");
    } else {
      for (const old of dst.querySelectorAll(".inventorySlot.selected")) old.classList.remove("selected");
      selectedKeys.clear();
      selectedKeys.add(key);
      slot.classList.add("selected");
    }
    updateSellBtn();
  });
  dst.addEventListener("pointerleave", hideTooltip);

  $("tdmSellBtn")?.addEventListener("click", sellSelected);

  // Dialogue de vente : quantité + confirmation (+ forçage si équipé).
  $("tdmSellPreset")?.addEventListener("change", (event) => {
    const input = $("tdmSellQty"), raw = event.target.value;
    if (!sellDialog || !input || !raw) return;
    input.value = raw === "max" ? String(sellDialog.maxQty) : raw;
    refreshSellDialogTotal();
  });
  try { wireDigitsOnly($("tdmSellQty")); } catch {}
  $("tdmSellQty")?.addEventListener("input", () => { stripNonDigits($("tdmSellQty")); });
  $("tdmSellQty")?.addEventListener("input", refreshSellDialogTotal);
  $("tdmSellQty")?.addEventListener("blur", refreshSellDialogTotal);
  $("tdmSellQty")?.addEventListener("keydown", (event) => { if (event.key === "Enter") void confirmSellDialog(); });
  $("tdmSellCancel")?.addEventListener("click", closeSellDialog);
  $("tdmSellBarIcon")?.addEventListener("click", closeSellDialog);
  $("tdmSellConfirm")?.addEventListener("click", confirmSellDialog);
  $("tdmSellDialog")?.addEventListener("pointerdown", (event) => {
    if (event.target && event.target.id === "tdmSellDialog") closeSellDialog();
    else window.GameWindowManager?.focus?.("tdmWindow");
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && sellDialog) closeSellDialog();
  });

  const resync = event => {
    // Les disques de log appartiennent à l'arbre : aucune case de cet
    // inventaire ne change, même lorsque la fenêtre est ouverte.
    if (event?.detail?.source === "pilot-disks") return;
    try {
      void render();
    } catch {}
  };
  // Une sauvegarde émet profile-progress ET user-updated : un seul rendu
  // par frame (et aucun tant que la fenêtre est fermée).
  let progressFrame = 0;
  const resyncSoon = event => {
    if (event?.detail?.source === "pilot-disks" || progressFrame || !isWindowShown("tdmWindow")) return;
    progressFrame = requestAnimationFrame(() => { progressFrame = 0; resync(); });
  };
  window.addEventListener("orbit:profile-progress", resyncSoon);
  window.addEventListener("orbit:user-updated", resyncSoon);
  window.addEventListener("orbit:window-restoring", (e) => {
    if (e?.detail?.id === "tdmWindow") resync();
  });
  document.querySelector('[data-window-id="tdmWindow"]')?.addEventListener("click", () => {
    setTimeout(resync, 60);
  });

  // Le compte peut charger en différé : premier rendu + rattrapages.
  resync();
  setTimeout(resync, 800);
  setTimeout(resync, 2500);
}

export function refreshTdmWindow() {
  if (!started) return;
  try {
    void render();
  } catch {}
}
