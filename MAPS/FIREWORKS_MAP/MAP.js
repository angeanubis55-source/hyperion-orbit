import { startOrbitGame } from "../../SRC/CORE/ORBIT_ENGINE.js";
import { createImageLoader } from "../../SRC/CORE/IMAGE_LOADER.js";
import { createSFX } from "../../SRC/CORE/SFX.js";

import { WORLD } from "./WORLD.js";

import { SHIP_PACKS } from "../../SHIP/SHIP_PACKS.js";
import { AMMO, PLAYER_BULLET_SPRITES } from "../../COMBAT/AMMO_TYPES.js";
import { NPC_TYPES } from "../../NPC/NPC_TYPES.js";
import { LOCK_SPR, PORTAL_IDLE_SPR, PORTAL_OPEN_SPR } from "../../UI/UI_SPRITES.js";

// Spectacle de feux d'artifice : instance solo (comme une GG), sans NPC.
// Le joueur ne bouge pas et son vaisseau est masqué ; le spectacle est
// joué par le moteur (fireworksShow), puis retour automatique à la base.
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
      mapLabel: "Feux d'artifice",
      mode: "gate",
      fireworksShow: true,
      // Espace noir pur : aucun fond, les feux ressortent mieux.
      noBackground: true,
    },
  });
}
