// En premier : capture la console (journal serveur du panneau admin).
import { netSalvoPlan } from "../SRC/CORE/NET_SALVO.js";
import { SERVER_ID, peerAdmin, peerAuthorized, peerServers } from "./PEER_ACCOUNTS.js";
import { GAME_SERVERS } from "../SRC/DATA/SERVERS.js";
import { clientIp } from "./CLIENT_IP.js";
import { readServerLog } from "./SERVER_LOG.js";
import { ETERNAL_INFINITE_MODE } from "../SRC/CORE/GALAXY_GATES.js";
import { FIREWORK_TYPES, FIREWORK_FUSE_MS, FIREWORK_EXPLOSION_SPEED } from "../SRC/DATA/FIREWORKS.js";
import { EMOTE_COOLDOWN_MS, SPRAY_COOLDOWN_MS, SPRAY_DURATION_MS, getEmoteType, getSprayType } from "../SRC/DATA/EMOTES.js";
import { MINE_TYPES, MINE_EFFECTS, MINE_ARM_MS, MINE_TRIGGER_RADIUS, MINE_BLAST_RADIUS, MINE_LIFETIME_MS, MINE_PLACE_COOLDOWN_MS, MINE_MAX_PER_PLAYER } from "../SRC/DATA/MINES.js";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { brotliCompress, gzip, constants as zlibConstants } from "node:zlib";
import { readFile, stat, mkdir, writeFile, rename } from "node:fs/promises";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { WebSocketServer } from "ws";
import { discordWebhookUrl, startDiscordAnnounce } from "./DISCORD_ANNOUNCE.js";
import { ZoneNpcSim, syncHitacSnowEvent, syncSundayEvent, syncWinterEvent } from "./NPC_ROOM.js";
import { isMindfireType, mindfireSunType } from "../NPC/NPC_MINDFIRE.js";
import { HITAC_SNOW_MAPS, HITAC_SNOW_TYPE, HITAC_SNOW_MINION_TYPE } from "../NPC/NPC_HITAC_SNOW.js";
import { WINTER_MAPS, isWinterEventActive } from "../NPC/NPC_WINTER.js";
import { isThanksgivingActive } from "../SRC/DATA/THANKSGIVING.js";
import {
  ANTICHEAT as AC,
  acBucket,
  acStrike,
  acHealTake,
  acAuditWindow,
  acRecordCollection,
  acPoolResize,
  acRecordViolation,
  acStaleCorrection,
} from "./ANTICHEAT.js";
const {
  AC_HIT_CAP, AC_HIT_REFILL, AC_DMG_CAP, AC_DMG_REFILL,
  AC_PVP_HIT_CAP, AC_PVP_HIT_REFILL, AC_PVP_DMG_CAP, AC_PVP_DMG_REFILL,
  HEAL_BUDGET_RATE, HEAL_BUDGET_CAP,
  PET_LEASH,
} = AC;
import { tickLowRaid, getLowRaidState, lowRaidHomeReturnOpen, lowRaidJoinable, lowRaidIdle, dropLowRaid, exportLowRaid, importLowRaid } from "./LOW_RAID.js";
import { tickQzRaid, getQzRaidState, qzRaidHomeReturnOpen, qzRaidJoinable, qzRaidIdle, dropQzRaid, exportQzRaid, importQzRaid } from "./QZ_RAID.js";
import { tickHadesRaid, getHadesRaidState, hadesRaidHomeReturnOpen, hadesRaidJoinable, hadesRaidIdle, dropHadesRaid, exportHadesRaid, importHadesRaid, hadesRaidKeepMs, hadesRaidContinueSpot } from "./HADES_RAID.js";
import { tickWinterGate, getWinterGateState, persistWinterGate, winterGateRejoin, winterGateRejoinSpot } from "./WINTER_GATE.js";
import { damagePlayerLayers } from "../COMBAT/COMBAT_RULES.js";
import { handleAccountApi, setAuctionBidHandler, getAccountGameplayData, verifyWsToken, recordPvpKill, recordPvpPetKill, awardNpcKill, awardPvpKill, flushNpcRewards, grantSundayModule, grantSundayTickets, grantSundayAmmo, grantStrikeConsolation, setFireworkLauncher, setMineLayer, consumeExtra, consumeTech, spendBaseRepairCredits, consumeBootyKey, grantBootyStock, grantBootySpecial, listFriends, friendFollowers, findUserByPseudo, hasFriendRequest, isBlockedBy, clanIdOfUser, clanTagOfUser, clanMemberUserIds, setClanPresenceProvider, setClanBasesProvider, onClanTagRenamed, recordClanWarKill, adminGiveCredits, adminGiveExperience, adminGiveHonor, adminGiveModule, adminGiveTitle, adminListAccounts, adminDebugAccount, adminDeleteAccount, adminResetGalaxyGate, adminGiveGalaxyGate, adminDroneDesigns, adminGiveDroneDesign, adminShipFamilies, adminCatalog, adminInventory, adminGiveItem, adminAdjustStock, adminRemoveOwned, adminSetPosition, adminRename, adminSetFaction, adminResetPassword, adminGenerateAccount, appendPlayerLogs, adminPlayerLogs, adminLogAction, adminActionLog, adminStats, setReportContextProvider, adminListReports, adminSetReportStatus } from "./ACCOUNT_SERVER.js";
import { pilotSkillMults } from "../SRC/DATA/PILOT_SKILLS.js";
import { techKeyForSkill } from "../SRC/DATA/TECHS.js";
import { BASE_REPAIR, baseRepairCost } from "../SRC/DATA/HOMEBASE_MODULES.js";
import { combatProfile, validateCombatHit, syncDeclaredFormation, accountWithFormation } from "./COMBAT_PROFILE.js";
import { profileAbilityCooldown } from "../DRONE/DRONE_DESIGNS.js";
import { CORROSIVE_PEN_SEC, CORROSIVE_PEN_BONUS } from "../SRC/DATA/SHIP_EXTRAS.js";
import { selectNpcSnapshot } from "./NPC_SNAPSHOT.js";
import { updateClockGuard, stopRejectedMotion } from "./CLOCK_GUARD.js";
import { takeMovement, useMovementAbility, stopMovementAbility, syncMovementAbility, movementSpeed, usePhaseOut, shipOwnsAbility, dashTargetKey, isMovementAbilityKey } from "./MOVEMENT_RULES.js";
import { isAbilityFxBroadcastable, pruneAbilityFxMap, isExecutionAbility, EXEC_WINDOW_MS, EXEC_AURA_GRACE_MS, EXEC_HIT_CAP_PVP, healSpecFor, HEAL_MIN_INTERVAL_MS, fxDebuffsOn } from "../SRC/CORE/ABILITY_FX.js";
import { hostileAbility, unlimitedAbilityRange } from "../SRC/CORE/ABILITY_COMBAT_RULES.js";
import { getAbilityInfo, HYPERION_QA_DAMAGE } from "../SHIP/SHIP_ABILITIES.js";
import { ROCKET_TYPES } from "../COMBAT/ROCKET_TYPES.js";
import { syncDisarrayShield, syncDisruptorEffects, laserDisrupted, redirectedPlayer } from "./DISRUPTOR_RULES.js";
import { tempestBackupActive, tempestBackupReady, triggerTempestBackup, expireTempestBackup, validateVoltChain } from "./TEMPEST_RULES.js";
import { abilityDamage, activeAbility, fortifyActive, triggerPaladin, tickAbilityStates, recordAbilityDamageDealt, recordAbilityNpcKill, applyEnergyLeech, fireNpcBombPulse } from "./ABILITY_RUNTIME.js";

// --- Auras d'aptitudes visibles par les autres (Phase 2) ---
// Le serveur reste autoritaire : chaque cast ability_* est validé
// (vaisseau propriétaire + vivant + cooldown), stocké avec expiration,
// purgé à la mort / changement de vaisseau / changement de map, puis
// exposé dans le snapshot via `afx` ([code, secLeft, x, y, target]).
// Les camouflages ne transitent JAMAIS (invisibilité gameplay).
// Les soins instantanés sans aura ne transitent pas (barres HP/SH
// suffisent). Les casts instantanés (rafales, QA, lien...) partent en
// skillFx immédiat (flash visible) sans aura persistante.
const ABILITY_CLOAK_SILENT = new Set([
  "ability_admin-ultimate-cloaking",
  "ability_spearhead_ultimate-cloak",
  "ability_spearhead-plus_ultimate-cloak",
]);
// Camouflage interdit par carte : GG + QZ + Low + Maudite. Le client grise
// les boutons, le serveur tranche en autorité (anti-contournement).
const NO_CLOAK_MAPS = new Set(["alpha", "beta", "gamma", "delta", "epsilon",
  "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "winter", "qz", "low", "maudite", "hades", "fireworks"]);
// PvP coupé (joueurs et P.E.T, mines comprises) : GG d'hiver + raids de
// groupe Low et QZ.
const PVP_OFF_MAPS = new Set(["winter", "low", "qz", "hades"]);
function ownsAbility(profile, skill) {
  // Source unique : MOVEMENT_RULES.shipOwnsAbility (Police + designs).
  try { return shipOwnsAbility(profile?.shipId, skill); } catch { return false; }
}
function clearAbilityFx(state) {
  try { state._abilityFx = {}; } catch {}
  try { state._abilityCds = {}; } catch {}
  try { state._orcusUntil = 0; } catch {}
  try { state._execWindow = null; } catch {}
  state._qaWindow = null;
  state._freeRocketCast = null;
  state.holoClones = [];
}
// La mort ne doit pas annuler le temps restant des techs personnelles
// persistantes (Siphon et Roquette de précision). Elles restent toutefois
// inactives tant que le joueur est mort.
function clearAbilityFxOnDeath(state) {
  const saved = {};
  try {
    const fx = state?._abilityFx || {};
    for (const skill of ["ability_tech_energy_leech", "ability_tech_precision_targeter"]) {
      if (fx[skill] && Number(fx[skill].until) > Date.now()) saved[skill] = { ...fx[skill] };
    }
  } catch {}
  clearAbilityFx(state);
  if (Object.keys(saved).length) {
    state._abilityFx ||= {};
    Object.assign(state._abilityFx, saved);
  }
}
// Techs (buffs perso : Energy Leech, Precision Targeter, etc.) : traversent
// les changements de map tant qu'elles sont valides, contrairement aux
// auras posées et aux aptitudes de vaisseau (toujours purgées).
// Le client garde déjà ses timers locaux : sans ça, affichage actif mais
// aucun effet serveur. Les entrées restaurées viennent de l'état serveur
// lui-même (pas du client).
function preserveTechAurasAcrossMapChange(state) {
  let saved = null;
  try {
    const fx = state?._abilityFx;
    if (fx && typeof fx === "object") {
      saved = {};
      for (const [key, entry] of Object.entries(fx)) {
        if (!String(key || "").startsWith("ability_tech_")) continue;
        if (entry && Number(entry.until) > Date.now()) saved[key] = { ...entry };
      }
      if (!Object.keys(saved).length) saved = null;
    }
  } catch { saved = null; }
  try { clearAbilityFx(state); } catch {}
  if (saved) {
    try {
      if (!state._abilityFx || typeof state._abilityFx !== "object") state._abilityFx = {};
      Object.assign(state._abilityFx, saved);
    } catch {}
  }
  return state;
}
function jamPlayerAbilities(state, room, now, durationMs) {
  const active = new Set([
    ...Object.keys(state._abilityFx || {}).filter(key => state._abilityFx[key]?.until > now),
    ...Object.keys(state._moveEffects || {}).filter(key => state._moveEffects[key]?.until > now),
  ]);
  if (state.cloaked && state._combat?.cloakSkill) {
    active.add(state._combat.cloakSkill.id);
    state._cloakCdUntil = now + profileAbilityCooldown(Number(state._combat.cloakSkill.cooldownSec || 240), state._combat) * 1000;
  }
  stopMovementAbility(state, state._combat, now);
  state._abilityCds ||= {};
  for (const skill of active) {
    const cooldown = profileAbilityCooldown(Number(getAbilityInfo(skill)?.cooldownSec) || 0, state._combat);
    if (cooldown > 0) state._abilityCds[skill] = now + cooldown * 1000;
    if (isMovementAbilityKey(skill) && cooldown > 0) {
      state._moveCooldowns ||= {};
      state._moveCooldowns[skill] = now + cooldown * 1000;
    }
    broadcastRoom(room, JSON.stringify({ t: "skillFx", skill, by: state.id,
      at: now, until: now, enabled: false }));
  }
  state._abilityFx = {};
  state._orcusUntil = 0;
  state._execWindow = null;
  state._qaWindow = null;
  state._freeRocketCast = null;
  state.holoClones = [];
  if (state._tempestBackupUntil > now) state._tempestBackupCdUntil = now + profileAbilityCooldown(360, state._combat) * 1000;
  state._tempestBackupUntil = 0;
  state._tempestBackupRequestedUntil = 0;
  state._voltLinkFx = null;
  state.tbrClones = [];
  state.cloaked = false;
  state._cloakUntil = 0;
  state._jamAt = now;
  state._jamUntil = Math.max(Number(state._jamUntil) || 0, now + durationMs);
  state._jamxUntil = Math.max(Number(state._jamxUntil) || 0, now + durationMs);
  state.moveSpeed = movementSpeed(state, state._combat, now);
  state.vmax = state.moveSpeed;
}
// JAMX lancé par un NPC (Hitac Givré) : halo de brouillage sur le vaisseau
// et décamouflage, mais AUCUN brouillage des modules -> aptitudes de vaisseau
// et techs (high tech) ni coupées ni bloquées, locks et passifs conservés.
function npcJamPlayer(state, now, durationMs) {
  if (state.cloaked && state._combat?.cloakSkill) {
    state._cloakCdUntil = now + profileAbilityCooldown(Number(state._combat.cloakSkill.cooldownSec || 240), state._combat) * 1000;
  }
  state.cloaked = false;
  state._cloakUntil = 0;
  state._jamxUntil = Math.max(Number(state._jamxUntil) || 0, now + durationMs);
}
// Lien PV du P.E.T (G-HPL) : 20 s, recharge 240 s, tenu par le SERVEUR.
// Pendant le lien, les dégâts de coque (toutes sources) vont sur le pool
// PV du P.E.T. Avant : seulement dans le jeu du joueur, sans effet en multi.
const PET_LINK_MS = 20_000;
const PET_LINK_COOLDOWN_MS = 240_000;
function petLinkActive(state, now = Date.now()) {
  return !!state && now < Number(state._hplUntil || 0) && state.peta === 1 && state.petDead !== true
    && Number(state.petPoolHp) > 0 && state.dead !== true && state.pvpDead !== true;
}
function endPetLink(state, now = Date.now()) {
  if (!(Number(state?._hplUntil) > now)) return;
  state._hplUntil = 0;
  state._hplCdUntil = now + PET_LINK_COOLDOWN_MS;
}
// Transfère la part coque d'un coup vers le P.E.T lié. Mute `result`
// (hp/total) pour que les jeux n'appliquent que ce qui reste sur la coque.
function redirectHullToPetLink(room, victim, result, sourceId, now) {
  if (!result || !(Number(result.hp) > 0) || !petLinkActive(victim, now)) return;
  const moved = Math.min(Number(result.hp), Number(victim.petPoolHp) || 0);
  if (!(moved > 0)) return;
  victim.hp = Math.min(Number(victim.hpMax) || Infinity, (Number(victim.hp) || 0) + moved);
  victim.petPoolHp = Math.max(0, Number(victim.petPoolHp) - moved);
  result.hp -= moved;
  result.total = Math.max(0, Number(result.total) - moved);
  victim.petPvpAt = Math.max(now, Number(victim.petPvpAt || 0) + 1);
  victim._petHpRegenBudget = 0;
  victim._petRegenAt = now;
  try {
    const map = String(victim.serverMap || "");
    let feed = pvpFeeds.get(map);
    if (!feed) { feed = new Map(); pvpFeeds.set(map, feed); }
    const fkey = `${victim.id}|pet|${sourceId}|hpl`, prev = feed.get(fkey);
    feed.set(fkey, { uid: `pet:${String(victim.id)}`, by: String(sourceId), total: Math.round((prev?.total || 0) + moved) });
  } catch {}
  if (!(victim.petPoolHp > 0)) {
    victim.petDead = true;
    endPetLink(victim, now);
  }
}

// Vie / bouclier diffusés aux AUTRES joueurs : pool du serveur (celui qui
// encaisse réellement les coups), pas la valeur déclarée par le jeu du
// joueur (en retard, voire jamais mise à jour). Repli : valeur déclarée.
function serverPoolPct(value, max, declared) {
  const v = Number(value), m = Number(max);
  if (Number.isFinite(v) && m > 0) return Math.max(0, Math.min(1, v / m));
  return declared ?? 1;
}
function awardPlayerKill(room, id, victim, now) {
  if (!id || String(id) === String(victim.id)) return;
  // UNE récompense par mort : plusieurs chemins peuvent constater la même
  // mort (tir, redirection, transfert, aptitude). Remis à zéro à la
  // réparation (voir pos : revival) et à la reconnexion.
  if (victim._killAwarded === true) return;
  victim._killAwarded = true;
  const total = Math.max(1, Number(victim.hpMax) || 1) + Math.max(0, Number(victim.shMax) || 0);
  const fkey = `${id}|${victim.id}`;
  let farm = pvpFarm.get(fkey);
  if (!farm || now - Number(farm.t0 || 0) > 3600_000) farm = { n: 0, t0: now };
  farm.n++;
  pvpFarm.set(fkey, farm);
  const mult = farm.n <= 1 ? 1 : farm.n === 2 ? 0.5 : farm.n === 3 ? 0.25 : 0;
  const exp = Math.round(total / 50 * mult);
  const honneur = Math.round(total / 500 * mult);
  try {
    if (String(id).startsWith("u_")) recordPvpKill(String(id).slice(2), exp, honneur, victim.shipId);
  } catch {}
  try {
    if (String(id).startsWith("u_") && String(victim.id).startsWith("u_")) {
      recordClanWarKill(String(id).slice(2), String(victim.id).slice(2));
    }
  } catch {}
  // XP / honneur crédités par le serveur (bonus équipement, formation et
  // config en jeu, boosters, pilote) : le jeu du tueur n'ajoute plus rien
  // lui-même, il adopte les totaux (comme les kills NPC).
  let reward = null;
  const killerState = room.get(id)?.state || null;
  try {
    if (String(id).startsWith("u_") && (exp > 0 || honneur > 0)) {
      const live = killerState ? { formation: killerState._declaredFormation || null, config: killerState._config || null } : null;
      reward = awardPvpKill(String(id).slice(2), exp, honneur,
        `pvp:${serverRunId}:${String(victim.id)}:${now}:${String(id)}`, String(killerState?.serverMap || ""), live);
    }
  } catch { reward = null; }
  try {
    const killer = room.get(id);
    if (killer?.ws?.readyState === 1) {
      const msg = { t: "pvpKill", exp, honneur, mult, victim: String(victim.pseudo || "Pilote").slice(0, 20) };
      // Récompense déjà créditée : montants réels + totaux après transaction.
      if (reward && !reward.duplicate) Object.assign(msg, { server: true, exp: reward.exp, honneur: reward.honor,
        baseExp: reward.baseExp, baseHonor: reward.baseHonor, petExp: reward.petExp, revision: reward.revision,
        totalExp: reward.totalExp, totalHonor: reward.totalHonor });
      killer.ws.send(JSON.stringify(msg));
    }
  } catch {}
}
// Debuffs du lanceur sur une cible (uid NPC ou id joueur) : Diminisher
// (+50 % dégâts bouclier), Holo (+10 % totaux), Marqueur (+10 % péné).
// Les ralentissements transitent déjà par les hits de statut.
function casterDebuffOn(state, targetId, now) {
  try {
    const out = fxDebuffsOn(state?._abilityFx, targetId, now);
    const cp = corrodePenOf(state, targetId, now);
    if (cp > out.penBonus) out.penBonus = cp;
    return out;
  } catch {}
  return { weaken: 0, penBonus: 0, dmgMult: 1 };
}
// Canon corrosif : +30 % de pénétration du tireur sur sa cible pendant 1 s.
function corrodePenOf(state, targetId, now) {
  const c = state?._corrode;
  if (!c || !(Number(c.until) > now) || String(c.target || "") !== String(targetId || "")) return 0;
  return CORROSIVE_PEN_BONUS;
}
function isLinkedRepair(skill) {
  return healSpecFor(skill)?.mode === "hot";
}
function breakRepairLink(state, skill, room, id, now) {
  if (!isLinkedRepair(skill)) return;
  const fx = state._abilityFx?.[skill];
  if (!fx?.target) return;
  fx.target = "";
  broadcastRoom(room, JSON.stringify({ t: "skillFx", skill, phase: "unlink", by: id,
    at: now, until: fx.until, target: "" }));
}

// Ticks visuels uniquement : aucun soin supplémentaire appliqué ici.
function relayAbilityHealFx(state, skill, msg, room, id, now) {
  const spec = ({
    "ability_liberator-plus_self-repair": { cap: 35000, ticks: 10, shield: false },
    "ability_aegis_hp-repair": { cap: 20000, ticks: 7, shield: false },
    "ability_aegis_shield-repair": { cap: 15000, ticks: 5, shield: true },
    "ability_aegis_repair-pod": { cap: 18000, ticks: 10, shield: false },
  })[skill];
  if (!spec || state.pvpDead || !(state.hp > 0)) return false;
  const fx = state._abilityFx?.[skill];
  if (!fx || !(now < Number(fx.until) + 2000) || !(now >= Number(fx.from) + 800)) return false;
  if (skill === "ability_aegis_repair-pod") {
    const dx = Number(state.x) - Number(fx.x), dy = Number(state.y) - Number(fx.y);
    if (!(dx * dx + dy * dy <= 400 * 400)) return false;
  }
  const amount = Number(msg.amount);
  if (!Number.isFinite(amount) || amount < 0 || amount > spec.cap) return false;
  if (Number(fx.healTicks || 0) >= spec.ticks || now - Number(fx.lastHealAt ?? fx.from) < HEAL_MIN_INTERVAL_MS) return false;
  fx.lastHealAt = now;
  fx.healTicks = Number(fx.healTicks || 0) + 1;
  broadcastRoom(room, JSON.stringify({ t: "skillFx", skill, phase: "heal", by: id,
    amount: Math.round(amount), shield: spec.shield, at: now, until: now }));
  return true;
}

// Zone de non-agression décidée par le serveur (le client ne fait que
// signaler qu'il est dans un cercle protégé, safeClaim) :
// - attaquer (toucher un joueur ou un NPC) retire la protection 5 s ;
// - base / contrôleurs de missions : protection immédiate ;
// - portail : 5 s sans tir de joueur reçu (chaque tir relance) et, si un
//   NPC nous touchait juste avant d'entrer, 5 s après l'entrée (les tirs
//   NPC suivants ne relancent rien).
const ZNA_COMBAT_LOCK_MS = 5000;
// Cercle protecteur où se trouve le joueur ("base" | "portal" | null), sans
// les délais de combat de la ZNA.
function playerShelterKind(s, sim) {
  if (!s || s.safeClaim !== true || s.pvpDead === true || !(Number(s.hp) > 0)) return null;
  let kind = typeof sim?.safeKindAt === "function" ? sim.safeKindAt(s.x, s.y) : null;
  // Portail sans protection : maps PvP 4-0 à 4-5, ou secteur d'une autre
  // firme (x-y ennemi). Même règle que le jeu (portalProvidesSafety).
  if (kind === "portal") {
    const map = String(sim?.mapId || s.serverMap || "").toLowerCase();
    const sector = map.match(/^([123])-/)?.[1];
    const own = { mmo: "1", eic: "2", vru: "3" }[String(s._account?.faction || "").toLowerCase()];
    if (/^4-[0-5]$/.test(map) || (sector && own && sector !== own)) kind = null;
  }
  return kind || null;
}
function playerZna(s, sim, now) {
  if (!s || s.safeClaim !== true || s.pvpDead === true || !(Number(s.hp) > 0)) { if (s) s._znaPortalAt = 0; return false; }
  const kind = playerShelterKind(s, sim);
  if (kind !== "portal") s._znaPortalAt = 0;
  if (!kind || now < Number(s._znaAttackAt || 0) + ZNA_COMBAT_LOCK_MS) return false;
  if (kind === "base") return true;
  if (!s._znaPortalAt) {
    s._znaPortalAt = now;
    s._znaNpcLock = now < Number(s._znaNpcHitAt || 0) + ZNA_COMBAT_LOCK_MS;
  }
  return now >= s._znaPortalAt + (s._znaNpcLock ? ZNA_COMBAT_LOCK_MS : 0)
    && now >= Number(s._znaPlayerHitAt || 0) + ZNA_COMBAT_LOCK_MS;
}
// Origine d'un coup pour la ZNA : joueur (ou bot JPC, faux joueur) ou NPC.
function noteZnaHit(victim, room, sim, sourceId, now) {
  if (!victim) return;
  // Arrivée d'un saut : coups encore en vol de l'ancienne map ignorés.
  if (now < Number(victim._znaArrivalGraceUntil || 0)) return;
  const id = String(sourceId ?? "");
  const shooter = room?.get?.(id)?.state;
  if (shooter || sim?.entries?.get?.(id)?.jpc === true) victim._znaPlayerHitAt = now;
  else victim._znaNpcHitAt = now;
  if (shooter) shooter._znaAttackAt = now;
}

function hyperionSafeBlocked(state, target, sim, targetIsPlayer) {
  // Seule la cible compte : protégée -> intouchable. Un attaquant protégé
  // peut toujours tirer (il perd sa ZNA en attaquant, parité client
  // netPvpBlocked) : bloquer côté attaquant rendait l'ennemi sur notre base
  // invincible (0 dégât) tout en se réparant.
  const protectedPlayer = p => p?.safe === true && (!sim?.inSafe || sim.inSafe(p.x, p.y));
  return !!(targetIsPlayer ? protectedPlayer(target) : target && sim?.inSafe(target.x, target.y));
}
function hyperionTargetAllowed(state, target, sim, targetIsPlayer) {
  if (!target || target === state || target.dead || target.pvpDead || !(target.hp > 0)) return false;
  if (hyperionSafeBlocked(state, target, sim, targetIsPlayer)) return false;
  return Math.hypot(Number(target.x) - Number(state.x), Number(target.y) - Number(state.y)) <= (Number(state.range) || 800);
}
function emitAbilityEvent(room, event) {
  const target = room?.get(String(event.target || event.by))?.state;
  if (target && (event.phase === "heal" || event.phase === "proc")) {
    target._abilityHealSeq = (Number(target._abilityHealSeq) || 0) + 1;
    Object.assign(event, { healSeq: target._abilityHealSeq, hp: target.hp, sh: target.sh, shMax: target.shMax });
  }
  broadcastRoom(room, JSON.stringify(event));
}
function broadcastChargedShot(room, state, hit, now) {
  if (hit.ability !== "ability_retiarus_chs" && hit.ability !== "ability_retiarus-plus_chsp") return;
  delete state._abilityFx?.[hit.ability];
  broadcastRoom(room, JSON.stringify({ t: "skillFx", skill: hit.ability, phase: "fire", by: state.id,
    target: String(hit.target || hit.uid), x: state.x, y: state.y, at: now, until: now + 1200 }));
}
function applyServerAbilityDamage(room, sim, victim, damage, pen, now, sourceId, sourceProfile = null, weaken = 0, secondary = false, execute = false) {
  // GG d'hiver / Low / QZ : aucun PvP (seuls les NPC peuvent toucher un joueur).
  if (PVP_OFF_MAPS.has(mapOfKey(String(sim?.mapId || victim?.serverMap || ""))) && !sim?.entries?.has(String(sourceId))) {
    return { total: 0, hp: 0, sh: 0, bypass: 0 };
  }
  const context = {
    room, sourceProfile,
    // One-shot validé par le serveur (voir abilityDamage).
    execute: execute === true,
    // Une présence dans la simulation NPC est la preuve serveur de la source.
    // Un identifiant joueur ou station ne peut donc pas déclencher Assimilation.
    npcSource: !!sim?.entries?.has(String(sourceId)),
    emit: event => emitAbilityEvent(room, event),
    allied: (a, b) => {
      const group = socialGroupOf(String(a.id));
      return group ? socialGroupOf(String(b.id)) === group : !!a.firm && a.firm === b.firm;
    },
  };
  // ZNA : tout coup subi (joueur, bot JPC ou NPC) est daté selon sa source.
  noteZnaHit(victim, room, sim, sourceId, now);
  const secondaryHit = (target, amount, penetration, by) => {
    if (!target || target.safe || !(target.hp > 0)) return;
    const result = abilityDamage(target, amount, penetration, now, context, true);
    if (room.has(String(by)) && !(now < Number(target._znaArrivalGraceUntil || 0))) target._znaPlayerHitAt = now;
    target.pvpAt = now;
    target.pvpFrom = String(by);
    target.dmgBlockUntil = now + 500;
    if (result.total > 0) {
      const map = String(sim?.roomKey || sim?.mapId || target.serverMap || "");
      let feed = pvpFeeds.get(map);
      if (!feed) { feed = new Map(); pvpFeeds.set(map, feed); }
      const key = `${target.id}|${by}`, prior = feed.get(key);
      feed.set(key, { uid: String(target.id), by: String(by), total: Math.round((prior?.total || 0) + result.total) });
    }
    if (!(target.hp > 0) && !triggerTempestBackup(target, room, now)) {
      target.dead = true;
      target.pvpDead = true;
      clearAbilityFxOnDeath(target);
      if (room.has(String(by))) awardPlayerKill(room, String(by), target, now);
    }
  };
  context.transfer = (target, amount, penetration) => secondaryHit(target, amount, penetration, sourceId);
  context.reflect = (caster, amount, penetration, toLock = false) => {
    const reflectedId = toLock ? String(caster.lockedTarget || "") : String(sourceId);
    const source = room.get(reflectedId)?.state;
    if (source) secondaryHit(source, amount, penetration, caster.id);
    else if (sim?.entries?.get(reflectedId)?.hp > 0 && !sim.inSafe(sim.entries.get(reflectedId).x, sim.entries.get(reflectedId).y)) {
      sim.applyHit(String(caster.id), { uid: reflectedId, dmg: amount, pen: penetration,
        critChance: 0, critMult: 1, variance: 0, execOk: true });
    }
  };
  const result = abilityDamage(victim, damage, pen, now, context, secondary, weaken);
  // Lien PV : la part coque part sur le P.E.T (jamais sur une exécution :
  // un one-shot validé reste mortel).
  if (!execute) { try { redirectHullToPetLink(room, victim, result, sourceId, now); } catch {} }
  return result;
}
function trackAbilityFx(state, profile, skill, msg, room, id, now, sim = null) {
  const key = String(skill || "").toLowerCase();
  if (ABILITY_CLOAK_SILENT.has(key)) return false;
  let info = null;
  try { info = getAbilityInfo(key); } catch { info = null; }
  if (!info) return false;
  if (!ownsAbility(profile, key)) return false;
  if (state.pvpDead === true || !(Number(state.hp) > 0)) return false;
  const cds = (state._abilityCds && typeof state._abilityCds === "object")
    ? state._abilityCds
    : (state._abilityCds = {});
  const enabled = msg.enabled !== false;
  // Les boosts n'ont qu'une validation : celle des règles de mouvement.
  const movementAbility = isMovementAbilityKey(key);
  const movementEffect = state._moveEffects?.[key];
  const hyperionGa = key === "ability_hyperion_ga";
  const hyperionQa = key === "ability_hyperion_qa";
  const chargedShot = key === "ability_retiarus_chs" || key === "ability_retiarus-plus_chsp";
  const durSec = hyperionQa || chargedShot ? Math.max(0.5, Math.min(10, Number(msg.chargeSec) || (chargedShot ? 3 : 2.5)))
    : key === "ability_mimesis_hologram" ? 3 + Math.max(0.5, Math.min(10, Number(msg.chargeSec) || 1.5))
    : Number(info.durationSec) * (profile.baseId === "centurion" ? 0.5 : 1);
  const cdSec = profileAbilityCooldown(info.cooldownSec, profile);
  if (hyperionQa && msg.phase === "fire") {
    const window = state._qaWindow;
    const target = String(msg.target || "").slice(0, 64);
    if (!window || window.fired || window.target !== target || now + 250 < window.readyAt || now >= window.until
      || !hyperionTargetAllowed(state, room.get(target)?.state || sim?.entries?.get(target), sim, room.has(target))) return false;
    window.fired = true;
    window.firedAt = now;
    window.until = now + 10000;
    cds[key] = now + cdSec * 1000;
    if (state._abilityFx) delete state._abilityFx[key];
    broadcastRoom(room, JSON.stringify({ t: "skillFx", skill: key, by: id, at: now, until: now, enabled: false, phase: "fire" }));
    return true;
  }
  if (enabled === false) {
    if (key === "ability_zephyr_tbr") state.tbrClones = [];
    if (key === "ability_mimesis_hologram") state.holoClones = [];
    if (state._freeRocketCast?.key === key) state._freeRocketCast = null;
    // Annulation (toggle off / lien coupé / charge avortée) : purge
    // immédiate + broadcast de fin pour que les autres effacent sans
    // attendre l'expiration. Charge avortée = fizzle : aucun cooldown
    // (comme en local, cancelChsCharge ne recharge pas).
    try {
      if (state._abilityFx && typeof state._abilityFx === "object") delete state._abilityFx[key];
    } catch {}
    if (key === "ability_orcus_assimilate") {
      try { state._orcusUntil = 0; } catch {}
    }
    if (key === "ability_retiarus_chs" || key === "ability_retiarus-plus_chsp") {
      const charge = state._execWindow;
      if (charge?.key === key) {
        state._execWindow = null;
        if (!charge.used) delete cds[key];
      }
    } else if (hyperionQa && state._qaWindow && !state._qaWindow.fired) {
      delete cds[key];
    } else if (Number.isFinite(cdSec) && cdSec > 0) {
      cds[key] = now + cdSec * 1000;
    }
    if (hyperionQa) state._qaWindow = null;
    try {
      broadcastRoom(room, JSON.stringify({ t: "skillFx", skill: key, by: id, at: now, until: now, enabled: false }));
    } catch {}
    return true;
  }
  if (!movementAbility && now < Number(cds[key] || 0)) return false;
  if (key === "ability_zephyr_tbr" && !profile.petOwned) return false;
  const target = String(msg.target || "").slice(0, 64);
  const victim = room.get(target)?.state || sim?.entries?.get(target);
  if (key === "ability_berserker_shl" && (!victim || victim === state || victim.dead || victim.pvpDead
    || !(victim.hp > 0) || !(victim.shMax > 0) || Math.hypot(victim.x - state.x, victim.y - state.y) > (Number(state.range) || 800))) return false;
  const freeRocket = key === "ability_goliath-x_frozen-claw" ? "ric3"
    : key === "ability_tartarus_rapid-fire" || key === "ability_tartarus-plus_rapid-fire-plus" ? String(msg.rocket || "eco10") : "";
  if (freeRocket && (!ROCKET_TYPES[freeRocket] || (freeRocket !== "ric3" && ROCKET_TYPES[freeRocket].manual !== false)
    || !hyperionTargetAllowed(state, victim, sim, room.has(target)))) return false;
  if (hostileAbility(key, info)) {
    if (hyperionSafeBlocked(state, victim, sim, room.has(target))) return false;
    if (info.target === "enemy" && (!victim || victim === state || victim.dead || victim.pvpDead || !(victim.hp > 0))) return false;
    const range = /ability_hecate.*particle-beam/.test(key) ? 1000 : Number(state.range) || 800;
    if (info.target === "enemy" && !unlimitedAbilityRange(key) && key !== "ability_keres_sle"
      && Math.hypot(victim.x - state.x, victim.y - state.y) > range) return false;
  }
  if ((hyperionGa || hyperionQa) && !hyperionTargetAllowed(state, room.get(target)?.state || sim?.entries?.get(target), sim, room.has(target))) return false;
  const targetMarker = key === "ability_spearhead_target-marker" || key === "ability_spearhead-plus_target-marker";
  if (targetMarker) {
    const victim = room.get(target)?.state || sim?.entries?.get(target);
    if (!victim || victim === state || victim.dead || victim.pvpDead || !(victim.hp > 0)
      || Math.hypot(Number(victim.x) - Number(state.x), Number(victim.y) - Number(state.y)) > (Number(state.range) || 800)) return false;
  }
  const voltChain = key === "ability_tempest_voltage-link" ? validateVoltChain(state, room, sim, msg) : null;
  if (voltChain && !voltChain.length) return false;
  if (key.startsWith("ability_disruptor_")) {
    const victim = room.get(target)?.state || sim?.entries?.get(target);
    if (!victim || victim === state || victim.dead || victim.pvpDead || !(victim.hp > 0)) return false;
    if (key === "ability_disruptor_shield-disarray" && !(victim.shMax > 0)) return false;
  }
  const hasDuration = Number.isFinite(durSec) && durSec > 0;
  const isToggle = !hasDuration && cdSec === 0;
  const isWindowExec = key === "ability_retiarus_chs" || key === "ability_retiarus-plus_chsp";
  // Cooldown : les toggles partent au (dé)cochage, les autres à la fin
  // d'effet côté client ; ici on pose un garde-fou anti-spam minimal
  // (durée + recharge) sans casser les toggles. Exécutions : le local
  // applique 20/18 min ; le backstop serveur est borné (refresh en pleine
  // charge sans cancel possible) — la fenêtre single-shot reste la vraie
  // limite (un beam par cast).
  if (isWindowExec) cds[key] = now + durSec * 1000 + cdSec * 1000;
  else if (hasDuration) cds[key] = now + ((targetMarker || key === "ability_goliath-x_frozen-claw" ? 0 : durSec) + (Number.isFinite(cdSec) && cdSec > 0 ? cdSec : 0)) * 1000;
  else if (!isToggle && Number.isFinite(cdSec) && cdSec > 0) cds[key] = now + cdSec * 1000;
  else if (isToggle) cds[key] = now + 1500;
  // Position : zones posées (pods, nébuleuse) = point de cast ; le reste
  // suit le lanceur (0,0). Les debuffs mono-cible portent la cible.
  const isZone = info.target === "zone";
  const fx = {
    from: now,
    until: movementAbility && movementEffect
      ? (Number.isFinite(movementEffect.until) ? movementEffect.until : now + 3600_000)
      : now + (hasDuration ? durSec * 1000 : isToggle ? 3600_000 : key === "ability_spearhead-plus_jamx-creed" ? 6000 : 3000),
    x: isZone || hyperionGa ? Math.round(Number(state.x) || 0) : 0,
    y: isZone || hyperionGa ? Math.round(Number(state.y) || 0) : 0,
    target: info.target === "enemy" || info.target === "ally" || isLinkedRepair(key) || key === "ability_disruptor_redirect" ? target : "",
  };
  fx.config = profile.config;
  if (key === "ability_solace") fx.until = now + 1000;
  if (freeRocket) state._freeRocketCast = { key, rocket: freeRocket, target, until: now + 20000,
    launched: 0, hits: 0, count: key === "ability_tartarus-plus_rapid-fire-plus" ? 30 : key === "ability_tartarus_rapid-fire" ? 15 : 1 };
  if (key === "ability_sentinel") { fx.baseShield = profile.shMax; fx.shieldTicks = 0; }
  if (key === "ability_hecate-plus_stockpile") {
    const charges = Math.min(10, Number(state._stockCharges) || 0);
    fx.shieldBonus = 0.002 * charges * (charges + 1) / 2;
    state._stockCharges = 0;
  }
  if (key === "ability_keres_spr") fx.infected = { [target]: now + 10000 };
  const neutralMarker = key === "ability_spearhead-plus_neutralizing-marker";
  const targetSlow = key === "ability_holo_enemy-reversal" || key === "ability_pusat-plus_speed-sap" || neutralMarker ? 10
    : key === "ability_keres_spr" ? 20 : chargedShot ? 25 : 0;
  if (victim && targetSlow) {
    if (room.has(target)) takeMovement(victim, victim._combat, victim.x, victim.y, now);
    victim.slowPct = Math.max(now < Number(victim.slowUntil) ? Number(victim.slowPct) || 0 : 0, targetSlow);
    victim.slowUntil = Math.max(Number(victim.slowUntil) || 0, now + (chargedShot ? durSec : neutralMarker ? 3 : key === "ability_holo_enemy-reversal" ? 15 : 10) * 1000);
  }
  if (isLinkedRepair(key)) {
    const linked = room.get(fx.target)?.state;
    const dx = Number(linked?.x) - Number(state.x), dy = Number(linked?.y) - Number(state.y);
    const radius = healSpecFor(key).radius;
    if (!linked || linked === state || linked.dead || linked.pvpDead || !(Number(linked.hp) > 0)
      || linked.cloaked || linked.cloakCpu || !(dx * dx + dy * dy <= radius * radius)) fx.target = "";
  }
  if (voltChain) {
    fx.until = now + 2000;
    state._voltLinkFx = { at: now, until: fx.until, chain: voltChain };
    for (const point of voltChain) {
      const victim = room.get(point.id)?.state || sim?.entries?.get(point.id);
      if (!victim) continue;
      if (room.has(point.id)) takeMovement(victim, victim._combat, victim.x, victim.y, now);
      victim.freezeUntil = Math.max(Number(victim.freezeUntil) || 0, now + 1000);
    }
  }
  if (targetMarker) {
    const victim = room.get(target)?.state || sim?.entries?.get(target);
    if (room.has(target)) takeMovement(victim, victim._combat, victim.x, victim.y, now);
    victim.slowPct = Math.max(now < Number(victim.slowUntil) ? Number(victim.slowPct) || 0 : 0, 10);
    victim.slowUntil = Math.max(Number(victim.slowUntil) || 0, now + 10000);
  }
  if (hyperionGa) {
    const victim = room.get(target)?.state || sim?.entries?.get(target);
    if (room.has(target)) takeMovement(victim, victim._combat, victim.x, victim.y, now);
    const map = String(sim?.mapId || state.serverMap || "").toLowerCase();
    const slowPct = /^4(-|$|\.)/.test(map) || /-4\.1$/.test(map) ? 40 : 80;
    victim.slowPct = Math.max(now < Number(victim.slowUntil) ? Number(victim.slowPct) || 0 : 0, slowPct);
    victim.slowUntil = Math.max(Number(victim.slowUntil) || 0, fx.until);
  }
  if (hyperionQa) state._qaWindow = { target, readyAt: fx.until, until: fx.until + 10000, fired: false, remaining: HYPERION_QA_DAMAGE };
  try {
    if (!state._abilityFx || typeof state._abilityFx !== "object") state._abilityFx = {};
    // Les casts instantanés (durée 0, non-toggle) ne laissent pas d'aura :
    // seul le skillFx immédiat est visible (flash). On les stocke quand
    // même 3 s pour les rooms à faible cadence ? Non : snapshot seul.
    if (hasDuration || isToggle || movementEffect || key === "ability_solace") state._abilityFx[key] = fx;
  } catch {}
  // Conserve l'aura Orcus dans l'état serveur. La conversion elle-même est
  // limitée aux sources NPC dans applyServerAbilityDamage/abilityDamage.
  if (key === "ability_orcus_assimilate") {
    try { state._orcusUntil = fx.until; } catch {}
  }
  // One-shots instantanés (Tir chargé) : pas d'aura, mais une fenêtre
  // d'exécution single-shot vérifiée au moment du hit (beam ~3 s après
  // le cast). Sans elle, l'enveloppe du profil rejetterait le 100 % vie.
  if (key === "ability_retiarus_chs" || key === "ability_retiarus-plus_chsp") {
    try { state._execWindow = { key, target, readyAt: now + durSec * 1000, until: now + durSec * 1000 + EXEC_WINDOW_MS }; } catch {}
  }
  if (key === "ability_solace" || key === "ability_solace-plus_nano-cluster-repairer-plus") {
    const before = state.hp;
    state.hp = Math.min(state.hpMax, state.hp + state.hpMax * (key === "ability_solace" ? profile.baseId === "centurion" ? 0.2 : 0.35 : 1));
    emitAbilityEvent(room, { t: "skillFx", skill: key, phase: "heal", by: id, target: id,
      amount: Math.round(state.hp - before), hp: state.hp, sh: state.sh, at: now, until: now });
    // Soin de groupe : Solace +25 %, Solace Plus +50 % des PV max de
    // chaque membre du groupe présent sur la même map (instance comprise).
    // Le Centurion (variante Nano-réparateur +20 %) ne soigne que lui.
    const groupPct = key === "ability_solace" ? (profile.baseId === "centurion" ? 0 : 0.25) : 0.5;
    const group = groupPct > 0 ? socialGroupOf(String(id)) : null;
    if (group) {
      for (const [pid, entry] of room) {
        if (String(pid) === String(id)) continue;
        const st = entry?.state;
        if (!st || st.pvpDead === true || !(Number(st.hp) > 0) || st.instance === true) continue;
        if (socialGroupOf(String(pid)) !== group) continue;
        // Volt Back-up actif : pas de soin de coque (même règle que les HoTs).
        if (tempestBackupActive(st, now)) continue;
        const hpMax = Number(st.hpMax) || 0;
        if (!(hpMax > 0)) continue;
        const hpBefore = Number(st.hp) || 0;
        st.hp = Math.min(hpMax, hpBefore + hpMax * groupPct);
        emitAbilityEvent(room, { t: "skillFx", skill: key, phase: "heal", by: id, target: String(pid),
          amount: Math.round(st.hp - hpBefore), shield: false, at: now, until: now });
      }
    }
  }
  if (!isAbilityFxBroadcastable(key) && !hasDuration && !isToggle) {
    // Soins instantanés : rien à diffuser (ni aura ni flash).
    return true;
  }
  // Brouillage JAMX/Creed (zone) + Neutralizing (mono-cible) : les victimes
  // joueurs sont brouillées (locks coupés + modules verrouillés côté client,
  // via snapshot jamT). Valeurs officielles : 500px/3s, 1000px/6s, 3s.
  try {
    if (key === "ability_spearhead_jam-x" || key === "ability_spearhead-plus_jamx-creed") {
      const radius = key === "ability_spearhead-plus_jamx-creed" ? 1000 : 500;
      const dur = key === "ability_spearhead-plus_jamx-creed" ? 6000 : 3000;
      for (const [, pentry] of room) {
        const ps = pentry?.state;
        if (!ps || ps === state || ps.pvpDead === true || !(Number(ps.hp) > 0)) continue;
        const dx = Number(ps.x) - Number(state.x), dy = Number(ps.y) - Number(state.y);
        if (dx * dx + dy * dy > radius * radius) continue;
        jamPlayerAbilities(ps, room, now, dur);
      }
      for (const npc of sim?.entries?.values() || []) {
        if (!(npc.hp > 0) || Math.hypot(Number(npc.x) - Number(state.x), Number(npc.y) - Number(state.y)) > radius) continue;
        npc.jamUntil = Math.max(Number(npc.jamUntil) || 0, now + dur);
        npc.cube = null;
      }
    } else if (key === "ability_spearhead-plus_neutralizing-marker") {
      const foe = room.get(String(msg.target));
      if (foe && foe !== null && foe.state && foe.state !== state
        && foe.state.pvpDead !== true && Number(foe.state.hp) > 0) {
        foe.state._jamUntil = Math.max(Number(foe.state._jamUntil) || 0, now + 3000);
      }
    }
  } catch {}
  try {
    broadcastRoom(room, JSON.stringify({ t: "skillFx", skill: key, by: id, at: now,
      until: fx.until, x: fx.x, y: fx.y, target: fx.target, ...(voltChain ? { chain: voltChain } : {}) }));
  } catch {}
  return true;
}
import { loadServerMaps, mapTransition, validArrival, reviveArrival, baseArrival, respawnMap } from "./MAP_RULES.js";
import { getFaction, getFactionHomeMap } from "../SRC/CORE/FACTIONS.js";
import { handleSocialMessage, socialPeerGone, socialPeerChanged, socialDescribeGroup, socialGroupOf, persistSocialGroups, restoreSocialGroups } from "./SOCIAL_ROOM.js";
import { getAuctionSync, handleAuctionBid, pollAuctionCycle, auctionRoomStatus } from "./AUCTION_ROOM.js";
import { getStationSync, handleStationInstall, handleStationUninstall, handleStationBuild, handleStationReplace, handleStationCancelReplace, handleStationRepair, handleStationDeflectToggle, handleStationHit, hasStationMap, getStationDefense, stationShotReady, stationShotFired, isStationFoe, isStationRetaliation, applyStationPassiveHeal, getClanBaseBonuses, getStationOwners, getClanBasesReport } from "./STATION_ROOM.js";
import { GAME_VERSION } from "../SRC/DATA/VERSION.js";
import { COLLECTABLE_TYPES } from "../SRC/DATA/COLLECTABLES.js";
import { bootyBoxActiveToday, bootyKeyForBox, BOOTY_KEY_TYPES } from "../SRC/DATA/BOOTY.js";
import { EXTRA_TYPES } from "../SRC/DATA/EXTRAS.js";
import { HALLOWEEN_END, HALLOWEEN_START, HALLOWEEN_TIME_ZONE, activeSeasonalEvent, isHalloweenBossVariant, isHalloweenEventActive, isHalloweenSeasonActive, seasonalEventBoxFor } from "../NPC/NPC_HALLOWEEN.js";
import { SUNDAY_MODULE_CHANCE, SUNDAY_RARE_CHANCE, SUNDAY_TICKET_CHANCE, SUNDAY_TICKET_QTY, SUNDAY_AMMO_CHANCE, SUNDAY_AMMO_TYPE, SUNDAY_AMMO_QTY, isSundayBossVariant } from "../NPC/NPC_SUNDAY.js";
import { GROUP_BOOSTER_BONUS } from "../SRC/DATA/BOOSTERS.js";
import { STARMAP_JUMP_REUSE_SEC } from "../SRC/DATA/STARMAP.js";

const serverMaps = await loadServerMaps();
const securityStates = new Map();
const accountSockets = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [pid, saved] of securityStates) {
    if (!accountSockets.has(pid) && now - Number(saved.updatedAt || 0) > 24 * 3600_000) securityStates.delete(pid);
  }
}, 60_000).unref?.();

function swapFxRemaining(state, now) {
  return Math.max(0, Math.min(Number(state._swapFxDuration) || 3, state._swapFxPaused
    ? Number(state._swapFxRemaining) || 0 : (Number(state._swapFxUntil) - now) / 1000 || 0));
}
function syncSwapFx(state, msg, now) {
  if (!Number.isFinite(Number(msg.hswap))) return;
  // Etat purement visuel : aucun droit de mouvement ni protection contre les degats.
  const duration = Math.max(0.1, Math.min(3, Number(msg.hswapDur) || 3));
  const remaining = state.dead || state.pvpDead ? 0 : Math.max(0, Math.min(duration, Number(msg.hswap)));
  state._swapFxFromClient = true;
  state._swapFxDuration = duration;
  state._swapFxId = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(Number(msg.hswapId) || 0)));
  state._swapFxRemaining = remaining;
  state._swapFxPaused = remaining > 0 && msg.hswapPaused === true;
  state._swapFxUntil = now + remaining * 1000;
}
function refreshCombatProfile(state, accountId, map, message = {}) {
  if (!accountId) return null;
  const now = Date.now();
  const requestedConfig = Number(message.config) === 2 ? 2 : Number(message.config) === 1 ? 1 : null;
  if (!state._account || now - Number(state._accountAt || 0) >= 1000
    || (message.shipId && message.shipId !== state.shipId)) {
    state._account = getAccountGameplayData(accountId, state._account);
    state._accountAt = now;
  }
  if (!state._account) return null;
  syncDeclaredFormation(state, message, now);
  if (requestedConfig && requestedConfig !== state._config && now >= Number(state._configCdUntil || 0)) {
    state._config = requestedConfig;
    state._configCdUntil = now + 5000;
  }
  if (!state._combat || state._combatRev !== state._account.revision || state._combatMap !== map
    || (state._config && state._combat.config !== state._config)
    || state._combatFormation !== (state._declaredFormation || null)
    || now - Number(state._combatAt || 0) >= 1000) {
    const groupBoosters = {};
    for (const peer of socialDescribeGroup(state.id, { describe: describePeer })?.members || []) {
      if (peer.id === state.id || peer.online === false || peer.map !== map) continue;
      const member = findPeerState(peer.id);
      for (const id of Object.keys(GROUP_BOOSTER_BONUS)) {
        if (now < Number(member?._account?.boosters?.active?.[id] || 0)) groupBoosters[id] = (groupBoosters[id] || 0) + 1;
      }
    }
    // Les compteurs/positions du compte sont souvent inchanges. Le controle
    // d'une seconde verifie les expirations et le groupe sans reconstruire
    // tout l'equipement si les droits de combat sont toujours les memes.
    const boosterSignature = Object.entries(state._account.boosters?.active || {})
      .filter(([, until]) => now < Number(until)).map(([id]) => id).sort().join(",")
      + "|" + Object.entries(groupBoosters).sort(([a], [b]) => a.localeCompare(b)).map(([id, count]) => `${id}:${count}`).join(",");
    if (state._combat && state._combatRev === state._account.revision && state._combatMap === map
      && (!state._config || state._combat.config === state._config)
      && state._combatFormation === (state._declaredFormation || null)
      && state._combatBoosterSignature === boosterSignature) {
      state._combatAt = now;
      state.hswap = swapFxRemaining(state, now);
      return state._combat;
    }
    const profile = combatProfile(accountWithFormation(state._account, state._declaredFormation), map, state._config, groupBoosters);
    if (!profile) return null;
    const prior = state._combat;
    const shields = state._configShields || (state._configShields = {});
    const key = `${profile.hangarId}:${profile.config}`;
    if (prior) shields[`${prior.hangarId}:${prior.config}`] = Math.max(0, Number(state.sh) || 0);
    const sentinel = activeAbility(state, "ability_sentinel", now);
    const shieldMax = sentinel?.config === profile.config ? Math.floor(sentinel.baseShield * 1.1 ** Math.min(10, Math.floor((now - sentinel.from) / 1000))) : profile.shMax;
    const profileChanged = !prior
      || Number(prior.hpMax) !== Number(profile.hpMax)
      || Number(prior.shMax) !== Number(shieldMax)
      || Number(prior.config) !== Number(profile.config)
      || String(prior.formationId || "standard") !== String(profile.formationId || "standard");
    if (profileChanged) state._combatProfileSeq = (Number(state._combatProfileSeq) || 0) + 1;
    if (state._abilityShieldMax !== shieldMax) state._shieldBuffSeq = (Number(state._shieldBuffSeq) || 0) + 1;
    state._abilityShieldMax = shieldMax;
    const disarrayRemoved = Number(state._disarrayRemoved) || 0;
    acPoolResize(state, profile.hpMax, Math.max(0, shieldMax - disarrayRemoved));
    syncDisarrayShield(state, shieldMax, Number(state._disarrayUntil) || 0, now);
    if (prior && (prior.hangarId !== profile.hangarId || prior.config !== profile.config) && !state.pvpDead && state.hp > 0) {
      state.sh = Math.min(state.shMax, shields[key] ?? state.shMax);
    }
    // Duree de l'effet portail distant, sans protection contre les degats.
    // Changement de vaisseau : les aptitudes du vaisseau ne suivent pas
    // (le nouveau récupère les siennes, comme les CDs Orcus côté client).
    // Les techs (buffs perso : leech, precision...) suivent, comme leurs
    // timers côté client.
    if (prior && prior.shipId !== profile.shipId) {
      if (!state._swapFxFromClient) state._swapFxUntil = now + 3000;
      preserveTechAurasAcrossMapChange(state);
    }
    state._combat = profile;
    state._config = profile.config;
    state._combatRev = state._account.revision;
    state._combatMap = map;
    state._combatAt = now;
    state._combatBoosterSignature = boosterSignature;
    state._combatFormation = state._declaredFormation || null;
    state.shipId = profile.shipId;
    state.absorb = profile.absorb;
    state.evade = profile.evade;
    state.range = profile.range;
    state.vmax = profile.speed;
    state.moveSpeed = profile.speed;
    state.b2 = Object.keys(GROUP_BOOSTER_BONUS).filter(id => now < Number(state._account.boosters?.active?.[id] || 0));
  }
  state.hswap = swapFxRemaining(state, now);
  return state._combat;
}

// Un ancien paquet de position peut arriver après un changement de config.
// Son shPct est exprimé avec l'ancien maximum : le convertir avec le nouveau
// profil ferait perdre (ou gagner) du bouclier quelques ticks plus tard.
function shieldTelemetryIsCurrent(state, profile, message = {}) {
  const configStateCurrent = typeof message.config === "undefined"
    || Number(message.config) === Number(profile.config);
  const formationStateCurrent = typeof message.dform !== "string"
    || String(message.dform) === String(profile.formationId || "standard");
  return configStateCurrent
    && formationStateCurrent
    && Number(message.disarraySeq || 0) === Number(state._disarraySeq || 0)
    && Number(message.shieldBuffSeq || 0) === Number(state._shieldBuffSeq || 0);
}

const root = resolve(process.cwd());
const dataRoot = resolve(process.env.ORBIT_DATA_DIR || join(root, "SERVER_DATA"));
const portArg = process.argv.find((arg) => arg.startsWith("--port="))?.slice(7);
const PORT = Number(portArg || process.env.PORT || 8080) || 8080;
const PUBLIC_DIRS = new Set(["ASSETS", "AUDIO", "COMBAT", "DRONE", "MAPS", "NPC", "PET", "PUBLIC", "QUEST", "SHIP", "SRC", "UI"]);
const PUBLIC_FILES = new Set(["index.html", "admin.html", "style.css", "ASSETS_MANIFEST.json"]);
// Anti-cheat : voir SCRIPTS/ANTICHEAT.js (module pur, testable).
// Les constantes/helpers locaux ont migré là-bas.

// Compteurs d'audit anticheat par joueur (strictement serveur : kills
// crédités, boxes acceptées, dégâts appliqués). Fenêtre 10 s, voir
// acAuditScore dans ANTICHEAT.js.
function audOf(state) {
  const a = state && state._audit && typeof state._audit === "object" ? state._audit : null;
  if (a) return a;
  const fresh = { t: Date.now(), kills: 0, boxes: 0, dmg: 0, score: 0, strikes: 0, last: null, teleAt: 0 };
  if (state && typeof state === "object") state._audit = fresh;
  return fresh;
}
function findPeerState(pid) {
  const id = String(pid || "");
  if (!id) return null;
  for (const [, room] of rooms) {
    const e = room.get(id);
    if (e && e.state) return e.state;
  }
  const ie = instancePeers.get(id);
  return ie && ie.state ? ie.state : null;
}

function publicRelativePath(pathname) {
  const routeFiles = new Map([
    ["/login", "PUBLIC/AUTH.html"],
    ["/register", "PUBLIC/AUTH.html"],
    ["/game", "index.html"],
  ]);
  const relative = routeFiles.get(pathname) || (pathname === "/" ? "index.html" : pathname.replace(/^\/+/, ""));
  const parts = relative.split(/[\\/]+/).filter(Boolean);
  if (!parts.length) return "index.html";
  if (!PUBLIC_FILES.has(parts[0]) && !PUBLIC_DIRS.has(parts[0])) throw new Error("Private path");
  if (parts.some((part) => part.startsWith(".") || part === "node_modules" || part === "SERVER_DATA" || part === "SCRIPTS")) throw new Error("Private path");
  return relative;
}

function setSecurityHeaders(response) {
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("referrer-policy", "same-origin");
  response.setHeader("x-frame-options", "DENY");
  response.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("cross-origin-resource-policy", "same-origin");
}

// --- Panneau admin (/admin.html) : mot de passe via ORBIT_ADMIN_PASS,
// sinon genere une fois et persiste dans SERVER_DATA/.admin_pass
// (retrouvable en SSH via `cat SERVER_DATA/.admin_pass`, jamais dans git).
const ADMIN_PASS_FILE = join(dataRoot, ".admin_pass");
function loadOrCreateAdminPass() {
  const env = String(process.env.ORBIT_ADMIN_PASS || "").trim();
  if (env) return { pass: env, fromFile: false };
  try {
    const saved = String(readFileSync(ADMIN_PASS_FILE, "utf8") || "").trim();
    if (saved && saved.length <= 256) return { pass: saved, fromFile: true };
  } catch {}
  const gen = `admin_${randomBytes(8).toString("hex")}`;
  try {
    mkdirSync(dirname(ADMIN_PASS_FILE), { recursive: true });
    writeFileSync(ADMIN_PASS_FILE, gen, { mode: 0o600 });
  } catch {}
  return { pass: gen, fromFile: true };
}
const { pass: ADMIN_PASS, fromFile: ADMIN_PASS_PERSISTED } = loadOrCreateAdminPass();
const adminFailures = new Map();
const chatMutes = new Set(); // ids prives de chat (persistants, ids stables)

// --- Bannissements temporaires (panneau admin) : bloques par compte (id
// stable) + par pseudo (anti-evasion par deconnexion). Persistes dans
// SERVER_DATA/bans.json, expiration paresseuse (nettoyes a la lecture).
const BANS_FILE = join(dataRoot, "bans.json");
let bans = new Map(); // key -> { key, pseudo, reason, until (ms|null), at }
try {
  const raw = JSON.parse(readFileSync(BANS_FILE, "utf8") || "{}");
  if (raw && typeof raw === "object") {
    for (const [k, v] of Object.entries(raw)) {
      if (!v || typeof v !== "object") continue;
      bans.set(String(k).slice(0, 128), {
        key: String(k).slice(0, 128),
        pseudo: String(v.pseudo || "?").slice(0, 20),
        reason: String(v.reason || "Comportement inapproprié.").slice(0, 200),
        until: v.until == null ? null : Math.max(0, Number(v.until) || 0),
        at: Math.max(0, Number(v.at) || 0),
      });
    }
  }
} catch {}
function saveBans() {
  try { writeFileSync(BANS_FILE, JSON.stringify(Object.fromEntries(bans))); } catch {}
}
function banKeysFor(id, pseudo) {
  const keys = [];
  if (String(id || "").startsWith("u_")) keys.push(String(id).slice(0, 128));
  const pn = String(pseudo || "").trim().toLowerCase();
  if (pn) keys.push(`pseudo:${pn}`.slice(0, 128));
  return keys;
}
function getActiveBan(id, pseudo) {
  const now = Date.now();
  let changed = false, found = null;
  for (const k of banKeysFor(id, pseudo)) {
    const b = bans.get(k);
    if (!b) continue;
    if (b.until != null && Number(b.until) <= now) { bans.delete(k); changed = true; continue; }
    if (!found) found = b;
  }
  if (changed) saveBans();
  return found;
}
function adminAuthed(request) {
  const ip = clientIp(request);
  const now = Date.now();
  const failure = adminFailures.get(ip);
  if (failure && now < failure.reset && failure.count >= 10) return false;
  const tok = String(request.headers?.["x-admin-token"] || "").trim();
  let ok = false;
  if (tok !== "" && tok.length <= 256) {
    try {
      const actual = Buffer.from(tok, "utf8");
      const expected = Buffer.from(ADMIN_PASS, "utf8");
      ok = actual.length === expected.length && timingSafeEqual(actual, expected);
    } catch {}
  }
  if (ok) {
    adminFailures.delete(ip);
    return true;
  }
  if (!failure || now >= failure.reset) adminFailures.set(ip, { count: 1, reset: now + 60_000 });
  else failure.count++;
  return false;
}
function adminJson(response, code, obj) {
  response.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(obj));
  if (response._adminAction) recordAdminAction(response, code, obj);
}
// Historique des actions admin : action, cible, paramètres (sans secrets) et
// résultat. Le corps de la requête est noté par readJsonBody.
const ADMIN_LOG_SKIP_FIELDS = new Set(["password", "token"]);
function recordAdminAction(response, code, obj) {
  const action = response._adminAction;
  response._adminAction = null;
  const body = response._adminBody && typeof response._adminBody === "object" ? response._adminBody : {};
  const target = String(obj?.pseudo || body.pseudo || body.id || body.key || "").slice(0, 40);
  const params = Object.entries(body).filter(([k]) => !ADMIN_LOG_SKIP_FIELDS.has(k) && k !== "id")
    .map(([k, v]) => `${k}=${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" ");
  const ok = code < 400 && obj?.ok !== false;
  const detail = ok ? params : `${params}${params ? " · " : ""}échec : ${String(obj?.error || code)}`;
  adminLogAction(action, target, detail, ok);
}
function readJsonBody(request) {
  return new Promise((resolve) => {
    const done = resolve;
    resolve = (body) => { if (request._adminResponse) request._adminResponse._adminBody = body; done(body); };
    let size = 0;
    const chunks = [];
    request.on("data", (c) => {
      size += c.length;
      if (size > 100_000) { resolve(null); try { request.destroy(); } catch {} return; }
      chunks.push(c);
    });
    request.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { resolve(null); }
    });
    request.on("error", () => resolve(null));
  });
}
// Déconnecte un joueur en ligne (fiche admin modifiée : il doit recharger
// son compte depuis le serveur). Retourne true s'il était connecté.
function adminDisconnect(pid, reason) {
  let victimWs = null;
  for (const [, room] of rooms) {
    const entry = room.get(pid);
    if (entry?.ws) { victimWs = entry.ws; break; }
  }
  if (!victimWs) victimWs = instancePeers.get(pid)?.ws || null;
  if (pid) {
    peerNoGrace.set(pid, Date.now());
    removeFromAllRooms(pid);
    securityStates.delete(pid);
  }
  if (victimWs) {
    try { victimWs.send(JSON.stringify({ t: "adminKick", reason })); } catch {}
    setTimeout(() => { try { victimWs.close(); } catch {} }, 400);
  }
  return !!victimWs;
}

// Connexions qui savent téléporter leur joueur (voir adminMove), par socket.
const adminMovers = new Map();
function findAdminMover(pid) {
  for (const mover of adminMovers.values()) if (mover.id() === pid) return mover;
  return null;
}
function adminClampToMap(map, x, y) {
  const world = serverMaps.get(map)?.world;
  if (!world) return null;
  const clamp = (v, max, fallback) => Math.round(Math.max(40, Math.min(max - 40, Number.isFinite(Number(v)) && String(v).trim() !== "" ? Number(v) : fallback)));
  return { x: clamp(x, world.w, world.w / 2), y: clamp(y, world.h, world.h / 2) };
}
async function adminTeleportRequest(body, home) {
  const pid = String(body.id || "");
  const mover = findAdminMover(pid);
  let map, x, y;
  if (home) {
    const faction = mover?.faction() || adminInventory(pid || body.pseudo)?.faction;
    map = getFactionHomeMap(faction);
    ({ x, y } = baseArrival(serverMaps, map, faction));
  } else if (body.toPlayer) {
    const target = findAdminMover(String(body.toPlayer))?.state;
    if (!target) return { ok: false, error: "Le joueur cible n'est pas connecté." };
    if (target.instance === true) return { ok: false, error: "Le joueur cible est dans une Galaxy Gate." };
    map = String(target.serverMap || "").toLowerCase();
    x = Number(target.x) + 120; y = Number(target.y);
  } else {
    map = String(body.map || "").toLowerCase();
    x = body.x; y = body.y;
  }
  const spot = adminClampToMap(map, x, y);
  if (!spot) return { ok: false, error: "Carte inconnue." };
  if (mover) {
    const res = mover.move(map, spot.x, spot.y);
    return res.ok ? { ...res, ok: true, pseudo: String(mover.state.pseudo || ""), live: true } : res;
  }
  // Hors ligne : position enregistrée dans le compte, appliquée à la connexion.
  const res = adminSetPosition(pid || body.pseudo, map, spot.x, spot.y);
  if (res.ok) {
    // L'état gardé en mémoire ne doit pas écraser cette position au retour.
    cancelPeerGrace(res.pid);
    removeFromAllRooms(res.pid);
    securityStates.delete(res.pid);
  }
  return res.ok ? { ...res, live: false } : res;
}

// Joueurs connectés par carte (statistiques du panneau).
function adminLivePerMap() {
  const perMap = {};
  for (const [map, room] of rooms) if (room.size) perMap[map] = room.size;
  for (const [, entry] of instancePeers) {
    const map = String(entry?.mapId || entry?.state?.map || "gate");
    perMap[map] = (perMap[map] || 0) + 1;
  }
  return perMap;
}

// Outils du panneau : inventaire, objets, actions de compte, journaux, stats.
const ADMIN_TOOL_POSTS = {
  "/api/admin/generate-account": (b) => adminGenerateAccount(b),
  "/api/admin/give-item": (b) => adminGiveItem(b.id || b.pseudo, b.itemId, b.quantity),
  "/api/admin/adjust-stock": (b) => adminAdjustStock(b.id || b.pseudo, b.kind, b.key, b.delta),
  "/api/admin/remove-owned": (b) => adminRemoveOwned(b.id || b.pseudo, b.kind, b.key),
  "/api/admin/teleport-home": (b) => adminTeleportRequest(b, true),
  "/api/admin/teleport": (b) => adminTeleportRequest(b, false),
  "/api/admin/rename": (b) => adminRename(b.id || b.pseudo, b.value),
  "/api/admin/set-faction": (b) => adminSetFaction(b.id || b.pseudo, b.faction),
  "/api/admin/reset-password": (b) => adminResetPassword(b.id || b.pseudo),
  "/api/admin/report-status": (b) => adminSetReportStatus(b.id, b.status),
};
// Ces actions changent ce que le jeu connecté garde en mémoire : le joueur
// est déconnecté pour recharger son compte.
const ADMIN_TOOL_KICK = {
  "/api/admin/rename": "Ton pseudo a été changé par l'admin. Reconnecte-toi.",
  "/api/admin/set-faction": "Ta firme a été changée par l'admin. Reconnecte-toi.",
  "/api/admin/reset-password": "Ton mot de passe a été réinitialisé par l'admin.",
};
function handleAdminToolsApi(request, response, pathname) {
  const url = new URL(request.url || "/", "http://admin.local");
  const query = (key) => url.searchParams.get(key) || "";
  if (request.method === "GET") {
    if (pathname === "/api/admin/catalog") {
      const maps = [...serverMaps.entries()].map(([id, m]) => ({ id, w: Number(m?.world?.w) || 0, h: Number(m?.world?.h) || 0 }))
        .filter((m) => m.w > 0).sort((a, b) => a.id.localeCompare(b.id, "fr", { numeric: true }));
      adminJson(response, 200, { ok: true, ...adminCatalog(), maps });
      return true;
    }
    if (pathname === "/api/admin/inventory") { const res = adminInventory(query("id")); adminJson(response, res.ok ? 200 : 404, res); return true; }
    if (pathname === "/api/admin/player-logs") {
      const res = adminPlayerLogs(query("id"), { before: query("before"), q: query("q"), type: query("type"), limit: query("limit") });
      adminJson(response, res.ok ? 200 : 404, res);
      return true;
    }
    if (pathname === "/api/admin/reports") { const res = adminListReports({ status: query("status") || "open" }); adminJson(response, res.ok ? 200 : 500, res); return true; }
    if (pathname === "/api/admin/admin-log") { adminJson(response, 200, adminActionLog({ before: query("before"), q: query("q") })); return true; }
    if (pathname === "/api/admin/server-log") {
      adminJson(response, 200, { ok: true, ...readServerLog({ since: query("since"), level: query("level"), q: query("q") }) });
      return true;
    }
    if (pathname === "/api/admin/stats") {
      const res = adminStats();
      adminJson(response, res.ok ? 200 : 500, { ...res, livePerMap: adminLivePerMap(), uptimeSec: Math.round(process.uptime()),
        memoryMb: Math.round(process.memoryUsage().rss / 1048576) });
      return true;
    }
    return false;
  }
  const run = ADMIN_TOOL_POSTS[pathname];
  if (!run || request.method !== "POST") return false;
  readJsonBody(request).then(async (body) => {
    try {
      const res = await run(body && typeof body === "object" ? body : {});
      if (res?.ok === true && ADMIN_TOOL_KICK[pathname]) res.disconnected = adminDisconnect(String(res.pid || ""), ADMIN_TOOL_KICK[pathname]);
      adminJson(response, res?.ok === true ? 200 : res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Échec." });
    } catch { adminJson(response, 500, { ok: false, error: "Erreur serveur." }); }
  });
  return true;
}

function handleAdminApi(request, response, pathname) {
  if (!pathname.startsWith("/api/admin/")) return false;
  // Demande transmise par le panneau d'un autre serveur : secret partagé.
  if (!peerAuthorized(request) && !adminAuthed(request)) { adminJson(response, 401, { ok: false, error: "Non autorise." }); return true; }
  const now = Date.now();
  if (pathname === "/api/admin/servers" && request.method === "GET") {
    const count = Object.values(adminLivePerMap()).reduce((sum, n) => sum + n, 0);
    const name = GAME_SERVERS.find((s) => s.id === SERVER_ID)?.name || "";
    const self = { id: SERVER_ID, name, count, online: true };
    if (new URL(request.url, "http://admin.local").searchParams.has("self")) { adminJson(response, 200, { ok: true, ...self }); return true; }
    peerServers().then((others) => {
      const servers = [self, ...others].map((s) => ({ ...s, name: s.name || GAME_SERVERS.find((g) => g.id === s.id)?.name || "" }))
        .sort((a, b) => (a.id || Infinity) - (b.id || Infinity));
      adminJson(response, 200, { ok: true, current: SERVER_ID, servers });
    });
    return true;
  }
  // Serveur choisi dans le panneau : s'il s'agit d'un autre, il traite tout
  // (et garde l'action dans son propre historique).
  const wanted = Math.floor(Number(request.headers["x-orbit-server"]) || 0);
  if (wanted > 0 && wanted !== SERVER_ID) {
    const { search } = new URL(request.url, "http://admin.local");
    Promise.resolve(request.method === "GET" ? undefined : readJsonBody(request))
      .then((body) => peerAdmin(wanted, encodeURI(pathname) + search, request.method, body))
      .then((answer) => adminJson(response, answer?.status || 502, answer?.out || { ok: false, error: `Le serveur ${wanted} ne répond pas.` }))
      .catch(() => adminJson(response, 502, { ok: false, error: `Le serveur ${wanted} ne répond pas.` }));
    return true;
  }
  if (request.method === "POST") {
    response._adminAction = pathname.slice("/api/admin/".length).slice(0, 40);
    request._adminResponse = response;
  }
  if (handleAdminToolsApi(request, response, pathname)) return true;
  if (pathname === "/api/admin/peers" && request.method === "GET") {
    const peers = [];
    for (const [map, room] of rooms) {
      for (const [pid, entry] of room) {
        const s = entry?.state || {};
        peers.push({
          id: String(pid), pseudo: String(s.pseudo || "Pilote").slice(0, 20),
          authed: String(pid).startsWith("u_"), map,
          x: Math.round(Number(s.x) || 0), y: Math.round(Number(s.y) || 0),
          dead: s.dead === true, muted: chatMutes.has(String(pid)),
          connectedSec: Math.max(0, Math.round((now - Number(s.connectedAt || now)) / 1000)),
        });
      }
    }
    // Joueurs en instance perso (Galaxy Gates : alpha/beta/gamma/delta/epsilon/zeta/kappa/lambda/kronos) : hors
    // room mais connectés — visibles ici avec le badge gate.
    for (const [pid, entry] of instancePeers) {
      const s = entry?.state || {};
      peers.push({
        id: String(pid), pseudo: String(s.pseudo || "Pilote").slice(0, 20),
        authed: String(pid).startsWith("u_"), map: String(entry.mapId || s.map || "?"),
        x: Math.round(Number(s.x) || 0), y: Math.round(Number(s.y) || 0),
        dead: s.dead === true, muted: chatMutes.has(String(pid)),
        connectedSec: Math.max(0, Math.round((now - Number(s.connectedAt || now)) / 1000)),
        instance: true,
      });
    }
    adminJson(response, 200, { ok: true, peers, count: peers.length });
    return true;
  }
  if (pathname === "/api/admin/chat" && request.method === "GET") {
    // Tchat en direct pour le panneau admin (lire l'historique global).
    // Répondre = POST /api/admin/broadcast (message [ADMIN] à tous).
    adminJson(response, 200, { ok: true, list: chatHistory });
    return true;
  }
  if (pathname === "/api/admin/bans" && request.method === "GET") {
    // Liste des bannissements actifs (expirés purgés).
    getActiveBan("", "");
    adminJson(response, 200, { ok: true, bans: [...bans.values()] });
    return true;
  }
  if (pathname === "/api/admin/cheat" && request.method === "GET") {
    // Anticheat : dossiers gelés en attente de modération + suspects live
    // (score d'audit > 0). Libérer = unban existant ; bannir définitif =
    // ban existant (écrase le gel).
    getActiveBan("", "");
    const holds = [];
    for (const [key, b] of bans) {
      if (!b || b.cheatHold !== true) continue;
      holds.push({
        key, pseudo: String(b.pseudo || ""), reason: String(b.reason || ""),
        at: Number(b.at) || 0,
        evidence: b.evidence && typeof b.evidence === "object" ? b.evidence : null,
      });
    }
    holds.sort((x, y) => y.at - x.at);
    const suspects = [];
    const seen = new Set();
    const collect = (pid, st, map, online = true) => {
      const a = st && st._audit;
      const recent = st?._security && Date.now() - st._security.last.at < 300000;
      if (!a || (!(Number(a.score) > 0) && !recent && !a.flagged)) return;
      if (seen.has(pid)) return;
      seen.add(pid);
      suspects.push({
        id: pid, pseudo: String(st.pseudo || ""), online, map: map || null,
        score: Math.round(Number(a.score) || 0), strikes: Number(a.strikes || 0),
        last: a.last && typeof a.last === "object" ? a.last : null,
        flagged: a.flagged && typeof a.flagged === "object" ? a.flagged : null,
        security: st._security || null,
        clockBlocked: st._clockGuard?.blocked === true,
      });
    };
    for (const [map, room] of rooms) {
      for (const [pid, e] of room) { if (e && e.state) collect(pid, e.state, map, e.ws?.readyState === 1); }
    }
    for (const [pid, e] of instancePeers) {
      if (e && e.state) collect(pid, e.state, e.mapId || null, e.ws?.readyState === 1);
    }
    // Une deconnexion ne fait pas disparaitre les derniers signalements.
    for (const [pid, st] of securityStates) collect(pid, st, st.serverMap, false);
    suspects.sort((x, y) => y.score - x.score);
    adminJson(response, 200, { ok: true, holds, suspects: suspects.slice(0, 100) });
    return true;
  }
  if (pathname === "/api/admin/ships" && request.method === "GET") {
    // Familles de vaisseaux pour le select "give module" du panneau admin.
    adminJson(response, 200, { ok: true, ships: adminShipFamilies() });
    return true;
  }
  if (pathname === "/api/admin/drone-designs" && request.method === "GET") {
    // Designs de drones pour le select "give design" du panneau admin.
    adminJson(response, 200, { ok: true, designs: adminDroneDesigns() });
    return true;
  }
  if (pathname === "/api/admin/accounts" && request.method === "GET") {
    // Tous les comptes (connectés + hors ligne) + invités connectés.
    // Mêmes actions que les connectés : mute/ban/give par id/pseudo.
    // Kick réservé aux connectés (ok:false si hors ligne).
    const liveById = new Map();
    for (const [map, room] of rooms) {
      for (const [pid, entry] of room) {
        const s = entry?.state || {};
        liveById.set(String(pid), {
          id: String(pid), pseudo: String(s.pseudo || "Pilote").slice(0, 20),
          authed: String(pid).startsWith("u_"), map,
          x: Math.round(Number(s.x) || 0), y: Math.round(Number(s.y) || 0),
          dead: s.dead === true, muted: chatMutes.has(String(pid)),
          connectedSec: Math.max(0, Math.round((now - Number(s.connectedAt || now)) / 1000)),
          instance: false,
        });
      }
    }
    for (const [pid, entry] of instancePeers) {
      const s = entry?.state || {};
      liveById.set(String(pid), {
        id: String(pid), pseudo: String(s.pseudo || "Pilote").slice(0, 20),
        authed: String(pid).startsWith("u_"), map: String(entry.mapId || s.map || "?"),
        x: Math.round(Number(s.x) || 0), y: Math.round(Number(s.y) || 0),
        dead: s.dead === true, muted: chatMutes.has(String(pid)),
        connectedSec: Math.max(0, Math.round((now - Number(s.connectedAt || now)) / 1000)),
        instance: true,
      });
    }
    let accounts = [];
    try { accounts = adminListAccounts() || []; } catch { accounts = []; }
    const out = accounts.map((a) => {
      const live = liveById.get(String(a.id)) || null;
      const ban = getActiveBan(String(a.id), String(a.pseudo));
      return {
        ...a,
        online: !!live,
        map: live ? live.map : null,
        x: live ? live.x : null,
        y: live ? live.y : null,
        dead: live ? live.dead : null,
        muted: chatMutes.has(String(a.id)),
        connectedSec: live ? live.connectedSec : null,
        instance: live ? live.instance === true : false,
        banned: !!ban,
        banUntil: ban ? (ban.until != null ? Number(ban.until) : null) : null,
        banReason: ban ? String(ban.reason || "") : null,
      };
    });
    // Invités connectés (sans compte) : pas de fiche hors ligne possible.
    const guests = [...liveById.values()].filter((p) => !String(p.id).startsWith("u_"));
    const onlineCount = [...liveById.keys()].length;
    adminJson(response, 200, { ok: true, accounts: out, guests, onlineCount, total: out.length });
    return true;
  }
  if ((pathname === "/api/admin/broadcast" || pathname === "/api/admin/kick" || pathname === "/api/admin/mute" || pathname === "/api/admin/debug-account" || pathname === "/api/admin/give" || pathname === "/api/admin/give-exp" || pathname === "/api/admin/give-honor" || pathname === "/api/admin/give-module" || pathname === "/api/admin/give-title" || pathname === "/api/admin/reset-gg" || pathname === "/api/admin/give-gg" || pathname === "/api/admin/give-drone-design" || pathname === "/api/admin/ban" || pathname === "/api/admin/unban" || pathname === "/api/admin/delete" || pathname === "/api/admin/cheat-hold") && request.method === "POST") {
    readJsonBody(request).then((body) => {
      try {
        if (pathname === "/api/admin/debug-account") {
          const res = adminDebugAccount(String(body?.id || body?.pseudo || ""));
          if (!res || res.ok !== true) {
            adminJson(response, res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Correction impossible." });
            return;
          }
          adminDisconnect(String(res.pid || ""), "Compte remis en etat par l'admin. Reconnecte-toi.");
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/delete") {
          // Suppression DEFINITIVE d'un compte : users, sessions, pvp_stats,
          // npc_reward_tx, amis + demandes (les deux sens). Le classement et
          // les listes d'amis sont dérivés de ces tables : le joueur
          // disparaît partout comme s'il n'avait jamais existé.
          const res = adminDeleteAccount(String(body?.id || body?.pseudo || ""));
          if (!res || res.ok !== true) {
            adminJson(response, 404, res || { ok: false, error: "Compte introuvable." });
            return;
          }
          try {
            const pid = String(res.pid || "");
            const pseudoNorm = String(res.pseudo || "").trim().toLowerCase();
            // Purge bannissements + mute liés au compte supprimé.
            let bansChanged = false;
            if (pid && bans.delete(pid)) bansChanged = true;
            const pseudoKey = pseudoNorm ? `pseudo:${pseudoNorm}`.slice(0, 128) : "";
            if (pseudoKey && bans.delete(pseudoKey)) bansChanged = true;
            if (bansChanged) saveBans();
            if (pid) chatMutes.delete(pid);
            // Déconnexion live si connecté (rooms + instances).
            let victimWs = null;
            for (const [, room] of rooms) {
              const entry = room.get(pid);
              if (entry?.ws) { victimWs = entry.ws; break; }
            }
            if (!victimWs) {
              const ie = instancePeers.get(pid);
              if (ie?.ws) victimWs = ie.ws;
            }
            if (victimWs) {
              try {
                if (victimWs.readyState === 1) victimWs.send(JSON.stringify({ t: "adminKick", reason: "Compte supprimé par l'admin." }));
              } catch {}
            }
            if (pid) removeFromAllRooms(pid);
            if (pid) peerNoGrace.set(pid, Date.now());
            if (victimWs) {
              const ws = victimWs;
              setTimeout(() => { try { ws.close(); } catch {} }, 500);
            }
            // Groupes : éjecte le fantôme des groupes en mémoire.
            try {
              socialPeerGone(pid, {
                id: pid, state: { pseudo: res.pseudo }, authed: true,
                send: () => {},
                sendTo: (to, obj) => sendToPeer(to, obj),
                findByPseudo: (pseudo) => findPeerByPseudo(pseudo),
                describe: (p) => (String(p) === pid
                  ? { id: pid, pseudo: String(res.pseudo || "Pilote").slice(0, 20), online: false }
                  : describePeer(p)),
              }, { graceMs: 0 });
            } catch {}
            // Amis : refresh live de leur liste + présence hors ligne.
            try {
              for (const fid of (res.affected || [])) {
                const fpid = `u_${String(fid)}`;
                sendToPeer(fpid, { t: "friendsChanged" });
                sendToPeer(fpid, { t: "friendOnline", id: pid, pseudo: String(res.pseudo || "Pilote").slice(0, 20), online: false });
              }
            } catch {}
            try {
              const rawUid = String(res.id || "");
              if (rawUid) notifyFriendPresence(rawUid, false);
            } catch {}
          } catch {}
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/give") {
          // GiveCredit : pseudo + quantité (négatif = retirer). Notifie le
          // joueur s'il est connecté ; sinon récupéré à sa prochaine synchro.
          const res = adminGiveCredits(String(body?.pseudo || ""), body?.amount);
          if (!res || res.ok !== true) {
            adminJson(response, res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Montant invalide." });
            return;
          }
          try {
            const peer = findPeerByPseudo(res.pseudo);
            if (peer) {
              const txt = `L'admin t'a ${res.given > 0 ? "donné" : "retiré"} ${Math.abs(res.given).toLocaleString("fr-FR")} crédits. Nouveau solde : ${res.after.toLocaleString("fr-FR")}.`;
              sendToPeer(peer.id, { t: "chatMsg", from: "[ADMIN]", text: txt, at: Date.now(), by: "admin" });
            }
          } catch {}
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/give-exp") {
          const res = adminGiveExperience(String(body?.pseudo || ""), body?.amount);
          if (!res || res.ok !== true) {
            adminJson(response, res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Montant invalide." });
            return;
          }
          try {
            const peer = findPeerByPseudo(res.pseudo);
            if (peer) {
              const txt = `L'admin t'a ${res.given > 0 ? "donné" : "retiré"} ${Math.abs(res.given).toLocaleString("fr-FR")} EXP. Nouveau total : ${res.after.toLocaleString("fr-FR")}.`;
              sendToPeer(peer.id, { t: "chatMsg", from: "[ADMIN]", text: txt, at: Date.now(), by: "admin" });
            }
          } catch {}
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/give-honor") {
          const res = adminGiveHonor(String(body?.pseudo || ""), body?.amount);
          if (!res || res.ok !== true) {
            adminJson(response, res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Montant invalide." });
            return;
          }
          try {
            const peer = findPeerByPseudo(res.pseudo);
            if (peer) {
              const txt = `L'admin t'a ${res.given > 0 ? "donné" : "retiré"} ${Math.abs(res.given).toLocaleString("fr-FR")} honneur. Nouveau total : ${res.after.toLocaleString("fr-FR")}.`;
              sendToPeer(peer.id, { t: "chatMsg", from: "[ADMIN]", text: txt, at: Date.now(), by: "admin" });
            }
          } catch {}
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/give-module") {
          // Give module roulette : pseudo + famille vaisseau + stat + %.
          // Notifie le joueur s'il est connecté ; sinon récupéré à sa synchro.
          const res = adminGiveModule(String(body?.pseudo || ""), String(body?.shipId || ""), String(body?.stat || ""), body?.pct);
          if (!res || res.ok !== true) {
            adminJson(response, res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Paramètres invalides." });
            return;
          }
          try {
            const peer = findPeerByPseudo(res.pseudo);
            if (peer) {
              const b = res.module?.bonuses?.[0] || {};
              const txt = `L'admin t'a donné un module ${res.module?.shipId} : ${b.pct > 0 ? "+" : ""}${b.pct}% ${b.stat}.`;
              sendToPeer(peer.id, { t: "chatMsg", from: "[ADMIN]", text: txt, at: Date.now(), by: "admin" });
            }
          } catch {}
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/give-title") {
          // Give un titre cadeau : pseudo + texte libre + couleur hexa.
          // Le joueur le voit débloqué dans sa fenêtre Titre à sa synchro.
          const res = adminGiveTitle(String(body?.pseudo || ""), String(body?.name || ""), String(body?.color || ""));
          if (!res || res.ok !== true) {
            adminJson(response, res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Paramètres invalides." });
            return;
          }
          try {
            const peer = findPeerByPseudo(res.pseudo);
            if (peer) {
              const txt = `L'admin t'a donné le titre « ${res.title?.name} » (fenêtre Titres).`;
              sendToPeer(peer.id, { t: "chatMsg", from: "[ADMIN]", text: txt, at: Date.now(), by: "admin" });
            }
          } catch {}
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/give-gg") {          // Ajoute +1 complétion Galaxy Gate (pseudo + gate ou "all"), +1 pièce Kronos.
          // L'anneau doré apparaît à la prochaine synchro du joueur.
          const res = adminGiveGalaxyGate(String(body?.pseudo || ""), String(body?.gate || ""));
          if (!res || res.ok !== true) {
            adminJson(response, res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Paramètres invalides." });
            return;
          }
          try {
            const peer = findPeerByPseudo(res.pseudo);
            if (peer) {
              const names = (res.gates || []).map((g) => {
                const n = Number(res.after?.[g]);
                return String(g).slice(0, 1).toUpperCase() + String(g).slice(1) + (Number.isFinite(n) ? ` x${n}` : "");
              });
              const txt = `L'admin t'a ajouté la GG ${names.join(", ")} (anneau ajouté).`;
              sendToPeer(peer.id, { t: "chatMsg", from: "[ADMIN]", text: txt, at: Date.now(), by: "admin" });
            }
          } catch {}
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/give-drone-design") {
          // Donne un design de drone (pseudo + design + quantité 1-99).
          const res = adminGiveDroneDesign(String(body?.pseudo || ""), String(body?.design || ""), body?.count);
          if (!res || res.ok !== true) {
            adminJson(response, res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Paramètres invalides." });
            return;
          }
          try {
            const peer = findPeerByPseudo(res.pseudo);
            if (peer) {
              const txt = `L'admin t'a donné ${res.given}x design ${res.name} (stock : ${res.after}).`;
              sendToPeer(peer.id, { t: "chatMsg", from: "[ADMIN]", text: txt, at: Date.now(), by: "admin" });
            }
          } catch {}
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/reset-gg") {
          // Retire la complétion d'une Galaxy Gate (pseudo + gate ou "all").
          // L'anneau doré disparaît à la prochaine synchro du joueur.
          const res = adminResetGalaxyGate(String(body?.pseudo || ""), String(body?.gate || ""));
          if (!res || res.ok !== true) {
            adminJson(response, res?.error === "Compte introuvable." ? 404 : 400, res || { ok: false, error: "Paramètres invalides." });
            return;
          }
          try {
            const peer = findPeerByPseudo(res.pseudo);
            if (peer) {
              const names = (res.gates || []).map((g) => String(g).slice(0, 1).toUpperCase() + String(g).slice(1));
              const txt = `L'admin t'a retiré la GG ${names.join(", ")} (anneau retiré).`;
              sendToPeer(peer.id, { t: "chatMsg", from: "[ADMIN]", text: txt, at: Date.now(), by: "admin" });
            }
          } catch {}
          adminJson(response, 200, res);
          return;
        }
        if (pathname === "/api/admin/broadcast") {
          const text = String(body?.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
          if (!text) { adminJson(response, 400, { ok: false, error: "Message vide." }); return; }
          const entry = { from: "[ADMIN]", text, at: Date.now(), by: "admin", adminBlast: true };
          pushChatHistory(entry);
          broadcastAll(JSON.stringify({ t: "chatMsg", ...entry }));
          adminJson(response, 200, { ok: true });
          return;
        }
        if (pathname === "/api/admin/unban") {
          const key = String(body?.key || "").slice(0, 128);
          const removed = key ? bans.delete(key) : false;
          if (removed) saveBans();
          if (key && key.startsWith("u_")) chatMutes.delete(key);
          adminJson(response, 200, { ok: removed });
          return;
        }
        if (pathname === "/api/admin/ban") {
          // Bannissement temporaire : id (connecté) ou pseudo (connecté ou
          // non). Bloque la CONNEXION jusqu'à expiration (null = définitif).
          // Victime déconnectée aussitôt (popup motif + date), message
          // [Système] public, persistance bans.json.
          let targetId = String(body?.id || "").slice(0, 128);
          let targetPseudo = String(body?.pseudo || "").trim().slice(0, 20);
          let peerWs = null;
          if (targetId || targetPseudo) {
            outer: {
              for (const [, room] of rooms) {
                for (const [pid, entry] of room) {
                  if ((targetId && String(pid) === targetId)
                    || (targetPseudo && String(entry?.state?.pseudo || "").trim().toLowerCase() === targetPseudo.toLowerCase())) {
                    targetId = String(pid);
                    targetPseudo = String(entry?.state?.pseudo || targetPseudo || "Pilote").slice(0, 20);
                    peerWs = entry?.ws || null;
                    break outer;
                  }
                }
              }
              for (const [pid, entry] of instancePeers) {
                if ((targetId && String(pid) === targetId)
                  || (targetPseudo && String(entry?.state?.pseudo || "").trim().toLowerCase() === targetPseudo.toLowerCase())) {
                  targetId = String(pid);
                  targetPseudo = String(entry?.state?.pseudo || targetPseudo || "Pilote").slice(0, 20);
                  peerWs = entry?.ws || null;
                  break outer;
                }
              }
            }
          }
          const keys = banKeysFor(targetId.startsWith("u_") ? targetId : "", targetPseudo);
          if (!keys.length) { adminJson(response, 400, { ok: false, error: "Pseudo ou id manquant." }); return; }
          let durationMs = body?.durationMs == null ? null : Math.floor(Number(body.durationMs));
          if (durationMs != null) {
            if (!Number.isFinite(durationMs) || durationMs <= 0) { adminJson(response, 400, { ok: false, error: "Durée invalide." }); return; }
            durationMs = Math.min(durationMs, 5 * 365 * 86400_000); // plafond 5 ans
          }
          const reason = String(body?.reason || "Comportement inapproprié.").replace(/\s+/g, " ").trim().slice(0, 200) || "Comportement inapproprié.";
          const until = durationMs == null ? null : Date.now() + durationMs;
          for (const k of keys) {
            bans.set(k, { key: k, pseudo: targetPseudo || k, reason, until, at: Date.now() });
          }
          saveBans();
          if (targetId) chatMutes.add(targetId);
          // Déconnexion immédiate si connecté (popup motif + date côté client).
          if (peerWs) {
            try {
              if (peerWs.readyState === 1) peerWs.send(JSON.stringify({ t: "banned", reason, until }));
            } catch {}
            if (targetId) removeFromAllRooms(targetId);
            if (targetId) peerNoGrace.set(targetId, Date.now());
            const victimWs = peerWs;
            setTimeout(() => { try { victimWs.close(); } catch {} }, 800);
          }
          // Message [Système] public (tchat seul, pas de bannière).
          const sysEntry = { from: "[Système]", text: `Un joueur a été banni. Motif : ${reason}`, at: Date.now(), by: "admin" };
          pushChatHistory(sysEntry);
          broadcastAll(JSON.stringify({ t: "chatMsg", ...sysEntry }));
          adminJson(response, 200, { ok: true, pseudo: targetPseudo, reason, until });
          return;
        }
        if (pathname === "/api/admin/cheat-hold") {
          // Gel manuel anticheat (modération) : kick + gel du compte en
          // attente d'examen, comme la sanction auto. Pseudo ou id.
          const targetId = String(body?.id || "").slice(0, 128);
          const targetPseudo = String(body?.pseudo || "").trim().slice(0, 20);
          const reason = String(body?.reason || "Dossier anticheat — en cours d'examen par la modération.").replace(/\s+/g, " ").trim().slice(0, 200);
          let pid = "";
          if (targetId) {
            pid = targetId;
          } else if (targetPseudo) {
            const low = targetPseudo.toLowerCase();
            outer: {
              for (const [, room] of rooms) {
                for (const [rid, entry] of room) {
                  if (String(entry?.state?.pseudo || "").trim().toLowerCase() === low) { pid = String(rid); break outer; }
                }
              }
              for (const [rid, entry] of instancePeers) {
                if (String(entry?.state?.pseudo || "").trim().toLowerCase() === low) { pid = String(rid); break outer; }
              }
            }
          }
          if (!pid) {
            // Hors ligne : gel par clé pseudo (bloqué à la prochaine connexion).
            if (!targetPseudo) { adminJson(response, 400, { ok: false, error: "Pseudo ou id manquant." }); return; }
            const key = `pseudo:${targetPseudo.toLowerCase()}`.slice(0, 128);
            bans.set(key, { key, pseudo: targetPseudo, reason, until: null, at: Date.now(), cheatHold: true, evidence: { manual: true } });
            saveBans();
            adminJson(response, 200, { ok: true, pseudo: targetPseudo, offline: true });
            return;
          }
          const res = punishCheater(pid, { manual: true, at: Date.now() }, reason);
          adminJson(response, 200, res);
          return;
        }
        const pid = String(body?.id || "");
        if (!pid) { adminJson(response, 400, { ok: false, error: "Id manquant." }); return; }
        if (pathname === "/api/admin/kick") {
          let found = false;
          const reason = String(body?.reason || "Comportement inapproprié.").slice(0, 200);
          if (pid) peerNoGrace.set(pid, Date.now());
          for (const [map, room] of rooms) {
            const entry = room.get(pid);
            if (!entry || !entry.ws) continue;
            found = true;
            // La victime pète (visible par tous) puis est déconnectée
            // avec le motif. Fermeture différée : laisse passer les messages.
            try {
              if (entry.ws.readyState === 1) entry.ws.send(JSON.stringify({ t: "adminKick", reason }));
            } catch {}
            try {
              broadcastRoom(room, JSON.stringify({ t: "adminBoom", id: pid, x: Math.round(Number(entry.state?.x) || 0), y: Math.round(Number(entry.state?.y) || 0) }), pid);
            } catch {}
            const victimWs = entry.ws;
            setTimeout(() => { try { victimWs.close(); } catch {} }, 500);
          }
          // Joueur en instance perso (gate) : même sanction (pas d'explosion
          // visible, il est seul sur sa map).
          if (!found) {
            const entry = instancePeers.get(pid);
            if (entry?.ws) {
              found = true;
              try {
                if (entry.ws.readyState === 1) entry.ws.send(JSON.stringify({ t: "adminKick", reason }));
              } catch {}
              const victimWs = entry.ws;
              setTimeout(() => { try { victimWs.close(); } catch {} }, 500);
            }
          }
          adminJson(response, 200, { ok: !!found });
          return;
        }
        // mute
        if (body?.muted === false) chatMutes.delete(pid);
        else chatMutes.add(pid);
        adminJson(response, 200, { ok: true, muted: chatMutes.has(pid) });
      } catch {
        adminJson(response, 500, { ok: false, error: "Erreur serveur." });
      }
    });
    return true;
  }
  adminJson(response, 404, { ok: false, error: "Inconnu." });
  return true;
}

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".gif": "image/gif",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

// Compression des fichiers texte (code, styles, données) : ~5x moins
// d'octets à chaque lancement (le code est en no-store, donc retéléchargé
// à chaque fois). Préparée une seule fois par fichier et par version
// (etag), puis servie depuis la mémoire.
const COMPRESSIBLE_EXTENSIONS = new Set([".js", ".mjs", ".css", ".json", ".html", ".svg", ".txt"]);
const COMPRESS_MIN_BYTES = 1024;
const COMPRESSED_CACHE_MAX_BYTES = 96 * 1024 * 1024;
const compressedCache = new Map(); // `${file}|${etag}|${encoding}` -> Promise<Buffer>
let compressedCacheBytes = 0;
const brotliAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);
function pickContentEncoding(acceptEncoding) {
  const accepted = new Map();
  for (const part of String(acceptEncoding || "").toLowerCase().split(",")) {
    const [name, ...params] = part.trim().split(";");
    if (!name) continue;
    const q = params.map(v => v.trim()).find(v => v.startsWith("q="));
    accepted.set(name, q ? Number(q.slice(2)) : 1);
  }
  if ((accepted.get("br") ?? 0) > 0) return "br";
  if ((accepted.get("gzip") ?? 0) > 0) return "gzip";
  return null;
}
const compressedSizes = new Map(); // clé -> octets (versions prêtes)
function dropCompressed(key) {
  compressedCache.delete(key);
  const size = compressedSizes.get(key);
  if (size != null) { compressedSizes.delete(key); compressedCacheBytes -= size; }
}
function compressedFile(file, etag, encoding, load) {
  const key = `${file}|${etag}|${encoding}`;
  let job = compressedCache.get(key);
  if (job) {
    compressedCache.delete(key); compressedCache.set(key, job); // plus récent
    return job;
  }
  // Ancienne version du même fichier : remplacée.
  for (const old of [...compressedCache.keys()]) {
    if (old.startsWith(`${file}|`) && old.endsWith(`|${encoding}`)) dropCompressed(old);
  }
  job = Promise.resolve().then(load).then(body => encoding === "br"
    ? brotliAsync(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 9, [zlibConstants.BROTLI_PARAM_SIZE_HINT]: body.length } })
    : gzipAsync(body, { level: 7 })
  ).then(out => {
    if (compressedCache.get(key) === job) {
      compressedSizes.set(key, out.length);
      compressedCacheBytes += out.length;
      while (compressedCacheBytes > COMPRESSED_CACHE_MAX_BYTES && compressedSizes.size > 1) {
        dropCompressed(compressedSizes.keys().next().value);
      }
    }
    return out;
  });
  job.catch(() => dropCompressed(key));
  compressedCache.set(key, job);
  return job;
}

// --- Serveur unique : HTTP statique + API comptes + WebSocket ---
const server = createServer(async (request, response) => {
  try {
    setSecurityHeaders(response);
    // Laisse passer les upgrades WS vers le WebSocketServer (noServer)
    if (request.headers.upgrade) return;
    // Panneau admin : /api/admin/* (token ORBIT_ADMIN_PASS, avant /api/*).
    try {
      const adminPath = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      if (handleAdminApi(request, response, adminPath)) return;
    } catch (e) {
      console.error("[admin]", e?.message || e);
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ ok: false, error: "Erreur serveur." }));
      return;
    }
    // Comptes serveur : /api/* (register, login, me, save, logout, ping).
    try {
      if (handleAccountApi(request, response)) return;
    } catch (e) {
      console.error("[api]", e?.message || e);
      response.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      response.end(JSON.stringify({ ok: false, error: "Erreur serveur." }));
      return;
    }
    const publicUrl = new URL(request.url, "http://localhost");
    const pathname = decodeURIComponent(publicUrl.pathname);
    const canonicalRoutes = new Map([
      ["/PUBLIC/AUTH.html", "/login"],
      ["/index.html", "/game"],
    ]);
    const canonicalPath = canonicalRoutes.get(pathname);
    if (canonicalPath) {
      response.writeHead(308, {
        location: `${canonicalPath}${publicUrl.search}`,
        "cache-control": "no-store",
      });
      response.end();
      return;
    }
    const relative = publicRelativePath(pathname);
    const file = normalize(join(root, relative));
    if (file !== root && !file.startsWith(`${root}\\`) && !file.startsWith(`${root}/`)) throw new Error("Invalid path");
    const info = await stat(file);
    if (!info.isFile()) throw new Error("Not a file");
    const etag = `W/"${info.size.toString(16)}-${info.mtimeMs.toString(16)}"`;
    response.setHeader("etag", etag);
    const extension = extname(file).toLowerCase();
    // index.html et ses modules doivent toujours provenir du même déploiement.
    // `no-cache` autorisait encore leur stockage et certains navigateurs/proxys
    // reprenaient alors une ancienne interface après une reconnexion.
    const cacheControl = extension === ".html" || extension === ".js" || extension === ".css"
      ? "no-store"
      : "no-cache";
    response.setHeader("cache-control", cacheControl);
    if (request.headers["if-none-match"]?.split(/\s*,\s*/).includes(etag)) {
      response.writeHead(304);
      response.end();
      return;
    }
    const contentType = mimeTypes[extension] || "application/octet-stream";
    const encoding = COMPRESSIBLE_EXTENSIONS.has(extension) && info.size >= COMPRESS_MIN_BYTES
      ? pickContentEncoding(request.headers["accept-encoding"]) : null;
    if (COMPRESSIBLE_EXTENSIONS.has(extension)) response.setHeader("vary", "accept-encoding");
    if (encoding) {
      let packed = null;
      try { packed = await compressedFile(file, etag, encoding, () => readFile(file)); } catch {}
      if (packed) {
        response.writeHead(200, { "content-type": contentType, "cache-control": cacheControl,
          "content-encoding": encoding, "content-length": packed.length });
        response.end(request.method === "HEAD" ? undefined : packed);
        return;
      }
    }
    response.writeHead(200, {
      "content-type": contentType,
      "cache-control": cacheControl,
    });
    response.end(request.method === "HEAD" ? undefined : await readFile(file));
  } catch {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Fichier introuvable");
  }
});

// --- Multi minimal Etape 1 : rooms par map, broadcast positions 20 Hz ---
// Etape 3 : simu NPC serveur par map zone (positions, HP, mort, killer).
// Protocole (JSON) :
//  client -> serveur : { t:"hello", map, pseudo, shipId } puis { t:"pos", x,y,angle,shipId,pseudo,dead,hpPct,shPct,atk,tx,ty },
//    { t:"map", map } et { t:"hit", uid, dmg, pen, critChance, critMult, weaken, kind }
//  serveur -> client : { t:"welcome", id } puis { t:"snapshot", players:[...], npc:[...] } 20x/s
const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
// Un snapshot complet est remplace 50 ms plus tard : ne jamais empiler des
// etats obsoletes pour un client dont la connexion ne suit plus.
const SNAPSHOT_BACKPRESSURE_LIMIT = 256 * 1024;
const NPC_NEAR_PLAYER_RADIUS = 2000;
const PLAYER_NEAR_PLAYER_RADIUS = 2600;
// Trace de mouvement relayee aux autres joueurs : les 4 dernieres positions
// [ct, x, y, vx, vy, angle], datees par l'horloge du jeu emetteur (ct). Les
// autres ecrans rejouent ainsi exactement le trajet et l'orientation vecus
// (SRC/CORE/NETPLAY.js). Simple repere de rendu : la position est celle que
// le serveur a retenue, et ct n'accorde aucun droit de mouvement.
const MOTION_TRAIL_SAMPLES = 4;
function pushMotionSample(state, rawCt) {
  const ct = Math.round(Number(rawCt));
  if (!Number.isFinite(ct) || ct < 0 || ct > 1e12) return;
  const trail = Array.isArray(state._trail) ? state._trail : (state._trail = []);
  const lastCt = trail.length >= 6 ? trail[trail.length - 6] : -Infinity;
  if (ct <= lastCt) {
    if (ct >= lastCt - 3000) return;
    // Horloge du jeu repartie de zero (page rechargee).
    trail.length = 0;
  }
  trail.push(ct, Math.round(Number(state.x) || 0), Math.round(Number(state.y) || 0),
    Math.round(Number(state.vx) || 0), Math.round(Number(state.vy) || 0),
    Math.round((Number(state.angle) || 0) * 1000) / 1000);
  if (trail.length > MOTION_TRAIL_SAMPLES * 6) trail.splice(0, trail.length - MOTION_TRAIL_SAMPLES * 6);
}
const PLAYER_STATIC_REFRESH_TICKS = 10; // garde-fou de resynchronisation : 500 ms
const rooms = new Map(); // mapId(lower) -> Map(id -> { ws, state })
const mapFireworks = new Map();
let fireworkSequence = 0;

// Pose d'un feu demandée par l'API compte (/api/production action=firework),
// après vérification du stock. Position = position serveur du vaisseau.
setFireworkLauncher((userId, fireworkId) => {
  const type = FIREWORK_TYPES[fireworkId];
  if (!type) return { ok: false, error: "Feu d'artifice inconnu." };
  const pid = `u_${String(userId)}`;
  for (const [map, room] of rooms) {
    const entry = room.get(pid);
    if (!entry?.state) continue;
    const state = entry.state;
    if (state.instance === true) return { ok: false, error: "Impossible de poser un feu d'artifice ici." };
    if (!Number.isFinite(state.x) || !Number.isFinite(state.y)) return { ok: false, error: "Position du vaisseau inconnue." };
    const now = Date.now();
    if (!acBucket(state, "FireworkFx", now, 6, 2, 1)) return { ok: false, error: "Trop de feux d'artifice, patiente un instant." };
    if ((mapFireworks.get(map)?.size || 0) >= 64) return { ok: false, error: "Trop de feux d'artifice sur cette carte." };
    return {
      ok: true,
      fire: () => {
        const placedAt = Date.now();
        let fireworks = mapFireworks.get(map);
        if (!fireworks) mapFireworks.set(map, fireworks = new Map());
        const firework = {
          t: "firework", map: mapOfKey(map), firework: fireworkId,
          id: ++fireworkSequence, x: state.x, y: state.y, placedAt,
          endsAt: placedAt + FIREWORK_FUSE_MS + 1000 * type.frames / (type.fps * FIREWORK_EXPLOSION_SPEED),
        };
        fireworks.set(firework.id, firework);
        const liveRoom = rooms.get(map);
        if (liveRoom) broadcastRoom(liveRoom, JSON.stringify({ ...firework, ageMs: 0 }));
      },
    };
  }
  return { ok: false, error: "Vaisseau introuvable sur la carte." };
});

setInterval(() => {
  const now = Date.now();
  for (const [map, fireworks] of mapFireworks) {
    for (const [id, firework] of fireworks) {
      if (firework.endsAt <= now) fireworks.delete(id);
    }
    if (!fireworks.size) {
      mapFireworks.delete(map);
      continue;
    }
    const room = rooms.get(map);
    if (!room?.size) continue;
    for (const firework of fireworks.values()) {
      broadcastRoom(room, JSON.stringify({ ...firework, ageMs: now - firework.placedAt }));
    }
  }
}, 500).unref?.();

// ============================================================
// EMOTES / SPRAYS : gratuits et illimités, seule la recharge limite.
// Emote : diffusée une fois. Spray : posé à la position serveur, un seul
// par joueur, renvoyé aux joueurs qui arrivent sur la carte (âge compris).
// ============================================================
const mapSprays = new Map(); // room -> Map(pid -> spray)
const sprayMessage = (spray, now) => JSON.stringify({
  t: "spray", map: spray.map, spray: spray.spray, by: spray.by,
  x: spray.x, y: spray.y, ageMs: Math.max(0, now - spray.placedAt),
});
// Carte solo (instance) : personne d'autre à prévenir, le jeu affiche seul.
function useEmoteOrSpray(kind, typeId, { id, ws, state, room: key }) {
  const isSpray = kind === "spray";
  if (!(isSpray ? getSprayType(typeId) : getEmoteType(typeId))) return;
  if (state.dead === true || state.pvpDead === true) return;
  const now = Date.now();
  const field = isSpray ? "_sprayAt" : "_emoteAt";
  const cooldown = isSpray ? SPRAY_COOLDOWN_MS : EMOTE_COOLDOWN_MS;
  const left = Number(state[field] || 0) + cooldown - now;
  // 250 ms de marge : la recharge du jeu part à l'envoi, pas à la réception.
  if (left > 250) {
    try { ws.send(JSON.stringify({ t: "emoteCd", kind, leftMs: left })); } catch {}
    return;
  }
  state[field] = now;
  const solo = state.instance === true;
  const room = solo ? null : rooms.get(key);
  let payload;
  if (isSpray) {
    if (!Number.isFinite(state.x) || !Number.isFinite(state.y)) return;
    const spray = { map: mapOfKey(key), spray: typeId, by: id, x: Math.round(state.x), y: Math.round(state.y), placedAt: now };
    if (room) {
      let sprays = mapSprays.get(key);
      if (!sprays) mapSprays.set(key, sprays = new Map());
      sprays.set(id, spray);
    }
    payload = sprayMessage(spray, now);
  } else {
    payload = JSON.stringify({ t: "emote", map: mapOfKey(key), emote: typeId, by: id });
  }
  if (room) broadcastRoom(room, payload);
  else { try { if (ws.readyState === 1) ws.send(payload); } catch {} }
}

setInterval(() => {
  const now = Date.now();
  for (const [key, sprays] of mapSprays) {
    for (const [pid, spray] of sprays) if (now - spray.placedAt >= SPRAY_DURATION_MS) sprays.delete(pid);
    if (!sprays.size) mapSprays.delete(key);
  }
  for (const [key, room] of rooms) {
    const sprays = mapSprays.get(key);
    for (const { ws } of room.values()) {
      if (ws._sprayRoom === key || ws.readyState !== 1) continue;
      ws._sprayRoom = key;
      if (sprays) for (const spray of sprays.values()) { try { ws.send(sprayMessage(spray, now)); } catch {} }
    }
  }
}, 1000).unref?.();

// ============================================================
// MINES : 100 % serveur. Pose via /api/production action=mine (stock
// vérifié et décompté en base), position = position serveur du vaisseau.
// Le serveur détecte le passage d'un ennemi, applique les effets
// (MINE_EFFECTS) et diffuse l'explosion. Les jeux n'affichent que ça.
// ============================================================
const mapMines = new Map(); // map -> Map(id -> mine)
let mineSequence = 0;
const MINE_NO_PVP_MAPS = PVP_OFF_MAPS;
// Extras en jeu (IEM / ISH / SMB / CL04K-XL) : stock data.extras, 1 unité
// par utilisation acceptée. Camouflage CPU : l'activation payée reste
// acquise (rechargement de page, suspension en Galaxy Gate) jusqu'à une
// vraie sortie (désactivation, attaque, mine EMP, mort).
const cpuCloakPaid = new Set();
// Techs : 1 unité du stock (assemblage) par activation acceptée. Refus :
// skillDenied (le client annule son effet local) + stock exact.
// Stations de réparation des bases de firme (x-1 / x-8) : position et firme
// lues dans MAPS/<map>/SPAWNS.js (modules REPAIR_<FIRME>), une fois par carte.
const BASE_REPAIR_MAPS = new Set(["1-1", "1-8", "2-1", "2-8", "3-1", "3-8"]);
const baseRepairSpots = new Map(); // map -> Promise<{ x, y, faction } | null>
function baseRepairSpot(map) {
  const key = String(map || "").toLowerCase();
  if (!BASE_REPAIR_MAPS.has(key)) return Promise.resolve(null);
  if (!baseRepairSpots.has(key)) {
    baseRepairSpots.set(key, Promise.all([import(`../MAPS/${key}/WORLD.js`), import(`../MAPS/${key}/SPAWNS.js`)])
      .then(([{ WORLD }, spawns]) => {
        const module = (spawns.getZoneSafeModules?.(WORLD)?.modules || [])
          .find(m => /^REPAIR_(MMO|EIC|VRU)$/.test(String(m?.id || "")));
        return module ? { x: Number(module.x) || 0, y: Number(module.y) || 0, faction: String(module.id).slice(7).toLowerCase() } : null;
      })
      .catch(() => null));
  }
  return baseRepairSpots.get(key);
}

function payTechUse(ws, accountId, skill) {
  const key = techKeyForSkill(skill);
  if (!key) return true;
  const res = consumeTech(accountId, key);
  sendExtraStock(ws, `tech:${key}`, res);
  if (!res.ok) {
    try { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill, cooldown: 0 })); } catch {}
  }
  return res.ok;
}
// Diagnostic : une IEM / ISH / SMB ignorée sans être décomptée (le jeu
// applique quand même son effet local). Une ligne par joueur et par raison
// au plus toutes les 60 s, pour trouver pourquoi un stock ne descend pas.
const extraDropLogAt = new Map();
function noteExtraDrop(state, skill, reason) {
  try {
    const key = `${state?.id || "?"}|${reason}`;
    const now = Date.now();
    if (now - Number(extraDropLogAt.get(key) || 0) < 60_000) return;
    extraDropLogAt.set(key, now);
    if (extraDropLogAt.size > 2000) extraDropLogAt.clear();
    console.log(`[multi:extras] ${skill} ignorée sans décompte : ${state?.pseudo || "?"} (${reason}, map ${state?.serverMap || "?"})`);
  } catch {}
}
function sendExtraStock(ws, key, res) {
  try { if (ws?.readyState === 1) ws.send(JSON.stringify({ t: res.ok ? "extraStock" : "extraDenied", key, stock: Math.max(0, Number(res.stock) || 0) })); } catch {}
}
// Une mine posée ne dépend plus de son poseur (déconnexion, changement de
// carte) : elle reste 24 h, sauvegardée sur disque (survit au redémarrage).
const MINES_FILE = join(dataRoot, "mines.json");
function mineClampMult(v, max) { const n = Number(v); return Number.isFinite(n) ? Math.max(1, Math.min(max, n)) : 1; }
let minesDirty = false;
try {
  const saved = JSON.parse(readFileSync(MINES_FILE, "utf8") || "{}");
  const now = Date.now();
  for (const m of Array.isArray(saved?.mines) ? saved.mines : []) {
    if (!m || !MINE_TYPES[m.mine] || !(Number(m.endsAt) > now) || !Number.isFinite(m.x) || !Number.isFinite(m.y)) continue;
    const map = String(m.map || "").toLowerCase();
    if (!map) continue;
    let list = mapMines.get(map);
    if (!list) mapMines.set(map, list = new Map());
    const mine = { map, id: Math.floor(Number(m.id)) || 0, mine: m.mine, owner: String(m.owner || ""), firm: String(m.firm || ""),
      x: Number(m.x), y: Number(m.y), placedAt: Number(m.placedAt) || now, armAt: Number(m.armAt) || now, endsAt: Number(m.endsAt),
      dmgMult: mineClampMult(m.dmgMult, 2), radius: Math.max(MINE_BLAST_RADIUS, Math.min(MINE_BLAST_RADIUS * 1.5, Number(m.radius) || MINE_BLAST_RADIUS)) };
    list.set(mine.id, mine);
    mineSequence = Math.max(mineSequence, mine.id);
  }
  mineSequence = Math.max(mineSequence, Math.floor(Number(saved?.seq) || 0));
} catch {}
function saveMines() {
  if (!minesDirty) return;
  minesDirty = false;
  try {
    const mines = [];
    for (const list of mapMines.values()) for (const m of list.values()) mines.push(m);
    mkdirSync(dirname(MINES_FILE), { recursive: true });
    const temporary = `${MINES_FILE}.tmp`;
    writeFileSync(temporary, JSON.stringify({ v: 1, savedAt: Date.now(), seq: mineSequence, mines }));
    renameSync(temporary, MINES_FILE);
  } catch { minesDirty = true; }
}
setInterval(saveMines, 5000).unref?.();

function minePublic(mine, now) {
  return { t: "mine", map: mapOfKey(mine.map), id: mine.id, mine: mine.mine, x: mine.x, y: mine.y,
    owner: mine.owner, ageMs: now - mine.placedAt, armMs: MINE_ARM_MS,
    lifeMs: Math.max(0, mine.endsAt - now) };
}

// Une mine posée n'appartient plus à personne : elle explose sur TOUT
// joueur qui passe dessus (poseur, groupe et firme compris). La seconde
// d'armement laisse au poseur le temps de s'éloigner.
function mineSpares() {
  return false;
}

function mineVictimOk(victim, now) {
  return victim && victim.instance !== true && victim.safe !== true && victim.dead !== true
    && victim.pvpDead !== true && Number(victim.hp) > 0
    && Number.isFinite(victim.x) && Number.isFinite(victim.y);
}

// green : chiffres verts chez les joueurs (mine d'infection), clé à part
// pour ne pas se fondre avec les dégâts normaux du même attaquant.
function mineFeed(map, victim, by, amount, green = false) {
  if (!(amount > 0)) return;
  let feed = pvpFeeds.get(map);
  if (!feed) { feed = new Map(); pvpFeeds.set(map, feed); }
  const key = `${victim.id}|${by}${green ? "|green" : ""}`, prior = feed.get(key);
  feed.set(key, { uid: String(victim.id), by: String(by), total: Math.round((prior?.total || 0) + amount), ...(green ? { green: true } : null) });
}

function mineKillCheck(room, victim, by, now) {
  if (Number(victim.hp) > 0 || victim.pvpDead === true) return;
  // Écran de mort : le poseur de la mine est le tueur.
  victim._deathBy = String(by);
  if (triggerTempestBackup(victim, room, now)) return;
  victim.dead = true;
  victim.pvpDead = true;
  clearAbilityFxOnDeath(victim);
  if (room.has(String(by))) awardPlayerKill(room, String(by), victim, now);
}

// Dégâts de mine : passent par le même pipeline que les aptitudes
// (ISH/IEM, réductions, lien P.E.T), en coup secondaire (pas de reflet).
function mineDamage(room, map, victim, amount, pen, by, now, green = false) {
  if (!(amount > 0)) return 0;
  const result = applyServerAbilityDamage(room, npcSims.get(map), victim, amount, pen, now, by, null, 0, true, false);
  const applied = Number(result?.total) || 0;
  victim.hp = Math.max(0, Number(victim.hp) || 0);
  victim.sh = Math.max(0, Number(victim.sh) || 0);
  victim.pvpAt = now;
  victim.pvpFrom = String(by);
  victim.dmgBlockUntil = now + 500;
  mineFeed(map, victim, by, applied, green);
  mineKillCheck(room, victim, by, now);
  return applied;
}

function mineApplyEffect(room, map, mine, victim, now) {
  const fx = MINE_EFFECTS[mine.mine] || {};
  // Détonation I/II du poseur (figé à la pose).
  const mult = mineClampMult(mine.dmgMult, 2);
  const hpMax = Math.max(0, Number(victim.hpMax) || 0);
  const shMax = Math.max(0, Number(victim.shMax) || 0);
  // ISH / IEM / Tempête : immunisé comme contre toute attaque.
  if (now < Number(victim.ishUntil || 0) || now < Number(victim.iemUntil || 0) || tempestBackupActive(victim, now)) return;
  if (fx.damagePct > 0) mineDamage(room, map, victim, hpMax * fx.damagePct * mult, 0, mine.owner, now);
  if (fx.hullPct > 0) mineDamage(room, map, victim, hpMax * fx.hullPct * mult, 1, mine.owner, now, fx.green === true);
  if (fx.hullFlat > 0) mineDamage(room, map, victim, fx.hullFlat * mult, 1, mine.owner, now, fx.green === true);
  if (fx.shieldPct > 0) {
    const drained = Math.min(Math.max(0, Number(victim.sh) || 0), shMax * Math.min(1, fx.shieldPct * mult));
    if (drained > 0) {
      victim.sh = Math.max(0, Number(victim.sh) - drained);
      victim.pvpAt = now;
      victim.pvpFrom = mine.owner;
      victim.dmgBlockUntil = now + 500;
      mineFeed(map, victim, mine.owner, drained);
    }
  }
  if (fx.slowPct > 0 && fx.slowSec > 0) {
    takeMovement(victim, victim._combat, victim.x, victim.y, now);
    victim.slowPct = Math.max(now < Number(victim.slowUntil || 0) ? Number(victim.slowPct) || 0 : 0, fx.slowPct);
    victim.slowUntil = Math.max(Number(victim.slowUntil) || 0, now + fx.slowSec * 1000);
  }
  if (fx.decloak && (victim.cloaked === true || victim.cloakCpu === true)) {
    if (victim.cloaked && victim._combat?.cloakSkill) {
      victim._cloakCdUntil = now + profileAbilityCooldown(Number(victim._combat.cloakSkill.cooldownSec || 240), victim._combat) * 1000;
    }
    victim.cloaked = false;
    victim._cloakUntil = 0;
    victim.cloakCpu = false;
    cpuCloakPaid.delete(String(victim.id).replace(/^u_/, ""));
    sendToPeer(String(victim.id), { t: "mineDecloak", mine: mine.mine });
  }
  if (fx.infectSec > 0 && Number(victim.hp) > 0) {
    // 1 tic par seconde, infectSec tics (le dernier pile à la fin).
    victim._mineInfect = { by: mine.owner, until: now + fx.infectSec * 1000 + 50, next: now + 1000,
      amount: (Number(fx.infectPerSec) || 0) * mult, green: fx.green === true };
  }
}

function detonateMine(room, map, mine, now) {
  const hits = [];
  const blast = Number(mine.radius) || MINE_BLAST_RADIUS;
  const r2 = blast * blast;
  for (const [, entry] of room) {
    const victim = entry?.state;
    if (!mineVictimOk(victim, now) || mineSpares(mine, victim)) continue;
    const dx = victim.x - mine.x, dy = victim.y - mine.y;
    if (dx * dx + dy * dy > r2) continue;
    mineApplyEffect(room, map, mine, victim, now);
    hits.push(String(victim.id));
  }
  broadcastRoom(room, JSON.stringify({ t: "mineBoom", map: mapOfKey(map), id: mine.id, mine: mine.mine,
    x: mine.x, y: mine.y, owner: mine.owner, hits,
    infectMs: (MINE_EFFECTS[mine.mine]?.infectSec || 0) * 1000 }));
}

setMineLayer((userId, mineId) => {
  if (!MINE_TYPES[mineId]) return { ok: false, error: "Mine inconnue." };
  const pid = `u_${String(userId)}`;
  for (const [map, room] of rooms) {
    const entry = room.get(pid);
    if (!entry?.state) continue;
    const state = entry.state;
    if (state.instance === true || MINE_NO_PVP_MAPS.has(mapOfKey(map))) return { ok: false, error: "Impossible de poser une mine ici." };
    if (state.safe === true) return { ok: false, error: "Pas de mine en zone de non-agression." };
    if (state.dead === true || state.pvpDead === true || !(Number(state.hp) > 0)) return { ok: false, error: "Vaisseau détruit." };
    if (!Number.isFinite(state.x) || !Number.isFinite(state.y)) return { ok: false, error: "Position du vaisseau inconnue." };
    const now = Date.now();
    if (now < Number(state._mineCdUntil || 0)) return { ok: false, error: `Mines en recharge (${Math.ceil((Number(state._mineCdUntil) - now) / 1000)}s)` };
    const mines = mapMines.get(map);
    let mine_count = 0;
    for (const m of mines?.values() || []) if (m.owner === pid) mine_count++;
    if (mine_count >= MINE_MAX_PER_PLAYER) return { ok: false, error: `Maximum ${MINE_MAX_PER_PLAYER} mines posées sur la carte.` };
    if ((mines?.size || 0) >= 500) return { ok: false, error: "Trop de mines sur cette carte." };
    state._mineCdUntil = now + MINE_PLACE_COOLDOWN_MS;
    // Arbre de compétences du poseur : Détonation I/II (dégâts) et
    // Explosifs (rayon), figés sur la mine (valent même s'il se déconnecte).
    const pilot = pilotSkillMults(state._account?.pilotSkills);
    const dmgMult = mineClampMult(1 + (Number(pilot.mineDmgPct) || 0) / 100, 2);
    const radius = MINE_BLAST_RADIUS * mineClampMult(1 + (Number(pilot.mineRadiusPct) || 0) / 100, 1.5);
    return {
      ok: true,
      fire: () => {
        const placedAt = Date.now();
        let list = mapMines.get(map);
        if (!list) mapMines.set(map, list = new Map());
        const mine = { map, id: ++mineSequence, mine: mineId, owner: pid, firm: String(state.firm || ""),
          x: state.x, y: state.y, placedAt, armAt: placedAt + MINE_ARM_MS, endsAt: placedAt + MINE_LIFETIME_MS, dmgMult, radius };
        list.set(mine.id, mine);
        minesDirty = true;
        const liveRoom = rooms.get(map);
        if (liveRoom) broadcastRoom(liveRoom, JSON.stringify(minePublic(mine, placedAt)));
      },
    };
  }
  return { ok: false, error: "Vaisseau introuvable sur la carte." };
});

// Passage sur la mine : distance entre la mine et le trajet du vaisseau
// depuis le contrôle précédent (un vaisseau rapide ne la traverse pas sans
// la déclencher). Saut / portail / téléport (> 600 en 100 ms) : seule la
// position actuelle compte, jamais une mine à l'autre bout de la carte.
const MINE_SWEEP_MAX = 600;
function minePassedOver(victim, mine, r2) {
  const cx = victim.x, cy = victim.y;
  let px = Number(victim._minePrevX), py = Number(victim._minePrevY);
  if (!Number.isFinite(px) || !Number.isFinite(py) || victim._minePrevMap !== mine.map
    || Math.hypot(cx - px, cy - py) > MINE_SWEEP_MAX) { px = cx; py = cy; }
  const sx = cx - px, sy = cy - py;
  const len2 = sx * sx + sy * sy;
  let t = len2 > 0 ? ((mine.x - px) * sx + (mine.y - py) * sy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = px + sx * t - mine.x, dy = py + sy * t - mine.y;
  return dx * dx + dy * dy <= r2;
}

// Déclenchement (100 ms) + infections en cours.
setInterval(() => {
  const now = Date.now();
  for (const [map, mines] of mapMines) {
    const room = rooms.get(map);
    for (const [id, mine] of mines) {
      if (mine.endsAt <= now) {
        mines.delete(id);
        minesDirty = true;
        if (room?.size) broadcastRoom(room, JSON.stringify({ t: "mineGone", map: mapOfKey(map), id }));
        continue;
      }
      if (!room?.size || now < mine.armAt) continue;
      const t2 = MINE_TRIGGER_RADIUS * MINE_TRIGGER_RADIUS;
      let triggered = false;
      for (const [, entry] of room) {
        const victim = entry?.state;
        if (!mineVictimOk(victim, now) || mineSpares(mine, victim)) continue;
        if (minePassedOver(victim, mine, t2)) { triggered = true; break; }
      }
      if (!triggered) continue;
      mines.delete(id);
      minesDirty = true;
      try { detonateMine(room, map, mine, now); } catch {}
    }
    if (!mines.size) mapMines.delete(map);
  }
  for (const [map, room] of rooms) {
    for (const [, entry] of room) {
      const victim = entry?.state;
      // Position mémorisée pour le trajet du prochain contrôle.
      if (victim && Number.isFinite(victim.x) && Number.isFinite(victim.y)) {
        victim._minePrevX = victim.x; victim._minePrevY = victim.y; victim._minePrevMap = map;
      }
      const inf = victim?._mineInfect;
      if (!inf) continue;
      if (now >= inf.until || !mineVictimOk(victim, now)) { victim._mineInfect = null; continue; }
      if (now < inf.next) continue;
      inf.next += 1000;
      mineDamage(room, map, victim, inf.amount, 1, inf.by, now, inf.green);
    }
  }
}, 100).unref?.();

// Rattrapage (joueur qui arrive, rechargement, message perdu) : liste
// complète des mines de la carte en un seul message, toutes les 2 s.
setInterval(() => {
  const now = Date.now();
  for (const [map, room] of rooms) {
    if (!room?.size) continue;
    const mines = mapMines.get(map);
    const list = [];
    for (const mine of mines?.values() || []) {
      const { t, map: _m, ...pub } = minePublic(mine, now);
      list.push(pub);
    }
    broadcastRoom(room, JSON.stringify({ t: "mines", map: mapOfKey(map), list }));
  }
}, 2000).unref?.();

const npcSims = new Map(); // mapId(lower) -> ZoneNpcSim | null | Promise
const NPC_RESPAWNS_FILE = join(dataRoot, "npc_respawns.json");
let savedNpcRespawns = {};
try {
  const parsed = JSON.parse(readFileSync(NPC_RESPAWNS_FILE, "utf8") || "{}");
  if (parsed && typeof parsed === "object" && parsed.maps && typeof parsed.maps === "object") {
    savedNpcRespawns = parsed.maps;
  }
} catch {}

let npcRespawnSavePending = null;
function saveNpcRespawns() {
  // Un seul fichier temporaire : aucune ecriture concurrente, y compris
  // lorsque l'arret arrive pendant la sauvegarde periodique.
  if (npcRespawnSavePending) return npcRespawnSavePending;
  npcRespawnSavePending = persistNpcRespawns().finally(() => { npcRespawnSavePending = null; });
  return npcRespawnSavePending;
}
async function persistNpcRespawns() {
  const maps = {};
  for (const [mapId, sim] of npcSims) {
    if (!sim || typeof sim.then === "function" || typeof sim.serializeRespawns !== "function") continue;
    if (String(mapId).includes("#")) continue; // instances (Low) : éphémères
    try { maps[mapId] = JSON.parse(sim.serializeRespawns()); } catch {}
  }
  // Conserve également les cartes pas encore chargées pendant cette session.
  for (const [mapId, state] of Object.entries(savedNpcRespawns)) {
    if (!(mapId in maps)) maps[mapId] = state;
  }
  try {
    await mkdir(dirname(NPC_RESPAWNS_FILE), { recursive: true });
    const temporary = `${NPC_RESPAWNS_FILE}.tmp`;
    await writeFile(temporary, JSON.stringify({ v: 1, savedAt: Date.now(), maps }));
    await rename(temporary, NPC_RESPAWNS_FILE);
    savedNpcRespawns = maps;
  } catch {}
}

setInterval(saveNpcRespawns, 5000).unref?.();
// Refresh (F5) : le socket se ferme mais le joueur revient aussitôt.
// Grâce de 12 s (même durée que le groupe) : room, amis et groupe le
// gardent ; s'il revient (pid stable u_<id>), rattachement silencieux
// sans leave/join. Seul un vrai départ purge (leave + hors ligne).
const PEER_GRACE_MS = 12_000;
// Juste après un redémarrage (mise à jour), le refresh automatique recharge
// tout le jeu (cache vidé) : bien plus de 12 s. Grâce longue pendant ce
// temps, sinon le joueur quittait son groupe et sa Low / QZ reprise
// (instance vidée puis supprimée) avant même d'avoir fini de charger.
const SERVER_STARTED_AT = Date.now();
const RESTART_WINDOW_MS = 5 * 60_000;
// Bouclier de redémarrage : le jeu signale (hello / pos « rsh ») qu'il
// revient d'une mise à jour ou d'un redémarrage. Tant qu'il le signale, et
// seulement dans les 5 min qui suivent le démarrage du serveur, le joueur
// est sous ISH (aucun dégât, bulle visible par tous). Il tombe au premier
// tir du joueur ou dès que le jeu cesse de le demander (fin du refresh).
const RESTART_SHIELD_HOLD_MS = 4000;
function grantRestartShield(state, now, holdMs = RESTART_SHIELD_HOLD_MS) {
  if (!state || state._rshDone === true) return;
  if (now - SERVER_STARTED_AT >= RESTART_WINDOW_MS) return;
  state._rshOn = true;
  state.ishUntil = Math.max(Number(state.ishUntil) || 0, now + holdMs);
}
function endRestartShield(state, now) {
  if (!state || state._rshOn !== true) return;
  state._rshOn = false;
  state._rshDone = true;
  state.ishUntil = Math.min(Number(state.ishUntil) || 0, now);
}
const RESTART_PEER_GRACE_MS = 120_000;
function peerGraceMs(now = Date.now()) {
  return now - SERVER_STARTED_AT < RESTART_WINDOW_MS ? RESTART_PEER_GRACE_MS : PEER_GRACE_MS;
}
const peerGrace = new Map(); // pid -> timeout
const peerNoGrace = new Map(); // pid -> at (kick/ban/suppression : purge immédiate, flag expiré à 60 s)

function cancelPeerGrace(pid) {
  const t = peerGrace.get(String(pid));
  if (!t) return false;
  clearTimeout(t);
  peerGrace.delete(String(pid));
  return true;
}

// Retire l'entrée fantôme SANS broadcast (rattachement en cours).
function dropStaleEntry(pid) {
  const key = String(pid);
  for (const [, room] of rooms) room.delete(key);
  instancePeers.delete(key);
}

// Groupe : après la grâce de présence (12 s, le vaisseau disparaît de la
// map), la place dans le groupe est encore gardée 3 min (affiché hors
// ligne). Un refresh complet (rechargement des images, connexion lente)
// dépasse souvent 12 s et faisait sortir du groupe. Retour = rattachement
// (socialPeerChanged à la reprise de map annule le départ).
const GROUP_OFFLINE_GRACE_MS = 3 * 60_000;
function finalizePeerGone(pid, snap, { noGrace = false } = {}) {
  const key = String(pid);
  try { if (socialGroupOf(key)) console.log(`[multi:social] ${key} hors ligne (fin de grâce) : ${noGrace ? "quitte son groupe" : "place gardée 3 min dans son groupe"}`); } catch {}
  const ctx = {
    id: key, state: snap?.state, authed: !!snap?.authed,
    send: () => {},
    sendTo: (to, obj) => sendToPeer(to, obj),
    findByPseudo: (pseudo) => findPeerByPseudo(pseudo),
    describe: (p) => describePeer(p),
  };
  try { socialPeerGone(key, ctx, { graceMs: noGrace ? 0 : GROUP_OFFLINE_GRACE_MS }); } catch {}
  try { if (snap?.authed && snap?.accountId) notifyFriendPresence(snap.accountId, false); } catch {}
  try { removeFromAllRooms(key); } catch {}
}

function schedulePeerGrace(pid, snap) {
  const key = String(pid);
  const ng = peerNoGrace.get(key);
  if (ng != null) {
    peerNoGrace.delete(key);
    if (Date.now() - Number(ng) < 60_000) {
      finalizePeerGone(key, snap, { noGrace: true });
      return;
    }
  }
  if (peerGrace.has(key)) return;
  const graceMs = peerGraceMs();
  // Tag : la boucle 10 s et la simu NPC ignorent le fantôme.
  try {
    for (const [, room] of rooms) {
      const e = room.get(key);
      if (e?.state) { e.state._graceUntil = Date.now() + graceMs; break; }
    }
    const ie = instancePeers.get(key);
    if (ie?.state) ie.state._graceUntil = Date.now() + graceMs;
  } catch {}
  peerGrace.set(key, setTimeout(() => {
    peerGrace.delete(key);
    finalizePeerGone(key, snap);
  }, graceMs));
}const boxRooms = new Map(); // mapId(lower) -> Map(uid -> { type, x, y })
const boxRoomLoads = new Map(); // mapId -> Promise<Map>
const boxRespawns = new Map(); // mapId -> [{ uid, type, at }]
const pvpFeeds = new Map(); // mapId(lower) -> Map("victime|attaquant" -> { uid, by, total })
const pvpFarm = new Map(); // anti-farm : "tueur|victime" -> { n, t0 } (rendement decroissant 60 min)
// Chat global : [{ from, text, at, by }] (CHAT_HISTORY_MAX derniers),
// persisté sur disque (survit au redémarrage serveur) et envoyé en entier
// à chaque connexion.
const CHAT_HISTORY_MAX = 50;
const CHAT_HISTORY_FILE = join(dataRoot, "chat_history.json");
const chatHistory = [];
try {
  const saved = JSON.parse(readFileSync(CHAT_HISTORY_FILE, "utf8"));
  if (Array.isArray(saved)) {
    for (const m of saved.slice(-CHAT_HISTORY_MAX)) {
      if (m && typeof m === "object" && typeof m.text === "string") chatHistory.push(m);
    }
  }
} catch {}
// Rattrapage unique des anciens messages (d'avant tag/firme dans le tchat) :
// compte retrouvé par pseudo -> tag de clan + firme actuels. Pseudo changé
// depuis : introuvable, le message reste sans tag (bleu côté client).
let chatHistoryEnriched = false;
function enrichChatHistory() {
  if (chatHistoryEnriched) return;
  chatHistoryEnriched = true;
  let changed = false;
  const cache = new Map();
  for (const m of chatHistory) {
    if (!m || typeof m !== "object" || m.firm !== undefined) continue;
    const from = String(m.from || "");
    if (!from || from.startsWith("[")) continue;
    if (!cache.has(from)) {
      let info = null;
      try {
        const u = findUserByPseudo(from);
        if (u) {
          let clan = "";
          try { clan = String(clanTagOfUser(u.id) || ""); } catch {}
          info = { clan: clan.slice(0, 32), firm: String(u.faction || "").slice(0, 16) };
        }
      } catch {}
      cache.set(from, info);
    }
    const info = cache.get(from);
    m.clan = info ? info.clan : "";
    m.firm = info ? info.firm : "";
    changed = true;
  }
  if (changed) saveChatHistory();
}
let chatSaveTimer = null;
function saveChatHistory() {
  if (chatSaveTimer) return;
  chatSaveTimer = setTimeout(() => {
    chatSaveTimer = null;
    try {
      mkdirSync(dataRoot, { recursive: true });
      const tmp = `${CHAT_HISTORY_FILE}.tmp`;
      writeFileSync(tmp, JSON.stringify(chatHistory));
      renameSync(tmp, CHAT_HISTORY_FILE);
    } catch {}
  }, 1000);
}
function pushChatHistory(entry) {
  chatHistory.push(entry);
  if (chatHistory.length > CHAT_HISTORY_MAX) chatHistory.splice(0, chatHistory.length - CHAT_HISTORY_MAX);
  saveChatHistory();
}
const chatLastById = new Map(); // anti-spam : id -> timestamp dernier message
const clanChatLast = new Map(); // anti-spam tchat de clan : id -> timestamp
const cleanClanTag = (tag) => String(tag || "").normalize("NFKC").slice(0, 32);
const clanTagKey = (tag) => cleanClanTag(tag).toLocaleLowerCase("fr");

// Tchat de clan : diffusé aux membres connectés (rooms + instances).
// Comparaison sur le tag en mémoire (rafraîchi au hello + ping 15 s).
function broadcastToClan(tag, obj, excludeId = null) {
  const clean = clanTagKey(tag);
  if (!clean) return 0;
  let payload = null;
  try { payload = JSON.stringify(obj); } catch { return 0; }
  let n = 0;
  const matches = (s) => clanTagKey(s?.clanTag) === clean;
  for (const [, room] of rooms) {
    for (const [pid, entry] of room) {
      if (excludeId != null && String(pid) === String(excludeId)) continue;
      if (!matches(entry?.state)) continue;
      try { if (entry.ws.readyState === 1) { entry.ws.send(payload); n++; } } catch {}
    }
  }
  for (const [pid, entry] of instancePeers) {
    if (excludeId != null && String(pid) === String(excludeId)) continue;
    if (!matches(entry?.state)) continue;
    try { if (entry.ws.readyState === 1) { entry.ws.send(payload); n++; } } catch {}
  }
  return n;
}

// Rafraîchit le tag de clan en mémoire depuis la base (mutations HTTP).
function refreshClanTag(state, accountId) {
  try {
    if (!accountId) { state.clanTag = ""; return ""; }
    const tag = clanTagOfUser(accountId) || "";
    state.clanTag = cleanClanTag(tag);
    return state.clanTag;
  } catch { return String(state?.clanTag || ""); }
}
const friendPingLast = new Map(); // anti-spam demandes d'ami : id -> timestamp
const hitStats = { count: 0, byMap: new Map() }; // diagnostic multi
const rewardedNpcDeaths = new Map(); // map:uid:seq -> timestamp (anti-double diffusion)
const serverRunId = randomBytes(8).toString("hex");
setInterval(() => {
  if (hitStats.count > 0) {
    const detail = [...hitStats.byMap.entries()].map(([m, n]) => `${m}:${n}`).join(" ");
    console.log(`[multi:npc] hits recus: ${hitStats.count} (${detail})`);
  }
  hitStats.count = 0;
  hitStats.byMap.clear();
}, 30000);
let nextId = 1;

// Box d'event : actives seulement pendant leur event (Halloween / hiver).
function collectableEventOn(cfg) {
  if (cfg?.event === "halloween") return isHalloweenSeasonActive();
  if (cfg?.event === "winter") return isWinterEventActive();
  if (cfg?.event === "thanksgiving") return isThanksgivingActive();
  // Booty box : une couleur par jour (heure de Paris), toute l'année.
  if (cfg?.event === "booty") return bootyBoxActiveToday(cfg.boxType);
  return true;
}

function collectableAllowedOnMap(cfg, mapId) {
  if (!cfg) return false;
  // Event (ex : Pumpkin Box hors Halloween, Gift Box hors hiver) : jamais,
  // même si maps/deny OK.
  if (!collectableEventOn(cfg)) return false;
  // Clé d'instance (« qz#3 », « low#1 ») ramenée au nom de la map.
  const id = String(mapId || "").toLowerCase().split("#")[0];
  // GG d'hiver : aucune box ni ressource à ramasser.
  if (id === "winter") return false;
  // Low / QZ : uniquement les Cargo Box des NPC (ni bonus, ni booty, ni
  // box d'event, ni ressources).
  if ((id === "low" || id === "qz" || id === "hades") && cfg !== COLLECTABLE_TYPES.Cargo_Box) return false;
  const deny = cfg?.denyMaps ?? cfg?.blockedMaps ?? cfg?.disabledMaps ?? cfg?.excludeMaps;
  for (const value of (Array.isArray(deny) ? deny : deny != null ? [deny] : [])) {
    const denied = String(value || "").toLowerCase();
    if (denied === "*" || denied === "all" || denied === id) return false;
  }
  const maps = cfg?.maps ?? cfg?.map ?? cfg?.onlyMaps ?? cfg?.allowedMaps;
  if (maps == null || maps === "*" || maps === "all") return true;
  return (Array.isArray(maps) ? maps : [maps]).some((value) => String(value || "").toLowerCase() === id);
}

// Marge anti-murs des box : le client récolte au point (x, y-70) avec un
// vaisseau de rayon ~14 + tolérance 18. Une box à 40px du mur laissait son
// point de collecte dans le mur => non récoltable (cargo / palladium...).
// 140px garantit box + point de collecte atteignables.
const BOX_WALL_CLEAR = 140;
const BOX_COLLECT_DY = -70;
const BOX_COLLECT_CLEAR = 52;

function boxPosInWall(x, y, walls, clear = BOX_WALL_CLEAR) {
  if (!Array.isArray(walls) || !walls.length) return false;
  const m = Math.max(0, Number(clear) || 0);
  for (const w of walls) {
    const hw = Number(w?.w || 0) / 2 + m, hh = Number(w?.h || 0) / 2 + m;
    if (Math.abs(Number(x) - Number(w?.x || 0)) <= hw && Math.abs(Number(y) - Number(w?.y || 0)) <= hh) return true;
  }
  return false;
}

function boxCollectPointInWall(x, y, walls) {
  return boxPosInWall(Number(x) || 0, (Number(y) || 0) + BOX_COLLECT_DY, walls, BOX_COLLECT_CLEAR);
}

function randomBoxPosition(sim) {
  const world = sim?.world || { w: 11000, h: 7000 };
  // La sim NPC charge déjà les murs de la map (sim.walls) : jamais de box
  // bonus / palladium / cargo dedans ni trop près, sinon le point de
  // collecte (70px au-dessus) est dans le mur et la box non récoltable.
  const walls = sim?.walls || [];
  for (let t = 0; t < 24; t++) {
    const pos = { x: Math.round(80 + Math.random() * Math.max(1, world.w - 160)), y: Math.round(80 + Math.random() * Math.max(1, world.h - 160)) };
    if (boxPosInWall(pos.x, pos.y, walls)) continue;
    if (boxCollectPointInWall(pos.x, pos.y, walls)) continue;
    return pos;
  }
  return { x: Math.round(80 + Math.random() * Math.max(1, world.w - 160)), y: Math.round(80 + Math.random() * Math.max(1, world.h - 160)) };
}

function ensureBoxRoom(mapId) {
  const key = String(mapId || "1-1").toLowerCase();
  if (boxRooms.has(key)) return Promise.resolve(boxRooms.get(key));
  if (boxRoomLoads.has(key)) return boxRoomLoads.get(key);
  const pending = Promise.resolve(ensureNpcSim(key)).then((sim) => {
    const boxes = new Map();
    for (const [type, cfg] of Object.entries(COLLECTABLE_TYPES)) {
      if (!cfg || cfg.enabled === false || !collectableAllowedOnMap(cfg, mapOfKey(key))) continue;
      const qty = Math.max(0, Math.floor(Number(cfg.qty ?? cfg.count ?? cfg.amount ?? cfg.maxAlive) || 0));
      for (let index = 0; index < qty; index++) {
        const pos = randomBoxPosition(sim);
        boxes.set(`${type}#${index}`, { type, ...pos });
      }
    }
    boxRooms.set(key, boxes);
    boxRoomLoads.delete(key);
    const room = rooms.get(key);
    if (room?.size) broadcastRoom(room, JSON.stringify({ t: "box", op: "list", boxes: [...boxes].map(([uid, b]) => ({ uid, ...b })) }));
    return boxes;
  }).catch(() => {
    boxRoomLoads.delete(key);
    const boxes = new Map();
    // La simulation NPC ne doit jamais conditionner l'existence des box.
    // En cas d'echec de chargement, generation native immediate avec les
    // dimensions de secours ; une room vide ne reste plus mise en cache.
    for (const [type, cfg] of Object.entries(COLLECTABLE_TYPES)) {
      if (!cfg || cfg.enabled === false || !collectableAllowedOnMap(cfg, mapOfKey(key))) continue;
      const qty = Math.max(0, Math.floor(Number(cfg.qty ?? cfg.count ?? cfg.amount ?? cfg.maxAlive) || 0));
      for (let index = 0; index < qty; index++) {
        boxes.set(`${type}#${index}`, { type, ...randomBoxPosition(null) });
      }
    }
    boxRooms.set(key, boxes);
    const room = rooms.get(key);
    if (room?.size) broadcastRoom(room, JSON.stringify({ t: "box", op: "list", boxes: [...boxes].map(([uid, b]) => ({ uid, ...b })) }));
    return boxes;
  });
  boxRoomLoads.set(key, pending);
  return pending;
}

function sendBoxSync(ws, mapId) {
  const key = String(mapId || "1-1").toLowerCase();
  ensureBoxRoom(key).then((set) => {
    try {
      if (ws.readyState === 1) ws.send(JSON.stringify({ t: "boxesSync", map: mapOfKey(key), boxes: [...set].map(([uid, b]) => ({ uid, ...b })) }));
      // Box Strike personnelles encore valides sur cette map.
      try {
        let pid = "";
        for (const [epid, e] of rooms.get(key) || []) { if (e?.ws === ws) { pid = String(epid); break; } }
        sendStrikeSync(ws, pid, mapOfKey(key));
      } catch {}
    } catch {}
  });
}

// Star jump (Carte Stellaire) : aller validé sans portail. Le client attend
// {t:"starJump"} avec les coordonnées AVANT de changer de map ; son {t:"map"}
// suivant est alors un no-op (déjà sur place côté serveur).
// Refusé : instances, gates, raid Low, même map, cooldowns.
// Refusé : instances, gates, raid Low, Maudite, 5-2, Blacklight, même map, cooldowns.
const STAR_JUMP_BLOCKED_MAPS = new Set(["alpha", "beta", "gamma", "eternal", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "qz", "low", "hades", "maudite", "winter", "fireworks", "5-2", "1-bl", "2-bl", "3-bl", "x-bl"]);
const STAR_JUMP_REUSE_MS = STARMAP_JUMP_REUSE_SEC * 1000;
const STAR_JUMP_MAP_ALIASES = { low: "LOW_MAP", maudite: "MAUDITE", "1-bl": "1-BL", "2-bl": "2-BL", "3-bl": "3-BL", "x-bl": "X-BL" };

async function handleStarJumpRequest(ws, peer, fromMap, target, setMapId) {
  const now = Date.now();
  const deny = (reason) => {
    try { if (ws.readyState === 1) ws.send(JSON.stringify({ t: "starJump", ok: false, map: target, reason })); } catch {}
  };
  try {
    const { id, state } = peer;
    if (!target || !serverMaps.has(target) || STAR_JUMP_BLOCKED_MAPS.has(target)) return deny("unreachable");
    // GG d'hiver : on n'en sort que par la fin de session (pas de saut).
    if (String(fromMap || "").toLowerCase() === "winter") return deny("unreachable");
    if (target === String(fromMap || "").toLowerCase()) return deny("same-map");
    if (now < Number(state.starJumpCdUntil || 0) || now < Number(state.portalCdUntil || 0)) return deny("cooldown");
    const world = serverMaps.get(target)?.world || { w: 11000, h: 7000 };
    // Murs de la map d'arrivée (jamais dedans) : sim NPC si dispo, sinon import direct.
    let walls = [];
    try {
      const sim = await Promise.resolve(ensureNpcSim(target)).catch(() => null);
      if (sim && typeof sim.then !== "function" && Array.isArray(sim.walls)) walls = sim.walls;
    } catch {}
    if (!walls.length) {
      try {
        const dir = STAR_JUMP_MAP_ALIASES[target] || target;
        const spawns = await import(`../MAPS/${dir}/SPAWNS.js`);
        if (typeof spawns?.getZoneWalls === "function") walls = spawns.getZoneWalls(world) || [];
      } catch {}
    }
    let ax = Math.round(world.w / 2), ay = Math.round(world.h / 2);
    for (let t = 0; t < 12; t++) {
      const cx = Math.round(300 + Math.random() * Math.max(1, world.w - 600));
      const cy = Math.round(300 + Math.random() * Math.max(1, world.h - 600));
      let blocked = false;
      for (const wl of walls) {
        const hw = Number(wl?.w || 0) / 2 + 60, hh = Number(wl?.h || 0) / 2 + 60;
        if (Math.abs(cx - Number(wl?.x || 0)) <= hw && Math.abs(cy - Number(wl?.y || 0)) <= hh) { blocked = true; break; }
      }
      if (!blocked) { ax = cx; ay = cy; break; }
    }
    state._arrival = { x: ax, y: ay, until: now + 15000 };
    state.x = ax;
    state.y = ay;
    state.vx = 0; state.vy = 0; state.moving = false;
    state.teleportSeq = (Number(state.teleportSeq) || 0) + 1;
    state.starJumpCdUntil = now + STAR_JUMP_REUSE_MS;
    state.portalCdUntil = now + 1000;
    state.serverMap = target;
    try {
      removeFromAllRooms(id);
      setMapId({ mapId: target });
      roomFor(target).set(id, { ws, state });
      ensureNpcSim(target);
      sendBoxSync(ws, target);
    } catch {}
    if (ws.readyState === 1) ws.send(JSON.stringify({ t: "starJump", ok: true, map: target, x: ax, y: ay }));
  } catch {
    deny("error");
  }
}

const HANGAR_SESSION_MAPS = new Set(["winter", "low", "qz", "hades"]);
function handleHangarArrivalRequest(ws, peer, accountId, fromMap, hangarId, setMapId) {
  const { id, state } = peer, now = Date.now();
  const reply = body => { if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'hangarArrival', hangarId, ...body })); };
  const deny = reason => reply({ ok: false, reason });
  if (!accountId || state.instance || state._clockGuard?.blocked || state.pvpDead || !(state.hp > 0)) return deny('unavailable');
  if (now < Number(state.hangarArrivalCdUntil || 0)) return deny('cooldown');
  const sourceSim = npcSims.get(fromMap);
  if (state.safe !== true || !sourceSim?.inSafe(state.x, state.y)) return deny('unsafe');
  if (now - Math.max(Number(state.pvpAt) || 0, Number(state.npcAt) || 0) < 5000) return deny('combat');
  const user = getAccountGameplayData(accountId);
  const current = user?.hangars?.find(h => h?.active);
  const target = user?.hangars?.find(h => String(h?.id) === hangarId);
  if (!target || target === current) return deny('hangar');
  const savedMap = String(target.lastMap || getFactionHomeMap(user.faction)).toLowerCase();
  // GG d'hiver / raid Low : entrée contrôlée par session. Un hangar laissé
  // là (échange de vaisseau dans la zone d'attente) ressort en X-3, devant le
  // portail d'où il était entré, au lieu d'y entrer hors session.
  const sessionMap = HANGAR_SESSION_MAPS.has(savedMap);
  const map = sessionMap ? `${getFaction(user.faction).sector}-3` : savedMap;
  const world = serverMaps.get(map)?.world;
  if (!world) return deny('destination');
  const base = baseArrival(serverMaps, map, user.faction);
  const gate = sessionMap ? serverMaps.get(map).portals.find(p => String(p?.toMap).toLowerCase() === savedMap) : null;
  const spot = sessionMap ? (gate || base) : (target.lastPos || base);
  const x = Number(spot.x ?? base.x), y = Number(spot.y ?? base.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 18 || y < 18 || x > world.w - 18 || y > world.h - 18) return deny('destination');
  // Seule la position du hangar possede et sauvegarde donne droit au transfert.
  // Le client ne fournit aucune coordonnee ni exemption de mouvement.
  state._arrival = { x, y, until: now + 15000 };
  Object.assign(state, { x, y, vx: 0, vy: 0, moving: false, motionBlocked: false,
    teleportSeq: (Number(state.teleportSeq) || 0) + 1, moveBuck: 0, moveBuckT: now,
    serverMap: map, hangarArrivalCdUntil: now + 5000, updatedAt: now });
  removeFromAllRooms(id);
  setMapId(map);
  roomFor(map).set(id, { ws, state });
  ensureNpcSim(map);
  sendBoxSync(ws, map);
  reply({ ok: true, map, x, y });
}

function broadcastRoom(room, payload, excludeId = null) {
  for (const [pid, entry] of room) {
    if (excludeId != null && String(pid) === String(excludeId)) continue;
    try { if (entry.ws.readyState === 1) entry.ws.send(payload); } catch {}
  }
}

// Écran de mort : tueur d'un joueur mort, d'après le dernier coup reçu
// (mine, joueur, bot JPC ou NPC partagé). { k: "pilot", n } / { k: "npc", t }.
function serverKillerOf(s, room, sim) {
  const hits = [];
  if (s._deathBy != null) hits.push([Infinity, String(s._deathBy)]);
  if (s.pvpFrom != null) hits.push([Number(s.pvpAt) || 0, String(s.pvpFrom)]);
  if (s.npcFrom != null) hits.push([Number(s.npcAt) || 0, String(s.npcFrom)]);
  hits.sort((a, b) => b[0] - a[0]);
  for (const [, by] of hits) {
    if (!by || by === String(s.id)) continue;
    const peer = room?.get(by)?.state;
    if (peer?.pseudo) return { k: "pilot", n: String(peer.pseudo).slice(0, 32) };
    const e = sim?.entries?.get(by);
    if (e?.jpcPseudo) return { k: "pilot", n: String(e.jpcPseudo).slice(0, 32) };
    if (e?.type) return { k: "npc", t: String(e.type).slice(0, 64) };
  }
  return null;
}

// Tirs : envoyes seulement aux joueurs qui peuvent les voir. Distance du
// joueur au trajet du tir (depart -> cible) ; sans coordonnees, position du
// tireur. Marge large : ecran entier au zoom le plus eloigne (0,6).
const SHOT_VIEW_RADIUS = 3500;
function shotSegmentDistance2(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let k = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  k = Math.max(0, Math.min(1, k));
  const cx = ax + dx * k - px, cy = ay + dy * k - py;
  return cx * cx + cy * cy;
}
function shotAudienceCheck(shot, shooter = null) {
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  let ax = num(shot?.x), ay = num(shot?.y);
  if (ax == null || ay == null) { ax = num(shooter?.x); ay = num(shooter?.y); }
  if (ax == null || ay == null) return null; // inconnu : tout le monde
  let bx = num(shot?.tx), by = num(shot?.ty);
  if (bx == null || by == null) { bx = ax; by = ay; }
  const r2 = SHOT_VIEW_RADIUS * SHOT_VIEW_RADIUS;
  return (viewer) => {
    const vx = num(viewer?.x), vy = num(viewer?.y);
    if (vx == null || vy == null) return true;
    return shotSegmentDistance2(vx, vy, ax, ay, bx, by) <= r2;
  };
}
function broadcastShotNear(room, payload, shot, shooter = null, excludeId = null) {
  const near = shotAudienceCheck(shot, shooter);
  for (const [pid, entry] of room) {
    if (excludeId != null && String(pid) === String(excludeId)) continue;
    if (near && !near(entry.state)) continue;
    try { if (entry.ws.readyState === 1) entry.ws.send(payload); } catch {}
  }
}

// Canaux globaux (tchat, enchères, annonces admin) : TOUS les sockets,
// y compris les joueurs en instance perso (Galaxy Gates, hors room).
const allWs = new Set();
// La vie du socket est distincte de la derniere position de combat.
// Cela couvre aussi les instances, qui n'envoient pas de positions.
setInterval(() => {
  const now = Date.now();
  for (const ws of allWs) {
    if (ws.readyState !== 1 || now - ws.lastHeardAt <= 30000) continue;
    try { ws.close(4000, "Heartbeat timeout"); } catch {}
    const timer = setTimeout(() => { if (ws.readyState !== 3) ws.terminate(); }, 1000);
    timer.unref();
  }
}, 1000);
function broadcastAll(payload) {
  for (const ws of allWs) {
    try { if (ws.readyState === 1) ws.send(payload); } catch {}
  }
}

// Joueurs en instance perso (hors room) : suivis ici pour les messages
// dirigés (murmures, groupes) et la présence amis, cross-map.
const instancePeers = new Map(); // pid -> { ws, state, mapId }

// Recherche d'un pilote connecté par pseudo (rooms + instances).
function findPeerByPseudo(pseudo) {
  const key = String(pseudo || "").trim().toLowerCase();
  if (!key) return null;
  for (const [, room] of rooms) {
    for (const [pid, entry] of room) {
      if (String(entry?.state?.pseudo || "").trim().toLowerCase() === key) {
        return { id: String(pid), pseudo: String(entry.state.pseudo || "Pilote").slice(0, 20) };
      }
    }
  }
  for (const [pid, entry] of instancePeers) {
    if (String(entry?.state?.pseudo || "").trim().toLowerCase() === key) {
      return { id: String(pid), pseudo: String(entry.state.pseudo || "Pilote").slice(0, 20) };
    }
  }
  return null;
}

// Fenêtre clan : en ligne + map actuelle d'un compte (pid stable u_<id>).
setClanPresenceProvider((userId) => {
  const pid = `u_${String(userId || "")}`;
  for (const [mapKey, room] of rooms) {
    if (room.has(pid)) return { online: true, map: mapOfKey(mapKey) };
  }
  const inst = instancePeers.get(pid);
  if (inst) return { online: true, map: String(inst.mapId || "") };
  return { online: false, map: "" };
});

// Tag de clan renommé (HTTP) : met à jour les sessions des membres
// connectés tout de suite (pas d'attente du resync 15 s), puis prévient
// le clan et ses partenaires diplo (rechargent tags / relations).
onClanTagRenamed((oldTag, newTag, _clanId, partners = []) => {
  const oldKey = clanTagKey(oldTag);
  const fresh = cleanClanTag(newTag);
  if (!oldKey || !fresh) return;
  const touch = (entry) => {
    const s = entry?.state;
    if (!s || clanTagKey(s.clanTag) !== oldKey) return;
    s.clanTag = fresh;
    try { if (entry.ws.readyState === 1) entry.ws.send(JSON.stringify({ t: "clanTag", tag: fresh })); } catch {}
  };
  for (const [, room] of rooms) for (const [, entry] of room) touch(entry);
  for (const [, entry] of instancePeers) touch(entry);
  broadcastToClan(fresh, { t: "clanChanged", tag: fresh });
  for (const p of partners) { try { broadcastToClan(p, { t: "clanChanged", tag: cleanClanTag(p) }); } catch {} }
});

// Fenêtre clan, onglet Bases : rapport des Bases de Combat du clan.
setClanBasesProvider((tag) => getClanBasesReport(tag));

// Signalement d'un pilote : contexte joint au dossier (présence, carte et
// position des deux pilotes, 10 derniers messages du signalé dans le tchat).
setReportContextProvider(({ reporterId, targetId, targetPseudo }) => {
  const where = (d) => (d ? { online: true, map: d.map, x: Math.round(d.x), y: Math.round(d.y), shipId: d.shipId } : { online: false });
  const target = describePeer(`u_${targetId}`);
  const reporter = describePeer(`u_${reporterId}`);
  const key = String(targetPseudo || "").trim().toLowerCase();
  const chat = chatHistory
    .filter((m) => m && (m.by === `u_${targetId}` || (key && String(m.from || "").trim().toLowerCase() === key)))
    .slice(-10)
    .map((m) => ({ at: Number(m.at) || 0, text: String(m.text || "").slice(0, 200) }));
  return { target: where(target), reporter: where(reporter), sameMap: !!(target && reporter && target.map === reporter.map), chat };
});

// Fiche d'un pilote présent, y compris pendant la grâce de reconnexion.
function describePeer(pid) {
  const id = String(pid);
  let entry = null, map = "", instance = false;
  for (const [mkey, room] of rooms) {
    const e = room.get(id);
    if (e) {
      entry = e; map = mapOfKey(mkey);
      break;
    }
  }
  if (!entry) {
    entry = instancePeers.get(id);
    if (entry) { map = String(entry.mapId || ""); instance = true; }
  }
  if (!entry) return null;
  const s = entry.state || {};
  return {
    id, pseudo: String(s.pseudo || "Pilote").slice(0, 20), map, online: entry.ws?.readyState === 1, instance, clanTag: String(s.clanTag || "").normalize("NFKC").slice(0, 32),
    x: Number(s.x) || 0, y: Number(s.y) || 0, hpPct: Number(s.hpPct ?? 1), shPct: Number(s.shPct ?? 1),
    hpMax: Number(s.hpMax) || 1, shMax: Number(s.shMax) || 0, dead: s.dead === true,
    shipId: String(s.shipId || "").slice(0, 64), petActive: s.peta === 1,
    b2: Array.isArray(s.b2) ? s.b2.map((v) => String(v || "")).filter((v) => Object.hasOwn(GROUP_BOOSTER_BONUS, v)).slice(0, 16) : [],
    combat: s.combat === "npc" || s.combat === "player" ? s.combat : "",
    targetName: String(s.targetName || "").slice(0, 64),
    targetHpPct: Number(s.targetHpPct ?? 0), targetShPct: Number(s.targetShPct ?? 0),
    targetHpMax: Number(s.targetHpMax) || 0, targetShMax: Number(s.targetShMax) || 0,
  };
}

function sendToPeer(pid, obj) {
  const id = String(pid);
  let payload = null;
  try { payload = JSON.stringify(obj); } catch { return false; }
  for (const [, room] of rooms) {
    const e = room.get(id);
    if (e?.ws) {
      try { if (e.ws.readyState === 1) e.ws.send(payload); return true; } catch {}
    }
  }
  const ie = instancePeers.get(id);
  if (ie?.ws) {
    try { if (ie.ws.readyState === 1) ie.ws.send(payload); return true; } catch {}
  }
  return false;
}

// Présence amis : prévient les abonnés connectés + sync initiale au hello.
function notifyFriendPresence(accountId, online) {
  try {
    const selfPid = `u_${String(accountId)}`;
    let selfPseudo = "Pilote";
    let presence = null;
    try { presence = describePeer(selfPid); selfPseudo = presence?.pseudo || selfPseudo; } catch {}
    for (const followerId of friendFollowers(accountId)) {
      const fpid = `u_${String(followerId)}`;
      if (fpid === selfPid) continue;
      // Confidentialité : en ligne / hors ligne uniquement (ni map, ni
      // vaisseau, ni groupe, ni Galaxy Gate).
      sendToPeer(fpid, { t: "friendOnline", id: selfPid, pseudo: selfPseudo, online: online === true });
    }
  } catch {}
}
function sendFriendsSync(ws, accountId) {
  try {
    const online = listFriends(accountId).map((f) => {
      const id = `u_${String(f.id)}`;
      const d = describePeer(id);
      return d ? { id, pseudo: f.pseudo } : null;
    }).filter(Boolean);
    try { ws.send(JSON.stringify({ t: "friendsSync", online })); } catch {}
  } catch {}
}

function ensureNpcSim(mapId) {
  const key = String(mapId || "1-1").toLowerCase();
  if (npcSims.has(key)) return npcSims.get(key);
  const instanced = key.includes("#");
  const pending = ZoneNpcSim.create(mapOfKey(key), instanced ? null : (savedNpcRespawns[key] || null)).then((sim) => {
    // Instance supprimée pendant le chargement : rien n'est gardé.
    if (instanced && !rooms.has(key)) { npcSims.delete(key); return null; }
    if (sim) sim.roomKey = key;
    if (sim) sim.onDeath = death => awardNpcDeaths(key, [death]);
    if (sim) sim.redirectShieldDamage = (victim, result, sourceId, at) => {
      const room = rooms.get(key);
      if (!room || !(result.sh > 0)) return;
      for (const { state: caster } of room.values()) {
        const link = activeAbility(caster, "ability_berserker_shl", at);
        if (link?.target !== String(victim.uid) || !(caster.hp > 0) || caster.safe || caster.dead || caster.pvpDead
          || Math.hypot(caster.x - victim.x, caster.y - victim.y) > (Number(caster.range) || 800)) continue;
        victim.sh = Math.min(victim.shMax, victim.sh + result.sh);
        const damage = applyServerAbilityDamage(room, sim, caster, result.sh, 0, at, sourceId, room.get(String(sourceId))?.state?._combat, 0, true);
        caster.pvpAt = at;
        caster.pvpFrom = String(sourceId);
        caster.dmgBlockUntil = at + 500;
        let feed = pvpFeeds.get(key);
        if (!feed) { feed = new Map(); pvpFeeds.set(key, feed); }
        const feedKey = `${caster.id}|${sourceId}`, prior = feed.get(feedKey);
        feed.set(feedKey, { uid: String(caster.id), by: String(sourceId), total: Math.round((prior?.total || 0) + damage.total) });
        if (!(caster.hp > 0) && !triggerTempestBackup(caster, room, at)) {
          caster.dead = true;
          caster.pvpDead = true;
          clearAbilityFxOnDeath(caster);
          if (String(sourceId) !== String(caster.id)) awardPlayerKill(room, String(sourceId), caster, at);
        }
        result.total -= result.sh;
        result.sh = 0;
        break;
      }
    };
    npcSims.set(key, sim || null);
    return sim || null;
  }).catch(() => {
    npcSims.set(key, null);
    return null;
  });
  npcSims.set(key, pending);
  return pending;
}

// Dernier essai de (re)création de simu par map (une simu nulle — échec de
// chargement — n'est pas réessayée par ensureNpcSim : purge définitive sinon).
const npcSimRetryAt = new Map();
function retryNpcSim(key, nowMs) {
  const keyLc = String(key || "1-1").toLowerCase();
  const at = Number(npcSimRetryAt.get(keyLc) || 0);
  if (nowMs < at) return;
  npcSimRetryAt.set(keyLc, nowMs + 10000);
  try { npcSims.delete(keyLc); } catch {}
  try { ensureNpcSim(keyLc); } catch {}
}

function roomFor(mapId) {
  const key = String(mapId || "1-1").toLowerCase();
  if (!rooms.has(key)) rooms.set(key, new Map());
  return rooms.get(key);
}

// --- Raid Low : une instance par groupe --------------------------------
// Clé de room "low#<n>" (room, simu NPC, box, raid propres) ; la map reste
// "low" pour le client et les règles. mapOfKey("low#3") === "low".
function mapOfKey(key) {
  return String(key || "").toLowerCase().split("#")[0];
}
// Maps de raid de groupe (une instance par groupe) et leur contrôleur.
const RAID_CTRL = {
  low: { tick: tickLowRaid, state: getLowRaidState, homeOpen: lowRaidHomeReturnOpen, joinable: lowRaidJoinable, idle: lowRaidIdle, drop: dropLowRaid, save: exportLowRaid, load: importLowRaid },
  qz: { tick: tickQzRaid, state: getQzRaidState, homeOpen: qzRaidHomeReturnOpen, joinable: qzRaidJoinable, idle: qzRaidIdle, drop: dropQzRaid, save: exportQzRaid, load: importQzRaid },
  hades: { tick: tickHadesRaid, state: getHadesRaidState, homeOpen: hadesRaidHomeReturnOpen, joinable: hadesRaidJoinable, idle: hadesRaidIdle, drop: dropHadesRaid, save: exportHadesRaid, load: importHadesRaid, keepMs: hadesRaidKeepMs },
};
function isRaidMap(map) {
  return Object.prototype.hasOwnProperty.call(RAID_CTRL, String(map || ""));
}
function raidCtrl(keyOrMap) {
  return RAID_CTRL[mapOfKey(keyOrMap)] || null;
}
function isLowInstanceKey(key) {
  return String(key || "").includes("#") && isRaidMap(mapOfKey(key));
}
const lowInstanceOwner = new Map(); // clé d'instance -> "g:<groupe>" | "p:<pid>"
const lowInstanceEmptySince = new Map();
const lowRegroupAt = new Map();
let lowInstanceSeq = 0;
function lowOwnerOf(pid) {
  try {
    const g = socialDescribeGroup(pid, { describe: (x) => describePeer(x) });
    if (g && g.id) return `g:${g.id}`;
  } catch {}
  return `p:${pid}`;
}
// Instance encore ouverte de ce groupe (pas lancée ou en cours).
function lowFindJoinable(owner, except = "", map = "low") {
  let best = null, bestSize = -1;
  for (const [key, own] of lowInstanceOwner) {
    if (own !== owner || key === except || mapOfKey(key) !== map || !raidCtrl(key)?.joinable(key)) continue;
    const size = rooms.get(key)?.size || 0;
    if (size > bestSize) { best = key; bestSize = size; }
  }
  return best;
}
function newLowInstance(owner, map = "low") {
  const key = `${map}#${++lowInstanceSeq}`;
  lowInstanceOwner.set(key, owner);
  return key;
}
// Entrée dans la Low : instance ouverte du groupe, sinon une nouvelle.
function lowInstanceFor(pid, map = "low") {
  const owner = lowOwnerOf(pid);
  return lowFindJoinable(owner, "", map) || newLowInstance(owner, map);
}
// Avant le lancement : un joueur entré seul (ou avant de grouper) rejoint
// l'instance de son groupe. Même map, même position : seul le contenu
// partagé (joueurs, NPC) change.
function regroupLowInstance(key, room, now) {
  lowInstanceEmptySince.delete(key);
  if (now < Number(lowRegroupAt.get(key) || 0)) return;
  lowRegroupAt.set(key, now + 1000);
  const ctrl = raidCtrl(key);
  const map = mapOfKey(key);
  if (!ctrl || !ctrl.idle(key)) return;
  for (const [pid, entry] of [...room]) {
    const owner = lowOwnerOf(pid);
    if (owner === lowInstanceOwner.get(key)) continue;
    let target = lowFindJoinable(owner, key, map);
    if (!target) {
      if (room.size === 1) { lowInstanceOwner.set(key, owner); continue; }
      target = newLowInstance(owner, map);
    }
    room.delete(pid);
    try { broadcastRoom(room, JSON.stringify({ t: "leave", id: String(pid) }), pid); } catch {}
    if (entry?.state) entry.state._lowKey = target;
    roomFor(target).set(pid, entry);
    ensureNpcSim(target);
    try { sendBoxSync(entry.ws, target); } catch {}
    try { if (entry.ws.readyState === 1) entry.ws.send(JSON.stringify(ctrl.state(target))); } catch {}
  }
}
// Instance vide depuis 10 s : tout son état est libéré (Hades entre deux
// phases : gardée plus longtemps, voir keepMs).
function reapLowInstance(key, now) {
  const since = lowInstanceEmptySince.get(key);
  if (!since) { lowInstanceEmptySince.set(key, now); return; }
  let keep = 10000;
  try { keep = Math.max(10000, Number(raidCtrl(key)?.keepMs?.(key)) || 10000); } catch {}
  if (now - since < keep) return;
  rooms.delete(key);
  npcSims.delete(key);
  npcSimRetryAt.delete(key);
  boxRooms.delete(key);
  boxRoomLoads.delete(key);
  boxRespawns.delete(key);
  pvpFeeds.delete(key);
  mapMines.delete(key);
  mapFireworks.delete(key);
  mapSprays.delete(key);
  lowInstanceOwner.delete(key);
  lowInstanceEmptySince.delete(key);
  lowRegroupAt.delete(key);
  try { raidCtrl(key)?.drop(key); } catch {}
}

// --- Reprise après redémarrage serveur (mise à jour) ---------------------
// Raids Low / QZ en cours : progression + joueurs présents sauvegardés sur
// disque (toutes les 2 s et à l'arrêt). Au démarrage, chaque instance est
// recréée (même clé, même groupe) et ses joueurs y reviennent à leur
// position à la reconnexion, comme pour la GG d'hiver. Groupes : voir
// SOCIAL_ROOM.js (sauvegardés à côté, recréés au démarrage).
const RAID_SAVE_FILE = join(dataRoot, "raid_instances.json");
const SOCIAL_SAVE_FILE = join(dataRoot, "social_groups.json");
const RAID_RESTORE_MAX_AGE_MS = 15 * 60_000;
const RAID_REJOIN_MS = 3 * 60_000;
const raidRejoin = new Map(); // pid -> { key, map, x, y, until }
const restoredRaidKeys = new Set(); // instances reprises pas encore rejointes
let raidPersistFrozen = false;
let raidPersistLast = "";
function persistRaidInstances({ final = false } = {}) {
  if (raidPersistFrozen) return;
  if (final) raidPersistFrozen = true;
  try {
    const now = Date.now();
    const list = [];
    for (const [key, owner] of lowInstanceOwner) {
      const ctrl = raidCtrl(key);
      if (!ctrl?.save) continue;
      const data = ctrl.save(key, npcSims.get(key));
      if (!data) continue;
      const players = [];
      for (const [pid, entry] of rooms.get(key) || []) {
        const s = entry?.state;
        if (!s || !String(pid).startsWith("u_")) continue;
        players.push({ pid: String(pid), x: Math.round(Number(s.x) || 0), y: Math.round(Number(s.y) || 0) });
      }
      // Reprise précédente : joueurs pas encore revenus (double redémarrage).
      for (const [pid, rj] of raidRejoin) {
        if (rj.key === key && now < rj.until && !players.some((p) => p.pid === pid)) players.push({ pid, x: rj.x, y: rj.y });
      }
      if (!players.length) continue;
      list.push({ key, owner: String(owner || ""), data, players });
    }
    const body = JSON.stringify(list);
    if (body === raidPersistLast && !final) return;
    raidPersistLast = body;
    mkdirSync(dataRoot, { recursive: true });
    writeFileSync(`${RAID_SAVE_FILE}.tmp`, JSON.stringify({ v: 1, savedAt: now, list }));
    renameSync(`${RAID_SAVE_FILE}.tmp`, RAID_SAVE_FILE);
  } catch {}
}
function restoreRaidInstances(now = Date.now()) {
  let n = 0;
  try {
    const saved = JSON.parse(readFileSync(RAID_SAVE_FILE, "utf8") || "{}");
    if (!(now - Number(saved?.savedAt || 0) <= RAID_RESTORE_MAX_AGE_MS)) return 0;
    for (const inst of Array.isArray(saved.list) ? saved.list : []) {
      const key = String(inst?.key || "").toLowerCase();
      const ctrl = raidCtrl(key);
      if (!isLowInstanceKey(key) || !ctrl?.load || lowInstanceOwner.has(key)) continue;
      if (!ctrl.load(key, inst.data, now)) continue;
      lowInstanceOwner.set(key, String(inst.owner || ""));
      lowInstanceSeq = Math.max(lowInstanceSeq, Math.floor(Number(key.split("#")[1]) || 0));
      restoredRaidKeys.add(key);
      for (const p of Array.isArray(inst.players) ? inst.players : []) {
        const pid = String(p?.pid || "");
        if (!pid.startsWith("u_")) continue;
        raidRejoin.set(pid, { key, map: mapOfKey(key), x: Number(p.x) || 0, y: Number(p.y) || 0, until: now + RAID_REJOIN_MS });
      }
      n++;
    }
  } catch {}
  return n;
}
// Place de reprise de ce joueur (consommée), ou null.
function takeRaidRejoin(pid, now = Date.now()) {
  const rj = raidRejoin.get(String(pid));
  if (!rj) return null;
  raidRejoin.delete(String(pid));
  if (now >= rj.until || !raidCtrl(rj.key)?.joinable(rj.key)) return null;
  return rj;
}
// Instance reprise que personne n'a rejointe à temps : libérée.
function reapRestoredRaids(now = Date.now()) {
  for (const key of [...restoredRaidKeys]) {
    if (rooms.has(key)) { restoredRaidKeys.delete(key); continue; }
    let pending = false;
    for (const rj of raidRejoin.values()) if (rj.key === key && now < rj.until) { pending = true; break; }
    if (pending) continue;
    restoredRaidKeys.delete(key);
    lowInstanceOwner.delete(key);
    try { raidCtrl(key)?.drop(key); } catch {}
  }
}

// Depart immediat (portail / changement de map) : previent l'ancienne room
// pour que les observateurs suppriment le vaisseau sur-le-champ au lieu de
// le garder en extrapolation jusqu'au timeout (le "clone" de 2-3 secondes).
function announceLeave(id) {
  const key = String(id);
  let payload = null;
  try { payload = JSON.stringify({ t: "leave", id: key }); } catch { return; }
  for (const [, room] of rooms) {
    if (!room.has(key)) continue;
    try { broadcastRoom(room, payload, key); } catch {}
  }
}

function removeFromAllRooms(id) {
  try { announceLeave(id); } catch {}
  for (const [mkey, room] of rooms) {
    room.delete(id);
  }
  instancePeers.delete(String(id));
}

// Top 10 dégâts Invoke / Mindfire / Boss Halloween / UFONIT (box perso,
// même partis).
function sunTopIds(death) {
  try {
    if (death?.type !== "npc_Invoke_XVI" && !isMindfireType(death?.type) && !isHalloweenBossVariant(death?.type) && !isSundayBossVariant(death?.type)) return [];
    if (!Array.isArray(death?.shares) || !death.shares.length) return [];
    return death.shares
      .filter((s) => Array.isArray(s) && String(s[0]).startsWith("u_") && Number(s[1]) > 0)
      .map((s) => [String(s[0]), Math.max(0, Number(s[1]) || 0)])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map((s) => s[0]);
  } catch { return []; }
}

function npcRewardShares(killerId, mapId, death) {
  // Strokelight : 100 % au détenteur du lock rouge, même s'il est en groupe.
  if (death?.type === "npc_Strokelight_Barrage") {
    return [{ pid: String(killerId), percent: 100 }];
  }
  // Gygerim Overlord (QZ) : pas de partage. Chaque joueur présent dans
  // l'instance QZ reçoit la récompense complète (100 %), groupe ou non.
  if (death?.type === "npc_Gygerim_Overlord") {
    const out = [];
    try {
      const room = rooms.get(String(mapId));
      if (room) for (const pid of room.keys()) if (String(pid).startsWith("u_")) out.push({ pid: String(pid), percent: 100 });
    } catch {}
    if (!out.some((s) => s.pid === String(killerId))) out.push({ pid: String(killerId), percent: 100 });
    return out;
  }
  // Invoke / Mindfire / Boss Halloween / UFONIT : pas de partage de groupe.
  // - Destruction (credits/EXP/honneur) : TOUS les tapeurs présents sur la
  //   map, au prorata exact des dégâts, y compris une part inférieure à 1 %.
  // - Invoke / Mindfire / Boss Halloween : box perso au top 10 dégâts.
  // - UFONIT : loterie module du top 10 (voir awardNpcDeaths, sans box).
  // - Hitac / Minion Givré : même partage au prorata, sans box (sun ignoré).
  if ((death?.type === "npc_Invoke_XVI" || isMindfireType(death?.type)
    || isHalloweenBossVariant(death?.type) || isSundayBossVariant(death?.type)
    || death?.type === HITAC_SNOW_TYPE || death?.type === HITAC_SNOW_MINION_TYPE)
    && Array.isArray(death?.shares) && death.shares.length) {
    try {
      const ranked = death.shares
        .filter((s) => Array.isArray(s) && String(s[0]).startsWith("u_") && Number(s[1]) > 0)
        .map((s) => [String(s[0]), Math.max(0, Number(s[1]) || 0)])
        .sort((a, b) => b[1] - a[1]);
      if (ranked.length) {
        const sunIds = new Set(ranked.slice(0, 10).map((s) => s[0]));
        let room = null;
        try { room = rooms.get(String(mapId)); } catch {}
        const present = ranked.filter(([pid]) => { try { return !!room && room.has(pid); } catch { return false; } });
        const eligible = present.length ? present : [[String(killerId), 1]];
        const total = eligible.reduce((s, [, d]) => s + d, 0) || 1;
        return eligible.map(([pid, damage]) => ({ pid, percent: damage / total * 100, sun: sunIds.has(pid) }));
      }
    } catch {}
  }
  let eligible = [String(killerId)];
  try {
    const group = socialDescribeGroup(killerId, { describe: (pid) => describePeer(pid) });
    const grouped = (group?.members || [])
      .filter((m) => m?.online !== false && m?.instance !== true && String(m.map).toLowerCase() === mapOfKey(mapId)
        && (!String(mapId).includes("#") || !!rooms.get(String(mapId))?.has(String(m.id))))
      .map((m) => String(m.id))
      .filter((pid) => pid.startsWith("u_"))
      .sort();
    if (grouped.includes(String(killerId))) eligible = grouped;
  } catch {}
  const base = Math.floor(100 / eligible.length);
  const remainder = 100 - base * eligible.length;
  let seed = 2166136261;
  const hashKey = `${death.uid}:${death.seq || 0}`;
  for (let i = 0; i < hashKey.length; i++) {
    seed ^= hashKey.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  const start = (seed >>> 0) % eligible.length;
  return eligible.map((pid, index) => ({
    pid,
    percent: base + (((index - start + eligible.length) % eligible.length) < remainder ? 1 : 0),
  }));
}

// Récompenses NPC immédiates : chaque mort est traitée entièrement,
// sans file, budget de temps, minuterie ni plafond de kills.
const announcedNpcSuns = new Map();
// Box Strike (micro-event Hitac enneigée) : à chaque mort d'un Hitac /
// Minion Givré, CHAQUE tapeur présent reçoit une Box Strike personnelle
// (normale / medium / big, jeton serveur valable 10 min). C'est au
// ramassage que la (très petite) chance est tirée : module ou rien.
const STRIKE_BOX_DROP_CHANCE = Object.freeze({ npc_Hitac_Frost: 0.20, npc_Hitac_Minion_Frost: 0.20 });
const STRIKE_BOX_WEIGHTS = Object.freeze([["Strike_Box", 60], ["Strike_Box_Medium", 30], ["Strike_Box_Big", 10]]);
// 24 h, persistées sur disque (survivent au redémarrage serveur) et
// renvoyées au joueur à chaque arrivée sur la map (refresh, reconnexion).
const STRIKE_BOX_TTL_MS = 24 * 3600_000;
const pendingStrikes = new Map(); // jeton -> { pid, type, chance, map, x, y, exp }
const STRIKE_BOX_FILE = join(dataRoot, "strike_boxes.json");
try {
  const saved = JSON.parse(readFileSync(STRIKE_BOX_FILE, "utf8"));
  const nowLoad = Date.now();
  for (const [token, p] of Object.entries(saved || {})) {
    if (p && typeof p === "object" && Number(p.exp) > nowLoad) pendingStrikes.set(String(token), p);
  }
} catch {}
let strikeSaveTimer = null;
function saveStrikeBoxes() {
  if (strikeSaveTimer) return;
  strikeSaveTimer = setTimeout(() => {
    strikeSaveTimer = null;
    try {
      mkdirSync(dataRoot, { recursive: true });
      const tmp = `${STRIKE_BOX_FILE}.tmp`;
      writeFileSync(tmp, JSON.stringify(Object.fromEntries(pendingStrikes)));
      renameSync(tmp, STRIKE_BOX_FILE);
    } catch {}
  }, 1000);
}
function strikeDropMsg(token, p) {
  return { t: "strikeDrop", win: true, token, type: p.type, map: p.map, x: p.x, y: p.y,
    ttl: Math.max(1, Math.round((Number(p.exp) - Date.now()) / 1000)) };
}
// Box Strike encore valides du joueur sur cette map (envoyées avec boxesSync).
function sendStrikeSync(ws, pid, map) {
  if (!pid || !ws || ws.readyState !== 1) return;
  const now = Date.now();
  for (const [token, p] of pendingStrikes) {
    if (!p || p.pid !== pid || p.map !== map || now > Number(p.exp)) continue;
    try { ws.send(JSON.stringify(strikeDropMsg(token, p))); } catch {}
  }
}
// Normale : Commun. Medium : Commun ou Rare (50/50). Big : Épique (75 %) ou Légendaire (25 %).
function rollStrikeBoxRarity(type) {
  const r = Math.random();
  if (type === "Strike_Box_Big") return r < 0.25 ? "legendary" : "epic";
  if (type === "Strike_Box_Medium") return r < 0.5 ? "rare" : "common";
  return "common";
}
// Box sans module : jamais vide, un petit lot de consolation.
// [lot, poids, min, max]
const STRIKE_CONSOLATION = Object.freeze([
  ["energy", 35, 5, 15],    // énergie Galaxy Gates
  ["ice", 25, 1000, 10000], // munitions ICE-100
  ["ric3", 20, 10, 30],     // roquettes R-IC3
  ["reroll", 17, 1, 1],     // ticket de relance module
  ["roll", 3, 1, 1],        // ticket de tirage module (rare)
]);
function rollStrikeConsolation() {
  const total = STRIKE_CONSOLATION.reduce((s, [, w]) => s + w, 0);
  let roll = Math.random() * total;
  let pick = STRIKE_CONSOLATION[0];
  for (const row of STRIKE_CONSOLATION) { if ((roll -= row[1]) < 0) { pick = row; break; } }
  const [kind, , min, max] = pick;
  return { kind, qty: min + Math.floor(Math.random() * (max - min + 1)) };
}
function rollStrikeBoxType() {
  const total = STRIKE_BOX_WEIGHTS.reduce((s, [, w]) => s + w, 0);
  let roll = Math.random() * total;
  for (const [t, w] of STRIKE_BOX_WEIGHTS) { if ((roll -= w) < 0) return t; }
  return STRIKE_BOX_WEIGHTS[0][0];
}
function rollStrikeDrops(mapId, death) {
  const chance = Number(STRIKE_BOX_DROP_CHANCE[death?.type]) || 0;
  if (!(chance > 0)) return;
  const map = mapOfKey(mapId);
  let room = null;
  try { room = rooms.get(String(mapId)) || rooms.get(map); } catch {}
  const hitters = new Set();
  for (const sh of Array.isArray(death?.shares) ? death.shares : []) {
    if (Array.isArray(sh) && String(sh[0]).startsWith("u_") && Number(sh[1]) > 0) hitters.add(String(sh[0]));
  }
  const x0 = Math.round(Number(death.x) || 0), y0 = Math.round(Number(death.y) || 0);
  for (const pid of hitters) {
    try { if (!room || !room.has(pid)) continue; } catch { continue; }
    const type = rollStrikeBoxType();
    const token = `strk_${randomBytes(9).toString("hex")}`;
    // Décalage fixé ici : la box reste au même endroit à chaque renvoi.
    const x = x0 + Math.round((Math.random() * 2 - 1) * 70), y = y0 + Math.round((Math.random() * 2 - 1) * 70);
    const p = { pid, type, chance, map, x, y, exp: Date.now() + STRIKE_BOX_TTL_MS };
    pendingStrikes.set(token, p);
    sendToPeer(pid, strikeDropMsg(token, p));
  }
  saveStrikeBoxes();
}
setInterval(() => {
  const now = Date.now();
  let removed = false;
  for (const [token, p] of pendingStrikes) if (!p || now > Number(p.exp)) { pendingStrikes.delete(token); removed = true; }
  if (removed) saveStrikeBoxes();
}, 30_000);
function npcDeathKey(mapId, death) {
  return `${String(mapId).toLowerCase()}:${String(death?.uid || "")}:${Number(death?.seq) || 0}`;
}
function awardNpcDeaths(mapId, deaths) {
  if (!Array.isArray(deaths) || !deaths.length) return;
  const now = Date.now();
  // Historique de déduplication uniquement : aucune récompense n'attend ici.
  for (const history of [rewardedNpcDeaths, announcedNpcSuns]) {
    for (const [key, at] of history) if (now - at > 10 * 60_000) history.delete(key);
  }
  for (const death of deaths) {
    if (!death || typeof death !== "object") continue;
    const killerId = String(death.killer || "");
    if (!killerId.startsWith("u_") || death.cause !== "gun") continue;
    const deathKey = npcDeathKey(mapId, death);
    if (rewardedNpcDeaths.has(deathKey)) continue;
    // Mini-event dominical [ UFONIT ] : aucune soute ni récompense.
    // Top 10 dégâts : 10 % module (25 % rare), 35 % ticket de relance,
    // 55 % rien. Rangs 11+ (tapeurs) : message "rien reçu" uniquement.
    if (isSundayBossVariant(death.type)) {
      const modKey = `sunmod:${deathKey}`;
      if (!rewardedNpcDeaths.has(modKey)) {
        const ranked = (Array.isArray(death.shares) ? death.shares : [])
          .filter((s) => Array.isArray(s) && String(s[0]).startsWith("u_") && Number(s[1]) > 0)
          .map((s) => [String(s[0]), Math.max(0, Number(s[1]) || 0)])
          .sort((a, b) => b[1] - a[1]);
        const topSet = new Set(ranked.slice(0, 10).map((s) => s[0]));
        for (const [pid] of ranked) {
          let win = false, prize = null, prizeRarity = null, prizeModule = null, prizeTickets = 0, prizeAmmo = 0;
          if (topSet.has(pid)) {
            let r = 1;
            try { r = Math.random(); } catch {}
            if (r < SUNDAY_MODULE_CHANCE) {
              let rare = false;
              try { rare = Math.random() < SUNDAY_RARE_CHANCE; } catch {}
              try {
                const res = grantSundayModule(String(pid).slice(2), rare ? "rare" : "common");
                if (res && res.ok && res.module) { win = true; prize = "module"; prizeModule = res.module; prizeRarity = res.module.rarity; }
              } catch {}
            } else if (r < SUNDAY_MODULE_CHANCE + SUNDAY_TICKET_CHANCE) {
              try {
                const res = grantSundayTickets(String(pid).slice(2), SUNDAY_TICKET_QTY);
                if (res && res.ok) { win = true; prize = "ticket"; prizeTickets = res.qty || SUNDAY_TICKET_QTY; }
              } catch {}
            } else if (r < SUNDAY_MODULE_CHANCE + SUNDAY_TICKET_CHANCE + SUNDAY_AMMO_CHANCE) {
              try {
                const res = grantSundayAmmo(String(pid).slice(2), SUNDAY_AMMO_QTY);
                if (res && res.ok) { win = true; prize = "ammo"; prizeAmmo = res.qty || SUNDAY_AMMO_QTY; }
              } catch {}
            }
          }
          try {
            sendToPeer(pid, {
              t: "sundayModule", map: mapOfKey(mapId), uid: String(death.uid),
              seq: Number(death.seq) || 0, win,
              prize, rarity: prizeRarity,
              module: prizeModule ? sanitizeSundayModule(prizeModule) : null,
              ticketQty: prizeTickets, ammoQty: prizeAmmo,
            });
          } catch {}
        }
        rewardedNpcDeaths.set(modKey, now);
      }
      rewardedNpcDeaths.set(deathKey, now);
      try { pumpSundayEvent(); } catch {}
      continue;
    }
    if (STRIKE_BOX_DROP_CHANCE[death.type] && !rewardedNpcDeaths.has(`strike:${deathKey}`)) {
      rewardedNpcDeaths.set(`strike:${deathKey}`, now);
      try { rollStrikeDrops(mapId, death); } catch {}
    }
    const killerPseudo = String(findPeerState(killerId)?.pseudo || "");
    const isSunBoss = death.type === "npc_Invoke_XVI" || isMindfireType(death.type) || isHalloweenBossVariant(death.type) || isSundayBossVariant(death.type);
    const sunType = isMindfireType(death.type) ? mindfireSunType(death.type)
      : death.type === "npc_Invoke_XVI" ? "Sun_Box"
      : isHalloweenBossVariant(death.type) ? (seasonalEventBoxFor(death.type) || "Boss_Cucurbitor_Box") : null;
    // UFONIT : pas de box perso (loterie module dédiée plus bas).
    if (isSunBoss && sunType && !announcedNpcSuns.has(deathKey)) {
      announcedNpcSuns.set(deathKey, now);
      const sunMsg = { t: "npcSun", map: mapOfKey(mapId), uid: String(death.uid), seq: Number(death.seq) || 0,
        sunType, x: Math.round(Number(death.x) || 0), y: Math.round(Number(death.y) || 0) };
      for (const pid of sunTopIds(death)) sendToPeer(pid, sunMsg);
    }
    let complete = true;
    // Le nerf appartient au kill : si le tueur utilisait le bot, le pool
    // total crédits/XP/honneur tombe à 25 % avant la répartition. Tous les
    // membres reçoivent donc 25 % de leur part normale.
    // Bot actif au kill, ou utilisé à un moment pendant que le tueur tirait
    // ce NPC (bot coupé avant la fin) : même réduction.
    const killerUsedBot = findPeerState(killerId)?.bot === true
      || (Array.isArray(death.botBy) && death.botBy.includes(String(killerId)));
    // Gygerim : même récompense complète pour tous (bot compris).
    const botRewardFactor = killerUsedBot && death.type !== "npc_Gygerim_Overlord" ? 0.25 : 1;
    for (const share of npcRewardShares(killerId, mapId, death)) {
      if (!(share.percent > 0)) continue;
      const accountId = share.pid.slice(2);
      const txKey = `npc:${serverRunId}:${deathKey}:${accountId}`;
      const rewardState = findPeerState(share.pid);
      const passivesEnabled = !(Number(death.at) >= Number(rewardState?._jamAt || Infinity)
        && Number(death.at) < Number(rewardState?._jamUntil || 0));
      let reward = null;
      // Formation / config en jeu (pas la dernière sauvegarde du compte).
      const live = rewardState ? { formation: rewardState._declaredFormation || null, config: rewardState._config || null } : null;
      try { reward = awardNpcKill(accountId, death.type, mapOfKey(mapId), share.percent * botRewardFactor, share.pid === killerId, txKey, passivesEnabled, live); } catch {}
      if (!reward) {
        complete = false;
        console.error(`[multi:npc] échec attribution ${deathKey} à ${share.pid}`);
        continue;
      }
      if (reward.duplicate) continue;
      if (share.pid === killerId) {
        recordAbilityNpcKill(rewardState, Number(death.at) || now);
        try { if (rewardState) audOf(rewardState).kills += 1; } catch {}
      }
      sendToPeer(share.pid, {
        t: "npcReward", map: mapOfKey(mapId), uid: String(death.uid), seq: Number(death.seq) || 0,
        killer: killerId, killerPseudo, percent: share.percent, ...reward, txKey,
        x: Math.round(Number(death.x) || 0), y: Math.round(Number(death.y) || 0),
        sun: isSunBoss && share.sun === true, sunType,
        sunX: isSunBoss ? Math.round(Number(death.x) || 0) : 0,
        sunY: isSunBoss ? Math.round(Number(death.y) || 0) : 0,
      });
    }
    if (complete) rewardedNpcDeaths.set(deathKey, now);
  }
}

// Module UFONIT transmis au gagnant : champs connus uniquement.
function sanitizeSundayModule(mod) {
  if (!mod || typeof mod !== "object") return null;
  const bonuses = Array.isArray(mod.bonuses) ? mod.bonuses.slice(0, 4).map((b) => ({
    stat: String(b?.stat || "").slice(0, 24),
    pct: Math.max(-100, Math.min(100, Math.floor(Number(b?.pct) || 0))),
  })) : [];
  return {
    id: String(mod.id || "").slice(0, 64),
    kind: "shipModule",
    shipId: String(mod.shipId || "").slice(0, 64),
    familyId: String(mod.familyId || "").slice(0, 64),
    tier: String(mod.tier || "").slice(0, 8),
    type: String(mod.type || "").slice(0, 8),
    bonuses,
    rarity: String(mod.rarity || "").slice(0, 16),
    iconKey: String(mod.iconKey || "").slice(0, 32),
    rerolls: 0,
    rerollCredits: 0,
    createdAt: Math.floor(Number(mod.createdAt) || 0),
  };
}

// --- Mini-event dominical [ UFONIT ] : 1 seul sur 4-1 / 4-2 / 4-3 / 4-4 ---
const SUNDAY_MAP_IDS = ["4-1", "4-2", "4-3", "4-4"];
function sundaySimGetter(mapId) {
  try {
    const s = npcSims.get(String(mapId || "").toLowerCase());
    return s && typeof s.tick === "function" ? s : null;
  } catch { return null; }
}
function announceSunday(mapId, text) {
  try {
    const room = rooms.get(String(mapId || "").toLowerCase());
    if (!room || !room.size) return;
    broadcastRoom(room, JSON.stringify({ t: "chatMsg", from: "[EVENT]", text: String(text || "").slice(0, 160), at: Date.now(), by: "event" }));
  } catch {}
}
function pumpSundayEvent() {
  try { for (const m of SUNDAY_MAP_IDS) { try { ensureNpcSim(m); } catch {} } } catch {}
  let res = null;
  try { res = syncSundayEvent(sundaySimGetter, Date.now()); } catch { res = null; }
  if (!res || !Array.isArray(res.events)) return;
  for (const ev of res.events) {
    try {
      if (ev?.t === "spawn" && ev.map) {
        try { console.info(`[sunday] spawn ${String(ev.map).toLowerCase()}`); } catch {}
        announceSunday(ev.map, `[ UFONIT ] est apparu en ${String(ev.map).toUpperCase()} !`);
      }
      else if (ev?.t === "start") { for (const m of SUNDAY_MAP_IDS) announceSunday(m, "[ UFONIT ] rôde sur 4-1 / 4-2 / 4-3 / 4-4 jusqu'à 22h30 !"); }
      else if (ev?.t === "end") { for (const m of SUNDAY_MAP_IDS) announceSunday(m, "L'[ UFONIT ] a disparu... à dimanche prochain !"); }
    } catch {}
  }
}
setInterval(() => { try { pumpSundayEvent(); } catch {} }, 2000).unref?.();

// --- Saison d'hiver (02/11 -> 31/01) : 1 NPC d'hiver par paire de maps ---
// Ice Meteoroid en 1-6/1-7, 2-6/2-7, 3-6/3-7 ; Super Ice Meteoroid en 4-4/4-5.
// En plus des NPC classiques, map de la paire tirée au hasard, respawn instantané
// ailleurs après sa mort (même contrôleur que l'UFONIT). Pas d'annonce chat.
function pumpWinterEvent() {
  try { for (const m of WINTER_MAPS) { try { ensureNpcSim(m); } catch {} } } catch {}
  let res = null;
  try { res = syncWinterEvent(sundaySimGetter, Date.now()); } catch { res = null; }
  if (!res || !Array.isArray(res.events)) return;
  for (const ev of res.events) {
    try {
      if (ev?.t === "spawn" && ev.map) console.info(`[winter] spawn ${String(ev.map).toLowerCase()}`);
      else if (ev?.t === "start") console.info("[winter] saison d'hiver : début");
      else if (ev?.t === "end") console.info("[winter] saison d'hiver : fin");
    } catch {}
  }
}
setInterval(() => { try { pumpWinterEvent(); } catch {} }, 2000).unref?.();

// --- Micro-event « Hitac enneigée » : Hitac givré immobile + 6 minions, 1-3 (4000, 4000) ---
function pumpHitacSnowEvent() {
  try { for (const m of HITAC_SNOW_MAPS) { try { ensureNpcSim(m); } catch {} } } catch {}
  let res = null;
  try { res = syncHitacSnowEvent(sundaySimGetter, Date.now()); } catch { res = null; }
  if (!res || !Array.isArray(res.events)) return;
  for (const ev of res.events) {
    try {
      if (ev?.t === "spawn" && ev.map) console.info(`[hitac] spawn ${String(ev.map).toLowerCase()}`);
      else if (ev?.t === "start") {
        console.info("[hitac] Hitac enneigée : début");
        broadcastAll(JSON.stringify({ t: "chatMsg", from: "[EVENT]", by: "event", at: Date.now(),
          text: "Le Hitac Givré et ses Minions rôdent sur 4-1 / 4-2 / 4-3 jusqu'au 29/11 23h59 ! Box Strike à la clé." }));
      }
      else if (ev?.t === "end") {
        console.info("[hitac] Hitac enneigée : fin");
        broadcastAll(JSON.stringify({ t: "chatMsg", from: "[EVENT]", by: "event", at: Date.now(),
          text: "Le Hitac Givré a quitté le secteur. Merci à tous d'avoir participé !" }));
      }
    } catch {}
  }
}
setInterval(() => { try { pumpHitacSnowEvent(); } catch {} }, 2000).unref?.();
// --- Audit anticheat périodique (10 s) : signalement seulement. Kick, gel
// et ban sont des actions manuelles de l'admin. Voir ANTICHEAT.js.
const CHEAT_KICK_MESSAGE = "Vous avez triché. La modération étudie actuellement votre cas. Si cela est avéré, vous serez définitivement banni.";
function punishCheater(pid, evidence, manualReason = null) {
  const id = String(pid || "");
  if (!id) return { ok: false };
  let entry = null;
  for (const [, room] of rooms) {
    const e = room.get(id);
    if (e) { entry = e; break; }
  }
  if (!entry) entry = instancePeers.get(id) || null;
  const pseudo = String(entry?.state?.pseudo || "").slice(0, 20) || id;
  const reason = String(manualReason || "Triche détectée automatiquement — dossier en cours d'examen par la modération.").slice(0, 200);
  try {
    if (entry?.ws && entry.ws.readyState === 1) entry.ws.send(JSON.stringify({ t: "cheatKick", reason: CHEAT_KICK_MESSAGE }));
  } catch {}
  try { removeFromAllRooms(id); } catch {}
  try { peerNoGrace.set(id, Date.now()); } catch {}
  const victimWs = entry?.ws || null;
  setTimeout(() => { try { victimWs && victimWs.close(); } catch {} }, 800);
  // Gel du compte (comptes uniquement) : PAS de ban définitif auto.
  if (id.startsWith("u_")) {
    const at = Date.now();
    const ev = evidence && typeof evidence === "object" ? evidence : {};
    for (const k of banKeysFor(id, pseudo)) {
      bans.set(k, { key: k, pseudo, reason, until: null, at, cheatHold: true, evidence: ev });
    }
    saveBans();
  }
  try { console.log(`[multi:anticheat] sanction ${pseudo} (${id}) : ${reason}`); } catch {}
  return { ok: true, pseudo };
}
function runCheatAudit() {
  const now = Date.now();
  const peers = [];
  for (const [, room] of rooms) {
    for (const [pid, e] of room) { if (e && e.state) peers.push([pid, e.state]); }
  }
  for (const [pid, e] of instancePeers) {
    if (e && e.state) peers.push([pid, e.state]);
  }
  for (const [pid, st] of peers) {
    const a = st._audit;
    if (!a || typeof a !== "object") continue;
    const r = acAuditWindow(a, now, Number(st.teleStrike || 0));
    if (!r) continue;
    const rates = r.rates;
    const score = r.score;
    const triggers = [...r.triggers];
    if (!triggers.length) continue;
    a.strikes = Number(a.strikes || 0) + 1;
    a.last = { at: now, triggers: triggers.slice(-6) };
    try { console.log(`[multi:anticheat] audit ${st.pseudo} (${pid}) score ${score} : ${triggers.join(" · ")}`); } catch {}
    // Jamais de sanction automatique (ni kick, ni gel, ni ban) : le dossier
    // remonte dans les suspects du panneau admin, qui seul decide.
    if (score >= AC.AUDIT_PUNISH_SCORE && !a.flagged) {
      a.flagged = {
        at: now, score, strikes: a.strikes,
        kills10s: Math.round(rates.kills), boxes10s: Math.round(rates.boxes),
        dmg10s: Math.round(rates.dmg), triggers: triggers.slice(-6),
      };
      try { console.log(`[multi:anticheat] a examiner ${st.pseudo} (${pid}) score ${score} : aucune sanction automatique`); } catch {}
    }
  }
}
setInterval(() => {
  try { runCheatAudit(); } catch {}
}, AC.AUDIT_WIN_MS);

server.on("upgrade", (request, socket, head) => {
  const url = new URL(request.url || "/ws", "http://localhost");
  if (!url.pathname.startsWith("/ws")) {
    socket.destroy();
    return;
  }
  // Un navigateur ne peut ouvrir le WS que depuis la meme origine. Les
  // clients non navigateur sans Origin restent autorises (outils/admin).
  const origin = String(request.headers.origin || "");
  if (origin) {
    let originHost = "";
    try { originHost = new URL(origin).host; } catch {}
    if (!originHost || originHost !== String(request.headers.host || "")) {
      socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
  }
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
});

// Débit des messages par socket : 250/s en continu, plus une réserve pour la
// file envoyée d'un coup au retour d'une coupure réseau (téléphone : jusqu'à
// 30 s de positions à 20 Hz avant que le client ne déclare la liaison morte).
// Une fenêtre fixe de 250/s coupait la connexion après ~13 s de coupure.
const MESSAGE_RATE = 250, MESSAGE_BURST = 1500;
wss.on("connection", (ws) => {
  ws.lastHeardAt = Date.now();
  let messageRateAt = ws.lastHeardAt;
  let messageTokens = MESSAGE_BURST;
  // Invite par defaut ; le hello authentifie (token compte) et fige
  // l'identite stable `u_<accountId>` (meme id apres refresh/restart).
  let id = `p${nextId++}`;
  let authed = false;
  let accountId = null;
  let mapId = "1-1";
  // Clé de room/simu : la map, sauf la Low (instance du groupe, "low#<n>").
  const rk = () => {
    if (!isRaidMap(mapId)) return mapId;
    if (!state._lowKey || mapOfKey(state._lowKey) !== mapId) {
      state._lowKey = lowInstanceFor(id, mapId);
      try { console.log(`[multi:raid] instance ${id} ${mapId} -> ${state._lowKey} (${lowOwnerOf(id)})`); } catch {}
    }
    return state._lowKey;
  };
  let state = { id, pseudo: "Pilote", shipId: "", x: 0, y: 0, angle: 0, dead: false, hpPct: 1, shPct: 1, atk: false, tx: 0, ty: 0, updatedAt: Date.now(), connectedAt: Date.now(),
    // PvP : PV autoritaires (init depuis la fiche vaisseau, sinon 1/1).
    hpMax: 1, shMax: 0, hp: 1, sh: 0, range: 800, pvpAt: 0, pvpFrom: null, npcAt: 0, npcFrom: null, pvpWin: 0, pvpWinT: 0 };
  roomFor(rk()).set(id, { ws, state });
  allWs.add(ws);
  ws.send(JSON.stringify({ t: "welcome", id, authed: false, run: serverRunId }));

  const correctState = () => {
    const now = Date.now();
    if (now - Number(state._correctionAt || 0) < 500) return;
    state._correctionAt = now;
    // Numero rendu par le client une fois la correction appliquee : les
    // positions parties avant (encore en vol) ne sont plus des violations.
    state._corrSeq = (Number(state._corrSeq) || 0) + 1;
    if (ws.readyState === 1) ws.send(JSON.stringify({ t: "stateCorrection", map: mapId, x: state.x, y: state.y, seq: state._corrSeq }));
  };
  const movementTarget = key => rooms.get(rk())?.get(String(key))?.state || npcSims.get(rk())?.entries?.get(String(key)) || null;
  // Téléportation admin en direct (sans reconnexion) : même arrivée validée
  // qu'un saut stellaire, puis une correction de position que le jeu
  // applique (changement de carte compris). Les positions encore en vol
  // portent l'ancien numéro de correction : ignorées, sans violation.
  const adminMove = (map, x, y) => {
    const now = Date.now();
    if (state.instance === true) return { ok: false, error: "Le joueur est dans une Galaxy Gate." };
    if (state.pvpDead === true || !(state.hp > 0)) return { ok: false, error: "Le joueur est détruit : attends sa réparation." };
    state._arrival = { x, y, until: now + 15000 };
    Object.assign(state, { x, y, vx: 0, vy: 0, moving: false, motionBlocked: false,
      teleportSeq: (Number(state.teleportSeq) || 0) + 1, moveBuck: 0, moveBuckT: now,
      serverMap: map, portalCdUntil: now + 5000, updatedAt: now, _rejPos: null });
    if (map !== mapId) {
      removeFromAllRooms(id);
      if (isRaidMap(map)) state._lowKey = lowInstanceFor(id, map);
      mapId = map;
      roomFor(rk()).set(id, { ws, state });
      ensureNpcSim(rk());
      sendBoxSync(ws, rk());
    }
    state._correctionAt = now;
    state._corrSeq = (Number(state._corrSeq) || 0) + 1;
    if (ws.readyState === 1) ws.send(JSON.stringify({ t: "stateCorrection", map, x, y, seq: state._corrSeq }));
    return { ok: true, map, x, y };
  };
  // L'id change à l'authentification (invité -> u_xxx) : il est relu à la demande.
  adminMovers.set(ws, { id: () => id, move: adminMove, state, faction: () => state._account?.faction });
  const changeMap = (nextMap, instance = false) => {
    if (nextMap === mapId && instance === (state.instance === true)) return true;
    if (!authed || !accountId) return false;
    const now = Date.now();
    if (fortifyActive(state, now)) return false;
    let arrival;
    if (state.instance === true) {
      if (instance || nextMap !== state._instanceReturn?.map) return false;
      arrival = state._instanceReturn;
    } else {
      arrival = mapTransition(serverMaps, state, mapId, nextMap, state._account?.faction, now);
      // Fin du raid Low : retour direct à la base mère de sa firme (X-1),
      // réservé aux participants d'un run terminé. Prioritaire sur le
      // portail : en Hades, le portail de sortie est au centre (là où meurt
      // l'Empereur) et l'arrivée aurait été le portail Hades de la X-1 au
      // lieu de la base où le client se pose.
      if ((!arrival || mapId === "hades") && isRaidMap(mapId) && !instance && !(state.pvpDead === true || state.hp <= 0)
        && nextMap === respawnMap(state._account?.faction, mapId) && raidCtrl(mapId)?.homeOpen(rk(), id)) {
        arrival = baseArrival(serverMaps, nextMap, state._account?.faction);
      }
      // Reprise d'une instance sauvegardée : son économie reste locale.
      const savedMap = state._account?.hangars?.find(h => h?.active)?.lastMap;
      const eternalRun = ETERNAL_INFINITE_MODE && nextMap === "eternal"
        && state._account?.eternalGate?.deployed === true
        && state._account?.eternalGate?.inRun === true;
      if (!arrival && !state._joined && instance
        && ((String(savedMap).toLowerCase() === nextMap
          && ["alpha", "beta", "gamma", "eternal", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened"].includes(nextMap))
          || eternalRun)) arrival = { instance: true };
    }
    if (!arrival || instance !== (arrival.instance === true)) return false;
    if (instance) {
      const home = respawnMap(state._account?.faction, nextMap);
      state._instanceReturn = { map: home, ...baseArrival(serverMaps, home, state._account?.faction) };
    } else {
      state._arrival = { ...arrival, until: now + 15000 };
      state.x = arrival.x;
      state.y = arrival.y;
    }
    state.serverMap = nextMap;
    // ZNA instantanée côté arrivée (miroir du jeu) : les coups reçus ou
    // donnés dans l'ancienne map ne retardent plus la protection du portail.
    state._znaNpcHitAt = 0;
    state._znaPlayerHitAt = 0;
    state._znaAttackAt = 0;
    state._znaPortalAt = 0;
    state._znaArrivalGraceUntil = now + 1500;
    state.portalCdUntil = now + 1000; // anti double saut (1 s), le jeu applique le même délai
    return true;
  };

  ws.on("message", (raw) => {
    if (authed && accountSockets.get(id) !== ws) return;
    const rateNow = Date.now();
    messageTokens = Math.min(MESSAGE_BURST, messageTokens + Math.max(0, rateNow - messageRateAt) * MESSAGE_RATE / 1000);
    messageRateAt = rateNow;
    if (--messageTokens < 0) {
      try { ws.close(1008, "Message rate exceeded"); } catch {}
      return;
    }
    let msg = null;
    try { msg = JSON.parse(String(raw)); } catch { return; }
    if (!msg || typeof msg !== "object") return;
    ws.lastHeardAt = rateNow;
    // La pause est appliquee aussi par le serveur, meme si le DOM est retire.
    if (state._clockGuard?.blocked && ["pos", "map", "box", "hit", "pvpHit", "pvpPetHit", "stationHit", "skillUse", "shot", "rshot", "pvpLoot", "pvpLootTake"].includes(msg.t)) {
      stopRejectedMotion(state);
      if (msg.t === "pos" || msg.t === "map") correctState();
      if (msg.t === "skillUse" && ["iem", "ish", "smb"].includes(String(msg.skill || "").toLowerCase())) noteExtraDrop(state, String(msg.skill).toLowerCase(), "garde d'horloge bloquée");
      return;
    }
    // Box Strike personnelle ramassée : jeton vérifié (propriétaire, map,
    // distance, validité), puis module tiré et donné par le serveur.
    if (msg.t === "strikeClaim") {
      try {
        if (!authed || !accountId) return;
        const token = String(msg.token || "").slice(0, 48);
        const p = pendingStrikes.get(token);
        if (!p || p.pid !== String(id)) return;
        if (Date.now() > Number(p.exp)) { pendingStrikes.delete(token); saveStrikeBoxes(); return; }
        if (String(mapId || "").toLowerCase() !== p.map) return;
        const shipDist = state._posOk === true ? Math.hypot(Number(state.x) - p.x, Number(state.y) - p.y) : Infinity;
        const petDist = state.peta === 1 ? Math.hypot(Number(state.petx ?? state.x) - p.x, Number(state.pety ?? state.y) - p.y) : Infinity;
        if (Math.min(shipDist, petDist) > 700) return;
        pendingStrikes.delete(token);
        saveStrikeBoxes();
        let mod = null;
        try {
          if (Math.random() < Number(p.chance || 0)) {
            const res = grantSundayModule(String(accountId), rollStrikeBoxRarity(p.type));
            if (res && res.ok && res.module) mod = res.module;
          }
        } catch {}
        let bonus = null;
        if (!mod) {
          try {
            const c = rollStrikeConsolation();
            const res = grantStrikeConsolation(String(accountId), c.kind, c.qty);
            if (res && res.ok) bonus = c;
          } catch {}
        }
        try {
          ws.send(JSON.stringify({ t: "sundayModule", src: "strike", map: p.map, uid: token, seq: 0,
            win: !!(mod || bonus), prize: mod ? "module" : bonus ? "bonus" : null, rarity: mod ? mod.rarity : null,
            module: mod ? sanitizeSundayModule(mod) : null, ticketQty: 0, ammoQty: 0,
            bonusKind: bonus ? bonus.kind : null, bonusQty: bonus ? bonus.qty : 0 }));
        } catch {}
      } catch {}
      return;
    }
    // Box Strike : le client les redemande après chaque chargement de map
    // (respawn sur la même map, switch interne) qui vide ses box locales.
    if (msg.t === "strikeSyncReq") {
      try {
        if (!authed || state.instance === true) return;
        const now = Date.now();
        if (now - Number(state._strikeSyncAt || 0) < 1000) return;
        state._strikeSyncAt = now;
        sendStrikeSync(ws, String(id), String(mapId || "").toLowerCase());
      } catch {}
      return;
    }
    if (msg.t === "boxSyncReq") {
      // Resync explicite (le client a perdu la sync initiale : refresh,
      // purge, paquet perdu). Throttle anti-spam par connexion.
      try {
        if (state.instance === true) return;
        const now = Date.now();
        if (now - Number(state._boxSyncAt || 0) < 2000) return;
        state._boxSyncAt = now;
        sendBoxSync(ws, rk());
      } catch {}
      return;
    }
    if (msg.t === "box") {
      // Box ambiantes entierement autoritaires : le serveur genere, valide la
      // distance, tranche le premier collecteur et programme le respawn.
      try {
        const room = rooms.get(rk());
        if (!room || !room.has(id)) return;
        if (msg.op === "collect" && typeof msg.uid === "string") {
          const uid = msg.uid.slice(0, 64);
          const set = boxRooms.get(rk());
          const box = set?.get(uid) || null;
          const shipDist = box && state._posOk === true ? Math.hypot(Number(state.x) - box.x, Number(state.y) - box.y) : Infinity;
          const petDist = box && state.peta === 1 ? Math.hypot(Number(state.petx ?? state.x) - box.x, Number(state.pety ?? state.y) - box.y) : Infinity;
          let accepted = !!box && Math.min(shipDist, petDist) <= 260;
          // Booty box : 1 clé de sa couleur consommée, sinon elle reste.
          const bootyKey = accepted ? bootyKeyForBox(box.type) : null;
          if (bootyKey) {
            const paid = authed && accountId ? consumeBootyKey(accountId, bootyKey) : { ok: false, stock: 0 };
            sendExtraStock(ws, `booty:${bootyKey}`, paid);
            if (!paid.ok) accepted = false;
          }
          accepted = accepted && set.delete(uid);
          // Booty box : le serveur tire le lot (le client l'affiche) et donne
          // lui-même les mines / extras (stock serveur).
          let bootyLot = null, bootyGrant = null;
          if (accepted && bootyKey) {
            try {
              const list = (COLLECTABLE_TYPES[box.type]?.exclusiveRewards || []);
              const total = list.reduce((sum, e) => sum + (Number(e?.weight) > 0 ? Number(e.weight) : 0), 0);
              let roll = Math.random() * total;
              for (let i = 0; i < list.length; i++) {
                const w = Number(list[i]?.weight) > 0 ? Number(list[i].weight) : 0;
                if (!w) continue;
                bootyLot = i;
                roll -= w;
                if (roll <= 0) break;
              }
              const lotReward = bootyLot != null ? list[bootyLot]?.reward : null;
              const range = lotReward?.randomStock;
              if (lotReward?.serverSpecial) {
                const res = authed && accountId ? grantBootySpecial(accountId, String(lotReward.serverSpecial)) : { ok: false };
                if (res.ok) bootyGrant = { store: "special", kind: res.kind, key: res.key, name: res.name, qty: 1,
                  stock: Number(res.stock) || 0, until: Number(res.until) || 0, hours: Number(res.hours) || 0, drone: res.drone || undefined };
              } else if (lotReward?.serverItem && Array.isArray(lotReward.qty)) {
                const lo = Math.max(1, Math.floor(Number(lotReward.qty[0]) || 1)), hi = Math.max(lo, Math.floor(Number(lotReward.qty[1]) || lo));
                const qty = lo + Math.floor(Math.random() * (hi - lo + 1));
                const itemId = String(lotReward.serverItem);
                const res = authed && accountId ? grantBootyStock(accountId, "item", itemId, qty) : { ok: false, stock: 0 };
                bootyGrant = { store: "item", key: itemId, qty: res.ok ? qty : 0, stock: Math.max(0, Number(res.stock) || 0) };
              } else if (Array.isArray(range)) {
                const pool = [...Object.keys(MINE_TYPES).map((k) => ["mines", k]), ...Object.keys(EXTRA_TYPES).map((k) => ["extras", k])];
                const [store, key] = pool[Math.floor(Math.random() * pool.length)];
                const lo = Math.max(1, Math.floor(Number(range[0]) || 1)), hi = Math.max(lo, Math.floor(Number(range[1]) || lo));
                const qty = lo + Math.floor(Math.random() * (hi - lo + 1));
                const res = authed && accountId ? grantBootyStock(accountId, store, key, qty) : { ok: false, stock: 0 };
                bootyGrant = { store, key, qty: res.ok ? qty : 0, stock: Math.max(0, Number(res.stock) || 0) };
              }
            } catch {}
          }
          if (accepted) {
            try { acRecordCollection(audOf(state), state._combat); } catch {}
            broadcastRoom(room, JSON.stringify({ t: "box", op: "collect", uid }), id);
            const cfg = COLLECTABLE_TYPES[box.type] || {};
            const delayMs = Math.max(250, Math.floor((Number(cfg.respawnDelaySec ?? 60) || 0) * 1000));
            if (!boxRespawns.has(rk())) boxRespawns.set(rk(), []);
            boxRespawns.get(rk()).push({ uid, type: box.type, at: Date.now() + delayMs });
          }
          // Le demandeur ne touche la recompense qu'apres cette confirmation.
          try { ws.send(JSON.stringify({ t: "box", op: "claim", uid, ok: accepted, box: !accepted && box ? { uid, type: box.type, x: box.x, y: box.y } : undefined, lot: bootyLot ?? undefined, grant: bootyGrant ?? undefined })); } catch {}
          return;
        }
      } catch {}
      return;
    }
    // GG Hades, fin de phase : portail de gauche (continuer) → retour au sas.
    // Vérifié côté serveur (entracte, joueur vivant au portail).
    if (msg.t === "hadesContinue") {
      try {
        if (mapOfKey(rk()) !== "hades") return;
        const spot = hadesRaidContinueSpot(rk(), state, id);
        if (!spot) return;
        const now = Date.now();
        // Rayon d'arrivée serré : le portail de gauche n'est qu'à 450 du
        // centre du sas. Avec le rayon par défaut (650), une position encore
        // en vol (prise au portail, avant la correction) passait pour
        // l'arrivée, puis la vraie position au sas était refusée et le
        // joueur renvoyé au portail de gauche.
        state._arrival = { x: spot.x, y: spot.y, until: now + 15000, radius: 200 };
        // Masqué des autres pendant la bascule (hj) : il disparaît au
        // portail puis réapparaît directement à l'arrivée, sans glissade.
        state._hadesJumpHideUntil = now + 1500;
        Object.assign(state, { x: spot.x, y: spot.y, vx: 0, vy: 0, moving: false, motionBlocked: false,
          teleportSeq: (Number(state.teleportSeq) || 0) + 1, moveBuck: 0, moveBuckT: now, updatedAt: now, _rejPos: null });
        state._correctionAt = now;
        state._corrSeq = (Number(state._corrSeq) || 0) + 1;
        if (ws.readyState === 1) ws.send(JSON.stringify({ t: "stateCorrection", map: mapId, x: spot.x, y: spot.y, seq: state._corrSeq }));
      } catch {}
      return;
    }
    // Demande d'ami envoyée (HTTP) : notification live au destinataire
    // connecté. Vérifiée en base (anti-usurpation : la demande doit exister).
    if (msg.t === "friendPing") {
      try {
        if (!authed || !accountId) return;
        const now = Date.now();
        if (now - Number(friendPingLast.get(id) || 0) < 1000) return;
        friendPingLast.set(id, now);
        const target = String(msg.to || "").trim().slice(0, 20);
        if (!target) return;
        const who = findUserByPseudo(target);
        if (!who || !hasFriendRequest(accountId, who.id)) return;
        const peer = findPeerByPseudo(who.pseudo);
        if (peer) sendToPeer(peer.id, { t: "friendRequest", from: id, fromPseudo: String(state.pseudo || "Pilote").slice(0, 20), at: now });
        try { if (ws.readyState === 1) ws.send(JSON.stringify({ t: "friendPingAck", to: who.pseudo })); } catch {}
      } catch {}
      return;
    }
    // Réponse à une demande (HTTP accept/decline) : l'autre rafraîchit.
    if (msg.t === "friendResponded") {
      try {
        if (!authed || !accountId) return;
        const target = String(msg.to || "").trim().slice(0, 20);
        if (!target) return;
        const peer = findPeerByPseudo(target);
        if (peer) sendToPeer(peer.id, { t: "friendsChanged" });
      } catch {}
      return;
    }
    // Clan : tchat réservé aux membres (rooms + instances, comme le
    // tchat global). 1 message / 500 ms, 200 caractères.
    if (msg.t === "clanChat") {
      try {
        if (!authed || !accountId) return;
        const now = Date.now();
        if (now - Number(clanChatLast.get(id) || 0) < 500) return;
        const text = String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
        if (!text) return;
        const tag = refreshClanTag(state, accountId);
        if (!tag) return;
        clanChatLast.set(id, now);
        broadcastToClan(tag, { t: "clanMsg", from: id, fromPseudo: String(state.pseudo || "Pilote").slice(0, 20), tag, text, at: now });
      } catch {}
      return;
    }
    // Clan : après une mutation HTTP (invite, accept, kick, leave, rang),
    // le client prévient les membres connectés (rechargent via /api).
    if (msg.t === "clanNotify") {
      try {
        if (!authed || !accountId) return;
        const now = Date.now();
        if (now - Number(clanChatLast.get(`${id}:notify`) || 0) < 500) return;
        clanChatLast.set(`${id}:notify`, now);
        const tag = refreshClanTag(state, accountId);
        try {
          if (ws.readyState === 1) ws.send(JSON.stringify({ t: "clanTag", tag: String(tag || "") }));
        } catch {}
        if (tag) broadcastToClan(tag, { t: "clanChanged", tag }, id);
        const target = String(msg.to || "").trim().slice(0, 20);
        if (target) {
          const peer = findPeerByPseudo(target);
          if (peer && String(peer.id) !== String(id)) sendToPeer(peer.id, { t: "clanChanged", tag: String(tag || "") });
        }
      } catch {}
      return;
    }
    // Clan : resync du tag en mémoire (après accept/kick/leave).
    if (msg.t === "clanRefresh") {
      try {
        if (!authed || !accountId) return;
        const tag = refreshClanTag(state, accountId);
        try {
          if (ws.readyState === 1) ws.send(JSON.stringify({ t: "clanTag", tag: String(tag || "") }));
        } catch {}
      } catch {}
      return;
    }
    // Diplomatie : après une mutation HTTP, prévient les deux clans
    // (rechargent relations + roster via /api) + annonce système.
    if (msg.t === "diploNotify") {
      try {
        if (!authed || !accountId) return;
        const now = Date.now();
        if (now - Number(clanChatLast.get(`${id}:diplo`) || 0) < 500) return;
        clanChatLast.set(`${id}:diplo`, now);
        const tag = refreshClanTag(state, accountId);
        try {
          if (ws.readyState === 1) ws.send(JSON.stringify({ t: "clanTag", tag: String(tag || "") }));
        } catch {}
        const other = cleanClanTag(msg.tag);
        const text = String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
        if (tag) {
          broadcastToClan(tag, { t: "clanChanged", tag });
          if (text) broadcastToClan(tag, { t: "clanMsg", from: "", fromPseudo: "[Diplomatie]", tag, text, at: now });
        }
        if (other && clanTagKey(other) !== clanTagKey(tag)) {
          broadcastToClan(other, { t: "clanChanged", tag: other });
          if (text) broadcastToClan(other, { t: "clanMsg", from: "", fromPseudo: "[Diplomatie]", tag: other, text, at: now });
        }
      } catch {}
      return;
    }
    // Groupes + murmures : messages dirigés cross-map (rooms + instances).
    if (msg.t === "groupCreate" || msg.t === "groupInvite" || msg.t === "groupAccept" || msg.t === "groupDecline"
      || msg.t === "groupLeave" || msg.t === "groupKick" || msg.t === "groupChat" || msg.t === "groupSync"
      || msg.t === "groupInviteLock" || msg.t === "groupRally" || msg.t === "whisper") {
      try {
        handleSocialMessage({
          id, state, authed,
          send: (obj) => { try { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); } catch {} },
          sendTo: (pid, obj) => sendToPeer(pid, obj),
          findByPseudo: (pseudo) => findPeerByPseudo(pseudo),
          describe: (pid) => describePeer(pid),
          // Blocage : le destinataire a bloqué l'émetteur (pids u_<id>).
          blocked: (toPid, fromPid) => isBlockedBy(String(toPid).replace(/^u_/, ""), String(fromPid).replace(/^u_/, "")),
        }, msg);
      } catch {}
      return;
    }
    // Le joueur protégé par le bouclier de redémarrage qui attaque le perd.
    if (state._rshOn === true && (msg.t === "hit" || msg.t === "pvpHit" || msg.t === "pvpPetHit" || msg.t === "stationHit")) {
      endRestartShield(state, Date.now());
    }
    if (msg.t === "hit") {
      // Degats sur NPC partage : le serveur tranche (HP, mort, killer).
      try {
        if (!authed || !accountId) return;
        const shooter = rooms.get(rk())?.get(id)?.state;
        if (!shooter || shooter.pvpDead === true || !(Number(shooter.hp) > 0)) return;
        if (msg.ability === "ability_hyperion_qa") {
          const sim = npcSims.get(rk());
          if (hyperionSafeBlocked(shooter, sim?.entries?.get(String(msg.uid)), sim, false)) return;
        }
        const now = Date.now();
        const profile = refreshCombatProfile(shooter, accountId, mapId);
        // Hits d'exécution d'aptitude (one-shots) : droit frais vérifié
        // (fenêtre CHS consommée, ou aura active) -> contourne l'enveloppe
        // du profil, marqué execOk pour la simu (plafond relevé). Seaux
        // anticheat conservés. Sinon validation standard.
        const simTarget = npcSims.get(rk())?.entries?.get(String(msg.uid));
        if (msg.ability && hyperionSafeBlocked(shooter, simTarget, npcSims.get(rk()), false)) return;
        // Incarnation visée (seq) : validateCombatHit reconstruit le message,
        // on la rattache pour que la simu ignore les impacts sur un NPC respawné.
        const hitSeq = Math.floor(Number(msg.seq) || 0);
        const rawCrit = typeof msg.crit === "boolean" ? msg.crit : undefined;
        msg = validateCombatHit(profile, msg, shooter, now, simTarget);
        if (!msg) return;
        if (hitSeq > 0) msg = { ...msg, seq: hitSeq };
        // Critique tiré par le jeu (lasers hors aptitude) : contrôlé par la
        // simu NPC (jetons selon les chances du profil).
        if (typeof rawCrit === "boolean" && !msg.ability && !msg.rocket && msg.kind !== "sab") msg = { ...msg, crit: rawCrit };
        broadcastChargedShot(rooms.get(rk()), shooter, msg, now);
        msg.unlimitedRange = unlimitedAbilityRange(msg.ability);
        try {
          const dd = casterDebuffOn(shooter, msg.uid, now);
          if (dd.weaken > 0) msg.weaken = Math.max(Number(msg.weaken) || 0, dd.weaken);
          let penBonus = dd.penBonus;
          for (const { state: caster } of rooms.get(rk())?.values() || []) {
            penBonus = Math.max(penBonus, casterDebuffOn(caster, msg.uid, now).penBonus);
          }
          if (penBonus > 0) msg.pen = Math.max(0, Math.min(1, (Number(msg.pen) || 0) + penBonus));
          if (dd.dmgMult > 1 && Number(msg.dmg) > 0) msg.dmg = Number(msg.dmg) * dd.dmgMult;
        } catch {}
        // Anti-rafale : seaux par attaquant (horloge serveur). Rafales AoE
        // légitimes OK, spam Cheat Engine étouffé (mitigation + log).
        // Dégâts nuls (spam de freeze/ralentissement) : coût x5.
        // One-shot vérifié serveur (execOk) : montant calculé par le serveur
        // sur la vie de la cible, hors budget de dégâts (sinon un gros NPC
        // comme l'Ultra Mindfire était refusé et compté comme rafale).
        const hitDmg = msg.execOk === true ? 0 : Math.max(0, Number(msg.dmg) || 0) * profile.critMult * 1.05 * 1.25;
        const hitCost = msg.execOk === true || hitDmg > 0 ? 1 : 5;
        if (!acBucket(shooter, "HitN", now, AC_HIT_CAP, AC_HIT_REFILL, hitCost)
          || !acBucket(shooter, "HitD", now, AC_DMG_CAP, AC_DMG_REFILL, hitDmg)) {
          acRecordViolation(shooter, "combat", now, { reason: "Rafale d'impacts NPC depassant le budget" });
          if (acStrike(shooter, "hitStrike")) {
            try { console.log(`[multi:anticheat] rafale degats ${shooter.pseudo} (${mapId})`); } catch {}
          }
          return;
        }
        const sim = npcSims.get(rk());
        if (sim && typeof sim.applyHit === "function") {
          syncDisruptorEffects(rooms.get(rk()), sim, now);
          if (laserDisrupted(shooter, msg, now)) return;
          const appliedHit = Number(sim.applyHit(id, msg)) || 0;
          // ZNA : attaquer un NPC retire la protection 5 s (parité client).
          shooter._znaAttackAt = now;
          if (appliedHit > 0) { recordAbilityDamageDealt(shooter, appliedHit, now); try { audOf(shooter).dmg += appliedHit; } catch {} }
          if (msg.kind !== "sab" && !msg.rocket && !msg.ability && msg.pet !== true) {
            applyEnergyLeech(shooter, appliedHit, now,
              event => emitAbilityEvent(rooms.get(rk()), event), sim.entries?.get(String(msg.uid)));
          }
          // Diagnostic multi (console serveur) : hits recus par map.
          hitStats.count++;
          hitStats.byMap.set(mapId, (hitStats.byMap.get(mapId) || 0) + 1);
        }
      } catch {}
      return;
    }
    if (msg.t === "clockReport") {
      // Declaration du client : pause reversible, aucun score ni gel de compte.
      const now = Date.now();
      if (!authed || !accountId || !acBucket(state, "ClockReport", now, 1, 0.25, 1)) return;
      const requested = Number(msg.requestedSeconds), elapsed = Number(msg.serverSeconds);
      const guard = updateClockGuard(state, requested, elapsed, now);
      if (!guard) return;
      if (requested > elapsed * 3) {
        acRecordViolation(state, "clock", now, { reason: "Horloge acceleree signalee par le client",
          scale: Math.min(1000, requested / elapsed), declared: true });
      }
      if (guard.blocked) stopRejectedMotion(state);
      try { ws.send(JSON.stringify({ t: "speedGuard", ...guard })); } catch {}
      return;
    }
    if (msg.t === "extraUse") {
      // Activation du CL04K-XL (le serveur décompte, puis accepte cloakCpu).
      try {
        if (!authed || !accountId) return;
        const key = String(msg.key || "");
        // Galaxy Gate (instance perso) : pas de skillUse partagé, mais
        // l'IEM / ISH / SMB utilisée consomme quand même son unité.
        if ((key === "iem" || key === "ish" || key === "smb") && state.instance === true) {
          const nowI = Date.now();
          const cdKeyI = key === "iem" ? "iemCdUntil" : key === "ish" ? "ishCdUntil" : "smbCdUntil";
          if (nowI < Number(state[cdKeyI] || 0) - 1000) return;
          const res = consumeExtra(accountId, key);
          if (res.ok) state[cdKeyI] = nowI + 30_000;
          sendExtraStock(ws, key, res);
          return;
        }
        // Tech utilisée en Galaxy Gate (effet local, pas de skillUse).
        if (key.startsWith("tech:") && state.instance === true) {
          const skillT = key.slice(5);
          const techKey = techKeyForSkill(skillT);
          if (!techKey) return;
          sendExtraStock(ws, `tech:${techKey}`, consumeTech(accountId, techKey));
          return;
        }
        if (key !== "cloak") return;
        if (cpuCloakPaid.has(String(accountId))) { sendExtraStock(ws, key, { ok: true, stock: Number(state._account?.extras?.cloak) || 0 }); return; }
        if (NO_CLOAK_MAPS.has(String(mapId || "").toLowerCase())) return;
        const res = consumeExtra(accountId, key);
        if (res.ok) cpuCloakPaid.add(String(accountId));
        sendExtraStock(ws, key, res);
      } catch {}
      return;
    }
    if (msg.t === "skillUse") {
      try {
        const extraSkill = ["iem", "ish", "smb"].includes(String(msg.skill || "").toLowerCase()) ? String(msg.skill).toLowerCase() : "";
        if (!authed || !accountId || state.instance === true) {
          if (extraSkill) noteExtraDrop(state, extraSkill, !authed || !accountId ? "non authentifié" : "état instance");
          return;
        }
        const room = rooms.get(rk());
        if (!room || !room.has(id)) {
          if (extraSkill) noteExtraDrop(state, extraSkill, `hors room (${typeof mapId === "string" ? mapId : typeof mapId})`);
          return;
        }
        const skill = String(msg.skill || "").toLowerCase();
        if (skill === "ability_paladin_last-stand") return; // Déclenchement dans le calcul des dégâts, jamais au clic.
        // Les annulations restent permises ; toutes les activations sont bloquées.
        // Refus explicite (pas silencieux) : le client annule son effet local
        // au lieu d'afficher une aptitude qui ne convertira rien côté serveur.
        if (Date.now() < Number(state._jamUntil || 0) && msg.enabled !== false && msg.phase !== "unlink") {
          try {
            if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill }));
          } catch {}
          if (extraSkill) noteExtraDrop(state, extraSkill, "brouillé (jam)");
          return;
        }
        if (skill === "ability_tempest_volt-backup") {
          const now = Date.now();
          refreshCombatProfile(state, accountId, mapId);
          if (!triggerTempestBackup(state, room, now, true)) state._tempestBackupRequestedUntil = now + 2000;
          return;
        }
        if (msg.phase === "unlink") {
          breakRepairLink(state, skill, room, id, Date.now());
          return;
        }
        // Tech Battle Repair Bot (10k HP/s pendant 15 s) / Battle Repair
        // Bot 2 (30k HP/s pendant 10 s) : HoT serveur (ticks +X via le canal
        // heal, visibles par soi et les verrouilleurs). Conditions : vivant,
        // pas déjà au max de coque. Recharge 300 s chacune. L'aura déborde
        // de 999 ms pour couvrir le tick de la dernière seconde.
        if (skill === "ability_tech_battle_repair" || skill === "ability_tech_battle_repair_2") {
          const now = Date.now();
          const deny = (cooldown) => {
            if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill,
              cooldown: Math.max(0, Number(cooldown) || 0) }));
          };
          if (state.pvpDead === true || !(Number(state.hp) > 0)) { deny(0); return; }
          const cds = (state._techCds && typeof state._techCds === "object") ? state._techCds : (state._techCds = {});
          if (now < Number(cds[skill] || 0)) { deny((Number(cds[skill]) - now) / 1000); return; }
          const hpMax = Math.max(0, Number(state.hpMax) || 0);
          if (!(hpMax > 0) || !(Number(state.hp) < hpMax)) { deny(0); return; }
if (!payTechUse(ws, accountId, skill)) return;
          const durSec = skill === "ability_tech_battle_repair_2" ? 10 : 15;
          if (!state._abilityFx || typeof state._abilityFx !== "object") state._abilityFx = {};
          state._abilityFx[skill] = { from: now, until: now + durSec * 1000 + 999, x: 0, y: 0, target: "" };
          cds[skill] = now + 300_000;
          return;
        }
        // Tech Shield Backup (150k) / Shield Backup 2 (300k) : restauration
        // instantanée, +X visible par soi et les verrouilleurs (canal heal).
        // Conditions : générateur de bouclier équipé, pas déjà au max.
        // Recharge 300 s chacune (une tech n'en verrouille plus une autre).
        if (skill === "ability_tech_shield_backup" || skill === "ability_tech_shield_backup_2") {
          const now = Date.now();
          const deny = (cooldown) => {
            if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill,
              cooldown: Math.max(0, Number(cooldown) || 0) }));
          };
          if (state.pvpDead === true || !(Number(state.hp) > 0)) { deny(0); return; }
          const cds = (state._techCds && typeof state._techCds === "object") ? state._techCds : (state._techCds = {});
          if (now < Number(cds[skill] || 0)) { deny((Number(cds[skill]) - now) / 1000); return; }
          const shMax = Math.max(0, Number(state.shMax) || 0);
          const sh = Math.max(0, Number(state.sh) || 0);
          if (!(shMax > 0)) { deny(0); return; }
          if (!(sh < shMax)) { deny(0); return; }
          const cap = skill === "ability_tech_shield_backup_2" ? 300_000 : 150_000;
          const amount = Math.max(0, Math.min(cap, shMax - sh));
          if (!(amount > 0)) { deny(0); return; }
          if (!payTechUse(ws, accountId, skill)) return;
          state.sh = Math.min(shMax, sh + amount);
          cds[skill] = now + 300_000;
          emitAbilityEvent(room, { t: "skillFx", skill, phase: "heal", by: id, target: id,
            amount: Math.round(amount), shield: true, at: now, until: now });
          return;
        }
        // Tech Energy Leech : vol de vie 10 % pendant 30 min, CD 900 s
        // (spécifique, pas 300 s comme les autres). Aura serveur + boucle
        // LIFE_STEAL visible par tous (skillFx). Le soin est crédité à
        // chaque dégât infligé (NPC + joueurs, JPC compris).
        if (skill === "ability_tech_energy_leech" && msg.phase === "fire") {
          const now = Date.now();
          if (!state._abilityFx || typeof state._abilityFx !== "object") state._abilityFx = {};
          const auraUntil = Number(state._abilityFx[skill]?.until) || 0;
          const deny = (cooldown) => {
            try { console.log(`[leech] deny ${state.pseudo || id} hp=${state.hp} auraUntil=${auraUntil} now=${now}`); } catch {}
            if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill,
              cooldown: Math.max(0, Number(cooldown) || 0) }));
          };
          if (state.pvpDead === true || !(Number(state.hp) > 0)) { deny(0); return; }
          if (now < auraUntil) {
            // Une reconnexion peut répéter l'activation locale persistée.
            // Garde l'aura et renvoie son horloge au lieu de l'annuler.
            try {
              broadcastRoom(room, JSON.stringify({ t: "skillFx", skill, by: id,
                at: Number(state._abilityFx[skill]?.from) || now, until: auraUntil }));
            } catch {}
            return;
          }
          if (auraUntil > 0 && now < auraUntil + 900000) { deny((auraUntil + 900000 - now) / 1000); return; }
          if (!payTechUse(ws, accountId, skill)) return;
          state._abilityFx[skill] = { from: now, until: now + 1800000, x: 0, y: 0, target: "" };
          try { console.log(`[leech] fire ${state.pseudo || id} aura jusqu=${new Date(now + 1800000).toISOString()}`); } catch {}
          try {
            broadcastRoom(room, JSON.stringify({ t: "skillFx", skill, by: id,
              at: now, until: now + 1800000 }));
          } catch {}
          return;
        }
        if (msg.phase === "heal") {
          relayAbilityHealFx(state, skill, msg, room, id, Date.now());
          return;
        }
        if (skill === "ability_tech_speed_burst") {
          // Tech Speed Burst : 900 pendant 2 s, recharge 300 s individuelle.
          // Aura afx (code 83, flammes visibles par tous) + effet _moveEffects
          // flat:900 (même plafond côté anticheat que le client).
          const now = Date.now();
          const profile = refreshCombatProfile(state, accountId, mapId);
          const deny = (cooldown) => {
            if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill,
              cooldown: Math.max(0, Number(cooldown) || 0) }));
          };
          if (state.pvpDead === true || !(Number(state.hp) > 0)) { deny(0); return; }
          const cds = (state._techCds && typeof state._techCds === "object") ? state._techCds : (state._techCds = {});
          if (now < Number(cds["ability_tech_speed_burst"] || 0)) {
            deny((Number(cds["ability_tech_speed_burst"]) - now) / 1000);
            return;
          }
          if (!payTechUse(ws, accountId, skill)) return;
          cds["ability_tech_speed_burst"] = now + 300_000;
          const from = now, until = now + 2000;
          if (!state._abilityFx || typeof state._abilityFx !== "object") state._abilityFx = {};
          state._abilityFx["ability_tech_speed_burst"] = { from, until, x: 0, y: 0, target: "" };
          const map = state._moveEffects && typeof state._moveEffects === "object" ? state._moveEffects : (state._moveEffects = {});
          map["ability_tech_speed_burst"] = { from, until, flat: 900, shipId: profile.shipId, hangarId: profile.hangarId, config: profile.config };
          state.moveSpeed = movementSpeed(state, profile, now);
          state.vmax = state.moveSpeed;
          return;
        }
        // Tech Chain Impulse (phase fire = prochain tir consommé) : 30k
        // dégâts à tous les ennemis (NPC + joueurs) dans 700 autour du
        // lanceur, éclair identique pour tous (skillFx chain). Pas de
        // ralentissement (c'est Frost Field). Recharge 300 s, posée au tir.
        if (skill === "ability_tech_chain_impulse" && msg.phase === "fire") {
          const now = Date.now();
          const sim = npcSims.get(rk());
          const profile = refreshCombatProfile(state, accountId, mapId);
          const deny = (cooldown) => {
            if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill,
              cooldown: Math.max(0, Number(cooldown) || 0) }));
          };
          if (state.pvpDead === true || !(Number(state.hp) > 0)) { deny(0); return; }
          const cds = (state._techCds && typeof state._techCds === "object") ? state._techCds : (state._techCds = {});
          if (now < Number(cds[skill] || 0)) { deny((Number(cds[skill]) - now) / 1000); return; }
          if (!payTechUse(ws, accountId, skill)) return;
          const seen = new Set([String(id)]);
          const hits = [];
          const inRange = (x, y) => {
            const dx = Number(x) - Number(state.x), dy = Number(y) - Number(state.y);
            return dx * dx + dy * dy <= 400 * 400;
          };
          if (sim && typeof sim.entries?.[Symbol.iterator] === "function") {
            for (const [uid, npc] of sim.entries) {
              if (hits.length >= 12) break;
              if (!npc || npc.dead === true || !(Number(npc.hp) > 0)) continue;
              const vid = String(uid);
              if (seen.has(vid) || !inRange(npc.x, npc.y)) continue;
              seen.add(vid);
              try {
                const damage = sim.applyHit(String(id), { uid: vid, dmg: 30000, pen: 0, critChance: 0, critMult: 1, variance: 0 });
              } catch {}
              hits.push({ id: vid, x: Math.round(Number(npc.x)), y: Math.round(Number(npc.y)) });
            }
          }
          for (const [pid, pentry] of room) {
            if (hits.length >= 12) break;
            if (pid === id || seen.has(String(pid))) continue;
            const s = pentry?.state;
            if (!s || s.pvpDead === true || !(Number(s.hp) > 0)) continue;
            if (s.safe === true) continue;
            if (s.firm && state.firm && String(s.firm) === String(state.firm)) continue;
            if (!inRange(s.x, s.y)) continue;
            seen.add(String(pid));
            try {
              const result = applyServerAbilityDamage(room, sim, s, 30000, 0, now, id, profile, 0);
            } catch {}
            hits.push({ id: String(pid), x: Math.round(Number(s.x)), y: Math.round(Number(s.y)) });
          }
          cds[skill] = now + 300_000;
          if (hits.length) {
            try {
              broadcastRoom(room, JSON.stringify({ t: "skillFx", skill, by: id, chain: hits,
                at: now, until: now + Math.min(1500, 200 + hits.length * 120) }));
            } catch {}
          }
          return;
        }
        // Tech Frost Field (phase fire = prochain tir consommé) : -50 % de
        // vitesse pendant 2 s aux ennemis (NPC + joueurs) dans 700 autour du
        // lanceur + halo cyan clair de 700 visible par tous (skillFx, halo
        // dessiné 2 s). Recharge 300 s, posée au tir.
        if (skill === "ability_tech_frost_field" && msg.phase === "fire") {
          const now = Date.now();
          const sim = npcSims.get(rk());
          const deny = (cooldown) => {
            if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill,
              cooldown: Math.max(0, Number(cooldown) || 0) }));
          };
          if (state.pvpDead === true || !(Number(state.hp) > 0)) { deny(0); return; }
          const cds = (state._techCds && typeof state._techCds === "object") ? state._techCds : (state._techCds = {});
          if (now < Number(cds[skill] || 0)) { deny((Number(cds[skill]) - now) / 1000); return; }
          if (!payTechUse(ws, accountId, skill)) return;
          const seen = new Set([String(id)]);
          let count = 0;
          const inRange = (x, y) => {
            const dx = Number(x) - Number(state.x), dy = Number(y) - Number(state.y);
            return dx * dx + dy * dy <= 700 * 700;
          };
          if (sim && typeof sim.entries?.[Symbol.iterator] === "function") {
            for (const [uid, npc] of sim.entries) {
              if (count >= 12) break;
              if (!npc || npc.dead === true || !(Number(npc.hp) > 0)) continue;
              const vid = String(uid);
              if (seen.has(vid) || !inRange(npc.x, npc.y)) continue;
              seen.add(vid);
              npc.slowPct = Math.max(Number(npc.slowPct) || 0, 50);
              npc.slowUntil = Math.max(Number(npc.slowUntil) || 0, now + 2000);
              count++;
            }
          }
          for (const [pid, pentry] of room) {
            if (count >= 12) break;
            if (pid === id || seen.has(String(pid))) continue;
            const s = pentry?.state;
            if (!s || s.pvpDead === true || !(Number(s.hp) > 0)) continue;
            if (s.safe === true) continue;
            if (s.firm && state.firm && String(s.firm) === String(state.firm)) continue;
            if (!inRange(s.x, s.y)) continue;
            seen.add(String(pid));
            s.slowPct = Math.max(now < Number(s.slowUntil) ? Number(s.slowPct) || 0 : 0, 50);
            s.slowUntil = Math.max(Number(s.slowUntil) || 0, now + 2000);
            count++;
          }
          cds[skill] = now + 300_000;
          try {
            broadcastRoom(room, JSON.stringify({ t: "skillFx", skill, by: id,
              at: now, until: now + 2000 }));
          } catch {}
          return;
        }
        // Tech NPC Bomb : halo violet 700 pendant 60 s, toutes les 10 s un
        // tick de 100k dégâts sur les NPC dans 700 (ni joueurs ni JPC).
        // 6 x 100k = 600k au total. Visuel identique pour tous (skillFx).
        // Le CD de 300 s démarre après le 6e pulse (posé par le tick).
        if (skill === "ability_tech_npc_bomb" && msg.phase === "fire") {
          const now = Date.now();
          const sim = npcSims.get(rk());
          const deny = (cooldown) => {
            if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill,
              cooldown: Math.max(0, Number(cooldown) || 0) }));
          };
          if (state.pvpDead === true || !(Number(state.hp) > 0)) { deny(0); return; }
          const cds = (state._techCds && typeof state._techCds === "object") ? state._techCds : (state._techCds = {});
          if (now < Number(cds[skill] || 0)) { deny((Number(cds[skill]) - now) / 1000); return; }
          if (now < Number(state._abilityFx?.[skill]?.until) || 0) { deny(0); return; }
          if (!payTechUse(ws, accountId, skill)) return;
          if (!state._abilityFx || typeof state._abilityFx !== "object") state._abilityFx = {};
          // +999 ms pour couvrir le tick de la 60e seconde (sinon 5 ticks).
          state._abilityFx[skill] = { from: now, until: now + 60000 + 999, x: 0, y: 0, target: "" };
          // Coup immédiat à l'activation (en plus des 6 pulses périodiques).
          try { fireNpcBombPulse(state, sim, now, event => emitAbilityEvent(room, event)); } catch {}
          try {
            broadcastRoom(room, JSON.stringify({ t: "skillFx", skill, by: id,
              at: now, until: now + 60000 }));
          } catch {}
          return;
        }
        // Tech Precision Targeter : le serveur ne pose que le CD de 300 s
        // (100 % précision 60 min gérée côté client, aucun roll serveur).
        if (skill === "ability_tech_precision_targeter" && msg.phase === "fire") {
          // Aura 60 min : redeclenchement bloque tant qu'elle court, puis
          // CD 300 s (le client affiche le decompte d'effet puis le CD).
          const now = Date.now();
          if (!state._abilityFx || typeof state._abilityFx !== "object") state._abilityFx = {};
          const auraUntil = Number(state._abilityFx[skill]?.until) || 0;
          const deny = (cooldown) => {
            if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill,
              cooldown: Math.max(0, Number(cooldown) || 0) }));
          };
          if (state.pvpDead === true || !(Number(state.hp) > 0)) { deny(0); return; }
          if (now < auraUntil) { deny(0); return; }
          if (auraUntil > 0 && now < auraUntil + 300000) { deny((auraUntil + 300000 - now) / 1000); return; }
          if (!payTechUse(ws, accountId, skill)) return;
          state._abilityFx[skill] = { from: now, until: now + 3600000, x: 0, y: 0, target: "" };
          return;
        }
        if (skill.startsWith("ability_")) {
          const profile = refreshCombatProfile(state, accountId, mapId);
          if (skill === "ability_mimesis_phase-out") {
            const now = Date.now();
            const arrival = usePhaseOut(state, profile, mapId, serverMaps.get(mapId)?.world, now);
            if (arrival) {
              Object.assign(state, arrival, { vx: 0, vy: 0, moving: false, motionBlocked: false, teleportSeq: (state.teleportSeq || 0) + 1, moveBuck: 0, moveBuckT: now, _arrival: null });
              ws.send(JSON.stringify({ t: "stateCorrection", map: mapId, ...arrival }));
            }
            return;
          }
          const nowFx = Date.now();
          const movementAbility = isMovementAbilityKey(skill);
          const moveOk = movementAbility && useMovementAbility(state, profile, skill, msg.enabled !== false, nowFx, movementTarget(msg.target), String(msg.target || ""));
          if (!movementAbility || moveOk) {
            const accepted = trackAbilityFx(state, profile, skill, msg, room, id, nowFx, npcSims.get(rk()));
            if (!accepted && msg.enabled !== false) {
              if (movementAbility) stopMovementAbility(state, profile, nowFx, skill);
              if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill,
                cooldown: Math.max(0, (Number(state._abilityCds?.[skill]) - nowFx) / 1000 || 0) }));
            }
            syncDisruptorEffects(room, npcSims.get(rk()), nowFx);
          }
          if (moveOk) {
            state.moveSpeed = movementSpeed(state, profile, Date.now());
          } else if (msg.enabled !== false && isMovementAbilityKey(skill)) {
            // Refusé (mauvais vaisseau, cooldown, cible, portée, bouclier) :
            // le client annule son effet local au lieu de rubber-bander
            // pendant toute la durée. Convergence, pas d'entêtement.
            try {
              if (ws.readyState === 1) ws.send(JSON.stringify({ t: "skillDenied", skill }));
            } catch {}
          }
          return;
        }
        if (skill !== "iem" && skill !== "ish" && skill !== "smb") return;
        const now = Date.now();
        const cdKey = skill === "iem" ? "iemCdUntil" : skill === "ish" ? "ishCdUntil" : "smbCdUntil";
        if (now < Number(state[cdKey] || 0)) {
          noteExtraDrop(state, skill, `recharge serveur ${((Number(state[cdKey]) - now) / 1000).toFixed(1)} s`);
          return;
        }
        // 1 unité du stock d'extras par utilisation (refus si stock vide).
        const paid = consumeExtra(accountId, skill);
        sendExtraStock(ws, skill, paid);
        if (!paid.ok) return;
        state[cdKey] = now + 30_000;
        const until = now + 3_000;
        if (skill === "iem") {
          takeMovement(state, refreshCombatProfile(state, accountId, mapId), state.x, state.y, now);
          state.iemUntil = until;
          // L'IEM dissipe les ralentissements et gels déjà actifs. Ces champs
          // sont autoritaires : leur remise à zéro empêche un ancien effet de
          // revenir dans le snapshot suivant.
          state.slowPct = 0;
          state.slowUntil = 0;
          state.freezeUntil = 0;
          const sim = npcSims.get(rk());
          if (sim && typeof sim.breakPlayerLocks === "function") sim.breakPlayerLocks(id, until);
        } else if (skill === "ish") {
          state.ishUntil = until;
        }
        // smb : pas d'invincibilité (pas de ishUntil -> pas de bulle ISH
        // affichée sur le lanceur par les autres clients). Le skillFx part
        // quand même (explosion + son visibles par la room).
        broadcastRoom(room, JSON.stringify({ t: "skillFx", skill, by: id, at: now, until }));
      } catch {}
      return;
    }
    if (msg.t === "pvpHit") {
      // PvP : degats d'un joueur sur un autre, tranches ici.
      try {
        if (!authed || !accountId) return;
        const room = rooms.get(rk());
        if (!room || !room.has(id)) return;
        let foe = room.get(String(msg.target));
        const me = room.get(id);
        if (!foe || !me) return;
        if (foe === me || me.state.pvpDead === true || !(me.state.hp > 0)) return;
        // GG d'hiver / Low / QZ : pas de PvP.
        if (PVP_OFF_MAPS.has(mapId)) return;
        if (msg.ability === "ability_hyperion_qa"
          && foe.state.safe === true) return;
        const profile = refreshCombatProfile(me.state, accountId, mapId);
        // Hits d'exécution d'aptitude : droit frais vérifié -> enveloppe
        // contournée (plafond EXEC_HIT_CAP_PVP), hit normalisé à la main.
        // Seaux anticheat conservés ci-dessous. Sinon validation standard.
        const impactNow = Date.now();
        // Seule la cible protégée bloque : l'attaquant en ZNA peut tirer
        // (il perd sa protection en attaquant, parité client netPvpBlocked).
        if (foe.state.safe === true) return;
        msg = validateCombatHit(profile, msg, me.state, impactNow, foe.state);
        if (!msg) return;
        broadcastChargedShot(room, me.state, msg, impactNow);
        const execBypass = msg.execOk === true;
        const execAbility = msg.abilityFinal ? msg.ability : "";
        const now = Date.now();
        // Anti-rafale PvP : mêmes seaux (plus stricts : TTK faibles).
        const pvpDmg = Math.max(0, Number(msg.dmg) || 0);
        const pvpCost = pvpDmg > 0 ? 1 : 5;
        if (!acBucket(me.state, "PvpN", now, AC_PVP_HIT_CAP, AC_PVP_HIT_REFILL, pvpCost)
          || !acBucket(me.state, "PvpD", now, AC_PVP_DMG_CAP, AC_PVP_DMG_REFILL, pvpDmg)) {
          acRecordViolation(me.state, "combat", now, { reason: "Rafale d'impacts PvP depassant le budget" });
          if (acStrike(me.state, "pvpStrike")) {
            try { console.log(`[multi:anticheat] rafale pvp ${me.state.pseudo} (${mapId})`); } catch {}
          }
          return;
        }
        let dmg = Number(msg.dmg);
        const hasStatus = (Number(msg.slowPct) > 0 && Number(msg.slowSec) > 0) || Number(msg.freezeSec) > 0 || Number(msg.accuracyPenaltyPct) > 0;
        // Exécution vérifiée : plafond relevé (le droit a été contrôlé).
        const dmgCap = execBypass === true ? EXEC_HIT_CAP_PVP : 1e7;
        if (!Number.isFinite(dmg) || dmg < 0 || dmg > dmgCap || (dmg === 0 && !hasStatus)) return;
        if (foe.state.dead) return;
        if (tempestBackupActive(foe.state, now)) return;
        if (now < Number(foe.state.ishUntil || 0)) return;
        if (now < Number(foe.state.iemUntil || 0)) return;
        // Deja tue (pos de mort pas encore arrivee) : pas de double kill.
        if (foe.state.pvpDead === true) return;
        const wasAlive = Number(foe.state.hp) > 0;
        // Revive rate (reparation entre le pos et le tir) : rebase d'abord,
        // plafonné au budget de remontée (sinon vie figée pleine = dieu).
        if (!wasAlive) return;
        // Anti-teleport : projectile credible depuis la position de l'attaquant.
        const reach = (Number(me.state.range) || 800) + 800;
        const dx = Number(foe.state.x) - Number(me.state.x);
        const dy = Number(foe.state.y) - Number(me.state.y);
        if (dx * dx + dy * dy > reach * reach && !unlimitedAbilityRange(msg.ability)) return;
        syncDisruptorEffects(room, npcSims.get(rk()), now);
        if (!execBypass && laserDisrupted(me.state, msg, now)) return;
        const statusFoe = foe;
        if (dmg > 0) {
          const redirected = redirectedPlayer(room, foe.state, now);
          if (redirected) {
            foe = redirected;
            if (now < Number(foe.state.ishUntil || 0) || now < Number(foe.state.iemUntil || 0) || tempestBackupActive(foe.state, now)) return;
            // Joueur redirigé déjà détruit : pas de « re-kill » ni de 2e récompense.
            if (foe.state.pvpDead === true || foe.state.dead === true || !(Number(foe.state.hp) > 0)) return;
          } else {
            const fx = foe.state._abilityFx?.ability_disruptor_redirect;
            const sim = npcSims.get(rk());
            const npcTarget = fx && fx.until > now ? sim?.entries?.get(String(fx.target)) : null;
            if (npcTarget?.hp > 0) {
              sim.applyHit(id, { ...msg, uid: String(fx.target), critChance: 0, critMult: 1, execOk: true });
              return;
            }
          }
        }
        const pen = Math.max(0, Math.min(1, Number(msg.pen ?? 0)));
        let applied = 0;
        let pvpCrit = false;
        // Les dégâts PvP passent normalement : Assimilation est réservée aux NPC.
        let debWeaken = 0, debDmgMult = 1, debPenBonus = 0;
        try {
          for (const [, pentry] of room) {
            const dd = fxDebuffsOn(pentry?.state?._abilityFx, foe.state.id, now);
            debWeaken = Math.max(debWeaken, dd.weaken);
            debDmgMult = Math.max(debDmgMult, dd.dmgMult);
            debPenBonus = Math.max(debPenBonus, dd.penBonus);
            // Corrosion : bonus propre au tireur (pas aux autres joueurs).
            if (pentry?.state === me.state) debPenBonus = Math.max(debPenBonus, corrodePenOf(me.state, foe.state.id, now));
          }
        } catch {}
        let evadeEff = Math.max(0, Math.min(0.9, Number(foe.state.evade) || 0));
        try {
          const vm = foe.state._moveEffects;
          if (vm && typeof vm === "object") {
            for (const [vk, ve] of Object.entries(vm)) {
              if (vk === "ability_mimesis_scramble" && ve && Number(ve.until) > now) {
                evadeEff = Math.min(0.9, evadeEff + 0.65);
                break;
              }
            }
          }
        } catch {}
        if (msg.kind === "sab") {
          const drained = Math.min(Math.max(0, Number(foe.state.sh) || 0), dmg);
          foe.state.sh = Math.max(0, Number(foe.state.sh) - drained);
          applied = drained;
        } else {
          // Esquive : lasers et roquettes seulement. Les aptitudes (Tir
          // chargé, exécutions, faisceaux, zones) ne s'esquivent pas — avant,
          // un one-shot esquivé perdait même sa charge.
          if (!msg.ability && Math.random() < evadeEff) return;
          // Lasers : variance ±5 % + critique tirés par le SERVEUR (le jeu du
          // tireur envoie le montant brut). Avant : aucun critique en PvP.
          if (!msg.ability && !msg.rocket && dmg > 0) {
            dmg = dmg * (0.95 + Math.random() * 0.1);
            const critChance = Math.max(0, Math.min(1, Number(msg.critChance) || 0));
            if (critChance > 0 && Math.random() < critChance) { dmg = dmg * Math.max(1, Number(msg.critMult) || 1); pvpCrit = true; }
          }
          // Diminisher : +50 % au prorata du bouclier restant.
          if (debDmgMult > 1 && dmg > 0) dmg = dmg * debDmgMult;
          let penEff = pen;
          if (debPenBonus > 0) penEff = Math.max(0, Math.min(1, penEff + debPenBonus));
          const res = applyServerAbilityDamage(room, npcSims.get(rk()), foe.state, dmg, penEff, now, id, profile, debWeaken, false, execBypass);
          applied = Number(res?.total) || 0;
          foe.state.hp = Math.max(0, Number(foe.state.hp) || 0);
          foe.state.sh = Math.max(0, Number(foe.state.sh) || 0);
          // Energy Leech : 10 % des dégâts PvP rendus en coque (+X comme
          // les soins, visibles par le lanceur et ses verrouilleurs).
          if (msg.kind !== "sab" && !msg.rocket && !msg.ability) {
            applyEnergyLeech(me.state, applied, now, event => emitAbilityEvent(room, event), foe.state);
          }
        }
        foe.state.pvpAt = now;
        // Blackout remontées : un soin (pos) qui arrive juste après ce coup
        // ne doit pas l'effacer avant que la victime l'ait adopté (sinon
        // le tireur voit des chiffres mais la barre ne bouge pas).
        if (Number(msg.dmg) > 0) foe.state.dmgBlockUntil = now + 500;
        const slowPct = Math.max(0, Math.min(95, Number(msg.slowPct) || 0));
        const slowSec = Math.max(0, Math.min(30, Number(msg.slowSec) || 0));
        const freezeSec = Math.max(0, Math.min(5, Number(msg.freezeSec) || 0));
        if (Number(msg.accuracyPenaltyPct) > 0) {
          statusFoe.state.accuracyPenaltyPct = Math.max(now < Number(statusFoe.state.accuracyUntil) ? Number(statusFoe.state.accuracyPenaltyPct) || 0 : 0, Number(msg.accuracyPenaltyPct));
          statusFoe.state.accuracyUntil = Math.max(Number(statusFoe.state.accuracyUntil) || 0, now + Number(msg.accuracySec) * 1000);
        }
        if (slowPct > 0 && slowSec > 0) {
          takeMovement(foe.state, foe.state._combat, foe.state.x, foe.state.y, now);
          foe.state.slowPct = Math.max(Number(foe.state.slowPct) || 0, slowPct);
          foe.state.slowUntil = Math.max(Number(foe.state.slowUntil) || 0, now + slowSec * 1000);
        }
        if (freezeSec > 0) {
          takeMovement(foe.state, foe.state._combat, foe.state.x, foe.state.y, now);
          foe.state.moveBuck = 0;
          foe.state.freezeUntil = Math.max(Number(foe.state.freezeUntil) || 0, now + freezeSec * 1000);
        }
        // Feed degats : la victime voit les chiffres (comme les NPC).
        if (applied > 0) {
          recordAbilityDamageDealt(me.state, applied, now);
          try { audOf(me.state).dmg += applied; } catch {}
          const fkey = `${foe.state.id}|${id}`;
          let feed = pvpFeeds.get(rk());
          if (!feed) { feed = new Map(); pvpFeeds.set(rk(), feed); }
          const prev = feed.get(fkey);
          feed.set(fkey, { uid: String(foe.state.id), by: String(id), total: Math.round((prev?.total || 0) + applied), crit: prev?.crit === true || pvpCrit });
        }
        // Dernier attaquant : affichage de l'anneau de degats (Ship_damage)
        // sur les autres ecrans (victime + observateurs).
        foe.state.pvpFrom = id;
        if (foe.state.hp <= 0 && triggerTempestBackup(foe.state, room, now)) foe.state._tempestBackupKiller = id;
        // Kill PvP : la cible passe sous 0 PV sur ce coup (etait en vie).
        try {
          if (Number(foe.state.hp) <= 0 && wasAlive !== false) {
            foe.state.pvpDead = true;
            // Mort : les auras du vaincu disparaissent pour tous.
            clearAbilityFxOnDeath(foe.state);
            awardPlayerKill(room, id, foe.state, now);
          }
        } catch {}
      } catch {}
      return;
    }
    if (msg.t === "heal") {
      // Soin de groupe (aptitude) vers un joueur : le serveur tranche puis
      // les réparations Aegis confirment le gain par skillFx, les autres soins
      // utilisent encore le flux ohAt/ohAmt (comme l'Orcus).
      // Validation : vaisseau, aura active (HoT/pod en cours, pas de soin
      // volant), rayon (pod = point posé serveur, HoT = lanceur), montant
      // plafonné, cadence 800 ms par couple, bouclier cohérent.
      try {
        if (!authed || !accountId || state.instance === true) return;
        const room = rooms.get(rk());
        if (!room || !room.has(id)) return;
        const ab = String(msg.ability || "").toLowerCase();
        const spec = healSpecFor(ab);
        if (!spec) return;
        const profile = refreshCombatProfile(state, accountId, mapId);
        if (!ownsAbility(profile, ab)) return;
        const now = Date.now();
        if (state.pvpDead === true || !(Number(state.hp) > 0)) return;
        // Les soins ont leur propre registre : le droit d'exécution des
        // aptitudes de dégâts ne peut pas valider un pod ou une réparation.
        if (!(Number(state._abilityFx?.[ab]?.until) + EXEC_AURA_GRACE_MS > now)) return;
        const me = room.get(id);
        const foe = room.get(String(msg.target));
        if (!foe || !me || foe === me) return;
        const st = foe.state;
        if (!st || st.pvpDead === true || !(Number(st.hp) > 0)) return;
        if (!spec.shield && tempestBackupActive(st, now)) return;
        const repairFx = state._abilityFx?.[ab];
        if (isLinkedRepair(ab) && (String(repairFx?.target || "") !== String(st.id)
          || !(now >= Number(repairFx.from) + HEAL_MIN_INTERVAL_MS)
          || Number(repairFx.linkHealTicks || 0) >= spec.ticks)) return;
        if (spec.mode === "pod") {
          const group = socialGroupOf(id);
          if (!group || socialGroupOf(String(st.id)) !== group) return;
        }
        if (Boolean(msg.sh) !== spec.shield) return;
        // Rayon : pods autour du point posé (état serveur), HoTs autour
        // du lanceur vers le joueur capture au lancement.
        let ox = Number(state.x), oy = Number(state.y);
        if (spec.mode === "pod") {
          const fx = state._abilityFx && typeof state._abilityFx === "object" ? state._abilityFx[ab] : null;
          if (!fx || !Number.isFinite(Number(fx.x)) || !Number.isFinite(Number(fx.y))) return;
          ox = Number(fx.x); oy = Number(fx.y);
        }
        const dx = Number(st.x) - ox, dy = Number(st.y) - oy;
        if (dx * dx + dy * dy > Number(spec.radius) * Number(spec.radius)) return;
        const amt = Math.max(0, Math.min(Number(spec.cap), Math.round(Number(msg.amt) || 0)));
        if (!(amt > 0)) return;
        const hk = `${ab}|${foe.state.id}|${spec.shield ? "sh" : "hp"}`;
        const hm = state._healAt && typeof state._healAt === "object" ? state._healAt : (state._healAt = {});
        if (now - Number(hm[hk] || 0) < HEAL_MIN_INTERVAL_MS) return;
        hm[hk] = now;
        if (Object.keys(hm).length > 64) { try { state._healAt = { [hk]: now }; } catch {} }
        if (isLinkedRepair(ab)) repairFx.linkHealTicks = Number(repairFx.linkHealTicks || 0) + 1;
        const before = Number(spec.shield ? st.sh : st.hp) || 0;
        if (spec.shield) {
          if (!(Number(st.shMax) > 0) && !isLinkedRepair(ab)) return;
          st.sh = Math.max(0, Math.min(Number(st.shMax) || 0, Number(st.sh || 0) + amt));
        } else {
          st.hp = Math.max(0, Math.min(Number(st.hpMax) || 1, Number(st.hp || 0) + amt));
        }
        {
          const gain = Math.max(0, Math.round(Number(spec.shield ? st.sh : st.hp) - before));
          emitAbilityEvent(room, { t: "skillFx", skill: ab, phase: "heal",
            by: id, target: String(st.id), amount: gain, shield: spec.shield, at: now, until: now });
        }
      } catch {}
      return;
    }
    if (msg.t === "pvpLoot" || msg.t === "pvpLootTake") {
      // Cargo du vaincu : la victime annonce, les autres affichent ;
      // le ramassage du tueur efface les copies (uid partage).
      try {
        if (!authed || !accountId) return;
        const room = rooms.get(rk());
        if (!room || !room.has(id)) return;
        if (typeof msg.uid !== "string" || !msg.uid.startsWith("pvploot_")) return;
        if (msg.t === "pvpLootTake") {
          broadcastRoom(room, JSON.stringify({ t: "pvpLootTake", uid: msg.uid.slice(0, 64) }), id);
          return;
        }
        const x = Math.round(Number(msg.x)), y = Math.round(Number(msg.y));
        if (!Number.isFinite(x) || !Number.isFinite(y)) return;
        if (typeof msg.onlyBy !== "string" || !msg.onlyBy) return;
        broadcastRoom(room, JSON.stringify({ t: "pvpLoot", uid: msg.uid.slice(0, 64), x, y, onlyBy: String(msg.onlyBy).slice(0, 64) }), id);
      } catch {}
      return;
    }
    if (msg.t === "petLink") {
      // Lien PV du P.E.T : activation / coupure demandée par le jeu, durée et
      // recharge tranchées ici. Refus -> le jeu coupe son lien local.
      try {
        if (!authed || !accountId || state.instance === true) return;
        const now = Date.now();
        if (msg.enabled === false) { endPetLink(state, now); return; }
        const profile = refreshCombatProfile(state, accountId, mapId);
        const ok = profile && profile.petHplLevel > 0 && state.peta === 1 && state.petDead !== true
          && Number(state.petPoolHp) > 0 && !state.dead && !state.pvpDead && now >= Number(state._hplCdUntil || 0);
        if (!ok) {
          try { if (ws.readyState === 1) ws.send(JSON.stringify({ t: "petLinkDenied", cd: Math.max(0, (Number(state._hplCdUntil || 0) - now) / 1000) })); } catch {}
          return;
        }
        state._hplUntil = now + PET_LINK_MS;
        state._hplCdUntil = state._hplUntil + PET_LINK_COOLDOWN_MS;
      } catch {}
      return;
    }
    if (msg.t === "pvpPetHit") {
      // Degats PvP sur le PET : pool dedie, meme arbitrage que les vaisseaux.
      // Pas de recompenses, pas d'anti-farm : juste destruction + toast.
      try {
        if (!authed || !accountId) return;
        const room = rooms.get(rk());
        if (!room || !room.has(id)) return;
        const foe = room.get(String(msg.target));
        const me = room.get(id);
        if (!foe || !me) return;
        if (foe === me || me.state.pvpDead === true || !(me.state.hp > 0)) return;
        // GG d'hiver / Low / QZ : on ne tire pas non plus sur les P.E.T des autres.
        if (PVP_OFF_MAPS.has(mapId)) return;
        const profile = refreshCombatProfile(me.state, accountId, mapId);
        msg = validateCombatHit(profile, msg, me.state);
        if (!msg) {
          acStrike(me.state, "pvpStrike");
          acRecordViolation(me.state, "profile", Date.now(), { reason: "Impact PET hors du profil autorise", unverified: true });
          return;
        }
        if (foe.state.peta !== 1) return;
        const now = Date.now();
        // Le PET beneficie de la zone de non-agression de son proprietaire.
        // Seul le PET protégé bloque (l'attaquant en ZNA peut tirer).
        if (foe.state.serverSafe === true) return;
        const pvpPetDmg = Math.max(0, Number(msg.dmg) || 0);
        const pvpPetCost = pvpPetDmg > 0 ? 1 : 5;
        if (!acBucket(me.state, "PvpN", now, AC_PVP_HIT_CAP, AC_PVP_HIT_REFILL, pvpPetCost)
          || !acBucket(me.state, "PvpD", now, AC_PVP_DMG_CAP, AC_PVP_DMG_REFILL, pvpPetDmg)) {
          acRecordViolation(me.state, "combat", now, { reason: "Rafale d'impacts PET depassant le budget" });
          return;
        }
        const dmg = Number(msg.dmg);
        if (!Number.isFinite(dmg) || dmg <= 0 || dmg > 1e7) return;
        if (foe.state.petDead === true) return;
        const wasPetAlive = Number(foe.state.petPoolHp) > 0;
        if (!wasPetAlive) return;
        const reach = (Number(me.state.range) || 800) + 800;
        const dx = Number(foe.state.petx ?? foe.state.x) - Number(me.state.x);
        const dy = Number(foe.state.pety ?? foe.state.y) - Number(me.state.y);
        if (dx * dx + dy * dy > reach * reach) return;
        const pen = Math.max(0, Math.min(1, Number(msg.pen ?? 0)));
        const pool = { hp: Number(foe.state.petPoolHp) || 0, sh: Number(foe.state.petPoolSh) || 0 };
        let applied = 0;
        if (msg.kind === "sab") {
          const drained = Math.min(Math.max(0, pool.sh), dmg);
          pool.sh = Math.max(0, pool.sh - drained);
          applied = drained;
        } else {
          const res = damagePlayerLayers(pool, dmg, 0.8, pen, 0);
          applied = Number(res?.total) || 0;
        }
        foe.state.petPoolHp = Math.max(0, Number(pool.hp) || 0);
        foe.state.petPoolSh = Math.max(0, Number(pool.sh) || 0);
        // Revision strictement croissante : plusieurs impacts d'une meme
        // salve peuvent tomber dans la meme milliseconde. Avec Date.now()
        // seul, le proprietaire pouvait ignorer le dernier impact (celui a 0).
        foe.state.petPvpAt = Math.max(now, Number(foe.state.petPvpAt || 0) + 1);
        foe.state._petHpRegenBudget = 0;
        foe.state._petShRegenBudget = 0;
        foe.state._petRegenAt = now;
        if (applied > 0) {
          try { audOf(me.state).dmg += applied; } catch {}
          const fkey = `${foe.state.id}|pet|${id}`;
          let feed = pvpFeeds.get(rk());
          if (!feed) { feed = new Map(); pvpFeeds.set(rk(), feed); }
          const prev = feed.get(fkey);
          feed.set(fkey, { uid: `pet:${String(foe.state.id)}`, by: String(id), total: Math.round((prev?.total || 0) + applied) });
        }
        if (Number(foe.state.petPoolHp) <= 0 && wasPetAlive !== false) {
          foe.state.petDead = true;
          try {
            if (String(id).startsWith("u_")) recordPvpPetKill(String(id).slice(2));
          } catch {}
          try {
            const killer = room.get(id);
            if (killer && killer.ws && killer.ws.readyState === 1) {
              killer.ws.send(JSON.stringify({ t: "pvpPetKill", victim: String(foe.state.pseudo || "Pilote").slice(0, 20), pet: String(foe.state.petn || "REX").slice(0, 32) }));
            }
          } catch {}
        }
      } catch {}
      return;
    }
    if (msg.t === "pcannon") {
      // Canon à particules : animation relayée à la room (CPU équipé requis,
      // cadence bornée, coordonnées proches du tireur).
      if (state.instance === true || !authed) return;
      try {
        const room = rooms.get(rk());
        if (!room || !room.has(id)) return;
        const profile = refreshCombatProfile(state, accountId, mapId);
        if (!Array.isArray(profile?.extras) || !profile.extras.includes("particle")) return;
        if (!acBucket(state, "PcannonFx", Date.now(), 3, 1.5, 1)) return;
        const out = { t: "pcannon", by: id, map: mapId, s: Math.max(0, Math.min(3, Math.floor(Number(msg.s) || 0))) };
        // Rayon Aurum (s = 3) : seulement avec le canon Aurum équipé.
        if (out.s === 3 && profile.particleShot !== "aurum") return;
        // Rayon corrosif : +30 % de pénétration sur la cible pendant 1 s
        // (canon corrosif équipé ; une cible déjà corrodée n'est pas relancée).
        if (out.s === 2 && profile.particleShot === "corrosive" && msg.tid != null && String(msg.tid) !== "") {
          const nowC = Date.now();
          const tid = String(msg.tid).slice(0, 64);
          const shooterState = room.get(id)?.state || state;
          const cur = shooterState._corrode;
          if (!(cur && String(cur.target) === tid && Number(cur.until) > nowC)) {
            shooterState._corrode = { target: tid, until: nowC + CORROSIVE_PEN_SEC * 1000 };
          }
        }
        for (const k of ["ax", "ay", "tx", "ty"]) {
          const v = Number(msg[k]);
          if (!Number.isFinite(v)) return;
          out[k] = Math.round(v);
        }
        const range = Math.max(800, Number(profile.range) || 0) + 400;
        if (Number.isFinite(Number(state.x)) && Math.hypot(out.ax - Number(state.x), out.ay - Number(state.y)) > 600) return;
        if (Math.hypot(out.tx - out.ax, out.ty - out.ay) > range) return;
        // Éclairs électriques (s = 1) : 5 points max, autour de la cible.
        if (out.s === 1 && Array.isArray(msg.arcs)) {
          const arcs = [];
          for (const a of msg.arcs.slice(0, 5)) {
            const x = Number(a?.[0]), y = Number(a?.[1]);
            if (!Number.isFinite(x) || !Number.isFinite(y) || Math.hypot(x - out.tx, y - out.ty) > 900) continue;
            arcs.push([Math.round(x), Math.round(y)]);
          }
          if (arcs.length) out.arcs = arcs;
        }
        broadcastRoom(room, JSON.stringify(out), id);
      } catch {}
      return;
    }
    if (msg.t === "shot" || msg.t === "rshot") {      // Tirs allies : retransmis tels quels a la room (aucun etat).
      if (state.instance === true) return; // gate : tirs 100 % locaux.
      try {
        const room = rooms.get(rk());
        if (!room || !room.has(id)) return;
        const out = { t: msg.t, by: id, map: mapId };
        if (msg.t === "rshot" && authed) {
          const profile = refreshCombatProfile(state, accountId, mapId);
          const key = String(msg.key || msg.kind || "");
          const cast = state._freeRocketCast;
          const free = cast && cast.key === msg.ability && cast.rocket === key && cast.until > Date.now() && cast.launched < cast.count;
          if (msg.ability && !free) return;
          if (free) cast.launched++;
          if (profile?.rocketIds.includes(key) || free) {
            state._launchedRocketIds ||= {};
            state._launchedRocketIds[key] = Date.now() + 20000;
          }
        }
        if (typeof msg.key === "string") out.key = String(msg.key).slice(0, 16);
        if (typeof msg.kind === "string") out.kind = String(msg.kind).slice(0, 16);
        if (typeof msg.petTarget === "string") out.petTarget = String(msg.petTarget).slice(0, 64);
        if (typeof msg.stationTarget === "string") out.stationTarget = String(msg.stationTarget).slice(0, 32);
        if (msg.petSource === true) out.petSource = true;
        if (msg.petClone === 0 || msg.petClone === 1) {
          if (state.peta !== 1 || state.dead || state.pvpDead || state.petDead === true
            || !(state._abilityFx?.ability_zephyr_tbr?.until > Date.now())) return;
          out.petClone = msg.petClone;
        }
        for (const k of ["x", "y", "ang", "tx", "ty", "spd", "arcScale", "arcBoost", "prange"]) {
          if (Number.isFinite(Number(msg[k]))) out[k] = Number(msg[k]);
        }
        if (Number.isFinite(Number(msg.n))) out.n = Math.max(1, Math.min(4, Math.round(Number(msg.n))));
        if (Number.isFinite(Number(msg.arcDir))) out.arcDir = Number(msg.arcDir) < 0 ? -1 : 1;
        if (msg.sab === true) out.sab = true;
        // MISS + volley : retransmis pour l'affichage MISS sur les autres ecrans.
        if (msg.miss === true) out.miss = true;
        // Precision Targeter : cercle rouge sous la roquette, des deux cotes.
        if (msg.prec === true) out.prec = true;
        if (Number.isFinite(Number(msg.v))) out.v = Math.max(0, Math.floor(Number(msg.v)));
        // Salve en un seul message (plan des faux tirs, retint, arret).
        if (msg.t === "shot") {
          const plan = netSalvoPlan(msg.sp);
          if (plan) out.sp = plan;
          if (typeof msg.rt === "string" && msg.rt) out.rt = String(msg.rt).slice(0, 16);
          if (msg.sc === 1 || msg.sc === true) out.sc = 1;
          if (msg.po === 1 && plan) out.po = 1;
        }
        // Seuls les joueurs assez proches pour voir le tir le recoivent.
        broadcastShotNear(room, JSON.stringify(out), out, state, id);
      } catch {}
      return;
    }
    if (msg.t === "hello" || msg.t === "map") {
      // Authentification (hello) : token compte -> identite stable.
      // Le pseudo du compte fait foi (anti-usurpation), l'id devient
      // `u_<accountId>` (stable entre refresh). Sans token : invite.
      if (msg.t === "hello" && !authed && typeof msg.token === "string" && msg.token) {
        try {
          const who = verifyWsToken(msg.token);
          if (who && who.id) {
            const stableId = `u_${String(who.id).slice(0, 64)}`;
            let winterRejoinSpot = null;
            let raidRejoinSpot = null;
            const previousState = securityStates.get(stableId) || findPeerState(stableId);
            // Reconnexion et refresh reprennent les effets encore actifs.
            // Conserver leurs echeances serveur : aucun relaunch ni temps ajoute.
            const previousSocket = accountSockets.get(stableId);
            accountSockets.set(stableId, ws);
            if (previousSocket && previousSocket !== ws) { try { previousSocket.close(4001, "Session replaced"); } catch {} }
            // Refresh : rattachement silencieux (pas de leave/join).
            if (cancelPeerGrace(stableId)) dropStaleEntry(stableId);
            const room = rooms.get(rk());
            if (room) {
              if (room.has(id) && room.get(id)?.ws === ws) room.delete(id);
              const prev = room.get(stableId);
              if (prev && prev.ws !== ws) { try { prev.ws.close(4001, "Session replaced"); } catch {} }
              room.delete(stableId);
              if (previousState) state = previousState;
              state.id = stableId;
              id = stableId;
              room.set(id, { ws, state });
            } else {
              state.id = stableId;
              id = stableId;
            }
            accountId = String(who.id);
            authed = true;
            if (previousState) {
              mapId = String(state.serverMap || mapId);
              // Retour de refresh : le rattachement annule la grâce (le joueur
              // est de nouveau en ligne : NPC et snapshots le reprennent
              // aussitôt au lieu de l'ignorer jusqu'à la fin des 12 s).
              state._graceUntil = 0;
            } else {
              state._account = getAccountGameplayData(accountId);
              state._accountAt = Date.now();
              const saved = state._account?.hangars.find(h => h?.active) || state._account?.hangars[0];
              mapId = serverMaps.has(String(saved?.lastMap).toLowerCase()) ? String(saved.lastMap).toLowerCase()
                : getFactionHomeMap(state._account?.faction);
              // Raid Low / QZ repris après un redémarrage : retour dans la même
              // instance (même groupe, même progression), à sa position.
              const raidBack = takeRaidRejoin(stableId);
              if (raidBack) {
                console.log(`[multi:raid] reprise ${stableId} -> ${raidBack.key}`);
                mapId = raidBack.map;
                state._lowKey = raidBack.key;
                raidRejoinSpot = { x: raidBack.x, y: raidBack.y };
                state._raidRejoin = raidBack.map;
              }
              // GG d'hiver reprise après un redémarrage : chaque participant y
              // retourne, même si sa dernière sauvegarde n'avait pas « winter ».
              if (!raidBack && mapId !== "winter" && winterGateRejoin(stableId)) {
                mapId = "winter";
                winterRejoinSpot = winterGateRejoinSpot();
                state._winterRejoin = true;
              }
            }
            const profile = refreshCombatProfile(state, accountId, mapId);
            if (!profile) { ws.close(1008, "Invalid combat profile"); return; }
            if (!previousState) {
              const saved = state._account.hangars.find(h => h?.active) || state._account.hangars[0];
              const base = baseArrival(serverMaps, mapId, state._account.faction);
              const position = raidRejoinSpot || winterRejoinSpot || saved.lastPos;
              state.x = Number.isFinite(Number(position?.x)) ? Number(position.x) : base.x;
              state.y = Number.isFinite(Number(position?.y)) ? Number(position.y) : base.y;
              state.hp = state.hpMax * Math.max(0, Math.min(1, Number(saved.lastHpPct ?? 1)));
              state.sh = state.shMax * Math.max(0, Math.min(1, Number(saved.lastShPct ?? 1)));
              state.pvpDead = !(state.hp > 0);
              // Reconnexion : déjà mort = déjà récompensé (pas de 2e prime).
              state._killAwarded = state.pvpDead;
              state._deathAck = false;
              // Anti-fantôme : la position restaurée (sauvegarde / base) n'est
              // pas diffusée aux autres tant que le client n'a pas envoyé son
              // premier {t:"pos"} (DÉPART effectif). Sans ça, le vaisseau
              // apparaissait sur les écrans alliés pendant l'écran
              // "Connexion… / Apparition…", avant même le spawn local.
              state._posOk = false;
            }
            state.serverMap = mapId;
            removeFromAllRooms(id);
            if (state.instance === true) instancePeers.set(id, { ws, state, mapId });
            else roomFor(rk()).set(id, { ws, state });
            securityStates.set(id, state);
            audOf(state);
            state.pseudo = String(who.pseudo || "Pilote").slice(0, 20);
            refreshClanTag(state, accountId);
            state._corrSeq = 0; // le client repart a 0 a chaque welcome
            // Retour de mise à jour / redémarrage : protégé dès l'arrivée
            // (le jeu se recharge encore), prolongé par ses pos « rsh ».
            if (msg.rsh === true) grantRestartShield(state, Date.now(), 20000);
            try { ws.send(JSON.stringify({ t: "welcome", id, authed: true, run: serverRunId, at: Date.now(), clockBlocked: state._clockGuard?.blocked === true, raidResume: state._raidRejoin ? String(state._raidRejoin) : "" })); } catch {}
          }
        } catch {}
      }
      // Banni : rejet avec motif + date, sans rejoindre (ni room ni gate).
      try {
        const claimed = (!authed && typeof msg.pseudo === "string" && String(msg.pseudo).trim())
          ? String(msg.pseudo).slice(0, 20)
          : String(state.pseudo || "Pilote").slice(0, 20);
        const ban = getActiveBan(id, claimed);
        if (ban) {
          try {
            if (ws.readyState === 1) {
              // Gel anticheat en attente de modération : message dédié
              // (pas de date, pas de "banni" définitif).
              if (ban.cheatHold === true) {
                ws.send(JSON.stringify({ t: "cheatHold", reason: CHEAT_KICK_MESSAGE }));
              } else {
                ws.send(JSON.stringify({
                  t: "banned",
                  reason: String(ban.reason || "Comportement inapproprié.").slice(0, 200),
                  until: ban.until != null ? Number(ban.until) : null,
                }));
              }
            }
          } catch {}          removeFromAllRooms(id);
          const bannedWs = ws;
          setTimeout(() => { try { bannedWs.close(); } catch {} }, 800);
          return;
        }
      } catch {}
      if (state._clockGuard?.blocked) { stopRejectedMotion(state); correctState(); return; }
      const nextMap = String(msg.map || mapId || "1-1").toLowerCase();
      // Star jump (Carte Stellaire) : arrivée validée côté serveur, sans portail.
      // Le client attend {t:"starJump"} avec les coordonnées d'arrivée AVANT
      // de changer de map ; son {t:"map"} suivant est alors un no-op.
      if (msg.starJump === true && msg.instance !== true) {
        handleStarJumpRequest(ws, { id, state }, mapId, nextMap, (obj) => {
          mapId = obj.mapId;
        });
        return;
      }
      // Retour en GG d'hiver après reprise : un client rechargé sur une autre
      // map (données locales périmées) y est renvoyé au lieu d'en sortir.
      if (state._winterRejoin === true) {
        state._winterRejoin = false;
        if (nextMap !== "winter" && msg.instance !== true) { correctState(); return; }
      }
      // Pareil pour un raid Low / QZ repris (même instance qu'avant).
      if (state._raidRejoin) {
        const back = String(state._raidRejoin);
        state._raidRejoin = "";
        if (nextMap !== back && msg.instance !== true) { correctState(); return; }
      }
      if (!changeMap(nextMap, msg.instance === true)) {
        if (isRaidMap(mapId) && nextMap !== mapId) {
          try { console.log(`[multi:raid] sortie refusée ${id} ${mapId} -> ${nextMap} (hp ${Math.round(Number(state.hp) || 0)}, mort ${state.pvpDead === true || state.dead === true})`); } catch {}
        }
        correctState();
        return;
      }
      state._joined = true;
      const socialCtx = () => ({
        id, state, authed,
        send: (obj) => { try { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); } catch {} },
        sendTo: (pid, obj) => sendToPeer(pid, obj),
        findByPseudo: (pseudo) => findPeerByPseudo(pseudo),
        describe: (pid) => describePeer(pid),
      });
      // Instance perso (Galaxy Gates) : hors room (invisible, pas de NPC
      // partagés, pas de PvP) mais socket gardé pour les canaux globaux
      // (tchat, enchères). Gameplay 100 % local comme avant.
      if (msg.instance === true) {
        removeFromAllRooms(id);
        mapId = nextMap;
        state.instance = true;
        state.updatedAt = Date.now();
        instancePeers.set(id, { ws, state, mapId });
        try {
          enrichChatHistory();
          ws.send(JSON.stringify({ t: "chatHistory", list: chatHistory }));
        } catch {}
        try {
          ws.send(JSON.stringify(getAuctionSync(Date.now(), true)));
        } catch {}
        // Groupe + amis : état perso renvoyé (membres voient la map gate).
        try {
          ws.send(JSON.stringify({ t: "groupUpdate", group: socialDescribeGroup(id, socialCtx()) }));
        } catch {}
        if (authed && accountId) {
          sendFriendsSync(ws, accountId);
          try { notifyFriendPresence(accountId, true); } catch {}
        }
        try { socialPeerChanged(id, socialCtx()); } catch {}
        return;
      }
      state.instance = false;
      instancePeers.delete(id);
      if (nextMap !== mapId) {
        // Entrée dans la Low : instance ouverte du groupe, sinon une neuve.
        if (isRaidMap(nextMap)) {
          state._lowKey = lowInstanceFor(id, nextMap);
          console.log(`[multi:raid] entrée ${id} ${mapId} -> ${state._lowKey} (${lowOwnerOf(id)})`);
        }
        removeFromAllRooms(id);
        mapId = nextMap;
        roomFor(rk()).set(id, { ws, state });
        ensureNpcSim(rk());
      } else {
        ensureNpcSim(rk());
      }
      // Authentifie : pseudo du compte uniquement (declare ignore).
      if (!authed && typeof msg.pseudo === "string" && msg.pseudo.trim()) state.pseudo = String(msg.pseudo).slice(0, 20);
      if (!authed && typeof msg.shipId === "string" && msg.shipId) state.shipId = String(msg.shipId).slice(0, 64);
      state.updatedAt = Date.now();
      // Etat des box pour le nouveau venu.
      sendBoxSync(ws, rk());
      // Historique du chat global pour le nouveau venu.
      try {
        enrichChatHistory();
        ws.send(JSON.stringify({ t: "chatHistory", list: chatHistory }));
      } catch {}
      // Enchères partagées : état complet du cycle pour le nouveau venu.
      try {
        ws.send(JSON.stringify(getAuctionSync(Date.now(), true)));
      } catch {}
      // Groupe : resync après (re)connexion ou changement de map.
      try {
        ws.send(JSON.stringify({ t: "groupUpdate", group: socialDescribeGroup(id, socialCtx()) }));
      } catch {}
      // Raid Low : état courant pour le nouvel arrivant (vague en cours, etc.).
      if (isRaidMap(nextMap)) {
        try { ws.send(JSON.stringify(raidCtrl(nextMap).state(rk()))); } catch {}
      }
      // GG d'hiver : session en cours (attente, convoi, chrono).
      if (nextMap === "winter") {
        try { ws.send(JSON.stringify(getWinterGateState())); } catch {}
      }
      if (authed && accountId) {
        sendFriendsSync(ws, accountId);
        try { notifyFriendPresence(accountId, true); } catch {}
      }
      try { socialPeerChanged(id, socialCtx()); } catch {}
      return;
    }
    if (msg.t === "ping") {
      // Heartbeat client (3 s) : preuve de vie, reprise après coupure.
      // lastHeardAt maintient la liaison ; updatedAt reste la date de position.
      // Le pong porte la version serveur : le client recharge tout seul
      // quand le jeu a été mis à jour (git pull + restart).
      try {
        ws.send(JSON.stringify({ t: "pong", t0: Math.max(0, Number(msg.t0) || 0), v: String(GAME_VERSION || ""), at: Date.now() }));
      } catch {}
      if (authed && accountId && Date.now() - Number(state._friendsSyncAt || 0) >= 15_000) {
        state._friendsSyncAt = Date.now();
        sendFriendsSync(ws, accountId);
        try {
          const tag = refreshClanTag(state, accountId);
          if (ws.readyState === 1) ws.send(JSON.stringify({ t: "clanTag", tag: String(tag || "") }));
        } catch {}
      }
      return;
    }
    if (msg.t === "glog") {
      // Copie du journal du jeu (lecture admin). 50 lignes par paquet,
      // seau de 600 lignes rechargé à 20/s : un client ne peut pas noyer la base.
      if (!authed || !accountId || !Array.isArray(msg.list)) return;
      const list = msg.list.slice(0, 50);
      if (!acBucket(state, "GlogN", Date.now(), 600, 20, list.length)) return;
      appendPlayerLogs(accountId, list);
      return;
    }
    if (msg.t === "chat") {
      // Chat global : 1 message / 800 ms, 200 caracteres, pseudo du pos.
      // Mute admin : ignore silencieux.
      try {
        if (chatMutes.has(id)) return;
        const now = Date.now();
        if (now - Number(chatLastById.get(id) || 0) < 800) return;
        const text = String(msg.text || "").replace(/\s+/g, " ").trim().slice(0, 200);
        if (!text) return;
        chatLastById.set(id, now);
        // Tag de clan + firme : le tchat colore le pseudo comme en jeu.
        let clan = "";
        try { clan = authed && accountId ? String(clanTagOfUser(accountId) || "") : ""; } catch {}
        const firm = String(state?._account?.faction || state?.firm || "").slice(0, 16);
        const entry = { from: String(state.pseudo || "Pilote").slice(0, 20), text, at: now, by: id, clan: clan.slice(0, 32), firm };
        pushChatHistory(entry);
        broadcastAll(JSON.stringify({ t: "chatMsg", ...entry }));
      } catch {}
      return;
    }
    if (msg.t === "emote" || msg.t === "spray") {
      try { if (authed) useEmoteOrSpray(msg.t, String(msg.id || "").slice(0, 32), { id, ws, state, room: rk() }); } catch {}
      return;
    }
    if (msg.t === "auctionBid") {
      // Les mises passent par POST /api/auction/bid (compte débité par le
      // serveur). Seul un jeu resté sur une ancienne version envoie ceci.
      try {
        ws.send(JSON.stringify({
          t: "auctionBidReject",
          key: String(msg.key || "").slice(0, 64),
          amount: Math.max(0, Math.floor(Number(msg.amount) || 0)),
          reason: "Recharge la page pour enchérir.",
          lot: null,
        }));
      } catch {}
      return;
    }
    // Base de Combat partagée : état filtré par clan, le serveur tranche.
    const stationWho = () => {
      let acct = null;
      try { acct = state?._account || null; } catch {}
      return {
        id,
        pseudo: state?.pseudo,
        authed,
        clan: authed && accountId ? clanTagOfUser(accountId) : "",
        faction: acct?.faction || "",
        x: Number(state?.x) || 0,
        y: Number(state?.y) || 0,
        range: Number(state?.range) || 800,
      };
    };
    const broadcastStation = (map) => {
      try {
        const room = roomFor(map);
        if (!room) return;
        for (const [, peer] of room) {
          try {
            const uid = peer?.state?._account?.id || null;
            const tag = uid ? clanTagOfUser(uid) : "";
            peer.ws.send(JSON.stringify(getStationSync(map, tag)));
          } catch {}
        }
      } catch {}
    };
    if (msg.t === "stationSyncReq") {
      try {
        const map = String(mapId || "").toLowerCase();
        if (!hasStationMap(map)) return;
        const tag = authed && accountId ? clanTagOfUser(accountId) : "";
        ws.send(JSON.stringify(getStationSync(map, tag)));
      } catch {}
      return;
    }
    if (msg.t === "stationInstall") {
      try {
        const map = String(mapId || "").toLowerCase();
        if (!hasStationMap(map)) return;
        const res = handleStationInstall(
          { map, slot: msg.slot, resourceId: msg.resourceId },
          stationWho(),
        );
        if (res.status === "ok") {
          try { ws.send(JSON.stringify({ t: "stationInstallOk", map, slot: res.slot, resourceId: res.resourceId })); } catch {}
          broadcastStation(map);
        } else {
          try { ws.send(JSON.stringify({ t: "stationReject", reason: String(res.reason || "Pose refusée.") })); } catch {}
        }
      } catch {}
      return;
    }
    if (msg.t === "stationUninstall") {
      try {
        const map = String(mapId || "").toLowerCase();
        if (!hasStationMap(map)) return;
        const res = handleStationUninstall({ map, slot: msg.slot }, stationWho());
        if (res.status === "ok") {
          try { ws.send(JSON.stringify({ t: "stationUninstallOk", map, slot: res.slot, resourceId: res.resourceId })); } catch {}
          broadcastStation(map);
        } else {
          try { ws.send(JSON.stringify({ t: "stationReject", reason: String(res.reason || "Retrait refusé.") })); } catch {}
        }
      } catch {}
      return;
    }
    if (msg.t === "stationBuild") {
      try {
        const map = String(mapId || "").toLowerCase();
        if (!hasStationMap(map)) return;
        const res = handleStationBuild({ map }, stationWho());
        if (res.status === "ok") {
          broadcastStation(map);
          try {
            const room = roomFor(map);
            if (room) {
              const payload = JSON.stringify({ t: "stationBuildSettle", map, refunds: res.refunds || [] });
              for (const [, peer] of room) {
                try { peer.ws.send(payload); } catch {}
              }
            }
          } catch {}
        } else {
          try { ws.send(JSON.stringify({ t: "stationReject", reason: String(res.reason || "Construction refusée.") })); } catch {}
        }
      } catch {}
      return;
    }
    if (msg.t === "stationHit") {
      try {
        const map = String(mapId || "").toLowerCase();
        if (!hasStationMap(map) || !authed || !accountId) return;
        const res = handleStationHit(
          { map, target: msg.target, dmg: msg.dmg },
          stationWho(),
        );
        if (res.status === "ok") broadcastStation(map);
      } catch {}
      return;
    }
    if (msg.t === "stationReplace") {
      try {
        const map = String(mapId || "").toLowerCase();
        if (!hasStationMap(map)) return;
        const res = handleStationReplace(
          { map, slot: msg.slot, resourceId: msg.resourceId },
          stationWho(),
        );
        if (res.status === "ok") {
          try { ws.send(JSON.stringify({ t: "stationReplaceOk", map, slot: res.slot, resourceId: res.resourceId, replaced: res.replaced })); } catch {}
          broadcastStation(map);
        } else {
          try { ws.send(JSON.stringify({ t: "stationReject", reason: String(res.reason || "Remplacement refusé.") })); } catch {}
        }
      } catch {}
      return;
    }
    if (msg.t === "stationCancelReplace") {
      try {
        const map = String(mapId || "").toLowerCase();
        if (!hasStationMap(map)) return;
        const res = handleStationCancelReplace(
          { map, slot: msg.slot },
          stationWho(),
        );
        if (res.status === "ok") {
          try { ws.send(JSON.stringify({ t: "stationReplaceCancelOk", map, slot: res.slot, resourceId: res.resourceId })); } catch {}
          broadcastStation(map);
        } else {
          try { ws.send(JSON.stringify({ t: "stationReject", reason: String(res.reason || "Annulation refusée.") })); } catch {}
        }
      } catch {}
      return;
    }
    if (msg.t === "baseRepair") {
      const reply = (obj) => { try { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); } catch {} };
      const deny = (reason) => reply({ t: "baseRepairDenied", reason });
      if (!authed || !accountId || state.instance === true) { deny("Connecte-toi pour réparer."); return; }
      const now = Date.now();
      if (now < Number(state._baseRepairAt || 0) + BASE_REPAIR.cooldownMs) return;
      state._baseRepairAt = now;
      const map = mapOfKey(String(mapId || ""));
      baseRepairSpot(map).then((spot) => {
        if (!spot) { deny("Pas de station de réparation ici."); return; }
        const room = rooms.get(rk());
        if (!room || !room.has(id)) { deny("Réparation indisponible."); return; }
        // Profil de combat à jour (PV / bouclier max, compte et firme), comme
        // avant chaque soin de compétence.
        try { refreshCombatProfile(state, accountId, mapId); } catch {}
        const faction = String(state?._account?.faction || "").toLowerCase();
        if (faction !== spot.faction) { deny("Station réservée à sa firme."); return; }
        if (state.dead === true || state.pvpDead === true || !(Number(state.hp) > 0)) { deny("Vaisseau détruit."); return; }
        if (state._posOk !== true || Math.hypot(Number(state.x) - spot.x, Number(state.y) - spot.y) > BASE_REPAIR.range) {
          deny("Approche-toi de la station de réparation."); return;
        }
        const hpMax = Math.max(0, Number(state.hpMax) || 0);
        const shMax = Math.max(0, Number(state.shMax) || 0);
        const { missHp, missSh, cost } = baseRepairCost(state.hp, hpMax, state.sh, shMax);
        if (!(missHp > 0) && !(missSh > 0)) { deny("Vaisseau déjà en parfait état."); return; }
        const paid = spendBaseRepairCredits(accountId, cost);
        if (!paid.ok) { reply({ t: "baseRepairDenied", reason: paid.reason, cost }); return; }
        state.hp = hpMax;
        state.sh = shMax;
        // Canal soin habituel : le jeu adopte les PV serveur (healSeq) et
        // affiche les +X, visibles aussi par les autres joueurs.
        if (missHp > 0) emitAbilityEvent(room, { t: "skillFx", skill: "ability_base_repair", phase: "heal", by: id, target: id, amount: missHp, at: now, until: now });
        if (missSh > 0) emitAbilityEvent(room, { t: "skillFx", skill: "ability_base_repair", phase: "heal", by: id, target: id, amount: missSh, shield: true, at: now, until: now });
        reply({ t: "baseRepairOk", cost, credits: paid.credits, revision: paid.revision, hp: missHp, sh: missSh });
        try { console.log(`[multi:base] réparation ${state.pseudo || id} sur ${map} : ${cost} crédits`); } catch {}
      }).catch(() => deny("Réparation indisponible."));
      return;
    }
    if (msg.t === "stationRepair") {
      try {
        const map = String(mapId || "").toLowerCase();
        if (!hasStationMap(map)) return;
        const res = handleStationRepair({ map }, stationWho());
        if (res.status === "ok") {
          broadcastStation(map);
        } else {
          try { ws.send(JSON.stringify({ t: "stationReject", reason: String(res.reason || "Réparation refusée.") })); } catch {}
        }
      } catch {}
      return;
    }
    if (msg.t === "stationDeflectToggle") {
      try {
        const map = String(mapId || "").toLowerCase();
        if (!hasStationMap(map)) return;
        const res = handleStationDeflectToggle({ map }, stationWho());
        if (res.status === "ok") {
          broadcastStation(map);
        } else {
          try { ws.send(JSON.stringify({ t: "stationReject", reason: String(res.reason || "Déflecteur inchangé.") })); } catch {}
        }
      } catch {}
      return;
    }
    if (msg.t === 'hangarArrival') {
      handleHangarArrivalRequest(ws, { id, state }, authed ? accountId : null, rk(),
        String(msg.hangarId || '').slice(0, 64), next => { mapId = next; });
      return;
    }
    if (msg.t === "pos") {
      // Instance perso : aucune présence partagée (le client ne devrait
      // déjà plus envoyer de pos en gate).
      if (state.instance === true) return;
      if (!authed || !accountId) return;
      const requestedMap = String(msg.map || mapId).toLowerCase();
      if (requestedMap !== mapId) {
        if (!changeMap(requestedMap)) { correctState(); return; }
        if (isRaidMap(requestedMap)) state._lowKey = lowInstanceFor(id, requestedMap);
        removeFromAllRooms(id);
        mapId = requestedMap;
        state._trail = null;
        // Changement de map : les auras posées ne traversent pas.
        // Techs (buffs perso) : conservées si encore valides.
        preserveTechAurasAcrossMapChange(state);
        roomFor(rk()).set(id, { ws, state });
        ensureNpcSim(rk());
        sendBoxSync(ws, rk());
      }
      if (msg.rsh === 1) grantRestartShield(state, Date.now());
      else if (state._rshOn === true) endRestartShield(state, Date.now());
      syncSwapFx(state, msg, Date.now());
      const profile = refreshCombatProfile(state, accountId, mapId, msg);
      if (!profile) return;
      syncMovementAbility(state, profile, Date.now(), (k) => movementTarget(k));
      // Vitesse de l'equipement + aptitude autorisee, selon le temps serveur.
      // Les timestamps et vmax du client n'accordent aucun droit de mouvement.
      const declaredVmax = movementSpeed(state, profile, Date.now());
      const nextVx = Number(msg.vx), nextVy = Number(msg.vy);
      if (Number.isFinite(nextVx) && Number.isFinite(nextVy)) {
        const speed = Math.hypot(nextVx, nextVy);
        const scale = speed > declaredVmax ? declaredVmax / speed : 1;
        state.vx = nextVx * scale;
        state.vy = nextVy * scale;
      }
      let movementAccepted = false;
      const nx = Number(msg.x), ny = Number(msg.y);
      if (Number.isFinite(nx) && Number.isFinite(ny)) {
        const nowMove = Date.now();
        // Mort confirmée par le jeu (pos dead:true) : condition de toute
        // réparation. Sans ça, les positions parties AVANT que la victime
        // n'apprenne sa mort (dead:false, toujours en vol) la ressuscitaient
        // sur place (10 % PV + ISH 3 s) : mort invisible, kills et
        // récompenses à répétition.
        const deadOnServer = state.pvpDead === true || !(state.hp > 0);
        if (!deadOnServer) state._deathAck = false;
        else if (msg.dead === true) state._deathAck = true;
        const revival = msg.dead !== true && deadOnServer && state._deathAck === true
          && ((state._arrival?.revive === true && validArrival(state._arrival, nx, ny, nowMove))
            || reviveArrival(serverMaps, state, mapId, state._account.faction, nx, ny));
        const legitJump = validArrival(state._arrival, nx, ny, nowMove) || !!revival;
        if (legitJump) {
          movementAccepted = true;
          state.teleportSeq = (state.teleportSeq || 0) + 1;
          state.x = nx;
          state.y = ny;
          state._posOk = true;
          state._rejPos = null;
          state._arrival = null;
          state.moveBuck = 0;
          state.moveBuckT = Date.now();
          if (revival) {
            state.hp = Math.max(1, Math.floor(state.hpMax * 0.1));
            state.sh = Math.floor(state.shMax * 0.1);
            state.dead = false;
            state.pvpDead = false;
            state._deathAck = false;
            // Nouvelle vie : une nouvelle mort pourra de nouveau être récompensée.
            state._killAwarded = false;
            state.healBudHp = 0;
            state.healBudSh = 0;
            state.healBudT = nowMove;
            state.dmgBlockUntil = nowMove + 500;
            state.ishUntil = nowMove + 3000;
            state.portalCdUntil = nowMove + 5000;
          }
        } else if (acStaleCorrection(state, msg)) {
          // Position envoyee avant que le client ait applique la derniere
          // correction (latence mobile) : ignoree, sans violation ni nouveau
          // rollback. Sans ce filtre, chaque correction faisait rejeter les
          // paquets en vol et relancait une correction : boucle sans fin.
          // Correction ignoree (chargement, changement de map) : on la renvoie.
          if (nowMove - Number(state._correctionAt || 0) >= AC.STALE_CORRECTION_RESEND_MS) correctState();
          movementAccepted = null;
        } else {
          // Décision de déplacement : voir SCRIPTS/ANTICHEAT.js (testable).
          const mv = takeMovement(state, profile, nx, ny, nowMove,
            movementTarget(dashTargetKey(state, profile, nowMove)));
          state.x = mv.x;
          state.y = mv.y;
          movementAccepted = mv.accepted;
          // Diagnostic (affichage admin seulement, aucun droit accordé) : la
          // vitesse et la formation que le client croit avoir, face à celles
          // du compte serveur. Un écart constant désigne une désynchro de
          // compte (formation, minerai de vitesse) plutôt qu'une triche.
          const lastViolation = state._security?.last;
          if (!mv.accepted && lastViolation?.at === nowMove && lastViolation.kind === "movement") {
            const clientVmax = Number(msg.vmax);
            if (Number.isFinite(clientVmax)) lastViolation.clientSpeed = Math.round(clientVmax);
            if (typeof msg.dform === "string") lastViolation.clientFormation = String(msg.dform).slice(0, 32);
            lastViolation.serverFormation = String(profile.formationId || "standard");
            const speedUpgrade = state._account?.upgrades?.speed;
            lastViolation.serverSpeedOre = Number(speedUpgrade?.stock) > 0 ? String(speedUpgrade.ore || "") : "";
          }
        }
      }
      if (movementAccepted === false) { stopRejectedMotion(state); correctState(); }
      else if (movementAccepted) {
        state.motionBlocked = false;
        // Première position valide reçue (DÉPART effectif) : le vaisseau
        // devient visible aux autres. Couvre aussi le cas nominal (petit
        // déplacement depuis le spawn, sans téléport) qui ne passait pas
        // par la branche legitJump.
        state._posOk = true;
      }
      if (Number.isFinite(Number(msg.angle))) state.angle = Number(msg.angle);
      // Position retenue (ou rejetee) : ajoutee a la trace relayee aux autres.
      if (movementAccepted !== null) pushMotionSample(state, msg.ct);
      // B02 actifs (bonus de groupe) : ids validés, diffusés au groupe.
      if (!authed && typeof msg.pseudo === "string" && msg.pseudo.trim()) state.pseudo = String(msg.pseudo).slice(0, 20);
      state.dead = state.pvpDead === true || !(state.hp > 0);
      // CPU CL04K-XL : vaisseau masqué aux autres (point minimap conservé).
      // Activation payée par 1 unité CL04K-XL (message extraUse) ; sans
      // activation payée, cloakCpu reste refusé.
      // Carte à camouflage interdit : toute activation est ignorée.
      const cloakDeniedMap = NO_CLOAK_MAPS.has(String(mapId || "").toLowerCase());
      if (typeof msg.cloakCpu === "boolean") {
        const paidKey = String(accountId || "");
        if (state.dead === true) cpuCloakPaid.delete(paidKey);
        // Vraie sortie (hors carte interdite / gate) : l'activation est consommée.
        if (state.cloakCpu === true && msg.cloakCpu === false && !cloakDeniedMap && state.instance !== true) cpuCloakPaid.delete(paidKey);
        let wantCloak = cloakDeniedMap ? false : msg.cloakCpu;
        if (wantCloak && !cpuCloakPaid.has(paidKey)) {
          wantCloak = false;
          const nowDeny = Date.now();
          if (nowDeny >= Number(state._cloakDenyAt || 0)) {
            state._cloakDenyAt = nowDeny + 3000;
            sendExtraStock(ws, "cloak", { ok: false, stock: Number(state._account?.extras?.cloak) || 0 });
          }
        }
        state.cloakCpu = wantCloak;
      }
      // Camouflage d'aptitude : masque aussi le point sur la mini-carte.
      // Le CPU reste distinct ; les NPC reçoivent l'union des deux états.
      if (typeof msg.cloaked === "boolean") {
        const nowCloak = Date.now();
        if (cloakDeniedMap) state._cloakUntil = 0;
        else if (msg.cloaked && !state.cloaked && profile.cloakSkill && nowCloak >= Number(state._jamUntil || 0) && nowCloak >= Number(state._cloakCdUntil || 0)) {
          state._cloakUntil = nowCloak + (Number(profile.cloakSkill.durationSec) || 30) * 1000;
          state._cloakCdUntil = nowCloak + profileAbilityCooldown(Number(profile.cloakSkill.cooldownSec) || 240, profile) * 1000;
        }
        state.cloaked = msg.cloaked && nowCloak >= Number(state._jamUntil || 0) && nowCloak < Number(state._cloakUntil || 0);
      }
      // Le client signale seulement sa présence dans un cercle protégé ; la
      // protection effective (state.safe, lue par tout le combat) est serveur.
      if (typeof msg.safe === "boolean") state.safeClaim = msg.safe;
      state.safe = playerZna(state, npcSims.get(rk()), Date.now());
      if (Number.isFinite(Number(msg.hpPct))) state.hpPct = Math.max(0, Math.min(1, Number(msg.hpPct)));
      if (Number.isFinite(Number(msg.shPct))) state.shPct = Math.max(0, Math.min(1, Number(msg.shPct)));
      if (typeof msg.collectUid === "string") state.collectUid = String(msg.collectUid).slice(0, 64);
      if (typeof msg.collectPet === "boolean") state.collectPet = msg.collectPet;
      if (typeof msg.bg === "boolean") state.bg = msg.bg;
      if (typeof msg.bot === "boolean") state.bot = msg.bot;
      if (typeof msg.atk === "boolean") state.atk = msg.atk;
      if (msg.combat === "npc" || msg.combat === "player" || msg.combat === "") state.combat = msg.combat;
      if (typeof msg.targetName === "string") state.targetName = String(msg.targetName).slice(0, 64);
      if (typeof msg.lockedTarget === "string") {
        state.lockedTarget = msg.lockedTarget.slice(0, 64);
        const room = rooms.get(rk());
        for (const skill of Object.keys(state._abilityFx || {})) {
          if (isLinkedRepair(skill) && state._abilityFx[skill]?.target
            && state._abilityFx[skill].target !== state.lockedTarget) {
            breakRepairLink(state, skill, room, id, Date.now());
          }
        }
      }
      if (Number.isFinite(Number(msg.targetHpPct))) state.targetHpPct = Math.max(0, Math.min(1, Number(msg.targetHpPct)));
      if (Number.isFinite(Number(msg.targetShPct))) state.targetShPct = Math.max(0, Math.min(1, Number(msg.targetShPct)));
      if (Number.isFinite(Number(msg.targetHpMax))) state.targetHpMax = Math.max(0, Math.min(1e12, Math.round(Number(msg.targetHpMax))));
      if (Number.isFinite(Number(msg.targetShMax))) state.targetShMax = Math.max(0, Math.min(1e12, Math.round(Number(msg.targetShMax))));
      if (Number.isFinite(Number(msg.tx))) state.tx = Math.round(Number(msg.tx));
      if (Number.isFinite(Number(msg.ty))) state.ty = Math.round(Number(msg.ty));
      // Destination de deplacement (prediction cote receveur). Bornee large
      // (monde + marges), jamais de kick (lags = faux positifs).
      if (movementAccepted) {
        if (typeof msg.moving === "boolean") state.moving = msg.moving;
        if (Number.isFinite(Number(msg.mx))) state.mx = Math.max(-100000, Math.min(100000, Math.round(Number(msg.mx))));
        if (Number.isFinite(Number(msg.my))) state.my = Math.max(-100000, Math.min(100000, Math.round(Number(msg.my))));
      }
      if (typeof msg.ammo === "string" && msg.ammo) state.ammo = String(msg.ammo).slice(0, 16);
      if (Number.isFinite(Number(msg.drones))) state.drones = Math.max(0, Math.min(12, Math.round(Number(msg.drones))));
      if (typeof msg.dform === "string" && msg.dform) state.dform = String(msg.dform).slice(0, 32);
      if (Number.isFinite(Number(msg.fint))) state.fint = Math.max(0.05, Math.min(6, Number(msg.fint)));
      if (Number.isFinite(Number(msg.bspd))) state.bspd = Math.max(500, Math.min(20000, Number(msg.bspd)));
      if (typeof msg.dslots === "string" && msg.dslots) state.dslots = String(msg.dslots).slice(0, 256);
      if (Number.isFinite(Number(msg.gg))) state.gg = Math.max(0, Math.min(127, Math.floor(Number(msg.gg))));
      if (typeof msg.alt === "boolean") state.alt = msg.alt;
      if (Number.isFinite(Number(msg.shots))) state.shots = Math.max(0, Math.floor(Number(msg.shots)));
      if (typeof msg.rank === "string" && msg.rank) state.rank = String(msg.rank).slice(0, 64);
      if (typeof msg.firm === "string" && msg.firm) state.firm = String(msg.firm).slice(0, 16);
      // Titre affichable : id validé côté affichage, jamais de HTML (slice + whitelist UI).
      if (typeof msg.title === "string") state.title = String(msg.title).slice(0, 32);
      if (typeof msg.showTitle === "boolean") state.showTitle = msg.showTitle === true;
      // Texte/couleur transmis (cadeaux admin) : texte brut, couleur hexadécimale.
      if (typeof msg.titleT === "string") state.titleT = String(msg.titleT);
      if (typeof msg.titleC === "string") state.titleC = /^#[0-9a-fA-F]{6}$/.test(msg.titleC.trim()) ? msg.titleC.trim().toLowerCase() : "";
      if (typeof msg.dind === "string" && msg.dind) state.dind = String(msg.dind).slice(0, 256);
      if (typeof msg.ficon === "string" && msg.ficon) state.ficon = String(msg.ficon).slice(0, 128);
      if (typeof msg.mind === "string" && msg.mind) state.mind = String(msg.mind).slice(0, 128);
      if (Number.isFinite(Number(msg.rseq))) state.rseq = Math.max(0, Math.floor(Number(msg.rseq)));
      // Montée de niveau (visuel seul) : compteur du client relayé tel quel.
      if (Number.isFinite(Number(msg.lvseq))) state.lvseq = Math.max(0, Math.min(1e6, Math.floor(Number(msg.lvseq))));
      // Robots réparateurs (visuel seul) : le client répare en ce moment.
      if (msg.rep === 0 || msg.rep === 1) state.rep = msg.rep === 1;
      if (typeof msg.rkind === "string" && msg.rkind) state.rkind = String(msg.rkind).slice(0, 16);
      if (Number.isFinite(Number(msg.rspd))) state.rspd = Math.max(500, Math.min(20000, Math.round(Number(msg.rspd))));
      // PvP : PV serveur autoritaires.
      // - Les BAISSES via pos sont adoptees aussitot (cliquet bas : les
      //   degats NPC locaux repercutent, sinon dieu du PvP).
      // - Les MONTEES (robot reparateur, reparations, regen bouclier) sont
      //   aussi suivies (plafonnees au max) : sans ca, le pool serveur
      //   restait bas apres un soin local et le prochain coup NPC
      //   reimposait l'ancien pool au client (vie "qui revient en arriere
      //   apres reparation"). Montees suspectes (>50 % du max hors revive)
      //   loggees, sans kick (serveur prive : pas de faux positif).
      {
        const hm = profile.hpMax;
        syncDisruptorEffects(rooms.get(rk()), npcSims.get(rk()), Date.now());
        const sm = state.shMax;
        // Télémétrie : pools absurdes (= hpMax forgé, dieu du PvP).
        if ((hm > 50e6 || sm > 50e6) && acStrike(state, "poolStrike", 10)) {
          try { console.log(`[multi:anticheat] pool suspect ${state.pseudo} (hpMax ${hm}, shMax ${sm})`); } catch {}
        }
        const cHp = Math.max(0, Math.min(hm, hm * Math.max(0, Math.min(1, Number(msg.hpPct ?? 1)))));
        const cSh = Math.max(0, Math.min(sm, sm * Math.max(0, Math.min(1, Number(msg.shPct ?? 1)))));
        // Budget de remontée (horloge serveur) : les réparations légitimes
        // sont graduelles, la vie figée pleine (Cheat Engine) est étouffée.
        const nowH = Date.now();
        const hDt = Math.max(0, Math.min(5, (nowH - Number(state.healBudT || 0)) / 1000));
        state.healBudT = nowH;
        state.healBudHp = Math.min(hm * HEAL_BUDGET_CAP, Number(state.healBudHp || 0) + hm * HEAL_BUDGET_RATE * hDt);
        state.healBudSh = Math.min(sm * HEAL_BUDGET_CAP, Number(state.healBudSh || 0) + sm * HEAL_BUDGET_RATE * hDt);
        const healTake = (cur, want, max, key) => acHealTake(state, cur, want, max, key);
        if (state.dead === true || state.pvpDead === true) {
          state.hp = 0;
          state.sh = 0;
        } else {
          // Blackout : un coup vient d'être appliqué (dmgBlockUntil) — les
          // remontées sont ignorées le temps que la victime l'adopte
          // (snapshot 20 Hz). Sinon un soin effacerait le coup avant son
          // adoption : chiffres affichés côté tireur, barre immobile.
          // Les baisses restent acceptées. Cohérent avec le jeu (pas de
          // soin efficace sous le feu direct).
          // Coups pas encore pris en compte par le jeu (pvpSeen / npcSeen en
          // retard sur pvpAt / npcSeq) : sa vie déclarée est périmée, aucune
          // remontée n'est acceptée. Avant, seuls 500 ms étaient protégés et
          // un jeu en retard (latence, image ratée) effaçait les dégâts PvP.
          const hitsPending = (msg.pvpSeen !== undefined && Number(msg.pvpSeen) < Number(state.pvpAt || 0))
            || (msg.npcSeen !== undefined && Number(msg.npcSeen) < Number(state.npcSeq || 0));
          const blocked = hitsPending || Date.now() < Number(state.dmgBlockUntil || 0);
          const backupActive = tempestBackupActive(state, nowH);
          const abilityHealCurrent = Number(msg.abilityHealSeq || 0) === Number(state._abilityHealSeq || 0);
          // Mort annoncée par le jeu lui-même (vie à 0) : toujours acceptée,
          // même si son compteur de soins est en retard. Se déclarer mort ne
          // peut que desservir le joueur. Avant, un soin serveur (Solace de
          // groupe…) pas encore adopté gardait le serveur « vivant » : la
          // réparation vers la base était refusée, le joueur renvoyé sur la
          // map de sa mort (QZ), où il explosait une 2e fois.
          if (!backupActive && msg.dead === true && !(cHp > 0)) state.hp = 0;
          else if (!backupActive && abilityHealCurrent && cHp < state.hp) state.hp = cHp;
          else if (!backupActive && cHp > state.hp && !blocked) {
            if (cHp - state.hp > hm * 0.5) {
              state.healWarn = Number(state.healWarn || 0) + 1;
              if (state.healWarn % 10 === 1) {
                try { console.log(`[multi:anticheat] soin suspect ${state.pseudo} (+${Math.round(cHp - state.hp)} HP en un pos, max ${hm})`); } catch {}
              }
            }
            // Plafonné au budget (voir ci-dessus).
            state.hp = healTake(state.hp, cHp, hm, "healBudHp");
          }
          // Pendant un changement rapide de formation, le client peut déjà
          // exprimer shPct avec son nouveau maximum alors que le profil compte
          // du serveur utilise encore l'ancien. Ne jamais convertir ce ratio
          // avec le mauvais maximum (Cœur -> Foreuse -> Cœur donnait ~4 000).
          const shieldStateCurrent = shieldTelemetryIsCurrent(state, profile, msg);
          if (shieldStateCurrent && abilityHealCurrent && cSh < state.sh) state.sh = cSh;
          else if (shieldStateCurrent && cSh > state.sh && !blocked) {
            if (sm > 0 && cSh - state.sh > sm * 0.5) {
              state.healWarn = Number(state.healWarn || 0) + 1;
              if (state.healWarn % 10 === 1) {
                try { console.log(`[multi:anticheat] soin suspect ${state.pseudo} (+${Math.round(cSh - state.sh)} SH en un pos, max ${sm})`); } catch {}
              }
            }
            state.sh = healTake(state.sh, cSh, sm, "healBudSh");
          }
        }
      }
      if (state.hp <= 1 && Date.now() < Number(state._tempestBackupRequestedUntil || 0)) {
        triggerTempestBackup(state, rooms.get(rk()), Date.now(), true);
      }
      if (!(state.hp > 0) && !triggerPaladin(state, Date.now(), event => emitAbilityEvent(rooms.get(rk()), event)) && !triggerTempestBackup(state, rooms.get(rk()), Date.now())) { state.pvpDead = true; state.dead = true; }
      // Mort annoncée par le jeu lui-même dans ce paquet : vaut confirmation
      // (la réparation suivante est acceptée sans attendre un 2e paquet).
      if (msg.dead === true && (state.pvpDead === true || !(state.hp > 0))) state._deathAck = true;
      if (msg.peta === 1 || msg.peta === 0) state.peta = profile.petOwned && msg.peta === 1 ? 1 : 0;
      if (Number.isFinite(Number(msg.petl))) state.petl = Math.max(1, Math.min(32, Math.round(Number(msg.petl))));
      if (Number.isFinite(Number(msg.petx)) && Number.isFinite(Number(msg.pety))) {
        // Laisse PET : le pet colle son vaisseau. Sans ça, petx/pety forgés
        // sur chaque box = ramassage de toute la map (boxes validées dessus).
        const ppx = Math.round(Number(msg.petx)), ppy = Math.round(Number(msg.pety));
        const ldx = ppx - Number(state.x), ldy = ppy - Number(state.y);
        if (ldx * ldx + ldy * ldy <= PET_LEASH * PET_LEASH) {
          state.petx = ppx;
          state.pety = ppy;
        }
      }
      if (Number.isFinite(Number(msg.petd))) state.petd = Math.round(Number(msg.petd) * 100) / 100;
      // Triple barrage : deux positions visuelles, uniquement pendant le cast validé.
      const tbrActive = state.peta === 1 && !state.dead && !state.pvpDead
        && state._abilityFx?.ability_zephyr_tbr?.until > Date.now();
      const holoFx = state._abilityFx?.ability_mimesis_hologram;
      state.holoClones = holoFx?.clonesStarted && holoFx.until > Date.now() && Array.isArray(msg.holoClones)
        ? msg.holoClones.slice(0, 4).filter(c => Array.isArray(c) && c.length === 4 && typeof c[0] === "string"
          && c.slice(1).every(Number.isFinite) && Math.hypot(c[1] - state.x, c[2] - state.y) <= 3000)
          .map(c => [c[0].slice(0, 48), c[1], c[2], c[3]]) : [];
      state.tbrClones = tbrActive && Array.isArray(msg.tbrClones)
        ? msg.tbrClones.slice(0, 2).filter(c => Array.isArray(c) && c.length === 3
          && c.every(n => Number.isFinite(Number(n)))
          && Math.hypot(Number(c[0]) - Number(state.x), Number(c[1]) - Number(state.y)) <= PET_LEASH)
          .map(c => [Math.round(Number(c[0])), Math.round(Number(c[1])), Math.round(Number(c[2]) * 100) / 100]) : [];
      if (typeof msg.petn === "string") state.petn = String(msg.petn).slice(0, 32);
      if (typeof msg.petdz === "string") state.petdz = String(msg.petdz).slice(0, 48);
      if (typeof msg.petf === "string") state.petf = String(msg.petf).slice(0, 16);
      // PV du PET (lock info allie) : 0..1 declare, jamais de montee serveur.
      if (Number.isFinite(Number(msg.petHp))) state.petHp = Math.max(0, Math.min(1, Number(msg.petHp)));
      if (Number.isFinite(Number(msg.petSh))) state.petSh = Math.max(0, Math.min(1, Number(msg.petSh)));
      // Pool PV du PET (degats PvP) : meme regles que le pool joueur.
      if (profile.petOwned) {
        const phm = profile.petHpMax;
        const psm = profile.petShMax;
        const cPHp = Math.max(0, Math.min(phm, phm * Math.max(0, Math.min(1, Number(msg.petHp ?? 1)))));
        const cPSh = Math.max(0, Math.min(psm, psm * Math.max(0, Math.min(1, Number(msg.petSh ?? 1)))));
        if (!state._petInit) {
          state.petHpM = phm;
          state.petShM = psm;
          state.petPoolHp = Math.min(phm, Number(state._account.pet.hp) || 0);
          state.petPoolSh = Math.min(psm, Math.max(0, Number(state._account.pet.sh ?? psm) || 0));
          state._petInit = true;
          state.petDead = !(state.petPoolHp > 0);
        } else if (!(cPHp > 0)) {
          state.petPoolHp = 0;
          state.petPoolSh = 0;
        } else if (!(state.petPoolHp > 0)) {
          // Réparation enregistrée dans le compte (10 %), jamais un ratio
          // arbitraire dans pos. L'économie sera migrée séparément.
          if (state._account.revision !== state._petDeathRevision && state._account.pet.active === false
            && Number(state._account.pet.hp) > 0) {
            state.petPoolHp = Math.min(phm * 0.1, Number(state._account.pet.hp));
            state.petPoolSh = 0;
            state.petDead = false;
          }
        } else {
          if (cPHp < state.petPoolHp) state.petPoolHp = cPHp;
          if (cPSh < state.petPoolSh) state.petPoolSh = cPSh;
          // Regeneration legitime du REX : G-REP repare jusqu'a 6,56 %/s et le
          // bouclier recharge a 5 %/s. Les valeurs arrivent par paliers de
          // 1 s, donc on utilise un petit budget accumule plutot qu'un cliquet
          // strictement descendant qui figeait les barres multijoueur.
          const syncNow = Date.now();
          const syncDt = Math.max(0, Math.min(2, (syncNow - Number(state._petRegenAt || syncNow)) / 1000));
          state._petRegenAt = syncNow;
          state._petHpRegenBudget = Math.min(phm * 0.066, Math.max(0, Number(state._petHpRegenBudget) || 0) + phm * 0.066 * syncDt);
          state._petShRegenBudget = Math.min(psm * 0.055, Math.max(0, Number(state._petShRegenBudget) || 0) + psm * 0.055 * syncDt);
          if (cPHp > state.petPoolHp && state._petHpRegenBudget > 0) {
            const gain = Math.min(cPHp - state.petPoolHp, state._petHpRegenBudget);
            state.petPoolHp += gain;
            state._petHpRegenBudget -= gain;
          }
          if (cPSh > state.petPoolSh && state._petShRegenBudget > 0
            && syncNow - Number(state.petPvpAt || 0) >= 5000) {
            const gain = Math.min(cPSh - state.petPoolSh, state._petShRegenBudget);
            state.petPoolSh += gain;
            state._petShRegenBudget -= gain;
          }
        }
        state.petHpM = phm; state.petShM = psm;
        state.petPoolHp = Math.min(phm, state.petPoolHp);
        state.petPoolSh = Math.min(psm, state.petPoolSh);
        if (!(state.petPoolHp > 0)) {
          state.petDead = true;
          state._petDeathRevision ??= state._account.revision;
        } else state._petDeathRevision = null;
      }
      state.updatedAt = Date.now();
    }
  });

  // Groupes : départ propre + amis : présence hors ligne.
  const onPeerGone = () => {
    try {
      socialPeerGone(id, {
        id, state, authed,
        send: () => {},
        sendTo: (pid, obj) => sendToPeer(pid, obj),
        findByPseudo: (pseudo) => findPeerByPseudo(pseudo),
        describe: (pid) => describePeer(pid),
      });
    } catch {}
    try { if (authed && accountId) notifyFriendPresence(accountId, false); } catch {}
  };
  ws.on("close", (code, reason) => {
    allWs.delete(ws);
    adminMovers.delete(ws);
    if (code !== 1000 && code !== 1001) {
      console.log(`[multi:connection] ${id} closed ${code}: ${String(reason).slice(0, 120)}`);
    }
    if (authed && accountSockets.get(id) !== ws) return;
    accountSockets.delete(id);
    chatLastById.delete(id); friendPingLast.delete(id); clanChatLast.delete(id);
    clanChatLast.delete(`${id}:notify`); clanChatLast.delete(`${id}:diplo`);
    if (String(id).startsWith("u_")) schedulePeerGrace(id, { state, authed, accountId });
    else { onPeerGone(); removeFromAllRooms(id); }
  });
  ws.on("error", () => { try { ws.close(); } catch {} });
});

// Enchères partagées : clôture à chaque heure pile de Paris (:00),
// gagnants livrés puis nouveau cycle pour tous.
function rollAuctions() {
  try {
    const rolled = pollAuctionCycle();
    if (!rolled) return;
    broadcastAll(JSON.stringify(rolled.sync));
    console.log(`[multi:auction] cycle ${rolled.cycle} clôturé (${rolled.sold.length} lots vendus).`);
  } catch (err) {
    console.warn("[multi:auction]", err?.message || err);
  }
}
setInterval(rollAuctions, 5000);
setAuctionBidHandler((bid, who) => {
  // Clôture de l'heure annoncée AVANT toute mise de l'heure suivante.
  rollAuctions();
  const out = handleAuctionBid(bid, who);
  if (out.ok) broadcastAll(JSON.stringify({ t: "auctionLot", cycle: bid.cycle, lot: out.lot }));
  return out;
});

// Enchères partagées : heartbeat 60 s (garde-fou : les clients en
// instance perso restent synchronisés même sans mises dans l'heure).
setInterval(() => {
  try {
    broadcastAll(JSON.stringify(getAuctionSync()));
  } catch {}
}, 60000);

// Respawn des box gere meme si aucun joueur n'est present sur la carte.
setInterval(() => {
  const now = Date.now();
  for (const [mapId, queue] of boxRespawns) {
    const set = boxRooms.get(mapId);
    if (!set) continue;
    const sim = npcSims.get(mapId);
    for (let i = queue.length - 1; i >= 0; i--) {
      const pending = queue[i];
      if (!pending || Number(pending.at) > now) continue;
      queue.splice(i, 1);
      if (set.has(pending.uid)) continue;
      const cfg = COLLECTABLE_TYPES[pending.type] || {};
      // Event terminé entre-temps (ex : Pumpkin hors Halloween) : pas de respawn.
      if (!collectableEventOn(cfg)) continue;
      const pos = randomBoxPosition(sim && typeof sim.then !== "function" ? sim : null);
      const box = { type: pending.type, ...pos };
      set.set(pending.uid, box);
      const room = rooms.get(mapId);
      if (room?.size) broadcastRoom(room, JSON.stringify({ t: "box", op: "spawn", box: { uid: pending.uid, ...box } }));
    }
    if (!queue.length) boxRespawns.delete(mapId);
  }
}, 250);

// Box d'event : apparition / disparition en direct (toutes les 5 s), sans
// restart — les rooms ne sont construites qu'une fois. Pumpkin Box pendant
// Halloween, Winter Gift Box pendant l'hiver, Thanksgiving Box du 23 au 29/11.
setInterval(() => {
  for (const type of ["Pumpkin_Box", "Winter_Gift_Box", "Thanksgiving_Box", ...Object.values(BOOTY_KEY_TYPES).map((k) => k.boxType)]) {
    try {
      const cfg = COLLECTABLE_TYPES[type];
      if (!cfg) continue;
      const active = collectableEventOn(cfg);
      for (const [mapId, set] of boxRooms) {
        if (!(set instanceof Map)) continue;
        const has = [...set.values()].some((b) => b && b.type === type);
        const room = rooms.get(mapId);
        if (active && !has) {
          if (!collectableAllowedOnMap(cfg, mapOfKey(mapId))) continue;
          const sim = npcSims.get(mapId);
          const qty = Math.max(0, Math.floor(Number(cfg.qty) || 0));
          for (let index = 0; index < qty; index++) {
            const uid = `${type}#${index}`;
            if (set.has(uid)) continue;
            const pos = randomBoxPosition(sim && typeof sim.then !== "function" ? sim : null);
            const box = { type, ...pos };
            set.set(uid, box);
            if (room?.size) broadcastRoom(room, JSON.stringify({ t: "box", op: "spawn", box: { uid, ...box } }));
          }
        } else if (has && (!active || !collectableAllowedOnMap(cfg, mapOfKey(mapId)))) {
          // Event fini, ou box interdite sur cette map (ex : instance Low /
          // QZ qui en avait reçu à tort) : retirée en direct.
          const gone = [];
          for (const [uid, b] of set) {
            if (b && b.type === type) { set.delete(uid); gone.push(uid); }
          }
          const queue = boxRespawns.get(mapId);
          if (Array.isArray(queue)) {
            for (let i = queue.length - 1; i >= 0; i--) {
              if (queue[i]?.type === type) queue.splice(i, 1);
            }
          }
          if (gone.length && room?.size) broadcastRoom(room, JSON.stringify({ t: "box", op: "unspawn", uids: gone }));
        }
      }
    } catch {}
  }
}, 5000);

// Bonus bases du clan (temps réel, toutes maps) : cache 1 s, partagé par
// tous les snapshots — quelques octets par message.
let clanBaseCache = { at: 0, list: [] };
function getCachedClanBaseBonuses(now) {
  try {
    if (now - clanBaseCache.at > 1000 || !Array.isArray(clanBaseCache.list)) {
      clanBaseCache = { at: now, list: getClanBaseBonuses() || [] };
    }
    return clanBaseCache.list;
  } catch { return []; }
}
// Proprios des bases construites (toutes maps) : même cache 1 s.
let stationOwnCache = { at: 0, list: [] };
function getCachedStationOwners(now) {
  try {
    if (now - stationOwnCache.at > 1000 || !Array.isArray(stationOwnCache.list)) {
      stationOwnCache = { at: now, list: getStationOwners() || [] };
    }
    return stationOwnCache.list;
  } catch { return []; }
}

// Broadcast + simu NPC 20 Hz par room, uniquement aux sockets ouvertes.
// Les NPC inactifs a plus de 2 000 unites voyagent a 1 Hz, repartis sur les ticks ;
// leur simulation reste à 20 Hz et les NPC actifs/proches restent toujours
// dans chaque snapshot. Les joueurs lointains restent, eux, à 10 Hz.
// Défense de la Base de Combat : chaque module laser/roquette tire seul sur
// les joueurs hostiles (rouges) non camouflés à sa portée. Appelée à 20 Hz
// (les cadences 1 s / 3 s sont gérées par module). Hostilité mise en cache
// 30 s (clan + diplo changent rarement ; évite les lectures DB par tick).
const stationFoeCache = new Map();
// Dernier passage réparation passive par map (throttle ~1 Hz).
const stationPassiveLast = new Map();
function stationFoeCached(ownerClan, ownerFirm, vClan, vFirm) {
  const k = `${ownerClan}|${ownerFirm}|${vClan}|${vFirm}`;
  const e = stationFoeCache.get(k);
  const now = Date.now();
  if (e && now - e.at < 30000) return e.foe;
  let foe = false;
  try { foe = isStationFoe(ownerClan, ownerFirm, vClan, vFirm); } catch {}
  stationFoeCache.set(k, { foe, at: now });
  if (stationFoeCache.size > 200) stationFoeCache.clear();
  return foe;
}
function tickStationDefense(map, room, now) {
  try {
    if (!hasStationMap(map) || !room || !room.size) return;
    const def = getStationDefense(map);
    if (!def || !def.modules.length) return;
    const sim = npcSims.get(map);
    // Compteurs remis à zéro par victime et par tick (comme les NPC) :
    // sinon la victime verrait un total cumulé qui grossit sans fin.
    const hitVictims = new Set();
    for (const mod of def.modules) {
      if (!stationShotReady(map, mod.slot, now)) continue;
      // Ennemi le plus proche à portée : hostile OU bleu qui a tapé
      // (riposte 30 s), en vie, visible, non protégé.
      let best = null, bestPid = "", bestD2 = mod.range * mod.range;
      for (const [pid, pentry] of room) {
        const s = pentry?.state;
        if (!s || s._posOk !== true) continue;
        if (s.pvpDead === true || !(Number(s.hp) > 0)) continue;
        if (s.cloaked === true || s.cloakCpu === true) continue;
        if (s.safe === true || s.serverSafe === true) continue;
        if (Number(s._graceUntil || 0) > now) continue;
        const acct = s._account || null;
        // Clan : état pair (rafraîchi à l'auth), repli DB avec id brut.
        let vClan = cleanClanTag(s?.clanTag);
        if (!vClan) {
          try {
            const raw = String(pid || "").replace(/^u_/i, "");
            vClan = raw ? clanTagOfUser(raw) : "";
          } catch {}
        }
        const vFirm = String(acct?.faction || "").toLowerCase();
        let foe = false;
        try { foe = stationFoeCached(def.clan, def.firm, vClan, vFirm); } catch {}
        if (!foe) {
          // Riposte : le module tire sur le bleu qui a tapé (id pair `u_x`).
          try { foe = isStationRetaliation(map, pid, now) || isStationRetaliation(map, String(acct?.id || ""), now); } catch {}
          if (!foe) continue;
        }
        const dx = Number(s.x) - mod.x, dy = Number(s.y) - mod.y;
        const d2 = dx * dx + dy * dy;
        if (!(d2 <= bestD2)) continue;
        bestD2 = d2;
        best = s;
        bestPid = String(pid);
      }
      if (!best) continue;
      stationShotFired(map, mod.slot, mod.periodMs, now);
      const by = `station:${mod.slot}`;
      const dmg = Math.max(1, Math.round(Number(mod.dmg) * (0.95 + Math.random() * 0.1)));
      const hitNow = Date.now();
      if (best.pvpDead === true || !(Number(best.hp) > 0)) continue;
      if (tempestBackupActive(best, hitNow)) continue;
      if (hitNow < Number(best.ishUntil || 0) || hitNow < Number(best.iemUntil || 0)) continue;
      const scramble = activeAbility(best, "ability_mimesis_scramble", hitNow);
      if (Math.random() < Math.max(0, Math.min(0.9, (Number(best.evade) || 0) + (scramble ? 0.65 : 0)))) continue;
      const wasAlive = Number(best.hp) > 0;
      if (!hitVictims.has(best)) {
        hitVictims.add(best);
        best.npcDamage = 0;
        best.npcHpDamage = 0;
        best.npcShDamage = 0;
      }
      let applied = 0, appliedHp = 0, appliedSh = 0;
      try {
        const res = applyServerAbilityDamage(room, sim, best, dmg, 0, hitNow, by);
        applied = Math.max(0, Math.round(Number(res?.total) || 0));
        appliedHp = Math.max(0, Math.round(Number(res?.hp) || 0));
        appliedSh = Math.max(0, Math.round(Number(res?.sh) || 0));
      } catch {}
      best.hp = Math.max(0, Number(best.hp) || 0);
      best.sh = Math.max(0, Number(best.sh) || 0);
      best.dmgBlockUntil = hitNow + 500;
      best.npcAt = hitNow;
      best.npcFrom = by;
      best.npcDamage = Math.max(0, (Number(best.npcDamage) || 0) + applied);
      best.npcHpDamage = Math.max(0, (Number(best.npcHpDamage) || 0) + appliedHp);
      best.npcShDamage = Math.max(0, (Number(best.npcShDamage) || 0) + appliedSh);
      best.pvpFrom = by;
      if (applied > 0) {
        try {
          let feed = pvpFeeds.get(map);
          if (!feed) { feed = new Map(); pvpFeeds.set(map, feed); }
          const fkey = `${bestPid}|${by}`;
          const prior = feed.get(fkey);
          feed.set(fkey, { uid: String(bestPid), by, total: Math.round((Number(prior?.total) || 0) + applied) });
        } catch {}
      }
      if (Number(best.hp) <= 0 && wasAlive !== false) {
        if (!triggerTempestBackup(best, room, hitNow)) {
          best.pvpDead = true;
          best.dead = true;
          try { clearAbilityFxOnDeath(best); } catch {}
        }
      }
      // Visuels pour tous : laser x1 depuis le centre du module, roquette
      // en arc avec fumée rouge (départ vers le haut, voir client).
      try {
        if (mod.kind === "rocket") {
          const ang = Math.atan2(Number(best.y) - mod.y, Number(best.x) - mod.x);
          const out = { t: "rshot", map, by, kind: "r310",
            x: Math.round(mod.x), y: Math.round(mod.y), ang: Math.round(ang * 100) / 100,
            tx: Math.round(Number(best.x)), ty: Math.round(Number(best.y)),
            spd: Math.max(500, 900 + Math.hypot(Number(best.x) - mod.x, Number(best.y) - mod.y) * 1.1),
            arcDir: Math.random() < 0.5 ? -1 : 1, arcScale: 1, arcBoost: 15, prange: mod.range,
            miss: false, station: true, v: (tickStationDefense._v = (Number(tickStationDefense._v) || 0) + 1) };
          broadcastShotNear(room, JSON.stringify(out), out);
        } else {
          const out = { t: "shot", map, by,
            x: Math.round(mod.x), y: Math.round(mod.y),
            tx: Math.round(Number(best.x)), ty: Math.round(Number(best.y)),
            key: "x1", n: 1, station: true };
          broadcastShotNear(room, JSON.stringify(out), out);
        }
      } catch {}
    }
    for (const s of hitVictims) {
      s.npcSeq = Math.max(0, Math.floor(Number(s.npcSeq) || 0)) + 1;
      s.npcDamage = Math.max(0, Math.round(Number(s.npcDamage) || 0));
      s.npcHpDamage = Math.max(0, Math.round(Number(s.npcHpDamage) || 0));
      s.npcShDamage = Math.max(0, Math.round(Number(s.npcShDamage) || 0));
    }
  } catch {}
}
let snapshotTick = 0;
// Un serveur bloqué n'avance plus les NPC, alors que chaque client continue de
// les prédire : sans rattrapage, tous reculent d'un coup au paquet suivant.
const NPC_STEP_MS = 50;
const NPC_MAX_CATCHUP_MS = 600;
const SERVER_LAG_LOG_MS = 250;
let lastNpcStepAt = Date.now();
// Conserver le temps non rattrape : le jeter provoque un rollback visuel
// (le client predit plus loin, puis recoit un serveur en retard).
let npcTimeDebtMs = 0;
let lastServerLagLogAt = 0;
setInterval(() => {
  const now = Date.now();
  const elapsedMs = now - lastNpcStepAt;
  lastNpcStepAt = now;
  // Les NPC avancent exactement du temps écoulé, en sous-pas de 50 ms max :
  // la position envoyée correspond toujours à `at`. Sous Windows ce timer
  // tombe à ~62 ms ; des pas fixes de 50 ms alternaient 1 et 2 pas par
  // paquet, le client voyait la vitesse osciller (x0,8 / x1,6) et
  // extrapolait trop loin puis reculait (saccades / rollbacks).
  const totalNpcTimeMs = Math.max(0, elapsedMs) + npcTimeDebtMs;
  const npcTimeMs = Math.min(NPC_MAX_CATCHUP_MS, totalNpcTimeMs);
  npcTimeDebtMs = totalNpcTimeMs - npcTimeMs;
  const npcSteps = Math.max(1, Math.ceil(npcTimeMs / NPC_STEP_MS));
  const npcStepSec = npcTimeMs / npcSteps / 1000;
  if (elapsedMs >= SERVER_LAG_LOG_MS && now - lastServerLagLogAt >= 10_000) {
    lastServerLagLogAt = now;
    console.warn(`[multi:lag] boucle de jeu bloquee ${elapsedMs} ms.`);
  }
  snapshotTick++;
  const fullPlayerTick = (snapshotTick & 1) === 0;
  const includePlayerStatic = snapshotTick % PLAYER_STATIC_REFRESH_TICKS === 0;
  // Les instances n'ont pas de snapshot partage, mais gardent le meme rythme
  // de simulation. Aucun mouvement ni gain d'economie n'est adopte ici.
  const clockPayload = JSON.stringify({ t: "clock", at: now });
  for (const [, entry] of instancePeers) {
    try {
      if (entry.ws.readyState === 1 && entry.ws.bufferedAmount < SNAPSHOT_BACKPRESSURE_LIMIT) entry.ws.send(clockPayload);
    } catch {}
  }
  for (const [key, room] of rooms) {
    if (!room.size) { if (isLowInstanceKey(key)) reapLowInstance(key, now); continue; }
    if (isLowInstanceKey(key)) { try { regroupLowInstance(key, room, now); } catch {} if (!room.size) continue; }
    for (const { state } of room.values()) {
      if (expireTempestBackup(state, now)) {
        clearAbilityFx(state);
        awardPlayerKill(room, state._tempestBackupKiller, state, now);
        state._tempestBackupKiller = "";
      }
    }
    tickAbilityStates(room, npcSims.get(key), now, event => emitAbilityEvent(room, event), socialGroupOf);
    syncDisruptorEffects(room, npcSims.get(key), now);
    // Les sockets silencieux sont fermes par le heartbeat. Le handler close
    // retire ensuite la presence via la grace habituelle de reconnexion.
    // Simu NPC : positions des joueurs pour la poursuite, tick, snapshot.
    let npc = { list: [], deaths: [], dmg: [] };
    try {
      const sim = npcSims.get(key);
      if (sim && typeof sim.tick === "function") {
        for (const [pid, entry] of room) {
          const s = entry?.state;
          // Anti-fantôme : jamais positionné (chargement, pas de pos)
          // = ignoré par la simu NPC (ni poursuite ni ciblage).
          // Refresh : le fantôme en grâce n'est ni poursuivi ni ciblé.
          if (s && s._posOk === true && !(Number(s._graceUntil || 0) > now)) {
            // ZNA réévaluée à chaque tick : les délais de 5 s expirent sans
            // attendre le prochain paquet de position du joueur.
            s.safe = playerZna(s, sim, now);
            s.serverSafe = s.safe;
            const serverDead = s.pvpDead === true || !(Number(s.hp) > 0);
            sim.setPlayer(pid, s.x, s.y, { dead: serverDead, safe: s.serverSafe, shelter: !!playerShelterKind(s, sim), untargetableUntil: Number(s.iemUntil) || 0, cloaked: s.cloaked === true || s.cloakCpu === true, shipId: s.shipId, lockedTarget: s.lockedTarget, shPct: s.shPct, bot: s.bot === true });
          }
        }
        if (typeof sim.prunePlayers === "function") {
          try { sim.prunePlayers([...room.keys()]); } catch {}
        }
        for (let step = 0; step < npcSteps; step++) sim.tick(npcStepSec);
        // Les tirs NPC partages retirent les PV dans le meme pool autoritaire
        // que le PvP. Les soins du client (reparateur, regen) remontent ce
        // pool via les pos ; les degats serveur restent prioritaires.
        // JAMX Creed lancé par un NPC (Hitac Givré) : halo + décamouflage
        // seulement (npcJamPlayer) — aptitudes, techs et locks intacts.
        if (typeof sim.drainPlayerJams === "function") {
          for (const jam of sim.drainPlayerJams()) {
            const ps = room.get(String(jam?.playerId))?.state;
            if (!ps || ps.pvpDead === true || !(Number(ps.hp) > 0)) continue;
            if (Date.now() < Number(ps.ishUntil || 0) || Date.now() < Number(ps.iemUntil || 0)) continue;
            // Brouillage NPC : ni aptitudes de vaisseau ni techs coupées.
            try { npcJamPlayer(ps, Date.now(), Math.max(0, Number(jam.durMs) || 6000)); } catch {}
          }
        }
        // DCR-250 invisible lancée par un NPC : même ralentissement que la
        // roquette joueur (slowPct / slowUntil, renvoyés au client via slowT).
        if (typeof sim.drainPlayerSlows === "function") {
          for (const sl of sim.drainPlayerSlows()) {
            const ps = room.get(String(sl?.playerId))?.state;
            if (!ps || ps.pvpDead === true || !(Number(ps.hp) > 0)) continue;
            const t = Date.now();
            if (t < Number(ps.ishUntil || 0) || t < Number(ps.iemUntil || 0)) continue;
            try {
              takeMovement(ps, ps._combat, ps.x, ps.y, t);
              ps.slowPct = Math.max(t < Number(ps.slowUntil) ? Number(ps.slowPct) || 0 : 0, Number(sl.slowPct) || 30);
              ps.slowUntil = Math.max(Number(ps.slowUntil) || 0, t + (Number(sl.durMs) || 5000));
            } catch {}
          }
        }
        if (typeof sim.drainCreedFx === "function") {
          for (const fx of sim.drainCreedFx()) {
            const at = Date.now();
            try {
              broadcastRoom(room, JSON.stringify({ t: "skillFx", skill: "ability_spearhead-plus_jamx-creed", by: String(fx.uid || ""),
                npc: true, soft: fx.soft === true, at, until: at + (Number(fx.durMs) || 6000), x: fx.x, y: fx.y, radius: fx.radius, target: "" }));
            } catch {}
          }
        }
        // Bonhome Enneigée (GG d'hiver) : salves de boules de neige, IEM, SMB
        // (visuels ; les dégâts passent par drainPlayerHits ci-dessous).
        if (typeof sim.drainConvoyBossFx === "function") {
          for (const fx of sim.drainConvoyBossFx()) {
            try {
              broadcastRoom(room, JSON.stringify({ t: "npcBossFx", kind: String(fx.kind || ""), by: String(fx.uid || ""),
                x: fx.x, y: fx.y, radius: Number(fx.radius) || 0, speed: Number(fx.speed) || 0,
                targets: Array.isArray(fx.targets) ? fx.targets.map(String) : [] }));
            } catch {}
          }
        }
        if (typeof sim.drainPlayerHits === "function") {
          const npcHitVictims = new Set();
          for (const hit of sim.drainPlayerHits()) {
            const victim = room.get(String(hit?.playerId));
            let s = victim?.state;
            if (!s || s.pvpDead === true || !(Number(s.hp) > 0)) continue;
            if (tempestBackupActive(s, now)) continue;
            if (Date.now() < Number(s.ishUntil || 0) || Date.now() < Number(s.iemUntil || 0)) continue;
            if (s.serverSafe === true) {
              // Riposte ZNA : seul le NPC visé peut blesser un joueur
              // protégé (parité solo). Tous les autres impacts sont ignorés.
              let safeHitOk = false;
              try { safeHitOk = typeof sim.allowsSafeHit === "function" && sim.allowsSafeHit(hit?.npcUid, String(hit?.playerId)) === true; } catch {}
              if (!safeHitOk) continue;
            }
            const scramble = activeAbility(s, "ability_mimesis_scramble", now);
            // JAMX Creed de NPC : impact de zone, jamais esquivé.
            // Bonhome Enneigée : boules de neige de salve et SMB, jamais esquivées.
            // Boss QZ / canon du Frostfather : jamais de MISS (pas d'esquive non plus).
            // Mortier du Nekrodon : explosion de zone, jamais esquivée non plus.
            if (hit?.kind !== "creed" && hit?.kind !== "snow" && hit?.kind !== "smb" && hit?.kind !== "qzboss" && hit?.kind !== "ffcannon" && hit?.kind !== "mortar" && Math.random() < Math.max(0, Math.min(0.9, (Number(s.evade) || 0) + (scramble ? 0.65 : 0)))) continue;
            const hitNow = Date.now();
            const damage = Math.max(0, Math.min(1e8, Number(hit?.damage) || 0));
            if (!(damage > 0)) continue;
            const redirected = redirectedPlayer(room, s, hitNow);
            if (redirected) {
              s = redirected.state;
              if (hitNow < Number(s.ishUntil || 0) || hitNow < Number(s.iemUntil || 0) || tempestBackupActive(s, hitNow)) continue;
            } else {
              const fx = s._abilityFx?.ability_disruptor_redirect;
              const target = fx && fx.until > hitNow ? sim.entries?.get(String(fx.target)) : null;
              if (target?.hp > 0) {
                sim.applyHit(s.id, { uid: String(fx.target), dmg: damage, pen: 0, critChance: 0, critMult: 1 });
                continue;
              }
            }
            const result = applyServerAbilityDamage(room, sim, s, damage, 0, hitNow, String(hit.npcUid));
            s.hp = Math.max(0, Number(s.hp) || 0);
            s.sh = Math.max(0, Number(s.sh) || 0);
            if (!npcHitVictims.has(s)) {
              npcHitVictims.add(s);
              s.npcDamage = 0;
              s.npcHpDamage = 0;
              s.npcShDamage = 0;
            }
            s.npcAt = hitNow;
            // Blackout remontées (comme en PvP) : le coup doit survivre
            // aux soins qui arrivent avant son adoption par la victime.
            s.dmgBlockUntil = hitNow + 500;
            s.npcFrom = String(hit?.npcUid || "").slice(0, 64);
            s.npcDamage += Math.max(0, Number(result?.total) || 0);
            s.npcHpDamage += Math.max(0, Number(result?.hp) || 0);
            s.npcShDamage += Math.max(0, Number(result?.sh) || 0);
            if (s.hp <= 0 && !triggerTempestBackup(s, room, hitNow)) { s.pvpDead = true; s.dead = true; }
          }
          for (const s of npcHitVictims) {
            s.npcSeq = Math.max(0, Math.floor(Number(s.npcSeq) || 0)) + 1;
            s.npcDamage = Math.max(0, Math.round(Number(s.npcDamage) || 0));
            s.npcHpDamage = Math.max(0, Math.round(Number(s.npcHpDamage) || 0));
            s.npcShDamage = Math.max(0, Math.round(Number(s.npcShDamage) || 0));
          }
        }
        npc = sim.snapshot();
        // Halos Mindfire : camouflages dissipés (message ciblé, le client
        // casse son camouflage à réception).
        if (typeof sim.drainDecloaks === "function") {
          try {
            for (const d of sim.drainDecloaks()) {
              if (!d || !String(d.playerId || "").startsWith("u_")) continue;
              sendToPeer(String(d.playerId), { t: "mindfireDecloak", uid: String(d.npcUid || "") });
            }
          } catch {}
        }
        // Déduplication du journal ; l'attribution normale a déjà eu lieu
        // dans onDeath, au moment exact de la mort.
        awardNpcDeaths(key, npc.deaths);
        // IEM des bots JPC : delock + anti-relock 3 s sur la victime
        // (miroir solo de npcIemBlast).
        if (typeof sim.drainIemBursts === "function") {
          try {
            for (const b of sim.drainIemBursts()) {
              if (!b || !String(b.playerId || "").startsWith("u_")) continue;
              const vst = room.get(String(b.playerId))?.state;
              if (!vst || vst.pvpDead === true || !(Number(vst.hp) > 0)) continue;
              const until = Date.now() + 3000;
              try { sim.breakPlayerLocks?.(String(b.playerId), until); } catch {}
              try {
                sendToPeer(String(b.playerId), { t: "iemHit", by: String(b.npcUid || ""),
                  x: Math.round(Number(b.x) || 0), y: Math.round(Number(b.y) || 0), until });
              } catch {}
            }
          } catch {}
        }
        // Visuels roquettes JPC (arcs + fumée) : joués en rshot comme les
        // roquettes des joueurs (même rendu client).
        if (typeof sim.drainRocketFx === "function") {
          try {
            for (const r of sim.drainRocketFx()) {
              if (!r) continue;
              try {
                // Seulement les joueurs qui peuvent voir le trajet (comme
                // les tirs des joueurs), pas toute la carte.
                const out = { t: "rshot", map: mapOfKey(key), kind: String(r.kind || "r310").slice(0, 16),
                  by: String(r.by || ""), x: r.x, y: r.y, ang: r.ang, tx: r.tx, ty: r.ty, spd: r.spd,
                  arcDir: r.arcDir, arcScale: r.arcScale, arcBoost: r.arcBoost, prange: r.prange,
                  miss: r.miss === true, v: r.v };
                broadcastShotNear(room, JSON.stringify(out), out);
              } catch {}
            }
          } catch {}
        }
        // Visuels de tir des fights JPC (JPC<->NPC) : le serveur n'a pas de
        // projectiles, on rejoue des streaks via le canal des tirs alliés.
        if (typeof sim.drainShotFx === "function") {
          try {
            for (const s of sim.drainShotFx()) {
              if (!s) continue;
              try {
                // Bots JPC, boss QZ, Emperor Hades, canon du Frostfather :
                // seulement les joueurs proches du trajet (la cible en fait
                // toujours partie), pas toute la carte.
                const out = { t: "shot", map: mapOfKey(key), by: String(s.by || ""),
                  x: Math.round(Number(s.x) || 0), y: Math.round(Number(s.y) || 0),
                  tx: Math.round(Number(s.tx) || 0), ty: Math.round(Number(s.ty) || 0),
                  key: String(s.key || "x4").slice(0, 16), n: Math.max(1, Math.min(2, Number(s.n) || 1)),
                  npcShot: s.npc === true, tuid: s.tuid != null ? String(s.tuid) : null,
                  miss: s.miss === true,
                  jpcPart: s.jpcPart === true ? true : undefined,
                  jpcHead: s.jpcHead === true ? true : undefined,
                  npcType: s.npc === true ? String(s.npcType || "") : undefined };
                broadcastShotNear(room, JSON.stringify(out), out);
              } catch {}
            }
          } catch {}
        }
      } else if (sim === undefined) {
        ensureNpcSim(key);
      } else if (sim === null) {
        // Simu en échec (ex : import de map) : réessaye toutes les 10 s
        // au lieu de laisser la map vide définitivement.
        try { retryNpcSim(key, now); } catch {}
      }
    } catch {}
    // Défense de la Base de Combat (chaque tick : les cadences 1 s / 3 s
    // des modules sont gérées par module via leurs cooldowns).
    try { tickStationDefense(key, room, now); } catch {}
    // Réparation passive du module REP (+5000 PV/s sur le cœur et les
    // modules en vie) : ~1 Hz, diffusion seulement si du soin a eu lieu.
    try {
      if (hasStationMap(key)) {
        const nowMs = Date.now();
        if (nowMs - (stationPassiveLast.get(key) || 0) >= 1000) {
          stationPassiveLast.set(key, nowMs);
          if (applyStationPassiveHeal(key, nowMs) && room && room.size) {
            for (const [, peer] of room) {
              try {
                const uid = peer?.state?._account?.id != null ? String(peer.state._account.id) : "";
                const tag = uid ? clanTagOfUser(uid) : "";
                peer.ws.send(JSON.stringify(getStationSync(key, tag)));
              } catch {}
            }
          }
        }
      }
    } catch {}
    // Raid Low : contrôleur de vagues en groupe (ralliement -> 5 s ->
    // vagues enchaînées -> Century Falcon -> récompense fixe).
    if (isRaidMap(mapOfKey(key))) {
      try {
        const lowSim = npcSims.get(key);
        if (lowSim && typeof lowSim.setRaidWave === "function") {
          raidCtrl(key).tick(key, room, lowSim, {
            describe: (pid) => describePeer(pid),
            sendTo: (pid, obj) => sendToPeer(pid, obj),
            broadcast: (obj) => broadcastRoom(room, JSON.stringify(obj)),
          });
        }
      } catch {}
    }
    // GG d'hiver : session horaire du convoi (attente, vagues, fin).
    if (key === "winter") {
      try {
        const winterSim = npcSims.get(key);
        if (winterSim && typeof winterSim.spawnConvoyAttackers === "function") {
          tickWinterGate(room, winterSim, {
            sendTo: (pid, obj) => sendToPeer(pid, obj),
            broadcast: (obj) => broadcastRoom(room, JSON.stringify(obj)),
          });
        }
      } catch {}
    }
    // Feed degats PvP du tick, fusionne avec le feed NPC (plafond commun).
    try {
      const pf = pvpFeeds.get(key);
      if (pf && pf.size) {
        const base = Array.isArray(npc.dmg) ? npc.dmg : [];
        for (const f of pf.values()) {
          if (base.length >= 24) break;
          if (f && f.total > 0) base.push({ uid: f.uid, by: f.by, total: f.total, ...(f.crit ? { crit: true } : null), ...(f.green ? { green: true } : null) });
        }
        npc.dmg = base;
        pf.clear();
      }
    } catch {}
    const players = [];
    // Ids des pairs vivants : purge les auras ciblant un joueur mort/parti
    // (canal local auto-coupé à la mort de la cible, ex : venom, hecate).
    const livePeerIds = new Set();
    try {
      for (const [pid, pentry] of room) {
        const ps = pentry?.state;
        if (ps && ps._posOk === true && ps.pvpDead !== true && Number(ps.hp) > 0) livePeerIds.add(String(pid));
      }
    } catch {}
    const pruneFxForSnapshot = (fxMap) => {
      const list = pruneAbilityFxMap(fxMap, now);
      if (!list.length) return list;
      return list.filter((entry) => {
        const tgt = entry && entry[4] ? String(entry[4]) : "";
        // Une cible d'aptitude peut aussi être un NPC partagé (uid).
        return !tgt || livePeerIds.has(tgt)
          || Number(npcSims.get(key)?.entries?.get(tgt)?.hp) > 0;
      });
    };
    for (const [, entry] of room) {
      const s = entry?.state;
      if (!s) continue;
      // Tueur figé à la mort (le NPC peut disparaître ensuite), oublié en vie.
      if (s.dead === true) { if (!s._killedBy) s._killedBy = serverKillerOf(s, room, npcSims.get(key)); }
      else if (s._killedBy || s._deathBy != null) { s._killedBy = null; s._deathBy = null; }
      // Anti-fantôme : pas de pos envoyée = invisible pour les autres.
      if (s._posOk !== true) continue;
      // Un dash arrivé ou un canal interrompu perd aussi son aura visuelle.
      for (const skill of Object.keys(s._abilityFx || {})) {
        if (isLinkedRepair(skill) && s._abilityFx[skill]?.target) {
          const linked = room.get(s._abilityFx[skill].target)?.state;
          const dx = Number(linked?.x) - Number(s.x), dy = Number(linked?.y) - Number(s.y);
          const radius = healSpecFor(skill).radius;
          if (!linked || linked.dead || linked.pvpDead || !(Number(linked.hp) > 0)
            || linked.cloaked || linked.cloakCpu || !(dx * dx + dy * dy <= radius * radius)) {
            breakRepairLink(s, skill, room, s.id, now);
          }
        }
        if (isMovementAbilityKey(skill) && !(Number(s._moveEffects?.[skill]?.until) > now)) {
          delete s._abilityFx[skill];
        }
      }
      players.push({ id: s.id, pseudo: s.pseudo, clan: cleanClanTag(s.clanTag), shipId: s.shipId, hswap: Math.max(0, Math.min(3, Number(s.hswap) || 0)), x: Math.round(s.x), y: Math.round(s.y), vx: Math.round((Number(s.vx) || 0) * 100) / 100, vy: Math.round((Number(s.vy) || 0) * 100) / 100, moving: s.moving === true, motionBlocked: s.motionBlocked === true, teleportSeq: Number(s.teleportSeq) || 0, hj: now < Number(s._hadesJumpHideUntil || 0) ? 1 : undefined, mx: Math.round(Number(s.mx) || 0), my: Math.round(Number(s.my) || 0), cloakCpu: s.cloakCpu === true, cloaked: s.cloaked === true, vmax: Math.max(50, Math.min(7500, Math.round(Number(s.vmax) || 400))), angle: Number(s.angle) || 0, tr: Array.isArray(s._trail) && s._trail.length ? s._trail.slice() : null, dead: s.dead === true, hpPct: serverPoolPct(s.hp, s.hpMax, s.hpPct), shPct: serverPoolPct(s.sh, s.shMax, s.shPct), collectUid: String(s.collectUid || "").slice(0, 64), collectPet: s.collectPet === true, bg: s.bg === true, atk: s.atk === true, tx: Math.round(Number(s.tx) || 0), ty: Math.round(Number(s.ty) || 0), ammo: String(s.ammo || "x1").slice(0, 16), drones: Number(s.drones) || 0, dform: String(s.dform || "standard").slice(0, 32), fint: Number(s.fint) || 0.25, bspd: Math.round(Number(s.bspd) || 4000), dslots: String(s.dslots || ""), gg: Math.max(0, Math.min(127, Math.floor(Number(s.gg) || 0))), alt: s.alt === true, shots: Math.max(0, Math.floor(Number(s.shots) || 0)), rank: String(s.rank || ""), firm: String(s.firm || ""), title: String(s.title || "").slice(0, 32), showTitle: s.showTitle === true, titleT: String(s.titleT || ""), titleC: String(s.titleC || "").slice(0, 32), dind: String(s.dind || ""), ficon: String(s.ficon || ""), mind: String(s.mind || ""), rseq: Math.max(0, Math.floor(Number(s.rseq) || 0)), lvseq: Math.max(0, Math.floor(Number(s.lvseq) || 0)), rep: s.rep === true && s.dead !== true ? 1 : undefined, rkind: String(s.rkind || "r310").slice(0, 16), rspd: Math.round(Number(s.rspd) || 1500),
        // PvP : PV autoritaires + date du dernier coup recu + attaquant (anneau Ship_damage).
        pvpAt: Number(s.pvpAt) || 0, pvpFrom: s.pvpFrom != null ? String(s.pvpFrom) : null, pvpHp: Math.max(0, Math.round(Number(s.hp) || 0)), pvpSh: Math.max(0, Math.round(Number(s.sh) || 0)),
        npcAt: Number(s.npcAt) || 0, npcSeq: Math.max(0, Math.floor(Number(s.npcSeq) || 0)), npcFrom: s.npcFrom != null ? String(s.npcFrom) : null,
        kb: s.dead === true && s._killedBy ? s._killedBy : undefined,
        npcDamage: Math.max(0, Math.round(Number(s.npcDamage) || 0)), npcHpDamage: Math.max(0, Math.round(Number(s.npcHpDamage) || 0)), npcShDamage: Math.max(0, Math.round(Number(s.npcShDamage) || 0)),
        slowPct: now < Number(s.slowUntil || 0) ? Number(s.slowPct) || 0 : 0,
        slowT: Math.max(0, (Number(s.slowUntil) || 0) - now) / 1000,
        freezeT: Math.max(0, (Number(s.freezeUntil) || 0) - now) / 1000,
        redirectSilenceT: Math.max(0, (Number(s._redirectSilenceUntil) || 0) - now) / 1000,
        disarrayT: Math.max(0, (Number(s._disarrayUntil) || 0) - now) / 1000,
        disarraySeq: Number(s._disarraySeq) || 0,
        vbReady: tempestBackupReady(s, now),
        vbAt: Number(s._tempestBackupAt) || 0,
        vbT: Math.max(0, Number(s._tempestBackupUntil) - now) / 1000 || 0,
        vbCd: Math.max(0, Number(s._tempestBackupCdUntil) - now
          - Math.max(0, Number(s._tempestBackupUntil) - now)) / 1000 || 0,
        voltLink: s._voltLinkFx?.until > now ? s._voltLinkFx : null,
        hpMax: Math.max(1, Math.round(Number(s.hpMax) || 1)), shMax: Math.max(0, Math.round(Number(s.shMax) || 0)),
        combatSeq: Math.max(0, Math.floor(Number(s._combatProfileSeq) || 0)),
        combatConfig: Number(s._combat?.config) === 2 ? 2 : 1,
        combatFormation: String(s._combat?.formationId || s.dform || "standard").slice(0, 32),
        range: Math.max(200, Math.min(5000, Number(s.range) || 800)),
        peta: s.peta === 1 ? 1 : 0, petl: Math.max(1, Math.min(32, Math.round(Number(s.petl) || 1))),
        petx: Math.round(Number(s.petx) || 0), pety: Math.round(Number(s.pety) || 0),
        // Lien PV actif : les autres écrans tracent l'éclair vaisseau <-> P.E.T.
        hpl: petLinkActive(s) ? 1 : 0,
        petd: Math.round(Number(s.petd || 0) * 100) / 100,
        tbrClones: s.peta === 1 && !s.dead && !s.pvpDead && s.petDead !== true
          && s._abilityFx?.ability_zephyr_tbr?.until > now ? s.tbrClones || [] : [],
        tbrT: s.peta === 1 && !s.dead && !s.pvpDead && s.petDead !== true
          ? Math.max(0, (Number(s._abilityFx?.ability_zephyr_tbr?.until) || 0) - now) / 1000 : 0,
        petn: String(s.petn || "").slice(0, 32), petf: String(s.petf || "").slice(0, 16), petdz: String(s.petdz || "").slice(0, 48),
        petHp: Number.isFinite(Number(s.petHp)) ? Math.max(0, Math.min(1, Number(s.petHp))) : 1,
        petSh: Number.isFinite(Number(s.petSh)) ? Math.max(0, Math.min(1, Number(s.petSh))) : 1,
        // Pool PV du PET (adoption cote proprietaire).
        pvpPetHp: Math.max(0, Math.round(Number(s.petPoolHp ?? 1) || 0)),
        pvpPetSh: Math.max(0, Math.round(Number(s.petPoolSh ?? 0) || 0)),
        petPvpAt: Number(s.petPvpAt) || 0,
        petHpM: Math.max(1, Math.round(Number(s.petHpM) || 1)),
        petShM: Math.max(0, Math.round(Number(s.petShM) || 0)),
        safe: s.safe === true,
        combat: s.combat === "player" ? "player" : (s.combat === "npc" ? "npc" : ""),
        iemT: Math.max(0, (Number(s.iemUntil) || 0) - now) / 1000,
        ishT: Math.max(0, (Number(s.ishUntil) || 0) - now) / 1000,
        // Brouillage subi (JAMX/Creed/Neutralizing) : locks coupés + verrou.
        jamT: Math.max(0, (Number(s._jamUntil) || 0) - now) / 1000,
        jamxT: Math.max(0, (Number(s._jamxUntil) || 0) - now) / 1000,
        jamAt: Number(s._jamAt) || 0,
        // Conversion Orcus subie (+X verts victime, voir adoption pvpAt).
        ohAt: Number(s.orcusHealAt) || 0,
        ohAmt: Math.max(0, Math.round(Number(s.orcusHealAmt) || 0)),
        // Auras d'aptitudes visibles (Phase 2) : [[code, secLeft, x, y, target]].
        // Cibles joueurs mortes parties déjà purgées (canaux auto-coupés).
        shieldBuffSeq: Number(s._shieldBuffSeq) || 0,
        sprT: Math.max(0, (Number(s._sprUntil) - now) / 1000 || 0),
        sprCastT: Math.max(0, (Number(s._abilityFx?.ability_keres_spr?.until) - now) / 1000 || 0),
        sprCd: Math.max(0, (Number(s._abilityCds?.ability_keres_spr) - now) / 1000 || 0),
        forcedLock: s._drawFireUntil > now ? String(s._drawFireBy || "") : "",
        forcedLockT: Math.max(0, (Number(s._drawFireUntil) - now) / 1000 || 0),
        abilityHealSeq: Number(s._abilityHealSeq) || 0,
        stockCharges: Number(s._stockCharges) || 0,
        lastStandReady: ownsAbility(s._combat, "ability_paladin_last-stand") && now >= Number(s._lastStandCdUntil || 0) && now >= Number(s._jamUntil || 0),
        lastStandCd: Math.max(0, (Number(s._lastStandCdUntil) - now) / 1000 || 0),
        lastStandAt: Number(s._lastStandAt) || 0,
        lastStandT: Math.max(0, (Number(s._lastStandAt) + 1667 - now) / 1000 || 0),
        holoClones: s._abilityFx?.ability_mimesis_hologram?.until > now ? s.holoClones || [] : [],
        afx: pruneFxForSnapshot(s._abilityFx) });
      const output = players[players.length - 1];
      output.hswap = swapFxRemaining(s, now);
      output.hswapDur = Number(s._swapFxDuration) || 3;
      output.hswapId = Number(s._swapFxId) || 0;
      output.hswapPaused = s._swapFxPaused === true;
      output.gaFx = s._abilityFx?.ability_hyperion_ga?.until > now ? s._abilityFx.ability_hyperion_ga : null;
      output.qaFx = s._abilityFx?.ability_hyperion_qa?.until > now ? s._abilityFx.ability_hyperion_qa : null;
      output.dead = s.dead === true || s.pvpDead === true || !(Number(s.hp) > 0);
      output.hpPct = Math.max(0, Math.min(1, Number(s.hp) / Math.max(1, Number(s.hpMax) || 1)));
      output.shPct = s.shMax > 0 ? Math.max(0, Math.min(1, Number(s.sh) / Number(s.shMax))) : 0;
      const staticSignature = [output.pseudo, output.clan, output.shipId, output.drones, output.dform, output.dslots, output.gg,
        output.rank, output.firm, output.title, output.showTitle, output.titleT, output.titleC, output.dind, output.ficon, output.mind, output.petl, output.petn, output.petf, output.petdz].join("|");
      output._staticChanged = staticSignature !== s._lastStaticSignature;
      output._staticSignature = staticSignature;
    }
    let playersForNetwork = players;
    if (!fullPlayerTick && players.length > 1) {
      const nearRadiusSq = PLAYER_NEAR_PLAYER_RADIUS * PLAYER_NEAR_PLAYER_RADIUS;
      playersForNetwork = players.filter((entry, index) => {
        if (entry.dead || entry.atk || entry.combat === "player"
          || Number(entry.slowT) > 0 || Number(entry.freezeT) > 0
          || Number(entry.iemT) > 0 || Number(entry.ishT) > 0
          || entry.voltLink != null
          || (Array.isArray(entry.afx) && entry.afx.length > 0)) return true;
        for (let otherIndex = 0; otherIndex < players.length; otherIndex++) {
          if (otherIndex === index) continue;
          const other = players[otherIndex];
          const dx = Number(entry.x) - Number(other.x), dy = Number(entry.y) - Number(other.y);
          if (dx * dx + dy * dy <= nearRadiusSq) return true;
        }
        return false;
      });
    }
    // Les donnees d'apparence changent rarement. Elles sont rafraichies a
    // faible cadence ; le client conserve entre-temps sa derniere valeur.
    for (const entry of playersForNetwork) {
      if (!includePlayerStatic && entry._staticChanged !== true) {
        delete entry.pseudo;
        delete entry.clan;
        delete entry.shipId;
        delete entry.drones;
        delete entry.dform;
        delete entry.dslots;
        delete entry.gg;
        delete entry.rank;
        delete entry.firm;
        delete entry.title;
        delete entry.showTitle;
        delete entry.titleT;
        delete entry.titleC;
        delete entry.dind;
        delete entry.ficon;
        delete entry.mind;
        delete entry.petl;
        delete entry.petn;
        delete entry.petf;
        delete entry.petdz;
      } else {
        const sourceState = room.get(String(entry.id))?.state;
        if (sourceState) sourceState._lastStaticSignature = entry._staticSignature;
      }
      delete entry._staticChanged;
      delete entry._staticSignature;
    }
    const npcForNetwork = selectNpcSnapshot(npc, players, snapshotTick, NPC_NEAR_PLAYER_RADIUS);
    const payload = JSON.stringify({ t: "snapshot", map: mapOfKey(key), at: now, players: playersForNetwork, npc: npcForNetwork, cbs: getCachedClanBaseBonuses(now), cbsOwn: getCachedStationOwners(now) });
    for (const [, entry] of room) {
      try {
        if (entry.ws.readyState === 1 && entry.ws.bufferedAmount < SNAPSHOT_BACKPRESSURE_LIMIT) entry.ws.send(payload);
      } catch {}
    }
  }
}, 50);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`[multi] HTTP+WS sur http://0.0.0.0:${PORT}/  (WS: /ws)`);
  try {
    const hwActive = isHalloweenEventActive();
    const p2 = (v) => String(v).padStart(2, "0");
    console.log(`[multi:event] saison active : ${activeSeasonalEvent() || "aucune"} (Hiver Éternel : 21/12 00h00 -> 03/01 23h59, ${HALLOWEEN_TIME_ZONE}).`);
    console.log(`[multi:halloween] event ${hwActive ? "ACTIF" : "inactif"} `
      + `(16/10 ${p2(HALLOWEEN_START.hour)}h${p2(HALLOWEEN_START.minute)} -> 01/11 ${p2(HALLOWEEN_END.hour)}h${p2(HALLOWEEN_END.minute)}, ${HALLOWEEN_TIME_ZONE}; maintenant ${new Date().toISOString()}).`);
  } catch {}
  try {
    getAuctionSync();
    const st = auctionRoomStatus();
    console.log(`[multi:auction] cycle ${st.cycle} (${st.lots} lots partagés${st.withBids ? `, ${st.withBids} avec mises` : ""}).`);
  } catch {}
  if (process.env.ORBIT_ADMIN_PASS) console.log("[multi] Panneau admin : /admin.html (pass ORBIT_ADMIN_PASS)");
  else console.log(`[multi] Panneau admin : /admin.html (mot de passe généré${ADMIN_PASS_PERSISTED ? " dans SERVER_DATA/.admin_pass" : ""}, valeur non affichée)`);
  try { startDiscordAnnounce(); } catch {}
  console.log(discordWebhookUrl() ? "[discord] Annonces automatiques actives (UFONIT, Dimanche GG, Halloween)."
    : "[discord] Annonces automatiques inactives : webhook non défini (DISCORD_UFONIT_WEBHOOK ou DISCORD_WEBHOOK).");
});

// Reprise après redémarrage : groupes puis raids en cours (avant toute
// connexion), puis sauvegarde régulière.
try {
  const groupsBack = restoreSocialGroups(SOCIAL_SAVE_FILE, {
    sendTo: (to, obj) => sendToPeer(to, obj),
    describe: (p) => describePeer(p),
  });
  const raidsBack = restoreRaidInstances();
  if (groupsBack || raidsBack) console.log(`[multi] Reprise après redémarrage : ${groupsBack} groupe(s), ${raidsBack} raid(s) Low/QZ.`);
} catch {}
setInterval(() => {
  if (shuttingDown) return;
  try { reapRestoredRaids(); } catch {}
  try { persistRaidInstances(); } catch {}
  try { persistSocialGroups(SOCIAL_SAVE_FILE); } catch {}
}, 2000).unref?.();

let shuttingDown = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    // Chat : écriture immédiate (pas d'attente du délai d'1 s).
    try {
      if (chatSaveTimer) { clearTimeout(chatSaveTimer); chatSaveTimer = null; }
      mkdirSync(dataRoot, { recursive: true });
      writeFileSync(`${CHAT_HISTORY_FILE}.tmp`, JSON.stringify(chatHistory));
      renameSync(`${CHAT_HISTORY_FILE}.tmp`, CHAT_HISTORY_FILE);
    } catch {}
    // Maintenance ordonnée : demande d'abord aux navigateurs de sauvegarder,
    // puis ferme toutes les sockets avec le code standard "service restart".
    try { broadcastAll(JSON.stringify({ t: "maintenance", reason: "deploy", retryMs: 3000 })); } catch {}
    // Plus aucun dégât jusqu'à l'arrêt : les sauvegardes finales gardent
    // la vie qu'avaient les joueurs à l'annonce de la mise à jour.
    try {
      const shieldUntil = Date.now() + 60_000;
      for (const [, room] of rooms) for (const [, entry] of room) if (entry?.state) entry.state.ishUntil = Math.max(Number(entry.state.ishUntil) || 0, shieldUntil);
    } catch {}
    try { saveNpcRespawns(); } catch {}
    try { minesDirty = true; saveMines(); } catch {}
    try { flushNpcRewards(); } catch {}
    try { persistWinterGate(Date.now(), { final: true }); } catch {}
    try { persistRaidInstances({ final: true }); } catch {}
    try { persistSocialGroups(SOCIAL_SAVE_FILE, { final: true }); } catch {}
    setTimeout(() => {
      try {
        for (const client of wss.clients) {
          try { client.close(1012, "Mise à jour du serveur"); } catch {}
        }
      } catch {}
      try { server.closeAllConnections?.(); } catch {}
      try { wss.close?.(() => {}); } catch {}
      try { server.close(() => process.exit(0)); } catch { process.exit(0); }
    }, 750).unref?.();
    setTimeout(() => process.exit(0), 3000).unref?.();
  });
}

