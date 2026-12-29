import { inventoryPage } from "../UI/UI_INVENTORY.js";
// PUBLIC/PROFILE.js
"use strict";

import {
  getCurrentUserFull,
  logout,
  buyShopItem,
  sellItem,
  setActiveHangar,
  setHangarDesign,
  saveHangarLoadout,
  stripHangarLoadouts,
  setActiveHangarConfig,
  buyModuleRoll,
  addShipModule,
  replaceShipModule,
  buyAndAddShipModuleOnline,
  buyAndReplaceShipModuleOnline,
  sellShipModulesOnline,
  moduleSellUnitPrice,
  moduleDailyRollInfo,
  moduleRerollInvested,
  shipModuleGroupKey,
  getFitPresets,
  saveFitPreset,
  deleteFitPreset,
  changeCurrentUserFaction,
  setCurrentUserDroneFormation,
  getDroneFit,
  getPetFit,
  saveCurrentUserDroneCosmetic,
} from "../SRC/CORE/ACCOUNT.js";

import { measureGameTask } from "../SRC/CORE/PERFORMANCE_TIMINGS.js";
import { apiAccountIdentity, apiAccountStatus, apiPseudoFree, flushNetUser, netActive, netList, noteServerModuleQuota } from "../SRC/CORE/ACCOUNT_NET.js";

import { CATALOG, findCatalogItem } from "../SRC/CORE/CATALOG.js";
import { UPGRADE_MAX_LEVEL, isUpgradableItem, itemUpgradeLevel, upgradeBonusPct, upgradedStatLines } from "../SRC/DATA/UPGRADES.js";
import { extrasCapacity, fitSlotsWithExtras, getShipExtraDef, shipExtraDuplicateError, PARTICLE_SLOTS } from "../SRC/DATA/SHIP_EXTRAS.js";
import { EXTRA_TYPES, extraStock } from "../SRC/DATA/EXTRAS.js";
import { BOOTY_KEY_TYPES, bootyKeyStock } from "../SRC/DATA/BOOTY.js";
import { TECH_TYPES } from "../SRC/DATA/TECHS.js";
import { getPetDesign } from "../PET/PET_DESIGNS.js";
import { SHIP_PACKS, MODULE_V2_FAMILY, getShipModuleFamilyId, getShipFamilyId, getShipFamilyIds, getShipFamilyMembers, getShipFamilyName, getShipDesignBaseId, getShipDesignIds, getShipPackById } from "../SHIP/SHIP_PACKS.js";
import { getShipBonusInfo } from "../SHIP/SHIP_BONUSES.js";
import { getAbilitiesForShip, getAbilityInfo, policeAbilityIds, abilityShipKeyFor, formatAbilityTiming } from "../SHIP/SHIP_ABILITIES.js";
import { SHIP_ITEM_DIR, SHIP_ITEM_FULL_IDS, SHIP_ITEM_TRAIT_IDS, SHIP_TRAIT_DIR } from "../SHIP/SHIP_ITEMS.js";
import { escapeHtml, stripNonDigits, wireDigitsOnly } from "../UI/UI_DOM.js";
import { getLang, t as i18nText } from "../SRC/I18N/I18N.js";
import { PILOT_RANKS, calculateRankPoints, getNpcExperienceReward, getNpcHonorReward, getQuestExperienceReward, getQuestHonorReward, getRankInfo } from "../SRC/CORE/PROGRESSION.js";
import { formatInteger } from "../SRC/CORE/NUMBER_FORMAT.js";
import { FACTIONS, getFaction } from "../SRC/CORE/FACTIONS.js";
import { NPC_TYPES } from "../NPC/NPC_TYPES.js";
import { QUEST_DEFINITIONS } from "../QUEST/QUEST_TYPES.js";
import { AMMO, ammoDescription } from "../COMBAT/AMMO_TYPES.js";
import { getRocketType, rocketDescription } from "../COMBAT/ROCKET_TYPES.js";
import { getResourceName, getResourceIcon } from "../SRC/DATA/RESOURCES.js";
import { getItemRarity, ITEM_RARITIES } from "../SRC/DATA/ITEM_RARITIES.js";
import { DRONE_FORMATIONS, DRONE_LEVEL_XP, DRONE_MAX_LEVEL, DRONE_TYPES, getDroneSpritePath, getDroneShopStillPath, getIrisPrice } from "../DRONE/DRONE_TYPES.js";
import { getDroneDesign, getDroneDesignBonuses, droneDesignBonusLabel, getDroneCosmeticForHangar } from "../DRONE/DRONE_DESIGNS.js";
import { getDroneCosmetic } from "../DRONE/DRONE_COSMETICS.js";
import { emptyPetFit, getPetHullPrice, getPetLevel, getPetLevelBonus, getPetLevelXp, getPetNextLevelXp, getPetSlots, getPetSpritePath, PET_FUEL_MAX, PET_HULL_MAX_BUYS } from "../PET/PET_TYPES.js";
import { MODULE_ALL_STATS, MODULE_DAILY_ROLL_LIMIT, MODULE_DMG_STATS, MODULE_PCT_BAN, MODULE_RARITY_BY_STAT_COUNT, MODULE_ROLL_COST, MODULE_SELL_PRICES, MODULE_SPC_STATS, MODULE_STAT_COUNT_WEIGHTS, MODULE_STAT_COUNT_WEIGHTS_BY_TIER, MODULE_STAT_MAX_ANY, MODULE_STAT_MAX_BY_COLOR, MODULE_STAT_MAX_OFF_COLOR, MODULE_TIER_MALUS, MODULE_TIER_WEIGHTS, MODULE_TYPE_WEIGHTS, getModuleRarity, getModuleStatCountWeights, getStatMaxPct } from "../SRC/DATA/MODULE_DROPS.js";
import { generateShipModule } from "../SRC/DATA/MODULE_GEN.js";
import { ADVISOR_FOCUSES, ADVISOR_MODES, ADVISOR_MODULE_SLOTS, adviseModules } from "../SRC/DATA/MODULE_ADVISOR.js";
import { appendToFitSlots, compactDroneEquipment, compactFitArray, compactFitDraft, compactPetFit, moveEquipmentSlots } from "../SRC/CORE/FIT_LAYOUT.js";
import { pruneUnavailableLoadout } from "../SRC/CORE/FIT_INVENTORY.js";
import { rarityForCatalogItem } from "../SRC/DATA/CRAFTING.js";
import { getBooster, formatBoosterDuration, formatBoosterCountdown } from "../SRC/DATA/BOOSTERS.js";
import { SHIP_PREVIEW_SCALES } from "../SRC/DATA/SHIP_PREVIEW_SCALES.js";

// ✅ détecte si index.html (le jeu) est ouvert
function isGameOpen() {
  try {
    const t = Number(localStorage.getItem("orbit_game_open") || 0);
    if (!Number.isFinite(t) || t <= 0) return false;

    // si le flag est récent, on considère le jeu ouvert
    return (Date.now() - t) < 2000; // 2 minutes
  } catch {
    return false;
  }
}

// ✅ affichage message (utilise ton système existant si tu en as un)
function showHangarMsg(text) {
  // si tu as déjà une fonction showToast / showNotif -> remplace par la tienne
  showToast(text);
}


const $ = (id) => document.getElementById(id);

// UI refs
const msgEl = $("msg");
const npcKillList = $("npcKillList");
const pvpKillList = $("pvpKillList");
const pvpRewardTotals = $("pvpRewardTotals");
const npcRewardTotals = $("npcRewardTotals");
const npcRankExp = $("npcRankExp");
const npcRankExpCalc = $("npcRankExpCalc");
const npcRankHonor = $("npcRankHonor");
const npcRankHonorCalc = $("npcRankHonorCalc");
const npcRankImage = $("npcRankImage");
const npcPreviousRankImage = $("npcPreviousRankImage");
const npcPreviousRankName = $("npcPreviousRankName");
const npcPreviousRankPoints = $("npcPreviousRankPoints");
const npcRankPoints = $("npcRankPoints");
const npcRankName = $("npcRankName");
const npcNextRankImage = $("npcNextRankImage");
const npcNextRankPoints = $("npcNextRankPoints");
const npcNextRankName = $("npcNextRankName");
const missionRewardSummary = $("missionRewardSummary");
const accountPseudo = $("accountPseudo");
const accountPseudoStatus = $("accountPseudoStatus");
const pseudoCurrentPassword = $("pseudoCurrentPassword");
const btnSavePseudo = $("btnSavePseudo");
const accountPetPseudo = $("accountPetPseudo");
const accountPetPseudoStatus = $("accountPetPseudoStatus");
const btnSavePetPseudo = $("btnSavePetPseudo");
const accountPseudoCooldown = $("accountPseudoCooldown");
const accountPetPseudoCooldown = $("accountPetPseudoCooldown");
const accountEmailOld = $("accountEmailOld");
const accountEmailOldField = $("accountEmailOldField");
const accountEmail = $("accountEmail");
const accountEmailStatus = $("accountEmailStatus");
const accountEmailPending = $("accountEmailPending");
const emailCurrentPassword = $("emailCurrentPassword");
const btnSaveEmail = $("btnSaveEmail");
const btnChangePassword = $("btnChangePassword");
const accountFaction = $("accountFaction");
const accountFactionStatus = $("accountFactionStatus");
const btnChangeFaction = $("btnChangeFaction");
const shopCredits = $("shopWindowCredits") || $("shopCredits");
const hangarGrid = $("hangarGrid");
const inventorySearch = $("inventorySearch");
const inventorySections = $("inventorySections");
const inventoryTooltip = $("inventoryTooltip");
const shopList = $("shopWindowList") || $("shopList");
const shopPreview = $("shopWindowPreview") || $("shopPreview");

// Hôte d'affichage de la roulette modules : boutique (défaut, page standalone
// + compatible) ou fenêtre Modules dédiée (jeu : onglet boutique retiré).
function moduleHostEls() {
  return {
    list: document.getElementById("moduleWindowList"),
    preview: document.getElementById("moduleWindowPreview"),
    credits: document.getElementById("moduleWindowCredits"),
  };
}
function moduleWindowVisible() {
  const el = document.getElementById("moduleWindow");
  return !!el && el.style.display !== "none" && !el.hidden
    && !el.classList.contains("gameWinMinimized");
}
function extrasHost() {
  const m = moduleHostEls();
  if (m.list && m.preview && moduleWindowVisible()) {
    return { list: m.list, preview: m.preview, credits: m.credits, visible: moduleWindowVisible, name: "modules" };
  }
  return { list: shopList, preview: shopPreview, credits: shopCredits, visible: shopIsVisible, name: "shop" };
}
function renderModuleWindow() {
  if (!moduleWindowVisible()) { try { console.warn("[modules] fenetre non visible"); } catch {} return; }
  try {
    const fresh = getCurrentUserFull();
    if (fresh) user = fresh;
  } catch (e) { try { console.warn("[modules] getCurrentUserFull: " + (e && e.message)); } catch {} }
  if (!user) { try { console.warn("[modules] pas de user"); } catch {} return; }
  const m = moduleHostEls();
  if (!m.list || !m.preview) return;
  if (m.credits) m.credits.textContent = formatNumber(user?.credits || 0);
  renderExtrasRoulette(user, { list: m.list, preview: m.preview, credits: m.credits, visible: moduleWindowVisible, name: "modules" });
}
const btnStart = $("btnStart");
const btnLogout = $("btnLogout");
const btnSessionMenu = $("btnSessionMenu");
const sessionMenu = $("sessionMenu");
const btnRestartGame = $("btnRestartGame");
const btnFullscreen = $("btnFullscreen");

// state
let user = null;
let storedTab = localStorage.getItem("orbit_profile_tab") || "stats";
if (storedTab === "patchnotes") storedTab = "stats";
if (storedTab === "inventory") storedTab = "stats"; // onglet déplacé dans la fenêtre Inventaire
if (storedTab === "account") storedTab = "stats"; // onglet déplacé dans Paramètres
if (storedTab === "npcs") storedTab = "stats"; // onglet déplacé dans Classement
if (storedTab === "shop" && document.getElementById("shopWindowPanel")) storedTab = "stats";
if (storedTab === "hangars" && document.getElementById("hangarWindowPanel")) storedTab = "stats";
let tab = storedTab;
let shopTab = localStorage.getItem("orbit_shop_tab") || "ammo";
if (shopTab === "launchers") shopTab = "rockets"; // onglet fusionné
if (shopTab === "petGears" || shopTab === "petProtocols" || shopTab === "petGearProto") shopTab = "petEquipment"; // GEARS + PROTOCOLES fusionnés
if (shopTab === "speedGen" || shopTab === "shieldGen") shopTab = "generators"; // générateurs fusionnés
if (shopTab === "extras" && document.getElementById("shopWindowPanel")) shopTab = "ammo"; // onglet Modules déplacé dans la fenêtre Modules dédiée (jeu)
// Recherche de l'onglet DESIGNS (conservée entre les re-renders).
let designSearchQuery = "";
// Recherche de l'onglet VAISSEAUX (conservée entre les re-renders).
let shipSearchQuery = "";
// Filtres de l'historique des modules (conservés entre les re-renders) :
// recherche texte + famille de vaisseau ("", toutes) + faculté ("", tous).
// Même principe que l'inventaire (recherche + dropdown vaisseaux + filtre type).
let moduleHistoryShipQuery = "";
let moduleHistoryShipFilter = "";
let moduleHistoryTypeFilter = "";
// Clic extérieur / Échap refermant le dropdown vaisseaux de l'historique
// (branché une seule fois, le panneau se re-rend souvent).
let moduleHistoryPopupWired = false;
let selectedShopItemId = null;
let selectedHangarId = null;
let shopRenderToken = 0;
let rouletteRailCells = [];
// Dropdown quantités boutique (custom, refermée au clic ailleurs / Échap) :
// écouteurs document branchés une seule fois (renderShopPreview re-rend souvent).
let shopQtyDocWired = false;
let moduleReroll = null;
// Clic relance depuis l'historique : délégué au document (branché une seule
// fois) car le panneau se re-rend souvent et un écouteur direct meurt avec
// son nœud ("clic sans effet"). Le slot est réassigné à chaque rendu pour
// garder des closures fraîches ; le coût est recalculé sur le module live.
let moduleHistoryRerollHandler = null;
let moduleHistoryRerollWired = false;
// Rafraîchit les compteurs de la fenêtre Modules (tickets, quota, crédits)
// quand le compte bouge ailleurs (craft, boutique, events...). Slot réassigné
// à chaque rendu, écouteurs branchés une seule fois (comme les relances).
let moduleCostsRefreshHandler = null;
let moduleCostsRefreshWired = false;
// Clic revente depuis l'historique : même délégation (vente classique +
// confirmation, comme le bouton Revendre sous la card).
let moduleHistorySellHandler = null;
// Tirage auto (roulette) : enchaîne les tirages de base tant que la case
// est cochée et que les crédits suivent. Persisté entre les re-renders.
let moduleAutoRoll = false;

// Coût de la prochaine relance d'un module : 5M de base, x5 par relance
// déjà effectuée. Le compteur est stocké sur le module (persisté en
// sauvegarde), donc il survit au re-render, au changement d'onglet et au reload.
function nextModuleRerollCost(rerollsDone) {
  return MODULE_ROLL_COST * Math.pow(5, (Number(rerollsDone) || 0) + 1);
}
const MODULE_REROLL_TICKET_ID = "ticket_module_reroll";
const MODULE_REROLL_TICKET_ICON = "/ASSETS/ITEMS/TICKET_MODULE_REROLL.png";
const MODULE_ROLL_TICKET_ID = "ticket_module_roll";
const MODULE_ROLL_TICKET_ICON = "/ASSETS/ITEMS/TICKET_MODULE_TIRAGE.png";
// Tickets de TIRAGE (tirages supplémentaires hors quota, craft 3 Mds).
function moduleRollTicketCount(currentUser) {
  return Math.max(0, Math.floor(Number(currentUser?.inventory?.counts?.[MODULE_ROLL_TICKET_ID]) || 0));
}
function moduleRollTicketStockHtml(currentUser) {
  const tickets = moduleRollTicketCount(currentUser);
  return `<span class="moduleTicketStock" style="display:inline-flex;align-items:center;gap:5px;" title="Tickets de tirage : tirages supplémentaires hors quota"><img src="${MODULE_ROLL_TICKET_ICON}" alt="ticket" style="width:26px;height:26px;object-fit:contain;vertical-align:middle;" />×<strong>${formatNumber(tickets)}</strong></span>`;
}
// Mode du prochain tirage de base : "credits" (quota restant), "ticket"
// (quota épuisé + ticket dispo), null (impossible). Le ticket ne sert QUE
// quota épuisé, jamais en auto (pas de consommation silencieuse à 3 Mds).
// Paiement des RELANCES (ticket automatique si dispo, sinon crédits).
// Le TIRAGE de base est toujours en crédits (jamais de ticket).
function moduleRerollTicketCount(currentUser) {
  return Math.max(0, Math.floor(Number(currentUser?.inventory?.counts?.[MODULE_REROLL_TICKET_ID]) || 0));
}
function modulePayChoice(currentUser) {
  if (moduleRerollTicketCount(currentUser) <= 0) return "credits";
  return "ticket";
}
function moduleCanPay(currentUser, creditCost) {
  if (modulePayChoice(currentUser) === "ticket") return moduleRerollTicketCount(currentUser) > 0;
  return Number(currentUser?.credits || 0) >= Number(creditCost || 0);
}
function moduleTicketStockHtml(currentUser) {
  const tickets = moduleRerollTicketCount(currentUser);
  return `<span class="moduleTicketStock" style="display:inline-flex;align-items:center;gap:5px;" title="Tickets de relance"><img src="${MODULE_REROLL_TICKET_ICON}" alt="ticket" style="width:26px;height:26px;object-fit:contain;vertical-align:middle;" />×<strong>${formatNumber(tickets)}</strong></span>`;
}
function moduleRollCostText(currentUser, creditCost) {
  return modulePayChoice(currentUser) === "ticket" ? "1 ticket" : `${formatNumber(creditCost)} crédits`;
}
function moduleRouletteCostHtml(currentUser) {
  const info = moduleDailyRollInfo(currentUser);
  const dailyCls = info.left <= 0 ? "moduleDailyRolls limited" : "moduleDailyRolls";
  const dailyTitle = info.left <= 0 ? ' title="Limite du jour atteinte"' : ' title="Tirages restants du jour"';
  const dailyValue = `<span class="${dailyCls}"${dailyTitle}><strong>${formatNumber(info.left)} / ${formatNumber(info.limit)}</strong></span>`;
  return `<span class="moduleCostGrid">`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Tirages du jour</span>${dailyValue}</span>`
    + `<span class="moduleCostVSeparator" aria-hidden="true"></span>`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Coût du tirage</span><span class="moduleCreditCost"><strong>${formatNumber(MODULE_ROLL_COST)}</strong> crédits</span></span>`
    + `<span class="moduleCostVSeparator" aria-hidden="true"></span>`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Ticket de relance</span>${moduleTicketStockHtml(currentUser)}</span>`
    + `<span class="moduleCostVSeparator" aria-hidden="true"></span>`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Ticket de tirage</span>${moduleRollTicketStockHtml(currentUser)}</span>`
    + `</span>`;
  return `<span class="moduleCostGrid">`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Tirages du jour</span>${dailyValue}</span>`
    + `<span class="moduleCostVSeparator" aria-hidden="true"></span>`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Coût du tirage</span><span class="moduleCreditCost"><strong>${formatNumber(MODULE_ROLL_COST)}</strong> crédits</span></span>`
    + `<span class="moduleCostVSeparator" aria-hidden="true"></span>`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Ticket de relance</span>${moduleTicketStockHtml(currentUser)}</span>`
    + `</span>`;
}
// Tirage de base possible : crédits + quota, OU ticket si quota épuisé.
function moduleBaseRollMode(currentUser) {
  if (moduleDailyRollInfo(currentUser).left > 0) {
    return Number(currentUser?.credits || 0) >= MODULE_ROLL_COST ? "credits" : null;
  }
  return moduleRollTicketCount(currentUser) > 0 ? "ticket" : null;
}
function moduleCanBaseRoll(currentUser) {
  return moduleBaseRollMode(currentUser) !== null;
}
// Tête d'historique : comme la roulette, deux colonnes séparées.
// À gauche "Relance", à droite les tickets. PAS de prix ici :
// chaque ligne a déjà son propre "Prochaine".
function moduleHistoryHeadHtml(currentUser) {
  const owned = Array.isArray(currentUser?.inventory?.shipModules) ? currentUser.inventory.shipModules.length : 0;
  return `<span class="moduleCostGrid">`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Relance</span><span class="moduleCreditCost"><strong>Tickets ou Crédits</strong></span></span>`
    + `<span class="moduleCostVSeparator" aria-hidden="true"></span>`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Ticket de relance</span>${moduleTicketStockHtml(currentUser)}</span>`
    + `<span class="moduleCostVSeparator" aria-hidden="true"></span>`
    + `<span class="moduleCostCol"><span class="moduleCostLabel">Module Possédés</span><span class="moduleCreditCost"><strong>${formatNumber(owned)}</strong></span></span>`
    + `</span>`;
}
// Onglet Probabilités : explique le tirage et affiche les vraies tables
// (lues depuis MODULE_DROPS, jamais recopiées en dur).
function moduleProbaHtml() {
  const pct = (pairs) => {
    const total = pairs.reduce((s, [, w]) => s + Number(w || 0), 0) || 1;
    return pairs.map(([v, w]) => [v, (Number(w || 0) / total) * 100]);
  };
  const fmtPct = (v) => `${String(Number(v).toFixed(v % 1 === 0 ? 0 : 1)).replace(".", ",")} %`;
  const tierRows = pct(MODULE_TIER_WEIGHTS).map(([tier, p]) =>
    `<tr><td>${escapeHtml(String(tier).toUpperCase())}</td><td>${escapeHtml(fmtPct(p))}</td></tr>`).join("");
  const TYPE_MAIN = {
    hp: ["PV"],
    shd: ["Bouclier"],
    dmg: ["damage", "dmg_laser", "dmg_npc", "dmg_pvp", "dmg_rocket"].map((s) => formatStatLabel(s)),
    spc: [...MODULE_SPC_STATS].map((s) => formatStatLabel(s)),
  };
  const TYPE_COLOR = { hp: "#00ff88", shd: "#55aaff", dmg: "#ff5566", spc: "#ffd45a" };
  const typeRows = pct(MODULE_TYPE_WEIGHTS).map(([type, p]) =>
    `<tr><td><strong style="color:${TYPE_COLOR[String(type)] || "#fff"};">${escapeHtml(String(type).toUpperCase())}</strong></td>`
    + `<td>${escapeHtml(fmtPct(p))}</td>`
    + `<td>${escapeHtml((TYPE_MAIN[String(type)] || []).join(" · "))}</td></tr>`).join("");
  const tiers = ["x1", "x2", "x3"];
  const statCounts = [1, 2, 3, 4];
  const countHead = tiers.map((t) => `<th>${escapeHtml(t.toUpperCase())}</th>`).join("");
  const countRows = statCounts.map((n) => {
    const cells = tiers.map((t) => {
      const table = MODULE_STAT_COUNT_WEIGHTS_BY_TIER[t] || MODULE_STAT_COUNT_WEIGHTS;
      const w = table.find(([c]) => Number(c) === n);
      const total = table.reduce((s, [, x]) => s + Number(x || 0), 0) || 1;
      return `<td>${escapeHtml(fmtPct((Number(w?.[1] || 0) / total) * 100))}</td>`;
    }).join("");
    return `<tr><td><strong>${n} stat${n > 1 ? "s" : ""}</strong></td>${cells}</tr>`;
  }).join("");
  const rarityRows = statCounts.map((n) => {
    const id = MODULE_RARITY_BY_STAT_COUNT[n] || getModuleRarity(n);
    const base = Number(MODULE_SELL_PRICES[id]) || 0;
    const meta = (typeof ITEM_RARITIES !== "undefined" && ITEM_RARITIES[id]) || { name: id, color: "#fff" };
    return `<tr><td><strong>${n}</strong></td>`
      + `<td><strong style="color:${escapeHtml(meta.color)};">${escapeHtml(meta.name)}</strong></td>`
      + `<td>${escapeHtml(formatNumber(base))} crédits</td></tr>`;
  }).join("");
  const FAMILY_LABEL = { hp: "PV", shd: "Bouclier", dmg: "Dégâts", spc: "Spécial", exp: "Expérience", honor: "Honneur" };
  const FAMILY_COLOR = { hp: "#00ff88", shd: "#55aaff", dmg: "#ff5566", spc: "#ffd45a", exp: "#fff", honor: "#fff" };
  const capRows = [...MODULE_ALL_STATS].map((stat) => {
    let home = "—";
    let max = MODULE_STAT_MAX_OFF_COLOR;
    for (const [color, table] of Object.entries(MODULE_STAT_MAX_BY_COLOR)) {
      if (table && table[stat] != null) { home = color; max = table[stat]; }
    }
    if (MODULE_STAT_MAX_ANY[stat] != null) { home = "toutes"; max = MODULE_STAT_MAX_ANY[stat]; }
    return `<tr><td>${escapeHtml(formatStatLabel(stat))}</td>`
      + `<td><strong style="color:${FAMILY_COLOR[home] || "#fff"};">${escapeHtml(FAMILY_LABEL[home] || home)}</strong></td>`
      + `<td><strong>+${escapeHtml(formatNumber(max))} %</strong></td></tr>`;
  }).join("");
  const malusLine = tiers.map((t) => `${t.toUpperCase()} : ${MODULE_TIER_MALUS[t] ?? "?"} %`).join(" · ");
  const rerollRows = [1, 2, 3, 4, 5].map((n) =>
    `<tr><td><strong>Relance n°${n}</strong></td><td>${escapeHtml(formatNumber(MODULE_ROLL_COST * Math.pow(5, n)))} crédits</td></tr>`).join("");
  return `
  <div class="moduleProba">
    <h3 class="moduleProbaTitle">Comment marche un tirage ?</h3>
    <ol class="moduleProbaSteps">
      <li>Le <strong>tier</strong> est tiré (X1 / X2 / X3), puis le <strong>type</strong> (HP / SHD / DMG / SPC).</li>
      <li>La <strong>stat principale est garantie</strong> selon le type (voir tableau).</li>
      <li>Les stats suivantes sont tirées au hasard : <strong>une seule par famille</strong> (jamais 2 Dégâts, jamais Vitesse + Pénétration).</li>
      <li>Chaque % va du <strong>malus du tier</strong> au <strong>cap de sa couleur</strong> (5 % hors couleur, 12 % Exp/Honneur partout), jamais 0 %.</li>
      <li>La <strong>rareté = le nombre de stats</strong>. Tirage : ${escapeHtml(formatNumber(MODULE_ROLL_COST))} crédits, ${MODULE_DAILY_ROLL_LIMIT}/jour. Relances illimitées. <strong>Ticket de tirage</strong> (craft 3 Mds) : 1 tirage supplémentaire même à 0/${MODULE_DAILY_ROLL_LIMIT}.</li>
    </ol>
    <h3 class="moduleProbaTitle">Tier du module</h3>
    <table class="moduleProbaTable"><thead><tr><th>Tier</th><th>Chance</th></tr></thead><tbody>${tierRows}</tbody></table>
    <h3 class="moduleProbaTitle">Type et stat principale garantie</h3>
    <table class="moduleProbaTable"><thead><tr><th>Type</th><th>Chance</th><th>Stat principale</th></tr></thead><tbody>${typeRows}</tbody></table>
    <h3 class="moduleProbaTitle">Nombre de stats selon le tier</h3>
    <table class="moduleProbaTable"><thead><tr><th>Stats</th>${countHead}</tr></thead><tbody>${countRows}</tbody></table>
    <h3 class="moduleProbaTitle">Rareté et revente de base</h3>
    <table class="moduleProbaTable"><thead><tr><th>Stats</th><th>Rareté</th><th>Revente de base</th></tr></thead><tbody>${rarityRows}</tbody></table>
    <p class="moduleProbaNote">Revente réelle = base + la moitié des crédits de relance investis (tickets exclus).</p>
    <h3 class="moduleProbaTitle">Bonus max en couleur (% positifs)</h3>
    <table class="moduleProbaTable"><thead><tr><th>Stat</th><th>Couleur</th><th>Max</th></tr></thead><tbody>${capRows}</tbody></table>
    <p class="moduleProbaNote">Hors de sa couleur : ${MODULE_STAT_MAX_OFF_COLOR} % max (Exp/Honneur : ${MODULE_STAT_MAX_ANY.exp} % partout). Malus mini : ${escapeHtml(malusLine)}.</p>
    <h3 class="moduleProbaTitle">Coût des relances (crédits, ×5 à chaque fois)</h3>
    <table class="moduleProbaTable"><thead><tr><th>Relance</th><th>Coût</th></tr></thead><tbody>${rerollRows}</tbody></table>
    <p class="moduleProbaNote">Ticket de relance utilisable à la place des crédits (1 par relance).</p>
  </div>`;
}
// Onglet Conseiller : vaisseau + style de jeu + objectif -> quels modules
// monter, avec explications et comparaisons (calcul dans MODULE_ADVISOR).
const moduleAdvisorState = { hangarId: null, mode: "pve", focus: "balanced" };

function advisorFmt(value) {
  const n = Math.round(Number(value || 0) * 10) / 10;
  return String(n).replace(".", ",");
}

function advisorStatChips(module, hullMult = 1) {
  return (module?.bonuses || []).map((bonus) => {
    const pct = Number(bonus?.pct || 0) * hullMult;
    const cls = pct > 0 ? "advisorChip pos" : pct < 0 ? "advisorChip neg" : "advisorChip";
    const icon = moduleStatIconSrc(bonus?.stat);
    return `<span class="${cls}">${icon ? `<img src="${escapeHtml(icon)}" alt="" />` : ""}${escapeHtml(`${pct > 0 ? "+" : ""}${advisorFmt(pct)} % ${formatStatLabel(bonus?.stat)}`)}</span>`;
  }).join("");
}

function advisorModuleName(module) {
  const rarity = moduleRarityMeta(module);
  return `<img class="advisorModIcon" src="${escapeHtml(moduleIconSrc(module?.type, module?.tier, module?.familyId))}" alt="" />`
    + `<span class="advisorModName"><strong style="color:${moduleTypeColor(module?.type)};">${escapeHtml(`${String(module?.type || "").toUpperCase()} ${String(module?.tier || "").toUpperCase()}`)}</strong>`
    + ` <small style="color:${escapeHtml(rarity.color)};">${escapeHtml(rarity.name)}</small></span>`;
}

// Une phrase « pourquoi » : la stat qui rapporte le plus (+ malus éventuel).
function advisorWhy(pick, weights) {
  const parts = [...pick.parts].sort((a, b) => b.points - a.points);
  const main = parts[0];
  let text = main && main.points > 0
    ? `<strong>${escapeHtml(formatStatLabel(main.stat))}</strong> : ${escapeHtml(weights[main.stat]?.why || "")}`
    : "";
  const malus = parts.find((p) => p.points < 0);
  if (malus) text += ` <span class="advisorNeg">Malus ${escapeHtml(formatStatLabel(malus.stat))} compensé.</span>`;
  return text;
}

// Une ligne de comparaison avec le meilleur module NON choisi.
function advisorVersus(pick, hullMult = 1) {
  const other = pick.runnerUp;
  if (!other) return "";
  return `<div class="advisorVs"><span>Mieux que</span> ${advisorModuleName(other.module)}`
    + ` <span class="advisorVsChips">${advisorStatChips(other.module, hullMult)}</span>`
    + ` <span class="advisorVsScore">${advisorFmt(other.score)} pts · <strong>+${advisorFmt(pick.score - other.score)}</strong></span></div>`;
}

function moduleAdvisorHtml(currentUser) {
  const hangars = Array.isArray(currentUser?.hangars) ? currentUser.hangars.filter((h) => h?.id && h?.shipId) : [];
  if (!hangars.length) {
    return `<div class="moduleProba"><h3 class="moduleProbaTitle">Comparateur de modules</h3><p class="moduleProbaNote">Aucun vaisseau au hangar.</p></div>`;
  }
  if (!hangars.some((h) => h.id === moduleAdvisorState.hangarId)) {
    moduleAdvisorState.hangarId = (hangars.find((h) => h.active) || hangars[0]).id;
  }
  const hangar = hangars.find((h) => h.id === moduleAdvisorState.hangarId);
  const family = getShipModuleFamilyId(hangar.shipId);
  const allModules = Array.isArray(currentUser?.inventory?.shipModules) ? currentUser.inventory.shipModules : [];
  const modules = allModules.filter((m) => moduleFamilyId(m) === family);
  const cfg = Number(hangar.activeConfig) === 2 ? "2" : "1";
  const equippedIds = hangar.fits?.[cfg]?.shipMods || hangar.fit?.shipMods || [];
  const advice = adviseModules({ modules, equippedIds, shipId: hangar.shipId, mode: moduleAdvisorState.mode, focus: moduleAdvisorState.focus });
  const { weights, hullMult } = advice;

  const shipOptions = hangars.map((h) => {
    const name = getShipFamilyName(getShipFamilyId(h.shipId));
    const count = allModules.filter((m) => moduleFamilyId(m) === getShipModuleFamilyId(h.shipId)).length;
    return `<option value="${escapeHtml(h.id)}"${h.id === hangar.id ? " selected" : ""}>${escapeHtml(`${name}${h.active ? " (actif)" : ""} · ${count} module${count > 1 ? "s" : ""}`)}</option>`;
  }).join("");
  const seg = (group, entries, current) => `<div class="advisorSeg" role="group">${Object.entries(entries).map(([id, label]) =>
    `<button type="button" class="advisorSegBtn${id === current ? " active" : ""}" data-advisor-${group}="${escapeHtml(id)}">${escapeHtml(label)}</button>`).join("")}</div>`;

  const controls = `
    <div class="advisorControls">
      <label class="advisorField"><span>Vaisseau</span>
        <span class="advisorShip"><img src="${escapeHtml(shipPreviewSrc(hangar.shipId))}" alt="" /><select id="moduleAdvisorShip">${shipOptions}</select></span>
      </label>
      <div class="advisorField"><span>Style de jeu</span>${seg("mode", ADVISOR_MODES, moduleAdvisorState.mode)}</div>
      <div class="advisorField"><span>Objectif</span>${seg("focus", ADVISOR_FOCUSES, moduleAdvisorState.focus)}</div>
    </div>`;

  const hullNote = hullMult !== 1
    ? `<p class="moduleProbaNote">Coque ${escapeHtml(getShipFamilyName(family))} : tous les % des modules sont multipliés par ${advisorFmt(hullMult)} (déjà inclus dans les calculs).</p>`
    : "";

  if (!modules.length) {
    return `<div class="moduleProba advisor">${controls}<h3 class="moduleProbaTitle">Aucun module pour ce vaisseau</h3>`
      + `<p class="moduleProbaNote">Les modules sont liés à une famille de vaisseau. Tire des modules dans l'onglet MODULES : ceux de ${escapeHtml(getShipFamilyName(family))} apparaîtront ici.</p></div>`;
  }

  const gain = advice.recommendedScore - advice.currentScore;
  const summary = `
    <div class="advisorSummary">
      <div><span>Montage actuel</span><strong>${advisorFmt(advice.currentScore)} pts</strong><small>${advice.equippedCount}/${ADVISOR_MODULE_SLOTS} module${advice.equippedCount > 1 ? "s" : ""}</small></div>
      <div><span>Montage conseillé</span><strong>${advisorFmt(advice.recommendedScore)} pts</strong><small>${advice.picks.length}/${ADVISOR_MODULE_SLOTS} module${advice.picks.length > 1 ? "s" : ""}</small></div>
      <div class="${gain > 0.05 ? "up" : ""}"><span>Gain</span><strong>${gain > 0.05 ? `+${advisorFmt(gain)} pts` : "Déjà optimal"}</strong><small>1 pt ≈ 1 % de dégâts</small></div>
    </div>`;

  const picksHtml = advice.picks.map((pick) => `
    <div class="advisorPick">
      <div class="advisorPickHead">
        <span class="advisorSlot">${pick.slot}</span>
        ${advisorModuleName(pick.module)}
        <span class="advisorPickChips">${advisorStatChips(pick.module, hullMult)}</span>
        <span class="advisorScore">${advisorFmt(pick.score)} pts</span>
        ${advice.ranking.find((r) => r.module === pick.module)?.equipped ? `<span class="advisorTag ok">Déjà monté</span>` : `<span class="advisorTag todo">À monter</span>`}
      </div>
      <p class="advisorWhy">${advisorWhy(pick, weights)}</p>
      ${advisorVersus(pick, hullMult)}
    </div>`).join("");
  const emptySlots = ADVISOR_MODULE_SLOTS - advice.picks.length;
  const emptyNote = emptySlots > 0
    ? `<p class="moduleProbaNote">${emptySlots} emplacement${emptySlots > 1 ? "s" : ""} sans conseil : pas assez de modules utiles pour ce style. Ici, un emplacement vide vaut mieux qu'un module qui fait perdre des points.</p>`
    : "";

  const toRemove = advice.ranking.filter((r) => r.equipped && !r.recommended);
  const removeHtml = toRemove.length
    ? `<h3 class="moduleProbaTitle">À démonter</h3><table class="moduleProbaTable"><tbody>${toRemove.map((r) =>
      `<tr><td>${advisorModuleName(r.module)}</td><td>${advisorStatChips(r.module, hullMult)}</td><td>${advisorFmt(r.score)} pts</td></tr>`).join("")}</tbody></table>`
    : "";

  const rankingRows = advice.ranking.map((r, i) => {
    const tag = r.recommended ? `<span class="advisorTag ok">Conseillé</span>` : r.equipped ? `<span class="advisorTag warn">Monté</span>` : "";
    return `<tr class="${r.recommended ? "advisorRowPick" : ""}"><td>${i + 1}</td><td>${advisorModuleName(r.module)}</td>`
      + `<td class="advisorChipsCell">${advisorStatChips(r.module, hullMult)}</td><td><strong>${advisorFmt(r.score)}</strong></td><td>${tag}</td></tr>`;
  }).join("");

  const weightRows = Object.entries(weights)
    .sort((a, b) => b[1].weight - a[1].weight)
    .map(([stat, w]) => {
      const icon = moduleStatIconSrc(stat);
      return `<tr><td class="advisorStatCell">${icon ? `<img src="${escapeHtml(icon)}" alt="" />` : ""}${escapeHtml(formatStatLabel(stat))}</td>`
        + `<td><strong>${advisorFmt(w.weight)}</strong></td><td>${escapeHtml(w.why)}</td></tr>`;
    }).join("");

  return `
  <div class="moduleProba advisor">
    ${controls}
    ${hullNote}
    ${summary}
    <h3 class="moduleProbaTitle">Modules à monter</h3>
    ${picksHtml}
    ${emptyNote}
    ${removeHtml}
    <div class="advisorMore">
      <h3 class="advisorMoreTitle">Tous mes modules (${modules.length})</h3>
      <table class="moduleProbaTable advisorRanking"><thead><tr><th>#</th><th>Module</th><th>Stats</th><th>Pts</th><th></th></tr></thead><tbody>${rankingRows}</tbody></table>
    </div>
    <div class="advisorMore">
      <h3 class="advisorMoreTitle">Comment c'est calculé</h3>
      <p class="moduleProbaNote">Score = somme de (% de la stat × sa valeur). 1 pt ≈ 1 % de dégâts. Les malus retirent des points.</p>
      <table class="moduleProbaTable"><thead><tr><th>Stat</th><th>Pts / %</th><th>Pourquoi</th></tr></thead><tbody>${weightRows}</tbody></table>
    </div>
  </div>`;
}

function wireModuleAdvisor(view) {
  if (!view) return;
  const rerender = () => {
    const fresh = getCurrentUserFull() || user;
    const top = view.scrollTop;
    view.innerHTML = moduleAdvisorHtml(fresh);
    view.scrollTop = top;
  };
  view.onchange = (event) => {
    if (event.target?.id !== "moduleAdvisorShip") return;
    moduleAdvisorState.hangarId = String(event.target.value || "");
    rerender();
  };
  view.onclick = (event) => {
    const btn = event.target instanceof Element ? event.target.closest(".advisorSegBtn") : null;
    if (!btn) return;
    if (btn.dataset.advisorMode) moduleAdvisorState.mode = btn.dataset.advisorMode;
    if (btn.dataset.advisorFocus) moduleAdvisorState.focus = btn.dataset.advisorFocus;
    rerender();
  };
}

let inventoryQuery = "";

// -------------------- UI helpers --------------------
function setMsg(text, ok = false) {
  const message = String(text ?? "").trim();

  // ✅ évite les toasts vides avec juste le check vert
  if (!message) return;

  showToast(message, ok ? "success" : "error");
}

function showToast(message, type = "info") {
  message = String(message ?? "").trim();
  const quiet = message.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (quiet.includes("une modification du compte est deja en cours")
    || quiet.includes("la sauvegarde precedente attend encore la connexion")) return;

  // ✅ sécurité supplémentaire
  if (!message) return;

  // ✅ Dans le jeu (index.html), on passe par les indications rapides
  // (les lignes en haut de l'écran, comme les kills de NPC) au lieu des cartes toast.
  const engine = window.__ORBIT_ENGINE__;
  if (engine?.showToast) {
    const clean = message
      .replace(/^[\u2705\u274C\u26A0\u2139](?:\uFE0F)?[:\s,]*/, "")
      .trim();
    if (!clean) return;
    engine.showToast(clean);
    return;
  }

  const container = document.getElementById("toastContainer");
  if (!container) return;

  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  
  const icons = {
    success: "✅",
    error: "❌",
    info: "ℹ️"
  };

  toast.innerHTML = `
    <div class="toastIcon">${icons[type] || icons.info}</div>
    <div class="toastContent">${escapeHtml(message)}</div>
  `;

  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add("removing");

    setTimeout(() => {
      if (toast.parentElement) {
        toast.remove();
      }
    }, 250);
  }, 3000);
}

function showConfirm(title, message, onConfirm) {
  const overlay = document.getElementById('confirmOverlay');
  const titleEl = document.getElementById('confirmTitle');
  const messageEl = document.getElementById('confirmMessage');
  const cancelBtn = document.getElementById('confirmCancel');
  const okBtn = document.getElementById('confirmOk');

  if (!overlay || !titleEl || !messageEl || !cancelBtn || !okBtn) return;

  titleEl.textContent = title;
  messageEl.textContent = message;
  overlay.style.display = 'grid';

  const cleanup = () => {
    overlay.style.display = 'none';
    cancelBtn.onclick = null;
    okBtn.onclick = null;
  };

  cancelBtn.onclick = cleanup;

  overlay.onclick = (e) => {
    if (e.target === overlay) cleanup();
  };

  okBtn.onclick = () => {
    cleanup();
    if (onConfirm) onConfirm();
  };
}

// Confirmation cantonnée à la fenêtre Modules (même carte que le dialogue
// de vente de l'inventaire) : n'assombrit pas tout l'écran, Échap/clic
// à côté pour annuler.
function showModuleConfirm(title, message, onConfirm) {
  const host = document.getElementById("moduleWindow");
  if (!host) return;
  document.getElementById("moduleConfirmDialog")?.remove();
  const dlg = document.createElement("div");
  dlg.id = "moduleConfirmDialog";
  dlg.innerHTML = `
    <div class="tdmSellCard" role="dialog" aria-modal="false">
      <div class="tdmSellTitle">${escapeHtml(title)}</div>
      <div class="tdmSellItem">${escapeHtml(message)}</div>
      <div class="tdmSellActions">
        <button id="moduleConfirmCancel" type="button">Annuler</button>
        <button id="moduleConfirmOk" type="button">Confirmer</button>
      </div>
    </div>`;
  host.appendChild(dlg);
  const onKey = (event) => {
    if (event?.key === "Escape") cleanup();
  };
  const cleanup = () => {
    document.removeEventListener("keydown", onKey);
    dlg.remove();
  };
  document.addEventListener("keydown", onKey);
  dlg.addEventListener("pointerdown", (event) => { if (event.target === dlg) cleanup(); });
  dlg.querySelector("#moduleConfirmCancel")?.addEventListener("click", cleanup);
  dlg.querySelector("#moduleConfirmOk")?.addEventListener("click", () => {
    cleanup();
    if (onConfirm) onConfirm();
  });
}

// Fenêtre temporaire à l'achat du REX : choisir son pseudo.
// (La firme est native : celle du vaisseau, pas besoin de l'afficher.)
// Fenêtre construite en JS (Espace pilote + boutique partagent ce fichier).
function showPetNamingModal({ itemName, totalPrice, onConfirm }) {
  document.getElementById("petNamingOverlay")?.remove();
  const overlay = document.createElement("div");
  overlay.id = "petNamingOverlay";
  overlay.style.cssText = "position:fixed;inset:0;z-index:2000000;display:grid;place-items:center;background:rgba(3,8,18,.72);backdrop-filter:blur(3px);";
  overlay.innerHTML = `
    <div style="width:min(420px,92vw);background:#081826;border:1px solid rgba(0,217,255,.35);border-radius:12px;padding:20px;box-shadow:0 20px 60px rgba(0,0,0,.6);color:#e8f4ff;font-family:inherit;">
      <h3 style="margin:0 0 4px;font-size:17px;">Nommer ton REX</h3>
      <p style="margin:0 0 14px;font-size:12px;opacity:.7;">Achat "${escapeHtml(itemName)}" pour ${formatNumber(totalPrice)} crédits — choisis le pseudo de ton P.E.T.</p>
      <label style="display:block;font-size:11px;font-weight:800;letter-spacing:1px;opacity:.7;margin-bottom:6px;">PSEUDO DU REX</label>
      <input id="petNamingInput" maxlength="32" value="REX" style="width:100%;box-sizing:border-box;background:#04121f;border:1px solid rgba(0,217,255,.35);border-radius:8px;color:#e8f4ff;padding:10px 12px;font-size:15px;font-weight:800;" />
      <p id="petNamingError" style="display:none;margin:8px 0 0;font-size:12px;color:#ff7b8a;"></p>
      <div style="display:flex;gap:10px;margin-top:16px;">
        <button id="petNamingCancel" type="button" style="flex:1;background:transparent;border:1px solid rgba(255,255,255,.25);border-radius:8px;color:#e8f4ff;padding:10px;cursor:pointer;">Annuler</button>
        <button id="petNamingOk" type="button" style="flex:1;background:#00d9ff;border:none;border-radius:8px;color:#04222e;padding:10px;font-weight:900;cursor:pointer;">Acheter</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const input = overlay.querySelector("#petNamingInput");
  const err = overlay.querySelector("#petNamingError");
  const cleanup = () => overlay.remove();
  const fail = (text) => { if (err) { err.style.display = "block"; err.textContent = text; } };
  overlay.addEventListener("click", (e) => { if (e.target === overlay) cleanup(); });
  overlay.querySelector("#petNamingCancel")?.addEventListener("click", cleanup);
  overlay.querySelector("#petNamingOk")?.addEventListener("click", () => {
    const pseudo = String(input?.value || "").trim();
    if (pseudo.length < 3 || pseudo.length > 32) return fail("Le pseudo du REX doit contenir entre 3 et 32 caractères.");
    if (!/^[\p{L}\p{N}_ -]+$/u.test(pseudo)) return fail("Le pseudo du REX contient des caractères non autorisés.");
    cleanup();
    if (onConfirm) onConfirm(pseudo);
  });
  input?.focus();
  input?.select();
}

function ownedCount(u, itemId) {
  const n = Number(u?.inventory?.counts?.[itemId] || 0);
  return Number.isFinite(n) ? n : 0;
}

// Comparaison canonique (casse/alias) : "PhoenixBleu" == "phoenix_bleu".
function alreadyOwnsShip(u, shipId) {
  if (!shipId) return false;
  const want = String(shipId).toLowerCase();
  return Array.isArray(u?.inventory?.ships) && u.inventory.ships.some((s) => String(s).toLowerCase() === want);
}

// un design est possédé s'il est dans shipDesigns (achat design) ou legacy ships
function alreadyOwnsDesign(u, shipId) {
  if (!shipId) return false;
  const want = String(shipId).toLowerCase();
  return (
    (Array.isArray(u?.inventory?.shipDesigns) && u.inventory.shipDesigns.some((s) => String(s).toLowerCase() === want)) ||
    (Array.isArray(u?.inventory?.ships) && u.inventory.ships.some((s) => String(s).toLowerCase() === want))
  );
}

function alreadyOwnsPetDesign(u, designId) {
  return !!designId && Array.isArray(u?.inventory?.petDesigns) && u.inventory.petDesigns.includes(String(designId));
}

// id de vaisseau représenté par un item de boutique (base OU design)
function itemShipId(it) {
  return String(it?.ship?.id || it?.design?.id || "");
}

// Designs affichés en miroir (flip horizontal) en boutique : image ET preview.
const MIRRORED_SHIP_IDS = new Set(["pusat_plus_zbli", "goliath_plus_stifler", "dinde_autruche"]);
function isMirroredShip(shipId) {
  return MIRRORED_SHIP_IDS.has(String(shipId || "").toLowerCase());
}

function getShopListFor(cat) {
  // Ancien onglet "Lance-roquettes" fusionné dans "Roquettes" (compat saved tab).
  if (cat === "launchers") cat = "rockets";
  // Anciens onglets GEARS / PROTOCOLES fusionnés en "petEquipment" (compat saved tab).
  if (cat === "petGears" || cat === "petProtocols" || cat === "petGearProto") cat = "petEquipment";
  // Anciens onglets générateurs fusionnés en "generators" (compat saved tab).
  if (cat === "speedGen" || cat === "shieldGen") cat = "generators";
  // Onglet fusionné GÉNÉRATEURS : vitesse d'abord, boucliers ensuite.
  if (cat === "generators") {
    return [...(CATALOG?.speedGen || []), ...(CATALOG?.shieldGen || [])];
  }
  // Onglet fusionné GEARS + PROTOCOLES : groupes gears d'abord, protocoles ensuite.
  if (cat === "petEquipment") {
    const gears = groupPetShopItems(CATALOG?.petGears || [], "gear");
    const protos = groupPetShopItems(CATALOG?.petProtocols || [], "protocol");
    return [...gears, ...protos];
  }
  // Onglet EXTRAS (jeu) : extras CPU du vaisseau (ceux qui ont une icône).
  if (cat === "cpuExtras") return (CATALOG?.extras || []).filter((it) => it?.icon);
  const direct = CATALOG?.[cat];
  if (Array.isArray(direct) && direct.length) {
    // Onglet Munitions : prix croissant (moins cher en haut).
    if (cat === "ammo" || cat === "mines") {
      // Mines et équipement : les mines d'abord, puis les extras en jeu.
      return [...direct].sort((a, b) => (a?.give?.extras ? 1 : 0) - (b?.give?.extras ? 1 : 0)
        || Number(a?.price || 0) - Number(b?.price || 0));
    }
    // Onglet Roquettes : manuelles d'abord, lance-roquettes ensuite
    // (jamais mélangées), prix croissant dans chaque groupe.
    if (cat === "rockets") {
      const byPrice = (a, b) => Number(a?.price || 0) - Number(b?.price || 0);
      return [
        ...direct.filter((x) => x.manual !== false).sort(byPrice),
        ...direct.filter((x) => x.manual === false).sort(byPrice),
      ];
    }
    if (cat === "designs") {
      // groupe les designs par vaisseau de base (l'ordre du fichier est déjà cohérent)
      const sorted = [...direct].sort((a, b) => {
        const ab = String(a.design?.base || a.id);
        const bb = String(b.design?.base || b.id);
        return ab.localeCompare(bb) || String(a.name).localeCompare(String(b.name));
      });
      // Tous les designs sont affichés (y compris Plus et cosmétiques purs,
      // qui héritent des stats de leur base). Aucun filtre ici.
      return sorted;
    }
    if (cat === "petGears" || cat === "petProtocols") {
      return groupPetShopItems(direct, cat === "petGears" ? "gear" : "protocol");
    }
    if (cat === "ships") {
      // Vaisseaux triés par prix croissant (l'ordre du fichier est alphabétique).
      return [...direct].sort((a, b) => Number(a?.price || 0) - Number(b?.price || 0));
    }
    return direct;
  }

  if (cat === "ships") {
    const allCatalogItems = Object.values(CATALOG || {}).flatMap((v) => (Array.isArray(v) ? v : []));
    const shipItems = allCatalogItems.filter((it) => it?.ship?.id);
    const out = [];
    for (const pack of SHIP_PACKS || []) {
      const it = shipItems.find((x) => String(x.ship.id) === String(pack.id));
      if (it) out.push(it);
    }
    // Vaisseaux triés par prix croissant.
    return [...(out.length ? out : shipItems)].sort((a, b) => Number(a?.price || 0) - Number(b?.price || 0));
  }

  return [];
}

// Gears/protocoles P.E.T : 1 ligne par famille (clé), achat 1 par 1 via le
// menu Niveau dans l'aperçu. Les niveaux verrouillés (P.E.T trop bas) sont
// désactivés dans le menu et se réactivent quand le P.E.T monte de niveau
// (la boutique se re-rend à chaque changement de niveau/XP du P.E.T).
const petShopLevelSel = {};
function petShopLevelOf(entry) {
  return Number(entry?.petGear?.level ?? entry?.petProtocol?.level ?? 1) || 1;
}
function groupPetShopItems(direct, kind = "") {
  const groups = new Map();
  for (const it of direct) {
    // Assemblage/event uniquement (ex : niveau 5 Halloween) : jamais en boutique.
    if (it?.shopHidden === true) continue;
    const k = it?.petGear?.key || it?.petProtocol?.key || it?.id;
    const gk = kind ? `${kind}:${k}` : String(k);
    if (!groups.has(gk)) groups.set(gk, { key: k, items: [] });
    groups.get(gk).items.push(it);
  }
  const out = [];
  for (const [, { key: k, items: levels }] of groups) {
    levels.sort((a, b) => petShopLevelOf(a) - petShopLevelOf(b));
    const first = levels[0];
    const famName = String(first?.name || k).replace(/^([A-Z]+-[A-Z]+)\d+/, "$1");
    const entryKind = kind || (first?.petGear ? "gear" : first?.petProtocol ? "protocol" : "");
    out.push({
      id: `petgrp_${entryKind ? `${entryKind}_` : ""}${k}`,
      name: famName,
      icon: first?.icon,
      price: Number(first?.price || 0),
      levels,
      kind: entryKind,
    });
  }
  return out;
}
function petShopSelectedLevel(group, user) {
  const levels = group?.levels || [];
  if (!levels.length) return 1;
  const petLevel = Math.max(0, Number(user?.pet?.level) || getPetLevel(user?.pet?.exp));
  const wanted = Number(petShopLevelSel[group.id]);
  if (levels.some((e) => petShopLevelOf(e) === wanted)) return wanted;
  const unlocked = levels.filter((e) => Math.max(0, Number(e?.petLevel) || 0) <= petLevel);
  return petShopLevelOf(unlocked[unlocked.length - 1] || levels[0]);
}

function formatNumber(num) {
  return formatInteger(num);
}

// Quantités d'une description boutique en bleu (comme les générateurs :
// .shopItemStat strong est cyan). S'applique sur du texte déjà échappé :
// les entités HTML (&...;) sont préservées.
// Hors français : la description est traduite ligne par ligne AVANT la mise
// en gras des nombres (sinon le texte est découpé en morceaux intraduisibles).
function translateShopDesc(escapedHtml) {
  const html = String(escapedHtml || "");
  if (getLang() === "fr" || !html || /<[a-z]/i.test(html)) return html;
  const box = document.createElement("textarea");
  box.innerHTML = html;
  return box.value.split("\n").map((line) => escapeHtml(i18nText(line.trim()))).join("\n");
}

function highlightShopDescNumbers(escapedHtml) {
  return translateShopDesc(escapedHtml).replace(/(&[A-Za-z0-9#]+;)|(^|[^A-Za-z0-9])([x×]\s?\d+(?:[.,]\d+)?|\d+(?:\s\d{3})*(?:[.,]\d+)?\s?%|\d+(?:\s\d{3})*(?:[.,]\d+)?)/gi, (m, ent, pre, num) =>
    (ent ? m : `${pre}<strong>${num}</strong>`));
}

function hasIntegratedHangarWindow() {
  return !!document.getElementById("hangarWindowPanel");
}

function getHangarActionAccess(action) {
  const integrated = hasIntegratedHangarWindow();
  if (!integrated) {
    return {
      ok: false,
      error: "Cette action doit être effectuée depuis la fenêtre Hangars du jeu.",
    };
  }
  const access = window.__ORBIT_ENGINE__?.getHangarAccess?.();
  if (!access) return { ok: false, error: "Le moteur du jeu n'est pas encore prêt." };
  if (action === "swipe" && !access.canSwap) return { ok: false, error: access.swapError };
  if (action === "activate" && !access.canActivate) return { ok: false, error: access.activationError };
  if (action === "equip" && !access.canEquip) return { ok: false, error: access.equipmentError };
  return { ok: true, access };
}

function getAmmoQtyForShopItem(u, it) {
  const ammoGive = it?.give?.ammo;
  const rocketGive = it?.give?.rockets;
  const mineGive = it?.give?.mines || it?.give?.extras;
  const give = (ammoGive && typeof ammoGive === "object")
    ? { store: u?.ammo, give: ammoGive }
    : (rocketGive && typeof rocketGive === "object")
      ? { store: u?.rockets, give: rocketGive }
      : (mineGive && typeof mineGive === "object")
        ? { store: it?.give?.extras ? u?.extras : u?.mines, give: mineGive }
        : null;

  if (!give) return null;

  const ammoKey = Object.keys(give.give).find((k) => k !== "x1");
  if (!ammoKey) return null;

  const qty = Number(give.store?.[ammoKey] || 0);

  return {
    key: ammoKey,
    qty: Number.isFinite(qty) ? qty : 0,
  };
}

function syncGameCredits() {
  if (window.HyperionGameSync?.syncFromAccount) {
    window.HyperionGameSync.syncFromAccount();
  }
}

function saveGameBeforeProfileAction() {
  if (window.HyperionGameSync?.saveNow) {
    window.HyperionGameSync.saveNow();
  }
}

// -------------------- Icons --------------------
const ITEM_ICON_BASE = "/ASSETS/ITEMS/";
const LASER_ICON_BASE = "/ASSETS/LASERS/";
// Designs sans image items : fichier sprite imposé en aperçu (n° de fichier).
const SHIP_PREVIEW_FILE_OVERRIDES = Object.freeze({
  goliath_crimson: 20,
});
const FALLBACK_ICON = `data:image/svg+xml,${encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <rect width="64" height="64" rx="12" fill="#081b29"/>
    <path d="M32 14v24M32 48h.01" stroke="#70e6ff" stroke-width="6" stroke-linecap="round"/>
  </svg>
`)}`;

const ITEM_ICONS = {
  ammo_x1: ITEM_ICON_BASE + "AMMO_X1.png",
  ammo_x2: ITEM_ICON_BASE + "AMMO_X2.png",
  ammo_x3: ITEM_ICON_BASE + "AMMO_X3.png",
  ammo_x4: ITEM_ICON_BASE + "AMMO_X4.png",
  ammo_sab: ITEM_ICON_BASE + "AMMO_SAB.png",
  ammo_x6: ITEM_ICON_BASE + "AMMO_X6.png",
  ammo_rcb: ITEM_ICON_BASE + "AMMO_RCB.png",
  ammo_cbo: ITEM_ICON_BASE + "AMMO_CBO.png",
  ammo_job: ITEM_ICON_BASE + "AMMO_JOB.png",
  ammo_rb: ITEM_ICON_BASE + "AMMO_RB.png",
  ammo_pib: ITEM_ICON_BASE + "AMMO_PIB.png",
  ammo_idb: ITEM_ICON_BASE + "AMMO_IDB.png",
  ammo_vb: ITEM_ICON_BASE + "AMMO_VB.png",
  ammo_emaa: ITEM_ICON_BASE + "AMMO_EMAA.png",
  ammo_sbl: ITEM_ICON_BASE + "AMMO_SBL.png",
  ammo_abl: ITEM_ICON_BASE + "AMMO_ABL.png",
  ammo_tent: ITEM_ICON_BASE + "AMMO_TENT.png",
  ammo_ice: ITEM_ICON_BASE + "AMMO_ICE.png",
  ammo_xbl: ITEM_ICON_BASE + "AMMO_XBL.png",
  // Roquettes : icônes de /COMBAT/ROCKET_SPRITES/ (ton dossier). Fallbacks automatiques si absent.
  rocket_r310: "/COMBAT/ROCKET_SPRITES/R-310_100X100.png",
  ammo_r310: "/COMBAT/ROCKET_SPRITES/R-310_100X100.png",
  rocket_eco10: "/COMBAT/ROCKET_SPRITES/ECO-10_100X100.png",
  ammo_eco10: "/COMBAT/ROCKET_SPRITES/ECO-10_100X100.png",
  rocket_plt2021: "/COMBAT/ROCKET_SPRITES/PLT-2021_100X100.png",
  ammo_plt2021: "/COMBAT/ROCKET_SPRITES/PLT-2021_100X100.png",
  rocket_obr100: "/COMBAT/ROCKET_SPRITES/OBR-100_100X100.png",
  ammo_obr100: "/COMBAT/ROCKET_SPRITES/OBR-100_100X100.png",
  rocket_plt2026: "/COMBAT/ROCKET_SPRITES/PLT-2026_100X100.png",
  ammo_plt2026: "/COMBAT/ROCKET_SPRITES/PLT-2026_100X100.png",
  rocket_plt3030: "/COMBAT/ROCKET_SPRITES/PLT-3030_100X100.png",
  ammo_plt3030: "/COMBAT/ROCKET_SPRITES/PLT-3030_100X100.png",
  rocket_ubr100: "/COMBAT/ROCKET_SPRITES/UBR-100_100X100.png",
  ammo_ubr100: "/COMBAT/ROCKET_SPRITES/UBR-100_100X100.png",
  rocket_dcr250: "/COMBAT/ROCKET_SPRITES/DCR-250_100X100.png",
  ammo_dcr250: "/COMBAT/ROCKET_SPRITES/DCR-250_100X100.png",
  rocket_cbr: "/COMBAT/ROCKET_SPRITES/CBR_100X100.png",
  ammo_cbr: "/COMBAT/ROCKET_SPRITES/CBR_100X100.png",
  rocket_pld8: "/COMBAT/ROCKET_SPRITES/PLD-8_100X100.png",
  ammo_pld8: "/COMBAT/ROCKET_SPRITES/PLD-8_100X100.png",
  rocket_sar01: "/COMBAT/ROCKET_SPRITES/SAR-01_100X100.png",
  ammo_sar01: "/COMBAT/ROCKET_SPRITES/SAR-01_100X100.png",
  rocket_sar02: "/COMBAT/ROCKET_SPRITES/SAR-02_100X100.png",
  ammo_sar02: "/COMBAT/ROCKET_SPRITES/SAR-02_100X100.png",
  rocket_hstrm01: "/COMBAT/ROCKET_SPRITES/HSTRM-01_100X100.png",
  ammo_hstrm01: "/COMBAT/ROCKET_SPRITES/HSTRM-01_100X100.png",
  rocket_bdr1211: "/COMBAT/ROCKET_SPRITES/BDR-1211_100X100.png",
  ammo_bdr1211: "/COMBAT/ROCKET_SPRITES/BDR-1211_100X100.png",
  rocket_pir100: "/COMBAT/ROCKET_SPRITES/PIR-100_100X100.png",
  ammo_pir100: "/COMBAT/ROCKET_SPRITES/PIR-100_100X100.png",
  rocket_wizx: "/COMBAT/ROCKET_SPRITES/WIZ-X_100X100.png",
  ammo_wizx: "/COMBAT/ROCKET_SPRITES/WIZ-X_100X100.png",
  rocket_ric3: "/COMBAT/ROCKET_SPRITES/R-IC3_100X100.png",
  ammo_ric3: "/COMBAT/ROCKET_SPRITES/R-IC3_100X100.png",
  rocket_rc100: "/COMBAT/ROCKET_SPRITES/RC-100_100X100.png",
  ammo_rc100: "/COMBAT/ROCKET_SPRITES/RC-100_100X100.png",
  rocket_sr5: "/COMBAT/ROCKET_SPRITES/SR-5_100X100.png",
  ammo_sr5: "/COMBAT/ROCKET_SPRITES/SR-5_100X100.png",
  rocket_agt500: "/COMBAT/ROCKET_SPRITES/AGT-500_100X100.png",
  ammo_agt500: "/COMBAT/ROCKET_SPRITES/AGT-500_100X100.png",
  rocket_sp100x: "/COMBAT/ROCKET_SPRITES/SP-100X_100X100.png",
  ammo_sp100x: "/COMBAT/ROCKET_SPRITES/SP-100X_100X100.png",
  rocket_k300m: "/COMBAT/ROCKET_SPRITES/K-300M_100X100.png",
  ammo_k300m: "/COMBAT/ROCKET_SPRITES/K-300M_100X100.png",
  rocket_bdr1212: "/COMBAT/ROCKET_SPRITES/BDR-1212_100X100.png",
  ammo_bdr1212: "/COMBAT/ROCKET_SPRITES/BDR-1212_100X100.png",
  rocket_shg01: "/COMBAT/ROCKET_SPRITES/SHG-01_100X100.png",
  ammo_shg01: "/COMBAT/ROCKET_SPRITES/SHG-01_100X100.png",
  rocket_shg02: "/COMBAT/ROCKET_SPRITES/SHG-02_100X100.png",
  ammo_shg02: "/COMBAT/ROCKET_SPRITES/SHG-02_100X100.png",
  spd_g3n1010: ITEM_ICON_BASE + "G3N-1010.png",
  spd_g3n2010: ITEM_ICON_BASE + "G3N-2010.png",
  spd_g3n3210: ITEM_ICON_BASE + "G3N-3210.png",
  spd_g3n3310: ITEM_ICON_BASE + "G3N-3310.png",
  spd_g3n6900: ITEM_ICON_BASE + "G3N-6900.png",
  spd_g3n7900: ITEM_ICON_BASE + "G3N-7900.png",
  shd_sg3na01: ITEM_ICON_BASE + "SG3N-A01.png",
  shd_fs01: ITEM_ICON_BASE + "FS-01.png",
  shd_sg3na02: ITEM_ICON_BASE + "SG3N-A02.png",
  shd_sg3na03: ITEM_ICON_BASE + "SG3N-A03.png",
  shd_fs02: ITEM_ICON_BASE + "FS-02.png",
  shd_fs03: ITEM_ICON_BASE + "FS-03.png",
  shd_sg3nb00: ITEM_ICON_BASE + "SG3N-B00.png",
  shd_sg3nb01: ITEM_ICON_BASE + "SG3N-B01.png",
  shd_sg3nb02: ITEM_ICON_BASE + "SG3N-B02.png",
  shd_fs04: ITEM_ICON_BASE + "FS-04.png",
  shd_sg3nb03: ITEM_ICON_BASE + "SG3N-B03.png",
  shd_sg3np01: ITEM_ICON_BASE + "SG3N-P01.png",
  shd_sg3npx01: ITEM_ICON_BASE + "SG3N-PX01.png",
  laser_lf1: LASER_ICON_BASE + "lf_1_100x100.png",
  laser_mp1: LASER_ICON_BASE + "mp_1_100x100.png",
  laser_lf2: LASER_ICON_BASE + "lf_2_100x100.png",
  laser_ulf4: LASER_ICON_BASE + "lf_4_unstable_100x100.png",
  laser_aa1: LASER_ICON_BASE + "aa_1_100x100.png",
  laser_lf3: LASER_ICON_BASE + "lf_3_100x100.png",
  laser_lf4: LASER_ICON_BASE + "lf_4_100x100.png",
  laser_osl: LASER_ICON_BASE + "os_l_100x100.png",
  laser_lf4hp: LASER_ICON_BASE + "lf_4_hp_100x100.png",
  laser_lf4md: LASER_ICON_BASE + "lf_4_md_100x100.png",
  laser_caucasus: LASER_ICON_BASE + "caucasus_100x100.png",
  laser_lf4pd: LASER_ICON_BASE + "lf_4_pd_100x100.png",
  laser_lf5: LASER_ICON_BASE + "lf_5_100x100.png",
  laser_lf5al: LASER_ICON_BASE + "lf_5_al_100x100.png",
  laser_lf5mf: LASER_ICON_BASE + "lf_5_mf_100x100.png",
  laser_lf6: LASER_ICON_BASE + "lf_6_100x100.png",
  laser_lfp01: LASER_ICON_BASE + "lf_p01_100x100.png",
  laser_lfpx01: LASER_ICON_BASE + "lf_px01_100x100.png",
  laser_aap1: LASER_ICON_BASE + "aap_1_100x100.png",
  laser_prl: LASER_ICON_BASE + "pr_l_100x100.png",
};

const FALLBACK_ICONS = {
  ammo: ITEM_ICON_BASE + "AMMO_X2.png",
  rockets: "/COMBAT/ROCKET_SPRITES/R-310_100X100.png",
  launchers: "/COMBAT/ROCKET_SPRITES/HSTRM-01_100X100.png",
  speedGen: ITEM_ICON_BASE + "G3N-1010.png",
  shieldGen: ITEM_ICON_BASE + "SG3N-A01.png",
  generators: ITEM_ICON_BASE + "G3N-1010.png",
  lasers: LASER_ICON_BASE + "lf_1_100x100.png",
  speed: ITEM_ICON_BASE + "G3N-1010.png",
  shield: ITEM_ICON_BASE + "SG3N-A01.png",
  laser: LASER_ICON_BASE + "lf_1_100x100.png",
};

const MODULE_ICONS = {
  "hp-x1": ITEM_ICON_BASE + "HPX1.png",
  "hp-x2": ITEM_ICON_BASE + "HPX2.png",
  "hp-x3": ITEM_ICON_BASE + "HPX3.png",
  "shd-x1": ITEM_ICON_BASE + "SHDX1.png",
  "shd-x2": ITEM_ICON_BASE + "SHDX2.png",
  "shd-x3": ITEM_ICON_BASE + "SHDX3.png",
  "dmg-x1": ITEM_ICON_BASE + "DMGX1.png",
  "dmg-x2": ITEM_ICON_BASE + "DMGX2.png",
  "dmg-x3": ITEM_ICON_BASE + "DMGX3.png",
  "spc-x1": ITEM_ICON_BASE + "SPCX1.png",
  "spc-x2": ITEM_ICON_BASE + "SPCX2.png",
  "spc-x3": ITEM_ICON_BASE + "SPCX3.png",
  // Module 2.0 (Nemesis) : même image pour tous les tiers.
  "hp-v2": ITEM_ICON_BASE + "HPV2.png",
  "shd-v2": ITEM_ICON_BASE + "SHDV2.png",
  "dmg-v2": ITEM_ICON_BASE + "DMGV2.png",
  "spc-v2": ITEM_ICON_BASE + "SPCV2.png",
};

const MODULE_STAT_ICONS = Object.freeze({
  hp: "/ASSETS/UI/MODULE_STATS/276_hitpoints.png",
  shield: "/ASSETS/UI/MODULE_STATS/127_shield.png",
  damage: "/ASSETS/UI/MODULE_STATS/350_damage.png",
  dmg_laser: "/ASSETS/UI/MODULE_STATS/348_dmg_laser.png",
  dmg_npc: "/ASSETS/UI/MODULE_STATS/347_dmg_npc.png",
  dmg_pvp: "/ASSETS/UI/MODULE_STATS/346_dmg_pvp.png",
  dmg_rocket: "/ASSETS/UI/MODULE_STATS/345_dmg_rockets.png",
  speed: "/ASSETS/UI/MODULE_STATS/46_speed.png",
  penetration: "/ASSETS/UI/MODULE_STATS/126_shield_penetration.png",
  laser_hit: "/ASSETS/UI/MODULE_STATS/278_hitchance_laser.png",
  rocket_hit: "/ASSETS/UI/MODULE_STATS/277_hitchance_rocket.png",
  evasion: "/ASSETS/UI/MODULE_STATS/296_evasion.png",
  exp: "/ASSETS/UI/MODULE_STATS/295_experience.png",
  honor: "/ASSETS/UI/MODULE_STATS/268_honour.png",
});

function moduleStatIconSrc(stat) {
  return MODULE_STAT_ICONS[String(stat || "")] || "";
}

function moduleTypeColor(type) {
  return ({ hp: "#00ff88", shd: "#55aaff", dmg: "#ff5566", spc: "#ffd45a" })[String(type || "").toLowerCase()] || "#ffffff";
}

function moduleIconSrc(type, tier, familyId = null) {
  if (familyId === MODULE_V2_FAMILY) return MODULE_ICONS[`${type}-v2`] || FALLBACK_ICON;
  return MODULE_ICONS[`${type}-${tier}`] || FALLBACK_ICON;
}
// Pré-décodage des 12 icônes de modules : évite le freeze quand le rail
// se reconstruit à la réponse serveur (images déjà décodées).
let moduleIconsPreloaded = false;
function preloadModuleIcons() {
  if (moduleIconsPreloaded) return;
  moduleIconsPreloaded = true;
  try {
    for (const type of ["hp", "shd", "dmg", "spc"]) {
      for (const tier of ["x1", "x2", "x3", "v2"]) {
        const img = new Image();
        try { img.decoding = "async"; } catch {}
        img.src = tier === "v2" ? moduleIconSrc(type, tier, MODULE_V2_FAMILY) : moduleIconSrc(type, tier);
      }
    }
  } catch {}
}

function randInt(min, max) {
  min = Math.ceil(min);
  max = Math.floor(max);
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function pickWeighted(pairs) {
  const total = pairs.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [v, w] of pairs) {
    r -= w;
    if (r <= 0) return v;
  }
  return pairs[pairs.length - 1][0];
}

function formatStatLabel(stat) {
  if (stat === "hp") return "PV";
  if (stat === "shield") return "Bouclier";
  if (stat === "damage") return "Dégâts";
  if (stat === "dmg_laser") return "Dégâts Laser";
  if (stat === "dmg_npc") return "Dégâts NPC";
  if (stat === "dmg_pvp") return "Dégâts PvP";
  if (stat === "dmg_rocket") return "Dégâts Roquettes";
  if (stat === "penetration") return "Pénétration";
  if (stat === "speed") return "Vitesse";
  if (stat === "laser_hit") return "Ch. Laser";
  if (stat === "rocket_hit") return "Ch. Roquette";
  if (stat === "evasion") return "Évitement";
  if (stat === "exp") return "Expérience";
  if (stat === "honor") return "Honneur";
  return stat;
}

function moduleFamilyId(module) {
  if (module?.familyId) return String(module.familyId);
  return getShipModuleFamilyId(module?.shipId);
}

function familyBaseShipId(familyId) {
  const family = String(familyId || "");
  // Module 2.0 : aperçu du Nemesis.
  if (family === MODULE_V2_FAMILY) return "nemesis";
  if (getShipPack(family)) return family;
  const members = getShipFamilyMembers().get(family) || [];
  let best = members[0] || family;
  for (const id of members) {
    const idSeg = String(id).split("_").length;
    const bestSeg = String(best).split("_").length;
    if (idSeg < bestSeg || (idSeg === bestSeg && String(id).length < String(best).length)) best = id;
  }
  return best;
}

// Filtre des modules (fenêtre Modules > historique, et Hangar > Module(s)) :
// par faculté (HP/SHD/DMG/SPC) ou par rareté (« r:<id> »).
const MODULE_FILTER_OPTIONS = Object.freeze([
  Object.freeze({ id: "", name: "Tous types" }),
  Object.freeze({ id: "hp", name: "HP · PV" }),
  Object.freeze({ id: "shd", name: "SHD · Bouclier" }),
  Object.freeze({ id: "dmg", name: "DMG · Dégâts" }),
  Object.freeze({ id: "spc", name: "SPC · Spécial" }),
  Object.freeze({ id: "r:common", name: "Module commun" }),
  Object.freeze({ id: "r:rare", name: "Module rare" }),
  Object.freeze({ id: "r:epic", name: "Module épique" }),
  Object.freeze({ id: "r:legendary", name: "Module légendaire" }),
]);

function normalizeModuleFilter(value) {
  const v = String(value || "").toLowerCase();
  return MODULE_FILTER_OPTIONS.some((o) => o.id === v) ? v : "";
}

function moduleFilterLabel(filterId) {
  const found = MODULE_FILTER_OPTIONS.find((o) => o.id === filterId);
  return found ? found.name : MODULE_FILTER_OPTIONS[0].name;
}

function moduleMatchesFilter(module, filterId) {
  if (!filterId) return true;
  if (filterId.startsWith("r:")) return moduleRarityMeta(module).id === filterId.slice(2);
  return String(module?.type || "") === filterId;
}

function moduleFilterOptionsHtml(selectedId) {
  return MODULE_FILTER_OPTIONS.map((o) => {
    const rarity = o.id.startsWith("r:") ? ITEM_RARITIES[o.id.slice(2)] : null;
    const style = rarity ? ` style="color:${rarity.color} !important;"` : "";
    return `<div class="tdmShipOpt" data-type="${escapeHtml(o.id)}" role="option" aria-selected="${o.id === selectedId}"${style}>${escapeHtml(o.name)}</div>`;
  }).join("");
}

function moduleRarityMeta(module) {
  const id = getModuleRarity(module?.bonuses?.length);
  const meta = ITEM_RARITIES[id] || ITEM_RARITIES.common;
  return { id, name: meta.name, color: meta.color };
}

function iconForItem(it, cat) {
  if (cat === "ships") return shipPreviewSrc(it?.ship?.id, 20);
  if (cat === "designs") return shipPreviewSrc(it?.design?.id, 20);
  if (it?.icon) return it.icon;
  const itemId = it?.id;
  if (itemId && ITEM_ICONS[itemId]) return ITEM_ICONS[itemId];
  if (cat && FALLBACK_ICONS[cat]) return FALLBACK_ICONS[cat];
  return FALLBACK_ICON;
}

function shipPreviewSrc(shipId, frameIndex = 20) {
  // Frame 20 du sprite en priorité ;fallback images items statiques si pas
  // de sprite multi-frame. Clé canonique via le pack (alias PhoenixBleu).
  const pack = getShipPackById(shipId);
  const key = pack?.id || shipId;
  // Designs sans image items : fichier sprite imposé (n° de fichier, pas index).
  // goliath_crimson n'a pas de png items -> frame 20.png en boutique.
  const forcedFile = SHIP_PREVIEW_FILE_OVERRIDES[String(key || "").toLowerCase()];
  const frames = Number(pack?.frames || 1);
  // Les index de frame sont pensés pour les sprites officiels (image 1 vers
  // la gauche, angleOffset π). Une coque orientée autrement (créations
  // originales, image 1 vers la droite) est décalée pour garder la même pose.
  if (pack && frames > 1) {
    const dir = frames === 33 ? 32 : frames;
    // Index pensé pour 32 directions : ramené au nombre réel (ex. 72 images).
    if (dir !== 32) frameIndex = Math.round(frameIndex * dir / 32);
    const offset = Number(pack.angleOffset ?? Math.PI) || 0;
    frameIndex += Math.round((offset - Math.PI) / (Math.PI * 2) * dir);
  }
  if (forcedFile == null && pack && frames > 1) {
    const idx = ((frameIndex % frames) + frames) % frames;
    const first = Number(pack.firstNumber || 1);
    const ext = pack.ext || ".png";
    const base = String(pack.path || "");
    const absBase = base.startsWith("/") ? base : "/" + base;
    return `${absBase}${first + idx}${ext}`;
  }
  if (forcedFile == null) {
    if (key && SHIP_ITEM_FULL_IDS.has(String(key))) {
      return `${SHIP_ITEM_DIR}${key}.png`;
    }
    if (key && SHIP_ITEM_TRAIT_IDS.has(String(key))) {
      return `${SHIP_TRAIT_DIR}${key}.png`;
    }
  }
  if (!pack) return FALLBACK_ICON;

  const idx = ((frameIndex % frames) + frames) % frames;
  const first = Number(pack.firstNumber || 1);
  const ext = pack.ext || ".png";
  const base = String(pack.path || "");
  const absBase = base.startsWith("/") ? base : "/" + base;

  const fileNo = forcedFile ?? (first + idx);
  return `${absBase}${fileNo}${ext}`;
}

function getShipPack(shipId) {
  return getShipPackById(shipId);
}

function getShipSlots(shipId) {
  const p = getShipPack(shipId);
  const s = p?.slots || null;
  return {
    lasers: Number(s?.lasers ?? 15),
    gens: Number(s?.gens ?? 15),
    extras: Number(s?.extras ?? 15),
    particle: PARTICLE_SLOTS,
    shipMods: Number(s?.shipMods ?? 4),
  };
}

function normalizeFitArray(arr, n) {
  const a = Array.isArray(arr) ? arr.slice(0, n) : [];
  while (a.length < n) a.push(null);
  return a;
}

function shipScaleToFit200(shipId, max = 200) {
  const p = getShipPack(shipId);
  if (!p) return 1;
  const w = Number(p.w || max);
  const h = Number(p.h || max);
  return Math.min(max / w, max / h, 1);
}

// -------------------- Tabs --------------------
function setTab(next) {
  // En jeu (index.html avec #shopWindowPanel / #hangarWindowPanel), la
  // boutique et les hangars vivent dans leur propre fenêtre.
  // Sur la page standalone (PROFILE.html), ceux-ci restent des onglets du profil.
  if (next === "shop" && document.getElementById("shopWindowPanel")) next = "stats";
  if (next === "hangars" && document.getElementById("hangarWindowPanel")) next = "stats";
  if (next === "npcs") next = "stats"; // NPC & Grades déplacé dans Classement
  // Hors Espace pilote intégré, changer d'onglet annule les brouillons
  // d'équipement ; en jeu, c'est la fermeture de la fenêtre Hangars qui s'en charge.
  if (!document.getElementById("hangarWindowPanel") && next !== "hangars" && fitOverlayEl && fitOverlayEl.style.display !== "none") {
    closeFitModal();
  }
  tab = next;
  localStorage.setItem("orbit_profile_tab", tab);

  document.querySelectorAll("#profileWindow .tabBtn[data-tab], .tabs .tabBtn[data-tab]").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });

document.querySelectorAll("#profileWindow .profilePanel, .mainCard .panel").forEach((p) => {
  p.classList.remove("active");
});

const panel = document.getElementById("panel_" + tab);
if (panel) panel.classList.add("active");

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function wireMainTabsOnce() {
  if (inventoryTooltip && inventoryTooltip.parentElement !== document.body) {
    document.body.appendChild(inventoryTooltip);
  }
  document.querySelectorAll("#profileWindow .tabBtn[data-tab], .tabs .tabBtn[data-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      setMsg("", true);
      setTab(btn.dataset.tab);

      renderActiveProfilePanel();
    });
  });

  inventorySearch?.addEventListener("input", () => {
    inventoryQuery = inventorySearch.value || "";
    inventoryPageIndex = 0;
    renderInventory(user);
  });

  inventorySections?.addEventListener("pointermove", (event) => {
    const slot = event.target.closest(".inventorySlot");
    if (!slot || !inventoryTooltip) return;
    const richTip = slot.dataset.tooltipHtml || "";
    if (richTip) inventoryTooltip.innerHTML = richTip;
    else inventoryTooltip.textContent = slot.dataset.tooltip || "";
    inventoryTooltip.classList.add("visible");
    const margin = 14;
    const tooltipRect = inventoryTooltip.getBoundingClientRect();
    const left = Math.max(margin, Math.min(window.innerWidth - tooltipRect.width - margin, event.clientX + margin));
    const top = Math.max(margin, Math.min(window.innerHeight - tooltipRect.height - margin, event.clientY + margin));
    inventoryTooltip.style.left = `${left}px`;
    inventoryTooltip.style.top = `${top}px`;
  });
  inventorySections?.addEventListener("pointerleave", () => inventoryTooltip?.classList.remove("visible"));
}

function wireShopTabsOnce() {
  const root = document.getElementById("shopWindowTabs") || document.getElementById("shopTabs");
  root?.querySelectorAll(".tabBtn, .subtabBtn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setShopTab(btn.dataset.shop);
    });
  });
}

function setShopTab(next) {
  if (!next) return;
  if (next === "launchers") next = "rockets";
  if (next === "petGears" || next === "petProtocols" || next === "petGearProto") next = "petEquipment";
  if (next === "speedGen" || next === "shieldGen") next = "generators";
  if (next === "extras" && document.getElementById("shopWindowPanel")) next = "ammo"; // onglet Modules déplacé dans la fenêtre Modules dédiée (jeu)
  shopTab = next;
  localStorage.setItem("orbit_shop_tab", shopTab);
  document.querySelectorAll("#shopWindowTabs .tabBtn, #shopTabs .subtabBtn").forEach((button) => {
    button.classList.toggle("active", button.dataset.shop === shopTab);
  });
  if (user) renderShop(user);
}

function shopIsVisible() {
  const overlay = document.getElementById("shopOverlay");
  return !!overlay && overlay.style.display !== "none" && !overlay.hidden
    && !overlay.classList.contains("gameWinMinimized");
}

function refreshShopIfVisible() {
  try {
    if (shopIsVisible() && user) renderShop(user);
  } catch {}
}

// -------------------- Render --------------------
function renderHeader(u) {
  return u;
}

function renderStats(u) {
  if (!u) return;
  renderNpcStats(u);
  renderAccount(u);
}

const INVENTORY_AMMO_NAMES = Object.freeze({
  x1: "Munitions LCB-10 (X1)", x2: "Munitions MCB-25 (X2)",
  x3: "Munitions MCB-50 (X3)", x4: "Munitions UCB-100 (X4)",
  x6: "Munitions RSB-75 (X6)", sab: "Munitions SAB-50",
  rcb: "Munitions RCB-140", cbo: "Munitions CBO-100",
  job: "Munitions JOB-100", rb: "Munitions RB-214",
  pib: "Munitions PIB-100", idb: "Munitions IDB-125",
  vb: "Munitions VB-142", emaa: "Munitions EMAA-20",
  sbl: "Munitions SBL-100", abl: "Munitions A-BL", tent: "Munitions TENT-100", ice: "Munitions ICE-100", xbl: "Munitions AUREUS-12",
  r310: "Roquette R-310",
});

function humanizeInventoryId(value) {
  return String(value || "Ressource")
    .replace(/^resource[_-]?/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function finiteInventoryQuantity(value) {
  if (value === Infinity || value === "Infinity") return Infinity;
  const quantity = Number(value);
  return Number.isFinite(quantity) && quantity > 0 ? quantity : 0;
}

function inventoryQuantityLabel(value) {
  return value === Infinity ? "∞" : formatNumber(value);
}

// Petite carte "LVL.n" sur les lasers / boucliers / générateurs de vitesse.
function upgradeBadgeHtml(itemId, item = null) {
  const it = item || findCatalogItem(itemId);
  if (!isUpgradableItem(it)) return "";
  const lv = itemUpgradeLevel(itemId);
  // Équipement : pas de carte tant que l'objet n'a jamais été amélioré.
  if (lv <= 1) return "";
  // Niveau max : carte en vert (comme la fenêtre Amélioration).
  return `<span class="upgLvlBadge${lv >= UPGRADE_MAX_LEVEL ? " isMax" : ""}">LVL.${lv}</span>`;
}

function upgradeTitleSuffix(itemId, item = null) {
  const it = item || findCatalogItem(itemId);
  if (!isUpgradableItem(it)) return "";
  const lv = itemUpgradeLevel(itemId);
  return ` · lvl.${lv}${lv > 1 ? ` (+${upgradeBonusPct(lv)} %)` : ""}`;
}

function catalogEntry(itemId) {
  const baseId = findCatalogItem(itemId)?.id ?? itemId;
  for (const [category, entries] of Object.entries(CATALOG || {})) {
    const item = Array.isArray(entries) ? entries.find((entry) => entry?.id === baseId) : null;
    if (item) return { item, category };
  }
  return null;
}

function buildInventorySections(u) {
  const ammoItems = Object.entries(u?.ammo || {}).map(([id, rawQuantity]) => ({
    id, kind: "ammo",
    name: INVENTORY_AMMO_NAMES[id] || `Munitions ${humanizeInventoryId(id)}`,
    quantity: finiteInventoryQuantity(rawQuantity), detail: "Réserve de munitions",
  })).filter((entry) => entry.id !== "x1" && (entry.quantity > 0 || entry.quantity === Infinity));

  for (const [id, rawQuantity] of Object.entries(u?.rockets || {})) {
    const quantity = finiteInventoryQuantity(rawQuantity);
    if (!quantity) continue;
    const rocket = getRocketType(id);
    ammoItems.push({
      id, kind: "ammo",
      name: rocket?.name || INVENTORY_AMMO_NAMES[id] || `Roquette ${humanizeInventoryId(id)}`,
      quantity, detail: rocket?.manual === false ? "Roquettes de lance-roquettes" : "Réserve de roquettes",
    });
  }

  const equipment = [];
  const resources = new Map();
  for (const [itemId, rawQuantity] of Object.entries(u?.inventory?.counts || {})) {
    const quantity = finiteInventoryQuantity(rawQuantity);
    if (!quantity) continue;
    const found = catalogEntry(itemId);
    // Consumable purchase counts are not remaining stock. Their actual reserves
    // are already stacked above from u.ammo and u.rockets, including launcher ammo.
    if (found?.item.give?.ammo || found?.item.give?.rockets) continue;
    // Pareil pour les extras (IEM/ISH/SMB/CL04K) et les mines : counts = total
    // ACHETÉ, jamais décompté à l'utilisation. Le stock réel (u.extras /
    // u.mines, tenu par le serveur) est ajouté plus bas.
    if (found?.item.give?.extras || found?.item.give?.mines) continue;
    // Le P.E.T a sa propre section (niveau/XP) : pas de doublon dans Équipements.
    if (found?.category === "pets" || found?.item.droneDesign) continue;
    if (found && found.category !== "ammo" && found.category !== "ships") {
      let detail = ({ lasers: "Laser", speedGen: "Générateur de vitesse", shieldGen: "Générateur de bouclier", generators: "Générateur", extras: "Extra", rockets: "Roquettes", launchers: "Lance-roquettes", petGears: "Gear P.E.T", petProtocols: "Protocole P.E.T" })[found.category] || "Équipement";
      if (found.item.petProtocol) detail = `Protocole P.E.T · +${Number(found.item.petProtocol.pct) || 0} % ${petProtocolStatLabel(found.item.petProtocol.key)}`;
      if (found.item.petGear) detail = `Gear P.E.T · ${found.item.desc || found.item.name}`;
      const upgradeLevel = isUpgradableItem(found.item) ? itemUpgradeLevel(itemId) : 0;
      equipment.push({
        id: itemId, kind: "equipment", category: found.category, item: found.item,
        name: found.item.name || humanizeInventoryId(itemId), quantity,
        detail, upgradeLevel,
      });
    } else if (!found) {
      resources.set(itemId, { id: itemId, kind: "resource", name: getResourceName(itemId), quantity, detail: "Ressource" });
    }
  }

  // Logfiles : stock de l'arbre pilote (pilotSkills.disks), affiché ici
  // seulement. Hors inventory.counts : jamais proposés à la revente.
  {
    const disks = Math.max(0, Math.floor(Number(u?.pilotSkills?.disks) || 0));
    const logItem = findCatalogItem("logdisk");
    if (disks > 0 && logItem) {
      equipment.push({
        id: "logdisk", kind: "equipment", category: "extras", item: logItem,
        name: logItem.name || "Logfile", quantity: disks,
        detail: "Arbre de compétences pilote · non vendable",
      });
    }
  }

  // Extras en jeu et mines : stock RÉEL restant (diminue à chaque utilisation).
  for (const x of Object.values(EXTRA_TYPES)) {
    const quantity = extraStock(u, x.key);
    const found = catalogEntry(x.id);
    if (!quantity || !found) continue;
    equipment.push({
      id: x.id, kind: "equipment", category: found.category, item: found.item,
      name: found.item.name || x.code, quantity,
      detail: "Extra consommable · 1 utilisation = 1 unité",
    });
  }
  for (const [mineId, rawQuantity] of Object.entries(u?.mines || {})) {
    const quantity = finiteInventoryQuantity(rawQuantity);
    const found = catalogEntry(mineId);
    if (!quantity || !found) continue;
    equipment.push({
      id: mineId, kind: "equipment", category: found.category, item: found.item,
      name: found.item.name || humanizeInventoryId(mineId), quantity,
      detail: "Mine · 1 pose = 1 unité",
    });
  }
  // Clés booty : stock réel u.bootyKeys (1 clé = 1 booty box ouverte).
  for (const bootyKey of Object.values(BOOTY_KEY_TYPES)) {
    const quantity = bootyKeyStock(u, bootyKey.key);
    const found = catalogEntry(bootyKey.id);
    if (!quantity || !found) continue;
    equipment.push({
      id: bootyKey.id, kind: "equipment", category: found.category, item: found.item,
      name: bootyKey.name, quantity,
      detail: bootyKey.desc,
    });
  }
  // Techs (high-tech) : stock u.techs, fabriquées à l'assemblage.
  const techs = Object.values(TECH_TYPES).map(tech => ({
    id: `tech-${tech.key}`, kind: "tech", tech,
    name: tech.name, quantity: Math.max(0, Math.floor(Number(u?.techs?.[tech.key]) || 0)),
    rarityId: tech.rarity, detail: "High-tech · 1 activation = 1 unité",
  })).filter(entry => entry.quantity > 0);

  for (const source of [u?.resources, u?.inventory?.resources]) {
    for (const [resourceId, rawQuantity] of Object.entries(source || {})) {
      const quantity = finiteInventoryQuantity(rawQuantity);
      if (!quantity) continue;
      const existing = resources.get(resourceId);
      resources.set(resourceId, {
        id: resourceId, kind: "resource", name: getResourceName(resourceId),
        quantity: (existing?.quantity || 0) + quantity, detail: "Ressource",
      });
    }
  }

  // Modules strictement identiques (mêmes stats + même historique crédits)
  // groupés en un slot ×n (même clé que la vente : shipModuleGroupKey).
  const moduleGroups = new Map();
  (u?.inventory?.shipModules || []).forEach((module, index) => {
    const compatibleShip = getShipPack(module?.shipId);
    const rarityMeta = moduleRarityMeta(module);
    let key = "";
    try { key = shipModuleGroupKey(module); }
    catch { key = JSON.stringify({ t: module?.type || "", tier: module?.tier || "", ship: module?.shipId || "", b: module?.bonuses || [] }); }
    const existing = moduleGroups.get(key);
    if (existing) {
      existing.quantity += 1;
      return;
    }
    moduleGroups.set(key, {
      id: module?.id || `module-${index}`, kind: "module", module,
      name: `${String(module?.type || "module").toUpperCase()} ${String(module?.tier || "").toUpperCase()}`.trim(), quantity: 1,
      detail: (module?.bonuses || []).map((bonus) => `${formatNumber(bonus?.pct || 0)}% ${formatStatLabel(bonus?.stat)}`).join(" · ") || "Module de vaisseau",
      rarityId: rarityMeta.id,
      searchText: `${module?.shipId || ""} ${compatibleShip?.name || ""} ${getShipFamilyName(moduleFamilyId(module))} ${rarityMeta.name}`,
    });
  });
  const modules = [...moduleGroups.values()];

  const shipGroups = new Map();
  for (const shipId of (u?.inventory?.ships || [])) {
    const key = String(shipId);
    const existing = shipGroups.get(key);
    if (existing) {
      existing.quantity += 1;
      continue;
    }
    const pack = getShipPack(shipId);
    shipGroups.set(key, { id: key, kind: "ship", name: pack?.name || key, quantity: 1, detail: "Vaisseau possédé" });
  }
  const ships = [...shipGroups.values()];

  const shipDesignGroups = new Map();
  for (const shipId of (u?.inventory?.shipDesigns || [])) {
    const key = String(shipId);
    const existing = shipDesignGroups.get(key);
    if (existing) {
      existing.quantity += 1;
      continue;
    }
    const pack = getShipPack(shipId);
    const baseId = getShipDesignBaseId(shipId) || shipId;
    const baseName = getShipPack(baseId)?.name || baseId;
    shipDesignGroups.set(key, {
      id: key, kind: "shipDesign", name: pack?.name || key, quantity: 1,
      detail: `Design de ${baseName}`,
    });
  }
  const shipDesigns = [...shipDesignGroups.values()];

  const drones = (u?.drones?.items || []).map((drone, index) => ({
    id: drone.id || `drone-${index}`,
    kind: "drone",
    drone,
    name: `${DRONE_TYPES[drone.type]?.name || "Drone"} ${index + 1}`,
    quantity: 1,
    detail: `Niveau ${drone.level || 1} · ${formatNumber(Math.floor(Number(drone.exp) || 0))} XP`,
  }));

  const storedDesigns = Array.isArray(u?.drones?.designs) ? u.drones.designs : [];
  const equippedDesigns = (u?.drones?.items || []).flatMap(drone => {
    if (drone?.fitsByHangar && typeof drone.fitsByHangar === "object" && !Array.isArray(drone.fitsByHangar)) {
      return Object.values(drone.fitsByHangar).flatMap(perHangar => [perHangar?.["1"]?.ability, perHangar?.["2"]?.ability]);
    }
    return [drone?.fits?.["1"]?.ability, drone?.fits?.["2"]?.ability, drone?.fit?.ability];
  }).filter(Boolean);
  const ownedDesigns = Object.entries(u?.inventory?.counts || {}).flatMap(([id, quantity]) => {
    const selected = getDroneDesign(id);
    return selected && Number(quantity) > 0 ? [{ ...selected, id: selected.itemId, quantity: Number(quantity) }] : [];
  });
  const designs = [...ownedDesigns, ...storedDesigns.filter(value => !getDroneDesign(value)), ...equippedDesigns.filter(value => !getDroneDesign(value))].map((design, index) => {
    const value = typeof design === "string" ? { id: design, name: design } : (design || {});
    return {
      id: value.id || `drone-design-${index}`,
      kind: "droneDesign",
      design: value,
      name: value.name || humanizeInventoryId(value.id || "Design de drone"),
      quantity: value.quantity || 1,
      detail: "Design de drone",
    };
  });
  const droneFormations = (u?.drones?.formations || []).filter(id => id !== "standard").map(id => {
    const formation = DRONE_FORMATIONS.find(entry => entry.id === id);
    return {
      id: `formation-${id}`,
      kind: "droneFormation",
      formation,
      name: formation?.name || humanizeInventoryId(id),
      quantity: 1,
      detail: "Formation de drones possédée",
    };
  });

  const pets = u?.pet?.owned === true ? [{
    id: "pet_niveau1",
    kind: "pet",
    pet: u.pet,
    name: "P.E.T",
    quantity: 1,
    detail: `Niveau ${Math.max(0, Number(u.pet.level) || 0)} · ${formatNumber(Math.floor(Number(u.pet.exp) || 0))} XP · ${getPetLevelBonus(Math.max(0, Number(u.pet.level) || 0))}`,
  }] : [];

  return [
    { id: "ammo", title: "Munitions lasers", items: ammoItems },
    { id: "equipment", title: "Équipements", items: equipment },
    { id: "techs", title: "Technologies (high-tech)", items: techs },
    { id: "modules", title: "Modules de vaisseau", items: modules },
    { id: "ships", title: "Vaisseaux", items: ships },
    { id: "ship-designs", title: "Designs de vaisseaux", items: shipDesigns },
    { id: "drones", title: "Drones", items: drones },
    { id: "pets", title: "P.E.T", items: pets },
    { id: "drone-designs", title: "Designs de drones", items: designs },
    { id: "drone-formations", title: "Formations de drones", items: droneFormations },
    { id: "resources", title: "Ressources", items: [...resources.values()] },
  ];
}

function inventoryItemIcon(entry) {
  if (entry.kind === "ship") return shipPreviewSrc(entry.id);
  if (entry.kind === "shipDesign") return shipPreviewSrc(entry.id);
  if (entry.kind === "drone") {
    const h = (user?.hangars || []).find((x) => x?.active) || user?.hangars?.[0];
    return getDroneShopStillPath(entry.drone?.type, getDroneCosmeticForHangar(entry.drone, h?.id, h?.activeConfig) || entry.drone?.fit?.ability);
  }
  if (entry.kind === "pet") return getPetSpritePath(entry.pet, 21);
  if (entry.kind === "droneDesign") return entry.design?.icon || FALLBACK_ICON;
  if (entry.kind === "droneFormation") return entry.formation?.icon || FALLBACK_ICON;
  if (entry.kind === "module") return moduleIconSrc(entry.module?.type, entry.module?.tier, entry.module?.familyId);
  if (entry.kind === "equipment") return iconForItem(entry.item, entry.category);
  if (entry.kind === "tech") return entry.tech?.art || entry.tech?.icon || FALLBACK_ICON;
  if (entry.kind === "ammo") {
    const ammoId = entry.id === "sab" ? "ammo_sab" : `ammo_${String(entry.id).toLowerCase()}`;
    return ITEM_ICONS[ammoId] || FALLBACK_ICONS.ammo;
  }
  // Ressources : icône définie (dont 1re frame du sprite pour les box
  // d'assemblage), sinon fallback générique — jamais le "!" par défaut.
  if (entry.kind === "resource") return getResourceIcon(entry.id) || FALLBACK_ICON;
  return FALLBACK_ICON;
}

function inventoryTooltipText(entry) {
  if (entry.kind === "tech") {
    return [entry.name, entry.rarity ? `Rareté : ${entry.rarity.name}` : "", entry.tech?.desc || "",
      `Quantité possédée : ${inventoryQuantityLabel(entry.quantity)}`, entry.detail].filter(Boolean).join("\n");
  }
  const lines = [entry.name];
  if (entry.rarity) lines.push(`Rareté : ${entry.rarity.name}`);
  if (entry.kind === "ammo") {
    const rocket = getRocketType(entry.id);
    if (rocket) {
      lines.push(rocketDescription(rocket));
    } else if (AMMO?.[entry.id]) {
      lines.push(ammoDescription(entry.id));
    }
    lines.push(`Quantité possédée : ${inventoryQuantityLabel(entry.quantity)}`);
  } else if (entry.kind === "equipment") {
    const module = entry.item?.module || {};
    // Stats de l'exemplaire (niveau d'amélioration inclus).
    // Un laser peut avoir plusieurs lignes (vs NPC, overdrive...) : toutes suivent le niveau.
    for (const l of upgradedStatLines(entry.item, entry.upgradeLevel || 1)) {
      const plus = l.plus || module.type !== "laser" ? "+" : "";
      lines.push(`${l.label} : ${plus}${formatNumber(l.value)}${l.max != null ? ` – ${formatNumber(l.max)}` : ""}`);
    }
    if (module.key) lines.push(`Effet : ${humanizeInventoryId(module.key)}`);
    if (entry.item?.desc && !entry.item?.petGear) lines.push(entry.item.desc);
    if (entry.item?.petProtocol) lines.push(`Bonus : +${Number(entry.item.petProtocol.pct) || 0} % ${petProtocolStatLabel(entry.item.petProtocol.key)} (équipé sur le P.E.T)`);
    if (entry.item?.petGear && entry.item.desc) lines.push(entry.item.desc);
    lines.push(entry.detail);
    if (entry.upgradeLevel > 0) lines.push(`lvl.${entry.upgradeLevel}${entry.upgradeLevel > 1 ? ` (+${upgradeBonusPct(entry.upgradeLevel)} %)` : ""}`);
  } else if (entry.kind === "ship") {
    const pack = getShipPack(entry.id);
    if (pack) {
      lines.push(`Points de vie : ${formatNumber(pack.hp || 0)}`);
      lines.push(`Vitesse : ${formatNumber(pack.speed || 0)}`);
      lines.push(`Slots : ${formatNumber(pack.slots?.lasers || 0)} lasers · ${formatNumber(pack.slots?.gens || 0)} générateurs · ${formatNumber(pack.slots?.extras || 0)} extras`);
    }
  } else if (entry.kind === "shipDesign") {
    lines.push(`Vaisseau de base : ${entry.detail.replace("Design de ", "")}`);
    const pack = getShipPack(entry.id);
    if (pack) {
      lines.push(`Points de vie : ${formatNumber(pack.hp || 0)}`);
      lines.push(`Vitesse : ${formatNumber(pack.speed || 0)}`);
      lines.push(`Slots : ${formatNumber(pack.slots?.lasers || 0)} lasers · ${formatNumber(pack.slots?.gens || 0)} générateurs · ${formatNumber(pack.slots?.extras || 0)} extras`);
    }
  } else if (entry.kind === "drone") {
    lines.push(entry.detail);
    lines.push("2 emplacements d'équipement");
  } else if (entry.kind === "pet") {
    lines.push(entry.detail);
    const petSlots = getPetSlots(Math.max(0, Number(entry.pet?.level) || 0));
    lines.push(`Emplacements : ${petSlots.lasers} lasers · ${petSlots.generators} générateurs · ${petSlots.gears} gears · ${petSlots.protocols} protocoles`);
    lines.push("Équipement exclusif par vaisseau et par config 1/2");
    lines.push("Gagne 5 % de ton XP");
  } else if (entry.kind === "droneDesign") {
    lines.push(entry.detail);
  } else if (entry.kind === "droneFormation") {
    lines.push(entry.formation?.description || entry.detail);
  } else if (entry.kind === "module") {
    if (entry.module?.shipId) {
      const rarityMeta = moduleRarityMeta(entry.module);
      lines.push(`Famille : ${getShipFamilyName(moduleFamilyId(entry.module))} (${rarityMeta.name})`);
      lines.push(`Vaisseau : ${getShipPack(entry.module.shipId)?.name || entry.module.shipId}`);
    }
    if (entry.detail) lines.push(entry.detail);
  } else {
    if (entry.detail) lines.push(entry.detail);
    lines.push(`Quantité : ${entry.quantityLabel || inventoryQuantityLabel(entry.quantity)}`);
  }
  return lines.filter(Boolean).join("\n");
}

// Infobulle riche des modules (inventaire) : texte plus gros, bonus
// positifs en vert et malus en rouge, un par ligne.
function inventoryModuleTooltipHtml(entry) {
  const module = entry?.module || {};
  const parts = [];
  parts.push(`<div class="ttModName">${escapeHtml(entry?.name || "Module")}</div>`);
  if (module.shipId) {
    const rarityMeta = moduleRarityMeta(module);
    parts.push(`<div class="ttModLine">Famille : ${escapeHtml(getShipFamilyName(moduleFamilyId(module)))} (${escapeHtml(rarityMeta.name)})</div>`);
    parts.push(`<div class="ttModLine">Vaisseau : ${escapeHtml(getShipPack(module.shipId)?.name || module.shipId)}</div>`);
  }
  for (const bonus of (module.bonuses || [])) {
    const pct = Number(bonus?.pct || 0);
    const sign = pct > 0 ? "+" : "";
    const cls = pct > 0 ? "ttModPos" : pct < 0 ? "ttModNeg" : "ttModLine";
    parts.push(`<div class="${cls}">${escapeHtml(`${sign}${formatNumber(pct)}% ${formatStatLabel(bonus?.stat)}`)}</div>`);
  }
  return parts.join("");
}

// Carte module à taille fixe (inventaire) : icône module + image vaisseau
// + stats en colonne (vert bonus / rouge malus). Sans nom, rareté ni texte
// vaisseau (détails dans l'infobulle). Utilisée par l'Espace pilote et la
// fenêtre Inventaire en jeu (même rendu, pas un carré).
function inventoryModuleCardHtml(entry) {
  const module = entry?.module || {};
  const bonuses = Array.isArray(module?.bonuses) ? module.bonuses : [];
  const stats = bonuses.length ? bonuses.map((bonus) => {
    const pct = Number(bonus?.pct || 0);
    const sign = pct > 0 ? "+" : "";
    const cls = pct > 0 ? "invModPos" : pct < 0 ? "invModNeg" : "invModLine";
    return `<span class="${cls}">${escapeHtml(`${sign}${formatNumber(pct)}% ${formatStatLabel(bonus?.stat)}`)}</span>`;
  }).join("") : `<span class="invModLine">Aucun bonus</span>`;
  return `<img class="invModIcon" src="${escapeHtml(moduleIconSrc(module?.type, module?.tier, module?.familyId))}" alt="" />`
    + `<img class="invModShip" src="${escapeHtml(shipPreviewSrc(module?.shipId))}" alt="" />`
    + `<span class="invModStats">${stats}</span>`;
}

// Infobulle riche des munitions (inventaire) : nom en gros centré,
// quantité centrée juste en dessous, puis description une phrase par ligne.
function inventoryAmmoTooltipHtml(entry) {
  const rocket = getRocketType(entry?.id);
  const desc = rocket
    ? rocketDescription(rocket)
    : (AMMO?.[entry?.id] ? ammoDescription(entry.id) : "");
  const parts = [
    `<div class="ttAmmoName">${escapeHtml(entry?.name || "Munition")}</div>`,
    `<div class="ttAmmoQty">${escapeHtml(inventoryQuantityLabel(entry?.quantity))}</div>`,
  ];
  for (const sentence of String(desc).split("\n")) {
    const text = sentence.trim();
    if (text) parts.push(`<div class="ttAmmoDesc">${escapeHtml(text)}</div>`);
  }
  return parts.join("");
}

// Encode un fragment HTML pour un attribut data-* : les textes sont déjà
// échappés en amont (entités présentes), on ne protège que les guillemets.
function htmlForDataAttr(html) {
  return String(html || "").replace(/"/g, "&quot;");
}

function inventoryEntryRarity(entry) {
  if (entry.rarityId) return ITEM_RARITIES[entry.rarityId] || ITEM_RARITIES.common;

  let item = null;
  if (entry.kind === "ship") {
    item = (CATALOG?.ships || []).find((x) => x?.ship?.id === String(entry.id));
  } else if (entry.kind === "ammo") {
    item = findCatalogItem(`ammo_${String(entry.id).toLowerCase()}`);
  } else if (entry.kind === "equipment") {
    item = findCatalogItem(String(entry.id));
  } else if (entry.kind === "drone") {
    item = (CATALOG?.drones || []).find((x) => x?.drone?.type === entry.drone?.type);
  } else if (entry.kind === "pet") {
    item = (CATALOG?.pets || []).find((x) => x?.id === "pet_niveau1");
  } else if (entry.kind === "droneFormation") {
    item = (CATALOG?.formations || []).find((x) => x?.formation?.id === entry.formation?.id);
  }

  if (item) return ITEM_RARITIES[rarityForCatalogItem(item)] || ITEM_RARITIES.common;
  return getItemRarity(entry.id);
}

let lastInventorySignature = "";
let inventoryPageIndex = 0;
let inventoryPager = null;
function renderInventory(u) {
  return measureGameTask("ui.renderInventory", () => renderInventoryMeasured(u));
}

function renderInventoryMeasured(u) {
  if (!u || !inventorySections) return;
  const sections = buildInventorySections(u);
  const signature = JSON.stringify([inventoryQuery, inventoryPageIndex, sections]);
  if (signature === lastInventorySignature) return;
  lastInventorySignature = signature;

  const query = inventoryQuery.trim().toLocaleLowerCase("fr");
  const matching = sections.map(section => ({ ...section, items: section.items.filter(entry =>
    !query || `${entry.name} ${entry.detail} ${entry.id} ${entry.searchText || ""}`.toLocaleLowerCase("fr").includes(query)) }));
  const result = inventoryPage(matching, inventoryPageIndex);
  inventoryPageIndex = result.page;
  const { slots } = result;
  inventorySections.dataset.totalSlots = String(result.total);
  if (!inventoryPager) {
    inventoryPager = document.createElement("nav");
    inventoryPager.className = "inventoryPager";
    inventoryPager.setAttribute("aria-label", "Pages de l'inventaire");
    inventorySections.before(inventoryPager);
    inventoryPager.addEventListener("click", event => {
      const button = event.target.closest("[data-inventory-page]");
      if (!button || button.disabled) return;
      inventoryPageIndex += Number(button.dataset.inventoryPage);
      renderInventory(user);
      inventorySections.scrollTop = 0;
    });
  }
  inventoryPager.innerHTML = `<button data-inventory-page="-1" ${result.page === 0 ? "disabled" : ""}>Précédent</button>
    <span role="status">Page ${result.page + 1} / ${result.pages} – ${formatNumber(result.total)} emplacements</span>
    <button data-inventory-page="1" ${result.page + 1 === result.pages ? "disabled" : ""}>Suivant</button>`;
  inventoryTooltip?.classList.remove("visible");
  inventorySections.innerHTML = slots.length ? slots.map((entry) => {
      const stacked = entry.stacked !== false && !["drone", "pet", "droneDesign", "droneFormation"].includes(entry.kind);
      const quantity = entry.quantityLabel || inventoryQuantityLabel(entry.quantity);
      const rarity = inventoryEntryRarity(entry);
      entry.rarity = rarity;
      const isMod = entry.kind === "module";
      const isAmmo = entry.kind === "ammo";
      const richTip = isMod
        ? htmlForDataAttr(inventoryModuleTooltipHtml(entry))
        : isAmmo ? htmlForDataAttr(inventoryAmmoTooltipHtml(entry)) : "";
      return `<article class="inventorySlot rarity-${escapeHtml(rarity.id)}${isMod ? " is-module" : ""}" data-rarity="${escapeHtml(rarity.id)}" data-kind="${escapeHtml(entry.kind)}" data-tooltip="${escapeHtml(inventoryTooltipText(entry))}"${richTip ? ` data-tooltip-html="${richTip}"` : ""} tabindex="0" aria-label="${escapeHtml(inventoryTooltipText(entry).replace(/\n/g, ". "))}">
        ${isMod ? inventoryModuleCardHtml(entry) : `<img src="${escapeHtml(inventoryItemIcon(entry))}" alt="" />`}
        ${entry.upgradeLevel > 1 ? `<span class="upgLvlBadge${entry.upgradeLevel >= UPGRADE_MAX_LEVEL ? " isMax" : ""}">LVL.${entry.upgradeLevel}</span>` : ""}
        ${stacked ? `<span class="inventorySlotQuantity">${escapeHtml(quantity)}</span>` : ""}
      </article>`;
    }).join("") : `<div class="inventoryEmpty">${query ? "Aucun résultat." : "Aucun élément possédé."}</div>`;
}

function renderNpcStats(u) {
  if (!u) return;
  const kills = u.stats?.npcKills || {};

  const experience = Math.max(0, Number(u.stats?.exp || 0));
  const honor = Number(u.stats?.honor || 0);
  const rankPoints = calculateRankPoints(u.stats);
  const rank = getRankInfo(rankPoints, honor);
  const previousRank = rank.index > 0 ? PILOT_RANKS[rank.index - 1] : null;
  if (npcRankExp) npcRankExp.textContent = formatNumber(experience);
  if (npcRankExpCalc) npcRankExpCalc.textContent = `${formatNumber(experience)} ÷ 100 000 = ${formatNumber(Math.floor(experience / 100000))}`;
  if (npcRankHonor) npcRankHonor.textContent = formatNumber(honor);
  if (npcRankHonorCalc) npcRankHonorCalc.textContent = `${formatNumber(Math.max(0, honor))} ÷ 100 = ${formatNumber(Math.floor(Math.max(0, honor) / 100))}`;
  if (npcRankImage) npcRankImage.src = rank.imagePath;
  if (npcPreviousRankImage) {
    npcPreviousRankImage.hidden = !previousRank;
    npcPreviousRankImage.src = previousRank ? `ASSETS/RANKS/${previousRank.image.replace(/^[^.]+/, name => name.toUpperCase())}` : "";
  }
  if (npcPreviousRankName) npcPreviousRankName.textContent = previousRank?.name || "Aucun";
  if (npcPreviousRankPoints) npcPreviousRankPoints.textContent = previousRank ? `Seuil ${formatNumber(previousRank.points)}` : "Grade minimum";
  if (npcRankPoints) npcRankPoints.textContent = formatNumber(rankPoints);
  if (npcRankName) npcRankName.textContent = rank.name;
  if (npcNextRankImage) {
    npcNextRankImage.hidden = !rank.next;
    npcNextRankImage.src = rank.next ? `ASSETS/RANKS/${rank.next.image.replace(/^[^.]+/, name => name.toUpperCase())}` : "";
  }
  if (npcNextRankPoints) npcNextRankPoints.textContent = rank.next ? `${formatNumber(Math.max(0, rank.next.points - rankPoints))} points requis` : "Maximum";
  if (npcNextRankName) npcNextRankName.textContent = rank.next?.name || "Grade maximal atteint";

  const npcRows = Object.entries(NPC_TYPES)
      .filter(([type]) => !type.startsWith("npc_Jpc_")) // bots JPC exclus
      .map(([type, npc]) => {
        const count = Math.max(0, Number(kills[type] || 0));
        const creditsEach = Math.max(0, Number(npc.value || 0));
        const expEach = getNpcExperienceReward({ type, value: creditsEach }, npc);
        const honorEach = getNpcHonorReward({ type, value: creditsEach }, { ...npc, type });
        const exp = count * expEach;
        const gainedHonor = count * honorEach;
        return {
          name: npc.name || type,
          count,
          exp,
          honor: gainedHonor,
          credits: count * creditsEach,
          rankPoints: calculateRankPoints({ exp, honor: gainedHonor }),
        };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  if (npcKillList) {
    const rows = npcRows
      .map(item => `<div class="npcRewardRow"><span class="npcRewardName">${escapeHtml(item.name)}</span><strong>${formatNumber(item.count)}</strong><span>${formatNumber(item.exp)}</span><span>${formatNumber(item.honor)}</span><span>${formatNumber(item.credits)}</span><span>${formatNumber(item.rankPoints)}</span></div>`)
      .join("");
    npcKillList.innerHTML = rows;
  }

  if (npcRewardTotals) {
    const totals = npcRows.reduce((result, item) => {
      result.count += item.count;
      result.exp += item.exp;
      result.honor += item.honor;
      result.credits += item.credits;
      return result;
    }, { count: 0, exp: 0, honor: 0, credits: 0 });
    const rankPoints = calculateRankPoints(totals);
    npcRewardTotals.innerHTML = `<div class="npcRewardRow npcTotalRewardRow"><span class="npcRewardName">Total des destructions</span><strong>${formatNumber(totals.count)}</strong><span>${formatNumber(totals.exp)}</span><span>${formatNumber(totals.honor)}</span><span>${formatNumber(totals.credits)}</span><span>${formatNumber(rankPoints)}</span></div>`;
  }

  if (missionRewardSummary) {
    const completedIds = new Set(Array.isArray(u.quests?.completed) ? u.quests.completed : []);
    const completed = QUEST_DEFINITIONS.filter(quest => completedIds.has(quest.id));
    const totals = completed.reduce((result, quest) => {
      result.credits += Math.max(0, Number(quest.reward?.credits || 0));
      result.exp += getQuestExperienceReward(quest);
      result.honor += getQuestHonorReward(quest);
      return result;
    }, { credits: 0, exp: 0, honor: 0 });
    const missionRankPoints = calculateRankPoints(totals);
    missionRewardSummary.innerHTML = `<div class="npcRewardRow missionRewardRow"><span class="npcRewardName">Missions effectuées</span><strong>${formatNumber(completed.length)}</strong><span>${formatNumber(totals.exp)}</span><span>${formatNumber(totals.honor)}</span><span>${formatNumber(totals.credits)}</span><span>${formatNumber(missionRankPoints)}</span></div>`;
  }

  renderPvpRow(u);
}

// Tableau Destruction Joueurs : une ligne par vaisseau (designs regroupés
// sur leur base), comme le tableau NPC. Serveur (pvp_ship_kills) puis zéros
// si hors ligne / invité. Les kills sans vaisseau connu (anciens kills,
// shipId vide) sont regroupés sur une ligne "Vaisseau inconnu" pour que le
// tableau corresponde toujours au total.
async function renderPvpRow(u) {
  if (!pvpKillList) return;
  const paintShips = (ships = {}, agg = null) => {
    const petKills = Math.max(0, Math.floor(Number(agg?.petKills) || 0));
    const rows = getShipFamilyIds()
      .map((id) => {
        const s = ships[String(id || "").toLowerCase()] || { kills: 0, xp: 0, honneur: 0 };
        const kills = Math.max(0, Math.floor(Number(s.kills) || 0));
        const xp = Math.max(0, Math.floor(Number(s.xp) || 0));
        const honor = Math.max(0, Math.floor(Number(s.honneur) || 0));
        return {
          name: String(getShipFamilyName(id) || id),
          count: kills,
          exp: xp,
          honor,
          rankPoints: calculateRankPoints({ exp: xp, honor }),
        };
      });
    if (agg) {
      const famKills = rows.reduce((t, r) => t + r.count, 0);
      const famXp = rows.reduce((t, r) => t + r.exp, 0);
      const famHonor = rows.reduce((t, r) => t + r.honor, 0);
      const dk = Math.max(0, Math.floor(Number(agg.kills) || 0) - famKills);
      const dx = Math.max(0, Math.floor(Number(agg.xp) || 0) - famXp);
      const dh = Math.max(0, Math.floor(Number(agg.honneur) || 0) - famHonor);
      if (dk > 0 || dx > 0 || dh > 0) {
        rows.push({
          name: "Vaisseau inconnu",
          count: dk,
          exp: dx,
          honor: dh,
          rankPoints: calculateRankPoints({ exp: dx, honor: dh }),
        });
      }
    }
    rows.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "fr"));
    const petRow = `<div class="npcRewardRow"><span class="npcRewardName">PET</span><strong>${formatNumber(petKills)}</strong><span>—</span><span>—</span><span>—</span><span>—</span></div>`;
    pvpKillList.innerHTML = petRow + rows
      .map((item) => `<div class="npcRewardRow"><span class="npcRewardName">${escapeHtml(item.name)}</span><strong>${formatNumber(item.count)}</strong><span>${formatNumber(item.exp)}</span><span>${formatNumber(item.honor)}</span><span>—</span><span>${formatNumber(item.rankPoints)}</span></div>`)
      .join("");
  };
  paintShips({});
  if (pvpRewardTotals) pvpRewardTotals.innerHTML = "";
  try {
    const token = String(localStorage.getItem("orbit_token") || "");
    if (!token) return;
    const res = await fetch("/api/pvp/me", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    const out = await res.json().catch(() => ({}));
    if (out && out.ok === true && out.ships && typeof out.ships === "object") paintShips(out.ships, out);
    if (out && out.ok === true && pvpRewardTotals) {
      const kills = Math.max(0, Math.floor(Number(out.kills) || 0));
      const xp = Math.max(0, Math.floor(Number(out.xp) || 0));
      const honor = Math.max(0, Math.floor(Number(out.honneur) || 0));
      const pts = calculateRankPoints({ exp: xp, honor });
      pvpRewardTotals.innerHTML = `<div class="npcRewardRow npcTotalRewardRow"><span class="npcRewardName">Total des destructions</span><strong>${formatNumber(kills)}</strong><span>${formatNumber(xp)}</span><span>${formatNumber(honor)}</span><span>—</span><span>${formatNumber(pts)}</span></div>`;
    }
  } catch {}
}

function renderAccount(u) {
  if (!u) return;

  if (accountPseudoStatus) accountPseudoStatus.textContent = `Pseudo actuel : ${u.pseudo}`;
  if (accountPseudo && document.activeElement !== accountPseudo) accountPseudo.value = String(u.pseudo || "");

  const petPseudo = String(u?.pet?.pseudo || "REX");
  const petOwnedForAccount = u?.pet?.owned === true;
  if (accountPetPseudoStatus) accountPetPseudoStatus.textContent = petOwnedForAccount ? `Pseudo actuel : ${petPseudo}` : "P.E.T non possédé";
  if (accountPetPseudo && document.activeElement !== accountPetPseudo) accountPetPseudo.value = petOwnedForAccount ? petPseudo : "";
  if (btnSavePetPseudo) btnSavePetPseudo.disabled = !petOwnedForAccount;

  const linkedEmail = String(u.email || "").endsWith("@local") ? "" : String(u.email || "");
  if (accountEmailStatus) {
    accountEmailStatus.textContent = linkedEmail ? `Adresse liée : ${linkedEmail}` : "Aucune adresse email liée";
  }
  // Champs vides : l'ancienne adresse doit être retapée (pas pré-remplie).
  // Sans adresse liée, il n'y a pas d'ancienne adresse à confirmer.
  if (accountEmailOldField) accountEmailOldField.hidden = !linkedEmail;
  if (btnSaveEmail) btnSaveEmail.textContent = linkedEmail ? "Changer d'adresse email" : "Lier cette adresse";
  paintAccountIdentity();
  refreshAccountIdentity();
  const faction = getFaction(u.faction);
  if (accountFactionStatus) accountFactionStatus.textContent = `Firme actuelle : ${faction.shortName}`;
  if (accountFaction) {
    accountFaction.innerHTML = Object.values(FACTIONS)
      .map(item => `<option value="${item.id}">${item.shortName} — ${item.name}</option>`)
      .join("");
    accountFaction.value = faction.id;
  }
}

// Délais de renommage (horloge serveur) et changement d'email en attente,
// relus à l'ouverture de l'onglet Compte et après chaque modification.
let accountIdentity = { pseudoNextAt: 0, petPseudoNextAt: 0, emailPending: "" };
let accountIdentityFetchedAt = 0;
function formatWait(ms) {
  const totalMin = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(totalMin / 60), minutes = totalMin % 60;
  return hours > 0 ? `${hours} h ${String(minutes).padStart(2, "0")}` : `${minutes} min`;
}
function paintCooldown(el, button, nextAt, label) {
  const left = Number(nextAt || 0) - Date.now();
  if (el) {
    el.hidden = !(left > 0);
    el.textContent = left > 0 ? `Prochain changement ${label} dans ${formatWait(left)}.` : "";
  }
  if (button && left > 0) button.disabled = true;
}
function paintAccountIdentity() {
  if (btnSavePseudo) btnSavePseudo.disabled = false;
  paintCooldown(accountPseudoCooldown, btnSavePseudo, accountIdentity.pseudoNextAt, "de pseudo");
  if (btnSavePetPseudo) btnSavePetPseudo.disabled = user?.pet?.owned !== true;
  paintCooldown(accountPetPseudoCooldown, btnSavePetPseudo, accountIdentity.petPseudoNextAt, "du pseudo du P.E.T");
  if (accountEmailPending) {
    accountEmailPending.hidden = !accountIdentity.emailPending;
    accountEmailPending.textContent = accountIdentity.emailPending
      ? `Changement vers ${accountIdentity.emailPending} en attente de confirmation par email.` : "";
  }
}
async function refreshAccountIdentity(force = false) {
  if (!netActive() || (!force && Date.now() - accountIdentityFetchedAt < 5000)) return;
  accountIdentityFetchedAt = Date.now();
  const out = await apiAccountStatus();
  if (!out?.ok) return;
  accountIdentity = { pseudoNextAt: Number(out.pseudoNextAt) || 0, petPseudoNextAt: Number(out.petPseudoNextAt) || 0,
    emailPending: String(out.emailPending || "") };
  paintAccountIdentity();
}
setInterval(() => { if (settingsAccountVisible()) paintAccountIdentity(); }, 30_000);

function wireAccountSettingsOnce() {
  const needServer = () => { setMsg("Connexion au serveur requise.", false); };

  btnSavePseudo?.addEventListener("click", async () => {
    if (!netActive()) return needServer();
    const pseudo = accountPseudo?.value.trim() || "";
    const currentPassword = pseudoCurrentPassword?.value || "";
    // Le serveur revérifie tout (délai, doublon) ; ce contrôle évite juste
    // de demander le mot de passe pour un pseudo déjà pris.
    try {
      const check = await apiPseudoFree(pseudo);
      if (check?.ok && check.yours) return setMsg("C'est déjà ton pseudo.", false);
      if (check?.ok && check.free === false) return setMsg("Ce pseudo est déjà utilisé par un autre pilote.", false);
    } catch {}
    const out = await apiAccountIdentity("pseudo", pseudo, currentPassword);
    if (out?.nextAt) accountIdentity.pseudoNextAt = Number(out.nextAt) || 0;
    paintAccountIdentity();
    if (!out?.ok) return out?.silent ? undefined : setMsg(out?.error || "Impossible de changer le pseudo.", false);

    if (pseudoCurrentPassword) pseudoCurrentPassword.value = "";
    user = getCurrentUserFull();
    renderHeader(user);
    renderStats(user);
    setMsg("Pseudo modifié avec succès.", true);
  });

  btnSavePetPseudo?.addEventListener("click", () => {
    if (!netActive()) return needServer();
    const pseudo = accountPetPseudo?.value.trim() || "";
    if (!user?.pet || user.pet.owned !== true) return setMsg("P.E.T non possédé.", false);
    showConfirm(
      "Renommer le REX",
      `Renommer ton REX en "${pseudo}" coûtera 1 000 000 crédits. Prochain renommage possible dans 24 h.`,
      async () => {
        const out = await apiAccountIdentity("pet-pseudo", pseudo, "");
        if (out?.nextAt) accountIdentity.petPseudoNextAt = Number(out.nextAt) || 0;
        paintAccountIdentity();
        if (!out?.ok) return out?.silent ? undefined : setMsg(out?.error || "Impossible de renommer le REX.", false);
        user = getCurrentUserFull();
        renderHeader(user);
        renderStats(user);
        renderAccount(user);
        syncGameCredits();
        setMsg(`REX renommé en "${user?.pet?.pseudo}". Coût : 1 000 000 crédits.`, true);
      },
    );
  });

  btnSaveEmail?.addEventListener("click", async () => {
    if (!netActive()) return needServer();
    const oldEmail = accountEmailOld?.value.trim() || "";
    const email = accountEmail?.value.trim() || "";
    const currentPassword = emailCurrentPassword?.value || "";
    if (accountEmailOldField && !accountEmailOldField.hidden && !oldEmail) return setMsg("Entre ton ancienne adresse email.", false);
    if (!email) return setMsg("Entre la nouvelle adresse email.", false);
    const out = await apiAccountIdentity("email", email, currentPassword, { oldEmail });
    if (!out?.ok) return out?.silent ? undefined : setMsg(out?.error || "Impossible de modifier l'adresse email.", false);

    for (const field of [accountEmailOld, accountEmail, emailCurrentPassword]) if (field) field.value = "";
    refreshAccountIdentity(true);
    setMsg(out.message || "Email de confirmation envoyé.", true);
  });

  btnChangePassword?.addEventListener("click", async () => {
    if (!netActive()) return needServer();
    btnChangePassword.disabled = true;
    try {
      const out = await apiAccountIdentity("password", "", "");
      if (!out?.ok) return out?.silent ? undefined : setMsg(out?.error || "Impossible d'envoyer le lien.", false);
      setMsg(out.message || "Lien de changement envoyé par email.", true);
    } finally {
      btnChangePassword.disabled = false;
    }
  });
  btnChangeFaction?.addEventListener("click", () => {
    if (btnChangeFaction.dataset.confirmed !== "yes") {
      const selected = getFaction(accountFaction?.value);
      showConfirm(
        "Confirmer le changement de firme",
        `Rejoindre ${selected.shortName} coûtera 50 000 000 crédits, 50 % de ton honneur actuel et annulera toutes tes quêtes en cours. Cette opération est immédiate.`,
        () => {
          btnChangeFaction.dataset.confirmed = "yes";
          btnChangeFaction.click();
          delete btnChangeFaction.dataset.confirmed;
        },
      );
      return;
    }
    const out = changeCurrentUserFaction(accountFaction?.value);
    if (!out?.ok) {
      showToast(out?.error || "Impossible de changer de firme.", "error");
      return;
    }
    user = getCurrentUserFull();
    renderHeader(user);
    renderStats(user);
    showToast(`Transfert vers ${out.faction.shortName} effectué. Honneur perdu : ${formatNumber(out.honorLost)}.`, "success");
    setTimeout(() => {
      const url = new URL(location.href);
      url.searchParams.set("map", `${out.faction.sector}-1`);
      url.searchParams.delete("spawn");
      location.href = url.toString();
    }, 700);
    setMsg(`Firme changée : ${out.faction.shortName}. Coût : 50 000 000 crédits, ${formatNumber(out.honorLost)} honneur et quêtes en cours annulées.`, true);
  });
}

// -------------------- Design dropdown (liste référencée, max 10 items visibles) --------------------
let hangarDesignPanel = null;
let hangarDesignPanelCleanup = null;

function closeHangarDesignPanel() {
  if (hangarDesignPanelCleanup) hangarDesignPanelCleanup();
  hangarDesignPanelCleanup = null;
  if (hangarDesignPanel) {
    hangarDesignPanel.remove();
    hangarDesignPanel = null;
  }
}

function openHangarDesignPanel(triggerEl, hangarId, options, currentId) {
  closeHangarDesignPanel();

  // Uniquement les designs possédés (la base l'est toujours).
  const owned = options.filter((o) => !o.locked);
  const panel = document.createElement("div");
  panel.className = "hangarDesignPanel asImages";
  for (const opt of owned) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "hangarDesignImageOption" + (opt.id === currentId ? " selected" : "");
    btn.title = opt.label;
    btn.innerHTML = `<img src="${escapeHtml(opt.icon || "")}" alt="${escapeHtml(opt.label)}" />`;
    btn.addEventListener("click", () => {
      closeHangarDesignPanel();
      applyHangarDesign(hangarId, opt.id);
    });
    panel.appendChild(btn);
  }

  document.body.appendChild(panel);
  hangarDesignPanel = panel;

  const rect = triggerEl.getBoundingClientRect();
  // Menu auto-adaptatif : colonnes et largeur selon le nombre de designs.
  const CARD = 88, GAP = 8, PAD = 20;
  const cols = Math.min(4, Math.max(1, owned.length));
  panel.style.gridTemplateColumns = `repeat(${cols}, ${CARD}px)`;
  const width = Math.min(cols * CARD + (cols - 1) * GAP + PAD, window.innerWidth - 16);
  panel.style.width = `${width}px`;
  panel.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;

  const maxH = 2 * CARD + GAP + PAD;
  const below = window.innerHeight - rect.bottom - 6;
  const top = below >= maxH ? rect.bottom + 4 : Math.max(4, rect.top - maxH - 4);
  panel.style.maxHeight = `${maxH}px`;
  panel.style.top = `${top}px`;

  const onPointer = (e) => {
    if (!panel.contains(e.target) && !triggerEl.contains(e.target)) closeHangarDesignPanel();
  };
  const onKey = (e) => {
    if (e.key === "Escape") closeHangarDesignPanel();
  };
  const onScroll = (e) => {
    if (e.target !== document && e.target !== window && e.target !== document.documentElement) return;
    closeHangarDesignPanel();
  };

  document.addEventListener("pointerdown", onPointer, true);
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("scroll", onScroll, true);
  hangarDesignPanelCleanup = () => {
    document.removeEventListener("pointerdown", onPointer, true);
    document.removeEventListener("keydown", onKey, true);
    window.removeEventListener("scroll", onScroll, true);
  };
}

function applyHangarDesign(hangarId, designId) {
  const isIntegratedInGame = hasIntegratedHangarWindow();
  if (!isIntegratedInGame && isGameOpen()) {
    return setMsg("⚠️ Le jeu est ouvert. Ferme-le d'abord avant de changer de design.", false);
  }

  const access = getHangarActionAccess("equip");
  if (!access.ok) {
    return setMsg(access.error, false);
  }

  const out = setHangarDesign(hangarId, designId);
  if (!out.ok) {
    return setMsg("❌ " + (out.error || "Impossible d'appliquer le design."), false);
  }

  window.__ORBIT_ENGINE__?.markHangarChanged?.();

  user = getCurrentUserFull();
  setMsg("✅ Design appliqué !", true);
  renderHeader(user);
  renderStats(user);
  renderHangars(user);
  refreshShopIfVisible();

  if (isIntegratedInGame) {
    window.__ORBIT_ENGINE__?.applyHangarDesignLive?.();
  }
}

function renderHangars(u) {
  return measureGameTask("ui.renderHangars", () => renderHangarsMeasured(u));
}

// Première case de la grille : « Tout retirer » (tous les vaisseaux, configs
// 1 et 2, drones, designs et cosmétiques de drones, P.E.T) et « Retirer »
// (le vaisseau choisi dans la liste). Deuxième clic pour confirmer.
let hangarStripChoice = null;
function hangarStripLabel(hangars, h) {
  const name = getShipPack(h.shipId)?.name || h.shipId;
  const same = hangars.filter(x => (getShipPack(x.shipId)?.name || x.shipId) === name);
  return same.length > 1 ? `${name} ${same.indexOf(h) + 1}` : name;
}

function armHangarStripButton(button, run) {
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    if (button.classList.contains("armed")) {
      clearTimeout(button._stripTimer);
      button.classList.remove("armed");
      button.textContent = button.dataset.label;
      run();
      return;
    }
    button.dataset.label = button.textContent;
    button.classList.add("armed");
    button.textContent = "Confirmer ?";
    button._stripTimer = setTimeout(() => {
      button.classList.remove("armed");
      button.textContent = button.dataset.label;
    }, 3000);
  });
}

function runHangarStrip(hangarId, label) {
  saveGameBeforeProfileAction();
  const access = getHangarActionAccess("equip");
  if (!access.ok) return setMsg(access.error, false);
  const out = stripHangarLoadouts(hangarId);
  if (!out.ok) return setMsg("❌ " + (out.error || "Impossible de retirer l'équipement."), false);
  user = getCurrentUserFull();
  setMsg(hangarId == null
    ? "Tout a été retiré de tous les vaisseaux, drones et P.E.T."
    : `Tout a été retiré de ${label}.`, true);
  renderHeader(user);
  renderStats(user);
  renderHangars(user);
  refreshShopIfVisible();
}

function buildHangarStripCard(hangars) {
  if (!hangars.some(h => String(h.id) === String(hangarStripChoice))) {
    hangarStripChoice = (hangars.find(h => h?.active) || hangars[0])?.id ?? null;
  }
  const card = document.createElement("div");
  card.className = "hangarListItem hangarStripCard";
  card.innerHTML = `
    <div class="hangarStripTop">
      <button type="button" class="secondary hangarStripAll" data-strip-all title="Tous les vaisseaux (configs 1 et 2), drones, designs et cosmétiques de drones, P.E.T">Tout retirer</button>
    </div>
    <div class="hangarStripOne">
      <select class="hangarStripSelect" aria-label="Vaisseau à vider">
        ${hangars.map(h => `<option value="${escapeHtml(String(h.id))}"${String(h.id) === String(hangarStripChoice) ? " selected" : ""}>${escapeHtml(hangarStripLabel(hangars, h))}</option>`).join("")}
      </select>
      <button type="button" class="secondary hangarStripRemove" data-strip-one title="Ce vaisseau (configs 1 et 2), avec ses drones et son P.E.T">Retirer</button>
    </div>
  `;
  card.addEventListener("click", (event) => event.stopPropagation());
  const select = card.querySelector(".hangarStripSelect");
  select.addEventListener("change", () => { hangarStripChoice = select.value; });
  armHangarStripButton(card.querySelector("[data-strip-all]"), () => runHangarStrip(null));
  armHangarStripButton(card.querySelector("[data-strip-one]"), () => {
    const h = hangars.find(x => String(x.id) === String(select.value));
    if (h) runHangarStrip(h.id, hangarStripLabel(hangars, h));
  });
  return card;
}

function renderHangarsMeasured(u) {
  if (!u) return;
  hangarGrid.innerHTML = "";

  const hangars = Array.isArray(u.hangars) ? u.hangars : [];
  const activeHangar = hangars.find(h => h?.active) || hangars[0];
  if (!selectedHangarId || !hangars.some(h => h.id === selectedHangarId)) {
    selectedHangarId = activeHangar?.id || null;
  }

  if (!hangars.length) {
    hangarGrid.innerHTML = `
      <div class="tile">
        <h3>Aucun hangar</h3>
        <p>Achète ton premier vaisseau dans la boutique !</p>
      </div>
    `;
    return;
  }

  hangarGrid.appendChild(buildHangarStripCard(hangars));

  for (const h of hangars) {
    const isActive = !!h.active;
    const prev = shipPreviewSrc(h.shipId);
    const hangarPackName = getShipPack(h.shipId)?.name || h.shipId;

    // ✅ Dropdown visuel des designs possédés (base + designs débloqués).
    const designBase = getShipDesignBaseId(h.shipId) || h.shipId;
    const designIds = getShipDesignIds(designBase);
    const designOptions = designIds.map((did) => {
      const isBase = did === designBase;
      const ownedD = alreadyOwnsDesign(u, did);
      const dpack = getShipPack(did);
      const locked = !isBase && !ownedD;
      return {
        id: did,
        label:
          `${dpack?.name || did}` +
          (isBase ? " · Base" : "") +
          (locked ? " · Verrouillé" : ""),
        icon: shipPreviewSrc(did),
        locked,
      };
    });
    const ownedDesignCount = designOptions.filter((o) => !o.locked).length;
    const el = document.createElement("div");
    el.className = "hangarListItem" + (h.id === selectedHangarId ? " selected" : "") + (isActive ? " active" : "");
    el.innerHTML = `
      <div class="hangarCardPhoto">
        ${prev ? `<img src="${escapeHtml(prev)}" alt="${escapeHtml(h.shipId)}" class="shipImg" />` : ""}
        ${h.lastMap ? `<span class="hangarCardSlotBadge" title="Dernière position : ${escapeHtml(String(h.lastMap).toUpperCase())}">${escapeHtml(String(h.lastMap).toUpperCase())}</span>` : ""}
        <button type="button" class="hangarCardPhotoBadge" data-design-trigger="${h.id}" title="Choisir un design (${ownedDesignCount} possédé${ownedDesignCount > 1 ? "s" : ""})" aria-label="Choisir un design"><svg viewBox="0 0 12 8" width="10" height="7" aria-hidden="true"><path d="M1 1.5 6 6.5 11 1.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      </div>
      <h3>
        ${escapeHtml(hangarPackName)}
      </h3>
      <div class="tileActions">
        <button class="secondary" data-fit="${h.id}">Équiper</button>
        ${isActive ? '' : `
          <button class="secondary" data-travel="${h.id}">Activer</button>
          <button class="secondary" data-act="${h.id}" title="Échanger avec ce hangar">Switch</button>
        `}
      </div>
    `;

    const selectHangar = () => {
      selectedHangarId = h.id;
      hangarGrid.querySelectorAll(".hangarListItem").forEach((item) => item.classList.remove("selected"));
      el.classList.add("selected");
    };
    el.addEventListener("click", selectHangar);

   const swipeButton = el.querySelector(`[data-act="${h.id}"]`);
   swipeButton?.addEventListener("click", (event) => {
  event.stopPropagation();
  if (isActive) return;

  const rejectSwipe = (message) => {
    if (message) setMsg(message, false);
  };

  // ✅ si le jeu (index.html) est ouvert, on bloque le changement de hangar
const isIntegratedInGame = hasIntegratedHangarWindow();

if (!isIntegratedInGame && isGameOpen()) {
  return rejectSwipe(
    "⚠️ Le jeu est ouvert. Ferme-le d’abord avant de changer de hangar.",
  );
}

  const access = getHangarActionAccess("swipe");
  if (!access.ok) return rejectSwipe(access.error);

  // ✅ En jeu : 1,5 s sur l'ancienne coque, échange sous le portail, puis
  // encore 1,5 s sur la nouvelle coque (visible aussi en multijoueur).
  const eng = window.__ORBIT_ENGINE__;
  if (isIntegratedInGame && eng && typeof eng.requestHangarSwap === "function") {
    // Même chemin que le bouton « réduire » : ferme aussi l'état doré du dock.
    try { closeHangarOverlay(); } catch {}
    let startedFx = false;
    try { startedFx = eng.requestHangarSwap(h.id) === true; } catch { startedFx = false; }
    if (startedFx) {
      setMsg("Échange en cours…", true);
      window.setTimeout(() => {
        try {
          user = getCurrentUserFull();
          renderHeader(user);
          renderStats(user);
          renderHangars(user);
          refreshShopIfVisible();
          window.__ORBIT_ENGINE__?.applyHangarDesignLive?.();
        } catch {}
      }, 3300);
      return;
    }
    // Échec tardif (mort, échange déjà en cours, état devenu invalide) :
    // ne jamais contourner le verrou par une activation synchrone.
    return rejectSwipe();
  }

  const out = setActiveHangar(h.id);
  if (!out.ok) return rejectSwipe("❌ " + (out.error || "Impossible d'activer le hangar."));

  window.__ORBIT_ENGINE__?.markHangarChanged?.();

  user = getCurrentUserFull();
  setMsg("✅ Hangar activé avec succès !", true);
  renderHeader(user);
  renderStats(user);
  renderHangars(user);
  refreshShopIfVisible();
  if (isIntegratedInGame) {
    window.__ORBIT_ENGINE__?.applyHangarDesignLive?.();
  }
});

     el.querySelector(`[data-travel="${h.id}"]`)?.addEventListener("click", async (event) => {
      event.stopPropagation();
      if (isActive) return;
      const access = getHangarActionAccess("activate");
      if (!access.ok) return setMsg(access.error, false);
      const engine = window.__ORBIT_ENGINE__;
      if (!engine || typeof engine.activateHangarAtSavedLocation !== "function") {
        return setMsg("Le moteur du jeu n'est pas encore prêt.", false);
      }
      // Même chemin que le bouton « réduire » : ferme aussi l'état doré du dock.
      try { closeHangarOverlay(); } catch {}
      setMsg("Activation en cours…", true);
      const out = await engine.activateHangarAtSavedLocation(h.id);
      if (!out?.ok) {
        setMsg(out?.error || "Impossible d'activer ce hangar.", false);
        try { openHangarOverlay(); } catch {}
        return;
      }
      user = getCurrentUserFull();
      setMsg(`Hangar activé sur ${String(out.map || "").toUpperCase()}.`, true);
      renderHeader(user);
      renderStats(user);
      renderHangars(user);
      refreshShopIfVisible();
    });


     el.querySelector(`[data-fit="${h.id}"]`).addEventListener("click", () => {
      openFitModal(h.id);
    });

    // ✅ Petite flèche uniquement → dropdown visuel des designs possédés.
    el.querySelector(`[data-design-trigger="${h.id}"]`)?.addEventListener("click", (e) => {
      e.stopPropagation();
      selectHangar();
      openHangarDesignPanel(e.currentTarget, h.id, designOptions, h.shipId);
    });

    hangarGrid.appendChild(el);
  }
}

let lastShopListSignature = "";
let refreshShopBalance = null;
let shopBoosterTick = null;
function currentProfileUser() { return user; }

// Barre de recherche de l'onglet DESIGNS : sticky en haut de la liste,
// elle reste visible pendant le scroll (voir .designSearchBar dans style.css).
function buildDesignSearchBar() {
  const bar = document.createElement("div");
  bar.className = "designSearchBar";
  const input = document.createElement("input");
  input.id = "designSearchInput";
  input.type = "search";
  input.placeholder = "Rechercher un design…";
  input.autocomplete = "off";
  input.value = designSearchQuery;
  input.setAttribute("aria-label", "Rechercher un design");
  input.addEventListener("input", () => {
    designSearchQuery = input.value;
    renderShop(currentProfileUser());
    // Le re-render reconstruit la barre : on lui rend le focus + curseur.
    const again = document.getElementById("designSearchInput");
    if (again) {
      again.focus();
      const end = again.value.length;
      try { again.setSelectionRange(end, end); } catch {}
    }
  });
  bar.appendChild(input);
  return bar;
}

function buildShipSearchBar() {
  const bar = document.createElement("div");
  bar.className = "designSearchBar";
  const input = document.createElement("input");
  input.id = "shipSearchInput";
  input.type = "search";
  input.placeholder = "Rechercher un vaisseau…";
  input.autocomplete = "off";
  input.value = shipSearchQuery;
  input.setAttribute("aria-label", "Rechercher un vaisseau");
  input.addEventListener("input", () => {
    shipSearchQuery = input.value;
    renderShop(currentProfileUser());
    const again = document.getElementById("shipSearchInput");
    if (again) {
      again.focus();
      const end = again.value.length;
      try { again.setSelectionRange(end, end); } catch {}
    }
  });
  bar.appendChild(input);
  return bar;
}

function renderShop(user) {
  return measureGameTask("ui.renderShop", () => renderShopMeasured(user));
}

function renderShopMeasured(user) {
  if (shopCredits) shopCredits.textContent = formatNumber(user.credits || 0);
  if (!shopList || !shopPreview) return;
  const listSignature = JSON.stringify([shopTab, user.inventory?.ships,
    user.inventory?.shipDesigns, user.inventory?.petDesigns, user.drones?.items?.map(drone => [drone.id, drone.type]),
    user.drones?.formations, user.drones?.activeFormation,
    user.pet?.owned, getPetLevel(user.pet?.exp), user.inventory?.counts?.["pet_niveau1"],
    shopTab === "designs" ? designSearchQuery : "",
    shopTab === "ships" ? shipSearchQuery : ""]);
  if (shopTab !== "extras" && listSignature === lastShopListSignature && refreshShopBalance) {
    refreshShopBalance(user);
    return;
  }
  // Une mutation du compte ne doit pas remplacer un contrôle en cours d'usage.
  // Le changement de catégorie reste immédiat ; la reconstruction sera
  // rattrapée par la prochaine mise à jour une fois le contrôle quitté.
  if (shopTab !== "extras" && refreshShopBalance &&
      JSON.parse(lastShopListSignature || "[]")[0] === shopTab &&
      shopPreview.contains(document.activeElement) &&
      document.activeElement?.matches("input, select")) {
    refreshShopBalance(user);
    return;
  }
  lastShopListSignature = listSignature;
  refreshShopBalance = null;
  const token = ++shopRenderToken;

  document.querySelectorAll("#shopWindowTabs .tabBtn, #shopTabs .subtabBtn").forEach((button) => {
    button.classList.toggle("active", button.dataset.shop === shopTab);
  });

  const shopLayout = shopList.closest(".shopLayout");
  shopLayout?.classList.toggle("extrasMode", shopTab === "extras");

  // Réinitialiser l'affichage
  const gridContainer = document.getElementById("shipsGridContainer");
  if (gridContainer) gridContainer.remove();

  if (shopLayout) shopLayout.style.display = "grid";
  if (shopList) shopList.style.display = "flex";
  if (shopPreview) { shopPreview.style.display = "block"; shopPreview.style.flexDirection = ""; }

  // Catégories spéciales
  if (shopTab === "extras") {
    renderExtrasRoulette(user);
    return;
  }

  // Toutes les catégories utilisent la même liste et le même panneau d'aperçu.
  shopList.innerHTML = "";

  let list = getShopListFor(shopTab);
  // Articles retirés de la vente (Prometheus, A-BL : quêtes et assemblage uniquement).
  if (Array.isArray(list)) list = list.filter((it) => !it?.shopHidden);
  if (shopTab === "ships") {
    const q = shipSearchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((it) =>
        `${it?.name || ""} ${it?.ship?.id || ""}`.toLowerCase().includes(q));
    }
    shopList.appendChild(buildShipSearchBar());
  }
  if (shopTab === "designs") {
    // Filtre par nom du design ou de son vaisseau de base.
    const q = designSearchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter((it) =>
        `${it?.name || ""} ${getShipPack(it?.design?.base)?.name || it?.design?.base || ""}`.toLowerCase().includes(q));
    }
    shopList.appendChild(buildDesignSearchBar());
  }
  if (!Array.isArray(list) || !list.length) {
    const empty = document.createElement("div");
    empty.className = "tile";
    empty.innerHTML = `
      <h3>Aucun item</h3>
      <p>${shopTab === "designs" && designSearchQuery.trim()
        ? "Aucun design pour cette recherche."
        : shopTab === "ships" && shipSearchQuery.trim()
          ? "Aucun vaisseau pour cette recherche."
          : "Cette catégorie est vide."}</p>
    `;
    shopList.appendChild(empty);
    shopPreview.innerHTML = `
      <div class="tile">
        <h3>—</h3>
        <p class="muted">Aucune preview disponible.</p>
      </div>
    `;
    return;
  }

  if (!selectedShopItemId || !list.some((x) => x.id === selectedShopItemId)) {
    selectedShopItemId = list[0].id;
  }

  for (const it of list) {
    const ownedIris = user?.drones?.items?.filter(drone => drone.type === "iris").length || 0;
    const hullBuysRow = it?.petHull ? Math.max(0, Math.min(PET_HULL_MAX_BUYS, Math.floor(Number(user?.pet?.hullUpgrades) || 0))) : 0;
    const price = it?.petHull ? getPetHullPrice(hullBuysRow) : it.drone?.type === "iris" ? getIrisPrice(ownedIris) : Number(it.price || 0);
    const isShipLike = shopTab === "ships" || shopTab === "designs";
    const ownedShip = isShipLike
      ? (shopTab === "designs" ? alreadyOwnsDesign(user, itemShipId(it)) : alreadyOwnsShip(user, it.ship?.id))
      : false;
    const ownedDrone = it.drone ? (user?.drones?.items || []).filter(drone => drone.type === it.drone.type).length : 0;
    const ownedFormation = it.formation ? user?.drones?.formations?.includes(it.formation.id) : false;
    const ownedPet = it.pet ? (user?.pet?.owned === true || Number(user?.inventory?.counts?.[it.id] || 0) > 0) : false;
    const ownedPetDesign = it.petDesign ? alreadyOwnsPetDesign(user, it.petDesign.id) : false;
    const ownedHullRow = it?.petHull ? hullBuysRow >= PET_HULL_MAX_BUYS : false;
    const groupLevels = Array.isArray(it?.levels) ? it.levels : null;
    const ownedPetGear = groupLevels
      ? groupLevels.reduce((sum, e) => sum + Number(user?.inventory?.counts?.[e.id] || 0), 0)
      : (it.petGear || it.petProtocol) ? Number(user?.inventory?.counts?.[it.id] || 0) : 0;
    const petGearReq = groupLevels
      ? Math.min(...groupLevels.map((e) => Math.max(0, Number(e?.petLevel) || 0)))
      : (it.petGear || it.petProtocol) ? Math.max(0, Number(it.petLevel) || 0) : 0;

    const row = document.createElement("div");
    row.className = "shopRow" + (it.id === selectedShopItemId ? " active" : "");

    const img = document.createElement("img");
    img.src = iconForItem(it, shopTab);
    img.alt = it.name || it.id;
    img.loading = "lazy";
    img.style.imageRendering = (shopTab === "ships" || shopTab === "designs" || shopTab === "drones" || shopTab === "droneCosmetics") ? "pixelated" : "auto";
    if (shopTab === "drones" || shopTab === "droneCosmetics") img.classList.add("droneShopRowImage");
    if (shopTab === "formations") img.classList.add("formationShopRowImage");
    if (it.pet || it.petDesign) img.classList.add("petShopRowImage");
    img.onerror = () => {
      img.onerror = null;
      img.src = FALLBACK_ICON;
    };

    const meta = document.createElement("div");
    meta.className = "shopMeta";

    const title = document.createElement("b");
    title.textContent = it.name || it.id;
    // Onglet fusionné GEARS + PROTOCOLES : pas de badge dans la liste
    // (GEAR / PROTO retirés, comme ROQUETTE et VITESSE / BOUCLIER).
    if (shopTab !== "petEquipment" && (it?.petOnly || it?.petGear || it?.petProtocol || it?.petFuel || it?.petHull)) {
      const badge = document.createElement("span");
      badge.className = "shopPetBadge";
      badge.textContent = "P.E.T";
      title.appendChild(document.createTextNode(" "));
      title.appendChild(badge);
    }
    if (it?.noPet) {
      const badge = document.createElement("span");
      badge.className = "shopPetBadge shopShipBadge";
      badge.textContent = "SHIP";
      title.appendChild(document.createTextNode(" "));
      title.appendChild(badge);
    }
    // (Badges ROQUETTE / L-ROQUETTES retirés : pas de badge dans la liste.)
    // Onglet Générateurs fusionné : pas de badge dans la liste
    // (VITESSE / BOUCLIER retirés).

    const sub = document.createElement("span");
    sub.innerHTML = `<span class="shopRowPrice"><span class="shopPriceValue">${formatNumber(price)}</span> <span class="shopPriceCurrency">crédits</span></span>`;

    meta.appendChild(title);
    meta.appendChild(sub);
    row.appendChild(img);
    row.appendChild(meta);
    // Check "possédé" collé à droite (hors zone grise .shopMeta).
    if (ownedShip || ownedFormation || ownedPet || ownedPetDesign || ownedHullRow) {
      const check = document.createElement("span");
      check.className = "shopOwnedCheck";
      check.title = "Possédé";
      check.textContent = "✓";
      row.appendChild(check);
    }

    row.addEventListener("click", () => {
      selectedShopItemId = it.id;
      ++shopRenderToken;
      for (const sibling of shopList.children) sibling.classList.toggle("active", sibling === row);
      renderShopPreview(currentProfileUser(), it, shopTab);
    });

    shopList.appendChild(row);
  }

  requestAnimationFrame(() => {
    if (token !== shopRenderToken) return;
    const it = list.find((x) => x.id === selectedShopItemId) || list[0];
    renderShopPreview(currentProfileUser(), it, shopTab);
  });
}
function renderShipsGrid(user) {
  // Masquer complètement la structure liste/preview
  const shopLayout = shopList?.closest(".shopLayout");
  if (shopLayout) shopLayout.style.display = "none";

  if (shopList) shopList.style.display = "none";
  if (shopPreview) shopPreview.style.display = "none";

  // Trouver le parent du shopLayout (le panel boutique)
  const shopPanel = document.getElementById("shopWindowPanel") || document.getElementById("panel_shop");
  if (!shopPanel) return;

  // Créer ou récupérer le container grid
  let gridContainer = document.getElementById("shipsGridContainer");
  if (!gridContainer) {
    gridContainer = document.createElement("div");
    gridContainer.id = "shipsGridContainer";
    gridContainer.className = "shopLayoutGrid";
    // Ajouter directement au panel shop au lieu de shopList.parentElement
    shopPanel.appendChild(gridContainer);
  }

  gridContainer.style.display = "grid";
  gridContainer.innerHTML = "";
  gridContainer.scrollTop = 0;

  const list = [...(getShopListFor("ships") || [])].filter((it) => !it?.shopHidden).sort((a, b) => Number(a?.price || 0) - Number(b?.price || 0));
  if (!Array.isArray(list) || !list.length) {
    gridContainer.innerHTML = `
      <div class="tile">
        <h3>Aucun vaisseau</h3>
        <p>Aucun vaisseau disponible.</p>
      </div>
    `;
    return;
  }

  for (const it of list) {
    const price = Number(it.price || 0);
    const shipId = it?.ship?.id;
    const owned = alreadyOwnsShip(user, shipId);
    const can = Number(user?.credits || 0) >= price;

    const pack = getShipPack(shipId);
    const shipW = pack?.w || 200;
    const shipH = pack?.h || 200;
    const containerSize = 280;
    const scale = Math.min(containerSize / shipW, containerSize / shipH, 1) * 0.75;

    const imgSrc = shipPreviewSrc(shipId);

const card = document.createElement("div");
card.className = "shipCard" + (owned ? " owned" : "");

    card.innerHTML = `
      <div class="shipImageContainer">
        <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(it.name || it.id)}"
             style="width: ${shipW}px; height: ${shipH}px; transform: scale(${scale});" />
      </div>

      <h3>
        ${escapeHtml(it.name || it.id)}
        ${owned ? ` <span class="pill">Possédé</span>` : ""}
      </h3>

      <div class="shipStats">
        HP: <strong style="color:#00d9ff;">${formatNumber(pack?.hp || 0)}</strong> •
        Vitesse: <strong style="color:#00d9ff;">${pack?.speed || 0}</strong><br>
        Lasers: <strong>${pack?.slots?.lasers || 0}</strong> •
        Génés: <strong>${pack?.slots?.gens || 0}</strong> •
        Extras: <strong>${pack?.slots?.extras || 0}</strong>
        ${pack?.slots?.shipMods ? ` • Modules: <strong>${pack.slots.shipMods}</strong>` : ""}
      </div>

      <div class="shipPrice">
        <span class="amount">${formatNumber(price)}</span> <span class="shipPriceCurrency">crédits</span>
      </div>

      <button class="primary" style="width: 100%;" ${(!can || owned) ? "disabled" : ""} data-ship-buy="${it.id}">
        ${owned ? "Déjà possédé" : `Acheter`}
      </button>
    `;

    const btn = card.querySelector(`[data-ship-buy="${it.id}"]`);
    if (btn) {
      btn.addEventListener("click", () => {
        if (owned || !can) return;

        const shipName = it.name || it.id;
        const priceFormatted = formatNumber(price);

        showConfirm(
          'Confirmer l\'achat',
          `Voulez-vous acheter le vaisseau "${shipName}" pour ${priceFormatted} crédits ?`,
          async () => {
            const out = await buyShopItem(it.id);
            if (!out?.ok) {
              if (out?.silent) return;
              showToast(out?.error || "Achat impossible", 'error');
              return;
            }

            showToast(`Vaisseau ${shipName} acheté !`, 'success');

            user = getCurrentUserFull();
            renderHeader(user);
            renderStats(user);
            renderHangars(user);
            renderShop(user);
            syncGameCredits();
          }
        );
      });
    }

    gridContainer.appendChild(card);
  }
}

function renderExtrasRoulette(user, host = null) {
  const H = host || extrasHost();
  const listEl = H.list || shopList, previewEl = H.preview || shopPreview;
  if (!listEl || !previewEl) return;

  listEl.innerHTML = "";
  // La carte doit remplir toute la hauteur du panneau pour plaquer les
  // boutons en bas : le conteneur passe en colonne flex (réinitialisé en
  // block pour les autres onglets dans renderShopMeasured).
  previewEl.style.display = "flex";
  previewEl.style.flexDirection = "column";

  const visible = 9;
  const centerIndex = Math.floor(visible / 2);
  const STEP = 74; // 64px (case) + 10px (gap)
  const WINDOW_W = visible * STEP - 10; // 508px, largeur exacte de la fenêtre

  let cells = Array.from({ length: visible }, () => randomCell());
  // Si un rail est déjà persisté, on garde les 9 mêmes cellules pour l'idle
  // (sinon le re-render régénèrerait les 9 à chaque lancer).
  if (rouletteRailCells.length) cells = rouletteRailCells.slice(0, visible);

  // Module 2.0 : même chance qu'au vrai tirage (une case de plus parmi
  // les vaisseaux de la boutique).
  function randomCell() {
    const cell = { type: pickWeighted(MODULE_TYPE_WEIGHTS), tier: pickWeighted(MODULE_TIER_WEIGHTS) };
    const shopShips = (CATALOG?.ships || []).filter((x) => !x?.shopHidden && String(x?.ship?.id || "").toLowerCase() !== "police").length;
    if (Math.random() < 1 / (shopShips + 1)) cell.familyId = MODULE_V2_FAMILY;
    return cell;
  }

  function cellHtml(c) {
    const src = moduleIconSrc(c.type, c.tier, c.familyId);
    return `
      <div style="
        flex:0 0 auto;width:64px;height:64px;border-radius:14px;
        border:1px solid rgba(255,255,255,0.14);
        background:rgba(255,255,255,0.05);
        display:grid;place-items:center;
      ">
        <img src="${src}" style="width:52px;height:52px;object-fit:contain;image-rendering:pixelated;" />
      </div>
    `;
  }

  function railHtml(arr) {
    return arr.map(cellHtml).join("");
  }

  let historyPage = 0;
  let historyUser = user;
  // L'historique ne montre que les modules encore possédés.
  // Les anciennes relances (remplacées) et les modules vendus restent en
  // sauvegarde (moduleRollHistory append-only) mais sont masqués.
  // Filtres historique (recherche texte + dropdown vaisseau + filtre type,
  // comme l'inventaire). Tous combinés (ET). Persistés pendant la session roulette.
  let historyShipQuery = moduleHistoryShipQuery || "";
  let historyShipFilter = moduleHistoryShipFilter || "";
  let historyTypeFilter = moduleHistoryTypeFilter || "";
  function moduleHistoryMatches(module) {
    if (!moduleMatchesFilter(module, historyTypeFilter)) return false;
    if (historyShipFilter) {
      const familyId = moduleFamilyId(module);
      if (familyId !== historyShipFilter && String(module?.shipId || "") !== historyShipFilter) return false;
    }
    const query = String(historyShipQuery || "").trim().toLowerCase();
    if (query) {
      const familyId = moduleFamilyId(module);
      const haystack = [
        module?.shipId || "",
        getShipFamilyName(familyId) || "",
        familyId || "",
        `${module?.type || ""}-${module?.tier || ""}`,
        module?.type || "",
      ].join(" ").toLowerCase();
      if (!query.split(/\s+/).every((word) => word && haystack.includes(word))) return false;
    }
    return true;
  }
  // Toutes les familles de vaisseaux (avec comptage des modules possédés),
  // triées par nom : même dropdown que l'inventaire.
  function moduleHistoryShipOptions(currentUser) {
    const counts = new Map();
    for (const module of currentUser?.inventory?.shipModules || []) {
      const familyId = moduleFamilyId(module);
      if (!familyId) continue;
      counts.set(familyId, (counts.get(familyId) || 0) + 1);
    }
    let families = [];
    try { families = getShipFamilyIds().filter((f) => !/police/i.test(String(f || ""))); } catch { families = [...counts.keys()]; }
    for (const familyId of counts.keys()) {
      if (!families.includes(familyId)) families.push(familyId);
    }
    return families
      .map((familyId) => {
        let name = "";
        try { name = getShipFamilyName(familyId) || ""; } catch {}
        return { id: familyId, name: name || familyId, count: counts.get(familyId) || 0 };
      })
      .sort((a, b) => String(a.name).localeCompare(String(b.name), "fr"));
  }
  let historyShipOptionsKey = "";
  // Libellé du bouton : "Tous les vaisseaux" ou "Nom (n)".
  function historyShipFilterLabel(options) {
    if (!historyShipFilter) return "Tous les vaisseaux";
    const found = (options || []).find((o) => o.id === historyShipFilter);
    return found ? `${found.name} (${found.count})` : "Tous les vaisseaux";
  }
  // Reconstruit le dropdown vaisseaux (sans toucher au DOM si rien n'a
  // changé). La sélection est conservée, le compteur reste frais.
  function refreshHistoryShipFilter(currentUser) {
    const label = document.getElementById("moduleHistoryShipBtnLabel");
    const popup = document.getElementById("moduleHistoryShipPopup");
    if (!label && !popup) return;
    const options = moduleHistoryShipOptions(currentUser);
    if (popup) {
      const key = options.map((o) => `${o.id}:${o.count}`).join("|") + `#${historyShipFilter}`;
      if (key !== historyShipOptionsKey) {
        historyShipOptionsKey = key;
        popup.innerHTML = `<div class="tdmShipOpt" data-ship="" role="option" aria-selected="${!historyShipFilter}">Tous les vaisseaux</div>`
          + options.map((o) => `<div class="tdmShipOpt" data-ship="${escapeHtml(o.id)}" role="option" aria-selected="${o.id === historyShipFilter}">${escapeHtml(o.name)} (${o.count})</div>`).join("");
      }
    }
    if (label) {
      const text = historyShipFilterLabel(options);
      if (label.textContent !== text) label.textContent = text;
    }
  }
  function setHistoryShipPopupOpen(open) {
    const btn = document.getElementById("moduleHistoryShipBtn");
    const popup = document.getElementById("moduleHistoryShipPopup");
    if (!btn || !popup) return;
    popup.hidden = !open;
    btn.setAttribute("aria-expanded", String(!!open));
  }
  function isHistoryShipPopupOpen() {
    const popup = document.getElementById("moduleHistoryShipPopup");
    return !!popup && !popup.hidden;
  }
  // Facultés et raretés de module (MODULE_FILTER_OPTIONS), dans un
  // dropdown custom identique à celui des vaisseaux (menu ouvert pareil).
  function historyTypeFilterLabel() {
    return moduleFilterLabel(historyTypeFilter);
  }
  function refreshHistoryTypeFilter() {
    const label = document.getElementById("moduleHistoryTypeBtnLabel");
    const popup = document.getElementById("moduleHistoryTypePopup");
    if (popup) {
      popup.innerHTML = moduleFilterOptionsHtml(historyTypeFilter);
    }
    if (label) {
      const text = historyTypeFilterLabel();
      if (label.textContent !== text) label.textContent = text;
    }
  }
  function setHistoryTypePopupOpen(open) {
    const btn = document.getElementById("moduleHistoryTypeBtn");
    const popup = document.getElementById("moduleHistoryTypePopup");
    if (!btn || !popup) return;
    popup.hidden = !open;
    btn.setAttribute("aria-expanded", String(!!open));
  }
  function isHistoryTypePopupOpen() {
    const popup = document.getElementById("moduleHistoryTypePopup");
    return !!popup && !popup.hidden;
  }
  // Nouveau tirage / relance : le module doit toujours être visible,
  // les filtres sont levés (comme l'ancienne recherche texte).
  function resetHistoryFilters(currentUser) {
    historyShipQuery = "";
    moduleHistoryShipQuery = "";
    historyShipFilter = "";
    moduleHistoryShipFilter = "";
    historyTypeFilter = "";
    moduleHistoryTypeFilter = "";
    historyPage = 0;
    const searchInput = document.getElementById("moduleHistorySearchInput");
    if (searchInput) searchInput.value = "";
    setHistoryShipPopupOpen(false);
    setHistoryTypePopupOpen(false);
    refreshHistoryShipFilter(currentUser);
    refreshHistoryTypeFilter();
    updateModuleHistory(currentUser);
  }
  function filteredModuleHistory(currentUser) {
    const history = Array.isArray(currentUser?.inventory?.moduleRollHistory)
      ? currentUser.inventory.moduleRollHistory.slice()
      : [];
    // Modules possédés mais jamais tirés (quêtes, migration, admin) :
    // absents de l'historique des tirages, on les rajoute pour l'affichage.
    const seenIds = new Set(history.map((module) => String(module?.id)));
    for (const module of currentUser?.inventory?.shipModules || []) {
      if (!seenIds.has(String(module?.id))) {
        history.push(module);
        seenIds.add(String(module?.id));
      }
    }
    const searched = history.filter((module) => moduleHistoryMatches(module));
    const ownedIds = new Set((currentUser?.inventory?.shipModules || []).map((m) => String(m?.id)));
    return searched.filter((module) => ownedIds.has(String(module?.id)));
  }
  // Liste infinie par paquets : 20 lignes par rendu, la suite au scroll.
  // (Un rendu complet des 500+ lignes à chaque tirage = le freeze au clic.)
  let historyCurrentList = [];
  let historyRenderedCount = 0;
  let historyRenderKey = "";
  function historyRowHtml(module, number, currentUser) {
      const bonuses = Array.isArray(module?.bonuses)
        ? module.bonuses.map(bonus => {
            const pct = Number(bonus.pct) || 0;
            const color = pct < 0 ? "#ff5566" : "#00ff88";
            const sign = pct > 0 ? "+" : "";
            const statIcon = moduleStatIconSrc(bonus.stat);
            return `${statIcon ? `<img class="moduleHistoryStatIcon" src="${statIcon}" alt="" />` : ""}<strong style="color:${color};">${sign}${pct}%</strong> ${escapeHtml(formatStatLabel(bonus.stat))}`;
          }).join(' ')
        : "Aucun bonus";
      const rarity = moduleRarityMeta(module);
      const familyId = moduleFamilyId(module);
      const familyShipImg = shipPreviewSrc(familyBaseShipId(familyId));
      const obtainedAt = Number(module?.createdAt || 0) > 0
        ? new Date(Number(module.createdAt) * 1000).toLocaleString("fr-FR").replace(",", "")
        : "Date inconnue";
      const rerollsDone = Number(module?.rerolls) || 0;
      const nextCost = nextModuleRerollCost(rerollsDone);
      const ownedModule = (currentUser?.inventory?.shipModules || []).find((m) => String(m?.id) === String(module?.id)) || null;
      const showTicketBtn = moduleRerollTicketCount(currentUser) > 0;
      const canPayCredits = !!ownedModule && Number(currentUser?.credits || 0) >= Number(nextCost || 0);
      const canReroll = !!ownedModule && moduleCanPay(currentUser, nextCost);
      let sellPrice = 0;
      try { sellPrice = Number(moduleSellUnitPrice(ownedModule || module)) || 0; } catch { sellPrice = 0; }
      return `
        <div class="moduleHistoryRow">
          <span class="moduleHistoryIndex">${formatNumber(number)}</span>
          <img src="${moduleIconSrc(module?.type, module?.tier, module?.familyId)}" alt="" class="moduleHistoryModImg" />
          <img src="${familyShipImg}" alt="" class="moduleHistoryShipImg" />
          <div class="moduleHistoryMeta">
            <strong class="moduleHistoryName"><span class="moduleHistoryModName" data-mtype="${escapeHtml(String(module?.type || "").toLowerCase())}" style="color:${moduleTypeColor(module?.type)};">${escapeHtml(String(module?.type || "module").toUpperCase())}-${escapeHtml(String(module?.tier || "x1").toUpperCase())}</span><span style="color:#ffffff;"> &nbsp;—&nbsp; </span><span style="color:#ffffff;">${escapeHtml(getShipFamilyName(familyId))}</span><span style="color:#ffffff;"> &nbsp;—&nbsp; </span><span class="moduleHistoryRarity" style="color:${rarity.color};font-weight:700;">${escapeHtml(rarity.name)}</span><span style="color:#ffffff;"> &nbsp;—&nbsp; </span><time class="moduleHistoryDate">${escapeHtml(obtainedAt)}</time></strong>
            <span class="moduleHistoryBonuses">${bonuses}</span>
            <span class="moduleHistoryReroll">Relance effectuée : <strong>${formatNumber(rerollsDone)}</strong><span style="color:#ffffff;"> &nbsp;—&nbsp; </span>Coût de la prochaine relance : <strong class="moduleHistoryNextCost">${escapeHtml(formatNumber(nextCost))}</strong> crédits ou <strong class="moduleHistoryNextCost">1</strong> ticket</span>
          </div>
          ${module?.id ? `<div class="moduleHistoryActions">${showTicketBtn
            ? `<button type="button" class="moduleHistoryRerollBtn" style="width:42px;height:42px;" data-reroll-module="${escapeHtml(String(module.id))}" data-pay="credits" title="Relancer avec ${escapeHtml(formatNumber(nextCost))} crédits" ${canPayCredits ? "" : "disabled"}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7cf0ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg></button><button type="button" class="moduleHistoryRerollBtn moduleHistoryTicketBtn" style="width:42px;height:42px;" data-reroll-module="${escapeHtml(String(module.id))}" data-pay="ticket" title="Relancer avec 1 ticket"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffd15c" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg></button>`
            : `<button type="button" class="moduleHistoryRerollBtn" style="width:42px;height:42px;" data-reroll-module="${escapeHtml(String(module.id))}" title="Relancer ce module avec ${escapeHtml(moduleRollCostText(currentUser, nextCost))}" ${canReroll ? "" : "disabled"}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#7cf0ff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg></button>`}<button type="button" class="moduleHistorySellBtn" data-sell-module="${escapeHtml(String(module.id))}" title="Revendre ce module (+${escapeHtml(formatNumber(sellPrice))} crédits)" ${sellPrice > 0 ? "" : "disabled"}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ffdfe4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg></button></div>` : ""}
        </div>
      `;
  }
  function renderModuleHistory(currentUser) {
    historyUser = currentUser;
    const history = filteredModuleHistory(currentUser);
    if (!history.length) {
      historyCurrentList = [];
      historyRenderedCount = 0;
      const total = Array.isArray(currentUser?.inventory?.moduleRollHistory)
        ? currentUser.inventory.moduleRollHistory.length
        : 0;
      const owned = Array.isArray(currentUser?.inventory?.shipModules)
        ? currentUser.inventory.shipModules.length
        : 0;
      if (!total) return `<div class="moduleHistoryEmpty">Aucun module obtenu pour le moment.</div>`;
      if (owned > 0) return `<div class="moduleHistoryEmpty">Aucun module possédé pour ces filtres.</div>`;
      return `<div class="moduleHistoryEmpty">Aucun module possédé pour le moment.</div>`;
    }
    // Du plus récent (en haut) au plus ancien (en bas), selon la date
    // d'obtention. Les modules ajoutés hors historique (plus vieux que les
    // 500 derniers tirages, quêtes...) se rangent à leur date, plus en tête.
    // Sans date : rangés comme les plus anciens. Égalité : ordre d'origine.
    const list = history
      .map((module, index) => ({ module, index, at: Math.max(0, Number(module?.createdAt) || 0) }))
      .sort((a, b) => (b.at - a.at) || (b.index - a.index))
      .map((row) => row.module);
    historyCurrentList = list;
    // Les rafraîchissements réseau ne doivent pas réduire une liste déjà
    // déroulée de 40/60 lignes à son premier paquet de 20 lignes.
    historyRenderedCount = list.length;
    return list.map((module, index) => historyRowHtml(module, list.length - index, currentUser)).join("");
  }
  function moduleHistoryContentKey(currentUser) {
    const history = Array.isArray(currentUser?.inventory?.moduleRollHistory) ? currentUser.inventory.moduleRollHistory : [];
    const owned = Array.isArray(currentUser?.inventory?.shipModules) ? currentUser.inventory.shipModules : [];
    const encode = module => `${String(module?.id || "")}:${Number(module?.rerolls || 0)}`;
    return `${historyShipQuery}|${historyShipFilter}|${historyTypeFilter}|${history.map(encode).join(",")}|${owned.map(encode).join(",")}`;
  }
  function updateModuleHistory(currentUser, force = false) {
    const historyEl = document.getElementById("moduleRollHistory");
    if (historyEl) {
      const nextKey = moduleHistoryContentKey(currentUser);
      if (!force && nextKey === historyRenderKey) {
        historyUser = currentUser;
        refreshHistoryShipFilter(currentUser);
        return;
      }
      // Les mises à jour compte/réseau peuvent arriver pendant le scroll.
      // Recréer le HTML sans conserver la position renvoyait la liste en haut
      // et pouvait déclencher une nouvelle mise à jour avant le prochain scroll.
      const previousTop = historyEl.scrollTop;
      const wasAtBottom = historyEl.scrollTop + historyEl.clientHeight >= historyEl.scrollHeight - 8;
      historyEl.innerHTML = renderModuleHistory(currentUser);
      historyRenderKey = nextKey;
      const restoreScroll = () => {
        if (!historyEl.isConnected) return;
        const maxTop = Math.max(0, historyEl.scrollHeight - historyEl.clientHeight);
        historyEl.scrollTop = wasAtBottom ? maxTop : Math.min(previousTop, maxTop);
      };
      restoreScroll();
      requestAnimationFrame(restoreScroll);
    }
    refreshHistoryShipFilter(currentUser);
  }

  previewEl.innerHTML = `
    <div class="tile extrasRoulettePanel" style="display:flex;flex-direction:column;flex:1 0 auto;min-height:100%;box-sizing:border-box;">
      <div id="rouletteView" style="display:flex;flex-direction:column;flex:1 1 auto;">
        <label class="moduleAutoRoll moduleAutoRollTop" for="btnAutoRoll" style="display:flex;justify-content:center;align-items:center;gap:6px;margin-bottom:8px;cursor:pointer;"><input type="checkbox" id="btnAutoRoll" ${moduleAutoRoll ? "checked" : ""} /><span>Tirage auto — enchaîne les tirages tant qu'il y a des crédits</span></label>
        <div id="rouletteWindow" style="margin:2px auto 16px;position:relative;overflow:hidden;width:${WINDOW_W}px;padding:16px 0;-webkit-mask-image:linear-gradient(to right,transparent,#000 7%,#000 93%,transparent);mask-image:linear-gradient(to right,transparent,#000 7%,#000 93%,transparent);">
          <div id="rouletteRail" style="display:flex;gap:10px;width:max-content;will-change:transform;">${railHtml(cells)}</div>
          <div id="rouletteCenterCell" style="position:absolute;left:${centerIndex * STEP + (64 - 68) / 2}px;top:50%;transform:translateY(-50%);width:68px;height:68px;pointer-events:none;border-radius:16px;border:3px solid #ffd700;box-shadow:0 0 16px rgba(255,215,0,0.6), inset 0 0 12px rgba(255,215,0,0.28);"></div>
        </div>

        <button id="btnRoll" class="primary" style="width: 100%;" ${moduleCanBaseRoll(user) ? "" : "disabled"}>
          ${moduleBaseRollMode(user) === "ticket" ? "Lancer (1 ticket de tirage)" : `Lancer (${formatNumber(MODULE_ROLL_COST)} crédits)`}
        </button>

        <div id="rollResult" style="margin-top: 16px; text-align: center; color: var(--muted);"></div>
      </div>
      <div id="moduleHistoryView" style="display:none;flex-direction:column;flex:1 1 auto;">
        <div class="moduleHistoryFilters" style="display:flex;gap:8px;align-items:center;margin:-10px 0 8px;">
          <label class="moduleHistorySearchField" for="moduleHistorySearchInput" style="flex:1 1 auto;min-width:0;margin:0;">
            <input id="moduleHistorySearchInput" type="search" placeholder="Rechercher un vaisseau…" autocomplete="off"
              aria-label="Rechercher un vaisseau dans l'historique" value="${escapeHtml(historyShipQuery)}" />
          </label>
          <div class="tdmShipCombo" id="moduleHistoryShipCombo" style="flex:1 1 auto;min-width:0;">
            <button type="button" id="moduleHistoryShipBtn" class="tdmShipBtn" aria-haspopup="listbox" aria-expanded="false">
              <span id="moduleHistoryShipBtnLabel" class="tdmShipBtnLabel">Tous les vaisseaux</span>
              <span class="tdmShipChevron" aria-hidden="true">▾</span>
            </button>
            <div class="tdmShipPopup" id="moduleHistoryShipPopup" role="listbox" aria-label="Filtrer par vaisseau" hidden></div>
          </div>
          <div class="tdmShipCombo" id="moduleHistoryTypeCombo" style="flex:0 0 auto;min-width:0;width:min(190px,50%);">
            <button type="button" id="moduleHistoryTypeBtn" class="tdmShipBtn" aria-haspopup="listbox" aria-expanded="false">
              <span id="moduleHistoryTypeBtnLabel" class="tdmShipBtnLabel">Tous types</span>
              <span class="tdmShipChevron" aria-hidden="true">▾</span>
            </button>
            <div class="tdmShipPopup" id="moduleHistoryTypePopup" role="listbox" aria-label="Filtrer par type de module" hidden></div>
          </div>
        </div>
        <div id="moduleRollHistory" class="moduleHistoryList" style="border:0;">${renderModuleHistory(user)}</div>
      </div>
      <div id="moduleProbaView" style="display:none;flex-direction:column;flex:1 1 auto;overflow-y:auto;">${moduleProbaHtml()}</div>
      <div id="moduleAdvisorView" style="display:none;flex-direction:column;flex:1 1 auto;overflow-y:auto;"></div>
    </div>
  `;

  const rouletteView = document.getElementById("rouletteView");
  const historyView = document.getElementById("moduleHistoryView");
  const probaView = document.getElementById("moduleProbaView");
  const advisorView = document.getElementById("moduleAdvisorView");
  const moduleLayout = previewEl.closest(".shopLayout");
  const costEl = document.getElementById("extrasRouletteCost");
  const toolbarEl = costEl ? costEl.closest(".shopToolbar") : null;
  if (costEl) costEl.innerHTML = moduleRouletteCostHtml(user);
  const historyHeadEl = document.getElementById("moduleHistoryHeadRight");
  const setModuleNav = (view) => {
    if (H.name !== "modules") return;
    document.querySelectorAll("#moduleWindowTabs [data-module-tab]").forEach((button) => {
      button.classList.toggle("active", button.dataset.moduleTab === view);
    });
  };
  const showToolbar = (show) => {
    if (!toolbarEl) return;
    try {
      if (show) toolbarEl.style.removeProperty("display");
      else toolbarEl.style.setProperty("display", "none", "important");
    } catch {}
  };
  const showRoulette = () => {
    moduleLayout?.classList.remove("moduleHistoryMode");
    if (rouletteView) rouletteView.style.display = "flex";
    if (historyView) historyView.style.display = "none";
    if (probaView) probaView.style.display = "none";
    if (advisorView) advisorView.style.display = "none";
    showToolbar(true);
    if (costEl) costEl.style.display = "";
    if (historyHeadEl) historyHeadEl.style.display = "none";
    setModuleNav("extras");
  };
  const showHistory = () => {
    // Le scroll doit appartenir à la liste, jamais au layout parent.
    moduleLayout?.classList.add("moduleHistoryMode");
    historyPage = 0;
    updateModuleHistory(user);
    refreshHistoryHead(user);
    if (rouletteView) rouletteView.style.display = "none";
    if (historyView) historyView.style.display = "flex";
    if (probaView) probaView.style.display = "none";
    if (advisorView) advisorView.style.display = "none";
    showToolbar(true);
    if (costEl) costEl.style.display = "none";
    if (historyHeadEl) historyHeadEl.style.display = "";
    setModuleNav("history");
  };
  const showProba = () => {
    moduleLayout?.classList.remove("moduleHistoryMode");
    if (rouletteView) rouletteView.style.display = "none";
    if (historyView) historyView.style.display = "none";
    if (probaView) probaView.style.display = "flex";
    if (advisorView) advisorView.style.display = "none";
    showToolbar(false);
    if (costEl) costEl.style.display = "none";
    if (historyHeadEl) historyHeadEl.style.display = "none";
    setModuleNav("proba");
  };
  const showAdvisor = () => {
    moduleLayout?.classList.remove("moduleHistoryMode");
    if (rouletteView) rouletteView.style.display = "none";
    if (historyView) historyView.style.display = "none";
    if (probaView) probaView.style.display = "none";
    if (advisorView) {
      // Recalculé à chaque ouverture : modules tirés / montés entre-temps.
      advisorView.innerHTML = moduleAdvisorHtml(getCurrentUserFull() || user);
      wireModuleAdvisor(advisorView);
      advisorView.style.display = "flex";
    }
    showToolbar(false);
    if (costEl) costEl.style.display = "none";
    if (historyHeadEl) historyHeadEl.style.display = "none";
    setModuleNav("advisor");
  };
  // Tickets de relance collés à droite, en face du titre "Historique des modules".
  // Pas de prix ici : chaque ligne a déjà son propre "Prochaine".
  const refreshHistoryHead = (currentUser) => {
    if (historyHeadEl) historyHeadEl.innerHTML = moduleHistoryHeadHtml(currentUser);
  };
  if (H.name === "modules") {
    const moduleTab = document.querySelector('#moduleWindowTabs [data-module-tab="extras"]');
    const historyTab = document.querySelector('#moduleWindowTabs [data-module-tab="history"]');
    const probaTab = document.querySelector('#moduleWindowTabs [data-module-tab="proba"]');
    if (moduleTab) moduleTab.onclick = showRoulette;
    if (historyTab) historyTab.onclick = showHistory;
    if (probaTab) probaTab.onclick = showProba;
    const advisorTab = document.querySelector('#moduleWindowTabs [data-module-tab="advisor"]');
    if (advisorTab) advisorTab.onclick = showAdvisor;
    showRoulette();
  }
  // Filtres historique : recherche texte + dropdown vaisseaux + filtre type
  // (comme l'inventaire). Les nœuds sont recréés à chaque rendu :
  // écouteurs directs, pas de doublons.
  document.getElementById("moduleHistorySearchInput")?.addEventListener("input", (event) => {
    historyShipQuery = String(event?.target?.value ?? "");
    moduleHistoryShipQuery = historyShipQuery;
    historyPage = 0;
    updateModuleHistory(historyUser || user);
  });
  refreshHistoryShipFilter(user);
  refreshHistoryTypeFilter();
  document.getElementById("moduleHistoryShipBtn")?.addEventListener("click", () => {
    setHistoryTypePopupOpen(false);
    setHistoryShipPopupOpen(!isHistoryShipPopupOpen());
  });
  document.getElementById("moduleHistoryShipPopup")?.addEventListener("click", (event) => {
    const opt = event.target instanceof Element ? event.target.closest(".tdmShipOpt") : null;
    if (!opt) return;
    historyShipFilter = String(opt.getAttribute("data-ship") || "");
    moduleHistoryShipFilter = historyShipFilter;
    historyPage = 0;
    setHistoryShipPopupOpen(false);
    updateModuleHistory(historyUser || user);
  });
  document.getElementById("moduleHistoryTypeBtn")?.addEventListener("click", () => {
    setHistoryShipPopupOpen(false);
    setHistoryTypePopupOpen(!isHistoryTypePopupOpen());
  });
  document.getElementById("moduleHistoryTypePopup")?.addEventListener("click", (event) => {
    const opt = event.target instanceof Element ? event.target.closest(".tdmShipOpt") : null;
    if (!opt) return;
    const v = String(opt.getAttribute("data-type") || "").toLowerCase();
    historyTypeFilter = normalizeModuleFilter(v);
    moduleHistoryTypeFilter = historyTypeFilter;
    historyPage = 0;
    setHistoryTypePopupOpen(false);
    refreshHistoryTypeFilter();
    updateModuleHistory(historyUser || user);
  });
  if (!moduleHistoryPopupWired && typeof document !== "undefined") {
    moduleHistoryPopupWired = true;
    // Clic ailleurs / Échap : referme les dropdowns (ne touche pas à l'inventaire).
    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (isHistoryShipPopupOpen()) {
        const combo = document.getElementById("moduleHistoryShipCombo");
        if (!combo || !target || !combo.contains(target)) setHistoryShipPopupOpen(false);
      }
      if (isHistoryTypePopupOpen()) {
        const combo = document.getElementById("moduleHistoryTypeCombo");
        if (!combo || !target || !combo.contains(target)) setHistoryTypePopupOpen(false);
      }
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      if (isHistoryShipPopupOpen()) setHistoryShipPopupOpen(false);
      if (isHistoryTypePopupOpen()) setHistoryTypePopupOpen(false);
    });
  }

  // (Liste infinie : pas de pagination, tout est affiché d'un coup.)
  // Relance depuis une ligne d'historique : résolu sur le module LIVE
  // (pas le snapshot d'historique) pour un prix toujours juste.
  moduleHistoryRerollHandler = (btn) => {
    if (!btn || btn.disabled) return;
    const id = btn.dataset.rerollModule;
    const fresh = getCurrentUserFull();
    const live = (fresh?.inventory?.shipModules || []).find((m) => String(m?.id) === String(id));
    if (!live?.id) { setMsg("Module plus en inventaire : relance impossible.", false); return; }
    moduleReroll = {
      shipId: live.shipId,
      familyId: moduleFamilyId(live),
      type: live.type,
      tier: live.tier,
      statCount: Array.isArray(live.bonuses) ? live.bonuses.length : 0,
      currentId: live.id,
      cost: nextModuleRerollCost(Number(live.rerolls) || 0),
      rerolls: Number(live.rerolls) || 0,
    };
    // Pas de switch d'onglet avant confirmation (géré dans handleReroll).
    // Choix explicite porté par le bouton (crédits / ticket), auto sinon.
    const pay = btn.dataset.pay === "credits" || btn.dataset.pay === "ticket" ? btn.dataset.pay : "auto";
    handleReroll(pay);
  };
  // Revente depuis une ligne d'historique : vente classique (force:true,
  // comme l'inventaire) + confirmation, comme le bouton Revendre sous la card.
  // Si c'était le module en cours de relance, sa relance + sa card sont effacées.
  moduleHistorySellHandler = async (btn) => {
    if (!btn || btn.disabled) return;
    const id = btn.dataset.sellModule;
    const fresh = getCurrentUserFull();
    const live = (fresh?.inventory?.shipModules || []).find((m) => String(m?.id) === String(id));
    if (!live?.id) { setMsg("Module plus en inventaire : revente impossible.", false); return; }
    let groupKey = "";
    try { groupKey = shipModuleGroupKey(live); } catch { groupKey = ""; }
    if (!groupKey) { setMsg("Revente impossible.", false); return; }
    let estimate = 0;
    try { estimate = Number(moduleSellUnitPrice(live)) || 0; } catch { estimate = 0; }
    if (!(estimate > 0)) { setMsg("Ce module ne se vend pas ici.", false); return; }
    const label = `${String(live?.type || "module").toUpperCase()}-${String(live?.tier || "x1").toUpperCase()}`;
    showModuleConfirm(
      "Revendre ce module ?",
      `${label} sera définitivement vendu pour +${formatNumber(estimate)} crédits.`,
      async () => {
        let res = null;
        try {
          res = await sellShipModulesOnline(groupKey, 1, { force: true });
        } catch (e) {
          res = { ok: false, error: String(e?.message || e) };
        }
        if (!res?.ok) {
          if (res?.silent) return;
          setMsg(res?.error || "Vente impossible.", false);
          return;
        }
        const gain = Number(res?.gain) || 0;
        user = getCurrentUserFull() || res.user || user;
        // Le module vendu était celui en cours de relance : on casse tout
        // (relance + card + bouton Revendre), comme la vente sous la card.
        if (moduleReroll && String(moduleReroll.currentId) === String(live.id)) {
          moduleReroll = null;
          const rerollRowEl = document.getElementById("rerollRow");
          if (rerollRowEl) { rerollRowEl.innerHTML = ""; rerollRowEl.style.display = "none"; }
          const resEl = document.getElementById("rollResult");
          if (resEl) resEl.innerHTML = "";
          const sellRowEl = document.getElementById("sellRolledRow");
          if (sellRowEl) { sellRowEl.innerHTML = ""; sellRowEl.style.display = "none"; }
        }
        refreshAfterModule(user, `Module revendu (+${formatNumber(gain)} crédits).`);
      }
    );
  };
  if (!moduleHistoryRerollWired && typeof document !== "undefined") {
    moduleHistoryRerollWired = true;
    document.addEventListener("click", (event) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const sellBtn = target.closest("[data-sell-module]");
      if (sellBtn) { try { moduleHistorySellHandler?.(sellBtn); } catch {} return; }
      const btn = target.closest("[data-reroll-module]");
      if (!btn) return;
      try { moduleHistoryRerollHandler?.(btn); } catch {}
    });
  }
  // Stocks (tickets relance/tirage, quota, crédits) toujours frais dans la
  // fenêtre Modules, même si le compte bouge depuis un autre panneau.
  moduleCostsRefreshHandler = () => {
    try {
      if (!moduleWindowVisible() && H.name !== "modules") return;
      const fresh = getCurrentUserFull();
      if (!fresh) return;
      user = fresh;
      const costEl2 = document.getElementById("extrasRouletteCost");
      if (costEl2) costEl2.innerHTML = moduleRouletteCostHtml(fresh);
      const headEl = document.getElementById("moduleHistoryHeadRight");
      if (headEl) headEl.innerHTML = moduleHistoryHeadHtml(fresh);
      const balanceEl = H.credits || shopCredits;
      if (balanceEl) balanceEl.textContent = formatNumber(fresh.credits || 0);
      // Bouton Lancer : libellé + état (ex : ticket de tirage acheté à 0/20).
      const rollBtn = document.getElementById("btnRoll");
      if (rollBtn) {
        const mode = moduleBaseRollMode(fresh);
        rollBtn.innerHTML = mode === "ticket"
          ? `Lancer (1 ticket de tirage)`
          : `Lancer (${formatNumber(MODULE_ROLL_COST)} crédits)`;
        rollBtn.disabled = mode === null;
      }
      // Card en cours (hors spin) : réarme relance/revente après achat de tickets.
      if (!rolling && moduleReroll?.currentId && moduleReroll?._lastMod) {
        try { renderRollResultCard(moduleReroll._lastMod); } catch {}
      }
      updateModuleHistory(fresh);
    } catch {}
  };
  if (!moduleCostsRefreshWired && typeof document !== "undefined") {
    moduleCostsRefreshWired = true;
    const kickCosts = () => { try { moduleCostsRefreshHandler?.(); } catch {} };
    window.addEventListener("orbit:user-updated", kickCosts);
    window.addEventListener("orbit:profile-progress", kickCosts);
  }
  const railEl = document.getElementById("rouletteRail");
  const btn = document.getElementById("btnRoll");

  let rolling = false;
  // Tirage de base = crédits si quota restant, sinon ticket de tirage.
  // L'auto ne consomme jamais de tickets : à quota épuisé il s'arrête.
  const refreshModulePaymentControls = (currentUser) => {
    // Quota épuisé : la case auto ne peut pas rester cochée.
    if (moduleAutoRoll && moduleDailyRollInfo(currentUser).left <= 0) {
      moduleAutoRoll = false;
      const box = document.getElementById("btnAutoRoll");
      if (box) box.checked = false;
    }
    if (costEl) costEl.innerHTML = moduleRouletteCostHtml(currentUser);
    refreshHistoryHead(currentUser);
    if (btn) {
      const mode = moduleBaseRollMode(currentUser);
      btn.innerHTML = mode === "ticket"
        ? `Lancer (1 ticket de tirage)`
        : `Lancer (${formatNumber(MODULE_ROLL_COST)} crédits)`;
      btn.disabled = mode === null;
    }
    // L'historique affiche le stock de tickets : on le rafraîchit aussi.
    updateModuleHistory(currentUser);
  };

  const renderRollResultCard = (mod) => {
    if (mod && moduleReroll) moduleReroll._lastMod = mod;
    const bonusesText = mod.bonuses
      .map((b) => {
        const color = Number(b.pct) < 0 ? "#ff5566" : "#00ff88";
        const statIcon = moduleStatIconSrc(b.stat);
        return `<span class="moduleResultStat">${statIcon ? `<img class="moduleResultStatIcon" src="${statIcon}" alt="" />` : ""}<strong style="color:${color};">${b.pct}%</strong> ${escapeHtml(formatStatLabel(b.stat))}</span>`;
      })
      .join("");

    const rarityMeta = moduleRarityMeta(mod);
    const familyId = moduleFamilyId(mod);
    const shipImg = shipPreviewSrc(familyBaseShipId(familyId));
    const shipLabel = String(mod.shipId || "").replace(/_/g, " ").trim().toUpperCase();
    const liveUser = getCurrentUserFull() || user;

    // Bouton relance collé sous "Lancer", carte du module collée sous la relance.
    const rollBtn = document.getElementById("btnRoll");
    let rerollRow = document.getElementById("rerollRow");
    if (moduleReroll && rollBtn) {
      if (!rerollRow) {
        rerollRow = document.createElement("div");
        rerollRow.id = "rerollRow";
        rerollRow.style.marginTop = "8px";
        rollBtn.insertAdjacentElement("afterend", rerollRow);
      }
      rerollRow.style.display = "";
      // Choix explicite quand des tickets sont dispos : crédits OU ticket
      // (un ticket vaut mieux sur un gros module relancé 5/6 fois).
      const rerollTickets = moduleRerollTicketCount(liveUser);
      const canPayCredits = Number(liveUser?.credits || 0) >= Number(moduleReroll.cost || 0);
      rerollRow.innerHTML = rerollTickets > 0 ? `
        <div style="display:flex;gap:8px;">
          <button id="btnRerollCredits" class="secondary" style="flex:1;padding:12px 14px;"
            ${canPayCredits ? "" : "disabled"}>
            Relancer (${formatNumber(moduleReroll.cost)} crédits)
          </button>
          <button id="btnRerollTicket" class="secondary" style="flex:1;padding:12px 14px;">
            Relancer (1 ticket)
          </button>
        </div>
      ` : `
        <button id="btnRerollModule" class="secondary" style="width:100%;padding:12px 14px;"
          ${canPayCredits ? "" : "disabled"}>
          Relancer ce module (${formatNumber(moduleReroll.cost)} crédits)
        </button>
      `;
    } else if (rerollRow) {
      rerollRow.innerHTML = "";
      rerollRow.style.display = "none";
    }

    const resFinal = document.getElementById("rollResult");
    if (resFinal) {
      resFinal.style.marginTop = "8px";
      resFinal.innerHTML = `
      <div style="padding:12px;position:relative;text-align:left;background:rgba(0,217,255,0.1);border:1px solid rgba(0,217,255,0.3);border-radius:12px;">
        <div style="position:sticky;top:0;z-index:1;width:max-content;font-size:16px;font-weight:900;color:#00ff88;text-align:left;margin:0 0 10px;">Module obtenu</div>
        <div style="display:flex;align-items:center;gap:14px;color:#ffffff;font-size:13px;">
          <div style="flex:1;min-width:0;display:grid;align-content:center;justify-items:start;gap:5px;text-align:left;">
            <div><strong style="color:${moduleTypeColor(mod.type)};">${mod.type.toUpperCase()}-${mod.tier.toUpperCase()}</strong> - <strong style="color:${rarityMeta.color};">${escapeHtml(String(rarityMeta.name || ""))}</strong></div>
            <div>Vaisseau : <strong>${escapeHtml(shipLabel)}</strong></div>
            <div class="moduleResultStatsLine">
              <span>Stats obtenues :</span>
              <div class="moduleResultStatsList">${bonusesText}</div>
            </div>
          </div>
          <img src="${shipImg}" alt="" style="flex:0 0 auto;width:120px;height:120px;object-fit:contain;image-rendering:pixelated;background:rgba(0,0,0,0.25);border-radius:12px;border:1px solid rgba(255,215,0,0.25);" />
        </div>
      </div>
      `;
    }

    const rerollBtnEl = document.getElementById("btnRerollModule");
    if (rerollBtnEl) rerollBtnEl.addEventListener("click", () => handleReroll("auto"));
    const rerollCreditsEl = document.getElementById("btnRerollCredits");
    if (rerollCreditsEl) rerollCreditsEl.addEventListener("click", () => handleReroll("credits"));
    const rerollTicketEl = document.getElementById("btnRerollTicket");
    if (rerollTicketEl) rerollTicketEl.addEventListener("click", () => handleReroll("ticket"));

    // Bouton Revendre sous la card : même gabarit que Lancer (primary,
    // pleine largeur) mais rouge. Vente classique : le module disparaît
    // de l'inventaire ET de l'historique, la card + la relance sont effacées.
    const resEl = document.getElementById("rollResult");
    let sellRow = document.getElementById("sellRolledRow");
    if (moduleReroll?.currentId && mod?.id && resEl) {
      if (!sellRow) {
        sellRow = document.createElement("div");
        sellRow.id = "sellRolledRow";
        sellRow.style.marginTop = "8px";
        resEl.insertAdjacentElement("afterend", sellRow);
      }
      sellRow.style.display = "";
      let liveMod = null;
      try {
        const freshSell = getCurrentUserFull() || liveUser;
        liveMod = (freshSell?.inventory?.shipModules || []).find((m) => String(m?.id) === String(moduleReroll.currentId)) || mod;
      } catch { liveMod = mod; }
      let sellPrice = 0;
      try { sellPrice = Number(moduleSellUnitPrice(liveMod)) || 0; } catch { sellPrice = 0; }
      sellRow.innerHTML = `
        <button id="btnSellRolledModule" class="primary" style="width:100%;padding:12px 14px;"
          ${sellPrice > 0 ? "" : "disabled"}>
          Revendre (+${escapeHtml(formatNumber(sellPrice))} crédits)
        </button>
      `;
    } else if (sellRow) {
      sellRow.innerHTML = "";
      sellRow.style.display = "none";
    }

    const sellBtnEl = document.getElementById("btnSellRolledModule");
    if (sellBtnEl) sellBtnEl.addEventListener("click", handleSellRolledModule);
  };

  const refreshAfterModule = (user2, message = "Tirage réussi.") => {
    historyPage = 0;
    updateModuleHistory(user2);
    const panelSub = document.getElementById("extrasPanelSub");
    const historyView = document.getElementById("moduleHistoryView");
    if (panelSub) {
      const ownedCount = Array.isArray(user2?.inventory?.shipModules) ? user2.inventory.shipModules.length : 0;
      const totalCount = Array.isArray(user2?.inventory?.moduleRollHistory) ? user2.inventory.moduleRollHistory.length : 0;
      if (historyView && historyView.style.display !== "none") {
        panelSub.textContent = `${formatNumber(ownedCount)} possédé(s) / ${formatNumber(totalCount)} tirage(s)`;
      }
    }
    setMsg(message, true);
    renderHeader(user2);
    renderStats(user2);
    renderHangars(user2);
    const balanceEl = H.credits || shopCredits;
    if (balanceEl) balanceEl.textContent = formatNumber(user2.credits || 0);
    refreshModulePaymentControls(user2);
    syncGameCredits();
  };

  // Animation rAF -> profil de vitesse CONTINU (style "bait").
  const spinWheel = (buildCells, winCell, onStop) => {
    if (!railEl) { onStop(); return; }

    const k = randInt(30, 40); // index du gagnant (bien au milieu du rail)
    const railLen = k + 9;     // cellules utiles : k + fenêtre visible
    const rail = buildCells(railLen);
    rail[k] = { type: winCell.type, tier: winCell.tier };
    const finalX = (centerIndex - k) * STEP;

    railEl.innerHTML = railHtml(rail);
    railEl.style.transition = "none";
    railEl.style.transform = "translateX(0px)";

    const DURATION = 900; // ms
    const PTS = [
      [0.00, 0.00],
      [0.015, 4.00],
      [0.40, 4.00],
      [0.85, 0.00],
      [1.00, 0.00],
    ];
    function vel(tr) {
      if (tr <= PTS[0][0]) return PTS[0][1];
      for (let i = 1; i < PTS.length; i++) {
        if (tr <= PTS[i][0]) {
          const t0 = PTS[i - 1][0], v0 = PTS[i - 1][1];
          const t1 = PTS[i][0], v1 = PTS[i][1];
          const u = (tr - t0) / (t1 - t0);
          const s = 0.5 - 0.5 * Math.cos(Math.PI * u);
          return v0 + (v1 - v0) * s;
        }
      }
      return PTS[PTS.length - 1][1];
    }
    const N = 500;
    const v = new Array(N + 1);
    let acc = 0;
    for (let i = 0; i <= N; i++) {
      v[i] = acc;
      acc += vel(i / N) / N;
    }
    const vTot = v[N] || 1;
    const start = performance.now();
    function frame(now) {
      const tr = Math.min(1, (now - start) / DURATION);
      const sigma = v[Math.round(tr * N)] / vTot;
      railEl.style.transform = `translateX(${finalX * sigma}px)`;
      if (tr < 1) requestAnimationFrame(frame);
      else {
        railEl.style.transition = "none";
        railEl.style.transform = `translateX(${finalX}px)`;
        onStop();
      }
    }
    requestAnimationFrame(frame);
  };

  // Roulette d'attente : défilement continu à vitesse constante (motif
  // périodique => boucle sans couture). Tourne tant que le serveur n'a pas
  // répondu, puis le spin final (spinWheel) atterrit sur le vrai module.
  // Animée via Web Animations API (thread compositeur) : aucun freeze même
  // si le thread principal est chargé. makeCell impose le contenu : en
  // relance, on ne montre QUE le même type/tier (pas de modules étrangers).
  // Rail court (24 cellules) : construction instantanée.
  let idleStopPrev = null;
  const startIdleSpin = (makeCell) => {
    try { idleStopPrev?.(); } catch {}
    if (!railEl) return () => {};
    const pick = (typeof makeCell === "function" ? makeCell : randomCell);
    const pattern = Array.from({ length: 12 }, () => ({ ...pick() }));
    const rail = [];
    for (let i = 0; i < 2; i++) rail.push(...pattern.map((cell) => ({ ...cell })));
    railEl.innerHTML = railHtml(rail);
    railEl.style.transition = "none";
    railEl.style.transform = "translateX(0px)";
    const loopLen = pattern.length * STEP;
    const SPEED = 2600; // px/s
    let anim = null;
    try {
      anim = railEl.animate(
        [{ transform: "translateX(0px)" }, { transform: `translateX(${-loopLen}px)` }],
        { duration: (loopLen / SPEED) * 1000, iterations: Infinity }
      );
    } catch {
      anim = null;
    }
    const stop = () => {
      idleStopPrev = null;
      try { anim?.cancel(); } catch {}
      try { railEl.style.transition = "none"; } catch {}
    };
    idleStopPrev = stop;
    return stop;
  };

  // 🎰 TIRAGE DE BASE — la roulette part IMMÉDIATEMENT et tourne tant que le
  // serveur n'a pas répondu (plus d'attente figée). Si l'onglet se ferme
  // pendant le spin, la requête peut être perdue : compromis assumé.
  const handleBaseRoll = async () => {
    if (rolling) return;
    moduleReroll = null; // un nouveau tirage de base "casse" la possibilité de reroll

    const u2 = getCurrentUserFull();
    if (!u2) { setMsg("Non connecté.", false); return; }
    // Départ immédiat : verrou + UI nettoyée + roulette en attente, la
    // requête serveur part en parallèle.
    rolling = true;
    user = u2;
    resetHistoryFilters(user);
    const resOut = document.getElementById("rollResult");
    if (resOut) resOut.textContent = "";
    const rerollRowOut = document.getElementById("rerollRow");
    if (rerollRowOut) { rerollRowOut.innerHTML = ""; rerollRowOut.style.display = "none"; }
    const sellRowOut = document.getElementById("sellRolledRow");
    if (sellRowOut) { sellRowOut.innerHTML = ""; sellRowOut.style.display = "none"; }
    const stopIdle = startIdleSpin();
    let saved = null;
    try {
      saved = await buyAndAddShipModuleOnline();
    } catch (e) {
      saved = { ok: false, error: String(e?.message || e) };
    }
    if (!saved?.ok) {
      stopIdle();
      rolling = false;
      // Refus autoritaire (ex : quota épuisé) : le serveur joint son compteur.
      // On l'applique aussitôt pour que l'affichage (0/20, bouton ticket/grisé)
      // suive la réalité au lieu de rester sur un 20/20 périmé.
      try { if (saved?.quota && typeof noteServerModuleQuota === "function") noteServerModuleQuota(saved.quota); } catch {}
      user = getCurrentUserFull() || user;
      if (!saved?.silent) setMsg(saved?.error || "Achat impossible.", false);
      try { refreshModulePaymentControls(user); } catch {}
      return;
    }
    const mod = saved.module;
    if (!mod) {
      stopIdle();
      rolling = false;
      setMsg("Resultat du tirage invalide.", false);
      return;
    }
    user = getCurrentUserFull() || saved.user;

    moduleReroll = {
      shipId: mod.shipId,
      familyId: moduleFamilyId(mod),
      type: mod.type,
      tier: mod.tier,
      statCount: mod.bonuses.length,
      currentId: mod.id,
      cost: nextModuleRerollCost(0),
      rerolls: 0,
    };

    const finishRoll = () => {
      // Relecture fraîche : la sauvegarde a déjà eu lieu avant le spin.
      user = getCurrentUserFull() || user;
      renderRollResultCard(mod);
      refreshAfterModule(user, saved?.payment?.type === "ticket" ? "Tirage réussi (1 ticket de tirage utilisé)." : "Tirage réussi.");
      rolling = false;
      // Tirage auto : enchaîne un nouveau tirage si la case est toujours
      // cochée, la roulette visible, les crédits suffisants et le quota
      // du jour non atteint (les relances restent illimitées).
      if (moduleAutoRoll) {
        const fresh = getCurrentUserFull() || user;
        const rouletteOpen = rouletteView && rouletteView.style.display !== "none" && H.visible();
        const dailyLeft = moduleDailyRollInfo(fresh).left;
        if (rouletteOpen && Number(fresh?.credits || 0) >= MODULE_ROLL_COST && dailyLeft > 0) {
          setTimeout(() => { if (moduleAutoRoll) handleBaseRoll(); }, 500);
        } else {
          moduleAutoRoll = false;
          const box = document.getElementById("btnAutoRoll");
          if (box) box.checked = false;
          if (rouletteOpen) setMsg(dailyLeft <= 0 ? `Tirage auto arrêté : limite du jour atteinte (${MODULE_DAILY_ROLL_LIMIT}/jour).` : "Tirage auto arrêté : crédits insuffisants.", false);
        }
      }
    };

    // Réponse reçue : stoppe l'attente, atterrissage de 900 ms sur le vrai module.
    stopIdle();
    spinWheel(
      (railLen) => {
        rouletteRailCells = cells.slice();
        while (rouletteRailCells.length < railLen) rouletteRailCells.push(randomCell());
        return rouletteRailCells.slice(0, railLen);
      },
      { type: mod.type, tier: mod.tier, familyId: moduleFamilyId(mod) },
      finishRoll
    );
  };

  // 🔁 REROLL du module courant : même type/tier/rareté/vaisseau/famille,
  // seuls les % changent. Prix multiplié par 5 à chaque relance.
  // Départ immédiat : la roulette tourne en attente pendant la requête.
  const handleReroll = async (payMode = "auto") => {
    if (!moduleReroll) return;
    if (rolling) { setMsg("Tirage en cours, patiente…", false); return; }
    const mode = ["credits", "ticket"].includes(String(payMode).toLowerCase()) ? String(payMode).toLowerCase() : "auto";

    const cost = moduleReroll.cost;
    const oldId = moduleReroll.currentId;
    const oldRerolls = Number(moduleReroll.rerolls) || 0;
    const snap = {
      shipId: moduleReroll.shipId,
      familyId: moduleReroll.familyId,
      type: moduleReroll.type,
      tier: moduleReroll.tier,
      statCount: moduleReroll.statCount,
    };
    user = getCurrentUserFull();
    if (!user) { setMsg("Non connecté.", false); return; }
    const oldModule = (user?.inventory?.shipModules || []).find((m) => String(m?.id) === String(oldId));
    if (!oldModule) { setMsg("Module plus en inventaire : relance impossible.", false); return; }
    // Source de vérité : le module en inventaire (pas le snapshot UI).
    // rerolls sert à la progression du coût, rerollCredits aux crédits
    // réellement dépensés (tickets exclus de la revente).
    const liveRerolls = Number(oldModule?.rerolls ?? oldRerolls) || 0;
    const payLabel = (mode === "ticket" || (mode === "auto" && modulePayChoice(user) === "ticket")) ? "1 ticket de relance" : `${formatNumber(cost)} crédits`;
    const rerollLabel = `${String(snap.type || "module").toUpperCase()}-${String(snap.tier || "x1").toUpperCase()}`;
    showModuleConfirm(
      "Relancer ce module ?",
      `${rerollLabel} : tirage de nouvelles stats pour ${payLabel}.`,
      async () => {
    // Bascule sur la roulette seulement une fois confirmé (l'animation s'y joue).
    try { showRoulette(); } catch {}
    // Verrouille de suite : un 2e clic pendant l'attente serveur reçoit
    // "Tirage en cours" au lieu d'ouvrir un 2e dialogue (= double relance).
    // La roulette tourne en attente, la requête part en parallèle.
    rolling = true;
    const rerollRowWait = document.getElementById("rerollRow");
    if (rerollRowWait) { rerollRowWait.innerHTML = ""; rerollRowWait.style.display = "none"; }
    const sellRowWait = document.getElementById("sellRolledRow");
    if (sellRowWait) { sellRowWait.innerHTML = ""; sellRowWait.style.display = "none"; }
    const resWait = document.getElementById("rollResult");
    if (resWait) resWait.innerHTML = "";
    // En relance : que des modules identiques (même type/tier) pendant l'attente.
    const stopIdle = startIdleSpin(() => ({ type: snap.type, tier: snap.tier, familyId: snap.familyId }));
    const newMod = generateShipModule(user, {
      shipId: snap.shipId,
      familyId: snap.familyId,
      type: snap.type,
      tier: snap.tier,
      statCount: snap.statCount,
      // Jamais la même stat principale que le module relancé.
      excludeMainStat: Array.isArray(oldModule?.bonuses) ? oldModule.bonuses[0]?.stat || null : null,
    });
    // Le compteur de relances est persisté sur le module lui-même.
    newMod.rerolls = liveRerolls + 1;
    // buyAndReplaceShipModule recalcule rerollCredits (ticket = +0,
    // crédits = +cost) à partir de l'ancien module : on ne pré-remplit pas.

    // Relance : mode explicite (crédits / ticket) ou auto (ticket d'abord).
    let repl = null;
    try {
      repl = await buyAndReplaceShipModuleOnline(oldId, { payWith: mode });
    } catch (e) {
      repl = { ok: false, error: String(e?.message || e) };
    }
    if (!repl?.ok) {
      stopIdle();
      rolling = false;
      if (!repl?.silent) setMsg(repl?.error || "Achat impossible.", false);
      // Restaure l'ancienne card (boutons relance/revente réarmés).
      try { renderRollResultCard(oldModule); } catch {}
      return;
    }
    const serverModule = repl.module;
    if (!serverModule) {
      stopIdle();
      rolling = false;
      setMsg("Resultat de la relance invalide.", false);
      try { renderRollResultCard(oldModule); } catch {}
      return;
    }
    Object.assign(newMod, serverModule);
    user = getCurrentUserFull() || repl.user;
    moduleReroll.currentId = newMod.id;
    moduleReroll.rerolls = newMod.rerolls;
    moduleReroll.cost = nextModuleRerollCost(newMod.rerolls);

    const onStop = () => {
      user = getCurrentUserFull() || user;
      // Filtres levés + historique reconstruit ICI (pas à la réponse serveur)
      // pour ne pas charger la frame de l'atterrissage.
      resetHistoryFilters(user);
      // La CARD ne se ferme pas : elle attend le nouveau tirage puis se met à jour.
      renderRollResultCard(newMod);
      refreshAfterModule(user, repl?.payment?.type === "ticket" ? "Relance réussie (1 ticket utilisé)." : `Relance réussie (${formatNumber(cost)} crédits).`);
      rolling = false;
    };

    // Réponse reçue : stoppe l'attente, atterrissage de 900 ms sur le nouveau module.
    stopIdle();
    spinWheel(
      (railLen) => {
        const uniform = { type: snap.type, tier: snap.tier, familyId: snap.familyId };
        rouletteRailCells = Array.from({ length: railLen }, () => ({ ...uniform }));
        return rouletteRailCells.slice(0, railLen);
      },
      { type: snap.type, tier: snap.tier, familyId: snap.familyId },
      onStop
    );
      }
    );
  };

  // 💰 REVENTE du module tiré / relancé : confirmation puis vente classique
  // (inventaire + historique purgés), puis la relance + la card + le bouton
  // disparaissent.
  const handleSellRolledModule = async () => {
    if (!moduleReroll?.currentId) return;
    if (rolling) { setMsg("Tirage en cours, patiente…", false); return; }
    const sellId = String(moduleReroll.currentId);
    user = getCurrentUserFull();
    if (!user) { setMsg("Non connecté.", false); return; }
    const live = (user?.inventory?.shipModules || []).find((m) => String(m?.id) === sellId);
    if (!live?.id) { setMsg("Module plus en inventaire : revente impossible.", false); return; }
    let groupKey = "";
    try { groupKey = shipModuleGroupKey(live); } catch { groupKey = ""; }
    if (!groupKey) { setMsg("Revente impossible.", false); return; }
    let estimate = 0;
    try { estimate = Number(moduleSellUnitPrice(live)) || 0; } catch { estimate = 0; }
    const label = `${String(live?.type || "module").toUpperCase()}-${String(live?.tier || "x1").toUpperCase()}`;
    showModuleConfirm(
      "Revendre ce module ?",
      `${label} sera définitivement vendu pour +${formatNumber(estimate)} crédits.`,
      async () => {
        let res = null;
        try {
          // Vente classique : force:true retire aussi les copies montées,
          // comme dans l'inventaire.
          res = await sellShipModulesOnline(groupKey, 1, { force: true });
        } catch (e) {
          res = { ok: false, error: String(e?.message || e) };
        }
        if (!res?.ok) {
          if (res?.silent) return;
          setMsg(res?.error || "Vente impossible.", false);
          return;
        }
        const gain = Number(res?.gain) || 0;
        user = getCurrentUserFull() || res.user || user;
        // Le module vendu n'est plus relançable ni affichable : on casse tout.
        moduleReroll = null;
    const rerollRowEl = document.getElementById("rerollRow");
    if (rerollRowEl) { rerollRowEl.innerHTML = ""; rerollRowEl.style.display = "none"; }
    const resEl2 = document.getElementById("rollResult");
    if (resEl2) resEl2.innerHTML = "";
    const sellRowEl = document.getElementById("sellRolledRow");
    if (sellRowEl) { sellRowEl.innerHTML = ""; sellRowEl.style.display = "none"; }
    refreshAfterModule(user, `Module revendu (+${formatNumber(gain)} crédits).`);
      }
    );
  };

  btn?.addEventListener("click", handleBaseRoll);
  document.getElementById("btnAutoRoll")?.addEventListener("change", (event) => {
    const box = event?.target;
    // À 0/20 la case refuse de rester cochée (même réactivée à la main).
    if (box?.checked === true && moduleDailyRollInfo(getCurrentUserFull() || user).left <= 0) {
      box.checked = false;
      moduleAutoRoll = false;
      setMsg(`Tirage auto impossible : limite du jour atteinte (${MODULE_DAILY_ROLL_LIMIT}/jour).`, false);
      return;
    }
    moduleAutoRoll = box?.checked === true;
    // Cocher pendant l'attente démarre la série immédiatement.
    if (moduleAutoRoll) handleBaseRoll();
  });
  refreshHistoryHead(user);
  preloadModuleIcons();
}

function renderShopPreview(user, it, cat) {
  // Groupe famille (gears/protocoles) : l'aperçu porte sur le niveau
  // sélectionné, acheté 1 par 1 (pas de quantité).
  const groupRef = Array.isArray(it?.levels) ? it : null;
  if (groupRef) {
    const sel = petShopSelectedLevel(groupRef, user);
    petShopLevelSel[groupRef.id] = sel;
    it = groupRef.levels.find((e) => petShopLevelOf(e) === sel) || groupRef.levels[0];
  }
  const ownedIris = user?.drones?.items?.filter(drone => drone.type === "iris").length || 0;
  const hullBuys = Math.max(0, Math.min(PET_HULL_MAX_BUYS, Math.floor(Number(user?.pet?.hullUpgrades) || 0)));
  const hullPriceNow = getPetHullPrice(hullBuys);
  const price = it?.petHull ? hullPriceNow : it?.drone?.type === "iris" ? getIrisPrice(ownedIris) : Number(it?.price || 0);
  const isShip = cat === "ships";
  const isDesign = cat === "designs";
  const isShipLike = isShip || isDesign;
  const isDrone = cat === "drones";
  const isFormation = cat === "formations";
  // Designs P.E.T : même aperçu que le P.E.T (sprite taille réelle, achat unique).
  const isPet = !!it?.pet?.id || !!it?.petDesign?.id;
  const isPetDesign = !!it?.petDesign?.id;
  const isFuel = !!it?.petFuel;
  const isHull = !!it?.petHull;
  const shipId = it?.ship?.id || it?.design?.id || null;
  const droneCount = isDrone ? (user?.drones?.items || []).filter(drone => drone.type === it?.drone?.type).length : 0;
  const droneLimit = it?.drone?.type === "iris" ? 8 : 1;
  const formationOwned = isFormation && user?.drones?.formations?.includes(it?.formation?.id);
  const petOwned = isPetDesign
    ? alreadyOwnsPetDesign(user, it.petDesign.id)
    : isPet && (user?.pet?.owned === true || Number(user?.inventory?.counts?.[it?.id] || 0) > 0);
  const fuelOwned = isFuel && user?.pet?.owned === true;
  const hullOwned = isHull && hullBuys >= PET_HULL_MAX_BUYS;
  const fuelNow = isFuel ? Math.max(0, Math.floor(Number(user?.pet?.fuel) || 0)) : 0;
  // Place restante lue sur l'utilisateur courant (refreshShopBalance remplace
  // `user` quand la boutique reste ouverte) : le bouton ne reste jamais figé.
  const fuelSpaceNow = () => isFuel && user?.pet?.owned === true
    ? Math.max(0, PET_FUEL_MAX - Math.max(0, Math.floor(Number(user?.pet?.fuel) || 0)))
    : 0;
  const fuelSpace = fuelSpaceNow();
  const fuelFull = isFuel && user?.pet?.owned === true && fuelSpace <= 0;
  const owned = isShipLike ? (isDesign ? alreadyOwnsDesign(user, shipId) : alreadyOwnsShip(user, shipId)) : isDrone ? droneCount >= droneLimit : isPet ? petOwned : isHull ? hullOwned : Boolean(formationOwned);
  const isUnique = isShipLike || isDrone || isFormation || isPet;
const counts = user?.inventory?.counts || {};
// Lasers / boucliers / vitesse : tous niveaux d'amélioration confondus.
const countOwned = isUpgradableItem(it)
  ? Object.entries(counts).reduce((sum, [key, n]) => sum + (findCatalogItem(key)?.id === it.id ? Math.max(0, Number(n) || 0) : 0), 0)
  : Number(counts[it?.id] || 0);

const ammoQty = getAmmoQtyForShopItem(user, it);
const isAmmo = !!ammoQty;
const ammoKey = ammoQty?.key || "";
// Générateurs + canons laser : même mise en page que les munitions dans
// l'aperçu (bloc Coût d'achat + stock actuel + stock après achat).
const isGeneratorCat = (cat === "generators" || cat === "speedGen" || cat === "shieldGen");
const isLaserCat = (cat === "lasers");
// Canons à particules (onglet canons lasers) : libellés propres.
const isParticleItem = it?.module?.type === "particle";
// Extras CPU : même mise en page que les munitions.
const isCpuExtraCat = (cat === "cpuExtras");
// Designs drones : même fiche que les canons lasers (nom, description, quantité).
const isDroneCosmeticCat = (cat === "droneCosmetics");
// Boosters : même mise en page que les munitions (l'achat prolonge le timer).
const isBoosterPreview = !groupRef && !!it?.booster?.id;
// Essence P.E.T : même mise en page que les munitions.
const isFuelPreview = !groupRef && !!it?.petFuel;
// Coque+ P.E.T : même mise en page que les munitions (prix ×2 à chaque achat).
const isHullPreview = !groupRef && !!it?.petHull;
// Base de Combat (give.resources) : même mise en page que les munitions lasers.
const isStationPreview = !groupRef && !!it?.give?.resources;
const useAmmoLayout = !isUnique && !groupRef && (isAmmo || isGeneratorCat || isLaserCat || isCpuExtraCat || isBoosterPreview || isFuelPreview || isHullPreview || isStationPreview || isDroneCosmeticCat);

let stockLine = "";
let statLine = "";

if (isShipLike) {
  // Les stats (HP, vitesse, slots) appartiennent au vaisseau, pas au design.
  if (!isDesign) {
    const pack = getShipPack(shipId);
    const slots = getShipSlots(shipId);
    statLine = `
      <p class="shopItemStat shipStatLine" style="margin-top:8px;text-align:center;">
        <span style="color:#ffffff;">HP</span> <strong>${formatNumber(pack?.hp ?? 0)}</strong>
        <span style="color:#ffffff;">Vitesse</span> <strong>${formatNumber(pack?.speed ?? 0)}</strong>
        <span style="color:#ffffff;">Laser</span> <strong>${slots.lasers}</strong>
        <span style="color:#ffffff;">Générateur</span> <strong>${slots.gens}</strong>
        <span style="color:#ffffff;">Extras</span> <strong>${slots.extras}</strong>
        <span style="color:#ffffff;">Modules</span> <strong>${slots.shipMods}</strong>
      </p>
    `;
  }
  // (Lignes "Vaisseau de base" et héritage retirées de l'aperçu designs.)
  // Gains officiels : effet passif + compétence (vaisseaux uniquement :
  // les designs n'apportent aucun effet actif, seulement un bonus passif).
  const shipBonus = isShipLike && shipId ? getShipBonusInfo(shipId) : null;
  if (shipBonus) {
    // Ligne affichée seulement si le vaisseau/design a vraiment l'info.
    if (shipBonus.effet) {
      // Leonov uniquement : un effet par ligne (texte source en \n).
      const isLeonovEffet = String(shipId || "").toLowerCase() === "leonov";
      const effetBody = isLeonovEffet
        ? String(shipBonus.effet).split(/\r?\n/).map((part) => part.trim()
          ? highlightShopDescNumbers(escapeHtml(part.trim()))
          : "").join("<br>")
        : highlightShopDescNumbers(escapeHtml(shipBonus.effet)).replace(/\n/g, "<br>");
      statLine += `<p class="shopItemStat shopEffetLine"><strong style="color:#ffd56a;">Effet :</strong>${isLeonovEffet ? "<br>" : " "}${effetBody}</p>`;
    }
    if (shipBonus.competence) {
      // Vaisseaux : clé directe. Designs (ex : vengeance_lightning[_frost...]
      // -> "lightning") via abilityShipKeyFor, jamais la base du préfixe.
      // Police : toutes les aptitudes du jeu.
      const abilityKey = String(shipId || "").toLowerCase() === "police" ? "@police" : abilityShipKeyFor(shipId);
      // Détail par compétence : image - nom : description (temps).
      // Police : ses aptitudes (sans passives, sans doublons, Plus en priorité).
      const shipAbilities = abilityKey === "@police" ? policeAbilityIds().map(getAbilityInfo).filter(Boolean) : (abilityKey ? getAbilitiesForShip(abilityKey) : []);
      if (shipAbilities.length > 6) {
        // Nombreuses aptitudes (Police) : toutes les icônes côte à côte,
        // retour à la ligne vers le bas (pas de scroll), détail au survol.
        statLine += `<p class="shopItemStat shopAbilityTitle">${escapeHtml(shipBonus.competence)}</p>`;
        statLine += `<div class="shopAbilitiesGrid">`;
        for (const ab of shipAbilities) {
          const timing = formatAbilityTiming(ab);
          const tip = `${ab.name} — ${ab.description}${timing ? ` (${timing})` : ""}`;
          statLine += `<img src="${escapeHtml(ab.icon)}" alt="${escapeHtml(ab.name)}" title="${escapeHtml(tip)}">`;
        }
        statLine += `</div>`;
      } else if (shipAbilities.length) {
        for (const ab of shipAbilities) {
          statLine += `<p class="shopItemStat shopAbility"><img src="${escapeHtml(ab.icon)}" alt=""> <strong>${escapeHtml(ab.name)}</strong> : <span>${escapeHtml(ab.description)}</span></p>`;
        }
      } else if (!isDesign) {
        statLine += `<p class="shopItemStat shopAbilityTitle">${escapeHtml(shipBonus.competence)}</p>`;
      }
    }
  // (Note d'héritage des aptitudes retirée.)
  }
} else if (it?.module?.type === "speed") {
  statLine = `<p class="shopItemStat ammoDesc">Vitesse par générateur + <strong>${formatNumber(it.module.bonusSpeed || 0)}</strong></p>`;
} else if (it?.module?.type === "shield") {
  statLine = `<p class="shopItemStat ammoDesc">Bouclier par générateur + <strong>${formatNumber(it.module.bonusShield || 0)}</strong>${Number(it.module.absorbPct) > 0 ? `<br>Absorption <strong>${formatNumber(it.module.absorbPct)} %</strong>` : ""}${it?.petOnly ? `<br>P.E.T uniquement` : ""}</p>`;
} else if (it?.module?.type === "laser") {
  statLine = "";
  if (it?.desc) {
    // P.E.T uniquement sur sa propre ligne (comme les générateurs) :
    // la mention inline est retirée de la description.
    let laserDesc = escapeHtml(it.desc);
    if (it?.petOnly) laserDesc = laserDesc.replace(/,?\s*montable uniquement sur le P\.E\.T\.?/i, "").trim();
    // Xénocide : « supplémentaire » souligné dans la boutique.
    if (it?.id === "laser_lf6") laserDesc = laserDesc.replace("supplémentaire", "<u>supplémentaire</u>");
    statLine += `<p class="shopItemStat ammoDesc">${laserDesc ? `${highlightShopDescNumbers(laserDesc).replace(/\n/g, "<br>")}<br>` : ""}${it?.petOnly ? "P.E.T uniquement" : ""}</p>`;
  } else if (it?.petOnly) {
    statLine += `<p class="shopItemStat ammoDesc">P.E.T uniquement</p>`;
  }
} else if (it?.droneCosmetic) {
  statLine = it?.desc ? `<p class="shopItemStat ammoDesc">${highlightShopDescNumbers(escapeHtml(it.desc)).replace(/\n/g, "<br>")}</p>` : "";
} else if (it?.module?.type === "extra" || it?.module?.type === "particle" || it?.give?.logDisks || it?.give?.bootyKeys) {
  // Extras CPU : description de l'effet (chiffres en bleu), comme les munitions.
  statLine = it?.desc ? `<p class="shopItemStat ammoDesc">${highlightShopDescNumbers(escapeHtml(it.desc)).replace(/\n/g, "<br>")}</p>` : "";
} else if (it?.give?.ammo) {
  const ammoDesc = it?.desc ? `<p class="shopItemStat ammoDesc">${highlightShopDescNumbers(escapeHtml(it.desc)).replace(/\n/g, "<br>")}</p>` : "";
  statLine = `${ammoDesc}`;
} else if (it?.give?.rockets) {
  const rocket = getRocketType(ammoKey);
  statLine = `<p class="shopItemStat ammoDesc">${highlightShopDescNumbers(escapeHtml(it?.desc || rocketDescription(rocket))).replace(/\n/g, "<br>")}</p>`;
} else if (it?.give?.mines || it?.give?.extras) {
  // Mines : effet + règles communes (une ligne par règle).
  statLine = it?.desc ? `<p class="shopItemStat ammoDesc">${highlightShopDescNumbers(escapeHtml(it.desc)).replace(/\n/g, "<br>")}</p>` : "";
} else if (it?.give?.resources) {
  statLine = `<p class="shopItemStat ammoDesc">${highlightShopDescNumbers(escapeHtml(it?.desc || "Pièce pour base de combat")).replace(/\n/g, "<br>")}</p>`;
} else if (it?.petProtocol) {
  const req = Math.max(0, Number(it.petLevel) || 0);
  statLine = `<p class="shopItemStat ammoDesc singleline"><strong>+${Number(it.petProtocol.pct) || 0} % ${escapeHtml(petProtocolStatLabel(it.petProtocol.key))}</strong></p>`;
  if (req > 0) statLine += `<p class="shopItemStat ammoDesc singleline">Nécessite le <strong>P.E.T niveau ${req}</strong></p>`;
} else if (it?.petGear) {
  const req = Math.max(0, Number(it.petLevel) || 0);
  const gearDesc = String(it.desc || "utilitaire").replace(/\.+$/, "");
  statLine = `<p class="shopItemStat ammoDesc singleline"><strong>${escapeHtml(gearDesc)}</strong></p>`;
  if (req > 0) statLine += `<p class="shopItemStat ammoDesc singleline">Nécessite le <strong>P.E.T niveau ${req}</strong></p>`;
} else if (isFuel) {
  // Essence : pas de phrase descriptive (titre + bloc d'achat uniquement).
  statLine = "";
} else if (isHull) {
  statLine = `<p class="shopItemStat ammoDesc">Coque+ P.E.T — <strong>+10 000 HP définitifs</strong> au P.E.T.</p>`;
} else if (it?.booster?.id) {
  // "pendant 1 h" retiré de l'aperçu (la durée reste visible via le timer).
  // Bonus Box / Quêtes : description entière en bleu.
  const boosterDesc = String(it.desc || "").replace(/\s*pendant\s+\d+(?:[.,]\d+)?\s*h(?=\.?)/gi, "");
  const boosterDescHtml = highlightShopDescNumbers(escapeHtml(boosterDesc)).replace(/\n/g, "<br>");
  const boosterAllBlue = it?.booster?.id === "bb" || it?.booster?.id === "qr";
  statLine = `<p class="shopItemStat ammoDesc">${boosterAllBlue ? `<strong>${escapeHtml(boosterDesc).replace(/\n/g, "<br>")}</strong>` : boosterDescHtml}</p>`;
}
if (isFormation) {
  const formation = DRONE_FORMATIONS.find(entry => entry.id === it?.formation?.id);
  // Stats une par ligne (sans "·"), chiffres en bleu.
  const formationDescHtml = highlightShopDescNumbers(escapeHtml(formation?.description || "Aucun bonus ni malus")).replace(/\n/g, "<br>");
  statLine = `<p class="shopItemStat ammoDesc">${formationDescHtml.split(/\s*·\s*/).map((part) => part.trim()).filter(Boolean).join("<br>")}</p>`;
}
if (isPet) {
  // Ligne "Compagnon P.E.T" masquée.
  statLine = ``;
}

if (isDrone) {
  stockLine = `<p class="shopItemStat ammoDesc">Drones possédés : ${droneCount} / ${droneLimit}</p>`;
} else if (isPet) {
  // P.E.T : aucune ligne de stock (masquée).
  stockLine = ``;
} else if (isFuel && !useAmmoLayout) {
  const fuel = Math.max(0, Math.floor(Number(user?.pet?.fuel) || 0));
  stockLine = user?.pet?.owned === true
    ? `<p class="shopAmmoOwned">Réservoir : <strong data-shop-stock style="color: #00d9ff;">${formatNumber(fuel)} / ${formatNumber(PET_FUEL_MAX)}</strong></p>`
    : `<p class="shopAmmoOwned">P.E.T non possédé — essence inutilisable sans P.E.T</p>`;
} else if (isHull && !useAmmoLayout) {
  stockLine = user?.pet?.owned === true
    ? `<p class="shopAmmoOwned">Coque+ : <strong data-shop-stock style="color: #00d9ff;">${hullBuys} / ${PET_HULL_MAX_BUYS}</strong></p>`
    : `<p class="shopAmmoOwned">P.E.T non possédé — Coque+ inutilisable sans P.E.T</p>`;
} else if (isFormation) {
  const active = user?.drones?.activeFormation === it?.formation?.id;
  const minDronesReq = it?.formation?.minDrones || 4;
  const droneTotal = (user?.drones?.items || []).length;
  stockLine = formationOwned
    ? (active ? `<p class="shopAmmoOwned">Formation active</p>` : ``)
    : (droneTotal < minDronesReq ? `<p class="shopAmmoOwned"><span class="shopFormationReq">Nécessite au moins ${minDronesReq} drones</span></p>` : ``);
} else if (!isShipLike && (ammoQty || useAmmoLayout)) {
  // Munitions + générateurs + lasers + boosters + essence + coque : quantité
  // affichée dans le bloc d'achat (mise en page ammo) : pas de ligne séparée.
  stockLine = ``;
} else if (it?.booster?.id) {
  // Boosters : l'achat boutique part DIRECTEMENT dans le timer actif
  // (pas de stock) — afficher Actif + temps restant plutôt que "Stock 0".
  const bDef = getBooster(it.booster.id);
  const bKey = String(bDef?.id || it.booster.id || "");
  const bActiveUntil = Math.max(0, Math.floor(Number(user?.boosters?.active?.[bKey] || 0)));
  const bLeft = bActiveUntil - Date.now();
  const bStock = Math.max(0, Math.floor(Number(counts[it?.id] || 0)));
  const bStockHtml = bStock > 0 ? ` · en stock : <strong data-shop-stock style="color: #00d9ff;">${formatNumber(bStock)}</strong>` : "";
  stockLine = bLeft > 0
    ? `<p class="shopAmmoOwned">Booster : <strong data-booster-status="active" style="color: #00ff88;">Actif</strong> · reste <strong data-booster-countdown="${bActiveUntil}" style="color: #00ff88;">${formatBoosterCountdown(bLeft)}</strong>${bStockHtml}</p>`
    : `<p class="shopAmmoOwned">Booster : <strong data-booster-status="inactive" style="color: #ff4d5e;">Inactif</strong>${bStockHtml}</p>`;
} else if (!isShipLike && !groupRef) {
  stockLine = `
    <p style="margin: 8px 0;">
      Stock possédé : 
      <strong data-shop-stock style="color: #00d9ff;">${formatNumber(countOwned)}</strong>
    </p>
  `;
}

  const imgSrc = it?.preview || (isShipLike ? shipPreviewSrc(shipId) : isDrone ? getDroneShopStillPath(it?.drone?.type) : iconForItem(it, cat));

  // Gears / protocoles P.E.T : P.E.T requis + palier de niveau officiel.
  // Essence / Coque+ : P.E.T possédé requis (sans palier de niveau).
  const petReqLevel = Math.max(0, Number(it?.petLevel) || 0);
  const needsPetGate = !!(it?.petGear || it?.petProtocol || isFuel || isHull);
  const petGateUnmetNow = () => needsPetGate && (user?.pet?.owned !== true || Math.max(0, Number(user?.pet?.level) || 0) < petReqLevel);
  const petGateLabel = () => user?.pet?.owned !== true ? "P.E.T requis" : `P.E.T niveau ${petReqLevel} requis`;

  let previewHtml = "";
  
  if (isShipLike) {
    // Récupérer les dimensions du vaisseau depuis SHIP_PACKS
    const pack = getShipPack(shipId);
    const shipW = pack?.w || 200;
    const shipH = pack?.h || 200;
    
    // Container de 400x400px
    const containerSize = 400;

    // Échelle initiale sur les dimensions du vaisseau de base (les designs
    // type Empyrian ont des frames à grandes marges) ; table mesurée
    // hors-ligne (SHIP_PREVIEW_SCALES) pour un rendu à taille du vaisseau.
    const refPack = (isDesign && it?.design?.base) ? (getShipPack(it.design.base) || pack) : pack;
    const refW = Number(refPack?.w) || shipW;
    const refH = Number(refPack?.h) || shipH;
    const mapScale = SHIP_PREVIEW_SCALES[String(shipId || "").toLowerCase()];
    const scale = (typeof mapScale === "number" && mapScale > 0)
      ? mapScale
      : Math.min(containerSize / refW, containerSize / refH, 1) * 0.8; // 0.8 pour laisser un peu de marge
    const mirrorCss = isMirroredShip(shipId) ? " scaleX(-1)" : "";

    previewHtml = `
      <div class="shipPreviewContainer">
        <img src="${imgSrc}" alt="${it?.name || it?.id}"
             style="width: ${shipW}px; height: ${shipH}px; transform: scale(${scale})${mirrorCss};" />
      </div>
    `;
  } else {
    const previewFallback = it?.preview ? ` onerror="this.onerror=null;this.src='${iconForItem(it, cat)}'"` : "";
    previewHtml = `
      <img src="${imgSrc}" alt="${it?.name || it?.id}"${previewFallback} class="${(isDrone || isPet) ? "stillPreviewImg" : `bigImg ${isFormation ? "formationShopImage" : ""}${["ammo", "rockets", "launchers", "mines", "speedGen", "shieldGen", "generators", "lasers", "extras", "cpuExtras", "station", "pets", "petGears", "petProtocols", "petEquipment", "boosters", "droneCosmetics"].includes(cat) ? " equipShopImage" : ""}`}" />
    `;
  }
  // Preview uniforme : card 105x105, item 100x100 centré (hors vaisseaux,
  // qui gardent leur grand conteneur d'aperçu). Munitions : badge "x1000".
  const isAmmoPreview = !isShipLike && !it?.give?.mines && !it?.give?.extras && (cat === "ammo" || it?.give?.rockets);
  const previewCard = isShipLike ? previewHtml : (isDrone || isPet) ? `<div class="stillPreviewWrap">${previewHtml}</div>` : `<div class="shopPreviewCard${isAmmoPreview ? " ammoCard" : ""}">${previewHtml}${isAmmoPreview ? `<img class="shopPackBadge big" src="/ASSETS/ITEMS/CARD_1000.png" alt="x1000" onerror="this.onerror=null;this.style.display='none'" />` : ""}</div>`;

  // Munitions / roquettes : 1 achat = 1 pack (ex : ×1 000 / ×10).
  // Unités reçues = quantité × pack.
  const ammoUnitsPerPack = (() => {
    try {
      const v = Object.values(it?.give?.ammo || it?.give?.rockets || it?.give?.mines || it?.give?.extras || {})[0];
      return Math.max(1, Math.floor(Number(v) || 1000));
    } catch { return 1000; }
  })();
  // Générateurs / lasers / boosters : 1 achat = 1 unité (même mise en page que les munitions).
  const previewUnitsPerPack = isAmmo ? ammoUnitsPerPack : 1;
  const previewUnitWord = isAmmo
    ? (it?.give?.mines ? "Mine(s)" : it?.give?.extras ? "Utilisation(s)" : it?.give?.rockets
      ? (it?.manual === false ? "Roquette de Lance-Roquette(s)" : "Roquette(s)")
      : "Munition(s) Laser")
    : isBoosterPreview ? "boosters"
    : isParticleItem ? "Canon(s) à particules"
    : isLaserCat ? "Canon(s) Laser"
    : isDroneCosmeticCat ? "Design(s) de drone"
    : it?.give?.logDisks ? "Logfile(s)"
    : it?.give?.bootyKeys ? "Clé(s) booty"
    : isCpuExtraCat ? "Extra(s) CPU"
    : isFuelPreview ? "carburants"
    : isHullPreview ? "Coque+"
    : isStationPreview ? "Pièce(s)"
    : it?.module?.type === "speed" ? "Générateur(s) de Vitesse"
    : "Générateur(s) de Bouclier";
  const stationResKey = isStationPreview ? Object.keys(it?.give?.resources || {})[0] || "" : "";
  const stationResStock = isStationPreview ? Math.max(0, Math.floor(Number(user?.inventory?.resources?.[stationResKey]) || 0)) : 0;
  const previewCurrentQty = isAmmo ? (ammoQty?.qty || 0) : isFuelPreview ? fuelNow : isHullPreview ? hullBuys : isStationPreview ? stationResStock : it?.give?.logDisks ? Math.max(0, Math.floor(Number(user?.pilotSkills?.disks) || 0)) : it?.give?.bootyKeys ? bootyKeyStock(user, Object.keys(it.give.bootyKeys)[0]) : countOwned;
  // Coque+ : total géométrique (prix ×2 à chaque achat).
  const hullTotalFor = (start, qty) => {
    let t = 0;
    for (let i = 0; i < Math.max(0, qty); i++) t += getPetHullPrice(start + i);
    return t;
  };
  const hullMaxFor = (credits, start) => {
    let n = 0, spent = 0;
    while (start + n < PET_HULL_MAX_BUYS) {
      const p = getPetHullPrice(start + n);
      if (spent + p > credits) break;
      spent += p; n++;
    }
    return Math.max(1, n);
  };
  // Niveau coque actuel relu sur l'utilisateur courant (rafraîchi après achat).
  const hullStartNow = () => Math.max(0, Math.min(PET_HULL_MAX_BUYS, Math.floor(Number(user?.pet?.hullUpgrades) || 0)));
  // Niveaux cibles proposés pour la coque (niveau actuel + 1 → 10).
  const hullTargetOptions = isHullPreview ? (() => {
    const arr = [];
    for (let lv = Math.min(hullBuys + 1, PET_HULL_MAX_BUYS); lv <= PET_HULL_MAX_BUYS; lv++) arr.push(String(lv));
    arr.push("max");
    return arr;
  })() : null;
  // Titre preview : préfixe catégorie, sans doublon quand le nom contient
  // déjà le mot ("Roquette Roquette R-310", "Canon Laser laser LF-3").
  const rawTitleName = it?.name || it?.id;
  let titlePrefix = (useAmmoLayout && !isCpuExtraCat && !isParticleItem && !isBoosterPreview && !isFuelPreview && !isHullPreview && !isStationPreview) ? previewUnitWord.replace("(s)", "") : "";
  let titleName = rawTitleName;
  if (titlePrefix) {
    const lowerName = String(rawTitleName).toLowerCase();
    if (lowerName.startsWith("roquette") && (titlePrefix === "Roquette" || titlePrefix === "Roquette de Lance-Roquette")) {
      titleName = titlePrefix === "Roquette de Lance-Roquette" ? `Roquette de Lance-Roquette ${String(rawTitleName).slice(8).trim()}` : String(rawTitleName);
      titlePrefix = "";
    } else if (lowerName.startsWith("laser ") && titlePrefix === "Canon Laser") {
      titleName = String(rawTitleName).slice(6).trim();
    }
  }
  // Boosters : l'achat prolonge le timer actif (durée × quantité).
  const boosterDefPreview = isBoosterPreview ? getBooster(it?.booster?.id) : null;
  const boosterKeyPreview = isBoosterPreview ? String(boosterDefPreview?.id || it?.booster?.id || "") : "";
  const boosterDurMsPreview = isBoosterPreview ? Math.max(1, Number(boosterDefPreview?.durationSec) || 0) * 1000 : 0;
  const boosterUntilPreview = isBoosterPreview ? Math.max(0, Math.floor(Number(user?.boosters?.active?.[boosterKeyPreview] || 0))) : 0;
  const boosterLeftPreview = boosterUntilPreview - Date.now();
  const boosterStockPreview = isBoosterPreview ? Math.max(0, Math.floor(Number(user?.inventory?.counts?.[it?.id] || 0))) : 0;
  // Bloc coût d'achat vaisseaux/designs (après effet et capacités).
  // Drones : même présentation (le nom contient déjà "Drone").
  // Formations : idem (le nom contient déjà "Formation").
  const droneCostBlockHtml = `
        <p class="shopAmmoCost shipCostBlock"><span class="shopAmmoWord">Coût d'achat pour</span> <span class="shopAmmoGold">${isPetDesign ? "Design " : ""}${escapeHtml(it?.name || it?.id)}</span> <span class="shopAmmoWord">:</span> <span id="shopPurchaseTotal">${formatNumber(price)}</span> <span class="shopAmmoWord">crédits</span></p>
        ${(isPetDesign && user?.pet?.owned !== true) ? `<p class="shopDesignWarn" style="margin:6px 0 0;text-align:center;font-size:12px;font-weight:600;">Vous ne possédez pas de P.E.T.</p>` : ""}`;
  const shipCostBlockHtml = `
        <p class="shopAmmoCost shipCostBlock"><span class="shopAmmoWord">Coût d'achat pour</span> ${isDesign ? `<span class="shopAmmoGold">Design ${escapeHtml(it?.name || it?.id)}</span>` : `<span class="shopAmmoWord">Vaisseau</span> <span class="shopAmmoGold">${escapeHtml(it?.name || it?.id)}</span>`} <span class="shopAmmoWord">:</span> <span id="shopPurchaseTotal">${formatNumber(price)}</span> <span class="shopAmmoWord">crédits</span></p>
        ${(isDesign && !alreadyOwnsShip(user, it?.design?.base)) ? `<p class="shopDesignWarn" style="margin:6px 0 0;text-align:center;font-size:12px;font-weight:600;">Vous ne possédez pas le vaisseau.</p>` : ""}`;

  shopPreview.innerHTML = `
    <div class="tile">
      ${previewCard}

      <h3${(isAmmo || isGeneratorCat || isLaserCat || isDroneCosmeticCat || isCpuExtraCat || isBoosterPreview || isFuelPreview || isHullPreview || isStationPreview || isShipLike || isDrone || isFormation || isPet || cat === "petEquipment") ? ` class="ammoTitle"` : ""}>
        ${titlePrefix ? `${escapeHtml(titlePrefix)} ` : ""}${escapeHtml(titleName)}
        ${owned ? ` <span class="previewOwnedWord">Possédé</span> <span class="previewOwnedCheck">✓</span>` : ""}
      </h3>

      ${stockLine}
      ${statLine}

      ${!isUnique ? (useAmmoLayout ? `
        <div class="shopAmmoBuyRow">
          <div class="shopAmmoQtyRow">
            <label for="shopBuyQuantity">${isHullPreview ? "Niveau :" : "Montant :"}</label>
            <input id="shopBuyQuantity" type="number" min="1" step="1" value="${isHullPreview ? Math.min(hullBuys + 1, PET_HULL_MAX_BUYS) : 1}" inputmode="numeric" aria-label="Quantité à acheter" />
            <div class="shopQtyCombo" id="shopQtyCombo">
              <button type="button" id="shopQtyBtn" class="shopQtyBtn" aria-haspopup="listbox" aria-expanded="false">
                <span id="shopQtyBtnLabel">${isHullPreview ? Math.min(hullBuys + 1, PET_HULL_MAX_BUYS) : 1}</span><span aria-hidden="true">▾</span>
              </button>
              <div class="shopQtyPopup" id="shopQtyPopup" role="listbox" aria-label="Quantités prédéfinies" hidden>
                ${(isHullPreview ? hullTargetOptions : ["1", "5", "10", "25", "50", "100", "1000", "2000", "5000", "max"]).map((v) => `<div class="shopQtyOpt" data-qty="${v}" role="option">${v === "max" ? "Max" : v}</div>`).join("")}
              </div>
            </div>
          </div>
          <p class="shopAmmoCost"><span class="shopAmmoWord">Coût d'achat pour</span> <span id="shopAmmoUnitsVal">${formatNumber(previewUnitsPerPack)}</span> <span class="shopAmmoWord">${previewUnitWord} :</span> <span id="shopPurchaseTotal">${formatNumber(price)}</span> <span class="shopAmmoWord">Crédits</span></p>
          ${isBoosterPreview ? `
          <p class="shopAmmoStock"><span class="shopAmmoWord">Temps actif actuel :</span> ${boosterLeftPreview > 0
            ? `<strong data-booster-status="active" style="color: #00ff88;">Actif</strong> <span class="shopAmmoWord">· reste</span> <strong data-booster-countdown="${boosterUntilPreview}" style="color: #00ff88;">${formatBoosterCountdown(boosterLeftPreview)}</strong>`
            : `<strong data-booster-status="inactive" style="color: #ff4d5e;">Inactif</strong>`}${boosterStockPreview > 0 ? ` <span class="shopAmmoWord">· en stock :</span> <span data-shop-stock class="shopAmmoGold">${formatNumber(boosterStockPreview)}</span>` : ""}</p>
          <p class="shopAmmoStock"><span class="shopAmmoWord">Temps après l'achat :</span> <span id="shopBoosterAfterVal" class="shopAmmoGold">${formatBoosterCountdown(Math.max(0, boosterLeftPreview) + boosterDurMsPreview)}</span></p>
          ` : `
          <p class="shopAmmoStock"><span class="shopAmmoWord">${isHullPreview ? "Niveau actuel :" : `Quantité actuelle de ${previewUnitWord} :`}</span> <span data-shop-stock class="shopAmmoGold">${formatNumber(previewCurrentQty)}</span></p>
          <p class="shopAmmoStock"><span class="shopAmmoWord">${isHullPreview ? "Niveau après l'achat :" : "Quantité possible après l'achat :"}</span> <span id="shopAmmoAfterVal" class="shopAmmoGold">${formatNumber(isHullPreview ? Math.min(PET_HULL_MAX_BUYS, previewCurrentQty + previewUnitsPerPack) : previewCurrentQty + previewUnitsPerPack)}</span></p>
          `}
        </div>
      ` : groupRef ? `
        <div class="shopAmmoBuyRow">
          <div class="shopAmmoQtyRow">
            <label for="shopBuyLevel">Niveau :</label>
            <select id="shopBuyLevel" class="shopLevelSelect" aria-label="Niveau à acheter">
              ${groupRef.levels.map((e) => {
                const lv = petShopLevelOf(e);
                const req = Math.max(0, Number(e?.petLevel) || 0);
                const petLevel = Math.max(0, Number(user?.pet?.level) || getPetLevel(user?.pet?.exp));
                const locked = user?.pet?.owned !== true || petLevel < req;
                const label = `Niveau ${lv}${locked && lv !== 4 ? (user?.pet?.owned !== true ? " (P.E.T requis)" : ` (P.E.T ${req} requis)`) : ""}`;
                return `<option value="${lv}"${lv === petShopLevelOf(it) ? " selected" : ""}${locked ? " disabled" : ""}>${escapeHtml(label)}</option>`;
              }).join("")}
            </select>
          </div>
          <p class="shopAmmoCost"><span class="shopAmmoWord">Coût d'achat pour Niveau ${petShopLevelOf(it)} :</span> <span id="shopPurchaseTotal">${formatNumber(price)}</span> <span class="shopAmmoWord">Crédits</span></p>
          <p class="shopAmmoStock"><span class="shopAmmoWord">Quantité actuelle :</span> <span data-shop-stock class="shopAmmoGold">${formatNumber(countOwned)}</span></p>
          <p class="shopAmmoStock"><span class="shopAmmoWord">Quantité possible après l'achat :</span> <span id="shopAmmoAfterVal" class="shopAmmoGold">${formatNumber(countOwned + 1)}</span></p>
        </div>
      ` : `
        <div class="shopPurchaseRow">
          <div class="shopPurchaseInfo">
            ${groupRef
              ? `<label for="shopBuyLevel">Niveau</label>`
              : isAmmo ? "" : `<label for="shopBuyQuantity">${it?.give?.rockets ? "Quantité à acheter × 10" : "Quantité à acheter"}</label>`}
            <div class="shopPurchasePrice">
              <span>Prix</span>
              <strong><span id="shopPurchaseTotal">${formatNumber(price)}</span> crédits</strong>
            </div>
          </div>
          ${groupRef ? `
          <select id="shopBuyLevel" aria-label="Niveau à acheter">
            ${groupRef.levels.map((e) => {
              const lv = petShopLevelOf(e);
              const req = Math.max(0, Number(e?.petLevel) || 0);
              const petLevel = Math.max(0, Number(user?.pet?.level) || getPetLevel(user?.pet?.exp));
              const locked = user?.pet?.owned !== true || petLevel < req;
              const label = `Niveau ${lv}${locked ? (user?.pet?.owned !== true ? " (P.E.T requis)" : ` (P.E.T ${req} requis)`) : ""}`;
              return `<option value="${lv}"${lv === petShopLevelOf(it) ? " selected" : ""}${locked ? " disabled" : ""}>${escapeHtml(label)}</option>`;
            }).join("")}
          </select>
          ` : `
          <div class="shopQuantityBox">
            <input id="shopBuyQuantity" type="number" min="1" max="5000" step="1" value="1" inputmode="numeric" aria-label="Quantité à acheter" />
            ${isAmmo ? "" : `
            <select id="shopBuyQuantityPreset" aria-label="Quantités prédéfinies">
              <option value="1">1</option>
              <option value="5">5</option>
              <option value="10">10</option>
              <option value="25">25</option>
              <option value="50">50</option>
              <option value="100">100</option>
              <option value="1000">1000</option>
              <option value="2000">2000</option>
              <option value="5000">5000</option>
              <option value="max">Max</option>
            </select>`}
          </div>
          `}
        </div>
      `) : ""}
      
      ${isUnique ? (isShipLike ? shipCostBlockHtml : (isDrone || isFormation || isPet) ? droneCostBlockHtml : `
        <p style="margin: 12px 0; font-size: 18px;">
          <strong style="color: #00d9ff;">Prix total :</strong>
          <span id="shopPurchaseTotal" style="font-weight: 900; color: #00ff88;">${formatNumber(price)}</span> crédits
        </p>
      `) : ""}

      <div class="shopBuySection">
        <button id="btnBuyPreview" class="primary" style="width: 100%;" ${(Number(user?.credits || 0) < price || (owned && !formationOwned) || petGateUnmetNow() || fuelFull) ? "disabled" : ""}>
          ${formationOwned ? (user?.drones?.activeFormation === it?.formation?.id ? 'Formation active' : 'Activer la formation') : petGateUnmetNow() ? petGateLabel() : fuelFull ? 'Réservoir plein' : owned ? 'Déjà possédé' : (isUnique ? `Acheter (${formatNumber(price)})` : 'Acheter')}
        </button>
      </div>
    </div>
  `;

  const btn = document.getElementById("btnBuyPreview");
  if (!btn) return;

  const quantityInput = document.getElementById("shopBuyQuantity");
  const quantityPreset = document.getElementById("shopBuyQuantityPreset");
  const levelInput = document.getElementById("shopBuyLevel");
  const totalEl = document.getElementById("shopPurchaseTotal");
  // Quantité max : 5000 partout sauf munitions (sans plafond) ; essence
  // = la place restante pour atteindre le réservoir max (50 000) ; coque+
  // = les achats restants (10 max).
  const quantityCapNow = () => isFuel
    ? Math.max(1, fuelSpaceNow() || 1)
    : isHullPreview
      ? Math.max(1, PET_HULL_MAX_BUYS - Math.max(0, Math.floor(Number(user?.pet?.hullUpgrades) || 0)))
      : isAmmo
        ? Infinity
        : 5000;
  const maxAffordableNow = () => {
    if (!(price > 0)) return quantityCapNow();
    if (isHullPreview) {
      const start = hullStartNow();
      return Math.min(PET_HULL_MAX_BUYS, start + hullMaxFor(Number(user?.credits || 0), start));
    }
    const afford = Math.floor(Number(user?.credits || 0) / price);
    return Math.max(1, Math.min(quantityCapNow(), afford || 1));
  };
  // Coque+ : la saisie est un NIVEAU cible (converti en quantité).
  const normalizeQuantity = () => groupRef
    ? 1
    : isUnique
      ? 1
      : isHullPreview
        ? Math.max(1, Math.min(PET_HULL_MAX_BUYS - hullStartNow(), Math.floor(Number(quantityInput?.value) || 0) - hullStartNow()))
        : Math.min(quantityCapNow(), Math.max(1, Math.floor(Number(quantityInput?.value) || 1)));
  const updatePurchaseSummary = (event = null) => {
    const quantity = normalizeQuantity();
    const hullStart = hullStartNow();
    const hullMaxed = isHullPreview && hullStart >= PET_HULL_MAX_BUYS;
    const total = isHullPreview ? (hullMaxed ? 0 : hullTotalFor(hullStart, quantity)) : price * quantity;
    if (quantityInput) {
      quantityInput.max = String(isHullPreview ? PET_HULL_MAX_BUYS : quantityCapNow());
      if (event?.type === "change" || document.activeElement !== quantityInput) {
        quantityInput.value = String(isHullPreview ? Math.min(PET_HULL_MAX_BUYS, hullStart + quantity) : quantity);
      }
    }
    if (totalEl) totalEl.textContent = formatNumber(total);
    // Coque+ : menu des niveaux reconstruit quand le niveau change (après achat).
    const qtyPopupEl = document.getElementById("shopQtyPopup");
    if (qtyPopupEl && isHullPreview) {
      const fromLevel = hullStart + 1;
      if (qtyPopupEl.dataset.hullFrom !== String(fromLevel)) {
        qtyPopupEl.dataset.hullFrom = String(fromLevel);
        let optsHtml = "";
        for (let lv = Math.min(fromLevel, PET_HULL_MAX_BUYS); lv <= PET_HULL_MAX_BUYS; lv++) {
          optsHtml += `<div class="shopQtyOpt" data-qty="${lv}" role="option">${lv}</div>`;
        }
        optsHtml += `<div class="shopQtyOpt" data-qty="max" role="option">Max</div>`;
        qtyPopupEl.innerHTML = optsHtml;
      }
    }
    const qtyBtnLabel = document.getElementById("shopQtyBtnLabel");
    if (qtyBtnLabel && quantityInput) qtyBtnLabel.textContent = String(quantityInput.value || "");
    const ammoUnitsEl = document.getElementById("shopAmmoUnitsVal");
    if (ammoUnitsEl) ammoUnitsEl.textContent = formatNumber(quantity * previewUnitsPerPack);
    const ammoAfterEl = document.getElementById("shopAmmoAfterVal");
    if (ammoAfterEl) {
      const cur = isAmmo
        ? Math.max(0, Math.floor(Number(getAmmoQtyForShopItem(user, it)?.qty || 0)))
        : isFuelPreview
          ? Math.max(0, Math.floor(Number(user?.pet?.fuel || 0)))
          : isHullPreview
            ? hullStart
            : it?.give?.logDisks
              // Logfiles : stock = disques de l'arbre pilote (pas l'inventaire).
              ? Math.max(0, Math.floor(Number(user?.pilotSkills?.disks) || 0))
              : it?.give?.bootyKeys
                // Clés booty : stock réel (u.bootyKeys), pas le compteur d'achats.
                ? bootyKeyStock(user, Object.keys(it.give.bootyKeys)[0])
                : isStationPreview
                  ? Math.max(0, Math.floor(Number(user?.inventory?.resources?.[stationResKey]) || 0))
                  : Math.max(0, Math.floor(Number(user?.inventory?.counts?.[it?.id] || 0)));
      ammoAfterEl.textContent = formatNumber(isHullPreview ? Math.min(PET_HULL_MAX_BUYS, cur + quantity * previewUnitsPerPack) : cur + quantity * previewUnitsPerPack);
    }
    const boosterAfterEl = document.getElementById("shopBoosterAfterVal");
    if (boosterAfterEl && isBoosterPreview) {
      const untilNow = Math.max(0, Math.floor(Number(user?.boosters?.active?.[boosterKeyPreview] || 0)));
      boosterAfterEl.textContent = formatBoosterCountdown(Math.max(0, untilNow - Date.now()) + quantity * boosterDurMsPreview);
    }
    const gateUnmet = petGateUnmetNow();
    const full = isFuel && user?.pet?.owned === true && fuelSpaceNow() <= 0;
    // Possession relue sur l'utilisateur courant (ex : coque+ maxée à l'achat).
    const nowOwned = owned || (isHullPreview && hullMaxed);
    btn.disabled = (nowOwned && !formationOwned) || (formationOwned && user?.drones?.activeFormation === it?.formation?.id) || (!formationOwned && Number(user?.credits || 0) < total) || gateUnmet || full;
    if (!nowOwned && !formationOwned) {
      btn.textContent = gateUnmet ? petGateLabel() : full ? "Réservoir plein" : (isUnique ? `Acheter (${formatNumber(total)})` : "Acheter");
    } else if (nowOwned && !formationOwned && btn.textContent !== "Déjà possédé") {
      btn.textContent = "Déjà possédé";
    }
  };

  quantityInput?.addEventListener("input", () => {
    // Chiffres uniquement (jamais de lettres) : nettoyé avant tout calcul.
    stripNonDigits(quantityInput);
  });
  try { wireDigitsOnly(quantityInput); } catch {}
  quantityInput?.addEventListener("input", updatePurchaseSummary);
  quantityInput?.addEventListener("change", updatePurchaseSummary);
  // Le menu déroulant reporte son montant dans la zone de saisie libre
  // ("Max" = le plus gros achat possible avec les crédits, jamais au-dessus
  // de 5000 ni de la place restante pour l'essence).
  quantityPreset?.addEventListener("change", () => {
    if (quantityInput && quantityPreset) {
      quantityInput.value = quantityPreset.value === "max" ? String(maxAffordableNow()) : quantityPreset.value;
    }
    updatePurchaseSummary();
  });
  // Dropdown custom des quantités (munitions) : options centrées + scrollbar.
  const qtyBtn = document.getElementById("shopQtyBtn");
  const qtyPopup = document.getElementById("shopQtyPopup");
  const qtyLabel = document.getElementById("shopQtyBtnLabel");
  const setQtyPopupOpen = (open) => {
    if (!qtyBtn || !qtyPopup) return;
    qtyPopup.hidden = !open;
    qtyBtn.setAttribute("aria-expanded", String(!!open));
  };
  qtyBtn?.addEventListener("click", () => {
    setQtyPopupOpen(!!qtyPopup?.hidden);
  });
  qtyPopup?.addEventListener("click", (event) => {
    const opt = event.target instanceof Element ? event.target.closest("[data-qty]") : null;
    if (!opt || !quantityInput) return;
    const v = String(opt.getAttribute("data-qty") || "");
    quantityInput.value = v === "max" ? String(maxAffordableNow()) : v;
    if (qtyLabel) qtyLabel.textContent = v === "max" ? "Max" : v;
    setQtyPopupOpen(false);
    updatePurchaseSummary();
  });
  if (!shopQtyDocWired && typeof document !== "undefined") {
    shopQtyDocWired = true;
    document.addEventListener("click", (event) => {
      const popup = document.getElementById("shopQtyPopup");
      if (!popup || popup.hidden) return;
      const combo = document.getElementById("shopQtyCombo");
      if (combo && event.target instanceof Element && combo.contains(event.target)) return;
      popup.hidden = true;
      document.getElementById("shopQtyBtn")?.setAttribute("aria-expanded", "false");
    });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      const popup = document.getElementById("shopQtyPopup");
      if (!popup || popup.hidden) return;
      popup.hidden = true;
      document.getElementById("shopQtyBtn")?.setAttribute("aria-expanded", "false");
    });
  }
  levelInput?.addEventListener("change", () => {
    if (!groupRef) return;
    petShopLevelSel[groupRef.id] = Number(levelInput.value) || 1;
    renderShopPreview(user, groupRef, cat);
  });
  refreshShopBalance = freshUser => {
    user = freshUser;
    if (it?.booster?.id) {
      // Booster : statut Actif/Inactif + compte à rebours (pas de "stock").
      const bDef = getBooster(it.booster.id);
      const bKey = String(bDef?.id || it.booster.id || "");
      const until = Math.max(0, Math.floor(Number(user?.boosters?.active?.[bKey] || 0)));
      const left = until - Date.now();
      const statusEl = shopPreview.querySelector("[data-booster-status]");
      const cdEl = shopPreview.querySelector("[data-booster-countdown]");
      const wasActive = statusEl?.dataset?.boosterStatus === "active" || !!cdEl;
      // Transition actif <-> inactif : re-rendu complet de la fiche.
      if ((left > 0) !== wasActive) {
        try { renderShopPreview(user, it, cat); } catch {}
        return;
      }
      if (cdEl && left > 0) {
        cdEl.dataset.boosterCountdown = String(until);
        cdEl.textContent = formatBoosterCountdown(left);
      }
      const bStock = shopPreview.querySelector("[data-shop-stock]");
      if (bStock) bStock.textContent = formatNumber(Math.max(0, Math.floor(Number(user?.inventory?.counts?.[it.id] || 0))));
      updatePurchaseSummary();
      return;
    }
    const stock = shopPreview.querySelector("[data-shop-stock]");
    if (stock) stock.textContent = formatNumber(isFuel
      ? Math.max(0, Math.floor(Number(user?.pet?.fuel) || 0))
      : isHull
        ? Math.max(0, Math.min(PET_HULL_MAX_BUYS, Math.floor(Number(user?.pet?.hullUpgrades) || 0)))
        : isAmmo
          ? getAmmoQtyForShopItem(user, it)?.qty || 0
          : it?.give?.logDisks
            ? Math.max(0, Math.floor(Number(user?.pilotSkills?.disks) || 0))
            : it?.give?.bootyKeys
              ? bootyKeyStock(user, Object.keys(it.give.bootyKeys)[0])
              : isStationPreview
                ? Math.max(0, Math.floor(Number(user?.inventory?.resources?.[stationResKey]) || 0))
                : user.inventory?.counts?.[it.id] || 0);
    updatePurchaseSummary();
  };
  updatePurchaseSummary();

  // Compte à rebours live du timer booster (1 s). Coupé à chaque fiche.
  try { if (shopBoosterTick) { clearInterval(shopBoosterTick); shopBoosterTick = null; } } catch {}
  try {
    if (shopPreview.querySelector("[data-booster-countdown]")) {
      shopBoosterTick = setInterval(() => {
        try {
          const el = shopPreview.querySelector("[data-booster-countdown]");
          if (!el || !document.contains(el)) {
            clearInterval(shopBoosterTick);
            shopBoosterTick = null;
            return;
          }
          const until = Math.max(0, Math.floor(Number(el.dataset.boosterCountdown) || 0));
          const left = until - Date.now();
          if (left <= 0) {
            clearInterval(shopBoosterTick);
            shopBoosterTick = null;
            try { renderShopPreview(currentProfileUser(), it, cat); } catch {}
            return;
          }
          const txt = formatBoosterCountdown(left);
          if (el.textContent !== txt) el.textContent = txt;
          // "Temps après l'achat" suit le compte à rebours en direct.
          try {
            const afterEl = shopPreview.querySelector("#shopBoosterAfterVal");
            if (afterEl && typeof normalizeQuantity === "function" && boosterDurMsPreview > 0) {
              const afterTxt = formatBoosterCountdown(left + Math.max(1, normalizeQuantity()) * boosterDurMsPreview);
              if (afterEl.textContent !== afterTxt) afterEl.textContent = afterTxt;
            }
          } catch {}
        } catch {}
      }, 1000);
    }
  } catch {}

  btn.addEventListener("click", () => {
    const quantity = normalizeQuantity();
    const hullStartBuy = Math.max(0, Math.min(PET_HULL_MAX_BUYS, Math.floor(Number(user?.pet?.hullUpgrades) || 0)));
    const totalPrice = isHullPreview ? hullTotalFor(hullStartBuy, quantity) : price * quantity;
    if (formationOwned) {
      const activated = setCurrentUserDroneFormation(it.formation.id);
      if (!activated.ok) return showToast(activated.error, "error");
      user = activated.user;
      renderShop(user);
      syncGameCredits();
      return;
    }
    if (owned || (isHullPreview && hullStartBuy >= PET_HULL_MAX_BUYS) || Number(user?.credits || 0) < totalPrice) return;
    if (petGateUnmetNow()) return showToast(petGateLabel(), "error");

    const itemName = it?.name || it?.id;

    // REX : fenêtre temporaire pour choisir son pseudo (la firme est native : celle du vaisseau).
    if (isPet && !isPetDesign && !petOwned) {
      showPetNamingModal({
        itemName,
        totalPrice,
        onConfirm: async (petPseudo) => {
          const out = await buyShopItem(it.id, quantity, { petPseudo, petFaction: user?.faction });
          if (!out?.ok) {
            if (out?.silent) return;
            showToast(out?.error || "Achat impossible", 'error');
            return;
          }
          showToast(`P.E.T "${petPseudo}" acheté avec succès !`, 'success');
          user = getCurrentUserFull();
          renderHeader(user);
          renderStats(user);
          renderHangars(user);
          renderShop(user);
          syncGameCredits();
        },
      });
      return;
    }

    showConfirm(
      'Confirmer l\'achat',
      `Voulez-vous acheter ${quantity > 1 ? `${formatNumber(quantity)} × ` : ""}"${itemName}" pour ${formatNumber(totalPrice)} crédits ?`,
      async () => {
        const out = await buyShopItem(it.id, quantity);
        if (!out?.ok) {
          if (out?.silent) return;
          showToast(out?.error || "Achat impossible", 'error');
          return;
        }

        showToast(`${formatNumber(quantity)} × ${itemName} acheté avec succès !`, 'success');

        user = getCurrentUserFull();
        renderHeader(user);
        renderStats(user);
        renderHangars(user);
        renderShop(user);
        syncGameCredits();
      }
    );
  });
}

// ------------------------------------
// FIT MODAL (Équiper)
// ------------------------------------
function buildFitWindow() {
  const overlay = document.createElement("div");
  overlay.id = "fitOverlay";

  const card = document.createElement("div");
  card.id = "fitCard";
  card.className = "fitWindow";
  card.innerHTML = `

    <div class="fitWorkspace">
      <aside class="fitShipPane">
        <div class="fitSectionNav" aria-label="Type d'équipement">
          <button class="fitSectionBtn active" data-fit-section="ship" type="button">Vaisseau</button>
          <button class="fitSectionBtn" data-fit-section="drones" type="button">Drones</button>
          <button class="fitSectionBtn" data-fit-section="pet" type="button">P.E.T</button>
        </div>
        <div id="fitConfigBar" class="fitConfigBar">
          <span>CONFIG.</span>
          <div>
            <button class="fitCfgBtn" data-cfg="1" type="button">1</button>
            <button class="fitCfgBtn" data-cfg="2" type="button">2</button>
          </div>
          <button id="fitBtnCopyConfig" class="secondary fitCfgTool" type="button" title="Copie la config affichée (vaisseau, drones, P.E.T) dans l'autre config de ce vaisseau"><span class="fitToolText">Copier en config 2</span><span class="fitToolShort">→2</span></button>
        </div>
        <div class="fitCfgTools">
          <button id="fitBtnCopyShip" class="secondary fitCfgTool" type="button" title="Copie la config affichée sur un autre vaisseau"><span class="fitToolText">Copier sur un vaisseau</span><svg class="fitToolIcon" viewBox="0 0 16 16" aria-hidden="true"><rect x="1.5" y="4.5" width="8" height="10" rx="1.5"/><path d="M6.5 4.5V2.5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-4"/></svg></button>
        </div>
        <div class="fitCfgTools">
          <button id="fitBtnFillBest" class="secondary fitCfgTool" type="button" title="Remplit les emplacements vides et remplace les objets moins bons par les meilleurs de l'inventaire"><span class="fitToolText">Remplir au mieux</span><svg class="fitToolIcon" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l1.9 4 4.4.5-3.3 3 .9 4.3L8 11.1l-3.9 2.2.9-4.3-3.3-3 4.4-.5z"/></svg></button>
        </div>
        <div id="fitPetDesignBar" class="fitPetDesignBar" hidden></div>
        <div class="fitWindowActions">
          <div class="fitActionsRight">
            <span class="fitHelpTooltip" tabindex="0" aria-label="Aide sur la sélection">?
              <span><b>Ctrl</b> : sélection multiple<br><b>Maj</b> : tous les exemplaires identiques<br><b>Double-clic</b> : équiper / déséquiper<br><b>Ctrl + double-clic</b> : tout déséquiper</span>
            </span>
            <button id="fitBtnAnnuler" class="secondary" type="button">Annuler</button>
            <button id="fitBtnResetAll" class="secondary" type="button">Tout retirer</button>
            <button id="fitBtnPresets" class="secondary" type="button">Presets</button>
          </div>
        </div>
      </aside>

      <section class="fitLoadoutPane">
        <div id="fitDroneWorkspace" class="fitDroneWorkspace" hidden></div>
        <div id="fitPetWorkspace" class="fitPetWorkspace" hidden></div>
        <div class="fitSlotsScroll">
          <section class="fitSlotGroup" data-slot-type="lasers">
            <div class="fitGroupTitle"><span>LASERS</span></div>
            <div id="fitSlotsLasers" class="slotGrid"></div>
          </section>
          <section class="fitSlotGroup" data-slot-type="gens">
            <div class="fitGroupTitle"><span>GÉNÉRATEURS</span></div>
            <div id="fitSlotsGens" class="slotGrid"></div>
          </section>
          <section class="fitSlotGroup" data-slot-type="extras">
            <div class="fitGroupTitle"><span>EXTRAS</span></div>
            <div id="fitSlotsExtras" class="slotGrid"></div>
          </section>
          <section class="fitSlotGroup" data-slot-type="particle">
            <div class="fitGroupTitle"><span>CANON À PARTICULES</span></div>
            <div id="fitSlotsParticle" class="slotGrid"></div>
          </section>
          <section class="fitSlotGroup" data-slot-type="shipMods">
            <div class="fitGroupTitle"><span>MODULES</span><small><span id="shipModsCount">4</span></small></div>
            <div id="fitSlotsShipMods" class="slotGrid slotGridModules"></div>
          </section>
        </div>
      </section>

      <aside class="fitInventoryPane">
        <div class="fitInvScroll">
          <div id="fitInvGrid" class="invGrid"></div>
          <div class="fitModulesHeading">
            <span class="fitModulesHeadingText">Module(s)</span>
            <div class="tdmShipCombo fitModuleFilterCombo" id="fitModuleFilterCombo">
              <button type="button" id="fitModuleFilterBtn" class="tdmShipBtn" aria-haspopup="listbox" aria-expanded="false">
                <span id="fitModuleFilterLabel" class="tdmShipBtnLabel">Tous types</span>
                <span class="tdmShipChevron" aria-hidden="true">▾</span>
              </button>
              <div class="tdmShipPopup" id="fitModuleFilterPopup" role="listbox" aria-label="Filtrer les modules" hidden></div>
            </div>
          </div>
          <div id="fitShipModules" class="fitShipModules"></div>
        </div>
      </aside>
    </div>

    <div id="fitCopyOverlay" class="fitPresetOverlay">
      <div class="fitCopyWindow" role="dialog" aria-labelledby="fitCopyTitle">
        <div class="fitCopyBar">
          <span class="fitCopyBarIcon" title="Fermer"><svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg></span>
          <span id="fitCopyTitle" class="fitCopyBarTitle">Copier sur un vaisseau</span>
          <button id="fitCopyClose" class="fitCopyClose" type="button" title="Réduire" aria-label="Réduire"></button>
        </div>
        <div class="fitCopyBody">
          <p id="fitCopyShipInfo" class="fitCopyInfo">Copie la config affichée : vaisseau, drones, P.E.T et cosmétiques. L'équipement de la config choisie est remplacé.</p>
          <label class="fitCopyRow" for="fitCopyShipSelect"><span>Vaisseau</span><select id="fitCopyShipSelect"></select></label>
          <label class="fitCopyRow" for="fitCopyCfgSelect"><span>Configuration</span><select id="fitCopyCfgSelect"><option value="1">Config 1</option><option value="2">Config 2</option><option value="both">Les 2 configs</option></select></label>
        </div>
        <div class="fitCopyFoot">
          <span id="fitCopySummary" class="fitCopySummary"></span>
          <button id="fitBtnCopyShipGo" class="fitCopyGo" type="button">Copier</button>
        </div>
      </div>
    </div>
    <div id="presetOverlay" class="fitPresetOverlay">
      <div class="fitPresetWindow">
        <header>
          <div><strong>Presets d'équipement</strong><span>Sauvegarde les configs 1 et 2 complètes : vaisseau, drones, P.E.T, effets et cosmétiques.</span></div>
          <button id="presetClose" class="secondary" type="button">Fermer</button>
        </header>
        <label class="fitPresetField"><span>Nouveau preset</span><input id="fitPresetName" class="fitInput" placeholder="Nom de la configuration" /></label>
        <button id="fitBtnSavePreset" class="primary" type="button">Sauvegarder les configs 1 et 2</button>
        <div class="fitPresetDivider"></div>
        <label class="fitPresetField"><span>Presets enregistrés</span><select id="fitPresetSelect" class="fitSelect"><option value="">— Choisir —</option></select></label>
        <div class="fitPresetActions">
          <button id="fitBtnLoadPreset" class="primary" type="button">Appliquer</button>
          <button id="fitBtnDeletePreset" class="secondary" type="button">Supprimer</button>
        </div>
      </div>
    </div>
  `;

  overlay.appendChild(card);
  const host = document.getElementById("hangarWindow") || document.getElementById("profileWindow") || document.body;
  host.appendChild(overlay);
  const returnZone = card.querySelector(".fitInventoryPane");
  const loadoutZone = card.querySelector(".fitLoadoutPane");
  card.querySelectorAll("[data-fit-section]").forEach(button => button.addEventListener("click", () => setFitSection(button.dataset.fitSection)));
  loadoutZone?.addEventListener("dragover", (event) => {
    if (event.dataTransfer.types.includes("application/x-orbit-slot") || event.dataTransfer.types.includes("application/x-orbit-drone-design")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    updateFitDropHighlights();
  });
  loadoutZone?.addEventListener("dragleave", (event) => {
    if (!loadoutZone.contains(event.relatedTarget)) clearFitDropHighlights();
  });
  loadoutZone?.addEventListener("drop", (event) => {
    clearFitDropHighlights();
    if (event.defaultPrevented || event.dataTransfer.types.includes("application/x-orbit-slot") || event.dataTransfer.types.includes("application/x-orbit-drone-design")) return;
    event.preventDefault();
    let itemIds = [];
    try { itemIds = JSON.parse(event.dataTransfer.getData("application/x-orbit-items") || "[]"); } catch {}
    const fallbackItemId = event.dataTransfer.getData("text/plain");
    if (!itemIds.length && fallbackItemId) itemIds = [fallbackItemId];
    if (!itemIds.length) return;
    const preferredSlotType = event.target.closest(".fitSlotGroup")?.dataset.slotType || null;
    clearFitSelection();
    itemIds.forEach((itemId, index) => fitState.selectedCopies.set(`drop#${index}`, itemId));
    equipSelectedInventoryItems(preferredSlotType);
  });
  returnZone?.addEventListener("dragover", (event) => {
    const equippedDrag = event.dataTransfer.types.includes("application/x-orbit-slot")
      || event.dataTransfer.types.includes("application/x-orbit-drone-design")
      || event.dataTransfer.types.includes("application/x-orbit-pet-slot");
    if (!equippedDrag) return;
    event.preventDefault();
    returnZone.classList.add("dragReturnActive");
  });
  returnZone?.addEventListener("dragleave", (event) => {
    if (!returnZone.contains(event.relatedTarget)) returnZone.classList.remove("dragReturnActive");
  });
  returnZone?.addEventListener("drop", (event) => {
    returnZone.classList.remove("dragReturnActive");
    const rawDesign = event.dataTransfer.getData('application/x-orbit-drone-design');
    if (rawDesign) {
      event.preventDefault();
      try {
        const source = JSON.parse(rawDesign);
        removeDroneDesignDrafts(source.droneIds || [source.droneId]);
      } catch {}
      return;
    }
    const raw = event.dataTransfer.getData("application/x-orbit-slot");
    const rawGroup = event.dataTransfer.getData("application/x-orbit-slots");
    const rawPetSlot = event.dataTransfer.getData("application/x-orbit-pet-slot");
    if (!raw && !rawGroup && !rawPetSlot) return;
    event.preventDefault();
    try {
      if (fitState.section === "drones") {
        // Retour d'un équipement de drone vers l'inventaire (un ou plusieurs slots).
        let sources = [];
        if (rawGroup) { try { sources = JSON.parse(rawGroup); } catch {} }
        if (!sources.length) { try { const p = JSON.parse(raw); if (p?.droneId != null) sources = [p]; } catch {} }
        sources = sources.filter((source) => source?.droneId != null && Number.isInteger(source?.slot));
        if (!sources.length) return;
        const fresh = getCurrentUserFull();
        if (!fresh) return;
        const grouped = new Map();
        sources.forEach((source) => {
          if (!grouped.has(source.droneId)) grouped.set(source.droneId, new Set());
          grouped.get(source.droneId).add(source.slot);
        });
        const fits = [];
        for (const [droneId, slots] of grouped) {
          const drone = fresh.drones?.items?.find((entry) => entry.id === droneId);
          const baseFit = drone ? droneFitForState(drone) : null;
          if (!drone || !Array.isArray(baseFit?.equipment)) continue;
          const equipment = [...baseFit.equipment];
          for (const slot of slots) if (equipment[slot] != null) equipment[slot] = null;
          if (equipment.every((value, index) => value === baseFit.equipment[index])) continue;
          fits.push({ droneId, fit: { ...baseFit, equipment }, configNo: fitState.configNo, hangarId: fitState.hangarId });
        }
        if (!fits.length) return;
        // Brouillon local : appliqué seulement via Appliquer (en base).
        // Comme le vaisseau : on tasse tout en haut à gauche après retrait.
        for (const { droneId, fit } of fits) {
          const drone = fresh.drones?.items?.find((entry) => entry.id === droneId);
          const size = drone ? Math.max(0, Number(DRONE_TYPES[drone.type]?.slots) || fit.equipment.length) : fit.equipment.length;
          fitState.droneDrafts[droneId] = { equipment: compactDroneEquipment(fit.equipment, size), ability: fit.ability || null };
        }
        clearFitSelection();
        showFitError("");
        renderDroneEquipment(user);
        renderInventoryPalette();
        return;
      }
      if (fitState.section === "pet") {
        // Retour d'un équipement P.E.T vers l'inventaire.
        let removals = [];
        try {
          const rawPet = event.dataTransfer.getData("application/x-orbit-pet-slot");
          if (rawPet) { const p = JSON.parse(rawPet); if (p?.group && Number.isInteger(p?.slot)) removals = [{ group: p.group, slot: p.slot }]; }
        } catch {}
        if (fitState.selectedPetSlots.size) {
          removals = [...fitState.selectedPetSlots.keys()].map((key) => {
            const [, group, rawSlot] = String(key).split("#");
            return { group, slot: Number(rawSlot) };
          }).filter((r) => r.group && Number.isInteger(r.slot));
        }
        if (!removals.length) return;
        const fresh = getCurrentUserFull();
        if (!fresh || fresh.pet?.owned !== true) return;
        const baseFit = petFitForState(fresh.pet);
        const nextFit = {
          lasers: [...(baseFit?.lasers || [])],
          generators: [...(baseFit?.generators || [])],
          gears: [...(baseFit?.gears || [])],
          protocols: [...(baseFit?.protocols || [])],
          ability: baseFit?.ability || null,
        };
        for (const { group, slot } of removals) {
          if (Array.isArray(nextFit[group]) && nextFit[group][slot] != null) nextFit[group][slot] = null;
        }
        // Brouillon local : appliqué seulement via Appliquer (en base).
        // Comme le vaisseau : on tasse tout en haut à gauche après retrait.
        fitState.petDraft = compactPetFit({ ...nextFit }, petSizesFor(fresh.pet));
        clearFitSelection();
        showFitError("");
        renderPetEquipment(user);
        renderInventoryPalette();
        return;
      }
      const sources = rawGroup ? JSON.parse(rawGroup) : [JSON.parse(raw)];
      for (const source of sources) {
        if (Array.isArray(fitState.draft[source.slotType])) fitState.draft[source.slotType][source.index] = null;
      }
      compactCurrentFit();
      clearFitSelection();
      showFitError("");
      renderSlots();
      renderInventoryPalette();
      renderShipModulesList();
    } catch {}
  });
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeFitModal();
  });
  // Drag fluide : coupe transitions/animations pendant le glisser (voir CSS
  // .fitDragging). Capture : un seul point d'accroche pour tous les slots.
  // Filtre de la liste Module(s) : faculté ou rareté (MODULE_FILTER_OPTIONS).
  const setFitModuleFilterOpen = (open) => {
    const btn = card.querySelector("#fitModuleFilterBtn");
    const popup = card.querySelector("#fitModuleFilterPopup");
    if (!btn || !popup) return;
    if (open) popup.innerHTML = moduleFilterOptionsHtml(fitModuleFilter);
    popup.hidden = !open;
    btn.setAttribute("aria-expanded", String(!!open));
  };
  card.addEventListener("click", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest("#fitModuleFilterBtn")) {
      const popup = card.querySelector("#fitModuleFilterPopup");
      setFitModuleFilterOpen(!!popup?.hidden);
      return;
    }
    const opt = target.closest("#fitModuleFilterPopup .tdmShipOpt");
    if (opt) {
      fitModuleFilter = normalizeModuleFilter(opt.getAttribute("data-type"));
      const label = card.querySelector("#fitModuleFilterLabel");
      if (label) label.textContent = moduleFilterLabel(fitModuleFilter);
      setFitModuleFilterOpen(false);
      renderShipModulesList();
      return;
    }
    if (!target.closest("#fitModuleFilterCombo")) setFitModuleFilterOpen(false);
  });
  card.addEventListener("dragstart", () => card.classList.add("fitDragging"), true);
  card.addEventListener("dragend", () => card.classList.remove("fitDragging"), true);
  card.addEventListener("drop", () => card.classList.remove("fitDragging"), true);
  return overlay;
}

// ------------------------------------
// FIT STATE
// ------------------------------------
let fitOverlayEl = null;
// Filtre de la liste Module(s) du hangar ("" = tous). Gardé pendant la session.
let fitModuleFilter = "";

let fitState = {
  hangarId: null,
  configNo: 1,
  selectedItemId: null,
  selectedCopyKey: null,
  selectedCopies: new Map(),
  selectedSlots: new Map(), // émet le changement
  selectedDroneSlots: new Map(),
  selectedDroneDesigns: new Map(),
  selectedDroneCosmetics: new Map(), // droneId -> itemId (case Cosmétique)
  selectedPetSlots: new Map(),
  draggedItemIds: [],
  draft: null,
  // Brouillons locaux drones/REX (jamais persistés sans Appliquer).
  droneDrafts: null, // { [droneId]: { equipment: [...], ability } }
  cosmeticDrafts: null, // { "<hangarId>#<config>": { [droneId]: itemId|null } }
  petDraft: null, // { lasers, generators, gears, protocols, ability }
  petDesign: null, // design P.E.T de la config éditée (id PET_DESIGNS ou null = base)
  // Brouillons mis de côté par config (1/2) quand on bascule sans appliquer.
  stash: null,
  used: null,
  slots: { lasers: 15, gens: 15, extras: 15, particle: PARTICLE_SLOTS, shipMods: 4 },
  section: "ship",
  droneId: null,
};

// Double-clic manuel : chaque clic reconstruit les grilles (vaisseau, drones,
// P.E.T, modules), la cellule d'origine est détruite avant que le dblclick
// natif ne se produise. On détecte 2 clics < 350 ms sur la même cible.
const fitDblClick = { key: null, at: 0 };
function fitConsumeDoubleClick(key) {
  const now = Date.now();
  const dbl = fitDblClick.key === key && now - fitDblClick.at < 350;
  if (dbl) {
    fitDblClick.key = null;
    fitDblClick.at = 0;
  } else {
    fitDblClick.key = key;
    fitDblClick.at = now;
  }
  return dbl;
}

// Accès équipement en direct (base ou non). L'ouverture du hangar est libre,
// mais Appliquer + édition du vaisseau exigent la base.
function fitApplyAccess() {
  try {
    const access = getHangarActionAccess("equip");
    return access && access.ok ? { ok: true } : { ok: false, error: access?.error || "Hors base." };
  } catch {
    return { ok: false, error: "Hors base." };
  }
}

// Vaisseau intouchable hors base (ni ajout ni retrait).
function shipEditLocked() {
  if (fitState?.hangarId == null) return false;
  return !fitApplyAccess().ok;
}

// Bouton(s) Sauvegarder grisé(s) hors base (barre de titre équipement).
function refreshFitApplyButton() {
  const access = fitApplyAccess();
  document.querySelectorAll("#fitBtnSave, #fitTitlebarSave").forEach((btn) => {
    btn.disabled = !access.ok;
    btn.title = access.ok ? "Sauvegarder l'équipement" : (access.error || "Sauvegarder (base requise)");
  });
}

// Snapshot stockage -> brouillons locaux (vaisseau + drones + REX).
// Construit les brouillons complets (vaisseau + drones + P.E.T) d'une config.
// src = config d'un preset ({ ship, drones, pet }) ; null = équipement enregistré.
function buildFitDraftsFor(hangarId, configNo, src = null) {
  const h = (user?.hangars || []).find((x) => x?.id === hangarId);
  if (!h) return null;
  const cfgKey = String(Number(configNo) === 2 ? 2 : 1);
  const baseSlots = getShipSlots(h.shipId);
  const baseFit = src ? sanitizePresetDraft(src.ship, user) : getFitForConfig(h, configNo);
  const slots = fitSlotsWithExtras(baseSlots, baseFit?.extras);
  const draft = compactFitDraft({
    lasers: normalizeFitArray(baseFit?.lasers, slots.lasers),
    gens: normalizeFitArray(baseFit?.gens, slots.gens),
    extras: normalizeFitArray(baseFit?.extras, slots.extras),
    particle: normalizeFitArray(baseFit?.particle, slots.particle),
    shipMods: normalizeFitArray(baseFit?.shipMods, slots.shipMods),
  }, slots);
  const validId = (id) => (id && findCatalogItem(String(id)) ? String(id) : null);
  const droneDrafts = {};
  for (const drone of user?.drones?.items || []) {
    let f = null;
    if (src) {
      // Drone absent du preset (acheté depuis) : laissé vide.
      const pf = src.drones?.[drone.id] || null;
      f = {
        equipment: (Array.isArray(pf?.equipment) ? pf.equipment : []).map(validId),
        ability: getDroneDesign(pf?.ability)?.itemId || null,
      };
    } else {
      try { f = getDroneFit(drone, hangarId, configNo); } catch {}
      f = f || drone?.fits?.[cfgKey] || drone?.fit || null;
    }
    // Normalisé à la taille des slots : jamais de tableau riquiqui qui
    // décale/masque des emplacements (sinon "slots vides" impossibles à remplir).
    const size = Math.max(0, Number(DRONE_TYPES[drone.type]?.slots) || (f?.equipment || []).length);
    const equipment = Array.from({ length: size }, (_, i) => f?.equipment?.[i] || null);
    droneDrafts[drone.id] = {
      equipment: compactDroneEquipment(equipment, size),
      ability: f?.ability || null,
    };
  }
  let pf = null;
  if (src) {
    const sp = src.pet || null;
    pf = sp ? {
      lasers: (sp.lasers || []).map(validId),
      generators: (sp.generators || []).map(validId),
      gears: (sp.gears || []).map(validId),
      protocols: (sp.protocols || []).map(validId),
      ability: sp.ability || null,
      design: alreadyOwnsPetDesign(user, sp.design) ? String(sp.design) : null,
    } : null;
  } else {
    try { pf = getPetFit(user?.pet, hangarId, configNo); } catch {}
    pf = pf || user?.pet?.fits?.[cfgKey] || user?.pet?.fit || null;
  }
  // Normalisé à la taille des slots du niveau : pareil, aucun slot fantôme.
  const petLevelInit = Math.max(0, Number(user?.pet?.level) || getPetLevel(user?.pet?.exp));
  const petSizes = getPetSlots(petLevelInit);
  const padGroup = (arr, size) => Array.from({ length: Math.max(0, size) }, (_, i) => arr?.[i] || null);
  const petDraft = compactPetFit({
    lasers: padGroup(pf?.lasers, petSizes.lasers),
    generators: padGroup(pf?.generators, petSizes.generators),
    gears: padGroup(pf?.gears, petSizes.gears),
    protocols: padGroup(pf?.protocols, petSizes.protocols),
    ability: pf?.ability || null,
  }, petSizes);
  return { draft, droneDrafts, petDraft, petDesign: pf?.design || null };
}

function initFitDrafts(hangarId, configNo, src = null) {
  const h = (user?.hangars || []).find((x) => x?.id === hangarId);
  if (!h) return false;
  const built = buildFitDraftsFor(hangarId, configNo, src);
  if (!built) return false;
  fitState.slots = getShipSlots(h.shipId);
  applyExtraSlotBonus(built.draft?.extras);
  fitState.draft = built.draft;
  fitState.droneDrafts = built.droneDrafts;
  fitState.petDraft = built.petDraft;
  fitState.petDesign = built.petDesign;
  // Anciennes sauvegardes avec trous : on tasse tout en haut à gauche dès l'ouverture.
  fitState.draft = compactFitDraft(fitState.draft, fitState.slots);
  compactAllDroneDrafts();
  compactCurrentPetDraft();
  return true;
}

// ✅ Drones exclusifs par hangar : lit le fit du drone pour le hangar + config en cours d'édition.
// Brouillon local prioritaire quand le modal est ouvert (jamais persisté sans Appliquer).
function droneFitForState(drone) {
  try {
    if (fitState?.hangarId != null && fitState?.droneDrafts && Object.prototype.hasOwnProperty.call(fitState.droneDrafts, drone?.id)) {
      return fitState.droneDrafts[drone.id];
    }
    if (fitState?.hangarId != null && typeof getDroneFit === "function") {
      const f = getDroneFit(drone, fitState.hangarId, fitState.configNo);
      if (f) return f;
    }
  } catch {}
  const cfgKey = String(Number(fitState?.configNo) === 2 ? 2 : 1);
  return drone?.fits?.[cfgKey] || drone?.fit || { equipment: [], ability: null };
}

// ✅ P.E.T exclusif par hangar (vaisseau) + config 1/2, même pattern que les drones.
// Groupes d'emplacements P.E.T (officiel : lasers / générateurs-boucliers / gears / protocoles).
const PET_FIT_GROUPS = Object.freeze([
  { key: "lasers", label: "LASERS", hint: "laser", accepts: "Un laser" },
  { key: "generators", label: "GÉNÉRATEURS", hint: "bouclier uniquement", accepts: "Un bouclier" },
  { key: "gears", label: "GEARS", hint: "puce P.E.T", accepts: "Un gear P.E.T" },
  { key: "protocols", label: "PROTOCOLES", hint: "protocole IA", accepts: "Un protocole P.E.T" },
]);

function petProtocolStatLabel(key) {
  if (key === "damage") return "dégâts laser du P.E.T";
  if (key === "shield") return "bouclier du P.E.T";
  if (key === "hp") return "HP du P.E.T";
  if (key === "alien") return "dégâts laser contre les NPC du P.E.T";
  if (key === "cargo") return "soute cargo du VAISSEAU";
  if (key === "radar") return "radar du P.E.T";
  if (key === "salvage") return "récolte du P.E.T";
  if (key === "aim") return "précision laser du P.E.T";
  if (key === "evasion") return "évitement du P.E.T";
  if (key === "eco") return "économie d'essence du P.E.T";
  return String(key || "");
}

function petItemGroup(itemId) {
  const it = itemId ? findCatalogItem(itemId) : null;
  if (!it || it.noPet === true) return null;
  if (it?.module?.type === "laser") return "lasers";
  if (it?.module?.type === "shield") return "generators";
  if (it?.petGear) return "gears";
  if (it?.petProtocol) return "protocols";
  return null;
}

function petFitForState(pet) {
  try {
    if (fitState?.hangarId != null && fitState?.petDraft) return fitState.petDraft;
    if (fitState?.hangarId != null && typeof getPetFit === "function") {
      const f = getPetFit(pet, fitState.hangarId, fitState.configNo);
      if (f) return f;
    }
  } catch {}
  const cfgKey = String(Number(fitState?.configNo) === 2 ? 2 : 1);
  return pet?.fits?.[cfgKey] || pet?.fit || { equipment: [], ability: null };
}

function setFitSection(section = "ship") {
  fitState.section = section === "drones" ? "drones" : section === "pet" ? "pet" : "ship";
  document.querySelectorAll("#fitCard [data-fit-section]").forEach(button => button.classList.toggle("active", button.dataset.fitSection === fitState.section));
  const shipSlots = document.querySelector("#fitCard .fitSlotsScroll");
  const droneWorkspace = document.getElementById("fitDroneWorkspace");
  const petWorkspace = document.getElementById("fitPetWorkspace");
  const configBar = document.getElementById("fitConfigBar");
  const inventoryPane = document.querySelector("#fitCard .fitInventoryPane");
  const inventoryFilter = document.getElementById("fitInvFilter");
  const card = document.getElementById("fitCard");
  card?.classList.toggle("droneMode", fitState.section === "drones");
  card?.classList.toggle("petMode", fitState.section === "pet");
  if (shipSlots) shipSlots.hidden = fitState.section !== "ship";
  if (droneWorkspace) droneWorkspace.hidden = fitState.section !== "drones";
  if (petWorkspace) petWorkspace.hidden = fitState.section !== "pet";
  renderPetDesignPicker();
  if (configBar) configBar.hidden = fitState.section !== "ship";
  if (inventoryPane) inventoryPane.hidden = false;
  if ((fitState.section === "drones" || fitState.section === "pet") && inventoryFilter) inventoryFilter.value = "all";
  if (fitState.section === "drones") renderDroneEquipment();
  if (fitState.section === "pet") renderPetEquipment();
  if (fitState.draft) renderInventoryPalette();
  refreshFitApplyButton();
}


function setDroneDesignDraft(droneId, value, sourceDroneId = null) {
  const draft = fitState.droneDrafts?.[droneId];
  if (!draft) return false;
  const design = getDroneDesign(value);
  if (value && !design) return showFitError("Cet emplacement accepte uniquement un design de drone."), false;
  if (sourceDroneId === droneId) return false;
  const source = sourceDroneId ? fitState.droneDrafts?.[sourceDroneId] : null;
  if (sourceDroneId && (!source || getDroneDesign(source.ability)?.itemId !== design?.itemId)) return false;
  const itemId = design?.itemId || null;
  const currentId = getDroneDesign(draft.ability)?.itemId;
  if (!source && itemId && itemId !== currentId && (computeUsage(fitState.draft)[itemId] || 0) >= ownedCount(user, itemId)) {
    return showFitError("Tous les exemplaires de ce design sont déjà équipés."), false;
  }
  if (source) source.ability = draft.ability || null;
  draft.ability = itemId;
  clearFitSelection(); showFitError("");
  renderDroneEquipment(user); renderInventoryPalette();
  return true;
}

// Case Cosmétique : brouillon propre à chaque hangar + config (comme la
// case Effet), enregistré uniquement par Sauvegarder ; Retour/fermer = rien
// ne change.
function cosmeticScopeKey(hangarId = fitState?.hangarId, configNo = fitState?.configNo) {
  return `${String(hangarId ?? "")}#${Number(configNo) === 2 ? 2 : 1}`;
}

function storedDroneCosmetic(drone, hangarId, configNo) {
  return getDroneCosmetic(getDroneCosmeticForHangar(drone, hangarId, Number(configNo) === 2 ? 2 : 1))?.itemId || null;
}

function ensureCosmeticDrafts(hangarId = fitState?.hangarId, configNo = fitState?.configNo) {
  fitState.cosmeticDrafts ??= {};
  const key = cosmeticScopeKey(hangarId, configNo);
  if (!fitState.cosmeticDrafts[key]) {
    fitState.cosmeticDrafts[key] = Object.fromEntries((user?.drones?.items || []).map(d => [d.id, storedDroneCosmetic(d, hangarId, configNo)]));
  }
  return fitState.cosmeticDrafts[key];
}

function droneCosmeticForState(drone) {
  if (fitState?.hangarId != null) {
    const drafts = ensureCosmeticDrafts();
    if (Object.prototype.hasOwnProperty.call(drafts, drone?.id)) return drafts[drone.id];
    return storedDroneCosmetic(drone, fitState.hangarId, fitState.configNo);
  }
  const h = (user?.hangars || []).find((x) => x?.active) || user?.hangars?.[0];
  return storedDroneCosmetic(drone, h?.id, h?.activeConfig);
}

function setDroneCosmeticDraft(droneId, value, sourceDroneId = null) {
  const drafts = ensureCosmeticDrafts();
  if (!Object.prototype.hasOwnProperty.call(drafts, droneId)) return false;
  const cos = value ? getDroneCosmetic(value) : null;
  if (value && !cos) return showFitError("Cet emplacement accepte uniquement un design cosmétique de drone."), false;
  if (sourceDroneId === droneId) return false;
  const fromSource = !!sourceDroneId && Object.prototype.hasOwnProperty.call(drafts, sourceDroneId);
  if (sourceDroneId && (!fromSource || drafts[sourceDroneId] !== cos?.itemId)) return false;
  const itemId = cos?.itemId || null;
  if (!fromSource && itemId && itemId !== drafts[droneId] && (computeUsage(fitState.draft)[itemId] || 0) >= ownedCount(user, itemId)) {
    return showFitError("Tous les exemplaires de ce design sont déjà équipés."), false;
  }
  if (fromSource) drafts[sourceDroneId] = drafts[droneId] || null;
  drafts[droneId] = itemId;
  clearFitSelection(); showFitError("");
  renderDroneEquipment(user); renderInventoryPalette();
  return true;
}

function removeDroneCosmeticDrafts(droneIds) {
  const drafts = ensureCosmeticDrafts();
  let removed = 0;
  for (const droneId of new Set(droneIds)) {
    if (!drafts[droneId]) continue;
    drafts[droneId] = null;
    removed++;
  }
  clearFitSelection(); showFitError("");
  renderDroneEquipment(user); renderInventoryPalette();
  return removed;
}

// Sauvegarder : pour chaque hangar + config modifié, retire d'abord les
// cosmétiques changés, puis pose les nouveaux (un échange entre deux drones
// ne bloque jamais sur les exemplaires).
function commitDroneCosmeticDrafts() {
  const scopes = fitState.cosmeticDrafts;
  if (!scopes) return { ok: true };
  for (const [key, drafts] of Object.entries(scopes)) {
    const cut = key.lastIndexOf("#");
    const hangarId = key.slice(0, cut);
    const configNo = Number(key.slice(cut + 1)) === 2 ? 2 : 1;
    if (!hangarId || !drafts) continue;
    const fresh = getCurrentUserFull();
    const changed = (fresh?.drones?.items || []).filter(d => Object.prototype.hasOwnProperty.call(drafts, d.id)
      && storedDroneCosmetic(d, hangarId, configNo) !== (drafts[d.id] || null));
    for (const drone of changed) {
      if (!storedDroneCosmetic(drone, hangarId, configNo)) continue;
      const res = saveCurrentUserDroneCosmetic(drone.id, null, hangarId, configNo);
      if (!res.ok) return res;
    }
    for (const drone of changed) {
      if (!drafts[drone.id]) continue;
      const res = saveCurrentUserDroneCosmetic(drone.id, drafts[drone.id], hangarId, configNo);
      if (!res.ok) return res;
    }
  }
  return { ok: true };
}

function removeDroneDesignDrafts(droneIds) {
  let removed = 0;
  for (const droneId of new Set(droneIds)) {
    const draft = fitState.droneDrafts?.[droneId];
    if (!draft?.ability) continue;
    draft.ability = null;
    removed++;
  }
  clearFitSelection(); showFitError("");
  renderDroneEquipment(user); renderInventoryPalette();
  return removed;
}

function renderDroneEquipment(userOverride) {
  const root = document.getElementById("fitDroneWorkspace");
  if (!root) return;
  if (userOverride) user = userOverride; else user = getCurrentUserFull();
  // Comme le vaisseau : affichage toujours tassé en haut à gauche (aucun trou).
  compactAllDroneDrafts();
  const drones = user?.drones?.items || [];
  if (!drones.length) { delete root.dataset.droneSignature; root.innerHTML = `<div class="fitDroneEmpty">Aucun drone. Achète ton premier Iris dans la boutique.</div>`; return; }
  const signature = JSON.stringify([fitState.hangarId, fitState.configNo,
    drones.map(drone => [drone.id, drone.type, drone.level, drone.exp, droneFitForState(drone), droneCosmeticForState(drone) || ""])]);
  if (root.dataset.droneSignature === signature && root.querySelector('.droneEquipmentCard')) {
    // Une selection ou un refresh identique conserve les boutons sous le curseur.
    root.querySelectorAll('[data-drone-design]').forEach(slot => slot.classList.toggle('selected', fitState.selectedDroneDesigns.has(slot.dataset.droneDesign)));
    root.querySelectorAll('[data-drone-cosmetic]').forEach(slot => slot.classList.toggle('selected', fitState.selectedDroneCosmetics.has(slot.dataset.droneCosmetic)));
    root.querySelectorAll('[data-drone-slot]').forEach(slot => slot.classList.toggle('selected', fitState.selectedDroneSlots.has(`${slot.dataset.droneId}#${slot.dataset.droneSlot}`)));
    refreshFitApplyButton();
    return;
  }
  root.dataset.droneSignature = signature;
  const designBonuses = getDroneDesignBonuses(user, fitState.hangarId, fitState.configNo, droneFitForState);
  root.innerHTML = `<div class="droneCards">${drones.map((drone,index)=>{
    const type=DRONE_TYPES[drone.type]; const next=DRONE_LEVEL_XP[drone.level]??DRONE_LEVEL_XP.at(-1);
    const pct=drone.level>=DRONE_MAX_LEVEL?100:Math.min(100,Math.floor(drone.exp/next*100));
    const fitForHangar=droneFitForState(drone);
    const selectedDesign = getDroneDesign(fitForHangar?.ability);
    const cosmetic = getDroneCosmetic(droneCosmeticForState(drone));
    const slots=(fitForHangar?.equipment || []).map((id,slotIndex)=>{
      const item=id?findCatalogItem(id):null;
      const selKey=`${drone.id}#${slotIndex}`;
      return `<button class="slotCell droneFitSlot${item ? ` filled rarity-${fitItemRarity(id, item).id}` : ""}${fitState.selectedDroneSlots.has(selKey)?" selected":""}" data-drone-id="${drone.id}" data-drone-slot="${slotIndex}" data-item-id="${item ? escapeHtml(String(id)) : ""}" title="${escapeHtml(item ? item.name + upgradeTitleSuffix(id, item) : "Dépose un laser ou un bouclier")}">${item?`<img src="${iconForItem(item)}" alt="">${upgradeBadgeHtml(id, item)}`:""}</button>`;
    }).join("");
    const xpText=drone.level>=DRONE_MAX_LEVEL?"Niveau maximal":`${formatNumber(Math.floor(drone.exp))} XP / ${formatNumber(next)} XP`;
    return `<article class="droneEquipmentCard"><img class="droneCardSprite" src="${cosmetic ? `/${cosmetic.still}` : `/${getDroneSpritePath({ type: drone.type, level: drone.level }, 21, selectedDesign?.id || null)}`}" alt="${escapeHtml(cosmetic?.name || selectedDesign?.name || type.name)}"><div class="droneCardIdentity"><strong>${type.name} ${index+1}</strong><span>Niveau ${drone.level} · ${xpText}</span></div><div class="droneCardDesignBonus">${escapeHtml(droneDesignBonusLabel(selectedDesign, designBonuses))}</div><div class="droneCardAbility"><label>EFFET</label><button class="droneDesignSlot${selectedDesign ? ` filled rarity-${fitItemRarity(selectedDesign.itemId, findCatalogItem(selectedDesign.itemId)).id}` : ''}${fitState.selectedDroneDesigns.has(drone.id) ? ' selected' : ''}" data-drone-design="${drone.id}" title="${selectedDesign ? escapeHtml(selectedDesign.name + ' · Maj : sélectionner tous · Ctrl : sélection multiple · Ctrl + double-clic : retirer la sélection') : 'Dépose un design de drone'}">${selectedDesign ? `<img src="${selectedDesign.icon}" alt="${escapeHtml(selectedDesign.name)}">` : ''}</button></div><div class="droneCardAbility droneCardCosmetic"><label>COSMÉTIQUE</label><button class="droneDesignSlot droneCosmeticSlot${cosmetic ? ` filled` : ''}${fitState.selectedDroneCosmetics.has(drone.id) ? ' selected' : ''}" data-drone-cosmetic="${drone.id}" title="${cosmetic ? escapeHtml(cosmetic.name + ' · Maj : sélectionner tous · Ctrl : sélection multiple · Ctrl + double-clic : retirer la sélection') : 'Dépose un design cosmétique de drone'}">${cosmetic ? `<img src="/${cosmetic.still}" alt="${escapeHtml(cosmetic.name)}">` : ''}</button></div><div class="droneCardSlots"><label>ÉQUIPEMENT</label><div>${slots}</div></div>${drone.level>=DRONE_MAX_LEVEL?"":`<div class="droneXp"><i style="width:${pct}%"></i></div>`}</article>`;
  }).join("")}</div>`;
  // Case Cosmétique : mêmes raccourcis que la case Effet, en brouillon.
  root.querySelectorAll('[data-drone-cosmetic]').forEach(slot => {
    const droneId = slot.dataset.droneCosmetic;
    const equipped = getDroneCosmetic(droneCosmeticForState({ id: droneId }));
    const itemId = equipped?.itemId;
    slot.addEventListener('click', event => {
      const mods = event.shiftKey ? 'shift' : event.ctrlKey || event.metaKey ? 'ctrl' : 'plain';
      if (mods === 'plain') {
        const selected = selectedInventoryItemIds().find(id => getDroneCosmetic(id));
        if (selected) return void setDroneCosmeticDraft(droneId, selected);
      }
      if (!itemId) return;
      if (mods !== 'shift' && fitConsumeDoubleClick(`drone-cosmetic:${droneId}:${mods}`)) {
        const ids = mods === 'ctrl' ? [...fitState.selectedDroneCosmetics.keys(), droneId] : [droneId];
        removeDroneCosmeticDrafts(ids);
        return;
      }
      if (mods === 'shift') {
        const matching = (user?.drones?.items || []).filter(d => droneCosmeticForState(d) === itemId);
        const allSelected = matching.length === fitState.selectedDroneCosmetics.size && matching.every(d => fitState.selectedDroneCosmetics.has(d.id));
        clearFitSelection();
        if (!allSelected) for (const drone of matching) fitState.selectedDroneCosmetics.set(drone.id, itemId);
      } else if (mods === 'ctrl') {
        fitState.selectedCopies.clear(); fitState.selectedSlots.clear(); fitState.selectedDroneSlots.clear(); fitState.selectedPetSlots.clear(); fitState.selectedDroneDesigns.clear();
        fitState.selectedItemId = null; fitState.selectedCopyKey = null;
        if (fitState.selectedDroneCosmetics.has(droneId)) fitState.selectedDroneCosmetics.delete(droneId);
        else fitState.selectedDroneCosmetics.set(droneId, itemId);
      } else {
        const deselect = fitState.selectedDroneCosmetics.size === 1 && fitState.selectedDroneCosmetics.has(droneId);
        clearFitSelection();
        if (!deselect) fitState.selectedDroneCosmetics.set(droneId, itemId);
      }
      showFitError(''); renderDroneEquipment(user); renderInventoryPalette(); refreshReturnSelectionButton();
    });
    slot.addEventListener('contextmenu', event => {
      event.preventDefault();
      removeDroneCosmeticDrafts(fitState.selectedDroneCosmetics.has(droneId) ? [...fitState.selectedDroneCosmetics.keys()] : [droneId]);
    });
    slot.addEventListener('dragover', event => {
      event.preventDefault(); event.stopPropagation();
      event.dataTransfer.dropEffect = event.dataTransfer.types.includes('application/x-orbit-drone-cosmetic') ? 'move' : 'copy';
      slot.classList.add('dragTarget');
    });
    slot.addEventListener('dragleave', () => slot.classList.remove('dragTarget'));
    slot.addEventListener('drop', event => {
      event.preventDefault(); event.stopPropagation();
      slot.classList.remove('dragTarget');
      let source = null;
      try { source = JSON.parse(event.dataTransfer.getData('application/x-orbit-drone-cosmetic') || 'null'); } catch {}
      const dropped = source?.itemId || event.dataTransfer.getData('text/plain');
      if (!getDroneCosmetic(dropped)) return showFitError("Cet emplacement accepte uniquement un design cosmétique de drone.");
      setDroneCosmeticDraft(droneId, dropped, source?.droneId);
    });
    slot.draggable = !!equipped;
    slot.addEventListener('dragstart', event => {
      if (!equipped) return event.preventDefault();
      if (!fitState.selectedDroneCosmetics.has(droneId)) {
        clearFitSelection(); fitState.selectedDroneCosmetics.set(droneId, equipped.itemId);
      }
      root.querySelectorAll('[data-drone-cosmetic]').forEach(candidate => candidate.classList.toggle('selected', fitState.selectedDroneCosmetics.has(candidate.dataset.droneCosmetic)));
      event.dataTransfer.setData('application/x-orbit-drone-cosmetic', JSON.stringify({ droneId, itemId: equipped.itemId }));
      event.dataTransfer.setData('text/plain', equipped.itemId);
      event.dataTransfer.effectAllowed = 'move';
    });
  });
  root.querySelectorAll('[data-drone-design]').forEach(slot => {
    const droneId = slot.dataset.droneDesign;
    const equipped = getDroneDesign(fitState.droneDrafts?.[droneId]?.ability);
    const itemId = equipped?.itemId;
    slot.addEventListener('click', event => {
      const mods = event.shiftKey ? 'shift' : event.ctrlKey || event.metaKey ? 'ctrl' : 'plain';
      if (mods === 'plain') {
        const selected = selectedInventoryItemIds().find(id => getDroneDesign(id));
        if (selected) return void setDroneDesignDraft(droneId, selected);
      }
      if (!itemId) return;
      if (mods !== 'shift' && fitConsumeDoubleClick(`drone-design:${droneId}:${mods}`)) {
        const ids = mods === 'ctrl' ? [...fitState.selectedDroneDesigns.keys(), droneId] : [droneId];
        removeDroneDesignDrafts(ids);
        return;
      }
      if (mods === 'shift') {
        const matching = (user?.drones?.items || []).filter(d => getDroneDesign(droneFitForState(d)?.ability)?.itemId === itemId);
        const allSelected = matching.length === fitState.selectedDroneDesigns.size && matching.every(d => fitState.selectedDroneDesigns.has(d.id));
        clearFitSelection();
        if (!allSelected) for (const drone of matching) fitState.selectedDroneDesigns.set(drone.id, itemId);
      } else if (mods === 'ctrl') {
        fitState.selectedCopies.clear(); fitState.selectedSlots.clear(); fitState.selectedDroneSlots.clear(); fitState.selectedPetSlots.clear();
        fitState.selectedItemId = null; fitState.selectedCopyKey = null;
        if (fitState.selectedDroneDesigns.has(droneId)) fitState.selectedDroneDesigns.delete(droneId);
        else fitState.selectedDroneDesigns.set(droneId, itemId);
      } else {
        const deselect = fitState.selectedDroneDesigns.size === 1 && fitState.selectedDroneDesigns.has(droneId);
        clearFitSelection();
        if (!deselect) fitState.selectedDroneDesigns.set(droneId, itemId);
      }
      showFitError(''); renderDroneEquipment(user); renderInventoryPalette();
    });
    slot.addEventListener('contextmenu', event => {
      event.preventDefault();
      removeDroneDesignDrafts(fitState.selectedDroneDesigns.has(droneId) ? [...fitState.selectedDroneDesigns.keys()] : [droneId]);
    });
    slot.addEventListener('dragover', event => {
      event.preventDefault(); event.stopPropagation();
      event.dataTransfer.dropEffect = event.dataTransfer.types.includes('application/x-orbit-drone-design') ? 'move' : 'copy';
      slot.classList.add('dragTarget');
    });
    slot.addEventListener('dragleave', () => slot.classList.remove('dragTarget'));
    slot.addEventListener('drop', event => {
      event.preventDefault(); event.stopPropagation();
      slot.classList.remove('dragTarget');
      let source = null;
      try { source = JSON.parse(event.dataTransfer.getData('application/x-orbit-drone-design') || 'null'); } catch {}
      const itemId = source?.itemId || event.dataTransfer.getData('text/plain');
      setDroneDesignDraft(droneId, itemId, source?.droneId);
    });
    slot.draggable = !!equipped;
    slot.addEventListener('dragstart', event => {
      if (!equipped) return event.preventDefault();
      if (!fitState.selectedDroneDesigns.has(droneId)) {
        clearFitSelection(); fitState.selectedDroneDesigns.set(droneId, equipped.itemId);
      }
      root.querySelectorAll('[data-drone-design]').forEach(candidate => candidate.classList.toggle('selected', fitState.selectedDroneDesigns.has(candidate.dataset.droneDesign)));
      event.dataTransfer.setData('application/x-orbit-drone-design', JSON.stringify({ droneId, itemId: equipped.itemId, droneIds: [...fitState.selectedDroneDesigns.keys()] }));
      event.dataTransfer.setData('text/plain', equipped.itemId);
      event.dataTransfer.effectAllowed = 'move';
    });
  });
  root.querySelectorAll("[data-drone-slot]").forEach(slot=>{
    const itemId=slot.dataset.itemId;
    slot.addEventListener("click",event=>{
      if(!itemId)return;
      const selKey=`${slot.dataset.droneId}#${slot.dataset.droneSlot}`;
      const mods = event.shiftKey ? "shift" : (event.ctrlKey || event.metaKey) ? "ctrl" : "plain";
      // Double-clic manuel : simple = ce slot, Ctrl = toute la sélection.
      if (mods !== "shift" && fitConsumeDoubleClick(`drone:${selKey}:${mods}`)) {
        if (mods !== "ctrl") clearFitSelection();
        const unequipDroneSlot = (key) => {
          const sep = key.lastIndexOf("#");
          const dId = key.slice(0, sep), sIdx = Number(key.slice(sep + 1));
          const cur = fitState.droneDrafts?.[dId];
          if (!cur || !Array.isArray(cur.equipment) || !Number.isInteger(sIdx)) return null;
          cur.equipment[sIdx] = null;
          return dId;
        };
        if (mods === "ctrl") {
          const affected = new Set();
          for (const key of [...fitState.selectedDroneSlots.keys()]) {
            const dId = unequipDroneSlot(key);
            if (dId) affected.add(dId);
          }
          const selfId = unequipDroneSlot(selKey);
          if (selfId) affected.add(selfId);
          for (const dId of affected) compactDroneDraft(dId);
        } else {
          fitState.selectedDroneSlots.set(selKey, itemId);
          const dId = unequipDroneSlot(selKey);
          if (dId) compactDroneDraft(dId);
        }
        clearFitSelection();
        showFitError("");
        renderDroneEquipment(user);
        renderInventoryPalette();
        return;
      }
      if(event.shiftKey){
        const matched=[...fitState.selectedDroneSlots.values()].filter(id=>id===itemId).length;
        const total = [...root.querySelectorAll("[data-drone-slot]")].filter(candidate => candidate.dataset.itemId === itemId).length;
        const alreadyFullySelected=matched===total&&matched===fitState.selectedDroneSlots.size;
        clearFitSelection();
        if(!alreadyFullySelected)root.querySelectorAll("[data-drone-slot]").forEach(candidate=>{if(candidate.dataset.itemId===itemId)fitState.selectedDroneSlots.set(`${candidate.dataset.droneId}#${candidate.dataset.droneSlot}`,itemId);});
      }else if(event.ctrlKey||event.metaKey){
        fitState.selectedDroneDesigns.clear(); fitState.selectedDroneCosmetics.clear();
        fitState.selectedCopies.clear();
        if(fitState.selectedDroneSlots.has(selKey))fitState.selectedDroneSlots.delete(selKey);
        else fitState.selectedDroneSlots.set(selKey,itemId);
      }else{
        const deselectOnly=fitState.selectedDroneSlots.size===1&&fitState.selectedDroneSlots.has(selKey);
        clearFitSelection();
        if(!deselectOnly)fitState.selectedDroneSlots.set(selKey,itemId);
      }
      showFitError("");
      renderDroneEquipment();renderInventoryPalette();
    });
    slot.addEventListener("dragover",event=>{event.preventDefault();event.dataTransfer.dropEffect=itemId?"move":"copy";const ids=Array.isArray(fitState.draggedItemIds)?fitState.draggedItemIds:[];if(ids.length&&!ids.some(droneItemPlaceable))return;slot.classList.add("dragTarget")});
    slot.addEventListener("dragleave",()=>slot.classList.remove("dragTarget"));
    slot.addEventListener("drop",event=>{
      event.preventDefault();event.stopPropagation();slot.classList.remove("dragTarget");
      const droppedId=event.dataTransfer.getData("text/plain");
      const type=droppedId?findCatalogItem(droppedId)?.module?.type:null;
      if (findCatalogItem(droppedId)?.petOnly) return showFitError("Objet P.E.T uniquement.");
      let srcDrone=null;
      try{const raw=event.dataTransfer.getData("application/x-orbit-slot");if(raw){const p=JSON.parse(raw);if(p&&p.droneId!=null&&p.slot!=null)srcDrone=p;}}catch{}
      if(srcDrone){
        const fresh=getCurrentUserFull();if(!fresh)return showFitError("Non connecté.");
        const target=fresh.drones?.items?.find(entry=>entry.id===slot.dataset.droneId);
        const source=fresh.drones?.items?.find(entry=>entry.id===srcDrone.droneId);
        if(!target || !source)return;
        const sourceIndex = Number(srcDrone.slot);
        const targetIndex = Number(slot.dataset.droneSlot);
        const sourceFit = droneFitForState(source);
        const targetFit = droneFitForState(target);
        if (!Number.isInteger(sourceIndex) || sourceFit?.equipment?.[sourceIndex] !== droppedId) return;
        if (source.id === target.id && sourceIndex === targetIndex) return;
        const moved = moveEquipmentSlots(sourceFit.equipment, targetFit.equipment, sourceIndex, targetIndex);
        if (!moved) return;
        const fits = [];
        if (source.id !== target.id) {
          fits.push({ droneId: source.id, fit: { ...sourceFit, equipment: moved.source } });
        }
        fits.push({ droneId: target.id, fit: { ...targetFit, equipment: moved.target } });
        // Brouillon local : appliqué seulement via Appliquer (en base).
        // Comme le vaisseau : on tasse tout en haut à gauche après déplacement.
        for (const { droneId, fit } of fits) {
          const droneEntry = droneId === source.id ? source : target;
          const size = Math.max(0, Number(DRONE_TYPES[droneEntry.type]?.slots) || fit.equipment.length);
          fitState.droneDrafts[droneId] = { equipment: compactDroneEquipment(fit.equipment, size), ability: fit.ability || null };
        }
        clearFitSelection();showFitError("");
        renderDroneEquipment(user);renderInventoryPalette();
        return;
      }
      if(type!=="laser"&&type!=="shield")return showFitError("Un drone accepte uniquement un laser ou un bouclier.");
      if((computeUsage(fitState.draft)[droppedId]||0)>=ownedCount(user,droppedId))return showFitError("Tous les exemplaires sont déjà équipés.");
      const fresh=getCurrentUserFull();if(!fresh)return;
      const drone=fresh.drones?.items?.find(entry=>entry.id===slot.dataset.droneId);if(!drone)return;
      const droneFit=droneFitForState(drone);
      // Comme le vaisseau : équipement toujours dans le slot libre le plus en haut à gauche.
      const size = Math.max(0, Number(DRONE_TYPES[drone.type]?.slots) || (droneFit?.equipment || []).length);
      const compacted = compactDroneEquipment(droneFit?.equipment || [], size);
      const freeIndex = compacted.findIndex((value) => !value);
      if (freeIndex < 0) return showFitError("Aucun emplacement de drone disponible");
      compacted[freeIndex] = droppedId;
      // Brouillon local : appliqué seulement via Appliquer (en base).
      fitState.droneDrafts[drone.id] = { equipment: [...compacted], ability: droneFit?.ability || null };
      clearFitSelection();showFitError("");
      renderDroneEquipment(user);renderInventoryPalette();
    });
    if(itemId){
      slot.draggable=true;
      slot.addEventListener("dragstart",event=>{
        if(!fitState.selectedDroneSlots.has(`${slot.dataset.droneId}#${slot.dataset.droneSlot}`)){
          clearFitSelection();
          fitState.selectedDroneSlots.set(`${slot.dataset.droneId}#${slot.dataset.droneSlot}`,itemId);
        }
        event.dataTransfer.setData("text/plain",itemId);
        event.dataTransfer.setData("application/x-orbit-slot",JSON.stringify({droneId:slot.dataset.droneId,slot:Number(slot.dataset.droneSlot)}));
        const slotted=[...fitState.selectedDroneSlots.entries()].map(([key,id])=>{const[droneId,s]=key.split("#");return{droneId,slot:Number(s),itemId:id};});
        event.dataTransfer.setData("application/x-orbit-slots",JSON.stringify(slotted));
        event.dataTransfer.effectAllowed="move";
        fitState.draggedItemIds=[itemId];
        slot.classList.add("dragging");
        updateFitDropHighlights();
      });
      slot.addEventListener("dragend",()=>{slot.classList.remove("dragging");fitState.draggedItemIds=[];clearFitDropHighlights();});
    }
  });
  root.addEventListener("dragover",event=>{
    if(!(event.dataTransfer.types.includes("application/x-orbit-items") || event.dataTransfer.types.includes("text/plain") || (Array.isArray(fitState.draggedItemIds) && fitState.draggedItemIds.length)))return;
    event.preventDefault();
    updateFitDropHighlights();
  });
  root.addEventListener("dragleave",event=>{if(!root.contains(event.relatedTarget))clearFitDropHighlights();});
  root.addEventListener("drop",()=>clearFitDropHighlights());
  refreshFitApplyButton();
}

// Sélecteur de design P.E.T (barre du haut, mode P.E.T) : designs possédés,
// un choix par config (brouillon fitState.petDesign, persisté via Sauvegarder).
let petDesignPickerOutsideBound = false;
function renderPetDesignPicker() {
  const bar = document.getElementById("fitPetDesignBar");
  if (!bar) return;
  const pet = user?.pet?.owned === true ? user.pet : null;
  bar.hidden = fitState.section !== "pet" || !pet;
  if (bar.hidden) return;
  const owned = [...new Set(user?.inventory?.petDesigns || [])].map(getPetDesign).filter(Boolean)
    .sort((a, b) => a.name.localeCompare(b.name));
  const current = owned.find((design) => design.id === fitState.petDesign) || null;
  const entry = (design) => `<img src="${design ? design.icon : getPetSpritePath(pet, 21)}" alt=""><span>${escapeHtml(design ? design.name : "Design de base")}</span>`;
  bar.innerHTML = `<div class="fitPetDesignPicker">`
    + `<button type="button" class="fitPetDesignBtn" aria-haspopup="listbox" aria-expanded="false" title="Design du P.E.T (config ${fitState.configNo})">${entry(current)}<b aria-hidden="true">▾</b></button>`
    + `<div class="fitPetDesignList" role="listbox" hidden>${[null, ...owned].map((design) =>
      `<button type="button" role="option" data-pet-design="${escapeHtml(design?.id || "")}"${(design?.id || null) === (current?.id || null) ? ` class="active" aria-selected="true"` : ""}>${entry(design)}</button>`).join("")}</div>`
    + `</div>`;
  const btn = bar.querySelector(".fitPetDesignBtn");
  const list = bar.querySelector(".fitPetDesignList");
  btn.addEventListener("click", () => {
    list.hidden = !list.hidden;
    btn.setAttribute("aria-expanded", String(!list.hidden));
  });
  list.querySelectorAll("[data-pet-design]").forEach((option) => option.addEventListener("click", () => {
    fitState.petDesign = option.dataset.petDesign || null;
    renderPetDesignPicker();
    refreshFitApplyButton();
  }));
  if (!petDesignPickerOutsideBound) {
    petDesignPickerOutsideBound = true;
    document.addEventListener("pointerdown", (event) => {
      const openList = document.querySelector("#fitPetDesignBar .fitPetDesignList:not([hidden])");
      if (openList && !event.target.closest?.("#fitPetDesignBar")) {
        openList.hidden = true;
        document.querySelector("#fitPetDesignBar .fitPetDesignBtn")?.setAttribute("aria-expanded", "false");
      }
    });
  }
}

function renderPetEquipment(userOverride) {
  const root = document.getElementById("fitPetWorkspace");
  if (!root) return;
  if (userOverride) user = userOverride; else user = getCurrentUserFull();
  // Comme le vaisseau : affichage toujours tassé en haut à gauche (aucun trou).
  compactCurrentPetDraft();
  const pet = user?.pet?.owned === true ? user.pet : null;
  if (!pet) {
    root.innerHTML = `<div class="fitDroneEmpty">Aucun P.E.T. Achète ton P.E.T dans la boutique (onglet P.E.T, 10 M crédits).</div>`;
    return;
  }
  const level = Math.max(0, Number(pet.level) || getPetLevel(pet.exp));
  const exp = Math.max(0, Number(pet.exp) || 0);
  const next = getPetNextLevelXp(level);
  const prevThreshold = getPetLevelXp(level);
  const pct = Math.min(100, Math.max(0, Math.floor(((exp - prevThreshold) / Math.max(1, next - prevThreshold)) * 100)));
  const fitForHangar = petFitForState(pet);
  const slotsByGroup = getPetSlots(level);
  const xpText = `${formatNumber(Math.floor(exp))} XP / ${formatNumber(next)} XP`;
  const groupPlaceholder = { lasers: "Dépose un laser", generators: "Dépose un bouclier", gears: "Dépose un gear P.E.T", protocols: "Dépose un protocole" };
  const groupsHtml = PET_FIT_GROUPS.map((group) => {
    const arr = Array.isArray(fitForHangar?.[group.key]) ? fitForHangar[group.key] : [];
    const filled = arr.filter(Boolean).length;
    const size = Number(slotsByGroup[group.key]) || 0;
    const buttons = arr.map((id, slotIndex) => {
      const item = id ? findCatalogItem(id) : null;
      const selKey = `pet#${group.key}#${slotIndex}`;
      return `<button class="slotCell droneFitSlot petFitSlot${item ? ` filled rarity-${fitItemRarity(id, item).id}` : ""}${fitState.selectedPetSlots.has(selKey) ? " selected" : ""}" data-pet-group="${group.key}" data-pet-slot="${slotIndex}" data-item-id="${item ? escapeHtml(String(id)) : ""}" title="${escapeHtml(item ? item.name + upgradeTitleSuffix(id, item) : groupPlaceholder[group.key])}">${item ? `<img src="${iconForItem(item)}" alt="">${upgradeBadgeHtml(id, item)}` : ""}</button>`;
    }).join("");
    return `<div class="petGroup"><label>${group.label} · ${filled}/${size}</label><div class="petGroupSlots">${buttons}</div></div>`;
  }).join("");
  root.innerHTML = `<div class="petCards">`
    + `<article class="petHeaderCard">`
    + `<div class="droneCardIdentity"><strong>P.E.T · Niveau ${level}</strong><span>${xpText} · +5 % de ton XP · ${escapeHtml(getPetLevelBonus(level))}</span></div>`
    + `<div class="droneXp"><i style="width:${pct}%"></i></div>`
    + `</article>`
    + `<article class="petSlotsCard"><div class="petGroups">${groupsHtml}</div>`
    + `</article></div>`;
  renderPetDesignPicker();
  root.querySelectorAll("[data-pet-slot]").forEach(slot => {
    const itemId = slot.dataset.itemId;
    const groupKey = slot.dataset.petGroup;
    const selKey = `pet#${groupKey}#${slot.dataset.petSlot}`;
    slot.addEventListener("click", event => {
      if (!itemId) return;
      const mods = event.shiftKey ? "shift" : (event.ctrlKey || event.metaKey) ? "ctrl" : "plain";
      // Double-clic manuel : simple = ce slot, Ctrl = toute la sélection.
      if (mods !== "shift" && fitConsumeDoubleClick(`pet:${selKey}:${mods}`)) {
        const unequipPetSlot = (key) => {
          const parts = String(key).split("#");
          const group = parts[1], idx = Number(parts[2]);
          const draft = fitState.petDraft;
          if (!draft || !Array.isArray(draft[group]) || !Number.isInteger(idx)) return false;
          draft[group][idx] = null;
          return true;
        };
        if (mods === "ctrl") {
          for (const key of [...fitState.selectedPetSlots.keys()]) unequipPetSlot(key);
          unequipPetSlot(selKey);
        } else {
          clearFitSelection();
          unequipPetSlot(selKey);
        }
        compactCurrentPetDraft();
        clearFitSelection();
        showFitError("");
        renderPetEquipment(user);
        renderInventoryPalette();
        return;
      }
      // Maj : tous les exemplaires identiques (comme les drones).
      if (event.shiftKey) {
        const matched = [...fitState.selectedPetSlots.values()].filter(id => id === itemId).length;
        const total = PET_FIT_GROUPS.reduce((sum, group) => sum + (petFitForState(pet)?.[group.key] || []).filter(id => id === itemId).length, 0);
        const alreadyFullySelected = matched === total && matched === fitState.selectedPetSlots.size;
        clearFitSelection();
        if (!alreadyFullySelected) {
          const fit = petFitForState(pet);
          for (const group of PET_FIT_GROUPS) {
            (fit?.[group.key] || []).forEach((currentId, currentIndex) => {
              if (currentId === itemId) fitState.selectedPetSlots.set(`pet#${group.key}#${currentIndex}`, currentId);
            });
          }
        }
      } else if (event.ctrlKey || event.metaKey) {
        fitState.selectedDroneDesigns.clear(); fitState.selectedDroneCosmetics.clear();
        fitState.selectedCopies.clear();
        if (fitState.selectedPetSlots.has(selKey)) fitState.selectedPetSlots.delete(selKey);
        else fitState.selectedPetSlots.set(selKey, itemId);
      } else {
        const deselectOnly = fitState.selectedPetSlots.size === 1 && fitState.selectedPetSlots.has(selKey);
        clearFitSelection();
        if (!deselectOnly) fitState.selectedPetSlots.set(selKey, itemId);
      }
      showFitError("");
      renderPetEquipment(); renderInventoryPalette();
    });
    slot.addEventListener("dragover", event => { event.preventDefault(); event.dataTransfer.dropEffect = itemId ? "move" : "copy"; const ids = Array.isArray(fitState.draggedItemIds) ? fitState.draggedItemIds : []; if (ids.length && !ids.some((id) => petItemGroup(id) === groupKey)) return; slot.classList.add("dragTarget"); });
    slot.addEventListener("dragleave", () => slot.classList.remove("dragTarget"));
    slot.addEventListener("drop", event => {
      event.preventDefault(); event.stopPropagation(); slot.classList.remove("dragTarget");
      const droppedId = event.dataTransfer.getData("text/plain");
      if (!droppedId) return;
      const targetGroup = petItemGroup(droppedId);
      if (!targetGroup) return showFitError("Cet objet ne va pas sur le P.E.T.");
      if (targetGroup !== groupKey) {
        const want = PET_FIT_GROUPS.find(g => g.key === targetGroup);
        return showFitError(`Va dans ${want ? want.label : targetGroup} (glisse sur le bon groupe).`);
      }
      const fresh = getCurrentUserFull(); if (!fresh) return;
      if (fresh.pet?.owned !== true) return showFitError("P.E.T non possédé.");
      const baseFit = petFitForState(fresh.pet);
      const nextFit = {
        lasers: [...(baseFit?.lasers || [])],
        generators: [...(baseFit?.generators || [])],
        gears: [...(baseFit?.gears || [])],
        protocols: [...(baseFit?.protocols || [])],
        ability: baseFit?.ability || null,
      };
      // Déplacement slot REX -> slot REX (comme les drones) : on vide la source
      // au lieu de dupliquer. Échange si la cible est occupée et compatible.
      let srcPet = null;
      try {
        const raw = event.dataTransfer.getData("application/x-orbit-pet-slot");
        if (raw) { const p = JSON.parse(raw); if (p && p.group && Number.isInteger(p.slot)) srcPet = p; }
      } catch {}
      const targetIndex = Number(slot.dataset.petSlot);
      if (srcPet && (nextFit[srcPet.group]?.[srcPet.slot] || null) === droppedId) {
        if (srcPet.group === groupKey && srcPet.slot === targetIndex) return;
        const displaced = nextFit[groupKey][targetIndex] || null;
        if (displaced && petItemGroup(displaced) !== srcPet.group) {
          return showFitError("Emplacement occupé.");
        }
        nextFit[srcPet.group][srcPet.slot] = displaced;
        nextFit[groupKey][targetIndex] = droppedId;
        // Brouillon local : appliqué seulement via Appliquer (en base).
        // Comme le vaisseau : on tasse tout en haut à gauche après déplacement.
        fitState.petDraft = compactPetFit({ ...nextFit }, petSizesFor(fresh.pet));
        clearFitSelection(); showFitError("");
        renderPetEquipment(user); renderInventoryPalette();
        return;
      }
      const droppedItem = findCatalogItem(droppedId);
      const req = Math.max(0, Number(droppedItem?.petLevel) || 0);
      if (req > 0 && level < req) return showFitError(`Exige le P.E.T niveau ${req}.`);
      if ((computeUsage(fitState.draft)[droppedId] || 0) >= ownedCount(user, droppedId)) return showFitError("Tous les exemplaires sont déjà équipés.");
      // Comme le vaisseau : équipement toujours dans le slot libre le plus en haut à gauche.
      const compactedGroup = compactFitArray(nextFit[groupKey] || [], (petSizesFor(fresh.pet)[groupKey] ?? (nextFit[groupKey] || []).length));
      const freePetIndex = compactedGroup.findIndex((value) => !value);
      if (freePetIndex < 0) return showFitError("Aucun emplacement P.E.T disponible");
      compactedGroup[freePetIndex] = droppedId;
      nextFit[groupKey] = compactedGroup;
      // Brouillon local : appliqué seulement via Appliquer (en base).
      fitState.petDraft = compactPetFit({ ...nextFit }, petSizesFor(fresh.pet));
      clearFitSelection(); showFitError("");
      renderPetEquipment(user); renderInventoryPalette();
    });
    if (itemId) {
      slot.draggable = true;
      slot.addEventListener("dragstart", event => {
        if (!fitState.selectedPetSlots.has(selKey)) {
          clearFitSelection();
          fitState.selectedPetSlots.set(selKey, itemId);
        }
        event.dataTransfer.setData("text/plain", itemId);
        event.dataTransfer.setData("application/x-orbit-pet-slot", JSON.stringify({ group: groupKey, slot: Number(slot.dataset.petSlot) }));
        event.dataTransfer.effectAllowed = "move";
        fitState.draggedItemIds = [itemId];
        slot.classList.add("dragging");
        updateFitDropHighlights();
      });
      slot.addEventListener("dragend", () => { slot.classList.remove("dragging"); fitState.draggedItemIds = []; clearFitDropHighlights(); });
    }
  });
  root.addEventListener("dragover", event => {
    if(!(event.dataTransfer.types.includes("application/x-orbit-items") || event.dataTransfer.types.includes("text/plain") || (Array.isArray(fitState.draggedItemIds) && fitState.draggedItemIds.length)))return;
    event.preventDefault();
    updateFitDropHighlights();
  });
  root.addEventListener("dragleave", event => { if (!root.contains(event.relatedTarget)) clearFitDropHighlights(); });
  root.addEventListener("drop", () => clearFitDropHighlights());
  refreshFitApplyButton();
}

function clearFitSelection() {
  fitState.selectedItemId = null;
  fitState.selectedCopyKey = null;
  fitState.selectedCopies.clear();
  fitState.selectedSlots.clear();
  fitState.selectedDroneSlots.clear();
  fitState.selectedDroneDesigns.clear(); fitState.selectedDroneCosmetics.clear();
  fitState.selectedPetSlots.clear();
}

function refreshReturnSelectionButton() {
  const button = document.getElementById("fitBtnReturnSelection");
  if (button) button.disabled = fitState.selectedSlots.size === 0 && fitState.selectedDroneDesigns.size === 0 && fitState.selectedDroneCosmetics.size === 0;
}

function returnSelectedEquippedItems() {
  if (fitState.selectedDroneDesigns.size) return removeDroneDesignDrafts([...fitState.selectedDroneDesigns.keys()]);
  if (fitState.selectedDroneCosmetics.size) return removeDroneCosmeticDrafts([...fitState.selectedDroneCosmetics.keys()]);
  if (!fitState.draft || !fitState.selectedSlots.size) return;
  // Vaisseau intouchable hors base (ni ajout ni retrait).
  if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié.");
  for (const slotKey of fitState.selectedSlots.keys()) {
    const [slotType, rawIndex] = slotKey.split("#");
    const index = Number(rawIndex);
    if (Array.isArray(fitState.draft[slotType]) && Number.isInteger(index)) fitState.draft[slotType][index] = null;
  }
  compactCurrentFit();
  clearFitSelection();
  showFitError("");
  renderSlots();
  renderInventoryPalette();
  renderShipModulesList();
}

// CPU Emplacement : la capacité d'extras suit le brouillon (base du vaisseau
// + bonus du CPU équipé). Retirer le CPU fait retomber les extras en trop.
// Turbomines : même principe pour les lasers (02) et les générateurs (01),
// +1 par turbomine équipée.
function applyExtraSlotBonus(extras) {
  if (!fitState.slots) return;
  if (fitState.slots.extrasBase == null) fitState.slots.extrasBase = Number(fitState.slots.extras) || 0;
  if (fitState.slots.lasersBase == null) fitState.slots.lasersBase = Number(fitState.slots.lasers) || 0;
  if (fitState.slots.gensBase == null) fitState.slots.gensBase = Number(fitState.slots.gens) || 0;
  const slots = fitSlotsWithExtras({
    lasers: fitState.slots.lasersBase,
    gens: fitState.slots.gensBase,
    extras: fitState.slots.extrasBase,
  }, extras);
  fitState.slots.extras = slots.extras;
  fitState.slots.lasers = slots.lasers;
  fitState.slots.gens = slots.gens;
}
// Extras CPU : un seul de chaque (un seul par famille : réparation, visée,
// emplacement). Retire des ids à poser ceux dont la famille est déjà là.
function filterExtraDuplicates(current, ids) {
  const groups = new Set((Array.isArray(current) ? current : []).map((id) => getShipExtraDef(id)?.group).filter(Boolean));
  const out = [];
  let error = "";
  for (const id of ids) {
    const group = getShipExtraDef(id)?.group;
    if (group && groups.has(group)) {
      if (!error) error = shipExtraDuplicateError([id, id], (x) => findCatalogItem(x)?.name || x) || "";
      continue;
    }
    if (group) groups.add(group);
    out.push(id);
  }
  return { ids: out, error };
}
// Filet de sécurité (presets, anciens brouillons) : garde le 1er de chaque famille.
function dedupeDraftExtras() {
  const list = fitState.draft?.extras;
  if (!Array.isArray(list)) return;
  const seen = new Set();
  fitState.draft.extras = list.map((id) => {
    const group = getShipExtraDef(id)?.group;
    if (!group) return id;
    if (seen.has(group)) return null;
    seen.add(group);
    return id;
  });
}
function compactCurrentFit() {
  dedupeDraftExtras();
  if (fitState.draft) applyExtraSlotBonus(fitState.draft.extras);
  if (fitState.draft) fitState.draft = compactFitDraft(fitState.draft, fitState.slots);
}

// Drones / P.E.T : même règle que le vaisseau — aucun trou, tout poussé en haut à gauche.
function droneCapacityFor(drone) {
  return Math.max(0, Number(DRONE_TYPES[drone?.type]?.slots) || (droneFitForState(drone)?.equipment || []).length);
}

function petSizesFor(pet) {
  const level = Math.max(0, Number(pet?.level) || getPetLevel(pet?.exp));
  return getPetSlots(level);
}

function compactDroneDraft(droneId) {
  const drone = (user?.drones?.items || []).find((entry) => entry?.id === droneId);
  const current = droneId != null ? fitState.droneDrafts?.[droneId] : null;
  if (!current || !Array.isArray(current.equipment)) return;
  const size = drone ? droneCapacityFor(drone) : current.equipment.length;
  fitState.droneDrafts[droneId] = {
    equipment: compactDroneEquipment(current.equipment, size),
    ability: current.ability || null,
  };
}

function compactAllDroneDrafts() {
  if (!fitState.droneDrafts) return;
  for (const droneId of Object.keys(fitState.droneDrafts)) compactDroneDraft(droneId);
}

function compactCurrentPetDraft() {
  if (!fitState.petDraft) return;
  const sizes = petSizesFor(user?.pet);
  fitState.petDraft = compactPetFit(fitState.petDraft, sizes);
}

// Objet réservé au P.E.T : laser/bouclier petOnly, gear ou protocole.
// Visible uniquement dans la section P.E.T du hangar + badgé partout.
function isPetOnlyItem(it) {
  return !!(it && (it.petOnly || it.petGear || it.petProtocol));
}

function slotTypeForItem(itemId) {  if (isRouletteModuleId(itemId)) return "shipMods";
  if (findCatalogItem(itemId)?.petOnly) return null;
  const type = findCatalogItem(itemId)?.module?.type;
  if (type === "laser") return "lasers";
  if (type === "speed" || type === "shield") return "gens";
  if (type === "extra") return "extras";
  if (type === "particle") return "particle";
  return null;
}

function selectedInventoryItemIds() {
  return [...fitState.selectedCopies.values()];
}

function clearFitDropHighlights() {
  document.querySelectorAll("#fitCard .fitSlotGroup.dragCompatible").forEach((group) => group.classList.remove("dragCompatible"));
  document.querySelectorAll("#fitCard .droneFitSlot.dragCompatible").forEach((slot) => slot.classList.remove("dragCompatible"));
  document.querySelectorAll("#fitCard .droneFitSlot.dragging").forEach((slot) => slot.classList.remove("dragging"));
  document.querySelectorAll("#fitCard .petFitSlot.dragCompatible").forEach((slot) => slot.classList.remove("dragCompatible"));
  document.querySelectorAll("#fitCard .petFitSlot.dragging").forEach((slot) => slot.classList.remove("dragging"));
  document.querySelectorAll("#fitCard .fitSlotsScroll .slotCell.dragCompatible").forEach((slot) => slot.classList.remove("dragCompatible"));
  document.querySelectorAll("#fitCard .slotCell.dragTarget").forEach((slot) => slot.classList.remove("dragTarget"));
  document.querySelectorAll("#fitCard .droneFitSlot.dragTarget").forEach((slot) => slot.classList.remove("dragTarget"));
  document.querySelectorAll("#fitCard .petFitSlot.dragTarget").forEach((slot) => slot.classList.remove("dragTarget"));
}

function droneItemPlaceable(itemId) {
  if (!itemId || isRouletteModuleId(itemId)) return false;
  const it = findCatalogItem(itemId);
  if (!it || it.petOnly || it.petGear || it.petProtocol) return false;
  const t = it?.module?.type;
  return t === "laser" || t === "shield";
}

function updateFitDropHighlights() {
  clearFitDropHighlights();
  const draggedIds = Array.isArray(fitState.draggedItemIds) ? fitState.draggedItemIds.filter(Boolean) : [];
  if (!draggedIds.length) return;
  // ---- Vaisseau : un groupe par type (lasers / gens / extras / shipMods) ----
  // Les slots bleus viennent du CSS : `.fitSlotGroup.dragCompatible .slotCell`.
  const compatibleTypes = new Set(draggedIds.map(slotTypeForItem).filter(Boolean));
  // Modules roulette : ne surligne que si la famille correspond au hangar en cours.
  if (compatibleTypes.has("shipMods")) {
    const hangar = (user?.hangars || []).find((x) => x?.id === fitState.hangarId);
    const shipFamily = hangar ? getShipModuleFamilyId(hangar.shipId) : null;
    const allModules = Array.isArray(user?.inventory?.shipModules) ? user.inventory.shipModules : [];
    const anyCompatible = draggedIds.some((id) => {
      if (!isRouletteModuleId(id)) return false;
      const mod = allModules.find((entry) => entry?.id === id);
      if (!mod || !shipFamily) return true;
      return moduleFamilyId(mod) === shipFamily;
    });
    if (!anyCompatible) compatibleTypes.delete("shipMods");
  }
  compatibleTypes.forEach((slotType) => {
    document.querySelector(`#fitCard .fitSlotGroup[data-slot-type="${slotType}"]`)?.classList.add("dragCompatible");
  });
  // ---- Drones : lasers + boucliers uniquement, tous les slots concernés ----
  if (draggedIds.some(droneItemPlaceable)) {
    document.querySelectorAll(`#fitCard #fitDroneWorkspace [data-drone-slot]`).forEach((s) => s.classList.add("dragCompatible"));
  }
  // ---- P.E.T : uniquement le(s) groupe(s) concerné(s) par l'item glissé ----
  const petGroups = new Set(draggedIds.map(petItemGroup).filter(Boolean));
  petGroups.forEach((groupKey) => {
    document.querySelectorAll(`#fitCard #fitPetWorkspace [data-pet-group="${groupKey}"]`).forEach((s) => s.classList.add("dragCompatible"));
  });
}

function equipSelectedInventoryItems(preferredSlotType = null) {
  if (!fitState.draft) return 0;
  const selected = selectedInventoryItemIds();
  // Le module roulette coexiste avec la sélection d'inventaire : on équipe les deux.
  if (fitState.selectedItemId && !selected.includes(fitState.selectedItemId)) selected.push(fitState.selectedItemId);
  if (!selected.length) return 0;

  if (fitState.section === "drones") {
    const fresh = getCurrentUserFull();
    if (!fresh) return 0;
    const designItems = selected.filter(id => getDroneDesign(id));
    let designsAdded = 0;
    for (const itemId of designItems) {
      if ((computeUsage(fitState.draft)[itemId] || 0) >= ownedCount(fresh, itemId)) continue;
      const drone = fresh.drones?.items?.find(entry => !droneFitForState(entry)?.ability);
      if (!drone) break;
      fitState.droneDrafts[drone.id].ability = getDroneDesign(itemId).itemId;
      designsAdded++;
    }
    let cosmeticsAdded = 0;
    const cosDrafts = ensureCosmeticDrafts();
    for (const itemId of selected.filter(id => getDroneCosmetic(id))) {
      const cosId = getDroneCosmetic(itemId).itemId;
      if ((computeUsage(fitState.draft)[cosId] || 0) >= ownedCount(fresh, cosId)) continue;
      const target = (fresh.drones?.items || []).find(entry => Object.prototype.hasOwnProperty.call(cosDrafts, entry.id) && !cosDrafts[entry.id]);
      if (!target) break;
      cosDrafts[target.id] = cosId;
      cosmeticsAdded++;
    }
    designsAdded += cosmeticsAdded;
    // Comme le vaisseau : on tasse d'abord pour que le 1er libre soit bien en haut à gauche.
    compactAllDroneDrafts();
    const fits = [];
    // Suit les équipements déjà attribués dans cette boucle pour ce hangar/config.
    const pendingByDrone = new Map();
    const equipmentFor = (drone) => {
      if (pendingByDrone.has(drone.id)) return pendingByDrone.get(drone.id);
      const base = droneFitForState(drone);
      const size = Math.max(0, Number(DRONE_TYPES[drone.type]?.slots) || (base?.equipment || []).length);
      return [...compactDroneEquipment(base?.equipment || [], size)];
    };
    for (const itemId of selected) {
      if (findCatalogItem(itemId)?.petOnly) continue;
      const moduleType = findCatalogItem(itemId)?.module?.type;
      if (moduleType !== "laser" && moduleType !== "shield") continue;
      const drone = fresh.drones?.items?.find(entry => (equipmentFor(entry) || []).some(value => !value));
      if (!drone) break;
      const baseFit = droneFitForState(drone);
      const equipment = equipmentFor(drone);
      equipment[equipment.findIndex(value => !value)] = itemId;
      pendingByDrone.set(drone.id, equipment);
      fits.push({ droneId: drone.id, fit: { ...baseFit, equipment: [...equipment] }, configNo: fitState.configNo, hangarId: fitState.hangarId });
      // Met à jour l'objet frais pour que la prochaine itération voie l'emplacement occupé.
      const idx = fits.length - 1;
      // (pendingByDrone fait foi, pas besoin de muter fresh ici)
      void idx;
    }
    // Brouillon local : appliqué seulement via Appliquer (en base).
    // (une entrée fits par objet placé, comme applied côté sauvegarde).
    // Déjà tassé (1er libre = haut-gauche), on re-tasse par sécurité.
    for (const { droneId, fit } of fits) {
      const droneEntry = fresh.drones?.items?.find((entry) => entry.id === droneId);
      const size = droneEntry ? Math.max(0, Number(DRONE_TYPES[droneEntry.type]?.slots) || fit.equipment.length) : fit.equipment.length;
      fitState.droneDrafts[droneId] = { equipment: compactDroneEquipment(fit.equipment, size), ability: fit.ability || null };
    }
    const added = fits.length + designsAdded;
    clearFitSelection();
    showFitError(added ? "" : "Aucun emplacement de drone disponible");
    renderDroneEquipment(user);
    renderInventoryPalette();
    return added;
  }

  if (fitState.section === "pet") {
    const fresh = getCurrentUserFull();
    if (!fresh) return 0;
    if (fresh.pet?.owned !== true) return showFitError("P.E.T non possédé."), 0;
    const petLevel = Math.max(0, Number(fresh.pet.level) || getPetLevel(fresh.pet.exp));
    const baseFit = petFitForState(fresh.pet);
    // Comme le vaisseau : on tasse d'abord pour que le 1er libre soit bien en haut à gauche.
    const petSizes = petSizesFor(fresh.pet);
    const nextFit = compactPetFit({
      lasers: [...(baseFit?.lasers || [])],
      generators: [...(baseFit?.generators || [])],
      gears: [...(baseFit?.gears || [])],
      protocols: [...(baseFit?.protocols || [])],
      ability: baseFit?.ability || null,
    }, petSizes);
    let added = 0;
    let skippedGate = 0;
    // Compte les placements du lot en cours : computeUsage lit l'ancien brouillon,
    // sans ça le même exemplaire passait le contrôle à chaque itération.
    const pending = Object.create(null);
    for (const itemId of selected) {
      const group = petItemGroup(itemId);
      if (!group) continue;
      const it = findCatalogItem(itemId);
      const req = Math.max(0, Number(it?.petLevel) || 0);
      if (req > 0 && petLevel < req) { skippedGate++; continue; }
      if (((computeUsage(fitState.draft)[itemId] || 0) + (pending[itemId] || 0)) >= ownedCount(fresh, itemId)) continue;
      const freeIndex = nextFit[group].findIndex(value => !value);
      if (freeIndex < 0) continue;
      nextFit[group][freeIndex] = itemId;
      pending[itemId] = (pending[itemId] || 0) + 1;
      added++;
    }
    if (!added) return showFitError(skippedGate ? "Paliers de niveau P.E.T insuffisants ou plus de place" : "Aucun emplacement P.E.T disponible"), 0;
    // Brouillon local : appliqué seulement via Appliquer (en base).
    // Déjà tassé (1er libre = haut-gauche), on re-tasse par sécurité.
    fitState.petDraft = compactPetFit({ ...nextFit }, petSizesFor(fresh.pet));
    clearFitSelection();
    showFitError("");
    renderPetEquipment(user);
    renderInventoryPalette();
    return added;
  }

  // Vaisseau intouchable hors base (ni ajout ni retrait).
  if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié."), 0;
  compactCurrentFit();
  let added = 0;
  let extraDupError = "";
  // Extras d'abord : une turbomine posée ouvre son emplacement laser /
  // générateur avant que les lasers et générateurs de la sélection soient posés.
  for (const slotType of ["extras", "lasers", "gens", "particle"]) {
    if (preferredSlotType && preferredSlotType !== slotType) continue;
    if (slotType !== "extras" && added) compactCurrentFit();
    if (!Array.isArray(fitState.draft[slotType])) fitState.draft[slotType] = Array(Number(fitState.slots[slotType]) || 0).fill(null);
    let itemIds = selected.filter((itemId) => slotTypeForItem(itemId) === slotType);
    if (slotType === "extras") {
      const filtered = filterExtraDuplicates(fitState.draft.extras, itemIds);
      itemIds = filtered.ids;
      extraDupError = filtered.error;
    }
    const result = appendToFitSlots(fitState.draft[slotType], itemIds, fitState.slots[slotType]);
    fitState.draft[slotType] = result.values;
    added += result.added;
  }

  if (!preferredSlotType || preferredSlotType === "shipMods") {
    const allModules = Array.isArray(user?.inventory?.shipModules) ? user.inventory.shipModules : [];
    const hangar = (user?.hangars || []).find((x) => x?.id === fitState.hangarId);
    const shipFamily = hangar ? getShipModuleFamilyId(hangar.shipId) : null;
    const moduleIds = selected.filter((itemId) => slotTypeForItem(itemId) === "shipMods");
    let blockedSameType = null;
    let blockedFamily = false;
    for (const moduleId of moduleIds) {
      const module = allModules.find((entry) => entry?.id === moduleId);
      if (!module || fitState.draft.shipMods.includes(moduleId)) continue;
      if (shipFamily && moduleFamilyId(module) !== shipFamily) { blockedFamily = true; continue; }
      const sameTypeEquipped = fitState.draft.shipMods.some((equippedId) => {
        const equipped = allModules.find((entry) => entry?.id === equippedId);
        return equipped && equipped.type === module.type;
      });
      if (sameTypeEquipped) { blockedSameType = module.type; continue; }
      const result = appendToFitSlots(fitState.draft.shipMods, [moduleId], fitState.slots.shipMods);
      fitState.draft.shipMods = result.values;
      added += result.added;
    }
    if (!added && blockedSameType) {
      clearFitSelection();
      fitState.draggedItemIds = [];
      clearFitDropHighlights();
      showFitError(`1 seul module ${String(blockedSameType).toUpperCase()} par vaisseau (officiel) — glisse le nouveau sur le slot occupé pour le remplacer`);
      renderSlots();
      renderInventoryPalette();
      if (typeof renderShipModulesList === "function") renderShipModulesList();
      return added;
    }
    if (!added && blockedFamily) {
      clearFitSelection();
      fitState.draggedItemIds = [];
      clearFitDropHighlights();
      showFitError("Ce module n'est pas compatible avec ce vaisseau");
      renderSlots();
      renderInventoryPalette();
      if (typeof renderShipModulesList === "function") renderShipModulesList();
      return added;
    }
  }

  // Capacités à jour (CPU Emplacement, turbomines) pour l'affichage.
  if (added) compactCurrentFit();
  clearFitSelection();
  fitState.draggedItemIds = [];
  clearFitDropHighlights();
  showFitError(extraDupError || (added ? "" : "Aucun emplacement compatible disponible"));
  renderSlots();
  renderInventoryPalette();
  if (typeof renderShipModulesList === "function") renderShipModulesList();
  return added;
}

// Messages de la fenêtre Équipement : plus de bandeau dans la fenêtre, ils
// passent par les notifications du jeu (lignes en haut de l'écran + journal),
// comme « Vous avez reçu X crédits ». Texte vide = rien à afficher.
let lastFitError = { text: "", at: 0 };
function showFitError(text) {
  const message = String(text ?? "").trim();
  if (!message) return;
  // Même message répété aussitôt (glisser, double-clic) : une seule ligne.
  const now = Date.now();
  if (message === lastFitError.text && now - lastFitError.at < 1500) return;
  lastFitError = { text: message, at: now };
  const engine = window.__ORBIT_ENGINE__;
  if (engine?.showNotification) { engine.showNotification(message, 2, "error"); return; }
  setMsg(message, false);
}

function computeUsage(draft) {
  const map = Object.create(null);
  const all = [...(draft?.lasers || []), ...(draft?.gens || []), ...(draft?.extras || []), ...(draft?.particle || []), ...(draft?.shipMods || [])];
  // ✅ Comptage exclusif au hangar en cours d'édition (chaque vaisseau a ses propres drones + P.E.T).
  for (const drone of user?.drones?.items || []) {
    const fit = droneFitForState(drone);
    all.push(...(fit?.equipment || []), getDroneDesign(fit?.ability)?.itemId, droneCosmeticForState(drone));
  }
  if (user?.pet?.owned === true) {
    const petFit = petFitForState(user.pet);
    all.push(...(petFit?.lasers || []), ...(petFit?.generators || []), ...(petFit?.gears || []), ...(petFit?.protocols || []));
  }
  for (const id of all) {
    if (!id) continue;
    map[id] = (map[id] || 0) + 1;
  }
  return map;
}

function isRouletteModuleId(id) {
  return typeof id === "string" && id.startsWith("mod_");
}

function canPlaceItem(itemId, draft) {
  if (!itemId) return true;
  const owned = ownedCount(user, itemId);
  const used = computeUsage(draft)[itemId] || 0;
  return used < owned;
}

function isItemAllowedInSlot(slotType, itemId) {
  if (!itemId) return true;

  if (slotType === "shipMods") {
    if (!isRouletteModuleId(itemId)) return false;
    const allModules = Array.isArray(user?.inventory?.shipModules) ? user.inventory.shipModules : [];
    const module = allModules.find((entry) => entry?.id === itemId);
    if (!module) return true;
    const hangar = (user?.hangars || []).find((x) => x?.id === fitState.hangarId);
    if (!hangar) return true;
    return moduleFamilyId(module) === getShipModuleFamilyId(hangar.shipId);
  }

  const it = findCatalogItem(itemId);
  if (!it?.module || it.petOnly) return false;
  const t = it.module.type;

  if (slotType === "lasers") return t === "laser";
  if (slotType === "gens") return t === "speed" || t === "shield";
  if (slotType === "extras") return t === "extra";
  if (slotType === "particle") return t === "particle";
  return false;
}

// -------------------- Presets --------------------
// Presets persistés dans le compte (clé stable : hangarId), avec migration
// automatique de l'ancien localStorage `orbit_fit_presets:*`.
function loadPresets(u, hangarId) {
  try {
    const presets = getFitPresets(hangarId);
    return presets && typeof presets === "object" ? presets : {};
  } catch {
    return {};
  }
}

// Un preset peut référencer des objets vendus depuis : on neutralise les ids
// morts au chargement (catalogue disparu ou module roulette vendu).
function sanitizePresetDraft(p, currentUser) {
  const ownedMods = new Set((currentUser?.inventory?.shipModules || []).map((m) => String(m?.id)));
  const cleanList = (arr, isMod) => (Array.isArray(arr) ? arr : []).map((id) => {
    if (id == null) return null;
    const key = String(id);
    if (!key) return null;
    if (isMod) return ownedMods.has(key) ? key : null;
    return findCatalogItem(key) ? key : null;
  });
  return {
    lasers: cleanList(p?.lasers, false),
    gens: cleanList(p?.gens, false),
    extras: cleanList(p?.extras, false),
    particle: cleanList(p?.particle, false),
    shipMods: cleanList(p?.shipMods, true),
  };
}

// Preset complet (format v2) : configs 1 ET 2, chacune avec vaisseau
// (lasers, générateurs, extras, canons à particules, modules), drones
// (équipement + effet) et P.E.T (lasers, générateurs, gears, protocoles,
// aptitude, design) + cosmétiques des drones (propres à chaque config).
function presetConfigSnapshot(configNo) {
  const cfg = Number(configNo) === 2 ? 2 : 1;
  let d = null;
  if (cfg === fitState.configNo) {
    d = { draft: fitState.draft, droneDrafts: fitState.droneDrafts, petDraft: fitState.petDraft, petDesign: fitState.petDesign };
  } else if (fitState.stash?.[cfg]) {
    d = fitState.stash[cfg];
  } else {
    d = buildFitDraftsFor(fitState.hangarId, cfg);
  }
  if (!d) return null;
  const pet = user?.pet?.owned === true && d.petDraft ? { ...d.petDraft, design: d.petDesign ?? null } : null;
  return structuredClone({ ship: d.draft || {}, drones: d.droneDrafts || {}, pet });
}

function captureFullPreset() {
  const configs = {};
  for (const cfg of [1, 2]) {
    const snap = presetConfigSnapshot(cfg);
    if (snap) configs[String(cfg)] = snap;
  }
  // Cosmétiques des drones : propres à chaque config.
  for (const cfg of [1, 2]) {
    if (configs[String(cfg)]) configs[String(cfg)].cosmetics = structuredClone(ensureCosmeticDrafts(fitState.hangarId, cfg));
  }
  return { v: 2, configs };
}

// Ancien preset (vaisseau seul) : appliqué à la config affichée uniquement.
function presetConfigsOf(raw) {
  if (raw && Number(raw.v) === 2 && raw.configs && typeof raw.configs === "object") {
    return { configs: raw.configs, cosmetics: raw.cosmetics || null };
  }
  return { configs: { [String(fitState.configNo)]: { ship: raw, legacy: true } }, cosmetics: null };
}

function refreshPresetSelect() {
  const sel = document.getElementById("fitPresetSelect");
  if (!sel) return;

  const presets = loadPresets(user, fitState.hangarId);
  const names = Object.keys(presets).sort((a, b) => a.localeCompare(b));

  sel.innerHTML = `<option value="">— Choisir —</option>`;
  for (const n of names) {
    const opt = document.createElement("option");
    opt.value = n;
    opt.textContent = n;
    sel.appendChild(opt);
  }
  sel.value = "";
}

function resetAllSlots() {
  if (!fitState?.draft) return;

  // Toute la configuration affichée, quel que soit l'onglet : brouillon
  // local, enregistré seulement par Sauvegarder (Retour = rien ne change).
  // Drones : équipement, design et cosmétique (emplacements gardés).
  for (const drone of user?.drones?.items || []) {
    const prev = fitState.droneDrafts?.[drone.id] || { equipment: [], ability: null };
    const size = Math.max(0, Number(DRONE_TYPES[drone.type]?.slots) || prev.equipment.length);
    fitState.droneDrafts ??= {};
    fitState.droneDrafts[drone.id] = { equipment: Array(size).fill(null), ability: null };
  }
  const cosmetics = ensureCosmeticDrafts();
  for (const droneId of Object.keys(cosmetics)) cosmetics[droneId] = null;

  // P.E.T : lasers, générateurs, gears, protocoles, capacité et design.
  if (user?.pet?.owned === true) {
    const petLevel = Math.max(0, Number(user.pet.level) || getPetLevel(user.pet.exp));
    fitState.petDraft = { ...emptyPetFit(petLevel), ability: null };
    fitState.petDesign = null;
  }

  // Vaisseau intouchable hors base (ni ajout ni retrait) : drones et P.E.T
  // sont quand même vidés.
  const shipLocked = shipEditLocked();
  if (!shipLocked) {
    fitState.draft.lasers = fitState.draft.lasers.map(() => null);
    fitState.draft.gens = fitState.draft.gens.map(() => null);
    fitState.draft.extras = fitState.draft.extras.map(() => null);
    fitState.draft.particle = (fitState.draft.particle || []).map(() => null);
    fitState.draft.shipMods = fitState.draft.shipMods.map(() => null);
  }

  clearFitSelection();
  showFitError(shipLocked ? "Hors base : le vaisseau ne peut pas être modifié." : "");
  renderSlots();
  renderShipModulesList();
  renderDroneEquipment(user);
  if (user?.pet?.owned === true) renderPetEquipment(user);
  renderInventoryPalette();
}

// -------------------- Copier / Remplir --------------------
function refreshFitCopyConfigLabel() {
  const btn = document.getElementById("fitBtnCopyConfig");
  if (!btn) return;
  const other = fitState.configNo === 2 ? 1 : 2;
  const text = btn.querySelector(".fitToolText");
  const short = btn.querySelector(".fitToolShort");
  if (text) text.textContent = `Copier en config ${other}`;
  if (short) short.textContent = `→${other}`;
  btn.setAttribute("aria-label", `Copier en config ${other}`);
}

// Config affichée -> l'autre config du même vaisseau (vaisseau, drones,
// P.E.T, cosmétiques). Brouillon mis de côté, enregistré par Sauvegarder
// comme un preset. Les objets servent dans les deux configs à la fois.
function copyFitToOtherConfig() {
  if (!fitState?.draft || fitState.hangarId == null) return;
  if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié.");
  const from = fitState.configNo === 2 ? 2 : 1;
  const to = from === 2 ? 1 : 2;
  const src = presetConfigSnapshot(from);
  const built = src ? buildFitDraftsFor(fitState.hangarId, to, src) : null;
  if (!built) return showFitError("Copie impossible.");
  fitState.stash ??= {};
  fitState.stash[to] = built;
  const fromCos = ensureCosmeticDrafts(fitState.hangarId, from);
  const toCos = ensureCosmeticDrafts(fitState.hangarId, to);
  for (const droneId of Object.keys(toCos)) toCos[droneId] = fromCos[droneId] || null;
  showFitError("");
  setMsg(`Config ${from} copiée dans la config ${to} : Sauvegarde pour l'appliquer.`, true);
}

function openFitCopyShip() {
  const overlay = document.getElementById("fitCopyOverlay");
  const sel = document.getElementById("fitCopyShipSelect");
  if (!overlay || !sel) return;
  user = getCurrentUserFull() || user;
  const hangars = Array.isArray(user?.hangars) ? user.hangars : [];
  const others = hangars.filter((h) => h && h.id !== fitState.hangarId);
  if (!others.length) return showFitError("Aucun autre vaisseau dans tes hangars.");
  sel.innerHTML = others.map((h) => `<option value="${escapeHtml(String(h.id))}">${escapeHtml(hangarStripLabel(hangars, h))}</option>`).join("");
  const cfgSel = document.getElementById("fitCopyCfgSelect");
  if (cfgSel) cfgSel.value = String(fitState.configNo === 2 ? 2 : 1);
  refreshFitCopyShipText();
  showFitError("");
  overlay.style.display = "grid";
}

// Texte d'aide et résumé (pied de fenêtre) selon le vaisseau et la config.
function refreshFitCopyShipText() {
  const sel = document.getElementById("fitCopyShipSelect");
  const cfg = String(document.getElementById("fitCopyCfgSelect")?.value || "1");
  const ship = sel?.selectedOptions?.[0]?.textContent || "";
  const info = document.getElementById("fitCopyShipInfo");
  if (info) info.textContent = cfg === "both"
    ? "Copie les configs 1 et 2 de ce vaisseau : vaisseau, drones, P.E.T et cosmétiques. L'équipement des 2 configs est remplacé."
    : `Copie la config ${fitState.configNo} affichée : vaisseau, drones, P.E.T et cosmétiques. L'équipement de la config choisie est remplacé.`;
  const summary = document.getElementById("fitCopySummary");
  if (summary) summary.textContent = !ship ? "" : cfg === "both"
    ? `Configs 1 et 2 → ${ship}`
    : `Config ${fitState.configNo} → ${ship} (config ${cfg})`;
}

// Config affichée (brouillon compris) -> config cfg d'un autre vaisseau,
// enregistrée tout de suite (base requise). Emplacements en trop et modules
// d'une autre famille de vaisseau : non copiés.
function copyFitToShip(targetId, cfg) {
  const both = String(cfg) === "both";
  const pairs = both ? [[1, 1], [2, 2]] : [[fitState.configNo, Number(cfg) === 2 ? 2 : 1]];
  let lost = 0, label = "";
  for (const [from, to] of pairs) {
    const res = copyFitConfigToShip(targetId, from, to);
    if (!res) return false;
    lost += res.lost;
    label = res.label;
  }
  showFitError("");
  const tail = lost ? ` ${lost} objet(s) non copié(s) : emplacements en moins ou module d'un autre vaisseau.` : "";
  setMsg((both ? `Configs 1 et 2 copiées sur ${label}.` : `Config ${pairs[0][0]} copiée sur ${label} (config ${pairs[0][1]}).`) + tail, true);
  try { renderHangars(user); } catch {}
  return true;
}

// Config fromCfg de ce vaisseau -> config cfg du vaisseau targetId.
function copyFitConfigToShip(targetId, fromCfg, cfg) {
  const access = getHangarActionAccess("equip");
  if (!access?.ok) return showFitError(access?.error || "Hors base."), false;
  user = getCurrentUserFull() || user;
  const hangars = Array.isArray(user?.hangars) ? user.hangars : [];
  const target = hangars.find((h) => h && String(h.id) === String(targetId) && h.id !== fitState.hangarId);
  if (!target) return showFitError("Choisis un vaisseau."), false;
  const src = presetConfigSnapshot(fromCfg);
  if (!src) return showFitError("Copie impossible."), false;
  const countShip = (d) => ["lasers", "gens", "extras", "particle", "shipMods"].reduce((n, g) => n + (d?.[g] || []).filter(Boolean).length, 0);
  const before = countShip(src.ship);
  const family = getShipModuleFamilyId(target.shipId);
  const mods = Array.isArray(user?.inventory?.shipModules) ? user.inventory.shipModules : [];
  src.ship.shipMods = (src.ship.shipMods || []).map((id) => {
    const mod = id ? mods.find((m) => m?.id === id) : null;
    return mod && moduleFamilyId(mod) === family ? id : null;
  });
  const built = buildFitDraftsFor(target.id, cfg, src);
  if (!built) return showFitError("Copie impossible."), false;
  const lost = Math.max(0, before - countShip(built.draft));
  const out = saveHangarLoadout(target.id, {
    ship: built.draft,
    drones: built.droneDrafts || {},
    pet: user?.pet?.owned === true ? { ...built.petDraft, design: built.petDesign ?? null } : null,
  }, cfg);
  if (!out?.ok) return showFitError(out?.error || "Copie impossible."), false;
  // Cosmétiques des drones : retirés d'abord, puis posés (comme Sauvegarder).
  const fromCos = ensureCosmeticDrafts(fitState.hangarId, fromCfg);
  const fresh = getCurrentUserFull();
  const changed = (fresh?.drones?.items || []).filter((d) => storedDroneCosmetic(d, target.id, cfg) !== (fromCos[d.id] || null));
  for (const drone of changed) {
    if (!storedDroneCosmetic(drone, target.id, cfg)) continue;
    const res = saveCurrentUserDroneCosmetic(drone.id, null, target.id, cfg);
    if (!res?.ok) return showFitError(res?.error || "Copie impossible."), false;
  }
  for (const drone of changed) {
    if (!fromCos[drone.id]) continue;
    const res = saveCurrentUserDroneCosmetic(drone.id, fromCos[drone.id], target.id, cfg);
    if (!res?.ok) return showFitError(res?.error || "Copie impossible."), false;
  }
  user = getCurrentUserFull() || user;
  const label = hangarStripLabel(user?.hangars || hangars, (user?.hangars || hangars).find((h) => h.id === target.id) || target);
  return { lost, label };
}

// Valeur d'un objet pour « Remplir au mieux » (niveau d'amélioration compris).
function fitFillScore(itemId) {
  const it = findCatalogItem(itemId);
  const m = it?.module;
  if (!m) return 0;
  const up = 1 + upgradeBonusPct(itemUpgradeLevel(itemId)) / 100;
  if (m.type === "laser") {
    // Moyenne contre les NPC et contre les joueurs (le LF-3 ne passe pas
    // devant le LF-4 pour 1 point contre les NPC).
    const base = Number(m.damage) || 0;
    const vsNpc = m.vsLabel === "NPC" && Number(m.vsMult) > 0 ? base * Number(m.vsMult) : base;
    const vsPlayer = Number(m.playerDamage) > 0 ? Number(m.playerDamage) : base;
    return ((vsNpc + vsPlayer) / 2) * up;
  }
  if (m.type === "shield") return (Number(m.bonusShield) || 0) * up + (Number(m.absorbPct) || 0) / 100;
  if (m.type === "speed") return (Number(m.bonusSpeed) || 0) * up;
  return 0;
}

// Remplit les emplacements vides de la config affichée avec les meilleurs
// objets encore libres de l'inventaire, et remplace un objet posé par un
// objet libre strictement meilleur du même type (ex. même laser d'un niveau
// plus élevé ; générateur : bouclier reste bouclier, vitesse reste vitesse) :
// lasers les plus forts (moyenne NPC /
// joueurs), générateurs moitié vitesse / moitié bouclier, drones (lasers, ou
// boucliers pour un drone qui en porte déjà), P.E.T (lasers, boucliers).
// Extras, canons à particules, modules, gears et protocoles : non touchés.
// Hors base, le vaisseau n'est pas touché (drones et P.E.T oui).
function fillFitBest() {
  if (!fitState?.draft || fitState.hangarId == null) return;
  user = getCurrentUserFull() || user;
  const usage = computeUsage(fitState.draft);
  const free = new Map();
  for (const [id, n] of Object.entries(user?.inventory?.counts || {})) {
    if (!findCatalogItem(id)?.module) continue;
    const left = (Number(n) || 0) - (usage[id] || 0);
    if (left > 0) free.set(id, left);
  }
  const take = (accept) => {
    let best = null, bestScore = -1;
    for (const [id, left] of free) {
      if (left <= 0) continue;
      const it = findCatalogItem(id);
      if (!accept(it, id)) continue;
      const s = fitFillScore(id);
      if (s > bestScore) { best = id; bestScore = s; }
    }
    if (best) free.set(best, free.get(best) - 1);
    return best;
  };
  const type = (it) => it?.module?.type;
  // Case déjà occupée : remplacée seulement par un objet libre strictement
  // meilleur (même type ; niveau d'amélioration compris). L'ancien objet
  // retourne dans l'inventaire et peut servir aux cases suivantes.
  let upgraded = 0;
  const improve = (current, accept) => {
    const curScore = fitFillScore(current);
    let best = null, bestScore = curScore + 1e-9;
    for (const [id, left] of free) {
      if (left <= 0 || id === current) continue;
      const it = findCatalogItem(id);
      if (!accept(it, id)) continue;
      const s = fitFillScore(id);
      if (s > bestScore) { best = id; bestScore = s; }
    }
    if (!best) return current;
    free.set(best, free.get(best) - 1);
    free.set(current, (free.get(current) || 0) + 1);
    upgraded++;
    return best;
  };
  const sameType = (current, accept) => (it, key) => type(it) === type(findCatalogItem(current)) && accept(it, key);
  const shipLaser = (it) => type(it) === "laser" && !it.petOnly;
  const shipShield = (it) => type(it) === "shield" && !it.petOnly;
  const shipSpeed = (it) => type(it) === "speed" && !it.petOnly;
  let filled = 0;
  const shipLocked = shipEditLocked();
  if (!shipLocked) {
    const d = fitState.draft;
    // Cases vides d'abord, puis amélioration des cases déjà occupées
    // (sinon un objet retiré serait aussitôt reposé dans une case vide).
    const wasLaser = (d.lasers || []).map(Boolean);
    d.lasers = (d.lasers || []).map((id) => { if (id) return id; const got = take(shipLaser); if (got) filled++; return got; });
    d.lasers = d.lasers.map((id, i) => (id && wasLaser[i] ? improve(id, shipLaser) : id));
    const wasGen = (d.gens || []).map(Boolean);
    let speeds = (d.gens || []).filter((id) => id && type(findCatalogItem(id)) === "speed").length;
    let shields = (d.gens || []).filter((id) => id && type(findCatalogItem(id)) === "shield").length;
    d.gens = (d.gens || []).map((id) => {
      if (id) return id;
      const wantShield = shields <= speeds;
      const got = take(wantShield ? shipShield : shipSpeed) || take(wantShield ? shipSpeed : shipShield);
      if (!got) return null;
      if (type(findCatalogItem(got)) === "shield") shields++; else speeds++;
      filled++;
      return got;
    });
    d.gens = d.gens.map((id, i) => (id && wasGen[i] ? improve(id, sameType(id, (it) => !it.petOnly)) : id));
  }
  for (const drone of user?.drones?.items || []) {
    const cur = fitState.droneDrafts?.[drone.id];
    if (!cur || !Array.isArray(cur.equipment)) continue;
    const held = cur.equipment.filter(Boolean).map((id) => type(findCatalogItem(id)));
    const want = held.includes("shield") && !held.includes("laser") ? "shield" : "laser";
    const was = cur.equipment.map(Boolean);
    cur.equipment = cur.equipment.map((id) => {
      if (id) return id;
      const got = take((it, key) => droneItemPlaceable(key) && type(it) === want);
      if (got) filled++;
      return got;
    });
    cur.equipment = cur.equipment.map((id, i) => (id && was[i] ? improve(id, sameType(id, (it, key) => droneItemPlaceable(key))) : id));
  }
  if (user?.pet?.owned === true && fitState.petDraft) {
    const p = fitState.petDraft;
    const petLaser = (it) => type(it) === "laser" && it.noPet !== true;
    const wasPl = (p.lasers || []).map(Boolean), wasPg = (p.generators || []).map(Boolean);
    p.lasers = (p.lasers || []).map((id) => { if (id) return id; const got = take((it) => type(it) === "laser" && it.noPet !== true); if (got) filled++; return got; });
    p.generators = (p.generators || []).map((id) => { if (id) return id; const got = take((it) => type(it) === "shield"); if (got) filled++; return got; });
    p.lasers = p.lasers.map((id, i) => (id && wasPl[i] ? improve(id, petLaser) : id));
    p.generators = p.generators.map((id, i) => (id && wasPg[i] ? improve(id, sameType(id, () => true)) : id));
  }
  compactCurrentFit();
  compactAllDroneDrafts();
  compactCurrentPetDraft();
  fitState.used = computeUsage(fitState.draft);
  clearFitSelection();
  showFitError(shipLocked ? "Hors base : le vaisseau ne peut pas être modifié (drones et P.E.T remplis)." : "");
  renderSlots();
  renderShipModulesList();
  try { renderDroneEquipment(user); } catch {}
  if (user?.pet?.owned === true) { try { renderPetEquipment(user); } catch {} }
  renderInventoryPalette();
  setMsg(filled && upgraded
    ? `${filled} emplacement(s) rempli(s) et ${upgraded} objet(s) remplacé(s) par un meilleur : vérifie puis Sauvegarde.`
    : filled
      ? `${filled} emplacement(s) rempli(s) : vérifie puis Sauvegarde.`
      : upgraded
        ? `${upgraded} objet(s) remplacé(s) par un meilleur : vérifie puis Sauvegarde.`
        : "Rien à améliorer : aucun meilleur objet libre dans l'inventaire.", filled + upgraded > 0);
  // Guide du pilote (UI_TUTORIAL) : étape « Remplir au mieux ».
  try { window.dispatchEvent(new CustomEvent("orbit:tutorial", { detail: "fillBest" })); } catch {}
}

// -------------------- Inventory Palette --------------------
// Rareté affichée dans le hangar : même règle que l'onglet Inventaire
// (mapping explicite, sinon barème prix) pour que les couleurs correspondent.
function fitItemRarity(itemId, catalogItem = null) {
  const cat = catalogItem || findCatalogItem(itemId);
  if (cat) return ITEM_RARITIES[rarityForCatalogItem(cat)] || ITEM_RARITIES.common;
  return getItemRarity(itemId);
}

function renderInventoryPalette() {
  const grid = document.getElementById("fitInvGrid");
  const sel = document.getElementById("fitInvFilter");
  const clearBtn = document.getElementById("fitBtnClearSel");
  const countEl = document.getElementById("fitSelectionCount");
  const equipBtn = document.getElementById("fitBtnEquipSelection");
  const clearSelectionBtn = document.getElementById("fitBtnClearSelection");
  if (!grid) return;

  if (clearBtn) {
    clearBtn.onclick = () => {
      clearFitSelection();
      showFitError("");
      renderInventoryPalette();
    };
  }

  const filter = String(sel?.value || "all");
  fitState.used = computeUsage(fitState.draft);

  const selectedCount = fitState.selectedCopies.size;
  const moduleSelected = isRouletteModuleId(fitState.selectedItemId);
  const hasSelection = selectedCount > 0 || moduleSelected;
  if (countEl) {
    const parts = [];
    if (selectedCount) parts.push(`${selectedCount} sélectionné${selectedCount > 1 ? "s" : ""}`);
    if (moduleSelected) parts.push("1 module");
    countEl.textContent = parts.length ? parts.join(" + ") : "Aucune sélection";
  }
  if (equipBtn) {
    equipBtn.disabled = !hasSelection;
    equipBtn.onclick = () => equipSelectedInventoryItems();
  }
  if (clearSelectionBtn) {
    clearSelectionBtn.disabled = !hasSelection;
    clearSelectionBtn.onclick = () => {
      clearFitSelection();
      renderInventoryPalette();
    };
  }

  const counts = user?.inventory?.counts || {};
  const isPetSection = fitState.section === "pet";
  const isDroneSection = fitState.section === "drones";
  const entries = Object.entries(counts)
    .map(([itemId, cnt]) => ({ itemId, cnt: Number(cnt || 0), it: findCatalogItem(itemId) }))
    .filter((x) => x.cnt > 0 && (x.it?.module || x.it?.petGear || x.it?.petProtocol || x.it?.droneDesign || x.it?.droneCosmetic))
    .filter((x) => x.it?.module?.type !== "ammo")
    .filter((x) => {
      // P.E.T uniquement : affiché seulement quand on équipe le P.E.T.
      if (isPetOnlyItem(x.it)) return isPetSection;
      if (isDroneSection) return ["laser", "shield"].includes(x.it?.module?.type) || !!x.it?.droneDesign || !!x.it?.droneCosmetic;
      if (x.it?.droneDesign || x.it?.droneCosmetic) return false;
      if (isPetSection) {
        return ["laser", "shield"].includes(x.it?.module?.type) || x.it?.petGear || x.it?.petProtocol;
      }
      return true;
    });

  const filtered = entries.filter((e) => {
    const t = e.it?.module?.type;
    if (filter === "all") return true;
    return t === filter;
  });

  filtered.sort(
    (a, b) =>
      (a.it?.module?.type || "").localeCompare(b.it?.module?.type || "") ||
      (a.it?.name || a.itemId).localeCompare(b.it?.name || b.itemId) ||
      itemUpgradeLevel(a.itemId) - itemUpgradeLevel(b.itemId)
  );

  // Les quantites/types ne changent pas pendant un simple placement dans le
  // brouillon. Reutilise alors les cases, images et listeners existants : on
  // ne met a jour que disponibilite + selection. Une case par exemplaire est
  // conservee, sans reconstruire tout l'inventaire a chaque clic/drop.
  const paletteSignature = `${fitState.section}|${filter}|${filtered.map((e) => `${e.itemId}:${e.cnt}`).join("|")}`;
  if (grid.dataset.paletteSignature === paletteSignature && grid.querySelector(".invCell")) {
    for (const cell of grid.querySelectorAll(".invCell")) {
      const itemId = String(cell.dataset.itemId || "");
      const copyIndex = Math.max(0, Math.floor(Number(cell.dataset.copyIndex) || 0));
      const owned = Math.max(0, Number(counts[itemId]) || 0);
      const used = Math.max(0, Number(fitState.used?.[itemId]) || 0);
      const available = copyIndex < Math.max(0, owned - used);
      cell.classList.toggle("selected", fitState.selectedCopies.has(cell.dataset.copyKey));
      cell.classList.toggle("disabled", !available);
      cell.draggable = available;
      cell.setAttribute("aria-disabled", String(!available));
    }
    return;
  }

  grid.innerHTML = "";
  grid.dataset.paletteSignature = paletteSignature;

  for (const e of filtered) {
    const used = Number(fitState.used?.[e.itemId] || 0);
    const left = Math.max(0, e.cnt - used);

    for (let i = 0; i < e.cnt; i++) {
      const isAvailableCopy = i < left;
      const copyKey = `${e.itemId}#${i}`;

      const cell = document.createElement("div");
      cell.dataset.copyKey = copyKey;
      cell.dataset.itemId = e.itemId;
      cell.dataset.copyIndex = String(i);
      cell.className =
        "invCell" +
        (fitState.selectedCopies.has(copyKey) ? " selected" : "") +
        (!isAvailableCopy ? " disabled" : "");
      const rarity = fitItemRarity(e.itemId, e.it);
      cell.classList.add(`rarity-${rarity.id}`);

      const img = document.createElement("img");
      img.src = iconForItem(e.it, e.it?.module?.type);
      img.alt = e.it?.name || e.itemId;
      img.onerror = () => {
        img.onerror = null;
        img.src = FALLBACK_ICON;
      };
      cell.appendChild(img);

      if (isPetOnlyItem(e.it)) {
        const badge = document.createElement("span");
        badge.className = "petOnlyBadge";
        badge.textContent = "P.E.T";
        cell.appendChild(badge);
      }
      if (e.it?.noPet) {
        const badge = document.createElement("span");
        badge.className = "petOnlyBadge shipOnlyBadge";
        badge.textContent = "SHIP";
        cell.appendChild(badge);
      }

      if (isUpgradableItem(e.it)) cell.insertAdjacentHTML("beforeend", upgradeBadgeHtml(e.itemId, e.it));

      cell.title = `${e.it?.name || e.itemId}${upgradeTitleSuffix(e.itemId, e.it)} · ${rarity.name} (${i + 1}/${e.cnt})${isPetOnlyItem(e.it) ? " · P.E.T uniquement" : ""}${e.it?.noPet ? " · Non montable sur le P.E.T" : ""}`;

      cell.addEventListener("click", (event) => {
        if (cell.classList.contains("disabled")) {
          showFitError("Plus de stock disponible (dés-équipe d'abord)");
          return;
        }
        // Exclusif : sélectionner un item désélectionne le module roulette.
        if (event.shiftKey) {
          const copiesOfType = [...fitState.selectedCopies.values()].filter((id) => id === e.itemId).length;
          const alreadyFullySelected = fitState.selectedCopies.size > 0 && copiesOfType === fitState.selectedCopies.size;
          clearFitSelection();
          if (!alreadyFullySelected) {
            fitState.selectedSlots.clear();
            grid.querySelectorAll(".invCell:not(.disabled)").forEach((candidate) => {
              if (candidate.dataset.itemId === e.itemId) {
                fitState.selectedCopies.set(candidate.dataset.copyKey, candidate.dataset.itemId);
              }
            });
          }
        } else if (event.ctrlKey || event.metaKey) {
          // Exclusif : le module est toujours désélectionné, les copies se togglent.
          fitState.selectedDroneDesigns.clear(); fitState.selectedDroneCosmetics.clear();
          if (isRouletteModuleId(fitState.selectedItemId)) fitState.selectedItemId = null;
          fitState.selectedSlots.clear();
          if (fitState.selectedCopies.has(copyKey)) fitState.selectedCopies.delete(copyKey);
          else fitState.selectedCopies.set(copyKey, e.itemId);
        } else {
          const deselectOnly = fitState.selectedCopies.size === 1 && fitState.selectedCopies.has(copyKey);
          clearFitSelection();
          if (!deselectOnly) fitState.selectedCopies.set(copyKey, e.itemId);
        }
        const last = [...fitState.selectedCopies.entries()].at(-1);
        fitState.selectedItemId = last?.[1] || null;
        fitState.selectedCopyKey = last?.[0] || null;
        showFitError("");
        renderSlots();
        renderInventoryPalette();
        renderShipModulesList();
      });

      cell.addEventListener("dblclick", (event) => {
        event.preventDefault();
        if (cell.classList.contains("disabled")) return;
        if (!fitState.selectedCopies.has(copyKey)) fitState.selectedCopies.set(copyKey, e.itemId);
        equipSelectedInventoryItems();
      });

      cell.draggable = isAvailableCopy;
      cell.addEventListener("dragstart", (ev) => {
        if (cell.classList.contains("disabled")) return ev.preventDefault();
        if (!fitState.selectedCopies.has(copyKey)) {
          clearFitSelection();
          fitState.selectedCopies.set(copyKey, e.itemId);
        }
        ev.dataTransfer.setData("text/plain", e.itemId);
        ev.dataTransfer.setData("application/x-orbit-items", JSON.stringify(selectedInventoryItemIds()));
        ev.dataTransfer.effectAllowed = "copy";
        fitState.draggedItemIds = selectedInventoryItemIds();

        fitState.selectedItemId = e.itemId;
        fitState.selectedCopyKey = copyKey;
        updateFitDropHighlights();
      });
      cell.addEventListener("dragend", () => {
        fitState.draggedItemIds = [];
        clearFitDropHighlights();
      });

      grid.appendChild(cell);
    }
  }

  if (!filtered.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;color:var(--fit-muted);font-size:12px;text-align:center;padding:20px;">Aucun item dans l'inventaire</div>`;
  }
}

function slotCell(label, filled, itemId = null) {
  const d = document.createElement("div");
  d.className = "slotCell" + (filled ? " filled" : "");
  d.title = label || "";

  if (filled && itemId) {
    const rarity = fitItemRarity(itemId);
    d.classList.add(`rarity-${rarity.id}`);
    d.title = `${label || itemId}${upgradeTitleSuffix(itemId)} · ${rarity.name}`;
    const img = document.createElement("img");
    // Icône du catalogue en priorité (extras CPU : /ASSETS/ITEMS/EXTRAS/).
    img.src = iconForItem(findCatalogItem(itemId) || { id: itemId }, "modules");
    img.alt = label || itemId;
    img.draggable = false;
    img.onerror = () => {
      img.onerror = null;
      img.src = FALLBACK_ICON;
    };
    d.appendChild(img);
    const badge = upgradeBadgeHtml(itemId);
    if (badge) d.insertAdjacentHTML("beforeend", badge);
  }
  return d;
}

function renderSlots() {
  const lasersRoot = document.getElementById("fitSlotsLasers");
  const gensRoot = document.getElementById("fitSlotsGens");
  const extrasRoot = document.getElementById("fitSlotsExtras");
  const shipModsRoot = document.getElementById("fitSlotsShipMods");

  if (!lasersRoot || !gensRoot || !extrasRoot || !shipModsRoot) return;

  lasersRoot.innerHTML = "";
  gensRoot.innerHTML = "";
  extrasRoot.innerHTML = "";
  const particleRoot = document.getElementById("fitSlotsParticle");
  if (particleRoot) particleRoot.innerHTML = "";
  shipModsRoot.innerHTML = "";

  compactCurrentFit();
  const draft = fitState.draft;
  fitState.used = computeUsage(draft);
  refreshReturnSelectionButton();

  const attachSlotDrag = (cell, slotType, idx, itemId) => {
    if (!itemId) return;
    const slotKey = `${slotType}#${idx}`;
    cell.classList.toggle("selected", fitState.selectedSlots.has(slotKey));
    cell.addEventListener("click", (event) => {
      const mods = event.shiftKey ? "shift" : (event.ctrlKey || event.metaKey) ? "ctrl" : "plain";
      // Double-clic manuel : voir fitConsumeDoubleClick.
      // - simple : déséquipe ce slot ; - Ctrl : déséquipe toute la sélection
      // (ex : Maj = tout du même type, puis Ctrl + double-clic = tout retire).
      if (itemId && mods !== "shift" && fitConsumeDoubleClick(`ship:${slotKey}:${mods}`)) {
        if (mods !== "ctrl") clearFitSelection();
        fitState.selectedSlots.set(slotKey, itemId);
        returnSelectedEquippedItems();
        return;
      }
      if (event.shiftKey) {
        const matched = [...fitState.selectedSlots.values()].filter((id) => id === itemId).length;
        const alreadyFullySelected = fitState.selectedSlots.size > 0 && matched === fitState.selectedSlots.size;
        clearFitSelection();
        if (!alreadyFullySelected) {
          for (const currentType of ["lasers", "gens", "extras", "particle", "shipMods"]) {
            fitState.draft[currentType].forEach((currentItemId, currentIndex) => {
              if (currentItemId === itemId) fitState.selectedSlots.set(`${currentType}#${currentIndex}`, currentItemId);
            });
          }
        }
      } else if (event.ctrlKey || event.metaKey) {
        fitState.selectedCopies.clear();
        fitState.selectedDroneDesigns.clear(); fitState.selectedDroneCosmetics.clear();
        if (fitState.selectedSlots.has(slotKey)) fitState.selectedSlots.delete(slotKey);
        else fitState.selectedSlots.set(slotKey, itemId);
      } else {
        const deselectOnly = fitState.selectedSlots.size === 1 && fitState.selectedSlots.has(slotKey);
        clearFitSelection();
        if (!deselectOnly) fitState.selectedSlots.set(slotKey, itemId);
      }
      showFitError("");
      renderSlots();
      renderInventoryPalette();
    });
    cell.draggable = !shipEditLocked();
    cell.addEventListener("dragstart", (event) => {
      // Vaisseau intouchable hors base : pas de drag depuis ses slots.
      if (shipEditLocked()) {
        event.preventDefault();
        showFitError("Hors base : le vaisseau ne peut pas être modifié.");
        return;
      }
      if (!fitState.selectedSlots.has(slotKey)) {
        clearFitSelection();
        fitState.selectedSlots.set(slotKey, itemId);
      }
      const selectedSources = [...fitState.selectedSlots.keys()].map((key) => {
        const [selectedType, rawIndex] = key.split("#");
        return { slotType: selectedType, index: Number(rawIndex) };
      });
      event.dataTransfer.setData("text/plain", itemId);
      event.dataTransfer.setData("application/x-orbit-slot", JSON.stringify({ slotType, index: idx }));
      event.dataTransfer.setData("application/x-orbit-slots", JSON.stringify(selectedSources));
      event.dataTransfer.effectAllowed = "move";
      fitState.draggedItemIds = [itemId];
      cell.classList.add("dragging");
      updateFitDropHighlights();
    });
    cell.addEventListener("dragend", () => {
      cell.classList.remove("dragging");
      fitState.draggedItemIds = [];
      clearFitDropHighlights();
    });
  };

  const attachDrop = (cell, slotType, idx) => {
    cell.addEventListener("dragover", (ev) => {
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "copy";
      const ids = Array.isArray(fitState.draggedItemIds) ? fitState.draggedItemIds : [];
      if (ids.length && !ids.some((id) => isItemAllowedInSlot(slotType, id))) return;
      cell.classList.add("dragTarget");
    });

    cell.addEventListener("dragleave", () => cell.classList.remove("dragTarget"));

    cell.addEventListener("drop", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      // Vaisseau intouchable hors base (ni ajout ni retrait).
      if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié.");
      const itemId = ev.dataTransfer.getData("text/plain");
      if (!itemId) return;

      if (!isItemAllowedInSlot(slotType, itemId)) {
        showFitError("Ce module ne va pas dans ce type de slot");
        return;
      }

      let source = null;
      try {
        const rawSource = ev.dataTransfer.getData("application/x-orbit-slot");
        if (rawSource) source = JSON.parse(rawSource);
      } catch {}

      if (!source) {
        let draggedItems = [];
        try { draggedItems = JSON.parse(ev.dataTransfer.getData("application/x-orbit-items") || "[]"); } catch {}
        if (!draggedItems.length) draggedItems = [itemId];
        clearFitSelection();
        draggedItems.forEach((id, selectionIndex) => fitState.selectedCopies.set(`drag#${selectionIndex}`, id));
        equipSelectedInventoryItems(slotType);
        return;
      }

      if (source && Array.isArray(draft[source.slotType])) draft[source.slotType][source.index] = null;
      const result = appendToFitSlots(draft[slotType], [itemId], fitState.slots[slotType]);
      draft[slotType] = result.values;
      compactCurrentFit();
      clearFitSelection();
      fitState.draggedItemIds = [];
      clearFitDropHighlights();
      showFitError("");
      renderSlots();
      renderInventoryPalette();
    });

    cell.addEventListener("orbitDisabledSlotClick", () => {
      // Vaisseau intouchable hors base (ni ajout ni retrait).
      if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié.");
      if (draft[slotType][idx]) {
        draft[slotType][idx] = null;
        compactCurrentFit();
        showFitError("");
        renderSlots();
        renderInventoryPalette();
        return;
      }
      equipSelectedInventoryItems(slotType);
    });
  };

  const L = Number(fitState?.slots?.lasers ?? 0);
  const G = Number(fitState?.slots?.gens ?? 0);
  const E = Number(fitState?.slots?.extras ?? 0);

  for (let i = 0; i < L; i++) {
    const slotType = "lasers";
    const id = draft.lasers[i];
    const label = id ? findCatalogItem(id)?.name || id : "—";
    const cell = slotCell(label, !!id, id);
    attachSlotDrag(cell, slotType, i, id);
    attachDrop(cell, slotType, i);
    lasersRoot.appendChild(cell);
  }

  for (let i = 0; i < G; i++) {
    const slotType = "gens";
    const id = draft.gens[i];
    const label = id ? findCatalogItem(id)?.name || id : "—";
    const cell = slotCell(label, !!id, id);
    attachSlotDrag(cell, slotType, i, id);
    attachDrop(cell, slotType, i);
    gensRoot.appendChild(cell);
  }

  for (let i = 0; i < E; i++) {
    const slotType = "extras";
    const id = draft.extras[i];
    const label = id ? findCatalogItem(id)?.name || id : "—";
    const cell = slotCell(label, !!id, id);
    attachSlotDrag(cell, slotType, i, id);
    attachDrop(cell, slotType, i);
    extrasRoot.appendChild(cell);
  }

  // Canon à particules : emplacement dédié (1 par vaisseau).
  if (particleRoot) {
    if (!Array.isArray(draft.particle)) draft.particle = Array(Number(fitState?.slots?.particle ?? 0)).fill(null);
    const PC = Number(fitState?.slots?.particle ?? 0);
    for (let i = 0; i < PC; i++) {
      const slotType = "particle";
      const id = draft.particle[i];
      const label = id ? findCatalogItem(id)?.name || id : "—";
      const cell = slotCell(label, !!id, id);
      attachSlotDrag(cell, slotType, i, id);
      attachDrop(cell, slotType, i);
      particleRoot.appendChild(cell);
    }
  }

  // ShipMods (slots dynamiques)
  const SM = Number(fitState?.slots?.shipMods ?? 4);
  
  for (let i = 0; i < SM; i++) {
    const slotType = "shipMods";
    const id = draft.shipMods[i];

    let label = "—";
    if (id) {
      const mod = (user?.inventory?.shipModules || []).find(m => m?.id === id);
      label = mod ? `${mod.type.toUpperCase()}-${mod.tier.toUpperCase()}` : id;
    }

    const cell = slotCell(label, !!id, null);

    if (id) {
      const mod = (user?.inventory?.shipModules || []).find(m => m?.id === id);
      cell.classList.add(`rarity-${getModuleRarity(mod?.bonuses?.length)}`);
      const img = document.createElement("img");
      img.src = mod ? (MODULE_ICONS[mod.iconKey] || FALLBACK_ICON) : FALLBACK_ICON;
      img.draggable = false;
      cell.innerHTML = "";
      cell.appendChild(img);
      const details = document.createElement("div");
      details.className = "shipModSlotDetails";
      const bonusLines = (mod?.bonuses || []).map((bonus) => {
        const pct = Number(bonus.pct);
        const color = pct < 0 ? "#ff5566" : "#00ff88";
        const sign = pct > 0 ? "+" : "";
        return `<span><strong style="color:${color};">${sign}${bonus.pct}% ${formatStatLabel(bonus.stat)}</strong></span>`;
      }).join("");
      details.innerHTML = `<b>${mod ? `${String(mod.type || "").toUpperCase()}-${String(mod.tier || "").toUpperCase()}` : id}</b>${bonusLines || "<span>Module spécial</span>"}`;
      cell.appendChild(details);
      cell.classList.add("filled");
      cell.classList.add("shipModSlot");
      cell.title = label;
    }

    attachSlotDrag(cell, slotType, i, id);

    cell.addEventListener("orbitDisabledSlotClick", () => {
      // Vaisseau intouchable hors base (ni ajout ni retrait).
      if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié.");
      if (!fitState.selectedItemId && draft.shipMods[i]) {
        draft.shipMods[i] = null;
        compactCurrentFit();
        showFitError("");
        renderSlots();
        renderInventoryPalette();
        renderShipModulesList();
        return;
      }
      
      const selItem = fitState.selectedItemId;
      if (!selItem) {
        showFitError("Sélectionne un module roulette dans la liste");
        return;
      }

      if (!isItemAllowedInSlot("shipMods", selItem)) {
        showFitError("Ce module ne va pas dans ce slot");
        return;
      }

      const cur = draft.shipMods[i] || null;
      // Vaisseau intouchable hors base (ni ajout ni retrait).
      if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié.");
      if (cur === selItem) {
        draft.shipMods[i] = null;
        compactCurrentFit();
        showFitError("");
        renderSlots();
        renderInventoryPalette();
        renderShipModulesList();
        return;
      }

      const tmp = structuredClone(draft);
      tmp.shipMods[i] = null;

      const all = Array.isArray(user?.inventory?.shipModules) ? user.inventory.shipModules : [];
      const selModule = all.find(m => m?.id === selItem);
      
      if (!selModule) {
        showFitError("Module introuvable");
        return;
      }

      // Vérifier qu'on n'a pas déjà un module du même type
      const alreadyHasSameType = tmp.shipMods.some(modId => {
        if (!modId) return false;
        const mod = all.find(m => m?.id === modId);
        return mod && mod.type === selModule.type;
      });

      if (alreadyHasSameType) {
        showFitError(`1 seul module ${selModule.type.toUpperCase()} par vaisseau (officiel) — clique sur son slot pour le retirer, ou glisse le nouveau sur ce slot pour le remplacer`);
        return;
      }

      const used = computeUsage(tmp)[selItem] || 0;
      if (used >= 1) {
        showFitError("Module déjà utilisé");
        return;
      }

      // Placement ciblé : on remplace le contenu du slot cliqué (pas d'ajout en 1er libre).
      draft.shipMods[i] = selItem;
      compactCurrentFit();
      clearFitSelection();
      showFitError("");
      renderSlots();
      renderInventoryPalette();
      renderShipModulesList();
    });

    cell.addEventListener("dragover", (ev) => {
      ev.preventDefault();
      ev.dataTransfer.dropEffect = "copy";
      const ids = Array.isArray(fitState.draggedItemIds) ? fitState.draggedItemIds : [];
      if (ids.length && !ids.some((id) => isItemAllowedInSlot("shipMods", id))) return;
      cell.classList.add("dragTarget");
    });

    cell.addEventListener("dragleave", () => cell.classList.remove("dragTarget"));

    cell.addEventListener("drop", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      // Vaisseau intouchable hors base (ni ajout ni retrait).
      if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié.");
      const moduleId = ev.dataTransfer.getData("text/plain");
      if (!moduleId) return;

      if (!isItemAllowedInSlot("shipMods", moduleId)) {
        showFitError("Ce module ne va pas dans ce slot");
        return;
      }

      let source = null;
      try {
        const rawSource = ev.dataTransfer.getData("application/x-orbit-slot");
        if (rawSource) source = JSON.parse(rawSource);
      } catch {}

      const tmp = structuredClone(draft);
      if (source && Array.isArray(tmp[source.slotType])) tmp[source.slotType][source.index] = null;
      tmp.shipMods[i] = null;

      const all = Array.isArray(user?.inventory?.shipModules) ? user.inventory.shipModules : [];
      const selModule = all.find(m => m?.id === moduleId);
      
      if (!selModule) {
        showFitError("Module introuvable");
        return;
      }

      // Vérifier qu'on n'a pas déjà un module du même type
      const alreadyHasSameType = tmp.shipMods.some(modId => {
        if (!modId) return false;
        const mod = all.find(m => m?.id === modId);
        return mod && mod.type === selModule.type;
      });

      if (alreadyHasSameType) {
        showFitError(`1 seul module ${selModule.type.toUpperCase()} par vaisseau (officiel) — dépose le nouveau sur le slot ${selModule.type.toUpperCase()} occupé pour le remplacer`);
        return;
      }

      const used = computeUsage(tmp)[moduleId] || 0;
      if (used >= 1) {
        showFitError("Module déjà utilisé");
        return;
      }

      // Placement ciblé : remplacement du slot visé (avec échange si déplacement interne).
      if (source && source.slotType === "shipMods" && Number.isInteger(source.index) && Array.isArray(draft[source.slotType])) {
        const displaced = draft.shipMods[i] || null;
        draft[source.slotType][source.index] = displaced;
        draft.shipMods[i] = moduleId;
      } else {
        if (source && Array.isArray(draft[source.slotType])) draft[source.slotType][source.index] = null;
        draft.shipMods[i] = moduleId;
      }
      compactCurrentFit();
      clearFitSelection();
      fitState.draggedItemIds = [];
      clearFitDropHighlights();
      showFitError("");
      renderSlots();
      renderInventoryPalette();
      renderShipModulesList();
    });

    shipModsRoot.appendChild(cell);
  }
  updateShipGroupCounts();
  refreshFitApplyButton();
}

// Compteurs remplis/total des groupes vaisseau (comme P.E.T : "LASERS 3/15").
function updateShipGroupCounts() {
  try {
    const draft = fitState.draft || {};
    const counts = {
      lasers: ["LASERS", draft.lasers, fitState.slots.lasers],
      gens: ["GÉNÉRATEURS", draft.gens, fitState.slots.gens],
      extras: ["EXTRAS", draft.extras, fitState.slots.extras],
      particle: ["CANON À PARTICULES", draft.particle, fitState.slots.particle],
      shipMods: ["MODULES", draft.shipMods, fitState.slots.shipMods],
    };
    for (const [type, [label, arr, total]] of Object.entries(counts)) {
      const filled = Array.isArray(arr) ? arr.filter(Boolean).length : 0;
      const el = document.querySelector(`#fitCard .fitSlotGroup[data-slot-type="${type}"] .fitGroupTitle span`);
      if (el) el.textContent = `${label} · ${filled}/${Number(total) || 0}`;
    }
  } catch {}
}

function renderShipModulesList() {
  const root = document.getElementById("fitShipModules");
  if (!root) return;

  const u = getCurrentUserFull();
  if (!u) return;

  const h = (u.hangars || []).find(x => x?.id === fitState.hangarId);
  if (!h) {
    root.innerHTML = `<div style="color:var(--fit-muted);font-size:12px;text-align:center;padding:10px;">Hangar introuvable</div>`;
    return;
  }

  const all = Array.isArray(u?.inventory?.shipModules) ? u.inventory.shipModules : [];
  const shipFamily = getShipModuleFamilyId(h.shipId);
  const familyList = all.filter(m => moduleFamilyId(m) === shipFamily);
  const list = familyList.filter(m => moduleMatchesFilter(m, fitModuleFilter));

  if (!list.length) {
    root.innerHTML = familyList.length
      ? `<div style="color:var(--fit-muted);font-size:12px;text-align:center;padding:10px;">Aucun module pour ce filtre</div>`
      : `<div style="color:var(--fit-muted);font-size:12px;text-align:center;padding:10px;">Aucun module pour ${getShipFamilyName(shipFamily)}</div>`;
    return;
  }

  root.innerHTML = list.slice().reverse().map((m) => {
    const icon = MODULE_ICONS[m.iconKey] || FALLBACK_ICON;
    const equipped = fitState.draft?.shipMods?.includes(m.id);
    const selected = fitState.selectedItemId === m.id && !equipped;
    const rarityMeta = moduleRarityMeta(m);
    // Module monté sur l'AUTRE config : petit badge (brouillon en cours
    // prioritaire, sinon sauvegarde).
    let equippedOtherNo = 0;
    if (!equipped) {
      const otherNo = fitState.configNo === 1 ? 2 : 1;
      const stashed = fitState.stash?.[otherNo]?.draft?.shipMods;
      const h = (user?.hangars || []).find((x) => x?.id === fitState.hangarId);
      const otherMods = Array.isArray(stashed) ? stashed : getFitForConfig(h, otherNo)?.shipMods;
      if (Array.isArray(otherMods) && otherMods.includes(m.id)) equippedOtherNo = otherNo;
    }
    const bonus = (m.bonuses || [])
      .map(b => {
        const pct = Number(b.pct);
        const color = pct < 0 ? "#ff5566" : "#00ff88";
        const sign = pct > 0 ? "+" : "";
        return `<div><strong style="color:${color};">${sign}${b.pct}% ${formatStatLabel(b.stat)}</strong></div>`;
      })
      .join("");
    const label = `${String(m.type || "").toUpperCase()}-${String(m.tier || "").toUpperCase()} · ${rarityMeta.name}${equipped ? " · ÉQUIPÉ" : ""}${equippedOtherNo ? ` · Équipé config ${equippedOtherNo}` : ""}`;

    return `
      <div class="shipModRow rarity-${rarityMeta.id}${equipped ? " equipped" : ""}${selected ? " selected" : ""}" data-modid="${m.id}" data-equipped="${equipped ? "1" : "0"}" tabindex="0" role="button" aria-pressed="${selected ? "true" : "false"}" title="${escapeHtml(label)}">
        <img src="${icon}" alt="${escapeHtml(label)}" draggable="false" onerror="this.onerror=null;this.src='${FALLBACK_ICON}'" />
        <div style="min-width:0;">
          <div style="font-weight:900; color:#ffffff;">
            ${String(m.type || "").toUpperCase()}-${String(m.tier || "").toUpperCase()}
          </div>
          <div style="font-size:12px; color:var(--fit-muted); word-break:break-word;">
            ${bonus}
          </div>
        </div>
        ${equippedOtherNo ? `<span class="shipModEquippedBadge">ÉQUIPÉ C${equippedOtherNo}</span>` : ""}
      </div>
    `;
  }).join("");

  root.querySelectorAll(".shipModRow").forEach((row) => {
    row.draggable = row.dataset.equipped !== "1";
    row.addEventListener("dragstart", (ev) => {
      if (row.dataset.equipped === "1") return ev.preventDefault();
      ev.dataTransfer.setData("text/plain", row.dataset.modid);
      ev.dataTransfer.setData("application/x-orbit-items", JSON.stringify([row.dataset.modid]));
      ev.dataTransfer.effectAllowed = "copy";
      fitState.draggedItemIds = [row.dataset.modid];
      updateFitDropHighlights();
    });
    row.addEventListener("dragend", () => {
      fitState.draggedItemIds = [];
      clearFitDropHighlights();
    });
    row.addEventListener("click", () => {
      const id = row.dataset.modid;
      // Double-clic manuel (équiper / déséquiper) : voir fitConsumeDoubleClick.
      if (fitConsumeDoubleClick(`mod:${id}`)) {
        if (row.dataset.equipped === "1") {
          if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié.");
          if (Array.isArray(fitState.draft?.shipMods)) {
            fitState.draft.shipMods = fitState.draft.shipMods.map((value) => value === id ? null : value);
          }
          compactCurrentFit();
          clearFitSelection();
          showFitError("");
          renderSlots();
          renderInventoryPalette();
          renderShipModulesList();
        } else {
          clearFitSelection();
          fitState.selectedItemId = id;
          equipSelectedInventoryItems("shipMods");
          renderShipModulesList();
        }
        return;
      }
      if (row.dataset.equipped === "1") {
        showFitError("Module déjà équipé");
        return;
      }
      // Exclusif : sélectionner un module désélectionne l'inventaire.
      const deselectOnly = fitState.selectedItemId === id;
      clearFitSelection();
      if (!deselectOnly) fitState.selectedItemId = id;
      showFitError("");
      renderShipModulesList();
      renderInventoryPalette();
      renderSlots();
    });
    row.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault();
        row.click();
      }
    });
  });
}

function getFitForConfig(h, configNo) {
  const cfg = Number(configNo) === 2 ? "2" : "1";

  return (
    h?.fits?.[cfg] ||
    h?.fit ||
    { lasers: [], gens: [], extras: [], shipMods: [] }
  );
}

function setFitModalConfig(configNo) {
  const nextConfig = Number(configNo) === 2 ? 2 : 1;
  if (nextConfig === fitState.configNo) return;

  // Brouillon uniquement : on met de côté les brouillons de la config actuelle,
  // sans rien persister. Le hangar ne change jamais la config en jeu.
  // Seuls les boutons 1/2 en jeu (fenêtre vie/bouclier, touche C) appellent setActiveHangarConfig.
  fitState.stash ??= {};
  fitState.stash[fitState.configNo] = {
    draft: fitState.draft,
    droneDrafts: fitState.droneDrafts,
    petDraft: fitState.petDraft,
    petDesign: fitState.petDesign,
  };

  const h = (user?.hangars || []).find((x) => x?.id === fitState.hangarId);
  if (!h) return;

  fitState.configNo = nextConfig;
  const stashed = fitState.stash[nextConfig];
  if (stashed) {
    fitState.draft = stashed.draft;
    fitState.droneDrafts = stashed.droneDrafts;
    fitState.petDraft = stashed.petDraft;
    fitState.petDesign = stashed.petDesign ?? null;
  } else if (!initFitDrafts(fitState.hangarId, nextConfig)) {
    return;
  }

  fitState.slots = getShipSlots(h.shipId);
  applyExtraSlotBonus(fitState.draft?.extras);
  compactCurrentFit();
  compactAllDroneDrafts();
  compactCurrentPetDraft();
  clearFitSelection();
  fitState.used = computeUsage(fitState.draft);

  showFitError("");

  const titleEl = document.getElementById("fitTitle");
  if (titleEl) {
    titleEl.textContent = `Équipement — ${h.shipId} — Config ${fitState.configNo}`;
  window.GameWindowManager?.setTitle(
    equipWindowId(),
    `Équipement — ${h.shipId} — Config ${fitState.configNo}`
  );
  }

  document.querySelectorAll(".fitCfgBtn").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.cfg) === fitState.configNo);
  });
  refreshFitCopyConfigLabel();

  renderSlots();
  renderInventoryPalette();
  renderShipModulesList();
  if (fitState.section === "drones") renderDroneEquipment(user);
  if (fitState.section === "pet") renderPetEquipment(user);
}

// Équipement ouvert sur fond transparent : masque tout l'arrière-plan
// (tuiles vaisseaux, onglets, header...) sauf la barre de titre.
// Via classe + CSS (!important) : le display:none inline seul perd face
// aux display:flex !important des feuilles de style.
// À la fermeture, tout est restauré.
function setHangarBehindVisible(visible) {
  try {
    const host = document.getElementById("hangarWindow");
    if (host) host.classList.toggle("fit-open", !visible);
    // Page profil standalone : même bascule (barre réduire masquée aussi).
    const profile = document.getElementById("profileWindow");
    if (profile) profile.classList.toggle("fit-open", !visible);
    const panel = document.getElementById("panel_hangars");
    if (panel) panel.classList.toggle("fit-hidden", !visible);
  } catch {}
}

// Sauvegarde de l'équipement (bouton Sauvegarder de la barre de titre).
function saveFitModal() {
  saveGameBeforeProfileAction();
  user = getCurrentUserFull();
  if (!user) return showFitError("Non connecté.");
  reconcileFitInventory(user);
  compactCurrentFit();
  const usage = computeUsage(fitState.draft);

  for (const [itemId, used] of Object.entries(usage)) {
    if (isRouletteModuleId(itemId)) {
      const all = Array.isArray(user?.inventory?.shipModules) ? user.inventory.shipModules : [];
      const hasIt = all.some(m => m?.id === itemId);

      const own = hasIt ? 1 : 0;
      if (used > own) {
        showFitError(`Module introuvable: ${itemId}`);
        return;
      }
      continue;
    }

    const own = ownedCount(user, itemId);
    if (used > own) {
      showFitError(`Trop de "${findCatalogItem(itemId)?.name || itemId}" équipés: ${used}/${own}`);
      return;
    }
  }

  // Sauvegarder = la seule référence : vérification en direct, grisé hors base.
  const access = getHangarActionAccess("equip");
  refreshFitApplyButton();
  if (!access.ok) {
    showFitError(access.error);
    return;
  }

  // Vaisseau + drones + REX de la config affichée, en un seul passage.
  const out = saveHangarLoadout(fitState.hangarId, {
    ship: fitState.draft,
    drones: fitState.droneDrafts || {},
    pet: user?.pet?.owned === true ? { ...fitState.petDraft, design: fitState.petDesign } : null,
  }, fitState.configNo);
  if (!out.ok) {
    showFitError(out.error || "Sauvegarde impossible");
    return;
  }

  // Case Cosmétique (propre à chaque hangar + config) : enregistrée avec le reste.
  const cosOut = commitDroneCosmeticDrafts();
  if (!cosOut.ok) {
    showFitError(cosOut.error || "Sauvegarde impossible");
    return;
  }

  // Brouillons de l'autre configuration : appliqués aussi, sinon ils sont perdus.
  let otherApplied = 0;
  if (fitState.stash) {
    for (const otherNo of [1, 2]) {
      if (otherNo === fitState.configNo) continue;
      const stashed = fitState.stash[otherNo];
      if (!stashed) continue;
      const fresh = getCurrentUserFull();
      const outOther = saveHangarLoadout(fitState.hangarId, {
        ship: stashed.draft,
        drones: stashed.droneDrafts || {},
        pet: fresh?.pet?.owned === true ? { ...stashed.petDraft, design: stashed.petDesign ?? null } : null,
      }, otherNo);
      if (!outOther.ok) {
        showFitError(`Config ${otherNo} : ${outOther.error || "Sauvegarde impossible"}`);
        return;
      }
      delete fitState.stash[otherNo];
      otherApplied += 1;
    }
  }

  user = getCurrentUserFull();
  // La config appliquée devient le brouillon de référence (retours 1/2 cohérents).
  if (fitState.stash) delete fitState.stash[fitState.configNo];
  const activeHangar = user.hangars.find(h => h.active);
  const appliedLive = activeHangar?.id === fitState.hangarId && Number(activeHangar.activeConfig) === fitState.configNo;
  setMsg(appliedLive
    ? `Configuration ${fitState.configNo} appliquée en jeu.`
    : `Configuration ${fitState.configNo} enregistrée. En jeu : configuration ${activeHangar?.activeConfig || 1}.`, true);
  if (otherApplied > 0) setMsg(`Configurations 1 et 2 enregistrées.`, true);

  closeFitModal();

  renderHeader(user);
  renderStats(user);
  renderHangars(user);
  refreshShopIfVisible();
}

// Boutons Retour / Sauvegarder dans la barre de titre (remplacent réduire).
function mountFitTitlebarButtons() {
  try {
    const host = document.getElementById("hangarWindow") || document.getElementById("profileWindow");
    const bar = host?.querySelector(":scope > .gameWinBar");
    if (!bar || bar.querySelector("#fitTitlebarGroup")) return;
    const group = document.createElement("span");
    group.id = "fitTitlebarGroup";
    group.className = "fitTitlebarGroup";
    const back = document.createElement("button");
    back.id = "fitTitlebarBack";
    back.type = "button";
    back.className = "fitTitlebarBtn";
    back.textContent = "Retour";
    back.onclick = () => closeFitModal();
    const save = document.createElement("button");
    save.id = "fitTitlebarSave";
    save.type = "button";
    save.className = "fitTitlebarBtn primary";
    save.textContent = "Sauvegarder";
    save.onclick = () => saveFitModal();
    group.appendChild(back);
    group.appendChild(save);
    bar.appendChild(group);
    refreshFitApplyButton();
  } catch {}
}

function unmountFitTitlebarButtons() {
  try { document.getElementById("fitTitlebarGroup")?.remove(); } catch {}
}

function openFitModal(hangarId) {
  // Ouverture libre (même hors base) : tout est brouillon local, Appliquer exige la base.
  if (!hasIntegratedHangarWindow()) {
    return setMsg("Cette action doit être effectuée depuis la fenêtre Hangars du jeu.", false);
  }
  if (!window.__ORBIT_ENGINE__?.getHangarAccess?.()) return setMsg("Le moteur du jeu n'est pas encore prêt.", false);
  hookFitDiscardOnMinimize();
  if (!fitOverlayEl) fitOverlayEl = buildFitWindow();

  user = getCurrentUserFull();
  if (!user) return (location.href = "./AUTH.html");

  const h = (user.hangars || []).find((x) => x?.id === hangarId);
  if (!h) return setMsg("Hangar introuvable", false);

  fitState.hangarId = hangarId;
  clearFitSelection();
  setFitSection("ship");

  fitState.configNo = Number(h.activeConfig) === 2 ? 2 : 1;
  fitState.stash = {};
  fitState.cosmeticDrafts = null;
  if (!initFitDrafts(hangarId, fitState.configNo)) return setMsg("Hangar introuvable", false);
  reconcileFitInventory(user);
  refreshFitApplyButton();

const titleEl = document.getElementById("fitTitle");
const subEl = document.getElementById("fitSub");
if (titleEl) titleEl.textContent = `Équipement — ${h.shipId} — Config ${fitState.configNo}`;
window.GameWindowManager?.setTitle(
  equipWindowId(),
  `Équipement — ${h.shipId} — Config ${fitState.configNo}`
);
  if (subEl) {
    subEl.textContent = `Slots: Lasers ${fitState.slots.lasers} • Génés ${fitState.slots.gens} • Extras ${fitState.slots.extras} • Modules ${fitState.slots.shipMods}`;
  }

  let cfgBar = document.getElementById("fitConfigBar");

if (!cfgBar) {
  cfgBar = document.createElement("div");
  cfgBar.id = "fitConfigBar";
  cfgBar.style.cssText = `
    display:flex;
    align-items:center;
    gap:8px;
    margin:10px 0 14px;
  `;

  cfgBar.innerHTML = `
    <span style="font-size:13px;color:rgba(232,244,255,.65);font-weight:800;">
      Configuration :
    </span>
    <button class="fitCfgBtn" data-cfg="1">1</button>
    <button class="fitCfgBtn" data-cfg="2">2</button>
  `;

  subEl.insertAdjacentElement("afterend", cfgBar);

  cfgBar.querySelectorAll(".fitCfgBtn").forEach((btn) => {
    btn.addEventListener("click", () => {
      setFitModalConfig(Number(btn.dataset.cfg));
    });
  });
}

cfgBar.querySelectorAll(".fitCfgBtn").forEach((b) => {
  b.classList.toggle("active", Number(b.dataset.cfg) === fitState.configNo);
  b.onclick = () => setFitModalConfig(Number(b.dataset.cfg));
});

  const shipModsCountEl = document.getElementById("shipModsCount");
  if (shipModsCountEl) shipModsCountEl.textContent = fitState.slots.shipMods;

  showFitError("");

  const filterSel = document.getElementById("fitInvFilter");
  if (filterSel) {
    filterSel.onchange = () => {
      showFitError("");
      renderInventoryPalette();
    };
  }

  // Deuxième clic pour confirmer (comme « Tout retirer » du hangar).
  document.querySelectorAll("#fitBtnResetAll").forEach((btn) => {
    const disarm = () => {
      clearTimeout(btn._armTimer);
      if (!btn.classList.contains("armed")) return;
      btn.classList.remove("armed");
      btn.textContent = btn.dataset.label || "Tout retirer";
    };
    disarm();
    btn.onclick = () => {
      if (btn.classList.contains("armed")) { disarm(); resetAllSlots(); return; }
      btn.dataset.label = btn.textContent;
      btn.classList.add("armed");
      btn.textContent = "Confirmer ?";
      btn._armTimer = setTimeout(disarm, 3000);
    };
  });
  refreshFitCopyConfigLabel();
  const btnCopyConfig = document.getElementById("fitBtnCopyConfig");
  if (btnCopyConfig) btnCopyConfig.onclick = () => copyFitToOtherConfig();
  const btnFillBest = document.getElementById("fitBtnFillBest");
  if (btnFillBest) btnFillBest.onclick = () => fillFitBest();
  const copyOverlay = document.getElementById("fitCopyOverlay");
  const btnCopyShip = document.getElementById("fitBtnCopyShip");
  if (btnCopyShip) btnCopyShip.onclick = () => openFitCopyShip();
  const btnCopyClose = document.getElementById("fitCopyClose");
  if (btnCopyClose && copyOverlay) btnCopyClose.onclick = () => { copyOverlay.style.display = "none"; };
  // Comme une fenêtre classique : cliquer sur l'icône de la barre ferme aussi.
  const copyIcon = copyOverlay?.querySelector(".fitCopyBarIcon");
  if (copyIcon) copyIcon.onclick = () => { copyOverlay.style.display = "none"; };
  if (copyOverlay) copyOverlay.onclick = (e) => { if (e.target === copyOverlay) copyOverlay.style.display = "none"; };
  const btnCopyShipGo = document.getElementById("fitBtnCopyShipGo");
  if (btnCopyShipGo) {
    btnCopyShipGo.onclick = () => {
      const target = String(document.getElementById("fitCopyShipSelect")?.value || "");
      const raw = String(document.getElementById("fitCopyCfgSelect")?.value || "1");
      const cfg = raw === "both" ? "both" : raw === "2" ? 2 : 1;
      if (copyFitToShip(target, cfg) && copyOverlay) copyOverlay.style.display = "none";
    };
  }
  for (const id of ["fitCopyShipSelect", "fitCopyCfgSelect"]) {
    const el = document.getElementById(id);
    if (el) el.onchange = () => refreshFitCopyShipText();
  }
  const btnReturnSelection = document.getElementById("fitBtnReturnSelection");
  if (btnReturnSelection) btnReturnSelection.onclick = returnSelectedEquippedItems;

  // Presets
  refreshPresetSelect();

  const presetOverlay = document.getElementById("presetOverlay");
  const btnPresets = document.getElementById("fitBtnPresets");
  const btnPresetClose = document.getElementById("presetClose");

  if (btnPresets && presetOverlay) {
    btnPresets.onclick = () => {
      refreshPresetSelect();
      presetOverlay.style.display = "grid";
    };
  }
  if (btnPresetClose && presetOverlay) {
    btnPresetClose.onclick = () => {
      presetOverlay.style.display = "none";
    };
  }
  if (presetOverlay) {
    presetOverlay.onclick = (e) => {
      if (e.target === presetOverlay) presetOverlay.style.display = "none";
    };
  }

  const selPreset = document.getElementById("fitPresetSelect");
  const btnQuickLoad = document.getElementById("fitBtnQuickLoad");
  if (btnQuickLoad && selPreset) {
    btnQuickLoad.onclick = () => {
      const key = String(selPreset.value || "");
      if (!key) return showFitError("Choisis un preset");
      document.getElementById("fitBtnLoadPreset")?.click();
    };
  }

  const btnSavePreset = document.getElementById("fitBtnSavePreset");
  const inpPresetName = document.getElementById("fitPresetName");
  if (btnSavePreset && inpPresetName) {
    btnSavePreset.onclick = () => {
      const name = String(inpPresetName.value || "").trim();
      if (!name) return showFitError("Donne un nom au preset");
      const res = saveFitPreset(fitState.hangarId, name, captureFullPreset());
      if (!res?.ok) return showFitError(res?.error || "Sauvegarde impossible");
      user = getCurrentUserFull() || res.user || user;
      inpPresetName.value = "";
      showFitError("");
      refreshPresetSelect();
      setMsg("Preset sauvegardé (configs 1 et 2 complètes)", true);
    };
  }

  const btnLoad = document.getElementById("fitBtnLoadPreset");
  if (btnLoad && selPreset) {
    btnLoad.onclick = () => {
      // Preset = modification du vaisseau : verrouillé hors base.
      if (shipEditLocked()) return showFitError("Hors base : le vaisseau ne peut pas être modifié.");
      const key = String(selPreset.value || "");
      if (!key) return showFitError("Choisis un preset");
      const presets = loadPresets(user, fitState.hangarId);
      const raw = presets[key];
      if (!raw) return showFitError("Preset introuvable");

      const { configs, cosmetics } = presetConfigsOf(raw);
      fitState.stash ??= {};
      for (const cfg of [1, 2]) {
        const src = configs?.[String(cfg)];
        if (!src) continue;
        if (cfg === fitState.configNo) {
          // Ancien preset : vaisseau seul, drones et P.E.T restent tels quels.
          if (src.legacy) {
            const p = sanitizePresetDraft(src.ship, user);
            applyExtraSlotBonus(p.extras);
            fitState.draft = {
              lasers: normalizeFitArray(p.lasers, fitState.slots.lasers),
              gens: normalizeFitArray(p.gens, fitState.slots.gens),
              extras: normalizeFitArray(p.extras, fitState.slots.extras),
              particle: normalizeFitArray(p.particle, fitState.slots.particle),
              shipMods: normalizeFitArray(p.shipMods, fitState.slots.shipMods),
            };
          } else if (!initFitDrafts(fitState.hangarId, cfg, src)) {
            return showFitError("Preset illisible");
          }
          delete fitState.stash[cfg];
        } else if (!src.legacy) {
          // Autre config : mise de côté, enregistrée elle aussi par Sauvegarder.
          const other = buildFitDraftsFor(fitState.hangarId, cfg, src);
          if (other) fitState.stash[cfg] = other;
        }
      }
      // Cosmétiques des drones : par config (ancien preset : les mêmes pour
      // les deux configs).
      for (const cfg of [1, 2]) {
        const src = configs?.[String(cfg)];
        const cfgCos = src && !src.legacy && src.cosmetics && typeof src.cosmetics === "object" && Object.keys(src.cosmetics).length
          ? src.cosmetics : cosmetics;
        if (!cfgCos || typeof cfgCos !== "object") continue;
        const drafts = ensureCosmeticDrafts(fitState.hangarId, cfg);
        for (const drone of user?.drones?.items || []) {
          if (!Object.prototype.hasOwnProperty.call(cfgCos, drone.id)) continue;
          drafts[drone.id] = getDroneCosmetic(cfgCos[drone.id])?.itemId || null;
        }
      }
      compactCurrentFit();
      compactAllDroneDrafts();
      compactCurrentPetDraft();
      fitState.used = computeUsage(fitState.draft);
      clearFitSelection();
      showFitError("");
      renderSlots();
      renderInventoryPalette();
      renderShipModulesList();
      try { renderDroneEquipment(user); } catch {}
      try { renderPetEquipment(user); } catch {}
      if (presetOverlay) presetOverlay.style.display = "none";
      setMsg("Preset chargé : vérifie puis Sauvegarde pour l'appliquer (configs 1 et 2).", true);
    };
  }

  const btnDel = document.getElementById("fitBtnDeletePreset");
  if (btnDel && selPreset) {
    btnDel.onclick = () => {
      const key = String(selPreset.value || "");
      if (!key) return showFitError("Choisis un preset");
      const res = deleteFitPreset(fitState.hangarId, key);
      if (!res?.ok) return showFitError(res?.error || "Suppression impossible");
      user = getCurrentUserFull() || res.user || user;

      showFitError("");
      refreshPresetSelect();
      setMsg("Preset supprimé", true);
    };
  }

  // Annuler : jette les brouillons et recharge l'équipement sauvegardé,
  // sans fermer la fenêtre (Retour = fermer sans sauvegarder).
  document.getElementById("fitBtnAnnuler").onclick = () => {
    if (!fitState.hangarId) return closeFitModal();
    user = getCurrentUserFull();
    fitState.stash = {};
    if (!initFitDrafts(fitState.hangarId, fitState.configNo)) return;
    clearFitSelection();
    showFitError("");
    renderSlots();
    renderInventoryPalette();
    renderShipModulesList();
    try { renderDroneEquipment(user); } catch {}
    try { renderPetEquipment(user); } catch {}
    setMsg("Modifications annulées", true);
  };

fitState.used = computeUsage(fitState.draft);
renderSlots();
renderInventoryPalette();
renderShipModulesList();

fitOverlayEl.style.display = "grid";
setHangarBehindVisible(false);
mountFitTitlebarButtons();
}

function closeFitModal() {
  if (!fitOverlayEl) return;

  fitOverlayEl.style.display = "none";
  unmountFitTitlebarButtons();
  setHangarBehindVisible(true);
  window.GameWindowManager?.setTitle(equipWindowId(), equipWindowHomeTitle());

  fitState.hangarId = null;
  fitState.configNo = 1;
  clearFitSelection();
  fitState.draft = null;
  // Fermer = tout annuler : les brouillons sont jetés, rien n'est persisté.
  fitState.droneDrafts = null;
  fitState.cosmeticDrafts = null;
  fitState.petDraft = null;
  fitState.petDesign = null;
  fitState.stash = null;
  fitState.used = null;

  showFitError("");

  const filterSel = document.getElementById("fitInvFilter");
  if (filterSel) filterSel.value = "all";

  const inv = document.getElementById("fitInvGrid");
  if (inv) inv.innerHTML = "";
  const a = document.getElementById("fitSlotsLasers");
  const b = document.getElementById("fitSlotsGens");
  const c = document.getElementById("fitSlotsExtras");
  const cp = document.getElementById("fitSlotsParticle");
  if (cp) cp.innerHTML = "";
  const d = document.getElementById("fitSlotsShipMods");
  if (a) a.innerHTML = "";
  if (b) b.innerHTML = "";
  if (c) c.innerHTML = "";
  if (d) d.innerHTML = "";
}

// -------------------- Overlay intégré jeu --------------------
const AUTH_URL = location.pathname.includes("/PUBLIC/")
  ? "./AUTH.html"
  : "./PUBLIC/AUTH.html";

function openProfileOverlay() {
  saveGameBeforeProfileAction();

  user = getCurrentUserFull();

  if (!user) {
    location.href = AUTH_URL;
    return;
  }

  const overlay = document.getElementById("profileOverlay");
  if (window.GameWindowManager) window.GameWindowManager.restore("profileWindow");
  else if (overlay) overlay.style.display = "block";
  // Auto-réparation : un titre Équipement resté bloqué revient à Espace pilote.
  window.GameWindowManager?.setTitle("profileWindow", "Espace pilote");

  renderHeader(user);
  setTab(tab);
  if (profileIsVisible()) renderActiveProfilePanel();
}

function closeProfileOverlay({ immediate = false } = {}) {
  // Baisser la fenêtre = annuler : les brouillons d'équipement sont jetés
  // (standalone uniquement — en jeu c'est la fenêtre Hangars qui s'en charge).
  if (!document.getElementById("hangarWindowPanel")) closeFitModal();
  const overlay = document.getElementById("profileOverlay");
  if (window.GameWindowManager && !immediate) window.GameWindowManager.minimize("profileWindow");
  else if (overlay) overlay.style.display = "none";
}

function registerProfileWindow() {
  const root = document.getElementById("profileOverlay");
  const card = document.getElementById("profileWindow");
  if (!root || !card || !window.GameWindowManager) return;
  window.GameWindowManager.register({
    id: "profileWindow",
    title: "Espace pilote",
    icon: `<img class="menuIconImg" src="/ASSETS/UI/MENU/profile_hover.png" alt="" draggable="false">`,
    root,
    card,
    defaultOpen: false,
  });
  hookFitDiscardOnMinimize();
}

function openShopOverlay() {
  saveGameBeforeProfileAction();

  user = getCurrentUserFull();

  if (!user) {
    location.href = AUTH_URL;
    return;
  }

  const overlay = document.getElementById("shopOverlay");
  if (window.GameWindowManager) window.GameWindowManager.restore("shopWindow");
  else if (overlay) overlay.style.display = "block";

  // Ouverture boutique : toujours l'onglet Munitions lasers par défaut.
  shopTab = "ammo";
  try { localStorage.setItem("orbit_shop_tab", shopTab); } catch {}
  selectedShopItemId = null;
  lastShopListSignature = null;
  document.querySelectorAll("#shopWindowTabs .tabBtn, #shopTabs .subtabBtn").forEach((button) => {
    button.classList.toggle("active", button.dataset.shop === shopTab);
  });
  // Rendu immédiat (pas conditionné à shopIsVisible : restore() peut être
  // async et laisser un panneau vide avec l'onglet actif).
  try { renderShop(user); } catch {}
  // Second passage après affichage réel (fenêtre flottante / animation).
  try {
    requestAnimationFrame(() => {
      try {
        const fresh = getCurrentUserFull() || user;
        if (fresh) { user = fresh; renderShop(fresh); }
      } catch {}
    });
  } catch {}
}

function closeShopOverlay({ immediate = false } = {}) {
  const overlay = document.getElementById("shopOverlay");
  if (window.GameWindowManager && !immediate) window.GameWindowManager.minimize("shopWindow");
  else if (overlay) overlay.style.display = "none";
}

function registerShopWindow() {
  const root = document.getElementById("shopOverlay");
  const card = document.getElementById("shopWindow");
  if (!root || !card || !window.GameWindowManager) return;
  window.GameWindowManager.register({
    id: "shopWindow",
    title: "Boutique",
    icon: `<img class="menuIconImg" src="/ASSETS/UI/MENU/shop_hover.png" alt="" draggable="false">`,
    root,
    card,
    defaultOpen: false,
  });
}

function hangarIsVisible() {
  const overlay = document.getElementById("hangarOverlay");
  return !!overlay && overlay.style.display !== "none" && !overlay.hidden
    && !overlay.classList.contains("gameWinMinimized");
}

// Id de la fenêtre qui porte l'équipement : la fenêtre Hangars en jeu,
// l'Espace pilote sur la page standalone.
function equipWindowId() {
  return document.getElementById("hangarWindowPanel") ? "hangarWindow" : "profileWindow";
}

function equipWindowHomeTitle() {
  return document.getElementById("hangarWindowPanel") ? "Hangars & Équipement" : "Espace pilote";
}

function openHangarOverlay() {
  saveGameBeforeProfileAction();

  user = getCurrentUserFull();

  if (!user) {
    location.href = AUTH_URL;
    return;
  }

  const overlay = document.getElementById("hangarOverlay");
  if (window.GameWindowManager) window.GameWindowManager.restore("hangarWindow");
  else if (overlay) overlay.style.display = "block";

  document.querySelectorAll("#hangarWindowTabs .tabBtn").forEach((button) => {
    button.classList.toggle("active", button.dataset.hangartab === "hangars");
  });
  if (hangarIsVisible()) renderHangars(user);
}

function closeHangarOverlay({ immediate = false } = {}) {
  // Baisser la fenêtre = annuler : les brouillons d'équipement sont jetés.
  closeFitModal();
  const overlay = document.getElementById("hangarOverlay");
  if (window.GameWindowManager && !immediate) window.GameWindowManager.minimize("hangarWindow");
  else if (overlay) overlay.style.display = "none";
}

function registerHangarWindow() {
  const root = document.getElementById("hangarOverlay");
  const card = document.getElementById("hangarWindow");
  if (!root || !card || !window.GameWindowManager) return;
  window.GameWindowManager.register({
    id: "hangarWindow",
    title: "Hangars & Équipement",
    icon: `<img class="menuIconImg" src="/ASSETS/UI/MENU/hangar_hover.png" alt="" draggable="false">`,
    root,
    card,
    defaultOpen: false,
  });
  hookFitDiscardOnMinimize();
}

function wireHangarTabsOnce() {
  const root = document.getElementById("hangarWindowTabs");
  if (!root || root.__hangarTabsWired) return;
  root.__hangarTabsWired = true;
  root.querySelectorAll(".tabBtn").forEach((button) => {
    button.addEventListener("click", () => {
      if (button.dataset.hangartab === "equipment") {
        const hangars = Array.isArray(user?.hangars) ? user.hangars : [];
        const active = hangars.find((h) => h?.active) || hangars[0];
        const targetId = selectedHangarId || active?.id;
        if (!targetId) return setMsg("Aucun hangar à équiper.", false);
        // L'onglet Équipement est une action : HANGARS reste surligné.
        openFitModal(targetId);
        return;
      }
      root.querySelectorAll(".tabBtn").forEach((b) =>
        b.classList.toggle("active", b === button));
      if (user) renderHangars(user);
    });
  });
}

// Le bouton réduire du window manager contourne closeProfileOverlay :
// baisser la fenêtre = annuler les brouillons d'équipement (rien n'est appliqué).
function hookFitDiscardOnMinimize() {
  const manager = window.GameWindowManager;
  if (!manager || manager.__fitDiscardHooked) return;
  manager.__fitDiscardHooked = true;
  const baseMinimize = manager.minimize.bind(manager);
  manager.minimize = (id, ...rest) => {
    if (String(id) === "hangarWindow") {
      try { closeFitModal(); } catch {}
    } else if (String(id) === "profileWindow" && !document.getElementById("hangarWindowPanel")) {
      try { closeFitModal(); } catch {}
    }
    return baseMinimize(id, ...rest);
  };
}

// -------------------- Boot --------------------
function boot() {

  setMsg("", true);

  user = getCurrentUserFull();

  if (!user) {
    location.href = AUTH_URL;
    return;
  }


  renderHeader(user);
  setTab(tab);
  if (profileIsVisible()) renderActiveProfilePanel();

}

// -------------------- Buttons --------------------
document.getElementById("btnGameHub")?.addEventListener("click", () => {
  if (window.GameWindowManager?.isOpen("profileWindow")) window.GameWindowManager.minimize("profileWindow");
  else openProfileOverlay();
});

document.getElementById("btnShopHub")?.addEventListener("click", () => {
  if (window.GameWindowManager?.isOpen("shopWindow")) window.GameWindowManager.minimize("shopWindow");
  else openShopOverlay();
});

document.getElementById("btnHangarHub")?.addEventListener("click", () => {
  if (window.GameWindowManager?.isOpen("hangarWindow")) {
    // Sauvegarde avec les règles habituelles, puis réduit même en cas de refus.
    // Les brouillons non sauvegardés sont annulés par la réduction.
    if (fitState.hangarId) saveFitModal();
    window.GameWindowManager.minimize("hangarWindow");
  } else openHangarOverlay();
});

btnLogout?.addEventListener("click", async () => {
  if (btnLogout.disabled) return;
  btnLogout.disabled = true;
  const previousText = btnLogout.textContent;
  btnLogout.textContent = "Sauvegarde…";
  try {
    const result = await logout();
    if (!result?.ok) return showToast(result?.error || "Déconnexion impossible.", "error");
    location.href = AUTH_URL;
  } catch {
    showToast("Sauvegarde impossible. Réessaie quand la connexion revient.", "error");
  } finally {
    btnLogout.disabled = false;
    btnLogout.textContent = previousText;
  }
});

btnSessionMenu?.addEventListener("click", (event) => {
  event.stopPropagation();
  const open = !sessionMenu?.classList.contains("open");
  sessionMenu?.classList.toggle("open", open);
  btnSessionMenu.setAttribute("aria-expanded", String(open));
});

document.addEventListener("click", (event) => {
  if (event.target.closest(".sessionDockMenu")) return;
  sessionMenu?.classList.remove("open");
  btnSessionMenu?.setAttribute("aria-expanded", "false");
});

btnRestartGame?.addEventListener("click", async () => {
  const previousText = btnRestartGame.textContent;
  btnRestartGame.disabled = true;
  btnRestartGame.textContent = "Redémarrage…";
  try {
    // Finir d'abord la sauvegarde du compte. Le nettoyage ne concerne que
    // l'état temporaire de cet onglet, jamais la session ni la progression.
    if (netActive()) await flushNetUser();
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.map((key) => caches.delete(key)));
    }
    sessionStorage.clear();
  } catch (error) {
    console.warn("Redémarrage avec nettoyage partiel", error);
  }
  location.reload();
  btnRestartGame.disabled = false;
  btnRestartGame.textContent = previousText;
});

// Plein écran (PC + mobile) depuis le menu Session. API Fullscreen quand
// dispo (tous PC, Android, iPad), repli orientation paysage sur iPhone
// (Safari iOS ne propose pas le vrai plein écran générique).
function sessionFullscreenSupported() {
  try {
    const el = document.documentElement;
    return !!(el.requestFullscreen || el.webkitRequestFullscreen);
  } catch { return false; }
}
function sessionIsFullscreen() {
  try {
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  } catch { return false; }
}
function refreshFullscreenLabel() {
  if (!btnFullscreen) return;
  if (!sessionFullscreenSupported()) {
    btnFullscreen.textContent = "Plein écran (paysage)";
    return;
  }
  btnFullscreen.textContent = sessionIsFullscreen() ? "Quitter plein écran" : "Plein écran";
}
async function toggleSessionFullscreen() {
  try {
    if (sessionIsFullscreen()) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      return;
    }
    const el = document.documentElement;
    if (el.requestFullscreen) {
      try {
        await el.requestFullscreen({ navigationUI: "hide" });
      } catch {
        await el.requestFullscreen();
      }
    } else if (el.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    } else {
      // Repli mobile (iPhone) : verrouille le paysage si possible.
      try {
        if (screen.orientation?.lock) await screen.orientation.lock("landscape").catch(() => {});
      } catch {}
    }
    // Sur mobile, le paysage immersif aide aussi quand le plein écran passe.
    try {
      if (screen.orientation?.lock && /Android|Mobile/i.test(navigator.userAgent || "")) {
        await screen.orientation.lock("landscape").catch(() => {});
      }
    } catch {}
  } catch (error) {
    console.warn("Plein écran indisponible", error);
  }
}
btnFullscreen?.addEventListener("click", async (event) => {
  event.stopPropagation();
  await toggleSessionFullscreen();
  refreshFullscreenLabel();
  sessionMenu?.classList.remove("open");
  btnSessionMenu?.setAttribute("aria-expanded", "false");
});
try {
  document.addEventListener("fullscreenchange", refreshFullscreenLabel);
  document.addEventListener("webkitfullscreenchange", refreshFullscreenLabel);
} catch {}
refreshFullscreenLabel();

btnStart?.addEventListener("click", () => {
  closeProfileOverlay();
});

window.HyperionProfile = {
  open: openProfileOverlay,
  close: closeProfileOverlay,
  openShop: openShopOverlay,
  closeShop: closeShopOverlay,
  openHangar: openHangarOverlay,
  closeHangar: closeHangarOverlay,
};
compactCurrentFit();

// One refresh per mutation, and only for the visible panel.
let accountRefreshFrame = 0;
function reconcileFitInventory(currentUser) {
  if (!fitState.hangarId) return;
  const prune = draft => pruneUnavailableLoadout({ ship: draft.draft, drones: draft.droneDrafts, pet: draft.petDraft }, currentUser);
  let removed = prune(fitState);
  for (const draft of Object.values(fitState.stash || {})) removed += prune(draft);
  if (!removed) return;
  compactCurrentFit();
  compactAllDroneDrafts();
  compactCurrentPetDraft();
  clearFitSelection();
  renderSlots();
  renderDroneEquipment(currentUser);
  renderPetEquipment(currentUser);
  renderInventoryPalette();
}
function profileIsVisible() {
  const overlay = document.getElementById("profileOverlay");
  return !!overlay && overlay.style.display !== "none" && !overlay.hidden
    && !overlay.classList.contains("gameWinMinimized");
}

function renderActiveProfilePanel({ mutation = false } = {}) {
  if (!user) return;
  if (tab === "stats") renderStats(user);
  if (tab === "npcs") renderNpcStats(user);
  if (tab === "hangars" && !document.getElementById("hangarWindowPanel")) renderHangars(user);
  // Onglet inventaire supprimé de l'Espace pilote : voir la fenêtre Inventaire (UI/UI_TDM.js).
  // Page standalone (PROFILE.html) : la boutique reste un onglet du profil.
  // En jeu, la boutique a sa propre fenêtre et ne passe plus par ici.
  if (tab === "shop" && !document.getElementById("shopWindowPanel") && !(mutation && shopTab === "extras")) renderShop(user);
}

window.addEventListener("orbit:user-updated", event => {
  // Les disques ne modifient ni inventaire équipé ni brouillons de hangar.
  // Mettre à jour le solde sans normaliser et reconstruire ces panneaux.
  if (event?.detail?.source === "pilot-disks") {
    if (!shopIsVisible()) return;
    user = netList()[0] || getCurrentUserFull();
    if (user && shopTab !== "extras") renderShop(user);
    return;
  }
  if ((!profileIsVisible() && !shopIsVisible() && !hangarIsVisible() && !settingsAccountVisible()) || accountRefreshFrame) return;
  accountRefreshFrame = requestAnimationFrame(() => {
    accountRefreshFrame = 0;
    user = getCurrentUserFull();
    if (!user) return;
    const fitOpen = !!(fitOverlayEl && fitOverlayEl.style.display !== "none" && fitState.hangarId);
    reconcileFitInventory(user);
    if (profileIsVisible()) {
      renderHeader(user);
      renderActiveProfilePanel({ mutation: true });
    }
    if (settingsAccountVisible()) renderAccount(user);
    if (shopIsVisible() && shopTab !== "extras") renderShop(user);
    // Ne pas reconstruire le panneau Hangars pendant l'édition : son innerHTML
    // contient la modale et détruirait le brouillon ainsi que ses boutons.
    if (hangarIsVisible() && !fitOpen) renderHangars(user);
    if (fitOpen) {
      renderDroneEquipment(user);
      renderInventoryPalette();
    }
  });
});

window.addEventListener("orbit:net-adopted", () => {
  window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { source: "progress" } }));
});

// Boutique du passe (jeu) : un module vient d'être tiré aux clés.
// Si la roulette ou l'historique est visible, on reconstruit la vue extras
// avec le compte frais (sinon fermeture/rouverture nécessaire).
window.addEventListener("orbit:pass-module-rolled", () => {
  try {
    if (!shopIsVisible() && !moduleWindowVisible()) return;
    const rv = document.getElementById("rouletteView");
    const hv = document.getElementById("moduleHistoryView");
    const pv = document.getElementById("moduleProbaView");
    const av = document.getElementById("moduleAdvisorView");
    const extrasVisible = (rv && rv.style.display !== "none") || (hv && hv.style.display !== "none") || (pv && pv.style.display !== "none") || (av && av.style.display !== "none");
    if (!extrasVisible) return;
    const fresh = getCurrentUserFull();
    if (!fresh) return;
    user = fresh;
    renderExtrasRoulette(fresh);
  } catch {}
});

// Fenêtre Modules dédiée : construire le contenu pendant la phase de
// restauration, y compris quand son état ouvert est repris après un refresh.
// Le gestionnaire peut ainsi mesurer et afficher directement sa taille finale.
window.addEventListener("orbit:window-restoring", (event) => {
  if (event?.detail?.id !== "moduleWindow") return;
  try { renderModuleWindow(); } catch {}
});

// Onglet Compte déplacé dans Paramètres (voir switchSettingsTab moteur).
function settingsAccountVisible() {
  const page = document.querySelector('#settingsWindow [data-settings-page="account"]');
  if (!page || !page.classList.contains("active")) return false;
  const card = document.getElementById("settingsWindow");
  return !!card && card.style.display !== "none" && !card.classList.contains("gameWinMinimized");
}

window.addEventListener("orbit:settings-tab", (event) => {
  if (event?.detail?.tab !== "account") return;
  const fresh = getCurrentUserFull();
  if (fresh) {
    user = fresh;
    renderAccount(user);
  }
});

window.addEventListener("orbit:window-restored", (event) => {
  if (event?.detail?.id !== "settingsWindow" || !settingsAccountVisible()) return;
  const fresh = getCurrentUserFull();
  if (fresh) {
    user = fresh;
    renderAccount(user);
  }
});

// Boutique restaurée : chaque ouverture repart réellement sur les munitions
// laser et construit le panneau avant son affichage. Cela couvre aussi la
// restauration automatique après un refresh.
window.addEventListener("orbit:window-restoring", (event) => {
  if (event?.detail?.id !== "shopWindow") return;
  if (!shopIsVisible()) return;
  try {
    const fresh = getCurrentUserFull() || user;
    if (!fresh) return;
    user = fresh;
    selectedShopItemId = null;
    lastShopListSignature = null;
    setShopTab("ammo");
  } catch {}
});

// NPC & Grades affiché dans Classement : rafraîchit à l'ouverture de l'onglet.
window.addEventListener("orbit:ranking-npcs-shown", () => {
  const fresh = getCurrentUserFull();
  if (!fresh) return;
  user = fresh;
  try { renderNpcStats(fresh); } catch {}
});

// Init
registerProfileWindow();
registerShopWindow();
registerHangarWindow();
wireMainTabsOnce();
wireShopTabsOnce();
wireHangarTabsOnce();
wireAccountSettingsOnce();
boot();

// Exports pour la fenêtre Inventaire en jeu (UI/UI_TDM.js) : elle rend le
// même inventaire de façon indépendante (mêmes sections, icônes, tooltips).
export {
  buildInventorySections,
  inventoryItemIcon,
  inventoryTooltipText,
  inventoryModuleTooltipHtml,
  inventoryAmmoTooltipHtml,
  inventoryModuleCardHtml,
  inventoryEntryRarity,
  inventoryQuantityLabel,
  htmlForDataAttr,
};
