import { L } from '../core/Loc';
import { ShotInfo } from '../core/GameTypes';
import { EquipCombat } from './EquipCombat';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { passiveParams } from './EffectScaling';
import type { Enemy } from './Enemy';
import type { CombatManager } from './CombatManager';
import type { TowerUnit } from './TowerUnit';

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
        this.cm.ctxTowerUid = shot.towerUid;
        this.cm.ctxEffect = null;
        this.cm.ctxTrue = true;
        // Set bonuses of the Ballista (Armor Piercer, Long Range Sentinel).
        const t0 = this.cm.demo ? null : this.cm.towerByUid(shot.towerUid), tw = t0 && typeof t0.setInfo === 'function' ? t0 : null;
        const pct = tw ? this.cm.sets.ballistaPct(tw, primary!) : 0;
        // Equipment on bosses (before the hit, so a shield cut lets more damage through): bossShieldCut, bossArmorBreak.
        const q = shot.eq || null;
        if (q && primary!.boss) this.bossEquip(q, primary!, shot.towerUid);
        const amount = Math.max(1, Math.floor(this.cm.ballistaDamage(shot, primary!) * (1 + pct / 100)));
        this.cm.applyDamage(primary!, { amount, crit: false, dodged: false });
        if (tw) this.cm.sets.afterBallista(shot, tw, primary!);
        if (q && tw && (q.pathHits || q.pathResistCut)) this.boltPath(shot, tw, primary!, q);
        this.cm.ctxTrue = false;
        this.cm.ctxTowerUid = 0;
    }

    /**
     * Equipment of a Ballista hit on a boss: "bossShieldCut" % of its spell shield is removed (or of the next one
     * it raises), "bossArmorBreak" puts an Armor Break of that much DEF for combat.bossBreakTime s.
     */
    bossEquip(q: { [stat: string]: number }, e: Enemy, uid: number) {
        if (q.bossShieldCut > 0) {
            if (e.shieldHp > 0) e.shieldHp = Math.max(1, Math.floor(e.shieldHp * (1 - q.bossShieldCut / 100)));
            else e.shieldCutNext = Math.max(e.shieldCutNext, q.bossShieldCut);
        }
        if (q.bossArmorBreak > 0) {
            const base = ConfigMgr.statusDef('armor_break');
            if (base) this.applyStatusFromTower(e, Object.assign({}, base, { value: q.bossArmorBreak, duration: EquipCombat.cfg().bossBreakTime || 6 }), uid);
        }
    }

    /**
     * Ballista equipment on the enemies between the tower and its target (Piercing Bolt path, combat.boltPathWidth):
     * the first "pathHits" take the bolt damage too; the normal ones (not bosses) lose "pathResistCut" % of their
     * status resistance for the rest of their life.
     */
    boltPath(shot: ShotInfo, tw: TowerUnit, target: Enemy, q: { [stat: string]: number }) {
        const c = EquipCombat.cfg();
        const d2 = (e: Enemy) => (e.x - tw.cx) * (e.x - tw.cx) + (e.y - tw.cy) * (e.y - tw.cy);
        const far = d2(target);
        const path = this.cm.piercePath(tw, target.x, target.y, c.boltPathWidth || 24, [target]).filter(e => e.alive && d2(e) < far);
        if (q.pathResistCut > 0) for (const e of path) if (!e.boss) e.cutResist(q.pathResistCut, Infinity);
        let n = q.pathHits || 0;
        for (const e of path) {
            if (n-- <= 0) break;
            if (!e.alive) continue;
            this.cm.applyDamage(e, { amount: Math.max(1, Math.floor(this.cm.ballistaDamage(shot, e))), crit: false, dodged: false });
        }
    }

    /**
     * Explosion at (x,y): every living enemy whose center is inside the radius
     * takes full damage exactly once. Damage and crits are rolled per enemy.
     */
    explode(shot: ShotInfo, x: number, y: number, primary: Enemy | null, projCfg: any) {
        if (shot.maxHpPct) { this.ballistaHit(shot, x, y, primary); return; }
        let hit: Enemy[] = [];
        const r2 = shot.explosionRange * shot.explosionRange;
        const noFlying = !this.cm.hitsFlying(shot.towerId);
        for (const e of this.cm.enemies) {
            if (!e.alive || (noFlying && e.flying)) continue;
            const dx = e.x - x, dy = e.y - y;
            if (e === primary || dx * dx + dy * dy <= r2) hit.push(e);
        }
        // "statusArea" (Crossbow): the explosion deals no damage; only the target is hit, the others in the radius
        // only get the status effects that trigger on it (Hunter's Mark, Grievous Wound).
        let area: Enemy[] = [];
        if (shot.statusArea) { area = hit.filter(e => e !== primary); hit = primary && hit.indexOf(primary) >= 0 ? [primary] : hit.slice(0, 1); area = area.filter(e => hit.indexOf(e) < 0); }
        this.cm.impactFx(shot, x, y, primary);
        const tower = this.cm.towerByUid(shot.towerUid);
        const st = this.cm.demo ? null : this.cm.stats;
        if (st) st.shot(shot.towerId, hit.length > 0);
        this.cm.ctxTower = shot.towerId;
        this.cm.ctxTowerUid = shot.towerUid;
        const q = shot.eq || null;
        // Set bonuses of the tower (SetBonuses): hits, kills, Heavy Impact on bosses, summoned skills.
        const setsOn = !!tower && !this.cm.demo && typeof tower.setInfo === 'function';
        // "effectChance" (Arcane Mastery research, heroes) adds percentage points on top of the effect's
        // own chance and above its cap: a researched effect at 50% becomes 75% with +25%.
        const extra = this.cm.buff('effectChance', shot.towerId);
        const chance = (ef: any) => ef.unlocked || ef.chance > 0 ? Math.min(100, Math.min(ef.maxChance || 100, ef.chance) + extra) : 0;
        const ready = (ef: any) => !tower || !(tower.effectCooldowns[ef.id] > 0);
        const used = (ef: any) => { if (tower && ef.cooldown > 0) tower.effectCooldowns[ef.id] = ef.cooldown; };
        let procced = false;
        const kb = q && q.knockback > 0 ? q.knockback : 0;
        const statusCount: { [id: string]: number } = {};
        const hitDamage = shot.damage * (1 + this.cm.buff('damage', shot.towerId) / 100);

        for (const e of hit) {
            // Pre-damage effects (Heavy Impact: flat bonus, or a share of the max HP with Mastery).
            let bonus = 0;
            this.cm.ctxFlat.length = 0;
            for (const ef of shot.effects) {
                if (ef.kind === 'bonusMaxHp' && ready(ef) && Math.random() * 100 < chance(ef)) {
                    // Siege Breaker 3/5: more on bosses.
                    const b = this.cm.heavyBonus(ef, shot, e) * (setsOn ? this.cm.sets.heavyBossMul(tower!, e) : 1);
                    bonus += b;
                    procced = true;
                    if (st) { st.trigger(ef.id, ef.name, shot.towerId, true); this.cm.ctxFlat.push({ key: ef.id, name: ef.name, amount: b }); }
                }
            }
            for (const mp of this.markHpParts(shot, e)) {
                bonus += mp.amount;
                if (st) { st.trigger(mp.key, mp.name, shot.towerId, true); this.cm.ctxFlat.push(mp); }
            }
            this.cm.applyDamage(e, this.cm.computeDamage(shot, e, 1, bonus));
            this.cm.ctxFlat.length = 0;
            this.skyHunterHit(shot, e);
            if (q) this.hitEquip(shot, q, e, x, y);
            if (setsOn) this.cm.sets.afterHit(shot, tower!, e);
            if (!e.alive) continue;
            // Equipment "knockback": chance % to push the enemies of the right half of the explosion (away from
            // the wall) "knockbackPx" px (not bosses).
            if (kb > 0 && !e.boss && e.x >= x && Math.random() * 100 < kb) {
                e.push(q!.knockbackPx || 50, 0, EquipCombat.cfg().knockbackTime || 0.2);
            }
            // Post-damage effects: status effects on the enemies that were hit.
            const procs = this.cm.rollStatuses(shot, e, statusCount, chance, ready, hitDamage);
            if (procs.length) procced = true;
            // Crossbow: the effects that triggered on the target land on every enemy of the explosion radius too.
            if (area.length && procs.length) for (const o of area) this.cm.rollStatuses(shot, o, {}, chance, ready, hitDamage, false, procs);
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
            // Overload: every jump deals jumpPct % more (its extra jumps come from EffectScaling).
            const overload = lightning && this.cm.hasPassive('p_overload') ? (passiveParams('p_overload').jumpPct || 80) : 0;
            // Arcane Storm (p_spell_weave): a jump on an enemy with Arcane Vulnerability also deals pctPerStack % of its max HP per stack.
            const storm = lightning && this.cm.hasPassive('p_spell_weave') ? (passiveParams('p_spell_weave').pctPerStack || 4) : 0;
            // Every enemy a Piercing Bolt goes through rolls the Crossbow's status effects too (was the Skewer passive).
            const skewer = ef.id === 'piercing_bolt';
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
            // Piercing Bolt: the enemies on the path of the bolt (tower -> target -> end of its range), in order.
            const path = skewer ? (tower ? this.cm.piercePath(tower, x, y, ef.pathWidth || 24, hit) : []) : null;
            if (path && tower) { fromX = tower.cx; fromY = tower.cy; }
            for (let n = 0; n < (ef.maxTargets || 1); n++) {
                const next = path ? (path[n] || null) : n > 0 && exploded
                    ? this.cm.nextJump(hit, fromX, fromY, ef.range, conductor, exploded, ef.explodedJumpMin || 0, ef.explodedJumpMax)
                    : this.cm.nextJump(hit, fromX, fromY, n === 0 ? firstRange : ef.range, conductor);
                if (!next) break;
                hit.push(next);
                // Chain Lightning: a line from enemy to enemy. Piercing Bolt: none (the bolt itself flies along the path;
                // a white line from the tower to every pierced enemy looked like stray rays).
                if (!path) this.cm.lineFx(fromX, fromY, next.x, next.y, shot.damageTypes[0] === 'magic' ? '#9fe8ff' : '#ffffff');
                fromX = next.x; fromY = next.y;
                jumped = true;
                // Flat damage (through defense, no crit), or a share of the hit with Mastery, whichever is bigger.
                // Overload: every jump deals `overload` % more.
                const k = (1 + overload / 100) * jumpMul;
                this.cm.ctxEffect = { key: ef.id, name: ef.name };   // before computeDamage: effect-only marks (Bitter Cold) count
                const flat = this.cm.flatHit(next, ef.flat * k, shot.damageTypes);
                const share = ef.hitPct > 0 ? this.cm.computeDamage(shot, next, ef.hitPct / 100 * k, this.cm.markHpBonus(shot, next)) : null;
                this.cm.ctxEffect = { key: ef.id, name: ef.name };
                this.cm.applyDamage(next, share && share.amount > flat.amount ? share : flat);
                // Mastery "hpPct": every jump / pierced enemy also loses that share of its max HP (x Overload, 1/3 on bosses).
                if (skewer) this.skyHunterHit(shot, next);
                if (setsOn) this.cm.sets.afterHit(shot, tower!, next);
                if (ef.hpPct > 0 && next.alive) this.cm.hitAsEffect(next, Math.max(1, Math.floor(next.maxHp * ef.hpPct * k / 100 * this.cm.percentHpMul(next))), ef.id + '_hp', L('STR_ST_MAXHP', { name: ef.name }), shot.towerId, false);
                if (storm > 0 && next.alive) {
                    const stacks = next.stacksOf('arcane_mark');
                    if (stacks > 0) this.cm.hitAsEffect(next, Math.max(1, Math.floor(next.maxHp * storm * stacks / 100 * (q ? q.effectDamageMul || 1 : 1) * this.cm.percentHpMul(next))), 'arcane_storm', L('STR_ST_STORM'), shot.towerId, false);
                }
                this.cm.ctxEffect = null;
                if (!next.alive) continue;
                if (conductor && next.slowed) this.cm.stunFor(next, passiveParams('p_conductor').stun || 0.3, shot.towerUid);
                if (arc && n < arcTargets && Math.random() * 100 < chance(arc)) {
                    const def = arc.status || ConfigMgr.statusDef(arc.statusId);
                    const landed = this.cm.applyStatusFromTower(next, def, shot.towerUid, hitDamage);
                    if (st && landed === 'landed') st.trigger(arc.id, L('STR_ST_CHAIN', { name: arc.name }), shot.towerId);
                }
                // Piercing Bolt: every pierced enemy rolls the Crossbow's status effects with its own chance (their own
                // count: the shot's status limits are for the explosion targets), except the ones it already has.
                if (skewer) this.cm.rollStatuses(shot, next, {}, chance, ready, hitDamage, true);
            }
            if (st && jumped) st.trigger(ef.id, ef.name, shot.towerId, true);
            if (jumped) procced = true;
        }
        if (setsOn) this.cm.sets.afterExplode(tower!, x, y);
        this.cm.ctxTower = '';
        this.cm.ctxTowerUid = 0;
        if (!this.cm.demo) {
            // Catapult stones crash down (explode), the other towers have their own hit sound.
            if (shot.towerId === 'catapult') G.main.playSfx('explode');
            else G.main.playSfx('hit_' + shot.towerId, shot.isAoe ? 'explode' : 'hit');
        }
    }

    /**
     * Equipment max HP damage of one explosion hit: "centerHpPct" on the enemies within combat.centerPx px of the
     * impact center, "stunImmuneHpPct" on the enemies immune to stun (1/3 on bosses, like the other max HP shares).
     */
    hitEquip(shot: ShotInfo, q: { [stat: string]: number }, e: Enemy, x: number, y: number) {
        if (!e.alive) return;
        const c = EquipCombat.cfg(), r = c.centerPx || 50;
        let pct = 0;
        if (q.centerHpPct > 0 && (e.x - x) * (e.x - x) + (e.y - y) * (e.y - y) <= r * r) pct += q.centerHpPct;
        if (pct > 0) this.cm.hitAsEffect(e, Math.max(1, Math.floor(e.maxHp * pct / 100 * this.cm.percentHpMul(e))), 'eq_center', L('STR_ST_EQ_CENTER'), shot.towerId, false);
        if (q.stunImmuneHpPct > 0 && e.alive && e.isImmune('stun'))
            this.cm.hitAsEffect(e, Math.max(1, Math.floor(e.maxHp * q.stunImmuneHpPct / 100 * this.cm.percentHpMul(e))), 'eq_stun_immune', L('STR_ST_EQ_STUN_IMMUNE'), shot.towerId, false);
    }

    /**
     * Sky Hunter (p_deep_cuts): every Crossbow hit on a flying enemy (the target and every enemy a Piercing Bolt
     * goes through) also deals "flyingMaxHpPct" % of its max HP as true damage (no defense, no final reduction, no
     * crit, no mark bonus; Gift from Death applies). It is damage, not a status: Undead Mage minions take it too.
     */
    skyHunterHit(shot: ShotInfo, e: Enemy) {
        if (shot.towerId !== 'crossbow' || !e.alive || !e.def.flying || !this.cm.hasPassive('p_deep_cuts')) return;
        const pct = passiveParams('p_deep_cuts').flyingMaxHpPct || 10;
        const prevTrue = this.cm.ctxTrue;
        this.cm.ctxTrue = true;
        this.cm.hitAsEffect(e, this.cm.trueDamage(e, e.maxHp * pct / 100), 'sky_hunter', L('STR_ST_SKY_HUNTER'), 'crossbow', false);
        this.cm.ctxTrue = prevTrue;
    }

    /** Heavy Impact bonus: flat (after defense), or a share of the max HP (Mastery) when bigger; Crusher / Giant Slayer passives. */
    heavyBonus(ef: any, shot: ShotInfo, e: Enemy): number {
        let pct = 0;
        // "bossMul" (Mastery levels / the technology under it): share of the HP part on bosses, instead of the default.
        const hpMul = e.boss && ef.bossMul !== undefined ? ef.bossMul : this.cm.percentHpMul(e);
        // Crusher: on an enemy with Armor Break or stunned, the max HP share is doubled (1.8% -> 3.6%)
        // (skills.json p_crusher "hpMul"; "capHitMul" raises the per-hit limit when one is set).
        const crush = (e.armorBroken || e.stunned) && this.cm.hasPassive('p_crusher') ? passiveParams('p_crusher') : null;
        const value = (ef.value || 0) * (crush ? crush.hpMul || 2 : 1);
        const capHits = ef.capHitMul ? Math.max(ef.capHitMul, crush ? crush.capHitMul || 15 : 0) : 0;
        // "hpHitsPerEnemy": only that many hits deal the max HP share on one enemy; after that only the flat bonus.
        const hpOk = !(ef.hpHitsPerEnemy > 0) || e.heavyHits < ef.hpHitsPerEnemy;
        if (value > 0 && hpOk) pct = Math.min(capHits ? shot.damage * capHits : (ef.cap || Infinity), e.maxHp * value / 100 * hpMul);
        // The flat bonus goes through defense (best of the shot's damage types) like the other flat effect damage;
        // the share of the max HP (Mastery) does not.
        const flat = ef.flat > 0 ? this.cm.flatHit(e, ef.flat, shot.damageTypes).amount : 0;
        if (pct > flat) e.heavyHits++;
        let b = Math.max(flat, pct);
        if (e.boss && this.cm.hasPassive('p_giant_slayer')) b *= passiveParams('p_giant_slayer').bossMul || 1.5;
        return b;
    }

    /** Rolls the status effects of a shot on one enemy (explosion targets, and pierced enemies with Skewer). */
    /**
     * Returns the ids of the effects that triggered (passed their chance). `skipHas` (pierced enemies): no new roll
     * for an effect the enemy already has. `forced` (Crossbow explosion radius): only these effects, no chance roll.
     */
    rollStatuses(shot: ShotInfo, e: Enemy, statusCount: { [id: string]: number }, chance: (ef: any) => number, ready: (ef: any) => boolean, hitDamage: number, skipHas = false, forced: string[] | null = null): string[] {
        const st = this.cm.demo ? null : this.cm.stats;
        const procs: string[] = [];
        for (const ef of shot.effects) {
            if (ef.kind !== 'status' || !ready(ef) || !e.alive) continue;
            if (forced && forced.indexOf(ef.id) < 0) continue;
            if (skipHas && e.stacksOf(ef.statusId) > 0) continue;
            if (!forced && (statusCount[ef.id] || 0) >= (ef.maxTargets || 1)) continue;
            if (!forced && Math.random() * 100 >= chance(ef)) continue;
            procs.push(ef.id);
            const def = ef.status || ConfigMgr.statusDef(ef.statusId);
            const wasSlowed = e.slowed;
            // Grievous Wound: flat damage per second per stack (+ a share of the hit when an effect gives hitPct).
            const value = def.type === 'bleed' ? (ef.flat || 0) + hitDamage * (ef.hitPct || 0) / 100 : undefined;
            const landed = this.cm.applyStatusFromTower(e, def, shot.towerUid, hitDamage, value);
            if (st) { if (landed === 'landed') st.trigger(ef.id, ef.name, shot.towerId); else if (landed === 'resisted') st.resist(ef.id, ef.name, shot.towerId); }
            if (!statusCount[ef.id] && !forced && !this.cm.demo) this.cm.effectSfx(def.id);
            statusCount[ef.id] = (statusCount[ef.id] || 0) + 1;
            if (landed === 'resisted') continue;
            if (def.type === 'stun') {
                // Shockwave: flat damage on every enemy it reaches (stunned or immune).
                if (ef.flat > 0 && e.alive) this.cm.hitAsEffect(e, this.cm.flatHit(e, ef.flat, shot.damageTypes).amount, ef.id + '_flat', L('STR_ST_DAMAGE', { name: ef.name }), shot.towerId, false);
                // Aftershock: 7 s of extra damage from the stun, started again by every new stun.
                if (landed === 'landed' && this.cm.hasPassive('p_aftershock')) e.aftershock = passiveParams('p_aftershock').time || 7;
            }
            // Exposed: 7 s of extra crit damage from every Armor Break that lands (new or refreshed).
            if (def.type === 'armorBreak' && landed === 'landed' && this.cm.hasPassive('p_exposed')) e.exposed = passiveParams('p_exposed').time || 7;
            if (landed !== 'landed' || !e.alive) continue;
            // Bitter Cold: every slow that lands starts `time` s of extra damage from the Crystal effects.
            if (def.id === 'slow' && this.cm.hasPassive('p_bitter_cold')) e.chilled = passiveParams('p_bitter_cold').time || 8;
            if (def.id === 'slow' && this.cm.hasPassive('p_deep_freeze')) {
                // Deep Freeze: a slowed enemy hit by Frost again `hits` times is frozen.
                const p = passiveParams('p_deep_freeze');
                if (!wasSlowed) e.frostHits = 0;
                else if (++e.frostHits >= (p.hits || 2)) { e.frostHits = 0; this.cm.stunFor(e, p.stun || 1, shot.towerUid, L('STR_FL_FROZEN')); }
            }
        }
        return procs;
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
        // Equipment of the tower's hero: its slow ignores the resistance with "slowPower", its Stun and Armor Break
        // with "firstResist" (the first stack cannot be resisted). Set bonuses (SetBonuses.statusMods): through
        // immuneAll, never resisted, extra stacks.
        const q = src && typeof src.eq === 'function' ? src.eq() : null;
        const mods = src && typeof src.setInfo === 'function' && !this.cm.demo ? this.cm.sets.statusMods(src, def) : null;
        const full = (!!q && ((q.slowPower > 0 && def.type === 'slow') || (q.firstResist > 0 && (def.type === 'stun' || def.type === 'armorBreak')))) || (!!mods && mods.fullPen);
        const pen = full ? 100 : 0;
        const immune = mods && mods.ignoreAll ? e.isImmuneOnly(def.type) : e.isImmune(def.type);
        if (immune) {
            // Stun immunity: a stunning hit that lands during the immunity deals a share of the max HP instead (effects.json "immuneHit").
            if (def.immuneHit && def.immuneHit.maxHpPct > 0 && !e.resists(def, pen)) { // the hit must still beat the resistance
                const amount = Math.max(1, Math.floor(this.cm.capPercentHp(e.maxHp * def.immuneHit.maxHpPct / 100 * this.cm.percentHpMul(e), hitDamage, srcId)));
                this.cm.hitAsEffect(e, amount, 'immune_' + def.id, L('STR_ST_IMMUNE', { name: def.name, n: def.immuneHit.maxHpPct }), srcId);
            }
            return 'immune';
        }
        let durationMul = 1, valueMul = 1;
        if (value !== undefined) valueMul = Math.max(0.01, value) / Math.max(0.0001, def.value || 1);
        else if (def.percentOfHit) valueMul = Math.max(0.01, hitDamage / 100);
        if (def.type === 'slow') { durationMul += this.cm.buff('slowDuration') / 100; valueMul += this.cm.buff('slowEffect') / 100; }
        if (def.type === 'stun') durationMul += this.cm.buff('stunDuration') / 100;
        if (!e.applyStatus(def, sourceUid, durationMul, valueMul, pen)) {
            // Marks and Bleed land many times per second: no "RESIST" text for them (it would cover the field).
            if (def.type !== 'mark' && def.type !== 'bleed') this.cm.enemyFloat(e, L('STR_FL_RESIST'), '#aaaaaa', 12);
            return 'resisted';
        }
        // Set bonuses: a landing puts more stacks (Precision Hunter / Arcane Amplifier 3/5).
        if (mods) for (let k = 1; k < mods.stacks; k++) e.applyStatus(def, sourceUid, durationMul, valueMul, 100);
        // Burst at full stacks (Bleed x5, Deep Cuts: one stack earlier): the stacks are removed and the enemy loses a share of its max HP.
        const burst = def.burstAtMaxStacks;
        if (burst && e.stacksOf(def.id) >= Math.max(1, burst.stacks || def.maxStacks || 1)) {
            e.clearStatus(def.id);
            const amount = Math.max(1, Math.floor(this.cm.capPercentHp(e.maxHp * (burst.maxHpPct || 0) / 100 * this.cm.percentHpMul(e), hitDamage, srcId)));
            this.cm.hitAsEffect(e, amount, 'burst_' + def.id, L('STR_ST_BURST', { name: def.name, n: burst.stacks || def.maxStacks || 1 }), srcId);
        }
        return 'landed';
    }

    /**
     * Extra damage of a Crossbow hit from Hunter's Mark, by source: Hunter's Instinct (technology under the Mastery:
     * a share of the current HP at full stacks, limited to the Crossbow's multiple of the hit) and Focus Takedown
     * (p_open_season: maxHpPct % of the max HP per mark stack, no limit). 1/3 on bosses.
     */
    markHpParts(shot: ShotInfo, e: Enemy): Array<{ key: string; name: string; amount: number }> {
        const out: Array<{ key: string; name: string; amount: number }> = [];
        const hit = shot.damage * (1 + this.cm.buff('damage', shot.towerId) / 100);
        const full = e.markFull(shot.towerId) ? e.fullMark(shot.towerId) : null;
        if (full && full.currentHpPct) out.push({ key: 'hunter_full', name: L('STR_ST_MARK_FULL'), amount: this.cm.capPercentHp(e.hp * full.currentHpPct / 100 * this.cm.percentHpMul(e), hit, shot.towerId) });
        if (shot.towerId === 'crossbow' && this.cm.hasPassive('p_open_season')) {
            const stacks = e.stacksOf('hunter_mark');
            // Equipment "focusMul" of the shot's tower multiplies it.
            const mul = shot.eq ? shot.eq.focusMul || 1 : 1;
            if (stacks > 0) out.push({ key: 'focus_takedown', name: L('STR_ST_FOCUS'), amount: e.maxHp * (passiveParams('p_open_season').maxHpPct || 1) * stacks / 100 * mul * this.cm.percentHpMul(e) });
        }
        return out;
    }

    /** Sum of markHpParts (a pierced enemy hit by a share of the shot). */
    markHpBonus(shot: ShotInfo, e: Enemy): number {
        let v = 0;
        for (const p of this.markHpParts(shot, e)) v += p.amount;
        return v;
    }
}
