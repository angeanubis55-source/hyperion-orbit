// Compte commun entre les deux serveurs de jeu (Genesis / Nova). Chacun garde
// sa base ; ils ne s'échangent que l'identité (pseudo, email, mot de passe
// haché), jamais la progression. Inactif sans les deux variables :
//   ORBIT_PEER_URL     adresse locale de l'autre serveur (http://127.0.0.1:8081)
//   ORBIT_PEER_SECRET  même secret long des deux côtés
import { timingSafeEqual } from "node:crypto";

const peerUrl = String(process.env.ORBIT_PEER_URL || "").trim().replace(/\/+$/, "");
const secret = String(process.env.ORBIT_PEER_SECRET || "").trim();
export const SERVER_ID = Math.max(1, Math.floor(Number(process.env.ORBIT_SERVER_ID) || 1));

export function peerReady() {
  return !!peerUrl && secret.length >= 32;
}

// Réponse de l'autre serveur, ou null s'il ne répond pas.
export async function peerCall(action, body) {
  if (!peerReady()) return null;
  try {
    const response = await fetch(`${peerUrl}/api/peer/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-orbit-peer": secret },
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(4000),
    });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

// Changement à répercuter : réessayé pendant une heure si l'autre serveur est
// éteint ou redémarre. Un changement plus récent remplace le précédent.
const pending = new Map();
export function peerPush(action, body) {
  if (!peerReady()) return;
  const key = `${action}:${body.id}`;
  const job = { tries: 0 };
  pending.set(key, job);
  const attempt = async () => {
    if (pending.get(key) !== job) return;
    const out = await peerCall(action, body);
    if (pending.get(key) !== job) return;
    if (out?.ok) { pending.delete(key); return; }
    if (++job.tries >= 120) {
      pending.delete(key);
      console.error(`[comptes] « ${action} » non transmis à l'autre serveur pour ${body.id}.`);
      return;
    }
    setTimeout(attempt, 30_000).unref?.();
  };
  attempt();
}

export function peerAuthorized(req) {
  if (!peerReady()) return false;
  const given = Buffer.from(String(req.headers?.["x-orbit-peer"] || ""), "utf8");
  const expected = Buffer.from(secret, "utf8");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
