import { Node, Label, Sprite, BlockInputEvents, instantiate } from 'cc';
import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';
import { Assets } from '../core/Assets';
import { ResourceMgr } from '../core/ResourceMgr';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { COLORS, ScrollList, hex } from './common/UIKit';
import { forgeWindow, setPicture, uiFrame } from './ForgeWindow';
import { towerName } from './SkillCards';
import { GemStorageView } from './popups/GemStorageView';

type Filter = { kind: 'all' } | { kind: 'gem'; gem: string } | { kind: 'rarity'; rarity: string };
type Stack = { gem: string; rarity: string; count: number };
const SORTS = ['rarity', 'kind', 'count'];

/** Name of a gem kind / a rarity in the current language. */
export function gemName(kind: string): string { return L('STR_GEM_' + kind.toUpperCase()); }
export function rarityName(rarity: string): string { return L('STR_RARITY_' + rarity.toUpperCase()); }
export function rarityDef(rarity: string): any { return (ConfigMgr.equipment.gemRarities as any[]).find(r => r.id === rarity); }

/** A gem picture (building.json uiIcons gem_<kind>, the user's art). */
export function gemFrame(kind: string) { return uiFrame('gem_' + kind); }

/** Cell of a gem: background and frame in the rarity's gradient, the gem picture. */
export function paintGemCell(n: Node, kind: string, rarity: string) {
    setPicture(n.getChildByName('Bg'), uiFrame('gem_bg_' + rarity));
    setPicture(n.getChildByName('Icon'), gemFrame(kind));
    setPicture(n.getChildByName('Frame'), uiFrame('gem_frame_' + rarity));
}

/**
 * Gemstone Storage (prefabs/popups/GemStorage), like the user's reference picture. No capacity. One cell per gem
 * kind + rarity with its count at the bottom right; background and frame in the rarity's gradient. Filters: all, a
 * kind, a rarity. Sort: rarity (best first), kind, count. The selected gem: kind and type, rarity, description,
 * the attributes it can get with Awakening (design 6.3, x the rarity's power; Awakening comes later), the towers /
 * buildings it can be socketed in later, the quantity; Use opens the Forge (Raw Gemstones craft equipment).
 * `onSwitch`: the button that goes back to the Equipment Storage.
 */
export function gemStorageWindow(parent: Node, onSwitch?: () => void): GemStorageView {
    const rm = ResourceMgr.inst, eq = rm.equipment, cfg = ConfigMgr.equipment;
    const kinds: string[] = cfg.gems, rarities: any[] = cfg.gemRarities;
    const v = PrefabUi.view('popups/GemStorage', parent, GemStorageView);
    v.setTitle(L('STR_GS_TITLE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    const close = () => v.close();
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, close);
    if (v.buttonBar) {
        const c = templateButton(v.buttonBar, L('STR_CLOSE'), { width: 170, onClick: close });
        if (onSwitch) {
            c.node.setPosition(95, 0, 0);
            const s = templateButton(v.buttonBar, L('STR_GS_TO_EQUIPMENT'), { width: 170, color: COLORS.buttonAlt, name: 'EquipmentStorageButton', onClick: () => { v.close(); onSwitch(); } });
            s.node.setPosition(-95, 0, 0);
        }
    }
    const tpl = v.templates!;
    const set = (n: Node, name: string, s: string, color?: string) => { const l = PrefabUi.child(n, name, Label); if (l) { l.string = s; if (color) l.color = hex(color); } return l; };
    if (v.emptyHint) v.emptyHint.string = L('STR_GS_EMPTY');
    if (v.socketTitle) v.socketTitle.string = '◆ ' + L('STR_GS_SOCKETS').toUpperCase() + ' ◆';

    let filter: Filter = { kind: 'all' }, sort = 'rarity', selected = '';
    const rIdx = (r: string) => rarities.findIndex(x => x.id === r);
    const all = (): Stack[] => {
        const out: Stack[] = [];
        for (const k of kinds) for (const r of rarities) { const c = eq.gemAt(k, r.id); if (c > 0) out.push({ gem: k, rarity: r.id, count: c }); }
        return out;
    };
    const pass = (s: Stack, f: Filter) => f.kind === 'all' || (f.kind === 'gem' ? s.gem === f.gem : s.rarity === f.rarity);
    const shown = (): Stack[] => all().filter(s => pass(s, filter)).sort((a, b) => {
        const kind = kinds.indexOf(a.gem) - kinds.indexOf(b.gem), rar = rIdx(b.rarity) - rIdx(a.rarity);
        if (sort === 'kind') return kind || rar;
        if (sort === 'count') return b.count - a.count || rar || kind;
        return rar || kind;
    });
    const key = (s: Stack) => s.gem + ':' + s.rarity;

    // Left: filters (all, the 6 kinds, then the rarities).
    const filterRows: Array<{ n: Node; f: Filter }> = [];
    if (v.filters) {
        const fr = tpl.getChildByName('FilterRow')!, gh = tpl.getChildByName('GroupHeader')!, rh = PrefabUi.size(fr).height + 2;
        let y = 0;
        const addRow = (f: Filter, frame: any, name: string, color?: string) => {
            const n = instantiate(fr);
            v.filters!.addChild(n);
            n.active = true;
            n.setPosition(0, y - rh / 2, 0);
            y -= rh;
            setPicture(n.getChildByName('Icon'), frame);
            set(n, 'Label', name, color);
            n.on(Node.EventType.TOUCH_END, () => { filter = f; rebuild(); });
            filterRows.push({ n, f });
        };
        addRow({ kind: 'all' }, uiFrame('equip_chest'), L('STR_ST_ALL'));
        for (const k of kinds) addRow({ kind: 'gem', gem: k }, gemFrame(k), gemName(k));
        const h = instantiate(gh);
        v.filters.addChild(h);
        h.active = true;
        h.setPosition(0, y - 13, 0);
        y -= 26;
        const hl = h.getComponent(Label); if (hl) hl.string = '★ ' + L('STR_GS_BY_RARITY').toUpperCase();
        for (const r of rarities) addRow({ kind: 'rarity', rarity: r.id }, uiFrame('gem_frame_' + r.id), rarityName(r.id), r.color);
    }

    // Top: sort button.
    let sortBtn: any = null;
    if (v.sortBar) {
        const size = PrefabUi.size(v.sortBar);
        sortBtn = templateButton(v.sortBar, '', {
            width: size.width, height: size.height, fontSize: 15, color: COLORS.buttonAlt, name: 'SortButton',
            onClick: () => { sort = SORTS[(SORTS.indexOf(sort) + 1) % SORTS.length]; rebuild(); },
        });
    }

    // Middle: the grid.
    const COLS = 5;
    const gsize = v.grid ? PrefabUi.size(v.grid) : { width: 0, height: 0 };
    const list = v.grid ? new ScrollList(v.grid, 0, 0, gsize.width, gsize.height, false) : null;
    const cells: { [k: string]: Node } = {};
    const rebuild = () => {
        const items = shown();
        if (!items.some(s => key(s) === selected)) selected = items.length ? key(items[0]) : '';
        const every = all();
        filterRows.forEach(r => {
            const s = r.n.getChildByName('Selected');
            if (s) s.active = JSON.stringify(r.f) === JSON.stringify(filter);
            set(r.n, 'Count', String(every.filter(x => pass(x, r.f)).reduce((t, x) => t + x.count, 0)));
        });
        if (sortBtn) sortBtn.setText(L('STR_GS_SORT_' + sort.toUpperCase()));
        if (v.countLabel) v.countLabel.string = String(eq.gemTotal);
        if (v.emptyHint) v.emptyHint.node.active = !items.length;
        if (list) {
            list.content.destroyAllChildren();
            for (const k in cells) delete cells[k];
            const ct = tpl.getChildByName('Cell')!, step = Math.floor(gsize.width / COLS);
            items.forEach((s, i) => {
                const n = instantiate(ct);
                list.content.addChild(n);
                n.active = true;
                n.setPosition((i % COLS - (COLS - 1) / 2) * step, -step / 2 - Math.floor(i / COLS) * step - 2, 0);
                paintGemCell(n, s.gem, s.rarity);
                set(n, 'Count', String(s.count));
                const sel = n.getChildByName('Selected'); if (sel) sel.active = key(s) === selected;
                list.tap(n, () => {
                    selected = key(s);
                    for (const k in cells) { const x = cells[k].getChildByName('Selected'); if (x) x.active = k === selected; }
                    detail();
                });
                cells[key(s)] = n;
            });
            list.setContentHeight(Math.ceil(items.length / COLS) * step + 8);
        }
        detail();
    };

    // Right: the selected gem.
    const detail = () => {
        const [gem, rarity] = selected ? selected.split(':') : ['', ''];
        if (v.detail) for (const c of v.detail.children) if (c.name !== 'Bg') c.active = !!gem;
        if (!gem) return;
        const r = rarityDef(rarity), info = (cfg.gemInfo || {})[gem] || {};
        if (v.headerBg) { const sp = v.headerBg.getComponent(Sprite); if (sp) sp.color = hex(r.color2); }
        if (v.gemName) v.gemName.string = gemName(gem);
        if (v.gemType) { v.gemType.string = L('STR_GEMTYPE_' + String(info.type || '').toUpperCase()); v.gemType.color = hex(r.color); }
        if (v.gemBox) paintGemCell(v.gemBox, gem, rarity);
        if (v.rarity) { v.rarity.string = L('STR_GS_RARITY', { name: rarityName(rarity) }); v.rarity.color = hex(r.color); }
        if (v.description) v.description.string = (info.description || '') + '\n' + L('STR_GS_RAW');
        // Attributes after Awakening: r.attributes of these, at r.power % of the Common value.
        if (v.attrTitle) v.attrTitle.string = '◆ ' + L('STR_GS_ATTRS', { n: r.attributes }).toUpperCase() + ' ◆';
        if (v.attrs) {
            v.attrs.destroyAllChildren();
            const ar = tpl.getChildByName('AttrRow')!, ah = PrefabUi.size(ar).height;
            (info.affixes || []).slice(0, 4).forEach((a: any, i: number) => {
                const n = instantiate(ar);
                v.attrs!.addChild(n);
                n.active = true;
                n.setPosition(0, -ah / 2 - i * ah, 0);
                const val = Math.round(a.value * r.power / 100 * 10) / 10;
                const text = String(a.text).replace('{v}', String(val));
                const m = /([+\-]\d+(?:\.\d+)?%)/.exec(text);
                set(n, 'Label', a.name + ': ' + (m ? text.replace(m[1], '').replace(/\s+/g, ' ').trim() : text), '#c9cfe6');
                set(n, 'Value', m ? m[1] : '', '#8ff07e');
                const l = PrefabUi.child(n, 'Label', Label); if (l && l.string.length > 38) l.fontSize = 11;
            });
        }
        // Where it can be socketed later (tower pictures, then building names).
        if (v.sockets) {
            v.sockets.destroyAllChildren();
            const so = tpl.getChildByName('SocketIcon')!, places: Array<{ name: string; frame: any; wide?: boolean }> = [];
            for (const t of (info.towers || [])) {
                const d = ConfigMgr.towerDef(t), f = d && d.base ? Assets.frames(d.base.path, d.base.cellW, d.base.cellH)[0] : null;
                places.push({ name: towerName(t), frame: f || null });
            }
            for (const b of (info.buildings || [])) {
                const d = ConfigMgr.buildingDef(b), lv = ConfigMgr.buildingLevel(b, 1), sp = lv && lv.sprite;
                places.push({ name: d ? d.name : b, frame: sp ? Assets.frames(sp.path, sp.cellW, sp.cellH)[0] || null : null, wide: true });
            }
            const w = PrefabUi.size(v.sockets).width, step = Math.min(PrefabUi.size(so).width + 2, w / Math.max(1, places.length));
            places.forEach((p, i) => {
                const n = instantiate(so);
                v.sockets!.addChild(n);
                n.active = true;
                n.setPosition((i - (places.length - 1) / 2) * step, 0, 0);
                const ic = n.getChildByName('Icon');
                setPicture(ic, p.frame || uiFrame('equip_chest'));
                if (ic && p.wide) PrefabUi.setSize(ic, 50, 44);
                const l = set(n, 'Label', p.name);
                if (l && p.name.length > 10) l.fontSize = 9;
            });
        }
        setPicture(v.quantityIcon, gemFrame(gem));
        if (v.quantity) v.quantity.string = L('STR_GS_QUANTITY', { n: eq.gemAt(gem, rarity) });
        // Use: Raw Gemstones craft equipment (Awakening and sockets come later).
        if (v.actionBar) {
            v.actionBar.destroyAllChildren();
            const size = PrefabUi.size(v.actionBar);
            templateButton(v.actionBar, L('STR_GS_USE'), { width: Math.min(220, size.width), height: size.height, fontSize: 17, color: COLORS.buttonOk, name: 'UseButton', onClick: () => { v.close(); forgeWindow(parent); } });
        }
    };

    rebuild();
    return v;
}
