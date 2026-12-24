import { buildHomebaseModules } from "../../SRC/DATA/HOMEBASE_MODULES.js";
const rand = (a,b)=>a+Math.random()*(b-a);
const dist2 = (ax,ay,bx,by)=>{ const dx=ax-bx, dy=ay-by; return dx*dx+dy*dy; };

export function getZoneSpawns(WORLD) {
  const pad = 300;
  const N = 50;

  const minDist = 0;
  const minDist2 = minDist * minDist;

  const camps = [];
  let tries = 0;
  const maxTries = 6000;

  // ✅ Quotas EXACTS : 100 Cubikon + 400 Protegit
  const quota = [
    { type: "npc_StreuneR8", left: 35 },
    { type: "npc_Boss_StreuneR8", left: 15 },
  ];

  function pickQuotaType() {
    const total = quota.reduce((s, q) => s + Math.max(0, q.left), 0);
    if (total <= 0) return "npc_StreuneR"; // fallback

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
    return "npc_StreuneR";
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

  return camps;
}

export function getZonePortals(WORLD) {
  return [
    {
      id: "p_38_to_36",
      x: 1083,
      y: 5900,
      r: 260,
      toMap: "3-6",
      toPortal: "p_36_to_38",
    },
    {
      id: "p_38_to_37",
      x: 1083,
      y: 1000,
      r: 260,
      toMap: "3-7",
      toPortal: "p_37_to_38",
    },
    {
      id: "p_38_to_3BL",
      x: 6111,
      y: 5667,
      r: 260,
      toMap: "3-BL",
      toPortal: "p_3BL_to_38",
    },
  ];
}

export function getZoneSafeModules(WORLD) {
  // ✅ coin haut-gauche (position du bloc)
  const baseX = 800;
  const baseY = 800;

  // ============================================================
  // ✅ MODULES : tu règles ici w/h (taille affichée en jeu)
  // x,y = CENTRE du module
  // ============================================================
  // QG officiel au centre + 4 modules en croix (SRC/DATA/HOMEBASE_MODULES.js).
  const modules = buildHomebaseModules("VRU", "OUTPOST", 9500, 3500);

  // ============================================================
  // ✅ ZONE RONDE auto (englobe les modules)
  // ============================================================
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const m of modules.filter(item => String(item.id).startsWith("CENTRE_"))) {
    minX = Math.min(minX, m.x - m.w / 2);
    minY = Math.min(minY, m.y - m.h / 2);
    maxX = Math.max(maxX, m.x + m.w / 2);
    maxY = Math.max(maxY, m.y + m.h / 2);
  }

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;

  const halfW = (maxX - minX) / 2;
  const halfH = (maxY - minY) / 2;

  const margin = 800;
  // Rayon d'origine conservé (calculé sur l'ancien CENTRE.png 571x1155).
  const r = Math.hypot(571 / 2, 1155 / 2) + margin;

  const zone = { kind: "circle", x: cx, y: cy, r };

  // ============================================================
  // ✅ BEACONS : TU RÈGLES LA TAILLE ICI (comme les modules)
  //
  // IMPORTANT :
  // - imgW/imgH = taille du fichier (INFO seulement)
  // - w/h = taille AFFICHÉE en jeu (ce que tu veux contrôler)
  // - si changer w/h ne change rien à l’écran => ton renderer ignore w/h
  // ============================================================
  const BEACON = {
    // Tourelles officielles : BEACON_SMALL_VRU = petite, BEACON_VRU = grande
    // (même cadre 90x165, même centre : le rond ne bouge pas). Le motif se
    // répète autour du cercle, ex. alterné : ["BEACON_VRU", "BEACON_SMALL_VRU"].
    pattern: ["BEACON_VRU", "BEACON_SMALL_VRU", "BEACON_SMALL_VRU", "BEACON_SMALL_VRU"], // 1 grande + 3 petites (28 = 7 x 4)

    // taille du PNG (info/debug)
    imgW: 90,
    imgH: 165,

    // ✅ taille affichée en jeu (mets ici ce que tu veux)
    w: 90,
    h: 165,

    count: 28,
    
    radius: null,      // si null => suit zone.r
    offset: 0,         // ajout au rayon final (ex: 120)
  };

  const beacons = [];
  for (let i = 0; i < BEACON.count; i++) {
    const a = (i / BEACON.count) * Math.PI * 2;
    const rr = zone.r + BEACON.offset;

    beacons.push({
      id: `b${i + 1}`,
      x: zone.x + Math.cos(a) * rr,
      y: zone.y + Math.sin(a) * rr,
      spr: BEACON.pattern[i % BEACON.pattern.length],

      // ✅ taille affichée (comme modules)
      w: BEACON.w,
      h: BEACON.h,

      // ✅ info source (debug)
      imgW: BEACON.imgW,
      imgH: BEACON.imgH,
    });
  }

  return { zone, modules, beacons };
}
