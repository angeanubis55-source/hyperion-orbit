// Bouclier par configuration + formations de drones : la valeur gardée pour
// une config est ABSOLUE (plafonnée au nouveau max), jamais un pourcentage.
// Rapport : Config 1 + Anneau 2M/4M -> Config 2 + autre formation -> retour
// Config 1 : le bouclier valait 50 % du nouveau max au lieu des 2M.
// Vrai jeu (Edge headless) + vrai MULTI_SERVER temporaire.
import assert from "node:assert/strict";
import { enterGame } from "./BROWSER_GAME_START.js";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import WebSocket from "ws";
import { createDrone } from "../DRONE/DRONE_TYPES.js";
import { restoreConfigShield } from "../SRC/CORE/EQUIPMENT_SYNC.js";

// ---------- 1) Unitaire : helper pur ----------
assert.deepEqual(restoreConfigShield({ sh: 2e6, shMax: 4e6 }, 3e6), { sh: 2e6, shMax: 3e6 }, "absolu conservé sous le nouveau max");
assert.deepEqual(restoreConfigShield({ sh: 2e6, shMax: 4e6 }, 1.5e6), { sh: 1.5e6, shMax: 1.5e6 }, "plafonné au nouveau max");
assert.deepEqual(restoreConfigShield({ sh: 2e6, shMax: 4e6 }, 8e6), { sh: 2e6, shMax: 8e6 }, "max plus grand : pas de bouclier gratuit");
assert.deepEqual(restoreConfigShield({ sh: 0, shMax: 4e6 }, 3e6), { sh: 0, shMax: 3e6 }, "bouclier vide reste vide");
assert.deepEqual(restoreConfigShield(null, 3e6), { sh: 3e6, shMax: 3e6 }, "première visite : plein");
assert.deepEqual(restoreConfigShield({ sh: 5e5, shMax: 0 }, 3e6), { sh: 5e5, shMax: 3e6 }, "ancien max nul : valeur gardée");
assert.deepEqual(restoreConfigShield({ sh: 1234.9, shMax: 4e6 }, 0), { sh: 0, shMax: 0 }, "plus de générateur : 0");
console.log("unitaire restoreConfigShield : OK");

// ---------- 2) Navigateur : vrai moteur ----------
const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const temporary = await mkdtemp(join(tmpdir(), "orbit-cfg-shield-"));
await writeFile(join(temporary, "index.html"), await readFile(join(root, "index.html")));
const reserve = createServer();
await new Promise(r => reserve.listen(0, "127.0.0.1", r));
const port = reserve.address().port;
await new Promise(r => reserve.close(r));
const server = spawn(process.execPath, [join(root, "SCRIPTS/MULTI_SERVER.js")], {
  cwd: temporary, windowsHide: true, env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"],
});
const url = `http://127.0.0.1:${port}`, errors = [], lastSeen = { shPct: NaN, at: 0 };
let browser, observer, output = "";
server.stdout.on("data", b => { output += b; }); server.stderr.on("data", b => { output += b; });
const pause = ms => new Promise(r => setTimeout(r, ms));
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".gif": "image/gif", ".jpg": "image/jpeg", ".mp3": "audio/mpeg" };
const api = async (path, token, body) => {
  const response = await fetch(url + path, { method: body ? "POST" : "GET", headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.ok(response.ok, path + " " + response.status); return response.json();
};
const GEN = "shd_sg3nb02";
const fit = n => ({ lasers: [], gens: Array(n).fill(GEN), extras: [], shipMods: [] });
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
  const account = await api("/api/register", null, { pseudo: "cfg-shield", email: "cfgshield@example.test", password: "test-password-123", faction: "mmo" });
  const user = { ...account.user, ship: "goliath", revision: account.user.revision + 1, schemaVersion: 4,
    inventory: { ...account.user.inventory, ships: ["goliath"], counts: { ...(account.user.inventory?.counts || {}), [GEN]: 30 } },
    drones: { items: Array.from({ length: 10 }, (_, i) => ({ ...createDrone("iris", `d${i}`), exp: 1500000, level: 6 })),
      formations: ["standard", "ring", "heart", "drill", "turtle", "dome"], activeFormation: "ring", designs: [], lastFormationChangeAt: 0 },
    // Config 1 : 15 générateurs, Config 2 : 10 (maxima différents par config).
    hangars: [{ id: "cfg-hangar", active: true, shipId: "goliath", activeConfig: 1, lastMap: "1-1", lastPos: { x: 1500, y: 1500 }, lastHpPct: 1, lastShPct: 1,
      fits: { "1": fit(15), "2": fit(10) } }],
  };
  const canonical = (await api("/api/save", account.token, { user })).user;
  const friend = await api("/api/register", null, { pseudo: "cfg-observer", email: "cfgobs@example.test", password: "test-password-123", faction: "mmo" });
  observer = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  observer.on("message", raw => { try {
    const m = JSON.parse(String(raw));
    if (Array.isArray(m.players)) for (const p of m.players) {
      if (p?.pseudo === "cfg-shield" && Number.isFinite(Number(p.shPct))) { lastSeen.shPct = Number(p.shPct); lastSeen.at = Date.now(); }
    }
  } catch {} });
  await once(observer, "open");
  observer.send(JSON.stringify({ t: "hello", token: friend.token, map: "1-1" }));
  const keepObserver = setInterval(() => { try { observer.send(JSON.stringify({ t: "pos", map: "1-1", x: 1600, y: 1600, hpPct: 1, shPct: 1, dead: false, config: 1 })); } catch {} }, 200);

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
        body = source.slice(0, end) + `\nwindow.__cfgShield = {
          // Même chemin que le bouton de formation du dock.
          formation(id) {
            account.user.drones.lastFormationChangeAt = 0;
            const r = setCurrentUserDroneFormation(id);
            if (!r.ok) throw new Error("formation " + id + " : " + r.error);
            account.user = r.user;
            applyCurrentConfigStats(false, null, true);
            return this.state();
          },
          // Même chemin que la touche C / boutons 1-2 (cooldown remis à zéro).
          config(n) { CONFIG_SWITCH.until = 0; trySwitchConfig(n); return this.state(); },
          setSh(v) { player.sh = Math.max(0, Math.min(player.shMax, Math.floor(v))); saveShieldForConfig(getActiveConfigNo()); return this.state(); },
          state() { return { cfg: getActiveConfigNo(), form: String(account.user?.drones?.activeFormation || ""),
            sh: Math.floor(player.sh), shMax: Math.floor(player.shMax), hp: Math.floor(player.hp), hpMax: Math.floor(player.hpMax),
            cache: JSON.parse(JSON.stringify(CONFIG_SHIELDS)), pseudo: account.user?.pseudo }; },
        };` + source.slice(end);
      }
      await route.fulfill({ status: 200, contentType: mime[extname(path)] || "application/octet-stream", body });
    } catch { await route.fulfill({ status: 404, body: "Not found" }); }
  });
  await page.addInitScript(({ token, user }) => {
    if (localStorage.getItem("orbit_token")) return;
    localStorage.setItem("orbit_token", token); localStorage.setItem("orbit_user_cache", JSON.stringify({ user }));
    localStorage.setItem("orbit_current_user", JSON.stringify({ id: user.id, pseudo: user.pseudo, email: user.email }));
    sessionStorage.setItem("orbit_assets_preloaded_v1", "ready"); sessionStorage.setItem("spawnMapId", "1-1");
  }, { token: account.token, user: canonical });
  await page.goto(url + "/index.html?map=1-1", { waitUntil: "domcontentloaded" });
  await enterGame(page, 90000);
  await page.waitForFunction(() => window.__cfgShield);
  await page.waitForTimeout(800);

  const S = (fn, ...args) => page.evaluate(([fn, args]) => window.__cfgShield[fn](...args), [fn, args]);
  // Max théoriques par (config, formation) mesurés dans le vrai moteur.
  const maxOf = {};
  {
    for (const form of ["ring", "heart", "drill", "standard"]) {
      for (const cfg of [1, 2]) {
        await S("config", cfg); const st = await S("formation", form);
        maxOf[`${cfg}:${form}`] = st.shMax;
      }
    }
    console.log("max mesurés :", maxOf);
    check(maxOf["1:ring"] > maxOf["1:heart"] && maxOf["1:heart"] > maxOf["1:standard"] && maxOf["1:standard"] > maxOf["1:drill"], "ordre des maxima Anneau > Cœur > Standard > Foreuse");
    check(maxOf["1:standard"] > maxOf["2:standard"], "config 1 (15 gens) > config 2 (10 gens)");
  }

  // ---- Scénario exact du rapport (une seule évaluation : aucune régénération entre les étapes) ----
  const scenario = async (label, { form1, pct1, form2, sh2Pct = null, formBack, backFirst = false }) => {
    const r = await page.evaluate(({ form1, pct1, form2, sh2Pct, formBack, backFirst }) => {
      const T = window.__cfgShield;
      T.config(1); T.formation(form1);
      const a = T.setSh(T.state().shMax * pct1);
      T.config(2);
      const b0 = T.state();
      T.formation(form2);
      if (sh2Pct !== null) T.setSh(T.state().shMax * sh2Pct);
      const b = T.state();
      let c;
      if (backFirst) { T.config(1); c = T.formation(formBack); }   // retour config 1 PUIS formation
      else { if (formBack !== form2) T.formation(formBack); c = T.config(1); }
      const d = T.config(2);                                     // et la config 2 garde aussi son absolu
      return { a, b0, b, c, d };
    }, { form1, pct1, form2, sh2Pct, formBack, backFirst });
    const expected1 = Math.min(r.a.sh, r.c.shMax);
    const oldBug = Math.floor(r.c.shMax * (r.a.sh / r.a.shMax));
    console.log(`\n[${label}] cfg1 ${form1} ${r.a.sh}/${r.a.shMax} -> cfg2 ${form2} ${r.b.sh}/${r.b.shMax} -> cfg1 ${formBack} ${r.c.sh}/${r.c.shMax} (attendu ${expected1}, ancien bug ${oldBug})`);
    check(r.c.cfg === 1 && r.c.form === formBack, `${label} : bien revenu en config 1 / ${formBack}`);
    check(r.c.sh === expected1, `${label} : config 1 garde la valeur absolue`, `${r.c.sh} != ${expected1}`);
    const expected2 = Math.min(r.b.sh, r.d.shMax);
    check(r.d.sh === expected2, `${label} : config 2 garde la valeur absolue`, `${r.d.sh} != ${expected2}`);
    return r;
  };

  console.log("\n== Scénarios ==");
  // Rapport : Anneau 50 % -> autre formation en config 2 -> retour config 1.
  await scenario("rapport Anneau 50% -> Cœur", { form1: "ring", pct1: 0.5, form2: "heart", formBack: "heart" });
  // Valeur basse : là où le bug se voyait le plus (2M devenait ~0,8M).
  await scenario("Anneau 15% -> Standard", { form1: "ring", pct1: 0.15, form2: "standard", formBack: "standard" });
  // Nouveau max plus petit que la valeur : plafonné.
  await scenario("Anneau 90% -> Foreuse (plafond)", { form1: "ring", pct1: 0.9, form2: "drill", formBack: "drill" });
  // Max plus grand au retour : pas de bouclier gratuit.
  await scenario("Foreuse 40% -> Anneau (pas de cadeau)", { form1: "drill", pct1: 0.4, form2: "ring", formBack: "ring" });
  // Config 2 abîmée elle aussi.
  await scenario("Cœur 60% / cfg2 30% -> Anneau", { form1: "heart", pct1: 0.6, form2: "ring", sh2Pct: 0.3, formBack: "ring" });
  // Formation changée APRÈS le retour en config 1 (même règle).
  await scenario("retour cfg1 puis Anneau -> Cœur", { form1: "ring", pct1: 0.5, form2: "ring", formBack: "heart", backFirst: true });
  // Aller-retour multiple sans perte (cumul d'arrondis).
  {
    const r = await page.evaluate(() => {
      const T = window.__cfgShield;
      T.config(1); T.formation("ring"); const start = T.setSh(T.state().shMax * 0.5);
      const forms = ["heart", "standard", "drill", "ring", "heart", "ring"];
      let expected = start.sh;
      for (const f of forms) { T.config(2); T.formation(f); const s = T.config(1); expected = Math.min(expected, s.shMax); }
      return { start, end: T.state(), expected };
    });
    console.log(`\n[aller-retour x6] départ ${r.start.sh}/${r.start.shMax}, fin ${r.end.sh}/${r.end.shMax} (${r.end.form}), attendu ${r.expected}`);
    // Passe par Foreuse (max plus petit) : écrêté une fois, jamais remonté gratuitement.
    check(r.end.sh === r.expected, "aller-retour x6 : valeur absolue exacte", `${r.end.sh} != ${r.expected}`);
  }

  // ---- Serveur : il garde le même absolu que le client ----
  console.log("\n== Cohérence serveur (vrais délais : 5 s entre configs) ==");
  // Le serveur refuse un changement de config < 5 s après le précédent : on
  // respecte ici les vrais délais du jeu (la touche C a la même recharge).
  const step = (fn, ...a) => page.evaluate(([fn, a]) => window.__cfgShield[fn](...a), [fn, a]);
  const serverView = async (label, ms) => {
    const from = Date.now();
    while (Date.now() - from < ms) await page.waitForTimeout(100);
    const v = lastSeen.at > from - 400 ? lastSeen.shPct : NaN;
    if (process.env.CFG_DEBUG) console.log(`  [${label}] serveur shPct ${Number.isFinite(v) ? v.toFixed(4) : "?"}`);
    return v;
  };
  const waitCd = () => page.waitForTimeout(5600);
  await waitCd();
  // Config 1 + Foreuse, bouclier 40 %, Config 2 + Anneau, retour Config 1 (Anneau).
  // Absolu : 40 % de la Foreuse = ~10 % de l'Anneau. Ancien bug : 40 % de l'Anneau.
  if ((await step("state")).cfg !== 1) { await step("config", 1); await waitCd(); }
  await step("formation", "drill"); await page.waitForTimeout(2300);
  const s1 = await step("setSh", (await step("state")).shMax * 0.4);
  await serverView("cfg1 foreuse 40%", 1200);
  // Référence = valeur au moment exact du switch (la régénération a tourné entre-temps).
  const leaving = await page.evaluate(() => { const before = window.__cfgShield.state(); window.__cfgShield.config(2); return before; });
  await page.waitForTimeout(2300);
  await step("formation", "ring"); await waitCd();
  const back = await step("config", 1);
  const absPct = back.sh / back.shMax, bugPct = s1.sh / s1.shMax;
  console.log(`client retour cfg1 : ${back.sh}/${back.shMax} (${(absPct * 100).toFixed(1)} %), ancien bug ${(bugPct * 100).toFixed(1)} %`);
  check(back.sh === Math.min(leaving.sh, back.shMax), "client : retour config 1 en valeur absolue", `${back.sh} vs ${leaving.sh}`);
  const srv = await serverView("retour cfg1", 900);
  const after = await step("state");
  console.log(`serveur juste après : ${(srv * 100).toFixed(1)} %  (client ${(after.sh / after.shMax * 100).toFixed(1)} %)`);
  check(Number.isFinite(srv), "joueur visible par l'observateur", output.slice(-600));
  check(Math.abs(srv - after.sh / after.shMax) <= 0.03, "serveur et client d'accord (±3 %)");
  check(srv < (absPct + bugPct) / 2, "serveur : valeur absolue, pas l'ancien pourcentage");

  check(errors.length === 0, "aucune erreur JS", errors.join(" | "));
  clearInterval(keepObserver);
  console.log(failures ? `\n${failures} ÉCHEC(S)` : "\nTOUT EST OK");
  process.exitCode = failures ? 1 : 0;
} finally {
  try { observer?.close(); } catch {}
  try { await browser?.close(); } catch {}
  server.kill();
  await rm(temporary, { recursive: true, force: true }).catch(() => {});
}
