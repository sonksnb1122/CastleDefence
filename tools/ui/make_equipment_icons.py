"""
Placeholder pictures of the hero equipment (until real art): sprites/ui/equip_<slot>.png (weapon, armor, gloves,
ring, pendant) sprites/ui/gem_raw.png (a raw gemstone),
sprites/ui/equip_lock.png (padlock of a locked piece) and sprites/ui/equip_chest.png (equipment storage). Drawn as 32 x 32 pixel art in light greys with a dark
outline, scaled x3 (96 x 96, building.json uiIcons size), so the game can tint them (set color / gem color).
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


# Weapon: a sword on the diagonal.
im = canvas(); d = ImageDraw.Draw(im)
for i in range(16):
    d.line([(9 + i, 22 - i), (10 + i, 22 - i)], fill=L)
    d.point((9 + i, 23 - i), fill=M)
d.line([(6, 20), (12, 26)], fill=D, width=2)      # guard
d.line([(5, 27), (8, 24)], fill=M, width=2)       # grip
d.point((4, 28), fill=D)
save(im, 'equip_weapon')

# Armor: a chest plate.
im = canvas(); d = ImageDraw.Draw(im)
d.polygon([(8, 6), (13, 6), (16, 9), (19, 6), (24, 6), (27, 11), (24, 13), (24, 26), (8, 26), (8, 13), (5, 11)], fill=M)
d.line([(16, 10), (16, 25)], fill=D)
d.polygon([(10, 12), (15, 12), (15, 19), (10, 17)], fill=L)
d.polygon([(17, 12), (22, 12), (22, 17), (17, 19)], fill=L)
d.line([(9, 22), (23, 22)], fill=D)
save(im, 'equip_armor')

# Gloves: a gauntlet.
im = canvas(); d = ImageDraw.Draw(im)
d.rectangle([10, 18, 22, 27], fill=D)
d.rectangle([11, 10, 21, 19], fill=M)
for x in (11, 14, 17, 20):
    d.rectangle([x, 5, x + 1, 11], fill=L)
d.polygon([(21, 13), (25, 10), (26, 12), (22, 17)], fill=L)
d.line([(11, 19), (21, 19)], fill=W)
save(im, 'equip_gloves')

# Ring: a band with a stone.
im = canvas(); d = ImageDraw.Draw(im)
d.ellipse([7, 11, 25, 28], outline=M, width=3)
d.ellipse([9, 13, 23, 26], outline=L, width=1)
d.polygon([(12, 9), (16, 4), (20, 9), (16, 13)], fill=W)
d.line([(13, 9), (16, 6)], fill=L)
save(im, 'equip_ring')

# Pendant: a chain and a drop-shaped jewel.
im = canvas(); d = ImageDraw.Draw(im)
d.arc([6, 1, 26, 19], 20, 160, fill=D, width=2)
d.line([(16, 18), (16, 20)], fill=D)
d.polygon([(16, 19), (22, 25), (16, 31), (10, 25)], fill=M)
d.polygon([(16, 21), (19, 25), (16, 28), (13, 25)], fill=W)
save(im, 'equip_pendant')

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
