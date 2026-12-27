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

test("SAB / CBO : 8 rayons en doublés (0/60, 220/280, 440/500, 660/720 ms), rétrécit de 1 à 0,1", () => {
  const c = cadenceWorld();
  assert.deepEqual([...c.sabRayDelays()].map((d) => Math.round(d * 1000)), [60, 220, 280, 440, 500, 660, 720]);
  assert.deepEqual([...cadenceWorld(2).sabRayDelays()].map((d) => Math.round(d * 1000)), [30, 110, 140, 220, 250, 330, 360]);
  const fire = source.slice(source.indexOf("function tryFireOnce("), source.indexOf("// ✅ Zone map spawner"));
  assert.match(fire, /for \(const d of sabRayDelays\(\)\) scheduleSalvoPart\(d, \{ \.\.\.salvoShotParams, items: singleItems \}\);/);
  // CBO : salve X1 visuelle en plus (6 éclairs, double puis centre, toutes les 0,2 s).
  // Même volley que le rayon : un seul son par attaque, chez nous comme chez les alliés.
  assert.match(fire, /if \(isCbo\) \{[\s\S]{0,120}const x1Params = \{ key: "x1", forceKey: "x1", targetId, speed, life, volleyId, volleySize: 1, sabReverse: false \};/);
  assert.match(fire, /const x1Count = salvoShotCount\("x1"\);/);
  assert.match(fire, /scheduleSalvoPart\(i \* 0\.2, \{ \.\.\.x1Params, items: i % 2 === 0 \? pairItems : singleItems \}\);/);
  // Les faux tirs X1 sont visuels (dégâts 0) : la clé forcée est bien lue.
  assert.match(source, /const key = e\.forceKey \|\| e\.key \|\| "x1";/);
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

test("JPC : même système de tir que nous (6 éclairs double / centre, 12 rapides en x6), serveur, solo et ancien format", async () => {
  const { JPC_LASER, jpcVolleyParts } = await import("../NPC/JPC_BEHAVIOR.js");
  assert.equal(JPC_LASER.parts, 6);
  const fmt = (parts) => parts.map((p) => [Math.round(p.delay * 1000), p.offsets.length]);
  assert.deepEqual(fmt(jpcVolleyParts(true)), [[0, 2], [200, 1], [400, 2], [600, 1], [800, 2], [1000, 1]]);
  assert.deepEqual(fmt(jpcVolleyParts(false)), [[0, 1], [200, 2], [400, 1], [600, 2], [800, 1], [1000, 2]]);
  const rsb = jpcVolleyParts(false, "x6");
  assert.equal(rsb.length, 12);
  assert.ok(Math.abs(rsb[11].delay - 11 / 12) < 1e-9);
  // Mêmes valeurs que nos lasers (tryFireOnce).
  const c = cadenceWorld();
  assert.equal(JPC_LASER.parts, c.salvoShotCount("x1"));
  assert.equal(JPC_LASER.rsbParts, c.salvoShotCount("x6"));
  // Alternance d'une attaque à l'autre (serveur, solo farm, solo riposte).
  assert.match(readFileSync(new URL("./NPC_ROOM.js", import.meta.url), "utf8"), /const pair = e\.jpcAltShot === true;\s*e\.jpcAltShot = !pair;[\s\S]{0,120}jpcVolleyParts\(pair, ammo\)/);
  assert.match(readFileSync(new URL("../NPC/JPC_BOTS.js", import.meta.url), "utf8"), /const pair = from\._altShot === true;\s*from\._altShot = !pair;/);
  assert.match(source, /const isPair = e\._altShot === true;/);
  assert.match(source, /const fauxTotal = e\.isJpcBot === true \? jpcVolleyParts\(isPair, ammo\)\.length - 1/);
  assert.match(source, /const legacyParts = jpcVolleyParts\(isPair, jpcAmmo\);/);
});

test("cas limites : cible morte, partie par un portail ou changement de carte, jamais de degats fantomes ni d'eclair fige", () => {
  const src = source.replace(/\r\n/g, "\n");
  // 1) Arrivee : posee sur la cible a l'image d'arrivee, eteinte a l'image suivante.
  const c = world();
  const b = { x: 0, y: 0, vx: 3000, vy: 0, spd: 3000, life: 5 };
  const tgt = { x: 400, y: 0, r: 20 };
  for (let i = 0; i < 60 && !b.straightDone; i++) { c.steerLineShot(b, tgt, 1 / 60); advanceProjectile(b, 1 / 60); }
  assert.equal(b.straightDone, true);
  c.steerLineShot(b, tgt, 1 / 60);
  assert.equal(b.life, 0, "la munition arrivee s'eteint (aucun eclair fige)");
  assert.equal(advanceProjectile(b, 1 / 60), true, "expiree des l'image suivante");
  assert.deepEqual([b.vx, b.vy], [0, 0]);
  // 2) Cible absente : steerLineShot refuse (pas de vol vers une position fausse).
  assert.equal(c.steerLineShot({ x: 0, y: 0, vx: 1, vy: 0 }, null, 1 / 60), false);
  assert.equal(c.steerLineShot({ x: 0, y: 0, vx: 1, vy: 0 }, { x: NaN, y: 0 }, 1 / 60), false);
  // 3) Nos tirs : cible morte (PV 0) ou retiree (portail, deconnexion) = tir retire sans impact.
  const lookup = src.slice(src.indexOf("function getEnemyById("), src.indexOf("\n}", src.indexOf("function getEnemyById(")));
  assert.match(lookup, /return enemy\?\.hp > 0 \? enemy : null;/);
  const oursAt = src.indexOf("\n  const t = getEnemyById(b.targetId);\n  if (!t) {");
  assert.ok(oursAt > 0, "boucle de nos tirs introuvable");
  const ours = src.slice(oursAt, src.indexOf("for (let i = enemyBullets.length - 1; i >= 0; i--) {", oursAt));
  assert.match(ours, /const t = getEnemyById\(b\.targetId\);\n  if \(!t\) \{\n    removeProjectile\(bullets, i\);/);
  // SAB : retire si notre vaisseau est mort ou si le copain a disparu.
  assert.match(ours, /if \(player\.dead \|\| \(player\.hp \|\| 0\) <= 0\) \{\n\s+removeProjectile\(bullets, i\);/);
  assert.match(ours, /if \(!home\) \{\n\s+removeProjectile\(bullets, i\);/);
  // 4) Tirs NPC / JPC : collision seulement sur une cible vivante ; visuels JPC retires avec leur cible.
  const theirsAt = src.indexOf("for (let i = enemyBullets.length - 1; i >= 0; i--) {", oursAt);
  const theirs = src.slice(theirsAt, src.indexOf("tickLifetimeItems(sparks, dt", theirsAt));
  assert.match(theirs, /if \(bulletTarget\?\.hp > 0\) \{\n\s+const rr =/);
  assert.match(theirs, /\(b\.visual === true \|\| \(b\.isRocket === true && b\._jpcShot === true\)\) && !\(bulletTarget\?\.hp > 0\)\) \{\n\s+removeProjectile\(enemyBullets, i\);/);
  assert.match(theirs, /if \(!fPos\) \{ removeProjectile\(enemyBullets, i\); continue; \}/, "tir vers un copain parti : retire");
  // 5) Faux tirs en attente : rien ne part vers une cible morte ou retiree.
  const decoy = src.slice(src.indexOf("function spawnSalvoDecoy(e) {"), src.indexOf("function tickPendingSalvo("));
  assert.match(decoy, /const t2 = getEnemyById\(e\.targetId\);\n  if \(!t2 \|\| netPvpBlocked\(t2\)\) return;/);
  const npcFaux = src.slice(src.indexOf("function spawnPendingNpcFaux(entry) {"), src.indexOf("function tickPendingNpcFaux("));
  assert.match(npcFaux, /const npc = enemies\.find\(x => x\?\.id === entry\.npcId && x\.hp > 0\);\n\s+if \(!npc\) return;/);
  // 6) Portail et changement de carte : tirs ennemis effaces, file des salves videe.
  for (const fn of ["function purgeNpcsForJump(", "function startZonePortalJump(", "function startGatePortalJump("]) {
    const at = src.indexOf(fn);
    assert.ok(at > 0, fn);
    assert.match(src.slice(at, src.indexOf("\n}", at)), /enemyBullets\.length = 0/, fn);
  }
  const reset = src.slice(src.indexOf("function resetRun("), src.indexOf("\n}", src.indexOf("function resetRun(")));
  for (const line of ["bullets.length = 0;", "enemyBullets.length = 0;", "clearPendingSalvo();", "clearPendingNpcFaux();"]) {
    assert.ok(reset.includes(line), `changement de carte : ${line}`);
  }
  const death = src.slice(src.indexOf("function die() {"), src.indexOf("\n}", src.indexOf("function die() {")));
  assert.ok(death.includes("clearPendingSalvo();"), "notre mort coupe nos faux tirs en attente");
});
