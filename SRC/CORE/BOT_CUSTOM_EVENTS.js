"use strict";

// ============================================================================
// BOT : CUSTOM EVENTS (onglet « Custom events » de la fenêtre Bot).
// ============================================================================
// Un événement = un nom, un interrupteur, une recharge, des conditions (toutes
// doivent être vraies : ET) et des actions (exécutées dans l'ordre). Ce
// module ne connaît pas le moteur : il décrit les choix, nettoie les réglages
// sauvegardés et dit si un événement doit partir. Les actions sont jouées
// par ORBIT_ENGINE (botTickCustomEvents).
//
// Format sauvegardé (Bot.customEvents, localStorage du bot) :
//   { id, on, name, cooldown, conds: [{ type, value }], acts: [{ type, value, hold }] }
// ============================================================================

export const BOT_CE_MAX_EVENTS = 30;
export const BOT_CE_MAX_CONDS = 8;
export const BOT_CE_MAX_ACTS = 8;
// Recharge par défaut entre deux déclenchements (s) ; « Toutes les » a son
// propre rythme.
export const BOT_CE_DEFAULT_COOLDOWN = 10;

// Conditions. value : nombre borné par min / max (aucune si unit est vide).
export const BOT_CE_CONDITIONS = Object.freeze([
  { id: "every", label: "Toutes les", unit: "s", min: 1, max: 3600, def: 30 },
  { id: "hpBelow", label: "Coque sous", unit: "%", min: 1, max: 99, def: 40 },
  { id: "hpAbove", label: "Coque au-dessus de", unit: "%", min: 1, max: 99, def: 80 },
  { id: "shBelow", label: "Bouclier sous", unit: "%", min: 1, max: 99, def: 30 },
  { id: "shAbove", label: "Bouclier au-dessus de", unit: "%", min: 1, max: 99, def: 80 },
  { id: "foes", label: "Attaqué par au moins", unit: "NPC", min: 1, max: 30, def: 3 },
  { id: "targetHpBelow", label: "Cible sous", unit: "% de vie", min: 1, max: 99, def: 50 },
  { id: "allyHpBelow", label: "Allié du groupe sous", unit: "% de vie", min: 1, max: 99, def: 50 },
  { id: "combat", label: "En combat", unit: "" },
  { id: "noCombat", label: "Hors combat", unit: "" },
].map((c) => Object.freeze(c)));

// Actions. param : liste à choisir (formation, config, ammo) ; hold : durée
// de maintien (s) pendant laquelle le bot garde ce choix au lieu du sien.
// group : rubrique de la liste déroulante. Toute action est vérifiée avant de
// partir (stock, recharge, possession, vaisseau) : si elle ne peut pas être
// lancée, elle est sautée sans rien consommer.
export const BOT_CE_ACTION_GROUPS = Object.freeze([
  { id: "extras", label: "Extras" },
  { id: "tech", label: "High tech & aptitudes" },
  { id: "weapons", label: "Roquettes, mines & feux" },
  { id: "setup", label: "Réglages" },
  { id: "bar", label: "Barre d'action & touches" },
]);
export const BOT_CE_ACTIONS = Object.freeze([
  { id: "iem", label: "Lancer une IEM", group: "extras" },
  { id: "ish", label: "Lancer une ISH", group: "extras" },
  { id: "smb", label: "Lancer une SMB", group: "extras" },
  { id: "cloak", label: "Se camoufler", group: "extras" },
  { id: "tech", label: "Utiliser une high tech", param: "tech", group: "tech" },
  { id: "ability", label: "Utiliser une aptitude", param: "ability", group: "tech" },
  { id: "rocket", label: "Tirer une roquette", param: "rocket", group: "weapons" },
  { id: "salvo", label: "Tirer une salve (lance-roquettes)", group: "weapons" },
  { id: "mine", label: "Poser une mine", param: "mine", group: "weapons" },
  { id: "firework", label: "Poser un feu d'artifice", param: "firework", group: "weapons" },
  { id: "formation", label: "Passer en formation", param: "formation", hold: true, group: "setup" },
  { id: "config", label: "Passer en configuration", param: "config", hold: true, group: "setup" },
  { id: "ammo", label: "Passer en munition", param: "ammo", hold: true, group: "setup" },
  { id: "pet", label: "Mode P.E.T", param: "pet", group: "setup" },
  // Touche du jeu (raccourci des paramètres) et slot de la barre d'action
  // (1-20 : barre principale, 21-30 : barre rapide) : le contenu est vérifié
  // comme l'action correspondante avant d'être joué.
  { id: "key", label: "Presser une touche", param: "key", group: "bar" },
  { id: "slot", label: "Utiliser un slot", param: "slot", group: "bar" },
].map((a) => Object.freeze(a)));

// Raccourcis jouables par un custom event (les slots ont leur action, et
// Start / Stop Bot arrêterait le bot lui-même).
export const BOT_CE_KEY_ACTIONS = Object.freeze([
  "toggleAttack", "fireRocket", "switchConfig", "portal", "petToggle", "petCombat",
  "tertiaryToggle", "toggleDock", "toggleWindows",
]);
export const BOT_CE_SLOT_COUNT = 30;

export const BOT_CE_HOLD_DEFAULT = 10;
export const BOT_CE_HOLD_MAX = 3600;

const condDef = (type) => BOT_CE_CONDITIONS.find((c) => c.id === type) || null;
const actDef = (type) => BOT_CE_ACTIONS.find((a) => a.id === type) || null;
export { condDef as botCeConditionDef, actDef as botCeActionDef };

const intIn = (v, min, max, fallback) => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
};

let idSeq = 0;
export function newBotCeId() {
  idSeq = (idSeq + 1) % 1e6;
  return `ce${Date.now().toString(36)}${idSeq.toString(36)}`;
}

export function newBotCeCondition(type = "hpBelow") {
  const def = condDef(type) || condDef("hpBelow");
  return { type: def.id, value: def.unit ? def.def : 0 };
}

export function newBotCeAction(type = "iem") {
  const def = actDef(type) || actDef("iem");
  return {
    type: def.id,
    value: def.param === "config" ? "1" : def.param === "ammo" ? "x1" : def.param === "formation" ? "standard"
      : def.param === "key" ? "toggleAttack" : def.param === "slot" ? "1" : def.param === "pet" ? "combat" : "",
    hold: def.hold ? BOT_CE_HOLD_DEFAULT : 0,
  };
}

// Nouvel événement prêt à l'emploi : « ISH si coque sous 40 % ».
export function newBotCustomEvent(index = 0) {
  return {
    id: newBotCeId(), on: true, name: `Événement ${index + 1}`,
    cooldown: BOT_CE_DEFAULT_COOLDOWN,
    conds: [newBotCeCondition("hpBelow")],
    acts: [newBotCeAction("ish")],
  };
}

function normCond(raw) {
  const def = condDef(String(raw?.type || ""));
  if (!def) return null;
  return { type: def.id, value: def.unit ? intIn(raw?.value, def.min, def.max, def.def) : 0 };
}

function normAct(raw, { formations = null, ammos = null } = {}) {
  const def = actDef(String(raw?.type || ""));
  if (!def) return null;
  let value = String(raw?.value ?? "");
  if (def.param === "config") value = value === "2" ? "2" : "1";
  else if (def.param === "ammo") value = ammos && !ammos.includes(value.toLowerCase()) ? "x1" : (value.toLowerCase() || "x1");
  else if (def.param === "formation") value = formations && !formations.includes(value) ? (formations[0] || "standard") : (value || "standard");
  else if (def.param === "key") value = BOT_CE_KEY_ACTIONS.includes(value) ? value : "toggleAttack";
  else if (def.param === "slot") value = String(intIn(value, 1, BOT_CE_SLOT_COUNT, 1));
  // Aptitude : gardée telle quelle (elle peut appartenir à un autre vaisseau).
  else if (def.param === "ability") value = /^ability_[\w-]{1,100}$/.test(value) ? value : "";
  // Tech, roquette, mine, feu : identifiant du catalogue (vérifié au lancement).
  else if (def.param === "tech" || def.param === "rocket" || def.param === "mine" || def.param === "firework") {
    value = /^[\w-]{1,60}$/.test(value) ? value.toLowerCase() : "";
  }
  else if (def.param === "pet") value = /^(passive|combat|gear:[a-z0-9_-]{1,20})$/.test(value) ? value : "combat";
  else value = "";
  return { type: def.id, value, hold: def.hold ? intIn(raw?.hold, 0, BOT_CE_HOLD_MAX, BOT_CE_HOLD_DEFAULT) : 0 };
}

// Liste sauvegardée -> liste propre (types inconnus retirés, bornes).
export function normalizeBotCustomEvents(raw, opts = {}) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const ev of raw.slice(0, BOT_CE_MAX_EVENTS)) {
    if (!ev || typeof ev !== "object") continue;
    let id = String(ev.id || "").slice(0, 40);
    if (!id || seen.has(id)) id = newBotCeId();
    seen.add(id);
    out.push({
      id,
      on: ev.on !== false,
      name: String(ev.name ?? "").slice(0, 40),
      cooldown: intIn(ev.cooldown, 0, 3600, BOT_CE_DEFAULT_COOLDOWN),
      conds: (Array.isArray(ev.conds) ? ev.conds : []).map(normCond).filter(Boolean).slice(0, BOT_CE_MAX_CONDS),
      acts: (Array.isArray(ev.acts) ? ev.acts : []).map((a) => normAct(a, opts)).filter(Boolean).slice(0, BOT_CE_MAX_ACTS),
    });
  }
  return out;
}

// État de chaque événement (non sauvegardé) : { started, startAt, fired, lastFire, everyFired, everyAt }.
// ctx : { hpPct, shPct, foes, inCombat, targetHpPct (null sans cible),
//   allyHpPct (PV du membre du groupe le plus bas sur la map, null sans) }.
// Vrai si toutes les conditions tiennent et que la recharge est passée.
// Un événement sans condition ou sans action ne part jamais.
export function botCustomEventDue(ev, state, ctx, nowMs) {
  if (!ev?.on || !ev.conds?.length || !ev.acts?.length) return false;
  const st = state;
  if (!st.started) { st.started = true; st.startAt = nowMs; }
  for (const c of ev.conds) {
    switch (c.type) {
      case "every": {
        const from = st.everyFired ? st.everyAt : st.startAt;
        if (nowMs - from < c.value * 1000) return false;
        break;
      }
      case "hpBelow": if (!(ctx.hpPct < c.value)) return false; break;
      case "hpAbove": if (!(ctx.hpPct > c.value)) return false; break;
      case "shBelow": if (!(ctx.shPct < c.value)) return false; break;
      case "shAbove": if (!(ctx.shPct > c.value)) return false; break;
      case "foes": if (!(ctx.foes >= c.value)) return false; break;
      case "targetHpBelow": if (!(ctx.targetHpPct != null && ctx.targetHpPct < c.value)) return false; break;
      case "allyHpBelow": if (!(ctx.allyHpPct != null && ctx.allyHpPct < c.value)) return false; break;
      case "combat": if (!ctx.inCombat) return false; break;
      case "noCombat": if (ctx.inCombat) return false; break;
      default: return false;
    }
  }
  // « Toutes les » fixe le rythme ; sinon la recharge évite le spam tant que
  // la condition reste vraie (coque basse...).
  const hasEvery = ev.conds.some((c) => c.type === "every");
  if (!hasEvery && st.fired && nowMs - st.lastFire < ev.cooldown * 1000) return false;
  return true;
}

export function markBotCustomEventFired(ev, state, nowMs) {
  state.fired = true;
  state.lastFire = nowMs;
  if (ev.conds.some((c) => c.type === "every")) { state.everyFired = true; state.everyAt = nowMs; }
}
