import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';
import { ShotInfo } from '../core/GameTypes';
import type { CombatManager } from './CombatManager';
import type { Enemy } from './Enemy';
import type { TowerUnit } from './TowerUnit';

/** How the statuses of a tower land (set bonuses): through immuneAll, never resisted, extra stacks. */
export interface StatusMods { ignoreAll: boolean; fullPen: boolean; stacks: number; }

/**
 * Equipment set bonuses in combat (v211, Equipment_Set_Proposal part 2; equipment.json "setRules",
 * docs/equipment.md). A bonus works in the tower where the hero wearing the set is deployed. Rule H: the rarities
 * of the pieces decide the levels (EquipmentService.setInfo: b3 / b5 = 0, 1 or 2); a [a, b] rule number is the
 * level 1 / level 2 value (SetBonuses.lv), a 5-number list is read by the lowest rarity of the pieces (SetBonuses.low).
 * The tower's own state (kill counts, timers) is in TowerUnit.setState; waits and wave-long flags are kept here.
 * Halo sets work on the wall (towers have no HP).
 */
export class SetBonuses {
    /** Delayed actions (Halo heals): time left, then fn. */
    private events: Array<{ left: number; fn: () => void }> = [];
    /** Once-per-wave bonuses already used (key: set + spire uid). */
    private used = new Set<string>();

    constructor(private cm: CombatManager) { }

    static rule(set: string): any { const r = ConfigMgr.equipment && ConfigMgr.equipment.setRules; return (r && r[set]) || {}; }

    /** A level-1 / level-2 rule value ([a, b], or one number for both). */
    static lv(v: any, level: number): number { return Array.isArray(v) ? v[Math.max(0, Math.min(v.length - 1, level - 1))] : v || 0; }

    /** A rule value by rarity (5 numbers, Common..Legendary), read at the lowest rarity of the pieces worn. */
    static low(v: any, low: number): number { return Array.isArray(v) ? v[Math.max(0, Math.min(v.length - 1, low))] : v || 0; }

    /** Levels of a set on a tower (rule H). */
    private info(t: TowerUnit, set: string) { return t.setInfo(set); }

    /** Start of a wave / end of the battle: nothing carried over. */
    reset() {
        this.events.length = 0;
        this.used.clear();
        for (const t of this.cm.towers) t.setState = {};
    }

    update(dt: number) {
        for (let i = this.events.length - 1; i >= 0; i--) {
            const ev = this.events[i];
            ev.left -= dt;
            if (ev.left <= 0) { this.events.splice(i, 1); ev.fn(); }
        }
        for (const t of this.cm.towers) {
            if (t.isHalo) { this.haloTimers(t, dt); continue; }
            // Crowd Controller 5/5: the skill every castEvery s of the wave.
            const c = this.info(t, 'catapult_control');
            if (c.b5) {
                const r = SetBonuses.rule('catapult_control'), st = t.setState;
                st.controlTime = (st.controlTime || 0) + dt;
                if (st.controlTime >= SetBonuses.lv(r.castEvery, c.b5)) { st.controlTime = 0; this.castSkill(r.skill || 'crater_impact', t.cx, t.cy, 'STR_SET_CONTROL5'); }
            }
        }
    }

    /** A summoned skill (set bonus): normal enemies take skillNormalMul of it, bosses skillBossMul. */
    private castSkill(id: string, x: number, y: number, nameKey: string) {
        const def = ConfigMgr.skillDef(id);
        if (!def) return;
        const r = ConfigMgr.equipment.setRules || {};
        this.cm.skills.cast(def, x, y, { normal: r.skillNormalMul || 0.5, boss: r.skillBossMul || 0.3 });
        this.cm.float(L(nameKey), x, y + 40, '#ffe27a', 16, true);
    }

    // ------------------------------------------------------------------ statuses
    /**
     * How the statuses of tower `t` land: Precision Hunter 3/5 (its Hunter's Mark), Rapid Execution 5/5, Arcane
     * Amplifier 3/5, Efficient Conduit 3/5, Crowd Controller 3/5 (every status): through immuneAll, level 2 never
     * resisted; extra stacks (Hunter 3/5, Amplifier 3/5).
     */
    statusMods(t: TowerUnit, def: any): StatusMods {
        const out: StatusMods = { ignoreAll: false, fullPen: false, stacks: 1 };
        const pass = (lv: number) => { if (lv >= 1) out.ignoreAll = true; if (lv >= 2) out.fullPen = true; };
        if (def && def.id === 'hunter_mark') {
            const h = this.info(t, 'crossbow_hunter');
            if (h.b3) { pass(h.b3); out.stacks = Math.max(out.stacks, SetBonuses.lv(SetBonuses.rule('crossbow_hunter').markStacks, h.b3)); }
        }
        pass(this.info(t, 'crossbow_rapid').b5);
        const a = this.info(t, 'crystal_amplifier');
        if (a.b3) { pass(a.b3); out.stacks = Math.max(out.stacks, SetBonuses.lv(SetBonuses.rule('crystal_amplifier').stacks, a.b3)); }
        pass(this.info(t, 'crystal_conduit').b3);
        pass(this.info(t, 'catapult_control').b3);
        return out;
    }

    // ------------------------------------------------------------------ hits
    /** Rapid Execution 3/5: projectiles of this shot (1, or `shots` on every 2nd shot). */
    shotsNow(t: TowerUnit): number {
        const s = this.info(t, 'crossbow_rapid');
        if (!s.b3) return 1;
        const r = SetBonuses.rule('crossbow_rapid'), st = t.setState;
        st.shotCount = (st.shotCount || 0) + 1;
        return st.shotCount % (r.every || 2) === 0 ? SetBonuses.lv(r.shots, s.b3) : 1;
    }

    /**
     * Final damage reduction points ignored by a hit of tower `t`: Rapid Execution 5/5 on normal enemies; Precision
     * Hunter 5/5: the crit chance over 100% (`critOver`).
     */
    finalIgnore(t: TowerUnit, e: Enemy, critOver: number): number {
        let v = 0;
        const r = this.info(t, 'crossbow_rapid');
        if (r.b5 && !e.boss) v += SetBonuses.lv(SetBonuses.rule('crossbow_rapid').finalIgnore, r.b5);
        if (critOver > 0 && this.info(t, 'crossbow_hunter').b5) v += critOver;
        return v;
    }

    /**
     * After a hit of tower `t` on `e` (explosion targets and Chain Lightning / Piercing Bolt jumps): Precision Hunter
     * 5/5 (full Mark: execute a normal enemy, current HP share of a boss), Arcane Amplifier 5/5 (max HP per Arcane
     * Vulnerability stack), Efficient Conduit 3/5 (execute a normal enemy).
     */
    afterHit(shot: ShotInfo, t: TowerUnit, e: Enemy) {
        if (!e.alive) return;
        const hp = e.hp / Math.max(1, e.maxHp) * 100;
        const h = this.info(t, 'crossbow_hunter');
        if (h.b5 && e.markFull('crossbow')) {
            const r = SetBonuses.rule('crossbow_hunter');
            if (!e.boss && hp < SetBonuses.lv(r.executePct, h.b5)) { this.execute(e, shot.towerId, 'set_hunter_execute', 'STR_SET_HUNTER5'); return; }
            if (e.boss) this.trueHit(e, Math.max(1, Math.floor(e.hp * SetBonuses.lv(r.bossCurrentPct, h.b5) / 100)), 'set_hunter_boss', 'STR_SET_HUNTER5', shot.towerId);
        }
        const c = this.info(t, 'crystal_conduit');
        if (c.b3 && e.alive && !e.boss && hp < SetBonuses.lv(SetBonuses.rule('crystal_conduit').executePct, c.b3)) { this.execute(e, shot.towerId, 'set_conduit_execute', 'STR_SET_CONDUIT3'); return; }
        const a = this.info(t, 'crystal_amplifier');
        if (a.b5 && e.alive) {
            const stacks = e.stacksOf('arcane_mark');
            if (stacks > 0) {
                const r = SetBonuses.rule('crystal_amplifier');
                const pct = SetBonuses.lv(e.boss ? r.bossPerStackPct : r.perStackPct, a.b5) * stacks;
                this.trueHit(e, Math.max(1, Math.floor(e.maxHp * pct / 100)), 'set_amplifier', 'STR_SET_AMPLIFIER5', shot.towerId);
            }
        }
    }

    /**
     * A set bonus share of the HP: true damage (exactly that share: no defense, no final reduction, not raised by
     * the marks).
     */
    private trueHit(e: Enemy, amount: number, key: string, nameKey: string, towerId: string) {
        const prev = this.cm.ctxTrue;
        this.cm.ctxTrue = true;
        this.cm.hitAsEffect(e, amount, key, L(nameKey), towerId, false);
        this.cm.ctxTrue = prev;
    }

    /** Kills an enemy at once (true damage). */
    private execute(e: Enemy, towerId: string, key: string, nameKey: string) {
        this.trueHit(e, Math.max(1, Math.ceil(e.hp)), key, nameKey, towerId);
        if (!e.alive) this.cm.enemyFloat(e, L(nameKey), '#ff8a5a', 14);
    }

    /** Siege Breaker 3/5: multiplier of a Heavy Impact max HP share on a boss. */
    heavyBossMul(t: TowerUnit, e: Enemy): number {
        if (!e.boss) return 1;
        const s = this.info(t, 'catapult_siege');
        return s.b3 ? 1 + SetBonuses.low(SetBonuses.rule('catapult_siege').bossHeavyPct, s.low) / 100 : 1;
    }

    /** A kill by tower `t`: Efficient Conduit / Siege Breaker 5/5 count kills; the next shot casts the skill. */
    onKill(t: TowerUnit) {
        for (const set of ['crystal_conduit', 'catapult_siege']) {
            if (!this.info(t, set).b5) continue;
            const r = SetBonuses.rule(set), st = t.setState, k = set + 'Kills';
            st[k] = (st[k] || 0) + 1;
            if (st[k] >= (r.kills || 10)) { st[k] = 0; st[set + 'Ready'] = true; }
        }
    }

    /** After an explosion of tower `t` at (x, y): a ready Conduit / Siege 5/5 skill is cast there. */
    afterExplode(t: TowerUnit, x: number, y: number) {
        const st = t.setState;
        if (st.crystal_conduitReady) { st.crystal_conduitReady = false; this.castSkill(SetBonuses.rule('crystal_conduit').skill || 'lightning_cast', x, y, 'STR_SET_CONDUIT5'); }
        if (st.catapult_siegeReady) { st.catapult_siegeReady = false; this.castSkill(SetBonuses.rule('catapult_siege').skill || 'rock_fall', x, y, 'STR_SET_SIEGE5'); }
    }

    // ------------------------------------------------------------------ Ballista
    /** Extra damage % of a Ballista hit (Armor Piercer 5/5: every nth bolt in a row on the same boss deals twice). Before the hit. */
    ballistaPct(t: TowerUnit, e: Enemy): number {
        const p = this.info(t, 'ballista_piercer');
        if (!p.b5 || !e.boss) return 0;
        const st = t.setState;
        st.chain = st.chainBoss === e ? (st.chain || 0) + 1 : 1;
        st.chainBoss = e;
        if (st.chain % Math.max(1, SetBonuses.lv(SetBonuses.rule('ballista_piercer').nth, p.b5)) !== 0) return 0;
        this.cm.enemyFloat(e, L('STR_SET_PIERCER5'), '#ff9a6b', 14);
        return 100;
    }

    /**
     * After a Ballista hit: Armor Piercer 3/5 lowers a boss's final damage reduction; Long Range Sentinel 5/5: the
     * bolt explodes (normal enemies lose a share of their max HP).
     */
    afterBallista(shot: ShotInfo, t: TowerUnit, e: Enemy) {
        const p = this.info(t, 'ballista_piercer');
        if (p.b3 && e.boss && e.alive) {
            const r = SetBonuses.rule('ballista_piercer');
            e.cutFinal(SetBonuses.lv(r.finalCut, p.b3), r.cutTime || 6);
        }
        const s = this.info(t, 'ballista_sentinel');
        if (s.b5) {
            const r = SetBonuses.rule('ballista_sentinel'), rad = r.blastRadius || 100, pct = SetBonuses.lv(r.blastPct, s.b5);
            this.area(e.x, e.y, rad, o => { if (!o.boss) this.trueHit(o, Math.max(1, Math.floor(o.maxHp * pct / 100)), 'set_sentinel_blast', 'STR_SET_SENTINEL5', shot.towerId); });
            this.cm.ringFxAt(e.x, e.y, rad, '#9ad0c8');
        }
    }

    /** Long Range Sentinel 3/5: share of an Undead Mage's death summon left when this tower kills it (1: all). */
    summonMul(t: TowerUnit): number {
        const s = this.info(t, 'ballista_sentinel');
        return s.b3 ? SetBonuses.lv(SetBonuses.rule('ballista_sentinel').summonMul, s.b3) : 1;
    }

    private area(x: number, y: number, rad: number, fn: (e: Enemy) => void) {
        const r2 = rad * rad;
        for (const e of this.cm.enemies.slice()) {
            if (!e.alive) continue;
            const dx = e.x - x, dy = e.y - y;
            if (dx * dx + dy * dy <= r2) fn(e);
        }
    }

    // ------------------------------------------------------------------ Halo (on the wall)
    /** Divine Restoration 3/5: multiplier of the spire's mending while the wall is low. */
    mendMul(t: TowerUnit): number {
        const s = this.info(t, 'halo_restoration');
        if (!s.b3) return 1;
        const r = SetBonuses.rule('halo_restoration');
        return this.cm.rm.data.wallHp < this.cm.rm.wallMaxHp() * (r.lowHpPct || 40) / 100 ? SetBonuses.lv(r.mendMul, s.b3) : 1;
    }

    /** Celestial Protector 5/5: multiplier of the spire's Empowering Halo. */
    haloMul(t: TowerUnit): number {
        const s = this.info(t, 'halo_protector');
        return s.b5 ? SetBonuses.lv(SetBonuses.rule('halo_protector').haloMul, s.b5) : 1;
    }

    /**
     * After the wall lost HP: Divine Restoration 5/5 (under rescueHpPct %: heal at once + the spire's shield again)
     * and Celestial Protector 3/5 (under lowHpPct %: heals over time), each once per wave per spire.
     */
    afterWallHit() {
        const rm = this.cm.rm, max = rm.wallMaxHp();
        if (rm.data.wallHp <= 0) return;
        for (const t of this.cm.towers) {
            if (!t.isHalo) continue;
            const hpPct = rm.data.wallHp / Math.max(1, max) * 100;
            const res = this.info(t, 'halo_restoration');
            if (res.b5 && !this.used.has('res' + t.uid)) {
                const r = SetBonuses.rule('halo_restoration');
                if (hpPct < (r.rescueHpPct || 20)) {
                    this.used.add('res' + t.uid);
                    this.heal(t, max * SetBonuses.lv(r.rescueHealPct, res.b5) / 100, 'STR_SET_RESTORATION5');
                    this.cm.refreshHaloShield(t);
                }
            }
            const pro = this.info(t, 'halo_protector');
            if (pro.b3 && !this.used.has('pro' + t.uid)) {
                const r = SetBonuses.rule('halo_protector');
                if (hpPct < (r.lowHpPct || 20)) {
                    this.used.add('pro' + t.uid);
                    const amount = max * SetBonuses.lv(r.healPct, pro.b3) / 100, every = SetBonuses.lv(r.healEvery, pro.b3);
                    for (let k = 0; k < (r.heals || 5); k++) {
                        if (k === 0) this.heal(t, amount, 'STR_SET_PROTECTOR3');
                        else this.events.push({ left: every * k, fn: () => this.heal(t, amount, 'STR_SET_PROTECTOR3') });
                    }
                }
            }
        }
    }

    private heal(t: TowerUnit, amount: number, nameKey: string) {
        const d = this.cm.rm.data, max = this.cm.rm.wallMaxHp();
        if (d.wallHp <= 0 || d.wallHp >= max) return;
        const add = Math.min(max - d.wallHp, Math.floor(amount));
        if (add <= 0) return;
        d.wallHp += add;
        this.cm.rm.notify();
        this.cm.float(L(nameKey) + ' +' + add, this.cm.wallRightX + 50, t.cy, '#6ad66a', 16, true);
    }

    /** Celestial Protector 5/5: while the spire's shield is broken, the skill every castEvery s. */
    private haloTimers(t: TowerUnit, dt: number) {
        const s = this.info(t, 'halo_protector');
        if (!s.b5 || !this.cm.haloShieldBroken(t)) return;
        const r = SetBonuses.rule('halo_protector'), st = t.setState;
        st.burstTime = (st.burstTime || 0) + dt;
        if (st.burstTime >= SetBonuses.lv(r.castEvery, s.b5)) { st.burstTime = 0; this.castSkill(r.skill || 'air_burst', t.cx, t.cy, 'STR_SET_PROTECTOR5'); }
    }
}
