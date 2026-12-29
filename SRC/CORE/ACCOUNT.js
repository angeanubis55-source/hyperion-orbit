// SRC/CORE/ACCOUNT.js
"use strict";

import { apiItemUpgrade, apiGalaxyGateOperation, apiModuleOperation, apiProduction, apiRefineChain, apiShopBuyItem, apiItemLock, apiShopSell, apiShopSellMany, apiSkylabOperation, bootNetFromCache, flushNetUser, netActive, netCurrent, netHasPendingSave, netList, netModuleQuota, netSetCurrent, netStore, noteNetConsumption, noteNetCreditGain, noteNetEquipmentSold, noteNetGateEnergy, noteNetPurchase, noteNetResourceGain, noteNetSelection, noteNetSkylabMoved, noteNetUpgradeCharge } from "./ACCOUNT_NET.js";
// Multi : session serveur restauree au chargement (token + cache local),
// puis refresh async via /api/me (revision canonique).
try { bootNetFromCache(); } catch {}
import { findCatalogItem } from "./CATALOG.js";
import { normalizeGamepadSettings } from "./GAMEPAD.js";
import { applyItemUpgrade, parseUpgradeId, upgradeMult } from "../DATA/UPGRADES.js";
import { ITEM_LOCKED_ERROR, carryItemLock, isItemLocked, itemLockKey, setItemLocks } from "../DATA/ITEM_LOCKS.js";
import { SHIP_PACKS, getShipDesignBaseId, getShipPackById, getShipFamilyId, getShipModuleFamilyId } from "../../SHIP/SHIP_PACKS.js";
import { normalizeQuestState, QUEST_DEFINITIONS } from "../../QUEST/QUEST_TYPES.js";
import { getBattlepassObjective, isBattlepassComplete, normalizeBattlepassState, mergeBattlepassProgress } from "../../QUEST/BATTLEPASS.js";
import { QUEST_REWARD_BASELINE_2026 } from "../../QUEST/QUEST_REWARD_BASELINE.js";
import { calculateRankPoints, getQuestExperienceReward, getQuestHonorReward } from "./PROGRESSION.js";
import { getFaction, getFactionBaseSpawn, normalizeFactionId } from "./FACTIONS.js";
import { compactDroneEquipment, compactFitArray, compactFitDraft, compactPetFit } from "./FIT_LAYOUT.js";
import { resizeShield } from "./EQUIPMENT_SYNC.js";
import { clearGalaxyGateWaveKills, completeActiveGalaxyGate, consumeBuiltGalaxyGate, deployBuiltGalaxyGate, GALAXY_GATE_BUILD_LIMIT, GALAXY_GATE_DEFINITIONS, getGalaxyGateWaveKills, loseGalaxyGateLife, normalizeGalaxyGateState, normalizeGalaxyGateWave, palladiumExchangeForEnergy, PALLADIUM_PER_GALAXY_ENERGY, recordGalaxyGateWaveKill, resetGalaxyGateWaveKills, rollGalaxyGateResourceRewards, GALAXY_GATE_EQUIPMENT_DROPS, rollGalaxyGateEquipmentReward, setGalaxyGateMultiplierArmed, spinGalaxyGate } from "./GALAXY_GATES.js";
import { getCraftingRecipe, CRAFTING_ENABLED } from "../DATA/CRAFTING.js";
import { isHalloweenEventActive, seasonalCraftOpen } from "../../NPC/NPC_HALLOWEEN.js";
import { getRefineryRecipe, refineOreOutput, isOreResource, ORE_SELL_PRICES, UPGRADE_SLOT_ORES, upgradeOreCapacity, planAutoUpgradeCharges, cargoAdd, cargoFree, CARGO_CAPACITY } from "../DATA/RESOURCES.js";
import { getModuleRarity, MODULE_DAILY_ROLL_LIMIT, MODULE_ROLL_COST, MODULE_SELL_PRICES } from "../DATA/MODULE_DROPS.js";
import { generateShipModule } from "../DATA/MODULE_GEN.js";
import { extrasCapacity, fitSlotsWithExtras, shipExtraCargoMult, shipExtraDuplicateError, PARTICLE_SLOTS } from "../DATA/SHIP_EXTRAS.js";
import { getPassShopOffer, PASS_MODULE_FORCED } from "../DATA/PASS_SHOP.js";
export { PASS_MODULE_KEY_COSTS, PASS_SHOP_OFFERS } from "../DATA/PASS_SHOP.js";
import {
  AUCTION_HISTORY_LEN,
  normalizeAuctionState,
} from "../DATA/AUCTION.js";
import {
  LOGDISK_PACK,
  LOGDISK_PRICE,
  LOGDISK_ROWS,
  PILOT_MAX_POINTS,
  canInvestPilotSkill,
  getPilotSkill,
  normalizePilotSkills,
  pilotResetCost,
  pilotSkillLevel,
  pilotSkillMults,
} from "../DATA/PILOT_SKILLS.js";
import {
  SKYLAB_MAX_LEVEL,
  SKYLAB_MAX_ROBOTS,
  SKYLAB_INSTANT_TRANSPORT_COST,
  SKYLAB_RESOURCE_IDS,
  SKYLAB_ROBOT_CREDIT_COST,
  SKYLAB_ROBOT_LIFETIME_MS,
  SKYLAB_TRANSPORT_COOLDOWN_SEC,
  canStartSkylabUpgrade,
  getSkylabModuleDef,
  isCollectorModule,
  normalizeSkylabState,
  skylabRobotCount,
  skylabStorageCap,
  tickSkylabState,
} from "../DATA/SKYLAB.js";
import { ROCKET_TYPES } from "../../COMBAT/ROCKET_TYPES.js";
import { createDrone, DRONE_FORMATIONS, DRONE_LEVEL_XP, DRONE_MAX_LEVEL, DRONE_TYPES, getDroneLevel, getIrisPrice, MAX_IRIS_DRONES, SPECIAL_DRONE_PRICE } from "../../DRONE/DRONE_TYPES.js";
import { createPet, emptyPetFit, getPetHullPrice, getPetLevel, getPetSlots, normalizePetMode, normalizePetPseudo, PET_DEFAULT_PSEUDO, PET_FUEL_MAX, PET_HULL_MAX_BUYS, PET_SLOTS } from "../../PET/PET_TYPES.js";
import { activeBoosterMults, getBooster, normalizeBoostersState } from "../DATA/BOOSTERS.js";
import { getPetVitalLimits } from "../../PET/PET_VITALS.js";
import { normalizeTitlesState, getTitleById } from "../DATA/TITLES.js";
import { computeHangarStats } from "../../SHIP/SHIP_HANGARS.js";
import { getDroneDesign, getDroneFitForHangar } from "../../DRONE/DRONE_DESIGNS.js";
import { getDroneCosmetic } from "../../DRONE/DRONE_COSMETICS.js";
import { applyGalaxyGateRewardEvent, GALAXY_GATE_DRONE_DESIGN_DROPS, rollGalaxyGateDroneDesignReward } from "./GALAXY_GATES.js";

// Clés historiques réservées aux tests Node et à la migration d'anciens comptes.
const USERS_KEY = "orbit_users";
const CUR_KEY = "orbit_current_user";
const STORAGE_SCHEMA_VERSION = 4;
const STARTER_CREDITS = 250000000;
const NPC_KILL_BREAKDOWN_VERSION = 1;
const QUEST_HONOR_VERSION = 1;
const QUEST_REWARD_VERSION = 1;
const GALAXY_GATE_DATA_RESET_VERSION = 1;
// Les comptes mémoire ne subsistent que pour les tests unitaires Node. Dans
// le navigateur, token + cache serveur sont l'unique source de session.
const LOCAL_ACCOUNT_TEST_ONLY = typeof window === "undefined";

const STARTER_SHIP_ID = "PhoenixBleu";

// FIT slots (fallback)
const FIT_SLOTS = {
  lasers: 15,
  gens: 15, // vitesse OU bouclier dans les mêmes slots
  extras: 15,
  particle: PARTICLE_SLOTS, // canon à particules : 1 par vaisseau
  shipMods: 4, // tous les vaisseaux équipent 4 modules
};

// ---------------------------
// storage helpers
// ---------------------------
function safeParse(raw, fallback) {
  try {
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function readUsers() {
  // Comptes serveur en mémoire (push debounce vers /api/save).
  try { if (netActive()) return netList(); } catch {}
  if (!LOCAL_ACCOUNT_TEST_ONLY) return [];
  const raw = localStorage.getItem(USERS_KEY);
  // Cache mémoire : évite un JSON.parse de ~1.6MB à chaque lecture
  // (getCurrentUserFull est appelé à chaque frame de sauvegarde).
  if (raw === readUsers._raw && Array.isArray(readUsers._cache)) return readUsers._cache;
  const arr = safeParse(raw, []);
  const list = Array.isArray(arr) ? arr.filter((u) => u && typeof u === "object") : [];
  readUsers._raw = raw;
  readUsers._cache = list;
  return list;
}

function writeUsers(users, options = {}) {
  // Mémoire + push serveur ; le stockage autonome est réservé aux tests Node.
  try { if (netActive()) { netStore(Array.isArray(users) ? users : [], options); return; } } catch {}
  if (!LOCAL_ACCOUNT_TEST_ONLY) return;
  const list = Array.isArray(users) ? users : [];
  // Borne l'historique de roulette avant sérialisation : c'est ce qui
  // faisait gonfler orbit_users à 1.6MB -> 600ms de freeze par save.
  // Plafond large (500) : tout l'historique utile est comptabilisé.
  for (const u of list) {
    if (u && Array.isArray(u.inventory?.moduleRollHistory) && u.inventory.moduleRollHistory.length > 500) {
      u.inventory.moduleRollHistory = u.inventory.moduleRollHistory.slice(-500);
    }
  }
  // X1 infini : JSON.stringify(Infinity) donnerait null (corruption au reload).
  // On stocke -1 comme sentinel, relu comme Infinity dans ensureUserShape.
  const raw = JSON.stringify(list, (k, v) => (v === Infinity ? -1 : v));
  localStorage.setItem(USERS_KEY, raw);
  readUsers._raw = raw;
  readUsers._cache = list;
}

function readCurrent() {
  try { if (netActive()) return netCurrent(); } catch {}
  if (!LOCAL_ACCOUNT_TEST_ONLY) return null;
  const cur = safeParse(localStorage.getItem(CUR_KEY), null);
  // Validation schéma minimale : sans id valide, on ignore (save corrompue / manuelle).
  if (!cur || typeof cur !== "object" || Array.isArray(cur)) return null;
  if (typeof cur.id !== "string" || !cur.id) return null;
  if (cur.pseudo != null && typeof cur.pseudo !== "string") return null;
  if (cur.email != null && typeof cur.email !== "string") return null;
  return cur;
}

function writeCurrent(cur) {
  // Multi : nulle = logout (coupe token + session serveur + session locale).
  // Non nulle en mode net : ignore (la session derive de l'utilisateur).
  try { netSetCurrent(cur); } catch {}
  if (netActive()) return;
  if (!LOCAL_ACCOUNT_TEST_ONLY) return;
  if (!cur) localStorage.removeItem(CUR_KEY);
  else localStorage.setItem(CUR_KEY, JSON.stringify(cur));
}

// Trouve un compte LOCAL pour migration unique vers le serveur (AUTH).
// Ne touche jamais au mode net : lit localStorage directement.
export function findLocalUserForMigration(pseudo) {
  try {
    const key = String(pseudo ?? "").trim().toLowerCase();
    if (!key) return null;
    const raw = localStorage.getItem(USERS_KEY);
    const arr = safeParse(raw, []);
    if (!Array.isArray(arr)) return null;
    const found = arr.find((u) => u && String(u.pseudo ?? "").trim().toLowerCase() === key);
    return found && typeof found === "object" ? JSON.parse(JSON.stringify(found)) : null;
  } catch {
    return null;
  }
}

function norm(s) {
  return String(s ?? "").trim().toLowerCase();
}

function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "u_" + Math.random().toString(16).slice(2) + Date.now().toString(16);
}

// ---------------------------
// password local : SHA-256 + salt, sync (pas de bcrypt côté client).
// Format stocké : "v1$salt$hex". Les anciens mots en clair sont migrés au login.
// Cela évite le clair dans localStorage, mais ne remplace pas un serveur autoritaire.
// ---------------------------
function randomSaltHex(bytes = 16) {
  try {
    const buf = new Uint8Array(bytes);
    if (globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(buf);
      return Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
    }
  } catch {}
  let s = "";
  for (let i = 0; i < bytes; i++) s += Math.floor(Math.random() * 256).toString(16).padStart(2, "0");
  return s;
}

function sha256HexSync(str) {
  const bytes = new TextEncoder().encode(String(str ?? ""));
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const bitLen = bytes.length * 8;
  const withPad = (((bytes.length + 8) >> 6) + 1) * 64;
  const padded = new Uint8Array(withPad);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(withPad - 4, bitLen >>> 0, false);
  dv.setUint32(withPad - 8, Math.floor(bitLen / 4294967296), false);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < withPad; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i-15],7) ^ rotr(w[i-15],18) ^ (w[i-15] >>> 3);
      const s1 = rotr(w[i-2],17) ^ rotr(w[i-2],19) ^ (w[i-2] >>> 10);
      w[i] = (w[i-16] + s0 + w[i-7] + s1) | 0;
    }
    let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e,6) ^ rotr(e,11) ^ rotr(e,25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) | 0;
      const S0 = rotr(a,2) ^ rotr(a,13) ^ rotr(a,22);
      const mj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + mj) | 0;
      h=g; g=f; f=e; e=(d+t1)|0; d=c; c=b; b=a; a=(t1+t2)|0;
    }
    h0=(h0+a)|0; h1=(h1+b)|0; h2=(h2+c)|0; h3=(h3+d)|0; h4=(h4+e)|0; h5=(h5+f)|0; h6=(h6+g)|0; h7=(h7+h)|0;
  }
  const toHex = (x) => (x >>> 0).toString(16).padStart(8, "0");
  return toHex(h0)+toHex(h1)+toHex(h2)+toHex(h3)+toHex(h4)+toHex(h5)+toHex(h6)+toHex(h7);
}

function isPasswordHash(v) {
  return typeof v === "string" && v.startsWith("v1$");
}

function createPasswordHash(plain) {
  const salt = randomSaltHex(16);
  return `v1$${salt}$${sha256HexSync(`${salt}::${String(plain ?? "")}`)}`;
}

function verifyPassword(stored, candidate) {
  const c = String(candidate ?? "");
  if (isPasswordHash(stored)) {
    const [, salt, hex] = String(stored).split("$");
    if (!salt || !hex) return false;
    return sha256HexSync(`${salt}::${c}`) === hex;
  }
  // Legacy : clair. Comparaison directe pour migration au login.
  return String(stored ?? "") === c;
}

// ---------------------------
// model helpers (migration)
// ---------------------------
function defaultAmmo() {
  // x1 = infini (laser de base)
  return {
    x1: Infinity,
    x2: 0,
    x3: 0,
    x4: 0,
    x6: 0,
    sab: 0,

    // munitions lasers spéciales (boutique)
    rcb: 0,
    cbo: 0,
    job: 0,
    rb: 0,
    pib: 0,
    idb: 0,
    vb: 0,
    emaa: 0,
    sbl: 0,
    abl: 0,
    tent: 0,
    ice: 0,
    xbl: 0,

    // nouveaux types
    ABL: 0,
    RADION: 0,
  };
}

function makeHangar(shipId, active = false, factionId = null) {
  const homeFaction = factionId ? getFaction(factionId) : null;
  const homeSpawn = factionId ? getFactionBaseSpawn(factionId) : null;
  return {
    id: "h_" + shipId + "_" + Date.now() + "_" + Math.random().toString(16).slice(2),
    shipId,
    active: !!active,

    // ancien modèle (compat)
    modules: {
      speed: null,
      shield: null,
      laser: null,
      extras: [],
    },

    // Un nouveau hangar est stationné à la base mère X-1 de sa firme.
    lastPos: homeSpawn, // { x:number, y:number } | null

    lastMap: homeFaction ? `${homeFaction.sector}-1` : null, // string | null

    // nouveau modèle (fit) ajouté dans ensureUserShape()
    // fit: { lasers:[], gens:[], extras:[], shipMods:[] }
  };
}

function normalizeArraySize(arr, size, fill = null) {
  const out = Array.isArray(arr) ? arr.slice(0, size) : [];
  while (out.length < size) out.push(fill);
  return out;
}

function getShipPack(shipId) {
  return getShipPackById(shipId);
}

function getShipSlots(shipId) {
  const p = getShipPack(shipId);
  const s = p?.slots || null;
  return {
    lasers: Number(s?.lasers ?? FIT_SLOTS.lasers),
    gens: Number(s?.gens ?? FIT_SLOTS.gens),
    extras: Number(s?.extras ?? FIT_SLOTS.extras),
    particle: PARTICLE_SLOTS,
    shipMods: Number(s?.shipMods ?? FIT_SLOTS.shipMods),
  };
}

function makeEmptyFit(shipId) {
  const slots = getShipSlots(shipId);

  return {
    lasers: Array(slots.lasers).fill(null),
    gens: Array(slots.gens).fill(null),
    extras: Array(slots.extras).fill(null),
    particle: Array(slots.particle).fill(null),
    shipMods: Array(slots.shipMods).fill(null),
  };
}

function normalizeFitForShip(shipId, fit) {
  // CPU Emplacement (extras) et turbomines (lasers / générateurs) en plus.
  const slots = fitSlotsWithExtras(getShipSlots(shipId), fit?.extras);

  return compactFitDraft({
    lasers: normalizeArraySize(fit?.lasers, slots.lasers, null),
    gens: normalizeArraySize(fit?.gens, slots.gens, null),
    extras: normalizeArraySize(fit?.extras, slots.extras, null),
    particle: normalizeArraySize(fit?.particle, slots.particle, null),
    shipMods: normalizeArraySize(fit?.shipMods, slots.shipMods, null),
  }, slots);
}

function getHangarActiveConfigNo(h) {
  return Number(h?.activeConfig) === 2 ? 2 : 1;
}

function getHangarActiveFit(h) {
  const cfg = String(getHangarActiveConfigNo(h));
  return h?.fits?.[cfg] || h?.fit || null;
}

function normalizeDroneFitValue(value, slots) {
  const size = Math.max(0, Math.floor(Number(slots) || 0));
  // Comme le vaisseau : aucun trou, tout poussé en haut à gauche.
  const equipment = compactFitArray(normalizeArraySize(value?.equipment, size, null), size);
  return {
    equipment,
    ability: getDroneDesign(value?.ability)?.itemId || value?.ability || null,
    // Case Cosmétique : propre à chaque hangar + config (comme la case Effet).
    cosmetic: getDroneCosmetic(value?.cosmetic)?.itemId || null,
  };
}

/**
 * Fit d'un drone pour un hangar + config donnés.
 * Fallback legacy (drone.fits / drone.fit) pour les vieilles sauvegardes.
 */
export function getDroneFit(drone, hangarId, configNo) {
  return getDroneFitForHangar(drone, hangarId, configNo);
}

function ensureDroneFitsByHangar(u) {
  const hangars = Array.isArray(u.hangars) ? u.hangars.filter(Boolean) : [];
  if (!u.drones || typeof u.drones !== "object") u.drones = {};
  if (!Array.isArray(u.drones.items)) u.drones.items = [];
  if (!hangars.length) return;
  const activeHangar = u.hangars.find((h) => h?.active) || hangars[0] || null;
  const activeCfg = String(Number(activeHangar?.activeConfig) === 2 ? 2 : 1);
  for (const drone of u.drones.items) {
    const definition = DRONE_TYPES[drone?.type];
    if (!definition) continue;
    const slots = Number(definition.slots) || 0;
    // Ancien cosmétique commun à tous les hangars/configs : recopié une seule
    // fois dans chaque hangar + config où la case est encore vide (apparence
    // inchangée), puis chaque case vit sa vie.
    const legacyCosmetic = getDroneCosmetic(drone.cosmetic)?.itemId || null;
    delete drone.cosmetic;
    const legacyFits = drone.fits && typeof drone.fits === "object" ? drone.fits : {};
    const legacyFit = drone.fit && typeof drone.fit === "object" ? drone.fit : {};
    if (!drone.fitsByHangar || typeof drone.fitsByHangar !== "object" || Array.isArray(drone.fitsByHangar)) {
      drone.fitsByHangar = {};
    }
    const hasAnyHangarKey = Object.keys(drone.fitsByHangar).some((k) => hangars.some((h) => String(h?.id) === String(k)));
    if (!hasAnyHangarKey) {
      // Première migration : l'équipement existant reste sur le hangar actif,
      // les autres hangars partent vides (exclusivité par vaisseau).
      for (const h of hangars) {
        const hid = String(h.id);
        const isActive = activeHangar && String(h.id) === String(activeHangar.id);
        if (isActive) {
          drone.fitsByHangar[hid] = {
            "1": normalizeDroneFitValue(legacyFits["1"] || (activeCfg === "1" ? legacyFit : {}), slots),
            "2": normalizeDroneFitValue(legacyFits["2"] || (activeCfg === "2" ? legacyFit : {}), slots),
          };
        } else {
          drone.fitsByHangar[hid] = {
            "1": normalizeDroneFitValue({}, slots),
            "2": normalizeDroneFitValue({}, slots),
          };
        }
      }
    } else {
      for (const h of hangars) {
        const hid = String(h.id);
        const cur = drone.fitsByHangar[hid];
        if (!cur || typeof cur !== "object") {
          drone.fitsByHangar[hid] = {
            "1": normalizeDroneFitValue({}, slots),
            "2": normalizeDroneFitValue({}, slots),
          };
        } else {
          drone.fitsByHangar[hid] = {
            "1": normalizeDroneFitValue(cur["1"], slots),
            "2": normalizeDroneFitValue(cur["2"], slots),
          };
        }
      }
      for (const key of Object.keys(drone.fitsByHangar)) {
        if (!hangars.some((h) => String(h?.id) === String(key))) delete drone.fitsByHangar[key];
      }
    }
    if (activeHangar) {
      const hid = String(activeHangar.id);
      const perHangar = drone.fitsByHangar[hid] || {};
      perHangar["1"] = normalizeDroneFitValue(perHangar["1"], slots);
      perHangar["2"] = normalizeDroneFitValue(perHangar["2"], slots);
      drone.fitsByHangar[hid] = perHangar;
      // Miroir legacy : le code qui lit drone.fit / drone.fits voit le hangar actif.
      drone.fits = perHangar;
      drone.fit = perHangar[activeCfg] || perHangar["1"];
    }
    if (legacyCosmetic) {
      for (const perHangar of Object.values(drone.fitsByHangar)) {
        for (const cfg of ["1", "2"]) if (perHangar?.[cfg] && !perHangar[cfg].cosmetic) perHangar[cfg].cosmetic = legacyCosmetic;
      }
    }
  }
}

/**
 * Fit du P.E.T pour un hangar + config donnés (exclusif par vaisseau, comme les drones).
 * Fallback legacy (pet.fits / pet.fit, ancien format {equipment}) pour les vieilles sauvegardes.
 */
export function getPetFit(pet, hangarId, configNo) {
  const cfg = String(Number(configNo) === 2 ? 2 : 1);
  const hid = hangarId != null ? String(hangarId) : null;
  const level = getPetLevel(pet?.exp);
  if (hid && pet?.fitsByHangar?.[hid]?.[cfg]) return pet.fitsByHangar[hid][cfg];
  if (hid && pet?.fitsByHangar?.[hid]) {
    return pet.fitsByHangar[hid][cfg] || emptyPetFit(level);
  }
  if (pet?.fits?.[cfg]) return pet.fits[cfg];
  if (pet?.fit) return pet.fit;
  return emptyPetFit(level);
}

function petFitSlotError(itemId, group, petLevel) {
  const it = findCatalogItem(itemId);
  if (!it) return "Objet introuvable.";
  if (group === "lasers" && it?.module?.type !== "laser") return "Emplacement laser : laser uniquement.";
  if (group === "lasers" && it?.noPet === true) return "Ce laser ne peut pas être équipé sur le P.E.T.";
  if (group === "generators" && it?.module?.type !== "shield") return "Emplacement générateur : bouclier uniquement.";
  if (group === "gears") {
    if (!it?.petGear) return "Emplacement gear : gear P.E.T uniquement.";
    const req = Math.max(0, Number(it.petLevel) || 0);
    if (petLevel < req) return `Ce gear exige le P.E.T niveau ${req}.`;
    return null;
  }
  if (group === "protocols") {
    if (!it?.petProtocol) return "Emplacement protocole : protocole P.E.T uniquement.";
    const req = Math.max(0, Number(it.petLevel) || 0);
    if (petLevel < req) return `Ce protocole exige le P.E.T niveau ${req}.`;
  }
  return null;
}

function normalizePetFitValue(value, level = 0) {
  const slots = getPetSlots(level);
  const raw = {
    lasers: normalizeArraySize(value?.lasers, slots.lasers, null),
    generators: normalizeArraySize(value?.generators, slots.generators, null),
    gears: normalizeArraySize(value?.gears, slots.gears, null),
    protocols: normalizeArraySize(value?.protocols, slots.protocols, null),
    ability: value?.ability || null,
    // Design P.E.T de cette config (id PET_DESIGNS, null = sprite de base).
    design: typeof value?.design === "string" && value.design ? value.design : null,
  };
  // Migration ancien format {equipment:[...]} : lasers → lasers, boucliers → générateurs.
  if (Array.isArray(value?.equipment) && !Array.isArray(value?.lasers) && !Array.isArray(value?.generators)) {
    for (const id of value.equipment) {
      if (!id) continue;
      const fit = findCatalogItem(id);
      if (fit?.noPet === true) continue;
      const t = fit?.module?.type;
      if (t === "laser" && raw.lasers.includes(null)) raw.lasers[raw.lasers.indexOf(null)] = id;
      else if (t === "shield" && raw.generators.includes(null)) raw.generators[raw.generators.indexOf(null)] = id;
    }
  }
  // Chaleur supprimée : purge les protocoles AI-AH encore équipés
  // (items retirés du catalogue → findCatalogItem null, ou clé heat).
  for (const id of [...raw.protocols]) {
    if (!id) continue;
    const pit = findCatalogItem(id);
    if (!pit || String(pit?.petProtocol?.key || "").toLowerCase() === "heat") {
      const idx = raw.protocols.indexOf(id);
      if (idx >= 0) raw.protocols[idx] = null;
    }
  }
  // Xénocide interdit sur le P.E.T : purge des anciennes sauvegardes
  // et blocage de la migration legacy.
  for (const id of [...raw.lasers]) {
    if (!id) continue;
    if (findCatalogItem(id)?.noPet === true) raw.lasers[raw.lasers.indexOf(id)] = null;
  }
  // Comme le vaisseau : aucun trou, tout poussé en haut à gauche dans chaque groupe.
  return compactPetFit(raw, slots);
}

function ensurePetFitsByHangar(u) {
  if (!u?.pet || u.pet.owned !== true) return;
  const hangars = Array.isArray(u.hangars) ? u.hangars.filter(Boolean) : [];
  if (!hangars.length) return;
  const activeHangar = u.hangars.find((h) => h?.active) || hangars[0] || null;
  const activeCfg = String(Number(activeHangar?.activeConfig) === 2 ? 2 : 1);
  const pet = u.pet;
  const level = getPetLevel(pet.exp);
  const legacyFits = pet.fits && typeof pet.fits === "object" ? pet.fits : {};
  const legacyFit = pet.fit && typeof pet.fit === "object" ? pet.fit : {};
  if (!pet.fitsByHangar || typeof pet.fitsByHangar !== "object" || Array.isArray(pet.fitsByHangar)) {
    pet.fitsByHangar = {};
  }
  const hasAnyHangarKey = Object.keys(pet.fitsByHangar).some((k) => hangars.some((h) => String(h?.id) === String(k)));
  if (!hasAnyHangarKey) {
    for (const h of hangars) {
      const hid = String(h.id);
      const isActive = activeHangar && String(h.id) === String(activeHangar.id);
      if (isActive) {
        pet.fitsByHangar[hid] = {
          1: normalizePetFitValue(legacyFits["1"] || (activeCfg === "1" ? legacyFit : {}), level),
          2: normalizePetFitValue(legacyFits["2"] || (activeCfg === "2" ? legacyFit : {}), level),
        };
      } else {
        pet.fitsByHangar[hid] = { 1: normalizePetFitValue({}, level), 2: normalizePetFitValue({}, level) };
      }
    }
  } else {
    for (const h of hangars) {
      const hid = String(h.id);
      const cur = pet.fitsByHangar[hid];
      if (!cur || typeof cur !== "object") {
        pet.fitsByHangar[hid] = { 1: normalizePetFitValue({}, level), 2: normalizePetFitValue({}, level) };
      } else {
        pet.fitsByHangar[hid] = { 1: normalizePetFitValue(cur["1"], level), 2: normalizePetFitValue(cur["2"], level) };
      }
    }
    for (const key of Object.keys(pet.fitsByHangar)) {
      if (!hangars.some((h) => String(h?.id) === String(key))) delete pet.fitsByHangar[key];
    }
  }
  if (activeHangar) {
    const hid = String(activeHangar.id);
    const perHangar = pet.fitsByHangar[hid] || {};
    perHangar["1"] = normalizePetFitValue(perHangar["1"], level);
    perHangar["2"] = normalizePetFitValue(perHangar["2"], level);
    pet.fitsByHangar[hid] = perHangar;
    pet.fits = perHangar;
    pet.fit = perHangar[activeCfg] || perHangar["1"];
  }
}

// Migration doublon starter : "PhoenixBleu" (legacy) et "phoenix_bleu"
// désignent le même vaisseau. Normalise les ids au canonique et déduplique
// les hangars par base (garde l'actif).
// Vaisseaux retirés du jeu, remplacés par un autre (anciennes sauvegardes).
const RETIRED_SHIP_IDS = Object.freeze({ scarlet_fang: "nemesis", azure_talon: "nemesis" });

export function normalizeStarterShipIds(u) {
  if (!u || typeof u !== "object") return u;
  const canonical = (sid) => {
    const id = RETIRED_SHIP_IDS[String(sid || "").toLowerCase()] || sid;
    return String(getShipPackById(id)?.id || id);
  };
  const baseOf = (sid) => {
    const id = canonical(sid);
    return getShipDesignBaseId(id) || id;
  };
  if (Array.isArray(u.inventory?.ships)) {
    const seen = new Set();
    u.inventory.ships = u.inventory.ships.map(canonical).filter((sid) => {
      const key = String(sid).toLowerCase();
      if (!sid || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  if (Array.isArray(u.inventory?.shipDesigns)) {
    const seen = new Set();
    u.inventory.shipDesigns = u.inventory.shipDesigns.map(canonical).filter((sid) => {
      const key = String(sid).toLowerCase();
      if (!sid || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  if (u.ship) u.ship = canonical(u.ship);
  if (Array.isArray(u.hangars)) {
    for (const h of u.hangars) {
      if (h && typeof h === "object" && h.shipId) h.shipId = canonical(h.shipId);
    }
    // Déduplique par base en gardant l'ordre ; en cas de conflit, l'actif gagne.
    const winnerByBase = new Map();
    for (const h of u.hangars) {
      if (!h || typeof h !== "object") continue;
      const base = String(baseOf(h.shipId)).toLowerCase();
      const prev = winnerByBase.get(base);
      if (!prev || (h.active === true && prev.active !== true)) winnerByBase.set(base, h);
    }
    u.hangars = u.hangars.filter((h) => h && winnerByBase.get(String(baseOf(h.shipId)).toLowerCase()) === h);
    if (!u.hangars.some((h) => h?.active) && u.hangars.length) u.hangars[0].active = true;
  }
  return u;
}

// Items retirés du jeu (anciennes sauvegardes) : purge exacte, sans motif large.
const REMOVED_ITEM_IDS = new Set([  "shd_mk4",
  "gear_grl1",
  "gear_grl2",
  "gear_grl3",
  "gear_grt1",
  "gear_ghr1",
  "gear_ghr2",
  "gear_ghr3",
  "gear_gfs2",
  "gear_gfs3",
  "gear_gmm1",
  "spd_mk4",
  "laser_radion",
  "shd_radion",
  "spd_radion",
  "laser_anchorlock",
  "radion",
]);

function isRemovedItemId(value) {
  return typeof value === "string" && REMOVED_ITEM_IDS.has(value.toLowerCase());
}

// Purge les items retirés du jeu : counts, modules, équipés, munitions.
// Tourne à chaque chargement (migration monde continu des vieux comptes).
export function purgeRemovedItemIds(u) {
  if (!u || typeof u !== "object") return u;
  const counts = u.inventory?.counts;
  if (counts && typeof counts === "object") {
    for (const key of Object.keys(counts)) {
      if (isRemovedItemId(key)) delete counts[key];
    }
  }
  if (Array.isArray(u.inventory?.shipModules)) {
    // Garder la liste quand rien n'est retire : les lectures ordinaires ne
    // doivent pas invalider les snapshots et blocs de sauvegarde des modules.
    if (u.inventory.shipModules.some(m => isRemovedItemId(m?.id))) {
      u.inventory.shipModules = u.inventory.shipModules.filter((m) => !isRemovedItemId(m?.id));
    }
  }
  if (Array.isArray(u.inventory?.modules)) {
    u.inventory.modules = u.inventory.modules.filter((id) => !isRemovedItemId(id));
  }
  const cleanFitArrays = (fit) => {
    if (!fit || typeof fit !== "object") return;
    for (const key of ["lasers", "gens", "generators", "extras", "particle", "equipment", "gears", "protocols", "shipMods"]) {
      if (Array.isArray(fit[key])) {
        fit[key] = fit[key].map((id) => (isRemovedItemId(id) ? null : id));
      }
    }
  };
  for (const h of u.hangars || []) {
    if (!h || typeof h !== "object") continue;
    for (const key of ["speed", "shield", "laser"]) {
      if (typeof h.modules?.[key] === "string" && isRemovedItemId(h.modules[key])) h.modules[key] = null;
    }
    for (const cfg of ["1", "2"]) cleanFitArrays(h.fits?.[cfg]);
    cleanFitArrays(h.fit);
  }
  for (const drone of u.drones?.items || []) {
    if (!drone || typeof drone !== "object") continue;
    for (const holder of [drone.fitsByHangar, drone.fits]) {
      if (!holder || typeof holder !== "object") continue;
      for (const sub of Object.values(holder)) {
        if (sub && typeof sub === "object") {
          if (Array.isArray(sub)) sub.forEach(cleanFitArrays);
          else cleanFitArrays(sub);
        }
      }
    }
    cleanFitArrays(drone.fit);
  }
  const pet = u.pet;
  if (pet && typeof pet === "object") {
    for (const holder of [pet.fitsByHangar, pet.fits]) {
      if (!holder || typeof holder !== "object") continue;
      for (const sub of Object.values(holder)) {
        if (sub && typeof sub === "object") {
          if (Array.isArray(sub)) sub.forEach(cleanFitArrays);
          else cleanFitArrays(sub);
        }
      }
    }
    cleanFitArrays(pet.fit);
  }
  if (u.ammo && typeof u.ammo === "object") {
    for (const key of Object.keys(u.ammo)) {
      if (isRemovedItemId(key)) u.ammo[key] = 0;
    }
  }
  return u;
}

// ---------------------------
// Presets d'équipement (par hangar, persistés dans le compte)
// ---------------------------
// Avant : localStorage seul, clé `orbit_fit_presets:<email|pseudo>:<hangarId>`
// → presets perdus au changement de pseudo/email, au nettoyage du navigateur
// ou sur un autre appareil. Désormais stockés sur le compte (sauvegardé +
// synchronisé comme le reste), avec migration automatique de l'ancien format.
export const FIT_PRESET_MAX_PER_HANGAR = 24;
export const FIT_PRESET_MAX_NAME = 40;

function cleanPresetIdArr(v) {
  return (Array.isArray(v) ? v : []).slice(0, 64).map((id) => {
    if (id == null) return null;
    const key = String(id);
    return key ? key : null;
  });
}

function normalizePresetShipFit(d) {
  const s = d && typeof d === "object" ? d : {};
  return {
    lasers: cleanPresetIdArr(s.lasers),
    gens: cleanPresetIdArr(s.gens),
    extras: cleanPresetIdArr(s.extras),
    particle: cleanPresetIdArr(s.particle),
    shipMods: cleanPresetIdArr(s.shipMods),
  };
}

// Preset v2 : { v: 2, configs: { "1"|"2": { ship, drones, pet, cosmetics } } }
// (ancien preset : cosmetics à plat, communs aux deux configs).
// Ancien format (vaisseau seul, à plat) conservé tel quel.
function normalizeFitPresetDraft(draft) {
  const d = draft && typeof draft === "object" ? draft : {};
  if (Number(d.v) !== 2 || !d.configs || typeof d.configs !== "object") return normalizePresetShipFit(d);
  const out = { v: 2, configs: {}, cosmetics: {} };
  for (const cfg of ["1", "2"]) {
    const c = d.configs[cfg];
    if (!c || typeof c !== "object") continue;
    const drones = {};
    const rawDrones = c.drones && typeof c.drones === "object" && !Array.isArray(c.drones) ? c.drones : {};
    for (const [droneId, f] of Object.entries(rawDrones).slice(0, 32)) {
      if (!droneId) continue;
      drones[String(droneId)] = {
        equipment: cleanPresetIdArr(f?.equipment),
        ability: f?.ability ? String(f.ability) : null,
      };
    }
    let pet = null;
    if (c.pet && typeof c.pet === "object") {
      pet = {
        lasers: cleanPresetIdArr(c.pet.lasers),
        generators: cleanPresetIdArr(c.pet.generators),
        gears: cleanPresetIdArr(c.pet.gears),
        protocols: cleanPresetIdArr(c.pet.protocols),
        ability: c.pet.ability ? String(c.pet.ability) : null,
        design: typeof c.pet.design === "string" && c.pet.design ? c.pet.design : null,
      };
    }
    // Cosmétiques des drones de cette config ({ droneId: itemId|null }).
    const cosmetics = {};
    const rawCfgCos = c.cosmetics && typeof c.cosmetics === "object" && !Array.isArray(c.cosmetics) ? c.cosmetics : {};
    for (const [droneId, value] of Object.entries(rawCfgCos).slice(0, 32)) {
      if (droneId) cosmetics[String(droneId)] = value ? String(value) : null;
    }
    out.configs[cfg] = { ship: normalizePresetShipFit(c.ship), drones, pet, cosmetics };
  }
  const rawCos = d.cosmetics && typeof d.cosmetics === "object" && !Array.isArray(d.cosmetics) ? d.cosmetics : {};
  for (const [droneId, value] of Object.entries(rawCos).slice(0, 32)) {
    if (!droneId) continue;
    out.cosmetics[String(droneId)] = value ? String(value) : null;
  }
  return out;
}

function normalizeFitPresets(raw) {
  const out = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [hangarId, group] of Object.entries(raw)) {
    const hid = String(hangarId || "");
    if (!hid || !group || typeof group !== "object" || Array.isArray(group)) continue;
    const clean = {};
    for (const rawName of Object.keys(group).slice(0, FIT_PRESET_MAX_PER_HANGAR)) {
      const name = String(rawName || "").trim().slice(0, FIT_PRESET_MAX_NAME);
      if (!name) continue;
      clean[name] = normalizeFitPresetDraft(group[rawName]);
    }
    if (Object.keys(clean).length) out[hid] = clean;
  }
  return out;
}

// Contrôles téléphone : positions en fraction de l'écran (0..1), tailles
// en px, cases de boutons ("ammo", "ammo2", "portal"…) et choix d'action.
const PHONE_CONTROL_CAT_RE = /^[a-z]{2,16}\d{0,3}$/;
const PHONE_CONTROL_MAX_BUTTONS = 80;
function normalizePhoneControls(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const num = (value, min, max) => {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;
  };
  const position = (p, withScale) => {
    if (!p || typeof p !== "object") return null;
    const x = num(p.x, 0, 1), y = num(p.y, 0, 1);
    if (x == null || y == null) return null;
    const out = { x, y, size: num(p.size, 0, 800) || 0 };
    if (withScale) out.scale = num(p.scale, 0.6, 1.6) || 1;
    return out;
  };
  const out = {
    updatedAt: Math.max(0, Math.floor(Number(raw.updatedAt) || 0)),
    targetMode: raw.targetMode === "pvp" ? "pvp" : "pve",
    joysticks: null,
    buttons: [],
    layout: {},
    selection: {},
  };
  if (raw.joysticks && typeof raw.joysticks === "object") {
    const joysticks = {};
    for (const name of ["move", "aim", "quick"]) {
      const p = position(raw.joysticks[name], true);
      if (p) joysticks[name] = p;
    }
    if (Object.keys(joysticks).length) out.joysticks = joysticks;
  }
  if (Array.isArray(raw.buttons)) {
    out.buttons = [...new Set(raw.buttons.map(String).filter((cat) => PHONE_CONTROL_CAT_RE.test(cat)))].slice(0, PHONE_CONTROL_MAX_BUTTONS);
  }
  for (const cat of out.buttons) {
    const p = position(raw.layout?.[cat], false);
    if (p) out.layout[cat] = p;
    const choice = raw.selection?.[cat];
    const actionId = String(choice?.actionId || "").slice(0, 96);
    if (actionId) out.selection[cat] = { actionId, src: String(choice?.src || "").slice(0, 240) };
  }
  return out;
}

// Migration idempotente : rapatrie les presets localStorage legacy
// (`orbit_fit_presets:<n'importe quel uid>:<hangarId>`) dans le compte.
// Le compte gagne en cas de conflit de nom ; les clés legacy sont supprimées.
function migrateLegacyFitPresets(u) {
  try {
    if (typeof localStorage === "undefined") return false;
    const pending = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (typeof key === "string" && key.startsWith("orbit_fit_presets:")) pending.push(key);
    }
    if (!pending.length) return false;
    u.fitPresets ??= {};
    let merged = false;
    for (const key of pending) {
      let obj = null;
      try {
        const raw = localStorage.getItem(key);
        obj = raw ? JSON.parse(raw) : null;
      } catch { obj = null; }
      // Dernier segment = hangarId (les ids hangar ne contiennent jamais ":").
      const parts = String(key).split(":");
      const hid = parts.length > 1 ? String(parts[parts.length - 1] || "") : "";
      if (hid && obj && typeof obj === "object" && !Array.isArray(obj)) {
        u.fitPresets[hid] ??= {};
        for (const [rawName, draft] of Object.entries(obj)) {
          const name = String(rawName || "").trim().slice(0, FIT_PRESET_MAX_NAME);
          if (!name || u.fitPresets[hid][name]) continue;
          if (Object.keys(u.fitPresets[hid]).length >= FIT_PRESET_MAX_PER_HANGAR) break;
          u.fitPresets[hid][name] = normalizeFitPresetDraft(draft);
          merged = true;
        }
      }
      try { localStorage.removeItem(key); } catch {}
    }
    return merged;
  } catch { return false; }
}

function ensureUserShape(u) {
  if (!u || typeof u !== "object") return null;

  if (!u.id) u.id = uuid();
  u.pseudo = String(u.pseudo || "Player").trim().slice(0, 32) || "Player";
  u.email = String(u.email || `${u.pseudo}@local`).trim().slice(0, 254);
  u.faction = normalizeFactionId(u.faction);
  if (!u.createdAt) u.createdAt = Date.now();
  u.schemaVersion = STORAGE_SCHEMA_VERSION;
  u.updatedAt = Number.isFinite(Number(u.updatedAt)) ? Number(u.updatedAt) : Date.now();

  u.credits = Number(u.credits);
  if (!Number.isFinite(u.credits)) u.credits = 0;
  u.credits = Math.max(0, Math.floor(u.credits));
  const currentUserId = readCurrent()?.id;
  const mustResetGalaxyGates = String(currentUserId || "") === String(u.id)
    && Number(u._galaxyGateDataResetVersion || 0) < GALAXY_GATE_DATA_RESET_VERSION;
  u.galaxyGates = normalizeGalaxyGateState(mustResetGalaxyGates ? null : u.galaxyGates);
  if (mustResetGalaxyGates) u._galaxyGateDataResetVersion = GALAXY_GATE_DATA_RESET_VERSION;

  // starter credits (une seule fois)
  if (!u._starterCreditsGiven) {
    if (u.credits <= 0) u.credits = STARTER_CREDITS;
    u._starterCreditsGiven = true;
  }

  // ammo
  if (!u.ammo || typeof u.ammo !== "object") u.ammo = defaultAmmo();
  // Sentinel stockage : -1, null (ancien JSON Infinity->null), "Infinity"/"∞" => infini en mémoire.
  if (u.ammo.x1 === -1 || u.ammo.x1 == null || u.ammo.x1 === "Infinity" || u.ammo.x1 === "∞") u.ammo.x1 = Infinity;
  u.ammo.x1 = Infinity;

  // normalise les munitions connues
  const AMMO_KEYS = ["x2", "x3", "x4", "x6", "sab", "rcb", "cbo", "job", "rb", "pib", "idb", "vb", "emaa", "sbl", "abl", "ABL", "RADION", "tent", "ice", "xbl"];
  for (const k of AMMO_KEYS) {
    u.ammo[k] = Math.max(0, Number(u.ammo[k] || 0));
  }

  // Sélection munition du dock rapide (persistée comme rocketActive).
  // Fallback compat : ancienne sauvegarde avec ammo.active embarqué.
  const VALID_ACTIVE_AMMO = ["x1", "x2", "x3", "x4", "x6", "sab", "rcb", "cbo", "job", "rb", "pib", "idb", "vb", "emaa", "sbl", "abl", "tent", "ice", "xbl"];
  const rawAmmoActive = String(u.ammoActive ?? u.ammo?.active ?? "x1").toLowerCase();
  u.ammoActive = VALID_ACTIVE_AMMO.includes(rawAmmoActive) ? rawAmmoActive : "x1";
  u.ammo.active = u.ammoActive;
  // Sans stock, retombe sur x1 (infini).
  if (u.ammoActive !== "x1" && !(Number(u.ammo[u.ammoActive] || 0) > 0)) {
    u.ammoActive = "x1";
    u.ammo.active = "x1";
  }

  // roquettes (stock consommable, lance-roquettes natif au vaisseau)
  if (!u.rockets || typeof u.rockets !== "object" || Array.isArray(u.rockets)) u.rockets = {};
  for (const id of Object.keys(ROCKET_TYPES)) {
    u.rockets[id] = Math.max(0, Math.floor(Number(u.rockets[id] || 0)));
  }
  if (!ROCKET_TYPES[String(u.rocketActive || "").toLowerCase()]) u.rocketActive = "r310";
  u.rocketAuto = u.rocketAuto === true;
  if (!ROCKET_TYPES[String(u.launcherActive || "").toLowerCase()]) u.launcherActive = "eco10";
  u.launcherAuto = u.launcherAuto === true;

  // boosters (stock + effets actifs avec expiration)
  u.boosters = normalizeBoostersState(u.boosters);

  // stats
  if (!u.stats || typeof u.stats !== "object") u.stats = {};
  u.stats.honor ??= 0;
  u.stats.exp ??= 0;
  u.stats.rankPoints ??= 0;
  u.stats.lifetimeKills ??= 0;
  u.stats.playtimeSec ??= 0;
  if (!u.stats.npcKills || typeof u.stats.npcKills !== "object" || Array.isArray(u.stats.npcKills)) u.stats.npcKills = {};
  if (Number(u.stats.npcKillBreakdownVersion || 0) < NPC_KILL_BREAKDOWN_VERSION) {
    u.stats.lifetimeKills = 0;
    u.stats.npcKills = {};
    u.stats.npcKillBreakdownVersion = NPC_KILL_BREAKDOWN_VERSION;
  }

  if (!u.drones || typeof u.drones !== "object") u.drones = {};
  if (!Array.isArray(u.drones.items)) u.drones.items = [];
  u.drones.items = u.drones.items.filter(drone => DRONE_TYPES[drone?.type]).map((drone, index) => {
    const definition = DRONE_TYPES[drone.type];
    const exp = Math.max(0, Number(drone.exp) || 0);
    const fit = drone.fit && typeof drone.fit === "object" ? drone.fit : {};
    const fits = drone.fits && typeof drone.fits === "object" ? drone.fits : {};
    const normalizedFit = (value) => ({
      equipment: normalizeArraySize(value?.equipment, definition.slots),
      ability: getDroneDesign(value?.ability)?.itemId || value?.ability || null,
    });
    const prevFitsByHangar = drone.fitsByHangar && typeof drone.fitsByHangar === "object" && !Array.isArray(drone.fitsByHangar)
      ? drone.fitsByHangar
      : null;
    return {
      id: String(drone.id || `drone_${u.id}_${index}`), type: drone.type, exp,
      level: getDroneLevel(exp),
      fits: { "1": normalizedFit(fits["1"] || fit), "2": normalizedFit(fits["2"] || {}) },
      fit: normalizedFit(fits[String(Number(u.hangars?.find(h => h?.active)?.activeConfig) === 2 ? 2 : 1)] || fit),
      ...(prevFitsByHangar ? { fitsByHangar: prevFitsByHangar } : {}),
      // Ancienne case Cosmétique globale : migrée dans chaque hangar + config
      // par ensureDroneFitsByHangar (puis supprimée).
      ...(getDroneCosmetic(drone.cosmetic) ? { cosmetic: getDroneCosmetic(drone.cosmetic).itemId } : {}),
    };
  });
  if (!Array.isArray(u.drones.formations)) u.drones.formations = [];
  u.drones.formations = [...new Set(u.drones.formations.filter(id => DRONE_FORMATIONS.some(formation => formation.id === id)))];
  if (!Array.isArray(u.drones.designs)) u.drones.designs = [];
  u.drones.designs = u.drones.designs
    .filter(design => typeof design === "string" || (design && typeof design === "object"))
    .map(design => typeof design === "string" ? design : structuredClone(design));
  // Les anciens designs stockes deviennent des CPU d'inventaire, une seule fois.
  u.drones.designs = u.drones.designs.filter(value => {
    const design = getDroneDesign(value);
    if (!design) return true;
    const amount = Math.max(1, Math.floor(Number(value?.quantity) || 1));
    u.inventory.counts[design.itemId] = Math.max(0, Number(u.inventory.counts[design.itemId]) || 0) + amount;
    return false;
  });
  if (!u.drones.formations.includes("standard")) u.drones.formations.unshift("standard");
  if (!u.drones.activeFormation || !u.drones.formations.includes(u.drones.activeFormation)) u.drones.activeFormation = "standard";
  u.drones.lastFormationChangeAt = Math.max(0, Number(u.drones.lastFormationChangeAt) || 0);
  for (const [type, count] of Object.entries(u.stats.npcKills)) {
    u.stats.npcKills[type] = Math.max(0, Math.floor(Number(count) || 0));
  }
  u.stats.lifetimeKills = Object.values(u.stats.npcKills).reduce((total, count) => total + Math.max(0, Number(count) || 0), 0);
  u.stats.rankPoints = calculateRankPoints(u.stats);
  // Tirages quotidiens de modules (remis à zéro à chaque jour calendaire).
  u.stats.moduleDailyRolls = normalizeModuleDailyRolls(u.stats.moduleDailyRolls);

  // P.E.T : possédé une seule fois (unique comme un vaisseau).
  // XP officielle : 5 % de l'XP du vaisseau, niveaux 0 → 20.
  if (!u.pet || typeof u.pet !== "object" || Array.isArray(u.pet)) u.pet = {};
  if (Number(u.inventory?.counts?.["pet_niveau1"] || 0) > 0) u.pet.owned = true;
  if (u.pet.owned === true) {
    if (!u.pet.id) u.pet.id = "niveau1";
    // Pseudo du REX (défaut "REX", renommable en boutique/compte).
    u.pet.pseudo = normalizePetPseudo(u.pet.pseudo, PET_DEFAULT_PSEUDO);
    // Firme du REX : celle du pilote à l'achat, sinon héritage du compte.
    if (typeof u.pet.faction !== "string" || !u.pet.faction) u.pet.faction = normalizeFactionId(u.faction);
    else u.pet.faction = normalizeFactionId(u.pet.faction, normalizeFactionId(u.faction));
    const exp = Math.max(0, Number(u.pet.exp) || 0);
    u.pet.exp = exp;
    u.pet.level = getPetLevel(exp);
    // État en jeu : actif ou non (bouton play/stop), mode passif/combat.
    u.pet.active = u.pet.active === true;
    u.pet.mode = normalizePetMode(u.pet.mode);
    // Gear actif unique (sélecteur fenêtre P.E.T, null = aucun).
    if (typeof u.pet.activeGear !== "string" || !u.pet.activeGear) u.pet.activeGear = null;
    // Cooldowns des gears (timestamps Date.now) : survivent au refresh.
    const gcd = u.pet.gearCds && typeof u.pet.gearCds === "object" ? u.pet.gearCds : {};
    u.pet.gearCds = {
      tra: Math.max(0, Number(gcd.tra) || 0),
      fs: Math.max(0, Number(gcd.fs) || 0),
      hpl: Math.max(0, Number(gcd.hpl) || 0),
      bc: Math.max(0, Number(gcd.bc) || 0),
      bh: Math.max(0, Number(gcd.bh) || 0),
      kk: Math.max(0, Number(gcd.kk) || 0),
    };
    // Les sessions à durée (trader, lien, bouées) ne survivent pas au refresh.
    // Le kamikaze (course à durée) ne persiste pas non plus comme gear actif.
    if (["tra", "hpl", "bc", "bh", "kk"].includes(String(u.pet.activeGear || "").toLowerCase())) {
      u.pet.activeGear = null;
    }
    // Carburant : persisté (jamais réinitialisé). Le REX consomme 1 / 2 s
    // +1 par gear actif ; les one-shot (kamikaze / sacrifice) coûtent 3.
    u.pet.fuelMax = PET_FUEL_MAX;
    const savedFuel = Number(u.pet.fuel);
    u.pet.fuel = Number.isFinite(savedFuel)
      ? Math.max(0, Math.min(PET_FUEL_MAX, Math.floor(savedFuel)))
      : PET_FUEL_MAX;
    // Panne sèche persistée : le REX ne reste jamais "actif" sans carburant.
    if (!(u.pet.fuel > 0)) u.pet.active = false;
    // Position persistée du REX (refresh : reprend où il était sur la même map).
    const petX = Number(u.pet.x), petY = Number(u.pet.y);
    u.pet.x = Number.isFinite(petX) ? petX : null;
    u.pet.y = Number.isFinite(petY) ? petY : null;
    u.pet.map = typeof u.pet.map === "string" && u.pet.map ? u.pet.map : null;
    // Coque+ : 10 achats max, +10 000 HP définitifs chacun (persisté).
    u.pet.hullUpgrades = Math.max(0, Math.min(PET_HULL_MAX_BUYS, Math.floor(Number(u.pet.hullUpgrades) || 0)));
    // Le plafond HP est appliqué après la migration des fits et hangars :
    // le borner ici à la coque de base annulerait les réparations avec bonus.
    // Bouclier : null = plein (le max dépend de l'équipement du hangar actif).
    if (u.pet.sh != null && !Number.isFinite(Number(u.pet.sh))) u.pet.sh = null;
    if (u.pet.sh != null && Number.isFinite(Number(u.pet.sh))) u.pet.sh = Math.max(0, Math.floor(Number(u.pet.sh)));
    if (!u.pet.fits || typeof u.pet.fits !== "object") {
      // Migration : l'ancien fit unique ({equipment}) part sur la config 1.
      const legacyFit = u.pet.fit && typeof u.pet.fit === "object" ? u.pet.fit : {};
      u.pet.fits = { 1: normalizePetFitValue(legacyFit, u.pet.level), 2: normalizePetFitValue({}, u.pet.level) };
    } else {
      u.pet.fits = { 1: normalizePetFitValue(u.pet.fits["1"], u.pet.level), 2: normalizePetFitValue(u.pet.fits["2"], u.pet.level) };
    }
    if (!u.pet.fit || typeof u.pet.fit !== "object") u.pet.fit = normalizePetFitValue(u.pet.fits["1"], u.pet.level);
  }

  u.quests = normalizeQuestState(u.quests);
  // Titres affichables (fenêtre Titre, visibles par tous en multi).
  try { u.titles = normalizeTitlesState(u.titles, u); } catch { u.titles = { unlocked: ["recrue"], activeId: "recrue", show: true }; }
  // Rattrapage du reequilibrage 2026 : les quetes terminees avant la mise a jour
  // n'ont verse que les anciens montants. On verse la difference positive, une
  // seule fois. Les differences negatives ne sont JAMAIS retirees (pas de
  // sanction retroactive : seul le plafond d'honneur de 5 contrats trophées
  // affiche moins qu'avant, et ces contrats sont quasi inatteignables).
  const honorAlreadyBackfilled = Number(u.stats.questHonorVersion || 0) >= QUEST_HONOR_VERSION;
  if (Number(u.stats.questRewardVersion || 0) < QUEST_REWARD_VERSION) {
    const rebalanced = new Set(u.quests.completed);
    for (const quest of QUEST_DEFINITIONS) {
      if (!rebalanced.has(quest.id)) continue;
      const baseline = QUEST_REWARD_BASELINE_2026[quest.id];
      if (!baseline) continue;
      const creditDiff = Math.max(0, Math.floor(Number(quest.reward?.credits) || 0) - Math.max(0, Math.floor(Number(baseline[0]) || 0)));
      const expDiff = Math.max(0, getQuestExperienceReward(quest) - Math.max(0, Math.floor(Number(baseline[1]) || 0)));
      if (creditDiff > 0) u.credits = Math.max(0, Math.floor(Number(u.credits) || 0)) + creditDiff;
      if (expDiff > 0) u.stats.exp = Math.max(0, Math.floor(Number(u.stats.exp) || 0)) + expDiff;
      // Honneur : uniquement si le rattrapage honneur avait deja eu lieu avec les
      // anciens montants (sinon le bloc ci-dessous verse deja les nouveaux).
      if (honorAlreadyBackfilled) {
        const honorDiff = Math.max(0, getQuestHonorReward(quest) - Math.max(0, Math.floor(Number(baseline[2]) || 0)));
        if (honorDiff > 0) u.stats.honor = Math.max(0, Math.floor(Number(u.stats.honor) || 0)) + honorDiff;
      }
    }
    u.stats.rankPoints = calculateRankPoints(u.stats);
    u.stats.questRewardVersion = QUEST_REWARD_VERSION;
  }
  if (Number(u.stats.questHonorVersion || 0) < QUEST_HONOR_VERSION) {
    const completed = new Set(u.quests.completed);
    u.stats.honor += QUEST_DEFINITIONS
      .filter(quest => completed.has(quest.id))
      .reduce((total, quest) => total + getQuestHonorReward(quest), 0);
    u.stats.questHonorVersion = QUEST_HONOR_VERSION;
    u.stats.rankPoints = calculateRankPoints(u.stats);
  }

  // inventory
  if (!u.inventory || typeof u.inventory !== "object") u.inventory = {};

  // counts = { [itemId]: number }
  if (!u.inventory.counts || typeof u.inventory.counts !== "object") u.inventory.counts = {};

  // Matériaux persistants récupérés en jeu.
  if (!u.inventory.resources || typeof u.inventory.resources !== "object" || Array.isArray(u.inventory.resources)) {
    u.inventory.resources = {};
  }
  for (const [resourceId, quantity] of Object.entries(u.inventory.resources)) {
    const normalized = Math.max(0, Math.floor(Number(quantity) || 0));
    if (normalized > 0) u.inventory.resources[resourceId] = normalized;
    else delete u.inventory.resources[resourceId];
  }

  // Skylab : production de ressources, améliorations, transport.
  u.skylab = normalizeSkylabState(u.skylab);

  // Pilotage : points, talents dépensés, disques de log, resets.
  u.pilotSkills = normalizePilotSkills(u.pilotSkills);
  u.pilotSkills.disks = Math.max(0, Math.floor(Number(u.pilotSkills.disks) || 0));

  // Enchères : lots en cours + historique.
  // Normalisation EN PLACE (même objet conservé) : le tick des enchères
  // garde une référence sur u.auction pendant tout le règlement, et chaque
  // gain (buyItem) repasse par ici. Remplacer l'objet détacherait le tick :
  // lots jamais retirés -> gains en boucle, mises jamais réinitialisées,
  // historique perdu.
  if (!u.auction || typeof u.auction !== "object") {
    u.auction = normalizeAuctionState(u.auction);
  } else {
    const normAuc = normalizeAuctionState(u.auction);
    u.auction.v = normAuc.v;
    u.auction.lots = normAuc.lots;
    u.auction.history = normAuc.history;
  }

  // modules roulette (instances uniques)
  if (!Array.isArray(u.inventory.shipModules)) u.inventory.shipModules = [];
  if (!Array.isArray(u.inventory.moduleRollHistory)) {
    u.inventory.moduleRollHistory = u.inventory.shipModules.map(module => ({ ...module }));
  }

  // migration ancienne: inventory.modules array
  if (!Array.isArray(u.inventory.modules)) u.inventory.modules = [];
  for (const itemId of u.inventory.modules) {
    if (!itemId) continue;
    if (typeof u.inventory.counts[itemId] !== "number") u.inventory.counts[itemId] = 1;
  }

  // ships: normalise en array
  if (Array.isArray(u.inventory.ships)) {
    // ok
  } else if (u.inventory.ships && typeof u.inventory.ships === "object") {
    u.inventory.ships = Object.keys(u.inventory.ships).filter((k) => u.inventory.ships[k]);
  } else {
    u.inventory.ships = [];
  }

  // ship actif
  if (!u.ship) u.ship = STARTER_SHIP_ID;

  // designs de vaisseaux (variantes cosmétiques possédées, sans hangar)
  if (!Array.isArray(u.inventory.shipDesigns)) u.inventory.shipDesigns = [];
  u.inventory.shipDesigns = [...new Set(u.inventory.shipDesigns.map(String).filter(Boolean))];
  // designs P.E.T (cosmétiques possédés)
  if (!Array.isArray(u.inventory.petDesigns)) u.inventory.petDesigns = [];
  u.inventory.petDesigns = [...new Set(u.inventory.petDesigns.map(String).filter(Boolean))];

  // starter ship toujours owned
  if (!u.inventory.ships.includes(STARTER_SHIP_ID)) u.inventory.ships.push(STARTER_SHIP_ID);

  // hangars
  if (!Array.isArray(u.hangars)) u.hangars = [];

  // 1 hangar par vaisseau de base possédé (un design ne crée pas de hangar :
  // il s'applique sur le hangar du vaisseau de base).
  const canonicalBaseOf = (sid) => {
    const id = String(sid || "");
    const pack = getShipPackById(id);
    const canonical = pack?.id || id;
    return getShipDesignBaseId(canonical) || canonical;
  };
  for (const shipId of u.inventory.ships) {
    const baseOf = canonicalBaseOf(shipId);
    const already = u.hangars.some((h) => h && canonicalBaseOf(h.shipId) === baseOf);
    if (!already) u.hangars.push(makeHangar(baseOf, false, u.faction));
  }

  if (!u.hangars.length) {
    u.hangars.push(makeHangar(STARTER_SHIP_ID, true, u.faction));
  }

  // actif cohérent avec u.ship
  let activeHangar = u.hangars.find((h) => h && canonicalBaseOf(h.shipId) === canonicalBaseOf(u.ship)) || null;
  if (!activeHangar) {
    u.ship = u.hangars[0].shipId || STARTER_SHIP_ID;
    activeHangar = u.hangars[0];
  }
  for (const h of u.hangars) h.active = h === activeHangar;
  if (activeHangar?.shipId) u.ship = activeHangar.shipId;

  // FIT loadout (par vaisseau)
  for (const h of u.hangars) {
    if (!h) continue;

    const shipId = h.shipId || u.ship || STARTER_SHIP_ID;
    const slots = getShipSlots(shipId);

    // init
    if (!h.fit || typeof h.fit !== "object") {
      h.fit = {
        lasers: Array(slots.lasers).fill(null),
        gens: Array(slots.gens).fill(null),
        extras: Array(slots.extras).fill(null),
        particle: Array(slots.particle).fill(null),
        shipMods: Array(slots.shipMods).fill(null),
      };
    }

    // normalize arrays size selon le ship
    const fitSlots = fitSlotsWithExtras(slots, h.fit.extras);
    h.fit.lasers = normalizeArraySize(h.fit.lasers, fitSlots.lasers, null);
    h.fit.gens = normalizeArraySize(h.fit.gens, fitSlots.gens, null);
    h.fit.extras = normalizeArraySize(h.fit.extras, fitSlots.extras, null);
    h.fit.particle = normalizeArraySize(h.fit.particle, slots.particle, null);
    h.fit.shipMods = normalizeArraySize(h.fit.shipMods, slots.shipMods, null);

    // migration: lastPos/lastMap
    if (h.lastPos === undefined) h.lastPos = null;
    if (h.lastMap === undefined) h.lastMap = null;

    // ✅ Configurations 1 / 2 par hangar
    h.activeConfig = getHangarActiveConfigNo(h);

    const cfg1 = normalizeFitForShip(shipId, h.fits?.["1"] || h.fit || makeEmptyFit(shipId));
    const cfg2 = normalizeFitForShip(shipId, h.fits?.["2"] || makeEmptyFit(shipId));

    h.fits = {
      "1": cfg1,
      "2": cfg2,
    };

    // compat : h.fit pointe toujours vers la config active
    h.fit = h.fits[String(h.activeConfig)];
  }

  // Contrôles téléphone (joysticks + boutons d'action), voir savePhoneControls.
  u.phoneControls = normalizePhoneControls(u.phoneControls);
  if (!u.phoneControls) delete u.phoneControls;
  // Réglages manette (boutons assignés), voir saveGamepadSettings.
  if (u.gamepad) u.gamepad = normalizeGamepadSettings(u.gamepad);

  // Presets d'équipement (persistés dans le compte) + migration legacy.
  u.fitPresets = normalizeFitPresets(u.fitPresets);
  try { if (migrateLegacyFitPresets(u)) u.fitPresets = normalizeFitPresets(u.fitPresets); } catch {}

  // Migration doublon starter (legacy "PhoenixBleu" vs "phoenix_bleu") :
  // ids normalisés au canonique + hangars dédupliqués par base.
  normalizeStarterShipIds(u);

  // ✅ Drones : équipement exclusif par hangar (migration legacy -> actif uniquement)
  ensureDroneFitsByHangar(u);

  // ✅ P.E.T : même exclusivité par hangar (vaisseau) + config 1/2.
  ensurePetFitsByHangar(u);

  // Items retirés du jeu : purge des vieilles sauvegardes.
  purgeRemovedItemIds(u);

  if (u.pet?.owned === true) {
    const { hpMax } = getPetVitalLimits(u.pet, u);
    u.pet.hp = Number.isFinite(Number(u.pet.hp))
      ? Math.max(0, Math.min(hpMax, Math.floor(Number(u.pet.hp)))) : hpMax;
  }

  return u;
}

function clampFitToSlots(shipId, fit) {
  const slots = fitSlotsWithExtras(getShipSlots(shipId), fit?.extras);

  const normArr = (arr, n) =>
    (Array.isArray(arr) ? arr.slice(0, n) : [])
      .concat(Array(n).fill(null))
      .slice(0, n);

  return {
    lasers: normArr(fit?.lasers, slots.lasers),
    gens: normArr(fit?.gens, slots.gens),
    extras: normArr(fit?.extras, slots.extras),
    particle: normArr(fit?.particle, slots.particle),
    shipMods: normArr(fit?.shipMods, slots.shipMods || FIT_SLOTS.shipMods),
  };
}

function computeCombatFromFit(fit) {
  let dmg = 0;
  let bonusSpeed = 0;
  let bonusShield = 0;
  let bonusAbsorb = 0;

  const addModule = (itemId) => {
    if (!itemId) return;
    const it = findCatalogItem(itemId);
    if (!it?.module) return;
    // Équipement P.E.T uniquement : ignoré sur le vaisseau.
    if (it.petOnly) return;

    const t = it.module.type;
    const lvMult = upgradeMult(itemId);
    if (t === "laser") dmg += Number(it.module.damage || 0) * lvMult;
    if (t === "speed") bonusSpeed += Number(it.module.bonusSpeed || 0) * lvMult;
    if (t === "shield") {
      bonusShield += Number(it.module.bonusShield || 0) * lvMult;
      bonusAbsorb = Math.max(bonusAbsorb, Number(it.module.absorbPct || 0));
    }
  };

  for (const id of fit.lasers) addModule(id);
  for (const id of fit.gens) addModule(id);
  // extras: pas de stats pour l'instant

  return { dmg, bonusSpeed, bonusShield, bonusAbsorb };
}

function petShieldCapacity(user) {
  if (user?.pet?.owned !== true) return 0;
  return getPetVitalLimits(user.pet, user).shMax;
}

export function saveUser(user, options = {}) {  user.schemaVersion = STORAGE_SCHEMA_VERSION;
  user.updatedAt = Date.now();
  user.revision = Math.max(0, Math.floor(Number(user.revision) || 0)) + 1;
  const users = readUsers();
  const idx = users.findIndex((x) => x?.id === user.id);
  const pilotDisksOnly = options.source === "pilot-disks";
  if (!pilotDisksOnly) {
    const previousPetMax = Number.isFinite(Number(options.previousPetShieldMax))
      ? Math.max(0, Number(options.previousPetShieldMax))
      : petShieldCapacity(users[idx]);
    const nextPetMax = petShieldCapacity(user);
    if (user.pet?.owned === true && previousPetMax !== nextPetMax) {
      user.pet.sh = resizeShield({ sh: user.pet.sh ?? previousPetMax, shMax: previousPetMax }, nextPetMax).sh;
    }
  }
  if (idx >= 0) users[idx] = user;
  else users.push(user);
  writeUsers(users, { pilotDisksOnly, durable: options.durable === true });
  if (options.notify !== false && typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent("orbit:user-updated", {
      detail: { userId: user.id, revision: user.revision, source: options.source || "account" },
    }));
  }
}

function incCount(u, itemId, delta = 1) {
  u.inventory ??= {};
  u.inventory.counts ??= {};
  const cur = Number(u.inventory.counts[itemId] || 0);
  u.inventory.counts[itemId] = Math.max(0, cur + Number(delta || 0));
}

function getOwnedCount(u, itemId) {
  const n = Number(u?.inventory?.counts?.[itemId] || 0);
  return Number.isFinite(n) ? n : 0;
}

// ------------------------------------------------------------
// ✅ HANGAR "ACTIF" ROBUSTE
// source de vérité = u.ship (pas seulement h.active)
// ------------------------------------------------------------
function getActiveHangar(u) {
  const hs = Array.isArray(u?.hangars) ? u.hangars : [];
  if (!hs.length) return null;

  // ✅ prioritaire: ship sélectionné
  const byShip = hs.find((h) => String(h?.shipId || "") === String(u.ship || ""));
  if (byShip) return byShip;

  // fallback: flag active
  const byActive = hs.find((h) => h?.active);
  if (byActive) return byActive;

  // fallback final
  return hs[0] || null;
}

// ---------------------------
// Exports demandés
// ---------------------------
export function register({ pseudo, email, password, faction }) {
  if (!LOCAL_ACCOUNT_TEST_ONLY) return { ok: false, error: "Le serveur est obligatoire." };
  pseudo = String(pseudo || "").trim();
  email = String(email || "").trim().toLowerCase();
  password = String(password || "");
  const requestedFaction = String(faction || "").trim().toLowerCase();

  if (!pseudo || !email || !password) return { ok: false, error: "Champs manquants." };
  if (!requestedFaction || normalizeFactionId(requestedFaction, null) === null) {
    return { ok: false, error: "Choisis une firme valide." };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(email)) return { ok: false, error: "Adresse email invalide." };
  if (password.length < 10) return { ok: false, error: "Mot de passe trop court (10 caractères minimum)." };

  const users = readUsers();
  const keyP = norm(pseudo);
  const keyE = norm(email);

  const exists = users.some((u) => norm(u?.pseudo) === keyP || norm(u?.email) === keyE);
  if (exists) return { ok: false, error: "Pseudo ou email déjà utilisé." };

  const user = ensureUserShape({
    id: uuid(),
    pseudo,
    email,
    password: createPasswordHash(password),
    faction: requestedFaction,
    createdAt: Date.now(),
    credits: STARTER_CREDITS,
    ammo: defaultAmmo(),
    rockets: { r310: 10 },
    ship: STARTER_SHIP_ID,
    inventory: { modules: [], ships: [STARTER_SHIP_ID], counts: {} },
    hangars: [makeHangar(STARTER_SHIP_ID, true, requestedFaction)],
    stats: { honor: 0, exp: 0, rankPoints: 0, lifetimeKills: 0 },
  });

  users.push(user);
  writeUsers(users);

  writeCurrent({ id: user.id, pseudo: user.pseudo, email: user.email });
  return { ok: true, user: { id: user.id, pseudo: user.pseudo, email: user.email, faction: user.faction } };
}

export function login(pseudoOrEmail, password) {
  if (!LOCAL_ACCOUNT_TEST_ONLY) return { ok: false, error: "Le serveur est obligatoire." };
  const users = readUsers();
  const key = norm(pseudoOrEmail);
  const pass = String(password || "");

  const u0 = users.find((u) => norm(u?.pseudo) === key || norm(u?.email) === key);
  if (!u0) return { ok: false, error: "Compte introuvable." };
  if (!verifyPassword(u0.password, pass)) return { ok: false, error: "Mot de passe incorrect." };

  const u = ensureUserShape(u0);
  // Migration clair -> hash au premier login réussi.
  if (!isPasswordHash(u0.password)) u.password = createPasswordHash(pass);
  saveUser(u);

  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  return { ok: true, user: { id: u.id, pseudo: u.pseudo, email: u.email } };
}

let logoutPending = false;
export function isLogoutPending() { return logoutPending; }

export async function logout() {
  if (logoutPending) return { ok: false, error: "Déconnexion déjà en cours." };
  logoutPending = true;
  try {
    prepareCurrentUserMutation();
    // Dernier mot aux titres secrets (« Rage quit ») avant la sauvegarde finale.
    try { window.dispatchEvent(new CustomEvent("orbit:before-logout")); } catch {}
    if (netActive()) {
      const userId = netCurrent()?.id;
      let confirmed = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        const saved = await flushNetUser();
        if (!netActive() || netCurrent()?.id !== userId) {
          return { ok: false, error: "La session a changé pendant la sauvegarde." };
        }
        if (!saved?.ok && !saved?.stale) {
          return { ok: false, error: "Sauvegarde non confirmée. Réessaie de te déconnecter quand la connexion revient." };
        }
        // Des gains peuvent arriver pendant la requête : confirmer également
        // ce dernier état avant d'effacer le cache et de révoquer la session.
        if (saved?.ok) {
          confirmed = true;
          if (attempt === 0) {
            prepareCurrentUserMutation();
            if (netHasPendingSave()) continue;
          }
          break;
        }
      }
      if (!confirmed) {
        return { ok: false, error: "La sauvegarde est encore en attente. Réessaie dans quelques instants." };
      }
    }
    writeCurrent(null);
    return { ok: true };
  } finally {
    logoutPending = false;
  }
}

export function updateCurrentUserEmail(email, currentPassword) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };

  const nextEmail = String(email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(nextEmail)) {
    return { ok: false, error: "Adresse email invalide." };
  }
  if (!verifyPassword(u.password, String(currentPassword || ""))) {
    return { ok: false, error: "Mot de passe actuel incorrect." };
  }

  const duplicate = readUsers().some((candidate) => candidate?.id !== u.id && norm(candidate?.email) === norm(nextEmail));
  if (duplicate) return { ok: false, error: "Cette adresse email est déjà liée à un compte." };

  u.email = nextEmail;
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  return { ok: true, user: { id: u.id, pseudo: u.pseudo, email: u.email } };
}

export function updateCurrentUserPseudo(pseudo, currentPassword) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };

  const nextPseudo = String(pseudo || "").trim();
  if (nextPseudo.length < 3 || nextPseudo.length > 32) {
    return { ok: false, error: "Le pseudo doit contenir entre 3 et 32 caractères." };
  }
  if (!/^[\p{L}\p{N}_ -]+$/u.test(nextPseudo)) {
    return { ok: false, error: "Le pseudo contient des caractères non autorisés." };
  }
  if (!verifyPassword(u.password, String(currentPassword || ""))) {
    return { ok: false, error: "Mot de passe actuel incorrect." };
  }

  const duplicate = readUsers().some(candidate => candidate?.id !== u.id && norm(candidate?.pseudo) === norm(nextPseudo));
  if (duplicate) return { ok: false, error: "Ce pseudo est déjà utilisé." };

  u.pseudo = nextPseudo;
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  localStorage.setItem("orbit_sync", String(Date.now()));
  return { ok: true, user: u };
}

export const PET_PSEUDO_CHANGE_CREDIT_COST = 1000000;

export function updateCurrentUserPetPseudo(pseudo, { free = false } = {}) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  if (u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
  const nextPseudo = String(pseudo || "").trim();
  if (nextPseudo.length < 3 || nextPseudo.length > 32) {
    return { ok: false, error: "Le pseudo du P.E.T doit contenir entre 3 et 32 caractères." };
  }
  if (!/^[\p{L}\p{N}_ -]+$/u.test(nextPseudo)) {
    return { ok: false, error: "Le pseudo du P.E.T contient des caractères non autorisés." };
  }
  if (!free) {
    if (Number(u.credits || 0) < PET_PSEUDO_CHANGE_CREDIT_COST) {
      return { ok: false, error: "Il faut 1 000 000 crédits pour renommer le P.E.T." };
    }
    u.credits = Math.max(0, Math.floor(Number(u.credits || 0) - PET_PSEUDO_CHANGE_CREDIT_COST));
  }
  u.pet.pseudo = nextPseudo;
  saveUser(u);
  localStorage.setItem("orbit_sync", String(Date.now()));
  return { ok: true, user: u, creditsSpent: free ? 0 : PET_PSEUDO_CHANGE_CREDIT_COST };
}

export function changeCurrentUserPassword(currentPassword, newPassword) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  if (!verifyPassword(u.password, String(currentPassword || ""))) {
    return { ok: false, error: "Mot de passe actuel incorrect." };
  }

  const nextPassword = String(newPassword || "");
  if (nextPassword.length < 10) return { ok: false, error: "Le nouveau mot de passe doit contenir au moins 10 caractères." };
  if (verifyPassword(u.password, nextPassword)) return { ok: false, error: "Choisis un mot de passe différent de l'ancien." };

  u.password = createPasswordHash(nextPassword);
  saveUser(u);
  return { ok: true };
}

export const FACTION_CHANGE_CREDIT_COST = 50000000;

export function changeCurrentUserFaction(nextFaction) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };

  const factionId = normalizeFactionId(nextFaction, null);
  if (!factionId) return { ok: false, error: "Firme invalide." };
  if (factionId === u.faction) return { ok: false, error: "Tu appartiens déjà à cette firme." };
  if (Number(u.credits || 0) < FACTION_CHANGE_CREDIT_COST) {
    return { ok: false, error: "Il faut 50 000 000 crédits pour changer de firme." };
  }

  const honorBefore = Number(u.stats?.honor || 0);
  const honorLost = honorBefore > 0 ? Math.ceil(honorBefore * 0.5) : 0;
  u.credits = Math.max(0, Math.floor(Number(u.credits || 0) - FACTION_CHANGE_CREDIT_COST));
  u.stats.honor = honorBefore - honorLost;
  u.stats.rankPoints = calculateRankPoints(u.stats);
  u.faction = factionId;
  // Transfert : toutes les quêtes en cours sont annulées.
  if (u.quests && typeof u.quests === "object") {
    const qs = normalizeQuestState(u.quests);
    if (!qs.abandoned || typeof qs.abandoned !== "object") qs.abandoned = {};
    for (const id of Object.keys(qs.active || {})) qs.abandoned[id] = 1;
    qs.active = {};
    if (qs.forge?.status === "active") qs.forge.status = "abandoned";
    u.quests = qs;
  }
  // Le REX suit la firme du pilote (comme le vaisseau).
  if (u.pet?.owned === true) u.pet.faction = factionId;
  const destinationFaction = getFaction(factionId);
  const baseSpawn = getFactionBaseSpawn(factionId);
  const activeHangar = getActiveHangar(u);
  if (activeHangar) {
    activeHangar.lastMap = `${destinationFaction.sector}-1`;
    activeHangar.lastPos = null;
  }
  saveUser(u);
  try { sessionStorage.setItem("orbit_faction_transfer", JSON.stringify({ faction: factionId, map: `${destinationFaction.sector}-1`, fallback: baseSpawn })); } catch {}
  localStorage.setItem("orbit_sync", String(Date.now()));
  return { ok: true, user: u, faction: destinationFaction, creditsSpent: FACTION_CHANGE_CREDIT_COST, honorLost };
}

export function getCurrentUser() {
  const cur = readCurrent();
  if (!cur?.id) return null;
  return { id: cur.id, pseudo: cur.pseudo, email: cur.email };
}

export function getCurrentUserFull() {
  const cur = readCurrent();
  if (!cur?.id) return null;

  const users = readUsers();
  const u0 = users.find((u) => u?.id === cur.id) || null;
  if (!u0) {
    writeCurrent(null);
    return null;
  }

  // Une lecture de compte doit rester une opération sans écriture. Auparavant,
  // chaque appel réécrivait l'intégralité de `orbit_users`, ce qui bloquait le
  // thread principal dès que le profil devenait volumineux (inventaire, drones,
  // quêtes...). La migration n'est persistée que lorsqu'elle est réellement
  // nécessaire.
  const needsMigration = Number(u0.schemaVersion || 0) !== STORAGE_SCHEMA_VERSION;
  // ensureUserShape coute ~2 ms sur un gros compte (hangars x drones x fits)
  // et cette lecture est appelee par l'UI a chaque frame : meme objet, meme
  // revision -> deja normalise. Toute sauvegarde/adoption change la revision.
  // Renormalisation complete au moins 1x/s pour les regles liees au temps
  // (boosters expires, titres) et les mutations directes sans sauvegarde.
  // (Cache porte par la fonction : disponible meme pendant l'import du module.)
  const shapedUser = (getCurrentUserFull.shaped ||= { ref: null, revision: NaN, at: 0 });
  const now = Date.now();
  const fresh = !needsMigration && shapedUser.ref === u0 && shapedUser.revision === u0.revision
    && now - shapedUser.at < 1000;
  const u = fresh ? u0 : ensureUserShape(u0);
  if (!fresh) { shapedUser.ref = u; shapedUser.revision = u.revision; shapedUser.at = now; }
  if (needsMigration) saveUser(u);

  if (cur.pseudo !== u.pseudo || cur.email !== u.email) {
    writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  }
  return u;
}

let preparingMutation = false;
export function prepareCurrentUserMutation(options = {}) {
  if (preparingMutation || typeof window === "undefined" || typeof CustomEvent === "undefined") return;
  preparingMutation = true;
  try {
    window.dispatchEvent(new CustomEvent("orbit:account-before-mutation", { detail: options }));
  } finally {
    preparingMutation = false;
  }
}

export function getCurrentUserForMutation() {
  // Achats, ventes, équipements et transferts doivent partir du dernier état
  // joué, même si l'autosave de combat n'a pas encore eu lieu.
  prepareCurrentUserMutation();
  return getCurrentUserFull();
}

// --- Titres affichables (fenêtre Titre) ---
export function unlockCurrentUserTitle(titleId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const def = getTitleById(titleId);
  if (!def) return { ok: false, error: "Titre inconnu." };
  u.titles = normalizeTitlesState(u.titles, u);
  if (!u.titles.unlocked.includes(def.id)) u.titles.unlocked.push(def.id);
  u.titles = normalizeTitlesState(u.titles, u);
  saveUser(u);
  return { ok: true, user: u, title: def };
}

export function setCurrentUserTitle(titleId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  u.titles = normalizeTitlesState(u.titles, u);
  if (!u.titles.unlocked.includes(String(titleId))) return { ok: false, error: "Titre non débloqué." };
  u.titles.activeId = String(titleId);
  u.titles = normalizeTitlesState(u.titles, u);
  saveUser(u);
  return { ok: true, user: u };
}

export function setCurrentUserTitleVisible(show) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  u.titles = normalizeTitlesState(u.titles, u);
  u.titles.show = show !== false;
  saveUser(u);
  return { ok: true, user: u };
}

export function refreshCurrentUserTitles() {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false };
  const beforeIds = new Set(Array.isArray(u.titles?.unlocked) ? u.titles.unlocked.map(String) : []);
  u.titles = normalizeTitlesState(u.titles, u);
  if (u.titles.unlocked.length !== beforeIds.size) {
    saveUser(u);
    // Titres gagnés en jouant (kills, temps de jeu, morts...) : notifiés
    // par SECRET_TITLES.js (toast + son).
    const gained = u.titles.unlocked.filter(id => !beforeIds.has(String(id)));
    if (gained.length) {
      try { window.dispatchEvent(new CustomEvent("orbit:titles-unlocked", { detail: { ids: gained } })); } catch {}
    }
  }
  return { ok: true, user: u };
}

export function updateCurrentUserProgress(patch = {}, options = {}) {
  // Les sauvegardes complètes du moteur portent les crédits. Les changements
  // ponctuels (sélection du dock, par exemple) doivent d'abord conserver ses
  // stocks et son P.E.T, sans faire réentrer la sauvegarde complète.
  if (patch.credits == null) prepareCurrentUserMutation();
  const u = getCurrentUserFull();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };

  if (patch.credits != null) u.credits = Number(patch.credits || 0);
  // Récompense de fin de GG en attente (ORBIT_ENGINE grantGalaxyGateCompletionReward).
  if (Object.hasOwn(patch, "ggPendingReward")) {
    if (patch.ggPendingReward && typeof patch.ggPendingReward === "object") u.ggPendingReward = patch.ggPendingReward;
    else delete u.ggPendingReward;
  }
  if (patch.battlepass && typeof patch.battlepass === "object") {
    u.battlepass = mergeBattlepassProgress(patch.battlepass, u.battlepass);
  }
  if (patch.ship != null) u.ship = String(patch.ship || STARTER_SHIP_ID);

  if (patch.ammo && typeof patch.ammo === "object") {
    u.ammo ??= defaultAmmo();
    u.ammo.x1 = Infinity;
    if (patch.ammo.x2 != null) u.ammo.x2 = Math.max(0, Number(patch.ammo.x2 || 0));
    if (patch.ammo.x3 != null) u.ammo.x3 = Math.max(0, Number(patch.ammo.x3 || 0));
    if (patch.ammo.x4 != null) u.ammo.x4 = Math.max(0, Number(patch.ammo.x4 || 0));
    if (patch.ammo.x6 != null) u.ammo.x6 = Math.max(0, Number(patch.ammo.x6 || 0));
    if (patch.ammo.sab != null) u.ammo.sab = Math.max(0, Number(patch.ammo.sab || 0));
    for (const k of ["rcb", "cbo", "job", "rb", "pib", "idb", "vb", "emaa", "sbl", "abl", "tent", "ice", "xbl"]) {
      if (patch.ammo[k] != null) u.ammo[k] = Math.max(0, Number(patch.ammo[k] || 0));
    }
  }
  // Sélection munition du dock rapide (miroir de rocketActive).
  // Acceptée via patch.ammoActive ou patch.ammo.active (compat).
  {
    const VALID_ACTIVE_AMMO = ["x1", "x2", "x3", "x4", "x6", "sab", "rcb", "cbo", "job", "rb", "pib", "idb", "vb", "emaa", "sbl", "abl", "tent", "ice", "xbl"];
    const rawAmmoActive = patch.ammoActive ?? patch.ammo?.active;
    if (rawAmmoActive != null) {
      const key = String(rawAmmoActive).toLowerCase();
      if (VALID_ACTIVE_AMMO.includes(key)) {
        u.ammo ??= defaultAmmo();
        u.ammoActive = key;
        u.ammo.active = key;
      }
    }
    // Sans stock, retombe sur x1.
    if (u.ammoActive && u.ammoActive !== "x1" && !(Number(u.ammo?.[u.ammoActive] || 0) > 0)) {
      u.ammoActive = "x1";
      if (u.ammo) u.ammo.active = "x1";
    }
  }

  if (patch.rockets && typeof patch.rockets === "object") {
    u.rockets ??= {};
    for (const [k, v] of Object.entries(patch.rockets)) {
      if (!ROCKET_TYPES[String(k).toLowerCase()]) continue;
      u.rockets[k] = Math.max(0, Math.floor(Number(v || 0)));
    }
  }
  if (patch.rocketActive != null && ROCKET_TYPES[String(patch.rocketActive).toLowerCase()]) {
    u.rocketActive = String(patch.rocketActive).toLowerCase();
  }
  if (patch.rocketAuto != null) u.rocketAuto = patch.rocketAuto === true;
  if (patch.launcherActive != null && ROCKET_TYPES[String(patch.launcherActive).toLowerCase()]) {
    u.launcherActive = String(patch.launcherActive).toLowerCase();
  }
  if (patch.launcherAuto != null) u.launcherAuto = patch.launcherAuto === true;

  if (patch.inventory?.resources && typeof patch.inventory.resources === "object" && !Array.isArray(patch.inventory.resources)) {
    u.inventory ||= {};
    const nextResources = Object.fromEntries(Object.entries(patch.inventory.resources)
      .map(([resourceId, quantity]) => [String(resourceId), Math.max(0, Math.floor(Number(quantity) || 0))])
      .filter(([, quantity]) => quantity > 0));
    // En place : le moteur et le cache réseau gardent une référence à cet
    // objet ; le remplacer à chaque autosave les détachait (stocks figés).
    const current = u.inventory.resources;
    if (current && typeof current === "object" && !Array.isArray(current)) {
      for (const key of Object.keys(current)) if (!Object.hasOwn(nextResources, key)) delete current[key];
      Object.assign(current, nextResources);
    } else {
      u.inventory.resources = nextResources;
    }
  }
  if (patch.drones && typeof patch.drones === "object") {
    // La sélection de formation (+ son horodatage de cooldown) vient du
    // STOCKAGE, jamais de la mémoire : setCurrentUserDroneFormation écrit
    // en direct, et l'autosave périodique d'un onglet périmé réécraserait
    // sinon le dernier choix (rollback formation). Le reste (XP des
    // drones, fits...) vient bien de la mémoire.
    const keepFormation = u.drones?.activeFormation;
    const keepChangedAt = u.drones?.lastFormationChangeAt;
    u.drones = structuredClone(patch.drones);
    if (keepFormation) u.drones.activeFormation = keepFormation;
    if (keepChangedAt != null) u.drones.lastFormationChangeAt = keepChangedAt;
  }
  if (patch.pet && typeof patch.pet === "object") u.pet = structuredClone(patch.pet);
  // Minerais chargés sur l'équipement : sans ça la sauvegarde périodique
  // ignore la consommation des tirs (seul le palier zéro persistait) et un
  // refresh restaure le stock.
  if (patch.upgrades && typeof patch.upgrades === "object" && !Array.isArray(patch.upgrades)) {
    u.upgrades = structuredClone(patch.upgrades);
  }
  if (patch.skylab && typeof patch.skylab === "object") u.skylab = normalizeSkylabState(patch.skylab);
  if (patch.auction && typeof patch.auction === "object") u.auction = normalizeAuctionState(patch.auction);

  if (patch.hangarState && typeof patch.hangarState === "object") {
    const requestedId = String(patch.hangarState.id || "");
    const hangar = requestedId
      ? (u.hangars || []).find(entry => String(entry?.id || "") === requestedId)
      : getActiveHangar(u);
    if (hangar) {
      const px = Number(patch.hangarState.x);
      const py = Number(patch.hangarState.y);
      if (Number.isFinite(px) && Number.isFinite(py)) hangar.lastPos = { x: px, y: py };
      if (patch.hangarState.mapId) hangar.lastMap = String(patch.hangarState.mapId).toLowerCase();
    }
  }

  if (patch.stats && typeof patch.stats === "object") {
    u.stats ??= {};
    if (patch.stats.honor != null) u.stats.honor = Number(patch.stats.honor || 0);
    if (patch.stats.exp != null) u.stats.exp = Number(patch.stats.exp || 0);
    if (patch.stats.rankPoints != null) u.stats.rankPoints = Number(patch.stats.rankPoints || 0);
    if (patch.stats.lifetimeKills != null) u.stats.lifetimeKills = Math.max(0, Math.floor(Number(patch.stats.lifetimeKills || 0)));
    // Compteur de morts (titres secrets) : ne redescend jamais.
    if (patch.stats.deaths != null) u.stats.deaths = Math.max(Math.floor(Number(u.stats.deaths) || 0), Math.floor(Number(patch.stats.deaths) || 0));
    if (patch.stats.radiationDeaths != null) u.stats.radiationDeaths = Math.max(Math.floor(Number(u.stats.radiationDeaths) || 0), Math.floor(Number(patch.stats.radiationDeaths) || 0));
    if (patch.stats.npcKills && typeof patch.stats.npcKills === "object" && !Array.isArray(patch.stats.npcKills)) {
      u.stats.npcKills = Object.fromEntries(Object.entries(patch.stats.npcKills).map(([type, count]) => [
        String(type),
        Math.max(0, Math.floor(Number(count) || 0)),
      ]));
    }
    if (patch.stats.npcKillBreakdownVersion != null) {
      u.stats.npcKillBreakdownVersion = Math.max(0, Math.floor(Number(patch.stats.npcKillBreakdownVersion) || 0));
    }
    u.stats.rankPoints = calculateRankPoints(u.stats);
  }

  if (patch.quests && typeof patch.quests === "object") {
    const incoming = normalizeQuestState(patch.quests);
    const existing = normalizeQuestState(u.quests);
    // Un moteur fraîchement initialisé peut envoyer un journal vide avant
    // d'avoir fini de se synchroniser. Ne détruis jamais des missions déjà
    // sauvegardées dans ce cas. Les tombstones d'abandon comptent comme
    // données explicites : abandonner sa dernière mission doit sauvegarder.
    const incomingEmpty = Object.keys(incoming.active).length === 0 && incoming.completed.length === 0 && Object.keys(incoming.abandoned || {}).length === 0;
    const existingHasData = Object.keys(existing.active).length > 0 || existing.completed.length > 0;
    // Une quête rendue reste rendue : un journal moteur en retard (pas
    // encore fusionné avec un canon serveur) ne doit jamais la retirer.
    for (const id of existing.completed) {
      if (incoming.completed.includes(id)) continue;
      incoming.completed.push(id);
      delete incoming.active[id];
      if (incoming.abandoned) delete incoming.abandoned[id];
    }
    if (!incomingEmpty || !existingHasData) u.quests = incoming;
  }

  // Autosave chaud (kills/XP/pos) : light:true saute la renormalisation
  // complete — la forme est garantie par le chargement + les ecrivains
  // structurants (qui normalisent eux-memes). Jamais light sur structure.
  if (options.light !== true) ensureUserShape(u);
  // Sélections portées par le patch : notées avec leurs valeurs FINALES
  // (post repli stock) pour survivre à un 409 (replay sur le canon).
  // L'autosave périodique ne porte plus ces clés (write-through direct),
  // donc pas de note parasite ici.
  try {
    const sel = {};
    if (patch.ammoActive !== undefined || patch.ammo?.active !== undefined) sel.ammoActive = u.ammoActive;
    if (patch.rocketActive !== undefined) sel.rocketActive = u.rocketActive;
    if (patch.rocketAuto !== undefined) sel.rocketAuto = u.rocketAuto === true;
    if (patch.launcherActive !== undefined) sel.launcherActive = u.launcherActive;
    if (patch.launcherAuto !== undefined) sel.launcherAuto = u.launcherAuto === true;
    if (Object.keys(sel).length) noteNetSelection(sel);
  } catch {}
  // Diagnostic XP (console : JSON.stringify(window.__XPDIAG__)) : dernières
  // valeurs XP/honneur poussées vers la persistance + révision.
  try {
    window.__XPDIAG__ = {
      ...(window.__XPDIAG__ || {}),
      pushedExp: Math.max(0, Math.floor(Number(u?.stats?.exp) || 0)),
      pushedHonor: Math.max(0, Math.floor(Number(u?.stats?.honor) || 0)),
      pushedRev: Math.max(0, Math.floor(Number(u?.revision) || 0)),
      pushedAt: Date.now(),
    };
  } catch {}
  saveUser(u, { source: "progress" });

  return { ok: true, user: u };
}

/**
 * Achat boutique:
 * - Ships / Designs / P.E.T: unique
 * - Tout le reste: achetable plusieurs fois => counts[itemId]++
 */
export function buyItem(itemId, requestedQuantity = 1, options = {}) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  const item = findCatalogItem(itemId);
  if (!item) return { ok: false, error: "Item introuvable." };
  if (parseUpgradeId(itemId).suffixed) return { ok: false, error: "Article non vendu en boutique." };
  // Articles retirés de la vente : leurs récompenses restent disponibles.
  // Les gains gratuits (quêtes, enchères, Galaxy Gates) restent possibles.
  if (item.shopHidden === true && options.free !== true) {
    return { ok: false, error: "Article non vendu en boutique." };
  }

  const isShip = !!item.ship?.id;
  const isDesign = !!item.design?.id;
  const isBooster = !!item.booster?.id;
  const isPet = !!item.pet?.id;
  const isPetDesign = !!item.petDesign?.id;
  const isHull = !!item.petHull;
  // Coque+ : achats groupés possibles (prix exponentiel selon le nombre déjà possédé).
  if (isHull) {
    if (u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
    const owned = Math.max(0, Math.min(PET_HULL_MAX_BUYS, Math.floor(Number(u.pet.hullUpgrades) || 0)));
    if (owned >= PET_HULL_MAX_BUYS) return { ok: false, error: `Coque+ au maximum (${PET_HULL_MAX_BUYS}/10).` };
    const qty = Math.max(1, Math.min(PET_HULL_MAX_BUYS - owned, Math.floor(Number(requestedQuantity) || 1)));
    let hullTotal = 0;
    for (let i = 0; i < qty; i++) hullTotal += getPetHullPrice(owned + i);
    if (u.credits < hullTotal) return { ok: false, error: "Crédits insuffisants." };
    u.credits -= hullTotal;
    noteNetPurchase(hullTotal);
    u.pet.hullUpgrades = owned + qty;
    incCount(u, item.id, qty);
    ensureUserShape(u);
    saveUser(u);
    return { ok: true, user: u, quantity: qty, totalPrice: hullTotal };
  }
  // Essence : recharge directe du réservoir (jusqu'au max 50 000 en un achat).
  if (item.petFuel) {
    if (u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
    const qty = Math.min(PET_FUEL_MAX, Math.max(1, Math.floor(Number(requestedQuantity) || 1)));
    const space = Math.max(0, PET_FUEL_MAX - Math.max(0, Math.floor(Number(u.pet.fuel) || 0)));
    if (space <= 0) return { ok: false, error: "Réservoir plein." };
    const buyQty = Math.min(qty, space);
    const fuelPrice = Math.max(0, Number(item.price || 0)) * buyQty;
    if (u.credits < fuelPrice) return { ok: false, error: "Crédits insuffisants." };
    u.credits -= fuelPrice;
    noteNetPurchase(fuelPrice);
    u.pet.fuel = Math.min(PET_FUEL_MAX, Math.max(0, Math.floor(Number(u.pet.fuel) || 0)) + buyQty);
    incCount(u, item.id, buyQty);
    ensureUserShape(u);
    saveUser(u);
    return { ok: true, user: u, quantity: buyQty, totalPrice: fuelPrice };
  }
  const quantity = (isShip || isDesign || isPet || isPetDesign)
    ? 1
    : item.give?.ammo
      // Munitions : pas de plafond (packs ×1000, achats en gros possibles).
      ? Math.max(1, Math.floor(Number(requestedQuantity) || 1))
      : Math.min(5000, Math.max(1, Math.floor(Number(requestedQuantity) || 1)));
  const unitPrice = Math.max(0, Number(item.price || 0));
  // Enchère remportée : gain sans paiement (les contrôles d'unicité restent).
  const price = options.free === true ? 0 : unitPrice * quantity;
  if (!options.free && u.credits < price) return { ok: false, error: "Crédits insuffisants." };

  // ships: unique
  if (item.ship?.id) {
    const shipId = String(item.ship.id);
    if (u.inventory?.ships?.includes(shipId)) {
      return { ok: false, error: "Déjà possédé." };
    }
  }

  // designs: unique (pas de hangar créé, le design s'applique au hangar de base)
  if (item.design?.id) {
    const designId = String(item.design.id);
    u.inventory.shipDesigns ??= [];
    if (u.inventory.shipDesigns.includes(designId) || (Array.isArray(u.inventory.ships) && u.inventory.ships.includes(designId))) {
      return { ok: false, error: "Design déjà possédé." };
    }
  }

  // P.E.T : unique
  if (item.pet?.id) {
    if (u.pet?.owned === true || Number(u.inventory?.counts?.[item.id] || 0) > 0) {
      return { ok: false, error: "P.E.T déjà possédé." };
    }
  }

  // Designs P.E.T : uniques
  if (isPetDesign) {
    u.inventory.petDesigns ??= [];
    if (u.inventory.petDesigns.includes(String(item.petDesign.id))) {
      return { ok: false, error: "Design P.E.T déjà possédé." };
    }
  }

  // Gears / protocoles P.E.T : P.E.T requis + palier de niveau
  // (officiel : niveau 2 dès P.E.T 4, niveau 3 dès P.E.T 8).
  const reqPetLevel = Math.max(0, Number(item.petLevel) || 0);
  if (item.petGear || item.petProtocol) {
    if (u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
    if (getPetLevel(u.pet.exp) < reqPetLevel) return { ok: false, error: `P.E.T niveau ${reqPetLevel} requis.` };
  }

  // pay
  u.credits -= price;
  noteNetPurchase(price, {
    ammo: Object.fromEntries(Object.entries(item.give?.ammo || {}).map(([id, amount]) => [id, Number(amount || 0) * quantity])),
    rockets: Object.fromEntries(Object.entries(item.give?.rockets || {}).map(([id, amount]) => [id, Number(amount || 0) * quantity])),
  });

  // ammo packs
  if (item.give?.ammo) {
    u.ammo ??= defaultAmmo();
    for (const k of Object.keys(item.give.ammo)) {
      if (k === "x1") continue;
      const add = Number(item.give.ammo[k] || 0) * quantity;
      u.ammo[k] = Math.max(0, Number(u.ammo[k] || 0) + add);
    }
    incCount(u, item.id, quantity);
  }

  // rocket packs (consommable, hors munitions laser)
  if (item.give?.rockets) {
    u.rockets ??= {};
    for (const k of Object.keys(item.give.rockets)) {
      const add = Number(item.give.rockets[k] || 0) * quantity;
      u.rockets[k] = Math.max(0, Math.floor(Number(u.rockets[k] || 0) + add));
    }
    incCount(u, item.id, quantity);
  }

  // extras en jeu (stock réel dans u.extras)
  if (item.give?.extras) {
    u.extras ??= {};
    for (const k of Object.keys(item.give.extras)) {
      const add = Number(item.give.extras[k] || 0) * quantity;
      u.extras[k] = Math.max(0, Math.floor(Number(u.extras[k] || 0) + add));
    }
    incCount(u, item.id, quantity);
  }

  // clés booty (stock réel dans u.bootyKeys, tenu par le serveur)
  if (item.give?.bootyKeys) {
    u.bootyKeys ??= {};
    for (const k of Object.keys(item.give.bootyKeys)) {
      const add = Number(item.give.bootyKeys[k] || 0) * quantity;
      u.bootyKeys[k] = Math.max(0, Math.floor(Number(u.bootyKeys[k] || 0) + add));
    }
  }

  // mines (stock réel dans u.mines)
  if (item.give?.mines) {
    u.mines ??= {};
    for (const k of Object.keys(item.give.mines)) {
      const add = Number(item.give.mines[k] || 0) * quantity;
      u.mines[k] = Math.max(0, Math.floor(Number(u.mines[k] || 0) + add));
    }
    incCount(u, item.id, quantity);
  }

  // ressources (ex : pièces Base de Combat : pas de compteur, le stock
  // réel vit dans inventory.resources et s'affiche dans l'aperçu).
  if (item.give?.resources) {
    u.inventory ||= {};
    u.inventory.resources ||= {};
    for (const k of Object.keys(item.give.resources)) {
      const add = Number(item.give.resources[k] || 0) * quantity;
      u.inventory.resources[k] = Math.max(0, Number(u.inventory.resources[k] || 0) + add);
      if (!isOreResource(k) && add > 0) noteNetResourceGain({ [k]: Math.floor(add) });
    }
  }

  // Logfiles : disques de log de l'arbre de compétences pilote.
  if (item.give?.logDisks) {
    ensurePilotSkills(u);
    u.pilotSkills.disks += Math.max(0, Math.floor(Number(item.give.logDisks) || 0)) * quantity;
  }

  // modules (multi)
  if (item.module) {
    incCount(u, item.id, quantity);
    // compat
    if (!u.inventory.modules.includes(item.id)) u.inventory.modules.push(item.id);
  }

  // gears / protocoles P.E.T (multi)
  if (item.petGear || item.petProtocol) {
    incCount(u, item.id, quantity);
  }

  // designs cosmétiques de drones (un exemplaire par drone équipé)
  if (item.droneCosmetic) {
    incCount(u, item.id, quantity);
  }

  // tickets (relance roulette, consommables)
  if (item.ticket?.kind) {
    incCount(u, item.id, quantity);
  }

  // boosters : chaque achat AJOUTE sa durée au timer actif
  // (prolonge si déjà actif, démarre sinon). Pas de stock.
  if (item.booster?.id) {
    const def = getBooster(item.booster.id);
    u.boosters = normalizeBoostersState(u.boosters);
    if (def) {
      const now = Date.now();
      const current = Number(u.boosters.active[def.id] || 0);
      const base = current > now ? current : now;
      u.boosters.active[def.id] = base + Math.max(1, Number(def.durationSec) || 0) * 1000 * Math.max(1, quantity);
    }
  }

  // ship purchase => add ship + hangar
  if (item.ship?.id) {
    const shipId = String(item.ship.id);

    u.inventory.ships ??= [];
    u.hangars ??= [];

    u.inventory.ships.push(shipId);

    // 1 hangar pour ce ship si pas déjà
    if (!u.hangars.some((h) => h?.shipId === shipId)) {
      u.hangars.push(makeHangar(shipId, false, u.faction));
    }
  }

  // design purchase => juste la collection (s'appliquera via le dropdown hangar)
  if (item.design?.id) {
    const designId = String(item.design.id);
    u.inventory.shipDesigns ??= [];
    if (!u.inventory.shipDesigns.includes(designId)) u.inventory.shipDesigns.push(designId);
  }

  // design P.E.T => juste la collection
  if (isPetDesign) {
    const designId = String(item.petDesign.id);
    u.inventory.petDesigns ??= [];
    if (!u.inventory.petDesigns.includes(designId)) u.inventory.petDesigns.push(designId);
  }

  // P.E.T purchase => collection unique + flag u.pet (niveau 0, comme l'officiel)
  if (item.pet?.id) {
    incCount(u, item.id, 1);
    const fresh = createPet(String(item.pet.id), { pseudo: options?.petPseudo, faction: options?.petFaction ?? u.faction });
    u.pet ??= {};
    u.pet.owned = true;
    u.pet.id = fresh.id;
    // Pseudo choisi à l'achat (fenêtre temporaire), firme du pilote.
    u.pet.pseudo = normalizePetPseudo(options?.petPseudo ?? fresh.pseudo, PET_DEFAULT_PSEUDO);
    u.pet.faction = normalizeFactionId(options?.petFaction ?? fresh.faction ?? u.faction, normalizeFactionId(u.faction));
    if (typeof u.pet.exp !== "number") u.pet.exp = 0;
    if (typeof u.pet.level !== "number") u.pet.level = getPetLevel(u.pet.exp);
    if (!u.pet.fits) u.pet.fits = fresh.fits;
    if (!u.pet.fit) u.pet.fit = fresh.fit;
    if (!u.pet.fitsByHangar) u.pet.fitsByHangar = {};
  }

  ensureUserShape(u);
  saveUser(u);
  // Biens durables uniques + boosters : poussée serveur immédiate (sans le debounce 2 s)
  // pour qu'un 409 ultérieur ne puisse pas effacer l'achat. En plein fight, chaque
  // récompense NPC bump la révision serveur : sans flush immédiat, l'achat local
  // (crédits débités + timer prolongé) est écrasé par le canon serveur = l'achat
  // semble crédité puis rollback/remboursé.
  if (netActive()) {
    try { const p = flushNetUser(); if (p && typeof p.catch === "function") p.catch(() => {}); } catch {}
  }
  return { ok: true, user: u, quantity, totalPrice: price };
}

export function buyCurrentUserDrone(type) {
  const u = getCurrentUserForMutation();
  const definition = DRONE_TYPES[type];
  if (!u || !definition) return { ok: false, error: "Drone introuvable." };
  const owned = u.drones.items.filter(drone => drone.type === type).length;
  if (owned >= definition.maxOwned) return { ok: false, error: `Limite de ${definition.maxOwned} ${definition.name} atteinte.` };
  const price = type === "iris" ? getIrisPrice(owned) : SPECIAL_DRONE_PRICE;
  if (u.credits < price) return { ok: false, error: "Crédits insuffisants." };
  u.credits -= price;
  noteNetPurchase(price);
  const drone = createDrone(type, `drone_${uuid()}`);
  u.drones.items.push(drone);
  saveUser(u);
  if (netActive()) flushNetUser().catch(() => {});
  return { ok: true, user: u, drone, price };
}

export function activateCurrentUserBooster(catalogItemId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const item = findCatalogItem(catalogItemId);
  const def = getBooster(item?.booster?.id);
  if (!item || !def) return { ok: false, error: "Booster introuvable." };
  u.boosters = normalizeBoostersState(u.boosters);
  const now = Date.now();
  if (Number(u.boosters.active[def.id] || 0) > now) return { ok: false, error: "Booster déjà actif." };
  const stock = Math.max(0, Math.floor(Number(u.inventory?.counts?.[item.id] || 0)));
  if (stock <= 0) return { ok: false, error: "Aucun booster en stock." };
  u.inventory.counts[item.id] = stock - 1;
  u.boosters.active[def.id] = now + Math.max(1, Number(def.durationSec) || 0) * 1000;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, booster: def, expiresAt: u.boosters.active[def.id] };
}

export function buyCurrentUserDroneFormation(formationId) {
  const u = getCurrentUserForMutation();
  const formation = DRONE_FORMATIONS.find(entry => entry.id === formationId);
  if (!u || !formation) return { ok: false, error: "Formation introuvable." };
  if (u.drones.formations.includes(formation.id)) return { ok: false, error: "Formation déjà possédée." };
  // Retirée de la vente (ex : Chauve-Souris en assemblage event) : prix nul = non achetable.
  if (!(Number(formation.price) > 0)) return { ok: false, error: "Formation non disponible en boutique." };
  if (u.credits < formation.price) return { ok: false, error: "Crédits insuffisants." };
  u.credits -= formation.price;
  noteNetPurchase(formation.price);
  u.drones.formations.push(formation.id);
  saveUser(u);
  if (netActive()) flushNetUser().catch(() => {});
  return { ok: true, user: u, formation, price: formation.price };
}

export function setCurrentUserDroneFormation(formationId) {
  const u = getCurrentUserForMutation();
  const formation = DRONE_FORMATIONS.find(entry => entry.id === formationId);
  if (!u || !formation || !u.drones.formations.includes(formationId)) return { ok: false, error: "Formation non possédée." };
  if (u.drones.items.length < formation.minDrones) return { ok: false, error: `Il faut au moins ${formation.minDrones} drones.` };
  const cooldownLeft = 2000 - (Date.now() - u.drones.lastFormationChangeAt);
  if (cooldownLeft > 0) return { ok: false, error: `Formation disponible dans ${(cooldownLeft / 1000).toFixed(1)} s.` };
  u.drones.activeFormation = formationId;
  u.drones.lastFormationChangeAt = Date.now();
  // Sélection persistée : notée pour survivre à un 409 (replay sur le canon).
  noteNetSelection({ droneFormation: formationId, droneFormationAt: u.drones.lastFormationChangeAt });
  saveUser(u);
  return { ok: true, user: u, formation };
}

function validateDroneDesignFits(user, entries) {
  const active = getActiveHangar(user);
  const updates = new Map();
  for (const entry of entries) {
    const hid = String(entry.hangarId ?? active?.id ?? "");
    const hangar = user.hangars?.find(h => String(h.id) === hid);
    if (!hangar) return "Hangar introuvable.";
    const cfg = Number(entry.configNo ?? hangar.activeConfig) === 2 ? 2 : 1;
    const value = entry.fit?.ability;
    const selected = getDroneDesign(value);
    if (value && !selected) return "Design de drone inconnu.";
    const key = `${hid}#${cfg}`;
    if (!updates.has(key)) updates.set(key, { hid, cfg, values: new Map() });
    updates.get(key).values.set(entry.droneId, selected?.itemId || null);
  }
  for (const { hid, cfg, values } of updates.values()) {
    const used = {};
    for (const drone of user.drones?.items || []) {
      const itemId = values.has(drone.id) ? values.get(drone.id) : getDroneDesign(getDroneFit(drone, hid, cfg).ability)?.itemId;
      if (itemId) used[itemId] = (used[itemId] || 0) + 1;
    }
    for (const [id, count] of Object.entries(used)) {
      if (count > Number(user.inventory?.counts?.[id] || 0)) return "Pas assez d'exemplaires de ce design de drone.";
    }
  }
  return null;
}

// Case Cosmétique d'un drone : apparence seule (les bonus restent ceux de
// la case Effet), propre à chaque hangar + config. Un exemplaire possédé
// par drone équipé dans ce hangar + config (comme les designs d'effet).
export function saveCurrentUserDroneCosmetic(droneId, value, hangarId = null, configNo = null) {
  const u = getCurrentUserForMutation();
  const drone = u?.drones?.items?.find(entry => entry.id === droneId);
  if (!u || !drone) return { ok: false, error: "Drone introuvable." };
  const cos = value ? getDroneCosmetic(value) : null;
  if (value && !cos) return { ok: false, error: "Cet emplacement accepte uniquement un design cosmétique de drone." };
  const activeHangar = getActiveHangar(u);
  const hid = String(hangarId ?? activeHangar?.id ?? "");
  const hangar = (u.hangars || []).find(h => String(h?.id) === hid);
  if (!hangar) return { ok: false, error: "Hangar introuvable." };
  const cfg = String(Number(configNo ?? hangar.activeConfig) === 2 ? 2 : 1);
  const slots = Number(DRONE_TYPES[drone.type]?.slots) || 0;
  const cosmeticOf = (d) => getDroneCosmetic(getDroneFit(d, hid, cfg)?.cosmetic)?.itemId || null;
  if (cos && cosmeticOf(drone) !== cos.itemId) {
    const used = (u.drones.items || []).filter(d => d.id !== droneId && cosmeticOf(d) === cos.itemId).length;
    if (used >= Number(u.inventory?.counts?.[cos.itemId] || 0)) return { ok: false, error: "Tous les exemplaires de ce design sont déjà équipés." };
  }
  drone.fitsByHangar ||= {};
  drone.fitsByHangar[hid] ||= {};
  const value2 = normalizeDroneFitValue({ ...getDroneFit(drone, hid, cfg), cosmetic: cos?.itemId || null }, slots);
  drone.fitsByHangar[hid][cfg] = value2;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, drone };
}

export function saveCurrentUserDroneFit(droneId, fit, configNo = null, hangarId = null) {
  const u = getCurrentUserForMutation();
  const drone = u?.drones?.items?.find(entry => entry.id === droneId);
  const definition = drone ? DRONE_TYPES[drone.type] : null;
  if (!u || !drone || !definition) return { ok: false, error: "Drone introuvable." };
  const designError = validateDroneDesignFits(u, [{ droneId, fit, configNo, hangarId }]);
  if (designError) return { ok: false, error: designError };
  const equipment = compactFitArray(Array.from({ length: definition.slots }, (_, index) => fit?.equipment?.[index] || null), definition.slots);
  const activeHangar = getActiveHangar(u);
  const targetHangarId = hangarId != null ? String(hangarId) : String(activeHangar?.id || "");
  if (!targetHangarId) return { ok: false, error: "Hangar introuvable." };
  const hangarForCfg = (u.hangars || []).find((h) => String(h?.id) === targetHangarId) || activeHangar;
  const cfg = String(Number(configNo ?? hangarForCfg?.activeConfig) === 2 ? 2 : 1);
  const value = { equipment, ability: getDroneDesign(fit?.ability)?.itemId || null,
    cosmetic: getDroneCosmetic(getDroneFit(drone, targetHangarId, cfg)?.cosmetic)?.itemId || null };
  drone.fitsByHangar ||= {};
  drone.fitsByHangar[targetHangarId] ||= {};
  drone.fitsByHangar[targetHangarId][cfg] = value;
  // Miroir legacy si c'est le hangar actif (compat avec l'ancien code)
  if (activeHangar && String(activeHangar.id) === targetHangarId) {
    drone.fits ||= {};
    drone.fits[cfg] = value;
    drone.fit = value;
  }
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, drone };
}

export function saveCurrentUserDroneFits(fits) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const designError = validateDroneDesignFits(u, fits ?? []);
  if (designError) return { ok: false, error: designError };
  const activeHangar = getActiveHangar(u);
  let applied = 0;
  for (const entry of fits ?? []) {
    const drone = u?.drones?.items?.find((d) => d.id === entry.droneId);
    const definition = drone ? DRONE_TYPES[drone.type] : null;
    if (!drone || !definition) continue;
    const equipment = compactFitArray(Array.from({ length: definition.slots }, (_, index) => entry.fit?.equipment?.[index] || null), definition.slots);
    const targetHangarId = entry.hangarId != null ? String(entry.hangarId) : String(activeHangar?.id || "");
    if (!targetHangarId) continue;
    const hangarForCfg = (u.hangars || []).find((h) => String(h?.id) === targetHangarId) || activeHangar;
    const cfg = String(Number(entry.configNo ?? hangarForCfg?.activeConfig) === 2 ? 2 : 1);
    const value = { equipment, ability: getDroneDesign(entry.fit?.ability)?.itemId || null,
      cosmetic: getDroneCosmetic(getDroneFit(drone, targetHangarId, cfg)?.cosmetic)?.itemId || null };
    drone.fitsByHangar ||= {};
    drone.fitsByHangar[targetHangarId] ||= {};
    drone.fitsByHangar[targetHangarId][cfg] = value;
    if (activeHangar && String(activeHangar.id) === targetHangarId) {
      drone.fits ||= {};
      drone.fits[cfg] = value;
      drone.fit = value;
    }
    applied++;
  }
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, applied };
}

export function grantCurrentUserDroneExperience(amount) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const gained = Math.max(0, Number(amount) || 0) * 0.05;
  const levelUps = [];
  for (const drone of u.drones.items) {
    const before = drone.level;
    drone.exp += gained;
    drone.level = getDroneLevel(drone.exp);
    if (drone.level > before) levelUps.push({ id: drone.id, level: drone.level });
  }
  saveUser(u);
  return { ok: true, user: u, gained, levelUps };
}

export function saveCurrentUserPetFit(fit, configNo = null, hangarId = null) {
  return saveCurrentUserPetFits([{ fit, configNo, hangarId }]);
}

export function saveCurrentUserPetFits(fits) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  if (u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
  const previousPetShieldMax = petShieldCapacity(u);
  const level = getPetLevel(u.pet.exp);
  const slots = getPetSlots(level);
  const activeHangar = getActiveHangar(u);
  let applied = 0;
  for (const entry of fits ?? []) {
    const fit = entry.fit ?? entry;
    const targetHangarId = entry.hangarId != null ? String(entry.hangarId) : String(activeHangar?.id || "");
    if (!targetHangarId) continue;
    const hangarForCfg = (u.hangars || []).find((h) => String(h?.id) === targetHangarId) || activeHangar;
    const cfg = String(Number(entry.configNo ?? hangarForCfg?.activeConfig) === 2 ? 2 : 1);
    const groups = ["lasers", "generators", "gears", "protocols"];
    // Le design P.E.T de la config est conservé (sinon effacé à chaque sauvegarde).
    const prevDesign = u.pet.fitsByHangar?.[targetHangarId]?.[cfg]?.design || null;
    const wantedDesign = fit && Object.prototype.hasOwnProperty.call(fit, "design") ? (fit.design || null) : prevDesign;
    if (wantedDesign && !(u.inventory?.petDesigns || []).includes(wantedDesign)) return { ok: false, error: "Design P.E.T non possédé." };
    const value = { ability: fit?.ability || null, design: wantedDesign };
    for (const group of groups) {
      const size = slots[group];
      value[group] = [];
      for (let index = 0; index < size; index++) {
        const id = fit?.[group]?.[index] || null;
        if (!id) {
          value[group].push(null);
          continue;
        }
        const err = petFitSlotError(id, group, level);
        if (err) return { ok: false, error: err };
        value[group].push(id);
      }
    }
    // Comme le vaisseau : aucun trou, tout poussé en haut à gauche.
    const compactedPet = compactPetFit(value, slots);
    for (const group of groups) value[group] = compactedPet[group];
    u.pet.fitsByHangar ||= {};
    u.pet.fitsByHangar[targetHangarId] ||= {};
    u.pet.fitsByHangar[targetHangarId][cfg] = value;
    if (activeHangar && String(activeHangar.id) === targetHangarId) {
      u.pet.fits ||= {};
      u.pet.fits[cfg] = value;
      u.pet.fit = value;
    }
    applied++;
  }
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, applied };
}

export function grantCurrentUserPetExperience(amount) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  // L'XP n'est comptabilisée que si le P.E.T est activé (bouton play).
  if (u.pet?.owned !== true || u.pet?.active !== true) return { ok: true, user: u, gained: 0, levelUps: [] };
  const gained = Math.max(0, Number(amount) || 0) * 0.05;
  const before = Number(u.pet.level) || 0;
  u.pet.exp = Math.max(0, Number(u.pet.exp) || 0) + gained;
  u.pet.level = getPetLevel(u.pet.exp);
  saveUser(u);
  return { ok: true, user: u, gained, levelUps: u.pet.level > before ? [{ level: u.pet.level }] : [] };
}

// Bouton play/stop de la fenêtre P.E.T en jeu.
export function setPetActive(active) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  if (u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
  if (active === true && !(Number(u.pet.hp) > 0)) return { ok: false, error: "P.E.T détruit, répare-le." };
  if (active === true && !(Math.max(0, Math.floor(Number(u.pet.fuel) || 0)) > 0)) {
    return { ok: false, error: "Plus de carburant — achète de l'essence P.E.T." };
  }
  u.pet.active = active === true;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, active: u.pet.active };
}

// Réparation du REX détruit : 10 000 crédits, coque à 10 %, bouclier à 0,
// sans activation (il faut rappuyer sur play).
export const PET_REPAIR_COST = 10000;
export function repairPet() {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  if (u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
  if (Number(u.pet.hp) > 0) return { ok: false, error: "P.E.T intact." };
  if (Math.max(0, Number(u.credits) || 0) < PET_REPAIR_COST) {
    return { ok: false, error: `Il faut ${PET_REPAIR_COST} crédits.`, user: u };
  }
  u.credits = Math.max(0, Number(u.credits) || 0) - PET_REPAIR_COST;
  u.pet.hp = Math.max(1, Math.floor(getPetVitalLimits(u.pet, u).hpMax * 0.1));
  u.pet.sh = 0;
  u.pet.active = false;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u };
}

// Dropdown passif / combat de la fenêtre P.E.T en jeu.
export function setPetMode(mode) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  if (u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
  u.pet.mode = normalizePetMode(mode);
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, mode: u.pet.mode };
}

// Sélecteur de gear de la fenêtre P.E.T en jeu (un seul actif à la fois).
export function setPetActiveGear(key) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  if (u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
  const k = key == null || key === "" ? null : String(key).toLowerCase();
  if (k != null && !["al", "ar", "el", "rep", "kk", "tra", "fs", "hpl", "bc", "bh"].includes(k)) return { ok: false, error: "Gear inconnu." };
  u.pet.activeGear = k;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, activeGear: u.pet.activeGear };
}

export function spinCurrentUserGalaxyGate(gateId, count = 1, rng = Math.random) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const creditsBefore = Math.max(0, Math.floor(Number(u.credits) || 0));
  const result = spinGalaxyGate(u.galaxyGates, gateId, count, u.credits, rng);
  if (!result.ok) return result;
  u.galaxyGates = result.state;
  u.credits = result.credits;
  // Mode multi : mises (débit) et gains (crédits/munitions) sinon désync 409
  // (mises remboursées + pièces gardées = spins gratuits, ou gains perdus).
  noteNetPurchase(Math.max(0, creditsBefore - Math.max(0, Math.floor(Number(result.credits) || 0))));
  noteNetCreditGain(Math.max(0, Math.max(0, Math.floor(Number(result.credits) || 0)) - creditsBefore));
  noteNetPurchase(0, { ammo: result.rewards?.ammo || {}, rockets: result.rewards?.rockets || {} });
  for (const [ammoId, amount] of Object.entries(result.rewards.ammo || {})) {
    if (!(Number(amount) > 0)) continue;
    u.ammo[ammoId] = Math.max(0, Number(u.ammo[ammoId]) || 0) + amount;
  }
  for (const [rocketId, amount] of Object.entries(result.rewards.rockets || {})) {
    if (!(Number(amount) > 0)) continue;
    if (!ROCKET_TYPES[String(rocketId || "").toLowerCase()]) continue;
    const key = String(rocketId).toLowerCase();
    u.rockets[key] = Math.max(0, Number(u.rockets[key]) || 0) + amount;
  }
  ensureUserShape(u);
  saveUser(u);
  return { ...result, user: u };
}

export function armCurrentUserGalaxyGateMultiplier(gateId, armed = true) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const result = setGalaxyGateMultiplierArmed(u.galaxyGates, gateId, armed);
  if (!result.ok) return { ok: false, error: "Aucun multiplicateur disponible.", state: result.state };
  u.galaxyGates = result.state;
  saveUser(u);
  return { ok: true, user: u, state: result.state };
}

export function grantCurrentUserGalaxyEnergy(amount) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const gained = Math.max(0, Math.floor(Number(amount) || 0));
  u.galaxyGates.energy += gained;
  saveUser(u);
  // Mode multi : sinon l'octroi est perdu sur 409 (gates non fusionnées).
  noteNetGateEnergy(gained);
  return { ok: true, gained, user: u };
}

export function consumeCurrentUserGalaxyGate(gateId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const result = consumeBuiltGalaxyGate(u.galaxyGates, gateId);
  if (!result.ok) return { ok: false, error: "Cette Galaxy Gate n'est pas construite.", state: result.state };
  u.galaxyGates = result.state;
  saveUser(u);
  return { ok: true, user: u };
}

export const spinCurrentUserGalaxyGateOnline = (gateId, count = 1) => apiGalaxyGateOperation("spin", { gateId, count, skipPreflush: true });
export const armCurrentUserGalaxyGateMultiplierOnline = (gateId, armed = true) => apiGalaxyGateOperation("multiplier", { gateId, armed });
export const deployCurrentUserGalaxyGateOnline = gateId => apiGalaxyGateOperation("deploy", { gateId });
export const exchangeCurrentUserPalladiumForEnergyOnline = () => apiGalaxyGateOperation("palladium");

// ✅ Gate Eternal (onglet Spéciaux) : pas de spin ni de pièces, 1 CPU =
// 1 gate posée immédiatement. Pas de stock : impossible d'en cumuler.
// Boucles : loopsDone = cycles de 11 vagues terminés (multiplicateur ×N).
export function normalizeEternalGateState(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const wk = source.waveKills && typeof source.waveKills === "object" ? source.waveKills : null;
  const byType = {};
  if (wk && typeof wk.byType === "object") {
    for (const [type, count] of Object.entries(wk.byType)) {
      if (typeof type === "string" && type.startsWith("npc_") && type.length <= 128
        && Number.isFinite(Number(count)) && Number(count) > 0) {
        byType[type] = Math.floor(Number(count));
      }
    }
  }
  return {
    deployed: source.deployed === true,
    // Portail pose != joueur actuellement dans l'instance. Ce marqueur
    // restaure Eternal apres un refresh ou un redemarrage serveur.
    inRun: source.inRun === true,
    loopsDone: Math.max(0, Math.floor(Number(source.loopsDone) || 0)),
    // ✅ total des vagues terminées (run en cours, affiché au classement).
    wavesDone: Math.max(0, Math.floor(Number(source.wavesDone) || 0)),
    // ✅ record persistant : meilleur total, jamais réinitialisé (que la mort).
    // Remplacé uniquement si le joueur fait mieux.
    bestWaves: Math.max(0, Math.floor(Number(source.bestWaves) || 0)),
    // ✅ vague en cours + kills intra-vague (reprise refresh comme les GG).
    wave: Math.max(1, Math.floor(Number(source.wave) || 1)),
    waveKills: wk && Number.isFinite(Number(wk.wave)) && Number(wk.wave) >= 1
      ? { wave: Math.min(32, Math.max(1, Math.floor(Number(wk.wave)))),
          killed: Math.max(0, Math.floor(Number(wk.killed) || 0)), byType }
      : { wave: 0, killed: 0 },
  };
}

export function isEternalGateDeployed(currentUser = null) {
  const u = currentUser || getCurrentUserFull();
  return normalizeEternalGateState(u?.eternalGate).deployed === true;
}

export function deployEternalGateWithCpu(currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  if (normalizeEternalGateState(u.eternalGate).deployed) {
    return { ok: false, error: "Gate Eternal déjà posée.", already: true, user: u };
  }
  u.inventory ||= {};
  u.inventory.resources ||= {};
  const stock = Math.max(0, Math.floor(Number(u.inventory.resources.eternal_cpu) || 0));
  if (stock < 1) return { ok: false, error: "Aucun CPU Eternal Classique en stock.", user: u };
  u.inventory.resources.eternal_cpu = stock - 1;
  // ✅ la repose ne remet JAMAIS les compteurs à zéro (seule la mort efface).
  // Ça protège d'une repose après désynchro (le run n'est pas perdu).
  const prevDeploy = normalizeEternalGateState(u.eternalGate);
  u.eternalGate = { deployed: true, inRun: false, loopsDone: prevDeploy.loopsDone,
    wavesDone: prevDeploy.wavesDone, bestWaves: prevDeploy.bestWaves,
    wave: 1, waveKills: { wave: 0, killed: 0 } };
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u };
}

// ✅ Boucle de 11 vagues terminée : compteur persisté aussitôt (le portail
// et la progression survivent à la sortie, jamais à la mort).
export function recordEternalGateLoopDone(currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const previous = normalizeEternalGateState(u.eternalGate);
  // ✅ conserve vague + kills + record (sinon les compteurs retomberaient).
  u.eternalGate = { deployed: previous.deployed, inRun: previous.inRun, loopsDone: previous.loopsDone + 1,
    wavesDone: previous.wavesDone, bestWaves: previous.bestWaves,
    wave: previous.wave, waveKills: previous.waveKills };
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, loopsDone: previous.loopsDone + 1 };
}

// ✅ Vague Eternal terminée : compteur aligné sur la numérotation ★
// (11 vagues + 1 interlude par boucle : ★13, ★14...). Idempotent :
// re-valider la même vague ne fait pas monter le compteur.
export function recordEternalGateWaveCleared(wave, currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const previous = normalizeEternalGateState(u.eternalGate);
  const w = Math.max(1, Math.floor(Number(wave) || 1));
  const wavesDone = Math.max(previous.wavesDone, w + previous.loopsDone * 12);
  u.eternalGate = { deployed: previous.deployed, inRun: previous.inRun, loopsDone: previous.loopsDone,
    wavesDone, bestWaves: Math.max(previous.bestWaves, wavesDone),
    wave: previous.wave, waveKills: previous.waveKills };
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, wavesDone };
}

// ✅ Entrée dans la gate (portail X-1) : la vague repart de 1.
// Le refresh (boot) ne passe pas par ici : il reprend la vague sauvée.
export function resetEternalGateWaveProgress(currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const st = normalizeEternalGateState(u.eternalGate);
  u.eternalGate = { ...st, inRun: true, wave: 1, waveKills: { wave: 0, killed: 0 } };
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u };
}

// ✅ Mémorise la vague en cours (reprise refresh comme les GG).
export function saveEternalGateWave(wave, currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const st = normalizeEternalGateState(u.eternalGate);
  const w = Math.max(1, Math.floor(Number(wave) || 1));
  u.eternalGate = { ...st, inRun: true, wave: w,
    waveKills: (st.waveKills && Number(st.waveKills.wave) === w) ? st.waveKills : { wave: w, killed: 0 } };
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u };
}

// ✅ Incrémente les kills intra-vague (NPC du plan éliminé), comme les GG.
export function recordEternalGateWaveKill(npcType, wave, currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const st = normalizeEternalGateState(u.eternalGate);
  const w = Math.max(1, Math.floor(Number(wave) || 1));
  const prev = st.waveKills;
  const entry = (prev && Number(prev.wave) === w)
    ? { wave: w, killed: Math.max(0, Math.floor(Number(prev.killed) || 0)) + 1, byType: { ...(prev.byType || {}) } }
    : { wave: w, killed: 1, byType: {} };
  if (typeof npcType === "string" && npcType.startsWith("npc_") && npcType.length <= 128) {
    entry.byType[npcType] = (Number(entry.byType[npcType]) || 0) + 1;
  }
  u.eternalGate = { ...st, waveKills: entry };
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, ...entry };
}

// Une sortie volontaire garde le portail pose, mais empeche le prochain boot
// de forcer la carte Eternal.
export function leaveEternalGateRun(currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecte." };
  const st = normalizeEternalGateState(u.eternalGate);
  u.eternalGate = { ...st, inRun: false };
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u };
}

// ✅ Mort dans la gate : le portail ET la progression disparaissent.
export function clearEternalGateRun(currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  // ✅ mort : portail + progression effacés, RECORD CONSERVÉ.
  const previous = normalizeEternalGateState(u.eternalGate);
  u.eternalGate = { deployed: false, inRun: false, loopsDone: 0, wavesDone: 0, bestWaves: previous.bestWaves,
    wave: 1, waveKills: { wave: 0, killed: 0 } };
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u };
}

export function deployCurrentUserGalaxyGate(gateId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const result = deployBuiltGalaxyGate(u.galaxyGates, gateId);
  if (!result.ok) return { ok: false, error: "Cette Gate ne peut pas être envoyée sur la map.", state: result.state };
  u.galaxyGates = result.state;
  saveUser(u);
  return { ok: true, user: u };
}

export function completeCurrentUserGalaxyGate(gateId, currentUser = null, options = {}) {
  // Le moteur peut avoir des gains de combat encore uniquement dans son
  // objet courant (sauvegarde differee). Utiliser cet objet evite qu'une
  // mutation de Gate reparte d'une copie reseau plus ancienne et efface
  // l'XP/l'honneur gagnes pendant la derniere vague.
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const result = completeActiveGalaxyGate(u.galaxyGates, gateId);
  if (!result.ok) return { ok: false, error: "Aucune Galaxy Gate active correspondante." };
  const baseReward = GALAXY_GATE_DEFINITIONS[String(gateId || "").toLowerCase()]?.completion;
  const rng = typeof options.rng === "function" ? options.rng : Math.random;
  // Event du dimanche : x2 sur tout sauf les crédits (voir GALAXY_GATES.js).
  const reward = baseReward ? applyGalaxyGateRewardEvent({ ...baseReward, resources: rollGalaxyGateResourceRewards(baseReward.resources, rng),
    droneDesign: rollGalaxyGateDroneDesignReward(GALAXY_GATE_DRONE_DESIGN_DROPS[String(gateId || "").toLowerCase()], rng),
    equipment: rollGalaxyGateEquipmentReward(GALAXY_GATE_EQUIPMENT_DROPS[String(gateId || "").toLowerCase()], rng) }, gateId, options.now ?? Date.now()) : null;
  u.galaxyGates = result.state;
  // Le moteur GG affiche un premier decompte avant le message de recompense.
  // Dans ce mode, on valide la Gate maintenant mais il distribuera le gain
  // exactement au moment du message (puis le sauvegardera immediatement).
  if (options.deferReward === true) {
    ensureUserShape(u);
    saveUser(u);
    return { ok: true, user: u, reward, rewardDeferred: true, autoDeployed: result.autoDeployed };
  }
  if (reward) {
    // Tous les buffs comptent (boosters EP/HON + formation + modules/effet
    // vaisseau), comme pour les kills NPC et les quêtes. Sans ça, un joueur
    // boosté recevait la valeur standard — et l'affichage aussi.
    const mults = activeBoosterMults(u.boosters, Date.now());
    let moduleExpPct = 0;
    let moduleHonorPct = 0;
    try {
      const hangars = Array.isArray(u.hangars) ? u.hangars : [];
      const activeHangar = hangars.find((h) => h?.active) || hangars[0] || null;
      if (activeHangar) {
        const stats = computeHangarStats(activeHangar, u, {});
        moduleExpPct = Math.max(0, Number(stats?.bonusExpPct || 0));
        moduleHonorPct = Math.max(0, Number(stats?.bonusHonorPct || 0));
      }
    } catch { moduleExpPct = 0; moduleHonorPct = 0; }
    const expGain = Math.max(0, Math.floor(Number(reward.exp || 0) * (1 + moduleExpPct / 100) * Math.max(0, Number(mults.exp || 1))));
    const honorGain = Math.max(0, Math.floor(Number(reward.honor || 0) * (1 + moduleHonorPct / 100) * Math.max(0, Number(mults.honor || 1))));
    u.credits = Math.max(0, Math.floor(Number(u.credits || 0))) + Math.max(0, Math.floor(Number(reward.credits || 0)));
    u.stats ||= { honor: 0, exp: 0, rankPoints: 0 };
    u.stats.exp = Math.max(0, Math.floor(Number(u.stats.exp || 0))) + expGain;
    u.stats.honor = Math.max(0, Math.floor(Number(u.stats.honor) || 0)) + honorGain;
    u.stats.rankPoints = calculateRankPoints(u.stats);
    u.ammo ||= {};
    u.ammo.x4 = Math.max(0, Math.floor(Number(u.ammo.x4 || 0))) + Math.max(0, Math.floor(Number(reward.x4 || 0)));
    u.ammo.x6 = Math.max(0, Math.floor(Number(u.ammo.x6 || 0))) + Math.max(0, Math.floor(Number(reward.x6 || 0)));
    for (const [rid, amt] of Object.entries(reward.rockets || {})) {
      const n = Math.max(0, Math.floor(Number(amt) || 0));
      if (n > 0) { u.rockets ||= {}; u.rockets[rid] = Math.max(0, Math.floor(Number(u.rockets[rid]) || 0)) + n; }
    }
    const logDisks = Math.max(0, Math.floor(Number(reward.logDisks) || 0));
    if (logDisks > 0) { u.pilotSkills ||= {}; u.pilotSkills.disks = Math.max(0, Math.floor(Number(u.pilotSkills.disks) || 0)) + logDisks; }
    u.galaxyGates.energy += Math.max(0, Math.floor(Number(reward.energy) || 0));
    const xenomit = Math.max(0, Math.floor(Number(reward.xenomit) || 0));
    const resources = { ...reward.resources, xenomit };
    if (reward.droneDesign?.amount > 0) incCount(u, reward.droneDesign.itemId, reward.droneDesign.amount);
    if (reward.equipment?.amount > 0) incCount(u, reward.equipment.itemId, reward.equipment.amount);
    if (Object.values(resources).some(amount => amount > 0)) {
      u.inventory ||= {};
      u.inventory.resources ||= {};
      for (const [id, amount] of Object.entries(resources)) {
        if (amount > 0) u.inventory.resources[id] = Math.max(0, Math.floor(Number(u.inventory.resources[id]) || 0)) + amount;
      }
      noteNetResourceGain(resources);
    }
    // Mode multi : la gate consommée survit via pendingGalaxyGates, mais les
    // gains crédits/munitions seraient perdus sur 409 (XP : MAX du merge).
    noteNetCreditGain(Math.max(0, Math.floor(Number(reward.credits || 0))));
    noteNetPurchase(0, { ammo: { x4: Math.max(0, Math.floor(Number(reward.x4 || 0))) } });
    ensureUserShape(u);
    saveUser(u);
    // Montants réels : l'affichage (notifications + log) suit automatiquement.
    return { ok: true, user: u, reward: { ...reward, exp: expGain, honor: honorGain } };
  }
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, reward };
}

export function loseCurrentUserGalaxyGateLife(gateId, currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const result = loseGalaxyGateLife(u.galaxyGates, gateId);
  if (!result.ok) return { ok: false, error: "Aucune Galaxy Gate active correspondante.", ...result };
  u.galaxyGates = result.state;
  saveUser(u);
  return { ...result, user: u };
}

export function saveCurrentUserGalaxyGateWave(gateId, wave, currentUser = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const id = String(gateId || "").toLowerCase();
  if (u.galaxyGates.active !== id) return { ok: false, error: "Galaxy Gate inactive." };
  const w = normalizeGalaxyGateWave(id, wave);
  const prevKills = getGalaxyGateWaveKills(u.galaxyGates, id);
  u.galaxyGates.activeWave = w;
  // ✅ miroir persisté par gate (alternance Alpha/Beta/Gamma sans perte).
  u.galaxyGates.waves ||= {};
  u.galaxyGates.waves[id] = u.galaxyGates.activeWave;
  // ✅ changement de vague = nouvelle vague : les kills intra-vague repartent
  // de zéro (sinon un refresh appliquerait les kills de l'ancienne vague).
  if (Number(prevKills.wave) !== w) {
    const reset = resetGalaxyGateWaveKills(u.galaxyGates, id, w);
    u.galaxyGates = reset.state;
  }
  saveUser(u);
  return { ok: true, user: u };
}

// ✅ Enregistre 1 NPC du plan de vague éliminé (GG en cours).
// Persistance immédiate (saveUser synchrone) : un refresh juste après le
// kill doit retrouver le compteur, contrairement à markProgressDirty (15 s).
export function recordCurrentUserGalaxyGateWaveKill(gateId, wave, count = 1, currentUser = null, npcType = null) {
  const u = currentUser || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const id = String(gateId || "").toLowerCase();
  if (u.galaxyGates.active !== id) return { ok: false, error: "Galaxy Gate inactive." };
  const result = recordGalaxyGateWaveKill(u.galaxyGates, id, wave, count, npcType);
  if (!result.ok) return { ok: false, error: "Galaxy Gate inconnue." };
  u.galaxyGates = result.state;
  // ✅ source "progress" : le moteur ne recharge pas tout l'équipement à
  // chaque kill (pas de freeze en combat), comme les sauvegardes périodiques.
  saveUser(u, { source: "progress" });
  return { ok: true, user: u, wave: result.wave, killed: result.killed };
}

// ✅ Lecture des kills intra-vague (0 si aucune progression).
export function getCurrentUserGalaxyGateWaveKills(gateId) {
  const u = getCurrentUserFull();
  if (!u) return { wave: 0, killed: 0 };
  return getGalaxyGateWaveKills(u.galaxyGates, String(gateId || "").toLowerCase());
}

// ✅ Purge explicite des kills intra-vague (sécurité, ex : reset manuel).
export function clearCurrentUserGalaxyGateWaveKills(gateId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const result = clearGalaxyGateWaveKills(u.galaxyGates, gateId);
  if (!result.ok) return { ok: false, error: "Galaxy Gate inconnue." };
  u.galaxyGates = result.state;
  saveUser(u);
  return { ok: true, user: u };
}

// ---------------------------
// Hangar API
// ---------------------------
export function setActiveHangar(hangarId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  const hs = Array.isArray(u.hangars) ? u.hangars : [];
  const hid = String(hangarId ?? "");
  const target = hs.find((h) => String(h?.id ?? "") === hid);
  if (!target) return { ok: false, error: "Hangar introuvable." };

  for (const h of hs) h.active = h.id === target.id;
  u.ship = target.shipId || STARTER_SHIP_ID;

  ensureUserShape(u);
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  // ✅ SIGNAL cross-onglet (le jeu va détecter ça et se resync)
  localStorage.setItem("orbit_sync", String(Date.now()));

  return { ok: true, user: u };
}

// ✅ Applique un design (variante cosmétique) à un hangar existant.
// Le hangar garde son id/équipement mais change de modèle visuel.
export function setHangarDesign(hangarId, designId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  if (!hangarId) return { ok: false, error: "Hangar inexistant." };
  if (!designId || designId === "none") {
    designId = null;
  } else {
    designId = String(designId);
  }

  const h = (u.hangars || []).find((x) => x?.id === hangarId);
  if (!h) return { ok: false, error: "Hangar introuvable." };

  const baseId = getShipDesignBaseId(h.shipId) || h.shipId;
  const targetBase =
    designId == null ? baseId : getShipDesignBaseId(designId) || designId;
  if (targetBase !== baseId) {
    return { ok: false, error: "Ce design n'appartient pas à ce vaisseau." };
  }

  if (designId != null) {
    if (designId !== baseId) {
      const owned =
        Array.isArray(u.inventory?.shipDesigns) &&
        (u.inventory.shipDesigns.includes(designId) ||
          (Array.isArray(u.inventory?.ships) && u.inventory.ships.includes(designId)));
      if (!owned) return { ok: false, error: "Design non possédé." };
    }
  }

  h.shipId = designId == null ? baseId : designId;

  // préserve l'équipement en le re-normalisant sur le nouveau modèle
  const prevFit = h.fits?.[h.activeConfig || "1"] || h.fit || null;
  h.fits ??= {};
  h.fits[h.activeConfig || "1"] = normalizeFitForShip(h.shipId, prevFit);
  h.fit = h.fits[h.activeConfig || "1"];

  if ((u.hangars || []).find((x) => x.id === h.id)?.active || h.active) {
    u.ship = h.shipId;
  }

  ensureUserShape(u);
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  // ✅ SIGNAL cross-onglet (le jeu va détecter ça et se resync)
  localStorage.setItem("orbit_sync", String(Date.now()));

  return { ok: true, user: u };
}

// ---------------------------
// Fit API
// ---------------------------
export function getHangarById(hangarId) {
  const u = getCurrentUserFull();
  if (!u) return null;
  const hid = String(hangarId ?? "");
  return (u.hangars || []).find((x) => String(x?.id ?? "") === hid) || null;
}

/**
 * Sauvegarde un fit complet (draft -> saved)
 */
export function saveHangarFit(hangarId, fitDraft, configNo = null) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  const hid = String(hangarId ?? "");
  const h = (u.hangars || []).find((x) => String(x?.id ?? "") === hid);
  if (!h) return { ok: false, error: "Hangar introuvable." };

  const shipId = h.shipId || u.ship;
  const cfg = Number(configNo ?? h.activeConfig ?? 1) === 2 ? "2" : "1";

  h.fits ??= {};
  h.fits[cfg] = normalizeFitForShip(shipId, fitDraft);

  // Le hangar ne pilote jamais la config en jeu : on ne touche à activeConfig
  // que si on sauvegarde la config déjà active (miroir h.fit à jour).
  // Changer 1/2 dans le hangar reste local au hangar (voir PROFILE setFitModalConfig).
  if (String(h.activeConfig ?? "1") === cfg) {
    h.fit = h.fits[cfg];
  }

  ensureUserShape(u);
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  localStorage.setItem("orbit_sync", String(Date.now()));

  return { ok: true, user: u, config: Number(cfg) };
}

// ---------------------------
// Presets d'équipement (persistés dans le compte, par hangar)
// ---------------------------
function fitPresetGroupOf(u, hangarId) {
  const hid = String(hangarId || "");
  if (!hid) return {};
  const group = u?.fitPresets?.[hid];
  if (!group || typeof group !== "object" || Array.isArray(group)) return {};
  const out = {};
  for (const [name, draft] of Object.entries(group)) {
    out[name] = normalizeFitPresetDraft(draft);
  }
  return out;
}

export function getFitPresets(hangarId) {
  const u = getCurrentUserForMutation();
  if (!u || !hangarId) return {};
  ensureUserShape(u);
  let migrated = false;
  try { migrated = migrateLegacyFitPresets(u); } catch { migrated = false; }
  if (migrated) {
    u.fitPresets = normalizeFitPresets(u.fitPresets);
    saveUser(u);
    writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  }
  return fitPresetGroupOf(u, hangarId);
}

export function saveFitPreset(hangarId, name, draft) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const hid = String(hangarId || "");
  if (!hid) return { ok: false, error: "Hangar inexistant." };
  if (!(u.hangars || []).some((h) => String(h?.id) === hid)) return { ok: false, error: "Hangar introuvable." };
  const cleanName = String(name || "").trim().slice(0, FIT_PRESET_MAX_NAME);
  if (!cleanName) return { ok: false, error: "Donne un nom au preset." };
  if (!draft || typeof draft !== "object") return { ok: false, error: "Configuration invalide." };
  ensureUserShape(u);
  try { migrateLegacyFitPresets(u); } catch {}
  u.fitPresets ??= {};
  u.fitPresets[hid] ??= {};
  u.fitPresets[hid][cleanName] = normalizeFitPresetDraft(draft);
  u.fitPresets = normalizeFitPresets(u.fitPresets);
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  try { localStorage.setItem("orbit_sync", String(Date.now())); } catch {}
  if (netActive()) flushNetUser().catch(() => {});
  return { ok: true, user: u, presets: fitPresetGroupOf(u, hid) };
}

export function deleteFitPreset(hangarId, name) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const hid = String(hangarId || "");
  const cleanName = String(name || "").trim();
  if (!hid || !cleanName) return { ok: false, error: "Choisis un preset." };
  ensureUserShape(u);
  try { migrateLegacyFitPresets(u); } catch {}
  if (!u.fitPresets?.[hid]?.[cleanName]) return { ok: false, error: "Preset introuvable." };
  delete u.fitPresets[hid][cleanName];
  if (!Object.keys(u.fitPresets[hid]).length) delete u.fitPresets[hid];
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  try { localStorage.setItem("orbit_sync", String(Date.now())); } catch {}
  if (netActive()) flushNetUser().catch(() => {});
  return { ok: true, user: u, presets: fitPresetGroupOf(u, hid) };
}

// ---------------------------
// Contrôles téléphone (persistés dans le compte : même disposition sur
// n'importe quel appareil, comme les slots du dock)
// ---------------------------
export function savePhoneControls(data) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const clean = normalizePhoneControls(data);
  if (!clean) return { ok: false, error: "Contrôles invalides." };
  if (!clean.updatedAt) clean.updatedAt = Date.now();
  u.phoneControls = clean;
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  try { localStorage.setItem("orbit_sync", String(Date.now())); } catch {}
  if (netActive()) flushNetUser().catch(() => {});
  return { ok: true, user: u };
}

// Réglages manette (même principe que les contrôles téléphone).
export function saveGamepadSettings(data) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const clean = normalizeGamepadSettings(data);
  if (!clean.updatedAt) clean.updatedAt = Date.now();
  u.gamepad = clean;
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  try { localStorage.setItem("orbit_sync", String(Date.now())); } catch {}
  if (netActive()) flushNetUser().catch(() => {});
  return { ok: true, user: u };
}

// Validate the whole displayed configuration before publishing one account update.
export function saveHangarLoadout(hangarId, { ship, drones = {}, pet = null }, configNo = null) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const hid = String(hangarId ?? "");
  const h = u.hangars.find(entry => String(entry?.id ?? "") === hid);
  if (!h) return { ok: false, error: "Hangar introuvable." };
  const previousPetShieldMax = petShieldCapacity(u);
  const cfg = String(Number(configNo ?? h.activeConfig) === 2 ? 2 : 1);
  const designError = validateDroneDesignFits(u, Object.entries(drones).map(([droneId, fit]) => ({ droneId, fit, configNo: cfg, hangarId: hid })));
  if (designError) return { ok: false, error: designError };
  const usage = new Map();
  const count = id => { if (id) usage.set(id, (usage.get(id) || 0) + 1); };
  const shipFit = normalizeFitForShip(h.shipId, ship);
  for (const [group, ids] of Object.entries(shipFit)) {
    for (const id of ids.filter(Boolean)) {
      if (group === "shipMods") {
        const mod = u.inventory.shipModules.find(entry => entry.id === id);
        if (!mod || String(mod.familyId || getShipModuleFamilyId(mod.shipId)) !== getShipModuleFamilyId(h.shipId)) {
          return { ok: false, error: "Module incompatible avec ce vaisseau." };
        }
      } else {
        const item = findCatalogItem(id);
        const types = { lasers: ["laser"], gens: ["speed", "shield"], extras: ["extra"], particle: ["particle"] };
        if (!item || item.petOnly || !types[group].includes(item.module?.type)) {
          return { ok: false, error: "Équipement incompatible avec le vaisseau." };
        }
      }
      count(id);
    }
  }
  // Extras CPU : un seul de chaque (un seul CPU de réparation).
  {
    const dupError = shipExtraDuplicateError(shipFit.extras, (id) => findCatalogItem(id)?.name || id);
    if (dupError) return { ok: false, error: dupError };
  }
  for (const id of Object.keys(drones)) {
    if (!u.drones.items.some(drone => drone.id === id)) return { ok: false, error: "Drone introuvable." };
  }
  for (const drone of u.drones.items) {
    const prevFit = getDroneFit(drone, h.id, cfg);
    const draftFit = drones[drone.id];
    const value = normalizeDroneFitValue(draftFit
      ? (Object.prototype.hasOwnProperty.call(draftFit, "cosmetic") ? draftFit : { ...draftFit, cosmetic: prevFit?.cosmetic })
      : prevFit, DRONE_TYPES[drone.type].slots);
    count(getDroneDesign(value.ability)?.itemId);
    for (const id of value.equipment.filter(Boolean)) {
      const item = findCatalogItem(id);
      if (!item || item.petOnly || !["laser", "shield"].includes(item.module?.type)) {
        return { ok: false, error: "Équipement incompatible avec les drones." };
      }
      count(id);
    }
    drone.fitsByHangar[hid] ||= {};
    drone.fitsByHangar[hid][cfg] = value;
  }
  if (pet && u.pet?.owned !== true) return { ok: false, error: "P.E.T non possédé." };
  if (u.pet?.owned === true) {
    const level = getPetLevel(u.pet.exp);
    const value = normalizePetFitValue(pet ?? getPetFit(u.pet, h.id, cfg), level);
    if (value.design && !(u.inventory.petDesigns || []).includes(value.design)) return { ok: false, error: "Design P.E.T non possédé." };
    for (const group of ["lasers", "generators", "gears", "protocols"]) {
      for (const id of value[group].filter(Boolean)) {
        const error = petFitSlotError(id, group, level);
        if (error) return { ok: false, error };
        count(id);
      }
    }
    u.pet.fitsByHangar[hid] ||= {};
    u.pet.fitsByHangar[hid][cfg] = value;
  }
  for (const [id, used] of usage) {
    const owned = u.inventory.shipModules.some(mod => mod.id === id) ? 1 : getOwnedCount(u, id);
    if (used > owned) return { ok: false, error: `Trop de "${findCatalogItem(id)?.name || id}" équipés : ${used}/${owned}.` };
  }
  h.fits[cfg] = shipFit;
  if (String(h.activeConfig) === cfg) h.fit = shipFit;
  ensureUserShape(u);
  saveUser(u, { previousPetShieldMax });
  localStorage.setItem("orbit_sync", String(Date.now()));
  return { ok: true, user: u, config: Number(cfg) };
}

// Fenêtre Hangars : « Tout retirer » (hangarId null = tous les hangars) ou
// « Retirer » (un seul hangar). Vide les configurations 1 et 2 : vaisseau
// (lasers, générateurs, extras, particules, modules), drones (équipement,
// design, cosmétique) et P.E.T (lasers, générateurs, gears, protocoles,
// capacité, design). Les objets retournent dans l'inventaire.
export function stripHangarLoadouts(hangarId = null) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const hangars = (Array.isArray(u.hangars) ? u.hangars : []).filter(Boolean);
  const targets = hangarId == null
    ? hangars
    : hangars.filter(h => String(h?.id ?? "") === String(hangarId));
  if (!targets.length) return { ok: false, error: "Hangar introuvable." };
  const previousPetShieldMax = petShieldCapacity(u);
  const petLevel = getPetLevel(u.pet?.exp);
  const drones = Array.isArray(u.drones?.items) ? u.drones.items : [];
  for (const h of targets) {
    const hid = String(h.id ?? "");
    const shipId = h.shipId || u.ship;
    h.fits ??= {};
    for (const cfg of ["1", "2"]) {
      h.fits[cfg] = normalizeFitForShip(shipId, makeEmptyFit(shipId));
      for (const drone of drones) {
        const definition = DRONE_TYPES[drone?.type];
        if (!definition) continue;
        // Ancien cosmétique commun : sinon recopié dans les cases vides.
        delete drone.cosmetic;
        if (!drone.fitsByHangar || typeof drone.fitsByHangar !== "object" || Array.isArray(drone.fitsByHangar)) drone.fitsByHangar = {};
        drone.fitsByHangar[hid] ||= {};
        drone.fitsByHangar[hid][cfg] = normalizeDroneFitValue({ equipment: [], ability: null, cosmetic: null }, definition.slots);
      }
      if (u.pet && typeof u.pet === "object") {
        if (!u.pet.fitsByHangar || typeof u.pet.fitsByHangar !== "object" || Array.isArray(u.pet.fitsByHangar)) u.pet.fitsByHangar = {};
        u.pet.fitsByHangar[hid] ||= {};
        u.pet.fitsByHangar[hid][cfg] = normalizePetFitValue({}, petLevel);
      }
    }
    h.fit = h.fits[String(getHangarActiveConfigNo(h))];
  }
  ensureUserShape(u);
  saveUser(u, { previousPetShieldMax });
  localStorage.setItem("orbit_sync", String(Date.now()));
  return { ok: true, user: u, hangars: targets.length };
}

export function setActiveHangarConfig(hangarId, configNo) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  const hid = String(hangarId ?? "");
  const h = (u.hangars || []).find((x) => String(x?.id ?? "") === hid);
  if (!h) return { ok: false, error: "Hangar introuvable." };
  const previousPetShieldMax = petShieldCapacity(u);

  const cfg = Number(configNo) === 2 ? 2 : 1;
  const shipId = h.shipId || u.ship;

  h.fits ??= {};
  h.fits["1"] = normalizeFitForShip(shipId, h.fits["1"] || h.fit || makeEmptyFit(shipId));
  h.fits["2"] = normalizeFitForShip(shipId, h.fits["2"] || makeEmptyFit(shipId));

  const previousConfig = Number(h.activeConfig) === 2 ? 2 : 1;
  h.activeConfig = cfg;
  h.fit = h.fits[String(cfg)];

  ensureUserShape(u);
  saveUser(u, { previousPetShieldMax });
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  localStorage.setItem("orbit_sync", String(Date.now()));
  if (previousConfig !== cfg) {
    try { window.dispatchEvent(new CustomEvent("orbit:config-switched", { detail: { config: cfg } })); } catch {}
  }

  return { ok: true, user: u, config: cfg };
}

export function getActiveHangarCombatStats() {
  const u = getCurrentUserFull();
  if (!u) return null;

  const h = getActiveHangar(u);
  if (!h) return null;

  const shipId = h.shipId || u.ship;
  const fit = clampFitToSlots(shipId, getHangarActiveFit(h) || {});
  const slots = fitSlotsWithExtras(getShipSlots(shipId), fit.extras);

  const { dmg, bonusSpeed, bonusShield, bonusAbsorb } = computeCombatFromFit(fit);

  return {
    shipId,
    slots,
    fit,

    totalLaserDamage: dmg,
    bonusSpeed,
    bonusShield,
    bonusAbsorb,

    extras: fit.extras.filter(Boolean),
  };
}

// ---------------------------
// ✅ Position/Map API (par hangar actif)
// ---------------------------

export function getActiveHangarLastPos() {
  const u = getCurrentUserFull();
  if (!u) return null;

  const h = getActiveHangar(u);
  if (!h) return null;

  return h.lastPos || null;
}

export function clearActiveHangarPos() {
  const u = getCurrentUserFull();
  if (!u) return { ok: false, error: "Non connecté." };

  const h = getActiveHangar(u);
  if (!h) return { ok: false, error: "Hangar introuvable." };

  h.lastPos = null;

  saveUser(u);
  return { ok: true };
}

export function getActiveHangarLastMap() {
  const u = getCurrentUserFull();
  if (!u) return null;

  const h = getActiveHangar(u);
  if (!h) return null;

  return h.lastMap || null;
}

export function saveActiveHangarMap(mapId) {
  const u = getCurrentUserFull();
  if (!u) return { ok: false, error: "Non connecté." };

  const h = getActiveHangar(u);
  if (!h) return { ok: false, error: "Hangar introuvable." };

  h.lastMap = String(mapId || "").toLowerCase() || null;

  saveUser(u);
  return { ok: true };
}

const LIVE_HANGAR_STATE_KEY = "orbit_live_hangar_state_v1";

// Ratio vie/bouclier enregistré. Absent = null, jamais 0 : Number(null) vaut 0
// et un compte neuf démarrerait coque vide.
function vitalityRatio(value) {
  if (value == null || value === "") return null;
  const ratio = Number(value);
  return Number.isFinite(ratio) ? ratio : null;
}

function stageLiveHangarState(user, hangar) {
  try {
    if (!user?.id || !hangar?.id || typeof sessionStorage === "undefined") return;
    const all = safeParse(sessionStorage.getItem(LIVE_HANGAR_STATE_KEY), {});
    // rev : revision du compte au moment du snapshot. Toute sauvegarde ou
    // adoption serveur posterieure la change -> le snapshot devient caduc.
    // (Plus fiable que comparer Date.now() local a un updatedAt serveur.)
    all[`${user.id}:${hangar.id}`] = {
      at: Date.now(), rev: Math.floor(Number(user.revision) || 0), pos: hangar.lastPos || null, map: hangar.lastMap || null,
      hpPct: vitalityRatio(hangar.lastHpPct),
      shPct: vitalityRatio(hangar.lastShPct),
    };
    sessionStorage.setItem(LIVE_HANGAR_STATE_KEY, JSON.stringify(all));
  } catch {}
}

function hangarStateView(user, hangar) {
  let staged = null;
  try {
    const all = safeParse(sessionStorage.getItem(LIVE_HANGAR_STATE_KEY), {});
    const candidate = all[`${user?.id}:${hangar?.id}`];
    const fresh = candidate?.rev != null
      ? Number(candidate.rev) === Math.floor(Number(user?.revision) || 0)
      : Number(candidate?.at) > Number(user?.updatedAt || 0); // ancien format
    if (candidate && fresh) staged = candidate;
  } catch {}
  return {
    pos: staged?.pos || hangar?.lastPos || null,
    map: staged?.map || hangar?.lastMap || null,
    hpPct: vitalityRatio(staged?.hpPct) ?? vitalityRatio(hangar?.lastHpPct),
    shPct: vitalityRatio(staged?.shPct) ?? vitalityRatio(hangar?.lastShPct),
  };
}

// Spectacle de feux d'artifice : jamais sauvegardé comme position (la
// dernière position reste celle d'avant le saut, près du portail de la X-2).
function isUnsavedShowMap(mapId) {
  return String(mapId || "").toLowerCase() === "fireworks";
}

export function saveActiveHangarState(x, y, mapId, hpPct, shPct, options = {}) {
  if (isUnsavedShowMap(mapId)) return { ok: true, skipped: true };
  const u = getCurrentUserFull();
  if (!u) return { ok: false, error: "Non connecté." };

  const h = getActiveHangar(u);
  if (!h) return { ok: false, error: "Hangar introuvable." };

  const px = Number(x);
  const py = Number(y);
  if (Number.isFinite(px) && Number.isFinite(py)) {
    h.lastPos = { x: px, y: py };
  }

  if (mapId) {
    h.lastMap = String(mapId).toLowerCase();
  }

  // ✅ persiste la vitalité (ratio vie/bouclier) pour la restaurer après un refresh
  if (vitalityRatio(hpPct) != null) h.lastHpPct = Math.max(0, Math.min(1, Number(hpPct)));
  if (vitalityRatio(shPct) != null) h.lastShPct = Math.max(0, Math.min(1, Number(shPct)));

  // La position est sauvegardée périodiquement et ne modifie aucune vue UI.
  if (options.deferred === true) {
    stageLiveHangarState(u, h);
    return { ok: true, deferred: true };
  }
  saveUser(u, { notify: false });
  return { ok: true };
}

export function getActiveHangarState() {
  const u = getCurrentUserFull();
  if (!u) return { pos: null, map: null };

  const h = getActiveHangar(u);
  if (!h) return { pos: null, map: null };

  return hangarStateView(u, h);
}

// ---------------------------
// Compat exports
// ---------------------------
export function getCurrentUserPublic() {
  return getCurrentUser();
}

export function _dangerResetAll() {
  localStorage.removeItem(USERS_KEY);
  localStorage.removeItem(CUR_KEY);
  return { ok: true };
}

// En multi, toute la boutique catalogue est calculée et enregistrée par le
// serveur. Les gains gratuits (enchères/récompenses) gardent le chemin interne.
export async function buyShopItem(itemId, requestedQuantity = 1, options = {}) {
  const item = findCatalogItem(itemId);
  const out = netActive() && item && options.free !== true
    ? await apiShopBuyItem(itemId, requestedQuantity, options)
    : buyItem(itemId, requestedQuantity, options);
  // Guide du pilote (UI_TUTORIAL) : étape « acheter en boutique ».
  if (out?.ok && options.free !== true && typeof window !== "undefined") {
    try { window.dispatchEvent(new CustomEvent("orbit:tutorial", { detail: "buy" })); } catch {}
  }
  return out;
}

// Fenêtre Amélioration : +1 niveau sur `quantity` exemplaires libres.
// En multi le serveur fait foi ; hors ligne, même règle sur le compte local.
export async function upgradeEquipmentItem(itemId, quantity = 1, options = {}) {
  if (netActive()) return apiItemUpgrade(String(itemId || ""), quantity, options);
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const result = applyItemUpgrade(u, String(itemId || ""), quantity, findCatalogItem, options);
  if (result.error) return { ok: false, error: result.error };
  ensureUserShape(u);
  saveUser(u);
  try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: u.id, revision: u.revision, source: "upgrade" } })); } catch {}
  return { ...result, ok: true, user: u };
}

export function sellItem(itemId, qty = 1, options = {}) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  itemId = String(itemId || "");
  qty = Math.max(1, Number(qty || 1) | 0);

  // Munitions lasers / roquettes : stock réel (u.ammo / u.rockets),
  // prix au prorata du pack catalogue (50 %, comme les équipements).
  const ammoPack = ammoPackUnitPrice(itemId);
  if (isItemLocked(u, itemLockKey(ammoPack ? "ammo" : "equipment", itemId))) return { ok: false, error: ITEM_LOCKED_ERROR };
  if (ammoPack && itemId !== "x1") {
    const store = ammoPack.field === "rockets"
      ? (u.rockets && typeof u.rockets === "object" ? u.rockets : null)
      : (u.ammo && typeof u.ammo === "object" ? u.ammo : null);
    if (!store || !Object.prototype.hasOwnProperty.call(store, itemId)) return { ok: false, error: "Item introuvable." };
    const stock = Math.floor(Number(store[itemId]) || 0);
    if (!Number.isFinite(stock) || stock < qty) return { ok: false, error: "Pas assez de munitions." };
    const gain = ammoPack.unit * qty;
    store[itemId] = stock - qty;
    if (ammoPack.field === "ammo" && u.ammoActive !== "x1" && !(Number(u.ammo[u.ammoActive] || 0) > 0)) {
      u.ammoActive = "x1";
      u.ammo.active = "x1";
      // Repli de sélection : noté (sinon un 409 restaure l'ancienne).
      noteNetSelection({ ammoActive: "x1" });
    }
    u.credits = Number(u.credits || 0) + gain;
    try {
      noteNetConsumption(ammoPack.field, itemId, qty);
    } catch {}
    ensureUserShape(u);
    saveUser(u);
    writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
    return { ok: true, user: u, gain, gainEach: ammoPack.unit, stripped: 0, ammoSold: { field: ammoPack.field, id: itemId, left: store[itemId] } };
  }

  const it = findCatalogItem(itemId);
  if (!it) return { ok: false, error: "Item introuvable." };

  // pas de vente de ships ici
  if (it.ship) return { ok: false, error: "Impossible de vendre un vaisseau ici." };

  // pas de vente de designs ici
  if (it.design || it.petDesign) return { ok: false, error: "Impossible de vendre un design." };

  // pas de vente de P.E.T ici (unique)
  if (it.pet) return { ok: false, error: "Impossible de vendre un P.E.T." };

  // pas de revente des tickets (ex : relance module : consommable de roulette gratuite).
  if (it.ticket) return { ok: false, error: "Les tickets ne peuvent pas être vendus." };

  const price = Number(it.price || 0);
  if (!Number.isFinite(price) || price <= 0) return { ok: false, error: "Prix invalide." };

  const owned = getOwnedCount(u, itemId);
  if (owned < qty) return { ok: false, error: "Pas assez d'exemplaires." };

  // Configurations can reuse copies, but a sale must leave enough for each one.
  let reserved = countReservedCopies(u, itemId);
  let stripped = 0;
  if (owned - qty < reserved) {
    if (!options || options.force !== true) {
      return { ok: false, error: "Objet équipé : retire-le et applique les changements avant de le vendre.", equipped: reserved };
    }
    // Vente forcée : on retire l'objet de partout où il est monté, puis on vend.
    stripped = stripItemFromStoredFits(u, itemId);
    reserved = countReservedCopies(u, itemId);
  }
  if (owned - qty < reserved) return { ok: false, error: "Objet équipé : retire-le et applique les changements avant de le vendre.", equipped: reserved };

  const gainEach = Math.floor(price * 0.5);
  const gain = gainEach * qty;

  incCount(u, itemId, -qty);
  if (u.inventory?.counts?.[itemId] <= 0) delete u.inventory.counts[itemId];

  u.credits = Number(u.credits || 0) + gain;

  // Mode multi : la vente doit survivre à un 409 (sinon le merge ressuscite
  // l'objet et le canon retire les crédits = rollback + duplication).
  noteNetEquipmentSold({ counts: { [itemId]: qty }, credits: gain });

  if (Array.isArray(u.inventory?.modules)) {
    if (!u.inventory.counts?.[itemId]) {
      u.inventory.modules = u.inventory.modules.filter((x) => x !== itemId);
    }
  }

  ensureUserShape(u);
  saveUser(u);

  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  return { ok: true, user: u, gain, gainEach, stripped };
}

// Vente depuis l'Inventaire : items = [{ kind, id, quantity }] (module : id =
// clé de groupe). Les copies montées sont retirées des équipements.
export async function sellInventoryItems(items) {
  if (netActive()) return apiShopSellMany(items);
  const total = { ok: true, gain: 0, stripped: 0, ammoSold: null };
  for (const [index, { kind, id, quantity }] of items.entries()) {
    const out = kind === "module" ? sellShipModules(id, quantity, { force: true }) : sellItem(id, quantity, { force: true });
    if (!out.ok) return { ...out, failedIndex: index };
    total.gain += out.gain;
    total.stripped += Number(out.stripped) || 0;
    total.ammoSold = out.ammoSold || total.ammoSold;
  }
  return { ...total, user: getCurrentUserFull() };
}

// Pose ou retire le cadenas d'objets de l'inventaire.
export async function setInventoryLocks(keys, locked) {
  if (netActive()) return apiItemLock(keys, locked);
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const error = setItemLocks(u, keys, locked);
  if (error) return { ok: false, error };
  saveUser(u);
  return { ok: true, user: u };
}

// ---------------------------
// ✅ Vente depuis l'inventaire : réservations, retraits forcés, usages
// ---------------------------

// Nombre d'exemplaires réservés par l'équipement (max par hangar/config,
// les configs pouvant réutiliser les mêmes copies).
function countReservedCopies(u, itemId) {
  const id = String(itemId || "");
  let reserved = 0;
  for (const h of u?.hangars || []) {
    for (const cfg of ["1", "2"]) {
      const fit = h?.fits?.[cfg] || {};
      const equipped = [...(fit.lasers || []), ...(fit.gens || []), ...(fit.extras || []), ...(fit.particle || [])];
      for (const drone of u?.drones?.items || []) {
        const eq = getDroneFit(drone, h?.id, cfg)?.equipment;
        if (Array.isArray(eq)) equipped.push(...eq);
      }
      if (u?.pet?.owned === true) {
        const pet = getPetFit(u.pet, h?.id, cfg) || {};
        for (const group of ["lasers", "generators", "gears", "protocols"]) {
          if (Array.isArray(pet[group])) equipped.push(...pet[group]);
        }
      }
      reserved = Math.max(reserved, equipped.filter((entry) => String(entry || "") === id).length);
    }
  }
  return reserved;
}

function stripIdFromArrayValues(values, id) {
  let removed = 0;
  const next = (Array.isArray(values) ? values : []).map((value) => {
    if (value && String(value) === id) {
      removed += 1;
      return null;
    }
    return value;
  });
  return { next, removed };
}

// Retire un équipement de tous les fits où il est monté (vaisseaux, drones,
// P.E.T, configs 1/2, formats legacy inclus). Retourne les copies retirées.
function stripItemFromStoredFits(u, itemId) {
  const id = String(itemId || "");
  if (!u || !id) return 0;
  let removed = 0;
  for (const h of u.hangars || []) {
    for (const cfg of ["1", "2"]) {
      const fit = h?.fits?.[cfg];
      if (!fit || typeof fit !== "object") continue;
      for (const group of ["lasers", "gens", "extras", "particle"]) {
        if (!Array.isArray(fit[group])) continue;
        const { next, removed: n } = stripIdFromArrayValues(fit[group], id);
        if (n > 0) {
          fit[group] = compactFitArray(next, fit[group].length);
          removed += n;
        }
      }
    }
  }
  const fixDroneFit = (fit) => {
    if (!fit || typeof fit !== "object" || !Array.isArray(fit.equipment)) return;
    const { next, removed: n } = stripIdFromArrayValues(fit.equipment, id);
    if (n > 0) {
      fit.equipment = compactDroneEquipment(next, fit.equipment.length);
      removed += n;
    }
  };
  for (const drone of u.drones?.items || []) {
    for (const perHangar of Object.values(drone?.fitsByHangar || {})) {
      if (!perHangar || typeof perHangar !== "object") continue;
      fixDroneFit(perHangar["1"]);
      fixDroneFit(perHangar["2"]);
    }
    if (drone?.fits && typeof drone.fits === "object" && !Array.isArray(drone.fits)) {
      fixDroneFit(drone.fits["1"]);
      fixDroneFit(drone.fits["2"]);
    }
    fixDroneFit(drone?.fit);
  }
  const pet = u.pet?.owned === true ? u.pet : null;
  if (pet) {
    const fixPetFit = (fit) => {
      if (!fit || typeof fit !== "object") return;
      let n = 0;
      for (const group of ["lasers", "generators", "gears", "protocols"]) {
        if (!Array.isArray(fit[group])) continue;
        const r = stripIdFromArrayValues(fit[group], id);
        if (r.removed > 0) {
          fit[group] = r.next;
          n += r.removed;
        }
      }
      if (n > 0) {
        const compacted = compactPetFit(fit);
        for (const group of ["lasers", "generators", "gears", "protocols"]) {
          if (Array.isArray(compacted[group])) fit[group] = compacted[group];
        }
        removed += n;
      }
    };
    for (const perHangar of Object.values(pet.fitsByHangar || {})) {
      if (!perHangar || typeof perHangar !== "object") continue;
      fixPetFit(perHangar["1"]);
      fixPetFit(perHangar["2"]);
    }
    if (pet.fits && typeof pet.fits === "object" && !Array.isArray(pet.fits)) {
      fixPetFit(pet.fits["1"]);
      fixPetFit(pet.fits["2"]);
    }
    fixPetFit(pet.fit);
  }
  return removed;
}

// Où un équipement est-il monté ? Pour le dialogue de vente (forcée).
export function describeItemUsage(itemId) {
  const u = getCurrentUserFull();
  const id = String(itemId || "");
  const places = [];
  if (!u || !id) return { places, occurrences: 0, reserved: 0 };
  const countIn = (arr) => (Array.isArray(arr) ? arr.filter((v) => v && String(v) === id).length : 0);
  let occurrences = 0;
  for (const h of u.hangars || []) {
    const cfgs = [];
    let n = 0;
    for (const cfg of ["1", "2"]) {
      const fit = h?.fits?.[cfg] || {};
      const c = ["lasers", "gens", "extras", "particle"].reduce((s, g) => s + countIn(fit[g]), 0);
      if (c > 0) {
        cfgs.push(cfg === "2" ? "config 2" : "config 1");
        n += c;
      }
    }
    if (n > 0) {
      const shipName = getShipPackById(h?.shipId)?.name || String(h?.shipId || "Vaisseau");
      places.push(`Vaisseau « ${shipName} » (${cfgs.join(" + ")}) — ${n}×`);
      occurrences += n;
    }
    // Modules montés (shipMods) : même item, autre groupe de fit.
    const modCfgs = [];
    let modN = 0;
    for (const cfg of ["1", "2"]) {
      const arr = h?.fits?.[cfg]?.shipMods;
      const c = countIn(arr);
      if (c > 0) {
        modCfgs.push(cfg === "2" ? "config 2" : "config 1");
        modN += c;
      }
    }
    if (modN > 0) {
      const shipName = getShipPackById(h?.shipId)?.name || String(h?.shipId || "Vaisseau");
      places.push(`Vaisseau « ${shipName} » (modules, ${modCfgs.join(" + ")}) — ${modN}×`);
      occurrences += modN;
    }
  }
  const seenFits = new Set();
  (u.drones?.items || []).forEach((drone, index) => {
    let n = 0;
    const scan = (fit) => {
      if (!fit || typeof fit !== "object" || seenFits.has(fit)) return;
      seenFits.add(fit);
      n += countIn(fit.equipment);
    };
    for (const perHangar of Object.values(drone?.fitsByHangar || {})) {
      if (!perHangar || typeof perHangar !== "object") continue;
      scan(perHangar["1"]);
      scan(perHangar["2"]);
    }
    if (drone?.fits && typeof drone.fits === "object" && !Array.isArray(drone.fits)) {
      scan(drone.fits["1"]);
      scan(drone.fits["2"]);
    }
    scan(drone?.fit);
    if (n > 0) {
      const typeName = DRONE_TYPES[drone?.type]?.name || String(drone?.type || "?");
      places.push(`Drone ${index + 1} (${typeName}) — ${n}×`);
      occurrences += n;
    }
  });
  if (u.pet?.owned === true) {
    let n = 0;
    const scan = (fit) => {
      if (!fit || typeof fit !== "object" || seenFits.has(fit)) return;
      seenFits.add(fit);
      for (const group of ["lasers", "generators", "gears", "protocols"]) n += countIn(fit[group]);
    };
    for (const perHangar of Object.values(u.pet?.fitsByHangar || {})) {
      if (!perHangar || typeof perHangar !== "object") continue;
      scan(perHangar["1"]);
      scan(perHangar["2"]);
    }
    if (u.pet?.fits && typeof u.pet.fits === "object" && !Array.isArray(u.pet.fits)) {
      scan(u.pet.fits["1"]);
      scan(u.pet.fits["2"]);
    }
    scan(u.pet?.fit);
    if (n > 0) {
      places.push(`P.E.T — ${n}×`);
      occurrences += n;
    }
  }
  return { places, occurrences, reserved: countReservedCopies(u, id) };
}

// Prix unitaire catalogue d'un pack de munitions (50 %, prorata de la taille
// du pack). Retourne { unit, field, size } ou null si invendable.
function ammoPackUnitPrice(itemId) {
  const id = String(itemId || "");
  if (!id || id === "x1") return null;
  const laserPack = findCatalogItem(`ammo_${id}`);
  const laserSize = laserPack?.give?.ammo?.[id];
  if (laserPack && laserSize != null) {
    const price = Number(laserPack.price) || 0;
    const size = Math.max(1, Math.floor(Number(laserSize) || 1));
    return price > 0 ? { unit: Math.floor(price * 0.5 / size), field: "ammo", size } : null;
  }
  const rocketPack = findCatalogItem(`rocket_${id}`);
  const rocketSize = rocketPack?.give?.rockets?.[id];
  if (rocketPack && rocketSize != null) {
    const price = Number(rocketPack.price) || 0;
    const size = Math.max(1, Math.floor(Number(rocketSize) || 1));
    return price > 0 ? { unit: Math.floor(price * 0.5 / size), field: "rockets", size } : null;
  }
  return null;
}

// Total investi en relances d'un module (crédits réellement dépensés).
// Les relances payées par ticket ne coûtent aucun crédit : elles ne doivent
// PAS augmenter le prix de revente. Le cumul est stocké sur le module
// (rerollCredits) ; le compteur rerolls continue lui d'augmenter (même avec
// un ticket) car il sert à la progression du coût de la prochaine relance.
export function moduleRerollInvested(module) {
  const explicit = Number(module?.rerollCredits);
  if (Number.isFinite(explicit) && explicit >= 0) {
    return Math.floor(explicit);
  }
  // Compat : anciennes sauvegardes sans rerollCredits (tout était en crédits).
  const rerolls = Math.max(0, Math.floor(Number(module?.rerolls) || 0));
  const base = Math.max(0, Math.floor(Number(MODULE_ROLL_COST) || 0));
  let total = 0;
  for (let i = 0; i < rerolls; i++) {
    total += base * Math.pow(5, i + 1);
  }
  return total;
}

// Prix de revente d'un module : base rareté (entière) + crédits de relance / 2.
// Seuls les crédits dépensés comptent (tickets exclus via rerollCredits).
// Ex : commun sans relance → 500 k ; légendaire 4 relances crédits → 2,5 M + 390 M.
export function moduleSellUnitPrice(module) {
  const rarity = getModuleRarity(module?.bonuses?.length);
  const base = Number(MODULE_SELL_PRICES[rarity]) || 0;
  return base + Math.floor(moduleRerollInvested(module) * 0.5);
}

// Clé de groupage des modules strictement identiques (même que l'inventaire).
// Inclut rerolls + crédits investis : deux modules aux mêmes bonus mais avec
// des historiques de paiement différents n'ont pas le même prix de revente
// ni le même coût de prochaine relance, donc pas le même slot.
export function shipModuleGroupKey(module) {
  return JSON.stringify({
    t: module?.type || "",
    tier: module?.tier || "",
    ship: module?.shipId || "",
    b: module?.bonuses || [],
    r: Math.max(0, Math.floor(Number(module?.rerolls) || 0)),
    c: moduleRerollInvested(module),
  });
}

// Gain unitaire à la vente (même calcul que les fonctions de vente).
// module = objet module pour kind === "module".
export function sellUnitPrice(kind, id, module = null) {
  const key = String(id || "");
  if (!key) return 0;
  if (kind === "equipment") {
    const item = findCatalogItem(key);
    // Consommés dès l'achat ou stock à part : pas de revente (comme le serveur).
    if (item?.petFuel || item?.give?.bootyKeys) return 0;
    const price = Number(item?.price) || 0;
    return price > 0 ? Math.floor(price * 0.5) : 0;
  }
  if (kind === "ammo") {
    return ammoPackUnitPrice(key)?.unit || 0;
  }
  if (kind === "module") {
    return moduleSellUnitPrice(module);
  }
  return 0;
}

// Vente de modules de vaisseau (groupe identique). Les copies montées dans
// les shipMods exigent force:true (retrait partout, comme les équipements).
export function sellShipModules(groupKey, qty = 1, options = {}) {
  const u = getCurrentUserForMutation();
  const key = String(groupKey || "");
  qty = Math.max(1, Math.floor(Number(qty) || 0));
  if (!u || !key) return { ok: false, error: "Non connecté." };
  if (isItemLocked(u, itemLockKey("module", key))) return { ok: false, error: ITEM_LOCKED_ERROR };
  const all = Array.isArray(u.inventory?.shipModules) ? u.inventory.shipModules : [];
  const owned = all.filter((m) => shipModuleGroupKey(m) === key);
  if (owned.length < qty) return { ok: false, error: "Pas assez d'exemplaires." };
  const unit = moduleSellUnitPrice(owned[0]);
  if (!(unit > 0)) return { ok: false, error: "Ce module ne se vend pas ici." };
  const mountedIds = new Set();
  for (const h of u.hangars || []) {
    for (const cfg of ["1", "2"]) {
      const arr = h?.fits?.[cfg]?.shipMods;
      if (Array.isArray(arr)) {
        for (const mid of arr) if (mid) mountedIds.add(String(mid));
      }
    }
  }
  const free = owned.filter((m) => !mountedIds.has(String(m?.id)));
  let toSell = free.slice(0, qty).map((m) => String(m?.id));
  let stripped = 0;
  if (toSell.length < qty) {
    if (!options || options.force !== true) {
      return { ok: false, error: "Module équipé : retire-le des vaisseaux ou force la vente.", equipped: owned.length - free.length };
    }
    const rest = owned.filter((m) => mountedIds.has(String(m?.id)) && !toSell.includes(String(m?.id))).slice(0, qty - toSell.length);
    for (const m of rest) {
      const mid = String(m?.id);
      for (const h of u.hangars || []) {
        for (const cfg of ["1", "2"]) {
          const fit = h?.fits?.[cfg];
          if (!fit || !Array.isArray(fit.shipMods)) continue;
          const { next, removed } = stripIdFromArrayValues(fit.shipMods, mid);
          if (removed > 0) {
            fit.shipMods = compactFitArray(next, fit.shipMods.length);
            stripped += removed;
          }
        }
      }
      toSell.push(mid);
    }
  }
  if (toSell.length < qty) return { ok: false, error: "Pas assez d'exemplaires." };
  const sellSet = new Set(toSell);
  // Gain calculé module par module (chaque module a son propre historique
  // de crédits dépensés ; les tickets ne comptent pas).
  const byId = new Map(owned.map((m) => [String(m?.id), m]));
  let gain = 0;
  for (const mid of toSell) gain += moduleSellUnitPrice(byId.get(mid) || owned[0]);
  const unitAvg = Math.floor(gain / Math.max(1, toSell.length));
  u.inventory.shipModules = all.filter((m) => !sellSet.has(String(m?.id)));
  // L'historique des tirages (boutique) ne garde pas les modules vendus.
  if (Array.isArray(u.inventory?.moduleRollHistory)) {
    u.inventory.moduleRollHistory = u.inventory.moduleRollHistory.filter((h) => !sellSet.has(String(h?.id)));
  }
  u.credits = Number(u.credits || 0) + gain;
  // Mode multi : idem ci-dessus (union des modules au merge sinon).
  noteNetEquipmentSold({ moduleIds: toSell, credits: gain });
  ensureUserShape(u);
  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  return { ok: true, user: u, gain, gainEach: unitAvg, quantity: toSell.length, stripped };
}

export async function sellShipModulesOnline(groupKey, qty = 1, options = {}) {
  if (netActive()) return apiShopSell("module", groupKey, qty, options);
  return sellShipModules(groupKey, qty, options);
}

// ---------------------------
// ✅ Tirages quotidiens (nouveaux modules uniquement, relances illimitées)
// ---------------------------
function moduleDailyKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function normalizeModuleDailyRolls(v) {
  const today = moduleDailyKey();
  // En ligne, le serveur arbitre le quota : sa journée fait foi, pas celle
  // du navigateur. Sinon, autour de minuit (ou en cas de décalage d'horloge),
  // l'affichage local repasse à 20/20 alors que le serveur refuse les tirages.
  try {
    if (typeof netModuleQuota === "function") {
      const server = netModuleQuota();
      if (server && typeof server.day === "string") {
        if (server.day !== today) return { day: server.day, count: server.count };
        const localCount = v && v.day === today ? Math.max(0, Math.floor(Number(v.count) || 0)) : 0;
        return { day: today, count: Math.max(localCount, server.count) };
      }
    }
  } catch {}
  const count = v && v.day === today ? Math.max(0, Math.floor(Number(v.count) || 0)) : 0;
  return { day: today, count };
}

// { used, limit, left } pour l'utilisateur donné (jour calendaire local).
export function moduleDailyRollInfo(u) {
  const s = normalizeModuleDailyRolls(u?.stats?.moduleDailyRolls);
  const limit = Math.max(0, Math.floor(Number(MODULE_DAILY_ROLL_LIMIT) || 0));
  return { used: s.count, limit, left: Math.max(0, limit - s.count) };
}

// ---------------------------
// ✅ Roulette ship modules
// ---------------------------
export function buyModuleRoll(cost = 250000) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  // Ticket de relance prioritaire : une roulette gratuite.
  const tickets = Math.max(0, Math.floor(Number(u.inventory?.counts?.["ticket_module_reroll"]) || 0));
  if (tickets > 0) {
    incCount(u, "ticket_module_reroll", -1);
    // Ticket consommé : sinon un 409 le ressuscite (relance gratuite).
    noteNetEquipmentSold({ counts: { ticket_module_reroll: 1 } });
    ensureUserShape(u);
    saveUser(u);
    writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
    return { ok: true, user: u, ticket: true };
  }

  cost = Math.max(0, Number(cost || 0));
  if (u.credits < cost) return { ok: false, error: "Crédits insuffisants." };

  u.credits -= cost;
  noteNetPurchase(cost);

  ensureUserShape(u);
  saveUser(u);
  if (netActive()) flushNetUser().catch(() => {});
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  return { ok: true, user: u };
}

export function addShipModule(moduleObj) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  ensureUserShape(u);

  if (!moduleObj || typeof moduleObj !== "object") {
    return { ok: false, error: "Module invalide." };
  }

  u.inventory.shipModules.push(moduleObj);
  u.inventory.moduleRollHistory.push({ ...moduleObj });

  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  return { ok: true, user: u };
}

// ✅ Reroll : remplace le module précédent en inventaire, mais l'historique
// reste APPEND-ONLY (on ne supprime jamais l'ancien tirage : la pastille
// reroll est simplement désactivée quand le module n'est plus possédé).
// Conserve les crédits déjà investis (les tickets n'en ajoutent pas).
export function replaceShipModule(oldId, newModule) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  ensureUserShape(u);

  if (!newModule || typeof newModule !== "object") {
    return { ok: false, error: "Module invalide." };
  }

  let carriedCredits = 0;
  let carriedRerolls = 0;
  let oldKey = "";
  if (oldId) {
    const old = (u.inventory?.shipModules || []).find((m) => String(m?.id) === String(oldId));
    if (old) {
      oldKey = shipModuleGroupKey(old);
      carriedCredits = moduleRerollInvested(old);
      carriedRerolls = Math.max(0, Math.floor(Number(old?.rerolls) || 0));
    }
    u.inventory.shipModules = u.inventory.shipModules.filter((m) => m?.id !== oldId);
  }
  if (!Number.isFinite(Number(newModule.rerolls))) newModule.rerolls = carriedRerolls;
  if (!Number.isFinite(Number(newModule.rerollCredits))) newModule.rerollCredits = carriedCredits;

  if (oldKey) carryItemLock(u, itemLockKey("module", oldKey), itemLockKey("module", shipModuleGroupKey(newModule)),
    u.inventory.shipModules.some((m) => shipModuleGroupKey(m) === oldKey));
  u.inventory.shipModules.push(newModule);
  u.inventory.moduleRollHistory.push({ ...newModule });

  saveUser(u);
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  return { ok: true, user: u };
}

// ✅ Tirage ATOMIQUE (1 seule sauvegarde) : paiement + ajout du module.
// A appeler AVANT l'animation de la roue : si l'onglet se ferme pendant
// l'animation, le module est déjà persisté (inventaire + historique).
// options.payWith: "ticket" | "credits" | undefined (auto = ticket si dispo).
export function buyAndAddShipModule(cost, moduleObj, options = {}) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  if (!moduleObj || typeof moduleObj !== "object") {
    return { ok: false, error: "Module invalide." };
  }

  ensureUserShape(u);
  if (!Array.isArray(u.inventory.shipModules)) u.inventory.shipModules = [];
  if (!Array.isArray(u.inventory.moduleRollHistory)) u.inventory.moduleRollHistory = [];

  // Limite quotidienne des tirages de NOUVEAUX modules (relances illimitées).
  const daily = normalizeModuleDailyRolls(u.stats?.moduleDailyRolls);
  u.stats.moduleDailyRolls = daily;
  if (daily.count >= MODULE_DAILY_ROLL_LIMIT) {
    return { ok: false, error: `Limite quotidienne atteinte (${MODULE_DAILY_ROLL_LIMIT} tirages/jour).`, limit: true };
  }

  const payWith = String(options?.payWith || "auto").toLowerCase();
  const tickets = Math.max(0, Math.floor(Number(u.inventory?.counts?.["ticket_module_reroll"]) || 0));
  let usedTicket = false;
  if (payWith !== "credits" && tickets > 0) {
    incCount(u, "ticket_module_reroll", -1);
    // Ticket consommé : sinon un 409 le ressuscite (relance gratuite).
    noteNetEquipmentSold({ counts: { ticket_module_reroll: 1 } });
    usedTicket = true;
  } else {
    cost = Math.max(0, Number(cost || 0));
    if (u.credits < cost) return { ok: false, error: "Crédits insuffisants." };
    u.credits -= cost;
    noteNetPurchase(cost);
  }

  u.inventory.shipModules.push(moduleObj);
  // Nouveau module : aucun crédit de relance investi.
  if (!Number.isFinite(Number(moduleObj.rerolls))) moduleObj.rerolls = 0;
  if (!Number.isFinite(Number(moduleObj.rerollCredits))) moduleObj.rerollCredits = 0;
  u.inventory.moduleRollHistory.push({
    ...moduleObj,
    rollPayment: usedTicket
      ? { type: "ticket", amount: 1 }
      : { type: "credits", amount: cost },
  });
  u.stats.moduleDailyRolls = { day: daily.day, count: daily.count + 1 };

  saveUser(u);
  if (!usedTicket && netActive()) flushNetUser().catch(() => {});
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  return {
    ok: true,
    user: u,
    ticket: usedTicket,
    payment: usedTicket ? { type: "ticket", amount: 1 } : { type: "credits", amount: cost },
  };
}

export async function buyAndAddShipModuleOnline() {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  return apiModuleOperation("roll");
}

export function buyPassModuleWithKeys(rarityId) {
  const rarity = String(rarityId || "").toLowerCase();
  const map = { common: "mod_common", rare: "mod_rare", epic: "mod_epic", legendary: "mod_legendary" };
  if (!map[rarity]) return { ok: false, error: "Rareté inconnue." };
  return buyPassShopOffer(map[rarity]);
}

// Offre générique de la boutique du passe (modules, ressources, items).
export function buyPassShopOffer(offerId) {
  const offer = getPassShopOffer(offerId);
  if (!offer) return { ok: false, error: "Offre inconnue." };
  let active = false;
  try { active = isHalloweenEventActive(); } catch {}
  if (!active) return { ok: false, error: "Event terminé." };
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  ensureUserShape(u);
  const cost = Math.max(0, Math.floor(Number(offer.cost) || 0));
  const have = Math.max(0, Math.floor(Number(u.inventory?.resources?.battlepass_key) || 0));
  if (offer.kind === "ship" && Array.isArray(u.inventory.ships) && u.inventory.ships.includes(offer.shipId)) {
    return { ok: false, error: "Vaisseau déjà possédé.", user: u };
  }
  if (have < cost) return { ok: false, error: `Clés insuffisantes : ${have} / ${cost}.`, user: u };
  u.inventory.resources.battlepass_key = have - cost;
  noteNetConsumption("ores", "battlepass_key", cost);
  let moduleObj = null;
  if (offer.kind === "module") {
    const forced = PASS_MODULE_FORCED[offer.rarity];
    if (!forced) return { ok: false, error: "Rareté inconnue." };
    if (!Array.isArray(u.inventory.shipModules)) u.inventory.shipModules = [];
    if (!Array.isArray(u.inventory.moduleRollHistory)) u.inventory.moduleRollHistory = [];
    moduleObj = generateShipModule(u, { tier: forced.tier, statCount: forced.statCount });
    moduleObj.rerolls = 0;
    moduleObj.rerollCredits = 0;
    u.inventory.shipModules.push(moduleObj);
    u.inventory.moduleRollHistory.push({ ...moduleObj, rollPayment: { type: "keys", amount: cost } });
  } else if (offer.kind === "resources") {
    u.inventory.resources ||= {};
    const gains = {};
    for (const [resourceId, amount] of Object.entries(offer.resources || {})) {
      const gain = Math.max(0, Math.floor(Number(amount) || 0));
      if (!(gain > 0)) continue;
      u.inventory.resources[resourceId] = Math.max(0, Math.floor(Number(u.inventory.resources[resourceId]) || 0) + gain);
      gains[resourceId] = (gains[resourceId] || 0) + gain;
    }
    if (Object.keys(gains).length) noteNetResourceGain(gains);
  } else if (offer.kind === "item") {
    if (!offer.itemId) return { ok: false, error: "Objet inconnu." };
    incCount(u, offer.itemId, 1);
  } else if (offer.kind === "give") {
    // Lot (hors ligne) : munitions, roquettes, ressources, techs, énergie GG.
    const give = offer.give || {};
    const add = (bag, id, amount) => { bag[id] = Math.max(0, Math.floor(Number(bag[id]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)); };
    u.ammo ||= {}; u.rockets ||= {}; u.techs ||= {}; u.inventory.resources ||= {};
    for (const [id, amount] of Object.entries(give.ammo || {})) if (id !== "x1") add(u.ammo, id, amount);
    for (const [id, amount] of Object.entries(give.rockets || {})) add(u.rockets, id, amount);
    for (const [id, amount] of Object.entries(give.resources || {})) add(u.inventory.resources, id, amount);
    for (const [id, amount] of Object.entries(give.techs || {})) add(u.techs, id, amount);
    const energy = Math.max(0, Math.floor(Number(give.galaxyEnergy) || 0));
    if (energy > 0 && u.galaxyGates) u.galaxyGates.energy = Math.max(0, Math.floor(Number(u.galaxyGates.energy) || 0)) + energy;
  } else if (offer.kind === "ship") {
    u.inventory.ships ??= [];
    u.hangars ??= [];
    u.inventory.ships.push(offer.shipId);
    if (!u.hangars.some(hangar => hangar?.shipId === offer.shipId)) u.hangars.push(makeHangar(offer.shipId, false, u.faction));
  } else {
    return { ok: false, error: "Offre inconnue." };
  }
  saveUser(u);
  if (netActive()) flushNetUser().catch(() => {});
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });
  return { ok: true, user: u, module: moduleObj, payment: { type: "keys", amount: cost } };
}

export async function buyPassShopOfferOnline(offerId) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  return apiModuleOperation("pass", { offerId });
}

// ✅ Reroll ATOMIQUE (1 seule sauvegarde) : paiement + remplacement.
// Historique append-only : l'ancien tirage reste visible.
// options.payWith: "ticket" | "credits" | undefined (auto = ticket si dispo).
// Le compteur rerolls augmente à chaque relance (ticket ou crédits) pour la
// progression du coût, mais rerollCredits n'augmente qu'en crédits : la
// revente ne tient compte que des crédits dépensés.
export function buyAndReplaceShipModule(cost, oldId, newModule, options = {}) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };

  if (!newModule || typeof newModule !== "object") {
    return { ok: false, error: "Module invalide." };
  }

  ensureUserShape(u);
  if (!Array.isArray(u.inventory.shipModules)) u.inventory.shipModules = [];
  if (!Array.isArray(u.inventory.moduleRollHistory)) u.inventory.moduleRollHistory = [];

  const old = oldId ? (u.inventory.shipModules || []).find((m) => String(m?.id) === String(oldId)) : null;
  const oldRerolls = Math.max(0, Math.floor(Number(old?.rerolls) || Number(newModule?.rerolls) || 0));
  // Si l'appelant a déjà fait oldRerolls+1, on garde ; sinon on incrémente.
  const targetRerolls = Math.max(oldRerolls + (old ? 1 : 0), Math.max(0, Math.floor(Number(newModule?.rerolls) || 0)));
  const oldCredits = old ? moduleRerollInvested(old) : Math.max(0, Math.floor(Number(newModule?.rerollCredits) || 0));

  const payWith = String(options?.payWith || "auto").toLowerCase();
  const tickets = Math.max(0, Math.floor(Number(u.inventory?.counts?.["ticket_module_reroll"]) || 0));
  let usedTicket = false;
  if (payWith !== "credits" && tickets > 0) {
    incCount(u, "ticket_module_reroll", -1);
    // Ticket consommé : sinon un 409 le ressuscite (relance gratuite).
    noteNetEquipmentSold({ counts: { ticket_module_reroll: 1 } });
    usedTicket = true;
  } else {
    cost = Math.max(0, Number(cost || 0));
    if (u.credits < cost) return { ok: false, error: "Crédits insuffisants." };
    u.credits -= cost;
    noteNetPurchase(cost);
  }

  newModule.rerolls = targetRerolls;
  newModule.rerollCredits = oldCredits + (usedTicket ? 0 : Math.max(0, Math.floor(Number(cost) || 0)));

  if (oldId) {
    u.inventory.shipModules = u.inventory.shipModules.filter((m) => m?.id !== oldId);
  }

  u.inventory.shipModules.push(newModule);
  u.inventory.moduleRollHistory.push({
    ...newModule,
    rollPayment: usedTicket
      ? { type: "ticket", amount: 1 }
      : { type: "credits", amount: cost },
  });

  saveUser(u);
  if (!usedTicket && netActive()) flushNetUser().catch(() => {});
  writeCurrent({ id: u.id, pseudo: u.pseudo, email: u.email });

  return {
    ok: true,
    user: u,
    ticket: usedTicket,
    payment: usedTicket ? { type: "ticket", amount: 1 } : { type: "credits", amount: cost },
  };
}

export async function buyAndReplaceShipModuleOnline(oldId, options = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const payWith = String(options?.payWith || "auto").toLowerCase();
  return apiModuleOperation("reroll", { moduleId: oldId, payWith: ["credits", "ticket"].includes(payWith) ? payWith : "auto" });
}

// ✅ Hangar ID (verrou de session)
export function getActiveHangarId() {
  const u = getCurrentUserFull();
  if (!u) return null;

  const hs = Array.isArray(u.hangars) ? u.hangars : [];
  const h = hs.find(x => x?.shipId === u.ship) || hs.find(x => x?.active) || hs[0] || null;
  return h?.id || null;
}

// ✅ lire état d’un hangar précis
export function getHangarStateById(hangarId) {
  const u = getCurrentUserFull();
  if (!u) return { pos: null, map: null };

  const h = (u.hangars || []).find(x => x?.id === hangarId) || null;
  if (!h) return { pos: null, map: null };

  return hangarStateView(u, h);
}

// ✅ save état dans un hangar précis (IMPORTANT)
export function saveHangarStateById(hangarId, x, y, mapId, hpPct, shPct, options = {}) {
  if (isUnsavedShowMap(mapId)) return { ok: true, skipped: true };
  const u = getCurrentUserFull();
  if (!u) return { ok: false, error: "Non connecté." };

  const h = (u.hangars || []).find(x => x?.id === hangarId) || null;
  if (!h) return { ok: false, error: "Hangar introuvable." };

  const px = Number(x);
  const py = Number(y);
  if (Number.isFinite(px) && Number.isFinite(py)) h.lastPos = { x: px, y: py };

  if (mapId) h.lastMap = String(mapId).toLowerCase();

  // ✅ persiste la vitalité (ratio vie/bouclier) pour la restaurer après un refresh
  if (vitalityRatio(hpPct) != null) h.lastHpPct = Math.max(0, Math.min(1, Number(hpPct)));
  if (vitalityRatio(shPct) != null) h.lastShPct = Math.max(0, Math.min(1, Number(shPct)));

  // Évite un recalcul complet de l'équipement à chaque sauvegarde de position.
  if (options.deferred === true) {
    stageLiveHangarState(u, h);
    return { ok: true, deferred: true };
  }
  saveUser(u, { notify: false });
  return { ok: true };
}

export function craftCurrentUserRecipe(recipeId, requestedQuantity = 1) {
  // Assemblage désactivé (voir CRAFTING_ENABLED) : refusé, code conservé.
  if (!CRAFTING_ENABLED) return { ok: false, error: "Assemblage désactivé." };
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const recipe = getCraftingRecipe(recipeId);
  if (!recipe) return { ok: false, error: "Recette introuvable." };
  // Recettes d'event : inaccessibles hors event (anti-bricolage),
  // même si l'atelier les affichait encore.
  if (recipe.event) {
    let active = false;
    try { active = seasonalCraftOpen(recipe.event); } catch {}
    if (!active) return { ok: false, error: "Event terminé." };
  }
  const quantity = Math.min(100, Math.max(1, Math.floor(Number(requestedQuantity) || 1)));
  if (Object.keys(recipe.output?.ships || {}).length && quantity !== 1) {
    return { ok: false, error: "Un vaisseau se fabrique un par un." };
  }
  if (Object.keys(recipe.output?.pet || {}).length && quantity !== 1) {
    return { ok: false, error: "Un P.E.T se fabrique un par un." };
  }
  for (const shipId of Object.keys(recipe.output?.ships || {})) {
    if (u.inventory?.ships?.includes(shipId)) return { ok: false, error: "Ce vaisseau est déjà possédé." };
  }
  for (const [type, unitAmount] of Object.entries(recipe.output?.drones || {})) {
    const definition = DRONE_TYPES[type];
    const owned = u.drones.items.filter(drone => drone.type === type).length;
    if (!definition || owned + Number(unitAmount || 0) * quantity > definition.maxOwned) return { ok: false, error: `Limite de drones ${definition?.name || type} dépassée.` };
  }
  for (const formationId of Object.keys(recipe.output?.formations || {})) {
    if (u.drones.formations.includes(formationId)) return { ok: false, error: "Formation déjà possédée." };
  }
  if (Object.keys(recipe.output?.pet || {}).length && u.pet?.owned === true) {
    return { ok: false, error: "P.E.T déjà possédé." };
  }
  const creditCost = Math.max(0, Number(recipe.costs?.credits || 0)) * quantity;
  if (Number(u.credits || 0) < creditCost) return { ok: false, error: "Crédits insuffisants." };

  u.inventory ||= {};
  u.inventory.resources ||= {};
  for (const [resourceId, unitCost] of Object.entries(recipe.costs?.resources || {})) {
    const required = Math.max(0, Number(unitCost || 0)) * quantity;
    if (Number(u.inventory.resources[resourceId] || 0) < required) {
      return { ok: false, error: `Ressource insuffisante : ${resourceId}.` };
    }
  }
  // Coûts en objets du catalogue (ex : 1x LF-4 de base pour les variantes).
  // Comme la vente : on ne consomme jamais sous le nombre d'exemplaires équipés.
  for (const [itemId, unitCost] of Object.entries(recipe.costs?.items || {})) {
    const required = Math.max(0, Math.floor(Number(unitCost || 0))) * quantity;
    if (getOwnedCount(u, itemId) < required) {
      return { ok: false, error: `Objet insuffisant : ${findCatalogItem(itemId)?.name || itemId}.` };
    }
    let reserved = 0;
    for (const h of u.hangars || []) {
      for (const cfg of ["1", "2"]) {
        const fit = h.fits?.[cfg] || {};
        const equipped = [...(fit.lasers || []), ...(fit.gens || []), ...(fit.extras || []), ...(fit.particle || [])];
        for (const drone of u.drones.items) {
          const droneFit = getDroneFit(drone, h.id, cfg);
          equipped.push(...droneFit.equipment);
          // Designs d'effet (case Effet) et cosmétiques (case Cosmétique) équipés.
          equipped.push(getDroneDesign(droneFit.ability)?.itemId || droneFit.ability, droneFit.cosmetic || null);
        }
        if (u.pet?.owned === true) {
          const pet = getPetFit(u.pet, h.id, cfg);
          for (const group of ["lasers", "generators", "gears", "protocols"]) equipped.push(...pet[group]);
        }
        reserved = Math.max(reserved, equipped.filter(id => id === itemId).length);
      }
    }
    if (getOwnedCount(u, itemId) - required < reserved) {
      return { ok: false, error: "Objet équipé : retire-le et applique les changements avant de l'assembler." };
    }
  }
  // Coûts en disques de log (arbre des compétences pilote).
  const logDiskCost = Math.max(0, Math.floor(Number(recipe.costs?.logDisks || 0))) * quantity;
  if (logDiskCost > 0) {
    u.pilotSkills = normalizePilotSkills(u.pilotSkills);
    const haveDisks = Math.max(0, Math.floor(Number(u.pilotSkills.disks) || 0));
    if (haveDisks < logDiskCost) return { ok: false, error: `Disques de log insuffisants : ${haveDisks} / ${logDiskCost}.` };
  }
  // Coûts en munitions (ex : UCB-100 pour les A-BL).
  u.ammo ??= defaultAmmo();
  for (const [ammoId, unitCost] of Object.entries(recipe.costs?.ammo || {})) {
    const required = Math.max(0, Math.floor(Number(unitCost) || 0)) * quantity;
    if (Math.max(0, Math.floor(Number(u.ammo[ammoId]) || 0)) < required) {
      return { ok: false, error: `Munitions insuffisantes : ${ammoId}.` };
    }
  }

  u.credits -= creditCost;
  noteNetPurchase(creditCost);
  const craftItemCosts = {};
  for (const [resourceId, unitCost] of Object.entries(recipe.costs?.resources || {})) {
    const resAmount = Number(unitCost || 0) * quantity;
    u.inventory.resources[resourceId] = Math.max(0, Number(u.inventory.resources[resourceId] || 0) - resAmount);
    // Canal "ores" = toutes les ressources de soute (le replay soustrait
    // de resources[] quel que soit l'id) : sans ça un 409 ressuscite les
    // minerais via le MAX du merge pendant que le produit reste acquis.
    noteNetConsumption("ores", resourceId, resAmount);
  }
  for (const [itemId, unitCost] of Object.entries(recipe.costs?.items || {})) {
    const itemAmount = Math.max(0, Math.floor(Number(unitCost || 0))) * quantity;
    incCount(u, itemId, -itemAmount);
    if (u.inventory?.counts?.[itemId] <= 0) delete u.inventory.counts[itemId];
    if (Array.isArray(u.inventory?.modules) && !u.inventory.counts?.[itemId]) {
      u.inventory.modules = u.inventory.modules.filter((x) => x !== itemId);
    }
    if (itemAmount > 0) craftItemCosts[itemId] = Math.max(0, Math.floor(Number(craftItemCosts[itemId]) || 0)) + itemAmount;
  }
  noteNetEquipmentSold({ counts: craftItemCosts });
  if (logDiskCost > 0) {
    u.pilotSkills.disks = Math.max(0, Math.floor(Number(u.pilotSkills.disks) || 0) - logDiskCost);
  }
  for (const [ammoId, unitCost] of Object.entries(recipe.costs?.ammo || {})) {
    const ammoAmount = Math.max(0, Math.floor(Number(unitCost) || 0)) * quantity;
    u.ammo[ammoId] = Math.max(0, Math.floor(Number(u.ammo[ammoId]) || 0) - ammoAmount);
    noteNetConsumption("ammo", ammoId, ammoAmount);
  }
  const craftResGains = {};
  for (const [resourceId, unitAmount] of Object.entries(recipe.output?.resources || {})) {
    const resGain = Number(unitAmount || 0) * quantity;
    u.inventory.resources[resourceId] = Math.max(0, Number(u.inventory.resources[resourceId] || 0) + resGain);
    // Minerais : déjà couverts par le MAX du merge (ne pas noter : double
    // comptage). Non-minerais (cipher...) : sinon perdus sur 409.
    if (!isOreResource(resourceId) && resGain > 0) craftResGains[resourceId] = Math.max(0, Math.floor(Number(craftResGains[resourceId]) || 0)) + Math.floor(resGain);
  }
  noteNetResourceGain(craftResGains);
  for (const [itemId, unitAmount] of Object.entries(recipe.output?.items || {})) incCount(u, itemId, Number(unitAmount || 0) * quantity);
  const craftRocketGains = {};
  for (const [rocketId, unitAmount] of Object.entries(recipe.output?.rockets || {})) {
    const rGain = Number(unitAmount || 0) * quantity;
    u.rockets ??= {};
    u.rockets[rocketId] = Math.max(0, Math.floor(Number(u.rockets[rocketId] || 0) + rGain));
    if (rGain > 0) craftRocketGains[rocketId] = Math.max(0, Math.floor(Number(craftRocketGains[rocketId]) || 0)) + Math.floor(rGain);
  }
  // Roquettes : pas de MAX au merge (perdues sur 409) → canal achats.
  noteNetPurchase(0, { rockets: craftRocketGains });
  for (const shipId of Object.keys(recipe.output?.ships || {})) {
    u.inventory.ships ??= [];
    u.hangars ??= [];
    u.inventory.ships.push(shipId);
    if (!u.hangars.some(hangar => hangar?.shipId === shipId)) u.hangars.push(makeHangar(shipId, false, u.faction));
  }
  for (const [type, unitAmount] of Object.entries(recipe.output?.drones || {})) {
    const count = Number(unitAmount || 0) * quantity;
    for (let index = 0; index < count; index++) u.drones.items.push(createDrone(type, `drone_${uuid()}`));
  }
  for (const formationId of Object.keys(recipe.output?.formations || {})) u.drones.formations.push(formationId);
  // P.E.T (collection unique, comme l'achat boutique).
  for (const petCatalogId of Object.keys(recipe.output?.pet || {})) {
    const petItem = findCatalogItem(petCatalogId);
    if (!petItem?.pet?.id) continue;
    incCount(u, petItem.id, 1);
    const fresh = createPet(String(petItem.pet.id), { faction: u.faction });
    u.pet ??= {};
    u.pet.owned = true;
    u.pet.id = fresh.id;
    u.pet.pseudo = normalizePetPseudo(fresh.pseudo, PET_DEFAULT_PSEUDO);
    u.pet.faction = normalizeFactionId(fresh.faction ?? u.faction, normalizeFactionId(u.faction));
    if (typeof u.pet.exp !== "number") u.pet.exp = 0;
    if (typeof u.pet.level !== "number") u.pet.level = getPetLevel(u.pet.exp);
    if (!u.pet.fits) u.pet.fits = fresh.fits;
    if (!u.pet.fit) u.pet.fit = fresh.fit;
    if (!u.pet.fitsByHangar) u.pet.fitsByHangar = {};
  }
  for (const [techKey, unitAmount] of Object.entries(recipe.output?.techs || {})) {
    u.techs ??= {};
    u.techs[techKey] = Math.max(0, Math.floor(Number(u.techs[techKey] || 0) + Number(unitAmount || 0) * quantity));
  }
  u.ammo ??= defaultAmmo();
  for (const [ammoId, unitAmount] of Object.entries(recipe.output?.ammo || {})) {
    if (ammoId !== "x1") u.ammo[ammoId] = Math.max(0, Number(u.ammo[ammoId] || 0) + Number(unitAmount || 0) * quantity);
  }
  ensureUserShape(u);
  // Le resultat d'un craft doit survivre a un refresh immediat, meme avant
  // l'envoi HTTP ou le prochain temps libre du navigateur.
  saveUser(u, { durable: true });
  localStorage.setItem("orbit_sync", String(Date.now()));
  return { ok: true, user: u, recipe, quantity };
}

// Feu d'artifice : uniquement via le serveur (stock + pose + diffusion).
// Pose de mine : le serveur vérifie et décompte le stock (data.mines),
// pose la mine à la position serveur du vaisseau et gère ses effets.
export async function layMineOnline(mineId) {
  if (!netActive()) return { ok: false, error: "Connexion au serveur requise." };
  return apiProduction("mine", String(mineId || ""), 1);
}

export async function launchFireworkOnline(fireworkId) {
  if (!netActive()) return { ok: false, error: "Connexion au serveur requise." };
  return apiProduction("firework", String(fireworkId || ""), 1);
}

export async function craftCurrentUserRecipeOnline(recipeId, requestedQuantity = 1) {
  if (netActive()) {
    const out = await apiProduction("craft", recipeId, Math.min(100, Math.max(1, Math.floor(Number(requestedQuantity) || 1))));
    if (out?.ok) out.recipe = getCraftingRecipe(recipeId);
    return out;
  }
  return craftCurrentUserRecipe(recipeId, requestedQuantity);
}

// Passe de combat (events saisonniers) : récupère les clés d'un objectif terminé.
// Les clés sont stockées en ressources (utilisables plus tard).
export function claimBattlepassObjective(objId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const def = getBattlepassObjective(objId);
  if (!def) return { ok: false, error: "Objectif introuvable." };
  u.battlepass = normalizeBattlepassState(u.battlepass);
  if (!isBattlepassComplete(u.battlepass, def.id)) return { ok: false, error: "Objectif non terminé.", user: u };
  if (u.battlepass.claimed.includes(def.id)) return { ok: false, error: "Déjà récupéré.", user: u };
  u.battlepass.claimed.push(def.id);
  const keys = Math.max(0, Math.floor(Number(def.keys) || 0));
  u.inventory ||= {};
  u.inventory.resources ||= {};
  u.inventory.resources.battlepass_key = Math.max(0, Math.floor(Number(u.inventory.resources.battlepass_key) || 0) + keys);
  if (keys > 0) noteNetResourceGain({ battlepass_key: keys });
  ensureUserShape(u);
  saveUser(u, { durable: true });
  localStorage.setItem("orbit_sync", String(Date.now()));
  return { ok: true, user: u, keys };
}

// Raffinage minerais -> minerais nobles (ratios officiels, voir REFINERY_RECIPES).
export function refineCurrentUserOre(recipeId, requestedQuantity = 1, options = {}) {
  const u = options.user || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const recipe = getRefineryRecipe(recipeId);
  if (!recipe) return { ok: false, error: "Recette introuvable." };
  u.inventory ||= {};
  u.inventory.resources ||= {};
  const { quantity, gained } = refineOreOutput(u.inventory.resources, recipe, requestedQuantity);
  if (quantity <= 0) return { ok: false, error: "Minerais insuffisants.", user: u };
  for (const [resourceId, perUnit] of Object.entries(recipe.inputs)) {
    u.inventory.resources[resourceId] = Math.max(0, Number(u.inventory.resources[resourceId] || 0) - Math.floor(Number(perUnit) || 0) * quantity);
  }
  u.inventory.resources[recipe.output.id] = Math.max(0, Number(u.inventory.resources[recipe.output.id] || 0) + gained);
  if (!options.deferSave) {
    ensureUserShape(u);
    saveUser(u);
  }
  if (netActive()) {
    for (const [resourceId, perUnit] of Object.entries(recipe.inputs)) {
      noteNetConsumption("ores", resourceId, Math.floor(Number(perUnit) || 0) * quantity);
    }
  }
  return { ok: true, user: u, recipe, quantity, gained };
}

export async function refineCurrentUserOreOnline(recipeId, requestedQuantity = 1) {
  if (netActive()) {
    const quantity = requestedQuantity === Infinity ? 1_000_000 : Math.min(1_000_000, Math.max(1, Math.floor(Number(requestedQuantity) || 1)));
    const out = await apiProduction("refine", recipeId, quantity);
    if (out?.ok) out.recipe = getRefineryRecipe(recipeId);
    return out;
  }
  return refineCurrentUserOre(recipeId, requestedQuantity);
}

// Raffinage auto groupé : UN seul aller-retour serveur pour toute la chaîne
// (10 passes max) + chargement des équipements entrelacé côté serveur.
// Évite les dizaines d'adoptions/rendus qui figeaient le jeu.
export async function refineChainCurrentUserOresOnline(selections = {}, cursors = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  return apiRefineChain(selections, cursors);
}

// Vente de minerais au comptoir pirate (prix fixes, tout le stock du minerai).
// bonusPct : bonus Cargo Trader du P.E.T (0 = plein tarif).
export function sellCurrentUserOre(resourceId, bonusPct = 0) {  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const id = String(resourceId || "");
  const price = Math.max(0, Math.floor(Number(ORE_SELL_PRICES[id]) || 0));
  if (price <= 0) return { ok: false, error: "Ce minerai ne se vend pas ici.", user: u };
  u.inventory ||= {};
  u.inventory.resources ||= {};
  const owned = Math.max(0, Math.floor(Number(u.inventory.resources[id]) || 0));
  if (owned <= 0) return { ok: false, error: "Stock vide.", user: u };
  const gained = Math.floor(owned * price * (1 + Math.max(0, Number(bonusPct) || 0) / 100));
  u.inventory.resources[id] = 0;
  u.credits = Math.max(0, Number(u.credits || 0)) + gained;
  ensureUserShape(u);
  saveUser(u);
  // Mode multi : le stock est rejoué via le canal minerais, mais le gain
  // crédits doit aussi survivre au 409 (sinon vente annulée : stock de
  // retour + crédits retirés).
  if (netActive()) noteNetConsumption("ores", id, owned);
  noteNetEquipmentSold({ credits: gained });
  return { ok: true, user: u, resourceId: id, quantity: owned, gained };
}

export async function sellCurrentUserOreOnline(resourceId, useTrader = false) {
  if (netActive()) return apiShopSell("ore", resourceId, 1, { trader: useTrader === true });
  return sellCurrentUserOre(resourceId, useTrader ? 0 : 0);
}

// Échange Palladium -> énergie Galaxy (10:1, comptoir pirate). Tout le possible.
export function exchangeCurrentUserPalladiumForEnergy() {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  u.inventory ||= {};
  u.inventory.resources ||= {};
  u.galaxyGates = normalizeGalaxyGateState(u.galaxyGates);
  const owned = Math.max(0, Math.floor(Number(u.inventory.resources.palladium) || 0));
  const { energies, cost } = palladiumExchangeForEnergy(owned, Infinity);
  if (energies <= 0) return { ok: false, error: `Palladium insuffisant (il faut ${PALLADIUM_PER_GALAXY_ENERGY} Palladium pour 1 énergie).`, user: u };
  u.inventory.resources.palladium = owned - cost;
  u.galaxyGates.energy += energies;
  ensureUserShape(u);
  saveUser(u);
  // Mode multi : dépense rejouée via le canal minerais, gain énergie rejoué
  // aussi (sinon perte nette sur 409 : palladium débité, énergie perdue).
  if (netActive()) noteNetConsumption("ores", "palladium", cost);
  noteNetGateEnergy(energies);
  return { ok: true, energies, cost, user: u };
}

// Charge des minerais sur un équipement (1 minerai = 10 tirs ou 10 minutes).
export function chargeShipUpgrade(slotId, oreId, oreAmount = 1, options = {}) {
  const u = options.user || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const slot = String(slotId || "");
  const ore = String(oreId || "");
  if (!(UPGRADE_SLOT_ORES[slot] || []).includes(ore)) return { ok: false, error: "Minerai incompatible.", user: u };
  u.inventory ||= {};
  u.inventory.resources ||= {};
  const owned = Math.max(0, Math.floor(Number(u.inventory.resources[ore]) || 0));
  const capacity = upgradeOreCapacity(u.upgrades, slot, ore);
  if (capacity <= 0) return { ok: false, error: "Limite de raffinage : 1 000 000 par équipement.", user: u };
  const requested = oreAmount === Infinity ? owned : Math.max(1, Math.floor(Number(oreAmount) || 1));
  const amount = Math.min(requested, capacity);
  if (amount <= 0) return { ok: false, error: "Stock de minerai vide.", user: u };
  if (owned < amount) return { ok: false, error: `Il faut ${amount} ${ore} (stock : ${owned}).`, user: u };
  u.upgrades ||= {};
  const current = u.upgrades[slot] || {};
  u.inventory.resources[ore] = owned - amount;
  // Même minerai : on cumule. Sinon on remplace (l'ancien est perdu, comme sur DO).
  u.upgrades[slot] = String(current.ore) === ore
    ? { ore, stock: Math.max(0, Math.floor(Number(current.stock) || 0)) + amount * 10 }
    : { ore, stock: amount * 10 };
  if (!options.deferSave) {
    ensureUserShape(u);
    saveUser(u);
  }
  if (netActive()) {
    noteNetConsumption("ores", ore, amount);
    noteNetUpgradeCharge(slot, ore, u.upgrades[slot].stock);
  }
  return { ok: true, user: u, slot, ore, amount, stock: u.upgrades[slot].stock };
}

// Une seule preparation/sauvegarde pour tous les slots, meme avec le meme
// minerai : aucun slot ne vide le stock avant le calcul des autres parts.
export function chargeShipUpgradesAutomatically(selections, options = {}) {
  const u = options.user || getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté.", consumed: 0 };
  const plan = planAutoUpgradeCharges(u.inventory?.resources, selections, options.cursors, u.upgrades);
  let consumed = 0;
  for (const { slot, ore, amount } of plan.charges) {
    const result = chargeShipUpgrade(slot, ore, amount, { user: u, deferSave: true });
    if (result.ok) consumed += result.amount;
  }
  if (consumed > 0 && !options.deferSave) {
    ensureUserShape(u);
    saveUser(u, { source: "progress" });
  }
  return { ok: true, user: u, consumed, cursors: plan.cursors };
}

// ---------------------------
// Skylab : améliorations, robots, transport (comme le vrai DO).
// ---------------------------

function ensureSkylab(u) {
  u.skylab = normalizeSkylabState(u.skylab);
  return u.skylab;
}

// Démarre la construction (niveau 1) ou l'amélioration d'un module.
// Coûts : crédits du joueur + Prometium/Endurium/Terbium du stock Skylab.
export function startSkylabUpgrade(moduleId, nowMs = Date.now()) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const now = Number(nowMs) || Date.now();
  const sky = ensureSkylab(u);
  tickSkylabState(sky, now, 0);
  const check = canStartSkylabUpgrade(sky, moduleId, Number(u.credits || 0), now);
  if (!check.ok) return { ok: false, error: check.error, user: u };
  const { to, cost } = check;
  u.credits = Math.max(0, Math.floor(Number(u.credits || 0) - cost.credits));
  // Mode multi : sinon un 409 rembourse les crédits ET restaure le stock
  // (construction annulée en silence).
  noteNetPurchase(cost.credits);
  for (const [resId, need] of Object.entries(cost.resEach)) {
    sky.stock[resId] = Math.max(0, Math.floor(Number(sky.stock[resId]) || 0) - need);
    noteNetSkylabMoved(resId, -need);
  }
  sky.modules[moduleId].upgrading = { to, finishesAt: now + cost.timeSecGame * 1000 };
  sky.lastTickAt = now;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, moduleId, to, cost };
}

// Active / met en pause un module (collecteurs, raffineries, xeno).
export function setSkylabModuleEnabled(moduleId, enabled) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const def = getSkylabModuleDef(moduleId);
  if (!def) return { ok: false, error: "Module inconnu.", user: u };
  if (["basic", "solar", "storage", "transport"].includes(String(moduleId))) {
    return { ok: false, error: "Ce module reste toujours actif.", user: u };
  }
  const sky = ensureSkylab(u);
  sky.modules[moduleId].enabled = enabled !== false;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, moduleId, enabled: sky.modules[moduleId].enabled };
}

// Achète le robot unique d'un collecteur (+5 %, 50 000 crédits, 48 h de vie).
export function buySkylabRobot(moduleId, nowMs = Date.now()) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  if (!isCollectorModule(moduleId)) return { ok: false, error: "Robots réservés aux collecteurs.", user: u };
  const now = Number(nowMs) || Date.now();
  const sky = ensureSkylab(u);
  tickSkylabState(sky, now, 0);
  const m = sky.modules[moduleId];
  if (Math.floor(Number(m.level) || 0) < 1) return { ok: false, error: "Construis d'abord ce collecteur.", user: u };
  const count = skylabRobotCount(m, now);
  if (count.total >= SKYLAB_MAX_ROBOTS) return { ok: false, error: `Maximum ${SKYLAB_MAX_ROBOTS} robots par collecteur.`, user: u };
  const price = SKYLAB_ROBOT_CREDIT_COST;
  if (Number(u.credits || 0) < price) return { ok: false, error: "Crédits insuffisants.", user: u };
  u.credits = Math.max(0, Math.floor(Number(u.credits || 0) - price));
  noteNetPurchase(price);
  m.robots.push({ elite: false, expiresAt: now + SKYLAB_ROBOT_LIFETIME_MS });
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, moduleId, price };
}

// Envoie des ressources du Skylab vers la soute du vaisseau (transporteur).
// amounts : { resourceId: quantiteDemandee }. Place limitée par la soute (3000).
export function transportSkylabToShip(amounts, nowMs = Date.now()) {
  const prep = prepareSkylabTransport(nowMs);
  if (!prep.ok) return prep;
  const { user: u, sky, now } = prep;
  const wanted = wantedTransportAmounts(amounts);
  if (!Object.keys(wanted).length) return { ok: false, error: "Choisis une quantité à envoyer.", user: u };
  // Le Xenomit ne voyage pas (consommé sur place, comme sur DO).
  if (wanted.xenomit) return { ok: false, error: "Le Xenomit ne peut pas être transporté.", user: u };
  if (Number(sky.transportReadyAt) > now) {
    const waitSec = Math.ceil((Number(sky.transportReadyAt) - now) / 1000);
    return { ok: false, error: `Transporteur en vol (${waitSec}s).`, user: u };
  }
  const { moved, totalMoved } = moveSkyToShip(u, sky, wanted);
  if (totalMoved <= 0) {
    const cap = pilotCargoCapacity(u);
    const free = cargoFree(u.inventory.resources, cap);
    if (free <= 0) return { ok: false, error: `Soute pleine (${cap}).`, user: u };
    return { ok: false, error: "Stock Skylab vide pour ces ressources.", user: u };
  }
  sky.transportReadyAt = now + SKYLAB_TRANSPORT_COOLDOWN_SEC * 1000;
  sky.lastTickAt = now;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, moved, totalMoved };
}

// Charge des ressources de la soute du vaisseau vers le stock Skylab
// (sens inverse du transporteur — débloque toute situation sans brut).
// amounts : { resourceId: quantiteDemandee }. Place limitée par les hangars.
export function loadSkylabFromShip(amounts, nowMs = Date.now()) {
  const prep = prepareSkylabTransport(nowMs);
  if (!prep.ok) return prep;
  const { user: u, sky, now } = prep;
  const wanted = wantedTransportAmounts(amounts);
  if (!Object.keys(wanted).length) return { ok: false, error: "Choisis une quantité à charger.", user: u };
  delete wanted.xenomit;
  if (Number(sky.transportReadyAt) > now) {
    const waitSec = Math.ceil((Number(sky.transportReadyAt) - now) / 1000);
    return { ok: false, error: `Transporteur en vol (${waitSec}s).`, user: u };
  }
  const { moved, totalMoved } = moveShipToSky(u, sky, wanted);
  if (totalMoved <= 0) {
    return { ok: false, error: "Soute vide ou stock Skylab plein pour ces ressources.", user: u };
  }
  sky.transportReadyAt = now + SKYLAB_TRANSPORT_COOLDOWN_SEC * 1000;
  sky.lastTickAt = now;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, moved, totalMoved };
}

// Envoi immédiat (comme sur DO) : pas d'attente, coûte des crédits.
export function instantSkylabTransport(amounts, toSky = false, nowMs = Date.now()) {
  const prep = prepareSkylabTransport(nowMs);
  if (!prep.ok) return prep;
  const { user: u, sky, now } = prep;
  const wanted = wantedTransportAmounts(amounts);
  if (!Object.keys(wanted).length) {
    return { ok: false, error: toSky ? "Choisis une quantité à charger." : "Choisis une quantité à envoyer.", user: u };
  }
  delete wanted.xenomit;
  if (Number(u.credits || 0) < SKYLAB_INSTANT_TRANSPORT_COST) {
    return { ok: false, error: "Crédits insuffisants pour l'envoi immédiat.", user: u };
  }
  const { moved, totalMoved } = toSky ? moveShipToSky(u, sky, wanted) : moveSkyToShip(u, sky, wanted);
  if (totalMoved <= 0) {
    return { ok: false, error: "Rien à transporter (stocks vides ou pleins).", user: u };
  }
  u.credits = Math.max(0, Math.floor(Number(u.credits || 0) - SKYLAB_INSTANT_TRANSPORT_COST));
  noteNetPurchase(SKYLAB_INSTANT_TRANSPORT_COST);
  sky.lastTickAt = now;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, moved, totalMoved, cost: SKYLAB_INSTANT_TRANSPORT_COST };
}

function prepareSkylabTransport(nowMs = Date.now()) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const now = Number(nowMs) || Date.now();
  const sky = ensureSkylab(u);
  tickSkylabState(sky, now, 0);
  if (Math.floor(Number(sky.modules?.transport?.level) || 0) < 1) {
    return { ok: false, error: "Module de transport indisponible.", user: u };
  }
  u.inventory ||= {};
  u.inventory.resources ||= {};
  return { ok: true, user: u, sky, now };
}

function wantedTransportAmounts(amounts) {
  const wanted = {};
  for (const id of SKYLAB_RESOURCE_IDS) {
    const q = Math.max(0, Math.floor(Number(amounts?.[id]) || 0));
    if (q > 0) wanted[id] = q;
  }
  return wanted;
}

function moveSkyToShip(u, sky, wanted) {
  const moved = {};
  let totalMoved = 0;
  for (const [id, q] of Object.entries(wanted)) {
    const inSky = Math.floor(Number(sky.stock[id]) || 0);
    if (inSky <= 0) continue;
    const { added } = cargoAdd(u.inventory.resources, id, Math.min(q, inSky), pilotCargoCapacity(u));
    if (added <= 0) continue;
    sky.stock[id] = Math.max(0, Number(sky.stock[id]) || 0) - added;
    u.inventory.resources[id] = Math.max(0, Math.floor(Number(u.inventory.resources[id]) || 0)) + added;
    // Mode multi : le stock Skylab n'est pas fusionné (canon gagne) — sans
    // note, un 409 restaure le stock pendant que la soute garde le gain (dup).
    noteNetSkylabMoved(id, -added);
    moved[id] = added;
    totalMoved += added;
  }
  return { moved, totalMoved };
}

function moveShipToSky(u, sky, wanted) {
  const moved = {};
  let totalMoved = 0;
  for (const [id, q] of Object.entries(wanted)) {
    const inShip = Math.max(0, Math.floor(Number(u.inventory.resources[id]) || 0));
    if (inShip <= 0) continue;
    const cap = skylabStorageCap(sky, id);
    const room = Math.max(0, cap - Math.floor(Number(sky.stock[id]) || 0));
    if (room <= 0) continue;
    const qty = Math.min(q, inShip, room);
    if (qty <= 0) continue;
    u.inventory.resources[id] = inShip - qty;
    if (u.inventory.resources[id] <= 0) delete u.inventory.resources[id];
    sky.stock[id] = Math.max(0, Number(sky.stock[id]) || 0) + qty;
    // Mode multi : rejoués sur le canon en cas de 409 (débit soute + crédit
    // Skylab), sinon le transfert est annulé en silence.
    noteNetConsumption("ores", id, qty);
    noteNetSkylabMoved(id, qty);
    moved[id] = qty;
    totalMoved += qty;
  }
  return { moved, totalMoved };
}
// Fait avancer la production du Skylab (appelée par la boucle de jeu + au chargement).
export function tickCurrentUserSkylab(nowMs = Date.now(), dtRealSec = 1) {
  const u = getCurrentUserFull();
  if (!u) return { ok: false, error: "Aucun utilisateur connecté." };
  const now = Number(nowMs) || Date.now();
  const sky = ensureSkylab(u);
  const res = tickSkylabState(sky, now, dtRealSec);
  return { ok: true, user: u, completed: res.completed };
}

export const syncCurrentUserSkylabOnline = () => apiSkylabOperation("sync");
export const startSkylabUpgradeOnline = moduleId => apiSkylabOperation("upgrade", { moduleId });
export const setSkylabModuleEnabledOnline = (moduleId, enabled) => apiSkylabOperation("toggle", { moduleId, enabled });
export const buySkylabRobotOnline = moduleId => apiSkylabOperation("robot", { moduleId });
export const transportSkylabToShipOnline = amounts => apiSkylabOperation("transport", { amounts, toSky: false });
export const loadSkylabFromShipOnline = amounts => apiSkylabOperation("transport", { amounts, toSky: true });
export const instantSkylabTransportOnline = (amounts, toSky = false) => apiSkylabOperation("instant", { amounts, toSky });

// ---------------------------
// Enchères façon DarkOrbit : lots fixes horaires, mise réservée.
// ---------------------------

function ensureAuction(u) {
  u.auction = normalizeAuctionState(u.auction);
  // Migration vers le cycle fixe : purge les anciens lots (roulement),
  // rembourse les mises réservées dessus, puis le tick reconstruit en fixe.
  // Correctif non destructif (sans purge, mises conservées) : le ticket part
  // de son prix de base (25 M, sans -70 %). Si une mise existe sous ce seuil,
  // elle est remboursée et le lot repart à zéro.
  // Correctif prix Base de Combat : aligne les lots déjà générés sur la
  // table en vigueur (sinon l'ancien prix reste jusqu'au prochain cycle).
  // Même règle que le ticket : mise sous le nouveau départ = remboursée.
  return u.auction;
}

// Lot éligible : item au catalogue, pas déjà possédé (uniques).
function pushAuctionHistory(auction, entry) {
  auction.history.push({
    name: String(entry?.name || ""),
    result: entry?.result === "won" ? "won" : (entry?.result === "expired" ? "expired" : "lost"),
    amount: Math.max(0, Math.floor(Number(entry?.amount) || 0)),
    at: Date.now(),
    by: String(entry?.by || ""),
  });
  while (auction.history.length > AUCTION_HISTORY_LEN) auction.history.shift();
}

// Attribution d'un lot remporté selon son type.
function grantAuctionLot(u, lot) {
  // Lot custom x6 250 : gain direct de munitions (hors pack boutique).
  if ((lot?.kind === "ammo_custom" || lot?.ammoGive) && lot.ammoGive && typeof lot.ammoGive === "object") {
    u.ammo ??= defaultAmmo();
    for (const [key, qty] of Object.entries(lot.ammoGive)) {
      if (key === "x1") continue;
      const add = Math.max(1, Math.floor(Number(qty) || 0));
      u.ammo[key] = Math.max(0, Number(u.ammo[key] || 0) + add);
    }
    incCount(u, lot.catalogId, 1);
    // Mode multi : sinon munitions perdues sur 409 (mise déjà notée au bid).
    noteNetPurchase(0, { ammo: lot.ammoGive });
    ensureUserShape(u);
    saveUser(u);
    return { ok: true, user: u };
  }
  if (lot?.rocketsGive && typeof lot.rocketsGive === "object") {
    u.rockets ??= {};
    for (const [key, qty] of Object.entries(lot.rocketsGive)) {
      const add = Math.max(1, Math.floor(Number(qty) || 0));
      u.rockets[key] = Math.max(0, Math.floor(Number(u.rockets[key] || 0) + add));
    }
    incCount(u, lot.catalogId, 1);
    noteNetPurchase(0, { rockets: lot.rocketsGive });
    ensureUserShape(u);
    saveUser(u);
    return { ok: true, user: u };
  }
  if (lot?.kind === "resources" && lot.resourcesGive && typeof lot.resourcesGive === "object") {
    u.inventory ||= {};
    u.inventory.resources ||= {};
    for (const [id, qty] of Object.entries(lot.resourcesGive)) {
      const q = Math.max(1, Math.floor(Number(qty) || 0));
      u.inventory.resources[id] = Math.max(0, Math.floor(Number(u.inventory.resources[id]) || 0)) + q;
      // Non-minerais : sinon perdus sur 409 (les minerais ont le MAX).
      if (!isOreResource(id)) noteNetResourceGain({ [id]: q });
    }
    ensureUserShape(u);
    saveUser(u);
    return { ok: true, user: u };
  }
  if (lot?.kind === "formation" && lot.formationId) {
    const formation = DRONE_FORMATIONS.find((entry) => entry.id === lot.formationId);
    if (!formation) return { ok: false, error: "Formation introuvable." };
    u.drones ??= {};
    if (!Array.isArray(u.drones.formations)) u.drones.formations = ["standard"];
    if (u.drones.formations.includes(formation.id)) return { ok: false, error: "Formation déjà possédée." };
    u.drones.formations.push(formation.id);
    ensureUserShape(u);
    saveUser(u);
    return { ok: true, user: u };
  }
  if (lot?.kind === "drone" && lot.droneType) {
    const definition = DRONE_TYPES[lot.droneType];
    if (!definition) return { ok: false, error: "Drone introuvable." };
    u.drones ??= {};
    if (!Array.isArray(u.drones.items)) u.drones.items = [];
    const owned = u.drones.items.filter((drone) => drone?.type === lot.droneType).length;
    if (owned >= Number(definition.maxOwned) || 0) return { ok: false, error: "Limite de drones atteinte." };
    u.drones.items.push(createDrone(lot.droneType, `drone_${uuid()}`));
    ensureUserShape(u);
    saveUser(u);
    return { ok: true, user: u };
  }
  return buyItem(lot.catalogId, Math.max(1, lot.qty || 1), { free: true });
}

// ---------------------------
// Pilotage (arbre de talents façon DarkOrbit).
// ---------------------------

function ensurePilotSkills(u) {
  u.pilotSkills = normalizePilotSkills(u.pilotSkills);
  u.pilotSkills.disks = Math.max(0, Math.floor(Number(u.pilotSkills.disks) || 0));
  return u.pilotSkills;
}

// Soute effective (base 3000 + Logistique).
export function pilotCargoCapacity(u) {
  let pct = 0;
  try {
    pct = Number(pilotSkillMults(u?.pilotSkills)?.cargoPct) || 0;
  } catch {
    pct = 0;
  }
  // CPU Soute : x2.
  let mult = 1;
  try { mult = shipExtraCargoMult(u); } catch {}
  return Math.max(1, Math.floor(CARGO_CAPACITY * (1 + Math.max(0, pct) / 100) * mult));
}

// Achat d'un pack de disques de log (boutique pilote).
export function buyLogDiskPack() {
  prepareCurrentUserMutation(netActive() ? { scope: "credits" } : {});
  // Le compte réseau est déjà chargé : pas de migration des hangars,
  // inventaire et équipements pour un achat qui ne touche que deux champs.
  const u = netActive() ? netList()[0] || null : getCurrentUserFull();
  if (!u) return { ok: false, error: "Non connecté." };
  const price = LOGDISK_PRICE * LOGDISK_PACK;
  if (Math.floor(Number(u.credits || 0)) < price) return { ok: false, error: "Crédits insuffisants.", user: u };
  u.credits = Math.max(0, Math.floor(Number(u.credits || 0)) - price);
  ensurePilotSkills(u);
  u.pilotSkills.disks += LOGDISK_PACK;
  // Débit et disques font partie de la même sauvegarde, même hors combat
  // ou si le joueur referme immédiatement la fenêtre de l'arbre.
  noteNetPurchase(price);
  saveUser(u, { source: "pilot-disks" });
  return { ok: true, user: u, disks: u.pilotSkills.disks };
}

// Échange de disques contre 1 point pilote (table officielle, max 50).
export function exchangeLogDisksForPoint() {
  // Ne touche que disques et points de l'arbre (aucune stat) : même chemin
  // léger que l'achat de disques, sans migrer tout le compte au clic.
  prepareCurrentUserMutation(netActive() ? { scope: "credits" } : {});
  const u = netActive() ? netList()[0] || null : getCurrentUserFull();
  if (!u) return { ok: false, error: "Non connecté." };
  ensurePilotSkills(u);
  const owned = Math.max(0, Math.floor(Number(u.pilotSkills.points) || 0));
  if (owned >= PILOT_MAX_POINTS) return { ok: false, error: `Maximum de points atteint (${PILOT_MAX_POINTS}).`, user: u };
  const need = LOGDISK_ROWS[owned];
  if (!Number.isFinite(need)) return { ok: false, error: "Maximum de points atteint.", user: u };
  const have = Math.max(0, Math.floor(Number(u.pilotSkills.disks) || 0));
  if (have < need) return { ok: false, error: `Il faut ${need} disques de log (${have}).`, user: u };
  u.pilotSkills.disks = have - need;
  u.pilotSkills.points = owned + 1;
  saveUser(u, { source: "pilot-disks" });
  const next = LOGDISK_ROWS[owned + 1];
  return { ok: true, user: u, points: u.pilotSkills.points, disks: u.pilotSkills.disks, nextNeed: Number.isFinite(next) ? next : null };
}

// Investit 1 point pilote dans un talent (aucun autre coût).
export function investPilotSkill(skillId) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  const skill = getPilotSkill(skillId);
  if (!skill) return { ok: false, error: "Talent introuvable.", user: u };
  ensurePilotSkills(u);
  const chk = canInvestPilotSkill(u.pilotSkills, skill.id);
  if (!chk.ok) return { ok: false, error: chk.reason, user: u };
  const lvl = pilotSkillLevel(u.pilotSkills, skill.id);
  if (lvl >= skill.max) return { ok: false, error: "Niveau max atteint.", user: u };
  u.pilotSkills.spent[skill.id] = lvl + 1;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, skillId: skill.id, level: lvl + 1 };
}

// Reset de l'arbre (points conservés, coût doublé à chaque reset).
export function resetPilotSkills() {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false, error: "Non connecté." };
  ensurePilotSkills(u);
  const cost = pilotResetCost(u.pilotSkills.resets);
  if (Math.floor(Number(u.credits || 0)) < cost) return { ok: false, error: "Crédits insuffisants.", user: u };
  u.credits = Math.max(0, Math.floor(Number(u.credits || 0)) - cost);
  u.pilotSkills.spent = {};
  u.pilotSkills.resets = Math.max(0, Math.floor(Number(u.pilotSkills.resets) || 0)) + 1;
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, resets: u.pilotSkills.resets, nextCost: pilotResetCost(u.pilotSkills.resets) };
}

// Fait avancer les enchères : règlement des lots échus + cycle fixe.
// Retourne { ok, user, events: [{ type: "won"|"expired", ... }] }.
// ---------------------------
// Enchères partagées (multi, comme le tchat) : le serveur tranche les
// mises et désigne le gagnant. En mode partagé, le tick local est
// suspendu (ni lots locaux ni règlement local) et les mises passent
// par le réseau (SRC/CORE/AUCTION_NET.js).
// ---------------------------
export function setSharedAuctionMode() {
  // Compatibilité avec le réseau : les enchères sont toujours partagées.
}

// Gain d'un lot partagé remporté : même attribution que le local,
// historique "Remporté par <pseudo>".
export function applySharedAuctionWin(entry) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false };
  const amount = Math.max(0, Math.floor(Number(entry?.amount) || 0));
  const by = String(entry?.by || u?.pseudo || "Joueur").slice(0, 20);
  const lot = {
    catalogId: String(entry?.catalogId || ""),
    name: String(entry?.name || entry?.catalogId || "Lot"),
    qty: Math.max(1, Math.floor(Number(entry?.qty) || 1)),
    kind: String(entry?.kind || "catalog"),
    droneType: String(entry?.droneType || ""),
    formationId: String(entry?.formationId || ""),
    ammoGive: entry?.ammoGive && typeof entry.ammoGive === "object" ? { ...entry.ammoGive } : null,
    rocketsGive: entry?.rocketsGive && typeof entry.rocketsGive === "object" ? { ...entry.rocketsGive } : null,
    resourcesGive: entry?.resourcesGive && typeof entry.resourcesGive === "object" ? { ...entry.resourcesGive } : null,
    topBid: amount,
    myBid: 0,
  };
  const auction = ensureAuction(u);
  const grant = grantAuctionLot(u, lot);
  if (!grant?.ok) {
    u.credits = Math.max(0, Math.floor(Number(u.credits || 0) + amount));
    pushAuctionHistory(auction, { name: lot.name, result: "lost", amount, by });
    ensureUserShape(u);
    saveUser(u);
    return { ok: false, refunded: true, user: u };
  }
  pushAuctionHistory(auction, { name: lot.name, result: "won", amount, by });
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u, name: lot.name, amount };
}

// Surenchère subie sur un lot partagé : mise réservée remboursée,
// historique "Perdu".
export function applySharedAuctionLoss(entry) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false };
  const amount = Math.max(0, Math.floor(Number(entry?.amount) || 0));
  const by = String(entry?.by || "").slice(0, 20);
  if (amount > 0) u.credits = Math.max(0, Math.floor(Number(u.credits || 0) + amount));
  const auction = ensureAuction(u);
  pushAuctionHistory(auction, { name: String(entry?.name || "Lot"), result: "lost", amount, by });
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u };
}

// Lot partagé sans mise : historique "Expiré" (comme le local).
export function pushSharedAuctionExpired(name) {
  const u = getCurrentUserForMutation();
  if (!u) return { ok: false };
  const auction = ensureAuction(u);
  pushAuctionHistory(auction, { name: String(name || "Lot"), result: "expired", amount: 0, by: "" });
  ensureUserShape(u);
  saveUser(u);
  return { ok: true, user: u };
}
