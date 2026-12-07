import { Node, Label, Sprite, BlockInputEvents, instantiate } from 'cc';
import { L } from '../core/Loc';
import { Assets } from '../core/Assets';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { BuffEntry } from '../core/GameTypes';
import { ResourceMgr } from '../core/ResourceMgr';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { toast } from './common/Popups';
import { COLORS, hex, resIcon, text } from './common/UIKit';
import { towerName } from './SkillCards';
import { CardArt } from './HeroRecruitScreen';
import { HeroPromoteView } from './popups/HeroPromoteView';
import { HeroUpgradedView } from './popups/HeroUpgradedView';

const GOLD = '#f2c14e', GREEN = '#8ff07e', RED = '#ff6b6b';

/** "Tower damage (Crossbow)" + value text of a buff. */
function buffName(b: BuffEntry): string {
    const i = ConfigMgr.buffInfo(b.key);
    return i.name + (b.towerId ? ' (' + towerName(b.towerId) + ')' : '');
}
function buffValue(b: BuffEntry, v = b.value): string { return '+' + v + ConfigMgr.buffInfo(b.key).unit; }

/** Names of the equipment slots in the current language ("Weapon, Armor, ..."). */
export function equipmentSlotNames(): string[] {
    return ((ConfigMgr.heroes.sixStar && ConfigMgr.heroes.sixStar.equipmentSlots) || []).map((k: string) => L('STR_EQ_' + k.toUpperCase()));
}

/** Stars as text: gold stars, the 6th one purple. */
function starText(n: number): string { return '★'.repeat(n); }

/** Name / value rows of a buff box (prefab node "Rows" of the 5 Stars / 6 Stars boxes). */
function fillRows(box: Node | null, rows: Array<[string, string, string]>) {
    const holder = box ? box.getChildByName('Rows') : null;
    if (!holder) return;
    const w = PrefabUi.size(holder).width;
    const gap = rows.length > 5 ? 14 : 17, size = rows.length > 5 ? 12 : 13;
    rows.forEach(([name, value, color], i) => {
        const y = -9 - i * gap;
        const n = text(holder, name, size, -w / 2, y, { ax: 0, bold: true, color: '#e6e9f5' });
        text(holder, value, size + 1, w / 2, y, { ax: 1, bold: true, color });
        // Long names get a smaller font so they do not run into the value.
        const room = w - value.length * (size + 1) * 0.6 - 8, est = name.length * size * 0.55;
        if (est > room) n.fontSize = Math.max(9, Math.floor(size * room / est));
    });
}

/** Card of the hero on the left of both windows. */
function card(holder: Node | null, heroId: string, stars: number): CardArt | null {
    if (!holder) return null;
    const s = PrefabUi.size(holder);
    const art = new CardArt(holder, ConfigMgr.heroDef(heroId), s.width, s.height);
    art.stars = stars;
    art.setWanted(true);
    return art;
}

/**
 * Promotion 5 -> 6 stars (prefabs/popups/HeroPromote): the card, the buffs now and after (each one +20-30%, plus a
 * new random buff), what 6 stars unlock (class formation, equipment slots, deployment), the materials (Crystal of
 * Life, Energy Core, Soul Fragment: have / need), the gold cost and Upgrade. `onUpgraded` gets the result.
 */
export function heroPromoteWindow(parent: Node, heroId: string, onUpgraded: (res: { before: BuffEntry[]; after: BuffEntry[]; added: BuffEntry }) => void): { view: HeroPromoteView; art: CardArt | null } {
    const rm = ResourceMgr.inst, hs = rm.heroes;
    const v = PrefabUi.view('popups/HeroPromote', parent, HeroPromoteView);
    v.setTitle(L('STR_HP_TITLE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    const art = card(v.art, heroId, 6);
    const close = () => { if (art) art.free(); v.close(); };
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, close);

    if (v.starsLine) v.starsLine.string = '5★ → 6★';
    const [lo, hi] = hs.buffBoost;
    if (v.note) v.note.string = L('STR_HP_NOTE', { lo, hi });
    if (v.heading) v.heading.string = L('STR_HP_HEADING').toUpperCase();
    if (v.subheading) v.subheading.string = L('STR_HP_SUB');

    // 5 Stars / 6 Stars boxes: the rolled buffs now, and the range they get (+ the new random buff).
    const rolls = rm.data.heroRolls[heroId] || [];
    for (const [box, n] of [[v.fromBox, 5], [v.toBox, 6]] as Array<[Node | null, number]>) {
        if (!box) continue;
        const t = PrefabUi.child(box, 'Title', Label); if (t) t.string = L('STR_HP_STARS', { n });
        const st = PrefabUi.child(box, 'Stars', Label); if (st) { st.string = starText(n); if (n === 6) st.color = hex('#e7a8ff'); }
    }
    const r1 = (x: number) => Math.round(x * 10) / 10;
    fillRows(v.fromBox, rolls.map(b => [buffName(b), buffValue(b), GREEN] as [string, string, string]));
    fillRows(v.toBox, rolls.map(b => [buffName(b), '+' + r1(b.value * (1 + lo / 100)) + '~' + r1(b.value * (1 + hi / 100)) + ConfigMgr.buffInfo(b.key).unit, GREEN] as [string, string, string])
        .concat([[L('STR_HP_NEW_RANDOM'), '?', '#e7a8ff']]));

    if (v.unlocksTitle) v.unlocksTitle.string = L('STR_HP_UNLOCKS').toUpperCase();
    if (v.unlocks) v.unlocks.string = L('STR_HP_UNLOCK_LIST', { slots: equipmentSlotNames().join(', ') });
    if (v.materialsTitle) v.materialsTitle.string = L('STR_HP_MATERIALS').toUpperCase();

    // Materials: have / need (green when there is enough), and the gold cost.
    const cost = hs.promote6Cost();
    if (v.materials) {
        for (const [n, k] of [['Crystal', 'crystal'], ['Core', 'core'], ['Soul', 'soul']]) {
            const m = v.materials.getChildByName(n);
            if (!m) continue;
            const icon = m.getChildByName('Icon');
            if (icon) resIcon(icon, k, 40);
            const nm = PrefabUi.child(m, 'Name', Label); if (nm) nm.string = L('STR_RES_' + k.toUpperCase());
            const have = Math.floor(rm.get(k)), need = cost[k] || 0;
            const am = PrefabUi.child(m, 'Amount', Label);
            if (am) { am.string = have.toLocaleString('en-US') + ' / ' + need.toLocaleString('en-US'); am.color = hex(have >= need ? GREEN : RED); }
        }
    }
    if (v.costCard) {
        const icon = v.costCard.getChildByName('Icon');
        if (icon) resIcon(icon, 'gold', 26);
        const lb = PrefabUi.child(v.costCard, 'Label', Label); if (lb) lb.string = L('STR_HP_COST');
    }
    if (v.costAmount) {
        v.costAmount.string = (cost.gold || 0).toLocaleString('en-US');
        v.costAmount.color = hex(rm.get('gold') >= (cost.gold || 0) ? '#ffffff' : RED);
    }

    // Upgrade: grey with the reason when the hero cannot go to 6 stars now.
    const why = hs.promote6Block(heroId) || (!rm.isPreparation ? L('STR_NO_PROMOTE_IN_COMBAT') : null) || (!rm.canAfford(cost) ? L('STR_NOT_ENOUGH') : null);
    if (v.buttonBar) {
        const s = PrefabUi.size(v.buttonBar);
        templateButton(v.buttonBar, L('STR_UPGRADE'), {
            width: s.width, height: s.height, fontSize: 22, color: why ? COLORS.textDim : COLORS.buttonOk, name: 'UpgradeButton',
            onClick: () => {
                if (why) { toast(parent, why); return; }
                const res = hs.promote6(heroId);
                if (res.error) { toast(parent, res.error); return; }
                G.main.playSfx('upgrade');
                close();
                onUpgraded({ before: res.before!, after: res.after!, added: res.added! });
            },
        });
    }
    return { view: v, art };
}

/**
 * "6-Star Upgrade Complete!" (prefabs/popups/HeroUpgraded): the card with its 6-star frame, every buff before →
 * after, the new buff and the other unlocks, Confirm.
 */
export function heroUpgradedWindow(parent: Node, heroId: string, before: BuffEntry[], after: BuffEntry[], added: BuffEntry, onClose?: () => void): { view: HeroUpgradedView; art: CardArt | null } {
    const v = PrefabUi.view('popups/HeroUpgraded', parent, HeroUpgradedView);
    v.setTitle(L('STR_HU_TITLE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    const art = card(v.art, heroId, 6);
    const close = () => { if (art) art.free(); v.close(); if (onClose) onClose(); };
    if (v.starsLine) v.starsLine.string = '6★';
    if (v.heading) v.heading.string = L('STR_HU_HEADING').toUpperCase();
    if (v.attrTitle) v.attrTitle.string = L('STR_HU_ATTR').toUpperCase();
    // Rows: the buffs the hero had, old → new.
    let y = 0;
    const rowT = v.templates ? v.templates.getChildByName('Row') : null;
    if (v.rows && rowT) {
        const rh = PrefabUi.size(rowT).height + 2;
        before.forEach((b, i) => {
            const a = after[i] || b;
            const row = instantiate(rowT);
            v.rows!.addChild(row);
            row.active = true;
            row.setPosition(0, -rh / 2 - i * rh, 0);
            const sh = row.getChildByName('Shade'); if (sh) sh.active = i % 2 === 0;
            const set = (n: string, s: string) => { const l = PrefabUi.child(row, n, Label); if (l) l.string = s; };
            set('Name', buffName(b)); set('Old', buffValue(b)); set('New', buffValue(a));
        });
        y = v.rows.position.y - before.length * rh;
    }
    // New buff + the other unlocks, under the rows.
    if (v.unlockCard) {
        const h = PrefabUi.size(v.unlockCard).height;
        v.unlockCard.setPosition(v.unlockCard.position.x, Math.min(-50, y - 14 - h / 2), 0);
        const icon = v.unlockCard.getChildByName('Icon');
        const cfg = ConfigMgr.uiIcon('star_up');
        const sp = icon ? icon.getComponent(Sprite) : null;
        if (sp && cfg) { sp.sizeMode = Sprite.SizeMode.CUSTOM; sp.spriteFrame = Assets.frames(cfg.path, cfg.size, cfg.size)[0] || null; }
    }
    if (v.unlockTitle) v.unlockTitle.string = L('STR_HU_NEW').toUpperCase();
    if (v.newBuff) v.newBuff.string = buffName(added) + ' ' + buffValue(added);
    if (v.unlockText) v.unlockText.string = L('STR_HU_UNLOCK_TEXT');
    if (v.buttonBar) {
        const s = PrefabUi.size(v.buttonBar);
        templateButton(v.buttonBar, L('STR_CONFIRM'), { width: s.width, height: s.height, fontSize: 22, color: COLORS.buttonOk, name: 'ConfirmButton', onClick: close });
    }
    return { view: v, art };
}
