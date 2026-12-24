"use strict";

// SRC/CORE/FIREWORKS_SHOW.js — Feux d'artifice du spectacle (map "fireworks").
// Moteur de particules propre au spectacle (aucun sprite) : toutes les fusées
// partent du bas au centre de l'écran (pas de tir) et s'ouvrent en bombes
// pleines (sphères remplies, pas seulement un contour), avec étoiles qui
// changent de couleur et paillettes scintillantes. Effets au sol (fontaines,
// mines, chandelles) groupés au centre. Dessiné en coordonnées écran (px CSS),
// en mode additif : les étoiles se mélangent et brillent.
// Sons : explosion au moment exact de l'éclatement, sifflement au départ
// des fusées et crépitement synthétisés (Web Audio).

const TAU = Math.PI * 2;
const MAX_PARTICLES = 8000;
// Traînées, paillettes et étincelles décoratives : coupées au-delà de ce
// seuil, pour que les étoiles des explosions passent toujours.
const DECOR_LIMIT = MAX_PARTICLES * 0.62;

const PALETTE = Object.freeze({
  red: "#ff3b3b", orange: "#ff962e", gold: "#ffcf5c", yellow: "#fff36b", green: "#43ff74",
  cyan: "#3ff0ff", blue: "#4f7dff", purple: "#b65cff", pink: "#ff5cc6", white: "#ffffff", silver: "#d8e4ff",
  lime: "#b8ff3b", violet: "#e08bff", teal: "#2fffc8",
});
const COLORS = ["red", "orange", "gold", "yellow", "green", "cyan", "blue", "purple", "pink", "white", "lime", "violet", "teal"];
// Thèmes de couleurs par moment du spectacle (évite la répétition).
const THEMES = Object.freeze({
  all: COLORS,
  warm: ["red", "orange", "gold", "yellow", "pink"],
  cold: ["cyan", "blue", "purple", "white", "teal", "violet"],
  xmas: ["red", "green", "gold", "white", "lime"],
  candy: ["pink", "violet", "cyan", "yellow", "lime", "white"],
  royal: ["purple", "gold", "blue", "white", "violet"],
});

function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

// Étoile lumineuse : cœur blanc, couleur, halo qui s'éteint.
function glowSprite(hex) {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d");
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.22, hex);
  gr.addColorStop(0.5, rgba(hex, 0.36));
  gr.addColorStop(1, rgba(hex, 0));
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return c;
}

export function createFireworksShow(audio = {}) {
  const sprites = new Map();
  const sprite = (c) => {
    let s = sprites.get(c);
    if (!s) { s = glowSprite(PALETTE[c] || c); sprites.set(c, s); }
    return s;
  };
  let seed = 20261224;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = (list) => list[Math.floor(rnd() * list.length)];
  let theme = THEMES.all;
  const color = () => pick(theme);
  // Une couleur du thème courant différente de c.
  const color2 = (c) => { let d = color(); for (let i = 0; i < 4 && d === c; i++) d = color(); return d; };

  const parts = [];
  const rockets = [];
  const fountains = [];
  const flashes = [];
  const timers = [];
  let t = 0;
  let W = 1280, H = 720, k = 1;
  let cues = [];
  let next = 0;
  let lastLaunchSound = -1;

  const G = () => 150 * k; // gravité (px/s²)
  const CX = () => W * 0.5;

  // ---------- particules ----------
  function star(x, y, vx, vy, o = {}) {
    if (parts.length >= MAX_PARTICLES) return null;
    const p = {
      x, y, vx, vy, age: 0, life: o.life ?? 1.6, c: o.c ?? "white", c2: o.c2 ?? null, size: o.size ?? 2.4 * k,
      drag: o.drag ?? 1.6, grav: o.grav ?? 1, trail: o.trail ?? 0, trailC: o.trailC ?? "gold", trailT: rnd() * 0.05,
      glitter: o.glitter ?? null, glitterT: 0, strobe: o.strobe === true, flick: o.flick === true, twinkle: o.twinkle === true,
      split: o.split ?? null, crackle: o.crackle === true, phase: rnd() * TAU,
    };
    parts.push(p);
    return p;
  }

  function flash(x, y, r, c, life = 0.28) {
    flashes.push({ x, y, r, c, age: 0, life });
  }

  function schedule(delay, fn) {
    timers.push({ at: t + delay, fn });
  }

  // ---------- sons ----------
  const pan = (x) => Math.max(-1, Math.min(1, (x / Math.max(1, W) - 0.5) * 1.4));
  function boom(x, size = 1) {
    try { audio.boom?.(pan(x), size); } catch {}
  }
  function pop(x) {
    try { audio.pop?.(pan(x)); } catch {}
  }
  function launchSound(x) {
    if (t - lastLaunchSound < 0.09) return;
    lastLaunchSound = t;
    try { audio.launch?.(pan(x)); } catch {}
  }
  function crackleSound(x) {
    try { audio.crackle?.(pan(x)); } catch {}
  }

  // ---------- bombes ----------
  // Sphère pleine : direction aléatoire sur une sphère 3D projetée à plat
  // (le disque est rempli jusqu'au centre), plus un cœur de vitesse réduite.
  // R = rayon visuel (px) ; vitesse initiale = R × traînée (déplacement ≈ v / drag).
  function sphere(n, R, D, mk) {
    for (let i = 0; i < n; i++) {
      const u = rnd() * 2 - 1, a = rnd() * TAU, r2 = Math.sqrt(1 - u * u);
      const core = rnd() < 0.22 ? 0.25 + rnd() * 0.5 : 0.88 + rnd() * 0.12;
      const sp = R * D * r2 * core;
      mk(Math.cos(a) * sp, Math.sin(a) * sp, i);
    }
  }
  const GLITTER = (c = "gold") => ({ c, every: 0.055 });

  const SHELLS = {
    // Pivoine pleine, les étoiles virent d'une couleur à l'autre.
    peony(x, y, s) {
      const D = 1.7, gl = s.glitter ? GLITTER(s.glitter) : null;
      sphere(Math.round(s.R * 0.85), s.R, D, (vx, vy, i) =>
        star(x, y, vx, vy, { life: 1.4 + rnd() * 0.6, c: s.c, c2: s.c2, size: 2.5 * k, drag: D, grav: 0.85, flick: true, glitter: gl && i % 3 === 0 ? gl : null }));
    },
    // Dahlia arc-en-ciel : secteurs de couleurs, plein, pailleté.
    rainbow(x, y, s) {
      const D = 1.7, cols = [...theme];
      const rot = rnd() * TAU;
      sphere(Math.round(s.R * 0.95), s.R, D, (vx, vy, i) => {
        const a = (Math.atan2(vy, vx) - rot + TAU * 2) % TAU;
        const c = cols[Math.floor(a / TAU * cols.length) % cols.length];
        star(x, y, vx, vy, { life: 1.5 + rnd() * 0.6, c, c2: i % 4 === 0 ? "white" : null, size: 2.5 * k, drag: D, grav: 0.85, flick: true, glitter: i % 4 === 1 ? GLITTER("white") : null });
      });
    },
    // Chrysanthème : plein, chaque étoile laisse une traînée.
    chrys(x, y, s) {
      const D = 1.6;
      sphere(Math.round(s.R * 0.6), s.R, D, (vx, vy) =>
        star(x, y, vx, vy, { life: 1.6 + rnd() * 0.5, c: s.c, c2: s.c2, size: 2.4 * k, drag: D, grav: 0.95, trail: 0.035, trailC: s.c2 || "gold" }));
    },
    // Double cœur : petite sphère d'une couleur dans une grande d'une autre.
    pistil(x, y, s) {
      SHELLS.peony(x, y, { R: s.R * 0.5, c: s.c2 || "white", glitter: "white" });
      SHELLS.peony(x, y, { R: s.R, c: s.c, c2: s.c3 });
    },
    // Kamuro : grande méduse dorée pailletée qui retombe lentement.
    kamuro(x, y, s) {
      const D = 2.2;
      sphere(Math.round(s.R * 0.55), s.R, D, (vx, vy) =>
        star(x, y, vx, vy, { life: 2.8 + rnd() * 1, c: s.c || "gold", size: 2.6 * k, drag: D, grav: 1.25, glitter: GLITTER(s.c === "silver" ? "white" : "gold"), trail: 0.05, trailC: s.c || "gold" }));
    },
    willow(x, y, s) {
      const D = 2.4;
      sphere(Math.round(s.R * 0.5), s.R, D, (vx, vy) =>
        star(x, y, vx, vy, { life: 3 + rnd() * 1.2, c: s.c || "gold", size: 2 * k, drag: D, grav: 1.5, trail: 0.04, trailC: s.c || "gold" }));
    },
    // Boule à paillettes : nuage plein de scintillements, cœur coloré.
    glitterball(x, y, s) {
      const D = 1.8;
      sphere(Math.round(s.R * 0.9), s.R, D, (vx, vy, i) =>
        star(x, y, vx, vy, { life: 1.8 + rnd() * 0.8, c: i % 2 ? (s.c || "gold") : "white", size: 2 * k, drag: D, grav: 0.7, twinkle: true }));
      SHELLS.peony(x, y, { R: s.R * 0.35, c: s.c2 || color() });
    },
    palm(x, y, s) {
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd() * 0.2;
        const sp = s.R * 1.4;
        star(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { life: 1.6 + rnd() * 0.3, c: s.c, size: 3.6 * k, drag: 1.4, grav: 1.1, trail: 0.012, trailC: s.c2 || s.c, glitter: GLITTER("gold") });
      }
      SHELLS.peony(x, y, { R: s.R * 0.3, c: s.c2 || "gold" });
    },
    // Grosse pivoine : très large, dense, cœur pailleté d'une autre couleur.
    bigpeony(x, y, s) {
      const D = 1.65;
      sphere(Math.round(s.R * 0.95), s.R, D, (vx, vy, i) =>
        star(x, y, vx, vy, { life: 1.9 + rnd() * 0.7, c: s.c, c2: s.c3, size: 2.8 * k, drag: D, grav: 0.8, flick: true, glitter: i % 4 === 0 ? GLITTER("gold") : null }));
      SHELLS.peony(x, y, { R: s.R * 0.42, c: s.c2 || "white", glitter: "white" });
    },
    crossette(x, y, s) {
      const n = 8;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + rnd() * 0.3;
        const sp = s.R * 1.5;
        star(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { life: 0.6, c: s.c, size: 3 * k, drag: 1.5, grav: 0.9, trail: 0.02, trailC: s.c, split: { c: s.c2 || s.c } });
      }
      SHELLS.peony(x, y, { R: s.R * 0.3, c: s.c2 || "white" });
    },
    strobe(x, y, s) {
      const D = 1.8;
      sphere(Math.round(s.R * 0.6), s.R, D, (vx, vy) =>
        star(x, y, vx, vy, { life: 2 + rnd() * 0.8, c: s.c || "silver", size: 2.6 * k, drag: D, grav: 0.8, strobe: true }));
    },
    crackle(x, y, s) {
      const D = 1.8;
      sphere(Math.round(s.R * 0.55), s.R, D, (vx, vy) =>
        star(x, y, vx, vy, { life: 1 + rnd() * 0.3, c: "gold", size: 2.2 * k, drag: D, grav: 1, trail: 0.05, trailC: "gold", crackle: true }));
      schedule(1, () => crackleSound(x));
    },
    // Étoile à 5 branches, remplie de paillettes.
    starshape(x, y, s) {
      const D = 1.6, rot = -Math.PI / 2 + (rnd() - 0.5) * 0.4, per = 16;
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = rot + (i / 10) * TAU, r = i % 2 ? 0.42 : 1;
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      for (let i = 0; i < 10; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % 10];
        for (let j = 0; j < per; j++) {
          const f = j / per, sp = s.R * D;
          star(x, y, (ax + (bx - ax) * f) * sp, (ay + (by - ay) * f) * sp, { life: 1.8, c: s.c, c2: s.c3, size: 2.6 * k, drag: D, grav: 0.35 });
        }
      }
      for (let i = 0; i < 50; i++) {
        const a = rnd() * TAU, r = Math.sqrt(rnd()) * s.R * D * 0.4;
        star(x, y, Math.cos(a) * r, Math.sin(a) * r, { life: 1.6 + rnd() * 0.4, c: i % 2 ? (s.c2 || "white") : "white", size: 1.9 * k, drag: D, grav: 0.35, twinkle: true });
      }
    },
    // Cœur : étoiles posées sur une courbe en cœur, rempli de paillettes.
    heart(x, y, s) {
      const n = 70, D = 1.6, sc = s.R * D / 17;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        const hx = 16 * Math.sin(a) ** 3;
        const hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
        star(x, y, hx * sc, hy * sc, { life: 1.7, c: s.c || "pink", size: 2.6 * k, drag: D, grav: 0.35 });
      }
      for (let i = 0; i < 40; i++) {
        const a = rnd() * TAU, r = Math.sqrt(rnd()) * s.R * D * 0.45;
        star(x, y, Math.cos(a) * r, Math.sin(a) * r, { life: 1.5 + rnd() * 0.4, c: "white", size: 1.8 * k, drag: D, grav: 0.35, twinkle: true });
      }
    },
    salute(x, y, s) {
      flash(x, y, s.R * 2.2, "white", 0.35);
      for (let i = 0; i < 40; i++) {
        const a = rnd() * TAU, sp = s.R * 3 * rnd();
        star(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { life: 0.35 + rnd() * 0.2, c: "white", size: 2 * k, drag: 4, grav: 0.3 });
      }
    },
  };

  function burst(shell, x, y) {
    const fn = SHELLS[shell.type] || SHELLS.peony;
    if (shell.type !== "salute") flash(x, y, shell.R * 1.2, shell.c || "white", 0.28);
    boom(x, shell.type === "salute" ? 1.4 : shell.R / (220 * k));
    fn(x, y, shell);
  }

  // ---------- fusées ----------
  // Toutes partent du bas au centre. xf : point d'éclatement (0-1 de la
  // largeur), hf : hauteur d'éclatement (0 = haut).
  function launch(xf, hf, shell, o = {}) {
    const x0 = CX() + (rnd() - 0.5) * 0.04 * W;
    const sh = { ...shell, R: (shell.R ?? 200) * k };
    const dist = Math.hypot(xf * W - x0, H - hf * H) / Math.max(1, H);
    rockets.push({ x0, y0: H + 6, x1: xf * W, y1: hf * H, t: 0, dur: o.dur ?? (0.9 + dist * 0.55 + rnd() * 0.2), shell: sh });
    launchSound(x0);
  }

  // ---------- sol (tout au centre) ----------
  function fountain(dx, dur, c = "gold", power = 1) {
    fountains.push({ xf: 0.5 + dx, until: t + dur, c, power, acc: 0 });
  }
  // Mine : gerbe d'étoiles depuis le centre, inclinée de tilt (rad).
  function mine(c = "mix", tilt = 0, n = 50) {
    const x = CX() + (rnd() - 0.5) * 0.03 * W, y = H + 2;
    pop(x);
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + tilt + (rnd() - 0.5) * 0.7;
      const sp = 600 * k * (0.55 + 0.45 * rnd());
      star(x, y, Math.cos(a) * sp, Math.sin(a) * sp, { life: 1.2 + rnd() * 0.5, c: c === "mix" ? color() : c, size: 2.6 * k, drag: 1.3, grav: 1.4, trail: 0.05, trailC: "gold", glitter: i % 4 === 0 ? GLITTER("white") : null });
    }
  }
  // Chandelle romaine : boules tirées depuis le centre, angle tilt (rad).
  function candle(c, count = 6, interval = 0.6, tilt = 0) {
    for (let i = 0; i < count; i++) {
      schedule(i * interval, () => {
        const x = CX();
        pop(x);
        const a = -Math.PI / 2 + tilt + (rnd() - 0.5) * 0.06, sp = 720 * k * (0.9 + 0.2 * rnd());
        const cc = c === "mix" ? color() : c;
        star(x, H + 2, Math.cos(a) * sp, Math.sin(a) * sp,
          { life: 1.3, c: cc, size: 4 * k, drag: 0.8, grav: 1.25, trail: 0.018, trailC: cc, glitter: GLITTER("gold") });
      });
    }
  }

  // ---------- chorégraphie (~4 min 30) ----------
  function cue(at, fn) { cues.push({ at, fn }); }
  const useTheme = (at, name) => cue(at, () => { theme = THEMES[name] || THEMES.all; });
  const shell = (type, R, c, c2, c3) => ({ type, R, c: c ?? color(), c2, c3 });
  // Bombe aux couleurs du thème, qui change de couleur une fois sur deux.
  const colorful = (type, R) => () => { const c = color(); return shell(type, R, c, rnd() < 0.55 ? color2(c) : null, color2(c)); };
  const H_HIGH = () => 0.12 + rnd() * 0.1;
  const H_MID = () => 0.2 + rnd() * 0.16;
  const one = (at, xf, hf, mk) => cue(at, () => launch(xf, hf, typeof mk === "function" ? mk() : mk));
  // Paire symétrique autour du centre.
  const pair = (at, dx, hf, mk) => cue(at, () => {
    const s = typeof mk === "function" ? mk() : mk;
    launch(0.5 - dx, hf, s); launch(0.5 + dx, hf, { ...s });
  });
  // Couronne : bombes en V depuis le centre, qui éclatent ensemble.
  const crown = (at, n, spread, hf, mk) => cue(at, () => {
    for (let i = 0; i < n; i++) {
      const f = n === 1 ? 0.5 : i / (n - 1);
      const xf = 0.5 + (f - 0.5) * spread * 2;
      const h = typeof hf === "function" ? hf(f) : hf;
      launch(xf, h, mk(i, f), { dur: 1.25 });
    }
  });
  // Pluie aléatoire de bombes : cadence rateA → rateB (/s).
  function barrage(t0, t1, rateA, rateB, types, size = [160, 260], spread = 0.36) {
    for (let at = t0; at < t1;) {
      const type = pick(types);
      const R = size[0] + rnd() * (size[1] - size[0]);
      const xf = 0.5 + (rnd() * 2 - 1) * spread, hf = R > 240 ? H_HIGH() : H_MID();
      cue(at, () => launch(xf, hf, colorful(type, R)()));
      const rate = rateA + (rateB - rateA) * ((at - t0) / Math.max(0.01, t1 - t0));
      at += (0.6 + rnd() * 0.8) / Math.max(0.1, rate);
    }
  }
  const saluteRoll = (t0, n, gap) => {
    for (let i = 0; i < n; i++) cue(t0 + i * gap, () => launch(0.3 + rnd() * 0.4, 0.18 + rnd() * 0.14, shell("salute", 170), { dur: 0.85 }));
  };

  const FULL = ["peony", "peony", "rainbow", "pistil", "chrys", "glitterball", "bigpeony", "kamuro"];
  const SPARK = ["glitterball", "kamuro", "crossette", "palm", "peony", "pistil"];

  function buildCues() {
    cues = [];
    // 1. Crescendo (0-32 s) : une fontaine, puis une bombe, puis deux, puis
    // de plus en plus, jusqu'à la première vraie salve.
    useTheme(0, "warm");
    cue(0, () => fountain(0, 30, "gold", 0.8));
    one(2.5, 0.5, 0.3, shell("peony", 170, "gold", "orange"));
    one(6, 0.42, 0.28, shell("peony", 190, "red", "gold"));
    one(8.5, 0.58, 0.28, shell("peony", 190, "orange", "yellow"));
    one(11.5, 0.5, 0.2, shell("chrys", 220, "gold", "red"));
    pair(14.5, 0.14, 0.27, () => shell("pistil", 200, "red", "yellow", "orange"));
    cue(16, () => candle("mix", 6, 0.45, 0));
    one(18, 0.5, 0.17, shell("glitterball", 250, "gold", "red"));
    barrage(19.5, 29, 0.7, 1.6, ["peony", "chrys", "pistil"], [170, 230], 0.26);
    cue(23, () => { fountain(-0.05, 20, "silver", 0.9); fountain(0.05, 20, "silver", 0.9); });
    crown(29.5, 3, 0.2, 0.2, () => shell("rainbow", 250));
    one(31, 0.5, 0.13, shell("kamuro", 320, "gold"));
    // 2. Couleurs (33-60 s) : bombes pleines aux couleurs vives, cadence moyenne.
    useTheme(33, "candy");
    barrage(33, 59, 1.5, 2.2, FULL, [180, 270]);
    for (let at = 36; at < 59; at += 5.5) cue(at, () => mine("mix", (rnd() - 0.5) * 0.6));
    pair(40, 0.25, 0.2, colorful("starshape", 240));
    one(46, 0.5, 0.15, shell("heart", 220, "pink"));
    pair(52, 0.18, 0.18, colorful("glitterball", 250));
    // 3. Calme (60-76 s) : saules et kamuros qui tombent lentement.
    useTheme(60, "royal");
    one(61, 0.5, 0.14, shell("kamuro", 340, "gold"));
    one(65, 0.35, 0.2, shell("strobe", 230, "silver"));
    one(67, 0.65, 0.2, shell("strobe", 230, "silver"));
    cue(69, () => fountain(0, 7, "silver", 0.7));
    pair(71, 0.2, 0.16, () => shell("willow", 300, "gold"));
    one(74.5, 0.5, 0.22, shell("pistil", 230, "purple", "gold", "violet"));
    // 4. Couronnes (77-108 s) : formes symétriques depuis le centre.
    useTheme(77, "cold");
    crown(77, 3, 0.18, 0.22, colorful("peony", 210));
    crown(80, 5, 0.3, (f) => 0.16 + Math.abs(f - 0.5) * 0.18, colorful("chrys", 200));
    barrage(81, 107, 1.2, 2.2, ["peony", "bigpeony", "pistil", "rainbow"], [180, 250]);
    pair(85, 0.3, 0.24, colorful("palm", 230));
    crown(89, 7, 0.36, (f) => 0.3 - Math.sin(f * Math.PI) * 0.15, (i) => shell("peony", 190, ["cyan", "blue", "purple", "white", "purple", "blue", "cyan"][i], "white"));
    cue(92, () => { candle("cyan", 6, 0.35, -0.35); candle("violet", 6, 0.35, 0.35); });
    one(95, 0.5, 0.12, shell("rainbow", 330));
    crown(99, 5, 0.32, 0.18, colorful("crossette", 200));
    cue(101, () => { mine("white", -0.45); mine("white", 0.45); });
    crown(104, 3, 0.25, 0.14, () => shell("glitterball", 280, "silver", "cyan"));
    // 5. Calme (108-122 s) : cœurs, chandelles en éventail.
    useTheme(108, "xmas");
    one(109, 0.5, 0.18, shell("heart", 240, "red"));
    cue(112, () => { candle("red", 5, 0.6, -0.2); candle("green", 5, 0.6, 0.2); });
    pair(116, 0.22, 0.2, () => shell("kamuro", 280, "gold"));
    one(120, 0.5, 0.24, shell("starshape", 240, "gold", "white"));
    // 6. Tempête de couleurs (122-160 s) : ça monte, ça pète beaucoup.
    useTheme(122, "all");
    barrage(122, 158, 2.2, 3.8, [...FULL, "crossette", "bigpeony", "palm"], [180, 290]);
    for (let at = 124; at < 158; at += 3) cue(at, () => mine("mix", (rnd() - 0.5) * 0.8));
    cue(124, () => { fountain(-0.08, 34, "gold", 1.1); fountain(0, 34, "white", 1.2); fountain(0.08, 34, "gold", 1.1); });
    for (const at of [130, 142, 154]) crown(at, 5, 0.34, 0.17, colorful("pistil", 240));
    for (const at of [136, 148]) one(at, 0.5, 0.12, shell("bigpeony", 340, "gold", "white"));
    saluteRoll(156, 4, 0.3);
    // 7. Calme (160-175 s) : crépitants et stroboscopes géants.
    useTheme(160, "cold");
    one(161, 0.5, 0.2, shell("crackle", 260));
    pair(165, 0.25, 0.18, () => shell("strobe", 280, "silver"));
    one(169, 0.5, 0.13, shell("kamuro", 360, "silver"));
    one(173, 0.5, 0.25, shell("glitterball", 230, "white", "blue"));
    // 8. Paillettes (175-205 s) : tout scintille, or et argent avec des couleurs.
    useTheme(175, "royal");
    barrage(175, 203, 1.8, 2.8, SPARK, [190, 290]);
    for (let at = 178; at < 203; at += 6) crown(at, 3, 0.22, 0.16, () => shell("glitterball", 260, pick(["gold", "silver"]), color()));
    cue(182, () => { candle("gold", 8, 0.3, -0.3); candle("gold", 8, 0.3, 0.3); });
    for (let at = 186; at < 203; at += 4) cue(at, () => { mine("gold", -0.3, 40); mine("silver", 0.3, 40); });
    one(196, 0.5, 0.12, shell("rainbow", 340));
    // 9. Grand calme (205-218 s) : trois saules géants, puis un cœur.
    useTheme(205, "warm");
    one(206, 0.5, 0.12, shell("willow", 360, "gold"));
    pair(209, 0.26, 0.16, () => shell("willow", 320, "gold"));
    one(214, 0.5, 0.22, shell("heart", 220, "gold"));
    // 10. Montée (218-245 s) : la cadence grimpe, saluts de plus en plus serrés.
    useTheme(218, "all");
    barrage(218, 245, 1.5, 5.5, [...FULL, "starshape", "crossette", "palm", "crackle"], [180, 300]);
    for (let at = 220; at < 245; at += Math.max(0.6, 2.4 - (at - 220) * 0.07)) cue(at, () => mine("mix", (rnd() - 0.5) * 0.9));
    cue(226, () => { for (const dx of [-0.12, -0.04, 0.04, 0.12]) fountain(dx, 50, "white", 1.25); });
    for (const at of [228, 234, 240]) crown(at, 7, 0.38, (f) => 0.3 - Math.sin(f * Math.PI) * 0.14, colorful("peony", 220));
    saluteRoll(237, 4, 0.25); saluteRoll(242, 6, 0.15);
    // 11. Bouquet final (245-272 s) : déluge plein de couleurs, couronnes,
    // kamuros géants, crépitants et dernières géantes.
    barrage(245, 266, 6, 10, [...FULL, "bigpeony", "rainbow", "glitterball", "crossette"], [200, 330], 0.4);
    for (let at = 245; at < 267; at += 0.5) cue(at, () => mine("mix", (rnd() - 0.5) * 1.1, 40));
    for (const at of [248, 253, 258, 263]) crown(at, 7, 0.4, (f) => 0.32 - Math.sin(f * Math.PI) * 0.17, colorful("pistil", 250));
    cue(250, () => { candle("mix", 10, 0.25, -0.4); candle("mix", 10, 0.25, 0.4); });
    saluteRoll(262, 10, 0.12);
    crown(266, 5, 0.36, 0.12, () => shell("kamuro", 380, "gold"));
    cue(267, () => { for (const tl of [-0.5, -0.25, 0, 0.25, 0.5]) mine("gold", tl, 50); });
    crown(268, 3, 0.25, 0.2, () => shell("crackle", 300));
    saluteRoll(269, 8, 0.08);
    crown(270.5, 5, 0.34, (f) => (f === 0.5 ? 0.1 : 0.17), (i) =>
      i === 2 ? shell("rainbow", 440) : shell("pistil", 330, ["red", "blue", "gold", "green", "purple"][i], "gold", "white"));
    crown(272, 2, 0.16, 0.12, () => shell("glitterball", 380, "gold", "white"));
    // 12. Grand bouquet central (276-292 s) : après un court silence, tout
    // éclate au milieu de l'écran, de plus en plus gros, empilé en hauteur.
    useTheme(275, "all");
    cue(276, () => { for (const dx of [-0.03, 0, 0.03]) fountain(dx, 15, "gold", 1.5); });
    one(276.5, 0.5, 0.32, shell("bigpeony", 300, "red", "gold", "orange"));
    one(277.6, 0.5, 0.2, shell("bigpeony", 340, "blue", "white", "cyan"));
    one(278.7, 0.5, 0.26, shell("pistil", 360, "green", "gold", "lime"));
    crown(279.8, 3, 0.06, (f) => 0.28 - Math.sin(f * Math.PI) * 0.1, () => shell("glitterball", 320, "gold", color()));
    one(281, 0.5, 0.18, shell("starshape", 320, "gold", "white"));
    cue(281.5, () => { for (const tl of [-0.3, -0.15, 0, 0.15, 0.3]) mine("mix", tl, 50); });
    crown(282.5, 3, 0.07, 0.24, (i) => shell("bigpeony", 380, ["purple", "gold", "pink"][i], "white", "violet"));
    one(283.6, 0.5, 0.14, shell("rainbow", 460));
    cue(284.2, () => { candle("mix", 8, 0.2, -0.12); candle("mix", 8, 0.2, 0.12); });
    crown(285, 5, 0.09, (f) => 0.3 - Math.sin(f * Math.PI) * 0.16, colorful("pistil", 360));
    saluteRoll(286.2, 6, 0.1);
    one(287, 0.5, 0.15, shell("kamuro", 500, "gold"));
    crown(287.8, 3, 0.08, 0.22, () => shell("bigpeony", 420, color(), "white", color()));
    cue(288.8, () => { for (let i = 0; i < 6; i++) launch(0.47 + rnd() * 0.06, 0.18 + rnd() * 0.12, shell("salute", 220), { dur: 0.8 }); });
    one(289.5, 0.5, 0.16, shell("rainbow", 520));
    one(289.5, 0.5, 0.17, shell("glitterball", 480, "gold", "white"));
    crown(290.3, 2, 0.05, 0.22, () => shell("kamuro", 480, "gold"));
    cues.sort((a, b) => a.at - b.at);
  }

  // ---------- boucle ----------
  function setView(w, h) {
    W = Math.max(320, Number(w) || 1280);
    H = Math.max(240, Number(h) || 720);
    k = Math.max(0.55, Math.min(1.6, H / 900));
  }

  function tick(dt, w, h) {
    setView(w, h);
    dt = Math.max(0, Math.min(0.1, Number(dt) || 0));
    t += dt;
    while (next < cues.length && cues[next].at <= t) cues[next++].fn();
    for (let i = timers.length - 1; i >= 0; i--) {
      if (timers[i].at <= t) { const fn = timers[i].fn; timers.splice(i, 1); fn(); }
    }
    // Fontaines : gerbe continue vers le haut.
    for (let i = fountains.length - 1; i >= 0; i--) {
      const f = fountains[i];
      if (t >= f.until) { fountains.splice(i, 1); continue; }
      f.acc += dt * 80;
      const x = f.xf * W;
      while (f.acc >= 1) {
        f.acc -= 1;
        if (parts.length >= DECOR_LIMIT) continue;
        const a = -Math.PI / 2 + (rnd() - 0.5) * 0.35;
        const sp = 430 * k * f.power * (0.65 + 0.35 * rnd());
        star(x, H + 2, Math.cos(a) * sp, Math.sin(a) * sp,
          { life: 0.8 + rnd() * 0.6, c: rnd() < 0.25 ? "white" : f.c, size: 1.7 * k, drag: 1.2, grav: 1.7, flick: true });
      }
    }
    // Fusées : montée en ralentissant, traînée d'étincelles, éclatement.
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i];
      r.t += dt;
      const p = Math.min(1, r.t / r.dur), e = 1 - (1 - p) * (1 - p);
      r.x = r.x0 + (r.x1 - r.x0) * e;
      r.y = r.y0 + (r.y1 - r.y0) * e;
      if (parts.length < DECOR_LIMIT) {
        star(r.x, r.y, (rnd() - 0.5) * 24 * k, 40 * k + rnd() * 50 * k,
          { life: 0.3 + rnd() * 0.35, c: "gold", size: 1.5 * k, drag: 2, grav: 0.4, flick: true });
      }
      if (p >= 1) { rockets.splice(i, 1); burst(r.shell, r.x, r.y); }
    }
    // Étoiles.
    const g = G();
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.age += dt;
      if (p.age >= p.life) {
        if (p.split) {
          for (let j = 0; j < 4; j++) {
            const a = Math.PI / 4 + j * Math.PI / 2 + rnd() * 0.3, sp = 160 * k;
            star(p.x, p.y, Math.cos(a) * sp + p.vx * 0.3, Math.sin(a) * sp + p.vy * 0.3,
              { life: 0.8 + rnd() * 0.3, c: p.split.c, size: 2.3 * k, drag: 1.6, grav: 1, trail: 0.03, trailC: p.split.c });
          }
        }
        if (p.crackle) {
          for (let j = 0; j < 3; j++) {
            star(p.x + (rnd() - 0.5) * 10 * k, p.y + (rnd() - 0.5) * 10 * k, 0, 0, { life: 0.06 + rnd() * 0.08, c: "white", size: 2.4 * k, drag: 0, grav: 0 });
          }
        }
        parts[i] = parts[parts.length - 1];
        parts.pop();
        continue;
      }
      const d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + g * p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.trail > 0) {
        p.trailT -= dt;
        while (p.trailT <= 0) {
          p.trailT += p.trail * 1.4;
          if (parts.length >= DECOR_LIMIT) continue;
          star(p.x, p.y, p.vx * 0.05 + (rnd() - 0.5) * 10 * k, p.vy * 0.05 + (rnd() - 0.5) * 10 * k,
            { life: 0.25 + rnd() * 0.3, c: p.trailC, size: p.size * 0.55, drag: 3, grav: 0.5, flick: true });
        }
      }
      // Paillettes : petits éclats qui restent sur place et scintillent.
      if (p.glitter && p.age > 0.12) {
        p.glitterT -= dt;
        while (p.glitterT <= 0) {
          p.glitterT += p.glitter.every;
          if (parts.length >= DECOR_LIMIT) continue;
          star(p.x + (rnd() - 0.5) * 6 * k, p.y + (rnd() - 0.5) * 6 * k, p.vx * 0.08, p.vy * 0.08 + 10 * k,
            { life: 0.35 + rnd() * 0.45, c: p.glitter.c, size: 1.35 * k, drag: 4, grav: 0.25, twinkle: true });
        }
      }
    }
    for (let i = flashes.length - 1; i >= 0; i--) {
      flashes[i].age += dt;
      if (flashes[i].age >= flashes[i].life) flashes.splice(i, 1);
    }
  }

  function draw(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const f of flashes) {
      const a = 1 - f.age / f.life;
      ctx.globalAlpha = 0.26 * a;
      ctx.drawImage(sprite(f.c), f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
    }
    for (const p of parts) {
      const life = p.age / p.life;
      let a = 1 - life * life;
      if (p.flick) a *= 0.65 + 0.35 * Math.sin(p.phase + p.age * 37);
      if (p.strobe && life > 0.25 && Math.sin(p.phase + p.age * 34) < 0.2) continue;
      // Scintillement des paillettes : clignotement rapide et irrégulier.
      if (p.twinkle) {
        const tw = Math.sin(p.phase + p.age * 55) * Math.sin(p.phase * 1.7 + p.age * 23);
        if (tw < 0.05) continue;
        a *= 0.5 + tw;
      }
      if (a <= 0.02) continue;
      const s = p.size * 4 * (0.65 + 0.35 * (1 - life));
      ctx.globalAlpha = Math.min(1, a);
      const c = p.c2 && life > 0.45 ? p.c2 : p.c;
      ctx.drawImage(sprite(c), p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    for (const r of rockets) {
      const s = 9 * k;
      ctx.drawImage(sprite("gold"), r.x - s, r.y - s, s * 2, s * 2);
    }
    ctx.restore();
  }

  function start(w, h) {
    setView(w, h);
    seed = 20261224;
    theme = THEMES.all;
    parts.length = 0; rockets.length = 0; fountains.length = 0; flashes.length = 0; timers.length = 0;
    t = 0; next = 0; lastLaunchSound = -1;
    buildCues();
    for (const c of [...COLORS, "silver"]) sprite(c);
  }

  return {
    start,
    tick,
    draw,
    // Fin : toutes les bombes tirées et plus rien à l'écran.
    get done() {
      return next >= cues.length && !rockets.length && !timers.length && !fountains.length && parts.length === 0;
    },
    get time() { return t; },
    get lastCueAt() { return cues.length ? cues[cues.length - 1].at : 0; },
  };
}
