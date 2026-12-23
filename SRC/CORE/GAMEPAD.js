// Manette (PS4 / PS5 / Xbox / Switch Pro…) via la Gamepad API du navigateur.
// Ce module ne connaît pas le jeu : boutons, modèles de manettes (noms et
// dessins), disposition par défaut, validation des réglages et lecture de
// la manette. Le branchement au jeu est dans ORBIT_ENGINE.js.

// Disposition « standard » du navigateur : mêmes numéros de boutons pour
// toutes les manettes reconnues (bouton du bas = 0, de droite = 1…).
export const GAMEPAD_BUTTONS = Object.freeze([
  { index: 0, id: "cross" }, { index: 1, id: "circle" }, { index: 2, id: "square" }, { index: 3, id: "triangle" },
  { index: 4, id: "l1" }, { index: 5, id: "r1" }, { index: 6, id: "l2" }, { index: 7, id: "r2" },
  { index: 8, id: "share" }, { index: 9, id: "options" }, { index: 10, id: "l3" }, { index: 11, id: "r3" },
  { index: 12, id: "up" }, { index: 13, id: "down" }, { index: 14, id: "left" }, { index: 15, id: "right" },
  { index: 16, id: "ps" }, { index: 17, id: "touchpad" },
]);
const BUTTON_IDS = new Set(GAMEPAD_BUTTONS.map(b => b.id));

// Modèles de manettes : nom affiché + libellé de chaque bouton (puce) et
// nom complet (liste). "auto" = détecté d'après la manette branchée.
const DPAD = { up: ["▲", "Croix directionnelle haut"], down: ["▼", "Croix directionnelle bas"], left: ["◀", "Croix directionnelle gauche"], right: ["▶", "Croix directionnelle droite"] };
export const GAMEPAD_MODELS = Object.freeze({
  ps4: {
    name: "PlayStation 4 (DualShock 4)",
    labels: { cross: ["✕", "Croix"], circle: ["○", "Rond"], square: ["□", "Carré"], triangle: ["△", "Triangle"], l1: ["L1", "L1"], r1: ["R1", "R1"], l2: ["L2", "L2"], r2: ["R2", "R2"], share: ["Share", "Share"], options: ["Options", "Options"], l3: ["L3", "Clic stick gauche (L3)"], r3: ["R3", "Clic stick droit (R3)"], ...DPAD, ps: ["PS", "Bouton PS"], touchpad: ["Pavé", "Pavé tactile"] },
  },
  ps5: {
    name: "PlayStation 5 (DualSense)",
    labels: { cross: ["✕", "Croix"], circle: ["○", "Rond"], square: ["□", "Carré"], triangle: ["△", "Triangle"], l1: ["L1", "L1"], r1: ["R1", "R1"], l2: ["L2", "L2"], r2: ["R2", "R2"], share: ["Create", "Create"], options: ["Options", "Options"], l3: ["L3", "Clic stick gauche (L3)"], r3: ["R3", "Clic stick droit (R3)"], ...DPAD, ps: ["PS", "Bouton PS"], touchpad: ["Pavé", "Pavé tactile"] },
  },
  xbox: {
    name: "Xbox One / Series",
    labels: { cross: ["A", "A"], circle: ["B", "B"], square: ["X", "X"], triangle: ["Y", "Y"], l1: ["LB", "LB"], r1: ["RB", "RB"], l2: ["LT", "LT"], r2: ["RT", "RT"], share: ["View", "View"], options: ["Menu", "Menu"], l3: ["LS", "Clic stick gauche"], r3: ["RS", "Clic stick droit"], ...DPAD, ps: ["Xbox", "Bouton Xbox"], touchpad: ["Partage", "Partage (Series)"] },
  },
  xbox360: {
    name: "Xbox 360",
    labels: { cross: ["A", "A"], circle: ["B", "B"], square: ["X", "X"], triangle: ["Y", "Y"], l1: ["LB", "LB"], r1: ["RB", "RB"], l2: ["LT", "LT"], r2: ["RT", "RT"], share: ["Back", "Back"], options: ["Start", "Start"], l3: ["LS", "Clic stick gauche"], r3: ["RS", "Clic stick droit"], ...DPAD, ps: ["Guide", "Bouton Guide"], touchpad: ["—", "Aucun"] },
  },
  switch: {
    name: "Nintendo Switch Pro",
    labels: { cross: ["B", "B"], circle: ["A", "A"], square: ["Y", "Y"], triangle: ["X", "X"], l1: ["L", "L"], r1: ["R", "R"], l2: ["ZL", "ZL"], r2: ["ZR", "ZR"], share: ["−", "Moins"], options: ["+", "Plus"], l3: ["LS", "Clic stick gauche"], r3: ["RS", "Clic stick droit"], ...DPAD, ps: ["Home", "Home"], touchpad: ["Capture", "Capture"] },
  },
  generic: {
    name: "Autre manette",
    labels: { cross: ["1", "Bouton bas"], circle: ["2", "Bouton droit"], square: ["3", "Bouton gauche"], triangle: ["4", "Bouton haut"], l1: ["L1", "Gâchette haute gauche"], r1: ["R1", "Gâchette haute droite"], l2: ["L2", "Gâchette gauche"], r2: ["R2", "Gâchette droite"], share: ["Select", "Select"], options: ["Start", "Start"], l3: ["L3", "Clic stick gauche"], r3: ["R3", "Clic stick droit"], ...DPAD, ps: ["Home", "Bouton central"], touchpad: ["17", "Bouton 17"] },
  },
});
export const GAMEPAD_MODEL_IDS = Object.freeze(["auto", ...Object.keys(GAMEPAD_MODELS)]);

// Modèle reconnu d'après l'identifiant envoyé par la manette.
export function detectGamepadModel(id) {
  const s = String(id || "").toLowerCase();
  if (/xbox 360|028e/.test(s)) return "xbox360";
  if (/xbox|xinput|045e|microsoft/.test(s)) return "xbox";
  if (/dualsense|0ce6|0df2/.test(s)) return "ps5";
  if (/054c|dualshock|playstation|wireless controller/.test(s)) return "ps4";
  if (/057e|pro controller|nintendo|switch/.test(s)) return "switch";
  return "generic";
}

export function gamepadButtonLabel(id, model = "ps4") {
  return (GAMEPAD_MODELS[model] || GAMEPAD_MODELS.ps4).labels[id]?.[0] || String(id);
}
export function gamepadButtonName(id, model = "ps4") {
  return (GAMEPAD_MODELS[model] || GAMEPAD_MODELS.ps4).labels[id]?.[1] || String(id);
}

// Commandes disponibles en plus des slots du dock et des actions directes.
export const GAMEPAD_COMMANDS = Object.freeze({
  attack: "Attaquer (verrouille la cible visée)",
  fireRocket: "Attaque roquette",
  targetNearest: "Cibler l'ennemi le plus proche",
  cancelTarget: "Annuler la cible",
  nextAmmo: "Munition suivante",
  prevAmmo: "Munition précédente",
  nextRocket: "Roquette suivante",
  portal: "Saut de portail",
  config: "Changer de configuration",
  pvpToggle: "Basculer PVP / PVE",
  petToggle: "Démarrer / arrêter le P.E.T",
  petCombat: "P.E.T + mode combat",
  botToggle: "Start / Stop Bot",
});

export const GAMEPAD_SLOT_COUNT = 30;

// Disposition par défaut : jouable sans rien régler.
//  - R2 attaque, L2 roquette, R1 / L1 changent munition / roquette
//  - ✕ cible le plus proche (appuis répétés = suivant), R3 annule
//  - △ config, □ portail, ○ PVP / PVE
//  - croix directionnelle : ISH, IEM, camouflage, SMB
//  - Options / Share : P.E.T
export const GAMEPAD_DEFAULT_BINDINGS = Object.freeze({
  cross: "targetNearest",
  circle: "pvpToggle",
  square: "portal",
  triangle: "config",
  l1: "nextRocket",
  r1: "nextAmmo",
  l2: "fireRocket",
  r2: "attack",
  share: "petCombat",
  options: "petToggle",
  l3: "prevAmmo",
  r3: "cancelTarget",
  up: "action:skill:ish",
  right: "action:skill:pulse",
  left: "action:skill:cloak",
  down: "action:skill:smb",
  ps: "",
  touchpad: "cancelTarget",
});

// Version de la disposition par défaut : une nouvelle version remplace les
// boutons enregistrés avec l'ancienne disposition de base.
export const GAMEPAD_SETTINGS_VERSION = 2;

export const GAMEPAD_DEADZONE = 0.22;

export function isValidGamepadBinding(value) {
  const v = String(value ?? "");
  if (!v) return true;
  if (Object.hasOwn(GAMEPAD_COMMANDS, v)) return true;
  const slot = /^slot:(\d{1,2})$/.exec(v);
  if (slot) return Number(slot[1]) >= 1 && Number(slot[1]) <= GAMEPAD_SLOT_COUNT;
  return /^action:[a-z0-9][a-z0-9:_.-]{0,95}$/i.test(v);
}

export function defaultGamepadSettings() {
  return { version: GAMEPAD_SETTINGS_VERSION, bindings: { ...GAMEPAD_DEFAULT_BINDINGS }, vibration: true, model: "auto", updatedAt: 0 };
}

export function normalizeGamepadSettings(raw) {
  const out = defaultGamepadSettings();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  out.updatedAt = Math.max(0, Math.floor(Number(raw.updatedAt) || 0));
  out.vibration = raw.vibration !== false;
  out.model = GAMEPAD_MODEL_IDS.includes(raw.model) ? raw.model : "auto";
  if (Number(raw.version) !== GAMEPAD_SETTINGS_VERSION) return out;
  const bindings = raw.bindings && typeof raw.bindings === "object" ? raw.bindings : {};
  for (const id of BUTTON_IDS) {
    if (!Object.hasOwn(bindings, id)) continue;
    const value = String(bindings[id] ?? "");
    if (isValidGamepadBinding(value)) out.bindings[id] = value;
  }
  return out;
}

// Première manette branchée (de préférence à la disposition « standard »).
export function readGamepad(nav = globalThis.navigator) {
  let pads = [];
  try { pads = [...(nav?.getGamepads?.() || [])].filter(Boolean); } catch { return null; }
  const pad = pads.find(p => p.connected !== false && p.mapping === "standard") || pads.find(p => p.connected !== false);
  if (!pad) return null;
  const pressed = GAMEPAD_BUTTONS.map(b => {
    const button = pad.buttons?.[b.index];
    if (!button) return false;
    // Gâchettes analogiques : pressées à partir de la moitié de la course.
    return button.pressed === true || Number(button.value) > 0.5;
  });
  const axes = [0, 1, 2, 3].map(i => Number(pad.axes?.[i]) || 0);
  return { pad, id: String(pad.id || "Manette"), pressed, axes, model: detectGamepadModel(pad.id) };
}

// Stick avec zone morte radiale : magnitude remise à l'échelle 0..1 au-delà
// de la zone morte (pas de saut à la sortie de la zone morte).
export function stickVector(x, y, deadzone = GAMEPAD_DEADZONE) {
  const mag = Math.hypot(x, y);
  if (!(mag > deadzone)) return { x: 0, y: 0, mag: 0, angle: null };
  const scaled = Math.min(1, (mag - deadzone) / (1 - deadzone));
  return { x: x / mag, y: y / mag, mag: scaled, angle: Math.atan2(y, x) };
}

// ── Dessins des manettes ────────────────────────────────────────────────
// Style « schéma » : manette claire à contours fins, vue de face un peu
// plongeante, gâchettes sombres qui dépassent derrière. Chaque élément
// cliquable porte data-pad-btn="<id>" ; les sticks ont data-pad-stick /
// data-pad-ring (+ data-cx / data-cy) que la page déplace en direct.
const BODY = {
  ps5: "M168 92 C140 92 112 100 98 118 C70 150 52 220 46 280 C42 320 50 352 74 362 C98 372 120 356 140 330 C160 304 180 286 210 282 L430 282 C460 286 480 304 500 330 C520 356 542 372 566 362 C590 352 598 320 594 280 C588 220 570 150 542 118 C528 100 500 92 472 92 Z",
  ps4: "M176 96 C150 92 118 96 104 112 C84 136 66 200 56 262 C50 304 54 342 80 354 C104 364 124 346 140 318 C154 294 168 282 196 280 L444 280 C472 282 486 294 500 318 C516 346 536 364 560 354 C586 342 590 304 584 262 C574 200 556 136 536 112 C522 96 490 92 464 96 Z",
  xbox: "M200 92 C240 84 280 90 320 90 C360 90 400 84 440 92 C500 104 540 130 562 190 C584 250 596 320 572 350 C548 378 516 360 494 330 C474 302 450 284 420 280 L220 280 C190 284 166 302 146 330 C124 360 92 378 68 350 C44 320 56 250 78 190 C100 130 140 104 200 92 Z",
  xbox360: "M196 96 C236 86 276 96 320 96 C364 96 404 86 444 96 C504 110 544 140 564 196 C584 254 592 318 566 348 C540 376 508 356 488 326 C470 300 448 288 418 286 L222 286 C192 288 170 300 152 326 C132 356 100 376 74 348 C48 318 56 254 76 196 C96 140 136 110 196 96 Z",
  switch: "M204 94 C244 86 284 92 320 92 C356 92 396 86 436 94 C496 106 534 134 554 192 C574 252 588 318 566 348 C544 376 512 360 492 330 C474 304 452 288 422 284 L218 284 C188 288 166 304 148 330 C128 360 96 376 74 348 C52 318 66 252 86 192 C106 134 144 106 204 94 Z",
};
BODY.generic = BODY.ps4;
// Épaule gauche de chaque coque (courbe de Bézier du contour, de
// l'extérieur vers le haut) : sert à poser L1 et L2 dessus.
const SHOULDER = {
  ps5: [[98, 118], [112, 100], [140, 92], [168, 92]],
  ps4: [[104, 112], [118, 96], [150, 92], [176, 96]],
  xbox: [[100, 150], [118, 122], [150, 102], [204, 92]],
  xbox360: [[98, 152], [116, 124], [148, 106], [198, 96]],
  switch: [[106, 150], [124, 124], [156, 104], [206, 94]],
};
SHOULDER.generic = SHOULDER.ps4;

// Positions des éléments par modèle.
const LAYOUT = {
  ps:   { dpad: [150, 168], face: [490, 168], ls: [258, 238], rs: [382, 238], home: [320, 256], trig: 152 },
  xbox: { dpad: [252, 234], face: [468, 158], ls: [190, 158], rs: [390, 234], home: [320, 116], trig: 182 },
};
const FACE_INK = {
  ps5: { cross: "#5b6572", circle: "#5b6572", square: "#5b6572", triangle: "#5b6572" },
  ps4: { cross: "#4f8fe0", circle: "#e0475a", square: "#d76ab9", triangle: "#1fb98a" },
  xbox: { cross: "#3fbf57", circle: "#e5413f", square: "#2f7fe8", triangle: "#e8b81f" },
  generic: { cross: "#5b6572", circle: "#5b6572", square: "#5b6572", triangle: "#5b6572" },
};

export function gamepadControllerSvg(model = "ps4") {
  const m = GAMEPAD_MODELS[model] ? model : "ps4";
  const isPs = m === "ps4" || m === "ps5";
  const lay = m === "xbox" || m === "xbox360" || m === "switch" ? LAYOUT.xbox : LAYOUT.ps;
  const L = id => gamepadButtonLabel(id, m);
  const hot = (id, inner) => `<g class="padHot" data-pad-btn="${id}"><title>${gamepadButtonName(id, m)}</title>${inner}</g>`;

  // Gâchettes, derrière la coque : L2 / R2 en forme de gâchette au-dessus
  // des épaules, L1 / R1 en bandeau qui suit l'arrondi de l'épaule. Le côté
  // droit est le miroir du gauche.
  const [p0, c1, c2, p3] = SHOULDER[m];
  const at = (pt, dx, dy) => `${pt[0] + dx} ${pt[1] + dy}`;
  const bumperPath = `M${at(p0, -7, -6)} C${at(c1, -6, -18)} ${at(c2, 0, -19)} ${at(p3, 9, -17)} L${at(p3, 10, 8)} C${at(c2, 0, 8)} ${at(c1, 0, 8)} ${at(p0, 4, 8)} Z`;
  const tcx = (p0[0] + p3[0]) / 2 + 2;
  const tbase = (p0[1] + p3[1]) / 2 + 14;
  const ttop = Math.min(p0[1], p3[1]) - 56;
  const triggerPath = `M${tcx - 31} ${tbase} L${tcx - 27} ${ttop + 24} Q${tcx - 25} ${ttop} ${tcx - 2} ${ttop} L${tcx + 6} ${ttop} Q${tcx + 28} ${ttop} ${tcx + 30} ${ttop + 26} L${tcx + 33} ${tbase} Z`;
  const tilt = `rotate(-9 ${tcx} ${tbase})`;
  const side = (id, path, extra = "") => hot(id, `<path d="${path}" class="padPart padDark ${extra}"/>`);
  const mirror = inner => `<g transform="translate(640 0) scale(-1 1)">${inner}</g>`;
  const back = `
    <g transform="${tilt}">${side("l2", triggerPath, "padTrigger")}</g>
    ${mirror(`<g transform="${tilt}">${side("r2", triggerPath, "padTrigger")}</g>`)}
    ${side("l1", bumperPath, "padBumper")}
    ${mirror(side("r1", bumperPath, "padBumper"))}
    <text x="${tcx - 6}" y="${ttop + 26}" class="padTxt padTxtOnDark padTxtSmall">${L("l2")}</text>
    <text x="${640 - tcx + 6}" y="${ttop + 26}" class="padTxt padTxtOnDark padTxtSmall">${L("r2")}</text>`;

  // Boutons de face.
  const [fx, fy] = lay.face;
  const faceBtn = (id, dx, dy) => {
    const x = fx + dx, y = fy + dy;
    if (isPs || m === "generic") {
      const c = (FACE_INK[m] || FACE_INK.generic)[id];
      const sym = m === "generic" ? `<text x="${x}" y="${y + 5}" class="padTxt" style="fill:${c}">${L(id)}</text>`
        : id === "triangle" ? `<path d="M${x} ${y - 8} L${x + 8} ${y + 6} L${x - 8} ${y + 6} Z" class="padSym" stroke="${c}"/>`
        : id === "circle" ? `<circle cx="${x}" cy="${y}" r="7.5" class="padSym" stroke="${c}"/>`
        : id === "cross" ? `<path d="M${x - 6.5} ${y - 6.5} L${x + 6.5} ${y + 6.5} M${x + 6.5} ${y - 6.5} L${x - 6.5} ${y + 6.5}" class="padSym" stroke="${c}"/>`
        : `<rect x="${x - 6.5}" y="${y - 6.5}" width="13" height="13" class="padSym" stroke="${c}"/>`;
      return hot(id, `<circle cx="${x}" cy="${y}" r="16" class="padPart padLightPart"/>${sym}`);
    }
    if (m === "xbox360") {
      const c = FACE_INK.xbox[id];
      return hot(id, `<circle cx="${x}" cy="${y}" r="16" class="padPart" style="fill:${c}"/><text x="${x}" y="${y + 5}" class="padTxt" style="fill:#fff">${L(id)}</text>`);
    }
    const c = m === "xbox" ? FACE_INK.xbox[id] : "#e9edf2";
    return hot(id, `<circle cx="${x}" cy="${y}" r="16" class="padPart padDark"/><text x="${x}" y="${y + 5}" class="padTxt" style="fill:${c}">${L(id)}</text>`);
  };
  const face = `${faceBtn("triangle", 0, -36)}${faceBtn("circle", 36, 0)}${faceBtn("cross", 0, 36)}${faceBtn("square", -36, 0)}`;

  // Croix directionnelle : pétales séparés (PlayStation) ou croix pleine.
  const [dx, dy] = lay.dpad;
  let dpad;
  if (isPs || m === "generic") {
    const petal = (id, rot) => hot(id, `<g transform="rotate(${rot} ${dx} ${dy})"><path d="M${dx - 11} ${dy - 44} h22 a4 4 0 0 1 4 4 v20 l-15 14 l-15 -14 v-20 a4 4 0 0 1 4 -4 z" class="padPart padLightPart"/><path d="M${dx} ${dy - 37} l5 7 h-10 z" class="padArrow"/></g>`);
    dpad = `${petal("up", 0)}${petal("right", 90)}${petal("down", 180)}${petal("left", 270)}`;
  } else {
    const arm = (id, rot) => hot(id, `<g transform="rotate(${rot} ${dx} ${dy})"><path d="M${dx - 12} ${dy - 38} h24 a3 3 0 0 1 3 3 v23 h-30 v-23 a3 3 0 0 1 3 -3 z" class="padPart padDark"/><path d="M${dx} ${dy - 31} l5 7 h-10 z" class="padArrowOnDark"/></g>`);
    dpad = `<circle cx="${dx}" cy="${dy}" r="46" class="padWell"/>${arm("up", 0)}${arm("right", 90)}${arm("down", 180)}${arm("left", 270)}<rect x="${dx - 12.5}" y="${dy - 12.5}" width="25" height="25" class="padDpadCenter"/>`;
  }

  const stick = (id, side, [x, y]) => hot(id, `<circle cx="${x}" cy="${y}" r="33" class="padPart padDark padStickBase"/><circle cx="${x}" cy="${y}" r="23" class="padStickTop" data-pad-stick="${side}" data-cx="${x}" data-cy="${y}"/><circle cx="${x}" cy="${y}" r="14" class="padStickRing" data-pad-ring="${side}" data-cx="${x}" data-cy="${y}"/>`);

  // Centre : pavé tactile, petits boutons, logo.
  let center = "";
  const pill = (id, x, y, dark = false) => hot(id, `<rect x="${x - 5}" y="${y - 12}" width="10" height="24" rx="5" class="padPart ${dark ? "padDark" : "padLightPart"}"/>`);
  if (m === "ps5") {
    center += `<path d="M196 196 C214 190 240 188 252 188 L388 188 C400 188 426 190 444 196 C452 230 452 258 444 280 L196 280 C188 258 188 230 196 196 Z" class="padDarkZone"/>`;
    center += hot("touchpad", `<path d="M228 88 L412 88 C418 88 421 92 419 98 L405 176 C403 184 397 188 389 188 L251 188 C243 188 237 184 235 176 L221 98 C219 92 222 88 228 88 Z" class="padPart padLightPart"/>`);
    center += `<path d="M219 96 L233 178" class="padLightLine"/><path d="M421 96 L407 178" class="padLightLine"/>`;
    center += pill("share", 206, 118) + pill("options", 434, 118);
    center += `<rect x="306" y="274" width="28" height="6" rx="3" class="padMic"/>`;
    center += hot("ps", `<circle cx="${lay.home[0]}" cy="${lay.home[1]}" r="12" class="padPart padDark"/><text x="${lay.home[0]}" y="${lay.home[1] + 4}" class="padTxt padTxtOnDark padTxtSmall">PS</text>`);
  } else if (m === "ps4") {
    center += hot("touchpad", `<rect x="232" y="94" width="176" height="84" rx="10" class="padPart padDark"/>`);
    center += `<rect x="262" y="90" width="116" height="4" rx="2" class="padLight"/>`;
    center += pill("share", 214, 110, true) + pill("options", 426, 110, true);
    center += `<g class="padSpeaker">${[0, 1, 2, 3, 4].map(i => `<circle cx="${304 + i * 8}" cy="194" r="2"/>`).join("")}</g>`;
    center += hot("ps", `<circle cx="${lay.home[0]}" cy="${lay.home[1]}" r="12" class="padPart padDark"/><text x="${lay.home[0]}" y="${lay.home[1] + 4}" class="padTxt padTxtOnDark padTxtSmall">PS</text>`);
  } else if (m === "generic") {
    center += hot("share", `<rect x="270" y="150" width="34" height="12" rx="6" class="padPart padDark"/>`);
    center += hot("options", `<rect x="336" y="150" width="34" height="12" rx="6" class="padPart padDark"/>`);
    center += hot("touchpad", `<rect x="300" y="112" width="40" height="16" rx="8" class="padPart padLightPart"/>`);
    center += hot("ps", `<circle cx="${lay.home[0]}" cy="${lay.home[1]}" r="12" class="padPart padDark"/>`);
  } else if (m === "switch") {
    center += hot("share", `<circle cx="262" cy="114" r="9" class="padPart padDark"/><path d="M257 114 h10" class="padSymLight"/>`);
    center += hot("options", `<circle cx="378" cy="114" r="9" class="padPart padDark"/><path d="M373 114 h10 M378 109 v10" class="padSymLight"/>`);
    center += hot("touchpad", `<rect x="279" y="144" width="20" height="20" rx="4" class="padPart padDark"/><circle cx="289" cy="154" r="4.5" class="padSymLight"/>`);
    center += hot("ps", `<circle cx="351" cy="154" r="11" class="padPart padDark"/><path d="M345 156 l6 -6 l6 6 v5 h-12 z" class="padSymLight"/>`);
  } else {
    const [hx, hy] = lay.home;
    const r = m === "xbox360" ? 19 : 16;
    center += hot("ps", `<circle cx="${hx}" cy="${hy}" r="${r}" class="padPart ${m === "xbox360" ? "padLightPart padGuide" : "padDark"}"/><path d="M${hx - 7} ${hy - 7} L${hx + 7} ${hy + 7} M${hx + 7} ${hy - 7} L${hx - 7} ${hy + 7}" class="padSym" stroke="${m === "xbox360" ? "#3fbf57" : "#e9edf2"}"/>`);
    center += hot("share", `<circle cx="280" cy="158" r="10" class="padPart padDark"/>${m === "xbox360" ? `<path d="M284 154 l-6 4 l6 4" class="padSymLight"/>` : `<rect x="274" y="153" width="8" height="6" rx="1" class="padSymLight"/><rect x="278" y="157" width="8" height="6" rx="1" class="padSymLight"/>`}`);
    center += hot("options", `<circle cx="360" cy="158" r="10" class="padPart padDark"/>${m === "xbox360" ? `<path d="M356 154 l6 4 l-6 4" class="padSymLight"/>` : `<path d="M355 154 h10 M355 158 h10 M355 162 h10" class="padSymLight"/>`}`);
    if (m === "xbox") center += hot("touchpad", `<rect x="310" y="182" width="20" height="12" rx="5" class="padPart padDark"/>`);
  }

  const body = BODY[m];
  return `<svg class="padSvg padModel-${m}" viewBox="0 20 640 360" role="img" aria-label="${GAMEPAD_MODELS[m].name}">
  <defs>
    <linearGradient id="padBodyShade-${m}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".55" stop-color="#eef1f5"/><stop offset="1" stop-color="#d9dee5"/>
    </linearGradient>
    <linearGradient id="padTriggerShade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4a515c"/><stop offset=".5" stop-color="#2c3139"/><stop offset="1" stop-color="#1c2026"/>
    </linearGradient>
    <radialGradient id="padStickShade" cx=".4" cy=".35" r=".7">
      <stop offset="0" stop-color="#5a626e"/><stop offset=".7" stop-color="#363c45"/><stop offset="1" stop-color="#262b32"/>
    </radialGradient>
  </defs>
  ${back}
  <path d="${body}" class="padBody" fill="url(#padBodyShade-${m})"/>
  ${center}
  ${dpad}
  ${face}
  ${stick("l3", "left", lay.ls)}
  ${stick("r3", "right", lay.rs)}
</svg>`;
}
