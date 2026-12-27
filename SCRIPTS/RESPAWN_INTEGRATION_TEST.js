// Réparations après une mort : sur place, au portail, à la base, y compris
// après une mort en zone de radiation (hors carte). Serveur et SQLite
// éphémères : aucun accès aux comptes du workspace.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve, dirname, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createServer } from "node:net";
import { once } from "node:events";
import WebSocket from "ws";
import { CATALOG } from "../SRC/CORE/CATALOG.js";
import { loadServerMaps, baseArrival } from "./MAP_RULES.js";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
// Même liste que le jeu (ORBIT_ENGINE, ANNEX_PORTAL_MAPS) : jamais un lieu de réparation.
const ANNEX = new Set(["low", "qz", "hades", "alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda",
  "omicron", "kronos", "awakened", "eternal", "winter", "maudite", "5-2", "fireworks"]);

test("réparations : sur place, portail et base, aussi après une mort en radiation", { timeout: 90000 }, async t => {
  const temporary = await mkdtemp(join(tmpdir(), "orbit-respawn-"));
  // Aucun tir NPC aléatoire : seule la mort simulée compte.
  const serverFixture = join(temporary, "server-fixture.mjs");
  await writeFile(serverFixture, `import { ZoneNpcSim } from ${JSON.stringify(new URL("./NPC_ROOM.js", import.meta.url).href)};
ZoneNpcSim.prototype.drainPlayerHits = function() { this.playerHits.length = 0; return []; };
`);
  const reserve = createServer();
  reserve.listen(0, "127.0.0.1");
  await once(reserve, "listening");
  const port = reserve.address().port;
  await new Promise(done => reserve.close(done));
  const server = spawn(process.execPath, ["--import", pathToFileURL(serverFixture).href, fileURLToPath(new URL("./MULTI_SERVER.js", import.meta.url))], {
    cwd: temporary, windowsHide: true,
    env: { ...process.env, PORT: String(port), ORBIT_ADMIN_PASS: "isolated-respawn-test" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  server.stdout.on("data", chunk => { output += chunk; });
  server.stderr.on("data", chunk => { output += chunk; });
  const sockets = [];
  t.after(async () => {
    for (const ws of sockets) ws.terminate();
    const stopped = server.exitCode === null ? once(server, "exit") : Promise.resolve();
    server.kill();
    await stopped;
    assert.equal(dirname(resolve(temporary)), resolve(tmpdir()));
    assert.ok(basename(temporary).startsWith("orbit-respawn-"));
    await rm(temporary, { recursive: true, force: true });
  });
  const url = `http://127.0.0.1:${port}`;
  const api = async (path, options = {}) => {
    const response = await fetch(url + path, options);
    const result = await response.json();
    assert.ok(response.ok, `${path}: ${JSON.stringify(result)}`);
    return result;
  };
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { await api("/api/ping"); ready = true; break; } catch {}
    if (server.exitCode !== null) break;
    await pause(100);
  }
  assert.ok(ready, output);
  const items = Object.values(CATALOG).flat().filter(i => i && typeof i === "object");
  const shield = items.find(i => i.module?.type === "shield" && !i.petOnly);
  const makeAccount = async (name, map, pos) => {
    const account = await api("/api/register", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ pseudo: name, email: `${name}@example.test`, password: "test-password-123", faction: "mmo" }) });
    const user = { ...account.user, revision: Number(account.user.revision || 1) + 1,
      hangars: [{ id: "test-hangar", active: true, shipId: "PhoenixBleu", activeConfig: 1, lastMap: map, lastPos: pos,
        fits: { "1": { lasers: [], gens: [shield.id], extras: [], shipMods: [] },
          "2": { lasers: [], gens: [], extras: [], shipMods: [] } } }],
      drones: { items: [] }, inventory: { shipModules: [] } };
    await api("/api/save", { method: "POST", headers: { "content-type": "application/json", Authorization: `Bearer ${account.token}` }, body: JSON.stringify({ user }) });
    return { ...account, user };
  };
  const connect = async (account, map) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    sockets.push(ws);
    const messages = [];
    ws.on("message", data => { messages.push(JSON.parse(String(data))); });
    const wait = async (predicate, after = 0, timeout = 4000) => {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        const found = messages.slice(after).find(predicate);
        if (found) return found;
        assert.equal(ws.readyState, WebSocket.OPEN, output);
        await pause(20);
      }
      assert.fail(`Message timeout: ${output}`);
    };
    await once(ws, "open");
    ws.send(JSON.stringify({ t: "hello", token: account.token, map }));
    await wait(m => m.t === "welcome" && m.authed);
    const id = `u_${account.user.id}`;
    const pos = { t: "pos", map, ...account.user.hangars[0].lastPos, hpPct: 1, shPct: 1, hpMax: 204000, shMax: 5000, dead: false, config: 1 };
    const send = msg => ws.send(JSON.stringify(msg));
    send(pos);
    const snapshot = (after = messages.length) => wait(m => m.t === "snapshot" && m.players.some(p => p.id === id), after)
      .then(m => m.players.find(p => p.id === id));
    await snapshot(0);
    return { ws, messages, wait, id, pos, send, snapshot };
  };

  const maps = await loadServerMaps();
  const nearestPortal = (map, at) => maps.get(map).portals
    .filter(p => p.hidden !== true && !ANNEX.has(String(p.toMap).toLowerCase()))
    .sort((p, q) => Math.hypot(p.x - at.x, p.y - at.y) - Math.hypot(q.x - at.x, q.y - at.y))[0];
  const base = baseArrival(maps, "1-1", "mmo");

  // Le vaisseau s'enfonce dans la radiation (hors carte) au pas d'un vrai
  // déplacement, meurt, puis le jeu annonce sa mort à 20 Hz comme en vrai.
  const dieInRadiation = async (peer, to) => {
    const from = { x: peer.pos.x, y: peer.pos.y };
    // ~250 u/s : sous la vitesse du vaisseau, aucun rejet de mouvement.
    const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 28);
    for (let i = 1; i <= steps; i++) {
      await pause(110);
      Object.assign(peer.pos, { x: Math.round(from.x + (to.x - from.x) * i / steps), y: Math.round(from.y + (to.y - from.y) * i / steps) });
      peer.send({ ...peer.pos, vx: -250, vy: 0, moving: true, mx: to.x, my: to.y });
    }
    const inside = await peer.wait(m => m.t === "snapshot" && m.players.some(p => p.id === peer.id && p.x === to.x && p.y === to.y))
      .then(m => m.players.find(p => p.id === peer.id));
    assert.equal(inside.x, to.x, "position hors carte acceptée");
    for (let i = 0; i < 4; i++) {
      peer.send({ ...peer.pos, dead: true, hpPct: 0, shPct: 0, moving: false, vx: 0, vy: 0 });
      await pause(50);
    }
    const dead = await peer.snapshot();
    assert.equal(dead.dead, true);
    return dead;
  };

  const revive = async (peer, spawnAt, label, dead) => {
    const after = peer.messages.length;
    Object.assign(peer.pos, { x: spawnAt.x, y: spawnAt.y, dead: false, hpPct: 0.1, shPct: 0.1 });
    peer.send({ ...peer.pos, moving: false, vx: 0, vy: 0 });
    const revived = await peer.snapshot(after);
    assert.equal(revived.dead, false, `${label} : réparation confirmée`);
    assert.equal(revived.x, spawnAt.x, `${label} : x`);
    assert.equal(revived.y, spawnAt.y, `${label} : y`);
    assert.ok(revived.teleportSeq > dead.teleportSeq, `${label} : téléportation acceptée`);
    // Quelques déplacements ordinaires : jamais renvoyé sur le lieu de la mort.
    const movementAt = peer.messages.length;
    for (let step = 0; step < 5; step++) {
      await pause(110);
      peer.pos.x += 20;
      const moveAt = peer.messages.length;
      peer.send({ ...peer.pos, vx: 180, vy: 0, moving: true, mx: spawnAt.x + 500, my: spawnAt.y });
      const moved = await peer.wait(m => m.t === "snapshot" && m.players.some(p => p.id === peer.id && p.x === peer.pos.x), moveAt)
        .then(m => m.players.find(p => p.id === peer.id));
      assert.equal(moved.dead, false);
    }
    assert.equal(peer.messages.slice(movementAt - 1).some(m => m.t === "stateCorrection"), false,
      `${label} : aucun retour sur le lieu de la mort`);
  };

  const radiationSpot = { x: -450, y: 3600 };
  const normalSpot = { x: 6200, y: 3600 };
  const cases = [];
  for (const [where, deathAt] of [["radiation", radiationSpot], ["normal", normalSpot]]) {
    cases.push([`${where}/sur place`, where, deathAt, () => deathAt]);
    cases.push([`${where}/portail`, where, deathAt, () => nearestPortal("1-1", deathAt)]);
    cases.push([`${where}/base`, where, deathAt, () => ({ x: base.x, y: base.y })]);
  }
  let n = 0;
  for (const [label, where, deathAt, spawnOf] of cases) {
    n++;
    const start = where === "radiation" ? { x: 150, y: 3600 } : deathAt;
    const peer = await connect(await makeAccount(`respawn-${n}`, "1-1", start), "1-1");
    let dead;
    if (where === "radiation") dead = await dieInRadiation(peer, deathAt);
    else {
      for (let i = 0; i < 4; i++) { peer.send({ ...peer.pos, dead: true, hpPct: 0, shPct: 0 }); await pause(50); }
      dead = await peer.snapshot();
      assert.equal(dead.dead, true);
    }
    await revive(peer, spawnOf(), label, dead);
    peer.ws.close(); await once(peer.ws, "close");
  }
});
