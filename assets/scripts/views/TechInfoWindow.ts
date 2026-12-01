import { Node, Label, Sprite, SpriteFrame, UITransform, instantiate, BlockInputEvents } from 'cc';
import { Cost } from '../core/GameTypes';
import { G } from '../core/Globals';
import { L } from '../core/Loc';
import { TechInfoView } from './popups/TechInfoView';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { COLORS, ScrollList, costRow, hex } from './common/UIKit';

/** A requirement line: met (tick) or not (state text in red). */
export interface TechRequirement { name: string; met: boolean; state?: string; }
/** A big number of the effect card with its caption. */
export interface TechValue { value: string; caption: string; color?: string; }

export interface TechInfoData {
    title: string;
    where: string;
    status: { text: string; color: string };
    level: string;
    /** Level segments: total levels, levels done, levels the Research Lab allows now (null: no segments, endless). */
    segments: { total: number; done: number; cap: number } | null;
    progressText: string;
    progressNote?: string;
    requirements: TechRequirement[];
    /** Why it cannot be researched now (red), if any. */
    block?: string;
    icon: SpriteFrame | null;
    effectName: string;
    effectSub: string;
    values: TechValue[];
    note?: string;
    detailsHead?: string;
    details: string[];
    /** Cost of the next level (null: max level); costLabel goes in front of it. */
    cost: Cost | null;
    costLabel: string;
    /** Research button (none: Close only). */
    onResearch?: () => void;
}

const SEG_GAP = 4, PAD = 18, REQ_H = 28;

/**
 * Technology window (prefabs/popups/TechInfo), opened by the research tree: status and level badges, progression
 * segments, requirements with ticks, cost on the left; effect card (icon, big values) and details on the right.
 */
export function techInfoPopup(parent: Node, d: TechInfoData): TechInfoView {
    const v = PrefabUi.view('popups/TechInfo', parent, TechInfoView);
    const size = PrefabUi.size(v.node);
    const W = Math.min(size.width, G.main.W - 20), H = Math.min(size.height, G.main.H - 20);
    if (W !== size.width || H !== size.height) v.resize(W, H);
    v.setTitle(d.title);
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, () => v.close(), v);

    // Top line.
    if (v.statusText) v.statusText.string = d.status.text;
    const sb = v.statusBadge ? v.statusBadge.getComponent(Sprite) : null;
    if (sb) sb.color = hex(d.status.color);
    if (v.levelText) v.levelText.string = d.level;
    if (v.where) v.where.string = d.where.toUpperCase();

    // Progression: one segment per level (gold = done, dark = still to do, red tint = above the lab cap).
    if (v.progressTitle) v.progressTitle.string = L('STR_RI_PROGRESS');
    if (v.progressText) v.progressText.string = d.progressText;
    if (v.progress && v.segment) {
        const tpl = v.segment;
        tpl.active = false;
        const pw = PrefabUi.size(v.progress).width;
        const s = d.segments;
        if (s && s.total > 0) {
            const n = Math.min(s.total, 20);
            const sw = (pw - SEG_GAP * (n - 1)) / n, sh = PrefabUi.size(tpl).height;
            for (let i = 0; i < n; i++) {
                const seg = instantiate(tpl);
                v.progress.addChild(seg);
                seg.active = true;
                PrefabUi.setSize(seg, sw, sh);
                seg.setPosition(-pw / 2 + sw / 2 + i * (sw + SEG_GAP), 0, 0);
                const fill = seg.getChildByName('Fill');
                const level = Math.round((i + 1) * s.total / n);
                if (fill) {
                    PrefabUi.setSize(fill, sw - 4, sh - 4);
                    fill.active = level <= s.done || level > s.cap;   // empty: the segment's own lighter color shows
                    const fs = fill.getComponent(Sprite);
                    if (fs) fs.color = hex(level <= s.done ? '#e3b341' : '#5a2f3a');
                }
            }
        }
    }
    if (v.progressNote) {
        v.progressNote.string = d.progressNote || ''; v.progressNote.node.active = !!d.progressNote;
        v.progressNote.color = hex(d.segments ? '#ff9a8a' : '#f2c14e');   // lab cap (red) / endless level (gold)
    }

    // Requirements card: rows from the top edge, the frame follows.
    if (v.reqTitle) v.reqTitle.string = L('STR_RI_REQUIREMENTS');
    if (v.requirements && v.reqRow) {
        const tpl = v.reqRow;
        tpl.active = false;
        const reqs = d.requirements.length ? d.requirements : [{ name: L('STR_RI_NO_REQ'), met: true }];
        const y0 = tpl.position.y;
        reqs.forEach((r, i) => {
            const n = instantiate(tpl);
            v.requirements!.addChild(n);
            n.active = true;
            n.setPosition(0, y0 - i * REQ_H, 0);
            const name = PrefabUi.child(n, 'Name', Label), state = PrefabUi.child(n, 'State', Label);
            if (name) {
                name.string = r.name; name.color = hex(r.met ? '#ffffff' : '#ffd0c8');
                // Long names get a smaller font so they stay left of the tick / state.
                const room = PrefabUi.size(n).width - 34 - (r.met ? 0 : (r.state || '').length * 8);
                const fit = Math.floor(room / (r.name.length * 0.56));
                if (fit < name.fontSize) { name.fontSize = Math.max(11, fit); name.lineHeight = name.fontSize + 4; }
            }
            if (state) { state.string = r.met ? '' : (r.state || ''); state.node.active = !r.met; }
            const tick = n.getChildByName('Tick');
            if (tick) tick.active = r.met;
        });
        const h = -y0 + (reqs.length - 1) * REQ_H + PAD + 4 + 4;
        const bg = v.requirements.getChildByName('Bg');
        if (bg) {
            const k = bg.scale.x || 1, w = PrefabUi.size(v.requirements).width;
            PrefabUi.setSize(bg, w / k, h / k);
            bg.setPosition(0, -h / 2, 0);
        }
        if (v.block) {
            v.block.string = d.block || '';
            v.block.node.active = !!d.block;
            v.block.node.setPosition(v.block.node.position.x, v.requirements.position.y - h - 10, 0);
        }
    }

    // Cost.
    if (v.cost) {
        if (d.cost) costRow(v.cost, d.cost, 0, 0, { label: d.costLabel, size: 24, fontSize: 16, bold: true });
        else {
            const n = new Node('MaxLevel');
            v.cost.addChild(n);
            n.addComponent(UITransform).setAnchorPoint(0, 0.5);
            const l = n.addComponent(Label);
            l.string = L('STR_MAX_LEVEL'); l.fontSize = 17; l.lineHeight = 21; l.isBold = true; l.color = hex('#8fe07e');
        }
    }

    // Effect card.
    if (v.effectTitle) v.effectTitle.string = L('STR_RI_EFFECT');
    if (v.icon) v.icon.spriteFrame = d.icon;
    if (v.effectName) v.effectName.string = d.effectName;
    if (v.effectSub) {
        // Two lines at most (the values are under it).
        const sub = v.effectSub, per = Math.max(10, Math.floor(PrefabUi.size(sub.node).width / (sub.fontSize * 0.55)));
        sub.string = d.effectSub.length > per * 2 ? d.effectSub.slice(0, per * 2 - 3).replace(/\s+\S*$/, '') + '...' : d.effectSub;
    }
    if (v.values) {
        v.values.children.forEach((c, i) => {
            const val = d.values[i];
            c.active = !!val;
            if (!val) return;
            const vl = PrefabUi.child(c, 'Value', Label), cl = PrefabUi.child(c, 'Caption', Label);
            if (vl) { vl.string = val.value; vl.color = hex(val.color || '#8ff07e'); }
            if (cl) cl.string = val.caption;
        });
    }
    if (v.effectNote) { v.effectNote.string = d.note || ''; v.effectNote.node.active = !!d.note; }

    // Details card: head + text in a scroll list inside the frame.
    if (v.detailsTitle) v.detailsTitle.string = L('STR_RI_DETAILS');
    if (v.detailsArea && v.detailsBody) {
        const area = PrefabUi.size(v.detailsArea);
        const list = new ScrollList(v.detailsArea, 0, 0, area.width - PAD, area.height - PAD, false);
        const left = -(area.width - PAD * 2) / 2;
        let y = -PAD / 2;
        if (v.detailsHead) {
            v.detailsHead.node.active = !!d.detailsHead;
            if (d.detailsHead) {
                list.content.addChild(v.detailsHead.node);
                v.detailsHead.string = d.detailsHead;
                v.detailsHead.node.setPosition(left, y - 10, 0);
                y -= 28;
            }
        }
        const body = v.detailsBody;
        body.node.active = d.details.length > 0;
        list.content.addChild(body.node);
        body.string = d.details.join('\n');
        PrefabUi.setSize(body.node, area.width - PAD * 2, PrefabUi.size(body.node).height);
        body.node.setPosition(left, y, 0);
        list.setContentHeight(-y + (d.details.length ? PrefabUi.labelHeight(body) : 0) + PAD / 2);
    }

    // Buttons.
    if (v.buttonBar) {
        const defs = d.onResearch
            ? [{ text: L('STR_RESEARCH'), color: COLORS.buttonOk, cb: () => { v.close(); d.onResearch!(); } }, { text: L('STR_CLOSE'), color: COLORS.button, cb: () => v.close() }]
            : [{ text: L('STR_CLOSE'), color: COLORS.button, cb: () => v.close() }];
        const bw = 160, gap = 40, total = defs.length * bw + (defs.length - 1) * gap;
        defs.forEach((b, i) => {
            const btn = templateButton(v.buttonBar!, b.text, { width: bw, color: b.color, onClick: b.cb });
            btn.node.setPosition(-total / 2 + bw / 2 + i * (bw + gap), 0, 0);
        });
    }
    return v;
}
