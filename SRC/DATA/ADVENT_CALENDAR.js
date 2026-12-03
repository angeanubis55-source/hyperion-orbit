"use strict";

// SRC/DATA/ADVENT_CALENDAR.js — Calendrier de l'Avent (connexion journalière
// d'hiver). Du 1er au 24 décembre (heure de Paris), une porte par jour :
// seule la porte du jour s'ouvre, une porte manquée est perdue.
// Partagé client (UI_ADVENT.js) / serveur (ACCOUNT_SERVER.js) : le serveur
// tranche le jour et donne la récompense.

export const ADVENT_LAST_DAY = 24;

// Portes passées débloquées pour tout le monde (rattrapage) : récupérables
// à l'entrée en jeu même si le jour est passé.
export const ADVENT_CATCHUP_DAYS = Object.freeze([1]);

// Portes que le compte peut récupérer maintenant : rattrapage + porte du jour.
export function adventClaimableDays(today, opened = new Set()) {
  const t = Math.floor(Number(today) || 0);
  if (t < 1 || t > ADVENT_LAST_DAY) return [];
  const has = (d) => (opened instanceof Set ? opened.has(d) : Array.from(opened || []).map(Number).includes(d));
  return [...new Set([...ADVENT_CATCHUP_DAYS.filter((d) => d < t), t])].filter((d) => !has(d));
}

// Types de récompense :
//   credits / exp / honor : montant ;
//   ammo : { ammo: clé de player.ammo, qty } ;
//   item : { item: id catalogue, qty } (équipement : ajouté aux modules) ;
//   booster : { booster: id de BOOSTERS, qty = heures }.
const LASER = (id, file, label, qty = 1) => ({ kind: "item", item: id, qty, label, icon: `ASSETS/LASERS/${file}_100x100.png` });
const EQUIP = (id, file, label, qty = 1) => ({ kind: "item", item: id, qty, label, icon: `ASSETS/ITEMS/${file}.png` });
const AMMO = (ammo, qty, label) => ({ kind: "ammo", ammo, qty, label, icon: `ASSETS/ITEMS/AMMO_${ammo.toUpperCase()}.png` });
const BOOST = (booster, qty, label) => ({ kind: "booster", booster, qty, label, icon: `ASSETS/BOOSTERS/${booster}.png` });
// Uniquement des récompenses avec icône (munitions, boosters, tickets, lasers).
const TICKET = (item, qty, label, file) => ({ kind: "item", item, qty, label, icon: `ASSETS/ITEMS/${file}.png` });
export const ADVENT_REWARDS = Object.freeze([
  /*  1 */ AMMO("sab", 100_000, "SAB-50"),
  /*  2 */ AMMO("x3", 100_000, "MCB-50"),
  /*  3 */ AMMO("job", 50_000, "JOB-100"),
  /*  4 */ BOOST("dmg", 24, "Booster Dégâts"),
  /*  5 */ AMMO("rb", 50_000, "RB-214"),
  /*  6 */ AMMO("x4", 100_000, "UCB-100"),
  /*  7 */ LASER("laser_lf4", "lf_4", "Laser LF-4", 2),
  /*  8 */ AMMO("cbo", 50_000, "CBO-100"),
  /*  9 */ TICKET("ticket_module_reroll", 5, "Ticket relance module", "TICKET_MODULE_REROLL"),
  /* 10 */ EQUIP("shd_sg3nb02", "SG3N-B02", "Générateur SG3N-B02", 2),
  /* 11 */ BOOST("ep", 24, "Booster Expérience"),
  /* 12 */ AMMO("pib", 50_000, "PIB-100"),
  /* 13 */ BOOST("shd", 24, "Booster Bouclier"),
  /* 14 */ AMMO("x6", 100_000, "RSB-75"),
  /* 15 */ LASER("laser_lf4hp", "lf_4_hp", "Laser LF-4 Hyperplasmoid", 2),
  /* 16 */ AMMO("idb", 50_000, "IDB-125"),
  /* 17 */ TICKET("ticket_module_roll", 2, "Ticket tirage module", "TICKET_MODULE_TIRAGE"),
  /* 18 */ BOOST("hon", 24, "Booster Honneur"),
  /* 19 */ EQUIP("spd_g3n7900", "G3N-7900", "Propulseur G3N-7900", 2),
  /* 20 */ AMMO("rcb", 50_000, "RCB-140"),
  /* 21 */ AMMO("sbl", 30_000, "SBL-100"),
  /* 22 */ LASER("laser_lf5", "lf_5", "Laser LF-5", 2),
  /* 23 */ AMMO("ice", 50_000, "ICE-100"),
  /* 24 */ { ...LASER("laser_lf6", "lf_6", "Laser Xénocide"), grand: true },
].map((r) => Object.freeze(r)));

// Ordre des portes dans la grille (mélangé, façon calendrier de l'Avent).
export const ADVENT_GRID = Object.freeze([
  9, 1, 15, 11, 19, 8,
  22, 10, 6, 3, 12, 20,
  7, 14, 5, 17, 24, 13,
  16, 18, 21, 2, 23, 4,
]);

export function adventReward(day) {
  const d = Math.floor(Number(day) || 0);
  return d >= 1 && d <= ADVENT_LAST_DAY ? ADVENT_REWARDS[d - 1] : null;
}

// Date du jour à Paris : { year, month, day }.
export function adventParisDate(nowMs = Date.now()) {
  const parts = {};
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date(nowMs)).forEach((p) => { parts[p.type] = Number(p.value); });
  } catch {}
  const d = new Date(nowMs);
  return {
    year: parts.year || d.getFullYear(),
    month: parts.month || d.getMonth() + 1,
    day: parts.day || d.getDate(),
  };
}

// Jour du calendrier en cours (1..24), 0 hors période.
export function adventToday(nowMs = Date.now()) {
  const { month, day } = adventParisDate(nowMs);
  return month === 12 && day >= 1 && day <= ADVENT_LAST_DAY ? day : 0;
}

// Libellé texte d'une récompense ("2 000 000 crédits", "1 000 UCB-100"…).
export function adventRewardText(reward, formatNumber = (n) => String(n)) {
  if (!reward) return "";
  const n = formatNumber(reward.qty);
  if (reward.kind === "credits") return `${n} crédits`;
  if (reward.kind === "exp") return `${n} XP`;
  if (reward.kind === "honor") return `${n} honneur`;
  if (reward.kind === "booster") return `${reward.label} (${n} h)`;
  if (reward.kind === "item" && reward.qty === 1) return String(reward.label || "");
  return `${n} ${reward.label || ""}`.trim();
}
