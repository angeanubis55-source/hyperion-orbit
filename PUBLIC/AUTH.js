"use strict";

import { getCurrentUserPublic, findLocalUserForMigration } from "../SRC/CORE/ACCOUNT.js";
import { serverOnline, openServerCount, apiRegister, apiLogin } from "../SRC/CORE/ACCOUNT_NET.js";
import { getLang } from "../SRC/I18N/I18N.js";
import { GAME_SERVERS, currentGameServer, gameServerLabel, gameServerOrigin } from "../SRC/DATA/SERVERS.js";

const $ = (id) => document.getElementById(id);

// Elements
const tabLogin = $("tabLogin");
const tabJoin = $("tabJoin");
const formLogin = $("formLogin");
const formJoin = $("formJoin");
const msgEl = $("msg");

// Login fields
const loginUser = $("loginUser");
const loginPass = $("loginPass");
const rememberMe = $("rememberMe");

// Register fields
const regUser = $("regUser");
const regEmail = $("regEmail");
const regPass = $("regPass");
const regPass2 = $("regPass2");
const factionChoices = [...document.querySelectorAll('input[name="regFaction"]')];
const recoveryPanel = $("recoveryPanel");
const recoveryTitle = $("recoveryTitle");
const recoveryHint = $("recoveryHint");
const recoveryEmail = $("recoveryEmail");
const recoveryEmailFields = $("recoveryEmailFields");
const resetPasswordFields = $("resetPasswordFields");
const recoverySubmit = $("recoverySubmit");
const winTitle = $("winTitle");
let recoveryMode = "";
let recoveryToken = "";

// Titre de la fenêtre : suit l'onglet actif ou la récupération ouverte.
function syncWinTitle() {
  if (!winTitle) return;
  winTitle.textContent = recoveryMode ? "Récupération du compte"
    : tabJoin?.classList.contains("active") ? "Inscription pilote" : "Connexion pilote";
}

function showMsg(text, ok) {
  msgEl.textContent = text || "";
  msgEl.className = "msg " + (ok ? "ok" : "err");
}

// Pas de message de progression ni de réussite : on efface juste l'ancien.
function clearMsg() {
  msgEl.textContent = "";
  msgEl.className = "msg";
}

function goProfile() {
  location.href = "/game";
}

async function publicAuthApi(path, body) {
  const response = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
  return { status: response.status, ...(await response.json().catch(() => ({}))) };
}

function openRecovery(mode, token = "") {
  recoveryMode = mode;
  recoveryToken = token;
  // La carte prend la place du formulaire de connexion (pas d'empilement).
  formLogin?.classList.add("hidden");
  msgEl.className = "msg";
  msgEl.textContent = "";
  if (recoveryPanel) recoveryPanel.dataset.mode = mode;
  recoveryPanel?.classList.remove("hidden");
  const reset = mode === "reset";
  recoveryEmailFields?.classList.toggle("hidden", reset);
  resetPasswordFields?.classList.toggle("hidden", !reset);
  recoveryTitle.textContent = mode === "username" ? "Nom d'utilisateur oublié ?"
    : reset ? "Choisir un nouveau mot de passe" : "Mot de passe oublié ?";
  // Phrases courtes : elles tiennent sur une seule ligne.
  recoveryHint.textContent = mode === "username"
    ? "Ton nom d'utilisateur sera envoyé par email."
    : reset ? "Lien valable une heure, utilisable une seule fois."
      : "Un lien de réinitialisation sera envoyé par email.";
  recoverySubmit.textContent = reset ? "Réinitialiser le mot de passe" : "Envoyer l'email";
  syncWinTitle();
  setTimeout(() => (reset ? $("resetPassword") : recoveryEmail)?.focus(), 0);
}

function closeRecovery() {
  recoveryPanel?.classList.add("hidden");
  recoveryMode = "";
  recoveryToken = "";
  // Retour au formulaire de connexion seulement si l'onglet Connexion est actif.
  if (tabLogin?.classList.contains("active")) formLogin?.classList.remove("hidden");
  syncWinTitle();
}

// Check if already logged in
// Sauf lien reçu par email (confirmation, réinitialisation, changement
// d'adresse) : il doit être traité ici même si une session est ouverte.
const AUTH_LINK_PARAMS = ["verify", "reset", "emailOld", "emailNew"];
const hasAuthLink = AUTH_LINK_PARAMS.some(key => new URLSearchParams(location.search).has(key));
const cur = getCurrentUserPublic();
if (cur && !hasAuthLink) goProfile();

// Multi : serveur de comptes joignable ? (sinon 100 % local comme avant)
let netServer = false;
try {
  // Vérification silencieuse : un message n'apparaît que si le serveur est
  // injoignable (sinon un cadre "Connexion…" clignotait sous le formulaire).
  netServer = await serverOnline(1500);
  if (!netServer) showMsg("Serveur injoignable. Connexion impossible.", false);
  $("btnLogin").disabled = !netServer;
  $("btnRegister").disabled = !netServer;
} catch {
  showMsg("Serveur injoignable. Connexion impossible.", false);
  netServer = false;
  $("btnLogin").disabled = true;
  $("btnRegister").disabled = true;
}

// Choix du serveur : même page sur l'autre adresse, dans la même langue.
const serverBox = $("servers");
function serverRow(className, server) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = className;
  const name = document.createElement("span");
  name.textContent = gameServerLabel(server);
  btn.append(name);
  if (server.isNew) {
    const badge = document.createElement("span");
    badge.className = "serverNew";
    badge.textContent = "NOUVEAU";
    btn.append(badge);
  }
  return btn;
}
if (openServerCount() > 1) {
  const here = currentGameServer();
  const btn = serverRow("serverBtn", here);
  btn.title = "Choix du serveur";
  btn.insertAdjacentHTML("beforeend", '<span aria-hidden="true">▾</span>');
  const list = document.createElement("div");
  list.className = "serverList";
  const open = (on) => { list.hidden = !on; btn.setAttribute("aria-expanded", String(on)); };
  for (const server of GAME_SERVERS.slice(0, openServerCount())) {
    const option = serverRow(`serverOpt${server === here ? " selected" : ""}`, server);
    option.addEventListener("click", () => {
      open(false);
      if (server === here) return;
      const page = formJoin.classList.contains("hidden") ? "/login" : "/register";
      location.href = `${gameServerOrigin(server)}${page}?lang=${getLang()}`;
    });
    list.append(option);
  }
  open(false);
  btn.addEventListener("click", () => open(list.hidden));
  document.addEventListener("click", (e) => { if (!serverBox.contains(e.target)) open(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") open(false); });
  serverBox.append(btn, list);
  serverBox.classList.remove("hidden");
}

// Première arrivée d'un compte de l'autre serveur : il choisit sa firme, puis
// la même connexion est renvoyée avec ce choix.
const arrivalPanel = $("arrivalPanel");
const arrivalFactions = document.querySelector("#formJoin .factionChoices").cloneNode(true);
for (const input of arrivalFactions.querySelectorAll("input")) { input.name = "arrivalFaction"; input.checked = false; }
arrivalPanel.querySelector(".recoveryHead").after(arrivalFactions);

function openArrival(faction) {
  $("arrivalTitle").textContent = `Bienvenue sur ${currentGameServer().name}`;
  const usual = [...arrivalFactions.querySelectorAll("input")].find((input) => input.value === faction);
  if (usual) usual.checked = true;
  clearMsg();
  formLogin.classList.add("hidden");
  arrivalPanel.classList.remove("hidden");
}

function closeArrival() {
  arrivalPanel.classList.add("hidden");
  if (tabLogin.classList.contains("active")) formLogin.classList.remove("hidden");
}
$("arrivalBack").addEventListener("click", () => { closeArrival(); clearMsg(); });
$("arrivalSubmit").addEventListener("click", () => {
  const faction = arrivalFactions.querySelector("input:checked")?.value;
  if (faction) login(faction);
  else showMsg("Choisis une firme valide.", false);
});

// Tab switching
function setTab(which, updateUrl = true) {
  const isLogin = which === "login";
  // Les classes des formulaires reprennent la main sur le choix initial du <head>.
  document.documentElement.classList.remove("routeJoin");
  tabLogin.classList.toggle("active", isLogin);
  tabJoin.classList.toggle("active", !isLogin);
  formLogin.classList.toggle("hidden", !isLogin);
  formJoin.classList.toggle("hidden", isLogin);
  // Une seule liste des serveurs, sous le dernier mot de passe du formulaire.
  if (isLogin) document.querySelector(".authForgot").before(serverBox);
  else $("btnRegister").before(serverBox);
  msgEl.className = "msg";
  msgEl.textContent = "";
  closeRecovery();

  if (updateUrl && !location.search) {
    const target = isLogin ? "/login" : "/register";
    if (location.pathname !== target) history.replaceState({}, "", target);
  }

  setTimeout(() => {
    (isLogin ? loginUser : regUser)?.focus();
  }, 0);
}

tabLogin.addEventListener("click", () => setTab("login"));
tabJoin.addEventListener("click", () => setTab("join"));
$("goJoin")?.addEventListener("click", () => setTab("join"));
$("goLogin")?.addEventListener("click", () => setTab("login"));
$("forgotUsername")?.addEventListener("click", () => openRecovery("username"));
$("forgotPassword")?.addEventListener("click", () => openRecovery("password"));
$("recoveryClose")?.addEventListener("click", closeRecovery);
$("recoveryBack")?.addEventListener("click", closeRecovery);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && recoveryPanel && !recoveryPanel.classList.contains("hidden")) closeRecovery();
});

recoverySubmit?.addEventListener("click", async () => {
  recoverySubmit.disabled = true;
  try {
    if (recoveryMode === "reset") {
      const password = $("resetPassword")?.value || "";
      if (password.length < 10) return showMsg("Mot de passe trop court (10 caractères minimum).", false);
      if (password !== ($("resetPasswordConfirm")?.value || "")) return showMsg("Les mots de passe ne correspondent pas.", false);
      const out = await publicAuthApi("/api/auth/reset-password", { token: recoveryToken, password });
      showMsg(out.message || out.error || "Réinitialisation impossible.", out.ok === true);
      if (out.ok) { history.replaceState({}, "", location.pathname); closeRecovery(); }
      return;
    }
    const email = recoveryEmail?.value.trim() || "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(email)) return showMsg("Entre une adresse email valide.", false);
    const path = recoveryMode === "username" ? "/api/auth/forgot-username" : "/api/auth/forgot-password";
    const out = await publicAuthApi(path, { email });
    showMsg(out.message || out.error || "Demande envoyée.", out.ok === true);
  } catch { showMsg("Erreur réseau. Réessaie plus tard.", false); }
  finally { recoverySubmit.disabled = false; }
});

// Password toggle helper
function attachToggle(btnId, inputId, eyeOnId, eyeOffId) {
  const btn = $(btnId);
  const input = $(inputId);
  const eyeOn = $(eyeOnId);
  const eyeOff = $(eyeOffId);

  if (!btn || !input || !eyeOn || !eyeOff) return;

  btn.addEventListener("click", (e) => {
    e.preventDefault();
    const hidden = input.type === "password";
    input.type = hidden ? "text" : "password";
    eyeOn.style.display = hidden ? "none" : "block";
    eyeOff.style.display = hidden ? "block" : "none";
    input.focus();
  });
}

attachToggle("toggleLoginPass", "loginPass", "eyeLoginOpen", "eyeLoginOff");
attachToggle("toggleRegPass", "regPass", "eyeRegOpen", "eyeRegOff");
attachToggle("toggleRegPass2", "regPass2", "eyeReg2Open", "eyeReg2Off");

// Remember me functionality
const REMEMBER_KEY = "hyperion_orbit_remember_user";
try {
  const remembered = localStorage.getItem(REMEMBER_KEY);
  if (remembered) {
    loginUser.value = remembered;
    if (rememberMe) rememberMe.checked = true;
  }
} catch {}

// LOGIN
$("btnLogin").addEventListener("click", (e) => {
  e.preventDefault();
  login();
});

async function login(faction) {
  try {
    const pseudo = loginUser.value.trim();
    const password = loginPass.value;

    if (!pseudo || !password) {
      showMsg("⚠️ Remplis pseudo et mot de passe", false);
      return;
    }

    if (!netServer) {
      showMsg("Serveur injoignable. Connexion impossible.", false);
      return;
    }
    if (netServer) {
      clearMsg();
      $("btnLogin").disabled = $("arrivalSubmit").disabled = true;
      try {
        const out = await apiLogin(pseudo, password, faction);
        if (out?.code === "CHOOSE_FACTION") {
          openArrival(out.faction);
          return;
        }
        if (!out || out.ok === false) {
          showMsg(out?.error || "❌ Échec de connexion", false);
          return;
        }
        try {
          if (rememberMe && rememberMe.checked) localStorage.setItem(REMEMBER_KEY, pseudo);
          else localStorage.removeItem(REMEMBER_KEY);
        } catch {}
        goProfile();
      } finally {
        $("btnLogin").disabled = $("arrivalSubmit").disabled = false;
      }
      return;
    }

  } catch (e) {
    console.error(e);
    showMsg(e?.message || "❌ Erreur de connexion", false);
  }
}

// REGISTER
$("btnRegister").addEventListener("click", async (e) => {
  e.preventDefault();
  try {
    const pseudo = regUser.value.trim();
    const email = regEmail.value.trim();
    const p1 = regPass.value;
    const p2 = regPass2.value;
    const faction = factionChoices.find(input => input.checked)?.value || "";

    if (!pseudo || !email || !p1 || !p2 || !faction) {
      showMsg("⚠️ Tous les champs sont requis", false);
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(email)) {
      showMsg("⚠️ Entre une adresse email valide", false);
      return;
    }
    if (p1.length < 10) {
      showMsg("⚠️ Mot de passe trop court (min. 10)", false);
      return;
    }
    if (p1 !== p2) {
      showMsg("⚠️ Les mots de passe ne correspondent pas", false);
      return;
    }

    if (!netServer) {
      showMsg("Serveur injoignable. Inscription impossible.", false);
      return;
    }
    if (netServer) {
      clearMsg();
      $("btnRegister").disabled = true;
      try {
        // Migration unique : progression locale reprise si meme pseudo.
        let migrate = null;
        try { migrate = findLocalUserForMigration(pseudo); } catch {}
        if (migrate && String(migrate.email || "").trim().toLowerCase() !== email.trim().toLowerCase()) migrate = null;
        const out = await apiRegister({ pseudo, email, password: p1, faction, migrate });
        if (!out || out.ok === false) {
          showMsg(out?.error || "❌ Échec de création", false);
          return;
        }
        if (out.pendingVerification) {
          setTab("login");
          showMsg(out.message || "Compte créé. Confirme ton inscription avec l'email reçu.", true);
          return;
        }
        goProfile();
      } finally {
        $("btnRegister").disabled = false;
      }
      return;
    }

  } catch (e) {
    console.error(e);
    showMsg(e?.message || "❌ Erreur d'inscription", false);
  }
});

// Enter key shortcuts
loginPass.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("btnLogin").click();
  }
});

regPass2.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    $("btnRegister").click();
  }
});

// Les liens d'activation et de réinitialisation reviennent sur cette page.
try {
  const query = new URLSearchParams(location.search);
  const verifyToken = query.get("verify");
  const resetToken = query.get("reset");
  // Changement d'adresse : lien de l'ancienne adresse puis de la nouvelle.
  const emailOldToken = query.get("emailOld");
  const emailNewToken = query.get("emailNew");
  if (emailOldToken || emailNewToken) {
    const out = await publicAuthApi(emailOldToken ? "/api/auth/email-change-old" : "/api/auth/email-change-new",
      { token: emailOldToken || emailNewToken });
    setTab("login");
    showMsg(out.message || out.error || "Confirmation impossible.", out.ok === true);
    history.replaceState({}, "", location.pathname);
  } else if (verifyToken) {
    const out = await publicAuthApi("/api/auth/verify-email", { token: verifyToken });
    setTab("login");
    showMsg(out.message || out.error || "Confirmation impossible.", out.ok === true);
    history.replaceState({}, "", location.pathname);
  } else if (resetToken) {
    setTab("login");
    openRecovery("reset", resetToken);
  } else if (location.pathname === "/register") {
    setTab("join", false);
  } else {
    setTab("login", false);
    // setTab vide les messages : garder l'alerte serveur visible.
    if (!netServer) showMsg("Serveur injoignable. Connexion impossible.", false);
  }
} catch { showMsg("Lien invalide ou service indisponible.", false); }
