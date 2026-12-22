// Fonds de map : téléchargement, décodage et découpage en tuiles HORS du fil
// principal du jeu. Le fil du jeu ne reçoit que des ImageBitmap prêtes
// (transférées sans copie) et se contente de les dessiner : plus aucun gel
// ni micro-freeze quand un fond se prépare (changement de map, réactivation
// du fond, préchargement).
//
// Message reçu  : { id, url, tile }
// Message envoyé : { id, ok: true, W, H, cols, rows, tiles: [{ i, sx, sy, sw, sh, bm }] }
//                  ou { id, ok: false }

self.onmessage = async (event) => {
  const { id, url, tile } = event.data || {};
  const size = Math.max(256, Number(tile) || 1024);
  let full = null;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    full = await createImageBitmap(await res.blob());
    const W = full.width, H = full.height;
    const cols = Math.ceil(W / size), rows = Math.ceil(H / size);
    const tiles = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const sx = c * size, sy = r * size;
        const sw = Math.min(size, W - sx), sh = Math.min(size, H - sy);
        if (sw <= 0 || sh <= 0) continue;
        const bm = await createImageBitmap(full, sx, sy, sw, sh);
        tiles.push({ i: r * cols + c, sx, sy, sw, sh, bm });
      }
    }
    try { full.close(); } catch {}
    full = null;
    self.postMessage({ id, ok: true, W, H, cols, rows, tiles }, tiles.map((t) => t.bm));
  } catch {
    try { full?.close(); } catch {}
    self.postMessage({ id, ok: false });
  }
};
