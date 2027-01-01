// SCRIPTS/RETIRED_SHIPS.js — Vaisseaux retirés du jeu.
// Un vaisseau retiré n'existe plus nulle part (boutique, sprites, compétences).
// Ce module ne garde que son identifiant pour convertir les comptes qui le
// portent encore vers le vaisseau de remplacement :
// - le vaisseau est remplacé (acheté gratuitement s'il n'était pas possédé) ;
// - un seul hangar est gardé pour la famille (l'actif l'emporte), son
//   équipement est ramené au nombre de slots du remplaçant (les objets en
//   trop retournent simplement en inventaire : on retire les moins chers) ;
// - tous les designs du remplaçant sont débloqués et l'un d'eux, tiré au
//   hasard, est équipé ;
// - les modules de vaisseau passent sur la famille du remplaçant (appelant).
// Idempotent : un compte déjà converti ne change plus.
import { getShipDesignBaseId, getShipDesignIds, getShipPackById } from "../SHIP/SHIP_PACKS.js";
import { fitSlotsWithExtras } from "../SRC/DATA/SHIP_EXTRAS.js";
import { findCatalogItem } from "../SRC/CORE/CATALOG.js";
import { parseUpgradeId } from "../SRC/DATA/UPGRADES.js";

// Famille retirée -> famille de remplacement.
export const RETIRED_SHIP_FAMILIES = Object.freeze({ orcus_plus: "orcus" });

const RETIRED_KEYS = Object.keys(RETIRED_SHIP_FAMILIES);

// Design seul retiré -> vaisseau qui reprend son hangar. Rien n'est offert :
// le design disparaît, hangar et équipement restent tels quels.
export const RETIRED_DESIGNS = Object.freeze({ solace_plus_3d_test: "solace_plus" });

const retiredDesignTarget = (value) => {
  const id = String(value ?? "").toLowerCase();
  return Object.hasOwn(RETIRED_DESIGNS, id) ? RETIRED_DESIGNS[id] : null;
};

// Retire les designs supprimés du compte. Retourne le nombre de changements.
function retireDesignsInAccount(data) {
  let changed = 0;
  const inv = data.inventory || {};
  if (Array.isArray(inv.shipDesigns)) {
    const kept = inv.shipDesigns.filter((id) => !retiredDesignTarget(id));
    changed += inv.shipDesigns.length - kept.length;
    inv.shipDesigns = kept;
  }
  if (Array.isArray(inv.ships) && inv.ships.some(retiredDesignTarget)) {
    inv.ships = [...new Set(inv.ships.map((id) => retiredDesignTarget(id) || id))];
    changed++;
  }
  for (const hangar of Array.isArray(data.hangars) ? data.hangars : []) {
    const target = retiredDesignTarget(hangar?.shipId);
    if (target) { hangar.shipId = target; changed++; }
  }
  const ship = retiredDesignTarget(data.ship);
  if (ship) { data.ship = ship; changed++; }
  return changed;
}

// Famille retirée d'un id (vaisseau, design, catalogue "design_xxx"), ou null.
export function retiredFamilyOf(value) {
  const id = String(value ?? "").toLowerCase().replace(/^design_/, "");
  for (const key of RETIRED_KEYS) if (id === key || id.startsWith(`${key}_`)) return key;
  return null;
}

// Filtre SQL LIKE pour trouver les lignes concernées.
export const RETIRED_LIKE_PATTERNS = [...RETIRED_KEYS, ...Object.keys(RETIRED_DESIGNS)].map((key) => `%${key}%`);

// Contrôle rapide (sauvegarde du jeu) : sans sérialiser le compte.
export function accountHasRetiredShip(data) {
  if (!data || typeof data !== "object") return false;
  const retired = (id) => !!(retiredFamilyOf(id) || retiredDesignTarget(id));
  if (retired(data.ship)) return true;
  const inv = data.inventory || {};
  for (const list of [inv.ships, inv.shipDesigns]) {
    if (Array.isArray(list) && list.some(retired)) return true;
  }
  return Array.isArray(data.hangars) && data.hangars.some((h) => retired(h?.shipId));
}

// Module de vaisseau : famille retirée -> remplaçant. true si modifié.
export function retireShipModule(module) {
  if (!module || typeof module !== "object") return false;
  let changed = false;
  for (const field of ["shipId", "familyId"]) {
    const family = retiredFamilyOf(module[field]);
    const target = family ? RETIRED_SHIP_FAMILIES[family] : retiredDesignTarget(module[field]);
    if (!target) continue;
    module[field] = target;
    changed = true;
  }
  return changed;
}

const baseOf = (shipId) => String(getShipDesignBaseId(shipId) || shipId || "").toLowerCase();

// Garde les `size` meilleurs objets (prix catalogue de base, puis niveau
// d'amélioration "@N"), dans leur ordre d'origine.
function shrinkSlots(list, size) {
  let items = (Array.isArray(list) ? list : []).filter(Boolean);
  if (items.length > size) {
    items = items
      .map((id, index) => {
        const { base, level } = parseUpgradeId(String(id));
        return { id, index, level, price: Number(findCatalogItem(base)?.price) || 0 };
      })
      .sort((a, b) => b.price - a.price || b.level - a.level || a.index - b.index)
      .slice(0, size)
      .sort((a, b) => a.index - b.index)
      .map((entry) => entry.id);
  }
  return items.concat(Array(Math.max(0, size - items.length)).fill(null));
}

function fitForShip(fit, shipId) {
  if (!fit || typeof fit !== "object") return { fit, removed: [] };
  const pack = getShipPackById(shipId);
  const slots = fitSlotsWithExtras({
    lasers: Number(pack?.slots?.lasers) || 0,
    gens: Number(pack?.slots?.gens) || 0,
    extras: Number(pack?.slots?.extras) || 0,
  }, fit.extras);
  const removed = [];
  const next = { ...fit };
  for (const group of ["lasers", "gens", "extras", "shipMods"]) {
    if (!Array.isArray(fit[group])) continue;
    const size = group === "shipMods" ? Number(pack?.slots?.shipMods) || fit[group].length : slots[group];
    next[group] = shrinkSlots(fit[group], size);
    // Objets en trop = avant - gardés (multiensemble).
    const left = new Map();
    for (const id of next[group]) if (id) left.set(id, (left.get(id) || 0) + 1);
    for (const id of fit[group]) {
      if (!id) continue;
      const n = left.get(id) || 0;
      if (n > 0) left.set(id, n - 1); else removed.push(id);
    }
  }
  return { fit: next, removed };
}

// Remplace partout (valeurs et clés) une chaîne exacte : id de hangar renommé.
function renameEverywhere(node, from, to) {
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      if (node[i] === from) node[i] = to;
      else if (node[i] && typeof node[i] === "object") renameEverywhere(node[i], from, to);
    }
  } else if (node && typeof node === "object") {
    for (const key of Object.keys(node)) {
      const value = node[key];
      if (value === from) node[key] = to;
      else if (value && typeof value === "object") renameEverywhere(value, from, to);
      if (key === from) { node[to] = node[key]; delete node[key]; }
    }
  }
}

// Retire les entrées (par hangar) d'un hangar supprimé.
function dropHangarRefs(data, hangarId) {
  if (data.fitPresets && typeof data.fitPresets === "object") delete data.fitPresets[hangarId];
  for (const drone of data.drones?.items || []) {
    if (drone?.fitsByHangar && typeof drone.fitsByHangar === "object") delete drone.fitsByHangar[hangarId];
  }
  if (data.pet?.fitsByHangar && typeof data.pet.fitsByHangar === "object") delete data.pet.fitsByHangar[hangarId];
}

// Entrées de cache (enchères...) qui pointent un objet retiré : retirées.
function scrubCaches(node) {
  let removed = 0;
  if (Array.isArray(node)) {
    for (let i = node.length - 1; i >= 0; i--) {
      const value = node[i];
      if (value && typeof value === "object" && !Array.isArray(value)
        && (retiredFamilyOf(value.catalogId) || (typeof value.itemId === "string" && retiredFamilyOf(value.itemId)))) {
        node.splice(i, 1);
        removed++;
      } else if (value && typeof value === "object") removed += scrubCaches(value);
    }
  } else if (node && typeof node === "object") {
    for (const value of Object.values(node)) if (value && typeof value === "object") removed += scrubCaches(value);
  }
  return removed;
}

/**
 * Convertit un compte (objet users.data, modifié sur place).
 * options.random     : () => [0, 1[ (tirage du design équipé)
 * options.addHangar  : (data, shipId) => void, crée un hangar serveur
 * Retourne un rapport, ou null si le compte ne portait rien de retiré.
 */
export function retireShipsInAccount(data, { random = Math.random, addHangar } = {}) {
  if (!data || typeof data !== "object") return null;
  const report = { families: [], hangars: [], removedEquipment: [], unlockedDesigns: 0, designs: 0, history: 0, caches: 0 };
  data.inventory ||= {};
  const inv = data.inventory;

  // Journal des tirages : simple renommage de famille.
  for (const entry of Array.isArray(inv.moduleRollHistory) ? inv.moduleRollHistory : []) {
    if (retireShipModule(entry)) report.history++;
  }
  report.caches = scrubCaches(data);
  report.designs = retireDesignsInAccount(data);

  for (const family of RETIRED_KEYS) {
    const target = RETIRED_SHIP_FAMILIES[family];
    const ships = Array.isArray(inv.ships) ? inv.ships.map(String) : [];
    const designs = Array.isArray(inv.shipDesigns) ? inv.shipDesigns.map(String) : [];
    const hangars = Array.isArray(data.hangars) ? data.hangars.filter((h) => h && typeof h === "object") : [];
    const retiredHangars = hangars.filter((h) => retiredFamilyOf(h.shipId) === family);
    const owned = ships.some((s) => retiredFamilyOf(s) === family)
      || designs.some((s) => retiredFamilyOf(s) === family)
      || retiredHangars.length > 0
      || retiredFamilyOf(data.ship) === family;
    if (!owned) continue;
    report.families.push(family);

    // Vaisseau : le remplaçant, une seule fois.
    inv.ships = ships.filter((s) => retiredFamilyOf(s) !== family);
    const hadTarget = inv.ships.some((s) => baseOf(s) === target);
    if (!inv.ships.includes(target)) inv.ships.push(target);

    // Designs : retirés, et tous ceux du remplaçant débloqués.
    const skins = getShipDesignIds(target).filter((id) => id !== target);
    inv.shipDesigns = designs.filter((s) => retiredFamilyOf(s) !== family);
    for (const skin of skins) {
      if (inv.shipDesigns.includes(skin) || inv.ships.includes(skin)) continue;
      inv.shipDesigns.push(skin);
      report.unlockedDesigns++;
    }

    // Hangar : un seul pour la famille, l'actif l'emporte.
    const targetHangars = hangars.filter((h) => baseOf(h.shipId) === target);
    const candidates = [...retiredHangars, ...targetHangars];
    let keep = candidates.find((h) => h.active === true) || retiredHangars[0] || targetHangars[0] || null;
    if (!keep && typeof addHangar === "function") {
      addHangar(data, target);
      keep = (data.hangars || []).find((h) => h?.shipId === target) || null;
    }
    for (const h of candidates) {
      if (h === keep) continue;
      dropHangarRefs(data, String(h.id));
      report.hangars.push({ dropped: String(h.id), shipId: String(h.shipId) });
    }
    data.hangars = (data.hangars || []).filter((h) => !candidates.includes(h) || h === keep);

    if (keep) {
      const before = String(keep.shipId || "");
      const skin = skins.length ? skins[Math.floor(random() * skins.length) % skins.length] : target;
      keep.shipId = skin;
      for (const cfg of ["1", "2"]) {
        if (!keep.fits?.[cfg]) continue;
        const out = fitForShip(keep.fits[cfg], skin);
        keep.fits[cfg] = out.fit;
        if (out.removed.length) report.removedEquipment.push({ config: cfg, items: out.removed });
      }
      if (keep.fit) keep.fit = fitForShip(keep.fit, skin).fit;
      // Presets d'équipement du hangar : même nombre de slots.
      const presets = data.fitPresets?.[String(keep.id)];
      if (presets && typeof presets === "object") {
        for (const name of Object.keys(presets)) {
          const preset = presets[name];
          // Preset complet (v2) : vaisseau des configs 1 et 2 ; ancien : à plat.
          if (Number(preset?.v) === 2 && preset.configs) {
            for (const cfg of ["1", "2"]) {
              if (preset.configs[cfg]?.ship) preset.configs[cfg].ship = fitForShip(preset.configs[cfg].ship, skin).fit;
            }
          } else presets[name] = fitForShip(preset, skin).fit;
        }
      }
      // Id de hangar lisible : plus aucune trace du vaisseau retiré.
      const oldId = String(keep.id || "");
      if (oldId.startsWith(`h_${family}_`)) {
        let newId = `h_${target}_${oldId.slice(`h_${family}_`.length)}`;
        while ((data.hangars || []).some((h) => h !== keep && String(h?.id) === newId)) newId += "x";
        renameEverywhere(data, oldId, newId);
      }
      report.hangars.push({ kept: String(keep.id), from: before, to: skin, active: keep.active === true, hadTarget });
    }

    // Vaisseau courant = celui du hangar actif.
    const active = (data.hangars || []).find((h) => h?.active === true);
    if (active) data.ship = active.shipId;
    else if (retiredFamilyOf(data.ship) === family && keep) {
      keep.active = true;
      data.ship = keep.shipId;
    }
  }

  if (!report.families.length && !report.designs && !report.history && !report.caches) return null;
  return report;
}
