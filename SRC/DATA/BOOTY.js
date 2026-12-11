// Booty box pirates + clés booty (BK-100 à BK-104).
// - Clés : achetées dans la boutique (onglet Extras), stock data.bootyKeys
//   tenu par le serveur (comme data.extras). 1 box ouverte = 1 clé.
// - Box : 10 par map (mêmes maps que les Bonus Box), une couleur par jour
//   (heure de Paris), toute l'année. Sans la clé de sa couleur, la box ne
//   s'ouvre pas et reste sur la map.

const KEY_DEFINITIONS = [
  // [clé, id boutique, code, nom, prix crédits, type de box, jours]
  ["green", "booty_key_green", "BK-100", "Clé de boîte Verte", 1_000_000, "Green_Booty_Box", "Lundi, Mercredi et Vendredi"],
  ["red", "booty_key_red", "BK-101", "Clé de boîte Rouge", 3_000_000, "Red_Booty_Box", "Jeudi"],
  ["blue", "booty_key_blue", "BK-102", "Clé de boîte Bleue", 3_000_000, "Blue_Booty_Box", "Mardi"],
  ["silver", "booty_key_silver", "BK-103", "Clé de boîte Argent", 5_000_000, "Silver_Booty_Box", "Samedi"],
  ["gold", "booty_key_gold", "BK-104", "Clé de boîte Dorée", 25_000_000, "Gold_Booty_Box", "Dimanche"],
];

const BOX_LABELS = {
  green: "Boîte Verte",
  red: "Boîte Rouge",
  blue: "Boîte Bleue",
  silver: "Boîte Argent",
  gold: "Boîte Dorée",
};

export const BOOTY_KEY_TYPES = Object.freeze(Object.fromEntries(KEY_DEFINITIONS.map(([key, id, code, name, price, boxType, days]) => [key,
  Object.freeze({
    key, id, code, name, price, boxType, days,
    boxName: BOX_LABELS[key],
    icon: `ASSETS/BOOTY/KEY_${key.toUpperCase()}.png`,
    // Une ligne : à quoi elle sert + jours d'apparition de sa boîte.
    desc: `Ouvre 1 ${BOX_LABELS[key]} · ${days}`,
  })])));

export const BOOTY_KEY_IDS = Object.freeze(Object.keys(BOOTY_KEY_TYPES));

const KEY_BY_BOX = Object.freeze(Object.fromEntries(Object.values(BOOTY_KEY_TYPES).map((k) => [k.boxType, k.key])));

// Clé nécessaire pour ouvrir ce type de box (null : box ordinaire).
export function bootyKeyForBox(type) {
  return KEY_BY_BOX[String(type || "")] || null;
}

export function bootyKeyStock(user, key) {
  return Math.max(0, Math.floor(Number(user?.bootyKeys?.[key]) || 0));
}

// Planning (0 = dimanche ... 6 = samedi, heure de Paris).
export const BOOTY_DAY_SCHEDULE = Object.freeze({
  1: "Green_Booty_Box", // lundi
  2: "Blue_Booty_Box", // mardi
  3: "Green_Booty_Box", // mercredi
  4: "Red_Booty_Box", // jeudi
  5: "Green_Booty_Box", // vendredi
  6: "Silver_Booty_Box", // samedi
  0: "Gold_Booty_Box", // dimanche
});

const WEEKDAYS = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
let weekdayFormatter = null;
export function parisWeekday(now = Date.now()) {
  try {
    weekdayFormatter ||= new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", weekday: "short" });
    const day = WEEKDAYS[weekdayFormatter.format(new Date(now))];
    if (day != null) return day;
  } catch {}
  return new Date(now).getDay();
}

// Box booty du jour (type de collectable).
export function bootyBoxOfDay(now = Date.now()) {
  return BOOTY_DAY_SCHEDULE[parisWeekday(now)] || null;
}

export function isBootyBoxType(type) {
  return Object.hasOwn(KEY_BY_BOX, String(type || ""));
}

// Box booty active aujourd'hui ? (les autres types que bootyKeyForBox ne
// connaît pas ne sont pas concernés : true).
export function bootyBoxActiveToday(type, now = Date.now()) {
  if (!isBootyBoxType(type)) return true;
  return bootyBoxOfDay(now) === String(type);
}
