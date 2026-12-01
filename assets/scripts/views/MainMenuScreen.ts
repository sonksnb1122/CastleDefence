import { Node } from 'cc';
import { L } from '../core/Loc';
import { CombatEvents, CombatManager } from '../combat/CombatManager';
import { DemoBuffs } from '../combat/DemoBuffs';
import { SkillManager } from '../combat/SkillManager';
import { TowerUnit } from '../combat/TowerUnit';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { TopBar } from './common/TopBar';
import { MainMenuView } from './screens/MainMenuView';
import { PrefabButton, PrefabUi } from './common/PrefabUi';
import { mk } from './common/UIKit';
import { BattlefieldGround } from './BattlefieldGround';

/** Settings of the menu background battle: the towers hold, only a few enemies reach the wall. */
export const DEMO = {
    resources: 999999,
    towerLevel: 3,
    /** Columns from the wall to the left: Halo Spires, 2 crossbow, 2 crystal, 2 catapult. */
    columns: ['halo', 'crossbow', 'crossbow', 'crystal', 'crystal', 'catapult', 'catapult'],
    towersPerColumn: 4,
    /** Vertical offset of every other column so the rows look staggered. */
    stagger: 40,
    /** Seconds between spawns (randomised +-40%). */
    spawnInterval: 0.25,
    /** Enemy HP and speed multipliers: with these buffs about 3-5% of the enemies reach the wall (harness). */
    hpMul: 4800,
    speedMul: 3,
    /**
     * Tower buffs: every combat technology of research.json at its max level (damage, attack speed, crit,
     * effects and their chance, piercing, Halo aura / shield...) plus these extra values. Not the range: the
     * fight must stay on the visible part of the field.
     */
    research: ['damage', 'damageFlat', 'attackSpeed', 'attackSpeedFlat', 'critRate', 'critDamage', 'explosionRange',
        'projectileSpeed', 'effect', 'enemyPhysicDefReduce', 'enemyMagicDefReduce', 'haloAura', 'haloShield',
        'smartTarget'],
    /** Effects left locked: their slow / stun would hold the horde out of sight, right of the screen. */
    skipEffects: ['frost_explosion', 'shockwave'],
    extraBuffs: { damage: 0 } as { [key: string]: number },
    /** A random hero skill (skills.json, not the wall heal / barrier) every "skillEvery" s (+-40%). */
    skillEvery: 6,
    /** Halo Spires raise a new shield every "shieldEvery" s when theirs is broken. */
    shieldEvery: 12,
    /** Seconds simulated before the menu shows, so the field is already busy. */
    prewarm: 14,
};

/**
 * Title screen: New Game, Load Game, Setting, Tutorials, Quit Game (prefabs/screens/MainMenu),
 * drawn over a fake battle (fully researched towers and Halo Spires firing at an endless horde, random hero
 * skills now and then) covered by a dark veil.
 */
export class MainMenuScreen implements CombatEvents {
    root: Node;
    private combat: CombatManager | null = null;
    private topBar: TopBar | null = null;
    private spawnTimer = 0;
    private skillTimer = 2;
    private shieldTimer = 0;
    private enemyIds: string[] = [];
    private skillDefs: any[] = [];

    constructor(parent: Node) {
        const W = G.main.W, H = G.main.H;
        this.root = mk('MainMenu', parent, 0, 0, W, H);
        this.buildDemo(W, H);

        // Veil, title and buttons come from the prefab, on top of the demo battle.
        const v = PrefabUi.view('screens/MainMenu', this.root, MainMenuView);
        new PrefabButton(v.newGameButton, () => G.main.newGame());
        new PrefabButton(v.loadButton, () => G.main.openOverlay('load'));
        new PrefabButton(v.settingsButton, () => G.main.openOverlay('settings'));
        new PrefabButton(v.quitButton, () => G.main.quitGame());
        // Tutorials: a copy of the Setting button between Setting and Quit Game (Quit moves down one row).
        if (v.settingsButton && v.quitButton) {
            const s = v.settingsButton.position, q = v.quitButton.position;
            const t = PrefabUi.cloneButton(v.settingsButton, s.x, q.y);
            v.quitButton.setPosition(q.x, q.y - (s.y - q.y), 0);
            new PrefabButton(t, () => G.main.openOverlay('tutorials')).setText(L('STR_TUTORIALS'));
        }
        if (v.warnings) v.warnings.string = ConfigMgr.warnings.slice(0, 4).join('\n');
    }

    /** Battlefield with level 3 towers and an endless horde. Never touches the player's data. */
    private buildDemo(W: number, H: number) {
        const bf = ConfigMgr.tower.battlefield;
        const world = mk('DemoWorld', this.root, -W / 2, -H / 2, bf.worldWidth, H, 0, 0);
        new BattlefieldGround(world, H);
        const towerLayer = mk('Towers', world);
        const enemyLayer = mk('Enemies', world);
        const fxLayer = mk('Fx', world);
        const textLayer = mk('Texts', world);
        // Tower buffs of the demo (never the player's research).
        DemoBuffs.setFromResearch(k => !DEMO.skipEffects.some(id => k.endsWith(':' + id))
            && DEMO.research.some(r => k === r || k.indexOf(r + ':') === 0 || (r === 'effect' && k.indexOf('effect') === 0)), DEMO.extraBuffs);
        const combat = new CombatManager(enemyLayer, fxLayer, textLayer, this);
        combat.demo = true;
        combat.active = true;

        // Columns spread evenly over the defense area, closest to the wall first.
        const a = bf.constructionArea;
        const cols = DEMO.columns.length, rows = DEMO.towersPerColumn;
        const marginX = 24, marginY = 16;
        const stepX = (a.width - marginX * 2) / Math.max(1, cols - 1);
        const stepY = (a.height - marginY * 2 - DEMO.stagger) / Math.max(1, rows - 1);
        const saves: any[] = [];
        let uid = -1;
        DEMO.columns.forEach((id, c) => {
            if (!ConfigMgr.towerDef(id)) return;
            const level = Math.min(DEMO.towerLevel, ConfigMgr.towerDef(id).levels.length);
            const x = a.x + a.width - marginX - c * stepX;
            const off = c % 2 === 1 ? DEMO.stagger : 0;
            for (let r = 0; r < rows; r++) saves.push({ uid: uid--, id, level, x: Math.round(x), y: Math.round(a.y + marginY + off + r * stepY), targetMode: 'Smart' });
        });
        // Towers lower on the screen are drawn in front.
        saves.sort((p, q) => q.y - p.y);
        for (const s of saves) combat.towers.push(new TowerUnit(towerLayer, s, true));

        this.enemyIds = (ConfigMgr.enemy.enemies as any[]).map(e => e.id);
        // Skills cast now and then (not the wall heal and the barrier: the demo wall never takes damage).
        this.skillDefs = SkillManager.list.filter(d => d.effect && d.effect.type !== 'healWall' && d.effect.type !== 'barrier');
        this.combat = combat;
        this.topBar = new TopBar(this.root, false, DEMO.resources);
        for (let t = 0; t < DEMO.prewarm; t += 0.05) this.step(0.05);
    }

    // The demo battle never clears, never damages the wall and never ends.
    onWallChanged() { /* immortal wall */ }
    onWaveCleared(_wave: number, _gold: number) { /* endless */ }
    onGameOver(_wave: number) { /* immortal wall */ }

    update(dt: number) {
        if (!this.combat) return;
        this.step(Math.min(dt, 0.05));
    }

    private step(step: number) {
        if (!this.combat) return;
        this.spawnTimer -= step;
        while (this.spawnTimer <= 0 && this.enemyIds.length > 0) {
            this.spawnTimer += DEMO.spawnInterval * (0.6 + Math.random() * 0.8);
            const id = this.enemyIds[Math.floor(Math.random() * this.enemyIds.length)];
            this.combat.spawnDemo(id, DEMO.hpMul, DEMO.speedMul);
        }
        this.skillTimer -= step;
        if (this.skillTimer <= 0 && this.skillDefs.length > 0) {
            this.skillTimer = DEMO.skillEvery * (0.6 + Math.random() * 0.8);
            this.castRandomSkill();
        }
        this.shieldTimer -= step;
        if (this.shieldTimer <= 0) { this.shieldTimer = DEMO.shieldEvery; this.combat.demoRaiseShields(); }
        this.combat.update(step);
    }

    /** A random skill; a targeted one lands on one of the enemies closest to the wall. */
    private castRandomSkill() {
        const c = this.combat!;
        const near = c.enemies.filter(e => e.alive).sort((p, q) => p.x - q.x).slice(0, 8);
        if (near.length === 0) return;
        const def = this.skillDefs[Math.floor(Math.random() * this.skillDefs.length)];
        const e = near[Math.floor(Math.random() * near.length)];
        const lane = ConfigMgr.tower.battlefield.enemyLaneY;
        c.skills.cast(def, Math.max(c.wallRightX + 60, e.x), Math.max(lane[0], Math.min(lane[1], e.y)));
    }

    destroy() {
        if (this.combat) this.combat.clear();
        DemoBuffs.clear();
        if (this.topBar) this.topBar.destroy();
        this.root.destroy();
    }
}
