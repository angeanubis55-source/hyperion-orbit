import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { chromium } from 'playwright-core';
import { writeFile, mkdir, stat, mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { NPC_TYPES } from '../NPC/NPC_TYPES.js';
import { ROCKET_IDS } from '../COMBAT/ROCKET_TYPES.js';

const networkName = process.argv.find(arg => arg.startsWith('--network='))?.split('=')[1] || 'local';
const networks = {
  local: { latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
  limited: { latency: 80, downloadThroughput: 5_000_000 / 8, uploadThroughput: 1_000_000 / 8 },
  slow: { latency: 150, downloadThroughput: 1_500_000 / 8, uploadThroughput: 500_000 / 8 },
};
assert.ok(networks[networkName], 'Unknown network profile');

// Serveur sur un port libre et SQLite temporaire : aucun compte réel utilisé.
const temporary = await mkdtemp(join(tmpdir(), 'orbit-sector-loading-'));
const reserve = createServer();
await new Promise(done => reserve.listen(0, '127.0.0.1', done));
const { port } = reserve.address();
await new Promise(done => reserve.close(done));
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const server = spawn(process.execPath, [fileURLToPath(new URL('./MULTI_SERVER.js', import.meta.url))], {
  cwd: root, windowsHide: true, env: { ...process.env, PORT: String(port), ORBIT_DATA_DIR: temporary },
  stdio: ['ignore', 'pipe', 'pipe'],
});
const serverErrors = [];
let serverOutput = '';
server.stdout.on('data', data => { serverOutput += data; });
server.stderr.on('data', data => { serverOutput += data; if (!/ExperimentalWarning|--trace-warnings/.test(String(data))) serverErrors.push(String(data)); });
let browser;
try {
  const url = `http://127.0.0.1:${port}/`;
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    try { ready = (await fetch(url + 'api/ping')).ok; } catch {}
    if (!ready) await new Promise(done => setTimeout(done, 100));
  }
  assert.ok(ready, serverOutput);
  const registered = await fetch(url + 'api/register', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pseudo: 'sector-loading', email: 'sector-loading@example.test', password: 'test-password-123', faction: 'mmo' }) });
  assert.ok(registered.ok);
  const account = await registered.json();
  const resource = new URL('NPC/NPC_SPRITES/STREUNER/1.png', url);
  const first = await fetch(resource);
  assert.equal(first.status, 200);
  const etag = first.headers.get('etag');
  assert.ok(etag);
  await first.arrayBuffer();
  const validated = await fetch(resource, { headers: { 'If-None-Match': etag } });
  assert.equal(validated.status, 304);
  assert.equal((await validated.arrayBuffer()).byteLength, 0);
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  page.setDefaultTimeout(300000);
  page.setDefaultNavigationTimeout(300000);
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, ...networks[networkName] });
  const errors = [], requests = [];
  // These optional in-game sprites are documented as absent in rockets.js;
  // retain their diagnostics while rejecting every other missing resource.
  const optionalRocketPaths = new Set(ROCKET_IDS.map(id => `/COMBAT/MUNITIONS/${id.toUpperCase()}.png`));
  const missingOptionalSprites = new Set();
  const destinationNpcPath = '/' + NPC_TYPES.npc_StreuneR8.sprite.path;
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  page.on('response', response => {
    const path = new URL(response.url()).pathname;
    if (response.status() === 404 && optionalRocketPaths.has(path)) missingOptionalSprites.add(path);
    // Account APIs are outside this static-server resource test.
    else if (response.status() >= 400 && !path.startsWith('/api/') && !path.endsWith('favicon.ico')) errors.push(`${response.status()} ${response.url()}`);
  });
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem('orbit_token', token);
    localStorage.setItem('orbit_user_cache', JSON.stringify({ user }));
    localStorage.setItem('orbit_current_user', JSON.stringify({ id: user.id, pseudo: user.pseudo, email: user.email }));
    // Ressources chargées jusqu'au secteur prêt (100 %), figées à cet
    // instant : le jeu démarre seul ensuite et continue à charger en fond.
    performance.setResourceTimingBufferSize(50000);
    const snap = () => { window.__readyResources = performance.getEntriesByType('resource').map(e => new URL(e.name).pathname); };
    new MutationObserver(() => {
      if (!window.__readyResources && document.getElementById('loadingOverlay')?.classList.contains('isReady')) snap();
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'] });
  }, { token: account.token, user: account.user });
  const results = { date: new Date().toISOString(), browser: browser.version(), network: networkName,
    networkConditions: networks[networkName], cacheValidationStatus: validated.status, phases: [] };
  const boot = async label => {
    requests.length = 0;
    const start = Date.now();
    await page.goto(new URL('index.html?map=1-1', url).href, { waitUntil: 'domcontentloaded' });
    // Démarrage automatique : secteur prêt (100 %) puis entrée en jeu.
    await page.waitForFunction(() => { const o = document.getElementById('loadingOverlay'); return o && (o.classList.contains('isReady') || getComputedStyle(o).display === 'none'); }, null, { timeout: 300000 });
    const readyMs = Date.now() - start;
    const seen = await page.evaluate(() => window.__readyResources || performance.getEntriesByType('resource').map(e => new URL(e.name).pathname));
    assert.equal(seen.includes('/ASSETS_MANIFEST.json'), false, 'Global asset manifest must not be fetched');
    assert.equal(new Set(seen.filter(p => /^\/NPC\/NPC_SPRITES\/STREUNER\/\d+\.png$/.test(p))).size, 32, 'All original Streuner frames must be prepared');
    assert.equal(seen.some(p => /\/NPC\/NPC_SPRITES\/STREUNER\/sheet\./.test(p)), false);
    assert.equal(seen.some(p => p.startsWith(destinationNpcPath)), false, 'Remote-sector NPC must stay unloaded');
    // Base mère MMO dessinée en modules (HOMEBASE_MODULES), plus CENTRE.png.
    assert.ok(seen.some(p => p.startsWith('/ASSETS/BASES/MMO/HOME/')), 'base MMO modulaire preparee : ' + JSON.stringify(seen.filter(p => /^\/ASSETS\/(BASES\/)?MMO\//.test(p))));
    assert.ok(seen.includes('/ASSETS/MMO/BEACON.png'));
    assert.equal(seen.some(p => /^\/ASSETS\/(BASES\/)?(EIC|VRU|PIRATES)\//.test(p)), false, 'Other sectors bases must not load at boot');
    for (let frame = 1; frame <= 30; frame++) {
      assert.ok(seen.includes(`/ASSETS/LIFE_STEAL/${frame}.png`), `Energy Leech frame ${frame} prepared before entry`);
    }
    assert.ok(seen.includes('/ASSETS/VOL_DE_VIE_EFFET_INVERSE/1.png'));
    // Plafond relevé de 2000 à 3000 (27/12/2026) : ~2700 fichiers préparés
    // avant l'entrée (interface, carte stellaire, boîtes, PET, effets).
    const BOOT_BUDGET = 3000;
    if (seen.length >= BOOT_BUDGET) {
      const groups = {};
      for (const p of seen) { const k = p.split('/').slice(0, 4).join('/'); groups[k] = (groups[k] || 0) + 1; }
      console.log(JSON.stringify(Object.entries(groups).sort((a, b) => b[1] - a[1]).slice(0, 25)));
    }
    assert.ok(seen.length < BOOT_BUDGET, `Excessive boot resources: ${seen.length}`);
    const progress = await page.locator('#loadingOverlay .loadingTrack').getAttribute('aria-valuenow');
    assert.equal(progress, '100');
    const resources = await Promise.all([...new Set(seen)].map(async path => {
      try { return { path, bytes: (await stat(resolve(process.cwd(), '.' + decodeURIComponent(path)))).size }; }
      catch { return { path, bytes: 0 }; }
    }));
    results.phases.push({ label, readyMs, requests: seen.length, pngRequests: seen.filter(p => p.endsWith('.png')).length,
      uniqueResourceBytes: resources.reduce((sum, item) => sum + item.bytes, 0),
      largestResources: resources.sort((a,b) => b.bytes-a.bytes).slice(0, 8) });
    console.log(JSON.stringify({ network: networkName, ...results.phases.at(-1) }));
    // This static-server test checks resource preparation before entering play.
    // DEPART now requires an authenticated WebSocket server; map preparation
    // itself can be exercised without connecting or creating a real account.
  };
  await boot('cold 1-1');
  await page.evaluate(() => sessionStorage.setItem('orbit_assets_preloaded_v1', 'ready'));
  await boot('reload with legacy cache flag');
  requests.length = 0;
  const transitionStart = Date.now();
  await page.evaluate(async () => { await window.__SWITCH_MAP__('1-8'); });
  assert.equal(await page.evaluate(() => window.__CURRENT_MAP_ID__), '1-8');
  assert.ok(requests.some(p => p.startsWith(destinationNpcPath)), 'Destination NPC must load on sector transition');
  results.phases.push({ label: 'transition 1-8', readyMs: Date.now() - transitionStart, requests: requests.length });
  console.log(JSON.stringify({ network: networkName, ...results.phases.at(-1) }));
  requests.length = 0;
  const returnStart = Date.now();
  await page.evaluate(async () => { await window.__SWITCH_MAP__('1-1'); });
  assert.equal(await page.evaluate(() => window.__CURRENT_MAP_ID__), '1-1');
  assert.equal(requests.filter(p => p.startsWith('/NPC/')).length, 0, 'Loaded NPC images must be reused on return');
  assert.equal(requests.includes('/ASSETS_MANIFEST.json'), false);
  results.phases.push({ label: 'return 1-1', readyMs: Date.now() - returnStart, requests: requests.length });
  requests.length = 0;
  await page.evaluate(async () => { await window.__SWITCH_MAP__('5-2'); });
  assert.equal(await page.evaluate(() => window.__CURRENT_MAP_ID__), '5-2');
  assert.ok(requests.includes('/ASSETS/PIRATES/CENTRE.webp'), 'Pirate base must be prepared on entry to its sector');
  results.phases.push({ label: 'pirate sector 5-2', requests: requests.length });
  requests.length = 0;
  await page.evaluate(async () => { await window.__SWITCH_MAP__('1-1'); });
  // Les anim.json des modules sont libérés en quittant une base (relus
  // depuis le cache HTTP) ; les images, elles, doivent être réutilisées.
  assert.equal(requests.some(p => /^\/ASSETS\/(BASES\/)?(MMO|EIC|VRU|PIRATES)\//.test(p) && !p.endsWith('/anim.json')), false, 'Visited bases must be reused : ' + JSON.stringify(requests.filter(p => /^\/ASSETS\/(BASES\/)?(MMO|EIC|VRU|PIRATES)\//.test(p)).slice(0, 12)));
  assert.deepEqual(errors, []);
  results.errors = errors;
  results.missingOptionalSprites = [...missingOptionalSprites];
  assert.deepEqual(serverErrors, []);
  await mkdir('TEST/REPORTS/sector-loading', { recursive: true });
  await writeFile(`TEST/REPORTS/sector-loading/${networkName === 'local' ? 'results' : networkName}.json`, JSON.stringify(results, null, 2) + '\n');
  console.log(JSON.stringify(results, null, 2));
} finally {
  await browser?.close();
  server.kill();
  await once(server, 'exit').catch(() => {});
  await rm(temporary, { recursive: true, force: true }).catch(() => {});
}
