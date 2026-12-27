import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { fileURLToPath } from "node:url";

// Serveur sur un port libre et SQLite temporaire : aucun compte réel utilisé.
const temporary = await mkdtemp(join(tmpdir(), "orbit-loading-progress-"));
const reserve = createServer();
await new Promise(done => reserve.listen(0, "127.0.0.1", done));
const { port } = reserve.address();
await new Promise(done => reserve.close(done));
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const server = spawn(process.execPath, [fileURLToPath(new URL("./MULTI_SERVER.js", import.meta.url))], {
  cwd: root, windowsHide: true, env: { ...process.env, PORT: String(port), ORBIT_DATA_DIR: temporary },
  stdio: ["ignore", "pipe", "pipe"],
});
let serverOutput = "";
server.stdout.on("data", chunk => { serverOutput += chunk; });
server.stderr.on("data", chunk => { serverOutput += chunk; });
let browser;
try {
  const url = `http://127.0.0.1:${port}/`;
  let ready = false;
  for (let i = 0; i < 100 && !ready; i++) {
    try { ready = (await fetch(url + "api/ping")).ok; } catch {}
    if (!ready) await new Promise(done => setTimeout(done, 100));
  }
  assert.ok(ready, serverOutput);
  const registered = await fetch(url + "api/register", { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ pseudo: "loading-progress", email: "loading-progress@example.test", password: "test-password-123", faction: "mmo" }) });
  assert.ok(registered.ok);
  const account = await registered.json();
  browser = await chromium.launch({ channel: "msedge", headless: true });
  const context = await browser.newContext({ serviceWorkers: "block" });
  const page = await context.newPage();
  const errors = [];
  let delayedImports = 0;
  page.on("pageerror", error => errors.push(error.message));
  // Retarder l'import du secteur courant pour vérifier la progression même
  // quand sa configuration met du temps à arriver, sans charger une autre map.
  await page.route("**/MAPS/1-1/WORLD.js", async route => {
    delayedImports++;
    await new Promise(done => setTimeout(done, 700));
    await route.continue();
  });
  await page.addInitScript(({ token, user }) => {
    localStorage.setItem("orbit_token", token);
    localStorage.setItem("orbit_user_cache", JSON.stringify({ user }));
    localStorage.setItem("orbit_current_user", JSON.stringify({ id: user.id, pseudo: user.pseudo, email: user.email }));
    window.loadingHistory = [];
    const observer = new MutationObserver(() => {
      const track = document.querySelector(".loadingTrack");
      if (!track) return;
      const percent = Number(track.getAttribute("aria-valuenow"));
      const overlay = document.getElementById("loadingOverlay");
      const ready = overlay.classList.contains("isReady");
      const previous = window.loadingHistory.at(-1);
      if (!previous || previous.percent !== percent || previous.ready !== ready) {
        window.loadingHistory.push({ percent, ready });
      }
    });
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-valuenow", "class"] });
   }, { token: account.token, user: account.user });
  for (const phase of ["delayed imports", "cold", "cached"]) {
    await page.goto(new URL("index.html?map=1-1", url).href, { waitUntil: "domcontentloaded" });
    // Démarrage automatique : secteur prêt (100 %) puis entrée en jeu.
    await page.waitForFunction(() => { const o = document.getElementById("loadingOverlay"); return o && (o.classList.contains("isReady") || getComputedStyle(o).display === "none"); }, null, { timeout: 90000 });
    const history = await page.evaluate(() => window.loadingHistory);
    const regressions = history.filter((entry, i) => i > 0 && entry.percent < history[i - 1].percent);
    console.log(JSON.stringify({ phase, updates: history.length, regressions, first: history[0], last: history.at(-1) }));
    assert.equal(regressions.length, 0, "la progression ne recule jamais");
    assert.ok(history.every(entry => Number.isFinite(entry.percent) && entry.percent >= 0 && entry.percent <= 100));
    assert.ok(history.every(entry => entry.percent < 100 || entry.ready), "100 % est reserve au secteur pret");
    assert.equal(history.at(-1).percent, 100);
    assert.equal(history.at(-1).ready, true);
    assert.equal(await page.locator("#loadingPercent").textContent(), "100 %");
    assert.deepEqual(errors, []);
    if (phase === "delayed imports") {
      assert.ok(delayedImports > 0, "un import doit avoir ete retarde");
      // Retirer l'interception pour verifier aussi le cache HTTP natif.
      await page.unroute("**/MAPS/1-1/WORLD.js");
    }
  }
} finally {
  await browser?.close();
  const stopped = server.exitCode === null ? once(server, "exit") : Promise.resolve();
  server.kill();
  await stopped;
  assert.equal(dirname(resolve(temporary)), resolve(tmpdir()));
  assert.ok(basename(temporary).startsWith("orbit-loading-progress-"));
  await rm(temporary, { recursive: true, force: true });
}
