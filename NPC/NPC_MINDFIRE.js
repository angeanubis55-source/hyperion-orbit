// NPC/NPC_MINDFIRE.js — Mindfire Behemoth et sa variante X (centre de X-BL).
// La variante X a les stats et récompenses x4 (NPC_TYPES / NPC_BALANCE /
// NPC_ASSEMBLY) mais garde tout le comportement du Mindfire : halo
// anti-camouflage, vagues à 75/50/25 %, soleil top 10, immobilité, etc.
export const MINDFIRE_TYPE = "npc_Mindfire_Behemoth";
export const MINDFIRE_X_TYPE = "npc_Mindfire_Behemoth_X";
export const MINDFIRE_X_MULT = 4;

export function isMindfireType(type) {
  const t = String(type || "");
  return t === MINDFIRE_TYPE || t === MINDFIRE_X_TYPE;
}

// Vagues à 75 % / 50 % / 25 % de durabilité. Mindfire : 2 Attend IX.
// Mindfire X : aucun Attend, uniquement des SteadFast III (2 x4 = 8).
export function mindfireWaveFor(type) {
  return String(type || "") === MINDFIRE_X_TYPE
    ? { type: "npc_SteadFast_III_X", count: 8 } // SteadFast jaunes X-BL
    : { type: "npc_Attend_IX", count: 2 };
}

// Soleil perso (top 10 dégâts) : le Mindfire X lâche une Sun Box au contenu
// x4 (SRC/DATA/COLLECTABLES.js : Mindfire_X_Sun_Box).
export const MINDFIRE_SUN_TYPE = "Mindfire_Sun_Box";
export const MINDFIRE_X_SUN_TYPE = "Mindfire_X_Sun_Box";
export function mindfireSunType(type) {
  return String(type || "") === MINDFIRE_X_TYPE ? MINDFIRE_X_SUN_TYPE : MINDFIRE_SUN_TYPE;
}

// NPC « Ultra » de la X-BL (sprites jaunes, stats renforcées) : cibles du
// bonus x16 de la roquette OBR-100 (COMBAT/ROCKET_TYPES.js, effect.ultraMult).
export const ULTRA_NPC_TYPES = Object.freeze([MINDFIRE_X_TYPE, "npc_Abide_I_X", "npc_SteadFast_III_X"]);
export function isUltraNpcType(type) {
  return ULTRA_NPC_TYPES.includes(String(type || ""));
}
