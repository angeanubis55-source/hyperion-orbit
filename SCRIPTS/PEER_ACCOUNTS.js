// Compte commun entre les serveurs de jeu (Genesis / Nova / Ragnarok). Chacun
// garde sa base ; ils ne s'échangent que l'identité (pseudo, email, mot de
// passe haché), jamais la progression. Inactif sans les deux variables :
//   ORBIT_PEER_URL     adresses locales des autres serveurs, séparées par des
//                      virgules (http://127.0.0.1:8081,http://127.0.0.1:8082)
//   ORBIT_PEER_SECRET  même secret long partout
import { timingSafeEqual } from "node:crypto";

const peers = String(process.env.ORBIT_PEER_URL || "").split(",")
  .map((url) => url.trim().replace(/\/+$/, "")).filter(Boolean);
const secret = String(process.env.ORBIT_PEER_SECRET || "").trim();
export const SERVER_ID = Math.max(1, Math.floor(Number(process.env.ORBIT_SERVER_ID) || 1));

export function peerReady() {
  return peers.length > 0 && secret.length >= 32;
}
// Nombre de serveurs ouverts, celui-ci compris.
export const serverCount = () => (peerReady() ? peers.length + 1 : 1);

// Réponse d'un autre serveur, ou null s'il ne répond pas.
async function ask(url, action, body) {
  try {
    const response = await fetch(`${url}/api/peer/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-orbit-peer": secret },
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(4000),
    });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}
const askAll = (action, body) => (peerReady() ? Promise.all(peers.map((url) => ask(url, action, body))) : []);

// Identité d'un joueur connu ailleurs : { account }, { unverified }, {} si
// personne ne le connaît, null si un serveur muet empêche de le savoir.
export async function peerLogin(key, password) {
  const answers = await askAll("login", { key, password });
  return answers.find((a) => a?.account) || answers.find((a) => a?.unverified)
    || (answers.includes(null) ? null : {});
}

// Pseudo / pseudo de connexion / email déjà pris par quelqu'un d'autre (id exclu) sur un autre serveur.
export async function peerTaken(body) {
  const answers = await askAll("taken", body);
  return { pseudo: answers.some((a) => a?.pseudo), login: answers.some((a) => a?.login), email: answers.some((a) => a?.email) };
}

// « Oublié » : confié au premier serveur qui connaît l'adresse (un seul email).
export async function peerForgot(action, email) {
  const answers = await askAll("taken", { email });
  const owner = peers[answers.findIndex((a) => a?.email)];
  if (owner) await ask(owner, action, { email });
}

// Changement à répercuter partout : réessayé pendant une heure sur un serveur
// éteint ou qui redémarre. Un changement plus récent remplace le précédent.
const pending = new Map();
export function peerPush(action, body) {
  if (peerReady()) for (const url of peers) pushTo(url, action, body);
}
function pushTo(url, action, body) {
  const key = `${url} ${action}:${body.id}`;
  const job = { tries: 0 };
  pending.set(key, job);
  const attempt = async () => {
    if (pending.get(key) !== job) return;
    const out = await ask(url, action, body);
    if (pending.get(key) !== job) return;
    if (out?.ok) { pending.delete(key); return; }
    if (++job.tries >= 120) {
      pending.delete(key);
      console.error(`[comptes] « ${action} » non transmis à ${url} pour ${body.id}.`);
      return;
    }
    setTimeout(attempt, 30_000).unref?.();
  };
  attempt();
}

// Panneau admin : une seule page pour tous les serveurs. L'action est transmise
// au serveur choisi, qui l'exécute comme si elle venait de son propre panneau.
const peerIds = new Map(); // adresse -> numéro du serveur
async function askAdmin(url, path, method = "GET", body = undefined, timeoutMs = 15_000) {
  const response = await fetch(url + path, {
    method,
    headers: { "content-type": "application/json", "x-orbit-peer": secret },
    ...(method === "GET" ? {} : { body: JSON.stringify(body ?? {}) }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { status: response.status, out: await response.json() };
}
// Les autres serveurs : { id, name, online, count }. Un serveur éteint garde
// son numéro s'il a déjà répondu.
export async function peerServers() {
  if (!peerReady()) return [];
  return Promise.all(peers.map(async (url) => {
    try {
      const { out } = await askAdmin(url, "/api/admin/servers?self=1", "GET", undefined, 3000);
      if (!(out?.ok === true && Number(out.id) > 0)) throw new Error("réponse invalide");
      peerIds.set(url, Number(out.id));
      return { id: Number(out.id), name: String(out.name || ""), count: Number(out.count) || 0, online: true };
    } catch { return { id: peerIds.get(url) || 0, name: "", count: 0, online: false }; }
  }));
}
// Réponse du serveur `id` : { status, out }, ou null s'il est inconnu ou éteint.
export async function peerAdmin(id, path, method, body) {
  if (!peerReady()) return null;
  const find = () => peers.find((url) => peerIds.get(url) === id);
  if (!find()) await peerServers();
  const url = find();
  if (!url) return null;
  try { return await askAdmin(url, path, method, body); } catch { return null; }
}

export function peerAuthorized(req) {
  if (!peerReady()) return false;
  const given = Buffer.from(String(req.headers?.["x-orbit-peer"] || ""), "utf8");
  const expected = Buffer.from(secret, "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
