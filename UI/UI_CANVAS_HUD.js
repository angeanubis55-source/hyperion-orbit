"use strict";

import { clamp } from "../SRC/CORE/COLLISION.js";
import { hpHueColor } from "../SRC/CORE/RENDERING.js";
import { formatInteger } from "../SRC/CORE/NUMBER_FORMAT.js";

// Boss à grosse barre (même barre que le convoi du Père Noël : 220 x 7,
// fond sombre, couleur selon la vie, contour blanc léger), TOUJOURS affichée
// (sélection et option des barres NPC ignorées).
// PV « X / X » centrés au-dessus, bouclier collé dessous, « X / X » centré
// sous le bouclier. Hauteur du bloc au-dessus du NPC : BOSS_BAR_TOP (écran).
// Valeur = ancrage monde au-dessus du centre (sommet visible du sprite + marge) :
// le rayon de collision (r = 18) est bien plus petit que le sprite (572).
export const BOSS_BAR_TYPES = new Map([["npc_Gygerim_Overlord", 255]]);
export const BOSS_BAR_TOP = 70;
export function bossBarAnchor(npc) {
  return BOSS_BAR_TYPES.get(npc?.type) ?? (Number(npc?.r) || 18);
}
function drawBossBars(context, npc) {
  const bw = 220, bh = 7, bx = -bw / 2, by = -44;
  const hpPct = clamp(npc.hp / Math.max(1, npc.hpMax), 0, 1);
  const hasSh = (npc.shMax || 0) > 0;
  const shPct = hasSh ? clamp(npc.sh / npc.shMax, 0, 1) : 0;
  context.save();
  context.globalAlpha = 0.95;
  context.fillStyle = "rgba(0,0,0,0.45)";
  context.fillRect(bx, by, bw, bh * (hasSh ? 2 : 1));
  context.fillStyle = hpHueColor(hpPct, 0.98);
  context.fillRect(bx, by, bw * hpPct, bh);
  if (hasSh) {
    context.fillStyle = "rgba(124,240,255,0.90)";
    context.fillRect(bx, by + bh, bw * shPct, bh);
  }
  context.lineWidth = 1.5;
  context.strokeStyle = "rgba(255,255,255,0.22)";
  context.strokeRect(bx - 0.5, by - 0.5, bw + 1, bh + 1);
  if (hasSh) context.strokeRect(bx - 0.5, by + bh - 0.5, bw + 1, bh + 1);
  context.globalAlpha = 1;
  context.font = "700 14px system-ui";
  context.textAlign = "center";
  context.fillStyle = "#eaffea";
  context.textBaseline = "bottom";
  context.fillText(`${formatInteger(Math.ceil(npc.hp))} / ${formatInteger(Math.ceil(npc.hpMax))}`, 0, by - 4);
  if (hasSh) {
    context.fillStyle = "#c8f6ff";
    context.textBaseline = "top";
    context.fillText(`${formatInteger(Math.ceil(Math.max(0, npc.sh)))} / ${formatInteger(Math.ceil(npc.shMax))}`, 0, by + bh * 2 + 4);
  }
  context.restore();
}

export function drawToastMessage(context, toast, viewportWidth, viewportHeight) {
  if (!context || !toast) return;
  const progress = toast.dur === Infinity ? 0 : clamp(toast.t / toast.dur, 0, 1);
  let alpha = toast.fixed ? clamp(toast.alpha ?? 0, 0, 1) : 1 - progress;
  const y = viewportHeight * 0.35 + (1 - progress) * 8;
  const isSafe = toast.fixed && (toast.text === "Zone de Non-Agression" || toast.text === "Vous êtes en zone de radiations");
  if (toast.pulse) {
    const puls = 0.55 + 0.45 * Math.sin(performance.now() / 1000 * Math.PI * 2 * 0.6);
    alpha *= puls;
  }
  context.save();
  context.globalAlpha = alpha;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = isSafe ? "900 22px ui-sans-serif, system-ui" : "1000 44px ui-sans-serif, system-ui";
  context.lineWidth = 0;
  context.strokeStyle = "rgba(5,8,20,0.85)";
  context.strokeText(toast.text, viewportWidth / 2, y);
  context.fillStyle = "rgba(215,226,255,0.95)";
  context.fillText(toast.text, viewportWidth / 2, y);
  context.restore();
}

export function drawMoveTargetMarker(context, target, offsetX, offsetY, uiScale = 1) {
  if (!context || !target?.active) return;
  const k = Number(uiScale) > 0 ? Number(uiScale) : 1;
  const x = 0;
  const y = 0;
  context.save();
  // Taille écran (zoom) : dessiné autour du point visé.
  context.translate(target.x + offsetX, target.y + offsetY);
  if (k !== 1) context.scale(k, k);
  context.globalAlpha = 0.9;
  context.strokeStyle = "rgba(124,240,255,0.75)";
  context.lineWidth = 2;
  context.beginPath();
  context.arc(x, y, 16, 0, Math.PI * 2);
  context.stroke();
  context.globalAlpha = 0.7;
  context.beginPath();
  context.moveTo(x - 10, y);
  context.lineTo(x + 10, y);
  context.moveTo(x, y - 10);
  context.lineTo(x, y + 10);
  context.stroke();
  context.restore();
}

export function drawTargetLock(context, entity, image, sprite, offsetX, offsetY, time, uiScale = 1) {
  if (!context || !entity || entity.hp <= 0 || !image || !sprite) return;
  const k = Number(uiScale) > 0 ? Number(uiScale) : 1;
  const x = entity.x + offsetX;
  const y = entity.y + offsetY + (sprite.yOff || 0);
  const w = sprite.w * k, h = sprite.h * k;
  context.save();
  context.globalAlpha = 0.95;
  context.imageSmoothingEnabled = false;
  context.drawImage(image, x - w / 2, y - h / 2, w, h);
  context.restore();
}

// Anneaux dorés GG façon DarkOrbit : 1 anneau par gate terminée, en 2 rangées
// de 3 AU-DESSUS du grade (visible par tous).
//   haut : epsilon (gauche), delta (milieu), zeta (droite)
//   bas  : alpha (gauche), beta (milieu), gamma (droite)
// Kronos : rien a afficher (anneaux alpha-zeta uniquement).
// Bits : alpha=1, beta=2, gamma=4, delta=8, epsilon=16, zeta=32, kronos=64.
const GG_RING_BITS_HUD = Object.freeze({ alpha: 1, beta: 2, gamma: 4, delta: 8, epsilon: 16, zeta: 32, kronos: 64 });
const GG_RING_GRID_HUD = Object.freeze([
  Object.freeze({ id: "epsilon", col: 0, row: 0 }),
  Object.freeze({ id: "delta", col: 1, row: 0 }),
  Object.freeze({ id: "zeta", col: 2, row: 0 }),
  Object.freeze({ id: "alpha", col: 0, row: 1 }),
  Object.freeze({ id: "beta", col: 1, row: 1 }),
  Object.freeze({ id: "gamma", col: 2, row: 1 }),
]);
function drawGgRingsAboveRank(context, mask, rankCenterX, rankTopY) {
  const bits = Math.max(0, Math.floor(Number(mask) || 0));
  if (!(bits > 0)) return;
  const gap = 5.5;
  const rowGap = 5.5;
  for (const spot of GG_RING_GRID_HUD) {
    if (!(bits & GG_RING_BITS_HUD[spot.id])) continue;
    const cx = rankCenterX + (spot.col - 1) * gap;
    const cy = rankTopY - 5 - (1 - spot.row) * rowGap;
    context.save();
    context.globalAlpha = 0.95;
    // Simple cercle doré, glow quasi nul.
    context.strokeStyle = "#FFD700";
    context.lineWidth = 1.1;
    context.shadowColor = "rgba(255,184,0,0.35)";
    context.shadowBlur = 1.5;
    context.beginPath();
    context.arc(cx, cy, 2.1, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }
}
// ============================================================
// Textes en cache image (plaques des joueurs, nom des P.E.T) : fillText est
// très coûteux sous Firefox pour les emojis couleur et les caractères qui
// demandent une police de secours (pseudos à symboles), redessinés à
// chaque frame. Chaque texte (police + couleur) est rendu UNE fois dans un
// petit canvas 2x, puis simplement recopié (drawImage).
// ============================================================
const TEXT_SPRITE_SCALE = 2;
const TEXT_SPRITE_PAD = 4;
const TEXT_SPRITE_MAX = 300;
const textSprites = new Map();
let textMeasureCtx = null;

function textSpriteFontPx(font) {
  const m = /(\d+(?:\.\d+)?)px/.exec(String(font || ""));
  return m ? Number(m[1]) : 13;
}

// Un canvas peut perdre son contenu (contexte perdu : réinitialisation GPU,
// mémoire, fenêtre réduite longtemps) : l'image en cache devient vide et le
// texte disparaît pour de bon (ex : nom de son P.E.T, la place restait
// réservée entre le tag et la firme). On jette l'entrée dès que le contexte
// est perdu/restauré, et on redessine chaque texte au moins toutes les 20 s.
const TEXT_SPRITE_TTL_MS = 20000;
const textSpriteNow = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
export function getTextSprite(text, font, color) {
  const key = `${font}\u0001${color}\u0001${text}`;
  let sprite = textSprites.get(key);
  if (sprite && (sprite.g?.isContextLost?.() === true || textSpriteNow() - sprite.at > TEXT_SPRITE_TTL_MS)) {
    textSprites.delete(key);
    sprite = null;
  }
  if (sprite) {
    // LRU : remis en fin de liste à chaque usage.
    textSprites.delete(key);
    textSprites.set(key, sprite);
    return sprite;
  }
  if (typeof document === "undefined") return null;
  if (!textMeasureCtx) textMeasureCtx = document.createElement("canvas").getContext("2d");
  textMeasureCtx.font = font;
  const width = textMeasureCtx.measureText(text).width;
  const pad = TEXT_SPRITE_PAD;
  const w = Math.ceil(width + pad * 2);
  const h = Math.ceil(textSpriteFontPx(font) * 1.6 + pad * 2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, w * TEXT_SPRITE_SCALE);
  canvas.height = Math.max(1, h * TEXT_SPRITE_SCALE);
  // Canvas logiciel : voir SPRITE_OUTLINE_CACHE.js (au-delà de ~16 500 px,
  // Chrome passe le canvas sur la carte graphique, et chez certains joueurs
  // ces canvas ressortaient vides : nom long du P.E.T invisible).
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.scale(TEXT_SPRITE_SCALE, TEXT_SPRITE_SCALE);
  g.font = font;
  g.textAlign = "left";
  g.textBaseline = "top";
  g.fillStyle = color;
  g.fillText(text, pad, pad);
  sprite = { canvas, g, width, w, h, pad, at: textSpriteNow() };
  const drop = () => { if (textSprites.get(key) === sprite) textSprites.delete(key); };
  try { canvas.addEventListener("contextlost", drop); canvas.addEventListener("contextrestored", drop); } catch {}
  textSprites.set(key, sprite);
  if (textSprites.size > TEXT_SPRITE_MAX) textSprites.delete(textSprites.keys().next().value);
  return sprite;
}

// Dessine `text` (textBaseline "top") à (x, y) ; align : left / center / right.
// Renvoie la largeur du texte (comme measureText).
export function drawTextSprite(context, text, font, color, x, y, align = "center") {
  const sprite = getTextSprite(String(text), font, color);
  if (!sprite) {
    context.font = font;
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = "top";
    context.fillText(String(text), x, y);
    return context.measureText(String(text)).width;
  }
  const left = align === "center" ? x - sprite.width / 2 : align === "right" ? x - sprite.width : x;
  const prevSmooth = context.imageSmoothingEnabled;
  context.imageSmoothingEnabled = true;
  context.drawImage(sprite.canvas, left - sprite.pad, y - sprite.pad, sprite.w, sprite.h);
  context.imageSmoothingEnabled = prevSmooth;
  return sprite.width;
}

export function drawPlayerStatus(context, player, playerName, x, y, rankImage = null, factionImage = null, droneIndicators = [], droneFormationImage = null, moduleIndicators = [], adminTag = false, showDetails = true, nameColor = "rgba(255,255,255,0.95)", tagColor = null, ggMask = 0, smoothRender = true, titleInfo = null) {
  if (!context || !player || player.dead) return;
  const width = 120;
  const height = 4;
  const barX = x - width / 2;
  const barY = y - player.r - 72;
  const hpPercent = clamp(player.hp / player.hpMax, 0, 1);
  const shieldPercent = player.shMax > 0 ? clamp(player.sh / player.shMax, 0, 1) : 0;
  context.save();
  if (showDetails) {
  context.globalAlpha = 0.95;
  context.fillStyle = "rgba(0,0,0,0.45)";
  context.fillRect(barX, barY, width, height);
  context.fillStyle = hpHueColor(hpPercent, 0.98);
  context.fillRect(barX, barY, width * hpPercent, height);
  context.strokeStyle = "rgba(255,255,255,0.22)";
  context.lineWidth = 1.5;
  context.strokeRect(barX - 0.5, barY - 0.5, width + 1, height + 1);
  const indicatorSize = 4;
  const indicatorGap = 2;
  const indicatorY = barY - 5 - indicatorSize;
  if (droneFormationImage?.complete && droneFormationImage.naturalWidth > 0) {
      const formationWidth = 40;
      const formationHeight = 40;
      context.imageSmoothingEnabled = true;
      context.drawImage(
        droneFormationImage,
        barX - 10 - formationWidth,
        barY + height / 2 - formationHeight / 2 - 3,
        formationWidth,
        formationHeight,
      );
  }
  if (Array.isArray(droneIndicators) && droneIndicators.length) {
    droneIndicators.forEach((color, index) => {
      context.fillStyle = color;
      context.fillRect(barX + index * (indicatorSize + indicatorGap), indicatorY, indicatorSize, indicatorSize);
    });
  }
  if (Array.isArray(moduleIndicators) && moduleIndicators.length) {
    moduleIndicators.forEach((color, index) => {
      context.fillStyle = color;
      context.fillRect(barX + width - indicatorSize - index * (indicatorSize + indicatorGap), indicatorY, indicatorSize, indicatorSize);
    });
  }
  if (player.shMax > 0) {
    const shieldY = barY + height;
    context.fillStyle = "rgba(0,0,0,0.45)";
    context.fillRect(barX, shieldY, width, height);
    context.fillStyle = "rgba(124,240,255,0.90)";
    context.fillRect(barX, shieldY, width * shieldPercent, height);
    context.strokeStyle = "rgba(255,255,255,0.22)";
    context.strokeRect(barX - 0.5, shieldY - 0.5, width + 1, height + 1);
  }
  }
  context.textAlign = "center";
  context.textBaseline = "top";
  const displayName = playerName || "Pilote";
  const nameY = y + player.r + 90;
  // Titre affichable (fenêtre Titre) : sous le pseudo, visible par tous.
  // titleInfo = { text, color } ou null si masqué / aucun.
  if (titleInfo && titleInfo.text) {
    drawTextSprite(context, `< ${String(titleInfo.text)} >`, "800 12px ui-sans-serif, system-ui", titleInfo.color || "rgba(255,243,176,0.95)", x, nameY + 20);
  }
  // Vaisseau Police : anonymat — ni pseudo ni firme. Tag [ADMIN] arc-en-ciel
  // (balayage animé de gauche à droite) + grade admin, centrés.
  if (adminTag === true) {
    const adminText = "[ADMIN]";
    context.font = "900 13px ui-sans-serif, system-ui";
    const tagW = context.measureText(adminText).width;
    const startX = x - tagW / 2;
    const sweep = (performance.now() / 1000 * 180) % 360;
    let ax = startX;
    const prevAlign = context.textAlign;
    context.textAlign = "left";
    for (let i = 0; i < adminText.length; i++) {
      context.fillStyle = `hsl(${(sweep + i * 38) % 360},100%,62%)`;
      context.fillText(adminText[i], ax, nameY);
      ax += context.measureText(adminText[i]).width;
    }
    context.textAlign = prevAlign;
    if (rankImage?.complete && rankImage.naturalWidth > 0) {
      context.drawImage(
        rankImage,
        startX - rankImage.naturalWidth - 5,
        nameY,
        rankImage.naturalWidth,
        rankImage.naturalHeight,
      );
      drawGgRingsAboveRank(context, ggMask, startX - rankImage.naturalWidth / 2 - 5, nameY);
    } else {
      drawGgRingsAboveRank(context, ggMask, startX - 16, nameY);
    }
    context.restore();
    return;
  }
  // Même police que le nom du P.E.T (ORBIT_ENGINE : drawPet).
  const nameFont = "900 13px ui-sans-serif, system-ui";
  context.font = nameFont;
  const textWidth = getTextSprite(displayName, nameFont, nameColor)?.width ?? context.measureText(displayName).width;
  // Tag de clan [TAG] en blanc (ou couleur diplo : rouge guerre, jaune
  // foncé NAP, vert alliance), pseudo dans la couleur relationnelle
  // (vert clan, rouge guerre, jaune NAP/escadrille, bleu firme...).
  const clanSplit = /^\[([\s\S]{1,32})\] ([\s\S]+)$/.exec(displayName);
  if (clanSplit) {
    const tagPart = `[${clanSplit[1]}] `;
    let tx = x - textWidth / 2;
    tx += drawTextSprite(context, tagPart, nameFont, tagColor || "rgba(255,255,255,0.95)", tx, nameY, "left");
    drawTextSprite(context, clanSplit[2], nameFont, nameColor, tx, nameY, "left");
  } else {
    drawTextSprite(context, displayName, nameFont, nameColor, x, nameY);
  }
  const smooth = smoothRender !== false;
  context.imageSmoothingEnabled = smooth;
  if (smooth) context.imageSmoothingQuality = "low";
  if (rankImage?.complete && rankImage.naturalWidth > 0) {
    context.drawImage(
      rankImage,
      x - textWidth / 2 - rankImage.naturalWidth - 5,
      nameY,
      rankImage.naturalWidth,
      rankImage.naturalHeight,
    );
    drawGgRingsAboveRank(context, ggMask, x - textWidth / 2 - rankImage.naturalWidth / 2 - 5, nameY);
  } else {
    drawGgRingsAboveRank(context, ggMask, x - textWidth / 2 - 11, nameY);
  }
  if (factionImage?.complete && factionImage.naturalWidth > 0) {
    context.drawImage(
      factionImage,
      x + textWidth / 2 + 5,
      nameY,
      factionImage.naturalWidth,
      factionImage.naturalHeight,
    );
  }
  context.restore();
}

// uiScale (1 / zoom monde) : barres en taille écran, ancrées au-dessus du
// NPC (le nom est déjà ramené en taille écran par le contexte principal).
export function drawNpcStatus(context, npc, label, showBars, uiScale = 1) {
  if (!context || !npc || npc.hp <= 0) return;
  const k = Number(uiScale) > 0 ? Number(uiScale) : 1;
  if (BOSS_BAR_TYPES.has(npc.type)) {
    context.save();
    context.translate(0, -bossBarAnchor(npc));
    if (k !== 1) context.scale(k, k);
    drawBossBars(context, npc);
    context.restore();
  } else if (showBars) {
    context.save();
    context.translate(0, -npc.r);
    if (k !== 1) context.scale(k, k);
    const hpPercent = clamp(npc.hp / npc.hpMax, 0, 1);
    const width = npc.r * 2.6;
    const height = 4;
    const x = -width / 2;
    const y = -35 - height;
    if ((npc.shMax || 0) > 0) {
      const shieldPercent = clamp(npc.sh / npc.shMax, 0, 1);
      context.save();
      context.globalAlpha = 0.95;
      context.fillStyle = "rgba(0,0,0,0.45)";
      context.fillRect(x, y + height, width, height);
      context.fillStyle = "rgba(124,240,255,0.90)";
      context.fillRect(x, y + height, width * shieldPercent, height);
      context.strokeStyle = "rgba(255,255,255,0.22)";
      context.lineWidth = 1;
      context.strokeRect(x - 0.5, y + height - 0.5, width + 1, height + 1);
      context.restore();
    }
    context.save();
    context.globalAlpha = 0.95;
    context.fillStyle = "rgba(0,0,0,0.45)";
    context.fillRect(x, y, width, height);
    context.fillStyle = hpHueColor(hpPercent, 0.98);
    context.fillRect(x, y, width * hpPercent, height);
    context.strokeStyle = "rgba(255,255,255,0.22)";
    context.lineWidth = 1.5;
    context.strokeRect(x - 0.5, y - 0.5, width + 1, height + 1);
    context.restore();
    context.restore();
  }
  context.save();
  context.globalAlpha = 0.98;
  context.font = "900 13px ui-sans-serif, system-ui";
  context.textAlign = "center";
  context.textBaseline = "top";
  context.fillStyle = "rgba(255,59,78,0.95)";
  context.fillText(label, 0, npc.r + 35 * k);
  context.restore();
}
