"use strict";
// Écran de mort : cause affichée (pilote, NPC, radiations, nébuleuse, lien
// de bouclier, défaut), rendu traduit avec la cause en cyan, relecture après
// rechargement, gel progressif de l'image et traductions des 20 langues.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, readdirSync } from "node:fs";

const engine = readFileSync(new URL("../SRC/CORE/ORBIT_ENGINE.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
const start = engine.indexOf('const DEATH_DEFAULT_TEXT = "Vous avez été détruit.";');
const end = engine.indexOf("function startDeathSequence()", start);
assert.ok(start >= 0 && end > start, "bloc de l'écran de mort introuvable");
const block = engine.slice(start, end);

// Mini DOM : suffisant pour renderDeathCause (texte + span.respawnReason).
function makeEl(tag = "h2") {
  return {
    tag, attrs: {}, children: [], className: "", textContent: "",
    setAttribute(k, v) { this.attrs[k] = String(v); },
    replaceChildren(...nodes) { this.children = nodes; },
  };
}

function makeEngine({ dict = {}, killedBy = null } = {}) {
  const env = {
    clock: 0,
    saved: 0,
    pendingCleared: 0,
    overlays: [],
    fades: [],
    netSelf: { killedBy },
    player: { dead: false },
    respawnEl: makeEl(),
  };
  const context = vm.createContext({
    performance: { now: () => env.clock },
    NPC_TYPES: {
      npc_Streuner: { name: "-=[ Streuner ]=-" },
      npc_Kristallin: { name: "-=[ Kristallin ]=-" },
    },
    getNetSelf: () => env.netSelf,
    player: env.player,
    i18nText: s => (Object.prototype.hasOwnProperty.call(dict, s) ? dict[s] : s),
    document: {
      createTextNode: text => ({ text: String(text) }),
      createElement: tag => makeEl(tag),
      getElementById: id => (id === "respawnCause" ? env.respawnEl : null),
    },
    sessionStorage: { getItem: k => (k === "orbit_death_pending" ? "1" : null) },
    markDeathPending: () => { env.saved++; },
    clearDeathPending: () => { env.pendingCleared++; },
    showRespawnOverlay: show => { env.overlays.push(show); },
    SFX: { fadeTo: (v, s) => env.fades.push([v, s]) },
    applyMusicVolume: () => {},
  });
  vm.runInContext(block + `
    globalThis.api = {
      note: notePlayerAttacker, notePilot: notePlayerAttackerPilot, describe: describePlayerDeath,
      fromServer: deathCauseFromServer, upgrade: upgradeDeathCauseFromServer, restore: restoreDeathCause,
      render: renderDeathCause, beginFreeze: beginDeathFreeze, tickFreeze: tickDeathFreeze,
      skipsDraw: deathFreezeSkipsDraw, audioMul: deathAudioMul, freeze: deathFreeze,
      get cause() { return deathCause; }, set cause(v) { deathCause = v; },
      reset() { lastPlayerAttacker = null; },
      DEFAULT: DEATH_DEFAULT_TEXT,
    };`, context);
  return { api: context.api, env };
}

const flat = el => el.children.map(n => (n.text != null ? n.text : `[${n.textContent}]`)).join("");

test("cause : les radiations passent avant tout", () => {
  const { api } = makeEngine({ killedBy: { k: "pilot", n: "Rival" } });
  api.note({ type: "npc_Streuner" });
  assert.deepEqual({ ...api.describe("radiation") }, { fmt: "Vous avez été détruit par la [zone de radiation]." });
});

test("cause : le tueur désigné par le serveur passe avant le dernier assaillant local", () => {
  const { api } = makeEngine({ killedBy: { k: "npc", t: "npc_Kristallin" } });
  api.notePilot("Quelqu'un");
  assert.deepEqual({ ...api.describe() }, { fmt: "Un {0} vous a éliminé.", reason: "Kristallin", npc: true });
  const pilot = makeEngine({ killedBy: { k: "pilot", n: "  Rival  " } });
  assert.deepEqual({ ...pilot.api.describe() }, { fmt: "Vous avez été tué par le pilote {0}.", reason: "Rival" });
});

test("cause : tueur serveur invalide ignoré", () => {
  const { api } = makeEngine();
  assert.equal(api.fromServer(null), null);
  assert.equal(api.fromServer({ k: "pilot", n: "   " }), null);
  assert.equal(api.fromServer({ k: "npc", t: "npc_inconnu" }), null);
  assert.equal(api.fromServer({ k: "autre" }), null);
});

test("cause : dernier assaillant local (NPC, JPC, joueur, nébuleuse, lien)", () => {
  const { api } = makeEngine();
  api.note({ type: "npc_Streuner" });
  assert.deepEqual({ ...api.describe() }, { fmt: "Un {0} vous a éliminé.", reason: "Streuner", npc: true });
  // Tir d'un NPC déjà mort : type inconnu mais nom conservé sur le projectile.
  api.note({ type: "npc_disparu", name: "-=[ Boss Lordakia ]=-" });
  assert.equal(api.describe().reason, "Boss Lordakia");
  api.note({ isJpcBot: true, jpcPseudo: "BotPilote", type: "npc_Streuner" });
  assert.deepEqual({ ...api.describe() }, { fmt: "Vous avez été tué par le pilote {0}.", reason: "BotPilote" });
  api.note({ _netPlayer: 7, pseudo: "Joueur2" });
  assert.equal(api.describe().reason, "Joueur2");
  api.note({ _deathKind: "nebula" });
  assert.deepEqual({ ...api.describe() }, { fmt: "Vous avez été détruit par votre propre [nébuleuse toxique]." });
  api.note({ _deathKind: "shieldLink" });
  assert.deepEqual({ ...api.describe() }, { fmt: "Vous avez été détruit par votre propre [lien de bouclier]." });
  // Source sans nom ni type : l'assaillant précédent est conservé.
  api.note({});
  api.note(null);
  assert.equal(api.describe().fmt, "Vous avez été détruit par votre propre [lien de bouclier].");
});

test("cause : « Vous avez été détruit. » seulement en dernier recours", () => {
  const { api } = makeEngine();
  assert.deepEqual({ ...api.describe() }, { fmt: api.DEFAULT });
  api.note({ type: "npc_Streuner" });
  api.reset();
  assert.deepEqual({ ...api.describe() }, { fmt: api.DEFAULT });
});

test("cause : complétée par le serveur après coup, puis sauvegardée", () => {
  const { api, env } = makeEngine();
  env.player.dead = true;
  api.cause = { fmt: api.DEFAULT };
  api.upgrade({ dead: true, killedBy: { k: "pilot", n: "Rival" } });
  assert.equal(api.cause.reason, "Rival");
  assert.equal(env.saved, 1, "rechargement : la cause complétée est sauvegardée");
  assert.equal(flat(env.respawnEl), "Vous avez été tué par le pilote [Rival].");
  // Une cause déjà connue n'est jamais remplacée.
  api.upgrade({ dead: true, killedBy: { k: "pilot", n: "Autre" } });
  assert.equal(api.cause.reason, "Rival");
  // Vivant : rien ne change.
  env.player.dead = false;
  api.cause = { fmt: api.DEFAULT };
  api.upgrade({ dead: true, killedBy: { k: "pilot", n: "Autre" } });
  assert.equal(api.cause.fmt, api.DEFAULT);
});

test("relecture après rechargement : nouveau et ancien format, valeurs bornées", () => {
  const { api } = makeEngine();
  assert.deepEqual({ ...api.restore({ fmt: "Un {0} vous a éliminé.", reason: "Streuner", npc: true }) },
    { fmt: "Un {0} vous a éliminé.", reason: "Streuner", npc: true });
  assert.deepEqual({ ...api.restore("Vous avez été détruit par la [zone de radiation].") },
    { fmt: "Vous avez été détruit par la [zone de radiation]." });
  assert.deepEqual({ ...api.restore(null) }, { fmt: api.DEFAULT });
  assert.deepEqual({ ...api.restore({ fmt: 3 }) }, { fmt: api.DEFAULT });
  assert.equal(api.restore({ fmt: "x".repeat(500), reason: "y".repeat(500) }).reason.length, 40);
});

test("rendu : la cause est isolée (cyan) dans la phrase traduite", () => {
  const dict = {
    "Vous avez été tué par le pilote \uE000.": "You were killed by pilot \uE000.",
    "Un \uE000 vous a éliminé.": "\uE000 に排除されました。",
    "Streuner": "ストリューナー",
    "Vous avez été détruit par la [zone de radiation].": "You were destroyed by the [radiation zone].",
  };
  const { api } = makeEngine({ dict });
  const el = makeEl();
  api.cause = { fmt: "Vous avez été tué par le pilote {0}.", reason: "Rival" };
  api.render(el);
  assert.equal(flat(el), "You were killed by pilot [Rival].");
  assert.equal(el.children[1].className, "respawnReason");
  assert.equal(el.attrs.translate, "no", "le traducteur DOM ne retouche pas la phrase");
  // Nom de NPC traduit, placé où la langue le met.
  api.cause = { fmt: "Un {0} vous a éliminé.", reason: "Streuner", npc: true };
  api.render(el);
  assert.equal(flat(el), "[ストリューナー] に排除されました。");
  // Sans nom : la partie entre crochets de la traduction est la cause.
  api.cause = { fmt: "Vous avez été détruit par la [zone de radiation]." };
  api.render(el);
  assert.equal(flat(el), "You were destroyed by the [radiation zone].");
  // Défaut : une seule phrase, sans partie en cyan.
  api.cause = { fmt: api.DEFAULT };
  api.render(el);
  assert.equal(el.children.length, 1);
  assert.equal(flat(el), "Vous avez été détruit.");
  // Traduction sans marqueur : phrase française complète, jamais de trou.
  const broken = makeEngine({ dict: { "Un \uE000 vous a éliminé.": "Eliminated." } });
  broken.api.cause = { fmt: "Un {0} vous a éliminé.", reason: "Streuner", npc: true };
  broken.api.render(el);
  assert.equal(flat(el), "Un Streuner vous a éliminé.");
});

test("gel de l'image : ralenti jusqu'à l'arrêt, son coupé, reprise à la réparation", () => {
  const { api, env } = makeEngine();
  env.player.dead = true;
  api.beginFreeze();
  assert.deepEqual(env.fades.at(-1), [0, 0], "les sons sont coupés net (le son de mort est hors coupure)");
  assert.equal(api.audioMul(), 0, "musique coupée net");
  let last = 1;
  for (let i = 0; i < 15; i++) {
    const scale = api.tickFreeze(0.1);
    assert.ok(scale <= last && scale >= 0.05, `ralenti décroissant (${scale})`);
    last = scale;
    assert.equal(api.skipsDraw(), false, "encore dessiné pendant le ralenti");
  }
  assert.ok(api.audioMul() < 0.1);
  api.tickFreeze(0.2);
  assert.equal(api.freeze.frozen, true);
  assert.equal(api.tickFreeze(0.1), 1, "figé : la simulation reprend son temps normal en arrière-plan");
  assert.equal(api.skipsDraw(), true, "figé : plus rien n'est redessiné");
  api.freeze.redraw = true;
  assert.equal(api.skipsDraw(), false, "redimensionnement : une image redessinée");
  assert.equal(api.skipsDraw(), true);
  env.player.dead = false;
  assert.equal(api.tickFreeze(0.1), 1);
  assert.equal(api.freeze.active, false, "réparation : le gel s'arrête");
  assert.deepEqual(env.fades.at(-1), [1, 0], "réparation : les sons reviennent");
  assert.equal(api.skipsDraw(), false);
});

test("traductions : les 6 phrases de mort existent dans les 20 langues", async () => {
  const dir = new URL("../SRC/I18N/", import.meta.url);
  const langs = readdirSync(dir).filter(f => /^[A-Z]{2}\.js$/.test(f));
  assert.equal(langs.length, 20);
  const bracketed = [
    "Vous avez été détruit par la [zone de radiation].",
    "Vous avez été détruit par votre propre [nébuleuse toxique].",
    "Vous avez été détruit par votre propre [lien de bouclier].",
  ];
  const patterns = ["Vous avez été tué par le pilote {0}.", "Un {0} vous a éliminé."];
  for (const file of langs) {
    const { default: lang } = await import(new URL(file, dir));
    assert.ok(lang.texts["Vous avez été détruit."], `${file} : phrase par défaut`);
    for (const key of bracketed) {
      assert.match(String(lang.texts[key] || ""), /^[^[\]]*\[[^[\]]+\][^[\]]*$/, `${file} : « ${key} » avec la cause entre crochets`);
    }
    for (const key of patterns) {
      const value = String(lang.patterns?.[key] || "");
      assert.equal(value.split("{0}").length, 2, `${file} : « ${key} » avec un seul {0}`);
    }
  }
});

test("remis en vie sans réparation (saut de portail) : voile et mort en attente effacés", () => {
  const { api, env } = makeEngine();
  env.player.dead = true;
  api.beginFreeze();
  api.tickFreeze(0.5);
  assert.deepEqual(env.overlays, [], "toujours mort : l'écran de mort reste");
  env.player.dead = false;
  assert.equal(api.tickFreeze(0.016), 1);
  assert.deepEqual(env.overlays, [false]);
  assert.equal(env.pendingCleared, 1);
  assert.equal(api.freeze.active, false);
});
