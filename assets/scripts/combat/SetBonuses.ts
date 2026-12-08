import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';
import { ShotInfo } from '../core/GameTypes';
import type { CombatManager } from './CombatManager';
import type { Enemy } from './Enemy';
import type { TowerUnit } from './TowerUnit';

/** A wall shield from a Halo set (absorbs wall damage until it is used up or its time ends). */
interface WallShield { kind: 'aegis' | 'miracle'; hp: number; left: number; spire: number; }

/**
 * Equipment set bonuses in combat (part 3b; equipment.json "setRules", docs/equipment.md). A bonus works in the
 * tower where the hero wearing the set is deployed: 3 pieces of the set for its 3/5 bonus, 5 for both. The tower's
 * own state (stacks, cooldowns) is in TowerUnit.setState; delayed hits and damage over time are kept here.
 * Halo sets work on the wall, as the other "tower HP" stats (towers have no HP).
 */
export class SetBonuses {
    /** Delayed hits (Aftershock): time left, then fn. */
    private events: Array<{ left: number; fn: () => void }> = [];
    /** Grand Impact aftershocks: damage per second left on an enemy (does not stack: a new one replaces it). */
    private dots = new Map<Enemy, { left: number; dps: number; towerId: string; tick: number }>();
    /** Halo set shields on the wall. */
    shields: WallShield[] = [];
    /** Ballista Breach status (armor break that stacks). */
    private breachDef: any = null;

    constructor(private cm: CombatManager) { }

    static rule(set: string): any { const r = ConfigMgr.equipment && ConfigMgr.equipment.setRules; return (r && r[set]) || {}; }

    /** Start of a wave / end of the battle: nothing carried over. */
    reset() {
        this.events.length = 0;
        this.dots.clear();
        this.shields.length = 0;
        for (const t of this.cm.towers) t.setState = {};
    }

    update(dt: number) {
        for (let i = this.events.length - 1; i >= 0; i--) {
            const ev = this.events[i];
            ev.left -= dt;
            if (ev.left <= 0) { this.events.splice(i, 1); ev.fn(); }
        }
        this.dots.forEach((d, e) => {
            if (!e.alive) { this.dots.delete(e); return; }
            const step = Math.min(dt, d.left);
            d.left -= step;
            d.tick += d.dps * step;
            if (d.tick >= 1 || d.left <= 0) {
                const n = Math.floor(d.tick);
                d.tick -= n;
                if (n > 0) this.cm.hitAsEffect(e, n, 'set_grand_impact', L('STR_SET_GRAND_IMPACT'), d.towerId, false);
            }
            if (d.left <= 0) this.dots.delete(e);
        });
        for (let i = this.shields.length - 1; i >= 0; i--) {
            const s = this.shields[i];
            s.left -= dt;
            if (s.left <= 0) { this.shields.splice(i, 1); this.shieldEnded(s); }
        }
    }

    // ------------------------------------------------------------------ Crossbow
    /**
     * When a tower fires: Predator's Focus (crossbow_hunter 3/5): +stackPct % per previous hit on the same target
     * (maxStacks; a new target or resetTime s without a shot clears them); Apex Predator (5/5): at full stacks the
     * shot uses them all for +apexPct % (apexCooldown s per target). Returns the extra damage % of the shot.
     */
    onFire(t: TowerUnit, target: Enemy | null): number {
        if (!target || t.setTier('crossbow_hunter') < 3) return 0;
        const r = SetBonuses.rule('crossbow_hunter'), st = t.setState, now = t.clock;
        if (st.focus !== target || now - (st.focusAt || -99) > (r.resetTime || 2)) { st.focus = target; st.stacks = 0; }
        st.focusAt = now;
        let pct = (st.stacks || 0) * (r.stackPct || 2);
        const max = r.maxStacks || 5;
        if (st.stacks >= max && t.setTier('crossbow_hunter') >= 5) {
            const ready: Map<Enemy, number> = st.apex || (st.apex = new Map());
            if (now >= (ready.get(target) || 0)) {
                ready.set(target, now + (r.apexCooldown || 8));
                pct += r.apexPct || 25;
                st.stacks = 0;
                this.cm.enemyFloat(target, L('STR_SET_APEX'), '#ffcf5a', 14);
                return pct;
            }
        }
        st.stacks = Math.min(max, (st.stacks || 0) + 1);
        return pct;
    }

    /**
     * A kill by a tower: Relentless Volley (crossbow_rapid 3/5) cuts killCut s from the wait (cutCooldown s
     * between two); Endless Barrage (5/5) reloadChance % to reload at once (reloadCooldown s).
     */
    onKill(t: TowerUnit) {
        if (t.setTier('crossbow_rapid') < 3) return;
        const r = SetBonuses.rule('crossbow_rapid'), st = t.setState, now = t.clock;
        if (t.setTier('crossbow_rapid') >= 5 && now >= (st.reloadAt || 0) && Math.random() * 100 < (r.reloadChance || 25)) {
            st.reloadAt = now + (r.reloadCooldown || 4);
            t.cooldown = 0;
            return;
        }
        if (now >= (st.cutAt || 0)) { st.cutAt = now + (r.cutCooldown || 1); t.cooldown = Math.max(0, t.cooldown - (r.killCut || 0.5)); }
    }

    // ------------------------------------------------------------------ Crystal
    /** Arcane Overload (crystal_amplifier 3/5): power multiplier of the tower's special effects. */
    effectPower(t: TowerUnit): number { return t.setTier('crystal_amplifier') >= 3 ? 1 + (SetBonuses.rule('crystal_amplifier').effectPct || 20) / 100 : 1; }

    /**
     * Effect resistance ignored by a status from this tower (crystal_conduit, effects have no cooldown: see
     * docs): Sustained Resonance (3/5) stackPen % per Resonance stack; Infinite Circuit (5/5) at full stacks the
     * next status ignores fullPen % more (fullCooldown s).
     */
    resistPen(t: TowerUnit): number {
        if (t.setTier('crystal_conduit') < 3) return 0;
        const r = SetBonuses.rule('crystal_conduit'), st = t.setState, now = t.clock;
        const stacks = (st.resonance || []).filter((x: number) => x > now).length;
        let pen = stacks * (r.stackPen || 3);
        if (t.setTier('crystal_conduit') >= 5 && stacks >= (r.maxStacks || 3) && now >= (st.circuitAt || 0)) {
            st.circuitAt = now + (r.fullCooldown || 10);
            pen += r.fullPen || 20;
        }
        return pen;
    }

    /**
     * After an explosion of a tower with sets. procced: a special effect triggered. Sustained Resonance stack;
     * Cataclysmic Resonance blast (crystal_amplifier 5/5); Grand Impact aftershocks (catapult_siege 5/5);
     * Aftershock (catapult_control 3/5).
     */
    afterExplode(shot: ShotInfo, t: TowerUnit, x: number, y: number, hit: Enemy[], procced: boolean) {
        const now = t.clock, st = t.setState;
        if (procced && t.setTier('crystal_conduit') >= 3) {
            const r = SetBonuses.rule('crystal_conduit');
            const list: number[] = (st.resonance || []).filter((v: number) => v > now);
            list.push(now + (r.stackTime || 5));
            while (list.length > (r.maxStacks || 3)) list.shift();
            st.resonance = list;
        }
        if (procced && t.setTier('crystal_amplifier') >= 5 && now >= (st.blastAt || 0)) {
            const r = SetBonuses.rule('crystal_amplifier');
            st.blastAt = now + (r.blastCooldown || 8);
            const rad = Math.max(shot.explosionRange, r.blastRadius || 70);
            this.area(x, y, rad, e => this.cm.hitAsEffect(e, Math.max(1, Math.floor(shot.damage * (r.blastPct || 20) / 100)), 'set_cataclysm', L('STR_SET_CATACLYSM'), shot.towerId));
        }
        if (t.setTier('catapult_siege') >= 5) {
            const r = SetBonuses.rule('catapult_siege'), time = r.aftershockTime || 2;
            const dps = shot.damage * (r.aftershockPct || 20) / 100 / time;
            for (const e of hit) if (e.alive) this.dots.set(e, { left: time, dps: e.boss ? dps * 0.5 : dps, towerId: shot.towerId, tick: 0 });
        }
        if (t.setTier('catapult_control') >= 3 && hit.length && Math.random() * 100 < (SetBonuses.rule('catapult_control').chance || 35)) {
            const r = SetBonuses.rule('catapult_control');
            const rad = Math.max(40, shot.explosionRange) * (r.radiusPct || 80) / 100;
            this.events.push({ left: r.delay || 0.6, fn: () => {
                const n = this.tremor(shot, t, x, y, rad, r.damagePct || 15, 'set_aftershock', L('STR_SET_AFTERSHOCK'));
                // Seismic Collapse (5/5): an Aftershock on tremorMin+ enemies makes a tremor (no new Aftershock).
                if (n >= (r.tremorMin || 3) && t.setTier('catapult_control') >= 5) this.tremor(shot, t, x, y, rad * (r.tremorRadiusPct || 120) / 100, r.tremorPct || 15, 'set_seismic', L('STR_SET_SEISMIC'));
            } });
        }
    }

    /** Catapult tremor: pct % of the base damage and a short slow to the enemies in the radius. Returns the count. */
    private tremor(shot: ShotInfo, t: TowerUnit, x: number, y: number, rad: number, pct: number, key: string, name: string): number {
        const r = SetBonuses.rule('catapult_control');
        const slow = Object.assign({}, ConfigMgr.statusDef('slow'), { id: 'set_slow', value: r.slow || 20, duration: r.slowTime || 1.5 });
        let n = 0;
        this.area(x, y, rad, e => {
            n++;
            this.cm.hitAsEffect(e, Math.max(1, Math.floor(shot.damage * pct / 100 * (e.boss ? 0.5 : 1))), key, name, shot.towerId, false);
            if (e.alive) this.cm.applyStatusFromTower(e, slow, t.uid);
        });
        this.cm.ringFxAt(x, y, rad, '#c9a45c');
        return n;
    }

    private area(x: number, y: number, rad: number, fn: (e: Enemy) => void) {
        const r2 = rad * rad;
        for (const e of this.cm.enemies.slice()) {
            if (!e.alive) continue;
            const dx = e.x - x, dy = e.y - y;
            if (dx * dx + dy * dy <= r2) fn(e);
        }
    }

    // ------------------------------------------------------------------ Ballista
    /**
     * Ballista hit with sets: extra damage % (Farshot Discipline: ballista_sentinel 3/5 in the outer half of the
     * range; Execution Breach: ballista_piercer 5/5 at full Breach). Called before the hit.
     */
    ballistaPct(shot: ShotInfo, t: TowerUnit, e: Enemy): number {
        let pct = 0;
        if (t.setTier('ballista_sentinel') >= 3 && this.far(shot, e)) pct += SetBonuses.rule('ballista_sentinel').farPct || 15;
        if (t.setTier('ballista_piercer') >= 5) {
            const r = SetBonuses.rule('ballista_piercer');
            const b = e.statuses.find(s => s.def.id === 'set_breach');
            if (b && b.stacks >= (r.maxStacks || 3)) {
                pct += r.capPct || 20;
                e.statuses.splice(e.statuses.indexOf(b), 1);
                (e as any).breachLock = this.cm.elapsed + (r.lockTime || 3);
                this.cm.enemyFloat(e, L('STR_SET_EXECUTION'), '#ff9a6b', 14);
            }
        }
        return pct;
    }

    /**
     * After a Ballista hit: Breach Protocol (ballista_piercer 3/5) adds a stack of armor break (weaker on bosses);
     * Horizon's Judgment (ballista_sentinel 5/5) extraChance % in the outer half: an extra hit of extraPct % of it.
     */
    afterBallista(shot: ShotInfo, t: TowerUnit, e: Enemy, amount: number) {
        if (t.setTier('ballista_piercer') >= 3 && e.alive && !((e as any).breachLock > this.cm.elapsed)) {
            const r = SetBonuses.rule('ballista_piercer');
            if (!this.breachDef) {
                const ab = ConfigMgr.statusDef('armor_break') || {};
                this.breachDef = Object.assign({}, ab, { id: 'set_breach', name: L('STR_SET_BREACH'), type: 'armorBreak', stacking: 'StackValue', resistFirstStackOnly: true, damageTypes: ['physic', 'magic'] });
            }
            this.breachDef.value = r.defPerStack || 6; this.breachDef.duration = r.time || 4; this.breachDef.maxStacks = r.maxStacks || 3;
            e.applyStatus(this.breachDef, t.uid, 1, e.boss ? (r.bossMul || 0.5) : 1);
        }
        if (t.setTier('ballista_sentinel') >= 5 && e.alive && this.far(shot, e)) {
            const r = SetBonuses.rule('ballista_sentinel');
            if (Math.random() * 100 < (r.extraChance || 20)) {
                const prev = this.cm.ctxTrue;
                this.cm.ctxTrue = true;
                this.cm.hitAsEffect(e, Math.max(1, Math.floor(amount * (r.extraPct || 30) / 100)), 'set_horizon', L('STR_SET_HORIZON'), shot.towerId, false);
                this.cm.ctxTrue = prev;
            }
        }
    }

    private far(shot: ShotInfo, e: Enemy): boolean {
        if (!shot.from) return false;
        const dx = e.x - shot.from.x, dy = e.y - shot.from.y, half = shot.from.range / 2;
        return dx * dx + dy * dy > half * half;
    }

    // ------------------------------------------------------------------ Halo (on the wall)
    /** Renewed Grace (halo_restoration 3/5): mending % added when the wall is under lowHpPct %. */
    mendPct(t: TowerUnit): number {
        if (t.setTier('halo_restoration') < 3) return 0;
        const r = SetBonuses.rule('halo_restoration');
        return this.cm.rm.data.wallHp < this.cm.rm.wallMaxHp() * (r.lowHpPct || 40) / 100 ? r.mendPct || 20 : 0;
    }

    /** After a mending: Miracle of Renewal (halo_restoration 5/5) shields the wall when it is low (once per shieldCooldown s). */
    afterMend(t: TowerUnit, wasLow: boolean) {
        if (!wasLow || t.setTier('halo_restoration') < 5) return;
        const r = SetBonuses.rule('halo_restoration'), st = t.setState;
        if (t.clock < (st.miracleAt || 0)) return;
        st.miracleAt = t.clock + (r.shieldCooldown || 10);
        this.addShield('miracle', t, r.shieldPct || 5, r.shieldTime || 4);
    }

    /** After every Halo pulse: Divine Aegis (halo_protector 3/5) shields the wall (not while its shield is up; cooldown). */
    afterPulse(t: TowerUnit) {
        if (t.setTier('halo_protector') < 3) return;
        const r = SetBonuses.rule('halo_protector'), st = t.setState;
        if (t.clock < (st.aegisAt || 0) || this.shields.some(s => s.kind === 'aegis' && s.spire === t.uid)) return;
        st.aegisAt = t.clock + (r.cooldown || 10);
        this.addShield('aegis', t, r.shieldPct || 5, r.shieldTime || 6);
    }

    private addShield(kind: 'aegis' | 'miracle', t: TowerUnit, pct: number, time: number) {
        const hp = Math.floor(this.cm.rm.wallMaxHp() * pct / 100);
        if (hp <= 0) return;
        this.shields.push({ kind, hp, left: time, spire: t.uid });
        this.cm.float(L(kind === 'aegis' ? 'STR_SET_AEGIS' : 'STR_SET_MIRACLE') + ' +' + hp, this.cm.wallRightX + 50, t.cy, '#9fe8ff', 16, true);
    }

    /** Sanctuary Network (halo_protector 5/5): a Divine Aegis shield that ends gives leftoverPct % of what is left to the wall. */
    private shieldEnded(s: WallShield) {
        if (s.kind !== 'aegis' || s.hp <= 0) return;
        const t = this.cm.towerByUid(s.spire);
        if (!t || t.setTier('halo_protector') < 5) return;
        const heal = Math.floor(s.hp * (SetBonuses.rule('halo_protector').leftoverPct || 30) / 100);
        const d = this.cm.rm.data, max = this.cm.rm.wallMaxHp();
        if (heal > 0 && d.wallHp > 0 && d.wallHp < max) { d.wallHp = Math.min(max, d.wallHp + heal); this.cm.rm.notify(); this.cm.float('+' + heal, this.cm.wallRightX + 6, t.cy, '#6ad66a', 16, true); }
    }

    /** Wall damage after the Halo set shields (they absorb it first). */
    absorb(amount: number): number {
        for (const s of this.shields) {
            if (amount <= 0) break;
            const take = Math.min(s.hp, amount);
            s.hp -= take; amount -= take;
        }
        this.shields = this.shields.filter(s => s.hp > 0);
        return amount;
    }
}
