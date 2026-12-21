// MAPS/LOW_MAP/SPAWNS.js — Low (raid de groupe, 3 à 10 joueurs).
// Disposition (11000 × 7000), d'après le plan de l'ancienne LoW :
//  1 entrée (bas gauche) · zones rouges = murs (joueurs bloqués, NPC libres)
//  · points bleus = vagues déclenchées quand un membre du groupe approche
//  · 4 relais à charger en tirant dessus (chaque relais lance sa vague)
//  · 7 = base QG (station de soin, plus forte à chaque relais activé)
//  · 14 = Century Falcon + 20 Vagrant après le 4e relais.
// Contrôleur serveur : SCRIPTS/LOW_RAID.js. Chaque camp porte raidWave :
// il ne spawne que quand cette phase est active.

export const LOW_RAID_MIN = 3;
export const LOW_RAID_MAX = 10;

// Point 1 : arrivée + zone sûre (portail de retour au même endroit).
export const LOW_ENTRY = Object.freeze({ x: 650, y: 6350, r: 700 });

// Barrière de l'entrée : une seule barre en long qui ferme la cuvette du bas
// (entre le bord gauche et le grand mur vertical gauche). Tient le groupe
// dans la zone d'arrivée (portail de sortie inclus) jusqu'au départ du
// raid, puis disparaît. Côté client uniquement (murs joueurs).
export const LOW_GATE_WALLS = Object.freeze([
  Object.freeze({ x: 1010, y: 5500, w: 1700, h: 120, lowGate: true }),
]);

// Carré d'attente (cuvette sous la barrière) : le bot y attend le départ du
// raid à un point tiré au hasard (MAPS : bord gauche, barre, mur gauche, bas).
export const LOW_WAIT_BOX = Object.freeze({ x1: 200, y1: 5560, x2: 1822, y2: 6800 });

// Point 7 : base QG avec station de soin.
export const LOW_HQ = Object.freeze({ x: 5235, y: 2703, r: 650 });

// Soin de la station (% des PV / bouclier max par seconde) selon le nombre
// de relais activés (0 relais = station éteinte).
export const LOW_HQ_HEAL_PCT = Object.freeze([0, 0.02, 0.03, 0.04, 0.05]);

// Rayon d'approche qui déclenche une vague (point bleu).
export const LOW_TRIGGER_R = 1100;

// Étapes dans l'ordre (types de l'ancienne FAQ ; effectifs d'après le
// DarkOrbitWiki LoW — 110 NPC — augmentés d'environ x1,5) :
// trigger "zone" = vague au point bleu dès qu'un membre approche,
// trigger "relay" = relais à charger, puis sa vague autour (ou au boss).
export const LOW_STEPS = Object.freeze([
  { id: 1, point: 2, x: 828, y: 4453, trigger: "zone", spawns: [["npc_Vagrant", 20]] },
  { id: 2, point: 3, x: 961, y: 2205, trigger: "zone", spawns: [["npc_Marauder", 15]] },
  { id: 3, point: 4, x: 1391, y: 1010, trigger: "relay", relay: 1, spawns: [["npc_Marauder", 10], ["npc_Outcast", 8]] },
  { id: 4, point: 5, x: 3379, y: 1793, trigger: "zone", spawns: [["npc_Outcast", 18]] },
  { id: 5, point: 6, x: 5019, y: 2504, trigger: "zone", spawns: [["npc_Corsair", 15]] },
  { id: 6, point: 8, x: 6461, y: 5449, trigger: "zone", spawns: [["npc_Hooligan", 15]] },
  { id: 7, point: 9, x: 3959, y: 6346, trigger: "relay", relay: 2, spawns: [["npc_Ravager", 14]] },
  { id: 8, point: 10, x: 8565, y: 4411, trigger: "zone", spawns: [["npc_Convict", 12]] },
  { id: 9, point: 11, x: 10022, y: 5677, trigger: "relay", relay: 3, spawns: [["npc_Hooligan", 10], ["npc_Convict", 6]] },
  { id: 10, point: 12, x: 8399, y: 600, trigger: "zone", spawns: [["npc_Ravager", 12], ["npc_Convict", 6]] },
  { id: 11, point: 13, x: 9890, y: 1764, trigger: "relay", relay: 4, boss: true,
    spawnAt: { x: 6063, y: 2035, point: 14 }, spawns: [["npc_Century_Falcon", 1], ["npc_Vagrant", 20]] },
]);
export const LOW_RELAY_COUNT = 4;
export const LOW_RELAY_TYPE = "npc_Low_Relay";

// Numéros de phase (raidWave des camps) : relais = 2n-1, vague = 2n.
export function lowRelayPhase(step) { return Number(step?.id || 0) * 2 - 1; }
export function lowWavePhase(step) { return Number(step?.id || 0) * 2; }

// Murs (zones rouges) : centre + taille.
export function getZoneWalls(WORLD) {
  const W = Number(WORLD?.w) || 11000, H = Number(WORLD?.h) || 7000;
  const B = 200; // épaisseur du cadre (les spawns restent à 300 du bord)
  return [
    // Cadre tout autour de la map : impossible d'en sortir.
    { x: W / 2, y: B / 2, w: W, h: B },           // bord haut
    { x: W / 2, y: H - B / 2, w: W, h: B },       // bord bas
    { x: B / 2, y: H / 2, w: B, h: H - 2 * B },   // bord gauche
    { x: W - B / 2, y: H / 2, w: B, h: H - 2 * B }, // bord droit
    { x: 4663, y: 441, w: 2767, h: 882 },     // haut centre
    { x: 2236, y: 4851, w: 829, h: 4297 },    // vertical gauche
    { x: 4141, y: 5115, w: 2981, h: 640 },    // bras horizontal gauche
    { x: 8233, y: 2447, w: 828, h: 2561 },    // vertical droit
    { x: 9823, y: 3393, w: 2353, h: 669 },    // bras horizontal droit
    { x: 7686, y: 6260, w: 629, h: 1480 },    // vertical bas centre
  ];
}

// Portée de vue (joueur ↔ NPC) qui réveille un NPC endormi d'une zone.
export const LOW_WAKE_R = 1200;

function lowInWall(x, y, walls, pad = 90) {
  return walls.some((w) => Math.abs(x - w.x) <= w.w / 2 + pad && Math.abs(y - w.y) <= w.h / 2 + pad);
}

// Centres de paquets (4 à 6 NPC) autour du point de la zone, hors murs.
function lowZonePacks(at, count, W, H, walls) {
  const nPacks = Math.max(1, Math.round(count / 5));
  const packs = [];
  for (let k = 0; k < nPacks; k++) {
    let best = null;
    for (let tries = 0; tries < 12 && !best; tries++) {
      const ang = k * 2.399963 + tries * 0.7 + (at.x % 7);
      const rad = nPacks === 1 ? 0 : 200 + 520 * Math.sqrt((k + 0.5) / nPacks) + tries * 40;
      const x = Math.max(450, Math.min(W - 450, Math.round(at.x + Math.cos(ang) * rad)));
      const y = Math.max(450, Math.min(H - 450, Math.round(at.y + Math.sin(ang) * rad)));
      if (!lowInWall(x, y, walls, 250)) best = { x, y };
    }
    packs.push(best || { x: at.x, y: at.y });
  }
  return packs;
}

// Place du i-ème NPC : paquets remplis à tour de rôle (types mélangés).
function lowPackSpot(packs, i, W, H, walls) {
  const pack = packs[i % packs.length];
  const slot = Math.floor(i / packs.length);
  for (let tries = 0; tries < 6; tries++) {
    const ang = slot * 2.1 + tries * 1.3;
    const rad = slot === 0 && tries === 0 ? 0 : 90 + 25 * slot + tries * 20;
    const x = Math.max(350, Math.min(W - 350, Math.round(pack.x + Math.cos(ang) * rad)));
    const y = Math.max(350, Math.min(H - 350, Math.round(pack.y + Math.sin(ang) * rad)));
    if (!lowInWall(x, y, walls)) return { x, y };
  }
  return { x: pack.x, y: pack.y };
}

export function getZoneSpawns(WORLD) {
  const W = Number(WORLD?.w) || 11000, H = Number(WORLD?.h) || 7000;
  const walls = getZoneWalls(WORLD);
  const camps = [];
  let n = 0;
  for (const step of LOW_STEPS) {
    if (step.trigger === "relay") {
      camps.push({
        type: LOW_RELAY_TYPE,
        x: step.x,
        y: step.y,
        fixed: true,
        anchored: true,
        speed: 0,
        respawn: 2,
        maxAlive: 1,
        aggroRange: 0,
        raidWave: lowRelayPhase(step),
        noRespawn: true,
        hunter: false,
        lowRelay: step.relay,
      });
    }
    const at = step.spawnAt || step;
    const spread = step.boss ? 500 : 750;
    const area = {
      x1: Math.max(300, at.x - spread), y1: Math.max(300, at.y - spread),
      x2: Math.min(W - 300, at.x + spread), y2: Math.min(H - 300, at.y + spread),
    };
    // Zones : NPC posés en paquets fixes (types mélangés), chacun endormi
    // jusqu'à ce qu'un joueur le voie ou qu'il voie un joueur (wakeRange).
    // Boss : vague normale autour du point 14 (pas de sommeil).
    const list = [];
    for (const [type, count] of step.spawns) for (let i = 0; i < count; i++) list.push(type);
    const packs = step.boss ? [] : lowZonePacks(at, list.length, W, H, walls);
    list.forEach((type, i) => {
      const isBoss = type === "npc_Century_Falcon";
      const pos = step.boss ? null : lowPackSpot(packs, i, W, H, walls);
      camps.push({
        type,
        x: pos ? pos.x : Math.round(at.x + Math.cos(n * 2.399963) * spread * 0.5),
        y: pos ? pos.y : Math.round(at.y + Math.sin(n * 2.399963) * spread * 0.5),
        fixed: step.boss ? isBoss : true,
        spawnArea: step.boss && !isBoss ? area : null,
        respawn: 2,
        maxAlive: 1,
        aggroRange: step.boss ? 1400 : LOW_WAKE_R,
        leashRange: 2400,
        aggroHold: 8,
        raidWave: lowWavePhase(step),
        ...(step.boss ? null : { wakeRange: LOW_WAKE_R }),
        // Vague : chaque camp spawne une seule fois.
        noRespawn: true,
        // IA chasseur type gate : traque, pas de fuite.
        hunter: true,
      });
      n++;
    });
  }
  return camps;
}

export function getZonePortals(WORLD) {
  // Atterrissage d'entrée : les portails x-3 visent "p_low_return"
  // (point 1, au centre de la zone sûre d'entrée).
  // Retour : destination (map d'origine selon la firme) résolue au saut.
  return [
    {
      id: "p_low_return",
      x: LOW_ENTRY.x,
      y: LOW_ENTRY.y,
      r: 260,
      factionReturn: true,
      toMap: "2-3",
      toPortal: "p_23_to_low",
    },
  ];
}

export function getZoneSafeModules(WORLD) {
  return {
    zone: { kind: "circle", x: LOW_ENTRY.x, y: LOW_ENTRY.y, r: LOW_ENTRY.r },
    modules: [],
    beacons: [],
  };
}

// Disposition transmise au client (rules.lowLayout) pour l'affichage.
export const LOW_LAYOUT = Object.freeze({
  entry: LOW_ENTRY,
  waitBox: LOW_WAIT_BOX,
  hq: LOW_HQ,
  healPct: LOW_HQ_HEAL_PCT,
  triggerR: LOW_TRIGGER_R,
  steps: LOW_STEPS,
  relayCount: LOW_RELAY_COUNT,
  min: LOW_RAID_MIN,
  max: LOW_RAID_MAX,
});
