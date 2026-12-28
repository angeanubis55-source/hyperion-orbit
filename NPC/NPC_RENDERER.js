"use strict";

export function getNpcSpriteBrightness(entity, nowMs = Date.now()) {
  return 1;
}

function loopDirOf(entity) {
  if (entity._loopDir === 1 || entity._loopDir === -1) return entity._loopDir;
  const key = String(entity._netUid ?? entity.uid ?? entity.seq ?? entity.id ?? "");
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  entity._loopDir = (h >>> 0) % 2 === 0 ? 1 : -1;
  return entity._loopDir;
}

export function getNpcSpriteFrame(entity, config, angleToFrameIndex) {
  const sprite = config?.sprite || {};
  const frames = sprite.frames || sprite._imgs?.length || 1;
  if ((entity.type === "npc_Cubikon" || entity.cubikonMinions) && !entity.spritePlay) return entity._animPhase === "hold" ? frames - 1 : 0;
  // Animation en boucle sur l'horloge (indépendante de la sim), décalée par NPC.
  if (sprite.loopFps > 0 && frames > 1) {
    const t = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
    const phase = Number(entity.seq ?? entity.id ?? 0) || 0;
    // loopRandomDir : sens de rotation fixe par NPC (même tirage chez tous
    // les joueurs, d'après l'uid serveur quand il existe).
    const dir = sprite.loopRandomDir ? loopDirOf(entity) : 1;
    const i = Math.floor(t * sprite.loopFps * dir + phase * 3) % frames;
    return (i + frames) % frames;
  }
  if (entity.spritePlay || config?.playSprite) return Math.min(frames - 1, Math.max(0, Math.floor(entity.spriteIdx || 0)));
  return angleToFrameIndex(entity.angle + (sprite.angleOffset || 0), frames);
}
