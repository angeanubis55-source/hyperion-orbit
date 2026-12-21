"use strict";

export function collectableBotRewardMultiplier(type, botActive) {
  if (botActive !== true) return 1;
  const exempt = new Set(["Palladium_Ore", "Sun_Box", "Mindfire_Sun_Box", "Mindfire_X_Sun_Box"]);
  return exempt.has(String(type || "")) ? 1 : 0.25;
}

// Booty box : maps des Bonus Box, 10 par map, active seulement le jour de
// sa couleur (event "booty", voir SRC/DATA/BOOTY.js).
const BONUS_BOX_DENY_MAPS = Object.freeze(["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "low", "qz", "hades", "5-2", "1-bl", "2-bl", "3-bl", "x-bl"]);
function bootyBox(boxType, folder, name, w, h, exclusiveRewards) {
  return {
    name,
    event: "booty",
    boxType,
    // Ouverture : 5 s immobile sur la box (seul un déplacement annule).
    collectHoldSec: 5,
    maps: "*",
    denyMaps: BONUS_BOX_DENY_MAPS,
    qty: 10,
    spawnBatch: 10,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    respawnDelaySec: 60,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: `ASSETS/COLLECTABLES/${folder}/`,
      frames: 25,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w,
      h,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    exclusiveRewards,
  };
}

// Contenu d'une booty box (Green Pirate Chest officiel) : 1 lot tiré au
// hasard parmi uridium (en crédits, x1000), munitions MCB-25 / MCB-50 /
// UCB-100 / SAB-50 / RSB-75, énergie GG, logfiles, booster (1 à 10 h) et composants
// d'assemblage (condensateur nano, câble HF, prise prismatique, processeur
// hybride, boîte nano, micro transistor). Même table pour toutes
// les couleurs, avec de petits paliers (BOOTY_TIERS).
// Paliers par couleur (petits écarts) : qty = multiplicateur des quantités,
// rare = multiplicateur des chances des lots rares (RSB-75, logfiles,
// booster, mine / extra, équipement).
const BOOTY_TIERS = Object.freeze({
  green: Object.freeze({ qty: 1, rare: 1 }),
  redBlue: Object.freeze({ qty: 1.5, rare: 1.25 }),
  silver: Object.freeze({ qty: 2, rare: 1.5 }),
  gold: Object.freeze({ qty: 3, rare: 2 }),
});
// Lot spécial ultra rare (~0,1 %) par couleur, donné par le serveur :
// rouge = design Havoc, bleue = design Hercules, dorée = drone Apis ou Zeus
// (celui qu'on n'a pas ; les deux possédés => booster DLB au hasard 10 h).
const BOOTY_SPECIALS = Object.freeze({
  red: "design:havoc",
  blue: "design:hercules",
  gold: "apisZeus",
});
const BOOTY_SPECIAL_WEIGHT = 0.15;
function bootyLoot(tier, special = null) {
  const t = BOOTY_TIERS[tier] || BOOTY_TIERS.green;
  const r = (min, max) => [Math.round(min * t.qty), Math.round(max * t.qty)];
  const rare = (w) => w * t.rare;
  // Équipement (lasers, bouclier, générateur) : toujours 1 exemplaire.
  const itemQty = [1, 1];
  return [
    { weight: 15, reward: { credits: r(100000, 1000000) } },
    { weight: 18, reward: { ammo: { x2: r(500, 2000) } } },
    { weight: 18, reward: { ammo: { x3: r(300, 1500) } } },
    { weight: 14, reward: { ammo: { x4: r(100, 500) } } },
    { weight: 14, reward: { ammo: { sab: r(300, 1500) } } },
    { weight: rare(8), reward: { ammo: { x6: r(50, 250) } } },
    { weight: 8, reward: { galaxyEnergy: r(1, 3) } },
    { weight: rare(5), reward: { logDisks: r(1, 10) } },
    { weight: 8, reward: { resources: { xenomit: r(10, 500) } } },
    // Booster au hasard parmi ceux vendus en boutique : 1 à 10 h, ajoutées
    // à son timer comme un achat.
    { weight: rare(8), reward: { randomBoosterHours: [1, 10] } },
    // Mine ou extra au hasard (ACM, DDM, SABM, EMP-M, SLM, IM, IEM, ISH,
    // SMB, CL04K) : 1 à 10, stock serveur => tiré et donné par le serveur.
    { weight: rare(8), reward: { randomStock: [1, 10] } },
    // Équipement (inventaire serveur => donné par le serveur).
    { weight: rare(4), reward: { serverItem: "laser_lf3", qty: itemQty } },
    { weight: rare(2), reward: { serverItem: "laser_lf4", qty: itemQty } },
    { weight: rare(1), reward: { serverItem: "laser_lf5", qty: itemQty } },
    { weight: rare(2), reward: { serverItem: "shd_sg3nb02", qty: itemQty } },
    { weight: rare(2), reward: { serverItem: "spd_g3n7900", qty: itemQty } },
    // Composants d'assemblage (atelier).
    { weight: 3, reward: { resources: { nano_condensator: r(1, 3) } } },
    { weight: 3, reward: { resources: { high_frequency_cable: r(1, 3) } } },
    { weight: 3, reward: { resources: { prismatic_socket: r(1, 3) } } },
    { weight: 3, reward: { resources: { hybrid_processor: r(1, 3) } } },
    { weight: 3, reward: { resources: { nano_case: r(1, 3) } } },
    { weight: 3, reward: { resources: { micro_transistor: r(1, 3) } } },
    ...(special ? [{ weight: BOOTY_SPECIAL_WEIGHT, reward: { serverSpecial: special } }] : []),
  ];
}

// Toutes les ressources collectables du jeu sont centralisées ici.
// Pour en ajouter une, duplique une entrée et adapte son sprite, ses cartes et ses récompenses.
export const COLLECTABLE_TYPES = Object.freeze({
  Cargo_Box: {
    name: "Cargo Box",
    maps: "*",
    qty: 0,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 60,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/CARGO_BOX/",
      frames: 32,
      firstNumber: 1,
      ext: ".png",
      fps: 35,
      w: 128,
      h: 128,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { npc_debris: [1, 3] } },
  },

  Bonus_Box: {
    name: "Bonus Box",
    maps: "*",
    // GG / Low / QZ : aucune box ambiente, uniquement cargo + drops NPC.
    denyMaps: BONUS_BOX_DENY_MAPS,
    qty: 50,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    // Pas de délai de réapparition : respawn immédiat (même table en normal / battle).
    respawnDelaySec: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/BONUS_BOX/",
      frames: 25,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 108,
      h: 72,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    exclusiveRewards: [
      { weight: 15, reward: { credits: [5000, 10000] } },
      { weight: 10, reward: { galaxyEnergy: [1, 3] } },
      { weight: 28, reward: { ammo: { x2: [20, 60] } } },
      { weight: 18, reward: { ammo: { x3: [10, 30] } } },
      { weight: 14, reward: { ammo: { sab: [5, 25] } } },
      { weight: 10, reward: { rockets: { plt2021: [2, 8] } } },
      { weight: 3, reward: { ammo: { x4: [5, 15] } } },
      { weight: 2, reward: { resources: { xenomit: [25, 75] } } },
    ],
  },

  // Booty box pirates (SRC/DATA/BOOTY.js) : 10 par map, mêmes maps que les
  // Bonus Box, une couleur par jour (heure de Paris), toute l'année. Il faut
  // 1 clé booty de la même couleur (boutique, onglet Extras) pour l'ouvrir.
  Green_Booty_Box: bootyBox("Green_Booty_Box", "GREEN_BOOTY_BOX", "Boîte Verte", 75, 62, bootyLoot("green")),
  Red_Booty_Box: bootyBox("Red_Booty_Box", "RED_BOOTY_BOX", "Boîte Rouge", 73, 58, bootyLoot("redBlue", BOOTY_SPECIALS.red)),
  Blue_Booty_Box: bootyBox("Blue_Booty_Box", "BLUE_BOOTY_BOX", "Boîte Bleue", 73, 58, bootyLoot("redBlue", BOOTY_SPECIALS.blue)),
  Silver_Booty_Box: bootyBox("Silver_Booty_Box", "SILVER_BOOTY_BOX", "Boîte Argent", 77, 61, bootyLoot("silver")),
  Gold_Booty_Box: bootyBox("Gold_Booty_Box", "GOLD_BOOTY_BOX", "Boîte Dorée", 75, 62, bootyLoot("gold", BOOTY_SPECIALS.gold)),

  Astral_Prime_Box: {
    name: "Bonus Box",
    maps: "MAUDITE",
    qty: 100,
    spawnBatch: 100,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    respawnDelaySec: 60,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/ASTRAL_PRIME_BOX/",
      frames: 26,
      firstNumber: 1,
      ext: ".png",
      fps: 25,
      w: 110,
      h: 110,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { ammo: { x4: [800, 1100] } },
  },

  Hybrid_Alloy_Box: {
    name: "Alliage hybride",
    maps: "*",
    qty: 0,
    spawnBatch: 100,
    minSpacing: 1,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/HYBRID_ALLOY_BOX/",
      frames: 40,
      firstNumber: 1,
      ext: ".png",
      fps: 25,
      w: 96,
      h: 128,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { hybrid_alloy: [1, 3] } },
  },

  Palladium_Ore: {
    name: "Palladium",
    maps: ["5-2"],
    qty: 300,
    spawnBatch: 300,
    minSpacing: 10,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    respawnDelaySec: 10,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/PALLADIUM_ORE/",
      frames: 27,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 76,
      h: 76,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { palladium: [1, 1] } },
  },

  // Ressources d'assemblage : qty 0 = jamais en ambient, uniquement drop NPC
  // (quantité fixée au spawn via NPC_ASSEMBLY.js).

  Scrap_Box: {
    name: "Scrap",
    maps: "*",
    qty: 0,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/SCRAP_BOX/",
      frames: 39,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 107,
      h: 160,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { scrap: [1, 1] } },
  },


  Mucosum_Box: {
    name: "Mucosum",
    maps: "*",
    qty: 0,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/MUCOSUM_BOX/",
      frames: 40,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 160,
      h: 160,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { mucosum: [1, 1] } },
  },

  // TODO plasmide : sprite boltrum en attendant les vrais fichiers (écraser
  // ASSETS/COLLECTABLES/PLASMIDE_BOX/ quand ils sont trouvés).

  Plasmide_Box: {
    name: "Plasmide",
    maps: "*",
    qty: 0,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/PLASMIDE_BOX/",
      frames: 48,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 107,
      h: 106,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { plasmide: [1, 1] } },
  },


  Prismatium_Box: {
    name: "Prismatium",
    maps: "*",
    qty: 0,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/PRISMATIUM_BOX/",
      frames: 38,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 160,
      h: 160,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { prismatium: [1, 1] } },
  },


  Aurus_Box: {
    name: "Aurus",
    maps: "*",
    qty: 0,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/AURUS_BOX/",
      frames: 40,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 107,
      h: 107,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { aurus: [1, 1] } },
  },


  Bifenon_Box: {
    name: "Bifenon",
    maps: "*",
    qty: 0,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/BIFENON_BOX/",
      frames: 15,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 64,
      h: 64,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { bifenon: [1, 1] } },
  },


  Tetrathrin_Box: {
    name: "Tetrathrin",
    maps: "*",
    qty: 0,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/TETRATHRIN_BOX/",
      frames: 20,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 64,
      h: 64,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { tetrathrin: [1, 1] } },
  },


  Kyhalon_Box: {
    name: "Kyhalon",
    maps: "*",
    qty: 0,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/KYHALON_BOX/",
      frames: 20,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 64,
      h: 64,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { kyhalon: [1, 1] } },
  },

  // Box lâchée par l'Invoke XVI à sa mort (jamais en ambient).
  // Contenu : Rinusk 55-80 + Traceurs 30-40 + Fragments éternels 30-50.
  Sun_Box: {
    name: "Sun Box",
    maps: "*",
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/BONUS_BOX_SUN/",
      frames: 20,
      firstNumber: 1,
      ext: ".png",
      fps: 12,
      w: 96,
      h: 96,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { rinusk: [55, 80], blacklight_trace: [30, 40], eternal_fragment: [30, 50] } },
  },

  // Pumpkin Box Halloween : mêmes maps / nombre / logique que les Bonus
  // Box, uniquement pendant l'event (flag `event`, voir gating moteur).
  // Loot : énergie GG x5, munitions x2, roquettes x2, crédits, bonbons.
  Pumpkin_Box: {
    name: "Pumpkin Box",
    maps: "*",
    // Mêmes exclusions que les Bonus Box (GG / Low / QZ / 5-2 / BL...).
    // MAUDITE exclue : pas de box Halloween sur la map maudite.
    denyMaps: ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "low", "qz", "hades", "5-2", "1-bl", "2-bl", "3-bl", "x-bl", "maudite"],
    event: "halloween",
    qty: 50,
    spawnBatch: 50,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    respawnDelaySec: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/PUMPKIN_BOX/",
      frames: 26,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 100,
      h: 100,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    exclusiveRewards: [
      { weight: 150, reward: { credits: [15000, 30000] } },
      { weight: 100, reward: { galaxyEnergy: [10, 29] } },
      { weight: 280, reward: { ammo: { x2: [120, 360] } } },
      { weight: 180, reward: { ammo: { x3: [60, 180] } } },
      { weight: 140, reward: { ammo: { sab: [30, 150] } } },
      { weight: 100, reward: { rockets: { plt2021: [12, 48] } } },
      { weight: 30, reward: { ammo: { x4: [30, 90] } } },
      // Bonbons rares en pumpkin (la source principale = les box des NPC).
      { weight: 20, reward: { resources: { candy: [1, 3], candy_golden: [1, 3] } } },
      // Clé du passe : 0,1 % (jamais doublée par les boosters).
      { weight: 1, reward: { resources: { battlepass_key: [1, 1] } } },
    ],
  },

  // Winter Gift Box (hiver, 02/11 00h01 -> 31/01 23h59 Paris) : même
  // logique que les Pumpkin Box d'Halloween (mêmes maps / respawn, 25 par map,
  // flag `event`). Loot : celui de la Pumpkin divisé par 2 (arrondi, min 1),
  // mêmes chances, sans les bonbons ni la clé du passe Halloween.
  Winter_Gift_Box: {
    name: "Winter Gift Box",
    maps: "*",
    // Mêmes exclusions que les Pumpkin Box (GG / Low / QZ / 5-2 / BL / MAUDITE).
    denyMaps: ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "low", "qz", "hades", "5-2", "1-bl", "2-bl", "3-bl", "x-bl", "maudite"],
    event: "winter",
    qty: 25,
    spawnBatch: 25,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    respawnDelaySec: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/WINTER_GIFT_BOX/",
      frames: 31,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 100,
      h: 100,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    exclusiveRewards: [
      { weight: 150, reward: { credits: [7500, 15000] } },
      { weight: 100, reward: { galaxyEnergy: [5, 15] } },
      { weight: 280, reward: { ammo: { x2: [60, 180] } } },
      { weight: 180, reward: { ammo: { x3: [30, 90] } } },
      { weight: 140, reward: { ammo: { sab: [15, 75] } } },
      { weight: 100, reward: { rockets: { plt2021: [6, 24] } } },
      { weight: 30, reward: { ammo: { x4: [15, 45] } } },
    ],
  },

  // Thanksgiving Box (micro-event du 23 au 29/11, SRC/DATA/THANKSGIVING.js) :
  // mêmes maps / respawn / 25 par map que les Winter Gift Box (flag `event`).
  // Loot : celui de la Winter Gift Box x1,5, mêmes chances.
  Thanksgiving_Box: {
    name: "Thanksgiving Box",
    maps: "*",
    denyMaps: ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "low", "qz", "hades", "5-2", "1-bl", "2-bl", "3-bl", "x-bl", "maudite"],
    event: "thanksgiving",
    qty: 25,
    spawnBatch: 25,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    respawnDelaySec: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/THANKSGIVING_BOX/",
      frames: 25,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 80,
      h: 80,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    exclusiveRewards: [
      { weight: 150, reward: { credits: [11250, 22500] } },
      { weight: 100, reward: { galaxyEnergy: [8, 23] } },
      { weight: 280, reward: { ammo: { x2: [90, 270] } } },
      { weight: 180, reward: { ammo: { x3: [45, 135] } } },
      { weight: 140, reward: { ammo: { sab: [23, 113] } } },
      { weight: 100, reward: { rockets: { plt2021: [9, 36] } } },
      { weight: 30, reward: { ammo: { x4: [23, 68] } } },
    ],
  },

  // Box de Noël : drop de chaque NPC tué dans la GG d'hiver (100 %), points
  // givrés selon la vie max du NPC (winterFrostPoints, WINTER_CONVOY.js),
  // cumulés sur le compte (user.winter.frostPoints) pour le classement Winter.
  // Pas de spawn ambiant (qty 0), reste au sol indéfiniment (pas de timer).
  Christmas_Box: {
    name: "Box de Noël",
    maps: ["winter"],
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/CHRISTMAS_BOX/",
      frames: 20,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 96,
      h: 100,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: {} },
  },

  // Box de Cucurbitors : drop des Curcubitors normaux (100 %), bonbons uniquement.
  // Reste au sol indéfiniment (pas de timer).
  // Jamais sur la map maudite.
  Cucurbitor_Box: {
    name: "Box de Cucurbitors",
    maps: "*",
    denyMaps: ["maudite"],
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/CUCURBITOR_BOX/",
      frames: 25,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 80,
      h: 80,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { candy: [2, 4] } },
  },

  // Box Strike : 1 module Commun.
  // Drop rare du Hitac Givré / Minion Givré (jamais en ambient) : une seule
  // box partagée, le premier qui la ramasse gagne un module (tiré serveur).
  Strike_Box: {
    name: "Box Strike",
    maps: "*",
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    respawnDelaySec: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/STRIKE_BOX/",
      frames: 36,
      firstNumber: 1,
      ext: ".png",
      fps: 24,
      w: 120,
      h: 125,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: {} },
  },

  // Box Strike Medium : 1 module Commun ou Rare.
  // Drop rare du Hitac Givré / Minion Givré (jamais en ambient) : une seule
  // box partagée, le premier qui la ramasse gagne un module (tiré serveur).
  Strike_Box_Medium: {
    name: "Box Strike Medium",
    maps: "*",
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    respawnDelaySec: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/STRIKE_BOX_MEDIUM/",
      frames: 36,
      firstNumber: 1,
      ext: ".png",
      fps: 24,
      w: 120,
      h: 125,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: {} },
  },

  // Box Strike Big : 1 module Épique ou Légendaire.
  // Drop rare du Hitac Givré / Minion Givré (jamais en ambient) : une seule
  // box partagée, le premier qui la ramasse gagne un module (tiré serveur).
  Strike_Box_Big: {
    name: "Box Strike Big",
    maps: "*",
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    respawnDelaySec: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/STRIKE_BOX_BIG/",
      frames: 36,
      firstNumber: 1,
      ext: ".png",
      fps: 24,
      w: 120,
      h: 125,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: {} },
  },

  // Box de Boss Cucurbitors : drop des Boss Curcubitors (100 %), bonbons uniquement.
  // Reste au sol indéfiniment (pas de timer).
  // Jamais sur la map maudite.
  Boss_Cucurbitor_Box: {
    name: "Box de Boss Cucurbitors",
    maps: "*",
    denyMaps: ["maudite"],
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/BOSS_CUCURBITOR_BOX/",
      frames: 25,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 120,
      h: 120,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: { resources: { candy: [4, 8], candy_golden: [2, 5] } },
  },

  // Hiver Éternel (21/12 -> 03/01) : box lâchée par les Snowborns (100 %).
  // Un seul lot au hasard : crédits, munitions x2/x3, roquettes ou un peu
  // d'énergie GG. Reste au sol (pas de timer), jamais sur la map maudite.
  Snowborn_Box: {
    name: "Box de Snowborn",
    // Palier par map (comme les NPC) : contenu x-8 = 100 %, réduit en
    // dessous, pour éviter de farmer les petites maps.
    mapTierMult: Object.freeze({ 3: 0.15, 4: 0.25, 5: 0.4, 6: 0.6, 7: 0.8, 8: 1 }),
    maps: "*",
    denyMaps: ["maudite"],
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/SNOWBORN_BOX/",
      frames: 10,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 107,
      h: 80,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    exclusiveRewards: [
      { weight: 250, reward: { credits: [10000, 25000] } },
      { weight: 280, reward: { ammo: { x2: [100, 300] } } },
      { weight: 200, reward: { ammo: { x3: [50, 150] } } },
      { weight: 170, reward: { rockets: { plt2021: [10, 40] } } },
      { weight: 100, reward: { galaxyEnergy: [3, 8] } },
    ],
  },

  // Hiver Éternel : coffre PERSONNEL du Frostfather (top dégâts, comme la
  // box des Boss Curcubitors). Un lot au hasard, plus gros (×10 : le
  // Frostfather tape fort au canon électrique) ; clé du passe rare.
  Frostfather_Chest: {
    name: "Coffre de Frostfather",
    // Palier par map (comme les NPC) : contenu x-8 = 100 %, réduit en
    // dessous, pour éviter de farmer les petites maps.
    mapTierMult: Object.freeze({ 3: 0.15, 4: 0.25, 5: 0.4, 6: 0.6, 7: 0.8, 8: 1 }),
    maps: "*",
    denyMaps: ["maudite"],
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 34,
    pickupRadius: 60,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/FROSTFATHER_CHEST/",
      frames: 25,
      firstNumber: 1,
      ext: ".png",
      fps: 20,
      w: 140,
      h: 140,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    exclusiveRewards: [
      { weight: 220, reward: { credits: [1500000, 4000000] } },
      { weight: 200, reward: { ammo: { x4: [1500, 4000] } } },
      { weight: 200, reward: { ammo: { sab: [3000, 8000] } } },
      { weight: 180, reward: { ammo: { x3: [4000, 10000] } } },
      { weight: 150, reward: { galaxyEnergy: [200, 500] } },
      // Clé du passe : 5 % en x-8 (50 / 1000, jamais doublée par les
      // boosters) ; chance réduite selon le palier de la map (tierWeight).
      { weight: 50, tierWeight: true, reward: { resources: { battlepass_key: [1, 1] } } },
    ],
  },

  // Box lâchée par le Mindfire Behemoth à sa mort (jamais en ambient).
  // Officiel : Rinusk 100-120 + Trace 120-140 + Cerebrum 30-45 +
  // EXP 8.5-12.5M + Honneur 52.5-72.5k + Crédits 16.5-22.5M + Uridium 5400-5900.
  // Pas d'uridium en jeu : converti en crédits x10000, donc crédits
  // 70 500 000 - 81 500 000 (16.5M+54M -> 22.5M+59M).
  // Custom : Rinusk 1500-2500 + Fragments éternels 250-350.
  Mindfire_Sun_Box: {
    name: "Sun Box",
    maps: "*",
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/BONUS_BOX_SUN/",
      frames: 20,
      firstNumber: 1,
      ext: ".png",
      fps: 12,
      w: 96,
      h: 96,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: {
      credits: [70500000, 81500000],
      exp: [8500000, 12500000],
      honor: [52500, 72500],
      resources: { rinusk: [1500, 2500], blacklight_trace: [120, 140], mindfire_cerebrum: [30, 45], eternal_fragment: [250, 350] },
    },
  },

  // Box lâchée par l'Ultra Mindfire Behemoth (centre de X-BL) : contenu x4
  // de la Sun Box du Mindfire.
  Mindfire_X_Sun_Box: {
    name: "Sun Box Ultra",
    maps: "*",
    qty: 0,
    spawnBatch: 1,
    minSpacing: 100,
    avoidPlayer: 0,
    npcDespawnAfter: 0,
    r: 30,
    pickupRadius: 50,
    bob: 5,
    sprite: {
      path: "ASSETS/COLLECTABLES/BONUS_BOX_SUN/",
      frames: 20,
      firstNumber: 1,
      ext: ".png",
      fps: 12,
      w: 96,
      h: 96,
      scale: 1,
      randomStart: true,
      glow: false,
    },
    rewards: {
      credits: [282000000, 326000000],
      exp: [34000000, 50000000],
      honor: [210000, 290000],
      resources: { rinusk: [6000, 10000], blacklight_trace: [480, 560], mindfire_cerebrum: [120, 180], eternal_fragment: [1000, 1400] },
    },
  },
});

export const COLLECTABLE_SPAWN = Object.freeze({
  enabled: true,
  interval: 1,
  spawnBatch: 5,
  avoidPlayer: 700,
  minSpacing: 130,
});
