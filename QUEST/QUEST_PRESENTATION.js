"use strict";

import {
  MAX_ACTIVE_QUESTS,
  QUEST_DEFINITIONS,
  canAcceptQuest,
  FORGE_CONDITIONS,
  FORGE_MAX_AMOUNT,
  findQuestDefinition,
  forgeGeneratedTitle,
  forgePreview,
  getForgeCondition,
  getForgeHistoryQuests,
  isForgeQuestDone,
  forgeTargetName,
  getForgeBlock,
  getForgeQuest,
  getQuestPrerequisiteIds,
  getQuestObjectives,
  getQuestRequiredLevel,
  getOrderedQuestDefinitions,
  isQuestComplete,
} from "./QUEST_TYPES.js";
import { getQuestExperienceReward, getQuestHonorReward } from "../SRC/CORE/PROGRESSION.js";
import { formatInteger } from "../SRC/CORE/NUMBER_FORMAT.js";
import { getResourceName } from "../SRC/DATA/RESOURCES.js";
import { SPRITE_TRIM } from "./SPRITE_TRIM.js";
import { findCatalogItem } from "../SRC/CORE/CATALOG.js";
import { periodicMissions } from "../SRC/DATA/PERIODIC_QUESTS.js";

// Dimensions du contenu visible (sans les marges transparentes du PNG).
// Ex : Streuner = 73x49 visibles sur 109x96 de canvas.
function trimmedDims(source) {
  let key = null;
  if (source?.path) key = String(source.path).replace(/\\/g, "/").replace(/\/+$/, "");
  else if (source?.src) {
    const p = String(source.src).replace(/\\/g, "/");
    const i = p.lastIndexOf("/");
    if (i > 0) key = p.slice(0, i);
  }
  const trim = (key && SPRITE_TRIM[key]) || null;
  if (trim && trim[0] > 0 && trim[1] > 0) return { w: trim[0], h: trim[1] };
  const w = Number(source?.w) || 0, h = Number(source?.h) || 0;
  if (w > 0 && h > 0) return { w, h };
  return null;
}

// Icônes SVG du terminal (courant hérité, 16px, stroke currentColor).
const svgIcon = (inner, size = 16) => `<svg class="qtIcon" width="${size}" height="${size}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
const SVG_LOCK = svgIcon(`<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/>`, 13);
const SVG_CHECK = svgIcon(`<path d="M3 8.5l3.2 3.2L13 4.8"/>`, 13);
const SVG_SEARCH = svgIcon(`<circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5l3.5 3.5"/>`, 14);

// Normalisation : plus le sprite est gros, plus on divise (jamais d'agrandissement),
// pour que toutes les images fassent à peu près la même taille cible.
const LIST_THUMB_TARGET = 40;
const DETAIL_PORTRAIT_TARGET = 112;
const OBJECTIVE_ICON_TARGET = 44;
export function normalizedSpriteSize(source, target) {
  const dims = trimmedDims(source);
  if (!dims) return { w: target, h: target };
  const k = Math.min(1, target / Math.max(dims.w, dims.h));
  return { w: Math.max(12, Math.round(dims.w * k)), h: Math.max(12, Math.round(dims.h * k)) };
}
function spriteImg(source, src, target) {
  const { w, h } = normalizedSpriteSize(source, target);
  return `<img src="${src}" width="${w}" height="${h}" style="width:${w}px;height:${h}px" alt="" loading="lazy" draggable="false" onerror="this.style.visibility='hidden'">`;
}
const escapeAttr = value => String(value ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

const QUEST_AMMO_LABELS = { x1: "LCB-10", x2: "MCB-25", x3: "MCB-50", x4: "UCB-100", x6: "RSB-75", sab: "SAB-50", rcb: "RCB-140", cbo: "CBO-100", job: "JOB-100", rb: "RB-214", pib: "PIB-100", idb: "IDB-125", vb: "VB-142", emaa: "EMAA-20", sbl: "SBL-100", abl: "A-BL", tent: "TENT-100", ice: "ICE-100", xbl: "AUREUS-12" };
const QUEST_LASER_LABELS = { laser_prl: "Laser Prometheus" };
function questLaserLabel(id) {
  if (QUEST_LASER_LABELS[id]) return QUEST_LASER_LABELS[id];
  return String(id || "Laser").replace(/^laser_?/i, "Laser ").replace(/[_-]+/g, " ").trim() || "Laser";
}

// Contrat fabriqué fait (en partie) au bot : montant prévu barré (même trait
// rouge que les Galaxy Gates), montant recalculé en dessous.
function struckAmount(before, after) {
  if (before === after) return formatInteger(after);
  return `<span class="qRewardStack"><s class="ggRewardOld">${formatInteger(before)}</s><span class="qRewardNew">${formatInteger(after)}</span></span>`;
}

function rewardRows(quest) {
  const r = quest.reward || {};
  const rows = [];
  const full = quest.fullReward ? { ...quest, reward: quest.fullReward } : null;
  const amountOf = (value) => Math.max(0, Math.floor(Number(value) || 0));
  // Montants à 0 : on n'affiche rien (ex : quêtes BL sans crédits).
  const credits = amountOf(r.credits);
  const fullCredits = full ? amountOf(full.reward.credits) : credits;
  if (fullCredits > 0) rows.push(["Crédits", struckAmount(fullCredits, credits)]);
  const exp = amountOf(getQuestExperienceReward(quest));
  const fullExp = full ? amountOf(getQuestExperienceReward(full)) : exp;
  if (fullExp > 0) rows.push(["Expérience", struckAmount(fullExp, exp)]);
  const honor = amountOf(getQuestHonorReward(quest));
  const fullHonor = full ? amountOf(getQuestHonorReward(full)) : honor;
  if (fullHonor > 0) rows.push(["Honneur", struckAmount(fullHonor, honor)]);
  for (const [type, amount] of Object.entries(r.ammo || {})) {
    if (!(Number(amount) > 0)) continue;
    rows.push([`Munitions ${QUEST_AMMO_LABELS[type] || String(type).toUpperCase()}`, formatInteger(amount)]);
  }
  for (const [id, qty] of Object.entries(r.lasers || {})) {
    if (!(Number(qty) > 0)) continue;
    rows.push([questLaserLabel(id), `${formatInteger(qty)}x`]);
  }
  for (const [id, qty] of Object.entries(r.resources || {})) {
    if (!(Number(qty) > 0)) continue;
    rows.push([getResourceName(id, qty), formatInteger(qty)]);
  }
  const galaxyEnergy = Math.max(0, Math.floor(Number(r.galaxyEnergy) || 0));
  if (galaxyEnergy > 0) rows.push(["Énergies Galaxy Gate", formatInteger(galaxyEnergy)]);
  const stakeBack = Math.max(0, Math.floor(Number(r.forgeStake) || 0));
  if (stakeBack > 0) rows.push(["Mise rendue", formatInteger(stakeBack)]);
  // Objets du catalogue (quêtes journalières / hebdomadaires).
  for (const entry of Array.isArray(r.items) ? r.items : []) {
    const qty = Math.max(1, Math.floor(Number(entry?.quantity) || 1));
    let item = null;
    try { item = findCatalogItem(entry?.itemId); } catch {}
    const ammo = Object.entries(item?.give?.ammo || {})[0];
    if (ammo) rows.push([`Munitions ${item.name}`, formatInteger((Number(ammo[1]) || 0) * qty)]);
    else rows.push([item?.fullName || item?.name || String(entry?.itemId || ""), `${formatInteger(qty)}x`]);
  }
  return rows;
}

export function formatQuestEntityName(value) {
  return String(value ?? "")
    .trim()
    .replace(/^npc_/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function objectiveLabel(objective) {
  // Visites : garde l'id de carte tel quel ("2-8", pas "2 8").
  if (objective?.kind === "visit") return String(objective?.label || objective?.type || "Objectif").trim();
  return formatQuestEntityName(objective?.label || objective?.type || "Objectif");
}

// Libellé d'Aperçu : inclut le nombre ("Éliminer 5 Boss Streuners").
// Les libellés qui ont déjà un nombre ("Éliminer 1000 X", "Visiter la carte…") sont inchangés.
// Sinon on remplace le premier article ("des", "du", "de la", "le", "un"...)
// par le montant : couvre toutes les formulations ("Collecter du Palladium"
// -> "Collecter 50 Palladium", "Détruire le Mindfire" -> "Détruire 1 Mindfire").
function apercuObjectiveLabel(objective) {
  const base = objectiveLabel(objective);
  // Grands nombres lisibles : "Éliminer 65000 X" -> "Éliminer 65 000 X".
  if (/\d/.test(base)) return base.replace(/\b\d{4,}\b/g, (n) => formatInteger(Number(n)));
  const amount = Math.max(1, Math.floor(Number(objective?.amount) || 1));
  const pattern = /\b(des|du|de la|de l'|de|le|la|les|l'|un|une)\b/i;
  // Pas d'article à remplacer : le nombre va à la fin (jamais perdu).
  if (!pattern.test(base)) return amount > 1 ? `${base} ×${formatInteger(amount)}` : base;
  return base.replace(pattern, formatInteger(amount));
}

// Contraintes d'un objectif défi, en étiquettes courtes (une par condition,
// chacune traduite séparément).
const CHALLENGE_SHIP_NAMES = { phoenix_bleu: "Phoenix Bleu", liberator: "Liberator" };
const CHALLENGE_LASER_NAMES = { laser_lf1: "LF-1" };
function questChallengeTokens(objective) {
  const cond = objective?.cond;
  if (Array.isArray(objective?.forgeRules) && objective.forgeRules.length) {
    return objective.forgeRules.map((id) => getForgeCondition(id)?.label).filter(Boolean);
  }
  if (!cond) return [];
  const tokens = [];
  if (cond.solo) tokens.push("En solo");
  if (cond.config) tokens.push(`Config ${cond.config}`);
  if (cond.ship) tokens.push(`Vaisseau : ${CHALLENGE_SHIP_NAMES[cond.ship] || cond.ship}`);
  if (cond.laser) tokens.push(`Lasers ${CHALLENGE_LASER_NAMES[cond.laser] || cond.laser} uniquement`);
  if (cond.maxLasers) tokens.push(`${cond.maxLasers} laser maximum`);
  if (cond.ammo) tokens.push(`Munitions ${QUEST_AMMO_LABELS[cond.ammo] || String(cond.ammo).toUpperCase()} uniquement`);
  if (cond.stayed) tokens.push("Sans bouger");
  if (cond.hullIntact) tokens.push("Sans perte de coque");
  return tokens;
}
const challengeChips = (objective, cls) => {
  const tokens = questChallengeTokens(objective);
  return tokens.length ? `<span class="${cls}">${tokens.map(token => `<span>${token}</span>`).join("")}</span>` : "";
};

// Où trouver la cible d'un objectif, en une ligne.
function objectiveWhere(objective, npcLocations, collectables) {
  if (objective.kind === "visit") return `Destination : carte ${objective.type}`;
  if (objective.kind === "gate") return `À construire dans le Galaxy Spinner de ta base`;
  if (objective.kind === "collect" && objective.type === "*ore") return "N'importe quel minerai, sur toutes les cartes";
  if (objective.kind === "pvp" && !objective.map) return "Joueurs ou JPC, sur toutes les cartes";
  if (objective.map) {
    const maps = [].concat(objective.map);
    return `${maps.length > 1 ? "Cartes" : "Carte"} ${maps.join(", ")} uniquement`;
  }
  if (objective.kind === "collect") {
    const maps = collectables?.[objective.type]?.maps;
    if (maps === "*") return objective.type === "Cargo_Box" ? "Butin des NPC, toutes les cartes" : "Toutes les cartes normales";
    const list = Array.isArray(maps) ? maps : maps ? [maps] : [];
    return list.length ? `Cartes ${list.join(", ")}` : "Butin spécial des NPC associés";
  }
  if (objective.type === "*") return "N'importe quel NPC, sur toutes les cartes";
  const maps = npcLocations?.[objective.type] || [];
  return maps.length ? `Cartes ${maps.join(", ")}` : "Apparaît par invocation";
}

// Sprites thématiques (w/h = taille réelle) : visites → portail standard
// (portail pirate sur les maps 5-x), gates → portail de la gate.
const GATE_PORTAL_SPRITES = {
  alpha: { src: "ASSETS/ALPHA_PORTAL/ACTIVE.png", w: 500, h: 500 },
  beta: { src: "ASSETS/BETA_PORTAL/ACTIVE.png", w: 437, h: 456 },
  gamma: { src: "ASSETS/GAMMA_PORTAL/ACTIVE.png", w: 360, h: 421 },
  delta: { src: "ASSETS/DELTA_PORTAL/ACTIVE.png", w: 400, h: 560 },
  epsilon: { src: "ASSETS/EPSILON_PORTAL/ACTIVE.png", w: 406, h: 474 },
  zeta: { src: "ASSETS/ZETA_PORTAL/ACTIVE.png", w: 498, h: 490 },
  kappa: { src: "ASSETS/KAPPA_PORTAL/ACTIVE.png", w: 407, h: 427 },
  lambda: { src: "ASSETS/LAMBDA_PORTAL/ACTIVE.png", w: 402, h: 401 },
  omicron: { src: "ASSETS/RESSOURCES_PORTAL/PORTAIL_RESSOURCES_ACTIVE.png", w: 560, h: 560 },
  kronos: { src: "ASSETS/KRONOS_PORTAL/ACTIVE.png", w: 410, h: 353 },
};
const VISIT_PORTAL_SPRITE = { src: "ASSETS/STANDARD_PORTAL/ACTIVE.png", w: 320, h: 320 };
// N'importe quel minerai (quêtes journalières / hebdomadaires).
const ORE_OBJECTIVE_SPRITE = { src: "ASSETS/ORES/PROMETIUM.png", w: 66, h: 56 };
const PIRATE_PORTAL_SPRITE = { src: "ASSETS/PIRATES_PORTAL/ACTIVE.png", w: 362, h: 387 };

export function questObjectiveSprite(objective, collectables, npcTypes) {
  if (objective?.kind === "collect") return objective.type === "*ore" ? ORE_OBJECTIVE_SPRITE : collectables?.[objective.type]?.sprite;
  if (objective?.kind === "gate") {
    return GATE_PORTAL_SPRITES[String(objective.type || "").toLowerCase()] || VISIT_PORTAL_SPRITE;
  }
  if (objective?.kind === "visit") {
    return /^5-/i.test(String(objective.type || "")) ? PIRATE_PORTAL_SPRITE : VISIT_PORTAL_SPRITE;
  }
  return npcTypes?.[objective?.type]?.sprite;
}

export function getQuestTargetSprite(quest, collectables, npcTypes) {
  return questObjectiveSprite(getQuestObjectives(quest)[0], collectables, npcTypes);
}

export function getQuestTargetImage(quest, collectables, npcTypes) {
  const source = getQuestTargetSprite(quest, collectables, npcTypes);
  if (source?.src) return source.src;
  if (!source?.path) return "ASSETS/QUEST_BUTTON/1.png";
  return `${source.path}${Number(source.firstNumber ?? 1)}${source.ext || ".png"}`;
}

export function questObjectiveImage(objective, collectables, npcTypes) {
  const source = questObjectiveSprite(objective, collectables, npcTypes);
  if (source?.src) return source.src;
  if (!source?.path) return "ASSETS/QUEST_BUTTON/1.png";
  return `${source.path}${Number(source.firstNumber ?? 1)}${source.ext || ".png"}`;
}

// Contrat fabriqué fait (en partie) au bot : nombre de NPC concernés et
// récompense recalculée (chaque NPC au bot retire sa part).
function forgeBotNotice(quest, cls) {
  const bot = Math.max(0, Math.floor(Number(quest?.botKills) || 0));
  if (!quest?.forged || !bot) return "";
  const total = Math.max(0, Math.floor(Number(getQuestObjectives(quest)[0]?.amount) || 0));
  return `<div class="${cls}" role="note"><b>Contrat affecté par le bot</b>`
    + `<span>${formatInteger(bot)} NPC sur ${formatInteger(total)} tués avec le bot : leur part de la récompense est retirée.</span></div>`;
}

// Fenêtre Missions (journal) : version compacte. Objectifs terminés
// repliés en une ligne, récompense résumée sur une ligne (clic = détail),
// bouton Annuler collé à droite de la ligne Récompense.
const JOURNAL_ICON_TARGET = 26;
const qcChevron = (open) => `<svg class="qcChevron${open ? " isOpen" : ""}" width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1.5L7 5 3 8.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path></svg>`;

export function buildQuestCard(quest, questState, context = {}) {
  const { collectables = {}, npcTypes = {}, showDone = false, showReward = false } = context;
  const objectives = getQuestObjectives(quest);
  const progress = questState.active[quest.id] || {};
  const rows = objectives.map(objective => {
    const current = Number(progress[objective.id] || 0);
    const done = current >= objective.amount;
    const iconSize = normalizedSpriteSize(questObjectiveSprite(objective, collectables, npcTypes), JOURNAL_ICON_TARGET);
    const html = `<div class="qoffObjective${done ? " isDone" : ""}"><span class="qoffCheck"><input type="checkbox" tabindex="-1" aria-hidden="true"${done ? " checked" : ""} disabled></span><span class="qoffObjectiveLabel">${apercuObjectiveLabel(objective)}${challengeChips(objective, "qcConds")}</span><b>${current}/${objective.amount}</b><img src="${questObjectiveImage(objective, collectables, npcTypes)}" width="${iconSize.w}" height="${iconSize.h}" style="width:${iconSize.w}px;height:${iconSize.h}px" alt="" loading="lazy" draggable="false" onerror="this.style.visibility='hidden'"></div>`;
    return { done, html };
  });
  const doneCount = rows.filter(row => row.done).length;
  // Tout est fini : on montre tout (rien à replier).
  const canFold = doneCount > 0 && doneCount < rows.length;
  const foldHtml = canFold
    ? `<button type="button" class="qcToggle qcDoneToggle" data-quest-toggle="done" aria-expanded="${showDone ? "true" : "false"}"><span class="qcDoneMark" aria-hidden="true"></span><span class="qcToggleText">Objectifs terminés (${doneCount})</span>${qcChevron(showDone)}</button>`
    : "";
  const visibleRows = rows.filter(row => !canFold || showDone || !row.done).map(row => row.html).join("");
  const rewards = rewardRows(quest);
  const openReward = showReward || (quest.forged && Number(quest.botKills) > 0);
  const rewardToggle = rewards.length
    ? `<button type="button" class="qcToggle qcRewardToggle" data-quest-toggle="reward" aria-expanded="${openReward ? "true" : "false"}"><span class="qoffSection">Récompense</span>${qcChevron(openReward)}</button>`
    : "";
  const abandonBtn = `<button type="button" class="questAction questCancel qcAbandon" data-quest-action="abandon" data-quest-id="${quest.id}" title="Abandonner la mission">Annuler la mission</button>`;
  const rewardHtml = `<div class="qcRewardRow">${rewardToggle}${abandonBtn}</div>`
    + (rewards.length && openReward ? `<div class="qoffBox">${rewards.map(([label, value]) => `<div class="qoffReward"><span>${label}</span><b>${value}</b></div>`).join("")}</div>` : "");

  return `<article class="questCard questCompact">
    <h2 class="qoffTitle qcQuestName">${quest.title}</h2>
    <div class="qoffBox">${foldHtml}${visibleRows}</div>
    ${forgeBotNotice(quest, "qcBotNotice")}
    ${rewardHtml}
  </article>`;
}

export function buildQuestJournalView(questState, selectedId, context = {}) {
  const activeIds = Object.keys(questState.active);
  const selectedQuestId = activeIds.includes(selectedId) ? selectedId : (activeIds[0] || null);
  const selected = findQuestDefinition(selectedQuestId, questState);
  return {
    selectedQuestId,
    intro: "",
    tabsHtml: activeIds.map((id, index) => {
      const quest = findQuestDefinition(id, questState);
      return quest ? `<button type="button" class="gameWinMinBtn miniZoomBtn questTab${id === selectedQuestId ? " active" : ""}" data-quest-tab="${id}" title="${quest.title}">${index + 1}</button>` : "";
    }).join(""),
    contentHtml: selected
      ? buildQuestCard(selected, questState, context)
      : `<div class="questEmpty">Aucune mission active pour le moment</div>`,
  };
}

// Terminal de quêtes : tableau des missions (onglets par statut), la
// mission sélectionnée se déplie dans sa ligne.
const QUEST_TERMINAL_TABS = [
  ["open", "Disponibles", "Dispo."],
  ["active", "En cours", "En cours"],
  ["locked", "Verrouillées", "Verrou."],
  ["done", "Terminées", "Finies"],
  // Quêtes journalières / hebdomadaires (SRC/DATA/PERIODIC_QUESTS.js) :
  // seulement dans leur onglet (et « En cours » une fois acceptées).
  ["daily", "Journalières", "Jour"],
  ["weekly", "Hebdomadaires", "Semaine"],
  ["forge", "Fabricateur", "Fabric."],
];
const QUEST_STATUS_LABELS = { open: "Disponible", active: "En cours", locked: "Verrouillée", done: "Terminée" };

// Onglet du terminal où se trouve une mission (done / active / locked / open).
export function getQuestTerminalStatus(questState, questId) {
  if (questState.completed.includes(questId)) return "done";
  if (String(questId).startsWith("forge_") && isForgeQuestDone(questState, questId)) return "done";
  if (questState.active[questId] != null) return "active";
  const quest = findQuestDefinition(questId, questState);
  return quest && getQuestPrerequisiteIds(quest).some((id) => !questState.completed.includes(id)) ? "locked" : "open";
}

// Avancement moyen des objectifs (0 → 1), chaque objectif plafonné à 100 %.
function questProgressRatio(quest, progress = {}) {
  const objectives = getQuestObjectives(quest);
  if (!objectives.length) return 0;
  const sum = objectives.reduce((total, objective) =>
    total + Math.min(1, Number(progress[objective.id] || 0) / Math.max(1, Number(objective.amount) || 1)), 0);
  return sum / objectives.length;
}

// Onglet Fabricateur : formulaire à gauche, aperçu du contrat à droite.
// Contrat en cours : sa ligne du tableau + le délai avant le suivant.
const SVG_DICE = svgIcon(`<rect x="2.5" y="2.5" width="11" height="11" rx="2.2"/><circle cx="5.6" cy="5.6" r=".9" fill="currentColor"/><circle cx="10.4" cy="10.4" r=".9" fill="currentColor"/><circle cx="8" cy="8" r=".9" fill="currentColor"/>`, 14);
function forgeDelay(ms) {
  const minutes = Math.max(1, Math.ceil(ms / 60000));
  return { h: Math.floor(minutes / 60), m: minutes % 60 };
}
function forgeMult(value) {
  return `×${(Math.round(value * 100) / 100).toFixed(2).replace(".", ",")}`;
}
function forgePct(value) {
  return `+${Math.round(value * 100)} %`;
}
const FORGE_AMOUNT_PRESETS = [50, 100, 250, 500, 1000];
// Même DA que la fenêtre Aide (wikiCard / wikiCardTitle / wikiTable / wikiNote).
function buildForgePanel({ questState, draft, npcLocations, npcTypes, collectables, hasAccess, playerCredits, now, forged, row, forgeIssues = [] }) {
  const forge = questState.forge || {};
  const cooldown = Math.max(0, Number(forge.cooldownUntil || 0) - now);
  const delay = forgeDelay(cooldown);
  const delayText = `Prochain contrat possible dans ${delay.h} h ${String(delay.m).padStart(2, "0")} min`;

  if (forged) {
    return `<div class="qtTable qfActive">`
      + `<div class="qtHeadRow" aria-hidden="true"><span></span><span>Contrat en cours</span><span>Objectifs</span><span>Crédits</span><span>Expérience</span><span></span></div>`
      + `<div class="qtRows" id="questTerminalRows" role="list">${row(forged)}</div>`
      + `</div>`
      + `<p class="qfInfo"><span>Un seul contrat fabriqué à la fois.</span> ${cooldown > 0 ? `<span>${delayText}</span>` : ""}</p>`;
  }

  const types = Object.keys(npcLocations || {})
    .filter((type) => type.startsWith("npc_") && forgePreview({ type, amount: 1 }))
    .map((type) => [type, forgePreview({ type, amount: 1 }).reward.credits])
    .sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]))
    .map(([type]) => type);
  const spec = { ...(draft || {}), title: "" };
  if (!types.includes(spec.type)) spec.type = types.includes("npc_Streuner") ? "npc_Streuner" : (types[0] || spec.type || "npc_Streuner");
  const maps = (npcLocations?.[spec.type] || []).map(String).filter((map) => map && !/^gate\s/i.test(map));
  if (spec.map && !maps.some((map) => map.toLowerCase() === String(spec.map).toLowerCase())) spec.map = "";
  const preview = forgePreview(spec);
  if (!preview) return `<div class="qtEmpty">Fabricateur indisponible.</div>`;
  const amount = preview.spec.amount;

  const block = getForgeBlock(questState, now);
  const broke = playerCredits < preview.cost;
  const reason = !hasAccess ? "Rapproche-toi du bâtiment de quêtes pour créer un contrat."
    : block === "cooldown" ? delayText
    : block === "full" ? `Carnet plein : termine ou abandonne une mission (${MAX_ACTIVE_QUESTS} maximum).`
    : forgeIssues.length ? forgeIssues[0]
    : broke ? "Pas assez de crédits."
    : "";
  const canCreate = !reason;
  const perKill = Math.floor(preview.reward.credits / Math.max(1, amount));
  const typeOptions = types.length ? types : [spec.type];

  // Avertissement bot (voir forgeBotReward), au-dessus du formulaire.
  const botWarning = `<div class="qfBotWarning" role="alert">`
    + `<svg class="qfBotWarningIcon" viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M12 2.6 22.6 21H1.4Z" fill="#ff3b3b" stroke="#ffd2d2" stroke-width="1.2" stroke-linejoin="round"></path><rect x="11" y="8.6" width="2" height="6.6" rx="1" fill="#fff"></rect><circle cx="12" cy="17.8" r="1.2" fill="#fff"></circle></svg>`
    + `<div class="qfBotWarningText"><b>Attention : bot et contrats fabriqués</b><span>Un NPC du contrat est compté « fait au bot » si le bot a été allumé ne serait-ce qu'une fois pendant le combat contre lui. Chaque NPC fait au bot retire sa part de la récompense.</span><span>Contrat fait entièrement au bot : aucune récompense, et les frais de création ne sont pas remboursés.</span></div></div>`;
  const objectiveCard = `<section class="wikiCard qfCard"><div class="wikiCardTitle">Objectif</div>`
    + `<div class="qfFields">`
    + `<label class="wikiField qfField"><span>Cible</span><select data-forge-field="type" aria-label="Cible">${typeOptions.map((type) => `<option value="${escapeAttr(type)}"${type === spec.type ? " selected" : ""}>${forgeTargetName(type)}</option>`).join("")}</select></label>`
    + `<label class="wikiField qfField"><span>Carte</span><select data-forge-field="map" aria-label="Carte"><option value="">Toutes les cartes</option>${maps.map((map) => `<option value="${escapeAttr(map)}"${String(spec.map).toLowerCase() === map.toLowerCase() ? " selected" : ""}>${map}</option>`).join("")}</select></label>`
    + `<div class="wikiField qfField qfWide"><span>Quantité</span><div class="qfAmount">`
    + `<span class="qfStepper"><button type="button" data-forge-step="-10" aria-label="Moins 10">−</button><input type="text" inputmode="numeric" maxlength="4" value="${amount}" data-forge-field="amount" aria-label="Quantité"><button type="button" data-forge-step="10" aria-label="Plus 10">+</button></span>`
    + `<span class="qfPresets">${FORGE_AMOUNT_PRESETS.map((n) => `<button type="button" class="qfPreset${n === amount ? " active" : ""}" data-forge-amount="${n}">${formatInteger(n)}</button>`).join("")}</span>`
    + `</div></div></div>`
    + `</section>`;

  const condRows = FORGE_CONDITIONS.map((cond) => {
    const on = preview.spec.conds.includes(cond.id);
    return `<tr class="qfCondRow${on ? " active" : ""}" data-forge-cond="${cond.id}" role="checkbox" aria-checked="${on}" tabindex="0">`
      + `<td class="qfCheckCell"><span class="qfCheck" aria-hidden="true"></span></td>`
      + `<td><b>${cond.label}</b></td>`
      + `<td class="qfRule">${cond.rule}</td>`
      + `<td class="qfBonus">${forgePct(cond.bonus)}</td></tr>`;
  }).join("");
  const condCard = `<section class="wikiCard qfCard">`
    + `<div class="qfCardHead"><div class="wikiCardTitle">Contraintes de défi</div><span class="qfTotal">Bonus total <b>${forgePct(preview.bonus)}</b></span></div>`
    + `<div class="wikiTableWrap"><table class="wikiTable qfTable"><thead><tr><th></th><th>Contrainte</th><th>Le NPC ne compte pas si…</th><th>Bonus</th></tr></thead><tbody>${condRows}</tbody></table></div>`
    + `<p class="wikiNote">Facultatif. Les bonus s'additionnent, sans plafond. Le contrat n'est jamais annulé : un NPC tué sans respecter une contrainte ne compte simplement pas.</p>`
    + `</section>`;

  const quest = { id: "forge_preview", title: preview.title, objectives: [preview.objective], reward: preview.reward };
  const objective = preview.objective;
  const rows = rewardRows(quest);
  const tr = (label, value, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}><td>${label}</td><td>${value}</td></tr>`;
  const summary = `<aside class="wikiCard qfSummary">`
    + `<div class="wikiCardTitle">Aperçu du contrat</div>`
    + `<h3 class="qfTitle">${preview.title}</h3>`
    + `<div class="qfObjective"><span class="qtObjIcon">${spriteImg(questObjectiveSprite(objective, collectables, npcTypes), questObjectiveImage(objective, collectables, npcTypes), OBJECTIVE_ICON_TARGET)}</span>`
    + `<span class="qfObjBody"><b>${apercuObjectiveLabel(objective)}</b><small>${objectiveWhere(objective, npcLocations, collectables)}</small></span></div>`
    + `<table class="wikiTable qfSumTable"><thead><tr><th colspan="2">Récompenses</th></tr></thead><tbody>`
    + rows.map(([label, value]) => tr(label, value, label === "Crédits" ? "qfGoldRow" : "")).join("")
    + `</tbody></table>`
    + `<table class="wikiTable qfSumTable"><thead><tr><th colspan="2">Calcul</th></tr></thead><tbody>`
    + tr("Récompense de base", formatInteger(preview.base.credits))
    + tr("Bonus contraintes", `${forgePct(preview.bonus)} (${forgeMult(preview.mult)})`, "qfGoldRow")
    + tr("Soit par NPC", `≈ ${formatInteger(perKill)}`)
    + tr("Frais de dossier", formatInteger(preview.fee))
    + `</tbody></table>`
    + `<p class="wikiNote">Frais : 20 % des crédits gagnés (minimum 5 000), payés à la création et non remboursés.</p>`
    + `<div class="qfSumFoot">${reason ? `<p class="qfReason">${reason}</p>` : `<p class="wikiNote">Un seul contrat à la fois, puis 24 h d'attente avant le suivant (même en cas d'abandon ou d'échec).</p>`}`
    + `<button type="button" class="qtAction qfCreate" data-forge-create="1"${canCreate ? "" : " disabled"}>Créer le contrat</button></div>`
    + `</aside>`;

  return `<div class="qfPanel"><div class="qfMain">${botWarning}${objectiveCard}${condCard}</div>${summary}</div>`;
}

// ------------------------------------------------------------
// Terminal : recherche avancée, filtre par carte, tri.
// ------------------------------------------------------------
// Sans accents ni casse : "eliminer" trouve "Éliminer".
const foldText = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const stripTags = (value) => String(value ?? "").replace(/<[^>]*>/g, " ");

// Cartes où une mission se joue (objectifs avec une carte connue).
// Les objectifs « toutes les cartes » ne sont rattachés à aucune carte.
function questMaps(quest, npcLocations, collectables) {
  const maps = new Set();
  for (const objective of getQuestObjectives(quest)) {
    if (objective.kind === "gate") continue;
    if (objective.kind === "visit") { if (objective.type) maps.add(String(objective.type)); continue; }
    if (objective.map) { for (const map of [].concat(objective.map)) if (map) maps.add(String(map)); continue; }
    if (objective.kind === "collect") {
      const list = collectables?.[objective.type]?.maps;
      if (Array.isArray(list)) for (const map of list) maps.add(String(map));
      else if (list && list !== "*") maps.add(String(list));
      continue;
    }
    if (objective.type === "*") continue;
    for (const map of npcLocations?.[objective.type] || []) maps.add(String(map));
  }
  return maps;
}

// Ordre naturel : 1-1, 1-2… 5-3, puis les Gates par nom.
function compareMaps(a, b) {
  const ga = /^gate\s/i.test(a), gb = /^gate\s/i.test(b);
  if (ga !== gb) return ga ? 1 : -1;
  return String(a).localeCompare(String(b), "fr", { numeric: true });
}

// Texte où chercher : titre, description, objectifs, cibles, cartes,
// récompenses, en français et dans la langue affichée.
function questSearchText(quest, { npcTypes, npcLocations, collectables, translate }) {
  const parts = [quest.title, stripTags(quest.description)];
  for (const objective of getQuestObjectives(quest)) {
    parts.push(objectiveLabel(objective), apercuObjectiveLabel(objective), formatQuestEntityName(objective.type));
    if (npcTypes?.[objective.type]?.name) parts.push(npcTypes[objective.type].name);
    parts.push(objectiveWhere(objective, npcLocations, collectables), ...questChallengeTokens(objective));
  }
  for (const [label] of rewardRows(quest)) parts.push(label);
  const text = parts.filter(Boolean).map(String);
  if (typeof translate === "function") {
    for (const part of [...text]) {
      try { const tr = translate(part); if (tr && tr !== part) text.push(String(tr)); } catch {}
    }
  }
  return foldText(text.join(" | "));
}

const QUEST_SORTS = [
  ["level", "Niveau"],
  ["credits", "Crédits"],
  ["exp", "Expérience"],
  ["name", "Nom (A → Z)"],
];

export function buildQuestTerminalView({ questState, selectedId, hasAccess, collectables, npcTypes, npcLocations = {}, searchQuery = "", filter = "open", mapFilter = "", sort = "level", translate = null, playerSector = null, expanded = true, forgeDraft = null, forgeIssues = [], playerCredits = 0, now = Date.now() }) {
  const tab = QUEST_TERMINAL_TABS.some(([id]) => id === filter) ? filter : "open";
  // Recherche : chaque mot doit apparaître quelque part dans la mission
  // (titre, description, objectifs, NPC, cartes, récompenses).
  const tokens = foldText(searchQuery).split(/\s+/).filter(Boolean);
  const query = tokens.join(" ");
  const searchCtx = { npcTypes, npcLocations, collectables, translate };
  const searchCache = new Map();
  const searchText = (quest) => {
    if (!searchCache.has(quest.id)) searchCache.set(quest.id, questSearchText(quest, searchCtx));
    return searchCache.get(quest.id);
  };
  const mapCache = new Map();
  const mapsOf = (quest) => {
    if (!mapCache.has(quest.id)) mapCache.set(quest.id, questMaps(quest, npcLocations, collectables));
    return mapCache.get(quest.id);
  };
  const map = String(mapFilter || "");
  const matchesText = (quest) => !tokens.length || tokens.every((token) => searchText(quest).includes(token));
  const matchesMap = (quest) => !map || mapsOf(quest).has(map);
  const matches = (quest) => matchesText(quest) && matchesMap(quest);
  const sortKey = QUEST_SORTS.some(([id]) => id === sort) ? sort : "level";
  const statusOf = (quest) => getQuestTerminalStatus(questState, quest.id);
  const isExterm = (quest) => String(quest?.id || "").startsWith("exterm1000_");
  const isFinal = (quest) => Array.isArray(quest?.requiresAll) && quest.requiresAll.length > 1;

  // Tri : par niveau puis titre (progression naturelle). Le niveau tient
  // compte des maps de spawn (un Uber 4-5 vaut niv. 12).
  const levelContext = { npcLocations, collectables };
  const forged = getForgeQuest(questState);
  const periodic = periodicMissions(now);
  const ordered = [...getOrderedQuestDefinitions(), ...(forged ? [forged] : []), ...getForgeHistoryQuests(questState), ...periodic];
  const levels = new Map(ordered.map((quest) => [quest.id, getQuestRequiredLevel(quest, playerSector, levelContext)]));
  const sorted = [...ordered].sort((a, b) => levels.get(a.id) - levels.get(b.id) || String(a.title || "").localeCompare(String(b.title || ""), "fr"));
  // Onglets d'une mission : son statut ; journalières / hebdomadaires dans
  // leur onglet seulement, plus « En cours » une fois acceptées.
  const inTabOf = (quest, id) => quest.periodic
    ? id === quest.periodic || (id === "active" && statusOf(quest) === "active")
    : statusOf(quest) === id;
  const counts = { open: 0, active: 0, locked: 0, done: 0, daily: 0, weekly: 0, forge: 0 };
  for (const quest of sorted) {
    if (quest.periodic) {
      // Compteur des onglets périodiques : quêtes pas encore terminées.
      if (statusOf(quest) !== "done") counts[quest.periodic] += 1;
      if (statusOf(quest) === "active") counts.active += 1;
    } else counts[statusOf(quest)] += 1;
  }
  const credOf = (quest) => Math.max(0, Number(quest.reward?.credits) || 0);
  const expOf = (quest) => Math.max(0, Number(getQuestExperienceReward(quest)) || 0);
  const byTitle = (a, b) => String(a.title || "").localeCompare(String(b.title || ""), "fr");
  const comparators = {
    credits: (a, b) => credOf(b) - credOf(a) || byTitle(a, b),
    exp: (a, b) => expOf(b) - expOf(a) || byTitle(a, b),
    name: byTitle,
  };
  const inTab = sorted.filter((quest) => inTabOf(quest, tab));
  let visible = inTab.filter(matches);
  if (comparators[sortKey]) visible = [...visible].sort(comparators[sortKey]);
  // Liste des cartes : toutes celles des missions de l'onglet, avec le nombre
  // de missions qui correspondent à la recherche en cours.
  const mapCounts = new Map();
  for (const quest of inTab) {
    const textOk = matchesText(quest);
    for (const m of mapsOf(quest)) mapCounts.set(m, (mapCounts.get(m) || 0) + (textOk ? 1 : 0));
  }
  if (map && !mapCounts.has(map)) mapCounts.set(map, 0);
  const mapOptions = [...mapCounts.keys()].sort(compareMaps);
  const filtered = !!(tokens.length || map || sortKey !== "level");

  const selectedQuestId = sorted.some((quest) => quest.id === selectedId)
    ? selectedId
    : (visible[0]?.id || null);

  // Style tableau : une ligne par mission (mission, objectifs, crédits,
  // XP) ; la mission sélectionnée se déplie sur place (fiche complète).
  const flat = sortKey === "level"
    ? [...visible.filter((item) => !isExterm(item)), ...visible.filter(isExterm)]
    : visible;
  const activeCount = Object.keys(questState.active).length;
  const full = activeCount >= MAX_ACTIVE_QUESTS;
  const rewardValue = (quest, label) => rewardRows(quest).find(([name]) => name === label)?.[1] || "—";

  const detailOf = (quest) => {
    const status = statusOf(quest);
    const accepted = status === "active";
    const completed = status === "done";
    const progress = questState.active[quest.id] || {};
    const prerequisiteIds = getQuestPrerequisiteIds(quest).filter((id) => id !== quest.id);
    const missing = prerequisiteIds.filter((id) => !questState.completed.includes(id));
    const available = hasAccess && canAcceptQuest(questState, quest);
    const showProgress = accepted || completed;

    const objectivesHtml = getQuestObjectives(quest).map((objective) => {
      const amount = Math.max(1, Number(objective.amount) || 1);
      const current = completed ? amount : Math.min(amount, Number(progress[objective.id] || 0));
      return `<div class="qtObjective${current >= amount && showProgress ? " isDone" : ""}">`
        + `<span class="qtObjIcon">${spriteImg(questObjectiveSprite(objective, collectables, npcTypes), questObjectiveImage(objective, collectables, npcTypes), OBJECTIVE_ICON_TARGET)}</span>`
        + `<span class="qtObjBody"><span class="qtObjTop"><span>${apercuObjectiveLabel(objective)}</span>${showProgress ? `<b>${formatInteger(current)} / ${formatInteger(amount)}</b>` : ""}</span>`
        + (showProgress ? `<span class="qtBar"><i style="width:${Math.round(current / amount * 100)}%"></i></span>` : "")
        + `<small>${objectiveWhere(objective, npcLocations, collectables)}</small>${challengeChips(objective, "qtConds")}</span></div>`;
    }).join("");

    const extraRewards = rewardRows(quest).filter(([label]) => label !== "Crédits" && label !== "Expérience");
    const rewardsHtml = extraRewards.map(([label, value]) => `<div class="qtReward"><span>${label}</span><b>${value}</b></div>`).join("");

    let prerequisitesHtml = "";
    if (isFinal(quest)) {
      const done = prerequisiteIds.length - missing.length;
      prerequisitesHtml = `<div class="qtSide"><h3>Progression requise</h3><div class="qtObjTop"><span>Missions terminées</span><b>${formatInteger(done)} / ${formatInteger(prerequisiteIds.length)}</b></div><span class="qtBar"><i style="width:${Math.round(done / Math.max(1, prerequisiteIds.length) * 100)}%"></i></span></div>`;
    } else if (prerequisiteIds.length) {
      const links = prerequisiteIds.map((id) => {
        const parent = QUEST_DEFINITIONS.find((item) => item.id === id);
        const done = questState.completed.includes(id);
        return `<button type="button" class="qtPrereq${done ? " isDone" : ""}" data-quest-prereq="${escapeAttr(id)}">${done ? SVG_CHECK : SVG_LOCK}<span>${parent?.title || id}</span></button>`;
      }).join("");
      prerequisitesHtml = `<div class="qtSide"><h3>${prerequisiteIds.length > 1 ? "Missions requises" : "Mission requise"}</h3><div class="qtPrereqs">${links}</div></div>`;
    }

    const note = completed ? "Récompense déjà récupérée."
      : accepted ? "Suis ta progression dans le journal de missions."
      : !hasAccess ? "Rapproche-toi du bâtiment de quêtes pour l'accepter."
      : missing.length ? (isFinal(quest) ? `Termine les ${prerequisiteIds.length} missions précédentes pour la débloquer.` : "Termine d'abord la mission requise.")
      : full ? `Carnet plein : termine ou abandonne une mission (${MAX_ACTIVE_QUESTS} maximum).`
      : "";
    const button = completed
      ? `<button type="button" class="qtAction isDone" disabled>Mission terminée</button>`
      : accepted
        ? `<button type="button" class="qtAction isClose" data-quest-terminal-close="1">Fermer</button>`
        : `<button type="button" class="qtAction" data-quest-terminal-accept="${escapeAttr(quest.id)}"${available ? "" : " disabled"}>Accepter la mission</button>`;

    return `<div class="qtExpand">`
      + `<div class="qtExpandMain">${quest.description ? `<p class="qtDesc">${quest.description}</p>` : ""}<div class="qtObjectives">${objectivesHtml}</div>${forgeBotNotice(quest, "qcBotNotice qtBotNotice")}</div>`
      + `<div class="qtExpandSide">`
      + (rewardsHtml ? `<div class="qtSide"><h3>Autres récompenses</h3><div class="qtRewards">${rewardsHtml}</div></div>` : "")
      + prerequisitesHtml
      + `<div class="qtSideFoot">${note ? `<p class="qtNote">${note}</p>` : ""}${button}</div>`
      + `</div></div>`;
  };

  const row = (quest) => {
    const status = statusOf(quest);
    const objectives = getQuestObjectives(quest);
    const objText = status === "active"
      ? `En cours · ${Math.floor(questProgressRatio(quest, questState.active[quest.id]) * 100)} %`
      : objectives.length === 1
        ? `<span>${apercuObjectiveLabel(objectives[0])}</span>`
        : `${objectives.length} objectifs`;
    const mark = status === "done" ? SVG_CHECK : status === "locked" ? SVG_LOCK : "";
    const open = expanded && quest.id === selectedQuestId;
    const cls = `qtRow is-${status}${open ? " isOpen" : ""}${isFinal(quest) ? " isFinal" : ""}`;
    return `<div class="${cls}" role="listitem">`
      + `<button type="button" class="qtRowHead" data-quest-offer="${escapeAttr(quest.id)}" aria-expanded="${open}" title="${escapeAttr(quest.title)}">`
      + `<span class="qtThumb">${spriteImg(getQuestTargetSprite(quest, collectables, npcTypes), getQuestTargetImage(quest, collectables, npcTypes), LIST_THUMB_TARGET)}</span>`
      + `<span class="qtRowTitle">${quest.title}</span>`
      + `<span class="qtRowObj">${objText}</span>`
      + `<b class="qtRowCredits">${rewardValue(quest, "Crédits")}</b>`
      + `<span class="qtRowXp">${rewardValue(quest, "Expérience")}</span>`
      + `<i class="qtRowMark" aria-hidden="true">${mark}</i></button>`
      + (open ? detailOf(quest) : "")
      + `</div>`;
  };

  const emptyText = query || map ? "Aucune mission ne correspond à ta recherche."
    : { open: "Aucune mission disponible.", active: "Aucune mission en cours.", locked: "Aucune mission verrouillée.", done: "Aucune mission terminée.", daily: "Aucune mission disponible.", weekly: "Aucune mission disponible." }[tab];
  const periodicNote = tab === "daily" ? "Nouvelles quêtes à minuit (heure de Paris)."
    : tab === "weekly" ? "Nouvelles quêtes chaque lundi." : "";
  const rowsHtml = (flat.length ? flat.map(row).join("") : `<div class="qtEmpty">${emptyText}</div>`)
    + (periodicNote ? `<div class="qtPeriodicNote">${periodicNote}</div>` : "");
  const isForge = tab === "forge";
  const tableHtml = isForge
    ? buildForgePanel({ questState, forgeIssues, draft: forgeDraft, npcLocations, npcTypes, collectables, hasAccess, playerCredits, now, forged, row, expanded, selectedQuestId })
    : `<div class="qtTable">`
      + `<div class="qtHeadRow" aria-hidden="true"><span></span><span>Mission</span><span>Objectifs</span><span>Crédits</span><span>Expérience</span><span></span></div>`
      + `<div class="qtRows" id="questTerminalRows" role="list">${rowsHtml}</div>`
      + `</div>`;

  const listHtml = `<div class="qtToolbar">`
    + `<div class="qtTabs" role="tablist" aria-label="Statut des missions">${QUEST_TERMINAL_TABS.map(([id, label]) =>
      `<button type="button" class="qtTab is-${id}${id === tab ? " isActive" : ""}" data-quest-filter="${id}" role="tab" aria-selected="${id === tab}"><span>${label}</span>${id === "forge" ? "" : ` · <b>${counts[id]}</b>`}</button>`).join("")}</div>`
    + `<span class="qtSearch qfSpacer"></span>`
    + `<span class="qtSlots"><span>Actives</span> <b>${activeCount} / ${MAX_ACTIVE_QUESTS}</b></span>`
    + `</div>`
    + (isForge ? "" : `<div class="qtFilters">`
      + `<label class="qtSearch">${SVG_SEARCH}<input type="search" placeholder="Rechercher : nom, NPC, carte, récompense…" value="${escapeAttr(searchQuery)}" data-quest-search aria-label="Rechercher une mission"></label>`
      + `<label class="wikiField qtFilterField"><span>Carte</span><select data-quest-map aria-label="Filtrer par carte">`
      + `<option value="">Toutes les cartes</option>`
      + mapOptions.map((m) => `<option value="${escapeAttr(m)}"${m === map ? " selected" : ""}>${m} (${mapCounts.get(m) || 0})</option>`).join("")
      + `</select></label>`
      + `<label class="wikiField qtFilterField"><span>Trier par</span><select data-quest-sort aria-label="Trier les missions">`
      + QUEST_SORTS.map(([id, label]) => `<option value="${id}"${id === sortKey ? " selected" : ""}>${label}</option>`).join("")
      + `</select></label>`
      + `<span class="qtResultCount" title="Missions affichées / missions de l'onglet"><b>${formatInteger(flat.length)}</b> / ${formatInteger(inTab.length)}</span>`
      + (filtered ? `<button type="button" class="qtResetFilters" data-quest-reset title="Réinitialiser les filtres" aria-label="Réinitialiser les filtres">✕</button>` : "")
      + `</div>`)
    + tableHtml;
  return { selectedQuestId, listHtml, detailHtml: "" };
}
