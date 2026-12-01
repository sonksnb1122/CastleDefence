import { Node, Label, Sprite, SpriteFrame, UITransform, BlockInputEvents, instantiate } from 'cc';
import { Cost } from '../core/GameTypes';
import { ConfigMgr } from '../core/ConfigMgr';
import { Assets } from '../core/Assets';
import { G } from '../core/Globals';
import { L } from '../core/Loc';
import { BaseInfoView } from './popups/BaseInfoView';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { COLORS, costRow, hex } from './common/UIKit';

export interface BaseInfoData {
    title: string;
    role: string;
    level: number;
    maxLevel: number;
    icon: SpriteFrame | null;
    description: string;
    /** Wave production tiles: resource key (icon), caption, amount. */
    production: { key: string; caption: string; value: string; color: string }[];
    /** Capacity card lines: name, value. */
    capacity: [string, string][];
    /** Hero buff cards (empty ones are left out): title and [name, value] rows. */
    groups: { title: string; rows: [string, string][] }[];
    /** Number of hero buff lines (count tag). */
    count: number;
    cost: Cost | null;
    /** Second button next to Close (View all buffs, Research tree...). */
    action?: { text: string; onTap: () => void; close?: boolean };
    /** Section titles (default: the Base ones) and the text shown when there is no card. */
    prodTitle?: string;
    capTitle?: string;
    buffsTitle?: string;
    emptyText?: string;
    /** Cards one under the other, full width (default: the first two side by side). */
    stack?: boolean;
}

const PAD = 18, ROW = 21, GAP = 10;

/** Sets the size of the sliced "Bg" child of a card whose node y is its top edge (Bg grows downwards). */
function cardBg(card: Node, h: number) {
    const bg = card.getChildByName('Bg');
    if (!bg) return;
    const k = bg.scale.x || 1;
    PrefabUi.setSize(bg, PrefabUi.size(card).width / k, h / k);
    bg.setPosition(0, -h / 2, 0);
}

/**
 * Building window (prefabs/popups/BaseInfo, every castle building): portrait, level, description, wave production
 * (hidden when the building produces nothing: the capacity card moves up) and a capacity card on the left; cards on
 * the right (Base: hero buffs; Farm / Workshop: production breakdown and next level; Lab: research); an action
 * button (View all buffs, Research tree) and Close at the bottom.
 */
export function baseInfoPopup(parent: Node, d: BaseInfoData): BaseInfoView {
    const v = PrefabUi.view('popups/BaseInfo', parent, BaseInfoView);
    const size = PrefabUi.size(v.node);
    const W = Math.min(size.width, G.main.W - 20), H = Math.min(size.height, G.main.H - 20);
    if (W !== size.width || H !== size.height) v.resize(W, H);
    v.setTitle(d.title);
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, () => v.close(), v);

    const max = d.level >= d.maxLevel;
    if (v.levelBadgeText) v.levelBadgeText.string = max ? L('STR_TI_MAX') : L('STR_TI_LEVEL', { lv: d.level, max: d.maxLevel });
    const badge = v.levelBadge ? v.levelBadge.getComponent(Sprite) : null;
    if (badge) badge.color = hex(max ? '#8fe07e' : '#9fc3d6');
    if (v.role) v.role.string = d.role.toUpperCase();
    if (v.icon) v.icon.spriteFrame = d.icon;
    if (v.levelText) v.levelText.string = L('STR_BI_LEVEL', { lv: d.level, max: d.maxLevel });
    if (v.description) v.description.string = d.description;

    // Wave production tiles.
    if (v.prodTitle) { v.prodTitle.string = d.prodTitle || L('STR_BI_PRODUCTION'); v.prodTitle.node.active = d.production.length > 0; }
    if (!d.production.length) {
        // No production: hide its title line and tiles, the capacity section takes their place.
        const line = v.prodTitle ? v.prodTitle.node.parent!.getChildByName('ProdTitleLine') : null;
        if (line) line.active = false;
        if (v.production) v.production.active = false;
        const dy = v.prodTitle && v.capTitle ? v.prodTitle.node.position.y - v.capTitle.node.position.y : 0;
        const capLine = v.capTitle ? v.capTitle.node.parent!.getChildByName('CapTitleLine') : null;
        for (const n of [v.capTitle ? v.capTitle.node : null, capLine, v.capacity]) if (n) n.setPosition(n.position.x, n.position.y + dy, 0);
    }
    if (v.production) {
        v.production.children.forEach((t, i) => {
            const p = d.production[i];
            t.active = !!p;
            if (!p) return;
            const cfg = ConfigMgr.resourceIcon(p.key);
            const ic = PrefabUi.child(t, 'Icon', Sprite);
            if (ic) ic.spriteFrame = cfg ? (Assets.frames(cfg.path, cfg.size, cfg.size)[0] || null) : null;
            const c = PrefabUi.child(t, 'Caption', Label), val = PrefabUi.child(t, 'Value', Label);
            if (c) {
                c.string = p.caption;
                const room = PrefabUi.size(t).width / 2 - c.node.position.x - 8;
                const fit = Math.floor(room / (p.caption.length * 0.55));
                if (fit < c.fontSize) c.fontSize = Math.max(10, fit);
            }
            if (val) { val.string = p.value; val.color = hex(p.color); }
        });
    }

    // Capacity card.
    if (v.capTitle) v.capTitle.string = d.capTitle || L('STR_BI_CAPACITY');
    if (v.capNames) v.capNames.string = d.capacity.map(c => c[0]).join('\n');
    if (v.capValues) v.capValues.string = d.capacity.map(c => c[1]).join('\n');
    if (v.capacity && d.capacity.length) {
        // The card grows with its lines (it is centred on its node).
        const h = 82 + Math.max(0, d.capacity.length - 2) * 22, top = v.capacity.position.y + 41;
        const bg = v.capacity.getChildByName('Bg');
        if (bg) PrefabUi.setSize(bg, PrefabUi.size(v.capacity).width / (bg.scale.x || 1), h / (bg.scale.y || 1));
        v.capacity.setPosition(v.capacity.position.x, top - h / 2, 0);
        for (const l of [v.capNames, v.capValues]) if (l) l.node.setPosition(l.node.position.x, h / 2 - 21, 0);
    }

    // Cost / max level.
    if (v.cost) {
        if (d.cost) costRow(v.cost, d.cost, 0, 0, { label: L('STR_UPGRADE_COST'), size: 24, fontSize: 16, bold: true });
        else {
            const n = new Node('MaxLevel');
            v.cost.addChild(n);
            n.addComponent(UITransform).setAnchorPoint(0, 0.5);
            const l = n.addComponent(Label);
            l.string = L('STR_MAX_LEVEL'); l.fontSize = 17; l.lineHeight = 21; l.isBold = true; l.color = hex('#8fe07e');
        }
    }

    // Hero buff cards: the first two side by side, the third under them (full width).
    if (v.buffsTitle) v.buffsTitle.string = d.buffsTitle || L('STR_BI_HERO_BUFFS');
    if (v.countTag) v.countTag.active = d.count > 0;
    if (v.countText) v.countText.string = L('STR_BI_EFFECTS', { n: d.count });
    const groups = d.groups.filter(g => g.rows.length > 0);
    if (v.noBuffs) { v.noBuffs.node.active = groups.length === 0; v.noBuffs.string = d.emptyText || L('STR_BI_NO_HERO'); }
    if (v.groups) {
        const slots = ['Group0', 'Group1', 'Group2'].map(n => v.groups!.getChildByName(n));
        const top = slots[0] ? slots[0].position.y : 182;
        const hOf = (g: { rows: any[] }) => 36 + g.rows.length * ROW + PAD - 4;
        // One group: full width on top; two: side by side; three: two on top, one under them.
        const place: Array<{ slot: Node | null; g: typeof groups[0]; y: number }> = [];
        if (d.stack && slots[2]) {
            // Full-width cards one under the other: Group2 and copies of it.
            let y = top;
            groups.forEach((g, i) => {
                let slot = slots[2]!;
                if (i > 0) { slot = instantiate(slots[2]!); v.groups!.addChild(slot); }
                place.push({ slot, g, y });
                y -= hOf(g) + GAP;
            });
        } else if (groups.length === 1) place.push({ slot: slots[2], g: groups[0], y: top });
        else if (groups.length >= 2) {
            place.push({ slot: slots[0], g: groups[0], y: top }, { slot: slots[1], g: groups[1], y: top });
            if (groups[2]) place.push({ slot: slots[2], g: groups[2], y: top - Math.max(hOf(groups[0]), hOf(groups[1])) - GAP });
        }
        for (const s of slots) if (s) s.active = false;
        const stacked = !!d.stack;
        for (const p of place) {
            if (!p.slot) continue;
            p.slot.active = true;
            p.slot.setPosition(p.slot.position.x, p.y, 0);
            const t = PrefabUi.child(p.slot, 'Title', Label), n = PrefabUi.child(p.slot, 'Names', Label), val = PrefabUi.child(p.slot, 'Values', Label);
            if (t) t.string = p.g.title;
            if (n) {
                n.string = p.g.rows.map(r => r[0]).join('\n');
                // The longest name must stay left of the values: smaller font when needed (11 at least).
                const longest = Math.max(...p.g.rows.map(r => r[0].length)), vlen = Math.max(...p.g.rows.map(r => r[1].length));
                const room = PrefabUi.size(p.slot).width - 36 - vlen * 9 - 6;
                const fit = Math.floor(room / (longest * 0.55));
                if (fit < n.fontSize) n.fontSize = Math.max(11, fit);
            }
            if (val) val.string = p.g.rows.map(r => r[1]).join('\n');
            // side-by-side cards share the taller height
            const h = !stacked && place.length >= 2 && p.slot !== slots[2] ? Math.max(hOf(place[0].g), hOf(place[1].g)) : hOf(p.g);
            cardBg(p.slot, h);
        }
    }

    // Buttons.
    if (v.buttonBar) {
        const defs = d.action
            ? [{ text: d.action.text, color: COLORS.buttonAlt, w: 190, cb: () => { if (d.action!.close) v.close(); d.action!.onTap(); } }, { text: L('STR_CLOSE'), color: COLORS.button, w: 160, cb: () => v.close() }]
            : [{ text: L('STR_CLOSE'), color: COLORS.button, w: 160, cb: () => v.close() }];
        const gap = 40, total = defs.reduce((a, b) => a + b.w, 0) + gap * (defs.length - 1);
        let x = -total / 2;
        for (const b of defs) {
            const btn = templateButton(v.buttonBar, b.text, { width: b.w, color: b.color, onClick: b.cb });
            btn.node.setPosition(x + b.w / 2, 0, 0);
            x += b.w + gap;
        }
    }
    return v;
}
