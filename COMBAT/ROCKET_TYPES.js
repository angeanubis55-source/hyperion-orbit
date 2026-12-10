// COMBAT/ROCKET_TYPES.js
"use strict";

// Roquettes tirables façon DarkOrbit : stock consommable.
// Le lance-roquettes est natif sur le vaisseau : aucun équipement requis.
// Seule la roquette ACTIVE est tirée (touche F / bouton RKT) ; la touche G
// passe à la suivante possédée.
//
// 24 types officiels (darkorbitwiki.com, dégâts/effets/cooldowns) :
// standards (tir manuel) : R-310, PLT-2021, PLT-2026, PLT-3030, DCR-250,
//   PLD-8, BDR-1211, WIZ-X, R-IC3 (gel 2 s), RC-100 (gel 3 s), SR-5
//   (vol bouclier 80000, 50 % reversés), AGT-500, SP-100X (perce-bouclier),
//   K-300M (slow + précision) ;
// munitions de lance-roquettes (pas de tir manuel pour l'instant) : ECO-10,
//   UBR-100, CBR, SAR-01, SAR-02, HSTRM-01, PIR-100, BDR-1212, SHG-01
//   (5000, perce 50 %), SHG-02 (7500, perce 75 %).
// Les roquettes spéciales ont chacune leur propre cooldown : WIZ-X 15 s ;
// DCR-250, PLD-8, R-IC3, RC-100, SR-5, AGT-500, SP-100X et K-300M 30 s.
// Les standards partagent la cadence manuelle de 1 s. Pas de bonus Agatus sur AGT-500 (pas de PNJ
// Agatus), pas de self-slow SR-5 ni de changement d'apparence WIZ-X
// (cosmétique, libellé seul), son BDR-1211 standard (soundID 88 introuvable).
// BDR-1212 réutilise l'icône BDR-1211 (aucune icône ammo officielle).
//
// Sprites :
//   - boutique : /COMBAT/ROCKET_SPRITES/<file>.png (CDN officiel darkorbit-22,
//     vérifié byte-identique via resource_items.xml ; DCR/PLD sans CDN gardés).
//   - ingame   : COMBAT/MUNITIONS/<id>.png = images officielles extraites des
//     rocketN.swf (Darkorbit_Download) via FFDec. Mapping validé par l'enum du
//     main.swf (R310,PLT_2026,PLT_2021,PLT_3030,PLD_8,HSTRM01,UBR100,ECO10,
//     ECO10_CPU,DCR_250,BDR_1211,SAR_01,SAR_02,CBR,BDR_1212,R_IC3,PIR_100)
//     croisé avec les couleurs des icônes boutique :
//     R310=r1, PLT2026=r2, PLT2021=r3, PLT3030=r4, PLD8=r5, DCR250=r6,
//     HSTRM01=r9, UBR100=r10, BDR1211=r11, SAR01=r12, SAR02=r13, CBR=r14,
//     ECO10=r20 (bleu), PIR100=r22.

function def(id, name, short, file, damage, cooldown, packPrice, manual = true, packSize = 1000, effect = null) {
  return Object.freeze({ id, name, short, file, damage, cooldown, packPrice, packSize, manual, effect: effect ? Object.freeze(effect) : null });
}

export const ROCKET_TYPES = Object.freeze({
  // Standards : tirables au lanceur natif (ESPACE).
  r310: def("r310", "Roquette R-310", "310", "R-310_100X100.png", 1000, 1.0, 100000),
  plt2021: def("plt2021", "Roquette PLT-2021", "021", "PLT-2021_100X100.png", 4000, 1.0, 400000),
  // OBR-100 (custom) : base PLT-2021 (4000, 1 s, 400 000 le pack), dégâts x16
  // contre les NPC Ultra de la X-BL (NPC/NPC_MINDFIRE.js : isUltraNpcType).
  // En vol : sprite PLT-2021 recoloré gris / violet (COMBAT/MUNITIONS/OBR100.png).
  obr100: def("obr100", "Roquette OBR-100", "OBR", "OBR-100_100X100.png", 4000, 1.0, 9000000, true, 1000, { ultraMult: 16 }),
  plt2026: def("plt2026", "Roquette PLT-2026", "026", "PLT-2026_100X100.png", 2000, 1.0, 200000),
  plt3030: def("plt3030", "Roquette PLT-3030", "030", "PLT-3030_100X100.png", 6000, 1.0, 600000),
  dcr250: def("dcr250", "Roquette DCR-250", "DCR", "DCR-250_100X100.png", 0, 30, 120000, true, 1000, { slowPct: 30, duration: 5 }),
  pld8: def("pld8", "Roquette PLD-8", "PLD", "PLD-8_100X100.png", 0, 30, 900000, true, 1000, { accuracyPenaltyPct: 40, duration: 5 }),
  bdr1211: def("bdr1211", "Roquette BDR-1211", "BDR", "BDR-1211_100X100.png", 7500, 1.0, 750000),
  wizx: def("wizx", "Roquette WIZ-X", "WIZ", "WIZ-X_100X100.png", 0, 15, 200000, true, 1000, { appearance: true }),
  ric3: def("ric3", "Roquette R-IC3", "IC3", "R-IC3_100X100.png", 0, 30, 1500000, true, 1000, { freezeSec: 2 }),
  rc100: def("rc100", "Roquette RC-100", "RC", "RC-100_100X100.png", 0, 30, 1500000, true, 1000, { freezeSec: 3 }),
  sr5: def("sr5", "Roquette SR-5", "SR5", "SR-5_100X100.png", 0, 30, 2800000, true, 1000, { shieldDrain: 80000, leechPct: 0.5 }),
  agt500: def("agt500", "Roquette AGT-500", "AGT", "AGT-500_100X100.png", 25000, 30, 2500000),
  sp100x: def("sp100x", "Roquette SP-100X", "SPX", "SP-100X_100X100.png", 7200, 30, 7200000, true, 1000, { pierceShield: true }),
  k300m: def("k300m", "Roquette K-300M", "K3M", "K-300M_100X100.png", 0, 30, 1200000, true, 1000, { slowPct: 20, accuracyPenaltyPct: 5, duration: 2 }),
  // Lance-roquettes : pas de tir manuel pour l'instant (mécanique à venir).
  eco10: def("eco10", "Roquette ECO-10", "ECO", "ECO-10_100X100.png", 2000, 3.0, 2000000, false),
  pir100: def("pir100", "Roquette PIR-100", "PIR", "PIR-100_100X100.png", 3500, 3.5, 3500000, false, 1000, { shieldDrain: 2500 }),
  bdr1212: def("bdr1212", "Roquette BDR-1212", "BD2", "BDR-1212_100X100.png", 4000, 3.5, 4000000, false),
  shg01: def("shg01", "Roquette SHG-01", "SH1", "SHG-01_100X100.png", 5000, 3.5, 5000000, false, 1000, { piercePct: 0.5 }),
  shg02: def("shg02", "Roquette SHG-02", "SH2", "SHG-02_100X100.png", 7500, 3.5, 7500000, false, 1000, { piercePct: 0.75 }),
  ubr100: def("ubr100", "Roquette UBR-100", "UBR", "UBR-100_100X100.png", 7500, 3.5, 7500000, false),
  cbr: def("cbr", "Roquette CBR", "CBR", "CBR_100X100.png", 3000, 3.0, 3000000, false, 1000, { shieldDrain: 3000 }),
  sar01: def("sar01", "Roquette SAR-01", "SA1", "SAR-01_100X100.png", 0, 3.0, 500000, false, 1000, { shieldDrain: 1000 }),
  sar02: def("sar02", "Roquette SAR-02", "SA2", "SAR-02_100X100.png", 0, 3.5, 2000000, false, 1000, { shieldDrain: 4000 }),
  hstrm01: def("hstrm01", "Roquette HSTRM-01", "HST", "HSTRM-01_100X100.png", 4000, 4.0, 4000000, false),
});

export const ROCKET_IDS = Object.freeze(Object.keys(ROCKET_TYPES));

export function getRocketType(id) {
  return ROCKET_TYPES[String(id || "").toLowerCase()] || null;
}

export function rocketEffectLabel(rocketOrId) {
  const rocket = typeof rocketOrId === "string" ? getRocketType(rocketOrId) : rocketOrId;
  if (!rocket) return "Effet inconnu";
  const format = (value) => Math.round(Number(value) || 0).toLocaleString("fr-FR");
  const effect = rocket.effect || null;
  if (effect?.appearance) return "Change l'apparence du vaisseau ciblé (visuel uniquement)";
  if (effect?.freezeSec) {
    const base = `Immobilise (gel) la cible pendant ${format(effect.freezeSec)} s`;
    return rocket.damage > 0 ? `${format(rocket.damage)} dégâts + ${base.toLowerCase()}` : base;
  }
  if (effect?.pierceShield) return `${format(rocket.damage)} dégâts directement à la coque (ignore le bouclier)`;
  if (effect?.piercePct) return `${format(rocket.damage)} dégâts dont ${format(effect.piercePct * 100)} % traversent le bouclier`;
  if (effect?.shieldDrain && effect?.leechPct) {
    return `Vole ${format(effect.shieldDrain)} de bouclier par roquette, dont ${format(effect.leechPct * 100)} % rechargent ton bouclier`;
  }
  if (effect?.slowPct && effect?.accuracyPenaltyPct) {
    return `Ralentit de ${format(effect.slowPct)} % et réduit la précision de ${format(effect.accuracyPenaltyPct)} % pendant ${format(effect.duration)} s`;
  }
  if (effect?.slowPct) return `Ralentit la cible de ${format(effect.slowPct)} % pendant ${format(effect.duration)} s`;
  if (effect?.accuracyPenaltyPct) return `Précision de la cible réduite de ${format(effect.accuracyPenaltyPct)} % pendant ${format(effect.duration)} s`;
  if (effect?.shieldDrain && rocket.damage > 0) {
    return `${format(rocket.damage)} dégâts + ${format(effect.shieldDrain)} de bouclier volé par roquette`;
  }
  if (effect?.shieldDrain) return `Vole ${format(effect.shieldDrain)} de bouclier par roquette`;
  if (effect?.ultraMult) return `${format(rocket.damage)} dégâts par roquette, x${format(effect.ultraMult)} contre les NPC Ultra de la X-BL`;
  return `${format(rocket.damage)} dégâts par roquette`;
}

export function rocketDescription(rocketOrId) {
  const rocket = typeof rocketOrId === "string" ? getRocketType(rocketOrId) : rocketOrId;
  if (!rocket) return "Roquette inconnue.";
  if (rocket.manual === false) return `${rocketEffectLabel(rocket)}.`;
  const cooldown = Number(rocket.cooldown) || 0;
  // Seules les recharges longues (30 s) sont affichées.
  if (cooldown < 30) return `${rocketEffectLabel(rocket)}.`;
  const cooldownLabel = cooldown.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
  return `${rocketEffectLabel(rocket)}.\nTemps de recharge : ${cooldownLabel} s.`;
}

export function rocketShopIcon(id) {
  const r = getRocketType(id);
  return r ? `/COMBAT/ROCKET_SPRITES/${r.file}` : null;
}

// Icones CONTROL_MENU (officielles) pour dock/slots/HUD : la boutique garde
// rocketShopIcon. Sans correspondance (SHG-01/02) -> fallback boutique.
const ROCKET_DOCK_ICONS = Object.freeze({
  r310: "ASSETS/CONTROL_MENU/ammunition_rocket_r-310.png",
  plt2021: "ASSETS/CONTROL_MENU/ammunition_rocket_plt-2021.png",
  plt2026: "ASSETS/CONTROL_MENU/ammunition_rocket_plt-2026.png",
  plt3030: "ASSETS/CONTROL_MENU/ammunition_rocket_plt-3030.png",
  dcr250: "ASSETS/CONTROL_MENU/ammunition_specialammo_dcr-250.png",
  pld8: "ASSETS/CONTROL_MENU/ammunition_specialammo_pld-8.png",
  bdr1211: "ASSETS/CONTROL_MENU/ammunition_rocket_bdr-1211.png",
  wizx: "ASSETS/CONTROL_MENU/ammunition_specialammo_wiz-x.png",
  ric3: "ASSETS/CONTROL_MENU/ammunition_specialammo_r-ic3.png",
  rc100: "ASSETS/CONTROL_MENU/ammunition_specialammo_rc-100.png",
  sr5: "ASSETS/CONTROL_MENU/ammunition_specialammo_sr-5.png",
  agt500: "ASSETS/CONTROL_MENU/ammunition_rocket_agt-500.png",
  sp100x: "ASSETS/CONTROL_MENU/ammunition_specialammo_sp-100x.png",
  k300m: "ASSETS/CONTROL_MENU/ammunition_specialammo_k-300m.png",
  eco10: "ASSETS/CONTROL_MENU/ammunition_rocketlauncher_eco-10.png",
  pir100: "ASSETS/CONTROL_MENU/ammunition_rocketlauncher_pir-100.png",
  bdr1212: "ASSETS/CONTROL_MENU/ammunition_rocket_bdr-1212.png",
  ubr100: "ASSETS/CONTROL_MENU/ammunition_rocketlauncher_ubr-100.png",
  cbr: "ASSETS/CONTROL_MENU/ammunition_rocketlauncher_cbr.png",
  sar01: "ASSETS/CONTROL_MENU/ammunition_rocketlauncher_sar-01.png",
  sar02: "ASSETS/CONTROL_MENU/ammunition_rocketlauncher_sar-02.png",
  hstrm01: "ASSETS/CONTROL_MENU/ammunition_rocketlauncher_hstrm-01.png",
});

export function rocketDockIcon(id) {
  const key = String(id || "").toLowerCase();
  return ROCKET_DOCK_ICONS[key] || rocketShopIcon(key);
}

export function rocketBulletSprite(id) {
  return `COMBAT/MUNITIONS/${String(id || "r310").toUpperCase()}.png`;
}

export function rocketFlightLife(range, speed = 1500) {
  // Garantit que la roquette atteint toujours sa cible : 3× le temps de
  // traversée directe (l'arc allonge le trajet), minimum 6 s.
  // Le MISS reste possible au contact (pas de dégâts), mais jamais de
  // disparition en vol tant que la cible est en vie.
  const r = Math.max(0, Number(range) || 0);
  const s = Math.max(1, Number(speed) || 1500);
  return Math.max(6, (r / s) * 3);
}

export function rocketLaunchSpeed(distToTarget) {
  // Standards : comme les munitions, loin = accélère, près = ralentit.
  // Garantit l'arrivée en 2000 ms max même si l'arc fait 2.2× la distance.
  const d = Math.max(0, Number(distToTarget) || 0);
  return Math.max(500, 900 + d * 1.1);
}
