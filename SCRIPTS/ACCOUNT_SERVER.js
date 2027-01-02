// SCRIPTS/ACCOUNT_SERVER.js — Comptes serveur (SQLite, zero dependance).
// Persistance autoritaire du blob user + auth par token. Les achats boutique
// sont calcules ici ; les autres mutations historiques arrivent encore par
// snapshot revisionne (anti-ecrasement silencieux).
// Le client local continue de sanitizer (plafond historique, sentinelle Infinity).

import { ownsAuctionLot } from "../SRC/DATA/AUCTION.js";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { computeHangarStats } from "../SHIP/SHIP_HANGARS.js";
import { activeBoosterMults, BOOSTERS, getBooster } from "../SRC/DATA/BOOSTERS.js";
import { pilotSkillMults } from "../SRC/DATA/PILOT_SKILLS.js";
import { calculateRankPoints } from "../SRC/CORE/PROGRESSION.js";
import { SHIP_PACKS, getShipDesignBaseId, getShipFamilyId, getShipFamilyIds, getShipFamilyName, getShipPackById, getShipDesignIds } from "../SHIP/SHIP_PACKS.js";
import { DRONE_XP_SHARE, getDroneLevel } from "../DRONE/DRONE_TYPES.js";
import { DRONE_DESIGNS, getDroneDesign } from "../DRONE/DRONE_DESIGNS.js";
import { createPet, getPetHullPrice, getPetLevel, PET_FUEL_MAX, PET_HULL_MAX_BUYS, PET_XP_SHARE } from "../PET/PET_TYPES.js";
import { PET_DESIGNS } from "../PET/PET_DESIGNS.js";
import { npcMapCreditMultiplier, resolveNpcReward } from "../NPC/NPC_BALANCE.js";
import { rollNpcAssemblyDirect } from "../NPC/NPC_ASSEMBLY.js";
import { rollQzRaidBox } from "../NPC/QZ_REWARD.js";
import { MODULE_ALL_STATS, MODULE_DAILY_ROLL_LIMIT, MODULE_DMG_STATS, MODULE_PCT_BAN, MODULE_ROLL_COST, MODULE_SELL_PRICES, MODULE_SPC_STATS, MODULE_STAT_FAMILY, MODULE_TIER_MALUS, getModuleRarity, getStatMaxPct } from "../SRC/DATA/MODULE_DROPS.js";
import { generateShipModule } from "../SRC/DATA/MODULE_GEN.js";
import { RETIRED_LIKE_PATTERNS, accountHasRetiredShip, retireShipModule, retireShipsInAccount } from "./RETIRED_SHIPS.js";
import { CATALOG, findCatalogItem } from "../SRC/CORE/CATALOG.js";
import { dailyRewardState } from "../SRC/DATA/DAILY_REWARD.js";
import { findPeriodicMission, isPeriodicMissionId, normalizePeriodicClaims, periodicQuestById, periodicQuestPeriods } from "../SRC/DATA/PERIODIC_QUESTS.js";
import { applyItemUpgrade, parseUpgradeId } from "../SRC/DATA/UPGRADES.js";
import { ITEM_LOCKED_ERROR, carryItemLock, isItemLocked, itemLockKey, setItemLocks } from "../SRC/DATA/ITEM_LOCKS.js";
import { createDrone, DRONE_FORMATIONS, DRONE_TYPES, getIrisPrice, SPECIAL_DRONE_PRICE } from "../DRONE/DRONE_TYPES.js";
import { getFaction, getFactionBaseSpawn } from "../SRC/CORE/FACTIONS.js";
import { CARGO_CAPACITY, RESOURCE_TYPES, cargoAdd, getRefineryRecipe, ORE_SELL_PRICES, planAutoUpgradeCharges, REFINERY_RECIPES, refineOreOutput, upgradeOreCapacity } from "../SRC/DATA/RESOURCES.js";
import { shipExtraCargoMult } from "../SRC/DATA/SHIP_EXTRAS.js";
import { getPetTradeBonusPct } from "../PET/PET_GEARS.js";
import { CRAFTING_ENABLED, getCraftingRecipe } from "../SRC/DATA/CRAFTING.js";
import { FIREWORK_TYPES } from "../SRC/DATA/FIREWORKS.js";
import { MINE_TYPES } from "../SRC/DATA/MINES.js";
import { EXTRA_TYPES } from "../SRC/DATA/EXTRAS.js";
import { BOOTY_KEY_TYPES } from "../SRC/DATA/BOOTY.js";
import { TECH_TYPES } from "../SRC/DATA/TECHS.js";
import { isHalloweenEventActive, seasonalCraftOpen } from "../NPC/NPC_HALLOWEEN.js";
import { compareWinterStanding, winterFinalStandings, winterFrostPointsFor, winterPeriodFrostPoints, winterRankingPeriods } from "../SRC/CORE/WINTER_CONVOY.js";
import { normalizeBattlepassState } from "../QUEST/BATTLEPASS.js";
import { currentQuestId, findQuestDefinition } from "../QUEST/QUEST_TYPES.js";
import { getPassShopOffer, PASS_MODULE_FORCED } from "../SRC/DATA/PASS_SHOP.js";
import { adventClaimableDays, adventParisDate, adventReward, adventToday } from "../SRC/DATA/ADVENT_CALENDAR.js";
import { SKYLAB_INSTANT_TRANSPORT_COST, SKYLAB_MAX_ROBOTS, SKYLAB_RESOURCE_IDS, SKYLAB_ROBOT_CREDIT_COST, SKYLAB_ROBOT_LIFETIME_MS, SKYLAB_TRANSPORT_COOLDOWN_SEC, canStartSkylabUpgrade, getSkylabModuleDef, isCollectorModule, normalizeSkylabState, skylabRobotCount, skylabStorageCap, tickSkylabState } from "../SRC/DATA/SKYLAB.js";
import { deployBuiltGalaxyGate, ETERNAL_INFINITE_MODE, GALAXY_GATE_DEFINITIONS, GALAXY_GATE_EVENT_REWARD_MULTIPLIER, isGalaxyGateRewardEventActive, normalizeGalaxyGateState, palladiumExchangeForEnergy, setGalaxyGateMultiplierArmed, spinGalaxyGate } from "../SRC/CORE/GALAXY_GATES.js";
import { authLink, emailServiceReady, emailTemplate, sendAccountEmail } from "./EMAIL_SERVICE.js";
import { clientIp } from "./CLIENT_IP.js";
import { UNLIMITED, UNLIMITED_STOCK } from "../SRC/DATA/UNLIMITED.js";
import { fillUnlimitedStocks } from "./UNLIMITED_STOCKS.js";
import { isTitleUnlocked } from "../SRC/DATA/TITLES.js";
import { SERVER_ID, peerAuthorized, peerForgot, peerLogin, peerPush, peerReady, peerTaken, serverCount } from "./PEER_ACCOUNTS.js";

const DB_DIR = resolve(process.env.ORBIT_DATA_DIR || resolve(process.cwd(), "SERVER_DATA"));
const DB_PATH = join(DB_DIR, "orbit.db");

const FACTIONS = new Set(["mmo", "eic", "vru"]);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;
const TOKEN_TTL_MS = 30 * 24 * 3600 * 1000;
const VERIFY_TTL_MS = 24 * 3600 * 1000;
const RESET_TTL_MS = 60 * 60 * 1000;
// Pseudo du pilote / du P.E.T : un changement par 24 h (horloge serveur).
const IDENTITY_COOLDOWN_MS = 24 * 3600 * 1000;
// Liens de changement d'adresse email (ancienne puis nouvelle adresse).
const EMAIL_CHANGE_TTL_MS = 24 * 3600 * 1000;
const PET_RENAME_CREDIT_COST = 1_000_000;
const PET_DEFAULT_NAME = "REX";
const BODY_LIMIT = 6_000_000;
const STARTER_CREDITS = UNLIMITED ? UNLIMITED_STOCK : 250_000_000;

// Anti-bourrinage register/login : 20/min/IP.
const rateLimits = new Map();
// Sauvegardes par minute et par IP (120 en jeu). Les vérifications qui
// jouent des Galaxy Gates en accéléré montent ce plafond pour leur serveur.
const SAVE_RATE_LIMIT = Math.max(1, Number(process.env.ORBIT_SAVE_RATE_LIMIT) || 120);
function rateLimited(ip, limit = 20) {
  const now = Date.now();
  const e = rateLimits.get(ip);
  if (!e || now > e.reset) {
    rateLimits.set(ip, { n: 1, reset: now + 60_000 });
    return false;
  }
  e.n++;
  return e.n > limit;
}

// --- Mots de passe : meme format que le client ("v1$salt$hex") ---
function sha256hex(str) {
  return createHash("sha256").update(String(str ?? ""), "utf8").digest("hex");
}
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimits) if (!entry || now > Number(entry.reset || 0) + 60_000) rateLimits.delete(key);
}, 60_000).unref?.();
// scrypt ASYNC : la version sync bloquait la boucle du processus (qui heberge
// aussi la simu multi) ~40-100 ms par login -> freeze pour tous les joueurs.
// Meme parametres/sortie que scryptSync, format v2$ inchange.
const scryptAsync = promisify(scrypt);
async function hashPassword(plain) {
  const salt = randomBytes(16).toString("hex");
  const derived = (await scryptAsync(String(plain ?? ""), salt, 64)).toString("hex");
  return `v2$${salt}$${derived}`;
}
async function verifyPassword(stored, candidate) {
  const c = String(candidate ?? "");
  if (typeof stored === "string" && stored.startsWith("v2$")) {
    const parts = String(stored).split("$");
    if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
    try {
      const actual = await scryptAsync(c, parts[1], 64);
      const expected = Buffer.from(parts[2], "hex");
      return actual.length === expected.length && timingSafeEqual(actual, expected);
    } catch { return false; }
  }
  if (typeof stored === "string" && stored.startsWith("v1$")) {
    const parts = String(stored).split("$");
    if (parts.length !== 3 || !parts[1] || !parts[2]) return false;
    const a = sha256hex(`${parts[1]}::${c}`);
    const b = parts[2];
    if (a.length !== b.length) return false;
    try {
      return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
    } catch {
      return false;
    }
  }
  return String(stored ?? "") === c; // legacy clair -> migre au login
}

const norm = (s) => String(s ?? "").trim().toLowerCase();
// Pseudo tapé par un joueur ou un admin : correspondance exacte d'abord ; sans
// tenir compte des majuscules seulement si un seul compte correspond (deux
// pseudos peuvent ne différer que par la casse).
function findUserRowByPseudo(raw) {
  const exact = String(raw ?? "").trim();
  if (!exact) return null;
  const hit = db.prepare("SELECT * FROM users WHERE pseudo = ?").get(exact);
  if (hit) return hit;
  const rows = db.prepare("SELECT * FROM users WHERE pseudo_norm = ? LIMIT 2").all(norm(exact));
  return rows.length === 1 ? rows[0] : null;
}
// Pseudo de connexion : privé, indépendant du pseudo affiché en jeu. Mêmes
// règles de casse que ci-dessus.
function findUserRowByLogin(raw) {
  const exact = String(raw ?? "").trim();
  if (!exact) return null;
  const hit = db.prepare("SELECT * FROM users WHERE login_name = ?").get(exact);
  if (hit) return hit;
  const rows = db.prepare("SELECT * FROM users WHERE login_norm = ? LIMIT 2").all(norm(exact));
  return rows.length === 1 ? rows[0] : null;
}
function uuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `u_${randomBytes(8).toString("hex")}${Date.now().toString(16)}`;
}

const authTokenHash = token => sha256hex(`orbit-auth:${String(token || "")}`);
function issueAccountToken(userId, kind, ttlMs) {
  const raw = randomBytes(32).toString("base64url");
  const now = Date.now();
  db.prepare("DELETE FROM account_auth_tokens WHERE user_id = ? AND kind = ?").run(String(userId), String(kind));
  db.prepare("INSERT INTO account_auth_tokens (token_hash, user_id, kind, created_at, expires_at, used_at) VALUES (?, ?, ?, ?, ?, 0)")
    .run(authTokenHash(raw), String(userId), String(kind), now, now + ttlMs);
  return raw;
}
function consumeAccountToken(raw, kind) {
  const now = Date.now();
  const hash = authTokenHash(raw);
  const row = db.prepare("SELECT * FROM account_auth_tokens WHERE token_hash = ? AND kind = ? AND used_at = 0 AND expires_at > ?")
    .get(hash, String(kind), now);
  if (!row) return null;
  const changed = db.prepare("UPDATE account_auth_tokens SET used_at = ? WHERE token_hash = ? AND used_at = 0").run(now, hash);
  return Number(changed.changes) === 1 ? row : null;
}
function testEmailBypass(email) {
  return /@[^@]+\.test$/i.test(String(email || "")) && !emailServiceReady();
}
const emailText = value => String(value || "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

async function sendVerificationEmail(user, rawToken) {
  const href = authLink({ verify: rawToken });
  await sendAccountEmail({
    to: user.email,
    subject: "Confirme ton inscription Hyperion Orbit",
    text: `Bonjour ${user.pseudo}, confirme ton inscription avec ce lien (valable 24 h) : ${href}`,
    html: emailTemplate("Confirme ton inscription", `Bienvenue ${emailText(user.pseudo)}. Confirme ton adresse email pour activer ton compte. Ce lien expire dans 24 heures.`, "Activer mon compte", href),
  });
}

// Fin de l'event : clés du passe et progression effacées, même pour un compte
// hors ligne à la fin. Bonbons et modules tirés sont conservés.
export function clearExpiredBattlepass(data, now = new Date()) {
  if (isHalloweenEventActive(now)) return false;
  const resources = data?.inventory?.resources;
  const hasKeys = Number(resources?.battlepass_key) > 0;
  const pass = data?.battlepass;
  const hasProgress = Object.values(pass?.progress || {}).some(value => Number(value) > 0) || pass?.claimed?.length > 0;
  if (hasKeys) delete resources.battlepass_key;
  if (hasProgress) data.battlepass = normalizeBattlepassState(null);
  return hasKeys || hasProgress;
}

// Une seule passe par fin d'event (ou au démarrage hors event) : parcourir les
// comptes à chaque minute coûterait pour rien.
let battlepassEventSeen = null;
export function sweepExpiredBattlepass(now = new Date()) {
  const active = isHalloweenEventActive(now);
  const due = !active && battlepassEventSeen !== false;
  battlepassEventSeen = active;
  if (!due) return 0;
  let cleared = 0;
  try {
    const rows = db.prepare(`SELECT id, data, revision FROM users
      WHERE json_extract(data, '$.inventory.resources.battlepass_key') > 0
        OR json_extract(data, '$.battlepass') IS NOT NULL`).all();
    for (const row of rows) {
      const data = JSON.parse(row.data);
      if (!clearExpiredBattlepass(data, now)) continue;
      const updatedAt = Date.now();
      data.revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
      data.updatedAt = updatedAt;
      db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
        .run(accountDataJson(data, row.id), data.revision, updatedAt, row.id);
      cleared += 1;
    }
  } catch (e) { console.error("[battlepass] nettoyage fin d'event :", e?.message || e); }
  if (cleared) console.log(`[battlepass] Fin d'event : ${cleared} compte(s) remis à zéro.`);
  return cleared;
}

// --- Modules de vaisseau : table ship_modules ---
// Les modules (des milliers sur certains comptes, 80 % du poids du JSON)
// ne sont plus dans users.data : chaque écriture du compte les recopiait.
// Un compte chargé par rowToPublic / adminParseData porte une liste
// `inventory.shipModules` paresseuse : lue seulement si le code y touche.
// accountDataJson, appelé à chaque écriture du compte, reporte dans la
// table les modules ajoutés / modifiés / retirés et sort la liste du JSON.
// `shipModulesRev` (dans users.data) avance à chaque changement de la table.
const moduleSnapshots = new WeakMap(); // data -> Map(module_id -> json) lu en table

function loadShipModuleRows(uid) {
  return rawDb.prepare("SELECT module_id, data FROM ship_modules WHERE user_id = ? ORDER BY pos").all(String(uid));
}
function storedShipModules(uid) {
  return new Map(loadShipModuleRows(uid).map((row) => [row.module_id, row.data]));
}

function attachShipModules(data, uid) {
  if (!data || typeof data !== "object" || !uid) return data;
  if (!data.inventory || typeof data.inventory !== "object" || Array.isArray(data.inventory)) data.inventory = {};
  const inventory = data.inventory;
  if (Object.hasOwn(inventory, "shipModules")) return data;
  const define = (value) => Object.defineProperty(inventory, "shipModules", { value, writable: true, enumerable: true, configurable: true });
  Object.defineProperty(inventory, "shipModules", {
    enumerable: true, configurable: true,
    get() {
      const rows = loadShipModuleRows(uid);
      moduleSnapshots.set(data, new Map(rows.map((row) => [row.module_id, row.data])));
      const list = [];
      for (const row of rows) { try { list.push(JSON.parse(row.data)); } catch {} }
      define(list);
      return list;
    },
    set(value) {
      moduleSnapshots.set(data, storedShipModules(uid));
      define(value);
    },
  });
  return data;
}

// Combat / récompenses : seuls les modules équipés comptent.
function mountedShipModules(uid, data) {
  const ids = new Set();
  for (const hangar of Array.isArray(data?.hangars) ? data.hangars : []) {
    for (const fit of [hangar?.fits?.["1"], hangar?.fits?.["2"], hangar?.fit]) {
      for (const id of Array.isArray(fit?.shipMods) ? fit.shipMods : []) if (id) ids.add(String(id));
    }
  }
  const list = [];
  if (!ids.size) return list;
  const get = rawDb.prepare("SELECT data FROM ship_modules WHERE user_id = ? AND module_id = ?");
  for (const id of ids) {
    const row = get.get(String(uid), id);
    if (row) { try { list.push(JSON.parse(row.data)); } catch {} }
  }
  return list;
}

function shipModuleKey(module, text) {
  const id = String(module?.id ?? "");
  return id ? id.slice(0, 200) : `~noid:${createHash("sha1").update(text).digest("hex")}`;
}

// stored : Map(module_id -> json) de la table, qui suit l'écriture.
// Sans stored, la liste n'ajoute ou ne modifie que ses propres modules.
// Retourne les clés écrites ({ set, del }).
function syncShipModules(uid, list, stored) {
  const userId = String(uid);
  const upsert = rawDb.prepare(`INSERT INTO ship_modules (user_id, module_id, pos, data) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, module_id) DO UPDATE SET data = excluded.data WHERE ship_modules.data <> excluded.data`);
  const seen = new Set();
  const changes = { set: new Set(), del: new Set() };
  let nextPos = null;
  for (const module of list) {
    if (!module || typeof module !== "object") continue;
    const text = JSON.stringify(module);
    const key = shipModuleKey(module, text);
    if (seen.has(key)) continue;
    seen.add(key);
    if (stored && stored.get(key) === text) continue;
    nextPos ??= Number(rawDb.prepare("SELECT COALESCE(MAX(pos), -1) + 1 AS pos FROM ship_modules WHERE user_id = ?").get(userId)?.pos) || 0;
    if (Number(upsert.run(userId, key, nextPos++, text)?.changes) > 0) changes.set.add(key);
    stored?.set(key, text);
  }
  if (stored) {
    const remove = rawDb.prepare("DELETE FROM ship_modules WHERE user_id = ? AND module_id = ?");
    for (const key of [...stored.keys()]) {
      if (seen.has(key)) continue;
      remove.run(userId, key);
      stored.delete(key);
      changes.del.add(key);
    }
  }
  return changes;
}

// Derniers changements par compte : uid -> Map(shipModulesRev -> { set, del }).
// Une réponse au jeu peut alors porter seulement ces changements au lieu de
// toute la liste (après un tirage, une vente, un don admin...). Mémoire
// seule : après un redémarrage, la liste complète repart une fois.
const MODULE_LOG_REVS = 32;
const MODULE_LOG_ACCOUNTS = 5000;
const moduleChangeLog = new Map();
function noteShipModuleChanges(uid, rev, changes) {
  const key = String(uid);
  let log = moduleChangeLog.get(key);
  if (log) moduleChangeLog.delete(key);
  else log = new Map();
  moduleChangeLog.set(key, log);
  log.delete(rev);
  log.set(rev, changes);
  while (log.size > MODULE_LOG_REVS) log.delete(log.keys().next().value);
  while (moduleChangeLog.size > MODULE_LOG_ACCOUNTS) moduleChangeLog.delete(moduleChangeLog.keys().next().value);
}
function bumpShipModulesRev(data, uid, changes) {
  if (!changes.set.size && !changes.del.size) return false;
  data.shipModulesRev = Math.max(0, Math.floor(Number(data.shipModulesRev) || 0)) + 1;
  noteShipModuleChanges(uid, data.shipModulesRev, changes);
  return true;
}
function shipModuleChangesSince(uid, from, to) {
  const log = moduleChangeLog.get(String(uid));
  if (!log) return null;
  const set = new Set(), del = new Set();
  for (let rev = from + 1; rev <= to; rev++) {
    const changes = log.get(rev);
    if (!changes) return null;
    for (const key of changes.set) { set.add(key); del.delete(key); }
    for (const key of changes.del) { del.add(key); set.delete(key); }
  }
  if (set.size + del.size > 2000 || [...set, ...del].some((key) => key.startsWith("~noid:"))) return null;
  const get = rawDb.prepare("SELECT data FROM ship_modules WHERE user_id = ? AND module_id = ?");
  const modules = [];
  for (const key of set) {
    const row = get.get(String(uid), key);
    if (!row) { del.add(key); continue; }
    try { modules.push(JSON.parse(row.data)); } catch { return null; }
  }
  return { from, to, set: modules, del: [...del] };
}

// JSON du compte à écrire : jamais la liste des modules (voir plus haut).
function accountDataJson(data, uid) {
  fillUnlimitedStocks(data);
  const inventory = data?.inventory;
  const desc = inventory && typeof inventory === "object" ? Object.getOwnPropertyDescriptor(inventory, "shipModules") : null;
  if (!desc) return JSON.stringify(data);
  if (!desc.get && Array.isArray(desc.value)) bumpShipModulesRev(data, uid, syncShipModules(uid, desc.value, moduleSnapshots.get(data) || null));
  delete inventory.shipModules;
  try { return JSON.stringify(data); }
  finally { Object.defineProperty(inventory, "shipModules", desc); }
}

// Sauvegarde du jeu : { set: [modules ajoutés/modifiés], del: [ids] }.
function applyShipModuleDiff(uid, diff) {
  const changes = syncShipModules(uid, diff.set, null);
  const remove = rawDb.prepare("DELETE FROM ship_modules WHERE user_id = ? AND module_id = ?");
  for (const id of diff.del) {
    const key = String(id).slice(0, 200);
    if (Number(remove.run(String(uid), key)?.changes) > 0) { changes.del.add(key); changes.set.delete(key); }
  }
  return changes;
}
function shipModuleCount(uid) {
  return Number(rawDb.prepare("SELECT COUNT(*) AS n FROM ship_modules WHERE user_id = ?").get(String(uid))?.n) || 0;
}

// Tout compte renvoyé au jeu porte ses modules, sauf si le jeu possède déjà
// cette version de la liste (en-tête x-orbit-modules "id:rev") : la réponse
// indique alors `modulesOmitted` et le jeu garde sa copie. Si sa version est
// plus ancienne mais connue du journal, `moduleChanges` porte l'écart.
function withAccountModules(res, obj) {
  const user = obj?.user;
  const inventory = user?.inventory;
  if (!user || typeof user !== "object" || !user.id || !inventory || typeof inventory !== "object") return obj;
  if (!Object.hasOwn(inventory, "shipModules")) attachShipModules(user, String(user.id));
  const known = res?._orbitModules;
  const rev = Math.floor(Number(user.shipModulesRev) || 0);
  if (!known || !(rev > 0) || known.id !== String(user.id) || known.rev > rev) return obj;
  const moduleChanges = known.rev < rev ? shipModuleChangesSince(user.id, known.rev, rev) : null;
  if (known.rev < rev && !moduleChanges) return obj;
  const lean = {};
  for (const key of Object.keys(inventory)) if (key !== "shipModules") lean[key] = inventory[key];
  return { ...obj, user: { ...user, inventory: lean }, modulesOmitted: true, ...(moduleChanges ? { moduleChanges } : null) };
}

// Une fois : sort les modules de chaque users.data vers ship_modules.
function migrateShipModules() {
  const rows = rawDb.prepare("SELECT id, data FROM users WHERE json_type(data, '$.inventory.shipModules') = 'array'").all();
  if (!rows.length) return;
  const started = Date.now();
  let modules = 0;
  rawDb.exec("BEGIN IMMEDIATE");
  try {
    const insert = rawDb.prepare("INSERT OR IGNORE INTO ship_modules (user_id, module_id, pos, data) VALUES (?, ?, ?, ?)");
    const update = rawDb.prepare("UPDATE users SET data = ? WHERE id = ?");
    for (const row of rows) {
      const data = JSON.parse(row.data);
      let pos = 0;
      for (const module of data.inventory.shipModules) {
        if (!module || typeof module !== "object") continue;
        const text = JSON.stringify(module);
        if (Number(insert.run(String(row.id), shipModuleKey(module, text), pos++, text)?.changes) > 0) modules++;
      }
      delete data.inventory.shipModules;
      data.shipModulesRev = Math.max(1, Math.floor(Number(data.shipModulesRev) || 0) + 1);
      update.run(JSON.stringify(data), row.id);
    }
    rawDb.exec("COMMIT");
  } catch (e) {
    try { rawDb.exec("ROLLBACK"); } catch {}
    throw e;
  }
  console.log(`[account] Modules déplacés en table : ${modules} modules, ${rows.length} comptes (${Date.now() - started} ms).`);
}

// Au démarrage : convertit les comptes qui portent encore un vaisseau retiré
// (voir RETIRED_SHIPS.js), modules compris. Révision + jeton admin : un jeu
// resté ouvert adopte l'état converti au lieu de le réécraser. Idempotent.
function migrateRetiredShips() {
  const where = RETIRED_LIKE_PATTERNS.map(() => "data LIKE ?").join(" OR ");
  const uids = new Set([
    ...rawDb.prepare(`SELECT id FROM users WHERE ${where}`).all(...RETIRED_LIKE_PATTERNS).map((r) => String(r.id)),
    ...rawDb.prepare(`SELECT DISTINCT user_id FROM ship_modules WHERE ${where}`).all(...RETIRED_LIKE_PATTERNS).map((r) => String(r.user_id)),
  ]);
  if (!uids.size) return;
  const started = Date.now();
  let accounts = 0, modules = 0;
  rawDb.exec("BEGIN IMMEDIATE");
  try {
    const getUser = rawDb.prepare("SELECT id, pseudo, data, revision FROM users WHERE id = ?");
    const getModules = rawDb.prepare(`SELECT module_id, data FROM ship_modules WHERE user_id = ? AND (${where})`);
    const setModule = rawDb.prepare("UPDATE ship_modules SET data = ? WHERE user_id = ? AND module_id = ?");
    const setUser = rawDb.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?");
    for (const uid of uids) {
      const row = getUser.get(uid);
      if (!row) continue;
      const data = JSON.parse(row.data || "{}") || {};
      const report = retireShipsInAccount(data, { addHangar: addServerHangar });
      const changes = { set: new Set(), del: new Set() };
      for (const mod of getModules.all(uid, ...RETIRED_LIKE_PATTERNS)) {
        let module;
        try { module = JSON.parse(mod.data); } catch { continue; }
        if (!retireShipModule(module)) continue;
        setModule.run(JSON.stringify(module), uid, mod.module_id);
        changes.set.add(mod.module_id);
      }
      if (!report && !changes.set.size) continue;
      bumpShipModulesRev(data, uid, changes);
      const now = Date.now();
      data.revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
      data._adminWriteToken = randomBytes(12).toString("hex");
      data.updatedAt = now;
      setUser.run(JSON.stringify(data), data.revision, now, uid);
      accounts++;
      modules += changes.set.size;
      console.log(`[retired-ships] ${row.pseudo} (${uid}) : ${JSON.stringify({ ...report, modules: changes.set.size })}`);
    }
    rawDb.exec("COMMIT");
  } catch (e) {
    try { rawDb.exec("ROLLBACK"); } catch {}
    throw e;
  }
  console.log(`[retired-ships] ${accounts} compte(s) convertis, ${modules} module(s) (${Date.now() - started} ms).`);
}

// --- Récompenses NPC en mémoire ---
// Un kill ne relit ni ne réécrit plus le compte complet (jusqu'à 1,5 Mo de
// JSON) pour chaque membre du groupe dans la boucle de jeu : ça gelait la
// simulation NPC de toutes les maps (rollbacks côté client). Le compte parsé
// reste en mémoire, les gains s'y ajoutent et l'écriture est groupée.
// Toute autre requête sur `users` passe par guardUsersTable : elle écrit
// d'abord les gains en attente, et une écriture étrangère invalide le cache.
const NPC_REWARD_FLUSH_AGE_MS = 2000;
const NPC_ACCOUNT_IDLE_MS = 120_000;
// uid -> { uid, data, revision, dbRevision, base, dirtySince, txKeys, usedAt }
const npcAccounts = new Map();

function dropNpcAccount(uid) {
  const entry = npcAccounts.get(uid);
  if (entry && !entry.dirtySince) npcAccounts.delete(uid);
}
function dropNpcAccounts() {
  for (const [uid, entry] of npcAccounts) if (!entry.dirtySince) npcAccounts.delete(uid);
}

// uid : ce compte seulement ; minAgeMs : seulement les gains assez anciens.
export function flushNpcRewards(uid = null, minAgeMs = 0) {
  if (!rawDb) return;
  const now = Date.now();
  const due = [];
  for (const entry of uid === null ? npcAccounts.values() : [npcAccounts.get(uid)].filter(Boolean)) {
    if (entry.dirtySince && now - entry.dirtySince >= minAgeMs) due.push(entry);
  }
  if (!due.length) return;
  const own = !rawDb.isTransaction;
  const written = [], lost = [];
  try {
    if (own) rawDb.exec("BEGIN IMMEDIATE");
    const update = rawDb.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ? AND revision = ?");
    const tx = rawDb.prepare("INSERT OR IGNORE INTO npc_reward_tx (tx_key, user_id, created_at) VALUES (?, ?, ?)");
    for (const entry of due) {
      const changed = update.run(JSON.stringify(entry.data), entry.revision, Number(entry.data.updatedAt) || now, entry.uid, entry.dbRevision);
      if (!(Number(changed?.changes) > 0)) { lost.push(entry); continue; }
      for (const [key, at] of entry.txKeys) tx.run(key, entry.uid, at);
      written.push(entry);
    }
    if (own) rawDb.exec("COMMIT");
  } catch (e) {
    if (own) { try { rawDb.exec("ROLLBACK"); } catch {} }
    console.error("[account] écriture des récompenses NPC :", e?.message || e);
    return;
  }
  for (const entry of written) {
    entry.dbRevision = entry.revision;
    entry.dirtySince = 0;
    entry.txKeys.clear();
  }
  for (const entry of lost) {
    // Compte modifié hors de ce serveur (script GIVE_*...) entre deux écritures.
    npcAccounts.delete(entry.uid);
    console.error(`[account] récompenses NPC perdues pour ${entry.uid} : compte modifié ailleurs.`);
  }
}

function npcRewardAccount(uid) {
  let entry = npcAccounts.get(uid);
  if (entry && !entry.dirtySince) {
    const current = rawDb.prepare("SELECT revision FROM users WHERE id = ?").get(uid);
    if (!current || Number(current.revision) !== entry.dbRevision) { npcAccounts.delete(uid); entry = null; }
  }
  if (!entry) {
    const row = rawDb.prepare("SELECT data, revision FROM users WHERE id = ?").get(uid);
    if (!row) return null;
    let data = null;
    try { data = JSON.parse(row.data || "{}"); } catch {}
    if (!data || typeof data !== "object") return null;
    const dbRevision = Number(row.revision) || 0;
    entry = {
      uid, data, dbRevision, base: dbRevision,
      revision: Math.max(Math.floor(Number(data.revision) || 0), dbRevision),
      dirtySince: 0, txKeys: new Map(), usedAt: 0,
    };
    npcAccounts.set(uid, entry);
  }
  entry.usedAt = Date.now();
  return entry;
}

// Depuis `base`, seuls les gains NPC ont changé : on recopie ces champs (petits)
// sur la version déjà chargée au lieu de reparser tout le compte.
function withNpcRewards(previous, entry) {
  const data = entry.data;
  return {
    ...previous,
    credits: data.credits,
    stats: structuredClone(data.stats),
    inventory: { ...(previous.inventory || {}), resources: structuredClone(data.inventory?.resources || {}) },
    drones: data.drones ? { ...(previous.drones || {}), items: structuredClone(data.drones.items) } : previous.drones,
    pet: data.pet ? structuredClone(data.pet) : previous.pet,
    updatedAt: data.updatedAt,
    revision: entry.revision,
  };
}

const USERS_SQL = /\busers\b/i;
const USERS_WRITE_SQL = /^\s*(?:INSERT|UPDATE|DELETE|REPLACE)\b/i;
const USERS_BY_ID_SQL = /\bWHERE\s+id\s*=\s*\?\s*$/i;
function guardUsersTable(raw) {
  const bind = (target, prop) => {
    const value = target[prop];
    return typeof value === "function" ? value.bind(target) : value;
  };
  const statement = (stmt, sql) => {
    const write = USERS_WRITE_SQL.test(sql), byId = USERS_BY_ID_SQL.test(sql);
    const call = (method, args) => {
      const uid = byId ? String(args[args.length - 1] ?? "") : null;
      flushNpcRewards(uid);
      const out = stmt[method](...args);
      if (write) { if (uid !== null) dropNpcAccount(uid); else dropNpcAccounts(); }
      return out;
    };
    return new Proxy(stmt, {
      get(target, prop) {
        if (prop === "run" || prop === "get" || prop === "all" || prop === "iterate") return (...args) => call(prop, args);
        return bind(target, prop);
      },
    });
  };
  return new Proxy(raw, {
    get(target, prop) {
      if (prop === "prepare") return (sql) => {
        const stmt = target.prepare(sql);
        return USERS_SQL.test(String(sql)) ? statement(stmt, String(sql)) : stmt;
      };
      if (prop === "exec") return (sql) => {
        const text = String(sql), users = USERS_SQL.test(text);
        // Avant une transaction étrangère : rien ne doit rester en attente dedans.
        if (users || /^\s*BEGIN\b/i.test(text)) flushNpcRewards();
        const out = target.exec(sql);
        if (users) dropNpcAccounts();
        return out;
      };
      return bind(target, prop);
    },
  });
}

// --- Base ---
let db = null;
let rawDb = null;
export function initAccountDb() {
  if (db) return db;
  mkdirSync(DB_DIR, { recursive: true });
  rawDb = new DatabaseSync(DB_PATH);
  // WAL : un commit n'attend plus un fsync complet du fichier ; les lectures
  // ne bloquent plus les écritures. NORMAL reste sûr en WAL (pas de corruption,
  // au pire la dernière transaction perdue sur coupure de courant).
  try { rawDb.exec("PRAGMA journal_mode = WAL"); } catch {}
  try { rawDb.exec("PRAGMA synchronous = NORMAL"); } catch {}
  db = guardUsersTable(rawDb);
  let hadEmailVerifiedColumn = false;
  try { hadEmailVerifiedColumn = db.prepare("PRAGMA table_info(users)").all().some(row => row.name === "email_verified_at"); } catch {}
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      pseudo TEXT NOT NULL,
      pseudo_norm TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL,
      faction TEXT NOT NULL DEFAULT 'mmo',
      password_hash TEXT NOT NULL,
      data TEXT NOT NULL DEFAULT '{}',
      revision INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      email_verified_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS auction_state (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      data TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_pseudo_exact ON users(pseudo);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE TABLE IF NOT EXISTS account_auth_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_account_auth_tokens_user ON account_auth_tokens(user_id, kind);
    CREATE TABLE IF NOT EXISTS account_save_tx (
      user_id TEXT NOT NULL,
      save_id TEXT NOT NULL,
      request_hash TEXT NOT NULL,
      metadata TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, save_id)
    );
    CREATE INDEX IF NOT EXISTS idx_account_save_tx_created ON account_save_tx(user_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS pvp_stats (
      user_id TEXT PRIMARY KEY,
      kills INTEGER NOT NULL DEFAULT 0,
      xp INTEGER NOT NULL DEFAULT 0,
      honneur INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS pvp_ship_kills (
      user_id TEXT NOT NULL,
      ship TEXT NOT NULL,
      kills INTEGER NOT NULL DEFAULT 0,
      xp INTEGER NOT NULL DEFAULT 0,
      honneur INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, ship)
    );
    CREATE INDEX IF NOT EXISTS idx_pvp_ship_kills_user ON pvp_ship_kills(user_id);
    CREATE TABLE IF NOT EXISTS pvp_pet_kills (
      user_id TEXT PRIMARY KEY,
      kills INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS npc_reward_tx (
      tx_key TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_npc_reward_tx_created ON npc_reward_tx(created_at);
    CREATE TABLE IF NOT EXISTS friends (
      user_id TEXT NOT NULL,
      friend_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, friend_id)
    );
    CREATE INDEX IF NOT EXISTS idx_friends_user ON friends(user_id);
    CREATE TABLE IF NOT EXISTS friend_requests (
      from_id TEXT NOT NULL,
      to_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (from_id, to_id)
    );
    CREATE TABLE IF NOT EXISTS clans (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tag TEXT NOT NULL,
      tag_norm TEXT NOT NULL DEFAULT '',
      leader_id TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_clans_tag ON clans(tag_norm);
    CREATE TABLE IF NOT EXISTS clan_members (
      clan_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_clan_members_clan ON clan_members(clan_id);
    CREATE TABLE IF NOT EXISTS clan_invites (
      clan_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      from_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (clan_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_clan_invites_user ON clan_invites(user_id);
    CREATE TABLE IF NOT EXISTS clan_applications (
      clan_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (clan_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_clan_applications_user ON clan_applications(user_id);
    CREATE TABLE IF NOT EXISTS clan_ranks (
      clan_id TEXT NOT NULL,
      id TEXT NOT NULL,
      name TEXT NOT NULL,
      rights INTEGER NOT NULL DEFAULT 0,
      builtin TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      PRIMARY KEY (clan_id, id)
    );
    CREATE TABLE IF NOT EXISTS clan_diplo (
      id TEXT PRIMARY KEY,
      from_clan TEXT NOT NULL,
      to_clan TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'nap',
      status TEXT NOT NULL DEFAULT 'pending',
      kills_from INTEGER NOT NULL DEFAULT 0,
      kills_to INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      ends_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_clan_diplo_clans ON clan_diplo(from_clan, to_clan);
    CREATE TABLE IF NOT EXISTS clan_log (
      clan_id TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_clan_log_clan ON clan_log(clan_id, created_at);
  `);
  try { db.exec("ALTER TABLE users ADD COLUMN email_verified_at INTEGER NOT NULL DEFAULT 0"); } catch {}
  // Délais de renommage : colonnes serveur, jamais dans le blob sauvegardé
  // par le client (qu'il pourrait réécrire pour contourner les 24 h).
  try { db.exec("ALTER TABLE users ADD COLUMN pseudo_changed_at INTEGER NOT NULL DEFAULT 0"); } catch {}
  try { db.exec("ALTER TABLE users ADD COLUMN pet_pseudo_changed_at INTEGER NOT NULL DEFAULT 0"); } catch {}
  // Changement d'adresse en attente : confirmé sur l'ancienne puis la nouvelle.
  db.exec(`CREATE TABLE IF NOT EXISTS account_email_change (
    user_id TEXT PRIMARY KEY,
    new_email TEXT NOT NULL,
    created_at INTEGER NOT NULL
  )`);
  // Compatibilité : les comptes créés avant l'arrivée de la validation email
  // restent utilisables. Cette migration ne s'exécute qu'une seule fois.
  if (!hadEmailVerifiedColumn) {
    try { db.exec("UPDATE users SET email_verified_at = created_at WHERE email_verified_at = 0"); } catch {}
  }
  // Menage des sessions expirees (toutes les heures).
  rawDb.exec(`
    CREATE TABLE IF NOT EXISTS ship_modules (
      user_id TEXT NOT NULL,
      module_id TEXT NOT NULL,
      pos INTEGER NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (user_id, module_id)
    );
    CREATE INDEX IF NOT EXISTS idx_ship_modules_pos ON ship_modules(user_id, pos);
    CREATE TRIGGER IF NOT EXISTS trg_users_delete_ship_modules AFTER DELETE ON users
      BEGIN DELETE FROM ship_modules WHERE user_id = OLD.id; END;
  `);
  migrateShipModules();
  migrateRetiredShips();
  const purge = () => {
    try { db.prepare("DELETE FROM sessions WHERE expires_at < ?").run(Date.now()); } catch {}
    try { db.prepare("DELETE FROM account_auth_tokens WHERE expires_at < ? OR used_at > 0").run(Date.now()); } catch {}
    try { db.prepare("DELETE FROM account_email_change WHERE created_at < ?").run(Date.now() - 2 * EMAIL_CHANGE_TTL_MS); } catch {}
    try {
      const stale = db.prepare("SELECT id FROM users WHERE email_verified_at = 0 AND created_at < ?").all(Date.now() - VERIFY_TTL_MS);
      for (const row of stale) {
        db.prepare("DELETE FROM account_auth_tokens WHERE user_id = ?").run(row.id);
        db.prepare("DELETE FROM users WHERE id = ?").run(row.id);
      }
    } catch {}
    try { db.prepare("DELETE FROM npc_reward_tx WHERE created_at < ?").run(Date.now() - 7 * 24 * 3600_000); } catch {}
  };
  purge();
  setInterval(purge, 3600_000).unref?.();
  sweepExpiredBattlepass();
  setInterval(sweepExpiredBattlepass, 60_000).unref?.();
  // Chaque compte part sur le disque ~2 s après son premier gain en attente,
  // en une seule écriture quel que soit le nombre de kills entre-temps.
  setInterval(() => {
    flushNpcRewards(null, NPC_REWARD_FLUSH_AGE_MS);
    const idle = Date.now() - NPC_ACCOUNT_IDLE_MS;
    for (const [uid, entry] of npcAccounts) if (!entry.dirtySince && entry.usedAt < idle) npcAccounts.delete(uid);
  }, 500).unref?.();
  process.on("exit", () => { try { flushNpcRewards(); } catch {} });
  // Clans : recrutement ouvert/fermé pour les bases existantes.
  try { db.exec("ALTER TABLE clans ADD COLUMN open INTEGER NOT NULL DEFAULT 1"); } catch {}
  // Clans : annonce (message du jour) et banque de crédits.
  try { db.exec("ALTER TABLE clans ADD COLUMN motd TEXT NOT NULL DEFAULT ''"); } catch {}
  try { db.exec("ALTER TABLE clans ADD COLUMN motd_at INTEGER NOT NULL DEFAULT 0"); } catch {}
  try { db.exec("ALTER TABLE clans ADD COLUMN bank INTEGER NOT NULL DEFAULT 0"); } catch {}
  // Clans : dernier renommage du tag / du nom (1 fois par 24 h chacun).
  try { db.exec("ALTER TABLE clans ADD COLUMN tag_changed_at INTEGER NOT NULL DEFAULT 0"); } catch {}
  try { db.exec("ALTER TABLE clans ADD COLUMN name_changed_at INTEGER NOT NULL DEFAULT 0"); } catch {}
  // Crédits reçus de la banque depuis l'arrivée (plafond 50 M / jour de clan).
  try { db.exec("ALTER TABLE clan_members ADD COLUMN bank_received INTEGER NOT NULL DEFAULT 0"); } catch {}
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS clan_bank_log (
      clan_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      amount INTEGER NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_clan_bank_log_clan ON clan_bank_log(clan_id, created_at);`);
  } catch {}
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS clan_announcements (
      clan_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_clan_announcements_clan ON clan_announcements(clan_id, created_at);`);
  } catch {}
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS friend_blocks (
      user_id TEXT NOT NULL,
      blocked_id TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, blocked_id)
    );
    CREATE INDEX IF NOT EXISTS idx_friend_blocks_blocked ON friend_blocks(blocked_id);`);
  } catch {}
  // Calendrier de l'Avent : une ligne par porte ouverte (clé = anti-doublon).
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS advent_claims (
      user_id TEXT NOT NULL,
      year INTEGER NOT NULL,
      day INTEGER NOT NULL,
      claimed_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, year, day)
    );`);
  } catch {}
  // Classement Winter : versements faits (un par classement terminé) et gains
  // de chaque pilote du top, crédités au compte quand le jeu les réclame.
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS winter_ranking_payouts (
      period_key TEXT PRIMARY KEY,
      winners INTEGER NOT NULL DEFAULT 0,
      paid_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS winter_ranking_rewards (
      period_key TEXT NOT NULL,
      user_id TEXT NOT NULL,
      rank INTEGER NOT NULL,
      frost_points INTEGER NOT NULL,
      reward TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      claimed_at INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (period_key, user_id)
    );
    CREATE INDEX IF NOT EXISTS idx_winter_ranking_rewards_user ON winter_ranking_rewards(user_id, claimed_at);`);
  } catch {}
  // Leviathan Gate retirée du jeu : tables de classement et points des
  // comptes supprimés (sans effet une fois fait).
  try { db.exec("DROP TABLE IF EXISTS leviathan_ranking_rewards; DROP TABLE IF EXISTS leviathan_ranking_payouts;"); } catch {}
  try { db.exec("UPDATE users SET data = json_remove(data, '$.leviathan') WHERE json_extract(data, '$.leviathan') IS NOT NULL"); } catch {}
  // Le rang Chef affiche tous les droits, banque comprise.
  try { db.exec("UPDATE clan_ranks SET rights = 31 WHERE builtin = 'leader' AND rights != 31"); } catch {}
  // Migration : colonne pseudo_norm pour les bases existantes (casse affichee preservee).
  try { db.exec("ALTER TABLE users ADD COLUMN pseudo_norm TEXT NOT NULL DEFAULT ''"); } catch {}
  try { db.exec("UPDATE users SET pseudo_norm = lower(trim(pseudo)) WHERE pseudo_norm = '' OR pseudo_norm IS NULL"); } catch {}
  // Pseudos uniques à la lettre près : "PiloteB" et "piloteb" sont deux
  // comptes distincts. pseudo_norm (minuscules) ne sert plus qu'à la
  // recherche tolérante (voir findUserRowByPseudo).
  try { db.exec("DROP INDEX IF EXISTS idx_users_pseudo"); } catch {}
  try { db.exec("CREATE INDEX IF NOT EXISTS idx_users_pseudo_lower ON users(pseudo_norm)"); } catch {}
  try { db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_pseudo_exact ON users(pseudo)"); } catch {}
  // Pseudo de connexion séparé du pseudo en jeu. Les comptes existants gardent
  // celui qu'ils utilisaient déjà ; un compte déjà rempli n'est plus touché.
  try { db.exec("ALTER TABLE users ADD COLUMN login_name TEXT"); } catch {}
  try { db.exec("ALTER TABLE users ADD COLUMN login_norm TEXT"); } catch {}
  try { db.exec("ALTER TABLE users ADD COLUMN login_changed_at INTEGER NOT NULL DEFAULT 0"); } catch {}
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_login ON users(login_name)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_users_login_lower ON users(login_norm)");
  db.exec("UPDATE OR IGNORE users SET login_name = trim(pseudo), login_norm = pseudo_norm WHERE login_name IS NULL");
  // Fin de classement Winter : top 30 figé quelques minutes après minuit.
  try { payoutWinterRankings(); } catch {}
  setInterval(() => { try { payoutWinterRankings(); } catch {} }, 60_000).unref?.();
  try { resetEternalInfiniteAccounts(); } catch (e) { console.error("[eternal] remise à zéro :", e?.message || e); }
  return db;
}

// Gate Eternal redevenue une GG classique (ETERNAL_INFINITE_MODE coupé) :
// chaque compte qui garde une trace du mode infini (portail posé, run en
// cours, boucles, record de vagues) est remis à zéro, et ceux restés dans
// l'ancienne instance Eternal reviennent à leur base X-1. Sans effet une
// fois fait (plus aucun compte ne correspond).
function resetEternalInfiniteAccounts() {
  if (ETERNAL_INFINITE_MODE) return;
  const rows = db.prepare(`SELECT id, pseudo, faction, revision, data FROM users
    WHERE json_extract(data, '$.eternalGate.deployed') = 1
       OR json_extract(data, '$.eternalGate.inRun') = 1
       OR json_extract(data, '$.eternalGate.loopsDone') > 0
       OR json_extract(data, '$.eternalGate.wavesDone') > 0
       OR json_extract(data, '$.eternalGate.bestWaves') > 0
       OR json_extract(data, '$.eternalGate.wave') > 1
       OR data LIKE '%"lastMap":"eternal"%'`).all();
  let reset = 0, moved = 0;
  for (const row of rows) {
    const data = adminParseData(row);
    if (!data || !Object.keys(data).length) continue;
    let changed = false;
    if (data.eternalGate !== undefined) { delete data.eternalGate; changed = true; }
    const faction = data.faction || row.faction;
    for (const hangar of Array.isArray(data.hangars) ? data.hangars : []) {
      if (String(hangar?.lastMap || "").toLowerCase() !== "eternal") continue;
      hangar.lastMap = `${getFaction(faction).sector}-1`;
      hangar.lastPos = getFactionBaseSpawn(faction);
      changed = true;
      moved++;
    }
    if (!changed) continue;
    try { adminWriteData(row, data); reset++; } catch {}
  }
  if (reset) console.log(`[eternal] mode infini retiré : ${reset} compte(s) remis à zéro, ${moved} sorti(s) de la gate.`);
}

function rowToPublic(row) {
  let data = {};
  try { data = JSON.parse(row.data) || {}; } catch {}
  if (data && typeof data === "object") {
    data.id = row.id;
    data.pseudo = row.pseudo;
    data.email = row.email;
    data.faction = row.faction;
    fillUnlimitedStocks(data);
    // Le hash reste en base (colonne password_hash) : il ne sort jamais.
    delete data.password;
    attachShipModules(data, String(row.id));
  }
  return data;
}

function bearerToken(req) {
  const h = req.headers?.authorization || "";
  const m = /^Bearer\s+(.+)$/i.exec(String(h).trim());
  return m ? m[1].slice(0, 128) : "";
}

// Kill NPC de zone : idempotent (tx_key). Le serveur lit lui-meme
// l'equipement, les boosters et l'arbre pilote du compte ; aucun montant
// annonce par le navigateur n'est accepte. Les gains s'appliquent au compte
// en memoire, l'ecriture (compte + tx_key, meme transaction) est groupee
// par flushNpcRewards.
// Multiplicateurs d'un gain de kill (NPC ou PvP) : équipement + formation
// et config EN JEU (live), boosters, arbre pilote, passif du vaisseau.
function killRewardContext(entry, uid, mapId, live, shipPassivesEnabled = true) {
  const data = entry.data;
  const hangars = Array.isArray(data.hangars) ? data.hangars : [];
  const savedHangar = hangars.find((h) => h?.active) || hangars[0] || null;
  // Config active en jeu (1/2) : chaque config a ses propres modules.
  const liveConfig = Number(live?.config) === 2 ? 2 : Number(live?.config) === 1 ? 1 : null;
  const hangar = savedHangar && liveConfig ? { ...savedHangar, activeConfig: liveConfig } : savedHangar;
  // Formation active en jeu (déjà validée : possédée par le compte).
  const ownedFormations = Array.isArray(data?.drones?.formations) ? data.drones.formations : [];
  const liveFormation = typeof live?.formation === "string" && live.formation
    && (live.formation === "standard" || ownedFormations.includes(live.formation)) ? live.formation : null;
  const activeFormation = liveFormation || String(data?.drones?.activeFormation || "");
  let equipment = { bonusExpPct: 0, bonusHonorPct: 0 };
  // Modules montés : relus régulièrement (reroll / échange de module sans
  // changement de révision du compte => bonus figé sinon).
  const nowMounted = Date.now();
  if (!entry.mounted || nowMounted - Number(entry.mountedAt || 0) > 5000) {
    entry.mounted = mountedShipModules(uid, data);
    entry.mountedAt = nowMounted;
  }
  const withModules = {
    ...data,
    drones: liveFormation ? { ...(data.drones || {}), activeFormation: liveFormation } : data.drones,
    inventory: { ...(data.inventory || {}), shipModules: entry.mounted },
  };
  try { if (hangar) equipment = computeHangarStats(hangar, withModules, { mapId }) || equipment; } catch {}
  let boosters = { exp: 1, honor: 1, petXp: 1 };
  try { boosters = activeBoosterMults(data.boosters, Date.now()); } catch {}
  let pilot = {};
  try { pilot = pilotSkillMults(data.pilotSkills) || {}; } catch {}
  const factor = (v) => Math.max(0, 1 + (Number(v) || 0) / 100);
  const rawShipId = String(hangar?.shipId || data.ship || "");
  const shipXp = shipPassivesEnabled && String(getShipDesignBaseId(rawShipId) || rawShipId).toLowerCase() === "goliath_x" ? 1.02 : 1;
  return { data, hangar, activeFormation, equipment, boosters, pilot, factor, shipXp };
}

// Kill PvP : XP + honneur crédités par le SERVEUR (avant : versés par le jeu
// du tueur, perdables sur conflit de sauvegarde). Idempotent (txKey), mêmes
// multiplicateurs que les kills NPC, même écriture groupée (flushNpcRewards).
export function awardPvpKill(accountId, baseExpIn, baseHonorIn, txKey, mapId = "", live = null) {
  initAccountDb();
  const uid = String(accountId || "");
  const key = String(txKey || "").slice(0, 240);
  if (!uid || !key) return null;
  const baseExp = Math.max(0, Math.floor(Number(baseExpIn) || 0));
  const baseHonor = Math.max(0, Math.floor(Number(baseHonorIn) || 0));
  try {
    const entry = npcRewardAccount(uid);
    if (!entry) return null;
    if (entry.txKeys.has(key) || rawDb.prepare("SELECT 1 FROM npc_reward_tx WHERE tx_key = ?").get(key)) return { duplicate: true };
    const { data, activeFormation, equipment, boosters, pilot, factor, shipXp } = killRewardContext(entry, uid, mapId, live, true);
    const exp = Math.max(0, Math.ceil(baseExp * factor(equipment.bonusExpPct) * Math.max(0, Number(boosters.exp) || 1) * factor(pilot.expPct) * shipXp - Number.EPSILON));
    const honor = activeFormation.toLowerCase() === "x"
      ? 0
      : Math.max(0, Math.ceil(baseHonor * factor(equipment.bonusHonorPct) * Math.max(0, Number(boosters.honor) || 1) * factor(pilot.honorPct) - Number.EPSILON));
    data.stats ||= { honor: 0, exp: 0, rankPoints: 0, lifetimeKills: 0 };
    data.stats.exp = Math.max(0, Math.floor(Number(data.stats.exp) || 0)) + exp;
    data.stats.honor = Math.max(0, Math.floor(Number(data.stats.honor) || 0)) + honor;
    data.stats.rankPoints = calculateRankPoints(data.stats);
    for (const drone of data.drones?.items || []) {
      drone.exp = Math.max(0, Number(drone.exp) || 0) + exp * DRONE_XP_SHARE;
      drone.level = getDroneLevel(drone.exp);
    }
    let petExp = 0;
    if (data.pet?.owned === true && data.pet.active === true) {
      petExp = exp * PET_XP_SHARE * Math.max(0, Number(boosters.petXp) || 1);
      data.pet.exp = Math.max(0, Number(data.pet.exp) || 0) + petExp;
      data.pet.level = getPetLevel(data.pet.exp);
    }
    const now = Date.now();
    const revision = entry.revision + 1;
    entry.revision = revision;
    data.revision = revision;
    data.updatedAt = now;
    entry.txKeys.set(key, now);
    entry.dirtySince ||= now;
    return {
      credits: 0, exp, honor, baseExp, baseHonor, petExp, revision, direct: [],
      totalCredits: Math.max(0, Math.floor(Number(data.credits) || 0)),
      totalExp: Math.max(0, Math.floor(Number(data.stats?.exp) || 0)),
      totalHonor: Math.floor(Number(data.stats?.honor) || 0),
      ownsKill: false, txKey: key,
    };
  } catch {
    return null;
  }
}

// live : état en jeu du joueur ({ formation, config }) — la sauvegarde du
// compte peut avoir plus d'une minute de retard sur un changement de
// formation ou de config (modules honneur) ; sans ça le bonus honneur suivait
// l'ancienne formation/config pendant ~75 s.
export function awardNpcKill(accountId, npcType, mapId, rewardPercent, ownsKill, txKey, shipPassivesEnabled = true, live = null) {
  initAccountDb();
  const uid = String(accountId || "");
  const type = String(npcType || "");
  const key = String(txKey || "").slice(0, 240);
  const reward = resolveNpcReward(type);
  if (!uid || !key || !reward) return null;
  const pct = Math.max(0, Math.min(100, Number(rewardPercent) || 0));
  if (pct <= 0) return null;
  try {
    const entry = npcRewardAccount(uid);
    if (!entry) return null;
    if (entry.txKeys.has(key) || rawDb.prepare("SELECT 1 FROM npc_reward_tx WHERE tx_key = ?").get(key)) return { duplicate: true };
    const { data, activeFormation, equipment, boosters, pilot, factor, shipXp } = killRewardContext(entry, uid, mapId, live, shipPassivesEnabled);
    const baseCredits = Math.max(0, Math.floor(Number(reward.credits) * pct / 100
      * npcMapCreditMultiplier(mapId)));
    const baseExp = Math.max(0, Math.floor(Number(reward.exp) * pct / 100));
    const baseHonor = Math.max(0, Math.floor(Number(reward.honor) * pct / 100));
    const credits = Math.max(0, Math.floor(baseCredits * factor(pilot.creditPct)));
    const exp = Math.max(0, Math.ceil(baseExp * factor(equipment.bonusExpPct) * Math.max(0, Number(boosters.exp) || 1) * factor(pilot.expPct) * shipXp - Number.EPSILON));
    const zeroHonorFormation = activeFormation.toLowerCase() === "x";
    const honor = zeroHonorFormation
      ? 0
      : Math.max(0, Math.ceil(baseHonor * factor(equipment.bonusHonorPct) * Math.max(0, Number(boosters.honor) || 1) * factor(pilot.honorPct) - Number.EPSILON));
    data.credits = Math.max(0, Math.floor(Number(data.credits) || 0)) + credits;
    data.stats ||= { honor: 0, exp: 0, rankPoints: 0, lifetimeKills: 0 };
    data.stats.exp = Math.max(0, Math.floor(Number(data.stats.exp) || 0)) + exp;
    data.stats.honor = Math.max(0, Math.floor(Number(data.stats.honor) || 0)) + honor;
    if (ownsKill === true) {
      data.stats.lifetimeKills = Math.max(0, Math.floor(Number(data.stats.lifetimeKills) || 0)) + 1;
      data.stats.npcKills ||= {};
      data.stats.npcKills[type] = Math.max(0, Math.floor(Number(data.stats.npcKills[type]) || 0)) + 1;
    }
    // Drops directs assemblage (rinusk, traceur...) : autoritaire serveur en
    // multi, sinon le client les perdait (écrasé par la version serveur) et le
    // toast n'affichait jamais "Vous avez reçu X Rinusk". Seul le propriétaire
    // du loot (killer) les reçoit, comme en solo.
    let direct = [];
    // Caches de raid (QZ) : ressources directes pour chaque participant.
    if (ownsKill === true || /_Raid_Cache$/.test(type)) {
      try {
        const rolled = rollNpcAssemblyDirect(type);
        if (Array.isArray(rolled) && rolled.length) {
          data.inventory ||= {};
          data.inventory.resources ||= {};
          for (const entry of rolled) {
            const resource = String(entry?.resource || "");
            const qty = Math.max(0, Math.floor(Number(entry?.qty) || 0));
            if (!resource || qty <= 0) continue;
            data.inventory.resources[resource] =
              Math.max(0, Math.floor(Number(data.inventory.resources[resource]) || 0)) + qty;
            direct.push({ resource, qty });
          }
        }
      } catch {}
    }
    // Récompense de fin de QZ (NPC/QZ_REWARD.js), créditée directement (pas
    // de boîte au sol) : Seprom en soute MÊME si elle est pleine, ressources d'atelier, huile, munitions / roquettes, LF-4.
    let qzBox = null;
    if (type === "npc_Qz_Raid_Cache") {
      try {
        const box = rollQzRaidBox();
        data.inventory ||= {};
        data.inventory.resources ||= {};
        const res = data.inventory.resources;
        const addRes = (id, qty) => {
          const n = Math.max(0, Math.floor(Number(qty) || 0));
          if (!n) return;
          res[id] = Math.max(0, Math.floor(Number(res[id]) || 0)) + n;
          direct.push({ resource: id, qty: n });
        };
        const cargo = {};
        for (const [id, qty] of Object.entries(box.cargo)) {
          const added = Math.max(0, Math.floor(Number(qty) || 0));
          addRes(id, added);
          cargo[id] = { added, blocked: 0 };
        }
        for (const [id, qty] of Object.entries(box.resources)) addRes(id, qty);
        addRes("indoctrinated_oil", box.oil);
        const ammo = box.ammo;
        if (ammo.kind === "rockets") {
          data.rockets ||= {};
          data.rockets[ammo.id] = Math.max(0, Math.floor(Number(data.rockets[ammo.id]) || 0)) + ammo.qty;
        } else {
          data.ammo ||= {};
          data.ammo[ammo.id] = Math.max(0, Math.floor(Number(data.ammo[ammo.id]) || 0)) + ammo.qty;
        }
        if (box.laser) {
          addInventoryCount(data, box.laser, 1);
          data.inventory.modules ||= [];
          if (!data.inventory.modules.includes(box.laser)) data.inventory.modules.push(box.laser);
        }
        qzBox = { cargo, oil: box.oil, ammo: { kind: ammo.kind, id: ammo.id, label: ammo.label, qty: ammo.qty }, laser: box.laser };
      } catch { qzBox = null; }
    }
    data.stats.rankPoints = calculateRankPoints(data.stats);
    for (const drone of data.drones?.items || []) {
      drone.exp = Math.max(0, Number(drone.exp) || 0) + exp * DRONE_XP_SHARE;
      drone.level = getDroneLevel(drone.exp);
    }
    let petExp = 0;
    if (data.pet?.owned === true && data.pet.active === true) {
      // « PET EP » propre au type (pirates LoW, Group Gate FAQ), sinon part de l'XP.
      petExp = reward.petExp != null
        ? Math.max(0, Number(reward.petExp) || 0) * pct / 100 * Math.max(0, Number(boosters.petXp) || 1)
        : exp * PET_XP_SHARE * Math.max(0, Number(boosters.petXp) || 1);
      data.pet.exp = Math.max(0, Number(data.pet.exp) || 0) + petExp;
      data.pet.level = getPetLevel(data.pet.exp);
    }
    const now = Date.now();
    const revision = entry.revision + 1;
    entry.revision = revision;
    data.revision = revision;
    data.updatedAt = now;
    entry.txKeys.set(key, now);
    entry.dirtySince ||= now;
    return {
      credits, exp, honor, baseExp, baseHonor, petExp, revision, direct, qzBox,
      totalCredits: Math.max(0, Math.floor(Number(data.credits) || 0)),
      totalExp: Math.max(0, Math.floor(Number(data.stats?.exp) || 0)),
      totalHonor: Math.floor(Number(data.stats?.honor) || 0),
      ownsKill: ownsKill === true, type, txKey: key,
    };
  } catch {
    return null;
  }
}

// Réparation payante en base de firme (MULTI_SERVER valide position, firme
// et PV) : débit passé par le même cache que les récompenses NPC, sinon leur
// prochaine écriture groupée écraserait la dépense.
export function spendBaseRepairCredits(accountId, amount) {
  initAccountDb();
  const uid = String(accountId || "");
  const cost = Math.max(0, Math.ceil(Number(amount) || 0));
  if (!uid) return { ok: false, reason: "Compte introuvable." };
  try {
    const entry = npcRewardAccount(uid);
    if (!entry) return { ok: false, reason: "Compte introuvable." };
    const data = entry.data;
    const before = Math.max(0, Math.floor(Number(data.credits) || 0));
    if (before < cost) return { ok: false, reason: "Crédits insuffisants.", credits: before };
    data.credits = before - cost;
    const now = Date.now();
    const revision = entry.revision + 1;
    entry.revision = revision;
    data.revision = revision;
    data.updatedAt = now;
    entry.dirtySince ||= now;
    return { ok: true, credits: data.credits, revision };
  } catch {
    return { ok: false, reason: "Erreur serveur." };
  }
}

function sessionKey(token) {
  return sha256hex(`session::${String(token || "")}`);
}

function findSession(token) {
  const raw = String(token || "").slice(0, 128);
  if (!raw) return null;
  // Compatibilite avec les sessions historiques en clair. Toute nouvelle
  // session est stockee sous forme d'empreinte non reutilisable.
  return db.prepare("SELECT token, user_id, expires_at FROM sessions WHERE token = ? OR token = ? LIMIT 1")
    .get(sessionKey(raw), raw) || null;
}

function authUser(req) {
  const token = bearerToken(req);
  if (!token) return null;
  const s = findSession(token);
  if (!s || Number(s.expires_at) < Date.now()) {
    if (s) { try { db.prepare("DELETE FROM sessions WHERE token = ?").run(s.token); } catch {} }
    return null;
  }
  const u = db.prepare("SELECT * FROM users WHERE id = ?").get(s.user_id);
  return u || null;
}

function addInventoryCount(data, itemId, quantity) {
  data.inventory ||= {};
  data.inventory.counts ||= {};
  data.inventory.counts[itemId] = Math.max(0, Math.floor(Number(data.inventory.counts[itemId]) || 0)) + quantity;
}

function applyCatalogPurchase(data, item, requestedQuantity, options = {}) {
  const isUnique = !!(item.ship?.id || item.design?.id || item.petDesign?.id || item.pet?.id || item.drone || item.formation);
  let quantity = isUnique ? 1 : Math.min(item.give?.ammo ? 1_000_000 : 5000,
    Math.max(1, Math.floor(Number(requestedQuantity) || 1)));
  let totalPrice = Math.max(0, Math.floor(Number(item.price) || 0)) * quantity;
  data.inventory ||= {};
  data.inventory.modules ||= [];
  data.inventory.ships ||= [];
  data.inventory.counts ||= {};

  if (item.petHull) {
    if (data.pet?.owned !== true) return { error: "P.E.T non possede." };
    const owned = Math.max(0, Math.min(PET_HULL_MAX_BUYS, Math.floor(Number(data.pet.hullUpgrades) || 0)));
    if (owned >= PET_HULL_MAX_BUYS) return { error: "Coque+ au maximum." };
    quantity = Math.min(quantity, PET_HULL_MAX_BUYS - owned);
    totalPrice = 0;
    for (let index = 0; index < quantity; index++) totalPrice += getPetHullPrice(owned + index);
    if (Math.max(0, Math.floor(Number(data.credits) || 0)) < totalPrice) return { error: "Credits insuffisants." };
    data.credits -= totalPrice;
    data.pet.hullUpgrades = owned + quantity;
    addInventoryCount(data, item.id, quantity);
    return { quantity, totalPrice };
  }
  if (item.petFuel) {
    if (data.pet?.owned !== true) return { error: "P.E.T non possede." };
    const space = Math.max(0, PET_FUEL_MAX - Math.max(0, Math.floor(Number(data.pet.fuel) || 0)));
    if (!space) return { error: "Reservoir plein." };
    quantity = Math.min(quantity, space);
    totalPrice = Math.max(0, Math.floor(Number(item.price) || 0)) * quantity;
  }
  if (item.ship?.id && data.inventory.ships.includes(String(item.ship.id))) return { error: "Deja possede." };
  if (item.design?.id) {
    data.inventory.shipDesigns ||= [];
    const designId = String(item.design.id);
    if (data.inventory.shipDesigns.includes(designId) || data.inventory.ships.includes(designId)) return { error: "Design deja possede." };
  }
  if (item.petDesign?.id) {
    data.inventory.petDesigns ||= [];
    if (data.inventory.petDesigns.includes(String(item.petDesign.id))) return { error: "Design P.E.T deja possede." };
  }
  if (item.pet?.id && (data.pet?.owned === true || Number(data.inventory.counts[item.id] || 0) > 0)) return { error: "P.E.T deja possede." };
  if (item.petGear || item.petProtocol) {
    if (data.pet?.owned !== true) return { error: "P.E.T non possede." };
    const required = Math.max(0, Math.floor(Number(item.petLevel) || 0));
    if (getPetLevel(data.pet.exp) < required) return { error: `P.E.T niveau ${required} requis.` };
  }
  if (item.drone?.type) {
    const type = String(item.drone.type);
    const definition = DRONE_TYPES[type];
    if (!definition) return { error: "Drone introuvable." };
    data.drones ||= { items: [], formations: ["standard"], activeFormation: "standard" };
    data.drones.items ||= [];
    const owned = data.drones.items.filter(drone => drone?.type === type).length;
    if (owned >= definition.maxOwned) return { error: `Limite de ${definition.maxOwned} ${definition.name} atteinte.` };
    totalPrice = type === "iris" ? getIrisPrice(owned) : SPECIAL_DRONE_PRICE;
  }
  if (item.formation?.id) {
    const formation = DRONE_FORMATIONS.find(entry => entry.id === item.formation.id);
    if (!formation || !(Number(formation.price) > 0)) return { error: "Formation non disponible en boutique." };
    data.drones ||= { items: [], formations: ["standard"], activeFormation: "standard" };
    data.drones.formations ||= ["standard"];
    if (data.drones.formations.includes(formation.id)) return { error: "Formation deja possedee." };
    totalPrice = Number(formation.price);
  }
  // Don gratuit (récompense quotidienne) : jamais transmis par /api/shop/buy.
  if (options.free === true) totalPrice = 0;
  if (!Number.isSafeInteger(totalPrice) || Math.max(0, Math.floor(Number(data.credits) || 0)) < totalPrice) {
    return { error: "Credits insuffisants." };
  }
  data.credits = Math.max(0, Math.floor(Number(data.credits) || 0)) - totalPrice;

  for (const [ammoId, amount] of Object.entries(item.give?.ammo || {})) {
    if (ammoId === "x1") continue;
    data.ammo ||= {};
    data.ammo[ammoId] = Math.max(0, Math.floor(Number(data.ammo[ammoId]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  }
  for (const [rocketId, amount] of Object.entries(item.give?.rockets || {})) {
    data.rockets ||= {};
    data.rockets[rocketId] = Math.max(0, Math.floor(Number(data.rockets[rocketId]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  }
  for (const [mineId, amount] of Object.entries(item.give?.mines || {})) {
    data.mines ||= {};
    data.mines[mineId] = Math.max(0, Math.floor(Number(data.mines[mineId]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  }
  for (const [extraKey, amount] of Object.entries(item.give?.extras || {})) {
    if (!Object.hasOwn(EXTRA_TYPES, extraKey)) continue;
    data.extras ||= {};
    data.extras[extraKey] = Math.max(0, Math.floor(Number(data.extras[extraKey]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  }
  // Clés booty (BK-100 à BK-104) : stock serveur, 1 box ouverte = 1 clé.
  for (const [keyId, amount] of Object.entries(item.give?.bootyKeys || {})) {
    if (!Object.hasOwn(BOOTY_KEY_TYPES, keyId)) continue;
    data.bootyKeys ||= {};
    data.bootyKeys[keyId] = Math.max(0, Math.floor(Number(data.bootyKeys[keyId]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  }
  for (const [resourceId, amount] of Object.entries(item.give?.resources || {})) {
    data.inventory.resources ||= {};
    data.inventory.resources[resourceId] = Math.max(0, Math.floor(Number(data.inventory.resources[resourceId]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  }
  // Logfiles : disques de log de l'arbre de compétences pilote.
  if (item.give?.logDisks) {
    data.pilotSkills ||= {};
    data.pilotSkills.disks = Math.max(0, Math.floor(Number(data.pilotSkills.disks) || 0))
      + Math.max(0, Math.floor(Number(item.give.logDisks) || 0)) * quantity;
  }
  if (item.give?.ammo || item.give?.rockets || item.give?.mines || item.give?.extras || item.module || item.petGear || item.petProtocol || item.ticket?.kind || item.petFuel || item.droneCosmetic) {
    addInventoryCount(data, item.id, quantity);
  }
  if (item.petFuel) data.pet.fuel = Math.min(PET_FUEL_MAX, Math.max(0, Math.floor(Number(data.pet.fuel) || 0)) + quantity);
  if (item.module && !data.inventory.modules.includes(item.id)) data.inventory.modules.push(item.id);
  if (item.booster?.id) {
    const booster = getBooster(item.booster.id);
    if (!booster) return { error: "Booster introuvable." };
    data.boosters ||= { active: {} };
    data.boosters.active ||= {};
    const now = Date.now();
    const current = Number(data.boosters.active[booster.id] || 0);
    data.boosters.active[booster.id] = (current > now ? current : now) + Math.max(1, Number(booster.durationSec) || 0) * 1000 * quantity;
  }
  if (item.ship?.id) {
    const shipId = String(item.ship.id);
    data.inventory.ships.push(shipId);
    data.hangars ||= [];
    if (!data.hangars.some(hangar => hangar?.shipId === shipId)) {
      const faction = getFaction(data.faction);
      data.hangars.push({ id: `h_${shipId}_${Date.now()}_${randomBytes(6).toString("hex")}`, shipId, active: false,
        modules: { speed: null, shield: null, laser: null, extras: [] }, lastPos: getFactionBaseSpawn(data.faction), lastMap: `${faction.sector}-1` });
    }
  }
  if (item.design?.id) data.inventory.shipDesigns.push(String(item.design.id));
  if (item.petDesign?.id) data.inventory.petDesigns.push(String(item.petDesign.id));
  if (item.pet?.id) {
    addInventoryCount(data, item.id, 1);
    data.pet = createPet(String(item.pet.id), { pseudo: options.petPseudo, faction: data.faction });
  }
  if (item.drone?.type) {
    const drone = createDrone(String(item.drone.type), `drone_${uuid()}`);
    data.drones.items.push(drone);
  }
  if (item.formation?.id) data.drones.formations.push(String(item.formation.id));
  return { quantity, totalPrice };
}

function ammoSellInfo(id) {
  const key = String(id || "");
  if (!key || key === "x1") return null;
  for (const [prefix, field, give] of [["ammo_", "ammo", "ammo"], ["rocket_", "rockets", "rockets"]]) {
    const item = findCatalogItem(prefix + key);
    const size = Math.max(1, Math.floor(Number(item?.give?.[give]?.[key]) || 0));
    const price = Math.max(0, Math.floor(Number(item?.price) || 0));
    if (item && size > 0 && price > 0) return { field, unit: Math.floor(price * 0.5 / size) };
  }
  return null;
}

function moduleRerollCredits(module) {
  const explicit = Number(module?.rerollCredits);
  if (Number.isFinite(explicit) && explicit >= 0) return Math.floor(explicit);
  let total = 0;
  for (let index = 0; index < Math.max(0, Math.floor(Number(module?.rerolls) || 0)); index++) {
    total += Math.max(0, Number(MODULE_ROLL_COST) || 0) * Math.pow(5, index + 1);
  }
  return Math.floor(total);
}

function serverModuleGroupKey(module) {
  return JSON.stringify({ t: module?.type || "", tier: module?.tier || "", ship: module?.shipId || "",
    b: module?.bonuses || [], r: Math.max(0, Math.floor(Number(module?.rerolls) || 0)), c: moduleRerollCredits(module) });
}

function serverModuleSellPrice(module) {
  return Math.max(0, Number(MODULE_SELL_PRICES[getModuleRarity(module?.bonuses?.length)]) || 0)
    + Math.floor(moduleRerollCredits(module) * 0.5);
}

function serverModuleDailyKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

// Les modules eux-mêmes sont en table (voir addShipModule) : ne pas
// toucher inventory.shipModules, qui chargerait toute la liste.
function ensureServerModuleInventory(data) {
  data.inventory ||= {};
  data.inventory.counts ||= {};
  data.inventory.resources ||= {};
  data.inventory.moduleRollHistory ||= [];
  data.stats ||= {};
}

// Opérations sur un seul module, directement en table : un tirage ou une
// vente ne charge plus les milliers d'autres modules du compte.
const newShipModuleChanges = () => ({ set: new Set(), del: new Set() });
function getShipModule(uid, id) {
  const row = rawDb.prepare("SELECT data FROM ship_modules WHERE user_id = ? AND module_id = ?").get(String(uid), String(id).slice(0, 200));
  if (!row) return null;
  try { return JSON.parse(row.data); } catch { return null; }
}
function addShipModule(uid, module, changes) {
  for (const key of syncShipModules(uid, [module], null).set) { changes.set.add(key); changes.del.delete(key); }
}
function removeShipModule(uid, id, changes) {
  const key = String(id).slice(0, 200);
  if (Number(rawDb.prepare("DELETE FROM ship_modules WHERE user_id = ? AND module_id = ?").run(String(uid), key)?.changes) > 0) {
    changes.del.add(key);
    changes.set.delete(key);
  }
}

const SELL_MAX_ITEMS = 200;
const SELL_MAX_QUANTITY = 1_000_000;

// Modules identiques d'un compte (clé serverModuleGroupKey). SQLite
// présélectionne (type, tier, vaisseau) parmi les milliers de modules ; la
// clé complète est vérifiée ensuite.
function modulesOfGroup(uid, groupKey) {
  let wanted = null;
  try { wanted = JSON.parse(groupKey); } catch {}
  if (!wanted || typeof wanted !== "object") return [];
  const primitive = (value) => (typeof value === "string" || typeof value === "number" ? value : "");
  const owned = [];
  for (const row of rawDb.prepare(`SELECT data FROM ship_modules WHERE user_id = ?
      AND COALESCE(json_extract(data, '$.type'), '') = ? AND COALESCE(json_extract(data, '$.tier'), '') = ?
      AND COALESCE(json_extract(data, '$.shipId'), '') = ? ORDER BY pos`)
    .all(String(uid), primitive(wanted.t), primitive(wanted.tier), primitive(wanted.ship))) {
    try { const module = JSON.parse(row.data); if (serverModuleGroupKey(module) === groupKey) owned.push(module); } catch {}
  }
  return owned;
}

// Stock réel d'un consommable tenu hors de inventory.counts (null sinon).
function realStockOf(data, item) {
  for (const field of ["extras", "mines"]) {
    const key = Object.keys(item.give?.[field] || {})[0];
    if (key) return { store: data[field] ||= {}, key };
  }
  return null;
}

// Vend un objet du compte : retire le stock et renvoie le gain (crédité par
// l'appelant). Lève une erreur { client: true } si la vente est refusée.
function sellAccountItem(data, uid, { kind, id, quantity, force, trader }, sellChanges) {
  if (isItemLocked(data, itemLockKey(kind, id))) throw Object.assign(new Error(ITEM_LOCKED_ERROR), { client: true });
  let soldQuantity = quantity, gainEach = 0, gain = 0, stripped = 0;
  if (kind === "ammo") {
    const info = ammoSellInfo(id);
    const store = info?.field === "rockets" ? data.rockets : data.ammo;
    const stock = Math.max(0, Math.floor(Number(store?.[id]) || 0));
    if (!info || stock < quantity) throw Object.assign(new Error("Pas assez de munitions."), { client: true });
    gainEach = info.unit; gain = gainEach * quantity; store[id] = stock - quantity;
    if (info.field === "ammo" && data.ammoActive !== "x1" && !(Number(data.ammo?.[data.ammoActive]) > 0)) {
      data.ammoActive = "x1"; data.ammo.active = "x1";
    }
  } else if (kind === "module") {
    const owned = modulesOfGroup(uid, id);
    if (owned.length < quantity) throw Object.assign(new Error("Pas assez d'exemplaires."), { client: true });
    gainEach = serverModuleSellPrice(owned[0]);
    if (!(gainEach > 0)) throw Object.assign(new Error("Ce module ne se vend pas ici."), { client: true });
    const mounted = new Set();
    for (const hangar of data.hangars || []) for (const config of ["1", "2"]) {
      for (const moduleId of hangar?.fits?.[config]?.shipMods || []) if (moduleId) mounted.add(String(moduleId));
    }
    const free = owned.filter(module => !mounted.has(String(module?.id)));
    const selected = free.slice(0, quantity);
    if (selected.length < quantity) {
      if (!force) throw Object.assign(new Error("Module equipe : retire-le avant de le vendre."), { client: true });
      selected.push(...owned.filter(module => mounted.has(String(module?.id))).slice(0, quantity - selected.length));
    }
    const soldIds = new Set(selected.map(module => String(module?.id)));
    visitEquipmentFits(data, (fit, groups) => {
      if (!fit || !groups.includes("shipMods") || !Array.isArray(fit.shipMods)) return;
      fit.shipMods = fit.shipMods.map(value => {
        if (!soldIds.has(String(value || ""))) return value;
        stripped++; return null;
      });
    });
    for (const soldId of soldIds) removeShipModule(uid, soldId, sellChanges);
    gain = gainEach * quantity;
  } else if (kind === "ore") {
    const unit = Math.max(0, Math.floor(Number(ORE_SELL_PRICES[id]) || 0));
    const owned = Math.max(0, Math.floor(Number(data.inventory.resources[id]) || 0));
    if (!(unit > 0)) throw Object.assign(new Error("Ce minerai ne se vend pas ici."), { client: true });
    if (owned <= 0) throw Object.assign(new Error("Stock vide."), { client: true });
    soldQuantity = owned;
    const traderLevel = trader ? equippedTraderLevel(data) : 0;
    const bonusPct = traderLevel > 0 ? getPetTradeBonusPct(traderLevel) : 0;
    gainEach = unit;
    gain = Math.floor(owned * unit * (1 + bonusPct / 100));
    data.inventory.resources[id] = 0;
  } else {
    const item = findCatalogItem(id);
    if (!item) throw Object.assign(new Error("Item introuvable."), { client: true });
    // Munitions : seulement par kind "ammo". Essence et clés : pas de revente
    // (inventory.counts n'en est pas le stock restant).
    if (item.ship || item.design || item.petDesign || item.pet || item.ticket || item.petFuel || !(Number(item.price) > 0)
      || ["logDisks", "ammo", "rockets", "bootyKeys"].some(field => item.give?.[field])) {
      throw Object.assign(new Error("Cet article ne peut pas etre vendu."), { client: true });
    }
    // IEM / ISH / SMB / CL04K et mines : le stock réel est à part (counts =
    // total acheté), c'est lui qui est vendu.
    const real = realStockOf(data, item);
    const owned = Math.max(0, Math.floor(Number(real ? real.store[real.key] : data.inventory.counts[id]) || 0));
    if (owned < quantity) throw Object.assign(new Error("Pas assez d'exemplaires."), { client: true });
    const reserved = reservedCatalogCopies(data, id);
    if (owned - quantity < reserved) {
      if (!force) throw Object.assign(new Error("Objet equipe : retire-le avant de le vendre."), { client: true });
      stripped = stripCatalogItem(data, id);
    }
    if (owned - quantity < reservedCatalogCopies(data, id)) throw Object.assign(new Error("Objet encore equipe."), { client: true });
    if (real) real.store[real.key] = owned - quantity;
    data.inventory.counts[id] = Math.max(0, Math.floor(Number(data.inventory.counts[id]) || 0) - quantity);
    if (data.inventory.counts[id] <= 0) {
      delete data.inventory.counts[id];
      if (Array.isArray(data.inventory.modules)) data.inventory.modules = data.inventory.modules.filter(value => value !== id);
    }
    gainEach = Math.floor(Number(item.price) * 0.5); gain = gainEach * quantity;
  }
  if (UNLIMITED) gain = Math.min(gain, UNLIMITED_STOCK); // vente d'un stock illimité
  if (!Number.isSafeInteger(gain) || gain < 0) throw new Error("Gain invalide");
  return { quantity: soldQuantity, gain, gainEach, stripped };
}

// Journal des tirages : tenu par le serveur (tirages /api/modules, dimanche),
// le client ne l'envoie plus. Borne comme cote client (plafond historique 500).
function capServerHistory(data) {
  try {
    if (Array.isArray(data?.inventory?.moduleRollHistory) && data.inventory.moduleRollHistory.length > 500) {
      data.inventory.moduleRollHistory = data.inventory.moduleRollHistory.slice(-500);
    }
  } catch {}
}

function payServerModuleRoll(data, cost, payWith = "auto") {
  const tickets = Math.max(0, Math.floor(Number(data.inventory.counts.ticket_module_reroll) || 0));
  if (payWith !== "credits" && tickets > 0) {
    data.inventory.counts.ticket_module_reroll = tickets - 1;
    if (data.inventory.counts.ticket_module_reroll <= 0) delete data.inventory.counts.ticket_module_reroll;
    return { type: "ticket", amount: 1 };
  }
  const price = Math.max(0, Math.floor(Number(cost) || 0));
  const credits = Math.max(0, Math.floor(Number(data.credits) || 0));
  if (credits < price) throw Object.assign(new Error("Credits insuffisants."), { client: true });
  data.credits = credits - price;
  return { type: "credits", amount: price };
}

function applyServerModuleOperation(data, body, uid, changes) {
  ensureServerModuleInventory(data);
  const action = String(body?.action || "");
  if (action === "roll") {
    const day = serverModuleDailyKey();
    const stored = data.stats.moduleDailyRolls;
    const count = stored?.day === day ? Math.max(0, Math.floor(Number(stored.count) || 0)) : 0;
    let payment;
    if (count >= MODULE_DAILY_ROLL_LIMIT) {
      // Quota du jour épuisé : seul un ticket de tirage permet un tirage
      // supplémentaire (hors quota, le compteur n'avance pas).
      const tickets = Math.max(0, Math.floor(Number(data.inventory.counts.ticket_module_roll) || 0));
      if (!(tickets > 0)) throw Object.assign(new Error(`Limite quotidienne atteinte (${MODULE_DAILY_ROLL_LIMIT} tirages/jour).`), { client: true, quota: { used: count, limit: MODULE_DAILY_ROLL_LIMIT, left: 0, day } });
      data.inventory.counts.ticket_module_roll = tickets - 1;
      if (data.inventory.counts.ticket_module_roll <= 0) delete data.inventory.counts.ticket_module_roll;
      payment = { type: "ticket", amount: 1 };
    } else {
      payment = payServerModuleRoll(data, MODULE_ROLL_COST, "credits");
      data.stats.moduleDailyRolls = { day, count: count + 1 };
    }
    const module = generateShipModule(data);
    module.rerolls = 0; module.rerollCredits = 0;
    addShipModule(uid, module, changes);
    data.inventory.moduleRollHistory.push({ ...module, rollPayment: payment });
    capServerHistory(data);
    return { module, payment };
  }
  if (action === "reroll") {
    const oldId = String(body?.moduleId || "");
    const old = oldId ? getShipModule(uid, oldId) : null;
    if (!old) throw Object.assign(new Error("Module plus en inventaire : relance impossible."), { client: true });
    const rerolls = Math.max(0, Math.floor(Number(old.rerolls) || 0));
    const cost = MODULE_ROLL_COST * Math.pow(5, rerolls + 1);
    // Choix explicite du client ("credits" / "ticket"), "auto" = ticket
    // d'abord comme avant. Un ticket exigé mais absent = refus net.
    const want = String(body?.payWith || "auto").toLowerCase();
    let payment;
    if (want === "credits") {
      payment = payServerModuleRoll(data, cost, "credits");
    } else if (want === "ticket") {
      const tickets = Math.max(0, Math.floor(Number(data.inventory.counts.ticket_module_reroll) || 0));
      if (!(tickets > 0)) throw Object.assign(new Error("Aucun ticket de relance."), { client: true });
      data.inventory.counts.ticket_module_reroll = tickets - 1;
      if (data.inventory.counts.ticket_module_reroll <= 0) delete data.inventory.counts.ticket_module_reroll;
      payment = { type: "ticket", amount: 1 };
    } else {
      payment = payServerModuleRoll(data, cost, "auto");
    }
    const module = generateShipModule(data, {
      shipId: old.shipId, familyId: old.familyId, type: old.type, tier: old.tier,
      statCount: Math.max(1, Array.isArray(old.bonuses) ? old.bonuses.length : 1),
      // Jamais la même stat principale que le module relancé.
      excludeMainStat: Array.isArray(old.bonuses) ? old.bonuses[0]?.stat || null : null,
    });
    module.rerolls = rerolls + 1;
    module.rerollCredits = moduleRerollCredits(old) + (payment.type === "credits" ? cost : 0);
    removeShipModule(uid, oldId, changes);
    addShipModule(uid, module, changes);
    const oldKey = serverModuleGroupKey(old);
    carryItemLock(data, itemLockKey("module", oldKey), itemLockKey("module", serverModuleGroupKey(module)), modulesOfGroup(uid, oldKey).length > 0);
    data.inventory.moduleRollHistory.push({ ...module, rollPayment: payment });
    capServerHistory(data);
    return { module, payment };
  }
  if (action === "pass") {
    if (!isHalloweenEventActive()) throw Object.assign(new Error("Event termine."), { client: true });
    const offer = getPassShopOffer(body?.offerId);
    if (!offer) throw Object.assign(new Error("Offre inconnue."), { client: true });
    const keys = Math.max(0, Math.floor(Number(data.inventory.resources.battlepass_key) || 0));
    data.inventory.ships ||= [];
    if (offer.kind === "ship" && data.inventory.ships.includes(offer.shipId)) throw Object.assign(new Error("Vaisseau deja possede."), { client: true });
    if (keys < offer.cost) throw Object.assign(new Error(`Cles insuffisantes : ${keys} / ${offer.cost}.`), { client: true });
    data.inventory.resources.battlepass_key = keys - offer.cost;
    let module = null;
    if (offer.kind === "module") {
      const forced = PASS_MODULE_FORCED[offer.rarity];
      module = generateShipModule(data, forced);
      module.rerolls = 0; module.rerollCredits = 0;
      addShipModule(uid, module, changes);
      data.inventory.moduleRollHistory.push({ ...module, rollPayment: { type: "keys", amount: offer.cost } });
      capServerHistory(data);
    } else if (offer.kind === "resources") {
      for (const [id, amount] of Object.entries(offer.resources)) data.inventory.resources[id] = Math.max(0, Math.floor(Number(data.inventory.resources[id]) || 0)) + amount;
    } else if (offer.kind === "item") {
      data.inventory.counts[offer.itemId] = Math.max(0, Math.floor(Number(data.inventory.counts[offer.itemId]) || 0)) + 1;
    } else if (offer.kind === "ship") {
      data.inventory.ships.push(offer.shipId);
      addServerHangar(data, offer.shipId);
    } else if (offer.kind === "give") {
      // Lot : munitions, roquettes, ressources, techs et énergie GG.
      const give = offer.give || {};
      const add = (bag, id, amount) => { bag[id] = Math.max(0, Math.floor(Number(bag[id]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)); };
      data.ammo ||= {}; data.rockets ||= {}; data.techs ||= {};
      for (const [id, amount] of Object.entries(give.ammo || {})) if (id !== "x1") add(data.ammo, id, amount);
      for (const [id, amount] of Object.entries(give.rockets || {})) add(data.rockets, id, amount);
      for (const [id, amount] of Object.entries(give.resources || {})) add(data.inventory.resources, id, amount);
      for (const [id, amount] of Object.entries(give.techs || {})) if (Object.hasOwn(TECH_TYPES, id)) add(data.techs, id, amount);
      const energy = Math.max(0, Math.floor(Number(give.galaxyEnergy) || 0));
      if (energy > 0) {
        data.galaxyGates = normalizeGalaxyGateState(data.galaxyGates);
        data.galaxyGates.energy = Math.max(0, Math.floor(Number(data.galaxyGates.energy) || 0)) + energy;
      }
    }
    return { module, payment: { type: "keys", amount: offer.cost } };
  }
  throw Object.assign(new Error("Operation module inconnue."), { client: true });
}

function serverCargoCapacity(data) {
  let pct = 0;
  try { pct = Number(pilotSkillMults(data?.pilotSkills)?.cargoPct) || 0; } catch {}
  // CPU Soute : x2.
  let mult = 1;
  try { mult = shipExtraCargoMult(data); } catch {}
  return Math.max(1, Math.floor(CARGO_CAPACITY * (1 + Math.max(0, pct) / 100) * mult));
}

function syncServerSkylab(data, now = Date.now()) {
  data.skylab = normalizeSkylabState(data.skylab, now);
  const last = Number(data.skylab.lastTickAt) || now;
  const elapsed = Math.max(0, Math.min(12 * 3600, (now - last) / 1000));
  return tickSkylabState(data.skylab, now, elapsed);
}

function serverSkylabAmounts(raw) {
  const amounts = {};
  for (const id of SKYLAB_RESOURCE_IDS) {
    const value = Math.max(0, Math.floor(Number(raw?.[id]) || 0));
    if (value > 0) amounts[id] = value;
  }
  return amounts;
}

function moveServerSkylab(data, amounts, toSky) {
  data.inventory ||= {}; data.inventory.resources ||= {};
  const sky = data.skylab;
  const moved = {};
  let totalMoved = 0;
  for (const [id, requested] of Object.entries(amounts)) {
    if (id === "xenomit") continue;
    if (toSky) {
      const inShip = Math.max(0, Math.floor(Number(data.inventory.resources[id]) || 0));
      const room = Math.max(0, skylabStorageCap(sky, id) - Math.floor(Number(sky.stock[id]) || 0));
      const quantity = Math.min(requested, inShip, room);
      if (!(quantity > 0)) continue;
      data.inventory.resources[id] = inShip - quantity;
      if (data.inventory.resources[id] <= 0) delete data.inventory.resources[id];
      sky.stock[id] = Math.max(0, Number(sky.stock[id]) || 0) + quantity;
      moved[id] = quantity; totalMoved += quantity;
    } else {
      const inSky = Math.max(0, Math.floor(Number(sky.stock[id]) || 0));
      if (!(inSky > 0)) continue;
      const { added } = cargoAdd(data.inventory.resources, id, Math.min(requested, inSky), serverCargoCapacity(data));
      if (!(added > 0)) continue;
      sky.stock[id] = Math.max(0, Number(sky.stock[id]) || 0) - added;
      data.inventory.resources[id] = Math.max(0, Math.floor(Number(data.inventory.resources[id]) || 0)) + added;
      moved[id] = added; totalMoved += added;
    }
  }
  return { moved, totalMoved };
}

function applyServerSkylabOperation(data, body, now = Date.now()) {
  const tick = syncServerSkylab(data, now);
  const sky = data.skylab;
  const action = String(body?.action || "sync");
  if (action === "sync") return { completed: tick.completed };
  if (action === "upgrade") {
    const moduleId = String(body?.moduleId || "");
    const check = canStartSkylabUpgrade(sky, moduleId, Number(data.credits || 0), now);
    if (!check.ok) throw Object.assign(new Error(check.error), { client: true });
    data.credits = Math.max(0, Math.floor(Number(data.credits) || 0) - check.cost.credits);
    for (const [id, amount] of Object.entries(check.cost.resEach)) sky.stock[id] = Math.max(0, Math.floor(Number(sky.stock[id]) || 0) - amount);
    sky.modules[moduleId].upgrading = { to: check.to, finishesAt: now + check.cost.timeSecGame * 1000 };
    sky.lastTickAt = now;
    return { moduleId, to: check.to, cost: check.cost, completed: tick.completed };
  }
  if (action === "toggle") {
    const moduleId = String(body?.moduleId || "");
    if (!getSkylabModuleDef(moduleId)) throw Object.assign(new Error("Module inconnu."), { client: true });
    if (["basic", "solar", "storage", "transport"].includes(moduleId)) throw Object.assign(new Error("Ce module reste toujours actif."), { client: true });
    sky.modules[moduleId].enabled = body?.enabled !== false;
    return { moduleId, enabled: sky.modules[moduleId].enabled, completed: tick.completed };
  }
  if (action === "robot") {
    const moduleId = String(body?.moduleId || "");
    if (!isCollectorModule(moduleId)) throw Object.assign(new Error("Robots reserves aux collecteurs."), { client: true });
    const module = sky.modules[moduleId];
    if (Math.floor(Number(module?.level) || 0) < 1) throw Object.assign(new Error("Construis d'abord ce collecteur."), { client: true });
    if (skylabRobotCount(module, now).total >= SKYLAB_MAX_ROBOTS) throw Object.assign(new Error(`Maximum ${SKYLAB_MAX_ROBOTS} robots par collecteur.`), { client: true });
    const credits = Math.max(0, Math.floor(Number(data.credits) || 0));
    if (credits < SKYLAB_ROBOT_CREDIT_COST) throw Object.assign(new Error("Credits insuffisants."), { client: true });
    data.credits = credits - SKYLAB_ROBOT_CREDIT_COST;
    module.robots.push({ elite: false, expiresAt: now + SKYLAB_ROBOT_LIFETIME_MS });
    return { moduleId, price: SKYLAB_ROBOT_CREDIT_COST, completed: tick.completed };
  }
  if (action === "transport" || action === "instant") {
    if (Math.floor(Number(sky.modules?.transport?.level) || 0) < 1) throw Object.assign(new Error("Module de transport indisponible."), { client: true });
    const amounts = serverSkylabAmounts(body?.amounts);
    delete amounts.xenomit;
    if (!Object.keys(amounts).length) throw Object.assign(new Error("Choisis une quantite a transporter."), { client: true });
    const toSky = body?.toSky === true;
    if (action === "transport" && Number(sky.transportReadyAt) > now) {
      const wait = Math.ceil((Number(sky.transportReadyAt) - now) / 1000);
      throw Object.assign(new Error(`Transporteur en vol (${wait}s).`), { client: true });
    }
    if (action === "instant" && Math.max(0, Math.floor(Number(data.credits) || 0)) < SKYLAB_INSTANT_TRANSPORT_COST) {
      throw Object.assign(new Error("Credits insuffisants pour l'envoi immediat."), { client: true });
    }
    const moved = moveServerSkylab(data, amounts, toSky);
    if (!(moved.totalMoved > 0)) throw Object.assign(new Error("Rien a transporter (stocks vides ou pleins)."), { client: true });
    if (action === "instant") data.credits = Math.max(0, Math.floor(Number(data.credits) || 0) - SKYLAB_INSTANT_TRANSPORT_COST);
    else sky.transportReadyAt = now + SKYLAB_TRANSPORT_COOLDOWN_SEC * 1000;
    sky.lastTickAt = now;
    return { ...moved, cost: action === "instant" ? SKYLAB_INSTANT_TRANSPORT_COST : 0, completed: tick.completed };
  }
  throw Object.assign(new Error("Operation Skylab inconnue."), { client: true });
}

function applyServerGalaxyGateOperation(data, body) {
  data.galaxyGates = normalizeGalaxyGateState(data.galaxyGates);
  data.inventory ||= {}; data.inventory.resources ||= {};
  data.ammo ||= {}; data.rockets ||= {};
  const action = String(body?.action || "");
  if (action === "spin") {
    const gateId = String(body?.gateId || "").toLowerCase();
    const count = Math.max(1, Math.min(100, Math.floor(Number(body?.count) || 1)));
    const result = spinGalaxyGate(data.galaxyGates, gateId, count, data.credits, Math.random);
    if (!result.ok) throw Object.assign(new Error(result.error || "Spin impossible."), { client: true });
    data.galaxyGates = result.state;
    data.credits = result.credits;
    for (const [id, amount] of Object.entries(result.rewards?.ammo || {})) {
      data.ammo[id] = Math.max(0, Math.floor(Number(data.ammo[id]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0));
    }
    for (const [id, amount] of Object.entries(result.rewards?.rockets || {})) {
      data.rockets[id] = Math.max(0, Math.floor(Number(data.rockets[id]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0));
    }
    return { performed: result.performed, rewards: result.rewards, state: result.state };
  }
  if (action === "multiplier") {
    const result = setGalaxyGateMultiplierArmed(data.galaxyGates, body?.gateId, body?.armed === true);
    if (!result.ok) throw Object.assign(new Error("Aucun multiplicateur disponible."), { client: true });
    data.galaxyGates = result.state;
    return { state: result.state };
  }
  if (action === "deploy") {
    const result = deployBuiltGalaxyGate(data.galaxyGates, body?.gateId);
    if (!result.ok) throw Object.assign(new Error("Cette Gate ne peut pas etre envoyee sur la map."), { client: true });
    data.galaxyGates = result.state;
    return { state: result.state };
  }
  if (action === "palladium") {
    const owned = Math.max(0, Math.floor(Number(data.inventory.resources.palladium) || 0));
    const exchange = palladiumExchangeForEnergy(owned, Infinity);
    if (!(exchange.energies > 0)) throw Object.assign(new Error("Palladium insuffisant."), { client: true });
    data.inventory.resources.palladium = exchange.remaining;
    data.galaxyGates.energy += exchange.energies;
    return { energies: exchange.energies, cost: exchange.cost };
  }
  throw Object.assign(new Error("Operation Galaxy Gate inconnue."), { client: true });
}

function visitEquipmentFits(data, callback) {
  for (const hangar of data.hangars || []) {
    for (const config of ["1", "2"]) callback(hangar?.fits?.[config], ["lasers", "gens", "extras", "particle", "shipMods"]);
  }
  for (const drone of data.drones?.items || []) {
    for (const perHangar of Object.values(drone?.fitsByHangar || {})) for (const config of ["1", "2"]) callback(perHangar?.[config], ["equipment"]);
    for (const config of ["1", "2"]) callback(drone?.fits?.[config], ["equipment"]);
    callback(drone?.fit, ["equipment"]);
  }
  if (data.pet?.owned === true) {
    for (const perHangar of Object.values(data.pet.fitsByHangar || {})) for (const config of ["1", "2"]) callback(perHangar?.[config], ["lasers", "generators", "gears", "protocols"]);
    for (const config of ["1", "2"]) callback(data.pet.fits?.[config], ["lasers", "generators", "gears", "protocols"]);
    callback(data.pet.fit, ["lasers", "generators", "gears", "protocols"]);
  }
}

function reservedCatalogCopies(data, itemId) {
  let reserved = 0;
  const count = values => Array.isArray(values) ? values.filter(value => String(value || "") === itemId).length : 0;
  for (const hangar of data.hangars || []) for (const config of ["1", "2"]) {
    let used = 0;
    const shipFit = hangar?.fits?.[config] || {};
    for (const group of ["lasers", "gens", "extras", "particle"]) used += count(shipFit[group]);
    for (const drone of data.drones?.items || []) {
      const fit = drone?.fitsByHangar?.[String(hangar.id)]?.[config] || drone?.fits?.[config] || drone?.fit;
      used += count(fit?.equipment);
      // Designs d'effet (case Effet) et cosmétiques (case Cosmétique) équipés.
      const ability = String(fit?.ability || "");
      if (ability && (ability === itemId || `drone_design_${ability}` === itemId)) used++;
      // Cosmétique par hangar + config (repli : ancien champ global).
      const cosmetic = fit && Object.prototype.hasOwnProperty.call(fit, "cosmetic") ? fit.cosmetic : drone?.cosmetic;
      if (String(cosmetic || "") === itemId) used++;
    }
    if (data.pet?.owned === true) {
      const fit = data.pet?.fitsByHangar?.[String(hangar.id)]?.[config] || data.pet?.fits?.[config] || data.pet?.fit;
      for (const group of ["lasers", "generators", "gears", "protocols"]) used += count(fit?.[group]);
    }
    reserved = Math.max(reserved, used);
  }
  return reserved;
}

function stripCatalogItem(data, itemId) {
  let stripped = 0;
  visitEquipmentFits(data, (fit, groups) => {
    if (!fit) return;
    for (const group of groups) if (Array.isArray(fit[group])) {
      fit[group] = fit[group].map(value => {
        if (String(value || "") !== itemId) return value;
        stripped++; return null;
      });
    }
  });
  return stripped;
}

function equippedTraderLevel(data) {
  const hangar = (data.hangars || []).find(entry => entry?.active) || data.hangars?.[0];
  const config = String(Number(hangar?.activeConfig) === 2 ? 2 : 1);
  const perHangar = data.pet?.fitsByHangar?.[String(hangar?.id || "")]?.[config];
  const fit = perHangar || data.pet?.fits?.[config] || data.pet?.fit;
  let level = 0;
  for (const itemId of fit?.gears || []) {
    const gear = findCatalogItem(String(itemId || ""))?.petGear;
    if (gear?.key === "tra") level = Math.max(level, Math.floor(Number(gear.level) || 0));
  }
  return level;
}

function addServerHangar(data, shipId) {
  data.hangars ||= [];
  if (data.hangars.some(hangar => hangar?.shipId === shipId)) return;
  const faction = getFaction(data.faction);
  data.hangars.push({ id: `h_${shipId}_${Date.now()}_${randomBytes(6).toString("hex")}`, shipId, active: false,
    modules: { speed: null, shield: null, laser: null, extras: [] }, lastPos: getFactionBaseSpawn(data.faction), lastMap: `${faction.sector}-1` });
}

// Équipement de départ d'un compte neuf : Phoenix avec un LF-2 et un G3N-3310
// montés sur les configurations 1 et 2. Un seul exemplaire de chaque suffit,
// un objet pouvant servir dans les deux configurations.
const STARTER_SHIP = "phoenix_bleu";
const STARTER_LASER = "laser_lf2";
const STARTER_GENERATOR = "spd_g3n3310";
// Munitions de départ (x1 = -1 : infinie). ECO-10 = lance-roquettes.
const STARTER_AMMO = Object.freeze({ x1: -1, x2: 25000, x3: 20000, x4: 15000, x6: 10000 });
const STARTER_ROCKETS = Object.freeze({ r310: 1000, eco10: 250 });
function giveStarterEquipment(data) {
  data.inventory = { modules: [STARTER_LASER, STARTER_GENERATOR], ships: [STARTER_SHIP],
    counts: { [STARTER_LASER]: 1, [STARTER_GENERATOR]: 1 } };
  data.ammo = { ...STARTER_AMMO };
  data.rockets = { ...STARTER_ROCKETS };
  data.ship = STARTER_SHIP;
  addServerHangar(data, STARTER_SHIP);
  const hangar = data.hangars.find(entry => entry?.shipId === STARTER_SHIP);
  const fit = () => ({ lasers: [STARTER_LASER], gens: [STARTER_GENERATOR], extras: [], shipMods: [] });
  hangar.active = true;
  hangar.activeConfig = 1;
  hangar.fits = { "1": fit(), "2": fit() };
  hangar.fit = hangar.fits["1"];
}

function applyServerCraft(data, recipe, requestedQuantity) {
  const quantity = Math.min(100, Math.max(1, Math.floor(Number(requestedQuantity) || 1)));
  if (!CRAFTING_ENABLED) return { error: "Assemblage desactive." };
  if (recipe.event && !seasonalCraftOpen(recipe.event)) return { error: "Event termine." };
  if (Object.keys(recipe.output?.ships || {}).length && quantity !== 1) return { error: "Un vaisseau se fabrique un par un." };
  if (Object.keys(recipe.output?.pet || {}).length && quantity !== 1) return { error: "Un P.E.T se fabrique un par un." };
  data.inventory ||= {}; data.inventory.resources ||= {}; data.inventory.counts ||= {}; data.inventory.modules ||= []; data.inventory.ships ||= [];
  data.drones ||= { items: [], formations: ["standard"], activeFormation: "standard" };
  data.drones.items ||= []; data.drones.formations ||= ["standard"];
  for (const shipId of Object.keys(recipe.output?.ships || {})) if (data.inventory.ships.includes(shipId)) return { error: "Ce vaisseau est deja possede." };
  for (const [type, amount] of Object.entries(recipe.output?.drones || {})) {
    const definition = DRONE_TYPES[type];
    const owned = data.drones.items.filter(drone => drone?.type === type).length;
    if (!definition || owned + Math.max(0, Number(amount) || 0) * quantity > definition.maxOwned) return { error: "Limite de drones depassee." };
  }
  for (const formationId of Object.keys(recipe.output?.formations || {})) if (data.drones.formations.includes(formationId)) return { error: "Formation deja possedee." };
  if (Object.keys(recipe.output?.pet || {}).length && data.pet?.owned === true) return { error: "P.E.T deja possede." };
  const creditCost = Math.max(0, Math.floor(Number(recipe.costs?.credits) || 0)) * quantity;
  if (Math.max(0, Math.floor(Number(data.credits) || 0)) < creditCost) return { error: "Credits insuffisants." };
  for (const [resourceId, unitCost] of Object.entries(recipe.costs?.resources || {})) {
    const required = Math.max(0, Math.floor(Number(unitCost) || 0)) * quantity;
    if (Math.max(0, Math.floor(Number(data.inventory.resources[resourceId]) || 0)) < required) return { error: `Ressource insuffisante : ${resourceId}.` };
  }
  for (const [itemId, unitCost] of Object.entries(recipe.costs?.items || {})) {
    const required = Math.max(0, Math.floor(Number(unitCost) || 0)) * quantity;
    const owned = Math.max(0, Math.floor(Number(data.inventory.counts[itemId]) || 0));
    if (owned < required) return { error: `Objet insuffisant : ${itemId}.` };
    if (owned - required < reservedCatalogCopies(data, itemId)) return { error: "Objet equipe : retire-le avant de l'assembler." };
  }
  const diskCost = Math.max(0, Math.floor(Number(recipe.costs?.logDisks) || 0)) * quantity;
  if (Math.max(0, Math.floor(Number(data.pilotSkills?.disks) || 0)) < diskCost) return { error: "Disques de log insuffisants." };
  for (const [ammoId, unitCost] of Object.entries(recipe.costs?.ammo || {})) {
    const required = Math.max(0, Math.floor(Number(unitCost) || 0)) * quantity;
    if (Math.max(0, Math.floor(Number(data.ammo?.[ammoId]) || 0)) < required) return { error: `Munitions insuffisantes : ${ammoId}.` };
  }
  data.credits = Math.max(0, Math.floor(Number(data.credits) || 0)) - creditCost;
  for (const [resourceId, unitCost] of Object.entries(recipe.costs?.resources || {})) data.inventory.resources[resourceId] -= Math.max(0, Math.floor(Number(unitCost) || 0)) * quantity;
  for (const [itemId, unitCost] of Object.entries(recipe.costs?.items || {})) {
    data.inventory.counts[itemId] -= Math.max(0, Math.floor(Number(unitCost) || 0)) * quantity;
    if (data.inventory.counts[itemId] <= 0) { delete data.inventory.counts[itemId]; data.inventory.modules = data.inventory.modules.filter(value => value !== itemId); }
  }
  if (diskCost > 0) { data.pilotSkills ||= {}; data.pilotSkills.disks = Math.max(0, Math.floor(Number(data.pilotSkills.disks) || 0)) - diskCost; }
  data.ammo ||= {};
  for (const [ammoId, unitCost] of Object.entries(recipe.costs?.ammo || {})) data.ammo[ammoId] -= Math.max(0, Math.floor(Number(unitCost) || 0)) * quantity;
  for (const [resourceId, amount] of Object.entries(recipe.output?.resources || {})) data.inventory.resources[resourceId] = Math.max(0, Math.floor(Number(data.inventory.resources[resourceId]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  for (const [itemId, amount] of Object.entries(recipe.output?.items || {})) addInventoryCount(data, itemId, Math.max(0, Math.floor(Number(amount) || 0)) * quantity);
  data.rockets ||= {};
  for (const [rocketId, amount] of Object.entries(recipe.output?.rockets || {})) data.rockets[rocketId] = Math.max(0, Math.floor(Number(data.rockets[rocketId]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  for (const shipId of Object.keys(recipe.output?.ships || {})) { data.inventory.ships.push(shipId); addServerHangar(data, shipId); }
  for (const [type, amount] of Object.entries(recipe.output?.drones || {})) for (let index = 0; index < Math.max(0, Math.floor(Number(amount) || 0)) * quantity; index++) data.drones.items.push(createDrone(type, `drone_${uuid()}`));
  for (const formationId of Object.keys(recipe.output?.formations || {})) data.drones.formations.push(formationId);
  for (const petCatalogId of Object.keys(recipe.output?.pet || {})) {
    const item = findCatalogItem(petCatalogId);
    if (!item?.pet?.id) continue;
    addInventoryCount(data, item.id, 1); data.pet = createPet(String(item.pet.id), { faction: data.faction });
  }
  for (const [techKey, amount] of Object.entries(recipe.output?.techs || {})) {
    if (!Object.hasOwn(TECH_TYPES, techKey)) continue;
    data.techs ||= {};
    data.techs[techKey] = Math.max(0, Math.floor(Number(data.techs[techKey]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  }
  for (const [ammoId, amount] of Object.entries(recipe.output?.ammo || {})) if (ammoId !== "x1") data.ammo[ammoId] = Math.max(0, Math.floor(Number(data.ammo[ammoId]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0)) * quantity;
  return { quantity, recipeId: recipe.id };
}

function newSession(userId) {
  const token = `tok_${randomBytes(32).toString("hex")}`;
  const now = Date.now();
  db.prepare("INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(sessionKey(token), userId, now, now + TOKEN_TTL_MS);
  return token;
}

// PvP : stats persistantes du tueur (classement). Retourne la ligne ou null.
// shipId : vaisseau de la victime (designs regroupés sur leur base).
export function recordPvpKill(accountId, exp, honneur, shipId) {
  try {
    initAccountDb();
    const uid = String(accountId || "");
    if (!uid) return null;
    const exists = db.prepare("SELECT 1 FROM users WHERE id = ?").get(uid);
    if (!exists) return null;
    const e = Math.max(0, Math.floor(Number(exp) || 0));
    const h = Math.max(0, Math.floor(Number(honneur) || 0));
    db.prepare("INSERT INTO pvp_stats (user_id, kills, xp, honneur, updated_at) VALUES (?, 1, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET kills = kills + 1, xp = xp + excluded.xp, honneur = honneur + excluded.honneur, updated_at = excluded.updated_at")
      .run(uid, e, h, Date.now());
    try {
      const raw = String(shipId || "").toLowerCase().slice(0, 64);
      const ship = String(getShipDesignBaseId(raw) || getShipFamilyId(raw) || raw || "inconnu").toLowerCase().slice(0, 64) || "inconnu";
      db.prepare("INSERT INTO pvp_ship_kills (user_id, ship, kills, xp, honneur, updated_at) VALUES (?, ?, 1, ?, ?, ?) ON CONFLICT(user_id, ship) DO UPDATE SET kills = kills + 1, xp = xp + excluded.xp, honneur = honneur + excluded.honneur, updated_at = excluded.updated_at")
        .run(uid, ship, e, h, Date.now());
    } catch {}
    return db.prepare("SELECT kills, xp, honneur FROM pvp_stats WHERE user_id = ?").get(uid);
  } catch { return null; }
}

// PET ennemi détruit : seul le compteur (pas de récompense XP/honneur).
export function recordPvpPetKill(accountId) {
  try {
    initAccountDb();
    const uid = String(accountId || "");
    if (!uid) return null;
    const exists = db.prepare("SELECT 1 FROM users WHERE id = ?").get(uid);
    if (!exists) return null;
    db.prepare("INSERT INTO pvp_pet_kills (user_id, kills, updated_at) VALUES (?, 1, ?) ON CONFLICT(user_id) DO UPDATE SET kills = kills + 1, updated_at = excluded.updated_at")
      .run(uid, Date.now());
    return db.prepare("SELECT kills FROM pvp_pet_kills WHERE user_id = ?").get(uid);
  } catch { return null; }
}
// Admin (panneau /api/admin/give, meme effet que SCRIPTS/GIVE_CREDITS.js) :
// ajoute/retire des crédits à un compte par pseudo. Révision bumpée :
// le client adopte la version serveur à sa prochaine synchro.
// Plafond par opération : 1 million de Mds (1e15, montants exacts garantis).
const ADMIN_GIVE_CREDITS_MAX = 1e15;
export function adminGiveCredits(pseudo, amount) {
  try {
    initAccountDb();
    const key = norm(pseudo);
    if (!key) return { ok: false, error: "Pseudo manquant." };
    const row = findUserRowByPseudo(pseudo);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const delta = Math.floor(Number(String(amount ?? "").replace(/[\s_]/g, "")) || 0);
    if (!Number.isFinite(delta) || delta === 0) return { ok: false, error: "Montant invalide (entier non nul)." };
    if (Math.abs(delta) > ADMIN_GIVE_CREDITS_MAX) return { ok: false, error: "Montant trop grand (max 1 million de Mds)." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    const before = Math.max(0, Math.floor(Number(data.credits) || 0));
    const after = Math.max(0, before + delta);
    const now = Date.now();
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.credits = after;
    data._adminWriteToken = randomBytes(12).toString("hex");
    data.revision = newRev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, now, row.id);
    return { ok: true, id: String(row.id), pseudo: String(row.pseudo || "Pilote").slice(0, 20), before, after, given: delta, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Admin : liste tous les comptes pour le panneau (connectés + hors ligne).
// Retourne [{ accountId, id (pid stable u_xxx), pseudo, credits, exp, honor,
// gg (complétions Galaxy Gates non nulles), faction, createdAt, updatedAt }].
// Tri par pseudo, max 5000.
export function adminListAccounts() {
  try {
    initAccountDb();
    // Seuls ces champs sont extraits (par SQLite) : parser 5000 comptes
    // complets en JS gelait la boucle de jeu à chaque ouverture de la liste.
    const rows = db.prepare(`SELECT id, pseudo, faction,
        json_extract(data, '$.credits', '$.stats.exp', '$.stats.honor', '$.galaxyGates.completed') AS fields,
        created_at, updated_at FROM users ORDER BY pseudo COLLATE NOCASE LIMIT 5000`).all();
    return rows.map((r) => {
      let credits = 0, exp = 0, honor = 0;
      let gg = {};
      try {
        const [rawCredits, rawExp, rawHonor, completed] = JSON.parse(r.fields || "[]");
        credits = Math.max(0, Math.floor(Number(rawCredits) || 0));
        exp = Math.max(0, Math.floor(Number(rawExp) || 0));
        honor = Math.max(0, Math.floor(Number(rawHonor) || 0));
        if (completed && typeof completed === "object") {
          for (const [gate, count] of Object.entries(completed)) {
            const n = Math.max(0, Math.floor(Number(count) || 0));
            if (n > 0 && /^[a-z]{3,8}$/.test(String(gate))) gg[String(gate)] = n;
          }
        }
      } catch {}
      const accountId = String(r.id);
      return {
        accountId,
        id: `u_${accountId}`.slice(0, 128),
        pseudo: String(r.pseudo || "Pilote").slice(0, 20),
        faction: String(r.faction || ""),
        credits, exp, honor, gg,
        createdAt: Number(r.created_at) || 0,
        updatedAt: Number(r.updated_at) || 0,
      };
    });
  } catch { return []; }
}

// Remise en etat de secours sans perte d'inventaire ni de progression.
export function adminDebugAccount(target) {
  try {
    initAccountDb();
    const raw = String(target || "").trim();
    if (!raw) return { ok: false, error: "Compte manquant." };
    const accountId = raw.startsWith("u_") ? raw.slice(2) : raw;
    const row = (db.prepare("SELECT * FROM users WHERE id = ?").get(accountId) || findUserRowByPseudo(raw));
    if (!row) return { ok: false, error: "Compte introuvable." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    const faction = FACTIONS.has(norm(data.faction || row.faction)) ? norm(data.faction || row.faction) : "mmo";
    const home = { mmo: { map: "1-1", x: 1500, y: 1500 }, eic: { map: "2-1", x: 9500, y: 1500 }, vru: { map: "3-1", x: 9500, y: 5500 } }[faction];
    const starterId = "phoenix_bleu";
    data.inventory ||= {};
    data.inventory.ships = Array.isArray(data.inventory.ships) ? data.inventory.ships : [];
    if (!data.inventory.ships.some(id => /^phoenix_?bleu$/i.test(String(id)))) data.inventory.ships.push(starterId);
    data.hangars = Array.isArray(data.hangars) ? data.hangars.filter(h => h && typeof h === "object") : [];
    let starter = data.hangars.find(h => /^phoenix_?bleu$/i.test(String(h.shipId || "")));
    if (!starter) { starter = { id: `h_${starterId}_debug`, shipId: starterId }; data.hangars.push(starter); }
    const emptyShipFit = () => ({ lasers: [], gens: [], extras: [], shipMods: [] });
    for (const hangar of data.hangars) {
      hangar.active = hangar === starter;
      hangar.activeConfig = 1;
      hangar.fits = { "1": emptyShipFit(), "2": emptyShipFit() };
      hangar.fit = hangar.fits["1"];
      hangar.modules = { speed: null, shield: null, laser: null, extras: [] };
    }
    Object.assign(starter, { shipId: starterId, lastMap: home.map, lastPos: { x: home.x, y: home.y }, lastHpPct: 1, lastShPct: 1 });
    data.ship = starterId;
    const emptyDroneFit = () => ({ equipment: [], ability: null });
    data.drones ||= {};
    data.drones.items = Array.isArray(data.drones.items) ? data.drones.items : [];
    for (const drone of data.drones.items) {
      drone.fitsByHangar = {};
      for (const hangar of data.hangars) drone.fitsByHangar[String(hangar.id)] = { "1": emptyDroneFit(), "2": emptyDroneFit() };
      drone.fits = drone.fitsByHangar[String(starter.id)];
      drone.fit = drone.fits["1"];
    }
    const emptyPetFit = () => ({ lasers: [], generators: [], gears: [], protocols: [], ability: null });
    if (data.pet && typeof data.pet === "object") {
      data.pet.active = false;
      data.pet.fitsByHangar = {};
      for (const hangar of data.hangars) data.pet.fitsByHangar[String(hangar.id)] = { "1": emptyPetFit(), "2": emptyPetFit() };
      data.pet.fits = data.pet.fitsByHangar[String(starter.id)];
      data.pet.fit = data.pet.fits["1"];
    }
    if (data.eternalGate && typeof data.eternalGate === "object") data.eternalGate.inRun = false;
    const now = Date.now();
    const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data._adminWriteToken = randomBytes(12).toString("hex");
    data.revision = revision;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?").run(accountDataJson(data, row.id), revision, now, row.id);
    return { ok: true, id: String(row.id), pid: `u_${String(row.id)}`, pseudo: String(row.pseudo || "Pilote").slice(0, 20), ship: starterId, map: home.map, revision };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Admin (panneau /api/admin/reset-gg + /api/admin/give-gg) : retire/ajoute
// la complétion d'une Galaxy Gate d'un compte par pseudo ("all" = toutes).
// L'anneau doré apparaît/disparaît : le client adopte la version serveur à
// sa prochaine synchro (révision bumpée). Reset retire aussi les pièces
// Kronos issues de cette gate. Give incrémente (+1 par clic) ET ajoute
// +1 pièce Kronos (plafonnée au quota de la gate, comme une vraie complétion).
const ADMIN_GG_IDS = Object.freeze(["alpha", "beta", "gamma", "eternal", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "hades"]);
// Quotas fidèles (miroir de KRONOS_PARTS_BY_GATE dans SRC/CORE/GALAXY_GATES.js) :
// chaque complétion d'une gate source donne +1 pièce Kronos jusqu'au quota.
const ADMIN_KRONOS_QUOTA = Object.freeze({ alpha: 4, beta: 3, gamma: 1, delta: 1, epsilon: 4, zeta: 1, kappa: 2, lambda: 5 });
export function adminGiveGalaxyGate(pseudo, gate) {
  try {
    initAccountDb();
    const key = norm(pseudo);
    if (!key) return { ok: false, error: "Pseudo manquant." };
    const row = findUserRowByPseudo(pseudo);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const id = String(gate || "").toLowerCase();
    const all = id === "all";
    if (!all && !ADMIN_GG_IDS.includes(id)) return { ok: false, error: "Gate inconnue." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    data.galaxyGates ||= {};
    data.galaxyGates.completed ||= {};
    data.galaxyGates.kronosParts ||= {};
    const targets = all ? [...ADMIN_GG_IDS] : [id];
    const kronosBuilt = Math.max(0, Math.floor(Number(data.galaxyGates.built?.kronos) || 0));
    const before = {};
    const after = {};
    const kronosBefore = {};
    const kronosAfter = {};
    for (const g of targets) {
      before[g] = Math.max(0, Math.floor(Number(data.galaxyGates.completed[g]) || 0));
      after[g] = before[g] + 1;
      data.galaxyGates.completed[g] = after[g];
      // ✅ pièce Kronos comme une vraie complétion (plafond par gate source,
      // jamais pour kronos/awakened, jamais si Kronos déjà construite).
      const quota = ADMIN_KRONOS_QUOTA[g] || 0;
      if (quota > 0 && kronosBuilt < 1) {
        kronosBefore[g] = Math.min(quota, Math.max(0, Math.floor(Number(data.galaxyGates.kronosParts[g]) || 0)));
        kronosAfter[g] = Math.min(quota, kronosBefore[g] + 1);
        data.galaxyGates.kronosParts[g] = kronosAfter[g];
      }
    }
    const now = Date.now();
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data._adminWriteToken = randomBytes(12).toString("hex");
    data.revision = newRev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, now, row.id);
    return { ok: true, id: String(row.id), pseudo: String(row.pseudo || "Pilote").slice(0, 20), gates: targets, before, after, kronosBefore, kronosAfter, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}
export function adminResetGalaxyGate(pseudo, gate) {
  try {
    initAccountDb();
    const key = norm(pseudo);
    if (!key) return { ok: false, error: "Pseudo manquant." };
    const row = findUserRowByPseudo(pseudo);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const id = String(gate || "").toLowerCase();
    const all = id === "all";
    if (!all && !ADMIN_GG_IDS.includes(id)) return { ok: false, error: "Gate inconnue." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    data.galaxyGates ||= {};
    data.galaxyGates.completed ||= {};
    data.galaxyGates.kronosParts ||= {};
    const targets = all ? [...ADMIN_GG_IDS] : [id];
    const before = {};
    for (const g of targets) {
      before[g] = Math.max(0, Math.floor(Number(data.galaxyGates.completed[g]) || 0));
      data.galaxyGates.completed[g] = 0;
      if (g !== "kronos") data.galaxyGates.kronosParts[g] = 0;
    }
    const now = Date.now();
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data._adminWriteToken = randomBytes(12).toString("hex");
    data.revision = newRev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, now, row.id);
    return { ok: true, id: String(row.id), pseudo: String(row.pseudo || "Pilote").slice(0, 20), gates: targets, before, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Admin : suppression DEFINITIVE d'un compte (id u_xxx / brut ou pseudo).
// Efface tout : ligne users (= classement, profil), sessions, pvp_stats,
// npc_reward_tx, amis (les deux sens), demandes d'ami (les deux sens).
// Comme s'il n'avait jamais existé. Retourne les ids amis impactés pour
// notification live côté MULTI_SERVER.
export function adminDeleteAccount(target) {
  try {
    initAccountDb();
    const t = String(target || "").trim();
    if (!t) return { ok: false, error: "Pseudo ou id manquant." };
    let row = null;
    const rawId = t.startsWith("u_") ? t.slice(2) : t;
    try { row = db.prepare("SELECT id, pseudo FROM users WHERE id = ?").get(rawId) || null; } catch {}
    if (!row) {
      try { row = findUserRowByPseudo(t) || null; } catch {}
    }
    if (!row) return { ok: false, error: "Compte introuvable." };
    const uid = String(row.id);
    const pseudo = String(row.pseudo || "Pilote").slice(0, 20);
    // Amis impactés (avant suppression) pour refresh live de leur liste.
    let affected = [];
    try {
      const rows = db.prepare("SELECT user_id, friend_id FROM friends WHERE user_id = ? OR friend_id = ?").all(uid, uid);
      const set = new Set();
      for (const r of rows) {
        const a = String(r.user_id), b = String(r.friend_id);
        if (a && a !== uid) set.add(a);
        if (b && b !== uid) set.add(b);
      }
      affected = [...set].slice(0, 5000);
    } catch {}
    try { db.exec("BEGIN IMMEDIATE"); } catch {}
    try {
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(uid);
    } catch {}
    try { db.prepare("DELETE FROM pvp_stats WHERE user_id = ?").run(uid); } catch {}
    try { db.prepare("DELETE FROM pvp_ship_kills WHERE user_id = ?").run(uid); } catch {}
    try { db.prepare("DELETE FROM pvp_pet_kills WHERE user_id = ?").run(uid); } catch {}
    try { db.prepare("DELETE FROM npc_reward_tx WHERE user_id = ?").run(uid); } catch {}
    try { db.prepare("DELETE FROM winter_ranking_rewards WHERE user_id = ?").run(uid); } catch {}
    try { db.prepare("DELETE FROM advent_claims WHERE user_id = ?").run(uid); } catch {}
    try { db.prepare("DELETE FROM friends WHERE user_id = ? OR friend_id = ?").run(uid, uid); } catch {}
    try { db.prepare("DELETE FROM friend_requests WHERE from_id = ? OR to_id = ?").run(uid, uid); } catch {}
    // Clan : départ propre (succession du chef ou dissolution si dernier).
    let clanAffected = [];
    try {
      const r = clanLeaveCore(uid);
      clanAffected = Array.isArray(r?.affected) ? r.affected : [];
    } catch {}
    try { db.prepare("DELETE FROM clan_applications WHERE user_id = ?").run(uid); } catch {}
    let deleted = 0;
    try { deleted = Number(db.prepare("DELETE FROM users WHERE id = ?").run(uid)?.changes) || 0; } catch {}
    try { db.exec("COMMIT"); } catch {}
    if (!deleted) { try { db.exec("ROLLBACK"); } catch {} return { ok: false, error: "Compte introuvable." }; }
    for (const cid of clanAffected) if (cid && !affected.includes(cid)) affected.push(cid);
    return { ok: true, id: uid, pid: `u_${uid}`.slice(0, 128), pseudo, affected };
  } catch { try { db.exec("ROLLBACK"); } catch {} return { ok: false, error: "Erreur serveur." }; }
}

// --- Amis façon DO (comptes uniquement) : demande -> acceptation ->
// amitié mutuelle. Les demandes en attente persistent (joueur hors ligne
// les retrouve à la connexion).
// listFriends : [{ id, pseudo }] triés par pseudo.
export function listFriends(userId) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    if (!uid) return [];
    return db.prepare(`SELECT u.id AS id, u.pseudo AS pseudo, u.faction AS faction, json_extract(u.data, '$.stats') AS stats, u.updated_at AS updatedAt,
        f.created_at AS since, c.tag AS clanTag, COALESCE(p.kills, 0) AS pvpKills
      FROM friends f JOIN users u ON u.id = f.friend_id
      LEFT JOIN clan_members m ON m.user_id = u.id LEFT JOIN clans c ON c.id = m.clan_id
      LEFT JOIN pvp_stats p ON p.user_id = u.id
      WHERE f.user_id = ? ORDER BY u.pseudo COLLATE NOCASE`).all(uid)
      .map((r) => ({
        id: String(r.id), pseudo: String(r.pseudo || "Pilote").slice(0, 20),
        faction: String(r.faction || "").slice(0, 16),
        clan: String(r.clanTag || "").slice(0, 32),
        since: Math.max(0, Number(r.since) || 0),
        lastSeen: Math.max(0, Number(r.updatedAt) || 0),
        pvpKills: Math.max(0, Math.floor(Number(r.pvpKills) || 0)),
        ...clanStatsOfData(r.stats),
      }));
  } catch { return []; }
}

function pseudoOf(userId) {
  try {
    initAccountDb();
    const row = db.prepare("SELECT pseudo FROM users WHERE id = ?").get(String(userId || ""));
    return row ? String(row.pseudo || "Pilote").slice(0, 20) : "Pilote";
  } catch { return "Pilote"; }
}

// Recherche d'un compte par pseudo (insensible à la casse).
export function findUserByPseudo(pseudo) {
  try {
    initAccountDb();
    const row = findUserRowByPseudo(pseudo);
    if (!row) return null;
    return { id: String(row.id), pseudo: String(row.pseudo || "Pilote").slice(0, 20), faction: String(row.faction || "").slice(0, 16) };
  } catch { return null; }
}

export function areFriends(a, b) {
  try {
    initAccountDb();
    return !!db.prepare("SELECT 1 FROM friends WHERE user_id = ? AND friend_id = ?").get(String(a), String(b));
  } catch { return false; }
}

export function hasFriendRequest(fromId, toId) {
  try {
    initAccountDb();
    return !!db.prepare("SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?").get(String(fromId), String(toId));
  } catch { return false; }
}

// --- Blocage : le bloqué ne peut plus envoyer de demande d'ami, de message
// privé ni d'invitation de groupe à celui qui l'a bloqué. Bloquer retire
// l'amitié et les demandes en attente dans les deux sens.
export function isBlockedBy(blockerId, blockedId) {
  try {
    initAccountDb();
    return !!db.prepare("SELECT 1 FROM friend_blocks WHERE user_id = ? AND blocked_id = ?").get(String(blockerId || ""), String(blockedId || ""));
  } catch { return false; }
}

export function blockUser(userId, pseudo) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const target = findUserByPseudo(pseudo);
    if (!uid || !target) return { ok: false, error: "NOT_FOUND" };
    if (target.id === uid) return { ok: false, error: "SELF" };
    db.prepare("INSERT OR IGNORE INTO friend_blocks (user_id, blocked_id, created_at) VALUES (?, ?, ?)").run(uid, target.id, Date.now());
    const wasFriend = areFriends(uid, target.id);
    removeFriend(uid, target.id);
    db.prepare("DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)").run(uid, target.id, target.id, uid);
    return { ok: true, blocked: target, wasFriend };
  } catch { return { ok: false, error: "SERVER" }; }
}

// =========================================================================
// Signalements de pilotes : le joueur choisit un motif et peut ajouter un
// commentaire ; le serveur joint le contexte (carte, position, derniers
// messages du tchat, fourni par MULTI_SERVER). Aucune sanction automatique :
// l'admin traite chaque dossier dans le panneau.
// =========================================================================
export const REPORT_REASONS = Object.freeze({
  insult: "Insultes / harcèlement",
  cheat: "Triche",
  bug: "Abus de bug",
  scam: "Arnaque",
  name: "Pseudo inapproprié",
  other: "Autre",
});
const REPORT_COOLDOWN_MS = 10 * 60 * 1000;
const REPORT_DAILY_MAX = 20;
let reportContextProvider = null;
export function setReportContextProvider(fn) {
  reportContextProvider = typeof fn === "function" ? fn : null;
}
let reportTableReady = false;
function ensureReportTable() {
  initAccountDb();
  if (reportTableReady) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS player_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      at INTEGER NOT NULL,
      reporter_id TEXT NOT NULL,
      reporter_pseudo TEXT NOT NULL,
      target_id TEXT NOT NULL,
      target_pseudo TEXT NOT NULL,
      reason TEXT NOT NULL,
      note TEXT NOT NULL,
      context TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      handled_at INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_player_reports_status ON player_reports(status, at);
    CREATE INDEX IF NOT EXISTS idx_player_reports_pair ON player_reports(reporter_id, target_id, at);
  `);
  reportTableReady = true;
}

export function createPlayerReport(reporterRow, body) {
  ensureReportTable();
  const reason = Object.hasOwn(REPORT_REASONS, String(body?.reason || "")) ? String(body.reason) : "";
  if (!reason) return { ok: false, status: 400, error: "Choisis un motif." };
  const target = findUserByPseudo(String(body?.pseudo || "").trim().slice(0, 20));
  if (!target) return { ok: false, status: 404, error: "Pilote introuvable." };
  const rid = String(reporterRow?.id || "");
  if (!rid) return { ok: false, status: 401, error: "Session invalide." };
  if (target.id === rid) return { ok: false, status: 400, error: "Tu ne peux pas te signaler toi-même." };
  const now = Date.now();
  const recent = db.prepare("SELECT at FROM player_reports WHERE reporter_id = ? AND target_id = ? AND at > ? LIMIT 1")
    .get(rid, target.id, now - REPORT_COOLDOWN_MS);
  if (recent) return { ok: false, status: 429, error: "Tu as déjà signalé ce pilote il y a moins de 10 minutes." };
  const today = Number(db.prepare("SELECT COUNT(*) AS n FROM player_reports WHERE reporter_id = ? AND at > ?").get(rid, now - 86_400_000)?.n) || 0;
  if (today >= REPORT_DAILY_MAX) return { ok: false, status: 429, error: "Trop de signalements aujourd'hui, réessaie demain." };
  const note = String(body?.note || "").replace(/\s+/g, " ").trim().slice(0, 300);
  let context = {};
  try { context = reportContextProvider?.({ reporterId: rid, targetId: target.id, targetPseudo: target.pseudo }) || {}; } catch {}
  let contextJson = "{}";
  try { contextJson = JSON.stringify(context).slice(0, 20000); } catch {}
  db.prepare(`INSERT INTO player_reports (at, reporter_id, reporter_pseudo, target_id, target_pseudo, reason, note, context)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(now, rid, String(reporterRow.pseudo || "Pilote").slice(0, 20), target.id, target.pseudo, reason, note, contextJson);
  return { ok: true, pseudo: target.pseudo };
}

export function adminListReports({ status = "open", limit = 200 } = {}) {
  try {
    ensureReportTable();
    const lim = Math.max(1, Math.min(500, Math.floor(Number(limit) || 200)));
    const st = status === "done" ? "done" : status === "all" ? "" : "open";
    const rows = st
      ? db.prepare("SELECT * FROM player_reports WHERE status = ? ORDER BY at DESC LIMIT ?").all(st, lim)
      : db.prepare("SELECT * FROM player_reports ORDER BY at DESC LIMIT ?").all(lim);
    const open = Number(db.prepare("SELECT COUNT(*) AS n FROM player_reports WHERE status = 'open'").get()?.n) || 0;
    const against = new Map(db.prepare("SELECT target_id, COUNT(*) AS n FROM player_reports WHERE status = 'open' GROUP BY target_id").all()
      .map((r) => [String(r.target_id), Number(r.n) || 0]));
    const list = rows.map((r) => {
      let context = {};
      try { context = JSON.parse(r.context || "{}") || {}; } catch {}
      return {
        id: Number(r.id),
        at: Number(r.at) || 0,
        reporter: { id: `u_${r.reporter_id}`, pseudo: String(r.reporter_pseudo || "") },
        target: { id: `u_${r.target_id}`, pseudo: String(r.target_pseudo || ""), openReports: against.get(String(r.target_id)) || 0 },
        reason: String(r.reason || ""),
        reasonLabel: REPORT_REASONS[r.reason] || String(r.reason || ""),
        note: String(r.note || ""),
        context,
        status: String(r.status || "open"),
        handledAt: Number(r.handled_at) || 0,
      };
    });
    return { ok: true, open, list };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

export function adminSetReportStatus(id, status) {
  try {
    ensureReportTable();
    const st = status === "open" ? "open" : "done";
    const r = db.prepare("UPDATE player_reports SET status = ?, handled_at = ? WHERE id = ?")
      .run(st, st === "done" ? Date.now() : 0, Math.floor(Number(id) || 0));
    return r.changes ? { ok: true } : { ok: false, error: "Signalement introuvable." };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

export function unblockUser(userId, pseudo) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const target = findUserByPseudo(pseudo);
    if (!uid || !target) return { ok: false, error: "NOT_FOUND" };
    db.prepare("DELETE FROM friend_blocks WHERE user_id = ? AND blocked_id = ?").run(uid, target.id);
    return { ok: true, unblocked: target };
  } catch { return { ok: false, error: "SERVER" }; }
}

export function listBlocked(userId) {
  try {
    initAccountDb();
    return db.prepare("SELECT u.pseudo AS pseudo, b.created_at AS at FROM friend_blocks b JOIN users u ON u.id = b.blocked_id WHERE b.user_id = ? ORDER BY b.created_at DESC").all(String(userId || ""))
      .map((r) => ({ pseudo: String(r.pseudo || "Pilote").slice(0, 20), at: Number(r.at) || 0 }));
  } catch { return []; }
}

// Demandes envoyées, en attente : [{ pseudo, at }].
export function getSentFriendRequests(userId) {
  try {
    initAccountDb();
    return db.prepare("SELECT u.pseudo AS pseudo, u.faction AS faction, r.created_at AS at FROM friend_requests r JOIN users u ON u.id = r.to_id WHERE r.from_id = ? ORDER BY r.created_at DESC").all(String(userId || ""))
      .map((r) => ({ pseudo: String(r.pseudo || "Pilote").slice(0, 20), faction: String(r.faction || "").slice(0, 16), at: Number(r.at) || 0 }));
  } catch { return []; }
}

export function cancelFriendRequest(userId, pseudo) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const target = findUserByPseudo(pseudo);
    if (!uid || !target) return { ok: false, error: "NOT_FOUND" };
    db.prepare("DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?").run(uid, target.id);
    return { ok: true };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Demande d'ami : l'autre doit accepter (voir getFriendRequests).
// Erreurs : NOT_FOUND, SELF, ALREADY (déjà amis), SENT (déjà envoyée).
// Demande croisée (l'autre t'a déjà invité) : amitié immédiate (mutual).
export function sendFriendRequest(fromId, pseudo) {
  try {
    initAccountDb();
    const uid = String(fromId || "");
    const target = findUserByPseudo(pseudo);
    if (!uid || !target) return { ok: false, error: "NOT_FOUND" };
    if (target.id === uid) return { ok: false, error: "SELF" };
    if (isBlockedBy(uid, target.id)) return { ok: false, error: "YOU_BLOCKED" };
    if (isBlockedBy(target.id, uid)) return { ok: false, error: "BLOCKED" };
    if (areFriends(uid, target.id)) return { ok: false, error: "ALREADY" };
    if (hasFriendRequest(uid, target.id)) return { ok: false, error: "SENT", to: target };
    if (hasFriendRequest(target.id, uid)) {
      const r = acceptFriendRequest(uid, target.id);
      if (r.ok) return { ok: true, mutual: true, to: target };
      return { ok: false, error: "SERVER" };
    }
    db.prepare("INSERT INTO friend_requests (from_id, to_id, created_at) VALUES (?, ?, ?)").run(uid, target.id, Date.now());
    return { ok: true, to: target };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Demandes reçues : [{ fromId, pseudo, at }].
export function getFriendRequests(userId) {
  try {
    initAccountDb();
    return db.prepare("SELECT r.from_id AS fromId, u.pseudo AS pseudo, u.faction AS faction, r.created_at AS at FROM friend_requests r JOIN users u ON u.id = r.from_id WHERE r.to_id = ? ORDER BY r.created_at").all(String(userId))
      .map((r) => ({ fromId: String(r.fromId), pseudo: String(r.pseudo || "Pilote").slice(0, 20), faction: String(r.faction || "").slice(0, 16), at: Number(r.at) || 0 }));
  } catch { return []; }
}

function resolvePeerId(t) {
  const s = String(t || "").trim();
  if (!s) return null;
  const hit = findUserByPseudo(s);
  if (hit) return hit.id;
  try {
    initAccountDb();
    const row = db.prepare("SELECT id FROM users WHERE id = ?").get(s);
    return row ? String(row.id) : null;
  } catch { return null; }
}

// Accepter : amitié mutuelle (les deux sens), demande supprimée.
export function acceptFriendRequest(userId, target) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const sid = resolvePeerId(target);
    if (!uid || !sid || sid === uid) return { ok: false, error: "NONE" };
    if (!hasFriendRequest(sid, uid)) return { ok: false, error: "NONE" };
    const now = Date.now();
    db.prepare("DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?").run(sid, uid);
    db.prepare("DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?").run(uid, sid);
    db.prepare("INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)").run(uid, sid, now);
    db.prepare("INSERT OR IGNORE INTO friends (user_id, friend_id, created_at) VALUES (?, ?, ?)").run(sid, uid, now);
    const who = db.prepare("SELECT pseudo FROM users WHERE id = ?").get(sid);
    return { ok: true, friend: { id: sid, pseudo: String(who?.pseudo || "Pilote").slice(0, 20) } };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Refuser : demande supprimée, sans amitié.
export function declineFriendRequest(userId, target) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const sid = resolvePeerId(target);
    if (!uid || !sid) return { ok: false };
    db.prepare("DELETE FROM friend_requests WHERE from_id = ? AND to_id = ?").run(sid, uid);
    return { ok: true };
  } catch { return { ok: false }; }
}

// Abonnés : ids des comptes qui suivent userId (pour la présence en ligne).
export function friendFollowers(userId) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    if (!uid) return [];
    return db.prepare("SELECT user_id FROM friends WHERE friend_id = ?").all(uid).map((r) => String(r.user_id));
  } catch { return []; }
}

// Retrait d'ami par pseudo ou id (les deux sens, idempotent).
export function removeFriend(userId, target) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const t = String(target || "").trim();
    if (!uid || !t) return { ok: false };
    let fid = t;
    if (!fid.startsWith("u_") && fid.length < 60) {
      // Pseudo ou id brut : on tente les deux formes.
      const row = (findUserRowByPseudo(t) || db.prepare("SELECT id FROM users WHERE id = ?").get(t));
      if (row) fid = String(row.id);
    } else if (fid.startsWith("u_")) fid = fid.slice(2);
    db.prepare("DELETE FROM friends WHERE user_id = ? AND friend_id = ?").run(uid, fid);
    db.prepare("DELETE FROM friends WHERE user_id = ? AND friend_id = ?").run(fid, uid);
    return { ok: true };
  } catch { return { ok: false }; }
}

// --- Clans façon DO (comptes uniquement) : création [TAG] (300 000
// crédits), candidatures joueur -> clan gratuites,
// rangs personnalisables avec droits, recrutement ouvert/fermé,
// diplomatie alliance / NAP / guerre (100 jours max, score de kills),
// journal de clan. Tchat via MULTI_SERVER.
// Un pilote = un seul clan. Le tag est unique (2-5 caractères affichés
// Nom et tag libres (Unicode, espaces et symboles). Taille max 30 membres.
export const CLAN_MAX_MEMBERS = 30;
export const CLAN_RIGHTS = Object.freeze({ APPS: 1, KICK: 2, DIPLO: 4, EDIT: 8, BANK: 16 });
const CLAN_RIGHTS_ALL = 31;
const CLAN_MOTD_MAX = 300;
const CLAN_BANK_MAX_TX = 1_000_000_000_000;
const CLAN_BANK_LOG_MAX = 40;
// Plafond de réception : 50 M par jour passé dans le clan, jour d'arrivée
// compris (50 M dès l'arrivée, 100 M au 2e jour...). Ce qui n'est pas reçu
// reste disponible ; chaque distribution est déduite. Compteur par membre
// (clan_members.bank_received), remis à zéro si le pilote quitte le clan.
export const CLAN_BANK_DAILY_LIMIT = 50_000_000;
const DAY_MS = 24 * 3600_000;
export function clanBankAllowance(joinedAt, received, now = Date.now()) {
  const days = Math.floor(Math.max(0, now - (Number(joinedAt) || now)) / DAY_MS) + 1;
  return {
    allowance: Math.max(0, days * CLAN_BANK_DAILY_LIMIT - Math.max(0, Number(received) || 0)),
    nextAt: (Number(joinedAt) || now) + days * DAY_MS,
  };
}
const CLAN_NAME_MAX = 64;
const CLAN_TAG_MAX = 32;
// Tag d'un nouveau clan : 5 caractères max (les anciens tags restent lisibles).
export const CLAN_TAG_CREATE_MAX = 5;
const CLAN_CREATE_COST = 300000;
const CLAN_WAR_MAX_MS = 100 * 24 * 3600_000;
const CLAN_LOG_MAX = 30;
const CLAN_RENAME_COOLDOWN_MS = 24 * 3600_000;
const CLAN_RANK_NAME_RE = /^[\p{L}\p{N}_ -]{2,20}$/u;

function cleanClanName(s) {
  return String(s || "").normalize("NFKC").slice(0, CLAN_NAME_MAX);
}
function cleanClanTag(s) {
  return String(s || "").normalize("NFKC").slice(0, CLAN_TAG_MAX);
}
function clanTagKey(s) {
  return cleanClanTag(s).toLocaleLowerCase("fr");
}
function cleanClanDesc(s) {
  return String(s || "").replace(/\s+/g, " ").trim().slice(0, 250);
}
function cleanRankName(s) {
  return String(s || "").replace(/\s+/g, " ").trim().slice(0, 20);
}

// Crédits du blob serveur (vérification + débit création/candidature).
// Bump de révision : le client adopte le canon à sa prochaine synchro
// (même mécanisme que le give admin).
function adjustCredits(uid, delta) {
  try {
    initAccountDb();
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(String(uid || ""));
    if (!row) return { ok: false };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    const before = Math.max(0, Math.floor(Number(data.credits) || 0));
    if (delta < 0 && before < -delta) return { ok: false, credits: before };
    const after = Math.max(0, before + delta);
    const now = Date.now();
    const rev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.credits = after;
    data.revision = rev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, String(uid)), rev, now, String(uid));
    return { ok: true, credits: after };
  } catch { return { ok: false }; }
}

// Journal de clan (30 dernières entrées) : arrivées, départs, diplo...
export function addClanLog(clanId, text) {
  try {
    initAccountDb();
    const cid = String(clanId || "");
    const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, 200);
    if (!cid || !clean) return;
    const now = Date.now();
    db.prepare("INSERT INTO clan_log (clan_id, text, created_at) VALUES (?, ?, ?)").run(cid, clean, now);
    db.prepare("DELETE FROM clan_log WHERE clan_id = ? AND rowid NOT IN (SELECT rowid FROM clan_log WHERE clan_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)")
      .run(cid, cid, CLAN_LOG_MAX);
  } catch {}
}

function getClanLog(clanId, limit = 15) {
  try {
    initAccountDb();
    return db.prepare("SELECT text, created_at AS at FROM clan_log WHERE clan_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?").all(String(clanId), Math.max(1, Math.min(30, limit)))
      .map((r) => ({ text: String(r.text || "").slice(0, 200), at: Number(r.at) || 0 }));
  } catch { return []; }
}

// Rangs du clan (toujours au moins Chef / Officier / Membre).
export function clanRanks(clanId) {
  try {
    initAccountDb();
    const cid = String(clanId || "");
    if (!cid) return [];
    let rows = [];
    try { rows = db.prepare("SELECT name, rights, builtin FROM clan_ranks WHERE clan_id = ? ORDER BY CASE builtin WHEN 'leader' THEN 0 WHEN 'officer' THEN 1 WHEN 'member' THEN 2 ELSE 3 END, created_at").all(cid); } catch { rows = []; }
    if (!rows.length) {
      const now = Date.now();
      try {
        db.prepare("INSERT OR IGNORE INTO clan_ranks (clan_id, id, name, rights, builtin, created_at) VALUES (?, 'leader', 'Chef', 31, 'leader', ?)").run(cid, now);
        db.prepare("INSERT OR IGNORE INTO clan_ranks (clan_id, id, name, rights, builtin, created_at) VALUES (?, 'officer', 'Officier', 3, 'officer', ?)").run(cid, now);
        db.prepare("INSERT OR IGNORE INTO clan_ranks (clan_id, id, name, rights, builtin, created_at) VALUES (?, 'member', 'Membre', 0, 'member', ?)").run(cid, now);
        rows = db.prepare("SELECT name, rights, builtin FROM clan_ranks WHERE clan_id = ? ORDER BY CASE builtin WHEN 'leader' THEN 0 WHEN 'officer' THEN 1 WHEN 'member' THEN 2 ELSE 3 END, created_at").all(cid);
      } catch {}
    }
    return rows.map((r) => ({ name: String(r.name || "Membre").slice(0, 20), rights: Math.max(0, Math.min(CLAN_RIGHTS_ALL, Number(r.rights) || 0)), builtin: String(r.builtin || "") }));
  } catch { return []; }
}

// Droits effectifs d'un membre : { isLeader, apps, kick, diplo, edit, bank }.
export function clanRightsOf(userId, clanId) {
  const none = { isLeader: false, apps: false, kick: false, diplo: false, edit: false, bank: false };
  try {
    initAccountDb();
    const uid = String(userId || ""), cid = String(clanId || "");
    if (!uid || !cid) return none;
    const clan = db.prepare("SELECT leader_id FROM clans WHERE id = ?").get(cid);
    if (clan && String(clan.leader_id) === uid) return { isLeader: true, apps: true, kick: true, diplo: true, edit: true, bank: true };
    const mem = db.prepare("SELECT role FROM clan_members WHERE user_id = ? AND clan_id = ?").get(uid, cid);
    if (!mem) return none;
    const role = String(mem.role || "member");
    if (role === "leader") return { isLeader: true, apps: true, kick: true, diplo: true, edit: true, bank: true };
    const ranks = clanRanks(cid);
    const rank = ranks.find((x) => x.name.toLowerCase() === role.toLowerCase())
      || ranks.find((x) => x.builtin === "officer" && role === "officer")
      || null;
    // Repli legacy : un vieil "officer" sans ligne de rang garde ses droits.
    const bits = rank ? Number(rank.rights) : (role === "officer" ? 3 : 0);
    return {
      isLeader: false,
      apps: (bits & CLAN_RIGHTS.APPS) !== 0,
      kick: (bits & CLAN_RIGHTS.KICK) !== 0,
      diplo: (bits & CLAN_RIGHTS.DIPLO) !== 0,
      edit: (bits & CLAN_RIGHTS.EDIT) !== 0,
      bank: (bits & CLAN_RIGHTS.BANK) !== 0,
    };
  } catch { return none; }
}

function isClanLeader(userId, clanId) {
  try {
    initAccountDb();
    const row = db.prepare("SELECT leader_id FROM clans WHERE id = ?").get(String(clanId || ""));
    return !!row && String(row.leader_id) === String(userId || "");
  } catch { return false; }
}

export function clanIdOfUser(userId) {
  try {
    initAccountDb();
    const row = db.prepare("SELECT clan_id FROM clan_members WHERE user_id = ?").get(String(userId || ""));
    return row ? String(row.clan_id) : null;
  } catch { return null; }
}

export function clanIdOfTag(tag) {
  try {
    initAccountDb();
    const row = db.prepare("SELECT id FROM clans WHERE tag_norm = ?").get(clanTagKey(tag));
    return row ? String(row.id) : "";
  } catch { return ""; }
}

export function clanTagOfUser(userId) {
  try {
    initAccountDb();
    const row = db.prepare("SELECT c.tag AS tag FROM clan_members m JOIN clans c ON c.id = m.clan_id WHERE m.user_id = ?").get(String(userId || ""));
    return row ? String(row.tag || "").slice(0, CLAN_TAG_MAX) : "";
  } catch { return ""; }
}

function clanRoleOf(userId, clanId) {
  try {
    initAccountDb();
    const row = db.prepare("SELECT role FROM clan_members WHERE user_id = ? AND clan_id = ?").get(String(userId), String(clanId));
    return row ? String(row.role || "member") : null;
  } catch { return null; }
}

// Fiche complète : { id, name, tag, description, leader, role, members: [{id,pseudo,role}],
// applications: [{pseudo, at}] (candidatures reçues, leader/officer) }.
export function getMyClan(userId) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    if (!uid) return null;
    const clan = db.prepare("SELECT c.*, m.role AS my_role FROM clan_members m JOIN clans c ON c.id = m.clan_id WHERE m.user_id = ?").get(uid);
    if (!clan) return null;
    const members = clanMemberRows(String(clan.id));
    const out = {
      id: String(clan.id), name: String(clan.name || "Clan").slice(0, CLAN_NAME_MAX), tag: String(clan.tag || "").slice(0, CLAN_TAG_MAX),
      description: String(clan.description || "").slice(0, 250),
      leader: String(clan.leader_id || ""), role: String(clan.my_role || "member"), members,
      open: Number(clan.open ?? 1) !== 0,
      ranks: clanRanks(String(clan.id)),
      log: getClanLog(String(clan.id), 15),
      motd: String(clan.motd || "").slice(0, CLAN_MOTD_MAX),
      motdAt: Math.max(0, Number(clan.motd_at) || 0),
      bank: Math.max(0, Math.floor(Number(clan.bank) || 0)),
      bankLog: getClanBankLog(String(clan.id)),
      announcements: getClanAnnouncements(String(clan.id)),
      createdAt: Math.max(0, Number(clan.created_at) || 0),
      rights: clanRightsOf(uid, String(clan.id)),
      // Prochain renommage possible (ms epoch, 0 = tout de suite).
      tagRenameAt: Math.max(0, Number(clan.tag_changed_at) || 0) ? Number(clan.tag_changed_at) + CLAN_RENAME_COOLDOWN_MS : 0,
      nameRenameAt: Math.max(0, Number(clan.name_changed_at) || 0) ? Number(clan.name_changed_at) + CLAN_RENAME_COOLDOWN_MS : 0,
    };
    if (clanRightsOf(uid, String(clan.id)).apps) {
      try {
        out.applications = db.prepare("SELECT u.pseudo AS pseudo, a.created_at AS at FROM clan_applications a JOIN users u ON u.id = a.user_id WHERE a.clan_id = ? ORDER BY a.created_at").all(String(clan.id))
          .map((r) => ({ pseudo: String(r.pseudo || "Pilote").slice(0, 20), at: Number(r.at) || 0 }));
      } catch { out.applications = []; }
    }
    return out;
  } catch { return null; }
}

// --- Stats des membres, classement, annonce et banque de clan ---
// Présence fournie par MULTI_SERVER (même processus) : userId -> { online, map }.
let clanPresenceProvider = null;
// Feux d'artifice : MULTI_SERVER (même processus) vérifie que le vaisseau
// peut poser le feu et renvoie { ok, fire } ; fire() diffuse après COMMIT.
let fireworkLauncher = null;
let mineLayer = null;
// Extras en jeu : le serveur de jeu décompte 1 unité à chaque utilisation
// acceptée (IEM / ISH / SMB / activation du CL04K-XL).
export function consumeExtra(accountId, key) {
  return consumeStock(accountId, "extras", key);
}
// Techs : 1 unité par activation acceptée (le serveur de jeu appelle).
export function consumeTech(accountId, key) {
  return consumeStock(accountId, "techs", key);
}
// Clés booty : 1 clé par booty box ouverte (le serveur de jeu appelle avant
// d'accorder la box).
export function consumeBootyKey(accountId, key) {
  return consumeStock(accountId, "bootyKeys", key);
}
const STOCK_TYPES = { extras: EXTRA_TYPES, techs: TECH_TYPES, bootyKeys: BOOTY_KEY_TYPES, mines: MINE_TYPES };
// Booty box : lot spécial ultra rare (design Havoc / Hercules, drone Apis
// ou Zeus, ou booster DLB 10 h si les deux drones sont déjà possédés).
const BOOTY_DLB_BOOSTERS = ["dmgdlb", "dmgdlb2", "shddlb", "hpdlb", "epdlb", "hondlb"];
export function grantBootySpecial(accountId, special) {
  try {
    initAccountDb();
    const uid = String(accountId || "");
    const row = uid ? db.prepare("SELECT * FROM users WHERE id = ?").get(uid) : null;
    if (!row) return { ok: false };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    let out = null;
    const key = String(special || "");
    if (key.startsWith("design:")) {
      const design = getDroneDesign(key.slice(7));
      if (!design) return { ok: false };
      addInventoryCount(data, design.itemId, 1);
      out = { kind: "design", key: design.itemId, name: design.name, stock: data.inventory.counts[design.itemId] };
    } else if (key === "apisZeus") {
      data.drones ||= { items: [], formations: ["standard"], activeFormation: "standard" };
      data.drones.items ||= [];
      const has = (type) => data.drones.items.some((d) => d?.type === type);
      const missing = ["apis", "zeus"].filter((type) => !has(type));
      if (missing.length) {
        const type = missing[Math.floor(Math.random() * missing.length)];
        const drone = createDrone(type, `drone_${uuid()}`);
        if (!drone) return { ok: false };
        data.drones.items.push(drone);
        out = { kind: "drone", key: type, name: DRONE_TYPES[type]?.name || type, drone };
      } else {
        const boosterId = BOOTY_DLB_BOOSTERS[Math.floor(Math.random() * BOOTY_DLB_BOOSTERS.length)];
        const booster = getBooster(boosterId);
        if (!booster) return { ok: false };
        data.boosters ||= { active: {} };
        data.boosters.active ||= {};
        const nowB = Date.now();
        const current = Number(data.boosters.active[booster.id] || 0);
        data.boosters.active[booster.id] = (current > nowB ? current : nowB) + 10 * 3600_000;
        out = { kind: "booster", key: booster.id, name: `${booster.name} (${booster.code})`, until: data.boosters.active[booster.id], hours: 10 };
      }
    }
    if (!out) return { ok: false };
    const now = Date.now();
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.revision = newRev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, now, row.id);
    return { ok: true, ...out };
  } catch { return { ok: false }; }
}

// Booty box : mines / extras gagnés (stock serveur), donnés par le serveur
// de jeu après l'ouverture acceptée.
export function grantBootyStock(accountId, store, key, qty) {
  try {
    if (store !== "mines" && store !== "extras" && store !== "item") return { ok: false, stock: 0 };
    const catalogItem = store === "item" ? findCatalogItem(key) : null;
    if (store === "item" ? !catalogItem?.module : !Object.hasOwn(STOCK_TYPES[store], key)) return { ok: false, stock: 0 };
    const add = Math.max(0, Math.min(1000, Math.floor(Number(qty) || 0)));
    if (!add) return { ok: false, stock: 0 };
    initAccountDb();
    const uid = String(accountId || "");
    const row = uid ? db.prepare("SELECT * FROM users WHERE id = ?").get(uid) : null;
    if (!row) return { ok: false, stock: 0 };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    let stock = 0;
    if (store === "item") {
      // Équipement : exemplaires possédés + liste des modules (comme un achat).
      addInventoryCount(data, key, add);
      stock = data.inventory.counts[key];
      data.inventory.modules ||= [];
      if (!data.inventory.modules.includes(key)) data.inventory.modules.push(key);
    } else {
      data[store] ||= {};
      stock = Math.max(0, Math.floor(Number(data[store][key]) || 0)) + add;
      data[store][key] = stock;
    }
    const now = Date.now();
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.revision = newRev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, now, row.id);
    return { ok: true, stock };
  } catch { return { ok: false, stock: 0, error: true }; }
}
function consumeStock(accountId, store, key) {
  try {
    if (!STOCK_TYPES[store] || !Object.hasOwn(STOCK_TYPES[store], key)) return { ok: false, stock: 0 };
    initAccountDb();
    const uid = String(accountId || "");
    const row = uid ? db.prepare("SELECT * FROM users WHERE id = ?").get(uid) : null;
    if (!row) return { ok: false, stock: 0 };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    const owned = Math.max(0, Math.floor(Number(data[store]?.[key]) || 0));
    if (owned < 1) return { ok: false, stock: 0 };
    data[store] ||= {};
    data[store][key] = owned - 1;
    const now = Date.now();
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.revision = newRev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, now, row.id);
    return { ok: true, stock: owned - 1 };
  } catch { return { ok: false, stock: 0, error: true }; }
}
export function setMineLayer(fn) {
  mineLayer = typeof fn === "function" ? fn : null;
}
export function setFireworkLauncher(fn) {
  fireworkLauncher = typeof fn === "function" ? fn : null;
}
export function setClanPresenceProvider(fn) {
  clanPresenceProvider = typeof fn === "function" ? fn : null;
}
function clanPresenceOf(userId) {
  try { return clanPresenceProvider?.(String(userId)) || null; } catch { return null; }
}

// Chiffres publics d'un compte : exp, honneur, points de grade, kills NPC.
// `raw` = json_extract(u.data, '$.stats') : SQLite n'extrait que ce petit
// objet, au lieu de parser en JS le compte complet (jusqu'à 1,5 Mo) de
// chaque ami / membre dans la boucle de jeu.
function clanStatsOfData(raw) {
  let stats = {};
  try { stats = typeof raw === "string" ? (JSON.parse(raw || "{}") || {}) : (raw || {}); } catch { stats = {}; }
  const exp = Math.max(0, Math.floor(Number(stats.exp) || 0));
  const honor = Math.floor(Number(stats.honor) || 0);
  // Kills NPC = somme du détail par type (incrémenté par le serveur à chaque
  // kill, comme la fiche "NPC & Grades"). lifetimeKills vient de la
  // sauvegarde client et a pu inclure des kills PvP : repli seulement.
  const byType = stats.npcKills && typeof stats.npcKills === "object" && !Array.isArray(stats.npcKills) ? stats.npcKills : null;
  const npcKills = byType
    ? Object.values(byType).reduce((total, count) => total + Math.max(0, Math.floor(Number(count) || 0)), 0)
    : Math.max(0, Math.floor(Number(stats.lifetimeKills) || 0));
  return {
    exp, honor,
    rankPoints: calculateRankPoints({ exp, honor }),
    npcKills,
  };
}

function clanMemberRows(clanId) {
  const now = Date.now();
  return db.prepare(`SELECT m.user_id AS id, u.pseudo AS pseudo, m.role AS role, m.joined_at AS joinedAt,
      m.bank_received AS bankReceived, json_extract(u.data, '$.stats') AS stats, u.updated_at AS updatedAt, COALESCE(p.kills, 0) AS pvpKills
    FROM clan_members m JOIN users u ON u.id = m.user_id LEFT JOIN pvp_stats p ON p.user_id = m.user_id
    WHERE m.clan_id = ? ORDER BY CASE m.role WHEN 'leader' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, m.joined_at`).all(String(clanId))
    .map((r) => {
      const presence = clanPresenceOf(r.id);
      const quota = clanBankAllowance(r.joinedAt, r.bankReceived, now);
      return {
        id: String(r.id), pseudo: String(r.pseudo || "Pilote").slice(0, 20), role: String(r.role || "member"),
        joinedAt: Math.max(0, Number(r.joinedAt) || 0),
        lastSeen: Math.max(0, Number(r.updatedAt) || 0),
        online: presence?.online === true,
        map: presence?.online === true ? String(presence.map || "").slice(0, 24) : "",
        pvpKills: Math.max(0, Math.floor(Number(r.pvpKills) || 0)),
        bankReceived: Math.max(0, Math.floor(Number(r.bankReceived) || 0)),
        bankAllowance: quota.allowance,
        bankNextAt: quota.nextAt,
        ...clanStatsOfData(r.stats),
      };
    });
}

function getClanBankLog(clanId) {
  try {
    return db.prepare(`SELECT l.kind AS kind, l.amount AS amount, l.created_at AS at, u.pseudo AS pseudo, t.pseudo AS target
      FROM clan_bank_log l LEFT JOIN users u ON u.id = l.user_id LEFT JOIN users t ON t.id = l.target_id
      WHERE l.clan_id = ? ORDER BY l.created_at DESC, l.rowid DESC LIMIT ?`).all(String(clanId), CLAN_BANK_LOG_MAX)
      .map((r) => ({
        kind: String(r.kind) === "withdraw" ? "withdraw" : "deposit",
        amount: Math.max(0, Math.floor(Number(r.amount) || 0)), at: Number(r.at) || 0,
        pseudo: String(r.pseudo || "Pilote").slice(0, 20), target: r.target ? String(r.target).slice(0, 20) : "",
      }));
  } catch { return []; }
}

function addClanBankLog(clanId, userId, kind, amount, targetId = "") {
  db.prepare("INSERT INTO clan_bank_log (clan_id, user_id, kind, amount, target_id, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(String(clanId), String(userId), kind, amount, String(targetId || ""), Date.now());
  db.prepare("DELETE FROM clan_bank_log WHERE clan_id = ? AND rowid NOT IN (SELECT rowid FROM clan_bank_log WHERE clan_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 200)")
    .run(String(clanId), String(clanId));
}

function cleanBankAmount(value) {
  const amount = Number(String(value ?? "").replace(/[\s_.]/g, ""));
  return Number.isSafeInteger(amount) && amount >= 1 && amount <= CLAN_BANK_MAX_TX ? amount : 0;
}

// Écrit les crédits d'un compte dans une transaction déjà ouverte.
// Révision incrémentée : un client connecté fusionne l'écart (409 stale).
function writeCreditsInTx(userId, delta) {
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(String(userId));
  if (!row) return null;
  const data = rowToPublic(row);
  const before = Math.max(0, Math.floor(Number(data.credits) || 0));
  if (delta < 0 && before < -delta) return { error: "NOCASH", before };
  const now = Date.now();
  data.credits = before + delta;
  data.revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
  data.updatedAt = now;
  db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
    .run(accountDataJson(data, row.id), data.revision, now, row.id);
  return { user: data, before, after: data.credits };
}

// --- Enchères : mises débitées, remboursées et lots livrés par le serveur ---
// L'état des enchères (SCRIPTS/AUCTION_ROOM.js) est écrit dans la même
// transaction que les comptes : soit tout est enregistré, soit rien.
let auctionBidHandler = null;
export function setAuctionBidHandler(fn) { auctionBidHandler = typeof fn === "function" ? fn : null; }

export function loadAuctionState() {
  initAccountDb();
  const row = db.prepare("SELECT data FROM auction_state WHERE id = 1").get();
  return row ? JSON.parse(row.data) : null;
}

export function auctionTransaction(run) {
  initAccountDb();
  const accounts = new Map(); // uid -> { data, revision, changed }
  const open = (uid) => {
    const id = String(uid || "");
    if (!accounts.has(id)) {
      const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      accounts.set(id, row ? { data: rowToPublic(row), revision: Number(row.revision) || 0, changed: false } : null);
    }
    return accounts.get(id);
  };
  const tx = {
    user: (uid) => open(uid)?.data || null,
    owns: (uid, lot) => ownsAuctionLot(lot, open(uid)?.data, findCatalogItem(lot.catalogId)),
    // Crédite (ou débite si négatif). false : solde insuffisant, compte supprimé.
    pay(uid, delta) {
      const account = open(uid);
      const after = Math.max(0, Math.floor(Number(account?.data.credits) || 0)) + delta;
      if (!account || !(after >= 0)) return false;
      account.data.credits = after;
      account.changed = true;
      return true;
    },
    // Livre un lot gagné. Retourne "" ou la raison du refus.
    grant(uid, lot) {
      const account = open(uid);
      if (!account) return "Compte introuvable.";
      const error = grantAuctionLot(account.data, lot);
      if (!error) account.changed = true;
      return error;
    },
    accountsWithLegacyAuction: () => db.prepare("SELECT id FROM users WHERE CASE WHEN json_valid(data) THEN json_type(data, '$.auction') END IS NOT NULL").all().map((row) => String(row.id)),
    takeLegacyAuction(uid) {
      const account = open(uid);
      const old = account?.data.auction;
      if (account) { delete account.data.auction; account.changed = true; }
      return old || null;
    },
    save(state) {
      db.prepare("INSERT INTO auction_state (id, data) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data").run(JSON.stringify(state));
    },
  };
  db.exec("BEGIN IMMEDIATE");
  try {
    const out = run(tx);
    const now = Date.now();
    for (const [uid, account] of accounts) {
      if (!account?.changed) continue;
      const { data } = account;
      data.revision = Math.max(Math.floor(Number(data.revision) || 0), account.revision) + 1;
      data.updatedAt = now;
      db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
        .run(accountDataJson(data, uid), data.revision, now, uid);
    }
    db.exec("COMMIT");
    return out;
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    throw error;
  }
}

function grantAuctionLot(data, lot) {
  const item = findCatalogItem(lot.catalogId);
  if (ownsAuctionLot(lot, data, item)) return "Deja possede.";
  data.inventory ||= {};
  const give = [["ammo", lot.ammoGive, data], ["rockets", lot.rocketsGive, data], ["resources", lot.resourcesGive, data.inventory]].filter(([, gain]) => gain);
  if (!give.length) {
    if (!item) return "Article introuvable.";
    return applyCatalogPurchase(data, item, lot.qty, { free: true }).error || "";
  }
  // Packs propres aux enchères : quantité exacte, hors pack boutique.
  for (const [field, gain, owner] of give) {
    owner[field] ||= {};
    for (const [id, amount] of Object.entries(gain)) {
      owner[field][id] = Math.max(0, Math.floor(Number(owner[field][id]) || 0)) + Math.max(0, Math.floor(Number(amount) || 0));
    }
    if (field !== "resources") addInventoryCount(data, lot.catalogId, 1);
  }
  return "";
}

// Historique des annonces publiées (les 20 dernières).
function getClanAnnouncements(clanId) {
  try {
    return db.prepare(`SELECT a.text AS text, a.created_at AS at, u.pseudo AS pseudo
      FROM clan_announcements a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.clan_id = ? ORDER BY a.created_at DESC, a.rowid DESC LIMIT 20`).all(String(clanId))
      .map((r) => ({ text: String(r.text || "").slice(0, CLAN_MOTD_MAX), at: Number(r.at) || 0, pseudo: String(r.pseudo || "Pilote").slice(0, 20) }));
  } catch { return []; }
}

// Bases de combat : rapport fourni par MULTI_SERVER (STATION_ROOM), même
// principe que la présence (pas d'import circulaire).
let clanBasesProvider = null;
export function setClanBasesProvider(fn) {
  clanBasesProvider = typeof fn === "function" ? fn : null;
}
export function getClanBases(userId) {
  try {
    const tag = clanTagOfUser(userId);
    const report = clanBasesProvider?.(tag) || null;
    return { tag, maps: report?.maps || [], mine: report?.mine || [], building: report?.building || [] };
  } catch { return { tag: "", maps: [], mine: [], building: [] }; }
}

// Annonce du clan (droit Édition). Vide = retirée.
export function setClanMotd(userId, text) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!clanRightsOf(uid, clanId).edit) return { ok: false, error: "RIGHTS" };
    const clean = String(text || "").replace(/\s+/g, " ").trim().slice(0, CLAN_MOTD_MAX);
    const at = clean ? Date.now() : 0;
    db.prepare("UPDATE clans SET motd = ?, motd_at = ? WHERE id = ?").run(clean, at, clanId);
    if (clean) {
      db.prepare("INSERT INTO clan_announcements (clan_id, user_id, text, created_at) VALUES (?, ?, ?, ?)").run(clanId, uid, clean, at);
      db.prepare("DELETE FROM clan_announcements WHERE clan_id = ? AND rowid NOT IN (SELECT rowid FROM clan_announcements WHERE clan_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 50)").run(clanId, clanId);
    }
    addClanLog(clanId, clean ? `Annonce publiée par ${pseudoOf(uid)}.` : `Annonce retirée par ${pseudoOf(uid)}.`);
    return { ok: true, motd: clean, motdAt: at };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Dépôt : tout membre. Retourne le compte à jour (adopté par le client).
export function clanBankDeposit(userId, value) {
  let inTx = false;
  try {
    initAccountDb();
    const uid = String(userId || "");
    const amount = cleanBankAmount(value);
    if (!amount) return { ok: false, error: "AMOUNT" };
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    db.exec("BEGIN IMMEDIATE"); inTx = true;
    const paid = writeCreditsInTx(uid, -amount);
    if (!paid || paid.error) {
      db.exec("ROLLBACK"); inTx = false;
      return { ok: false, error: paid?.error || "NOT_FOUND" };
    }
    db.prepare("UPDATE clans SET bank = bank + ? WHERE id = ?").run(amount, clanId);
    addClanBankLog(clanId, uid, "deposit", amount);
    db.exec("COMMIT"); inTx = false;
    const bank = Number(db.prepare("SELECT bank FROM clans WHERE id = ?").get(clanId)?.bank) || 0;
    return { ok: true, amount, bank, user: paid.user };
  } catch {
    if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
    return { ok: false, error: "SERVER" };
  }
}

// Retrait / distribution vers un membre (droit Banque, chef inclus).
export function clanBankWithdraw(actorId, pseudo, value) {
  let inTx = false;
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const amount = cleanBankAmount(value);
    if (!amount) return { ok: false, error: "AMOUNT" };
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!clanRightsOf(uid, clanId).bank) return { ok: false, error: "RIGHTS" };
    const target = findUserRowByPseudo(pseudo);
    if (!target) return { ok: false, error: "NOT_FOUND" };
    if (clanIdOfUser(target.id) !== clanId) return { ok: false, error: "NOMEMBER" };
    db.exec("BEGIN IMMEDIATE"); inTx = true;
    const bank = Number(db.prepare("SELECT bank FROM clans WHERE id = ?").get(clanId)?.bank) || 0;
    if (bank < amount) {
      db.exec("ROLLBACK"); inTx = false;
      return { ok: false, error: "BANK", bank };
    }
    const member = db.prepare("SELECT joined_at AS joinedAt, bank_received AS received FROM clan_members WHERE clan_id = ? AND user_id = ?").get(clanId, String(target.id));
    const quota = clanBankAllowance(member?.joinedAt, member?.received);
    if (amount > quota.allowance) {
      db.exec("ROLLBACK"); inTx = false;
      return { ok: false, error: "LIMIT", allowance: quota.allowance, nextAt: quota.nextAt, target: String(target.pseudo || "Pilote").slice(0, 20) };
    }
    const paid = writeCreditsInTx(target.id, amount);
    if (!paid || paid.error) {
      db.exec("ROLLBACK"); inTx = false;
      return { ok: false, error: "NOT_FOUND" };
    }
    db.prepare("UPDATE clans SET bank = bank - ? WHERE id = ?").run(amount, clanId);
    db.prepare("UPDATE clan_members SET bank_received = bank_received + ? WHERE clan_id = ? AND user_id = ?").run(amount, clanId, String(target.id));
    addClanBankLog(clanId, uid, "withdraw", amount, target.id);
    db.exec("COMMIT"); inTx = false;
    return {
      ok: true, amount, bank: bank - amount, target: String(target.pseudo || "Pilote").slice(0, 20),
      targetId: String(target.id), user: String(target.id) === uid ? paid.user : null,
    };
  } catch {
    if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
    return { ok: false, error: "SERVER" };
  }
}

// Clan qui disparaît : sa banque revient au dernier chef (jamais perdue).
function refundClanBank(clanId, userId) {
  try {
    const bank = Math.max(0, Math.floor(Number(db.prepare("SELECT bank FROM clans WHERE id = ?").get(String(clanId))?.bank) || 0));
    if (!(bank > 0) || !userId) return 0;
    const paid = adjustCredits(String(userId), bank);
    if (!paid.ok) return 0;
    db.prepare("UPDATE clans SET bank = 0 WHERE id = ?").run(String(clanId));
    return bank;
  } catch { return 0; }
}

// Classement public : points de grade cumulés des membres (puis honneur).
let clanRankingCache = { at: 0, list: [] };
export function listClanRanking() {
  try {
    initAccountDb();
    const now = Date.now();
    if (now - clanRankingCache.at < 30_000) return clanRankingCache.list;
    const byClan = new Map();
    const rows = db.prepare(`SELECT c.id AS clanId, c.name AS name, c.tag AS tag, c.created_at AS createdAt, json_extract(u.data, '$.stats') AS stats, COALESCE(p.kills, 0) AS pvpKills
      FROM clans c JOIN clan_members m ON m.clan_id = c.id JOIN users u ON u.id = m.user_id LEFT JOIN pvp_stats p ON p.user_id = m.user_id`).all();
    for (const r of rows) {
      const id = String(r.clanId);
      let entry = byClan.get(id);
      if (!entry) {
        entry = { tag: String(r.tag || "").slice(0, CLAN_TAG_MAX), name: String(r.name || "Clan").slice(0, CLAN_NAME_MAX),
          createdAt: Number(r.createdAt) || 0, members: 0, rankPoints: 0, honor: 0, exp: 0, npcKills: 0, pvpKills: 0 };
        byClan.set(id, entry);
      }
      const st = clanStatsOfData(r.stats);
      entry.members++;
      entry.rankPoints += st.rankPoints;
      entry.honor += Math.max(0, st.honor);
      entry.exp += st.exp;
      entry.npcKills += st.npcKills;
      entry.pvpKills += Math.max(0, Math.floor(Number(r.pvpKills) || 0));
    }
    const list = [...byClan.values()]
      .sort((a, b) => b.rankPoints - a.rankPoints || b.honor - a.honor || a.createdAt - b.createdAt)
      .slice(0, 100)
      .map((entry, index) => ({ position: index + 1, ...entry }));
    clanRankingCache = { at: now, list };
    return list;
  } catch { return []; }
}
function invalidateClanRanking() { clanRankingCache = { at: 0, list: [] }; }
let generalRankingCache = { at: 0, body: null };

// Liste publique de tous les clans : [{ id, name, tag, description,
// leader, memberCount }] triés par taille puis nom.
export function listClans() {
  try {
    initAccountDb();
    return db.prepare("SELECT c.id AS id, c.name AS name, c.tag AS tag, c.description AS description, c.open AS open, u.pseudo AS leader, (SELECT COUNT(*) FROM clan_members m WHERE m.clan_id = c.id) AS n FROM clans c LEFT JOIN users u ON u.id = c.leader_id ORDER BY n DESC, c.name COLLATE NOCASE LIMIT 200").all()
      .map((r) => ({
        id: String(r.id), name: String(r.name || "Clan").slice(0, CLAN_NAME_MAX), tag: String(r.tag || "").slice(0, CLAN_TAG_MAX),
        description: String(r.description || "").slice(0, 250),
        leader: String(r.leader || "Pilote").slice(0, 20), memberCount: Math.max(0, Number(r.n) || 0),
        open: Number(r.open ?? 1) !== 0,
      }));
  } catch { return []; }
}

// Candidatures envoyées par le joueur : [{ clanId, name, tag, at }].
export function getMyApplications(userId) {
  try {
    initAccountDb();
    return db.prepare("SELECT a.clan_id AS clanId, c.name AS name, c.tag AS tag, a.created_at AS at FROM clan_applications a JOIN clans c ON c.id = a.clan_id WHERE a.user_id = ? ORDER BY a.created_at").all(String(userId))
      .map((r) => ({ clanId: String(r.clanId), name: String(r.name || "Clan").slice(0, CLAN_NAME_MAX), tag: String(r.tag || "").slice(0, CLAN_TAG_MAX), at: Number(r.at) || 0 }));
  } catch { return []; }
}

// Info publique d'un clan par tag : { name, tag, leader, memberCount, members: [pseudo] }.
export function getClanInfo(tag) {
  try {
    initAccountDb();
    const row = db.prepare("SELECT * FROM clans WHERE tag_norm = ?").get(clanTagKey(tag));
    if (!row) return null;
    const members = db.prepare("SELECT u.pseudo AS pseudo, m.role AS role FROM clan_members m JOIN users u ON u.id = m.user_id WHERE m.clan_id = ? ORDER BY CASE m.role WHEN 'leader' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, m.joined_at").all(String(row.id))
      .map((r) => ({ pseudo: String(r.pseudo || "Pilote").slice(0, 20), role: String(r.role || "member") }));
    let leaderPseudo = "?";
    try {
      const lr = db.prepare("SELECT pseudo FROM users WHERE id = ?").get(String(row.leader_id));
      if (lr) leaderPseudo = String(lr.pseudo || "Pilote").slice(0, 20);
    } catch {}
    return { id: String(row.id), name: String(row.name || "Clan").slice(0, CLAN_NAME_MAX), tag: String(row.tag || "").slice(0, CLAN_TAG_MAX), description: String(row.description || "").slice(0, 250), leader: leaderPseudo, memberCount: members.length, members };
  } catch { return null; }
}

export function createClan(userId, name, tag, description) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    if (!uid) return { ok: false, error: "AUTH" };
    if (clanIdOfUser(uid)) return { ok: false, error: "ALREADY" };
    const cleanName = cleanClanName(name);
    const cleanTag = cleanClanTag(tag);
    if (!cleanName.trim()) return { ok: false, error: "NAME" };
    if (!cleanTag.trim()) return { ok: false, error: "TAG" };
    if (Array.from(cleanTag.trim()).length > CLAN_TAG_CREATE_MAX) return { ok: false, error: "TAG_LONG" };
    const cleanTagNorm = clanTagKey(cleanTag);
    const clash = db.prepare("SELECT 1 FROM clans WHERE tag_norm = ?").get(cleanTagNorm);
    if (clash) return { ok: false, error: "TAKEN" };
    // Frais de fondation façon DO : 300 000 crédits.
    const paid = adjustCredits(uid, -CLAN_CREATE_COST);
    if (!paid.ok) return { ok: false, error: "NOCASH" };
    const id = uuid();
    const now = Date.now();
    db.prepare("INSERT INTO clans (id, name, tag, tag_norm, leader_id, description, open, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)").run(id, cleanName, cleanTag, cleanTagNorm, uid, cleanClanDesc(description), now);
    db.prepare("INSERT INTO clan_members (clan_id, user_id, role, joined_at) VALUES (?, ?, 'leader', ?)").run(id, uid, now);
    clanRanks(id);
    addClanLog(id, `Clan fondé par ${pseudoOf(uid)}.`);
    // Une création annule les candidatures envoyées en attente.
    try { db.prepare("DELETE FROM clan_applications WHERE user_id = ?").run(uid); } catch {}
    return { ok: true, clan: getMyClan(uid) };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Noyau de départ (quitter / kick / suppression admin) : succession ou
// dissolution. Retourne { dissolved, clanId, affected: [userId] }.
function clanLeaveCore(uid) {
  const clanId = clanIdOfUser(uid);
  if (!clanId) return { dissolved: false, clanId: null, affected: [] };
  let affected = [];
  try {
    affected = db.prepare("SELECT user_id FROM clan_members WHERE clan_id = ? AND user_id != ?").all(clanId, uid).map((r) => String(r.user_id));
  } catch {}
  const leaverPseudo = pseudoOf(uid);
  db.prepare("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?").run(clanId, uid);
  try { db.prepare("DELETE FROM clan_applications WHERE user_id = ?").run(uid); } catch {}
  const rest = (() => {
    try { return db.prepare("SELECT user_id, role, joined_at FROM clan_members WHERE clan_id = ? ORDER BY joined_at").all(clanId); } catch { return []; }
  })();
  if (!rest.length) {
    refundClanBank(clanId, uid);
    try { db.prepare("DELETE FROM clan_bank_log WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clan_announcements WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clans WHERE id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clan_applications WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clan_ranks WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clan_diplo WHERE from_clan = ? OR to_clan = ?").run(clanId, clanId); } catch {}
    try { db.prepare("DELETE FROM clan_log WHERE clan_id = ?").run(clanId); } catch {}
    return { dissolved: true, clanId, affected: [] };
  }
  addClanLog(clanId, `${leaverPseudo} a quitté le clan.`);
  try {
    const clan = db.prepare("SELECT leader_id FROM clans WHERE id = ?").get(clanId);
    if (clan && String(clan.leader_id) === String(uid)) {
      const successor = rest.find((m) => String(m.role) === "officer") || rest[0];
      const sid = String(successor.user_id);
      db.prepare("UPDATE clan_members SET role = 'leader' WHERE clan_id = ? AND user_id = ?").run(clanId, sid);
      db.prepare("UPDATE clans SET leader_id = ? WHERE id = ?").run(sid, clanId);
      addClanLog(clanId, `${pseudoOf(sid)} devient chef du clan.`);
    }
  } catch {}
  return { dissolved: false, clanId, affected };
}

export function leaveClan(userId) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    if (!uid || !clanIdOfUser(uid)) return { ok: false, error: "NONE" };
    return { ok: true, ...clanLeaveCore(uid) };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Candidature gratuite : c'est le joueur qui postule (plus d'invitations).
// Recrutement fermé = refus.
// Erreurs : AUTH, INCLAN (déjà en clan), NONE (clan inconnu),
// CLOSED, APPLIED (déjà postulée), FULL (clan plein).
export function applyToClan(userId, tag) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    if (!uid) return { ok: false, error: "AUTH" };
    if (clanIdOfUser(uid)) return { ok: false, error: "INCLAN" };
    const clan = db.prepare("SELECT * FROM clans WHERE tag_norm = ?").get(clanTagKey(tag));
    if (!clan) return { ok: false, error: "NONE" };
    if (Number(clan.open ?? 1) === 0) return { ok: false, error: "CLOSED" };
    const count = (() => {
      try { return Number(db.prepare("SELECT COUNT(*) AS n FROM clan_members WHERE clan_id = ?").get(String(clan.id))?.n) || 0; } catch { return 0; }
    })();
    if (count >= CLAN_MAX_MEMBERS) return { ok: false, error: "FULL" };
    const dup = (() => {
      try { return !!db.prepare("SELECT 1 FROM clan_applications WHERE clan_id = ? AND user_id = ?").get(String(clan.id), uid); } catch { return false; }
    })();
    if (dup) return { ok: false, error: "APPLIED" };
    db.prepare("INSERT INTO clan_applications (clan_id, user_id, created_at) VALUES (?, ?, ?)").run(String(clan.id), uid, Date.now());
    return { ok: true, clan: { id: String(clan.id), name: String(clan.name || "Clan").slice(0, CLAN_NAME_MAX), tag: String(clan.tag || "").slice(0, CLAN_TAG_MAX) } };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Retrait d'une candidature par le candidat lui-même.
export function cancelApplication(userId, tag) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    if (!uid) return { ok: false };
    const clan = db.prepare("SELECT id FROM clans WHERE tag_norm = ?").get(clanTagKey(tag));
    if (!clan) {
      try { db.prepare("DELETE FROM clan_applications WHERE user_id = ?").run(uid); } catch {}
      return { ok: true };
    }
    db.prepare("DELETE FROM clan_applications WHERE clan_id = ? AND user_id = ?").run(String(clan.id), uid);
    return { ok: true };
  } catch { return { ok: false }; }
}

// Accepter une candidature (droit candidatures) : le postulant rejoint,
// ses autres candidatures sont purgées.
export function acceptClanApplication(actorId, pseudo) {
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!clanRightsOf(uid, clanId).apps) return { ok: false, error: "RIGHTS" };
    const target = findUserByPseudo(pseudo);
    if (!target) return { ok: false, error: "NOT_FOUND" };
    if (clanIdOfUser(target.id)) {
      try { db.prepare("DELETE FROM clan_applications WHERE clan_id = ? AND user_id = ?").run(clanId, target.id); } catch {}
      return { ok: false, error: "INCLAN" };
    }
    const app = (() => {
      try { return db.prepare("SELECT 1 FROM clan_applications WHERE clan_id = ? AND user_id = ?").get(clanId, target.id); } catch { return null; }
    })();
    if (!app) return { ok: false, error: "NONE" };
    const count = (() => {
      try { return Number(db.prepare("SELECT COUNT(*) AS n FROM clan_members WHERE clan_id = ?").get(clanId)?.n) || 0; } catch { return 0; }
    })();
    if (count >= CLAN_MAX_MEMBERS) return { ok: false, error: "FULL" };
    db.prepare("INSERT INTO clan_members (clan_id, user_id, role, joined_at) VALUES (?, ?, 'member', ?)").run(clanId, target.id, Date.now());
    try { db.prepare("DELETE FROM clan_applications WHERE user_id = ?").run(target.id); } catch {}
    addClanLog(clanId, `${target.pseudo} a rejoint le clan.`);
    return { ok: true, member: target, clanId };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Refuser une candidature (droit candidatures).
export function declineClanApplication(actorId, pseudo) {
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!clanRightsOf(uid, clanId).apps) return { ok: false, error: "RIGHTS" };
    const target = findUserByPseudo(pseudo);
    if (!target) return { ok: false, error: "NOT_FOUND" };
    db.prepare("DELETE FROM clan_applications WHERE clan_id = ? AND user_id = ?").run(clanId, target.id);
    return { ok: true, member: target, clanId };
  } catch { return { ok: false, error: "SERVER" }; }
}

export function kickClanMember(actorId, pseudo) {
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    const rights = clanRightsOf(uid, clanId);
    if (!rights.kick) return { ok: false, error: "RIGHTS" };
    const target = findUserByPseudo(pseudo);
    if (!target) return { ok: false, error: "NOT_FOUND" };
    if (target.id === uid) return { ok: false, error: "SELF" };
    const targetRole = clanRoleOf(target.id, clanId);
    if (!targetRole) return { ok: false, error: "NOMEMBER" };
    if (targetRole === "leader" || target.id === String(db.prepare("SELECT leader_id FROM clans WHERE id = ?").get(clanId)?.leader_id || "")) {
      return { ok: false, error: "RIGHTS" };
    }
    // Non-chef : seulement les simples membres (rang Membre de base).
    if (!rights.isLeader && targetRole !== "member") return { ok: false, error: "RIGHTS" };
    db.prepare("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?").run(clanId, target.id);
    addClanLog(clanId, `${target.pseudo} a été exclu du clan.`);
    return { ok: true, kicked: target, clanId };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Attribution d'un rang (chef uniquement, jamais Chef : voir transfert).
export function assignClanRank(actorId, pseudo, rankName) {
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!isClanLeader(uid, clanId)) return { ok: false, error: "RIGHTS" };
    const target = findUserByPseudo(pseudo);
    if (!target) return { ok: false, error: "NOT_FOUND" };
    if (target.id === uid) return { ok: false, error: "SELF" };
    if (!clanRoleOf(target.id, clanId)) return { ok: false, error: "NOMEMBER" };
    const clean = cleanRankName(rankName);
    const rank = clanRanks(clanId).find((x) => x.name.toLowerCase() === clean.toLowerCase());
    if (!rank) return { ok: false, error: "RANK" };
    if (rank.builtin === "leader") return { ok: false, error: "RIGHTS" };
    db.prepare("UPDATE clan_members SET role = ? WHERE clan_id = ? AND user_id = ?").run(rank.name, clanId, target.id);
    addClanLog(clanId, `${target.pseudo} devient ${rank.name}.`);
    return { ok: true, member: target, clanId, rank: rank.name };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Gestion des rangs (chef uniquement) : create | rename | delete | rights.
export function manageClanRank(actorId, action, name, newName, rights) {
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!isClanLeader(uid, clanId)) return { ok: false, error: "RIGHTS" };
    const clean = cleanRankName(name);
    if (!CLAN_RANK_NAME_RE.test(clean)) return { ok: false, error: "NAME" };
    const ranks = clanRanks(clanId);
    const rank = ranks.find((x) => x.name.toLowerCase() === clean.toLowerCase());
    if (action === "create") {
      if (rank) return { ok: false, error: "TAKEN" };
      if (["chef", "officier", "membre", "leader", "officer", "member"].includes(clean.toLowerCase())) return { ok: false, error: "RESERVED" };
      db.prepare("INSERT INTO clan_ranks (clan_id, id, name, rights, builtin, created_at) VALUES (?, ?, ?, 0, '', ?)").run(clanId, `r_${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, clean, Date.now());
      addClanLog(clanId, `Rang ${clean} créé.`);
      return { ok: true, clanId };
    }
    if (!rank) return { ok: false, error: "RANK" };
    if (rank.builtin === "leader") return { ok: false, error: "RIGHTS" };
    if (action === "rights") {
      const bits = Math.max(0, Math.min(CLAN_RIGHTS_ALL, Math.floor(Number(rights) || 0)));
      db.prepare("UPDATE clan_ranks SET rights = ? WHERE clan_id = ? AND name = ?").run(bits, clanId, rank.name);
      return { ok: true, clanId };
    }
    if (action === "rename") {
      const next = cleanRankName(newName);
      if (!CLAN_RANK_NAME_RE.test(next)) return { ok: false, error: "NAME" };
      if (ranks.some((x) => x.name.toLowerCase() === next.toLowerCase())) return { ok: false, error: "TAKEN" };
      if (rank.builtin !== "" && ["chef", "officier", "membre"].includes(next.toLowerCase())) return { ok: false, error: "RESERVED" };
      db.prepare("UPDATE clan_ranks SET name = ? WHERE clan_id = ? AND name = ?").run(next, clanId, rank.name);
      db.prepare("UPDATE clan_members SET role = ? WHERE clan_id = ? AND role = ?").run(next, clanId, rank.name);
      return { ok: true, clanId };
    }
    if (action === "delete") {
      if (rank.builtin !== "") return { ok: false, error: "RIGHTS" };
      db.prepare("DELETE FROM clan_ranks WHERE clan_id = ? AND name = ?").run(clanId, rank.name);
      db.prepare("UPDATE clan_members SET role = 'member' WHERE clan_id = ? AND role = ?").run(clanId, rank.name);
      addClanLog(clanId, `Rang ${rank.name} supprimé.`);
      return { ok: true, clanId };
    }
    return { ok: false, error: "ACTION" };
  } catch { return { ok: false, error: "SERVER" }; }
}

export function setClanDescription(userId, description) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!clanRightsOf(uid, clanId).edit) return { ok: false, error: "RIGHTS" };
    db.prepare("UPDATE clans SET description = ? WHERE id = ?").run(cleanClanDesc(description), clanId);
    return { ok: true, clanId };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Renommage du tag (field "tag") ou du nom (field "name") : chef uniquement,
// 1 fois par 24 h pour chacun. Un changement de tag prévient les modules
// qui indexent par tag (bases de combat, sessions WS) via onClanTagRenamed.
const clanTagRenameHooks = new Set();
export function onClanTagRenamed(fn) {
  if (typeof fn === "function") clanTagRenameHooks.add(fn);
}
export function renameClan(userId, field, value) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    const row = db.prepare("SELECT * FROM clans WHERE id = ?").get(clanId);
    if (!row) return { ok: false, error: "NOCLAN" };
    if (String(row.leader_id) !== uid) return { ok: false, error: "RIGHTS" };
    const now = Date.now();
    if (field === "tag") {
      const last = Math.max(0, Number(row.tag_changed_at) || 0);
      if (last && now - last < CLAN_RENAME_COOLDOWN_MS) return { ok: false, error: "COOLDOWN", until: last + CLAN_RENAME_COOLDOWN_MS };
      const newTag = cleanClanTag(value).trim();
      if (!newTag) return { ok: false, error: "TAG" };
      if (Array.from(newTag).length > CLAN_TAG_CREATE_MAX) return { ok: false, error: "TAG_LONG" };
      const oldTag = String(row.tag || "");
      if (newTag === oldTag) return { ok: false, error: "SAME" };
      const norm = clanTagKey(newTag);
      const clash = db.prepare("SELECT 1 FROM clans WHERE tag_norm = ? AND id != ?").get(norm, clanId);
      if (clash) return { ok: false, error: "TAKEN" };
      db.prepare("UPDATE clans SET tag = ?, tag_norm = ?, tag_changed_at = ? WHERE id = ?").run(newTag, norm, now, clanId);
      addClanLog(clanId, `Tag changé par ${pseudoOf(uid)} : [${oldTag}] → [${newTag}].`);
      // Clans en relation (toutes diplos) : à prévenir pour leurs listes de tags.
      let partners = [];
      try {
        partners = db.prepare("SELECT c.tag AS tag FROM clan_diplo d JOIN clans c ON c.id = CASE WHEN d.from_clan = ? THEN d.to_clan ELSE d.from_clan END WHERE d.from_clan = ? OR d.to_clan = ?")
          .all(clanId, clanId, clanId).map((r) => String(r.tag || "")).filter(Boolean);
      } catch {}
      for (const fn of clanTagRenameHooks) { try { fn(oldTag, newTag, clanId, partners); } catch {} }
      return { ok: true, clanId, oldTag, tag: newTag };
    }
    if (field === "name") {
      const last = Math.max(0, Number(row.name_changed_at) || 0);
      if (last && now - last < CLAN_RENAME_COOLDOWN_MS) return { ok: false, error: "COOLDOWN", until: last + CLAN_RENAME_COOLDOWN_MS };
      const newName = cleanClanName(value).replace(/\s+/g, " ").trim();
      if (!newName) return { ok: false, error: "NAME" };
      if (newName === String(row.name || "")) return { ok: false, error: "SAME" };
      db.prepare("UPDATE clans SET name = ?, name_changed_at = ? WHERE id = ?").run(newName, now, clanId);
      addClanLog(clanId, `Nom changé par ${pseudoOf(uid)} : ${String(row.name || "")} → ${newName}.`);
      return { ok: true, clanId, name: newName };
    }
    return { ok: false, error: "FIELD" };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Recrutement ouvert / fermé (droit édition) : fermé = plus de candidatures.
export function setClanOpen(userId, open) {
  try {
    initAccountDb();
    const uid = String(userId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!clanRightsOf(uid, clanId).edit) return { ok: false, error: "RIGHTS" };
    db.prepare("UPDATE clans SET open = ? WHERE id = ?").run(open === true ? 1 : 0, clanId);
    addClanLog(clanId, open === true ? "Recrutement ouvert." : "Recrutement fermé.");
    return { ok: true, clanId, open: open === true };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Transfert de chefferie (chef uniquement).
export function transferClanLeadership(actorId, pseudo) {
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!isClanLeader(uid, clanId)) return { ok: false, error: "RIGHTS" };
    const target = findUserByPseudo(pseudo);
    if (!target) return { ok: false, error: "NOT_FOUND" };
    if (target.id === uid) return { ok: false, error: "SELF" };
    if (!clanRoleOf(target.id, clanId)) return { ok: false, error: "NOMEMBER" };
    db.prepare("UPDATE clan_members SET role = 'member' WHERE clan_id = ? AND user_id = ?").run(clanId, uid);
    db.prepare("UPDATE clan_members SET role = 'leader' WHERE clan_id = ? AND user_id = ?").run(clanId, target.id);
    db.prepare("UPDATE clans SET leader_id = ? WHERE id = ?").run(target.id, clanId);
    addClanLog(clanId, `${target.pseudo} devient chef du clan.`);
    return { ok: true, member: target, clanId };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Dissolution par le chef (même avec des membres).
export function dissolveClan(actorId) {
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!isClanLeader(uid, clanId)) return { ok: false, error: "RIGHTS" };
    let affected = [];
    try { affected = db.prepare("SELECT user_id FROM clan_members WHERE clan_id = ? AND user_id != ?").all(clanId, uid).map((r) => String(r.user_id)); } catch {}
    const refunded = refundClanBank(clanId, uid);
    try { db.prepare("DELETE FROM clan_bank_log WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clan_announcements WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clan_members WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clan_applications WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clan_ranks WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clan_diplo WHERE from_clan = ? OR to_clan = ?").run(clanId, clanId); } catch {}
    try { db.prepare("DELETE FROM clan_log WHERE clan_id = ?").run(clanId); } catch {}
    try { db.prepare("DELETE FROM clans WHERE id = ?").run(clanId); } catch {}
    invalidateClanRanking();
    return { ok: true, clanId, affected, refunded };
  } catch { return { ok: false, error: "SERVER" }; }
}

// --- Diplomatie façon DO : alliance / NAP (proposition + acceptation),
// guerre (déclaration unilatérale immédiate, 100 jours max, score de
// kills). Fin de guerre sur demande acceptée ou expiration.
const DIPLO_KINDS = new Set(["alliance", "nap", "war"]);
export const DIPLO_LABEL = Object.freeze({ alliance: "Alliance", nap: "NAP", war: "Guerre" });

function purgeExpiredWars() {
  try { db.prepare("DELETE FROM clan_diplo WHERE kind = 'war' AND status = 'active' AND ends_at IS NOT NULL AND ends_at <= ?").run(Date.now()); } catch {}
}

function clanTagById(clanId) {
  try {
    const row = db.prepare("SELECT tag FROM clans WHERE id = ?").get(String(clanId || ""));
    return row ? String(row.tag || "").slice(0, CLAN_TAG_MAX) : "?";
  } catch { return "?"; }
}

export function diploBetween(a, b) {
  try {
    initAccountDb();
    purgeExpiredWars();
    return db.prepare("SELECT * FROM clan_diplo WHERE (from_clan = ? AND to_clan = ?) OR (from_clan = ? AND to_clan = ?) ORDER BY created_at DESC").all(String(a), String(b), String(b), String(a));
  } catch { return []; }
}

// Relations d'un clan : { active: [...], incoming: [...], outgoing: [...] }.
// active: { id, kind, status, otherId, otherTag, otherName, otherMembers,
//   killsMine, killsTheirs, endsAt, daysLeft, mine (suis-je l'initiateur) }.
export function getClanRelations(userId) {
  try {
    initAccountDb();
    const clanId = clanIdOfUser(String(userId || ""));
    if (!clanId) return { ok: false, error: "NOCLAN" };
    purgeExpiredWars();
    const rows = db.prepare("SELECT * FROM clan_diplo WHERE from_clan = ? OR to_clan = ? ORDER BY created_at DESC LIMIT 100").all(clanId, clanId);
    const info = new Map();
    const describe = (cid) => {
      if (info.has(cid)) return info.get(cid);
      let d = { tag: "?", name: "Clan", members: 0 };
      try {
        const c = db.prepare("SELECT tag, name FROM clans WHERE id = ?").get(cid);
        const n = db.prepare("SELECT COUNT(*) AS n FROM clan_members WHERE clan_id = ?").get(cid)?.n;
        if (c) d = { tag: String(c.tag || "?").slice(0, CLAN_TAG_MAX), name: String(c.name || "Clan").slice(0, CLAN_NAME_MAX), members: Math.max(0, Number(n) || 0) };
      } catch {}
      info.set(cid, d);
      return d;
    };
    const active = [], incoming = [], outgoing = [];
    for (const r of rows) {
      const mine = String(r.from_clan) === String(clanId);
      const otherId = mine ? String(r.to_clan) : String(r.from_clan);
      const other = describe(otherId);
      const killsMine = mine ? Number(r.kills_from) || 0 : Number(r.kills_to) || 0;
      const killsTheirs = mine ? Number(r.kills_to) || 0 : Number(r.kills_from) || 0;
      const entry = {
        id: String(r.id), kind: String(r.kind), status: String(r.status),
        otherId, otherTag: other.tag, otherName: other.name, otherMembers: other.members,
        killsMine, killsTheirs, mine,
        endsAt: r.ends_at != null ? Number(r.ends_at) : null,
        daysLeft: r.ends_at != null ? Math.max(0, Math.ceil((Number(r.ends_at) - Date.now()) / 86400_000)) : null,
      };
      if (String(r.status) === "active") active.push(entry);
      else if (mine) outgoing.push(entry);
      else incoming.push(entry);
    }
    return { ok: true, active, incoming, outgoing };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Proposer alliance/NAP (pending) ou déclarer la guerre (active aussitôt).
export function proposeDiplo(actorId, tag, kind) {
  try {
    initAccountDb();
    const k = String(kind || "").toLowerCase();
    if (!DIPLO_KINDS.has(k)) return { ok: false, error: "KIND" };
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!clanRightsOf(uid, clanId).diplo) return { ok: false, error: "RIGHTS" };
    const target = db.prepare("SELECT * FROM clans WHERE tag_norm = ?").get(clanTagKey(tag));
    if (!target) return { ok: false, error: "NONE" };
    if (String(target.id) === String(clanId)) return { ok: false, error: "SELF" };
    if (diploBetween(clanId, String(target.id)).length) return { ok: false, error: "EXISTS" };
    const now = Date.now();
    const id = uuid();
    const myTag = clanTagById(clanId), theirTag = String(target.tag || "").slice(0, CLAN_TAG_MAX);
    if (k === "war") {
      db.prepare("INSERT INTO clan_diplo (id, from_clan, to_clan, kind, status, kills_from, kills_to, created_at, ends_at) VALUES (?, ?, ?, 'war', 'active', 0, 0, ?, ?)").run(id, clanId, String(target.id), now, now + CLAN_WAR_MAX_MS);
      addClanLog(clanId, `Guerre déclarée à [${theirTag}].`);
      addClanLog(String(target.id), `[${myTag}] nous a déclaré la guerre.`);
      return { ok: true, war: true, rel: { id, kind: "war", otherTag: theirTag } };
    }
    db.prepare("INSERT INTO clan_diplo (id, from_clan, to_clan, kind, status, kills_from, kills_to, created_at, ends_at) VALUES (?, ?, ?, ?, 'pending', 0, 0, ?, NULL)").run(id, clanId, String(target.id), k, now);
    addClanLog(clanId, `${DIPLO_LABEL[k]} proposée à [${theirTag}].`);
    return { ok: true, rel: { id, kind: k, otherTag: theirTag } };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Répondre à une proposition reçue (ou à une demande de fin de guerre).
export function respondDiplo(actorId, relId, accept) {
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!clanRightsOf(uid, clanId).diplo) return { ok: false, error: "RIGHTS" };
    const rel = db.prepare("SELECT * FROM clan_diplo WHERE id = ?").get(String(relId || ""));
    if (!rel || String(rel.status) !== "pending" || String(rel.to_clan) !== String(clanId)) return { ok: false, error: "NONE" };
    const otherId = String(rel.from_clan);
    const myTag = clanTagById(clanId), theirTag = clanTagById(otherId);
    if (accept !== true) {
      db.prepare("DELETE FROM clan_diplo WHERE id = ?").run(String(rel.id));
      addClanLog(clanId, `${DIPLO_LABEL[String(rel.kind)] || "Proposition"} de [${theirTag}] refusée.`);
      return { ok: true, declined: true };
    }
    if (String(rel.kind) === "war") {
      // Demande de fin de guerre acceptée : la guerre se termine.
      db.prepare("DELETE FROM clan_diplo WHERE kind = 'war' AND ((from_clan = ? AND to_clan = ?) OR (from_clan = ? AND to_clan = ?))").run(clanId, otherId, otherId, clanId);
      addClanLog(clanId, `Guerre contre [${theirTag}] terminée.`);
      addClanLog(otherId, `Guerre contre [${myTag}] terminée.`);
      return { ok: true, ended: true };
    }
    db.prepare("UPDATE clan_diplo SET status = 'active' WHERE id = ?").run(String(rel.id));
    addClanLog(clanId, `${DIPLO_LABEL[String(rel.kind)]} conclue avec [${theirTag}].`);
    addClanLog(otherId, `${DIPLO_LABEL[String(rel.kind)]} conclue avec [${myTag}].`);
    return { ok: true };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Rompre alliance/NAP aussitôt ; guerre : DEMANDE de paix uniquement.
// Cliquer "Paix" ne termine JAMAIS la guerre : ça crée une demande
// (pending) que l'autre clan doit accepter via respondDiplo. Même si les
// deux clans demandent, la guerre continue jusqu'à acceptation explicite.
export function endDiplo(actorId, relId) {
  try {
    initAccountDb();
    const uid = String(actorId || "");
    const clanId = clanIdOfUser(uid);
    if (!clanId) return { ok: false, error: "NOCLAN" };
    if (!clanRightsOf(uid, clanId).diplo) return { ok: false, error: "RIGHTS" };
    const rel = db.prepare("SELECT * FROM clan_diplo WHERE id = ?").get(String(relId || ""));
    if (!rel) return { ok: false, error: "NONE" };
    const mine = String(rel.from_clan) === String(clanId) || String(rel.to_clan) === String(clanId);
    if (!mine) return { ok: false, error: "NONE" };
    const otherId = String(rel.from_clan) === String(clanId) ? String(rel.to_clan) : String(rel.from_clan);
    const myTag = clanTagById(clanId), theirTag = clanTagById(otherId);
    if (String(rel.kind) !== "war") {
      if (String(rel.status) !== "active") {
        db.prepare("DELETE FROM clan_diplo WHERE id = ?").run(String(rel.id));
        return { ok: true, retracted: true };
      }
      db.prepare("DELETE FROM clan_diplo WHERE id = ?").run(String(rel.id));
      addClanLog(clanId, `${DIPLO_LABEL[String(rel.kind)]} avec [${theirTag}] rompue.`);
      addClanLog(otherId, `${DIPLO_LABEL[String(rel.kind)]} avec [${myTag}] rompue.`);
      return { ok: true, ended: true };
    }
    if (String(rel.status) !== "active") {
      // Retrait de ma propre demande de fin de guerre en attente.
      if (String(rel.kind) === "war" && String(rel.status) === "pending" && String(rel.from_clan) === String(clanId)) {
        db.prepare("DELETE FROM clan_diplo WHERE id = ?").run(String(rel.id));
        return { ok: true, retracted: true };
      }
      return { ok: false, error: "NONE" };
    }
    // Ne JAMAIS terminer la guerre ici : même si l'autre clan a déjà
    // demandé la paix, il faut passer par Accepter (respondDiplo).
    const myReq = db.prepare("SELECT id FROM clan_diplo WHERE kind = 'war' AND status = 'pending' AND from_clan = ? AND to_clan = ?").get(clanId, otherId);
    if (myReq) return { ok: true, requested: true };
    db.prepare("INSERT INTO clan_diplo (id, from_clan, to_clan, kind, status, kills_from, kills_to, created_at, ends_at) VALUES (?, ?, ?, 'war', 'pending', 0, 0, ?, NULL)").run(uuid(), clanId, otherId, Date.now());
    addClanLog(clanId, `Fin de guerre proposée à [${theirTag}].`);
    return { ok: true, requested: true };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Score de guerre : +1 kill au camp du tueur (PvP, appelé par MULTI_SERVER).
export function recordClanWarKill(attUid, vicUid) {
  try {
    initAccountDb();
    const a = clanIdOfUser(String(attUid || ""));
    const b = clanIdOfUser(String(vicUid || ""));
    if (!a || !b || a === b) return null;
    purgeExpiredWars();
    const war = db.prepare("SELECT * FROM clan_diplo WHERE kind = 'war' AND status = 'active' AND ((from_clan = ? AND to_clan = ?) OR (from_clan = ? AND to_clan = ?))").get(a, b, b, a);
    if (!war) return null;
    if (String(war.from_clan) === String(a)) db.prepare("UPDATE clan_diplo SET kills_from = kills_from + 1 WHERE id = ?").run(String(war.id));
    else db.prepare("UPDATE clan_diplo SET kills_to = kills_to + 1 WHERE id = ?").run(String(war.id));
    return { ok: true };
  } catch { return null; }
}

// Ids des comptes membres d'un clan (notifs live + chat).
export function clanMemberUserIds(clanId) {
  try {
    initAccountDb();
    if (!clanId) return [];
    return db.prepare("SELECT user_id FROM clan_members WHERE clan_id = ?").all(String(clanId)).map((r) => String(r.user_id));
  } catch { return []; }
}

// WS multi : verifie un token de compte hors HTTP (hello).
// Retourne { id, pseudo } ou null (invite / token mort).
export function getAccountGameplayData(accountId, previous = null) {
  initAccountDb();
  // Le poll WS reste a une seconde. Une revision inchangee ne justifie pas
  // de relire et parser le JSON complet de l'inventaire a chaque passage.
  if (previous && String(previous.id) === String(accountId)) {
    const uid = String(accountId);
    // Gains NPC en attente : la version en memoire fait foi, sans forcer
    // l'ecriture ni reparser le compte complet apres chaque kill.
    const pending = npcAccounts.get(uid);
    if (pending?.dirtySince) {
      if (pending.revision === Number(previous.revision)) return previous;
      if (Number(previous.revision) >= pending.base) return withNpcRewards(previous, pending);
    }
    const current = rawDb.prepare("SELECT revision FROM users WHERE id = ?").get(uid);
    if (!current) return null;
    if (Number(current.revision) === Number(previous.revision)) return previous;
    const cached = npcAccounts.get(uid);
    if (cached && !cached.dirtySince && cached.dbRevision === Number(current.revision)
      && Number(previous.revision) >= cached.base) return withNpcRewards(previous, cached);
  }
  const row = db.prepare("SELECT data, faction, revision FROM users WHERE id = ?").get(String(accountId));
  if (!row) return null;
  try {
    const data = JSON.parse(row.data || "{}");
    if (!Array.isArray(data.hangars) || !data.hangars.length) {
      data.hangars = [{ id: "starter", shipId: "PhoenixBleu", active: true, activeConfig: 1,
        fit: { lasers: [], gens: [], extras: [], shipMods: [] } }];
    }
    // Profil de combat : les modules équipés suffisent (lecture seule).
    if (!data.inventory || typeof data.inventory !== "object") data.inventory = {};
    data.inventory.shipModules = mountedShipModules(accountId, data);
    return { ...data, faction: row.faction, revision: row.revision };
  } catch { return null; }
}

export function verifyWsToken(token) {
  try {
    const t = String(token || "").slice(0, 128);
    if (!t) return null;
    initAccountDb();
    const s = findSession(t);
    if (!s || Number(s.expires_at) < Date.now()) {
      if (s) { try { db.prepare("DELETE FROM sessions WHERE token = ?").run(s.token); } catch {} }
      return null;
    }
    const u = db.prepare("SELECT id, pseudo FROM users WHERE id = ?").get(s.user_id);
    if (!u) return null;
    return { id: String(u.id), pseudo: String(u.pseudo || "Pilote").slice(0, 20) };
  } catch { return null; }
}

// Liste de modules jamais lue pendant la requête (connexion, /api/me...) :
// le JSON stocké en table est recopié tel quel, sans parser puis
// resérialiser des milliers de modules.
function accountResponseJson(obj) {
  const inventory = obj?.user?.inventory;
  const desc = inventory && typeof inventory === "object" ? Object.getOwnPropertyDescriptor(inventory, "shipModules") : null;
  if (!desc?.get || !obj.user.id) return JSON.stringify(obj);
  const marker = `__orbit_modules_${randomBytes(6).toString("hex")}__`;
  Object.defineProperty(inventory, "shipModules", { value: marker, writable: true, enumerable: true, configurable: true });
  try {
    const text = JSON.stringify(obj);
    const rows = loadShipModuleRows(obj.user.id);
    return text.replace(`"${marker}"`, () => `[${rows.map((row) => row.data).join(",")}]`);
  } finally { Object.defineProperty(inventory, "shipModules", desc); }
}

function json(res, code, obj) {
  const body = accountResponseJson(withAccountModules(res, obj));
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(body);
  return true;
}

function readBody(req, res, onDone) {
  let size = 0;
  const chunks = [];
  req.on("data", (c) => {
    size += c.length;
    if (size > BODY_LIMIT) {
      try { json(res, 413, { ok: false, error: "Requete trop volumineuse." }); } catch {}
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on("end", () => {
    if (res.writableEnded) return;
    // Meme contrat qu'avant : toute exception (parse OU onDone) -> 400.
    const parse = (buf) => {
      try {
        onDone(JSON.parse(buf.toString("utf8") || "{}"));
      } catch {
        try { json(res, 400, { ok: false, error: "JSON invalide." }); } catch {}
      }
    };
    // Sauvegardes compressees par le client (CompressionStream) : ~10x moins
    // d'octets. Decompression asynchrone (pool libuv), bornee comme le corps.
    if (String(req.headers["content-encoding"] || "").toLowerCase() === "gzip") {
      gunzip(Buffer.concat(chunks), { maxOutputLength: BODY_LIMIT }, (err, buf) => {
        if (err) return json(res, err.code === "ERR_BUFFER_TOO_LARGE" ? 413 : 400, { ok: false, error: "JSON invalide." });
        parse(buf);
      });
      return;
    }
    parse(Buffer.concat(chunks));
  });
}

// POST /api/register { pseudo, email, password, faction, migrate? }
async function handleRegister(body, res) {
  const pseudo = String(body?.pseudo || "").trim();
  const email = String(body?.email || "").trim().toLowerCase();
  const password = String(body?.password || "");
  const faction = norm(body?.faction);
  if (!pseudo || !email || !password) return json(res, 400, { ok: false, error: "Champs manquants." });
  if (pseudo.length > 64) return json(res, 400, { ok: false, error: "Pseudo trop long (64 max)." });
  if (!FACTIONS.has(faction)) return json(res, 400, { ok: false, error: "Choisis une firme valide." });
  if (!EMAIL_RE.test(email)) return json(res, 400, { ok: false, error: "Adresse email invalide." });
  if (password.length < 10) return json(res, 400, { ok: false, error: "Mot de passe trop court (10 caractères minimum)." });
  const keyP = norm(pseudo), keyE = norm(email);
  const clash = db.prepare("SELECT id FROM users WHERE pseudo = ? OR email = ?").get(pseudo, keyE) || loginNameTaken(pseudo);
  if (clash) return json(res, 409, { ok: false, error: "Pseudo ou email déjà utilisé." });
  const elsewhere = await peerTaken({ pseudo, login: pseudo, email: keyE });
  if (elsewhere.pseudo || elsewhere.login || elsewhere.email) {
    return json(res, 409, { ok: false, error: "Pseudo ou email déjà utilisé sur l'autre serveur. Si c'est ton compte, connecte-toi simplement avec." });
  }

  const id = uuid();
  const now = Date.now();
  let data = {};
  let revision = 1;
  // Serveur 2 et suivants : tout le monde part de zéro, aucun import.
  const migrate = SERVER_ID > 1 ? null : body?.migrate;
  if (migrate && typeof migrate === "object" && !Array.isArray(migrate)) {
    // Import unique de la progression locale : meme pseudo/email + mot de
    // passe prouve (verifie contre le hash local).
    if (norm(migrate.pseudo) !== keyP || norm(migrate.email) !== keyE) {
      return json(res, 400, { ok: false, error: "Migration incoherente (pseudo/email)." });
    }
    if (!await verifyPassword(migrate.password, password)) {
      return json(res, 403, { ok: false, error: "Migration refusee (mot de passe)." });
    }
    try { data = JSON.parse(JSON.stringify(migrate)); } catch { data = {}; }
    revision = Math.max(1, Math.floor(Number(data.revision) || 1));
  }
  // Dotation uniquement pour une creation neuve. Une migration conserve
  // strictement le solde et le marqueur du compte local importe.
  if (!(migrate && typeof migrate === "object" && !Array.isArray(migrate))) {
    data.credits = STARTER_CREDITS;
    data._starterCreditsGiven = true;
  }
  data.id = id;
  data.pseudo = pseudo;
  data.email = email;
  data.faction = faction;
  if (!(migrate && typeof migrate === "object" && !Array.isArray(migrate))) giveStarterEquipment(data);
  data.password = await hashPassword(password);
  data.createdAt = data.createdAt || now;
  data.updatedAt = now;
  data.revision = revision;
  if (!data.schemaVersion) data.schemaVersion = 4;
  try {
    db.prepare("INSERT INTO users (id, pseudo, pseudo_norm, login_name, login_norm, email, faction, password_hash, data, revision, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, pseudo, keyP, pseudo, keyP, keyE, faction, data.password, accountDataJson(data, id), revision, now, now);
  } catch {
    return json(res, 409, { ok: false, error: "Pseudo ou email déjà utilisé." });
  }
  const publicUser = rowToPublic({ id, pseudo, email, faction, data: accountDataJson(data, id) });
  // Les domaines .test sont réservés aux tests automatisés locaux. En
  // production, aucun compte réel ne reçoit de session avant confirmation.
  if (testEmailBypass(email)) {
    db.prepare("UPDATE users SET email_verified_at = ? WHERE id = ?").run(now, id);
    const token = newSession(id);
    return json(res, 200, { ok: true, token, user: publicUser, testEmailBypass: true });
  }
  if (!emailServiceReady()) {
    db.prepare("DELETE FROM users WHERE id = ?").run(id);
    return json(res, 503, { ok: false, error: "Le service email n'est pas configuré. Inscription temporairement indisponible." });
  }
  const verification = issueAccountToken(id, "verify", VERIFY_TTL_MS);
  try {
    await sendVerificationEmail({ id, pseudo, email }, verification);
  } catch {
    db.prepare("DELETE FROM account_auth_tokens WHERE user_id = ?").run(id);
    db.prepare("DELETE FROM users WHERE id = ?").run(id);
    return json(res, 503, { ok: false, error: "L'email de confirmation n'a pas pu être envoyé. Réessaie plus tard." });
  }
  return json(res, 202, { ok: true, pendingVerification: true, message: "Compte créé. Consulte ta boîte email pour confirmer ton inscription." });
}

// Première connexion d'un joueur de l'autre serveur : son identité est
// vérifiée là-bas, puis un compte neuf est créé ici (même id, progression à
// zéro) dès qu'il a choisi sa firme.
async function handlePeerLogin(body, res) {
  const wrong = { ok: false, error: "Identifiants incorrects." };
  if (!peerReady()) return json(res, 401, wrong);
  const out = await peerLogin(String(body?.pseudoOrEmail || ""), String(body?.password || ""));
  if (!out) return json(res, 503, { ok: false, error: "Compte inconnu ici et l'autre serveur ne répond pas. Réessaie dans un instant." });
  if (out.unverified) return json(res, 403, { ok: false, code: "EMAIL_UNVERIFIED", error: "Confirme ton inscription avec le lien reçu par email avant de te connecter." });
  const account = out.account;
  if (!account?.id) return json(res, 401, wrong);
  const byId = () => db.prepare("SELECT * FROM users WHERE id = ?").get(account.id);
  const loginName = String(account.loginName || account.pseudo), loginAt = Number(account.loginChangedAt) || 0;
  let row = byId(); // Déjà venu, mais son pseudo de connexion diffère d'un serveur à l'autre.
  if (row) applyLoginName(account.id, loginName, loginAt);
  else {
    const pseudo = String(account.pseudo), email = norm(account.email);
    if (db.prepare("SELECT 1 FROM users WHERE pseudo = ? OR email = ?").get(pseudo, email) || loginNameTaken(loginName)) {
      return json(res, 409, { ok: false, error: "Ton pseudo ou ton email est déjà pris sur ce serveur. Contacte un administrateur." });
    }
    const faction = norm(body?.faction);
    if (!FACTIONS.has(faction)) return json(res, 200, { ok: false, code: "CHOOSE_FACTION", faction: account.faction });
    const now = Date.now();
    const data = { credits: STARTER_CREDITS, _starterCreditsGiven: true, id: account.id, pseudo, email, faction,
      password: account.hash, createdAt: now, updatedAt: now, revision: 1, schemaVersion: 4 };
    giveStarterEquipment(data);
    // Joueur de la bêta qui découvre ce serveur : il garde son titre ici aussi.
    if (account.beta === true) data.titles = { unlocked: ["recrue", "joueur_beta"], activeId: "joueur_beta", show: true, custom: [] };
    try {
      db.prepare("INSERT INTO users (id, pseudo, pseudo_norm, login_name, login_norm, login_changed_at, email, faction, password_hash, data, revision, created_at, updated_at, email_verified_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run(account.id, pseudo, norm(pseudo), loginName, norm(loginName), loginAt, email, faction, account.hash, accountDataJson(data, account.id), 1, now, now, now);
    } catch (error) {
      if (!byId()) throw error; // Double clic : le compte vient d'être créé.
    }
    row = byId();
  }
  return json(res, 200, { ok: true, token: newSession(row.id), user: rowToPublic(row) });
}

// Questions de l'autre serveur (/api/peer/*, secret partagé obligatoire).
async function handlePeerRequest(action, body, res) {
  if (action === "login") {
    const row = db.prepare("SELECT * FROM users WHERE email = ?").get(norm(body?.key)) || findUserRowByLogin(body?.key);
    if (!row || !await verifyPassword(row.password_hash, String(body?.password || ""))) return json(res, 200, { ok: true });
    if (!(Number(row.email_verified_at) > 0)) return json(res, 200, { ok: true, unverified: true });
    // Très ancien compte au mot de passe en clair : jamais transmis tel quel.
    const hash = String(row.password_hash).startsWith("v2$") ? row.password_hash : await hashPassword(String(body.password));
    const beta = isTitleUnlocked(rowToPublic(row), "joueur_beta");
    return json(res, 200, { ok: true, account: { id: row.id, pseudo: row.pseudo, loginName: row.login_name, loginChangedAt: row.login_changed_at,
      email: row.email, faction: row.faction, hash, beta } });
  }
  if (action === "taken") {
    const id = String(body?.id || "");
    const used = (column, value) => !!value && !!db.prepare(`SELECT 1 FROM users WHERE ${column} = ? AND id != ?`).get(value, id);
    return json(res, 200, { ok: true, pseudo: used("pseudo", String(body?.pseudo || "").trim()),
      login: used("login_name", String(body?.login || "").trim()), email: used("email", norm(body?.email)) });
  }
  if (action === "forgot-username") return handleForgotUsername(body, res, true);
  if (action === "forgot-password") return handleForgotPassword(body, res, true);
  if (action === "password") {
    if (!String(body?.hash || "").startsWith("v2$")) return json(res, 400, { ok: false });
    applyPasswordHash(String(body?.id || ""), String(body.hash));
    return json(res, 200, { ok: true });
  }
  if (action === "login-name") {
    applyLoginName(String(body?.id || ""), String(body?.loginName || ""), Number(body?.at) || 0);
    return json(res, 200, { ok: true });
  }
  if (action === "email") {
    const id = String(body?.id || ""), email = norm(body?.email);
    if (!EMAIL_RE.test(email)) return json(res, 400, { ok: false });
    if (db.prepare("SELECT 1 FROM users WHERE email = ? AND id != ?").get(email, id)) {
      console.error(`[comptes] email de ${id} non repris : adresse déjà utilisée ici.`);
    } else applyEmail(id, email);
    return json(res, 200, { ok: true });
  }
  return json(res, 404, { ok: false });
}

// POST /api/login { pseudoOrEmail, password, faction? }
async function handleLogin(body, res) {
  const key = norm(body?.pseudoOrEmail);
  const pass = String(body?.password || "");
  if (!key || !pass) return json(res, 400, { ok: false, error: "Champs manquants." });
  const u = db.prepare("SELECT * FROM users WHERE email = ?").get(key) || findUserRowByLogin(body?.pseudoOrEmail);
  if (!u) return handlePeerLogin(body, res);
  if (!await verifyPassword(u.password_hash, pass)) return json(res, 401, { ok: false, error: "Identifiants incorrects." });
  if (!(Number(u.email_verified_at) > 0)) return json(res, 403, { ok: false, code: "EMAIL_UNVERIFIED", error: "Confirme ton inscription avec le lien reçu par email avant de te connecter." });
  // Migration clair -> hash.
  if (!String(u.password_hash || "").startsWith("v2$")) {
    const h = await hashPassword(pass);
    try {
      const data = JSON.parse(u.data || "{}");
      data.password = h;
      db.prepare("UPDATE users SET password_hash = ?, data = ?, updated_at = ? WHERE id = ?").run(h, accountDataJson(data, u.id), Date.now(), u.id);
      u.password_hash = h;
      u.data = accountDataJson(data, u.id);
    } catch {}
  }
  const token = newSession(u.id);
  return json(res, 200, { ok: true, token, user: rowToPublic(u) });
}

async function handleVerifyEmail(body, res) {
  const row = consumeAccountToken(String(body?.token || ""), "verify");
  if (!row) return json(res, 400, { ok: false, error: "Lien de confirmation invalide ou expiré." });
  const now = Date.now();
  db.prepare("UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?").run(now, now, row.user_id);
  return json(res, 200, { ok: true, message: "Adresse confirmée. Tu peux maintenant te connecter." });
}

// relayed : demande venue de l'autre serveur, à ne pas lui renvoyer.
async function handleForgotUsername(body, res, relayed = false) {
  const email = norm(body?.email);
  const generic = { ok: true, message: "Si cette adresse correspond à un compte, son nom d'utilisateur vient d'être envoyé." };
  if (!emailServiceReady()) {
    console.error("[auth] Récupération du nom impossible : service email non configuré.");
    return json(res, 503, { ok: false, error: "Le service email est temporairement indisponible. Contacte un administrateur." });
  }
  if (!EMAIL_RE.test(email)) return json(res, 200, generic);
  const user = db.prepare("SELECT id, login_name, email, email_verified_at FROM users WHERE email = ?").get(email);
  if (!user && !relayed) await peerForgot("forgot-username", email);
  if (user && Number(user.email_verified_at) > 0) {
    try {
      await sendAccountEmail({ to: user.email, subject: "Ton nom d'utilisateur Hyperion Orbit",
        text: `Ton nom d'utilisateur est : ${user.login_name}`,
        html: emailTemplate("Nom d'utilisateur retrouvé", `Ton nom d'utilisateur Hyperion Orbit est : <strong>${emailText(user.login_name)}</strong>`, "Retour à la connexion", authLink()) });
    } catch (error) {
      console.error("[auth] Échec d'envoi de récupération du nom :", error?.message || error);
    }
  }
  return json(res, 200, generic);
}

async function handleForgotPassword(body, res, relayed = false) {
  const email = norm(body?.email);
  const generic = { ok: true, message: "Si cette adresse correspond à un compte, un lien de réinitialisation vient d'être envoyé." };
  if (!emailServiceReady()) {
    console.error("[auth] Réinitialisation impossible : service email non configuré.");
    return json(res, 503, { ok: false, error: "Le service email est temporairement indisponible. Contacte un administrateur." });
  }
  if (!EMAIL_RE.test(email)) return json(res, 200, generic);
  const user = db.prepare("SELECT id, pseudo, email, email_verified_at FROM users WHERE email = ?").get(email);
  if (!user && !relayed) await peerForgot("forgot-password", email);
  if (user && Number(user.email_verified_at) > 0) {
    const raw = issueAccountToken(user.id, "password", RESET_TTL_MS);
    const href = authLink({ reset: raw });
    try {
      await sendAccountEmail({ to: user.email, subject: "Réinitialise ton mot de passe Hyperion Orbit",
        text: `Réinitialise ton mot de passe avec ce lien valable une heure : ${href}`,
        html: emailTemplate("Réinitialisation du mot de passe", "Une demande de réinitialisation a été reçue. Ce lien expire dans une heure et ne fonctionne qu'une fois.", "Choisir un nouveau mot de passe", href) });
    } catch (error) {
      console.error("[auth] Échec d'envoi de réinitialisation :", error?.message || error);
      try { db.prepare("DELETE FROM account_auth_tokens WHERE user_id = ? AND kind = 'password'").run(user.id); } catch {}
    }
  }
  return json(res, 200, generic);
}

function loginNameTaken(name, userId = "") {
  return !!db.prepare("SELECT 1 FROM users WHERE login_name = ? AND id != ?").get(name, userId);
}
// Pseudo de connexion changé sur un autre serveur : le plus récent l'emporte.
function applyLoginName(userId, name, at) {
  const user = db.prepare("SELECT login_changed_at FROM users WHERE id = ?").get(userId);
  if (!user || !name || !(at > Number(user.login_changed_at))) return;
  if (loginNameTaken(name, userId)) {
    console.error(`[comptes] pseudo de connexion de ${userId} non repris : déjà utilisé ici.`);
    return;
  }
  db.prepare("UPDATE users SET login_name = ?, login_norm = ?, login_changed_at = ? WHERE id = ?").run(name, norm(name), at, userId);
}

// Nouveau mot de passe : toutes les sessions du compte sont fermées.
function applyPasswordHash(userId, hash) {
  const user = db.prepare("SELECT data FROM users WHERE id = ?").get(userId);
  if (!user) return false;
  let data = {};
  try { data = JSON.parse(user.data || "{}") || {}; } catch {}
  data.password = hash;
  data.updatedAt = Date.now();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE users SET password_hash = ?, data = ?, updated_at = ? WHERE id = ?").run(hash, accountDataJson(data, userId), data.updatedAt, userId);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM account_auth_tokens WHERE user_id = ?").run(userId);
    db.exec("COMMIT");
  } catch (error) { try { db.exec("ROLLBACK"); } catch {} throw error; }
  return true;
}

async function handleResetPassword(body, res) {
  const raw = String(body?.token || "");
  const password = String(body?.password || "");
  if (password.length < 10) return json(res, 400, { ok: false, error: "Mot de passe trop court (10 caractères minimum)." });
  const row = consumeAccountToken(raw, "password");
  if (!row) return json(res, 400, { ok: false, error: "Lien de réinitialisation invalide ou expiré." });
  const hash = await hashPassword(password);
  if (!applyPasswordHash(row.user_id, hash)) return json(res, 400, { ok: false, error: "Compte introuvable." });
  peerPush("password", { id: row.user_id, hash });
  return json(res, 200, { ok: true, message: "Mot de passe réinitialisé. Tu peux maintenant te connecter." });
}

// Admin : ajoute/retire de l'EXP au compte et recalcule immediatement les
// points de grade. Comme pour les credits, la revision force la prochaine
// synchronisation client a adopter la valeur serveur.
export function adminGiveExperience(pseudo, amount) {
  try {
    initAccountDb();
    const key = norm(pseudo);
    if (!key) return { ok: false, error: "Pseudo manquant." };
    const row = findUserRowByPseudo(pseudo);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const delta = Math.floor(Number(String(amount ?? "").replace(/[\s_]/g, "")) || 0);
    if (!Number.isFinite(delta) || delta === 0) return { ok: false, error: "Montant invalide (entier non nul)." };
    if (Math.abs(delta) > 1e12) return { ok: false, error: "Montant trop grand (max 1 000 Mds)." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    data.stats ||= { honor: 0, exp: 0, rankPoints: 0, lifetimeKills: 0 };
    const before = Math.max(0, Math.floor(Number(data.stats.exp) || 0));
    const after = Math.max(0, before + delta);
    const now = Date.now();
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.stats.exp = after;
    data.stats.rankPoints = calculateRankPoints(data.stats);
    data._adminWriteToken = randomBytes(12).toString("hex");
    data.revision = newRev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, now, row.id);
    return { ok: true, id: String(row.id), pseudo: String(row.pseudo || "Pilote").slice(0, 20), before, after, given: delta, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Admin : ajoute/retire de l'honneur et recalcule les points de grade.
export function adminGiveHonor(pseudo, amount) {
  try {
    initAccountDb();
    const key = norm(pseudo);
    if (!key) return { ok: false, error: "Pseudo manquant." };
    const row = findUserRowByPseudo(pseudo);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const delta = Math.floor(Number(String(amount ?? "").replace(/[\s_]/g, "")) || 0);
    if (!Number.isFinite(delta) || delta === 0) return { ok: false, error: "Montant invalide (entier non nul)." };
    if (Math.abs(delta) > 1e12) return { ok: false, error: "Montant trop grand (max 1 000 Mds)." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    data.stats ||= { honor: 0, exp: 0, rankPoints: 0, lifetimeKills: 0 };
    const before = Math.max(0, Math.floor(Number(data.stats.honor) || 0));
    const after = Math.max(0, before + delta);
    const now = Date.now();
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.stats.honor = after;
    data.stats.rankPoints = calculateRankPoints(data.stats);
    data._adminWriteToken = randomBytes(12).toString("hex");
    data.revision = newRev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, now, row.id);
    return { ok: true, id: String(row.id), pseudo: String(row.pseudo || "Pilote").slice(0, 20), before, after, given: delta, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Admin : liste des designs de drones pour le panneau (select give design).
// Retourne [{ id, name }] trié par nom. Id = itemId d'inventaire
// ("drone_design_havoc", ...) directement équipable.
export function adminDroneDesigns() {
  try {
    return Object.values(DRONE_DESIGNS)
      .map((d) => ({ id: String(d.itemId), name: String(d.name) }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  } catch { return []; }
}

// Création rapide d'un compte de test/événement avec équipement complet.
export async function adminGenerateAccount({ pseudo, faction = "mmo", password } = {}) {
  try {
    initAccountDb();
    const name = String(pseudo || "").trim();
    const fac = norm(faction);
    if (!name || name.length > 32) return { ok: false, error: "Pseudo invalide (3 à 32 caractères)." };
    if (name.length < 3 || !FACTIONS.has(fac)) return { ok: false, error: "Pseudo ou firme invalide." };
    if (db.prepare("SELECT 1 FROM users WHERE pseudo_norm = ?").get(norm(name)) || loginNameTaken(name)) return { ok: false, error: "Ce pseudo est déjà utilisé." };
    const shipFamilies = getShipFamilyIds().filter(id => getShipPackById(id)?.slots);
    const family = shipFamilies[Math.floor(Math.random() * shipFamilies.length)];
    const designs = getShipDesignIds(family);
    const ship = designs[Math.floor(Math.random() * designs.length)] || family;
    const pack = getShipPackById(ship) || getShipPackById(family);
    const slots = pack.slots || { lasers: 15, gens: 15, extras: 3, shipMods: 4 };
    const petDesignIds = Object.keys(PET_DESIGNS);
    const petDesign = petDesignIds[Math.floor(Math.random() * petDesignIds.length)];
    const droneItems = Array.from({ length: 8 }, (_, i) => ({ id: `drone_admin_${Date.now()}_${i}_${randomBytes(2).toString("hex")}`, type: "iris", level: 6, exp: 1500000, fit: { equipment: ["laser_lf6", "laser_lf6"], ability: "drone_design_admin" } }));
    const fit = { lasers: Array(slots.lasers).fill("laser_lf6"), gens: Array(slots.gens).fill("shield_b03"), extras: Array(slots.extras).fill("extra_engine"), shipMods: Array(slots.shipMods).fill(null) };
    const hangar = { id: "generated", shipId: ship, active: true, activeConfig: 1, fit, lastPos: null, lastMap: `${fac === "mmo" ? "1" : fac === "eic" ? "2" : "3"}-1` };
    const pet = createPet("niveau1", { faction: fac, pseudo: `${name}-PET` });
    pet.level = 20; pet.fuel = PET_FUEL_MAX; pet.fuelMax = PET_FUEL_MAX; pet.active = true;
    pet.design = petDesign;
    const petFit = pet.fits[1];
    petFit.lasers = petFit.lasers.map(() => "laser_lfp01");
    pet.fit = petFit;
    const id = uuid(), now = Date.now(), pass = String(password || `Admin-${randomBytes(6).toString("hex")}`);
    const data = { id, pseudo: name, email: `${id}@generated.local`, faction: fac, password: await hashPassword(pass), createdAt: now, updatedAt: now, revision: 1, schemaVersion: 4, credits: 999999999999, _starterCreditsGiven: true,
      ship, hangars: [hangar], drones: { items: droneItems, activeFormation: "standard" }, inventory: { ships: [ship], designs: [ship], counts: { laser_lf6: slots.lasers, shield_b03: slots.gens, extra_engine: slots.extras, drone_design_admin: 8 }, droneDesigns: ["admin"], petDesigns: [petDesign], formations: ["standard"] }, pet, ammo: { x1: 999999999 }, rockets: { r310: 999999 }, stats: { honor: 0, exp: 0, rankPoints: 0, lifetimeKills: 0 } };
    db.prepare("INSERT INTO users (id,pseudo,pseudo_norm,login_name,login_norm,email,faction,password_hash,data,revision,created_at,updated_at,email_verified_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(id, name, norm(name), name, norm(name), data.email, fac, data.password, accountDataJson(data, id), 1, now, now, now);
    return { ok: true, id, pseudo: name, faction: fac, ship, shipDesign: ship, petDesign, password: pass };
  } catch (error) { return { ok: false, error: error?.message || "Erreur serveur." }; }
}

// Admin : donne un design de drone à un compte (panneau
// /api/admin/give-drone-design). Ajoute `count` exemplaires au stock
// d'inventaire (équipables ensuite sur les drones). 1 à 99 par opération.
export function adminGiveDroneDesign(pseudo, designId, count = 1) {
  try {
    initAccountDb();
    const key = norm(pseudo);
    if (!key) return { ok: false, error: "Pseudo manquant." };
    const row = findUserRowByPseudo(pseudo);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const design = getDroneDesign(designId);
    if (!design) return { ok: false, error: "Design inconnu." };
    const n = Math.floor(Number(String(count ?? "").replace(/[\s_]/g, "")) || 0);
    if (!Number.isFinite(n) || n < 1 || n > 99) return { ok: false, error: "Quantité invalide (1 à 99)." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    data.inventory ||= {};
    data.inventory.counts ||= {};
    const before = Math.max(0, Math.floor(Number(data.inventory.counts[design.itemId]) || 0));
    const after = before + n;
    const now = Date.now();
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.inventory.counts[design.itemId] = after;
    data._adminWriteToken = randomBytes(12).toString("hex");
    data.revision = newRev;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, now, row.id);
    return { ok: true, id: String(row.id), pseudo: String(row.pseudo || "Pilote").slice(0, 20), design: design.itemId, name: design.name, before, after, given: n, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Admin : liste des familles de vaisseaux pour le panneau (select give module).
// Retourne [{ id, name }] trié par nom, ids en minuscules (base de famille).
export function adminShipFamilies() {
  try {
    return getShipFamilyIds()
      .map((id) => ({ id: String(id), name: String(getShipFamilyName(id) || id) }))
      .sort((a, b) => a.name.localeCompare(b.name, "fr"));
  } catch { return []; }
}

// Admin : give un module roulette à un compte (panneau /api/admin/give-module).
// Crée UN module 1 stat : { shipId (famille), stat, pct }. Le % est la valeur
// brute stockée (le x1.5 Orcus s'applique à l'équipement).
// pct entier, -8 (malus max x3) à 100. tier x3, rareté common (1 stat).
const ADMIN_MODULE_STATS = new Set([
  "hp", "shield", "damage", "speed", "penetration",
  "laser_hit", "rocket_hit", "evasion", "exp", "honor",
]);
const ADMIN_MODULE_TYPE_BY_STAT = { hp: "hp", shield: "shd", damage: "dmg" };
export function adminGiveModule(pseudo, shipId, stat, pct) {
  try {
    initAccountDb();
    const key = norm(pseudo);
    if (!key) return { ok: false, error: "Pseudo manquant." };
    const row = findUserRowByPseudo(pseudo);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const family = getShipFamilyId(shipId);
    if (!family || !getShipPackById(family)) return { ok: false, error: "Vaisseau inconnu." };
    const statId = String(stat || "").toLowerCase();
    if (!ADMIN_MODULE_STATS.has(statId)) return { ok: false, error: "Stat inconnue." };
    const pctInt = Math.floor(Number(String(pct ?? "").replace(/[\s_]/g, "")) || 0);
    if (!Number.isFinite(pctInt) || pctInt === 0) return { ok: false, error: "Pourcentage invalide (entier non nul)." };
    if (pctInt < -8 || pctInt > 100) return { ok: false, error: "Pourcentage hors borne (-8 à 100)." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    data.inventory ||= {};
    if (!Array.isArray(data.inventory.shipModules)) data.inventory.shipModules = [];
    const now = Math.floor(Date.now() / 1000);
    const type = ADMIN_MODULE_TYPE_BY_STAT[statId] || "spc";
    const mod = {
      id: `mod_admin_${now}_${randomBytes(3).toString("hex")}`,
      kind: "shipModule",
      shipId: String(family),
      familyId: String(family),
      tier: "x3",
      type,
      bonuses: [{ stat: statId, pct: pctInt }],
      rarity: "common",
      iconKey: `${type}-x3`,
      rerolls: 0,
      rerollCredits: 0,
      createdAt: now,
    };
    data.inventory.shipModules.push(mod);
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data._adminWriteToken = randomBytes(12).toString("hex");
    data.revision = newRev;
    data.updatedAt = Date.now();
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, Date.now(), row.id);
    return { ok: true, id: String(row.id), pseudo: String(row.pseudo || "Pilote").slice(0, 20), module: mod, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Mini-event dominical [ UFONIT ] : loterie module du top 10 dégâts.
// rarity "common" -> tier x1 / 1 stat, "rare" -> tier x2 / 2 stats (même
// barème que la boutique du passe). Tirage intra-module identique à
// generateShipModule (tables MODULE_DROPS). Aucune soute ni récompense.
const SUNDAY_MODULE_SPEC = Object.freeze({
  common: Object.freeze({ tier: "x1", statCount: 1 }),
  rare: Object.freeze({ tier: "x2", statCount: 2 }),
  // Box Strike Big (Hitac Givré) : 3 ou 4 stats.
  epic: Object.freeze({ tier: "x3", statCount: 3 }),
  legendary: Object.freeze({ tier: "x3", statCount: 4 }),
});
const SUNDAY_MODULE_TYPES = Object.freeze(["hp", "shd", "dmg", "spc"]);
function sundayRollPct(min, max) {
  let value = 0, guard = 0;
  while (value === MODULE_PCT_BAN && guard < 16) {
    value = Math.floor(Math.random() * (Math.floor(max) - Math.ceil(min) + 1)) + Math.ceil(min);
    guard++;
  }
  return value;
}
// --- Classement Winter : gains de fin de classement ---
// Quelques minutes après la fin d'un classement (dernières sauvegardes des
// joueurs arrivées), le top 30 est figé une seule fois : une ligne par
// gagnant dans winter_ranking_rewards (gain copié tel quel), le classement
// noté dans winter_ranking_payouts. Le jeu réclame ensuite ses gains
// (/api/winter/claim) : crédits, XP, honneur et ICE-100 ajoutés au compte
// en une transaction, le compte renvoyé est adopté par le client. Un joueur
// hors ligne les reçoit à sa prochaine connexion.
export const WINTER_RANKING_PAYOUT_DELAY_MS = 3 * 60_000;
// Aucun versement pour les saisons d'avant le classement Winter.
const WINTER_RANKING_FIRST_SEASON = 2026;

function winterStandingsFor(periodKey) {
  const rows = db.prepare(`SELECT id, pseudo,
      json_extract(data, '$.winter.frostPoints') AS frost_points,
      json_extract(data, '$.winter.frostPeriod') AS frost_period
    FROM users`).all();
  return winterFinalStandings(rows.map((r) => ({
    id: String(r.id),
    pseudo: String(r.pseudo || "Pilote").slice(0, 20),
    frostPoints: winterFrostPointsFor({ frostPoints: r.frost_points, frostPeriod: r.frost_period ?? undefined }, periodKey),
  })));
}

// Fige les classements terminés pas encore versés. Idempotent.
export function payoutWinterRankings(now = Date.now()) {
  initAccountDb();
  const paid = [];
  const year = new Date(now).getUTCFullYear();
  for (const season of [year - 1, year]) {
    if (season < WINTER_RANKING_FIRST_SEASON) continue;
    for (const period of winterRankingPeriods(season)) {
      if (period.endAt + WINTER_RANKING_PAYOUT_DELAY_MS > now) continue;
      if (db.prepare("SELECT 1 FROM winter_ranking_payouts WHERE period_key = ?").get(period.key)) continue;
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        // Un autre processus a pu le faire entre-temps.
        if (db.prepare("SELECT 1 FROM winter_ranking_payouts WHERE period_key = ?").get(period.key)) {
          db.exec("ROLLBACK"); inTx = false;
          continue;
        }
        const winners = winterStandingsFor(period.key);
        const insert = db.prepare(`INSERT OR IGNORE INTO winter_ranking_rewards
          (period_key, user_id, rank, frost_points, reward, created_at) VALUES (?, ?, ?, ?, ?, ?)`);
        for (const w of winners) {
          const { credits, exp, honor, ice } = w.reward;
          insert.run(period.key, w.id, w.rank, w.frostPoints, JSON.stringify({ credits, exp, honor, ice }), now);
        }
        db.prepare("INSERT INTO winter_ranking_payouts (period_key, winners, paid_at) VALUES (?, ?, ?)").run(period.key, winners.length, now);
        db.exec("COMMIT"); inTx = false;
        paid.push({ periodKey: period.key, winners: winners.map(({ pseudo, rank, frostPoints }) => ({ pseudo, rank, frostPoints })) });
        console.info(`[winter] classement ${period.key} terminé : ${winners.length} gagnant(s)`);
      } catch (e) {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        console.error(`[winter] versement du classement ${period.key} :`, e?.message || e);
      }
    }
  }
  return paid;
}

// Crédite au compte tous ses gains Winter non réclamés.
// { ok, rewards: [{ periodKey, rank, frostPoints, credits, exp, honor, ice }], user? }
export function claimWinterRankingRewards(userId, now = Date.now()) {
  let inTx = false;
  try {
    initAccountDb();
    const uid = String(userId || "");
    if (!uid) return { ok: false, error: "NOT_FOUND" };
    payoutWinterRankings(now);
    db.exec("BEGIN IMMEDIATE"); inTx = true;
    const pending = db.prepare(`SELECT period_key, rank, frost_points, reward FROM winter_ranking_rewards
      WHERE user_id = ? AND claimed_at = 0 ORDER BY period_key`).all(uid);
    if (!pending.length) {
      db.exec("COMMIT"); inTx = false;
      return { ok: true, rewards: [] };
    }
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(uid);
    if (!row) {
      db.exec("ROLLBACK"); inTx = false;
      return { ok: false, error: "NOT_FOUND" };
    }
    const data = rowToPublic(row);
    const amount = (v) => Math.max(0, Math.floor(Number(v) || 0));
    const rewards = pending.map((p) => {
      let r = {};
      try { r = JSON.parse(p.reward) || {}; } catch {}
      return { periodKey: String(p.period_key), rank: amount(p.rank), frostPoints: amount(p.frost_points),
        credits: amount(r.credits), exp: amount(r.exp), honor: amount(r.honor), ice: amount(r.ice) };
    });
    const total = (k) => rewards.reduce((sum, r) => sum + r[k], 0);
    data.credits = amount(data.credits) + total("credits");
    data.stats ||= { honor: 0, exp: 0, rankPoints: 0, lifetimeKills: 0 };
    data.stats.exp = amount(data.stats.exp) + total("exp");
    data.stats.honor = Math.floor(Number(data.stats.honor) || 0) + total("honor");
    data.stats.rankPoints = calculateRankPoints(data.stats);
    data.ammo ||= {};
    data.ammo.ice = amount(data.ammo.ice) + total("ice");
    data.revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), data.revision, now, row.id);
    db.prepare("UPDATE winter_ranking_rewards SET claimed_at = ? WHERE user_id = ? AND claimed_at = 0").run(now, uid);
    db.exec("COMMIT"); inTx = false;
    return { ok: true, rewards, user: data };
  } catch {
    if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
    return { ok: false, error: "SERVER" };
  }
}

// Calendrier de l'Avent : état du compte { active, year, today, opened: [jours] }.
export function getAdventStatus(userId, now = Date.now()) {
  try {
    initAccountDb();
    const { year } = adventParisDate(now);
    const today = adventToday(now);
    const opened = db.prepare("SELECT day FROM advent_claims WHERE user_id = ? AND year = ? ORDER BY day")
      .all(String(userId || ""), year).map((r) => Number(r.day) || 0).filter((d) => d > 0);
    return { ok: true, active: today > 0, year, today, opened };
  } catch { return { ok: false, error: "SERVER" }; }
}

// Ouvre la porte du jour + les portes de rattrapage (ADVENT_CATCHUP_DAYS) pas
// encore prises : récompenses ajoutées au compte, compte renvoyé (même
// circuit que les classements). Chaque porte une seule fois.
export function claimAdventDoor(userId, now = Date.now()) {
  let inTx = false;
  try {
    initAccountDb();
    const uid = String(userId || "");
    if (!uid) return { ok: false, error: "NOT_FOUND" };
    const today = adventToday(now);
    if (!today) return { ok: false, error: "CLOSED" };
    const { year } = adventParisDate(now);
    db.exec("BEGIN IMMEDIATE"); inTx = true;
    const opened = new Set(db.prepare("SELECT day FROM advent_claims WHERE user_id = ? AND year = ?").all(uid, year).map((r) => Number(r.day) || 0));
    const days = adventClaimableDays(today, opened).filter((d) => adventReward(d));
    if (!days.length) { db.exec("ROLLBACK"); inTx = false; return { ok: false, error: "ALREADY" }; }
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(uid);
    if (!row) { db.exec("ROLLBACK"); inTx = false; return { ok: false, error: "NOT_FOUND" }; }
    const data = rowToPublic(row);
    const amount = (v) => Math.max(0, Math.floor(Number(v) || 0));
    const rewards = [];
    for (const day of days) {
      const reward = adventReward(day);
      rewards.push(reward);
      const qty = amount(reward.qty);
      if (reward.kind === "credits") data.credits = amount(data.credits) + qty;
      else if (reward.kind === "exp" || reward.kind === "honor") {
        data.stats ||= { honor: 0, exp: 0, rankPoints: 0, lifetimeKills: 0 };
        if (reward.kind === "exp") data.stats.exp = amount(data.stats.exp) + qty;
        else data.stats.honor = Math.floor(Number(data.stats.honor) || 0) + qty;
        data.stats.rankPoints = calculateRankPoints(data.stats);
      } else if (reward.kind === "ammo") {
        data.ammo ||= {};
        data.ammo[reward.ammo] = amount(data.ammo[reward.ammo]) + qty;
      } else if (reward.kind === "item") {
        data.inventory ||= {};
        data.inventory.counts ||= {};
        data.inventory.counts[reward.item] = amount(data.inventory.counts[reward.item]) + qty;
        // Équipement (lasers…) : doit aussi figurer dans la liste des modules possédés.
        if (findCatalogItem(reward.item)?.module) {
          data.inventory.modules ||= [];
          if (!data.inventory.modules.includes(reward.item)) data.inventory.modules.push(reward.item);
        }
      } else if (reward.kind === "booster") {
        const booster = getBooster(reward.booster);
        if (booster) {
          data.boosters ||= { active: {} };
          data.boosters.active ||= {};
          const current = Number(data.boosters.active[booster.id] || 0);
          data.boosters.active[booster.id] = (current > now ? current : now) + qty * 3600_000;
        }
      }
    }
    data.revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.updatedAt = now;
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), data.revision, now, row.id);
    const insert = db.prepare("INSERT INTO advent_claims (user_id, year, day, claimed_at) VALUES (?, ?, ?, ?)");
    for (const day of days) insert.run(uid, year, day, now);
    db.exec("COMMIT"); inTx = false;
    return { ok: true, day: days[days.length - 1], reward: rewards[rewards.length - 1], days, rewards, user: data };
  } catch {
    if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
    return { ok: false, error: "SERVER" };
  }
}

export function grantSundayModule(accountId, rarity) {
  try {
    initAccountDb();
    const uid = String(accountId || "");
    if (!uid) return { ok: false, error: "Compte manquant." };
    const spec = SUNDAY_MODULE_SPEC[rarity] || SUNDAY_MODULE_SPEC.common;
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(uid);
    if (!row) return { ok: false, error: "Compte introuvable." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    const families = getShipFamilyIds().filter((f) => !/police/i.test(String(f || "")));
    const family = String(families.length ? families[Math.floor(Math.random() * families.length)] : "goliath");
    const type = SUNDAY_MODULE_TYPES[Math.floor(Math.random() * SUNDAY_MODULE_TYPES.length)];
    const mainStat = type === "hp" ? "hp" : type === "shd" ? "shield" : type === "dmg" ? MODULE_DMG_STATS[Math.floor(Math.random() * MODULE_DMG_STATS.length)]
      : MODULE_SPC_STATS[Math.floor(Math.random() * MODULE_SPC_STATS.length)];
    const mn = MODULE_TIER_MALUS[spec.tier] ?? -4;
    // UNE stat par famille, comme les tirages boutique (voir MODULE_GEN).
    const picked = new Set([mainStat]);
    const usedFamilies = new Set([MODULE_STAT_FAMILY[mainStat]]);
    const bonuses = [{ stat: mainStat, pct: sundayRollPct(mn, getStatMaxPct(mainStat, type)) }];
    const pool = MODULE_ALL_STATS.filter((s) => !picked.has(s) && !usedFamilies.has(MODULE_STAT_FAMILY[s]));
    while (bonuses.length < spec.statCount && pool.length) {
      const s = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      picked.add(s);
      usedFamilies.add(MODULE_STAT_FAMILY[s]);
      for (let i = pool.length - 1; i >= 0; i--) {
        if (MODULE_STAT_FAMILY[pool[i]] === MODULE_STAT_FAMILY[s]) pool.splice(i, 1);
      }
      bonuses.push({ stat: s, pct: sundayRollPct(mn, getStatMaxPct(s, type)) });
    }
    const now = Math.floor(Date.now() / 1000);
    const mod = {
      id: `mod_sun_${now}_${randomBytes(3).toString("hex")}`,
      kind: "shipModule",
      shipId: family,
      familyId: family,
      tier: spec.tier,
      type,
      bonuses,
      rarity: getModuleRarity(bonuses.length),
      iconKey: `${type}-${spec.tier}`,
      rerolls: 0,
      rerollCredits: 0,
      createdAt: now,
    };
    data.inventory ||= {};
    if (!Array.isArray(data.inventory.shipModules)) data.inventory.shipModules = [];
    if (!Array.isArray(data.inventory.moduleRollHistory)) data.inventory.moduleRollHistory = [];
    data.inventory.shipModules.push(mod);
    data.inventory.moduleRollHistory.push({ ...mod, rollPayment: { type: "event", amount: 0 } });
    capServerHistory(data);
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.revision = newRev;
    data.updatedAt = Date.now();
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, Date.now(), row.id);
    return { ok: true, module: mod, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Mini-event dominical [ UFONIT ] : tickets de relance module.
// Compteur inventaire ticket_module_reroll (même clé que la boutique).
export function grantSundayTickets(accountId, qty) {
  try {
    initAccountDb();
    const uid = String(accountId || "");
    const n = Math.max(0, Math.floor(Number(qty) || 0));
    if (!uid || !(n > 0)) return { ok: false, error: "Quantité invalide." };
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(uid);
    if (!row) return { ok: false, error: "Compte introuvable." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    data.inventory ||= {};
    data.inventory.counts ||= {};
    data.inventory.counts.ticket_module_reroll =
      Math.max(0, Math.floor(Number(data.inventory.counts.ticket_module_reroll) || 0)) + n;
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.revision = newRev;
    data.updatedAt = Date.now();
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, Date.now(), row.id);
    return { ok: true, qty: n, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Mini-event dominical [ UFONIT ] : munitions X4.
// Compteur compte X4 (même clé que le jeu).
export function grantSundayAmmo(accountId, qty) {
  try {
    initAccountDb();
    const uid = String(accountId || "");
    const n = Math.max(0, Math.floor(Number(qty) || 0));
    if (!uid || !(n > 0)) return { ok: false, error: "Quantité invalide." };
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(uid);
    if (!row) return { ok: false, error: "Compte introuvable." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    data.ammo ||= {};
    data.ammo.x4 = Math.max(0, Math.floor(Number(data.ammo.x4) || 0)) + n;
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.revision = newRev;
    data.updatedAt = Date.now();
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, Date.now(), row.id);
    return { ok: true, qty: n, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Box Strike sans module : lot de consolation (énergie GG, ticket de
// relance / de tirage module, ICE-100, roquettes R-IC3).
export function grantStrikeConsolation(accountId, kind, qty) {
  try {
    initAccountDb();
    const uid = String(accountId || "");
    const n = Math.max(0, Math.floor(Number(qty) || 0));
    if (!uid || !(n > 0)) return { ok: false, error: "Quantité invalide." };
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(uid);
    if (!row) return { ok: false, error: "Compte introuvable." };
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    const add = (obj, key) => { obj[key] = Math.max(0, Math.floor(Number(obj[key]) || 0)) + n; };
    if (kind === "energy") { data.galaxyGates ||= {}; add(data.galaxyGates, "energy"); }
    else if (kind === "reroll") { data.inventory ||= {}; data.inventory.counts ||= {}; add(data.inventory.counts, "ticket_module_reroll"); }
    else if (kind === "roll") { data.inventory ||= {}; data.inventory.counts ||= {}; add(data.inventory.counts, "ticket_module_roll"); }
    else if (kind === "ice") { data.ammo ||= {}; add(data.ammo, "ice"); }
    else if (kind === "ric3") { data.rockets ||= {}; add(data.rockets, "ric3"); }
    else return { ok: false, error: "Lot inconnu." };
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data.revision = newRev;
    data.updatedAt = Date.now();
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, Date.now(), row.id);
    return { ok: true, kind, qty: n, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Admin : give un titre cadeau à un compte (panneau /api/admin/give-title).
// Texte libre (32 car. max) + couleur hexadécimale. Visible dans la fenêtre
// Titre du joueur (débloqué, sélectionnable, « Cadeau de l'admin ») et par
// tous sous son pseudo. Doublon de texte = couleur mise à jour, pas de doublon.
// Aucune limite de nombre.
export function adminGiveTitle(pseudo, name, color) {
  try {
    initAccountDb();
    const key = norm(pseudo);
    if (!key) return { ok: false, error: "Pseudo manquant." };
    const row = findUserRowByPseudo(pseudo);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const cleanName = String(name || "").replace(/\s+/g, " ").trim();
    if (!cleanName) return { ok: false, error: "Texte vide." };
    const rawColor = String(color || "").trim();
    const cleanColor = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor.toLowerCase() : "#ffffff";
    let data = {};
    try { data = JSON.parse(row.data || "{}") || {}; } catch { data = {}; }
    if (!data.titles || typeof data.titles !== "object" || Array.isArray(data.titles)) data.titles = {};
    if (!Array.isArray(data.titles.custom)) data.titles.custom = [];
    if (!Array.isArray(data.titles.unlocked)) data.titles.unlocked = [];
    const existing = data.titles.custom.find(c => String(c?.name || "").toLowerCase() === cleanName.toLowerCase());
    let entry;
    if (existing) {
      existing.color = cleanColor;
      entry = { id: String(existing.id), name: String(existing.name), color: cleanColor };
    } else {
      entry = { id: `admin_${randomBytes(4).toString("hex")}`, name: cleanName, color: cleanColor };
      data.titles.custom.push(entry);
    }
    if (!data.titles.unlocked.map(String).includes(entry.id)) data.titles.unlocked.push(entry.id);
    const newRev = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
    data._adminWriteToken = randomBytes(12).toString("hex");
    data.revision = newRev;
    data.updatedAt = Date.now();
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(accountDataJson(data, row.id), newRev, Date.now(), row.id);
    return { ok: true, id: String(row.id), pseudo: String(row.pseudo || "Pilote").slice(0, 20), title: entry, revision: newRev };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

const IDENTITY_NAME_RE = /^[\p{L}\p{N}_ -]+$/u;
const linkedEmail = email => (String(email || "").endsWith("@local") ? "" : norm(email));
// "pilote@exemple.com" -> "pi•••@exemple.com" (confirmations sans tout révéler).
function maskEmail(email) {
  const [name, domain] = String(email || "").split("@");
  if (!domain) return "";
  return `${name.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, name.length - 2)))}@${domain}`;
}
function cooldownLeftMs(changedAt, now = Date.now()) {
  return Math.max(0, Number(changedAt || 0) + IDENTITY_COOLDOWN_MS - now);
}
function cooldownMessage(leftMs, what) {
  const hours = Math.floor(leftMs / 3600_000), minutes = Math.ceil((leftMs % 3600_000) / 60_000);
  const wait = hours > 0 ? `${hours} h ${String(minutes % 60).padStart(2, "0")}` : `${Math.max(1, minutes)} min`;
  return `Tu pourras changer ${what} dans ${wait}.`;
}
function petNameTaken(name, userId) {
  return !!db.prepare(`SELECT 1 FROM users WHERE id != ? AND json_extract(data, '$.pet.owned') = 1
    AND lower(trim(json_extract(data, '$.pet.pseudo'))) = ? LIMIT 1`).get(String(userId), norm(name));
}

// GET /api/account/status : délais restants et changement d'email en attente.
function accountIdentityStatus(me) {
  const now = Date.now();
  const pending = db.prepare("SELECT new_email FROM account_email_change WHERE user_id = ?").get(me.id);
  return {
    ok: true,
    loginName: String(me.login_name || ""),
    loginNextAt: cooldownLeftMs(me.login_changed_at, now) > 0 ? Number(me.login_changed_at) + IDENTITY_COOLDOWN_MS : 0,
    pseudoNextAt: cooldownLeftMs(me.pseudo_changed_at, now) > 0 ? Number(me.pseudo_changed_at) + IDENTITY_COOLDOWN_MS : 0,
    petPseudoNextAt: cooldownLeftMs(me.pet_pseudo_changed_at, now) > 0 ? Number(me.pet_pseudo_changed_at) + IDENTITY_COOLDOWN_MS : 0,
    emailPending: pending ? maskEmail(pending.new_email) : "",
  };
}

async function handleAccountIdentity(req, body, res, kind) {
  const me = authUser(req);
  if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
  // Le renommage du P.E.T et l'envoi du lien de mot de passe n'exigent pas le
  // mot de passe : le premier coûte des crédits, le second part sur l'adresse
  // vérifiée du compte.
  if (kind === "pseudo" || kind === "login" || kind === "email") {
    if (!await verifyPassword(me.password_hash, String(body?.currentPassword || ""))) {
      return json(res, 403, { ok: false, error: "Mot de passe actuel incorrect." });
    }
  }
  let data = {};
  try { data = JSON.parse(me.data || "{}") || {}; } catch {}
  const now = Date.now();

  if (kind === "pseudo") {
    const left = cooldownLeftMs(me.pseudo_changed_at, now);
    if (left > 0) return json(res, 429, { ok: false, error: cooldownMessage(left, "de pseudo"), nextAt: now + left });
    const next = String(body?.value || "").trim();
    if (next.length < 3 || next.length > 32 || !IDENTITY_NAME_RE.test(next)) {
      return json(res, 400, { ok: false, error: "Le pseudo doit contenir entre 3 et 32 caractères autorisés." });
    }
    if (next === me.pseudo) return json(res, 400, { ok: false, error: "C'est déjà ton pseudo." });
    const clash = db.prepare("SELECT 1 FROM users WHERE pseudo = ? AND id != ?").get(next, me.id);
    if (clash || (await peerTaken({ pseudo: next, id: me.id })).pseudo) return json(res, 409, { ok: false, error: "Ce pseudo est déjà utilisé." });
    const revision = Math.max(0, Number(me.revision) || 0) + 1;
    Object.assign(data, { id: me.id, pseudo: next, revision, updatedAt: now });
    try {
      db.prepare("UPDATE users SET pseudo = ?, pseudo_norm = ?, data = ?, revision = ?, updated_at = ?, pseudo_changed_at = ? WHERE id = ?")
        .run(next, norm(next), accountDataJson(data, me.id), revision, now, now, me.id);
    } catch {
      // Contrainte d'unicité : un autre pilote a pris ce pseudo entre-temps.
      return json(res, 409, { ok: false, error: "Ce pseudo est déjà utilisé." });
    }
    return json(res, 200, { ok: true, nextAt: now + IDENTITY_COOLDOWN_MS,
      user: rowToPublic({ id: me.id, pseudo: next, email: me.email, faction: me.faction, data: accountDataJson(data, me.id) }) });
  }

  // Pseudo de connexion : ne touche pas au pseudo en jeu, suit sur les autres serveurs.
  if (kind === "login") {
    const left = cooldownLeftMs(me.login_changed_at, now);
    if (left > 0) return json(res, 429, { ok: false, error: cooldownMessage(left, "de pseudo de connexion"), nextAt: now + left });
    const next = String(body?.value || "").trim();
    if (next.length < 3 || next.length > 32 || !IDENTITY_NAME_RE.test(next)) {
      return json(res, 400, { ok: false, error: "Le pseudo de connexion doit contenir entre 3 et 32 caractères autorisés." });
    }
    if (next === me.login_name) return json(res, 400, { ok: false, error: "C'est déjà ton pseudo de connexion." });
    const taken = { ok: false, error: "Ce pseudo de connexion est déjà utilisé." };
    if (loginNameTaken(next, me.id) || (await peerTaken({ login: next, id: me.id })).login) return json(res, 409, taken);
    try {
      db.prepare("UPDATE users SET login_name = ?, login_norm = ?, login_changed_at = ? WHERE id = ?").run(next, norm(next), now, me.id);
    } catch {
      return json(res, 409, taken); // Pris par un autre pilote entre-temps.
    }
    peerPush("login-name", { id: me.id, loginName: next, at: now });
    return json(res, 200, { ok: true, loginName: next, nextAt: now + IDENTITY_COOLDOWN_MS });
  }

  if (kind === "pet-pseudo") {
    if (data.pet?.owned !== true) return json(res, 400, { ok: false, error: "P.E.T non possédé." });
    const left = cooldownLeftMs(me.pet_pseudo_changed_at, now);
    if (left > 0) return json(res, 429, { ok: false, error: cooldownMessage(left, "le pseudo du P.E.T"), nextAt: now + left });
    const next = String(body?.value || "").trim();
    if (next.length < 3 || next.length > 32 || !IDENTITY_NAME_RE.test(next)) {
      return json(res, 400, { ok: false, error: "Le pseudo du P.E.T doit contenir entre 3 et 32 caractères autorisés." });
    }
    if (norm(next) === norm(data.pet.pseudo || PET_DEFAULT_NAME)) return json(res, 400, { ok: false, error: "C'est déjà le pseudo de ton P.E.T." });
    if (petNameTaken(next, me.id)) return json(res, 409, { ok: false, error: "Ce pseudo de P.E.T est déjà utilisé." });
    const credits = Math.max(0, Math.floor(Number(data.credits) || 0));
    if (credits < PET_RENAME_CREDIT_COST) return json(res, 400, { ok: false, error: "Il faut 1 000 000 crédits pour renommer le P.E.T." });
    const revision = Math.max(0, Number(me.revision) || 0) + 1;
    data.credits = credits - PET_RENAME_CREDIT_COST;
    data.pet.pseudo = next;
    Object.assign(data, { id: me.id, revision, updatedAt: now });
    db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ?, pet_pseudo_changed_at = ? WHERE id = ?")
      .run(accountDataJson(data, me.id), revision, now, now, me.id);
    return json(res, 200, { ok: true, nextAt: now + IDENTITY_COOLDOWN_MS, creditsSpent: PET_RENAME_CREDIT_COST,
      user: rowToPublic({ id: me.id, pseudo: me.pseudo, email: me.email, faction: me.faction, data: accountDataJson(data, me.id) }) });
  }

  if (kind === "email") {
    const current = linkedEmail(me.email);
    const oldEmail = norm(body?.oldEmail);
    const next = norm(body?.value);
    if (current && oldEmail !== current) return json(res, 400, { ok: false, error: "L'ancienne adresse email ne correspond pas au compte." });
    if (!EMAIL_RE.test(next)) return json(res, 400, { ok: false, error: "Nouvelle adresse email invalide." });
    if (next === current) return json(res, 400, { ok: false, error: "La nouvelle adresse est identique à l'ancienne." });
    if (db.prepare("SELECT 1 FROM users WHERE email = ? AND id != ?").get(next, me.id)
      || (await peerTaken({ email: next, id: me.id })).email) {
      return json(res, 409, { ok: false, error: "Cette adresse email est déjà utilisée." });
    }
    if (!emailServiceReady()) return json(res, 503, { ok: false, error: "Le service email est temporairement indisponible. Contacte un administrateur." });
    db.prepare("INSERT OR REPLACE INTO account_email_change (user_id, new_email, created_at) VALUES (?, ?, ?)").run(me.id, next, now);
    try {
      // Sans adresse liée, rien à confirmer côté ancienne adresse.
      if (current) await sendEmailChangeOld(me, current);
      else await sendEmailChangeNew(me, next);
    } catch (error) {
      console.error("[auth] Échec d'envoi du changement d'email :", error?.message || error);
      db.prepare("DELETE FROM account_email_change WHERE user_id = ?").run(me.id);
      return json(res, 502, { ok: false, error: "L'email de confirmation n'a pas pu être envoyé. Réessaie plus tard." });
    }
    return json(res, 200, { ok: true, step: current ? "old" : "new",
      message: current ? `Confirme le changement avec le lien envoyé à ${maskEmail(current)}.`
        : `Confirme ta nouvelle adresse avec le lien envoyé à ${maskEmail(next)}.` });
  }

  if (kind === "password") {
    const current = linkedEmail(me.email);
    if (!current) return json(res, 400, { ok: false, error: "Lie d'abord une adresse email au compte." });
    if (!emailServiceReady()) return json(res, 503, { ok: false, error: "Le service email est temporairement indisponible. Contacte un administrateur." });
    const raw = issueAccountToken(me.id, "password", RESET_TTL_MS);
    const href = authLink({ reset: raw });
    try {
      await sendAccountEmail({ to: current, subject: "Change ton mot de passe Hyperion Orbit",
        text: `Choisis un nouveau mot de passe avec ce lien valable une heure : ${href}`,
        html: emailTemplate("Changement du mot de passe", "Tu as demandé à changer ton mot de passe. Ce lien expire dans une heure et ne fonctionne qu'une fois. Une fois le mot de passe changé, tu seras déconnecté partout.", "Choisir un nouveau mot de passe", href) });
    } catch (error) {
      console.error("[auth] Échec d'envoi du lien de mot de passe :", error?.message || error);
      try { db.prepare("DELETE FROM account_auth_tokens WHERE user_id = ? AND kind = 'password'").run(me.id); } catch {}
      return json(res, 502, { ok: false, error: "L'email n'a pas pu être envoyé. Réessaie plus tard." });
    }
    return json(res, 200, { ok: true, message: `Lien de changement envoyé à ${maskEmail(current)}.` });
  }

  return json(res, 400, { ok: false, error: "Modification inconnue." });
}

async function sendEmailChangeOld(me, oldEmail) {
  const href = authLink({ emailOld: issueAccountToken(me.id, "email_old", EMAIL_CHANGE_TTL_MS) });
  await sendAccountEmail({ to: oldEmail, subject: "Confirme le changement d'adresse email",
    text: `Une demande de changement d'adresse email a été faite pour ${me.pseudo}. Confirme-la avec ce lien : ${href}`,
    html: emailTemplate("Changement d'adresse email", `Une demande de changement d'adresse a été faite pour le compte <strong>${emailText(me.pseudo)}</strong>. Confirme-la depuis cette adresse ; un second email sera ensuite envoyé à la nouvelle adresse.`, "Confirmer le changement", href) });
}
async function sendEmailChangeNew(me, newEmail) {
  const href = authLink({ emailNew: issueAccountToken(me.id, "email_new", EMAIL_CHANGE_TTL_MS) });
  await sendAccountEmail({ to: newEmail, subject: "Confirme ta nouvelle adresse email",
    text: `Confirme cette adresse pour le compte ${me.pseudo} avec ce lien : ${href}`,
    html: emailTemplate("Nouvelle adresse email", `Confirme cette adresse pour le compte <strong>${emailText(me.pseudo)}</strong>. Une fois confirmée, tu seras déconnecté et devras te reconnecter.`, "Confirmer cette adresse", href) });
}

// Étape 1 (lien reçu sur l'ancienne adresse) : envoie la confirmation à la nouvelle.
async function handleEmailChangeOld(body, res) {
  const row = consumeAccountToken(String(body?.token || ""), "email_old");
  if (!row) return json(res, 400, { ok: false, error: "Lien de confirmation invalide ou expiré." });
  const pending = db.prepare("SELECT new_email FROM account_email_change WHERE user_id = ?").get(row.user_id);
  const me = db.prepare("SELECT id, pseudo FROM users WHERE id = ?").get(row.user_id);
  if (!pending || !me) return json(res, 400, { ok: false, error: "Aucun changement d'adresse en attente." });
  if (db.prepare("SELECT 1 FROM users WHERE email = ? AND id != ?").get(pending.new_email, me.id)) {
    db.prepare("DELETE FROM account_email_change WHERE user_id = ?").run(me.id);
    return json(res, 409, { ok: false, error: "Cette adresse email est déjà utilisée." });
  }
  try { await sendEmailChangeNew(me, pending.new_email); } catch (error) {
    console.error("[auth] Échec d'envoi à la nouvelle adresse :", error?.message || error);
    return json(res, 502, { ok: false, error: "L'email de confirmation n'a pas pu être envoyé. Réessaie plus tard." });
  }
  return json(res, 200, { ok: true, message: `Confirme maintenant avec le lien envoyé à ${maskEmail(pending.new_email)}.` });
}

// Étape 2 (lien reçu sur la nouvelle adresse) : applique et déconnecte partout.
// Nouvelle adresse confirmée : toutes les sessions du compte sont fermées.
function applyEmail(userId, email) {
  const user = db.prepare("SELECT data, revision FROM users WHERE id = ?").get(userId);
  if (!user) return;
  let data = {};
  try { data = JSON.parse(user.data || "{}") || {}; } catch {}
  const now = Date.now();
  const revision = Math.max(0, Number(user.revision) || 0) + 1;
  Object.assign(data, { email, revision, updatedAt: now });
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("UPDATE users SET email = ?, email_verified_at = ?, data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(email, now, accountDataJson(data, userId), revision, now, userId);
    db.prepare("DELETE FROM account_email_change WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    db.prepare("DELETE FROM account_auth_tokens WHERE user_id = ?").run(userId);
    db.exec("COMMIT");
  } catch (error) { try { db.exec("ROLLBACK"); } catch {} throw error; }
}

async function handleEmailChangeNew(body, res) {
  const row = consumeAccountToken(String(body?.token || ""), "email_new");
  if (!row) return json(res, 400, { ok: false, error: "Lien de confirmation invalide ou expiré." });
  const pending = db.prepare("SELECT new_email FROM account_email_change WHERE user_id = ?").get(row.user_id);
  const user = db.prepare("SELECT 1 FROM users WHERE id = ?").get(row.user_id);
  if (!pending || !user) return json(res, 400, { ok: false, error: "Aucun changement d'adresse en attente." });
  if (db.prepare("SELECT 1 FROM users WHERE email = ? AND id != ?").get(pending.new_email, row.user_id)) {
    db.prepare("DELETE FROM account_email_change WHERE user_id = ?").run(row.user_id);
    return json(res, 409, { ok: false, error: "Cette adresse email est déjà utilisée." });
  }
  applyEmail(row.user_id, pending.new_email);
  peerPush("email", { id: row.user_id, email: pending.new_email });
  return json(res, 200, { ok: true, message: "Adresse email modifiée. Reconnecte-toi pour continuer." });
}

// Le blob accepte ne differe de la requete que par ces champs serveur.
// Un recu compact evite de renvoyer et reparcourir tous les modules ; il
// confirme un saveId precis, y compris apres une reponse perdue.
function saveResponseUser(body, user) {
  if (body.compactSave !== true || !body.saveId) {
    const { password: _hash, ...safeUser } = user;
    return { user: safeUser };
  }
  const metadata = {};
  for (const key of ["id", "pseudo", "email", "faction", "revision", "updatedAt", "shipModulesRev"]) metadata[key] = user[key];
  return { snapshotAccepted: true, saveId: String(body.saveId).slice(0, 128), user: metadata };
}

function protectServerModuleDailyRolls(serverData, incomingData) {
  const day = serverModuleDailyKey();
  const serverRolls = serverData?.stats?.moduleDailyRolls;
  const incomingRolls = incomingData?.stats?.moduleDailyRolls;
  const serverCount = serverRolls?.day === day ? Math.max(0, Math.floor(Number(serverRolls.count) || 0)) : 0;
  const incomingCount = incomingRolls?.day === day ? Math.max(0, Math.floor(Number(incomingRolls.count) || 0)) : 0;
  const count = Math.max(serverCount, incomingCount);
  incomingData.stats = incomingData.stats && typeof incomingData.stats === "object" ? incomingData.stats : {};
  incomingData.stats.moduleDailyRolls = { day, count };
  return incomingRolls?.day !== day || Math.max(0, Math.floor(Number(incomingRolls?.count) || 0)) !== count;
}

// Une quête rendue ne redevient jamais "à faire" : aucune action du jeu ne
// retire une quête terminée. Un client au journal périmé (autre onglet,
// fusion après 409, moteur pas encore resynchronisé) ne peut donc plus
// effacer une quête déjà rendue côté serveur.
function protectServerCompletedQuests(serverData, incomingData) {
  const kept = Array.isArray(serverData?.quests?.completed) ? serverData.quests.completed : [];
  if (!kept.length) return false;
  if (!incomingData.quests || typeof incomingData.quests !== "object" || Array.isArray(incomingData.quests)) incomingData.quests = {};
  const quests = incomingData.quests;
  if (!Array.isArray(quests.completed)) quests.completed = [];
  const have = new Set(quests.completed.map(String));
  let added = false;
  for (const raw of kept) {
    const id = currentQuestId(String(raw));
    if (have.has(id)) continue;
    // Missions retirées du jeu, journalières / hebdomadaires passées : oubliées.
    if (!findQuestDefinition(id)) continue;
    have.add(id);
    quests.completed.push(id);
    if (quests.active && typeof quests.active === "object") delete quests.active[id];
    if (quests.abandoned && typeof quests.abandoned === "object") delete quests.abandoned[id];
    added = true;
  }
  return added;
}

// POST /api/save { user } — plein blob, revision strictement croissante.
async function handleSave(req, body, res) {
  // Aucun await entre la lecture du compte et l'UPDATE : deux sauvegardes
  // concurrentes ne peuvent pas s'écraser.
  const me = authUser(req);
  if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
  const blob = body?.user;
  if (!blob || typeof blob !== "object" || Array.isArray(blob)) {
    return json(res, 400, { ok: false, error: "Utilisateur invalide." });
  }
  if (String(blob.id || "") !== String(me.id)) {
    return json(res, 403, { ok: false, error: "Compte refuse." });
  }
  const saveId = String(body.saveId || "").slice(0, 128);
  // Jeu à jour : les modules arrivent en différences (moduleDiff) par
  // rapport au compte de baseRevision. Ancien jeu : liste complète.
  const moduleDiff = body.moduleDiff;
  if (moduleDiff !== undefined && (!moduleDiff || !Array.isArray(moduleDiff.set) || !Array.isArray(moduleDiff.del)
    || moduleDiff.set.length > 50_000 || moduleDiff.del.length > 50_000
    || body.baseRevision === undefined || !Number.isSafeInteger(body.moduleCount))) {
    return json(res, 400, { ok: false, error: "Modules invalides." });
  }
  const requestHash = saveId ? createHash("sha256").update(JSON.stringify(moduleDiff !== undefined
    ? { user: blob, baseRevision: body.baseRevision, moduleDiff, moduleCount: body.moduleCount }
    : { user: blob, baseRevision: body.baseRevision })).digest("hex") : "";
  if (saveId) {
    const receipt = db.prepare("SELECT request_hash, metadata FROM account_save_tx WHERE user_id = ? AND save_id = ?").get(me.id, saveId);
    if (receipt) {
      if (receipt.request_hash !== requestHash) return json(res, 409, { ok: false, error: "Identifiant de sauvegarde réutilisé avec un contenu différent." });
      // Reconstitue exactement le snapshot accepté, même si une récompense
      // a depuis modifié le compte. Le client acquitte ainsi la bonne dépense.
      return json(res, 200, { ok: true, duplicate: true,
        ...saveResponseUser(body, { ...blob, ...JSON.parse(receipt.metadata) }) });
    }
  }
  // Une attribution admin peut arriver pendant que le joueur possède déjà
  // plusieurs sauvegardes locales en attente. Leur revision peut être plus
  // grande que celle du serveur tout en transportant les anciens totaux.
  // Le token oblige alors le client à adopter une fois l'état admin exact
  // avant qu'une nouvelle sauvegarde complète soit acceptée.
  let serverData = {};
  try { serverData = JSON.parse(me.data || "{}") || {}; } catch { serverData = {}; }
  const adminWriteToken = String(serverData._adminWriteToken || "");
  if (adminWriteToken && String(blob._adminWriteToken || "") !== adminWriteToken) {
    return json(res, 409, {
      ok: false,
      stale: true,
      adminConflict: true,
      error: "Modification administrateur plus recente.",
      user: rowToPublic(me),
    });
  }
  const incomingRev = Math.floor(Number(blob.revision) || 0);
  // La révision locale peut augmenter plusieurs fois pendant un achat.
  // Elle ne permet pas d'écraser un canon que le client n'a jamais reçu.
  if (body.baseRevision !== undefined && (!Number.isSafeInteger(body.baseRevision) || body.baseRevision !== Number(me.revision))) {
    return json(res, 409, { ok: false, stale: true, error: "Compte modifié depuis la dernière synchronisation.", user: rowToPublic(me) });
  }
  if (!(incomingRev > Number(me.revision) || 0)) {
    // Client en retard (autre PC/onglet plus recent) : on renvoie le canon.
    return json(res, 409, { ok: false, stale: true, error: "Sauvegarde perimee.", user: rowToPublic(me) });
  }
  // Identité verrouillée : pseudo, email et mot de passe ne changent que par
  // /api/account/* (délai de 24 h, confirmations email). Une sauvegarde de
  // jeu, entièrement contrôlée par le client, ne peut jamais les modifier.
  const finalPseudo = String(me.pseudo);
  const finalEmail = norm(me.email);
  const conflict = false;
  const faction = FACTIONS.has(norm(blob.faction)) ? norm(blob.faction) : norm(me.faction);
  // blob sort tout juste de JSON.parse (readBody) et n'est utilise que par
  // cette requete : le re-cloner (stringify+parse) coutait ~6 ms sur un gros
  // compte, boucle bloquee pour toute la simu. Le hash du recu est deja fait.
  const blobHasHistory = !!blob.inventory && typeof blob.inventory === "object"
    && Object.hasOwn(blob.inventory, "moduleRollHistory");
  const data = blob;
  data.id = me.id;
  data.pseudo = finalPseudo;
  data.email = finalEmail;
  data.faction = faction;
  data.revision = incomingRev;
  data.updatedAt = Date.now();
  // Nom du P.E.T : seul /api/account/pet-pseudo le change une fois le P.E.T
  // possédé côté serveur (le premier nom est choisi à l'achat).
  if (serverData.pet?.owned === true && data.pet && typeof data.pet === "object") {
    data.pet.pseudo = String(serverData.pet.pseudo || PET_DEFAULT_NAME);
  }
  // Mines : stock tenu par le serveur seul (achat boutique / pose). Une
  // sauvegarde du jeu ne peut ni le créer ni le gonfler.
  if (serverData.mines && typeof serverData.mines === "object") data.mines = serverData.mines;
  else delete data.mines;
  // Extras en jeu (IEM / ISH / SMB / CL04K-XL) : même règle, stock serveur.
  if (serverData.extras && typeof serverData.extras === "object") data.extras = serverData.extras;
  else delete data.extras;
  // Techs (assemblage / activation) : même règle, stock serveur.
  if (serverData.techs && typeof serverData.techs === "object") data.techs = serverData.techs;
  else delete data.techs;
  // Clés booty (boutique / ouverture de box) : même règle, stock serveur.
  if (serverData.bootyKeys && typeof serverData.bootyKeys === "object") data.bootyKeys = serverData.bootyKeys;
  else delete data.bootyKeys;
  // Calendrier de la récompense quotidienne : tenu par le serveur uniquement.
  if (serverData.dailyReward && typeof serverData.dailyReward === "object") data.dailyReward = serverData.dailyReward;
  else delete data.dailyReward;
  // Quêtes journalières / hebdomadaires : réclamations tenues par le serveur.
  if (serverData.periodicQuestClaims && typeof serverData.periodicQuestClaims === "object") data.periodicQuestClaims = serverData.periodicQuestClaims;
  else delete data.periodicQuestClaims;
  // Cadenas de l'inventaire : seul /api/item-lock les pose ou les retire.
  if (Array.isArray(serverData.itemLocks)) data.itemLocks = serverData.itemLocks;
  else delete data.itemLocks;
  // Enchères : mises et gains tenus par le serveur (table auction_state).
  delete data.auction;
  // Clés vertes de fin de Galaxy Gate (completion.greenKeys) : versées ici
  // quand le compteur de complétions d'une gate monte (stock serveur, la
  // sauvegarde ne peut pas les écrire elle-même). Au plus 2 complétions
  // comptées par gate et par sauvegarde.
  let ggKeysCorrected = false;
  try {
    const before = serverData.galaxyGates?.completed || {};
    const after = data.galaxyGates?.completed || {};
    let keys = 0;
    for (const [gid, def] of Object.entries(GALAXY_GATE_DEFINITIONS)) {
      // Dimanche GG : clés vertes doublées comme le reste (heure du serveur).
      const per = Math.max(0, Math.floor(Number(def?.completion?.greenKeys) || 0))
        * (isGalaxyGateRewardEventActive(gid) ? GALAXY_GATE_EVENT_REWARD_MULTIPLIER : 1);
      if (!per) continue;
      const delta = Math.floor(Number(after[gid]) || 0) - Math.floor(Number(before[gid]) || 0);
      // Complétions au bot (compteur botCompleted) : aucun objet, donc pas de clé.
      const botDelta = Math.max(0, Math.floor(Number(data.galaxyGates?.botCompleted?.[gid]) || 0)
        - Math.floor(Number(serverData.galaxyGates?.botCompleted?.[gid]) || 0));
      const clean = Math.min(2, delta) - botDelta;
      if (delta > 0 && clean > 0) keys += clean * per;
    }
    if (keys > 0) {
      data.bootyKeys = { ...(data.bootyKeys || {}) };
      data.bootyKeys.green = Math.max(0, Math.floor(Number(data.bootyKeys.green) || 0)) + keys;
      ggKeysCorrected = true;
    }
  } catch {}
  // Les tirages sont validés par /api/modules. Une sauvegarde de jeu créée
  // juste avant un tirage ne doit jamais pouvoir remettre un ancien compteur.
  const moduleRollsCorrected = protectServerModuleDailyRolls(serverData, data);
  const questsCorrected = protectServerCompletedQuests(serverData, data);
  if (questsCorrected) console.warn(`[account] quêtes terminées restaurées pour ${me.id} (sauvegarde au journal périmé).`);
  // Un client resté ouvert ne doit pas réécrire clés ou progression effacées.
  const battlepassCorrected = clearExpiredBattlepass(data);
  // Vaisseau retiré du jeu (RETIRED_SHIPS.js) : un jeu resté sur une
  // ancienne version ne peut pas le réintroduire. Le compte est reconverti
  // et renvoyé corrigé.
  let retiredCorrected = false;
  if (accountHasRetiredShip(data)) {
    retiredCorrected = !!retireShipsInAccount(data, { addHangar: addServerHangar });
    if (retiredCorrected) console.warn(`[retired-ships] sauvegarde reconvertie pour ${me.id}.`);
  }
  for (const module of [...(Array.isArray(moduleDiff?.set) ? moduleDiff.set : []),
    ...(Array.isArray(data.inventory?.shipModules) ? data.inventory.shipModules : [])]) retireShipModule(module);
  // Journal des tirages : le client ne l'envoie plus (le serveur l'écrit).
  // Clé absente = on garde le journal serveur tel quel (borné). Reçu d'un
  // ancien client qui le porte encore : remplacement comme avant.
  try {
    data.inventory ||= {};
    if (!blobHasHistory) {
      const kept = serverData.inventory?.moduleRollHistory;
      if (Array.isArray(kept)) data.inventory.moduleRollHistory = kept.slice(-500);
      else delete data.inventory.moduleRollHistory;
    } else if (Array.isArray(data.inventory.moduleRollHistory)) {
      capServerHistory(data);
    }
  } catch {}
  // Mot de passe : le hash colonne fait foi, toute valeur entrante est ignorée
  // (changement uniquement par le lien envoyé par email).
  const pwHash = me.password_hash;
  data.password = pwHash;
  // La version de la liste de modules appartient au serveur.
  data.shipModulesRev = Math.max(0, Math.floor(Number(serverData.shipModulesRev) || 0));
  const fullModules = moduleDiff === undefined && Array.isArray(data.inventory?.shipModules) ? data.inventory.shipModules : null;
  if (data.inventory && typeof data.inventory === "object") delete data.inventory.shipModules;
  try {
    db.exec("BEGIN IMMEDIATE");
    const moduleChanges = moduleDiff !== undefined ? applyShipModuleDiff(me.id, moduleDiff)
      : fullModules ? syncShipModules(me.id, fullModules, storedShipModules(me.id)) : null;
    // Différences calculées sur une autre liste que celle du serveur : on
    // annule et le jeu refusionne depuis le compte complet.
    if (moduleDiff !== undefined && shipModuleCount(me.id) !== body.moduleCount) {
      throw Object.assign(new Error("modules"), { moduleMismatch: true });
    }
    if (moduleChanges) bumpShipModulesRev(data, me.id, moduleChanges);
    db.prepare("UPDATE users SET pseudo = ?, pseudo_norm = ?, email = ?, faction = ?, password_hash = ?, data = ?, revision = ?, updated_at = ? WHERE id = ?")
      .run(finalPseudo, norm(finalPseudo), finalEmail, faction, pwHash, accountDataJson(data, me.id), incomingRev, data.updatedAt, me.id);
    if (saveId) {
      const metadata = { id: data.id, pseudo: data.pseudo, email: data.email, faction: data.faction,
        revision: data.revision, updatedAt: data.updatedAt, shipModulesRev: data.shipModulesRev };
      db.prepare("INSERT INTO account_save_tx (user_id, save_id, request_hash, metadata, created_at) VALUES (?, ?, ?, ?, ?)")
        .run(me.id, saveId, requestHash, JSON.stringify(metadata), data.updatedAt);
      // Petits reçus seulement ; conserver les 256 dernières opérations.
      db.prepare("DELETE FROM account_save_tx WHERE user_id = ? AND save_id IN (SELECT save_id FROM account_save_tx WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET 256)")
        .run(me.id, me.id);
    }
    db.exec("COMMIT");
  } catch (error) {
    try { db.exec("ROLLBACK"); } catch {}
    if (error?.moduleMismatch) {
      res._orbitModules = null;
      console.warn(`[account] modules désynchronisés pour ${me.id} : le jeu refusionne le compte complet.`);
      return json(res, 409, { ok: false, stale: true, error: "Modules désynchronisés.", user: rowToPublic(me) });
    }
    return json(res, 409, { ok: false, error: "Pseudo ou email déjà utilisé." });
  }
  const responseUser = body.compactSave === true && saveId ? data
    : rowToPublic({ id: me.id, pseudo: finalPseudo, email: finalEmail, faction, data: accountDataJson(data, me.id) });
  return json(res, 200, { ok: true, conflict: conflict || undefined,
    ...(moduleRollsCorrected || battlepassCorrected || questsCorrected || retiredCorrected || ggKeysCorrected ? { user: responseUser } : saveResponseUser(body, responseUser)) });
}

export function handleAccountApi(req, res) {
  initAccountDb();
  let pathname = "";
  try { pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname); } catch {}
  if (!pathname.startsWith("/api/")) return false;
  const ip = clientIp(req);
  const knownModules = /^([^:]{1,128}):(\d{1,15})$/.exec(String(req.headers?.["x-orbit-modules"] || ""));
  if (knownModules) res._orbitModules = { id: knownModules[1], rev: Number(knownModules[2]) };
  if (pathname === "/api/ping" && req.method === "GET") {
    json(res, 200, { ok: true, game: "hyperion-orbit", servers: serverCount() });
    return true;
  }
  if ((pathname === "/api/register" || pathname === "/api/login") && req.method === "POST") {
    const authLimit = pathname === "/api/register" ? (process.env.NODE_TEST_CONTEXT ? 100 : 5) : 20;
    if (rateLimited(`${ip}:${pathname}`, authLimit)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    readBody(req, res, (body) => {
      try {
        if (pathname === "/api/register") handleRegister(body, res).catch(() => { try { json(res, 500, { ok: false, error: "Erreur serveur." }); } catch {} });
        else handleLogin(body, res).catch(() => { try { json(res, 500, { ok: false, error: "Erreur serveur." }); } catch {} });
      } catch {
        json(res, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname.startsWith("/api/peer/")) {
    if (req.method !== "POST" || !peerAuthorized(req)) return json(res, 404, { ok: false });
    readBody(req, res, body => {
      handlePeerRequest(pathname.slice("/api/peer/".length), body, res).catch((error) => {
        console.error("[comptes] demande de l'autre serveur :", error?.message || error);
        try { json(res, 500, { ok: false }); } catch {}
      });
    });
    return true;
  }
  const publicAuthHandlers = {
    "/api/auth/verify-email": handleVerifyEmail,
    "/api/auth/forgot-username": handleForgotUsername,
    "/api/auth/forgot-password": handleForgotPassword,
    "/api/auth/reset-password": handleResetPassword,
    "/api/auth/email-change-old": handleEmailChangeOld,
    "/api/auth/email-change-new": handleEmailChangeNew,
  };
  if (publicAuthHandlers[pathname] && req.method === "POST") {
    const strictLimit = pathname.includes("forgot") ? 5 : 15;
    if (rateLimited(`${ip}:${pathname}`, strictLimit)) return json(res, 429, { ok: false, error: "Trop de tentatives. Réessaie dans une minute." });
    readBody(req, res, body => {
      Promise.resolve(publicAuthHandlers[pathname](body, res)).catch(() => {
        try { json(res, 500, { ok: false, error: "Erreur serveur." }); } catch {}
      });
    });
    return true;
  }
  if (pathname === "/api/logout" && req.method === "POST") {
    const token = bearerToken(req);
    if (token) {
      try { db.prepare("DELETE FROM sessions WHERE token = ? OR token = ?").run(sessionKey(token), token); } catch {}
    }
    return json(res, 200, { ok: true });
  }
  if (pathname === "/api/me" && req.method === "GET") {
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    return json(res, 200, { ok: true, user: rowToPublic(me) });
  }
  // Vérification légère de la session (le jeu l'appelle régulièrement pour
  // se déconnecter tout seul après un changement d'email ou de mot de passe).
  if (pathname === "/api/session" && req.method === "GET") {
    const me = authUser(req);
    return me ? json(res, 200, { ok: true }) : json(res, 401, { ok: false, error: "Session invalide." });
  }
  if (pathname === "/api/rankings" && req.method === "GET") {
    // Classement GENERAL public : tous les comptes (grade + pseudo +
    // points UNIQUEMENT, kills/xp/honneur restent cachés côté client).
    // Points = kills PvP * 10 (0 si aucun) + xp_total / 1000 + honneur_total / 100.
    try {
      if (rateLimited(`${ip}:/api/rankings`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
      // Classement identique pour tous : recalculé au plus toutes les 30 s.
      if (Date.now() - generalRankingCache.at < 30_000) return json(res, 200, generalRankingCache.body);
      // SQLite extrait seulement ces champs : parser en JS 2000 comptes
      // complets gelait la boucle de jeu à chaque ouverture du classement.
      const rows = db.prepare(`SELECT u.pseudo AS pseudo, s.kills AS kills,
          json_extract(u.data, '$.stats.rankPoints', '$.stats.honor', '$.stats.exp', '$.faction',
            '$.winter.frostPoints', '$.winter.frostPeriod') AS fields
        FROM users u LEFT JOIN pvp_stats s ON s.user_id = u.id LIMIT 2000`).all();
      const list = [];
      for (const r of rows) {
        const kills = Math.max(0, Math.floor(Number(r.kills) || 0));
        let rankPoints = 0, honor = 0;
        let totalExp = 0;
        let totalHonneur = 0;
        let faction = "";
        let frostPoints = 0;
        try {
          const [rawRankPoints, rawHonor, rawExp, rawFaction, rawFrost, rawFrostPeriod] = JSON.parse(r.fields || "[]");
          rankPoints = Math.max(0, Math.floor(Number(rawRankPoints) || 0));
          honor = Math.max(0, Math.floor(Number(rawHonor) || 0));
          // XP / honneur TOTAUX du compte pour les points de classement.
          const te = Math.floor(Number(rawExp));
          if (Number.isFinite(te) && te >= 0) totalExp = te;
          const th = Math.floor(Number(rawHonor));
          if (Number.isFinite(th) && th >= 0) totalHonneur = th;
          const fa = String(rawFaction || "").toLowerCase();
          if (fa === "mmo" || fa === "eic" || fa === "vru") faction = fa;
          // GG d'hiver : points givrés du classement Winter en cours (box de Noël).
          frostPoints = winterPeriodFrostPoints({ frostPoints: rawFrost, frostPeriod: rawFrostPeriod });
        } catch {}
        list.push({
          pseudo: String(r.pseudo || "Pilote").slice(0, 20),
          points: kills * 10 + Math.floor(totalExp / 1000 + totalHonneur / 100),
          exp: totalExp,
          honor: totalHonneur,
          rankPoints, faction,
          frostPoints,
          _kills: kills,
        });
      }
      list.sort((a, b) => b.points - a.points || b._kills - a._kills);
      const rowFields = ({ pseudo, points, exp, rankPoints, honor, faction, frostPoints }) =>
        ({ pseudo, points, exp: exp || 0, rankPoints, honor, faction, frostPoints: frostPoints || 0 });
      // ✅ classement Winter : top 100 par points givrés.
      const winterTop = list.filter((row) => row.frostPoints > 0)
        .sort(compareWinterStanding)
        .slice(0, 100).map(rowFields);
      const body = { ok: true, list: list.slice(0, 100).map(rowFields), winter: winterTop };
      generalRankingCache = { at: Date.now(), body };
      return json(res, 200, body);
    } catch {
      return json(res, 500, { ok: false, error: "Erreur serveur." });
    }
  }
  if (pathname === "/api/advent" && req.method === "GET") {
    // Calendrier de l'Avent : jour courant + portes déjà ouvertes.
    if (rateLimited(`${ip}:/api/advent`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    const r = getAdventStatus(me.id);
    if (!r.ok) return json(res, 500, { ok: false, error: "Erreur serveur." });
    return json(res, 200, r);
  }
  if (pathname === "/api/advent/claim" && req.method === "POST") {
    // Ouverture de la porte du jour (voir claimAdventDoor).
    if (rateLimited(`${ip}:/api/advent/claim`, 20)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    const r = claimAdventDoor(me.id);
    if (!r.ok) {
      const msg = r.error === "ALREADY" ? "Porte du jour déjà ouverte."
        : r.error === "CLOSED" ? "Le calendrier de l'Avent est fermé."
        : "Erreur serveur.";
      return json(res, r.error === "ALREADY" ? 409 : r.error === "CLOSED" ? 400 : r.error === "NOT_FOUND" ? 404 : 500, { ok: false, error: msg });
    }
    return json(res, 200, { ok: true, day: r.day, reward: r.reward, user: r.user });
  }
  if (pathname === "/api/winter/claim" && req.method === "POST") {
    // Gains de fin de classement Winter (voir claimWinterRankingRewards).
    if (rateLimited(`${ip}:/api/winter/claim`, 30)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    const r = claimWinterRankingRewards(me.id);
    if (!r.ok) return json(res, r.error === "NOT_FOUND" ? 404 : 500, { ok: false, error: "Erreur serveur." });
    return json(res, 200, { ok: true, rewards: r.rewards, user: r.user || undefined });
  }
  if (pathname === "/api/pvp/me" && req.method === "GET") {
    // Stats PvP personnelles (tableau Destruction Joueurs).
    try {
      if (rateLimited(`${ip}:/api/pvp/me`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      initAccountDb();
      const row = db.prepare("SELECT kills, xp, honneur FROM pvp_stats WHERE user_id = ?").get(String(me.id)) || { kills: 0, xp: 0, honneur: 0 };
      let petKills = 0;
      try {
        const pr = db.prepare("SELECT kills FROM pvp_pet_kills WHERE user_id = ?").get(String(me.id));
        petKills = Math.max(0, Math.floor(Number(pr?.kills) || 0));
      } catch {}
      let ships = {};
      try {
        for (const r of db.prepare("SELECT ship, kills, xp, honneur FROM pvp_ship_kills WHERE user_id = ?").all(String(me.id))) {
          ships[String(r.ship || "").toLowerCase()] = {
            kills: Math.max(0, Math.floor(Number(r.kills) || 0)),
            xp: Math.max(0, Math.floor(Number(r.xp) || 0)),
            honneur: Math.max(0, Math.floor(Number(r.honneur) || 0)),
          };
        }
      } catch {}
      return json(res, 200, {
        ok: true,
        kills: Math.max(0, Math.floor(Number(row.kills) || 0)),
        xp: Math.max(0, Math.floor(Number(row.xp) || 0)),
        honneur: Math.max(0, Math.floor(Number(row.honneur) || 0)),
        petKills,
        ships,
      });
    } catch {
      return json(res, 500, { ok: false, error: "Erreur serveur." });
    }
  }
  if (pathname === "/api/pseudo-free" && req.method === "GET") {
    // Disponibilite d'un pseudo (renommage) : hors soi, insensible a la casse.
    if (rateLimited(`${ip}:/api/pseudo-free`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    let pseudo = "";
    try { pseudo = String(new URL(req.url, "http://localhost").searchParams.get("pseudo") || "").trim(); } catch {}
    if (pseudo.length < 3 || pseudo.length > 32) return json(res, 200, { ok: true, free: false });
    if (pseudo === me.pseudo) return json(res, 200, { ok: true, free: false, yours: true });
    const clash = db.prepare("SELECT id FROM users WHERE pseudo = ?").get(pseudo);
    if (clash || !peerReady()) return json(res, 200, { ok: true, free: !clash });
    peerTaken({ pseudo, id: me.id }).then((out) => json(res, 200, { ok: true, free: !out.pseudo }));
    return true;
  }
  if (pathname === "/api/galaxy-gates" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/galaxy-gates`, 180)) return json(res, 429, { ok: false, error: "Trop d'operations, reessaie dans un instant." });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        const result = applyServerGalaxyGateOperation(data, body);
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        return json(res, 200, { ok: true, user: data, ...result });
      } catch (error) {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, error?.client ? 409 : 500, { ok: false, error: error?.client ? error.message : "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname === "/api/skylab" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/skylab`, 120)) return json(res, 429, { ok: false, error: "Trop d'operations, reessaie dans un instant." });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        const result = applyServerSkylabOperation(data, body, Date.now());
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        return json(res, 200, { ok: true, user: data, ...result });
      } catch (error) {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, error?.client ? 409 : 500, { ok: false, error: error?.client ? error.message : "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname === "/api/modules" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/modules`, 120)) return json(res, 429, { ok: false, error: "Trop d'operations, reessaie dans un instant." });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        const changes = newShipModuleChanges();
        const result = applyServerModuleOperation(data, body, row.id, changes);
        bumpShipModulesRev(data, row.id, changes);
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        return json(res, 200, { ok: true, user: data, ...result });
      } catch (error) {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, error?.client ? 409 : 500, { ok: false, error: error?.client ? error.message : "Erreur serveur.", ...(error?.quota && typeof error.quota === "object" ? { quota: error.quota } : null) });
      }
    });
    return true;
  }
  if (pathname === "/api/production" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/production`, 180)) return json(res, 429, { ok: false, error: "Trop d'operations, reessaie dans un instant." });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      const action = String(body?.action || "");
      const recipeId = String(body?.recipeId || "");
      const requested = Math.floor(Number(body?.quantity ?? 1));
      if (action !== "refineChain" && (!recipeId || !Number.isSafeInteger(requested) || requested < 1 || requested > 1_000_000)) return json(res, 400, { ok: false, error: "Operation invalide." });
      let inTx = false;
      let afterCommit = null;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        let result;
        if (action === "refine") {
          const recipe = getRefineryRecipe(recipeId);
          if (!recipe) throw Object.assign(new Error("Recette introuvable."), { client: true });
          data.inventory ||= {}; data.inventory.resources ||= {};
          const refined = refineOreOutput(data.inventory.resources, recipe, requested);
          if (refined.quantity <= 0) throw Object.assign(new Error("Minerais insuffisants."), { client: true });
          for (const [resourceId, amount] of Object.entries(recipe.inputs)) data.inventory.resources[resourceId] = Math.max(0, Math.floor(Number(data.inventory.resources[resourceId]) || 0)) - Math.max(0, Math.floor(Number(amount) || 0)) * refined.quantity;
          data.inventory.resources[recipe.output.id] = Math.max(0, Math.floor(Number(data.inventory.resources[recipe.output.id]) || 0)) + refined.gained;
          result = { recipeId: recipe.id, quantity: refined.quantity, gained: refined.gained };
        } else if (action === "refineChain") {
        // Raffinage auto groupé : TOUTE la chaîne (10 passes max) + chargement
        // des équipements entrelacé, en UNE transaction et UN aller-retour.
        // Sans ça, l'auto envoyait jusqu'à 60 requêtes séquentielles par cycle.
        data.inventory ||= {}; data.inventory.resources ||= {}; data.upgrades ||= {};
        const selections = {};
        if (body?.selections && typeof body.selections === "object") {
          for (const [k, v] of Object.entries(body.selections)) selections[String(k)] = String(v ?? "");
        }
        let cursors = {};
        if (body?.cursors && typeof body.cursors === "object") {
          for (const [k, v] of Object.entries(body.cursors)) {
            const n = Math.floor(Number(v) || 0);
            if (Number.isFinite(n) && n >= 0) cursors[String(k)] = n;
          }
        }
        const chargeSelected = () => {
          let moved = 0;
          const plan = planAutoUpgradeCharges(data.inventory.resources, selections, cursors, data.upgrades);
          cursors = plan.cursors || cursors;
          for (const { slot, ore, amount } of plan.charges) {
            const cur = data.upgrades[slot] || {};
            const owned = Math.max(0, Math.floor(Number(data.inventory.resources[ore]) || 0));
            const qty = Math.max(0, Math.min(Math.floor(Number(amount) || 0), owned, upgradeOreCapacity(data.upgrades, slot, ore)));
            if (qty <= 0) continue;
            data.inventory.resources[ore] = owned - qty;
            data.upgrades[slot] = String(cur.ore) === String(ore)
              ? { ore, stock: Math.max(0, Math.floor(Number(cur.stock) || 0)) + qty * 10 }
              : { ore, stock: qty * 10 };
            moved += qty;
          }
          return moved;
        };
        let total = 0, chargedTotal = chargeSelected();
        const byRecipe = {};
        for (let pass = 0; pass < 10; pass++) {
          let progress = 0;
          for (const recipe of REFINERY_RECIPES) {
            const refined = refineOreOutput(data.inventory.resources, recipe, 1_000_000);
            if (refined.quantity <= 0) continue;
            for (const [resourceId, amount] of Object.entries(recipe.inputs)) data.inventory.resources[resourceId] = Math.max(0, Math.floor(Number(data.inventory.resources[resourceId]) || 0) - Math.max(0, Math.floor(Number(amount) || 0)) * refined.quantity);
            data.inventory.resources[recipe.output.id] = Math.max(0, Math.floor(Number(data.inventory.resources[recipe.output.id]) || 0)) + refined.gained;
            progress += refined.gained;
            byRecipe[recipe.id] = (byRecipe[recipe.id] || 0) + refined.gained;
            chargedTotal += chargeSelected();
          }
          total += progress;
          if (progress <= 0) break;
        }
        if (total <= 0 && chargedTotal <= 0) throw Object.assign(new Error("Rien à raffiner."), { client: true });
        result = { gained: total, charged: chargedTotal, byRecipe, cursors };
      } else if (action === "craft") {
          const recipe = getCraftingRecipe(recipeId);
          if (!recipe) throw Object.assign(new Error("Recette introuvable."), { client: true });
          result = applyServerCraft(data, recipe, requested);
          if (result.error) throw Object.assign(new Error(result.error), { client: true });
        } else if (action === "firework") {
          if (!Object.hasOwn(FIREWORK_TYPES, recipeId)) throw Object.assign(new Error("Feu d'artifice inconnu."), { client: true });
          data.inventory ||= {}; data.inventory.resources ||= {};
          const owned = Math.max(0, Math.floor(Number(data.inventory.resources[recipeId]) || 0));
          if (owned < 1) throw Object.assign(new Error("Aucun feu d'artifice de ce type."), { client: true });
          if (!fireworkLauncher) throw Object.assign(new Error("Serveur de jeu indisponible."), { client: true });
          const launch = fireworkLauncher(String(me.id), recipeId);
          if (!launch?.ok) throw Object.assign(new Error(launch?.error || "Impossible de poser le feu ici."), { client: true });
          data.inventory.resources[recipeId] = owned - 1;
          afterCommit = launch.fire;
          result = { firework: recipeId, stock: owned - 1 };
        } else if (action === "mine") {
          // Mine : stock serveur (data.mines), pose par le serveur de jeu.
          if (!Object.hasOwn(MINE_TYPES, recipeId)) throw Object.assign(new Error("Mine inconnue."), { client: true });
          data.mines ||= {};
          const owned = Math.max(0, Math.floor(Number(data.mines[recipeId]) || 0));
          if (owned < 1) throw Object.assign(new Error("Aucune mine de ce type."), { client: true });
          if (!mineLayer) throw Object.assign(new Error("Serveur de jeu indisponible."), { client: true });
          const lay = mineLayer(String(me.id), recipeId);
          if (!lay?.ok) throw Object.assign(new Error(lay?.error || "Impossible de poser la mine ici."), { client: true });
          data.mines[recipeId] = owned - 1;
          afterCommit = lay.fire;
          result = { mine: recipeId, stock: owned - 1 };
        } else throw Object.assign(new Error("Operation inconnue."), { client: true });
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        if (afterCommit) { try { afterCommit(); } catch {} }
        return json(res, 200, { ok: true, user: data, ...result });
      } catch (error) {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, error?.client ? 409 : 500, { ok: false, error: error?.client ? error.message : "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname === "/api/shop/sell" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/shop/sell`, 120)) return json(res, 429, { ok: false, error: "Trop de ventes, reessaie dans un instant." });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      // Une vente, ou plusieurs d'un coup (items) : tout passe ou rien.
      const many = Array.isArray(body?.items);
      const sales = (many ? body.items : [body]).map(sale => ({
        kind: ["ammo", "module", "ore"].includes(sale?.kind) ? sale.kind : "equipment",
        id: String(sale?.id || ""), quantity: Math.floor(Number(sale?.quantity ?? 1)),
      }));
      if (!sales.length || sales.length > SELL_MAX_ITEMS || (many && sales.some(sale => sale.kind === "ore"))
        || sales.some(({ id, quantity }) => !id || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > SELL_MAX_QUANTITY)) {
        return json(res, 400, { ok: false, error: "Vente invalide." });
      }
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        data.inventory ||= {}; data.inventory.counts ||= {}; data.inventory.resources ||= {};
        const sellChanges = newShipModuleChanges();
        const sold = sales.map((sale, index) => {
          try { return sellAccountItem(data, row.id, { ...sale, force: body?.force === true, trader: body?.trader === true }, sellChanges); }
          catch (error) { error.failedIndex = index; throw error; }
        });
        const gain = sold.reduce((sum, sale) => sum + sale.gain, 0);
        const stripped = sold.reduce((sum, sale) => sum + sale.stripped, 0);
        data.credits = Math.max(0, Math.floor(Number(data.credits) || 0)) + gain;
        bumpShipModulesRev(data, row.id, sellChanges);
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        return json(res, 200, { ok: true, user: data, quantity: sold[0].quantity, gain, gained: gain, gainEach: sold[0].gainEach, stripped });
      } catch (error) {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, error?.client ? 409 : 500, { ok: false, error: error?.client ? error.message : "Erreur serveur.", failedIndex: error?.failedIndex });
      }
    });
    return true;
  }
  if (pathname === "/api/auction/bid" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/auction/bid`, 120)) return json(res, 429, { ok: false, error: "Doucement sur les mises…" });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      try {
        const out = auctionBidHandler?.({ key: body?.key, amount: body?.amount, cycle: body?.cycle }, { accountId: String(me.id), pseudo: me.pseudo });
        return json(res, out?.ok ? 200 : 409, out || { ok: false, error: "Lot indisponible." });
      } catch (error) {
        console.warn("[multi:auction] mise :", error?.message || error);
        return json(res, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname === "/api/item-lock" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/item-lock`, 120)) return json(res, 429, { ok: false, error: "Trop d'operations, reessaie dans un instant." });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        const refused = setItemLocks(data, body?.keys, body?.locked === true);
        if (refused) throw Object.assign(new Error(refused), { client: true });
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        return json(res, 200, { ok: true, user: data });
      } catch (error) {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, error?.client ? 409 : 500, { ok: false, error: error?.client ? error.message : "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname === "/api/shop/buy" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/shop/buy`, 120)) return json(res, 429, { ok: false, error: "Trop d'achats, reessaie dans un instant." });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      const item = findCatalogItem(String(body?.itemId || ""));
      // Exemplaire amélioré ("id@niveau") : jamais en vente directe.
      if (!item || item.shopHidden === true || parseUpgradeId(body?.itemId).suffixed) return json(res, 400, { ok: false, error: "Article non vendu en boutique." });
      const rawQuantity = Number(body?.quantity ?? 1);
      if (!Number.isSafeInteger(rawQuantity) || rawQuantity < 1 || rawQuantity > 1_000_000) {
        return json(res, 400, { ok: false, error: "Quantite invalide." });
      }
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        const purchase = applyCatalogPurchase(data, item, rawQuantity, { petPseudo: body?.petPseudo });
        if (purchase.error) {
          db.exec("ROLLBACK"); inTx = false;
          return json(res, 409, { ok: false, error: purchase.error, user: rowToPublic(row) });
        }
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        return json(res, 200, { ok: true, user: data, ...purchase });
      } catch {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  // Récompense quotidienne (calendrier de la semaine, tirage du lundi) :
  // état et réclamation, le serveur décide seul du jour et donne les objets
  // (SRC/DATA/DAILY_REWARD.js). Un jour manqué est perdu.
  if (pathname === "/api/daily-reward" && req.method === "GET") {
    if (rateLimited(`${ip}:/api/daily-reward`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans un instant." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    let data = {};
    try { data = JSON.parse(me.data || "{}") || {}; } catch { data = {}; }
    return json(res, 200, { ok: true, state: dailyRewardState(data.dailyReward) });
  }
  if (pathname === "/api/daily-reward/claim" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/daily-reward`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans un instant." });
    readBody(req, res, () => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        const state = dailyRewardState(data.dailyReward);
        if (!state.claimable) {
          db.exec("ROLLBACK"); inTx = false;
          return json(res, 409, { ok: false, error: "Récompense du jour déjà réclamée.", state });
        }
        const rewards = state.rewards[state.day - 1] || [];
        for (const reward of rewards) {
          const item = findCatalogItem(reward.itemId);
          const out = item ? applyCatalogPurchase(data, item, reward.quantity, { free: true }) : { error: "Objet introuvable." };
          if (out?.error) throw new Error(out.error);
        }
        data.dailyReward = { week: state.week, claimed: [...state.claimed, state.day] };
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        return json(res, 200, { ok: true, user: data, day: state.day, rewards, state: dailyRewardState(data.dailyReward) });
      } catch {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  // Quêtes journalières / hebdomadaires (SRC/DATA/PERIODIC_QUESTS.js) :
  // missions du terminal (id pq_<quête>_<période>) suivies par le jeu dans
  // quests.active ; le serveur vérifie que la mission est de la période en
  // cours, remplie et pas encore réclamée, donne la récompense (crédits,
  // EXP, honneur, objets) et la range dans quests.completed.
  if (pathname === "/api/periodic-quests/claim" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/periodic-quests`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans un instant." });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      const id = String(body?.id || "").slice(0, 60);
      const mission = findPeriodicMission(id);
      const quest = mission ? periodicQuestById(mission.poolId) : null;
      const periods = periodicQuestPeriods();
      if (!mission || !quest) return json(res, 400, { ok: false, error: "Quête terminée ou inconnue." });
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        const claims = normalizePeriodicClaims(data.periodicQuestClaims, periods);
        if (claims.claimed.includes(quest.id)) {
          db.exec("ROLLBACK"); inTx = false;
          return json(res, 409, { ok: false, error: "Récompense de quête déjà réclamée.", claims });
        }
        // Progression : celle sauvegardée, ou celle envoyée avec la demande
        // (sauvegarde du jeu pas encore arrivée).
        const saved = Math.floor(Number(data.quests?.active?.[id]?.o1) || 0);
        const sent = Math.floor(Number(body?.progress) || 0);
        if (Math.max(saved, sent) < quest.amount) {
          db.exec("ROLLBACK"); inTx = false;
          return json(res, 409, { ok: false, error: "Quête pas encore remplie.", claims });
        }
        const amount = (v) => Math.max(0, Math.floor(Number(v) || 0));
        data.credits = amount(data.credits) + amount(quest.reward.credits);
        data.stats ||= { honor: 0, exp: 0, rankPoints: 0, lifetimeKills: 0 };
        data.stats.exp = amount(data.stats.exp) + amount(quest.reward.exp);
        data.stats.honor = Math.floor(Number(data.stats.honor) || 0) + amount(quest.reward.honor);
        data.stats.rankPoints = calculateRankPoints(data.stats);
        for (const reward of quest.reward.items) {
          const item = findCatalogItem(reward.itemId);
          const out = item ? applyCatalogPurchase(data, item, reward.quantity, { free: true }) : { error: "Objet introuvable." };
          if (out?.error) throw new Error(out.error);
        }
        // Mission rendue : terminée, plus en cours.
        if (!data.quests || typeof data.quests !== "object" || Array.isArray(data.quests)) data.quests = {};
        if (!Array.isArray(data.quests.completed)) data.quests.completed = [];
        data.quests.completed = data.quests.completed.filter((qid) => !isPeriodicMissionId(qid) || findPeriodicMission(String(qid)));
        if (!data.quests.completed.includes(id)) data.quests.completed.push(id);
        if (data.quests.active && typeof data.quests.active === "object") delete data.quests.active[id];
        if (data.quests.abandoned && typeof data.quests.abandoned === "object") delete data.quests.abandoned[id];
        delete data.periodicQuests;
        data.periodicQuestClaims = { day: periods.day, week: periods.week, claimed: [...claims.claimed, quest.id] };
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        return json(res, 200, { ok: true, user: data, id, daily: mission.periodic === "daily", reward: quest.reward });
      } catch {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname === "/api/upgrade" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/upgrade`, 180)) return json(res, 429, { ok: false, error: "Trop d'operations, reessaie dans un instant." });
    readBody(req, res, (body) => {
      const me = authUser(req);
      if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
      const itemId = String(body?.itemId || "").slice(0, 128);
      const quantity = Math.floor(Number(body?.quantity ?? 1));
      if (!itemId || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10_000) return json(res, 400, { ok: false, error: "Operation invalide." });
      let inTx = false;
      try {
        db.exec("BEGIN IMMEDIATE"); inTx = true;
        const row = db.prepare("SELECT * FROM users WHERE id = ?").get(me.id);
        if (!row) throw new Error("Compte introuvable");
        const data = rowToPublic(row);
        const result = applyItemUpgrade(data, itemId, quantity, findCatalogItem, { equipped: body?.equipped === true, method: body?.method === "alt" ? "alt" : "credits" });
        if (result.error) {
          db.exec("ROLLBACK"); inTx = false;
          return json(res, 409, { ok: false, error: result.error, user: rowToPublic(row) });
        }
        const now = Date.now();
        const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
        data.revision = revision; data.updatedAt = now;
        db.prepare("UPDATE users SET data = ?, revision = ?, updated_at = ? WHERE id = ?")
          .run(accountDataJson(data, row.id), revision, now, row.id);
        db.exec("COMMIT"); inTx = false;
        return json(res, 200, { ok: true, user: data, ...result });
      } catch {
        if (inTx) { try { db.exec("ROLLBACK"); } catch {} }
        return json(res, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname === "/api/save" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/save`, SAVE_RATE_LIMIT)) return json(res, 429, { ok: false, error: "Trop de sauvegardes, reessaie dans un instant." });
    readBody(req, res, (body) => {
      try { handleSave(req, body, res).catch(() => { try { json(res, 500, { ok: false, error: "Erreur serveur." }); } catch {} }); } catch {
        json(res, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname === "/api/account/status" && req.method === "GET") {
    if (rateLimited(`${ip}:${pathname}`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    return json(res, 200, accountIdentityStatus(me));
  }
  const identityMatch = /^\/api\/account\/(pseudo|login|pet-pseudo|email|password)$/.exec(pathname);
  if (identityMatch && req.method === "POST") {
    if (rateLimited(`${ip}:${pathname}`, 10)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    readBody(req, res, (body) => {
      try { handleAccountIdentity(req, body, res, identityMatch[1]).catch(() => { try { json(res, 500, { ok: false, error: "Erreur serveur." }); } catch {} }); }
      catch { json(res, 500, { ok: false, error: "Erreur serveur." }); }
    });
    return true;
  }
  if (pathname === "/api/friends" && (req.method === "GET" || req.method === "POST" || req.method === "DELETE")) {
    if (rateLimited(`${ip}:/api/friends`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    if (req.method === "GET") {
      return json(res, 200, { ok: true, friends: listFriends(me.id) });
    }
    readBody(req, res, (body) => {
      try {
        if (req.method === "POST") {
          // Demande d'ami : l'autre doit accepter (pas d'ajout direct).
          const r = sendFriendRequest(me.id, body?.pseudo);
          if (!r.ok) {
            const msg = r.error === "NOT_FOUND" ? "Pilote introuvable."
              : r.error === "SELF" ? "Tu ne peux pas t'ajouter toi-même."
              : r.error === "ALREADY" ? "Déjà dans tes amis."
              : r.error === "SENT" ? "Demande déjà envoyée."
              : r.error === "YOU_BLOCKED" ? "Tu as bloqué ce pilote : débloque-le d'abord."
              : r.error === "BLOCKED" ? "Demande impossible." : "Erreur serveur.";
            const code = r.error === "NOT_FOUND" ? 404 : (r.error === "SELF" || r.error === "BLOCKED" || r.error === "YOU_BLOCKED") ? 400 : 409;
            return json(res, code, { ok: false, error: msg });
          }
          return json(res, 200, { ok: true, to: r.to, mutual: r.mutual === true ? true : undefined });
        }
        const r = removeFriend(me.id, body?.pseudo ?? body?.id);
        return json(res, 200, { ok: true });
      } catch {
        json(res, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  if (pathname === "/api/friends/sent" && req.method === "GET") {
    if (rateLimited(`${ip}:/api/friends`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    return json(res, 200, { ok: true, sent: getSentFriendRequests(me.id) });
  }
  if (pathname === "/api/friends/blocks" && (req.method === "GET" || req.method === "POST" || req.method === "DELETE")) {
    if (rateLimited(`${ip}:/api/friends`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    if (req.method === "GET") return json(res, 200, { ok: true, blocked: listBlocked(me.id) });
    readBody(req, res, (body) => {
      try {
        const r = req.method === "POST" ? blockUser(me.id, body?.pseudo) : unblockUser(me.id, body?.pseudo);
        if (!r.ok) {
          const msg = r.error === "NOT_FOUND" ? "Pilote introuvable." : r.error === "SELF" ? "Tu ne peux pas te bloquer toi-même." : "Erreur serveur.";
          return json(res, r.error === "NOT_FOUND" ? 404 : 400, { ok: false, error: msg });
        }
        return json(res, 200, { ok: true, pseudo: (r.blocked || r.unblocked)?.pseudo, id: (r.blocked || r.unblocked)?.id, wasFriend: r.wasFriend === true });
      } catch { json(res, 500, { ok: false, error: "Erreur serveur." }); }
    });
    return true;
  }
  // Signalement d'un pilote (fenêtre Amis > Signaler). Rien d'automatique :
  // le dossier arrive dans le panneau admin.
  if (pathname === "/api/reports" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/reports`, 10)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    readBody(req, res, (body) => {
      try {
        const r = createPlayerReport(me, body);
        if (!r.ok) return json(res, r.status || 400, { ok: false, error: r.error });
        return json(res, 200, { ok: true, pseudo: r.pseudo });
      } catch { json(res, 500, { ok: false, error: "Erreur serveur." }); }
    });
    return true;
  }
  if (pathname === "/api/friends/cancel" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/friends`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    readBody(req, res, (body) => {
      try {
        const r = cancelFriendRequest(me.id, body?.pseudo);
        if (!r.ok) return json(res, r.error === "NOT_FOUND" ? 404 : 500, { ok: false, error: r.error === "NOT_FOUND" ? "Pilote introuvable." : "Erreur serveur." });
        return json(res, 200, { ok: true });
      } catch { json(res, 500, { ok: false, error: "Erreur serveur." }); }
    });
    return true;
  }
  if (pathname === "/api/friends/requests" && req.method === "GET") {
    if (rateLimited(`${ip}:/api/friends`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    return json(res, 200, { ok: true, requests: getFriendRequests(me.id) });
  }
  if ((pathname === "/api/friends/accept" || pathname === "/api/friends/decline") && req.method === "POST") {
    if (rateLimited(`${ip}:/api/friends`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    readBody(req, res, (body) => {
      try {
        const target = body?.pseudo ?? body?.id ?? body?.fromId;
        if (pathname === "/api/friends/accept") {
          const r = acceptFriendRequest(me.id, target);
          if (!r.ok) return json(res, 404, { ok: false, error: "Demande introuvable." });
          return json(res, 200, { ok: true, friend: r.friend });
        }
        declineFriendRequest(me.id, target);
        return json(res, 200, { ok: true });
      } catch {
        json(res, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  // --- Clans : fiche, création, candidatures, rangs ---
  if (pathname === "/api/clans/me" && req.method === "GET") {
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    return json(res, 200, { ok: true, clan: getMyClan(me.id) });
  }
  if (pathname === "/api/clans/list" && req.method === "GET") {
    if (rateLimited(`${ip}:/api/clans`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    return json(res, 200, { ok: true, clans: listClans() });
  }
  if (pathname === "/api/clans/my-applications" && req.method === "GET") {
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    return json(res, 200, { ok: true, applications: getMyApplications(me.id) });
  }
  if (pathname === "/api/clans/info" && req.method === "GET") {
    if (rateLimited(`${ip}:/api/clans`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    let tag = "";
    try { tag = String(new URL(req.url, "http://localhost").searchParams.get("tag") || ""); } catch {}
    const info = getClanInfo(tag);
    if (!info) return json(res, 404, { ok: false, error: "Clan introuvable." });
    return json(res, 200, { ok: true, clan: info });
  }
  if (pathname === "/api/clans" && req.method === "POST") {
    if (rateLimited(`${ip}:/api/clans`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    readBody(req, res, (body) => {
      try {
        const r = createClan(me.id, body?.name, body?.tag, body?.description);
        if (!r.ok) {
          const msg = r.error === "ALREADY" ? "Tu es déjà dans un clan."
            : r.error === "NAME" ? "Le nom du clan ne peut pas être vide."
            : r.error === "TAG" ? "Le tag du clan ne peut pas être vide."
            : r.error === "TAG_LONG" ? "Le tag du clan fait 5 caractères maximum."
            : r.error === "TAKEN" ? "Ce tag est déjà pris." : "Erreur serveur.";
          return json(res, r.error === "TAKEN" || r.error === "ALREADY" ? 409 : 400, { ok: false, error: msg });
        }
        return json(res, 200, { ok: true, clan: r.clan });
      } catch { json(res, 500, { ok: false, error: "Erreur serveur." }); }
    });
    return true;
  }
  if (pathname === "/api/clans/bases" && req.method === "GET") {
    if (rateLimited(`${ip}:/api/clans/bases`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    return json(res, 200, { ok: true, ...getClanBases(me.id) });
  }
  if (pathname === "/api/clans/ranking" && req.method === "GET") {
    if (rateLimited(`${ip}:/api/clans`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    return json(res, 200, { ok: true, ranking: listClanRanking() });
  }
  if ((pathname === "/api/clans/motd" || pathname === "/api/clans/bank/deposit" || pathname === "/api/clans/bank/withdraw") && req.method === "POST") {
    if (rateLimited(`${ip}:/api/clans`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    readBody(req, res, (body) => {
      try {
        if (pathname === "/api/clans/motd") {
          const r = setClanMotd(me.id, body?.text);
          if (!r.ok) return json(res, r.error === "NOCLAN" ? 404 : 403, { ok: false, error: r.error === "NOCLAN" ? "Tu n'es dans aucun clan." : "Droit édition requis." });
          return json(res, 200, { ok: true, motd: r.motd, motdAt: r.motdAt });
        }
        const bankError = (r) => r.error === "AMOUNT" ? "Montant invalide."
          : r.error === "NOCLAN" ? "Tu n'es dans aucun clan."
          : r.error === "NOCASH" ? "Crédits insuffisants."
          : r.error === "BANK" ? "Banque du clan insuffisante."
          : r.error === "RIGHTS" ? "Droit banque requis."
          : r.error === "NOT_FOUND" ? "Pilote introuvable."
          : r.error === "NOMEMBER" ? "Ce pilote n'est pas dans ton clan."
          : r.error === "LIMIT" ? `Plafond atteint : ${r.target} peut encore recevoir ${Math.floor(Number(r.allowance) || 0).toLocaleString("fr-FR")} crédits (+50 000 000 par jour passé dans le clan).`
          : "Erreur serveur.";
        if (pathname === "/api/clans/bank/deposit") {
          const r = clanBankDeposit(me.id, body?.amount);
          if (!r.ok) return json(res, r.error === "SERVER" ? 500 : 400, { ok: false, error: bankError(r) });
          return json(res, 200, { ok: true, amount: r.amount, bank: r.bank, user: r.user });
        }
        const r = clanBankWithdraw(me.id, body?.pseudo, body?.amount);
        if (!r.ok) return json(res, r.error === "SERVER" ? 500 : r.error === "RIGHTS" ? 403 : 400, { ok: false, error: bankError(r) });
        return json(res, 200, { ok: true, amount: r.amount, bank: r.bank, target: r.target, targetId: r.targetId, user: r.user || undefined });
      } catch { json(res, 500, { ok: false, error: "Erreur serveur." }); }
    });
    return true;
  }
  if (pathname === "/api/clans/relations" && req.method === "GET") {
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    const r = getClanRelations(me.id);
    if (!r.ok) return json(res, 404, { ok: false, error: "Tu n'es dans aucun clan." });
    return json(res, 200, { ok: true, active: r.active, incoming: r.incoming, outgoing: r.outgoing });
  }
  if ((pathname === "/api/clans/apply" || pathname === "/api/clans/cancel" || pathname === "/api/clans/accept" || pathname === "/api/clans/decline"
    || pathname === "/api/clans/leave" || pathname === "/api/clans/kick" || pathname === "/api/clans/assign"
    || pathname === "/api/clans/rank-manage" || pathname === "/api/clans/open" || pathname === "/api/clans/transfer"
    || pathname === "/api/clans/dissolve" || pathname === "/api/clans/diplo" || pathname === "/api/clans/diplo/respond"
    || pathname === "/api/clans/diplo/end" || pathname === "/api/clans/rename"
    || pathname === "/api/clans/description") && req.method === "POST") {
    if (rateLimited(`${ip}:/api/clans`, 60)) return json(res, 429, { ok: false, error: "Trop de tentatives, reessaie dans une minute." });
    const me = authUser(req);
    if (!me) return json(res, 401, { ok: false, error: "Session invalide." });
    readBody(req, res, (body) => {
      try {
        if (pathname === "/api/clans/apply") {
          const r = applyToClan(me.id, body?.tag);
          if (!r.ok) {
            const msg = r.error === "INCLAN" ? "Tu es déjà dans un clan."
              : r.error === "APPLIED" ? "Candidature déjà envoyée."
              : r.error === "FULL" ? "Clan plein (30 max)."
              : r.error === "CLOSED" ? "Recrutement fermé pour ce clan."
              : r.error === "NONE" ? "Clan introuvable." : "Erreur serveur.";
            const code = r.error === "NONE" ? 404 : (r.error === "INCLAN" || r.error === "APPLIED" || r.error === "FULL") ? 409 : 400;
            return json(res, code, { ok: false, error: msg });
          }
          return json(res, 200, { ok: true, clan: r.clan });
        }
        if (pathname === "/api/clans/cancel") {
          cancelApplication(me.id, body?.tag);
          return json(res, 200, { ok: true });
        }
        if (pathname === "/api/clans/accept") {
          const r = acceptClanApplication(me.id, body?.pseudo);
          if (!r.ok) {
            const msg = r.error === "NOT_FOUND" ? "Pilote introuvable."
              : r.error === "INCLAN" ? "Ce pilote est déjà dans un clan."
              : r.error === "FULL" ? "Clan plein (30 max)."
              : r.error === "RIGHTS" ? "Seuls le chef et les officiers acceptent."
              : r.error === "NOCLAN" ? "Tu n'es dans aucun clan."
              : "Candidature introuvable.";
            const code = r.error === "NOT_FOUND" || r.error === "NONE" ? 404 : (r.error === "INCLAN" || r.error === "FULL") ? 409 : 400;
            return json(res, code, { ok: false, error: msg });
          }
          return json(res, 200, { ok: true, member: r.member });
        }
        if (pathname === "/api/clans/decline") {
          const r = declineClanApplication(me.id, body?.pseudo);
          if (!r.ok) return json(res, 400, { ok: false, error: "Refus impossible." });
          return json(res, 200, { ok: true, member: r.member });
        }
        if (pathname === "/api/clans/leave") {
          const r = leaveClan(me.id);
          if (!r.ok) return json(res, 404, { ok: false, error: "Tu n'es dans aucun clan." });
          return json(res, 200, { ok: true, dissolved: r.dissolved === true });
        }
        if (pathname === "/api/clans/kick") {
          const r = kickClanMember(me.id, body?.pseudo);
          if (!r.ok) {
            const msg = r.error === "NOT_FOUND" ? "Pilote introuvable."
              : r.error === "SELF" ? "Tu ne peux pas t'exclure toi-même (quitte le clan)."
              : r.error === "NOMEMBER" ? "Pas membre de ton clan."
              : r.error === "RIGHTS" ? "Droits insuffisants."
              : "Erreur serveur.";
            return json(res, r.error === "NOT_FOUND" || r.error === "NOMEMBER" ? 404 : 400, { ok: false, error: msg });
          }
          return json(res, 200, { ok: true, kicked: r.kicked });
        }
        if (pathname === "/api/clans/assign") {
          const r = assignClanRank(me.id, body?.pseudo, body?.rank);
          if (!r.ok) {
            const msg = r.error === "NOT_FOUND" ? "Pilote introuvable."
              : r.error === "NOMEMBER" ? "Pas membre de ton clan."
              : r.error === "RANK" ? "Rang inexistant."
              : "Attribution impossible (chef uniquement).";
            return json(res, r.error === "NOT_FOUND" || r.error === "NOMEMBER" || r.error === "RANK" ? 404 : 400, { ok: false, error: msg });
          }
          return json(res, 200, { ok: true, member: r.member, rank: r.rank });
        }
        if (pathname === "/api/clans/rank-manage") {
          const r = manageClanRank(me.id, body?.action, body?.name, body?.newName, body?.rights);
          if (!r.ok) {
            const msg = r.error === "TAKEN" ? "Rang déjà existant."
              : r.error === "RESERVED" ? "Nom réservé."
              : r.error === "RANK" ? "Rang inexistant."
              : r.error === "NAME" ? "Nom de rang invalide (2-20 lettres)."
              : "Gestion impossible (chef uniquement).";
            return json(res, 400, { ok: false, error: msg });
          }
          return json(res, 200, { ok: true });
        }
        if (pathname === "/api/clans/open") {
          const r = setClanOpen(me.id, body?.open === true);
          if (!r.ok) return json(res, 400, { ok: false, error: "Modification impossible (droit édition requis)." });
          return json(res, 200, { ok: true, open: r.open });
        }
        if (pathname === "/api/clans/transfer") {
          const r = transferClanLeadership(me.id, body?.pseudo);
          if (!r.ok) return json(res, 400, { ok: false, error: "Transfert impossible (chef uniquement, membre du clan)." });
          return json(res, 200, { ok: true, member: r.member });
        }
        if (pathname === "/api/clans/dissolve") {
          const r = dissolveClan(me.id);
          if (!r.ok) return json(res, 400, { ok: false, error: "Dissolution impossible (chef uniquement)." });
          return json(res, 200, { ok: true });
        }
        if (pathname === "/api/clans/diplo") {
          const r = proposeDiplo(me.id, body?.tag, body?.kind);
          if (!r.ok) {
            const msg = r.error === "NONE" ? "Clan introuvable."
              : r.error === "SELF" ? "Pas de diplomatie avec ton propre clan."
              : r.error === "EXISTS" ? "Relation déjà existante (romps-la d'abord)."
              : r.error === "KIND" ? "Type invalide (alliance, nap, war)."
              : r.error === "RIGHTS" ? "Droit diplomatie requis."
              : "Erreur serveur.";
            return json(res, r.error === "NONE" ? 404 : 400, { ok: false, error: msg });
          }
          return json(res, 200, { ok: true, war: r.war === true, rel: r.rel });
        }
        if (pathname === "/api/clans/diplo/respond") {
          const r = respondDiplo(me.id, body?.id, body?.accept === true);
          if (!r.ok) return json(res, 400, { ok: false, error: "Réponse impossible." });
          return json(res, 200, { ok: true, declined: r.declined === true, ended: r.ended === true });
        }
        if (pathname === "/api/clans/diplo/end") {
          const r = endDiplo(me.id, body?.id);
          if (!r.ok) return json(res, 400, { ok: false, error: "Rupture impossible." });
          return json(res, 200, { ok: true, ended: r.ended === true, requested: r.requested === true, retracted: r.retracted === true });
        }
        if (pathname === "/api/clans/rename") {
          const field = body?.field === "tag" ? "tag" : body?.field === "name" ? "name" : "";
          const r = renameClan(me.id, field, body?.value);
          if (!r.ok) {
            let wait = "";
            if (r.error === "COOLDOWN") {
              const left = Math.max(0, Number(r.until) - Date.now());
              const h = Math.floor(left / 3600_000), m = Math.ceil((left % 3600_000) / 60_000);
              wait = h > 0 ? `${h} h ${m} min` : `${m} min`;
            }
            const msg = r.error === "COOLDOWN" ? `Un seul changement par 24 h — réessaie dans ${wait}.`
              : r.error === "RIGHTS" ? "Seul le chef peut renommer le clan."
              : r.error === "TAKEN" ? "Ce tag est déjà pris."
              : r.error === "TAG_LONG" ? `Tag trop long (${CLAN_TAG_CREATE_MAX} caractères max).`
              : r.error === "TAG" ? "Tag invalide."
              : r.error === "NAME" ? "Nom invalide."
              : r.error === "SAME" ? "C'est déjà la valeur actuelle."
              : r.error === "NOCLAN" ? "Tu n'es dans aucun clan."
              : "Erreur serveur.";
            return json(res, r.error === "TAKEN" ? 409 : r.error === "COOLDOWN" ? 429 : 400, { ok: false, error: msg });
          }
          return json(res, 200, { ok: true, tag: r.tag, name: r.name });
        }
        const r = setClanDescription(me.id, body?.description);
        if (!r.ok) return json(res, 400, { ok: false, error: "Description impossible (droit édition requis)." });
        return json(res, 200, { ok: true });
      } catch { json(res, 500, { ok: false, error: "Erreur serveur." }); }
    });
    return true;
  }
  if (pathname.startsWith("/api/")) {
    json(res, 404, { ok: false, error: "Inconnu." });
    return true;
  }
  return false;
}

// =========================================================================
// Outils du panneau admin : inventaire, dons/retraits d'objets, actions de
// compte, journal des joueurs, historique des actions admin, statistiques.
// Chaque écriture bumpe la révision : le client adopte la version serveur
// à sa prochaine synchro (comme adminGiveCredits).
// =========================================================================
const PLAYER_LOG_KEEP = 3000;
const ADMIN_LOG_KEEP = 20000;
let adminTablesReady = false;
function ensureAdminTables() {
  initAccountDb();
  if (adminTablesReady) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS player_logs (
      user_id TEXT NOT NULL,
      at INTEGER NOT NULL,
      type TEXT NOT NULL,
      text TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_player_logs_user ON player_logs(user_id, at);
    CREATE TABLE IF NOT EXISTS admin_log (
      at INTEGER NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL,
      detail TEXT NOT NULL,
      ok INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_admin_log_at ON admin_log(at);
  `);
  adminTablesReady = true;
}

// Compte visé par id ("u_xxx" ou id brut) ou par pseudo.
function adminFindRow(target) {
  const raw = String(target ?? "").trim();
  if (!raw) return null;
  const accountId = raw.startsWith("u_") ? raw.slice(2) : raw;
  return db.prepare("SELECT * FROM users WHERE id = ?").get(accountId) || findUserRowByPseudo(raw);
}
function adminParseData(row) {
  let data = {};
  try { data = JSON.parse(row.data || "{}") || {}; } catch { return {}; }
  return attachShipModules(data, String(row.id));
}
function adminWriteData(row, data, extraSql = "", extraArgs = []) {
  const now = Date.now();
  const revision = Math.max(Math.floor(Number(data.revision) || 0), Number(row.revision) || 0) + 1;
  data._adminWriteToken = randomBytes(12).toString("hex");
  data.revision = revision;
  data.updatedAt = now;
  db.prepare(`UPDATE users SET data = ?, revision = ?, updated_at = ?${extraSql} WHERE id = ?`)
    .run(accountDataJson(data, row.id), revision, now, ...extraArgs, row.id);
  return revision;
}
const adminWho = (row) => ({ id: String(row.id), pid: `u_${String(row.id)}`, pseudo: String(row.pseudo || "Pilote").slice(0, 20) });
const adminInt = (value) => Math.floor(Number(String(value ?? "").replace(/[\s_  ]/g, "")) || 0);

// Catalogue pour les listes du panneau (noms lisibles, catégories).
let adminCatalogCache = null;
export function adminCatalog() {
  if (adminCatalogCache) return adminCatalogCache;
  const items = [];
  const ammo = [], rockets = [];
  for (const [category, list] of Object.entries(CATALOG)) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item?.id) continue;
      items.push({ id: String(item.id), name: String(item.name || item.id), category,
        unique: !!(item.ship?.id || item.design?.id || item.petDesign?.id || item.pet?.id || item.drone || item.formation) });
      for (const id of Object.keys(item.give?.ammo || {})) if (id !== "x1") ammo.push({ id, name: String(item.code || item.name || id) });
      for (const id of Object.keys(item.give?.rockets || {})) rockets.push({ id, name: String(item.name || id).replace(/^Roquette\s+/i, "") });
    }
  }
  adminCatalogCache = {
    items,
    ammo: [{ id: "x1", name: "LCB-10" }, ...ammo],
    rockets,
    resources: Object.values(RESOURCE_TYPES).map((r) => ({ id: r.id, name: r.name })),
    boosters: BOOSTERS.map((b) => ({ id: b.id, name: `${b.name}${b.code ? ` (${b.code})` : ""}` })),
    formations: DRONE_FORMATIONS.map((f) => ({ id: f.id, name: f.name })),
    droneTypes: Object.entries(DRONE_TYPES).map(([id, d]) => ({ id, name: d.name || id })),
  };
  return adminCatalogCache;
}

// Lecture seule : ce que possède le joueur, sans secrets (mot de passe,
// email, jetons).
export function adminInventory(target) {
  try {
    initAccountDb();
    const row = adminFindRow(target);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const d = adminParseData(row);
    const inv = d.inventory || {};
    const positive = (obj) => Object.fromEntries(Object.entries(obj || {})
      .filter(([, v]) => Number(v) !== 0 && Number.isFinite(Number(v))).map(([k, v]) => [k, Math.floor(Number(v))]));
    const fitOf = (fit) => ({
      lasers: (fit?.lasers || []).filter(Boolean), gens: (fit?.gens || []).filter(Boolean),
      extras: (fit?.extras || []).filter(Boolean), particle: (fit?.particle || []).filter(Boolean), shipMods: (fit?.shipMods || []).filter(Boolean).length,
    });
    const now = Date.now();
    return {
      ok: true, ...adminWho(row),
      faction: String(row.faction || d.faction || ""), email: row.email ? maskEmail(row.email) : "",
      createdAt: Number(row.created_at) || 0, updatedAt: Number(row.updated_at) || 0, revision: Number(row.revision) || 0,
      credits: Math.max(0, Math.floor(Number(d.credits) || 0)),
      stats: { exp: Math.floor(Number(d.stats?.exp) || 0), honor: Math.floor(Number(d.stats?.honor) || 0),
        rankPoints: Math.floor(Number(d.stats?.rankPoints) || 0), kills: Math.floor(Number(d.stats?.lifetimeKills) || 0) },
      activeShip: String(d.ship || ""),
      ships: Array.isArray(inv.ships) ? inv.ships.map(String) : [],
      designs: Array.isArray(inv.shipDesigns) ? inv.shipDesigns.map(String) : [],
      hangars: (Array.isArray(d.hangars) ? d.hangars : []).filter((h) => h && typeof h === "object").map((h) => ({
        id: String(h.id || ""), shipId: String(h.shipId || ""), active: h.active === true,
        activeConfig: Number(h.activeConfig) === 2 ? 2 : 1, lastMap: String(h.lastMap || ""),
        fits: { 1: fitOf(h.fits?.["1"] || h.fit), 2: fitOf(h.fits?.["2"]) },
      })),
      counts: positive(inv.counts),
      shipModules: (Array.isArray(inv.shipModules) ? inv.shipModules : []).map((m) => ({
        id: String(m?.id || ""), shipId: String(m?.shipId || ""), tier: String(m?.tier || ""), rarity: String(m?.rarity || ""),
        bonuses: (m?.bonuses || []).map((b) => ({ stat: String(b?.stat || ""), pct: Number(b?.pct) || 0 })),
      })),
      ammo: positive(d.ammo && Object.fromEntries(Object.entries(d.ammo).filter(([k]) => k !== "active"))),
      rockets: positive(d.rockets),
      resources: positive(inv.resources),
      boosters: {
        stock: positive(d.boosters?.stock),
        active: Object.fromEntries(Object.entries(d.boosters?.active || {}).filter(([, until]) => Number(until) > now).map(([k, v]) => [k, Number(v)])),
      },
      upgrades: d.upgrades || {},
      drones: {
        activeFormation: String(d.drones?.activeFormation || "standard"),
        formations: Array.isArray(d.drones?.formations) ? d.drones.formations.map(String) : [],
        items: (Array.isArray(d.drones?.items) ? d.drones.items : []).map((x) => ({ id: String(x?.id || ""), type: String(x?.type || ""), level: Number(x?.level) || 1 })),
      },
      pet: d.pet?.owned ? { id: String(d.pet.id || ""), pseudo: String(d.pet.pseudo || ""), level: getPetLevel(d.pet.exp), fuel: Math.floor(Number(d.pet.fuel) || 0) } : null,
      galaxyGates: { energy: Math.floor(Number(d.galaxyGates?.energy) || 0), completed: positive(d.galaxyGates?.completed) },
      titles: Array.isArray(d.titles?.unlocked) ? d.titles.unlocked.map(String) : [],
    };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Don d'un objet du catalogue : même effet qu'un achat en boutique (vaisseau
// avec son hangar, P.E.T, drone, formation, booster, munitions...), gratuit.
export function adminGiveItem(target, itemId, quantity = 1) {
  try {
    initAccountDb();
    const row = adminFindRow(target);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const item = findCatalogItem(String(itemId || ""));
    if (!item) return { ok: false, error: "Objet introuvable." };
    const qty = Math.max(1, Math.min(1_000_000, adminInt(quantity) || 1));
    const data = adminParseData(row);
    if (item.droneDesign?.id) {
      data.inventory ||= {}; data.inventory.counts ||= {};
      data.inventory.counts[item.id] = Math.max(0, Math.floor(Number(data.inventory.counts[item.id]) || 0)) + qty;
    } else {
      const credits = Math.max(0, Math.floor(Number(data.credits) || 0));
      data.credits = Number.MAX_SAFE_INTEGER;
      const result = applyCatalogPurchase(data, item, qty);
      data.credits = credits;
      if (result?.error) return { ok: false, error: result.error };
    }
    const revision = adminWriteData(row, data);
    return { ok: true, ...adminWho(row), itemId: item.id, name: String(item.name || item.id), quantity: qty, revision };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Ajuste un stock chiffré (positif = ajoute, négatif = retire, jamais < 0).
const ADMIN_STOCK_KINDS = {
  count: (d) => ((d.inventory ||= {}).counts ||= {}),
  ammo: (d) => (d.ammo ||= {}),
  rocket: (d) => (d.rockets ||= {}),
  resource: (d) => ((d.inventory ||= {}).resources ||= {}),
  boosterStock: (d) => ((d.boosters ||= {}).stock ||= {}),
};
export function adminAdjustStock(target, kind, id, delta) {
  try {
    initAccountDb();
    const row = adminFindRow(target);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const bag = ADMIN_STOCK_KINDS[kind];
    const key = String(id || "").slice(0, 64);
    const change = adminInt(delta);
    if (!bag || !key || key === "active") return { ok: false, error: "Paramètres invalides." };
    if (!change || Math.abs(change) > 1e12) return { ok: false, error: "Quantité invalide." };
    const data = adminParseData(row);
    const store = bag(data);
    const before = Math.max(0, Math.floor(Number(store[key]) || 0));
    const after = Math.max(0, before + change);
    if (after > 0) store[key] = after; else delete store[key];
    // Un module de vaisseau vendu/retiré sort aussi de la liste "connue".
    if (kind === "count" && after <= 0 && Array.isArray(data.inventory?.modules)) {
      data.inventory.modules = data.inventory.modules.filter((value) => value !== key);
    }
    const revision = adminWriteData(row, data);
    return { ok: true, ...adminWho(row), kind, id: key, before, after, revision };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Retire un objet unique (vaisseau, design, formation, drone, module de
// vaisseau). Le vaisseau actif ne peut pas être retiré.
export function adminRemoveOwned(target, kind, id) {
  try {
    initAccountDb();
    const row = adminFindRow(target);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const key = String(id || "").slice(0, 128);
    const data = adminParseData(row);
    data.inventory ||= {};
    let removed = false;
    if (kind === "ship") {
      const active = (data.hangars || []).find((h) => h?.active);
      if (active && String(active.shipId) === key) return { ok: false, error: "Vaisseau actif : change d'abord de vaisseau (ou utilise Débloquer)." };
      const ships = Array.isArray(data.inventory.ships) ? data.inventory.ships : [];
      data.inventory.ships = ships.filter((s) => String(s) !== key);
      data.hangars = (data.hangars || []).filter((h) => String(h?.shipId) !== key);
      removed = data.inventory.ships.length !== ships.length;
    } else if (kind === "design") {
      const list = Array.isArray(data.inventory.shipDesigns) ? data.inventory.shipDesigns : [];
      data.inventory.shipDesigns = list.filter((s) => String(s) !== key);
      removed = data.inventory.shipDesigns.length !== list.length;
    } else if (kind === "formation") {
      if (key === "standard") return { ok: false, error: "La formation standard ne se retire pas." };
      const list = Array.isArray(data.drones?.formations) ? data.drones.formations : [];
      if (data.drones) {
        data.drones.formations = list.filter((s) => String(s) !== key);
        if (data.drones.activeFormation === key) data.drones.activeFormation = "standard";
        removed = data.drones.formations.length !== list.length;
      }
    } else if (kind === "drone") {
      const list = Array.isArray(data.drones?.items) ? data.drones.items : [];
      if (data.drones) {
        data.drones.items = list.filter((x) => String(x?.id) !== key);
        removed = data.drones.items.length !== list.length;
      }
    } else if (kind === "shipModule") {
      const changes = newShipModuleChanges();
      removeShipModule(row.id, key, changes);
      removed = bumpShipModulesRev(data, row.id, changes);
      if (removed) for (const hangar of data.hangars || []) {
        for (const fit of [hangar?.fit, hangar?.fits?.["1"], hangar?.fits?.["2"]]) {
          if (Array.isArray(fit?.shipMods)) fit.shipMods = fit.shipMods.map((m) => (m === key ? null : m));
        }
      }
    } else return { ok: false, error: "Type invalide." };
    if (!removed) return { ok: false, error: "Objet non possédé." };
    const revision = adminWriteData(row, data);
    return { ok: true, ...adminWho(row), kind, id: key, revision };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Place le vaisseau actif sur une carte (joueur hors ligne : appliqué à sa
// prochaine connexion). La carte et les coordonnées sont validées par
// l'appelant (MULTI_SERVER connaît les dimensions des cartes).
export function adminSetPosition(target, map, x, y) {
  try {
    initAccountDb();
    const row = adminFindRow(target);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const mapId = String(map || "").toLowerCase().slice(0, 32);
    if (!mapId || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) return { ok: false, error: "Position invalide." };
    const data = adminParseData(row);
    // Compte jamais joué : pas encore de hangar, rien à déplacer.
    const hangar = (data.hangars || []).find((h) => h?.active) || (data.hangars || [])[0];
    if (hangar) Object.assign(hangar, { lastMap: mapId, lastPos: { x: Number(x), y: Number(y) } });
    if (data.eternalGate && typeof data.eternalGate === "object") data.eternalGate.inRun = false;
    const revision = adminWriteData(row, data);
    return { ok: true, ...adminWho(row), map: mapId, x: Number(x), y: Number(y), revision };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Renommage par l'admin (pseudo en jeu, pas celui de connexion) : mêmes
// règles que le joueur, sans délai ni mot de passe.
export function adminRename(target, value) {
  try {
    initAccountDb();
    const row = adminFindRow(target);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const next = String(value || "").trim();
    if (next.length < 3 || next.length > 32 || !IDENTITY_NAME_RE.test(next)) return { ok: false, error: "Pseudo invalide (3 à 32 caractères autorisés)." };
    if (next === row.pseudo) return { ok: false, error: "C'est déjà son pseudo." };
    if (db.prepare("SELECT 1 FROM users WHERE pseudo = ? AND id != ?").get(next, row.id)) return { ok: false, error: "Ce pseudo est déjà utilisé." };
    const data = adminParseData(row);
    const before = String(row.pseudo || "");
    data.pseudo = next;
    try {
      adminWriteData(row, data, ", pseudo = ?, pseudo_norm = ?", [next, norm(next)]);
    } catch { return { ok: false, error: "Ce pseudo est déjà utilisé." }; }
    return { ok: true, id: String(row.id), pid: `u_${String(row.id)}`, before, pseudo: next };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Changement de firme : le vaisseau actif repart à la base de la nouvelle firme.
export function adminSetFaction(target, faction) {
  try {
    initAccountDb();
    const row = adminFindRow(target);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const next = norm(faction);
    if (!FACTIONS.has(next)) return { ok: false, error: "Firme invalide." };
    const data = adminParseData(row);
    const before = norm(data.faction || row.faction);
    if (before === next) return { ok: false, error: "Déjà dans cette firme." };
    data.faction = next;
    if (data.pet && typeof data.pet === "object") data.pet.faction = next;
    const hangar = (data.hangars || []).find((h) => h?.active) || (data.hangars || [])[0];
    if (hangar) Object.assign(hangar, { lastMap: `${getFaction(next).sector}-1`, lastPos: getFactionBaseSpawn(next) });
    adminWriteData(row, data, ", faction = ?", [next]);
    return { ok: true, ...adminWho(row), before, faction: next };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// Mot de passe temporaire (affiché une seule fois à l'admin) ; toutes les
// sessions du compte sont fermées.
export async function adminResetPassword(target) {
  try {
    initAccountDb();
    const row = adminFindRow(target);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const temp = `orbit-${randomBytes(5).toString("hex")}`;
    const hash = await hashPassword(temp);
    const data = adminParseData(row);
    if ("password" in data) data.password = hash;
    adminWriteData(row, data, ", password_hash = ?", [hash]);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(row.id);
    peerPush("password", { id: row.id, hash });
    return { ok: true, ...adminWho(row), password: temp };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// --- Journal des joueurs (copie serveur de la fenêtre "journal" du jeu) ---
let playerLogWrites = 0;
export function appendPlayerLogs(accountId, entries) {
  try {
    ensureAdminTables();
    const uid = String(accountId || "");
    if (!uid || !Array.isArray(entries) || !entries.length) return 0;
    const insert = db.prepare("INSERT INTO player_logs (user_id, at, type, text) VALUES (?, ?, ?, ?)");
    const now = Date.now();
    let count = 0;
    for (const entry of entries.slice(0, 50)) {
      const text = String(entry?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
      if (!text) continue;
      // Horodatage client accepté s'il est plausible (file d'attente hors ligne).
      const at = Number(entry?.at);
      const stamp = Number.isFinite(at) && at <= now + 60_000 && at >= now - 86_400_000 ? Math.floor(at) : now;
      insert.run(uid, stamp, String(entry?.type || "info").slice(0, 16), text);
      count++;
    }
    playerLogWrites += count;
    if (playerLogWrites >= 500) {
      playerLogWrites = 0;
      db.prepare(`DELETE FROM player_logs WHERE rowid IN (SELECT rowid FROM player_logs WHERE user_id = ? ORDER BY at DESC LIMIT -1 OFFSET ${PLAYER_LOG_KEEP})`).run(uid);
    }
    return count;
  } catch { return 0; }
}
export function adminPlayerLogs(target, { before = 0, limit = 200, q = "", type = "" } = {}) {
  try {
    ensureAdminTables();
    const row = adminFindRow(target);
    if (!row) return { ok: false, error: "Compte introuvable." };
    const where = ["user_id = ?"], args = [String(row.id)];
    if (Number(before) > 0) { where.push("at < ?"); args.push(Math.floor(Number(before))); }
    if (type) { where.push("type = ?"); args.push(String(type).slice(0, 16)); }
    if (q) { where.push("text LIKE ?"); args.push(`%${String(q).slice(0, 60).replace(/[%_]/g, "")}%`); }
    const size = Math.max(1, Math.min(500, Math.floor(Number(limit) || 200)));
    const logs = db.prepare(`SELECT at, type, text FROM player_logs WHERE ${where.join(" AND ")} ORDER BY at DESC LIMIT ${size}`).all(...args);
    return { ok: true, ...adminWho(row), logs, more: logs.length === size };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// --- Historique des actions admin ---
export function adminLogAction(action, target, detail, ok) {
  try {
    ensureAdminTables();
    db.prepare("INSERT INTO admin_log (at, action, target, detail, ok) VALUES (?, ?, ?, ?, ?)")
      .run(Date.now(), String(action || "").slice(0, 40), String(target || "").slice(0, 40), String(detail || "").slice(0, 500), ok ? 1 : 0);
    if (Math.random() < 0.01) db.prepare(`DELETE FROM admin_log WHERE rowid IN (SELECT rowid FROM admin_log ORDER BY at DESC LIMIT -1 OFFSET ${ADMIN_LOG_KEEP})`).run();
  } catch {}
}
export function adminActionLog({ before = 0, limit = 200, q = "" } = {}) {
  try {
    ensureAdminTables();
    const where = [], args = [];
    if (Number(before) > 0) { where.push("at < ?"); args.push(Math.floor(Number(before))); }
    if (q) { where.push("(target LIKE ? OR action LIKE ? OR detail LIKE ?)"); const like = `%${String(q).slice(0, 60).replace(/[%_]/g, "")}%`; args.push(like, like, like); }
    const size = Math.max(1, Math.min(500, Math.floor(Number(limit) || 200)));
    const list = db.prepare(`SELECT at, action, target, detail, ok FROM admin_log ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY at DESC LIMIT ${size}`).all(...args);
    return { ok: true, list: list.map((r) => ({ ...r, ok: r.ok === 1 })), more: list.length === size };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}

// --- Statistiques globales (lecture de tous les comptes) ---
export function adminStats() {
  try {
    initAccountDb();
    // SQLite extrait seulement ces champs : parser tous les comptes complets
    // en JS gelait la boucle de jeu plusieurs secondes.
    const rows = db.prepare(`SELECT id, pseudo, faction, created_at, updated_at,
        json_extract(data, '$.credits', '$.stats.exp', '$.stats.honor', '$.stats.lifetimeKills', '$.faction', '$.ship') AS fields,
        (SELECT json_extract(h.value, '$.shipId') FROM json_each(users.data, '$.hangars') h
          WHERE json_extract(h.value, '$.active') = 1 LIMIT 1) AS activeShip
      FROM users`).all();
    const now = Date.now(), day = 86_400_000;
    const factions = {}, ships = {}, createdByDay = {}, activeByDay = {};
    const players = [];
    let credits = 0, exp = 0, honor = 0;
    for (const r of rows) {
      let fields = [];
      try { fields = JSON.parse(r.fields || "[]") || []; } catch {}
      const [rawCredits, rawExp, rawHonor, rawKills, rawFaction, rawShip] = fields;
      const p = { pseudo: String(r.pseudo || ""), id: `u_${r.id}`,
        credits: Math.max(0, Math.floor(Number(rawCredits) || 0)), exp: Math.floor(Number(rawExp) || 0),
        honor: Math.floor(Number(rawHonor) || 0), kills: Math.floor(Number(rawKills) || 0) };
      players.push(p);
      credits += p.credits; exp += p.exp; honor += p.honor;
      const f = norm(r.faction || rawFaction) || "?";
      factions[f] = (factions[f] || 0) + 1;
      const ship = String(r.activeShip || rawShip || "?");
      const base = String(getShipDesignBaseId(ship) || ship);
      ships[base] = (ships[base] || 0) + 1;
      const created = Number(r.created_at) || 0, updated = Number(r.updated_at) || 0;
      if (now - created < 14 * day) { const k = new Date(created).toISOString().slice(0, 10); createdByDay[k] = (createdByDay[k] || 0) + 1; }
      if (now - updated < 14 * day) { const k = new Date(updated).toISOString().slice(0, 10); activeByDay[k] = (activeByDay[k] || 0) + 1; }
    }
    const top = (field) => [...players].sort((a, b) => b[field] - a[field]).slice(0, 10);
    return {
      ok: true, accounts: rows.length, active24h: rows.filter((r) => now - Number(r.updated_at || 0) < day).length,
      active7d: rows.filter((r) => now - Number(r.updated_at || 0) < 7 * day).length,
      totals: { credits, exp, honor }, factions, ships: Object.entries(ships).sort((a, b) => b[1] - a[1]).slice(0, 12),
      createdByDay, activeByDay,
      top: { credits: top("credits"), exp: top("exp"), honor: top("honor"), kills: top("kills") },
    };
  } catch { return { ok: false, error: "Erreur serveur." }; }
}
