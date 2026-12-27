// Extras consommables (IEM / ISH / CL04K ; la SMB est refusée en zone de
// non-agression, donc pas testée ici) : chaque utilisation retire
// 1 unité, côté jeu ET côté serveur, et le stock ne remonte jamais tout seul.
// Vrai jeu (Edge headless) + vrai MULTI_SERVER temporaire.
import assert from "node:assert/strict";
import { enterGame } from "./BROWSER_GAME_START.js";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const MAP = process.env.EXTRA_MAP || "1-1";
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const temporary = await mkdtemp(join(tmpdir(), "orbit-extra-stock-"));
await writeFile(join(temporary, "index.html"), await readFile(join(root, "index.html")));
const reserve = createServer();
await new Promise(r => reserve.listen(0, "127.0.0.1", r));
const port = reserve.address().port;
await new Promise(r => reserve.close(r));
const server = spawn(process.execPath, [join(root, "SCRIPTS/MULTI_SERVER.js")], {
  cwd: temporary, windowsHide: true, env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"],
});
const url = `http://127.0.0.1:${port}`, errors = [];
let browser, output = "";
server.stdout.on("data", b => { output += b; }); server.stderr.on("data", b => { output += b; });
const pause = ms => new Promise(r => setTimeout(r, ms));
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".gif": "image/gif", ".jpg": "image/jpeg", ".mp3": "audio/mpeg" };
const api = async (path, token, body) => {
  const response = await fetch(url + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.ok(response.ok, path + " " + response.status); return response.json();
};
let failures = 0;
const check = (cond, label, detail = "") => {
  if (cond) console.log("  ok   " + label);
  else { failures++; console.log("  FAIL " + label + (detail ? "  -> " + detail : "")); }
};
try {
  let ready = false;
  for (let i = 0; i < 80; i++) {
    try { ready = (await fetch(url + "/api/ping")).ok; } catch {}
    if (ready || server.exitCode !== null) break;
    await pause(100);
  }
  assert.ok(ready, output);
  const account = await api("/api/register", null, { pseudo: "extra-stock", email: "extras@example.test", password: "test-password-123", faction: "mmo" });
  const token = account.token;
  let cur = (await api("/api/me", token)).user;
  await api("/api/save", token, { user: { ...cur, credits: 5_000_000_000, revision: cur.revision + 1 }, baseRevision: cur.revision, saveId: "fund" });
  // Achat réel via la boutique du serveur (comme le joueur) : 5 de chaque.
  for (const id of ["extra_iem", "extra_ish", "extra_smb", "extra_cloak"]) await api("/api/shop/buy", token, { itemId: id, quantity: 5 });
  const canonical = (await api("/api/me", token)).user;
  console.log("stock serveur après achat :", JSON.stringify(canonical.extras || {}));

  browser = await chromium.launch({ channel: "msedge", headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", async route => {
    const parsed = new URL(route.request().url());
    if (parsed.origin !== url || parsed.pathname === "/index.html" || parsed.pathname === "/game" || parsed.pathname.startsWith("/api/")) return route.continue();
    try {
      const path = resolve(root, decodeURIComponent(parsed.pathname).replace(/^\/+/, ""));
      assert.ok(path.startsWith(root + sep));
      let body = await readFile(path);
      if (parsed.pathname === "/SRC/CORE/ORBIT_ENGINE.js") {
        const source = body.toString("utf8"), end = source.lastIndexOf("\n}");
        body = source.slice(0, end) + `\nwindow.__extraAudit = {
          counts() { return { iem: extraCount("iem"), ish: extraCount("ish"), smb: extraCount("smb"), cloak: extraCount("cloak") }; },
          resetCd() { pulseCd = 0; ishCd = 0; smbCd = 0; cloakCd = 0; },
          use(k) { this.resetCd(); if (k === "iem") usePulse(); else if (k === "ish") useIsh(); else if (k === "smb") useSmb(); else if (k === "cloak") toggleCpuCloak(); return this.counts(); },
          uncloak() { try { if (isPlayerCpuCloaked()) toggleCpuCloak(); } catch {} return this.counts(); },
          away() { player.x = 6000; player.y = 4000; player.vx = 0; player.vy = 0; try { moveTarget.active = false; } catch {} },
        };` + source.slice(end);
      }
      await route.fulfill({ status: 200, contentType: mime[extname(path)] || "application/octet-stream", body });
    } catch { await route.fulfill({ status: 404, body: "Not found" }); }
  });
  await page.addInitScript(({ token, user, MAP }) => {
    if (localStorage.getItem("orbit_token")) return;
    localStorage.setItem("orbit_token", token); localStorage.setItem("orbit_user_cache", JSON.stringify({ user }));
    localStorage.setItem("orbit_current_user", JSON.stringify({ id: user.id, pseudo: user.pseudo, email: user.email }));
    sessionStorage.setItem("orbit_assets_preloaded_v1", "ready"); sessionStorage.setItem("spawnMapId", MAP);
  }, { token, user: canonical, MAP });
  await page.goto(url + "/index.html?map=" + MAP, { waitUntil: "domcontentloaded" });
  await enterGame(page, 90000);
  await page.waitForFunction(() => window.__extraAudit);

  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__extraAudit.away());
  const start = await page.evaluate(() => window.__extraAudit.counts());
  console.log("stock jeu au départ :", JSON.stringify(start));
  check(start.iem === 5 && start.ish === 5 && start.smb === 5 && start.cloak === 5, "jeu : 5 de chaque au départ");
  const serverExtras = async () => (await api("/api/me", token)).user.extras || {};
  for (const k of ["iem", "ish", "cloak"]) {
    const local = await page.evaluate(k => window.__extraAudit.use(k), k);
    await page.waitForTimeout(1200);
    const later = await page.evaluate(() => window.__extraAudit.counts());
    if (k === "cloak") await page.evaluate(() => window.__extraAudit.uncloak());
    const srv = await serverExtras();
    console.log(`  ${k} : jeu juste après ${local[k]}, jeu +1.2 s ${later[k]}, serveur ${srv[k]}`);
    check(local[k] === 4, `${k} : le jeu retire 1 tout de suite`, String(local[k]));
    check(later[k] === 4, `${k} : le compteur ne remonte pas`, String(later[k]));
    check(Number(srv[k]) === 4, `${k} : le serveur retire 1`, String(srv[k]));
  }
  // 2e utilisation (après la recharge serveur de 30 s, simulée : on attend).
  console.log("  attente 31 s (recharge serveur) ...");
  await page.waitForTimeout(31000);
  for (const k of ["iem", "ish"]) {
    const local = await page.evaluate(k => window.__extraAudit.use(k), k);
    await page.waitForTimeout(1200);
    const later = await page.evaluate(() => window.__extraAudit.counts());
    const srv = await serverExtras();
    console.log(`  ${k} (2e) : jeu ${local[k]} -> ${later[k]}, serveur ${srv[k]}`);
    check(later[k] === 3 && Number(srv[k]) === 3, `${k} : 2e utilisation décomptée partout`);
  }
  check(errors.length === 0, "aucune erreur JS", errors.join(" | "));
  console.log(failures ? `\n${failures} ÉCHEC(S)` : "\nTOUT EST OK");
} finally {
  try { await browser?.close(); } catch {}
  server.kill();
  await rm(temporary, { recursive: true, force: true }).catch(() => {});
}
process.exitCode = failures ? 1 : 0;
