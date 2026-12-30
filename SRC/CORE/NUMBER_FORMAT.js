"use strict";

const integerFormatter = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });

// Le HUD reformate les memes nombres a chaque frame (credits, PV, bouclier
// des NPC...) : Intl + regex coutent cher, le resultat ne change jamais.
const integerCache = new Map();
// Crédits infinis du serveur Ragnarok (ACCOUNT_SERVER.js) : 10^15 - 1, avec
// une marge pour ce qui est dépensé entre deux enregistrements.
const INFINITE_FROM = 900_000_000_000_000;
export function formatInteger(value) {
  const number = Math.floor(Number(value) || 0);
  if (number >= INFINITE_FROM) return "∞";
  let text = integerCache.get(number);
  if (text !== undefined) return text;
  text = integerFormatter
    .format(number)
    .replace(/[\u00a0\u202f]/g, " ");
  if (integerCache.size >= 2048) integerCache.clear();
  integerCache.set(number, text);
  return text;
}
