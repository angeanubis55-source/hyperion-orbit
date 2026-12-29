// SCRIPTS/AUCTION_ROOM.js — Enchères PARTAGÉES (comme le tchat global).
// Lots canoniques identiques pour tous (même heure pile de Paris),
// mises en temps réel avec pseudos, règlement à :00.
// Le serveur décide de TOUT : il débite la mise sur le compte, rembourse le
// joueur dépassé et livre le lot au gagnant. Chaque opération écrit les
// comptes ET l'état des enchères dans une seule transaction SQLite
// (auctionTransaction, ACCOUNT_SERVER.js) : jamais de crédits perdus ou
// créés, même si le serveur s'arrête au milieu.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  AUCTION_ACTIVE_LOTS,
  AUCTION_DURATION_MS,
  auctionMinNextBid,
  buildHourlyLots,
  parisHourEndMs,
  parisHourSeed,
} from "../SRC/DATA/AUCTION.js";
import { CATALOG } from "../SRC/CORE/CATALOG.js";
import { auctionTransaction, loadAuctionState } from "./ACCOUNT_SERVER.js";

// Ancien fichier (avant les mises sécurisées) : relu une seule fois.
const LEGACY_FILE = process.env.ORBIT_AUCTION_FILE || join(process.env.ORBIT_DATA_DIR || "SERVER_DATA", "auction_state.json");
const MAX_BID = 1000000000000; // 1e12 : garde-fou montants absurdes
const RECENT_KEPT = 8; // mises mémorisées par lot ("qui a parié")
const RECENT_SENT = 5; // pseudos récents envoyés aux clients
const BID_THROTTLE_MS = 800; // 1 mise / 800 ms / joueur (comme le tchat)
const BID_MINUTE_MAX = 60; // 60 mises / min / joueur
const HISTORY_CYCLES = 48; // onglet « Dernières enchères » : 48 heures
const HISTORY_MAX = 200;
const BIDDERS_KEPT = 40; // enchérisseurs différents mémorisés par lot

let cycle = 0;
let lotsMeta = []; // [{ key, catalogId, name, icon, shopPrice, qty, packQty, kind, ammoGive, resourcesGive..., startPrice, endsAt }]
let bids = new Map(); // key -> { topBid, topBidder, topBidderId: "u_<compte>", bids, recent, bidders: [id] }
// Lots vendus des dernières heures (heures entières, les plus récentes à la fin).
let history = []; // [{ cycle, key, name, icon, kind, qty, packQty, resourcesGive, winner, winnerId, amount, bids, bidders, refunded? }]
let rolled = null; // clôture faite, pas encore diffusée : { cycle, sold }
const throttle = new Map(); // bidderId -> { last, stamps: [ms] }

const emptyBid = () => ({ topBid: 0, topBidder: "", topBidderId: "", bids: 0, recent: [], bidders: [] });
const accountOf = (bidderId) => String(bidderId || "").replace(/^u_/, "");

function lotsOfHour(at) {
  const endsAt = parisHourEndMs(at);
  return buildHourlyLots(CATALOG, {}, at).slice(0, AUCTION_ACTIVE_LOTS).map((lot) => ({
    key: String(lot.catalogId || ""),
    catalogId: String(lot.catalogId || ""),
    name: String(lot.name || lot.catalogId || "Lot"),
    icon: String(lot.icon || ""),
    shopPrice: Math.max(1, Math.floor(Number(lot.shopPrice) || 0)),
    qty: Math.max(1, Math.floor(Number(lot.qty) || 1)),
    packQty: Math.max(0, Math.floor(Number(lot.packQty) || 0)),
    kind: String(lot.kind || "catalog"),
    droneType: String(lot.droneType || ""),
    formationId: String(lot.formationId || ""),
    ammoGive: lot.ammoGive && typeof lot.ammoGive === "object" ? { ...lot.ammoGive } : null,
    rocketsGive: lot.rocketsGive && typeof lot.rocketsGive === "object" ? { ...lot.rocketsGive } : null,
    resourcesGive: lot.resourcesGive && typeof lot.resourcesGive === "object" ? { ...lot.resourcesGive } : null,
    noDiscount: lot.noDiscount === true,
    startPrice: Math.max(1, Math.floor(Number(lot.startPrice) || 0)),
    endsAt,
  }));
}
const lotsOfCycle = (n) => lotsOfHour(n * AUCTION_DURATION_MS + 1000);

const stateOf = (n, bidMap, sold) => ({
  cycle: n,
  bids: Object.fromEntries([...bidMap].filter(([, b]) => b.topBid > 0)),
  history: sold,
});

function readBids(saved) {
  const out = new Map();
  for (const [key, b] of Object.entries(saved && typeof saved === "object" ? saved : {})) {
    const topBid = Math.max(0, Math.min(MAX_BID, Math.floor(Number(b?.topBid) || 0)));
    const topBidderId = String(b?.topBidderId || "").slice(0, 64);
    if (topBid <= 0 || !topBidderId) continue;
    out.set(String(key), {
      topBid,
      topBidder: String(b.topBidder || "Pilote").slice(0, 20),
      topBidderId,
      bids: Math.max(1, Math.floor(Number(b.bids) || 1)),
      recent: Array.isArray(b.recent) ? b.recent.filter((r) => r && typeof r === "object").slice(-RECENT_KEPT).map((r) => ({
        pseudo: String(r.pseudo || "Pilote").slice(0, 20),
        amount: Math.max(0, Math.min(MAX_BID, Math.floor(Number(r.amount) || 0))),
        at: Math.max(0, Number(r.at) || 0),
      })) : [],
      bidders: Array.isArray(b.bidders) ? b.bidders.map((id) => String(id).slice(0, 64)).slice(-BIDDERS_KEPT) : [topBidderId],
    });
  }
  return out;
}
const readHistory = (raw) => Array.isArray(raw)
  ? raw.filter((h) => h && typeof h === "object" && Number(h.cycle) > 0 && h.key).slice(-HISTORY_MAX) : [];

function restore(now) {
  let raw = loadAuctionState();
  if (!raw) raw = migrateLegacy(parisHourSeed(now));
  const savedCycle = Math.floor(Number(raw?.cycle) || 0);
  const current = parisHourSeed(now);
  // Serveur arrêté pendant la fin de l'heure : on reprend les lots de cette
  // heure-là, puis ensureCycle() la clôture normalement.
  const n = savedCycle > 0 && savedCycle <= current ? savedCycle : current;
  const lots = lotsOfCycle(n);
  bids = n === savedCycle ? readBids(raw.bids) : new Map();
  history = readHistory(raw?.history);
  lotsMeta = lots;
  cycle = n;
}

// Première fois : les mises étaient débitées par le jeu de chaque joueur et
// notées dans son compte (auction.lots[].myBid). Le meilleur enchérisseur en
// cours garde sa mise, tous les autres sont remboursés ou livrés.
function migrateLegacy(current) {
  let raw = {};
  try { raw = JSON.parse(readFileSync(LEGACY_FILE, "utf8") || "{}") || {}; } catch {}
  const savedCycle = Math.floor(Number(raw.cycle) || 0);
  const n = savedCycle > 0 && savedCycle <= current ? savedCycle : current;
  const held = n === savedCycle ? readBids(raw.bids) : new Map();
  const sold = readHistory(raw.history);
  const wins = new Map();
  const noteWin = (c, r) => { if (Number(r?.amount) > 0 && r.winnerId) wins.set(`${c}:${r.key}`, r); };
  for (const h of sold) noteWin(h.cycle, h);
  for (const r of raw.lastSettle?.results || []) noteWin(raw.lastSettle.cycle, r);
  const state = stateOf(n, held, sold);
  let refunded = 0, delivered = 0;
  auctionTransaction((tx) => {
    for (const uid of tx.accountsWithLegacyAuction()) {
      const old = tx.takeLegacyAuction(uid);
      for (const lot of Array.isArray(old?.lots) ? old.lots : []) {
        const mine = Math.max(0, Math.min(MAX_BID, Math.floor(Number(lot?.myBid) || 0)));
        const id = /^net_(\d+)_(.+)$/.exec(String(lot?.id || ""));
        if (!mine) continue;
        const c = Number(id?.[1]) || 0, key = id?.[2] || "";
        const top = c === n ? held.get(key) : null;
        if (top && accountOf(top.topBidderId) === uid) { if (mine > top.topBid) tx.pay(uid, mine - top.topBid); continue; }
        const win = wins.get(`${c}:${key}`);
        if (win && accountOf(win.winnerId) === uid && c > Math.floor(Number(old.settled) || 0)) {
          const meta = lotsOfCycle(c).find((l) => l.key === key);
          if (meta && !tx.grant(uid, meta)) { tx.pay(uid, Math.max(0, mine - win.amount)); delivered++; continue; }
        }
        tx.pay(uid, mine); refunded++;
      }
    }
    tx.save(state);
  });
  if (refunded || delivered) console.log(`[multi:auction] reprise des anciennes mises : ${refunded} remboursée(s), ${delivered} lot(s) livré(s).`);
  return state;
}

function serializeLot(meta) {
  const b = bids.get(meta.key) || emptyBid();
  return {
    ...meta,
    topBid: b.topBid,
    topBidder: b.topBidder,
    topBidderId: b.topBidderId,
    bids: b.bids,
    recent: b.recent.slice(-RECENT_SENT),
  };
}

// Toute lecture ou mise passe par ici : si l'heure est finie, elle est
// d'abord CLÔTURÉE (gagnants livrés), même sans attendre la vérification
// périodique.
function ensureCycle(now) {
  if (cycle === 0) restore(now);
  if (cycle !== parisHourSeed(now)) closeCycle(now);
}

function closeCycle(now) {
  const next = parisHourSeed(now);
  const lots = lotsOfHour(now);
  const sold = [];
  const kept = auctionTransaction((tx) => {
    for (const meta of lotsMeta) {
      const b = bids.get(meta.key);
      if (!(b?.topBid > 0)) continue;
      const uid = accountOf(b.topBidderId);
      // Lot impossible à recevoir (vaisseau acheté entre-temps…) : remboursé.
      const refunded = !!tx.grant(uid, meta);
      if (refunded) tx.pay(uid, b.topBid);
      sold.push({
        cycle, key: meta.key, name: meta.name, icon: meta.icon, kind: meta.kind,
        qty: meta.qty, packQty: meta.packQty, resourcesGive: meta.resourcesGive,
        winner: b.topBidder, winnerId: b.topBidderId, amount: b.topBid, bids: b.bids, bidders: b.bidders,
        ...(refunded ? { refunded: true } : {}),
      });
    }
    // Toujours des heures entières dans l'historique.
    let list = [...history, ...sold].filter((h) => h.cycle > cycle - HISTORY_CYCLES);
    while (list.length > HISTORY_MAX && list[0].cycle !== cycle) { const oldest = list[0].cycle; list = list.filter((h) => h.cycle !== oldest); }
    tx.save(stateOf(next, new Map(), list));
    return list;
  });
  // Mémoire mise à jour seulement une fois tout écrit : en cas d'erreur, la
  // clôture complète est retentée à la vérification suivante.
  rolled = { cycle, sold };
  cycle = next;
  lotsMeta = lots;
  bids = new Map();
  history = kept;
}

// Etat complet pour un nouveau venu (comme chatHistory).
// withHistory : ventes récentes jointes (arrivée d'un joueur, nouvelle heure).
export function getAuctionSync(nowMs = Date.now(), withHistory = false) {
  const now = Number(nowMs) || Date.now();
  ensureCycle(now);
  return {
    t: "auctionState",
    cycle,
    endsAt: parisHourEndMs(now),
    lots: lotsMeta.map(serializeLot),
    ...(withHistory ? { history } : {}),
  };
}

// Mise d'un compte authentifié (POST /api/auction/bid). Débite la mise,
// rembourse le joueur dépassé et enregistre l'enchère, tout ou rien.
// Retourne { ok: true, user, lot, outbidId } ou { ok: false, error, lot }.
export function handleAuctionBid({ key, amount, cycle: bidCycle }, { accountId, pseudo }, nowMs = Date.now()) {
  const now = Number(nowMs) || Date.now();
  ensureCycle(now);
  const k = String(key || "").slice(0, 64);
  const meta = lotsMeta.find((l) => l.key === k);
  if (!meta) return { ok: false, error: "Lot introuvable.", lot: null };
  const refuse = (error) => ({ ok: false, error, lot: serializeLot(meta) });
  const uid = String(accountId || "");
  if (!uid) return refuse("Connecte-toi pour miser en ligne.");
  // Mise partie juste avant l'heure pile mais arrivée après : elle visait le
  // lot précédent, pas le nouveau.
  if (Number(bidCycle) !== cycle || now >= meta.endsAt) return refuse("Enchère terminée.");
  const bidderId = `u_${uid}`;
  // Anti-spam (comme le tchat).
  const th = throttle.get(bidderId) || { last: 0, stamps: [] };
  th.stamps = th.stamps.filter((s) => now - s < 60000);
  throttle.set(bidderId, th);
  if (now - th.last < BID_THROTTLE_MS || th.stamps.length >= BID_MINUTE_MAX) return refuse("Doucement sur les mises…");
  const bid = Number(amount);
  const b = bids.get(k) || emptyBid();
  const minimum = auctionMinNextBid({ topBid: b.topBid, startPrice: meta.startPrice });
  if (!Number.isSafeInteger(bid) || bid < minimum) return refuse(`Mise minimale : ${minimum.toLocaleString("fr-FR")} crédits.`);
  if (bid > MAX_BID) return refuse("Montant refusé.");
  th.last = now;
  th.stamps.push(now);
  const who = String(pseudo || "Pilote").slice(0, 20);
  const leading = b.topBid > 0 && b.topBidderId === bidderId;
  const placed = {
    topBid: bid, topBidder: who, topBidderId: bidderId, bids: b.bids + 1,
    recent: [...b.recent, { pseudo: who, amount: bid, at: now }].slice(-RECENT_KEPT),
    bidders: [...b.bidders.filter((id) => id !== bidderId), bidderId].slice(-BIDDERS_KEPT),
  };
  const nextBids = new Map(bids).set(k, placed);
  let user;
  try {
    user = auctionTransaction((tx) => {
      if (tx.owns(uid, meta)) throw Object.assign(new Error("Lot indisponible."), { client: true });
      // Déjà en tête : seule la différence est débitée.
      if (!tx.pay(uid, leading ? b.topBid - bid : -bid)) throw Object.assign(new Error("Crédits insuffisants."), { client: true });
      if (b.topBid > 0 && !leading) tx.pay(accountOf(b.topBidderId), b.topBid);
      tx.save(stateOf(cycle, nextBids, history));
      return tx.user(uid);
    });
  } catch (error) {
    if (error?.client) return refuse(error.message);
    throw error;
  }
  bids = nextBids;
  return { ok: true, user, bid, lot: serializeLot(meta) };
}

// A appeler périodiquement : clôt le cycle à :00 pile (gagnants livrés) puis
// ouvre le suivant. Retourne null ou { cycle, sold, sync } à diffuser.
export function pollAuctionCycle(nowMs = Date.now()) {
  const now = Number(nowMs) || Date.now();
  ensureCycle(now);
  if (!rolled) return null;
  const done = rolled;
  rolled = null;
  return { ...done, sync: getAuctionSync(now, true) };
}

export function auctionRoomStatus() {
  let withBids = 0;
  for (const b of bids.values()) if (b.topBid > 0) withBids++;
  return { cycle, lots: lotsMeta.length, withBids };
}
