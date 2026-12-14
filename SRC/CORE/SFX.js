// SRC/CORE/SFX.js
"use strict";

// Tous les sons chargeables du jeu (mêmes clés que preload()).
// Sert aussi à générer les réglages de volume individuels.
export const SFX_SOUND_NAMES = Object.freeze([
  "pShotX1",
  "pShotX2",
  "pShotX3",
  "pShotX4",
  "pShotX6",
  "sfx_shot_roquettes",
  "sfx_shot_lance_roquettes",
  "rocketsLoadStart",
  "rocketLoad",
  "rocketsLoaded",
  "pShotSab",
  "pulseIEM",
  "ishShield",
  "smbBomb",
  "fireworkBoom0",
  "fireworkBoom1",
  "fireworkBoom2",
  "mineSlm",
  "deathPlayer",
  "deathPlayer2",
  "respawnPlayer",
  "radiationLoop",
  "repairStart",
  "repairLoop",
  "swReady",
  "swJump",
  "swDone",
  "swDeny",
  "shipMove",
  "npcDeath",
  "collect",
  "laserHit1",
  "laserHit2",
  "laserHit3",
  "selectNew",
  "selectAgain",
  "shieldSelected",
  "shieldShimmer",
  "outOfRange",
  "escortX1",
  "escortX2",
  "escortX3",
  "escortX4",
  "escortX6",
  "escortSab",
  "pShotX0",
  "pShotX0Charge",
  "mimesisHolo",
  "mimesisLaugh",
  "retiarusCharge",
  "winterBossWave",
]);

export function createSFX() {
  const api = {
    ctx: null,
    master: null,
buffers: Object.create(null),
    last: Object.create(null),
    active: Object.create(null),
    sources: Object.create(null),
    loops: Object.create(null),
enabled: true,
    masterVolume: 0.5,
    // Volume (0..1) et muet par son. Appliqués via un nœud de gain
    // dédié : les boucles en cours suivent aussi les réglages en direct.
    soundGains: Object.create(null),
    soundVolumes: Object.create(null),
    soundMuted: Object.create(null),
    _preloaded: false,
    preloaded: null,
    _gestureSeen: false,
    _preloadDeferred: false,

    _hasGesture() {
      if (api._gestureSeen) return true;
      try {
        const nav = typeof navigator !== "undefined" ? navigator : globalThis?.navigator;
        if (nav?.userActivation?.hasBeenActive === true) return true;
      } catch {}
      return false;
    },

    _markGesture() {
      api._gestureSeen = true;
    },

    _armGesture() {
      if (api._gestureArmed || typeof window === "undefined") return;
      api._gestureArmed = true;
      const onGesture = () => {
        api._markGesture();
        api.resume();
        // Si preload() avait été différé avant le premier geste, on le rejoue maintenant.
        if (api._preloadDeferred && !api._preloaded) {
          api._preloadDeferred = false;
          api.preload();
        }
      };
      for (const evt of ["pointerdown", "keydown", "touchstart", "click"]) {
        try { window.addEventListener(evt, onGesture, { once: true, passive: true }); }
        catch { try { window.addEventListener(evt, onGesture); } catch {} }
      }
    },

    init(opts = {}) {
      if (api.ctx) return;
      if (!opts.fromGesture && !opts.tryAutoplay && !api._hasGesture()) {
        api._armGesture();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      api.ctx = new AC();
      api.master = api.ctx.createGain();
      api.master.gain.value = api.masterVolume;
      api.master.connect(api.ctx.destination);
    },

    setMasterVolume(value) {
      api.masterVolume = Math.max(0, Math.min(1, Number(value) || 0));
      if (!api.master || !api.ctx) return;
      api.master.gain.setTargetAtTime(api.masterVolume, api.ctx.currentTime, 0.015);
    },

    // Nœud de gain dédié à un son (créé à la demande, branché sur le master).
    _soundGain(name) {
      if (!api.ctx || !api.master) return api.master;
      let g = api.soundGains[name];
      if (!g) {
        g = api.ctx.createGain();
        g.gain.value = api.soundMuted[name] ? 0 : Math.max(0, Math.min(1, Number(api.soundVolumes[name] ?? 1)));
        g.connect(api.master);
        api.soundGains[name] = g;
      }
      return g;
    },

    _applySoundGain(name) {
      const g = api.soundGains[name];
      if (!g || !api.ctx) return;
      const v = api.soundMuted[name] ? 0 : Math.max(0, Math.min(1, Number(api.soundVolumes[name] ?? 1)));
      try {
        g.gain.setTargetAtTime(v, api.ctx.currentTime, 0.015);
      } catch {
        try { g.gain.value = v; } catch {}
      }
    },

    // Volume individuel d'un son (0..1). Fonctionne avant init : appliqué
    // dès que le nœud de gain est créé.
    setSoundVolume(name, value) {
      api.soundVolumes[name] = Math.max(0, Math.min(1, Number(value) || 0));
      api._applySoundGain(name);
    },

    getSoundVolume(name) {
      return Math.max(0, Math.min(1, Number(api.soundVolumes[name] ?? 1)));
    },

    setSoundMuted(name, muted) {
      api.soundMuted[name] = muted === true;
      api._applySoundGain(name);
    },

    isSoundMuted(name) {
      return api.soundMuted[name] === true;
    },

    resume() {
      api._markGesture();
      api.init({ fromGesture: true });
      if (!api.ctx) return;
      if (api.ctx.state !== "running") api.ctx.resume().catch(() => {});
    },

    async load(name, url) {
      if (!api.ctx) return;
      try {
        const res = await fetch(url);
        if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
        const ab = await res.arrayBuffer();
        const buf = await api.ctx.decodeAudioData(ab);
        api.buffers[name] = buf;
      } catch (err) {
        console.warn(`[SFX] manquant: ${url}`, err?.message || err);
      }
    },

    preload() {
      if (api._preloaded) return;
      // Tente le démarrage immédiatement. Il réussit sans interaction lorsque
      // le navigateur a déjà accordé l'autoplay à ce site. Sinon les buffers
      // sont tout de même prêts et le premier vrai geste reprend le contexte.
      api.init({ tryAutoplay: true });
      if (!api.ctx) return;
      api._preloaded = true;
      if (api.ctx.state !== "running") api.ctx.resume().catch(() => {});
      if (!api._hasGesture()) api._armGesture();

      api.preloaded = Promise.all([
        api.load("pShotX1", "AUDIO/SFX_SHOT_X1.mp3"),
        api.load("pShotX2", "AUDIO/SFX_SHOT_X2.mp3"),
        api.load("pShotX3", "AUDIO/SFX_SHOT_X3.mp3"),
        api.load("pShotX4", "AUDIO/SFX_SHOT_X4.mp3"),
        api.load("pShotX6", "AUDIO/SFX_SHOT_X6.mp3"),
        api.load("pShotX0", "AUDIO/SFX_SHOT_X0.mp3"),
        api.load("pShotX0Charge", "AUDIO/SFX_SHOT_X0_CHARGE.mp3"),
        api.load("mimesisHolo", "AUDIO/MIMESIS_HOLOGRAM.mp3"),
        api.load("mimesisLaugh", "AUDIO/MIMESIS_CLONE_LAUGH.mp3"),
        api.load("retiarusCharge", "AUDIO/RETIARUS_CHARGE.mp3"),
        // GG d'hiver : début des vagues des Bonhomes Enneigées (35+).
        api.load("winterBossWave", "AUDIO/SF_SORCIERE_19.mp3"),
        api.load("sfx_shot_roquettes", "AUDIO/SFX_SHOT_ROQUETTES.mp3"),
        api.load("sfx_shot_lance_roquettes", "AUDIO/SFX_SHOT_LANCE_ROQUETTES.mp3"),
        api.load("rocketsLoadStart", "AUDIO/ROCKETSLOADSTART.mp3"),
        api.load("rocketLoad", "AUDIO/ROCKETLOAD.mp3"),
        api.load("rocketsLoaded", "AUDIO/ROCKETSLOADED.mp3"),
        api.load("pShotSab", "AUDIO/SFX_SHOT_SAB.mp3"),
        api.load("pulseIEM", "AUDIO/IEM_INSTANT.mp3"),
        api.load("ishShield", "AUDIO/BOUCLIER_INSTANT.mp3"),
        api.load("smbBomb", "AUDIO/BOMBE_INSTANT.mp3"),
        api.load("fireworkBoom0", "AUDIO/FIREWORK_0.mp3"),
        api.load("fireworkBoom1", "AUDIO/FIREWORK_1.mp3"),
        api.load("fireworkBoom2", "AUDIO/FIREWORK_2.mp3"),
        api.load("mineSlm", "AUDIO/MINE_SLM.mp3"),
        api.load("deathPlayer", "AUDIO/MORT_JOUEUR.mp3"),
        api.load("deathPlayer2", "AUDIO/MORT_JOUEUR_2.mp3"),
        api.load("respawnPlayer", "AUDIO/REAPPARITION.mp3"),
        api.load("radiationLoop", "AUDIO/RADIATION.mp3"),
        api.load("repairStart", "AUDIO/REPAIR_START.mp3"),
        api.load("repairLoop", "AUDIO/REPAIR.mp3"),
        api.load("swReady", "AUDIO/SAUT_POSSIBLE.mp3"),
        api.load("swJump", "AUDIO/SAUT_EN_COURS.mp3"),
        api.load("swDone", "AUDIO/SAUT_TERMINEE.mp3"),
        api.load("swDeny", "AUDIO/SAUT_IMPOSSIBLE.mp3"),
        api.load("shipMove", "AUDIO/SHIP_MOVE.mp3"),
        api.load("npcDeath", "AUDIO/MORT_AUTRE.mp3"),
        api.load("collect", "AUDIO/RECOLTE.mp3"),
        api.load("laserHit1", "AUDIO/LASERHIT_1.mp3"),
        api.load("laserHit2", "AUDIO/LASERHIT_2.mp3"),
        api.load("laserHit3", "AUDIO/LASER_HIT_3.mp3"),
        api.load("selectNew", "AUDIO/SELECTION_NOUVELLE.mp3"),
        api.load("selectAgain", "AUDIO/SELECTION_DEJA.mp3"),
        api.load("shieldSelected", "AUDIO/SHIELD_SELECTED.mp3"),
        api.load("shieldShimmer", "AUDIO/SHIELD_SELECTED.mp3"),
        api.load("outOfRange", "AUDIO/OUT_OF_RANGE.mp3"),
        api.load("escortX1", "AUDIO/SFX_SHOT_X1.mp3"),
        api.load("escortX2", "AUDIO/SFX_SHOT_X2.mp3"),
        api.load("escortX3", "AUDIO/SFX_SHOT_X3.mp3"),
        api.load("escortX4", "AUDIO/SFX_SHOT_X4.mp3"),
        api.load("escortX6", "AUDIO/SFX_SHOT_X6.mp3"),
        api.load("escortSab", "AUDIO/SFX_SHOT_SAB.mp3"),
      ]).catch(() => {});
    },

    play(name, opts = {}) {
      if (!api.enabled || !api.ctx) return;
      const buf = api.buffers[name];
      if (!buf) return;

      const { vol = 1, rate = 1, detune = 0, cooldown = 0, maxVoices = Infinity, cut = false } = opts;
      const now = api.ctx.currentTime;

      const last = api.last[name] ?? -999;
      if (cooldown && now - last < cooldown) return;

      // ✅ coupe immédiatement l'instance précédente avant de jouer (tirs serrés)
      if (cut) api.stop(name);

      api.active[name] = api.active[name] ?? 0;
      if (api.active[name] >= maxVoices) return;

      api.last[name] = now;
      api.active[name]++;

      const src = api.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = rate;
      src.detune.value = detune;

      const g = api.ctx.createGain();
      g.gain.value = vol;

      src.connect(g);
      g.connect(api._soundGain(name));

      const node = { src, g };
      (api.sources[name] = api.sources[name] || []).push(node);
      src.onended = () => {
        const list = api.sources[name];
        if (list) {
          const i = list.indexOf(node);
          if (i >= 0) list.splice(i, 1);
        }
        api.active[name] = Math.max(0, (api.active[name] || 1) - 1);
      };
      src.start();
    },

    // Coupe immédiatement toutes les instances en cours de lecture d'un son.
    stop(name) {      const list = api.sources[name];
      if (!list) return;
      for (const n of Array.from(list)) {
        try {
          n.src.onended = null;
          n.src.stop();
        } catch {}
      }
      api.sources[name] = [];
      api.active[name] = 0;
    },

    // Durée en secondes d'un son décodé (0 si inconnu / pas encore chargé).
    duration(name) {
      try {
        const buf = api.buffers[name];
        const d = Number(buf?.duration || 0);
        return d > 0 ? d : 0;
      } catch { return 0; }
    },

    // Atténue toutes les instances en cours d'un son en fondu, sans coupure.
    // Ne baisse jamais à 0 : `to` est le volume cible (encore audible par défaut).
    fadeOut(name, opts = {}) {
      const list = api.sources[name];
      if (!list || !list.length) return;
      const { dur = 0.35, to = 0.35 } = opts;
      const now = api.ctx.currentTime;
      for (const n of Array.from(list)) {
        try {
          const cur = Math.max(0, n.g.gain.value);
          n.g.gain.cancelScheduledValues(now);
          n.g.gain.setValueAtTime(cur, now);
          n.g.gain.linearRampToValueAtTime(Math.min(cur, to), now + dur);
        } catch {}
      }
      api.active[name] = 0;
    },

    // Boucle sonore avec crossfade : chaque copie démarre légèrement avant la fin
    // de la précédente et se fond avec elle, ce qui élimine les coupures
    // perceptibles au point de boucle des MP3 non bouclables.
    // Toutes les copies sont identiques : aucune différence audible au démarrage.
    loop(name, opts = {}) {
      if (!api.enabled || !api.ctx) return;
      if (api.loops[name]) return;
      const buf = api.buffers[name];
      if (!buf) return;

      const { vol = 1, rate = 1, fadeIn = 0.3, crossfade = 0.18, instantFirst = false } = opts;
      const dur = buf.duration;
      const step = Math.max(0.05, dur - crossfade);
      const xfade = Math.min(crossfade, step * 0.9);
      const now = api.ctx.currentTime;

      const state = {
        nodes: [],
        vol,
        step,
        xfade,
        nextAt: now + Math.max(0.02, fadeIn),
        fadeOut: 0.3,
        keeper: null,
        stopped: false,
        first: true,
      };

      const spawn = (when) => {
        const src = api.ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.value = rate;
        const g = api.ctx.createGain();
        // ✅ première copie : volume total immédiat (aucun fondu d'entrée)
        if (state.first && instantFirst) {
          g.gain.setValueAtTime(vol, when);
        } else {
          g.gain.setValueAtTime(0, when);
          g.gain.linearRampToValueAtTime(vol, when + xfade);
        }
        g.gain.setValueAtTime(vol, when + dur - xfade);
        g.gain.linearRampToValueAtTime(0, when + dur);
        src.connect(g);
        g.connect(api._soundGain(name));
        src.start(when);
        src.stop(when + dur + 0.02);
        const node = { src, g };
        state.nodes.push(node);
        state.first = false;
        src.onended = () => {
          const i = state.nodes.indexOf(node);
          if (i >= 0) state.nodes.splice(i, 1);
        };
      };

      api.loops[name] = state;

      const scheduleAhead = () => {
        if (api.loops[name] !== state || state.stopped) return;
        const horizon = api.ctx.currentTime + 8;
        while (state.nextAt < horizon) {
          spawn(state.nextAt);
          state.nextAt += state.step;
        }
        state.keeper = window.setTimeout(scheduleAhead, 1000);
      };
      scheduleAhead();
    },

    // Arrête une boucle, avec fondu de sortie si demandé (0 = coupure instantanée).
    stopLoop(name, opts = {}) {
      const l = api.loops[name];
      if (!l) return;
      if (l.stopped) return;
      l.stopped = true;

      if (l.keeper) {
        clearTimeout(l.keeper);
        l.keeper = null;
      }

      const { fadeOut } = opts;
      const f = Number.isFinite(fadeOut) ? fadeOut : l.fadeOut;
      const now = api.ctx.currentTime;

      for (const n of l.nodes) {
        try {
          if (f > 0) {
            n.g.gain.cancelScheduledValues(now);
            n.g.gain.setValueAtTime(Math.max(0, n.g.gain.value), now);
            n.g.gain.linearRampToValueAtTime(0, now + f);
          }
        } catch {}
      }
      for (const n of l.nodes) {
        try {
          if (f > 0) n.src.stop(now + f + 0.02);
          else n.src.stop();
        } catch {}
      }

      delete api.loops[name];
    },

    // Joue `nameA` puis, à `crossAt` (fraction de la durée de A, ex: 0.5 = moitié),
    // démarre `nameB` en diminuant progressivement le volume de A (fondu croisé).
    crossfade(nameA, nameB, opts = {}) {
      if (!api.enabled || !api.ctx) return;
      const bufA = api.buffers[nameA];
      if (!bufA) return;

      const bufB = nameB ? api.buffers[nameB] : null;
      if (!bufB) {
        api.play(nameA, opts);
        return;
      }

      const { vol = 1, rate = 1, crossAt = 0.5 } = opts;
      const now = api.ctx.currentTime;
      const durA = bufA.duration;

      const lead = Math.max(0.001, durA * Math.max(0, Math.min(1, crossAt)));
      const tCross = now + durA * crossAt;
      const fade = Math.max(0.05, durA - durA * crossAt);

      api.active[nameA] = (api.active[nameA] ?? 0) + 1;
      api.active[nameB] = (api.active[nameB] ?? 0) + 1;

      try {
        const srcA = api.ctx.createBufferSource();
        srcA.buffer = bufA;
        srcA.playbackRate.value = rate;
        const gA = api.ctx.createGain();
        srcA.connect(gA);
        gA.connect(api._soundGain(nameA));
        gA.gain.setValueAtTime(vol, now);
        gA.gain.linearRampToValueAtTime(0, tCross + fade);
        srcA.start(now);
        srcA.stop(now + durA + 0.05);
        const nodeA = { src: srcA, g: gA };
        (api.sources[nameA] = api.sources[nameA] || []).push(nodeA);
        srcA.onended = () => {
          const list = api.sources[nameA];
          if (list) {
            const i = list.indexOf(nodeA);
            if (i >= 0) list.splice(i, 1);
          }
          api.active[nameA] = Math.max(0, (api.active[nameA] || 1) - 1);
        };

        const srcB = api.ctx.createBufferSource();
        srcB.buffer = bufB;
        srcB.playbackRate.value = rate;
        const gB = api.ctx.createGain();
        srcB.connect(gB);
        gB.connect(api._soundGain(nameB));
        gB.gain.setValueAtTime(vol, tCross);
        srcB.start(tCross);
        const nodeB = { src: srcB, g: gB };
        (api.sources[nameB] = api.sources[nameB] || []).push(nodeB);
        srcB.onended = () => {
          const list = api.sources[nameB];
          if (list) {
            const i = list.indexOf(nodeB);
            if (i >= 0) list.splice(i, 1);
          }
          api.active[nameB] = Math.max(0, (api.active[nameB] || 1) - 1);
        };
      } catch {
        api.active[nameA] = Math.max(0, (api.active[nameA] || 1) - 1);
        api.active[nameB] = Math.max(0, (api.active[nameB] || 1) - 1);
      }
    },
  };

  return api;
}
