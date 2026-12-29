"use strict";

// Wiki / Aide : même DA que la fenêtre BOT (onglets à gauche, cartes).
// Les tableaux de référence sont générés depuis les données du jeu
// (boutique, NPC, gates, minerais...) : ils suivent tout seuls les
// changements d'équilibrage. Seuls les guides sont rédigés à la main.
//
// WIKI_SYNC — dernier passage complet sur le wiki : version 0.853 (27/12/2026).
// Couvre les patch notes jusqu'à la Version 783 : Low restructurée et
// instanciée par groupe, QZ de groupe (Gygerim), reprise des raids et des
// groupes après redémarrage, condition bot « Allié du groupe sous »,
// presets 2 configs, cosmétiques de drones par vaisseau, luminosité du fond ;
// 776-783 : QZ rééquilibrée (garde 50, vagues, Gygerim Special 1 sans miss),
// drops Low/QZ = cargo seul, bot QZ en arc, protection ISH aux mises à jour,
// flammes derrière la coque + fumées officielles, premier plan local ;
// 784-785 : aucune box en Low/QZ, boîte de fin de QZ, gains du Gygerim,
// roquettes au gabarit PLT-2021, amélioration huile + traceurs.
// 786-799 : Hiver Éternel (Snowborns, Frostfather, box, passe et sa
// boutique), réacteurs officiels du main.swf, approche des portails et
// attente Low/QZ du bot au hasard.
// 800-811 : GG Hades (raid de groupe, Emperor Lordakium et ses faux,
// tirs des Emperor), bot en Galaxy Gates (mode réparation, Hades, aucune
// récompense d'objet au bot), refonte des récompenses de fin de GG
// (wiki DarkOrbit, minerais en fourchettes, disques de log, clés vertes).
// 812-838 : bases X-1/X-8 (modules officiels, boutons, réparation),
// lettres grecques des portails GG sur la minimap, spectacle de feux
// d'artifice (portail au centre des X-2), zone de non-agression immédiate
// après un saut, Nemesis exclusif (assemblage, modules ×1,75) et
// Module 2.0.
// 839-853 (passage du 27/12/2026) : Carte Stellaire refaite (aperçu,
// trajet, 30 s entre deux sauts, touche M, Échap, NPC et niveau dans le
// panneau, membres du groupe), couleurs / icônes de la minimap et des bases,
// niveaux Blacklight (17 / 24, X-BL 24), ping de groupe posé au clic et ping
// « danger », recharge affichée dans les slots, repères hors de portée,
// recharge partagée des mines (20 s), collecte des box en 0,35 s,
// Frostfather limité à 900. Le reste (Nemesis, animations, tirs, rotation)
// est visuel et n'a pas sa place dans le wiki.
// 854-856 (27/12/2026) : vitesse maximum 750 (aptitudes et techs de
// vitesse au-dessus, vaisseau police exclu). Le reste (vitesse et
// trajectoire des tirs, SAB / CBO à 8 rayons, tirs des JPC, couleur des
// faux tirs au changement de munition) est visuel.
// 857 (27/12/2026) : cause de la mort sur l'écran de réparation. Le reste
// (écran figé, fondu du son, salve réseau en un message, filtre de
// distance des tirs, correction du retour au lieu de la mort) est
// technique ou visuel.
// 858-863 (29/12/2026) : 4-0 (famille Nekr, portail aléatoire au centre,
// entrée n'importe où, 15 opérations, bot), case de retrait des Hangars,
// outils de l'équipement (Remplir au mieux, Copier en config / sur un
// vaisseau, Tout retirer avec confirmation), guide du pilote en 9 étapes,
// signalement (Amis, chat, fenêtre Cible), récompense quotidienne (calendrier
// lundi → dimanche tiré au sort chaque semaine), 250 M de crédits au départ.
// Le reste (chargement compressé, sauvegardes, envoi réseau des tirs, sons à
// la mort, style des boutons, notifications de l'équipement) est technique
// ou visuel.
// 864 (29/12/2026) : quêtes journalières et hebdomadaires (onglets du
// terminal de quêtes), guide avancé, récompense quotidienne affichée à chaque
// lancement avec « Ne plus afficher aujourd'hui », menu des pseudos du chat
// et mentions. Aggro normale en 4-0 (rien à écrire : le wiki ne parlait pas
// d'aggro doublée pour la 4-0).
// Prochaine grosse mise à jour : repartir des changements APRÈS 0.864
// (git log / diff depuis le commit qui contient ce marqueur), puis
// remonter ce numéro. Les textes ajoutés sont aussi à traduire (SRC/I18N).
export const WIKI_SYNC_VERSION = "0.864";

import { CATALOG } from "../SRC/CORE/CATALOG.js";
import { SHIP_PACKS, MODULE_V2_SHIPS, getHullModuleMult, getShipDesignBaseId, getShipDesignIds, isRemovedShipPack } from "../SHIP/SHIP_PACKS.js";
import { SHIP_THUMB_IDS, SHIP_THUMB_DIR } from "../SHIP/SHIP_THUMBS.js";
import { NPC_TYPES } from "../NPC/NPC_TYPES.js";
import { resolveNpcReward } from "../NPC/NPC_BALANCE.js";
import { halloweenRoleOf, HALLOWEEN_START, HALLOWEEN_END, XMAS_START, XMAS_END } from "../NPC/NPC_HALLOWEEN.js";
import { HITAC_SNOW_START_AT, HITAC_SNOW_END_AT, HITAC_SNOW_MAPS, HITAC_SNOW_TYPE, HITAC_SNOW_MINION_TYPE } from "../NPC/NPC_HITAC_SNOW.js";
import { SUNDAY_START_MINUTES, SUNDAY_END_MINUTES, SUNDAY_MAPS, SUNDAY_DMG_MULT, SUNDAY_MODULE_CHANCE, SUNDAY_TICKET_CHANCE, SUNDAY_AMMO_CHANCE, SUNDAY_AMMO_QTY } from "../NPC/NPC_SUNDAY.js";
import { WINTER_START, WINTER_END, WINTER_SPAWN_GROUPS } from "../NPC/NPC_WINTER.js";
import { WINTER_CONVOY_DURATION, WINTER_CONVOY_REWARD, WINTER_RANKING_ENDS, WINTER_RANKING_TOP } from "../SRC/CORE/WINTER_CONVOY.js";
import { PARTICLE_CANNON_DEFS, PARTICLE_SLOTS, RAYGUN_PROC_CHANCE, RAYGUN_VARIANCE } from "../SRC/DATA/SHIP_EXTRAS.js";
import { CRAFTING_RECIPES } from "../SRC/DATA/CRAFTING.js";
import { UPGRADE_MAX_LEVEL, UPGRADE_PCT_PER_LEVEL, upgradeCost } from "../SRC/DATA/UPGRADES.js";
import { PET_DESIGNS, PET_DESIGN_PRICE } from "../PET/PET_DESIGNS.js";
import { AMMO } from "../COMBAT/AMMO_TYPES.js";
import { ROCKET_TYPES, rocketEffectLabel } from "../COMBAT/ROCKET_TYPES.js";
import {
  CARGO_CAPACITY, ORE_SELL_PRICES, REFINERY_RECIPES, RESOURCE_TYPES,
  UPGRADE_CHARGE_COST, UPGRADE_ORE_BONUS, UPGRADE_SLOTS, getResourceName,
} from "../SRC/DATA/RESOURCES.js";
import { BOOSTERS, GROUP_BOOSTER_IDS, formatBoosterDuration } from "../SRC/DATA/BOOSTERS.js";
import {
  GALAXY_GATE_DEFINITIONS, GALAXY_SPIN_CREDIT_COST, KRONOS_PARTS_BY_GATE, PALLADIUM_PER_GALAXY_ENERGY,
  GALAXY_SPIN_DISCOUNT, KRONOS_PARTS_EVENT_MULTIPLIER, GALAXY_GATE_EVENT_REWARD_MULTIPLIER,
  GALAXY_EVENT_START_MINUTES, GALAXY_EVENT_END_MINUTES,
  GALAXY_GATE_DRONE_DESIGN_DROPS, GALAXY_GATE_EQUIPMENT_DROPS,
} from "../SRC/CORE/GALAXY_GATES.js";
import { getDroneDesign } from "../DRONE/DRONE_DESIGNS.js";
import { findCatalogItem } from "../SRC/CORE/CATALOG.js";
import { PILOT_RANKS } from "../SRC/CORE/PROGRESSION.js";
import { PILOT_SKILLS, PILOT_MAX_POINTS, LOGDISK_PRICE, LOGDISK_ROWS, PILOT_RESET_BASE, formatPilotEffect } from "../SRC/DATA/PILOT_SKILLS.js";
import { TITLE_DEFINITIONS, TITLE_RARITIES, SECRET_TITLE_MASK, compareTitles } from "../SRC/DATA/TITLES.js";
import { COLLECTABLE_TYPES } from "../SRC/DATA/COLLECTABLES.js";
import { BOOTY_KEY_TYPES } from "../SRC/DATA/BOOTY.js";
import { DAILY_REWARD_WEEKDAYS, dailyRewardState } from "../SRC/DATA/DAILY_REWARD.js";
import { SKYLAB_MODULES, SKYLAB_MAX_LEVEL } from "../SRC/DATA/SKYLAB.js";
import { MODULE_ROLL_COST, MODULE_DAILY_ROLL_LIMIT } from "../SRC/DATA/MODULE_DROPS.js";
import { DRONE_FORMATIONS, IRIS_BASE_PRICE, MAX_IRIS_DRONES, SPECIAL_DRONE_PRICE, DRONE_MAX_LEVEL } from "../DRONE/DRONE_TYPES.js";
import { MAX_ACTIVE_QUESTS } from "../QUEST/QUEST_TYPES.js";
import { DAILY_QUEST_POOL, PERIODIC_QUESTS_PER_PERIOD, WEEKLY_QUEST_POOL } from "../SRC/DATA/PERIODIC_QUESTS.js";
import { GATE_WAVE_DIRS, loadNpcLocationIndex } from "../QUEST/QUEST_LOCATIONS.js";
import { botMapGroupKey, botMapGroupLabel, compareBotMapGroups, botMapsLabel } from "../SRC/CORE/BOT_NPC_CATALOG.js";
import { watchSelects } from "./UI_SELECT_COMBO.js";

// ---------- Mise en forme ----------
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
// Espace insécable classique : l'espace fine de fr-FR n'est pas dans toutes les polices.
const frNum = (v, opts) => Number(v).toLocaleString("fr-FR", opts).replace(/ /g, " ");
const num = (v) => frNum(Math.round(Number(v) || 0));
function money(v) {
  const n = Number(v) || 0;
  if (n >= 1e9) return `${frNum(n / 1e9, { maximumFractionDigits: 2 })} Md`;
  if (n >= 1e6) return `${frNum(n / 1e6, { maximumFractionDigits: 2 })} M`;
  return num(n);
}
const pct = (v) => `${frNum(v, { maximumFractionDigits: 2 })} %`;
const gold = (v) => `<b class="wikiGold">${v}</b>`;
const kbd = (k) => `<kbd>${esc(k)}</kbd>`;
// fallback : image de secours si la première est introuvable (voir wireWikiWindow).
const img = (src, cls = "wikiIco", fallback = "") => (src
  ? `<img class="${cls}" src="${esc(src)}"${fallback ? ` data-fallback="${esc(fallback)}"` : ""} alt="" loading="lazy" decoding="async" />`
  : "");
// "-=[ Streuner ]=- κ" -> "Streuner κ" : on retire les décorations DarkOrbit
// (dont "<=< Ice Meteoroid >=>").
const npcName = (type) => String(NPC_TYPES[type]?.name || type)
  .replace(/-=\[|\]=-|<=<|>=>|\.\.::\{|\}::\.\.|\+|\/\/|[[\]{}]/g, " ").replace(/\s+/g, " ").trim();
const lines = (text) => esc(text).replace(/\n/g, "<br />");
const pad2 = (v) => String(v).padStart(2, "0");
// { month (0-11), day, hour, minute } -> "23/11 00h01" (heure de Paris).
const dayAt = (at) => `${pad2(at.day)}/${pad2(at.month + 1)}${at.hour != null ? ` ${pad2(at.hour)}h${pad2(at.minute || 0)}` : ""}`;
const hm = (minutes) => `${pad2(Math.floor(minutes / 60))}h${pad2(minutes % 60)}`;

// Carte : titre cyan + contenu. span = pleine largeur.
function card(title, body, { span = false, note = "" } = {}) {
  return `<section class="wikiCard${span ? " wikiSpan" : ""}"><div class="wikiCardTitle">${esc(title)}</div>`
    + `<div class="wikiText">${body}</div>${note ? `<p class="wikiNote">${note}</p>` : ""}</section>`;
}
// Tableau : chaque ligne est filtrée par la recherche.
function table(headers, rows, { cls = "" } = {}) {
  const head = headers.map((h) => `<th>${h}</th>`).join("");
  const body = rows.map((r) => `<tr>${r.map((c) => `<td>${c ?? ""}</td>`).join("")}</tr>`).join("");
  return `<div class="wikiTableWrap"><table class="wikiTable ${cls}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
const list = (items) => `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;

// ---------- Touches ----------
function keyLabel(code) {
  const c = String(code || "");
  const named = { ControlLeft: "CTRL", ControlRight: "CTRL D", ShiftLeft: "MAJ", ShiftRight: "MAJ D", AltLeft: "ALT", Space: "ESPACE", Tab: "TAB", Escape: "ÉCHAP", Enter: "ENTRÉE", Backquote: "²" };
  if (named[c]) return named[c];
  if (/^Key[A-Z]$/.test(c)) return c.slice(3);
  if (/^Digit\d$/.test(c)) return c.slice(5);
  if (/^Numpad\d$/.test(c)) return `PAVÉ ${c.slice(6)}`;
  return c || "—";
}

// Crédits offerts à la création du compte (= STARTER_CREDITS de
// SRC/CORE/ACCOUNT.js et SCRIPTS/ACCOUNT_SERVER.js).
const STARTER_CREDITS = 250_000_000;

// Récompense quotidienne : le tirage de la semaine en cours, une ligne par
// jour, généré depuis SRC/DATA/DAILY_REWARD.js (image, quantité, nom).
function dailyRewardRows() {
  return dailyRewardState(null).rewards.map((rewards, i) => [`<b>${DAILY_REWARD_WEEKDAYS[i]}</b>`, rewards.map((r) => {
    const item = findCatalogItem(r.itemId);
    const ammo = Object.entries(item?.give?.ammo || {})[0];
    const rocket = Object.entries(item?.give?.rockets || {})[0];
    const icon = ammo ? `/ASSETS/ITEMS/AMMO_${String(ammo[0]).toUpperCase()}.png` : item?.icon;
    const pack = ammo || rocket;
    const qty = pack ? (Number(pack[1]) || 0) * r.quantity : r.quantity;
    return `${img(icon)} ${gold(num(qty))} ${esc(item?.fullName || item?.name || r.itemId)}`;
  }).join("<br />")]);
}

// Quêtes journalières / hebdomadaires : une ligne par quête possible, avec
// sa récompense (SRC/DATA/PERIODIC_QUESTS.js).
function periodicQuestRows(pool) {
  return pool.map((q) => [`<b>${esc(q.label)}</b>`, [
    gold(`${num(q.reward.credits)} crédits`),
    gold(`${num(q.reward.exp)} XP`),
    gold(`${num(q.reward.honor)} honneur`),
    ...q.reward.items.map((r) => {
      const item = findCatalogItem(r.itemId);
      const ammo = Object.entries(item?.give?.ammo || {})[0];
      const rocket = Object.entries(item?.give?.rockets || {})[0];
      const icon = ammo ? `/ASSETS/ITEMS/AMMO_${String(ammo[0]).toUpperCase()}.png` : item?.icon;
      const pack = ammo || rocket;
      const qty = pack ? (Number(pack[1]) || 0) * r.quantity : r.quantity;
      return `${img(icon)} ${gold(num(qty))} ${esc(item?.fullName || item?.name || r.itemId)}`;
    }),
  ].join("<br />")]);
}

// ---------- Pages ----------
function pageDemarrage() {
  return [
    card("Bienvenue, pilote", `<p>Explore les secteurs, détruis des NPC, ramasse les box, remplis tes quêtes, puis attaque les Galaxy Gates. Tu appartiens à une firme (${gold("MMO")}, ${gold("EIC")} ou ${gold("VRU")}) : les maps X-1 de ta firme sont sûres, le reste est hostile.</p>`
      + list([
        `<b>Boucle de progression :</b> quêtes → farm de NPC → minerais → raffinage → meilleur équipement → maps supérieures → Galaxy Gates.`,
        `<b>Soute :</b> ${gold(num(CARGO_CAPACITY))} unités de minerais. Vends ou raffine quand elle est pleine.`,
        `<b>Mort :</b> répare-toi à la base, au portail le plus proche ou sur place selon les choix proposés.`,
        `<b>Départ :</b> ${gold(money(STARTER_CREDITS))} de crédits offerts à la création du compte pour t'équiper.`,
      ]), { span: true }),
    card("Guide du pilote", list([
      "Au premier lancement, un nouveau compte suit un guide en 9 étapes, affiché en haut de l'écran.",
      "<b>Partie 1 :</b> se déplacer, viser un NPC, tirer, ramasser une boîte, rentrer à la base, vendre ses minerais au Commerce.",
      "<b>Partie 2 :</b> accepter une mission au bâtiment de quêtes, s'équiper (Hangars → Équiper → « Remplir au mieux »), acheter un objet à la Boutique.",
      "Chaque étape se valide dès que tu fais l'action. Le guide peut être passé à tout moment.",
      "Paramètres → Général → « Revoir le guide du débutant » le relance depuis le début.",
      "<b>Guide avancé :</b> Paramètres → Général → « Lancer le guide avancé » présente les quêtes du jour, les Galaxy Gates, le Skylab, l'arbre des compétences, le clan et les enchères. Chaque étape se valide en ouvrant la fenêtre demandée.",
    ])),
    card("Récompense quotidienne", list([
      "Connecte-toi chaque jour : une fenêtre s'ouvre au centre de l'écran avec la récompense du jour, à prendre avec « Réclamer ».",
      "Chaque lundi à minuit (heure de Paris), 7 nouvelles récompenses sont tirées au sort, une par jour du lundi au dimanche. Le tirage est le même pour tous les pilotes.",
      "Chaque jour donne sa propre récompense. Un jour manqué est perdu : le lendemain, tu prends celle du lendemain.",
      "Le dimanche donne la grande récompense (deux objets). Le contour du jour à prendre clignote, les jours manqués sont en rouge.",
      "La fenêtre s'ouvre à chaque lancement, même si la récompense est déjà prise. Coche « Ne plus afficher aujourd'hui » pour ne plus la voir jusqu'au lendemain.",
      "Elle se ferme avec « Réclamer », Réduire ou son icône.",
    ]) + `<p>${gold("Cette semaine :")}</p>` + table(["Jour", "Récompense"], dailyRewardRows())),
    card("Premier vol en 6 étapes", `<ol>
      <li>Choisis ta firme et ton pseudo dans le profil.</li>
      <li>Clique sur la carte pour voler, clique un NPC pour le verrouiller, puis ${kbd("CTRL")} pour tirer.</li>
      <li>Ramasse les bonus-box et les cargo-box laissées par les NPC.</li>
      <li>Prends tes premières quêtes au terminal de quêtes.</li>
      <li>Raffine Prometium / Endurium / Terbium et charge tes lasers.</li>
      <li>Achète de meilleurs lasers et générateurs à la boutique, puis monte de map.</li>
    </ol>`),
    card("Conseils de départ", list([
      "Garde une config 1 offensive (lasers) et une config 2 défensive (bouclier / vitesse).",
      `Utilise la munition ${gold("X1")} (infinie) sur les petits NPC et garde X2+ pour les gros.`,
      "Si tu perds plus de coque que tu n'en infliges, redescends d'une map.",
      "Les quêtes rapportent beaucoup au début : garde toujours des quêtes actives.",
      "Le P.E.T avec un gear Auto-Loot double ta vitesse de ramassage.",
    ])),
    card("Les fenêtres du jeu", `<p>Toutes les fenêtres se déplacent par leur barre de titre, se réduisent avec <b>−</b> et se rouvrent depuis le dock en bas de l'écran.</p>`
      + table(["Fenêtre", "À quoi elle sert"], [
        ["Stats joueur", "Crédits, expérience, honneur, PDG, niveau."],
        ["État du vaisseau", "Coque, bouclier, soute, vitesse et bascule de configuration 1 / 2."],
        ["Mini-carte", "Position, portails, alliés / ennemis, zoom + / −, point de ralliement du groupe."],
        ["Missions / Terminal de quêtes", "Quêtes actives, objectifs et récompenses ; nouvelles quêtes au terminal."],
        ["Galaxy Gates", "Spins, construction des gates, multiplicateurs, historique."],
        ["Carte Stellaire", "Vue d'ensemble des maps et saut vers une map débloquée."],
        ["Inventaire", "Tout ce que tu possèdes, avec recherche et catégories (dont Technologies : extras et high-tech avec leur stock)."],
        ["Raffinage / Commerce", "Recettes de minerais, upgrades d'équipement, vente au comptoir."],
        ["Modules", "Roulette, modules équipés et comparateur."],
        ["Amélioration", `Monte chaque laser et générateur de lvl.1 à lvl.${UPGRADE_MAX_LEVEL} (+${UPGRADE_PCT_PER_LEVEL} % par niveau), même équipé.`],
        ["Hangars", "Équipement du vaisseau, des drones et du P.E.T, configurations 1 / 2."],
        ["Arbre des compétences", "Points de pilote et compétences passives."],
        ["Boosters", "Activation des boosters achetés."],
        ["P.E.T", "Ton P.E.T : activation, mode, carburant, gears, protocoles."],
        ["BOT", "Farm automatique (gains réduits de 75 %)."],
        ["Skylab / Enchères", "Production passive de ressources et ventes aux enchères."],
        ["Groupe / Amis / Clan / Chat", "Jeu à plusieurs."],
        ["Classement / Titres / Passe de combat", "Classements, titres débloqués et passe d'événement."],
        ["LOG / DPS", "Historique des événements et mesure de tes dégâts."],
        ["Paramètres", "Graphismes, son, commandes, zoom du jeu, langue, compte."],
      ]), { span: true }),
  ];
}

function pageCommandes(ctx) {
  const binds = ctx.keybinds?.() || {};
  const labels = ctx.labels || {};
  const main = ["toggleAttack", "fireRocket", "switchConfig", "portal", "petToggle", "petCombat", "botToggle", "toggleWindows", "toggleDock", "tertiaryToggle"];
  const rows = main.filter((k) => binds[k]).map((k) => [esc(labels[k] || k), kbd(keyLabel(binds[k]))]);
  const slots = [];
  for (let i = 1; i <= 20; i++) if (binds[`slot${i}`]) slots.push(`${kbd(keyLabel(binds[`slot${i}`]))}`);
  return [
    card("Tes raccourcis actuels", table(["Action", "Touche"], rows)
      + `<p>Barre rapide (slots 1 à 20) : ${slots.join(" ")}</p>`,
    { note: "Ce tableau lit tes vraies touches : modifie-les dans Paramètres → Commandes (clique une ligne puis appuie la nouvelle touche)." }),
    card("Souris", list([
      "<b>Clic gauche sur la carte :</b> voler vers ce point.",
      "<b>Clic sur un NPC / joueur :</b> le verrouiller.",
      "<b>Clic sur une box :</b> voler vers elle et la ramasser.",
      "<b>Mini-carte :</b> boutons + / − pour zoomer.",
      "<b>Fenêtres :</b> déplace-les par leur barre de titre.",
    ])),
    card("Zoom du jeu et langue", list([
      "<b>Zoom du jeu :</b> Paramètres → Disposition, boutons − / +. De 60 % à 100 % par paliers de 10 %.",
      "Le zoom ne réduit que le monde (vaisseaux, NPC, box, tirs) : l'interface, les fenêtres et les noms restent à taille normale.",
      "<b>Langue :</b> Paramètres → Langue. Français, English, Deutsch, Español, Svenska, 日本語, Русский.",
      "<b>Fond de map :</b> Paramètres, case « Afficher le fond » : curseur de luminosité de 0 à 100 % (0 % = fond désactivé).",
    ])),
    card("Barre rapide et munitions", list([
      "Les slots contiennent munitions, roquettes, compétences, formations, IEM / ISH.",
      "Clique une munition (ou sa touche) pour la sélectionner : le tir laser l'utilise aussitôt.",
      "La 3e barre (barre d'action rapide) s'ouvre avec sa touche dédiée.",
      "IEM : casse les verrouillages ennemis, retire gel et ralentissement (3 s).",
      "ISH : invulnérabilité totale pendant 3 s.",
      "Pendant une recharge, le slot affiche le temps restant à la place de la quantité.",
      "Cible hors de portée : 3 flèches autour de ton vaisseau indiquent sa direction.",
      "Mines : 20 s de recharge entre deux poses, partagée entre toutes les mines.",
    ])),
  ];
}

// Le manifeste des miniatures liste des vaisseaux sans fichier : la frame
// du sprite sert de secours.
function shipSprite(pack) {
  return pack.path ? `${pack.path}${pack.firstNumber ?? 1}${pack.ext || ".png"}` : "";
}
function shipIcon(pack) {
  return SHIP_THUMB_IDS.has(pack.id) ? `${SHIP_THUMB_DIR}${pack.id}.png` : shipSprite(pack);
}
function pageVaisseaux() {
  const ships = SHIP_PACKS.filter((p) => p?.id && !isRemovedShipPack(p.id) && !getShipDesignBaseId(p.id) && String(p.id).toLowerCase() !== "police")
    .sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0) || String(a.name).localeCompare(String(b.name), "fr"));
  // Designs Neon : assemblage uniquement, même recette pour tous.
  const neon = SHIP_PACKS.filter((p) => /_neon$/.test(String(p?.id || "")));
  const neonRows = neon.map((p) => [img(shipSprite(p), "wikiIco wikiIcoShip"), `<b>${esc(p.name)}</b>`,
    esc(SHIP_PACKS.find((b) => b.id === getShipDesignBaseId(p.id))?.name || "")]);
  const neonRecipe = CRAFTING_RECIPES.find((r) => /_neon$/.test(String(r.id)));
  const neonCost = neonRecipe ? [
    ...(neonRecipe.costs?.credits ? [`${gold(money(neonRecipe.costs.credits))} <span>crédits</span>`] : []),
    ...Object.entries(neonRecipe.costs?.resources || {}).map(([id, q]) => `${gold(num(q))} <span>${esc(getResourceName(id, q))}</span>`),
  ].join(" · ") : "";
  // Vaisseaux d'assemblage (masqués de la boutique) : pas de prix.
  const craftShipIds = new Set(CRAFTING_RECIPES.flatMap((r) => Object.keys(r.output?.ships || {})));
  const craftOnly = (p) => craftShipIds.has(p.id) && findCatalogItem(`ship_${p.id}`)?.shopHidden === true;
  const rows = ships.map((p) => [
    img(shipIcon(p), "wikiIco wikiIcoShip", shipSprite(p)), `<b>${esc(p.name)}</b>`, gold(num(p.hp)), num(p.speed),
    num(p.slots?.lasers), num(p.slots?.gens), num(p.slots?.extras), num(p.slots?.shipMods),
    num(getShipDesignIds(p.id).length), p.id === "phoenix_bleu" ? "Départ" : craftOnly(p) ? "Assemblage" : gold(money(p.price)),
  ]);
  // Vaisseau exclusif : Nemesis (Module 2.0).
  const originals = MODULE_V2_SHIPS.map((id) => SHIP_PACKS.find((p) => p.id === id)).filter(Boolean);
  const origRecipe = CRAFTING_RECIPES.find((r) => r.output?.ships?.[MODULE_V2_SHIPS[0]]);
  const origCost = origRecipe ? [
    ...(origRecipe.costs?.credits ? [`${gold(money(origRecipe.costs.credits))} <span>crédits</span>`] : []),
    ...Object.entries(origRecipe.costs?.resources || {}).map(([id, q]) => `${gold(num(q))} <span>${esc(getResourceName(id, q))}</span>`),
  ].join(" · ") : "";
  const origRows = originals.map((p) => [img(shipSprite(p), "wikiIco wikiIcoShip"), `<b>${esc(p.name)}</b>`, gold(num(p.hp)), num(p.speed),
    num(p.slots?.lasers), num(p.slots?.gens), gold(`×${frNum(getHullModuleMult(p.id), { maximumFractionDigits: 2 })}`)]);
  return [
    card(`Tous les vaisseaux (${ships.length})`, table(["", "Vaisseau", "Coque", "Vitesse", "Lasers", "Générateurs", "Extras", "Modules", "Designs", "Prix"], rows, { cls: "wikiTableShips" }),
      { span: true, note: "Prix en crédits. Un design reprend les caractéristiques de son vaisseau de base et n'ajoute que ses bonus propres." }),
    card("Hangars et configurations", list([
      "Chaque vaisseau acheté crée un hangar ; active-le dans la fenêtre Hangars.",
      "Chaque hangar a 2 configurations indépendantes : bascule avec la touche Changer configuration.",
      "Exemple : config 1 = full lasers + bouclier, config 2 = full vitesse pour fuir ou voyager.",
      "Coque et bouclier de chaque config sont conservés quand tu bascules.",
      "Les presets d'équipement enregistrent les configs 1 et 2 en entier : vaisseau, drones, P.E.T et cosmétiques. « Appliquer » remplit les deux configs d'un coup.",
    ])),
    card("Designs", list([
      "Un design est une apparence rattachée à une coque : il faut posséder le vaisseau parent.",
      "Il garde les stats du vaisseau de base. Certains designs ajoutent un bonus ou une compétence propre, affichés en boutique.",
      "Le prix d'un design dépend de sa coque et de ses bonus propres uniquement.",
      "Certains designs ont un effet animé (Elysium, Empyrian, Neon...) : option « Afficher les effets de mon vaisseau » des paramètres.",
      "Flamme de réacteur : bleue par défaut, propre à certains vaisseaux (Spearhead, Retiarus Plus, designs Neon). Elle passe derrière la coque quand le vaisseau descend.",
      "Les réacteurs de chaque vaisseau, design, P.E.T et NPC sont placés comme sur le jeu officiel. Les vaisseaux sans réacteur officiel n'en ont pas.",
      "Fumée officielle derrière chaque réacteur, visible par tous : spéciale pour le Retiarus Plus, le Wyvern, le Solace Plus Striker et l'Hyperion Cerevisia. Option « Afficher mes moteurs et fumées ».",
    ])),
    card(`Designs Neon (${neon.length})`, list([
      "Uniquement à l'assemblage (atelier), jamais en boutique.",
      "Aura Neon animée sous la coque et flamme de réacteur dorée.",
      "Bonus : +10 % de chance de déclencher le canon à particules à chaque tir, +10 % de critique des roquettes et du lance-roquettes.",
      "Recette identique pour les 7 designs :",
    ]) + `<p>${neonCost}</p>` + table(["", "Design", "Vaisseau requis"], neonRows)),
    card("Vaisseau exclusif", list([
      "Uniquement à l'assemblage (atelier), jamais en boutique.",
      "N'accepte que les Modules 2.0 et multiplie leurs bonus (colonne Bonus modules).",
      "Recette :",
    ]) + `<p>${origCost}</p>` + table(["", "Vaisseau", "Coque", "Vitesse", "Lasers", "Générateurs", "Bonus modules"], origRows)),
    card("Caractéristiques", list([
      "<b>Coque :</b> à 0 tu es détruit.",
      "<b>Bouclier :</b> vient des générateurs de bouclier, absorbe une partie des dégâts avant la coque.",
      "<b>Vitesse :</b> vitesse de base + générateurs de vitesse + minerai chargé.",
      "<b>Vitesse maximum :</b> 750, quels que soient le vaisseau, les générateurs, les améliorations, la formation et les designs. Les aptitudes et les techs de vitesse peuvent dépasser ce maximum ; le vaisseau police n'est pas concerné.",
      "<b>Lasers / générateurs / extras / modules :</b> nombre d'emplacements disponibles.",
    ]), { span: true }),
  ];
}

function pageDrones() {
  const formations = DRONE_FORMATIONS.map((f) => [
    img(f.icon), `<b>${esc(f.name)}</b>`, esc(f.description || f.desc || "Aucun bonus ni malus."),
    num(f.minDrones || 0), f.price > 0 ? gold(money(f.price)) : (f.id === "standard" ? "Offerte" : "Assemblage"),
  ]);
  const irisPrices = Array.from({ length: MAX_IRIS_DRONES }, (_, i) => `${i + 1}<sup>e</sup> : ${gold(money(IRIS_BASE_PRICE * 2 ** i))}`);
  return [
    card("Drones", list([
      `<b>Iris :</b> jusqu'à ${gold(MAX_IRIS_DRONES)} drones, prix doublé à chaque achat (${irisPrices.join(" · ")}).`,
      `<b>Apis et Zeus :</b> drones spéciaux, ${gold(money(SPECIAL_DRONE_PRICE))} chacun.`,
      `Les drones portent lasers et générateurs dans chacune des 2 configurations.`,
      `Ils gagnent une part de ton expérience et montent jusqu'au niveau ${gold(DRONE_MAX_LEVEL)} (bonus et apparence évoluent).`,
      "Les designs de drones (drops de Galaxy Gates) se placent dans la case <b>Effet</b> et ajoutent un bonus.",
      "Designs cosmétiques (boutique, onglet DESIGNS DRONES) : dans la case <b>Cosmétique</b>, ils remplacent l'apparence du drone (taille réelle, effet animé pour certains) sans changer ses bonus. Un exemplaire par drone.",
      "Chaque vaisseau et chaque config a ses propres cosmétiques : équipe-les sur chaque vaisseau où tu veux les voir.",
      "Design d'effet <b>Spartan</b> : combine Havoc et Hercules (1 % dégâts, 2 % bouclier et 2 % PV bonus par drone). Uniquement à l'assemblage : 1 design Havoc + 1 design Hercules + 225 Schism des Galaxy Gates.",
    ])),
    card("Choisir sa formation", list([
      `<b>Farm NPC :</b> Barrière, X ou Chauve-Souris (dégâts et XP contre NPC).`,
      `<b>Tank :</b> Tortue, Cœur, Anneau, Diamant.`,
      `<b>Roquettes :</b> Flèche, Double Flèche, Chevron, Étoile.`,
      `<b>Honneur :</b> Vétéran, Pince.`,
      "Une formation exige un nombre minimum de drones ; sinon la formation standard s'applique.",
      "Le BOT peut changer de formation selon la phase (attaque, exploration, fuite).",
    ])),
    card(`Formations (${DRONE_FORMATIONS.length})`, table(["", "Formation", "Effets", "Drones min.", "Prix"], formations), { span: true }),
  ];
}

function pageEquipement() {
  const lasers = CATALOG.lasers.filter((l) => l?.module?.type === "laser").map((l) => [img(l.icon), `<b>${esc(l.name.replace(/^laser\s+/i, ""))}</b>`, gold(num(l.module?.damage)), lines(l.desc || ""),
    l.petOnly ? "P.E.T" : (l.noPet ? "Vaisseau" : "Tous"), l.shopHidden ? "Assemblage" : gold(money(l.price))]);
  const shields = CATALOG.shieldGen.map((g) => [img(g.icon), `<b>${esc(g.name)}</b>`, gold(num(g.module?.bonusShield)), g.module?.absorbPct ? pct(g.module.absorbPct) : "—", g.petOnly ? "P.E.T" : "Tous", gold(money(g.price))]);
  const speeds = CATALOG.speedGen.map((g) => [img(g.icon), `<b>${esc(g.name)}</b>`, gold(`+${num(g.module?.bonusSpeed)}`), gold(money(g.price))]);
  // Canons à particules : emplacement dédié (1 par vaisseau).
  const particles = CATALOG.lasers.filter((l) => l?.module?.type === "particle").map((l) => [img(l.icon), `<b>${esc(l.name)}</b>`,
    gold(num(PARTICLE_CANNON_DEFS[l.id]?.damage)), l.shopHidden ? "Assemblage" : gold(money(l.price))]);
  // Extras CPU (hors Logfiles et objets retirés).
  const extras = CATALOG.extras.filter((e) => !e.shopHidden && !e.give?.logDisks && !e.give?.bootyKeys).map((e) => [img(e.icon), `<b>${esc(e.name.replace(/^Extra:\s*/, ""))}</b>`,
    e.desc ? lines(e.desc) : "—", gold(money(e.price))]);
  // Amélioration : coût par niveau (exemple LF-4).
  const lf4 = CATALOG.lasers.find((l) => l.id === "laser_lf4");
  let upgradeTotal = 0;
  const upgradeRows = [];
  for (let lv = 1; lv < UPGRADE_MAX_LEVEL; lv++) {
    const cost = upgradeCost(lf4, lv).credits;
    upgradeTotal += cost;
    upgradeRows.push([`lvl.${lv} → lvl.${lv + 1}`, gold(`+${num(lv * UPGRADE_PCT_PER_LEVEL)} %`), pct(5 * 2 ** (lv - 1)), gold(money(cost))]);
  }
  upgradeRows.push(["<b>Total lvl.1 → lvl.16</b>", gold(`+${num((UPGRADE_MAX_LEVEL - 1) * UPGRADE_PCT_PER_LEVEL)} %`), "", gold(money(upgradeTotal))]);
  const oreCols = ["prometid", "duranium", "promerium", "seprom", "osmium"];
  const upgrades = UPGRADE_SLOTS.map((s) => [img(s.icon), `<b>${esc(s.name)}</b>`,
    ...oreCols.map((o) => (UPGRADE_ORE_BONUS[o]?.[s.id] ? gold(`+${pct(UPGRADE_ORE_BONUS[o][s.id] * 100)}`) : "—")),
    s.unit === "tirs" ? "1 minerai = 10 tirs" : "1 minerai = 10 min"]);
  return [
    card(`Canons laser (${lasers.length})`, table(["", "Laser", "Dégâts", "Détails", "Montage", "Prix"], lasers), { span: true, note: "Les bonus spéciaux (overdrive, critique, bonus contre NPC) s'appliquent par canon monté, drones compris." }),
    card("Générateurs de bouclier", table(["", "Générateur", "Bouclier", "Absorption", "Montage", "Prix"], shields),
      { note: "L'absorption retenue est la meilleure des générateurs montés (80 % sans générateur)." }),
    card("Générateurs de vitesse", table(["", "Générateur", "Vitesse", "Prix"], speeds),
      { note: "Vitesse maximum : 750. Les aptitudes et les techs de vitesse peuvent la dépasser." }),
    card("Charger son équipement (Upgrade)", table(["", "Emplacement", ...oreCols.map((o) => esc(getResourceName(o))), "Durée"], upgrades),
      { span: true, note: `Chaque chargement coûte ${num(UPGRADE_CHARGE_COST)} unités du minerai choisi. Changer de minerai remplace le stock en cours. Le chargement se fait dans la fenêtre Raffinage (onglet Upgrade) ou automatiquement (Soute du BOT).` }),
    card(`Canons à particules (${particles.length})`, list([
      `Emplacement dédié <b>Canon à particules</b> : ${gold(PARTICLE_SLOTS)} par vaisseau.`,
      `À chaque tir laser, ${gold(pct(RAYGUN_PROC_CHANCE * 100))} de chance de tirer aussi un rayon (dégâts ±${pct(RAYGUN_VARIANCE * 100)}).`,
      "Touche toutes les cibles : NPC, joueurs, P.E.T, stations. Le rayon est visible par tous les joueurs de la map.",
      "Aurum (assemblage uniquement) : après le rayon, la cible brûle pendant 1 s (30 000 dégâts, chiffres dorés visibles par tous). Un rayon sur une cible qui brûle déjà ne relance pas la brûlure.",
      "Corrosif : après le rayon, l'effet corrosif joue 1 s sur la cible (visible par tous) et tes tirs gagnent +30 % de pénétration contre elle pendant ce temps (icône du Marqueur au-dessus de sa barre de vie).",
      "Thermique : après le rayon, l'effet thermique joue sur la cible (visible par tous) puis inflige 16 571 dégâts bonus à la fin de l'animation.",
      "Électrique : après le rayon, comme le lien du P.E.T, des éclairs partent de la cible vers 5 cibles au hasard (NPC ou joueurs) dans un rayon de 600 pendant 1 s : 15 200 dégâts chacune, visibles par tous.",
    ]) + table(["", "Canon", "Dégâts du rayon", "Prix"], particles), { note: "En boutique : onglet Canons lasers, sous le Xénocide." }),
    card(`Amélioration (lvl.1 → lvl.${UPGRADE_MAX_LEVEL})`, list([
      `Fenêtre <b>Amélioration</b> (dock) : lasers, générateurs de bouclier et de vitesse, ${gold(`+${UPGRADE_PCT_PER_LEVEL} %`)} de la stat de l'objet par niveau.`,
      "Une case par exemplaire : tu choisis lequel améliorer, un par un (double-clic = amélioration directe).",
      "Les exemplaires équipés s'améliorent aussi, directement là où ils sont montés (vaisseau, drones, P.E.T).",
      "Coût en crédits : 5 % du prix boutique pour le 1er niveau, puis ×2 à chaque niveau.",
      "Ou, sur la 2e ligne (sous le séparateur) : Huiles indoctrines (autant que le niveau actuel), Traceurs Blacklight (2 × le niveau actuel) et 10 % du coût en crédits (min. 1 000).",
      "Le niveau s'affiche sur l'objet (carte LVL, verte au niveau max) dans le hangar et l'inventaire à partir de lvl.2.",
    ]) + table(["Niveau", "Bonus", "Coût (% du prix)", "Exemple LF-4"], upgradeRows), { span: true }),
    card(`Extras CPU (${extras.length})`, table(["", "Extra", "Effet", "Prix"], extras),
      { span: true, note: "Un seul exemplaire de chaque extra par vaisseau. Réparation 01/02, Visée 01/02 et Emplacement 01 à 04 : un seul de chaque famille. Les Logfiles (arbre pilote) et les clés de booty box (onglet Bonus Box) sont aussi dans l'onglet Extras de la boutique." }),
    card("Outils de l'équipement", list([
      "<b>Remplir au mieux :</b> remplit les emplacements vides du vaisseau, des drones et du P.E.T avec les meilleurs objets libres de l'inventaire, puis remplace un objet déjà posé par un meilleur du même type (par exemple le même laser d'un niveau plus élevé). Les extras, canons à particules, modules, gears et protocoles ne sont pas touchés.",
      "<b>Copier en config 2</b> (ou en config 1 depuis la config 2) : copie le vaisseau, les drones, le P.E.T et les cosmétiques dans l'autre configuration.",
      "<b>Copier sur un vaisseau :</b> copie la config affichée, ou les 2 configs, sur un autre vaisseau de tes hangars. Ce qui ne rentre pas (emplacements en moins, module d'un autre vaisseau) n'est pas copié.",
      "<b>Tout retirer :</b> vide toute la configuration affichée (vaisseau, drones avec designs et cosmétiques, P.E.T). Le premier clic affiche « Confirmer ? », le deuxième retire tout.",
      "Les changements de l'écran d'équipement sont des brouillons : clique sur Sauvegarder pour les appliquer.",
      "Hors base, le vaisseau ne peut pas être modifié : seuls les drones et le P.E.T le sont.",
      "Dans Hangars, la première case de la grille vide tous tes vaisseaux (« Tout retirer ») ou un seul vaisseau choisi dans la liste (« Retirer »), avec ses drones et son P.E.T. Deuxième clic pour confirmer. Tout retourne dans l'inventaire, rien n'est perdu.",
    ]), { span: true }),
    card("Modules", list([
      `Roulette : ${gold(money(MODULE_ROLL_COST))} le tirage, ${gold(MODULE_DAILY_ROLL_LIMIT)} tirages par jour.`,
      "Chaque module a une couleur (rareté), un type et 1 à plusieurs statistiques.",
      "L'onglet Comparateur de la fenêtre Modules te dit quoi monter selon ton vaisseau et ton style (PvE / PvP, XP / honneur).",
      "Les tickets de relance et de tirage s'achètent en boutique.",
      "<b>Module 2.0 :</b> se monte uniquement sur le Nemesis, le seul module qu'il accepte. Même chance au tirage qu'un vaisseau de la boutique, mêmes raretés et mêmes statistiques.",
    ])),
  ];
}

function pageMunitions() {
  const ammoRows = [["x1", "LCB-10", "Munition de base, stock infini.", 0, false],
    ...CATALOG.ammo.map((a) => [Object.keys(a.give.ammo)[0], a.code || a.name, a.desc, a.price, a.shopHidden])]
    .map(([id, code, desc, price, hidden]) => [`<span class="wikiDot" style="background:${esc(AMMO[id]?.color || "#fff")}"></span>`, `<b>${esc(code)}</b>`,
      gold(`×${String(AMMO[id]?.mult ?? 1).replace(".", ",")}`), lines(desc), AMMO[id]?.cooldown ? `${num(AMMO[id].cooldown)} s` : "—",
      price ? (hidden ? "Assemblage" : gold(money(price))) : "Gratuit"]);
  const rockets = Object.values(ROCKET_TYPES).map((r) => {
    const item = CATALOG.rockets.find((x) => x.id === `rocket_${r.id}`);
    return [img(item?.icon), `<b>${esc(r.name.replace(/^Roquette\s+/, ""))}</b>`, r.damage ? gold(num(r.damage)) : "—", esc(rocketEffectLabel(r)),
      `${String(r.cooldown).replace(".", ",")} s`, r.manual === false ? "Lance-roquettes" : "Manuel", item?.shopHidden ? "Assemblage" : gold(money(r.packPrice))];
  });
  return [
    card("Munitions laser", table(["", "Munition", "Mult.", "Effet", "Recharge", "Prix / 1 000"], ammoRows),
      { span: true, note: "Le multiplicateur s'applique aux dégâts de tes lasers. RSB-75 et RCB-140 partagent la même recharge." }),
    card("Roquettes", table(["", "Roquette", "Dégâts", "Effet", "Recharge", "Tir", "Prix / 1 000"], rockets),
      { span: true, note: "Les roquettes spéciales (30 s) ont chacune leur propre recharge : en utiliser une ne bloque pas les autres. En vol, toutes les roquettes et le lance-roquettes ont la forme et la taille de la PLT-2021, aux couleurs de l'originale." }),
    card("Quelle munition utiliser ?", list([
      `<b>Petits NPC :</b> X1 (infinie) ou X2.`,
      `<b>Gros NPC :</b> X3 / X4, ou ${gold("JOB-100")} (×3,5 contre NPC).`,
      `<b>NPC précis :</b> SBL (Sibelons), TENT (Lordakiums), RB (Demaners), VB (Styxus / Charopos), EMAA (Mimesis), ICE (Emperor Kristallon, NPC de la GG d'hiver) : ×7 à ×8.`,
      `<b>Survie :</b> SAB-50 vole du bouclier pour recharger le tien.`,
      `<b>Burst :</b> RSB-75 (×6) et RCB-140 (×7) en salve, recharge 5 s.`,
      `<b>X-BL :</b> ${gold("AUREUS-12")} (×4 partout, ×12 contre l'Ultra Mindfire Behemoth, ×8 contre l'Ultra Abide et l'Ultra SteadFast) et la roquette ${gold("OBR-100")} (×16 contre les NPC Ultra en X-BL).`,
    ]), { span: true }),
  ];
}

function pageCombat() {
  return [
    card("Verrouillage, portée, tir", list([
      "Clique une cible pour la verrouiller, puis active le tir laser.",
      "Le laser ne touche que si la cible est vivante, à portée et attaquable dans cette zone.",
      "Les lasers tirent en continu ; les roquettes se tirent à la main, une par seconde (sauf recharge spéciale).",
      "Le lance-roquettes tire des salves avec son propre stock.",
      "Le CPU Double roquette (onglet Extras) lance une roquette toutes les 0,5 s.",
      "Le verrouillage suit la forme réelle de la cible (NPC, joueurs, stations) : clique n'importe où sur sa coque, pas besoin de viser le centre.",
    ])),
    card("Dégâts, bouclier et pénétration", list([
      "Le bouclier absorbe une part des dégâts (l'absorption) avant la coque.",
      "La pénétration envoie une part directement sur la coque.",
      "SAB / CBO volent du bouclier ; SP-100X ignore le bouclier.",
      `Après un impact : ${gold("10 s")} avant que la coque se répare et que le bouclier se recharge normalement. Chaque coup relance le délai.`,
    ])),
    card("IEM, ISH et contrôles", list([
      "<b>IEM :</b> casse les verrouillages des joueurs et NPC qui te visent, retire gel et ralentissement, empêche leur retour pendant 3 s.",
      "<b>ISH :</b> invulnérable 3 s ; ton propre verrouillage est gardé.",
      "<b>Gel :</b> immobilise (R-IC3 2 s, RC-100 3 s).",
      "<b>Ralentissement :</b> DCR-250, K-300M, PIB-100.",
      "Le BOT peut lancer IEM / ISH automatiquement (onglet Configuration).",
    ])),
    card("Zones de non-agression", list([
      "Autour des bases, de certains portails et modules : les NPC ne t'engagent pas.",
      "Attaquer ou rester en combat suspend la protection.",
      "Quand tu la récupères, les NPC abandonnent la poursuite.",
    ])),
    card("Mort et réparation", list([
      "Après destruction : réparation à la base, au portail le plus proche ou sur place quand c'est disponible.",
      "L'écran de mort indique la cause de ta destruction : le pilote ou le NPC qui t'a abattu, la zone de radiation, ou ta propre nébuleuse toxique / ton lien de bouclier.",
      "En Galaxy Gate, les vies sont limitées et les choix dépendent de la gate.",
      "Depuis les maps 4-x, le retour base se fait à la base X-8 de ta firme.",
      "Low : réparation à la base X-1 de ta firme. QZ : réparation en X-8 de ta firme, et il faut repayer l'entrée pour revenir.",
      "Pendant une mise à jour ou un redémarrage du serveur, ton vaisseau devient invincible (animation ISH) jusqu'à ton retour en jeu. La protection s'arrête dès que tu attaques.",
    ])),
    card("PvP", list([
      "Les joueurs des autres firmes sont hostiles en dehors de tes maps sûres.",
      "Détruire un joueur rapporte de l'honneur ; certaines munitions et lasers ont un bonus PvP.",
      "Les noms : blanc = toi, cyan = alliés, rouge = ennemis, jaune clair = ton groupe.",
      "Sur ton écran, ton vaisseau, ton nom et ton P.E.T passent toujours au premier plan (au-dessus des autres joueurs, des NPC et des bases).",
      "Pas de PvP en Low ni en QZ : chaque groupe a sa propre instance.",
    ])),
  ];
}

function pageNpc() {
  return [
    card("Bestiaire", `<div class="wikiFilterRow"><label class="wikiField"><span>Maps</span><select id="wikiNpcFilter" aria-label="Filtrer par map"><option value="">Toutes les maps</option></select></label><span id="wikiNpcCount" class="wikiCount"></span></div>`
      + `<div id="wikiNpcTable"><p class="wikiMuted">Chargement des NPC…</p></div>`,
    { span: true, note: "Gains de base. Sur les maps des firmes, les crédits sont multipliés : ×2 en X-1 à X-4, ×1,5 en X-5, ×1,25 en X-6 à X-8. Boosters, formations, pilote et modules s'ajoutent." }),
    card("Familles de NPC", list([
      "<b>Normal / Boss / Uber :</b> chaque famille existe en 3 forces ; Boss ≈ ×4 et Uber ≈ ×8 les gains du normal.",
      "<b>Streuner → Lordakia → Mordon → Saimon → Devolarium → Sibelon → Kristallin → Kristallon :</b> du plus faible au plus fort sur les maps de firme.",
      "<b>NPC de gate :</b> versions renforcées propres à chaque Galaxy Gate.",
      "<b>Famille Nekr (4-0) :</b> chaque tir est précédé d'une sphère verte qui grossit au bout de leurs canons.",
      "<b>Nekril :</b> appelle sa meute quand il est attaqué.",
      "<b>Nekran :</b> se régénère s'il n'est plus touché pendant quelques secondes.",
      "<b>Nekrodon :</b> tir de mortier qui explose en zone, à esquiver.",
      "<b>Nekrovor :</b> se soigne avec les dégâts qu'il inflige.",
    ])),
    card("Butin", list([
      "Chaque NPC laisse une cargo-box (minerais) réservée au tueur.",
      "Les NPC d'assemblage lâchent des ressources d'atelier (Scrap, Mucosum, Plasmide...).",
      "Low et QZ : seulement la cargo-box, aucune ressource d'atelier.",
      "Low et QZ : aucune bonus box, booty box ni box d'event (Noël...) ; seules les cargo-box des NPC tombent. Le Gygerim n'en lâche pas.",
      "GG Omicron : aucun cargo, les ressources d'atelier arrivent directement dans l'inventaire.",
      "Les objectifs de quête et les titres comptent tes kills personnels.",
    ])),
  ];
}

function npcTableHtml(entries) {
  const rows = entries.map(({ type, maps }) => {
    const d = NPC_TYPES[type] || {};
    const r = resolveNpcReward(type) || {};
    const sprite = d.sprite ? `${d.sprite.path}${d.sprite.firstNumber ?? 1}${d.sprite.ext || ".png"}` : "";
    return [img(sprite, "wikiIco wikiIcoNpc"), `<b>${esc(npcName(type))}</b>`, gold(num(d.hp)), num(d.shield), num(d.bulletDmg), num(d.speed),
      gold(num(r.credits)), num(r.exp), num(r.honor), esc(botMapsLabel(maps))];
  });
  return rows.length ? table(["", "NPC", "Coque", "Bouclier", "Dégâts", "Vitesse", "Crédits", "XP", "Honneur", "Maps"], rows, { cls: "wikiTableNpc" })
    : `<p class="wikiMuted">Aucun NPC pour ce filtre.</p>`;
}

function pageMaps() {
  const own = [["X-1, X-2", 1], ["X-3", 2], ["X-4", 3], ["X-5", 10], ["X-6, X-7", 11], ["X-8", 12], ["BL", 17]];
  const enemy = [["X-3, X-4", 5], ["X-2", 13], ["X-5", 14], ["X-6, X-7", 15], ["X-1", 16], ["X-8", 17], ["BL", 24]];
  const special = [["4-1, 4-2, 4-3", 8], ["4-4", 9], ["4-5", 12], ["4-0", 12], ["5-2 (pirates)", 12], ["Maudite", 12], ["X-BL", 24], ["Galaxy Gates", "Pièces"],
    ["Low (X-3)", "Groupe 3–10"], ["QZ (X-7)", "Groupe 3–10 + 30 alliages"]];
  return [
    card("Secteurs des firmes", list([
      `${gold("1-x")} = MMO, ${gold("2-x")} = EIC, ${gold("3-x")} = VRU. Les maps vont de X-1 (débutant) à X-8 (très dur), plus les BL.`,
      "<b>X-1 à X-4 :</b> farm de base, crédits ×2.",
      "<b>X-5 :</b> transition, crédits ×1,5.",
      "<b>X-6 à X-8 :</b> gros NPC, PvP, crédits ×1,25.",
      "<b>4-x :</b> maps centrales PvP partagées par les trois firmes.",
      "<b>4-0 :</b> accessible depuis la 4-4 (niveau 12), peuplée par la famille Nekr. Le portail d'entrée te dépose n'importe où sur la carte.",
      "<b>5-2 :</b> map pirate, avec son comptoir.",
      "<b>1-BL, 2-BL, 3-BL :</b> maps doubles (distance d'aggro des NPC ×2).",
      "<b>X-BL :</b> carrefour des BL, par le portail central de 1-BL / 2-BL / 3-BL. Ultra Mindfire Behemoth au centre (20 Ultra SteadFast à sa mort), Ultra Abide et Ultra SteadFast. Munitions dédiées : AUREUS-12 et OBR-100.",
      "<b>Low et QZ :</b> raids de groupe instanciés, voir l'onglet Raids Low & QZ.",
    ])),
    card("Portails et voyage", list([
      "Vole sur un portail puis appuie sur la touche Portail.",
      "La Carte Stellaire permet de sauter directement vers une map débloquée.",
      "La Carte Stellaire montre toutes les maps et leurs portails : clique une map pour voir son aperçu et le trajet depuis ta position.",
      "Jump : 10 s de charge, puis 30 s d'attente avant le prochain saut. BL, LOW, QZ et 5-2 ne s'atteignent que par les portails.",
      "Touche M (modifiable dans les options) : ouvre la Carte Stellaire. Échap annule un Jump en charge.",
      "Le panneau de droite de la Carte Stellaire indique le niveau requis et les NPC de la carte choisie.",
      "Un niveau minimum est demandé pour certaines maps (tableau ci-contre).",
      "Maps Blacklight : niveau 17 pour celle de ta firme, niveau 24 pour celles des autres firmes et pour la X-BL.",
      "Les Galaxy Gates s'ouvrent depuis la fenêtre Galaxy Gates une fois construites.",
      "Portail aléatoire de la 4-0 (au centre de la carte) : sa plaque change de destination en continu. Il envoie sur une carte X-1 à X-8 tirée au hasard, toutes firmes, selon ton niveau, et te dépose n'importe où sur la carte.",
      "Sur la minimap, la couleur du contour d'un portail indique sa destination : cyan pour les Galaxy Gates, vert pour un retour vers la base, orange pour LOW et les raccourcis, violet pour les BL, jaune pour X-BL, rose pour QZ, rouge pour les maps PvP.",
    ])),
    card("Niveau requis — ta firme", table(["Maps", "Niveau"], own.map(([m, l]) => [`<b>${m}</b>`, gold(l)]))),
    card("Niveau requis — firmes ennemies", table(["Maps", "Niveau"], enemy.map(([m, l]) => [`<b>${m}</b>`, gold(l)]))),
    card("Niveau requis — maps spéciales", table(["Maps", "Accès"], special.map(([m, l]) => [`<b>${m}</b>`, gold(l)]))),
    card("Bases et comptoirs", list([
      "Chaque firme a une base en X-1 et en X-8 : réparation, comptoir, zone sûre.",
      "<b>QG :</b> au centre de la base, ouvre le Classement.",
      "<b>Donneur de quêtes :</b> le terminal de quêtes.",
      "<b>Raffinerie :</b> le comptoir de vente des minerais.",
      "<b>Station de réparation :</b> coque et bouclier remis à 100 % pour 1 000 000 crédits, prix fixe. Bouton inactif tant que le vaisseau est intact.",
      "<b>Hangar :</b> ouvre Hangars & Équipement.",
      "Les boutons n'apparaissent que dans la base de ta firme : approche-toi du bâtiment pour cliquer.",
      "La map pirate 5-2 a son comptoir.",
      "Sur la minimap, chaque bâtiment de base a son icône : QG, hangar, réparation, raffinerie et terminal de quêtes.",
      "Sur la mini-carte et la Carte Stellaire, une Base de Combat est verte pour ton clan ou un allié, bleue pour ta firme, jaune pour un PNA et rouge pour un ennemi.",
      "Le BOT choisit la base de vente la plus proche (ou celle que tu imposes dans l'onglet Soute).",
    ])),
  ];
}

function pageMinerais() {
  const recipeOf = (id) => REFINERY_RECIPES.find((r) => r.id === id);
  const recipeText = (r) => Object.entries(r.inputs).map(([k, v]) => `${num(v)} ${esc(getResourceName(k, v))}`).join(" + ") + ` → ${gold(num(r.output.amount))}`;
  const ores = ["prometium", "endurium", "terbium", "prometid", "duranium", "promerium", "seprom", "xenomit", "osmium", "palladium"];
  const rows = ores.map((id) => {
    const r = recipeOf(id);
    const bonus = Object.entries(UPGRADE_ORE_BONUS[id] || {}).map(([slot, v]) => `${UPGRADE_SLOTS.find((s) => s.id === slot)?.name || slot} +${pct(v * 100)}`).join(", ");
    const price = id === "palladium" ? `${PALLADIUM_PER_GALAXY_ENERGY} → 1 énergie GG` : (ORE_SELL_PRICES[id] ? gold(num(ORE_SELL_PRICES[id])) : "Invendable");
    return [img(RESOURCE_TYPES[id]?.icon), `<b>${esc(getResourceName(id))}</b>`, r ? recipeText(r) : "Collecte", price, esc(bonus || "—")];
  });
  return [
    card("Minerais", table(["", "Minerai", "Obtention / recette", "Vente", "Upgrade"], rows), { span: true, note: "Prix de vente au comptoir par unité, en crédits." }),
    card("Soute", list([
      `Capacité : ${gold(num(CARGO_CAPACITY))} unités, partagées par tous les minerais (le protocole P.E.T Cargo et le pilote l'augmentent).`,
      "Les ressources d'assemblage, de Skylab et d'événement ne prennent pas de place en soute.",
      "Soute pleine : les cargo-box ne sont plus ramassées.",
    ])),
    card("Raffinage", list([
      "Fenêtre Raffinage : choisis une recette et la quantité, ou « Tout raffiner ».",
      "Le raffinage automatique raffine à chaque collecte (réglable aussi dans l'onglet Soute du BOT).",
      "Le Xenomit vient des bonus-box, des gates et du Skylab : garde-le pour le Promerium.",
      "L'Osmium demande 100 Seprom : vise-le seulement avec un gros stock.",
    ])),
    card("Vente et palladium", list([
      "Vends au comptoir d'une base (X-1, X-8 ou pirate 5-2).",
      "Le gear P.E.T Cargo Trader vend hors base avec un bonus.",
      `Le palladium (5-2) s'échange : ${gold(PALLADIUM_PER_GALAXY_ENERGY)} palladium = ${gold(1)} énergie de Galaxy Gate.`,
      "Le BOT peut vendre automatiquement par minerai et par quantité (onglet Soute).",
    ]), { span: true }),
  ];
}

function rewardText(rewards = {}) {
  const parts = [];
  const range = (v) => (Array.isArray(v) ? (v[0] === v[1] ? num(v[0]) : `${num(v[0])}–${num(v[1])}`) : num(v));
  if (rewards.credits) parts.push(`${range(rewards.credits)} crédits`);
  if (rewards.exp) parts.push(`${range(rewards.exp)} XP`);
  if (rewards.honor) parts.push(`${range(rewards.honor)} honneur`);
  if (rewards.galaxyEnergy) parts.push(`${range(rewards.galaxyEnergy)} énergie GG`);
  for (const [k, v] of Object.entries(rewards.ammo || {})) parts.push(`${range(v)} ${k.toUpperCase()}`);
  for (const [k, v] of Object.entries(rewards.rockets || {})) parts.push(`${range(v)} ${esc(ROCKET_TYPES[k]?.name?.replace(/^Roquette\s+/, "") || k)}`);
  for (const [k, v] of Object.entries(rewards.resources || {})) parts.push(`${range(v)} ${esc(getResourceName(k, 2))}`);
  return parts.join(", ");
}
// Booty box : un lot tiré parmi exclusiveRewards (même ordre pour toutes
// les couleurs, le lot spécial ultra rare en dernier).
const BOOTY_SPECIAL_LABELS = { "design:havoc": "Design Havoc", "design:hercules": "Design Hercules", apisZeus: "Drone Apis ou Zeus" };
function bootyLotLabel(reward = {}) {
  if (reward.credits) return "Crédits";
  const ammo = Object.keys(reward.ammo || {})[0];
  if (ammo) return esc(CATALOG.ammo.find((a) => a.give?.ammo?.[ammo])?.code || ammo.toUpperCase());
  if (reward.galaxyEnergy) return "Énergie GG";
  if (reward.logDisks) return "Logfiles";
  const res = Object.keys(reward.resources || {})[0];
  if (res) return esc(getResourceName(res, 2));
  if (reward.randomBoosterHours) return "Booster de la boutique au hasard";
  if (reward.randomStock) return "Mine ou extra au hasard";
  if (reward.serverItem) {
    const item = Object.values(CATALOG).flat().find((x) => x?.id === reward.serverItem);
    return esc(String(item?.name || reward.serverItem).replace(/^laser\s+/i, ""));
  }
  if (reward.serverSpecial) return `<b>${esc(BOOTY_SPECIAL_LABELS[reward.serverSpecial] || reward.serverSpecial)}</b>`;
  return "—";
}
function bootyLotQty(reward = {}) {
  const range = (v) => (Array.isArray(v) ? (v[0] === v[1] ? num(v[0]) : `${num(v[0])}–${num(v[1])}`) : num(v));
  if (reward.credits) return money(reward.credits[0]) + "–" + money(reward.credits[1]);
  const ammo = Object.values(reward.ammo || {})[0];
  if (ammo) return range(ammo);
  if (reward.galaxyEnergy) return range(reward.galaxyEnergy);
  if (reward.logDisks) return range(reward.logDisks);
  const res = Object.values(reward.resources || {})[0];
  if (res) return range(res);
  if (reward.randomBoosterHours) return `${range(reward.randomBoosterHours)} h`;
  if (reward.randomStock) return range(reward.randomStock);
  if (reward.serverItem) return "×1";
  return "";
}
function bootyBoxCards() {
  const keys = Object.values(BOOTY_KEY_TYPES);
  const keyRows = keys.map((k) => [img(`/${k.icon}`), `<b>${esc(k.name)}</b>`, esc(k.boxName), gold(esc(k.days)), gold(money(k.price))]);
  // Colonnes : Verte, Rouge / Bleue (même table), Argent, Dorée.
  const cols = [["Verte", ["Green_Booty_Box"]], ["Rouge / Bleue", ["Red_Booty_Box", "Blue_Booty_Box"]], ["Argent", ["Silver_Booty_Box"]], ["Dorée", ["Gold_Booty_Box"]]];
  const lists = cols.map(([, ids]) => ids.map((id) => COLLECTABLE_TYPES[id]?.exclusiveRewards || []));
  const base = lists[0][0];
  const cell = (lot) => {
    if (!lot) return "—";
    return `${gold(pct(Math.round(lot.e.weight / lot.total * 1000) / 10))} ${bootyLotQty(lot.e.reward)}`;
  };
  const rows = base.map((e, i) => [bootyLotLabel(e.reward), ...lists.map((l) => {
    const list0 = l[0];
    return cell(list0[i] ? { e: list0[i], total: list0.reduce((s, x) => s + x.weight, 0) } : null);
  })]);
  // Lots spéciaux (ultra rares) : une ligne par lot, la case des autres couleurs à "—".
  const specials = [];
  lists.forEach((l) => l.forEach((list0) => {
    const e = list0.find((x) => x.reward?.serverSpecial);
    if (!e || specials.includes(e.reward.serverSpecial)) return;
    specials.push(e.reward.serverSpecial);
  }));
  for (const sp of specials) {
    rows.push([bootyLotLabel({ serverSpecial: sp }), ...lists.map((l) => {
      const list0 = l.find((x) => x.some((y) => y.reward?.serverSpecial === sp));
      if (!list0) return "—";
      const total = list0.reduce((s, x) => s + x.weight, 0);
      const e = list0.find((y) => y.reward?.serverSpecial === sp);
      return `${gold(pct(Math.round(e.weight / total * 10000) / 100))}`;
    })]);
  }
  const hold = COLLECTABLE_TYPES.Green_Booty_Box?.collectHoldSec || 5;
  const qty = COLLECTABLE_TYPES.Green_Booty_Box?.qty || 10;
  return [
    card("Booty Box", list([
      `Une couleur par jour, toute l'année (heure de Paris) : ${gold(qty)} box par map, sur les mêmes maps que les bonus-box.`,
      "Chaque box demande la clé de sa couleur (boutique, onglet Extras). Sans clé, elle ne s'ouvre pas et le BOT l'ignore.",
      `<b>Ouverture :</b> reste ${gold(`${hold} s`)} sur la box (compte à rebours en camembert). Tirer ne coupe rien, seul un déplacement annule ; revenir dessus recommence à zéro.`,
      "La clé est consommée par le serveur à l'ouverture, puis 1 lot est tiré au hasard (tableau ci-dessous).",
      "Fenêtre Stats du joueur : la ligne Clés donne le total de tes clés ; survole ou clique le ? pour le détail par couleur.",
      "Le BOT ouvre les booty box si tu as la clé (groupe « Booty Box (clé requise) » de l'onglet Bonus Box).",
    ]) + table(["", "Clé", "Ouvre", "Jours", "Prix"], keyRows), { span: true }),
    card("Contenu des Booty Box", table(["Lot", ...cols.map(([label]) => label)], rows),
      { span: true, note: "Chance du lot puis quantité. Lasers, bouclier, générateur et booster : toujours 1 exemplaire. Drone Apis ou Zeus : celui que tu n'as pas ; si tu as les deux, un booster DLB au hasard pendant 10 h. Le booster au hasard s'ajoute à son timer comme un achat." }),
  ];
}

function pageBox() {
  const seen = new Set();
  const rows = [];
  for (const [id, box] of Object.entries(COLLECTABLE_TYPES)) {
    if (box.enabled === false || box.event === "booty") continue;
    const content = box.exclusiveRewards
      ? (() => {
        const total = box.exclusiveRewards.reduce((s, e) => s + e.weight, 0);
        return box.exclusiveRewards.map((e) => `${gold(pct(Math.round(e.weight / total * 1000) / 10))} ${rewardText(e.reward)}`).join("<br />");
      })()
      : rewardText(box.rewards);
    const key = `${box.name}|${content}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const where = Number(box.qty) > 0
      ? (box.maps === "*" ? "Toutes les maps (sauf gates, Low, QZ, BL, 5-2)" : [].concat(box.maps).join(", "))
      : (Array.isArray(box.maps) ? box.maps.join(", ") : (box.maps === "*" ? "Drop de NPC / événement" : String(box.maps)));
    const sprite = box.sprite ? `${box.sprite.path}${box.sprite.firstNumber ?? 1}${box.sprite.ext || ".png"}` : "";
    rows.push([img(sprite), `<b>${esc(box.name)}</b>`, esc(where), content || "—", id === "Sun_Box" || id === "Mindfire_Sun_Box" || id === "Mindfire_X_Sun_Box" ? "Non" : "−75&nbsp;%"]);
  }
  return [
    card("Toutes les box", table(["", "Box", "Où", "Contenu", "BOT"], rows), { span: true, note: "Les pourcentages des bonus-box sont les chances de chaque gain (un seul par box). La colonne BOT indique la réduction quand le BOT ramasse." }),
    ...bootyBoxCards(),
    card("Ramassage", list([
      "Clique une box pour voler dessus, puis reste au-dessus 0,35 s, le temps de l'animation de collecte : si tu bouges avant la fin, la box n'est pas ramassée.",
      "La collecte est validée par le serveur : une box prise disparaît pour tout le monde.",
      "Les cargo-box NPC sont réservées au tueur (ou au premier à avoir verrouillé).",
      "Le P.E.T avec Auto-Loot ou Collecteur ramasse à distance.",
    ])),
    card("Astuces", list([
      "Les bonus-box réapparaissent tout de suite : une map calme se farm en boucle.",
      "Les bonus-box donnent de l'énergie de Galaxy Gate et du Xenomit.",
      "Le BOT a un onglet Bonus Box pour choisir quelles box ramasser.",
    ])),
  ];
}

function pageQuetes() {
  return [
    card("Terminal de quêtes", list([
      "Le terminal propose des quêtes adaptées à ta progression : tuer, collecter, visiter.",
      `Tu peux garder jusqu'à ${gold(MAX_ACTIVE_QUESTS)} quêtes actives.`,
      "Une quête terminée se valide au terminal ou depuis la fenêtre Missions.",
      "Les récompenses donnent crédits, XP, honneur, et parfois des objets ou des titres.",
      "<b>Opérations 4-0 :</b> 15 quêtes qui s'enchaînent contre la famille Nekr, de « Terre brûlée » à « Seigneur des cendres ». Elles se font uniquement en 4-0.",
    ])),
    card("Quêtes journalières et hebdomadaires", list([
      `Terminal de quêtes, onglets « Journalières » et « Hebdomadaires » : ${PERIODIC_QUESTS_PER_PERIOD} quêtes par jour et ${PERIODIC_QUESTS_PER_PERIOD} par semaine, chacune d'un type différent.`,
      "Les quêtes du jour changent à minuit (heure de Paris), celles de la semaine chaque lundi. Le tirage est le même pour tous les pilotes.",
      `Elles s'acceptent au terminal comme les autres missions (elles comptent dans les ${MAX_ACTIVE_QUESTS} quêtes actives) et avancent avec les NPC détruits, bonus box, minerais ramassés, pilotes détruits ou Galaxy Gates terminées, même avec le bot.`,
      "La récompense est versée dès que la quête est remplie.",
      "Une quête non terminée à la fin de sa période est perdue.",
    ]) + `<p>${gold("Quêtes journalières possibles :")}</p>` + table(["Quête", "Récompense"], periodicQuestRows(DAILY_QUEST_POOL))
      + `<p>${gold("Quêtes hebdomadaires possibles :")}</p>` + table(["Quête", "Récompense"], periodicQuestRows(WEEKLY_QUEST_POOL)), { span: true }),
    card("Missions", list([
      "La fenêtre Missions liste tes quêtes actives et l'avancement de chaque objectif.",
      "Les kills NPC en groupe font avancer les quêtes des membres présents sur la map.",
      "Les récompenses de quête ne sont jamais partagées avec le groupe.",
      "Changer de firme annule toutes les quêtes en cours.",
    ])),
    card("Passe de combat (événements)", list([
      "Pendant un événement, le passe propose des objectifs (NPC, box...) à remplir.",
      "Chaque objectif terminé débloque ses récompenses dans la fenêtre Passe de combat.",
      "Les ressources d'événement (bonbons, clés) se gardent dans l'inventaire.",
      "Les clés du passe Hiver Éternel s'achètent contre des lots et vaisseaux dans la boutique du passe.",
    ])),
    card("Titres", list([
      "Certaines quêtes, kills et exploits débloquent des titres.",
      "Comment les obtenir ? À toi de le découvrir. Certains titres sont secrets : « ??? ».",
      "Choisis le titre affiché sous ton pseudo dans la fenêtre Titres.",
      "La liste complète est dans l'onglet Progression.",
    ])),
  ];
}

function pageProgression() {
  const levels = [];
  for (let l = 1; l <= 32; l++) levels.push([gold(l), l === 1 ? "0" : num(10000 * 2 ** (l - 2))]);
  const half = Math.ceil(levels.length / 2);
  const levelRows = levels.slice(0, half).map((r, i) => [...r, ...(levels[i + half] || ["", ""])]);
  const ranks = PILOT_RANKS.map((r) => [img(`/ASSETS/RANKS/${r.image}`, "wikiIco wikiIcoRank"), `<b>${esc(r.name)}</b>`, gold(num(r.points))]);
  const skills = PILOT_SKILLS.map((s) => {
    const last = s.levels[s.levels.length - 1];
    const credits = s.levels.reduce((t, l) => t + (l.credits || 0), 0);
    const seprom = s.levels.reduce((t, l) => t + (l.seprom || 0), 0);
    return [`<b>${esc(s.name)}</b>`, esc(s.desc), num(s.max), gold(esc(formatPilotEffect(last?.effect || {}))), `${money(credits)}${seprom ? ` + ${num(seprom)} Seprom` : ""}`];
  });
  // Aucune condition d'obtention : le joueur découvre les titres en jouant.
  // Titres secrets : « ??? » (nom et rareté), toujours en fin de liste.
  const titles = [...TITLE_DEFINITIONS].sort(compareTitles).map((t) => (t.secret === true
    ? [`<b>${esc(SECRET_TITLE_MASK)}</b>`, esc(SECRET_TITLE_MASK)]
    : [`<b style="color:${esc(t.color)}">${esc(t.name)}</b>`, esc(TITLE_RARITIES[t.rarity]?.name || t.rarity)]));
  return [
    card("Expérience, honneur, grade", list([
      "<b>Expérience :</b> NPC, quêtes, gates, box. Chaque niveau demande le double du précédent.",
      "<b>Honneur :</b> NPC, joueurs, quêtes, gates. Certaines formations le modifient.",
      `<b>Points de grade :</b> ${gold("XP ÷ 100 000 + honneur ÷ 100")}.`,
      "Classement → NPC & Grades : ton grade actuel, le suivant et tes kills par NPC.",
    ]), { span: true }),
    card("Niveaux (XP totale)", table(["Niv.", "XP", "Niv.", "XP"], levelRows)),
    card("Grades", table(["", "Grade", "Points"], ranks)),
    card("Arbre des compétences", list([
      `${gold(PILOT_MAX_POINTS)} points de pilote au maximum : de quoi monter tout l'arbre à fond.`,
      `Chaque point s'échange contre des <b>Logfiles</b> (bouton Échanger) : ${gold(num(LOGDISK_ROWS[0]))} pour le 1er point, puis le coût monte jusqu'à ${gold(num(LOGDISK_ROWS[PILOT_MAX_POINTS - 1]))} pour le ${PILOT_MAX_POINTS}<sup>e</sup>.`,
      `Logfiles : boutique, onglet Extras, ${gold(money(LOGDISK_PRICE))} l'unité. Visibles dans l'inventaire, non vendables.`,
      `Réinitialisation : ${gold(money(PILOT_RESET_BASE))} la première fois, puis le prix double.`,
      "Chaque compétence a des prérequis (points investis dans d'autres compétences).",
    ]) + table(["Compétence", "Effet", "Niv. max", "Au max", "Coût total"], skills), { span: true }),
    card(`Titres (${TITLE_DEFINITIONS.length})`, table(["Titre", "Rareté"], titles), { span: true }),
  ];
}

// Récompense finale d'une gate (lignes à 0 masquées, ressources comprises).
function gateRewardText(c = {}, gateId = "") {
  const parts = [];
  // Quantité fixe ou fourchette [min, max] (minerais tirés à chaque fin).
  const qty = (v) => Array.isArray(v) ? `${num(v[0])}–${num(v[1])}` : num(v);
  const has = (v) => Array.isArray(v) ? Number(v[1]) > 0 : Number(v) > 0;
  const chance = (c) => pct(Math.round(Number(c) * 1000) / 10);
  if (c.credits) parts.push(`${money(c.credits)} cr`);
  if (c.exp) parts.push(`${money(c.exp)} XP`);
  if (c.honor) parts.push(`${num(c.honor)} hon.`);
  if (c.x4) parts.push(`${num(c.x4)} UCB-100`);
  if (c.x6) parts.push(`${num(c.x6)} RSB-75`);
  if (c.rockets?.ubr100) parts.push(`${num(c.rockets.ubr100)} UBR-100`);
  if (c.xenomit) parts.push(`${num(c.xenomit)} Xénomit`);
  if (c.energy) parts.push(`${num(c.energy)} énergie`);
  if (c.logDisks) parts.push(`${num(c.logDisks)} disques de log`);
  if (c.greenKeys) parts.push(`${num(c.greenKeys)} clés vertes`);
  for (const [id, v] of Object.entries(c.resources || {})) if (has(v)) parts.push(`${qty(v)} ${esc(getResourceName(id, Array.isArray(v) ? v[1] : v))}`);
  const design = GALAXY_GATE_DRONE_DESIGN_DROPS[gateId];
  const designName = design ? getDroneDesign(design.itemId)?.name : "";
  if (designName) parts.push(`${chance(design.chance)} design de drones ${esc(designName)}`);
  const equip = GALAXY_GATE_EQUIPMENT_DROPS[gateId];
  const equipName = equip ? findCatalogItem(equip.itemId)?.name : "";
  if (equipName) parts.push(`${chance(equip.chance)} ${esc(String(equipName).replace(/^laser /i, ""))}`);
  // Un texte par récompense (« 20 M cr », « 70–80 Diamétrion »...) : chacun
  // est traduit par son modèle SRC/I18N ; un seul bloc ne l'était jamais.
  return parts.map((p) => `<span class="wikiRw">${p}</span>`).join(" · ");
}
function pageGates() {
  const gates = Object.values(GALAXY_GATE_DEFINITIONS);
  const groupLabel = (g) => (g.group === "ensemble" ? "Ensemble ABG" : g.group ? "Roue isolée" : "Pièces Kronos");
  const rows = gates.map((g) => {
    const c = g.completion || {};
    return [img(g.image), `<b>${esc(g.name)}</b>`, gold(num(g.requiredParts)), num(g.maxWaves), num(g.maxLives), esc(groupLabel(g)),
      gateRewardText(c, g.id)];
  });
  const kronos = Object.entries(KRONOS_PARTS_BY_GATE).map(([id, n]) => [`<b>${esc(GALAXY_GATE_DEFINITIONS[id]?.name || id)}</b>`, gold(n)]);
  return [
    card("Construire une gate", list([
      `Fenêtre Galaxy Gates : choisis une gate et lance des spins (énergie d'abord, sinon ${gold(money(GALAXY_SPIN_CREDIT_COST))} crédits le spin).`,
      "Chaque spin peut donner des pièces ; à 100 % des pièces, la gate est construite.",
      "Alpha, Beta et Gamma partagent une seule roue (Ensemble ABG) ; les autres ont leur roue.",
      "Le multiplicateur de chaque roue accélère la construction quand il est armé.",
      `Kronos n'a pas de roue : ses pièces viennent des autres gates terminées.`,
      `L'énergie vient des bonus-box et du palladium (${PALLADIUM_PER_GALAXY_ENERGY} palladium = 1 énergie).`,
    ])),
    card("Jouer une gate", list([
      "Entre avec la touche Portail quand le portail de la gate est prêt.",
      "Les vies sont limitées (colonne Vies) et les vagues deviennent de plus en plus dures.",
      "Les NPC donnent leurs gains normaux pendant les vagues (sauf Omicron : ressources d'atelier à la place).",
      "La récompense finale est personnelle, jamais partagée au groupe.",
      "Attends le message de fin avant le retour en X-1.",
    ])),
    card("Toutes les gates", table(["", "Gate", "Pièces", "Vagues", "Vies", "Roue", "Récompense finale"], rows), { span: true }),
    card("Mode Frénésie", list([
      "Bouton en haut de la fenêtre Galaxy Gates (préférence du pilote).",
      "Tous les NPC de la gate sont 2× plus rapides.",
      "Les vagues s'enchaînent toutes seules, sans repasser par les portails du milieu.",
      "Pas de portail de retour entre deux vagues : désactive-le avant la fin d'une vague pour sortir.",
      "Récompenses inchangées.",
      "Indisponible pour Kronos, Awakened et Hades.",
    ])),
    card("Objets de fin de gate", list([
      "Minerais (Diametrion, Kyhalon, Tetrathrin, Bifenon) : quantité tirée au hasard dans la fourchette à chaque gate terminée.",
      "Designs de drones et lasers : tirés selon leur chance (colonne Récompense finale).",
      "Clés vertes : clés de boîte Verte (BK-100) pour ouvrir les booty box vertes, ajoutées par le serveur à la fin de la gate.",
      "Disques de log : arbre de compétences pilote.",
    ])),
    card("Bot en Galaxy Gates", list([
      "Mode de farm « Galaxy Gates » : coche les gates dans l'onglet Galaxy Gates du bot (Alpha, Beta, Gamma, Nosta, Zeta, Kappa et Hades).",
      "Le bot gère le spinner, l'entrée, les vagues et les portails. Dans une autre gate, il se met en pause.",
      "Mode réparation (onglet Galaxy Gates) : « Réparer sous » et « Revenir à » en % de coque ; le bot fait un grand rond sur la carte en esquivant les NPC.",
      "Bot utilisé pendant la gate : récompense finale réduite de 75 % et aucun objet (ni design de drone, ni laser, ni clé verte).",
    ])),
    card("GG Nosta", list([
      "Roue isolée, 55 pièces, 11 vagues de NPC old-school, comme la Beta.",
      "Streuner, Lordakia, Mordon, Saimon, Devolarium, Kristallin, Sibelon, Sibelonit, Kristallon, Protegit, puis le Cubikon en finale.",
      "NPC identiques à la Beta. Récompense finale comme la Beta, avec 7 clés vertes.",
      "Le Cubikon détruit, la gate est terminée et tu es renvoyé à la base de ta firme.",
    ])),
    card("GG Omicron (ressources)", list([
      "Roue isolée, 200 pièces, 8 vagues de NPC standard (deux familles par vague, Emperor Kristallon en finale).",
      "Aucun crédit, XP ni honneur au kill : chaque NPC donne directement 1 à 3 lots de ressources d'atelier.",
      "Lordakia / Sibelonit / Lordakium : Mucosum · Saimon / Mordon : Scrap · Devolarium / Sibelon : Plasmide · Kristallin / Kristallon : Prismatium.",
      "15 % de chance par lot d'Aurus, Bifenon ou Tetrathrin à la place. Boss : 2 à 3 lots. Emperor : 10 à 15 lots + 1 de chaque rare.",
      "Récompense finale : ressources d'atelier (Scrap, Mucosum, Plasmide, Prismatium, Aurus, Bifenon, Tetrathrin), disques de log et clés vertes, sans minerai ni Xénomit.",
    ])),
    card("GG Hades (raid de groupe)", list([
      "Roue isolée, 45 pièces, 5 vies. Portail Hades sur la X-1 de ta firme. Groupe de 3 à 10 joueurs, chacun avec sa gate Hades construite.",
      "Une instance par groupe. Sas d'attente au centre de la map ; la phase démarre (5 s) quand tout le groupe y est.",
      "3 phases : Sibelon, Lordakium puis Kristallon. 40 normaux, 20 Boss et 10 Uber en cercle autour de la map, agressifs tout de suite, puis un Emperor au centre.",
      "Les 3 Emperor tirent une fois par seconde sur un joueur au hasard à portée (parfois plusieurs fois le même).",
      "Les Lordakium lâchent 1 à 3 * Lordakium Spore * à leur mort.",
      "Emperor Lordakium : à 66 %, 33 % et 1 PV, il explose et réapparaît en 3 exemplaires éloignés, identiques (nom, PV, bouclier). Les 2 faux ne bougent pas et meurent au premier tir ; chaque faux tué soigne le vrai de 10 %.",
      "Après chaque Emperor : portail de gauche pour continuer, portail de droite pour rentrer à la base. Les murs du sas n'apparaissent qu'une fois le portail de gauche passé.",
      "Aucun NPC ne s'enfuit. Réparation sur place possible tant que la gate a des vies (chaque mort coûte une vie). Plus personne en vie pendant 2 min : Hades perdue.",
      "Pas de frénésie, pas de PvP. Gate terminée : récompense finale personnelle, retour à la base.",
    ]), { span: true }),
    card("Samedi Kronos et Dimanche GG", list([
      // Une phrase = un seul texte (traduisible par SRC/I18N, sans gras qui la coupe).
      `Samedi (${hm(GALAXY_EVENT_START_MINUTES)} → ${hm(GALAXY_EVENT_END_MINUTES)}) : spins −${pct(GALAXY_SPIN_DISCOUNT * 100)} et chaque gate terminée donne ${KRONOS_PARTS_EVENT_MULTIPLIER} pièces Kronos au lieu d'1.`,
      `Dimanche (${hm(GALAXY_EVENT_START_MINUTES)} → ${hm(GALAXY_EVENT_END_MINUTES)}) : spins −${pct(GALAXY_SPIN_DISCOUNT * 100)} et récompenses finales ×${GALAXY_GATE_EVENT_REWARD_MULTIPLIER} (sauf crédits ; disques de log et clés vertes doublés, designs et équipements doublés s'ils tombent).`,
      "C'est l'heure de fin de la gate qui compte. Kronos n'est pas concernée par le ×2 du dimanche.",
      "Heure de Paris. La fenêtre Galaxy Gates affiche un badge et l'ancien prix barré pendant la promo.",
    ])),
    card("Pièces Kronos par gate terminée", table(["Gate", "Pièces"], kronos)),
    card("Vagues par gate", `<div class="wikiFilterRow"><label class="wikiField"><span>Gate</span><select id="wikiGateFilter" aria-label="Gate">${
      Object.keys(GATE_WAVE_DIRS).map((id) => `<option value="${id}">${esc(botMapGroupLabel(`gg:${id}`))}</option>`).join("")}</select></label></div><div id="wikiGateWaves"><p class="wikiMuted">Chargement…</p></div>`),
  ];
}

function pageRaids() {
  return [
    card("Raid Low", list([
      "Accès : portail Low de la X-3 de ta firme, entrée gratuite. Groupe de 3 à 10 joueurs obligatoire.",
      "Chaque groupe a sa propre instance : ses NPC, ses relais, son boss et sa récompense. Tu ne vois que les membres de ton groupe.",
      "Le raid démarre (5 s) quand tout le groupe est dans la zone d'attente en bas de la map ; la barrière s'ouvre alors.",
      "10 zones de NPC en paquets. Chaque NPC se réveille seul quand il te voit, quand tu le vois ou quand il est touché.",
      "4 relais à charger en tirant dessus. Ils s'ouvrent un par un, quand le relais précédent est chargé et les zones avant lui nettoyées.",
      "Minimap : relais rouge = fermé, orange / vert clignotant = ouvert, vert = chargé.",
      "4 relais chargés et toutes les zones nettoyées : le Century Falcon apparaît avec 20 Vagrant, renvoyés dès qu'il n'en reste que 3.",
      "La base au centre de la map soigne les joueurs proches.",
      "Les NPC ne lâchent que leur cargo-box (aucune box de ressources).",
      "Mort : réparation à la base X-1 de ta firme ; l'entrée de la Low est gratuite pour revenir. Si plus aucun membre du groupe n'est en vie, le raid est perdu.",
      "Century Falcon détruit : 36,4 M crédits, 7 M XP et 26 400 honneur au total, partagés à parts égales entre les participants présents, puis retour à la base X-1 de ta firme.",
      "Le portail d'entrée sert aussi de sortie vers la X-3 de ta firme.",
    ]), { span: true }),
    card("QZ", list([
      "Accès : portail QZ de la X-7 de ta firme, 30 alliages hybrides par entrée. Groupe de 3 à 10 joueurs obligatoire.",
      "Une instance par groupe. La QZ démarre (5 s) quand tous les membres en ligne du groupe sont dans le sas.",
      "Garde : 50 Viral Kristallon dispersés sur la map, passifs tant qu'on ne les attaque pas. Tant qu'elle vit, le Gygerim Overlord (60 M de coque, 60 M de bouclier) est invulnérable.",
      "Ensuite, à chaque 10 % de vie perdus, le boss redevient invulnérable et une vague de Kristallon et Gygerthrall apparaît autour de lui. Ces NPC attaquent tout de suite. Il faut la vider pour reprendre (10 vagues en tout).",
      "Taille des vagues selon le nombre de joueurs présents dans la QZ (groupe ou non) : de 5 + 15 à 8 + 24 à 3 joueurs, environ ×1,1 par joueur en plus, jusqu'à 11 + 33 puis 18 + 53 à 10 joueurs.",
      "Les Viral Kristallon ne libèrent plus rien à leur mort. Les NPC ne lâchent que leur cargo-box et ne traversent pas les murs.",
      "Le Gygerim tire dans toute la map avec la munition Special 1 : 1 tir de 40 000 toutes les 2 s, jamais raté, sur un joueur au hasard, jamais le même deux fois de suite. Pas de PvP en QZ.",
      "Mort : réparation en X-8 de ta firme. Pour revenir, il faut repasser par le portail QZ de la X-7 et repayer 30 alliages hybrides. Le bot le fait tout seul et rejoint la QZ en cours de son groupe.",
      "Garde assez d'alliages hybrides pour plusieurs entrées. Si plus aucun membre du groupe n'est en vie dans la QZ, elle est perdue.",
      "Boss tué : chaque membre du groupe présent dans la QZ reçoit 2 000 000 crédits, 2 000 000 XP, 50 000 honneur et la récompense de la QZ, puis retourne en X-8. Un joueur mort qui n'est pas revenu avant la fin ne touche rien.",
      "Récompense de la QZ, créditée directement (pas de boîte) : 500 Seprom dans la soute (même pleine), 5 Bifenon, 5 Kyhalon, 5 Tetrathrin et 1 à 20 Huiles indoctrines (1 sûre, +2 à 59 %, +2 à 20 %, +10 à 15 à 0,1 %).",
      "Plus une munition au hasard : 40 000 MCB-50 (50 %), 300 UBR-100 (35 %), 15 000 UCB-100 (13 %) ou 5 000 RSB-75 (2 %), et 5 % de chance d'avoir un laser LF-4.",
      "Destruction du Gygerim : chaque joueur présent dans la QZ reçoit, sans partage, 1 000 000 crédits, 440 000 XP, 44 000 honneur et 0 à 1 Huile indoctrine, sans cargo-box.",
    ]), { span: true }),
    card("Vaisseaux conseillés", list([
      "Option 1 : Orcus avec un peu de bouclier, en tirant à la SAB pour recharger son bouclier.",
      "Option 2 : Solace en suicide, sans bouclier, avec 2 custom events sur l'aptitude Nano-réparateur :",
    ]) + `<p>${["• « Coque sous 40 % » → Aptitude Nano-réparateur, pour se soigner.",
      "• « Allié du groupe sous 50 % de vie » → Aptitude Nano-réparateur, pour soigner les alliés (25 % de leurs PV max, 50 % avec le Solace Plus).",
      "Les deux events partagent la même recharge : l'aptitude part dès qu'une des deux conditions est remplie."].map(esc).join("<br />")}</p>`),
    card("Rappel ISH / IEM", `<p>${esc("Règle bien l'ISH et l'IEM dans les custom events : déclenche-les sur une vraie condition (coque basse, plusieurs NPC sur toi), jamais en boucle, sinon ils sont en recharge quand tu en as vraiment besoin.")}</p>`),
    card("Redémarrage du serveur", list([
      "Après un redémarrage ou une mise à jour, tu reviens dans ta Low ou ta QZ avec sa progression, et ton groupe est reconstruit.",
      "Reconnecte-toi dans les 3 minutes pour retrouver ton raid ; ta place dans le groupe est gardée 10 minutes.",
      "Pendant une mise à jour ou un redémarrage du serveur, ton vaisseau devient invincible (animation ISH) jusqu'à ton retour en jeu. La protection s'arrête dès que tu attaques.",
    ]), { span: true }),
  ];
}

function pageEvenements() {
  const hitac = resolveNpcReward(HITAC_SNOW_TYPE) || {};
  const minion = resolveNpcReward(HITAC_SNOW_MINION_TYPE) || {};
  const winterNpc = WINTER_SPAWN_GROUPS.map((g) => `${esc(npcName(g.type))} (${g.maps.join(" / ")})`).join(", ");
  return [
    card("Hitac enneigée", list([
      `Du ${gold(dayAt(HITAC_SNOW_START_AT))} au ${gold(dayAt(HITAC_SNOW_END_AT))} (heure de Paris).`,
      `Un <b>Hitac Givré</b> et ses <b>6 Minions Givrés</b> sur ${HITAC_SNOW_MAPS.join(", ")} (une map au hasard, un seul groupe à la fois).`,
      "Le Hitac est invulnérable tant que ses Minions le protègent : détruis-les d'abord (chaque Minion revient 2 fois).",
      "JAMX Creed, Creed et roquettes de ralentissement à 1 000 px. À sa mort, il réapparaît aussitôt sur une autre map.",
      `<b>Hitac :</b> ${gold(money(hitac.credits))} crédits, ${gold(money(hitac.exp))} XP, ${gold(money(hitac.honor))} honneur.`,
      `<b>Chaque Minion :</b> ${gold(money(minion.credits))} crédits, ${gold(money(minion.exp))} XP, ${gold(num(minion.honor))} honneur.`,
      "Gains partagés entre tous les joueurs qui ont tapé, au prorata des dégâts (présents sur la map).",
      "<b>Box Strike</b> personnelle pour chaque tapeur : 20 % de module (commun à légendaire), sinon énergie GG, ICE-100, R-IC3 ou ticket module. Reste 24 h.",
    ]), { span: true }),
    card("UFONIT du dimanche", list([
      `Tous les dimanches de ${gold(hm(SUNDAY_START_MINUTES))} à ${gold(hm(SUNDAY_END_MINUTES))} (heure de Paris), sur ${SUNDAY_MAPS.join(", ")}.`,
      `Il n'attaque pas ; tes dégâts sur lui sont ×${SUNDAY_DMG_MULT}. Détruit, il réapparaît aussitôt ailleurs.`,
      `Loterie pour les 10 meilleurs en dégâts : ${pct(SUNDAY_MODULE_CHANCE * 100)} module, ${pct(SUNDAY_TICKET_CHANCE * 100)} ticket de relance, ${pct(SUNDAY_AMMO_CHANCE * 100)} ${num(SUNDAY_AMMO_QTY)} munitions X4.`,
    ])),
    card("Galaxy Gates du week-end", list([
      `Samedi Kronos : spins −${pct(GALAXY_SPIN_DISCOUNT * 100)}, pièces Kronos ×${KRONOS_PARTS_EVENT_MULTIPLIER}.`,
      `Dimanche GG : spins −${pct(GALAXY_SPIN_DISCOUNT * 100)}, récompenses finales ×${GALAXY_GATE_EVENT_REWARD_MULTIPLIER} (hors crédits).`,
      "Détails dans l'onglet Galaxy Gates.",
    ])),
    card("Saison d'hiver", list([
      `Du ${gold(dayAt(WINTER_START))} au ${gold(dayAt(WINTER_END))} chaque année : neige sur les portails.`,
      `NPC d'hiver (un seul à la fois par paire de maps) : ${winterNpc}.`,
      `<b>GG d'hiver (convoi du Père Noël) :</b> portail au centre des X-3, sessions communes toutes les 30 min (entrée à :00 et :30, départ 5 min plus tard), ${Math.round(WINTER_CONVOY_DURATION / 60)} min de survie.`,
      `Protège le convoi : la récompense dépend de la vague atteinte (base ${money(WINTER_CONVOY_REWARD.credits)} crédits, ${money(WINTER_CONVOY_REWARD.exp)} XP, ${num(WINTER_CONVOY_REWARD.honor)} honneur, ${num(WINTER_CONVOY_REWARD.ice)} ICE-100 × la vague).`,
      "À partir de la vague 40, le Bonhomme Enneigé arrive avec 99 faux bonhommes identiques : seul le vrai compte, le détruire fait disparaître tous les faux.",
      `Les box de Noël donnent des points givrés : classement Winter (${WINTER_RANKING_ENDS.length} classements, top ${WINTER_RANKING_TOP} récompensé).`,
    ]), { span: true }),
    card("Spectacle de feux d'artifice", list([
      "Portail au centre des X-2 (étoile sur la minimap), gratuit et accessible à tous.",
      "Spectacle solo de près de 5 minutes : tu ne bouges pas et l'interface est masquée.",
      "Seuls les sons des feux restent, avec un curseur de volume. Le bouton « Quitter le spectacle » ramène à la base à tout moment.",
    ])),
    card("Halloween", list([
      `Du ${gold(dayAt(HALLOWEEN_START))} au ${gold(dayAt(HALLOWEEN_END))} chaque année.`,
      "Curcubitors sur les maps, Boss Curcubitors, Pumpkin Box, bonbons pour l'assemblage et passe de combat.",
      "Les bonbons restants sont conservés d'une année sur l'autre.",
    ])),
    card("Hiver Éternel", list([
      `Du ${gold(dayAt(XMAS_START))} au ${gold(dayAt(XMAS_END))} chaque année (heure de Paris).`,
      "Les Snowborns envahissent les maps X-3 à X-8 (16 par map). Tous les 50 Snowborns détruits, 3 Frostfathers apparaissent.",
      "Mêmes statistiques et récompenses que les Curcubitors, adaptées à chaque map.",
      "Le Frostfather tire au canon à particules électrique chaque seconde sur un joueur au hasard à 900 de distance maximum (impossible à esquiver).",
      "Box de Snowborn sur chaque Snowborn : crédits, munitions x2 / x3, roquettes PLT-2021 ou énergie GG.",
      "Coffre de Frostfather personnel : gros lot de crédits, X4, SAB, x3 ou énergie GG, avec une chance de clé du passe (5 % en X-8, moins sur les maps plus basses).",
      "Le contenu des box et coffres dépend de la map : 100 % en X-8, 80 % en X-7, 60 % en X-6, 40 % en X-5, 25 % en X-4, 15 % en X-3.",
      "Passe de combat Hiver Éternel : 42 objectifs (Snowborns, Frostfathers, box, coffres, dégâts), des clés à chaque objectif.",
      "Boutique du passe : lots de munitions, roquettes et ressources, extras CPU Générateur et CPU Laser (1 000 clés), Orcus 1 Ans et Orcus 1 Ans Spécial Gold (150 clés chacun, effets Smite + Elysium).",
      "Pas de bonbons ni d'assemblage pendant l'Hiver Éternel.",
    ]), { span: true }),
  ];
}

function pagePet() {
  const gears = CATALOG.petGears.map((g) => [img(g.icon), `<b>${esc(g.name)}</b>`, esc(g.desc), g.petLevel ? `Niv. ${g.petLevel}` : "—", g.shopHidden ? "Assemblage" : gold(money(g.price))]);
  const protos = CATALOG.petProtocols.map((g) => [img(g.icon), `<b>${esc(g.name)}</b>`, esc(g.desc), g.petLevel ? `Niv. ${g.petLevel}` : "—", g.shopHidden ? "Assemblage" : gold(money(g.price))]);
  const pet = CATALOG.pets.find((p) => p.pet);
  const hull = CATALOG.pets.find((p) => p.petHull);
  return [
    card("Ton P.E.T", list([
      `Achat en boutique : ${gold(money(pet?.price))} crédits. Active-le avec ▶ dans la fenêtre P.E.T.`,
      `Carburant : sans carburant le P.E.T reste au hangar. Achat rapide +1 000 dans la fenêtre P.E.T.`,
      `Coque+ : +${num(hull?.petHull?.hp)} PV définitifs par achat (prix doublé à chaque achat, 10 max).`,
      "Il gagne de l'XP avec toi ; les gears de niveau 2, 3 et 4 demandent un P.E.T de niveau 4, 8 et 20.",
      "Il porte ses propres lasers et générateurs (certains sont réservés au P.E.T).",
      "Renomme-le dans Paramètres → Compte.",
    ])),
    card("Modes et gears actifs", list([
      "<b>Passif :</b> te suit sans attaquer. <b>Combat :</b> attaque ta cible.",
      "Les gears (Auto-Loot, Collecteur, Localisateur, Réparateur, Kamikaze...) remplacent le comportement de base.",
      "Les gears à recharge (Flamme, Lien HP, balises) se lancent puis le P.E.T reprend ton comportement secondaire.",
      "Le BOT pilote le P.E.T : comportement principal / secondaire, carburant et réparation automatiques, kamikaze auto.",
    ])),
    card("Designs P.E.T", list([
      `${gold(num(Object.keys(PET_DESIGNS).length))} designs en boutique (onglet Designs P.E.T), ${gold(money(PET_DESIGN_PRICE))} chacun.`,
      "Purement esthétiques : ils changent l'apparence du P.E.T, pas ses statistiques.",
      "Il faut posséder un P.E.T pour en profiter.",
    ])),
    card("Gears", table(["", "Gear", "Effet", "P.E.T requis", "Prix"], gears), { span: true }),
    card("Protocoles", table(["", "Protocole", "Effet", "P.E.T requis", "Prix"], protos), { span: true }),
  ];
}

function pageBoosters() {
  const rows = BOOSTERS.map((b) => [img(b.icon), `<b>${esc(b.code)}</b>`, esc(b.name), lines(b.desc), esc(formatBoosterDuration(b.durationSec)),
    GROUP_BOOSTER_IDS.includes(b.id) ? "Oui" : "—", ["ephon", "dmgdlb", "dmgdlb2", "shddlb", "hpdlb", "epdlb", "hondlb", "npc", "npcb2"].includes(b.id) ? "Drop / quête" : gold(money(b.price))]);
  return [
    card("Utiliser les boosters", list([
      "Achète-les en boutique, active-les dans la fenêtre Boosters.",
      "Les boosters de groupe (B02) donnent aussi un petit bonus aux membres du groupe sur la même map.",
      "Active-les avant une grosse session de farm ou une Galaxy Gate.",
    ]), { span: true }),
    card(`Tous les boosters (${BOOSTERS.length})`, table(["", "Code", "Booster", "Effet", "Durée", "Groupe", "Prix"], rows), { span: true }),
  ];
}

function pageEconomie() {
  const skylab = SKYLAB_MODULES.map((m) => [`<b>${esc(m.name)}</b>`, esc(m.desc), m.upgradeable ? `1 → ${SKYLAB_MAX_LEVEL}` : "—"]);
  return [
    card("Boutique", list([
      "Vaisseaux, designs, lasers, générateurs, munitions, roquettes, drones, formations, P.E.T, boosters, tickets.",
      "Tout se paie en crédits ; un achat rejoint ton inventaire.",
      "Les objets marqués « Assemblage » ne se vendent pas : ils s'obtiennent à l'atelier ou en drop.",
      "Onglet Extras : clés de booty box (Verte 1 M, Rouge / Bleue 3 M, Argent 5 M, Dorée 25 M). Détails dans l'onglet Bonus Box.",
    ])),
    card("Sources de crédits", list([
      "NPC (×2 en X-1 à X-4), bonus-box, quêtes, Galaxy Gates.",
      "Vente de minerais au comptoir (l'Osmium vaut le plus cher).",
      "Sun Box : énorme gain, non réduit par le BOT.",
    ])),
    card("Atelier (assemblage)", list([
      "Transforme les ressources d'assemblage (Scrap, Mucosum, Plasmide, Prismatium, Aurus, Bifenon, Tetrathrin, Kyhalon, Rinusk...) en équipement.",
      "Ces ressources ne prennent pas de place en soute.",
      "Certaines munitions, roquettes et formations s'obtiennent uniquement ici.",
      "Exclusivités de l'atelier : designs Neon, canon à particules Aurum, laser PR-L Prometheus, gears et protocoles P.E.T niveau 5.",
    ])),
    card("Enchères", list([
      "Des lots tournent régulièrement ; le meilleur enchérisseur gagne à la clôture.",
      "Vérifie ton solde et l'heure de fin avant de surenchérir.",
    ])),
    card("Skylab", `<p>Production passive de minerais. Les modules montent de niveau avec crédits, ressources et temps.</p>` + table(["Module", "Rôle", "Niveaux"], skylab), { span: true }),
    card("Station de combat", list([
      "Une station se compose d'un cœur, de canons, de lance-roquettes et de modules (DMG, EXP, HON, REP).",
      "Les pièces s'achètent en boutique (onglet Station) ou aux enchères.",
    ]), { span: true }),
  ];
}

function pageBot() {
  return [
    card("Le BOT en bref", list([
      `Le BOT est autorisé, mais tout ce qu'il rapporte est réduit de ${gold("75 %")} (NPC et box). Seuls le palladium et les Sun Box gardent leur gain complet.`,
      "▶ démarre, ⏸ met en pause ; la touche Start / Stop Bot fait pareil.",
      "Il ne quitte jamais un NPC verrouillé pour une box, sauf si tu l'autorises.",
    ]), { span: true }),
    card("Tableau de bord", list([
      "Session en cours : durée, morts, crédits, XP, honneur, PDG, avec le gain par heure.",
      "Listes des NPC tués et des box ramassées.",
      "« Remettre à zéro » relance les compteurs.",
    ])),
    card("Configuration", list([
      "<b>Mode :</b> Kill, Collect, ou Kill & Collect (NPC d'abord, box d'abord, au plus proche).",
      "<b>Map de travail :</b> le BOT y voyage tout seul.",
      "Pour passer un portail, le BOT vise un point au hasard dans le rond central au lieu de s'arrêter au bord.",
      "<b>4-0 :</b> peut être choisie comme map de travail, ses NPC sont dans la liste. Le BOT en sort par le portail aléatoire.",
      "<b>Compétences auto :</b> IEM, ISH, camouflage après un kill.",
      "<b>Fuite :</b> seuil de coque, retour base. <b>Si détruit :</b> lieu de réparation.",
      "<b>Configuration et formation</b> par phase : attaque, exploration / navigation, fuite.",
    ])),
    card("NPC", list([
      "Coche les NPC à attaquer, filtrés par map ou par Galaxy Gate.",
      "Priorité de −100 à 100 : un nombre négatif = cible immédiate (le plus négatif gagne).",
      "Par NPC : munition, SAB, salve (X6 / RCB), configuration et formation.",
    ])),
    card("Bonus Box", list(["Choisis les box à ramasser.", "Option : ramasser pendant un combat."])),
    card("Custom events", list([
      "Règles « si … alors … » : quand toutes les conditions sont vraies (coque, bouclier, cible, nombre d'attaquants, en combat…), les actions sont jouées dans l'ordre.",
      "Actions : IEM, ISH, SMB, camouflage, high tech, aptitudes du vaisseau, roquettes, salves, mines, feux d'artifice, formation, configuration, munition, mode du P.E.T, touche de raccourci, emplacement de la barre.",
      "Une action impossible n'est jamais lancée : aptitude d'un autre vaisseau, high tech ou roquette sans stock, recharge en cours, cible hors portée, P.E.T absent.",
      "La recharge de l'événement évite qu'il se relance en boucle.",
      "Condition « Allié du groupe sous » : déclenche une action quand un membre du groupe passe sous un % de vie (ex. Nano-réparateur du Solace pour le soigner).",
    ]), { span: true }),
    card("Low et QZ", list([
      "Choisis « LOW » ou « QZ » comme map de travail : le bot y va seul, attend son groupe puis enchaîne les objectifs.",
      "Pendant l'attente, chaque bot se place à un endroit au hasard dans la zone d'attente au lieu de tous s'empiler au même point.",
      "Onglet Low : le bot répare en grand cercle dans l'espace central sous un seuil de coque réglable.",
      "Onglet QZ : guide complet. Le bot garde le Gygerim pour la fin et repaie l'entrée tout seul après une mort.",
      "En QZ, chaque bot tape le boss depuis un point d'un arc de cercle à sa gauche, le plus loin possible des autres joueurs, et en change de temps en temps.",
    ]), { span: true }),
    card("P.E.T", list([
      "Activation, carburant et réparation automatiques.",
      "Comportement principal et secondaire (pendant la recharge d'un gear).",
      "Localisateur : le NPC suivi passe en priorité −1.",
      "Kamikaze automatique (si équipé).",
    ])),
    card("Soute", list([
      "Vente automatique à partir d'un seuil de remplissage (1 à 100 %).",
      "Base de vente : automatique, X-1, X-8 ou pirate 5-2.",
      "Raffinage automatique synchronisé avec la fenêtre Raffinage.",
      "Vente au comptoir minerai par minerai, palladium compris.",
    ])),
  ];
}

function pageSocial() {
  return [
    card("Groupe", list([
      "Invite un joueur ; l'invitation expire après 15 s.",
      "Le chef (couronne) peut verrouiller les invitations et exclure un membre.",
      "Chaque carte de membre montre vaisseau, map, distance, coque, bouclier et sa cible.",
      "Le chef clique sur Point de rassemblement puis sur un endroit de la carte ou de la mini-carte : un ping vert s'y affiche sur la mini-carte des membres présents sur la même carte.",
      "Le chef peut aussi cliquer sur Signaler un danger puis sur un endroit de la carte ou de la mini-carte : un ping rouge y clignote 3 fois sur la mini-carte des membres présents sur la même carte.",
      "Après un redémarrage ou une mise à jour du serveur, les groupes sont reconstruits automatiquement.",
    ])),
    card("Partage en groupe", list([
      "Sur la même map, crédits, XP et honneur des NPC sont partagés équitablement.",
      "Pas de partage des cargo-box, des récompenses de quête, ni en Galaxy Gate.",
      "Low : récompense finale partagée entre les participants. QZ : récompense complète pour chacun.",
      "Seul le vrai tueur compte dans les statistiques NPC & Grades.",
    ])),
    card("Amis, clan, chat", list([
      "Les demandes d'amis restent jusqu'à acceptation ou refus ; la fenêtre montre qui est en ligne.",
      "Être ami ne partage jamais les récompenses.",
      "Le clan affiche son tag à côté de ton pseudo.",
      "Le chat permet de discuter avec les autres pilotes connectés.",
      "Clique sur le pseudo d'un pilote dans le chat : Chuchoter, Ajouter en ami, Inviter dans le groupe, Bloquer ou Signaler.",
      "Quand un pilote écrit ton pseudo, la ligne est surlignée en jaune. Chat fermé, une notification te prévient.",
    ])),
    card("Signaler un joueur", list([
      "Onglet Signaler de la fenêtre Amis, bouton drapeau sur chaque ami, drapeau au survol d'un message du chat, ou bouton Signaler de la fenêtre Cible quand tu cibles un joueur.",
      "Motif obligatoire, commentaire facultatif. Le joueur signalé n'est pas prévenu.",
      "Chaque signalement est examiné par l'équipe : rien n'est sanctionné automatiquement.",
    ])),
    card("Classements", list([
      "Général, expérience, honneur, grade.",
      "NPC & Grades : tes destructions et le calcul de tes points de grade.",
    ])),
    card("Compte et firme", list([
      "Paramètres → Compte : pseudo, email, mot de passe, nom du P.E.T.",
      "Les changements de pseudo, d'email et de mot de passe sont protégés (confirmation par email, délai de sécurité).",
      `Changer de firme coûte ${gold("50 M")} de crédits + ${gold("50 %")} de l'honneur et annule tes quêtes.`,
      "Déconnexion et redémarrage depuis l'icône Session du dock.",
    ]), { span: true }),
  ];
}

function pageFaq() {
  const qa = (q, a) => card(q, a);
  return [
    qa("Je n'inflige aucun dégât", list(["Cible verrouillée ?", "Tir activé ?", "À portée ?", "Zone sûre ou NPC protégé ?", "Munition en stock ?"])),
    qa("Je meurs en boucle", list(["Redescends d'une map.", "Charge Duranium / Promerium sur le bouclier.", "Repars avec le bouclier plein.", "Garde une config 2 de fuite et utilise ISH / IEM."])),
    qa("Ma soute est pleine", list(["Vends au comptoir ou raffine.", "Active la vente automatique dans l'onglet Soute du BOT.", "Le gear Cargo Trader vend hors base."])),
    qa("Je ne peux pas entrer sur une map", list(["Vérifie le niveau requis (onglet Maps).", "Les gates demandent d'être construites (onglet Galaxy Gates)."])),
    qa("Je ne peux pas entrer dans la Low ou la QZ", list(["Il faut être en groupe de 3 à 10 joueurs.", "QZ : 30 alliages hybrides par entrée.", "Après la fin d'un raid, ressors puis reviens pour en relancer un."])),
    qa("Une fenêtre a disparu", list(["Rouvre-la depuis le dock.", "La touche Masquer / restaurer ré-affiche tout.", "Paramètres → Réinitialiser les fenêtres."])),
    qa("Le BOT ne fait rien", list(["Au moins un NPC coché (mode Kill) ?", "La map de travail est-elle accessible ?", "La soute est-elle pleine sans vente auto ?", "Le P.E.T a-t-il du carburant ?"])),
    qa("Le jeu rame", list(["Paramètres : baisse la qualité graphique ou désactive des effets.", "Ferme les fenêtres inutiles."])),
    qa("Le son est trop fort", list(["Paramètres → Son : volume général + volume par effet."])),
    qa("Comment rendre mes lasers plus forts ?", list([`Fenêtre Amélioration : +${UPGRADE_PCT_PER_LEVEL} % par niveau jusqu'à lvl.${UPGRADE_MAX_LEVEL}.`, "Modules de vaisseau (fenêtre Modules), formations, boosters DMG et arbre pilote.", "Canon à particules : un rayon en plus sur 25 % de tes tirs."])),
    qa("Je vois trop peu de la map", list(["Paramètres → Disposition → Zoom du jeu : descends jusqu'à 60 %.", "L'extra Radar + / CPU Radar agrandit la portée de détection."])),
    qa("Ma booty box ne s'ouvre pas", list(["As-tu la clé de sa couleur (inventaire) ?", "Reste immobile 5 s dessus : bouger annule et relance le compte.", "Une seule couleur par jour : la box du jour change à minuit (heure de Paris)."])),
    qa("Le jeu n'est pas dans ma langue", list(["Paramètres → Langue : 21 langues disponibles."])),
    qa("J'ai manqué un jour de récompense quotidienne", list(["La récompense d'un jour manqué est perdue : elle ne se rattrape pas.", "Les autres jours de la semaine restent à prendre.", "Le jour change à minuit (heure de Paris) ; les récompenses changent chaque lundi."])),
    qa("Un joueur triche ou m'insulte", list(["Signale-le : fenêtre Amis → Signaler, drapeau du chat ou bouton Signaler de la fenêtre Cible.", "Choisis le motif et décris ce qui s'est passé."])),
  ];
}

const PAGES = [
  { id: "demarrage", label: "Démarrage", build: pageDemarrage },
  { id: "commandes", label: "Commandes", build: pageCommandes },
  { id: "vaisseaux", label: "Vaisseaux", build: pageVaisseaux },
  { id: "drones", label: "Drones & formations", build: pageDrones },
  { id: "equipement", label: "Équipement", build: pageEquipement },
  { id: "munitions", label: "Munitions", build: pageMunitions },
  { id: "combat", label: "Combat", build: pageCombat },
  { id: "npc", label: "NPC", build: pageNpc },
  { id: "maps", label: "Maps", build: pageMaps },
  { id: "minerais", label: "Minerais & soute", build: pageMinerais },
  { id: "box", label: "Bonus Box", build: pageBox },
  { id: "quetes", label: "Quêtes & passe", build: pageQuetes },
  { id: "progression", label: "Progression", build: pageProgression },
  { id: "galaxy", label: "Galaxy Gates", build: pageGates },
  { id: "raids", label: "Raids Low & QZ", build: pageRaids },
  { id: "evenements", label: "Événements", build: pageEvenements },
  { id: "pet", label: "P.E.T", build: pagePet },
  { id: "boosters", label: "Boosters", build: pageBoosters },
  { id: "economie", label: "Économie", build: pageEconomie },
  { id: "bot", label: "BOT", build: pageBot },
  { id: "social", label: "Social & compte", build: pageSocial },
  { id: "faq", label: "FAQ", build: pageFaq },
];

// ---------- Câblage ----------
export function wireWikiWindow(ctx = {}) {
  const root = document.getElementById("wikiWindow");
  if (!root || root.__wikiWired) return;
  root.__wikiWired = true;

  const tabsEl = root.querySelector("#wikiTabs");
  const pagesEl = root.querySelector("#wikiPages");
  const search = root.querySelector("#wikiSearch");
  const count = root.querySelector("#wikiCount");
  let current = "demarrage";
  let built = false;
  let npcEntries = null;

  function safe(build) {
    try { return build(ctx).join(""); } catch (error) {
      console.warn("[Wiki] page impossible à générer", error);
      return card("Page indisponible", "<p>Cette page n'a pas pu être générée.</p>", { span: true });
    }
  }

  function build() {
    if (built) return;
    built = true;
    tabsEl.innerHTML = PAGES.map((p) => `<button class="wikiTab${p.id === current ? " active" : ""}" data-wiki-tab="${p.id}" type="button"><span>${esc(p.label)}</span><em class="wikiHits"></em></button>`).join("");
    pagesEl.innerHTML = PAGES.map((p) => `<div class="wikiPage${p.id === current ? " active" : ""}" data-wiki-page="${p.id}">${safe(p.build)}</div>`).join("");
    tabsEl.querySelectorAll("[data-wiki-tab]").forEach((tab) => tab.addEventListener("click", () => showTab(tab.dataset.wikiTab)));
    watchSelects(root, { maxHeight: 308 });
    wireNpc();
    wireGates();
    applySearch();
  }

  function showTab(name) {
    current = name;
    for (const tab of tabsEl.querySelectorAll("[data-wiki-tab]")) tab.classList.toggle("active", tab.dataset.wikiTab === name);
    for (const page of pagesEl.querySelectorAll("[data-wiki-page]")) page.classList.toggle("active", page.dataset.wikiPage === name);
    pagesEl.scrollTop = 0;
  }

  // Recherche : filtre les cartes et les lignes de tableaux de toutes les pages.
  function applySearch() {
    if (!built) return;
    const query = (search?.value || "").trim().toLowerCase();
    let hits = 0;
    let firstHit = null;
    for (const page of pagesEl.querySelectorAll("[data-wiki-page]")) {
      let pageHits = 0;
      for (const cardEl of page.querySelectorAll(".wikiCard")) {
        if (!query) {
          cardEl.hidden = false;
          cardEl.querySelectorAll("tbody tr").forEach((tr) => { tr.hidden = false; });
          continue;
        }
        const titleHit = cardEl.querySelector(".wikiCardTitle").textContent.toLowerCase().includes(query);
        const rows = [...cardEl.querySelectorAll("tbody tr")];
        let rowHits = 0;
        for (const tr of rows) {
          const hit = titleHit || tr.textContent.toLowerCase().includes(query);
          tr.hidden = !hit;
          if (hit) rowHits += 1;
        }
        const textOnly = [...cardEl.querySelector(".wikiText").childNodes].filter((n) => !(n.classList?.contains("wikiTableWrap"))).map((n) => n.textContent).join(" ");
        const textHit = textOnly.toLowerCase().includes(query);
        const visible = titleHit || textHit || rowHits > 0;
        cardEl.hidden = !visible;
        if (visible) pageHits += titleHit || textHit ? Math.max(1, rowHits) : rowHits;
      }
      const tab = tabsEl.querySelector(`[data-wiki-tab="${page.dataset.wikiPage}"]`);
      const badge = tab?.querySelector(".wikiHits");
      if (badge) badge.textContent = query && pageHits ? String(pageHits) : "";
      tab?.classList.toggle("wikiNoHit", !!query && !pageHits);
      if (query && pageHits && !firstHit) firstHit = page.dataset.wikiPage;
      hits += pageHits;
    }
    if (count) count.textContent = query ? `${hits} résultat${hits > 1 ? "s" : ""}` : `${PAGES.length} rubriques`;
    const active = pagesEl.querySelector(`[data-wiki-page="${current}"]`);
    if (query && firstHit && active && ![...active.querySelectorAll(".wikiCard")].some((c) => !c.hidden)) showTab(firstHit);
  }

  // Bestiaire : NPC présents sur les maps et dans les gates (hors événement).
  function renderNpc() {
    const host = root.querySelector("#wikiNpcTable");
    if (!host || !npcEntries) return;
    const filter = root.querySelector("#wikiNpcFilter")?.value || "";
    const shown = npcEntries.filter((e) => !filter || e.maps.some((m) => botMapGroupKey(m) === filter));
    host.innerHTML = npcTableHtml(shown);
    const c = root.querySelector("#wikiNpcCount");
    if (c) c.textContent = `${shown.length} NPC`;
    applySearch();
  }
  function wireNpc() {
    const select = root.querySelector("#wikiNpcFilter");
    select?.addEventListener("change", renderNpc);
    loadNpcLocationIndex().then((locations) => {
      npcEntries = Object.entries(locations || {})
        .filter(([type, maps]) => NPC_TYPES[type] && maps?.length && halloweenRoleOf(type) == null)
        .map(([type, maps]) => ({ type, maps }))
        .map((e) => ({ ...e, group: e.maps.map(botMapGroupKey).sort(compareBotMapGroups)[0] }))
        // Par map (X-1 d'abord, gates à la fin), puis du plus faible au plus fort.
        .sort((a, b) => compareBotMapGroups(a.group, b.group) || (NPC_TYPES[a.type].hp || 0) - (NPC_TYPES[b.type].hp || 0) || npcName(a.type).localeCompare(npcName(b.type), "fr"));
      const groups = [...new Set(npcEntries.flatMap((e) => e.maps.map(botMapGroupKey)))].sort(compareBotMapGroups);
      if (select) select.innerHTML = `<option value="">Toutes les maps</option>${groups.map((g) => `<option value="${esc(g)}">${esc(botMapGroupLabel(g))}</option>`).join("")}`;
      renderNpc();
    }).catch((error) => {
      console.warn("[Wiki] bestiaire indisponible", error);
      const host = root.querySelector("#wikiNpcTable");
      if (host) host.innerHTML = `<p class="wikiMuted">Bestiaire indisponible.</p>`;
    });
  }

  // Vagues d'une gate : composition vague par vague, lue dans MAPS/<gate>/WAVES.js.
  async function renderGate() {
    const host = root.querySelector("#wikiGateWaves");
    const id = root.querySelector("#wikiGateFilter")?.value;
    if (!host || !id) return;
    try {
      const module = await import(`../MAPS/${GATE_WAVE_DIRS[id]}/WAVES.js`);
      const rows = (module.WAVE_PLANS || []).map((wave, index) => (index && wave?.length
        ? [gold(index), wave.map((s) => `${s.count ? `${num(s.count)} × ` : ""}${esc(npcName(s.type))}`).join(", ")]
        : null)).filter(Boolean);
      host.innerHTML = rows.length ? table(["Vague", "NPC"], rows) : `<p class="wikiMuted">Vagues générées en continu.</p>`;
    } catch (error) {
      console.warn("[Wiki] vagues indisponibles", error);
      host.innerHTML = `<p class="wikiMuted">Vagues indisponibles.</p>`;
    }
    applySearch();
  }
  function wireGates() {
    root.querySelector("#wikiGateFilter")?.addEventListener("change", renderGate);
    renderGate();
  }

  // Image introuvable : on tente le secours, sinon on la masque (pas de carré cassé).
  pagesEl.addEventListener("error", (event) => {
    const el = event.target;
    if (!(el instanceof HTMLImageElement)) return;
    const fallback = el.dataset.fallback;
    if (fallback && el.getAttribute("src") !== fallback) { el.src = fallback; return; }
    el.style.visibility = "hidden";
  }, true);
  search?.addEventListener("input", applySearch);
  window.addEventListener("orbit:window-restoring", (event) => {
    if (event.detail?.id !== "wikiWindow") return;
    build();
    // Les raccourcis ont pu changer dans les paramètres.
    const page = pagesEl.querySelector('[data-wiki-page="commandes"]');
    if (page) { page.innerHTML = safe(pageCommandes); applySearch(); }
  });
  window.addEventListener("orbit:window-restored", (event) => {
    if (event.detail?.id === "wikiWindow") search?.focus?.();
  });
  // Construit en arrière-plan si la fenêtre n'a pas encore été ouverte.
  setTimeout(build, 4000);
}
