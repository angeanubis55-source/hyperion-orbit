"use strict";

export const DEFAULT_MAP_ID = "1-1";

export const MAP_LOADERS = Object.freeze({
  alpha: () => import("../../MAPS/ALPHA_MAP/GATE.js"),
  beta: () => import("../../MAPS/BETA_MAP/GATE.js"),
  gamma: () => import("../../MAPS/GAMMA_MAP/GATE.js"),
  delta: () => import("../../MAPS/DELTA_MAP/GATE.js"),
  epsilon: () => import("../../MAPS/EPSILON_MAP/GATE.js"),
  zeta: () => import("../../MAPS/ZETA_MAP/GATE.js"),
  kappa: () => import("../../MAPS/KAPPA_MAP/GATE.js"),
  lambda: () => import("../../MAPS/LAMBDA_MAP/GATE.js"),
  omicron: () => import("../../MAPS/OMICRON_MAP/GATE.js"),
  kronos: () => import("../../MAPS/KRONOS_MAP/GATE.js"),
  awakened: () => import("../../MAPS/AWAKENED_MAP/GATE.js"),
  eternal: () => import("../../MAPS/ETERNAL_MAP/GATE.js"),
  winter: () => import("../../MAPS/WINTER_MAP/MAP.js"),
  fireworks: () => import("../../MAPS/FIREWORKS_MAP/MAP.js"),
  low: () => import("../../MAPS/LOW_MAP/MAP.js"),
  qz: () => import("../../MAPS/BLIGHTED_MAP/MAP.js"),
  hades: () => import("../../MAPS/HADES_MAP/MAP.js"),
  "1-1": () => import("../../MAPS/1-1/MAP.js"),
  "1-2": () => import("../../MAPS/1-2/MAP.js"),
  "1-3": () => import("../../MAPS/1-3/MAP.js"),
  "1-4": () => import("../../MAPS/1-4/MAP.js"),
  "1-5": () => import("../../MAPS/1-5/MAP.js"),
  "1-6": () => import("../../MAPS/1-6/MAP.js"),
  "1-7": () => import("../../MAPS/1-7/MAP.js"),
  "1-8": () => import("../../MAPS/1-8/MAP.js"),
  "1-BL": () => import("../../MAPS/1-BL/MAP.js"),
  "4-1": () => import("../../MAPS/4-1/MAP.js"),
  "2-1": () => import("../../MAPS/2-1/MAP.js"),
  "2-2": () => import("../../MAPS/2-2/MAP.js"),
  "2-3": () => import("../../MAPS/2-3/MAP.js"),
  "2-4": () => import("../../MAPS/2-4/MAP.js"),
  "2-5": () => import("../../MAPS/2-5/MAP.js"),
  "2-6": () => import("../../MAPS/2-6/MAP.js"),
  "2-7": () => import("../../MAPS/2-7/MAP.js"),
  "2-8": () => import("../../MAPS/2-8/MAP.js"),
  "2-BL": () => import("../../MAPS/2-BL/MAP.js"),
  "4-2": () => import("../../MAPS/4-2/MAP.js"),
  "3-1": () => import("../../MAPS/3-1/MAP.js"),
  "3-2": () => import("../../MAPS/3-2/MAP.js"),
  "3-3": () => import("../../MAPS/3-3/MAP.js"),
  "3-4": () => import("../../MAPS/3-4/MAP.js"),
  "3-5": () => import("../../MAPS/3-5/MAP.js"),
  "3-6": () => import("../../MAPS/3-6/MAP.js"),
  "3-7": () => import("../../MAPS/3-7/MAP.js"),
  "3-8": () => import("../../MAPS/3-8/MAP.js"),
  "3-BL": () => import("../../MAPS/3-BL/MAP.js"),
  "X-BL": () => import("../../MAPS/X-BL/MAP.js"),
  "4-0": () => import("../../MAPS/4-0/MAP.js"),
  "4-3": () => import("../../MAPS/4-3/MAP.js"),
  "4-4": () => import("../../MAPS/4-4/MAP.js"),
  "4-5": () => import("../../MAPS/4-5/MAP.js"),
  "5-2": () => import("../../MAPS/5-2/MAP.js"),
  "MAUDITE": () => import("../../MAPS/MAUDITE/MAP.js"),
});

const MAP_IDS_BY_LOWERCASE = new Map(Object.keys(MAP_LOADERS).map(id => [id.toLowerCase(), id]));

// Seuls les noms réels existent (1-BL/2-BL/3-BL, 4-1/4-2/4-3/4-4...).
// Aucun alias : un id inconnu retombe sur la map par défaut.
export function normalizeMapId(value) {
  const id = String(value || "").trim().toLowerCase();
  if (id === "???") return "MAUDITE";
  return MAP_IDS_BY_LOWERCASE.get(id) || DEFAULT_MAP_ID;
}

export function getMapLoader(value) {
  return MAP_LOADERS[normalizeMapId(value)];
}
