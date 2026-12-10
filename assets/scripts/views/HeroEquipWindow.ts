import { Node, Label, Sprite, BlockInputEvents, instantiate, isValid } from 'cc';
import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { openPopup } from './common/PopupTemplate';
import { toast } from './common/Popups';
import { COLORS, ScrollList, hex, panel, sprite, text } from './common/UIKit';
import { CardArt } from './HeroRecruitScreen';
import { emptySlotPicture, itemFrame, itemPicture, itemRarityLabel, paintRarityBox, setPicture, setTargetName, slotName, uiFrame } from './ForgeWindow';
import { HeroEquipView } from './popups/HeroEquipView';

/** Where each slot box stands around the card (x, y from the card center): weapon, gloves, pendant left; armor, ring right. */
const SLOT_POS: { [slot: string]: [number, number] } = { weapon: [-152, 118], gloves: [-152, 8], pendant: [-152, -102], armor: [152, 118], ring: [152, 8] };

/**
 * Hero equipment (prefabs/popups/HeroEquip), like the user's reference picture. 6-star heroes on the left; the
 * selected hero's card with its 5 slots (tap a slot: pick a piece of that slot from the inventory, or take it off);
 * under it the effects of the pieces (they work when the hero is deployed in the matching tower, part 3); on the
 * right the set with the most pieces (n/5, its 3/5 and 5/5 bonuses) and the piece of every slot.
 */
export function heroEquipWindow(parent: Node, heroId: string | undefined, onClose: () => void): HeroEquipView {
    const rm = ResourceMgr.inst, eq = rm.equipment, hs = rm.heroes;
    const v = PrefabUi.view('popups/HeroEquip', parent, HeroEquipView);
    v.setTitle(L('STR_HE_TITLE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    const arts: CardArt[] = [];
    let big: CardArt | null = null;
    const close = () => { for (const a of arts) a.free(); if (big) big.free(); v.close(); onClose(); };
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, close);
    if (v.buttonBar) templateButton(v.buttonBar, L('STR_CLOSE'), { width: 170, onClick: close });
    const tpl = v.templates!;
    const set = (n: Node, name: string, s: string, color?: string) => { const l = PrefabUi.child(n, name, Label); if (l) { l.string = s; if (color) l.color = hex(color); } return l; };
    if (v.heroTitle) v.heroTitle.string = L('STR_HE_CHOOSE').toUpperCase();
    if (v.statsTitle) v.statsTitle.string = L('STR_HE_STATS').toUpperCase();
    if (v.setTitle2) v.setTitle2.string = L('STR_HE_ACTIVE_SET').toUpperCase();
    if (v.bonusTitle) v.bonusTitle.string = L('STR_FORGE_BONUS').toUpperCase();
    if (v.detailTitle) v.detailTitle.string = L('STR_HE_DETAILS').toUpperCase();
    const heroes = hs.sixStarHeroes();
    let selected = heroId && heroes.indexOf(heroId) >= 0 ? heroId : heroes[0];

    // Left: the 6-star heroes (small card, name, best set).
    const rows: { [id: string]: Node } = {};
    if (v.heroList) {
        const size = PrefabUi.size(v.heroList), rowT = tpl.getChildByName('HeroRow')!, rh = PrefabUi.size(rowT).height;
        const list = new ScrollList(v.heroList, 0, 0, size.width, size.height, false);
        heroes.forEach((id, i) => {
            const n = instantiate(rowT);
            list.content.addChild(n);
            n.active = true;
            n.setPosition(0, -rh / 2 - i * rh, 0);
            const art = n.getChildByName('Art');
            if (art) { const s = PrefabUi.size(art); const a = new CardArt(art, ConfigMgr.heroDef(id), s.width, s.height); a.stars = 6; a.setWanted(true); arts.push(a); }
            set(n, 'Name', ConfigMgr.heroDef(id).name);
            list.tap(n, () => { selected = id; render(); });
            rows[id] = n;
        });
        list.setContentHeight(Math.max(1, heroes.length) * rh + 4);
        if (!heroes.length) text(list.content, L('STR_DEPLOY_NONE'), 14, 0, -30, { bold: true, color: COLORS.textDim });
    }

    // Slot boxes around the card.
    const boxes: { [slot: string]: Node } = {};
    if (v.slots) {
        const sb = tpl.getChildByName('SlotBox')!;
        for (const slot of ConfigMgr.equipment.slots as string[]) {
            const n = instantiate(sb);
            v.slots.addChild(n);
            n.active = true;
            const p = SLOT_POS[slot] || [0, 0];
            n.setPosition(p[0], p[1], 0);
            set(n, 'Label', slotName(slot));
            n.on(Node.EventType.TOUCH_END, () => { if (selected) openPicker(slot); });
            boxes[slot] = n;
        }
    }

    // Picker of a slot: the pieces of that slot in the inventory (who wears them), Equip / Take off.
    const openPicker = (slot: string) => {
        const heroIdNow = selected!;
        const pieces = eq.piecesOf(slot).slice().sort((a, b) => (eq.wornBy(a.uid) ? 1 : 0) - (eq.wornBy(b.uid) ? 1 : 0));
        const W = Math.min(600, G.main.W - 60), rowH = 50;
        const H = Math.min(G.main.H - 40, 200 + Math.max(1, pieces.length) * rowH);
        const current = eq.worn(heroIdNow)[slot];
        const p = openPopup(v.node, {
            title: L('STR_HE_PICK', { slot: slotName(slot) }), width: W, height: H,
            body: pieces.length ? L('STR_HE_PICK_BODY') : L('STR_HE_PICK_NONE'),
            buttons: (current ? [{ text: L('STR_HE_TAKE_OFF'), color: COLORS.button, onClick: () => { eq.unequip(heroIdNow, slot); render(); } }] : [] as any[])
                .concat([{ text: L('STR_CLOSE') }]),
        });
        const list = new ScrollList(p.content, 0, -16, W - 60, H - 200, false);
        pieces.forEach((it, i) => {
            const d = ConfigMgr.equipItem(it.id), s = ConfigMgr.equipSet(d.set), who = eq.wornBy(it.uid), mine = who === heroIdNow;
            const y = -rowH / 2 - i * rowH, w = W - 70;
            panel(list.content, 0, y, w, rowH - 6, i % 2 ? '#1b1f3f' : '#232858', null, 220);
            const f = itemFrame(it.id);
            if (f) sprite(list.content, f, 36, 36, -w / 2 + 26, y);
            const rl = itemRarityLabel(eq.itemRarity(it));
            text(list.content, d.name + '  (' + rl.name + ')', 15, -w / 2 + 52, y + 8, { ax: 0, bold: true, color: mine ? COLORS.accent : rl.color });
            text(list.content, setTargetName(s.target) + ' – ' + s.name + (who ? '  ·  ' + L('STR_HE_WORN_BY', { name: ConfigMgr.heroDef(who).name }) : ''), 12, -w / 2 + 52, y - 11, { ax: 0, bold: true, color: who ? COLORS.textDim : COLORS.good });
            if (!mine) {
                const btn = templateButton(list.content, L('STR_HE_EQUIP'), {
                    width: 110, height: 34, fontSize: 15, color: COLORS.buttonOk, name: 'Equip_' + it.uid,
                    onClick: () => {
                        const err = eq.equip(heroIdNow, it.uid);
                        if (err) { toast(parent, err); return; }
                        G.main.playSfx('upgrade');
                        p.close();
                        render();
                    },
                });
                btn.node.setPosition(w / 2 - 64, y, 0);
            }
        });
        list.setContentHeight(Math.max(1, pieces.length) * rowH + 6);
    };

    const render = () => {
        for (const id in rows) {
            const n = rows[id], sel = n.getChildByName('Selected');
            if (sel) sel.active = id === selected;
            const best = eq.setCounts(id)[0];
            set(n, 'Set', best ? ConfigMgr.equipSet(best.set).name + ' ' + best.count + '/5' : L('STR_HE_NO_SET'), best && best.count >= 3 ? '#8ff07e' : '#c9cfe6');
        }
        if (!selected) {
            if (v.heroName) v.heroName.string = L('STR_DEPLOY_NONE');
            if (v.slots) v.slots.active = false;
            return;
        }
        const def = ConfigMgr.heroDef(selected);
        if (v.heroName) v.heroName.string = def.name + '  ★★★★★★';
        if (v.art) {
            if (big) big.free();
            v.art.destroyAllChildren();
            const s = PrefabUi.size(v.art);
            big = new CardArt(v.art, def, s.width, s.height);
            big.stars = 6;
            big.setWanted(true);
        }
        const worn = eq.worn(selected);
        for (const slot in boxes) {
            const it = worn[slot];
            // An empty slot shows its default picture (no "+").
            if (it) itemPicture(boxes[slot].getChildByName('Icon'), it.id);
            else emptySlotPicture(boxes[slot].getChildByName('Icon'), slot);
            paintRarityBox(boxes[slot], it ? eq.itemRarity(it) : '');
            const e = boxes[slot].getChildByName('Empty'); if (e) e.active = false;
        }
        // Effects of the pieces worn (they work in the matching tower when the hero is deployed: part 3).
        const lines = (ConfigMgr.equipment.slots as string[]).filter(k => worn[k]).map(k => '• ' + eq.itemText(worn[k]!));
        if (v.statsLeft) v.statsLeft.string = lines.slice(0, 3).join('\n') || L('STR_HE_NOTHING');
        if (v.statsRight) v.statsRight.string = lines.slice(3).join('\n');
        // Right: the set with the most pieces.
        const counts = eq.setCounts(selected), best = counts[0];
        const s = best ? ConfigMgr.equipSet(best.set) : null;
        if (v.setName) { v.setName.string = s ? s.name + ' (' + setTargetName(s.target) + ')' : L('STR_HE_NO_SET'); v.setName.color = hex(s ? s.color : '#c9cfe6'); }
        if (v.setCount) { v.setCount.string = best ? L('STR_HE_ACTIVE_N', { n: best.count }) : ''; v.setCount.color = hex(best && best.count >= 3 ? '#8ff07e' : '#c9cfe6'); }
        if (v.miniSlots) {
            v.miniSlots.destroyAllChildren();
            if (s) {
                const ms = tpl.getChildByName('MiniSlot')!, mw = PrefabUi.size(ms).width;
                (s.items as string[]).forEach((id, i) => {
                    const n = instantiate(ms);
                    v.miniSlots!.addChild(n);
                    n.active = true;
                    n.setPosition((i - 2) * (mw + 8), 0, 0);
                    itemPicture(n.getChildByName('Icon'), id);
                    const has = (Object.keys(worn) as string[]).some(k => worn[k] && worn[k]!.id === id);
                    const ck = n.getChildByName('Check'); if (ck) ck.active = has;
                    // Pieces of the set the hero does not wear: grey.
                    const ic = n.getChildByName('Icon'), sp = ic ? ic.getComponent(Sprite) : null;
                    if (!has && sp) sp.color = hex('#5a5f78');
                });
            }
        }
        if (v.bonus) {
            v.bonus.string = s ? (best!.count >= 3 ? '✔ ' : '○ ') + '3/5 ' + s.bonus3.name + ': ' + s.bonus3.text + '\n' + (best!.count >= 5 ? '✔ ' : '○ ') + '5/5 ' + s.bonus5.name + ': ' + s.bonus5.text : L('STR_HE_SET_HINT');
            v.bonus.color = hex(best && best.count >= 3 ? '#c8ffbe' : '#e6e9f5');
        }
        if (v.otherSets) v.otherSets.string = counts.length > 1 ? L('STR_HE_OTHER_SETS', { list: counts.slice(1).map(c => ConfigMgr.equipSet(c.set).name + ' ' + c.count + '/5').join(', ') }) : '';
        if (v.details) {
            v.details.destroyAllChildren();
            const dr = tpl.getChildByName('DetailRow')!, dh = PrefabUi.size(dr).height;
            (ConfigMgr.equipment.slots as string[]).forEach((k, i) => {
                const n = instantiate(dr);
                v.details!.addChild(n);
                n.active = true;
                n.setPosition(0, -dh / 2 - i * (dh + 1), 0);
                const it = worn[k];
                if (it) itemPicture(n.getChildByName('Icon'), it.id); else emptySlotPicture(n.getChildByName('Icon'), k);
                set(n, 'Slot', slotName(k));
                set(n, 'Piece', it ? ConfigMgr.equipItem(it.id).name : '-', it ? '#c8ffbe' : '#9aa0b8');
            });
        }
    };
    render();
    // Animate the big card while the window is open.
    const tick = () => { if (!isValid(v.node)) return; if (big) big.update(0.05); G.main.after(0.05, tick); };
    tick();
    return v;
}
