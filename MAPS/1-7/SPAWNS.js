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
    { type: "npc_Kristallin", left: 40 },
    { type: "npc_Kristallon", left: 25 },
    { type: "npc_Blighted_Kristallon", left: 20 },
    { type: "npc_Boss_Kristallin", left: 10 },
    { type: "npc_Boss_Kristallon", left: 5 },
    { type: "npc_Emperor_Kristallon", left: 1 },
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
    if (total <= 0) return "npc_Kristallin"; // fallback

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
    return "npc_Kristallin";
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
      id: "p_17_to_15",
      x: 10232,   // haut gauche
      y: 1000,
      r: 260,
      toMap: "1-5",
      toPortal: "p_15_to_17",
    },
    {
      id: "p_17_to_18",
      x: 1083,   // haut droite
      y: 1000,
      r: 260,
      toMap: "1-8",
      toPortal: "p_18_to_17",
    },
    {
      id: "p_17_to_16",
      x: 5500,   // haut droite
      y: 1000,
      r: 260,
      toMap: "1-6",
      toPortal: "p_16_to_17",
      shortcutCreditCost: 50000,
    },
    {
      id: "p_17_to_qz",
      x: 5500,   // haut droite
      y: 3500,
      r: 260,
      toMap: "qz",
      toPortal: "p_qz_return",
      entryResource: "hybrid_alloy",
      entryResourceCost: 30,
    },
  ];
}

