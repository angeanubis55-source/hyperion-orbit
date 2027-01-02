// SRC/CORE/ACCOUNT_NET.js — Comptes serveur (mode multi).
// Fusion pure : aucun import de ACCOUNT.js (pas de cycle).
// - navigateur : session serveur obligatoire, avec cache de reprise local ;
// - readUsers/writeUsers/readCurrent/writeCurrent branchent ici et les
//   sauvegardes partent en POST /api/save (debounce 2 s) ;
// - revision serveur strictement croissante : anti-ecrasement (409 stale).

import { mergeBattlepassProgress } from "../../QUEST/BATTLEPASS.js";

const TOKEN_KEY = "orbit_token";
const CACHE_KEY = "orbit_user_cache";
const CUR_KEY = "orbit_current_user";

let memUser = null;
let memToken = null;
let saveTimer = null;
let saveInFlight = null;
let authoritativeWriter = null;
// Référence serveur indépendante du compte mutable. Une révision locale
// élevée ne prouve pas que ses achats incluent les dernières récompenses.
let serverBase = null;
let retrySave = null;
let knownRewardRevision = 0;
const serverRewards = new Map();
let nextSaveId = 0;
const accountWriteNotice = () => ({
  ok: false,
  busy: true,
  ignored: true,
  silent: true,
});
const pendingAuthoritativeOperations = new Set();
function beginAuthoritativeOperation(key) {
  if (pendingAuthoritativeOperations.has(key)) return false;
  pendingAuthoritativeOperations.add(key);
  return true;
}
function createAuthoritativeWriter() {
  let release;
  const writer = { done: new Promise(resolve => { release = resolve; }), release };
  authoritativeWriter = writer;
  return writer;
}
async function waitForAuthoritativeWriter() {
  while (authoritativeWriter) {
    const active = authoritativeWriter;
    await active.done;
  }
  return createAuthoritativeWriter();
}
function finishAuthoritativeOperation(writer, key) {
  pendingAuthoritativeOperations.delete(key);
  if (writer && authoritativeWriter === writer) {
    authoritativeWriter = null;
    writer.release();
    if (netActive() && !same(memUser, serverBase)) schedulePush();
  }
}
let pendingGalaxyGates = null;
function cachePendingGalaxyGates() {
  if (memUser?.id) lsSet(`orbit_pending_gg:${memUser.id}`, pendingGalaxyGates ? JSON.stringify(pendingGalaxyGates) : null);
}
function restorePendingGalaxyGates() {
  pendingGalaxyGates = null;
  try { pendingGalaxyGates = JSON.parse(lsGet(`orbit_pending_gg:${memUser.id}`) || "null"); } catch {}
  retainPendingGalaxyGates(memUser);
  if (pendingGalaxyGates) schedulePush();
}
function retainPendingGalaxyGates(user) {
  if (pendingGalaxyGates && user) user.galaxyGates = structuredClone(pendingGalaxyGates);
  return user;
}
let refreshStarted = false;

function lsGet(k) {
  try { return localStorage.getItem(k); } catch { return null; }
}
function lsSet(k, v) {
  try {
    if (v == null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {}
}

export function netActive() {
  return memUser != null && typeof memUser === "object" && memToken != null && memToken !== "";
}

export function netList() {
  return memUser ? [memUser] : [];
}

export function netCurrent() {
  if (!memUser) return null;
  return { id: memUser.id, pseudo: memUser.pseudo, email: memUser.email };
}

// Quota modules vu par le SERVEUR (arbitre du quota journalier) : jour +
// compteur de son dernier état connu (roll, save, refresh). Sert à
// réconcilier l'affichage local quand le navigateur et le serveur ne sont
// pas sur le même jour calendaire (minuit, fuseaux, dérive d'horloge) :
// sinon le compteur local repasse à 20/20 alors que le serveur refuse.
export function netModuleQuota() {
  try {
    const q = serverBase?.stats?.moduleDailyRolls;
    if (!netActive() || !q || typeof q.day !== "string") return null;
    return { day: q.day, count: Math.max(0, Math.floor(Number(q.count) || 0)) };
  } catch { return null; }
}
// Un refus serveur autoritaire (ex : quota épuisé) met à jour la référence
// sans attendre le prochain adopt : l'affichage suit aussitôt.
export function noteServerModuleQuota(quota) {
  try {
    if (!netActive() || !quota || typeof quota.day !== "string") return false;
    if (!serverBase || typeof serverBase !== "object") return false;
    serverBase.stats ||= {};
    serverBase.stats.moduleDailyRolls = {
      day: quota.day,
      count: Math.max(0, Math.floor(Number(quota.count ?? quota.used) || 0)),
    };
    return true;
  } catch { return false; }
}

export function netStore(list, { pilotDisksOnly = false, durable = false } = {}) {
  const arr = Array.isArray(list) ? list : [];
  const mine = (memUser && arr.find((u) => u && u.id === memUser.id)) || arr[0] || null;
  // Ce mutateur ne touche que crédits et disques, sur le compte déjà chargé.
  // Garder l'envoi/cache habituel sans parcourir tout l'inventaire au clic.
  if (pilotDisksOnly && mine && mine === memUser) {
    writeCache(memUser, durable);
    schedulePush();
    return;
  }
  if (mine && typeof mine === "object") {
    // Memes garde-fous que le legacy (writeUsers) : plafond historique,
    // sentinelle Infinity -> -1 (JSON ne porte pas Infinity).
    try {
      if (Array.isArray(mine.inventory?.moduleRollHistory) && mine.inventory.moduleRollHistory.length > 500) {
        mine.inventory.moduleRollHistory = mine.inventory.moduleRollHistory.slice(-500);
      }
    } catch {}
    // Comparaison structurelle (pas de double JSON.stringify a chaque save).
    if (!same(mine.galaxyGates, serverBase?.galaxyGates)) {
      pendingGalaxyGates = mine.galaxyGates ? structuredClone(mine.galaxyGates) : null;
    }
    // Le moteur conserve des références à ce compte et à son P.E.T. Les
    // détacher à chaque save perdrait les mutations de la frame suivante.
    // Seuls la référence serveur et le snapshot envoyé sont des copies.
    // Seule source d'Infinity du compte : ammo.x1 (sentinelle -1 stockee,
    // relue comme Infinity par ensureUserShape). Plus de parcours complet
    // du compte ici : les serialiseurs ont leur replacer et same() gere
    // les deux cotes. Le live reste mutable, les snapshots sont des copies.
    if (mine.ammo && mine.ammo.x1 === Infinity) mine.ammo.x1 = -1;
    memUser = retainPendingSelections(mine);
    cachePendingGalaxyGates();
    writeCache(memUser, durable);
    schedulePush();
  }
}

// Les mutateurs demandent une sauvegarde ici. Le delta vient maintenant de
// memUser - serverBase, arbre et équipements compris. Un deuxième journal
// arithmétique débiterait les mêmes opérations deux fois.
function noteAccountMutation() { if (netActive()) schedulePush(); }
export const noteNetPurchase = noteAccountMutation;
export const noteNetConsumption = noteAccountMutation;
export const noteNetEquipmentSold = noteAccountMutation;
export const noteNetUpgradeCharge = noteAccountMutation;
export const noteNetSkylabMoved = noteAccountMutation;
export const noteNetGateEnergy = noteAccountMutation;
export const noteNetUpgradeConsumed = noteAccountMutation;
export const noteNetPetFuelConsumed = noteAccountMutation;
export const noteNetCreditGain = noteAccountMutation;
export const noteNetResourceGain = noteAccountMutation;

// Sélections (munitions, roquettes, lanceurs, autos, formation) en attente
// d'acceptation serveur : rejouées sur le canon en cas de 409. Sans ça,
// un adopt entre l'écriture immédiate et le push accepté restaure
// l'ancienne sélection (rollback du choix, puis repush = perte définitive).
const pendingSelections = {};
const pendingSelectionVersions = {};
const SELECTION_KEYS = ["ammoActive", "rocketActive", "launcherActive", "rocketAuto", "launcherAuto", "droneFormation", "droneFormationAt"];
let selectionVersion = 0;
function cachePendingSelections() {
  if (!memUser?.id) return;
  lsSet(`orbit_pending_selections:${memUser.id}`, Object.keys(pendingSelections).length ? JSON.stringify(pendingSelections) : null);
}

export function noteNetSelection(patch = null) {
  if (!netActive()) return;
  if (!patch || typeof patch !== "object") return;
  const version = ++selectionVersion;
  for (const key of SELECTION_KEYS) {
    if (patch[key] === undefined) continue;
    pendingSelections[key] = patch[key];
    pendingSelectionVersions[key] = version;
  }
  cachePendingSelections();
}

function retainPendingSelections(user) {
  if (!user) return user;
  const sel = pendingSelections;
  if (sel.ammoActive !== undefined) {
    user.ammoActive = sel.ammoActive;
    user.ammo ||= {};
    user.ammo.active = sel.ammoActive;
  }
  for (const key of ["rocketActive", "launcherActive", "rocketAuto", "launcherAuto"]) {
    if (sel[key] !== undefined) user[key] = sel[key];
  }
  if (sel.droneFormation !== undefined || sel.droneFormationAt !== undefined) {
    user.drones ||= {};
    if (sel.droneFormation !== undefined) user.drones.activeFormation = sel.droneFormation;
    if (sel.droneFormationAt !== undefined) user.drones.lastFormationChangeAt = sel.droneFormationAt;
  }
  return user;
}

function restorePendingSelections() {
  for (const key of Object.keys(pendingSelections)) delete pendingSelections[key];
  for (const key of Object.keys(pendingSelectionVersions)) delete pendingSelectionVersions[key];
  try { noteNetSelection(JSON.parse(lsGet(`orbit_pending_selections:${memUser.id}`) || "null")); } catch {}
  retainPendingSelections(memUser);
  if (Object.keys(pendingSelections).length) {
    // La selection peut dater d'un clic juste avant fermeture, donc sa
    // revision doit depasser celle du cache charge au demarrage.
    memUser.revision = Math.max(0, Number(memUser.revision) || 0) + 1;
    schedulePush();
  }
}

function clearPendingSelections(versions, snapshot, acceptedUser) {
  for (const key of Object.keys(versions || {})) {
    if (pendingSelectionVersions[key] !== versions[key]) continue;
    const actual = key === "droneFormation" ? acceptedUser?.drones?.activeFormation
      : key === "droneFormationAt" ? acceptedUser?.drones?.lastFormationChangeAt : acceptedUser?.[key];
    const sent = key === "droneFormation" ? snapshot?.drones?.activeFormation
      : key === "droneFormationAt" ? snapshot?.drones?.lastFormationChangeAt : snapshot?.[key];
    // Seule une confirmation de ce choix precis retire l'attente.
    if (actual !== sent) continue;
    delete pendingSelections[key];
    delete pendingSelectionVersions[key];
  }
  cachePendingSelections();
}
function resetPendingAccountState() {
  for (const key of Object.keys(pendingSelections)) delete pendingSelections[key];
  for (const key of Object.keys(pendingSelectionVersions)) delete pendingSelectionVersions[key];
  serverBase = null;
  retrySave = null;
  knownRewardRevision = 0;
  serverRewards.clear();
  if (authoritativeWriter) authoritativeWriter.release?.();
  authoritativeWriter = null;
  pendingAuthoritativeOperations.clear();
}

export function netSetCurrent(cur) {
  if (!cur) {
    // Logout : coupe la session serveur (best effort) + nettoie tout.
    const tok = memToken || lsGet(TOKEN_KEY);
    memUser = null;
    memToken = null;
    pendingGalaxyGates = null;
    try { clearTimeout(saveTimer); } catch {}
    saveTimer = null;
    resetPendingAccountState();
    lsSet(TOKEN_KEY, null);
    clearAccountCache();
    lsSet(CUR_KEY, null);
    if (tok) {
      try {
        fetch("/api/logout", { method: "POST", headers: { Authorization: `Bearer ${tok}` }, keepalive: true }).catch(() => {});
      } catch {}
    }
    return;
  }
}

let pendingCacheUser = null;
let cacheWriteScheduled = false;
// Gros inventaires : blocs immuables partagés par user/base/retry. Le petit
// manifeste est remplacé en dernier : une écriture interrompue laisse le
// précédent cache entier lisible, y compris le reçu à renvoyer.
let cacheChunks = new Map();
let nextCacheChunk = 0;
const cacheEpoch = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const cacheJson = value => JSON.stringify(value, (key, item) => item === Infinity ? -1 : item);

// Les modules live restent modifiables. Seules leurs copies internes sont
// partagees entre cache, recu et reference serveur. Verifier leurs champs
// une fois par operation detecte aussi une modification imbriquee en place.
const MODULE_LISTS = ["shipModules", "moduleRollHistory"];
const immutableModules = new WeakSet();
const moduleCopies = new WeakMap();
const moduleJson = new WeakMap();
const moduleBlocks = new WeakMap();
let moduleScope = null;
function withModuleScope(fn) {
  if (moduleScope) return fn();
  moduleScope = new WeakMap();
  try { return fn(); } finally { moduleScope = null; }
}
// Chemin rapide : vrai uniquement si snapshotModuleValue(value, previous)
// rendrait `previous` tel quel (mêmes règles : Infinity -> -1, non fini ->
// null, clés undefined ignorées, trous de tableau -> null). Sans closure ni
// allocation : la quasi-totalité des modules est inchangée à chaque envoi.
function snapshotUnchanged(value, previous) {
  if (value === Infinity) return previous === -1;
  if (typeof value === "number" && !Number.isFinite(value)) return previous === null;
  if (!value || typeof value !== "object") return value === previous;
  if (immutableModules.has(value)) return value === previous;
  if (!previous || typeof previous !== "object" || !immutableModules.has(previous)) return false;
  if (Array.isArray(value)) {
    if (!Array.isArray(previous) || previous.length !== value.length) return false;
    for (let i = 0; i < value.length; i++) if (!snapshotUnchanged(value[i] ?? null, previous[i])) return false;
    return true;
  }
  if (Array.isArray(previous)) return false;
  let defined = 0;
  for (const key in value) {
    if (!Object.hasOwn(value, key) || value[key] === undefined) continue;
    defined++;
    if (!Object.hasOwn(previous, key) || !snapshotUnchanged(value[key], previous[key])) return false;
  }
  return defined === Object.keys(previous).length;
}
function snapshotModuleValue(value, previous, memoize = false) {
  if (value === Infinity) return -1;
  if (typeof value === "number" && !Number.isFinite(value)) return null;
  if (!value || typeof value !== "object") return value;
  if (immutableModules.has(value)) return value;
  if (memoize) previous = moduleCopies.get(value) || previous;
  if (snapshotUnchanged(value, previous)) {
    if (memoize) moduleCopies.set(value, previous);
    return previous;
  }
  const array = Array.isArray(value);
  const keys = array ? null : Object.keys(value);
  const definedKeys = array ? 0 : keys.reduce((count, key) => count + (value[key] !== undefined ? 1 : 0), 0);
  let next = (array ? Array.isArray(previous) && previous.length === value.length
    : previous && !Array.isArray(previous) && Object.keys(previous).length === definedKeys)
    ? previous : (array ? new Array(value.length) : {});
  const visit = key => {
    const item = snapshotModuleValue(array ? value[key] ?? null : value[key], previous?.[key], memoize && array);
    if (next && next[key] === item && Object.hasOwn(next, key)) return;
    if (next === previous) next = array ? previous.slice()
      : Object.fromEntries(keys.filter(name => value[name] !== undefined && Object.hasOwn(previous, name)).map(name => [name, previous[name]]));
    Object.defineProperty(next, key, { value: item, writable: true, enumerable: true, configurable: true });
  };
  if (array) { for (let i = 0; i < value.length; i++) visit(i); }
  else { for (const key of keys) if (value[key] !== undefined) visit(key); }
  if (next !== previous) { Object.freeze(next); immutableModules.add(next); }
  if (memoize) moduleCopies.set(value, next);
  return next;
}
function captureModuleSections(user, reference = null) {
  if (!user?.inventory) return user;
  const inventory = { ...user.inventory };
  for (const key of MODULE_LISTS) {
    const list = inventory[key];
    if (Array.isArray(list)) {
      inventory[key] = moduleScope?.get(list) || snapshotModuleValue(list, reference?.inventory?.[key], true);
      moduleScope?.set(list, inventory[key]);
    }
  }
  return { ...user, inventory };
}
function copyAccount(user, reference = null, jsonCompatible = false) {
  if (!user) return user;
  const captured = captureModuleSections(user, reference);
  const small = { ...captured, inventory: captured.inventory && { ...captured.inventory } };
  for (const key of MODULE_LISTS) if (small.inventory) delete small.inventory[key];
  const result = jsonCompatible ? JSON.parse(cacheJson(small)) : copy(small);
  for (const key of MODULE_LISTS) {
    if (Array.isArray(captured.inventory?.[key])) result.inventory[key] = captured.inventory[key];
    else if (captured.inventory && Object.hasOwn(captured.inventory, key)) result.inventory[key] = copy(captured.inventory[key]);
  }
  return result;
}
function moduleListJson(list) {
  let json = moduleJson.get(list);
  if (json === undefined) {
    json = `[${list.map(value => {
      if (!value || typeof value !== "object") return cacheJson(value) ?? "null";
      let item = moduleJson.get(value);
      if (item === undefined) { item = cacheJson(value); moduleJson.set(value, item); }
      return item;
    }).join(",")}]`;
    moduleJson.set(list, json);
  }
  return json;
}
function inventoryJson(inventory) {
  const small = { ...inventory };
  const lists = [];
  for (const key of MODULE_LISTS) {
    if (!Array.isArray(small[key])) continue;
    lists.push(`${JSON.stringify(key)}:${moduleListJson(small[key])}`);
    delete small[key];
  }
  const fields = cacheJson(small).slice(1, -1);
  return `{${[fields, ...lists].filter(Boolean).join(",")}}`;
}
function accountJson(snapshot) {
  if (!snapshot?.inventory) return cacheJson(snapshot);
  const user = { ...snapshot }; delete user.inventory;
  const userFields = cacheJson(user).slice(1, -1);
  return `{${userFields}${userFields ? "," : ""}"inventory":${inventoryJson(snapshot.inventory)}}`;
}
// Journal des tirages : jamais envoyé. En multi, le serveur l'écrit lui-même
// (tirage/relance/passe/dimanche via /api/modules) et garde le sien quand la
// clé est absente ; l'affichage ne montre que les modules encore possédés.
// Seul un reçu créé par une ancienne version (omitHistory absent) le porte
// encore : il doit être renvoyé à l'identique (même saveId = même contenu).
function accountSaveJson(sent) {
  let user = sent.user;
  if (sent.omitHistory === true && user?.inventory && Array.isArray(user.inventory.moduleRollHistory)) {
    user = { ...user, inventory: { ...user.inventory } };
    delete user.inventory.moduleRollHistory;
  }
  // Modules : seulement les différences figées dans le reçu (voir shipModuleDiff).
  let modules = "";
  if (sent.moduleDiff && user?.inventory) {
    user = { ...user, inventory: { ...user.inventory } };
    delete user.inventory.shipModules;
    modules = `,"moduleDiff":${cacheJson(sent.moduleDiff)},"moduleCount":${cacheJson(sent.moduleCount)}`;
  }
  return `{"user":${accountJson(user)},"baseRevision":${cacheJson(sent.baseRevision)},"saveId":${cacheJson(sent.saveId)},"compactSave":true${modules}}`;
}

// Serveur à jour (shipModulesRev) : la sauvegarde n'envoie que les modules
// ajoutés, modifiés ou retirés depuis la référence serveur, plus le total
// attendu (contrôle serveur). Sinon, ancienne forme : liste complète.
function shipModuleDiff(base, user) {
  const before = base?.inventory?.shipModules, after = user?.inventory?.shipModules;
  if (!(Number(base?.shipModulesRev) > 0) || !Array.isArray(before) || !Array.isArray(after)) return null;
  const validId = module => typeof module?.id === "string" && module.id.length > 0 && module.id.length <= 200;
  if (!before.every(validId) || !after.every(validId)) return null;
  const previous = new Map(before.map(module => [module.id, module]));
  const set = [], ids = new Set();
  for (const module of after) {
    if (ids.has(module.id)) continue;
    ids.add(module.id);
    if (!same(previous.get(module.id), module)) set.push(module);
  }
  const del = [...previous.keys()].filter(id => !ids.has(id));
  // Forme JSON dès maintenant : un renvoi depuis le cache reste identique.
  return { moduleDiff: JSON.parse(cacheJson({ set, del })), moduleCount: ids.size };
}
function inlineCacheJson(state) {
  const retry = state.retrySave;
  let retryJson = "null";
  if (retry) {
    const meta = { ...retry }; delete meta.user;
    const fields = cacheJson(meta).slice(1, -1);
    retryJson = `{${fields}${fields ? "," : ""}"user":${accountJson(retry.user)}}`;
  }
  return `{"user":${accountJson(state.user)},"base":${accountJson(state.base)},"retrySave":${retryJson},"rewards":${cacheJson(state.rewards)}}`;
}

function writeSplitAccountCache(state) {
  const chunks = new Map(), created = [];
  const store = (value, serialized) => {
    const json = serialized === undefined ? cacheJson(value) : serialized;
    let key = chunks.get(json) || cacheChunks.get(json);
    // Un autre onglet (profil/jeu) peut avoir remplacé le manifeste et
    // nettoyé ce bloc depuis notre précédente écriture.
    if (key && localStorage.getItem(key) == null) key = null;
    if (!key) {
      key = `${CACHE_KEY}:chunk:${cacheEpoch}:${++nextCacheChunk}`;
      localStorage.setItem(key, json); // Ne pas publier le manifeste en cas de quota.
      created.push(key);
    }
    chunks.set(json, key);
    return { c: key };
  };
  const encode = (value, depth = 0) => {
    if (value === null || typeof value !== "object") return { v: value === Infinity ? -1 : value };
    if (Array.isArray(value)) {
      const parts = [];
      let blocks = immutableModules.has(value) ? moduleBlocks.get(value) : null;
      if (!blocks && immutableModules.has(value)) {
        blocks = [];
        for (let i = 0; i < value.length; i += 32) blocks.push(moduleListJson(value.slice(i, i + 32)));
        moduleBlocks.set(value, blocks);
      }
      for (let i = 0; i < value.length; i += 32) parts.push(store(blocks ? null : value.slice(i, i + 32), blocks?.[i / 32]));
      return { a: parts };
    }
    if (object(value) && depth < 2) {
      return { o: Object.entries(value).filter(([, v]) => v !== undefined)
        .map(([key, v]) => [key, encode(v, depth + 1)]) };
    }
    return store(value);
  };
  // Réutiliser les sections égales au lieu de les sérialiser trois fois.
  const sections = new Map();
  const encodeUser = user => {
    if (!user) return null;
    return { o: Object.entries(user).filter(([, v]) => v !== undefined).map(([key, value]) => {
      const prior = sections.get(key) || [];
      const identical = prior.find(entry => same(entry.value, value));
      if (identical) return [key, identical.encoded];
      const encoded = encode(value);
      prior.push({ value, encoded }); sections.set(key, prior);
      return [key, encoded];
    }) };
  };
  try {
    state = { ...state, user: captureModuleSections(state.user, state.base) };
    const manifest = { format: 2, user: encodeUser(state.user), base: encodeUser(state.base),
      retrySave: state.retrySave ? { ...state.retrySave, user: encodeUser(state.retrySave.user) } : null,
      rewards: state.rewards };
    const json = JSON.stringify(manifest);
    localStorage.setItem(CACHE_KEY, json);
  } catch (error) {
    for (const key of created) { try { localStorage.removeItem(key); } catch {} }
    throw error;
  }
  for (const [json, key] of cacheChunks) {
    if (!chunks.has(json)) { try { localStorage.removeItem(key); } catch {} }
  }
  cacheChunks = chunks;
}

function clearAccountCache() {
  lsSet(CACHE_KEY, null);
  for (const key of cacheChunks.values()) lsSet(key, null);
  cacheChunks.clear();
  pendingCacheUser = null;
}

function decodeSplitAccountCache(manifest) {
  const chunks = new Map();
  const decode = node => {
    if (node == null) return null;
    if (Object.hasOwn(node, "v")) return node.v;
    if (node.c) {
      if (!String(node.c).startsWith(`${CACHE_KEY}:chunk:`)) throw new Error("Bloc de cache invalide");
      const json = localStorage.getItem(node.c);
      if (json == null) throw new Error("Bloc de cache manquant");
      chunks.set(json, node.c);
      // Chaque référence est décodée séparément : user/base/retry ne doivent
      // jamais partager d'objets mutables après un rechargement.
      return JSON.parse(json);
    }
    if (node.a) return node.a.flatMap(decode);
    if (node.o) return Object.fromEntries(node.o.map(([key, value]) => [key, decode(value)]));
    throw new Error("Cache invalide");
  };
  const state = { user: decode(manifest.user), base: decode(manifest.base),
    retrySave: manifest.retrySave ? { ...manifest.retrySave, user: decode(manifest.retrySave.user) } : null,
    rewards: manifest.rewards };
  cacheChunks = chunks;
  return state;
}

function flushAccountCache() {
  return withModuleScope(flushAccountCacheScoped);
}
function flushAccountCacheScoped() {
  cacheWriteScheduled = false;
  const user = pendingCacheUser;
  pendingCacheUser = null;
  // Une deconnexion ne doit jamais etre suivie par la resurrection du cache.
  if (!user || !netActive() || user.id !== memUser.id) return;
  try {
    const state = { user: captureModuleSections(user, serverBase), base: serverBase, retrySave, rewards: [...serverRewards] };
    // Les petits comptes gardent le format historique. Une fois découpé,
    // conserver ce format même après une vente massive de modules.
    if (cacheChunks.size || (user.inventory?.shipModules?.length || 0) >= 128
      || inventoryJson(state.user.inventory || {}).length > 65536) {
      writeSplitAccountCache(state);
      return;
    }
    const json = inlineCacheJson(state);
    lsSet(CACHE_KEY, json);
  } catch {}
}

function writeCache(user, immediate = false) {
  pendingCacheUser = user;
  if (immediate) { flushAccountCache(); return; }
  if (cacheWriteScheduled) return;
  cacheWriteScheduled = true;
  // Regroupe les sauvegardes rapproches, puis utilise un temps libre du
  // navigateur. La serialisation/localStorage reste hors de l'action.
  // NOTE: l'ecriture immediate reste SYNCHRONE (contrat reprise crash :
  // retrySave/saveId doivent etre sur disque avant la reponse reseau).
  // Le cout est maitrise par le format decoupe (petits blocs < 32 Ko).
  setTimeout(() => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(flushAccountCache, { timeout: 1500 });
    else setTimeout(flushAccountCache, 0);
  }, 250);
}

function readCache() {
  try {
    const raw = lsGet(CACHE_KEY);
    if (!raw) return null;
    let parsed = JSON.parse(raw);
    if (parsed?.format === 2) parsed = decodeSplitAccountCache(parsed);
    if (parsed && typeof parsed.user === "object" && parsed.user.id) {
      // Anciennes versions : le hash du mot de passe etait mis en cache.
      delete parsed.user.password;
      if (parsed.base) delete parsed.base.password;
      serverBase = copyAccount(parsed.base?.id === parsed.user.id ? parsed.base : parsed.user);
      retrySave = parsed.retrySave?.user?.id === parsed.user.id
        ? { ...parsed.retrySave, user: copyAccount(parsed.retrySave.user, serverBase, true) } : null;
      serverRewards.clear();
      for (const [revision, reward] of parsed.rewards || []) serverRewards.set(revision, reward);
      knownRewardRevision = Math.max(Number(serverBase.revision) || 0, ...serverRewards.keys());
      return parsed.user;
    }
  } catch {}
  return null;
}

// Boot synchrone (import) depuis token + cache. Le refresh async suit.
export function bootNetFromCache() {
  try {
    const tok = lsGet(TOKEN_KEY);
    if (!tok) return false;
    const cached = readCache();
    if (!cached) return false;
    memToken = tok;
    memUser = cached;
    restorePendingSelections();
    restorePendingGalaxyGates();
    if (retrySave || !same(memUser, serverBase)) schedulePush();
    if (!refreshStarted) {
      refreshStarted = true;
      setTimeout(() => { refreshNetUser().catch(() => {}); }, 0);
    }
    installPageLeaveFlush();
    installSessionWatch();
    return true;
  } catch {
    return false;
  }
}

// Depart de page : pagehide ne part pas toujours sur mobile (appli mise en
// arriere-plan puis tuee) -> visibilitychange "hidden" sauve aussi. Installe
// une seule fois (boot + login ne doublent plus les ecouteurs).
let pageLeaving = false;
let pageLeaveInstalled = false;
function installPageLeaveFlush() {
  if (pageLeaveInstalled) return;
  pageLeaveInstalled = true;
  const leave = () => {
    pageLeaving = true;
    try { flushAccountCache(); } catch {}
    if (netActive()) flushNetUser().catch(() => {});
  };
  window.addEventListener("pagehide", leave);
  try {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") leave();
      else pageLeaving = false;
    });
  } catch {}
  window.addEventListener("pageshow", () => { pageLeaving = false; });
}

// Session révoquée côté serveur (email ou mot de passe changé, depuis ce PC
// ou un autre) : détectée en ~30 s, puis retour à la connexion.
let sessionWatchInstalled = false;
function installSessionWatch() {
  // Hors navigateur (tests en bac à sable) : pas de minuterie ni de document.
  if (sessionWatchInstalled || typeof setInterval !== "function" || typeof document === "undefined") return;
  sessionWatchInstalled = true;
  setInterval(async () => {
    if (!netActive() || document.visibilityState === "hidden") return;
    const token = memToken;
    let out;
    try { out = await api("/api/session", { token, timeout: 5000 }); } catch { return; }
    if (out?.status === 401 && netActive() && memToken === token) enterLocalFallback();
  }, 30_000);
}

export function enterNetMode(token, user) {
  memToken = String(token || "");
  memUser = user && typeof user === "object" ? user : null;
  if (!memToken || !memUser) return false;
  saveInFlight = null;
  authoritativeWriter = null;
  serverRewards.clear();
  knownRewardRevision = Number(memUser.revision) || 0;
  serverBase = copyAccount(memUser);
  retrySave = null;
  restorePendingSelections();
  restorePendingGalaxyGates();
  lsSet(TOKEN_KEY, memToken);
  writeCache(memUser, true);
  try {
    lsSet(CUR_KEY, JSON.stringify({ id: memUser.id, pseudo: memUser.pseudo, email: memUser.email }));
  } catch {}
  if (!refreshStarted) {
    refreshStarted = true;
    setTimeout(() => { refreshNetUser().catch(() => {}); }, 0);
  }
  installPageLeaveFlush();
  installSessionWatch();
  return true;
}

// Corps gzip (CompressionStream natif, hors JS) : un compte complet passe
// de ~160 Ko a ~15-20 Ko. Desactive pour la session si le serveur refuse.
const GZIP_MIN_BYTES = 8192;
const KEEPALIVE_MAX_BYTES = 60000; // limite navigateur ~64 Ko
let gzipRefused = false;
// Test synchrone : sans gzip possible, aucun await n'est ajoute avant fetch.
const canGzip = () => !gzipRefused && typeof CompressionStream === "function"
  && typeof Blob === "function" && typeof Response === "function";
async function gzipText(text) {
  try {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch { return null; }
}

async function api(path, { method = "GET", body, bodyJson, token, timeout = 15000, gzip = false, leaving = false } = {}) {
  let payload = bodyJson !== undefined ? bodyJson : body !== undefined ? JSON.stringify(body) : undefined;
  let compressed = false;
  // Page qui part avec un petit corps : envoi immediat, sans etape async.
  if (gzip && canGzip() && typeof payload === "string" && payload.length >= GZIP_MIN_BYTES
    && !(leaving && payload.length < KEEPALIVE_MAX_BYTES)) {
    const packed = await gzipText(payload);
    if (packed && packed.byteLength < payload.length) { payload = packed; compressed = true; }
  }
  const size = typeof payload === "string" ? payload.length : payload?.byteLength || 0;
  const ctrl = new AbortController();
  const timer = setTimeout(() => { try { ctrl.abort(); } catch {} }, Math.max(500, timeout));
  let out;
  // Liste de modules déjà connue : le serveur ne la renvoie pas tant
  // qu'elle n'a pas changé (modulesOmitted) et on réutilise la nôtre.
  const knownModules = token && serverBase && memUser && String(serverBase.id) === String(memUser.id)
    && Number(serverBase.shipModulesRev) > 0 && Array.isArray(serverBase.inventory?.shipModules)
    ? { id: String(serverBase.id), rev: Math.floor(Number(serverBase.shipModulesRev)), list: serverBase.inventory.shipModules } : null;
  try {
    const headers = {};
    if (payload !== undefined) headers["content-type"] = "application/json; charset=utf-8";
    if (compressed) headers["content-encoding"] = "gzip";
    if (token) headers.Authorization = `Bearer ${token}`;
    if (knownModules) headers["x-orbit-modules"] = `${knownModules.id}:${knownModules.rev}`;
    const res = await fetch(path, {
      method,
      headers,
      body: payload,
      signal: ctrl.signal,
      // keepalive : la requete survit a la fermeture de la page.
      ...(leaving && size < KEEPALIVE_MAX_BYTES ? { keepalive: true } : {}),
    });
    const data = await res.json().catch(() => ({}));
    out = { status: res.status, ...(data && typeof data === "object" ? data : {}) };
  } finally {
    clearTimeout(timer);
  }
  if (out.modulesOmitted === true && out.user?.inventory) {
    const changes = out.moduleChanges;
    if (!knownModules || String(out.user.id) !== knownModules.id
      || (changes && (changes.from !== knownModules.rev || !Array.isArray(changes.set) || !Array.isArray(changes.del)))) {
      out = { ...out, ok: false, user: undefined, error: "Modules manquants." };
    } else if (changes) {
      // Écart depuis notre version : la liste figée de la référence n'est
      // jamais modifiée sur place, on en construit une nouvelle.
      const del = new Set(changes.del), set = new Map(changes.set.map(module => [module?.id, module]));
      const list = [];
      for (const module of knownModules.list) {
        if (del.has(module?.id)) continue;
        if (set.has(module?.id)) { list.push(set.get(module.id)); set.delete(module.id); } else list.push(module);
      }
      for (const module of set.values()) list.push(module);
      out.user.inventory.shipModules = list;
    } else out.user.inventory.shipModules = knownModules.list;
  }
  // Serveur sans gzip : il n'a rien pu lire, donc rien enregistre -> on
  // renvoie la meme requete en clair une fois et on n'insiste plus.
  if (compressed && out.status === 400 && out.error === "JSON invalide.") {
    gzipRefused = true;
    return api(path, { method, body, bodyJson, token, timeout, gzip: false, leaving });
  }
  return out;
}

export async function serverOnline(timeout = 2000) {
  try {
    if (!/^https?:$/.test(location.protocol)) return false;
    const r = await api("/api/ping", { timeout });
    openServers = Math.max(1, Number(r?.servers) || 1);
    return !!(r && r.ok === true);
  } catch {
    return false;
  }
}
// Nombre de serveurs de jeu ouverts (choix affiché à la connexion).
let openServers = 1;
export const openServerCount = () => openServers;

export async function apiRegister({ pseudo, email, password, faction, migrate } = {}) {
  const out = await api("/api/register", { method: "POST", body: { pseudo, email, password, faction, migrate } });
  if (out && out.ok && out.token && out.user) enterNetMode(out.token, out.user);
  return out;
}

// faction : seulement à la première connexion d'un compte de l'autre serveur.
export async function apiLogin(pseudoOrEmail, password, faction) {
  const out = await api("/api/login", { method: "POST", body: { pseudoOrEmail, password, faction } });
  if (out && out.ok && out.token && out.user) enterNetMode(out.token, out.user);
  return out;
}

// Disponibilite d'un pseudo (renommage) : faux si pris par un autre compte.
// Hors ligne : { ok:false} (l'appelant garde son controle local).
export async function apiPseudoFree(pseudo) {
  if (!netActive()) return { ok: false };
  try {
    const out = await api(`/api/pseudo-free?pseudo=${encodeURIComponent(String(pseudo || ""))}`, { token: memToken, timeout: 5000 });
    return out || { ok: false };
  } catch {
    return { ok: false };
  }
}

// Délais de renommage restants et changement d'email en attente.
export async function apiAccountStatus() {
  if (!netActive()) return { ok: false };
  try { return (await api("/api/account/status", { token: memToken, timeout: 5000 })) || { ok: false }; }
  catch { return { ok: false }; }
}

// extra : champs propres à une modification (ancienne adresse email...).
export async function apiAccountIdentity(kind, value, currentPassword, extra = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const token = memToken;
  const userId = memUser.id;
  const allowed = new Set(["pseudo", "login", "pet-pseudo", "email", "password"]);
  const key = String(kind || "").toLowerCase();
  if (!allowed.has(key)) return { ok: false, error: "Modification inconnue." };
  const busy = accountWriteNotice();
  const operationKey = `identity:${key}`;
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (retrySave) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api(`/api/account/${key}`, {
      method: "POST",
      body: { ...extra, value, currentPassword },
      token,
    });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "account" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "account" } })); } catch {}
    }
    return out || { ok: false, error: "Réponse serveur invalide." };
  } catch {
    return { ok: false, error: "Réseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

export async function apiRefineChain(selections = {}, cursors = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = "production:refineChain";
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    // Les minerais ramassés doivent être sur le serveur AVANT le raffinage.
    // Une sauvegarde refusée (409 : compte modifié par un kill entre-temps)
    // est refusionnée puis renvoyée tout de suite — sinon le serveur raffinait
    // un stock sans les nouveaux minerais jusqu'au prochain envoi réussi.
    for (let attempt = 0; attempt < 3 && netHasPendingSave(); attempt++) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const cleanCursors = {};
    if (cursors && typeof cursors === "object") {
      for (const [k, v] of Object.entries(cursors)) {
        const n = Math.floor(Number(v) || 0);
        if (Number.isFinite(n) && n >= 0) cleanCursors[String(k)] = n;
      }
    }
    const cleanSelections = {};
    if (selections && typeof selections === "object") {
      for (const [k, v] of Object.entries(selections)) cleanSelections[String(k)] = String(v ?? "");
    }
    const out = await api("/api/production", { method: "POST", body: { action: "refineChain", selections: cleanSelections, cursors: cleanCursors }, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "production" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "production" } })); } catch {}
    }
    return out || { ok: false, error: "Reponse serveur invalide." };
  } catch {
    return { ok: false, error: "Reseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

export async function apiShopBuyItem(itemId, quantity = 1, options = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = `buy:${String(itemId)}:${Math.max(1, Math.floor(Number(quantity) || 1))}`;
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api("/api/shop/buy", {
      method: "POST", body: { itemId, quantity, petPseudo: options?.petPseudo }, token,
    });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "shop" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "shop" } })); } catch {}
    }
    return out || { ok: false, error: "Réponse serveur invalide." };
  } catch {
    return { ok: false, error: "Réseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

// Récompense quotidienne : état de la série (lecture seule).
export async function apiDailyRewardState() {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  try {
    return (await api("/api/daily-reward", { token: memToken })) || { ok: false };
  } catch {
    return { ok: false, error: "Réseau." };
  }
}

// Récompense quotidienne : réclamation, le serveur choisit le jour et
// donne les objets ; le compte renvoyé remplace la copie locale.
// Quête journalière / hebdomadaire remplie : le serveur vérifie et donne la
// récompense (même écriture serveur que la récompense quotidienne).
export async function apiPeriodicQuestClaim(id, progress) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = "periodic-quest";
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api("/api/periodic-quests/claim", { method: "POST", body: { id: String(id || ""), progress: Math.max(0, Math.floor(Number(progress) || 0)) }, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "periodic-quest" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "periodic-quest" } })); } catch {}
    }
    return out || { ok: false, error: "Réponse serveur invalide." };
  } catch {
    return { ok: false, error: "Réseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

export async function apiDailyRewardClaim() {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = "daily-reward";
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api("/api/daily-reward/claim", { method: "POST", body: {}, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "daily-reward" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "daily-reward" } })); } catch {}
    }
    return out || { ok: false, error: "Réponse serveur invalide." };
  } catch {
    return { ok: false, error: "Réseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

// Amélioration d'équipement (fenêtre Amélioration) : calcul et coût côté serveur.
export async function apiItemUpgrade(itemId, quantity = 1, options = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = `upgrade:${String(itemId)}:${Math.max(1, Math.floor(Number(quantity) || 1))}:${options?.method === "alt" ? "alt" : "cr"}`;
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api("/api/upgrade", { method: "POST", body: { itemId, quantity, equipped: options?.equipped === true, method: options?.method === "alt" ? "alt" : "credits" }, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "upgrade" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "upgrade" } })); } catch {}
    }
    return out || { ok: false, error: "Réponse serveur invalide." };
  } catch {
    return { ok: false, error: "Réseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

export function apiShopSell(kind, id, quantity = 1, options = {}) {
  return shopRequest(`sell:${String(kind)}:${String(id)}:${Math.max(1, Math.floor(Number(quantity) || 1))}`, "/api/shop/sell",
    { kind, id, quantity, force: options?.force === true, trader: options?.trader === true });
}

// Vente groupée : items = [{ kind, id, quantity }], tout passe ou rien.
export function apiShopSellMany(items) {
  return shopRequest(`sell-many:${JSON.stringify(items)}`, "/api/shop/sell", { items, force: true });
}

// Cadenas de l'inventaire (voir SRC/DATA/ITEM_LOCKS.js).
// Mise aux enchères : le serveur débite le compte et le renvoie.
export function apiAuctionBid(key, amount, cycle) {
  return shopRequest("auctionBid", "/api/auction/bid", { key, amount, cycle });
}
export function apiItemLock(keys, locked) {
  return shopRequest(`lock:${locked}:${JSON.stringify(keys)}`, "/api/item-lock", { keys, locked: locked === true });
}

async function shopRequest(operationKey, path, body) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api(path, { method: "POST", body, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "shop" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "shop" } })); } catch {}
    }
    return out || { ok: false, error: "Réponse serveur invalide." };
  } catch {
    return { ok: false, error: "Réseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

// Banque de clan : dépôt (débite le compte) ou retrait vers un membre.
// Même circuit que la boutique : sauvegarde en attente d'abord, puis le
// compte renvoyé par le serveur est adopté (crédits jamais dupliqués).
export async function apiClanBank(action, body = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = `clanBank:${String(action)}`;
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const path = action === "withdraw" ? "/api/clans/bank/withdraw" : "/api/clans/bank/deposit";
    const out = await api(path, { method: "POST", body, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "clanBank" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "clanBank" } })); } catch {}
    }
    return out || { ok: false, error: "Réponse serveur invalide." };
  } catch {
    return { ok: false, error: "Réseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

// Gains de fin de classement Winter : le serveur les ajoute au compte et le
// renvoie (même circuit que la banque de clan : gains jamais dupliqués ni
// écrasés par une sauvegarde en attente). rewards vide = rien à recevoir.
export function apiWinterRankingClaim() {
  return rankingClaim("/api/winter/claim", "winterRankingClaim", "winterRanking");
}
// Calendrier de l'Avent : état (jour, portes ouvertes) puis ouverture de la
// porte du jour (le serveur ajoute la récompense et renvoie le compte).
export async function apiAdventStatus() {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  try { return await api("/api/advent", { token: memToken, timeout: 8000 }); } catch { return { ok: false, error: "Réseau." }; }
}
export function apiAdventClaim() {
  return rankingClaim("/api/advent/claim", "adventClaim", "adventCalendar");
}
async function rankingClaim(path, operationKey, reason) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api(path, { method: "POST", body: {}, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: reason } })); } catch {}
    }
    return out || { ok: false, error: "Réponse serveur invalide." };
  } catch {
    return { ok: false, error: "Réseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

export async function apiProduction(action, recipeId, quantity = 1) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = `production:${String(action)}:${String(recipeId)}:${String(quantity)}`;
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api("/api/production", { method: "POST", body: { action, recipeId, quantity }, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "production" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "production" } })); } catch {}
    }
    return out || { ok: false, error: "Réponse serveur invalide." };
  } catch {
    return { ok: false, error: "Réseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

export async function apiModuleOperation(action, options = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = `module:${String(action)}:${String(options?.moduleId || options?.offerId || "")}`;
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api("/api/modules", {
      method: "POST", body: { action, moduleId: options?.moduleId, offerId: options?.offerId, payWith: options?.payWith }, token,
    });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "modules" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "modules" } })); } catch {}
    }
    return out || { ok: false, error: "Reponse serveur invalide." };
  } catch {
    return { ok: false, error: "Reseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

export async function apiSkylabOperation(action, options = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = `skylab:${String(action)}:${String(options?.moduleId || "")}:${options?.toSky === true ? "to-sky" : "to-ship"}`;
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    if (saveInFlight) await saveInFlight;
    if (netHasPendingSave()) {
      await flushNetUser();
      if (retrySave) return busy;
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api("/api/skylab", { method: "POST", body: {
      action, moduleId: options?.moduleId, enabled: options?.enabled,
      amounts: options?.amounts, toSky: options?.toSky === true,
    }, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "skylab" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "skylab" } })); } catch {}
    }
    return out || { ok: false, error: "Reponse serveur invalide." };
  } catch {
    return { ok: false, error: "Reseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

export async function apiGalaxyGateOperation(action, options = {}) {
  if (!netActive()) return { ok: false, error: "Session serveur inactive." };
  const busy = accountWriteNotice();
  const operationKey = `galaxy-gate:${String(action)}:${String(options?.gateId || "")}`;
  if (!beginAuthoritativeOperation(operationKey)) return busy;
  const token = memToken;
  const userId = memUser.id;
  let writer = null;
  try {
    // Spin : pas de pré-flush bloquant. La réponse serveur est fusionnée
    // par rebase (adoptServerUser) donc les gains locaux < 2 s ne sont pas
    // perdus, et schedulePush renvoie le delta juste après. Le serveur reste
    // le seul arbitre des coûts/récompenses.
    if (!options?.skipPreflush) {
      if (saveInFlight) await saveInFlight;
      if (netHasPendingSave()) {
        await flushNetUser();
        if (retrySave) return busy;
      }
    }
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    writer = authoritativeWriter ? await waitForAuthoritativeWriter() : createAuthoritativeWriter();
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    clearTimeout(saveTimer); saveTimer = null;
    const out = await api("/api/galaxy-gates", { method: "POST", body: {
      action, gateId: options?.gateId, count: options?.count, armed: options?.armed === true,
    }, token });
    if (!netActive() || memToken !== token || memUser.id !== userId) return { ok: false, ignored: true };
    if (out?.ok && out.user) {
      adoptServerUser(out.user, { reason: "galaxy-gates" });
      try { window.dispatchEvent(new CustomEvent("orbit:user-updated", { detail: { userId: memUser.id, revision: memUser.revision, source: "galaxy-gates" } })); } catch {}
    }
    return out || { ok: false, error: "Reponse serveur invalide." };
  } catch {
    return { ok: false, error: "Reseau." };
  } finally {
    finishAuthoritativeOperation(writer, operationKey);
  }
}

function schedulePush() {
  // Les kills suivants ne repoussent pas une sauvegarde deja programmee.
  // Envoi groupe toutes les ~10 s : chaque tick fuel/balle ne declenche
  // plus un gros JSON compte+modules toutes les 2 s. Les actions urgentes
  // (tirage/achat/quete/mort/portail) utilisent flushNetUser() direct.
  if (saveTimer != null) return;
  saveTimer = setTimeout(() => { pushNow().catch(() => {}); }, 10000);
}

// Conflits d'écriture (409) : normaux isolément (give admin...), mais en
// rafale ils signalent 2 writers sur le même compte (2e onglet/fenêtre) :
// chaque adopt écrase alors les gains non poussés de l'autre côté
// (XP qui ne monte pas, bonus de gate perdus...). On compte sur 120 s.
let conflictTimes = [];
function noteConflict() {
  const now = Date.now();
  conflictTimes.push(now);
  while (conflictTimes.length && now - conflictTimes[0] > 120000) conflictTimes.shift();
  return conflictTimes.length;
}

const copy = value => value === undefined ? undefined : structuredClone(value);
function same(a, b) {
  if (moduleScope) {
    if (a && typeof a === "object" && moduleScope.has(a)) a = moduleScope.get(a);
    if (b && typeof b === "object" && moduleScope.has(b)) b = moduleScope.get(b);
  }
  if (a === Infinity) a = -1;
  if (b === Infinity) b = -1;
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length
      && a.every((value, index) => same(value ?? null, b[index] ?? null));
  }
  // Les champs JSON n'ont pas d'ordre. Une réponse serveur qui les réordonne
  // confirme le même état, sans relancer une écriture ou bloquer le logout.
  // Journal des tirages : display-only, jamais bloquant pour la synchro
  // (il voyage uniquement quand il vient de changer).
  const keys = Object.keys(a).filter(key => key !== "moduleRollHistory" && a[key] !== undefined);
  return keys.length === Object.keys(b).filter(key => key !== "moduleRollHistory" && b[key] !== undefined).length
    && keys.every(key => Object.hasOwn(b, key) && same(a[key], b[key]));
}
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);

function replaceAccountObject(target, source) {
  // Egalite verifiee pendant cette operation : garder les listes live et
  // leurs objets au lieu de recopier chaque champ de chaque module.
  if (Array.isArray(target) && moduleScope?.has(target) && same(target, source)) return target;
  for (const key of Object.keys(target)) {
    if (!Object.hasOwn(source, key)) delete target[key];
  }
  if (Array.isArray(target)) target.length = source.length;
  for (const [key, value] of Object.entries(source)) {
    if (["__proto__", "constructor", "prototype"].includes(key)) continue;
    if (target[key] === value) continue;
    if ((object(target[key]) && object(value)) || (Array.isArray(target[key]) && Array.isArray(value))) {
      replaceAccountObject(target[key], value);
    } else target[key] = value;
  }
  return target;
}

function additivePath(path) {
  return path === "credits" || /^(ammo|rockets|inventory\.(counts|resources)|skylab\.stock)\.[^.]+$/.test(path)
    || path === "pet.fuel" || /^upgrades\.[^.]+\.stock$/.test(path) || path === "galaxyGates.energy"
    || /^pilotSkills\.(disks|points)$/.test(path)
    || /^stats\.(exp|honor|lifetimeKills|npcKills\.[^.]+)$/.test(path)
    || path === "pet.exp" || /^drones\.items\.[^.]+\.exp$/.test(path);
}

// Fusion à trois états : canon reçu + changements locaux depuis la dernière
// référence connue. Les dépenses et les gains sont appliqués une seule fois.
function rebaseValue(base, local, remote, path = "") {
  // Les branches inchangées gardent les objets live. Le canon est copié
  // séparément dans acceptServerBase : aucune référence mutable partagée.
  // Cela évite de cloner puis recopier tous les modules à chaque confirmation.
  if (same(remote, base)) return local;
  if (same(local, base)) return remote;
  if (additivePath(path) && (typeof local === "number" || local === undefined)
    && (typeof base === "number" || base === undefined) && (typeof remote === "number" || remote === undefined)) {
    if (local === -1 || base === -1 || remote === -1) return copy(local ?? remote);
    const value = (Number(remote) || 0) + (Number(local) || 0) - (Number(base) || 0);
    return path === "stats.honor" ? value : Math.max(0, value);
  }
  if (Array.isArray(local) && Array.isArray(remote)) {
    const before = Array.isArray(base) ? base : [];
    const keyed = ["hangars", "drones.items", "inventory.shipModules", "inventory.moduleRollHistory"].includes(path);
    if (keyed) {
      const b = new Map(before.map(v => [String(v?.id), v]));
      const l = new Map(local.map(v => [String(v?.id), v]));
      const r = new Map(remote.map(v => [String(v?.id), v]));
      const result = [];
      for (const id of new Set([...r.keys(), ...l.keys()])) {
        const merged = rebaseValue(b.get(id), l.get(id), r.get(id), `${path}.${id}`);
        if (merged !== undefined) result.push(merged);
      }
      return path === "inventory.moduleRollHistory" ? result.slice(-500) : result;
    }
    if (["inventory.modules", "inventory.ships", "inventory.shipDesigns", "inventory.petDesigns", "drones.formations", "quests.completed"].includes(path)) {
      const b = new Set(before), l = new Set(local), r = new Set(remote);
      // Quêtes rendues : jamais retirées (un journal local en retard ne
      // doit pas effacer une quête que le serveur a déjà enregistrée).
      if (path !== "quests.completed") for (const id of b) if (!l.has(id)) r.delete(id);
      for (const id of l) if (!b.has(id)) r.add(id);
      return [...r];
    }
    // Les slots ordonnés d'un équipement forment un seul choix utilisateur.
    return copy(local);
  }
  if (object(local) && object(remote)) {
    const result = {};
    for (const key of new Set([...Object.keys(base || {}), ...Object.keys(remote), ...Object.keys(local)])) {
      if (["__proto__", "constructor", "prototype"].includes(key)) continue;
      const value = rebaseValue(base?.[key], local[key], remote[key], path ? `${path}.${key}` : key);
      if (value !== undefined) result[key] = value;
    }
    return result;
  }
  // XP/counters déjà crédités côté serveur : ne pas rejouer la récompense.
  if (/^(stats\.|quests\.active\.|pet\.(exp|level)$|drones\.items\.[^.]+\.(exp|level)$)/.test(path)
    && typeof local === "number" && typeof remote === "number") return Math.max(local, remote);
  return copy(local);
}

function rebaseUser(local, remote, base = serverBase) {
  const result = { ...rebaseValue(base || {}, local, remote) };
  if (local.battlepass || remote.battlepass) {
    result.battlepass = mergeBattlepassProgress(local.battlepass, remote.battlepass);
  }
  // Quêtes journalières / hebdomadaires : réclamations toujours celles du
  // serveur.
  delete result.periodicQuests;
  if (remote.periodicQuestClaims) result.periodicQuestClaims = remote.periodicQuestClaims;
  else delete result.periodicQuestClaims;
  // Cadenas de l'inventaire : liste du serveur.
  if (remote.itemLocks) result.itemLocks = remote.itemLocks;
  else delete result.itemLocks;
  for (const key of ["id", "pseudo", "email", "password", "_adminWriteToken"]) {
    if (remote[key] !== undefined) result[key] = remote[key];
  }
  result.revision = remote.revision;
  return result;
}

function addRewardToBase(base, reward) {
  if (!base) return;
  base.credits = Math.max(0, Number(base.credits) || 0) + Math.max(0, Number(reward.credits) || 0);
  base.stats ||= {};
  for (const [field, gain] of [["exp", reward.exp], ["honor", reward.honor]]) {
    base.stats[field] = (Number(base.stats[field]) || 0) + Math.max(0, Number(gain) || 0);
  }
  if (reward.ownsKill && reward.type) {
    base.stats.lifetimeKills = (Number(base.stats.lifetimeKills) || 0) + 1;
    base.stats.npcKills ||= {};
    base.stats.npcKills[reward.type] = (Number(base.stats.npcKills[reward.type]) || 0) + 1;
  }
  for (const drone of base.drones?.items || []) drone.exp = (Number(drone.exp) || 0) + Math.max(0, Number(reward.exp) || 0) * 0.05;
  const petGain = Math.max(0, Number(reward.petExp) || 0);
  // Le reçu confirme le gain serveur. Le canon de référence peut encore
  // précéder l'activation du REX : son ancien flag active ne tranche pas.
  if (petGain > 0) {
    base.pet ||= {};
    base.pet.exp = (Number(base.pet.exp) || 0) + petGain;
  }
  // Drops directs assemblage (rinusk, traceur...) : sinon le rebase les
  // retire du solde local au prochain push/pull.
  try {
    const direct = Array.isArray(reward?.direct) ? reward.direct : [];
    if (direct.length) {
      base.inventory ||= {};
      base.inventory.resources ||= {};
      for (const entry of direct) {
        const resource = String(entry?.resource || "");
        const qty = Math.max(0, Math.floor(Number(entry?.qty) || 0));
        if (!resource || qty <= 0) continue;
        base.inventory.resources[resource] =
          Math.max(0, Math.floor(Number(base.inventory.resources[resource]) || 0)) + qty;
      }
    }
  } catch {}
}

// Appelé avant d'appliquer un gain WebSocket au moteur. Un gain déjà présent
// dans un canon HTTP ne doit pas augmenter les crédits une seconde fois.
// Le cache (~2-3 Mo : user + base + retry) est réécrit au prochain push
// (pushSnapshot l'écrit déjà en immédiat) : pas à chaque kill en farm.
// La récompense est déjà commise côté serveur (awardNpcKill) : rien ne se
// perd si l'onglet survit jusqu'au push, et le rebase additif récupère sinon.
// Chaque récompense NPC crée une révision serveur (+1). Si elle suit
// directement la référence, la référence + ce gain EST le compte serveur à
// cette révision : on avance baseRevision. Sans ça, toute sauvegarde envoyée
// après un kill était refusée (409 « compte modifié »), puis renvoyée 10 s
// plus tard et de nouveau refusée tant qu'on farmait : quêtes terminées,
// achats non additifs… n'atteignaient jamais le serveur.
function advanceBaseRevision(base, reward) {
  if (!base) return;
  const revision = Math.floor(Number(reward?.revision) || 0);
  if (revision > 0 && revision === Math.floor(Number(base.revision) || 0) + 1) base.revision = revision;
}

export function noteNetServerReward(reward) {
  if (!netActive() || !serverBase) return true;
  const revision = Math.floor(Number(reward?.revision) || 0);
  if (revision <= knownRewardRevision) return false;
  serverRewards.set(revision, copy(reward));
  knownRewardRevision = revision;
  addRewardToBase(serverBase, reward);
  advanceBaseRevision(serverBase, reward);
  pendingCacheUser = memUser;
  return true;
}

function acceptServerBase(user) {
  serverBase = copyAccount(user, serverBase);
  const revision = Math.floor(Number(user.revision) || 0);
  knownRewardRevision = Math.max(knownRewardRevision, revision);
  for (const [rev, reward] of [...serverRewards].sort((a, b) => a[0] - b[0])) {
    if (rev <= revision) serverRewards.delete(rev);
    else {
      addRewardToBase(serverBase, reward);
      advanceBaseRevision(serverBase, reward);
    }
  }
}

function adoptServerUser(user, { base = serverBase, admin = false, reason = "refresh", conflicts } = {}) {
  return withModuleScope(() => adoptServerUserScoped(user, { base, admin, reason, conflicts }));
}
function adoptServerUserScoped(user, { base, admin, reason, conflicts }) {
  if (reason !== "saved") {
    try { window.dispatchEvent(new CustomEvent("orbit:net-before-adopt")); } catch {}
  }
  captureModuleSections(memUser);
  user = copyAccount(user, base);
  let remote = user;
  if (!admin && reason !== "saved") {
    // HTTP peut arriver après un gain WebSocket plus récent. La référence
    // contient déjà ce gain : compléter aussi le canon reçu avant la fusion,
    // sinon son retard ressemble à une dépense et retire la récompense.
    remote = copyAccount(user);
    for (const [revision, reward] of serverRewards) {
      if (revision > Number(user.revision || 0)) addRewardToBase(remote, reward);
    }
  }
  const merged = admin ? retainPendingSelections(copy(user)) : rebaseUser(memUser, remote, base);
  // Les confirmations sont silencieuses : mettre à jour les objets déjà
  // utilisés par le moteur, plutôt que lui laisser un ancien compte détaché.
  // Une fusion peut choisir un bloc interne. Ne jamais l'exposer comme une
  // liste live mutable, sinon elle modifierait aussi la reference serveur.
  for (const key of MODULE_LISTS) {
    const list = merged.inventory?.[key];
    if (Array.isArray(list)) {
      const live = memUser.inventory?.[key];
      merged.inventory[key] = live && same(live, list) ? live : copy(list);
    }
  }
  memUser = reason === "saved" ? replaceAccountObject(memUser, merged) : merged;
  acceptServerBase(user);
  retainPendingSelections(memUser);
  pendingGalaxyGates = same(memUser.galaxyGates, serverBase.galaxyGates) ? null : copy(memUser.galaxyGates);
  if (!same(memUser, serverBase) || Object.keys(pendingSelections).length) {
    memUser.revision = Math.max(Number(user.revision) || 0, Number(memUser.revision) || 0) + 1;
    schedulePush();
  }
  writeCache(memUser, true);
  cachePendingGalaxyGates();
  if (reason !== "saved") {
    try { window.dispatchEvent(new CustomEvent("orbit:net-adopted", { detail: { reason, conflicts } })); } catch {}
  }
}

// Sauvegarde urgente demandée pendant un envoi : une seule à la suite,
// partagée par tous les appels arrivés pendant cet envoi.
let followUpPush = null;
async function pushNow({ urgent = false } = {}) {
  saveTimer = null;
  if (authoritativeWriter) {
    if (!urgent || !netActive()) { schedulePush(); return { ok: false, busy: true }; }
    // Urgent pendant une opération serveur (achat, amélioration, module…) :
    // attendre sa fin puis sauvegarder aussitôt, au lieu de répondre
    // « occupé » et de repousser la sauvegarde de ~10 s. Garde-fou 15 s.
    const writer = authoritativeWriter;
    let timer = null;
    const finished = await Promise.race([
      writer.done.then(() => true),
      new Promise(resolve => { timer = setTimeout(() => resolve(false), 15000); }),
    ]);
    clearTimeout(timer);
    if (!finished || !netActive()) { schedulePush(); return { ok: false, busy: true }; }
    if (!authoritativeWriter && !saveInFlight && !netHasPendingSave()) return { ok: true, nothingToSave: true };
    try { clearTimeout(saveTimer); } catch {}
    return pushNow({ urgent: true });
  }
  if (saveInFlight) {
    if (!netActive()) return saveInFlight;
    if (!urgent) { schedulePush(); return saveInFlight; }
    // Urgent (achat, tirage, portail…) : part juste après l'envoi en cours,
    // depuis sa révision confirmée, au lieu d'attendre l'autosave (~10 s).
    if (!followUpPush) {
      const prior = saveInFlight;
      const next = prior.catch(() => null).then(result => {
        if (followUpPush === next) followUpPush = null;
        return netActive() && netHasPendingSave() ? pushNow({ urgent: true }) : result || { ok: false };
      });
      followUpPush = next;
    }
    return followUpPush;
  }
  const flight = pushSnapshot();
  saveInFlight = flight;
  try { return await flight; }
  finally { if (saveInFlight === flight) saveInFlight = null; }
}

async function pushSnapshot() {
  // Cette portee ne dure que jusqu'au premier await : reutiliser la
  // verification pour le recu et son cache, sans figer les frames suivantes.
  return withModuleScope(pushSnapshotScoped);
}
async function pushSnapshotScoped() {
  if (!netActive()) return { ok: false };
  const token = memToken;
  // En cas de réponse perdue, renvoyer exactement la même opération.
  // Le serveur peut l'avoir enregistrée avant la coupure du transport.
  if (!retrySave) {
    try { window.dispatchEvent(new CustomEvent("orbit:net-before-save")); } catch {}
    // Les listeners peuvent finaliser le compte : verifier leurs modules
    // apres l'evenement, meme si l'un d'eux a ecrit un cache intermediaire.
    moduleScope = new WeakMap();
    retrySave = {
      user: withModuleScope(() => copyAccount(memUser, serverBase, true)), baseRevision: Number(serverBase?.revision) || 0,
      saveId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${++nextSaveId}`,
      selections: { ...pendingSelectionVersions },
      // Figé dans le reçu : un renvoi du même saveId porte exactement le
      // même contenu (sinon hash différent -> 409 serveur).
      omitHistory: true,
    };
    retrySave.user.revision = Math.max(Number(retrySave.user.revision) || 0, retrySave.baseRevision + 1);
    const modules = shipModuleDiff(serverBase, retrySave.user);
    if (modules) Object.assign(retrySave, modules);
  }
  const sent = retrySave;
  writeCache(memUser, true);
  let out;
  try {
    const bodyJson = accountSaveJson(sent);
    // gzip : ~10x moins d'octets. Page en train de partir : keepalive (si le
    // corps final tient sous ~60 Ko) laisse la requete finir apres fermeture.
    out = await api("/api/save", { method: "POST", bodyJson, token, gzip: true, leaving: pageLeaving });
  } catch {
    if (netActive() && memToken === token) schedulePush();
    return { ok: false, error: "Reseau." };
  }
  if (!netActive() || memToken !== token || String(memUser.id) !== String(sent.user.id)) return { ok: false, ignored: true };
  if (out?.ok && out.user) {
    if (out.snapshotAccepted === true) {
      // Le serveur confirme exactement le recu envoye ; seuls ses champs
      // d'identite/revision changent. Un ancien serveur renvoie le compte
      // entier et continue a fonctionner sans cette optimisation.
      if (out.saveId !== sent.saveId || String(out.user.id) !== String(sent.user.id)) {
        schedulePush(); return { ok: false, error: "Recu de sauvegarde invalide." };
      }
      out.user = { ...sent.user, ...out.user };
    }
    retrySave = null;
    clearPendingSelections(sent.selections, sent.user, out.user);
    if (same(pendingGalaxyGates, sent.user.galaxyGates)) pendingGalaxyGates = null;
    cachePendingGalaxyGates();
    // Seules les mutations survenues après ce snapshot restent à pousser.
    adoptServerUser(out.user, { base: sent.user, reason: "saved" });
    return out;
  }
  if (out?.status === 409 && out.stale && out.user) {
    retrySave = null;
    adoptServerUser(out.user, { admin: out.adminConflict === true, reason: "stale", conflicts: noteConflict() });
    return out;
  }
  if (out?.status === 401) {
    enterLocalFallback();
    return out;
  }
  // Les erreurs transitoires gardent leur identifiant de sauvegarde.
  // Un refus explicite de validation libère le snapshot pour sa correction.
  if (out?.status >= 400 && out.status < 500 && out.status !== 429) retrySave = null;
  if (netActive()) schedulePush();
  return out || { ok: false };
}

export async function flushNetUser() {
  // Un nouvel envoi ecrit deja son cache apres la synchronisation moteur.
  // Pendant un envoi existant, persister quand meme les changements recents.
  if (saveInFlight || authoritativeWriter) flushAccountCache();
  try { clearTimeout(saveTimer); } catch {}
  saveTimer = null;
  return pushNow({ urgent: true });
}

export function netHasPendingSave() {
  return netActive() && (!!retrySave || !same(memUser, serverBase)
    || Object.keys(pendingSelections).length > 0 || pendingGalaxyGates != null);
}

export async function refreshNetUser() {
  if (!netActive()) return;
  const token = memToken, userId = memUser.id;
  let out;
  try { out = await api("/api/me", { token }); } catch { return; }
  if (!netActive() || memToken !== token || memUser.id !== userId) return;
  if (!out?.ok || !out.user) {
    if (out?.status === 401) enterLocalFallback();
    return;
  }
  // Résoudre d'abord une sauvegarde dont la réponse a été perdue : autrement
  // ce refresh ne peut pas savoir quels achats le serveur a déjà appliqués.
  if (retrySave || saveInFlight) { schedulePush(); return; }
  if (Number(out.user.revision) <= Number(serverBase?.revision)) return;
  const admin = !!out.user._adminWriteToken && out.user._adminWriteToken !== serverBase?._adminWriteToken;
  adoptServerUser(out.user, { admin });
}

function enterLocalFallback() {
  const wasActive = netActive();
  memUser = null;
  memToken = null;
  try { clearTimeout(saveTimer); } catch {}
  saveTimer = null;
  resetPendingAccountState();
  lsSet(TOKEN_KEY, null);
  clearAccountCache();
  lsSet(CUR_KEY, null);
  // Session morte en cours de jeu (401) : on prévient, sinon le joueur
  // continue sans compte et les gains (XP/honneur) partent dans le vide
  // pendant que les crédits (mémoire) semblent normaux.
  if (wasActive) {
    try { window.dispatchEvent(new CustomEvent("orbit:net-fallback", { detail: { at: Date.now() } })); } catch {}
  }
}

try {
  window.__ACCOUNT_NET__ = {
    netActive, enterNetMode, serverOnline, apiRegister, apiLogin, flushNetUser,
    netList, netCurrent,
  };
} catch {}
