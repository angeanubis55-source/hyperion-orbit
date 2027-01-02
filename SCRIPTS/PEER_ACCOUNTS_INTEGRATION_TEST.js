// Compte commun entre trois vrais serveurs aux bases séparées ; le troisième a
// les crédits infinis.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer as createNetServer } from "node:net";

const SECRET = "secret-partage-".repeat(4);
const PASS = "ancien-password-123", NEXT = "nouveau-password-456";
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
async function freePort() {
  const s = createNetServer(); s.listen(0, "127.0.0.1"); await once(s, "listening");
  const { port } = s.address(); await new Promise((done) => s.close(done)); return port;
}

test("compte commun, progression séparée", { timeout: 60_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "orbit-peer-")), mails = [];
  const mail = createServer((req, res) => {
    const chunks = []; req.on("data", (c) => chunks.push(c));
    req.on("end", () => { mails.push(JSON.parse(Buffer.concat(chunks).toString("utf8"))); res.end("{}"); });
  });
  mail.listen(0, "127.0.0.1"); await once(mail, "listening");
  const ports = [await freePort(), await freePort(), await freePort()];
  const children = ports.map((port, i) => spawn(process.execPath, [resolve("SCRIPTS/MULTI_SERVER.js")], {
    cwd: resolve(), windowsHide: true, stdio: "ignore",
    env: { ...process.env, PORT: String(port), ORBIT_DATA_DIR: join(dir, `s${i + 1}`), ORBIT_SERVER_ID: String(i + 1),
      ORBIT_PEER_URL: ports.filter((p) => p !== port).map((p) => `http://127.0.0.1:${p}`).join(","), ORBIT_PEER_SECRET: SECRET, ORBIT_INFINITE_CREDITS: i === 2 ? "1" : "", ORBIT_MAIL_API_KEY: "k", ORBIT_ADMIN_PASS: i === 0 ? "admin-commun" : i === 1 ? "admin-commun" : "autre",
      ORBIT_MAIL_FROM: "a@b.test", ORBIT_MAIL_API_URL: `http://127.0.0.1:${mail.address().port}/`, ORBIT_PUBLIC_URL: `http://127.0.0.1:${port}` },
  }));
  const api = (i) => async (path, body, headers = {}) => {
    const r = await fetch(`http://127.0.0.1:${ports[i]}${path}`, { method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...headers }, body: body && JSON.stringify(body) });
    return { status: r.status, ...(await r.json()) };
  };
  const one = api(0), two = api(1), three = api(2);
  const link = (key) => new URL(mails.at(-1).text.match(/https?:\/\/\S+/)[0]).searchParams.get(key);
  const join1 = async (server, pseudo, email, extra = {}) => {
    const out = await server("/api/register", { pseudo, email, password: PASS, faction: "mmo", ...extra });
    assert.equal(out.status, 202, JSON.stringify(out));
    assert.ok((await server("/api/auth/verify-email", { token: link("verify") })).ok);
  };
  const login = (server, pseudoOrEmail, password, faction) => server("/api/login", { pseudoOrEmail, password, faction });
  try {
    for (const server of [one, two, three]) for (let i = 0; i < 100; i++) {
      try { if ((await server("/api/ping")).servers === 3) break; } catch {} await pause(100);
    }
    await join1(one, "Ancien", "ancien@peer-example.com");
    const first = await login(one, "Ancien", PASS);

    // Arrivée sur le serveur 2.
    assert.equal((await login(two, "Ancien", "faux-mot-de-passe")).status, 401);
    const ask = await login(two, "Ancien", PASS);
    assert.equal(ask.code, "CHOOSE_FACTION"); assert.equal(ask.faction, "mmo"); assert.equal(ask.token, undefined);
    const arrived = await login(two, "Ancien", PASS, "vru");
    assert.ok(arrived.token); assert.equal(arrived.user.id, first.user.id); assert.equal(arrived.user.faction, "vru");
    assert.equal(arrived.user.password, undefined);
    assert.ok((await login(two, "Ancien", PASS)).token, "plus de choix de firme ensuite");
    assert.equal((await login(one, "Ancien", PASS)).user.faction, "mmo", "serveur 1 intact");

    // Identité réservée, dans les deux sens.
    assert.equal((await two("/api/register", { pseudo: "Autre", email: "ancien@peer-example.com", password: PASS, faction: "mmo" })).status, 409);
    await join1(one, "Reserve", "reserve@peer-example.com");
    assert.equal((await two("/api/register", { pseudo: "Reserve", email: "x@peer-example.com", password: PASS, faction: "mmo" })).status, 409);

    // Nouveau joueur du serveur 2 : import local refusé, puis arrivée sur le 1.
    await join1(two, "Neuf", "neuf@peer-example.com", { migrate: { pseudo: "Neuf", email: "neuf@peer-example.com", password: PASS, credits: 9e15 } });
    assert.equal((await login(two, "Neuf", PASS)).user.credits, 250_000_000);
    assert.ok((await login(one, "Neuf", PASS, "eic")).token);

    // Troisième serveur : un joueur inscrit sur le 2 y arrive aussi, et son
    // argent revient au maximum après un achat.
    const rich = await login(three, "Neuf", PASS, "mmo");
    assert.equal(rich.user.credits, 999_999_999_999);
    const auth = { Authorization: `Bearer ${rich.token}` };
    const bought = await three("/api/shop/buy", { itemId: "laser_lf3", quantity: 1, mode: "credits" }, auth);
    assert.equal(bought.status, 200, JSON.stringify(bought).slice(0, 200));
    assert.equal((await three("/api/me", undefined, auth)).user.credits, 999_999_999_999);
    assert.ok((await login(three, "Ancien", PASS, "mmo")).token);
    assert.equal((await login(two, "Neuf", PASS)).user.credits, 250_000_000, "les autres serveurs gardent leur solde");

    // Panneau admin du serveur 1 : agit sur le serveur choisi, et lui seul.
    const adm = (server) => ({ "x-admin-token": "admin-commun", ...(server ? { "x-orbit-server": String(server) } : {}) });
    const listed = await one("/api/admin/servers", undefined, adm());
    assert.deepEqual(listed.servers.map((s) => [s.id, s.name, s.online]), [[1, "Genesis", true], [2, "Nova", true], [3, "Ragnarok (PVP)", true]]);
    const names = async (server) => (await one("/api/admin/accounts", undefined, adm(server))).accounts.map((x) => x.pseudo).sort();
    assert.deepEqual(await names(1), ["Ancien", "Neuf", "Reserve"]); assert.deepEqual(await names(2), ["Ancien", "Neuf"]);
    const given = await one("/api/admin/give", { pseudo: "Neuf", amount: 5 }, adm(2));
    assert.equal(given.ok, true, JSON.stringify(given));
    assert.equal((await login(two, "Neuf", PASS)).user.credits, 250_000_005);
    assert.equal((await login(one, "Neuf", PASS)).user.credits, 250_000_000);
    assert.equal((await two("/api/admin/admin-log", undefined, adm())).list.length, 1, "action notée sur le serveur visé");
    assert.equal((await one("/api/admin/admin-log", undefined, adm())).list.length, 0);
    assert.equal((await one("/api/admin/accounts", undefined, adm(9))).status, 502);
    assert.equal((await two("/api/admin/accounts", undefined, { "x-orbit-server": "1" })).status, 401);
    assert.equal((await two("/api/admin/accounts", undefined, { "x-orbit-peer": "faux" })).status, 401);

    // Mot de passe changé sur l'un : l'ancien ne marche plus nulle part.
    await two("/api/auth/forgot-password", { email: "ancien@peer-example.com" });
    assert.ok((await two("/api/auth/reset-password", { token: link("reset"), password: NEXT })).ok);
    await pause(500);
    for (const server of [one, two, three]) {
      assert.equal((await login(server, "Ancien", PASS)).status, 401);
      assert.ok((await login(server, "Ancien", NEXT)).token);
    }
    assert.equal((await one("/api/me", undefined, { Authorization: `Bearer ${first.token}` })).status, 401);

    // Pseudo de connexion changé sur l'un : suivi partout, pseudo en jeu intact.
    const neuf = { Authorization: `Bearer ${(await login(two, "Neuf", PASS)).token}` };
    assert.equal((await two("/api/account/login", { value: "Reserve", currentPassword: PASS }, neuf)).status, 409, "pris sur le serveur 1");
    assert.ok((await two("/api/account/login", { value: "NeufLogin", currentPassword: PASS }, neuf)).ok);
    await pause(500);
    for (const server of [one, two, three]) {
      assert.equal((await login(server, "Neuf", PASS)).status, 401);
      assert.equal((await login(server, "NeufLogin", PASS)).user.pseudo, "Neuf");
    }

    // Compte jamais venu sur le 2 : la demande est relayée une seule fois.
    const before = mails.length;
    await two("/api/auth/forgot-username", { email: "reserve@peer-example.com" });
    await two("/api/auth/forgot-username", { email: "absent@peer-example.com" });
    assert.equal(mails.length, before + 1); assert.match(mails.at(-1).text, /Reserve/);

    // Questions entre serveurs : invisibles sans le secret.
    assert.equal((await one("/api/peer/login", { key: "Ancien", password: NEXT })).status, 404);
    assert.equal((await one("/api/peer/login", { key: "Ancien", password: NEXT }, { "x-orbit-peer": "x".repeat(SECRET.length) })).status, 404);

    // Serveur 1 éteint : le 2 continue pour ceux qui y sont déjà.
    children[0].kill(); await once(children[0], "exit");
    assert.ok((await login(two, "Ancien", NEXT)).token);
    assert.equal((await login(two, "Reserve", PASS)).status, 503);
  } finally {
    await Promise.all(children.map(async (c) => { if (c.exitCode == null && !c.killed) { c.kill(); await Promise.race([once(c, "exit"), pause(2000)]); } }));
    mail.closeAllConnections(); await new Promise((done) => mail.close(done));
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
});
