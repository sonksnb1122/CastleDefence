import { DamageType, ShotInfo } from '../core/GameTypes';
import { ConfigMgr } from '../core/ConfigMgr';
import type { Enemy } from './Enemy';
import type { Projectile } from './Projectile';
import type { TowerUnit } from './TowerUnit';
import type { CombatManager } from './CombatManager';

/** A shot whose enemy died on the way flies on to a living enemy this close to it. */
const REDIRECT_RANGE = 80;
/** Area shots also reserve their damage on the enemies this close to the target (part of the explosion radius). */
const SPLASH_RESERVE = 0.7;

/** Damage a flying shot has reserved on one enemy (see reserve / unreserve). */
interface Reservation { e: Enemy; serial: number; amount: number; }

/**
 * Which enemy a tower aims at (target modes, Smart scores), the damage reserved by the shots in flight
 * (no overkill), shot redirection and the next enemy of a chain / piercing bolt.
 *
 * Part of the battle (CombatManager): the battle state (enemies, towers, statistics, buffs) stays on the
 * CombatManager, which keeps every public method as a one-line delegation, so the towers, enemies and skills
 * (and the tests patching CombatManager.prototype) keep calling it. A new tower or enemy behaviour goes here,
 * in the service of its kind; the services call each other through `cm`.
 */
export class TargetingService {
    constructor(private cm: CombatManager) {}

    isValidTarget(tower: TowerUnit, e: Enemy | null): boolean {
        if (!e || !e.alive) return false;
        if (e.flying && tower.def.hitsFlying === false) return false;   // the Catapult cannot hit flying enemies
        if (e.x > ConfigMgr.tower.battlefield.worldWidth) return false; // not on the field yet
        const r = tower.stats().range + e.radius;
        const dx = e.x - tower.cx, dy = e.y - tower.cy;
        return dx * dx + dy * dy <= r * r;
    }

    selectTarget(tower: TowerUnit): Enemy | null {
        // Focus Fire (research "focusFire"): the area the player tapped comes first; nothing there -> the usual mode.
        const f = this.focusTarget(tower);
        if (f) return f;
        if (tower.isBallista) return this.ballistaTarget(tower);
        const mode = tower.save.targetMode;
        if (mode === 'Smart') return this.cm.smartTarget(tower);
        let best: Enemy | null = null;
        let bestScore = Infinity;
        for (const e of this.cm.enemies) {
            if (!this.cm.isValidTarget(tower, e) || this.cm.isOverkill(tower, e)) continue;
            let score: number;
            switch (mode) {
                case 'LowestHP': score = e.hp; break;
                case 'HighestHP': score = -e.hp; break;
                case 'Nearest': score = Math.hypot(e.x - tower.cx, e.y - tower.cy); break;
                default: score = e.x; // First: closest to the wall
            }
            if (score < bestScore) { bestScore = score; best = e; }
        }
        return best;
    }

    /**
     * True when the shots already flying at this enemy are enough to kill it.
     * Towers with "avoidOverkill" in tower.json (Crossbow, Crystal) then aim at another enemy
     * instead of wasting shots; the Catapult does not, its big explosion hits the enemies around it too.
     */
    /**
     * Ballista: only the enemy kinds of tower.json "targets" (empowered = made a mutant by an Undead Mage, mutant,
     * boss), in that order of priority, the one closest to the wall first; none once its shots of the wave are spent
     * (no limit without "shotsPerWave"). An enemy another bolt already kills is skipped (two Ballistas never aim at it).
     */
    ballistaTarget(tower: TowerUnit): Enemy | null {
        if (tower.shotsLeft <= 0) return null;
        const kinds: string[] = tower.def.targets || ['mutant', 'boss'];
        // tower.json "bossFirstFrom" (2/3): a boss past that share of the way to the wall comes before everything.
        const bossFirst = tower.def.bossFirstFrom;
        let best: Enemy | null = null, bestRank = Infinity, bestX = Infinity;
        for (const e of this.cm.enemies) {
            if (!this.cm.isValidTarget(tower, e) || this.cm.isOverkill(tower, e)) continue;
            const rank = bossFirst !== undefined && e.boss && this.wayDone(e) >= bossFirst ? -2   // -1 = not a target kind
                : kinds.findIndex(k => (k === 'empowered' && e.empowered) || (k === 'mutant' && !!e.mutant) || (k === 'boss' && e.boss));
            if (rank === -1) continue;
            if (rank < bestRank || (rank === bestRank && e.x < bestX)) { best = e; bestRank = rank; bestX = e.x; }
        }
        return best;
    }

    /** The enemy is of a Ballista target kind ("empowered", "mutant", "boss"). */
    private ballistaKind(e: Enemy, k: string): boolean {
        return (k === 'empowered' && e.empowered) || (k === 'mutant' && !!e.mutant) || (k === 'boss' && e.boss);
    }

    /** Share of the way from the right end of the field to the wall an enemy has done (0 at the spawn, 1 at the wall). */
    wayDone(e: Enemy): number {
        const fieldW = ConfigMgr.tower.battlefield.worldWidth - this.cm.wallRightX;
        return Math.max(0, Math.min(1, 1 - (e.x - this.cm.wallRightX) / fieldW));
    }

    /**
     * Piercing Bolt path: the enemies (alive, on the field, not in `exclude`) on the straight line from the tower
     * through (tx, ty) up to the end of its range, closer than `width` + their radius to the line, in the order the
     * bolt meets them (from the tower). Enemies between the tower and its target are on the path too.
     */
    piercePath(tower: TowerUnit, tx: number, ty: number, width: number, exclude: Enemy[]): Enemy[] {
        const dx = tx - tower.cx, dy = ty - tower.cy, len = Math.hypot(dx, dy);
        if (len < 1) return [];
        const ux = dx / len, uy = dy / len, reach = Math.max(len, tower.stats().range);
        const ww = ConfigMgr.tower.battlefield.worldWidth;
        const on: Array<{ e: Enemy; t: number }> = [];
        for (const e of this.cm.enemies) {
            if (!e.alive || e.x > ww || exclude.indexOf(e) >= 0) continue;
            const ex = e.x - tower.cx, ey = e.y - tower.cy;
            const t = ex * ux + ey * uy;
            if (t < 0 || t > reach + e.radius) continue;
            if (Math.abs(ex * uy - ey * ux) <= width + e.radius) on.push({ e, t });
        }
        on.sort((a, b) => a.t - b.t);
        return on.map(o => o.e);
    }

    isOverkill(tower: TowerUnit, e: Enemy | null): boolean {
        return !!e && !!tower.def.avoidOverkill && this.cm.doomed(e);
    }

    doomed(e: Enemy): boolean { return e.pendingDamage > 0 && e.hp - e.pendingDamage <= 0; }

    /** The enemy is inside the Focus Fire area (tower.json battlefield "focusRadius" around the tapped point). */
    inFocus(e: Enemy | null): boolean {
        const f = this.cm.focus;
        if (!f || !e) return false;
        const r = (ConfigMgr.tower.battlefield.focusRadius || 110) + e.radius, dx = e.x - f.x, dy = e.y - f.y;
        return dx * dx + dy * dy <= r * r;
    }

    /**
     * Focus Fire: the valid enemy of the tower inside the focus area that is nearest to its centre (the Ballista
     * only takes its own kinds, mutants and bosses), or null (no area, or nothing there the tower can shoot).
     */
    focusTarget(tower: TowerUnit): Enemy | null {
        const f = this.cm.focus;
        if (!f) return null;
        if (tower.isBallista && tower.shotsLeft <= 0) return null;
        const kinds: string[] | null = tower.isBallista ? (tower.def.targets || ['mutant', 'boss']) : null;
        let best: Enemy | null = null, bestD = Infinity;
        for (const e of this.cm.enemies) {
            if (!this.inFocus(e) || !this.cm.isValidTarget(tower, e) || this.cm.isOverkill(tower, e)) continue;
            if (kinds && !kinds.some(k => this.ballistaKind(e, k))) continue;
            const d = (e.x - f.x) * (e.x - f.x) + (e.y - f.y) * (e.y - f.y);
            if (d < bestD) { bestD = d; best = e; }
        }
        return best;
    }

    /** Smart targeting keeps a target unless another one is clearly better (saves weapon turning). */
    shouldRetarget(tower: TowerUnit): boolean {
        // Focus Fire: a tower shooting outside the area turns to it as soon as it has an enemy there (checked every 6 frames).
        if (this.cm.focus && !this.inFocus(tower.target)) {
            tower.focusTimer -= 1;
            if (tower.focusTimer <= 0) { tower.focusTimer = 6; if (this.focusTarget(tower)) return true; }
        }
        if (tower.save.targetMode !== 'Smart' || tower.isBallista) return false;
        tower.retargetTimer -= 1;
        if (tower.retargetTimer > 0) return false;
        tower.retargetTimer = 10; // re-evaluate every 10 frames
        const cur = tower.target;
        if (!cur || !this.cm.isValidTarget(tower, cur)) return true;
        const best = this.cm.smartTarget(tower);
        return !!best && best !== cur && this.cm.smartScore(tower, best) > this.cm.smartScore(tower, cur) * 1.25;
    }

    /**
     * Smart targeting (Research Lab Lv 3):
     *  - every tower: ignores enemies that the shots already in flight will kill (no overkill),
     *    prefers enemies close to the wall (danger) and finishing blows;
     *  - Crossbow (smartRole "closestToWall"): the enemy closest to the wall;
     *  - Crystal: highest damage after defense (lowest def) and the nearest enemies;
     *    marks are used (Hunter's Mark for Crossbow, Arcane Vulnerability for magic);
     *  - Catapult: the enemy at the center of the biggest group inside its explosion.
     */
    smartTarget(tower: TowerUnit): Enemy | null {
        let best: Enemy | null = null, bestScore = -Infinity;
        for (const e of this.cm.enemies) {
            if (!this.cm.isValidTarget(tower, e) || this.cm.isOverkill(tower, e)) continue;
            const sc = this.cm.smartScore(tower, e);
            if (sc > bestScore) { bestScore = sc; best = e; }
        }
        return best;
    }

    smartScore(tower: TowerUnit, e: Enemy): number {
        const s = tower.stats();
        const types = tower.def.damageTypes as DamageType[];
        const hpLeft = e.hp - e.pendingDamage;
        if (hpLeft <= 0) return -1e9 + e.hp;               // already dead once the shots land
        // Damage of one shot against this enemy (defense, marks).
        const hit = (en: Enemy) => {
            let m = -Infinity;
            for (const t of types) m = Math.max(m, this.cm.defenseMultiplier(en, t) * (1 + en.markBonus(tower.save.id, t) / 100));
            return Math.max(0.01, m) * tower.baseDamage() * (1 + this.cm.buff('damage', tower.save.id) / 100);
        };
        // Length of the field between the spawn and the wall (used for the "close to the wall" weights).
        const fieldW = ConfigMgr.tower.battlefield.worldWidth - this.cm.wallRightX;
        // Useful damage: never more than what is left (no overkill); a kill is worth a bonus.
        const useful = (en: Enemy) => {
            const left = en.hp - en.pendingDamage;
            if (left <= 0) return 0;
            const d = hit(en);
            return Math.min(d, left) / en.maxHp + (d >= left ? 0.5 : 0);
        };
        if (s.explosion > 40 && tower.def.explosionBuffable) {
            // tower.json "smartBossFrom" (Catapult 0.5): a boss past that share of the way to the wall comes first
            // (the one closest to the wall), before any crowd.
            const from = tower.def.smartBossFrom;
            if (from !== undefined && e.boss && this.wayDone(e) >= from) return 1e6 + this.wayDone(e);
            // Area towers: total useful damage of the explosion centred on this enemy.
            const r2 = s.explosion * s.explosion;
            let total = 0;
            const bossBonus = tower.def.smartBossBonus || 0;
            for (const o of this.cm.enemies) {
                if (!o.alive || (o.flying && tower.def.hitsFlying === false)) continue;
                const dx = o.x - e.x, dy = o.y - e.y;
                if (dx * dx + dy * dy <= r2) {
                    const c = Math.max(0, Math.min(1, 1 - (o.x - this.cm.wallRightX) / fieldW));
                    const od = 1 + 2 * c;
                    if (o.boss && bossBonus > 0 && o.hp - o.pendingDamage > 0) {
                        // A boss has so much HP that one hit is a small share of it: count a hit as a whole
                        // enemy, weighted more and more as the boss gets close to the wall ("smartBossBonus").
                        total += od * (1 + bossBonus * c);
                    } else total += useful(o) * od;
                }
            }
            return total;
        }
        // Crossbow: its job is the enemy closest to the wall (skipping the ones the shots in flight will kill).
        if (tower.def.smartRole === 'closestToWall') {
            // Flying casters (Bats) first when no standing Halo shield covers their lane: their fireballs would hit the wall.
            const base = e.def.ranged && !e.boss && !this.cm.shieldCovers(e.y) ? 20 - (e.x - this.cm.wallRightX) / fieldW : 10 - (e.x - this.cm.wallRightX) / fieldW;
            // With Piercing Bolt: the target whose bolt path goes through the most other enemies (up to its maximum) first.
            const pb = tower.pierce ? tower.pierce() : null;
            if (!pb) return base;
            return 100 * Math.min(pb.maxTargets, this.piercePath(tower, e.x, e.y, pb.width, [e]).length) + base;
        }
        // Single target (Crystal): enemies close to the wall get a much higher priority
        // (x1 at the spawn, x5 at a quarter of the field, up to x9 at the wall), then damage dealt and distance.
        const c = Math.max(0, Math.min(1, 1 - (e.x - this.cm.wallRightX) / fieldW));
        const nearWall = 1 + 4 * c + (c > 0.75 ? 16 * (c - 0.75) : 0);
        const dist = Math.hypot(e.x - tower.cx, e.y - tower.cy);
        return useful(e) * nearWall * (1 + e.wallDamage() / 100) * (1.1 - 0.2 * dist / Math.max(1, s.range));
    }

    avoidsOverkill(towerId: string): boolean { const d = ConfigMgr.towerDef(towerId); return !!(d && d.avoidOverkill); }

    /** computeDamage without the random parts (no dodge, no crit). */
    expectedDamage(shot: ShotInfo, e: Enemy): number {
        if (shot.maxHpPct) return this.cm.ballistaDamage(shot, e);
        const base = shot.damage * (1 + this.cm.buff('damage', shot.towerId) / 100);
        let normal = -Infinity;
        for (const type of shot.damageTypes) {
            let d = base * this.cm.defenseMultiplier(e, type);
            let pct = 0;
            for (const p of this.cm.ampSources(e, shot.towerId, type)) pct += p.pct;
            d *= 1 + pct / 100;
            if (type === 'physic') d *= 1 - e.abilityValue('physicDamageReduction') / 100;
            if (d > normal) normal = d;
        }
        if (shot.isAoe) normal *= 1 - e.abilityValue('aoeReduction') / 100;
        return this.cm.reduceFinal(e, Math.max(1, normal), shot.towerId);
    }

    /**
     * The enemy of a shot died before the shot landed: send the shot to the nearest living enemy
     * (within REDIRECT_RANGE) that is not already doomed, so the shot is not wasted.
     */
    redirect(p: Projectile) {
        // When every enemy around is already doomed, the shot still goes to the nearest one: the reserved shots
        // may miss or be dodged, and an area shot still hits the enemies around it.
        let best: Enemy | null = null, bestD = REDIRECT_RANGE * REDIRECT_RANGE;
        let fallback: Enemy | null = null, fallbackD = REDIRECT_RANGE * REDIRECT_RANGE;
        for (const e of this.cm.enemies) {
            if (!e.alive || e.x > ConfigMgr.tower.battlefield.worldWidth) continue;
            const dx = e.x - p.tx, dy = e.y - p.ty, d = dx * dx + dy * dy;
            if (this.cm.doomed(e)) { if (d < fallbackD) { fallbackD = d; fallback = e; } continue; }
            if (d < bestD) { bestD = d; best = e; }
        }
        best = best || fallback;
        if (!best) return;
        p.target = best;
        this.cm.unreserve(p.shot);
        this.cm.reserve(p.shot, best);
    }

    /**
     * Reserve the expected damage of a flying shot: on its target and, for an area shot, on the
     * enemies close around it (they are very likely inside the explosion when it lands).
     * Other towers then skip the enemies these reservations already kill.
     */
    reserve(shot: ShotInfo, target: Enemy) {
        const list: Reservation[] = [];
        const add = (e: Enemy) => {
            const amount = this.cm.expectedDamage(shot, e);
            e.pendingDamage += amount;
            list.push({ e, serial: e.serial, amount });
        };
        add(target);
        if (shot.isAoe && shot.explosionRange > 0) {
            const r = shot.explosionRange * SPLASH_RESERVE, r2 = r * r;
            for (const o of this.cm.enemies) {
                if (o === target || !o.alive) continue;
                const dx = o.x - target.x, dy = o.y - target.y;
                if (dx * dx + dy * dy <= r2) add(o);
            }
        }
        (shot as any).reserved = list;
    }

    /** Give back the reservations of a shot (it landed or changed target). */
    unreserve(shot: ShotInfo) {
        const list: Reservation[] | undefined = (shot as any).reserved;
        if (!list) return;
        for (const r of list) if (r.e.serial === r.serial) r.e.pendingDamage = Math.max(0, r.e.pendingDamage - r.amount);
        (shot as any).reserved = null;
    }

    /** False for towers that cannot hit flying enemies (tower.json "hitsFlying": false, the Catapult). */
    hitsFlying(towerId: string): boolean {
        const t = ConfigMgr.towerDef(towerId);
        return !t || t.hitsFlying !== false;
    }

    /**
     * Nearest living enemy not hit yet within `range` (slowed ones first with Conductor). With `exploded` (Chain
     * Lightning from its 2nd jump): the explosion's enemies count as not hit yet when they are between `bandMin`
     * and `bandMax` px away (they were hit by the explosion, not by the lightning).
     */
    nextJump(hit: Enemy[], fromX: number, fromY: number, range: number, preferSlowed: boolean,
        exploded: Enemy[] | null = null, bandMin = 0, bandMax = 0): Enemy | null {
        let next: Enemy | null = null, slowed: Enemy | null = null;
        const far = Math.max(range, exploded ? bandMax : 0);
        let best = far * far, bestSlow = far * far;
        const min2 = bandMin * bandMin, max2 = bandMax * bandMax, r2 = range * range;
        for (const e of this.cm.enemies) {
            if (!e.alive) continue;
            const d = (e.x - fromX) * (e.x - fromX) + (e.y - fromY) * (e.y - fromY);
            if (hit.indexOf(e) >= 0) {
                // Only an explosion target the lightning has not struck (it is in `hit` once, from the explosion).
                if (!exploded || exploded.indexOf(e) < 0 || hit.lastIndexOf(e) !== hit.indexOf(e) || d < min2 || d > max2) continue;
            } else if (d > r2) continue;
            if (d <= best) { best = d; next = e; }
            if (preferSlowed && d <= bestSlow && e.slowed) { bestSlow = d; slowed = e; }
        }
        return slowed || next;
    }
}
