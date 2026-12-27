"use strict";

// Carte Stellaire : cartes visibles et eligibilite au saut direct.
// Les ids sont les clés exactes de MAP_LOADERS (MAP_REGISTRY.js).
// LOW, QZ, 5-2 et Blacklight sont visibles, accessibles par portails uniquement.
// Les Galaxy Gates restent hors de ce schema.
// Une seule planche hexagonale : Lower à gauche, Upper à droite.

// Carte hexagonale (fenêtre Carte Stellaire) : x/y = coin haut-gauche de la
// tuile dans la planche STARMAP_BOARD, big = grande tuile (96x84) sinon
// petite (60x54). Images : ASSETS/UI/STARMAP/TILES/<id>.png (+ _over).
export const STARMAP_BOARD = Object.freeze({ w: 780, h: 472 });
export const STARMAP_TILE = Object.freeze({ small: { w: 60, h: 54 }, big: { w: 96, h: 84 } });

const N = (id, x, y, group, jumpable = true, folder = id, big = false, label = "") =>
  Object.freeze({ id, x, y, big, group, folder, jumpable, label,
    reason: jumpable ? "" : "Accès par les portails uniquement — Jump indisponible." });

export const STARMAP_NODES = Object.freeze([
  // Lower : MMO en bas, EIC à gauche, VRU en haut, PvP au centre.
  N("1-1", 59, 408, "mmo"), N("1-2", 111, 378, "mmo"),
  N("1-3", 111, 317, "mmo"), N("1-4", 162, 349, "mmo"),
  N("2-1", 7, 215, "eic"), N("2-2", 62, 215, "eic"),
  N("2-3", 111, 240, "eic"), N("2-4", 111, 190, "eic"),
  N("3-1", 59, 24, "vru"), N("3-2", 111, 53, "vru"),
  N("3-3", 111, 113, "vru"), N("3-4", 162, 81, "vru"),
  N("4-1", 233, 276, "pvp"), N("4-2", 193, 215, "pvp"),
  N("4-3", 233, 152, "pvp"),
  // Colonne centrale : grandes cartes PvP et pirates.
  N("4-4", 357, 199, "pvp", true, "4-4", true), N("4-5", 358, 19, "pvp", true, "4-5", true),
  N("5-2", 294, 34, "pirate", false),
  // Upper : MMO en bas, EIC au milieu, VRU en haut.
  N("1-5", 502, 373, "mmo"), N("1-6", 542, 331, "mmo"),
  N("1-7", 542, 414, "mmo"), N("1-8", 582, 373, "mmo"),
  N("2-5", 502, 214, "eic"), N("2-6", 542, 172, "eic"),
  N("2-7", 542, 256, "eic"), N("2-8", 582, 214, "eic"),
  N("3-5", 502, 56, "vru"), N("3-6", 542, 12, "vru"),
  N("3-7", 542, 98, "vru"), N("3-8", 582, 56, "vru"),
  // Blacklight à droite, X-BL au centre du losange.
  N("1-BL", 690, 300, "bl", false), N("2-BL", 652, 214, "bl", false),
  N("3-BL", 690, 128, "bl", false), N("X-BL", 714, 214, "bl", false),
  // Cartes spéciales (portails uniquement).
  N("low", 12, 318, "event", false, "LOW_MAP"),
  N("qz", 452, 296, "event", false, "BLIGHTED_MAP"),
  // Carte maudite : affichée « ??? », sans aucun trait ni trajet (à trouver soi-même).
  N("MAUDITE", 339, 366, "event", false, "MAUDITE", true, "???"),
]);

// Anciennes dimensions de l'arbre (STARMAP_LAYOUT, worker) : conservées
// pour les scripts qui les importent encore.
export const STARMAP_UNIT = Object.freeze({ w: 260, h: 200 });
export const STARMAP_NODE = Object.freeze({ w: 224, h: 176 });
export const STARMAP_ART = Object.freeze({ x: 11, y: 39, w: 202, h: 124 });

// Les liaisons viennent des vrais SPAWNS de chaque carte via STARMAP_LAYOUT.

export const STARMAP_JUMP_CHANNEL_SEC = 10;
// Délai entre deux sauts (client + serveur).
export const STARMAP_JUMP_REUSE_SEC = 30;
export const STARMAP_JUMP_FX_SEC = 2.5;
