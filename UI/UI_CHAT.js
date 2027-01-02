"use strict";
import { shouldRefreshWindow, isWindowShown } from "../SRC/CORE/BACKGROUND_REFRESH.js";

import { drainNetChatInbox, sendChat, sendWhisper, sendClanChat, sendGroupInvite, netMyId, netMyPseudo, netMyFirmId, netplayStatus, getMyClanTag, getClanRelation } from "../SRC/CORE/NETPLAY.js";
import { normalizeFactionId } from "../SRC/CORE/FACTIONS.js";
import { escapeHtml } from "./UI_DOM.js";
import { t } from "../SRC/I18N/I18N.js";

// Drapeau « Signaler » au bout des lignes des autres joueurs (survol sur PC,
// toucher la ligne sur téléphone) : ouvre Amis > Signaler, pseudo rempli.
const ICON_REPORT = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 4h11l-2 4 2 4H6"/></svg>`;

const MAX_SHOWN = 60;

// Mentions : ton pseudo écrit par un autre joueur (mot entier, mêmes
// majuscules / minuscules). La ligne est surlignée, sans son.
function mentionPattern() {
  const me = String(netMyPseudo() || "").trim();
  if (!me) return null;
  const escaped = me.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  try { return new RegExp(`(^|[^\\p{L}\\p{N}_])(${escaped})(?=$|[^\\p{L}\\p{N}_])`, "gu"); } catch { return null; }
}
function mentionsMe(text) {
  const re = mentionPattern();
  return !!re && re.test(String(text || ""));
}
function mentionHtml(text) {
  const re = mentionPattern();
  const raw = String(text || "");
  if (!re) return escapeHtml(raw);
  let out = "", last = 0;
  for (const m of raw.matchAll(re)) {
    const start = m.index + m[1].length;
    out += escapeHtml(raw.slice(last, start)) + `<span class="chatMentionName">${escapeHtml(m[2])}</span>`;
    last = start + m[2].length;
  }
  return out + escapeHtml(raw.slice(last));
}

// Menu d'un pseudo du chat : Mentionner, Chuchoter, Ajouter en ami, Inviter dans le
// groupe, Bloquer, Signaler.
let pseudoMenu = null;
function closePseudoMenu() {
  pseudoMenu?.remove();
  pseudoMenu = null;
}
function chatNotify(text, type = "info") {
  try { window.__ORBIT_ENGINE__?.showNotification?.(text, 3, type); } catch {}
}
function openPseudoMenu(pseudo, x, y, input) {
  closePseudoMenu();
  const menu = document.createElement("div");
  menu.className = "chatPseudoMenu";
  menu.setAttribute("translate", "no");
  menu.dataset.noDrag = "1";
  const items = [
    ["mention", "Mentionner"],
    ["whisper", "Chuchoter"],
    ["friend", "Ajouter en ami"],
    ["group", "Inviter dans le groupe"],
    ["block", "Bloquer"],
    ["report", "Signaler"],
  ];
  menu.innerHTML = `<div class="chatPseudoMenuName">${escapeHtml(pseudo)}</div>`
    + items.map(([act, label]) => `<button type="button" data-act="${act}"${act === "block" || act === "report" ? ` class="danger"` : ""}>${escapeHtml(t(label))}</button>`).join("");
  document.body.appendChild(menu);
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = `${Math.max(4, Math.min(innerWidth - w - 4, x))}px`;
  menu.style.top = `${Math.max(4, Math.min(innerHeight - h - 4, y))}px`;
  menu.addEventListener("click", (e) => {
    const act = e.target.closest("[data-act]")?.dataset.act;
    if (!act) return;
    e.stopPropagation();
    closePseudoMenu();
    if (act === "mention") {
      // Ajouté à la suite du message en cours d'écriture.
      const next = `${input.value.trimEnd()} ${pseudo} `.trimStart();
      if (next.length <= (Number(input.maxLength) > 0 ? Number(input.maxLength) : 200)) input.value = next;
      input.focus();
    } else if (act === "whisper") {
      window.GameWindowManager?.restore?.("chatWindow");
      input.value = `/w ${pseudo} `;
      input.focus();
    } else if (act === "friend") {
      window.OrbitAddFriend?.(pseudo);
    } else if (act === "group") {
      if (sendGroupInvite(pseudo)) chatNotify(`Invitation de groupe envoyée à ${pseudo}.`, "success");
      else chatNotify("Hors ligne : invitation non envoyée", "error");
    } else if (act === "block") {
      window.OrbitBlockPlayer?.(pseudo);
    } else if (act === "report") {
      window.OrbitReportPlayer?.(pseudo);
    }
  });
  pseudoMenu = menu;
}
// Sélecteur d'emojis du chat (insérés à la position du curseur).
const CHAT_EMOJIS = [
  "😀","😁","😂","🤣","😊","😉","😍","😘","😎","🤩","😇","🥳",
  "🙂","🙃","😏","😅","😬","🤔","🤨","😐","🙄","😴","🤤","😮",
  "😢","😭","😡","🤬","😱","😳","🥺","🤯","🤮","🤡","💀","👻",
  "👍","👎","👌","✌️","🤞","👏","🙏","💪","👋","🤝","🫡","🖕",
  "❤️","💔","🔥","⭐","✨","💥","💯","💰","💎","🎁","🎉","🏆",
  "🚀","🛸","🌌","🪐","☄️","⚔️","🛡️","🎯","💣","⚡","☠️","👑",
];
let started = false;

// Code couleur du jeu (plaques des vaisseaux), sans le jaune de groupe.
// Pseudo : vert clan, bleu même firme, rouge autre firme.
// Tag : vert clan/allié, rouge guerre, orange PNA, blanc sinon.
const tagKey = (tag) => String(tag || "").normalize("NFKC").slice(0, 32).toLocaleLowerCase("fr");
function chatColorClasses(m, mine) {
  const tag = tagKey(m.clan);
  let myTag = "";
  try { myTag = tagKey(getMyClanTag()); } catch {}
  const sameClan = !!tag && !!myTag && tag === myTag;
  let rel = "";
  if (tag && !sameClan) { try { rel = String(getClanRelation(tag) || ""); } catch {} }
  let name;
  if (mine) name = "chatNameSelf";
  else if (sameClan) name = "chatNameClan";
  else {
    const firm = String(normalizeFactionId(m.firm, "") || "").toLowerCase();
    const myFirm = String(normalizeFactionId(netMyFirmId(), "") || "").toLowerCase();
    // Firme inconnue (vieux message d'historique) : bleu par défaut, comme en jeu.
    name = !firm || !myFirm || firm === myFirm ? "chatNameBlue" : "chatNameRed";
  }
  const tagCls = mine || sameClan || rel === "ally" ? "chatTagGreen"
    : rel === "war" ? "chatTagRed"
      : rel === "nap" ? "chatTagOrange"
        : "chatTagNeutral";
  return { name, tag: tagCls };
}

function fmtTime(at) {
  try {
    const d = new Date(Number(at) || Date.now());
    const h = String(d.getHours()).padStart(2, "0");
    const m = String(d.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
  } catch { return ""; }
}

function initEmojiPicker(input) {
  const btn = document.getElementById("chatEmojiBtn");
  const picker = document.getElementById("chatEmojiPicker");
  if (!btn || !picker) return;
  const frag = document.createDocumentFragment();
  for (const emoji of CHAT_EMOJIS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = emoji;
    b.dataset.emoji = emoji;
    b.setAttribute("translate", "no");
    frag.appendChild(b);
  }
  picker.appendChild(frag);
  const setOpen = (open) => {
    picker.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  };
  const insert = (emoji) => {
    const max = Number(input.maxLength) > 0 ? Number(input.maxLength) : 200;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    const next = input.value.slice(0, start) + emoji + input.value.slice(end);
    if (next.length > max) return;
    input.value = next;
    const caret = start + emoji.length;
    input.focus();
    try { input.setSelectionRange(caret, caret); } catch {}
  };
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(picker.hidden);
  });
  // mousedown bloqué : l'input garde le focus et la position du curseur.
  picker.addEventListener("mousedown", (e) => e.preventDefault());
  picker.addEventListener("click", (e) => {
    const emoji = e.target?.closest?.("button[data-emoji]")?.dataset.emoji;
    if (!emoji) return;
    e.preventDefault();
    e.stopPropagation();
    insert(emoji);
  });
  document.addEventListener("pointerdown", (e) => {
    if (picker.hidden) return;
    if (picker.contains(e.target) || btn.contains(e.target)) return;
    setOpen(false);
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !picker.hidden) setOpen(false);
  });
  input.form?.addEventListener("submit", () => setOpen(false));
}

export function initChatUI() {
  if (started) return;
  started = true;
  const entries = document.getElementById("chatEntries");
  const form = document.getElementById("chatForm");
  const input = document.getElementById("chatInput");
  const sendBtn = document.getElementById("chatSend");
  const status = document.getElementById("chatStatus");
  if (!entries || !form || !input) return;
  initEmojiPicker(input);

  let shown = 0;
  let online = true;
  let onlineNeedsRender = false;
  let pendingMessages = [];
  // Pastille « nouveau message » sur le bouton Chat du dock : allumée quand
  // un message arrive fenêtre fermée, éteinte une fois la fenêtre ouverte et
  // lue jusqu'en bas. Attribut sur <html> : survit au re-rendu du dock.
  // L'historique rejoué à la connexion (messages d'avant le chargement)
  // ne l'allume pas.
  const loadedAt = Date.now();
  let unread = false;
  let lastMentionNotice = 0;
  function setUnread(v) {
    if (v === unread) return;
    unread = v;
    document.documentElement.toggleAttribute("data-chat-unread", v);
  }
  function chatReadToBottom() {
    return isWindowShown("chatWindow") && entries.scrollHeight - entries.scrollTop - entries.clientHeight < 24;
  }
  function isMine(m) {
    return (m.by && m.by === netMyId()) || (m.from && netMyPseudo() && m.from === netMyPseudo());
  }
  entries.addEventListener("scroll", () => { if (unread && chatReadToBottom()) setUnread(false); }, { passive: true });
  entries.addEventListener("scroll", closePseudoMenu, { passive: true });
  // Menu des pseudos : fermé par un clic ailleurs ou Échap.
  document.addEventListener?.("pointerdown", (e) => { if (pseudoMenu && !pseudoMenu.contains(e.target)) closePseudoMenu(); }, true);
  document.addEventListener?.("keydown", (e) => { if (e.key === "Escape") closePseudoMenu(); });
  entries.addEventListener("click", (event) => {
    const name = event.target.closest(".chatFromLink");
    if (name?.dataset.pseudo) {
      event.stopPropagation();
      openPseudoMenu(name.dataset.pseudo, event.clientX + 4, event.clientY + 4, input);
      return;
    }
    const report = event.target.closest(".chatReportBtn");
    if (report) {
      event.stopPropagation();
      window.OrbitReportPlayer?.(report.dataset.report || "");
      return;
    }
    // Téléphone (pas de survol) : toucher une ligne montre son drapeau.
    const row = event.target.closest(".chatRow");
    if (!row?.querySelector(".chatReportBtn")) return;
    const on = !row.classList.contains("chatRowActive");
    entries.querySelectorAll(".chatRowActive").forEach((r) => r.classList.remove("chatRowActive"));
    row.classList.toggle("chatRowActive", on);
  });

  function setOnline(v) {
    if (v === online && !onlineNeedsRender) return;
    online = v;
    if (!shouldRefreshWindow("chatWindow")) { onlineNeedsRender = true; return; }
    onlineNeedsRender = false;
    if (status) {
      status.textContent = v ? "Connecté" : netplayStatus()?.sessionReplaced ? "Session ouverte ailleurs" : "Hors ligne (serveur injoignable)";
      status.classList.toggle("offline", !v);
    }
  }

  function appendMessage(m) {
    // L'id serveur change a chaque refresh : pour l'historique on se
    // reconnait aussi par le pseudo (stable).
    const mine = isMine(m);
    const row = document.createElement("div");
    const mention = !mine && mentionsMe(m.text);
    row.className = "chatRow" + (mine ? " chatMine" : "") + (m.from === "[ADMIN]" ? " chatAdmin" : "") + (mention ? " chatMention" : "");
    row.setAttribute("translate", "no");
    // Messages joueurs du tchat global : [TAG] + pseudo aux couleurs du jeu.
    // Lignes système ([ADMIN], [MP], [Groupe], [Clan], [Amis]) inchangées.
    const isPlayerLine = m.from !== "[ADMIN]" && !String(m.from || "").startsWith("[");
    let fromHtml = escapeHtml(m.from);
    if (isPlayerLine) {
      const c = chatColorClasses(m, mine);
      const tagHtml = m.clan ? `<span class="chatTag ${c.tag}">[${escapeHtml(m.clan)}]</span> ` : "";
      fromHtml = `${tagHtml}<span class="${c.name}">${escapeHtml(m.from)}</span>`;
    }
    const reportHtml = isPlayerLine && !mine && m.from
      ? `<button class="chatReportBtn" type="button" data-report="${escapeHtml(m.from)}" title="${escapeHtml(t("Signaler"))}" aria-label="${escapeHtml(t("Signaler"))}">${ICON_REPORT}</button>`
      : "";
    const fromAttrs = isPlayerLine && !mine && m.from ? ` chatFromLink" data-pseudo="${escapeHtml(m.from)}" title="${escapeHtml(m.from)}` : "";
    row.innerHTML = `<span class="chatTime">${escapeHtml(fmtTime(m.at))}</span> <span class="chatFrom${fromAttrs}">${fromHtml}</span><span class="chatSep"> : </span><span class="chatText">${mention ? mentionHtml(m.text) : escapeHtml(m.text)}</span>${reportHtml}`;
    entries.appendChild(row);
    while (entries.children.length > MAX_SHOWN) entries.removeChild(entries.firstChild);
  }

  function announceMessage(m) {
    // Annonce admin : bannière en jeu (au-dessus du toast de zone),
    // même en gate. Ignorée si vieille (> 60 s : rejeu d'historique).
    if (m.adminBlast === true && m.from === "[ADMIN]" && Date.now() - Number(m.at || 0) < 60000) {
      try { window.dispatchEvent(new CustomEvent("orbit:admin-announce", { detail: { text: String(m.text || "") } })); } catch {}
    }
  }

  function poll() {
    try {
      const st = netplayStatus();
      setOnline(!!st.connected);
      const received = drainNetChatInbox();
      for (const message of received) announceMessage(message);
      if (!isWindowShown("chatWindow") && received.some((m) => !isMine(m) && Number(m.at || Date.now()) >= loadedAt - 60000)) {
        setUnread(true);
        // Bip officiel (variante au hasard) côté moteur.
        try { window.dispatchEvent(new CustomEvent("orbit:chat-new")); } catch {}
      }
      // Mention fenêtre fermée : notification en jeu (pas de son en plus).
      if (!isWindowShown("chatWindow") && Date.now() - lastMentionNotice > 10000) {
        const hit = received.find((m) => !isMine(m) && Number(m.at || Date.now()) >= loadedAt - 60000 && m.from && !String(m.from).startsWith("[") && mentionsMe(m.text));
        if (hit) { lastMentionNotice = Date.now(); chatNotify(`${hit.from} t'a mentionné dans le chat`); }
      }
      pendingMessages = pendingMessages.concat(received).slice(-MAX_SHOWN);
      if (shouldRefreshWindow("chatWindow") && pendingMessages.length) {
        const inbox = pendingMessages;
        pendingMessages = [];
        const empty = entries.querySelector(".chatEmpty");
        if (empty) empty.remove();
        for (const m of inbox) appendMessage(m);
        shown += inbox.length;
        entries.scrollTop = entries.scrollHeight;
      }
      if (unread && chatReadToBottom()) setUnread(false);
    } catch {}
  }

  function submit() {
    const text = input.value.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!text) return;
    // Murmure façon DarkOrbit : /w pseudo message.
    const whisper = /^\/w\s+(\S+)\s+([\s\S]+)$/.exec(text);
    if (whisper) {
      if (!sendWhisper(whisper[1], whisper[2])) {
        if (status) {
          status.textContent = "Hors ligne : murmure non envoyé";
          status.classList.add("offline");
        }
        return;
      }
      input.value = "";
      input.focus();
      return;
    }
    // Tchat de clan façon DarkOrbit : /c message.
    const clan = /^\/c\s+([\s\S]+)$/.exec(text);
    if (clan) {
      if (!sendClanChat(clan[1])) {
        if (status) {
          status.textContent = "Hors ligne ou sans clan : message non envoyé";
          status.classList.add("offline");
        }
        return;
      }
      input.value = "";
      input.focus();
      return;
    }
    if (!sendChat(text)) {
      if (status) {
        status.textContent = "Hors ligne : message non envoyé";
        status.classList.add("offline");
      }
      return;
    }
    try { window.dispatchEvent(new CustomEvent("orbit:chat-sent", { detail: { text } })); } catch {}
    input.value = "";
    input.focus();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    e.stopPropagation();
    submit();
  });
  sendBtn?.addEventListener("click", (e) => {
    e.preventDefault();
    submit();
  });

  window.addEventListener("orbit:window-restoring", event => {
    if (event.detail?.id === "chatWindow") poll();
  });
  setInterval(poll, 250);
  poll();
}
