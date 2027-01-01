"use strict";
// Titres de joueur : affichables sous le pseudo, visibles par tous.
// Déblocage via quêtes (reward.titles) ou objectifs (kills).
// Chaque titre : { id, name, desc, color, req }
// req: { type: "always" } | { type: "kills", count } | { type: "quest", questId } | { type: "quests", count }
//    | { type: "npc", npc: [préfixes], count } (kills par famille : "npc_Boss" compte npc_Boss_*)
//    | { type: "gate", gateId, count? } | { type: "gatesTotal", count } | { type: "playtime", hours }
//    | { type: "age", days } | { type: "ships", count } | { type: "drones", count } | { type: "droneType", drone }
//    | { type: "faction", faction, level } | { type: "deaths", count } | { type: "creditsExact", count }
//    | { type: "pacifist", hours } | { type: "radiationDeaths", count } | { type: "zoologist", npc, count }
//    | { type: "allGates", gates } | { type: "droneElite", count, exp } | { type: "secret" } (débloqué uniquement par SECRET_TITLES.js)
// secret: true = titre masqué (« ??? ») dans la fenêtre et le wiki tant qu'il n'est pas obtenu.

// Rareté : commun (jaune pâle), utilitaire (jaune pâle, le vert est supprimé), dur (violet), légendaire (rouge).
export const TITLE_RARITIES = Object.freeze({
  commun: Object.freeze({ id: "commun", name: "Commun", color: "#ffe9a3" }),
  utilitaire: Object.freeze({ id: "utilitaire", name: "Utilitaire", color: "#ffe9a3" }),
  dur: Object.freeze({ id: "dur", name: "Dur", color: "#c77dff" }),
  legendaire: Object.freeze({ id: "legendaire", name: "Légendaire", color: "#ff5d5d" }),
  // Titres secrets (easter eggs) : nom, rareté et condition cachés (« ??? »)
  // tant qu'ils ne sont pas débloqués.
  secret: Object.freeze({ id: "secret", name: "Secret", color: "#ffffff" }),
});

// Texte affiché à la place d'un titre secret non débloqué.
export const SECRET_TITLE_MASK = "???";

export const TITLE_DEFINITIONS = Object.freeze([
  // --- Commun (jaune pâle) : débuts, patrouilles, premiers contrats ---
  Object.freeze({ id: "recrue", name: "Recrue", desc: "Tout pilote commence ici.", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "always" }) }),
  Object.freeze({ id: "joueur_beta", name: "Joueur de la Beta", desc: "Compte créé pendant la bêta.", color: "#A0662F", rarity: "commun", req: Object.freeze({ type: "beta" }) }),
  Object.freeze({ id: "bleu", name: "Né du vide", desc: "Terminer « Baptême du vide ».", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "quest", questId: "cadet_contact" }) }),
  Object.freeze({ id: "chasseur", name: "Prédateur", desc: "100 NPC détruits.", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "kills", count: 100 }) }),
  Object.freeze({ id: "cadet", name: "Chasseur d'ombres", desc: "Terminer « Chasse aux ombres ».", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "quest", questId: "cadet_saimon" }) }),
  Object.freeze({ id: "nettoyeur", name: "Nettoyeur", desc: "Terminer une chasse intensive aux Streuners.", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "quest", questId: "hard_streuner" }) }),
  Object.freeze({ id: "pisteur", name: "Purgeur", desc: "Terminer « Purge orbitale ».", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "quest", questId: "low_mix" }) }),
  Object.freeze({ id: "convoyeur", name: "Pillard", desc: "Terminer « La grande rafle ».", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "quest", questId: "collector_route" }) }),
  Object.freeze({ id: "initie_bl", name: "Initié Blacklight", desc: "Terminer « Délimitation » (BL-01).", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "quest", questId: "bl_01" }) }),
  // --- Utilitaire (vert) : campagnes, exploration, Gates courantes ---
  Object.freeze({ id: "rodeur", name: "Rôdeur", desc: "500 NPC détruits.", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "kills", count: 500 }) }),
  Object.freeze({ id: "veteran", name: "Vétéran", desc: "1 000 NPC détruits.", color: "#ffe9a3", rarity: "utilitaire", req: Object.freeze({ type: "kills", count: 1000 }) }),
  Object.freeze({ id: "sergent", name: "Brise-blindé", desc: "Terminer « Épreuve du blindé ».", color: TITLE_RARITIES.commun.color, rarity: "commun", req: Object.freeze({ type: "quest", questId: "cadet_devolarium" }) }),
  Object.freeze({ id: "decapiteur", name: "Décapiteur", desc: "Terminer « Décapitation ».", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "low_bosses" }) }),
  Object.freeze({ id: "cartographe", name: "Outremur", desc: "Terminer « Au-delà du mur ».", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "upper_tour" }) }),
  Object.freeze({ id: "flibustier", name: "Flibustier", desc: "Terminer « Enfer 5-2 ».", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "pirate_entry" }) }),
  Object.freeze({ id: "echantillonneur", name: "Disséqueur", desc: "Terminer « Prélèvements interdits ».", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "blighted_sample" }) }),
  Object.freeze({ id: "porte_alpha", name: "Conquérant Alpha", desc: "Terminer la Galaxy Gate Alpha.", color: "#ffe9a3", rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "gate_alpha" }) }),
  Object.freeze({ id: "porte_beta", name: "Conquérant Beta", desc: "Terminer la Galaxy Gate Beta.", color: "#ffe9a3", rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "gate_beta" }) }),
  Object.freeze({ id: "raz_de_maree", name: "Raz-de-marée", desc: "Terminer « Océan de débris ».", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "extreme_streuner" }) }),
  Object.freeze({ id: "explorateur_bl", name: "Abyssal", desc: "Terminer « Sous la surface » (BL-10).", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "bl_10" }) }),
  // --- Dur (violet) : élites, Ubers, grosses campagnes ---
  Object.freeze({ id: "elite", name: "Élite", desc: "10 000 NPC détruits.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "kills", count: 10000 }) }),
  Object.freeze({ id: "devastateur", name: "Dévastateur", desc: "25 000 NPC détruits.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "kills", count: 25000 }) }),
  Object.freeze({ id: "briseur_cubikon", name: "Briseur de Cubikon", desc: "Terminer « Siège du cœur ».", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "quest", questId: "cubikon_siege" }) }),
  Object.freeze({ id: "fleau_uber", name: "Sanguinaire", desc: "Terminer « Âge de sang ».", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "quest", questId: "uber_ice" }) }),
  Object.freeze({ id: "nemesis_pirate", name: "Némésis des pirates", desc: "Terminer « Gibier d'élite ».", color: TITLE_RARITIES.dur.color, rarity: "dur", req: Object.freeze({ type: "quest", questId: "pirate_elite" }) }),
  Object.freeze({ id: "endigueur", name: "Brasier", desc: "Terminer « Feu de contagion ».", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "quest", questId: "blighted_epidemic" }) }),
  Object.freeze({ id: "chasseur_couronnes", name: "Chasseur de couronnes", desc: "Terminer « Têtes couronnées ».", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "boss_extermination" }) }),
  Object.freeze({ id: "chasseur_pirates", name: "Chasseur de pirates", desc: "Détruire 25 Annihilators.", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "pirate_battleray_25" }) }),
  Object.freeze({ id: "roi_boites", name: "Roi des boîtes", desc: "Contrat de collecte intensive.", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "quest", questId: "boxes_hard" }) }),
  Object.freeze({ id: "talent_naturel", name: "Talent naturel", desc: "Accomplir 50 missions.", color: "#ffe9a3", rarity: "utilitaire", req: Object.freeze({ type: "quests", count: 50 }) }),
  Object.freeze({ id: "admire", name: "Admiré", desc: "Récolter 450 000 points d'honneur.", color: "#ffe9a3", rarity: "utilitaire", req: Object.freeze({ type: "honor", count: 450000 }) }),
  Object.freeze({ id: "creditllionaire", name: "Créditllionaire", desc: "Posséder 7 500 000 crédits.", color: "#ffe9a3", rarity: "utilitaire", req: Object.freeze({ type: "credits", count: 7500000 }) }),
  Object.freeze({ id: "dompteur_rex", name: "Dompteur de P.E.T.", desc: "Atteindre le niveau 10 avec le P.E.T.", color: TITLE_RARITIES.utilitaire.color, rarity: "utilitaire", req: Object.freeze({ type: "pet", level: 10 }) }),
  Object.freeze({ id: "regicide", name: "Régicide", desc: "Terminer « Régicide ».", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "quest", questId: "emperor_protocol" }) }),
  Object.freeze({ id: "cristal_cendres", name: "Cristal et cendres", desc: "Terminer « Cristal et cendres ».", color: TITLE_RARITIES.dur.color, rarity: "dur", req: Object.freeze({ type: "quest", questId: "extreme_crystal" }) }),
  Object.freeze({ id: "maudit", name: "Damné", desc: "Terminer « Légende maudite ».", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "quest", questId: "cursed_legend" }) }),
  Object.freeze({ id: "porte_gamma", name: "Conquérant Gamma", desc: "Terminer la Galaxy Gate Gamma.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "quest", questId: "gate_gamma" }) }),
  Object.freeze({ id: "porte_delta", name: "Conquérant Delta", desc: "Terminer la Galaxy Gate Delta.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "quest", questId: "gate_delta" }) }),
  Object.freeze({ id: "tueur_mindfire", name: "Tueur de Mindfire", desc: "Terminer « Œil de Lynx, Cœur de pierre » (BL-25).", color: TITLE_RARITIES.dur.color, rarity: "dur", req: Object.freeze({ type: "quest", questId: "bl_25" }) }),
  Object.freeze({ id: "all_star", name: "All Star", desc: "Terminer le portail Kappa.", color: TITLE_RARITIES.dur.color, rarity: "dur", req: Object.freeze({ type: "quest", questId: "gate_kappa" }) }),
  Object.freeze({ id: "big_boss", name: "Big boss", desc: "Terminer le portail Lambda.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "quest", questId: "gate_lambda" }) }),
  Object.freeze({ id: "multi_expert", name: "Multi expert", desc: "Accomplir 100 missions.", color: TITLE_RARITIES.dur.color, rarity: "dur", req: Object.freeze({ type: "quests", count: 100 }) }),
  Object.freeze({ id: "transcendant", name: "Transcendant", desc: "Récolter 2 500 000 points d'honneur.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "honor", count: 2500000 }) }),
  Object.freeze({ id: "parrain", name: "Parrain", desc: "Récolter 100 000 000 points d'expérience.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "exp", count: 100000000 }) }),
  Object.freeze({ id: "cresus", name: "Crésus", desc: "Posséder 25 500 000 crédits.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "credits", count: 25500000 }) }),
  Object.freeze({ id: "expert", name: "Expert", desc: "Atteindre le niveau 15.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "level", level: 15 }) }),
  Object.freeze({ id: "commandeur_rex", name: "Commandeur de P.E.T.", desc: "Atteindre le niveau 15 avec le P.E.T.", color: "#ffe9a3", rarity: "dur", req: Object.freeze({ type: "pet", level: 15 }) }),
  // --- Légendaire (rouge) : exploits ultimes ---
  Object.freeze({ id: "apocalypse", name: "Apocalypse", desc: "100 000 NPC détruits.", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "kills", count: 100000 }) }),
  Object.freeze({ id: "exterminateur", name: "Exterminateur", desc: "Détruire 1 000 000 d'extra-terrestres.", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "kills", count: 1000000 }) }),
  Object.freeze({ id: "tueur_cubikons", name: "Tueur de Cubikons", desc: "Accomplir « Taquiner le cube » (3 500 Cubikons).", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "elite_cube_3500" }) }),
  Object.freeze({ id: "destructeur_saboteurs", name: "Destructeur de Saboteurs", desc: "Accomplir « Sabotage discret » (17 500 Saboteurs).", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "pirate_saboteur_17500" }) }),
  Object.freeze({ id: "pourfendeur_annihilators", name: "Pourfendeur d'Annihilators", desc: "Accomplir « Hymne à l'annihilation » (10 500 Annihilators).", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "elite_annihilator_10500" }) }),
  Object.freeze({ id: "illumine", name: "Illuminé", desc: "Récolter 10 000 000 000 points d'expérience.", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "exp", count: 10000000000 }) }),
  Object.freeze({ id: "officiel_legende", name: "Légende", desc: "Atteindre le niveau 25.", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "level", level: 25 }) }),
  Object.freeze({ id: "briseur_mondes", name: "Briseur de mondes", desc: "Terminer « Briseur de mondes ».", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "extreme_cube" }) }),
  Object.freeze({ id: "mythe", name: "Mythe", desc: "Un million de NPC détruits (contrat légendaire).", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "legend_million_npcs" }) }),
  Object.freeze({ id: "zenith_bl", name: "Zénith Blacklight", desc: "Terminer la chaîne Blacklight (BL-60).", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "bl_60" }) }),
  Object.freeze({ id: "seigneur_bl", name: "Seigneur Blacklight", desc: "Terminer la chaîne Blacklight intermédiaire (BL-35).", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "bl_35" }) }),
  Object.freeze({ id: "legende", name: "Légende vivante", desc: "Terminer « Légende vivante ».", color: TITLE_RARITIES.legendaire.color, rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "galactic_legend" }) }),
  Object.freeze({ id: "seigneur_9_galaxies", name: "Seigneur des 9 Galaxies", desc: "Terminer les 9 Galaxy Gates (Alpha à Kronos, hors Awakened).", color: "#ff69b4", rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "gate_couronne" }) }),
  Object.freeze({ id: "derniere_marche", name: "La dernière marche", desc: "Terminer « La dernière marche ».", color: "#5eead4", rarity: "legendaire", req: Object.freeze({ type: "quest", questId: "ultimate_all_missions" }) }),
  Object.freeze({ id: "empereur_hades", name: "Empereur du portail Hades", desc: "Terminer la Galaxy Gate Hades.", color: "#2f45b5", rarity: "legendaire", req: Object.freeze({ type: "gate", gateId: "hades" }) }),
  // ============================================================
  // Titres ajoutés (version 0.824) : chasse par espèce, portes,
  // temps de jeu, ancienneté, flotte, drones, factions.
  // ============================================================
  // --- Chasse par espèce (kills cumulés, toutes variantes de la famille) ---
  Object.freeze({ id: "balayeur_streuner", name: "Balayeur de Streuners", desc: "Abattre des Streuners : 5 000.", color: "#d4a373", rarity: "commun", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Streuner"]), count: 5000 }) }),
  Object.freeze({ id: "ecraseur_lordakia", name: "Écraseur de Lordakias", desc: "Abattre des Lordakias : 5 000.", color: "#9ef01a", rarity: "commun", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Lordakia"]), count: 5000 }) }),
  Object.freeze({ id: "chasseur_saimon", name: "Chasseur de Saimons", desc: "Abattre des Saimons : 5 000.", color: "#48cae4", rarity: "commun", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Saimon"]), count: 5000 }) }),
  Object.freeze({ id: "brise_mordon", name: "Brise-Mordons", desc: "Abattre des Mordons : 5 000.", color: "#f4a261", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Mordon"]), count: 5000 }) }),
  Object.freeze({ id: "tueur_sibelon", name: "Tueur de Sibelons", desc: "Abattre des Sibelons : 2 500.", color: "#90e0ef", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Sibelon"]), count: 2500 }) }),
  Object.freeze({ id: "demolisseur", name: "Démolisseur", desc: "Abattre des Devolariums : 2 500.", color: "#e76f51", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Devolarium"]), count: 2500 }) }),
  Object.freeze({ id: "fleau_sibelonit", name: "Fléau des Sibelonits", desc: "Abattre des Sibelonits : 5 000.", color: "#b5e48c", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Sibelonit"]), count: 5000 }) }),
  Object.freeze({ id: "casseur_cristaux", name: "Casseur de cristaux", desc: "Abattre des Kristallins : 5 000.", color: "#a2d2ff", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Kristallin"]), count: 5000 }) }),
  Object.freeze({ id: "ferrailleur", name: "Ferrailleur", desc: "Abattre des StreuneR8 : 2 500.", color: "#adb5bd", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_StreuneR8"]), count: 2500 }) }),
  Object.freeze({ id: "brise_glace", name: "Brise-glace", desc: "Abattre des bonshommes de neige : 500.", color: "#caf0f8", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Snowman", "npc_Snowman_Mini"]), count: 500 }) }),
  Object.freeze({ id: "ecraseur_citrouilles", name: "Écraseur de citrouilles", desc: "Abattre des Curcubitors : 500.", color: "#ff8500", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Curcubitor", "npc_Boss_Curcubitor"]), count: 500 }) }),
  Object.freeze({ id: "casse_cometes", name: "Casse-comètes", desc: "Abattre des météoroïdes de glace : 1 000.", color: "#a8dadc", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Ice_Meteoroid", "npc_Super_Ice_Meteoroid"]), count: 1000 }) }),
  Object.freeze({ id: "chasseur_ovni", name: "Chasseur d'OVNI", desc: "Abattre des Ufonits : 250.", color: "#7fff00", rarity: "utilitaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Event_Ufonit"]), count: 250 }) }),
  Object.freeze({ id: "dompteur_lordakium", name: "Dompteur de Lordakiums", desc: "Abattre des Lordakiums : 2 500.", color: "#ff4d8d", rarity: "dur", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Lordakium"]), count: 2500 }) }),
  Object.freeze({ id: "seigneur_cristaux", name: "Seigneur des cristaux", desc: "Abattre des Kristallons : 2 500.", color: "#c8b6ff", rarity: "dur", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Kristallon"]), count: 2500 }) }),
  Object.freeze({ id: "perce_boucliers", name: "Perce-boucliers", desc: "Abattre des Protegits : 5 000.", color: "#4895ef", rarity: "dur", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Protegit"]), count: 5000 }) }),
  Object.freeze({ id: "purificateur", name: "Purificateur", desc: "Abattre des Blighted : 1 000.", color: "#80ed99", rarity: "dur", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Blighted"]), count: 1000 }) }),
  Object.freeze({ id: "fleau_piraterie", name: "Fléau de la piraterie", desc: "Abattre des pirates : 2 500.", color: "#e0aaff", rarity: "dur", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Vagrant", "npc_Marauder", "npc_Outcast", "npc_Corsair", "npc_Convict", "npc_Hooligan", "npc_Ravager"]), count: 2500 }) }),
  Object.freeze({ id: "briseur_boss", name: "Briseur de boss", desc: "Abattre des boss : 1 000.", color: "#ffb703", rarity: "dur", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Boss"]), count: 1000 }) }),
  Object.freeze({ id: "tombeur_uber", name: "Tombeur d'Ubers", desc: "Abattre des Ubers : 500.", color: "#ff3c38", rarity: "dur", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Uber"]), count: 500 }) }),
  Object.freeze({ id: "tueur_empereurs", name: "Tueur d'empereurs", desc: "Abattre des Emperors : 50.", color: "#ffd60a", rarity: "legendaire", req: Object.freeze({ type: "npc", npc: Object.freeze(["npc_Emperor", "npc_Hades_Emperor"]), count: 50 }) }),
  Object.freeze({ id: "machine_guerre", name: "Machine de guerre", desc: "250 000 NPC détruits.", color: "#ff477e", rarity: "legendaire", req: Object.freeze({ type: "kills", count: 250000 }) }),
  // --- Galaxy Gates ---
  Object.freeze({ id: "porte_epsilon", name: "Conquérant Epsilon", desc: "Terminer la Galaxy Gate Epsilon.", color: "#9bf6ff", rarity: "utilitaire", req: Object.freeze({ type: "gate", gateId: "epsilon" }) }),
  Object.freeze({ id: "voyageur_portes", name: "Voyageur des portes", desc: "Terminer 25 Galaxy Gates.", color: "#00f5d4", rarity: "utilitaire", req: Object.freeze({ type: "gatesTotal", count: 25 }) }),
  Object.freeze({ id: "porte_zeta", name: "Conquérant Zeta", desc: "Terminer la Galaxy Gate Zeta.", color: "#a0c4ff", rarity: "dur", req: Object.freeze({ type: "gate", gateId: "zeta" }) }),
  Object.freeze({ id: "porte_omicron", name: "Conquérant Omicron", desc: "Terminer la Galaxy Gate Omicron.", color: "#bdb2ff", rarity: "dur", req: Object.freeze({ type: "gate", gateId: "omicron" }) }),
  Object.freeze({ id: "porte_kronos", name: "Conquérant Kronos", desc: "Terminer la Galaxy Gate Kronos.", color: "#ffc6ff", rarity: "dur", req: Object.freeze({ type: "gate", gateId: "kronos" }) }),
  Object.freeze({ id: "alpha_omega", name: "Alpha et Oméga", desc: "Terminer 50 fois la Galaxy Gate Alpha.", color: "#fee440", rarity: "dur", req: Object.freeze({ type: "gate", gateId: "alpha", count: 50 }) }),
  Object.freeze({ id: "maitre_portes", name: "Maître des portes", desc: "Terminer 100 Galaxy Gates.", color: "#00bbf9", rarity: "dur", req: Object.freeze({ type: "gatesTotal", count: 100 }) }),
  Object.freeze({ id: "eveille", name: "L'Éveillé", desc: "Terminer la Galaxy Gate Awakened.", color: "#fb5607", rarity: "legendaire", req: Object.freeze({ type: "gate", gateId: "awakened" }) }),
  Object.freeze({ id: "gardien_portails", name: "Gardien des portails", desc: "Terminer 500 Galaxy Gates.", color: "#f15bb5", rarity: "legendaire", req: Object.freeze({ type: "gatesTotal", count: 500 }) }),
  // --- Temps de jeu ---
  Object.freeze({ id: "pilote_dimanche", name: "Pilote du dimanche", desc: "Jouer 10 heures.", color: "#e9c46a", rarity: "commun", req: Object.freeze({ type: "playtime", hours: 10 }) }),
  Object.freeze({ id: "accro_cockpit", name: "Accro au cockpit", desc: "Jouer 100 heures.", color: "#2ec4b6", rarity: "utilitaire", req: Object.freeze({ type: "playtime", hours: 100 }) }),
  Object.freeze({ id: "vit_espace", name: "Vit dans l'espace", desc: "Jouer 500 heures.", color: "#9d4edd", rarity: "dur", req: Object.freeze({ type: "playtime", hours: 500 }) }),
  Object.freeze({ id: "ne_dort_jamais", name: "Ne dort jamais", desc: "Jouer 2 000 heures.", color: "#ef233c", rarity: "legendaire", req: Object.freeze({ type: "playtime", hours: 2000 }) }),
  // --- Ancienneté du compte ---
  Object.freeze({ id: "pilote_fidele", name: "Pilote fidèle", desc: "Compte créé il y a plus de 30 jours.", color: "#8ecae6", rarity: "commun", req: Object.freeze({ type: "age", days: 30 }) }),
  Object.freeze({ id: "vieux_briscard", name: "Vieux briscard", desc: "Compte créé il y a plus de 180 jours.", color: "#4ea8de", rarity: "utilitaire", req: Object.freeze({ type: "age", days: 180 }) }),
  Object.freeze({ id: "ancien_orbite", name: "Ancien de l'orbite", desc: "Compte créé il y a plus de 365 jours.", color: "#ffb4a2", rarity: "dur", req: Object.freeze({ type: "age", days: 365 }) }),
  // --- Flotte et drones ---
  Object.freeze({ id: "collection_coques", name: "Collectionneur de coques", desc: "Posséder 5 vaisseaux.", color: "#e5989b", rarity: "utilitaire", req: Object.freeze({ type: "ships", count: 5 }) }),
  Object.freeze({ id: "amiral_flotte", name: "Amiral de flotte", desc: "Posséder 15 vaisseaux.", color: "#f28482", rarity: "dur", req: Object.freeze({ type: "ships", count: 15 }) }),
  Object.freeze({ id: "chantier_naval", name: "Chantier naval", desc: "Posséder 30 vaisseaux.", color: "#ff99c8", rarity: "legendaire", req: Object.freeze({ type: "ships", count: 30 }) }),
  Object.freeze({ id: "essaim_complet", name: "Essaim complet", desc: "Posséder 10 drones.", color: "#ffbe0b", rarity: "dur", req: Object.freeze({ type: "drones", count: 10 }) }),
  Object.freeze({ id: "reine_abeilles", name: "Reine des abeilles", desc: "Posséder le drone Apis.", color: "#f6bd60", rarity: "dur", req: Object.freeze({ type: "droneType", drone: "apis" }) }),
  Object.freeze({ id: "foudre_zeus", name: "Foudre de Zeus", desc: "Posséder le drone Zeus.", color: "#ffe066", rarity: "dur", req: Object.freeze({ type: "droneType", drone: "zeus" }) }),
  // --- Factions ---
  Object.freeze({ id: "fierte_mmo", name: "Fierté MMO", desc: "Atteindre le niveau 12 chez MMO.", color: "#ff5c5c", rarity: "utilitaire", req: Object.freeze({ type: "faction", faction: "mmo", level: 12 }) }),
  Object.freeze({ id: "fierte_eic", name: "Fierté EIC", desc: "Atteindre le niveau 12 chez EIC.", color: "#5c9dff", rarity: "utilitaire", req: Object.freeze({ type: "faction", faction: "eic", level: 12 }) }),
  Object.freeze({ id: "fierte_vru", name: "Fierté VRU", desc: "Atteindre le niveau 12 chez VRU.", color: "#ffd93d", rarity: "utilitaire", req: Object.freeze({ type: "faction", faction: "vru", level: 12 }) }),
  // --- Niveau, P.E.T., honneur, missions ---
  Object.freeze({ id: "cadet_confirme", name: "Cadet confirmé", desc: "Atteindre le niveau 5.", color: "#b8f2e6", rarity: "commun", req: Object.freeze({ type: "level", level: 5 }) }),
  Object.freeze({ id: "bourlingueur", name: "Bourlingueur", desc: "Accomplir 10 missions.", color: "#ffe5b4", rarity: "commun", req: Object.freeze({ type: "quests", count: 10 }) }),
  Object.freeze({ id: "ami_pet", name: "Ami des P.E.T.", desc: "Atteindre le niveau 5 avec le P.E.T.", color: "#95d5b2", rarity: "commun", req: Object.freeze({ type: "pet", level: 5 }) }),
  Object.freeze({ id: "maitre_pilote", name: "Maître pilote", desc: "Atteindre le niveau 20.", color: "#ff9e00", rarity: "dur", req: Object.freeze({ type: "level", level: 20 }) }),
  Object.freeze({ id: "maitre_pet", name: "Maître des P.E.T.", desc: "Atteindre le niveau 20 avec le P.E.T.", color: "#52b788", rarity: "legendaire", req: Object.freeze({ type: "pet", level: 20 }) }),
  Object.freeze({ id: "heros_galactique", name: "Héros galactique", desc: "Récolter 10 000 000 points d'honneur.", color: "#ffd166", rarity: "legendaire", req: Object.freeze({ type: "honor", count: 10000000 }) }),
  Object.freeze({ id: "mercenaire", name: "Mercenaire infatigable", desc: "Accomplir 250 missions.", color: "#3a86ff", rarity: "legendaire", req: Object.freeze({ type: "quests", count: 250 }) }),
  // ============================================================
  // Titres secrets : « ??? » partout (fenêtre Titres et wiki) tant
  // qu'ils ne sont pas débloqués. Les déclencheurs « secret » sont
  // dans SRC/CORE/SECRET_TITLES.js ; les autres sont calculés ici.
  // ============================================================
  Object.freeze({ id: "code_retro", name: "Code rétro", desc: "Tu connais les vieux codes.", color: "#39ff14", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "la_reponse", name: "La Réponse", desc: "La réponse à la grande question.", color: "#00e5ff", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "insomniaque", name: "Insomniaque", desc: "Encore en vol à 3 heures du matin.", color: "#7b68ee", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "esprit_noel", name: "Esprit de Noël", desc: "En patrouille le jour de Noël.", color: "#ff4d4d", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "premier_vol_annee", name: "Premier vol de l'année", desc: "En vol le jour de l'an.", color: "#ffd700", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "poisson_avril", name: "Poisson d'avril", desc: "Ce titre n'est pas une blague.", color: "#ff8fab", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "superstitieux", name: "Superstitieux", desc: "En vol un vendredi 13.", color: "#a3b18a", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "nuit_citrouilles", name: "Nuit des citrouilles", desc: "En vol le soir d'Halloween.", color: "#ff7518", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "statue", name: "Statue de l'espace", desc: "Immobile pendant 10 minutes.", color: "#c0c0c0", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "polyglotte", name: "Polyglotte", desc: "A essayé 5 langues.", color: "#4cc9f0", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "rat_bibliotheque", name: "Rat de bibliothèque", desc: "A ouvert le wiki 100 fois.", color: "#c9a227", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "kamikaze", name: "Kamikaze", desc: "Détruit 100 fois.", color: "#ff6b35", rarity: "secret", secret: true, req: Object.freeze({ type: "deaths", count: 100 }) }),
  Object.freeze({ id: "phenix", name: "Phénix", desc: "Détruit 1 000 fois, toujours là.", color: "#ff9f1c", rarity: "secret", secret: true, req: Object.freeze({ type: "deaths", count: 1000 }) }),
  Object.freeze({ id: "leet", name: "1337", desc: "Exactement 1 337 crédits en poche.", color: "#00ff9f", rarity: "secret", secret: true, req: Object.freeze({ type: "creditsExact", count: 1337 }) }),
  Object.freeze({ id: "fauche", name: "Fauché", desc: "Plus un seul crédit.", color: "#9a8c98", rarity: "secret", secret: true, req: Object.freeze({ type: "creditsExact", count: 0 }) }),
  Object.freeze({ id: "pacifiste", name: "Pacifiste", desc: "Une heure de vol sans rien détruire.", color: "#f1faee", rarity: "secret", secret: true, req: Object.freeze({ type: "pacifist", hours: 1 }) }),
  // --- Secrets (2e vague) : morts idiotes, chat, radiations, très gros joueurs ---
  Object.freeze({ id: "bronzage_nucleaire", name: "Bronzage nucléaire", desc: "Mort dans les radiations.", color: "#b5ff00", rarity: "secret", secret: true, req: Object.freeze({ type: "radiationDeaths", count: 1 }) }),
  Object.freeze({ id: "mutant", name: "Mutant", desc: "Mort 25 fois dans les radiations.", color: "#39ff88", rarity: "secret", secret: true, req: Object.freeze({ type: "radiationDeaths", count: 25 }) }),
  Object.freeze({ id: "peau_de_plomb", name: "Peau de plomb", desc: "Une minute entière dans les radiations.", color: "#a3c4bc", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "aller_simple", name: "Aller simple", desc: "Détruit moins de 15 secondes après être réapparu.", color: "#ff006e", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "rage_quit", name: "Rage quit", desc: "Déconnecté juste après une mort.", color: "#ff2a2a", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "indecis", name: "Indécis", desc: "A changé de titre 50 fois.", color: "#ffafcc", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "pipelette", name: "Pipelette", desc: "500 messages envoyés dans le chat.", color: "#ffc8dd", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "disque_raye", name: "Disque rayé", desc: "Le même message 5 fois de suite.", color: "#cdb4db", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "cendrillon", name: "Cendrillon", desc: "En vol à minuit pile.", color: "#e0c3fc", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "pile_poil", name: "Pile-poil", desc: "Exactement 1 000 000 de crédits en poche.", color: "#f9c74f", rarity: "secret", secret: true, req: Object.freeze({ type: "creditsExact", count: 1000000 }) }),
  Object.freeze({ id: "statue_millenaire", name: "Statue millénaire", desc: "Immobile pendant une heure.", color: "#b8c0cc", rarity: "secret", secret: true, req: Object.freeze({ type: "secret" }) }),
  Object.freeze({ id: "picsou", name: "Picsou", desc: "1 000 000 000 de crédits en poche.", color: "#ffd000", rarity: "secret", secret: true, req: Object.freeze({ type: "credits", count: 1000000000 }) }),
  Object.freeze({ id: "sans_vie_sociale", name: "Sans vie sociale", desc: "5 000 heures de jeu.", color: "#ff5400", rarity: "secret", secret: true, req: Object.freeze({ type: "playtime", hours: 5000 }) }),
  Object.freeze({ id: "fin_du_monde", name: "Fin du monde", desc: "5 000 000 NPC détruits.", color: "#ff1e56", rarity: "secret", secret: true, req: Object.freeze({ type: "kills", count: 5000000 }) }),
  Object.freeze({ id: "zoologiste", name: "Zoologiste", desc: "1 000 NPC de chaque espèce détruits.", color: "#06ffa5", rarity: "secret", secret: true, req: Object.freeze({ type: "zoologist", count: 1000, npc: Object.freeze(["npc_Streuner", "npc_Lordakia", "npc_Saimon", "npc_Mordon", "npc_Sibelon", "npc_Devolarium", "npc_Sibelonit", "npc_Lordakium", "npc_Kristallin", "npc_Kristallon", "npc_StreuneR8", "npc_Protegit", "npc_Cubikon"]) }) }),
  Object.freeze({ id: "tous_les_chemins", name: "Tous les chemins", desc: "Toutes les Galaxy Gates terminées.", color: "#b388ff", rarity: "secret", secret: true, req: Object.freeze({ type: "allGates", gates: Object.freeze(["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "hades"]) }) }),
  Object.freeze({ id: "armada", name: "Armada", desc: "45 vaisseaux dans le hangar.", color: "#ff70a6", rarity: "secret", secret: true, req: Object.freeze({ type: "ships", count: 45 }) }),
  Object.freeze({ id: "essaim_elite", name: "Essaim d'élite", desc: "10 drones au niveau maximum.", color: "#ffea00", rarity: "secret", secret: true, req: Object.freeze({ type: "droneElite", count: 10, exp: 1500000 }) }),
]);

const BY_ID = new Map(TITLE_DEFINITIONS.map(t => [t.id, t]));

const COLOR_RANK = Object.freeze({ "#ffe9a3": 0, "#a0662f": 1, "#7dffa8": 1, "#c77dff": 2 });
const RARITY_RANK = Object.freeze({ commun: 0, utilitaire: 1, dur: 2, legendaire: 3, secret: 4 });

// Tri d'affichage : par couleur (jaunes, verts, violets, rouges), puis rareté, puis nom.
export function compareTitles(a, b) {
  // Titres secrets toujours en fin de liste (leur couleur ne doit rien trahir).
  const sa = a?.secret === true ? 1 : 0;
  const sb = b?.secret === true ? 1 : 0;
  if (sa !== sb) return sa - sb;
  if (sa && sb) return String(a?.id || "").localeCompare(String(b?.id || ""));
  const ca = COLOR_RANK[String(a?.color || "").toLowerCase()] ?? 3;
  const cb = COLOR_RANK[String(b?.color || "").toLowerCase()] ?? 3;
  if (ca !== cb) return ca - cb;
  const ra = RARITY_RANK[a?.rarity] ?? 9;
  const rb = RARITY_RANK[b?.rarity] ?? 9;
  if (ra !== rb) return ra - rb;
  return String(a?.name || "").localeCompare(String(b?.name || ""), "fr");
}

export function getTitlesSorted() {
  return [...TITLE_DEFINITIONS].sort(compareTitles);
}

// Catalogue + cadeaux admin du joueur, triés pour la fenêtre.
export function getAllTitlesSorted(user) {
  const customs = getCustomTitles(user).map(c => ({
    id: c.id, name: c.name, desc: "Cadeau de l'admin",
    color: c.color, rarity: "cadeau", custom: true,
  }));
  return [...TITLE_DEFINITIONS, ...customs].sort(compareTitles);
}

export function getTitleById(id, user) {
  const key = String(id || "");
  if (!key) return null;
  // Titres cadeaux de l'admin (propres à chaque compte).
  try {
    const customs = user?.titles?.custom;
    if (Array.isArray(customs)) {
      const found = customs.find(c => String(c?.id) === key && String(c?.name || "").trim());
      if (found) {
        return {
          id: key,
          name: String(found.name),
          desc: "Cadeau de l'admin",
          color: sanitizeTitleColor(found.color),
          rarity: "cadeau",
          custom: true,
          req: Object.freeze({ type: "admin" }),
        };
      }
    }
  } catch {}
  return BY_ID.get(key) || null;
}

// Couleur hexadécimale valide ou blanc par défaut.
export function sanitizeTitleColor(color) {
  const c = String(color || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : "#ffffff";
}

// Titres cadeaux stockés sur le compte (écrits par l'admin).
export function getCustomTitles(user) {
  try {
    const customs = user?.titles?.custom;
    if (!Array.isArray(customs)) return [];
    const seen = new Set();
    const out = [];
    for (const c of customs) {
      const id = String(c?.id || "");
      const name = String(c?.name || "").replace(/\s+/g, " ").trim();
      if (!/^admin_[0-9a-f]{1,16}$/.test(id) || !name || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, name, color: sanitizeTitleColor(c?.color) });
    }
    return out;
  } catch { return []; }
}

export function lifetimeKillsOf(user) {
  try {
    if (Number.isFinite(Number(user?.stats?.lifetimeKills))) return Math.max(0, Math.floor(Number(user.stats.lifetimeKills)));
    const kills = user?.stats?.npcKills;
    if (kills && typeof kills === "object") return Object.values(kills).reduce((t, n) => t + Math.max(0, Math.floor(Number(n) || 0)), 0);
  } catch {}
  return 0;
}

export function completedQuestsOf(user) {
  try {
    const c = user?.quests?.completed;
    if (Array.isArray(c)) return new Set(c.map(String));
  } catch {}
  return new Set();
}

function questsDoneCount(user) {
  try { return completedQuestsOf(user).size; } catch { return 0; }
}

function honorOf(user) {
  try { return Math.max(0, Math.floor(Number(user?.stats?.honor) || 0)); } catch { return 0; }
}

function expOf(user) {
  try { return Math.max(0, Math.floor(Number(user?.stats?.exp) || 0)); } catch { return 0; }
}

function creditsOf(user) {
  try { return Math.max(0, Math.floor(Number(user?.credits) || 0)); } catch { return 0; }
}

function petLevelOf(user) {
  try { return Math.max(0, Math.floor(Number(user?.pet?.level) || 0)); } catch { return 0; }
}

// Kills cumulés d'une famille de NPC : "npc_Streuner" compte aussi
// npc_Streuner_alpha, npc_Streuner_Aider... (mais pas npc_StreuneR8).
function npcFamilyKillsOf(user, prefixes) {
  try {
    const kills = user?.stats?.npcKills;
    if (!kills || typeof kills !== "object") return 0;
    const list = Array.isArray(prefixes) ? prefixes.map(String) : [];
    let total = 0;
    for (const [key, n] of Object.entries(kills)) {
      if (list.some(p => key === p || key.startsWith(`${p}_`))) total += Math.max(0, Math.floor(Number(n) || 0));
    }
    return total;
  } catch { return 0; }
}

function gateCompletionsOf(user, gateId) {
  try { return Math.max(0, Math.floor(Number(user?.galaxyGates?.completed?.[String(gateId)]) || 0)); } catch { return 0; }
}

function totalGateCompletionsOf(user) {
  try {
    const c = user?.galaxyGates?.completed;
    if (!c || typeof c !== "object") return 0;
    return Object.values(c).reduce((t, n) => t + Math.max(0, Math.floor(Number(n) || 0)), 0);
  } catch { return 0; }
}

function playtimeHoursOf(user) {
  try { return Math.max(0, Number(user?.stats?.playtimeSec) || 0) / 3600; } catch { return 0; }
}

function ownedShipsOf(user) {
  try { return Array.isArray(user?.inventory?.ships) ? new Set(user.inventory.ships.map(String)).size : 0; } catch { return 0; }
}

function droneItemsOf(user) {
  try { return Array.isArray(user?.drones?.items) ? user.drones.items : []; } catch { return []; }
}

function deathsOf(user) {
  try { return Math.max(0, Math.floor(Number(user?.stats?.deaths) || 0)); } catch { return 0; }
}

function playerLevelOf(user) {
  try {
    const exp = Math.max(0, Number(user?.stats?.exp) || 0);
    return exp < 10000 ? 1 : Math.floor(Math.log2(exp / 10000)) + 2;
  } catch { return 1; }
}

// Fin du titre « Joueur de la Beta » (1er janvier 2027, 21h45 à Paris) : les
// comptes créés après ne le reçoivent plus, ceux d'avant le gardent.
export const BETA_TITLE_END = Date.UTC(2027, 0, 1, 20, 45, 0);

function createdAtOf(user) {
  try {
    const v = Number(user?.createdAt);
    return Number.isFinite(v) && v > 0 ? v : Date.now();
  } catch { return Date.now(); }
}

export function isTitleUnlocked(user, titleId) {
  const def = getTitleById(titleId, user);
  if (!def) return false;
  // Déjà débloqué explicitement (récompense de quête) : acquis définitivement.
  try {
    const unlocked = user?.titles?.unlocked;
    if (Array.isArray(unlocked) && unlocked.map(String).includes(String(def.id))) return true;
  } catch {}
  const req = def.req || { type: "always" };
  if (req.type === "always") return true;
  if (req.type === "kills") return lifetimeKillsOf(user) >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "quest") return completedQuestsOf(user).has(String(req.questId));
  if (req.type === "quests") return questsDoneCount(user) >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "honor") return honorOf(user) >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "exp") return expOf(user) >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "credits") return creditsOf(user) >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "pet") return petLevelOf(user) >= Math.max(1, Math.floor(Number(req.level) || 1));
  if (req.type === "level") return playerLevelOf(user) >= Math.max(1, Math.floor(Number(req.level) || 1));
  // Titre Beta : comptes créés pendant la bêta (privée ou publique).
  if (req.type === "beta") return createdAtOf(user) <= BETA_TITLE_END;
  // Galaxy Gate terminée au moins une fois (compteur galaxyGates.completed).
  if (req.type === "gate") return gateCompletionsOf(user, req.gateId) >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "gatesTotal") return totalGateCompletionsOf(user) >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "npc") return npcFamilyKillsOf(user, req.npc) >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "playtime") return playtimeHoursOf(user) >= Math.max(1, Number(req.hours) || 1);
  if (req.type === "age") {
    const created = Number(user?.createdAt);
    if (!Number.isFinite(created) || created <= 0) return false;
    return Date.now() - created >= Math.max(1, Number(req.days) || 1) * 86400000;
  }
  if (req.type === "ships") return ownedShipsOf(user) >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "drones") return droneItemsOf(user).length >= Math.max(1, Math.floor(Number(req.count) || 1));
  if (req.type === "droneType") return droneItemsOf(user).some(d => String(d?.type) === String(req.drone));
  if (req.type === "faction") return String(user?.faction || "") === String(req.faction) && playerLevelOf(user) >= Math.max(1, Math.floor(Number(req.level) || 1));
  if (req.type === "deaths") return deathsOf(user) >= Math.max(1, Math.floor(Number(req.count) || 1));
  // Solde exact : seulement sur un compte chargé (crédits numériques) qui a
  // déjà joué, sinon un compte vide/en chargement débloquerait « Fauché ».
  if (req.type === "creditsExact") {
    if (typeof user?.credits !== "number" || !Number.isFinite(user.credits)) return false;
    if (playtimeHoursOf(user) <= 0 || expOf(user) <= 0) return false;
    return Math.floor(user.credits) === Math.floor(Number(req.count) || 0);
  }
  if (req.type === "radiationDeaths") {
    try { return Math.max(0, Math.floor(Number(user?.stats?.radiationDeaths) || 0)) >= Math.max(1, Math.floor(Number(req.count) || 1)); } catch { return false; }
  }
  // Zoologiste : au moins N kills dans CHAQUE famille listée.
  if (req.type === "zoologist") {
    const list = Array.isArray(req.npc) ? req.npc : [];
    const need = Math.max(1, Math.floor(Number(req.count) || 1));
    return list.length > 0 && list.every(p => npcFamilyKillsOf(user, [p]) >= need);
  }
  if (req.type === "allGates") {
    const list = Array.isArray(req.gates) ? req.gates : [];
    return list.length > 0 && list.every(g => gateCompletionsOf(user, g) >= 1);
  }
  // Essaim d'élite : N drones dont l'expérience atteint le niveau max.
  if (req.type === "droneElite") {
    const minExp = Math.max(1, Number(req.exp) || 1);
    return droneItemsOf(user).filter(d => (Number(d?.exp) || 0) >= minExp).length >= Math.max(1, Math.floor(Number(req.count) || 1));
  }
  // Pacifiste : N heures de jeu sans aucun NPC détruit.
  if (req.type === "pacifist") return playtimeHoursOf(user) >= Math.max(1, Number(req.hours) || 1) && lifetimeKillsOf(user) === 0;
  // "secret" : uniquement via unlocked (SECRET_TITLES.js), traité plus haut.
  return false;
}

export function getUnlockedTitles(user) {
  const list = TITLE_DEFINITIONS.filter(t => isTitleUnlocked(user, t.id));
  for (const c of getCustomTitles(user)) {
    if (isTitleUnlocked(user, c.id)) list.push(getTitleById(c.id, user));
  }
  return list;
}

export function getUnlockedTitlesSorted(user) {
  return getUnlockedTitles(user).sort(compareTitles);
}

export function normalizeTitlesState(raw, user) {
  const t = (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
  const customIds = new Set(getCustomTitles({ titles: t }).map(c => c.id));
  const unlocked = Array.isArray(t.unlocked) ? [...new Set(t.unlocked.map(x => String(x)).filter(x => BY_ID.has(x) || customIds.has(x)))] : [];
  const custom = getCustomTitles({ titles: t });
  const hadBeta = unlocked.includes("joueur_beta");
  // Auto-ajout des titres à condition remplie (kills / quêtes / always).
  for (const def of TITLE_DEFINITIONS) {
    if (!unlocked.includes(def.id) && isTitleUnlocked({ ...user, titles: { unlocked } }, def.id)) unlocked.push(def.id);
  }
  let activeId = t.activeId != null ? String(t.activeId) : null;
  if (!activeId || !unlocked.includes(activeId)) activeId = unlocked.includes("recrue") ? "recrue" : (unlocked[0] || null);
  // Titre Beta offert : affiché d'office pour ceux qui n'ont jamais choisi (défaut Recrue).
  if (unlocked.includes("joueur_beta") && !hadBeta && activeId === "recrue") activeId = "joueur_beta";
  const show = t.show !== false;
  return { unlocked, activeId, show, custom };
}

// Titre visible pour les autres : null si masqué / non débloqué.
export function visibleTitleOf(user) {
  try {
    const st = user?.titles;
    if (!st || st.show === false) return null;
    const def = getTitleById(st.activeId, user);
    if (!def) return null;
    if (!isTitleUnlocked(user, def.id)) return null;
    return def;
  } catch { return null; }
}
