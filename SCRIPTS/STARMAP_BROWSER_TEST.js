// Smoke test Carte Stellaire : boot réel, ouvre la fenêtre, vérifie l'arbre,
// sélectionne 1-2 et fait un vrai star jump (10 s + switch, recharge 30 s).
import assert from "node:assert/strict";
import { enterGame } from "./BROWSER_GAME_START.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { join, resolve, dirname, basename, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { loadServerMaps } from './MAP_RULES.js';
import { STARMAP_NODES, STARMAP_JUMP_REUSE_SEC } from '../SRC/DATA/STARMAP.js';

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const temporary = await mkdtemp(join(tmpdir(), "orbit-starmap-"));
await writeFile(join(temporary, "index.html"), await readFile(join(root, "index.html")));
// Les voyages de controle doivent etre independants d'un NPC tire au hasard.
// Cette neutralisation ne s'applique qu'au processus serveur ephemere du test.
const serverFixture = join(temporary, 'server-fixture.mjs');
await writeFile(serverFixture, `import { ZoneNpcSim } from ${JSON.stringify(pathToFileURL(join(root, 'SCRIPTS/NPC_ROOM.js')).href)};
ZoneNpcSim.prototype.drainPlayerHits = function() { this.playerHits.length = 0; return []; };
`);
const reserve = createServer();
await new Promise((r) => reserve.listen(0, "127.0.0.1", r));
const port = reserve.address().port;
await new Promise((r) => reserve.close(r));
const server = spawn(process.execPath, ['--import', pathToFileURL(serverFixture).href, join(root, "SCRIPTS/MULTI_SERVER.js")], {
  cwd: temporary, windowsHide: true, env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"],
});
let browser, page, output = "";
server.stdout.on("data", (b) => { output += b; });
server.stderr.on("data", (b) => { output += b; });
const url = `http://127.0.0.1:${port}`, errors = [];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".gif": "image/gif", ".jpg": "image/jpeg", ".mp3": "audio/mpeg" };
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { ready = (await fetch(url + "/api/ping")).ok; } catch {}
    if (ready || server.exitCode !== null) break;
    await pause(100);
  }
  assert.ok(ready, output);
  const registered = await fetch(url + "/api/register", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ pseudo: "starmap-smoke", email: "starmap-smoke@example.test", password: "test-password-123", faction: "mmo" }) });
  assert.ok(registered.ok);
  const account = await registered.json();
  const fixtureMaps = await loadServerMaps();
  account.user.ship = 'PhoenixBleu';
  account.user.hangars = [{ id: 'source', shipId: 'PhoenixBleu', active: true, activeConfig: 1,
    fits: { '1': { lasers: [], gens: [], extras: [], shipMods: [] }, '2': { lasers: [], gens: [], extras: [], shipMods: [] } } }];
  account.user.inventory ||= {};
  account.user.inventory.ships = ['PhoenixBleu'];
  const sourceHangar = account.user.hangars.find(h => h.active);
  const sourceBase = fixtureMaps.get('1-1').base;
  const samePortal = fixtureMaps.get('1-1').portals.find(p => p.id === 'p_11_to_12');
  const otherPortal = fixtureMaps.get('1-2').portals.find(p => String(p.toMap) === '1-1');
  assert.ok(sourceBase && samePortal && otherPortal);
  sourceHangar.lastMap = '1-1'; sourceHangar.lastPos = { ...sourceBase };
  account.user.inventory.ships.push('goliath', 'vengeance');
  const parked = [
    { id: 'parked-same', shipId: 'goliath', lastMap: '1-1', lastPos: { x: samePortal.x, y: samePortal.y } },
    { id: 'parked-other', shipId: 'vengeance', lastMap: '1-2', lastPos: { x: otherPortal.x, y: otherPortal.y } },
  ];
  for (const h of parked) account.user.hangars.push({ ...h, active: false, activeConfig: 1, lastHpPct: 1, lastShPct: 1,
    fits: { '1': { lasers: [], gens: [], extras: [], shipMods: [] }, '2': { lasers: [], gens: [], extras: [], shipMods: [] } } });
  account.user.revision = Number(account.user.revision || 0) + 1;
  const savedFixture = await fetch(url + '/api/save', { method: 'POST', headers: { Authorization: `Bearer ${account.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ user: account.user }) });
  assert.ok(savedFixture.ok);
  account.user = (await savedFixture.json()).user;
  browser = await chromium.launch({ channel: "msedge", headless: true });
  page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on('websocket', socket => socket.on('framereceived', frame => {
    try { const msg = JSON.parse(String(frame.payload)); if (msg.t === 'hangarArrival' || msg.t === 'stateCorrection') console.log('reponse transfert:', msg); } catch {}
  }));
  await page.context().route("**/*", async (route) => {
    const parsed = new URL(route.request().url());
    if (parsed.origin !== url || parsed.pathname === "/index.html" || parsed.pathname === "/game" || parsed.pathname.startsWith("/api/")) return route.continue();
    try {
      const path = resolve(root, decodeURIComponent(parsed.pathname).replace(/^\/+/, ""));
      assert.ok(path.startsWith(root + sep));
      let body = await readFile(path);
      // Acces aux vrais degats uniquement dans la reponse HTTP de ce test.
      if (parsed.pathname === '/SRC/CORE/ORBIT_ENGINE.js') {
        assert.ok(body.toString().includes('window.__ORBIT_ENGINE__ = {'));
        body = Buffer.from(body.toString().replace('window.__ORBIT_ENGINE__ = {', `
window.__STARMAP_DAMAGE_TEST__ = amount => { hurtPlayer(amount); return { preparing: !!StarJump.channel, hp: player.hp, shield: player.sh }; };
window.__STARMAP_MOVEMENT_TEST__ = {
  state: () => ({ x: player.x, y: player.y, vx: player.vx, vy: player.vy, moving: moveTarget.active,
    hangar: SESSION_HANGAR_ID, transfer: hangarSwapFx?.mode, transitioning: hangarSwapFx?.transitioning }),
  order: () => { moveTarget.active = true; moveTarget.x = player.x + 1000; moveTarget.y = player.y + 1000; player.vx = 300; player.vy = 300; },
};
window.__ORBIT_ENGINE__ = {`));
      }
      await route.fulfill({ status: 200, contentType: mime[".js"] && parsed.pathname.endsWith(".js") ? "text/javascript" : mime[parsed.pathname.slice(parsed.pathname.lastIndexOf("."))] || "application/octet-stream", body });
    } catch { await route.fulfill({ status: 404, body: "Not found" }); }
  });
  await page.addInitScript(({ token, user }) => {
    // Un refresh doit relire le cache du jeu, jamais reinstaller la fixture.
    if (localStorage.getItem("orbit_token")) return;
    localStorage.setItem("orbit_token", token);
    localStorage.setItem("orbit_user_cache", JSON.stringify({ user }));
    localStorage.setItem("orbit_current_user", JSON.stringify({ id: user.id, pseudo: user.pseudo, email: user.email }));
    sessionStorage.setItem("orbit_assets_preloaded_v1", "ready");
    sessionStorage.setItem("spawnMapId", "1-1");
  }, { token: account.token, user: account.user });
  await page.goto(url + "/index.html?map=1-1", { waitUntil: "domcontentloaded" });
  await enterGame(page, 90000);
  await page.waitForSelector("#game", { state: "visible", timeout: 15000 });
  await page.waitForFunction(() => !document.documentElement.classList.contains("orbitBooting") &&
    getComputedStyle(document.getElementById("loadingOverlay")).display === "none", null, { timeout: 60000 });

  // Activation reelle : position distante sur la meme carte, autre carte,
  // puis retour au hangar initial. Les snapshots restent actifs pendant tout le test.
  await page.evaluate(() => {
    window.__hangarCorrections = [];
    window.addEventListener('orbit:server-position', e => window.__hangarCorrections.push(e.detail));
  });
  for (const target of [...parked, { id: sourceHangar.id, lastMap: '1-1', lastPos: sourceBase }]) {
    console.log('activation vers', target.id, target.lastMap, target.lastPos);
    await page.waitForFunction(() => window.__ORBIT_ENGINE__.getHangarAccess().canActivate, null, { timeout: 12000 });
    await page.click('[data-window-id="hangarWindow"]');
    await page.locator(`[data-travel="${target.id}"]`).click();
    await page.waitForFunction(({ id, map, x, y }) => {
      const pos = window.__STARMAP_MOVEMENT_TEST__.state();
      return window.__ORBIT_ENGINE__.getEquipmentState().hangarId === id && window.__CURRENT_MAP_ID__ === map
        && Math.abs(pos.x - x) < 1 && Math.abs(pos.y - y) < 1;
    }, { id: target.id, map: target.lastMap, ...target.lastPos }, { timeout: 20000 });
    await pause(2000);
    const actual = await page.evaluate(() => window.__STARMAP_MOVEMENT_TEST__.state());
    assert.equal(actual.x, target.lastPos.x); assert.equal(actual.y, target.lastPos.y);
    const stored = (await (await fetch(url + '/api/me', { headers: { Authorization: `Bearer ${account.token}` } })).json()).user;
    const active = stored.hangars.find(h => h.active);
    assert.equal(active.id, target.id); assert.equal(active.lastMap, target.lastMap);
    assert.deepEqual(active.lastPos, target.lastPos, 'la destination ne devient jamais la position du depart');
  }
  assert.deepEqual(await page.evaluate(() => window.__hangarCorrections), [], 'aucun rollback anti-cheat pendant les activations');
  console.log('activations meme carte et autre carte : arrivees et sauvegardes valides sans rollback');

  // 1. Icône dock + ouverture : une seule fenêtre (planche hexagonale + panneau de droite).
  const dockBtn = await page.waitForSelector('[data-window-id="starMapWindow"]', { timeout: 15000 });
  assert.ok(dockBtn, "dock starMap");
  await dockBtn.click();
  await page.waitForFunction(() => !document.getElementById('starMapWindow').classList.contains('gameWinOpening'));
  await page.waitForSelector("#starMapWindow:not(.gameWinMinimized)", { timeout: 10000 });
  await page.waitForFunction(count => document.querySelectorAll('.starMapHex').length === count
    && document.querySelectorAll('#starMapEdges .starMapWire').length > 0, STARMAP_NODES.length, { timeout: 20000 });
  assert.equal(await page.locator('#starMapInfoWindow, [data-window-id="starMapInfoWindow"]').count(), 0, 'plus de fenetre de details separee');
  assert.equal(await page.locator('.starMapSide #starMapJumpBtn').count(), 1, 'panneau de droite integre');
  assert.equal(await page.$$eval('#starMapEdges .starMapWire', els => els.filter(line =>
    /maudite/i.test(`${line.dataset.from} ${line.dataset.to}`)).length), 0, 'la carte ??? n a aucune liaison');
  const overflow = await page.evaluate(() => {
    const v = document.getElementById('starMapViewport').getBoundingClientRect();
    return [...document.querySelectorAll('.starMapHex')].filter(el => {
      const r = el.getBoundingClientRect();
      return r.left < v.left - 1 || r.top < v.top - 1 || r.right > v.right + 1 || r.bottom > v.bottom + 1;
    }).map(el => el.dataset.mapId);
  });
  assert.deepEqual(overflow, [], 'toutes les tuiles tiennent dans la planche');
  await page.locator('#starMapWindow').screenshot({ path: join(tmpdir(), 'orbit-starmap-board.png') });
  for (const id of ['1-BL', 'low', 'qz', '5-2', 'MAUDITE']) {
    await page.click(`.starMapHex[data-map-id="${id}"]`);
    assert.equal(await page.$eval('#starMapJumpBtn', el => el.disabled), true, 'Jump bloque vers ' + id);
  }
  // Trajet imposé par un portail de l'aperçu (1-8 -> 1-BL).
  await page.click('.starMapHex[data-map-id="1-8"]');
  await page.click('#starMapPreviewPortals .starMapPortal[data-portal-id="p_18_to_1BL"]');
  const itinerary = await page.$$eval('#starMapItinerary li', els => els.map(el => ({ from: el.dataset.from,
    to: el.dataset.to, portal: el.dataset.portalId })));
  assert.ok(itinerary.length > 1, 'trajet en plusieurs etapes');
  assert.equal(itinerary[0].from, '1-1');
  assert.equal(itinerary.at(-1).to, '1-BL'); assert.equal(itinerary.at(-1).portal, 'p_18_to_1BL');
  assert.ok(await page.locator('.starMapWire.itinerary').count() > 0, 'liaisons du trajet surlignees');
  await page.waitForFunction(() => document.querySelector('.starMapRouteFlow')?.getAnimations()[0]?.startTime != null);
  // Clic dans le vide de la planche : trajet effacé.
  await page.evaluate(() => document.getElementById('starMapViewport').click());
  assert.equal(await page.locator('.starMapWire.itinerary').count(), 0, 'clic sur le fond efface le trajet');
  assert.equal(await page.locator('.starMapRouteFlow').count(), 0, 'effacer le trajet retire son animation');

  // 2. Sélection 1-2 puis Jump (vrai channel 10 s + switch multi validé serveur).
  await page.click('.starMapHex[data-map-id="1-2"]');
  assert.equal((await page.$eval("#starMapSelName", (e) => e.textContent)).toLowerCase(), "1-2");
  assert.equal(await page.$eval("#starMapJumpBtn", (e) => e.disabled), false, "bouton jump actif vers 1-2");
  await page.evaluate(() => {
    window.__starJumpDraws = { texts: [], swipeFrames: 0, countdowns: [] };
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE && /^\d+$/.test(node.textContent)) {
          window.__starJumpDraws.countdowns.push(node.textContent);
        }
      }
    }).observe(document.getElementById('orbitNotifications'), { childList: true });
    const fillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function(text, ...args) {
      if (this.canvas.id === 'game' && String(text).startsWith('Jump vers ')
        && !window.__starJumpDraws.texts.includes(String(text))) window.__starJumpDraws.texts.push(String(text));
      return fillText.call(this, text, ...args);
    };
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function(image, ...args) {
      if (this.canvas.id === 'game' && this.globalAlpha > 0.1
        && String(image?.src || '').includes('/PORTAL/NORMAUX/JUMP/')) window.__starJumpDraws.swipeFrames++;
      return drawImage.call(this, image, ...args);
    };
  });
  await page.click("#starMapJumpBtn");
  const stationary = await page.evaluate(() => window.__STARMAP_MOVEMENT_TEST__.state());
  assert.equal(stationary.vx, 0); assert.equal(stationary.vy, 0); assert.equal(stationary.moving, false);
  await page.waitForSelector('#starMapWindow', { state: 'hidden' });
  await page.waitForFunction(() => window.__starJumpDraws.countdowns.includes('10'));
  const miniBounds = await page.locator('#miniCanvas').boundingBox();
  assert.ok(miniBounds, 'minimap visible');
  await page.mouse.click(miniBounds.x + miniBounds.width / 2, miniBounds.y + miniBounds.height / 2);
  // Un ordre de bot deja en vol ne doit pas non plus deplacer le vaisseau.
  await page.evaluate(() => window.__STARMAP_MOVEMENT_TEST__.order());
  await pause(300);
  const locked = await page.evaluate(() => window.__STARMAP_MOVEMENT_TEST__.state());
  assert.equal(locked.x, stationary.x); assert.equal(locked.y, stationary.y);
  assert.equal(locked.vx, 0); assert.equal(locked.vy, 0); assert.equal(locked.moving, false);
  await pause(1000);
  await page.click('[data-window-id="starMapWindow"]');
  await page.waitForFunction(() => !document.getElementById('starMapWindow').classList.contains('gameWinOpening'));
  const btnText = await page.$eval("#starMapJumpBtn", (e) => e.textContent);
  console.log("bouton pendant charge:", btnText);
  assert.ok(/^Jump \([1-9]s\)$/.test(btnText), btnText);
  await page.click('[data-window-id="starMapWindow"]');
  await page.waitForSelector('#starMapWindow', { state: 'hidden' });
  await page.waitForFunction(() => window.__starJumpDraws.swipeFrames > 0, null, { timeout: 15000 });
  await page.waitForFunction(() => String(window.__CURRENT_MAP_ID__ || "").toLowerCase() === "1-2", null, { timeout: 30000 });
  console.log("arrivé en 1-2");
  const jumpDisplay = await page.evaluate(() => window.__starJumpDraws);
  assert.deepEqual(jumpDisplay.countdowns, ['10', '9', '8', '7', '6', '5', '4', '3', '2', '1'], 'decompte complet dans l affichage rapide du haut');
  assert.deepEqual(jumpDisplay.texts, [], 'aucun ancien decompte au-dessus du vaisseau');
  const jumpLogs = await page.evaluate(async userId => {
    const { readGameLogs } = await import('/SRC/CORE/GAME_LOG_STORE.js');
    const { entries } = await readGameLogs(String(userId), { pageSize: 100 });
    return entries.map(entry => entry.text);
  }, account.user.id);
  const countdownLogs = jumpLogs.filter(text => /^Jump vers 1-2 dans \d+ secondes?\.$/.test(text));
  assert.ok(countdownLogs.includes('Jump vers 1-2 dans 10 secondes.') && countdownLogs.includes('Jump vers 1-2 dans 1 seconde.'), 'le journal contient le decompte complet');
  assert.equal(new Set(countdownLogs).size, countdownLogs.length, 'chaque seconde est journalisee une seule fois');
  assert.ok(jumpLogs.includes('Jump vers 1-2 : portail activé.'), 'activation du swipe dans le journal');
  // Recharge de 30 s entre deux sauts (client + serveur).
  await page.click('[data-window-id="starMapWindow"]');
  await page.waitForFunction(() => !document.getElementById('starMapWindow').classList.contains('gameWinOpening'));
  await page.click('.starMapHex[data-map-id="1-1"]');
  assert.equal(await page.$eval('#starMapJumpBtn', el => el.disabled), true, 'Jump en recharge apres arrivee');
  assert.ok(await page.locator('#starMapCooldown').isVisible(), 'barre de recharge visible');
  await page.waitForFunction(() => !document.getElementById('starMapJumpBtn').disabled, null, { timeout: (STARMAP_JUMP_REUSE_SEC + 3) * 1000 });
  await page.click('#starMapJumpBtn');
  await page.waitForSelector('#starMapWindow', { state: 'hidden' });
  await page.waitForFunction(() => String(window.__CURRENT_MAP_ID__ || '').toLowerCase() === '1-1', null, { timeout: 20000 });
  console.log(`recharge ${STARMAP_JUMP_REUSE_SEC}s + retour en 1-1 valides`);
  await page.click('[data-window-id="starMapWindow"]');
  await page.waitForFunction(() => !document.getElementById('starMapWindow').classList.contains('gameWinOpening'));
  await page.click('.starMapHex[data-map-id="1-2"]');
  await page.waitForFunction(() => !document.getElementById('starMapJumpBtn').disabled, null, { timeout: (STARMAP_JUMP_REUSE_SEC + 3) * 1000 });
  await page.click('#starMapJumpBtn');
  const hit = await page.evaluate(() => window.__STARMAP_DAMAGE_TEST__(10));
  assert.equal(hit.preparing, false, 'un vrai degat coupe immediatement la preparation du Jump');
  await page.evaluate(() => window.__STARMAP_MOVEMENT_TEST__.order());
  const afterCancel = await page.evaluate(() => window.__STARMAP_MOVEMENT_TEST__.state());
  await pause(300);
  const resumed = await page.evaluate(() => window.__STARMAP_MOVEMENT_TEST__.state());
  assert.ok(resumed.x > afterCancel.x && resumed.y > afterCancel.y, 'le deplacement reprend apres annulation');
  await page.waitForFunction(async userId => {
    const { readGameLogs } = await import('/SRC/CORE/GAME_LOG_STORE.js');
    return (await readGameLogs(String(userId), { pageSize: 100 })).entries.some(entry => entry.text === 'Jump annulé.');
  }, account.user.id);
  assert.equal(await page.evaluate(() => window.__CURRENT_MAP_ID__), '1-1', 'le Jump annule ne change pas la carte');
  console.log('Jump annule sur degats et message journal verifie');
  // Recharger en mouvement avant l'autosave conserve le dernier snapshot,
  // puis la reconnexion et le prochain save ne doivent pas le remplacer.
  await page.addInitScript(() => {
    const cache = JSON.parse(localStorage.getItem('orbit_user_cache') || 'null');
    window.__REFRESH_POSITION_EXPECTED__ = cache?.user?.hangars?.find(h => h.active)?.lastPos;
  });
  const refreshDeparture = await page.evaluate(() => window.__STARMAP_MOVEMENT_TEST__.state());
  await page.evaluate(() => window.__STARMAP_MOVEMENT_TEST__.order());
  await page.waitForFunction(start => {
    const current = window.__STARMAP_MOVEMENT_TEST__.state();
    return Math.hypot(current.x - start.x, current.y - start.y) > 150;
  }, refreshDeparture, { timeout: 10000 });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await enterGame(page, 90000);
  await page.waitForFunction(() => getComputedStyle(document.getElementById('loadingOverlay')).display === 'none', null, { timeout: 60000 });
  const refreshedPosition = await page.evaluate(() => ({
    ...window.__STARMAP_MOVEMENT_TEST__.state(), expected: window.__REFRESH_POSITION_EXPECTED__, map: window.__CURRENT_MAP_ID__,
  }));
  assert.equal(refreshedPosition.map, '1-1');
  assert.equal(refreshedPosition.x, refreshedPosition.expected.x, 'le demarrage conserve le snapshot de fermeture');
  assert.equal(refreshedPosition.y, refreshedPosition.expected.y);
  await page.waitForTimeout(1500);
  await page.evaluate(async () => { const { flushNetUser } = await import('/SRC/CORE/ACCOUNT_NET.js'); await flushNetUser(); });
  const refreshStored = (await (await fetch(url + '/api/me', { headers: { Authorization: `Bearer ${account.token}` } })).json()).user;
  assert.deepEqual(refreshStored.hangars.find(h => h.active).lastPos, refreshedPosition.expected,
    'le prochain save serveur conserve aussi la position restauree');
  console.log('refresh en mouvement : position exacte restauree et confirmee serveur');
  assert.ok(errors.length === 0, "erreurs page: " + errors.slice(0, 3).join(" | "));
  console.log("STARMAP SMOKE OK");
} catch (error) {
  if (page) console.log('diagnostic navigateur:', await page.evaluate(() => ({
    state: window.__STARMAP_MOVEMENT_TEST__?.state(), map: window.__CURRENT_MAP_ID__,
    equipment: window.__ORBIT_ENGINE__?.getEquipmentState(),
    notices: document.getElementById('orbitNotifications')?.textContent, errors: window.__STARJUMP_ERR__,
  })).catch(() => null));
  if (page) console.log('journal navigateur:', await page.evaluate(async () => {
    const { getCurrentUserFull } = await import('/SRC/CORE/ACCOUNT.js');
    const { readGameLogs } = await import('/SRC/CORE/GAME_LOG_STORE.js');
    return (await readGameLogs(String(getCurrentUserFull().id), { pageSize: 25 })).entries.map(e => e.text);
  }).catch(() => null));
  throw error;
} finally {
  try { await browser?.close(); } catch {}
  const stopped = server.exitCode === null ? once(server, 'exit') : Promise.resolve();
  server.kill(); await stopped;
  assert.equal(dirname(resolve(temporary)), resolve(tmpdir()));
  assert.ok(basename(temporary).startsWith('orbit-starmap-'));
  await rm(temporary, { recursive: true, force: true });
}
