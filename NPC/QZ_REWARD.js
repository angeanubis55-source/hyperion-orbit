// NPC/QZ_REWARD.js — Box de fin de QZ (« quarantine box »), une par
// participant présent à la mort du Gygerim Overlord, en plus des crédits /
// XP / honneur du cache (NPC_BALANCE : npc_Qz_Raid_Cache).
// Référence : darkorbitwiki.com/galaxy-gates/quarantine-zone (tableau du
// bas). Adaptations : 20 ABR → 5 Bifenon, 1 Tetrathrin → 5, Seprom en soute.
//
//  Garanti : 500 Seprom (soute), 5 Bifenon, 5 Kyhalon, 5 Tetrathrin,
//            huile indoctrinée (4 tirages, voir QZ_OIL_ROLLS : 1 à 20).
//  Munitions garanties (1 tirage) : MCB-50 (x3) ×40 000 50 % ·
//            UCB-100 (x4) ×15 000 13 % · RSB-75 (x6) ×5 000 2 % ·
//            UBR-100 ×300 35 %.
//  Laser : LF-4, 5 % de chance (tirage séparé).
"use strict";

export const QZ_BOX_CARGO = Object.freeze({ seprom: 500 });
export const QZ_BOX_RESOURCES = Object.freeze({ bifenon: 5, kyhalon: 5, tetrathrin: 5 });

// Huile indoctrinée : chaque tirage est tenté indépendamment.
export const QZ_OIL_ROLLS = Object.freeze([
  Object.freeze({ chance: 1, min: 1, max: 1 }),
  Object.freeze({ chance: 0.59, min: 2, max: 2 }),
  Object.freeze({ chance: 0.20, min: 2, max: 2 }),
  Object.freeze({ chance: 0.001, min: 10, max: 15 }),
]);

export const QZ_AMMO_TABLE = Object.freeze([
  Object.freeze({ kind: "ammo", id: "x3", label: "MCB-50", qty: 40000, chance: 0.50 }),
  Object.freeze({ kind: "ammo", id: "x4", label: "UCB-100", qty: 15000, chance: 0.13 }),
  Object.freeze({ kind: "ammo", id: "x6", label: "RSB-75", qty: 5000, chance: 0.02 }),
  Object.freeze({ kind: "rockets", id: "ubr100", label: "UBR-100", qty: 300, chance: 0.35 }),
]);

export const QZ_LASER_ITEM = "laser_lf4";
export const QZ_LASER_CHANCE = 0.05;

export function rollQzOil(random = Math.random) {
  let total = 0;
  for (const roll of QZ_OIL_ROLLS) {
    if (random() >= roll.chance) continue;
    total += roll.min + Math.floor(random() * (roll.max - roll.min + 1));
  }
  return total;
}

export function rollQzAmmo(random = Math.random) {
  let r = random();
  for (const entry of QZ_AMMO_TABLE) {
    if (r < entry.chance) return entry;
    r -= entry.chance;
  }
  return QZ_AMMO_TABLE[0];
}

// { cargo, resources, oil, ammo: {kind,id,label,qty}, laser: itemId|null }
export function rollQzRaidBox(random = Math.random) {
  return {
    cargo: { ...QZ_BOX_CARGO },
    resources: { ...QZ_BOX_RESOURCES },
    oil: rollQzOil(random),
    ammo: { ...rollQzAmmo(random) },
    laser: random() < QZ_LASER_CHANCE ? QZ_LASER_ITEM : null,
  };
}
