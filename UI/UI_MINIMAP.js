"use strict";

import { clamp } from "../SRC/CORE/COLLISION.js";

export function getMinimapPortalColors(portal, isReturn = false) {
  if (isReturn) return { stroke: "rgba(255,178,92,0.9)", fill: "rgba(255,178,92,0.95)" };
  if (["low", "qz"].includes(String(portal?.toMap || "").toLowerCase())) {
    return { stroke: "rgba(190,96,255,0.95)", fill: "rgba(210,130,255,1)" };
  }
  if (Number(portal?.shortcutCreditCost || 0) > 0) {
    return { stroke: "rgba(255,205,82,0.95)", fill: "rgba(255,224,120,1)" };
  }
  return { stroke: "rgba(124,240,255,0.8)", fill: "rgba(124,240,255,0.95)" };
}

const minimapStaticCache = new Map();

// Couleur du contour d'un portail (mini-carte + aperçu Carte Stellaire) :
// blanc avec une légère nuance selon la destination, gris foncé pour « ??? ».
// Firme du joueur (1 MMO, 2 EIC, 3 VRU) : teinte des portails vers une firme ennemie.
let portalTintSector = "";
export function setPortalTintSector(sector) {
  portalTintSector = String(sector || "");
}
const PORTAL_FIRM_TINTS = Object.freeze({ 1: "#e8d3c0", 2: "#dbe8ff", 3: "#dcffe0" });
export function portalTint(portal, { isReturn = false, gateNext = false } = {}) {
  const to = String(portal?.toMap || "").trim().toLowerCase();
  if (to === "maudite" || to === "???") return "#6f7379";
  // Sorties / retours vers la base (LOW, QZ, Hades, retour de GG) : vert léger.
  if (isReturn || portal?.factionReturn === true) return "#dcffe2";
  if (to === "x-bl") return "#fffac4";
  if (to === "low") return "#ffe9d2";
  if (to === "qz") return "#ffdcee";
  if (/-bl$/.test(to)) return "#e9dcff";
  if (to === "5-2") return "#f2e4c6";
  if (to === "fireworks") return "#ffecb0";
  if (Number(portal?.shortcutCreditCost || 0) > 0) return "#ffe9d2";
  if (/^4-\d$/.test(to)) return "#ffd9d9";
  // Galaxy Gates (et GG d'hiver, suite d'une GG / phase Hades) : cyan léger.
  if (gateNext || to === "winter" || MINIMAP_GATE_GREEK[to]) return "#d6f8ff";
  // Territoire d'une firme ennemie : teinte de la firme d'arrivée.
  const firm = /^([123])-\d$/.exec(to)?.[1];
  if (firm && portalTintSector && firm !== portalTintSector) return PORTAL_FIRM_TINTS[firm];
  return "#ffffff";
}

// Icônes de la mini-carte (modules de base, station, PET, boss…) :
// ASSETS/UI/MINIMAP/<nom>.png, taille native. Partagées avec l'aperçu de la
// Carte Stellaire. null tant que l'image n'est pas chargée.
const MINIMAP_ICON_DIR = "ASSETS/UI/MINIMAP/";
const minimapIconImgs = new Map();
let minimapIconsVersion = 0;
export function minimapIcon(name) {
  if (!name) return null;
  let img = minimapIconImgs.get(name);
  if (!img) {
    img = new Image();
    img.onload = () => { minimapIconsVersion++; };
    img.src = `${MINIMAP_ICON_DIR}${name}.png`;
    minimapIconImgs.set(name, img);
  }
  return img.complete && img.naturalWidth ? img : null;
}

// Version rouge d'une icône verte (canaux rouge et vert échangés), faite
// une seule fois puis gardée en cache. Sert au ping « danger » du groupe.
const redIconCache = new Map();
function redMinimapIcon(name) {
  if (redIconCache.has(name)) return redIconCache.get(name);
  const img = minimapIcon(name);
  if (!img) return null;
  let out = null;
  try {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const cg = c.getContext("2d");
    cg.drawImage(img, 0, 0);
    const data = cg.getImageData(0, 0, c.width, c.height);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i];
      px[i] = px[i + 1];
      px[i + 1] = r;
    }
    cg.putImageData(data, 0, 0);
    out = c;
  } catch { out = null; }
  if (out) redIconCache.set(name, out);
  return out;
}

// Planche d'animation officielle (25 images côte à côte, taille native).
function drawMinimapStrip(g, name, frame, x, y, frames = 25, red = false) {
  const src = red ? redMinimapIcon(name) : minimapIcon(name);
  if (!src) return false;
  const img = red ? { naturalWidth: src.width, naturalHeight: src.height } : src;
  const fw = img.naturalWidth / frames, fh = img.naturalHeight;
  const f = Math.max(0, Math.min(frames - 1, Math.floor(frame)));
  g.drawImage(src, f * fw, 0, fw, fh, Math.round(x - fw / 2), Math.round(y - fh / 2), fw, fh);
  return true;
}

// Icône d'un module de base d'après son id (CENTRE_MMO, HANGAR_EIC, QUEST_…).
export function baseModuleIconName(id) {
  const s = String(id || "").toUpperCase();
  if (s.startsWith("CENTRE_PIRATE")) return "piratestation";
  if (s.startsWith("CENTRE_")) {
    const f = s.slice(7, 10).toLowerCase();
    return ["mmo", "eic", "vru"].includes(f) ? `hq_${f}` : null;
  }
  if (s.startsWith("HANGAR_")) return "hangar";
  if (s.startsWith("REPAIR_")) return "repair";
  if (s.startsWith("REFINERY_")) return "ore_trade";
  if (s.startsWith("QUEST_")) return "questgiver";
  return null;
}

// Dessine l'icône d'un module (centrée sur sa position). La station pirate
// est une silhouette à l'échelle de la carte ; les autres à taille native.
// Renvoie false si pas d'icône (ou pas encore chargée).
export function drawBaseModuleIcon(g, module, sx, sy, k = 1) {
  const name = baseModuleIconName(module?.id);
  const img = minimapIcon(name);
  if (!img || !Number.isFinite(Number(module.x)) || !Number.isFinite(Number(module.y))) return false;
  const x = Number(module.x) * sx, y = Number(module.y) * sy;
  let w = img.naturalWidth * k, h = img.naturalHeight * k;
  if (name === "piratestation") {
    w = Math.max(4, (Number(module.w) || 3000) * sx);
    h = Math.max(3, (Number(module.h) || 1985) * sy);
  }
  g.save();
  g.imageSmoothingEnabled = name === "piratestation";
  g.drawImage(img, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
  g.restore();
  return true;
}

// Icônes de boss teintées blanc (ex : Boss Curcubitor) : cache par image.
const whiteIconCache = new Map();
function whiteIcon(img) {
  let tinted = whiteIconCache.get(img);
  if (!tinted) {
    const w = Math.max(1, Number(img.naturalWidth) || 32);
    const h = Math.max(1, Number(img.naturalHeight) || 32);
    tinted = document.createElement("canvas");
    tinted.width = w;
    tinted.height = h;
    const g = tinted.getContext("2d");
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
    if (whiteIconCache.size > 64) whiteIconCache.clear();
    whiteIconCache.set(img, tinted);
  }
  return tinted;
}

// Icône composée (ex : Hitac Givré + minions) : silhouette blanche nette
// (alpha seuillé, aucun bord semi-transparent) rendue directement à sa
// taille finale, puis posée au pixel près → aucun scintillement.
// parts = [{ img, x, y, w, h }] en px monde, centrés sur le NPC (0, 0).
const composeIconCache = new Map();
function composeIcon(compose, size) {
  const parts = Array.isArray(compose?.parts) ? compose.parts : [];
  if (!parts.length || parts.some((p) => !(Number(p?.img?.naturalWidth) > 0))) return null;
  const key = `${compose.key}|${size}`;
  let entry = composeIconCache.get(key);
  if (entry) return entry;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const p of parts) {
    x1 = Math.min(x1, p.x - p.w / 2); y1 = Math.min(y1, p.y - p.h / 2);
    x2 = Math.max(x2, p.x + p.w / 2); y2 = Math.max(y2, p.y + p.h / 2);
  }
  const k = size / Math.max(1, x2 - x1, y2 - y1);
  const cw = Math.max(1, Math.ceil((x2 - x1) * k)), ch = Math.max(1, Math.ceil((y2 - y1) * k));
  const canvas = document.createElement("canvas");
  canvas.width = cw; canvas.height = ch;
  const g = canvas.getContext("2d");
  for (const p of parts) g.drawImage(p.img, (p.x - p.w / 2 - x1) * k, (p.y - p.h / 2 - y1) * k, p.w * k, p.h * k);
  try {
    const data = g.getImageData(0, 0, cw, ch);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const on = px[i + 3] >= 90;
      px[i] = px[i + 1] = px[i + 2] = 255;
      px[i + 3] = on ? 255 : 0;
    }
    g.putImageData(data, 0, 0);
  } catch {
    g.globalCompositeOperation = "source-in";
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, cw, ch);
  }
  entry = { canvas, ox: Math.round(-x1 * k), oy: Math.round(-y1 * k) };
  if (composeIconCache.size > 32) composeIconCache.clear();
  composeIconCache.set(key, entry);
  return entry;
}

// Animation des icônes de boss : une frame par rendu (minimap à 20 Hz).
let bossIconFrame = 0;

// "#rrggbb" -> "r,g,b" (remplissage translucide des cercles).
function hexToRgb(hex) {
  const clean = String(hex || "").replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const num = parseInt(full, 16);
  if (!Number.isFinite(num)) return "154,163,173";
  return `${(num >> 16) & 255},${(num >> 8) & 255},${num & 255}`;
}

function minimapStaticKey(world, portals, isZoneMap, safeZone, returnPortal, width, height, rallyZone, walls, outline) {
  const portalKey = (portals || []).map((p) => [p.x, p.y, p.r, p.toMap, p.shortcutCreditCost]);
  const safeKey = safeZone
    ? {
        modules: (safeZone.modules || []).map((m) => [m.id, m.x, m.y, m.w, m.h]),
        icons: minimapIconsVersion,
        beacons: (safeZone.beacons || []).map((b) => [b.x, b.y]),
      }
    : null;
  const rallyKey = rallyZone ? [rallyZone.x, rallyZone.y, rallyZone.r] : null;
  return [
    world.w, world.h, width, height,
    isZoneMap ? 1 : 0,
    JSON.stringify(portalKey),
    String(returnPortal === portals ? "same" : (returnPortal && portals.indexOf(returnPortal))),
    JSON.stringify(safeKey),
    JSON.stringify(rallyKey),
    JSON.stringify((walls || []).map((wl) => [wl.x, wl.y, wl.w, wl.h])),
    outline ? [outline.x1, outline.y1, outline.x2, outline.y2].join(",") : "",
  ].join("|");
}

// Portails de Galaxy Gates : dessinés sans lettre ni étiquette sur la minimap.
const MINIMAP_GATE_GREEK = Object.freeze({
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε",
  zeta: "ζ", kappa: "κ", lambda: "λ", omicron: "ο",
  // Gates spéciales : Kronos = Chi (Chronos, le temps), Hades = Psi (les âmes),
  // Awakened = Oméga (la fin, la destruction), Nosta = Thêta (le cercle
  // sans fin, comme ses vagues infinies).
  kronos: "Χ", hades: "Ψ", awakened: "Ω", eternal: "Θ",
  // Spectacle de feux d'artifice (centre des X-2) : une étoile.
  fireworks: "✦",
});

function drawMinimapStatic(cctx, cw, ch, world, portals, isZoneMap, safeZone, returnPortal, rallyZone, walls, outline) {
  cctx.clearRect(0, 0, cw, ch);
  cctx.fillStyle = "rgba(255,255,255,0.04)";
  cctx.fillRect(0, 0, cw, ch);
  const scaleX = cw / world.w;
  const scaleY = ch / world.h;

  if (portals.length) {
    cctx.save();
    cctx.globalAlpha = 1;
    // Contour 1,25 px : blanc nuancé selon la destination (portalTint).
    cctx.lineWidth = 1.25;
    for (const portal of portals) {
      const x = portal.x * scaleX;
      const y = portal.y * scaleY;
      // Taille fixe pour tous les portails du jeu, petite ou grande map.
      const radius = 7;
      const isReturnPortal = !isZoneMap && portal === returnPortal;
      cctx.strokeStyle = portalTint(portal, { isReturn: isReturnPortal, gateNext: !isZoneMap && !isReturnPortal });
      cctx.beginPath();
      cctx.arc(x, y, radius, 0, Math.PI * 2);
      cctx.stroke();
      // Portails GG (bases X-1) : cercle seul, ni lettre ni étiquette.
      if (MINIMAP_GATE_GREEK[String(portal?.toMap || "").trim().toLowerCase()]) continue;
      // Destination au-dessus du portail (ex : 4-4, LOW).
      // La carte maudite reste « ??? ».
      const destRaw = String(portal?.label || portal?.toMap || "").trim().toUpperCase();
      const dest = destRaw === "MAUDITE" ? "???" : destRaw;
      if (dest) {
        // Portail voisin tout proche (ex : les 2 portails de fin de phase
        // Hades) : étiquette sur le côté extérieur, pas l'une sur l'autre.
        let side = 0;
        for (const o of portals) {
          if (o === portal) continue;
          const dx = o.x * scaleX - x, dy = o.y * scaleY - y;
          if (Math.abs(dx) < 48 && Math.abs(dy) < 16 && Math.abs(dx) > 0.5) side = dx > 0 ? -1 : 1;
        }
        cctx.save();
        cctx.font = "900 9px ui-sans-serif, system-ui";
        cctx.lineWidth = 3;
        cctx.strokeStyle = "rgba(3,12,20,0.9)";
        cctx.fillStyle = "#ffffff";
        let lx = x, ly = y - radius - 2;
        if (side !== 0) {
          cctx.textAlign = side < 0 ? "right" : "left";
          cctx.textBaseline = "middle";
          lx = x + side * (radius + 3);
          ly = y;
        } else {
          cctx.textAlign = "center";
          cctx.textBaseline = "bottom";
        }
        cctx.strokeText(dest, lx, ly);
        cctx.fillText(dest, lx, ly);
        cctx.restore();
      }
    }
    cctx.restore();
  }

  if (isZoneMap && safeZone) {
    cctx.save();
    cctx.globalAlpha = 0.95;
    // Modules : icônes de la mini-carte d'origine (QG de firme, hangar,
    // réparation, raffinerie, quêtes, station pirate), rond vert sinon.
    const ordered = [...(safeZone.modules || [])].sort((a, b) =>
      (baseModuleIconName(b?.id) === "piratestation") - (baseModuleIconName(a?.id) === "piratestation"));
    for (const module of ordered) {
      if (drawBaseModuleIcon(cctx, module, scaleX, scaleY)) continue;
      const radius = Math.max(3, Math.max(module.w || 0, module.h || 0) * 0.18 * ((scaleX + scaleY) * 0.5));
      cctx.fillStyle = "rgba(120,255,160,0.22)";
      cctx.beginPath();
      cctx.arc(module.x * scaleX, module.y * scaleY, radius, 0, Math.PI * 2);
      cctx.fill();
      cctx.strokeStyle = "rgba(120,255,160,0.80)";
      cctx.lineWidth = 1.5;
      cctx.stroke();
    }
    // Tourelles autour des bases (X-1 / X-8) : petits points gris discrets.
    cctx.fillStyle = "rgba(170,180,190,0.75)";
    for (const beacon of safeZone.beacons || []) {
      cctx.beginPath();
      cctx.arc(beacon.x * scaleX, beacon.y * scaleY, 1.1, 0, Math.PI * 2);
      cctx.fill();
    }
    cctx.restore();
  }

  // Murs (cadres gris) : remplissage discret + bordure claire.
  // Les arêtes recouvertes par un autre mur ne sont pas tracées : les murs
  // jointifs (ex les 2 barres à droite en 1-BL) rendent un seul bloc uni.
  // Remplissage en un seul tracé (union) : les croisements qui se
  // chevauchent (labyrinthe de la GG d'hiver) ne sont pas teintés 2 fois.
  if (Array.isArray(walls) && walls.length) {
    cctx.save();
    const wrects = [];
    cctx.fillStyle = "rgba(122,134,150,0.30)";
    cctx.beginPath();
    for (const wl of walls) {
      if (!wl) continue;
      const wx = Number(wl.x) * scaleX, wy = Number(wl.y) * scaleY;
      const ww = Math.max(2, Number(wl.w) * scaleX), wh = Math.max(2, Number(wl.h) * scaleY);
      cctx.rect(wx - ww / 2, wy - wh / 2, ww, wh);
      wrects.push(wl);
    }
    cctx.fill("nonzero");
    const wspan = (wl) => ({
      x1: Number(wl.x) - Number(wl.w) / 2, x2: Number(wl.x) + Number(wl.w) / 2,
      y1: Number(wl.y) - Number(wl.h) / 2, y2: Number(wl.y) + Number(wl.h) / 2,
    });
    // Tronçons d'une arête non recouverts par un autre mur (coordonnées monde).
    // Une arête n'est masquée que si l'autre mur se prolonge du côté
    // extérieur (outward -1 = vers les petites coordonnées, +1 = grandes) :
    // deux murs jointifs fusionnent, mais l'angle extérieur d'un croisement
    // (murs qui se chevauchent sans se prolonger) garde sa bordure.
    const edgeGaps = (fixed, a1, a2, vertical, self, outward) => {
      const covered = [];
      for (const o of wrects) {
        if (o === self) continue;
        const t = wspan(o);
        const lo = vertical ? t.x1 : t.y1, hi = vertical ? t.x2 : t.y2;
        const reaches = outward < 0 ? (lo < fixed - 2 && hi >= fixed - 2) : (hi > fixed + 2 && lo <= fixed + 2);
        // Même arête portée par 2 murs (angle d'un croisement) : tracée une fois.
        const twin = Math.abs((outward < 0 ? lo : hi) - fixed) <= 2 && wrects.indexOf(o) < wrects.indexOf(self);
        if (reaches || twin) {
          const s0 = Math.max(a1, vertical ? t.y1 : t.x1);
          const s1 = Math.min(a2, vertical ? t.y2 : t.x2);
          if (s1 - s0 > 4) covered.push([s0, s1]);
        }
      }
      covered.sort((p, q) => p[0] - q[0]);
      const gaps = [];
      let cur = a1;
      for (const cov of covered) {
        if (cov[0] > cur + 1) gaps.push([cur, Math.min(cov[0], a2)]);
        cur = Math.max(cur, cov[1]);
        if (cur >= a2) break;
      }
      if (cur < a2 - 1) gaps.push([cur, a2]);
      return gaps;
    };
    cctx.strokeStyle = "rgba(190,200,214,0.85)";
    cctx.lineWidth = 1;
    cctx.beginPath();
    for (const wl of wrects) {
      const s = wspan(wl);
      const wx = Number(wl.x) * scaleX, wy = Number(wl.y) * scaleY;
      for (const seg of edgeGaps(s.y1, s.x1, s.x2, false, wl, -1)) {
        cctx.moveTo(wx + (seg[0] - Number(wl.x)) * scaleX, wy - (Number(wl.h) * scaleY) / 2);
        cctx.lineTo(wx + (seg[1] - Number(wl.x)) * scaleX, wy - (Number(wl.h) * scaleY) / 2);
      }
      for (const seg of edgeGaps(s.y2, s.x1, s.x2, false, wl, 1)) {
        cctx.moveTo(wx + (seg[0] - Number(wl.x)) * scaleX, wy + (Number(wl.h) * scaleY) / 2);
        cctx.lineTo(wx + (seg[1] - Number(wl.x)) * scaleX, wy + (Number(wl.h) * scaleY) / 2);
      }
      for (const seg of edgeGaps(s.x1, s.y1, s.y2, true, wl, -1)) {
        cctx.moveTo(wx - (Number(wl.w) * scaleX) / 2, wy + (seg[0] - Number(wl.y)) * scaleY);
        cctx.lineTo(wx - (Number(wl.w) * scaleX) / 2, wy + (seg[1] - Number(wl.y)) * scaleY);
      }
      for (const seg of edgeGaps(s.x2, s.y1, s.y2, true, wl, 1)) {
        cctx.moveTo(wx + (Number(wl.w) * scaleX) / 2, wy + (seg[0] - Number(wl.y)) * scaleY);
        cctx.lineTo(wx + (Number(wl.w) * scaleX) / 2, wy + (seg[1] - Number(wl.y)) * scaleY);
      }
    }
    cctx.stroke();
    cctx.restore();
  }

  // Contour permanent d'une zone (sas de la GG Hades) : pointillé discret,
  // visible même quand ses murs sont ouverts (pendant une phase).
  if (outline && !(Array.isArray(walls) && walls.length)) {
    cctx.save();
    cctx.strokeStyle = "rgba(190,200,214,0.55)";
    cctx.lineWidth = 1;
    cctx.setLineDash([3, 3]);
    cctx.strokeRect(
      Math.round(outline.x1 * scaleX) + 0.5, Math.round(outline.y1 * scaleY) + 0.5,
      Math.max(2, Math.round((outline.x2 - outline.x1) * scaleX)), Math.max(2, Math.round((outline.y2 - outline.y1) * scaleY)));
    cctx.restore();
  }

  // Zone de ralliement du raid Low : cercle fixe (couche statique, coût nul).
  if (rallyZone && Number(rallyZone.r) > 0) {
    cctx.save();
    cctx.globalAlpha = 0.95;
    cctx.strokeStyle = "rgba(255,210,110,0.9)";
    cctx.lineWidth = 1.5;
    cctx.beginPath();
    cctx.arc(rallyZone.x * scaleX, rallyZone.y * scaleY, Math.max(4, rallyZone.r * ((scaleX + scaleY) * 0.5)), 0, Math.PI * 2);
    cctx.stroke();
    cctx.fillStyle = "rgba(255,210,110,0.95)";
    cctx.beginPath();
    cctx.arc(rallyZone.x * scaleX, rallyZone.y * scaleY, 2.5, 0, Math.PI * 2);
    cctx.fill();
    cctx.restore();
  }
}

function getMinimapStaticLayer(world, portals, isZoneMap, safeZone, returnPortal, width, height, rallyZone, walls, outline, pixelScale = 1) {
  // Couche rendue à la résolution réelle de l'écran (pixelScale = DPR) :
  // sinon elle était agrandie et les traits fins (portails) devenaient flous et ternes.
  const ps = Math.max(1, Math.min(3, Number(pixelScale) || 1));
  const key = `${minimapStaticKey(world, portals, isZoneMap, safeZone, returnPortal, width, height, rallyZone, walls, outline)}|${ps}|${portalTintSector}`;
  let entry = minimapStaticCache.get(key);
  if (!entry) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * ps));
    canvas.height = Math.max(1, Math.round(height * ps));
    // Canvas logiciel : voir SPRITE_OUTLINE_CACHE.js (murs/portails vides).
    const cctx = canvas.getContext("2d", { willReadFrequently: true });
    cctx.setTransform(ps, 0, 0, ps, 0, 0);
    drawMinimapStatic(cctx, width, height, world, portals, isZoneMap, safeZone, returnPortal, rallyZone, walls, outline);
    entry = { canvas, key };
    minimapStaticCache.set(key, entry);
    // Cache borné : avant, une couche par état (murs, portails, taille) était
    // gardée pour toute la session (Hades : nouvel état à chaque phase).
    while (minimapStaticCache.size > 6) {
      const oldKey = minimapStaticCache.keys().next().value;
      const old = minimapStaticCache.get(oldKey);
      minimapStaticCache.delete(oldKey);
      try { old.canvas.width = old.canvas.height = 0; } catch {}
    }
  } else {
    // LRU : remis en fin de liste.
    minimapStaticCache.delete(key);
    minimapStaticCache.set(key, entry);
  }
  return entry.canvas;
}

export function renderMinimap(context, options) {
  if (!context) return;
  const {
    width, height, world, player, enemies = [], allies = [], pet = null, portals = [], returnPortal = null,
    isZoneMap = false, safeZone = null, rallyZone = null, moveTarget = null, ping = null, markers = [],
    camera, viewportWidth, viewportHeight, lockedNpc = null, shouldShowNpc = () => true, npcOpacity = () => 1,
    walls = [], bossIconFor = null, station = null, grid = false, npcDotSize = null, pixelMarks = [], outline = null,
  } = options;
  let pixelScale = 1;
  try { pixelScale = Math.abs(context.getTransform().a) || 1; } catch {}
  const staticLayer = getMinimapStaticLayer(world, portals, isZoneMap, safeZone, returnPortal, width, height, rallyZone, walls, outline, pixelScale);
  // La couche statique contient un fond blanc translucide. Sans effacer le
  // canvas visible, ce voile s'accumule à chaque frame jusqu'à devenir blanc.
  context.clearRect(0, 0, width, height);
  context.drawImage(staticLayer, 0, 0, width, height);
  if (grid) drawMinimapGrid(context, width, height);
  const scaleX = width / world.w;
  const scaleY = height / world.h;

  // Icônes de boss (ex : Boss Curcubitor) : toujours visibles, image du
  // NPC en petit et blanc, frames à 20 Hz — jamais le point rouge.
  const bossMarks = [];
  for (const enemy of enemies) {
    if (!enemy || enemy.hp <= 0) continue;
    if (typeof bossIconFor === "function") {
      const mark = bossIconFor(enemy);
      // Icônes « radar » : visibles seulement à portée radar, comme un NPC.
      if (mark && mark.radar === true && !shouldShowNpc(player, enemy, lockedNpc)) continue;
      if (mark) { bossMarks.push({ enemy, mark }); continue; }
    }
    if (!shouldShowNpc(player, enemy, lockedNpc)) continue;
    // Tous les NPC : même point rouge, quelle que soit leur taille en jeu
    // (sauf gros point demandé, ex. relais de la Low).
    let size = 2;
    if (typeof npcDotSize === "function") {
      const custom = Number(npcDotSize(enemy));
      if (custom < 0) continue; // NPC dessiné à part (pixelMarks)
      if (custom > 0) size = custom;
    }
    const opacity = clamp(Number(npcOpacity(player, enemy, lockedNpc)) || 0, 0, 1);
    if (opacity <= 0) continue;
    context.fillStyle = size > 2
      ? `rgba(255,40,40,${opacity.toFixed(3)})`
      : `rgba(255,107,122,${(0.8 * opacity).toFixed(3)})`;
    context.fillRect(enemy.x * scaleX - size / 2, enemy.y * scaleY - size / 2, size, size);
  }
  if (bossMarks.length) {
    bossIconFrame++;
    for (const { enemy, mark } of bossMarks) {
      const size = Number(mark.size) || 12;
      const x = enemy.x * scaleX;
      const y = enemy.y * scaleY;
      const imgs = Array.isArray(mark.imgs) ? mark.imgs : [];
      const img = imgs.length ? imgs[bossIconFrame % imgs.length] : null;
      const composed = mark.compose ? composeIcon(mark.compose, size) : null;
      if (mark.raw && img && Number(img.naturalWidth) > 0) {
        // Icône colorée d'origine, taille native, pixels nets.
        context.save();
        context.imageSmoothingEnabled = false;
        context.drawImage(img, Math.round(x - img.naturalWidth / 2), Math.round(y - img.naturalHeight / 2));
        context.restore();
      } else if (composed) {
        context.drawImage(composed.canvas, Math.round(x) - composed.ox, Math.round(y) - composed.oy);
      } else if (img && Number(img.naturalWidth) > 0) {
        context.drawImage(whiteIcon(img), x - size / 2, y - size / 2, size, size);
      } else {
        // Sprite pas encore chargé : pastille blanche en attendant.
        context.fillStyle = "#ffffff";
        context.beginPath();
        context.arc(x, y, 2.5, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  // Repères fixes toujours visibles (ex. relais de la Low) : rond plein
  // de diamètre size.
  for (const m of Array.isArray(pixelMarks) ? pixelMarks : []) {
    if (!m || !Number.isFinite(Number(m.x)) || !Number.isFinite(Number(m.y))) continue;
    const size = Number(m.size) > 0 ? Number(m.size) : 3;
    context.fillStyle = m.color || "#ff2828";
    context.beginPath();
    context.arc(m.x * scaleX, m.y * scaleY, size / 2, 0, Math.PI * 2);
    context.fill();
  }

  for (const ally of allies) {
    if (!ally || ally.hp <= 0) continue;
    // Joueur distant : meme taille qu'un NPC + meme portee radar.
    if (ally._net) {
      if (ally.alwaysShow !== true && !shouldShowNpc(player, ally, lockedNpc)) continue;
      const size = 2;
      context.fillStyle = ally.color || "rgba(80,160,255,0.95)";
      context.fillRect(ally.x * scaleX - size / 2, ally.y * scaleY - size / 2, size, size);
      continue;
    }
    context.fillStyle = "rgba(80,255,145,0.95)";
    context.beginPath();
    context.arc(ally.x * scaleX, ally.y * scaleY, 2.6, 0, Math.PI * 2);
    context.fill();
  }

  // REX / P.E.T actif : cercle vert 4x4 avec centre jaune 2x2.
  if (pet?.active === true && Number.isFinite(Number(pet.x)) && Number.isFinite(Number(pet.y))) {
    const px = pet.x * scaleX;
    const py = pet.y * scaleY;
    const petIcon = minimapIcon("pet");
    if (petIcon) {
      context.save();
      context.imageSmoothingEnabled = false;
      context.drawImage(petIcon, Math.round(px - petIcon.naturalWidth / 2), Math.round(py - petIcon.naturalHeight / 2));
      context.restore();
    } else {
    context.fillStyle = "#50ff91";
    context.beginPath();
    context.arc(px, py, 2, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#ffe14d";
    context.beginPath();
    context.arc(px, py, 1, 0, Math.PI * 2);
    context.fill();
    }
  }

  // Base de Combat : cercle couleur propriété, comme la base
  // (vert = à nous, jaune = NAP, rouge = ennemie, gris = vide).
  // Icône de station de combat (taille native) quand elle est fournie.
  const stationIcon = station?.icon;
  if (station && stationIcon && (stationIcon.naturalWidth || stationIcon.width)
    && Number.isFinite(Number(station.x)) && Number.isFinite(Number(station.y))) {
    const iw = stationIcon.naturalWidth || stationIcon.width, ih = stationIcon.naturalHeight || stationIcon.height;
    context.save();
    context.imageSmoothingEnabled = false;
    context.drawImage(stationIcon, Math.round(Number(station.x) * scaleX - iw / 2), Math.round(Number(station.y) * scaleY - ih / 2), iw, ih);
    context.restore();
  } else if (station && Number.isFinite(Number(station.x)) && Number.isFinite(Number(station.y))) {
    const rgb = hexToRgb(station.color || "#9aa3ad");
    // Échelle réelle : cœur et modules à la taille de leurs sprites en jeu,
    // modules à leur position exacte (dx/dy en unités monde).
    const disc = (wx, wy, wr) => {
      context.beginPath();
      context.ellipse(wx * scaleX, wy * scaleY, Math.max(1, wr * scaleX), Math.max(1, wr * scaleY), 0, 0, Math.PI * 2);
      context.fill();
      context.stroke();
    };
    context.save();
    context.fillStyle = `rgba(${rgb},0.25)`;
    context.strokeStyle = station.color || "#9aa3ad";
    context.lineWidth = 1;
    disc(Number(station.x), Number(station.y), Number(station.r) > 0 ? Number(station.r) : 175);
    for (const m of Array.isArray(station.modules) ? station.modules : []) {
      if (!m) continue;
      disc(Number(station.x) + (Number(m.dx) || 0), Number(station.y) + (Number(m.dy) || 0), Number(m.r) > 0 ? Number(m.r) : 105);
    }
    context.restore();
  }

  // Marqueurs (localisateur P.E.T) : rond qui s'éloigne en boucle,
  // comme le ping au clic mais plus discret et plus fin.
  for (const marker of markers || []) {
    if (!marker || !Number.isFinite(Number(marker.x)) || !Number.isFinite(Number(marker.y))) continue;
    const mx = marker.x * scaleX;
    const my = marker.y * scaleY;
    if (marker.danger) {
      // Ping « danger » du groupe : même marqueur que le rassemblement
      // (minimapmarker, 25 images par cycle), recoloré en rouge.
      const period = Number(marker.period) > 0 ? Number(marker.period) : 0.5;
      const elapsed = Math.max(0, (performance.now() - Number(marker.t0 || 0)) / 1000);
      drawMinimapStrip(context, "minimapmarker", ((elapsed % period) / period) * 25, mx, my, 25, true);
      continue;
    }
    if (marker.strip) {
      // Ping de groupe officiel (minimapmarker) : 25 images par cycle.
      const period = Number(marker.period) > 0 ? Number(marker.period) : 0.5;
      const elapsed = Math.max(0, (performance.now() - Number(marker.t0 || 0)) / 1000);
      drawMinimapStrip(context, marker.strip, ((elapsed % period) / period) * 25, mx, my);
      continue;
    }
    if (marker.square) {
      // Point carré plein, comme les NPC mais à la taille demandée.
      const size = Number(marker.square) || 4;
      context.fillStyle = marker.color || "#3dff7a";
      context.fillRect(mx - size / 2, my - size / 2, size, size);
      continue;
    }
    if (marker.cross) {
      const blink = Math.floor(performance.now() / 250) % 2 === 0;
      if (!blink) continue;
      context.save();
      context.strokeStyle = marker.color || "#ff3b4f";
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(mx - 5, my - 5); context.lineTo(mx + 5, my + 5);
      context.moveTo(mx + 5, my - 5); context.lineTo(mx - 5, my + 5);
      context.stroke();
      context.restore();
      continue;
    }
    if (marker.pulse) {
      // Localisateur P.E.T : ping ennemi XXL — double anneau + pastille + croix.
      const now = performance.now() / 1000;
      const fast = (now % 1.2) / 1.2;
      const slow = (now % 2.4) / 2.4;
      const color = marker.color || "#ff2e4d";
      context.save();
      // Halo extérieur lent, épais.
      context.globalAlpha = (1 - slow) * 0.95;
      context.lineWidth = 3;
      context.strokeStyle = color;
      context.beginPath();
      context.arc(mx, my, 4 + 16 * slow, 0, Math.PI * 2);
      context.stroke();
      // Anneau intérieur rapide.
      context.globalAlpha = (1 - fast) * 0.95;
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(mx, my, 3 + 9 * fast, 0, Math.PI * 2);
      context.stroke();
      context.restore();
      // Pastille centrale pleine + contour blanc : repère fixe bien visible.
      context.save();
      context.fillStyle = color;
      context.beginPath();
      context.arc(mx, my, 3.5, 0, Math.PI * 2);
      context.fill();
      context.lineWidth = 1.5;
      context.strokeStyle = "rgba(255,255,255,0.95)";
      context.stroke();
      // Croix blanche clignotante par-dessus.
      if (Math.floor(now * 4) % 2 === 0) {
        context.lineWidth = 2;
        context.strokeStyle = "#ffffff";
        context.beginPath();
        context.moveTo(mx - 6, my - 6); context.lineTo(mx + 6, my + 6);
        context.moveTo(mx + 6, my - 6); context.lineTo(mx - 6, my + 6);
        context.stroke();
      }
      context.restore();
      continue;
    }
    const s = 4;
    context.save();
    context.fillStyle = marker.color || "#ffe14d";
    context.beginPath();
    context.moveTo(mx, my - s);
    context.lineTo(mx + s, my);
    context.lineTo(mx, my + s);
    context.lineTo(mx - s, my);
    context.closePath();
    context.fill();
    context.restore();
  }

  // Joueur : lignes horizontale + verticale sur toute la mini-carte.
  const playerX = player.x * scaleX;
  const playerY = player.y * scaleY;
  context.save();
  context.strokeStyle = "rgba(150,155,165,1)";
  context.lineWidth = 0.5;
  context.beginPath();
  context.moveTo(0, playerY);
  context.lineTo(width, playerY);
  context.moveTo(playerX, 0);
  context.lineTo(playerX, height);
  context.stroke();
  context.restore();

  if (moveTarget?.active && !player.dead) {
    const targetX = moveTarget.x * scaleX;
    const targetY = moveTarget.y * scaleY;
    context.save();
    context.globalAlpha = 0.35;
    context.lineWidth = 1;
    context.strokeStyle = "rgba(124,240,255,0.75)";
    context.beginPath();
    context.moveTo(player.x * scaleX, player.y * scaleY);
    context.lineTo(targetX, targetY);
    context.stroke();
    // Destination : petite croix discrète, pas de boule.
    const crossArm = 4;
    context.globalAlpha = 0.6;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(targetX - crossArm, targetY);
    context.lineTo(targetX + crossArm, targetY);
    context.moveTo(targetX, targetY - crossArm);
    context.lineTo(targetX, targetY + crossArm);
    context.stroke();
    context.restore();
  }

  if (ping) {
    const progress = clamp(ping.t / ping.dur, 0, 1);
    const radius = 3 + 10 * progress;
    context.save();
    context.globalAlpha = (1 - progress) * 0.7;
    context.lineWidth = 1;
    context.strokeStyle = "rgba(255,210,122,0.95)";
    context.beginPath();
    context.arc(ping.x * scaleX, ping.y * scaleY, radius, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }

  context.strokeStyle = "rgba(124,240,255,0.25)";
  context.lineWidth = 1;
  context.strokeRect(
    (camera.x - viewportWidth / 2) * scaleX,
    (camera.y - viewportHeight / 2) * scaleY,
    viewportWidth * scaleX,
    viewportHeight * scaleY,
  );

  // Fine bande rouge aux limites du monde : elle laisse entrevoir la zone de
  // radiations sans masquer les informations importantes de la mini-carte.
  const radiationBand = Math.max(7, Math.min(11, Math.round(Math.min(width, height) * 0.055)));
  context.save();
  const topRadiation = context.createLinearGradient(0, 0, 0, radiationBand);
  topRadiation.addColorStop(0, "rgba(220,48,62,0.15)");
  topRadiation.addColorStop(1, "rgba(255,28,42,0)");
  context.fillStyle = topRadiation;
  context.fillRect(0, 0, width, radiationBand);
  context.translate(width, height);
  context.rotate(Math.PI);
  context.fillRect(0, 0, width, radiationBand);
  context.restore();

  context.save();
  const sideRadiation = context.createLinearGradient(0, 0, radiationBand, 0);
  sideRadiation.addColorStop(0, "rgba(220,48,62,0.15)");
  sideRadiation.addColorStop(1, "rgba(255,28,42,0)");
  context.fillStyle = sideRadiation;
  context.fillRect(0, 0, radiationBand, height);
  context.translate(width, height);
  context.rotate(Math.PI);
  context.fillRect(0, 0, radiationBand, height);
  context.restore();
}

// Quadrillage : colonnes A, B, C… (gauche → droite), lignes 1, 2, 3…
// (haut → bas). Cases à peu près carrées selon le format de la carte.
const MINIMAP_GRID_COLS = 8;
function drawMinimapGrid(context, width, height) {
  if (!(width > 0 && height > 0)) return;
  const cols = MINIMAP_GRID_COLS;
  const rows = Math.max(3, Math.min(10, Math.round(cols * height / width)));
  const cw = width / cols, ch = height / rows;
  context.save();
  context.strokeStyle = "rgba(124,240,255,0.16)";
  context.lineWidth = 1;
  context.beginPath();
  for (let i = 1; i < cols; i++) {
    const x = Math.round(i * cw) + 0.5;
    context.moveTo(x, 0); context.lineTo(x, height);
  }
  for (let j = 1; j < rows; j++) {
    const y = Math.round(j * ch) + 0.5;
    context.moveTo(0, y); context.lineTo(width, y);
  }
  context.stroke();
  const fontPx = Math.max(7, Math.min(10, Math.round(Math.min(cw, ch) * 0.28)));
  context.font = `800 ${fontPx}px ui-sans-serif, system-ui`;
  context.textAlign = "left";
  context.textBaseline = "top";
  context.fillStyle = "rgba(170,235,250,0.42)";
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      context.fillText(`${String.fromCharCode(65 + i)}${j + 1}`, Math.round(i * cw) + 2, Math.round(j * ch) + 2);
    }
  }
  context.restore();
}
