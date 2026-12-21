import { startOrbitGame } from "../../SRC/CORE/ORBIT_ENGINE.js";
import { createImageLoader } from "../../SRC/CORE/IMAGE_LOADER.js";
import { createSFX } from "../../SRC/CORE/SFX.js";
import { getZoneSpawns, getZonePortals, getZoneSafeModules, getZoneWalls, HADES_LAYOUT, HADES_GATE_WALLS } from "./SPAWNS.js";

import { WORLD } from "./WORLD.js";

import { SHIP_PACKS } from "../../SHIP/SHIP_PACKS.js";
import { AMMO, PLAYER_BULLET_SPRITES } from "../../COMBAT/AMMO_TYPES.js";
import { NPC_TYPES } from "../../NPC/NPC_TYPES.js";
import { LOCK_SPR, PORTAL_IDLE_SPR, PORTAL_OPEN_SPR } from "../../UI/UI_SPRITES.js";

// Galaxy Gate Hades : GG à construire (roue isolée), jouée en raid de
// groupe (3 à 10) sur le modèle de la Low / QZ — instance par groupe, sas
// d'entrée, 12 vagues pilotées par SCRIPTS/HADES_RAID.js.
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
      mapLabel: "HADES",
      // Même moteur client que la Low / QZ (attente, compte à rebours, fin).
      raidLow: true,
      // Mort = retour à la base mère (X-1), comme une GG classique.
      baseRespawnOnly: true,
      getZoneSpawns,
      getZonePortals,
      getZoneSafeModules,
      getZoneWalls,
      lowLayout: HADES_LAYOUT,
      lowGateWalls: HADES_GATE_WALLS,
    },
  });
}
