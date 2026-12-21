import { PET_ENGINE_CLASSES, petEngineClassFor } from "./PET_ENGINE.js";
import { markEngineLayers, engineLayerMatch } from "../SHIP/SHIP_ENGINE_RENDERER.js";

const TAU = Math.PI * 2;

// Design dessiné, retrouvé par le chemin de son image (PET/PET_DESIGNS/<id>/).
// Sprite de base (ou canvas composé) : P.E.T normal.
const designBySprite = new WeakMap();
function spriteDesignId(image) {
  if (!image || typeof image !== "object") return "";
  let id = designBySprite.get(image);
  if (id === undefined) {
    const src = String(image.currentSrc || image.src || "");
    const m = /PET_DESIGNS\/([^/]+)\//.exec(src);
    id = m ? decodeURIComponent(m[1]) : "";
    if (src) designBySprite.set(image, id);
  }
  return id;
}

export class PetEngine {
  constructor(loadImage, options = {}) {
    this.path = options.path || "ASSETS/SHIP_ENGINE/";
    this.frames = options.frames || 16;
    this.fps = options.fps || 30;
    this.width = options.width || 62;
    this.height = options.height || 61;
    this.anchorX = options.anchorX ?? 23;
    this.anchorY = options.anchorY ?? 31;
    this.drawWidth = options.drawWidth || 154;
    this.drawHeight = options.drawHeight || 137;
    this.images = new Array(this.frames);
    this.ready = false;
    this.states = new WeakMap();
    Promise.all(Array.from({ length: this.frames }, (_, index) =>
      loadImage(`${this.path}${index + 1}.png`, { priority: true }).then(image => (this.images[index] = image))
    )).then(() => { this.ready = true; });
  }

  heading(frame) {
    const directionalFrame = ((Math.max(1, Number(frame) || 1) - 1 - 16) % 32 + 32) % 32;
    return directionalFrame * TAU / 32;
  }

  emitters(entity, spriteImage, exactFrame) {
    const frame = ((Math.max(1, Number(exactFrame) || 1) - 1) % 32 + 32) % 32;
    // Classe officielle du design (null = pas de réacteur, ex. A-Elite).
    const cls = petEngineClassFor(spriteDesignId(spriteImage));
    const outputs = cls ? PET_ENGINE_CLASSES[cls] : null;
    if (!outputs) return [];
    // Sprite dessiné à sa taille réelle : positions en pixels, sans échelle.
    // Liste plus courte que 32 : boucle comme l'officiel (frame % longueur).
    const list = Object.values(outputs).flatMap(points => {
      const point = points?.length ? points[frame % points.length] : null;
      return point ? [{ x: point[0], y: point[1], calibrated: true }] : [];
    });
    // Même règle dessus / dessous la coque que les vaisseaux.
    return markEngineLayers(list, this.heading(exactFrame));
  }

  update(entity, dt, enabled = true) {
    let state = this.states.get(entity);
    if (!state) {
      state = { position: this.frames - 1 };
      this.states.set(entity, state);
    }
    const moving = enabled && Math.hypot(entity?.vx || 0, entity?.vy || 0) > 8;
    state.position = Math.max(0, Math.min(this.frames - 1,
      state.position + (moving ? -1 : 1) * this.fps * dt));
  }

  // layer : "under" (avant la coque), "over" (après), null = toutes.
  draw(ctx, entity, spriteImage, exactFrame, imageReady, layer = null) {
    const state = this.states.get(entity);
    if (!this.ready || !state || state.position >= this.frames - 0.01) return;
    const image = this.images[Math.min(this.frames - 1, Math.floor(state.position))];
    if (!imageReady(image)) return;
    const emitters = this.emitters(entity, spriteImage, exactFrame).filter(e => engineLayerMatch(e, layer));
    if (!emitters.length) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = "lighter";
    for (const emitter of emitters) {
      ctx.save();
      ctx.translate(emitter.x, emitter.y);
      ctx.rotate(this.heading(exactFrame) + Math.PI);
      ctx.drawImage(image, -this.anchorX, -this.anchorY, this.width, this.height);
      ctx.restore();
    }
    ctx.restore();
  }
}
