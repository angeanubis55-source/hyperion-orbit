"use strict";

export const PASS_MODULE_KEY_COSTS = Object.freeze({ common: 2, rare: 5, epic: 12, legendary: 25 });

export const PASS_MODULE_FORCED = Object.freeze({
  common: Object.freeze({ tier: "x1", statCount: 1 }),
  rare: Object.freeze({ tier: "x2", statCount: 2 }),
  epic: Object.freeze({ tier: "x3", statCount: 3 }),
  legendary: Object.freeze({ tier: "x3", statCount: 4 }),
});

export const PASS_SHOP_OFFERS = Object.freeze([
  Object.freeze({ id: "mod_common", kind: "module", rarity: "common", cost: 2, label: "Module Commun" }),
  Object.freeze({ id: "mod_rare", kind: "module", rarity: "rare", cost: 5, label: "Module Rare" }),
  Object.freeze({ id: "mod_epic", kind: "module", rarity: "epic", cost: 12, label: "Module Épique" }),
  Object.freeze({ id: "mod_legendary", kind: "module", rarity: "legendary", cost: 25, label: "Module Légendaire" }),
  Object.freeze({ id: "res_mucosum", kind: "resources", cost: 1, label: "Mucosum ×25", resources: Object.freeze({ mucosum: 25 }) }),
  Object.freeze({ id: "res_scrap", kind: "resources", cost: 1, label: "Scrap ×25", resources: Object.freeze({ scrap: 25 }) }),
  Object.freeze({ id: "res_plasmide", kind: "resources", cost: 1, label: "Plasmide ×15", resources: Object.freeze({ plasmide: 15 }) }),
  Object.freeze({ id: "res_alloy", kind: "resources", cost: 2, label: "Alliage hybride ×5", resources: Object.freeze({ hybrid_alloy: 5 }) }),
  Object.freeze({ id: "res_prismatium", kind: "resources", cost: 2, label: "Prismatium ×10", resources: Object.freeze({ prismatium: 10 }) }),
  Object.freeze({ id: "res_aurus", kind: "resources", cost: 2, label: "Aurus ×10", resources: Object.freeze({ aurus: 10 }) }),
  Object.freeze({ id: "res_rinusk", kind: "resources", cost: 5, label: "Rinusk ×50 + Traceurs ×10", resources: Object.freeze({ rinusk: 50, blacklight_trace: 10 }) }),
  Object.freeze({ id: "res_kyhalon", kind: "resources", cost: 5, label: "Kyhalon ×10 + Tetrathrin ×10", resources: Object.freeze({ kyhalon: 10, tetrathrin: 10 }) }),
  Object.freeze({ id: "laser_xenocide", kind: "item", itemId: "laser_lf6", cost: 333, label: "Laser Xénocide" }),
  // Extras CPU Générateur / CPU Laser (2 000 milliards de crédits en boutique).
  Object.freeze({ id: "cpu_generateur", kind: "item", itemId: "extra_turbomine_01", cost: 500, label: "CPU Générateur" }),
  Object.freeze({ id: "cpu_laser", kind: "item", itemId: "extra_turbomine_02", cost: 500, label: "CPU Laser" }),
  // Lots inspirés des passes DarkOrbit (munitions, roquettes, techs, énergie GG).
  Object.freeze({ id: "give_x4", kind: "give", cost: 3, label: "X4 ×2 000", give: Object.freeze({ ammo: { x4: 2000 } }) }),
  Object.freeze({ id: "give_rsb", kind: "give", cost: 3, label: "RSB-75 ×1 000", give: Object.freeze({ ammo: { x6: 1000 } }) }),
  Object.freeze({ id: "give_idb", kind: "give", cost: 4, label: "IDB-125 ×1 000", give: Object.freeze({ ammo: { idb: 1000 } }) }),
  Object.freeze({ id: "give_hstrm", kind: "give", cost: 3, label: "HSTRM-01 ×200", give: Object.freeze({ rockets: { hstrm01: 200 } }) }),
  Object.freeze({ id: "give_ubr", kind: "give", cost: 3, label: "UBR-100 ×500", give: Object.freeze({ rockets: { ubr100: 500 } }) }),
  Object.freeze({ id: "give_cbr", kind: "give", cost: 3, label: "CBR ×200", give: Object.freeze({ rockets: { cbr: 200 } }) }),
  Object.freeze({ id: "give_plt3030", kind: "give", cost: 3, label: "PLT-3030 ×500", give: Object.freeze({ rockets: { plt3030: 500 } }) }),
  Object.freeze({ id: "give_ric3", kind: "give", cost: 4, label: "R-IC3 ×50", give: Object.freeze({ rockets: { ric3: 50 } }) }),
  Object.freeze({ id: "give_pld8", kind: "give", cost: 4, label: "PLD-8 ×100", give: Object.freeze({ rockets: { pld8: 100 } }) }),
  Object.freeze({ id: "give_dcr250", kind: "give", cost: 4, label: "DCR-250 ×50", give: Object.freeze({ rockets: { dcr250: 50 } }) }),
  Object.freeze({ id: "give_indoctrine", kind: "give", cost: 8, label: "Huile indoctrine ×10", give: Object.freeze({ resources: { indoctrinated_oil: 10 } }) }),
  Object.freeze({ id: "give_diametrion", kind: "give", cost: 10, label: "Diametrion ×5", give: Object.freeze({ resources: { diametrion: 5 } }) }),
  Object.freeze({ id: "give_shield_backup2", kind: "give", cost: 5, label: "Shield Backup 2 ×1", give: Object.freeze({ techs: { "shield-backup-2": 1 } }) }),
  Object.freeze({ id: "give_battle_repair2", kind: "give", cost: 5, label: "Battle Repair Bot 2 ×3", give: Object.freeze({ techs: { "battle-repair-bot-2": 3 } }) }),
  Object.freeze({ id: "give_speed_burst", kind: "give", cost: 5, label: "Speed Burst ×3", give: Object.freeze({ techs: { "speed-burst": 3 } }) }),
  Object.freeze({ id: "give_gg_energy", kind: "give", cost: 4, label: "Énergie GG ×50", give: Object.freeze({ galaxyEnergy: 50 }) }),
  // Vaisseau (un seul par compte).
  Object.freeze({ id: "ship_orcus_anniv", kind: "ship", shipId: "orcus_anniv", cost: 250, label: "Orcus 1 Ans" }),
  Object.freeze({ id: "ship_orcus_anniv_gold", kind: "ship", shipId: "orcus_anniv_gold", cost: 250, label: "Orcus 1 Ans Spécial Gold" }),
]);

export function getPassShopOffer(offerId) {
  return PASS_SHOP_OFFERS.find(offer => offer.id === String(offerId || "")) || null;
}
