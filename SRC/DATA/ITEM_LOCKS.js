// Cadenas de l'inventaire : user.itemLocks = ["equipment:laser_lf4", ...].
// Un objet verrouillé ne se vend pas. Liste tenue par le serveur, seul
// /api/item-lock (et la relance / l'amélioration, qui suivent l'objet) la
// modifient. Un module est identifié par sa clé de groupe (shipModuleGroupKey).
export const ITEM_LOCK_MAX = 500;
export const LOCKABLE_KINDS = Object.freeze(["equipment", "ammo", "module"]);
export const ITEM_LOCKED_ERROR = "Objet verrouillé : retire le cadenas avant de le vendre.";

export function itemLockKey(kind, id) {
  return `${kind}:${id}`;
}

export function isItemLocked(user, key) {
  return Array.isArray(user?.itemLocks) && user.itemLocks.includes(key);
}

// Renvoie un message d'erreur, ou "" si c'est fait.
export function setItemLocks(user, keys, locked) {
  const list = [...new Set((Array.isArray(keys) ? keys : []).map(String))];
  const valid = (key) => key.length <= 1000 && LOCKABLE_KINDS.some((kind) => key.startsWith(`${kind}:`) && key.length > kind.length + 1);
  if (!list.length || list.length > ITEM_LOCK_MAX || !list.every(valid)) return "Verrouillage invalide.";
  const next = new Set(Array.isArray(user.itemLocks) ? user.itemLocks : []);
  for (const key of list) { if (locked) next.add(key); else next.delete(key); }
  if (locked && next.size > ITEM_LOCK_MAX) return `Limite de ${ITEM_LOCK_MAX} objets verrouillés atteinte.`;
  user.itemLocks = [...next];
  return "";
}

// Objet transformé (amélioré, relancé) : le cadenas le suit.
export function carryItemLock(user, fromKey, toKey, keepFrom) {
  if (!isItemLocked(user, fromKey)) return;
  const next = new Set(user.itemLocks);
  next.add(toKey);
  if (!keepFrom) next.delete(fromKey);
  user.itemLocks = [...next];
}
