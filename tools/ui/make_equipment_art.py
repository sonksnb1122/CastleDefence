"""Equipment pictures from the user's art (v209).

usage: python3 tools/ui/make_equipment_art.py <project>

Sources in art/equipment/ (transparent background):
- items_<tower>.png (crossbow, crystal, catapult, halo, ballista): 2 rows x 5 pieces (weapon, armor, gloves, ring,
  pendant); row 1 = the tower's first set in equipment.json, row 2 = its second set. items_production.png: Master
  Builder, 3 pieces on row 1 (weapon, armor, gloves) and 2 on row 2 (ring, pendant).
- frames_and_slots.png: row 1 = the 5 rarity frames (Common..Legendary), row 2 = the 5 empty-slot pictures (weapon,
  armor, gloves, ring, pendant).

Writes (96 x 96, the uiIcons cell size):
- sprites/equipment/<item id>.png: every piece (equipment.json items[].icon);
- sprites/ui/equip_<slot>.png: the empty-slot pictures (also the slot filters / tabs);
- sprites/ui/gem_frame_<rarity>.png: the frame with its inner panel cut out, and sprites/ui/gem_bg_<rarity>.png:
  the rarity gradient (equipment.json gemRarities color / color2, as before) in that inner panel; the windows draw
  bg, then the picture, then the frame.
The pieces of a row are found by their solid parts (the 5 biggest), the row is cut half way between them, and in
each cut only the piece (its pixels joined to its solid part) is kept: the glows of the neighbours are dropped.
Then trimmed and centered on a square. Needs Pillow, NumPy, SciPy.
"""
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

root = sys.argv[1] if len(sys.argv) > 1 else '.'
art = os.path.join(root, 'art/equipment')
ui = os.path.join(root, 'assets/resources/sprites/ui')
eq_out = os.path.join(root, 'assets/resources/sprites/equipment')
os.makedirs(eq_out, exist_ok=True)
cfg = json.load(open(os.path.join(root, 'assets/resources/config/equipment.json'), encoding='utf-8'))
S = 96
SLOTS = ['weapon', 'armor', 'gloves', 'ring', 'pendant']


def runs(v):
    out, s = [], None
    for i, x in enumerate(v):
        if x and s is None: s = i
        if not x and s is not None: out.append((s, i - 1)); s = None
    if s is not None: out.append((s, len(v) - 1))
    return out


def square(img, margin=0.04):
    """Trim to the visible pixels, center on a square with a margin, resize to S."""
    a = np.array(img); a[a[:, :, 3] < 8] = 0; img = Image.fromarray(a)
    box = img.split()[3].point(lambda v: 255 if v > 24 else 0).getbbox()
    img = img.crop(box)
    side = int(max(img.width, img.height) * (1 + 2 * margin))
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(img, ((side - img.width) // 2, (side - img.height) // 2))
    return sq.resize((S, S), Image.LANCZOS)


def only_piece(cell):
    """Keep the pixels joined (through 4 px) to the biggest solid part of a cut; the rest is a neighbour's glow."""
    a = np.array(cell)
    lab, n = ndimage.label(ndimage.binary_dilation(a[:, :, 3] > 8, iterations=4))
    if n > 1:
        core = a[:, :, 3] > 200
        best = max(range(1, n + 1), key=lambda k: int((core & (lab == k)).sum()))
        a[lab != best] = 0
    return Image.fromarray(a)


def piece_columns(src, y0, y1, count):
    """Cut lines of a row: half way between the centers of its `count` biggest solid parts."""
    core = np.array(src)[y0:y1, :, 3] > 200
    lab, n = ndimage.label(ndimage.binary_dilation(core, iterations=3))
    sizes = ndimage.sum(core, lab, range(1, n + 1))
    big = sorted(np.argsort(sizes)[::-1][:count] + 1)
    centers = sorted(float(np.mean(np.where(lab == k)[1])) for k in big)
    cuts = [0] + [int((centers[i] + centers[i + 1]) / 2) for i in range(count - 1)] + [src.width]
    return [(cuts[i], cuts[i + 1]) for i in range(count)]


def row_bounds(img):
    """Two rows: split at the middle of the gap between them (or at half height)."""
    rr = runs((np.array(img)[:, :, 3] > 24).any(1))
    mid = (rr[0][1] + rr[1][0]) // 2 if len(rr) >= 2 else img.height // 2
    return [(0, mid), (mid, img.height)]


# 1. Pieces.
sets_by_target = {}
for s in cfg['sets']:
    sets_by_target.setdefault(s['target'], []).append(s['id'])
n = 0
for target, sets in sets_by_target.items():
    src = Image.open(os.path.join(art, 'items_%s.png' % target)).convert('RGBA')
    rows = row_bounds(src)
    if target == 'production':
        alpha = np.array(src)[:, :, 3] > 24
        layout = [SLOTS[:3], SLOTS[3:]]
        for (y0, y1), slots in zip(rows, layout):
            cols = runs(alpha[y0:y1].any(0))
            assert len(cols) == len(slots), (target, cols)
            for (x0, x1), slot in zip(cols, slots):
                square(only_piece(src.crop((x0, y0, x1 + 1, y1)))).save(os.path.join(eq_out, '%s_%s.png' % (sets[0], slot))); n += 1
        continue
    for r, set_id in enumerate(sets):
        y0, y1 = rows[r]
        for (x0, x1), slot in zip(piece_columns(src, y0, y1, 5), SLOTS):
            square(only_piece(src.crop((x0, y0, x1, y1)))).save(os.path.join(eq_out, '%s_%s.png' % (set_id, slot))); n += 1
print('pieces', n)

# 2. Frames, gradients and empty slots.
fs = Image.open(os.path.join(art, 'frames_and_slots.png')).convert('RGBA')
alpha = np.array(fs)[:, :, 3] > 24
(r0, r1) = row_bounds(fs)


def rgb(h):
    h = h.lstrip('#'); return tuple(int(h[k:k + 2], 16) for k in (0, 2, 4))


def mix(a, b, t):
    return tuple(int(a[k] + (b[k] - a[k]) * t) for k in range(3))


yr = runs(alpha[r0[0]:r0[1]].any(1)); fy0, fy1 = r0[0] + yr[0][0], r0[0] + yr[-1][1]
cols = runs(alpha[fy0:fy1 + 1].any(0))
assert len(cols) == 5, cols
for (x0, x1), r in zip(cols, cfg['gemRarities']):
    fr = fs.crop((x0, fy0, x1 + 1, fy1 + 1))
    w, h = fr.size
    # Inner panel: flood fill from the center (similar colors), kept inside the frame's inner rectangle.
    probe = fr.convert('RGB')
    ImageDraw.floodfill(probe, (w // 2, h // 2), (255, 0, 255), thresh=60)
    p = np.array(probe)
    inner = (p[:, :, 0] == 255) & (p[:, :, 1] == 0) & (p[:, :, 2] == 255)
    rect = np.zeros_like(inner); rect[int(h * 0.12):int(h * 0.89), int(w * 0.07):int(w * 0.93)] = True
    inner &= rect
    fa = np.array(fr); fa[inner, 3] = 0
    frame = Image.fromarray(fa)
    # Background: the rarity gradient (light center to dark edges) under the inner panel (a little wider, the frame
    # covers the edge).
    m = Image.fromarray((inner * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(9))
    ys, xs = np.where(inner); cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2.15
    rad = max(xs.max() - xs.min(), ys.max() - ys.min()) * 0.62
    c1, c2 = rgb(r['color']), rgb(r['color2']); dark = mix(c2, (10, 12, 30), 0.55); light = mix(c1, c2, 0.35)
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.clip(np.hypot(xx - cx, yy - cy) / rad, 0, 1)[..., None]
    col = np.array(light)[None, None, :] * (1 - d) + np.array(dark)[None, None, :] * d
    bg = np.dstack([col.astype(np.uint8), np.array(m)])
    side = max(w, h)
    for img, name in ((frame, 'gem_frame_'), (Image.fromarray(bg, 'RGBA'), 'gem_bg_')):
        sq = Image.new('RGBA', (side, side), (0, 0, 0, 0)); sq.paste(img, ((side - w) // 2, (side - h) // 2))
        sq.resize((S, S), Image.LANCZOS).save(os.path.join(ui, name + r['id'] + '.png'))
cols = runs(alpha[r1[0]:r1[1]].any(0))
assert len(cols) == 5, cols
for (x0, x1), slot in zip(cols, SLOTS):
    square(fs.crop((x0, r1[0], x1 + 1, r1[1])), margin=0.06).save(os.path.join(ui, 'equip_%s.png' % slot))
print('frames, backgrounds, slots ok')
