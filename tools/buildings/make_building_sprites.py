"""Castle building animations (v207-v208, the user's art).

usage: python3 tools/buildings/make_building_sprites.py <project>

Sources: art/buildings/<kind>_sheet_<level>.png (castle, farm, mine = Lumber & Quarry, lab = Research Lab: levels
1-3; forge, warehouse: level 1 only): 9 frames on a 3 x 3 grid on a transparent background, row by row, every frame the same size. The frames are
found by the empty rows / columns between them (equal thirds when two frames touch), fitted in a square cell
(CELL px, centered; the building's footprint is square) and written as one strip of 9 cells:
assets/resources/sprites/buildings/<name>_l<level>_anim.png (the names used by building.json "sprite").
Existing files keep their names, so their metas (made by Cocos) stay; building.json gives cellW / cellH / frames.
"""
import os, sys
import numpy as np
from PIL import Image

root = sys.argv[1] if len(sys.argv) > 1 else '.'
src_dir = os.path.join(root, 'art/buildings')
out_dir = os.path.join(root, 'assets/resources/sprites/buildings')
CELL = 256
# source kind -> (sprite name, levels)
NAMES = {'castle': ('castle', 3), 'farm': ('farm', 3), 'mine': ('lumber_quarry', 3), 'lab': ('research', 3),
         'forge': ('forge', 1), 'warehouse': ('warehouse', 1)}


def runs(v):
    """Runs of True in a 1D bool array: [(start, end)] (end included)."""
    out, s = [], None
    for i, x in enumerate(v):
        if x and s is None:
            s = i
        if not x and s is not None:
            out.append((s, i - 1)); s = None
    if s is not None:
        out.append((s, len(v) - 1))
    return out


def thirds(r):
    """Three equal parts of a run (frames that touch each other)."""
    a, b = r[0][0], r[-1][1] + 1
    w = (b - a) / 3
    return [(int(round(a + k * w)), int(round(a + (k + 1) * w)) - 1) for k in range(3)]


def frames(path):
    im = Image.open(path).convert('RGBA')
    alpha = np.array(im)[:, :, 3] > 8
    rows = runs(alpha.any(1))
    if len(rows) != 3:
        rows = thirds(rows)
    out = []
    for y0, y1 in rows:
        cols = runs(alpha[y0:y1 + 1].any(0))
        if len(cols) != 3:
            cols = thirds(cols)
        for x0, x1 in cols:
            out.append(im.crop((x0, y0, x1 + 1, y1 + 1)))
    return out


for kind, (name, levels) in NAMES.items():
    for level in range(1, levels + 1):
        fs = frames(os.path.join(src_dir, '%s_sheet_%d.png' % (kind, level)))
        assert len(fs) == 9, (kind, level, len(fs))
        w = max(f.width for f in fs); h = max(f.height for f in fs)
        k = CELL / max(w, h)
        sw, sh = max(1, round(w * k)), max(1, round(h * k))
        strip = Image.new('RGBA', (CELL * 9, CELL), (0, 0, 0, 0))
        for i, f in enumerate(fs):
            c = Image.new('RGBA', (w, h), (0, 0, 0, 0)); c.paste(f, (0, 0))
            c = c.resize((sw, sh), Image.LANCZOS)
            strip.paste(c, (i * CELL + (CELL - sw) // 2, (CELL - sh) // 2), c)
        dst = os.path.join(out_dir, '%s_l%d_anim.png' % (name, level))
        strip.save(dst)
        print(dst, '%dx%d frames -> cell %d (art %dx%d)' % (w, h, CELL, sw, sh))
