"""
Imports hero card art made as: N_card_sheet.png (idle animation, transparent background, 212 x 334 cells, 5 x 5
grid) + N.txt (notes: frame_count, frame_time_ms or frame_durations_ms, background_file) + bg_<color>.png, for
the heroes 1..27 (any N found in the folder).

- Each sheet is copied in full color to assets/bundles/heroes/N_card_sheet.png (fully transparent pixels get a
  black color, which changes nothing on screen and makes the PNG a little smaller). The size of the build is
  reduced by Cocos texture compression (preset "hero_cards" on the sheets, see README "Tools", "Hero card art size").
- Each background used is copied to assets/resources/sprites/cards/bg_<color>.png (new pictures need a .meta:
  open Cocos Creator, or copy one of an existing bg).
- heroes.json: the "card" entry of each hero gets bg, frames and frameTime (s) or durations (ms).

Usage: python tools/atlas/import_hero_cards.py <folder> [<project>]   (project: default = the folder of this tool's
project). --quantize makes 256-color sheets instead (about 4x smaller files, visible dithering).
"""
import json, os, re, shutil, subprocess, sys

def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    quantize = '--quantize' in sys.argv
    if not args:
        print(__doc__); sys.exit(1)
    src = args[0]
    project = args[1] if len(args) > 1 else os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
    heroes_json = os.path.join(project, 'assets', 'resources', 'config', 'heroes.json')
    bundle = os.path.join(project, 'assets', 'bundles', 'heroes')
    cards = os.path.join(project, 'assets', 'resources', 'sprites', 'cards')
    quant = os.path.join(os.path.dirname(__file__), 'quantize_cards.py')
    data = json.load(open(heroes_json, encoding='utf-8'))
    done = []
    for h in data['heroes']:
        n = h['id']
        txt = os.path.join(src, f'{n}.txt')
        sheet = os.path.join(src, f'{n}_card_sheet.png')
        if not (os.path.exists(txt) and os.path.exists(sheet)):
            continue
        t = open(txt, encoding='utf-8').read()
        get = lambda k: (re.search(r'^' + k + r':\s*(.+)$', t, re.M) or [None, None])[1]
        card = {'bg': get('background_file').split()[0].replace('bg_', '').replace('.png', ''), 'frames': int(get('frame_count'))}
        dur = get('frame_durations_ms')
        if dur:
            card['durations'] = json.loads(dur)
        else:
            card['frameTime'] = int(get('frame_time_ms').split()[0]) / 1000
        h['card'] = card
        out = os.path.join(bundle, f'{n}_card_sheet.png')
        if quantize:
            subprocess.check_call([sys.executable, quant, sheet, out])
        else:
            from PIL import Image
            import numpy as np
            a = np.array(Image.open(sheet).convert('RGBA'))
            a[a[:, :, 3] == 0] = 0
            Image.fromarray(a).save(out, 'PNG', optimize=True)
        bg = os.path.join(src, f"bg_{card['bg']}.png")
        if os.path.exists(bg):
            shutil.copyfile(bg, os.path.join(cards, f"bg_{card['bg']}.png"))
        done.append(n)
    text = json.dumps(data, indent=2, ensure_ascii=False)
    text = re.sub(r'"durations": \[\s*([\d,\s]+?)\s*\]', lambda m: '"durations": [' + ', '.join(x.strip() for x in m.group(1).split(',')) + ']', text)
    open(heroes_json, 'w', encoding='utf-8').write(text)
    print('imported heroes:', done)

if __name__ == '__main__':
    main()
