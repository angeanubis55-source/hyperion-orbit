"use strict";

// SRC/DATA/HOMEBASE_MODULES.js — Modules officiels des bases de firme,
// extraits de homebase{MMO,EIC,VRU}{Home,Outpost}.swf (DarkOrbit), dans
// ASSETS/BASES/<FIRME>/<HOME|OUTPOST>/<MODULE>/ (HOME = x-1, OUTPOST = x-8) :
//   base.webp   : image fixe du module, intacte (zones animées vidées au
//                 chargement par le jeu)
//   atlasN.webp : morceaux animés (lumières) regroupés, sans doublon, chacun
//                 entouré de 4 px de vraie image (marge jamais affichée :
//                 la compression n'abîme plus les bords = aucun trait)
//   anim.json   : { fps, zones:[[x,y,w,h]], cells:[[atlas,x,y]], frames:[[cellParZone]] }
// À chaque image : base.webp puis, pour chaque zone, son morceau courant.
// Seules les lumières bougent dans les swf : ~5 à 10 fois moins de mémoire
// que des images complètes, animation exacte (1 image officielle sur 2,
// 12 i/s : même durée de boucle).
//   w, h    : taille de l'image du module
//   ax, ay  : point d'origine officiel du module dans l'image (le client
//             officiel pose ce point aux coordonnées envoyées par le serveur)
//   atlases : nombre d'atlas de lumières (0 = module fixe)

export const HOMEBASE_MODULES = Object.freeze({
  MMO: Object.freeze({
    HOME: Object.freeze({
      HANGAR: Object.freeze({ dir: "ASSETS/BASES/MMO/HOME/HANGAR/", w: 671, h: 781, ax: 336, ay: 390, atlases: 5 }),
      HQ: Object.freeze({ dir: "ASSETS/BASES/MMO/HOME/HQ/", w: 968, h: 911, ax: 508, ay: 450, atlases: 3 }),
      REFINERY: Object.freeze({ dir: "ASSETS/BASES/MMO/HOME/REFINERY/", w: 586, h: 511, ax: 312, ay: 256, atlases: 0 }),
      REPAIR: Object.freeze({ dir: "ASSETS/BASES/MMO/HOME/REPAIR/", w: 413, h: 302, ax: 244, ay: 151, atlases: 1 }),
    }),
    OUTPOST: Object.freeze({
      HANGAR: Object.freeze({ dir: "ASSETS/BASES/MMO/OUTPOST/HANGAR/", w: 671, h: 781, ax: 336, ay: 390, atlases: 5 }),
      HQ: Object.freeze({ dir: "ASSETS/BASES/MMO/OUTPOST/HQ/", w: 976, h: 900, ax: 517, ay: 450, atlases: 0 }),
      REFINERY: Object.freeze({ dir: "ASSETS/BASES/MMO/OUTPOST/REFINERY/", w: 585, h: 511, ax: 312, ay: 256, atlases: 0 }),
      REPAIR: Object.freeze({ dir: "ASSETS/BASES/MMO/OUTPOST/REPAIR/", w: 413, h: 302, ax: 244, ay: 151, atlases: 1 }),
    }),
  }),
  EIC: Object.freeze({
    HOME: Object.freeze({
      HANGAR: Object.freeze({ dir: "ASSETS/BASES/EIC/HOME/HANGAR/", w: 671, h: 781, ax: 336, ay: 390, atlases: 6 }),
      HQ: Object.freeze({ dir: "ASSETS/BASES/EIC/HOME/HQ/", w: 512, h: 1103, ax: 280, ay: 544, atlases: 2 }),
      REFINERY: Object.freeze({ dir: "ASSETS/BASES/EIC/HOME/REFINERY/", w: 577, h: 511, ax: 304, ay: 256, atlases: 0 }),
      REPAIR: Object.freeze({ dir: "ASSETS/BASES/EIC/HOME/REPAIR/", w: 413, h: 302, ax: 246, ay: 151, atlases: 1 }),
    }),
    OUTPOST: Object.freeze({
      HANGAR: Object.freeze({ dir: "ASSETS/BASES/EIC/OUTPOST/HANGAR/", w: 671, h: 781, ax: 336, ay: 390, atlases: 6 }),
      HQ: Object.freeze({ dir: "ASSETS/BASES/EIC/OUTPOST/HQ/", w: 512, h: 1103, ax: 279, ay: 544, atlases: 2 }),
      REFINERY: Object.freeze({ dir: "ASSETS/BASES/EIC/OUTPOST/REFINERY/", w: 576, h: 511, ax: 302, ay: 256, atlases: 0 }),
      REPAIR: Object.freeze({ dir: "ASSETS/BASES/EIC/OUTPOST/REPAIR/", w: 413, h: 302, ax: 245, ay: 151, atlases: 1 }),
    }),
  }),
  VRU: Object.freeze({
    HOME: Object.freeze({
      HANGAR: Object.freeze({ dir: "ASSETS/BASES/VRU/HOME/HANGAR/", w: 671, h: 781, ax: 308, ay: 390, atlases: 6 }),
      HQ: Object.freeze({ dir: "ASSETS/BASES/VRU/HOME/HQ/", w: 571, h: 1167, ax: 286, ay: 589, atlases: 1 }),
      REFINERY: Object.freeze({ dir: "ASSETS/BASES/VRU/HOME/REFINERY/", w: 573, h: 511, ax: 283, ay: 248, atlases: 0 }),
      REPAIR: Object.freeze({ dir: "ASSETS/BASES/VRU/HOME/REPAIR/", w: 413, h: 302, ax: 245, ay: 151, atlases: 1 }),
    }),
    OUTPOST: Object.freeze({
      HANGAR: Object.freeze({ dir: "ASSETS/BASES/VRU/OUTPOST/HANGAR/", w: 671, h: 781, ax: 306, ay: 390, atlases: 6 }),
      HQ: Object.freeze({ dir: "ASSETS/BASES/VRU/OUTPOST/HQ/", w: 571, h: 1167, ax: 286, ay: 589, atlases: 0 }),
      REFINERY: Object.freeze({ dir: "ASSETS/BASES/VRU/OUTPOST/REFINERY/", w: 571, h: 511, ax: 297, ay: 256, atlases: 0 }),
      REPAIR: Object.freeze({ dir: "ASSETS/BASES/VRU/OUTPOST/REPAIR/", w: 413, h: 302, ax: 245, ay: 151, atlases: 1 }),
    }),
  }),
});

// ============================================================
// Disposition des bases de firme : QG au centre, 4 modules en croix
// (diagonales), coins repris des visuels officiels de chaque firme.
// Le donneur de quêtes réutilise ASSETS/<FIRME>/QUEST.png (fixe).
// ============================================================
export const HOMEBASE_CROSS_OFFSET = 600; // décalage x et y de chaque module depuis le centre du QG

// Réparation payante (station de réparation de sa firme, validée serveur) :
// prix FIXE quel que soit l'état (coque + bouclier remis à 100 %).
// range = distance max vaisseau ↔ centre de la station.
export const BASE_REPAIR = Object.freeze({
  cost: 1_000_000,
  range: 900,
  cooldownMs: 1500,
});

export function baseRepairCost(hp, hpMax, sh, shMax) {
  const missHp = Math.max(0, Math.round((Number(hpMax) || 0) - (Number(hp) || 0)));
  const missSh = Math.max(0, Math.round((Number(shMax) || 0) - (Number(sh) || 0)));
  return {
    missHp,
    missSh,
    cost: BASE_REPAIR.cost,
  };
}

const QUEST_SIZE = Object.freeze({ w: 515, h: 728 });
const HOMEBASE_CROSS = Object.freeze({
  // [module, signe x, signe y] : -1/-1 = haut-gauche
  MMO: Object.freeze([["REFINERY", -1, -1], ["REPAIR", 1, -1], ["QUEST", -1, 1], ["HANGAR", 1, 1]]),
  EIC: Object.freeze([["QUEST", -1, -1], ["REFINERY", 1, -1], ["HANGAR", -1, 1], ["REPAIR", 1, 1]]),
  VRU: Object.freeze([["HANGAR", -1, -1], ["QUEST", 1, -1], ["REPAIR", -1, 1], ["REFINERY", 1, 1]]),
});

const HOMEBASE_ROLES = Object.freeze({
  HQ: Object.freeze({ baseButton: "ranking" }),
  HANGAR: Object.freeze({ baseButton: "hangar" }),
  REPAIR: Object.freeze({ baseButton: "repair" }),
  REFINERY: Object.freeze({ oreTrade: true }),
});

function homebaseModuleEntry(faction, variant, key, x, y, extra = {}) {
  // Rôles (comme l'officiel) : donneur de quêtes = terminal de quêtes,
  // raffinerie = comptoir minerais, réparation / hangar / QG = baseButton.
  if (key === "QUEST") {
    return { id: `QUEST_${faction}_BASE`, x, y, w: QUEST_SIZE.w, h: QUEST_SIZE.h, spr: `QUEST_${faction}`, questTerminal: true, ...extra };
  }
  const def = HOMEBASE_MODULES[faction][variant][key];
  return {
    id: key === "HQ" ? `CENTRE_${faction}` : `${key}_${faction}`,
    x, y, w: def.w, h: def.h,
    spr: key === "HQ" ? `CENTRE_${faction}` : `${key}_${faction}`,
    src: `${def.dir}base.webp`,
    anim: def.atlases > 0 ? { dir: def.dir, atlases: def.atlases } : null,
    ...(HOMEBASE_ROLES[key] || {}),
    ...extra,
  };
}

// Images d'un module (base + atlas) : préchargement et libération.
export function homebaseModuleSources(module) {
  const list = module?.src ? [module.src] : [];
  const anim = module?.anim;
  for (let i = 0; i < (anim?.atlases | 0); i++) list.push(`${anim.dir}atlas${i}.webp`);
  return list;
}

// Modules d'une base de firme, dans l'ordre de dessin (haut → bas).
// variant : "HOME" (x-1) ou "OUTPOST" (x-8). hqExtra : propriétés en plus
// pour le QG. Le QG garde l'id CENTRE_<FIRME>.
export function buildHomebaseModules(faction, variant, cx, cy, hqExtra = {}) {
  const d = HOMEBASE_CROSS_OFFSET;
  const list = [homebaseModuleEntry(faction, variant, "HQ", cx, cy, hqExtra)];
  for (const [key, sx, sy] of HOMEBASE_CROSS[faction]) {
    list.push(homebaseModuleEntry(faction, variant, key, cx + sx * d, cy + sy * d));
  }
  return list.sort((a, b) => a.y - b.y);
}
