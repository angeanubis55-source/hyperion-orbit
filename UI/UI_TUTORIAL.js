"use strict";

// Guide des débutants : 6 étapes courtes au premier lancement (nouveau
// compte), chacune validée quand le joueur fait l'action. Lit l'état du jeu
// par window.__ORBIT_ENGINE__.getTutorialState() (lecture seule).
// Terminé ou passé : mémorisé par compte sur cet appareil ; « Revoir le
// guide du débutant » (Paramètres > Général) le relance.

import { getCurrentUserFull } from "../SRC/CORE/ACCOUNT.js";

const DONE_PREFIX = "orbit_tutorial_done_";
// Nouveau compte : moins de 20 000 EXP au premier lancement.
const NEW_PLAYER_EXP = 20000;
const MOVE_DISTANCE = 400;

const STEPS = [
  {
    title: "Se déplacer",
    text: "Clique sur l'espace pour déplacer ton vaisseau.",
    phone: "Utilise le joystick pour déplacer ton vaisseau.",
    start: (s) => ({ x: s.x, y: s.y }),
    done: (s, from) => Math.hypot(s.x - from.x, s.y - from.y) >= MOVE_DISTANCE,
  },
  {
    title: "Viser un NPC",
    text: "Clique sur un vaisseau ennemi (NPC) pour le sélectionner.",
    phone: "Touche un vaisseau ennemi (NPC) pour le sélectionner.",
    done: (s) => s.npcTarget,
  },
  {
    title: "Tirer",
    text: "Appuie sur Ctrl (ou double-clique sur la cible) pour tirer.",
    phone: "Appuie sur le bouton d'attaque pour tirer.",
    done: (s) => s.attacking,
  },
  {
    title: "Ramasser une boîte",
    text: "Détruis le NPC, puis clique sur la boîte qu'il laisse (ou sur une boîte bonus) pour aller la ramasser.",
    phone: "Détruis le NPC, puis touche la boîte qu'il laisse (ou une boîte bonus) pour aller la ramasser.",
    start: (s) => ({ collect: s.collect }),
    done: (s, from) => s.collect > from.collect,
  },
  {
    title: "Rentrer à la base",
    text: "Retourne à ta base : la mini-carte t'indique où elle se trouve.",
    done: (s) => s.inBase,
  },
  {
    title: "Vendre",
    text: "À la base, ouvre le Commerce et vends tes minerais.",
    noOre: "Tu n'as pas encore de minerai : détruis des NPC, ramasse leurs cargaisons, puis reviens les vendre au Commerce.",
    start: (s) => ({ sold: s.sold }),
    done: (s, from) => s.sold > from.sold,
  },
];

let started = false;

function accountKey() {
  try {
    const u = getCurrentUserFull();
    return u?.id ? `${DONE_PREFIX}${u.id}` : "";
  } catch { return ""; }
}

function isDone() {
  const key = accountKey();
  if (!key) return true;
  try { return localStorage.getItem(key) === "1"; } catch { return true; }
}

function markDone() {
  const key = accountKey();
  if (!key) return;
  try { localStorage.setItem(key, "1"); } catch {}
}

function isNewPlayer() {
  try {
    const u = getCurrentUserFull();
    return Number(u?.stats?.exp || 0) < NEW_PLAYER_EXP;
  } catch { return false; }
}

function engineState() {
  try { return window.__ORBIT_ENGINE__?.getTutorialState?.() || null; } catch { return null; }
}

export function initTutorialUI() {
  if (started) return;
  started = true;

  let panel = null, step = -1, from = null, timer = 0, finishedAt = 0;

  function build() {
    if (panel) return panel;
    panel = document.createElement("div");
    panel.id = "tutorialPanel";
    panel.className = "tutorialPanel";
    panel.dataset.noDrag = "1";
    panel.setAttribute("role", "status");
    panel.innerHTML = `
      <div class="tutorialHead">
        <span class="tutorialKicker">Guide du pilote</span>
        <span class="tutorialCount"></span>
        <button class="tutorialSkip" type="button">Passer le guide</button>
      </div>
      <div class="tutorialTitle"></div>
      <div class="tutorialText"></div>
      <div class="tutorialHint" hidden></div>
      <div class="tutorialDots"></div>
      <button class="tutorialClose" type="button" hidden>Terminer</button>`;
    panel.querySelector(".tutorialSkip").addEventListener("click", () => stop(true));
    panel.querySelector(".tutorialClose").addEventListener("click", () => stop(true));
    document.body.appendChild(panel);
    return panel;
  }

  // Juste sous la barre des fenêtres (1 ou 2 rangées selon l'écran) :
  // sinon ses icônes recouvrent le panneau et « Passer le guide ».
  function place() {
    if (!panel) return;
    let bottom = 0;
    try {
      const r = document.getElementById("gameWindowDock")?.getBoundingClientRect();
      if (r && r.height > 0 && r.top < 200) bottom = r.bottom;
    } catch {}
    const top = `${Math.round(Math.max(64, bottom + 8))}px`;
    if (panel.style.top !== top) panel.style.top = top;
  }

  function render(s) {
    const p = build();
    const def = STEPS[step];
    p.classList.remove("tutorialDoneStep", "tutorialFinished");
    p.querySelector(".tutorialCount").textContent = `Étape ${step + 1}/${STEPS.length}`;
    p.querySelector(".tutorialTitle").textContent = def.title;
    p.querySelector(".tutorialText").textContent = s?.phone && def.phone ? def.phone : def.text;
    p.querySelector(".tutorialDots").innerHTML = STEPS.map((_, i) => `<i class="${i < step ? "done" : i === step ? "now" : ""}"></i>`).join("");
    p.querySelector(".tutorialSkip").hidden = false;
    p.querySelector(".tutorialClose").hidden = true;
    p.hidden = false;
    place();
  }

  function setHint(text) {
    const hint = panel?.querySelector(".tutorialHint");
    if (!hint) return;
    if (hint.textContent !== text) hint.textContent = text;
    hint.hidden = !text;
  }

  function goTo(index, s) {
    step = index;
    from = STEPS[step].start ? STEPS[step].start(s) : null;
    render(s);
    setHint("");
  }

  function finish() {
    markDone();
    step = STEPS.length;
    finishedAt = Date.now();
    const p = build();
    p.classList.add("tutorialFinished");
    p.querySelector(".tutorialCount").textContent = "";
    p.querySelector(".tutorialTitle").textContent = "Bravo, pilote !";
    p.querySelector(".tutorialText").textContent = "Tu connais les bases. Les quêtes, la boutique et le hangar t'attendent à la base.";
    p.querySelector(".tutorialDots").innerHTML = STEPS.map(() => `<i class="done"></i>`).join("");
    p.querySelector(".tutorialSkip").hidden = true;
    p.querySelector(".tutorialClose").hidden = false;
    setHint("");
    place();
  }

  function stop(remember) {
    if (remember) markDone();
    clearInterval(timer);
    timer = 0;
    step = -1;
    if (panel) panel.hidden = true;
  }

  function tick() {
    const s = engineState();
    if (!s || !s.started) return;
    place();
    if (step >= STEPS.length) {
      if (Date.now() - finishedAt > 12000) stop(true);
      return;
    }
    if (step < 0) { goTo(0, s); return; }
    if (s.dead || s.bot) return;
    const def = STEPS[step];
    if (def.done(s, from)) {
      // Petite pause sur l'étape réussie avant la suivante.
      panel?.classList.add("tutorialDoneStep");
      const next = step + 1;
      step = -2;
      setTimeout(() => {
        const fresh = engineState() || s;
        if (next >= STEPS.length) finish();
        else goTo(next, fresh);
      }, 900);
      return;
    }
    setHint(def.noOre && s.ores <= 0 ? def.noOre : "");
  }

  function start() {
    if (timer) return;
    step = -1;
    timer = setInterval(() => { if (step !== -2) tick(); }, 400);
  }

  // Relance depuis Paramètres > Général.
  window.OrbitTutorial = {
    restart() {
      const key = accountKey();
      try { if (key) localStorage.removeItem(key); } catch {}
      stop(false);
      start();
    },
  };
  document.getElementById("btnRestartTutorial")?.addEventListener("click", () => window.OrbitTutorial.restart());

  // Premier lancement d'un nouveau compte : attend que la partie démarre.
  const boot = setInterval(() => {
    const s = engineState();
    if (!s || !s.started) return;
    clearInterval(boot);
    if (!isDone() && isNewPlayer()) start();
  }, 1000);
}
