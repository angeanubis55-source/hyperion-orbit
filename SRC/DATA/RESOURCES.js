"use strict";

import { FIREWORK_TYPES } from "./FIREWORKS.js";
import { UNLIMITED, UNLIMITED_STOCK, isUnlimitedAmount } from "./UNLIMITED.js";

export const RESOURCE_TYPES = Object.freeze({
  refined_component: Object.freeze({ id: "refined_component", name: "Composant raffiné", plural: "Composants raffinés", icon: "/ASSETS/ORES/REFINED_COMPONENT.png" }),
  npc_debris: Object.freeze({ id: "npc_debris", name: "Débris de NPC", plural: "Débris de NPC", icon: "/ASSETS/ORES/NPC_DEBRIS.png" }),
  hybrid_alloy: Object.freeze({ id: "hybrid_alloy", name: "Alliage hybride", plural: "Alliages hybrides", icon: "/ASSETS/ORES/HYBRID_ALLOY.png" }),
  indoctrinated_oil: Object.freeze({ id: "indoctrinated_oil", name: "Huile indoctrine", plural: "Huiles indoctrines", icon: "/ASSETS/ORES/INDOCTRINATED_OIL.png" }),
  palladium: Object.freeze({ id: "palladium", name: "Palladium", plural: "Palladium", icon: "/ASSETS/ORES/PALLADIUM.png" }),
  prometium: Object.freeze({ id: "prometium", name: "Prometium", plural: "Prometium", icon: "/ASSETS/ORES/PROMETIUM.png" }),
  endurium: Object.freeze({ id: "endurium", name: "Endurium", plural: "Endurium", icon: "/ASSETS/ORES/ENDURIUM.png" }),
  terbium: Object.freeze({ id: "terbium", name: "Terbium", plural: "Terbium", icon: "/ASSETS/ORES/TERBIUM.png" }),
  prometid: Object.freeze({ id: "prometid", name: "Prometid", plural: "Prometid", icon: "/ASSETS/ORES/PROMETID.png" }),
  duranium: Object.freeze({ id: "duranium", name: "Duranium", plural: "Duranium", icon: "/ASSETS/ORES/DURANIUM.png" }),
  promerium: Object.freeze({ id: "promerium", name: "Promerium", plural: "Promerium", icon: "/ASSETS/ORES/PROMERIUM.png" }),
  seprom: Object.freeze({ id: "seprom", name: "Seprom", plural: "Seprom", icon: "/ASSETS/ORES/SEPROM.png" }),
  xenomit: Object.freeze({ id: "xenomit", name: "Xenomit", plural: "Xenomit", icon: "/ASSETS/ORES/XENOMIT.png" }),
  osmium: Object.freeze({ id: "osmium", name: "Osmium", plural: "Osmium", icon: "/ASSETS/ORES/OSMIUM.png" }),
  // Ressources d'assemblage (drops NPC officiels) : atelier, hors soute des 3000.
  scrap: Object.freeze({ id: "scrap", name: "Scrap", plural: "Scrap", icon: "/ASSETS/ORES/SCRAP.png" }),
  mucosum: Object.freeze({ id: "mucosum", name: "Mucosum", plural: "Mucosum", icon: "/ASSETS/ORES/MUCOSUM.png" }),
  plasmide: Object.freeze({ id: "plasmide", name: "Plasmide", plural: "Plasmide", icon: "/ASSETS/ORES/PLASMIDE.png" }),
  prismatium: Object.freeze({ id: "prismatium", name: "Prismatium", plural: "Prismatium", icon: "/ASSETS/ORES/PRISMATIUM.png" }),
  aurus: Object.freeze({ id: "aurus", name: "Aurus", plural: "Aurus", icon: "/ASSETS/ORES/AURUS.png" }),
  bifenon: Object.freeze({ id: "bifenon", name: "Bifenon", plural: "Bifenon", icon: "/ASSETS/ORES/BIFENON.png" }),
  tetrathrin: Object.freeze({ id: "tetrathrin", name: "Tetrathrin", plural: "Tetrathrin", icon: "/ASSETS/ORES/TETRATHRIN.png" }),
  kyhalon: Object.freeze({ id: "kyhalon", name: "Kyhalon", plural: "Kyhalon", icon: "/ASSETS/ORES/KYHALON.png" }),
  schism: Object.freeze({ id: "schism", name: "Schism", plural: "Schism", icon: "/ASSETS/ORES/SCHISM.png" }),
  diametrion: Object.freeze({ id: "diametrion", name: "Diamétrion", plural: "Diamétrion", icon: "/ASSETS/ORES/DIAMETRION.png" }),
  rinusk: Object.freeze({ id: "rinusk", name: "Rinusk", plural: "Rinusk", icon: "/ASSETS/ORES/RINUSK.png" }),
  blacklight_trace: Object.freeze({ id: "blacklight_trace", name: "Traceur Blacklight", plural: "Traceurs Blacklight", icon: "/ASSETS/ORES/BLACKLIGHT_TRACE.png" }),
  mindfire_cerebrum: Object.freeze({ id: "mindfire_cerebrum", name: "Cerebrum Mindfire", plural: "Cerebrum Mindfire", icon: "/ASSETS/ORES/MINDFIRE_CEREBRUM.png" }),
  blacklight_cipher: Object.freeze({ id: "blacklight_cipher", name: "Code secret Black Light", plural: "Codes secrets Black Light", icon: "/ASSETS/ORES/BLACKLIGHT_CIPHER.png" }),
  eternal_fragment: Object.freeze({ id: "eternal_fragment", name: "Fragment éternel", plural: "Fragments éternels", icon: "/ASSETS/ORES/ETERNAL_FRAGMENT.png" }),
  // Bonbons Halloween (event) : stockés en ressources, connectés plus tard.
  candy: Object.freeze({ id: "candy", name: "Bonbon", plural: "Bonbons", icon: "/ASSETS/COLLECTABLES/BONBONS.png" }),
  candy_golden: Object.freeze({ id: "candy_golden", name: "Bonbon doré", plural: "Bonbons dorés", icon: "/ASSETS/COLLECTABLES/BONBONS_DOREE.png" }),
  // Clé du passe de combat (event) : stockée, utilisable plus tard.
  // Icône temporaire en attendant le visuel dédié.
  battlepass_key: Object.freeze({ id: "battlepass_key", name: "Clé du passe", plural: "Clés du passe", icon: "/ASSETS/COLLECTABLES/BATTLEPASS.png" }),
  // Composants intermédiaires d'assemblage (atelier) : fabriqués puis réutilisés.
  nano_condensator: Object.freeze({ id: "nano_condensator", name: "Condensateur nano", plural: "Condensateurs nano", icon: "/ASSETS/CPU/NANO_CONDENSER_100X100.png" }),
  high_frequency_cable: Object.freeze({ id: "high_frequency_cable", name: "Câble haute fréquence", plural: "Câbles haute fréquence", icon: "/ASSETS/CPU/HIGH_FREQUENCY_CABLE_100X100.png" }),
  prismatic_socket: Object.freeze({ id: "prismatic_socket", name: "Prise prismatique", plural: "Prises prismatiques", icon: "/ASSETS/CPU/PRISMATIC_SOCKET_100X100.png" }),
  hybrid_processor: Object.freeze({ id: "hybrid_processor", name: "Processeur hybride", plural: "Processeurs hybrides", icon: "/ASSETS/CPU/HYBRID_PROCESSOR_100X100.png" }),
  nano_case: Object.freeze({ id: "nano_case", name: "Boîte nano", plural: "Boîtes nano", icon: "/ASSETS/CPU/NANO_CASE_100X100.png" }),
  micro_transistor: Object.freeze({ id: "micro_transistor", name: "Micro transistor", plural: "Micro transistors", icon: "/ASSETS/CPU/MICRO_TRANSISTORS_100X100.png" }),
  // Composants CPU Eternels (portails : 1 Eternal Classique CPU = 1 entrée Gate Eternal).
  eternal_cpu: Object.freeze({ id: "eternal_cpu", name: "Eternal Classique CPU", plural: "Eternal Classique CPU", icon: "/ASSETS/CPU/EternalCPU_100X100.png" }),
  eternal_backlight_cpu: Object.freeze({ id: "eternal_backlight_cpu", name: "Eternal Blacklight CPU", plural: "Eternal Blacklight CPU", icon: "/ASSETS/CPU/EternalBlacklightCPU_100X100.webp" }),
  // Base de Combat (atelier) : canons et modules assemblés puis posés sur station.
  station_core: Object.freeze({ id: "station_core", name: "Cœur de base", plural: "Cœurs de base", icon: "/ASSETS/BATTLESTATION/CENTRE.png" }),
  station_laser_1: Object.freeze({ id: "station_laser_1", name: "Laser station Niv. 1", plural: "Lasers station Niv. 1", icon: "/ASSETS/BATTLESTATION/LASER_STATION_NIV_1.png" }),
  station_laser_2: Object.freeze({ id: "station_laser_2", name: "Laser station Niv. 2", plural: "Lasers station Niv. 2", icon: "/ASSETS/BATTLESTATION/LASER_STATION_NIV_2.png" }),
  station_laser_3: Object.freeze({ id: "station_laser_3", name: "Laser station Niv. 3", plural: "Lasers station Niv. 3", icon: "/ASSETS/BATTLESTATION/LASER_STATION_NIV_3.png" }),
  station_rocket_1: Object.freeze({ id: "station_rocket_1", name: "Roquette station Niv. 1", plural: "Roquettes station Niv. 1", icon: "/ASSETS/BATTLESTATION/ROQUETTE_STATION_NIV_1.png" }),
  station_rocket_2: Object.freeze({ id: "station_rocket_2", name: "Roquette station Niv. 2", plural: "Roquettes station Niv. 2", icon: "/ASSETS/BATTLESTATION/ROQUETTE_STATION_NIV_2.png" }),
  station_module_dmg: Object.freeze({ id: "station_module_dmg", name: "Module DMG", plural: "Modules DMG", icon: "/ASSETS/BATTLESTATION/MODULE_DMG.png" }),
  station_module_exp: Object.freeze({ id: "station_module_exp", name: "Module EXP", plural: "Modules EXP", icon: "/ASSETS/BATTLESTATION/MODULE_EXP.png" }),
  station_module_hon: Object.freeze({ id: "station_module_hon", name: "Module HON", plural: "Modules HON", icon: "/ASSETS/BATTLESTATION/MODULE_HON.png" }),
  station_module_rep: Object.freeze({ id: "station_module_rep", name: "Module REP", plural: "Modules REP", icon: "/ASSETS/BATTLESTATION/MODULE_REP.png" }),
  // Feux d'artifice (atelier) : voir SRC/DATA/FIREWORKS.js.
  ...Object.fromEntries(Object.values(FIREWORK_TYPES).map(({ id, name, plural, icon }) => [id, Object.freeze({ id, name, plural, icon })])),
});

export function getResourceName(resourceId, quantity = 1) {
  const resource = RESOURCE_TYPES[resourceId];
  if (resource) return Number(quantity) > 1 ? resource.plural : resource.name;
  return String(resourceId || "Ressource")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function getResourceIcon(resourceId) {
  return RESOURCE_TYPES[resourceId]?.icon || "/ASSETS/CPU/MICRO_TRANSISTORS_100X100.png";
}

// Soute du vaisseau : capacité 3000, occupée par les minerais.
export const CARGO_CAPACITY = 3000;

export const ORE_RESOURCE_IDS = Object.freeze(["palladium", "prometium", "endurium", "terbium", "prometid", "duranium", "promerium", "seprom", "osmium"]);

export function isOreResource(resourceId) {
  return ORE_RESOURCE_IDS.includes(String(resourceId || ""));
}

export function cargoUsed(resources) {
  if (!resources || typeof resources !== "object") return 0;
  let used = 0;
  for (const id of ORE_RESOURCE_IDS) used += Math.max(0, Math.floor(Number(resources[id]) || 0));
  return used;
}

export function cargoFree(resources, capacity = CARGO_CAPACITY) {
  if (UNLIMITED) return UNLIMITED_STOCK; // soute jamais pleine
  return Math.max(0, Math.floor(Number(capacity) || 0) - cargoUsed(resources));
}

// Prix de vente fixes au comptoir pirate (crédits / unité). Palladium = échange uniquement, Xenomit = invendable.
export const ORE_SELL_PRICES = Object.freeze({
  prometium: 20,
  endurium: 30,
  terbium: 50,
  prometid: 100,
  duranium: 150,
  promerium: 500,
  seprom: 750,
  osmium: 15000,
});

// Améliorations d'équipement (onglet Upgrade du vrai DO) : minerai chargé = bonus.
// Charge = 100 unités. Lasers/roquettes : 1/salve. Bouclier/vitesse : 1/60 s.
export const UPGRADE_CHARGE_COST = 100;
export const UPGRADE_STOCK_MAX = UNLIMITED ? UNLIMITED_STOCK : 1000000;

export const UPGRADE_SLOTS = Object.freeze([
  Object.freeze({ id: "laser", name: "Dégâts lasers", unit: "tirs", icon: "/ASSETS/LASERS/lf_3_100x100.png", help: "Charge un minerai sur les lasers : +dégâts à chaque tir. 1 minerai = 10 tirs. Prometid +15 %, Promerium +30 %, Seprom +60 %, Osmium +50 %." }),
  Object.freeze({ id: "rocket", name: "Dégâts roquettes", unit: "tirs", icon: "/COMBAT/ROCKET_SPRITES/PLT-3030_100X100.png", help: "Charge un minerai sur les roquettes : +dégâts par roquette. 1 minerai = 10 tirs. Prometid +15 %, Promerium +30 %, Seprom +60 %, Osmium +50 %." }),
  Object.freeze({ id: "speed", name: "Vitesse", unit: "min", icon: "/ASSETS/ITEMS/G3N-7900.png", help: "Charge un minerai sur les générateurs de vitesse. 1 minerai = 10 minutes. Duranium +10 %, Promerium +20 %." }),
  Object.freeze({ id: "shield", name: "Bouclier", unit: "min", icon: "/ASSETS/ITEMS/SG3N-B03.png", help: "Charge un minerai sur les générateurs de bouclier. 1 minerai = 10 minutes. Duranium +10 %, Promerium +20 %, Seprom +40 %, Osmium +50 %." }),
]);

export const UPGRADE_SLOT_ORES = Object.freeze({
  laser: Object.freeze(["prometid", "promerium", "seprom", "osmium"]),
  rocket: Object.freeze(["prometid", "promerium", "seprom", "osmium"]),
  speed: Object.freeze(["duranium", "promerium"]),
  shield: Object.freeze(["duranium", "promerium", "seprom", "osmium"]),
});

export const UPGRADE_ORE_BONUS = Object.freeze({
  prometid: Object.freeze({ laser: 0.15, rocket: 0.15 }),
  duranium: Object.freeze({ speed: 0.10, shield: 0.10 }),
  promerium: Object.freeze({ laser: 0.30, rocket: 0.30, speed: 0.20, shield: 0.20 }),
  seprom: Object.freeze({ laser: 0.60, rocket: 0.60, shield: 0.40 }),
  osmium: Object.freeze({ laser: 0.50, rocket: 0.50, shield: 0.50 }),
});

// Nombre de minerais entiers encore chargeables (1 minerai = 10 unites).
// Un changement de minerai remplace l'ancien stock, comme le chargement manuel.
export function upgradeOreCapacity(upgrades = {}, slot, ore) {
  if (!(UPGRADE_SLOT_ORES[slot] || []).includes(ore)) return 0;
  const loaded = upgrades?.[slot];
  const stock = String(loaded?.ore) === ore ? Math.max(0, Math.floor(Number(loaded.stock) || 0)) : 0;
  // Illimité : un chargement normal suffit, le serveur remplit ensuite tout.
  if (UNLIMITED) return isUnlimitedAmount(stock) ? 0 : 100_000;
  return Math.max(0, Math.floor((UPGRADE_STOCK_MAX - stock) / 10));
}

// Partager chaque minerai entre les seuls emplacements compatibles choisis.
// Les restes tournent entre eux : trois collectes d'une unite ne vont pas
// toujours au premier emplacement. Aucun stock ni choix n'est modifie ici.
export function planAutoUpgradeCharges(resources = {}, selections = {}, cursors = {}, upgrades = {}) {
  const groups = new Map(), charges = [], nextCursors = { ...cursors };
  for (const { id: slot } of UPGRADE_SLOTS) {
    const ore = String(selections[slot] || '');
    if (!(UPGRADE_SLOT_ORES[slot] || []).includes(ore)) continue;
    if (!groups.has(ore)) groups.set(ore, []);
    groups.get(ore).push(slot);
  }
  for (const [ore, slots] of groups) {
    const raw = Number(resources[ore]);
    if (!Number.isFinite(raw) || raw < 1) continue;
    let remaining = Math.floor(raw);
    const cursor = Math.max(0, Math.floor(Number(cursors[ore]) || 0)) % slots.length;
    const entries = slots.map((slot, index) => ({ slot, index, amount: 0, capacity: upgradeOreCapacity(upgrades, slot, ore) }));
    let active = entries.filter(entry => entry.capacity > 0).sort((a, b) =>
      (a.index - cursor + slots.length) % slots.length - (b.index - cursor + slots.length) % slots.length);
    let nextCursor = cursor;
    while (remaining > 0 && active.length) {
      const share = Math.floor(remaining / active.length);
      if (share === 0) {
        for (const entry of active.slice(0, remaining)) {
          entry.amount++; remaining--;
          nextCursor = (entry.index + 1) % slots.length;
        }
      } else {
        for (const entry of active) {
          const amount = Math.min(share, entry.capacity - entry.amount);
          entry.amount += amount; remaining -= amount;
        }
      }
      active = active.filter(entry => entry.amount < entry.capacity);
    }
    for (const { slot, amount } of entries) if (amount > 0) charges.push({ slot, ore, amount });
    nextCursors[ore] = nextCursor;
  }
  return { charges, cursors: nextCursors };
}

// Raffinage officiel (ratios du client d'origine) : minerais bruts -> minerais nobles.
export const REFINERY_RECIPES = Object.freeze([
  Object.freeze({ id: "prometid", name: "Prometid", inputs: Object.freeze({ prometium: 20, endurium: 10 }), output: Object.freeze({ id: "prometid", amount: 1 }) }),
  Object.freeze({ id: "duranium", name: "Duranium", inputs: Object.freeze({ endurium: 10, terbium: 20 }), output: Object.freeze({ id: "duranium", amount: 1 }) }),
  Object.freeze({ id: "promerium", name: "Promerium", inputs: Object.freeze({ prometid: 10, duranium: 10, xenomit: 1 }), output: Object.freeze({ id: "promerium", amount: 1 }) }),
  Object.freeze({ id: "seprom", name: "Seprom", inputs: Object.freeze({ promerium: 10 }), output: Object.freeze({ id: "seprom", amount: 1 }) }),
  Object.freeze({ id: "osmium", name: "Osmium", inputs: Object.freeze({ seprom: 100 }), output: Object.freeze({ id: "osmium", amount: 1 }) }),
]);

export function getRefineryRecipe(recipeId) {
  return REFINERY_RECIPES.find((recipe) => recipe.id === String(recipeId || "")) || null;
}

// Calcul pur : quantités raffinables avec le stock donné.
export function refineOreOutput(resources, recipe, quantity = 1) {
  const wanted = Math.max(1, Math.floor(Number(quantity) || 1));
  const stock = resources && typeof resources === "object" ? resources : {};
  let possible = wanted;
  for (const [id, perUnit] of Object.entries(recipe?.inputs || {})) {
    const need = Math.max(1, Math.floor(Number(perUnit) || 0));
    possible = Math.min(possible, Math.floor(Math.max(0, Number(stock[id]) || 0) / need));
  }
  return { quantity: Math.max(0, possible), gained: Math.max(0, possible) * Math.max(1, Number(recipe?.output?.amount) || 1) };
}

// Ajout plafonné par la soute. Les ressources non-minerais (atelier) ne passent pas par la soute.
export function cargoAdd(resources, resourceId, amount, capacity = CARGO_CAPACITY) {
  const cap = Math.max(0, Math.floor(Number(capacity) || 0));
  const wanted = Math.max(0, Math.floor(Number(amount) || 0));
  if (wanted <= 0) return { added: 0, blocked: 0, full: cargoFree(resources, cap) <= 0 };
  if (!isOreResource(resourceId)) return { added: wanted, blocked: 0, full: false };
  const free = cargoFree(resources, cap);
  const added = Math.min(wanted, free);
  return { added, blocked: wanted - added, full: free <= 0 };
}
