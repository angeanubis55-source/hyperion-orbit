// Preserve damage when capacity changes; an unequipped shield has no damage ratio.
export function resizeShield(saved, nextMax) {
  const max = Math.max(0, Number(nextMax) || 0);
  if (!saved || !(Number(saved.shMax) > 0)) return { sh: max, shMax: max };
  const ratio = Math.max(0, Math.min(1, (Number(saved.sh) || 0) / Number(saved.shMax)));
  return { sh: Math.floor(max * ratio), shMax: max };
}

// Bouclier mis de côté pour une configuration : la VALEUR ABSOLUE est gardée,
// seulement plafonnée par le nouveau maximum (formation, équipement…). Comme
// le serveur (MULTI_SERVER _configShields) : Anneau 2M/4M puis retour avec une
// formation à 3M => 2M, pas 50 % = 1,5M.
export function restoreConfigShield(saved, nextMax) {
  const max = Math.max(0, Math.floor(Number(nextMax) || 0));
  if (!saved || !Number.isFinite(Number(saved.sh))) return { sh: max, shMax: max };
  return { sh: Math.max(0, Math.min(max, Math.floor(Number(saved.sh)))), shMax: max };
}
