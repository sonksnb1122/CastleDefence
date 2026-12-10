import { L } from '../core/Loc';
import { Node, Graphics, UIOpacity, UITransform, isValid, Color, Sprite } from 'cc';
import { DemoBuffs } from './DemoBuffs';
import { Assets } from '../core/Assets';
import { WallService } from '../core/services/WallService';
import { ConfigMgr } from '../core/ConfigMgr';
import { Display } from '../core/Display';
import { DamageResult, DamageType, ShotInfo } from '../core/GameTypes';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { hex, mk, sprite } from '../views/common/UIKit';
import { CombatText } from './CombatText';
import { Enemy, IEnemyHost } from './Enemy';
import { Projectile } from './Projectile';
import { SpriteAnim } from './SpriteAnim';
import { ITowerHost, TowerUnit } from './TowerUnit';
import { SpawnEntry, WaveMgr, WavePlan } from './WaveMgr';
import { WaveStats } from './WaveStats';
import { SetBonuses } from './SetBonuses';
import { ISkillHost, SkillManager } from './SkillManager';
import { passiveParams } from './EffectScaling';
import { DamagePipeline } from './DamagePipeline';
import { ObjectPool } from './ObjectPool';
import { EffectService } from './EffectService';
import { TargetingService } from './TargetingService';

/** A short visual effect. `kind` says which pool it goes back to. */
interface Fx { kind: 'impact' | 'ground' | 'ring' | 'line'; node: Node; anim?: SpriteAnim; g?: Graphics; life: number; total: number; op?: UIOpacity; owner?: Enemy | null; }

export interface CombatEvents {
    onWallChanged(): void;
    onWaveCleared(wave: number, goldFromKills: number): void;
    onGameOver(wave: number): void;
}

const MAX_FLOAT_TEXTS = 70;
/** Damage texts on one enemy are stacked in rows above its head (newest at the bottom). */
const TEXT_ROWS = 3;
const TEXT_ROW_H = 19;
/** Wall of the menu battle (it never takes damage): HP and defense the Halo shields are made from. */
const DEMO_WALL = { hp: 4000, def: 50 };

/**
 * Runs one battle: spawning, targeting, projectiles, explosions and the single
 * damage pipeline every tower goes through.
 */
export class CombatManager implements IEnemyHost, ITowerHost, ISkillHost {
    enemies: Enemy[] = [];
    towers: TowerUnit[] = [];
    projectiles: Projectile[] = [];
    wallRightX: number;
    active = false;
    /** Focus Fire point (world space) the player tapped, or null: see TargetingService.focusTarget. */
    focus: { x: number; y: number } | null = null;
    wave = 0;
    plan: WavePlan | null = null;
    goldFromKills = 0;
    /** Energy Cores dropped by the bosses of this wave (waves.json "bossCoreDrop"). */
    coresFromKills = 0;
    /** Crystals of Life dropped by the bosses with Gift from Death this wave (waves.json "giftFromDeath.crystalDrop"). */
    crystalsFromKills = 0;
    /** Soul Fragments dropped by the bosses this wave (from wave 150, waves.json "bossSoulDrop"). */
    soulsFromKills = 0;
    /** Raw Gemstones dropped by mutants and bosses this wave (equipment.json "gemDrop"), by kind. */
    gemsFromKills: { [gem: string]: number } = {};
    /** Statistics of the running (or last) wave, see WaveStats. */
    stats = new WaveStats();
    /** Active skills (skills.json). */
    skills: SkillManager;
    /** Hits on the wall still blocked by Barrier Block (this wave only). */
    barrierCharges = 0;
    /** Seconds left of the passives Last Stand (wall kept at 1 HP) and Bulwark (wall defense multiplied). */
    lastStandTime = 0;
    bulwarkTime = 0;

    // Who is dealing the damage that applyDamage is about to apply (wave statistics).
    ctxTower = '';
    /** Uid of the tower whose hit is being applied (its kills: TowerUnit.onKill, Hemorrhage / Rupture equipment), 0 otherwise. */
    ctxTowerUid = 0;
    /** The whole hit belongs to this effect (chain jump, Bleed burst, stun-immune hit). */
    ctxEffect: { key: string; name: string } | null = null;
    /** The current hit is true damage (Ballista bolt): no final reduction. */
    ctxTrue = false;
    /** Flat bonus parts of the current hit (Heavy Impact, Hunter's Mark x5). */
    ctxFlat: Array<{ key: string; name: string; amount: number }> = [];

    queue: SpawnEntry[] = [];
    elapsed = 0;
    fx: Fx[] = [];
    floats: CombatText[] = [];
    /** Texts stacked on each enemy (see enemyFloat). */
    stacks = new Map<Enemy, CombatText[]>();
    serialSeq = 0;
    // Pools (ObjectPool): finished objects keep their (hidden) nodes and are reused instead of being destroyed.
    enemyPool = new ObjectPool<Enemy>(() => new Enemy(this.enemyLayer));
    projectilePool = new ObjectPool<Projectile>(() => new Projectile(this.fxLayer));
    fxPool = {
        impact: new ObjectPool<Fx>(() => this.makeFx('impact')), ground: new ObjectPool<Fx>(() => this.makeFx('ground')),
        ring: new ObjectPool<Fx>(() => this.makeFx('ring')), line: new ObjectPool<Fx>(() => this.makeFx('line')),
    };
    /**
     * Lines (chains): all drawn by ONE Graphics, redrawn every frame while some are alive (one Graphics node per
     * shape cost one draw call each). Rings (explosion radius, Arcane Rupture): two sprites each (the halo ring
     * picture tinted and scaled + a light disc), 2 triangles each instead of hundreds for a Graphics circle, and
     * in the halo layer so they all batch together.
     */
    shapes: Array<{ line: boolean; x: number; y: number; x2: number; y2: number; r: number; color: string; fillA: number; strokeA: number; width: number; life: number; total: number; ring?: Sprite; disc?: Sprite | null; rgb?: any; fx?: boolean }> = [];
    ringPool = new ObjectPool<Sprite>(() => sprite(this.haloLayerNode(), null, 1, 1));
    discPool = new ObjectPool<Sprite>(() => sprite(this.haloLayerNode(), null, 1, 1));
    shapeGfx: Graphics | null = null;
    shapesShown = false;
    /** Halo Spire rings: sprites under one node of their own, so they batch together (halo atlas). */
    haloLayer: Node | null = null;
    haloPool = new ObjectPool<Fx>(() => {
        const sp = sprite(this.haloLayerNode(), null, 1, 1);
        return { kind: 'impact', node: sp.node, anim: new SpriteAnim(sp), life: 0, total: 1 };
    });
    /** Effects drawn under the enemies (big explosions, see impactFx). */
    groundFxLayer: Node;
    textPool = new ObjectPool<CombatText>(() => new CombatText(this.textLayer));
    /** Projectiles of ranged enemies flying to the wall (their nodes come from the impact fx pool). */
    enemyShots: Array<{ f: Fx; x: number; y: number; tx: number; tipX: number; speed: number; damage: number; type: string; impact: any; boss: boolean }> = [];
    sortTimer = 0;
    gameOver = false;
    rm = ResourceMgr.inst;
    /**
     * Demo battle (main menu background): no buffs, no rewards, no sound,
     * the wall cannot be damaged and the fight never ends.
     */
    demo = false;

    /** The parts of the battle logic (see their files); the public methods below delegate to them. */
    readonly targeting = new TargetingService(this);
    readonly damage = new DamagePipeline(this);
    readonly effects = new EffectService(this);
    /** Equipment set bonuses in combat (part 3b). */
    readonly sets = new SetBonuses(this);

    /** Research + hero buff; in demo mode the menu battle's own buffs (DemoBuffs), never the player data. */
    buff(key: string, towerId?: string): number { return this.demo ? DemoBuffs.buff(key, towerId) : this.rm.buff(key, towerId); }
    /** A hero owns this passive skill (never in demo mode). */
    hasPassive(id: string): boolean { return this.buff('passive:' + id) > 0; }
    /** Owned and not recharging (passives with "cooldownWaves"). */
    passiveReady(id: string): boolean { return this.hasPassive(id) && this.rm.skills.passiveReady(id); }
    startPassiveCooldown(id: string) { this.rm.skills.startPassiveCooldown(id); }

    constructor(public enemyLayer: Node, public fxLayer: Node, public textLayer: Node, public events: CombatEvents) {
        const wall = ConfigMgr.tower.battlefield.wall;
        this.wallRightX = wall.x + wall.width;
        // Layer just below the enemies, for impacts that must not hide them.
        const parent = enemyLayer.parent;
        this.groundFxLayer = mk('GroundFx', parent || fxLayer);
        if (parent) this.groundFxLayer.setSiblingIndex(parent.children.indexOf(enemyLayer));
        this.skills = new SkillManager(this, fxLayer, this.groundFxLayer);
    }

    get enemiesLeft(): number { return this.queue.length + this.enemies.filter(e => e.alive).length; }

    // ------------------------------------------------------------------ wave control
    startWave(wave: number) {
        this.shieldRaised.clear();   // every Halo Spire raises one shield per wave
        this.overloadAt.clear(); this.overloadUsed.clear(); this.rebuilt.clear(); this.mendTimers.clear();
        this.sets.reset();
        for (const t of this.towers) if (t.isBallista) t.resetShots();
        this.wave = wave;
        this.plan = WaveMgr.build(wave);
        this.queue = this.plan.entries.slice();
        this.elapsed = 0;
        this.goldFromKills = 0;
        this.coresFromKills = 0;
        this.crystalsFromKills = 0;
        this.soulsFromKills = 0;
        this.gemsFromKills = {};
        this.gameOver = false;
        this.focus = null;
        this.active = true;
        this.barrierCharges = 0;
        this.lastStandTime = 0;
        this.bulwarkTime = 0;
        this.stats.reset(wave, this.towers.map(t => ({ id: t.save.id, name: (t.def && t.def.name) || t.save.id })));
    }


    /** Demo mode: spawn one enemy right away (the menu background keeps calling this). */
    spawnDemo(enemyId: string, hpMul: number, speedMul: number) {
        this.spawn({ time: 0, enemyId, hpMul, damageMul: 1, speedMul, goldMul: 1, scale: 1, boss: false, defAdd: 0 });
    }

    /**
     * Stats of an enemy of a spawn entry at a wave, research curses applied (`buff`); `demo`: the menu battle
     * (no wave rules). Also used by the Sharp Eye window to show the next wave.
     */
    static spawnStats(entry: SpawnEntry, wave: number, buff: (k: string) => number, demo = false) {
        const def = ConfigMgr.enemyDef(entry.enemyId);
        const defMax = entry.defMax || WaveMgr.defCaps().normal;
        // Consistent rounding: HP / damage / gold are rounded to integers, speed keeps decimals.
        return {
            hp: Math.max(1, Math.round(def.hp * entry.hpMul * (1 - Math.min(90, buff('enemyHpReduce')) / 100))),
            // Base damage + the wave's flat add (x "damagePerWave" of the enemy), times boss / mutant multipliers.
            damage: Math.max(0, Math.round((def.damage + (entry.damageAdd || 0) * (def.damagePerWave === undefined ? 1 : def.damagePerWave))
                * entry.damageMul * (1 - Math.min(90, buff('enemyDamageReduce')) / 100))),
            moveSpeed: Math.max(0, def.moveSpeed * entry.speedMul * (1 - Math.min(90, buff('enemyMoveSpeedReduce')) / 100)),
            goldReward: Math.round(def.goldReward * entry.goldMul),
            scale: entry.scale,
            boss: entry.boss,
            physicDef: Math.min(defMax, def.physicDef + entry.defAdd),
            magicDef: Math.min(defMax, def.magicDef + entry.defAdd),
            statusResist: demo ? undefined : WaveMgr.statusResist(wave, entry.boss),
            finalReduce: demo ? 0 : WaveMgr.finalReduce(wave, entry.boss),
            mutant: entry.mutant,
            gift: demo ? 0 : Math.round(WaveMgr.giftFromDeath(wave, !!entry.boss)),
            // enemy.json spell "maxCastsByWave" [wave, n] (Undead Mage summon): casts per enemy at this wave.
            spellMax: (def.spells || []).map((sp: any) => sp.maxCastsByWave ? WaveMgr.stepValue(sp.maxCastsByWave, wave) : Infinity),
        };
    }

    spawn(entry: SpawnEntry, at?: { x: number; y: number }) {
        const def = ConfigMgr.enemyDef(entry.enemyId);
        const bf = ConfigMgr.tower.battlefield;
        const stats = CombatManager.spawnStats(entry, this.wave, k => this.buff(k), this.demo);
        const y = at ? at.y : bf.enemyLaneY[0] + Math.random() * (bf.enemyLaneY[1] - bf.enemyLaneY[0]);
        const e = this.enemyPool.take();
        e.spawn(def, stats, at ? at.x : bf.spawnX, y);
        e.serial = ++this.serialSeq;
        this.enemies.push(e);
        if (entry.boss && !this.demo) G.main.playSfx('boss');
        if (e.gift > 0) this.float(L('STR_FL_GIFT', { n: e.gift }), e.x - 140, e.y + 90, '#7dffb0', 16, true);
    }

    // ------------------------------------------------------------------ update
    update(dt: number) {
        this.skills.update(dt);
        // Visual effects keep running even between waves.
        for (let i = this.fx.length - 1; i >= 0; i--) {
            const f = this.fx[i];
            if (!this.updateFx(f, dt)) { this.fx.splice(i, 1); f.node.active = false; if (f.owner) { f.owner.hitFx = false; f.owner = null; } this.fxPool[f.kind].release(f); }
        }
        this.updateShapes(dt);
        for (let i = this.floats.length - 1; i >= 0; i--) {
            const t = this.floats[i];
            if (t.update(dt)) continue;
            if (t.stack) { const k = t.stack.indexOf(t); if (k >= 0) t.stack.splice(k, 1); t.stack = null; }
            this.textPool.release(this.floats.splice(i, 1)[0]);
        }

        const host = this.active ? this : null;
        this.assignHalos();
        for (const t of this.towers) t.update(dt, host);
        this.updateShields(dt);

        if (this.active) {
            if (this.lastStandTime > 0) this.lastStandTime -= dt;
            if (this.bulwarkTime > 0) this.bulwarkTime -= dt;
            if (!this.demo) this.sets.update(dt);
            this.elapsed += dt;
            this.stats.time += dt;
            if (this.overloadAt.size) this.updateOverload();
            if (!this.demo) this.updateTimedMend(dt);
            while (this.queue.length > 0 && this.queue[0].time <= this.elapsed) this.spawn(this.queue.shift()!);
        }

        for (const e of this.enemies) e.update(dt, this);

        this.updateEnemyShots(dt);
        this.updateSummons(dt);

        for (let i = this.projectiles.length - 1; i >= 0; i--) {
            const p = this.projectiles[i];
            if (p.target && !p.target.alive) this.redirect(p);
            if (p.update(dt)) {
                this.unreserve(p.shot);
                this.explode(p.shot, p.tx, p.ty, p.target, p.cfg);
                p.release();
                this.projectilePool.release(p);
                this.projectiles.splice(i, 1);
            }
        }

        for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            if (e.removed) { this.dropTexts(e); e.release(); this.enemyPool.release(e); this.enemies.splice(i, 1); }
        }

        // Draw order: enemies lower on the screen are in front.
        this.sortTimer -= dt;
        if (this.sortTimer <= 0 && this.enemies.length > 1) {
            this.sortTimer = 0.4;
            const sorted = this.enemies.slice().sort((a, b) => b.y - a.y);
            for (let i = 0; i < sorted.length; i++) sorted[i].node.setSiblingIndex(i);
        }

        if (this.active && !this.demo && !this.gameOver && this.queue.length === 0 && !this.enemies.some(e => e.alive)) {
            this.active = false;
            for (const p of this.projectiles) { p.release(); this.projectilePool.release(p); }
            this.projectiles.length = 0;
            this.skills.clear();
            // The Halo Spire shields go down with the wave (a new wave starts with new ones).
            for (const sh of this.shields) if (sh.state !== 'collapse') { sh.state = 'collapse'; this.playShield(sh, 'collapse'); }
            this.events.onWaveCleared(this.wave, this.goldFromKills);
        }
    }

    /** Remove everything that belongs to the running battle. */
    clear() {
        const all: Node[] = [];
        for (const e of this.enemies.concat(this.enemyPool.drain())) all.push(e.node);
        for (const p of this.projectiles.concat(this.projectilePool.drain())) all.push(...p.nodes);
        for (const f of this.fx.concat(this.fxPool.impact.drain(), this.fxPool.ground.drain(), this.fxPool.ring.drain(), this.fxPool.line.drain())) all.push(f.node);
        for (const sh of this.enemyShots) all.push(sh.f.node);
        this.enemyShots.length = 0;
        for (const h of this.shields.map(x => x.f).concat(this.haloPool.drain())) all.push(h.node);
        this.shields.length = 0; this.shieldRaised.clear(); this.overloadAt.clear(); this.overloadUsed.clear(); this.rebuilt.clear();
        for (const sh of this.shapes) if (!sh.line) { if (sh.ring) all.push(sh.ring.node); if (sh.disc) all.push(sh.disc.node); }
        for (const sp of this.ringPool.drain().concat(this.discPool.drain())) all.push(sp.node);
        this.shapes.length = 0; this.shapesShown = false;
        if (this.shapeGfx && isValid(this.shapeGfx.node)) this.shapeGfx.clear();
        this.summons.length = 0;
        for (const t of this.floats.concat(this.textPool.drain())) all.push(t.node);
        for (const n of all) if (isValid(n)) n.destroy();
        this.enemies.length = 0; this.projectiles.length = 0; this.fx.length = 0; this.floats.length = 0;
        this.queue.length = 0;
        this.stacks.clear();
        this.skills.clear();
        this.focus = null;
        this.active = false;
    }

    // ------------------------------------------------------------------ targeting (shared by every tower)
    /** TargetingService.isValidTarget */
    isValidTarget(tower: TowerUnit, e: Enemy | null): boolean { return this.targeting.isValidTarget(tower, e); }

    /** TargetingService.selectTarget */
    selectTarget(tower: TowerUnit): Enemy | null { return this.targeting.selectTarget(tower); }

    /**
     * True when the shots already flying at this enemy are enough to kill it.
     * Towers with "avoidOverkill" in tower.json (Crossbow, Crystal) then aim at another enemy
     * instead of wasting shots; the Catapult does not, its big explosion hits the enemies around it too.
     */
    isOverkill(tower: TowerUnit, e: Enemy | null): boolean { return this.targeting.isOverkill(tower, e); }

    /** TargetingService.doomed */
    doomed(e: Enemy): boolean { return this.targeting.doomed(e); }

    /** Smart targeting keeps a target unless another one is clearly better (saves weapon turning). */
    shouldRetarget(tower: TowerUnit): boolean { return this.targeting.shouldRetarget(tower); }

    /**
     * Smart targeting (Research Lab Lv 3):
     *  - every tower: ignores enemies that the shots already in flight will kill (no overkill),
     *    prefers enemies close to the wall (danger) and finishing blows;
     *  - Crossbow (smartRole "closestToWall"): the enemy closest to the wall;
     *  - Crystal: highest damage after defense (lowest def) and the nearest enemies;
     *    marks are used (Hunter's Mark for Crossbow, Arcane Vulnerability for magic);
     *  - Catapult: the enemy at the center of the biggest group inside its explosion.
     */
    smartTarget(tower: TowerUnit): Enemy | null { return this.targeting.smartTarget(tower); }

    /** TargetingService.smartScore */
    smartScore(tower: TowerUnit, e: Enemy): number { return this.targeting.smartScore(tower, e); }

    spawnProjectile(tower: TowerUnit, shot: ShotInfo, target: Enemy, fromX: number, fromY: number, angleDeg: number) {
        const cfg = tower.lv.sprite.projectile;
        const speed = cfg.speed * (1 + (this.buff('projectileSpeed', shot.towerId) + (shot.eq ? shot.eq.projectileSpeed || 0 : 0)) / 100);
        (shot as any).impact = tower.lv.sprite.impact;
        // Expected damage (no crit) so the next shots go to other enemies instead of overkilling this one.
        this.reserve(shot, target);
        const p = this.projectilePool.take();
        // tower.json "projectileScale" (Ballista 3.5): the projectile drawn bigger than the tower scale.
        p.launch(shot, cfg, target, fromX, fromY, angleDeg, speed, tower.scale * (tower.def.projectileScale || 1));
        this.projectiles.push(p);
        if (!this.demo) G.main.playSfx('shoot_' + shot.towerId, 'shoot');
    }

    /** TargetingService.avoidsOverkill */
    avoidsOverkill(towerId: string): boolean { return this.targeting.avoidsOverkill(towerId); }

    /** computeDamage without the random parts (no dodge, no crit). */
    expectedDamage(shot: ShotInfo, e: Enemy): number { return this.targeting.expectedDamage(shot, e); }

    /**
     * The enemy of a shot died before the shot landed: send the shot to the nearest living enemy
     * (within REDIRECT_RANGE) that is not already doomed, so the shot is not wasted.
     */
    redirect(p: Projectile) { return this.targeting.redirect(p); }

    /**
     * Reserve the expected damage of a flying shot: on its target and, for an area shot, on the
     * enemies close around it (they are very likely inside the explosion when it lands).
     * Other towers then skip the enemies these reservations already kill.
     */
    reserve(shot: ShotInfo, target: Enemy) { return this.targeting.reserve(shot, target); }

    /** Give back the reservations of a shot (it landed or changed target). */
    unreserve(shot: ShotInfo) { return this.targeting.unreserve(shot); }

    // ------------------------------------------------------------------ damage pipeline
    /**
     * The one place where tower damage is computed:
     *  1-2 base damage with damage buffs
     *  3-5 effective defense (may be negative) -> multiplier -> normal damage
     *      (for physic+magic towers the higher of the two results is used)
     *  6-7 critical roll and multiplier
     *  8-9 floor, minimum 1
     */
    computeDamage(shot: ShotInfo, e: Enemy, baseMul = 1, flatBonus = 0): DamageResult { return this.damage.computeDamage(shot, e, baseMul, flatBonus); }

    /** 1 - EffectiveDefense / 100, where EffectiveDefense = def * 2 - reductions (not clamped). */
    defenseMultiplier(e: Enemy, type: DamageType, pen = 0, ignore = 0): number { return this.damage.defenseMultiplier(e, type, pen, ignore); }

    /** Steps 10-12: apply to HP, check death, pay the reward once. */
    applyDamage(e: Enemy, res: DamageResult) { return this.damage.applyDamage(e, res); }

    /** Damage left after the enemy's final damage reduction (at least 1). */
    reduceFinal(e: Enemy, amount: number, towerId = ''): number { return this.damage.reduceFinal(e, amount, towerId); }
    /** DamagePipeline.ampSources */
    ampSources(e: Enemy, towerId: string, type: DamageType) { return this.damage.ampSources(e, towerId, type); }

    // ------------------------------------------------------------------ skills (ISkillHost)
    /** Skill damage: true damage (no defense, no crit), counted under "Skills" in the wave statistics. */
    skillHit(e: Enemy, amount: number, skill: any) { return this.damage.skillHit(e, amount, skill); }

    skillCast(skill: any) {
        if (this.demo) return;
        this.stats.tower('skill', L('STR_SKILLS'));
        this.stats.trigger('skill_' + skill.id, skill.name, 'skill', !!(skill.effect && skill.effect.damagePct));
    }

    /** Holy Heal: the wall gets its full HP back. */
    healWall() {
        if (this.demo) return;
        const max = this.rm.wallMaxHp();
        const gain = Math.max(0, max - this.rm.data.wallHp);
        this.rm.data.wallHp = max;
        this.rm.notify();
        this.float('+' + Math.round(gain), this.wallRightX - 20, 470, '#7bd66a', 20, true);
        this.events.onWallChanged();
    }

    /** Wave statistics of one hit: HP really removed, split between the tower and its effects. */
    recordHit(e: Enemy, res: DamageResult) { return this.damage.recordHit(e, res); }

    onEnemyKilled(e: Enemy) {
        if (e.rewarded) return;
        e.rewarded = true;
        if (!this.demo) this.stats.kills++;
        // The tower whose hit killed it: its equipment (killReload) and set bonuses (kill counts; Long Range
        // Sentinel 3/5: an Undead Mage summons less on death).
        const killer = this.ctxTowerUid ? this.towerByUid(this.ctxTowerUid) : null;
        if (killer && typeof killer.onKill === 'function') {
            killer.onKill();
            if (!this.demo) { this.sets.onKill(killer); if (killer.isBallista) e.summonMul = this.sets.summonMul(killer); }
        }
        if (!this.demo) this.onKillPassives(e, killer && typeof killer.eq === 'function' ? killer.eq() : null);
        const gold = this.demo ? e.goldReward : this.rm.killGold(e.goldReward) + (!e.boss && this.hasPassive('p_treasure_hunter') ? (passiveParams('p_treasure_hunter').gold || 1) : 0);
        this.float('+' + gold, e.x + 8, e.y - 6, '#f2c14e', 15, true, 'gold');
        if (this.demo) return;
        this.goldFromKills += gold;
        this.rm.add({ gold });
        if (e.boss) {
            // Bosses drop Energy Cores.
            // waves.json "bossCoreDrop": base + floor(wave / perWaves) cores per boss (more in the later waves),
            // + "bonus" [fromWave, cores] (+3 from wave 70). Every boss, the Lich King too.
            const drop = ConfigMgr.waves.bossCoreDrop || {};
            const cores = typeof drop === 'number' ? drop : (drop.base || 0) + (drop.perWaves > 0 ? Math.floor(this.wave / drop.perWaves) : 0) + WaveMgr.stepValue(drop.bonus || [], this.wave);
            if (cores > 0) {
                this.coresFromKills += cores;
                this.rm.add({ core: cores });
                this.float('+' + cores, e.x + 8, e.y + 18, '#7fd8ff', 18, true, 'core');
            }
            // Bosses with Gift from Death also drop Crystals of Life (tier 4 research).
            const crystals = e.gift > 0 ? (ConfigMgr.waves.giftFromDeath.crystalDrop || 0) : 0;
            if (crystals > 0) {
                this.crystalsFromKills += crystals;
                this.rm.add({ crystal: crystals });
                this.float('+' + crystals, e.x + 8, e.y + 44, '#7dffb0', 20, true, 'crystal');
            }
            // From wave 150 every boss also drops Soul Fragments (6-star hero promotion).
            const souls = CombatManager.bossSouls(this.wave);
            if (souls > 0) {
                this.soulsFromKills += souls;
                this.rm.add({ soul: souls });
                this.float('+' + souls, e.x + 8, e.y + 70, '#d2a2ff', 20, true, 'soul');
            }
        }
        // Raw Gemstones (hero equipment crafting): mutants by chance, every boss a few.
        if (e.boss || e.mutant) {
            const gems = this.rm.equipment.rollDrop(e.boss ? 'boss' : 'mutant', this.wave);
            if (gems.length) {
                this.rm.equipment.addDrop(gems);
                for (const g of gems) this.gemsFromKills[g.kind] = (this.gemsFromKills[g.kind] || 0) + 1;
                // The float takes the color of the best rarity dropped.
                const rs = ConfigMgr.equipment.gemRarities as any[];
                const best = rs[Math.max(...gems.map(g => rs.findIndex(r => r.id === g.rarity)))];
                this.float('+' + gems.length + ' ◆', e.x - 14, e.y + 96, best ? best.color : '#ffffff', 18, true);
            }
        }
        G.main.playSfx('die_' + e.def.id, e.def.sfx && e.def.sfx.die);
        G.main.playSfx('coin');
    }

    /** Soul Fragments of one boss at this wave: waves.json "bossSoulDrop" base + floor((wave - fromWave) / perWaves). */
    static bossSouls(wave: number): number {
        const d = ConfigMgr.waves.bossSoulDrop;
        if (!d || wave < (d.fromWave || 0)) return 0;
        return (d.base || 0) + (d.perWaves > 0 ? Math.floor((wave - d.fromWave) / d.perWaves) : 0);
    }

    /** Passives that act when an enemy dies: Arcane Rupture and Hemorrhage (bursts), Treasure Hunter and Spoils of War (bosses). */
    /** `q`: equipment of the killing tower (Rupture x effectDamageMul; Hemorrhage +hemoRadius % radius, x hemoMul). */
    onKillPassives(e: Enemy, q: { [stat: string]: number } | null = null) {
        if (this.hasPassive('p_arcane_rupture')) {
            // Arcane Rupture: an enemy dying with Arcane Vulnerability stacks bursts: (pctPerStack x stacks) % of the
            // max HP to every enemy within `range` px (1/3 on bosses, no other limit), Crystal damage.
            const m = e.deathStatuses.find(x => x.def.id === 'arcane_mark' && x.stacks > 0);
            if (m) {
                const p = passiveParams('p_arcane_rupture');
                const range = p.range || 150, pct = (p.pctPerStack || 4) * m.stacks * (q ? q.effectDamageMul || 1 : 1);
                this.ringFxAt(e.x, e.y, range, '#b48cff');
                for (const o of this.enemies.slice()) {
                    if (o === e || !o.alive || (o.x - e.x) * (o.x - e.x) + (o.y - e.y) * (o.y - e.y) > range * range) continue;
                    this.hitAsEffect(o, Math.max(1, Math.floor(o.maxHp * pct / 100 * this.percentHpMul(o))), 'arcane_rupture', L('STR_ST_RUPTURE'), 'crystal', false);
                }
            }
        }
        if (this.hasPassive('p_hemorrhage')) {
            // Hemorrhage: an enemy dying with Grievous Wound stacks bursts: (pctPerStack x stacks) % of the max HP to
            // every enemy within `range` px (1/3 on bosses, no other limit), Crossbow damage.
            const w = e.deathStatuses.find(x => x.def.type === 'bleed' && x.stacks > 0);
            if (w) {
                const p = passiveParams('p_hemorrhage');
                const range = (p.range || 150) * (1 + (q ? q.hemoRadius || 0 : 0) / 100), pct = (p.pctPerStack || 7) * w.stacks * (q ? q.hemoMul || 1 : 1);
                this.ringFxAt(e.x, e.y, range, '#ff5a5a');
                for (const o of this.enemies.slice()) {
                    if (o === e || !o.alive || (o.x - e.x) * (o.x - e.x) + (o.y - e.y) * (o.y - e.y) > range * range) continue;
                    const amount = Math.max(1, Math.floor(o.maxHp * pct / 100 * this.percentHpMul(o)));
                    this.hitAsEffect(o, amount, 'hemorrhage', L('STR_ST_HEMORRHAGE'), 'crossbow', false);
                }
            }
        }
        if (!e.boss) return;
        if (this.hasPassive('p_treasure_hunter')) {
            const p = passiveParams('p_treasure_hunter');
            const gold = p.bossGold || 8888, core = p.bossCore || 1;
            this.rm.add({ gold, core });
            this.goldFromKills += gold;
            this.coresFromKills += core;
            this.float('+' + gold, e.x + 8, e.y + 40, '#f2c14e', 18, true, 'gold');
        }
        if (this.hasPassive('p_spoils_of_war')) this.rm.data.spoilsPending = true;
    }

    /** Damage over time from Bleed / Burn. Goes through defense but never crits. */
    applyDot(e: Enemy, rawDamage: number, type: DamageType, statusType: string, sourceUid = 0, statusId = '', currentHpPct = 0) { return this.damage.applyDot(e, rawDamage, type, statusType, sourceUid, statusId, currentHpPct); }

    /**
     * Explosion at (x,y): every living enemy whose center is inside the radius
     * takes full damage exactly once. Damage and crits are rolled per enemy.
     */
    explode(shot: ShotInfo, x: number, y: number, primary: Enemy | null, projCfg: any) { return this.effects.explode(shot, x, y, primary, projCfg); }

    /** False for towers that cannot hit flying enemies (tower.json "hitsFlying": false, the Catapult). */
    hitsFlying(towerId: string): boolean { return this.targeting.hitsFlying(towerId); }

    /**
     * Nearest living enemy not hit yet within `range` (slowed ones first with Conductor). With `exploded` (Chain
     * Lightning from its 2nd jump): the explosion's enemies count as not hit yet when they are between `bandMin`
     * and `bandMax` px away (they were hit by the explosion, not by the lightning).
     */
    /** TargetingService.piercePath */
    piercePath(tower: TowerUnit, tx: number, ty: number, width: number, exclude: Enemy[]): Enemy[] { return this.targeting.piercePath(tower, tx, ty, width, exclude); }

    nextJump(hit: Enemy[], fromX: number, fromY: number, range: number, preferSlowed: boolean,
        exploded: Enemy[] | null = null, bandMin = 0, bandMax = 0): Enemy | null { return this.targeting.nextJump(hit, fromX, fromY, range, preferSlowed, exploded, bandMin, bandMax); }

    /** Flat effect damage: through defense (the best of the shot's damage types), never a crit. */
    flatHit(e: Enemy, amount: number, types: DamageType[]): DamageResult { return this.damage.flatHit(e, amount, types); }

    /** Heavy Impact bonus: flat (after defense), or a share of the max HP (Mastery) when bigger; Crusher / Giant Slayer passives. */
    heavyBonus(ef: any, shot: ShotInfo, e: Enemy): number { return this.effects.heavyBonus(ef, shot, e); }

    /** Rolls the status effects of a shot on one enemy (explosion targets, and pierced enemies with Skewer). */
    rollStatuses(shot: ShotInfo, e: Enemy, statusCount: { [id: string]: number }, chance: (ef: any) => number, ready: (ef: any) => boolean, hitDamage: number, skipHas = false, forced: string[] | null = null): string[] { return this.effects.rollStatuses(shot, e, statusCount, chance, ready, hitDamage, skipHas, forced); }

    /** Hemorrhage: an enemy whose Bleed just reached its full stacks spreads stacks to the enemies nearby. */

    /** Arcane Rupture: full Arcane Vulnerability stacks explode (max HP share with Mastery 3, flat before). */

    /** Stun of a passive (Deep Freeze, Conductor): the Stun status for `seconds`, stun immunity still applies. */
    stunFor(e: Enemy, seconds: number, sourceUid: number, text = '') { return this.effects.stunFor(e, seconds, sourceUid, text); }

    /** Sound of a status effect landing (Frost slow, Bleed, Shockwave stun). */
    effectSfx(statusId: string) { return this.effects.effectSfx(statusId); }

    /**
     * `def`: the status (the resolved copy of the tower effect, see EffectScaling). `hitDamage`: damage of the
     * shot before defense (statuses with "percentOfHit", caps of the max HP shares). `value`: the status value
     * when the effect gives it (Bleed). Returns 'landed', 'resisted', or 'immune' (blocked by the immunity; may
     * have dealt the stun-immune hit instead).
     */
    applyStatusFromTower(e: Enemy, def: any, sourceUid: number, hitDamage = 0, value?: number): 'landed' | 'resisted' | 'immune' { return this.effects.applyStatusFromTower(e, def, sourceUid, hitDamage, value); }

    /** Damage dealt by an effect on its own (Bleed burst, stun-immune hit): shown as a red number, counted for that effect. */
    hitAsEffect(e: Enemy, amount: number, key: string, name: string, towerId: string, big = true) { return this.damage.hitAsEffect(e, amount, key, name, towerId, big); }

    /** Extra damage of a hit on an enemy whose mark from this tower is at full stacks (Hunter's Mark x5: 1% of current HP). */
    markHpBonus(shot: ShotInfo, e: Enemy): number { return this.effects.markHpBonus(shot, e); }

    /** Effects based on a share of the HP (Heavy Impact, Bleed burst, Hunter's Mark x5, stun-immune hit) are weaker on bosses (effects.json "bossPercentHpMul"). */
    /**
     * Damage based on a share of the HP is limited to effects.json "percentHpCapHitMul" times the damage of
     * the hit that caused it ("percentHpCapByTower" overrides it per tower) (before defense), so enemy HP keeps mattering in the late waves.
     */
    capPercentHp(amount: number, hitDamage: number, towerId = ''): number { return this.damage.capPercentHp(amount, hitDamage, towerId); }

    /** True damage (hero skills, Ballista): capped at the max HP, less Gift from Death (DamagePipeline). */
    trueDamage(e: Enemy, amount: number): number { return this.damage.trueDamage(e, amount); }
    /** DamagePipeline.ballistaDamage */
    ballistaDamage(shot: ShotInfo, e: Enemy): number { return this.damage.ballistaDamage(shot, e); }

    /** DamagePipeline.percentHpMul */
    percentHpMul(e: Enemy): number { return this.damage.percentHpMul(e); }

    towerByUid(uid: number): TowerUnit | null {
        for (const t of this.towers) if (t.uid === uid) return t;
        return null;
    }

    // ------------------------------------------------------------------ wall
    /** Called once per enemy when it touches the wall. */
    onEnemyReachedWall(e: Enemy) {
        this.wallHit(e.wallDamage(), e.def.damageType, e.y, e.boss ? 'boss' : e.mutant ? 'mutant' : '');
    }

    /**
     * A hit on the wall: an enemy touching it (it dies), or the projectile of a ranged enemy.
     * `raw`: damage before the wall defense; `y`: where it lands (texts, Barrier Block).
     */
    wallHit(raw: number, damageType: string, y: number, kind = '') {
        if (this.demo) {
            // Immortal wall: only the hit number is shown.
            this.float('-' + Math.floor(raw), this.wallRightX - 20, y + 20, '#ff6b6b', 18, true);
            return;
        }
        if (this.barrierCharges > 0) {
            // Barrier Block: the hit is stopped where it touches the wall.
            this.barrierCharges--;
            this.skills.barrierHit(y);
            this.float(L('STR_FL_BLOCK'), this.wallRightX + 10, y + 20, '#9fe8ff', 16, true);
            return;
        }
        const type: DamageType = damageType === 'magic' ? 'magic' : 'physic';
        // Bulwark: the wall defense is multiplied while it lasts (at most 90).
        const def = this.bulwarkTime > 0 ? Math.min(90, this.rm.wallDef(type) * (passiveParams('p_bulwark').mul || 3)) : this.rm.wallDef(type);
        // Wall defense: DEF points off the hit, or DEF % with Spirit of Guardian (WallService.afterDef).
        // Equipment of the deployed heroes: wall damage taken -x % (EquipmentService.wallTakenMul).
        raw *= this.rm.equipment.wallTakenMul(kind);
        let amount = WallService.afterDef(raw, def, this.buff('wallGuardian') > 0);
        // waves.json "wallHitCap": one hit never takes more than this % of the wall max HP (bosses, mutants, others),
        // so a handful of enemies cannot bring the wall down on their own.
        const cap = ConfigMgr.waves.wallHitCap;
        if (cap) {
            const pct = kind === 'boss' ? cap.bossPct : kind === 'bossRanged' ? (cap.bossRangedPct || cap.bossPct) : kind === 'mutant' ? cap.mutantPct : kind === 'ranged' ? (cap.rangedPct || cap.pct) : cap.pct;
            if (pct > 0) amount = Math.min(amount, Math.floor(this.rm.wallMaxHp() * pct / 100));
        }
        // Blessing of Goddess (new players): before wave 30 a hit takes at most 3% of the wall max HP, with the
        // Barrier Block effect where it lands.
        const bless = WaveMgr.blessingPct(this.wave);
        if (bless > 0) {
            amount = Math.min(amount, Math.floor(this.rm.wallMaxHp() * bless / 100));
            this.skills.barrierHit(y);
        }
        // Last Stand: the wall stays at 1 HP for a while instead of falling.
        if (this.rm.data.wallHp - amount < 1 && this.lastStandTime <= 0 && this.passiveReady('p_last_stand')) {
            this.lastStandTime = passiveParams('p_last_stand').time || 20;
            this.startPassiveCooldown('p_last_stand');
            this.float(L('STR_FL_LAST_STAND'), this.wallRightX + 10, 360, '#ffe08a', 22, true);
        }
        const destroyed = this.lastStandTime > 0
            ? (this.rm.data.wallHp = Math.max(1, this.rm.data.wallHp - amount), false)
            : this.rm.damageWall(amount);
        const bw = passiveParams('p_bulwark');
        if (!destroyed && this.bulwarkTime <= 0 && this.rm.data.wallHp < this.rm.wallMaxHp() * (bw.hpPct || 50) / 100 && this.passiveReady('p_bulwark')) {
            this.bulwarkTime = bw.time || 30;
            this.startPassiveCooldown('p_bulwark');
            this.float(L('STR_FL_BULWARK'), this.wallRightX + 10, 330, '#9fe8ff', 22, true);
        }
        this.float('-' + amount, this.wallRightX - 20, y + 20, '#ff6b6b', 18, true);
        G.main.playSfx('wall_hit', 'hit');
        // Halo set bonuses when the wall gets low (Divine Restoration 5/5, Celestial Protector 3/5).
        if (!destroyed && !this.demo) this.sets.afterWallHit();
        this.events.onWallChanged();
        if (destroyed && !this.gameOver) {
            this.gameOver = true;
            this.active = false;
            this.skills.clear();
            this.events.onGameOver(this.wave);
        }
    }

    // ------------------------------------------------------------------ visual feedback
    float(str: string, x: number, y: number, color: string, size: number, important = false, icon?: string) {
        if (!important && this.floats.length >= MAX_FLOAT_TEXTS) return; // keep big fights readable
        const t = this.textPool.take();
        t.show(str, x, y, color, size, 0.8, icon);
        this.floats.push(t);
    }

    /**
     * Text on an enemy: stacked in rows above the status label, at most TEXT_ROWS rows
     * (a new text pushes the others up; the oldest one disappears).
     */
    enemyFloat(e: Enemy, str: string, color: string, size: number, outline = 2) {
        if (!Display.damageNumbers || this.floats.length >= MAX_FLOAT_TEXTS) return;
        let st = this.stacks.get(e);
        if (!st) { st = []; this.stacks.set(e, st); }
        if (st.length >= TEXT_ROWS) { const old = st.shift()!; old.row = TEXT_ROWS; old.stack = null; old.expire(); }
        const t = this.textPool.take();
        t.showOn(e, 0, e.radius + 36, TEXT_ROW_H, str, color, size, 0.8, outline);
        t.stack = st;
        st.push(t);
        for (let i = 0; i < st.length; i++) st[i].row = st.length - 1 - i;
        this.floats.push(t);
    }

    /** The enemy is going back to the pool: its texts stop following it. */
    dropTexts(e: Enemy) {
        const st = this.stacks.get(e);
        if (!st) return;
        for (const t of st) t.detach();
        this.stacks.delete(e);
    }

    /** A pooled effect node of one kind (created the first time). */
    takeFx(kind: 'impact' | 'ground' | 'ring' | 'line'): Fx {
        const f = this.fxPool[kind].take();
        f.node.active = true;
        return f;
    }

    /** A new effect node of that kind (see fxPool). */
    makeFx(kind: 'impact' | 'ground' | 'ring' | 'line'): Fx {
        if (kind === 'impact' || kind === 'ground') {
            const sp = sprite(kind === 'ground' ? this.groundFxLayer : this.fxLayer, null, 1, 1);
            if (kind === 'ground') sp.color = new Color(255, 255, 255, 200);   // a bit see-through on the ground
            return { kind, node: sp.node, anim: new SpriteAnim(sp), life: 0, total: 1 };
        }
        const n = mk(kind === 'ring' ? 'Ring' : 'Line', this.fxLayer);
        return { kind, node: n, g: n.addComponent(Graphics), op: n.addComponent(UIOpacity), life: 0, total: 1 };
    }

    impactFx(shot: ShotInfo, x: number, y: number, target: Enemy | null = null) {
        if (!Display.effects) return;
        const im = (shot as any).impact;
        // One hit effect per enemy at a time: while one plays on the target, the next hits show none.
        if (im && !(target && target.hitFx)) {
            const frames = Assets.pick(im.path, im.cellW, im.cellH, im.frames);
            if (frames.length > 0) {
                // "scaleToExplosion" (Catapult): the blast grows with the explosion (its width is a third of the
                // explosion circle, see the ring) and is drawn under the enemies, so it never hides them.
                const big = !!im.scaleToExplosion && shot.explosionRange > 0;
                const k = big ? Math.max(1, (shot.explosionRange * 2 / 3) / im.cellW) : 1;
                const f = this.takeFx(big ? 'ground' : 'impact');
                const ui = f.node.getComponent(UITransform)!;
                ui.setContentSize(im.cellW * k, im.cellH * k);
                ui.setAnchorPoint(0.5, im.anchorY === undefined ? 0.5 : im.anchorY);
                f.node.setPosition(x, y, 0);
                f.anim!.play(frames, im.frameTime, false);
                if (target) { target.hitFx = true; f.owner = target; }
                this.fx.push(f);
            }
        }
        if (shot.explosionRange >= 30) {
            // Ring that shows the real explosion radius. Almost no fill: many explosions at once must not hide
            // the enemies behind them.
            const c = shot.ringColor || (shot.damageTypes.length > 1 ? '#c8ff7a' : shot.damageTypes[0] === 'magic' ? '#9fe8ff' : '#ffffff');
            this.addRing(x, y, shot.explosionRange, c, 8, 220, 0.28);
        }
    }

    // ------------------------------------------------------------------ ranged enemies
    /** A ranged enemy releases its projectile (enemy.json "ranged.projectile"): it flies straight to the wall. */
    enemyShoot(e: Enemy) {
        const rg = e.def.ranged;
        const pc = rg && rg.projectile;
        if (!pc) { this.wallHit(e.wallDamage(), e.def.damageType, e.y, e.boss ? 'bossRanged' : 'ranged'); return; }
        const f = this.takeFx('impact');
        const ui = f.node.getComponent(UITransform)!;
        ui.setContentSize(pc.cellW, pc.cellH);
        ui.setAnchorPoint(0.5, 0.5);
        const x = e.x + (pc.offsetX || 0) * e.scale, y = e.y + (pc.offsetY || 0) * e.scale;
        f.node.setPosition(x, y, 0);
        f.anim!.play(Assets.frames(pc.path, pc.cellW, pc.cellH).slice(0, pc.frames || 99), pc.frameTime || 0.06, true);
        this.enemyShots.push({ f, x, y, tx: this.wallRightX + 6, tipX: pc.tipX || 0, speed: pc.speed || 300, damage: e.wallDamage(), type: e.def.damageType, impact: rg.impact, boss: e.boss });
        if (!this.demo) G.main.playSfx('shoot_' + e.def.id, e.def.sfx && e.def.sfx.shoot);
    }

    // ------------------------------------------------------------------ Halo Spire
    /**
     * Halo Spire shields: a hex bubble around the spire ("attackRange" = its radius). It stops the enemy
     * projectiles (boss ones too) that reach it: their damage, reduced by the shield defense, comes off the
     * shield HP; at 0 HP it breaks. Melee enemies are not stopped.
     */
    /** Halo Spires that raised their shield this wave: one shield per spire per wave (a broken one stays down). */
    shieldRaised = new Set<TowerUnit>();
    shields: Array<{ t: TowerUnit; x: number; y: number; r: number; hp: number; max: number; defPct: number; f: Fx; state: 'loop' | 'collapse'; cfg: any }> = [];

    /** A pooled sprite under the halo layer (shields and explosion rings: one batch, halo atlas). */
    takeHalo(): Fx {
        const f = this.haloPool.take();
        f.node.active = true;
        return f;
    }

    /** The node of the halo sprites (Halo Spire rings, explosion rings): they batch together (halo atlas). */
    haloLayerNode(): Node {
        if (!this.haloLayer || !isValid(this.haloLayer)) this.haloLayer = mk('Halos', this.fxLayer);
        return this.haloLayer;
    }

    haloActive(): boolean { return this.active && this.enemies.some(e => e.alive); }

    /**
     * Shield HP and defense of a spire, in % of the wall max HP / defense: level value + Warding Halo; the HP also
     * + Halo Awakening (Crystal of Life research "haloShieldHp": +40% of the wall max HP per level).
     */
    shieldPct(t: TowerUnit): { hp: number; def: number } {
        const ward = this.buff('haloShield');
        // Equipment of the spire's hero: "shield" +% shield HP.
        const q = this.demo ? {} as any : t.eq();
        return { hp: ((t.lv.shieldHpPct || 0) + ward + this.buff('haloShieldHp')) * (1 + (q.shield || 0) / 100), def: (t.lv.shieldDefPct || 0) + ward };
    }

    /** True when a standing Halo shield lies on the way of a projectile thrown at the wall at this height. */
    /** Menu battle: the spires whose shield is gone raise a new one (there are no waves in the demo). */
    demoRaiseShields() {
        for (const t of Array.from(this.shieldRaised)) if (!this.shieldOf(t)) this.shieldRaised.delete(t);
    }

    shieldCovers(y: number): boolean {
        return this.shields.some(h => h.state !== 'collapse' && Math.abs(y - h.y) < h.r * 0.9);
    }

    /** The standing shield of a spire (not one that is breaking), or null. */
    shieldOf(t: TowerUnit) { return this.shields.find(s => s.t === t && s.state !== 'collapse') || null; }

    playShield(sh: { f: Fx; cfg: any }, kind: 'loop' | 'collapse') {
        const a = sh.cfg[kind];
        const frames = a ? Assets.frames(a.path, a.cellW || a.cell, a.cellH || a.cell).slice(0, a.frames || 99) : [];
        sh.f.anim!.play(frames, a ? a.frameTime || 0.08 : 0.08, kind === 'loop');
        if (frames.length === 0) sh.f.anim!.finished = true;
    }

    /**
     * A Halo Spire activates: its first activation of the wave raises its shield (once per wave: a broken shield
     * is not raised again before the next wave). The buff of the nearby towers does not depend on the shield. Every activation counts for the
     * wall mending (research "Mending Halo"): every "mendEvery" activations it restores "mendPct" % of the
     * missing wall HP. Several spires mend one after the other (each one from the wall HP left by the previous one).
     */
    /** Raises a Halo Spire's shield (full HP; the spire's level "shield" sprite). */
    raiseHaloShield(t: TowerUnit) {
        const cfg = t.lv.sprite.shield;
        if (!cfg) return;
        this.shieldRaised.add(t);
        const pct = this.shieldPct(t);
        const max = Math.max(1, Math.floor((this.demo ? DEMO_WALL.hp : this.rm.wallMaxHp()) * pct.hp / 100));
        const f = this.takeHalo();
        const r = t.stats().range;
        // Only the right part of the bubble is drawn (cells cut at "keepFrom" x radius right of the center):
        // the cell is placed so the bubble center stays on the spire.
        const k = r / (cfg.ringRadius || 65);
        const cw = cfg.loop.cellW || cfg.loop.cell, ch = cfg.loop.cellH || cfg.loop.cell;
        const ui = f.node.getComponent(UITransform)!;
        ui.setAnchorPoint(0.5, 0.5);
        ui.setContentSize(cw * k, ch * k);
        f.node.setPosition(t.cx + (cw / 2 - (cfg.centerX === undefined ? cw / 2 : cfg.centerX)) * k, t.cy, 0);
        f.node.active = Display.effects;
        const sp = f.node.getComponent(Sprite);
        if (sp) sp.color = new Color(255, 255, 255, cfg.opacity === undefined ? 255 : cfg.opacity);
        const sh = { t, x: t.cx, y: t.cy, r, hp: max, max, defPct: pct.def, f, state: 'loop' as const, cfg };
        this.playShield(sh, 'loop');
        this.shields.push(sh);
    }

    /** Set bonus Divine Restoration 5/5: the spire's shield gets its full HP back, or rises again when broken. */
    refreshHaloShield(t: TowerUnit) {
        const sh = this.shields.find(h => h.t === t && h.state !== 'collapse');
        if (sh) { sh.hp = sh.max; return; }
        this.raiseHaloShield(t);
    }

    /** The spire raised its shield this wave and it is broken now (set bonus Celestial Protector 5/5). */
    haloShieldBroken(t: TowerUnit): boolean { return this.shieldRaised.has(t) && !this.shields.some(h => h.t === t && h.state !== 'collapse'); }

    emitHalo(t: TowerUnit) {
        if (t.lv.sprite.shield && !this.shieldRaised.has(t)) this.raiseHaloShield(t);
        if (this.demo) return;
        t.haloCount++;
        // Equipment "mendFewer": the wall is mended that many activations sooner (every 1 at least).
        const every = t.lv.mendEvery > 0 ? Math.max(1, t.lv.mendEvery - (t.eq().mendFewer || 0)) : 0;
        if (every > 0 && this.buff('haloMend') > 0 && t.haloCount % every === 0) {
            const max = this.rm.wallMaxHp();
            const lost = max - this.rm.data.wallHp;
            // Equipment of the spire's hero: "healMul" multiplies the mending; Divine Restoration 3/5 (set) too
            // when the wall is low.
            const q = t.eq();
            const heal = lost * (t.lv.mendPct || 0) / 100 * this.sets.mendMul(t) * (q.healMul || 1);
            if (heal > 0) {
                this.rm.data.wallHp = Math.min(max, this.rm.data.wallHp + heal);
                this.rm.notify();
                this.float('+' + Math.max(1, Math.round(heal)), this.wallRightX + 6, t.cy, '#6ad66a', 16, true);
            }
        }
    }

    /**
     * Shields: an enemy projectile whose tip enters a standing shield is stopped there. Its damage minus the
     * shield defense (a share of the wall defense, 90 at most) comes off the shield HP (blue number); the
     * "collapse" animation plays when the HP runs out. A broken shield stays down until the next wave.
     */
    updateShields(_dt: number) {
        for (let j = this.enemyShots.length - 1; j >= 0; j--) {
            const s = this.enemyShots[j];
            const tipX = s.x + s.tipX;
            // Only the drawn (right) part of the bubble stops projectiles.
            const sh = this.shields.find(h => h.state !== 'collapse' && tipX >= h.x + (h.cfg.keepFrom || 0) * h.r
                && (tipX - h.x) * (tipX - h.x) + (s.y - h.y) * (s.y - h.y) <= h.r * h.r);
            if (!sh) continue;
            this.enemyShots.splice(j, 1);
            s.f.node.active = false;
            this.fxPool.impact.release(s.f);
            const type: DamageType = s.type === 'magic' ? 'magic' : 'physic';
            const def = Math.min(90, (this.demo ? DEMO_WALL.def : this.rm.wallDef(type)) * sh.defPct / 100);
            const amount = WallService.afterDef(s.damage, def, this.buff('wallGuardian') > 0);
            sh.hp -= amount;
            sh.t.flashHalo();
            this.float('-' + amount, tipX, s.y + 14, '#8fd8ff', 15, true);
            if (!this.demo) this.stats.trigger('halo_block', L('STR_ST_HALO_BLOCK'), 'halo');
            if (sh.hp <= 0) { sh.hp = 0; sh.state = 'collapse'; this.playShield(sh, 'collapse'); this.startOverload(sh.t); this.rebuildShield(sh.t); }
        }
    }

    /** Seconds of each Halo Spire toward its next equipment "timedMend" (reset every wave). */
    mendTimers = new Map<TowerUnit, number>();

    /** Equipment "timedMend" / "timedMendEvery" (Halo pieces): during a wave, mends % of the wall max HP every n s. */
    updateTimedMend(dt: number) {
        for (const t of this.towers) {
            if (!t.isHalo) continue;
            const q = t.eq(), every = q.timedMendEvery || 0;
            if (!(q.timedMend > 0) || every <= 0) continue;
            const v = (this.mendTimers.get(t) || 0) + dt;
            if (v < every) { this.mendTimers.set(t, v); continue; }
            this.mendTimers.set(t, v - every);
            const max = this.rm.wallMaxHp(), heal = Math.min(max - this.rm.data.wallHp, max * q.timedMend / 100);
            if (heal <= 0) continue;
            this.rm.data.wallHp += heal;
            this.rm.notify();
            this.float('+' + Math.max(1, Math.round(heal)), this.wallRightX + 6, t.cy, '#6ad66a', 16, true);
        }
    }

    /** Shields raised again this wave by equipment "shieldRebuild", per spire. */
    rebuilt = new Map<TowerUnit, number>();

    /** Equipment "shieldRebuild": a broken shield may rise again (full HP) at the spire's next activation, that many times per wave. */
    rebuildShield(t: TowerUnit) {
        if (this.demo) return;
        const n = this.rebuilt.get(t) || 0;
        if (n >= (t.eq().shieldRebuild || 0)) return;
        this.rebuilt.set(t, n + 1);
        this.shieldRaised.delete(t);
    }

    /** Halo Overload (Crystal of Life research, "haloOverload" = delay in s): spires whose broken shield rises again. */
    overloadAt = new Map<TowerUnit, number>();
    /** Spires that already used their Overload this wave (once per wave). */
    overloadUsed = new Set<TowerUnit>();

    /** A shield was broken by the enemies: with Halo Overload it rises again once this wave, "haloOverload" s later. */
    startOverload(t: TowerUnit) {
        const delay = this.demo ? 0 : this.buff('haloOverload');
        if (delay <= 0 || this.overloadUsed.has(t)) return;
        this.overloadUsed.add(t);
        this.overloadAt.set(t, this.elapsed + delay);
        this.float(L('STR_FL_OVERLOAD_IN', { n: delay }), t.cx, t.cy + 40, '#9fe8ff', 14, true);
    }

    /** Overload time reached: the spire may raise a shield again at its next activation (full HP). */
    updateOverload() {
        for (const [t, at] of Array.from(this.overloadAt)) {
            if (this.elapsed < at) continue;
            this.overloadAt.delete(t);
            this.shieldRaised.delete(t);
            this.float(L('STR_FL_OVERLOAD'), t.cx, t.cy + 40, '#9fe8ff', 18, true);
            if (!this.demo) this.stats.trigger('halo_overload', L('STR_ST_HALO_OVERLOAD'), 'halo');
        }
    }

    /**
     * Shield animations in REAL time (the screen calls it once per frame, whatever the game speed): a shield that
     * flickered faster at x2..x10 would be distracting. A broken shield only finishes its collapse here (the game
     * logic does not wait for it).
     */
    updateShieldVisuals(dt: number) {
        for (let i = this.shields.length - 1; i >= 0; i--) {
            const sh = this.shields[i];
            const ended = sh.f.anim!.update(dt) || sh.f.anim!.finished;
            if (!ended || sh.state !== 'collapse') continue;
            this.shields.splice(i, 1);
            sh.f.node.active = false;
            const sp = sh.f.node.getComponent(Sprite);
            if (sp) sp.color = Color.WHITE;
            this.haloPool.release(sh.f);
        }
    }

    /**
     * Halo Spire buffs (research "Empowering Halo", "haloAura" levels): each spire buffs up to its "buffTargets" towers
     * of the defense area (not spires, not the Ballistas behind the area) with "aura" % of their base damage / attack
     * speed per level, wherever they stand: the closest pairs (spire, tower) first, and a tower already buffed by a
     * spire is never buffed by another one (no stacking), so 4 Lv 3 spires buff 32 different towers.
     */
    assignHalos() {
        for (const t of this.towers) { t.halo.damagePct = 0; t.halo.attackSpeedPct = 0; t.halo.from = 0; t.halo.defIgnore = 0; }
        const level = this.buff('haloAura');
        if (level <= 0) return;
        const others = this.towers.filter(t => !t.isHalo && !t.isBallista);
        const pairs: Array<{ h: TowerUnit; t: TowerUnit; d: number }> = [];
        for (const h of this.towers) {
            if (!h.isHalo) continue;
            for (const t of others) pairs.push({ h, t, d: (t.save.x - h.save.x) ** 2 + (t.save.y - h.save.y) ** 2 });
        }
        pairs.sort((a, b) => a.d - b.d || a.h.uid - b.h.uid);
        const used = new Map<number, number>();
        for (const { h, t } of pairs) {
            if (t.halo.from) continue;
            const n = used.get(h.uid) || 0;
            if (n >= (h.lv.buffTargets || 0)) continue;
            const a = h.def.aura || {};
            // Celestial Protector 5/5 (set): the spire's Empowering Halo is multiplied.
            const hm = this.demo ? 1 : this.sets.haloMul(h);
            t.halo.damagePct = (a.damagePctPerLevel || 0) * level * hm; t.halo.attackSpeedPct = (a.attackSpeedPctPerLevel || 0) * level * hm; t.halo.from = h.uid;
            // Equipment "haloDefIgnore" of the spire's hero: the towers it buffs ignore that much DEF.
            t.halo.defIgnore = this.demo ? 0 : (h.eq().haloDefIgnore || 0) * hm;
            used.set(h.uid, n + 1);
        }
    }

    // ------------------------------------------------------------------ boss spells
    /** Minions waiting for their summoning circle (spawn a moment after the cast). */
    summons: Array<{ t: number; x: number; y: number; spell: any; mul?: number }> = [];

    /**
     * A boss spell takes effect (enemy.json "spells", at the cast frame of its animation):
     *  - "shield": a shield that absorbs "hpPct" % of the boss max HP for "duration" s;
     *  - "summon": "count" minions around the boss ("enemyIds", stats of the current wave), and every enemy
     *    within "haste.radius" gets "haste.speedPct" % more speed for "haste.duration" s.
     * The spell's "vfx" plays at the boss's feet.
     */
    bossSpell(e: Enemy, sp: any) {
        this.groundFx(e, sp.vfx);
        if (sp.type === 'shield' && sp.shield) {
            const sh = sp.shield;
            e.raiseShield(e.maxHp * (sh.hpPct || 20) / 100, sh.duration || 10, sh.loop, sh.collapse);
            this.enemyFloat(e, L('STR_FL_SHIELD'), '#8fd8ff', 16);
        }
        if (sp.type === 'summon') {
            const feet = this.feet(e);
            if (e.summonMul > 0) this.summons.push({ t: sp.spawnDelay || 0, x: feet.x, y: e.y, spell: sp, mul: e.summonMul });
            const h = sp.haste;
            if (h) {
                const r2 = (h.radius || 250) * (h.radius || 250);
                for (const o of this.enemies) {
                    if (o === e || !o.alive) continue;
                    if ((o.x - e.x) * (o.x - e.x) + (o.y - e.y) * (o.y - e.y) > r2) continue;
                    o.hastePct = Math.max(o.hastePct, h.speedPct || 30);
                    o.hasteTime = Math.max(o.hasteTime, h.duration || 5);
                }
                this.enemyFloat(e, L('STR_FL_HASTE'), '#ffe08a', 16);
            }
        }
        if (sp.type === 'mutate' && sp.mutate) this.mutateSpell(e, sp);
        if (!this.demo && sp.sfx) G.main.playSfx(sp.sfx);
    }

    /**
     * Undead Mage "mutate": the nearest normal walking enemies ("countByWave", within "radius") become mutants of
     * "type" (damage multiplier of the wave), with the spell's "targetVfx" on each of them.
     */
    mutateSpell(e: Enemy, sp: any) {
        const m = sp.mutate;
        const t = WaveMgr.mutantDef(m.type || 'swift');
        if (!t) return;
        const n = m.countByWave ? WaveMgr.stepValue(m.countByWave, this.wave) : (m.count || 1);
        const r2 = (m.radius || 600) * (m.radius || 600);
        const list = this.enemies.filter(o => o !== e && o.alive && !o.boss && !o.mutant && !o.def.ranged && !o.def.flying && !o.def.spells
            && (o.x - e.x) * (o.x - e.x) + (o.y - e.y) * (o.y - e.y) <= r2);
        list.sort((a, b) => ((a.x - e.x) ** 2 + (a.y - e.y) ** 2) - ((b.x - e.x) ** 2 + (b.y - e.y) ** 2));
        const mul = WaveMgr.mutantDamageMul(t, this.wave);
        for (const o of list.slice(0, Math.max(0, n))) {
            o.mutateInto(t, mul);
            this.groundFx(o, sp.targetVfx);
            this.enemyFloat(o, L('STR_FL_MUTATE'), '#ff9070', 14);
        }
    }

    updateSummons(dt: number) {
        for (let i = this.summons.length - 1; i >= 0; i--) {
            const m = this.summons[i];
            m.t -= dt;
            if (m.t > 0) continue;
            this.summons.splice(i, 1);
            const sm = m.spell.summon || {};
            // "normal": every enemy kind that spawns in the waves (spawnWeight), the casters aside.
            const ids: string[] = (sm.enemyIds === 'normal'
                ? ConfigMgr.enemy.enemies.filter((d: any) => d.spawnWeight > 0 && !d.spells).map((d: any) => d.id)
                : (sm.enemyIds || [])).filter((id: string) => ConfigMgr.enemyDef(id));
            if (ids.length === 0) continue;
            // Stats of a normal enemy of this wave (the first normal, not mutant entry of the wave plan).
            const tpl = (this.plan && this.plan.entries.find(x => !x.boss && !x.mutant)) || { hpMul: 1, damageMul: 1, speedMul: 1, goldMul: 1, defAdd: 0 } as any;
            const bf = ConfigMgr.tower.battlefield;
            const r = sm.radius || 80;
            const count = Math.floor((sm.countByWave ? WaveMgr.stepValue(sm.countByWave, this.wave) : (sm.count || 3)) * (m.mul === undefined ? 1 : m.mul));
            for (let k = 0; k < count; k++) {
                const id = ids[Math.floor(Math.random() * ids.length)];
                const x = Math.min(bf.spawnX, m.x + 20 + Math.random() * r);
                const y = Math.max(bf.enemyLaneY[0], Math.min(bf.enemyLaneY[1], m.y + (Math.random() * 2 - 1) * r));
                this.spawn(Object.assign({}, tpl, { time: 0, enemyId: id, boss: false, scale: 1, goldMul: tpl.goldMul * (sm.goldMul === undefined ? 1 : sm.goldMul) }), { x, y });
                const n = this.enemies[this.enemies.length - 1];
                if (m.spell.haste) { n.hastePct = m.spell.haste.speedPct || 30; n.hasteTime = m.spell.haste.duration || 5; }
                // Undead Mage minions: faster ("speedMul") and immune to every status ("immuneAll").
                if (sm.speedMul) n.baseSpeed *= sm.speedMul;
                if (sm.immuneAll) n.immuneAll = true;
            }
        }
    }

    /** Ground point under an enemy (enemy.json "feetY": px below the enemy position, x scale). */
    feet(e: Enemy): { x: number; y: number } {
        const k = e.scale;
        return { x: e.x, y: e.y - (e.def.feetY || 0) * k };
    }

    /** An effect at the feet of an enemy (boss spells): "anchor" = the point of the cell on the ground. */
    groundFx(e: Enemy, v: any) {
        if (!v || !Display.effects) return;
        const frames = Assets.frames(v.path, v.cellW, v.cellH).slice(0, v.frames || 99);
        if (frames.length === 0) return;
        const f = this.takeFx('impact');
        const k = (v.scale || 1) * e.scale;
        const ui = f.node.getComponent(UITransform)!;
        ui.setContentSize(v.cellW * k, v.cellH * k);
        const a = v.anchor || [0.5, 0.5];
        ui.setAnchorPoint(a[0], a[1]);
        const p = this.feet(e);
        f.node.setPosition(p.x + (v.offsetX || 0) * e.scale, p.y + (v.offsetY || 0) * e.scale, 0);
        f.anim!.play(frames, v.frameTime || 0.07, false);
        this.fx.push(f);
    }

    updateEnemyShots(dt: number) {
        for (let i = this.enemyShots.length - 1; i >= 0; i--) {
            const s = this.enemyShots[i];
            s.x -= s.speed * dt;
            s.f.anim!.update(dt);
            // "tipX": the front of the fireball, from the node centre (negative = ahead, to the left).
            if (s.x + s.tipX > s.tx) { s.f.node.setPosition(s.x, s.y, 0); continue; }
            this.enemyShots.splice(i, 1);
            s.f.node.active = false;
            this.fxPool.impact.release(s.f);
            this.enemyImpactFx(s.tx, s.y, s.impact);
            // Between waves (wall fight over) a late fireball still lands but does no damage.
            if (this.active || this.demo) this.wallHit(s.damage, s.type, s.y, s.boss ? 'bossRanged' : 'ranged');
        }
    }

    enemyImpactFx(x: number, y: number, im: any) {
        if (!im || !Display.effects) return;
        const frames = Assets.frames(im.path, im.cellW, im.cellH).slice(0, im.frames || 99);
        if (frames.length === 0) return;
        const f = this.takeFx('impact');
        const k = im.scale || 1;
        const ui = f.node.getComponent(UITransform)!;
        ui.setContentSize(im.cellW * k, im.cellH * k);
        ui.setAnchorPoint(0.5, 0.5);
        f.node.setPosition(x, y, 0);
        f.anim!.play(frames, im.frameTime || 0.05, false);
        this.fx.push(f);
    }

    /**
     * A fading circle line (Arcane Rupture), no fill so the enemies inside stay visible. Many ruptures at once
     * (fast Crystals) share their rings: none within 40 px of a ring started less than 0.1 s ago, 12 at most.
     */
    ringFxAt(x: number, y: number, r: number, color: string) {
        if (!Display.effects) return;
        let n = 0;
        for (const sh of this.shapes) {
            if (sh.line || !sh.fx) continue;
            if (++n >= 12) return;
            if (sh.total - sh.life < 0.1 && (sh.x - x) * (sh.x - x) + (sh.y - y) * (sh.y - y) < 1600) return;
        }
        this.addRing(x, y, r, color, 0, 200, 0.3);
        this.shapes[this.shapes.length - 1].fx = true;
    }

    lineFx(x1: number, y1: number, x2: number, y2: number, color: string) {
        if (!Display.effects) return;
        this.shapes.push({ line: true, x: x1, y: y1, x2, y2, r: 0, color, fillA: 0, strokeA: 255, width: 3, life: 0.2, total: 0.2 });
    }

    /** A fading ring (two pooled sprites of the halo atlas: the ring line and a light disc). */
    addRing(x: number, y: number, r: number, color: string, fillA: number, strokeA: number, life: number) {
        const ringF = Assets.frames('sprites/towers/halo_ring', 256, 256);
        const discF = Assets.frames('sprites/towers/fx_disc', 64, 64);
        if (!ringF.length) return;
        const take = (pool: ObjectPool<Sprite>, frame: any, d: number): Sprite => {
            const sp = pool.take();
            sp.spriteFrame = frame;
            sp.node.active = true;
            sp.node.setPosition(x, y, 0);
            sp.node.getComponent(UITransform)!.setContentSize(d, d);
            return sp;
        };
        // The ring picture: radius 124 in 256 px.
        const ring = take(this.ringPool, ringF[0], 2 * r * 128 / 124);
        const disc = fillA > 0 && discF.length ? take(this.discPool, discF[0], 2 * r) : null;
        const sh = { line: false, x, y, x2: 0, y2: 0, r, color, fillA, strokeA, width: 0, life, total: life, ring, disc, rgb: hex(color) };
        this.tintRing(sh, 1);
        this.shapes.push(sh);
    }

    /** Fade a ring: one shared Color (the sprite copies it), the color parsed once in addRing. */
    tintRing(sh: any, k: number) {
        const c = sh.rgb, t = this.tintTmp;
        t.set(c.r, c.g, c.b, Math.round(sh.strokeA * k));
        sh.ring.color = t;
        if (sh.disc) { t.a = Math.round(sh.fillA * k); sh.disc.color = t; }
    }
    tintTmp = new Color();

    releaseRing(sh: any) {
        if (sh.ring) { sh.ring.node.active = false; this.ringPool.release(sh.ring); sh.ring = null; }
        if (sh.disc) { sh.disc.node.active = false; this.discPool.release(sh.disc); sh.disc = null; }
    }

    /** Rings: fade out (sprite alpha). Lines: fade out, all redrawn in the one shared Graphics. */
    updateShapes(dt: number) {
        let lines = 0;
        for (let i = this.shapes.length - 1; i >= 0; i--) {
            const sh = this.shapes[i];
            sh.life -= dt;
            if (sh.life <= 0) { if (!sh.line) this.releaseRing(sh); this.shapes.splice(i, 1); continue; }
            if (sh.line) lines++;
            else this.tintRing(sh, sh.life / (sh.total || 1));
        }
        if (lines === 0 && !this.shapesShown) return;
        if (!this.shapeGfx || !isValid(this.shapeGfx.node)) this.shapeGfx = mk('Shapes', this.fxLayer).addComponent(Graphics);
        const g = this.shapeGfx;
        g.clear();
        this.shapesShown = lines > 0;
        for (const sh of this.shapes) {
            if (!sh.line) continue;
            const k = Math.max(0, sh.life / (sh.total || 1));
            g.lineWidth = sh.width;
            g.strokeColor = hex(sh.color, Math.round(sh.strokeA * k));
            g.moveTo(sh.x, sh.y);
            g.lineTo(sh.x2, sh.y2);
            g.stroke();
        }
    }

    /** Returns false when the effect is over (it then goes back to its pool). */
    updateFx(f: Fx, dt: number): boolean {
        if (f.anim) return !(f.anim.update(dt) || f.anim.finished);
        f.life -= dt;
        if (f.life <= 0) return false;
        if (f.op) f.op.opacity = Math.round(255 * f.life / (f.total || 1));
        return true;
    }
}
