"use strict";

// Portail ouvert pour tout le monde à cet instant ? Règle UNIQUE, partagée :
// le jeu s'en sert pour l'afficher, le serveur pour en faire un refuge (JPC,
// zone sûre). Un portail qui disparaît de l'écran disparaît donc aussi pour
// les bots. Les règles propres à un joueur (Galaxy Gates posées, Hades)
// restent dans isZonePortalAvailable (ORBIT_ENGINE).
// Portail temporaire : openFrom / openUntil (ms) dans SPAWNS.js.
import { isWinterGateActive } from "./WINTER_CONVOY.js";

export function isPortalOpen(portal, nowMs = Date.now()) {
  if (!portal || portal.hidden === true) return false;
  if (portal.openFrom != null && nowMs < Number(portal.openFrom)) return false;
  if (portal.openUntil != null && nowMs > Number(portal.openUntil)) return false;
  if (String(portal.toMap || "").trim().toLowerCase() === "winter") return isWinterGateActive(nowMs);
  return true;
}
