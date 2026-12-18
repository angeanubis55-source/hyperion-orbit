import { startOrbitGame } from "../../SRC/CORE/ORBIT_ENGINE.js";
import { createImageLoader } from "../../SRC/CORE/IMAGE_LOADER.js";
import { createSFX } from "../../SRC/CORE/SFX.js";
import { getZoneSpawns, getZonePortals, getZoneSafeModules, getZoneWalls, QZ_LAYOUT, QZ_GATE_WALLS } from "./SPAWNS.js";

import { WORLD } from "./WORLD.js";

import { SHIP_PACKS } from "../../SHIP/SHIP_PACKS.js";
import { AMMO, PLAYER_BULLET_SPRITES } from "../../COMBAT/AMMO_TYPES.js";
import { NPC_TYPES } from "../../NPC/NPC_TYPES.js";
import { LOCK_SPR, PORTAL_IDLE_SPR, PORTAL_OPEN_SPR } from "../../UI/UI_SPRITES.js";

// QZ : raid de groupe (3 à 10) sur le modèle de la Low — instance par
// groupe, sas d'entrée, phases pilotées par SCRIPTS/QZ_RAID.js.
export function init() {
  startOrbitGame({
    WORLD,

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
      mapLabel: "QZ",
      // Même moteur client que la Low (attente, compte à rebours, fin).
      raidLow: true,
      // Mort = retour à la base haute (X-8), comme l'ancienne QZ.
      baseRespawnOnly: true,
      respawnBase: "upper",
      getZoneSpawns,
      getZonePortals,
      getZoneSafeModules,
      getZoneWalls,
      lowLayout: QZ_LAYOUT,
      lowGateWalls: QZ_GATE_WALLS,
    },
  });
}
