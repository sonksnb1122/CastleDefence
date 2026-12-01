import { Node } from 'cc';
import { L } from '../core/Loc';
import { CombatManager } from '../combat/CombatManager';
import { WaveMgr } from '../combat/WaveMgr';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { openPopup } from './common/PopupTemplate';
import { COLORS, ScrollList, panel, text } from './common/UIKit';

const W = 800;
/** Rough characters per line of the 14 px text of a row (row heights are estimated from it). */
const CHARS = 104;
const LINE = 18;

/** One "k" / "M" short number (12.3k, 4.5M). */
function short(v: number): string {
    const a = Math.abs(v);
    if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 0 : 1) + 'B';
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e4) return (v / 1e3).toFixed(a >= 1e5 ? 0 : 1) + 'k';
    return String(Math.round(v));
}

const pct = (v: number) => `${Math.round(v * 10) / 10}%`;

/**
 * Sharp Eye (button outside the castle): every enemy kind of the next wave (the running one during a battle) with
 * its numbers against the player's current research, and what each number means.
 */
export function sharpEyeWindow(parent: Node) {
    const rm = ResourceMgr.inst;
    const wave = rm.data.currentWave;
    const H = G.main.H - 40;
    const v = openPopup(parent, { title: L('STR_SHARP_EYE'), width: W, height: H, buttons: [{ text: L('STR_CLOSE'), width: 140 }] });
    const list = new ScrollList(v.content, 0, 6, W - 40, H - 120);
    const left = -(W - 80) / 2;
    let y = -6;
    const add = (str: string, size = 15, color: string = COLORS.text, bold = false) => {
        const rows = str.split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / (CHARS * 14 / size))), 0);
        text(list.content, str, size, left, y, { width: W - 80, ax: 0, ay: 1, align: 'left', color, bold });
        y -= rows * Math.round(size * 1.25) + 4;
    };
    const buff = (k: string) => rm.buff(k);

    const plan = WaveMgr.preview(wave);
    const total = plan.rows.reduce((a, r) => a + r.count, 0);
    const random = plan.rows.some(r => !r.exact);
    add(L(random ? 'STR_SE_HEAD_ABOUT' : 'STR_SE_HEAD', { name: plan.name, when: rm.isPreparation ? L('STR_SE_NEXT_WAVE') : L('STR_SE_IN_PROGRESS'), n: Math.round(total) }), 18, COLORS.accent, true);
    const fr = WaveMgr.finalReduce(wave, false), frBoss = WaveMgr.finalReduce(wave, true);
    const sr = WaveMgr.statusResist(wave, false);
    const guardian = rm.buff('wallGuardian') > 0;
    const wallP = rm.wallDef('physic'), wallM = rm.wallDef('magic');
    add([
        L('STR_SE_FINAL', { fr: pct(fr), boss: frBoss !== fr ? L('STR_SE_FINAL_BOSS', { n: pct(frBoss) }) : '', add: WaveMgr.damageAdd(wave) }),
        L('STR_SE_RESIST', { res: sr.value > 0 ? L('STR_SE_RESIST_TO', { n: sr.value, list: sr.types.map((t: string) => L('STR_STATUS_' + t.toUpperCase())).join(', ') }) : L('STR_SE_NONE_YET'), phy: buff('enemyPhysicDefReduce'), mag: buff('enemyMagicDefReduce'), wp: wallP, wm: wallM, how: guardian ? L('STR_SE_GUARDIAN') : L('STR_SE_POINTS') }),
    ].join('\n'), 14, '#cfc6e0');
    y -= 6;

    const cap = ConfigMgr.waves.wallHitCap || {};
    const wallMax = rm.wallMaxHp();
    for (const r of plan.rows) {
        const e = r.entry, def = ConfigMgr.enemyDef(e.enemyId);
        if (!def) continue;
        const s = CombatManager.spawnStats(e, wave, buff);
        const mt = e.mutant ? WaveMgr.mutantDef(e.mutant) : null;
        const name = (e.boss ? L('STR_SE_BOSS') : '') + (mt ? `${mt.name} (${def.name})` : def.name);
        const count = r.exact ? `x${r.count}` : r.count >= 1 ? `~${Math.round(r.count)}` : L('STR_SE_CHANCE', { n: Math.round(r.count * 100) });
        // Damage the player's towers deal through its defense (1 - (def x 2 - piercing) / 100), then the final reduction.
        const through = (d: number, k: string) => Math.round((1 - (d * 2 - buff(k)) / 100) * 100);
        const kind = e.boss ? (def.ranged ? 'bossRanged' : 'boss') : e.mutant ? 'mutant' : def.ranged ? 'ranged' : '';
        const capPct = kind === 'boss' ? cap.bossPct : kind === 'bossRanged' ? (cap.bossRangedPct || cap.bossPct) : kind === 'mutant' ? cap.mutantPct : kind === 'ranged' ? (cap.rangedPct || cap.pct) : cap.pct;
        const type = def.damageType === 'magic' ? 'magic' : 'physic';
        const boltPct = (ConfigMgr.towerLevel('ballista', 1) || {}).bossMaxHpPct || 0;
        const hit = rm.wall.afterDef(s.damage, type);
        const capped = capPct > 0 ? Math.min(hit, Math.floor(wallMax * capPct / 100)) : hit;
        const lines: string[] = [];
        lines.push(L('STR_SE_STATS', { hp: short(s.hp), speed: Math.round(s.moveSpeed), gold: short(s.goldReward), move: def.flying ? L('STR_SE_FLYING') : L('STR_SE_WALKING') }));
        lines.push(L('STR_SE_DEF', { p: s.physicDef, m: s.magicDef, tp: through(s.physicDef, 'enemyPhysicDefReduce'), tm: through(s.magicDef, 'enemyMagicDefReduce'), fr: pct(s.finalReduce || 0) }));
        lines.push(def.ranged
            ? L('STR_SE_RANGED', { type: L('STR_DMG_' + type.toUpperCase()), dmg: short(s.damage), every: def.ranged.attackInterval || 2, from: def.ranged.anyRange ? L('STR_SE_ANYWHERE') : `${def.ranged.range || 200} px`, wall: short(capped), cap: capped < hit ? L('STR_SE_CAPPED', { n: capPct }) : '' })
            : L('STR_SE_MELEE', { dmg: short(s.damage), type: L('STR_DMG_' + type.toUpperCase()), wall: short(capped), cap: capped < hit ? L('STR_SE_CAPPED', { n: capPct }) : '' }));
        const extra: string[] = [];
        const res = def.statusEffectResistance || {};
        const resTxt = Object.keys(res).map(k => `${L('STR_STATUS_' + k.toUpperCase())} ${res[k]}%`);
        if (resTxt.length) extra.push(L('STR_SE_OWN_RESIST', { list: resTxt.join(', ') }));
        for (const a of (def.specialAbilities || []).filter((x: any) => x.enabled)) extra.push(`${a.type} ${a.value}`);
        for (const sp of (def.spells || [])) extra.push(L('STR_SE_SPELL', { name: L('STR_SPELL_' + String(sp.type).toUpperCase()) }));
        if (e.boss && s.gift > 0) extra.push(L('STR_SE_GIFT', { n: s.gift }));
        if (mt) extra.push(L('STR_SE_MUTANT', { hp: mt.hpMul, sp: mt.speedMul, dmg: mt.damageMul, gold: mt.goldMul }));
        if (e.boss && !mt) extra.push(L(s.gift ? 'STR_SE_BOLT_GIFT' : 'STR_SE_BOLT', { n: short(Math.floor(s.hp * boltPct / 100 * (1 - (s.gift || 0) / 100))), pct: boltPct }));
        if (extra.length) lines.push(extra.join('.  '));
        const body = lines.join('\n');
        const rows = body.split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / CHARS)), 0);
        const h = 30 + rows * LINE + 6;
        panel(list.content, 0, y - h / 2, W - 60, h, e.boss ? '#3a2430' : mt ? '#3a2e22' : '#262033', COLORS.border, 235);
        text(list.content, `${name}   ${count}`, 16, left, y - 6, { ax: 0, ay: 1, color: e.boss ? '#ff9a8a' : mt ? '#ffb070' : '#ffe9a8', bold: true });
        text(list.content, body, 14, left, y - 30, { width: W - 80, ax: 0, ay: 1, align: 'left', color: '#e6e0f0' });
        y -= h + 6;
    }

    y -= 8;
    add(L('STR_SE_MEANING'), 16, COLORS.accent, true);
    add([
        L('STR_SE_HELP_HP'),
        L('STR_SE_HELP_SPEED'),
        L('STR_SE_HELP_DEF'),
        L('STR_SE_HELP_FINAL'),
        L('STR_SE_HELP_DAMAGE'),
        L('STR_SE_HELP_MAGE'),
        L('STR_SE_HELP_WALL'),
        L('STR_SE_HELP_RESIST'),
        L('STR_SE_HELP_MUTANT'),
        L('STR_SE_HELP_GIFT'),
        random ? L('STR_SE_HELP_RANDOM') : '',
    ].filter(Boolean).join('\n'), 14, '#cfc6e0');
    list.setContentHeight(-y + 10);
}
