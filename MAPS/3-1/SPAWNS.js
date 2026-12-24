import { buildHomebaseModules } from "../../SRC/DATA/HOMEBASE_MODULES.js";
const rand = (a,b)=>a+Math.random()*(b-a);

const dist2 = (ax,ay,bx,by)=>{ const dx=ax-bx, dy=ay-by; return dx*dx+dy*dy; };



export function getZoneSpawns(WORLD) {

  const pad = 300;

  const N = 51;



  const minDist = 0;

  const minDist2 = minDist * minDist;



  const camps = [];

  let tries = 0;

  const maxTries = 6000;



  // ? Quotas EXACTS : 100 Cubikon + 400 Protegit

  const quota = [

    { type: "npc_Streuner", left: 30 },
    { type: "npc_Streuner_Recruit", left: 10 },

    { type: "npc_Streuner_Aider", left: 10 },

    { type: "npc_Boss_Streuner_Recruit", left: 1 },

  ];



  function pickQuotaType() {

    const total = quota.reduce((s, q) => s + Math.max(0, q.left), 0);

    if (total <= 0) return "npc_Streuner"; // fallback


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

    return "npc_Streuner";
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

      id: "p_31_to_32",

      x: 1083,

      y: 1000,

      r: 260,

      toMap: "3-2",

      toPortal: "p_32_to_31",

    },

    {

      id: "p_11_to_alpha",

      x: 7750,

      y: 6500,

      r: 260,

      toMap: "alpha",

 sprites: {

    idle: {

      src: "ASSETS/ALPHA_PORTAL/DESACTIVE.png",

      w: 500,

      h: 500,

      yOff: 0,

    },



    open: {

      src: "ASSETS/ALPHA_PORTAL/ACTIVE.png",

      w: 500,

      h: 500,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/ALPHA_PORTAL/JUMP.png",

      w: 500,

      h: 500,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    {

      id: "p_11_to_beta",
      x: 8075,
      y: 4075,
      r: 260,

      toMap: "beta",

 sprites: {

    idle: {

      src: "ASSETS/BETA_PORTAL/DESACTIVE.png",

      w: 437,

      h: 456,

      yOff: 0,

    },



    open: {

      src: "ASSETS/BETA_PORTAL/ACTIVE.png",

      w: 437,

      h: 456,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/BETA_PORTAL/JUMP.png",

      w: 437,

      h: 456,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    {

      id: "p_11_to_gamma",

      x: 10500,

      y: 3750,

      r: 260,

      toMap: "gamma",

 sprites: {

    idle: {

      src: "ASSETS/GAMMA_PORTAL/DESACTIVE.png",

      w: 360,

      h: 421,

      yOff: 0,

    },



    open: {

      src: "ASSETS/GAMMA_PORTAL/ACTIVE.png",

      w: 360,

      h: 421,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/GAMMA_PORTAL/JUMP.png",

      w: 360,

      h: 421,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    {

      id: "p_11_to_delta",

      x: 6854,

      y: 5639,

      r: 260,

      toMap: "delta",

 sprites: {

    idle: {

      src: "ASSETS/DELTA_PORTAL/DESACTIVE.png",

      w: 400,

      h: 560,

      yOff: 0,

    },



    open: {

      src: "ASSETS/DELTA_PORTAL/ACTIVE.png",

      w: 400,

      h: 560,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/DELTA_PORTAL/JUMP.png",

      w: 400,

      h: 560,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    {

      id: "p_11_to_epsilon",

      x: 7182,

      y: 4215,

      r: 260,

      toMap: "epsilon",

 sprites: {

    idle: {

      src: "ASSETS/EPSILON_PORTAL/DESACTIVE.png",

      w: 406,

      h: 474,

      yOff: 0,

    },



    open: {

      src: "ASSETS/EPSILON_PORTAL/ACTIVE.png",

      w: 406,

      h: 474,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/EPSILON_PORTAL/JUMP.png",

      w: 406,

      h: 474,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    {

      id: "p_11_to_zeta",

      x: 8215,

      y: 3182,

      r: 260,

      toMap: "zeta",

 sprites: {

    idle: {

      src: "ASSETS/ZETA_PORTAL/DESACTIVE.png",

      w: 498,

      h: 490,

      yOff: 0,

    },



    open: {

      src: "ASSETS/ZETA_PORTAL/ACTIVE.png",

      w: 498,

      h: 490,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/ZETA_PORTAL/JUMP.png",

      w: 498,

      h: 490,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    {

      id: "p_11_to_kappa",

      x: 9639,

      y: 2854,

      r: 260,

      toMap: "kappa",

 sprites: {

    idle: {

      src: "ASSETS/KAPPA_PORTAL/DESACTIVE.png",

      w: 407,

      h: 427,

      yOff: 0,

    },



    open: {

      src: "ASSETS/KAPPA_PORTAL/ACTIVE.png",

      w: 407,

      h: 427,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/KAPPA_PORTAL/JUMP.png",

      w: 407,

      h: 427,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    {

      id: "p_11_to_lambda",

      x: 6380,

      y: 6574,

      r: 260,

      toMap: "lambda",

 sprites: {

    idle: {

      src: "ASSETS/LAMBDA_PORTAL/DESACTIVE.png",

      w: 402,

      h: 401,

      yOff: 0,

    },



    open: {

      src: "ASSETS/LAMBDA_PORTAL/ACTIVE.png",

      w: 402,

      h: 401,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/LAMBDA_PORTAL/JUMP.png",

      w: 402,

      h: 401,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    {

      id: "p_11_to_omicron",

      x: 6285,

      y: 4758,

      r: 260,

      toMap: "omicron",

 sprites: {

    idle: {

      src: "ASSETS/RESSOURCES_PORTAL/PORTAIL_RESSOURCES_DESACTIVE.png",

      w: 560,

      h: 560,

      yOff: 0,

    },



    open: {

      src: "ASSETS/RESSOURCES_PORTAL/PORTAIL_RESSOURCES_ACTIVE.png",

      w: 560,

      h: 560,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/RESSOURCES_PORTAL/PORTAIL_RESSOURCES_JUMP.png",

      w: 560,

      h: 560,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    // GG Hades (raid de groupe 3 à 10) : visible seulement si la gate est
    // construite (posée) ou en cours, comme les autres Galaxy Gates.
    {
      id: "p_31_to_hades",
      x: 7167,
      y: 3167,
      r: 260,
      toMap: "hades",
      toPortal: "p_hades_return",
    },
    {

      id: "p_11_to_kronos",

      x: 8758,

      y: 2285,

      r: 260,

      toMap: "kronos",

    },

    {

      id: "p_11_to_awakened",

      x: 6601,

      y: 2601,

      r: 260,

      toMap: "awakened",

  sprites: {

    idle: {

      src: "ASSETS/PORTAL/AWAKENED/DESACTIVE.png",

      w: 512,

      h: 512,

      yOff: 0,

    },



    open: {

      src: "ASSETS/PORTAL/AWAKENED/ACTIVE.png",

      w: 512,

      h: 512,

      yOff: 0,

    },



    jump: {

      src: "ASSETS/PORTAL/AWAKENED/JUMP.png",

      w: 512,

      h: 512,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

  },

    },

    {

      id: "p_31_to_eternal",

      x: 10574,

      y: 2380,

      r: 260,

      toMap: "eternal",

      // ✅ coût payé au bouton du panneau (1 CPU = gate posée), entrée libre.

  sprites: {

    idle: {

      src: "ASSETS/ETERNAL_PORTAL/DESACTIVE.png",

      w: 320,

      h: 320,

      yOff: 0,

    },

    // ✅ comme les autres portails : ACTIVE fixe avec respiration par-dessus
    // DESACTIVE (gérée par le moteur). L'anim 79 frames ne joue QUE au saut.
    open: {

      src: "ASSETS/ETERNAL_PORTAL/ACTIVE.png",

      w: 320,

      h: 320,

      yOff: 0,

      // ✅ respiration 2x plus rapide que les autres portails (2.4 s par défaut).
      breathePeriod: 1.2,

    },

    jump: {

      src: "ASSETS/ETERNAL_PORTAL/JUMP.png",

      w: 320,

      h: 320,

      yOff: 0,

      scale: 1,

      spinSpeed: 0,

      alpha: 1,

    },

    jumpFx: {

      path: "ASSETS/ETERNAL_PORTAL/JUMP_FX/",

      firstNumber: 1,

      ext: ".png",

      frames: 78,

      fps: 40,

      w: 350,

      h: 350,

    },

  },

    },

  ];
}


export function getZoneSafeModules(WORLD) {

  // ? coin haut-gauche (position du bloc)

  const baseX = 800;

  const baseY = 800;



  // QG officiel au centre + 4 modules en croix (SRC/DATA/HOMEBASE_MODULES.js).
  const modules = buildHomebaseModules("VRU", "HOME", 9500, 5500);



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



  const margin = 800; // Zone autour de la base

  // Rayon d'origine conservé (calculé sur l'ancien CENTRE.png 571x1155).
  const r = Math.hypot(571 / 2, 1155 / 2) + margin;



  const zone = { kind: "circle", x: cx, y: cy, r };



  const BEACON = {

    // Tourelles officielles : BEACON_SMALL_VRU = petite, BEACON_VRU = grande
    // (même cadre 90x165, même centre : le rond ne bouge pas). Le motif se
    // répète autour du cercle, ex. alterné : ["BEACON_VRU", "BEACON_SMALL_VRU"].
    pattern: ["BEACON_VRU", "BEACON_SMALL_VRU", "BEACON_SMALL_VRU", "BEACON_SMALL_VRU"], // 1 grande + 3 petites (28 = 7 x 4)



    imgW: 90,

    imgH: 165,



    w: 90,
    h: 165,



    count: 28,

    

    radius: null, 

    offset: 0,         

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



      w: BEACON.w,

      h: BEACON.h,



      imgW: BEACON.imgW,

      imgH: BEACON.imgH,

    });

  }



  return { zone, modules, beacons };

}

