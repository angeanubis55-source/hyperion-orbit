// Fumée de réacteur officielle (client Flash, Engines2D + game.xml) :
// toutes les 80 ms, tant que le vaisseau bouge et que sa flamme est presque
// pleine, une bouffée engineSmoke est posée sur CHAQUE réacteur, fixe dans
// l'espace (le vaisseau s'en éloigne), jouée une fois à 45 i/s puis retirée,
// tout en bas de la couche d'effets (sous les vaisseaux).
export const ENGINE_SMOKE_INTERVAL_MS = 80;
export const ENGINE_SMOKE_FPS = 45;
// Seuil officiel : `_engineFrame < 10` (images 1-based), soit < 9 ici.
export const ENGINE_SMOKE_FLAME_MAX = 9;

// Table <engineSmokes> de game.xml (id -> ressource). id 2 = pas de fumée.
export const ENGINE_SMOKES = Object.freeze({
  0: { src: "ASSETS/ENGINE_SMOKE/SMOKE0.png", frames: 21, size: 30 },
  1: { src: "ASSETS/ENGINE_SMOKE/SMOKE1.png", frames: 20, size: 50 },
  2: null,
  3: { src: "ASSETS/ENGINE_SMOKE/SMOKE2.png", frames: 23, size: 30 },
  4: { src: "ASSETS/ENGINE_SMOKE/SMOKE3.png", frames: 23, size: 30 },
  5: { src: "ASSETS/ENGINE_SMOKE/SMOKE_STRIKER.png", frames: 15, size: 30 },
  6: { src: "ASSETS/ENGINE_SMOKE/SMOKE3.png", frames: 23, size: 30, alpha: 0.5 },
});

export function engineSmokeDef(type) {
  const id = Number(type);
  if (Object.prototype.hasOwnProperty.call(ENGINE_SMOKES, id)) return ENGINE_SMOKES[id];
  return ENGINE_SMOKES[0];
}

export function engineSmokeLife(type) {
  const def = engineSmokeDef(type);
  return def ? def.frames / ENGINE_SMOKE_FPS : 0;
}

export function updateEngineTrailParticles(particles, dt, shouldRemove = () => false) {
  for (let index = particles.length - 1; index >= 0; index--) {
    const particle = particles[index];
    if (shouldRemove(particle)) {
      particles.splice(index, 1);
      continue;
    }
    particle.t += dt;
    if (particle.t >= particle.life) particles.splice(index, 1);
  }
}

// Bande d'images teintée (ColorTransform.color officiel : la couleur remplace
// le RVB, l'alpha d'origine est gardé). Une bande par (fumée, couleur).
const tintedStrips = new Map();
function tintedStrip(image, color) {
  const key = `${image.src}|${color}`;
  let strip = tintedStrips.get(key);
  if (strip) return strip;
  strip = document.createElement("canvas");
  strip.width = image.naturalWidth || image.width;
  strip.height = image.naturalHeight || image.height;
  const c = strip.getContext("2d");
  c.drawImage(image, 0, 0);
  c.globalCompositeOperation = "source-atop";
  c.fillStyle = color;
  c.fillRect(0, 0, strip.width, strip.height);
  tintedStrips.set(key, strip);
  return strip;
}

// getImage(src) -> image prête ou null (chargée à la demande par l'appelant).
export function drawEngineTrailParticles(context, particles, offsetX, offsetY, width, height, getImage) {
  context.save();
  context.imageSmoothingEnabled = false;
  for (const particle of particles) {
    const def = engineSmokeDef(particle.smokeType);
    if (!def) continue;
    const x = particle.x + offsetX;
    const y = particle.y + offsetY;
    // Échelle par réacteur (petit réacteur central des créations originales).
    const size = def.size * (particle.scale || 1);
    const half = size / 2;
    if (x < -half || y < -half || x > width + half || y > height + half) continue;
    const image = getImage(def.src);
    if (!image) continue;
    const source = particle.color ? tintedStrip(image, particle.color) : image;
    const frame = Math.min(def.frames - 1, Math.floor(particle.t * ENGINE_SMOKE_FPS));
    context.globalAlpha = (def.alpha ?? 1) * (particle.alpha ?? 1);
    context.drawImage(source, frame * def.size, 0, def.size, def.size, x - half, y - half, size, size);
  }
  context.restore();
}
