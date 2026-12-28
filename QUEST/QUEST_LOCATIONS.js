"use strict";

import { MAP_LOADERS } from "../SRC/CORE/MAP_REGISTRY.js";
import { NPC_TYPES } from "../NPC/NPC_TYPES.js";

const GATE_MAPS = new Set(["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "winter"]);
// Instances sans NPC ni portail (aucun SPAWNS.js) : jamais indexées.
const NO_SPAWN_MAPS = new Set(["fireworks"]);
// Alias mapId -> dossier (la Low partagée vit dans MAPS/LOW_MAP).
const MAP_DIRS = Object.freeze({ low: "LOW_MAP", qz: "BLIGHTED_MAP", hades: "HADES_MAP" });
// Vagues de chaque Galaxy Gate. Seules QZ et Eternal font aussi apparaître
// leur DEFAULT_WAVE_TYPE (les autres gates s'arrêtent après la dernière vague).
export const GATE_WAVE_DIRS = Object.freeze({
  alpha: "ALPHA_MAP", beta: "BETA_MAP", gamma: "GAMMA_MAP", delta: "DELTA_MAP",
  epsilon: "EPSILON_MAP", zeta: "ZETA_MAP", kappa: "KAPPA_MAP", lambda: "LAMBDA_MAP", omicron: "OMICRON_MAP",
  kronos: "KRONOS_MAP", awakened: "AWAKENED_MAP", eternal: "ETERNAL_MAP",
});
const GATES_WITH_DEFAULT_WAVE = new Set(["eternal"]);
const WORLD_SAMPLE = Object.freeze({ w: 24000, h: 14000 });

export async function loadNpcLocationIndex() {
  const locations = {};
  const mapIds = Object.keys(MAP_LOADERS).filter(mapId => !GATE_MAPS.has(mapId) && !NO_SPAWN_MAPS.has(mapId));
  await Promise.all(mapIds.map(async mapId => {
    try {
      const module = await import(`../MAPS/${MAP_DIRS[mapId] || mapId}/SPAWNS.js`);
      if (typeof module.getZoneSpawns !== "function") return;
      const types = new Set();
      for (const spawn of module.getZoneSpawns(WORLD_SAMPLE) || []) {
        if (spawn?.type) types.add(String(spawn.type));
      }
      for (const type of types) {
        if (!locations[type]) locations[type] = [];
        locations[type].push(mapId);
      }
    } catch (error) {
      console.warn(`[Quêtes] Indexation impossible pour la carte ${mapId}`, error);
    }
  }));
  await Promise.all(Object.entries(GATE_WAVE_DIRS).map(async ([gateId, dir]) => {
    try {
      const module = await import(`../MAPS/${dir}/WAVES.js`);
      const types = new Set(GATES_WITH_DEFAULT_WAVE.has(gateId) ? [module.DEFAULT_WAVE_TYPE] : []);
      for (const wave of module.WAVE_PLANS || []) {
        for (const spawn of wave || []) if (spawn?.type) types.add(String(spawn.type));
      }
      for (const type of types) {
        if (!type) continue;
        if (!locations[type]) locations[type] = [];
        locations[type].push(`Gate ${gateId.toUpperCase()}`);
      }
    } catch (error) {
      console.warn(`[Quêtes] Indexation impossible pour la Gate ${gateId}`, error);
    }
  }));
  // Les NPC invoqués à la mort d'un parent héritent de ses emplacements.
  let propagated = true;
  while (propagated) {
    propagated = false;
    for (const [parentType, definition] of Object.entries(NPC_TYPES)) {
      const parentMaps = locations[parentType];
      if (!parentMaps?.length) continue;
      for (const child of definition?.onKill?.spawn || []) {
        if (!child?.type) continue;
        const merged = [...new Set([...(locations[child.type] || []), ...parentMaps])];
        if (merged.length !== (locations[child.type]?.length || 0)) {
          locations[child.type] = merged;
          propagated = true;
        }
      }
    }
  }
  for (const maps of Object.values(locations)) maps.sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  return locations;
}

// Graphe des portails entre maps zone : { "1-1": ["1-2", ...], ... }.
// Sert au BOT pour voyager physiquement de portail en portail (BFS),
// sans téléportation. Les Galaxy Gates (alpha/beta/...) sont exclues :
// elles demandent une GG construite (placement sur la map automatique).
export async function loadPortalIndex() {
  const index = {};
  const mapIds = Object.keys(MAP_LOADERS).filter(mapId => !GATE_MAPS.has(mapId) && !NO_SPAWN_MAPS.has(mapId));
  await Promise.all(mapIds.map(async mapId => {
    try {
      const module = await import(`../MAPS/${MAP_DIRS[mapId] || mapId}/SPAWNS.js`);
      if (typeof module.getZonePortals !== "function") return;
      const dests = new Set();
      for (const portal of module.getZonePortals(WORLD_SAMPLE) || []) {
        // hidden = marqueur d'arrivée d'un aller simple (ex. 4-4 <- 5-2) :
        // jamais un départ, donc jamais une liaison pour le voyage physique.
        if (!portal || portal.hidden === true) continue;
        // Portail aléatoire (4-0) : aucune destination fixe à parcourir.
        if (portal.randomDest === true) continue;
        const to = String(portal?.toMap || "").toLowerCase();
        if (!to || GATE_MAPS.has(to)) continue;
        dests.add(to);
      }
      index[String(mapId).toLowerCase()] = [...dests].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
    } catch (error) {
      console.warn(`[Portails] Indexation impossible pour la carte ${mapId}`, error);
    }
  }));
  return index;
}
