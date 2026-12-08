"""Gemstone pictures (v196).

usage: python3 tools/ui/make_gem_icons.py <project>

- sprites/ui/gem_<kind>.png (96x96): the 6 gems cut from tools/ui/src/gemstones.png (the user's art, 3 x 2 on a
  transparent background: ruby, sapphire, emerald / amethyst, topaz, aquamarine), trimmed, centered, resized.
- sprites/ui/gem_bg_<rarity>.png and gem_frame_<rarity>.png (96x96): the background (radial gradient) and the frame
  (gradient ring) of a gem cell in the rarity's colors (equipment.json gemRarities color / color2).
Metas: tools/prefab/new_ui_meta.py; the names are listed in building.json uiIcons.
"""
import json, math, os, sys
from PIL import Image, ImageDraw, ImageFilter

root = sys.argv[1] if len(sys.argv) > 1 else '.'
out = os.path.join(root, 'assets/resources/sprites/ui')
cfg = json.load(open(os.path.join(root, 'assets/resources/config/equipment.json'), encoding='utf-8'))
S = 96

# 1. Gems.
src = Image.open(os.path.join(root, 'tools/ui/src/gemstones.png')).convert('RGBA')
cw = src.width // 3
cut = int(src.height * 0.46)   # the Topaz spike reaches above the middle line: the rows split at 46%
for i, kind in enumerate(cfg['gems']):
    top, bottom = (0, cut) if i < 3 else (cut, src.height)
    cell = src.crop(((i % 3) * cw, top, (i % 3 + 1) * cw, bottom))
    box = cell.split()[3].point(lambda a: 255 if a > 24 else 0).getbbox()
    cell = cell.crop(box)
    side = max(cell.width, cell.height)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(cell, ((side - cell.width) // 2, (side - cell.height) // 2))
    sq.resize((S, S), Image.LANCZOS).save(os.path.join(out, 'gem_%s.png' % kind))

def rgb(h):
    h = h.lstrip('#'); return tuple(int(h[k:k + 2], 16) for k in (0, 2, 4))

def mix(a, b, t):
    return tuple(int(a[k] + (b[k] - a[k]) * t) for k in range(3))

def rounded_mask(inset, radius):
    m = Image.new('L', (S, S), 0)
    ImageDraw.Draw(m).rounded_rectangle([inset, inset, S - 1 - inset, S - 1 - inset], radius=radius, fill=255)
    return m

# 2. Rarity backgrounds and frames.
for r in cfg['gemRarities']:
    c1, c2 = rgb(r['color']), rgb(r['color2'])
    # Background: light center (color) to dark edges (color2 darkened).
    dark = mix(c2, (10, 12, 30), 0.55)
    bg = Image.new('RGBA', (S, S))
    px = bg.load()
    for y in range(S):
        for x in range(S):
            d = min(1.0, math.hypot(x - S / 2, y - S / 2.3) / (S * 0.62))
            col = mix(mix(c1, c2, 0.35), dark, d)
            px[x, y] = col + (255,)
    bg.putalpha(rounded_mask(3, 12))
    bg.save(os.path.join(out, 'gem_bg_%s.png' % r['id']))
    # Frame: ring 6 px, vertical gradient color (top) -> color2 (bottom), a light line inside, a dark line outside.
    fr = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    grad = Image.new('RGBA', (S, S))
    gp = grad.load()
    for y in range(S):
        col = mix(mix(c1, (255, 255, 255), 0.25), c2, y / (S - 1))
        for x in range(S): gp[x, y] = col + (255,)
    ring = Image.new('L', (S, S), 0)
    d = ImageDraw.Draw(ring)
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=14, fill=255)
    d.rounded_rectangle([6, 6, S - 7, S - 7], radius=9, fill=0)
    fr.paste(grad, (0, 0), ring)
    dd = ImageDraw.Draw(fr)
    dd.rounded_rectangle([0, 0, S - 1, S - 1], radius=14, outline=mix(c2, (0, 0, 0), 0.6) + (255,), width=1)
    dd.rounded_rectangle([6, 6, S - 7, S - 7], radius=9, outline=mix(c1, (255, 255, 255), 0.6) + (200,), width=1)
    fr.save(os.path.join(out, 'gem_frame_%s.png' % r['id']))
print('ok')
