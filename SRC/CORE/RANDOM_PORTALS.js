"use strict";

// Portails aléatoires (map 4-0) : chacun envoie sur une map x-1 à x-8 de
// n'importe quelle firme, tirée au sort au moment du saut parmi celles que
// le niveau du joueur autorise. Partagé client (tirage, arrivée) et serveur
// (validation du saut, position d'arrivée).

export const RANDOM_PORTAL_TARGETS = Object.freeze(
  [1, 2, 3].flatMap((sector) => Array.from({ length: 8 }, (_, i) => `${sector}-${i + 1}`)),
);

export function isRandomPortalTarget(mapId) {
  return /^[123]-[1-8]$/.test(String(mapId || "").trim().toLowerCase());
}

// Arrivée n'importe où dans la map (portails aléatoires, entrée de la
// 4-0) : point tiré par le client, hors des bords et des bases ; le serveur
// accepte toute position dans la map d'arrivée (randomArrivalZone).
// Les x-1..x-8 font toutes 11000 x 7000 (défaut). Bases (centre) des x-1 /
// x-8, mêmes positions que leurs SPAWNS (getZoneSafeModules).
const RANDOM_ARRIVAL_PAD = 800;
const RANDOM_ARRIVAL_BASE_CLEAR = 2200;
const RANDOM_ARRIVAL_BASES = Object.freeze({
  "1-1": { x: 1500, y: 1500 }, "1-8": { x: 1500, y: 3500 },
  "2-1": { x: 9500, y: 1500 }, "2-8": { x: 5500, y: 1500 },
  "3-1": { x: 9500, y: 5500 }, "3-8": { x: 9500, y: 3500 },
});

export function randomMapArrival(world = null, mapId = "", rng = Math.random) {
  const w = Number(world?.w) > 0 ? Number(world.w) : 11000;
  const h = Number(world?.h) > 0 ? Number(world.h) : 7000;
  const pad = Math.min(RANDOM_ARRIVAL_PAD, w / 4, h / 4);
  const base = RANDOM_ARRIVAL_BASES[String(mapId || "").trim().toLowerCase()] || null;
  let x = w / 2, y = h / 2;
  for (let tries = 0; tries < 60; tries++) {
    x = pad + rng() * (w - 2 * pad);
    y = pad + rng() * (h - 2 * pad);
    if (!base || Math.hypot(x - base.x, y - base.y) >= RANDOM_ARRIVAL_BASE_CLEAR) break;
  }
  return { x: Math.round(x), y: Math.round(y) };
}

// Zone d'arrivée acceptée par le serveur : toute la map.
export function randomArrivalZone(world) {
  const w = Number(world?.w) || 0, h = Number(world?.h) || 0;
  return { x: Math.round(w / 2), y: Math.round(h / 2), radius: Math.ceil(Math.hypot(w, h) / 2) + 50 };
}

// Tirage parmi les destinations accessibles (canAccess(mapId) -> bool).
export function pickRandomPortalTarget(canAccess = () => true, rng = Math.random) {
  const pool = RANDOM_PORTAL_TARGETS.filter((id) => {
    try { return canAccess(id) !== false; } catch { return false; }
  });
  if (!pool.length) return null;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}
