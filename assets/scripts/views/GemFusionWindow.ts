import { Node, Label, BlockInputEvents, instantiate } from 'cc';
import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { GemRef } from '../core/services/EquipmentService';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { openPopup } from './common/PopupTemplate';
import { toast } from './common/Popups';
import { COLORS, ScrollList, hex, mk, sprite, text } from './common/UIKit';
import { GEM_IN_CELL, setPicture, uiFrame } from './ForgeWindow';
import { gemFrame, gemName, paintGemCell, rarityDef, rarityName } from './GemStorageWindow';
import { GemFusionView } from './popups/GemFusionView';

type Filter = { kind: 'all' } | { kind: 'gem'; gem: string } | { kind: 'rarity'; rarity: string };

/**
 * Gemstone Fusion (prefabs/popups/GemFusion), like the user's reference picture: two Raw Gemstones of the same
 * kind and rarity -> one of the next rarity (EquipmentService.fuse; awakened gems cannot be fused). Tap a slot
 * to choose the stack in a picker (the filters on the left choose what it shows); both gems come from it. The
 * comparison and the result show what Awakening could give, grey (a raw gem has no attribute).
 * `start`: the gem chosen in the Gemstone Storage. `onClose`: the storage refreshes.
 */
export function gemFusionWindow(parent: Node, start?: GemRef | null, onClose?: () => void): GemFusionView {
    const rm = ResourceMgr.inst, eq = rm.equipment, cfg = ConfigMgr.equipment;
    const kinds: string[] = cfg.gems, rarities: any[] = cfg.gemRarities;
    const v = PrefabUi.view('popups/GemFusion', parent, GemFusionView);
    v.setTitle(L('STR_GF_TITLE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    const close = () => { v.close(); if (onClose) onClose(); };
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, close);
    if (v.buttonBar) templateButton(v.buttonBar, L('STR_CLOSE'), { width: 170, onClick: close });
    if (v.banner) v.banner.string = L('STR_GF_BANNER');
    const tpl = v.templates!;
    const set = (n: Node | null, name: string, s: string, color?: string) => { const l = n ? PrefabUi.child(n, name, Label) : null; if (l) { l.string = s; if (color) l.color = hex(color); } return l; };

    let filter: Filter = { kind: 'all' };
    let a: GemRef | null = null, b: GemRef | null = null, done: GemRef | null = null;
    const choose = (r: GemRef | null) => {
        a = r; done = null;
        // Raw gems: both come from the same stack.
        b = r && !r.uid && eq.gemAt(r.kind!, r.rarity!) >= 2 ? { kind: r.kind, rarity: r.rarity } : null;
    };
    // A Legendary stack cannot be fused: the window opens with empty slots then.
    choose(start && eq.refGem(start) && eq.nextRarity(start.rarity || '') ? start : null);

    // Gems that can be chosen (not Legendary), filtered; awakened first.
    const pass = (k: string, r: string, f: Filter) => f.kind === 'all' || (f.kind === 'gem' ? k === f.gem : r === f.rarity);
    const candidates = (f: Filter = filter): Array<{ ref: GemRef; kind: string; rarity: string; count: number }> => {
        const out: Array<{ ref: GemRef; kind: string; rarity: string; count: number }> = [];
        for (const k of kinds) for (const r of rarities) {
            const c = eq.gemAt(k, r.id);
            if (c > 0 && eq.nextRarity(r.id) && pass(k, r.id, f)) out.push({ ref: { kind: k, rarity: r.id }, kind: k, rarity: r.id, count: c });
        }
        return out;
    };

    // Left: filters.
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
            setPicture(n.getChildByName('Icon'), frame, '#ffffff');
            set(n, 'Label', name, color);
            n.on(Node.EventType.TOUCH_END, () => { filter = f; render(); openPicker('a'); });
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

    /** Picker of the raw stack (filtered; both gems come from it). */
    const openPicker = (which: 'a' | 'b') => {
        const list = candidates();
        const W = 600, cols = 6, step = 80, rows = Math.max(1, Math.ceil(list.length / cols));
        const H = Math.min(G.main.H - 40, 230 + Math.min(3, rows) * step);
        void which;
        const p = openPopup(v.node, { title: L('STR_GF_PICK_A_TITLE'), width: W, height: H, body: list.length ? L('STR_GF_PICK_BODY') : L('STR_GF_PICK_NONE'), buttons: [{ text: L('STR_CLOSE') }] });
        const sl = new ScrollList(p.content, 0, -14, cols * step + 10, H - 210, false);
        list.forEach((c, i) => {
            // A UI node (layer UI_2D + UITransform; a bare new Node() breaks the rendering and the touches).
            const n = mk('Pick_' + i, sl.content, (i % cols - (cols - 1) / 2) * step, -step / 2 - Math.floor(i / cols) * step, 68, 68);
            sprite(n, uiFrame('gem_bg_' + c.rarity), 68, 68);
            sprite(n, gemFrame(c.kind), 68 * GEM_IN_CELL, 68 * GEM_IN_CELL);
            sprite(n, uiFrame('gem_frame_' + c.rarity), 68, 68);
            text(n, String(c.count), 15, 30, -22, { ax: 1, bold: true, color: '#ffffff' });
            sl.tap(n, () => { choose(c.ref); p.close(); render(); });
        });
        sl.setContentHeight(rows * step + 6);
    };
    if (v.slotA) v.slotA.on(Node.EventType.TOUCH_END, () => openPicker('a'));
    if (v.slotB) v.slotB.on(Node.EventType.TOUCH_END, () => openPicker('b'));

    const paintSlot = (n: Node | null, kind: string, rarity: string, label: string) => {
        if (!n) return;
        const e = n.getChildByName('Empty');
        if (!kind) {
            if (e) e.active = true;
            setPicture(n.getChildByName('Icon'), null);
            setPicture(n.getChildByName('Bg'), uiFrame('gem_bg_common'), '#5a5f78');
            setPicture(n.getChildByName('Frame'), uiFrame('gem_frame_common'), '#8a8fa3');
            set(n, 'Tag', label, '#9aa0b8');
            return;
        }
        if (e) e.active = false;
        paintGemCell(n, kind, rarity);
        set(n, 'Tag', label || rarityName(rarity), rarityDef(rarity).color);
    };
    /**
     * What Awakening could give a raw gem of this kind at a rarity (★ main + n random), for the grey lines;
     * `short`: name and value only (the comparison).
     */
    const lines = (kind: string, rarity: string, short = false): string[] => {
        const info = cfg.gemInfo[kind], r = rarityDef(rarity);
        return [L('STR_GS_ATTRS_RANDOM', { n: Math.min(r.attributes, info.affixes.length) - 1 })].concat(
            eq.gemAffixes({ uid: 0, kind, rarity, affixes: info.affixes.map((_: any, i: number) => i) }).map(x => {
                const m = /[+\-]?\d+(?:\.\d+)?%/.exec(x.text);
                return (x.main ? '★ ' : '') + x.name + (short ? ' ' + (m ? (m[0][0] === '+' || m[0][0] === '-' ? m[0] : '+' + m[0]) : '') : ': ' + x.text);
            }));
    };
    const GREY = '#8a8fa3';

    const render = () => {
        filterRows.forEach(r => {
            const s = r.n.getChildByName('Selected'); if (s) s.active = JSON.stringify(r.f) === JSON.stringify(filter);
            set(r.n, 'Count', String(candidates(r.f).reduce((t, c) => t + c.count, 0)));
        });
        const ga = a ? eq.refGem(a) : null;
        if (a && !ga) choose(null);
        const gb = b ? eq.refGem(b) : null;
        paintSlot(v.slotA, ga ? ga.kind : '', ga ? ga.rarity : '', ga ? '' : L('STR_GF_SLOT_A'));
        paintSlot(v.slotB, gb ? gb.kind : '', gb ? gb.rarity : '', gb ? '' : L('STR_GF_SLOT_B'));
        const next = ga ? eq.nextRarity(ga.rarity) : '';
        paintSlot(v.slotR, ga && next ? ga.kind : '', next, ga && next ? '' : '?');
        // Comparison: now -> after (the same attributes at the new power, + the random new ones).
        const nowCol = v.colNow, afterCol = v.colAfter;
        set(nowCol, 'Title', L('STR_GF_NOW')); set(afterCol, 'Title', L('STR_GF_AFTER'));
        if (ga && next) {
            set(nowCol, 'Rarity', rarityName(ga.rarity), rarityDef(ga.rarity).color);
            set(nowCol, 'Lines', lines(ga.kind, ga.rarity, true).join('\n'), GREY);
            set(afterCol, 'Rarity', rarityName(next), rarityDef(next).color);
            set(afterCol, 'Lines', lines(ga.kind, next, true).join('\n'), GREY);
        } else {
            set(nowCol, 'Rarity', '-', '#9aa0b8'); set(nowCol, 'Lines', L(ga ? 'STR_GF_MAX' : 'STR_GF_PICK_A'));
            set(afterCol, 'Rarity', '-', '#9aa0b8'); set(afterCol, 'Lines', '');
        }
        // Cost and button.
        const cost = ga ? eq.fusionCost(ga.rarity) : {};
        if (v.costLabel) {
            v.costLabel.string = L('STR_GF_COST', { cost: Object.keys(cost).length ? ResourceMgr.costText(cost) : '-' });
            v.costLabel.color = hex(Object.keys(cost).length && !rm.canAfford(cost) ? '#ff6b6b' : '#e6e9f5');
            v.costLabel.fontSize = v.costLabel.string.length > 30 ? 13 : 15;
        }
        if (v.fuseBar) {
            v.fuseBar.destroyAllChildren();
            const s = PrefabUi.size(v.fuseBar), block = eq.fusionBlock(a, b);
            templateButton(v.fuseBar, L('STR_GF_FUSE'), { width: s.width, height: s.height, fontSize: 18, color: block ? COLORS.textDim : COLORS.buttonOk, name: 'FuseButton', onClick: () => {
                if (block) { toast(parent, block); return; }
                const res = eq.fuse(a!, b!);
                if (typeof res === 'string') { toast(parent, res); return; }
                G.main.playSfx('upgrade');
                // The slots stay on the same stack (fuse again) while it has 2 gems; the result on the right.
                const src = a!;
                choose(eq.gemAt(src.kind!, src.rarity!) > 0 && eq.nextRarity(src.rarity!) ? src : null);
                done = res;
                render();
            } });
        }
        // Right: the result (after a fusion: the gem made; before: what it will be).
        const show = done ? eq.refGem(done) : null;
        const rk = show ? show.kind : ga && next ? ga.kind : '', rr = show ? show.rarity : next;
        if (v.result) for (const c of v.result.children) if (c.name !== 'Bg' && c.name !== 'HeaderBg' && c.name !== 'Title') c.active = !!rk;
        if (v.resultTitle) v.resultTitle.string = L(done ? 'STR_GF_RESULT_DONE' : 'STR_GF_RESULT');
        if (rk) {
            if (v.resultGem) paintGemCell(v.resultGem, rk, rr);
            if (v.resultRarity) { v.resultRarity.string = rarityName(rr); v.resultRarity.color = hex(rarityDef(rr).color); }
            if (v.resultAttrTitle) v.resultAttrTitle.string = '◆ ' + L('STR_GF_RAW_ATTRS').toUpperCase() + ' ◆';
            if (v.resultLines) { v.resultLines.string = lines(rk, rr).slice(1).join('\n'); v.resultLines.color = hex(GREY); }
            if (v.resultDesc) v.resultDesc.string = (cfg.gemInfo[rk].description || '') + '\n' + L('STR_GS_RAW');
        }
    };
    render();
    return v;
}
