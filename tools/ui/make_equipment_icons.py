"""
Placeholder pictures of the equipment UI: sprites/ui/gem_raw.png (a raw gemstone),
sprites/ui/equip_lock.png (padlock of a locked piece) and sprites/ui/equip_chest.png (equipment storage). Drawn as 32 x 32 pixel art in light greys with a dark
outline, scaled x3 (96 x 96, building.json uiIcons size), so the game can tint them (set color / gem color).
The pieces, the empty-slot pictures (equip_<slot>) and the rarity frames come from the user's art since v209:
tools/ui/make_equipment_art.py.
Usage: python tools/ui/make_equipment_icons.py <project dir>
Needs Python + Pillow. New pictures then need a meta: tools/prefab/new_ui_meta.py (or the Cocos editor).
"""
import os, sys
from PIL import Image, ImageDraw

proj = sys.argv[1]
out = os.path.join(proj, 'assets/resources/sprites/ui')
OUT, D, M, L, W = (24, 22, 40, 255), (120, 120, 130, 255), (175, 175, 185, 255), (225, 225, 232, 255), (255, 255, 255, 255)


def canvas():
    return Image.new('RGBA', (32, 32), (0, 0, 0, 0))


def outline(img):
    """1 px dark outline around every opaque pixel."""
    px = img.load(); res = img.copy(); rp = res.load()
    for y in range(32):
        for x in range(32):
            if px[x, y][3] == 0 and any(0 <= x + dx < 32 and 0 <= y + dy < 32 and px[x + dx, y + dy][3] > 0
                                        for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                rp[x, y] = OUT
    return res


def save(img, name):
    outline(img).resize((96, 96), Image.NEAREST).save(os.path.join(out, name + '.png'))


# Raw gemstone: a rough faceted stone.
im = canvas(); d = ImageDraw.Draw(im)
d.polygon([(10, 7), (22, 6), (28, 14), (23, 27), (9, 27), (4, 15)], fill=M)
d.polygon([(10, 7), (22, 6), (19, 13), (12, 13)], fill=W)
d.polygon([(4, 15), (12, 13), (9, 27)], fill=L)
d.polygon([(28, 14), (19, 13), (23, 27)], fill=D)
d.line([(12, 13), (19, 13)], fill=L)
save(im, 'gem_raw')
# Lock: a padlock.
im = canvas(); d = ImageDraw.Draw(im)
d.arc([9, 3, 23, 19], 180, 360, fill=M, width=3)
d.line([(9, 11), (9, 15)], fill=M, width=3); d.line([(22, 11), (22, 15)], fill=M, width=3)
d.rectangle([6, 14, 25, 28], fill=L)
d.rectangle([6, 14, 25, 16], fill=W)
d.rectangle([15, 19, 16, 24], fill=D)
save(im, 'equip_lock')

# Storage: a chest.
im = canvas(); d = ImageDraw.Draw(im)
d.rectangle([4, 14, 27, 27], fill=M)
d.pieslice([4, 5, 27, 23], 180, 360, fill=L)
d.line([(4, 14), (27, 14)], fill=D, width=2)
d.line([(9, 6), (9, 27)], fill=D); d.line([(22, 6), (22, 27)], fill=D)
d.rectangle([14, 12, 17, 18], fill=W)
save(im, 'equip_chest')
print('ok')
