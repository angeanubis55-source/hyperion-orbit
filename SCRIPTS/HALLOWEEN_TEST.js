import test from "node:test";
import { bootyBoxActiveToday, BOOTY_KEY_TYPES } from "../SRC/DATA/BOOTY.js";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { isHalloweenEventActive, halloweenEventEnd, halloweenCountdown,
  isHalloweenVariantType, halloweenRoleOf, isHalloweenSeasonActive } from "../NPC/NPC_HALLOWEEN.js";
import { COLLECTABLE_TYPES } from "../SRC/DATA/COLLECTABLES.js";
import { ZoneNpcSim } from "./NPC_ROOM.js";
import { NPC_TYPES } from "../NPC/NPC_TYPES.js";
import { resolveNpcReward } from "../NPC/NPC_BALANCE.js";

for (const [role, caps] of Object.entries({
  normal: [
    [3, 20000, 15000, 300, 2500, 2000, 12],
    [4, 32000, 24000, 600, 4001, 3200, 20],
    [5, 94000, 70500, 1200, 10751, 8600, 52],
    [6, 180000, 135000, 3100, 22001, 17601, 106],
    [7, 270000, 202500, 4300, 33251, 26601, 160],
    [8, 360000, 270000, 5700, 45000, 36000, 216],
  ],
  boss: [
    [3, 400000, 300000, 4000, 409600, 51200, 156],
    [4, 640000, 480000, 10000, 655361, 81920, 250],
    [5, 1880000, 1410000, 20000, 1761281, 220160, 672],
    [6, 3600000, 2700000, 40000, 3604461, 335600, 1246],
    [7, 5400000, 4050000, 55000, 4447681, 507200, 1884],
    [8, 7200000, 5400000, 80000, 7400000, 922000, 2864],
  ],
})) {
test(`Curcubitor ${role} : caps du wiki et crédits x1.5 sur les 18 cartes, client et serveur`, () => {
  const prefix = role === "boss" ? "npc_Boss_Curcubitor" : "npc_Curcubitor";
  for (const firm of [1, 2, 3]) {
    assert.equal(NPC_TYPES[`${prefix}_${firm}_2`], undefined);
    assert.equal(resolveNpcReward(`${prefix}_${firm}_2`), null);
    for (const [level, hp, shield, damage, credits, exp, honor] of caps) {
      const type = `${prefix}_${firm}_${level}`, cfg = NPC_TYPES[type];
      const boostedCredits = Math.round(credits * 1.5);
      assert.deepEqual([cfg.hp, cfg.shield, cfg.bulletDmg, cfg.value, cfg.exp, cfg.honor],
        [hp, shield, damage, boostedCredits, exp, honor], type);
      assert.deepEqual(resolveNpcReward(type), { credits: boostedCredits, exp, honor });
      const camp = { id: 1, type, fixed: true, x: 5000, y: 3500 };
      const sim = new ZoneNpcSim(`${firm}-${level}`, { w: 11000, h: 7000 }, [camp]);
      assert.equal(sim.spawnFor(camp, Date.now()), true);
      const npc = [...sim.entries.values()][0];
      assert.deepEqual([npc.hp, npc.hpMax, npc.sh, npc.shMax, npc.bulletDmg], [hp, hp, shield, shield, damage]);
    }
  }
});
}

const beforeStart = Date.parse("2026-10-16T21:58:59Z");
const start = Date.parse("2026-10-16T21:59:00Z"); // 23h59 à Paris (UTC+2).
const end = Date.parse("2026-11-01T22:59:59Z"); // 23h59 à Paris (UTC+1).

test("Halloween : bornes en heure de Paris et fin après le changement d'heure", () => {
  assert.equal(isHalloweenEventActive(beforeStart), false);
  assert.equal(isHalloweenEventActive(start), true);
  assert.equal(isHalloweenEventActive("2026-10-16T20:54:27Z"), false, "22h54 : pas encore commencé");
  assert.equal(isHalloweenEventActive("2026-10-25T01:30:00Z"), true);
  assert.equal(isHalloweenEventActive(end), true);
  assert.equal(isHalloweenEventActive(end + 1), false);
  assert.equal(halloweenEventEnd(start).getTime(), end);
  const countdown = halloweenCountdown(end - 3600000);
  assert.equal(countdown.active, true);
  assert.equal(countdown.hours, 1);
  assert.equal(countdown.endsAt, end);
  assert.equal(halloweenCountdown(end + 1000).seconds, 0);
});

test("Halloween : calendrier annuel, dates invalides et cache entre années", () => {
  for (const year of [2026, 2027, 2026]) {
    assert.equal(isHalloweenEventActive(`${year}-10-16T21:59:00Z`), true);
    assert.equal(halloweenEventEnd(`${year}-10-16T21:59:00Z`).toISOString(), `${year}-11-01T22:59:59.000Z`);
  }
  assert.equal(halloweenEventEnd("2026-12-31T23:30:00Z").getUTCFullYear(), 2027);
  assert.equal(isHalloweenEventActive("invalide"), false);
  assert.equal(halloweenEventEnd(new Date(NaN)), null);
  assert.equal(halloweenCountdown(NaN).endsAt, 0);
});

for (const timezone of ["UTC", "Europe/Paris", "America/New_York"]) {
  test(`Halloween : même activation et même compte à rebours avec TZ=${timezone}`, () => {
    const moduleUrl = new URL("../NPC/NPC_HALLOWEEN.js", import.meta.url).href;
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", `
      import { isHalloweenEventActive, halloweenEventEnd } from ${JSON.stringify(moduleUrl)};
      console.log(JSON.stringify({
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        before: isHalloweenEventActive(${beforeStart}),
        active: isHalloweenEventActive(${start}),
        end: halloweenEventEnd(${start}).getTime(),
        after: isHalloweenEventActive(${end + 1}),
      }));
    `], { env: { ...process.env, TZ: timezone }, encoding: "utf8", windowsHide: true });
    const result = JSON.parse(output);
    assert.equal(result.timezone, timezone);
    assert.equal(result.before, false);
    assert.equal(result.active, true);
    assert.equal(result.end, end);
    assert.equal(result.after, false);
  });
}

test("serveur : apparition en direct, 50 kills, trois boss, retour aux normaux et fin", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeStart });
  const sim = await ZoneNpcSim.create("1-3");
  assert.ok(sim);
  sim.tick(.1);
  const live = role => [...sim.entries.values()].filter(e => e.hp > 0
    && isHalloweenVariantType(e.type) && halloweenRoleOf(e.type) === role);
  assert.equal(live("normal").length, 0);
  t.mock.timers.setTime(start + 5000);
  sim.tick(.1);
  assert.equal(live("normal").length, 16);
  assert.equal(live("boss").length, 0);
  function kill(entry) {
    sim.players.set("u_halloween-test", { x: entry.x, y: entry.y, dead: false });
    sim.applyHit("u_halloween-test", { uid: entry.uid, dmg: 100000000, variance: 0, critChance: 0 });
    assert.equal(entry.hp, 0);
    sim.players.clear();
    sim.tick(.1);
  }
  for (let i = 0; i < 50; i++) kill(live("normal")[0]);
  assert.equal(sim.halloween.phase, "boss");
  assert.equal(live("normal").length, 0);
  assert.equal(live("boss").length, 3);
  kill(live("boss")[0]);
  assert.equal(live("boss").length, 2, "un boss tué ne réapparaît pas dans le même cycle");
  kill(live("boss")[0]);
  kill(live("boss")[0]);
  assert.equal(sim.halloween.phase, "normal");
  assert.equal(live("normal").length, 16);
  assert.equal(live("boss").length, 0);
  t.mock.timers.setTime(end + 1000);
  sim.tick(.1);
  assert.equal(live("normal").length, 0);
  assert.equal(live("boss").length, 0);
});

test("serveur : 50 Pumpkin Box à l'ouverture et en direct, exclusions et fin respectées", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: beforeStart });
  const source = readFileSync(new URL("./MULTI_SERVER.js", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const functionSource = name => {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    const end = source.indexOf("\n}", start);
    assert.ok(end > start, name);
    return source.slice(start, end + 2);
  };
  const intervals = [];
  const context = vm.createContext({ Map, COLLECTABLE_TYPES, bootyBoxActiveToday, BOOTY_KEY_TYPES, isThanksgivingActive: () => false, isHalloweenEventActive, isHalloweenSeasonActive, isWinterEventActive: () => false,
    boxRooms: new Map(), boxRoomLoads: new Map(), boxRespawns: new Map(), rooms: new Map(), npcSims: new Map(),
    ensureNpcSim: async () => null, randomBoxPosition: () => ({ x: 500, y: 500 }),
    setInterval: fn => intervals.push(fn),
  });
  vm.runInContext(functionSource("mapOfKey") + "\n" + functionSource("collectableEventOn") + "\n" + functionSource("collectableAllowedOnMap") + "\n" + functionSource("ensureBoxRoom"), context);
  const intervalStart = source.indexOf("// Box d'event : apparition / disparition en direct");
  const intervalEnd = source.indexOf("}, 5000);", intervalStart);
  assert.ok(intervalStart >= 0 && intervalEnd > intervalStart);
  vm.runInContext(source.slice(intervalStart, intervalEnd + "}, 5000);".length), context);
  const pumpkins = boxes => [...boxes.values()].filter(b => b.type === "Pumpkin_Box");
  const boxes = await context.ensureBoxRoom("1-3");
  assert.equal(pumpkins(boxes).length, 0);
  t.mock.timers.setTime(start);
  intervals[0]();
  assert.equal(pumpkins(boxes).length, 50, "room déjà ouverte avant l'event");
  intervals[0]();
  assert.equal(pumpkins(boxes).length, 50, "aucun doublon");
  assert.equal(pumpkins(await context.ensureBoxRoom("2-4")).length, 50, "nouvelle room pendant l'event");
  assert.equal(pumpkins(await context.ensureBoxRoom("1-bl")).length, 0);
  t.mock.timers.setTime(end + 1000);
  intervals[0]();
  assert.equal(pumpkins(boxes).length, 0);
});
