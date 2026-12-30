// Ragnarok : remet tous les stocks d'un compte au maximum. Appelé à chaque
// lecture et écriture du compte (ACCOUNT_SERVER.js). L'équipement (lasers,
// générateurs, vaisseaux, modules…) n'est pas un stock : il s'achète.
import { ROCKET_TYPES } from "../COMBAT/ROCKET_TYPES.js";
import { PET_FUEL_MAX } from "../PET/PET_TYPES.js";
import { BOOSTERS, normalizeBoostersState } from "../SRC/DATA/BOOSTERS.js";
import { BOOTY_KEY_IDS } from "../SRC/DATA/BOOTY.js";
import { EXTRA_KEYS } from "../SRC/DATA/EXTRAS.js";
import { MINE_TYPES } from "../SRC/DATA/MINES.js";
import { normalizePilotSkills } from "../SRC/DATA/PILOT_SKILLS.js";
import { RESOURCE_TYPES, UPGRADE_STOCK_MAX } from "../SRC/DATA/RESOURCES.js";
import { SKYLAB_RESOURCE_IDS } from "../SRC/DATA/SKYLAB.js";
import { TECH_TYPES } from "../SRC/DATA/TECHS.js";
import { UNLIMITED, UNLIMITED_STOCK } from "../SRC/DATA/UNLIMITED.js";
import { isHalloweenEventActive } from "../NPC/NPC_HALLOWEEN.js";

const AMMO = ["x2", "x3", "x4", "x6", "sab", "rcb", "cbo", "job", "rb", "pib", "idb", "vb", "emaa", "sbl", "abl", "tent", "ice", "xbl"];
const ROCKETS = Object.keys(ROCKET_TYPES);
const MINES = Object.keys(MINE_TYPES);
const TECHS = Object.keys(TECH_TYPES);
const BOOSTER_IDS = BOOSTERS.map((b) => b.id);
// Les clés du passe sont effacées hors event (clearExpiredBattlepass).
const RESOURCES = Object.keys(RESOURCE_TYPES).filter((id) => id !== "battlepass_key");
const TICKETS = ["ticket_module_roll", "ticket_module_reroll"];

const isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function fill(owner, field, ids) {
  if (!isObject(owner[field])) owner[field] = {};
  for (const id of ids) owner[field][id] = UNLIMITED_STOCK;
}

export function fillUnlimitedStocks(data) {
  if (!UNLIMITED || !isObject(data)) return data;
  data.credits = UNLIMITED_STOCK;
  fill(data, "ammo", AMMO);
  fill(data, "rockets", ROCKETS);
  fill(data, "mines", MINES);
  fill(data, "extras", EXTRA_KEYS);
  fill(data, "techs", TECHS);
  fill(data, "bootyKeys", BOOTY_KEY_IDS);
  fill(data, "galaxyGates", ["energy"]);
  if (!isObject(data.inventory)) data.inventory = {};
  fill(data.inventory, "resources", RESOURCES);
  if (isHalloweenEventActive()) data.inventory.resources.battlepass_key = UNLIMITED_STOCK;
  fill(data.inventory, "counts", TICKETS);
  if (!isObject(data.boosters)) data.boosters = normalizeBoostersState(null);
  fill(data.boosters, "stock", BOOSTER_IDS);
  if (!isObject(data.pilotSkills)) data.pilotSkills = normalizePilotSkills(null);
  data.pilotSkills.disks = UNLIMITED_STOCK;
  // Créés par le jeu avec leurs autres champs : seulement s'ils existent.
  if (isObject(data.skylab)) fill(data.skylab, "stock", SKYLAB_RESOURCE_IDS);
  if (data.pet?.owned === true) data.pet.fuel = data.pet.fuelMax = PET_FUEL_MAX;
  for (const slot of Object.values(isObject(data.upgrades) ? data.upgrades : {})) {
    if (isObject(slot) && slot.ore) slot.stock = UPGRADE_STOCK_MAX;
  }
  return data;
}
