import { Node, Sprite, SpriteFrame, UITransform, Graphics } from 'cc';
import { DemoBuffs } from './DemoBuffs';
import { Assets } from '../core/Assets';
import { EffectScaling } from './EffectScaling';
import { ConfigMgr } from '../core/ConfigMgr';
import { ShotInfo, TowerSave } from '../core/GameTypes';
import { ResourceMgr } from '../core/ResourceMgr';
import { hex, mk, sprite, text } from '../views/common/UIKit';
import { PrefabUi } from '../views/common/PrefabUi';
import { TowerView } from '../views/items/TowerView';
import { Enemy } from './Enemy';
import { SpriteAnim } from './SpriteAnim';

const RAD2DEG = 180 / Math.PI;
const DEG2RAD = Math.PI / 180;

function wrap180(a: number): number { return ((((a + 180) % 360) + 360) % 360) - 180; }

const NO_EQ: { [stat: string]: number } = {};

/**
 * A special effect with the equipment stats of its tower (v205 item stats; the effect object is a copy, the
 * config is not changed):
 *  - effectDamageMul x the effect damage (chain flat / share / max HP part, Bleed / Burn damage);
 *  - Piercing Bolt: pierceTargets more targets, pierceHpMul x its max HP part;
 *  - Chain Lightning: chainBounces more jumps, chainRange +% jump ranges, chainDamage +% damage (once);
 *  - Heavy Impact: heavyMul x its max HP part, heavyHits more max HP hits per enemy;
 *  - Hunter's Mark +markPower % per stack, Arcane Vulnerability +arcaneStacks max stacks, Frost Explosion slow
 *    +slowPower %, Shockwave stun +stunTime s.
 */
export function equipEffect(ef: any, eq: { [stat: string]: number }): any {
    if (!Object.keys(eq).length) return ef;
    const dmg = eq.effectDamageMul || 1;
    if (ef.id === 'piercing_bolt') {
        if (eq.pierceTargets) ef.maxTargets = (ef.maxTargets || 1) + eq.pierceTargets;
        if (eq.pierceHpMul && typeof ef.hpPct === 'number') ef.hpPct *= eq.pierceHpMul;
    }
    if (ef.id === 'chain_lightning') {
        if (eq.chainBounces) ef.maxTargets = (ef.maxTargets || 1) + eq.chainBounces;
        const rad = 1 + (eq.chainRange || 0) / 100;
        if (rad !== 1) for (const k of ['range', 'firstJumpRange', 'explodedJumpMax']) if (typeof ef[k] === 'number') ef[k] *= rad;
    }
    if (ef.kind === 'chain') {
        const k = dmg * (ef.id === 'chain_lightning' ? 1 + (eq.chainDamage || 0) / 100 : 1);
        if (k !== 1) for (const f of ['flat', 'hitPct', 'hpPct']) if (typeof ef[f] === 'number') ef[f] *= k;
    }
    if (ef.id === 'heavy_impact') {
        if (eq.heavyMul && typeof ef.value === 'number') ef.value *= eq.heavyMul;
        if (eq.heavyHits && ef.hpHitsPerEnemy > 0) ef.hpHitsPerEnemy += eq.heavyHits;
    }
    const st = ef.status || (ef.statusId ? ConfigMgr.statusDef(ef.statusId) : null);
    if (st) {
        const s = Object.assign({}, st);
        if ((s.type === 'bleed' || s.type === 'burn') && typeof s.value === 'number') s.value *= dmg;
        if (s.id === 'hunter_mark' && eq.markPower) s.value *= 1 + eq.markPower / 100;
        if (s.id === 'arcane_mark' && eq.arcaneStacks) s.maxStacks = (s.maxStacks || 1) + eq.arcaneStacks;
        if (s.type === 'slow' && eq.slowPower) s.value *= 1 + eq.slowPower / 100;
        if (s.type === 'stun' && eq.stunTime) s.duration = (s.duration || 0) + eq.stunTime;
        ef.status = s;
    }
    return ef;
}

/** What a tower needs from the battle (implemented by CombatManager). */
export interface ITowerHost {
    selectTarget(tower: TowerUnit): Enemy | null;
    isValidTarget(tower: TowerUnit, e: Enemy | null): boolean;
    /** The shots in flight already kill this enemy (single-target towers then pick another one). */
    isOverkill(tower: TowerUnit, e: Enemy | null): boolean;
    spawnProjectile(tower: TowerUnit, shot: ShotInfo, target: Enemy, fromX: number, fromY: number, angleDeg: number): void;
    /** Smart targeting: true when a clearly better target than the current one exists. */
    shouldRetarget(tower: TowerUnit): boolean;
    /** Halo Spire: true while it should activate (enemies on the field). */
    haloActive(): boolean;
    /** Halo Spire: an activation sends out its halo (blocks enemy projectiles, counts for the wall mending). */
    emitHalo(tower: TowerUnit): void;
}

/** Effective (buffed) stats of a tower. */
export interface TowerStats { damage: number; attackSpeed: number; interval: number; range: number; explosion: number; critRate: number; critDamage: number; }

/**
 * A defense tower on the battlefield: base sprite + rotating weapon.
 * The weapon turns toward its target and only fires once it is aligned.
 */
export class TowerUnit {
    /** Multipliers of every tower while a skill buff runs (Angel Feather: damage, Buff Arrow: attack speed). */
    static skillMul = { damage: 1, attackSpeed: 1 };

    node: Node;
    def: any;
    lv: any;
    target: Enemy | null = null;
    /** Remaining cooldown per special effect id. */
    effectCooldowns: { [id: string]: number } = {};
    /** Frames until Smart targeting looks for a better target again. */
    retargetTimer = 0;
    /** Frames until the next Focus Fire check (TargetingService.shouldRetarget). */
    focusTimer = 0;
    /**
     * Buff of a Halo Spire on this tower (CombatManager.assignHalos): % of the level's base damage / attack speed
     * added to the base, before the % buffs. `from`: uid of the Halo Spire.
     */
    /** defIgnore: flat DEF ignored by this tower's hits (equipment "haloDefIgnore" of the spire's hero). */
    halo = { damagePct: 0, attackSpeedPct: 0, from: 0, defIgnore: 0 };
    /** Halo Spire: activations so far (wall mending every "mendEvery"). */
    haloCount = 0;

    private baseSprite: Sprite;
    private weaponNode: Node;
    private weaponSprite: Sprite;
    private anim: SpriteAnim;
    private idleFrames: SpriteFrame[] = [];
    private attackFrames: SpriteFrame[] = [];
    private rangeNode: Node;
    private firing = false;
    private spawned = false;
    /** Seconds before the next shot (set bonuses can cut it). */
    cooldown = 0;
    /** Set bonus state (stacks, cooldowns; SetBonuses), cleared every wave. */
    setState: any = {};
    /** Seconds since the tower was made (set bonus cooldowns). */
    clock = 0;
    private placeholder: Node | null = null;
    /**
     * Visual scale of the tower body: tower.json battlefield.towerScale x the tower's "baseScale" (Ballista 1.5).
     * The weapon gets "weaponScale" / "baseScale" more inside the body (Ballista: 1.8 x the other weapons).
     */
    readonly scale: number;
    /** Extra scale of the weapon inside the body (muzzle offsets use scale x weaponScale). */
    readonly weaponScale: number;
    private body: Node;
    /** Ballista: shots left in this wave (tower.json level "shotsPerWave", reset by CombatManager.startWave). */
    shotsLeft = Infinity;

    /** `demo`: main menu background tower, ignores research / hero buffs. */
    constructor(parent: Node, public save: TowerSave, private demo = false) {
        this.def = ConfigMgr.towerDef(save.id);
        this.scale = (ConfigMgr.tower.battlefield.towerScale || 1) * (this.def.baseScale || 1);
        this.weaponScale = (this.def.weaponScale || 1) / (this.def.baseScale || 1);
        // prefabs/items/Tower (Range, Body > Base + Weapon); built in code when the prefab is not loaded (tests).
        const v = Assets.prefab('items/Tower') ? PrefabUi.view('items/Tower', parent, TowerView) : null;
        if (v && v.range && v.body && v.base && v.weapon) {
            this.node = v.node;
            this.node.setPosition(save.x, save.y, 0);
            this.rangeNode = v.range;
            this.body = v.body;
            this.baseSprite = v.base;
            this.weaponSprite = v.weapon;
            for (const sp of [this.baseSprite, this.weaponSprite]) { sp.sizeMode = Sprite.SizeMode.CUSTOM; sp.trim = false; }
            this.baseSprite.node.getComponent(UITransform)!.setContentSize(this.def.base.cellW, this.def.base.cellH);
        } else {
            this.node = mk('Tower', parent, save.x, save.y);
            this.rangeNode = mk('Range', this.node);
            this.body = mk('Body', this.node);
            this.baseSprite = sprite(this.body, null, this.def.base.cellW, this.def.base.cellH, 0, 0, 0.5, 0);
            this.weaponSprite = sprite(this.body, null, 8, 8);
        }
        this.node.name = 'Tower_' + save.id;
        if (!this.rangeNode.getComponent(Graphics)) this.rangeNode.addComponent(Graphics);
        this.rangeNode.active = false;
        // Base and weapon live in a scaled body; range circle and label stay unscaled.
        this.body.setScale(this.scale, this.scale, 1);
        this.weaponNode = this.weaponSprite.node;
        this.weaponNode.setScale(this.weaponScale, this.weaponScale, 1);
        this.anim = new SpriteAnim(this.weaponSprite);
        this.refresh();
    }

    get uid(): number { return this.save.uid; }
    /** Halo Spire (tower.json "kind": "halo"): a support tower without target or damage. */
    get isHalo(): boolean { return this.def.kind === 'halo'; }
    /** Ballista (tower.json "kind": "ballista"): true damage on mutants / bosses, a few shots per wave, fixed slot. */
    get isBallista(): boolean { return this.def.kind === 'ballista'; }

    /** Ballista: refill its shots for a new wave ("shotsPerWave" of its level; none = no limit). */
    resetShots() { this.shotsLeft = this.lv.shotsPerWave || Infinity; }
    /** Center of the weapon in world coordinates (origin of range and shots). */
    get cx(): number { return this.save.x; }
    get cy(): number { return this.save.y + this.lv.sprite.weaponY * this.scale; }

    /** Rebuild visuals from the saved level / position. */
    refresh() {
        this.lv = ConfigMgr.towerLevel(this.save.id, this.save.level);
        const sp = this.lv.sprite;
        this.node.setPosition(this.save.x, this.save.y, 0);
        const baseFrames = Assets.frames(this.def.base.path, this.def.base.cellW, this.def.base.cellH);
        this.baseSprite.spriteFrame = baseFrames[sp.baseFrame] || null;
        if (baseFrames.length === 0 && !this.placeholder) {
            // Placeholder when art is missing.
            this.placeholder = mk('Placeholder', this.body, 0, 40, 56, 80);
            const g = this.placeholder.addComponent(Graphics);
            g.fillColor = hex('#6b6f7a'); g.rect(-28, -40, 56, 80); g.fill();
            text(this.placeholder, this.def.name, 11, 0, 0);
        }
        const w = sp.weapon;
        this.weaponNode.getComponent(UITransform)!.setContentSize(w.cellW, w.cellH);
        this.weaponNode.setPosition(0, sp.weaponY, 0);
        this.idleFrames = Assets.range(w.path, w.cellW, w.cellH, w.idle);
        this.attackFrames = Assets.range(w.path, w.cellW, w.cellH, w.attack);
        this.firing = false;
        this.spawned = false;
        this.anim.play(this.idleFrames, w.idleFrameTime, true);
        this.rangeNode.setPosition(0, sp.weaponY * this.scale, 0);
        if (this.rangeNode.active) this.showRange(true);
    }

    /** Base damage: tower level + flat research / hero bonus, times the Halo Spire buff (before the % buffs). */
    baseDamage(): number {
        return (this.lv.damage + (this.demo ? DemoBuffs.buff('damageFlat', this.save.id) : ResourceMgr.inst.buff('damageFlat', this.save.id))) * (1 + this.halo.damagePct / 100);
    }

    /** An effect works only once its "Unlock" technology is researched. */
    /** Equipment stats here (pieces of the hero deployed in this tower that suit it); none in the menu battle. */
    eq(): { [stat: string]: number } { return this.demo ? NO_EQ : ResourceMgr.inst.equipment.placeStats('tower', this.save.uid); }

    /** A kill by this tower. Equipment "killReload" (Ballista): chance % to reload at once. */
    onKill() {
        const v = this.isBallista ? this.eq().killReload || 0 : 0;
        if (v > 0 && Math.random() * 100 < v) this.cooldown = 0;
    }

    /** Set bonus tier here (0, 3 or 5; rule H: the pieces' rarities too) of the deployed hero's set (none in the menu battle). */
    setTier(set: string): number { return this.demo ? 0 : ResourceMgr.inst.equipment.setTier('tower', this.save.uid, set); }

    /** Rule H levels of a set here (b3 / b5: 0, 1 or 2; low: lowest rarity index of its pieces). */
    setInfo(set: string): { pieces: number; b3: number; b5: number; low: number; step: number } {
        return this.demo ? { pieces: 0, b3: 0, b5: 0, low: 0, step: 0 } : ResourceMgr.inst.equipment.setInfo('tower', this.save.uid, set);
    }

    /** Cut the wait before the next shot by pct % of the attack interval (equipment groupHitCooldown, cooldownRefund). */
    cutCooldown(pct: number) { if (this.cooldown > 0) this.cooldown -= this.stats().interval * pct / 100; }

    /** Research + hero buff (the menu battle: DemoBuffs, never the player's data). */
    private researchBuff(k: string, towerId?: string): number { return this.demo ? DemoBuffs.buff(k, towerId) : ResourceMgr.inst.buff(k, towerId); }

    effectUnlocked(id: string): boolean { return (this.demo ? DemoBuffs.buff('effectUnlock:' + id) : ResourceMgr.inst.buff('effectUnlock:' + id)) > 0; }

    /** Last stats() result and what it was computed from (buff revision, level, Halo buff, skill buffs). */
    private statCache: TowerStats | null = null;
    private statKey: any[] = [];

    /**
     * Stats with research and hero buffs applied. Cached: targeting asks for them for every enemy every frame,
     * and they only change with the buffs (research, heroes), the level, the Halo Spire buff or a skill buff.
     */
    stats(): TowerStats {
        const sk0 = TowerUnit.skillMul;
        const rev = this.demo ? -1 - DemoBuffs.revision : ResourceMgr.inst.buffs.revision;
        const key = this.statKey;
        if (this.statCache && key[0] === rev && key[1] === this.lv && key[2] === this.halo.damagePct && key[3] === this.halo.attackSpeedPct
            && key[4] === sk0.damage && key[5] === sk0.attackSpeed) return this.statCache;
        this.statKey = [rev, this.lv, this.halo.damagePct, this.halo.attackSpeedPct, sk0.damage, sk0.attackSpeed];
        this.statCache = this.computeStats();
        return this.statCache;
    }

    private computeStats(): TowerStats {
        const id = this.save.id, eq = this.eq();
        // Equipment "attackSpeedMul": a separate multiplier (rule A), not added to the research / hero buffs
        // (Halo Spire: its pulse speed).
        const eqAspd = eq.attackSpeedMul || 1;
        if (this.isBallista) {
            // The attack speed % buffs change the Ballista (research, heroes, skills; never the Halo Spires); the flat
            // attack speed research would multiply its tiny base speed, so it counts only at a share of its value.
            const lv = this.lv, rm = ResourceMgr.inst, sk = TowerUnit.skillMul;
            // Quick Hands (attackSpeedFlat) at a share of its value (tower.json "flatAttackSpeedShare", 10%).
            const flat = this.demo ? 0 : rm.buff('attackSpeedFlat', this.save.id) * (this.def.flatAttackSpeedShare || 0);
            const aspd = (lv.attackSpeed + flat) * (1 + (this.demo ? 0 : rm.buff('attackSpeed', this.save.id)) / 100) * sk.attackSpeed * eqAspd;
            const range = lv.attackRange;
            return { damage: 0, attackSpeed: aspd, interval: 1 / aspd, range, explosion: 0, critRate: 0, critDamage: 0 };
        }
        const rm = { buff: (k: string, t?: string) => (this.demo ? DemoBuffs.buff(k, t) : ResourceMgr.inst.buff(k, t)) };
        const sk = TowerUnit.skillMul;
        // Flat research bonuses (tier 1) are added to the level values, then the % buffs apply.
        const attackSpeed = (this.lv.attackSpeed + rm.buff('attackSpeedFlat', id)) * (1 + this.halo.attackSpeedPct / 100) * (1 + rm.buff('attackSpeed', id) / 100) * sk.attackSpeed * eqAspd;
        const explosionBuff = (this.def.explosionBuffable || this.def.statusArea ? rm.buff('explosionRange', id) : 0) + (eq.splashRadius || 0);
        // Halo Spire: its halo radius is the level's range; range research is for the weapons.
        const range = this.isHalo ? this.lv.attackRange
            : (this.lv.attackRange + rm.buff('attackRangeFlat', id)) * (1 + rm.buff('attackRange', id) / 100);
        return {
            damage: this.baseDamage() * (1 + rm.buff('damage', id) / 100) * sk.damage,
            attackSpeed,
            interval: 1 / attackSpeed,
            range,
            explosion: this.lv.explosionRange * (1 + explosionBuff / 100),
            critRate: Math.max(0, Math.min(100, this.lv.critRate + rm.buff('critRate', id))),
            critDamage: this.lv.critDamage + rm.buff('critDamage', id),
        };
    }

    showRange(show: boolean) {
        this.rangeNode.active = show;
        if (!show) return;
        const g = this.rangeNode.getComponent(Graphics)!;
        const s = this.stats();
        g.clear();
        g.fillColor = hex('#ffffff', 26);
        g.circle(0, 0, s.range);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = hex('#ffffff', 150);
        g.circle(0, 0, s.range);
        g.stroke();
    }

    /** True when (x,y) in world space is on the tower (for selection). */
    contains(x: number, y: number): boolean {
        const top = (this.lv.sprite.weaponY + 44 * this.weaponScale) * this.scale;
        return Math.abs(x - this.save.x) <= 32 * this.scale && y >= this.save.y - 6 && y <= this.save.y + top;
    }

    private pierceKey: any[] = [];
    private pierceCache: { maxTargets: number; width: number } | null = null;
    /**
     * Piercing Bolt of this tower (Crossbow, once unlocked): how many enemies it goes through and the half width of
     * its path (for the Smart targeting); null without it. Cached like the stats.
     */
    pierce(): { maxTargets: number; width: number } | null {
        const rev = this.demo ? -1 - DemoBuffs.revision : ResourceMgr.inst.buffs.revision;
        if (this.pierceKey[0] === rev && this.pierceKey[1] === this.lv) return this.pierceCache;
        this.pierceKey = [rev, this.lv];
        const has = (this.lv.effects || []).some((e: any) => e.id === 'piercing_bolt') && this.effectUnlocked('piercing_bolt');
        const r = has ? this.resolvedEffect('piercing_bolt') : null;
        this.pierceCache = r ? { maxTargets: r.maxTargets || 1, width: r.pathWidth || 24 } : null;
        return this.pierceCache;
    }

    /** The effect with its numbers for this tower (level, mastery, tower level, passives), see EffectScaling. */
    resolvedEffect(id: string): any {
        const def = ConfigMgr.towerEffectDef(id);
        if (!def) return null;
        const rm = ResourceMgr.inst;
        const b = (k: string) => (this.demo ? DemoBuffs.buff(k) : rm.buff(k));
        return EffectScaling.resolve(def, {
            level: Math.min(EffectScaling.maxLevel, b('lvl:effect:' + id)),
            mastery: b('effectMastery:' + id),
            plus: b('effectPlus:' + id),
            t4: b('effectT4:' + id),
            towerLevel: this.save.level,
            has: (p: string) => b('passive:' + p) > 0,
        });
    }

    /**
     * The tower's special effects for the info window: chance in % (-1 = not unlocked yet),
     * with the research bonus and the effect-chance buff, as in combat, and what it does at its level.
     */
    effectInfo(): Array<{ name: string; description: string; chance: number }> {
        const out: Array<{ name: string; description: string; chance: number }> = [];
        for (const e of (this.lv.effects || [])) {
            const def = ConfigMgr.towerEffectDef(e.id);
            if (!def) continue;
            if (!this.effectUnlocked(e.id)) { out.push({ name: def.name, description: def.description || '', chance: -1 }); continue; }
            const researched = this.researchBuff('effect:' + e.id);
            const mul = this.lv.effectChanceMul || 1;
            const base = researched * mul, max = (ConfigMgr.tower.defaults.maxEffectChance || 50) * mul;
            // Same rule as CombatManager.explode: the effect-chance buff adds points above the cap.
            const chance = Math.min(100, Math.min(max, base) + this.researchBuff('effectChance', this.save.id));
            const r = this.resolvedEffect(e.id);
            out.push({ name: def.name, description: r && r.level > 0 ? EffectScaling.describe(r, true) : (def.description || ''), chance: Math.min(100, Math.round(chance)) });
        }
        return out;
    }

    /** Snapshot used by the damage pipeline. Raw level values; buffs are applied in CombatManager. */
    private makeShot(): ShotInfo {
        const s = this.stats(), eq = this.eq();
        const withEq = (shot: ShotInfo): ShotInfo => {
            if (Object.keys(eq).length) { shot.eq = eq; shot.from = { x: this.cx, y: this.cy, range: s.range }; }
            return shot;
        };
        if (this.isBallista) {
            return withEq({
                towerUid: this.save.uid, towerId: this.save.id, level: this.save.level, damage: 0, damageTypes: this.def.damageTypes,
                explosionRange: 0, critRate: 0, critDamage: 0, effects: [], isAoe: false,
                // Equipment "bossHpPct" (Ballista piercer weapon) replaces the boss share when higher.
                maxHpPct: { pct: this.lv.maxHpPct || 100, bossPct: Math.max(this.lv.bossMaxHpPct || 10, eq.bossHpPct || 0) },
            } as ShotInfo);
        }
        const effects: any[] = [];
        for (const e of (this.lv.effects || [])) {
            // The "Unlock" technology turns an effect on; its chance comes from the rate technologies
            // (+5% per level, max 50%) and the effect-chance buff; its numbers from EffectScaling.
            if (!this.effectUnlocked(e.id)) continue;
            const r = this.resolvedEffect(e.id);
            if (!r) continue;
            const researched = this.researchBuff('effect:' + e.id);
            // effectChanceMul (per tower level, e.g. Crystal Lv 3 x2) multiplies the chance and its cap.
            const mul = this.lv.effectChanceMul || 1;
            effects.push(equipEffect(Object.assign({}, r, { unlocked: true, chance: researched * mul, maxChance: (ConfigMgr.tower.defaults.maxEffectChance || 50) * mul }), eq));
        }
        return withEq({
            towerUid: this.save.uid, towerId: this.save.id, level: this.save.level,
            // Active skill buffs (Angel Feather x2) multiply the damage of the shots fired while they last.
            damage: this.baseDamage() * TowerUnit.skillMul.damage, damageTypes: this.def.damageTypes,
            explosionRange: s.explosion, critRate: this.lv.critRate, critDamage: this.lv.critDamage,
            effects, isAoe: !!this.def.explosionBuffable, statusArea: !!this.def.statusArea, ringColor: this.def.explosionColor,
        } as ShotInfo);
    }

    /** `host` is null during Preparation: the tower only plays its idle animation. */
    update(dt: number, host: ITowerHost | null) {
        const w = this.lv.sprite.weapon;
        this.cooldown -= dt;
        if (this.isHalo) { this.updateHalo(dt, host); return; }
        for (const id in this.effectCooldowns) if (this.effectCooldowns[id] > 0) this.effectCooldowns[id] -= dt;
        this.clock += dt;

        let aligned = false;
        if (host) {
            if (!host.isValidTarget(this, this.target) || host.isOverkill(this, this.target) || host.shouldRetarget(this)) this.target = host.selectTarget(this);
            if (this.target) {
                // Turn the weapon toward the target, limited by the rotate speed.
                const cfg = ConfigMgr.tower.defaults;
                const want = Math.atan2(this.target.y - this.cy, this.target.x - this.cx) * RAD2DEG - w.faceOffset;
                const diff = wrap180(want - this.weaponNode.angle);
                const maxStep = cfg.rotateSpeed * dt;
                const step = Math.max(-maxStep, Math.min(maxStep, diff));
                this.weaponNode.angle += step;
                aligned = Math.abs(diff - step) <= cfg.alignTolerance;
            }
        } else {
            this.target = null;
        }

        if (!this.firing) {
            this.anim.update(dt);
            if (host && this.target && aligned && this.cooldown <= 0) {
                const interval = this.stats().interval;
                this.firing = true;
                this.spawned = false;
                // Keep the time left over in this step, so the fire rate does not depend on the
                // step length (game speed / frame rate).
                this.cooldown = interval + Math.max(this.cooldown, -dt);
                // Fast towers compress the attack animation so it fits in the attack interval.
                const count = Math.max(1, this.attackFrames.length);
                this.anim.play(this.attackFrames, Math.min(w.attackFrameTime, (interval * 0.9) / count), false);
                if (this.attackFrames.length === 0) this.fire(host);
            }
        } else {
            const finished = this.anim.update(dt);
            if (!this.spawned && this.anim.index >= w.fireFrame) this.fire(host);
            if (finished || this.anim.finished) {
                if (!this.spawned) this.fire(host);
                this.firing = false;
                this.anim.play(this.idleFrames, w.idleFrameTime, true);
            }
        }
    }

    /**
     * Halo Spire: no target and no turning. While enemies are on the field it activates every attack interval
     * (shield raised when missing, wall mending count). The crystal stays idle; it flashes (attack animation)
     * only when its shield is hit (flashHalo, called by the combat).
     */
    private updateHalo(dt: number, host: ITowerHost | null) {
        const w = this.lv.sprite.weapon;
        const finished = this.anim.update(dt);
        if (this.firing && (finished || this.anim.finished)) {
            this.firing = false;
            this.anim.play(this.idleFrames, w.idleFrameTime, true);
        }
        if (host && this.cooldown <= 0 && host.haloActive()) {
            this.cooldown = this.stats().interval + Math.max(this.cooldown, -dt);
            host.emitHalo(this);
        }
    }

    /** Halo Spire: its shield was hit, the crystal flashes once (not restarted while it is flashing). */
    flashHalo() {
        if (this.firing || this.attackFrames.length === 0) return;
        this.firing = true;
        this.anim.play(this.attackFrames, this.lv.sprite.weapon.attackFrameTime, false);
    }

    private fire(host: ITowerHost | null) {
        this.spawned = true;
        if (!host) return;
        // Other shots may have doomed the target during the attack animation: shoot another enemy.
        if (!host.isValidTarget(this, this.target) || host.isOverkill(this, this.target)) this.target = host.selectTarget(this);
        if (!this.target) return;
        const sp = this.lv.sprite;
        const facing = (this.weaponNode.angle + sp.weapon.faceOffset) * DEG2RAD;
        const k = this.scale * this.weaponScale;
        const mx = this.cx + Math.cos(facing) * sp.projectile.muzzle * k;
        const my = this.cy + Math.sin(facing) * sp.projectile.muzzle * k;
        if (this.isBallista) this.shotsLeft--;
        const shot = this.makeShot();
        host.spawnProjectile(this, shot, this.target, mx, my, facing * RAD2DEG);
        // Rapid Execution 3/5: every 2nd shot fires more projectiles at once (other enemies in range first, then the target).
        const sets = (host as any).sets;
        const n = sets && !this.demo ? sets.shotsNow(this) : 1;
        if (n > 1) {
            const range = this.stats().range, others = ((host as any).enemies as any[] || [])
                .filter(e => e !== this.target && host.isValidTarget(this, e) && (e.x - this.cx) * (e.x - this.cx) + (e.y - this.cy) * (e.y - this.cy) <= range * range)
                .sort((a, b) => ((a.x - this.cx) ** 2 + (a.y - this.cy) ** 2) - ((b.x - this.cx) ** 2 + (b.y - this.cy) ** 2));
            for (let k = 1; k < n; k++) host.spawnProjectile(this, this.makeShot(), others[k - 1] || this.target, mx, my, facing * RAD2DEG);
        }
    }
}
