"use strict";

// Guide des débutants : étapes courtes au premier lancement (nouveau
// compte), chacune validée quand le joueur fait l'action. Lit l'état du jeu
// par window.__ORBIT_ENGINE__.getTutorialState() (lecture seule) et, pour
// la 2e partie, les événements « orbit:tutorial » (quest, fillBest, buy).
// Partie 1 (étapes 1-6) puis partie 2 (7-9) : la progression est mémorisée
// par compte sur cet appareil ("1" = partie 1 finie, "2" = tout fini ou
// passé) ; « Revoir le guide du débutant » (Paramètres > Général) le relance.
// Guide avancé (bouton « Lancer le guide avancé », juste en dessous) :
// présente les fenêtres de fin de jeu, chaque étape validée à l'ouverture
// de la fenêtre demandée. Jamais lancé tout seul, rien n'est mémorisé.

import { getCurrentUserFull } from "../SRC/CORE/ACCOUNT.js";
import { isWindowShown } from "../SRC/CORE/BACKGROUND_REFRESH.js";

const DONE_PREFIX = "orbit_tutorial_done_";
// Nouveau compte : moins de 20 000 EXP au premier lancement.
const NEW_PLAYER_EXP = 20000;
const MOVE_DISTANCE = 400;
// Première étape de la 2e partie (quêtes, équipement, boutique).
const PART2_START = 6;

// Actions faites dans les fenêtres (compteurs propres au guide).
const actions = { quest: 0, fillBest: 0, buy: 0 };
window.addEventListener("orbit:tutorial", (e) => {
  const kind = String(e?.detail || "");
  if (kind in actions) actions[kind] += 1;
});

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
  {
    title: "Accepter une mission",
    text: "À la base, approche-toi du bâtiment de quêtes, clique dessus et accepte une mission.",
    phone: "À la base, approche-toi du bâtiment de quêtes, touche-le et accepte une mission.",
    start: () => ({ n: actions.quest }),
    done: (s, from) => actions.quest > from.n,
  },
  {
    title: "S'équiper",
    text: "Ouvre Hangars, clique sur Équiper, puis sur « Remplir au mieux » et Sauvegarde.",
    start: () => ({ n: actions.fillBest }),
    done: (s, from) => actions.fillBest > from.n,
  },
  {
    title: "Acheter",
    text: "Ouvre la Boutique et achète un objet, par exemple des munitions.",
    start: () => ({ n: actions.buy }),
    done: (s, from) => actions.buy > from.n,
  },
];

// Guide avancé : une fenêtre à ouvrir par étape.
const opened = {};
window.addEventListener("orbit:window-restored", (e) => {
  const id = String(e?.detail?.id || "");
  if (id) opened[id] = (opened[id] || 0) + 1;
});
const openStep = (title, text, windowId) => ({
  title,
  text,
  start: () => ({ n: opened[windowId] || 0 }),
  done: (s, from) => (opened[windowId] || 0) > from.n || isWindowShown(windowId),
});
const ADVANCED_STEPS = [
  openStep("Quêtes du jour", "Va au bâtiment de quêtes de ta base et ouvre le terminal : les onglets « Journalières » et « Hebdomadaires » proposent 3 quêtes par jour et 3 par semaine, à accepter comme les autres missions.", "questOfferWindow"),
  openStep("Galaxy Gates", "Ouvre Galaxy Gates : lance des spins avec l'énergie des bonus box pour gagner les pièces d'une gate, puis entre dans la gate construite et détruis ses vagues.", "galaxyGateWindow"),
  openStep("Skylab", "Ouvre le Skylab : ses modules produisent des minerais tout seuls. Améliore-les avec des crédits et des ressources.", "skylabWindow"),
  openStep("Arbre des compétences", "Ouvre l'Arbre des compétences : échange des Logfiles contre des points de pilote pour des bonus permanents.", "pilotWindow"),
  openStep("Clan", "Ouvre Clan : rejoins un clan ou crée le tien pour jouer avec d'autres pilotes.", "clanWindow"),
  openStep("Enchères", "Ouvre Enchères : des lots tournent régulièrement et le meilleur enchérisseur gagne à la clôture.", "auctionWindow"),
];

let started = false;

function accountKey() {
  try {
    const u = getCurrentUserFull();
    return u?.id ? `${DONE_PREFIX}${u.id}` : "";
  } catch { return ""; }
}

// "" = rien fait, "1" = partie 1 finie, "2" = guide fini ou passé.
function progress() {
  const key = accountKey();
  if (!key) return "2";
  try { return localStorage.getItem(key) || ""; } catch { return "2"; }
}

function markDone(value = "2") {
  const key = accountKey();
  if (!key) return;
  try { localStorage.setItem(key, value); } catch {}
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
  // Guide en cours : débutant (STEPS) ou avancé (ADVANCED_STEPS).
  let steps = STEPS, advanced = false;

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
    const def = steps[step];
    p.classList.remove("tutorialDoneStep", "tutorialFinished");
    p.querySelector(".tutorialKicker").textContent = advanced ? "Guide avancé" : "Guide du pilote";
    p.querySelector(".tutorialCount").textContent = `Étape ${step + 1}/${steps.length}`;
    p.querySelector(".tutorialTitle").textContent = def.title;
    p.querySelector(".tutorialText").textContent = s?.phone && def.phone ? def.phone : def.text;
    p.querySelector(".tutorialDots").innerHTML = steps.map((_, i) => `<i class="${i < step ? "done" : i === step ? "now" : ""}"></i>`).join("");
    p.querySelector(".tutorialSkip").textContent = advanced ? "Fermer le guide" : "Passer le guide";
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
    from = steps[step].start ? steps[step].start(s) : null;
    render(s);
    setHint("");
  }

  function finish() {
    if (!advanced) markDone();
    step = steps.length;
    finishedAt = Date.now();
    const p = build();
    p.classList.add("tutorialFinished");
    p.querySelector(".tutorialCount").textContent = "";
    p.querySelector(".tutorialTitle").textContent = "Bravo, pilote !";
    p.querySelector(".tutorialText").textContent = advanced
      ? "Tu connais maintenant les quêtes du jour, les Galaxy Gates, le Skylab, l'arbre des compétences, le clan et les enchères. Bonne chasse !"
      : "Tu connais les bases : missions, équipement et boutique. Bonne chasse !";
    p.querySelector(".tutorialDots").innerHTML = steps.map(() => `<i class="done"></i>`).join("");
    p.querySelector(".tutorialSkip").hidden = true;
    p.querySelector(".tutorialClose").hidden = false;
    setHint("");
    place();
  }

  function stop(remember) {
    if (remember && !advanced) markDone();
    clearInterval(timer);
    timer = 0;
    step = -1;
    if (panel) panel.hidden = true;
  }

  function tick() {
    const s = engineState();
    if (!s || !s.started) return;
    place();
    if (step >= steps.length) {
      if (Date.now() - finishedAt > 12000) stop(true);
      return;
    }
    if (step < 0) { goTo(startAt, s); return; }
    if (s.dead || s.bot) return;
    const def = steps[step];
    if (def.done(s, from)) {
      // Petite pause sur l'étape réussie avant la suivante.
      panel?.classList.add("tutorialDoneStep");
      const next = step + 1;
      // Partie 1 finie : la reprise se fera à la 2e partie.
      if (!advanced && next === PART2_START) markDone("1");
      step = -2;
      setTimeout(() => {
        const fresh = engineState() || s;
        if (next >= steps.length) finish();
        else goTo(next, fresh);
      }, 900);
      return;
    }
    setHint(def.noOre && s.ores <= 0 ? def.noOre : "");
  }

  let startAt = 0;
  function start(at = 0, kind = "basic") {
    if (timer) return;
    advanced = kind === "advanced";
    steps = advanced ? ADVANCED_STEPS : STEPS;
    startAt = at;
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
    advanced() {
      stop(false);
      start(0, "advanced");
    },
  };
  document.getElementById("btnRestartTutorial")?.addEventListener("click", () => window.OrbitTutorial.restart());
  document.getElementById("btnAdvancedTutorial")?.addEventListener("click", () => window.OrbitTutorial.advanced());

  // Premier lancement d'un nouveau compte : attend que la partie démarre.
  const boot = setInterval(() => {
    const s = engineState();
    if (!s || !s.started) return;
    clearInterval(boot);
    const done = progress();
    if (done !== "2" && isNewPlayer()) start(done === "1" ? PART2_START : 0);
  }, 1000);
}
