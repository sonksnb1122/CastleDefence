import { ConfigMgr } from '../core/ConfigMgr';
import { L } from '../core/Loc';
import { ResourceMgr } from '../core/ResourceMgr';
import { EffectScaling } from '../combat/EffectScaling';

/**
 * Texts that explain the tower effects in full: the research tree node windows (what a technology changes,
 * now and after the next level) and the tower Info window (what each effect does on this tower).
 */
const rm = () => ResourceMgr.inst;
const has = (p: string) => rm().buff('passive:' + p) > 0;

/** The tower that has this effect (tower.json levels[].effects). */
export function towerOfEffect(effectId: string): any {
    for (const t of ConfigMgr.tower.towers) for (const lv of t.levels) if ((lv.effects || []).some((e: any) => e.id === effectId)) return t;
    return null;
}

/** Effect id of a research technology of the Tower Effects branch ("effectUnlock:x", "effect:x", "effectMastery:x"), or ''. */
export function effectOfTech(t: any): { id: string; kind: 'unlock' | 'chance' | 'mastery' | 'plus' | 't4' } | null {
    const m = /^(effectUnlock|effect|effectMastery|effectPlus|effectT4):(.+)$/.exec(String(t && t.buffKey));
    if (!m) return null;
    return { id: m[2], kind: m[1] === 'effectUnlock' ? 'unlock' : m[1] === 'effect' ? 'chance' : m[1] === 'effectPlus' ? 'plus' : m[1] === 'effectT4' ? 't4' : 'mastery' };
}

function resolve(id: string, level: number, mastery: number, towerLevel = 1, plus = rm().buff('effectPlus:' + id), t4 = rm().buff('effectT4:' + id)): any {
    return EffectScaling.resolve(ConfigMgr.towerEffectDef(id), { level, mastery, plus, t4, towerLevel, has });
}

/** Chance of an effect on a tower level: chance research (cap 50%) + effect-chance bonuses (Arcane Mastery, Attunement, heroes), 100% at most. */
export function effectChance(id: string, researchedPct: number, tower: any, towerLevel: number): { total: number; text: string } {
    const lv = tower ? tower.levels[Math.max(0, Math.min(tower.levels.length - 1, towerLevel - 1))] : null;
    const mul = (lv && lv.effectChanceMul) || 1;
    const cap = (ConfigMgr.tower.defaults.maxEffectChance || 50) * mul;
    const bonus = tower ? rm().buff('effectChance', tower.id) : rm().buff('effectChance');
    const base = Math.min(cap, researchedPct * mul);
    const total = Math.min(100, Math.round(base + bonus));
    // Where the chance comes from: the effect's two chance technologies (max 50%), then on top of that
    // Arcane Mastery (all towers), the tower's Attunement and hero buffs; 100% at most.
    const techPts = (id: string) => { const t = ConfigMgr.techDef(id); return t ? rm().techLevel(id) * (t.valuePerLevel || 0) : 0; };
    const arcane = techPts('r_effect'), attune = tower ? techPts('r_chance_' + tower.id) : 0;
    const heroes = Math.max(0, bonus - arcane - attune);
    const parts = [L('STR_EI_RESEARCH', { n: Math.round(base), mul: mul !== 1 ? L('STR_EI_MUL', { x: mul, lv: towerLevel }) : '', cap })];
    if (arcane > 0) parts.push(L('STR_EI_ARCANE', { n: Math.round(arcane) }));
    if (attune > 0) parts.push(L('STR_EI_ATTUNE', { name: tower.name, n: Math.round(attune) }));
    if (heroes > 0) parts.push(L('STR_EI_HEROES', { n: Math.round(heroes) }));
    return { total, text: parts.join(', ') + L('STR_EI_MAX100') };
}

/** Owned passives that change this effect. */
function passivesOf(id: string): string[] {
    const list: any[] = (ConfigMgr.skills && ConfigMgr.skills.passives) || [];
    return list.filter(p => p.requiresEffect === id && has(p.id)).map(p => p.name);
}

/** What damage numbers mean, shown under the effect texts. */
const FLAT_NOTE = () => L('STR_EI_FLAT_NOTE');

/**
 * Extra lines of a research node window for the Tower Effects technologies: the effect now and after
 * the next level (numbers for a level 1 tower).
 */
export function techEffectLines(t: any): string[] {
    const fx = effectOfTech(t);
    if (!fx) return [];
    const def = ConfigMgr.towerEffectDef(fx.id);
    if (!def) return [];
    const tower = towerOfEffect(fx.id);
    const towerName = tower ? tower.name : L('STR_COL_TOWER');
    const unlocked = rm().buff('effectUnlock:' + fx.id) > 0;
    const level = Math.min(EffectScaling.maxLevel, rm().buff('lvl:effect:' + fx.id));
    const mastery = rm().buff('effectMastery:' + fx.id);
    const pct = rm().buff('effect:' + fx.id);
    const lv = rm().techLevel(t.id);
    const maxed = t.maxLevel > 0 && lv >= t.maxLevel;
    const out: string[] = ['', L('STR_EI_HEAD', { name: def.name, tower: towerName, text: def.description })];
    const show = (label: string, lvl: number, M: number, chancePct: number) => {
        if (lvl <= 0) { out.push(L('STR_EI_NO_EFFECT', { label, n: Math.round(chancePct) })); return; }
        out.push(L('STR_EI_LINE', { label, n: Math.round(chancePct), text: EffectScaling.describe(resolve(fx.id, lvl, M)) }));
    };
    if (fx.kind === 'unlock') {
        out.push(unlocked ? L('STR_EI_UNLOCKED') : L('STR_EI_UNLOCK_NOTE'));
        show(L('STR_EI_AT_LV', { n: 1 }), 1, 0, 5);
        show(L('STR_EI_AT_LV', { n: 10 }), EffectScaling.maxLevel, 0, 50);
        out.push(L('STR_EI_MASTERY_ADDS', { text: masterySummary(fx.id) }));
    } else if (fx.kind === 'chance') {
        out.push(L('STR_EI_LEVEL_BOTH', { lv: level, max: EffectScaling.maxLevel, m: mastery }));
        show(L('STR_EI_NOW'), level, mastery, pct);
        if (!maxed) show(L('STR_EI_AFTER'), level + 1, mastery, pct + t.valuePerLevel);
    } else if (fx.kind === 'plus') {
        const pl = rm().buff('effectPlus:' + fx.id);
        out.push(L('STR_EI_LEVEL_PLUS', { lv: level, max: EffectScaling.maxLevel, m: mastery, name: t.name, p: pl, pmax: t.maxLevel }));
        out.push(L('STR_EI_LINE', { label: L('STR_EI_NOW'), n: Math.round(pct), text: EffectScaling.describe(resolve(fx.id, Math.max(level, 1), mastery, 1, pl)) }));
        if (!maxed) out.push(L('STR_EI_LINE', { label: L('STR_EI_AT_X', { name: t.name, n: pl + 1 }), n: Math.round(pct), text: EffectScaling.describe(resolve(fx.id, Math.max(level, 1), Math.max(mastery, 3), 1, pl + 1)) }));
    } else if (fx.kind === 't4') {
        const k = rm().buff('effectT4:' + fx.id), pl = rm().buff('effectPlus:' + fx.id);
        out.push(L('STR_EI_LEVEL_PLUS', { lv: level, max: EffectScaling.maxLevel, m: mastery, name: t.name, p: k, pmax: t.maxLevel }));
        out.push(L('STR_EI_LINE', { label: L('STR_EI_NOW'), n: Math.round(pct), text: EffectScaling.describe(resolve(fx.id, Math.max(level, 1), mastery, 1, pl, k)) }));
        if (!maxed) out.push(L('STR_EI_LINE', { label: L('STR_EI_AT_X', { name: t.name, n: k + 1 }), n: Math.round(pct), text: EffectScaling.describe(resolve(fx.id, Math.max(level, 1), Math.max(mastery, 3), 1, pl, k + 1)) }));
    } else {
        out.push(L('STR_EI_LEVEL', { lv: level, max: EffectScaling.maxLevel, m: mastery }));
        show(L('STR_EI_NOW'), level, mastery, pct);
        if (!maxed) show(L('STR_EI_WITH_MASTERY', { n: mastery + 1 }), Math.max(level, 1), mastery + 1, pct);
    }
    const ps = passivesOf(fx.id);
    if (ps.length) out.push(L('STR_EI_PASSIVES', { list: ps.join(', ') }));
    out.push(L('STR_EI_NUMBERS_FOR', { name: towerName }) + ' ' + FLAT_NOTE());
    out.push(L('STR_EI_CHANCE_NOTE'));
    return out;
}

/** The three Mastery levels in one sentence. */
function masterySummary(id: string): string {
    const t = (ConfigMgr.research.techs as any[]).find(x => x.buffKey === 'effectMastery:' + id);
    if (!t) return '-';
    const d: string = t.description || '';
    const i = Math.max(d.indexOf('Lv 1'), d.indexOf('Cấp 1'));
    return i >= 0 ? d.substring(i) : d;
}

/** One special effect of a tower for its Info window (views/TowerInfoWindow.ts). */
export interface TowerEffectInfo {
    id: string;
    name: string;
    locked: boolean;
    /** Chance per hit (%), null when locked. */
    chance: number | null;
    /** What it does now, where its chance comes from, what to research next. */
    lines: string[];
}

/** The special effects of a tower level: unlocked or not, chance, effect level and what they do on this tower. */
export function towerEffectInfos(towerId: string, towerLevel: number, unlockedFn: (id: string) => boolean): TowerEffectInfo[] {
    const tower = ConfigMgr.towerDef(towerId);
    if (!tower) return [];
    const lv = tower.levels[Math.max(0, Math.min(tower.levels.length - 1, towerLevel - 1))];
    const out: TowerEffectInfo[] = [];
    for (const e of (lv.effects || [])) {
        const def = ConfigMgr.towerEffectDef(e.id);
        if (!def) continue;
        const techs = (ConfigMgr.research.techs as any[]).filter(t => { const f = effectOfTech(t); return f && f.id === e.id; });
        const unlockTech = techs.find(t => effectOfTech(t)!.kind === 'unlock');
        if (!unlockedFn(e.id)) {
            out.push({ id: e.id, name: def.name, locked: true, chance: null, lines: [
                def.description,
                L('STR_EI_UNLOCK_WITH', { name: unlockTech ? unlockTech.name : def.name }).trim(),
                L('STR_EI_AT_LV1_TOWER', { text: EffectScaling.describe(resolve(e.id, 1, 0, towerLevel)) }).trim(),
            ] });
            continue;
        }
        const level = Math.min(EffectScaling.maxLevel, rm().buff('lvl:effect:' + e.id));
        const mastery = rm().buff('effectMastery:' + e.id);
        const ch = effectChance(e.id, rm().buff('effect:' + e.id), tower, towerLevel);
        const lines = [
            level > 0 ? EffectScaling.describe(resolve(e.id, level, mastery, towerLevel)) : L('STR_EI_LEVEL0').trim(),
            L('STR_EI_LEVEL', { lv: level, max: EffectScaling.maxLevel, m: mastery }),
            L('STR_TI_CHANCE_FROM', { text: ch.text }),
        ];
        // What to research next for this effect.
        const next = techs.filter(t => effectOfTech(t)!.kind !== 'unlock').find(t => rm().techLevel(t.id) < t.maxLevel);
        lines.push((next ? L('STR_EI_NEXT_TECH', { name: next.name, lv: rm().techLevel(next.id), max: next.maxLevel }) : L('STR_EI_FULL')).trim());
        const ps = passivesOf(e.id);
        if (ps.length) lines.push(L('STR_EI_HERO_PASSIVES', { list: ps.join(', ') }).trim());
        out.push({ id: e.id, name: def.name, locked: false, chance: ch.total, lines });
    }
    return out;
}

/** Note under the effect list of a tower window (what flat damage means). */
export function flatDamageNote(): string { return FLAT_NOTE(); }
