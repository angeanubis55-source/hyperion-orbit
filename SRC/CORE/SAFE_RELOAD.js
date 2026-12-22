// SRC/CORE/SAFE_RELOAD.js
// Rechargement automatique sûr après un redémarrage / une mise à jour serveur.
//
// 1) Minuteurs fiables : fenêtre réduite, Chrome bride les setTimeout de la
//    page (jusqu'à 1 par minute). Les minuteurs d'un Worker ne sont pas
//    bridés : la reconnexion et le rechargement partent à l'heure même si le
//    joueur n'affiche pas le jeu.
// 2) Rechargement seulement quand le serveur sert vraiment la page : on sonde
//    la page + VERSION.js (sans cache) jusqu'à 2 réponses OK identiques à
//    2 s d'intervalle. Un rechargement pendant le redémarrage (ou au milieu
//    d'un git pull) donnait une page blanche / une erreur du navigateur.
"use strict";

let timerWorker = null;
let timerWorkerFailed = false;
let timerSeq = 0;
const timerCallbacks = new Map();

function ensureTimerWorker() {
  if (timerWorker || timerWorkerFailed) return timerWorker;
  try {
    const source = "const T=new Map();onmessage=e=>{const d=e.data||{};"
      + "if(d.c){clearTimeout(T.get(d.id));T.delete(d.id);return;}"
      + "T.set(d.id,setTimeout(()=>{T.delete(d.id);postMessage(d.id);},Math.max(0,d.ms|0)));};";
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    timerWorker = new Worker(url);
    URL.revokeObjectURL(url);
    timerWorker.onmessage = (e) => {
      const fn = timerCallbacks.get(e.data);
      timerCallbacks.delete(e.data);
      if (fn) { try { fn(); } catch {} }
    };
    timerWorker.onerror = () => {
      timerWorkerFailed = true;
      timerWorker = null;
      // Repli : relance les attentes en cours en setTimeout classique.
      const pending = [...timerCallbacks.values()];
      timerCallbacks.clear();
      for (const fn of pending) setTimeout(fn, 0);
    };
  } catch {
    timerWorkerFailed = true;
    timerWorker = null;
  }
  return timerWorker;
}

// setTimeout non bridé en arrière-plan (repli setTimeout si Worker absent).
export function reliableTimeout(fn, ms) {
  const worker = ensureTimerWorker();
  if (!worker) return { cancel: (id => () => clearTimeout(id))(setTimeout(fn, ms)) };
  const id = ++timerSeq;
  timerCallbacks.set(id, fn);
  try { worker.postMessage({ id, ms }); } catch { timerCallbacks.delete(id); return { cancel: (t => () => clearTimeout(t))(setTimeout(fn, ms)) }; }
  return {
    cancel: () => {
      timerCallbacks.delete(id);
      try { worker.postMessage({ id, c: 1 }); } catch {}
    },
  };
}

export function reliableDelay(ms) {
  return new Promise((resolve) => reliableTimeout(resolve, ms));
}

async function probeServerOnce() {
  const stamp = Date.now();
  // /api/ping : réponse directe du serveur de jeu (pas de redirection comme
  // /index.html -> /game), donc vrai signe que le serveur est relancé.
  const ping = await fetch(`/api/ping?_probe=${stamp}`, { cache: "no-store", credentials: "same-origin" });
  if (!ping.ok) return "";
  const ver = await fetch(`SRC/DATA/VERSION.js?_probe=${stamp}`, { cache: "no-store", credentials: "same-origin" });
  if (!ver.ok) return "";
  const text = await ver.text();
  const m = /GAME_VERSION\s*=\s*"([^"]+)"/.exec(String(text || ""));
  return m ? m[1] : "";
}

let reloadPending = false;
// Recharge la page dès que le serveur est prêt et stable. Un seul cycle à la
// fois : les appels suivants sont ignorés (le premier l'emporte).
export function safeReload({ delayMs = 0 } = {}) {
  if (reloadPending) return;
  reloadPending = true;
  (async () => {
    if (delayMs > 0) await reliableDelay(delayMs);
    let lastOk = "";
    for (;;) {
      let ver = "";
      try { ver = await probeServerOnce(); } catch { ver = ""; }
      if (ver && ver === lastOk) break;
      lastOk = ver;
      await reliableDelay(ver ? 2000 : 3000);
    }
    try { location.reload(); } catch {}
  })();
}

try { window.__ORBIT_SAFE_RELOAD__ = safeReload; } catch {}
