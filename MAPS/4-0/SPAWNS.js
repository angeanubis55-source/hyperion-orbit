const rand = (a, b) => a + Math.random() * (b - a);
const dist2 = (ax, ay, bx, by) => { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };

// Portail aléatoire : un seul, au centre de la map.
function randomPortalSpots(WORLD) {
  return [{ x: Math.round(WORLD.w / 2), y: Math.round(WORLD.h / 2) }];
}

export function getZoneSpawns(WORLD) {
  const pad = 600;
  const camps = [];
  // Portail du centre dégagé : pas de camp collé dessus.
  const clear = randomPortalSpots(WORLD).map((p) => ({ ...p, r: 1200 }));

  // ✅ Quotas : 100 camps, comme une x-5 / x-7 ; la densité NPC (×0,7,
  // tirage au hasard) en laisse 70 actifs. Grande majorité de Nekril,
  // les plus gros de plus en plus rares.
  const quota = [
    { type: "npc_Nekril", left: 60 },
    { type: "npc_Nekran", left: 24 },
    { type: "npc_Nekrodon", left: 10 },
    { type: "npc_Nekrovor", left: 6 },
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

  return camps;
}

export function getZonePortals(WORLD) {
  return [
    {
      // Aller simple depuis la 4-4 : référence d'arrivée uniquement (l'arrivée
      // réelle est tirée au hasard dans la map).
      // hidden = ni rendu, ni clic, ni touche J, ni retour, ni safe.
      id: "p_40_from_44",
      x: Math.round(WORLD.w / 2),
      y: Math.round(WORLD.h / 2),
      r: 520,
      toMap: "4-4",
      toPortal: "p_4-4_to_4-0",
      hidden: true,
    },
    // Portail aléatoire : destination tirée au saut (x-1..x-8, toutes firmes).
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
