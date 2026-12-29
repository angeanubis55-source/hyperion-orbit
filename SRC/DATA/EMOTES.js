"use strict";

// SRC/DATA/EMOTES.js — Emotes et sprays (barre d'action, gratuits et illimités).
// Images officielles (SWF emotes / spray) :
//   ASSETS/EMOTES/<id>.png   50×50, affichée au-dessus du vaisseau
//   ASSETS/SPRAYS/<id>.png   400×250, hologramme posé au sol
// Partagé jeu + serveur : le serveur vérifie l'identifiant et la recharge.

export const EMOTE_DURATION_MS = 3000;
export const EMOTE_COOLDOWN_MS = 5000;
export const SPRAY_DURATION_MS = 7000;
export const SPRAY_COOLDOWN_MS = 30000;

const EMOTES = [
  ["alien-smile", "Sourire"],
  ["alien-laughcry", "Mort de rire"],
  ["alien-wink", "Clin d'œil"],
  ["alien-cool", "Cool"],
  ["alien-smirk", "Sourire en coin"],
  ["alien-starryeyes", "Yeux étoilés"],
  ["alien-flyingkiss", "Bisou"],
  ["alien-cheers", "Santé !"],
  ["alien-party", "La fête"],
  ["alien-roger", "Bien reçu"],
  ["alien-sorry", "Désolé"],
  ["alien-cry", "En pleurs"],
  ["alien-angry", "En colère"],
  ["alien-horror", "Effrayé"],
  ["alien-dizzy", "Étourdi"],
  ["alien-sick", "Malade"],
  ["alien-sleepy", "Fatigué"],
  ["alien-mask-up", "Masqué"],
  ["injection", "Piqûre"],
  ["bunny-cool", "Lapin cool"],
  ["bunny-stare", "Lapin insistant"],
  ["bunny-confused", "Lapin perdu"],
  ["bunny-sad", "Lapin triste"],
  ["bunny-sleepy", "Lapin fatigué"],
  ["pumpkin-smile", "Citrouille souriante"],
  ["pumpkin-alien", "Citrouille alien"],
  ["like-turkey", "Dinde contente"],
  ["eat-turkey", "Dinde à table"],
  ["snowman-brr", "Bonhomme de neige gelé"],
  ["snowman-rolleyes", "Bonhomme de neige agacé"],
  ["snowman-thinking", "Bonhomme de neige pensif"],
];

const SPRAYS = [
  ["like", "J'aime"],
  ["heart", "Amour", "hearts"],
  ["heartbreak", "Cœur brisé"],
  ["peace", "Paix"],
  ["hand", "Main"],
  ["hand-shake", "Poignée de main"],
  ["fist-bump", "Poing contre poing"],
  ["strong", "Force"],
  ["crown", "Couronne"],
  ["celebrate", "Célébration"],
  ["question", "Question"],
  ["watchingyou", "Je te surveille"],
  ["shoot", "Feu !"],
  ["cross", "Croix"],
  ["ko", "K.-O."],
  ["skull", "Crâne"],
  ["biohazard", "Danger biologique"],
  ["healing", "Soin"],
  ["wash-hands", "Lave-toi les mains"],
  ["batman", "Chauve-souris"],
  ["turkeydinner", "Repas de fête"],
  ["snowflake", "Flocon"],
  ["frozen-hand", "Main gelée"],
  ["yeti", "Yéti"],
  ["easter-eggs", "Œufs de Pâques"],
  ["eggle", "Œuf"],
  ["eggtopia", "Eggtopia"],
  ["space-bunny", "Lapin de l'espace"],
];

const build = (list, kind, folder) => Object.freeze(Object.fromEntries(list.map(([id, name, iconId = id]) => [id, Object.freeze({
  id,
  name,
  image: `ASSETS/${folder}/${id}.png`,
  icon: `ASSETS/CONTROL_MENU/ammunition_specialammo_${kind}_${iconId}.png`,
})])));

export const EMOTE_TYPES = build(EMOTES, "emote", "EMOTES");
export const SPRAY_TYPES = build(SPRAYS, "spray", "SPRAYS");

export function getEmoteType(id) {
  const key = String(id || "");
  return Object.hasOwn(EMOTE_TYPES, key) ? EMOTE_TYPES[key] : null;
}
export function getSprayType(id) {
  const key = String(id || "");
  return Object.hasOwn(SPRAY_TYPES, key) ? SPRAY_TYPES[key] : null;
}
