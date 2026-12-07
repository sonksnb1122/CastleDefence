"""
Keeps assets/resources/i18n/Text.csv (every text shown in the game, see core/Loc.ts) in step with the code and the
config files. Run from the project root:

    python tools/i18n/sync_text.py              report only
    python tools/i18n/sync_text.py --write      add the missing rows (English from the JSON / nothing for code ids)
    python tools/i18n/sync_text.py --write --update-english
                                                 also copy changed JSON English texts into the ENGLISH column
                                                 (their other languages are kept, check them)

- Config rows: one per text field (name, description, title, text, unit with letters) of resources/config/*.json,
  id = file.keys.listItemId.field (the same rule as ConfigMgr.localize).
- Code rows: every L('ID') / L("ID") in assets/scripts must have a row; the tool lists the missing ones and the
  rows nothing uses any more (it never deletes rows).
- The file is UTF-8 with a BOM (Excel opens it with the right letters), comma separated, quoted when needed.
"""
import csv, glob, io, json, os, re, sys

ROOT = os.getcwd()
CSV = os.path.join(ROOT, 'assets/resources/i18n/Text.csv')
CONFIG = os.path.join(ROOT, 'assets/resources/config')
SCRIPTS = os.path.join(ROOT, 'assets/scripts')
FILES = ['building', 'tower', 'enemy', 'waves', 'heroes', 'herobuff', 'research', 'effects', 'skills', 'guide', 'equipment']
TEXT_KEYS = ['name', 'description', 'title', 'text', 'unit']


def config_rows():
    out = []
    def walk(o, path):
        if isinstance(o, list):
            for i, v in enumerate(o):
                k = i
                if isinstance(v, dict):
                    k = v['id'] if 'id' in v else v['key'] if 'key' in v else i
                walk(v, path + '.' + str(k))
            return
        if not isinstance(o, dict):
            return
        for k, v in o.items():
            if k.startswith('_'):
                continue
            if k in TEXT_KEYS and isinstance(v, str):
                if k == 'unit' and not re.search('[A-Za-z]', v):
                    continue
                if v.strip():
                    out.append((path + '.' + k, v))
            elif isinstance(v, (dict, list)):
                walk(v, path + '.' + k)
    for f in FILES:
        walk(json.load(open(os.path.join(CONFIG, f + '.json'), encoding='utf-8')), f)
    return out


def code_ids():
    ids = {}
    for f in glob.glob(os.path.join(SCRIPTS, '**/*.ts'), recursive=True):
        for m in re.finditer(r"\bL\(\s*['\"]([A-Z0-9_]+)['\"]", open(f, encoding='utf-8').read()):
            ids.setdefault(m.group(1), os.path.relpath(f, ROOT))
    return ids


def read_csv():
    if not os.path.exists(CSV):
        return ['ID_TEXT', 'ENGLISH', 'VN'], []
    rows = list(csv.reader(io.open(CSV, encoding='utf-8-sig', newline='')))
    return rows[0], rows[1:]


def write_csv(head, rows):
    with io.open(CSV, 'w', encoding='utf-8-sig', newline='') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow(head)
        for r in rows:
            w.writerow(r + [''] * (len(head) - len(r)))


def main():
    write = '--write' in sys.argv
    update_en = '--update-english' in sys.argv
    head, rows = read_csv()
    index = {r[0]: r for r in rows if r and r[0] and not r[0].startswith('#')}
    added, changed = [], []
    cfg = config_rows()
    for id_, en in cfg:
        if id_ not in index:
            r = [id_, en]
            rows.append(r); index[id_] = r; added.append(id_)
        elif index[id_][1] != en:
            changed.append(id_)
            if update_en:
                index[id_][1] = en
    used = code_ids()
    missing_code = [i for i in used if i not in index]
    cfg_ids = set(i for i, _ in cfg)
    unused = [i for i in index if not i.startswith('PF_') and i not in cfg_ids and i not in used and '.' not in i and i.startswith('STR_') is False]
    unused_str = [i for i in index if i.startswith('STR_') and i not in used]
    print('rows: %d   config fields: %d   code ids: %d' % (len(index), len(cfg), len(used)))
    print('new config rows: %d' % len(added))
    for i in added[:40]: print('  +', i)
    print('config English changed (JSON != ENGLISH column): %d%s' % (len(changed), ' (updated)' if update_en else ''))
    for i in changed[:40]: print('  ~', i)
    print('code ids without a row: %d' % len(missing_code))
    for i in missing_code: print('  !', i, used[i])
    print('STR_ rows nothing uses: %d' % len(unused_str))
    for i in unused_str[:40]: print('  ?', i)
    langs = head[1:]
    for li, lang in enumerate(langs[1:], start=2):
        empty = [r[0] for r in rows if r and r[0] and not r[0].startswith('#') and (len(r) <= li or not r[li])]
        print('%s: %d empty cells' % (lang, len(empty)))
    if write and (added or (changed and update_en)):
        write_csv(head, rows)
        print('written', os.path.relpath(CSV, ROOT))


if __name__ == '__main__':
    main()
