// SRC/CORE/CATALOG.js
"use strict";

import { SHIP_PACKS, getShipDesignBaseId, getShipPackById, isRemovedShipPack } from "../../SHIP/SHIP_PACKS.js";
import { DRONE_FORMATIONS, SPECIAL_DRONE_PRICE, getDroneShopStillPath } from "../../DRONE/DRONE_TYPES.js";
import { DRONE_DESIGNS, droneDesignBonusLabel } from "../../DRONE/DRONE_DESIGNS.js";
import { DRONE_COSMETICS } from "../../DRONE/DRONE_COSMETICS.js";
import { PET_DESIGNS, PET_DESIGN_PRICE } from "../../PET/PET_DESIGNS.js";
import { ammoDescription } from "../../COMBAT/AMMO_TYPES.js";
import { ROCKET_TYPES, rocketDescription, rocketShopIcon } from "../../COMBAT/ROCKET_TYPES.js";
import { BOOSTERS } from "../DATA/BOOSTERS.js";
import { MINE_TYPES } from "../DATA/MINES.js";
import { EXTRA_TYPES } from "../DATA/EXTRAS.js";
import { BOOTY_KEY_TYPES } from "../DATA/BOOTY.js";
import { isUpgradableItem, parseUpgradeId } from "../DATA/UPGRADES.js";
import { designHasOwnAbility, designHasOwnEffect, getShipEffectStats } from "../../SHIP/SHIP_BONUSES.js";

/**
 * Règle de prix temporaire:
 * - Phoenix (starter, id legacy "PhoenixBleu" = pack "phoenix_bleu") :
 *   de base => jamais dans la boutique (comparaison canonique).
 * - les autres => prix calculé (tu pourras remplacer par un champ price dans SHIP_PACKS plus tard)
 */
function isStarterPackId(shipId) {
  return String(getShipPackById(shipId)?.id || shipId).toLowerCase() === "phoenix_bleu";
}
function defaultShipPrice(pack) {
  // formule simple basée sur la taille / frames (à ajuster)
  const frames = Number(pack.frames || 1);
  const area = (Number(pack.w || 160) * Number(pack.h || 160)) / 1000;
  return Math.round(200000 + frames * 8000 + area * 4000);
}

function roundDesignPrice(value) {
  return Math.max(500000, Math.round((Number(value) || 0) / 500000) * 500000);
}

// Vaisseaux de soin : plus chers que les autres (prix dans SHIP_PACKS).
const HEALER_SHIPS = new Set(["aegis", "solace", "solace_plus", "hammerclaw", "hammerclaw_plus"]);

// Les primes des designs suivent le palier de leur coque : ×4 pour les Plus
// et le Goliath X, ×2 dès 40 M, ×1 en dessous ; ×1,5 de plus pour le soin.
function designPremiumFactor(baseId, basePrice) {
  const id = String(baseId || "").toLowerCase();
  if (!(basePrice >= 40000000)) return 1;
  const tier = id.endsWith("_plus") || id === "goliath_x" ? 4 : 2;
  return tier * (HEALER_SHIPS.has(id) ? 1.5 : 1);
}

// Grille commune à tous les designs. Un cosmétique coûte une fraction de sa
// coque ; seuls ses effets/compétences PROPRES ajoutent une prime. Les bonus
// hérités du vaisseau de base ne sont donc jamais facturés une seconde fois.
function balancedDesignPrice(pack) {
  // Prix forcé à 0 dans SHIP_PACKS (ex : vaisseau TEST) : gratuit.
  if (Number(pack?.price) === 0) return 0;
  const baseId = getShipDesignBaseId(pack?.id);
  const basePack = getShipPackById(baseId);
  const basePrice = Number(basePack?.price) > 0
    ? Number(basePack.price)
    : defaultShipPrice(basePack || pack || {});
  const cosmeticPrice = Math.max(1000000, basePrice * 0.3);
  const factor = designPremiumFactor(baseId, basePrice);
  let premium = 0;
  if (designHasOwnEffect(pack?.id)) {
    const fx = getShipEffectStats(pack?.id);
    premium += Number(fx.damagePct || 0) * 2000000;
    premium += Number(fx.hpPct || 0) * 1000000;
    premium += Number(fx.shieldPct || 0) * 1000000;
    premium += Number(fx.speedPct || 0) * 1500000;
    premium += Number(fx.laserHitPct || 0) * 1000000;
    premium += Number(fx.rocketHitPct || 0) * 1000000;
    premium += Number(fx.penPct || 0) * 2000000;
    premium += Number(fx.expPct || 0) * 600000;
    premium += Number(fx.honorPct || 0) * 600000;
    premium += Number(fx.speedFlat || 0) * 750000;
    premium += Number(fx.flatHp || 0) * 50;
  }
  if (designHasOwnAbility(pack?.id)) premium += Math.max(15000000, basePrice * 0.2 / factor);
  return roundDesignPrice(cosmeticPrice + premium * factor);
}

export const CATALOG = {
  droneDesigns: Object.values(DRONE_DESIGNS).map(design => ({
    id: design.itemId, name: design.name, icon: design.icon, shopHidden: true,
    droneDesign: { id: design.id }, desc: droneDesignBonusLabel(design, { effects: design.effects }),
  })),
  // Designs cosmétiques de drones (boutique DESIGNS DRONES) : apparence seule,
  // un exemplaire par drone équipé (case Cosmétique du hangar).
  droneCosmetics: DRONE_COSMETICS.map(design => ({
    id: design.itemId, name: design.name, price: design.price, icon: `/${design.still}`,
    droneCosmetic: { id: design.id },
    desc: design.effect
      ? "Design cosmétique de drone avec effet animé.\nRemplace l'apparence du drone, sans changer ses bonus.\nUn exemplaire par drone."
      : "Design cosmétique de drone.\nRemplace l'apparence du drone, sans changer ses bonus.\nUn exemplaire par drone.",
  })),
  // Munitions lasers officielles (icônes : itemsControlMenu_texture officielle).
  // Dégâts : LCB-10 x1 (base, stock infini, non vendue), MCB-25 x2, MCB-50 x3,
  // UCB-100 x4, SAB-50 (vole le bouclier x2 + recharge le tien), RSB-75 x6.
  ammo: [
  { id: "ammo_x2", name: "MCB-25", price: 500000, give: { ammo: { x2: 1000 } },
    code: "MCB-25", mult: 2, laser: "bleu",
    desc: "Batterie moyenne capacité : dégâts doublés (×2).", effect: "Tirs bleus." },
  { id: "ammo_x3", name: "MCB-50", price: 1500000, give: { ammo: { x3: 1000 } },
    code: "MCB-50", mult: 3, laser: "vert",
    desc: "Batterie capacité max : dégâts triplés (×3).", effect: "Tirs verts." },
  { id: "ammo_x4", name: "UCB-100", price: 5000000, shopHidden: true, give: { ammo: { x4: 1000 } },
    code: "UCB-100", mult: 4, laser: "blanc",
    desc: "Batterie ultra capacité : dégâts quadruplés (×4). Assemblage uniquement.", effect: "Tirs blancs." },
  { id: "ammo_sab", name: "SAB-50", price: 2500000, give: { ammo: { sab: 1000 } },
    code: "SAB-50", mult: 2, laser: "bleu (cercles)",
    desc: "Vole le bouclier adverse et recharge le tien. Aucun dégât coque.", effect: "Cercles bleus + faisceau inversé (cible → toi)." },
  { id: "ammo_x6", name: "RSB-75", price: 15000000, give: { ammo: { x6: 1000 } },
    code: "RSB-75", mult: 6, laser: "orange",
    desc: "Batterie de salve rapide : dégâts sextuplés (×6).", effect: "Tirs oranges." },
  // Munitions spéciales officielles (effets : voir COMBAT/AMMO_TYPES.js).
  { id: "ammo_rcb", name: "RCB-140", price: 30000000, shopHidden: true, give: { ammo: { rcb: 1000 } },
    code: "RCB-140", mult: 7, laser: "violet",
    desc: "Munition d'événement : dégâts septuplés (×7). Assemblage uniquement.", effect: "Tirs violets." },
  { id: "ammo_cbo", name: "CBO-100", price: 10000000, give: { ammo: { cbo: 1000 } },
    code: "CBO-100", mult: 3, laser: "violet (absorption)",
    desc: "Dégâts triplés (×3) + vole le bouclier adverse (×1).", effect: "Faisceau inversé (cible → toi)." },
  { id: "ammo_job", name: "JOB-100", price: 2500000, give: { ammo: { job: 1000 } },
    code: "JOB-100", mult: 2, laser: "jaune-vert",
    desc: "×3,5 contre les NPC, ×2 contre les JOUEURS.", effect: "Tirs jaune-vert." },
  { id: "ammo_rb", name: "RB-214", price: 6000000, give: { ammo: { rb: 1000 } },
    code: "RB-214", mult: 4, laser: "or",
    desc: "Dégâts quadruplés (×4), ×8 contre les Demaners.", effect: "Tirs dorés." },
  { id: "ammo_pib", name: "PIB-100", price: 14000000, give: { ammo: { pib: 1000 } },
    code: "PIB-100", mult: 4, laser: "vert",
    desc: "Dégâts quadruplés (×4) + infecte la cible (vitesse −10 %, 15 s).", effect: "Tirs verts." },
  { id: "ammo_idb", name: "IDB-125", price: 18000000, give: { ammo: { idb: 1000 } },
    code: "IDB-125", mult: 1, laser: "magenta (progressif)",
    desc: "Dégâts progressifs jusqu'à ×6. Retombe à ×1 après 3 s sans tirer.", effect: "Tirs magenta." },
  { id: "ammo_vb", name: "VB-142", price: 9000000, give: { ammo: { vb: 1000 } },
    code: "VB-142", mult: 4, laser: "mauve",
    desc: "Dégâts quadruplés (×4), ×7 contre Styxus et Charopos.", effect: "Tirs mauves." },
  { id: "ammo_emaa", name: "EMAA-20", price: 9000000, give: { ammo: { emaa: 1000 } },
    code: "EMAA-20", mult: 4, laser: "vert-jaune",
    desc: "Dégâts quadruplés (×4), ×7 contre les Mimesis.", effect: "Tirs vert-jaune." },
  { id: "ammo_sbl", name: "SBL-100", price: 45000000, give: { ammo: { sbl: 1000 } },
    code: "SBL-100", mult: 4, laser: "cyan",
    desc: "Dégâts quadruplés (×4), ×8 contre les Sibelons.", effect: "Tirs cyan." },
  { id: "ammo_abl", name: "A-BL", price: 10000000, give: { ammo: { abl: 1000 } },
    code: "A-BL", mult: 4, laser: "rose", shopHidden: true,
    desc: "Dégâts quadruplés (×4), ×8 contre Invoke et Mindfire Behemoth.", effect: "Tirs roses." },
  { id: "ammo_tent", name: "TENT-100", price: 50000000, give: { ammo: { tent: 1000 } },
    code: "TENT-100", mult: 4, laser: "violet-bleu",
    desc: "Dégâts quadruplés (×4), ×8 contre les Lordakiums.", effect: "Tirs violet-bleu." },
  { id: "ammo_ice", name: "ICE-100", price: 55000000, give: { ammo: { ice: 1000 } },
    code: "ICE-100", mult: 4, laser: "glace",
    desc: "Dégâts quadruplés (×4), ×8 contre l'Emperor Kristallon et tous les NPC de la GG d'hiver.", effect: "Tirs glacés." },
  { id: "ammo_xbl", name: "AUREUS-12", price: 125000000, give: { ammo: { xbl: 1000 } },
    code: "AUREUS-12", mult: 4, laser: "or",
    desc: "Dégâts quadruplés (×4), ×12 contre l'Ultra Mindfire Behemoth, ×8 contre l'Ultra Abide et l'Ultra SteadFast.", effect: "Tirs dorés." },
  ].map((item) => {
    const ammoId = Object.keys(item.give.ammo)[0];
    return { ...item, desc: ammoDescription(ammoId) };
  }),

  // Roquettes (lanceur natif + lance-roquettes) : généré depuis data/rockets.js.
  // Nouvelles roquettes = juste une entrée là-bas, la boutique suit toute seule.
  // Une seule catégorie boutique "Roquettes", le flag manual distingue l'usage.
  rockets: Object.values(ROCKET_TYPES).map((r) => ({
    id: `rocket_${r.id}`,
    name: r.name,
    price: r.packPrice,
    give: { rockets: { [r.id]: r.packSize } },
    icon: rocketShopIcon(r.id),
    manual: r.manual !== false,
    desc: rocketDescription(r.id),
    // R-IC3 / RC-100 / SHG retirés de la vente (assemblage uniquement).
    ...(r.id === "ric3" || r.id === "rc100" || r.id === "shg01" || r.id === "shg02" ? { shopHidden: true } : {}),
  })),

  // Mines : 1 achat = 1 mine (stock réel dans u.mines). Effets : à venir.
  mines: Object.values(MINE_TYPES).map((m) => ({
    id: m.id, name: m.code, code: m.code, fullName: m.name, price: m.price,
    give: { mines: { [m.id]: 1 } },
    icon: `/${m.icon}`, desc: m.desc,
    ...(m.preview ? { preview: `/${m.preview}` } : {}),
  })).concat(Object.values(EXTRA_TYPES).map((x) => ({
    // Extras en jeu (IEM / ISH / SMB / CL04K-XL) : 1 achat = 1 utilisation.
    id: x.id, name: x.code, code: x.code, fullName: x.name, price: x.price,
    give: { extras: { [x.key]: 1 } },
    icon: `/${x.icon}`, desc: x.desc,
  }))),

  // Générateurs de vitesse officiels (darkorbitwiki.com/equipment/generators).
  // Prix uridium convertis en crédits (×1000) : G3N-6900 (1000 U), G3N-7900 (2000 U).
  speedGen: [
    { id: "spd_g3n1010", name: "G3N-1010", price: 2000, icon: "/ASSETS/ITEMS/G3N-1010.png", module: { type: "speed",  bonusSpeed: 2 } },
    { id: "spd_g3n2010", name: "G3N-2010", price: 4000, icon: "/ASSETS/ITEMS/G3N-2010.png", module: { type: "speed",  bonusSpeed: 3 } },
    { id: "spd_g3n3210", name: "G3N-3210", price: 8000, icon: "/ASSETS/ITEMS/G3N-3210.png", module: { type: "speed",  bonusSpeed: 4 } },
    { id: "spd_g3n3310", name: "G3N-3310", price: 16000, icon: "/ASSETS/ITEMS/G3N-3310.png", module: { type: "speed",  bonusSpeed: 5 } },
    { id: "spd_g3n4900", name: "G3N-4900", price: 600000, icon: "/ASSETS/ITEMS/G3N-3310.png", module: { type: "speed",  bonusSpeed: 6 } },
    { id: "spd_g3n6900", name: "G3N-6900", price: 5000000, icon: "/ASSETS/ITEMS/G3N-6900.png", module: { type: "speed",  bonusSpeed: 7 } },
    { id: "spd_g3n7900", name: "G3N-7900", price: 12000000, icon: "/ASSETS/ITEMS/G3N-7900.png", module: { type: "speed",  bonusSpeed: 10 } },
  ],

  // Générateurs de bouclier officiels (valeur + absorption).
  // L'absorption équipée = max des générateurs montés (défaut 80 % sans générateur).
  // Prix uridium/assemblage convertis : B02 (10000 U), autres : estimation boutique.
  shieldGen: [
    { id: "shd_sg3na01", name: "SG3N-A01", price: 8000, icon: "/ASSETS/ITEMS/SG3N-A01.png", module: { type: "shield", bonusShield: 1000, absorbPct: 40 } },
    { id: "shd_fs01", name: "FS-01", price: 256000, icon: "/ASSETS/ITEMS/FS-01.png", module: { type: "shield", bonusShield: 3200, absorbPct: 70 } },
    { id: "shd_sg3na02", name: "SG3N-A02", price: 40000, icon: "/ASSETS/ITEMS/SG3N-A02.png", module: { type: "shield", bonusShield: 5000, absorbPct: 50 } },
    { id: "shd_sg3na03", name: "SG3N-A03", price: 256000, icon: "/ASSETS/ITEMS/SG3N-A03.png", module: { type: "shield", bonusShield: 5000, absorbPct: 60 } },
    { id: "shd_fs02", name: "FS-02", price: 2560000, icon: "/ASSETS/ITEMS/FS-02.png", module: { type: "shield", bonusShield: 5600, absorbPct: 75 } },
    { id: "shd_fs03", name: "FS-03", price: 8000000, icon: "/ASSETS/ITEMS/FS-03.png", module: { type: "shield", bonusShield: 8000, absorbPct: 80 } },
    { id: "shd_sg3nb00", name: "SG3N-B00", price: 1400000, icon: "/ASSETS/ITEMS/SG3N-B00.png", module: { type: "shield", bonusShield: 9000, absorbPct: 70 } },
    { id: "shd_sg3nb01", name: "SG3N-B01", price: 1800000, icon: "/ASSETS/ITEMS/SG3N-B01.png", module: { type: "shield", bonusShield: 9500, absorbPct: 70 } },
    { id: "shd_sg3nb02", name: "SG3N-B02", price: 10000000, icon: "/ASSETS/ITEMS/SG3N-B02.png", module: { type: "shield", bonusShield: 10000, absorbPct: 80 } },
    { id: "shd_fs04", name: "FS-04", price: 20000000, icon: "/ASSETS/ITEMS/FS-04.png", module: { type: "shield", bonusShield: 11400, absorbPct: 80 } },
    { id: "shd_sg3nb03", name: "SG3N-B03", price: 22000000, icon: "/ASSETS/ITEMS/SG3N-B03.png", module: { type: "shield", bonusShield: 11450, absorbPct: 80 } },
    { id: "shd_sg3np01", name: "SG3N-P01", price: 3000000, icon: "/ASSETS/ITEMS/SG3N-P01.png", petOnly: true, module: { type: "shield", bonusShield: 11500 } },
    { id: "shd_sg3npx01", name: "SG3N-PX01", price: 8000000, icon: "/ASSETS/ITEMS/SG3N-PX01.png", petOnly: true, module: { type: "shield", bonusShield: 11900, absorbPct: 80 } },
  ],

  // Canons laser officiels (prix existants conservés).
  // Bonus appliqués par le moteur, TOUS x nombre équipé (vaisseau + drones) :
  // vsMatch (AA-1, LF-3, Magmadrill, Paritydrill, AAP-1, PR-L, LF-6),
  // overdrive tous les 5 tirs : PR-L +200/canon, Caucasus +100/canon
  // (ex : 1 PR-L = +200, 2 = +400, 35 = +7000 sur le 5e tir),
  // critique OS-L (+3 %/canon, plafond 50 %, dégâts ×2), coque LF-4-HP (+0,5 %/canon), set
  // Mortifier (+1 % de dégâts globaux par canon monté, plafond 22 %), U-LF4 (128-220 aléatoires/canon).
  // Bonus PVP uniquement documentés (jeu 100 % NPC) : MD, LF-5-AL.
  // AM-L absent (aucune stat officielle). SL/SLL = canons NPC, non vendus.
  lasers: [
    { id: "laser_lf1", name: "laser LF-1", price: 15000, icon: "/ASSETS/LASERS/lf_1_100x100.png", module: { type: "laser", damage: 65 }, desc: "65 dégâts." },
    { id: "laser_mp1", name: "laser MP-1", price: 20000, icon: "/ASSETS/LASERS/mp_1_100x100.png", module: { type: "laser", damage: 60, playerDamage: 70 }, desc: "70 dégâts contre les JOUEURS,\n60 dégâts contre les NPC." },
    { id: "laser_lf2", name: "laser LF-2", price: 150000, icon: "/ASSETS/LASERS/lf_2_100x100.png", module: { type: "laser", damage: 140 }, desc: "140 dégâts." },
    { id: "laser_lf3", name: "laser LF-3", price: 1200000, icon: "/ASSETS/LASERS/lf_3_100x100.png", module: { type: "laser", damage: 175, vsMatch: [/^npc_/], vsMult: 1.15, vsLabel: "NPC" }, desc: "175 dégâts contre les JOUEURS,\n201 dégâts contre les NPC." },
    { id: "laser_lfp01", name: "laser LF-P01", price: 5000000, icon: "/ASSETS/LASERS/lf_p01_100x100.png", petOnly: true, module: { type: "laser", damage: 280 }, desc: "280 dégâts, montable uniquement sur le P.E.T." },
    { id: "laser_ulf4", name: "laser U-LF4 Instable", price: 5500000, icon: "/ASSETS/LASERS/lf_4_unstable_100x100.png", module: { type: "laser", damage: 174, unstable: true }, desc: "Instable : 128 à 220 dégâts aléatoires par canon et par tir." },
    { id: "laser_lf4", name: "laser LF-4", price: 9000000, icon: "/ASSETS/LASERS/lf_4_100x100.png", module: { type: "laser", damage: 200 }, desc: "200 dégâts." },
    { id: "laser_lfpx01", name: "laser LF-PX01", price: 12000000, icon: "/ASSETS/LASERS/lf_px01_100x100.png", petOnly: true, module: { type: "laser", damage: 300 }, desc: "300 dégâts, montable uniquement sur le P.E.T." },
    { id: "laser_aap1", name: "laser AAP-1", price: 14000000, icon: "/ASSETS/LASERS/aap_1_100x100.png", petOnly: true, module: { type: "laser", damage: 225, vsMatch: [/Mimesis/], vsMult: 525 / 225, vsLabel: "Mimesis" }, desc: "225 dégâts ou 525 dégâts contre les Mimesis, montable uniquement sur le P.E.T." },
    { id: "laser_aa1", name: "laser AA-1", price: 11000000, icon: "/ASSETS/LASERS/aa_1_100x100.png", module: { type: "laser", damage: 180, vsMatch: [/Mimesis/], vsMult: 305 / 180, vsLabel: "Mimesis" }, desc: "180 dégâts ou 305 dégâts contre les Mimesis." },
    { id: "laser_lf4hp", name: "laser LF-4 Hyperplasmoid", price: 22000000, icon: "/ASSETS/LASERS/lf_4_hp_100x100.png", module: { type: "laser", damage: 225, hpPct: 0.5 }, desc: "225 dégâts + 0,5 % de coque max par canon monté." },
    { id: "laser_lf4md", name: "laser LF-4 Magmadrill", price: 22000000, icon: "/ASSETS/LASERS/lf_4_md_100x100.png", module: { type: "laser", damage: 230, vsMatch: [/^npc_/], vsMult: 201 / 230, vsLabel: "NPC" }, desc: "230 dégâts contre les JOUEURS,\n201 dégâts contre les NPC." },
    { id: "laser_lf4pd", name: "laser LF-4 Paritydrill", price: 30000000, icon: "/ASSETS/LASERS/lf_4_pd_100x100.png", module: { type: "laser", damage: 200, vsMatch: [/^npc_/], vsMult: 275 / 200, vsLabel: "NPC" }, desc: "200 dégâts contre les JOUEURS,\n275 dégâts contre les NPC." },
    { id: "laser_caucasus", name: "laser Caucasus", price: 42000000, icon: "/ASSETS/LASERS/caucasus_100x100.png", module: { type: "laser", damage: 230, overdrive: 100 }, desc: "230 dégâts,\n+100 dégâts tous les 5 tirs." },
    { id: "laser_lf5", name: "laser LF-5", price: 70000000, icon: "/ASSETS/LASERS/lf_5_100x100.png", module: { type: "laser", damage: 245 }, desc: "245 dégâts." },
    { id: "laser_lf5al", name: "laser LF-5 Anchorlock", price: 72000000, shopHidden: true, icon: "/ASSETS/LASERS/lf_5_al_100x100.png", module: { type: "laser", damage: 265 }, desc: "265 dégâts." },
    { id: "laser_prl", name: "laser PR-L Prometheus", price: 150000000, shopHidden: true, icon: "/ASSETS/LASERS/pr_l_100x100.png", module: { type: "laser", damage: 210, vsMatch: [/Impulse/, /Attend/, /Invoke/, /Mindfire/], vsMult: 3.5, vsLabel: "NPC Blacklight", overdrive: 200 }, desc: "210 dégâts,\n+200 tous les 5 tirs,\n×3,5 contre Impulse, Attend, Invoke et Mindfire. Quêtes et assemblage uniquement." },
    { id: "laser_osl", name: "laser OS-L Odysseus", price: 380000000, icon: "/ASSETS/LASERS/os_l_100x100.png", module: { type: "laser", damage: 220, critPct: 3 }, desc: "220 dégâts,\nPeut causer un coup critique à 200 %,\nchaque laser monté offre 3 % supplémentaire (plafond 50 %)." },
    { id: "laser_lf5mf", name: "laser LF-5 Mortifier", price: 850000000, icon: "/ASSETS/LASERS/lf_5_mf_100x100.png", module: { type: "laser", damage: 275, mf: true }, desc: "275 dégâts,\nChaque laser équipé offre 1 % de dégâts supplémentaire total (plafond 22 %)." },
    { id: "laser_lf6", name: "laser Xénocide", price: 1500000000, icon: "/ASSETS/LASERS/lf_6_100x100.png", noPet: true, module: { type: "laser", damage: 220, vsMatch: [/^npc_/], vsMult: 420 / 220, vsLabel: "NPC", blMult: 175 / 420, ggBonus: { gate: "awakened", damage: 510 } }, desc: "220 dégâts contre les JOUEURS,\n420 dégâts contre les NPC,\n175 dégâts contre les NPC Blacklight (Impulse, Attend, Invoke, Mindfire),\n+510 dégâts supplémentaire dans la GG Awakened." },
    { id: "particle_cannon_thermal", name: "Canon à particules thermique", price: 10500000000, icon: "/ASSETS/ITEMS/EXTRAS/CANON_PARTICULES_THERMIQUE.png", module: { type: "particle", shot: "thermal" }, desc: "25 % de chance à chaque tir laser de tirer un rayon thermique\n(16 571 dégâts à la cible, puis 16 571 dégâts bonus\nà la fin de l'effet thermique).\nEmplacement Canon à particules (1 par vaisseau)." },
    { id: "particle_cannon_corrosive", name: "Canon à particules corrosif", price: 35500000000, icon: "/ASSETS/ITEMS/EXTRAS/CANON_PARTICULES_CORROSIF.png", module: { type: "particle", shot: "corrosive" }, desc: "25 % de chance à chaque tir laser de tirer un rayon corrosif\n(32 406 dégâts à la cible, puis +30 % de pénétration\nsur elle pendant 1 s).\nEmplacement Canon à particules (1 par vaisseau)." },
    { id: "particle_cannon_aurum", name: "Canon à particules Aurum", price: 100000000000, shopHidden: true, icon: "/ASSETS/ITEMS/EXTRAS/CANON_PARTICULES_AURUM.png", module: { type: "particle", shot: "aurum" }, desc: "25 % de chance à chaque tir laser de tirer un rayon Aurum\n(85 000 dégâts à la cible),\npuis la cible brûle pendant 1 s (30 000 dégâts).\nEmplacement Canon à particules (1 par vaisseau).\nObtenable uniquement à l'assemblage." },
    { id: "particle_cannon_electro", name: "Canon à particules électrique", price: 75000000000, icon: "/ASSETS/ITEMS/EXTRAS/CANON_PARTICULES_ELECTRIQUE.png", module: { type: "particle", shot: "electro" }, desc: "25 % de chance à chaque tir laser de tirer un rayon électrique\n(76 514 dégâts à la cible, puis éclairs vers 5 cibles\nau hasard dans un rayon de 600 : 15 200 dégâts chacune).\nEmplacement Canon à particules (1 par vaisseau)." },
    ],

  extras: [
    { id: "extra_radar", name: "Extra: Radar +", price: 250000, module: { type: "extra", key: "radar_plus" } },
    { id: "extra_loot",  name: "Extra: Loot +",  price: 500000, module: { type: "extra", key: "loot_plus" } },
    // Extras CPU (SRC/DATA/SHIP_EXTRAS.js) : 1 seul de chaque par vaisseau
    // (un seul CPU de réparation, 01 ou 02).
    { id: "extra_cargo_cpu", name: "CPU Soute", price: 30000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_SOUTE.png", module: { type: "extra", key: "cargo2x" }, desc: "Double la soute du vaisseau.\nUn seul peut être équipé." },
    { id: "extra_fuel_cpu", name: "CPU Carburant", price: 10000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_CARBURANT.png", module: { type: "extra", key: "petfuel" }, desc: "Achète automatiquement 1 000 carburant P.E.T\ndès que le réservoir passe sous 1 000.\nUn seul peut être équipé." },
    { id: "extra_radar_cpu", name: "CPU Radar", price: 20000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_RADAR.png", module: { type: "extra", key: "radar" }, desc: "+500 de portée sur la mini-carte et dans la map.\nUn seul peut être équipé." },
    { id: "extra_double_rocket_cpu", name: "CPU Double roquette", price: 50000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_DOUBLE_ROQUETTE.png", module: { type: "extra", key: "rocket2" }, desc: "Lance 1 roquette toutes les 0,5 s (cadence doublée).\nUn seul peut être équipé." },
    { id: "extra_repair_cpu_02", name: "CPU Réparation 02", price: 40000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_REPARATION_02.png", module: { type: "extra", key: "repair2" }, desc: "Le robot réparateur se lance 2 s plus tôt.\nUn seul CPU de réparation peut être équipé." },
    { id: "extra_repair_cpu_01", name: "CPU Réparation 01", price: 20000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_REPARATION_01.png", module: { type: "extra", key: "repair1" }, desc: "Le robot réparateur se lance 1 s plus tôt.\nUn seul CPU de réparation peut être équipé." },
    { id: "extra_aim_cpu_01", name: "CPU Visée 01", price: 30000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_VISEE_01.png", module: { type: "extra", key: "aim1" }, desc: "Évite 25 % des MISS (lasers et roquettes).\nUn seul CPU de visée peut être équipé." },
    { id: "extra_aim_cpu_02", name: "CPU Visée 02", price: 60000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_VISEE_02.png", module: { type: "extra", key: "aim2" }, desc: "Évite 50 % des MISS (lasers et roquettes).\nUn seul CPU de visée peut être équipé." },
    { id: "extra_slot_cpu_01", name: "CPU Emplacement 01", price: 20000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_EMPLACEMENT_01.png", module: { type: "extra", key: "slot1" }, desc: "+1 emplacement d'extras en plus (son propre emplacement est rendu).\nUn seul CPU d'emplacement peut être équipé." },
    { id: "extra_slot_cpu_02", name: "CPU Emplacement 02", price: 40000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_EMPLACEMENT_02.png", module: { type: "extra", key: "slot2" }, desc: "+2 emplacements d'extras en plus (son propre emplacement est rendu).\nUn seul CPU d'emplacement peut être équipé." },
    { id: "extra_slot_cpu_03", name: "CPU Emplacement 03", price: 70000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_EMPLACEMENT_03.png", module: { type: "extra", key: "slot3" }, desc: "+3 emplacements d'extras en plus (son propre emplacement est rendu).\nUn seul CPU d'emplacement peut être équipé." },
    { id: "extra_slot_cpu_04", name: "CPU Emplacement 04", price: 100000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_EMPLACEMENT_04.png", module: { type: "extra", key: "slot4" }, desc: "+4 emplacements d'extras en plus (son propre emplacement est rendu).\nUn seul CPU d'emplacement peut être équipé." },
    { id: "extra_shield_cpu", name: "CPU Bouclier", price: 40000000000, icon: "/ASSETS/ITEMS/EXTRAS/CPU_BOUCLIER.png", module: { type: "extra", key: "shieldregen" }, desc: "Régénère 0,2 % du bouclier par seconde, en toutes circonstances.\nUn seul peut être équipé." },
    // CPU Générateur / CPU Laser (SRC/DATA/SHIP_EXTRAS.js) : cumulables.
    { id: "extra_turbomine_01", name: "CPU Générateur", price: 2000000000000, icon: "/ASSETS/ITEMS/EXTRAS/TURBOMINE_01.png", module: { type: "extra", key: "turbomine1" }, desc: "+1 emplacement de générateur.\nPeut être équipé plusieurs fois." },
    { id: "extra_turbomine_02", name: "CPU Laser", price: 2000000000000, icon: "/ASSETS/ITEMS/EXTRAS/TURBOMINE_02.png", module: { type: "extra", key: "turbomine2" }, desc: "+1 emplacement de laser.\nPeut être équipé plusieurs fois." },
    { id: "extra_particle_cannon", shopHidden: true, name: "Canon à particules", price: 5000000000, icon: "/ASSETS/ITEMS/EXTRAS/CANON_PARTICULES.png", module: { type: "extra", key: "particle" }, desc: "En attaque, tire de temps en temps un rayon à particules (thermique, électrique ou corrosif) : 50 000 dégâts à la cible.\nUn seul peut être équipé." },
    { id: "logdisk", name: "Logfile", price: 300000, icon: "/ASSETS/ITEMS/EXTRAS/LOGFILE.png", give: { logDisks: 1 }, desc: "Disque de log pour l'arbre de compétences pilote.\nÉchange-les contre des points pilote (bouton Échanger)." },
    // Clés booty (SRC/DATA/BOOTY.js) : 1 achat = 1 clé = 1 booty box ouverte.
    ...Object.values(BOOTY_KEY_TYPES).map((k) => ({
      id: k.id, name: k.name, code: k.code, fullName: k.name, price: k.price,
      give: { bootyKeys: { [k.key]: 1 } },
      icon: `/${k.icon}`,
      desc: k.desc,
    })),
  ],

  // Base de Combat : pièces achetées en ressources (mêmes prix qu'aux enchères).
  station: [
    { id: "station_laser_1", name: "Laser station Niv. 1", price: 20000000, icon: "/ASSETS/BATTLESTATION/LASER_STATION_NIV_1.png", give: { resources: { station_laser_1: 1 } }, desc: "Canon pour base de combat, niveau 1." },
    { id: "station_rocket_1", name: "Roquette station Niv. 1", price: 30000000, icon: "/ASSETS/BATTLESTATION/ROQUETTE_STATION_NIV_1.png", give: { resources: { station_rocket_1: 1 } }, desc: "Lance-roquettes pour base de combat, niveau 1." },
    { id: "station_module_dmg", name: "Module DMG", price: 40000000, icon: "/ASSETS/BATTLESTATION/MODULE_DMG.png", give: { resources: { station_module_dmg: 1 } }, desc: "Module pour base de combat : dégâts." },
    { id: "station_module_exp", name: "Module EXP", price: 40000000, icon: "/ASSETS/BATTLESTATION/MODULE_EXP.png", give: { resources: { station_module_exp: 1 } }, desc: "Module pour base de combat : expérience." },
    { id: "station_module_hon", name: "Module HON", price: 40000000, icon: "/ASSETS/BATTLESTATION/MODULE_HON.png", give: { resources: { station_module_hon: 1 } }, desc: "Module pour base de combat : honneur." },
    { id: "station_module_rep", name: "Module REP", price: 40000000, icon: "/ASSETS/BATTLESTATION/MODULE_REP.png", give: { resources: { station_module_rep: 1 } }, desc: "Module pour base de combat : réparation." },
    { id: "station_laser_2", name: "Laser station Niv. 2", price: 80000000, icon: "/ASSETS/BATTLESTATION/LASER_STATION_NIV_2.png", give: { resources: { station_laser_2: 1 } }, desc: "Canon pour base de combat, niveau 2." },
    { id: "station_rocket_2", name: "Roquette station Niv. 2", price: 90000000, icon: "/ASSETS/BATTLESTATION/ROQUETTE_STATION_NIV_2.png", give: { resources: { station_rocket_2: 1 } }, desc: "Lance-roquettes pour base de combat, niveau 2." },
    { id: "station_laser_3", name: "Laser station Niv. 3", price: 200000000, icon: "/ASSETS/BATTLESTATION/LASER_STATION_NIV_3.png", give: { resources: { station_laser_3: 1 } }, desc: "Canon pour base de combat, niveau 3." },
    { id: "station_core", name: "Cœur de base", price: 600000000, icon: "/ASSETS/BATTLESTATION/CENTRE.png", give: { resources: { station_core: 1 } }, desc: "Cœur pour base de combat, à poser en premier." },
  ],

  drones: [
    { id: "drone_iris", name: "Drone Iris", price: 15000000, drone: { type: "iris" }, icon: getDroneShopStillPath("iris") },
    { id: "drone_apis", name: "Drone Apis", price: SPECIAL_DRONE_PRICE, drone: { type: "apis" }, icon: getDroneShopStillPath("apis") },
    { id: "drone_zeus", name: "Drone Zeus", price: SPECIAL_DRONE_PRICE, drone: { type: "zeus" }, icon: getDroneShopStillPath("zeus") },
  ],

  pets: [
    { id: "pet_niveau1", name: "P.E.T", price: 16000000, icon: "/PET/PET_SHOP.png", pet: { id: "niveau1" } },
    { id: "pet_fuel", name: "Essence P.E.T", price: 100, icon: "/PET/pet-fuel_100x100.png", petFuel: { units: 1 }, desc: "Recharge le réservoir du REX (+1 carburant / unité)." },
    { id: "pet_hull", name: "Coque+ P.E.T", price: 50000, icon: "/PET/upgrade-g-hp1_100x100.png", petHull: { hp: 10000 }, desc: "+10 000 HP définitifs au REX (10 achats max, prix ×2 à chaque achat)." },
  ],

  // Designs P.E.T : cosmétiques uniques (inventory.petDesigns).
  petDesigns: Object.values(PET_DESIGNS).map(design => ({
    id: design.itemId, name: design.name, price: PET_DESIGN_PRICE, icon: design.icon, preview: design.icon,
    petDesign: { id: design.id },
  })),

  // Tickets : relance gratuite à la roulette des modules (image fournie plus tard).
  tickets: [
    { id: "ticket_module_reroll", name: "Ticket relance module", price: 125000000, icon: "/ASSETS/ITEMS/TICKET_MODULE_REROLL.png", ticket: { kind: "module_reroll" }, desc: "Une relance gratuite à la roulette des modules." },
    { id: "ticket_module_roll", name: "Ticket tirage module", price: 3000000000, icon: "/ASSETS/ITEMS/TICKET_MODULE_TIRAGE.png", ticket: { kind: "module_roll" }, desc: "Un tirage supplémentaire à la roulette des modules, même quand le quota du jour est épuisé." },
  ],

  // Gears P.E.T officiels (darkorbitwiki.com/p-e-t). Prix uridium → crédits (×1000).
  // Paliers officiels : niveau 2 dès P.E.T 4, niveau 3 dès P.E.T 8.
  // Branchés dans le moteur : G-AL / G-AR (auto-collecte), G-EL
  // (localisateur), G-REP (régén coque), G-KK (kamikaze), G-TRA (trader),
  // G-FS (flamme), G-HPL (lien HP), G-BC / G-BH (bouées) — voir PET/PET_GEARS.js.
  // C-GM/C-SR absents (aucune icône officielle).
  petGears: [
    { id: "gear_gal1", name: "G-AL1 · Auto-Loot", price: 7500000, icon: "/PET/PET_GEARS/G-AL1.png", petLevel: 0, petGear: { key: "al", level: 1 }, desc: "Collecte cargo + bonus boxes, portée 700." },
    { id: "gear_gal2", name: "G-AL2 · Auto-Loot", price: 17500000, icon: "/PET/PET_GEARS/G-AL1.png", petLevel: 4, petGear: { key: "al", level: 2 }, desc: "Collecte cargo + bonus boxes, portée 1500." },
    { id: "gear_gal3", name: "G-AL3 · Auto-Loot", price: 37500000, icon: "/PET/PET_GEARS/G-AL1.png", petLevel: 8, petGear: { key: "al", level: 3 }, desc: "Collecte cargo + bonus boxes, portée 3000." },
    { id: "gear_gal4", name: "G-AL4 · Auto-Loot", price: 75000000, icon: "/PET/PET_GEARS/G-AL1.png", petLevel: 20, petGear: { key: "al", level: 4 }, desc: "Collecte cargo + bonus boxes, portée 3750." },
    { id: "gear_gar1", name: "G-AR1 · Collecteur", price: 2500000, icon: "/PET/PET_GEARS/G-AR1.png", petLevel: 0, petGear: { key: "ar", level: 1 }, desc: "Collecte minerais, portée 700." },
    { id: "gear_gar2", name: "G-AR2 · Collecteur", price: 6000000, icon: "/PET/PET_GEARS/G-AR1.png", petLevel: 4, petGear: { key: "ar", level: 2 }, desc: "Collecte minerais, portée 1500." },
    { id: "gear_gar3", name: "G-AR3 · Collecteur", price: 17500000, icon: "/PET/PET_GEARS/G-AR1.png", petLevel: 8, petGear: { key: "ar", level: 3 }, desc: "Collecte minerais, portée 3000." },
    { id: "gear_gar4", name: "G-AR4 · Collecteur", price: 35000000, icon: "/PET/PET_GEARS/G-AR1.png", petLevel: 20, petGear: { key: "ar", level: 4 }, desc: "Collecte minerais, portée 3750." },
    { id: "gear_gel1", name: "G-EL1 · Localisateur ennemis", price: 6000000, icon: "/PET/PET_GEARS/G-EL1.png", petLevel: 0, petGear: { key: "el", level: 1 }, desc: "Localise un NPC, portée 1000." },
    { id: "gear_gel2", name: "G-EL2 · Localisateur ennemis", price: 12500000, icon: "/PET/PET_GEARS/G-EL1.png", petLevel: 4, petGear: { key: "el", level: 2 }, desc: "Localise un NPC, portée 1500." },
    { id: "gear_gel3", name: "G-EL3 · Localisateur ennemis", price: 37500000, icon: "/PET/PET_GEARS/G-EL1.png", petLevel: 8, petGear: { key: "el", level: 3 }, desc: "Localise un NPC, portée 2500." },
    { id: "gear_gel4", name: "G-EL4 · Localisateur ennemis", price: 75000000, icon: "/PET/PET_GEARS/G-EL1.png", petLevel: 20, petGear: { key: "el", level: 4 }, desc: "Localise un NPC, portée 3125." },
    { id: "gear_gtra1", name: "G-TRA1 · Cargo Trader", price: 6000000, icon: "/PET/PET_GEARS/G-TRA1.png", petLevel: 0, petGear: { key: "tra", level: 1 }, desc: "Vend minerais hors base (+5 %, cooldown 300 s)." },
    { id: "gear_gtra2", name: "G-TRA2 · Cargo Trader", price: 12500000, icon: "/PET/PET_GEARS/G-TRA1.png", petLevel: 4, petGear: { key: "tra", level: 2 }, desc: "Vend minerais hors base (+15 %, cooldown 120 s)." },
    { id: "gear_gtra3", name: "G-TRA3 · Cargo Trader", price: 37500000, icon: "/PET/PET_GEARS/G-TRA1.png", petLevel: 8, petGear: { key: "tra", level: 3 }, desc: "Vend minerais hors base (+30 %, cooldown 30 s)." },
    { id: "gear_gtra4", name: "G-TRA4 · Cargo Trader", price: 75000000, icon: "/PET/PET_GEARS/G-TRA1.png", petLevel: 20, petGear: { key: "tra", level: 4 }, desc: "Vend minerais hors base (+37,5 %, cooldown 15 s)." },
    { id: "gear_grep1", name: "G-REP1 · Réparateur", price: 5000000, icon: "/PET/PET_GEARS/G-REP1.png", petLevel: 0, petGear: { key: "rep", level: 1 }, desc: "Régénère 3 % de la coque /s." },
    { id: "gear_grep2", name: "G-REP2 · Réparateur", price: 6000000, icon: "/PET/PET_GEARS/G-REP1.png", petLevel: 4, petGear: { key: "rep", level: 2 }, desc: "Régénère 4 % de la coque /s." },
    { id: "gear_grep3", name: "G-REP3 · Réparateur", price: 12500000, icon: "/PET/PET_GEARS/G-REP1.png", petLevel: 8, petGear: { key: "rep", level: 3 }, desc: "Régénère 5 % de la coque /s." },
    { id: "gear_grep4", name: "G-REP4 · Réparateur", price: 25000000, icon: "/PET/PET_GEARS/G-REP1.png", petLevel: 20, petGear: { key: "rep", level: 4 }, desc: "Régénère 6,25 % de la coque /s." },
    { id: "gear_gkk1", name: "G-KK1 · Kamikaze", price: 7500000, icon: "/PET/PET_GEARS/G-KK1.png", petLevel: 0, petGear: { key: "kk", level: 1 }, desc: "Explosion 25000, portée 250, cooldown 45 s." },
    { id: "gear_gkk2", name: "G-KK2 · Kamikaze", price: 17500000, icon: "/PET/PET_GEARS/G-KK1.png", petLevel: 4, petGear: { key: "kk", level: 2 }, desc: "Explosion 50000, portée 350, cooldown 30 s." },
    { id: "gear_gkk3", name: "G-KK3 · Kamikaze", price: 50000000, icon: "/PET/PET_GEARS/G-KK1.png", petLevel: 8, petGear: { key: "kk", level: 3 }, desc: "Explosion 75000, portée 450, cooldown 15 s." },
    { id: "gear_gkk4", name: "G-KK4 · Kamikaze", price: 100000000, icon: "/PET/PET_GEARS/G-KK1.png", petLevel: 20, petGear: { key: "kk", level: 4 }, desc: "Explosion 93750, portée 550, cooldown 10 s." },
    // Niveau 5 (event Halloween, assemblage uniquement : shopHidden).
    { id: "gear_gal5", name: "G-AL5 · Auto-Loot", price: 0, shopHidden: true, icon: "/PET/PET_GEARS/G-AL1.png", petLevel: 20, petGear: { key: "al", level: 5 }, desc: "Collecte cargo + bonus boxes, portée 3938." },
    { id: "gear_gar5", name: "G-AR5 · Collecteur", price: 0, shopHidden: true, icon: "/PET/PET_GEARS/G-AR1.png", petLevel: 20, petGear: { key: "ar", level: 5 }, desc: "Collecte minerais, portée 3938." },
    { id: "gear_gel5", name: "G-EL5 · Localisateur ennemis", price: 0, shopHidden: true, icon: "/PET/PET_GEARS/G-EL1.png", petLevel: 20, petGear: { key: "el", level: 5 }, desc: "Localise un NPC, portée 3281." },
    { id: "gear_gtra5", name: "G-TRA5 · Cargo Trader", price: 0, shopHidden: true, icon: "/PET/PET_GEARS/G-TRA1.png", petLevel: 20, petGear: { key: "tra", level: 5 }, desc: "Vend minerais hors base (+39,38 %, cooldown 14 s)." },
    { id: "gear_grep5", name: "G-REP5 · Réparateur", price: 0, shopHidden: true, icon: "/PET/PET_GEARS/G-REP1.png", petLevel: 20, petGear: { key: "rep", level: 5 }, desc: "Régénère 6,56 % de la coque /s." },
    { id: "gear_gkk5", name: "G-KK5 · Kamikaze", price: 0, shopHidden: true, icon: "/PET/PET_GEARS/G-KK1.png", petLevel: 20, petGear: { key: "kk", level: 5 }, desc: "Explosion 98438, portée 578, cooldown 9,5 s." },
    { id: "gear_gfs1", name: "G-FS1 · Flamme sacrificielle", price: 9000000, icon: "/PET/PET_GEARS/G-FS1.png", petLevel: 0, petGear: { key: "fs", level: 1 }, desc: "Bouclier P.E.T vers le vaisseau, cooldown 90 s." },
    { id: "gear_ghpl1", name: "G-HPL1 · Lien HP", price: 10000000, icon: "/PET/PET_GEARS/G-HPL1.png", petLevel: 8, petGear: { key: "hpl", level: 1 }, desc: "Dégâts coque vers le P.E.T, 20 s, cooldown 240 s." },
    { id: "gear_gbc1", name: "G-BC1 · Balise de combat", price: 35000000, icon: "/PET/PET_GEARS/G-BC1.png", petLevel: 8, petGear: { key: "bc", level: 1 }, desc: "Halo 400 : +5 % dégâts 120 s, cooldown 240 s." },
    { id: "gear_gbh1", name: "G-BH1 · Balise de vie", price: 35000000, icon: "/PET/PET_GEARS/G-BH1.png", petLevel: 8, petGear: { key: "bh", level: 1 }, desc: "Halo 400 : +5 % PV max 120 s, cooldown 240 s." },
  ],

  // Protocoles P.E.T officiels (IA). Chaleur (AI-AH) supprimée du jeu :
  // aucun effet, ni en boutique ni équipée.
  petProtocols: [
    { id: "proto_aicr1", name: "AI-CR1 · Cargo", price: 3000000, icon: "/PET/PET_PROTOCOLS/AI-CR1.png", petLevel: 0, petProtocol: { key: "cargo", level: 1, pct: 3 }, desc: "Soute cargo du VAISSEAU +3 %." },
    { id: "proto_aicr2", name: "AI-CR2 · Cargo", price: 7500000, icon: "/PET/PET_PROTOCOLS/AI-CR1.png", petLevel: 4, petProtocol: { key: "cargo", level: 2, pct: 6 }, desc: "Soute cargo du VAISSEAU +6 %." },
    { id: "proto_aicr3", name: "AI-CR3 · Cargo", price: 25000000, icon: "/PET/PET_PROTOCOLS/AI-CR1.png", petLevel: 8, petProtocol: { key: "cargo", level: 3, pct: 12 }, desc: "Soute cargo du VAISSEAU +12 %." },
    { id: "proto_aicr4", name: "AI-CR4 · Cargo", price: 50000000, icon: "/PET/PET_PROTOCOLS/AI-CR1.png", petLevel: 20, petProtocol: { key: "cargo", level: 4, pct: 15 }, desc: "Soute cargo du VAISSEAU +15 %." },
    { id: "proto_air1", name: "AI-R1 · Radar", price: 3000000, icon: "/PET/PET_PROTOCOLS/AI-R1.png", petLevel: 0, petProtocol: { key: "radar", level: 1, pct: 3 }, desc: "Radar du P.E.T +3 %." },
    { id: "proto_air2", name: "AI-R2 · Radar", price: 7500000, icon: "/PET/PET_PROTOCOLS/AI-R1.png", petLevel: 4, petProtocol: { key: "radar", level: 2, pct: 6 }, desc: "Radar du P.E.T +6 %." },
    { id: "proto_air3", name: "AI-R3 · Radar", price: 25000000, icon: "/PET/PET_PROTOCOLS/AI-R1.png", petLevel: 8, petProtocol: { key: "radar", level: 3, pct: 12 }, desc: "Radar du P.E.T +12 %." },
    { id: "proto_air4", name: "AI-R4 · Radar", price: 50000000, icon: "/PET/PET_PROTOCOLS/AI-R1.png", petLevel: 20, petProtocol: { key: "radar", level: 4, pct: 15 }, desc: "Radar du P.E.T +15 %." },
    { id: "proto_ais1", name: "AI-S1 · Récolte", price: 5000000, icon: "/PET/PET_PROTOCOLS/AI-S1.png", petLevel: 0, petProtocol: { key: "salvage", level: 1, pct: 1 }, desc: "Récolte du P.E.T +1 %." },
    { id: "proto_ais2", name: "AI-S2 · Récolte", price: 12500000, icon: "/PET/PET_PROTOCOLS/AI-S1.png", petLevel: 4, petProtocol: { key: "salvage", level: 2, pct: 2 }, desc: "Récolte du P.E.T +2 %." },
    { id: "proto_ais3", name: "AI-S3 · Récolte", price: 45000000, icon: "/PET/PET_PROTOCOLS/AI-S1.png", petLevel: 8, petProtocol: { key: "salvage", level: 3, pct: 3 }, desc: "Récolte du P.E.T +3 %." },
    { id: "proto_ais4", name: "AI-S4 · Récolte", price: 90000000, icon: "/PET/PET_PROTOCOLS/AI-S1.png", petLevel: 20, petProtocol: { key: "salvage", level: 4, pct: 3.75 }, desc: "Récolte du P.E.T +3,75 %." },
    { id: "proto_aism1", name: "AI-SM1 · Bouclier", price: 5000000, icon: "/PET/PET_PROTOCOLS/AI-SM1.png", petLevel: 0, petProtocol: { key: "shield", level: 1, pct: 1 }, desc: "Bouclier du P.E.T +1 %." },
    { id: "proto_aism2", name: "AI-SM2 · Bouclier", price: 12500000, icon: "/PET/PET_PROTOCOLS/AI-SM1.png", petLevel: 4, petProtocol: { key: "shield", level: 2, pct: 2 }, desc: "Bouclier du P.E.T +2 %." },
    { id: "proto_aism3", name: "AI-SM3 · Bouclier", price: 45000000, icon: "/PET/PET_PROTOCOLS/AI-SM1.png", petLevel: 8, petProtocol: { key: "shield", level: 3, pct: 4 }, desc: "Bouclier du P.E.T +4 %." },
    { id: "proto_aism4", name: "AI-SM4 · Bouclier", price: 90000000, icon: "/PET/PET_PROTOCOLS/AI-SM1.png", petLevel: 20, petProtocol: { key: "shield", level: 4, pct: 5 }, desc: "Bouclier du P.E.T +5 %." },
    { id: "proto_ailm1", name: "AI-LM1 · Laser", price: 5000000, icon: "/PET/PET_PROTOCOLS/AI-LM1.png", petLevel: 0, petProtocol: { key: "damage", level: 1, pct: 1 }, desc: "Dégâts laser du P.E.T +1 % (appliqué)." },
    { id: "proto_ailm2", name: "AI-LM2 · Laser", price: 12500000, icon: "/PET/PET_PROTOCOLS/AI-LM1.png", petLevel: 4, petProtocol: { key: "damage", level: 2, pct: 2 }, desc: "Dégâts laser du P.E.T +2 % (appliqué)." },
    { id: "proto_ailm3", name: "AI-LM3 · Laser", price: 45000000, icon: "/PET/PET_PROTOCOLS/AI-LM1.png", petLevel: 8, petProtocol: { key: "damage", level: 3, pct: 4 }, desc: "Dégâts laser du P.E.T +4 % (appliqué)." },
    { id: "proto_ailm4", name: "AI-LM4 · Laser", price: 90000000, icon: "/PET/PET_PROTOCOLS/AI-LM1.png", petLevel: 20, petProtocol: { key: "damage", level: 4, pct: 5 }, desc: "Dégâts laser du P.E.T +5 % (appliqué)." },
    { id: "proto_aiaim1", name: "AI-AIM1 · Ciblage", price: 3000000, icon: "/PET/PET_PROTOCOLS/AI-AIM1.png", petLevel: 0, petProtocol: { key: "aim", level: 1, pct: 1 }, desc: "Précision laser du P.E.T +1 %." },
    { id: "proto_aiaim2", name: "AI-AIM2 · Ciblage", price: 7500000, icon: "/PET/PET_PROTOCOLS/AI-AIM1.png", petLevel: 4, petProtocol: { key: "aim", level: 2, pct: 2 }, desc: "Précision laser du P.E.T +2 %." },
    { id: "proto_aiaim3", name: "AI-AIM3 · Ciblage", price: 25000000, icon: "/PET/PET_PROTOCOLS/AI-AIM1.png", petLevel: 8, petProtocol: { key: "aim", level: 3, pct: 4 }, desc: "Précision laser du P.E.T +4 %." },
    { id: "proto_aiaim4", name: "AI-AIM4 · Ciblage", price: 50000000, icon: "/PET/PET_PROTOCOLS/AI-AIM1.png", petLevel: 20, petProtocol: { key: "aim", level: 4, pct: 5 }, desc: "Précision laser du P.E.T +5 %." },
    { id: "proto_aie1", name: "AI-E1 · Évitement", price: 5000000, icon: "/PET/PET_PROTOCOLS/AI-E1.png", petLevel: 0, petProtocol: { key: "evasion", level: 1, pct: 1 }, desc: "Évitement du P.E.T +1 %." },
    { id: "proto_aie2", name: "AI-E2 · Évitement", price: 12500000, icon: "/PET/PET_PROTOCOLS/AI-E1.png", petLevel: 4, petProtocol: { key: "evasion", level: 2, pct: 2 }, desc: "Évitement du P.E.T +2 %." },
    { id: "proto_aie3", name: "AI-E3 · Évitement", price: 45000000, icon: "/PET/PET_PROTOCOLS/AI-E1.png", petLevel: 8, petProtocol: { key: "evasion", level: 3, pct: 3 }, desc: "Évitement du P.E.T +3 %." },
    { id: "proto_aie4", name: "AI-E4 · Évitement", price: 90000000, icon: "/PET/PET_PROTOCOLS/AI-E1.png", petLevel: 20, petProtocol: { key: "evasion", level: 4, pct: 3.75 }, desc: "Évitement du P.E.T +3,75 %." },
    { id: "proto_aihp1", name: "AI-HP1 · Coque", price: 5000000, icon: "/PET/PET_PROTOCOLS/AI-HP1.png", petLevel: 0, petProtocol: { key: "hp", level: 1, pct: 1 }, desc: "HP du P.E.T +1 %." },
    { id: "proto_aihp2", name: "AI-HP2 · Coque", price: 12500000, icon: "/PET/PET_PROTOCOLS/AI-HP1.png", petLevel: 4, petProtocol: { key: "hp", level: 2, pct: 2 }, desc: "HP du P.E.T +2 %." },
    { id: "proto_aihp3", name: "AI-HP3 · Coque", price: 45000000, icon: "/PET/PET_PROTOCOLS/AI-HP1.png", petLevel: 8, petProtocol: { key: "hp", level: 3, pct: 4 }, desc: "HP du P.E.T +4 %." },
    { id: "proto_aihp4", name: "AI-HP4 · Coque", price: 90000000, icon: "/PET/PET_PROTOCOLS/AI-HP1.png", petLevel: 20, petProtocol: { key: "hp", level: 4, pct: 5 }, desc: "HP du P.E.T +5 %." },
    { id: "proto_aial1", name: "AI-AL1 · Alien", price: 3000000, icon: "/PET/PET_PROTOCOLS/AI-AL1.png", petLevel: 0, petProtocol: { key: "alien", level: 1, pct: 1 }, desc: "Dégâts laser contre les NPC du P.E.T +1 % (appliqué)." },
    { id: "proto_aial2", name: "AI-AL2 · Alien", price: 7500000, icon: "/PET/PET_PROTOCOLS/AI-AL1.png", petLevel: 4, petProtocol: { key: "alien", level: 2, pct: 3 }, desc: "Dégâts laser contre les NPC du P.E.T +3 % (appliqué)." },
    { id: "proto_aial3", name: "AI-AL3 · Alien", price: 25000000, icon: "/PET/PET_PROTOCOLS/AI-AL1.png", petLevel: 8, petProtocol: { key: "alien", level: 3, pct: 6 }, desc: "Dégâts laser contre les NPC du P.E.T +6 % (appliqué)." },
    { id: "proto_aial4", name: "AI-AL4 · Alien", price: 50000000, icon: "/PET/PET_PROTOCOLS/AI-AL1.png", petLevel: 20, petProtocol: { key: "alien", level: 4, pct: 7.5 }, desc: "Dégâts laser contre les NPC du P.E.T +7,5 % (appliqué)." },
    { id: "proto_aieco1", name: "AI-ECO1 · Économie d'essence", price: 5000000, icon: "/PET/PET_PROTOCOLS/AI-ECO1.png", petLevel: 0, petProtocol: { key: "eco", level: 1, pct: 3 }, desc: "Économie d'essence du P.E.T −3 %." },
    { id: "proto_aieco2", name: "AI-ECO2 · Économie d'essence", price: 12500000, icon: "/PET/PET_PROTOCOLS/AI-ECO1.png", petLevel: 4, petProtocol: { key: "eco", level: 2, pct: 3.5 }, desc: "Économie d'essence du P.E.T −3,5 %." },
    { id: "proto_aieco3", name: "AI-ECO3 · Économie d'essence", price: 45000000, icon: "/PET/PET_PROTOCOLS/AI-ECO1.png", petLevel: 8, petProtocol: { key: "eco", level: 3, pct: 4 }, desc: "Économie d'essence du P.E.T −4 %." },
    { id: "proto_aieco4", name: "AI-ECO4 · Économie d'essence", price: 90000000, icon: "/PET/PET_PROTOCOLS/AI-ECO1.png", petLevel: 20, petProtocol: { key: "eco", level: 4, pct: 5 }, desc: "Économie d'essence du P.E.T −5 %." },
    // Niveau 5 (event Halloween, assemblage uniquement : shopHidden).
    { id: "proto_aicr5", name: "AI-CR5 · Cargo", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-CR1.png", petLevel: 20, petProtocol: { key: "cargo", level: 5, pct: 15.75 }, desc: "Soute cargo du VAISSEAU +15,75 %." },
    { id: "proto_air5", name: "AI-R5 · Radar", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-R1.png", petLevel: 20, petProtocol: { key: "radar", level: 5, pct: 15.75 }, desc: "Radar du P.E.T +15,75 %." },
    { id: "proto_ais5", name: "AI-S5 · Récolte", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-S1.png", petLevel: 20, petProtocol: { key: "salvage", level: 5, pct: 3.94 }, desc: "Récolte du P.E.T +3,94 %." },
    { id: "proto_aism5", name: "AI-SM5 · Bouclier", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-SM1.png", petLevel: 20, petProtocol: { key: "shield", level: 5, pct: 5.25 }, desc: "Bouclier du P.E.T +5,25 %." },
    { id: "proto_ailm5", name: "AI-LM5 · Laser", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-LM1.png", petLevel: 20, petProtocol: { key: "damage", level: 5, pct: 5.25 }, desc: "Dégâts laser du P.E.T +5,25 % (appliqué)." },
    { id: "proto_aiaim5", name: "AI-AIM5 · Ciblage", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-AIM1.png", petLevel: 20, petProtocol: { key: "aim", level: 5, pct: 5.25 }, desc: "Précision laser du P.E.T +5,25 %." },
    { id: "proto_aie5", name: "AI-E5 · Évitement", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-E1.png", petLevel: 20, petProtocol: { key: "evasion", level: 5, pct: 3.94 }, desc: "Évitement du P.E.T +3,94 %." },
    { id: "proto_aihp5", name: "AI-HP5 · Coque", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-HP1.png", petLevel: 20, petProtocol: { key: "hp", level: 5, pct: 5.25 }, desc: "HP du P.E.T +5,25 %." },
    { id: "proto_aial5", name: "AI-AL5 · Alien", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-AL1.png", petLevel: 20, petProtocol: { key: "alien", level: 5, pct: 7.88 }, desc: "Dégâts laser contre les NPC du P.E.T +7,88 % (appliqué)." },
    { id: "proto_aieco5", name: "AI-ECO5 · Économie d'essence", price: 0, shopHidden: true, icon: "/PET/PET_PROTOCOLS/AI-ECO1.png", petLevel: 20, petProtocol: { key: "eco", level: 5, pct: 5.25 }, desc: "Économie d'essence du P.E.T −5,25 %." },
  ],

  formations: DRONE_FORMATIONS.filter(formation => formation.price > 0).map(formation => ({
    id: `formation_${formation.id}`, name: formation.name, price: formation.price,
    formation: { id: formation.id, minDrones: formation.minDrones, icon: formation.icon },
    icon: formation.icon,
  })),

  // Boosters officiels (stock consommable, activation depuis la fenêtre Boosters).
  // EPHON retiré de la vente (quêtes et assemblage uniquement).
  // DLB + NPC-B01/B02 retirés de la vente (drops NPC uniquement).
  boosters: BOOSTERS.filter((b) => b?.id !== "ephon").map((b) => ({
    id: `booster_${b.id}`,
    name: `${b.name} (${b.code})`,
    price: b.price,
    icon: b.icon,
    desc: b.desc,
    booster: { id: b.id },
    ...(["dmgdlb", "dmgdlb2", "shddlb", "hpdlb", "epdlb", "hondlb", "npc", "npcb2"].includes(b?.id) ? { shopHidden: true } : {}),
  })),

  // ✅ auto depuis SHIP_PACKS (price propre à chaque vaisseau, fallback heuristique)
  // « Vaisseaux » = uniquement les vaisseaux de base ; toutes les variantes
  // (designs) sont dans la catégorie « designs ».
  ships: SHIP_PACKS
    .filter(p => p?.id && !isStarterPackId(p.id) && !isRemovedShipPack(p.id) && !getShipDesignBaseId(p.id))
    .map(p => ({
      id: `ship_${p.id}`,
      name: p.name || p.id,
      price: Number(p.price) > 0 ? Number(p.price) : defaultShipPrice(p),
      ship: { id: p.id },
      // Police (admin) : caché de la boutique, comme Prometheus / A-BL.
      // Nemesis : assemblage uniquement.
      ...(["police", "nemesis"].includes(String(p.id).toLowerCase()) ? { shopHidden: true } : {}),
    })),

  designs: SHIP_PACKS
    .filter(p => p?.id && !isStarterPackId(p.id) && !isRemovedShipPack(p.id) && getShipDesignBaseId(p.id))
    .map(p => ({
      id: `design_${p.id}`,
      name: p.name || p.id,
      price: balancedDesignPrice(p),
      design: { id: p.id, base: getShipDesignBaseId(p.id) },
      // Designs Neon : assemblage uniquement (SRC/DATA/CRAFTING.js).
      // Orcus 1 Ans : passe de combat / assemblage uniquement.
      ...(/_neon$|^orcus_anniv/.test(String(p.id)) ? { shopHidden: true } : {}),
    })),
};

// Le catalogue est construit une seule fois. Garder les objets d'origine et
// le premier ID rencontre conserve les memes prix, modules et priorites.
const catalogItemsById = new Map();
for (const category of Object.values(CATALOG)) {
  if (!Array.isArray(category)) continue;
  for (const item of category) {
    if (item?.id == null || catalogItemsById.has(item.id)) continue;
    catalogItemsById.set(item.id, item);
  }
}

export function findCatalogItem(itemId) {
  if (itemId == null) return null;
  const direct = catalogItemsById.get(itemId);
  if (direct) return direct;
  // Exemplaire amélioré ("laser_lf4@5") : même objet que le niveau 1.
  // Seuls lasers / boucliers / vitesse portent un niveau.
  const parsed = parseUpgradeId(itemId);
  if (!parsed.suffixed) return null;
  const base = catalogItemsById.get(parsed.base);
  return isUpgradableItem(base) ? base : null;
}

