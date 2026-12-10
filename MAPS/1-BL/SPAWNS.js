// 1-BL : 60 Impulse II + 29 Attend IX (boss : cas par cas plus tard).
// Triangle BL : 1-8 (retour) + 2-BL + 3-BL.

import { INVOKE_SPAWN_MIN_DISTANCE, pickSpacedSpawnPosition } from "../../NPC/NPC_SPAWN_POSITION.js";

const rand = (a,b)=>a+Math.random()*(b-a);
const dist2 = (ax,ay,bx,by)=>{ const dx=ax-bx, dy=ay-by; return dx*dx+dy*dy; };

export function getZoneSpawns(WORLD) {
  const pad = 300;
  const N = 89;

  const minDist = 0;
  const minDist2 = minDist * minDist;

  const camps = [];
  let tries = 0;
  const maxTries = 6000;

  // ✅ Quotas EXACTS : 60 Impulse II + 29 Attend IX
  const quota = [
    { type: "npc_Impulse_II", left: 60 },
    { type: "npc_Attend_IX", left: 29 },
  ];

  function pickQuotaType() {
    const total = quota.reduce((s, q) => s + Math.max(0, q.left), 0);
    if (total <= 0) return "npc_Impulse_II"; // fallback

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
    return "npc_Impulse_II";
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
      respawn: 0,
      maxAlive: 1,
      aggroRange: 750,
      leashRange: 1700,
      aggroHold: 8,
    });
  }

  // ✅ Boss BL : 10 Invoke (zone 300,300 -> 5000,8000) + Strok + Mindfire fixes.
  // Tous immobiles (speed 0, comme le Cubikon). Respawn : Invoke 90 s,
  // Strok/Mindfire 5 min (délais dans UNIVERSE_SIM).
  // Les Invoke ne spawnent jamais dans les zones grises (murs).
  const INVOKE_AREA = { x1: 300, y1: 300, x2: 5000, y2: 8000 };
  const INVOKE_WALLS = getZoneWalls(WORLD);
  function pickInvokePos() {
    const point = pickSpacedSpawnPosition({ area: INVOKE_AREA, walls: INVOKE_WALLS,
      occupied: camps.filter(camp => camp.type === "npc_Invoke_XVI") });
    if (!point) throw new Error("Aucune position libre pour un Invoke sur 1-BL");
    return point;
  }
  for (let i = 0; i < 10; i++) {
    const pos = pickInvokePos();
    camps.push({
      type: "npc_Invoke_XVI",
      x: pos.x,
      y: pos.y,
      spawnArea: { ...INVOKE_AREA },
      spawnMinDistance: INVOKE_SPAWN_MIN_DISTANCE,
      speed: 0,
      radius: 350,
      respawn: 0,
      maxAlive: 1,
      aggroRange: 750,
      leashRange: 1700,
      aggroHold: 8,
    });
  }
  camps.push({
    type: "npc_Strokelight_Barrage",
    x: 3140, y: 1290,
    fixed: true,
    speed: 0,
    radius: 350,
    respawn: 0,
    maxAlive: 1,
    aggroRange: 750,
    leashRange: 1700,
    aggroHold: 8,
  });
  camps.push({
    type: "npc_Mindfire_Behemoth",
    x: 21000, y: 6220,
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

export function getZonePortals(WORLD) {
  return [
    // Portail central vers X-BL (skin Leviathan).
    {
      id: "p_1BL_to_XBL",
      x: 11000,
      y: 5800,
      r: 260,
      toMap: "X-BL",
      toPortal: "p_XBL_to_1BL",
    },
    {
      id: "p_1BL_to_2BL",
      x: 8381,
      y: 1467,
      r: 260,
      toMap: "2-BL",
      toPortal: "p_2BL_to_1BL",
    },
    {
      id: "p_1BL_to_18",
      x: 838,
      y: 11733,
      r: 260,
      toMap: "1-8",
      toPortal: "p_18_to_1BL",
    },
    {
      id: "p_1BL_to_3BL",
      x: 21100,
      y: 12000,
      r: 260,
      toMap: "3-BL",
      toPortal: "p_3BL_to_1BL",
    },
  ];
}

export function getZoneSafeModules(WORLD) {
  // Terminal de quêtes neutre au centre (accessible toutes firmes :
  // id PIRATE => canUseFactionModule() == true pour MMO/EIC/VRU).
  const cx = WORLD.w / 2;
  const cy = WORLD.h / 2;
  const modules = [
    { id: "QUEST_MMO_1BL", x: cx, y: cy, w: 600, h: 443, spr: "QUEST_BL", questTerminal: true, safeRadius: 600 },
  ];
  const zone = { kind: "circle", x: cx, y: cy, r: 800 };
  return { zone, beacons: [], modules };
}

// Murs extraits de la minimap officielle (18 cadres).
// Convention moteur : x/y = CENTRE du mur.
// Les 3 murs au bord (haut/gauche/droite) dépassent de 2500 en radiation
// pour empêcher le contournement par l'extérieur.
export function getZoneWalls(WORLD) {
  return [
    { x: 7091, y: 3947, w: 471, h: 12895 },
    { x: 1868, y: 10185, w: 8737, h: 420 },
    { x: 19683, y: 5363, w: 1090, h: 7708 },
    { x: 22364, y: 8895, w: 4272, h: 645 },
    { x: 14499, y: 5027, w: 913, h: 869 },
    { x: 10478, y: 9848, w: 884, h: 869 },
    { x: 13203, y: 10016, w: 1090, h: 981 },
    { x: 6045, y: 879, w: 677, h: 869 },
    { x: 13807, y: 11558, w: 884, h: 869 },
    { x: 5839, y: 5532, w: 677, h: 645 },
    { x: 16399, y: 11040, w: 884, h: 841 },
    { x: 9860, y: 3724, w: 766, h: 841 },
    { x: 17356, y: 5181, w: 677, h: 448 },
    { x: 18269, y: 12861, w: 677, h: 729 },
    { x: 5603, y: 3962, w: 677, h: 645 },
    { x: 5795, y: 7550, w: 766, h: 589 },
    { x: 4307, y: 7129, w: 677, h: 645 },
    { x: 5780, y: 2420, w: 677, h: 645 },
  ];
}
