"use strict";

// Salve réseau en un seul message (client NETPLAY + serveur MULTI_SERVER).
// Le vrai tir porte le plan de ses faux tirs : [[délai ms, 1|2 (simple ou
// double), munition imposée | 0, rayon SAB 0|1]...], 16 éclairs au plus.
// Chaque allié rejoue la salve chez lui (ORBIT_ENGINE, scheduleNetSalvo).
export const NET_SALVO_MAX_PARTS = 16;
export const NET_SALVO_MAX_DELAY_MS = 3000;

// Plan nettoyé (valeurs bornées), ou null s'il est vide / invalide.
export function netSalvoPlan(sp) {
  if (!Array.isArray(sp) || !sp.length) return null;
  const out = [];
  for (const part of sp.slice(0, NET_SALVO_MAX_PARTS)) {
    if (!Array.isArray(part)) continue;
    const ms = Math.round(Number(part[0]));
    if (!Number.isFinite(ms) || ms < 0 || ms > NET_SALVO_MAX_DELAY_MS) continue;
    const clean = [ms, Number(part[1]) === 2 ? 2 : 1];
    if (part.length > 2) {
      clean.push(typeof part[2] === "string" && part[2] ? String(part[2]).slice(0, 16) : 0);
      if (part.length > 3) clean.push(Number(part[3]) === 1 ? 1 : 0);
    }
    out.push(clean);
  }
  return out.length ? out : null;
}
