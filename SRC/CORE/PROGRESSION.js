"use strict";

import { clamp } from "./COLLISION.js";

export function getLevelInfo(experience) {
  const exp = Math.max(0, Number(experience || 0));
  const level = exp < 10000 ? 1 : Math.floor(Math.log2(exp / 10000)) + 2;
  const currentRequirement = level === 1 ? 0 : 10000 * 2 ** (level - 2);
  const nextRequirement = 10000 * 2 ** (level - 1);
  const progress = nextRequirement > currentRequirement
    ? Math.floor((exp - currentRequirement) / (nextRequirement - currentRequirement) * 100)
    : 100;
  return {
    level,
    pct: clamp(progress, 0, 100),
    curReq: currentRequirement,
    nextReq: nextRequirement,
    current: exp - currentRequirement,
    required: nextRequirement - currentRequirement,
  };
}

export function getNpcExperienceReward(npc, definition = {}) {
  return Math.max(0, Math.floor(Number(npc?.exp ?? definition.exp ?? npc?.value ?? definition.value ?? 0)));
}

const BASE_NPC_HONOR = {
  Streuner: 2, Lordakia: 4, Saimon: 8, Mordon: 16, Devolarium: 32,
  Sibelonit: 16, Sibelon: 64, Lordakium: 128, Kristallin: 32,
  Kristallon: 256, Protegit: 32, Cubikon: 4096, StreuneR8: 16,
  Interceptor: 24, Barracuda: 56, Saboteur: 72, Annihilator: 128,
};

export function getNpcHonorReward(npc, definition = {}) {
  const explicitHonor = npc?.honor ?? definition.honor;
  if (explicitHonor != null) return Math.max(0, Math.floor(Number(explicitHonor) || 0));
  const credits = Math.max(0, Number(npc?.value ?? definition.value ?? 0));
  const rawType = String(npc?.type || definition.type || "").replace(/^npc_/, "");
  let type = rawType;
  let multiplier = 1;
  if (type.startsWith("Boss_")) { type = type.slice(5); multiplier *= 4; }
  if (type.startsWith("Uber_")) { type = type.slice(5); multiplier *= 8; }
  if (type.endsWith("_beta")) { type = type.slice(0, -5); multiplier *= 2; }
  if (type.endsWith("_gamma")) { type = type.slice(0, -6); multiplier *= 3; }
  if (type.endsWith("_delta")) { type = type.slice(0, -6); multiplier *= 3; }
  if (type.endsWith("_epsilon")) type = type.slice(0, -8);
  if (type.endsWith("_zeta")) type = type.slice(0, -5);
  if (type.endsWith("_kappa")) type = type.slice(0, -6);
  if (type.endsWith("_lambda")) type = type.slice(0, -7);
  if (type.endsWith("_omicron")) type = type.slice(0, -8);
  if (type.endsWith("_alpha")) type = type.slice(0, -6);
  const known = BASE_NPC_HONOR[type];
  return Math.max(0, Math.floor(known == null ? credits * 0.1 : known * multiplier));
}

export function getQuestExperienceReward(quest) {
  const reward = quest?.reward || {};
  return Math.max(0, Math.floor(Number(reward.exp ?? Number(reward.credits || 0) * 0.1)));
}

export function getQuestHonorReward(quest) {
  const reward = quest?.reward || {};
  return Math.max(0, Math.floor(Number(reward.honor ?? Number(reward.credits || 0) * 0.01)));
}

export function grantExperience(stats, amount) {
  const target = stats || {};
  const beforeExp = Math.max(0, Number(target.exp || 0));
  const gained = Math.max(0, Math.floor(Number(amount || 0)));
  const before = getLevelInfo(beforeExp);
  target.exp = beforeExp + gained;
  const after = getLevelInfo(target.exp);
  return { gained, before, after, leveledUp: after.level > before.level };
}

// 40 grades (images ASSETS/RANKS/1..40), chaque palier = double du précédent.
export const PILOT_RANKS = [
  { id: "basic_space_pilot", name: "Pilote spatial de base", points: 0, image: "1.png" },
  { id: "basic_space_pilot_veteran", name: "Pilote spatial de base confirmé", points: 1_000, image: "2.png" },
  { id: "space_pilot", name: "Pilote spatial", points: 2_000, image: "3.png" },
  { id: "space_pilot_veteran", name: "Pilote spatial confirmé", points: 4_000, image: "4.png" },
  { id: "chief_space_pilot", name: "Pilote spatial en chef", points: 8_000, image: "5.png" },
  { id: "chief_space_pilot_veteran", name: "Pilote spatial en chef confirmé", points: 16_000, image: "6.png" },
  { id: "elite_space_pilot", name: "Pilote spatial d'élite", points: 32_000, image: "7.png" },
  { id: "elite_space_pilot_veteran", name: "Pilote spatial d'élite confirmé", points: 64_000, image: "8.png" },
  { id: "basic_sergeant", name: "Sergent de base", points: 128_000, image: "9.png" },
  { id: "basic_sergeant_veteran", name: "Sergent de base confirmé", points: 256_000, image: "10.png" },
  { id: "sergeant", name: "Sergent", points: 512_000, image: "11.png" },
  { id: "sergeant_veteran", name: "Sergent confirmé", points: 1_024_000, image: "12.png" },
  { id: "chief_sergeant", name: "Sergent-chef", points: 2_048_000, image: "13.png" },
  { id: "chief_sergeant_veteran", name: "Sergent-chef confirmé", points: 4_096_000, image: "14.png" },
  { id: "elite_sergeant", name: "Sergent d'élite", points: 8_192_000, image: "15.png" },
  { id: "elite_sergeant_veteran", name: "Sergent d'élite confirmé", points: 16_384_000, image: "16.png" },
  { id: "basic_lieutenant", name: "Lieutenant de base", points: 32_768_000, image: "17.png" },
  { id: "basic_lieutenant_veteran", name: "Lieutenant de base confirmé", points: 65_536_000, image: "18.png" },
  { id: "lieutenant", name: "Lieutenant", points: 131_072_000, image: "19.png" },
  { id: "lieutenant_veteran", name: "Lieutenant confirmé", points: 262_144_000, image: "20.png" },
  { id: "chief_lieutenant", name: "Lieutenant-chef", points: 524_288_000, image: "21.png" },
  { id: "chief_lieutenant_veteran", name: "Lieutenant-chef confirmé", points: 1_048_576_000, image: "22.png" },
  { id: "elite_lieutenant", name: "Lieutenant d'élite", points: 2_097_152_000, image: "23.png" },
  { id: "elite_lieutenant_veteran", name: "Lieutenant d'élite confirmé", points: 4_194_304_000, image: "24.png" },
  { id: "basic_captain", name: "Capitaine de base", points: 8_388_608_000, image: "25.png" },
  { id: "basic_captain_veteran", name: "Capitaine de base confirmé", points: 16_777_216_000, image: "26.png" },
  { id: "captain", name: "Capitaine", points: 33_554_432_000, image: "27.png" },
  { id: "captain_veteran", name: "Capitaine confirmé", points: 67_108_864_000, image: "28.png" },
  { id: "chief_captain", name: "Capitaine-chef", points: 134_217_728_000, image: "29.png" },
  { id: "chief_captain_veteran", name: "Capitaine-chef confirmé", points: 268_435_456_000, image: "30.png" },
  { id: "elite_captain", name: "Capitaine d'élite", points: 536_870_912_000, image: "31.png" },
  { id: "elite_captain_veteran", name: "Capitaine d'élite confirmé", points: 1_073_741_824_000, image: "32.png" },
  { id: "major", name: "Major", points: 2_147_483_648_000, image: "33.png" },
  { id: "lieutenant_colonel", name: "Lieutenant-colonel", points: 4_294_967_296_000, image: "34.png" },
  { id: "colonel", name: "Colonel", points: 8_589_934_592_000, image: "35.png" },
  { id: "chief_colonel", name: "Colonel-chef", points: 17_179_869_184_000, image: "36.png" },
  { id: "brigadier_general", name: "Général de brigade", points: 34_359_738_368_000, image: "37.png" },
  { id: "division_general", name: "Général de division", points: 68_719_476_736_000, image: "38.png" },
  { id: "corps_general", name: "Général de corps d'armée", points: 137_438_953_472_000, image: "39.png" },
  { id: "chief_general", name: "Chef général suprême", points: 274_877_906_944_000, image: "40.png" },
];

export const OUTLAW_RANK = { id: "outlaw", name: "Paria", points: 0, image: "0.png", special: true };
export const ADMIN_RANK = { id: "admin", name: "Administrateur", points: Number.MAX_SAFE_INTEGER, image: "admin.png", special: true };

export function getRankInfo(rankPoints, honor = 0) {
  const points = Math.max(0, Math.floor(Number(rankPoints || 0)));
  if (Number(honor || 0) < 0) return rankResult(OUTLAW_RANK, -1, points, PILOT_RANKS[0]);
  if (points >= ADMIN_RANK.points) return rankResult(ADMIN_RANK, PILOT_RANKS.length, points, null);
  let index = 0;
  for (let i = 1; i < PILOT_RANKS.length; i++) {
    if (points < PILOT_RANKS[i].points) break;
    index = i;
  }
  const rank = PILOT_RANKS[index];
  const next = PILOT_RANKS[index + 1] || null;
  return rankResult(rank, index, points, next);
}

function rankResult(rank, index, points, next) {
  return {
    index,
    id: rank.id,
    name: rank.name,
    image: rank.image,
    imagePath: `ASSETS/RANKS/${rank.image.replace(/^[^.]+/, name => name.toUpperCase())}`,
    points,
    next,
    maxRank: !next,
    special: !!rank.special,
  };
}

export function grantHonor(stats, amount) {
  const target = stats || {};
  const gained = Math.max(0, Math.floor(Number(amount || 0)));
  target.honor = Number(target.honor || 0) + gained;
  return { gained, total: target.honor };
}

export function calculateRankPoints(stats) {
  const experience = Math.max(0, Number(stats?.exp || 0));
  const honor = Math.max(0, Number(stats?.honor || 0));
  return Math.floor(experience / 100000 + honor / 100);
}
