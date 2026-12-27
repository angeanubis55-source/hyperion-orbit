"use strict";
import { findCatalogItem } from "../SRC/CORE/CATALOG.js";
import { getActiveDroneFormation } from "../DRONE/DRONE_TYPES.js";
import { getDroneDesignBonuses, getDroneFitForHangar } from "../DRONE/DRONE_DESIGNS.js";
import { getHullModuleMult, getShipDesignBaseId, getShipPackById } from "./SHIP_PACKS.js";
import { getShipEffectStats } from "./SHIP_BONUSES.js";
import { FACTIONS, normalizeFactionId } from "../SRC/CORE/FACTIONS.js";
import { scaledGgBonus, upgradeMult } from "../SRC/DATA/UPGRADES.js";

/**
 * calcule les bonus à partir d'un hangar + user.inventory.shipModules
 * On gère:
 * - lasers => +damage
 * - speed/shield gens => +speed/+shield
 * - extras => juste liste
 * - ✅ SHIP MODULES (roulette) => bonus % sur stats
 */
export function computeHangarStats(hangar, user, ctx = {}) {
  const activeConfig = Number(hangar?.activeConfig) === 2 ? "2" : "1";

const fit =
  hangar?.fits?.[activeConfig] ||
  hangar?.fit ||
  { lasers: [], gens: [], extras: [], shipMods: [] };

  // Orcus : seuls les % des modules roulette équipés sont
  // multipliés (x1.5, ex : +30% PV -> +45%). Les designs
  // cosmétiques héritent de leur base. Lasers, générateurs, drones,
  // formations et effets passifs non concernés.
  // Nemesis x1.75 (getHullModuleMult).
  const hullModuleMult = getHullModuleMult(hangar?.shipId);
  
  // ✅ ÉTAPE 1 : calculer les stats de BASE (avant modules %)
  let baseDamage = 0;
  let baseSpeed = 0;
  let baseShield = 0;
  let bonusAbsorb = 0;
  const laserMods = [];
  // Mods des drones pour les bonus par canon (overdrive/vs/instable).
  const droneLaserMods = [];

  // lasers -> damage de base (P.E.T uniquement ignorés sur le vaisseau)
  let mfCount = 0;
  let hpBonusPct = 0;
  for (const itemId of (fit.lasers || [])) {
    if (!itemId) continue;
    const it = findCatalogItem(itemId);
    if (it?.module?.type === "laser" && !it.petOnly) {
      // Amélioration : +2 % de dégâts par niveau de l'exemplaire.
      const lvMult = upgradeMult(itemId);
      baseDamage += Number(it.module.damage || 0) * lvMult;
      laserMods.push({
        damage: Number(it.module.damage || 0) * lvMult,
        mult: lvMult,
        vsMatch: it.module.vsMatch, vsMult: it.module.vsMult,
        // Overdrive et bonus de gate suivent aussi le niveau du canon.
        overdrive: Number(it.module.overdrive || 0) * lvMult, critPct: it.module.critPct,
        unstable: it.module.unstable, mf: it.module.mf,
        blMult: it.module.blMult, ggBonus: scaledGgBonus(it.module.ggBonus, lvMult),
      });
      if (it.module.mf) mfCount += 1;
      hpBonusPct += Number(it.module.hpPct || 0);
    }
  }

  // gens -> speed/shield de base (absorption = max monté)
  for (const itemId of (fit.gens || [])) {
    if (!itemId) continue;
    const it = findCatalogItem(itemId);
    if (it?.module?.type === "speed") {
      baseSpeed += Number(it.module.bonusSpeed || 0) * upgradeMult(itemId);
    }
    if (it?.module?.type === "shield" && !it.petOnly) {
      baseShield += Number(it.module.bonusShield || 0) * upgradeMult(itemId);
      bonusAbsorb = Math.max(bonusAbsorb, Number(it.module.absorbPct || 0));
    }
  }

  // Les équipements des drones participent aux statistiques du vaisseau.
  // Chaque niveau après le premier améliore de 5 % uniquement l'objet porté.
  // ✅ Exclusif par hangar : on lit le fit du drone pour CE hangar + CETTE config.
  const drones = user?.drones?.items || [];
  const hangarId = hangar?.id != null ? String(hangar.id) : null;
  const droneFitForHangar = drone => getDroneFitForHangar(drone, hangarId, activeConfig);
  const droneDesignEffects = getDroneDesignBonuses(user, hangarId, activeConfig).effects;
  for (const drone of drones) {
    const fitForHangar = droneFitForHangar(drone);
    const levelMultiplier = 1 + Math.max(0, Math.min(5, Number(drone?.level || 1) - 1)) * 0.05;
    for (const itemId of fitForHangar?.equipment || []) {
      const item = itemId ? findCatalogItem(itemId) : null;
      if (item?.petOnly) continue;
      if (item?.module?.type === "laser") {
        // Niveau du drone x niveau d'amélioration de l'exemplaire.
        const mult = levelMultiplier * upgradeMult(itemId);
        baseDamage += Number(item.module.damage || 0) * mult;
        // Bonus par canon des drones (overdrive / vsMatch / instable) :
        // 1 laser = +bonus, 2 lasers = +2x bonus, 35 lasers = 35x bonus.
        // On stocke le damage déjà scalé pour que le vs/overdrive suive le niveau/design.
        // HP Hyperplasmoid : +0,5 %/canon, vaisseau + drones (officiel cumulé).
        hpBonusPct += Number(item.module.hpPct || 0);
        droneLaserMods.push({
          damage: Number(item.module.damage || 0) * mult,
          baseDamage: Number(item.module.damage || 0),
          mult,
          vsMatch: item.module.vsMatch, vsMult: item.module.vsMult,
          overdrive: Number(item.module.overdrive || 0) * mult,
          unstable: item.module.unstable,
          blMult: item.module.blMult, ggBonus: scaledGgBonus(item.module.ggBonus, mult),
        });
      }
      if (item?.module?.type === "shield") baseShield += Number(item.module.bonusShield || 0) * levelMultiplier * upgradeMult(itemId);
    }
  }

  // REX (P.E.T) : AUCUNE stat ne remonte au vaisseau.
  // Tout ce qui est équipé sur le REX (lasers, générateurs, protocoles, gears)
  // reste sur le REX pour ses propres stats (voir petVolleyDamage côté moteur).
  // Vaisseau = canons/générateurs du vaisseau + drones uniquement.

  // extras
  const extras = [];
  for (const itemId of (fit.extras || [])) {
    if (!itemId) continue;
    const it = findCatalogItem(itemId);
    if (it?.module?.type === "extra") {
      extras.push(it.module.key || itemId);
    }
  }

  // ✅ ÉTAPE 2 : appliquer les modules roulette (bonus en %)
  let bonusDamagePct = 0;
  let bonusLaserDmgPct = 0;
  let bonusNpcDmgPct = 0;
  let bonusPvpDmgPct = 0;
  let bonusRocketDmgPct = 0;
  let bonusSpeedPct = 0;
  let bonusShieldPct = 0;
  let bonusHPPct = 0;
  // PV et bouclier : chaque bonus MULTIPLIE la valeur déjà multipliée
  // (base x (1+a) x (1+b) x ...), au lieu d'additionner les % entre eux.
  let hpMult = 1;
  let shieldMult = 1;
  const mulHp = (v) => { hpMult *= Math.max(0, 1 + (Number(v) || 0) / 100); };
  const mulShield = (v) => { shieldMult *= Math.max(0, 1 + (Number(v) || 0) / 100); };
  let bonusPenetrationPct = 0;
  let bonusLaserHitPct = 0;
  let bonusRocketHitPct = 0;
  let bonusEvasionPct = 0;
  let bonusExpPct = 0;
  let bonusHonorPct = 0;
  const formationEffects = getActiveDroneFormation(user).effects || {};

  const shipModules = Array.isArray(user?.inventory?.shipModules) 
    ? user.inventory.shipModules 
    : [];

  const equippedModIds = (fit.shipMods || []).filter(Boolean);

  for (const modId of equippedModIds) {
    if (!modId) continue;
    const mod = shipModules.find(m => m?.id === modId);
    if (!mod) continue;

    // CUMULER les % de chaque stat (x1.5 sur Orcus).
    for (const bonus of (mod.bonuses || [])) {
      const stat = bonus.stat;
      const pct = Number(bonus.pct || 0) * hullModuleMult;

      if (stat === "hp") { bonusHPPct += pct; mulHp(pct); }
      if (stat === "shield") { bonusShieldPct += pct; mulShield(pct); }
      if (stat === "damage") bonusDamagePct += pct;
      if (stat === "dmg_laser") bonusLaserDmgPct += pct;
      if (stat === "dmg_npc") bonusNpcDmgPct += pct;
      if (stat === "dmg_pvp") bonusPvpDmgPct += pct;
      if (stat === "dmg_rocket") bonusRocketDmgPct += pct;
      if (stat === "speed") bonusSpeedPct += pct;
      if (stat === "penetration") bonusPenetrationPct += pct;
      if (stat === "laser_hit") bonusLaserHitPct += pct;
      if (stat === "rocket_hit") bonusRocketHitPct += pct;
      if (stat === "evasion") bonusEvasionPct += pct;
      if (stat === "exp") bonusExpPct += pct;
      if (stat === "honor") bonusHonorPct += pct;
    }
  }

  bonusDamagePct += Number(formationEffects.laserDamagePct || 0);
  bonusShieldPct += Number(formationEffects.shieldPct || 0);
  mulShield(formationEffects.shieldPct);
  bonusHPPct += Number(formationEffects.hpPct || 0);
  mulHp(formationEffects.hpPct);
  bonusSpeedPct += Number(formationEffects.speedPct || 0);
  // LF-4 Hyperplasmoid : +0,5 % de coque max par canon monté.
  bonusHPPct += hpBonusPct;
  mulHp(hpBonusPct);
  // LF-5 Mortifier : +1 % de dégâts globaux par canon monté, plafond 22 %.
  bonusDamagePct += Math.min(22, mfCount * 1);
  bonusPenetrationPct += Number(formationEffects.penetrationPct || 0);
  bonusHonorPct += Number(formationEffects.honorPct || 0);
  bonusExpPct += Number(formationEffects.npcXpPct || 0);

  // ✅ ÉTAPE 2bis : effet passif du vaisseau / design actif (boutique).
  // h.shipId porte déjà le design actif (setHangarDesign l'y écrit).
  const shipEffect = getShipEffectStats(hangar?.shipId);
  bonusDamagePct += Number(shipEffect.damagePct || 0);
  bonusShieldPct += Number(shipEffect.shieldPct || 0);
  mulShield(shipEffect.shieldPct);
  bonusHPPct += Number(shipEffect.hpPct || 0);
  mulHp(shipEffect.hpPct);
  bonusSpeedPct += Number(shipEffect.speedPct || 0);
  bonusLaserHitPct += Number(shipEffect.laserHitPct || 0);
  bonusRocketHitPct += Number(shipEffect.rocketHitPct || 0);
  bonusExpPct += Number(shipEffect.expPct || 0);
  bonusHonorPct += Number(shipEffect.honorPct || 0);
  bonusPenetrationPct += Number(shipEffect.penPct || 0);

  // ✅ Leonov : sur les cartes x-1 à x-4 de SA firme (secteur MMO=1,
  // EIC=2, VRU=3) : +100 % dégâts / bouclier / PV + XP x2 + vitesse x2
  // (roquettes x2 et XP x2 drones/P.E.T. gérés dans ORBIT_ENGINE).
  // Bonus recalculé à chaque chargement de map / changement de config
  // (le moteur passe ctx.mapId).
  let leonovHome = false;
  if (String(hangar?.shipId || "").toLowerCase() === "leonov") {
    const sector = FACTIONS[normalizeFactionId(user?.faction)]?.sector;
    const mapId = String(ctx?.mapId || "").trim().toLowerCase();
    if (sector && new RegExp(`^${sector}-[1234]$`).test(mapId)) {
      leonovHome = true;
      bonusDamagePct += 150;
      bonusShieldPct += 150;
      mulShield(150);
      bonusHPPct += 150;
      mulHp(150);
      bonusExpPct += 100;
    }
  }

  bonusDamagePct += droneDesignEffects.damagePct;
  bonusShieldPct += droneDesignEffects.shieldPct;
  mulShield(droneDesignEffects.shieldPct);
  bonusHPPct += droneDesignEffects.hpPct;
  mulHp(droneDesignEffects.hpPct);
  bonusLaserHitPct += droneDesignEffects.laserHitPct;
  bonusRocketHitPct += droneDesignEffects.rocketHitPct;
  bonusEvasionPct += droneDesignEffects.evasionPct;
  bonusHonorPct += droneDesignEffects.honorPct;
  bonusExpPct += droneDesignEffects.expPct;
  bonusSpeedPct += droneDesignEffects.speedPct;

  // ✅ ÉTAPE 3 : calculer les valeurs finales
  // Dég. Laser module : bonus laser global, cumulé avec Dégâts.
  const totalLaserDamage = baseDamage * (1 + (bonusDamagePct + bonusLaserDmgPct) / 100);
  // ✅ Sans le bonus dégâts Leonov (+150 %) : utilisé quand la cible est
  // un Emperor Sibelon (le buff Leonov ne s'y applique pas).
  const totalLaserDamageNoLeonov = leonovHome
    ? baseDamage * (1 + (bonusDamagePct - 150 + bonusLaserDmgPct) / 100)
    : totalLaserDamage;
  // The engine adds the hull speed: include its percentage bonus here too.
  const hullSpeed = Number(getShipPackById(hangar?.shipId)?.speed || 0);
  const bonusSpeed = baseSpeed * (1 + bonusSpeedPct / 100) + hullSpeed * bonusSpeedPct / 100
    + Number(shipEffect.speedFlat || 0);
  // Police : bouclier x500 les valeurs de chaque générateur équipé.
  const isPoliceHull = String(hangar?.shipId || "").toLowerCase() === "police";
  const bonusShield = isPoliceHull
    ? baseShield * 500 * shieldMult
    : baseShield * shieldMult;
  // % PV effectif (multiplicatif) : les moteurs appliquent (1 + bonusHPPct / 100).
  // Arrondi au milliardième : (1,2 - 1) x 100 donnait 19,999... et le
  // plancher des PV max perdait 1 point (ex. 480 000 -> 479 999).
  const cleanPct = (mult) => Math.round((mult - 1) * 100 * 1e9) / 1e9;
  bonusHPPct = cleanPct(hpMult);
  bonusShieldPct = cleanPct(shieldMult);

  return { 
    totalLaserDamage, 
    totalLaserDamageNoLeonov,
    leonovDamagePct: leonovHome ? 150 : 0,
    bonusSpeed, 
    bonusShield, 
    bonusAbsorb,          // max des générateurs montés (0 = défaut 80 % moteur)
    bonusFlatHP: Number(shipEffect.flatHp || 0), // PV fixes (ex : Yamato Ronin +40000)
    speedMult: leonovHome ? 1.2 : 1, // Leonov home : vitesse x1.2
    leonovHome,                     // Leonov home : roquettes x2, XP x2 drones/P.E.T. (moteur)
    laserMods,            // détail canons du vaisseau (bonus vsMatch appliqués au tir)
    droneLaserMods,       // détail canons des drones (overdrive/vs/instable x nombre équipé)
    bonusHPPct,           // % à appliquer sur le HP du ship
    bonusLaserDmgPct,     // % dégâts laser (modules, cumulé dans totalLaserDamage)
    bonusNpcDmgPct,       // % dégâts vs NPC (appliqué au tir)
    bonusPvpDmgPct,       // % dégâts vs joueurs (appliqué au tir)
    bonusRocketDmgPct,    // % dégâts roquettes (appliqué au tir)
    bonusPenetrationPct,  // % absolu de pénétration
    bonusLaserHitPct,     // % de réduction du taux de MISS du joueur
    bonusRocketHitPct,    // % de réduction du taux de MISS des roquettes
    bonusEvasionPct,      // % de chance d'esquiver totalement un coup reçu
    bonusAbilityCooldownPct: droneDesignEffects.cooldownPct,
    droneDesignEffects,
    bonusExpPct,          // % d'XP gagné en plus
    bonusHonorPct,        // % d'honneur gagné en plus
    extras,
    formationEffects,
  };
}
