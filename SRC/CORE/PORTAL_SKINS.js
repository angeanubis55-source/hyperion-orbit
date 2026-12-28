"use strict";

import { normalizeMapId } from "./MAP_REGISTRY.js";
import { isWinterEventActive } from "../../NPC/NPC_WINTER.js";

// ============================================================================
// FICHIER CENTRAL DES PORTAILS — seul endroit qui décrit les skins de portails.
// ============================================================================
// Règle : chaque portail affiche le skin de sa map de DESTINATION.
//   Ex : en 1-1 le portail vers 1-2 utilise NORMAUX/1-2,
//        et en 1-2 le retour vers 1-1 utilise NORMAUX/1-1.
// Les vieux PVP_PORTAL (rouge) et PORTAL_JUMP_RED ne sont PAS utilisés
// (ni référencés) : les maps battle 4-1..4-4 utilisent BATTLE/4-x.
// Tous les autres assets portails du jeu sont conservés et centralisés ici :
//   ASSETS/PORTAL/NORMAUX|BATTLE|BL|QZ, ALPHA|BETA|GAMMA|PIRATES_PORTAL,
//   STANDARD_PORTAL (fallback), PORTAL_JUMP (fx), PORTAL_JUMP_BUTTON.
// Maps sans skin dédié (low, 4-5 hors pirates, MAUDITE...) -> null,
// le moteur retombe sur STANDARD_PORTAL (conservé en fallback).
const SKIN_DIR_BY_MAP = (() => {
  const m = new Map();
  for (const id of [
    "1-1", "1-2", "1-3", "1-4", "1-5", "1-6", "1-7", "1-8",
    "2-1", "2-2", "2-3", "2-4", "2-5", "2-6", "2-7", "2-8",
    "3-1", "3-2", "3-3", "3-4", "3-5", "3-6", "3-7", "3-8",
  ]) m.set(id, `NORMAUX/${id}`);
  for (const id of ["4-0", "4-1", "4-2", "4-3", "4-4", "4-5"]) m.set(id, `BATTLE/${id}`);
  m.set("1-BL", "BL/1BL");
  m.set("2-BL", "BL/2BL");
  m.set("3-BL", "BL/3BL");
  m.set("qz", "QZ/QZ");
  return m;
})();

const JUMP_FX_BY_CATEGORY = Object.freeze({
  // Portails normaux : anim de saut du jeu (dossier PORTAL_JUMP conservé).
  NORMAUX: "ASSETS/PORTAL_JUMP/",
  BATTLE: "ASSETS/PORTAL/BATTLE/JUMP/",
  BL: "ASSETS/PORTAL/BL/JUMP/",
  QZ: "ASSETS/PORTAL/QZ/JUMP/",
});

// Skins des portails spéciaux (assets conservés, tailles d'origine du jeu).
// Branchés sur la destination : alpha/beta/gamma/delta/epsilon/zeta/kappa/lambda/kronos/awakened + pirates (5-2 <-> 4-5).
const SPECIAL_SKINS = Object.freeze({
  alpha: Object.freeze({
    idle: { src: "ASSETS/ALPHA_PORTAL/DESACTIVE.png", w: 500, h: 500, yOff: 0 },
    open: { src: "ASSETS/ALPHA_PORTAL/ACTIVE.png", w: 500, h: 500, yOff: 0 },
    jump: { src: "ASSETS/ALPHA_PORTAL/JUMP.png", w: 500, h: 500, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: null,
  }),
  beta: Object.freeze({
    idle: { src: "ASSETS/BETA_PORTAL/DESACTIVE.png", w: 437, h: 456, yOff: 0 },
    open: { src: "ASSETS/BETA_PORTAL/ACTIVE.png", w: 437, h: 456, yOff: 0 },
    jump: { src: "ASSETS/BETA_PORTAL/JUMP.png", w: 437, h: 456, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: null,
  }),
  gamma: Object.freeze({
    idle: { src: "ASSETS/GAMMA_PORTAL/DESACTIVE.png", w: 360, h: 421, yOff: 0 },
    open: { src: "ASSETS/GAMMA_PORTAL/ACTIVE.png", w: 360, h: 421, yOff: 0 },
    jump: { src: "ASSETS/GAMMA_PORTAL/JUMP.png", w: 360, h: 421, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: null,
  }),
  delta: Object.freeze({
    idle: { src: "ASSETS/DELTA_PORTAL/DESACTIVE.png", w: 400, h: 560, yOff: 0 },
    open: { src: "ASSETS/DELTA_PORTAL/ACTIVE.png", w: 400, h: 560, yOff: 0 },
    jump: { src: "ASSETS/DELTA_PORTAL/JUMP.png", w: 400, h: 560, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: null,
  }),
  epsilon: Object.freeze({
    idle: { src: "ASSETS/EPSILON_PORTAL/DESACTIVE.png", w: 406, h: 474, yOff: 0 },
    open: { src: "ASSETS/EPSILON_PORTAL/ACTIVE.png", w: 406, h: 474, yOff: 0 },
    jump: { src: "ASSETS/EPSILON_PORTAL/JUMP.png", w: 406, h: 474, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: "ASSETS/EPSILON_PORTAL/JUMP_FX/",
    jumpFxFrames: 12,
    jumpFxW: 250,
    jumpFxH: 250,
  }),
  // ✅ Zeta : DESACTIVE + ACTIVE = même image (normal), JUMP = frozen,
  // anim de saut = effect__00..17 (18 frames 300x300).
  zeta: Object.freeze({
    idle: { src: "ASSETS/ZETA_PORTAL/DESACTIVE.png", w: 498, h: 490, yOff: 0 },
    open: { src: "ASSETS/ZETA_PORTAL/ACTIVE.png", w: 498, h: 490, yOff: 0 },
    jump: { src: "ASSETS/ZETA_PORTAL/JUMP.png", w: 498, h: 490, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: "ASSETS/ZETA_PORTAL/JUMP_FX/",
    jumpFxFrames: 18,
    jumpFxW: 300,
    jumpFxH: 300,
  }),
  kappa: Object.freeze({
    idle: { src: "ASSETS/KAPPA_PORTAL/DESACTIVE.png", w: 407, h: 427, yOff: 0 },
    open: { src: "ASSETS/KAPPA_PORTAL/ACTIVE.png", w: 407, h: 427, yOff: 0 },
    jump: { src: "ASSETS/KAPPA_PORTAL/JUMP.png", w: 407, h: 427, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: null,
  }),
  // GG Hades : 3 états officiels (atlas portal_hades : normal / active / highlight).
  hades: Object.freeze({
    idle: { src: "ASSETS/HADES_PORTAL/DESACTIVE.png", w: 400, h: 400, yOff: 0 },
    open: { src: "ASSETS/HADES_PORTAL/ACTIVE.png", w: 400, h: 400, yOff: 0 },
    jump: { src: "ASSETS/HADES_PORTAL/JUMP.png", w: 400, h: 400, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: null,
  }),
  lambda: Object.freeze({
    idle: { src: "ASSETS/LAMBDA_PORTAL/DESACTIVE.png", w: 402, h: 401, yOff: 0 },
    open: { src: "ASSETS/LAMBDA_PORTAL/ACTIVE.png", w: 402, h: 401, yOff: 0 },
    jump: { src: "ASSETS/LAMBDA_PORTAL/JUMP.png", w: 402, h: 401, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: null,
  }),
  // GG Omicron : 3 états fournis (560x560).
  omicron: Object.freeze({
    idle: { src: "ASSETS/RESSOURCES_PORTAL/PORTAIL_RESSOURCES_DESACTIVE.png", w: 560, h: 560, yOff: 0 },
    open: { src: "ASSETS/RESSOURCES_PORTAL/PORTAIL_RESSOURCES_ACTIVE.png", w: 560, h: 560, yOff: 0 },
    jump: { src: "ASSETS/RESSOURCES_PORTAL/PORTAIL_RESSOURCES_JUMP.png", w: 560, h: 560, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: null,
  }),
  kronos: Object.freeze({
    idle: { src: "ASSETS/KRONOS_PORTAL/DESACTIVE.png?v=kronos-1", w: 410, h: 353, yOff: 0 },
    // ✅ les 3 états = image de base ; la couche open joue idle_01..06 en boucle.
    // (src = 1re frame, repli pour le code lisant open.src directement.)
    open: { src: "ASSETS/KRONOS_PORTAL/IDLE/1.png", path: "ASSETS/KRONOS_PORTAL/IDLE/", firstNumber: 1, ext: ".png", frames: 6, fps: 8, w: 410, h: 353, yOff: 0 },
    jump: { src: "ASSETS/KRONOS_PORTAL/JUMP.png?v=kronos-1", w: 410, h: 353, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    // ✅ aperçu Saturne dans l'anneau : image fixe clippée en disque.
    portalPreview: Object.freeze({ image: "ASSETS/KRONOS_PORTAL/MAP_PREVIEW.png", size: 480, clip: 170 }),
    // ✅ anim de saut : jump_01..06 (distincte de la boucle idle).
    jumpFxPath: "ASSETS/KRONOS_PORTAL/JUMP_FX/",
    jumpFxFrames: 6,
    jumpFxW: 410,
    jumpFxH: 353,
  }),
  awakened: Object.freeze({
    idle: { src: "ASSETS/PORTAL/AWAKENED/DESACTIVE.png", w: 512, h: 512, yOff: 0 },
    open: { src: "ASSETS/PORTAL/AWAKENED/ACTIVE.png", w: 512, h: 512, yOff: 0 },
    jump: { src: "ASSETS/PORTAL/AWAKENED/JUMP.png", w: 512, h: 512, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: "ASSETS/PORTAL/AWAKENED/JUMP/",
    jumpFxFrames: 25,
    jumpFxW: 512,
    jumpFxH: 512,
  }),
  pirates: Object.freeze({
    idle: { src: "ASSETS/PIRATES_PORTAL/DESACTIVE.png", w: 362, h: 387, yOff: 0 },
    open: { src: "ASSETS/PIRATES_PORTAL/ACTIVE.png", w: 362, h: 387, yOff: 0 },
    jump: { src: "ASSETS/PIRATES_PORTAL/JUMP.png", w: 362, h: 387, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: null,
  }),
  // ✅ Gate Eternal (pas de spin) : même structure que les autres gates.
  eternal: Object.freeze({
    idle: { src: "ASSETS/ETERNAL_PORTAL/DESACTIVE.png", w: 320, h: 320, yOff: 0 },
    open: { src: "ASSETS/ETERNAL_PORTAL/ACTIVE.png", w: 320, h: 320, yOff: 0 },
    jump: { src: "ASSETS/ETERNAL_PORTAL/JUMP.png", w: 320, h: 320, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: "ASSETS/ETERNAL_PORTAL/JUMP_FX/",
    jumpFxFrames: 78,
    jumpFxFps: 40,
    jumpFxW: 350,
    jumpFxH: 350,
  }),
});

// ✅ GG d'hiver (centre de 1-3 / 2-3 / 3-3, saison d'hiver uniquement) :
// atlas officiel portal_tutorial_texture_snow (3 états 384x411) :
// normal = DESACTIVE, active (anneau jaune) = ACTIVE, highlight = JUMP.
const WINTER_GATE_SKIN = Object.freeze({
  idle: { src: "ASSETS/PORTAL/WINTER/DESACTIVE.png", w: 384, h: 411, yOff: 0 },
  open: { src: "ASSETS/PORTAL/WINTER/ACTIVE.png", w: 384, h: 411, yOff: 0 },
  jump: { src: "ASSETS/PORTAL/WINTER/JUMP.png", w: 384, h: 411, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
  jumpFxPath: null,
});

// ✅ Portail central de 1-BL / 2-BL / 3-BL vers X-BL (XBL doré) : 3 états
// fixes 320x320, affichés comme les portails de GG : DESACTIVE (gris),
// ACTIVE (anneau doré), JUMP (doré lumineux). Animation de saut : celle du
// portail standard (ASSETS/PORTAL_JUMP, 25 images), teintée dorée.
const XBL_PORTAL_SKIN = Object.freeze({
  idle: { src: "ASSETS/PORTAL/X-BL/DESACTIVE.png", w: 400, h: 400, yOff: 0 },
  open: { src: "ASSETS/PORTAL/X-BL/ACTIVE.png", w: 400, h: 400, yOff: 0 },
  jump: { src: "ASSETS/PORTAL/X-BL/JUMP.png", w: 400, h: 400, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
  jumpFxPath: "ASSETS/PORTAL/X-BL/JUMP_FX/",
  jumpFxFrames: 25,
});

// Destinations utilisant le skin pirates : les portails vers 5-2 et vers LOW.
// (les sprites pirates explicites déjà présents dans SPAWNS.js sont conservés
//  tels quels et restent prioritaires ; 4-5 garde son fallback standard.)
const PIRATES_DESTINATIONS = Object.freeze(["5-2", "low"]);

// Fallback : portail standard du jeu (conservé).
export const STANDARD_PORTAL_SKIN = Object.freeze({
  idle: { src: "ASSETS/STANDARD_PORTAL/DESACTIVE.png", w: 320, h: 320, yOff: 0 },
  open: { src: "ASSETS/STANDARD_PORTAL/ACTIVE.png", w: 320, h: 320, yOff: 0 },
  jump: { src: "ASSETS/STANDARD_PORTAL/JUMP.png", w: 320, h: 320, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
});

// Animation de saut par défaut (conservée).
export const DEFAULT_PORTAL_JUMP_FX = Object.freeze({
  path: "ASSETS/PORTAL_JUMP/",
  frames: 25,
  firstNumber: 1,
  ext: ".png",
  fps: 40,
  w: 320,
  h: 320,
  scale: 1,
  xOff: 0,
  yOff: 0,
  alpha: 1,
  loop: true,
  spinSpeed: 0,
});

// Bouton de saut par défaut (conservé).
export const DEFAULT_PORTAL_JUMP_BUTTON = Object.freeze({
  idle: Object.freeze({ src: "ASSETS/PORTAL_JUMP_BUTTON/NOTHING.png" }),
  mouse: Object.freeze({ src: "ASSETS/PORTAL_JUMP_BUTTON/POINTED.png" }),
  click: Object.freeze({ src: "ASSETS/PORTAL_JUMP_BUTTON/CLICKED.png" }),
  w: 88,
  h: 135,
  xOff: -10,
  yOff: -250,
  alpha: 1,
  requireNear: true,
});

// ============================================================================
// HIVER : neige + verglas par-dessus les portails NORMAUX, BATTLE, BL, QZ et
// le portail standard vers MAUDITE (même anneau 320x320 ; pas sur les
// Galaxy Gates ni les pirates (5-2, LOW), qui ont leur propre forme).
// Dates de la saison (02/11 00h01 -> 31/01 23h59, Paris) : NPC/NPC_WINTER.js.
// Le calque (320x320, transparent) se pose sur les 3 états idle/open/jump.
// ============================================================================
export const PORTAL_WINTER_OVERLAY = Object.freeze({ src: "ASSETS/PORTAL/NORMAUX/NEIGE_VERGLAS.png?v=3", w: 320, h: 320, xOff: 0, yOff: 0, alpha: 1 });

export function isPortalWinterActive(now = new Date()) {
  return isWinterEventActive(now);
}

const WINTER_PORTAL_CATEGORIES = new Set(["NORMAUX", "BATTLE", "BL", "QZ"]);
// Destinations sans skin dédié (portail standard) qui reçoivent la neige.
const WINTER_STANDARD_DESTINATIONS = Object.freeze(["maudite"]);
function winterOverlayFor(category) {
  return WINTER_PORTAL_CATEGORIES.has(category) && isPortalWinterActive() ? PORTAL_WINTER_OVERLAY : null;
}

export function getPortalSkinForMap(toMap) {
  // GG d'hiver : pas (encore) de map enregistrée, normalizeMapId la ramènerait en 1-1.
  if (String(toMap || "").trim().toLowerCase() === "winter") return WINTER_GATE_SKIN;
  // Spectacle de feux d'artifice (centre des X-2) : même portail que la GG d'hiver.
  if (String(toMap || "").trim().toLowerCase() === "fireworks") return WINTER_GATE_SKIN;
  // X-BL : portail central de 1-BL / 2-BL / 3-BL.
  if (String(toMap || "").trim().toLowerCase() === "x-bl") return XBL_PORTAL_SKIN;
  // Portails aléatoires de la 4-0 : pas de skin propre, le moteur fait
  // défiler les skins NORMAUX 1-1..3-8 (voir randomPortalPlateMap dans
  // ORBIT_ENGINE.js). null = repli standard avant le 1er chargement
  // (normalizeMapId ramènerait « random » en 1-1).
  if (String(toMap || "").trim().toLowerCase() === "random") return null;
  const id = normalizeMapId(toMap);
  const lower = String(id || "").toLowerCase();
  // Portails spéciaux d'abord (galaxy gates + pirates).
  if (lower === "alpha") return SPECIAL_SKINS.alpha;
  if (lower === "beta") return SPECIAL_SKINS.beta;
  if (lower === "gamma") return SPECIAL_SKINS.gamma;
  if (lower === "delta") return SPECIAL_SKINS.delta;
  if (lower === "epsilon") return SPECIAL_SKINS.epsilon;
  if (lower === "zeta") return SPECIAL_SKINS.zeta;
  if (lower === "kappa") return SPECIAL_SKINS.kappa;
  if (lower === "lambda") return SPECIAL_SKINS.lambda;
  if (lower === "hades") return SPECIAL_SKINS.hades;
  if (lower === "omicron") return SPECIAL_SKINS.omicron;
  if (lower === "kronos") return SPECIAL_SKINS.kronos;
  if (lower === "awakened") return SPECIAL_SKINS.awakened;
  if (lower === "eternal") return SPECIAL_SKINS.eternal;
  if (PIRATES_DESTINATIONS.includes(lower)) return SPECIAL_SKINS.pirates;
  // MAUDITE : portail standard (fallback), avec la neige l'hiver.
  if (WINTER_STANDARD_DESTINATIONS.includes(lower)) {
    return isPortalWinterActive() ? { ...STANDARD_PORTAL_SKIN, seasonalOverlay: PORTAL_WINTER_OVERLAY } : null;
  }
  // Portails par map : NORMAUX / BATTLE / BL / QZ.
  const dir = SKIN_DIR_BY_MAP.get(id);
  if (!dir) return null;
  const category = String(dir).split("/")[0];
  // ✅ calque saisonnier (neige/verglas) : NORMAUX / BATTLE / BL / QZ.
  const seasonalOverlay = winterOverlayFor(category);
  return {
    idle: { src: `ASSETS/PORTAL/${dir}/DESACTIVE.png`, w: 320, h: 320, yOff: 0 },
    open: { src: `ASSETS/PORTAL/${dir}/ACTIVE.png`, w: 320, h: 320, yOff: 0 },
    jump: { src: `ASSETS/PORTAL/${dir}/JUMP.png`, w: 320, h: 320, yOff: 0, scale: 1, spinSpeed: 0, alpha: 1 },
    jumpFxPath: JUMP_FX_BY_CATEGORY[category] || null,
    seasonalOverlay,
  };
}
