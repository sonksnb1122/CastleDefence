import { DamageResult, DamageType, ShotInfo } from '../core/GameTypes';
import { ConfigMgr } from '../core/ConfigMgr';
import { passiveParams } from './EffectScaling';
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
        const base = shot.damage * baseMul * (1 + this.cm.buff('damage', shot.towerId) / 100);
        let normal = -Infinity, amp = 0, ampType: DamageType = 'physic';
        const open = this.cm.hasPassive('p_open_season') ? (passiveParams('p_open_season').share || 0.333) : 0;
        for (const type of shot.damageTypes) {
            let d = base * this.cm.defenseMultiplier(e, type);
            const mark = e.markBonus(shot.towerId, type, open) / 100;
            d *= 1 + mark;
            if (type === 'physic') d *= 1 - e.abilityValue('physicDamageReduction') / 100;
            if (d > normal) { normal = d; amp = mark > 0 ? d - d / (1 + mark) : 0; ampType = type; }
        }
        if (shot.isAoe) { const k = 1 - e.abilityValue('aoeReduction') / 100; normal *= k; amp *= k; }
        // Passives: Bitter Cold (Crystal vs slowed enemies), Aftershock (after a Shockwave stun).
        let more = 1;
        if (shot.towerId === 'crystal' && e.slowed && this.cm.hasPassive('p_bitter_cold')) more += (passiveParams('p_bitter_cold').crystalDamage || 15) / 100;
        if (e.aftershock > 0 && this.cm.hasPassive('p_aftershock')) more += (passiveParams('p_aftershock').damage || 50) / 100;
        normal *= more; amp *= more;
        normal += flatBonus;
        const critRate = Math.max(0, Math.min(100, shot.critRate + this.cm.buff('critRate', shot.towerId)));
        let critDamage = shot.critDamage + this.cm.buff('critDamage', shot.towerId);
        if (e.exposed > 0 && this.cm.hasPassive('p_exposed')) critDamage += passiveParams('p_exposed').critDamage || 50;
        const crit = Math.random() * 100 < critRate;
        const mul = crit ? critDamage / 100 : 1;
        const final = normal * mul;
        return { amount: Math.max(1, Math.floor(final + 1e-6)), crit, dodged: false, flat: Math.max(0, flatBonus * mul), amp: Math.max(0, amp * mul), ampType };
    }

    /** 1 - EffectiveDefense / 100, where EffectiveDefense = def * 2 - reductions (not clamped). */
    defenseMultiplier(e: Enemy, type: DamageType): number {
        const def = type === 'physic' ? e.physicDef : e.magicDef;
        const reduction = this.cm.buff(type === 'physic' ? 'enemyPhysicDefReduce' : 'enemyMagicDefReduce') + e.defReduction(type);
        const effective = def * 2 - reduction;
        return 1 - effective / 100;
    }

    /** Steps 10-12: apply to HP, check death, pay the reward once. */
    applyDamage(e: Enemy, res: DamageResult) {
        if (!e.alive) return;
        if (res.dodged) { this.cm.enemyFloat(e, 'MISS', '#cccccc', 13); return; }
        // Final damage reduction (late waves): every damage but the hero skills, which deal true damage.
        // The effect parts of the hit (Heavy Impact, Hunter's Instinct, mark bonus) shrink with it, so the wave
        // statistics still give them their share.
        if (e.finalReduce > 0 && this.cm.ctxTower !== 'skill' && !this.cm.ctxTrue) {
            const amount = this.cm.reduceFinal(e, res.amount), k = res.amount > 0 ? amount / res.amount : 1;
            res = { amount, crit: res.crit, dodged: false, flat: res.flat ? res.flat * k : res.flat, amp: res.amp ? res.amp * k : res.amp, ampType: res.ampType };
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

    /** Damage left after the enemy's final damage reduction (at least 1). */
    reduceFinal(e: Enemy, amount: number): number {
        return e.finalReduce > 0 ? Math.max(1, Math.floor(amount * (1 - e.finalReduce / 100))) : amount;
    }

    /** Skill damage: true damage (no defense, no crit), counted under "Skills" in the wave statistics. */
    skillHit(e: Enemy, amount: number, skill: any) {
        // Spell Weave: Arcane Vulnerability stacks raise skill damage by a share of their value.
        if (this.cm.hasPassive('p_spell_weave')) amount = Math.floor(amount * (1 + e.markBonus('', 'magic') * (passiveParams('p_spell_weave').share || 0.5) / 100));
        amount = this.trueDamage(e, amount);
        const prevTower = this.cm.ctxTower, prevEffect = this.cm.ctxEffect;
        this.cm.ctxTower = 'skill';
        this.cm.ctxEffect = { key: 'skill_' + skill.id, name: skill.name };
        if (!this.cm.demo) this.cm.stats.tower('skill', 'Skills');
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
        return this.trueDamage(e, e.maxHp * (e.boss ? p.bossPct : p.pct) / 100);
    }

    /** Wave statistics of one hit: HP really removed, split between the tower and its effects. */
    recordHit(e: Enemy, res: DamageResult) {
        const eff = Math.min(res.amount, Math.max(0, e.hp));
        if (eff <= 0) return;
        const st = this.cm.stats, tower = this.cm.ctxTower;
        st.damage(tower, eff);
        if (this.cm.ctxEffect) { st.effectDamage(this.cm.ctxEffect.key, this.cm.ctxEffect.name, tower, eff); return; }
        const k = eff / res.amount;
        if (res.flat && this.cm.ctxFlat.length > 0) {
            let sum = 0;
            for (const f of this.cm.ctxFlat) sum += f.amount;
            for (const f of this.cm.ctxFlat) if (sum > 0) st.effectDamage(f.key, f.name, tower, res.flat * k * f.amount / sum);
        }
        if (res.amp) {
            // Extra damage of a damage mark: Hunter's Mark (Crossbow) or Arcane Vulnerability (magic).
            const hunter = res.ampType !== 'magic';
            st.effectDamage((hunter ? 'amp_hunter_' : 'amp_arcane_') + tower, hunter ? "Hunter's Mark (bonus damage)" : 'Arcane Vulnerability (bonus damage)', tower, res.amp * k, false, true);
        }
    }

    /** Damage over time from Bleed / Burn. Goes through defense but never crits. */
    applyDot(e: Enemy, rawDamage: number, type: DamageType, statusType: string, sourceUid = 0, statusId = '', currentHpPct = 0) {
        if (!e.alive) return;
        const buff = this.cm.buff(statusType === 'bleed' ? 'bleedDamage' : 'burnDamage');
        // Hemorrhage (Bleeding Bolt Mastery 3): + a share of the current HP per tick, not reduced by defense.
        const extra = currentHpPct > 0 ? e.hp * currentHpPct / 100 * this.cm.percentHpMul(e) : 0;
        const amount = this.cm.reduceFinal(e, Math.max(1, Math.floor(rawDamage * (1 + buff / 100) * this.cm.defenseMultiplier(e, type) + extra)));
        if (!this.cm.demo) {
            const src = this.cm.towerByUid(sourceUid);
            const tower = src ? src.save.id : 'other';
            if (!src) this.cm.stats.tower('other', 'Other');
            const def = ConfigMgr.statusDef(statusId);
            const eff = Math.min(amount, Math.max(0, e.hp));
            this.cm.stats.damage(tower, eff);
            this.cm.stats.effectDamage('dot_' + (statusId || statusType), ((def && def.name) || statusType) + ' (damage over time)', tower, eff, false);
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
        const byTower = ConfigMgr.effects.percentHpCapByTower || {};
        const k = byTower[towerId] > 0 ? byTower[towerId] : ConfigMgr.effects.percentHpCapHitMul;
        return k > 0 && hitDamage > 0 ? Math.min(amount, hitDamage * k) : amount;
    }

    percentHpMul(e: Enemy): number {
        const m = ConfigMgr.effects.bossPercentHpMul;
        return e.boss && m > 0 ? m : 1;
    }
}
