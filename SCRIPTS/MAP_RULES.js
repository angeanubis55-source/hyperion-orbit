import { getFaction, getFactionBaseSpawn, getFactionRespawnMap, getFactionUpperBaseMap } from "../SRC/CORE/FACTIONS.js";

import { winterGateArrival } from "../SRC/CORE/WINTER_CONVOY.js";
import { isRandomPortalTarget, randomArrivalZone } from "../SRC/CORE/RANDOM_PORTALS.js";
import { winterGateEntryOpen } from "./WINTER_GATE.js";

export async function loadServerMaps() {
  const ids = ["low", "qz", "hades", "maudite", "winter", "5-2", ...[1, 2, 3].flatMap(s =>
    [...Array.from({ length: 8 }, (_, i) => `${s}-${i + 1}`), `${s}-bl`]), "x-bl",
    ...Array.from({ length: 6 }, (_, i) => `4-${i}`)];
  const aliases = { low: "LOW_MAP", qz: "BLIGHTED_MAP", hades: "HADES_MAP", maudite: "MAUDITE", winter: "WINTER_MAP", "1-bl": "1-BL", "2-bl": "2-BL", "3-bl": "3-BL", "x-bl": "X-BL" };
  const entries = await Promise.all(ids.map(async id => {
    const dir = aliases[id] || id;
    const [{ WORLD }, spawns] = await Promise.all([
      import(`../MAPS/${dir}/WORLD.js`), import(`../MAPS/${dir}/SPAWNS.js`),
    ]);
    const modules = spawns.getZoneSafeModules?.(WORLD);
    const base = modules?.modules?.find(m => String(m?.id || "").startsWith("CENTRE_"));
    return [id, { world: WORLD, portals: spawns.getZonePortals?.(WORLD) || [],
      base: base ? { x: base.x, y: base.y } : null }];
  }));
  return new Map(entries);
}

const near = (a, b, radius) => Number.isFinite(Number(a?.x)) && Number.isFinite(Number(a?.y))
  && Math.hypot(Number(a.x) - Number(b.x), Number(a.y) - Number(b.y)) <= radius;

export function respawnMap(faction, fromMap) {
  return ["maudite", "qz", "4-5"].includes(String(fromMap).toLowerCase())
    ? getFactionUpperBaseMap(faction) : getFactionRespawnMap(faction, fromMap);
}

export function baseArrival(maps, map, faction) {
  return { ...(maps.get(map)?.base || getFactionBaseSpawn(faction)), radius: 650 };
}

// La destination est déduite du portail à la position serveur. Une chaîne
// map fournie par le client n'accorde aucune exemption de déplacement.
export function mapTransition(maps, state, fromMap, toMap, faction, now) {
  if (!maps.has(toMap) && !["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "winter", "qz", "hades", "fireworks"].includes(toMap)) return null;
  // GG d'hiver (map partagée sans portail) : retour à la base mère à tout
  // moment (fin de session) ; entrée seulement de :00 à :05.
  if (fromMap === "winter" && toMap === respawnMap(faction, fromMap) && !(state.pvpDead === true || state.hp <= 0)) {
    return baseArrival(maps, toMap, faction);
  }
  if (toMap === "winter" && !winterGateEntryOpen(now)) return null;
  if (state.pvpDead === true || state.hp <= 0) {
    if (toMap !== respawnMap(faction, fromMap)) return null;
    return { ...baseArrival(maps, toMap, faction), revive: true };
  }
  if (now < Number(state.portalCdUntil || 0)) return null;
  // hidden = marqueur d'arrivée d'un aller simple : jamais un départ.
  // Portail retour Low (factionReturn) : sa destination dépend de la firme
  // (1-3 / 2-3 / 3-3), pas du toMap déclaré dans les données de la map.
  // Low : X-3 ; QZ : X-7 (factionLevel / factionKey du portail).
  const factionSector = String(getFaction(faction)?.sector || "1");
  const returnLevel = (p) => Math.max(1, Math.floor(Number(p?.factionLevel) || 3));
  // Portail aléatoire (4-0) : toute x-1..x-8 est une destination valable
  // (le tirage et le niveau requis se font côté client, comme les accès).
  const source = maps.get(fromMap)?.portals.find(p => p?.hidden !== true
    && (p.randomDest === true ? isRandomPortalTarget(toMap)
      : p.factionReturn === true ? toMap === `${factionSector}-${returnLevel(p)}` : String(p.toMap).toLowerCase() === toMap)
    && near(state, p, Math.max(450, Number(p.r) || 0) + 150));
  if (!source) return null;
  // Portail aléatoire / entrée de la 4-0 (landAnywhere) : arrivée n'importe
  // où dans la map (point tiré par le client, voir randomMapArrival).
  if (source.randomDest === true || source.landAnywhere === true) {
    const world = maps.get(toMap)?.world;
    return world ? randomArrivalZone(world) : null;
  }
  // Sortie vers la base de la firme (QZ → X-8) : arrivée au centre de la base.
  if (source.factionReturn === true && source.factionBase === true) return baseArrival(maps, toMap, faction);
  const targetPortalId = source.factionReturn === true
    ? `p_${factionSector}${returnLevel(source)}_to_${String(source.factionKey || "low")}` : source.toPortal;
  const target = maps.get(toMap)?.portals.find(p => String(p.id) === String(targetPortalId))
    || maps.get(toMap)?.portals.find(p => String(p.toMap).toLowerCase() === fromMap);
  return target ? { x: target.x, y: target.y, radius: 650 }
    : toMap === "winter" ? { ...winterGateArrival(now), radius: 1500 }
    : ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "fireworks"].includes(toMap) ? { instance: true }
    : toMap === "maudite" ? baseArrival(maps, toMap, faction) : null;
}

export function validArrival(arrival, x, y, now) {
  return !!arrival && now <= Number(arrival.until || 0) && near({ x, y }, arrival, arrival.radius || 650);
}

export function reviveArrival(maps, state, map, faction, x, y) {
  if (!(state.pvpDead === true || state.hp <= 0)) return null;
  // En 4-5, "upper" choisit la base X-8 pour l'option gratuite ; les
  // réparations payantes sur place et au portail restent proposées au client.
  // GG Hades : réparation sur place permise (le client retire une vie).
  if (["low", "qz", "maudite"].includes(map)) return null;
  const base = map === respawnMap(faction, map) ? baseArrival(maps, map, faction) : null;
  if (base && near({ x, y }, base, base.radius)) return base;
  if (near({ x, y }, state, 150)) return { x: state.x, y: state.y, radius: 150 };
  const portals = (maps.get(map)?.portals || []).filter(p => p?.hidden !== true && !["low", "qz", "hades", "alpha", "beta", "gamma", "delta", "epsilon", "zeta", "kappa", "lambda", "omicron", "kronos", "awakened", "eternal", "winter", "maudite", "5-2", "fireworks"].includes(String(p.toMap).toLowerCase()));
  const closest = portals.sort((a, b) => Math.hypot(a.x - state.x, a.y - state.y) - Math.hypot(b.x - state.x, b.y - state.y))[0];
  return closest && near({ x, y }, closest, 150) ? { x: closest.x, y: closest.y, radius: 150 } : null;
}
