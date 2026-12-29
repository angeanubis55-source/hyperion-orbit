// SRC/CORE/AUCTION_NET.js — Enchères PARTAGÉES (comme le tchat).
// Le serveur (SCRIPTS/AUCTION_ROOM.js) débite les mises, rembourse les
// joueurs dépassés et livre les lots : ce module ne fait qu'afficher son
// état et lui envoyer les mises. Il ne touche jamais au compte.
// Sans synchronisation serveur, les enchères restent indisponibles.

import { drainNetAuctionInbox, netIsAuthed, netMyId } from "./NETPLAY.js";
import { apiAuctionBid, refreshNetUser } from "./ACCOUNT_NET.js";
import { AUCTION_DURATION_MS, auctionMinNextBid, ownsAuctionLot } from "../DATA/AUCTION.js";
import { findCatalogItem } from "./CATALOG.js";

let active = false;
let cycle = 0;
let dirty = false;
let lots = []; // lots de l'heure, tels que le serveur les envoie
let sold = []; // lots vendus des dernières heures, du plus ancien au plus récent
const SEEN_KEY = "orbit_auction_seen_v1"; // dernière heure dont les gains ont été annoncés

export function isSharedAuction() {
  // Les enchères sont exclusivement serveur, même avant le premier sync.
  return true;
}

export function auctionNetDirty() {
  return dirty === true;
}

export function clearAuctionNetDirty() {
  dirty = false;
}

function meId() {
  try {
    return String(netMyId() || "");
  } catch {
    return "";
  }
}

const isMine = (lot, me = meId()) => me !== "" && Number(lot?.topBid) > 0 && String(lot.topBidderId || "") === me;

// Lots de l'heure pour la fenêtre : topBidder "you" et myBid = ma mise en tête.
export function getAuctionLots() {
  const me = meId();
  return lots.map((lot) => ({
    ...lot,
    id: `net_${cycle}_${lot.key}`,
    topBidder: isMine(lot, me) ? "you" : String(lot.topBidder || ""),
    myBid: isMine(lot, me) ? lot.topBid : 0,
  }));
}

// Onglet « Dernières enchères » : ventes de tous les joueurs, la plus récente
// d'abord. mine : "won" (remporté), "refunded" (gagné mais déjà possédé),
// "outbid" (j'ai misé, un autre a gagné), "".
export function getAuctionHistory() {
  const me = meId();
  return sold.map((h, i) => ({ h, i })).sort((a, b) => b.h.cycle - a.h.cycle || a.i - b.i).map(({ h }) => ({
    ...h,
    catalogId: h.key,
    closedAt: (Number(h.cycle) + 1) * AUCTION_DURATION_MS,
    mine: !me ? "" : (h.winnerId === me ? (h.refunded ? "refunded" : "won") : (Array.isArray(h.bidders) && h.bidders.includes(me) ? "outbid" : "")),
  }));
}

// "Surenchère de X" vs "Surenchère d'un rival" (grammaire).
function outbidToastText(outbidBy, lotName) {
  const who = String(outbidBy || "").trim();
  if (!who || /^un rival$/i.test(who)) return `Surenchère d'un rival sur ${lotName} (remboursé).`;
  if (/^[aeiouyh]/i.test(who)) return `Surenchère d'${who} sur ${lotName} (remboursé).`;
  return `Surenchère de ${who} sur ${lotName} (remboursé).`;
}

// Filtrage d'affichage : les lots déjà possédés restent invisibles.
export function isLotMaskedForUser(lotLike, u) {
  try {
    return ownsAuctionLot(lotLike, u, findCatalogItem(lotLike?.catalogId));
  } catch {
    return false;
  }
}

// Le lot reçu remplace l'ancien ; j'étais en tête et quelqu'un d'autre l'est.
function outbidEvent(before, now) {
  const me = meId();
  if (!isMine(before, me) || !now || isMine(now, me) || !(Number(now.topBid) > 0)) return null;
  return { type: "toast", text: outbidToastText(now.topBidder, now.name) };
}

function applySync(msg) {
  const events = [];
  const next = Math.max(0, Math.floor(Number(msg.cycle) || 0));
  const incoming = (Array.isArray(msg.lots) ? msg.lots : []).filter((lot) => lot?.key);
  if (active && next === cycle) {
    for (const lot of incoming) {
      const event = outbidEvent(lots.find((l) => l.key === lot.key), lot);
      if (event) events.push(event);
    }
  }
  active = true;
  cycle = next;
  lots = incoming;
  if (Array.isArray(msg.history)) {
    sold = msg.history.filter((h) => h && typeof h === "object" && h.key && Number(h.cycle) > 0);
    events.push(...newWins());
  }
  return events;
}

function applyUpdate(msg) {
  const lot = msg?.lot;
  if (!active || !lot?.key || Number(msg.cycle) !== cycle) return [];
  const i = lots.findIndex((l) => l.key === lot.key);
  // Deux mises proches peuvent arriver dans le désordre (réponse à ma mise et
  // diffusion) : une mise plus basse est toujours la plus ancienne.
  if (i < 0 || Number(lot.topBid) < Number(lots[i].topBid)) return [];
  const event = outbidEvent(lots[i], lot);
  lots[i] = lot;
  return event ? [event] : [];
}

// Lots gagnés pas encore annoncés (y compris pendant une absence).
function newWins() {
  const me = meId();
  if (!me) return [];
  const last = cycle - 1;
  let seen = last;
  try {
    const stored = localStorage.getItem(`${SEEN_KEY}:${me}`);
    if (stored !== null) seen = Number(stored) || 0;
    localStorage.setItem(`${SEEN_KEY}:${me}`, String(Math.max(seen, last)));
  } catch {}
  return sold.filter((h) => h.winnerId === me && Number(h.cycle) > seen).map((h) => h.refunded
    ? { type: "toast", text: `Lot ${h.name} : gain impossible, mise remboursée.` }
    : { type: "won", name: h.name, amount: h.amount });
}

// Pompe appelée par le moteur (toutes les 2 s) : applique les messages
// serveur. Retourne { dirty, events }. Un remboursement ou un gain a changé
// le compte côté serveur : on le relit.
export function pumpSharedAuction() {
  let inbox = [];
  try {
    inbox = drainNetAuctionInbox();
  } catch {}
  const events = [];
  for (const msg of inbox) {
    try {
      if (msg?.t === "auctionState") events.push(...applySync(msg));
      else if (msg?.t === "auctionLot") events.push(...applyUpdate(msg));
      else continue;
      dirty = true;
    } catch {}
  }
  if (events.length) refreshNetUser().catch(() => {});
  return { dirty: inbox.length > 0, events };
}

// Mise (montant total). Le serveur vérifie, débite et renvoie le compte.
export async function placeSharedBid(lotId, amount) {
  if (!active) return { ok: false, error: "Hors ligne (serveur injoignable)." };
  if (!netIsAuthed()) return { ok: false, error: "Connecte-toi pour miser en ligne." };
  const lot = getAuctionLots().find((entry) => entry.id === String(lotId));
  if (!lot) return { ok: false, error: "Lot introuvable." };
  if (Number(lot.endsAt) <= Date.now()) return { ok: false, error: "Enchère terminée." };
  const bid = Math.max(0, Math.floor(Number(amount) || 0));
  const minimum = auctionMinNextBid(lot);
  if (bid < minimum) return { ok: false, error: `Mise minimale : ${minimum.toLocaleString("fr-FR")} crédits.` };
  const bidCycle = cycle;
  const out = await apiAuctionBid(lot.key, bid, bidCycle);
  // Refusée ou acceptée, la réponse porte l'état réel du lot.
  if (out?.lot) {
    applyUpdate({ lot: out.lot, cycle: bidCycle });
    dirty = true;
  }
  return out;
}
