"use strict";

// Boutique du passe de combat (clés de l'event).
// Repère : un joueur très actif gagne ~1 750 clés sur tout l'event
// (objectifs) + quelques clés des coffres. Les prix sont calés pour qu'un
// joueur choisisse : 1 CPU OU les 2 Orcus + des lots, pas tout à la fois,
// et qu'on ne puisse pas tirer des dizaines de modules.
// Lots : ~1 clé pour 3 M de crédits de valeur boutique.
export const PASS_MODULE_KEY_COSTS = Object.freeze({ common: 15, rare: 40, epic: 100, legendary: 200 });

export const PASS_MODULE_FORCED = Object.freeze({
  common: Object.freeze({ tier: "x1", statCount: 1 }),
  rare: Object.freeze({ tier: "x2", statCount: 2 }),
  epic: Object.freeze({ tier: "x3", statCount: 3 }),
  legendary: Object.freeze({ tier: "x3", statCount: 4 }),
});

const give = (id, cost, label, g) => Object.freeze({ id, kind: "give", cost, label, give: Object.freeze(g) });

export const PASS_SHOP_OFFERS = Object.freeze([
  // Modules (tirage instantané, rareté garantie).
  Object.freeze({ id: "mod_common", kind: "module", rarity: "common", cost: 15, label: "Module Commun" }),
  Object.freeze({ id: "mod_rare", kind: "module", rarity: "rare", cost: 40, label: "Module Rare" }),
  Object.freeze({ id: "mod_epic", kind: "module", rarity: "epic", cost: 100, label: "Module Épique" }),
  Object.freeze({ id: "mod_legendary", kind: "module", rarity: "legendary", cost: 200, label: "Module Légendaire" }),
  // Munitions laser.
  give("give_sab", 5, "SAB-50 ×5 000", { ammo: { sab: 5000 } }),
  give("give_x4", 8, "UCB-100 ×5 000", { ammo: { x4: 5000 } }),
  give("give_cbo", 8, "CBO-100 ×2 500", { ammo: { cbo: 2500 } }),
  give("give_abl", 8, "A-BL ×2 500", { ammo: { abl: 2500 } }),
  give("give_rsb", 10, "RSB-75 ×2 000", { ammo: { x6: 2000 } }),
  give("give_idb", 10, "IDB-125 ×1 500", { ammo: { idb: 1500 } }),
  give("give_rcb", 12, "RCB-140 ×1 000", { ammo: { rcb: 1000 } }),
  // Roquettes.
  give("give_plt3030", 3, "PLT-3030 ×3 000", { rockets: { plt3030: 3000 } }),
  give("give_sar02", 3, "SAR-02 ×1 500", { rockets: { sar02: 1500 } }),
  give("give_cbr", 4, "CBR ×1 000", { rockets: { cbr: 1000 } }),
  give("give_hstrm", 5, "HSTRM-01 ×1 000", { rockets: { hstrm01: 1000 } }),
  give("give_ubr", 5, "UBR-100 ×750", { rockets: { ubr100: 750 } }),
  give("give_ric3", 5, "R-IC3 ×150", { rockets: { ric3: 150 } }),
  give("give_pld8", 5, "PLD-8 ×250", { rockets: { pld8: 250 } }),
  give("give_dcr250", 5, "DCR-250 ×150", { rockets: { dcr250: 150 } }),
  // Techs.
  give("give_speed_burst", 6, "Speed Burst ×3", { techs: { "speed-burst": 3 } }),
  give("give_energy_leech", 8, "Energy Leech ×3", { techs: { "energy-leech": 3 } }),
  give("give_precision", 8, "Precision Targeter ×3", { techs: { "precision-targeter": 3 } }),
  give("give_battle_repair2", 10, "Battle Repair Bot 2 ×3", { techs: { "battle-repair-bot-2": 3 } }),
  give("give_shield_backup2", 10, "Shield Backup 2 ×2", { techs: { "shield-backup-2": 2 } }),
  // Ressources et énergie GG.
  give("give_alloy", 10, "Alliage hybride ×10", { resources: { hybrid_alloy: 10 } }),
  give("give_gg_energy", 10, "Énergie GG ×25", { galaxyEnergy: 25 }),
  give("give_indoctrine", 25, "Huile indoctrine ×10", { resources: { indoctrinated_oil: 10 } }),
  give("give_diametrion", 30, "Diametrion ×5", { resources: { diametrion: 5 } }),
  // Gros lots.
  Object.freeze({ id: "laser_xenocide", kind: "item", itemId: "laser_lf6", cost: 400, label: "Laser Xénocide" }),
  // Extras CPU Générateur / CPU Laser.
  Object.freeze({ id: "cpu_generateur", kind: "item", itemId: "extra_turbomine_01", cost: 1000, label: "CPU Générateur" }),
  Object.freeze({ id: "cpu_laser", kind: "item", itemId: "extra_turbomine_02", cost: 1000, label: "CPU Laser" }),
  // Designs Orcus (un seul de chaque par compte).
  Object.freeze({ id: "ship_orcus_anniv", kind: "ship", shipId: "orcus_anniv", cost: 150, label: "Orcus 1 Ans" }),
  Object.freeze({ id: "ship_orcus_anniv_gold", kind: "ship", shipId: "orcus_anniv_gold", cost: 150, label: "Orcus 1 Ans Spécial Gold" }),
]);

export function getPassShopOffer(offerId) {
  return PASS_SHOP_OFFERS.find(offer => offer.id === String(offerId || "")) || null;
}
