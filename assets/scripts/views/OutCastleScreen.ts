import { flatDamageNote, towerEffectInfos } from './EffectInfo';
import { InfoTag, TowerInfoData, towerInfoPopup } from './TowerInfoWindow';
import { waveStatsWindow } from './WaveStatsWindow';
import { Node, Graphics, EventTouch, EventMouse, Vec3, Label, UITransform, Mask, isValid } from 'cc';
import { CombatEvents, CombatManager } from '../combat/CombatManager';
import { TowerUnit } from '../combat/TowerUnit';
import { SkillManager } from '../combat/SkillManager';
import { CardArt } from './HeroRecruitScreen';
import { SkillCardView } from './items/SkillCardView';
import { skillDescription, skillName } from './SkillCards';
import { Tutorial, TutorialTargets } from './Tutorial';
import { WaveMgr } from '../combat/WaveMgr';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { DefTab } from './common/DefTab';
import { TopBar, arcMenu } from './common/TopBar';
import { OutCastleView } from './screens/OutCastleView';
import { confirm, infoWindow, message, toast } from './common/Popups';
import { Cost } from '../core/GameTypes';
import { FillBar, PrefabButton, PrefabUi } from './common/PrefabUi';
import { COLORS, costRow, hex, mk, sprite, text, toLocal } from './common/UIKit';
import { BattlefieldGround } from './BattlefieldGround';
import { openPopup } from './common/PopupTemplate';
import { costButton, slotButton } from './common/ButtonTemplate';
import { BuildRowView } from './items/BuildRowView';
import { Assets } from '../core/Assets';
import { Placement } from '../core/state/Placement';
import { BuildModeToggle } from './common/BuildModeToggle';
import { heroBadge, openDeployPicker } from './HeroDeploy';
import { templateButton } from './common/ButtonTemplate';
import { sharpEyeWindow } from './SharpEye';
import { L } from '../core/Loc';

/** Tag colors of the tower special effects in the tower window. */
const EFFECT_TAG_COLORS: { [id: string]: string } = {
    piercing_bolt: '#3f6fb0', bleeding_bolt: '#b0413e', hunters_mark: '#c0562a', frost_explosion: '#2f8fb0',
    chain_lightning: '#7a5bc2', arcane_vulnerability: '#9a4fc0', shockwave: '#b08a1e', heavy_impact: '#a0522d', armor_break: '#8a6a3a',
};



/**
 * Radius of the tower menu. The castle ground left of the defense area (tower.json constructionArea.x)
 * is just wide enough for the left-most button of a tower at the left edge:
 * radius * ARC_X * cos(20 deg) + half a button (20) + a small margin.
 */
const TOWER_MENU_RADIUS = 66;
/** Game speeds of the speed button. */
const SPEEDS = [1, 2, 3, 5, 10];
/** Longest simulation step at x5 / x10 (seconds). */
/** A hero skill card of the battle; `marquee`: a long skill name slides inside its window. */
interface HeroCard { heroId: string; skillId: string; v: SkillCardView; art: CardArt; x: number; y: number; marquee: number; t: number; }

/** The hero card bar: centred, 80% of the prefab width; cards that do not fit scroll sideways. */
const CARD_BAR_WIDTH = 0.8;
const CARD_STEP = 84;

const MAX_STEP = 1 / 60;
/**
 * Outside the castle: the defense construction area, the wall and the field
 * where waves of enemies arrive from the right. The view scrolls horizontally.
 * The HUD is prefabs/screens/OutCastle; the battlefield is built in code inside its WorldHolder.
 */
export class OutCastleScreen implements CombatEvents {
    root: Node;
    private rm = ResourceMgr.inst;
    private bf = ConfigMgr.tower.battlefield;
    private topBar: TopBar;
    private world: Node;
    private towerLayer: Node;
    private menuLayer: Node;
    private ghost: Node;
    private ghostG: Graphics;
    private combat: CombatManager;
    private camX = 0;
    private dragDist = 0;
    private selectedUid = 0;
    /** Placement mode: building a new tower (id) or moving one (uid). */
    private placing: { id: string; uid: number } | null = null;
    private speed = 1;
    private finished = false;
    private tmp = new Vec3();

    private enterBtn: PrefabButton;
    private startBtn: PrefabButton;
    private speedBtn: PrefabButton;
    private cancelBtn: PrefabButton;
    private modeBtn: BuildModeToggle;
    private gridNode: Node;
    /** Last pointer position over the battlefield while placing (redraw after a build mode change). */
    private lastHover = { x: 0, y: 0 };
    private repairBtn: PrefabButton;
    private buildBar: Node;
    private buildBtn: PrefabButton | null = null;
    /** Under the Build button: towers built / tower limit. */
    private buildCount: Node | null = null;
    private wallBar: FillBar;
    private defTab: DefTab;
    private wallLabel: Label;
    private waveInfo: Label;
    private unsubscribe: () => void;
    private ground: BattlefieldGround;
    // Temporary skill test: casts the skills of skills.json one after another (cooldowns ignored).
    private skillBtn: PrefabButton;
    private skillSkipBtn: PrefabButton;
    private skillBackBtn: PrefabButton;
    private skillIndex = 0;
    /** Targeted skill waiting for a tap on the battlefield. */
    private skillAiming: any = null;
    // Hero skill cards of the battle (prefabs/items/SkillCard in the HeroSkillBar).
    private view: OutCastleView;
    private heroCards: HeroCard[] = [];
    /** Inside the HeroSkillBar: masked window (cardView) and the row of cards that scrolls sideways (cardRow). */
    private cardView: Node | null = null;
    private cardRow: Node | null = null;
    private cardScroll = 0;
    private cardScrollMax = 0;
    private selectedHero = '';
    /** Hero whose area skill is being aimed (card dragged out of the bar, waiting for a tap on the field). */
    private heroAim = '';

    constructor(parent: Node) {
        const W = G.main.W, H = G.main.H;
        const bf = this.bf;
        const v = PrefabUi.view('screens/OutCastle', parent, OutCastleView);
        this.view = v;
        this.root = v.node;

        // ---- scrolling world (origin = bottom-left corner of the battlefield)
        this.world = mk('World', v.worldHolder, -W / 2, -H / 2, bf.worldWidth, H, 0, 0);
        this.ground = new BattlefieldGround(this.world, H);
        text(this.world, L('STR_DEFENSE_AREA'), 14, bf.constructionArea.x + bf.constructionArea.width / 2, bf.constructionArea.y - 12, { color: '#1f3d14', bold: true });
        text(this.world, L('STR_ENEMIES_COME'), 13, bf.worldWidth - 150, bf.enemyLaneY[1] + 60, { color: '#1f3d14', bold: true });

        // Grid of the grid placement (build mode 'Grid'): points of the defense area, shown while placing a tower.
        this.gridNode = mk('BuildGrid', this.world);
        this.gridNode.addComponent(Graphics);
        this.gridNode.active = false;
        // Ballista slots (behind the defense area): drawn under the towers, only once the Ballista is researched.
        this.slotLayer = mk('BallistaSlots', this.world);
        this.towerLayer = mk('Towers', this.world);
        const enemyLayer = mk('Enemies', this.world);
        const fxLayer = mk('Fx', this.world);
        const textLayer = mk('Texts', this.world);
        this.ghost = mk('Ghost', this.world);
        this.ghostG = this.ghost.addComponent(Graphics);
        this.ghost.active = false;
        this.menuLayer = mk('Menus', this.world);
        this.combat = new CombatManager(enemyLayer, fxLayer, textLayer, this);
        // Focus Fire mark (over the enemies): a red aiming circle where the player tapped.
        this.focusMark = mk('FocusMark', this.world);
        this.focusG = this.focusMark.addComponent(Graphics);
        this.focusMark.active = false;

        this.world.on(Node.EventType.TOUCH_START, () => { this.dragDist = 0; }, this);
        this.world.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => this.onDrag(e), this);
        this.world.on(Node.EventType.TOUCH_END, (e: EventTouch) => { if (this.dragDist < 10) this.onTap(e.getUILocation().x, e.getUILocation().y); }, this);
        this.world.on(Node.EventType.MOUSE_MOVE, (e: EventMouse) => this.onHover(e.getUILocation().x, e.getUILocation().y), this);

        // ---- HUD (prefab, fixed on screen)
        this.topBar = new TopBar(v.topBarSlot!, true);   // shows the tower count
        this.wallBar = new FillBar(v.wallBar, '#6ad66a');
        this.wallLabel = v.wallLabel!;
        this.defTab = new DefTab(v.defTabSlot!, -W / 2 + 6, H / 2 - 76);
        this.repairBtn = new PrefabButton(v.repairButton, () => this.repairWall());
        this.enterBtn = new PrefabButton(v.enterButton, () => G.main.goto('inCastle'));
        this.startBtn = new PrefabButton(v.startButton, () => this.startWave());
        this.waveInfo = v.waveInfo!;
        new PrefabButton(v.pauseButton, () => G.main.openOverlay('pause'));
        this.speedBtn = new PrefabButton(v.speedButton, () => this.cycleSpeed());
        this.cancelBtn = new PrefabButton(v.cancelButton, () => this.stopPlacing());
        this.cancelBtn.setVisible(false);
        this.modeBtn = new BuildModeToggle(v.cancelButton!, grid => {
            toast(this.root, BuildModeToggle.hint(grid), true);
            this.showGrid(!!this.placing && grid);
            if (this.ghost.active) this.drawGhost(this.lastHover.x, this.lastHover.y);
        });
        this.skillBtn = new PrefabButton(v.skillTestButton, () => this.testSkill());
        this.skillSkipBtn = new PrefabButton(v.skillSkipButton, () => { this.skillIndex++; this.stopAiming(); });
        this.skillBackBtn = new PrefabButton(v.skillBackButton, () => {
            const n = Math.max(1, SkillManager.list.length);
            this.skillIndex = (this.skillIndex % n + n - 1) % n;
            this.stopAiming();
        });

        // One "Build Tower" button (items/ButtonTemplate, text over the tower count) opens the tower list, like the
        // Build button inside the castle.
        this.buildBar = v.buildBar!;
        const bb = costButton(this.buildBar, L('STR_BUILD_TOWER'), { onClick: () => this.openTowerBuildMenu() });
        bb.btn.node.setPosition(0, 0, 0);
        this.buildBtn = bb.btn;
        this.buildCount = bb.cost;

        // Sharp Eye: the enemies of the next wave with every number explained (under the Enter Castle button).
        const eye = templateButton(this.root, L('STR_SHARP_EYE'), { width: 156, height: 36, fontSize: 15, color: COLORS.button, onClick: () => sharpEyeWindow(this.root) });
        const ent = v.enterButton!;
        eye.node.setPosition(ent.position.x, ent.position.y - PrefabUi.size(ent).height / 2 - 24, 0);
        this.eyeBtn = eye;

        // Focus Fire (research "focusFire", below Smart Targeting): during a wave, a button at the bottom right (the
        // place of Start Wave). On: a tap on the battlefield sets the area every tower shoots first (tap elsewhere to
        // move it); until the first tap the towers keep their modes. Tap the button again to stop.
        const sb = v.startButton!;
        this.focusBtn = templateButton(this.root, L('STR_FOCUS_FIRE'), { width: 156, height: 40, fontSize: 16, color: COLORS.buttonAlt, onClick: () => this.toggleFocus() });
        this.focusBtn.node.setPosition(sb.position.x, sb.position.y, 0);
        this.focusBtn.setVisible(false);

        // A touch anywhere but on a hero card hides the skill description (capture phase: buttons stop the event).
        this.root.on(Node.EventType.TOUCH_START, (e: EventTouch) => this.touchOutsideCards(e), this, true);

        this.rebuildTowers();
        this.unsubscribe = this.rm.onChange(() => this.refreshHud());
        this.refreshHud();
        this.setCamera(0);
        // Tutorials: the battlefield the first time, the battle at the first wave started.
        const a = bf.constructionArea;
        const areaMark = mk('AreaMark', this.world, a.x + a.width / 2, a.y + a.height / 2, a.width, a.height);
        this.tutorialTargets = {
            area: () => areaMark, build: () => bb.btn.node, wall: () => v.wallBar, armor: () => this.defTab.node, waveInfo: () => v.waveInfo ? v.waveInfo.node : null,
            start: () => v.startButton, enter: () => v.enterButton, skills: () => v.heroSkillBar, speed: () => v.speedButton, pause: () => v.pauseButton,
        };
        if (this.rm.isPreparation) Tutorial.show('outCastle', this.tutorialTargets);
    }

    private tutorialTargets: TutorialTargets = {};
    private slotLayer: Node;
    private focusBtn: PrefabButton;
    private focusMark: Node;
    private focusG: Graphics;
    /** Focus Fire is on: taps on the battlefield set the focus area. */
    private focusMode = false;
    private focusPulse = 0;

    // ------------------------------------------------------------------ Focus Fire
    /**
     * Drawn when the mark is shown (active in the scene): paths drawn on a Graphics before its node is in an active
     * hierarchy (the screen being built) are lost, so the circle never showed.
     */
    private drawFocusMark() {
        const g = this.focusG, r = this.bf.focusRadius || 110;
        g.clear();
        g.lineWidth = 3; g.strokeColor = hex('#ff4a3d', 230); g.fillColor = hex('#ff4a3d', 40);
        g.circle(0, 0, r); g.fill(); g.stroke();
        g.lineWidth = 2; g.strokeColor = hex('#ffd2cc', 220);
        g.circle(0, 0, r * 0.35); g.stroke();
        // Cross hair: four ticks from the edge toward the centre.
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(dx * r * 1.12, dy * r * 1.12); g.lineTo(dx * r * 0.55, dy * r * 0.55); }
        g.stroke();
    }

    /** The button during a wave when Focus Fire is researched; everything off between waves. */
    private refreshFocus() {
        const can = this.combat.active && !this.finished && this.rm.buff('focusFire') > 0;
        this.focusBtn.setVisible(can);
        if (!can) { this.focusMode = false; this.combat.focus = null; }
        this.focusMark.active = !!this.combat.focus;
        this.focusBtn.setText(this.focusMode ? (this.combat.focus ? L('STR_FOCUS_ON') : L('STR_FOCUS_TAP')) : L('STR_FOCUS_FIRE'));
        this.focusBtn.setColor(this.focusMode ? COLORS.buttonOk : COLORS.buttonAlt);
    }

    private toggleFocus() {
        this.focusMode = !this.focusMode;
        if (this.focusMode) toast(this.root, L('STR_FOCUS_HINT'), true);
        else this.combat.focus = null;   // back to each tower's own mode
        this.refreshFocus();
    }

    /** A tap (not a drag) on the battlefield while Focus Fire is on: the area moves there. */
    private setFocus(x: number, y: number) {
        this.combat.focus = { x, y };
        this.focusMark.setPosition(x, y, 0);
        this.focusMark.setScale(1, 1, 1);
        this.focusMark.active = true;
        this.focusMark.setSiblingIndex(this.world.children.length - 1);   // over the enemies and the effects
        this.drawFocusMark();
        this.focusPulse = 0;
        for (const t of this.combat.towers) t.focusTimer = 0;   // turn to the new area at once
        this.refreshFocus();
    }
    private eyeBtn: PrefabButton | null = null;

    // ------------------------------------------------------------------ towers
    private rebuildTowers() {
        this.towerLayer.destroyAllChildren();
        this.combat.towers.length = 0;
        // Lower towers are drawn in front of higher ones.
        const saves = this.rm.data.towers.slice().sort((a, b) => b.y - a.y);
        for (const s of saves) this.combat.towers.push(new TowerUnit(this.towerLayer, s));
        // A 6-star hero deployed in a tower: badge over the tower.
        for (const t of this.combat.towers) {
            const h = this.rm.heroes.heroAt('tower', t.uid);
            if (h) heroBadge(t.node, h, 0, t.cy - t.save.y + 34, 0.9, false);   // no name: the towers stand close
        }
        if (this.selectedUid && !this.rm.tower(this.selectedUid)) this.selectedUid = 0;
        this.drawBallistaSlots();
        this.showMenu();
    }

    /** The Ballista is researched (its slots are shown) or one is already built. */
    private get ballistaOpen(): boolean {
        return !this.rm.towerBuildLock('ballista') || this.rm.data.towers.some(t => ConfigMgr.towerDef(t.id).kind === 'ballista');
    }

    /** Empty Ballista slots: a stone pad with a dashed frame and its name (tap it to build). */
    private drawBallistaSlots() {
        this.slotLayer.destroyAllChildren();
        if (!ConfigMgr.towerDef('ballista') || !this.ballistaOpen) return;
        const s = (this.bf.towerScale || 1) * (ConfigMgr.towerDef('ballista').baseScale || 1);
        const w = 64 * s, h = 128 * s * 0.8;
        Placement.ballistaSlots().forEach((slot, i) => {
            if (!Placement.ballistaSlotFree(this.rm.data.towers, i)) return;
            const n = mk('Slot' + i, this.slotLayer, slot.x, slot.y);
            const g = n.addComponent(Graphics);
            g.fillColor = hex('#2a2834', 150);
            g.rect(-w / 2, 0, w, h); g.fill();
            g.lineWidth = 2; g.strokeColor = hex('#f4fbe8', 170);
            const dash = 8;
            for (let x = -w / 2; x < w / 2; x += dash * 2) { g.moveTo(x, 0); g.lineTo(Math.min(w / 2, x + dash), 0); g.moveTo(x, h); g.lineTo(Math.min(w / 2, x + dash), h); }
            for (let y = 0; y < h; y += dash * 2) { g.moveTo(-w / 2, y); g.lineTo(-w / 2, Math.min(h, y + dash)); g.moveTo(w / 2, y); g.lineTo(w / 2, Math.min(h, y + dash)); }
            g.stroke();
            text(n, L('STR_BALLISTA_SLOT'), 12, 0, h / 2, { color: '#f4fbe8', bold: true });
        });
    }

    /** Index of the empty Ballista slot under (x,y) in world space, or -1. */
    private slotAt(x: number, y: number): number {
        if (!this.ballistaOpen) return -1;
        const s = (this.bf.towerScale || 1) * (ConfigMgr.towerDef('ballista').baseScale || 1);
        const w = 64 * s, h = 128 * s * 0.8;
        return Placement.ballistaSlots().findIndex((slot, i) => Placement.ballistaSlotFree(this.rm.data.towers, i)
            && Math.abs(x - slot.x) <= w / 2 + 4 && y >= slot.y - 4 && y <= slot.y + h + 4);
    }

    /** Build a Ballista on a slot (confirm with its cost). */
    private buildBallista(i: number) {
        const rm = this.rm, def = ConfigMgr.towerDef('ballista');
        if (!rm.isPreparation) { toast(this.root, L('STR_NO_BUILD_IN_COMBAT')); return; }
        const lock = rm.towerBuildLock('ballista');
        if (lock) { toast(this.root, lock); return; }
        const slot = Placement.ballistaSlots()[i];
        const lv = def.levels[0];
        confirm(this.root, L('STR_BUILD_BALLISTA'), L('STR_BUILD_BALLISTA_ASK', { speed: lv.attackSpeed, pct: lv.maxHpPct, boss: lv.bossMaxHpPct }), () => {
            const err = rm.buildTower('ballista', slot.x, slot.y);
            toast(this.root, err || L('STR_BALLISTA_BUILT'), !err);
            if (!err) { G.main.playSfx('upgrade'); this.rebuildTowers(); }
        }, L('STR_BUILD'), L('STR_CANCEL'), { label: L('STR_COST'), cost: def.buildCost });
    }

    private towerUnit(uid: number): TowerUnit | null {
        for (const t of this.combat.towers) if (t.uid === uid) return t;
        return null;
    }

    private showMenu() {
        this.menuLayer.destroyAllChildren();
        for (const t of this.combat.towers) t.showRange(t.uid === this.selectedUid && !this.placing);
        const unit = this.towerUnit(this.selectedUid);
        if (!unit || this.placing) return;
        const uid = unit.uid;
        const prep = this.rm.isPreparation;
        const items = [
            { label: L('STR_UPGRADE'), icon: 'upgrade', color: COLORS.buttonOk, onClick: () => this.upgradeTower(uid), enabled: prep },
            { label: L('STR_MOVE'), icon: 'move', onClick: () => this.startPlacing(unit.save.id, uid), enabled: prep },
            { label: L('STR_TARGET'), icon: 'target', color: COLORS.button, onClick: () => { const m = this.rm.cycleTargetMode(uid); toast(this.root, L('STR_TARGET_MODE', { mode: L('STR_MODE_' + m.toUpperCase()) }), true); unit.target = null; } },
            { label: L('STR_INFO'), icon: 'info', onClick: () => this.towerInfoWindow(unit) },
            // 6-star heroes: deploy one in this tower (shown once the player has a 6-star hero).
            ...(this.rm.heroes.sixStarHeroes().length > 0 ? [{ label: L('STR_DEPLOY'), icon: 'recruit', color: COLORS.buttonAlt, onClick: () => openDeployPicker(this.root, 'tower', uid, () => this.rebuildTowers()) }] : []),
            { label: L('STR_DESTROY'), icon: 'destroy', color: COLORS.buttonDanger, onClick: () => this.destroyTower(uid), enabled: prep },
        ].filter(it => !((unit.isHalo || unit.isBallista) && it.label === 'Target') && !(unit.isBallista && it.label === 'Move'));   // the Halo Spire has no target; the Ballista keeps its slot
        // No level label: the tower art already shows its level.
        const below = unit.save.y > 170;
        arcMenu(this.menuLayer, unit.save.x, below ? unit.save.y + 6 : unit.cy + 30, items, below, TOWER_MENU_RADIUS);
    }

    private upgradeTower(uid: number) {
        const t = this.rm.tower(uid);
        if (!t) return;
        const def = ConfigMgr.towerDef(t.id);
        const block = this.rm.towerUpgradeBlock(t);
        if (block) { toast(this.root, block === L('STR_ERR_UPGRADE_BASE') ? L('STR_TOWER_LEVEL_LIMIT', { n: this.rm.baseLevel }) : block); return; }
        const cost = this.rm.towerUpgradeCost(t)!;
        const next = ConfigMgr.towerLevel(t.id, t.level + 1);
        const body = def.kind === 'halo'
            ? L('STR_UPGRADE_HALO_ASK', { lv: t.level + 1, hp: next.shieldHpPct + this.rm.buff('haloShield') + this.rm.buff('haloShieldHp'), def: next.shieldDefPct + this.rm.buff('haloShield'), n: next.buffTargets, mend: next.mendEvery })
            : def.kind === 'ballista'
                ? L('STR_UPGRADE_BALLISTA_ASK', { lv: t.level + 1, speed: next.attackSpeed })
                : L('STR_UPGRADE_TOWER_ASK', { lv: t.level + 1, dmg: next.damage, speed: next.attackSpeed, range: next.attackRange });
        confirm(this.root, L('STR_UPGRADE_X', { name: def.name }), body, () => {
            const err = this.rm.upgradeTower(uid);
            toast(this.root, err || L('STR_X_UPGRADED', { name: def.name }), !err);
            if (!err) { G.main.playSfx('upgrade'); this.rebuildTowers(); }
        }, L('STR_CONFIRM'), L('STR_CANCEL'), { label: L('STR_COST'), cost });
    }

    private destroyTower(uid: number) {
        const t = this.rm.tower(uid);
        if (!t) return;
        const def = ConfigMgr.towerDef(t.id);
        confirm(this.root, L('STR_DESTROY_X', { name: def.name }), L('STR_DESTROY_ASK'), () => {
            const err = this.rm.destroyTower(uid);
            if (err) toast(this.root, err);
            else this.rebuildTowers();
        }, L('STR_DESTROY'), L('STR_CANCEL'), { label: L('STR_REFUND'), cost: this.rm.refund(def.buildCost) });
    }

    /** Portrait picture, subtitle and common parts of the tower window (views/TowerInfoWindow.ts). */
    private towerInfoBase(unit: TowerUnit): TowerInfoData {
        const def = unit.def;
        const b = def.base, sp = unit.lv.sprite || {}, wp = sp.weapon;
        const frames = Assets.frames(b.path, b.cellW, b.cellH);
        // Picture: base (bottom) and the weapon at weaponY (its idle frame), like the tower on the field.
        const layers = [{ frame: frames[sp.baseFrame || 0] || frames[0] || null, x: 0, y: b.cellH / 2, w: b.cellW, h: b.cellH }];
        let pw = b.cellW, ph = b.cellH;
        if (wp) {
            const ws = unit.weaponScale, ww = wp.cellW * ws, wh = wp.cellH * ws;
            layers.push({ frame: Assets.range(wp.path, wp.cellW, wp.cellH, wp.idle)[0] || null, x: 0, y: sp.weaponY, w: ww, h: wh });
            pw = Math.max(pw, ww); ph = Math.max(ph, sp.weaponY + wh / 2);
        }
        const types: string[] = def.damageTypes || [];
        const sub = unit.isHalo ? 'SUPPORT' : unit.isBallista ? 'SIEGE' : types.length > 1 ? 'MIXED' : types[0] === 'magic' ? 'MAGIC' : 'PHYSIC';
        const tags: InfoTag[] = types.map(t => ({ text: L('STR_TI_TAG_' + t.toUpperCase()), color: t === 'magic' ? '#7a5bc2' : '#3f6fb0' }));
        return {
            title: def.name, level: unit.save.level, maxLevel: def.levels.length,
            picture: { w: pw, h: ph, layers },
            subtitle: L('STR_TI_SUB_' + sub), tags, description: def.description,
            stats: [], rows: [], cost: this.rm.towerUpgradeCost(unit.save),
        };
    }

    private towerInfoWindow(unit: TowerUnit) {
        if (unit.isHalo) { this.haloInfoWindow(unit); return; }
        if (unit.isBallista) { this.ballistaInfoWindow(unit); return; }
        const s = unit.stats();
        const def = unit.def;
        const r1 = (v: number) => Math.round(v * 100) / 100;
        const d = this.towerInfoBase(unit);
        d.tags.push(def.statusArea || !(s.explosion > 0) ? { text: L('STR_TI_TAG_SINGLE'), color: '#b0413e' } : { text: L('STR_TI_TAG_AREA'), color: '#c07a2a' });
        d.mode = L('STR_TI_MODE', { mode: L('STR_MODE_' + unit.save.targetMode.toUpperCase()) }) + '\n' + L('STR_TI_BASE_DMG_N', { n: unit.lv.damage });
        d.stats = [
            { icon: 'damage', name: L('STR_TI_DAMAGE'), value: String(Math.round(s.damage * 10) / 10) },
            { icon: 'speed', name: L('STR_TI_ASPD'), value: L('STR_TI_PER_S', { n: r1(s.attackSpeed) }) },
            { icon: 'range', name: L('STR_TI_RANGE'), value: L('STR_TI_PX', { n: Math.round(s.range) }) },
            { icon: 'explosion', name: L(def.explosionBuffable ? 'STR_TI_EXPLOSION' : 'STR_TI_EXPLOSION_FIXED'), value: L('STR_TI_PX', { n: Math.round(s.explosion) }) },
            { icon: 'crit', name: L('STR_TI_CRIT'), value: L('STR_TI_PCT', { n: r1(s.critRate) }) },
            { icon: 'critdmg', name: L('STR_TI_CRITDMG'), value: L('STR_TI_PCT', { n: r1(s.critDamage) }) },
        ];
        if (unit.halo.from) {
            const halo = ConfigMgr.towerDef('halo');
            d.bonus = { title: L('STR_TI_BONUS', { name: (halo ? halo.name : 'Halo Spire').toUpperCase() }), rows: [
                [L('STR_TI_BASE_DMG'), '+' + r1(unit.halo.damagePct) + '%'],
                [L('STR_TI_BASE_ASPD'), '+' + r1(unit.halo.attackSpeedPct) + '%'],
            ] };
        }
        // Special effects: unlocked and powered by the Tower Effects branch of the research tree.
        const fx = towerEffectInfos(unit.save.id, unit.save.level, id => unit.effectUnlocked(id));
        d.rows = fx.map(e => ({
            tag: L('STR_TAG_' + e.id.toUpperCase()), tagColor: EFFECT_TAG_COLORS[e.id], name: e.name, lines: e.lines, dim: e.locked,
            chance: e.locked ? L('STR_TI_LOCKED') : L('STR_TI_CHANCE', { n: e.chance }), chanceColor: e.locked ? '#ff8a80' : undefined,
        }));
        if (fx.length) d.note = flatDamageNote();
        towerInfoPopup(this.root, d);
    }

    /** Info window of a Ballista: shots, damage rule, targets. */
    private ballistaInfoWindow(unit: TowerUnit) {
        const lv = unit.lv, def = unit.def;
        const r1 = (v: number) => Math.round(v * 100) / 100;
        const d = this.towerInfoBase(unit);
        d.tags.push({ text: L('STR_TI_TAG_TRUE'), color: '#b0413e' }, { text: L('STR_TI_TAG_GLOBAL'), color: '#3f8f5b' });
        d.mode = L('STR_TI_BASE_ASPD_N', { n: lv.attackSpeed });
        d.stats = [
            { icon: 'speed', name: L('STR_TI_ASPD'), value: L('STR_TI_PER_S', { n: r1(unit.stats().attackSpeed) }) },
            { icon: 'range', name: L('STR_TI_RANGE'), value: L('STR_TI_GLOBAL') },
            { icon: 'damage', name: L('STR_TI_MAXHP_DMG'), value: L('STR_TI_MAXHP', { n: lv.maxHpPct }) },
            { icon: 'critdmg', name: L('STR_TI_BOSS_DMG'), value: L('STR_TI_MAXHP', { n: lv.bossMaxHpPct }) },
        ];
        d.rowsTitle = L('STR_TI_DETAILS');
        d.rows = [
            { tag: L('STR_TAG_TRUE'), tagColor: '#b0413e', name: L('STR_TI_ROW_DAMAGE'), lines: [L('STR_BALLISTA_DAMAGE', { pct: lv.maxHpPct, boss: lv.bossMaxHpPct })] },
            { tag: L('STR_TAG_TARGETS'), tagColor: '#7a5bc2', name: L('STR_TI_ROW_TARGETS'), lines: [L('STR_BALLISTA_TARGETS', { list: (def.targets || []).map((k: string) => L('STR_BALLISTA_KIND_' + k.toUpperCase())).join(L('STR_FIRST_THEN')) })] },
        ];
        if (d.cost) {
            const n = ConfigMgr.towerLevel(unit.save.id, unit.save.level + 1);
            d.rows.push({ tag: L('STR_TAG_NEXT'), tagColor: '#3f8f5b', name: L('STR_TI_ROW_NEXT'), lines: [L('STR_BALLISTA_NEXT', { n: n.attackSpeed })] });
        }
        towerInfoPopup(this.root, d);
    }

    /** Info window of a Halo Spire: what its halo does now and what the research adds. */
    /** Shield of a Halo Spire for its Info window: HP and defense from the wall, Warding Halo, state now. */
    private shieldLine(unit: TowerUnit): string {
        const rm = this.rm, pct = this.combat.shieldPct(unit);
        const hp = Math.floor(rm.wallMaxHp() * pct.hp / 100);
        const def = (t: 'physic' | 'magic') => Math.round(Math.min(90, rm.wallDef(t) * pct.def / 100));
        const sh = this.combat.shieldOf(unit);
        const ward = rm.buff('haloShield');
        return L('STR_SHIELD_LINE', { hp, hpPct: pct.hp, phy: def('physic'), mag: def('magic'), defPct: pct.def })
            + (sh ? L('STR_SHIELD_NOW', { hp: Math.ceil(sh.hp), max: sh.max }) : L('STR_SHIELD_PER_WAVE'))
            + (ward > 0 ? L('STR_SHIELD_WARD', { lv: ward / 10, n: ward }) : L('STR_SHIELD_WARD_NONE'))
            + (rm.buff('haloShieldHp') > 0 ? L('STR_SHIELD_AWAKENING', { n: rm.buff('haloShieldHp') }) : '');
    }

    private haloInfoWindow(unit: TowerUnit) {
        this.combat.assignHalos();
        const rm = this.rm, lv = unit.lv, s = unit.stats();
        const r1 = (v: number) => Math.round(v * 100) / 100;
        const aura = rm.buff('haloAura'), a = unit.def.aura || {};
        const buffed = this.combat.towers.filter(t => t.halo.from === unit.uid).length;
        const pct = this.combat.shieldPct(unit);
        const d = this.towerInfoBase(unit);
        d.tags.push({ text: L('STR_TI_TAG_SHIELD'), color: '#3f6fb0' }, { text: L('STR_TI_TAG_NO_DAMAGE'), color: '#6b6680' });
        d.stats = [
            { icon: 'speed', name: L('STR_TI_ACTIVATIONS'), value: L('STR_TI_PER_S', { n: r1(s.attackSpeed) }) },
            { icon: 'range', name: L('STR_TI_RADIUS'), value: L('STR_TI_PX', { n: Math.round(s.range) }) },
            { icon: 'aura', name: L('STR_TI_BUFFED'), value: buffed + ' / ' + lv.buffTargets, color: aura > 0 ? undefined : '#a8a2b8' },
            { icon: 'shield', name: L('STR_TI_SHIELD_HP'), value: L('STR_TI_PCT', { n: pct.hp }) },
            { icon: 'shield', name: L('STR_TI_SHIELD_DEF'), value: L('STR_TI_PCT', { n: pct.def }) },
            { icon: 'heal', name: L('STR_TI_MEND'), value: '+' + lv.mendPct + '%', color: rm.buff('haloMend') > 0 ? '#7bd66a' : '#a8a2b8' },
        ];
        d.rowsTitle = L('STR_TI_DETAILS');
        d.rows = [
            { tag: L('STR_TAG_SHIELD'), tagColor: '#3f6fb0', name: L('STR_TI_ROW_SHIELD'), lines: [this.shieldLine(unit)] },
            { tag: L('STR_TAG_AURA'), tagColor: '#c08a1e', name: L('STR_TI_ROW_AURA'), dim: aura <= 0, lines: [aura > 0
                ? L('STR_HALO_AURA', { lv: aura, n: lv.buffTargets, dmg: r1((a.damagePctPerLevel || 0) * aura), aspd: r1((a.attackSpeedPctPerLevel || 0) * aura), now: buffed })
                : L('STR_HALO_AURA_NONE', { n: lv.buffTargets })] },
            { tag: L('STR_TAG_MEND'), tagColor: '#3f8f5b', name: L('STR_TI_ROW_MEND'), dim: rm.buff('haloMend') <= 0, lines: [rm.buff('haloMend') > 0
                ? L('STR_HALO_MEND', { every: lv.mendEvery, sec: r1(lv.mendEvery / s.attackSpeed), aps: r1(s.attackSpeed), pct: lv.mendPct, count: unit.haloCount % lv.mendEvery, after: lv.mendAfterWavePct || 0 })
                : L('STR_HALO_MEND_NONE', { every: lv.mendEvery, sec: r1(lv.mendEvery / s.attackSpeed), aps: r1(s.attackSpeed), pct: lv.mendPct, after: lv.mendAfterWavePct || 0 })] },
        ];
        if (d.cost) {
            const n = ConfigMgr.towerLevel(unit.save.id, unit.save.level + 1);
            d.rows.push({ tag: L('STR_TAG_NEXT'), tagColor: '#3f8f5b', name: L('STR_TI_ROW_NEXT'), lines: [L('STR_HALO_NEXT', { aps: n.attackSpeed, hp: n.shieldHpPct + rm.buff('haloShield') + rm.buff('haloShieldHp'), def: n.shieldDefPct + rm.buff('haloShield'), n: n.buffTargets, mend: n.mendEvery, pct: n.mendPct })] });
        }
        towerInfoPopup(this.root, d);
    }

    /** Build popup (PopupTemplate): one row (prefabs/items/BuildRow) per tower of tower.json. */
    /** Guide: 'towerBuild' opens the Build Tower menu (preparation only). */
    guideFocus(what: string) {
        if (what === 'towerBuild' && this.rm.isPreparation) this.openTowerBuildMenu();
    }

    private openTowerBuildMenu() {
        const rm = this.rm;
        const defs: any[] = ConfigMgr.tower.towers;
        const h = 150 + defs.length * 70;
        const v = openPopup(this.root, { title: L('STR_BUILD_TOWER_TITLE', { n: rm.towerCount, max: rm.towerLimit }), width: 540, height: h, buttons: [{ text: L('STR_CLOSE'), width: 140 }] });
        const top = h / 2 - 62;
        const full = rm.towerCount >= rm.towerLimit;
        defs.forEach((def, i) => {
            const r = PrefabUi.view('items/BuildRow', v.content, BuildRowView);
            r.node.setPosition(0, top - 30 - i * 70, 0);
            // Icon: the level 1 base of the tower (64 x 128), kept in proportion.
            const frames = Assets.frames(def.base.path, def.base.cellW, def.base.cellH);
            if (frames.length > 0) {
                r.icon!.spriteFrame = frames[0];
                r.icon!.node.getComponent(UITransform)!.setContentSize(28, 56);
            }
            const lock = rm.towerBuildLock(def.id);
            const ballista = def.kind === 'ballista';
            // The Ballista goes on a free slot behind the defense area (no tower slot).
            const slot = ballista ? Placement.ballistaSlots().findIndex((_s, k) => Placement.ballistaSlotFree(rm.data.towers, k)) : -1;
            r.title!.string = lock ? `${def.name}  -  ${lock}` : ballista ? `${def.name}  -  ${slot >= 0 ? L('STR_BALLISTA_ON_SLOT') : L('STR_BALLISTA_SLOTS_USED')}` : def.name;
            costRow(r.cost, def.buildCost, 0, 0, { size: 18, fontSize: 13 });
            const btn = slotButton(r.buildButton, L('STR_BUILD'), { color: COLORS.buttonOk, fontSize: 16, onClick: () => {
                v.close(); this.selectedUid = 0;
                if (ballista) this.buildBallista(slot); else this.startPlacing(def.id, 0);
            } });
            if (lock) btn.setText(L('STR_LOCKED'));
            btn.setEnabled(!lock && (ballista ? slot >= 0 : !full) && rm.canAfford(def.buildCost));
        });
    }

    // ------------------------------------------------------------------ placement
    private startPlacing(id: string, uid: number) {
        if (!this.rm.isPreparation) return;
        if (!uid) {
            if (this.rm.towerCount >= this.rm.towerLimit) { toast(this.root, L('STR_TOWER_LIMIT', { n: this.rm.towerLimit })); return; }
            const lock = this.rm.towerBuildLock(id);
            if (lock) { toast(this.root, lock); return; }
            if (!this.rm.canAfford(ConfigMgr.towerDef(id).buildCost)) { toast(this.root, L('STR_NOT_ENOUGH')); return; }
        }
        this.placing = { id, uid };
        this.buildBar.active = false;
        this.cancelBtn.setVisible(true);
        this.modeBtn.refresh();
        this.showGrid(this.modeBtn.grid);
        this.setCamera(0);
        this.showMenu();
        toast(this.root, L('STR_PLACE_HINT'), true);
    }

    private stopPlacing() {
        this.placing = null;
        this.ghost.active = false;
        this.showGrid(false);
        this.cancelBtn.setVisible(false);
        this.refreshHud();
        this.showMenu();
    }

    /** Grid placement: the pointer snaps to the nearest grid point of the defense area. */
    private snap(x: number, y: number): { x: number; y: number } {
        this.lastHover = { x, y };
        return this.modeBtn && this.modeBtn.grid ? Placement.snapTower(x, y) : { x, y };
    }

    /**
     * Tower grid while placing in grid mode, drawn each time it is shown: the borders of the 6 x 6 cells (a dark line
     * under a light one, so they show on the grass) and a dot where the foot of a tower goes (middle of the cell,
     * near its bottom).
     */
    private showGrid(on: boolean) {
        this.gridNode.active = on;
        if (!on) return;
        const g = this.gridNode.getComponent(Graphics)!;
        const pts = Placement.towerGridPoints(), lines = Placement.towerGridLines();
        g.clear();
        for (const [w, col, a] of [[3, '#1f3d14', 110], [1.5, '#ffffff', 170]] as Array<[number, string, number]>) {
            g.lineWidth = w;
            g.strokeColor = hex(col, a);
            for (const l of lines) { g.moveTo(l[0], l[1]); g.lineTo(l[2], l[3]); }
            g.stroke();
        }
        g.fillColor = hex('#ffffff', 210);
        for (const p of pts) g.circle(p.x, p.y, 3);
        g.fill();
    }

    /**
     * Ghost of the tower being placed: its own picture (base + weapon, like on the field), see-through, tinted red
     * where it cannot stand; under it the foot mark (the cell in grid mode) and the attack range.
     */
    private ghostTower: { key: string; body: Node; sprites: Array<{ sp: any }> } | null = null;

    private makeGhostTower(id: string, level: number) {
        const key = id + ':' + level;
        if (this.ghostTower && this.ghostTower.key === key) return;
        if (this.ghostTower) this.ghostTower.body.destroy();
        const def = ConfigMgr.towerDef(id), sp = ConfigMgr.towerLevel(id, level).sprite;
        const scale = (this.bf.towerScale || 1) * (def.baseScale || 1);
        const body = mk('GhostTower', this.ghost);
        body.setScale(scale, scale, 1);
        const sprites: Array<{ sp: any }> = [];
        const base = Assets.frames(def.base.path, def.base.cellW, def.base.cellH);
        sprites.push({ sp: sprite(body, base[sp.baseFrame || 0] || base[0] || null, def.base.cellW, def.base.cellH, 0, 0, 0.5, 0) });
        const w = sp.weapon;
        if (w) {
            const ws = sprite(body, Assets.range(w.path, w.cellW, w.cellH, w.idle)[0] || null, w.cellW, w.cellH, 0, sp.weaponY);
            const k = (def.weaponScale || 1) / (def.baseScale || 1);
            ws.node.setScale(k, k, 1);
            sprites.push({ sp: ws });
        }
        this.ghostTower = { key, body, sprites };
        // Foot mark above the picture: the middle of the tower's bottom edge (where the grid dot is).
        let foot = this.ghost.getChildByName('GhostFoot');
        if (!foot) { foot = mk('GhostFoot', this.ghost); foot.addComponent(Graphics); }
        foot.setSiblingIndex(this.ghost.children.length - 1);
    }

    private drawGhost(x: number, y: number) {
        if (!this.placing) return;
        ({ x, y } = this.snap(x, y));
        const ok = this.rm.canPlaceTower(x, y, this.placing.uid);
        const level = this.placing.uid ? this.rm.tower(this.placing.uid)!.level : 1;
        const lv = ConfigMgr.towerLevel(this.placing.id, level);
        const g = this.ghostG;
        this.ghost.active = true;
        this.ghost.setPosition(x, y, 0);
        this.makeGhostTower(this.placing.id, level);
        for (const t of this.ghostTower!.sprites) t.sp.color = ok ? hex('#ffffff', 200) : hex('#ff5a5a', 200);
        g.clear();
        const color = ok ? '#58d26a' : '#e05252';
        if (this.modeBtn && this.modeBtn.grid) {
            // The cell the tower snaps to.
            const gr = Placement.towerGrid();
            g.fillColor = hex(color, 70);
            g.rect(-gr.cell / 2, -gr.footY, gr.cell, gr.cell);
            g.fill();
            g.lineWidth = 2;
            g.strokeColor = hex(color, 220);
            g.rect(-gr.cell / 2, -gr.footY, gr.cell, gr.cell);
            g.stroke();
        }
        // Foot of the tower (drawn above the picture).
        const fg = this.ghost.getChildByName('GhostFoot')!.getComponent(Graphics)!;
        fg.clear();
        fg.fillColor = hex('#11101a', 200);
        fg.circle(0, 0, 5.5);
        fg.fill();
        fg.fillColor = hex(ok ? '#8ff07e' : '#ff6b6b');
        fg.circle(0, 0, 3.5);
        fg.fill();
        const s = (this.bf.towerScale || 1) * (ConfigMgr.towerDef(this.placing.id).baseScale || 1);
        g.lineWidth = 2;
        g.strokeColor = hex('#ffffff', 140);
        g.circle(0, lv.sprite.weaponY * s, lv.attackRange);
        g.stroke();
    }

    private tryPlace(x: number, y: number) {
        const p = this.placing!;
        ({ x, y } = this.snap(x, y));
        const err = p.uid ? this.rm.moveTower(p.uid, x, y) : this.rm.buildTower(p.id, x, y);
        if (err) { toast(this.root, err); this.drawGhost(x, y); return; }
        G.main.playSfx(p.uid ? 'click' : 'upgrade');
        this.stopPlacing();
        this.rebuildTowers();
    }

    // ------------------------------------------------------------------ input
    private setCamera(x: number) {
        const max = Math.max(0, this.bf.worldWidth - G.main.W);
        this.camX = Math.max(0, Math.min(max, x));
        this.world.setPosition(-G.main.W / 2 - this.camX, -G.main.H / 2, 0);
    }

    private onDrag(e: EventTouch) {
        const d = e.getUIDelta();
        this.dragDist += Math.abs(d.x) + Math.abs(d.y);
        if (this.placing) { this.onHover(e.getUILocation().x, e.getUILocation().y); return; }
        this.setCamera(this.camX - d.x);
        if (this.skillAiming) this.onHover(e.getUILocation().x, e.getUILocation().y);
    }

    private onHover(uiX: number, uiY: number) {
        if (this.skillAiming) { toLocal(this.world, uiX, uiY, this.tmp); this.drawSkillZone(this.tmp.x, this.tmp.y); return; }
        if (!this.placing) return;
        toLocal(this.world, uiX, uiY, this.tmp);
        this.drawGhost(this.tmp.x, this.tmp.y);
    }

    private onTap(uiX: number, uiY: number) {
        toLocal(this.world, uiX, uiY, this.tmp);
        const x = this.tmp.x, y = this.tmp.y;
        if (this.skillAiming) { this.castAimed(x, y); return; }
        if (this.placing) { this.tryPlace(x, y); return; }
        if (this.focusMode && this.combat.active) { this.setFocus(x, y); return; }
        // An empty Ballista slot (Preparation): build one there.
        const slot = this.rm.isPreparation ? this.slotAt(x, y) : -1;
        if (slot >= 0) { this.selectedUid = 0; this.showMenu(); this.buildBallista(slot); return; }
        let picked = 0;
        // Towers lower on the screen are in front, so test them first.
        const units = this.combat.towers.slice().sort((a, b) => a.save.y - b.save.y);
        for (const t of units) if (t.contains(x, y)) { picked = t.uid; break; }
        this.selectedUid = picked;
        this.showMenu();
    }

    // ------------------------------------------------------------------ HUD
    private refreshHud() {
        const rm = this.rm;
        const prep = rm.isPreparation;
        const max = rm.wallMaxHp();
        this.wallBar.set(rm.data.wallHp / max, rm.data.wallHp / max < 0.35 ? '#e05252' : '#6ad66a');
        this.wallLabel.string = L('STR_WALL_LABEL', { hp: Math.ceil(rm.data.wallHp), max, phy: rm.wallDef('physic'), mag: rm.wallDef('magic') });
        this.repairBtn.setVisible(prep && rm.data.wallHp < max);
        if (this.repairBtn.node.active) this.repairBtn.setEnabled(rm.canAfford(rm.wallRepairCost()));
        this.enterBtn.setVisible(prep && !this.placing);
        this.startBtn.setVisible(prep && !this.placing);
        this.startBtn.setText(L('STR_START_WAVE', { n: rm.data.currentWave }));
        const showBuild = prep && !this.placing;
        this.buildBar.active = showBuild;
        if (this.buildBtn) this.buildBtn.setEnabled(rm.towerCount < rm.towerLimit);
        if (this.buildCount) {
            this.buildCount.destroyAllChildren();
            text(this.buildCount, L('STR_TOWER_COUNT', { n: rm.towerCount, max: rm.towerLimit }), 12, 0, 0, { bold: true });
        }
        this.topBar.refresh();
        if (prep) this.waveInfo.string = L('STR_NEXT_WAVE', { text: WaveMgr.summary(rm.data.currentWave) });
    }

    private repairWall() {
        const cost = this.rm.wallRepairCost();
        confirm(this.root, L('STR_REPAIR_WALL'), L('STR_REPAIR_ASK'), () => {
            const err = this.rm.repairWall();
            toast(this.root, err || L('STR_WALL_REPAIRED'), !err);
            if (!err) G.main.playSfx('upgrade');
        }, L('STR_CONFIRM'), L('STR_CANCEL'), { label: L('STR_COST'), cost });
    }

    private cycleSpeed() {
        const i = SPEEDS.indexOf(this.speed);
        this.speed = SPEEDS[(i + 1) % SPEEDS.length];
        this.speedBtn.setText('x' + this.speed);
    }

    // ------------------------------------------------------------------ waves
    // ------------------------------------------------------------------ skill test (temporary)
    private get testSkillDef(): any {
        const list = SkillManager.list;
        return list.length > 0 ? list[this.skillIndex % list.length] : null;
    }

    /** Casts the next skill; a targeted one waits for a tap on the battlefield (tap the button again to cancel). */
    private testSkill() {
        const def = this.testSkillDef;
        if (!def || !this.combat.active) return;
        if (this.skillAiming) { this.stopAiming(); return; }
        if (def.target === 'area') {
            this.skillAiming = def;
            this.refreshSkillButton();
            return;
        }
        this.combat.skills.cast(def);
        this.skillIndex++;
        this.refreshSkillButton();
    }

    private castAimed(x: number, y: number) {
        const def = this.skillAiming;
        const bf = this.bf;
        if (this.heroAim) { this.castHeroSkill(this.heroAim, def, x, y); return; }
        // Only on the enemy path (right of the wall); the zone center stays inside the lane.
        if (x < this.combat.wallRightX + 10) { toast(this.root, L('STR_CHOOSE_PATH'), false); return; }
        const cy = Math.max(bf.enemyLaneY[0], Math.min(bf.enemyLaneY[1], y));
        this.combat.skills.cast(def, x, cy);
        this.skillIndex++;
        this.stopAiming();
    }

    private stopAiming() {
        this.skillAiming = null;
        this.heroAim = '';
        if (!this.placing) { this.ghostG.clear(); this.ghost.active = false; }
        this.refreshSkillButton();
    }

    /** Preview of the zone of the skill being aimed. */
    private drawSkillZone(x: number, y: number) {
        const r = SkillManager.areaDiameter(this.skillAiming) / 2;
        this.ghost.active = true;
        const g = this.ghostG;
        g.clear();
        g.fillColor = hex('#ffe9a8', 40);
        g.circle(x, Math.max(this.bf.enemyLaneY[0], Math.min(this.bf.enemyLaneY[1], y)), r);
        g.fill();
        g.lineWidth = 2;
        g.strokeColor = hex('#ffe9a8', 220);
        g.circle(x, Math.max(this.bf.enemyLaneY[0], Math.min(this.bf.enemyLaneY[1], y)), r);
        g.stroke();
    }

    private refreshSkillButton() {
        const show = this.combat.active && !this.finished;
        this.skillBtn.setVisible(show);
        this.skillSkipBtn.setVisible(show);
        this.skillBackBtn.setVisible(show);
        if (!show) return;
        const def = this.testSkillDef;
        const n = SkillManager.list.length;
        if (!def) { this.skillBtn.setText(L('STR_NO_SKILLS')); return; }
        if (this.heroAim) { this.skillBtn.setText(L('STR_N_SKILLS', { n })); return; }
        const i = (this.skillIndex % n) + 1;
        this.skillBtn.setText(this.skillAiming ? L('STR_TAP_FIELD_X', { name: def.name }) : `${i}/${n} ${def.name}`);
    }

    // ------------------------------------------------------------------ hero skill cards (battle)
    /**
     * During a wave the build buttons are replaced by small cards of the heroes that learned an active
     * skill. Tap a card: it lights up and its skill is described on the right. Drag it up out of the
     * card bar: a skill without target is cast when the card is released; for an area skill the card
     * goes back to its place at once and the player taps the enemy path to choose where it lands
     * (tap the card again to cancel).
     */
    private showHeroCards() {
        this.hideHeroCards();
        const bar = this.view.heroSkillBar!;
        const list = this.rm.skills.castable();
        bar.active = list.length > 0;
        const row = this.cardBar(bar);
        const viewW = PrefabUi.size(this.cardView!).width;
        const total = list.length * CARD_STEP;
        // Centred when the cards fit, else from the left edge (drag sideways to see the others).
        const left = total <= viewW ? -total / 2 : -viewW / 2;
        this.cardScroll = 0;
        this.cardScrollMax = Math.max(0, total - viewW + 8);
        row.setPosition(0, 0, 0);
        list.forEach((c, i) => {
            const v = PrefabUi.view('items/SkillCard', row, SkillCardView);
            const x = left + CARD_STEP * (i + 0.5), y = 0;
            v.node.setPosition(x, y, 0);
            const hero = ConfigMgr.heroDef(c.heroId);
            if (v.placeholder) v.placeholder.string = hero.name.split(' ')[0];
            const a = PrefabUi.size(v.art!);
            const art = new CardArt(v.art!, hero, a.width + 4, a.height + 4);
            art.stars = this.rm.heroes.stars(c.heroId);     // promoted heroes get the frame of their new stars
            art.setWanted(true);
            const card: HeroCard = { heroId: c.heroId, skillId: c.skillId, v, art, x, y, marquee: 0, t: 0 };
            this.setCardName(card, skillName(c.skillId));
            this.heroCards.push(card);
            this.bindCard(card);
        });
        this.refreshHeroCards();
    }

    /** Centres and narrows the card bar once, and makes its masked window + scrolling row. */
    private cardBar(bar: Node): Node {
        if (this.cardRow && isValid(this.cardRow)) { this.cardRow.destroyAllChildren(); return this.cardRow; }
        const size = PrefabUi.size(bar);
        const w = Math.round(size.width * CARD_BAR_WIDTH);
        PrefabUi.setSize(bar, w, size.height);
        bar.setPosition(0, bar.position.y, 0);
        this.cardView = mk('CardView', bar, 0, 0, w, size.height + 40);
        this.cardView.addComponent(Mask);
        this.cardRow = mk('CardRow', this.cardView, 0, 0);
        // Dragging sideways between the cards scrolls the row too.
        this.cardView.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => this.scrollCards(e.getUIDelta().x), this);
        return this.cardRow;
    }

    private scrollCards(dx: number) {
        if (this.cardScrollMax <= 0 || !this.cardRow) return;
        this.cardScroll = Math.max(0, Math.min(this.cardScrollMax, this.cardScroll - dx));
        this.cardRow.setPosition(-this.cardScroll, 0, 0);
    }

    /** One line; a name longer than its window slides back and forth (see update). */
    private setCardName(card: HeroCard, name: string) {
        const l = card.v.skillName!, mask = card.v.nameMask;
        l.string = name;
        l.node.setPosition(0, 0, 0);
        card.marquee = 0;
        if (!mask) return;
        if (!mask.getComponent(Mask)) mask.addComponent(Mask);
        const r = l as any;
        if (typeof r.updateRenderData === 'function') r.updateRenderData(true);
        const over = PrefabUi.size(l.node).width - PrefabUi.size(mask).width;
        if (over > 2) card.marquee = over / 2 + 3;
    }

    private hideHeroCards() {
        for (const c of this.heroCards) { c.art.free(); c.v.node.destroy(); }
        this.heroCards.length = 0;
        this.selectedHero = '';
        if (this.heroAim) this.stopAiming();
        if (this.view.heroSkillBar) this.view.heroSkillBar.active = false;
        if (this.view.skillInfo) this.view.skillInfo.active = false;
    }

    private refreshHeroCards() {
        const sk = this.rm.skills;
        for (const c of this.heroCards) {
            const ready = sk.isReady(c.heroId), uses = sk.usesLeft(c.heroId);
            c.v.shade!.active = !ready || uses <= 0;
            c.v.status!.string = !ready ? L('STR_READY_ON', { n: sk.readyWave(c.heroId) }) : uses > 1 ? `x${uses}` : '';
            c.v.glow!.active = c.heroId === this.selectedHero || c.heroId === this.heroAim;
        }
    }

    private selectHeroCard(heroId: string) {
        this.selectedHero = heroId;
        const c = this.heroCards.find(x => x.heroId === heroId);
        const v = this.view;
        if (c && v.skillInfo) {
            const hero = ConfigMgr.heroDef(heroId), sk = this.rm.skills;
            v.skillInfo.active = true;
            v.skillInfoTitle!.string = skillName(c.skillId);
            v.skillInfoType!.string = L('STR_ACTIVE_SKILL_OF', { name: hero.name });
            const area = (ConfigMgr.skillDef(c.skillId) || {}).target === 'area';
            const when = !sk.isReady(heroId) ? L('STR_READY_AGAIN', { n: sk.readyWave(heroId) })
                : this.heroAim === heroId ? L('STR_CAST_TAP')
                : area ? L('STR_CAST_DRAG_AREA') : L('STR_CAST_DRAG');
            v.skillInfoText!.string = `${skillDescription(c.skillId)}\n\n${when}`;
        }
        this.refreshHeroCards();
    }

    private deselectHeroCard() {
        this.selectedHero = '';
        if (this.view.skillInfo) this.view.skillInfo.active = false;
        this.refreshHeroCards();
    }

    private touchOutsideCards(e: EventTouch) {
        if (!this.selectedHero || this.heroAim) return;   // while aiming, the tap on the field casts the skill
        for (let n: Node | null = e.target as Node; n; n = n.parent) if (this.heroCards.some(c => c.v.node === n)) return;
        this.deselectHeroCard();
    }

    /**
     * Touches of a card: a tap selects it (its skill is described on the right; tap again to hide it); a drag
     * sideways scrolls the card row; a drag up lifts the card out of the bar (it is moved above the bar's mask
     * and the description hides): released high enough, a skill without target is cast; an area skill goes back
     * at once and waits for a tap on the enemy path.
     */
    private bindCard(card: HeroCard) {
        const n = card.v.node;
        let startX = 0, startY = 0, mode: '' | 'scroll' | 'lift' = '', lifted = false, done = false, wasSelected = false;
        let liftX = 0, liftY = 0;
        const canCast = () => this.combat.active && !this.finished && this.rm.skills.usesLeft(card.heroId) > 0;
        const back = () => {
            if (n.parent !== this.cardRow && this.cardRow) n.parent = this.cardRow;
            n.setPosition(card.x, card.y, 0);
            n.setScale(1, 1, 1);
        };
        n.on(Node.EventType.TOUCH_START, (e: EventTouch) => {
            e.propagationStopped = true;
            const p = e.getUILocation();
            startX = p.x; startY = p.y;
            mode = ''; lifted = false; done = false;
            // Tapping the card being aimed cancels the aim and hides the description.
            if (this.heroAim === card.heroId) { this.stopAiming(); this.deselectHeroCard(); done = true; return; }
            // Tapping the selected card again hides its description (on release, if it was not dragged out).
            wasSelected = this.selectedHero === card.heroId;
            this.selectHeroCard(card.heroId);
        }, this);
        n.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
            e.propagationStopped = true;
            if (done) return;
            const p = e.getUILocation();
            const dx = p.x - startX, dy = p.y - startY;
            if (mode === '') {
                if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) mode = 'scroll';
                else if (dy > 8 && canCast()) {
                    mode = 'lift';
                    // Above the bar's mask while it is dragged.
                    const at = this.posInRoot(n);
                    n.parent = this.root;
                    liftX = at.x; liftY = at.y;
                    this.hideSkillInfo();
                } else return;
            }
            if (mode === 'scroll') { this.scrollCards(e.getUIDelta().x); return; }
            // The card follows the finger; past its own height it is "out of the bar".
            n.setPosition(liftX + dx, liftY + Math.max(0, dy), 0);
            lifted = dy > 110;
            n.setScale(lifted ? 1.12 : 1, lifted ? 1.12 : 1, 1);
            const def = ConfigMgr.skillDef(card.skillId);
            if (lifted && def && def.target === 'area') {
                // Area skill: the card goes back at once, the player now picks the spot with a tap.
                done = true;
                back();
                this.startHeroAim(card.heroId, def);
            }
        }, this);
        const release = (e: EventTouch) => {
            e.propagationStopped = true;
            back();
            if (done) return;
            if (mode === 'scroll') return;
            if (!lifted && wasSelected && mode === '') { this.deselectHeroCard(); return; }
            const def = ConfigMgr.skillDef(card.skillId);
            if (!lifted || !canCast() || !def) { if (mode === 'lift') this.deselectHeroCard(); return; }
            lifted = false;
            this.castHeroSkill(card.heroId, def, 0, 0);
        };
        n.on(Node.EventType.TOUCH_END, release, this);
        n.on(Node.EventType.TOUCH_CANCEL, release, this);
    }

    /** Position of a node in the screen root's space (sum of the local positions and scales up the parents). */
    private posInRoot(n: Node): { x: number; y: number } {
        let x = n.position.x, y = n.position.y;
        for (let p = n.parent; p && p !== this.root; p = p.parent) {
            x = p.position.x + (p.scale.x || 1) * x;
            y = p.position.y + (p.scale.y || 1) * y;
        }
        return { x, y };
    }

    /** Hides the skill description (the selected card keeps its light). */
    private hideSkillInfo() {
        if (this.view.skillInfo) this.view.skillInfo.active = false;
    }

    /** An area hero skill waits for a tap on the enemy path. */
    private startHeroAim(heroId: string, def: any) {
        this.skillAiming = def;
        this.heroAim = heroId;
        this.ghostG.clear();
        this.ghost.active = false;
        // The card stays lit; its description stays hidden while the player aims.
        this.selectedHero = heroId;
        this.hideSkillInfo();
        this.refreshHeroCards();
        this.refreshSkillButton();
        toast(this.root, L('STR_CAST_TAP_X', { name: def.name }), true);
    }

    /** Cast a hero skill (area skills: at battlefield point wx, wy). */
    castHeroSkill(heroId: string, def: any, wx: number, wy: number) {
        let x = 0, y = 0;
        if (def.target === 'area') {
            if (wx < this.combat.wallRightX + 10) { toast(this.root, L('STR_CHOOSE_PATH'), false); return; }
            x = wx;
            y = Math.max(this.bf.enemyLaneY[0], Math.min(this.bf.enemyLaneY[1], wy));
        }
        if (this.rm.skills.usesLeft(heroId) <= 0) { this.stopAiming(); return; }
        this.combat.skills.cast(def, x, y);
        this.rm.skills.use(heroId);
        if (this.heroAim) this.stopAiming();
        toast(this.root, `${ConfigMgr.heroDef(heroId).name}: ${def.name}!`, true);
        // The card was dragged up (or the area was tapped): the description stays closed.
        this.deselectHeroCard();
    }

    private startWave() {
        if (!this.rm.isPreparation || this.placing) return;
        if (this.rm.towerCount === 0) {
            confirm(this.root, L('STR_NO_TOWERS'), L('STR_NO_TOWERS_ASK'), () => this.beginCombat());
            return;
        }
        this.beginCombat();
    }

    private beginCombat() {
        this.selectedUid = 0;
        this.rm.beginCombat();
        this.combat.startWave(this.rm.data.currentWave);
        this.showMenu();
        this.refreshSkillButton();
        this.showHeroCards();
        this.focusMode = false;
        this.refreshFocus();
        toast(this.root, this.combat.plan!.name, true);
        Tutorial.show('combat', this.tutorialTargets);
        G.main.playSfx('wave_start');
        // Boss waves have their own music until the wave is over.
        if (WaveMgr.defense(this.rm.data.currentWave).hasBoss) G.main.playMusic('bgm_boss');
    }

    onWallChanged() { this.refreshHud(); }

    onWaveCleared(wave: number, goldFromKills: number) {
        this.skillAiming = null;
        this.heroAim = '';
        this.refreshSkillButton();
        this.hideHeroCards();
        this.refreshFocus();
        const gained = this.rm.completeWave(wave);
        G.main.autoSave();
        G.main.playSfx('win');
        G.main.playMusic('bgm_battle');
        this.showMenu();
        // Rewards and the statistics of the wave (damage per tower, hit rate, effects).
        const rewards: Array<{ label: string; cost: Cost }> = [{ label: L('STR_GOLD_KILLS'), cost: { gold: goldFromKills } }];
        if (this.combat.coresFromKills > 0) rewards.push({ label: L('STR_CORES_BOSSES'), cost: { core: this.combat.coresFromKills } });
        if (this.combat.crystalsFromKills > 0) rewards.push({ label: L('STR_CRYSTALS_GIFT'), cost: { crystal: this.combat.crystalsFromKills } });
        if (this.combat.soulsFromKills > 0) rewards.push({ label: L('STR_SOULS_BOSSES'), cost: { soul: this.combat.soulsFromKills } });
        const gems = Object.keys(this.combat.gemsFromKills).reduce((n, k) => n + this.combat.gemsFromKills[k], 0);
        if (gems > 0) rewards.push({ label: L('STR_GEMS_DROPPED'), cost: { gem: gems } as any });
        waveStatsWindow(this.root, L('STR_WAVE_CLEARED', { n: wave }), rewards, Object.keys(gained).length > 0 ? gained : null, this.combat.stats);
        // Golden Age (production set 5/5): which buildings paid more this time (above the summary).
        if (this.rm.goldenAge.length) {
            const names = this.rm.goldenAge.map(id => { const d = ConfigMgr.buildingDef(id); return d ? d.name : id; }).join(', ');
            toast(this.root, L('STR_SET_GOLDEN_AGE', { names }));
        }
    }

    onGameOver(wave: number) {
        this.finished = true;
        this.skillAiming = null;
        this.heroAim = '';
        this.refreshSkillButton();
        this.hideHeroCards();
        this.refreshFocus();
        G.main.playSfx('lose');
        message(this.root, L('STR_GAME_OVER'), L('STR_GAME_OVER_TEXT', { n: wave, best: this.rm.data.highestWave }), () => G.main.goto('menu'), 440, 260);
    }

    /** Called by Main when the window is resized during a battle. */
    onResize() {
        PrefabUi.align(this.root);   // HUD widgets follow the new screen size
        this.ground.draw(G.main.H);
        this.world.getComponent(UITransform)!.setContentSize(this.bf.worldWidth, G.main.H);
        this.topBar.layout();
        this.defTab.setTopLeft(-G.main.W / 2 + 6, G.main.H / 2 - 76);
        this.setCamera(this.camX);
    }

    update(dt: number) {
        if (this.finished) return;
        const frame = Math.min(dt, 0.05);
        // Higher game speeds run several steps per frame so fast projectiles stay accurate.
        // x2 / x3: one step per speed level. x5 / x10: steps of up to MAX_STEP, so x10 costs
        // about 5 steps per frame at 60 fps instead of 10 (never more than 10).
        let steps = this.speed, step = frame;
        if (this.speed > 3) {
            const total = frame * this.speed;
            steps = Math.min(10, Math.ceil(total / MAX_STEP - 1e-6));
            step = total / steps;
        }
        for (let i = 0; i < steps; i++) {
            this.combat.update(step);
            if (this.finished) break;
        }
        // Shield animations follow the real time, not the game speed (no fast flicker at x2..x10).
        this.combat.updateShieldVisuals(frame);
        if (this.combat.active) this.waveInfo.string = L('STR_ENEMIES_LEFT', { n: this.combat.enemiesLeft });
        if (this.focusMark.active) {
            // The aiming circle breathes a little (real time, not the game speed).
            this.focusPulse += dt;
            const s = 1 + 0.06 * Math.sin(this.focusPulse * 5);
            this.focusMark.setScale(s, s, 1);
        }
        for (const c of this.heroCards) {
            c.art.update(dt);
            if (c.marquee > 0) {
                // Slides from one end of the name to the other (about 25 px/s), pausing a little at each end.
                c.t += dt;
                const period = Math.max(3, c.marquee * 4 / 25 + 2);
                const k = Math.max(-1, Math.min(1, 1.25 * Math.cos(c.t * Math.PI * 2 / period)));
                c.v.skillName!.node.setPosition(k * c.marquee, 0, 0);
            }
        }
    }

    destroy() {
        this.hideHeroCards();
        this.unsubscribe();
        this.topBar.destroy();
        this.defTab.destroy();
        this.combat.clear();
        this.root.destroy();
    }
}
