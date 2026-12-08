import { L } from '../core/Loc';
import { DamageResult, DamageType, ShotInfo } from '../core/GameTypes';
import { ConfigMgr } from '../core/ConfigMgr';
import { passiveParams } from './EffectScaling';
import { EquipCombat } from './EquipCombat';
import type { Enemy } from './Enemy';
import type { CombatManager } from './CombatManager';

/**
 * The one damage pipeline: tower hits (buffs, defense, crit, marks, final reduction), flat effect damage,
 * damage over time, hero skill hits, and the wave statistics of every hit.
 *
 * Part of the battle (CombatManager): the battle state (enemies, towers, statistics, buffs) stays on the
 * CombatManager, which keeps every public method as a one-line delegation, so the towers, enemies and skills
 * (and the tests patching CombatManager.prototype) keep calling it. A new tower or enemy behaviour goes here,
 * in the service of its kind; the services call each other through `cm`.
 */
export class DamagePipeline {
    constructor(private cm: CombatManager) {}

    /**
     * The one place where tower damage is computed:
     *  1-2 base damage with damage buffs
     *  3-5 effective defense (may be negative) -> multiplier -> normal damage
     *      (for physic+magic towers the higher of the two results is used)
     *  6-7 critical roll and multiplier
     *  8-9 floor, minimum 1
     */
    computeDamage(shot: ShotInfo, e: Enemy, baseMul = 1, flatBonus = 0): DamageResult {
        const rm = this.cm.rm;
        if (Math.random() * 100 < e.abilityValue('dodge')) return { amount: 0, crit: false, dodged: true };
        // Equipment damage % (vs elites / bosses / armored / far, impact / splash) is added to the damage buffs.
        const base = shot.damage * baseMul * (1 + (this.cm.buff('damage', shot.towerId) + this.equipDamagePct(shot, e)) / 100);
        const pen = shot.eq ? shot.eq.armorPen || 0 : 0;
        let normal = -Infinity, amp = 0, ampType: DamageType = 'physic';
        let parts: Array<{ key: string; name: string; pct: number }> = [];
        for (const type of shot.damageTypes) {
            let d = base * this.cm.defenseMultiplier(e, type, pen);
            const src = this.ampSources(e, shot.towerId, type);
            let pct = 0;
            for (const p of src) pct += p.pct;
            const mark = pct / 100;
            d *= 1 + mark;
            if (type === 'physic') d *= 1 - e.abilityValue('physicDamageReduction') / 100;
            if (d > normal) { normal = d; amp = mark > 0 ? d - d / (1 + mark) : 0; ampType = type; parts = src; }
        }
        if (shot.isAoe) { const k = 1 - e.abilityValue('aoeReduction') / 100; normal *= k; amp *= k; }
        // Passives: Bitter Cold (Crystal vs slowed enemies), Aftershock (after a Shockwave stun).
        let more = 1;
        if (e.aftershock > 0 && this.cm.hasPassive('p_aftershock')) more += (passiveParams('p_aftershock').damage || 50) / 100;
        normal *= more; amp *= more;
        // Crossbow: its marks (Hunter's Mark, Grievous Wound) raise the effect bonus of the hit too (Focus Takedown,
        // Hunter's Instinct); the other towers' flat bonus (Heavy Impact) is not raised.
        if (shot.towerId === 'crossbow' && flatBonus > 0 && parts.length) {
            let pct = 0;
            for (const p of parts) pct += p.pct;
            amp += flatBonus * pct / 100;
            flatBonus *= 1 + pct / 100;
        }
        normal += flatBonus;
        const critRate = Math.max(0, Math.min(100, shot.critRate + this.cm.buff('critRate', shot.towerId) + (shot.eq ? shot.eq.critRate || 0 : 0)));
        let critDamage = shot.critDamage + this.cm.buff('critDamage', shot.towerId);
        if (e.exposed > 0 && this.cm.hasPassive('p_exposed')) critDamage += passiveParams('p_exposed').critDamage || 50;
        const crit = Math.random() * 100 < critRate;
        const mul = crit ? critDamage / 100 : 1;
        const final = normal * mul;
        const ampAll = Math.max(0, amp * mul);
        let sum = 0;
        for (const p of parts) sum += p.pct;
        const ampParts = sum > 0 ? parts.map(p => ({ key: p.key, name: p.name, amount: ampAll * p.pct / sum })) : undefined;
        return { amount: Math.max(1, Math.floor(final + 1e-6)), crit, dodged: false, flat: Math.max(0, flatBonus * mul), amp: ampAll, ampType, ampParts };
    }

    /**
     * Extra damage taken (%) by an enemy from a tower hit of one damage type, by source: Hunter's Mark and Grievous
     * Wound (Crossbow damage, its effects too) and Arcane Vulnerability (magic).
     */
    ampSources(e: Enemy, towerId: string, type: DamageType): Array<{ key: string; name: string; pct: number }> {
        const out: Array<{ key: string; name: string; pct: number }> = [];
        for (const s of e.statuses) {
            if (s.def.type === 'mark') {
                if (s.def.towerIds && s.def.towerIds.indexOf(towerId) >= 0) out.push({ key: 'amp_hunter_' + towerId, name: L('STR_ST_MARK_BONUS'), pct: s.value * s.stacks });
                else if (s.def.damageTypes && s.def.damageTypes.indexOf(type) >= 0) out.push({ key: 'amp_arcane_' + towerId, name: L('STR_ST_ARCANE_BONUS'), pct: s.value * s.stacks });
            } else if (s.def.type === 'bleed' && towerId === 'crossbow' && s.def.physicTakenPct > 0) {
                out.push({ key: 'amp_wound_crossbow', name: L('STR_ST_WOUND_TAKEN'), pct: s.def.physicTakenPct * s.stacks });
            }
        }
        // Bitter Cold: a Crystal effect hit (ctxEffect set) on an enemy slowed in the last `time` s.
        if (towerId === 'crystal' && this.cm.ctxEffect && e.chilled > 0 && this.cm.hasPassive('p_bitter_cold'))
            out.push({ key: 'bitter_cold', name: L('STR_ST_BITTER_COLD'), pct: passiveParams('p_bitter_cold').effectDamage || 50 });
        return out;
    }

    /**
     * Points of the final damage reduction a hit ignores: Crossbow with Piercing Shot (p_long_shot "ignoreFinal")
     * and Cull the Weak (p_prey "steps" [hp % under, points] on a normal enemy with little HP left).
     */
    finalIgnore(e: Enemy, towerId: string): number {
        if (towerId !== 'crossbow') return 0;
        let v = 0;
        if (this.cm.hasPassive('p_long_shot')) v += passiveParams('p_long_shot').ignoreFinal || 20;
        if (!e.boss && this.cm.hasPassive('p_prey')) {
            let best = 0;
            const hpPct = e.hp / Math.max(1, e.maxHp) * 100;
            for (const [under, pts] of (passiveParams('p_prey').steps || [])) if (hpPct < under) best = Math.max(best, pts);
            v += best;
        }
        return v;
    }

    /**
     * Equipment damage % of a hit (shot.eq): damageVsElite (mutants and bosses), damageVsBoss, damageVsArmored
     * (physical defense >= equipment.json combat.armoredDef), damageVsFar (outer half of the tower's range),
     * impactDamage (the enemy hit directly) and splashDamage (the others of the explosion; ctxPrimary).
     */
    equipDamagePct(shot: ShotInfo, e: Enemy): number {
        const q = shot.eq;
        if (!q) return 0;
        let v = shot.setPct || 0;
        // Crater Maker (catapult_siege 3/5): enemies at the center of the impact take more.
        const c = this.cm.ctxCenter;
        if (c && !this.cm.ctxEffect) { const dx = e.x - c.x, dy = e.y - c.y; if (dx * dx + dy * dy <= c.r * c.r) v += c.pct; }
        if (q.damageVsElite && (e.mutant || e.boss)) v += q.damageVsElite;
        if (q.damageVsBoss && e.boss) v += q.damageVsBoss;
        if (q.damageVsArmored && EquipCombat.armored(e)) v += q.damageVsArmored;
        if (q.damageVsFar && shot.from) {
            const dx = e.x - shot.from.x, dy = e.y - shot.from.y, half = shot.from.range / 2;
            if (dx * dx + dy * dy > half * half) v += q.damageVsFar;
        }
        const primary = this.cm.ctxPrimary;
        if (primary && !this.cm.ctxEffect) {
            if (e === primary) v += q.impactDamage || 0;
            else v += q.splashDamage || 0;
        }
        return v;
    }

    /**
     * 1 - EffectiveDefense / 100, where EffectiveDefense = def * 2 - reductions (not clamped). `pen`: equipment
     * armor penetration, % of the enemy's defense ignored (before the reductions).
     */
    defenseMultiplier(e: Enemy, type: DamageType, pen = 0): number {
        let def = type === 'physic' ? e.physicDef : e.magicDef;
        if (pen > 0 && def > 0) def *= Math.max(0, 1 - pen / 100);
        const reduction = this.cm.buff(type === 'physic' ? 'enemyPhysicDefReduce' : 'enemyMagicDefReduce') + e.defReduction(type);
        const effective = def * 2 - reduction;
        return 1 - effective / 100;
    }

    /** Steps 10-12: apply to HP, check death, pay the reward once. */
    applyDamage(e: Enemy, res: DamageResult) {
        if (!e.alive) return;
        if (res.dodged) { this.cm.enemyFloat(e, L('STR_FL_MISS'), '#cccccc', 13); return; }
        // Final damage reduction (late waves): every damage but the hero skills, which deal true damage.
        // The effect parts of the hit (Heavy Impact, Hunter's Instinct, mark bonus) shrink with it, so the wave
        // statistics still give them their share.
        // Crossbow effect damage (Piercing Bolt flat, Hemorrhage, ...): raised by its marks like its hits
        // (computeDamage results already are: they carry ampParts).
        if ((this.cm.ctxTower === 'crossbow' || (this.cm.ctxTower === 'crystal' && this.cm.ctxEffect)) && !res.ampParts && !this.cm.ctxTrue && res.amount > 0) res = this.ampEffect(e, res, this.cm.ctxTower);
        if (e.finalReduce > 0 && this.cm.ctxTower !== 'skill' && !this.cm.ctxTrue) {
            const amount = this.cm.reduceFinal(e, res.amount, this.cm.ctxTower), k = res.amount > 0 ? amount / res.amount : 1;
            res = { amount, crit: res.crit, dodged: false, flat: res.flat ? res.flat * k : res.flat, amp: res.amp ? res.amp * k : res.amp, ampType: res.ampType,
                ampParts: res.ampParts ? res.ampParts.map(p => ({ key: p.key, name: p.name, amount: p.amount * k })) : undefined };
        }
        if (!this.cm.demo && this.cm.ctxTower) this.cm.recordHit(e, res);
        const shielded = e.shieldHp > 0;
        const died = e.takeDamage(res.amount);
        // Crits: red, bigger, with a thick outline so they look bold. Light blue: absorbed by a spell shield.
        if (shielded) this.cm.enemyFloat(e, res.amount + (res.crit ? '!' : ''), '#8fd8ff', res.crit ? 17 : 14);
        else if (res.crit) this.cm.enemyFloat(e, res.amount + '!', '#ff3030', 19, 3);
        else this.cm.enemyFloat(e, String(res.amount), '#ffffff', 15);
        if (died) this.cm.onEnemyKilled(e);
    }

    /**
     * An effect hit raised by the marks of its tower, with its parts: Crossbow (Hunter's Mark, Grievous Wound) or
     * Crystal (Arcane Vulnerability, Bitter Cold).
     */
    ampEffect(e: Enemy, res: DamageResult, towerId: string): DamageResult {
        const src = towerId === 'crystal' ? this.ampSources(e, 'crystal', 'magic') : this.ampSources(e, 'crossbow', 'physic').filter(p => p.key.indexOf('amp_arcane') < 0);
        let pct = 0;
        for (const p of src) pct += p.pct;
        if (pct <= 0) return res;
        const amount = Math.max(1, Math.floor(res.amount * (1 + pct / 100)));
        const amp = amount - res.amount;
        return { amount, crit: res.crit, dodged: res.dodged, flat: res.flat, amp, ampType: 'physic', ampParts: src.map(p => ({ key: p.key, name: p.name, amount: amp * p.pct / pct })) };
    }

    /** Damage left after the enemy's final damage reduction (at least 1), less the points this tower ignores. */
    reduceFinal(e: Enemy, amount: number, towerId = ''): number {
        const fr = Math.max(0, e.finalReduce - this.finalIgnore(e, towerId));
        return fr > 0 ? Math.max(1, Math.floor(amount * (1 - fr / 100))) : amount;
    }

    /** Skill damage: true damage (no defense, no crit), counted under "Skills" in the wave statistics. */
    skillHit(e: Enemy, amount: number, skill: any) {
        amount = this.trueDamage(e, amount);
        const prevTower = this.cm.ctxTower, prevEffect = this.cm.ctxEffect;
        this.cm.ctxTower = 'skill';
        this.cm.ctxEffect = { key: 'skill_' + skill.id, name: skill.name };
        if (!this.cm.demo) this.cm.stats.tower('skill', L('STR_SKILLS'));
        this.cm.applyDamage(e, { amount, crit: false, dodged: false });
        this.cm.ctxTower = prevTower;
        this.cm.ctxEffect = prevEffect;
    }

    /**
     * True damage (hero skills, Ballista): through defense and the final reduction, at most the enemy's max HP
     * ("trueDamageMaxHpPct" of skills.json, 100), less the Gift from Death of a late boss.
     */
    trueDamage(e: Enemy, amount: number): number {
        const cap = e.maxHp * (ConfigMgr.skills.trueDamageMaxHpPct || 100) / 100;
        return Math.max(1, Math.floor(Math.min(amount, cap) * (1 - e.gift / 100)));
    }

    /** Ballista bolt: "maxHpPct" % of the max HP ("bossPct" for a boss) as true damage (cap and Gift from Death). */
    ballistaDamage(shot: ShotInfo, e: Enemy): number {
        const p = shot.maxHpPct!;
        // Equipment: the damage % of the hit; true damage ignores armor, so armor penetration adds its % against
        // armored targets instead.
        let pct = this.equipDamagePct(shot, e);
        if (shot.eq && shot.eq.armorPen && EquipCombat.armored(e)) pct += shot.eq.armorPen;
        return this.trueDamage(e, e.maxHp * (e.boss ? p.bossPct : p.pct) / 100 * (1 + pct / 100));
    }

    /** Wave statistics of one hit: HP really removed, split between the tower and its effects. */
    recordHit(e: Enemy, res: DamageResult) {
        const eff = Math.min(res.amount, Math.max(0, e.hp));
        if (eff <= 0) return;
        const st = this.cm.stats, tower = this.cm.ctxTower;
        st.damage(tower, eff);
        const k = eff / res.amount;
        if (this.cm.ctxEffect) {
            // An effect hit: its mark bonus (Crossbow) counted apart.
            let ampSum = 0;
            if (res.ampParts) for (const p of res.ampParts) if (p.amount > 0) { st.effectDamage(p.key, p.name, tower, p.amount * k, false, true); ampSum += p.amount * k; }
            st.effectDamage(this.cm.ctxEffect.key, this.cm.ctxEffect.name, tower, Math.max(0, eff - ampSum));
            return;
        }
        if (res.flat && this.cm.ctxFlat.length > 0) {
            let sum = 0;
            for (const f of this.cm.ctxFlat) sum += f.amount;
            for (const f of this.cm.ctxFlat) if (sum > 0) st.effectDamage(f.key, f.name, tower, res.flat * k * f.amount / sum);
        }
        if (res.ampParts) {
            // Extra damage of the damage marks, by source (DamagePipeline.ampSources).
            for (const p of res.ampParts) if (p.amount > 0) st.effectDamage(p.key, p.name, tower, p.amount * k, false, true);
        } else if (res.amp) {
            // Extra damage of a damage mark: Hunter's Mark (Crossbow) or Arcane Vulnerability (magic).
            const hunter = res.ampType !== 'magic';
            st.effectDamage((hunter ? 'amp_hunter_' : 'amp_arcane_') + tower, hunter ? L('STR_ST_MARK_BONUS') : L('STR_ST_ARCANE_BONUS'), tower, res.amp * k, false, true);
        }
    }

    /** Damage over time from Bleed / Burn. Goes through defense but never crits. */
    applyDot(e: Enemy, rawDamage: number, type: DamageType, statusType: string, sourceUid = 0, statusId = '', currentHpPct = 0) {
        if (!e.alive) return;
        const buff = this.cm.buff(statusType === 'bleed' ? 'bleedDamage' : 'burnDamage');
        // Status "currentHpPctPerTick": + a share of the current HP per tick, not reduced by defense (no effect uses it now).
        const extra = currentHpPct > 0 ? e.hp * currentHpPct / 100 * this.cm.percentHpMul(e) : 0;
        const src = this.cm.towerByUid(sourceUid);
        let raw: DamageResult = { amount: Math.max(1, Math.floor(rawDamage * (1 + buff / 100) * this.cm.defenseMultiplier(e, type) + extra)), crit: false, dodged: false };
        // Crossbow damage over time (Grievous Wound): raised by its marks too.
        if (src && src.save.id === 'crossbow') raw = this.ampEffect(e, raw, 'crossbow');
        const amount = this.cm.reduceFinal(e, raw.amount, src ? src.save.id : '');
        if (!this.cm.demo) {
            const tower = src ? src.save.id : 'other';
            if (!src) this.cm.stats.tower('other', L('STR_ST_OTHER'));
            const def = ConfigMgr.statusDef(statusId);
            const eff = Math.min(amount, Math.max(0, e.hp));
            this.cm.stats.damage(tower, eff);
            const k = raw.amount > 0 ? eff / raw.amount : 0;
            let ampSum = 0;
            if (raw.ampParts) for (const p of raw.ampParts) if (p.amount > 0) { this.cm.stats.effectDamage(p.key, p.name, tower, p.amount * k, false, true); ampSum += p.amount * k; }
            this.cm.stats.effectDamage('dot_' + (statusId || statusType), L('STR_ST_DOT', { name: (def && def.name) || statusType }), tower, Math.max(0, eff - ampSum), false);
        }
        const died = e.takeDamage(amount);
        this.cm.enemyFloat(e, String(amount), statusType === 'bleed' ? '#ff7a7a' : '#ffa64d', 13);
        if (died) this.cm.onEnemyKilled(e);
    }

    /** Flat effect damage: through defense (the best of the shot's damage types), never a crit. */
    flatHit(e: Enemy, amount: number, types: DamageType[]): DamageResult {
        let m = 0;
        for (const t of types) m = Math.max(m, this.cm.defenseMultiplier(e, t));
        return { amount: Math.max(1, Math.floor(amount * m)), crit: false, dodged: false };
    }

    /** Damage dealt by an effect on its own (Bleed burst, stun-immune hit): shown as a red number, counted for that effect. */
    hitAsEffect(e: Enemy, amount: number, key: string, name: string, towerId: string, big = true) {
        const prevTower = this.cm.ctxTower, prevEffect = this.cm.ctxEffect;
        this.cm.ctxTower = towerId || prevTower;
        this.cm.ctxEffect = { key, name };
        if (!this.cm.demo && this.cm.ctxTower) this.cm.stats.trigger(key, name, this.cm.ctxTower, true);
        this.cm.applyDamage(e, { amount, crit: big, dodged: false });
        this.cm.ctxTower = prevTower;
        this.cm.ctxEffect = prevEffect;
    }

    /** Effects based on a share of the HP (Heavy Impact, Bleed burst, Hunter's Mark x5, stun-immune hit) are weaker on bosses (effects.json "bossPercentHpMul"). */
    /**
     * Damage based on a share of the HP is limited to effects.json "percentHpCapHitMul" times the damage of
     * the hit that caused it ("percentHpCapByTower" overrides it per tower) (before defense), so enemy HP keeps mattering in the late waves.
     */
    capPercentHp(amount: number, hitDamage: number, towerId = ''): number {
        // A tower listed with 0 (Catapult) has no limit.
        const byTower = ConfigMgr.effects.percentHpCapByTower || {};
        const k = byTower[towerId] !== undefined ? byTower[towerId] : ConfigMgr.effects.percentHpCapHitMul;
        return k > 0 && hitDamage > 0 ? Math.min(amount, hitDamage * k) : amount;
    }

    percentHpMul(e: Enemy): number {
        const m = ConfigMgr.effects.bossPercentHpMul;
        return e.boss && m > 0 ? m : 1;
    }
}
