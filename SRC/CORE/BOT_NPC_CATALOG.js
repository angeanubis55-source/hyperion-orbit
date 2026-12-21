"use strict";

// Liste FIXE des NPC de la fenêtre BOT (onglet NPC).
//
// - Source : les spawns statiques des maps (index des quêtes, voir
//   QUEST/QUEST_LOCATIONS.js) : on sait déjà quels NPC vivent sur quelle map.
//   Rien n'est ajouté parce qu'on l'a croisé en jeu.
// - Jamais les JPC (faux joueurs, types créés à la volée).
// - NPC d'événement : listés UNIQUEMENT pendant l'événement, puis retirés
//   tout seuls. Nouvel événement = une entrée dans BOT_EVENT_NPCS.
// - Maps regroupées par secteur : 1-1 / 2-1 / 3-1 = X-1, etc.
//
// Pur (aucun DOM) : testable sous Node.

import {
  HALLOWEEN_VARIANT_SPECS,
  halloweenRoleOf,
  halloweenVariantKey,
  activeSeasonalEvent,
} from "../../NPC/NPC_HALLOWEEN.js";
import {
  WINTER_MAPS,
  WINTER_SPAWN_GROUPS,
  WINTER_TYPES,
  isWinterEventActive,
} from "../../NPC/NPC_WINTER.js";
import { WINTER_CONVOY_BOSS_MINION_TYPE, WINTER_CONVOY_BOSS_TYPE, WINTER_CONVOY_WAVE_TYPES } from "./WINTER_CONVOY.js";

// Icy des (Super) Ice Meteoroid (variante <=< Icy >=>, minions façon Cubikon).
export const WINTER_ICY_TYPE = "npc_Meteoroid_Icy";

// Lignes d'un event saisonnier (Halloween / Hiver Éternel) : une par rôle.
function seasonalRows(season, names) {
  return names.map(({ role, name }) => {
    const specs = HALLOWEEN_VARIANT_SPECS.filter((spec) => spec.role === role && (spec.season || "halloween") === season);
    return {
      key: `event:${season}:${role}`,
      name,
      types: specs.map((spec) => halloweenVariantKey(spec.mapId, role, season)).filter(Boolean),
      maps: [...new Set(specs.map((spec) => spec.mapId))],
    };
  });
}

// Événements : chaque ligne regroupe toutes les variantes d'un même NPC.
export const BOT_EVENT_NPCS = Object.freeze([
  Object.freeze({
    id: "halloween",
    label: "Halloween",
    isActive: (now) => activeSeasonalEvent(now) === "halloween",
    rows: () => seasonalRows("halloween", [
      { role: "normal", name: "-=[ Curcubitor ]=-" },
      { role: "boss", name: "..::{ Boss Curcubitor }::.." },
    ]),
  }),
  // Hiver Éternel (21/12 -> 03/01) : Snowborns / Frostfathers, mêmes maps.
  Object.freeze({
    id: "xmas",
    label: "Hiver Éternel",
    isActive: (now) => activeSeasonalEvent(now) === "xmas",
    rows: () => seasonalRows("xmas", [
      { role: "normal", name: "-=[ Snowborn ]=-" },
      { role: "boss", name: "-=[ Frostfather ]=-" },
    ]),
  }),
  // Saison d'hiver (02/11 -> 31/01) : Ice Meteoroid, Super Ice Meteoroid
  // et leurs Icy, sur les paires de maps de NPC_WINTER.
  Object.freeze({
    id: "winter",
    label: "Hiver",
    isActive: (now) => isWinterEventActive(now),
    rows: () => [
      ...WINTER_TYPES.map((type) => ({
        key: `event:winter:${type}`,
        name: type === "npc_Super_Ice_Meteoroid" ? "<=< Super Ice Meteoroid >=>" : "<=< Ice Meteoroid >=>",
        types: [type],
        maps: WINTER_SPAWN_GROUPS.filter((g) => g.type === type).flatMap((g) => g.maps),
      })),
      { key: `event:winter:${WINTER_ICY_TYPE}`, name: "<=< Icy >=>", types: [WINTER_ICY_TYPE], maps: [...WINTER_MAPS] },
    ],
  }),
  // GG d'hiver (map "winter") : attaquants du convoi, un par type de vague.
  Object.freeze({
    id: "winter_gg",
    label: "GG d'hiver",
    isActive: (now) => isWinterEventActive(now),
    rows: ({ npcTypes = {} } = {}) => [...WINTER_CONVOY_WAVE_TYPES.map(([type]) => type), WINTER_CONVOY_BOSS_TYPE, WINTER_CONVOY_BOSS_MINION_TYPE].map((type) => ({
      key: `event:winter_gg:${type}`,
      name: String(npcTypes?.[type]?.name || type),
      types: [type],
      maps: ["winter"],
    })),
  }),
]);

// Types d'événement : jamais listés depuis les maps (ils n'y sont pas, mais
// une base d'event qui y traînerait ne doit pas rester après l'event).
function isEventType(type) {
  if (WINTER_TYPES.includes(String(type)) || String(type) === WINTER_ICY_TYPE) return true;
  if (/^npc_Convoy_/.test(String(type))) return true;
  try { return halloweenRoleOf(type) != null; } catch { return false; }
}

const SECTOR_RE = /^[123]-([1-8]|bl)$/;

// Ordre officiel des Galaxy Gates (filtre "Galaxy Gates Alpha"...).
const GATE_ORDER = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "qz", "hades"];
const GATE_NAMES = { qz: "QZ", eternal: "Nosta" };

// Groupe de filtre d'une map : "x-1".."x-8", "x-bl", "gg:<gate>",
// sinon la map elle-même ("4-1", "5-2", "maudite"...).
export function botMapGroupKey(mapId) {
  const id = String(mapId || "").trim();
  const gate = id.match(/^gate\s+(.+)$/i);
  if (gate) return `gg:${gate[1].trim().toLowerCase()}`;
  // GG Hades : map de raid "hades", rangée avec les Galaxy Gates.
  if (id.toLowerCase() === "hades") return "gg:hades";
  const m = id.toLowerCase().match(SECTOR_RE);
  if (m) return `x-${m[1]}`;
  return id.toLowerCase();
}

export function botMapGroupLabel(key) {
  const k = String(key || "");
  if (k.startsWith("gg:")) {
    const id = k.slice(3);
    return `Galaxy Gates ${GATE_NAMES[id] || id.charAt(0).toUpperCase() + id.slice(1)}`;
  }
  if (k === "event") return "Événement en cours";
  if (k === "winter") return "GG d'hiver";
  return k.toUpperCase();
}

// Ordre d'affichage : X-1..X-8, X-BL, puis 4-x, 5-x, autres, Galaxy Gates (Alpha..QZ), GG d'hiver.
function groupRank(key) {
  const k = String(key);
  if (k === "event") return [0, 0, ""];
  let m = k.match(/^x-(\d)$/);
  if (m) return [1, Number(m[1]), ""];
  if (k === "x-bl") return [2, 0, ""];
  m = k.match(/^(\d)-(\d)$/);
  if (m) return [3, Number(m[1]) * 10 + Number(m[2]), ""];
  if (k.startsWith("gg:")) {
    const i = GATE_ORDER.indexOf(k.slice(3));
    return [9, i < 0 ? GATE_ORDER.length : i, k];
  }
  if (k === "winter") return [10, 0, k];
  return [5, 0, k];
}
export function compareBotMapGroups(a, b) {
  const ra = groupRank(a), rb = groupRank(b);
  return ra[0] - rb[0] || ra[1] - rb[1] || ra[2].localeCompare(rb[2], "fr");
}

// Libellé compact des maps d'un NPC : "1-1, 2-1, 3-1" -> "X-1".
export function botMapsLabel(maps) {
  const ids = [...new Set((maps || []).map((m) => String(m).trim()).filter(Boolean))];
  const lower = new Set(ids.map((m) => m.toLowerCase()));
  const used = new Set();
  const parts = [];
  // BL non regroupées : "X-BL" est désormais une vraie map (carrefour BL).
  for (const level of ["1", "2", "3", "4", "5", "6", "7", "8"]) {
    const trio = ["1", "2", "3"].map((s) => `${s}-${level}`);
    if (trio.every((m) => lower.has(m))) {
      parts.push(`X-${level.toUpperCase()}`);
      trio.forEach((m) => used.add(m));
    }
  }
  const rest = ids.filter((m) => !used.has(m.toLowerCase()));
  rest.sort((a, b) => compareBotMapGroups(botMapGroupKey(a), botMapGroupKey(b)) || a.localeCompare(b, "fr", { numeric: true }));
  return [...parts, ...rest.map((m) => (/^gate\s/i.test(m) ? m.replace(/^gate\s+/i, "GG ") : m.toLowerCase() === "winter" ? "GG d'hiver" : m.toUpperCase()))].join(", ");
}

function cleanName(name) {
  return String(name || "").replace(/^[-=\[\s.:{<]+|[-=\]\s.:}>]+$/g, "").trim();
}

// Lignes de la liste : { key, name, types, maps, groups, event }.
export function buildBotNpcCatalog({ locations = {}, npcTypes = {}, now = new Date(), events = BOT_EVENT_NPCS } = {}) {
  const rows = [];
  for (const [type, maps] of Object.entries(locations || {})) {
    const def = npcTypes?.[type];
    if (!def || def.isJpcBot === true || isEventType(type)) continue;
    rows.push({ key: type, name: String(def.name || type), types: [type], maps: [...(maps || [])], event: null });
  }
  for (const event of events || []) {
    let active = false;
    try { active = event.isActive(now) === true; } catch { active = false; }
    if (!active) continue;
    for (const row of event.rows({ npcTypes }) || []) {
      if (!row?.types?.length) continue;
      rows.push({ key: row.key, name: row.name, types: [...row.types], maps: [...(row.maps || [])], event: event.label });
    }
  }
  for (const row of rows) {
    const groups = new Set(row.maps.map(botMapGroupKey));
    if (row.event) groups.add("event");
    row.groups = [...groups].sort(compareBotMapGroups);
  }
  rows.sort((a, b) => cleanName(a.name).localeCompare(cleanName(b.name), "fr") || a.key.localeCompare(b.key));
  return rows;
}

// Groupes de maps présents dans la liste (options du filtre).
export function botCatalogGroups(rows) {
  const set = new Set();
  for (const row of rows || []) for (const g of row.groups || []) set.add(g);
  return [...set].sort(compareBotMapGroups);
}
