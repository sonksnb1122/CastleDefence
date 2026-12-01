import { Node } from 'cc';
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
    const v = openPopup(parent, { title: 'Sharp Eye', width: W, height: H, buttons: [{ text: 'Close', width: 140 }] });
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
    add(`${plan.name}${rm.isPreparation ? ' (next wave)' : ' (in progress)'}   -   ${random ? 'about ' : ''}${Math.round(total)} enemies`, 18, COLORS.accent, true);
    const fr = WaveMgr.finalReduce(wave, false), frBoss = WaveMgr.finalReduce(wave, true);
    const sr = WaveMgr.statusResist(wave, false);
    const guardian = rm.buff('wallGuardian') > 0;
    const wallP = rm.wallDef('physic'), wallM = rm.wallDef('magic');
    add([
        `Final damage reduction: ${pct(fr)}${frBoss !== fr ? `  (boss ${pct(frBoss)})` : ''}    Enemy damage added by the waves: +${WaveMgr.damageAdd(wave)}`,
        `Status resistance: ${sr.value > 0 ? `+${sr.value}% to ${sr.types.join(', ')}` : 'none yet'}    Your armor piercing: physic ${buff('enemyPhysicDefReduce')}, magic ${buff('enemyMagicDefReduce')}    Your wall DEF: ${wallP} / ${wallM} (${guardian ? '% of each hit, Spirit of Guardian' : 'points off each hit'})`,
    ].join('\n'), 14, '#cfc6e0');
    y -= 6;

    const cap = ConfigMgr.waves.wallHitCap || {};
    const wallMax = rm.wallMaxHp();
    for (const r of plan.rows) {
        const e = r.entry, def = ConfigMgr.enemyDef(e.enemyId);
        if (!def) continue;
        const s = CombatManager.spawnStats(e, wave, buff);
        const mt = e.mutant ? WaveMgr.mutantDef(e.mutant) : null;
        const name = (e.boss ? 'BOSS  ' : '') + (mt ? `${mt.name} (${def.name})` : def.name);
        const count = r.exact ? `x${r.count}` : r.count >= 1 ? `~${Math.round(r.count)}` : `${Math.round(r.count * 100)}% chance`;
        // Damage the player's towers deal through its defense (1 - (def x 2 - piercing) / 100), then the final reduction.
        const through = (d: number, k: string) => Math.round((1 - (d * 2 - buff(k)) / 100) * 100);
        const kind = e.boss ? (def.ranged ? 'bossRanged' : 'boss') : e.mutant ? 'mutant' : def.ranged ? 'ranged' : '';
        const capPct = kind === 'boss' ? cap.bossPct : kind === 'bossRanged' ? (cap.bossRangedPct || cap.bossPct) : kind === 'mutant' ? cap.mutantPct : kind === 'ranged' ? (cap.rangedPct || cap.pct) : cap.pct;
        const type = def.damageType === 'magic' ? 'magic' : 'physic';
        const hit = rm.wall.afterDef(s.damage, type);
        const capped = capPct > 0 ? Math.min(hit, Math.floor(wallMax * capPct / 100)) : hit;
        const lines: string[] = [];
        lines.push(`HP ${short(s.hp)}    Speed ${Math.round(s.moveSpeed)} px/s    Gold ${short(s.goldReward)} each    ${def.flying ? 'Flying (Catapult cannot hit it)' : 'Walking'}`);
        lines.push(`DEF physic ${s.physicDef} / magic ${s.magicDef}  ->  your towers deal ${through(s.physicDef, 'enemyPhysicDefReduce')}% (physic) / ${through(s.magicDef, 'enemyMagicDefReduce')}% (magic), then -${pct(s.finalReduce || 0)} final reduction`);
        lines.push(def.ranged
            ? `Ranged ${type} attack: ${short(s.damage)} per shot every ${def.ranged.attackInterval || 2} s from ${def.ranged.anyRange ? 'anywhere' : `${def.ranged.range || 200} px`} -> ${short(capped)} on your wall${capped < hit ? ` (capped at ${capPct}% of its max HP)` : ''}; a Halo shield stops the shots`
            : `Reaches the wall: ${short(s.damage)} ${type} damage once -> ${short(capped)} after your wall DEF${capped < hit ? ` (capped at ${capPct}% of its max HP)` : ''}`);
        const extra: string[] = [];
        const res = def.statusEffectResistance || {};
        const resTxt = Object.keys(res).map(k => `${k} ${res[k]}%`);
        if (resTxt.length) extra.push(`Own status resistance: ${resTxt.join(', ')}`);
        for (const a of (def.specialAbilities || []).filter((x: any) => x.enabled)) extra.push(`${a.type} ${a.value}`);
        for (const sp of (def.spells || [])) extra.push(`Spell: ${sp.type}`);
        if (e.boss && s.gift > 0) extra.push(`Gift from Death: takes ${s.gift}% less true damage (skills, Ballista); drops Crystals of Life`);
        if (mt) extra.push(`Mutant: HP x${mt.hpMul}, speed x${mt.speedMul}, damage x${mt.damageMul}, gold x${mt.goldMul}. One Ballista bolt kills it`);
        if (e.boss && !mt) extra.push(`Ballista bolt: ${short(Math.floor(s.hp * 0.1 * (1 - (s.gift || 0) / 100)))} (10% of its max HP${s.gift ? ', less the Gift' : ''})`);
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
    add('WHAT THE NUMBERS MEAN', 16, COLORS.accent, true);
    add([
        'HP: life of one enemy of this kind (after your curses that lower enemy HP). Late waves split the HP of a big crowd between more enemies.',
        'Speed: pixels per second on the way to the wall (curses slow them down).',
        'DEF: physic / magic defense. Each point of DEF removes 2% of the damage of that type; your Armor / Spell Piercing removes 1% per point. "Your towers deal" is what is left (100% = no defense left; above 100% the piercing is more than the defense).',
        'Final reduction: from wave 10 every enemy takes this % less damage from the towers, after defense. Hero skills and the Ballista deal true damage and ignore it (and defense).',
        'Damage: base damage of the enemy kind + a flat add that grows every wave (+6 per wave until wave 50, +200 at wave 50, +20 until 100, +90 until 150, then +160); bosses x4 and mutants x1 to x2 (waves 20-40), up to x4 at wave 130, add included.',
        'Undead Mage (from wave 50): slow (2x the Lich King) but teleports forward, summons hasted minions immune to every status (every 50 s and when it dies, 2 to 4 times) and turns the nearest enemies into mutants; kill it before it reaches the others.',
        'Wall damage: a walking enemy hits the wall once when it reaches it, then it is gone; ranged ones (Flying Demon, Lich) keep shooting from where they stop. Your wall DEF takes its points off each hit (damage - DEF); with Spirit of Guardian (research) it takes its % instead (damage x (1 - DEF / 100)).',
        'Status resistance: chance to ignore a status (stun, slow, bleed, mark, armor break) of the tower effects; it grows from wave 60.',
        'Mutant: a walking enemy that mutated (chance per enemy): much faster, tougher and stronger, but worth more gold. The Ballista is made to kill them.',
        'Gift from Death: from wave 100 the bosses take less true damage (hero skills, Ballista); each one drops Crystals of Life (Tier 4 research).',
        random ? 'Counts with "~" are averages: the wave picks its enemies at random when it starts.' : '',
    ].filter(Boolean).join('\n'), 14, '#cfc6e0');
    list.setContentHeight(-y + 10);
}
