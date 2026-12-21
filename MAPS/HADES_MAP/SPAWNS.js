// MAPS/HADES_MAP/SPAWNS.js — Galaxy Gate Hades (raid de groupe, 3 à 10).
// Gate construite à la roue (45 pièces, 5 vies) ; chaque membre du groupe
// entre avec SA gate (portail Hades de la X-1 de sa firme). Même système
// que la Low / QZ : instance par groupe, sas fermé « en attente du groupe »,
// contrôleur SCRIPTS/HADES_RAID.js.
// 3 phases (Sibelon, Lordakium, Kristallon) :
//  - 40 normaux + 20 Boss + 10 Uber apparaissent ensemble sur un cercle
//    parfait autour du centre de la map, agressifs tout de suite ;
//  - tous morts → 1 Emperor au centre ;
//  - Emperor mort → 2 portails : gauche = continuer (retour au sas, la
//    phase suivante démarre quand tout le groupe y est), droite = base.
// Lordakium (sauf Emperor) : 1 à 3 spores à leur mort. Emperor Lordakium :
// éclatement en 3 (1 vrai + 2 faux) à 66 %, 33 % et 1 PV.
// raidWave des camps : phase p → 2p-1 (vague), 2p (Emperor).

export const HADES_RAID_MIN = 3;
export const HADES_RAID_MAX = 10;

// Aucun NPC ne s'enfuit dans la Hades (renforts compris, voir NPC_ROOM).
export const NPC_NO_FLEE = true;

// Tout est au CENTRE de la map (pas à gauche comme la QZ) : sas d'entrée,
// portail de sortie, Emperor et portails de fin de phase.
export const HADES_ARENA = Object.freeze({ x: 5500, y: 3500 });

// Arrivée (portail de retour au même endroit), au centre du sas.
export const HADES_ENTRY_POINT = Object.freeze({ x: HADES_ARENA.x, y: HADES_ARENA.y, r: 600 });

// Sas d'entrée « en attente du groupe » au centre : fermé sur ses 4 côtés
// tant que la phase n'a pas démarré (murs joueurs, côté client).
export const HADES_GATE_BOX = Object.freeze({ x1: 4750, y1: 2700, x2: 6250, y2: 4300 });
export const HADES_GATE_WALLS = Object.freeze([
  Object.freeze({ x: 5500, y: 2700, w: 1620, h: 120, lowGate: true }), // haut
  Object.freeze({ x: 5500, y: 4300, w: 1620, h: 120, lowGate: true }), // bas
  Object.freeze({ x: 4750, y: 3500, w: 120, h: 1720, lowGate: true }), // gauche
  Object.freeze({ x: 6250, y: 3500, w: 120, h: 1720, lowGate: true }), // droite
]);
export const HADES_CIRCLE_R = 3000;

export const HADES_STAGES = Object.freeze([
  Object.freeze({ alien: "Sibelon", normal: "npc_Sibelon", boss: "npc_Boss_Sibelon", uber: "npc_Uber_Sibelon", emperor: "npc_Emperor_Sibelon" }),
  Object.freeze({ alien: "Lordakium", normal: "npc_Lordakium", boss: "npc_Boss_Lordakium", uber: "npc_Uber_Lordakium", emperor: "npc_Emperor_Lordakium", split: true }),
  Object.freeze({ alien: "Kristallon", normal: "npc_Kristallon", boss: "npc_Boss_Kristallon", uber: "npc_Uber_Kristallon", emperor: "npc_Hades_Emperor_Kristallon" }),
]);
export const HADES_STAGE_COUNT = HADES_STAGES.length;
export const HADES_WAVE_COUNTS = Object.freeze({ normal: 40, boss: 20, uber: 10 });
export const HADES_WAVE_SIZE = HADES_WAVE_COUNTS.normal + HADES_WAVE_COUNTS.boss + HADES_WAVE_COUNTS.uber;
export function hadesMobPhase(stage) { return 2 * Number(stage || 1) - 1; }
export function hadesEmperorPhase(stage) { return 2 * Number(stage || 1); }

// Emperor Lordakium : faux (1 PV + 1 bouclier), paliers d'éclatement
// (part de durabilité ; la dernière = 1 PV), soin du vrai par faux tué.
export const HADES_CLONE_TYPE = "npc_Emperor_Lordakium_Clone";
export const HADES_SPLIT_AT = Object.freeze([0.66, 0.33, 0]);
export const HADES_CLONE_HEAL = 0.10;

// Renforts à la mort propres à la Hades (NPC_ROOM : onKillOverride).
export const NPC_ON_KILL_OVERRIDE = Object.freeze({
  npc_Lordakium: Object.freeze([Object.freeze({ type: "npc_Hades_Lordakium_Spore", count: [1, 3], radius: 120 })]),
  npc_Boss_Lordakium: Object.freeze([Object.freeze({ type: "npc_Hades_Lordakium_Spore", count: [1, 3], radius: 120 })]),
  npc_Uber_Lordakium: Object.freeze([Object.freeze({ type: "npc_Hades_Lordakium_Spore", count: [1, 3], radius: 120 })]),
  npc_Emperor_Sibelon: Object.freeze([]),
  npc_Emperor_Lordakium: Object.freeze([]),
  npc_Emperor_Kristallon: Object.freeze([]),
  npc_Hades_Emperor_Kristallon: Object.freeze([]),
  [HADES_CLONE_TYPE]: Object.freeze([]),
});

// Portails de fin de phase (visibles seulement entre deux phases).
export const HADES_CONTINUE_PORTAL = Object.freeze({ x: HADES_ARENA.x - 450, y: HADES_ARENA.y });
export const HADES_HOME_PORTAL = Object.freeze({ x: HADES_ARENA.x + 450, y: HADES_ARENA.y });

// Pas de cadre extérieur : la zone de radiation reste accessible (mode
// réparation du bot). Seuls les murs du sas existent (HADES_GATE_WALLS).
export function getZoneWalls() {
  return [];
}

export function getZoneSpawns() {
  const camps = [];
  const common = {
    fixed: true,
    respawn: 0.1,
    maxAlive: 1,
    aggroRange: 4000,
    leashRange: 9000,
    aggroHold: 8,
    noRespawn: true,
    hunter: true,
    // Agressifs dès l'apparition (Sibelon / Kristallon passifs par nature).
    aggressive: true,
  };
  HADES_STAGES.forEach((stage, index) => {
    const s = index + 1;
    // Cercle parfait : types mélangés à intervalles réguliers.
    const ring = [
      ...Array(HADES_WAVE_COUNTS.normal).fill(stage.normal),
      ...Array(HADES_WAVE_COUNTS.boss).fill(stage.boss),
      ...Array(HADES_WAVE_COUNTS.uber).fill(stage.uber),
    ];
    const order = ring.map((type, i) => ({ type, k: (i * 37) % ring.length })).sort((a, b) => a.k - b.k);
    order.forEach(({ type }, i) => {
      const ang = (i / order.length) * Math.PI * 2;
      camps.push({
        ...common,
        type,
        x: Math.round(HADES_ARENA.x + Math.cos(ang) * HADES_CIRCLE_R),
        y: Math.round(HADES_ARENA.y + Math.sin(ang) * HADES_CIRCLE_R * 0.95),
        raidWave: hadesMobPhase(s),
      });
    });
    camps.push({ ...common, type: stage.emperor, x: HADES_ARENA.x, y: HADES_ARENA.y, raidWave: hadesEmperorPhase(s) });
  });
  return camps;
}

export function getZonePortals() {
  // Atterrissage : les portails Hades des X-1 visent "p_hades_return" (au
  // centre du sas). Sortie : portail Hades de la X-1 de sa firme.
  return [
    {
      id: "p_hades_return",
      x: HADES_ENTRY_POINT.x,
      y: HADES_ENTRY_POINT.y,
      r: 260,
      factionReturn: true,
      factionLevel: 1,
      factionKey: "hades",
      toMap: "1-1",
      toPortal: "p_11_to_hades",
    },
    // Fin de phase — gauche : continuer (retour au sas).
    {
      id: "p_hades_continue",
      x: HADES_CONTINUE_PORTAL.x,
      y: HADES_CONTINUE_PORTAL.y,
      r: 260,
      hadesStage: true,
      hadesContinue: true,
      toMap: "hades",
    },
    // Fin de phase — droite : retour à la base (X-1 de sa firme).
    {
      id: "p_hades_home",
      x: HADES_HOME_PORTAL.x,
      y: HADES_HOME_PORTAL.y,
      r: 260,
      hadesStage: true,
      factionReturn: true,
      factionLevel: 1,
      factionKey: "hades",
      toMap: "1-1",
      toPortal: "p_11_to_hades",
    },
  ];
}

// Pas de zone sûre : le sas est au centre de l'arène (là où apparaît l'Emperor).
export function getZoneSafeModules() {
  return {
    zone: null,
    modules: [],
    beacons: [],
  };
}

// Disposition transmise au client (rules.lowLayout) : même moteur que la Low.
export const HADES_LAYOUT = Object.freeze({
  kind: "hades",
  label: "Hades",
  gateId: "hades",
  entry: HADES_ENTRY_POINT,
  gateBox: HADES_GATE_BOX,
  waitBox: HADES_GATE_BOX,
  arena: HADES_ARENA,
  stages: HADES_STAGES,
  waveSize: HADES_WAVE_SIZE,
  phaseCount: HADES_STAGE_COUNT,
  steps: [],
  relayCount: 0,
  returnLevel: 1,
  returnKey: "hades",
  min: HADES_RAID_MIN,
  max: HADES_RAID_MAX,
});
