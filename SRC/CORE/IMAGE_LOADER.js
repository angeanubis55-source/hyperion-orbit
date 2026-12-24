// SRC/CORE/IMAGE_LOADER.js
"use strict";

export function createImageLoader({
  concurrency = 6,
  maxDpr = 2,
} = {}) {
  const IMG_CACHE = new Map();
  const IMG_PROMISE = new Map();
  const IMG_QUEUE = [];
  let IMG_INFLIGHT = 0;
  let IMG_TOTAL = 0;
  let IMG_DONE = 0;
  const listeners = new Set();
  const idleWaiters = new Set();

  function snapshot() {
    return { total: IMG_TOTAL, done: IMG_DONE, pending: IMG_QUEUE.length + IMG_INFLIGHT };
  }

  function notify(completedSrc = null) {
    const state = snapshot();
    for (const listener of listeners) listener(state, completedSrc);
    if (state.pending === 0) {
      for (const resolve of idleWaiters) resolve(state);
      idleWaiters.clear();
    }
  }

  function isReady(img) {
    return !!(img && img.complete && img.naturalWidth > 0);
  }

  function _pump() {
    while (IMG_INFLIGHT < concurrency && IMG_QUEUE.length) {
      const { src, img, resolve } = IMG_QUEUE.shift();
      IMG_INFLIGHT++;

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        IMG_INFLIGHT--;
        IMG_DONE++;
        resolve(img);
        notify(src);
        _pump();
      };

      img.onload = () => {
        // Fonds de map (5376×3072, ~66 Mo décodés) : jamais dessinés depuis
        // l'<img>, leurs tuiles sont préparées par un worker (voir
        // SRC/CORE/BG_TILE_WORKER.js). Les décoder ici doublait la mémoire
        // de chaque fond chargé.
        // Fenêtre réduite : Chrome/Edge ne décodent pas tant que la page est
        // cachée, img.decode() restait en attente et le chargement du jeu
        // (rechargement auto après redémarrage serveur) bloquait sur
        // « Chargement du secteur actuel… » jusqu'au réaffichage. Page
        // cachée = pas de pré-décodage (fait au premier dessin) ; sinon
        // décodage plafonné à 2 s par sécurité.
        const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
        if (img.decode && !hidden && !/BACKGROUNDS\/MAPS\//.test(src)) {
          setTimeout(finish, 2000);
          img.decode().catch(() => {}).finally(finish);
        } else finish();
      };
      img.onerror = () => {
        console.warn("Image manquante:", src);
        finish();
      };

      img.src = src;
    }
  }

  function load(src, { priority = false } = {}) {
    if (!src) return Promise.resolve(null);

    let img = IMG_CACHE.get(src);
    if (!img) {
      img = new Image();
      img.decoding = "async";
      IMG_CACHE.set(src, img);
    }

    if (IMG_PROMISE.has(src)) {
      // Devenue urgente alors qu'elle attend encore : elle passe devant.
      if (priority) {
        const waiting = IMG_QUEUE.findIndex((job) => job.src === src);
        if (waiting > 0) IMG_QUEUE.unshift(...IMG_QUEUE.splice(waiting, 1));
      }
      return IMG_PROMISE.get(src);
    }

    const p = new Promise((resolve) => {
      const job = { src, img, resolve };
      IMG_TOTAL++;
      if (priority) IMG_QUEUE.unshift(job);
      else IMG_QUEUE.push(job);
      notify();
      _pump();
    });

    IMG_PROMISE.set(src, p);
    return p;
  }

  function getCached(src) {
    if (!src) return null;
    const img = IMG_CACHE.get(src);
    if (img) return img;
    load(src, { priority: false });
    return IMG_CACHE.get(src) || null;
  }

  // utile si tu veux standardiser ton resize ailleurs
  function computeDpr() {
    return Math.max(1, Math.min(maxDpr, window.devicePixelRatio || 1));
  }

  function onProgress(listener, { freezeTotal = false } = {}) {
    if (typeof listener !== "function") return () => {};
    let notifyListener = listener;
    if (freezeTotal) {
      // Une liste deja preparee garde son total, meme si le rendu ou un
      // prechargement ajoute ensuite d'autres images dans le meme loader.
      const sources = new Set(IMG_PROMISE.keys());
      const total = IMG_TOTAL;
      let done = IMG_DONE;
      notifyListener = (_state, completedSrc) => {
        if (sources.delete(completedSrc)) done++;
        listener({ total, done, pending: total - done });
      };
    }
    listeners.add(notifyListener);
    notifyListener(snapshot());
    return () => listeners.delete(notifyListener);
  }

  function whenIdle() {
    if (IMG_QUEUE.length === 0 && IMG_INFLIGHT === 0) return Promise.resolve(snapshot());
    return new Promise((resolve) => idleWaiters.add(resolve));
  }

  // Oublie une image (mémoire décodée rendue au navigateur). Une image
  // encore en file d'attente en est retirée ; en cours de chargement, son
  // onload/onerror terminera normalement le compteur.
  function release(src) {
    const img = IMG_CACHE.get(src);
    if (!img) return;
    const waiting = IMG_QUEUE.findIndex((job) => job.src === src);
    if (waiting >= 0) {
      const [job] = IMG_QUEUE.splice(waiting, 1);
      IMG_DONE++;
      job.resolve(null);
    }
    IMG_CACHE.delete(src);
    IMG_PROMISE.delete(src);
    if (waiting >= 0 || img.complete) img.removeAttribute("src");
    notify(src);
  }

  return { load, getCached, isReady, computeDpr, onProgress, whenIdle, snapshot, release };
}
