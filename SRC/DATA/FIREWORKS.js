"use strict";

// SRC/DATA/FIREWORKS.js — Feux d'artifice (assemblage).
// Sprites extraits des SWF firework_* (vidéo VP6 alpha, 12 i/s) :
//   ASSETS/FIREWORKS/<id>.webp        planche 10 colonnes, fond transparent
//   ASSETS/FIREWORKS/ICONS/<id>.png   vignette 100×100 (frame la plus pleine)
// Chaque feu est une ressource (inventaire) fabriquée à l'assemblage.

const SHEET_COLUMNS = 10;
const FPS = 12;

export const FIREWORK_FUSE_MS = 5000;
export const FIREWORK_EXPLOSION_SPEED = 1.5;

// [id, nom, taille de frame (px), nombre de frames, rareté]
const DEFINITIONS = [
  ["firework_small_blue", "Feu d'artifice S · Bleu", 200, 80, "rare"],
  ["firework_small_green", "Feu d'artifice S · Vert", 200, 80, "rare"],
  ["firework_small_red", "Feu d'artifice S · Rouge", 200, 80, "rare"],
  ["firework_small_independence_day", "Feu d'artifice S · Fête nationale", 200, 80, "rare"],
  ["firework_small_short_term_event", "Feu d'artifice S · Événement", 200, 30, "rare"],
  ["firework_medium_blue", "Feu d'artifice M · Bleu", 250, 80, "epic"],
  ["firework_medium_green", "Feu d'artifice M · Vert", 250, 80, "epic"],
  ["firework_medium_red", "Feu d'artifice M · Rouge", 250, 80, "epic"],
  ["firework_medium_independence_day", "Feu d'artifice M · Fête nationale", 250, 80, "epic"],
  ["firework_medium_short_term_event", "Feu d'artifice M · Événement", 250, 40, "epic"],
  ["firework_large_blue", "Feu d'artifice L · Bleu", 300, 80, "legendary"],
  ["firework_large_green", "Feu d'artifice L · Vert", 300, 80, "legendary"],
  ["firework_large_red", "Feu d'artifice L · Rouge", 300, 80, "legendary"],
  ["firework_large_independence_day", "Feu d'artifice L · Fête nationale", 300, 80, "legendary"],
  ["firework_large_short_term_event", "Feu d'artifice L · Événement", 300, 68, "legendary"],
  ["firework_razer", "Feu d'artifice RZ", 300, 70, "legendary"],
  ["firework_springfight_eic", "Feu d'artifice Spring Fight · EIC", 300, 75, "legendary"],
  ["firework_springfight_mmo", "Feu d'artifice Spring Fight · MMO", 300, 70, "legendary"],
  ["firework_springfight_vru", "Feu d'artifice Spring Fight · VRU", 300, 75, "legendary"],
];

export const FIREWORK_TYPES = Object.freeze(Object.fromEntries(DEFINITIONS.map(([id, name, frameSize, frames, rarity]) => [id, Object.freeze({
  id,
  name,
  plural: name.replace(/^Feu d'artifice/, "Feux d'artifice"),
  rarity,
  icon: `/ASSETS/FIREWORKS/ICONS/${id}.png`,
  sheet: `/ASSETS/FIREWORKS/${id}.webp`,
  frameSize,
  frames,
  columns: SHEET_COLUMNS,
  fps: FPS,
})])));

export function getFireworkType(id) {
  return FIREWORK_TYPES[String(id || "")] || null;
}

// Coûts provisoires par rareté (à ajuster).
const RECIPE_COSTS = Object.freeze({
  rare: Object.freeze({ credits: 2000000, resources: Object.freeze({ scrap: 20, plasmide: 10 }) }),
  epic: Object.freeze({ credits: 5000000, resources: Object.freeze({ scrap: 50, plasmide: 25, prismatium: 5 }) }),
  legendary: Object.freeze({ credits: 10000000, resources: Object.freeze({ scrap: 100, plasmide: 50, prismatium: 10 }) }),
});

export const FIREWORK_RECIPES = Object.freeze(Object.values(FIREWORK_TYPES).map(type => Object.freeze({
  id: `craft_${type.id}`,
  name: type.name,
  description: "Feu d'artifice décoratif.",
  rarity: type.rarity,
  costs: RECIPE_COSTS[type.rarity],
  output: { resources: { [type.id]: 1 } },
})));
