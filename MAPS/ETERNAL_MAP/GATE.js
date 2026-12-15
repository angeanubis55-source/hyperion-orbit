import { startOrbitGame } from "../../SRC/CORE/ORBIT_ENGINE.js";
import { createImageLoader } from "../../SRC/CORE/IMAGE_LOADER.js";
import { createSFX } from "../../SRC/CORE/SFX.js";

import { WORLD } from "./WORLD.js";
import { getWavePlan, DEFAULT_WAVE_TYPE } from "./WAVES.js";

import { SHIP_PACKS } from "../../SHIP/SHIP_PACKS.js";
import { AMMO, PLAYER_BULLET_SPRITES } from "../../COMBAT/AMMO_TYPES.js";
import { NPC_TYPES } from "../../NPC/NPC_TYPES.js";
import { ETERNAL_INFINITE_MODE } from "../../SRC/CORE/GALAXY_GATES.js";
import { LOCK_SPR, PORTAL_IDLE_SPR, PORTAL_OPEN_SPR } from "../../UI/UI_SPRITES.js";

export function init() {
  startOrbitGame({
    WORLD,
    getWavePlan,
    DEFAULT_WAVE_TYPE,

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
      mapLabel: "GG Eternal",
      mode: "gate",
      // ✅ mode infini seulement : vagues enchaînées automatiquement (pas de
      // portails continuer/retour). En GG classique : portails comme la Beta.
      autoChainWaves: ETERNAL_INFINITE_MODE,
      // ✅ pas de fond de map (espace noir), même pendant les events.
      noBackground: true,
    },
  });
}
