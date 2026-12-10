"""Gemstone pictures (v196).

usage: python3 tools/ui/make_gem_icons.py <project>

- sprites/ui/gem_<kind>.png (96x96): the 6 gems cut from tools/ui/src/gemstones.png (the user's art, 3 x 2 on a
  transparent background: ruby, sapphire, emerald / amethyst, topaz, aquamarine), trimmed, centered, resized.
- The rarity frames and backgrounds (gem_frame_<rarity>, gem_bg_<rarity>) come from the user's art since v209:
  tools/ui/make_equipment_art.py.
Metas: tools/prefab/new_ui_meta.py; the names are listed in building.json uiIcons.
"""
import json, os, sys
from PIL import Image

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

print('ok')
