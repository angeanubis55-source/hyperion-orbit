import { SHIP_ENGINE_ASSIGNMENTS, SHIP_ENGINE_POSITIONS } from "./SHIP_ENGINE.js";

const TAU = Math.PI * 2;

// Ordre de dessin des flammes (dessus / dessous la coque). Les sprites sont
// vus de haut avec une caméra légèrement inclinée vers le nord : une flamme
// qui part vers le haut de l'écran s'éloigne de la caméra et passe donc
// DERRIÈRE la coque ; une flamme qui descend vient vers la caméra et reste
// devant. Proche de l'horizontale (±15°), c'est la profondeur de chaque
// réacteur qui décide : le plus haut à l'écran (le plus loin) passe dessous,
// le plus bas reste dessus. Vérifié sur toutes les classes de réacteurs.
const ENGINE_UNDER_SLOPE = Math.sin(15 * Math.PI / 180);
const ENGINE_DEPTH_MARGIN = 4;
export function markEngineLayers(emitters, heading) {
  const dirY = Math.sin(heading + Math.PI);
  let minY = Infinity, maxY = -Infinity;
  for (const e of emitters) { if (e.y < minY) minY = e.y; if (e.y > maxY) maxY = e.y; }
  const midY = (minY + maxY) / 2;
  for (const e of emitters) {
    if (dirY < -ENGINE_UNDER_SLOPE) e.under = true;
    else if (dirY > ENGINE_UNDER_SLOPE) e.under = false;
    else e.under = emitters.length > 1 && e.y < midY - ENGINE_DEPTH_MARGIN;
  }
  return emitters;
}
// layer : "under" (avant la coque), "over" (après), null = toutes.
export function engineLayerMatch(emitter, layer) {
  if (!layer) return true;
  return layer === "under" ? emitter.under === true : emitter.under !== true;
}

// Flammes alternatives par engineType (game.xml). Les types absents d'ici
// retombent sur la flamme par défaut (engine0). Chaque séquence va de la
// flamme pleine à vide ; son nombre de frames est ramené sur les 16 du défaut.
const ENGINE_VARIANTS = Object.freeze({
  1: { path: "ASSETS/SHIP_ENGINE_1/", frames: 5, width: 53, height: 32, anchorX: 2, anchorY: 16 },
  3: { path: "ASSETS/SHIP_ENGINE_3/", frames: 12, width: 128, height: 128, anchorX: 48, anchorY: 64 },
  4: { path: "ASSETS/SHIP_ENGINE_4/", frames: 15, width: 60, height: 60, anchorX: 12, anchorY: 30 },
  5: { path: "ASSETS/SHIP_ENGINE_5/", frames: 16, width: 128, height: 128, anchorX: 11, anchorY: 61 },
  6: { path: "ASSETS/SHIP_ENGINE_6/", frames: 16, width: 128, height: 128, anchorX: 42, anchorY: 69 },
});

// Taille par réacteur (classe de positions -> sortie -> échelle) : flamme
// et fumée réduites. Créations originales : réacteur central plus petit.
const ENGINE_OUTPUT_SCALE = Object.freeze({
  ship_scarlet_fang: { center: 0.55 },
  ship_azure_talon: { center: 0.55 },
});

export class ShipEngine {
  constructor(loadImage, options = {}) {
    this.path = options.path || "ASSETS/SHIP_ENGINE/";
    this.frames = options.frames || 16;
    this.fps = options.fps || 30;
    this.width = options.width || 62;
    this.height = options.height || 61;
    this.anchorX = options.anchorX ?? 23;
    this.anchorY = options.anchorY ?? 31;
    this.gap = options.gap ?? 8;
    this.trailRear = options.trailRear ?? 18;
    this.images = new Array(this.frames);
    this.ready = false;
    this.states = new WeakMap();
    Promise.all(Array.from({ length: this.frames }, (_, index) =>
      loadImage(`${this.path}${index + 1}.png`, { priority: true }).then(image => (this.images[index] = image))
    )).then(() => { this.ready = true; });
    this.loadImage = loadImage;
    this.variants = new Map();
  }

  // Flamme à utiliser pour ce vaisseau : variante chargée à la demande,
  // ou null pour la flamme par défaut (aussi tant que la variante charge).
  variant(pack) {
    const type = Number(this.assignment(pack)?.engineType) || 0;
    const def = ENGINE_VARIANTS[type];
    if (!def) return null;
    let v = this.variants.get(type);
    if (!v) {
      v = { ...def, images: new Array(def.frames), ready: false };
      this.variants.set(type, v);
      Promise.all(Array.from({ length: def.frames }, (_, index) =>
        this.loadImage(`${def.path}${index + 1}.png`, { priority: true }).then(image => (v.images[index] = image))
      )).then(() => { v.ready = true; }).catch(() => {});
    }
    return v.ready ? v : null;
  }

  assignment(pack) {
    return SHIP_ENGINE_ASSIGNMENTS[pack?.id] || null;
  }

  spriteFrame(entity, pack) {
    const count = Math.max(1, Number(pack?.frames) || 1);
    const directionalCount = count === 33 ? 32 : count;
    const angle = (entity?.angle || 0) + (pack?.angleOffset || 0);
    const normalized = ((angle % TAU) + TAU) % TAU;
    return Math.floor(normalized / TAU * directionalCount) % directionalCount;
  }

  heading(entity, pack, frame = this.spriteFrame(entity, pack)) {
    const count = Math.max(1, Number(pack?.frames) || 1);
    const directionalCount = count === 33 ? 32 : count;
    return frame * TAU / directionalCount - (pack?.angleOffset || 0);
  }

  emitters(entity, pack, exactFrame = null) {
    const assignment = this.assignment(pack);
    const outputs = assignment && SHIP_ENGINE_POSITIONS[assignment.positionClass];
    if (!outputs) return [];
    const frame = exactFrame ?? this.spriteFrame(entity, pack);
    const image = pack?._imgs?.[frame] || pack?._imgs?.[0];
    const drawWidth = Number(pack?.w ?? image?.naturalWidth ?? 1);
    const drawHeight = Number(pack?.h ?? image?.naturalHeight ?? 1);
    const scaleX = image?.naturalWidth ? drawWidth / image.naturalWidth : 1;
    const scaleY = image?.naturalHeight ? drawHeight / image.naturalHeight : 1;
    const scales = ENGINE_OUTPUT_SCALE[assignment.positionClass] || null;
    const list = Object.entries(outputs).flatMap(([key, points]) => {
      let point = points?.[frame % points.length];
      if (!point && points?.length) {
        // game.xml officiel incomplet (Spectrum / Spectrum Plus : 31 paires
        // pour 32 frames sur les listes latérales) : on referme la boucle au
        // milieu du segment dernier→premier au lieu de couper le réacteur
        // sur cette orientation.
        const valid = points.filter(Boolean);
        if (valid.length) {
          const first = valid[0], last = valid[valid.length - 1];
          point = [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
        }
      }
      return point ? [{ x: point[0] * scaleX, y: point[1] * scaleY, calibrated: true, scale: scales?.[key] || 1 }] : [];
    });
    return markEngineLayers(list, this.heading(entity, pack, frame));
  }

  update(entity, pack, dt, enabled = true) {
    let state = this.states.get(entity);
    if (!state) {
      state = { position: this.frames - 1 };
      this.states.set(entity, state);
    }
    if (!enabled || !this.assignment(pack)) {
      state.position = this.frames - 1;
      return;
    }
    const moving = !entity.dead && Math.hypot(entity.vx || 0, entity.vy || 0) > 8;
    state.position = Math.max(0, Math.min(this.frames - 1,
      state.position + (moving ? -1 : 1) * this.fps * dt));
  }

  draw(ctx, entity, pack, imageReady, exactFrame = null, layer = null) {
    const state = this.states.get(entity);
    if (!this.ready || !state || state.position >= this.frames - 0.01) return;
    const v = this.variant(pack);
    const image = v
      ? v.images[Math.min(v.frames - 1, Math.floor(state.position * v.frames / this.frames))]
      : this.images[Math.min(this.frames - 1, Math.floor(state.position))];
    if (!imageReady(image)) return;
    const frame = exactFrame ?? this.spriteFrame(entity, pack);
    const emitters = this.emitters(entity, pack, frame).filter(e => engineLayerMatch(e, layer));
    if (!emitters.length) return;
    const angle = this.heading(entity, pack, frame);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = "lighter";
    for (const emitter of emitters) {
      ctx.save();
      ctx.translate(emitter.x, emitter.y);
      ctx.rotate(angle + Math.PI);
      if (emitter.scale && emitter.scale !== 1) ctx.scale(emitter.scale, emitter.scale);
      if (v) ctx.drawImage(image, -v.anchorX, -v.anchorY, v.width, v.height);
      else ctx.drawImage(image, -this.anchorX, -this.anchorY, this.width, this.height);
      ctx.restore();
    }
    ctx.restore();
  }
}
