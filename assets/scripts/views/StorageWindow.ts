import { Node, Label, Sprite, BlockInputEvents, instantiate } from 'cc';
import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { EquipItem } from '../core/GameTypes';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { openPopup } from './common/PopupTemplate';
import { toast } from './common/Popups';
import { COLORS, ScrollList, hex, panel, resIcon, text } from './common/UIKit';
import { itemPicture, itemRarityLabel, paintRarityBox, setPicture, setTargetName, slotName, uiFrame } from './ForgeWindow';
import { StorageView } from './popups/StorageView';
import { gemFrame, gemStorageWindow } from './GemStorageWindow';

const GREEN = '#8ff07e', RED = '#ff6b6b';
type Filter = { kind: 'all' } | { kind: 'slot'; slot: string } | { kind: 'target'; target: string };
const SORTS = ['set', 'slot', 'rarity', 'new'];

/**
 * "Projectile speed +20%." -> label / value: the first signed value (+n / -n, with %) goes to the right, the rest of
 * the sentence is the label ("Damage +8% against elites" -> "Damage against elites" / "+8%"). A sentence without a
 * signed value stays whole.
 */
export function statLines(description: string): Array<{ label: string; value: string }> {
    return description.split(/(?<=\.)\s+/).map(s => s.trim().replace(/\.$/, '')).filter(s => s).map(s => {
        // A signed value (+20%, -8%) or a multiplier (x1.5).
        const m = /(^|\s)([+\-−]\s?\d+(?:[.,]\d+)?\s?%?|x\d+(?:[.,]\d+)?)(?=\s|$|[,;)])/.exec(s);
        if (!m) return { label: s, value: '' };
        const label = (s.slice(0, m.index) + m[1] + s.slice(m.index + m[0].length)).replace(/\s+/g, ' ').replace(/\s([,;:)])/g, '$1').replace(/:$/, '').trim();
        return { label, value: m[2].replace(/\s/g, '') };
    });
}

/**
 * Equipment Storage (prefabs/popups/Storage), like the user's reference picture. Filters on the left (all, a slot,
 * the sets of a tower), the crafted pieces no hero wears in a grid (frame in the set color, a badge on worn pieces, a padlock on
 * locked ones; sort by set, slot or newest; count / capacity), the selected piece on the right: set, effect,
 * attributes, set bonus (pieces worn by its hero, or owned), crafting recipe, and Lock / Dismantle / Equip.
 */
export function storageWindow(parent: Node, onClose?: () => void): StorageView {
    const rm = ResourceMgr.inst, eq = rm.equipment, cfg = ConfigMgr.equipment;
    const slots: string[] = cfg.slots, sets: any[] = cfg.sets;
    const v = PrefabUi.view('popups/Storage', parent, StorageView);
    v.setTitle(L('STR_ST_TITLE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    const close = () => { v.close(); if (onClose) onClose(); };
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, close);
    if (v.buttonBar) {
        // Close, and the switch to the Gemstone Storage (it comes back here).
        const c = templateButton(v.buttonBar, L('STR_CLOSE'), { width: 170, onClick: close });
        c.node.setPosition(95, 0, 0);
        const g = templateButton(v.buttonBar, L('STR_GS_BTN'), { width: 170, color: COLORS.buttonAlt, name: 'GemStorageButton', onClick: () => {
            v.close();
            gemStorageWindow(parent, () => storageWindow(parent, onClose));
        } });
        g.node.setPosition(-95, 0, 0);
    }
    const tpl = v.templates!;
    const set = (n: Node, name: string, s: string, color?: string) => { const l = PrefabUi.child(n, name, Label); if (l) { l.string = s; if (color) l.color = hex(color); } return l; };
    if (v.attrTitle) v.attrTitle.string = '◆ ' + L('STR_ST_ATTRS').toUpperCase() + ' ◆';
    if (v.recipeTitle) v.recipeTitle.string = '◆ ' + L('STR_ST_RECIPE').toUpperCase() + ' ◆';
    if (v.emptyHint) v.emptyHint.string = L('STR_ST_EMPTY');

    let filter: Filter = { kind: 'all' }, sort = 'set', selected = 0;
    const setIdx = (id: string) => sets.findIndex(s => s.id === id);
    const pass = (it: EquipItem, f: Filter) => {
        const d = ConfigMgr.equipItem(it.id);
        return f.kind === 'all' || (f.kind === 'slot' ? d.slot === f.slot : d.target === f.target);
    };
    const shown = (): EquipItem[] => {
        // Pieces worn by a hero are not in the storage (they take no room): only the free ones are listed.
        const list = (rm.data.items || []).filter(it => !eq.wornBy(it.uid) && pass(it, filter));
        const key = (it: EquipItem) => { const d = ConfigMgr.equipItem(it.id); return [setIdx(d.set), slots.indexOf(d.slot)]; };
        return list.sort((a, b) => {
            if (sort === 'new') return b.uid - a.uid;
            const ka = key(a), kb = key(b);
            if (sort === 'rarity') { const r = eq.rarities.indexOf(eq.itemRarity(b)) - eq.rarities.indexOf(eq.itemRarity(a)); if (r) return r; }
            const [p, q] = sort === 'slot' ? [1, 0] : [0, 1];
            return ka[p] - kb[p] || ka[q] - kb[q] || a.uid - b.uid;
        });
    };

    // Left: filters (all, slots, then the sets by tower).
    const filterRows: Array<{ n: Node; f: Filter }> = [];
    if (v.filters) {
        const fr = tpl.getChildByName('FilterRow')!, gh = tpl.getChildByName('GroupHeader')!, rh = PrefabUi.size(fr).height + 2;
        let y = 0;
        const addRow = (f: Filter, icon: string, tint: string, name: string) => {
            const n = instantiate(fr);
            v.filters!.addChild(n);
            n.active = true;
            n.setPosition(0, y - rh / 2, 0);
            y -= rh;
            setPicture(n.getChildByName('Icon'), uiFrame(icon), tint);
            set(n, 'Label', name);
            n.on(Node.EventType.TOUCH_END, () => { filter = f; rebuild(); });
            filterRows.push({ n, f });
        };
        addRow({ kind: 'all' }, 'equip_chest', '#f2c14e', L('STR_ST_ALL'));
        for (const s of slots) addRow({ kind: 'slot', slot: s }, 'equip_' + s, '#e6e9f5', slotName(s));
        const h = instantiate(gh);
        v.filters.addChild(h);
        h.active = true;
        h.setPosition(0, y - 14, 0);
        y -= 28;
        const hl = h.getComponent(Label); if (hl) hl.string = '★ ' + L('STR_ST_BY_SET').toUpperCase();
        const targets: string[] = [];
        for (const s of sets) if (targets.indexOf(s.target) < 0) targets.push(s.target);
        for (const t of targets) addRow({ kind: 'target', target: t }, 'gem_raw', sets.find(s => s.target === t).color, setTargetName(t));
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
    const cells: { [uid: number]: Node } = {};
    const paintCell = (n: Node, it: EquipItem) => {
        const sel = n.getChildByName('Selected'); if (sel) sel.active = it.uid === selected;
        const w = n.getChildByName('Worn'); if (w) w.active = !!eq.wornBy(it.uid);
        const lk = n.getChildByName('Lock'); if (lk) lk.active = !!it.locked;
    };
    const rebuild = () => {
        const items = shown();
        if (!items.some(i => i.uid === selected)) selected = items.length ? items[0].uid : 0;
        filterRows.forEach(r => {
            const s = r.n.getChildByName('Selected');
            if (s) s.active = JSON.stringify(r.f) === JSON.stringify(filter);
            set(r.n, 'Count', String((rm.data.items || []).filter(it => !eq.wornBy(it.uid) && pass(it, r.f)).length));
        });
        if (sortBtn) sortBtn.setText(L('STR_ST_SORT_' + sort.toUpperCase()));
        if (v.countLabel) { v.countLabel.string = eq.count + ' / ' + eq.capacity; v.countLabel.color = hex(eq.count >= eq.capacity ? RED : '#e6e9f5'); }
        if (v.emptyHint) v.emptyHint.node.active = !items.length;
        if (list) {
            list.content.destroyAllChildren();
            for (const k in cells) delete cells[k];
            const ct = tpl.getChildByName('Cell')!, step = Math.floor(gsize.width / COLS);
            items.forEach((it, i) => {
                const d = ConfigMgr.equipItem(it.id), s = ConfigMgr.equipSet(d.set);
                const n = instantiate(ct);
                list.content.addChild(n);
                n.active = true;
                n.setPosition((i % COLS - (COLS - 1) / 2) * step, -step / 2 - Math.floor(i / COLS) * step - 2, 0);
                // Background and frame in the piece's rarity colors (as the gems); the picture in its set color.
                void s;
                itemPicture(n.getChildByName('Icon'), it.id);
                paintRarityBox(n, eq.itemRarity(it));
                paintCell(n, it);
                list.tap(n, () => { selected = it.uid; for (const u in cells) paintCell(cells[u], eq.item(+u)!); detail(); });
                cells[it.uid] = n;
            });
            list.setContentHeight(Math.ceil(items.length / COLS) * step + 8);
        }
        detail();
    };

    // Right: the selected piece.
    const detail = () => {
        const it = selected ? eq.item(selected) : null;
        if (v.detail) for (const c of v.detail.children) if (c.name !== 'Bg') c.active = !!it;
        if (!it) return;
        const d = ConfigMgr.equipItem(it.id), s = ConfigMgr.equipSet(d.set), who = eq.wornBy(it.uid);
        if (v.headerBg) { const sp = v.headerBg.getComponent(Sprite); if (sp) sp.color = hex(s.color); }
        if (v.setName) v.setName.string = s.name;
        if (v.setTarget) v.setTarget.string = L('STR_ST_SET_OF', { target: setTargetName(s.target) });
        if (v.itemBox) {
            itemPicture(v.itemBox.getChildByName('Icon'), it.id);
            paintRarityBox(v.itemBox, eq.itemRarity(it));
        }
        if (v.itemName) v.itemName.string = d.name;
        const rl = itemRarityLabel(eq.itemRarity(it));
        if (v.itemTag) { v.itemTag.string = rl.name + ' · ' + slotName(d.slot) + ' · ' + setTargetName(d.target); v.itemTag.color = hex(rl.color); }
        if (v.status) {
            v.status.string = (who ? L('STR_HE_WORN_BY', { name: ConfigMgr.heroDef(who).name }) : L('STR_ST_FREE')) + (it.locked ? '  ·  ' + L('STR_ST_LOCKED_TAG') : '');
            v.status.color = hex(who ? '#ffd36b' : GREEN);
        }
        if (v.description) v.description.string = d.target === 'production' ? L('STR_ST_WORKS_PROD') : L('STR_ST_WORKS', { target: setTargetName(d.target) });
        // Attributes: the effect sentences, value on the right.
        if (v.attrs) {
            v.attrs.destroyAllChildren();
            const ar = tpl.getChildByName('AttrRow')!, ah = PrefabUi.size(ar).height;
            statLines(eq.itemText(it)).slice(0, 3).forEach((a, i) => {
                const n = instantiate(ar);
                v.attrs!.addChild(n);
                n.active = true;
                n.setPosition(0, -ah / 2 - i * ah, 0);
                const l = set(n, 'Label', a.label);
                if (l && l.string.length > 34) l.fontSize = 12;
                set(n, 'Value', a.value, a.value.charAt(0) === '+' ? GREEN : a.value ? '#ffb36b' : undefined);
            });
        }
        // Set bonus: pieces of the set worn by its hero, or owned (different pieces).
        const n = who ? ((eq.setCounts(who).find(c => c.set === s.id) || { count: 0 }).count)
            : (s.items as string[]).filter(id => eq.owned(id).length > 0).length;
        if (v.bonusTitle) v.bonusTitle.string = '◆ ' + L(who ? 'STR_ST_BONUS_WORN' : 'STR_ST_BONUS_OWNED', { n }).toUpperCase() + ' ◆';
        if (v.bonus) {
            v.bonus.string = (n >= 3 ? '✔ ' : '○ ') + '3/5 ' + s.bonus3.name + ': ' + s.bonus3.text + '\n' + (n >= 5 ? '✔ ' : '○ ') + '5/5 ' + s.bonus5.name + ': ' + s.bonus5.text;
            v.bonus.color = hex(n >= 3 ? '#c8ffbe' : '#c9cfe6');
            // Long bonus texts: smaller font so they stay above the recipe (about 8 lines).
            const chars = v.bonus.string.length;
            v.bonus.fontSize = chars > 380 ? 9 : chars > 320 ? 10 : 11;
            v.bonus.lineHeight = chars > 380 ? 11 : chars > 320 ? 12 : 14;
        }
        // Crafting recipe: Raw Gemstones, then material and gold (have / need).
        if (v.recipe) {
            v.recipe.destroyAllChildren();
            const rt = tpl.getChildByName('RecipeTile')!, parts = eq.costParts(it.id), w = PrefabUi.size(v.recipe).width;
            const step = Math.min(PrefabUi.size(rt).width + 4, w / Math.max(1, parts.length));
            parts.forEach((p, i) => {
                const t = instantiate(rt);
                v.recipe!.addChild(t);
                t.active = true;
                t.setPosition((i - (parts.length - 1) / 2) * step, 0, 0);
                if (eq.isGem(p.key)) setPicture(t.getChildByName('Icon'), gemFrame(p.key), '#ffffff');
                else { const ic = t.getChildByName('Icon'); if (ic) ic.active = false; resIcon(t, p.key, 24, 0, 8); }
                const am = set(t, 'Amount', (eq.isGem(p.key) ? p.have : short(p.have)) + '/' + short(p.need), p.have >= p.need ? GREEN : RED);
                if (am) am.fontSize = am.string.length > 7 ? 8 : 10;
            });
        }
        // Lock / Dismantle / Equip.
        if (v.actionBar) {
            v.actionBar.destroyAllChildren();
            const size = PrefabUi.size(v.actionBar), bw = Math.floor((size.width - 12) / 3);
            const btn = (label: string, color: string, name: string, x: number, fn: () => void) => {
                const b = templateButton(v.actionBar!, label, { width: bw, height: size.height, fontSize: 15, color, name, onClick: fn });
                b.node.setPosition(x, 0, 0);
            };
            btn(L(it.locked ? 'STR_ST_UNLOCK' : 'STR_ST_LOCK'), COLORS.buttonAlt, 'LockButton', -bw - 6, () => {
                eq.toggleLock(it.uid);
                if (cells[it.uid]) paintCell(cells[it.uid], it);
                detail();
            });
            const block = eq.dismantleBlock(it.uid);
            btn(L('STR_ST_DISMANTLE'), block ? COLORS.textDim : COLORS.button, 'DismantleButton', 0, () => {
                if (block) { toast(parent, block); return; }
                openPopup(v.node, {
                    title: L('STR_ST_DISMANTLE_TITLE'), width: 480, height: 270,
                    body: L('STR_ST_DISMANTLE_BODY', { name: d.name, back: backText(eq.dismantleValue(it.uid)) }),
                    buttons: [
                        { text: L('STR_ST_DISMANTLE'), color: COLORS.buttonOk, onClick: () => { const err = eq.dismantle(it.uid); if (err) toast(parent, err); else { G.main.playSfx('upgrade'); rebuild(); } } },
                        { text: L('STR_CANCEL') },
                    ],
                });
            });
            btn(L('STR_HE_EQUIP'), COLORS.buttonOk, 'EquipButton', bw + 6, () => openHeroPicker(it));
        }
    };

    // Equip: choose a 6-star hero (who wears what in that slot).
    const openHeroPicker = (it: EquipItem) => {
        const heroes = rm.heroes.sixStarHeroes();
        if (!heroes.length) { toast(parent, L('STR_ST_NO_HERO')); return; }
        const d = ConfigMgr.equipItem(it.id), who = eq.wornBy(it.uid);
        const W = 560, rowH = 50, H = Math.min(G.main.H - 40, 190 + heroes.length * rowH);
        const p = openPopup(v.node, {
            title: L('STR_ST_EQUIP_TITLE', { name: d.name }), width: W, height: H,
            body: L('STR_ST_EQUIP_BODY'),
            buttons: (who ? [{ text: L('STR_HE_TAKE_OFF'), color: COLORS.button, onClick: () => { eq.unequip(who, d.slot); rebuild(); } }] : [] as any[]).concat([{ text: L('STR_CLOSE') }]),
        });
        const pl = new ScrollList(p.content, 0, -10, W - 60, H - 190, false);
        heroes.forEach((h, i) => {
            const y = -rowH / 2 - i * rowH, w = W - 70, cur = eq.worn(h)[d.slot];
            panel(pl.content, 0, y, w, rowH - 6, i % 2 ? '#1b1f3f' : '#232858', null, 220);
            text(pl.content, ConfigMgr.heroDef(h).name + '  ★★★★★★', 15, -w / 2 + 14, y + 8, { ax: 0, bold: true, color: h === who ? COLORS.accent : COLORS.text });
            text(pl.content, slotName(d.slot) + ': ' + (cur ? ConfigMgr.equipItem(cur.id).name : '-'), 12, -w / 2 + 14, y - 11, { ax: 0, bold: true, color: COLORS.textDim });
            if (h !== who) {
                const b = templateButton(pl.content, L('STR_HE_EQUIP'), {
                    width: 110, height: 34, fontSize: 15, color: COLORS.buttonOk, name: 'Hero_' + h,
                    onClick: () => {
                        const err = eq.equip(h, it.uid);
                        if (err) { toast(parent, err); return; }
                        G.main.playSfx('upgrade');
                        p.close();
                        rebuild();
                    },
                });
                b.node.setPosition(w / 2 - 64, y, 0);
            }
        });
        pl.setContentHeight(heroes.length * rowH + 6);
    };

    rebuild();
    return v;
}

/** What dismantling gives back, as text: gems by name, then resources. */
function backText(b: { gems: { [kind: string]: number }; res: { [k: string]: number } }): string {
    const parts = Object.keys(b.gems).map(k => b.gems[k] + ' ' + L('STR_GEM_' + k.toUpperCase()));
    const r = ResourceMgr.costText(b.res);
    if (r) parts.push(r);
    return parts.join(', ') || '-';
}

/** 1234 -> "1.2k", 7989750 -> "8M" for the recipe tiles. */
function short(n: number): string { return n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 10000 ? Math.floor(n / 1000) + 'k' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n); }
