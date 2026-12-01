import { Node, Label, Sprite, SpriteFrame, Button, BlockInputEvents, instantiate } from 'cc';
import { L } from '../core/Loc';
import { CombatManager } from '../combat/CombatManager';
import { WaveMgr } from '../combat/WaveMgr';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { Assets } from '../core/Assets';
import { SharpEyeView } from './popups/SharpEyeView';
import { PrefabUi } from './common/PrefabUi';
import { templateButton } from './common/ButtonTemplate';
import { ScrollList, hex } from './common/UIKit';

/** One "k" / "M" short number (12.3k, 4.5M). */
function short(v: number): string {
    const a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 0 : 1) + 'B';
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e4) return (v / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'k';
    return String(Math.round(v));
}

const pct = (v: number) => `${Math.round(v * 10) / 10}%`;

/** One enemy kind of the wave, with everything the card shows. */
interface RosterRow {
    key: string; name: string; icon: SpriteFrame | null; count: number; countText: string; sub: string;
    hp: number; speed: number; gold: number; wallHit: number; boss: boolean; mutant: boolean; danger: boolean; flying: boolean;
    sections: [string, string][];
}

/** Roster order (sort tags) and opened cards, kept while the game runs. */
const state: { sort: 'count' | 'hp' | 'speed' | 'damage'; open: { [key: string]: boolean } } = { sort: 'count', open: {} };
const SORTS: Array<'count' | 'hp' | 'speed' | 'damage'> = ['count', 'hp', 'speed', 'damage'];
const PAD = 18;

/**
 * Sharp Eye (button outside the castle, prefabs/popups/SharpEye): the next wave (the running one during a battle)
 * in a summary card, then one card per enemy kind (sortable by count / HP / speed / damage); a tap on a card opens
 * its details (defense, wall damage, abilities, status resistance) against the player's current research. The last
 * card explains the numbers.
 */
export function sharpEyeWindow(parent: Node) {
    const rm = ResourceMgr.inst;
    const wave = rm.data.currentWave;
    const buff = (k: string) => rm.buff(k);
    const v = PrefabUi.view('popups/SharpEye', parent, SharpEyeView);
    const size = PrefabUi.size(v.node);
    const W = Math.min(size.width, G.main.W - 20), H = Math.min(size.height, G.main.H - 20);
    if (W !== size.width || H !== size.height) v.resize(W, H);
    v.setTitle(L('STR_SHARP_EYE'));
    if (v.backing) v.backing.addComponent(BlockInputEvents);
    if (v.veil) v.veil.on(Node.EventType.TOUCH_END, () => v.close(), v);
    if (v.buttonBar) templateButton(v.buttonBar, L('STR_CLOSE'), { width: 160, onClick: () => v.close() });
    if (v.role) v.role.string = L('STR_SE_ROLE').toUpperCase();
    if (v.statusText) v.statusText.string = rm.isPreparation ? L('STR_SE_TAG_NEXT') : L('STR_SE_TAG_NOW');
    const sb = v.statusBadge ? v.statusBadge.getComponent(Sprite) : null;
    if (sb) sb.color = hex(rm.isPreparation ? '#ffb38a' : '#ff8a80');

    const plan = WaveMgr.preview(wave);
    const total = plan.rows.reduce((a, r) => a + r.count, 0);
    const random = plan.rows.some(r => !r.exact);
    if (v.waveTitle) v.waveTitle.string = plan.name.toUpperCase();

    // Summary card.
    const fr = WaveMgr.finalReduce(wave, false), frBoss = WaveMgr.finalReduce(wave, true);
    const sr = WaveMgr.statusResist(wave, false);
    const wallP = rm.wallDef('physic'), wallM = rm.wallDef('magic');
    const cells: Array<[string, string, string]> = [
        [L('STR_SE_C_ENEMIES'), (random ? '~' : '') + Math.round(total), '#ffffff'],
        [L('STR_SE_C_FINAL') + (frBoss !== fr ? L('STR_SE_FINAL_BOSS', { n: pct(frBoss) }) : ''), pct(fr), '#ffd76a'],
        [L('STR_SE_C_ADDED'), '+' + short(WaveMgr.damageAdd(wave)), '#ff9a8a'],
        [L('STR_SE_C_RESIST'), sr.value > 0 ? sr.value + '%' : '0%', '#ffd76a'],
        [L('STR_SE_C_WALL'), wallP + ' / ' + wallM, '#8ff07e'],
    ];
    if (v.summary) cells.forEach((c, i) => {
        const cell = v.summary!.getChildByName('Cell' + i);
        if (!cell) return;
        const cap = PrefabUi.child(cell, 'Caption', Label), val = PrefabUi.child(cell, 'Value', Label);
        if (cap) { cap.string = c[0]; fitFont(cap, PrefabUi.size(cell).width - 10, 9); }
        if (val) { val.string = c[1]; val.color = hex(c[2]); }
    });

    // Roster rows.
    const cap = ConfigMgr.waves.wallHitCap || {};
    const wallMax = rm.wallMaxHp();
    const boltPct = (ConfigMgr.towerLevel('ballista', 1) || {}).bossMaxHpPct || 0;
    const rows: RosterRow[] = [];
    for (const r of plan.rows) {
        const e = r.entry, def = ConfigMgr.enemyDef(e.enemyId);
        if (!def) continue;
        const s = CombatManager.spawnStats(e, wave, buff);
        const mt = e.mutant ? WaveMgr.mutantDef(e.mutant) : null;
        const name = mt ? `${mt.name} (${def.name})` : def.name;
        const countText = r.exact ? `x${r.count}` : r.count >= 1 ? `~${Math.round(r.count)}` : L('STR_SE_CHANCE', { n: Math.round(r.count * 100) });
        // Damage the player's towers deal through its defense (1 - (def x 2 - piercing) / 100), then the final reduction.
        const through = (d: number, k: string) => Math.round((1 - (d * 2 - buff(k)) / 100) * 100);
        const kind = e.boss ? (def.ranged ? 'bossRanged' : 'boss') : e.mutant ? 'mutant' : def.ranged ? 'ranged' : '';
        const capPct = kind === 'boss' ? cap.bossPct : kind === 'bossRanged' ? (cap.bossRangedPct || cap.bossPct) : kind === 'mutant' ? cap.mutantPct : kind === 'ranged' ? (cap.rangedPct || cap.pct) : cap.pct;
        const type = def.damageType === 'magic' ? 'magic' : 'physic';
        const hit = rm.wall.afterDef(s.damage, type);
        const capped = capPct > 0 ? Math.min(hit, Math.floor(wallMax * capPct / 100)) : hit;
        const sections: [string, string][] = [];
        sections.push([L('STR_SE_S_DEFENSE'), L('STR_SE_DEF', { p: s.physicDef, m: s.magicDef, tp: through(s.physicDef, 'enemyPhysicDefReduce'), tm: through(s.magicDef, 'enemyMagicDefReduce'), fr: pct(s.finalReduce || 0) })]);
        sections.push([L('STR_SE_S_WALL'), def.ranged
            ? L('STR_SE_RANGED', { type: L('STR_DMG_' + type.toUpperCase()), dmg: short(s.damage), every: def.ranged.attackInterval || 2, from: def.ranged.anyRange ? L('STR_SE_ANYWHERE') : `${def.ranged.range || 200} px`, wall: short(capped), cap: capped < hit ? L('STR_SE_CAPPED', { n: capPct }) : '' })
            : L('STR_SE_MELEE', { dmg: short(s.damage), type: L('STR_DMG_' + type.toUpperCase()), wall: short(capped), cap: capped < hit ? L('STR_SE_CAPPED', { n: capPct }) : '' })]);
        const abil: string[] = [];
        for (const a of (def.specialAbilities || []).filter((x: any) => x.enabled)) abil.push(`${a.name || a.type} ${a.value}`);
        for (const sp of (def.spells || [])) abil.push(L('STR_SE_SPELL', { name: L('STR_SPELL_' + String(sp.type).toUpperCase()) }));
        if (e.boss && s.gift > 0) abil.push(L('STR_SE_GIFT', { n: s.gift }));
        if (mt) abil.push(L('STR_SE_MUTANT', { hp: mt.hpMul, sp: mt.speedMul, dmg: mt.damageMul, gold: mt.goldMul }));
        if (e.boss && !mt) abil.push(L(s.gift ? 'STR_SE_BOLT_GIFT' : 'STR_SE_BOLT', { n: short(Math.floor(s.hp * boltPct / 100 * (1 - (s.gift || 0) / 100))), pct: boltPct }));
        if (def.flying) abil.push(L('STR_SE_FLYING'));
        if (abil.length) sections.push([L('STR_SE_S_ABILITIES'), abil.map(a => '• ' + a).join('\n')]);
        const res = def.statusEffectResistance || {};
        const resLines = Object.keys(res).map(k => `• ${L('STR_STATUS_' + k.toUpperCase())}: ${res[k]}%`);
        if (sr.value > 0) resLines.push('• ' + L('STR_SE_RESIST_TO', { n: sr.value, list: sr.types.map((t: string) => L('STR_STATUS_' + t.toUpperCase())).join(', ') }));
        sections.push([L('STR_SE_S_RESIST'), resLines.length ? resLines.join('\n') : L('STR_SE_NONE_YET')]);
        const anim = def.animationPaths && def.animationPaths.move;
        const icon = anim ? (Assets.frames(anim.path, anim.cellW, anim.cellH)[0] || null) : null;
        rows.push({
            key: e.enemyId + (e.boss ? '#boss' : '') + (e.mutant ? '#' + e.mutant : ''), name, icon, count: r.count, countText,
            sub: L('STR_SE_SUB', { n: countText, move: def.flying ? L('STR_SE_FLY_SHORT') : L('STR_SE_WALKING') }),
            hp: s.hp, speed: s.moveSpeed, gold: s.goldReward, wallHit: capped, boss: !!e.boss, mutant: !!mt, flying: !!def.flying,
            danger: !!(def.spells && def.spells.length) || !!def.ranged || capped >= wallMax * 0.03,
            sections,
        });
    }

    // Help card (closed at first).
    const help: string[] = [L('STR_SE_HELP_HP'), L('STR_SE_HELP_SPEED'), L('STR_SE_HELP_DEF'), L('STR_SE_HELP_FINAL'), L('STR_SE_HELP_DAMAGE'),
        L('STR_SE_HELP_MAGE'), L('STR_SE_HELP_WALL'), L('STR_SE_HELP_RESIST'), L('STR_SE_HELP_MUTANT'), L('STR_SE_HELP_GIFT'), random ? L('STR_SE_HELP_RANDOM') : ''].filter(Boolean);

    if (v.rosterTitle) v.rosterTitle.string = L('STR_SE_ROSTER');
    const area = PrefabUi.size(v.rosterArea!);
    const list = new ScrollList(v.rosterArea!, 0, 0, area.width, area.height, false);
    const tpl = v.templates!;
    const cardT = tpl.getChildByName('EnemyCard')!, secT = tpl.getChildByName('Section')!;

    const render = () => {
        const keep = list.scroll;
        list.clear();
        // Sort tags.
        if (v.sort) SORTS.forEach((k, i) => {
            const t = v.sort!.getChildByName('Sort' + i);
            if (!t) return;
            const l = PrefabUi.child(t, 'Label', Label), bg = PrefabUi.child(t, 'Bg', Sprite);
            if (l) { l.string = L('STR_SE_SORT_' + k.toUpperCase()); fitFont(l, PrefabUi.size(t).width - 8, 9); }
            if (bg) bg.color = hex(state.sort === k ? '#c08a1e' : '#4a5580');
        });
        const key = (r: RosterRow) => state.sort === 'hp' ? r.hp : state.sort === 'speed' ? r.speed : state.sort === 'damage' ? r.wallHit * Math.max(1, r.count) : r.count;
        const sorted = rows.slice().sort((a, b) => key(b) - key(a));
        let y = -2;
        const card = (r: RosterRow | null) => {
            const n = instantiate(cardT);
            list.content.addChild(n);
            n.active = true;
            n.setPosition(0, y, 0);
            const cw = PrefabUi.size(n).width;
            const open = state.open[r ? r.key : '#help'] || false;
            const lab = (p: Node, name: string) => PrefabUi.child(p, name, Label);
            const name = lab(n, 'Name'), sub = lab(n, 'Sub'), hp = lab(n, 'Hp'), gold = lab(n, 'Gold'), arrow = lab(n, 'Arrow');
            const tag = n.getChildByName('Tag'), frame = n.getChildByName('IconFrame');
            if (arrow) arrow.string = open ? '▲' : '▼';
            if (r) {
                if (name) { name.string = (r.boss ? L('STR_SE_BOSS') : '') + r.name; name.color = hex(r.boss ? '#ffb0a8' : r.mutant ? '#ffc98a' : '#ffffff'); }
                if (sub) sub.string = r.sub;
                if (hp) hp.string = L('STR_SE_HP', { n: short(r.hp) });
                if (gold) gold.string = L('STR_SE_GOLD', { n: short(r.gold) });
                const ic = frame ? PrefabUi.child(frame, 'Icon', Sprite) : null;
                if (ic) ic.spriteFrame = r.icon;
                const t = r.boss ? ['STR_SE_TAG_BOSS', '#b0413e'] : r.mutant ? ['STR_SE_TAG_ELITE', '#c0662a'] : r.danger ? ['STR_SE_TAG_DANGER', '#b0413e'] : r.flying ? ['STR_SE_TAG_FLYING', '#3f6fb0'] : null;
                if (tag) {
                    tag.active = !!t;
                    if (t) {
                        const tl = lab(tag, 'Label'), tb = PrefabUi.child(tag, 'Bg', Sprite);
                        if (tl) tl.string = L(t[0]);
                        if (tb) tb.color = hex(t[1]);
                    }
                }
                const bg = PrefabUi.child(n, 'Bg', Sprite);
                if (bg) bg.color = hex(r.boss ? '#ffc4bc' : r.mutant ? '#ffd9b0' : '#ffffff');
            } else {
                // Help card: title only.
                if (name) { name.string = L('STR_SE_MEANING'); name.color = hex('#f2c14e'); name.node.setPosition(-cw / 2 + PAD, name.node.position.y, 0); }
                if (sub) { sub.string = L('STR_SE_TAP_READ'); sub.node.setPosition(-cw / 2 + PAD, sub.node.position.y, 0); }
                for (const x of [hp, gold]) if (x) x.node.active = false;
                if (tag) tag.active = false;
                if (frame) frame.active = false;
            }
            let h = 76;
            const det = n.getChildByName('Details');
            if (open && det) {
                det.active = true;
                let dy = -6;
                if (r) {
                    const stats: Array<[string, string, string]> = [
                        [short(r.hp), L('STR_SE_D_HP'), '#ffb3a8'], [String(Math.round(r.speed)), L('STR_SE_D_SPEED'), '#ffffff'],
                        [short(r.gold), L('STR_SE_D_GOLD'), '#ffd76a'], [short(r.wallHit), L('STR_SE_D_WALL'), '#ff9a8a'],
                    ];
                    stats.forEach((st, i) => {
                        const c = det.getChildByName('Stat' + i);
                        if (!c) return;
                        const vl = lab(c, 'Value'), cl = lab(c, 'Caption');
                        if (vl) { vl.string = st[0]; vl.color = hex(st[2]); }
                        if (cl) cl.string = st[1];
                    });
                    dy = -54;
                } else for (let i = 0; i < 4; i++) { const c = det.getChildByName('Stat' + i); if (c) c.active = false; }
                const secs: [string, string][] = r ? r.sections : [['', help.join('\n\n')]];
                for (const [head, body] of secs) {
                    const sn = instantiate(secT);
                    det.addChild(sn);
                    sn.active = true;
                    sn.setPosition(0, dy, 0);
                    const hl = lab(sn, 'Head'), bl = lab(sn, 'Body');
                    if (hl) { hl.string = head; hl.node.active = !!head; }
                    if (bl) {
                        bl.string = body;
                        if (!head) bl.node.setPosition(bl.node.position.x, -4, 0);
                        dy -= (head ? 22 : 4) + PrefabUi.labelHeight(bl) + 8;
                    }
                }
                h = 76 - dy + PAD / 2;
            }
            const bgN = n.getChildByName('Bg');
            if (bgN) { PrefabUi.setSize(bgN, cw / (bgN.scale.x || 1), h / (bgN.scale.y || 1)); bgN.setPosition(0, -h / 2, 0); }
            list.tap(n, () => { const k = r ? r.key : '#help'; state.open[k] = !state.open[k]; G.main.playSfx('click'); render(); });
            y -= h + 8;
        };
        for (const r of sorted) card(r);
        card(null);
        list.setContentHeight(-y + 4);
        list.scrollBy(keep);
    };
    if (v.sort) SORTS.forEach((k, i) => {
        const t = v.sort!.getChildByName('Sort' + i);
        if (t) t.on(Button.EventType.CLICK, () => { state.sort = k; G.main.playSfx('click'); render(); });
    });
    render();
}

/** Smaller font (down to `min`) so a one-line label fits `room` pixels. */
function fitFont(l: Label, room: number, min: number) {
    const fit = Math.floor(room / (Math.max(1, l.string.length) * 0.55));
    if (fit < l.fontSize) { l.fontSize = Math.max(min, fit); l.lineHeight = l.fontSize + 3; }
}
