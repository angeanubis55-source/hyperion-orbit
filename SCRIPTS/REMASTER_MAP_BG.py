# Remaster du fond officiel 1-1 : nébuleuse retravaillée + étoiles redessinées nettes,
# planète / station / astéroïde exportés en calques séparés (parallaxe gérée par le moteur).
# Usage : python remaster_11.py <dossier bg11 décodé> <dossier sortie>
import sys
import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
RW, RH = 2048, 1276
SIZES = [(1920, 1080), (2560, 1440), (3440, 1440), (3840, 2160), (5120, 1440)]
CENTER_Y = 0.50  # centre vertical du recadrage (fraction de la région)

raw = Image.open(f"{src}/background1.png").convert("RGB").crop((0, 0, RW, RH))
A = np.asarray(raw).astype(np.float32) / 255.0
lum = A @ np.array([0.299, 0.587, 0.114], np.float32)

# ---- 1) détection des étoiles (points isolés) ----
opened = raw.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3))
O = np.asarray(opened).astype(np.float32) / 255.0
R = np.clip(lum - O @ np.array([0.299, 0.587, 0.114], np.float32), 0, None)
Rimg = Image.fromarray((np.clip(R, 0, 1) * 255).astype(np.uint8))
mx = np.asarray(Rimg.filter(ImageFilter.MaxFilter(3))).astype(np.float32) / 255.0
def box(a, k):
    c = np.pad(a, k // 2, mode="edge").cumsum(0).cumsum(1)
    c = np.pad(c, ((1, 0), (1, 0)))
    return c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]
ring = (box(R, 5) - box(R, 3)) / 16.0
Rq = np.round(R * 255) / 255
cand = (Rq >= mx - 1e-6) & (R > 11 / 255) & (ring < 0.22 * R)
ys, xs = np.nonzero(cand)
print("étoiles détectées :", len(xs))
stars = []
for y, x in zip(ys, xs):
    if x < 1 or y < 1 or x >= RW - 1 or y >= RH - 1:
        continue
    w = R[y - 1:y + 2, x - 1:x + 2]
    s = w.sum() + 1e-6
    cx = x + (w.sum(0) * np.arange(-1, 2)).sum() / s
    cy = y + (w.sum(1) * np.arange(-1, 2)).sum() / s
    col = A[y, x] / max(1e-4, A[y, x].max())
    col = 0.55 * col + 0.45  # couleur adoucie (évite les étoiles trop saturées)
    stars.append((cx + 0.5, cy + 0.5, float(R[y, x]), col))

# ---- 2) nébuleuse propre : étoiles effacées, débruitage ----
mask = np.zeros((RH, RW), bool)
for cx, cy, a, _ in stars:
    x, y = int(cx), int(cy)
    mask[max(0, y - 2):y + 3, max(0, x - 2):x + 3] = True
neb = np.where(mask[..., None], O, A)
# débruitage par « coring » : on garde les gros détails (filaments), on écrase le bruit fin
neb_u8 = Image.fromarray((neb * 255).astype(np.uint8))
lo = np.asarray(neb_u8.filter(ImageFilter.GaussianBlur(2.4))).astype(np.float32) / 255
d = neb - lo
t = 4.5 / 255
d = np.sign(d) * np.clip(np.abs(d) - t, 0, None)
neb = np.clip(lo + d * 1.15, 0, 1)
neb_img = Image.fromarray((neb * 255 + 0.5).astype(np.uint8))

rng = np.random.default_rng(11)

def fbm(h, w, seed, octaves=5, base=6):
    r = np.random.default_rng(seed)
    acc = np.zeros((h, w), np.float32); amp = 1.0; tot = 0
    for o in range(octaves):
        n = base * 2 ** o
        g = r.random((max(2, int(n * h / w)) + 1, n + 1)).astype(np.float32)
        im = Image.fromarray((g * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
        acc += amp * (np.asarray(im).astype(np.float32) / 255 - 0.5); tot += amp; amp *= 0.55
    return acc / tot

def grade(x):
    # teinte d'origine conservée : simple relevé doux + un peu de couleur
    x = np.clip(x - 0.004, 0, None) * 1.18
    l = x @ np.array([0.299, 0.587, 0.114], np.float32)
    x = l[..., None] + (x - l[..., None]) * 1.1
    return np.clip(x, 0, 1)

def splat(img, x, y, amp, col, sigma):
    r = max(2, int(np.ceil(sigma * 3)))
    x0, y0 = int(x) - r, int(y) - r
    x1, y1 = int(x) + r + 1, int(y) + r + 1
    H, W, _ = img.shape
    if x1 <= 0 or y1 <= 0 or x0 >= W or y0 >= H:
        return
    gx = np.arange(max(0, x0), min(W, x1)) + 0.5 - x
    gy = np.arange(max(0, y0), min(H, y1)) + 0.5 - y
    g = np.exp(-(gy[:, None] ** 2 + gx[None, :] ** 2) / (2 * sigma * sigma)) * amp
    patch = img[max(0, y0):min(H, y1), max(0, x0):min(W, x1)]
    patch[:] = 1 - (1 - patch) * (1 - g[..., None] * col[None, None, :])

# étoiles d'appoint très fines + étoiles des côtés (coordonnées région étendue :
# identiques sur tous les formats ; hors région = côtés des écrans larges)
extra = []
def rand_col(t):
    return np.array([1.0, 0.85, 0.7]) if t < 0.2 else np.array([0.75, 0.85, 1.0]) if t < 0.45 else np.array([1, 1, 1.0])
for _ in range(9000 * 3):
    extra.append((rng.random() * RW * 3 - RW, rng.random() * RH, float(rng.random() ** 3 * 0.12 + 0.02), rand_col(rng.random())))
side_stars = []
for _ in range(len(stars) * 2):  # même densité que la région, sur 2 largeurs de côtés
    x = rng.random() * RW * 2
    x = x - RW if x < RW else x  # [-RW,0) à gauche, [RW,2RW) à droite
    st = stars[int(rng.integers(len(stars)))]
    side_stars.append((x, rng.random() * RH, st[2], st[3]))

def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)

for W, H in SIZES:
    aspect = W / H
    # 16:9 : couvre (léger recadrage haut/bas). Écrans larges : compromis
    # recadrage / prolongement pour ne pas trop agrandir ni trop inventer.
    s = max(W / RW, H / RH) if aspect <= 1.9 else max(H / RH, 0.72 * W / RW)
    bw, bh = round(RW * s), round(RH * s)
    oy = int(np.clip(round(bh * CENTER_Y - H / 2), 0, bh - H))
    scaled = np.asarray(neb_img.resize((bw, bh), Image.LANCZOS).crop((0, oy, bw, oy + H))).astype(np.float32) / 255
    if bw >= W:
        ox = (bw - W) // 2
        img = scaled[:, ox:ox + W].copy()
        x0 = -ox
    else:
        x0 = (W - bw) // 2
        padL, padR = x0, W - bw - x0
        # côtés : miroir très flouté (seulement les grandes masses de couleur,
        # aucun motif reconnaissable) + structure de nuage aléatoire + atténuation.
        mir = np.pad(scaled, ((0, 0), (padL, padR), (0, 0)), mode="reflect")
        blur = np.asarray(Image.fromarray((mir * 255).astype(np.uint8)).filter(
            ImageFilter.GaussianBlur(H * 0.05))).astype(np.float32) / 255
        n1 = fbm(H, W, 21, octaves=6, base=5)
        n2 = fbm(H, W, 22, octaves=5, base=9)
        cloud = np.clip(0.5 + 1.6 * n1 + 0.6 * n2, 0, 1.6)
        xs = np.arange(W, dtype=np.float32)
        dist = np.maximum(x0 - xs, xs - (x0 + bw - 1)).clip(0, None)
        fall = 0.5 + 0.5 * np.exp(-dist / max(1.0, 0.45 * max(padL, padR)))
        ext = blur * cloud[..., None] * fall[None, :, None]
        # fondu large et doux entre le centre et les côtés
        F = bw * 0.16
        m = smoothstep(x0, x0 + F, xs) * (1 - smoothstep(x0 + bw - F, x0 + bw, xs))
        img = ext * (1 - m)[None, :, None] + mir * m[None, :, None]
    img = grade(img)
    pim = Image.fromarray((img * 255).astype(np.uint8)).filter(ImageFilter.UnsharpMask(radius=max(2, 1.6 * s), percent=30, threshold=2))
    img = np.asarray(pim).astype(np.float32) / 255
    sig_k = max(0.55, min(0.95, 0.42 * s ** 0.6))
    for cx, cy, a, col in extra:
        x, y = cx * s + x0, cy * s - oy
        if -4 <= x < W + 4 and -4 <= y < H + 4:
            splat(img, x, y, a, col, sig_k * 0.85)
    for cx, cy, a, col in stars + side_stars:
        x, y = cx * s + x0, cy * s - oy
        if not (-20 <= x < W + 20 and -20 <= y < H + 20):
            continue
        amp = min(1.0, a * 2.4)
        splat(img, x, y, amp, col, sig_k * (1 + 0.5 * min(1, a * 3)))
        if a > 0.30:
            splat(img, x, y, amp * 0.10, col, sig_k * 5)
    Image.fromarray((np.clip(img, 0, 1) * 255 + 0.5).astype(np.uint8)).save(
        f"{out}/1-1_{W}x{H}.webp", quality=92, method=6)
    print("fond", W, H, "échelle", round(s, 3), "côtés" if bw < W else "")

# ---- 3) calques : planète, station, astéroïde ----
def enhance_layer(name, sizes, sharpen, sat=1.04, gain=1.0):
    im = Image.open(f"{src}/{name}.png").convert("RGBA")
    for size in sizes:
        r = im.resize((size, size), Image.LANCZOS) if size != im.width else im.copy()
        rgb = r.convert("RGB").filter(ImageFilter.UnsharpMask(radius=sharpen[0] * size / im.width, percent=sharpen[1], threshold=1))
        a = np.asarray(rgb).astype(np.float32) / 255
        l = a @ np.array([0.299, 0.587, 0.114], np.float32)
        a = l[..., None] + (a - l[..., None]) * sat
        a = np.clip(a * gain, 0, 1)
        res = Image.fromarray((a * 255 + 0.5).astype(np.uint8)).convert("RGBA")
        res.putalpha(r.getchannel("A"))
        res.save(f"{out}/{OUTNAME[name]}_{size}.webp", quality=92, method=6, exact=False)
        print(name, size)

OUTNAME = {"planet114": "planet", "planet115": "station", "planet116": "asteroid"}
enhance_layer("planet114", [2048, 3072], (1.4, 70))
enhance_layer("planet115", [256, 512], (1.0, 60), sat=1.0, gain=1.04)
enhance_layer("planet116", [512, 1024], (1.2, 65))
