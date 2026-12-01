import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';

/** One enemy scheduled to appear during a wave. */
export interface SpawnEntry {
    time: number;
    enemyId: string;
    hpMul: number;
    damageMul: number;
    speedMul: number;
    goldMul: number;
    scale: number;
    boss: boolean;
    /** Flat defense added to physic and magic def (grows every N waves). */
    defAdd: number;
    /** Highest physic / magic def this enemy can have (normal 70, boss 90 by default). */
    defMax?: number;
    /** Mutant type (waves.json "mutants"), or undefined. */
    mutant?: string;
    /** Flat damage added by the wave (waves.json "enemyDamage"), before damageMul; x enemy.json "damagePerWave". */
    damageAdd?: number;
}

/** Defense of the enemies of a wave (highest values among the enemies that can appear). */
export interface WaveDefense { physic: number; magic: number; bossPhysic: number; bossMagic: number; hasBoss: boolean; }

export interface WavePlan { wave: number; name: string; entries: SpawnEntry[]; }

/**
 * Builds the spawn list of a wave from waves.json:
 * explicit overrides (special / boss waves, spawn groups) or the default
 * formula (count grows every wave, stats grow every N waves).
 */
export class WaveMgr {
    static growthStep(wave: number): number {
        return Math.floor((wave - 1) / ConfigMgr.waves.growth.everyWaves);
    }

    /**
     * Defense bonus of a wave (waves.json defenseGrowth): nothing before `startWave`,
     * then +`add` at `startWave` and again every `everyWaves` waves.
     */
    static defenseAdd(wave: number): number {
        const g = ConfigMgr.waves.defenseGrowth;
        if (!g || !g.everyWaves) return 0;
        const start = g.startWave || 1;
        if (wave < start) return 0;
        return (g.add || 0) * (1 + Math.floor((wave - start) / g.everyWaves));
    }

    /** First wave after `wave` where enemy defense goes up again (0 when it is already maxed everywhere). */
    static nextDefenseWave(wave: number): number {
        const g = ConfigMgr.waves.defenseGrowth;
        if (!g || !g.everyWaves) return 0;
        const now = WaveMgr.defense(wave);
        for (let w = wave + 1; w <= wave + 200; w++) {
            const d = WaveMgr.defense(w);
            if (d.physic > now.physic || d.magic > now.magic || d.bossPhysic > now.bossPhysic || d.bossMagic > now.bossMagic) return w;
        }
        return 0;
    }

    /**
     * Extra status resistance (%) of the enemies of a wave (waves.json "statusResistance"):
     * grows evenly from startWave up to max at maxWave (or by perWave); bosses get bossBonus more.
     * Only for the listed status types.
     */
    static statusResist(wave: number, boss: boolean): { types: string[]; value: number } {
        const r = ConfigMgr.waves.statusResistance;
        if (!r || wave < r.startWave) return { types: [], value: 0 };
        const per = r.maxWave ? (r.max || 0) / Math.max(1, r.maxWave - r.startWave + 1) : (r.perWave || 0);
        const v = Math.min(r.max || 100, Math.round((wave - r.startWave + 1) * per)) + (boss ? r.bossBonus || 0 : 0);
        return { types: r.types || [], value: Math.min(95, v) };
    }

    /**
     * Final damage taken reduction (%) of the enemies of a wave (waves.json "finalDamageReduction"): linear
     * between its "points" [wave, %] (0 before the first one, the last value after the last one), bosses +bossBonus.
     * Hero skills ignore it.
     */
    /**
     * Gift from Death (waves.json "giftFromDeath"): from "fromWave" the bosses take this much less true damage (%)
     * (hero skills, Ballista), linear between the "points" [wave, %]. 0 for other enemies and earlier waves.
     */
    static giftFromDeath(wave: number, boss: boolean): number {
        const g = ConfigMgr.waves.giftFromDeath;
        if (!boss || !g || wave < (g.fromWave || 0)) return 0;
        return WaveMgr.lerpPoints(g.points || [], wave);
    }

    /** Value of [wave, value] points at a wave: linear between them, the first / last value outside. */
    static lerpPoints(pts: number[][], wave: number): number {
        if (!pts.length) return 0;
        if (wave <= pts[0][0]) return pts[0][1];
        for (let i = 0; i + 1 < pts.length; i++) {
            const [w0, v0] = pts[i], [w1, v1] = pts[i + 1];
            if (wave >= w0 && wave <= w1) return v0 + (v1 - v0) * (wave - w0) / Math.max(1, w1 - w0);
        }
        return pts[pts.length - 1][1];
    }

    static finalReduce(wave: number, boss: boolean): number {
        const r = ConfigMgr.waves.finalDamageReduction;
        const pts: number[][] = (r && r.points) || [];
        if (!pts.length || wave < pts[0][0]) return 0;
        let v = pts[pts.length - 1][1];
        for (let i = 0; i + 1 < pts.length; i++) {
            const [w0, v0] = pts[i], [w1, v1] = pts[i + 1];
            if (wave >= w0 && wave <= w1) { v = v0 + (v1 - v0) * (wave - w0) / Math.max(1, w1 - w0); break; }
        }
        v += boss ? r.bossBonus || 0 : 0;
        return Math.max(0, Math.min(99, Math.round(v * 10) / 10));
    }

    static defCaps(): { normal: number; boss: number } {
        const g = ConfigMgr.waves.defenseGrowth || {};
        return { normal: g.max || 70, boss: g.bossMax || g.max || 90 };
    }

    /** Highest physic / magic def among the enemies (and the boss) of a wave. */
    static defense(wave: number): WaveDefense {
        const g = ConfigMgr.waves.defenseGrowth || {};
        const caps = WaveMgr.defCaps();
        const add = WaveMgr.defenseAdd(wave);
        const out: WaveDefense = { physic: 0, magic: 0, bossPhysic: 0, bossMagic: 0, hasBoss: false };
        for (const id in WaveMgr.weightsFor(wave)) {
            const d = ConfigMgr.enemyDef(id);
            if (!d) continue;
            out.physic = Math.max(out.physic, Math.min(caps.normal, d.physicDef + add));
            out.magic = Math.max(out.magic, Math.min(caps.normal, d.magicDef + add));
        }
        const boss = WaveMgr.bossRule(wave);
        const bd = boss && ConfigMgr.enemyDef(boss.enemyId);
        if (bd) {
            out.hasBoss = WaveMgr.isBossWave(wave);
            out.bossPhysic = Math.min(caps.boss, bd.physicDef + add + (g.bossAdd || 0));
            out.bossMagic = Math.min(caps.boss, bd.magicDef + add + (g.bossAdd || 0));
        }
        return out;
    }

    /**
     * Enemy HP multiplier of a wave. With waves.json "hpCurve" ({ base, segments: [{ fromWave, perWave }] })
     * HP grows every wave by the factor of the segment the wave is in, times every "steps" entry already reached;
     * otherwise growth.hp every growth.everyWaves.
     */
    static hpGrowth(wave: number): number {
        const c = ConfigMgr.waves.hpCurve;
        if (!c || !Array.isArray(c.segments) || c.segments.length === 0) return Math.pow(ConfigMgr.waves.growth.hp, WaveMgr.growthStep(wave));
        let mul = c.base || 1;
        for (let w = 2; w <= wave; w++) {
            let f = 1;
            for (const s of c.segments) if (w >= s.fromWave) f = s.perWave;
            mul *= f;
        }
        // One-off steps: from "fromWave" on, HP is multiplied by "mul" (e.g. x1.2 after wave 100).
        for (const b of (c.steps || [])) if (wave >= b.fromWave) mul *= b.mul;
        return mul;
    }

    /**
     * Flat enemy damage added by a wave (waves.json "enemyDamage": "bands" [untilWave, perWave]): from wave 2 each
     * wave adds the "perWave" of the first band whose "untilWave" it is below (e.g. +6 per wave below 50, +20 below
     * 100, then the last band's value); a wave in "steps" [wave, add] adds that instead (+200 at wave 50).
     * Enemies multiply it by their enemy.json "damagePerWave" (1 by default: ranged casters less),
     * then by the multipliers of the entry (boss x4, mutant x2: waves.json bossRule / mutants).
     */
    static damageAdd(wave: number): number {
        const bands: number[][] = (ConfigMgr.waves.enemyDamage && ConfigMgr.waves.enemyDamage.bands) || [];
        if (!bands.length) return 0;
        const steps: number[][] = ConfigMgr.waves.enemyDamage.steps || [];
        let add = 0;
        for (let w = 2; w <= wave; w++) {
            const st = steps.find(x => x[0] === w);
            const b = bands.find(x => w < x[0]) || bands[bands.length - 1];
            add += st ? st[1] : b[1];
        }
        return add;
    }

    /** Ranged enemies (Flying Demon, Lich): they keep shooting while they live. */
    static isRanged(id: string): boolean { const d = ConfigMgr.enemyDef(id); return !!(d && d.ranged); }

    /** A mutant type of waves.json "mutants" by id. */
    static mutantDef(id: string): any {
        const m = ConfigMgr.waves.mutants;
        return (m && (m.types || []).find((t: any) => t.id === id)) || null;
    }

    /**
     * Turns a normal enemy into a mutant (waves.json "mutants": "chancePct" of the walking enemies from
     * "fromWave"): bigger, tinted, faster and stronger (multipliers of its type).
     */
    static mutate(e: SpawnEntry, wave: number) {
        const m = ConfigMgr.waves.mutants;
        if (!m || wave < (m.fromWave || 1) || e.boss || Math.random() * 100 >= (m.chancePct || 0)) return;
        const def = ConfigMgr.enemyDef(e.enemyId);
        if (!def || def.ranged || def.flying) return;
        const types = (m.types || []).filter((t: any) => (t.weight || 0) > 0);
        if (!types.length) return;
        let r = Math.random() * types.reduce((a: number, t: any) => a + t.weight, 0), t = types[0];
        for (const x of types) { r -= x.weight; if (r < 0) { t = x; break; } }
        e.mutant = t.id;
        e.hpMul *= t.hpMul || 1;
        e.damageMul *= WaveMgr.mutantDamageMul(t, wave);
        e.speedMul *= t.speedMul || 1;
        e.goldMul *= t.goldMul || 1;
        e.scale *= t.scale || 1;
    }

    /**
     * Damage multiplier of a mutant type at a wave: "damageMul", or the last "damageMulByWave" [fromWave, x]
     * reached (x2 until wave 100, x4 from 101).
     */
    static mutantDamageMul(t: any, wave: number): number {
        // "damageMulPoints": linear between [wave, x] points (x1 at wave 20 up to x2 at 40, x2 until 110, x4 at 130).
        if (Array.isArray(t.damageMulPoints) && t.damageMulPoints.length) return WaveMgr.lerpPoints(t.damageMulPoints, wave);
        let mul = t.damageMul || 1;
        for (const p of (t.damageMulByWave || [])) if (wave >= p[0]) mul = p[1];
        return mul;
    }

    /**
     * Blessing of Goddess (waves.json "blessing"): before "untilWave" a wall hit takes at most "maxHitPct" % of the
     * wall max HP (0 = no blessing).
     */
    static blessingPct(wave: number): number {
        const b = ConfigMgr.waves.blessing;
        return b && wave < b.untilWave ? (b.maxHitPct || 0) : 0;
    }

    /** Value of a step table [[fromWave, value], ...] at a wave (0 before the first step). */
    static stepValue(steps: number[][], wave: number): number {
        let v = 0;
        for (const p of (steps || [])) if (wave >= p[0]) v = p[1];
        return v;
    }

    /**
     * Share (%) of the normal enemies replaced by the Undead Mage (waves.json "undeadMage"): steps by wave
     * ("sharePct", e.g. 2 / 4 / 8 % from wave 50 / 70 / 100).
     */
    static mageShare(wave: number): number {
        const u = ConfigMgr.waves.undeadMage;
        if (!u || !ConfigMgr.enemyDef(u.enemyId)) return 0;
        return WaveMgr.stepValue(u.sharePct, wave);
    }

    /**
     * Undead Mages added on top of the share (fixed number): "addCount" at "addFrom", then "addCount" more every
     * "addEvery" waves (e.g. +2 at 110, +4 at 115...).
     */
    static mageExtra(wave: number): number {
        const u = ConfigMgr.waves.undeadMage;
        if (!u || !ConfigMgr.enemyDef(u.enemyId) || !u.addFrom || wave < u.addFrom) return 0;
        return (u.addCount || 0) * (1 + Math.floor((wave - u.addFrom) / (u.addEvery || 5)));
    }

    /**
     * Boss wave? Every "every" waves; from "late.fromWave" every "late.every" waves (one normal wave, one boss wave).
     */
    static isBossWave(wave: number): boolean {
        const r = ConfigMgr.waves.bossRule;
        if (!r) return false;
        const l = r.late;
        if (l && wave >= l.fromWave) return (wave - l.fromWave) % (l.every || 2) === 0;
        return wave % (r.every || 10) === 0;
    }

    /** Bosses of a boss wave: the milestone's "bossCount", else "count" (+ "late.countAdd" every "late.countEvery" waves). */
    static bossCount(wave: number, ms: any): number {
        const r = ConfigMgr.waves.bossRule;
        if (ms && ms.bossCount) return ms.bossCount;
        let n = (r && r.count) || 1;
        const l = r && r.late;
        if (l && wave >= l.fromWave && l.countEvery) n += (l.countAdd || 1) * Math.floor((wave - l.fromWave) / l.countEvery);
        return n;
    }

    static enemyCount(wave: number): number {
        const cfg = ConfigMgr.waves;
        return cfg.enemyCountBase + cfg.enemyCountPerWave * (wave - 1);
    }

    /**
     * The boss rule of a wave: waves.json "bossRule", with the last of its "byWave" entries whose "fromWave"
     * is reached (other boss enemy, multipliers, scale), e.g. the Lich King from wave 70.
     */
    static bossRule(wave: number): any {
        const r = ConfigMgr.waves.bossRule;
        if (!r) return null;
        let out = r;
        for (const b of (r.byWave || [])) {
            if (wave < b.fromWave) continue;
            out = Object.assign({}, r, b);
            // "scaleGrowth": the boss grows at every boss wave after its first one (up to "maxScale").
            if (b.scaleGrowth) {
                const n = Math.max(0, Math.floor((wave - b.fromWave) / (r.every || 10)));   // boss waves since its first (10-wave rhythm)
                out.scale = Math.min(b.maxScale || Infinity, (b.scale || 1) + n * b.scaleGrowth);
            }
        }
        return out;
    }

    /**
     * The stats of the spawn entries of a wave: `entry(time, enemyId, statMul, scale, boss)` (growth, milestone,
     * damage boost, defense), and `share`: the HP / gold share of a normal enemy when the crowd is bigger than the
     * reference count (waves.json countScaleRef). Used by build() and preview().
     */
    static entryMaker(wave: number): { entry: (time: number, enemyId: string, mul: any, scale: number, boss: boolean) => SpawnEntry; share: number; ms: any } {
        const cfg = ConfigMgr.waves;
        const step = WaveMgr.growthStep(wave);
        const g = cfg.growth;
        const hpG = WaveMgr.hpGrowth(wave), spdG = Math.pow(g.moveSpeed, step), dmgAdd = WaveMgr.damageAdd(wave);
        // Gold per kill grows with the enemies, so stronger waves pay for the endless research.
        const goldG = Math.pow(g.goldReward || 1, step);
        const dg = cfg.defenseGrowth || {};
        const caps = WaveMgr.defCaps();
        // Milestone waves (waves.json milestones): extra strong checkpoints of the progression.
        let ms: any = null;
        for (const m of (cfg.milestones || [])) if (m.wave === wave) ms = m;
        const msHp = (ms && ms.hpMul) || 1, msDmg = (ms && ms.damageMul) || 1;
        // countScaleRef: more enemies than the reference count share the same total HP and gold
        // (each normal enemy gets refCount / count of them), so a bigger crowd does not change the balance.
        const ref = cfg.countScaleRef;
        const share = ref ? Math.min(1, (ref.base + ref.perWave * (wave - 1)) / WaveMgr.enemyCount(wave)) : 1;
        const entry = (time: number, enemyId: string, mul: any, scale: number, boss: boolean): SpawnEntry => ({
            time, enemyId,
            hpMul: hpG * msHp * ((mul && mul.hp) || 1),
            damageMul: msDmg * ((mul && mul.damage) || 1),
            damageAdd: dmgAdd,
            speedMul: spdG * ((mul && mul.moveSpeed) || 1),
            goldMul: goldG * ((mul && mul.goldReward) || 1),
            scale: scale || 1,
            boss,
            defAdd: WaveMgr.defenseAdd(wave) + (boss ? (dg.bossAdd || 0) : 0),
            defMax: boss ? caps.boss : caps.normal,
        });
        return { entry, share, ms };
    }

    static build(wave: number): WavePlan {
        const cfg = ConfigMgr.waves;
        const { entry, share, ms } = WaveMgr.entryMaker(wave);
        const entries: SpawnEntry[] = [];
        let name = L('STR_WAVE_N', { n: wave });

        let override: any = null;
        for (const o of (cfg.overrides || [])) if (o.wave === wave) override = o;

        if (override) {
            name = L('STR_WAVE_NAMED', { n: wave, name: override.name || override.type || L('STR_SPECIAL') });
            for (const grp of override.groups) {
                const interval = grp.interval === undefined ? cfg.spawnInterval : grp.interval;
                for (let i = 0; i < grp.count; i++) {
                    entries.push(entry((grp.delay || 0) + i * interval, grp.enemyId, grp.statMul, grp.scale, !!grp.boss));
                }
            }
        } else {
            const br = WaveMgr.bossRule(wave);
            const boss = br && WaveMgr.isBossWave(wave) ? br : null;
            // waves.json "spawnIntervalMul" [fromWave, x]: slower spawns in the late waves (x1.5 from wave 100).
            const iMul = WaveMgr.stepValue(cfg.spawnIntervalMul || [], wave) || 1;
            const interval = iMul * Math.max(cfg.minSpawnInterval, cfg.spawnInterval - (cfg.spawnIntervalDecayPerWave || 0) * (wave - 1));
            let normalCount = 0;
            if (ms && ms.name) name = L('STR_WAVE_NAMED', { n: wave, name: ms.name });
            if (!boss || boss.keepNormalEnemies) {
                normalCount = Math.round(WaveMgr.enemyCount(wave) * ((ms && ms.countMul) || 1));
                const weights = WaveMgr.weightsFor(wave);
                const shared = share < 1 ? { hp: share, goldReward: share } : null;
                // Undead Mages: a share of the normal enemies, anywhere in the stream (never mutants).
                const mage = WaveMgr.mageShare(wave), mageId = mage > 0 ? cfg.undeadMage.enemyId : '';
                for (let i = 0; i < normalCount; i++) {
                    if (mage > 0 && Math.random() * 100 < mage) { entries.push(entry(i * interval, mageId, shared, 1, false)); continue; }
                    const en = entry(i * interval, WaveMgr.pick(weights), shared, 1, false);
                    WaveMgr.mutate(en, wave);
                    entries.push(en);
                }
                // The extra Undead Mages of the late waves, spread evenly over the stream.
                const extra = WaveMgr.mageExtra(wave);
                for (let i = 0; i < extra; i++) entries.push(entry(normalCount * interval * (i + 0.5) / extra, cfg.undeadMage.enemyId, shared, 1, false));
            }
            if (boss) {
                if (!ms || !ms.name) name = L('STR_WAVE_NAMED', { n: wave, name: L('STR_BOSS') });
                const at = normalCount * interval * 0.5;
                const bossCount = WaveMgr.bossCount(wave, ms);
                // More than "late.spreadFrom - 1" bosses: spread evenly over the stream, else together in its middle.
                const spread = boss.late && bossCount >= (boss.late.spreadFrom || 3);
                for (let i = 0; i < bossCount; i++) {
                    const t = spread ? normalCount * interval * (i + 0.5) / bossCount : at + i * 2;
                    entries.push(entry(t, boss.enemyId, boss.statMul, boss.scale, true));
                }
            }
        }
        entries.sort((a, b) => a.time - b.time);
        return { wave, name, entries };
    }

    /**
     * What a wave will bring, without rolling it (Sharp Eye): one row per enemy kind with its spawn entry
     * (multipliers) and its count. Random waves give the expected counts ("exact" false); mutants are listed
     * as their own rows (expected count, on the walking enemy kinds that can mutate).
     */
    static preview(wave: number): { name: string; rows: Array<{ entry: SpawnEntry; count: number; exact: boolean }> } {
        const cfg = ConfigMgr.waves;
        const { entry, share, ms } = WaveMgr.entryMaker(wave);
        const rows: Array<{ entry: SpawnEntry; count: number; exact: boolean }> = [];
        let override: any = null;
        for (const o of (cfg.overrides || [])) if (o.wave === wave) override = o;
        if (override) {
            for (const grp of override.groups) rows.push({ entry: entry(0, grp.enemyId, grp.statMul, grp.scale, !!grp.boss), count: grp.count, exact: true });
            return { name: L('STR_WAVE_NAMED', { n: wave, name: override.name || override.type || L('STR_SPECIAL') }), rows };
        }
        const br = WaveMgr.bossRule(wave);
        const boss = br && WaveMgr.isBossWave(wave) ? br : null;
        let name = ms && ms.name ? L('STR_WAVE_NAMED', { n: wave, name: ms.name }) : boss ? L('STR_WAVE_NAMED', { n: wave, name: L('STR_BOSS') }) : L('STR_WAVE_N', { n: wave });
        if (!boss || boss.keepNormalEnemies) {
            const n = Math.round(WaveMgr.enemyCount(wave) * ((ms && ms.countMul) || 1));
            const weights = WaveMgr.weightsFor(wave);
            let total = 0;
            for (const id in weights) total += weights[id];
            const shared = share < 1 ? { hp: share, goldReward: share } : null;
            const m = cfg.mutants;
            const mutating = m && wave >= (m.fromWave || 1) ? (m.chancePct || 0) / 100 : 0;
            const types = mutating > 0 ? (m.types || []).filter((t: any) => (t.weight || 0) > 0) : [];
            const typeW = types.reduce((a: number, t: any) => a + t.weight, 0);
            const mage = WaveMgr.mageShare(wave) / 100;
            const mageN = n * mage + WaveMgr.mageExtra(wave);
            if (mageN > 0) rows.push({ entry: entry(0, cfg.undeadMage.enemyId, shared, 1, false), count: mageN, exact: false });
            for (const id in weights) {
                const def = ConfigMgr.enemyDef(id);
                const count = n * (1 - mage) * weights[id] / Math.max(1, total);
                const canMutate = types.length > 0 && def && !def.ranged && !def.flying;
                rows.push({ entry: entry(0, id, shared, 1, false), count: count * (canMutate ? 1 - mutating : 1), exact: false });
                if (!canMutate) continue;
                for (const t of types) {
                    const e = entry(0, id, shared, 1, false);
                    e.mutant = t.id;
                    e.hpMul *= t.hpMul || 1; e.damageMul *= WaveMgr.mutantDamageMul(t, wave); e.speedMul *= t.speedMul || 1;
                    e.goldMul *= t.goldMul || 1; e.scale *= t.scale || 1;
                    rows.push({ entry: e, count: count * mutating * t.weight / typeW, exact: false });
                }
            }
        }
        if (boss) {
            const bossCount = WaveMgr.bossCount(wave, ms);
            rows.push({ entry: entry(0, boss.enemyId, boss.statMul, boss.scale, true), count: bossCount, exact: true });
        }
        return { name, rows };
    }

    /** Spawn weights of the tier that contains this wave. */
    static weightsFor(wave: number): { [id: string]: number } {
        const cfg = ConfigMgr.waves;
        let tier = cfg.tiers[cfg.tiers.length - 1];
        for (const t of cfg.tiers) if (wave >= t.fromWave && wave <= t.toWave) { tier = t; break; }
        if (tier.weights) return tier.weights;
        const out: { [id: string]: number } = {};
        for (const id of (tier.enemies || [])) out[id] = ConfigMgr.enemyDef(id).spawnWeight;
        return out;
    }

    private static pick(weights: { [id: string]: number }): string {
        let total = 0;
        for (const id in weights) total += weights[id];
        let roll = Math.random() * total;
        let last = '';
        for (const id in weights) {
            last = id;
            roll -= weights[id];
            if (roll <= 0) return id;
        }
        return last;
    }

    /** Short description of a wave for the UI. */
    static summary(wave: number): string {
        const plan = WaveMgr.build(wave);
        const counts: { [id: string]: number } = {};
        for (const e of plan.entries) counts[e.enemyId] = (counts[e.enemyId] || 0) + 1;
        const cfg = ConfigMgr.waves;
        let fixed = false;
        for (const o of (cfg.overrides || [])) if (o.wave === wave) fixed = true;
        if (!fixed) return L('STR_N_ENEMIES', { n: plan.entries.length });
        return Object.keys(counts).map(id => `${counts[id]}x ${ConfigMgr.enemyDef(id).name}`).join(', ');
    }
}
