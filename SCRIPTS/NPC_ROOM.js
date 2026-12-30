import { protegitPatrol } from "../NPC/PROTEGIT_MOVEMENT.js";
import { npcFleeDirection } from "../NPC/NPC_FLEE.js";
import { pickSpacedSpawnPosition } from "../NPC/NPC_SPAWN_POSITION.js";
// SCRIPTS/NPC_ROOM.js — Simulation NPC serveur pour les maps zone.
// Reutilise les modules purs du jeu : UNIVERSE_SIM (slots/respawn),
// NPC_TYPES (stats), COMBAT_RULES (degats), MAPS/<id>/SPAWNS+WORLD (camps).
// Le serveur tranche les PV des NPC et les degats qu'ils infligent aux joueurs.

import { createUniverse, deserializeUniverse, ensureMapSlots, markDead, markAlive, getSlot, serializeUniverse, slotUid, applyNpcDensityToCamps } from "../SRC/SIM/UNIVERSE_SIM.js";
import { appendHalloweenCamps, applyHalloweenKill, halloweenCampBlocked, halloweenRoleOf, isHalloweenBossVariant, isHalloweenMapActive, isHalloweenVariantType, normalizeHalloweenState } from "../NPC/NPC_HALLOWEEN.js";
import { SUNDAY_DMG_MULT, SUNDAY_MAPS, SUNDAY_UFONIT_TYPE, buildSundayCamp, isSundayBossVariant, isSundayEventActive, sundayPickMap } from "../NPC/NPC_SUNDAY.js";
import { WINTER_SPAWN_GROUPS, WINTER_TYPES, buildWinterCamp, isWinterEventActive, winterPickMap } from "../NPC/NPC_WINTER.js";
import { HITAC_SNOW_EVENT, HITAC_SNOW_MAPS, HITAC_SNOW_TYPE, HITAC_SNOW_MINION_TYPE, buildHitacSnowCamp, hitacSnowPickMap, isHitacSnowActive } from "../NPC/NPC_HITAC_SNOW.js";
import { NPC_TYPES, bladeStickDist, bladeHitDist } from "../NPC/NPC_TYPES.js";
import { isMindfireType, mindfireWaveFor, MINDFIRE_X_TYPE } from "../NPC/NPC_MINDFIRE.js";
import { damageEnemyLayers } from "../COMBAT/COMBAT_RULES.js";
import { JPC_LASER, jpcVolleyParts, tickJpcRepair, jpcTravel, jpcCombatMove, jpcCombatDistance, jpcEngageRange } from "../NPC/JPC_BEHAVIOR.js";
import { buildJpcRoster, ensureJpcTypes, isJpcBotMap, isJpcFarmable, JPC_TIERS, tierForMap, rollJpcFormSet, jpcRoleFormation, jpcSkillForMap, jpcRiposteFormation, jpcRiposteMultForSkill, jpcDroneDmgFactor, JPC_RESPAWN_DELAY_S, jpcFarmDmgMult, rollJpcRockets, jpcRocketDamage, jpcParkingSpot, jpcMissChance, jpcFleeThreshold, rollJpcBreather, jpcHourBucket, jpcRosterCount } from "../NPC/JPC_BOTS.js";
import { createSpatialPairIndex } from "../SRC/CORE/SPATIAL_INDEX.js";
import { DDOL_ACCURACY_PENALTY } from "./DISRUPTOR_RULES.js";
import { NPC_DIRECT_SPEED_FACTOR, computeNpcKiteMove } from "../NPC/NPC_AI.js";
import { WINTER_CONVOY_ID, winterConvoySpawnPoint } from "../SRC/CORE/WINTER_CONVOY.js";
import { isPortalOpen } from "../SRC/CORE/PORTAL_AVAILABILITY.js";

const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v)));
// Barrage Seeker Rocket (Strokelight) : auto-destruction silencieuse si
// elle n'a touché personne (cible partie, camouflée, en ZNA...).
const BARRAGE_ROCKET_LIFETIME_MS = 20_000;
const TAU = Math.PI * 2;
// Les NPC restent normalement dans la carte, mais une cible deja engagee peut
// etre poursuivie dans la radiation jusqu'a la meme profondeur que le client.
const RADIATION_CHASE_MARGIN = 2500;

// Ancres immobiles (Cubikon + boss BL) : la séparation les ignore dans les
// deux sens — les mobiles passent par-dessus au lieu de les pousser.
const ANCHORED_NPC_TYPES = new Set([
  "npc_Cubikon",
  "npc_Cubikon_maudite",
  "npc_Invoke_XVI",
  "npc_Mindfire_Behemoth",
  MINDFIRE_X_TYPE,
  "npc_Strokelight_Barrage",
]);
function isAnchoredNpcType(type) {
  return ANCHORED_NPC_TYPES.has(String(type || ""));
}

// Maîtres de minions (mécanique Cubikon) : le premier impact déclenche une
// vague de minions ancrés autour du maître, renfort sous 5 survivants,
// retrait silencieux après 15 s sans coup, désagrégation à sa mort.
// - Cubikon : Protegit, animation d'ouverture (delay 2 s -> open -> hold).
// - Ice Meteoroid (hiver) : Icy (variante <=< Icy >=>), sans animation (vague 1 s après l'impact),
//   et immobile tant qu'il est attaqué (lui ou ses Icy, < 15 s). Ses Icy
//   patrouillent exactement comme les Protegit (vitesse, cap, distance).
// Option patrol : réglage de patrouille propre au maître (défaut Protegit).
const MINION_MASTERS = Object.freeze({
  npc_Cubikon: Object.freeze({ minion: "npc_Protegit", wave: 20, max: 20, openAnim: true, holdWhileEngaged: false }),
  npc_Ice_Meteoroid: Object.freeze({ minion: "npc_Meteoroid_Icy", wave: 20, max: 20, openAnim: false, holdWhileEngaged: true }),
  // Super Ice Meteoroid (hiver, 4-4/4-5) : même mécanique que l'Ice
  // Meteoroid, avec deux fois plus d'Icy (vagues de 40).
  npc_Super_Ice_Meteoroid: Object.freeze({ minion: "npc_Meteoroid_Icy", wave: 40, max: 40, openAnim: false, holdWhileEngaged: true }),
});
function minionMasterSpec(type) {
  return MINION_MASTERS[String(type || "")] || null;
}
// Maître immobilisé (Ice Meteoroid attaqué, lui ou ses minions, < 15 s) :
// ne se déplace plus et n'est plus poussé par la séparation.
function isHoldingMinionMaster(e, nowMs) {
  // GG Hades : faux Emperor immobile (seul indice pour le distinguer).
  if (e && e.hadesStill === true) return true;
  return !!(e && e.cubeArmed && minionMasterSpec(e.type)?.holdWhileEngaged
    && nowMs - Number(e.lastCubeHitAt || 0) <= 15000);
}
function minionWaveStart(spec, nowMs) {
  return spec && spec.openAnim === false
    ? { phase: "hold", until: nowMs + 1000, spawnAt: nowMs + 1000 }
    : { phase: "delay", until: nowMs + 2000, spawnAt: nowMs + 4600 };
}

// Maps doublées (1-BL / 2-BL / 3-BL / 4-5 : 22000x14000 vs 11000x7000
// standard) : distance d'aggro et de poursuite x2. La 4-0 est revenue à la
// taille standard : aggro normale.
const DOUBLE_RANGE_MAP_IDS = new Set(["1-bl", "2-bl", "3-bl", "x-bl", "4-5"]);
function aggroRangeMultFor(mapId) {
  return DOUBLE_RANGE_MAP_IDS.has(String(mapId || "").trim().toLowerCase()) ? 2 : 1;
}

// Mindfire / Invoke / Protegit : pas de top dégâts — la cible est
// retirée au hasard parmi les tapeurs toutes les 3 s.
const SHUFFLE_THREAT_TYPES = new Set([
  "npc_Mindfire_Behemoth",
  MINDFIRE_X_TYPE,
  "npc_Invoke_XVI",
  "npc_Protegit",
  "npc_Protegit_maudite",
  "npc_Protegit_maudite2",
  "npc_Protegit_maudite3",
]);
const THREAT_SHUFFLE_MS = 3000;
// Boss QZ (Gygerim Overlord) : 1 tir toutes les 2 s, cadence fixe.
const QZ_BOSS_SHOT_INTERVAL_S = 2;
// GG Hades : les 3 Emperor (et les faux Lordakium, copies exactes) tirent
// 1 fois par seconde pile, chaque tir sur un joueur au hasard à portée
// (le même peut être visé plusieurs fois de suite).
const HADES_EMPEROR_TYPES = new Set(["npc_Emperor_Sibelon", "npc_Emperor_Lordakium", "npc_Hades_Emperor_Kristallon"]);
const HADES_EMPEROR_SHOT_INTERVAL_S = 1;
// Hystérésis du top dégâts : il faut dépasser la cible actuelle de 25 %.
const THREAT_OVERTAKE_MULT = 1.25;
// Halo Mindfire : pulsation + dévoilage camouflage, toutes les 1 s, rayon 1200.
const MINDFIRE_HALO_PERIOD_S = 1;
const MINDFIRE_HALO_RADIUS = 1200;

// Bouclier uniquement : Mindfire et Invoke ne régénèrent jamais rien, mais
// le Strokelight régénère son bouclier (jamais sa coque).
function isNoShieldRegenBlBossType(type) {
  return isMindfireType(String(type || ""))
    || String(type || "") === "npc_Invoke_XVI";
}

// Blacklight : seuls les dégâts des joueurs sont majorés (x1.25, sauf
// Orcus qui reste x1), comme en solo. Les NPC infligent
// leurs dégâts normaux.
const BL_MAP_IDS = new Set(["1-bl", "2-bl", "3-bl", "x-bl"]);
function isOrcusShipId(shipId) {
  const s = String(shipId || "").trim().toLowerCase();
  return s === "orcus" || s.startsWith("orcus_");
}
function blDamageMultFor(mapId, shipId) {
  if (!BL_MAP_IDS.has(String(mapId || "").trim().toLowerCase())) return 1;
  return isOrcusShipId(shipId) ? 1 : 1.25;
}

function statsFor(type) {
  const cfg = NPC_TYPES[type];
  if (!cfg) return null;
  return {
    hpMax: Math.max(1, Math.floor(Number(cfg.hp ?? 50))),
    shMax: Math.max(0, Math.floor(Number(cfg.shield ?? 0))),
    speed: Math.max(40, Math.floor(Number(cfg.speed ?? 320))),
    dr: clamp(Number(cfg.dr ?? 0), 0, 1),
    r: Math.max(10, Math.floor(Number(cfg.r ?? 18))),
    spread: clamp(Number(cfg.shieldSpread ?? 0.8), 0, 1),
    passive: !!cfg.passiveNative,
    kamikaze: String(cfg.ai || "") === "kamikaze",
    explodeOnTouch: !!cfg.explodeOnTouch,
    explodeRadius: Number(cfg.explodeRadius ?? 180),
    explodeDmg: Number(cfg.explodeDmg ?? 12000),
    canShoot: cfg.canShoot !== false,
    shootRange: Math.max(0, Number(cfg.shootRange ?? 500)),
    shootRate: Math.max(0, Number(cfg.shootRate ?? 1)),
    bulletDmg: Math.max(0, Number(cfg.bulletDmg ?? 10)),
    burst: Math.max(1, Math.floor(Number(cfg.burst ?? 1))),
    // Fourchette de dégâts (Group Gate FAQ) : [min, max] par tir.
    dmgRange: Array.isArray(cfg.bulletDmgRange) && cfg.bulletDmgRange.length === 2
      ? [Math.max(0, Number(cfg.bulletDmgRange[0]) || 0), Math.max(0, Number(cfg.bulletDmgRange[1]) || 0)] : null,
  };
}

// Dégâts d'un tir de NPC : tirés dans [min, max] si le type a une
// fourchette, sinon valeur de base ±5 % (comportement historique).
function npcShotDamage(e, mult = 1) {
  const range = e?.dmgRange;
  if (Array.isArray(range) && range[1] > 0) {
    const lo = Math.min(range[0], range[1]), hi = Math.max(range[0], range[1]);
    return Math.max(1, Math.round((lo + Math.random() * (hi - lo)) * mult));
  }
  return Math.max(1, Math.round(Number(e?.bulletDmg || 10) * mult * (0.95 + Math.random() * 0.1)));
}

export class ZoneNpcSim {
  recordDeath(death) {
    this.deaths.push(death);
    if (typeof this.onDeath === "function") this.onDeath(death);
  }

  constructor(mapId, world, camps, savedUniverse = null) {
    this.mapId = String(mapId).toLowerCase();
    this.world = { w: Number(world?.w) || 11000, h: Number(world?.h) || 7000 };
    this.camps = camps;
    this.universe = savedUniverse ? deserializeUniverse(savedUniverse) : createUniverse();
    // Event Halloween : phase persistée (survit aux restarts serveur).
    try {
      const rawHw = typeof savedUniverse === "string"
        ? JSON.parse(savedUniverse)?.halloween
        : savedUniverse?.halloween;
      this.halloween = normalizeHalloweenState(rawHw);
    } catch { this.halloween = normalizeHalloweenState(null); }
    this.halloweenSyncAt = 0;
    this.entries = new Map(); // uid -> { uid, campId, type, x, y, angle, hp, sh, hpMax, shMax, speed, dr, spread, tx, ty, killer }
    // Les camps et rosters gardent leur incarnation même après une purge de phase.
    // Sinon un nouveau kill réutilise la clé d'une récompense déjà attribuée.
    this.spawnSequences = new Map();
    this.campT = new Map(); // campId -> delai avant prochain essai de spawn
    this.players = new Map(); // clientId -> { x, y, dead, safe, hidden }
    this.safe = []; // cercles de non-agression { x, y, r }
    this.feed = new Map(); // "uid|by" -> { uid, by, total } (degats du tick)
    this.healFeed = new Map(); // uid -> { uid, hp, sh } (reparation JPC du tick)
    this.recentGone = []; // uids retires sans mort (despawn vague) : purge immediate cote client
    this.playerHits = []; // impacts NPC autoritaires a appliquer par MULTI_SERVER
    this.playerJams = [];
    this.playerSlows = []; // DCR-250 invisibles lancées par un NPC (MULTI_SERVER) // brouillages JAMX Creed lancés par un NPC (MULTI_SERVER)
    this.creedFx = []; // halos JAMX Creed de NPC à diffuser
    this.decloaks = []; // camouflages dissipés par les halos Mindfire
    this.iemBursts = []; // IEM claquées par les bots JPC : { playerId, npcUid, x, y }
    this.shotFx = []; // Visuels de tir des fights JPC : { by, x, y, tx, ty, key, n, npc }
    this.rocketFx = []; // Visuels roquettes JPC (rshot) : { by, kind, x, y, ang, tx, ty, spd, arcDir, arcScale, arcBoost, prange, miss, v }
    this.separationIndex = createSpatialPairIndex(512);
    // Journal des kills (2.5 s) : le respawn instantane des NPC normaux
    // effacerait sinon la mort avant le snapshot — le killer perdrait sa recompense.
    this.deaths = []; // { uid, type, x, y, killer, at }
    // GG d'hiver : convoi partagé { x, y, vx, vy, hp, hpMax } posé et déplacé
    // par SCRIPTS/WINTER_GATE.js ; ses attaquants le visent et l'abîment ici.
    this.convoy = null;
    this.convoySeq = 0;
    ensureMapSlots(this.universe, this.mapId, camps, Date.now(), this.world);
  }

  static async create(mapId, savedUniverse = null) {
    const id = String(mapId || "").toLowerCase();
    if (!/^[a-z0-9_-]+$/.test(id)) return null;
    // Alias client -> dossier (casse exacte, systèmes sensibles à la casse) :
    // la Low partagée vit dans MAPS/LOW_MAP, la Maudite dans MAPS/MAUDITE,
    // les BL dans MAPS/1-BL, 2-BL, 3-BL.
    const MAP_DIR_ALIASES = { low: "LOW_MAP", qz: "BLIGHTED_MAP", hades: "HADES_MAP", maudite: "MAUDITE", winter: "WINTER_MAP", "1-bl": "1-BL", "2-bl": "2-BL", "3-bl": "3-BL", "x-bl": "X-BL" };
    const dir = MAP_DIR_ALIASES[id] || id;
    try {
      const [{ WORLD }, spawns] = await Promise.all([
        import(`../MAPS/${dir}/WORLD.js`),
        import(`../MAPS/${dir}/SPAWNS.js`),
      ]);
      if (!WORLD || typeof spawns?.getZoneSpawns !== "function") return null;
      const world = { w: Number(WORLD.w) || 11000, h: Number(WORLD.h) || 7000 };
      const rawDefs = spawns.getZoneSpawns(world);
      // GG d'hiver : aucun camp, seulement les vagues du convoi.
      if (!Array.isArray(rawDefs) || (!rawDefs.length && id !== "winter")) return null;
      // Event Halloween (x-3..x-8, dates) + densité -30 % : mêmes règles qu'en solo.
      const defs = applyNpcDensityToCamps(
        appendHalloweenCamps(rawDefs, world, { npcTypes: NPC_TYPES, mapId: id }));
      // Cercles de non-agression (base) : meme calme qu'en solo.
      let safe = [];
      try {
        if (typeof spawns?.getZoneSafeModules === "function") {
          const mods = spawns.getZoneSafeModules(world);
          const z = mods?.zone;
          if (z && String(z.kind || "circle") === "circle" && Number.isFinite(Number(z.r))) {
            // Marge +50 : parité solo (z.r + SAFE_ZONE_MARGIN côté client).
            safe = [{ x: Number(z.x) || 0, y: Number(z.y) || 0, r: Number(z.r) + 50, kind: "base" }];
          }
          // Modules autonomes (controleurs de missions x-4 / x-5). Les x-5
          // n'ont volontairement aucune `zone` globale : leur `safeRadius`
          // est donc la seule source de verite pour la ZNA serveur.
          for (const module of mods?.modules || []) {
            const radius = Number(module?.safeRadius || 0);
            if (!(radius > 0)) continue;
            safe.push({
              x: Number(module.x) || 0,
              y: Number(module.y) || 0,
              r: radius,
              kind: "base",
            });
          }
        }
        // Maps PvP (4-0 à 4-5) : les portails ne protègent pas.
        if (typeof spawns?.getZonePortals === "function" && !/^4-[0-5]$/.test(id)) {
          for (const portal of spawns.getZonePortals(world) || []) {
            if (!portal || portal.hidden === true) continue;
            const destination = String(portal.toMap || "").trim().toLowerCase();
            // Les portails de Galaxy Gates (GG d'hiver et Hades comprises) ne
            // fournissent jamais de zone sure : même liste que le jeu
            // (portalProvidesSafety). Sinon les JPC se réparent au centre des
            // X-3, sur le portail d'hiver, même quand il est fermé.
            if (["alpha", "beta", "gamma", "eternal", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "winter", "hades"].includes(destination)) continue;
            // Rayon 500 : parité solo (450 + SAFE_ZONE_MARGIN côté client).
            safe.push({ x: Number(portal.x) || 0, y: Number(portal.y) || 0, r: 500, kind: "portal", portal });
          }
        }
      } catch {}
      // Meme identite que le client (ORBIT_ENGINE init zone : id = idx + 1).
      const camps = defs.map((c, idx) => ({
        id: idx + 1,
        type: String(c?.type || "unknown"),
        x: Number(c?.x) || 0,
        y: Number(c?.y) || 0,
        aggroRange: Number(c?.aggroRange ?? 700),
        respawn: Number(c?.respawn ?? 1.5),
        maxAlive: Math.max(1, Number(c?.maxAlive ?? 1)),
        speed: (c?.speed ?? null),
        // Camps fixes (boss BL...) : spawn/respawn au camp, comme le Cubikon.
        fixed: c?.fixed === true,
        // Zone de spawn (ex : Invoke BL) : { x1, y1, x2, y2 }.
        spawnArea: c?.spawnArea || null,
        spawnMinDistance: Math.max(0, Number(c?.spawnMinDistance) || 0),
        // Raid Low : numéro de vague (0/undefined = camp normal permanent).
        raidWave: Math.max(0, Math.floor(Number(c?.raidWave) || 0)) || 0,
        // Raid Low : IA chasseur type gate (traque map-wide, pas de fuite).
        hunter: c?.hunter === true,
        // Paliers QZ : attaque d'office, même un NPC passif par nature.
        aggressive: c?.aggressive === true,
        // Boss QZ (Gygerim) : cible au hasard à chaque tir, cadence fixe,
        // jamais de MISS, tir diffusé. Sans cette copie, le boss retombait
        // sur l'IA normale (focus du plus gros tapeur).
        qzBoss: c?.qzBoss === true,
        // Camp immobile (tire sans bouger).
        stationary: c?.stationary === true,
        // Vagues QZ : nombre de joueurs présents minimum pour apparaître.
        qzMinPlayers: Math.max(0, Math.floor(Number(c?.qzMinPlayers) || 0)),
        // Raid Low : camp à usage unique par vague (pas de respawn).
        noRespawn: c?.noRespawn === true,
        // Raid Low : relais fixe (ne bouge jamais, même poussé/attiré).
        anchored: c?.anchored === true,
        // Raid Low : portée de vue qui réveille un NPC endormi (0 = aucun).
        wakeRange: Math.max(0, Number(c?.wakeRange) || 0),
        // Event Halloween : rôle de phase (normal/boss), voir tick.
        event: c?.event === "halloween" ? "halloween" : null,
        role: c?.event === "halloween" ? String(c?.role || "normal") : null,
      }));
      const sim = new ZoneNpcSim(id, world, camps, savedUniverse);
      sim.safeAll = safe;
      sim.refreshSafe();
      // Murs de la map (zones grises) : les spawnArea (Invoke BL) les évitent.
      try {
        sim.walls = typeof spawns?.getZoneWalls === "function" ? spawns.getZoneWalls(world) || [] : [];
      } catch { sim.walls = []; }
      // QZ : les NPC ne traversent pas les murs (cadre de la map).
      sim.npcWallBlock = spawns?.NPC_WALL_BLOCK === true;
      // GG Hades : renforts à la mort propres à la map (spores des Lordakium
      // 1 à 3, aucun renfort pour les Emperor).
      sim.onKillOverride = spawns?.NPC_ON_KILL_OVERRIDE || null;
      // Map sans fuite (GG Hades) : aucun NPC ne s'enfuit, renforts compris.
      sim.noFlee = spawns?.NPC_NO_FLEE === true;
      // Raid Low : aucune vague active au démarrage (pas de spawn).
      sim.raidWave = 0;
      sim.raidWaveGen = 0;
      // Bots JPC natifs : roster seedé par map + heure (nouveau roster à
      // chaque heure sans redémarrer). Le serveur est la seule source.
      try {
        ensureJpcTypes();
        if (isJpcBotMap(id)) {
          const nowMs = Date.now();
          sim.spawnJpcRoster(buildJpcRoster(id, world, safe, sim.walls || [], nowMs), nowMs);
          sim.jpcBucket = jpcHourBucket(nowMs);
          sim.jpcTarget = sim.jpcAliveCount();
        }
      } catch {}
      return sim;
    } catch {
      return null; // pas une map zone (gate, base...) : pas de simu NPC
    }
  }

  setPlayer(clientId, x, y, flags = {}) {
    const f = (flags && typeof flags === "object") ? flags : { dead: flags };
    const pid = String(clientId);
    const prev = this.players.get(pid);
    const cloaked = f.cloaked === true;
    const bot = f.bot === true;
    this.players.set(pid, {
      x: Number(x) || 0, y: Number(y) || 0,
      dead: f.dead === true,
      bot,
      safe: f.safe === true,
      // Dans un cercle protecteur (portail / base), délais ZNA non compris.
      shelter: f.shelter === true,
      shipId: String(f.shipId || prev?.shipId || ""),
      untargetableUntil: Math.max(0, Number(f.untargetableUntil) || 0),
      cloaked,
      lockedTarget: String(f.lockedTarget || "").slice(0, 64),
      // Bouclier (0..1) pour la formation de riposte JPC (papillon/foreuse).
      shPct: Number.isFinite(Number(f.shPct)) ? Math.max(0, Math.min(1, Number(f.shPct))) : (Number.isFinite(Number(prev?.shPct)) ? prev.shPct : null),
    });
    // Bot activé : tous les NPC déjà touchés par ce joueur sont marqués
    // (récompense réduite même si le bot est coupé avant la mort).
    if (bot && !prev?.bot) {
      for (const e of this.entries.values()) {
        if (e?.dmgBy && e.dmgSeq === e.seq && e.dmgBy.has(pid)) this.markBotHit(e, pid);
      }
    }
    // Camouflage (ultime ou CPU) : les NPC perdent la cible sur le front
    // montant, comme en local (pas de poursuite ni de tir sur l'invisible).
    if (cloaked && !prev?.cloaked) {
      for (const e of this.entries.values()) {
        if (String(e.aggroBy || "") === pid) {
          e.aggroBy = null;
          e.aggroUntil = 0;
        }
        if (String(e.pendingAggroBy || "") === pid) e.pendingAggroBy = null;
        if (String(e.chaseId || "") === pid) e.chaseId = null;
      }
    }
  }

  // NPC touché par un joueur qui avait le bot actif (par incarnation).
  markBotHit(entry, pid) {
    if (!entry) return;
    if (!(entry.botBy instanceof Set) || entry.botSeq !== entry.seq) {
      entry.botBy = new Set();
      entry.botSeq = entry.seq;
    }
    entry.botBy.add(String(pid));
  }

  // Refuges du moment : seuls les portails ouverts (donc visibles) comptent.
  // Un portail qui se ferme ne protège plus, et les JPC posés dessus ou en
  // route vers lui repartent aussitôt (réparation finie ailleurs, sinon farm).
  refreshSafe(nowMs = Date.now()) {
    if (!this.safeAll) return;
    const gone = [], open = [];
    for (const z of this.safeAll) (!z.portal || isPortalOpen(z.portal, nowMs) ? open : gone).push(z);
    const closed = gone.filter((z) => (this.safe || []).includes(z));
    this.safe = open;
    if (!closed.length) return;
    for (const e of this.entries.values()) {
      if (e?.jpc !== true || e.jpcSafeX == null) continue;
      if (!closed.some((z) => Math.hypot(e.jpcSafeX - z.x, e.jpcSafeY - z.y) <= z.r)) continue;
      e.jpcSafeX = null; e.jpcSafeY = null;
      e.jpcMode = e.jpcMulling ? "farm" : "flee";
      e.jpcMulling = false; e.jpcMullUntil = 0;
    }
  }

  inSafe(x, y) {
    for (const z of this.safe || []) {
      const dx = Number(x) - z.x, dy = Number(y) - z.y;
      if (dx * dx + dy * dy <= z.r * z.r) return true;
    }
    return false;
  }

  // Bot JPC à l'abri : même règle que les joueurs. Tirer (joueur ou NPC)
  // retire la protection 5 s ; au portail, chaque tir de joueur reçu la
  // retire aussi 5 s. La base protège dès que le bot ne tire plus.
  jpcSheltered(e, nowMs = Date.now()) {
    if (!e || e.jpc !== true) return false;
    const kind = this.safeKindAt(Number(e.x) || 0, Number(e.y) || 0);
    if (!kind || nowMs < Number(e.jpcAttackAt || 0) + 5000) return false;
    return kind === "base" || nowMs >= Number(e.jpcPlayerHitAt || 0) + 5000;
  }

  // Type de zone protégée au point : "base" (base, contrôleurs de missions)
  // prioritaire sur "portal" ; null hors de toute zone.
  safeKindAt(x, y) {
    let kind = null;
    for (const z of this.safe || []) {
      const dx = Number(x) - z.x, dy = Number(y) - z.y;
      if (dx * dx + dy * dy > z.r * z.r) continue;
      if (z.kind !== "portal") return "base";
      kind = "portal";
    }
    return kind;
  }

  // Repousse un point hors des cercles de non-agression (+marge).
  pushOutSafe(x, y, margin = 250) {
    let px = Number(x), py = Number(y);
    for (const z of this.safe || []) {
      const dx = px - z.x, dy = py - z.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < z.r + margin) {
        px = z.x + (dx / d) * (z.r + margin);
        py = z.y + (dy / d) * (z.r + margin);
      }
    }
    return {
      x: clamp(px, 80, this.world.w - 80),
      y: clamp(py, 80, this.world.h - 80),
    };
  }

  // Portée de menace : même rayon que l'acquisition (x2 sur BL / 4-5).
  // Un top dégâts hors de portée ne retient plus le NPC : il prend le
  // meilleur tapeur à portée au lieu de le suivre à l'infini.
  threatRangeFor(e) {
    return (Number(e?.aggroRange) || 700) * aggroRangeMultFor(this.mapId);
  }

  threatCandidateOk(e, pid, nowMs) {
    const p = this.players.get(String(pid));
    if (!p) return null;
    if (!this.validTarget(p) && !this.retaliationOpen(e, pid, nowMs)) return null;
    return p;
  }

  // Tirage aléatoire parmi les tapeurs à portée (Mindfire / Invoke /
  // Protegit) : switch toutes les 3 s. Un seul candidat → pas de switch
  // (flux existant). Cible actuelle sortie des candidats → switch immédiat.
  // Retourne { id, x, y } pour un SWITCH, null pour garder le flux existant.
  shuffleThreatTarget(e, nowMs) {
    if (!e || !e.dmgBy || e.dmgSeq !== e.seq) return null;
    const range = this.threatRangeFor(e);
    const cands = [];
    for (const [pid] of e.dmgBy) {
      const p = this.threatCandidateOk(e, pid, nowMs);
      if (!p) continue;
      const d = Math.hypot(Number(p.x) - e.x, Number(p.y) - e.y);
      if (d > range) continue;
      cands.push(String(pid));
    }
    if (cands.length < 2) return null;
    const cur = e.chaseId != null ? String(e.chaseId) : (e.aggroBy != null ? String(e.aggroBy) : null);
    if (cur && cands.includes(cur) && nowMs < Number(e.threatShuffleAt || 0)) return null;
    const pick = cands[(Math.random() * cands.length) | 0] || cands[0];
    e.threatShuffleAt = nowMs + THREAT_SHUFFLE_MS;
    const p = this.players.get(pick);
    return p ? { id: pick, x: p.x, y: p.y } : null;
  }

  // Boss QZ : tire dans toute la map (aucune limite de portée).
  qzBossRange() {
    return Infinity;
  }

  // Boss QZ : cible tirée au hasard parmi tous les joueurs attaquables de
  // la map, jamais la même deux fois de suite (sauf s'il n'en reste qu'un).
  qzBossFarTarget(e, nowMs) {
    const cands = [];
    for (const [pid, p] of this.players) {
      if (!p || p.dead) continue;
      if (!this.validTarget(p) && !this.retaliationOpen(e, pid, nowMs)) continue;
      cands.push({ id: String(pid), x: p.x, y: p.y });
    }
    if (!cands.length) return null;
    let pool = cands;
    if (pool.length > 1 && e.qzLastShotId != null) {
      const other = pool.filter((c) => c.id !== String(e.qzLastShotId));
      if (other.length) pool = other;
    }
    const pick = pool[(Math.random() * pool.length) | 0] || pool[0];
    return { id: pick.id, x: pick.x, y: pick.y };
  }

  // Menace : le plus gros dégâts cumulés de l'incarnation parmi les joueurs
  // attaquables À PORTÉE, avec hystérésis (il faut dépasser la cible
  // actuelle de 25 % pour la détrôner). Sans ça, à plusieurs tapeurs le
  // NPC yoyote entre le dernier tapeur et le plus proche à chaque salve.
  // Retourne { id, x, y } pour un SWITCH, null pour garder le flux existant.
  topThreatTarget(e, nowMs) {
    if (!e || !e.dmgBy || e.dmgSeq !== e.seq) return null;
    const range = this.threatRangeFor(e);
    const inRange = (pid) => {
      const p = this.players.get(String(pid));
      if (!p) return false;
      const d = Math.hypot(Number(p.x) - e.x, Number(p.y) - e.y);
      return d <= range;
    };
    let curId = e.chaseId != null ? String(e.chaseId) : (e.aggroBy != null ? String(e.aggroBy) : null);
    let curDmg = 0;
    if (curId) {
      const p = this.players.get(curId);
      if (p && (this.validTarget(p) || this.retaliationOpen(e, curId, nowMs)) && inRange(curId)) {
        curDmg = Math.max(0, Number(e.dmgBy.get(curId)) || 0);
      } else {
        curId = null;
      }
    }
    let bestId = null, bestDmg = 0;
    for (const [pid, total] of e.dmgBy) {
      if (pid === curId) continue;
      const p = this.players.get(pid);
      if (!p) continue;
      if (!this.validTarget(p) && !this.retaliationOpen(e, pid, nowMs)) continue;
      if (!inRange(pid)) continue;
      const dmg = Math.max(0, Number(total) || 0);
      if (dmg > bestDmg) { bestDmg = dmg; bestId = pid; }
    }
    if (bestId == null) return null;
    if (curId != null && bestDmg < curDmg * THREAT_OVERTAKE_MULT) return null;
    const p = this.players.get(bestId);
    return p ? { id: bestId, x: p.x, y: p.y } : null;
  }

  // Cible valide : vivante, hors zone sure et non camouflée (ultime ou CPU).
  validTarget(p) {
    return !!p && !p.dead && !p.safe && !p.cloaked && Date.now() >= Number(p.untargetableUntil || 0);
  }

  // Riposte depuis une zone sure : le NPC frappé par un joueur protégé
  // garde le droit de le pourchasser et de le toucher tant que son aggro
  // est fraîche (refreshée par les impacts reçus). Parité solo : seul le
  // NPC visé riposte, les autres ignorent le joueur protégé.
  retaliationOpen(e, pid, nowMs) {
    if (!e || pid == null) return false;
    const p = this.players.get(String(pid));
    if (!p || p.dead || p.safe !== true) return false;
    if (Number(nowMs || Date.now()) < Number(p.untargetableUntil || 0)) return false;
    if (String(e.lastHitBy || "") !== String(pid)) return false;
    // Riposte = impacts frais seulement. Une fois la ZNA accordée (5 s
    // sans attaquer), plus aucun NPC ne touche le joueur, même ceux dont
    // l'aggro dure plus longtemps (boss, chasseurs, gates : 6 à 12 s).
    if (Number(nowMs || Date.now()) - Number(e.lastHitAt || 0) > 5000) return false;
    return Number(nowMs || Date.now()) < Number(e.aggroUntil || 0);
  }

  // MULTI_SERVER : laisse passer les dégâts de riposte vers un joueur
  // protégé (uniquement le NPC qu'il est en train de taper).
  allowsSafeHit(npcUid, pid) {
    if (!npcUid || pid == null) return false;
    const e = this.entries.get(String(npcUid));
    if (!e || !(e.hp > 0)) return false;
    return this.retaliationOpen(e, pid, Date.now());
  }

  breakPlayerLocks(clientId, untilMs) {
    const pid = String(clientId);
    const p = this.players.get(pid);
    if (p) p.untargetableUntil = Math.max(Number(p.untargetableUntil || 0), Number(untilMs) || 0);
    for (const e of this.entries.values()) {
      const fightingJpc = e.jpc === true && e.hp > 0 && p && !p.dead
        && e.jpcMode !== "flee" && e.jpcMode !== "repair"
        && (String(e.aggroBy || "") === pid || String(e.chaseId || "") === pid);
      if (fightingJpc) {
        const nowMs = Date.now();
        const pauseUntil = Math.max(nowMs, Number(untilMs) || 0);
        // Perdre le verrou ne termine pas le duel. Manoeuvre autour de la
        // derniere position connue, sans reacquisition ni farm pendant l'IEM.
        e.jpcIemPause = { id: pid, x: p.x, y: p.y, until: pauseUntil };
        e.aggroBy = pid;
        e.aggroUntil = pauseUntil + Math.max(1, Number(e.aggroUntil || 0) - nowMs);
        e.jpcPreyUid = null;
        e.jpcVisualParts = [];
      } else if (String(e.aggroBy || "") === pid) {
        e.aggroBy = null;
        e.aggroUntil = 0;
      }
      if (String(e.pendingAggroBy || "") === pid) e.pendingAggroBy = null;
      if (String(e.chaseId || "") === pid) e.chaseId = null;
    }
  }

  removePlayer(clientId) {
    this.players.delete(String(clientId));
  }

  // Menage : vire les joueurs qui ne sont plus dans la room (deco, kick,
  // changement de map, migration d'id) pour ne pas laisser de fantomes
  // que les NPC pourchasseraient eternellement.
  prunePlayers(keepIds) {
    try {
      const keep = new Set((Array.isArray(keepIds) ? keepIds : []).map(String));
      for (const pid of [...this.players.keys()]) {
        if (!keep.has(pid)) this.players.delete(pid);
      }
    } catch {}
  }

  // ---- Raid Low : activation de vague ----
  // Les camps raidWave > 0 ne spawnent que si leur vague est active.
  // Changer de vague despawn les NPC des autres vagues (purge partagée
  // immédiate côté client, sans récompense).
  // Phase active ? Mode multi-phases (Low : toutes les zones posées en
  // même temps) sinon la vague unique historique.
  raidPhaseOn(phase) {
    if (this.raidPhases instanceof Set && this.raidPhases.size) return this.raidPhases.has(phase);
    return phase === this.raidWave;
  }

  // Low : active plusieurs phases à la fois. newRun = nouvelle génération
  // (chaque camp à usage unique peut respawner une fois). dormant = phases
  // posées immobiles jusqu'à leur découverte (wakeRaidPhase).
  setRaidPhases(phases, { newRun = false, dormant = [] } = {}) {
    const next = new Set((phases || []).map((p) => Math.floor(Number(p) || 0)).filter((p) => p > 0));
    this.raidWave = 0;
    this.raidPhases = next;
    if (newRun) this.raidWaveGen = (Number(this.raidWaveGen) || 0) + 1;
    this.raidDormant = new Set([...(this.raidDormant || []), ...dormant].filter((p) => next.has(p)));
    const nowMs = Date.now();
    for (const [uid, e] of [...this.entries]) {
      if (!e || !(e.hp > 0)) continue;
      const camp = this.camps.find((c) => c.id === e.campId);
      if (camp && camp.raidWave > 0 && !next.has(camp.raidWave)) {
        try { markDead(this.universe, this.mapId, uid, nowMs); } catch {}
        this.entries.delete(uid);
        if (this.recentGone.length < 200) this.recentGone.push(uid);
      }
    }
    for (const camp of this.camps) {
      if (camp.raidWave > 0 && !next.has(camp.raidWave)) this.campT.set(camp.id, 0);
    }
  }

  // Low : réveille une phase découverte (les NPC bougent et attaquent).
  wakeRaidPhase(phase) {
    if (this.raidDormant instanceof Set) this.raidDormant.delete(phase);
    for (const e of this.entries.values()) {
      if (!e || !(e.hp > 0) || e.dormant !== true) continue;
      const camp = this.camps.find((c) => c.id === e.campId);
      if (camp && camp.raidWave === phase) e.dormant = false;
    }
  }

  // Low : relance les camps morts d'un type dans une phase (renforts du
  // Century Falcon, façon Cubikon). Renvoie le nombre de camps relancés.
  respawnRaidCamps(phase, type, near = null) {
    const alive = new Set();
    for (const e of this.entries.values()) if (e && e.hp > 0) alive.add(e.campId);
    let n = 0;
    for (const camp of this.camps) {
      if (camp.raidWave !== phase || camp.type !== type || alive.has(camp.id)) continue;
      camp._raidGen = -1;
      this.campT.set(camp.id, 0);
      // Renforts autour du maître (position actuelle).
      if (near && Number.isFinite(near.x) && Number.isFinite(near.y)) {
        const W = Number(this.world?.w) || 11000, H = Number(this.world?.h) || 7000;
        camp.spawnArea = {
          x1: Math.max(300, near.x - 500), y1: Math.max(300, near.y - 500),
          x2: Math.min(W - 300, near.x + 500), y2: Math.min(H - 300, near.y + 500),
        };
      }
      // Pas d'attente du délai de respawn normal du slot.
      try {
        const slot = getSlot(this.universe, this.mapId, slotUid(this.mapId, camp.id));
        if (slot) slot.respawnAtMs = 0;
      } catch {}
      n++;
    }
    return n;
  }

  // Low : position d'un NPC vivant d'un type dans une phase (ex. le boss).
  raidPhaseFind(phase, type) {
    for (const e of this.entries.values()) {
      if (!e || !(e.hp > 0) || e.type !== type) continue;
      const camp = this.camps.find((c) => c.id === e.campId);
      if (camp && camp.raidWave === phase) return { x: Number(e.x) || 0, y: Number(e.y) || 0 };
    }
    return null;
  }

  // QZ : entrée vivante d'un type dans une phase (le boss, pour son
  // bouclier et ses paliers : raidShieldOn / raidFloor).
  raidPhaseEntry(phase, type) {
    for (const e of this.entries.values()) {
      if (!e || !(e.hp > 0) || e.type !== type) continue;
      const camp = this.camps.find((c) => c.id === e.campId);
      if (camp && camp.raidWave === phase) return e;
    }
    return null;
  }

  // GG Hades : l'Emperor Lordakium explose (mort visible, sans récompense,
  // plus affiché) et se divise en 3 (1 vrai + 2 faux) répartis loin les uns
  // des autres sur la map. Les faux sont indiscernables à l'œil et pour le
  // bot (même type, mêmes PV/bouclier recopiés sur le vrai, uid de même
  // forme) ; seul indice : ils ne bougent pas. Le 1er impact sur un faux le
  // fait exploser. Renvoie { real, clones } (uids) ou null.
  hadesSplit(uid, cloneType, cloneCount = 2) {
    const e = this.entries.get(String(uid));
    const stats = statsFor(cloneType);
    if (!e || !(e.hp > 0) || !stats) return null;
    const nowMs = Date.now();
    const ox = Number(e.x) || 0, oy = Number(e.y) || 0;
    const snap = { ...e };
    // L'ancien reste en entrée morte (alive:false répété à chaque snapshot)
    // jusqu'au nettoyage : tous les écrans le font exploser puis le retirent.
    // campId retiré : le camp ne le ressuscite pas, purge à 3 s comme une
    // entité hors camp (le journal de mort a été diffusé entre-temps).
    try { if (e.campId) markDead(this.universe, this.mapId, e.uid, nowMs); } catch {}
    e.campId = null;
    e.hp = 0; e.sh = 0; e.killer = ""; e.cause = "split"; e.deadAt = nowMs;
    e.raidShieldOn = false; e.raidFloor = 0;
    this.recordDeath({ uid: e.uid, type: e.type, x: Math.round(ox), y: Math.round(oy), killer: "", cause: "split", seq: e.seq || 0, at: nowMs });
    const n = Math.max(1, Math.floor(cloneCount)) + 1;
    const realSlot = Math.floor(Math.random() * n);
    const start = Math.random() * TAU;
    // Grand ovale centré sur la map (≈ 3 800 px entre deux copies).
    const cx = this.world.w / 2, cy = this.world.h / 2;
    const rx = Math.max(800, this.world.w / 2 - 2200), ry = Math.max(600, this.world.h / 2 - 1300);
    let real = null;
    const clones = [];
    for (let i = 0; i < n; i++) {
      const ang = start + i * TAU / n + (Math.random() - 0.5) * 0.35;
      const x = clamp(cx + Math.cos(ang) * rx, 700, this.world.w - 700);
      const y = clamp(cy + Math.sin(ang) * ry, 700, this.world.h - 700);
      const seq = (this.waveSeq = (Number(this.waveSeq) || 0) + 1) + (Number(e.seq) || 0) * 100000;
      const nu = `${this.mapId}#wave${Number(this.waveSeq) || 0}`;
      const base = {
        ...snap, uid: nu, campId: null, seq, x, y, ax: x, ay: y, angle: Math.random() * TAU,
        killer: null, cause: null, deadAt: 0, firstBy: null, lastHitBy: null,
        lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [], dmgBy: null, dmgSeq: null,
        raidShieldOn: false, raidFloor: 0, chaseId: null, aggroBy: null, aggroUntil: 0,
        tx: null, ty: null, hunter: true, passive: false, hadesFake: false, hadesStill: false,
      };
      if (i === realSlot) {
        this.entries.set(nu, base);
        real = nu;
      } else {
        // Faux : copie exacte du vrai (type, PV, bouclier), immobile.
        this.entries.set(nu, { ...base, hadesFake: true, hadesStill: true });
        clones.push(nu);
      }
    }
    return { real, clones };
  }

  // Faux Emperor touché : il explose aussitôt, sans récompense (cause
  // ≠ "gun" : aucun gain serveur ; tueur vide : aucun butin client).
  hadesFakeReveal(e) {
    if (!e || !(e.hp > 0)) return;
    const nowMs = Date.now();
    e.hp = 0; e.sh = 0; e.killer = ""; e.cause = "fake"; e.deadAt = nowMs;
    this.recordDeath({ uid: e.uid, type: e.type, x: Math.round(e.x), y: Math.round(e.y), killer: "", cause: "fake", seq: e.seq || 0, at: nowMs });
  }

  // Tue sans récompense ni renfort (faux Emperor à la mort du vrai).
  killSilently(uids) {
    const nowMs = Date.now();
    for (const uid of uids || []) {
      const e = this.entries.get(String(uid));
      if (!e || !(e.hp > 0)) continue;
      // "split" et pas "boom" : "boom" = explosion kamikaze côté client
      // (dégâts aux joueurs proches).
      e.hp = 0; e.sh = 0; e.killer = ""; e.cause = "split";
      if (!e.campId) e.deadAt = nowMs;
      this.recordDeath({ uid: e.uid, type: e.type, x: Math.round(e.x), y: Math.round(e.y), killer: "", cause: "split", seq: e.seq || 0, at: nowMs });
    }
  }

  // Low : vivants d'une phase + « touchée » (un NPC a pris un coup).
  raidPhaseStatus(phase) {
    let alive = 0, hit = false;
    for (const e of this.entries.values()) {
      if (!e || !(e.hp > 0)) continue;
      const camp = this.camps.find((c) => c.id === e.campId);
      if (!camp || camp.raidWave !== phase) continue;
      alive++;
      if (e.lastHitBy != null || e.firstBy != null) hit = true;
    }
    return { alive, hit };
  }

  setRaidWave(n) {
    const wave = Math.max(0, Math.floor(Number(n) || 0));
    if (this.raidPhases instanceof Set && this.raidPhases.size) {
      // Sortie du mode multi-phases : on repart d'un état propre.
      this.raidPhases = new Set();
      this.raidDormant = new Set();
      this.raidWave = -1;
    }
    if (wave === this.raidWave) return;
    this.raidWave = wave;
    // Nouvelle activation de vague : les camps à usage unique peuvent
    // respawner une fois (génération suivante).
    if (wave > 0) this.raidWaveGen = (Number(this.raidWaveGen) || 0) + 1;
    const nowMs = Date.now();
    for (const [uid, e] of [...this.entries]) {
      if (!e || !(e.hp > 0)) continue;
      const camp = this.camps.find((c) => c.id === e.campId);
      if (camp && camp.raidWave > 0 && camp.raidWave !== wave) {
        try { markDead(this.universe, this.mapId, uid, nowMs); } catch {}
        this.entries.delete(uid);
        if (this.recentGone.length < 200) this.recentGone.push(uid);
      }
    }
    for (const camp of this.camps) {
      if (camp.raidWave > 0 && camp.raidWave !== wave) this.campT.set(camp.id, 0);
    }
  }

  // --- Event Halloween (multi, partagé par map) ---
  // Compteur : 50 normaux tués -> purge + 3 boss ; 3 boss tués -> retour.
  // Un boss tué ne respawn pas pendant sa phase (camp mémorisé).
  noteHalloweenKill(type, campId = null) {
    if (!isHalloweenMapActive(this.mapId)) return;
    const role = halloweenRoleOf(type);
    if (!role) return;
    const res = applyHalloweenKill(this.halloween, role, campId);
    this.halloween = res.state;
    if (res.transition === "toBoss") this.purgeHalloween("normal");
  }

  // Purge silencieuse (pas de journal deaths : ni récompense, ni compteur).
  // role null = tous les rôles (fin d'event).
  purgeHalloween(roleOrNull = "normal") {
    const nowMs = Date.now();
    for (const [uid, e] of [...this.entries]) {
      if (!e || !(e.hp > 0)) continue;
      if (!isHalloweenVariantType(e.type)) continue;
      if (roleOrNull && halloweenRoleOf(e.type) !== roleOrNull) continue;
      try { markDead(this.universe, this.mapId, uid, nowMs); } catch {}
      this.entries.delete(uid);
      if (this.recentGone.length < 200) this.recentGone.push(uid);
    }
  }

  // Apparition / disparition en direct (toutes les 5 s), sans restart.
  syncHalloween(nowMs) {
    if (nowMs - (this.halloweenSyncAt || 0) < 5000) return;
    this.halloweenSyncAt = nowMs;
    const active = isHalloweenMapActive(this.mapId);
    const has = this.camps.some((c) => c?.event === "halloween");
    if (active && !has) {
      const extras = appendHalloweenCamps([], this.world, { npcTypes: NPC_TYPES, mapId: this.mapId });
      if (!extras.length) return;
      let nextId = 0;
      for (const c of this.camps) nextId = Math.max(nextId, Number(c?.id) || 0);
      for (const c of extras) {
        nextId += 1;
        this.camps.push({
          id: nextId,
          type: String(c.type),
          x: Number(c.x) || 0,
          y: Number(c.y) || 0,
          aggroRange: Number(c.aggroRange ?? 700),
          respawn: Number(c.respawn ?? 1.5),
          maxAlive: Math.max(1, Number(c.maxAlive ?? 1)),
          speed: null,
          fixed: true,
          spawnArea: null,
          spawnMinDistance: 0,
          raidWave: 0,
          hunter: false,
          noRespawn: false,
          event: "halloween",
          role: String(c.role || "normal"),
        });
      }
      try { ensureMapSlots(this.universe, this.mapId, this.camps, nowMs); } catch {}
    } else if (!active && has) {
      this.purgeHalloween(null);
      this.camps = this.camps.filter((c) => c?.event !== "halloween");
      try { ensureMapSlots(this.universe, this.mapId, this.camps, nowMs); } catch {}
      this.halloween = normalizeHalloweenState(null);
    }
  }

  // --- Events itinérants (UFONIT dominical, Ice Meteoroid d'hiver) ---
  // 1 seul NPC à la fois sur un groupe de maps : purge locale + compteur,
  // le placement cross-map est piloté par createRoamingEventController()
  // (bas de fichier).
  purgeRoamingEvent(event, type) {
    const nowMs = Date.now();
    const purged = new Set();
    for (const [uid, e] of [...this.entries]) {
      if (!e || e.type !== type || !(e.hp > 0)) continue;
      try { markDead(this.universe, this.mapId, uid, nowMs); } catch {}
      this.entries.delete(uid);
      purged.add(uid);
      if (this.recentGone.length < 200) this.recentGone.push(uid);
    }
    // Minions (Icy de l'Ice Meteoroid) retirés avec leur maître.
    if (purged.size) {
      for (const [uid, e] of [...this.entries]) {
        if (!e || !purged.has(e.masterUid)) continue;
        this.entries.delete(uid);
        if (this.recentGone.length < 200) this.recentGone.push(uid);
      }
    }
    if (this.camps.some((c) => c?.event === event)) {
      this.camps = this.camps.filter((c) => c?.event !== event);
      try { ensureMapSlots(this.universe, this.mapId, this.camps, nowMs); } catch {}
    }
  }

  roamingLiveCount(type) {
    let n = 0;
    try {
      for (const e of this.entries.values()) {
        if (e && e.type === type && e.hp > 0) n++;
      }
    } catch {}
    return n;
  }

  purgeSunday() { this.purgeRoamingEvent("sunday", SUNDAY_UFONIT_TYPE); }
  sundayLiveCount() { return this.roamingLiveCount(SUNDAY_UFONIT_TYPE); }
  purgeWinter() { for (const type of WINTER_TYPES) this.purgeRoamingEvent("winter", type); }
  winterLiveCount() { let n = 0; for (const type of WINTER_TYPES) n += this.roamingLiveCount(type); return n; }

  // Nombre de NPC de la vague active encore en vie.
  raidWaveAliveCount() {
    let n = 0;
    for (const e of this.entries.values()) {
      if (!e || !(e.hp > 0)) continue;
      const camp = this.camps.find((c) => c.id === e.campId);
      if (camp && camp.raidWave > 0 && this.raidPhaseOn(camp.raidWave)) n++;
    }
    return n;
  }

  // Raid Low : NPC vivants d'un type dans la vague active (ex. le boss).
  raidWaveAliveOfType(type) {
    let n = 0;
    for (const e of this.entries.values()) {
      if (!e || !(e.hp > 0) || e.type !== type) continue;
      const camp = this.camps.find((c) => c.id === e.campId);
      if (camp && camp.raidWave > 0 && this.raidPhaseOn(camp.raidWave)) n++;
    }
    return n;
  }

  // Raid Low : fin du boss — tous les NPC restants de la vague active
  // explosent (mort sans tueur = aucune récompense, explosion côté client).
  explodeRaidWave() {
    const nowMs = Date.now();
    let n = 0;
    for (const e of this.entries.values()) {
      if (!e || !(e.hp > 0)) continue;
      const camp = this.camps.find((c) => c.id === e.campId);
      if (!camp || !(camp.raidWave > 0) || !this.raidPhaseOn(camp.raidWave)) continue;
      e.hp = 0; e.sh = 0; e.deadAt = nowMs;
      e.killer = "";
      e.cause = "gun";
      this.recordDeath({ uid: e.uid, type: e.type, x: Math.round(e.x), y: Math.round(e.y), killer: "", cause: "gun", seq: e.seq || 0, at: nowMs });
      n++;
    }
    return n;
  }

  randomPos(pad = 80) {
    // Les NPC peuvent aller partout sur la map, meme sur la base.
    // Aucune exclusion de zone sure (evite les stacks aux bords).
    return {
      x: pad + Math.random() * Math.max(1, this.world.w - pad * 2),
      y: pad + Math.random() * Math.max(1, this.world.h - pad * 2),
    };
  }

  inWall(x, y, margin) {
    const walls = Array.isArray(this.walls) ? this.walls : [];
    if (!walls.length) return false;
    const m = Math.max(0, Number(margin) || 0);
    for (const w of walls) {
      const hw = Number(w?.w || 0) / 2 + m;
      const hh = Number(w?.h || 0) / 2 + m;
      if (Math.abs(Number(x) - Number(w?.x || 0)) <= hw && Math.abs(Number(y) - Number(w?.y || 0)) <= hh) return true;
    }
    return false;
  }

  // Murs bloquants (QZ) : le pas qui fait entrer le NPC dans un mur est
  // annulé axe par axe (glisse le long du mur). Un NPC déjà dans un mur
  // (spawn, ancien état) reste libre d'en sortir.
  wallSlide(e, ox, oy) {
    if (!this.npcWallBlock || !e || e.jpc) return;
    const r = Math.max(0, Number(e.r) || 18);
    if (!this.inWall(e.x, e.y, r) || this.inWall(ox, oy, r)) return;
    // Bloqué par un mur : l'errance repart vers un autre point (sinon le
    // NPC reste collé au mur à pousser vers un point inatteignable).
    e.tx = null; e.ty = null;
    if (!this.inWall(e.x, oy, r)) { e.y = oy; return; }
    if (!this.inWall(ox, e.y, r)) { e.x = ox; return; }
    e.x = ox; e.y = oy;
  }

  // Point d'errance (e.tx / e.ty). Murs bloquants (QZ) : point toujours à
  // bonne distance des murs, pour que le NPC navigue dans la carte au lieu
  // de longer ou pousser le cadre.
  roamPoint(e) {
    const pick = () => {
      const a = Math.random() * TAU, dist = 400 + Math.random() * 800;
      return { x: clamp(e.x + Math.cos(a) * dist, 80, this.world.w - 80), y: clamp(e.y + Math.sin(a) * dist, 80, this.world.h - 80) };
    };
    let p = pick();
    if (this.npcWallBlock) {
      const margin = Math.max(0, Number(e.r) || 18) + 250;
      for (let i = 0; i < 12 && this.inWall(p.x, p.y, margin); i++) p = pick();
      // Repli : vers le centre de la map.
      if (this.inWall(p.x, p.y, margin)) p = { x: this.world.w / 2 + (Math.random() - 0.5) * 1200, y: this.world.h / 2 + (Math.random() - 0.5) * 1200 };
    }
    e.tx = p.x; e.ty = p.y;
  }

  areaPos(camp, pad = 80) {
    const a = camp?.spawnArea;
    if (camp.spawnMinDistance > 0) {
      return pickSpacedSpawnPosition({ area: a, walls: this.walls || [],
        minDistance: camp.spawnMinDistance,
        occupied: [...this.entries.values()].filter(entry => entry.hp > 0
          && entry.type === camp.type && entry.campId !== camp.id) });
    }
    if (a && [a.x1, a.y1, a.x2, a.y2].every((v) => Number.isFinite(Number(v)))) {
      const ax1 = Math.min(Number(a.x1), Number(a.x2));
      const ax2 = Math.max(Number(a.x1), Number(a.x2));
      const ay1 = Math.min(Number(a.y1), Number(a.y2));
      const ay2 = Math.max(Number(a.y1), Number(a.y2));
      // Jamais dans les zones grises (murs) pour les spawnArea (Invoke BL).
      const stats = statsFor(camp?.type);
      const margin = (Number(stats?.r) || 60) + 30;
      let x = ax1 + Math.random() * Math.max(0, ax2 - ax1);
      let y = ay1 + Math.random() * Math.max(0, ay2 - ay1);
      for (let t = 0; t < 12 && this.inWall(x, y, margin); t++) {
        x = ax1 + Math.random() * Math.max(0, ax2 - ax1);
        y = ay1 + Math.random() * Math.max(0, ay2 - ay1);
      }
      if (this.inWall(x, y, margin) && Number.isFinite(Number(camp?.x)) && Number.isFinite(Number(camp?.y))) {
        x = clamp(Number(camp.x), 80, this.world.w - 80);
        y = clamp(Number(camp.y), 80, this.world.h - 80);
      }
      return { x, y };
    }
    return this.randomPos(pad);
  }

  nextSpawnSequence(uid) {
    const key = String(uid);
    const seq = Math.max(this.spawnSequences.get(key) || 0,
      Number(this.entries.get(key)?.seq) || 0) + 1;
    this.spawnSequences.set(key, seq);
    return seq;
  }

  spawnFor(camp, nowMs) {
    const uid = slotUid(this.mapId, camp.id);
    const stats = statsFor(camp.type);
    if (!stats) return false; // type inconnu : slot ignore definitivement
    const isCubikon = camp.type === "npc_Cubikon";
    const isFixedCamp = isCubikon || camp.fixed === true;
    const pos = isFixedCamp ? { x: camp.x, y: camp.y } : this.areaPos(camp);
    if (!pos) return false;
    markAlive(this.universe, this.mapId, uid, nowMs);
    // Camp à usage unique (raid) : marqué comme spawné pour cette
    // activation de vague (anti-respawn, voir tick).
    if (camp.noRespawn === true) camp._raidGen = Number(this.raidWaveGen) || 0;
    if (camp.roaming === true) camp._roamSpawned = true;
    this.entries.set(uid, {
      uid, campId: camp.id, type: camp.type,
      x: clamp(pos.x, 80, this.world.w - 80),
      y: clamp(pos.y, 80, this.world.h - 80),
      angle: Math.random() * TAU,
      hp: stats.hpMax, sh: stats.shMax,
      hpMax: stats.hpMax, shMax: stats.shMax,
      speed: (camp.speed ?? stats.speed), dr: stats.dr, spread: stats.spread,
      r: stats.r,
      passive: camp.aggressive === true ? false : !!stats.passive, kamikaze: !!stats.kamikaze,
      explodeOnTouch: !!stats.explodeOnTouch, explodeRadius: stats.explodeRadius, explodeDmg: stats.explodeDmg,
      canShoot: stats.canShoot, shootRange: stats.shootRange, shootRate: stats.shootRate,
      bulletDmg: stats.bulletDmg, burst: stats.burst, shootCd: 0.2 + Math.random() * 0.5,
      dmgRange: stats.dmgRange,
      aggroRange: camp.aggroRange, aggroHoldMs: Math.max(1000, (camp.aggroHold ?? 3.5) * 1000),
      hunter: camp.hunter === true,
      anchored: camp.anchored === true, ax: clamp(pos.x, 80, this.world.w - 80), ay: clamp(pos.y, 80, this.world.h - 80),
      // Low : NPC de zone endormi (immobile, n'attaque pas) jusqu'à ce
      // qu'un joueur le voie ou qu'il voie un joueur (wakeRange).
      dormant: camp.wakeRange > 0 && camp.raidWave > 0 && this.raidDormant instanceof Set && this.raidDormant.has(camp.raidWave),
      wakeRange: camp.wakeRange || 0,
      // Low : NPC découvert (visible partout sur la minimap).
      lowDisc: camp.raidWave > 0 && this.raidPhases instanceof Set && this.raidPhases.size > 0
        && !(camp.wakeRange > 0 && this.raidDormant instanceof Set && this.raidDormant.has(camp.raidWave)),
      // Camp immobile (Hitac enneigée) : tire mais ne se déplace jamais.
      stationary: camp.stationary === true,
      // Boss QZ : nouvelle cible à chaque tir (le plus loin, au hasard si
      // les joueurs sont groupés au même endroit).
      qzBoss: camp.qzBoss === true,
      // Errance seule (Hitac Givré) : se déplace sur la map sans jamais
      // chasser ni fuir ; ses attaques (Creed, DCR) restent actives.
      roamOnly: camp.roamOnly === true,
      // Patrouille de portail en portail (Hitac Givré) : copie par entrée.
      patrol: camp.patrol && Array.isArray(camp.patrol.route) && camp.patrol.route.length >= 2
        ? { ...camp.patrol, heading: null } : null,
      aggroBy: null, aggroUntil: 0,
      tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
      lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
      orbitDir: Math.random() < 0.5 ? -1 : 1, orbitT: 2 + Math.random() * 3,
      seq: this.nextSpawnSequence(uid),
    });
    if (camp.escort) {
      try {
        const master = this.entries.get(uid);
        if (master) master.escortShield = camp.escort.shieldMaster === true;
        this.spawnEscort(master, camp.escort);
      } catch {}
    }
    return true;
  }

  // Escorte en formation (Hitac enneigée) : minions liés au maître, chacun
  // à un décalage fixe autour de lui (recollés à chaque tick, voir tick).
  // Maître mort : désagrégation comme les Protegit d'un Cubikon.
  spawnEscort(master, escort) {
    if (!master || !statsFor(escort?.type) || !Array.isArray(escort.offsets)) return;
    for (const [i, off] of escort.offsets.entries()) this.spawnEscortOne(master, escort, i, off, 0);
  }

  // Un minion d'escorte. life = n° de vie (0 = apparition, puis 1, 2…) :
  // uid distinct à chaque réapparition (le client le voit comme un nouveau
  // NPC), suffixe ":es<i>" gardé pour l'ordre d'affichage.
  spawnEscortOne(master, escort, i, off, life) {
    const stats = statsFor(escort?.type);
    if (!master || !stats) return;
    {
      const uid = life > 0 ? `${master.uid}:r${life}:es${i}` : `${master.uid}:es${i}`;
      const seq = i + 1 + life * 10 + (Number(master.seq) || 0) * 100000;
      this.entries.set(uid, {
        uid, campId: null, type: escort.type,
        masterUid: master.uid, masterSeq: Number(master.seq) || 0,
        escortOffset: { dx: Number(off.dx) || 0, dy: Number(off.dy) || 0 },
        escortIdx: i, escortLife: life, escortDef: escort,
        x: clamp(master.x + (Number(off.dx) || 0), 80, this.world.w - 80),
        y: clamp(master.y + (Number(off.dy) || 0), 80, this.world.h - 80),
        angle: 0,
        hp: stats.hpMax, sh: stats.shMax,
        hpMax: stats.hpMax, shMax: stats.shMax,
        speed: stats.speed, dr: stats.dr, spread: stats.spread,
        r: stats.r,
        passive: false, kamikaze: false,
        explodeOnTouch: false, explodeRadius: 0, explodeDmg: 0,
        canShoot: stats.canShoot, shootRange: stats.shootRange, shootRate: stats.shootRate,
        bulletDmg: stats.bulletDmg, burst: stats.burst, shootCd: 0.2 + Math.random() * 0.5,
        aggroRange: 700, aggroHoldMs: 8000,
        aggroBy: null, aggroUntil: 0,
        tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
        lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
        masterKiller: null, decaying: false, decayPerSec: 0, decayAge: 0,
        fleeVx: 0, fleeVy: 0, deadAt: 0,
        orbitDir: 1, orbitT: 3,
        seq,
      });
    }
  }

  // ---- Bots JPC natifs (multijoueur) ----
  // Faux joueurs simulés par le serveur : visibles et identiques pour tous
  // (positions, PV, farm, fuite, riposte). Même pipeline que le NPC police
  // Awakened : coque joueur, drones, tir façon joueur.
  spawnJpcRoster(roster, nowMs) {
    if (!Array.isArray(roster) || !roster.length) return;
    // Adresse au combat : 1-1 maladroite (riposte 4 s), 1-8/BL agressive (12 s).
    const mapSkill = jpcSkillForMap(this.mapId);
    for (const def of roster) {
      if (!def || !def.uid) continue;
      const drones = def.drones || { count: 4, formation: "standard", design: "havoc", designs: ["havoc"], level: 1 };
      this.entries.set(String(def.uid), {
        uid: String(def.uid), campId: null, type: String(def.type),
        x: clamp(Number(def.x) || 0, 80, this.world.w - 80),
        y: clamp(Number(def.y) || 0, 80, this.world.h - 80),
        angle: Math.random() * TAU,
        hp: Math.max(1, Number(def.hpMax) || 50000), sh: Math.max(0, Number(def.shMax) || 0),
        hpMax: Math.max(1, Number(def.hpMax) || 50000), shMax: Math.max(0, Number(def.shMax) || 0),
        speed: Math.max(40, Number(def.speed) || 300), dr: 0, spread: 0.8,
        r: 20,
        passive: false, kamikaze: false,
        canShoot: true, shootRange: 700, shootRate: 1,
        bulletDmg: Math.max(1, Number(def.bulletDmg) || 500), burst: 1, shootCd: 0.5 + Math.random() * 0.5,
        // Jamais d'aggro de proximité : riposte aux dégâts uniquement.
        // Tient son agresseur 4 s (1-1) … 12 s (1-8/BL).
        aggroRange: 0, aggroHoldMs: Math.round(4000 + 8000 * mapSkill),
        hunter: false,
        aggroBy: null, aggroUntil: 0,
        tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
        lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
        orbitDir: Math.random() < 0.5 ? -1 : 1, orbitT: 2 + Math.random() * 3,
        seq: this.nextSpawnSequence(def.uid),
        isJpcBot: true, jpc: true,
        jpcTier: tierForMap(this.mapId),
        jpcPseudo: String(def.pseudo || "JPC"),
        jpcDrones: { count: Math.max(2, Math.min(10, Number(drones.count) || 4)),
          formation: String(drones.formation || "standard"),
          design: String(drones.design || "havoc"),
          designs: (Array.isArray(drones.designs) && drones.designs.length ? drones.designs : [String(drones.design || "havoc")]).slice(0, 12).map(String),
          level: Math.max(1, Math.min(6, Number(drones.level) || 1)) },
        jpcAmmo: String(def.ammo || "x4"), jpcAmmoBase: String(def.ammo || "x4"),
        jpcVisualParts: [], jpcRepairTick: 0, jpcLastHit: 0,
        vx: 0, vy: 0,
        jpcShootT: 0, jpcNpcDpsAt: 0, jpcPreyUid: null, jpcRetargetAt: 0,
        // Roquettes façon vrai joueur.
        jpcRockets: (def.rockets && typeof def.rockets === "object") ? { ...def.rockets } : { standard: "r310" },
        jpcRocketAt: 0, jpcRocketSeq: 0,
        // Courage variable + glandouille portail + pause entre kills (comme en solo).
        jpcFleeAt: Number(def.fleeAt) || 0.35,
        jpcBreatherUntil: 0,
        jpcMullUntil: 0, jpcMulling: false,
        jpcMode: "farm", jpcSafeX: null, jpcSafeY: null,
        jpcIemAt: 0, jpcIshUntil: 0, jpcIshAt: 0,
        jpcSkill: mapSkill,
        jpcX6Until: 0, jpcX6At: 0, jpcRespawnAt: 0,
        // Formations par rôle (préférences du roster, stables pour ce bot).
        jpcForms: (def.forms && typeof def.forms === "object") ? { ...def.forms } : (() => {
          try {
            const t = JPC_TIERS[Number(tierForMap(this.mapId))] || JPC_TIERS[1];
            const c = Math.max(2, Math.min(10, Number(drones.count) || 4));
            return rollJpcFormSet(t.forms, c);
          } catch { return { farm: "standard", riposte: "standard", flee: "standard", travel: "standard" }; }
        })(),
        // Parité bot Kill : poursuite / passif / scan post-kill / ban mur.
        jpcCloseId: null, jpcChaseId: null, jpcAggroId: null,
        jpcPostKillAt: 0, jpcWallBan: {},
      });
    }
    // La cible suit le remplissage réel (spawn initial comme renforts
    // horaires) : les respawns 90 s maintiennent ce nombre, jamais plus.
    try {
      this.jpcTarget = Math.max(Number(this.jpcTarget) || 0, this.jpcAliveCount());
    } catch {}
  }

  // Nombre de JPC vivants sur la map.
  jpcAliveCount() {
    let n = 0;
    try {
      for (const e of this.entries.values()) {
        if (e && e.jpc === true && e.hp > 0) n++;
      }
    } catch {}
    return n;
  }

  // Rotation horaire : à chaque nouvelle heure le nombre de JPC change
  // (nouveau roster seedé). Croissance = renforts immédiats (nouveaux bots,
  // uids uniques) ; décroissance = pas de respawn au-delà de la cible, les
  // bots en vie finissent leur fight (jamais de disparition en combat).
  jpcApplyHourBucket(nowMs) {
    let bucket = null;
    try { bucket = jpcHourBucket(nowMs); } catch { return; }
    if (bucket === this.jpcBucket) return;
    const first = this.jpcBucket == null;
    this.jpcBucket = bucket;
    const alive = this.jpcAliveCount();
    if (first) {
      // Première observation (sim construite à la main, hors factory) : la
      // population actuelle devient la référence, sans renforts surprises.
      try { this.jpcTarget = Math.max(Number(this.jpcTarget) || 0, alive); } catch {}
      return;
    }
    let want = 0;
    try { want = jpcRosterCount(this.mapId, nowMs); } catch { return; }
    if (!(want > 0)) return;
    this.jpcTarget = want;
    const missing = want - alive;
    if (missing <= 0) return;
    // Renforts : bots frais du nouveau roster (jamais d'écrasement d'uid :
    // suffixe d'heure, les anciens bots gardent les leurs ; pseudos uniques
    // face aux vivants, chaque JPC reste identifiable).
    let fresh = [];
    try {
      const livePseudos = new Set();
      for (const o of this.entries.values()) {
        if (o && o.jpc === true && o.hp > 0 && o.jpcPseudo) livePseudos.add(String(o.jpcPseudo));
      }
      fresh = buildJpcRoster(this.mapId, this.world, this.safe || [], this.walls || [], nowMs, livePseudos) || [];
    } catch {}
    const gen = (Number(this.jpcGen) || 0) + 1;
    this.jpcGen = gen;
    const defs = [];
    for (let i = 0; i < fresh.length && defs.length < missing; i++) {
      const def = fresh[i];
      if (!def) continue;
      defs.push({ ...def, uid: `${this.mapId}#jpcH${bucket}g${gen}-${i}` });
    }
    if (defs.length) {
      try { this.spawnJpcRoster(defs, nowMs); } catch {}
    }
  }

  // Même propriétaire pour la couleur et les récompenses, jusqu'à la
  // libération du verrou (délai commun aux joueurs et aux JPC).
  jpcPreyClaimed(uid) {
    const prey = this.entries.get(String(uid || ""));
    return prey?.lockBy != null
      && (prey.lockJpc === true || this.entries.get(String(prey.lockBy))?.jpc === true);
  }

  // Position de (re)spawn JPC : aléatoire hors zones sûres et murs.
  jpcSpawnPos() {
    for (let i = 0; i < 40; i++) {
      const p = this.randomPos(300);
      if (this.inSafe(p.x, p.y)) continue;
      if (this.inWall(p.x, p.y, 30)) continue;
      return p;
    }
    return { x: this.world.w / 2, y: this.world.h / 2 };
  }

  entryAlive(uid) {
    if (uid == null) return null;
    const e = this.entries.get(String(uid));
    return e && e.hp > 0 ? e : null;
  }

  // Proie toujours valide ? Non si morte, trop loin, lockée par un joueur
  // ou reprise par un autre JPC (cible collante : on finit sa cible sinon).
  jpcPlayerOwnsPrey(prey) {
    if (prey.lockBy != null) return true;
    for (const p of this.players.values()) {
      if (!p.dead && p.lockedTarget === String(prey.uid)) return true;
    }
    return false;
  }

  jpcWallBanActive(e, uid) {
    try {
      const until = Number(e?.jpcWallBan?.[String(uid)] || 0);
      if (!(until > Date.now())) {
        if (until && e?.jpcWallBan) { try { delete e.jpcWallBan[String(uid)]; } catch {} }
        return false;
      }
      return true;
    } catch { return false; }
  }

  jpcNpcInWall(n) {
    try {
      if (!n) return false;
      return this.inWall(Number(n.x) || 0, Number(n.y) || 0, Math.max(0, Number(n.r) || 18));
    } catch { return false; }
  }

  // Stand façon bot Kill : 250 si passif, 120 si poursuite, sinon hors
  // portée NPC (jpcCombatDistance).
  jpcStandD(e, prey) {
    const fullD = jpcCombatDistance(e, prey);
    const canShoot = (Number(prey?.shootRange) || 0) > 0;
    let engaging = false;
    try {
      engaging = (prey?.jpcAggroUid === e.uid) || (prey?.aggroBy === e.uid);
    } catch { engaging = false; }
    if (engaging) e.jpcAggroId = prey.uid;
    if (!canShoot && engaging !== true && e.jpcAggroId !== prey.uid && e.jpcChaseId !== prey.uid) {
      return Math.min(fullD, 250);
    }
    const d = Math.hypot(Number(prey.x) - e.x, Number(prey.y) - e.y);
    if (!canShoot) {
      if (e.jpcCloseId !== prey.uid && d <= fullD + 60) e.jpcCloseId = prey.uid;
      let fleeing = false;
      if (e.jpcCloseId === prey.uid && d > 0.01) {
        if (d > fullD + 150) fleeing = true;
        else if (d > fullD + 60) {
          const rdx = Number(prey.x) - e.x, rdy = Number(prey.y) - e.y;
          const rvx = (Number(prey.vx) || 0) - (Number(e.vx) || 0);
          const rvy = (Number(prey.vy) || 0) - (Number(e.vy) || 0);
          if ((rvx * rdx + rvy * rdy) / Math.max(1, d) > 150) fleeing = true;
        }
      }
      if (fleeing) e.jpcChaseId = prey.uid;
      else if (e.jpcChaseId === prey.uid && d <= 120) e.jpcChaseId = null;
      if (e.jpcChaseId === prey.uid) return 120;
    }
    return fullD;
  }

  // Bouclier de l'adversaire (0..1) pour la formation de riposte : papillon
  // si gros bouclier, foreuse pour finir. null si inconnu (préférence du bot).
  jpcFoeShieldFrac(pid) {
    try {
      const p = this.players.get(String(pid));
      if (!p) return null;
      const pct = Number(p.shPct);
      if (Number.isFinite(pct)) return Math.max(0, Math.min(1, pct));
      const max = Number(p.shMax);
      if (!(max > 0)) return null;
      return Math.max(0, Math.min(1, (Number(p.sh) || 0) / max));
    } catch { return null; }
  }

  // Assaillants du bot : NPC au contact en plein combat (provoqué par lui
  // ou déjà accrochés — ça sent le surnombre, comme un vrai joueur).
  jpcFoeCount(e, maxD = 1200) {
    let n = 0;
    try {
      const lim2 = Math.max(0, Number(maxD) || 0) ** 2;
      const nowMs = Date.now();
      for (const o of this.entries.values()) {
        if (!o || o === e || !(Number(o.hp) > 0) || o.jpc === true) continue;
        if (!isJpcFarmable(o)) continue;
        const dx = Number(o.x) - Number(e.x), dy = Number(o.y) - Number(e.y);
        if (dx * dx + dy * dy > lim2) continue;
        if (o.jpcAggroUid === e.uid && nowMs < Number(o.jpcAggroUntil || 0)) { n++; continue; }
        if (o.chaseId != null || (o.aggroBy != null && nowMs < Number(o.aggroUntil || 0))) n++;
      }
    } catch {}
    return n;
  }

  jpcPreyValid(e) {
    // Cible collante façon vrai joueur : le bot garde sa proie même si un
    // joueur la locke à son tour (lock gris côté joueur, pas d'abandon).
    // Invalide seulement si morte/infarmable, trop loin, ou reprise par un
    // autre JPC. Le lock joueur n'est évité que pour les NOUVELLES proies
    // (jpcPickPrey, politesse anti-vol).
    try {
      const cur = e && e.jpcPreyUid != null ? this.entries.get(String(e.jpcPreyUid)) : null;
      if (!cur || !isJpcFarmable(cur)) return false;
      if (cur.lockBy != null && String(cur.lockBy) !== String(e.uid)) return false;
      if (Math.hypot(Number(cur.x) - e.x, Number(cur.y) - e.y) > 3400) return false;
      if (this.jpcNpcInWall(cur)) return false;
      if (cur.uid != null && this.jpcWallBanActive(e, cur.uid)) return false;
      for (const o of this.entries.values()) {
        if (o && o !== e && o.hp > 0 && o.jpc === true && String(o.jpcPreyUid || "") === String(cur.uid)) return false;
      }
      return true;
    } catch { return false; }
  }

  // Proie JPC : NPC classique le plus proche (jamais cubi/emperor/invoke/
  // mind/strokelight, jamais un autre JPC). Légère prime aux petits PV.
  // Jamais la cible lockée d'un joueur, jamais la cible d'un autre JPC.
  // Comme le bot Kill : NPC dans un mur ignoré (pas de glitch).
  jpcPickPrey(e, maxD = 3400) {
    const taken = new Set();
    try {
      for (const o of this.entries.values()) {
        if (o && o !== e && o.hp > 0 && o.jpc === true && o.jpcPreyUid) taken.add(String(o.jpcPreyUid));
      }
    } catch {}    let best = null, bestScore = Infinity;
    const cands = [];
    const lim2 = maxD * maxD;
    for (const n of this.entries.values()) {
      if (!n || n === e || !(n.hp > 0) || n.jpc === true) continue;
      if (!isJpcFarmable(n)) continue;
      if (this.jpcPlayerOwnsPrey(n)) continue;
      if (taken.has(n.uid)) continue;
      if (this.jpcNpcInWall(n)) continue;
      if (this.jpcWallBanActive(e, n.uid)) continue;
      const dx = n.x - e.x, dy = n.y - e.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > lim2) continue;
      cands.push({ n, d2 });
    }
    cands.sort((a, b) => a.d2 - b.d2);
    for (const { n, d2 } of cands.slice(0, 4)) {
      const score = Math.sqrt(d2) + (Number(n.hpMax) || 0) * 0.002 + Math.random() * 400;
      if (score < bestScore) { bestScore = score; best = n; }
    }
    return best ? best.uid : null;
  }

  // Mort d'une proie tuée par un JPC : pas de récompense joueur (killer
    // vide, filtré par awardNpcDeaths), pas de vague onKill.
  jpcKillPrey(prey, nowMs) {
    if (!prey) return;
    prey.hp = 0; prey.sh = 0;
    prey.deadAt = nowMs;
    prey.killer = "";
    prey.cause = "gun";
    try {
      if (prey.campId) markDead(this.universe, this.mapId, prey.uid, nowMs);
    } catch {}
    this.recordDeath({ uid: prey.uid, type: prey.type,
      x: Math.round(prey.x), y: Math.round(prey.y),
      killer: "", cause: "gun", seq: prey.seq || 0, at: nowMs });
  }

  // Mort d'un JPC : le dernier coup (joueur ou NPC) ne vole pas le crédit
  // au premier attaquant. Sans participation joueur, aucune récompense.
  jpcKillBot(e, nowMs) {
    if (!e || e.killer != null) return;
    const credited = e.firstBy != null && this.players.has(e.firstBy) ? e.firstBy : e.lastHitBy;
    e.hp = 0; e.sh = 0;
    e.deadAt = nowMs;
    e.killer = String(credited || "");
    e.cause = "gun";
    e.jpcRespawnAt = nowMs + JPC_RESPAWN_DELAY_S * 1000;
    this.recordDeath({ uid: e.uid, type: `npc_Jpc_T${Number(e.jpcTier ?? 1)}`,
      x: Math.round(e.x), y: Math.round(e.y),
      killer: e.killer, cause: "gun", seq: e.seq || 0, at: nowMs });
  }

  // IEM claquant par les bots JPC : { playerId, npcUid, x, y }.
  drainIemBursts() {
    if (!this.iemBursts.length) return [];
    return this.iemBursts.splice(0, this.iemBursts.length);
  }

  drainShotFx() {
    if (!this.shotFx.length) return [];
    return this.shotFx.splice(0, this.shotFx.length);
  }

  // Visuels roquettes JPC (joués en rshot : arcs + fumée côté client).
  drainRocketFx() {
    if (!this.rocketFx.length) return [];
    return this.rocketFx.splice(0, this.rocketFx.length);
  }

  // Visuel de tir JPC<->NPC : seulement si un joueur peut le voir (2600).
  // miss : le MISS se voit sur la cible lockée (comme les tirs alliés).
  pushNpcShotFx(fromX, fromY, toX, toY, by, key, n, npc, tuid = null, miss = false, head = false) {
    try {
      for (const [, p] of this.players) {
        if (!p || p.dead) continue;
        const dx = Number(p.x) - fromX, dy = Number(p.y) - fromY;
        if (dx * dx + dy * dy > 2600 * 2600) continue;
        if (this.shotFx.length > 48) this.shotFx.shift();
        this.shotFx.push({ by: String(by || ""), x: Math.round(fromX), y: Math.round(fromY),
          tx: Math.round(toX), ty: Math.round(toY),
          key: String(key || "x4").slice(0, 16), n: Math.max(1, Math.min(2, Number(n) || 1)),
          npc: npc === true, tuid: tuid != null ? String(tuid) : null,
          miss: miss === true,
          jpcPart: npc !== true ? true : undefined,
          // 1er éclair de la salve JPC = le vrai tir (seul à faire du bruit).
          jpcHead: npc !== true && head === true ? true : undefined,
          npcType: npc === true ? String(this.entries.get(String(by))?.type || "") : undefined });
        return;
      }
    } catch {}
  }

  // Tir du boss QZ : toujours diffusé (portée illimitée), cible = joueur.
  isHadesEmperor(e) {
    return !!e && HADES_EMPEROR_TYPES.has(String(e.type)) && String(this.mapId).split("#")[0] === "hades";
  }

  // Joueur au hasard parmi ceux à portée de tir (attaquables).
  hadesEmperorShotTarget(e, nowMs) {
    const range = Math.max(0, Number(e.shootRange) || 0);
    const pool = [];
    for (const [pid, p] of this.players) {
      if (!p || p.dead) continue;
      if (!this.validTarget(p) && !this.retaliationOpen(e, pid, nowMs)) continue;
      if (Math.hypot(Number(p.x) - e.x, Number(p.y) - e.y) > range) continue;
      pool.push({ id: String(pid), x: Number(p.x) || 0, y: Number(p.y) || 0 });
    }
    return pool.length ? pool[(Math.random() * pool.length) | 0] : null;
  }

  pushQzBossShotFx(e, chase) {
    try {
      if (this.shotFx.length > 48) this.shotFx.shift();
      this.shotFx.push({ by: String(e.uid || ""), x: Math.round(e.x), y: Math.round(e.y),
        tx: Math.round(Number(chase.x) || 0), ty: Math.round(Number(chase.y) || 0),
        key: "qzboss", n: 1, npc: true, tuid: String(chase.id), miss: false,
        npcType: String(e.type || "") });
    } catch {}
  }

  // Déplacement + combat JPC (farm/fuite/repair/riposte). Retourne le
  // vecteur mouvement ; les dégâts aux NPC sont appliqués ici, les tirs
  // vers les joueurs passent par le pipeline générique (playerHits).
  // { mx, my, spd, dead }
  jpcMove(e, chase, dt, nowMs) {
    const dead = () => ({ mx: 0, my: 0, spd: 0, dead: true });
    let riposte = null;
    if (chase) {
      const p = this.players.get(String(chase.id));
      if (p && (this.validTarget(p) || this.retaliationOpen(e, chase.id, nowMs))) {
        riposte = { id: String(chase.id), x: Number(p.x) || 0, y: Number(p.y) || 0 };
      }
    }
    const pause = e.jpcIemPause;
    const pausedPlayer = pause ? this.players.get(pause.id) : null;
    const paused = pause && nowMs < pause.until && pausedPlayer && !pausedPlayer.dead
      && !pausedPlayer.safe && !pausedPlayer.cloaked && String(e.aggroBy || "") === pause.id;
    if (!paused) e.jpcIemPause = null;
    const combat = riposte || (paused ? pause : null);
    const maxTotal = Math.max(1, (Number(e.hpMax) || 1) + (Number(e.shMax) || 0));
    const total = Math.max(0, Number(e.hp) || 0) + Math.max(0, Number(e.sh) || 0);
    const frac = total / maxTotal;
    const hpFrac = (Number(e.hp) || 0) / Math.max(1, Number(e.hpMax) || 1);
    // Regen façon joueur : coque +5 %/s ET bouclier +5 %/s après 10 s sans
    // dégât (REPAIR). Sous le feu : rien ne remonte, même au portail.
    const lastHit = Number(e.lastHitAt) || 0;
    if (lastHit !== e.jpcLastHit) { e.jpcRepairTick = 0; e.jpcLastHit = lastHit; }
    tickJpcRepair(e, dt, (nowMs - lastHit) / 1000);
    // Chiffres +x de réparation façon vrai joueur (feed heal du snapshot,
    // affichés sur le bot locké uniquement, comme les dégâts alliés).
    try {
      const gainHp = Math.round(Number(e.jpcRepairGainHp) || 0);
      const gainSh = Math.round(Number(e.jpcRepairGainSh) || 0);
      if (gainHp > 0 || gainSh > 0) {
        const prev = this.healFeed.get(String(e.uid)) || { uid: String(e.uid), hp: 0, sh: 0 };
        prev.hp += gainHp;
        prev.sh += gainSh;
        this.healFeed.set(String(e.uid), prev);
      }
    } catch {}
    // Adresse au combat : 1-1 maladroite, 1-8/BL agressive (IEM/ISH/x6).
    const jSkill = Math.max(0, Math.min(1, Number(e.jpcSkill ?? 0.5)));
    // ISH de sauvetage sous 25 % (souvent ratée en 1-1, presque sûre en 1-8/BL).
    if (frac < 0.25 && nowMs >= Number(e.jpcIshUntil || 0) && nowMs >= Number(e.jpcIshAt || 0)) {
      if (Math.random() < 0.15 + 0.55 * jSkill) {
        e.jpcIshUntil = nowMs + 6000;
        if (e.jpcDrones) e.jpcDrones.formation = "turtle";
      }
      e.jpcIshAt = nowMs + 150000;
    }
    const ishing = nowMs < Number(e.jpcIshUntil || 0);
    // IEM en riposte : casse le lock du joueur (drainé par MULTI_SERVER).
    if (riposte && !ishing && nowMs >= Number(e.jpcIemAt || 0)) {
      const ddx = riposte.x - e.x, ddy = riposte.y - e.y;
      if (ddx * ddx + ddy * ddy < 1000 * 1000 && Math.random() < 0.2 + 0.5 * jSkill) {
        this.iemBursts.push({ playerId: riposte.id, npcUid: e.uid, x: Math.round(e.x), y: Math.round(e.y) });
      }
      e.jpcIemAt = nowMs + Math.round(150000 - 105000 * jSkill);
    }
    // Fenêtre x6 : salves fréquentes en 1-8/BL (~20-30 s), rares en 1-1 (~50-70 s).
    if (nowMs >= Number(e.jpcX6Until || 0) && nowMs >= Number(e.jpcX6At || 0)) {
      e.jpcX6Until = nowMs + 6000;
      e.jpcX6At = nowMs + (50000 - 30000 * jSkill) + Math.random() * (20000 - 10000 * jSkill);
    }
    // Formation cohérente façon vrai joueur : fixe par rôle (pas de tirage
    // aléatoire en plein combat). Farm/voyage affinés plus bas, quand la
    // proie est connue ; ici on pose fuite / riposte. En réparation on ne
    // touche à rien (il garde sa formation, pas de switch robotique).
    if (!ishing && e.jpcDrones) {
      try {
        let formation = null;
        if (combat) formation = jpcRiposteFormation(e, this.jpcFoeShieldFrac(combat.id));
        else if (e.jpcMode === "flee") formation = jpcRoleFormation(e, "flee");
        else if (e.jpcMode !== "repair") formation = jpcRoleFormation(e, "travel");
        if (formation) e.jpcDrones.formation = formation;
      } catch {}
    }
    // Fuite / réparation comme un vrai joueur (déclencheur coque).
    // SAUF en riposte : on se bat jusqu'à la mort, jamais de fuite quand
    // c'est un joueur qui nous tape (on annule même un repli en cours).
    if (riposte && (e.jpcMode === "flee" || e.jpcMode === "repair")) {
      e.jpcMode = "farm";
      e.jpcSafeX = null; e.jpcSafeY = null;
      e.jpcVisualParts = [];
    }
    // Seuil variable (courage du bot + surnombre) : on tente parfois à 10 %
    // seul, on fuit à 60 %+ quand ça sent le surnombre, comme un vrai joueur.
    const fleeAt = jpcFleeThreshold(e, this.jpcFoeCount(e));
    if (e.jpcMode !== "repair" && e.jpcMode !== "flee" && (frac < fleeAt || hpFrac < fleeAt) && !ishing && !combat) {
      e.jpcMode = "flee";
      e.jpcPreyUid = null;
      e.jpcVisualParts = [];
      e.jpcSafeX = null;
      e.jpcMullUntil = 0; e.jpcMulling = false;
    }
    if (e.jpcMode === "flee" || e.jpcMode === "repair") {
      if (e.jpcSafeX == null) {
        // Comme le bot du joueur : refuge choisi par son bord (le plus
        // proche). Place de parking propre sur l'anneau (angle stable par
        // uid) : fini l'agglutinement au même point.
        let bx = this.world.w / 2, by = this.world.h / 2, br = 500, bestEdge = Infinity;
        for (const z of this.safe || []) {
          const cx = Number(z.x), cy = Number(z.y), r = Number(z.r) || 0;
          const dx = e.x - cx, dy = e.y - cy;
          const edge = Math.max(0, Math.hypot(dx, dy) - r);
          if (edge < bestEdge) { bestEdge = edge; bx = cx; by = cy; br = r || 500; }
        }
        const spot = jpcParkingSpot(e, bx, by, br, this.world);
        e.jpcSafeX = spot.x;
        e.jpcSafeY = spot.y;
      }
      // Comme le bot du joueur : on va jusqu'au point proche du centre
      // (35 m), on ne s'arrête pas au bord de la zone sûre.
      if (Math.hypot(e.x - e.jpcSafeX, e.y - e.jpcSafeY) <= 35) e.jpcMode = "repair";
      if (e.jpcMode === "repair") {
        if (frac >= 0.999 && hpFrac >= 0.99) {
          // Réparé : on glandouille encore 5-15 s au portail (comme un vrai
          // joueur) avant de repartir farmer.
          if (!e.jpcMulling) {
            e.jpcMulling = true;
            e.jpcMullUntil = nowMs + 5000 + Math.random() * 10000;
          }
          if (nowMs < Number(e.jpcMullUntil || 0)) {
            return { mx: 0, my: 0, spd: 0 };
          }
          e.jpcMode = "farm";
          e.jpcSafeX = null;
          e.jpcPreyUid = null;
          e.jpcMulling = false; e.jpcMullUntil = 0;
        } else {
          // Au portail : on attend la regen façon joueur (globale ci-dessus).
          e.jpcMulling = false;
          return { mx: 0, my: 0, spd: 0 };
        }
      } else {
        return this.jpcSeek(e, e.jpcSafeX, e.jpcSafeY, dt, 0.3);
      }
    }
    // Farm façon bot Kill : cible collante, kiting au standD (hors portée
    // NPC / 250 passif / 120 poursuite), approche silencieuse + tir à portée,
    // scan post-kill 1.5 s comme le vrai bot.
    // Riposte agressive : orbit resserrée (on colle à 450 m) à vitesse de
    // poursuite (+25 %, comme un changement de config rapide).
    if (combat) {
      e.jpcPreyUid = null;
      const keepSpd = e.speed;
      e.speed = Math.min((Number(keepSpd) || 300) * 1.25, 450);
      const mv = this.jpcOrbit(e, combat.x, combat.y, 0, dt, Math.min(jpcCombatDistance(e, combat), 450));
      e.speed = keepSpd;
      return mv;
    }
    if (!this.jpcPreyValid(e)) {
      if (e.jpcPreyUid != null) e.jpcPostKillAt = nowMs;
      e.jpcPreyUid = null;
    }
    if (!this.entryAlive(e.jpcPreyUid)) {
      // Pause entre deux kills (30 % on enchaîne, sinon 1-10 s de balade
      // comme un vrai joueur) : pendant ce temps on patrouille ci-dessous.
      if (nowMs >= Number(e.jpcBreatherUntil || 0)) {
        let picked = null;
        if (nowMs - Number(e.jpcPostKillAt || 0) < 1500) {
          picked = this.jpcPickPrey(e, Math.max(2200, jpcEngageRange(e) * 3));
        }
        e.jpcPreyUid = picked || this.jpcPickPrey(e);
      } else {
        e.jpcPreyUid = null;
      }
    }
    const prey = this.entryAlive(e.jpcPreyUid);
    let move = null;
    // Rôle farm (proie) ou voyage (patrouille), sauf bulle ISH (turtle).
    if (!ishing && e.jpcDrones) {
      try { e.jpcDrones.formation = jpcRoleFormation(e, prey ? "farm" : "travel"); } catch {}
    }
    if (prey) {
      if (this.jpcNpcInWall(prey)) {
        e.jpcWallBan ||= {};
        e.jpcWallBan[String(prey.uid)] = Date.now() + 8000;
        e.jpcPreyUid = null;
        return this.jpcSeek(e, e.x, e.y, dt);
      }
      const dx = prey.x - e.x, dy = prey.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const standD = this.jpcStandD(e, prey);
      // Kiting partout (approche + orbit) : jamais de charge au centre.
      move = this.jpcOrbit(e, prey.x, prey.y, d, dt, standD);
      if (d <= Math.min(1400, Math.max(80, jpcEngageRange(e)))) {
        e.angle = Math.atan2(prey.y - e.y, prey.x - e.x);
      }
      // Tir UNIQUEMENT à portée (hors portée = approche silencieuse).
      // Maladresse : le coup peut rater (le NPC remarque quand même).
      if (!ishing && nowMs >= Number(e.jpcShootT || 0) && d <= jpcEngageRange(e)
        && nowMs >= Number(e.freezeUntil || 0) && nowMs >= Number(e._redirectSilenceUntil || 0)) {
        e.jpcShootT = nowMs + JPC_LASER.interval * 1000;
        e.jpcAttackAt = nowMs; // farmer un NPC retire aussi la protection ZNA
        const bursting = nowMs < Number(e.jpcX6Until || 0);
        const missed = Math.random() < jpcMissChance(e.jpcSkill);
        const dmg = Math.max(1, Math.round(Number(e.bulletDmg || 500) * (bursting ? 1.5 : 1) * jpcFarmDmgMult(this.mapId) * (0.9 + Math.random() * 0.2)));
        if (!missed) {
          try {
            damageEnemyLayers(prey, dmg, { shieldPenetration: 0.15, shieldSpread: prey.spread ?? 0.8,
              variance: 0.1, critChance: 0.05, critMultiplier: 1.5, random: Math.random });
            ZoneNpcSim.lockHit(prey, e.uid, nowMs, true);
            // Feed dégâts : les chiffres s'affichent pour qui locke la proie.
            try {
              const key = `${prey.uid}|${e.uid}`;
              this.feed.set(key, { uid: prey.uid, by: e.uid, total: Math.round((this.feed.get(key)?.total || 0) + dmg) });
            } catch {}
          } catch {}
        }
        try {
          // Provocation : la proie aggro le bot comme un vrai joueur.
          prey.jpcAggroUid = e.uid;
          prey.jpcAggroUntil = nowMs + 6000;
          // Visuel bleu façon joueur, TOUJOURS en x1 (canal des tirs alliés).
          // Le MISS suit pour s'écrire sur la cible lockée (comme en solo).
          try {
            this.jpcStartVolley(e, prey.uid, false, nowMs, "x1", missed);
          } catch {}
        } catch {}
        if (!(prey.hp > 0)) { this.jpcKillPrey(prey, nowMs); e.jpcPreyUid = null; e.jpcBreatherUntil = nowMs + rollJpcBreather() * 1000; }
      }
      // Roquette standard toutes les secondes, comme les vrais joueurs
      // (mêmes conditions de tir que les lasers).
      if (prey.hp > 0 && !ishing && d <= jpcEngageRange(e)
        && nowMs >= Number(e.freezeUntil || 0) && nowMs >= Number(e._redirectSilenceUntil || 0)
        && nowMs >= Number(e.jpcRocketAt || 0)) {
        e.jpcRocketAt = nowMs + 1000;
        this.jpcFireRocket(e, prey, false, nowMs);
      }
      // La défense de la proie passe par sa vraie aggro (pipeline générique
      // + shotFx rouges) : pas de double dégât scripté ici.
    } else {
      // Rien à farmer : patrouille façon vrai joueur — cap lointain
      // (2500 m min), gardé jusqu'à l'arrivée : grandes lignes droites.
      if (e.tx == null || Math.hypot(e.tx - e.x, e.ty - e.y) < 100) {
        e.tx = clamp(120 + Math.random() * Math.max(240, this.world.w - 240), 80, this.world.w - 80);
        e.ty = clamp(120 + Math.random() * Math.max(240, this.world.h - 240), 80, this.world.h - 80);
        for (let i = 0; i < 6 && Math.hypot(e.tx - e.x, e.ty - e.y) < 2500; i++) {
          e.tx = clamp(120 + Math.random() * Math.max(240, this.world.w - 240), 80, this.world.w - 80);
          e.ty = clamp(120 + Math.random() * Math.max(240, this.world.h - 240), 80, this.world.h - 80);
        }
      }
      move = this.jpcSeek(e, e.tx, e.ty, dt, 1);
      // Regen : uniquement via la règle globale façon joueur (10 s sans dégât).
    }
    // Riposte : orbite le joueur agresseur (prioritaire, sauf en fuite).
    // Agressive : orbit resserrée (on colle) à vitesse de poursuite (+25 %),
    // formation lue sur son bouclier.
    if (riposte && e.jpcMode !== "flee" && e.jpcMode !== "repair") {
      const dx = riposte.x - e.x, dy = riposte.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const keepSpd = e.speed;
      e.speed = Math.min((Number(keepSpd) || 300) * 1.25, 450);
      move = this.jpcOrbit(e, riposte.x, riposte.y, d, dt, Math.min(jpcCombatDistance(e, riposte), 450));
      e.speed = keepSpd;
      e.angle = Math.atan2(dy, dx);
      if (!ishing && e.jpcDrones) {
        try { e.jpcDrones.formation = jpcRiposteFormation(e, this.jpcFoeShieldFrac(riposte.id)); } catch {}
      }
    }
    return move || { mx: 0, my: 0, spd: 0 };
  }

  // Roquette standard façon vrai joueur : dégâts + visuel rshot (arc +
  // fumée côté client). Farm (NPC) : dégâts directs ; riposte (joueur) :
  // playerHits. Jamais d'effets spéciaux — dégâts + visuels seuls.
  jpcFireRocket(e, target, toPlayer, nowMs) {
    const rocketId = String(e.jpcRockets?.standard || "r310").toLowerCase();
    const tierIdx = Number(e.jpcTier ?? 1);
    // Maladresse : le coup peut rater (visuel part quand même).
    const missed = Math.random() < jpcMissChance(e.jpcSkill);
    const mult = toPlayer ? jpcRiposteMultForSkill(e.jpcSkill) : 1;
    const dmg = Math.max(1, Math.round(jpcRocketDamage(rocketId, tierIdx) * mult * (0.9 + Math.random() * 0.2)));
    e.jpcAttackAt = nowMs; // tirer retire la protection ZNA (jpcSheltered)
    if (toPlayer) {
      if (!missed) {
        this.playerHits.push({ playerId: String(target.id), npcUid: e.uid, damage: dmg, kind: "rocket" });
      }
    } else {
      if (!missed) {
        try {
          damageEnemyLayers(target, dmg, { shieldPenetration: 0.15, shieldSpread: target.spread ?? 0.8,
            variance: 0.1, critChance: 0.05, critMultiplier: 1.5, random: Math.random });
          ZoneNpcSim.lockHit(target, e.uid, nowMs, true);
          try {
            const key = `${target.uid}|${e.uid}`;
            this.feed.set(key, { uid: target.uid, by: e.uid, total: Math.round((this.feed.get(key)?.total || 0) + dmg) });
          } catch {}
        } catch {}
      }
      try {
        target.jpcAggroUid = e.uid;
        target.jpcAggroUntil = nowMs + 6000;
      } catch {}
      if (!(target.hp > 0)) { this.jpcKillPrey(target, nowMs); e.jpcPreyUid = null; e.jpcBreatherUntil = nowMs + rollJpcBreather() * 1000; return; }
    }
    try { this.jpcPushRocketFx(e, target, rocketId, missed); } catch {}
  }

  jpcPushRocketFx(e, target, rocketId, miss) {
    const fx = Number(e.x), fy = Number(e.y);
    const tx = Number(target.x), ty = Number(target.y);
    const d = Math.hypot(tx - fx, ty - fy) || 1;
    const spd = Math.max(500, 900 + d * 1.1);
    if (this.rocketFx.length > 48) this.rocketFx.shift();
    this.rocketFx.push({
      by: String(e.uid || ""), kind: String(rocketId || "r310").slice(0, 16),
      x: Math.round(fx), y: Math.round(fy),
      ang: Math.round(Math.atan2(ty - fy, tx - fx) * 100) / 100,
      tx: Math.round(tx), ty: Math.round(ty), spd: Math.round(spd),
      arcDir: Math.random() < 0.5 ? -1 : 1,
      arcScale: 1, arcBoost: 15, prange: 700, miss: miss === true,
      v: (e.jpcRocketSeq = (Number(e.jpcRocketSeq) || 0) + 1),
    });
  }

  jpcStartVolley(e, targetId, playerTarget, nowMs, key = "x1", miss = false) {
    // Comme le joueur : double / centre en alternance d'une attaque à l'autre,
    // 6 éclairs (12 rapides en x6).
    const pair = e.jpcAltShot === true;
    e.jpcAltShot = !pair;
    const ammo = String(key || "x1").toLowerCase();
    e.jpcVisualParts = [...(e.jpcVisualParts || []), ...jpcVolleyParts(pair, ammo).map((part, idx) => ({
      at: nowMs + part.delay * 1000, n: part.offsets.length, head: idx === 0,
      targetId: String(targetId), playerTarget, seq: e.seq, key: ammo,
      miss: miss === true,
    }))];
  }

  jpcTickVisuals(e, nowMs) {
    e.jpcVisualParts = (e.jpcVisualParts || []).filter(part => {
      if (part.at > nowMs) return true;
      const target = part.playerTarget ? this.players.get(part.targetId) : this.entryAlive(part.targetId);
      if (!target || target.dead || e.seq !== part.seq || nowMs < Number(e.jpcIshUntil || 0)
        || nowMs < Number(e.freezeUntil || 0) || nowMs < Number(e._redirectSilenceUntil || 0)) return false;
      // Le bot garde sa proie même lockée par un joueur (lock gris) : les
      // visuels continuent, comme deux vrais joueurs sur le même NPC.
      // La munition suit le tir réel (x1 farm, x4/x6 riposte).
      if (!part.playerTarget && (e.jpcPreyUid !== part.targetId || e.jpcMode !== "farm")) return false;
      if (part.playerTarget && String(e.chaseId || "") !== part.targetId) return false;
      this.pushNpcShotFx(e.x, e.y, target.x, target.y, e.uid, part.key || "x1", part.n, false, part.targetId, part.miss === true, part.head === true);
      return false;
    });
  }

  jpcSeek(e, tx, ty, dt, human = 0) {
    return jpcTravel(e, tx, ty, dt, this.world, this.walls || [], { human });
  }

  jpcOrbit(e, tx, ty, d, dt, standD = null) {
    return jpcCombatMove(e, { x: tx, y: ty }, dt, this.world, this.walls || [], standD);
  }


// Famille Nekr* : le coup part après la charge aux canons (nekroShot.charge)
  // et arrive après le vol des sphères (distance / nekroShot.speed), comme à
  // l'écran. Un NPC tué pendant sa charge ne tire jamais.
  // Nekrodon (Mortier) : la sphère vise le point où était la cible au
  // départ (fin de charge) ; elle ne touche que si la cible y est encore
  // (rayon nekroAbility.mortar) à l'arrivée.
  queueNekroHit(e, hit, distance, nowMs) {
    const cfg = NPC_TYPES[e.type]?.nekroShot || {};
    const chargeMs = Math.max(0, Number(cfg.charge) || 0.5) * 1000;
    const speed = Math.max(200, Number(cfg.speed) || 1600);
    const travelMs = Math.min(4000, Math.max(0, Number(distance) || 0) / speed * 1000);
    const mortar = Math.max(0, Number(NPC_TYPES[e.type]?.nekroAbility?.mortar) || 0);
    // Mortier : coup de zone, jamais esquivé (évasion) une fois dedans.
    if (mortar > 0) hit.kind = "mortar";
    (this.nekroHits ||= []).push({ hit, npc: e, seq: Number(e.seq || 0), chargeEnd: nowMs + chargeMs, at: nowMs + chargeMs + travelMs, charged: false,
      mortar: mortar > 0 ? { radius: mortar, speed, aim: null } : null });
  }

  releaseNekroHits(nowMs = Date.now()) {
    if (!this.nekroHits?.length) return;
    const keep = [];
    for (const h of this.nekroHits) {
      if (!h.charged && nowMs >= h.chargeEnd) {
        if (!(h.npc?.hp > 0) || Number(h.npc?.seq || 0) !== h.seq) continue;
        h.charged = true;
        if (h.mortar) {
          const p = this.players.get(String(h.hit.playerId));
          if (!p || p.dead) continue;
          h.mortar.aim = { x: Number(p.x) || 0, y: Number(p.y) || 0 };
          const d = Math.hypot(h.mortar.aim.x - h.npc.x, h.mortar.aim.y - h.npc.y);
          h.at = h.chargeEnd + Math.min(4000, d / h.mortar.speed * 1000);
        }
      }
      if (h.charged && nowMs >= h.at) {
        if (h.mortar?.aim) {
          const p = this.players.get(String(h.hit.playerId));
          if (!p || p.dead || Math.hypot(Number(p.x) - h.mortar.aim.x, Number(p.y) - h.mortar.aim.y) > h.mortar.radius) continue;
        }
        this.playerHits.push(h.hit);
        // Nekrovor (Dévoreur) : récupère une part des dégâts infligés.
        const devour = Number(NPC_TYPES[h.npc?.type]?.nekroAbility?.devour) || 0;
        if (devour > 0 && h.npc.hp > 0 && Number(h.npc.seq || 0) === h.seq && h.npc.hp < h.npc.hpMax) {
          const before = h.npc.hp;
          h.npc.hp = Math.min(h.npc.hpMax, h.npc.hp + Math.max(0, Number(h.hit.damage) || 0) * devour);
          const gained = h.npc.hp - before;
          if (gained > 0) {
            const prev = this.healFeed.get(String(h.npc.uid)) || { uid: String(h.npc.uid), hp: 0, sh: 0 };
            prev.hp += gained;
            this.healFeed.set(String(h.npc.uid), prev);
          }
        }
        continue;
      }
      keep.push(h);
    }
    this.nekroHits = keep;
  }

  // Nekra Matriarche (Salve) : cible supplémentaire au hasard parmi les
  // joueurs à portée (autre que la cible principale si possible).
  nekroSalveTarget(e, mainId, nowMs) {
    const range = Math.max(0, Number(e.shootRange) || 0);
    const pool = [];
    for (const [pid, p] of this.players) {
      if (!p || p.dead || String(pid) === String(mainId)) continue;
      if (!this.validTarget(p) && !this.retaliationOpen(e, pid, nowMs)) continue;
      if (Math.hypot(Number(p.x) - e.x, Number(p.y) - e.y) > range) continue;
      pool.push({ id: String(pid), x: Number(p.x) || 0, y: Number(p.y) || 0 });
    }
    return pool.length ? pool[(Math.random() * pool.length) | 0] : null;
  }

  // Nekril (Meute) : les Nekril proches rejoignent l'attaque sur le tireur.
  nekroPackAggro(entry, clientId, nowMs, radius) {
    if (nowMs < Number(entry.nekroPackAt || 0)) return;
    entry.nekroPackAt = nowMs + 1000;
    if (!this.validTarget(this.players.get(String(clientId)))) return;
    const r2 = radius * radius;
    for (const o of this.entries.values()) {
      if (!o || o === entry || o.type !== entry.type || !(o.hp > 0) || o.jpc === true) continue;
      const dx = o.x - entry.x, dy = o.y - entry.y;
      if (dx * dx + dy * dy > r2) continue;
      if (o.aggroBy != null && nowMs < Number(o.aggroUntil || 0)) continue;
      o.aggroBy = String(clientId);
      o.aggroUntil = nowMs + (Number(o.aggroHoldMs) || 3500);
      o.retreating = false;
    }
  }

  // Nekra Matriarche (Couvée) : `count` Nekril aux paliers de durabilité,
  // lancés sur l'attaquant. Non bloquant (elle reste vulnérable).
  checkNekroBrood(entry, clientId, nowMs, brood) {
    if (nowMs < Number(entry.jamUntil || 0)) return;
    const max = Math.max(0, Number(entry.hpMax) || 0) + Math.max(0, Number(entry.shMax) || 0);
    if (!(max > 0)) return;
    const frac = (Math.max(0, Number(entry.hp) || 0) + Math.max(0, Number(entry.sh) || 0)) / max;
    const type = String(brood.type || "npc_Nekril");
    const stats = statsFor(type);
    if (!stats) return;
    entry.nekroBrood ||= {};
    const target = this.validTarget(this.players.get(String(clientId))) ? String(clientId) : null;
    for (const threshold of brood.at || []) {
      const key = String(threshold);
      if (!(frac <= threshold) || entry.nekroBrood[key]) continue;
      entry.nekroBrood[key] = true;
      for (let i = 0; i < Math.max(1, Number(brood.count) || 4); i++) {
        if (this.countCamplessAlive() >= ZoneNpcSim.WAVELESS_MAX) return;
        const ang = Math.random() * TAU;
        const dist = 120 + Math.random() * 300;
        const seq = (this.waveSeq = (Number(this.waveSeq) || 0) + 1) + (Number(entry.seq) || 0) * 100000;
        const uid = `${this.mapId}#wave${Number(this.waveSeq) || 0}`;
        this.entries.set(uid, {
          uid, campId: null, type,
          masterUid: null, masterSeq: 0,
          x: clamp(Number(entry.x) + Math.cos(ang) * dist, 80, this.world.w - 80),
          y: clamp(Number(entry.y) + Math.sin(ang) * dist, 80, this.world.h - 80),
          angle: Math.random() * TAU,
          hp: stats.hpMax, sh: stats.shMax,
          hpMax: stats.hpMax, shMax: stats.shMax,
          speed: stats.speed, dr: stats.dr, spread: stats.spread,
          passive: !!stats.passive, kamikaze: !!stats.kamikaze,
          explodeOnTouch: !!stats.explodeOnTouch, explodeRadius: stats.explodeRadius, explodeDmg: stats.explodeDmg,
          canShoot: stats.canShoot, shootRange: stats.shootRange, shootRate: stats.shootRate,
          bulletDmg: stats.bulletDmg, burst: stats.burst, shootCd: 0.6 + Math.random() * 0.6,
          aggroRange: 750, aggroHoldMs: 8000,
          aggroBy: target, aggroUntil: target ? nowMs + 8000 : 0,
          tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
          lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
          masterKiller: null, decaying: false, decayPerSec: 0, decayAge: 0,
          fleeVx: 0, fleeVy: 0, deadAt: 0,
          orbitDir: Math.random() < 0.5 ? -1 : 1, orbitT: 2 + Math.random() * 3,
          seq,
        });
      }
    }
  }

drainPlayerHits() {
    try { this.releaseNekroHits(); } catch {}
    if (!this.playerHits.length) return [];
    return this.playerHits.splice(0, this.playerHits.length);
  }

  drainPlayerJams() {
    if (!this.playerJams?.length) return [];
    return this.playerJams.splice(0, this.playerJams.length);
  }

  drainPlayerSlows() {
    if (!this.playerSlows?.length) return [];
    return this.playerSlows.splice(0, this.playerSlows.length);
  }

  drainCreedFx() {
    if (!this.creedFx?.length) return [];
    return this.creedFx.splice(0, this.creedFx.length);
  }

  // Camouflages dissipés par les halos Mindfire : { playerId, npcUid }.
  drainDecloaks() {
    if (!this.decloaks || !this.decloaks.length) return [];
    return this.decloaks.splice(0, this.decloaks.length);
  }

  // --- Vague Cubikon partagee (parite solo, visible par tous) ---
  // Le premier impact sur un Cubikon declenche son animation d'ouverture
  // (delay 2 s -> open -> hold 2 s) puis le serveur fait apparaitre 20
  // Protegits ancres au Cubikon. Sans nouveau coup pendant 15 s, les
  // minions sont retires silencieusement et la vague est re-armee.
  // Meme mecanique pour l'Ice Meteoroid et ses Icy (voir MINION_MASTERS).
  static CUBIKON_WAVE_SIZE = 20;
  static CUBIKON_WAVE_MAX = 20;

  // --- Lock premier attaquant (visuel rouge / gris) ---
  // Le détenteur garde le rouge tant qu'il inflige des dégâts, reste en vie
  // et hors ZNA. Sinon grace de 5 s (un nouveau dégât du détenteur l'annule,
  // "re bon"), puis TRANSFERT AUTO au prétendant le plus récent (un autre
  // attaquant qui engage le NPC, hit ≤ 5 s) : pas besoin de taper pour
  // passer rouge. firstBy suit pour que la récompense aille au rouge.
  // Le transfert est "non confirmé" (lockHitAt = 0) : le nouveau détenteur
  // doit taper pour confirmer ; sinon n'importe quel hit le lui reprend
  // instantanément (ex : l'ancien qui re-tape). Pas de ping-pong : le voleur
  // est toujours confirmé + frais, le vol suivant exige 5 s de silence.
  static LOCK_IDLE_MS = 5000;
  static LOCK_GRACE_MS = 5000;
  static LOCK_HISTORY_MAX = 6;

  // Mémorise le hit (ordre = récence). Appelé pour tout impact accepté.
  static lockNoteHit(entry, clientId, nowMs) {
    const id = String(clientId);
    const h = Array.isArray(entry.hitHist) ? entry.hitHist : (entry.hitHist = []);
    for (let i = h.length - 1; i >= 0; i--) {
      if (String(h[i]?.id) === id) h.splice(i, 1);
    }
    h.push({ id, at: nowMs });
    while (h.length > ZoneNpcSim.LOCK_HISTORY_MAX) h.shift();
  }

  // Joueurs et JPC partagent la prise et le renouvellement du verrou.
  static lockHit(entry, attackerId, nowMs, jpc = false) {
    const id = String(attackerId);
    if (entry.firstBy == null) entry.firstBy = id;
    ZoneNpcSim.lockNoteHit(entry, id, nowMs);
    if (entry.lockBy == null || String(entry.lockBy) === id || !Number(entry.lockHitAt)) {
      entry.lockBy = id;
      entry.lockJpc = jpc;
      entry.firstBy = id;
      entry.lockHitAt = nowMs;
      entry.lockReleaseAt = 0;
    }
  }

  tickNpcLock(entry, nowMs) {
    if (entry.lockBy == null) return;
    const id = String(entry.lockBy);
    const bot = this.entries.get(id);
    const holder = this.players.get(id) || (bot?.jpc === true ? bot : null);
    const idle = nowMs - Number(entry.lockHitAt || 0) > ZoneNpcSim.LOCK_IDLE_MS;
    const out = !holder || holder.dead === true || (holder.jpc === true && !(holder.hp > 0))
      || (holder.safe === true && idle);
    if (out || idle) {
      if (!entry.lockReleaseAt) entry.lockReleaseAt = nowMs + ZoneNpcSim.LOCK_GRACE_MS;
      else if (nowMs >= Number(entry.lockReleaseAt)) {
        const next = ZoneNpcSim.lockContender(entry, id, nowMs, this.players, this.entries);
        entry.lockBy = next;
        entry.lockJpc = next != null && this.entries.get(String(next))?.jpc === true;
        entry.firstBy = next;
        entry.lockHitAt = 0;
        entry.lockReleaseAt = 0;
      }
    } else {
      entry.lockReleaseAt = 0;
    }
  }

  // Prétendant vivant, impact récent, hors détenteur sortant.
  static lockContender(entry, excludeId, nowMs, players, entries = null) {
    const h = Array.isArray(entry.hitHist) ? entry.hitHist : [];
    for (let i = h.length - 1; i >= 0; i--) {
      const c = h[i];
      if (!c || String(c.id) === String(excludeId)) continue;
      if (nowMs - Number(c.at || 0) > ZoneNpcSim.LOCK_IDLE_MS) continue;
      const player = players.get(String(c.id));
      const bot = entries?.get(String(c.id));
      if (!(player && !player.dead) && !(bot?.jpc === true && bot.hp > 0)) continue;
      return String(c.id);
    }
    return null;
  }

  countCubikonMinions(cubUid) {
    let n = 0;
    for (const e of this.entries.values()) {
      if (e && e.masterUid === cubUid && e.hp > 0) n++;
    }
    return n;
  }

  refillCubikonMinions(cub, nowMs) {
    if (nowMs < Number(cub?.jamUntil || 0)) return;
    const spec = minionMasterSpec(cub?.type);
    if (!spec || !(cub.hp > 0) || !cub.cubeArmed || cub.cube) return;
    if (nowMs - Number(cub.lastCubeHitAt || 0) > 15000) return;
    if (this.countCubikonMinions(cub.uid) < 5) {
      cub.cube = minionWaveStart(spec, nowMs);
    }
  }

  spawnCubikonWave(cub, nowMs) {
    if (nowMs < Number(cub?.jamUntil || 0)) return;
    if (!cub || !(cub.hp > 0)) return;
    const spec = minionMasterSpec(cub.type) || MINION_MASTERS.npc_Cubikon;
    const stats = statsFor(spec.minion);
    if (!stats) return;
    const linked = this.countCubikonMinions(cub.uid);
    const toSpawn = Math.min(
      spec.wave,
      Math.max(0, spec.max - linked)
    );
    for (let i = 0; i < toSpawn; i++) {
      const ang = Math.random() * TAU;
      const dist = 130 + Math.random() * 520;
      const n = (cub.minionSeq = (Number(cub.minionSeq) || 0) + 1);
      const uid = `${cub.uid}:pg${n}`;
      // Seq unique meme entre deux vies du Cubikon (respawn = meme uid) :
      // le client ne confond jamais deux incarnations (recompenses, locks).
      const seq = n + (Number(cub.seq) || 0) * 100000;
      const x = clamp(cub.x + Math.cos(ang) * dist, 80, this.world.w - 80);
      const y = clamp(cub.y + Math.sin(ang) * dist, 80, this.world.h - 80);
      this.entries.set(uid, {
        uid, campId: null, type: spec.minion,
        masterUid: cub.uid, masterSeq: Number(cub.seq) || 0,
        x, y, angle: Math.random() * TAU,
        hp: stats.hpMax, sh: stats.shMax,
        hpMax: stats.hpMax, shMax: stats.shMax,
        speed: stats.speed, dr: stats.dr, spread: stats.spread,
        passive: false, kamikaze: false,
        explodeOnTouch: false, explodeRadius: 0, explodeDmg: 0,
        canShoot: stats.canShoot, shootRange: stats.shootRange, shootRate: stats.shootRate,
        bulletDmg: stats.bulletDmg, burst: stats.burst, shootCd: 0.1 + Math.random() * 0.3,
        // Minion de Cubikon : plus agressif que la normale (détection élargie,
        // tient l'aggro plus longtemps), mais toujours ancré au Cubikon.
        aggroRange: 1000, aggroHoldMs: 6000,
        aggroBy: null, aggroUntil: 0,
        tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
        lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
        masterKiller: null, decaying: false, decayPerSec: 0, decayAge: 0,
        fleeVx: 0, fleeVy: 0, deadAt: 0,
        orbitDir: Math.random() < 0.5 ? -1 : 1, orbitT: 2 + Math.random() * 3,
        seq,
      });
    }
  }

  // Vague onKill partagee (parite solo) : a la mort d'un NPC dont le type
  // declare onKill.spawn (ex : Blighted Kristallon -> 3 Blighted
  // Gygerthrall), le serveur fait apparaitre les renforts pour TOUS les
  // joueurs. Sans ca, chaque ecran fabriquait ses propres fantomes locaux
  // (invisibles aux autres, recompenses locales = farm infini).
  // Les renforts sont independants (pas d'ancre) : ils chassent comme les
  // autres NPC. Plafond de securite : 200 entites hors-camp vivantes / map.
  static WAVELESS_MAX = 200;

  countCamplessAlive() {
    let n = 0;
    for (const e of this.entries.values()) {
      if (e && e.campId == null && e.jpc !== true && e.hp > 0) n++;
    }
    return n;
  }

  spawnOnKillWave(dead, nowMs) {
    if (nowMs < Number(dead?.jamUntil || 0)) return;
    if (!dead || !(dead.hp <= 0)) return;
    const cfg = NPC_TYPES[dead.type];
    const override = this.onKillOverride;
    const spawns = override && Object.prototype.hasOwnProperty.call(override, dead.type)
      ? override[dead.type] : cfg?.onKill?.spawn;
    if (!Array.isArray(spawns) || !spawns.length) return;
    // Credit du kill parent pour le journal : premier attaquant, sinon tueur.
    // (Les renforts eux-memes creditent leur propre tueur via firstBy.)
    for (const s of spawns) {
      const type = String(s?.type || "");
      const stats = statsFor(type);
      if (!type || !stats) continue;
      // count : nombre fixe ou fourchette [min, max] (spores Hades : 1 à 3).
      const rawCount = Array.isArray(s?.count)
        ? Number(s.count[0]) + Math.floor(Math.random() * (Number(s.count[1]) - Number(s.count[0]) + 1))
        : Number(s?.count);
      const count = Math.max(1, Math.min(15, Math.floor(rawCount) || 1));
      const radius = Math.max(40, Number(s?.radius) || 260);
      for (let i = 0; i < count; i++) {
        if (this.countCamplessAlive() >= ZoneNpcSim.WAVELESS_MAX) return;
        const ang = Math.random() * TAU;
        const dist = 60 + Math.random() * radius;
        const seq = (this.waveSeq = (Number(this.waveSeq) || 0) + 1) + (Number(dead.seq) || 0) * 100000;
        const uid = `${this.mapId}#wave${Number(this.waveSeq) || 0}`;
        const x = clamp(dead.x + Math.cos(ang) * dist, 80, this.world.w - 80);
        const y = clamp(dead.y + Math.sin(ang) * dist, 80, this.world.h - 80);
        this.entries.set(uid, {
          uid, campId: null, type,
          masterUid: null, masterSeq: 0,
          x, y, angle: Math.random() * TAU,
          hp: stats.hpMax, sh: stats.shMax,
          hpMax: stats.hpMax, shMax: stats.shMax,
          speed: stats.speed, dr: stats.dr, spread: stats.spread,
          passive: !!stats.passive, kamikaze: !!stats.kamikaze,
          explodeOnTouch: !!stats.explodeOnTouch, explodeRadius: stats.explodeRadius, explodeDmg: stats.explodeDmg,
          canShoot: stats.canShoot, shootRange: stats.shootRange, shootRate: stats.shootRate,
          bulletDmg: stats.bulletDmg, burst: stats.burst, shootCd: 0.2 + Math.random() * 0.5,
          aggroRange: 700, aggroHoldMs: 3500,
          aggroBy: null, aggroUntil: 0,
          tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
          lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
          masterKiller: null, decaying: false, decayPerSec: 0, decayAge: 0,
          fleeVx: 0, fleeVy: 0, deadAt: 0,
          orbitDir: Math.random() < 0.5 ? -1 : 1, orbitT: 2 + Math.random() * 3,
          // Map sans fuite (Hades) : renforts chasseurs, combat à mort.
          ...(this.noFlee === true ? { hunter: true, aggressive: true } : {}),
          seq,
        });
      }
    }
  }

  // Mindfire Behemoth : 2 Attend IX à 75 % / 50 % / 25 % de durabilité.
  // Non bloquant : le Mindfire reste vulnérable, les Attend sont indépendants.
  checkMindfireWaves(entry, nowMs) {
    if (nowMs < Number(entry?.jamUntil || 0)) return;
    if (!entry || !isMindfireType(String(entry.type || "")) || !(entry.hp > 0)) return;
    const max = Math.max(0, Number(entry.hpMax) || 0) + Math.max(0, Number(entry.shMax) || 0);
    if (!(max > 0)) return;
    const frac = (Math.max(0, Number(entry.hp) || 0) + Math.max(0, Number(entry.sh) || 0)) / max;
    entry.mindWaves ||= {};
    const wave = mindfireWaveFor(entry.type); // Mindfire X : SteadFast III uniquement
    const stats = statsFor(wave.type);
    if (!stats) return;
    for (const [threshold, key] of [[0.75, "p75"], [0.50, "p50"], [0.25, "p25"]]) {
      if (frac <= threshold && !entry.mindWaves[key]) {
        entry.mindWaves[key] = true;
        for (let i = 0; i < wave.count; i++) {
          if (this.countCamplessAlive() >= ZoneNpcSim.WAVELESS_MAX) return;
          const ang = Math.random() * TAU;
          const dist = 60 + Math.random() * 400;
          const seq = (this.waveSeq = (Number(this.waveSeq) || 0) + 1) + (Number(entry.seq) || 0) * 100000;
          const uid = `${this.mapId}#wave${Number(this.waveSeq) || 0}`;
          const x = clamp(Number(entry.x) + Math.cos(ang) * dist, 80, this.world.w - 80);
          const y = clamp(Number(entry.y) + Math.sin(ang) * dist, 80, this.world.h - 80);
          this.entries.set(uid, {
            uid, campId: null, type: wave.type,
            masterUid: null, masterSeq: 0,
            x, y, angle: Math.random() * TAU,
            hp: stats.hpMax, sh: stats.shMax,
            hpMax: stats.hpMax, shMax: stats.shMax,
            speed: stats.speed, dr: stats.dr, spread: stats.spread,
            passive: !!stats.passive, kamikaze: !!stats.kamikaze,
            explodeOnTouch: !!stats.explodeOnTouch, explodeRadius: stats.explodeRadius, explodeDmg: stats.explodeDmg,
            canShoot: stats.canShoot, shootRange: stats.shootRange, shootRate: stats.shootRate,
            bulletDmg: stats.bulletDmg, burst: stats.burst, shootCd: 0.2 + Math.random() * 0.5,
            aggroRange: 700, aggroHoldMs: 3500,
            aggroBy: null, aggroUntil: 0,
            tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
            lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
            masterKiller: null, decaying: false, decayPerSec: 0, decayAge: 0,
            fleeVx: 0, fleeVy: 0, deadAt: 0,
            orbitDir: Math.random() < 0.5 ? -1 : 1, orbitT: 2 + Math.random() * 3,
            seq,
          });
        }
      }
    }
  }

  // Invoke XVI : 7 Impulse II au premier dégât, une seule fois par incarnation.
  // Non bloquant : l'Invoke reste vulnérable, les Impulse sont indépendants.
  spawnInvokeImpulse(entry, nowMs) {
    if (nowMs < Number(entry?.jamUntil || 0)) return;
    if (!entry) return;
    const stats = statsFor("npc_Impulse_II");
    if (!stats) return;
    for (let i = 0; i < 7; i++) {
      if (this.countCamplessAlive() >= ZoneNpcSim.WAVELESS_MAX) return;
      const ang = Math.random() * TAU;
      const dist = 60 + Math.random() * 400;
      const seq = (this.waveSeq = (Number(this.waveSeq) || 0) + 1) + (Number(entry.seq) || 0) * 100000;
      const uid = `${this.mapId}#wave${Number(this.waveSeq) || 0}`;
      const x = clamp(Number(entry.x) + Math.cos(ang) * dist, 80, this.world.w - 80);
      const y = clamp(Number(entry.y) + Math.sin(ang) * dist, 80, this.world.h - 80);
      this.entries.set(uid, {
        uid, campId: null, type: "npc_Impulse_II",
        masterUid: null, masterSeq: 0,
        x, y, angle: Math.random() * TAU,
        hp: stats.hpMax, sh: stats.shMax,
        hpMax: stats.hpMax, shMax: stats.shMax,
        speed: stats.speed, dr: stats.dr, spread: stats.spread,
        passive: !!stats.passive, kamikaze: !!stats.kamikaze,
        explodeOnTouch: !!stats.explodeOnTouch, explodeRadius: stats.explodeRadius, explodeDmg: stats.explodeDmg,
        canShoot: stats.canShoot, shootRange: stats.shootRange, shootRate: stats.shootRate,
        bulletDmg: stats.bulletDmg, burst: stats.burst, shootCd: 0.2 + Math.random() * 0.5,
        aggroRange: 700, aggroHoldMs: 3500,
        aggroBy: null, aggroUntil: 0,
        tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
        lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
        masterKiller: null, decaying: false, decayPerSec: 0, decayAge: 0,
        fleeVx: 0, fleeVy: 0, deadAt: 0,
        orbitDir: Math.random() < 0.5 ? -1 : 1, orbitT: 2 + Math.random() * 3,
        seq,
      });
    }
  }

  // Strokelight Barrage : 1 Barrage Seeker Rocket verrouillée sur l'agresseur.
  spawnBarrageRocket(entry, nowMs) {
    if (!entry || !(entry.hp > 0)) return;
    const stats = statsFor("npc_Barrage_Seeker_Rocket");
    if (!stats) return;
    // Une seule roquette en vol par Strokelight : la suivante attend que la
    // précédente ait explosé (ou expiré).
    for (const o of this.entries.values()) {
      if (o && o.barrageMasterUid === entry.uid && o.hp > 0) return;
    }
    if (this.countCamplessAlive() >= ZoneNpcSim.WAVELESS_MAX) return;
    const ang = Math.random() * TAU;
    const dist = 60 + Math.random() * 120;
    const seq = (this.waveSeq = (Number(this.waveSeq) || 0) + 1) + (Number(entry.seq) || 0) * 100000;
    const uid = `${this.mapId}#wave${Number(this.waveSeq) || 0}`;
    const x = clamp(Number(entry.x) + Math.cos(ang) * dist, 80, this.world.w - 80);
    const y = clamp(Number(entry.y) + Math.sin(ang) * dist, 80, this.world.h - 80);
    const target = this.players.has(String(entry.lastHitBy)) ? String(entry.lastHitBy) : null;
    this.entries.set(uid, {
      uid, campId: null, type: "npc_Barrage_Seeker_Rocket",
      masterUid: null, masterSeq: 0,
      // Strokelight émetteur (1 roquette à la fois) + durée de vie max : une
      // roquette qui a perdu sa cible ne bloque jamais la suivante.
      barrageMasterUid: entry.uid,
      expireAt: nowMs + BARRAGE_ROCKET_LIFETIME_MS,
      x, y, angle: Math.random() * TAU,
      hp: stats.hpMax, sh: stats.shMax,
      hpMax: stats.hpMax, shMax: stats.shMax,
      speed: stats.speed, dr: stats.dr, spread: stats.spread,
      passive: false, kamikaze: !!stats.kamikaze,
      explodeOnTouch: !!stats.explodeOnTouch, explodeRadius: stats.explodeRadius, explodeDmg: stats.explodeDmg,
      canShoot: false, shootRange: stats.shootRange, shootRate: 0,
      bulletDmg: 0, burst: stats.burst, shootCd: 0,
      aggroRange: 8000, aggroHoldMs: 3600000,
      aggroBy: target, aggroUntil: target ? nowMs + 3600000 : 0,
      tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
      lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
      masterKiller: null, decaying: false, decayPerSec: 0, decayAge: 0,
      fleeVx: 0, fleeVy: 0, deadAt: 0,
      orbitDir: Math.random() < 0.5 ? -1 : 1, orbitT: 2 + Math.random() * 3,
      seq,
    });
  }

  // A la mort du Cubikon, ses Protegits fuient en ligne droite pendant 3 s
  // puis errent comme les autres NPC (agro + tirs) tout en continuant de
  // perdre 5 % de leur vie max par seconde, meme sous le feu ennemi.
  releaseCubikonMinions(cub, nowMs) {
    if (!cub) return;
    const killer = cub.killer != null ? String(cub.killer) : null;
    for (const e of this.entries.values()) {
      if (!e || e.masterUid !== cub.uid || !(e.hp > 0) || e.decaying) continue;
      const fleeAngle = Math.random() * TAU;
      const fleeSpeed = Math.max(650, Number(e.speed) || 650);
      e.decaying = true;
      e.decayPerSec = Math.max(1, Number(e.hpMax) || 1) * 0.05;
      e.decayAge = 0;
      e.masterKiller = killer;
      e.aggroBy = null;
      e.aggroUntil = 0;
      e.pendingAggroBy = null;
      e.chaseId = null;
      e.fleeVx = Math.cos(fleeAngle) * fleeSpeed;
      e.fleeVy = Math.sin(fleeAngle) * fleeSpeed;
      e.angle = fleeAngle;
    }
  }

  // --- GG d'hiver : attaquants du convoi (vagues de SCRIPTS/WINTER_GATE.js) ---
  // opts.mult : vie et dégâts des NPC à aptitudes de convoi (Bonhome
  // Enneigée), plus forts à chaque vague (winterConvoyBossMult).
  // opts.at { x, y } : apparition autour de ce point (petits bonshommes nés
  // d'un petit tué) ; opts.masterUid : Bonhome auquel rattacher les petits.
  // Un Bonhome du lot devient le maître des petits qui le suivent.
  spawnConvoyAttackers(types, nowMs = Date.now(), opts = {}) {
    const c = this.convoy;
    if (!c) return;
    let masterUid = opts?.masterUid ? String(opts.masterUid) : null;
    for (const type of types) {
      const base = statsFor(type);
      if (!base) continue;
      const mult = NPC_TYPES[type]?.convoyBoss ? Math.max(1, Number(opts?.mult) || 1) : 1;
      const stats = mult === 1 ? base : {
        ...base,
        hpMax: Math.round(base.hpMax * mult), shMax: Math.round(base.shMax * mult),
        bulletDmg: Math.round(base.bulletDmg * mult),
      };
      const n = (this.convoySeq = (Number(this.convoySeq) || 0) + 1);
      const uid = `convoy:${n}`;
      const at = opts?.at;
      const { x, y } = at
        ? { x: clamp(Number(at.x) + (Math.random() - 0.5) * 240, 80, this.world.w - 80), y: clamp(Number(at.y) + (Math.random() - 0.5) * 240, 80, this.world.h - 80) }
        : winterConvoySpawnPoint(c.x, c.y);
      const isBoss = !!NPC_TYPES[type]?.convoyBoss;
      if (isBoss) masterUid = uid;
      this.entries.set(uid, {
        uid, campId: null, type, convoyAttacker: true,
        convoyMaster: !isBoss && NPC_TYPES[type]?.convoyMinion ? masterUid : null,
        x, y, angle: Math.atan2(c.y - y, c.x - x),
        hp: stats.hpMax, sh: stats.shMax,
        hpMax: stats.hpMax, shMax: stats.shMax, r: stats.r,
        speed: stats.speed, dr: stats.dr, spread: stats.spread,
        passive: false, kamikaze: false,
        explodeOnTouch: false, explodeRadius: 0, explodeDmg: 0,
        canShoot: stats.canShoot, shootRange: stats.shootRange, shootRate: stats.shootRate,
        bulletDmg: stats.bulletDmg, burst: stats.burst, shootCd: 0.5 + Math.random(),
        aggroRange: 0, aggroHoldMs: 0, aggroBy: null, aggroUntil: 0,
        tx: null, ty: null, killer: null, firstBy: null, lastHitBy: null,
        lockBy: null, lockHitAt: 0, lockReleaseAt: 0, hitHist: [],
        decaying: false, deadAt: 0, ai: {},
        bossMult: mult,
        seq: n,
      });
    }
  }

  // Mort d'un attaquant du convoi :
  // - Bonhome Enneigée : tous ses petits meurent avec lui (explosion, sans
  //   récompense). Un faux tué ne réapparaît pas.
  onConvoyAttackerDeath(entry, nowMs = Date.now()) {
    const cfg = NPC_TYPES[entry.type];
    if (cfg?.convoyBoss) {
      for (const e of this.entries.values()) {
        if (!e || e.convoyAttacker !== true || !(e.hp > 0) || e.convoyMaster !== entry.uid) continue;
        e.hp = 0; e.sh = 0; e.killer = ""; e.cause = "boom"; e.deadAt = nowMs;
        this.recordDeath({ uid: e.uid, type: e.type, x: Math.round(e.x), y: Math.round(e.y), killer: "", cause: "boom", seq: e.seq || 0, at: nowMs });
      }
    }
  }

  convoyAttackersAlive() {
    let n = 0;
    for (const e of this.entries.values()) if (e && e.convoyAttacker === true && e.hp > 0) n++;
    return n;
  }

  // Fin de session : attaquants retirés sans mort ni récompense.
  clearConvoyAttackers() {
    for (const [uid, e] of [...this.entries]) {
      if (!e || e.convoyAttacker !== true) continue;
      this.entries.delete(uid);
      if (e.hp > 0 && this.recentGone.length < 200) this.recentGone.push(uid);
    }
  }

  // Attaquant du convoi : kiting à portée autour du convoi, ne vise que lui
  // (jamais les joueurs), ne fuit jamais. Les tirs retirent la vie du convoi ;
  // les clients en rejouent les visuels (cible partagée WINTER_CONVOY_ID).
  tickConvoyAttacker(e, dt, nowMs) {
    const c = this.convoy;
    if (!c || !(c.hp > 0)) {
      e.chaseId = null;
      return;
    }
    e.chaseId = WINTER_CONVOY_ID;
    const frozen = nowMs < Number(e.freezeUntil || 0);
    const slowMult = nowMs < Number(e.slowUntil || 0)
      ? Math.max(0.05, 1 - clamp(Number(e.slowPct) || 0, 0, 95) / 100)
      : 1;
    const range = e.shootRange > 0 ? e.shootRange : 450;
    const move = computeNpcKiteMove(e, c, range, e.ai || (e.ai = {}), dt, e.speed);
    const spd = frozen ? 0 : e.speed * NPC_DIRECT_SPEED_FACTOR * slowMult;
    e.x = clamp(e.x + move.mxv * spd * dt, 80, this.world.w - 80);
    e.y = clamp(e.y + move.myv * spd * dt, 80, this.world.h - 80);
    e.angle = Math.atan2(c.y - e.y, c.x - e.x);
    const cfg = NPC_TYPES[e.type];
    if (cfg?.convoyBoss && !frozen) {
      try { this.tickConvoyBossSkills(e, cfg.convoyBoss, nowMs); } catch {}
    }
    e.shootCd = Math.max(0, Number(e.shootCd || 0) - dt);
    if (frozen || e.canShoot === false || !(e.shootRate > 0) || e.shootCd > 0) return;
    if (nowMs < Number(e._redirectSilenceUntil || 0)) return;
    if (Math.hypot(c.x - e.x, c.y - e.y) > range) return;
    e.shootCd = (1 / Math.max(0.001, e.shootRate)) * (0.85 + Math.random() * 0.3);
    const baseMiss = Number.isFinite(Number(cfg?.missChance)) ? Number(cfg.missChance) : 0.15;
    for (let shot = 0; shot < e.burst; shot++) {
      const accuracyPenalty = nowMs < Number(e.accuracyUntil || 0) ? Number(e.accuracyPenaltyPct) || 0 : 0;
      if (Math.random() < Math.min(1, baseMiss + accuracyPenalty / 100)) continue;
      c.hp = Math.max(0, c.hp - Math.max(1, Math.round(e.bulletDmg * (0.95 + Math.random() * 0.1))));
    }
  }

  // Bonhome Enneigée (NPC_TYPES[type].convoyBoss) : aptitudes à intervalles
  // aléatoires, sans palier de vie.
  // - salve : une boule de neige sur chaque joueur de la map, dégâts à
  //   l'arrivée (distance / snowSpeed) ;
  // - IEM : casse les verrous posés sur lui (client) et dissipe ses
  //   ralentissements et gels ;
  // - SMB : dégâts aux joueurs dans le rayon.
  // Visuels diffusés par MULTI_SERVER (drainConvoyBossFx -> npcBossFx).
  tickConvoyBossSkills(e, boss, nowMs) {
    const ai = e.ai || (e.ai = {});
    const roll = (range) => {
      const [a, b] = Array.isArray(range) ? range : [10, 20];
      return nowMs + (Number(a) + Math.random() * (Number(b) - Number(a))) * 1000;
    };
    if (!ai.bossInit) {
      ai.bossInit = true;
      ai.volleyAt = roll(boss.volleyEvery);
      ai.iemAt = roll(boss.iemEvery);
      ai.smbAt = roll(boss.smbEvery);
      ai.snowPending = [];
    }
    const fx = this.convoyBossFx || (this.convoyBossFx = []);
    const pushFx = (item) => {
      if (fx.length > 64) fx.shift();
      fx.push({ uid: e.uid, x: Math.round(e.x), y: Math.round(e.y), ...item });
    };
    // Boules de neige arrivées : dégâts.
    if (ai.snowPending.length) {
      const left = [];
      for (const s of ai.snowPending) {
        if (nowMs < s.at) { left.push(s); continue; }
        this.playerHits.push({ playerId: s.pid, npcUid: e.uid, damage: Math.max(0, Number(boss.volleyDamage) || 0) * (Number(e.bossMult) || 1), kind: "snow" });
      }
      ai.snowPending = left;
    }
    if (nowMs >= ai.volleyAt) {
      ai.volleyAt = roll(boss.volleyEvery);
      const speed = Math.max(200, Number(boss.snowSpeed) || 1600);
      const targets = [];
      for (const [pid, p] of this.players) {
        if (!this.validTarget(p)) continue;
        targets.push(pid);
        const travel = Math.min(4000, Math.hypot(p.x - e.x, p.y - e.y) / speed * 1000);
        ai.snowPending.push({ pid, at: nowMs + travel });
      }
      if (targets.length) pushFx({ kind: "snow", targets: targets.slice(0, 64), speed });
    }
    if (nowMs >= ai.iemAt) {
      ai.iemAt = roll(boss.iemEvery);
      e.slowUntil = 0;
      e.slowPct = 0;
      e.freezeUntil = 0;
      pushFx({ kind: "iem" });
    }
    if (nowMs >= ai.smbAt) {
      ai.smbAt = roll(boss.smbEvery);
      const radius = Math.max(1, Number(boss.smbRadius) || 500);
      for (const [pid, p] of this.players) {
        if (!this.validTarget(p)) continue;
        if (Math.hypot(p.x - e.x, p.y - e.y) > radius) continue;
        this.playerHits.push({ playerId: pid, npcUid: e.uid, damage: Math.max(0, Number(boss.smbDamage) || 0), kind: "smb" });
      }
      pushFx({ kind: "smb", radius });
    }
  }

  drainConvoyBossFx() {
    if (!this.convoyBossFx?.length) return [];
    return this.convoyBossFx.splice(0, this.convoyBossFx.length);
  }

  applyHit(clientId, hit) {
    const uid = String(hit?.uid || "");
    const entry = this.entries.get(uid);
    if (!entry || !(entry.hp > 0)) return;
    // Impact destiné à une incarnation précédente (tir en vol, salve de
    // roquettes, paquet retardé) : ignoré. Les NPC normaux respawnent
    // instantanément sous le même uid ; sans ce garde, les derniers impacts
    // tuaient aussitôt le nouveau NPC et le tueur touchait 2-3 récompenses
    // pour un seul kill. Hits sans seq (serveur / anciens clients) : acceptés.
    if (hit?.seq != null && Number(hit.seq) > 0 && Number(entry.seq || 0) !== Number(hit.seq)) return 0;
    // Bulle ISH des bots JPC : invulnérable (comme un vrai joueur).
    if (entry.jpc === true && Date.now() < Number(entry.jpcIshUntil || 0)) return 0;
    // Hitac Givré protégé par ses minions : invulnérable.
    if (entry.escortShieldOn === true) return 0;
    // Boss de QZ protégé (garde / palier en cours) : invulnérable.
    if (entry.raidShieldOn === true) return 0;
    // Bots JPC : même protection ZNA que les joueurs (portail/base). Un bot
    // à l'abri ne prend rien et ne donne rien (ni lock, ni aggro) — pas de
    // vol de kill au portail pendant sa réparation.
    if (entry.jpc === true) {
      try { if (this.jpcSheltered(entry)) return 0; } catch {}
      // Tir de joueur sur le bot : relance son délai au portail.
      if (this.players.has(String(clientId))) entry.jpcPlayerHitAt = Date.now();
    }
    const shooter = this.players.get(String(clientId));
    // La zone sure empeche le PvP, mais le gameplay actuel autorise encore
    // les tirs sur NPC depuis sa bordure. Ne pas rejeter ces impacts : le
    // client predirait sinon la mort avant que le serveur ressuscite le NPC.
    if (!shooter || shooter.dead) return;
    const dx = Number(entry.x) - Number(shooter.x);
    const dy = Number(entry.y) - Number(shooter.y);
    if (dx * dx + dy * dy > 6500 * 6500 && hit?.unlimitedRange !== true) return;
    // GG Hades : faux Emperor démasqué au premier impact.
    if (entry.hadesFake === true) { this.hadesFakeReveal(entry); return 0; }
    const raw = Number(hit?.dmg);
    // Conserve le plafond historique : certaines configurations tres haut
    // niveau peuvent legitimement depasser 10 M sur un impact cumule.
    // Hits d'exécution d'aptitude vérifiés côté serveur (execOk, voir
    // MULTI_SERVER : fenêtre/aura contrôlée) : plafond relevé pour les
    // one-shots (Tir chargé, exécutions, bursts) sur gros NPC.
    // Plafond d'exécution suivant la vie de la cible : le montant serveur est
    // (vie + bouclier) x12, l'Ultra Mindfire (540 M) dépassait les 2e9.
    const rawCap = hit?.execOk === true
      ? Math.max(2e9, ((Number(entry.hp) || 0) + (Number(entry.sh) || 0)) * 13)
      : 1e8;
    if (!Number.isFinite(raw) || raw < 0 || raw > rawCap) return;
    // Blacklight : dégâts joueurs x1.25 (sauf Orcus x1), comme en solo.
    // Strokelight Barrage : insensible (NPC normal en map BL).
    // [ UFONIT ] dominical : dégâts joueurs x15.
    const strokNoBonus = String(entry.type || "") === "npc_Strokelight_Barrage";
    const sundayMult = isSundayBossVariant(entry.type) ? SUNDAY_DMG_MULT : 1;
    const buffed = Math.max(0, raw) * (strokNoBonus ? 1 : blDamageMultFor(this.mapId, shooter?.shipId)) * sundayMult;
    // Premier attaquant = credit du kill (pas le coup de grace).
    if (entry.firstBy == null) entry.firstBy = String(clientId);
    entry.lastHitBy = String(clientId);
    const nowMs = Date.now();
    entry.lastHitAt = nowMs;
    // Lock premier attaquant : prise si libre (le premier qui tape prend le
    // rouge), refresh si détenteur (un dégât annule la grace, "re bon").
    // Détenteur non confirmé (transfert auto, jamais tapé depuis) : le hit
    // vole le lock instantanément — ex : l'ancien qui re-tape repasse rouge
    // et l'autre gris, sans avoir à attendre.
    ZoneNpcSim.lockHit(entry, clientId, nowMs);
    const slowPct = clamp(Number(hit?.slowPct) || 0, 0, 95);
    const slowSec = clamp(Number(hit?.slowSec) || 0, 0, 30);
    const freezeSec = clamp(Number(hit?.freezeSec) || 0, 0, 5);
    if (slowPct > 0 && slowSec > 0) {
      entry.slowPct = Math.max(Number(entry.slowPct) || 0, slowPct);
      entry.slowUntil = Math.max(Number(entry.slowUntil) || 0, nowMs + slowSec * 1000);
    }
    if (freezeSec > 0) entry.freezeUntil = Math.max(Number(entry.freezeUntil) || 0, nowMs + freezeSec * 1000);
    if (Number(hit?.accuracyPenaltyPct) > 0) {
      entry.accuracyPenaltyPct = Math.max(nowMs < Number(entry.accuracyUntil) ? Number(entry.accuracyPenaltyPct) || 0 : 0, Number(hit.accuracyPenaltyPct));
      entry.accuracyUntil = Math.max(Number(entry.accuracyUntil) || 0, nowMs + Number(hit.accuracySec) * 1000);
    }
    let applied = 0;
    let hitCrit = false;
    if (hit?.kind === "sab") {
      // Drain bouclier seul (miroir drainShield) : jamais de coque.
      const drained = Math.min(Math.max(0, entry.sh), buffed);
      entry.sh -= drained;
      applied = drained;
    } else {
      // Critique : celui tiré par le jeu du tireur (même chiffre chez lui et
      // chez les autres), accepté dans la limite de SES chances (jetons :
      // +critChance par coup, 1 jeton par critique) — un jeu modifié ne
      // peut pas critiquer plus que son profil. Ancien jeu : tirage serveur.
      const profileCrit = Number.isFinite(Number(hit?.critChance)) ? clamp(Number(hit.critChance), 0, 1) : 0.05;
      let critChance = profileCrit;
      if (typeof hit?.crit === "boolean") {
        const budgets = this.critBudgets || (this.critBudgets = new Map());
        const b = budgets.get(String(clientId)) || { tokens: 1 };
        b.tokens = Math.min(3, b.tokens + profileCrit);
        critChance = 0;
        if (hit.crit === true && b.tokens >= 1) { b.tokens -= 1; critChance = 1; }
        budgets.set(String(clientId), b);
        if (budgets.size > 500) budgets.delete(budgets.keys().next().value);
      }
      const res = damageEnemyLayers(entry, buffed, {
        shieldPenetration: clamp(Number(hit?.pen ?? 0), 0, 1),
        weakenShields: clamp(Number(hit?.weaken ?? 0), 0, 10),
        shieldSpread: entry.spread,
        critChance,
        critMultiplier: Number.isFinite(Number(hit?.critMult)) ? clamp(Number(hit.critMult), 1, 2) : 1.5,
        variance: Number.isFinite(hit?.variance) ? hit.variance : 0.05,
        random: Math.random,
      });
      this.redirectShieldDamage?.(entry, res, String(clientId), nowMs);
      applied = Number(res?.total) || 0;
      hitCrit = res?.isCrit === true;
    }
    // QZ : palier de durabilité. Le boss s'arrête au plancher et devient
    // invulnérable (le contrôleur QZ_RAID lance le groupe du palier).
    if (Number(entry.raidFloor) > 0) {
      const floor = Number(entry.raidFloor);
      const dur = Math.max(0, Number(entry.hp) || 0) + Math.max(0, Number(entry.sh) || 0);
      if (dur <= floor) {
        let lack = floor - dur;
        applied = Math.max(0, applied - lack);
        const shRoom = Math.max(0, (Number(entry.shMax) || 0) - Math.max(0, Number(entry.sh) || 0));
        const toSh = Math.min(shRoom, Math.max(0, lack - Math.max(0, (Number(entry.hpMax) || 0) - Math.max(0, Number(entry.hp) || 0))));
        entry.sh = Math.max(0, Number(entry.sh) || 0) + toSh;
        lack -= toSh;
        entry.hp = Math.max(1, Math.max(0, Number(entry.hp) || 0) + lack);
        entry.raidShieldOn = true;
      }
    }
    // Cumul des dégâts par joueur et par incarnation (top dégâts Invoke /
    // Mindfire). Reset automatique si l'entrée est recyclée (seq change).
    if (applied > 0) {
      try {
        if (!entry.dmgBy || entry.dmgSeq !== entry.seq) {
          entry.dmgBy = new Map();
          entry.dmgSeq = entry.seq;
        }
        entry.dmgBy.set(String(clientId), Math.max(0, Number(entry.dmgBy.get(String(clientId))) || 0) + applied);
        if (shooter.bot === true) this.markBotHit(entry, clientId);
      } catch {}
    }
    // Feed degats (100 ms) : les autres ecrans voient les chiffres.
    if (applied > 0) {
      const key = `${uid}|${clientId}`;
      const prevFeed = this.feed.get(key);
      // crit : les autres écrans affichent ce chiffre en jaune.
      this.feed.set(key, { uid, by: String(clientId), total: Math.round((prevFeed?.total || 0) + applied), crit: prevFeed?.crit === true || hitCrit });
    }
    // Preuve console : le x15 dominical est bien appliqué (une fois par UFONIT).
    if (applied > 0 && isSundayBossVariant(entry.type) && !entry._sunLogged) {
      entry._sunLogged = true;
      try { console.info(`[sunday] ${uid} degats x15 : brut=${Math.round(Number(raw) || 0)} -> appliques=${Math.round(applied)}`); } catch {}
    }
    // Provoque : poursuit son agresseur quelques secondes (comme en solo),
    // même si le tir part depuis une ZNA (seul le NPC visé riposte : les
    // autres ignorent le tireur protégé via validTarget, pas de rancune).
    // Pendant l'IEM, ses tirs peuvent continuer a toucher le NPC mais ne
    // doivent pas recreer silencieusement l'ancien lock.
    if (this.validTarget(shooter) || (shooter.safe === true && nowMs >= Number(shooter.untargetableUntil || 0))) {
      // Un hit ne vole plus l'aggro à chaque salve (c'était le yoyo à
      // plusieurs tapeurs). Le tapeur prend l'aggro si elle est libre ou
      // expirée, la refresh s'il la détient ; sinon le tick tranche via la
      // menace (top dégâts + hystérésis).
      const holdUntil = nowMs + (Number(entry.aggroHoldMs) || 3500);
      const curBy = entry.aggroBy != null ? String(entry.aggroBy) : null;
      // [ UFONIT ] dominical : s'en fout, continue sa route (aucune aggro).
      if (!isSundayBossVariant(entry.type)
        && (!curBy || nowMs >= Number(entry.aggroUntil || 0) || curBy === String(clientId))) {
        entry.aggroBy = String(clientId);
        entry.aggroUntil = holdUntil;
      }
      entry.pendingAggroBy = null;
      entry.retreating = false;
    }
    if (applied > 0 && entry.masterUid) {
      const master = this.entries.get(entry.masterUid);
      if (minionMasterSpec(master?.type) && master.hp > 0) master.lastCubeHitAt = nowMs;
    }
    const masterSpec = minionMasterSpec(entry.type);
    if (masterSpec) {
      // Premier impact de l'engagement : animation + vague partagees.
      // (Si le coup est fatal, la mort ci-dessous libere les minions.)
      entry.lastCubeHitAt = nowMs;
      if (entry.hp > 0 && nowMs >= Number(entry.jamUntil || 0) && !entry.cubeArmed && !entry.cube) {
        if (this.countCubikonMinions(uid) < masterSpec.max) {
          entry.cubeArmed = true;
          entry.cube = minionWaveStart(masterSpec, nowMs);
        }
      }
    }
    // Mindfire Behemoth : 2 Attend IX à 75 % / 50 % / 25 % de durabilité.
    // Non bloquant : le Mindfire reste vulnérable (pas d'invulnérabilité).
    if (applied > 0 && isMindfireType(entry.type) && entry.hp > 0) {
      try { this.checkMindfireWaves(entry, nowMs); } catch {}
    }
    // Famille Nekr* : Meute (Nekril) et Couvée (Nekra Matriarche).
    const nekroAb = NPC_TYPES[entry.type]?.nekroAbility || null;
    if (nekroAb && applied > 0 && entry.hp > 0) {
      if (nekroAb.pack > 0) { try { this.nekroPackAggro(entry, clientId, nowMs, Number(nekroAb.pack)); } catch {} }
      if (nekroAb.brood) { try { this.checkNekroBrood(entry, clientId, nowMs, nekroAb.brood); } catch {} }
    }
    // Invoke XVI : 7 Impulse II dès le premier dégât, une seule fois
    // par incarnation (l'entrée serveur persiste aux départs/retours).
    // Non bloquant : l'Invoke reste vulnérable.
    if (applied > 0 && nowMs >= Number(entry.jamUntil || 0) && entry.type === "npc_Invoke_XVI" && !entry.invokeReleased) {
      entry.invokeReleased = true;
      try { this.spawnInvokeImpulse(entry, nowMs); } catch {}
    }
    if (!(entry.hp > 0)) {
      if (entry.jpc === true) {
        this.jpcKillBot(entry, nowMs);
        return applied;
      }
      entry.hp = 0;
      entry.sh = 0;
      // Credit au premier attaquant (repli : dernier si parti).
      // Proie d'un JPC vivant : pas de récompense partagée (tueur vide,
      // mort silencieuse côté clients) — tuer le bot libère la proie.
      const claimedByJpc = entry.jpc !== true && this.jpcPreyClaimed(uid);
      const kb = claimedByJpc ? "" : (entry.firstBy != null && this.players.has(entry.firstBy) ? entry.firstBy : entry.lastHitBy);
      entry.killer = claimedByJpc ? "" : String(kb || clientId);
      entry.cause = "gun";
      entry.cube = null;
      if (!entry.campId) entry.deadAt = nowMs;
      if (minionMasterSpec(entry.type)) {
        try { this.releaseCubikonMinions(entry, nowMs); } catch {}
      }
      try { this.spawnOnKillWave(entry, nowMs); } catch {}
      if (entry.convoyAttacker === true) { try { this.onConvoyAttackerDeath(entry, nowMs); } catch {} }
      try { markDead(this.universe, this.mapId, uid, Date.now()); } catch {}
      const death = { uid, type: entry.type, x: Math.round(entry.x), y: Math.round(entry.y), killer: entry.killer, cause: "gun", seq: entry.seq || 0, at: Date.now() };
      // Joueurs ayant tiré ce NPC avec le bot actif (même un instant).
      if (entry.botBy instanceof Set && entry.botSeq === entry.seq && entry.botBy.size) death.botBy = [...entry.botBy];
      // Invoke / Mindfire / Boss Halloween / UFONIT dominical : classement
      // dégâts pour les soleils (top 10) et la récompense de destruction
      // proportionnelle (tous les tapeurs). Hitac / Minion Givré : partage
      // proportionnel seul (tous les tapeurs, pas de box top 10).
      if (entry.type === "npc_Invoke_XVI" || isMindfireType(entry.type) || isHalloweenBossVariant(entry.type) || isSundayBossVariant(entry.type)
        || entry.type === HITAC_SNOW_TYPE || entry.type === HITAC_SNOW_MINION_TYPE) {
        try {
          const shares = [];
          if (entry.dmgBy && entry.dmgSeq === entry.seq) {
            for (const [pid, total] of entry.dmgBy) {
              const dmg = Math.max(0, Number(total) || 0);
              if (dmg > 0 && String(pid).startsWith("u_")) shares.push([String(pid), dmg]);
            }
          }
          shares.sort((a, b) => b[1] - a[1]);
          death.shares = shares;
        } catch {}
      }
      this.recordDeath(death);
      try { this.noteHalloweenKill(entry.type, entry.campId); } catch {}
      // [ UFONIT ] : camp consommé à la mort, sinon le tick (20 Hz) respawn
      // sur la même map avant que le contrôleur (2 s) ne relocalise.
      // Le contrôleur recrée un camp sur une map tirée au hasard.
      // Hitac Givré : même chose, il repart sur une autre map / position.
      if (isSundayBossVariant(entry.type) || entry.type === HITAC_SNOW_TYPE) {
        const ev = entry.type === HITAC_SNOW_TYPE ? HITAC_SNOW_EVENT : "sunday";
        try {
          this.camps = this.camps.filter((c) => !(c && c.id === entry.campId && c.event === ev));
          ensureMapSlots(this.universe, this.mapId, this.camps, nowMs);
        } catch {}
      }
    }
    // Dégâts appliqués par ce coup (audit anticheat côté MULTI_SERVER).
    return applied;
  }

  tick(dtSec = 0.1) {
    const nowMs = Date.now();
    const dt = Math.max(0.01, Math.min(0.5, Number(dtSec) || 0.1));
    // Portails temporaires : refuges ajoutés / retirés en direct (1 fois/s).
    if (nowMs - (Number(this.safeSyncAt) || 0) >= 1000) {
      this.safeSyncAt = nowMs;
      try { this.refreshSafe(nowMs); } catch {}
    }
    // Event Halloween en direct : apparition / disparition sans restart.
    try { this.syncHalloween(nowMs); } catch {}
    // Rotation horaire des JPC : le nombre change toutes les heures, sans
    // redémarrage (renforts immédiats si ça monte, convergence naturelle
    // sinon). Avant le précalcul jpcAlive pour qu'il voie les renforts.
    try { this.jpcApplyHourBucket(nowMs); } catch {}
    // Bots JPC vivants : précalculé une fois par tick pour les scans
    // d'aggro NPC (évite entries × NPC à chaque itération).
    let jpcAlive = null;
    try {
      jpcAlive = [];
      for (const e of this.entries.values()) {
        if (e && e.jpc === true && e.hp > 0) jpcAlive.push(e);
      }
    } catch { jpcAlive = []; }
    // 1) Respawns. Comptage vivant par camp en UNE passe (l'ancienne double
    // boucle camps x entrees coutait ~5 ms/tick sur MAUDITE et bloquait la
    // boucle 50 ms -> pics de ping pour tout le monde).
    const aliveByCamp = new Map();
    for (const e of this.entries.values()) {
      if (!e || e.campId == null) continue;
      // Garde-fou : un NPC de camp avec PV / position invalides (NaN) restait
      // "vivant" pour le serveur mais introuvable et intouchable (Emperor
      // disparu jusqu'au reboot). PV invalides => mort silencieuse (le camp
      // respawn normalement) ; position invalide => replacé dans la map.
      if (!Number.isFinite(Number(e.hp))) {
        e.hp = 0;
        e.sh = 0;
        continue;
      }
      if (e.hp > 0 && (!Number.isFinite(Number(e.x)) || !Number.isFinite(Number(e.y)))) {
        try {
          const p = this.randomPos(80);
          e.x = Number(p?.x) || this.world.w / 2;
          e.y = Number(p?.y) || this.world.h / 2;
        } catch { e.x = this.world.w / 2; e.y = this.world.h / 2; }
        e.tx = null; e.ty = null; e._incHold = null;
      }
      if (!Number.isFinite(Number(e.sh))) e.sh = 0;
      if (e.hp > 0) aliveByCamp.set(e.campId, (aliveByCamp.get(e.campId) || 0) + 1);
    }
    for (const camp of this.camps) {
      // Raid Low : les camps de vague ne spawnent que si leur vague est active.
      if (camp.raidWave > 0 && !this.raidPhaseOn(camp.raidWave)) continue;
      // Event Halloween : chaque camp ne spawne que dans sa phase.
      if (camp.event === "halloween") {
        if (!isHalloweenMapActive(this.mapId) || halloweenCampBlocked(camp, this.halloween)) continue;
      }
      // Raid Low : camp à usage unique — déjà spawné pendant cette
      // activation de vague = pas de respawn (sinon vague infinie).
      if (camp.noRespawn === true && camp._raidGen === this.raidWaveGen) continue;
      // Event itinérant (Ice Meteoroid d'hiver) : jamais de respawn local,
      // même tué par un JPC ; seul le contrôleur le replace (map au hasard).
      if (camp.roaming === true && camp._roamSpawned === true) continue;
      if ((aliveByCamp.get(camp.id) || 0) >= camp.maxAlive) continue;
      // Vagues QZ : effectif selon les joueurs présents (fixé par QZ_RAID
      // à l'apparition de la vague ; 3 par défaut).
      if (camp.qzMinPlayers > 0 && camp.qzMinPlayers > (Number(this.raidPlayerCount) > 0 ? Number(this.raidPlayerCount) : 3)) continue;
      const cd = (this.campT.get(camp.id) || 0) - dt;
      if (cd > 0) { this.campT.set(camp.id, cd); continue; }
      const slot = getSlot(this.universe, this.mapId, slotUid(this.mapId, camp.id));
      if (!slot) continue;
      if (slot.alive === false && Number(slot.respawnAtMs) > nowMs) {
        this.campT.set(camp.id, 1);
        continue;
      }
      if (!statsFor(camp.type)) continue; // type inconnu : on n'essaie plus
      const spawned = this.spawnFor(camp, nowMs);
      this.campT.set(camp.id, spawned === false ? 1 : camp.respawn);
    }
    // 1ter) Respawns JPC : même uid, incarnation suivante (seq+1), après
    // 90 s (anti-farm en boucle). Plafonné à la cible horaire : si la
    // nouvelle heure veut moins de bots, les morts restent morts jusqu'à
    // convergence (les vivants ne disparaissent jamais en plein fight).
    // Les clients suivent via le seq (comme les camps).
    let jpcAliveNow = 0;
    try {
      for (const o of this.entries.values()) {
        if (o && o.jpc === true && o.hp > 0) jpcAliveNow++;
      }
    } catch {}
    const jpcTarget = Number(this.jpcTarget);
    for (const e of this.entries.values()) {
      if (!e || e.jpc !== true || e.hp > 0) continue;
      if (nowMs < Number(e.jpcRespawnAt || 0)) continue;
      if (Number.isFinite(jpcTarget) && jpcTarget > 0 && jpcAliveNow >= jpcTarget) continue;
      jpcAliveNow++;
      e.hp = Number(e.hpMax) || 1;
      e.sh = Number(e.shMax) || 0;
      e.seq = this.nextSpawnSequence(e.uid);
      e.killer = null; e.cause = null; e.deadAt = 0;
      e.firstBy = null; e.lastHitBy = null;
      e.lockBy = null; e.lockHitAt = 0; e.lockReleaseAt = 0; e.hitHist = [];
      e.dmgBy = null; e.dmgSeq = 0;
      e.aggroBy = null; e.aggroUntil = 0; e.chaseId = null;
      e.jpcPreyUid = null; e.jpcMode = "farm"; e.jpcSafeX = null;
      e.jpcIemPause = null;
      e.jpcIshUntil = 0; e.shootCd = 1;
      e.jpcVisualParts = []; e.jpcRepairTick = 0; e.vx = 0; e.vy = 0;
      e.jpcNavigation = {}; e.jpcCombatState = {};
      try {
        const p = this.jpcSpawnPos();
        if (p) { e.x = p.x; e.y = p.y; }
      } catch {}
      e.angle = Math.random() * TAU;
    }
    // 1ter-b) Joueur mort : les JPC l'oublient comme s'il ne les avait
    // jamais attaqués — pas de rancune au respawn (ni chase, ni aggro, ni
    // historique de dégâts frais qui rouvrirait le fight tout seul).
    try {
      for (const [pid, p] of this.players) {
        if (!p || p.dead !== true) continue;
        for (const o of this.entries.values()) {
          if (!o || o.jpc !== true) continue;
          if (String(o.aggroBy || "") === String(pid)) { o.aggroBy = null; o.aggroUntil = 0; }
          if (String(o.chaseId || "") === String(pid)) o.chaseId = null;
          if (String(o.lastHitBy || "") === String(pid)) o.lastHitBy = null;
          if (String(o.pendingAggroBy || "") === String(pid)) o.pendingAggroBy = null;
          try { if (o.dmgBy instanceof Map) o.dmgBy.delete(String(pid)); } catch {}
          try {
            if (Array.isArray(o.hitHist) && o.hitHist.length) {
              o.hitHist = o.hitHist.filter((c) => String(c?.id || "") !== String(pid));
            }
          } catch {}
        }
      }
    } catch {}
    // Minion d'escorte tué : réapparaît tant qu'il lui reste des vies
    // (escort.lives au total), escort.respawnSec après sa mort.
    for (const m of this.entries.values()) {
      if (!m || !m.escortDef || m.escortQueued || m.hp > 0) continue;
      m.escortQueued = true;
      const life = Number(m.escortLife) || 0;
      if (life + 1 >= (Number(m.escortDef.lives) || 1)) continue;
      (this.escortRespawns ||= []).push({
        masterUid: m.masterUid, masterSeq: m.masterSeq, idx: m.escortIdx, off: m.escortOffset,
        def: m.escortDef, life: life + 1, at: Number(m.deadAt || nowMs) + Math.max(0, Number(m.escortDef.respawnSec) || 0) * 1000,
      });
    }
    // Réapparitions d'escorte dues (maître toujours vivant, même vie).
    if (this.escortRespawns?.length) {
      this.escortRespawns = this.escortRespawns.filter((r) => {
        const master = this.entries.get(String(r.masterUid));
        if (!master || !(master.hp > 0) || (Number(master.seq) || 0) !== (Number(r.masterSeq) || 0)) return false;
        if (nowMs < r.at) return true;
        try { this.spawnEscortOne(master, r.def, r.idx, r.off, r.life); } catch {}
        return false;
      });
    }
    // Maître protégé (Hitac Givré) : invincible tant qu'un de ses minions
    // est en vie ou qu'un cycle de réapparition reste à jouer.
    {
      const shielded = new Set();
      const sameMaster = (muid, mseq) => {
        const m = this.entries.get(String(muid));
        return m && m.escortShield && m.hp > 0 && (Number(m.seq) || 0) === (Number(mseq) || 0) ? m : null;
      };
      for (const e of this.entries.values()) {
        if (!e || !e.escortDef || !(e.hp > 0)) continue;
        const m = sameMaster(e.masterUid, e.masterSeq);
        if (m) shielded.add(m);
      }
      for (const r of this.escortRespawns || []) {
        const m = sameMaster(r.masterUid, r.masterSeq);
        if (m) shielded.add(m);
      }
      for (const e of this.entries.values()) {
        if (!e || !e.escortShield) continue;
        const on = shielded.has(e);
        e.escortShieldOn = on;
        // Filet de sécurité : tout dégât passé par un autre chemin est annulé.
        if (on && e._shieldHp != null) {
          e.hp = Math.max(Number(e.hp) || 0, e._shieldHp);
          e.sh = Math.max(Number(e.sh) || 0, e._shieldSh);
        }
        e._shieldHp = on ? e.hp : null;
        e._shieldSh = on ? e.sh : null;
      }
    }
    // 1bis) Vagues Cubikon : transitions d'animation, spawn partage,
    // dechet des minions orphelins et re-armement apres 15 s sans coup.
    for (const [muid, m] of [...this.entries]) {
      if (!m) continue;
      if (minionMasterSpec(m.type) && m.cube) {
        if (!(m.hp > 0)) { m.cube = null; continue; }
        if (nowMs >= Number(m.cube.until) || 0) {
          if (m.cube.phase === "delay") {
            m.cube = { phase: "open", until: nowMs + 1000, spawnAt: Number(m.cube.spawnAt) || (nowMs + 2600) };
          } else if (m.cube.phase === "open") {
            m.cube = { phase: "hold", until: Number(m.cube.spawnAt) || (nowMs + 2000), spawnAt: Number(m.cube.spawnAt) || (nowMs + 2000) };
          } else if (m.cube.phase === "hold") {
            try { this.spawnCubikonWave(m, nowMs); } catch {}
            m.cube = null;
          } else {
            m.cube = null;
          }
        }
      }
      this.refillCubikonMinions(m, nowMs);
      // Entite hors-camp morte (minion ou vague onKill) : purge apres
      // diffusion du journal (3 s). Les JPC ont leur propre respawn (1ter).
      if (!m.campId && !m.jpc && !(m.hp > 0) && nowMs - Number(m.deadAt || 0) > 3000) {
        this.entries.delete(muid);
        continue;
      }
      // Cubikon vivant sans coup depuis 15 s : minions retires
      // silencieusement (parite solo : despawn 0.5 s, sans recompense),
      // la prochaine salve re-arme la vague.
      if (minionMasterSpec(m.type) && m.cubeArmed && (m.hp > 0)
        && nowMs - Number(m.lastCubeHitAt || 0) > 15000) {
        for (const [muid2, m2] of [...this.entries]) {
          if (m2 && m2.masterUid === m.uid && m2.hp > 0 && !m2.decaying) {
            this.entries.delete(muid2);
            if (this.recentGone.length < 200) this.recentGone.push(muid2);
          }
        }
        m.cubeArmed = false;
        m.cube = null;
      }
    }
    // 2) Mouvements — parite solo :
    // - provocations (tirs) : poursuit l'agresseur quelques secondes ;
    // - proximite : rayon du camp (jamais les passifs non provoques) ;
    // - zone sure / camouflage : aucune poursuite, aucun tir ;
    // - sous 10 % PV : fuite (rattrapable), les tirs continuent ;
    // - kamikaze : fonce au contact puis explose ;
    // - sinon : derive. En poursuite proche : orbite, jamais statique.
    for (const e of this.entries.values()) {
      if (!(e.hp > 0)) continue;
      // Halo Mindfire : pulsation toutes les 1 s (rayon 1200). Les joueurs
      // camouflés dedans perdent leur camouflage (ultime comme CPU).
      if (isMindfireType(e.type)) {
        e.haloT = Math.max(0, (Number(e.haloT) || 0) - dt);
        if (e.haloT <= 0) {
          e.haloT = MINDFIRE_HALO_PERIOD_S;
          for (const [pid, p] of this.players) {
            if (!p || p.dead || p.cloaked !== true) continue;
            const dx = Number(p.x) - e.x, dy = Number(p.y) - e.y;
            if (dx * dx + dy * dy > MINDFIRE_HALO_RADIUS * MINDFIRE_HALO_RADIUS) continue;
            this.decloaks.push({ playerId: String(pid), npcUid: e.uid });
          }
        }
      }
      // Lock premier attaquant : le détenteur le perd s'il est mort, en ZNA
      // ou sans dégât depuis 5 s. Grace de 5 s (un dégât du détenteur
      // l'annule, voir applyHit), puis TRANSFERT AUTO au prétendant le plus
      // récent (pas besoin de taper pour passer rouge) ; personne → libre.
      // firstBy suit pour que la récompense aille au nouveau rouge.
      this.tickNpcLock(e, nowMs);
      // Raid Low : relais ancré / zone pas encore découverte → sur place,
      // sans IA ni tir.
      // Réveil individuel : un joueur à portée de vue, ou un coup reçu.
      if (e.dormant === true) {
        let wake = e.lastHitBy != null || e.firstBy != null;
        const wr = Number(e.wakeRange) || 0;
        if (!wake && wr > 0) {
          for (const p of this.players.values()) {
            if (!p || p.dead) continue;
            const dx = Number(p.x) - e.x, dy = Number(p.y) - e.y;
            if (dx * dx + dy * dy <= wr * wr) { wake = true; break; }
          }
        }
        if (wake) { e.dormant = false; e.lowDisc = true; }
      }
      if (e.anchored === true || e.dormant === true) {
        e.x = Number(e.ax) || e.x;
        e.y = Number(e.ay) || e.y;
        e.aggroBy = null;
        e.chaseId = null;
        continue;
      }
      if (e.convoyAttacker === true) {
        try { this.tickConvoyAttacker(e, dt, nowMs); } catch {}
        continue;
      }
      // Minion orphelin (Cubikon mort) : perd 5 % de sa vie max par seconde
      // jusqu'a la mort, meme sous le feu ennemi. Fuite en ligne droite
      // pendant 3 s, puis errance + agro comme les autres NPC (tirs inclus).
      if (e.decaying) {
        e.decayAge = (Number(e.decayAge) || 0) + dt;
        e.hp -= Math.max(1, Number(e.decayPerSec) || 0) * dt;
        if (!(e.hp > 0)) {
          e.hp = 0; e.sh = 0; e.deadAt = nowMs;
          // Mort par décomposition (Cubikon tué) sans aucun tir joueur : aucune
          // récompense (parité solo : noRewards = !damagedByPlayer). Le
          // masterKiller ne crédite que si le minion a été tapé.
          const damagedByPlayer = e.firstBy != null || e.lastHitBy != null;
          const kb = (e.firstBy != null && this.players.has(e.firstBy))
            ? e.firstBy : (damagedByPlayer ? (e.masterKiller || e.lastHitBy) : null);
          e.killer = String(kb || "");
          e.cause = "gun";
          this.recordDeath({ uid: e.uid, type: e.type, x: Math.round(e.x), y: Math.round(e.y), killer: e.killer, cause: "gun", seq: e.seq || 0, at: nowMs,
            ...(e.botBy instanceof Set && e.botSeq === e.seq && e.botBy.size ? { botBy: [...e.botBy] } : {}) });
          continue;
        }
        if (e.decayAge < 3) {
          e.aggroBy = null;
          e.aggroUntil = 0;
          e.chaseId = null;
          e.x = clamp(e.x + Number(e.fleeVx || 0) * dt, 80, this.world.w - 80);
          e.y = clamp(e.y + Number(e.fleeVy || 0) * dt, 80, this.world.h - 80);
          continue;
        }
        // Apres 3 s : comportement NPC normal ci-dessous (poursuite + tirs),
        // la perte de vie continue a chaque tick.
      }
      const frozen = nowMs < Number(e.freezeUntil || 0);
      const inc = e._incHold;
      const incCaster = inc && inc.until > nowMs ? this.players.get(String(inc.by)) : null;
      if (incCaster && !incCaster.dead && !incCaster.safe) {
        inc.angle += dt * 2;
        const tx = incCaster.x + Math.cos(inc.angle) * inc.radius, ty = incCaster.y + Math.sin(inc.angle) * inc.radius;
        const k = 1 - Math.exp(-dt * 8);
        e.x += (tx - e.x) * k;
        e.y += (ty - e.y) * k;
        e.angle = Math.atan2(incCaster.y - e.y, incCaster.x - e.x);
        e.shootT = Math.max(Number(e.shootT) || 0, 0.25);
        continue;
      }
      const slowMult = nowMs < Number(e.slowUntil || 0)
        ? Math.max(0.05, 1 - clamp(Number(e.slowPct) || 0, 0, 95) / 100)
        : 1;
      // Strokelight Barrage : 1 Barrage Seeker Rocket / 5 s une fois attaqué.
      // La roquette kamikaze poursuit l'agresseur jusqu'à la mort.
      // Hors de portée de tir : plus d'envoi (les roquettes en vol continuent).
      if (e.hp > 0 && String(e.type || "") === "npc_Strokelight_Barrage" && e.lastHitBy != null && !frozen) {
        const atk = this.players.get(String(e.lastHitBy));
        const sRange = Number(e.shootRange) || 700;
        if (!atk || !this.validTarget(atk)) continue;
        const adx = Number(atk.x) - e.x, ady = Number(atk.y) - e.y;
        if (adx * adx + ady * ady > sRange * sRange) continue;
        e.barrageT = Math.max(0, (Number(e.barrageT) || 0) - dt);
        if (e.barrageT <= 0) {
          e.barrageT = 5;
          try { this.spawnBarrageRocket(e, nowMs); } catch {}
        }
      }
      // Strokelight Barrage : sous 25 % de durabilité il devient mobile (350).
      if (String(e.type || "") === "npc_Strokelight_Barrage") {
        const strokMax = Math.max(0, Number(e.hpMax) || 0) + Math.max(0, Number(e.shMax) || 0);
        const strokFrac = strokMax > 0
          ? (Math.max(0, Number(e.hp) || 0) + Math.max(0, Number(e.sh) || 0)) / strokMax
          : 1;
        e.speed = strokFrac < 0.25 ? 350 : 0;
      }
      // Roquette expirée sans impact : retirée sans explosion ni récompense.
      if (Number(e.expireAt) > 0 && nowMs >= Number(e.expireAt)) {
        e.hp = 0; e.sh = 0; e.killer = null; e.deadAt = nowMs;
        if (this.recentGone.length < 200) this.recentGone.push(e.uid);
        continue;
      }
      // Kamikaze au contact : explose, la victime touche la recompense.
      if (e.kamikaze && e.explodeOnTouch && nowMs >= Number(e.jamUntil || 0)) {
        let victim = null, victimD2 = e.explodeRadius * e.explodeRadius;
        for (const [pid, p] of this.players) {
          if (!this.validTarget(p)) continue;
          const dx = p.x - e.x, dy = p.y - e.y, d2 = dx * dx + dy * dy;
          if (d2 < victimD2) { victimD2 = d2; victim = pid; }
        }
        // Bot JPC au contact (plus proche qu'un joueur) : explose aussi sur
        // lui, sinon les kamikazes qui le chassent s'empilent sans fin.
        let jpcVictim = null;
        for (const n of jpcAlive || []) {
          if (!n || !(n.hp > 0) || this.jpcSheltered(n, nowMs)) continue;
          const dx = n.x - e.x, dy = n.y - e.y, d2 = dx * dx + dy * dy;
          if (d2 < victimD2) { victimD2 = d2; jpcVictim = n; victim = null; }
        }
        if (jpcVictim) {
          if (!(nowMs < Number(jpcVictim.jpcIshUntil || 0))) {
            try {
              damageEnemyLayers(jpcVictim, Math.max(0, Number(e.explodeDmg) || 0), { shieldPenetration: 0, shieldSpread: 0.8,
                variance: 0, critChance: 0, critMultiplier: 1, random: Math.random });
              jpcVictim.lastHitAt = nowMs;
            } catch {}
            if (!(jpcVictim.hp > 0)) { try { this.jpcKillBot(jpcVictim, nowMs); } catch {} }
          }
          // Mort sans tueur joueur : explosion visible, aucune récompense.
          e.hp = 0; e.sh = 0; e.killer = ""; e.cause = "boom";
          if (!e.campId) e.deadAt = nowMs;
          this.recordDeath({ uid: e.uid, type: e.type, x: Math.round(e.x), y: Math.round(e.y), killer: "", cause: "boom", seq: e.seq || 0, at: nowMs });
          continue;
        }
        if (victim != null) {
          this.playerHits.push({ playerId: String(victim), npcUid: e.uid, damage: Math.max(0, Number(e.explodeDmg) || 0), kind: "boom" });
          e.hp = 0; e.sh = 0; e.killer = String(victim); e.cause = "boom";
          e.cube = null;
          if (!e.campId) e.deadAt = nowMs;
          try { this.spawnOnKillWave(e, nowMs); } catch {}
          try { markDead(this.universe, this.mapId, e.uid, nowMs); } catch {}
          this.recordDeath({ uid: e.uid, type: e.type, x: Math.round(e.x), y: Math.round(e.y), killer: String(victim), cause: "boom", seq: e.seq || 0, at: nowMs });
          continue;
        }
      }
      // Agresseur provoque (encore valide). La riposte ZNA est gérée
      // directement dans applyHit + la branche `p?.safe` ci-dessous
      // (plus de rancune différée : le NPC visé réagit tout de suite).
      let attacker = null;
      if (e.pendingAggroBy) e.pendingAggroBy = null;
      if (e.aggroBy) {
        const p = this.players.get(e.aggroBy);
        const targetOutside = !!p && (p.x < 0 || p.x > this.world.w || p.y < 0 || p.y > this.world.h);
        // Une poursuite deja declenchee ne s'annule pas artificiellement au
        // passage de la frontiere. Elle cessera si la cible meurt, se cache,
        // atteint une ZNA ou revient hors des conditions normales d'aggro.
        if (targetOutside && this.validTarget(p)) {
          e.aggroUntil = nowMs + (Number(e.aggroHoldMs) || 3500);
          attacker = { id: e.aggroBy, x: p.x, y: p.y };
        } else if (nowMs < Number(e.aggroUntil || 0) && this.validTarget(p)) attacker = { id: e.aggroBy, x: p.x, y: p.y };
        else if (p?.safe) {
          // Riposte ZNA : seul le NPC visé garde sa poursuite (parité
          // solo). Tous les autres décrochent et se replient.
          if (this.retaliationOpen(e, e.aggroBy, nowMs)) {
            attacker = { id: e.aggroBy, x: p.x, y: p.y };
          } else {
            e.retreating = true;
            e.retreatUntil = nowMs + 3000;
            e.shieldRegenAt = nowMs + 5000;
            e.retreatFromX = p.x;
            e.retreatFromY = p.y;
            e.aggroBy = null;
            e.aggroUntil = 0;
          }
        } else if (nowMs >= Number(e.aggroUntil || 0)) {
          e.aggroBy = null;
          e.aggroUntil = 0;
        }
      }
      // Proximite : rayon du camp (passifs : seulement si provoques).
      // Chasseurs (raid) : traque map-wide type gate, pas de rayon.
      // Maps doublées (BL / 4-5) : portée x2 (acquisition comme poursuite).
      let close = null, closeD = e.hunter === true ? Infinity : (Number(e.aggroRange) || 700) * aggroRangeMultFor(this.mapId);
      if (!e.passive || attacker) {
        for (const [pid, p] of this.players) {
          if (!this.validTarget(p)) continue;
          const d = Math.hypot(p.x - e.x, p.y - e.y);
          if (d < closeD) { closeD = d; close = { id: pid, x: p.x, y: p.y }; }
        }
      }
      // Menace : Mindfire / Invoke / Protegit = tirage aléatoire toutes
      // les 3 s ; tous les autres = top dégâts à portée (+ hystérésis).
      // Ne s'applique qu'en SWITCH ; sinon le flux attacker / close garde
      // la main.
      let threat = null;
      try {
        threat = SHUFFLE_THREAT_TYPES.has(String(e.type || ""))
          ? this.shuffleThreatTarget(e, nowMs)
          : this.topThreatTarget(e, nowMs);
      } catch {}
      // Bots JPC : les NPC les aggro comme de vrais joueurs (proximité ;
      // passifs uniquement sur provocation ; jamais dans les zones sûres).
      // Priorité : damagers (joueur frais, puis bot qui tape), puis le plus
      // proche. Un joueur qui ne fait que passer ne vole pas le fight du bot.
      let jpcChase = null, jpcCloseD = Infinity, jpcProvoked = false;
      try {
        const jpcProvokedFresh = e.jpcAggroUid != null && nowMs < Number(e.jpcAggroUntil || 0);
        if (jpcProvokedFresh) {
          const t = this.entries.get(String(e.jpcAggroUid));
          if (t && t.jpc === true && t.hp > 0 && !this.inSafe(t.x, t.y)) {
            jpcChase = { id: t.uid, x: t.x, y: t.y, jpc: true };
            jpcProvoked = true;
          } else {
            e.jpcAggroUid = null;
            e.jpcAggroUntil = 0;
          }
        }
        if (!jpcChase && (!e.passive || attacker || jpcProvokedFresh)) {
          const range = (Number(e.aggroRange) || 700) * aggroRangeMultFor(this.mapId);
          let bd = range * range;
          for (const n of jpcAlive || []) {
            if (!n || !(n.hp > 0)) continue;
            if (this.inSafe(n.x, n.y)) continue;
            const dx = n.x - e.x, dy = n.y - e.y;
            const d2 = dx * dx + dy * dy;
            if (d2 < bd) { bd = d2; jpcCloseD = Math.sqrt(d2); jpcChase = { id: n.uid, x: n.x, y: n.y, jpc: true }; }
          }
          // Proximité pure (pas de provocation) : le plus proche gagne.
          if (jpcChase && !jpcProvoked && close && jpcCloseD > closeD) jpcChase = null;
        }
      } catch { jpcChase = null; jpcProvoked = false; }
      const taunter = nowMs < Number(e._drawFireUntil) ? this.players.get(String(e._drawFireBy)) : null;
      const taunted = this.validTarget(taunter) && Math.hypot(taunter.x - e.x, taunter.y - e.y) <= 600
        ? { id: String(e._drawFireBy), x: taunter.x, y: taunter.y } : null;
      // Bots JPC : jamais d'aggro spontanée (ni proximité, ni Draw Fire) —
      // uniquement la riposte aux dégâts (attacker) et la menace.
      // Dégât joueur récent (< 4 s) : priorité comme en solo (celui qui
      // tape). Sinon le bot qui farme garde son NPC même si un joueur
      // passe à côté sans tirer — comme entre deux vrais joueurs.
      let pdFresh = false;
      try {
        const h = Array.isArray(e.hitHist) ? e.hitHist : [];
        for (let i = h.length - 1; i >= 0; i--) {
          const c = h[i];
          if (!c || !String(c.id || "").startsWith("u_")) continue;
          pdFresh = nowMs - Number(c.at || 0) < 4000;
          break;
        }
      } catch {}
      let chase = null;
      if (e.jpc) {
        chase = threat || attacker;
      } else if (jpcChase && !pdFresh) {
        // Bot en train de farmer et aucun joueur ne tape : le bot garde sa
        // cible même si un joueur passe à côté (comme entre vrais joueurs).
        chase = taunted || threat || attacker || jpcChase;
      } else {
        chase = taunted || threat || attacker || jpcChase || close;
      }
      // [ UFONIT ] dominical : jamais de poursuite, que du wander.
      if (isSundayBossVariant(e.type)) chase = null;
      if (chase) e.retreating = false;
      if (threat && !isSundayBossVariant(e.type)) {
        e.aggroBy = threat.id;
        e.aggroUntil = nowMs + (Number(e.aggroHoldMs) || 3500);
      }
      e.chaseId = chase ? chase.id : null;
      // Desengage par une ZNA : le NPC s'eloigne et recharge seulement son
      // bouclier. Sa coque ne se regenere jamais lors de ce repli.
      // Mindfire / Invoke : aucune regeneration. Strokelight : bouclier
      // oui (ce bloc ne touche que lui), coque jamais.
      if (e.retreating && !chase) {
        if (nowMs >= Number(e.shieldRegenAt || 0) && !isNoShieldRegenBlBossType(e.type)) {
          e.sh = Math.min(e.shMax, e.sh + e.shMax * 0.10 * dt);
        }
        if (e.sh >= e.shMax && nowMs >= Math.max(Number(e.retreatUntil || 0), Number(e.shieldRegenAt || 0))) {
          e.retreating = false;
        }
      }
      // Nekran (Régénération) : sans dégât depuis `delay` s, le bouclier
      // remonte de `pct` par seconde (même en combat). Brouillé : rien.
      const nekroRegen = NPC_TYPES[e.type]?.nekroAbility?.regen || null;
      if (nekroRegen && e.hp > 0 && e.sh < e.shMax && !(nowMs < Number(e.jamUntil || 0))
        && nowMs - Number(e.lastHitAt || 0) >= Math.max(0, Number(nekroRegen.delay) || 4) * 1000) {
        e.sh = Math.min(e.shMax, e.sh + e.shMax * Math.max(0, Number(nekroRegen.pct) || 0.1) * dt);
      }
      // Les NPC peuvent aller partout sur la map, meme sur la base :
      // aucune repulsion / glissade autour des zones sures (c'etait ca
      // qui les faisait se stacker en haut / a gauche de la base).
      // La zone sure reste une protection d'aggro (validTarget), pas un mur.
      // Minion de Cubikon (maitre en vie) : ancre autour du Cubikon, jamais
      // de poursuite a travers la map. Les tirs ci-dessous restent actifs.
      const cubeMaster = e.masterUid ? this.entries.get(e.masterUid) : null;
      const cubeAnchored = !!e.masterUid && cubeMaster && cubeMaster.hp > 0
        && Number(cubeMaster.seq || 0) === Number(e.masterSeq || 0);
      if (!cubeAnchored && e.masterUid && !e.decaying) {
        // Maitre mort ou reincarne : le minion bascule en desagregation
        // (une seule fois : fuite 3 s puis errance + agro, perte continue).
        // Sans ce garde, le chase recalcule juste au-dessus serait efface
        // a chaque tick et le minion n'agroterait jamais.
        e.decaying = true;
        e.decayAge = Number(e.decayAge) || 0;
        e.decayPerSec = Math.max(1, Number(e.hpMax) || 1) * 0.05;
        e.masterKiller = e.masterKiller || (cubeMaster ? (cubeMaster.killer != null ? String(cubeMaster.killer) : null) : null);
        e.aggroBy = null;
        e.aggroUntil = 0;
        e.chaseId = null;
        const fleeAngle = Math.random() * TAU;
        const fleeSpeed = Math.max(650, Number(e.speed) || 650);
        e.fleeVx = Math.cos(fleeAngle) * fleeSpeed;
        e.fleeVy = Math.sin(fleeAngle) * fleeSpeed;
        e.angle = fleeAngle;
      }
      let mx = 0, my = 0, spd = 0;
      // Chasseurs (raid) : jamais de fuite, combat à mort comme en gate.
      // Ancres (Cubikon + boss BL) : jamais de fuite non plus.
      // JPC : fuite propre vers le portail (jpcMove), pas la fuite générique.
      // UFONIT et Hitac Givré : jamais de fuite sous 10 %.
      const fleeing = this.noFlee !== true && !e.jpc && !e.kamikaze && e.hunter !== true && !isAnchoredNpcType(e.type)
        && !isSundayBossVariant(e.type) && e.type !== HITAC_SNOW_TYPE && !e.roamOnly && e.hpMax > 0 && e.hp / e.hpMax < 0.10;
      if (!fleeing) e.fleeDirection = null;
      const from = attacker || close;
      // Bots JPC : logique faux-joueur (farm/fuite/repair/riposte). Les tirs
      // vers les joueurs restent génériques ci-dessous (playerHits).
      if (e.jpc) {
        const mv = this.jpcMove(e, chase, dt, nowMs);
        if (mv.dead) continue;
        mx = Number(mv.mx) || 0; my = Number(mv.my) || 0; spd = Math.max(0, Number(mv.spd) || 0);
      } else if (cubeAnchored && e.escortOffset) {
        mx = 0; my = 0; spd = 0;
      } else if (e.roamOnly && e.patrol) {
        // Ligne droite vers le portail visé ; turnDist px avant d'y arriver,
        // cap sur le portail suivant, virage limité à turnRate rad/s.
        const p = e.patrol, route = p.route;
        let t = route[p.idx] || route[0];
        if (Math.hypot(t.x - e.x, t.y - e.y) < (Number(p.turnDist) || 800)) {
          p.idx = (p.idx + (p.dir || 1) + route.length) % route.length;
          t = route[p.idx];
        }
        const want = Math.atan2(t.y - e.y, t.x - e.x);
        if (!Number.isFinite(p.heading)) p.heading = want;
        const diff = ((want - p.heading) % TAU + TAU * 1.5) % TAU - Math.PI;
        const maxTurn = (Number(p.turnRate) || 0.5) * dt;
        p.heading += clamp(diff, -maxTurn, maxTurn);
        mx = Math.cos(p.heading); my = Math.sin(p.heading); spd = Number(p.speed) > 0 ? Number(p.speed) : e.speed * 0.55;
        e.angle = p.heading;
      } else if (e.roamOnly) {
        if (e.tx == null || Math.hypot(e.tx - e.x, e.ty - e.y) < 100) {
          this.roamPoint(e);
        }
        const dx = e.tx - e.x, dy = e.ty - e.y;
        const d = Math.hypot(dx, dy) || 1;
        mx = dx / d; my = dy / d; spd = e.speed * 0.55;
        if (spd > 0) e.angle = Math.atan2(dy, dx);
      } else if (cubeAnchored) {
        const patrol = protegitPatrol(e, cubeMaster, this.world, dt, Math.random, minionMasterSpec(cubeMaster.type)?.patrol);
        mx = patrol.x; my = patrol.y; spd = e.speed * patrol.speed;
        e.angle = chase ? Math.atan2(chase.y - e.y, chase.x - e.x) : Math.atan2(my, mx);
      } else if (fleeing) {
        const dir = npcFleeDirection(e, this.world);
        mx = dir.x; my = dir.y; spd = e.speed * 0.85;
        e.angle = chase ? Math.atan2(chase.y - e.y, chase.x - e.x) : Math.atan2(my, mx);
      } else if (chase) {
        const dx = chase.x - e.x, dy = chase.y - e.y;
        const d = Math.hypot(dx, dy) || 1;
        e.angle = Math.atan2(dy, dx);
        // Famille des lames : fonce puis s'arrête bout des lames sur la cible.
        const bladeSpinCfg = NPC_TYPES[e.type]?.bladeSpin;
        const bladeStick = bladeSpinCfg ? bladeStickDist(bladeSpinCfg, dx, dy) : null;
        if (bladeStick != null) {
          if (d > bladeStick) {
            mx = dx / d; my = dy / d;
            spd = Math.min(e.speed, (d - bladeStick) / Math.max(0.001, dt));
          }
        } else if (e.kamikaze || d > 320) {
          mx = dx / d; my = dy / d; spd = e.speed * (e.kamikaze ? 1 : 0.7);
        } else {
          e.orbitT -= dt;
          if (e.orbitT <= 0) { e.orbitDir = -(e.orbitDir || 1); e.orbitT = 2 + Math.random() * 4; }
          const s = e.orbitDir || 1;
          mx = (-dy / d) * s; my = (dx / d) * s; spd = e.speed * 0.5;
        }
      } else if (e.retreating) {
        const dx = e.x - Number(e.retreatFromX || 0), dy = e.y - Number(e.retreatFromY || 0);
        const d = Math.hypot(dx, dy) || 1;
        mx = dx / d; my = dy / d; spd = e.speed * 0.75;
        e.angle = Math.atan2(dy, dx);
      } else {
        if (e.tx == null || Math.hypot(e.tx - e.x, e.ty - e.y) < 100) {
          // Derive libre sur toute la map, base incluse (QZ : jamais vers
          // un mur, voir roamPoint).
          this.roamPoint(e);
        }
        const dx = e.tx - e.x, dy = e.ty - e.y;
        const d = Math.hypot(dx, dy) || 1;
        mx = dx / d; my = dy / d; spd = e.speed * 0.55;
        if (spd > 0) e.angle = Math.atan2(dy, dx);
      }
      const outsideMap = e.x < 80 || e.x > this.world.w - 80 || e.y < 80 || e.y > this.world.h - 80;
      // Sans cible, un NPC deja sorti ne continue jamais son roaming dans la
      // radiation : il rejoint d'abord le point interieur le plus proche.
      if (!chase && outsideMap) {
        const tx = clamp(e.x, 80, this.world.w - 80);
        const ty = clamp(e.y, 80, this.world.h - 80);
        const dx = tx - e.x, dy = ty - e.y;
        const d = Math.hypot(dx, dy) || 1;
        mx = dx / d; my = dy / d; spd = e.speed * 0.7;
        e.angle = Math.atan2(dy, dx);
        e.tx = null; e.ty = null;
      }
      if (frozen || e.stationary) spd = 0;
      else spd *= slowMult;
      // Ice Meteoroid : ne bouge plus tant qu'il est attaqué (lui ou ses
      // Icy, dernier coup < 15 s), ses Icy patrouillent autour de lui.
      if (isHoldingMinionMaster(e, nowMs)) spd = 0;
      const radiationTravel = (!!chase && !e.roamOnly) || outsideMap;
      const minBound = radiationTravel ? 80 - RADIATION_CHASE_MARGIN : 80;
      const maxBoundX = radiationTravel ? this.world.w - 80 + RADIATION_CHASE_MARGIN : this.world.w - 80;
      const maxBoundY = radiationTravel ? this.world.h - 80 + RADIATION_CHASE_MARGIN : this.world.h - 80;
      if (e.jpc) { e.vx = mx * spd; e.vy = my * spd; }
      const preX = e.x, preY = e.y;
      e.x = clamp(e.x + mx * spd * dt, minBound, maxBoundX);
      e.y = clamp(e.y + my * spd * dt, minBound, maxBoundY);
      if (this.npcWallBlock) this.wallSlide(e, preX, preY);

      // Famille des lames : chaque lame qui passe sur une cible à portée
      // (bout des lames + slack) inflige bulletDmg ; blades × spin passages par
      // seconde. Gelée : plus de dégâts. Bots JPC : dégâts directs.
      const bladeCfg = !e.jpc ? NPC_TYPES[e.type]?.bladeSpin || null : null;
      if (bladeCfg && !frozen) {
        e.bladeAcc = (Number(e.bladeAcc) || 0) + dt * Math.max(0, Number(bladeCfg.blades) || 0) * Math.max(0, Number(bladeCfg.spin) || 0);
        const passes = Math.min(8, Math.floor(e.bladeAcc));
        e.bladeAcc -= Math.floor(e.bladeAcc);
        if (passes > 0) {
          for (const [pid, p] of this.players) {
            if (!p || p.dead) continue;
            if (!this.validTarget(p) && !this.retaliationOpen(e, pid, nowMs)) continue;
            const pdx = Number(p.x) - e.x, pdy = Number(p.y) - e.y;
            if (Math.hypot(pdx, pdy) > bladeHitDist(bladeCfg, pdx, pdy)) continue;
            for (let k = 0; k < passes; k++) {
              this.playerHits.push({ playerId: String(pid), npcUid: e.uid, damage: npcShotDamage(e), kind: "blade" });
            }
          }
          for (const n of jpcAlive || []) {
            if (!n || !(n.hp > 0) || this.inSafe(n.x, n.y)) continue;
            if (nowMs < Number(n.jpcIshUntil || 0)) continue;
            try { if (this.jpcSheltered(n, nowMs)) continue; } catch {}
            if (Math.hypot(n.x - e.x, n.y - e.y) > bladeHitDist(bladeCfg, n.x - e.x, n.y - e.y)) continue;
            try {
              const damage = npcShotDamage(e) * passes;
              damageEnemyLayers(n, damage, { shieldPenetration: 0, shieldSpread: 0.8,
                variance: 0, critChance: 0, critMultiplier: 1, random: Math.random });
              n.lastHitAt = nowMs;
              const key = `${n.uid}|${e.uid}`;
              this.feed.set(key, { uid: n.uid, by: e.uid, total: Math.round((this.feed.get(key)?.total || 0) + damage) });
            } catch {}
            if (!(n.hp > 0)) { try { this.jpcKillBot(n, nowMs); } catch {} }
          }
        }
      }

      // Tirs NPC autoritaires. Le client conserve les projectiles visuels,
      // mais seul cet impact serveur retire effectivement PV/bouclier.
      // Riposte ZNA : le NPC visé peut toucher son agresseur protégé
      // (parité solo). Tout autre tir sur joueur protégé reste interdit.
      e.shootCd = Math.max(0, Number(e.shootCd || 0) - dt);
      // Tirs vers un bot JPC : dégâts directs + visuels rouges (shotFx).
      // Parité solo (enemyShootAtJpc) : cadence, portée, passifs, ISH.
      // Frostfather : jamais de laser, son canon (plus bas) vise aussi les JPC.
      if (!e.jpc && !NPC_TYPES[e.type]?.frostfatherCannon && chase && chase.jpc === true && !frozen
        && !(nowMs < Number(e._redirectSilenceUntil || 0))
        && e.canShoot !== false && e.shootRate > 0) {
        const tj = this.entries.get(String(chase.id));
        if (tj && tj.jpc === true && tj.hp > 0 && !this.inSafe(tj.x, tj.y)) {
          const jd = Math.hypot(tj.x - e.x, tj.y - e.y);
          if (jd <= Number(e.shootRange || 0) && e.shootCd <= 0) {
            e.shootCd = e.jpc ? JPC_LASER.interval : (1 / Math.max(0.001, e.shootRate)) * (0.85 + Math.random() * 0.3);
            if (!(nowMs < Number(tj.jpcIshUntil || 0))) {
              const damage = npcShotDamage(e);
              try {
                damageEnemyLayers(tj, damage, { shieldPenetration: 0.15, shieldSpread: 0.8,
                  variance: 0.05, critChance: 0.05, critMultiplier: 1.5, random: Math.random });
                // Dernier dégât subi : bloque la regen façon joueur (10 s).
                tj.lastHitAt = nowMs;
                // Chiffres façon vrai joueur locké : feed dégâts (affichés sur
                // la cible verrouillée, comme les dégâts alliés).
                try {
                  const key = `${tj.uid}|${e.uid}`;
                  this.feed.set(key, { uid: tj.uid, by: e.uid, total: Math.round((this.feed.get(key)?.total || 0) + damage) });
                } catch {}
              } catch {}
              if (!(tj.hp > 0)) { try { this.jpcKillBot(tj, nowMs); } catch {} }
              else { try { this.pushNpcShotFx(e.x, e.y, tj.x, tj.y, e.uid, "x1", 1, true, tj.uid); } catch {} }
            }
          }
        }
      }
      // Aptitude JAMX Creed à la place du tir (Hitac Givré) : toutes les
      // `interval` s, tous les joueurs à portée prennent `damage` dégâts, le
      // halo de brouillage et sont décamouflés (aptitudes / techs intactes).
      const creedCfg = NPC_TYPES[e.type]?.creedPulse;
      if (creedCfg) {
        e.creedCd = Math.max(0, Number(e.creedCd || 0) - dt);
        if (!frozen && e.creedCd <= 0 && !(nowMs < Number(e.jamUntil || 0))) {
          const radius = Math.max(1, Number(creedCfg.radius) || 1000);
          const victims = [];
          for (const [pid, p] of this.players) {
            if (!p || p.dead || p.safe || nowMs < Number(p.untargetableUntil || 0)) continue;
            if (Math.hypot(Number(p.x) - e.x, Number(p.y) - e.y) > radius) continue;
            victims.push(String(pid));
          }
          if (victims.length) {
            e.creedCd = Math.max(0.5, Number(creedCfg.interval) || 5);
            const durMs = Math.max(0, Number(creedCfg.duration) || 6) * 1000;
            for (const pid of victims) {
              this.playerHits.push({ playerId: pid, npcUid: e.uid, damage: Math.max(0, Number(creedCfg.damage) || 0), kind: "creed" });
              this.playerJams.push({ playerId: pid, npcUid: e.uid, durMs });
            }
            if (this.creedFx.length > 16) this.creedFx.shift();
            this.creedFx.push({ uid: e.uid, x: Math.round(e.x), y: Math.round(e.y), radius, durMs });
          }
        }
      }
      // Roquette DCR-250 invisible (Hitac Givré) : toutes les `interval` s,
      // un joueur au hasard à portée est ralenti comme par une vraie DCR-250.
      const dcrCfg = NPC_TYPES[e.type]?.dcrRocket;
      if (dcrCfg) {
        e.dcrCd = Math.max(0, Number(e.dcrCd || 0) - dt);
        if (!frozen && e.dcrCd <= 0 && !(nowMs < Number(e.jamUntil || 0))) {
          const range = Math.max(1, Number(dcrCfg.range) || 750);
          const pool = [];
          for (const [pid, p] of this.players) {
            if (!p || p.dead || p.safe || nowMs < Number(p.untargetableUntil || 0)) continue;
            if (Math.hypot(Number(p.x) - e.x, Number(p.y) - e.y) > range) continue;
            pool.push(String(pid));
          }
          if (pool.length) {
            e.dcrCd = Math.max(0.5, Number(dcrCfg.interval) || 3);
            this.playerSlows.push({ playerId: pool[Math.floor(Math.random() * pool.length)], npcUid: e.uid,
              slowPct: Math.max(0, Math.min(95, Number(dcrCfg.slowPct) || 30)),
              durMs: Math.max(0, Number(dcrCfg.duration) || 5) * 1000 });
          }
        }
      }
      // Creed « visuel » (Hitac Givré) : toutes les `interval` s, même halo
      // blanc que le JAMX Creed mais sans brouillage ni décamouflage, juste
      // `damage` dégâts à chaque joueur à portée.
      const blastCfg = NPC_TYPES[e.type]?.creedBlast;
      if (blastCfg) {
        e.blastCd = Math.max(0, Number(e.blastCd || 0) - dt);
        if (!frozen && e.blastCd <= 0 && !(nowMs < Number(e.jamUntil || 0))) {
          const radius = Math.max(1, Number(blastCfg.radius) || 750);
          const victims = [];
          for (const [pid, p] of this.players) {
            if (!p || p.dead || p.safe || nowMs < Number(p.untargetableUntil || 0)) continue;
            if (Math.hypot(Number(p.x) - e.x, Number(p.y) - e.y) > radius) continue;
            victims.push(String(pid));
          }
          if (victims.length) {
            e.blastCd = Math.max(0.5, Number(blastCfg.interval) || 3);
            for (const pid of victims) {
              this.playerHits.push({ playerId: pid, npcUid: e.uid, damage: Math.max(0, Number(blastCfg.damage) || 0), kind: "creed" });
            }
            if (this.creedFx.length > 16) this.creedFx.shift();
            this.creedFx.push({ uid: e.uid, x: Math.round(e.x), y: Math.round(e.y), radius, durMs: 0, soft: true });
          }
        }
      }
      // Hiver Éternel : le Frostfather tire son canon à particules électrique
      // 1×/s sur un joueur tiré au hasard à portée (900 max, même s'il le
      // tape de plus loin), qu'il soit attaqué ou non. Remplace ses tirs normaux.
      const ffCannon = NPC_TYPES[e.type]?.frostfatherCannon || null;
      if (ffCannon) {
        e.ffCannonCd = Math.max(0, Number(e.ffCannonCd || 0) - dt);
        if (!frozen && e.ffCannonCd <= 0 && !(nowMs < Number(e._redirectSilenceUntil || 0))) {
          const range = Math.max(1, Number(ffCannon.range) || 900);
          const pool = [];
          for (const [pid, p] of this.players) {
            if (!p || p.dead) continue;
            const d = Math.hypot(Number(p.x) - e.x, Number(p.y) - e.y);
            if (d > range) continue;
            // À l'abri (portail / base) : jamais visé par le canon, même
            // pendant le délai de 5 s de la ZNA, sauf s'il tape lui-même
            // le Frostfather (impact de moins de 5 s).
            const hittingMe = String(e.lastHitBy || "") === String(pid) && nowMs - Number(e.lastHitAt || 0) <= 5000;
            if (p.shelter === true && !hittingMe) continue;
            const ok = this.validTarget(p) || this.retaliationOpen(e, pid, nowMs);
            if (ok) pool.push({ id: String(pid), x: Number(p.x) || 0, y: Number(p.y) || 0 });
          }
          // Bots JPC (faux joueurs) : mêmes règles que les joueurs (à portée
          // ou qui le tapent, jamais à l'abri). Jamais les autres NPC.
          for (const tj of this.entries.values()) {
            if (!tj || tj.jpc !== true || !(tj.hp > 0)) continue;
            if (this.inSafe(tj.x, tj.y)) continue;
            try { if (this.jpcSheltered(tj, nowMs)) continue; } catch {}
            const d = Math.hypot(Number(tj.x) - e.x, Number(tj.y) - e.y);
            if (d <= range) pool.push({ id: String(tj.uid), x: Number(tj.x) || 0, y: Number(tj.y) || 0, jpc: true });
          }
          if (pool.length) {
            const t = pool[(Math.random() * pool.length) | 0];
            e.ffCannonCd = Math.max(0.25, Number(ffCannon.every) || 1);
            if (t.jpc === true) {
              // Dégâts directs sur le bot (parité tirs NPC -> JPC), ISH respectée.
              const tj = this.entries.get(t.id);
              if (tj && tj.hp > 0 && !(nowMs < Number(tj.jpcIshUntil || 0))) {
                const damage = npcShotDamage(e);
                try {
                  damageEnemyLayers(tj, damage, { shieldPenetration: 0.15, shieldSpread: 0.8,
                    variance: 0.05, critChance: 0, critMultiplier: 1, random: Math.random });
                  tj.lastHitAt = nowMs;
                  const key = `${tj.uid}|${e.uid}`;
                  this.feed.set(key, { uid: tj.uid, by: e.uid, total: Math.round((this.feed.get(key)?.total || 0) + damage) });
                } catch {}
                if (!(tj.hp > 0)) { try { this.jpcKillBot(tj, nowMs); } catch {} }
              }
            } else {
              this.playerHits.push({ playerId: t.id, npcUid: e.uid, damage: npcShotDamage(e), kind: "ffcannon" });
            }
            try {
              if (this.shotFx.length > 48) this.shotFx.shift();
              this.shotFx.push({ by: String(e.uid || ""), x: Math.round(e.x), y: Math.round(e.y),
                tx: Math.round(t.x), ty: Math.round(t.y), key: "ffcannon", n: 1, npc: true,
                tuid: t.id, miss: false, npcType: String(e.type || "") });
            } catch {}
          } else {
            e.ffCannonCd = 0.25;
          }
        }
      }
      // Boss QZ : garde la cible de son dernier tir entre deux tirs, et en
      // choisit une nouvelle (la plus loin) à chaque tir.
      if (e.qzBoss === true && !frozen) {
        let keep = null;
        if (e.qzLastShotId != null && e.shootCd > 0) {
          const lp = this.players.get(String(e.qzLastShotId));
          if (lp && !lp.dead && (this.validTarget(lp) || this.retaliationOpen(e, e.qzLastShotId, nowMs))
            && Math.hypot(Number(lp.x) - e.x, Number(lp.y) - e.y) <= this.qzBossRange(e)) {
            keep = { id: String(e.qzLastShotId), x: lp.x, y: lp.y };
          }
        }
        const qzChase = keep || this.qzBossFarTarget(e, nowMs);
        if (qzChase) { chase = qzChase; e.chaseId = qzChase.id; }
      }
      // GG Hades : au moment du tir, la cible est tirée au sort parmi les
      // joueurs à portée (la poursuite, elle, ne change pas).
      const hadesEmp = !frozen && this.isHadesEmperor(e);
      if (hadesEmp && e.shootCd <= 0) {
        const pick = this.hadesEmperorShotTarget(e, nowMs);
        if (pick) chase = pick;
      }
      const chasePlayer = chase ? this.players.get(String(chase.id)) : null;
      const chaseTargetOk = this.validTarget(chasePlayer) || this.retaliationOpen(e, chase ? chase.id : null, nowMs);
      // shootWithCreed (Hitac Givré) : tire aussi en plus de ses aptitudes.
      const creedBlocksShot = (creedCfg || blastCfg) && NPC_TYPES[e.type]?.shootWithCreed !== true;
      if (!ffCannon && !creedBlocksShot && !frozen && !(nowMs < Number(e._redirectSilenceUntil || 0)) && e.canShoot !== false && e.shootRate > 0 && chase && chaseTargetOk
        && (!e.jpc || nowMs >= Number(e.jpcIshUntil || 0))) {
        const distance = Math.hypot(chase.x - e.x, chase.y - e.y);
        const shotRange = e.qzBoss === true ? this.qzBossRange(e) : e.shootRange;
        if (distance <= shotRange && e.shootCd <= 0) {
          if (e.qzBoss === true) e.qzLastShotId = String(chase.id);
          // Boss QZ : cadence fixe, 1 tir toutes les 2 s pile.
          if (e.qzBoss === true) e.shootCd = QZ_BOSS_SHOT_INTERVAL_S;
          else if (hadesEmp) e.shootCd = HADES_EMPEROR_SHOT_INTERVAL_S;
          else e.shootCd = e.jpc ? JPC_LASER.interval : (1 / Math.max(0.001, e.shootRate)) * (0.85 + Math.random() * 0.3);
          if (e.jpc) this.jpcStartVolley(e, chase.id, true, nowMs, nowMs < Number(e.jpcX6Until || 0) ? "x6" : "x4");
          // Famille Nekr* (tir chargé) : dégâts à l'arrivée des sphères.
          const nekroCfg = !e.jpc ? NPC_TYPES[e.type]?.nekroShot || null : null;
          // Nekra Matriarche (Salve) : un tir sur `every`, chaque canon porte
          // des dégâts, chacun sur une cible différente si possible.
          const salveCfg = nekroCfg ? NPC_TYPES[e.type]?.nekroAbility?.salve || null : null;
          let salveExtra = 0;
          if (salveCfg) {
            e.nekroShotN = (Number(e.nekroShotN) || 0) + 1;
            if (e.nekroShotN % Math.max(2, Number(salveCfg.every) || 3) === 0) {
              salveExtra = Math.max(1, Number(salveCfg.orbs) || 2) - 1;
              e.nekroSalveUntil = nowMs + Math.max(0, Number(nekroCfg.charge) || 0.5) * 1000 + 400;
            }
          }
          for (let extra = 0; extra < salveExtra; extra++) {
            if (Math.random() < Math.min(1, Number(NPC_TYPES[e.type]?.missChance ?? 0.15) || 0)) continue;
            const other = this.nekroSalveTarget(e, chase.id, nowMs) || chase;
            const otherD = Math.hypot(other.x - e.x, other.y - e.y);
            this.queueNekroHit(e, { playerId: String(other.id), npcUid: e.uid, damage: npcShotDamage(e), kind: "laser" }, otherD, nowMs);
          }
          for (let shot = 0; shot < e.burst; shot++) {
            const accuracyPenalty = Math.max(nowMs < Number(e._ddolUntil || 0) ? DDOL_ACCURACY_PENALTY : 0,
              nowMs < Number(e.accuracyUntil || 0) ? Number(e.accuracyPenaltyPct) || 0 : 0);
            // Maladresse JPC (15 % en 1-8/BL, 30 % en 1-1) par-dessus les 15 % de base.
            const missBase = e.jpc ? jpcMissChance(e.jpcSkill) : (Number(NPC_TYPES[e.type]?.missChance ?? 0.15) || 0);
            // Boss QZ : jamais de MISS (ni malus de précision).
            // Nekrodon (Mortier) : jamais de MISS non plus (l'esquive = sortir de la zone).
            if (e.qzBoss !== true && !(NPC_TYPES[e.type]?.nekroAbility?.mortar > 0)
              && Math.random() < Math.min(1, missBase + accuracyPenalty / 100)) continue;
            // Riposte JPC : x2 en 1-1 … x4 en 1-8/BL (×1.5 en salve x6),
            // PLUS les dégâts des drones comme un vrai joueur équipé.
            // Les NPC gardent leurs dégâts natifs.
            const jpcMult = e.jpc
              ? jpcRiposteMultForSkill(e.jpcSkill) * (nowMs < Number(e.jpcX6Until || 0) ? 1.5 : 1) * jpcDroneDmgFactor(e)
              : 1;
            const damage = e.jpc
              ? Math.max(1, Math.round(e.bulletDmg * jpcMult * (0.95 + Math.random() * 0.1)))
              : npcShotDamage(e);
            const npcHit = { playerId: String(chase.id), npcUid: e.uid, damage, kind: e.qzBoss === true ? "qzboss" : "laser" };
            if (nekroCfg) this.queueNekroHit(e, npcHit, distance, nowMs);
            else this.playerHits.push(npcHit);
            if (e.jpc) e.jpcAttackAt = nowMs; // tirer retire la protection ZNA
          }
          // Boss QZ : le tir est diffusé à toute la room (même cible, même
          // instant sur tous les écrans ; les clients ne tirent plus seuls).
          if (e.qzBoss === true) this.pushQzBossShotFx(e, chase);
          // Emperor Hades : même diffusion (cible tirée au sort, tous les
          // écrans voient le tir partir vers le même joueur au même instant).
          if (hadesEmp) this.pushQzBossShotFx(e, chase);
          // Roquette standard toutes les secondes en riposte, comme les
          // vrais joueurs.
          if (e.jpc && chasePlayer && nowMs >= Number(e.jpcRocketAt || 0)) {
            e.jpcRocketAt = nowMs + 1000;
            this.jpcFireRocket(e, chase, true, nowMs);
          }
          // Pirates de la LoW (Group Gate FAQ) : missiles en plus des lasers,
          // mêmes dégâts que leurs lasers, toutes les `interval` s.
          const rocketCfg = !e.jpc ? NPC_TYPES[e.type]?.pirateRockets : null;
          if (rocketCfg && chasePlayer && nowMs >= Number(e.pirateRocketAt || 0)) {
            e.pirateRocketAt = nowMs + Math.max(1, Number(rocketCfg.interval) || 5) * 1000;
            const missed = Math.random() < (Number(NPC_TYPES[e.type]?.missChance ?? 0.15) || 0);
            if (!missed) this.playerHits.push({ playerId: String(chase.id), npcUid: e.uid, damage: npcShotDamage(e), kind: "rocket" });
            try { this.jpcPushRocketFx(e, chase, String(rocketCfg.kind || "r310"), missed); } catch {}
          }
        }
      }
    }
    for (const e of this.entries.values()) {
      if (e.jpc && e.hp > 0) this.jpcTickVisuals(e, nowMs);
    }
    // 2bis) Séparation (parité gate/Low) sur toutes les maps : les NPC
    // vivants ne peuvent plus se superposer. L'index spatial limite le coût
    // aux voisins immédiats au lieu de comparer toute la map en O(n²).
    try {
      const activeList = [];
      for (const e of this.entries.values()) {
        if (e && e.hp > 0) activeList.push(e);
      }
      this.separationIndex.forEachPair(activeList, (a, b, i, j) => {
        // Ancre impliquée : traversée libre, aucune séparation.
        if (a.jpc || b.jpc || isAnchoredNpcType(a.type) || isAnchoredNpcType(b.type)) return;
        // Relais de la Low : fixes, jamais poussés.
        if (a.anchored === true || b.anchored === true || a.dormant === true || b.dormant === true) return;
        // Attaquants du convoi : traversée libre entre eux.
        if (a.convoyAttacker === true || b.convoyAttacker === true) return;
        if (isHoldingMinionMaster(a, nowMs) || isHoldingMinionMaster(b, nowMs)) return;
        // Escorte en formation : ni elle ni son maître ne se repoussent.
        if (a.escortOffset || b.escortOffset || a.escortMaster || b.escortMaster) return;
        let dx = b.x - a.x, dy = b.y - a.y;
        const minimum = (Number(a.r) || 18) + (Number(b.r) || 18) + 6;
        let squared = dx * dx + dy * dy;
        if (squared >= minimum * minimum) return;
        // Deux centres strictement identiques n'ont aucune direction de
        // répulsion : leur donner un axe stable évite un stack permanent.
        if (squared <= 0.0001) {
          const angle = ((i + 1) * 2.399963 + (j + 1) * 0.754877) % TAU;
          dx = Math.cos(angle) * 0.01;
          dy = Math.sin(angle) * 0.01;
          squared = dx * dx + dy * dy;
        }
        const distance = Math.sqrt(squared);
        const nx = dx / distance, ny = dy / distance;
        const overlap = minimum - distance;
        const push = Math.min(220, overlap * 28) * dt;
        const side = Math.min(220, overlap * 12) * (((i + j) % 2 === 0) ? 1 : -1) * dt;
        const tx = -ny, ty = nx;
        const aRadiation = !!a.chaseId || a.x < 80 || a.x > this.world.w - 80 || a.y < 80 || a.y > this.world.h - 80;
        const bRadiation = !!b.chaseId || b.x < 80 || b.x > this.world.w - 80 || b.y < 80 || b.y > this.world.h - 80;
        const aMin = aRadiation ? 80 - RADIATION_CHASE_MARGIN : 80;
        const bMin = bRadiation ? 80 - RADIATION_CHASE_MARGIN : 80;
        const aOx = a.x, aOy = a.y, bOx = b.x, bOy = b.y;
        a.x = clamp(a.x + (-nx * push + tx * side), aMin, aRadiation ? this.world.w - 80 + RADIATION_CHASE_MARGIN : this.world.w - 80);
        a.y = clamp(a.y + (-ny * push + ty * side), aMin, aRadiation ? this.world.h - 80 + RADIATION_CHASE_MARGIN : this.world.h - 80);
        b.x = clamp(b.x + (nx * push - tx * side), bMin, bRadiation ? this.world.w - 80 + RADIATION_CHASE_MARGIN : this.world.w - 80);
        b.y = clamp(b.y + (ny * push - ty * side), bMin, bRadiation ? this.world.h - 80 + RADIATION_CHASE_MARGIN : this.world.h - 80);
        if (this.npcWallBlock) { this.wallSlide(a, aOx, aOy); this.wallSlide(b, bOx, bOy); }
      });
    } catch {}
    // 2ter) Escorte en formation : chaque minion recollé à son décalage
    // autour de son maître vivant (même incarnation).
    for (const e of this.entries.values()) {
      if (!e || !e.escortOffset || !(e.hp > 0) || e.decaying) continue;
      const m = this.entries.get(e.masterUid);
      if (!m || !(m.hp > 0) || Number(m.seq || 0) !== Number(e.masterSeq || 0)) continue;
      m.escortMaster = true;
      e.x = m.x + e.escortOffset.dx;
      e.y = m.y + e.escortOffset.dy;
    }
  }

  snapshot() {
    const nowMs = Date.now();
    this.deaths = this.deaths.filter((d) => nowMs - Number(d.at || 0) < 2500);
    // Feed degats du tick (plafonne), puis vide.
    const dmg = [];
    try {
      for (const f of this.feed.values()) {
        if (f && f.total > 0 && dmg.length < 24) dmg.push({ uid: f.uid, by: f.by, total: Math.round(f.total), ...(f.crit ? { crit: true } : null) });
      }
    } catch {}
    this.feed.clear();
    // Feed réparation JPC du tick (plafonné), puis vide. Chiffres +x façon
    // vrai joueur, affichés sur le bot locké uniquement.
    const heal = [];
    try {
      for (const f of this.healFeed.values()) {
        if (f && (Number(f.hp) > 0 || Number(f.sh) > 0) && heal.length < 24) {
          heal.push({ uid: f.uid, hp: Math.round(Number(f.hp) || 0), sh: Math.round(Number(f.sh) || 0) });
        }
      }
    } catch {}
    this.healFeed.clear();
    // Le verrou JPC suit les impacts réels, comme celui d'un joueur.
    const list = [];
    for (const e of this.entries.values()) {
      if (e.hp > 0) {
        // Cible partagee : la poursuite en cours si elle est encore valide
        // (tous les ecrans voient le NPC tirer le meme joueur). Inclut la
        // riposte ZNA (sinon dégâts invisibles sur le joueur protégé).
        // Sans closure allouee par entree (pression GC a 20 Hz).
        let aggroId = null;
        if (e.chaseId === WINTER_CONVOY_ID && e.convoyAttacker === true) {
          aggroId = WINTER_CONVOY_ID;
        } else if (e.chaseId) {
          const ap = this.players.get(e.chaseId);
          if (this.validTarget(ap)) aggroId = e.chaseId;
          else if (this.retaliationOpen(e, e.chaseId, nowMs)) aggroId = e.chaseId;
        }
        list.push({
          uid: e.uid, type: e.type,
          x: Math.round(e.x), y: Math.round(e.y),
          angle: Math.round(e.angle * 100) / 100,
          hp: Math.max(1, Math.round(e.hp)), sh: Math.max(0, Math.round(e.sh)),
          hpMax: e.hpMax, shMax: e.shMax, alive: true, seq: e.seq || 0,
          slowPct: nowMs < Number(e.slowUntil || 0) ? Number(e.slowPct) || 0 : 0,
          slowT: Math.max(0, (Number(e.slowUntil) || 0) - nowMs) / 1000,
          sprT: Math.max(0, (Number(e._sprUntil) - nowMs) / 1000 || 0),
          jamT: Math.max(0, (Number(e.jamUntil) || 0) - nowMs) / 1000,
          freezeT: Math.max(0, (Number(e.freezeUntil) || 0) - nowMs) / 1000,
          aggro: aggroId,
          // Lock premier attaquant (visuel rouge / gris) : id du détenteur.
          lock: e.lockBy != null ? String(e.lockBy) : null,
          // Proie farmée par un JPC (visuel gris comme un vrai joueur) : uid
          // du bot, null sinon (le client retombe sur rouge / libre).
          jpcBy: e.jpc !== true && this.jpcPreyClaimed(e.uid) ? String(e.lockBy) : null,
          // Bots JPC natifs : présentation faux-joueur pour tous les écrans
          // (pseudo, drones, formation, bulle ISH).
          ...(e.jpc === true ? {
            jpc: 1,
            jpSafe: this.jpcSheltered(e, nowMs),
            jpVx: Number(e.vx) || 0, jpVy: Number(e.vy) || 0, jpSpeed: e.speed,
            jpMode: e.jpcMode,
            jpPseudo: String(e.jpcPseudo || "JPC"),
            jpDrones: Number(e.jpcDrones?.count) || 0,
            jpForm: String(e.jpcDrones?.formation || "standard"),
            jpLvl: Math.max(1, Math.min(6, Number(e.jpcDrones?.level) || 1)),
            jpDes: (Array.isArray(e.jpcDrones?.designs) ? e.jpcDrones.designs : []).slice(0, 12).map(String),
            jpIsh: nowMs < Number(e.jpcIshUntil || 0) ? 1 : 0,
          } : null),
          // Bulle ISH permanente (Hitac Givré protégé par ses minions).
          npcIsh: e.escortShieldOn === true || (e.raidShieldOn === true && e.raidNoIsh !== true) ? 1 : 0,
          ...(e.lowDisc === true ? { lowDisc: 1 } : null),
          // Animation d'ouverture du Cubikon : phase + temps restant pour
          // que tous les ecrans jouent l'ouverture en meme temps.
          cube: (e.type === "npc_Cubikon" && e.cube && e.cube.phase) ? String(e.cube.phase) : null,
          cubeT: (e.type === "npc_Cubikon" && e.cube && e.cube.phase)
            ? Math.max(0, (Number(e.cube.until) || 0) - nowMs) / 1000 : 0,
          // Ice Meteoroid attaqué : immobile. Le client coupe sa vitesse
          // estimée tout de suite (sinon il glisse encore sur l'ancienne).
          ...(isHoldingMinionMaster(e, nowMs) ? { hold: 1 } : null),
          // Nekra Matriarche : salve en cours (tous les écrans la dessinent).
          ...(nowMs < Number(e.nekroSalveUntil || 0) ? { nkS: 1 } : null),
        });
      } else if (e.killer != null) {
        list.push({ uid: e.uid, type: e.type, alive: false, killer: e.killer, cause: e.cause || "gun", seq: e.seq || 0 });
      }
    }
    // Retraits sans mort (despawn de vague) : le client purge sur-le-champ,
    // sans explosion ni delai. Le WS etant fiable, on vide apres envoi.
    const gone = this.recentGone.slice(-200);
    this.recentGone.length = 0;
    return { list, deaths: this.deaths.slice(), dmg, heal, gone };
  }

  // État léger destiné à survivre aux redémarrages du serveur. Il contient
  // notamment alive/deadAt/respawnAt, donc un Empereur tué ne réapparaît pas
  // simplement parce qu'une mise à jour redémarre le service.
  // + phase Halloween (ne pas refaire les 50 kills après un restart).
  serializeRespawns() {
    try {
      const base = JSON.parse(serializeUniverse(this.universe));
      base.halloween = { ...normalizeHalloweenState(this.halloween) };
      return JSON.stringify(base);
    } catch { return serializeUniverse(this.universe); }
  }
}

// --- Contrôleur des events itinérants ---
// 1 seul NPC de l'event à la fois sur ses maps (map tirée au hasard à chaque
// apparition, sans répéter la précédente si possible), respawn instantané
// après sa mort. getSim(mapId) doit retourner la sim de la map ou null.
// Throttle interne 2 s. Retourne { events, liveMap, active } ou null
// (throttle) ; events = [{ t: "start" | "spawn" | "end", map? }].
function createRoamingEventController({ event, type, maps, isActive, pickMap, buildCamp }) {
  const ctrl = { at: 0, wasActive: false, lastMap: null };
  return function syncRoamingEvent(getSim, nowMs = Date.now()) {
    if (nowMs - ctrl.at < 2000) return null;
    ctrl.at = nowMs;
    const events = [];
    const sims = new Map();
    for (const m of maps) {
      try {
        const s = getSim(m);
        if (s && typeof s.tick === "function" && Array.isArray(s.camps) && s.entries instanceof Map) sims.set(m, s);
      } catch {}
    }
    let active = false;
    try { active = isActive(new Date(nowMs)); } catch {}
    if (!active) {
      for (const [, sim] of sims) { try { sim.purgeRoamingEvent(event, type); } catch {} }
      if (ctrl.wasActive) events.push({ t: "end" });
      ctrl.wasActive = false;
      return { events, liveMap: null, active: false };
    }
    if (!ctrl.wasActive) events.push({ t: "start" });
    ctrl.wasActive = true;
    for (const [m, sim] of sims) {
      try { if (sim.roamingLiveCount(type) > 0) return { events, liveMap: m, active: true }; } catch {}
    }
    const ready = [...sims.keys()];
    if (!ready.length) return { events, liveMap: null, active: true };
    // Tirage aléatoire, sans répéter la map précédente si possible.
    let pick = pickMap(Math.random);
    if (ready.length > 1) {
      for (let tries = 0; tries < 4 && pick === ctrl.lastMap; tries++) pick = pickMap(Math.random);
    }
    const finalMap = ready.includes(pick) ? pick : ready[0];
    ctrl.lastMap = finalMap;
    const sim = sims.get(finalMap);
    for (const [m, s] of sims) {
      if (m === finalMap) continue;
      try {
        if (s.camps.some((c) => c?.event === event)) {
          s.camps = s.camps.filter((c) => c?.event !== event);
          ensureMapSlots(s.universe, s.mapId, s.camps, nowMs);
        }
      } catch {}
    }
    try {
      let camp = sim.camps.find((c) => c?.event === event);
      if (!camp) {
        let nextId = 0;
        for (const c of sim.camps) nextId = Math.max(nextId, Number(c?.id) || 0);
        camp = { id: nextId + 1, ...buildCamp(sim.world, Math.random, finalMap) };
        sim.camps.push(camp);
        ensureMapSlots(sim.universe, sim.mapId, sim.camps, nowMs);
      }
      const alive = [...sim.entries.values()].filter((e) => e && e.campId === camp.id && e.hp > 0).length;
      // Camp réutilisé (même map) : nouveau tirage (portail de départ…).
      if (!alive && camp._roamSpawned) {
        try { const { id: _id, ...fresh } = buildCamp(sim.world, Math.random, finalMap); Object.assign(camp, fresh); } catch {}
      }
      if (!alive && sim.spawnFor(camp, nowMs)) {
        try { sim.campT.set(camp.id, 0); } catch {}
        events.push({ t: "spawn", map: finalMap });
      }
    } catch {}
    return { events, liveMap: finalMap, active: true };
  };
}

// Mini-event dominical [ UFONIT ] : 4-1 / 4-2 / 4-3 / 4-4.
export const syncSundayEvent = createRoamingEventController({
  event: "sunday", type: SUNDAY_UFONIT_TYPE, maps: SUNDAY_MAPS,
  isActive: isSundayEventActive, pickMap: sundayPickMap, buildCamp: buildSundayCamp,
});

// Saison d'hiver (02/11 -> 31/01) : 1 NPC d'hiver par paire de maps, chaque
// paire indépendante (Ice Meteoroid en 1-6/1-7, 2-6/2-7, 3-6/3-7 ; Super
// Ice Meteoroid en 4-4/4-5). Voir WINTER_SPAWN_GROUPS.
const WINTER_CONTROLLERS = WINTER_SPAWN_GROUPS.map(({ maps, type }) => createRoamingEventController({
  event: "winter", type, maps,
  isActive: isWinterEventActive, pickMap: (random) => winterPickMap(maps, random),
  buildCamp: (world, random) => buildWinterCamp(world, random, type),
}));
// Micro-event « Hitac enneigée » : comme l'UFONIT, Hitac givré immobile +
// escorte sur une map au hasard (4-1 / 4-2 / 4-3), position aléatoire.
export const syncHitacSnowEvent = createRoamingEventController({
  event: HITAC_SNOW_EVENT, type: HITAC_SNOW_TYPE, maps: HITAC_SNOW_MAPS,
  isActive: isHitacSnowActive, pickMap: hitacSnowPickMap,
  buildCamp: (world, random, mapId) => buildHitacSnowCamp(world, random, mapId),
});

// Même contrat que syncSundayEvent, sauf liveMaps (1 map par paire) ;
// "start" / "end" ne sont émis qu'une fois pour toutes les paires.
export function syncWinterEvent(getSim, nowMs = Date.now()) {
  const results = [];
  for (const sync of WINTER_CONTROLLERS) {
    try { const r = sync(getSim, nowMs); if (r) results.push(r); } catch {}
  }
  if (!results.length) return null;
  const events = [];
  for (const r of results) {
    for (const ev of r.events || []) {
      if (ev.t !== "spawn" && events.some((e) => e.t === ev.t)) continue;
      events.push(ev);
    }
  }
  return {
    events,
    liveMaps: results.map((r) => r.liveMap).filter(Boolean),
    active: results.some((r) => r.active),
  };
}
