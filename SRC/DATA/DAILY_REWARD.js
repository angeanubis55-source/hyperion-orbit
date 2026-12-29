"use strict";

// Récompense quotidienne : calendrier de la semaine (lundi → dimanche),
// validé par le serveur (SCRIPTS/ACCOUNT_SERVER.js, /api/daily-reward).
// Chaque lundi, 7 récompenses sont tirées au sort (le même tirage pour tous
// les joueurs, calculé depuis la date du lundi). Chaque jour donne SA
// récompense : un jour sans connexion est perdu, le lendemain on prend
// celle du lendemain. Récompenses = objets de la boutique (CATALOG) donnés
// gratuitement ; jamais de crédits ni d'EXP, munitions par 1 000 minimum.
// Jours comptés à l'heure de Paris (minuit = nouvelle récompense).
// Enregistrement sur le compte : dailyReward = { week: "AAAA-MM-JJ" (lundi),
// claimed: [jours pris, 1-7] }.

export const DAILY_REWARD_WEEKDAYS = Object.freeze(["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"]);

// Lundi → samedi : 6 tirages différents dans cette réserve.
export const DAILY_REWARD_POOL = Object.freeze([
  [{ itemId: "ammo_x2", quantity: 2 }],
  [{ itemId: "ammo_x3", quantity: 1 }],
  [{ itemId: "ammo_sab", quantity: 1 }],
  [{ itemId: "rocket_plt2021", quantity: 1 }],
  [{ itemId: "rocket_plt3030", quantity: 1 }],
  [{ itemId: "booty_key_green", quantity: 3 }],
  [{ itemId: "booty_key_red", quantity: 1 }],
  [{ itemId: "booty_key_blue", quantity: 1 }],
  [{ itemId: "booty_key_silver", quantity: 1 }],
  [{ itemId: "extra_ish", quantity: 3 }],
  [{ itemId: "extra_iem", quantity: 3 }],
  [{ itemId: "extra_smb", quantity: 2 }],
  [{ itemId: "extra_cloak", quantity: 2 }],
  [{ itemId: "logdisk", quantity: 5 }],
].map((day) => Object.freeze(day.map(Object.freeze))));

// Dimanche : la grande récompense (deux objets), tirée dans cette réserve.
export const DAILY_REWARD_BIG_POOL = Object.freeze([
  [{ itemId: "booty_key_gold", quantity: 1 }, { itemId: "ammo_x6", quantity: 1 }],
  [{ itemId: "booty_key_gold", quantity: 1 }, { itemId: "rocket_plt3030", quantity: 2 }],
  [{ itemId: "booty_key_silver", quantity: 3 }, { itemId: "ammo_x6", quantity: 1 }],
  [{ itemId: "booty_key_gold", quantity: 2 }, { itemId: "ammo_x3", quantity: 2 }],
].map((day) => Object.freeze(day.map(Object.freeze))));

const TIME_ZONE = "Europe/Paris";
const DAY_MS = 86_400_000;
let partsFormat = null;

function parisParts(ms) {
  partsFormat ||= new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  const out = {};
  for (const p of partsFormat.formatToParts(new Date(ms))) out[p.type] = p.value;
  return out;
}

// "AAAA-MM-JJ" du jour à Paris.
export function dailyRewardDayKey(ms = Date.now()) {
  const p = parisParts(ms);
  return `${p.year}-${p.month}-${p.day}`;
}

// Jour de la semaine (1 = lundi … 7 = dimanche) et lundi de la semaine.
// Aussi utilisé par les quêtes journalières / hebdomadaires.
export function dailyRewardWeekOf(dayKey) { return weekOf(dayKey); }
function weekOf(dayKey) {
  const [y, m, d] = String(dayKey).split("-").map(Number);
  const utc = Date.UTC(y, (m || 1) - 1, d || 1);
  const weekday = ((new Date(utc).getUTCDay() + 6) % 7) + 1;
  const monday = new Date(utc - (weekday - 1) * DAY_MS).toISOString().slice(0, 10);
  return { weekday, monday };
}

// Millisecondes jusqu'au prochain minuit (Paris).
export function dailyRewardMsToNext(ms = Date.now()) {
  const p = parisParts(ms);
  const elapsed = ((Number(p.hour) * 60 + Number(p.minute)) * 60 + Number(p.second)) * 1000 + (ms % 1000);
  return Math.max(1000, DAY_MS - elapsed);
}

// Tirage déterministe depuis la date du lundi : identique sur le serveur,
// le client et le wiki, et pour tous les joueurs.
export function seededRandom(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Les 7 récompenses de la semaine (index 0 = lundi).
export function dailyRewardWeek(monday) {
  const rand = seededRandom(`daily:${monday}`);
  const pool = DAILY_REWARD_POOL.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const big = DAILY_REWARD_BIG_POOL[Math.floor(rand() * DAILY_REWARD_BIG_POOL.length)];
  return [...pool.slice(0, 6), big];
}

// État pour l'affichage et la réclamation.
// day : jour de la semaine (1-7) ; claimable : sa récompense n'est pas prise ;
// claimed : jours déjà pris cette semaine ; rewards : les 7 de la semaine.
export function dailyRewardState(record, ms = Date.now()) {
  const today = dailyRewardDayKey(ms);
  const { weekday, monday } = weekOf(today);
  const sameWeek = record && record.week === monday && Array.isArray(record.claimed);
  const claimed = sameWeek
    ? [...new Set(record.claimed.map((d) => Math.floor(Number(d))).filter((d) => d >= 1 && d <= 7))].sort((a, b) => a - b)
    : [];
  return {
    week: monday,
    day: weekday,
    claimable: !claimed.includes(weekday),
    claimed,
    rewards: dailyRewardWeek(monday),
    msToNext: dailyRewardMsToNext(ms),
  };
}
