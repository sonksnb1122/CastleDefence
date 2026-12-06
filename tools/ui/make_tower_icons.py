"""
Small tower pictures of the wave summary tables (sprites/ui/tower_icon_<id>.png, 48 x 48, transparent):
the top level tower of tower.json (base frame + idle weapon, like the tower on the field), cropped to its
pixels and scaled to fit; tower_icon_skill.png is the skill book (sprites/ui/icon_learn_skill.png).
Usage: python tools/ui/make_tower_icons.py <project dir> [out dir]
New icons then need a meta: python tools/prefab/new_ui_meta.py <project>/assets tower_icon_crossbow ...
Needs Python + Pillow.
"""
import json, os, sys
from PIL import Image

SIZE = 48
proj = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(proj, 'assets/resources/sprites/ui')
cfg = json.load(open(os.path.join(proj, 'assets/resources/config/tower.json'), encoding='utf-8'))


def art(path):
    """Tower sheets live in art/combat/towers (packed into the combat atlas)."""
    return Image.open(os.path.join(proj, 'art/combat/towers', os.path.basename(path) + '.png')).convert('RGBA')


def cell(img, w, h, index):
    cols = img.width // w
    x, y = (index % cols) * w, (index // cols) * h
    return img.crop((x, y, x + w, y + h))


def fit(img):
    box = img.getbbox()
    if box: img = img.crop(box)
    k = min(SIZE / img.width, SIZE / img.height)
    img = img.resize((max(1, round(img.width * k)), max(1, round(img.height * k))), Image.LANCZOS)
    canvas = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
    canvas.paste(img, ((SIZE - img.width) // 2, (SIZE - img.height) // 2), img)
    return canvas


for t in cfg['towers']:
    b = t['base']
    sp = t['levels'][-1].get('sprite', {})
    base = cell(art(b['path']), b['cellW'], b['cellH'], sp.get('baseFrame', 0))
    bs = t.get('baseScale', 1) or 1
    if bs != 1: base = base.resize((round(base.width * bs), round(base.height * bs)), Image.NEAREST)
    wp = sp.get('weapon')
    H = base.height
    canvas = Image.new('RGBA', (256, 384), (0, 0, 0, 0))
    floor = 360  # y of the ground line in the canvas
    canvas.paste(base, (128 - base.width // 2, floor - H), base)
    if wp:
        sheet = art(wp['path'])
        idle = wp['idle']
        cols = sheet.width // wp['cellW']
        f = cell(sheet, wp['cellW'], wp['cellH'], idle['row'] * cols + idle['start'])
        s = sp.get('weaponScale', 1) * (t.get('weaponScale', 1) or 1)
        if s != 1: f = f.resize((round(f.width * s), round(f.height * s)), Image.NEAREST)
        cy = floor - sp.get('weaponY', b['cellH'] / 2) * bs
        canvas.paste(f, (128 - f.width // 2, round(cy - f.height / 2)), f)
    fit(canvas).save(os.path.join(out, 'tower_icon_%s.png' % t['id']))
skill = Image.open(os.path.join(proj, 'assets/resources/sprites/ui/icon_learn_skill.png')).convert('RGBA')
fit(skill).save(os.path.join(out, 'tower_icon_skill.png'))
print('ok')
