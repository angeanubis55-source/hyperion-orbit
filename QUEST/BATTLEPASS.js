"use strict";

// Passe de combat des events saisonniers (Halloween / Hiver Éternel) :
// objectifs à paliers, récompenses en clés. Pur (aucun DOM/Canvas/window) :
// le stockage vit dans account.user.battlepass = { eventId, progress, claimed }.
// La liste d'objectifs et l'id d'event suivent la saison en cours (hors
// event : la saison la plus proche, Hiver Éternel de novembre à janvier).

import { activeSeasonalEvent, parseHalloweenVariant } from "../NPC/NPC_HALLOWEEN.js";

export function battlepassSeason(now = new Date()) {
  const t = now instanceof Date ? now : new Date(now);
  try {
    const active = activeSeasonalEvent(t);
    if (active) return active;
  } catch {}
  const m = t.getUTCMonth();
  return m >= 10 || m === 0 ? "xmas" : "halloween";
}

// Id de l'event (change chaque année : progression remise à zéro).
export function battlepassEventId(now = new Date()) {
  const t = now instanceof Date ? now : new Date(now);
  const season = battlepassSeason(t);
  const y = t.getUTCFullYear();
  if (season === "xmas") return `xmas${t.getUTCMonth() === 0 ? y - 1 : y}`;
  return `hw${y}`;
}

const obj = (id, label, kind, match, amount, keys) => Object.freeze({
  id, label, kind, match: Object.freeze(Array.isArray(match) ? match : [match]), amount, keys,
});

// Halloween.
export const BATTLEPASS_OBJECTIVES = Object.freeze([
  obj("hw_kill_1", "Éliminer 25 Curcubitors", "kill", "npc_Curcubitor", 25, 1),
  obj("hw_kill_2", "Éliminer 100 Curcubitors", "kill", "npc_Curcubitor", 100, 2),
  obj("hw_kill_3", "Éliminer 250 Curcubitors", "kill", "npc_Curcubitor", 250, 3),
  obj("hw_kill_4", "Éliminer 500 Curcubitors", "kill", "npc_Curcubitor", 500, 5),
  obj("hw_kill_5", "Éliminer 1000 Curcubitors", "kill", "npc_Curcubitor", 1000, 8),
  obj("hw_kill_6", "Éliminer 2500 Curcubitors", "kill", "npc_Curcubitor", 2500, 12),
  obj("hw_kill_7", "Éliminer 10000 Curcubitors", "kill", "npc_Curcubitor", 10000, 20),
  obj("hw_boss_1", "Éliminer 1 Boss Curcubitor", "kill", "npc_Boss_Curcubitor", 1, 3),
  obj("hw_boss_2", "Éliminer 3 Boss Curcubitors", "kill", "npc_Boss_Curcubitor", 3, 8),
  obj("hw_boss_3", "Éliminer 9 Boss Curcubitors", "kill", "npc_Boss_Curcubitor", 9, 15),
  obj("hw_boss_4", "Éliminer 25 Boss Curcubitors", "kill", "npc_Boss_Curcubitor", 25, 25),
  obj("hw_boss_5", "Éliminer 50 Boss Curcubitors", "kill", "npc_Boss_Curcubitor", 50, 40),
  obj("hw_boss_6", "Éliminer 100 Boss Curcubitors", "kill", "npc_Boss_Curcubitor", 100, 60),
  obj("hw_boss_7", "Éliminer 250 Boss Curcubitors", "kill", "npc_Boss_Curcubitor", 250, 90),
  obj("hw_boss_8", "Éliminer 500 Boss Curcubitors", "kill", "npc_Boss_Curcubitor", 500, 120),
  obj("hw_candy_1", "Collecter 50 bonbons", "collect", "candy", 50, 2),
  obj("hw_candy_2", "Collecter 200 bonbons", "collect", "candy", 200, 5),
  obj("hw_candy_3", "Collecter 500 bonbons", "collect", "candy", 500, 10),
  obj("hw_candy_4", "Collecter 1500 bonbons", "collect", "candy", 1500, 20),
  obj("hw_candy_5", "Collecter 5000 bonbons", "collect", "candy", 5000, 30),
  obj("hw_candy_6", "Collecter 25000 bonbons", "collect", "candy", 25000, 45),
  obj("hw_candy_7", "Collecter 100000 bonbons", "collect", "candy", 100000, 60),
  obj("hw_gold_1", "Collecter 10 bonbons dorés", "collect", "candy_golden", 10, 3),
  obj("hw_gold_2", "Collecter 30 bonbons dorés", "collect", "candy_golden", 30, 8),
  obj("hw_gold_3", "Collecter 75 bonbons dorés", "collect", "candy_golden", 75, 15),
  obj("hw_gold_4", "Collecter 200 bonbons dorés", "collect", "candy_golden", 200, 25),
  obj("hw_gold_5", "Collecter 1000 bonbons dorés", "collect", "candy_golden", 1000, 35),
  obj("hw_gold_6", "Collecter 5000 bonbons dorés", "collect", "candy_golden", 5000, 50),
  obj("hw_gold_7", "Collecter 15000 bonbons dorés", "collect", "candy_golden", 15000, 70),
  obj("hw_gold_8", "Collecter 50000 bonbons dorés", "collect", "candy_golden", 50000, 90),
  obj("hw_pump_1", "Ramasser 10 Pumpkin Box", "collect", "Pumpkin_Box", 10, 2),
  obj("hw_pump_2", "Ramasser 50 Pumpkin Box", "collect", "Pumpkin_Box", 50, 6),
  obj("hw_pump_3", "Ramasser 150 Pumpkin Box", "collect", "Pumpkin_Box", 150, 12),
  obj("hw_pump_4", "Ramasser 500 Pumpkin Box", "collect", "Pumpkin_Box", 500, 20),
  obj("hw_pump_5", "Ramasser 1500 Pumpkin Box", "collect", "Pumpkin_Box", 1500, 35),
  obj("hw_cucu_1", "Ramasser 10 Box de Cucurbitors", "collect", ["Cucurbitor_Box", "Boss_Cucurbitor_Box"], 10, 2),
  obj("hw_cucu_2", "Ramasser 30 Box de Cucurbitors", "collect", ["Cucurbitor_Box", "Boss_Cucurbitor_Box"], 30, 5),
  obj("hw_cucu_3", "Ramasser 100 Box de Cucurbitors", "collect", ["Cucurbitor_Box", "Boss_Cucurbitor_Box"], 100, 12),
  obj("hw_cucu_4", "Ramasser 300 Box de Cucurbitors", "collect", ["Cucurbitor_Box", "Boss_Cucurbitor_Box"], 300, 20),
  obj("hw_cucu_5", "Ramasser 800 Box de Cucurbitors", "collect", ["Cucurbitor_Box", "Boss_Cucurbitor_Box"], 800, 30),
  obj("hw_cucu_6", "Ramasser 1500 Box de Cucurbitors", "collect", ["Cucurbitor_Box", "Boss_Cucurbitor_Box"], 1500, 45),
  obj("hw_dmg_1", "Infliger 1 000 000 de dégâts aux NPC", "dmg", "npc", 1000000, 3),
  obj("hw_dmg_2", "Infliger 10 000 000 de dégâts aux NPC", "dmg", "npc", 10000000, 6),
  obj("hw_dmg_3", "Infliger 100 000 000 de dégâts aux NPC", "dmg", "npc", 100000000, 12),
  obj("hw_dmg_4", "Infliger 500 000 000 de dégâts aux NPC", "dmg", "npc", 500000000, 25),
  obj("hw_dmg_5", "Infliger 1 000 000 000 de dégâts aux NPC", "dmg", "npc", 1000000000, 40),
  obj("hw_dmg_6", "Infliger 10 000 000 000 de dégâts aux NPC", "dmg", "npc", 10000000000, 60),
]);

// Hiver Éternel : pas de bonbons ; paliers plus durs en plus.
const XMAS_BOX = "Snowborn_Box";
const XMAS_CHEST = "Frostfather_Chest";
export const XMAS_BATTLEPASS_OBJECTIVES = Object.freeze([
  obj("xm_kill_1", "Éliminer 25 Snowborns", "kill", "npc_Snowborn", 25, 1),
  obj("xm_kill_2", "Éliminer 100 Snowborns", "kill", "npc_Snowborn", 100, 2),
  obj("xm_kill_3", "Éliminer 250 Snowborns", "kill", "npc_Snowborn", 250, 3),
  obj("xm_kill_4", "Éliminer 500 Snowborns", "kill", "npc_Snowborn", 500, 5),
  obj("xm_kill_5", "Éliminer 1000 Snowborns", "kill", "npc_Snowborn", 1000, 8),
  obj("xm_kill_6", "Éliminer 2500 Snowborns", "kill", "npc_Snowborn", 2500, 12),
  obj("xm_kill_7", "Éliminer 10000 Snowborns", "kill", "npc_Snowborn", 10000, 20),
  obj("xm_kill_8", "Éliminer 25000 Snowborns", "kill", "npc_Snowborn", 25000, 30),
  obj("xm_kill_9", "Éliminer 50000 Snowborns", "kill", "npc_Snowborn", 50000, 45),
  obj("xm_boss_1", "Éliminer 1 Frostfather", "kill", "npc_Boss_Frostfather", 1, 3),
  obj("xm_boss_2", "Éliminer 3 Frostfathers", "kill", "npc_Boss_Frostfather", 3, 8),
  obj("xm_boss_3", "Éliminer 9 Frostfathers", "kill", "npc_Boss_Frostfather", 9, 15),
  obj("xm_boss_4", "Éliminer 25 Frostfathers", "kill", "npc_Boss_Frostfather", 25, 25),
  obj("xm_boss_5", "Éliminer 50 Frostfathers", "kill", "npc_Boss_Frostfather", 50, 40),
  obj("xm_boss_6", "Éliminer 100 Frostfathers", "kill", "npc_Boss_Frostfather", 100, 60),
  obj("xm_boss_7", "Éliminer 250 Frostfathers", "kill", "npc_Boss_Frostfather", 250, 90),
  obj("xm_boss_8", "Éliminer 500 Frostfathers", "kill", "npc_Boss_Frostfather", 500, 120),
  obj("xm_boss_9", "Éliminer 1000 Frostfathers", "kill", "npc_Boss_Frostfather", 1000, 150),
  obj("xm_boss_10", "Éliminer 2500 Frostfathers", "kill", "npc_Boss_Frostfather", 2500, 200),
  obj("xm_x8_1", "Éliminer 10 Frostfathers sur les maps x-8", "kill", "npc_Boss_Frostfather_x8", 10, 20),
  obj("xm_x8_2", "Éliminer 50 Frostfathers sur les maps x-8", "kill", "npc_Boss_Frostfather_x8", 50, 50),
  obj("xm_x8_3", "Éliminer 200 Frostfathers sur les maps x-8", "kill", "npc_Boss_Frostfather_x8", 200, 100),
  obj("xm_box_1", "Ramasser 10 Box de Snowborn", "collect", XMAS_BOX, 10, 2),
  obj("xm_box_2", "Ramasser 50 Box de Snowborn", "collect", XMAS_BOX, 50, 6),
  obj("xm_box_3", "Ramasser 150 Box de Snowborn", "collect", XMAS_BOX, 150, 12),
  obj("xm_box_4", "Ramasser 500 Box de Snowborn", "collect", XMAS_BOX, 500, 20),
  obj("xm_box_5", "Ramasser 1500 Box de Snowborn", "collect", XMAS_BOX, 1500, 35),
  obj("xm_box_6", "Ramasser 5000 Box de Snowborn", "collect", XMAS_BOX, 5000, 50),
  obj("xm_box_7", "Ramasser 15000 Box de Snowborn", "collect", XMAS_BOX, 15000, 75),
  obj("xm_chest_1", "Ramasser 5 Coffres de Frostfather", "collect", XMAS_CHEST, 5, 5),
  obj("xm_chest_2", "Ramasser 25 Coffres de Frostfather", "collect", XMAS_CHEST, 25, 15),
  obj("xm_chest_3", "Ramasser 100 Coffres de Frostfather", "collect", XMAS_CHEST, 100, 35),
  obj("xm_chest_4", "Ramasser 300 Coffres de Frostfather", "collect", XMAS_CHEST, 300, 60),
  obj("xm_chest_5", "Ramasser 1000 Coffres de Frostfather", "collect", XMAS_CHEST, 1000, 100),
  obj("xm_dmg_1", "Infliger 1 000 000 de dégâts aux NPC", "dmg", "npc", 1000000, 3),
  obj("xm_dmg_2", "Infliger 10 000 000 de dégâts aux NPC", "dmg", "npc", 10000000, 6),
  obj("xm_dmg_3", "Infliger 100 000 000 de dégâts aux NPC", "dmg", "npc", 100000000, 12),
  obj("xm_dmg_4", "Infliger 500 000 000 de dégâts aux NPC", "dmg", "npc", 500000000, 25),
  obj("xm_dmg_5", "Infliger 1 000 000 000 de dégâts aux NPC", "dmg", "npc", 1000000000, 40),
  obj("xm_dmg_6", "Infliger 10 000 000 000 de dégâts aux NPC", "dmg", "npc", 10000000000, 60),
  obj("xm_dmg_7", "Infliger 50 000 000 000 de dégâts aux NPC", "dmg", "npc", 50000000000, 80),
  obj("xm_dmg_8", "Infliger 100 000 000 000 de dégâts aux NPC", "dmg", "npc", 100000000000, 100),
]);

// Objectifs de la saison en cours.
export function battlepassObjectives(now = new Date()) {
  return battlepassSeason(now) === "xmas" ? XMAS_BATTLEPASS_OBJECTIVES : BATTLEPASS_OBJECTIVES;
}

export function getBattlepassObjective(objId) {
  const id = String(objId || "");
  return BATTLEPASS_OBJECTIVES.find((o) => o.id === id) || XMAS_BATTLEPASS_OBJECTIVES.find((o) => o.id === id) || null;
}

export function normalizeBattlepassState(raw) {
  const obj = raw && typeof raw === "object" ? raw : {};
  const eventId = battlepassEventId();
  const objectives = battlepassObjectives();
  const inSeason = new Set(objectives.map((o) => o.id));
  const fresh = () => {
    const progress = {};
    for (const def of objectives) progress[def.id] = 0;
    return { eventId, progress, claimed: [] };
  };
  // Nouvel event : on repart de zéro.
  if (obj.eventId != null && obj.eventId !== eventId) return fresh();
  if (!obj.progress || typeof obj.progress !== "object") return fresh();
  const progress = {};
  for (const def of objectives) {
    progress[def.id] = Math.max(0, Math.min(def.amount, Math.floor(Number(obj.progress[def.id]) || 0)));
  }
  const claimed = Array.isArray(obj.claimed)
    ? obj.claimed.map(String).filter((id) => inSeason.has(id))
    : [];
  return { eventId, progress, claimed };
}

export function mergeBattlepassProgress(local, persisted) {
  const a = normalizeBattlepassState(local), b = normalizeBattlepassState(persisted);
  const progress = {};
  for (const def of battlepassObjectives()) progress[def.id] = Math.max(a.progress[def.id] || 0, b.progress[def.id] || 0);
  return { eventId: a.eventId, progress, claimed: [...new Set([...a.claimed, ...b.claimed])] };
}

// Types alimentés par un événement (kind, type) : les variantes d'event
// comptent aussi pour leur générique (toutes maps, tous niveaux) ; un
// Frostfather des maps x-8 compte en plus pour son objectif dédié.
export function battlepassFeedTypes(kind, type) {
  const out = [String(type)];
  if (kind === "kill") {
    const v = parseHalloweenVariant(type);
    if (v?.season === "xmas") {
      out.push(v.role === "boss" ? "npc_Boss_Frostfather" : "npc_Snowborn");
      if (v.role === "boss" && v.level === 8) out.push("npc_Boss_Frostfather_x8");
    } else if (v) {
      out.push(v.role === "boss" ? "npc_Boss_Curcubitor" : "npc_Curcubitor");
    }
  }
  return out;
}

// Retourne { advanced, completed } (ids). L'état passé est muté (puis sauvé).
export function recordBattlepassProgress(state, kind, type, amount = 1) {
  const st = normalizeBattlepassState(state);
  Object.assign(state, { eventId: st.eventId, progress: { ...st.progress }, claimed: [...st.claimed] });
  const advanced = [];
  const completed = [];
  const qty = Math.max(0, Number(amount) || 0);
  if (!(qty > 0)) return { advanced, completed };
  const fed = battlepassFeedTypes(kind, type);
  for (const def of battlepassObjectives()) {
    if (def.kind !== kind) continue;
    if (!def.match.some((m) => fed.includes(String(m)))) continue;
    const before = Number(state.progress[def.id] || 0);
    if (before >= def.amount) continue;
    state.progress[def.id] = Math.min(def.amount, before + qty);
    advanced.push(def.id);
    if (state.progress[def.id] >= def.amount) completed.push(def.id);
  }
  return { advanced, completed };
}

export function isBattlepassComplete(state, objId) {
  const def = getBattlepassObjective(objId);
  if (!def) return false;
  const st = normalizeBattlepassState(state);
  return Number(st.progress[def.id] || 0) >= def.amount;
}
