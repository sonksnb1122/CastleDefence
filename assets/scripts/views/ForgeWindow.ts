import { Node, Label, Sprite, SpriteFrame, BlockInputEvents, instantiate, Color } from 'cc';
import { L } from '../core/Loc';
import { Assets } from '../core/Assets';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { toast } from './common/Popups';
import { COLORS, hex, mk, panel, resIcon, sprite, text } from './common/UIKit';
import { openPopup } from './common/PopupTemplate';
import { towerName } from './SkillCards';
import { ForgeView } from './popups/ForgeView';

const GREEN = '#8ff07e', RED = '#ff6b6b';

/**
 * Size of a gem picture in its cell (share of the cell): the rarity frames (v209, the user's art) have a wide border,
 * the gem stays inside their inner panel.
 */
export const GEM_IN_CELL = 0.62;

/** Picture of a building.json uiIcons entry (equip_<slot>, gem_raw). */
export function uiFrame(name: string): SpriteFrame | null {
    const c = ConfigMgr.uiIcon(name);
    return c ? Assets.frames(c.path, c.size, c.size)[0] || null : null;
}

/** Sets a sprite's picture and tint (null picture: hidden). */
export function setPicture(n: Node | null, frame: SpriteFrame | null, tint?: string) {
    const sp = n ? n.getComponent(Sprite) : null;
    if (!sp) return;
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    sp.spriteFrame = frame;
    if (tint) sp.color = hex(tint);
    n!.active = !!frame;
}

/** "Crossbow" / "Production": who a set is for. */
export function setTargetName(target: string): string { return target === 'production' ? L('STR_EQ_PRODUCTION') : towerName(target); }

/** Slot name in the current language (Weapon, Armor, Gloves, Ring, Pendant). */
export function slotName(slot: string): string { return L('STR_EQ_' + slot.toUpperCase()); }

/**
 * A box with Frame / Fill / Icon children (equipment cells) painted in a rarity's colors: Fill = the rarity
 * gradient background, Frame = the rarity gradient frame, drawn above the picture (as the gem cells).
 * rarity '': the box as it was made (an empty slot).
 */
export function paintRarityBox(n: Node | null, rarity: string) {
    if (!n) return;
    const fill = n.getChildByName('Fill'), frame = n.getChildByName('Frame'), icon = n.getChildByName('Icon');
    if (!fill || !frame) return;
    const fsp = frame.getComponent(Sprite), lsp = fill.getComponent(Sprite);
    if (!fsp || !lsp) return;
    const o: any = n as any;
    if (!o.__plain) o.__plain = { frame: fsp.spriteFrame, fill: lsp.spriteFrame, frameColor: new Color(fsp.color.r, fsp.color.g, fsp.color.b, fsp.color.a), fillColor: new Color(lsp.color.r, lsp.color.g, lsp.color.b, lsp.color.a), fillSize: PrefabUi.size(fill) };
    if (!rarity) {
        fsp.spriteFrame = o.__plain.frame; fsp.color = o.__plain.frameColor; lsp.spriteFrame = o.__plain.fill; lsp.color = o.__plain.fillColor;
        PrefabUi.setSize(fill, o.__plain.fillSize.width, o.__plain.fillSize.height);
        return;
    }
    const fs = PrefabUi.size(frame);
    PrefabUi.setSize(fill, fs.width, fs.height);
    setPicture(fill, uiFrame('gem_bg_' + rarity), '#ffffff');
    setPicture(frame, uiFrame('gem_frame_' + rarity), '#ffffff');
    if (icon && n.children.indexOf(frame) < n.children.indexOf(icon)) frame.setSiblingIndex(n.children.indexOf(icon));
}

/**
 * The two bonus lines of a set. `lv`: rule H levels of the pieces worn (EquipmentService.setLevels / heroSetInfo),
 * or null (no hero: plain lines). ✔ = active (with its level), ○ = not active ("needs better rarity" when there
 * are enough pieces but not the rarity).
 */
export function setBonusLines(s: any, lv: { pieces: number; b3: number; b5: number } | null): string {
    const line = (need: number, level: number, b: any) => {
        if (!lv) return need + '/5 ' + b.name + ': ' + b.text;
        if (level > 0) return '✔ ' + need + '/5 ' + b.name + ' (' + L('STR_SET_LEVEL', { n: level }) + '): ' + b.text;
        return '○ ' + need + '/5 ' + b.name + (lv.pieces >= need ? ' (' + L('STR_SET_NO_RARITY') + ')' : '') + ': ' + b.text;
    };
    return line(3, lv ? lv.b3 : 0, s.bonus3) + '\n' + line(5, lv ? lv.b5 : 0, s.bonus5);
}

/** Rarity name and color of an equipment piece. */
export function itemRarityLabel(rarity: string): { name: string; color: string } {
    const r = (ConfigMgr.equipment.gemRarities as any[]).find(x => x.id === rarity);
    return { name: L('STR_RARITY_' + rarity.toUpperCase()), color: r ? r.color : '#ffffff' };
}

/** Picture of an equipment piece (equipment.json items[].icon, the user's art, v209; its slot picture without one). */
export function itemFrame(itemId: string): SpriteFrame | null {
    const it = ConfigMgr.equipItem(itemId);
    if (!it) return null;
    if (it.icon) { const f = Assets.frames(it.icon, ConfigMgr.uiIconSize(), ConfigMgr.uiIconSize())[0]; if (f) return f; }
    return uiFrame('equip_' + it.slot);
}

/** Shows an equipment piece's picture ('' or an unknown id: hidden). */
export function itemPicture(n: Node | null, itemId: string) {
    setPicture(n, itemFrame(itemId), '#ffffff');
}

/** A slot's picture when nothing is worn there (the user's empty-slot art). */
export function emptySlotPicture(n: Node | null, slot: string) {
    setPicture(n, uiFrame('equip_' + slot), '#ffffff');
}

/**
 * Equipment crafting (prefabs/popups/Forge), like the user's reference picture. Slot tabs on the left, the sets in
 * the middle (chips grouped by tower, the set name with ◀ ▶, its 5 pieces), the selected piece on the right: effect,
 * set bonuses (3/5 and 5/5 pieces), Raw Gemstones and resources (have / need) and Craft. The slot tab and the
 * piece in the list stay in sync. Equipping and the effects in combat come in the next parts.
 */
export function forgeWindow(parent: Node): ForgeView {
    const rm = ResourceMgr.inst, eq = rm.equipment;
    const cfg = ConfigMgr.equipment;
    const slots: string[] = cfg.slots, sets: any[] = cfg.sets;
    const v = PrefabUi.view('popups/Forge', parent, ForgeView);
    v.setTitle(L('STR_FORGE_TITLE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    const close = () => v.close();
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, close);
    if (v.buttonBar) templateButton(v.buttonBar, L('STR_CLOSE'), { width: 170, onClick: close });
    const tpl = v.templates!;
    const T = (l: Label | null, id: string, upper = true) => { if (l) l.string = upper ? L(id).toUpperCase() : L(id); };
    T(v.slotTitle, 'STR_FORGE_SLOTS'); T(v.chooseTitle, 'STR_FORGE_CHOOSE'); T(v.effectTitle, 'STR_FORGE_EFFECT');
    T(v.matTitle, 'STR_FORGE_MATS');
    let setIdx = 0, slotIdx = 0;
    // Raw Gemstones chosen by the player for the selected item (kind -> rarity -> count); no auto fill.
    let picks: { [kind: string]: { [rarity: string]: number } } = {}, picksFor = '';
    const picked = (k: string) => { const p = picks[k] || {}; let n = 0; for (const r in p) n += p[r]; return n; };
    // Chances of the crafted piece's rarity (share of each rarity among the chosen gems), above the materials.
    const chanceLbl = v.matTitle ? text(v.matTitle.node.parent, '', 12, v.matTitle.node.position.x, v.matTitle.node.position.y + 22, { ax: v.matTitle.horizontalAlign === 0 ? 0 : 0.5, bold: true, color: '#ffd76a' }) : null;
    const set = (n: Node, name: string, s: string, color?: string) => { const l = PrefabUi.child(n, name, Label); if (l) { l.string = s; if (color) l.color = hex(color); } return l; };
    const tap = (n: Node | null, fn: () => void) => { if (n) n.on(Node.EventType.TOUCH_END, fn); };

    // Slot tabs.
    const tabs: Node[] = [];
    if (v.slotTabs) {
        const t = tpl.getChildByName('SlotTab')!, th = PrefabUi.size(t).height;
        slots.forEach((s, i) => {
            const n = instantiate(t);
            v.slotTabs!.addChild(n);
            n.active = true;
            n.setPosition(0, -th / 2 - i * (th + 6), 0);
            setPicture(n.getChildByName('Icon'), uiFrame('equip_' + s), '#ffffff');
            set(n, 'Label', slotName(s));
            tap(n, () => { slotIdx = i; render(); });
            tabs.push(n);
        });
    }
    // Set chips, grouped by tower (A / B), the production set last.
    const chips: Node[] = [];
    if (v.chips) {
        const c = tpl.getChildByName('Chip')!, gl = tpl.getChildByName('GroupLabel')!;
        const groups: string[] = [];
        for (const s of sets) if (groups.indexOf(s.target) < 0) groups.push(s.target);
        const cw = PrefabUi.size(c).width, gap = 3, ggap = 8;
        const widths = groups.map(g => sets.filter(s => s.target === g).length * (cw + gap) - gap);
        let x = -(widths.reduce((a, b) => a + b, 0) + ggap * (groups.length - 1)) / 2;
        groups.forEach((g, gi) => {
            const lab = instantiate(gl);
            v.chips!.addChild(lab);
            lab.active = true;
            lab.setPosition(x + widths[gi] / 2, 18, 0);
            const ll = lab.getComponent(Label); if (ll) ll.string = setTargetName(g);
            sets.filter(s => s.target === g).forEach((s, k) => {
                const n = instantiate(c);
                v.chips!.addChild(n);
                n.active = true;
                n.setPosition(x + cw / 2 + k * (cw + gap), -8, 0);
                setPicture(n.getChildByName('Icon'), uiFrame('gem_raw'), s.color);
                set(n, 'Letter', g === 'production' ? '' : String.fromCharCode(65 + k));
                const idx = sets.indexOf(s);
                tap(n, () => { setIdx = idx; render(); });
                chips[idx] = n;
            });
            x += widths[gi] + ggap;
        });
    }
    tap(v.prevSet, () => { setIdx = (setIdx + sets.length - 1) % sets.length; render(); });
    tap(v.nextSet, () => { setIdx = (setIdx + 1) % sets.length; render(); });

    // The 5 pieces of the set.
    const rows: Node[] = [];
    if (v.items) {
        const r = tpl.getChildByName('ItemRow')!, rh = PrefabUi.size(r).height;
        slots.forEach((s, i) => {
            const n = instantiate(r);
            v.items!.addChild(n);
            n.active = true;
            n.setPosition(0, -rh / 2 - i * rh, 0);
            tap(n, () => { slotIdx = i; render(); });
            rows.push(n);
        });
    }

    const render = () => {
        const s = sets[setIdx], slot = slots[slotIdx], itemId = s.items[slotIdx], it = ConfigMgr.equipItem(itemId);
        tabs.forEach((n, i) => { const sel = n.getChildByName('Selected'); if (sel) sel.active = i === slotIdx; });
        chips.forEach((n, i) => { const f = n.getChildByName('Frame'); if (f) { const sp = f.getComponent(Sprite); if (sp) sp.color = hex(i === setIdx ? '#ffffff' : '#7d6a3a'); } });
        if (v.setName) v.setName.string = setTargetName(s.target) + ' – ' + s.name;
        rows.forEach((n, i) => {
            const id = s.items[i], x = ConfigMgr.equipItem(id);
            const sel = n.getChildByName('Selected'); if (sel) sel.active = i === slotIdx;
            const ib = n.getChildByName('IconBox');
            itemPicture(ib ? ib.getChildByName('Icon') : null, id);
            set(n, 'Name', x.name);
            set(n, 'Sub', slotName(x.slot) + ' – ' + s.name);
            const own = eq.owned(id).length;
            set(n, 'Owned', own > 0 ? 'x' + own : '', GREEN);
        });
        // Details.
        if (v.detail) {
            const ib = v.detail.getChildByName('IconBox');
            itemPicture(ib ? ib.getChildByName('Icon') : null, itemId);
        }
        if (v.itemName) v.itemName.string = it.name;
        if (v.itemTag) { v.itemTag.string = setTargetName(s.target) + ' · ' + slotName(slot); v.itemTag.color = hex(s.color); }
        if (v.itemSet) v.itemSet.string = L('STR_FORGE_SET', { name: s.name });
        if (v.owned) v.owned.string = L('STR_FORGE_OWNED', { n: eq.owned(itemId).length });
        // Effect with the range of every value (Common-Legendary): the crafted rarity picks one.
        if (v.effect) {
            v.effect.string = eq.itemRangeText(it.id);
            // A long effect (3 lines with the ranges) gets a smaller font so it stays above the set bonus title.
            const fx = v.effect as any;
            if (!fx._size0) { fx._size0 = v.effect.fontSize; fx._line0 = v.effect.lineHeight; }
            const long = v.effect.string.length > 88;
            v.effect.fontSize = long ? Math.min(fx._size0, 12) : fx._size0;
            v.effect.lineHeight = long ? Math.min(fx._line0, 14) : fx._line0;
        }
        if (v.bonusTitle) v.bonusTitle.string = L('STR_FORGE_BONUS').toUpperCase();
        if (v.bonus) {
            v.bonus.string = setBonusLines(s, null) + '\n' + L('STR_SET_RULE_H');
            // Long bonus texts: smaller font so they stay above the materials (about 9 lines of 14 px).
            const chars = v.bonus.string.length, perLine = 48;
            v.bonus.fontSize = chars > perLine * 9 ? 10 : 11;
            v.bonus.lineHeight = chars > perLine * 9 ? 13 : 14;
        }
        // Materials: Raw Gemstones (tiles: chosen / needed; tap = choose them), then material and gold.
        if (picksFor !== itemId) { picks = {}; picksFor = itemId; }
        const parts = eq.costParts(itemId);
        if (chanceLbl) {
            const ch = eq.rarityChances(picks);
            chanceLbl.string = ch.length ? L('STR_FORGE_CHANCES', { list: ch.map(c => itemRarityLabel(c.rarity).name + ' ' + Math.round(c.pct) + '%').join(' · ') }) : L('STR_FORGE_PICK_HINT');
        }
        if (v.gems) {
            v.gems.destroyAllChildren();
            const g = tpl.getChildByName('GemTile')!, gw = PrefabUi.size(g).width, gems = parts.filter(p => eq.isGem(p.key));
            const step = Math.min(gw + 4, PrefabUi.size(v.gems).width / Math.max(1, gems.length));
            gems.forEach((p, i) => {
                const n = instantiate(g);
                v.gems!.addChild(n);
                n.active = true;
                n.setPosition((i - (gems.length - 1) / 2) * step, 0, 0);
                setPicture(n.getChildByName('Icon'), uiFrame('gem_' + p.key), '#ffffff');
                const nm = set(n, 'Name', L('STR_GEM_' + p.key.toUpperCase()));
                // Long names (Vietnamese "Thạch anh tím") get a smaller font to stay in the tile.
                if (nm) nm.fontSize = Math.min(9, Math.max(7, Math.floor(gw / (nm.string.length * 0.6))));
                const pk = picked(p.key);
                set(n, 'Amount', pk + '/' + p.need, pk >= p.need ? GREEN : p.have >= p.need ? '#ffd76a' : RED);
                n.on(Node.EventType.TOUCH_END, () => openGemPicker(p.key, p.need));
            });
        }
        if (v.resRow) {
            v.resRow.destroyAllChildren();
            const res = parts.filter(p => !eq.isGem(p.key)), w = PrefabUi.size(v.resRow).width;
            res.forEach((p, i) => {
                const x0 = -w / 2 + i * (w / res.length) + 6;
                resIcon(v.resRow!, p.key, 22, x0 + 11, 0);
                text(v.resRow!, p.have.toLocaleString('en-US') + ' / ' + p.need.toLocaleString('en-US'), 14, x0 + 28, 0, { ax: 0, bold: true, color: p.have >= p.need ? GREEN : RED });
            });
        }
        if (v.craftBar) {
            v.craftBar.destroyAllChildren();
            const ok = eq.canCraft(itemId) && rm.isPreparation && !eq.picksBlock(itemId, picks);
            const size = PrefabUi.size(v.craftBar);
            templateButton(v.craftBar, L('STR_FORGE_CRAFT'), {
                width: size.width, height: size.height, fontSize: 20, color: ok ? COLORS.buttonOk : COLORS.textDim, name: 'CraftButton',
                onClick: () => {
                    const err = eq.craft(itemId, picks);
                    if (err) { toast(parent, err); return; }
                    G.main.playSfx('upgrade');
                    const rl = itemRarityLabel(eq.itemRarity(eq.lastCrafted!));
                    toast(parent, L('STR_FORGE_CRAFTED_RARITY', { name: it.name, rarity: rl.name }), true);
                    picks = {};
                    render();
                },
            });
        }
    };
    /**
     * Mini storage of one gem kind: its raw gems by rarity (cells with what is left); tap one to add it to the
     * crafting, tap a chosen gem below to take it back. Nothing is chosen by itself.
     */
    const openGemPicker = (kind: string, need: number) => {
        if (!picks[kind]) picks[kind] = {};
        const p = openPopup(v.node, {
            title: L('STR_FORGE_PICK_TITLE', { gem: L('STR_GEM_' + kind.toUpperCase()) }), width: 600, height: 420,
            body: L('STR_FORGE_PICK_BODY', { n: need }),
            buttons: [
                { text: L('STR_FORGE_PICK_CLEAR'), color: COLORS.button, keepOpen: true, onClick: () => { picks[kind] = {}; draw(); render(); } },
                { text: L('STR_FORGE_PICK_DONE'), color: COLORS.buttonOk },
            ],
        });
        // UI nodes (mk: layer UI_2D + UITransform): a bare new Node() breaks the UI rendering and the touches.
        const box = mk('GemPicker', p.content);
        const cell = (parent: Node, rarity: string, size: number, x: number, y: number, count: string, fn: () => void, dim = false) => {
            const n = mk('Gem_' + rarity, parent, x, y, size, size);
            sprite(n, uiFrame('gem_bg_' + rarity), size, size);
            const g = sprite(n, uiFrame('gem_' + kind), size * GEM_IN_CELL, size * GEM_IN_CELL);
            sprite(n, uiFrame('gem_frame_' + rarity), size, size);
            if (dim) g.color = hex('#55596b');
            if (count) text(n, count, size > 56 ? 16 : 13, size / 2 - 4, -size / 2 + 10, { ax: 1, bold: true, color: '#ffffff' });
            n.on(Node.EventType.TOUCH_END, fn);
            return n;
        };
        const draw = () => {
            box.destroyAllChildren();
            const mine = picks[kind], rs = eq.rarities;
            // Top: what is in the storage (left = owned - chosen).
            rs.forEach((r, i) => {
                const left = eq.gemAt(kind, r) - (mine[r] || 0);
                cell(box, r, 66, (i - 2) * 82, -36, String(left), () => {
                    if (left <= 0 || picked(kind) >= need) return;
                    mine[r] = (mine[r] || 0) + 1;
                    draw(); render();
                }, left <= 0);
            });
            text(box, L('STR_FORGE_PICK_CHOSEN', { n: picked(kind), need }), 15, 0, -84, { bold: true, color: picked(kind) >= need ? GREEN : '#ffd76a' });
            // Bottom: the chosen gems, best first; empty slots.
            const chosen: string[] = [];
            for (const r of rs.slice().reverse()) for (let k = 0; k < (mine[r] || 0); k++) chosen.push(r);
            const step = Math.min(56, 520 / Math.max(1, need));
            for (let i = 0; i < need; i++) {
                const x = (i - (need - 1) / 2) * step;
                if (i < chosen.length) {
                    const r = chosen[i];
                    cell(box, r, step - 6, x, -122, '', () => { mine[r]--; if (!mine[r]) delete mine[r]; draw(); render(); });
                } else panel(box, x, -122, step - 6, step - 6, '#1b1f3f', '#5d6699', 230);
            }
        };
        draw();
    };

    render();
    return v;
}
