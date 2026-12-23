const rand = (a,b)=>a+Math.random()*(b-a);
const dist2 = (ax,ay,bx,by)=>{ const dx=ax-bx, dy=ay-by; return dx*dx+dy*dy; };

export function getZoneSpawns(WORLD) {
  const pad = 300;
  const N = 101;

  const minDist = 0;
  const minDist2 = minDist * minDist;

  const camps = [];
  let tries = 0;
  const maxTries = 6000;

  // ✅ Quotas EXACTS : 100 Cubikon + 400 Protegit
  const quota = [
    { type: "npc_Lordakia", left: 25 },
    { type: "npc_Sibelonit", left: 50 },
    { type: "npc_Boss_Sibelonit", left: 10 },
    { type: "npc_Lordakium", left: 10 },
    { type: "npc_Boss_Lordakium", left: 5 },
    { type: "npc_Emperor_Lordakium", left: 1 },
  ];

  function pickQuotaType() {
    // Empereur toujours tiré en premier : les quotas dépassent parfois le
    // nombre de camps et l'empereur pouvait ne jamais être placé.
    const emperor = quota.find((q) => q.left > 0 && q.type.startsWith("npc_Emperor_"));
    if (emperor) {
      emperor.left--;
      return emperor.type;
    }

    const total = quota.reduce((s, q) => s + Math.max(0, q.left), 0);
    if (total <= 0) return "npc_Lordakia"; // fallback

    let r = Math.random() * total;
    for (const q of quota) {
      if (q.left <= 0) continue;
      r -= q.left;
      if (r <= 0) {
        q.left--;
        return q.type;
      }
    }

    // sécurité
    for (const q of quota) {
      if (q.left > 0) {
        q.left--;
        return q.type;
      }
    }
    return "npc_Lordakia";
  }

  while (camps.length < N && tries < maxTries) {
    tries++;

    const x = rand(pad, WORLD.w - pad);
    const y = rand(pad, WORLD.h - pad);

    let ok = true;
    for (const c of camps) {
      if (dist2(x, y, c.x, c.y) < minDist2) { ok = false; break; }
    }
    if (!ok) continue;

    const type = pickQuotaType();

    camps.push({
      type,
      x, y,
      radius: 350,
      respawn: type.startsWith("npc_Emperor_") ? 30 : 0,
      maxAlive: 1,
      aggroRange: 750,
      leashRange: 1700,
      aggroHold: 8,
    });
  }

  return camps;
}

export function getZonePortals(WORLD) {
  return [
    {
      id: "p_15_to_4-4",
      x: 10511,   // haut gauche
      y: 3067,
      r: 260,
      toMap: "4-4",
      toPortal: "p_4-4_to_15",
    },
    {
      id: "p_15_to_16",
      x: 1083,   // haut droite
      y: 1000,
      r: 260,
      toMap: "1-6",
      toPortal: "p_16_to_15",
    },
    {
      id: "p_15_to_17",
      x: 1083,   // haut droite
      y: 5900,
      r: 260,
      toMap: "1-7",
      toPortal: "p_17_to_15",
    },
    {
      id: "p_15_to_45",
      x: 5517,   // haut droite
      y: 6133,
      r: 260,
      toMap: "4-5",
      toPortal: "p_45_to_15",
    },
  ];
}

export function getZoneSafeModules() {
  return { zone: null, beacons: [], modules: [
    { id: "QUEST_MMO_15", x: 9511, y: 3067, w: 515, h: 728, spr: "QUEST_MMO", safeRadius: 400 },
  ] };
}

