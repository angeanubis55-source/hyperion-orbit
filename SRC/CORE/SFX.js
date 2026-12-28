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
  "pcannonShot",
  "petActivation",
  "petDeactivation",
  "petDestruction",
  "petLevelUp",
  "petHealing",
  "petCommand",
  "petError",
  "petBeep1", "petBeep2", "petBeep3", "petBeep4", "petBeep5", "petBeep6", "petBeep7", "petBeep8",
  // Tirs des NPC (sons officiels par famille, comme salvo → soundID du client).
  "npcShotX1", "npcShotX2", "npcShotX3", "npcShotX4", "npcShotJob",
  "npcShotNettel", "npcShotProtegit", "npcShotCrystal", "npcShotSaimon", "npcShotDevolarium", "npcShotHitac",
  "playerLevelUp",
  "ambience",
  "shieldRecharge",
  "questFinished", "questStep", "questWindow", "achievement",
  "aegisHpRepair", "aegisShieldRecharge", "aegisHealingPod",
  "citadelDrawFire", "citadelFortifyStart", "citadelFortifyStop", "citadelProtect", "citadelTravel",
  "spearheadCloak", "spearheadJamx", "spearheadMark", "spearheadMinimap",
  "lightningStart", "hyperionStart", "hyperionEnd",
  "pirateKamikaze", "pirateHeal", "pirateInvincibility", "pirateSpawn",
  "hitacEngine", "hitacCall", "hitacRelease",
  "slotMove", "cooldownExceeded", "chatSignal", "questGiverAppear",
  "driveShotStart", "driveShotEnd", "questFailed",
  "baseHangar", "baseRefinery", "baseRepairInstant",
]);

export function createSFX() {
  const api = {
    ctx: null,
    master: null,
    // Fondu global (mort : tous les sons s'éteignent), après le master.
    fade: null,
    fadeLevel: 1,
    // Sons que fadeTo() ne coupe pas (branchés sur masterKeep).
    fadeExempt: new Set(["deathPlayer", "deathPlayer2"]),
buffers: Object.create(null),
    // Variantes officielles d'un même son : une est tirée au hasard à
    // chaque play() (comme AudioMultiPattern du client d'origine).
    variants: Object.create(null),
    // Sons sans réglage propre : ils suivent le volume/muet d'un autre son
    // (RB-214 et JOB-100 suivent la ligne "Tirs laser" via pShotX1).
    gainAlias: Object.freeze({ pShotRb: "pShotX1", escortRb: "escortX1", pShotJob: "pShotX1", escortJob: "escortX1",
      petShotX1: "pShotX1", petShotX2: "pShotX2", petShotX3: "pShotX3", petShotX4: "pShotX4",
      petShotX6: "pShotX6", petShotSab: "pShotSab", petShotRb: "pShotX1", petShotJob: "pShotX1" }),
    // Tirs de mon P.E.T : mêmes fichiers que mes tirs (aucun rechargement),
    // mais clés à part pour que mes tirs ne coupent pas les siens.
    bufferAlias: Object.freeze({ petShotX1: "pShotX1", petShotX2: "pShotX2", petShotX3: "pShotX3", petShotX4: "pShotX4",
      petShotX6: "pShotX6", petShotSab: "pShotSab", petShotRb: "pShotRb", petShotJob: "pShotJob",
      // Tirs NPC standards : mêmes fichiers que les lasers joueur.
      npcShotX1: "pShotX1", npcShotX2: "pShotX2", npcShotX3: "pShotX3", npcShotX4: "pShotX4", npcShotJob: "pShotJob" }),
    last: Object.create(null),
    active: Object.create(null),
    sources: Object.create(null),
    loops: Object.create(null),
    // Sons exclusifs (Set de noms) : seuls ceux-là sont joués (ex. spectacle
    // de feux d'artifice). null = tous les sons.
    exclusive: null,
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
      api.fade = api.ctx.createGain();
      api.fade.gain.value = api.fadeLevel;
      api.master.connect(api.fade);
      api.fade.connect(api.ctx.destination);
      // Sons hors coupure (mort du joueur) : même volume général, mais pas
      // de nœud fade — fadeTo(0) les laisse jouer jusqu'au bout.
      api.masterKeep = api.ctx.createGain();
      api.masterKeep.gain.value = api.masterVolume;
      api.masterKeep.connect(api.ctx.destination);
    },

    // Fondu de tous les sons vers `level` (0..1) en `seconds` (0 = aussitôt).
    fadeTo(level, seconds = 0) {
      api.fadeLevel = Math.max(0, Math.min(1, Number(level) || 0));
      if (!api.fade || !api.ctx) return;
      const g = api.fade.gain;
      const now = api.ctx.currentTime;
      try {
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        if (seconds > 0) g.linearRampToValueAtTime(api.fadeLevel, now + seconds);
        else g.setValueAtTime(api.fadeLevel, now);
      } catch {
        try { g.value = api.fadeLevel; } catch {}
      }
    },

    setMasterVolume(value) {
      api.masterVolume = Math.max(0, Math.min(1, Number(value) || 0));
      if (!api.master || !api.ctx) return;
      api.master.gain.setTargetAtTime(api.masterVolume, api.ctx.currentTime, 0.015);
      try { api.masterKeep?.gain.setTargetAtTime(api.masterVolume, api.ctx.currentTime, 0.015); } catch {}
    },

    // Nœud de gain dédié à un son (créé à la demande, branché sur le master).
    _soundGain(name) {
      if (!api.ctx || !api.master) return api.master;
      name = api.gainAlias[name] || name;
      let g = api.soundGains[name];
      if (!g) {
        g = api.ctx.createGain();
        g.gain.value = api.soundMuted[name] ? 0 : Math.max(0, Math.min(1, Number(api.soundVolumes[name] ?? 1)));
        g.connect(api.fadeExempt.has(name) && api.masterKeep ? api.masterKeep : api.master);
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

    // Charge plusieurs fichiers pour une même clé ; play() en tire un au hasard.
    async loadVariants(name, urls) {
      if (!api.ctx) return;
      const list = [];
      for (const url of urls) {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
          list.push(await api.ctx.decodeAudioData(await res.arrayBuffer()));
        } catch (err) {
          console.warn(`[SFX] manquant: ${url}`, err?.message || err);
        }
      }
      if (!list.length) return;
      api.variants[name] = list;
      api.buffers[name] = list[0];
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
        // Tirs laser : 3 variantes officielles (laser0_*, laser1_*, absorber*, laser7_*).
        api.loadVariants("pShotX1", ["AUDIO/SFX_SHOT_X1.mp3", "AUDIO/SFX_SHOT_X1_2.mp3", "AUDIO/SFX_SHOT_X1_3.mp3"]),
        api.loadVariants("pShotX2", ["AUDIO/SFX_SHOT_X2.mp3", "AUDIO/SFX_SHOT_X2_2.mp3", "AUDIO/SFX_SHOT_X2_3.mp3"]),
        api.loadVariants("pShotRb", ["AUDIO/SFX_SHOT_RB_1.mp3", "AUDIO/SFX_SHOT_RB_2.mp3", "AUDIO/SFX_SHOT_RB_3.mp3"]),
        // JOB-100 : laser5 officiel (laser jaune, inutilisé par les munitions d'origine).
        api.loadVariants("pShotJob", ["AUDIO/SFX_SHOT_JOB_1.mp3", "AUDIO/SFX_SHOT_JOB_2.mp3", "AUDIO/SFX_SHOT_JOB_3.mp3"]),
        api.load("pShotX3", "AUDIO/SFX_SHOT_X3.mp3"),
        api.load("pShotX4", "AUDIO/SFX_SHOT_X4.mp3"),
        api.load("pShotX6", "AUDIO/SFX_SHOT_X6.mp3"),
        api.load("pShotX0", "AUDIO/SFX_SHOT_X0.mp3"),
        api.load("pShotX0Charge", "AUDIO/SFX_SHOT_X0_CHARGE.mp3"),
        api.load("mimesisHolo", "AUDIO/MIMESIS_HOLOGRAM.mp3"),
        api.load("mimesisLaugh", "AUDIO/MIMESIS_CLONE_LAUGH.mp3"),
        api.load("retiarusCharge", "AUDIO/RETIARUS_CHARGE.mp3"),
        // GG d'hiver : début des vagues des Bonhomes Enneigées (40+).
        api.load("winterBossWave", "AUDIO/SF_SORCIERE_19.mp3"),
        // Canon à particules : tir officiel (client Unity, son 144), le même pour tous.
        api.load("pcannonShot", "AUDIO/PCANNON_SHOT.wav"),
        // P.E.T : sons officiels (petSounds), seulement pour mon P.E.T.
        api.load("petActivation", "AUDIO/PET_ACTIVATION.mp3"),
        api.load("petDeactivation", "AUDIO/PET_DEACTIVATION.mp3"),
        api.load("petDestruction", "AUDIO/PET_DESTRUCTION.mp3"),
        api.load("petLevelUp", "AUDIO/PET_LEVELUP.mp3"),
        api.load("petHealing", "AUDIO/PET_HEALING.mp3"),
        api.load("petCommand", "AUDIO/PET_COMMAND.mp3"),
        api.load("petError", "AUDIO/PET_ERROR.mp3"),
        // P.E.T : bips officiels (beeping1..8), compte à rebours du G-KK.
        ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => api.load(`petBeep${i}`, `AUDIO/PET_BEEP_${i}.mp3`)),
        // Tirs des NPC par famille (nettel, protegit, crystal, saimon : 3 variantes).
        api.loadVariants("npcShotNettel", ["AUDIO/NPC_SHOT_NETTEL_1.mp3", "AUDIO/NPC_SHOT_NETTEL_2.mp3", "AUDIO/NPC_SHOT_NETTEL_3.mp3"]),
        api.loadVariants("npcShotProtegit", ["AUDIO/NPC_SHOT_PROTEGIT_1.mp3", "AUDIO/NPC_SHOT_PROTEGIT_2.mp3", "AUDIO/NPC_SHOT_PROTEGIT_3.mp3"]),
        api.loadVariants("npcShotCrystal", ["AUDIO/NPC_SHOT_CRYSTAL_1.mp3", "AUDIO/NPC_SHOT_CRYSTAL_2.mp3", "AUDIO/NPC_SHOT_CRYSTAL_3.mp3"]),
        api.loadVariants("npcShotSaimon", ["AUDIO/NPC_SHOT_SAIMON_1.mp3", "AUDIO/NPC_SHOT_SAIMON_2.mp3", "AUDIO/NPC_SHOT_SAIMON_3.mp3"]),
        api.load("npcShotDevolarium", "AUDIO/NPC_SHOT_DEVOLARIUM.mp3"),
        api.load("npcShotHitac", "AUDIO/HITAC_CANNON.mp3"),
        api.load("playerLevelUp", "AUDIO/PLAYER_LEVELUP.mp3"),
        api.load("ambience", "AUDIO/AMBIANCE_INFINI.mp3"),
        api.load("shieldRecharge", "AUDIO/RECHARGEMENT_BOUCLIER.mp3"),
        api.load("questFinished", "AUDIO/QUEST_FINISHED.mp3"),
        api.load("questStep", "AUDIO/QUEST_STEP.mp3"),
        api.load("questWindow", "AUDIO/QUEST_WINDOW.mp3"),
        api.load("achievement", "AUDIO/ACHIEVEMENT.mp3"),
        api.load("aegisHpRepair", "AUDIO/AEGIS_HP_REPAIR.mp3"),
        api.load("aegisShieldRecharge", "AUDIO/AEGIS_SHIELD_RECHARGE.mp3"),
        api.load("aegisHealingPod", "AUDIO/AEGIS_HEALING_POD.mp3"),
        api.load("citadelDrawFire", "AUDIO/CITADEL_DRAW_FIRE.mp3"),
        api.load("citadelFortifyStart", "AUDIO/CITADEL_FORTIFY_START.mp3"),
        api.load("citadelFortifyStop", "AUDIO/CITADEL_FORTIFY_STOP.mp3"),
        api.load("citadelProtect", "AUDIO/CITADEL_PROTECT.mp3"),
        api.load("citadelTravel", "AUDIO/CITADEL_TRAVEL.mp3"),
        api.load("spearheadCloak", "AUDIO/SPEARHEAD_CLOAK.mp3"),
        api.load("spearheadJamx", "AUDIO/SPEARHEAD_JAMX.mp3"),
        api.load("spearheadMark", "AUDIO/SPEARHEAD_MARK.mp3"),
        api.load("spearheadMinimap", "AUDIO/SPEARHEAD_MINIMAP.mp3"),
        api.load("lightningStart", "AUDIO/LIGHTNING_START.mp3"),
        api.load("hyperionStart", "AUDIO/HYPERION_START.mp3"),
        api.load("hyperionEnd", "AUDIO/HYPERION_END.mp3"),
        api.load("pirateKamikaze", "AUDIO/PIRATE_KAMIKAZE.mp3"),
        api.load("pirateHeal", "AUDIO/PIRATE_HEAL.mp3"),
        api.load("pirateInvincibility", "AUDIO/PIRATE_INVINCIBILITY.mp3"),
        api.load("pirateSpawn", "AUDIO/PIRATE_SPAWN.mp3"),
        api.load("hitacEngine", "AUDIO/HITAC_ENGINE_LOOP.mp3"),
        api.load("hitacCall", "AUDIO/HITAC_CALL.mp3"),
        api.load("hitacRelease", "AUDIO/HITAC_RELEASE_MINION.mp3"),
        api.load("slotMove", "AUDIO/UI_SLOT_MOVE.mp3"),
        api.load("cooldownExceeded", "AUDIO/UI_COOLDOWN_EXCEEDED.mp3"),
        api.loadVariants("chatSignal", ["AUDIO/CHAT_SIGNAL_1.mp3", "AUDIO/CHAT_SIGNAL_2.mp3", "AUDIO/CHAT_SIGNAL_3.mp3"]),
        api.load("questGiverAppear", "AUDIO/QUEST_GIVER_APPEAR.mp3"),
        api.load("driveShotStart", "AUDIO/DRIVE_SHOT_START.mp3"),
        api.load("driveShotEnd", "AUDIO/DRIVE_SHOT_END.mp3"),
        api.load("questFailed", "AUDIO/QUEST_FAILED.mp3"),
        api.load("baseHangar", "AUDIO/BASE_HANGAR.mp3"),
        api.load("baseRefinery", "AUDIO/BASE_REFINERY.mp3"),
        api.load("baseRepairInstant", "AUDIO/BASE_REPAIR_INSTANT.mp3"),
        api.load("sfx_shot_roquettes", "AUDIO/SFX_SHOT_ROQUETTES.mp3"),
        api.load("sfx_shot_lance_roquettes", "AUDIO/SFX_SHOT_LANCE_ROQUETTES.mp3"),
        api.load("rocketsLoadStart", "AUDIO/ROCKETSLOADSTART.mp3"),
        api.load("rocketLoad", "AUDIO/ROCKETLOAD.mp3"),
        api.load("rocketsLoaded", "AUDIO/ROCKETSLOADED.mp3"),
        api.loadVariants("pShotSab", ["AUDIO/SFX_SHOT_SAB.mp3", "AUDIO/SFX_SHOT_SAB_2.mp3", "AUDIO/SFX_SHOT_SAB_3.mp3"]),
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
        api.loadVariants("escortX1", ["AUDIO/SFX_SHOT_X1.mp3", "AUDIO/SFX_SHOT_X1_2.mp3", "AUDIO/SFX_SHOT_X1_3.mp3"]),
        api.loadVariants("escortX2", ["AUDIO/SFX_SHOT_X2.mp3", "AUDIO/SFX_SHOT_X2_2.mp3", "AUDIO/SFX_SHOT_X2_3.mp3"]),
        api.loadVariants("escortRb", ["AUDIO/SFX_SHOT_RB_1.mp3", "AUDIO/SFX_SHOT_RB_2.mp3", "AUDIO/SFX_SHOT_RB_3.mp3"]),
        api.loadVariants("escortJob", ["AUDIO/SFX_SHOT_JOB_1.mp3", "AUDIO/SFX_SHOT_JOB_2.mp3", "AUDIO/SFX_SHOT_JOB_3.mp3"]),
        api.load("escortX3", "AUDIO/SFX_SHOT_X3.mp3"),
        api.load("escortX4", "AUDIO/SFX_SHOT_X4.mp3"),
        api.load("escortX6", "AUDIO/SFX_SHOT_X6.mp3"),
        api.loadVariants("escortSab", ["AUDIO/SFX_SHOT_SAB.mp3", "AUDIO/SFX_SHOT_SAB_2.mp3", "AUDIO/SFX_SHOT_SAB_3.mp3"]),
      ]).catch(() => {});
    },

    // Ne laisse passer que `names` (null = tout) ; coupe aussitôt les autres
    // sons et boucles en cours (fondu court).
    setExclusive(names) {
      api.exclusive = names ? new Set(names) : null;
      if (!api.exclusive) return;
      for (const name of Object.keys(api.loops)) {
        if (!api.exclusive.has(name)) { try { api.stopLoop(name, { fadeOut: 0.3 }); } catch {} }
      }
      for (const name of Object.keys(api.sources)) {
        if (!api.exclusive.has(name)) { try { api.stop(name); } catch {} }
      }
    },

    play(name, opts = {}) {
      if (!api.enabled || !api.ctx) return;
      if (api.exclusive && !api.exclusive.has(name)) return;
      const bname = api.bufferAlias[name] || name;
      const pool = api.variants[bname];
      const buf = pool && pool.length > 1 ? pool[Math.floor(Math.random() * pool.length)] : api.buffers[bname];
      if (!buf) return;

      const { vol = 1, rate = 1, detune = 0, cooldown = 0, maxVoices = Infinity, cut = false, pan = 0 } = opts;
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
      // Stéréo (-1 gauche .. 1 droite) pour les sons positionnés.
      const p = Math.max(-1, Math.min(1, Number(pan) || 0));
      if (p && typeof api.ctx.createStereoPanner === "function") {
        const panner = api.ctx.createStereoPanner();
        panner.pan.value = p;
        g.connect(panner);
        panner.connect(api._soundGain(name));
      } else {
        g.connect(api._soundGain(name));
      }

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
      if (api.exclusive && !api.exclusive.has(name)) return;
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
        bus: null,
        panner: null,
      };
      // Bus de la boucle : niveau / stéréo réglables en direct (loopLevel).
      try {
        state.bus = api.ctx.createGain();
        state.bus.gain.value = 1;
        if (typeof api.ctx.createStereoPanner === "function") {
          state.panner = api.ctx.createStereoPanner();
          state.bus.connect(state.panner);
          state.panner.connect(api._soundGain(name));
        } else {
          state.bus.connect(api._soundGain(name));
        }
      } catch { state.bus = null; state.panner = null; }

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
        g.connect(state.bus || api._soundGain(name));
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

    // Niveau (0..1) et stéréo (-1..1) d'une boucle en cours, en douceur.
    loopLevel(name, level = 1, pan = 0) {
      const l = api.loops[name];
      if (!l || l.stopped || !l.bus || !api.ctx) return;
      const now = api.ctx.currentTime;
      try { l.bus.gain.setTargetAtTime(Math.max(0, Math.min(1, Number(level) || 0)), now, 0.08); } catch {}
      if (l.panner) {
        try { l.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, Number(pan) || 0)), now, 0.08); } catch {}
      }
    },

    isLooping(name) {
      const l = api.loops[name];
      return !!(l && !l.stopped);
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
