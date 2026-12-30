// Serveur « tout illimité » (Ragnarok) : chaque stock reste à cette valeur.
// Serveur Node : ORBIT_INFINITE_CREDITS=1. Navigateur : serveur de la page.
import { currentGameServer } from "./SERVERS.js";

export const UNLIMITED_STOCK = 999_999_999_999;
export const UNLIMITED = typeof location === "undefined"
  ? globalThis.process?.env?.ORBIT_INFINITE_CREDITS === "1"
  : currentGameServer().unlimited === true;

// Ce qui est dépensé ou gagné entre deux enregistrements ne se voit pas.
const DISPLAY_FROM = 900_000_000_000;
export const isUnlimitedAmount = (n) => UNLIMITED && n >= DISPLAY_FROM;
