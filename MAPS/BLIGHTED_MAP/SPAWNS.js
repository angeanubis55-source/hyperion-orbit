// MAPS/BLIGHTED_MAP/SPAWNS.js — QZ (raid de groupe, 3 à 10 joueurs).
// Même système que la Low : instance par groupe, sas fermé à l'entrée
// jusqu'au départ (groupe complet sur la map → 5 s), contrôleur serveur
// SCRIPTS/QZ_RAID.js. Chaque camp porte raidWave (phase) :
//  1 = garde initiale (50 Viral Kristallon, passifs tant qu'on ne les
//      tape pas) — boss invulnérable tant qu'elle vit ;
//  2 = Gygerim Overlord, immobile au fond de la map ;
//  3..12 = paliers : chaque 1/10 de durabilité perdue, le boss redevient
//      invulnérable et un groupe apparaît autour de lui (à abattre pour
//      reprendre le combat). Les NPC des paliers attaquent d'office.
// Les NPC de la QZ ne traversent pas les murs (NPC_WALL_BLOCK, NPC_ROOM).

export const QZ_RAID_MIN = 3;
export const QZ_RAID_MAX = 10;

// NPC bloqués par les murs de la map (cadre) : propre à la QZ.
export const NPC_WALL_BLOCK = true;

// Arrivée + zone sûre (portail de retour au même endroit).
export const QZ_ENTRY_POINT = Object.freeze({ x: 650, y: 3500, r: 600 });

// Sas d'entrée : boîte fermée (haut, bas, droite ; le cadre de la map
// ferme la gauche) retirée au départ du raid. Côté client (murs joueurs).
export const QZ_GATE_BOX = Object.freeze({ x1: 200, y1: 2700, x2: 1700, y2: 4300 });
export const QZ_GATE_WALLS = Object.freeze([
  Object.freeze({ x: 950, y: 2700, w: 1620, h: 120, lowGate: true }),  // haut
  Object.freeze({ x: 950, y: 4300, w: 1620, h: 120, lowGate: true }),  // bas
  Object.freeze({ x: 1700, y: 3500, w: 120, h: 1720, lowGate: true }), // porte (droite)
]);

export const QZ_BOSS_TYPE = "npc_Gygerim_Overlord";
export const QZ_BOSS = Object.freeze({ x: 9900, y: 3500 });
export const QZ_GUARD = Object.freeze({ x: 7900, y: 3500, type: "npc_Viral_Kristallon", count: 50 });

// Paliers : 10 groupes à progression légère (1 Kristallon pour 3
// Gygerthrall ; les Kristallon ne lâchent plus rien à leur mort).
const QZ_PHASE_KRISTALLON = Object.freeze([5, 5, 6, 6, 6, 7, 7, 7, 8, 8]);
export const QZ_PHASE_GROUPS = Object.freeze(QZ_PHASE_KRISTALLON.map((k) => Object.freeze([
  Object.freeze({ type: "npc_Viral_Kristallon", count: k }),
  Object.freeze({ type: "npc_Viral_Gygerthrall", count: k * 3 }),
])));

// Vagues exponentielles selon le nombre de joueurs présents dans la QZ
// (groupe ou non) au moment où la vague apparaît. Base = effectifs pour
// 3 joueurs (QZ_PHASE_GROUPS) ; ×1,12 par joueur en plus (÷1,12 en moins) :
// 1 → ×0,80 · 3 → ×1 · 5 → ×1,25 · 7 → ×1,57 · 10 → ×2,21.
export const QZ_WAVE_BASE_PLAYERS = 3;
export const QZ_WAVE_GROWTH = 1.12;
export function qzWaveScale(players) {
  const n = Math.max(1, Math.min(QZ_RAID_MAX, Math.floor(Number(players) || QZ_WAVE_BASE_PLAYERS)));
  return Math.pow(QZ_WAVE_GROWTH, n - QZ_WAVE_BASE_PLAYERS);
}
export function qzWaveCount(base, players) {
  return Math.max(1, Math.round(Number(base || 0) * qzWaveScale(players)));
}
// Plus petit nombre de joueurs pour lequel le i-ème NPC (0-based) d'un
// effectif de base apparaît.
function qzMinPlayersFor(base, i) {
  for (let n = 1; n <= QZ_RAID_MAX; n++) if (qzWaveCount(base, n) > i) return n;
  return QZ_RAID_MAX;
}

export const QZ_GUARD_PHASE = 1;
export const QZ_BOSS_PHASE = 2;
export function qzGroupPhase(k) { return 2 + Number(k || 0); } // k = 1..10

export function getZoneWalls(WORLD) {
  const W = Number(WORLD?.w) || 11000, H = Number(WORLD?.h) || 7000;
  const B = 200;
  return [
    // Cadre tout autour de la map : impossible d'en sortir.
    { x: W / 2, y: B / 2, w: W, h: B },
    { x: W / 2, y: H - B / 2, w: W, h: B },
    { x: B / 2, y: H / 2, w: B, h: H - 2 * B },
    { x: W - B / 2, y: H / 2, w: B, h: H - 2 * B },
  ];
}

export function getZoneSpawns(WORLD) {
  const W = Number(WORLD?.w) || 11000, H = Number(WORLD?.h) || 7000;
  const camps = [];
  // Garde : éparpillée sur toute la map (grille 10 × 5 décalée), hors sas
  // d'entrée et hors abords immédiats du boss.
  const cols = 10, rows = 5;
  const gx1 = 2400, gx2 = W - 1900, gy1 = 600, gy2 = H - 600;
  for (let i = 0; i < QZ_GUARD.count; i++) {
    const c = i % cols, r = Math.floor(i / cols) % rows;
    const cellW = (gx2 - gx1) / cols, cellH = (gy2 - gy1) / rows;
    // Décalage pseudo-aléatoire fixe dans la cellule (même position à chaque run).
    const jx = ((Math.sin(i * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const jy = ((Math.sin(i * 78.233) * 12345.6789) % 1 + 1) % 1;
    camps.push({
      type: QZ_GUARD.type,
      x: Math.round(gx1 + cellW * (c + 0.15 + 0.7 * jx)),
      y: Math.round(gy1 + cellH * (r + 0.15 + 0.7 * jy)),
      fixed: true,
      respawn: 2,
      maxAlive: 1,
      aggroRange: 1400,
      leashRange: 2600,
      aggroHold: 8,
      raidWave: QZ_GUARD_PHASE,
      noRespawn: true,
      hunter: true,
    });
  }
  // Boss : immobile (tire sans bouger).
  camps.push({
    type: QZ_BOSS_TYPE,
    x: QZ_BOSS.x,
    y: QZ_BOSS.y,
    fixed: true,
    stationary: true,
    speed: 0,
    respawn: 2,
    maxAlive: 1,
    aggroRange: 1500,
    leashRange: 3000,
    aggroHold: 8,
    raidWave: QZ_BOSS_PHASE,
    noRespawn: true,
    hunter: true,
    qzBoss: true,
  });
  // Paliers : groupes autour du boss, agressifs.
  const area = {
    x1: Math.max(300, QZ_BOSS.x - 700), y1: Math.max(300, QZ_BOSS.y - 700),
    x2: Math.min(W - 300, QZ_BOSS.x + 700), y2: Math.min(H - 300, QZ_BOSS.y + 700),
  };
  // Camps posés pour l'effectif maximal (10 joueurs) ; chacun porte le
  // nombre de joueurs minimum pour apparaître (qzMinPlayers, NPC_ROOM).
  QZ_PHASE_GROUPS.forEach((group, index) => {
    for (const spawn of group) {
      const max = qzWaveCount(spawn.count, QZ_RAID_MAX);
      for (let i = 0; i < max; i++) {
        camps.push({
          qzMinPlayers: qzMinPlayersFor(spawn.count, i),
          type: spawn.type,
          x: QZ_BOSS.x,
          y: QZ_BOSS.y,
          spawnArea: area,
          respawn: 2,
          maxAlive: 1,
          aggroRange: 3000,
          leashRange: 5000,
          aggroHold: 8,
          raidWave: qzGroupPhase(index + 1),
          noRespawn: true,
          hunter: true,
          // Attaquent d'office (même les Kristallon, passifs par nature).
          aggressive: true,
        });
      }
    }
  });
  return camps;
}

export function getZonePortals(WORLD) {
  // Atterrissage : les portails X-7 visent "p_qz_return" (au centre du sas).
  // Sortie : portail QZ de la X-7 de sa firme (factionLevel 7). La fin du
  // raid et la mort, elles, renvoient à la base haute X-8.
  return [
    {
      id: "p_qz_return",
      x: QZ_ENTRY_POINT.x,
      y: QZ_ENTRY_POINT.y,
      r: 260,
      factionReturn: true,
      factionLevel: 7,
      factionKey: "qz",
      toMap: "2-7",
      toPortal: "p_27_to_qz",
    },
  ];
}

export function getZoneSafeModules(WORLD) {
  return {
    zone: { kind: "circle", x: QZ_ENTRY_POINT.x, y: QZ_ENTRY_POINT.y, r: QZ_ENTRY_POINT.r },
    modules: [],
    beacons: [],
  };
}

// Disposition transmise au client (rules.lowLayout) : même moteur que la Low.
export const QZ_LAYOUT = Object.freeze({
  kind: "qz",
  label: "QZ",
  entry: QZ_ENTRY_POINT,
  gateBox: QZ_GATE_BOX,
  waitBox: QZ_GATE_BOX,
  boss: QZ_BOSS,
  bossType: QZ_BOSS_TYPE,
  bossName: "Gygerim Overlord",
  phaseCount: QZ_PHASE_GROUPS.length,
  steps: [],
  relayCount: 0,
  returnLevel: 7,
  returnKey: "qz",
  min: QZ_RAID_MIN,
  max: QZ_RAID_MAX,
});
