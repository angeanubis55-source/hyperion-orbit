"use strict";

// Quêtes journalières et hebdomadaires : deux onglets du terminal de quêtes
// (QUEST/QUEST_PRESENTATION.js), acceptées comme les autres missions.
// Chaque jour à minuit (heure de Paris), 3 quêtes journalières sont tirées
// au sort ; chaque lundi, 3 quêtes hebdomadaires. Le tirage est le même pour
// tous les joueurs (calculé depuis la date, comme la récompense quotidienne).
// Chaque quête tirée devient une définition de mission dont l'id porte la
// période (pq_d_kill_100_2026-12-29) : la progression vit dans
// user.quests.active comme les autres missions et repart de zéro à la
// période suivante. Récompense donnée par le serveur seul
// (/api/periodic-quests/claim), réclamations dans
// user.periodicQuestClaims = { day, week, claimed: [ids du tirage] }.

import { dailyRewardDayKey, dailyRewardWeekOf, seededRandom } from "./DAILY_REWARD.js";
import { ORE_RESOURCE_IDS } from "./RESOURCES.js";

const ORES = new Set(ORE_RESOURCE_IDS);
export const isPeriodicOre = (type) => ORES.has(String(type || ""));

// kind : kill (tout NPC), box (bonus box), ore (minerais ramassés),
// pvp (pilotes détruits, joueurs ou JPC), gate (Galaxy Gate terminée).
const Q = (id, kind, amount, label, credits, exp, honor, items) => Object.freeze({
  id, kind, amount, label,
  reward: Object.freeze({ credits, exp, honor, items: Object.freeze(items.map(([itemId, quantity]) => Object.freeze({ itemId, quantity }))) }),
});

export const DAILY_QUEST_POOL = Object.freeze([
  Q("d_kill_100", "kill", 100, "Détruire 100 NPC", 3_000_000, 1_500_000, 3_000, [["ammo_x2", 2]]),
  Q("d_kill_250", "kill", 250, "Détruire 250 NPC", 6_000_000, 3_000_000, 6_000, [["ammo_x3", 1]]),
  Q("d_box_30", "box", 30, "Ramasser 30 bonus box", 3_000_000, 1_000_000, 2_000, [["booty_key_green", 2]]),
  Q("d_box_80", "box", 80, "Ramasser 80 bonus box", 5_000_000, 2_000_000, 4_000, [["booty_key_green", 4]]),
  Q("d_ore_1000", "ore", 1000, "Ramasser 1 000 minerais", 3_000_000, 1_000_000, 2_000, [["logdisk", 3]]),
  Q("d_ore_3000", "ore", 3000, "Ramasser 3 000 minerais", 5_000_000, 2_000_000, 4_000, [["extra_ish", 2]]),
]);

export const WEEKLY_QUEST_POOL = Object.freeze([
  Q("w_kill_2000", "kill", 2000, "Détruire 2 000 NPC", 30_000_000, 15_000_000, 30_000, [["booty_key_gold", 1]]),
  Q("w_kill_5000", "kill", 5000, "Détruire 5 000 NPC", 60_000_000, 30_000_000, 60_000, [["booty_key_gold", 2]]),
  Q("w_box_500", "box", 500, "Ramasser 500 bonus box", 25_000_000, 10_000_000, 20_000, [["booty_key_silver", 2]]),
  Q("w_ore_25000", "ore", 25000, "Ramasser 25 000 minerais", 25_000_000, 10_000_000, 20_000, [["ammo_x6", 1]]),
  Q("w_pvp_20", "pvp", 20, "Détruire 20 pilotes (joueurs ou JPC)", 30_000_000, 15_000_000, 50_000, [["ammo_x3", 3]]),
  Q("w_gate_1", "gate", 1, "Terminer 1 Galaxy Gate", 40_000_000, 20_000_000, 40_000, [["booty_key_gold", 1]]),
]);

export const PERIODIC_QUESTS_PER_PERIOD = 3;
const BY_ID = new Map([...DAILY_QUEST_POOL, ...WEEKLY_QUEST_POOL].map((q) => [q.id, q]));
export const periodicQuestById = (id) => BY_ID.get(String(id || "")) || null;
export const isDailyQuestId = (id) => String(id || "").startsWith("d_");

function draw(pool, seed) {
  const rand = seededRandom(seed);
  const list = pool.slice();
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  // Une quête par type (NPC, box, minerais…) pour varier.
  const kinds = new Set();
  const out = [];
  for (const q of list) {
    if (kinds.has(q.kind)) continue;
    kinds.add(q.kind);
    out.push(q);
    if (out.length >= PERIODIC_QUESTS_PER_PERIOD) break;
  }
  return out;
}

// Jour (Paris) et lundi de la semaine.
export function periodicQuestPeriods(ms = Date.now()) {
  const day = dailyRewardDayKey(ms);
  const { weekday, monday } = dailyRewardWeekOf(day);
  return { day, week: monday, weekday };
}

export const dailyQuestsFor = (day) => draw(DAILY_QUEST_POOL, `dquest:${day}`);
export const weeklyQuestsFor = (week) => draw(WEEKLY_QUEST_POOL, `wquest:${week}`);

// Une quête du tirage fait-elle partie de la période en cours ?
export function isCurrentPeriodicQuest(id, periods = periodicQuestPeriods()) {
  const list = isDailyQuestId(id) ? dailyQuestsFor(periods.day) : weeklyQuestsFor(periods.week);
  return list.some((q) => q.id === id);
}

// --- Missions du terminal -------------------------------------------------
// Objectifs dans le format des missions (QUEST_TYPES.recordQuestProgress) :
// "*" = n'importe quel NPC / Galaxy Gate, "*ore" = n'importe quel minerai.
const OBJECTIVE_BY_KIND = Object.freeze({
  kill: { kind: "kill", type: "*" },
  box: { kind: "collect", type: "Bonus_Box" },
  ore: { kind: "collect", type: "*ore" },
  pvp: { kind: "pvp", type: "pvp" },
  gate: { kind: "gate", type: "*" },
});
export const PERIODIC_DAILY_DESCRIPTION = "Quête journalière : nouvelle sélection chaque jour à minuit (heure de Paris).";
export const PERIODIC_WEEKLY_DESCRIPTION = "Quête hebdomadaire : nouvelle sélection chaque lundi à minuit (heure de Paris).";

export const periodicMissionId = (poolId, period) => `pq_${poolId}_${period}`;
export function parsePeriodicMissionId(id) {
  const m = /^pq_([dw]_[a-z]+_\d+)_(\d{4}-\d{2}-\d{2})$/.exec(String(id || ""));
  return m && periodicQuestById(m[1]) ? { poolId: m[1], period: m[2] } : null;
}
export const isPeriodicMissionId = (id) => String(id || "").startsWith("pq_");

function missionFrom(q, period, daily) {
  return Object.freeze({
    id: periodicMissionId(q.id, period),
    periodic: daily ? "daily" : "weekly",
    poolId: q.id,
    period,
    title: q.label,
    description: daily ? PERIODIC_DAILY_DESCRIPTION : PERIODIC_WEEKLY_DESCRIPTION,
    objectives: Object.freeze([Object.freeze({ id: "o1", ...OBJECTIVE_BY_KIND[q.kind], amount: q.amount, label: q.label })]),
    reward: q.reward,
  });
}

let missionCache = { key: "", list: [] };
// Missions de la période en cours (3 journalières puis 3 hebdomadaires).
export function periodicMissions(ms = Date.now()) {
  const periods = periodicQuestPeriods(ms);
  const key = `${periods.day}|${periods.week}`;
  if (missionCache.key !== key) {
    missionCache = {
      key,
      list: Object.freeze([
        ...dailyQuestsFor(periods.day).map((q) => missionFrom(q, periods.day, true)),
        ...weeklyQuestsFor(periods.week).map((q) => missionFrom(q, periods.week, false)),
      ]),
    };
  }
  return missionCache.list;
}
export const findPeriodicMission = (id, ms = Date.now()) => periodicMissions(ms).find((q) => q.id === id) || null;

// Réclamations (tenues par le serveur) de la période en cours.
export function normalizePeriodicClaims(raw, periods = periodicQuestPeriods()) {
  const list = Array.isArray(raw?.claimed) ? raw.claimed.map(String) : [];
  const claimed = [...new Set(list)].filter((id) => periodicQuestById(id)
    && (isDailyQuestId(id) ? raw.day === periods.day : raw.week === periods.week)
    && isCurrentPeriodicQuest(id, periods));
  return { day: periods.day, week: periods.week, claimed };
}
