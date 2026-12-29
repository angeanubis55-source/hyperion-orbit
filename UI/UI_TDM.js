"use strict";
import { isWindowShown } from "../SRC/CORE/BACKGROUND_REFRESH.js";
import { followWindow, wireDialogClose } from "./UI_DIALOG.js";
import { LOCKABLE_KINDS, isItemLocked, itemLockKey } from "../SRC/DATA/ITEM_LOCKS.js";

// UI/UI_TDM.js — Fenêtre Inventaire : rend le même inventaire que l'Espace
// pilote (mêmes sections, icônes, quantités, tooltips — builders partagés de
// PUBLIC/PROFILE.js), de façon indépendante, avec switch par catégorie +
// recherche + filtre vaisseau (modules possédés) + pagination.

import { getCurrentUserFull, sellInventoryItems, sellUnitPrice, setInventoryLocks, shipModuleGroupKey } from "../SRC/CORE/ACCOUNT.js";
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
// Sélection (vente, cadenas), un ou plusieurs objets : clé stable "kind:id".
const selectedKeys = new Set();
// Snapshot frais des entrées affichées (module objet inclus), par clé.
const entryByKey = new Map();

function slotKey(entry) {
  return `${entry?.kind || ""}:${entry?.id || ""}`;
}

const LOCK_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>`;
// Compte affiché (pour ses cadenas), mis à jour à chaque rendu.
let lockUser = null;

// Identifiant de vente / cadenas : les modules identiques forment un groupe.
function sellId(entry) {
  return entry.kind === "module" ? shipModuleGroupKey(entry.module) : String(entry.id);
}
function lockKey(entry) {
  return LOCKABLE_KINDS.includes(entry.kind) ? itemLockKey(entry.kind, sellId(entry)) : "";
}

// Tout se vend sauf vaisseaux, designs, P.E.T, drones, ressources, tickets
// et Logfiles ; jamais un objet verrouillé.
function isSellableKind(entry) {
  return LOCKABLE_KINDS.includes(entry.kind) && !entry.item?.ticket && !entry.item?.give?.logDisks
    && Math.floor(Number(entry.quantity) || 0) > 0 && sellUnitPrice(entry.kind, entry.id, entry.module) > 0;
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
    + (isItemLocked(lockUser, lockKey(entry)) ? `<span class="inventoryLock">${LOCK_ICON}</span>` : "")
    + `${stacked ? `<span class="inventorySlotQuantity">${escapeHtml(quantity)}</span>` : ""}`
    + `</article>`;
}

const selectedEntries = () => [...selectedKeys].map((key) => entryByKey.get(key)).filter(Boolean);
const sellableEntries = () => selectedEntries().filter((entry) => isSellableKind(entry) && !isItemLocked(lockUser, lockKey(entry)));
const lockableEntries = () => selectedEntries().filter(isSellableKind);

function updateSellBtn() {
  const sellBtn = $("tdmSellBtn"), lockBtn = $("tdmLockBtn");
  const count = sellableEntries().length, lockable = lockableEntries();
  if (sellBtn) {
    sellBtn.disabled = !count;
    sellBtn.textContent = count > 1 ? `Vendre (${count})` : "Vendre";
  }
  if (lockBtn) {
    lockBtn.disabled = !lockable.length || locking;
    lockBtn.textContent = lockable.length && lockable.every((entry) => isItemLocked(lockUser, lockKey(entry))) ? "Déverrouiller" : "Verrouiller";
  }
}

let locking = false;
// Verrouille la sélection ; si elle l'est déjà entièrement, la déverrouille.
async function toggleLocks() {
  const entries = lockableEntries();
  if (!entries.length || locking) return;
  const locked = !entries.every((entry) => isItemLocked(lockUser, lockKey(entry)));
  locking = true;
  updateSellBtn();
  let res = null;
  try { res = await setInventoryLocks(entries.map(lockKey), locked); } catch {}
  locking = false;
  if (res?.ok) selectedKeys.clear();
  else if (!res?.silent) engineNotify(res?.error || "Verrouillage impossible.", 3, "error");
  lastSignature = "";
  void render();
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

// Vente ouverte : une ligne par objet { kind, id, name, color, entry, maxQty, unitGain, qty }.
let sellDialog = null;

function engineNotify(text, dur = 2.5, type = "info") {
  try {
    window.__ORBIT_ENGINE__?.showNotification?.(text, dur, type);
  } catch {}
}

const clampQty = (value, max) => Math.max(1, Math.min(max, Math.floor(Number(value) || 0)));

function refreshSellDialogTotal() {
  if (!sellDialog) return;
  const { lines, multi } = sellDialog;
  const input = $("tdmSellQty");
  if (!multi) lines[0].qty = clampQty(input?.value, lines[0].maxQty);
  const total = lines.reduce((sum, line) => sum + line.unitGain * line.qty, 0);
  const set = (id, text) => { const el = $(id); if (el) el.textContent = text; };
  set("tdmSellTotal", `+${formatInteger(total)} crédits`);
  set("tdmSellAfter", `${formatInteger((Number(getCurrentUserFull()?.credits) || 0) + total)} crédits`);
  if (multi) return;
  const [{ qty, maxQty, unitGain }] = lines;
  set("tdmSellUnit", `${formatInteger(unitGain)} crédits`);
  // Champ vidé pendant la frappe : laissé vide, remis à 1 en le quittant.
  const typing = document.activeElement === input && !(Number(input.value) > 0);
  if (input && !typing && String(qty) !== String(input.value)) input.value = String(qty);
  const preset = $("tdmSellPreset");
  if (preset) {
    const value = qty === maxQty ? "max" : String(qty);
    preset.value = [...preset.options].some((o) => o.value === value) ? value : "";
  }
}

// Vente groupée : liste des objets, quantité modifiable, retrait d'une ligne.
function renderSellLines() {
  const list = $("tdmSellList");
  if (!list || !sellDialog?.multi) return;
  $("tdmSellTitle").textContent = sellDialog.lines.length > 1 ? `Vendre ${sellDialog.lines.length} objets` : "Vendre";
  list.innerHTML = sellDialog.lines.map((line, index) => `<div class="sellLine" data-line="${index}">
      <img src="${escapeHtml(line.icon || "")}" alt="">
      <span class="sellLineName" title="${escapeHtml(line.detail)}"><span style="color:${escapeHtml(line.color || "")}">${escapeHtml(line.name)}</span><small>${line.kind === "module" ? escapeHtml(line.detail) : `En stock : ${formatInteger(line.stock)}`}</small></span>
      <input type="number" min="1" max="${line.maxQty}" value="${line.qty}" inputmode="numeric" aria-label="Quantité"${line.maxQty > 1 ? "" : " disabled"}>
      <span class="sellLineGain">+${formatInteger(line.unitGain * line.qty)}</span>
      <button type="button" title="Retirer de la vente" aria-label="Retirer de la vente">×</button>
    </div>`).join("") + (sellDialog.lines.some((line) => line.maxQty > 1) ? `<button type="button" class="sellMaxAll">Tout au maximum</button>` : "");
  for (const input of list.querySelectorAll("input")) try { wireDigitsOnly(input); } catch {}
}

function onSellListInput(event) {
  const line = sellDialog?.lines[event.target.closest("[data-line]")?.dataset.line];
  if (!line) return;
  line.qty = clampQty(event.target.value, line.maxQty);
  if (event.type === "change" || Number(event.target.value) > line.maxQty) event.target.value = String(line.qty);
  event.target.parentElement.querySelector(".sellLineGain").textContent = `+${formatInteger(line.unitGain * line.qty)}`;
  refreshSellDialogTotal();
}

function onSellListClick(event) {
  if (!sellDialog || !(event.target instanceof Element)) return;
  if (event.target.closest(".sellMaxAll")) for (const line of sellDialog.lines) line.qty = line.maxQty;
  else if (event.target.closest(".sellLine button")) {
    sellDialog.lines.splice(Number(event.target.closest("[data-line]").dataset.line), 1);
    if (!sellDialog.lines.length) { closeSellDialog(); return; }
  } else return;
  sellDialogError("");
  renderSellLines();
  refreshSellDialogTotal();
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
// Limites d'une vente (mêmes que le serveur).
const SELL_MAX_ITEMS = 200;
const SELL_MAX_QUANTITY = 1_000_000;

async function openSellDialog() {
  let entries = sellableEntries();
  const dlg = $("tdmSellDialog");
  if (!entries.length || !dlg) return;
  if (entries.length > SELL_MAX_ITEMS) {
    entries = entries.slice(0, SELL_MAX_ITEMS);
    engineNotify(`${SELL_MAX_ITEMS} objets maximum par vente.`, 3, "info");
  }
  // Un objet monté est retiré automatiquement des équipements à la vente.
  let b = null;
  try { b = await loadBuilders(); } catch {}
  const lines = entries.map((entry) => {
    const stock = Math.floor(Number(entry.quantity) || 0);
    return {
      kind: entry.kind, id: sellId(entry), name: entry.name || entry.id, detail: entry.detail || "",
      color: entry.rarity?.color || "", icon: b?.inventoryItemIcon(entry) || "",
      stock, maxQty: Math.min(stock, SELL_MAX_QUANTITY), unitGain: sellUnitPrice(entry.kind, entry.id, entry.module), qty: 1,
    };
  });
  const multi = lines.length > 1;
  sellDialog = { lines, multi };
  hideTooltip();
  dlg.querySelector(".sellWin").classList.toggle("sellMulti", multi);
  $("tdmSellList").hidden = !multi;
  if (multi) renderSellLines();
  else {
    $("tdmSellTitle").textContent = "Vendre";
    const [entry] = entries, [line] = lines;
    const nameEl = $("tdmSellItem"), statsEl = $("tdmSellStats"), qtyInput = $("tdmSellQty");
    nameEl.textContent = line.name;
    nameEl.style.color = line.color;
    $("tdmSellStock").textContent = `En stock : ${formatInteger(line.stock)}`;
    $("tdmSellIcon").src = line.icon;
    // Module : famille, vaisseau et statistiques (sans répéter le nom).
    statsEl.innerHTML = entry.kind === "module" ? b?.inventoryModuleTooltipHtml(entry) || "" : "";
    statsEl.querySelector(".ttModName")?.remove();
    statsEl.hidden = !statsEl.innerHTML;
    $("tdmSellPreset").innerHTML = `<option value="" hidden>—</option>`
      + SELL_PRESETS.filter((n) => n < line.maxQty).map((n) => `<option value="${n}">${formatInteger(n)}</option>`).join("")
      + `<option value="max">Max</option>`;
    qtyInput.max = String(line.maxQty);
    qtyInput.value = "1";
  }
  sellDialogError("");
  followWindow(dlg, "tdmWindow", closeSellDialog);
  refreshSellDialogTotal();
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
  refreshSellDialogTotal();
  const { lines } = sellDialog;
  let res = null;
  try {
    res = await sellInventoryItems(lines.map(({ kind, id, qty }) => ({ kind, id, quantity: qty })));
  } catch (e) {
    res = { ok: false, error: String(e?.message || e) };
  }
  if (!res?.ok) {
    if (res?.silent) return;
    sellDialogError(res?.error || "Vente impossible.");
    // Vente groupée : rien n'est vendu, la ligne refusée est signalée.
    $("tdmSellList").querySelectorAll(".sellLine").forEach((el, index) => el.classList.toggle("failed", index === res?.failedIndex));
    return;
  }
  const stripped = Number(res.stripped) || 0;
  closeSellDialog();
  selectedKeys.clear();
  updateSellBtn();
  engineNotify(
    `Vente : ${lines.length > 1 ? `${lines.length} objets` : `${formatInteger(lines[0].qty)}× ${lines[0].name}`} · +${formatInteger(Number(res.gain) || 0)} crédits${stripped > 0 ? ` · ${stripped} copie${stripped > 1 ? "s" : ""} retirée${stripped > 1 ? "s" : ""} des équipements` : ""}`,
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
  lockUser = user;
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
    signature = JSON.stringify([activeTab, q, shipFilter, typeFilter, pageIndex, filtered, user.itemLocks]);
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
  // Clic : ajoute ou retire l'objet de la sélection (plusieurs possibles).
  dst.addEventListener("click", (event) => {
    const slot = event.target instanceof Element ? event.target.closest(".inventorySlot") : null;
    const key = slot && dst.contains(slot) ? slot.getAttribute("data-key") : "";
    if (!key) return;
    const selected = !selectedKeys.has(key);
    if (selected) selectedKeys.add(key);
    else selectedKeys.delete(key);
    slot.classList.toggle("selected", selected);
    updateSellBtn();
  });
  dst.addEventListener("pointerleave", hideTooltip);

  $("tdmSellBtn")?.addEventListener("click", () => { void openSellDialog(); });
  $("tdmLockBtn")?.addEventListener("click", () => { void toggleLocks(); });

  // Dialogue de vente : quantité + confirmation (+ forçage si équipé).
  $("tdmSellPreset")?.addEventListener("change", (event) => {
    const input = $("tdmSellQty"), raw = event.target.value;
    if (!sellDialog || !input || !raw) return;
    input.value = raw === "max" ? String(sellDialog.lines[0].maxQty) : raw;
    refreshSellDialogTotal();
  });
  try { wireDigitsOnly($("tdmSellQty")); } catch {}
  $("tdmSellQty")?.addEventListener("input", () => { stripNonDigits($("tdmSellQty")); });
  $("tdmSellQty")?.addEventListener("input", refreshSellDialogTotal);
  $("tdmSellQty")?.addEventListener("blur", refreshSellDialogTotal);
  $("tdmSellQty")?.addEventListener("keydown", (event) => { if (event.key === "Enter") void confirmSellDialog(); });
  for (const type of ["input", "change"]) $("tdmSellList")?.addEventListener(type, onSellListInput);
  $("tdmSellList")?.addEventListener("click", onSellListClick);
  $("tdmSellConfirm")?.addEventListener("click", confirmSellDialog);
  if ($("tdmSellDialog")) wireDialogClose($("tdmSellDialog"), closeSellDialog, "tdmWindow");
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
    if (e?.detail?.id !== "tdmWindow") return;
    // Rouverte : on repart sans sélection.
    selectedKeys.clear();
    lastSignature = "";
    resync();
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
