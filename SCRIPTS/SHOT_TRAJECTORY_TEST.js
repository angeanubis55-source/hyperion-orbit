import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { advanceProjectile } from "../COMBAT/PROJECTILES.js";

// Trajectoires de TOUS les tirs laser (joueur, P.E.T, clones, escortes,
// alliés, SAB, NPC, JPC), comme l'officiel (LaserSalvo2D du SWF) : départ
// et arrivée figés au moment du tir, ligne droite à vitesse constante,
// sprite à angle fixe. Le tir ne suit jamais la cible (aucun effet
// missile, aucun arc), même si elle file à 605+ ou tourne en rond.
// À l'arrivée, la munition est posée sur la cible : l'impact se joue.
const source = readFileSync(new URL("../SRC/CORE/ORBIT_ENGINE.js", import.meta.url), "utf8");
const from = source.indexOf("// Tous les tirs laser (NPC, JPC, joueur, P.E.T, clones, escortes, alliés,");
const to = source.indexOf("// Portée d'attaque (Polygone", from);
assert.ok(from > 0 && to > from, "fonction de vol introuvable");
const lineCode = source.slice(from, to);

function world() {
  const c = vm.createContext({});
  vm.runInContext(lineCode, c);
  return c;
}

// Mouvements (position au temps t).
const still = (x, y) => () => ({ x, y });
const strafe = (x, y, vx, vy) => (t) => ({ x: x + vx * t, y: y + vy * t });
const orbit = (cx, cy, r, speed, phase = 0) => (t) => {
  const a = phase + (speed / r) * t;
  return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
};
const zigzag = (x, y, speed, period) => (t) => {
  const n = Math.floor(t / period), rest = t - n * period;
  return { x, y: y + (n % 2 === 0 ? rest : period - rest) * speed - (period * speed) / 2 };
};
const wrapAng = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Vol d'une munition. La cible bouge à chaque image ; on mesure la
// trajectoire réellement parcourue jusqu'à l'image d'arrivée.
function fly({ time, fps, targetMove, start = { x: 30, y: 0 }, r = 20, maxT = 4, parallel = false }) {
  const c = world();
  const dt = 1 / fps;
  const t0 = targetMove(0);
  const tgt = { r, ...t0 };
  const dist0 = Math.hypot(t0.x, t0.y);
  const spd = Math.max(400, dist0 / time);
  const ang = Math.atan2(t0.y - start.y, t0.x - start.x);
  // parallel : faux tirs de salve lancés parallèles à l'axe du vaisseau.
  const launch = parallel ? 0 : ang;
  const b = { x: start.x, y: start.y, vx: Math.cos(launch) * spd, vy: Math.sin(launch) * spd, spd, life: 30 };
  const pts = [{ x: b.x, y: b.y }];
  const angs = [];
  let arrivedAt = null, hitPos = null, frames = 0;
  for (let t = dt; t <= maxT + 1e-9; t += dt) {
    Object.assign(tgt, targetMove(t));
    const ok = c.steerLineShot(b, tgt, dt);
    assert.equal(ok, true, "le vol doit toujours guider la munition (jamais de repli missile)");
    advanceProjectile(b, dt);
    frames++;
    if (b.straightDone) { arrivedAt = t; hitPos = { x: b.x, y: b.y, tx: tgt.x, ty: tgt.y }; break; }
    pts.push({ x: b.x, y: b.y });
    angs.push(b.drawAng);
  }
  // Image suivante : la munition s'éteint sur place.
  Object.assign(tgt, targetMove((arrivedAt ?? maxT) + dt));
  assert.equal(c.steerLineShot(b, tgt, dt), true);
  const expired = advanceProjectile(b, dt);
  // Axe figé par le moteur : il doit viser le centre de la cible au départ
  // (première image de vol).
  const t1 = targetMove(1 / fps);
  const fixed = b._ln.ang;
  const aimMiss = Math.abs(-(t1.x - start.x) * Math.sin(fixed) + (t1.y - start.y) * Math.cos(fixed));
  assert.ok(aimMiss < 1e-6, `ne vise pas le centre de la cible (${aimMiss.toFixed(3)} px)`);
  return { b, pts, angs, arrivedAt, hitPos, frames, expired, ang: fixed, spd, start, t0: t1 };
}

const TIMES = [0.15, 0.3, 0.5, 0.75, 0.85];
const FPS = [30, 60, 144];
const SCENES = {
  "immobile": still(600, 0),
  "fuit tout droit à 605": strafe(600, 0, 605, 0),
  "fuit à 750 (plafond)": strafe(600, 0, 750, 0),
  "strafe latéral 605": strafe(600, 0, 0, 605),
  "tourne en rond (rayon 550, 605)": orbit(0, 0, 550, 605),
  "tourne en rond serré (rayon 250, 605)": orbit(0, 0, 250, 605),
  "zigzag rapide": zigzag(600, 0, 605, 0.15),
  "fonce sur le tireur": strafe(700, 0, -605, 0),
  "aptitude ×2 (1500)": strafe(600, 0, 1500, 0),
};

test("vol officiel : ligne droite figée, angle fixe, jamais de poursuite (5 durées × 9 situations × 3 FPS)", () => {
  for (const time of TIMES) {
    for (const [name, move] of Object.entries(SCENES)) {
      for (const fps of FPS) {
        const tag = `${time}s ${name} ${fps}FPS`;
        const r = fly({ time, fps, targetMove: move });
        assert.ok(r.arrivedAt != null, `${tag} : n'arrive pas`);
        // Tous les points sur la droite départ -> position de la cible AU TIR.
        const ux = Math.cos(r.ang), uy = Math.sin(r.ang);
        let lastAlong = -Infinity;
        for (const p of r.pts) {
          const along = (p.x - r.start.x) * ux + (p.y - r.start.y) * uy;
          const perp = Math.abs(-(p.x - r.start.x) * uy + (p.y - r.start.y) * ux);
          assert.ok(perp < 1e-6, `${tag} : sort de la ligne droite (${perp.toFixed(3)} px) = arc / missile`);
          assert.ok(along >= lastAlong - 1e-9, `${tag} : recule`);
          lastAlong = along;
        }
        // Jamais plus loin que la position figée de la cible.
        assert.ok(lastAlong <= Math.hypot(r.t0.x - r.start.x, r.t0.y - r.start.y) + 1e-6, `${tag} : dépasse le point visé`);
        // Sprite : angle fixe, celui du tir.
        for (const a of r.angs) assert.ok(Math.abs(wrapAng(a - r.ang)) < 1e-9, `${tag} : le sprite tourne`);
        // Durée de vol officielle (à une image près, arrêt au bord de la coque).
        assert.ok(r.arrivedAt <= time + 1 / fps + 1e-9, `${tag} : arrive en ${r.arrivedAt.toFixed(3)} s au lieu de ${time} s`);
        // Impact : posée sur la cible là où elle est, puis éteinte.
        assert.ok(Math.hypot(r.hitPos.x - r.hitPos.tx, r.hitPos.y - r.hitPos.ty) < 1e-6, `${tag} : impact hors cible`);
        assert.equal(r.expired, true, `${tag} : la munition survit à l'impact`);
      }
    }
  }
});

test("le cas signalé : Kristallin (0,5 s) sur un vaisseau à 605 en ligne droite ou en rond", () => {
  for (const move of [strafe(600, 0, 605, 0), orbit(0, 0, 500, 605), orbit(0, 0, 300, 605, Math.PI / 2)]) {
    const r = fly({ time: 0.5, fps: 60, targetMove: move });
    // Vitesse constante d'un bout à l'autre (pas d'accélération pour rattraper).
    for (let i = 1; i < r.pts.length; i++) {
      const step = Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].y - r.pts[i - 1].y);
      assert.ok(Math.abs(step - r.spd / 60) < 1e-6, `pas ${step} au lieu de ${r.spd / 60}`);
    }
    // La munition ne s'est jamais rapprochée de la position actuelle de la
    // cible plus que de sa position figée : elle ne la poursuit pas.
    const last = r.pts[r.pts.length - 1];
    const toFrozen = Math.hypot(r.t0.x - last.x, r.t0.y - last.y);
    assert.ok(toFrozen <= r.spd / 60 + 20 + 11, `finit au point visé (${toFrozen.toFixed(1)} px)`);
  }
});

test("tirs en paire et faux tirs parallèles : les deux canons se rejoignent au centre de la cible", () => {
  for (const parallel of [false, true]) {
    for (const move of [still(600, 0), orbit(0, 0, 600, 605), strafe(600, 0, 605, 0)]) {
      for (const fps of FPS) {
        const ends = [];
        for (const off of [-30, 30]) {
          const r = fly({ time: 0.5, fps, parallel, start: { x: 30, y: off }, targetMove: move });
          const ux = Math.cos(r.ang), uy = Math.sin(r.ang);
          for (const p of r.pts) assert.ok(Math.abs(-(p.x - r.start.x) * uy + (p.y - r.start.y) * ux) < 1e-6, "sort de sa ligne");
          // Prolongée jusqu'au bout, la ligne de chaque canon passe par le
          // centre de la cible au départ du tir.
          ends.push({ x: r.start.x + ux * Math.hypot(r.t0.x - r.start.x, r.t0.y - r.start.y), y: r.start.y + uy * Math.hypot(r.t0.x - r.start.x, r.t0.y - r.start.y) });
          assert.ok(r.arrivedAt != null);
        }
        assert.ok(Math.hypot(ends[0].x - ends[1].x, ends[0].y - ends[1].y) < 1e-6, `parallel=${parallel} ${fps}FPS : les deux tirs ne se rejoignent pas`);
      }
    }
  }
});

test("SAB : rayon figé cible absorbée -> notre position au tir, même si on tourne autour", () => {
  for (const fps of FPS) {
    const r = fly({ time: 0.5, fps, start: { x: 0, y: 0 }, targetMove: orbit(0, 0, 500, 605) });
    for (const a of r.angs) assert.ok(Math.abs(wrapAng(a - r.ang)) < 1e-9, "le SAB tourne");
    assert.ok(r.arrivedAt != null);
  }
});

test("le moteur vole en ligne figée partout (plus de ligne mobile, de re-pose ni de repli missile)", () => {
  for (const gone of ["function lineShotSource(", "function playerShotSource(", "function relineShotList(", "relineEnemyShots(", "function steerScreenShot(", "steerStraightShot(", "_sx0"]) {
    assert.equal(source.includes(gone), false, gone);
  }
  const update = source.slice(source.indexOf("function update(dt) {"));
  const pStart = update.indexOf("for (let i = bullets.length - 1; i >= 0; i--)");
  const eStart = update.indexOf("for (let i = enemyBullets.length - 1; i >= 0; i--)", pStart);
  assert.ok(pStart > 0 && eStart > pStart, "boucles des tirs introuvables");
  const playerLoop = update.slice(pStart, eStart);
  assert.equal((playerLoop.match(/steerLineShot\(b, (home|player|t), dt\)/g) || []).length, 3, "tir joueur, SAB, SAB allié");
  const enemyLoop = update.slice(eStart);
  assert.ok((enemyLoop.match(/steerLineShot\(b, (fPos|bulletTarget), dt\)/g) || []).length >= 2, "tirs NPC / JPC / alliés");
  // Arrivée traitée une fois : l'image suivante éteint la munition.
  assert.match(lineCode, /if \(b\.straightDone\) \{\s*b\.vx = 0; b\.vy = 0; b\.life = 0;\s*return true;/);
});

// ── Cadence et SAB officiels (LaserSalvo2D du SWF) ──────────────────────
function cadenceWorld(fireRateMult = 1) {
  const a = source.indexOf("const PLAYER_SALVO_FLASHES");
  const b = source.indexOf("function formationNpcDamageMult(", a);
  assert.ok(a > 0 && b > a, "cadence des lasers introuvable");
  const c = vm.createContext({
    isRsbLike: (k) => k === "x6" || k === "rcb",
    formationFireRateMult: () => fireRateMult,
  });
  vm.runInContext(source.slice(a, b), c);
  return c;
}

test("nos lasers : 6 éclairs par attaque en alternance continue paire / central, RSB/RCB à 12", () => {
  const c = cadenceWorld();
  for (const k of ["x1", "x2", "x3", "x4", "ucb", "rsb"]) assert.equal(c.salvoShotCount(k), 6, k);
  assert.equal(c.salvoShotCount("x6"), 12);
  assert.equal(c.salvoShotCount("rcb"), 12);
  // Cadence doublée (Polygone) : attaque toutes les 0,5 s -> 3 éclairs.
  assert.equal(cadenceWorld(2).salvoShotCount("x1"), 3);
  const fire = source.slice(source.indexOf("function tryFireOnce("), source.indexOf("// ✅ Zone map spawner"));
  // L'attaque suivante repart dans l'autre sens : P C P C P C | C P C P C P...
  assert.match(fire, /if \(!isSabLike\) player\.altShot = !player\.altShot;/);
  assert.equal(fire.includes("player.altShot = true;"), false);
  assert.match(fire, /const fakeIsPair = isRealPair \? i % 2 === 0 : i % 2 === 1;/);
  assert.match(fire, /const salvoInterval = isRsbLike\(ammoKey\) \? 1 \/ 12 : 0\.2;/);
  // P.E.T : même alternance d'une attaque à l'autre.
  assert.match(source, /const isRealPair = canFirePair && \(petState\.altShot \?\? true\);/);
  assert.match(source, /petState\.altShot = !isRealPair;/);
});

test("SAB officiel : rayons à 0 / 60 / 440 / 500 ms, rétrécit de 1 à 0,1 pendant le vol", () => {
  const c = cadenceWorld();
  assert.deepEqual([...c.sabRayDelays()].map((d) => Math.round(d * 1000)), [60, 440, 500]);
  assert.deepEqual([...cadenceWorld(2).sabRayDelays()].map((d) => Math.round(d * 1000)), [30, 220, 250]);
  const fire = source.slice(source.indexOf("function tryFireOnce("), source.indexOf("// ✅ Zone map spawner"));
  assert.match(fire, /for \(const d of sabRayDelays\(\)\) scheduleSalvoPart\(d, \{ \.\.\.salvoShotParams, items: singleItems \}\);/);
  // Taille selon l'avancée sur le vol figé.
  const mk = (trav) => ({ _ln: { L: 500, trav } });
  assert.equal(c.sabShrinkScale(mk(0)), 1);
  assert.ok(Math.abs(c.sabShrinkScale(mk(250)) - 0.55) < 1e-9);
  assert.ok(Math.abs(c.sabShrinkScale(mk(500)) - 0.1) < 1e-9);
  assert.ok(Math.abs(c.sabShrinkScale({ straightDone: true }) - 0.1) < 1e-9);
  assert.equal(c.sabShrinkScale({}), 1, "avant la 1re image : taille pleine");
  // Vol réel (on tourne autour) : la taille ne fait que diminuer, jusqu'à 0,1.
  const w = world();
  const me = { x: 600, y: 0, r: 20 };
  const spd = 600 / 0.5;
  const b = { x: 24, y: 0, vx: spd, vy: 0, spd, life: 5, sabReverse: true, key: "sab" };
  let prev = 1;
  for (let i = 0; i < 200 && !b.straightDone; i++) {
    w.steerLineShot(b, me, 1 / 60);
    advanceProjectile(b, 1 / 60);
    me.y += 10;
    const s = c.sabShrinkScale(b);
    assert.ok(s <= prev + 1e-9, "le SAB regrossit");
    prev = s;
  }
  assert.ok(Math.abs(c.sabShrinkScale(b) - 0.1) < 1e-9);
  // Les deux boucles de dessin appliquent le rétrécissement.
  assert.match(source, /"player", b\.sabReverse \? 1\.6 \* sabShrinkScale\(b\) : 1\.6\)/);
  assert.match(source, /\(b\.scale \?\? 1\.5\) \* \(b\.sabReverse \? sabShrinkScale\(b\) : 1\)/);
});

test("JPC : 4 éclairs par attaque, ouverts par la paire (serveur, solo, ancien format)", async () => {
  const { JPC_LASER, jpcVolleyParts } = await import("../NPC/JPC_BEHAVIOR.js");
  assert.equal(JPC_LASER.parts, 4);
  assert.deepEqual(jpcVolleyParts(true).map((p) => [Math.round(p.delay * 1000), p.offsets.length]), [[0, 2], [200, 1], [400, 2], [600, 1]]);
  assert.match(readFileSync(new URL("./NPC_ROOM.js", import.meta.url), "utf8"), /const pair = true;\s*const ammo = String\(key \|\| "x1"\)/);
  assert.match(readFileSync(new URL("../NPC/JPC_BOTS.js", import.meta.url), "utf8"), /const pair = true;\s*from\.jpcVisualParts/);
  assert.match(source, /const isPair = e\.isJpcBot === true \? true : e\._altShot === true;/);
  assert.match(source, /const fauxTotal = e\.isJpcBot === true \? JPC_LASER\.parts - 1/);
  assert.match(source, /for \(let i = 1; i < JPC_LASER\.parts; i\+\+\)/);
});
