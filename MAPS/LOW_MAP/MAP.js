import { startOrbitGame } from "../../SRC/CORE/ORBIT_ENGINE.js";
import { createImageLoader } from "../../SRC/CORE/IMAGE_LOADER.js";
import { createSFX } from "../../SRC/CORE/SFX.js";
import { getZoneSpawns, getZonePortals, getZoneSafeModules, getZoneWalls, LOW_LAYOUT, LOW_GATE_WALLS } from "./SPAWNS.js";

import { WORLD } from "./WORLD.js";

import { SHIP_PACKS } from "../../SHIP/SHIP_PACKS.js";
import { AMMO, PLAYER_BULLET_SPRITES } from "../../COMBAT/AMMO_TYPES.js";
import { NPC_TYPES } from "../../NPC/NPC_TYPES.js";
import { LOCK_SPR, PORTAL_IDLE_SPR, PORTAL_OPEN_SPR } from "../../UI/UI_SPRITES.js";

export function init() {
  startOrbitGame({
    WORLD,

    // gate system inutilisé en zone (étapes pilotées par SCRIPTS/LOW_RAID.js)
    getWavePlan: () => ({ spawns: [] }),
    DEFAULT_WAVE_TYPE: "dummy",

    SHIP_PACKS,
    AMMO,
    PLAYER_BULLET_SPRITES,
    NPC_TYPES,

    LOCK_SPR,
    PORTAL_IDLE_SPR,
    PORTAL_OPEN_SPR,

    createImageLoader,
    createSFX,

    rules: {
      mode: "zone",
      mapLabel: "LOW",
      raidLow: true,
      // Mort = réparation à la base uniquement (l'entrée, zone sûre).
      baseRespawnOnly: true,
      getZoneSpawns,
      getZonePortals,
      getZoneSafeModules,
      // Zones rouges : murs infranchissables pour les joueurs (NPC libres).
      getZoneWalls,
      // Points, relais, base QG : affichage et soin côté client.
      lowLayout: LOW_LAYOUT,
      // Barrière autour de l'entrée, retirée au départ du raid.
      lowGateWalls: LOW_GATE_WALLS,
    },
  });
}
