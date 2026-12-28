const rand = (a, b) => a + Math.random() * (b - a);
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };

// Portails aléatoires : 2, vers les coins haut-gauche et bas-droite
// (avec une vraie marge au bord).
const RANDOM_PORTAL_CORNER_PAD = 3500;
function randomPortalSpots(WORLD) {
  const pad = RANDOM_PORTAL_CORNER_PAD;
  return [
    { x: pad, y: pad },
    { x: WORLD.w - pad, y: WORLD.h - pad },
  ];
}

export function getZoneSpawns(WORLD) {
  const pad = 600;
  const camps = [];
  // Point d'arrivée (centre) et portails dégagés : pas de camp collé dessus.
  const clear = [
    { x: WORLD.w / 2, y: WORLD.h / 2, r: 2600 },
    ...randomPortalSpots(WORLD).map((p) => ({ ...p, r: 1400 })),
  ];

  // ✅ Quotas : 427 camps + 1 Nekra Matriarche = 428 ; la densité NPC
  // (×0,7, tirage au hasard) en laisse 300 actifs. Grande majorité de
  // Nekril et d'Ardent, les plus gros de plus en plus rares.
  const quota = [
    { type: "npc_Nekril", left: 156 },
    { type: "npc_Nekran", left: 49 },
    { type: "npc_Nekrodon", left: 20 },
    { type: "npc_Nekrovor", left: 13 },
    // Famille des lames.
    { type: "npc_Ardent", left: 140 },
    { type: "npc_Torride", left: 49 },
  ];

  const place = () => {
    for (let tries = 0; tries < 200; tries++) {
      const x = rand(pad, WORLD.w - pad);
      const y = rand(pad, WORLD.h - pad);
      if (clear.some((c) => dist2(x, y, c.x, c.y) < c.r * c.r)) continue;
      return { x, y };
    }
    return { x: rand(pad, WORLD.w - pad), y: rand(pad, WORLD.h - pad) };
  };

  for (const q of quota) {
    for (let i = 0; i < q.left; i++) {
      const { x, y } = place();
      camps.push({
        type: q.type,
        x, y,
        radius: 350,
        respawn: 5,
        maxAlive: 1,
        aggroRange: 750,
        leashRange: 1700,
        aggroHold: 8,
      });
    }
  }

  // Nekra Matriarche : une seule, réapparaît 10 min après sa mort.
  const boss = place();
  camps.push({
    type: "npc_Nekra_Matriarche",
    x: boss.x, y: boss.y,
    radius: 500,
    respawn: 600,
    maxAlive: 1,
    aggroRange: 850,
    leashRange: 2200,
    aggroHold: 12,
  });

  return camps;
}

export function getZonePortals(WORLD) {
  return [
    {
      // Aller simple depuis la 4-4 : point d'arrivée uniquement (centre).
      // hidden = ni rendu, ni clic, ni touche J, ni retour, ni safe.
      id: "p_40_from_44",
      x: Math.round(WORLD.w / 2),
      y: Math.round(WORLD.h / 2),
      r: 520,
      toMap: "4-4",
      toPortal: "p_4-4_to_4-0",
      hidden: true,
    },
    // Portails aléatoires : destination tirée au saut (x-1..x-8, toutes firmes).
    ...randomPortalSpots(WORLD).map((p, i) => ({
      id: `p_40_random_${i + 1}`,
      x: p.x,
      y: p.y,
      r: 520,
      toMap: "random",
      randomDest: true,
      label: "?",
    })),
  ];
}
