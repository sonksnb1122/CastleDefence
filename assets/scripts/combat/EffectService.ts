import { ShotInfo } from '../core/GameTypes';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { passiveParams } from './EffectScaling';
import type { Enemy } from './Enemy';
import type { CombatManager } from './CombatManager';

/**
 * What happens when a tower shot lands: the explosion, the special effects of the towers (effects.json:
 * Heavy Impact, Hunter's Mark, statuses, chains, Arcane Rupture...) and the passives that change them.
 *
 * Part of the battle (CombatManager): the battle state (enemies, towers, statistics, buffs) stays on the
 * CombatManager, which keeps every public method as a one-line delegation, so the towers, enemies and skills
 * (and the tests patching CombatManager.prototype) keep calling it. A new tower or enemy behaviour goes here,
 * in the service of its kind; the services call each other through `cm`.
 */
export class EffectService {
    constructor(private cm: CombatManager) {}

    /**
     * Ballista bolt: only its target, a share of the max HP as true damage (DamagePipeline.ballistaDamage):
     * no defense, no final reduction, no effect, no crit.
     */
    ballistaHit(shot: ShotInfo, x: number, y: number, primary: Enemy | null) {
        this.cm.impactFx(shot, x, y, primary);
        const ok = !!primary && primary.alive;
        if (!this.cm.demo) this.cm.stats.shot(shot.towerId, ok);
        if (!ok) return;
        this.cm.ctxTower = shot.towerId;
        this.cm.ctxEffect = null;
        this.cm.ctxTrue = true;
        this.cm.applyDamage(primary!, { amount: this.cm.ballistaDamage(shot, primary!), crit: false, dodged: false });
        this.cm.ctxTrue = false;
    }

    /**
     * Explosion at (x,y): every living enemy whose center is inside the radius
     * takes full damage exactly once. Damage and crits are rolled per enemy.
     */
    explode(shot: ShotInfo, x: number, y: number, primary: Enemy | null, projCfg: any) {
        if (shot.maxHpPct) { this.ballistaHit(shot, x, y, primary); return; }
        const hit: Enemy[] = [];
        const r2 = shot.explosionRange * shot.explosionRange;
        const noFlying = !this.cm.hitsFlying(shot.towerId);
        for (const e of this.cm.enemies) {
            if (!e.alive || (noFlying && e.flying)) continue;
            const dx = e.x - x, dy = e.y - y;
            if (e === primary || dx * dx + dy * dy <= r2) hit.push(e);
        }
        this.cm.impactFx(shot, x, y, primary);
        const tower = this.cm.towerByUid(shot.towerUid);
        const st = this.cm.demo ? null : this.cm.stats;
        if (st) st.shot(shot.towerId, hit.length > 0);
        this.cm.ctxTower = shot.towerId;
        // "effectChance" (Arcane Mastery research, heroes) adds percentage points on top of the effect's
        // own chance and above its cap: a researched effect at 50% becomes 75% with +25%.
        const extra = this.cm.buff('effectChance', shot.towerId);
        const chance = (ef: any) => ef.unlocked || ef.chance > 0 ? Math.min(100, Math.min(ef.maxChance || 100, ef.chance) + extra) : 0;
        const ready = (ef: any) => !tower || !(tower.effectCooldowns[ef.id] > 0);
        const used = (ef: any) => { if (tower && ef.cooldown > 0) tower.effectCooldowns[ef.id] = ef.cooldown; };
        const statusCount: { [id: string]: number } = {};
        const hitDamage = shot.damage * (1 + this.cm.buff('damage', shot.towerId) / 100);

        for (const e of hit) {
            // Pre-damage effects (Heavy Impact: flat bonus, or a share of the max HP with Mastery).
            let bonus = 0;
            this.cm.ctxFlat.length = 0;
            for (const ef of shot.effects) {
                if (ef.kind === 'bonusMaxHp' && ready(ef) && Math.random() * 100 < chance(ef)) {
                    const b = this.cm.heavyBonus(ef, shot, e);
                    bonus += b;
                    if (st) { st.trigger(ef.id, ef.name, shot.towerId, true); this.cm.ctxFlat.push({ key: ef.id, name: ef.name, amount: b }); }
                }
            }
            const mb = this.cm.markHpBonus(shot, e);
            if (mb > 0) {
                bonus += mb;
                if (st) { st.trigger('hunter_full', "Hunter's Mark at full stacks (current HP)", shot.towerId, true); this.cm.ctxFlat.push({ key: 'hunter_full', name: "Hunter's Mark at full stacks (current HP)", amount: mb }); }
            }
            this.cm.applyDamage(e, this.cm.computeDamage(shot, e, 1, bonus));
            this.cm.ctxFlat.length = 0;
            if (!e.alive) continue;
            // Post-damage effects: status effects on the enemies that were hit.
            this.cm.rollStatuses(shot, e, statusCount, chance, ready, hitDamage);
        }
        for (const ef of shot.effects) if (ef.kind === 'status' && statusCount[ef.id]) used(ef);

        // Chain / pierce: jumps from the impact point to enemies that were not hit yet.
        for (const ef of shot.effects) {
            // "fromImpact" (Chain Lightning): the lightning jumps from the impact point even when the shot hit no enemy.
            if (ef.kind !== 'chain' || !ready(ef) || (hit.length === 0 && !ef.fromImpact)) continue;
            if (Math.random() * 100 >= chance(ef)) continue;
            used(ef);
            if (!this.cm.demo) G.main.playSfx(shot.damageTypes[0] === 'magic' ? 'fx_lightning' : 'hit_' + shot.towerId);
            let jumped = false;
            const lightning = ef.id === 'chain_lightning';
            const conductor = lightning && this.cm.hasPassive('p_conductor');
            const overload = lightning && this.cm.hasPassive('p_overload') ? (passiveParams('p_overload').perJump || 10) : 0;
            const skewer = ef.id === 'piercing_bolt' && this.cm.hasPassive('p_skewer');
            // Arcane Vulnerability (technology under its Mastery): lands on the first jumps too, and the jumps hit harder.
            const arc = lightning ? shot.effects.find(x => x.id === 'arcane_vulnerability') : null;
            const arcTargets = arc && ready(arc) ? arc.chainTargets || 0 : 0;
            const jumpMul = 1 + (arc ? arc.chainDmgPct || 0 : 0) / 100;
            let fromX = x, fromY = y;
            // First jump of Chain Lightning: from the impact, past the explosion (its enemies are already hit):
            // "firstJumpRange" + "firstJumpExplosionPct" % of the explosion radius; the next jumps: "range".
            const firstRange = ef.firstJumpRange ? ef.firstJumpRange + shot.explosionRange * (ef.firstJumpExplosionPct || 0) / 100 : ef.range;
            // From the 2nd jump, Chain Lightning can also jump back to an enemy of the explosion (not one it already
            // struck) between "explodedJumpMin" and "explodedJumpMax" px.
            const exploded = ef.explodedJumpMax ? hit.slice() : null;
            for (let n = 0; n < (ef.maxTargets || 1); n++) {
                const next = n > 0 && exploded
                    ? this.cm.nextJump(hit, fromX, fromY, ef.range, conductor, exploded, ef.explodedJumpMin || 0, ef.explodedJumpMax)
                    : this.cm.nextJump(hit, fromX, fromY, n === 0 ? firstRange : ef.range, conductor);
                if (!next) break;
                hit.push(next);
                this.cm.lineFx(fromX, fromY, next.x, next.y, shot.damageTypes[0] === 'magic' ? '#9fe8ff' : '#ffffff');
                fromX = next.x; fromY = next.y;
                jumped = true;
                // Flat damage (through defense, no crit), or a share of the hit with Mastery, whichever is bigger.
                // Overload: every jump deals perJump % more (of the hit: + perJump points).
                const k = (1 + overload * n / 100) * jumpMul;
                const flat = this.cm.flatHit(next, ef.flat * k, shot.damageTypes);
                const share = ef.hitPct > 0 ? this.cm.computeDamage(shot, next, (ef.hitPct + overload * n) / 100 * jumpMul, this.cm.markHpBonus(shot, next)) : null;
                this.cm.ctxEffect = { key: ef.id, name: ef.name };
                this.cm.applyDamage(next, share && share.amount > flat.amount ? share : flat);
                this.cm.ctxEffect = null;
                if (!next.alive) continue;
                if (conductor && next.slowed) this.cm.stunFor(next, passiveParams('p_conductor').stun || 0.3, shot.towerUid);
                if (arc && n < arcTargets && Math.random() * 100 < chance(arc)) {
                    const def = arc.status || ConfigMgr.statusDef(arc.statusId);
                    const landed = this.cm.applyStatusFromTower(next, def, shot.towerUid, hitDamage);
                    if (st && landed === 'landed') st.trigger(arc.id, arc.name + ' (chain)', shot.towerId);
                }
                // Skewer: the pierced enemies can get the Crossbow's status effects too.
                // (their own count: the shot's status limits are for the explosion targets).
                if (skewer) this.cm.rollStatuses(shot, next, {}, chance, ready, hitDamage);
            }
            if (st && jumped) st.trigger(ef.id, ef.name, shot.towerId, true);
        }
        this.cm.ctxTower = '';
        if (!this.cm.demo) {
            // Catapult stones crash down (explode), the other towers have their own hit sound.
            if (shot.towerId === 'catapult') G.main.playSfx('explode');
            else G.main.playSfx('hit_' + shot.towerId, shot.isAoe ? 'explode' : 'hit');
        }
    }

    /** Heavy Impact bonus: flat (after defense), or a share of the max HP (Mastery) when bigger; Crusher / Giant Slayer passives. */
    heavyBonus(ef: any, shot: ShotInfo, e: Enemy): number {
        let pct = 0;
        // "bossMul" (Mastery levels / the technology under it): share of the HP part on bosses, instead of the default.
        const hpMul = e.boss && ef.bossMul !== undefined ? ef.bossMul : this.cm.percentHpMul(e);
        // Crusher: on an enemy with Armor Break or stunned, the max HP share is doubled (3% -> 6%) and its limit
        // goes up to 15 hits (skills.json p_crusher "hpMul" / "capHitMul").
        const crush = (e.armorBroken || e.stunned) && this.cm.hasPassive('p_crusher') ? passiveParams('p_crusher') : null;
        const value = (ef.value || 0) * (crush ? crush.hpMul || 2 : 1);
        const capHits = ef.capHitMul ? Math.max(ef.capHitMul, crush ? crush.capHitMul || 15 : 0) : 0;
        if (value > 0) pct = Math.min(capHits ? shot.damage * capHits : (ef.cap || Infinity), e.maxHp * value / 100 * hpMul);
        // The flat bonus goes through defense (best of the shot's damage types) like the other flat effect damage;
        // the share of the max HP (Mastery) does not.
        const flat = ef.flat > 0 ? this.cm.flatHit(e, ef.flat, shot.damageTypes).amount : 0;
        let b = Math.max(flat, pct);
        if (e.boss && this.cm.hasPassive('p_giant_slayer')) b *= passiveParams('p_giant_slayer').bossMul || 1.5;
        return b;
    }

    /** Rolls the status effects of a shot on one enemy (explosion targets, and pierced enemies with Skewer). */
    rollStatuses(shot: ShotInfo, e: Enemy, statusCount: { [id: string]: number }, chance: (ef: any) => number, ready: (ef: any) => boolean, hitDamage: number) {
        const st = this.cm.demo ? null : this.cm.stats;
        for (const ef of shot.effects) {
            if (ef.kind !== 'status' || !ready(ef) || !e.alive) continue;
            if ((statusCount[ef.id] || 0) >= (ef.maxTargets || 1)) continue;
            if (Math.random() * 100 >= chance(ef)) continue;
            const def = ef.status || ConfigMgr.statusDef(ef.statusId);
            const wasSlowed = e.slowed;
            // Bleed: flat damage per second per stack (+ a share of the hit with Mastery).
            const value = def.type === 'bleed' ? (ef.flat || 0) + hitDamage * (ef.hitPct || 0) / 100 : undefined;
            const landed = this.cm.applyStatusFromTower(e, def, shot.towerUid, hitDamage, value);
            if (st) { if (landed === 'landed') st.trigger(ef.id, ef.name, shot.towerId); else if (landed === 'resisted') st.resist(ef.id, ef.name, shot.towerId); }
            if (!statusCount[ef.id] && !this.cm.demo) this.cm.effectSfx(def.id);
            statusCount[ef.id] = (statusCount[ef.id] || 0) + 1;
            if (landed === 'resisted') continue;
            if (def.type === 'stun') {
                // Shockwave: flat damage on every enemy it reaches (stunned or immune).
                if (ef.flat > 0 && e.alive) this.cm.hitAsEffect(e, this.cm.flatHit(e, ef.flat, shot.damageTypes).amount, ef.id + '_flat', ef.name + ' (damage)', shot.towerId, false);
                // Aftershock: 7 s of extra damage from the stun, started again by every new stun.
                if (landed === 'landed' && this.cm.hasPassive('p_aftershock')) e.aftershock = passiveParams('p_aftershock').time || 7;
            }
            // Exposed: 7 s of extra crit damage from every Armor Break that lands (new or refreshed).
            if (def.type === 'armorBreak' && landed === 'landed' && this.cm.hasPassive('p_exposed')) e.exposed = passiveParams('p_exposed').time || 7;
            if (landed !== 'landed' || !e.alive) continue;
            if (def.id === 'slow' && this.cm.hasPassive('p_deep_freeze')) {
                // Deep Freeze: a slowed enemy hit by Frost again `hits` times is frozen.
                const p = passiveParams('p_deep_freeze');
                if (!wasSlowed) e.frostHits = 0;
                else if (++e.frostHits >= (p.hits || 2)) { e.frostHits = 0; this.cm.stunFor(e, p.stun || 1, shot.towerUid, 'FROZEN'); }
            }
            if (def.type === 'bleed' && ef.spread) this.cm.spreadBleed(e, def, shot.towerUid, value || 0, ef.spread);
            if (def.id === 'arcane_mark' && this.cm.hasPassive('p_arcane_rupture') && e.stacksOf(def.id) >= Math.max(1, def.maxStacks || 1)) this.cm.arcaneRupture(e, ef, shot, hitDamage);
        }
    }

    spreadBleed(e: Enemy, def: any, sourceUid: number, value: number, spread: { stacks: number; range: number }) {
        if (this.cm.spreading || e.stacksOf(def.id) < Math.max(1, def.maxStacks || 1)) return;
        this.cm.spreading = true;
        const r2 = spread.range * spread.range;
        for (const o of this.cm.enemies) {
            if (o === e || !o.alive) continue;
            if ((o.x - e.x) * (o.x - e.x) + (o.y - e.y) * (o.y - e.y) > r2) continue;
            for (let i = 0; i < spread.stacks && o.alive; i++) this.cm.applyStatusFromTower(o, def, sourceUid, 0, value);
        }
        this.cm.spreading = false;
    }

    /** Arcane Rupture: full Arcane Vulnerability stacks explode (max HP share with Mastery 3, flat before). */
    arcaneRupture(e: Enemy, ef: any, shot: ShotInfo, hitDamage: number) {
        const p = passiveParams('p_arcane_rupture');
        const full = ef.mastery >= 3;
        e.clearStatus('arcane_mark');
        const r2 = (p.range || 100) * (p.range || 100);
        this.cm.ringFxAt(e.x, e.y, p.range || 100, '#b48cff');
        for (const o of this.cm.enemies.slice()) {
            if (!o.alive || (o.x - e.x) * (o.x - e.x) + (o.y - e.y) * (o.y - e.y) > r2) continue;
            const amount = full
                ? Math.max(1, Math.floor(this.cm.capPercentHp(o.maxHp * (p.maxHpPct || 4) / 100 * this.cm.percentHpMul(o), hitDamage, shot.towerId)))
                : this.cm.flatHit(o, ef.flat || 0, ['magic']).amount;
            this.cm.hitAsEffect(o, amount, 'arcane_rupture', 'Arcane Rupture', shot.towerId);
        }
    }

    /** Stun of a passive (Deep Freeze, Conductor): the Stun status for `seconds`, stun immunity still applies. */
    stunFor(e: Enemy, seconds: number, sourceUid: number, text = '') {
        const base = ConfigMgr.statusDef('stun');
        if (!base || e.isImmune('stun') || !e.alive) return;
        const def = Object.assign({}, base, { duration: seconds, immuneHit: null });
        if (e.applyStatus(def, sourceUid) && text) this.cm.enemyFloat(e, text, '#9fe8ff', 13);
    }

    /** Sound of a status effect landing (Frost slow, Bleed, Shockwave stun). */
    effectSfx(statusId: string) {
        const def = ConfigMgr.statusDef(statusId);
        if (!def) return;
        if (def.type === 'slow') G.main.playSfx('fx_frost');
        else if (def.type === 'bleed') G.main.playSfx('fx_bleed');
        else if (def.type === 'stun') G.main.playSfx('wall_hit');
    }

    /**
     * `def`: the status (the resolved copy of the tower effect, see EffectScaling). `hitDamage`: damage of the
     * shot before defense (statuses with "percentOfHit", caps of the max HP shares). `value`: the status value
     * when the effect gives it (Bleed). Returns 'landed', 'resisted', or 'immune' (blocked by the immunity; may
     * have dealt the stun-immune hit instead).
     */
    applyStatusFromTower(e: Enemy, def: any, sourceUid: number, hitDamage = 0, value?: number): 'landed' | 'resisted' | 'immune' {
        if (!def) return 'resisted';
        const src = this.cm.towerByUid(sourceUid);
        const srcId = src ? src.save.id : '';
        if (e.isImmune(def.type)) {
            // Stun immunity: a stunning hit that lands during the immunity deals a share of the max HP instead (effects.json "immuneHit").
            if (def.immuneHit && def.immuneHit.maxHpPct > 0 && !e.resists(def)) { // the hit must still beat the resistance
                const amount = Math.max(1, Math.floor(this.cm.capPercentHp(e.maxHp * def.immuneHit.maxHpPct / 100 * this.cm.percentHpMul(e), hitDamage, srcId)));
                this.cm.hitAsEffect(e, amount, 'immune_' + def.id, def.name + ' (immune: ' + def.immuneHit.maxHpPct + '% max HP)', srcId);
            }
            return 'immune';
        }
        let durationMul = 1, valueMul = 1;
        if (value !== undefined) valueMul = Math.max(0.01, value) / Math.max(0.0001, def.value || 1);
        else if (def.percentOfHit) valueMul = Math.max(0.01, hitDamage / 100);
        if (def.type === 'slow') { durationMul += this.cm.buff('slowDuration') / 100; valueMul += this.cm.buff('slowEffect') / 100; }
        if (def.type === 'stun') durationMul += this.cm.buff('stunDuration') / 100;
        if (!e.applyStatus(def, sourceUid, durationMul, valueMul)) {
            // Marks and Bleed land many times per second: no "RESIST" text for them (it would cover the field).
            if (def.type !== 'mark' && def.type !== 'bleed') this.cm.enemyFloat(e, 'RESIST', '#aaaaaa', 12);
            return 'resisted';
        }
        // Burst at full stacks (Bleed x5, Deep Cuts: one stack earlier): the stacks are removed and the enemy loses a share of its max HP.
        const burst = def.burstAtMaxStacks;
        if (burst && e.stacksOf(def.id) >= Math.max(1, burst.stacks || def.maxStacks || 1)) {
            e.clearStatus(def.id);
            const amount = Math.max(1, Math.floor(this.cm.capPercentHp(e.maxHp * (burst.maxHpPct || 0) / 100 * this.cm.percentHpMul(e), hitDamage, srcId)));
            this.cm.hitAsEffect(e, amount, 'burst_' + def.id, def.name + ' burst (x' + (burst.stacks || def.maxStacks || 1) + ')', srcId);
        }
        return 'landed';
    }

    /** Extra damage of a hit on an enemy whose mark from this tower is at full stacks (Hunter's Mark x5: 1% of current HP). */
    markHpBonus(shot: ShotInfo, e: Enemy): number {
        const full = e.fullMark(shot.towerId);
        if (!full || !full.currentHpPct) return 0;
        return this.cm.capPercentHp(e.hp * full.currentHpPct / 100 * this.cm.percentHpMul(e), shot.damage * (1 + this.cm.buff('damage', shot.towerId) / 100), shot.towerId);
    }
}
