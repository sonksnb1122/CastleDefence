import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';

/**
 * Tower effects grow with their research (effects.json "effectScaling" and each effect's "scaling"):
 *  - level 1-10 = levels of the effect's two chance technologies; it raises the flat damage / debuff value;
 *  - Mastery 0-3 (the Mastery technology) adds the "mastery" fields one by one (Mastery 3 = the full effect);
 *  - some hero passives change the numbers too (see PASSIVES_IN_RESOLVE).
 * resolve() returns a copy of the effect with every number worked out (and its own status copy for
 * status effects), cached per effect / level / mastery / tower level / passives.
 */
export interface EffectCtx {
    level: number;
    mastery: number;
    /** Level of the technology under the Mastery (research "effectPlus:<id>"), 0 = none. */
    plus?: number;
    /** Level of the Tier 4 technology of the effect (research "effectT4:<id>", scaling "tier4"), 0 = none. */
    t4?: number;
    towerLevel: number;
    /** True when a hero owns this passive (skills.json id). */
    has: (passiveId: string) => boolean;
}

/** Passives that change the resolved numbers (the others act in CombatManager during the fight). */
const PASSIVES_IN_RESOLVE = ['p_skewer', 'p_bitter_cold', 'p_overload', 'p_tremor', 'p_sunder'];

export function passiveParams(id: string): any {
    const p = ConfigMgr.passiveDef(id);
    return (p && p.params) || {};
}

export class EffectScaling {
    private static cache = new Map<string, any>();

    static get maxLevel(): number { const s = ConfigMgr.effects.effectScaling; return (s && s.levels) || 10; }

    static towerLevelMul(towerLevel: number): number {
        const s = ConfigMgr.effects.effectScaling;
        const list: number[] = (s && s.towerLevelMul) || [1];
        return list[Math.max(0, Math.min(list.length - 1, towerLevel - 1))] || 1;
    }

    /** [a, b] at level 1 and at the last level, linear in between; 0 below level 1. */
    static lerp(range: number[] | undefined, level: number): number {
        if (!range || level <= 0) return 0;
        const n = EffectScaling.maxLevel;
        const l = Math.min(n, level);
        return range[0] + (range[1] - range[0]) * (n > 1 ? (l - 1) / (n - 1) : 1);
    }

    /** Clears the cache (configs reloaded). */
    static reset() { EffectScaling.cache.clear(); }

    static resolve(def: any, ctx: EffectCtx): any {
        const pas = PASSIVES_IN_RESOLVE.filter(p => ctx.has(p));
        const key = `${def.id}|${ctx.level}|${ctx.mastery}|${ctx.plus || 0}|${ctx.t4 || 0}|${ctx.towerLevel}|${pas.join(',')}`;
        const hit = EffectScaling.cache.get(key);
        if (hit) return hit;
        const out = EffectScaling.build(def, ctx, (p: string) => pas.indexOf(p) >= 0);
        EffectScaling.cache.set(key, out);
        return out;
    }

    private static build(def: any, ctx: EffectCtx, has: (p: string) => boolean): any {
        const sc = def.scaling || {};
        const out: any = Object.assign({}, def);
        delete out.scaling;
        out.level = ctx.level;
        out.mastery = ctx.mastery;
        out.plus = ctx.plus || 0;
        out.hitPct = 0;
        const base = def.kind === 'status' ? ConfigMgr.statusDef(def.statusId) : null;
        const st: any = base ? Object.assign({}, base) : null;
        let statusValueSet = false, takenSet = false;
        const apply = (o: any) => {
            if (!o) return;
            for (const k in o) {
                if (k === 'status') {
                    if (!st) continue;
                    for (const sk in o.status) {
                        st[sk] = o.status[sk];
                        if (sk === 'value') statusValueSet = true;
                        if (sk === 'physicTakenPct') takenSet = true;
                    }
                } else out[k] = o[k];
            }
        };
        apply(sc.base);
        const mastery: any[] = sc.mastery || [];
        for (let i = 0; i < Math.min(ctx.mastery, mastery.length); i++) apply(mastery[i]);
        // "plus": one entry per level of the technology under the Mastery (each entry holds the full values).
        const plus: any[] = sc.plus || [];
        if (ctx.plus && ctx.plus > 0 && plus.length) apply(plus[Math.min(ctx.plus, plus.length) - 1]);
        // "tier4": the same for a second technology (Tier 4, research "effectT4:<id>") when "plus" is taken.
        const t4: any[] = sc.tier4 || [];
        if (ctx.t4 && ctx.t4 > 0 && t4.length) apply(t4[Math.min(ctx.t4, t4.length) - 1]);
        // "flatSet" (a Mastery level): the flat damage of that level instead of the research range.
        out.flat = (out.flatSet !== undefined ? out.flatSet : EffectScaling.lerp(sc.flat, ctx.level)) * EffectScaling.towerLevelMul(ctx.towerLevel);
        if (st && sc.value && !statusValueSet) st.value = EffectScaling.lerp(sc.value, ctx.level);
        // "taken" (Grievous Wound): physical damage taken % per stack from the research level (a Mastery value wins).
        if (st && sc.taken && !takenSet) st.physicTakenPct = EffectScaling.lerp(sc.taken, ctx.level);

        // Passives that change the numbers.
        // Skewer: more enemies and a bigger share of the hit, by Piercing Bolt Mastery (params.byMastery[0..3]).
        if (def.id === 'piercing_bolt' && has('p_skewer')) {
            const list: any[] = passiveParams('p_skewer').byMastery || [];
            const bm = list[Math.min(ctx.mastery, list.length - 1)];
            if (bm) { out.maxTargets = bm.maxTargets || out.maxTargets; out.hitPct = bm.hitPct !== undefined ? bm.hitPct : out.hitPct; }
        }
        if (def.id === 'frost_explosion' && st && has('p_bitter_cold')) st.value += passiveParams('p_bitter_cold').slow || 35;
        // Overload: more Chain Lightning jumps.
        if (def.id === 'chain_lightning' && has('p_overload')) out.maxTargets = (out.maxTargets || 1) + (passiveParams('p_overload').extraTargets || 3);
        if (def.id === 'shockwave' && st && has('p_tremor')) {
            const p = passiveParams('p_tremor');
            st.duration += p.stun || 0.2;
            if (st.immuneHit) st.immuneHit = { maxHpPct: st.immuneHit.maxHpPct * (p.immuneMul || 1.5) };
            else out.flat *= p.flatMul || 1.5;
        }
        if (def.id === 'armor_break' && st && has('p_sunder')) {
            st.stacking = 'StackValue';
            st.maxStacks = passiveParams('p_sunder').maxStacks || 3;
        }
        if (st) out.status = st;
        return out;
    }

    /** One line for the tower info window: what the effect does at its current level. */
    static describe(r: any, withLevel = false): string {
        const b = EffectScaling.body(r);
        if (withLevel) return L(r.mastery > 0 ? 'STR_FX_LV_M' : 'STR_FX_LV', { lv: r.level, m: r.mastery }) + b;
        return b.charAt(0).toUpperCase() + b.substring(1);
    }

    /** Text of a resolved effect (Text.csv STR_FX_*: one sentence per effect, optional parts as their own ids). */
    private static body(r: any): string {
        const f = Math.round(r.flat);
        const st = r.status || {};
        const n = (v: number) => String(Math.round(v * 10) / 10);
        const sec = (v: number) => L('STR_FX_SEC', { n: n(v) });
        const stacks = (m: number) => m > 1 ? L('STR_FX_STACKS', { n: m }) : '';
        const hit = r.hitPct > 0 ? L('STR_FX_HITPCT', { n: r.hitPct }) : '';
        const hp = r.hpPct > 0 ? L('STR_FX_HPPCT', { n: n(r.hpPct) }) : '';
        switch (r.id) {
            case 'piercing_bolt':
                return L('STR_FX_PIERCE', { n: r.maxTargets, w: r.pathWidth || 24, f, hit, hp });
            case 'chain_lightning':
                return L('STR_FX_CHAIN', { n: r.maxTargets, first: r.firstJumpRange || r.range, range: r.range, min: r.explodedJumpMin || 0, max: r.explodedJumpMax, f, hit, hp });
            case 'bleeding_bolt':
                return L('STR_FX_WOUND', { dmg: r.hitPct > 0 ? '(' + f + ' + ' + L('STR_FX_SHOT_PCT', { n: r.hitPct }) + ')' : f, taken: n(st.physicTakenPct || 0), time: sec(st.duration), stacks: stacks(st.maxStacks) });
            case 'hunters_mark':
                return L('STR_FX_MARK', { n: n(st.value), time: sec(st.duration), stacks: stacks(st.maxStacks),
                    max: st.atMaxStacks ? L('STR_FX_MARK_MAX', { n: st.maxStacks, pct: n(st.atMaxStacks.currentHpPct) }) : '' });
            case 'frost_explosion':
                return L('STR_FX_FROST', { n: n(st.value), time: sec(st.duration) });
            case 'arcane_vulnerability':
                return L('STR_FX_ARCANE', { n: n(st.value), time: sec(st.duration), stacks: stacks(st.maxStacks),
                    chain: r.chainTargets > 0 ? L('STR_FX_ARCANE_CHAIN', { n: r.chainTargets, pct: n(r.chainDmgPct || 0) }) : L('STR_FX_ARCANE_NO_CHAIN') });
            case 'shockwave':
                return L('STR_FX_SHOCK', { f, time: sec(st.duration), imm: sec(st.immunityAfter || 0),
                    immune: st.immuneHit ? L('STR_FX_SHOCK_IMMUNE', { n: n(st.immuneHit.maxHpPct) }) : '' });
            case 'heavy_impact':
                return L('STR_FX_HEAVY', { f, hp: r.value > 0 ? L('STR_FX_HEAVY_HP', { n: n(r.value), boss: Math.round((r.bossMul !== undefined ? r.bossMul : 1 / 3) * 100),
                    cap: r.capHitMul ? L('STR_FX_HEAVY_CAP', { n: r.capHitMul }) : '', per: r.hpHitsPerEnemy > 0 ? L('STR_FX_HEAVY_PER', { n: r.hpHitsPerEnemy }) : '' }) : '' });
            case 'armor_break':
                return L('STR_FX_ARMOR', { n: n(st.value), time: sec(st.duration), stacks: st.stacking === 'StackValue' ? stacks(st.maxStacks) : '' });
        }
        return r.description || '';
    }
}
