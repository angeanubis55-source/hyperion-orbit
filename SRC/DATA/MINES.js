// SRC/DATA/MINES.js
"use strict";

// Mines (onglet boutique « Mines »). Sprites décodés des vidéos SWF
// (ASSETS/MINES/<id>.webp, 10 colonnes). Effets tenus par le serveur
// (SCRIPTS/MULTI_SERVER.js) : MINE_EFFECTS + constantes ci-dessous.
// [id, nom, code, prix unitaire, largeur frame, hauteur frame, frames, fps, description]
const DEFINITIONS = [
  ["mine_acm", "Mine standard", "ACM-01", 2000000, 24, 23, 10, 12,
    "Inflige 20 % de dégâts (bouclier et coque)."],
  ["mine_ddm", "Mine à dégâts directs", "DDM-01", 5000000, 32, 46, 64, 12,
    "Inflige 20 % de dégâts directement sur la coque."],
  ["mine_sabm", "Mine anti-bouclier", "SABM-01", 8000000, 46, 46, 35, 12,
    "Détruit 50 % du bouclier."],
  ["mine_emp", "Mine IEM", "EMP-M01", 10000000, 46, 46, 35, 12,
    "Dissipe le camouflage."],
  ["mine_slm", "Mine de ralentissement", "SLM-01", 6000000, 48, 58, 3, 6,
    "Ralentit de 50 % pendant 5 secondes."],
  ["mine_im", "Mine d'infection", "IM-01", 16000000, 48, 39, 41, 12,
    "Inflige 60 000 dégâts sur la coque puis 10 000 par seconde pendant 6 secondes."],
];

// Grandes images de l'aperçu boutique (darkorbitwiki.com), 100×100.
const PREVIEWS = new Set(["mine_acm", "mine_ddm", "mine_sabm", "mine_emp", "mine_slm", "mine_im"]);

export const MINE_TYPES = Object.freeze(Object.fromEntries(DEFINITIONS.map(
  ([id, name, code, price, frameW, frameH, frames, fps, desc]) => [id, Object.freeze({
    id, name, code, price, desc,
    icon: `ASSETS/MINES/ICONS/${id}.png`,
    preview: PREVIEWS.has(id) ? `ASSETS/MINES/PREVIEW/${id}.png` : null,
    sheet: `ASSETS/MINES/${id}.webp`,
    frameW, frameH, frames, columns: 10, fps,
  })])));

export function getMineType(id) {
  return MINE_TYPES[String(id || "")] || null;
}

// Effets (darkorbitwiki.com) : pourcentages des valeurs MAX de la victime.
// damage : dégâts répartis bouclier/coque (absorption normale) ;
// hull : dégâts directs sur la coque ; shield : destruction de bouclier.
export const MINE_EFFECTS = Object.freeze({
  mine_acm: Object.freeze({ damagePct: 0.2 }),
  mine_ddm: Object.freeze({ hullPct: 0.2 }),
  mine_sabm: Object.freeze({ shieldPct: 0.5 }),
  mine_emp: Object.freeze({ decloak: true }),
  mine_slm: Object.freeze({ slowPct: 50, slowSec: 5 }),
  // IM-01 : dégâts fixes (coque) + infection, chiffres verts.
  mine_im: Object.freeze({ hullFlat: 60000, infectSec: 6, infectPerSec: 10000, green: true }),
});

export const MINE_ARM_MS = 1000;          // délai avant activation (invisible)
export const MINE_TRIGGER_RADIUS = 100;   // il faut passer à moins de 100 de la mine
export const MINE_BLAST_RADIUS = 275;     // tous les joueurs dans ce rayon sont touchés
// Durée de vie d'une mine posée : 24 h, tenue par le serveur (sauvegardée
// sur disque, survit aux déconnexions et redémarrages). Jamais affichée.
export const MINE_LIFETIME_MS = 24 * 3600_000;
// Recharge officielle (DarkOrbit) : 20 s partagées par toutes les mines.
export const MINE_PLACE_COOLDOWN_MS = 20000;
export const MINE_MAX_PER_PLAYER = 10;    // mines actives par joueur et par carte
