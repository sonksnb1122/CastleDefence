"""
Research icon with a Crystal of Life badge (the "Tier 4 - Crystal of Life" technologies).

    python tools/research/badge_icon.py <src.png> <dst.png> [--badge assets/resources/sprites/ui/icon_crystal.png]
                                        [--size 40] [--pixel]

<src>: a 96 x 96 research icon (art/research/...) or any picture (scaled to fit 96 x 96; --pixel keeps hard
pixels for pixel art, e.g. a tower sheet frame cut with --crop x,y,w,h). The badge goes in the bottom-right
corner with a dark outline so it reads on every icon. Then repack: python tools/atlas/pack_atlas.py assets/resources research
"""
import argparse
from PIL import Image, ImageFilter

ap = argparse.ArgumentParser()
ap.add_argument('src')
ap.add_argument('dst')
ap.add_argument('--badge', default='assets/resources/sprites/ui/icon_crystal.png')
ap.add_argument('--size', type=int, default=40)
ap.add_argument('--crop', default='')
ap.add_argument('--pixel', action='store_true')
a = ap.parse_args()

S = 96
src = Image.open(a.src).convert('RGBA')
if a.crop:
    x, y, w, h = [int(v) for v in a.crop.split(',')]
    src = src.crop((x, y, x + w, y + h))
src = src.crop(src.getbbox() or (0, 0, src.width, src.height))
k = min((S - 4) / src.width, (S - 4) / src.height)
if a.pixel and k >= 1: k = int(k)
src = src.resize((max(1, round(src.width * k)), max(1, round(src.height * k))), Image.NEAREST if a.pixel else Image.LANCZOS)
out = Image.new('RGBA', (S, S), (0, 0, 0, 0))
out.alpha_composite(src, ((S - src.width) // 2, (S - src.height) // 2))

badge = Image.open(a.badge).convert('RGBA')
badge = badge.crop(badge.getbbox()).resize((a.size, a.size), Image.LANCZOS)
# Dark outline: the badge alpha grown by 3 px, black at 85%.
pad = 4
mask = Image.new('L', (a.size + 2 * pad, a.size + 2 * pad), 0)
mask.paste(badge.split()[3], (pad, pad))
mask = mask.filter(ImageFilter.MaxFilter(7))
shadow = Image.new('RGBA', mask.size, (8, 6, 14, 0))
shadow.putalpha(mask.point(lambda v: int(v * 0.85)))
bx, by = S - a.size - 1, S - a.size - 1
out.alpha_composite(shadow, (bx - pad, by - pad))
out.alpha_composite(badge, (bx, by))
out.save(a.dst)
print('wrote', a.dst)
