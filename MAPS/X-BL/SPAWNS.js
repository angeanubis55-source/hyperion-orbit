// X-BL : carrefour des Blacklight, accessible par le portail central de
// 1-BL, 2-BL et 3-BL (skin Leviathan à l'aller). Dedans : 3 portails BL
// classiques pour repartir vers 1-BL / 2-BL / 3-BL.
// Labyrinthe de murs à passages étroits :
//   - zone gauche  : arrivée 1-BL, chicane en Z ;
//   - zone centre  : piliers + chambre centrale à 4 entrées décalées
//     (Mindfire Behemoth X x4 au cœur, Base de Combat juste en dessous) ;
//   - zones droite : 2-BL en haut, 3-BL en bas, séparées par un mur.
// 20 SteadFast III + 25 Abide I (jamais dans un mur ni sur un portail)
// + 1 Mindfire Behemoth X (stats x4) au centre.

const rand = (a, b) => a + Math.random() * (b - a);

// Convention moteur : x/y = CENTRE du mur.
// Les barrières pleine hauteur dépassent de 2500 en radiation pour
// empêcher le contournement par l'extérieur.
const T = 450; // épaisseur des murs
const hWall = (x1, x2, y, h = T) => ({ x: (x1 + x2) / 2, y, w: x2 - x1, h });
const vWall = (x, y1, y2, w = T) => ({ x, y: (y1 + y2) / 2, w, h: y2 - y1 });
const block = (x, y, s = 700) => ({ x, y, w: s, h: s });

export function getZoneWalls(WORLD) {
  return [
    // ── Barrière gauche (x = 6000) : 2 passages étroits (y ≈ 3500 / 10500).
    vWall(6000, -2500, 3150),
    vWall(6000, 3850, 10150),
    vWall(6000, 10850, 16500),

    // ── Barrière droite (x = 16000) : 2 passages étroits (y ≈ 3000 / 11000).
    vWall(16000, -2500, 2650),
    vWall(16000, 3350, 10650),
    vWall(16000, 11350, 16500),

    // ── Zone gauche : chicane en Z autour de l'arrivée 1-BL.
    hWall(-2500, 5000, 5000),   // passage en haut à droite (x 5000..5775)
    hWall(800, 6000, 9000),     // passage en bas à gauche (x 0..800)
    block(2600, 2200, 600),
    block(3400, 11900, 600),

    // ── Zone droite : mur de séparation 2-BL / 3-BL.
    hWall(16000, 24500, 7000),
    // Haut droite : couloir, passage étroit tout en haut (y 0..1500).
    vWall(17900, 1500, 6775),
    block(20800, 1700, 600),
    // Bas droite : couloir, passage étroit tout en bas (y 12500..14000).
    vWall(17900, 7225, 12500),
    block(20800, 12300, 600),

    // ── Zone centre : chambre centrale (9000..13000 x 5000..9000),
    // 4 entrées étroites décalées.
    hWall(8775, 9300, 5000),    // haut  : entrée x 9300..10000
    hWall(10000, 13225, 5000),
    hWall(8775, 12000, 9000),   // bas   : entrée x 12000..12700
    hWall(12700, 13225, 9000),
    vWall(9000, 5000, 7700),    // gauche: entrée y 7700..8400
    vWall(9000, 8400, 9000),
    vWall(13000, 5000, 5600),   // droite: entrée y 5600..6300
    vWall(13000, 6300, 9000),

    // Couloirs et piliers autour de la chambre.
    hWall(7200, 11500, 2600),
    hWall(12500, 14800, 11400), // laisse la place à la Base de Combat (11000,10300)
    vWall(14500, 4200, 8000),
    vWall(7500, 6000, 9800),
    block(8000, 1200, 600),
    block(13500, 1500, 600),
    block(8500, 12800, 600),
    block(14000, 12900, 600),
  ];
}

export function getZonePortals(WORLD) {
  return [
    {
      id: "p_XBL_to_1BL",
      x: 2000,
      y: 7000,
      r: 260,
      toMap: "1-BL",
      toPortal: "p_1BL_to_XBL",
    },
    {
      id: "p_XBL_to_2BL",
      x: 20000,
      y: 4500,
      r: 260,
      toMap: "2-BL",
      toPortal: "p_2BL_to_XBL",
    },
    {
      id: "p_XBL_to_3BL",
      x: 20000,
      y: 9500,
      r: 260,
      toMap: "3-BL",
      toPortal: "p_3BL_to_XBL",
    },
  ];
}

export function getZoneSpawns(WORLD) {
  const pad = 400;
  const wallMargin = 450;
  const portalMargin = 1400;
  const walls = getZoneWalls(WORLD);
  const portals = getZonePortals(WORLD);

  const inWall = (x, y) => walls.some(w =>
    Math.abs(x - w.x) < w.w / 2 + wallMargin && Math.abs(y - w.y) < w.h / 2 + wallMargin);
  // Ni sur les portails, ni au cœur de la chambre (Mindfire X), ni sur la Base de Combat.
  const keepOut = [...portals.map(p => ({ x: p.x, y: p.y })), { x: 11000, y: 7000 }, { x: 11000, y: 10300 }];
  const nearPortal = (x, y) => keepOut.some(p => Math.hypot(x - p.x, y - p.y) < portalMargin);

  const quota = [
    { type: "npc_SteadFast_III_X", left: 35 },
    { type: "npc_Abide_I_X", left: 40 },
  ];

  const camps = [];
  for (const q of quota) {
    let tries = 0;
    while (q.left > 0 && tries < 4000) {
      tries++;
      const x = rand(pad, WORLD.w - pad);
      const y = rand(pad, WORLD.h - pad);
      if (inWall(x, y) || nearPortal(x, y)) continue;
      q.left--;
      camps.push({
        type: q.type,
        x, y,
        radius: 350,
        respawn: 0,
        maxAlive: 1,
        aggroRange: 750,
        leashRange: 1700,
        aggroHold: 8,
      });
    }
  }
  // Boss central : Mindfire Behemoth X (stats x4), fixe au cœur de la
  // chambre. Respawn 5 min comme les boss BL (UNIVERSE_SIM).
  camps.push({
    type: "npc_Mindfire_Behemoth_X",
    x: 11000, y: 7000,
    fixed: true,
    speed: 0,
    radius: 350,
    respawn: 0,
    maxAlive: 1,
    aggroRange: 750,
    leashRange: 1700,
    aggroHold: 8,
  });

  return camps;
}
