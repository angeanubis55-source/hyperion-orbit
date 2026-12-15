// Profil calculé depuis le compte sauvegardé, jamais depuis un paquet pos.
// L'intégrité des achats/inventaires relève de la migration économique.
import { computeHangarStats } from "../SHIP/SHIP_HANGARS.js";
import { droneDesignCooldown } from "../DRONE/DRONE_DESIGNS.js";
import { getShipDesignBaseId, getShipPackById } from "../SHIP/SHIP_PACKS.js";
import { getShipEffectStats } from "../SHIP/SHIP_BONUSES.js";
import { activeBoosterMults, GROUP_BOOSTER_BONUS } from "../SRC/DATA/BOOSTERS.js";
import { pilotSkillMults } from "../SRC/DATA/PILOT_SKILLS.js";
import { UPGRADE_ORE_BONUS } from "../SRC/DATA/RESOURCES.js";
import { findCatalogItem } from "../SRC/CORE/CATALOG.js";
import { upgradeMult } from "../SRC/DATA/UPGRADES.js";
import { getPetVitalLimits } from "../PET/PET_VITALS.js";
import { getPetEquippedGearLevels } from "../PET/PET_GEARS.js";
import { ROCKET_TYPES } from "../COMBAT/ROCKET_TYPES.js";
import { abilityShipKeyFor, getAbilitiesForShip, HYPERION_QA_DAMAGE, HYPERION_QA_BURST_SEC, HYPERION_QA_SALVOS } from "../SHIP/SHIP_ABILITIES.js";
import { acBucket } from "./ANTICHEAT.js";
import { isAbilityDamage, validateAbilityDamage } from "../SRC/CORE/ABILITY_COMBAT_RULES.js";
import { getShipExtraDef, getParticleCannonDef, particleCannonDamage, RAYGUN_ABILITY, RAYGUN_DAMAGE, RAYGUN_VARIANCE, RAYGUN_SERVER_CAP, RAYGUN_SERVER_PER_SEC, AURUM_BURN_ABILITY, AURUM_BURN_CHUNK_DMG, AURUM_BURN_SERVER_CAP, AURUM_BURN_SERVER_PER_SEC, THERMAL_BURST_ABILITY, THERMAL_BURST_DMG, THERMAL_BURST_SERVER_CAP, THERMAL_BURST_SERVER_PER_SEC, ELECTRO_ARC_ABILITY, ELECTRO_ARC_DMG, ELECTRO_ARC_RADIUS, ELECTRO_ARC_SERVER_CAP, ELECTRO_ARC_SERVER_PER_SEC } from "../SRC/DATA/SHIP_EXTRAS.js";

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
const pct = (v) => 1 + Math.max(0, Number(v) || 0) / 100;

// Formation de drones : le client change la sienne tout de suite, le compte
// serveur ne l'apprend qu'a la sauvegarde suivante (parfois plus d'une
// minute). Le paquet pos porte la formation active (dform) : on l'adopte si
// le compte la possede, au plus une fois toutes les 2 s (meme delai que le
// jeu). Elle s'applique a tout le profil (bonus et malus) : rien a gagner a
// mentir, c'est une formation que le joueur pouvait equiper.
const FORMATION_DECLARE_COOLDOWN_MS = 2000;
export function syncDeclaredFormation(state, message, now) {
  if (typeof message?.dform !== "string") return;
  const declared = String(message.dform).slice(0, 32);
  if (declared === state._declaredFormation) return;
  const owned = state._account?.drones?.formations;
  if (declared !== "standard" && !(Array.isArray(owned) && owned.includes(declared))) return;
  if (now - Number(state._declaredFormationAt || 0) < FORMATION_DECLARE_COOLDOWN_MS) return;
  state._declaredFormation = declared;
  state._declaredFormationAt = now;
}

export function accountWithFormation(account, formationId) {
  if (!formationId || account?.drones?.activeFormation === formationId) return account;
  return { ...account, drones: { ...(account.drones || {}), activeFormation: formationId } };
}

export function combatProfile(user, mapId, configNo = null, groupBoosters = {}) {
  const saved = user?.hangars?.find(h => h?.active) || user?.hangars?.[0];
  if (!saved) return null;
  const hangar = { ...saved, activeConfig: configNo === 2 ? 2 : configNo === 1 ? 1 : saved.activeConfig };
  const ship = getShipPackById(hangar.shipId);
  if (!ship) return null;
  const baseId = String(getShipDesignBaseId(ship.id) || ship.id).toLowerCase();
  const stats = computeHangarStats(hangar, user, { mapId });
  const boost = activeBoosterMults(user.boosters);
  const boosterKeys = { hpPct: "hp", shieldPct: "shield", dmgPct: "dmg" };
  for (const [id, count] of Object.entries(groupBoosters)) {
    for (const [effect, value] of Object.entries(GROUP_BOOSTER_BONUS[id] || {})) {
      // PV / bouclier : multiplicatif (identique au client) ; dégâts : additif.
      if (effect === "hpPct" || effect === "shieldPct") boost[boosterKeys[effect]] *= 1 + value * clamp(count, 0, 9) / 100;
      else if (boosterKeys[effect]) boost[boosterKeys[effect]] += value * clamp(count, 0, 9) / 100;
      // CD-B02 du groupe : réduction de recharge en % (pas un multiplicateur).
      if (effect === "cdPct") boost.cd = (Number(boost.cd) || 0) + value * clamp(count, 0, 9);
    }
  }
  const pilot = pilotSkillMults(user.pilotSkills);
  const upgrade = (slot) => Number(user.upgrades?.[slot]?.stock) > 0
    ? 1 + Math.max(0, Number(UPGRADE_ORE_BONUS[user.upgrades[slot].ore]?.[slot]) || 0) : 1;
  const hpMax = Math.floor(((Number(ship.hp) || 1) + (baseId === "police" ? 0 : 100000)
    + (Number(stats.bonusFlatHP) || 0) + pilot.hpFlat) * Math.max(0, 1 + stats.bonusHPPct / 100) * boost.hp);
  const shMax = Math.floor(stats.bonusShield * boost.shield * pct(pilot.shieldPct) * upgrade("shield"));
  const osl = stats.laserMods.filter(m => Number(m.critPct) > 0).length;
  // Enveloppe des impacts existants : munitions jusqu'à x8 et bonus
  // temporaires/conditionnels. Le protocole historique prédit les impacts
  // côté client ; ce plafond ne remplace pas une simulation des tirs.
  const conditional = [...stats.laserMods, ...stats.droneLaserMods].reduce((sum, m) =>
    sum + Math.max(0, Number(m.damage) || 0) * Math.max(0, (Number(m.vsMult) || 1) - 1)
      + Math.max(0, Number(m.overdrive) || 0)
      + Math.max(0, Number(m.ggBonus?.damage) || 0), 0);
  const laser = (stats.totalLaserDamage + conditional * pct(stats.droneDesignEffects?.damagePct)) * boost.dmg * pct(pilot.alienDmgPct) * upgrade("laser");
  const rocketIds = Object.keys(ROCKET_TYPES).filter(key => Number(user.rockets?.[key]) > 0);
  // OBR-100 : enveloppe x16 (bonus contre les NPC Ultra de la X-BL).
  const rocket = rocketIds.reduce((max, key) => Math.max(max, (Number(ROCKET_TYPES[key].damage) || 0) * Math.max(1, Number(ROCKET_TYPES[key].effect?.ultraMult) || 1),
    Number(ROCKET_TYPES[key].effect?.shieldDrain) || 0), 0) * boost.dmg * pct(pilot.rocketDmgPct) * upgrade("rocket") * pct(stats.droneDesignEffects?.damagePct);
  const cfg = String(Number(hangar.activeConfig) === 2 ? 2 : 1);
  const pet = user.pet;
  const petFit = pet?.fitsByHangar?.[hangar.id]?.[cfg] || pet?.fits?.[cfg] || pet?.fit || {};
  const petLimits = getPetVitalLimits(pet, user, hangar);
  const petDamage = (petFit.lasers || []).reduce((sum, id) => sum + (Number(findCatalogItem(id)?.module?.damage) || 0) * upgradeMult(id), 0);
  const fit = hangar.fits?.[cfg] || hangar.fit || {};
  const abilities = getAbilitiesForShip(abilityShipKeyFor(ship.id));
  return {
    shipId: ship.id, baseId, hangarId: String(hangar.id), config: Number(cfg),
    formationId: String(user?.drones?.activeFormation || "standard"),
    hpMax: clamp(hpMax, 1, 1e9), shMax: clamp(shMax, 0, 1e9),
    speed: clamp((ship.speed + stats.bonusSpeed) * upgrade("speed") * stats.speedMult, 50, 1500),
    range: 1400, // couvre le doublement de portée des aptitudes existantes
    absorb: clamp((stats.bonusAbsorb > 0 ? stats.bonusAbsorb / 100 : 0.8)
      + Number(stats.formationEffects?.shieldAbsorptionPct || 0) / 100, 0, 1),
    shieldTough: clamp(Number(pilot.shieldToughPct) / 100, 0, 0.9),
    evade: clamp((stats.bonusEvasionPct + pilot.evadePct + Number(stats.formationEffects?.evasionPct || 0)) / 100, 0, 0.9),
    penetration: clamp(stats.bonusPenetrationPct / 100, 0, 1),
    butterfly: Number(stats.formationEffects?.penetrationPct || stats.formationEffects?.shieldPenetrationPct || 0) >= 20,
    laserDamage: clamp(laser, 0, 1e8),
    // Designs de drones + booster CD-B01 / CD-B02.
    abilityCooldownMult: droneDesignCooldown(1, (Number(stats.bonusAbilityCooldownPct) || 0) + (Number(boost.cd) || 0)),
    laserHitBonusPct: stats.bonusLaserHitPct,
    rocketHitBonusPct: stats.bonusRocketHitPct,
    critChance: osl ? Math.min(0.50, 0.05 + (3 * osl) / 100) : 0.05,
    critMult: osl ? 2 : 1.5,
    maxDamage: clamp(Math.max(laser * (Number(user.ammo?.xbl) > 0 ? 12 : 8) * 4, rocket * 10, petDamage * 8 * 4,
      // SMB + impacts des aptitudes : enveloppe compatible avec les coques.
      50000, hpMax * 0.25), 1, 1e8),
    rocketIds,
    // Designs Neon : +N points de critique sur les roquettes (lance-roquettes compris).
    rocketCritBonus: clamp(Number(getShipEffectStats(ship.id)?.rocketCritPct) / 100, 0, 0.5),
    // Extras CPU équipés (clés d'effet).
    // + « particle » si un canon à particules est dans son emplacement dédié.
    extras: [...(Array.isArray(fit.extras) ? fit.extras : []).map((id) => getShipExtraDef(id)?.key).filter(Boolean),
      ...((Array.isArray(fit.particle) ? fit.particle : []).some((id) => getParticleCannonDef(id)) ? ["particle"] : [])],
    // Dégâts de base du canon à particules équipé.
    particleDamage: particleCannonDamage(fit.particle),
    // Rayon du canon équipé (« aurum » : brûlure autorisée).
    particleShot: (Array.isArray(fit.particle) ? fit.particle : []).map((id) => getParticleCannonDef(id)?.shot).find(Boolean) || "",
    cloakSkill: abilities.find(a => /cloak/.test(a.id)) || null,
    petOwned: !!pet?.owned,
    // Lien PV (G-HPL) équipé sur le P.E.T de cette config.
    petHplLevel: pet?.owned ? Math.max(0, Number(getPetEquippedGearLevels(petFit, findCatalogItem).hpl) || 0) : 0,
    // Le PET et les deux clones de Triple barrage peuvent recolter ensemble.
    petCollectors: pet?.owned ? (abilities.some(a => a.id === "ability_zephyr_tbr") ? 3 : 1) : 0,
    petHpMax: pet?.owned ? clamp(petLimits.hpMax, 1, 5e7) : 0,
    petShMax: pet?.owned ? clamp(petLimits.shMax, 0, 5e7) : 0,
  };
}

// Ne copie jamais les coefficients, critiques ou effets arbitraires du
// client. Les effets de roquette viennent de la définition serveur.
export function validateCombatHit(profile, message, state = null, now = Date.now(), target = null) {
  if (!profile || !message) return null;
  const dmg = Number(message.dmg);
  if (message.ability === "ability_hyperion_qa") {
    const window = state?._qaWindow;
    const target = String(message.target || message.uid || "");
    if (!window?.fired || now >= window.until || window.target !== target || state.safe === true
      || !Number.isFinite(dmg) || !(dmg > 0) || dmg > Math.min(Math.ceil(HYPERION_QA_DAMAGE / HYPERION_QA_SALVOS), window.remaining)) return null;
    // Budget progressif : la rafale ne peut pas infliger ses 125k d'un seul coup.
    // 250 ms de marge couvrent les impacts regroupés par la cadence réseau.
    const intervalMs = HYPERION_QA_BURST_SEC * 1000 / HYPERION_QA_SALVOS;
    const salvos = Math.min(HYPERION_QA_SALVOS, Math.max(0, 1 + Math.floor((now - window.firedAt + 250) / intervalMs)));
    const available = Math.floor(HYPERION_QA_DAMAGE * salvos / HYPERION_QA_SALVOS);
    if (HYPERION_QA_DAMAGE - window.remaining + dmg > available) return null;
    window.remaining = Math.max(0, window.remaining - dmg);
    return { uid: message.uid, target: message.target, dmg, kind: "direct", pen: profile.penetration,
      critChance: 1, critMult: 1, variance: 0, ability: "ability_hyperion_qa" };
  }
  // Canon à particules (extra) : CPU équipé, 50 000 max, cadence bornée,
  // à portée, sans critique.
  if (message.ability === RAYGUN_ABILITY) {
    if (!Array.isArray(profile.extras) || !profile.extras.includes("particle")) return null;
    if (!Number.isFinite(dmg) || !(dmg > 0) || dmg > Math.ceil((Number(profile.particleDamage) || RAYGUN_DAMAGE) * (1 + RAYGUN_VARIANCE))) return null;
    if (target && state && Math.hypot(Number(target.x) - Number(state.x), Number(target.y) - Number(state.y)) > profile.range) return null;
    if (state && !acBucket(state, "Raygun", now, RAYGUN_SERVER_CAP, RAYGUN_SERVER_PER_SEC, 1)) return null;
    return { uid: message.uid, target: message.target, dmg, kind: "direct", pen: profile.penetration,
      critChance: 0, critMult: 1, variance: 0, ability: RAYGUN_ABILITY };
  }
  // Brûlure Aurum : canon Aurum équipé, paquet de 4 500 max, cadence bornée.
  if (message.ability === AURUM_BURN_ABILITY) {
    if (profile.particleShot !== "aurum") return null;
    if (!Number.isFinite(dmg) || !(dmg > 0) || dmg > AURUM_BURN_CHUNK_DMG) return null;
    if (target && state && Math.hypot(Number(target.x) - Number(state.x), Number(target.y) - Number(state.y)) > profile.range + 1500) return null;
    if (state && !acBucket(state, "AurumBurn", now, AURUM_BURN_SERVER_CAP, AURUM_BURN_SERVER_PER_SEC, 1)) return null;
    return { uid: message.uid, target: message.target, dmg, kind: "direct", pen: profile.penetration,
      critChance: 0, critMult: 1, variance: 0, ability: AURUM_BURN_ABILITY };
  }
  // Bonus thermique : canon thermique équipé, 16 571 max, cadence bornée.
  if (message.ability === THERMAL_BURST_ABILITY) {
    if (profile.particleShot !== "thermal") return null;
    if (!Number.isFinite(dmg) || !(dmg > 0) || dmg > THERMAL_BURST_DMG) return null;
    if (target && state && Math.hypot(Number(target.x) - Number(state.x), Number(target.y) - Number(state.y)) > profile.range + 1500) return null;
    if (state && !acBucket(state, "ThermalBurst", now, THERMAL_BURST_SERVER_CAP, THERMAL_BURST_SERVER_PER_SEC, 1)) return null;
    return { uid: message.uid, target: message.target, dmg, kind: "direct", pen: profile.penetration,
      critChance: 0, critMult: 1, variance: 0, ability: THERMAL_BURST_ABILITY };
  }
  // Éclairs électriques : canon électrique équipé, 15 200 max par cible,
  // cibles autour de la cible du rayon (portée + 600), cadence bornée.
  if (message.ability === ELECTRO_ARC_ABILITY) {
    if (profile.particleShot !== "electro") return null;
    if (!Number.isFinite(dmg) || !(dmg > 0) || dmg > ELECTRO_ARC_DMG) return null;
    if (target && state && Math.hypot(Number(target.x) - Number(state.x), Number(target.y) - Number(state.y)) > profile.range + ELECTRO_ARC_RADIUS + 400) return null;
    if (state && !acBucket(state, "ElectroArc", now, ELECTRO_ARC_SERVER_CAP, ELECTRO_ARC_SERVER_PER_SEC, 1)) return null;
    return { uid: message.uid, target: message.target, dmg, kind: "direct", pen: profile.penetration,
      critChance: 0, critMult: 1, variance: 0, ability: ELECTRO_ARC_ABILITY };
  }
  if (isAbilityDamage(message.ability)) return validateAbilityDamage(profile, message, state, target, now);
  if (!Number.isFinite(dmg) || dmg < 0 || dmg > profile.maxDamage) return null;
  const hit = { uid: message.uid, target: message.target, dmg,
    kind: message.kind === "sab" ? "sab" : "direct",
    pen: profile.penetration, critChance: profile.critChance, critMult: profile.critMult,
    weaken: 0, slowPct: 0, slowSec: 0, freezeSec: 0, accuracyPenaltyPct: 0, accuracySec: 0, rocket: "" };
  const rocketKey = String(message.rocket || "");
  if (rocketKey) {
    const cast = state?._freeRocketCast;
    const free = cast && cast.key === message.ability && cast.rocket === rocketKey && cast.until > now
      && cast.target === String(message.target || message.uid) && cast.hits < cast.launched;
    if (message.ability && !free) return null;
    if (!profile.rocketIds.includes(rocketKey) && !(now < Number(state?._launchedRocketIds?.[rocketKey] || 0))) return null;
    const effect = ROCKET_TYPES[rocketKey]?.effect || {};
    hit.rocket = rocketKey;
    if (Number(profile.rocketCritBonus) > 0) hit.critChance = clamp(Number(hit.critChance) + Number(profile.rocketCritBonus), 0, 1);
    if (free) { cast.hits++; hit.ability = cast.key; }
    hit.accuracyPenaltyPct = effect.accuracyPenaltyPct || 0;
    hit.accuracySec = effect.duration || 0;
    hit.pen = effect.pierceShield ? 1 : effect.piercePct ?? profile.penetration;
    hit.slowPct = effect.slowPct || 0;
    hit.slowSec = effect.duration || 0;
    hit.freezeSec = effect.freezeSec || 0;
    if (state && (hit.slowPct > 0 || hit.freezeSec > 0 || hit.accuracyPenaltyPct > 0)
      && !acBucket(state, `Control:${rocketKey}:${hit.ability || "standard"}`, now, 1, 1 / Math.max(1, ROCKET_TYPES[rocketKey].cooldown), 1)) return null;
  }
  if (dmg === 0 && !(hit.slowPct > 0 && hit.slowSec > 0) && !(hit.freezeSec > 0) && !(hit.accuracyPenaltyPct > 0)) return null;
  return hit;
}
