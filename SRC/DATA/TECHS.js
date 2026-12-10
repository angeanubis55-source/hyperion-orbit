// Techs (high tech) consommables : stock data.techs (tenu par le serveur),
// 1 activation acceptée = 1 unité. Pas d'onglet boutique : elles se
// fabriquent dans l'assemblage (recettes ci-dessous).
//
// Recettes d'après darkorbitwiki.com/equipment/tech-items :
// - recette « crédits » = prix uridium officiel x1000 (convention du jeu) ;
// - recette « ressources » = disques de log + seprom + crédits officiels.
// Niveau 2 (Shield Backup 2, Battle Repair Bot 2) : x10 du niveau 1.
// Speed Burst, Frost Field et NPC Bomb n'ont pas de recette officielle
// (event / GG) : coûts alignés sur une tech de même calibre.

const DEFINITIONS = [
  // [clé dock, skill serveur, nom, icône, rareté, description, crédits, recette ressources | null]
  ["shield-backup", "ability_tech_shield_backup", "Shield Backup", "ASSETS/CONTROL_MENU/tech_backup-shields.png", "rare",
    "Restaure jusqu'à 150 000 de bouclier.", 2800000, { logDisks: 2, seprom: 250, credits: 500000 }],
  ["shield-backup-2", "ability_tech_shield_backup_2", "Shield Backup 2", "ASSETS/CONTROL_MENU/tech_shield-backup2.png", "legendary",
    "Restaure jusqu'à 300 000 de bouclier.", 28000000, { logDisks: 20, seprom: 2500, credits: 5000000 }],
  ["battle-repair-bot", "ability_tech_battle_repair", "Battle Repair Bot", "ASSETS/CONTROL_MENU/tech_battle-repair-bot.png", "rare",
    "Répare 10 000 PV par seconde pendant 15 secondes.", 2800000, { logDisks: 2, seprom: 250, credits: 500000 }],
  ["battle-repair-bot-2", "ability_tech_battle_repair_2", "Battle Repair Bot 2", "ASSETS/CONTROL_MENU/tech_battle-repair-bot2.png", "legendary",
    "Répare 30 000 PV par seconde pendant 10 secondes.", 28000000, { logDisks: 20, seprom: 2500, credits: 5000000 }],
  ["chain-impulse", "ability_tech_chain_impulse", "Chain Impulse", "ASSETS/CONTROL_MENU/tech_chain-impulse.png", "rare",
    "Au prochain tir : 30 000 dégâts sur 12 ennemis maximum autour du vaisseau.", 1800000, { logDisks: 1, seprom: 200, credits: 500000 }],
  ["energy-leech", "ability_tech_energy_leech", "Energy Leech", "ASSETS/CONTROL_MENU/tech_energy-leech.png", "epic",
    "10 % des dégâts infligés rendus en coque pendant 30 minutes.", 6500000, { logDisks: 5, seprom: 500, credits: 1000000 }],
  ["precision-targeter", "ability_tech_precision_targeter", "Precision Targeter", "ASSETS/CONTROL_MENU/tech_precision-targeter.png", "rare",
    "100 % de précision des roquettes pendant 60 minutes.", 250000, null],
  ["speed-burst", "ability_tech_speed_burst", "Speed Burst", "ASSETS/CONTROL_MENU/tech_speed-burst.png", "rare",
    "Vitesse 900 pendant 2 secondes.", 1800000, { logDisks: 1, seprom: 200, credits: 500000 }],
  ["frost-field", "ability_tech_frost_field", "Frost Field", "ASSETS/CONTROL_MENU/tech_frost-field.png", "rare",
    "Ralentit de 50 % les ennemis autour du vaisseau pendant 2 secondes.", 2800000, { logDisks: 2, seprom: 250, credits: 500000 }],
  ["npc-bomb", "ability_tech_npc_bomb", "NPC Bomb", "ASSETS/CONTROL_MENU/tech_npc-nuke.png", "epic",
    "100 000 dégâts aux NPC autour toutes les 10 secondes pendant 60 secondes.", 6500000, { logDisks: 5, seprom: 500, credits: 1000000 }],
];

// Prix en crédits x10 (les deux recettes) ; disques de log et seprom inchangés.
const TECH_PRICE_MULT = 10;

export const TECH_TYPES = Object.freeze(Object.fromEntries(DEFINITIONS.map(([key, skill, name, icon, rarity, desc, baseCredits, baseRes]) => {
  const credits = baseCredits * TECH_PRICE_MULT;
  const res = baseRes ? { ...baseRes, credits: baseRes.credits * TECH_PRICE_MULT } : null;
  return [key,
  // icon : petite icône du dock (38 px) ; art : grande image (assemblage).
  Object.freeze({ key, skill, name, icon, art: `ASSETS/TECHS/${key}.png`, rarity, desc, credits, res })];
})));

const BY_SKILL = Object.freeze(Object.fromEntries(Object.values(TECH_TYPES).map(t => [t.skill, t.key])));
export function techKeyForSkill(skill) {
  return BY_SKILL[String(skill || "").toLowerCase()] || null;
}

export function techStock(user, key) {
  return Math.max(0, Math.floor(Number(user?.techs?.[key]) || 0));
}

// Recettes d'assemblage (CRAFTING.js) : une « crédits » + une « ressources ».
export const TECH_RECIPES = Object.freeze(Object.values(TECH_TYPES).flatMap(t => {
  const out = [Object.freeze({
    id: `craft_tech_${t.key}`,
    name: t.res ? `${t.name} · Crédits` : t.name,
    description: t.desc,
    rarity: t.rarity,
    costs: Object.freeze({ credits: t.credits }),
    output: Object.freeze({ techs: Object.freeze({ [t.key]: 1 }) }),
  })];
  if (t.res) out.push(Object.freeze({
    id: `craft_tech_${t.key}_res`,
    name: `${t.name} · Ressources`,
    description: t.desc,
    rarity: t.rarity,
    costs: Object.freeze({ credits: t.res.credits, logDisks: t.res.logDisks, resources: Object.freeze({ seprom: t.res.seprom }) }),
    output: Object.freeze({ techs: Object.freeze({ [t.key]: 1 }) }),
  }));
  return out;
}));
