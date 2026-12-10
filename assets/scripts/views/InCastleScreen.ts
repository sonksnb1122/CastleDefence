import { Node, Graphics, EventTouch, EventMouse, Vec3, Label } from 'cc';
import { SpriteAnim } from '../combat/SpriteAnim';
import { Assets } from '../core/Assets';
import { L } from '../core/Loc';
import { ConfigMgr } from '../core/ConfigMgr';
import { BuildingSave } from '../core/GameTypes';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { Guide } from './Guide';
import { GuideButtonView } from './items/GuideButtonView';
import { Tutorial } from './Tutorial';
import { TopBar, arcMenu } from './common/TopBar';
import { BuildRowView } from './items/BuildRowView';
import { openPopup } from './common/PopupTemplate';
import { slotButton } from './common/ButtonTemplate';
import { InCastleView } from './screens/InCastleView';
import { confirm, toast } from './common/Popups';
import { BuildModeToggle } from './common/BuildModeToggle';
import { heroBadge, openDeployPicker } from './HeroDeploy';
import { Placement } from '../core/state/Placement';
import { baseInfoPopup } from './BaseInfoWindow';
import { buffListPopup } from './BuffListWindow';
import { forgeWindow } from './ForgeWindow';
import { gemFusionWindow } from './GemFusionWindow';
import { storageWindow } from './StorageWindow';
import { PrefabButton, PrefabUi } from './common/PrefabUi';
import { COLORS, costRow, hex, mk, panel, sprite, text, toLocal } from './common/UIKit';

/**
 * Inside the castle: a large scrolling map with the Base fixed in the middle.
 * The HUD is prefabs/screens/InCastle; the map is built in code inside its WorldHolder.
 * Buildings are placed freely inside the build area (no grid), exactly like
 * defense towers outside, and can be upgraded, moved and destroyed.
 */
export class InCastleScreen {
    root: Node;
    private rm = ResourceMgr.inst;
    private cfg = ConfigMgr.building.map;
    private topBar: TopBar;
    /** Guide button (bottom right) and its red dot (something useful can be done now). */
    private guideDot: Node | null = null;
    private world: Node;
    private areaNode: Node;
    private buildingLayer: Node;
    private menuLayer: Node;
    private ghost: Node;
    private ghostG: Graphics;
    private cancelBtn: PrefabButton;
    private modeBtn: BuildModeToggle;
    private gridNode: Node;
    /** Last pointer position over the map while placing (redraw after a build mode change). */
    private lastHover = { x: 0, y: 0 };
    private buildBtn: PrefabButton;
    private anims: SpriteAnim[] = [];
    private selectedUid = 0;
    /** Placement mode: building a new one (id) or moving an existing one (uid). */
    private placing: { id: string; uid: number } | null = null;
    private unsubscribe: () => void;
    private tmp = new Vec3();
    private worldW: number;
    private worldH: number;
    private camX = 0;
    private camY = 0;
    private dragDist = 0;
    /** Camera zoom (building.json map.zoom): 0.5 shows twice as much of the castle. */
    private zoom = 1;

    constructor(parent: Node) {
        const W = G.main.W, H = G.main.H;
        const scale = this.cfg.scale || 1;
        this.worldW = this.cfg.width * scale;
        this.worldH = this.cfg.height * scale;
        this.zoom = this.cfg.zoom || 1;

        const v = PrefabUi.view('screens/InCastle', parent, InCastleView);
        this.root = v.node;

        // ---- scrolling world (origin = bottom-left corner of the map)
        this.world = mk('World', v.worldHolder, -W / 2, -H / 2, this.worldW, this.worldH, 0, 0);
        this.world.setScale(this.zoom, this.zoom, 1);
        const mapFrames = this.cfg.path ? Assets.frames(this.cfg.path, this.cfg.width, this.cfg.height) : [];
        if (mapFrames.length > 0) {
            // The map image is scaled up to become the background of the whole world.
            sprite(this.world, mapFrames[0], this.worldW, this.worldH, 0, 0, 0, 0);
        } else {
            const g = mk('Ground', this.world).addComponent(Graphics);
            g.fillColor = hex('#6f8f52');
            g.rect(0, 0, this.worldW, this.worldH);
            g.fill();
        }

        // Build area outline, only visible while placing a building.
        const a = ResourceMgr.castleArea();
        this.areaNode = mk('Area', this.world);
        const ag = this.areaNode.addComponent(Graphics);
        ag.fillColor = hex('#ffffff', 28);
        ag.rect(a.x, a.y, a.width, a.height);
        ag.fill();
        ag.lineWidth = 4;
        ag.strokeColor = hex('#ffffff', 190);
        ag.rect(a.x, a.y, a.width, a.height);
        ag.stroke();
        this.areaNode.active = false;
        this.buildingLayer = mk('Buildings', this.world);
        // Lines of the grid placement (build mode 'Grid'): above the buildings, drawn each time they are shown.
        this.gridNode = mk('BuildGrid', this.world);
        this.gridNode.addComponent(Graphics);
        this.showGrid(false);
        this.ghost = mk('Ghost', this.world);
        this.ghostG = this.ghost.addComponent(Graphics);
        this.ghost.active = false;
        this.menuLayer = mk('Menus', this.world);

        this.world.on(Node.EventType.TOUCH_START, () => { this.dragDist = 0; }, this);
        this.world.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => this.onDrag(e), this);
        this.world.on(Node.EventType.TOUCH_END, (e: EventTouch) => { if (this.dragDist < 10) this.onTap(e.getUILocation().x, e.getUILocation().y); }, this);
        this.world.on(Node.EventType.MOUSE_MOVE, (e: EventMouse) => this.onHover(e.getUILocation().x, e.getUILocation().y), this);

        // ---- HUD (prefab, fixed on screen)
        this.topBar = new TopBar(v.topBarSlot!);
        // The Enemy armor of the next wave is one of the goals of the Guide (the battlefield keeps its tab).
        if (v.defTabSlot) v.defTabSlot.active = false;
        const guideBtn = this.makeGuideButton();
        new PrefabButton(v.outsideButton, () => G.main.goto('outCastle'));
        new PrefabButton(v.pauseButton, () => G.main.openOverlay('pause'));
        new PrefabButton(v.baseButton, () => this.centerOnBase());
        this.buildBtn = new PrefabButton(v.buildButton, () => this.openBuildMenu());
        this.cancelBtn = new PrefabButton(v.cancelButton, () => this.stopPlacing());
        this.cancelBtn.setVisible(false);
        this.modeBtn = new BuildModeToggle(v.cancelButton!, grid => {
            toast(this.root, BuildModeToggle.hint(grid), true);
            this.showGrid(!!this.placing && grid);
            if (this.ghost.active) this.drawGhost(this.lastHover.x, this.lastHover.y);
        });

        this.unsubscribe = this.rm.onChange(() => this.rebuild());
        this.rebuild();
        this.centerOnBase();
        Tutorial.show('inCastle', {
            topBar: () => this.topBar.node, build: () => v.buildButton, base: () => v.baseButton, guide: () => guideBtn,
            outside: () => v.outsideButton, pause: () => v.pauseButton,
        });
    }

    /** Guide button (prefabs/items/GuideButton, bottom right of the screen) with its red dot. */
    private makeGuideButton(): Node {
        const v = PrefabUi.view('items/GuideButton', this.root, GuideButtonView);
        new PrefabButton(v.node, () => G.main.openOverlay('guide'));
        this.guideDot = v.dot;
        this.refreshGuideDot();
        return v.node;
    }

    private refreshGuideDot() { if (this.guideDot) this.guideDot.active = Guide.hasReady(); }

    // ------------------------------------------------------------------ camera
    private setCamera(x: number, y: number) {
        // The camera works in screen pixels of the zoomed world.
        const maxX = Math.max(0, this.worldW * this.zoom - G.main.W), maxY = Math.max(0, this.worldH * this.zoom - G.main.H);
        this.camX = Math.max(0, Math.min(maxX, x));
        this.camY = Math.max(0, Math.min(maxY, y));
        this.world.setPosition(-G.main.W / 2 - this.camX, -G.main.H / 2 - this.camY, 0);
    }

    /**
     * Guide: a building id selects the lowest-level building of that kind and moves the camera to it (its arc menu
     * opens); '' or a building the castle does not have yet opens the Build menu.
     */
    guideFocus(id: string) {
        const list = this.rm.data.buildings.filter(b => b.id === id).sort((p, q) => p.level - q.level);
        if (!id || !list.length) { this.openBuildMenu(); return; }
        const b = list[0];
        this.selectedUid = b.uid;
        this.setCamera(b.x * this.zoom - G.main.W / 2, b.y * this.zoom - G.main.H / 2);
        this.rebuild();
    }

    private centerOnBase() {
        const c = ResourceMgr.castleCenter();
        this.setCamera(c.x * this.zoom - G.main.W / 2, c.y * this.zoom - G.main.H / 2);
    }

    private onDrag(e: EventTouch) {
        const d = e.getUIDelta();
        this.dragDist += Math.abs(d.x) + Math.abs(d.y);
        this.setCamera(this.camX - d.x, this.camY - d.y);
        if (this.placing) this.onHover(e.getUILocation().x, e.getUILocation().y);
    }

    // ------------------------------------------------------------------ drawing
    private buildingAt(x: number, y: number): BuildingSave | null {
        // Buildings lower on the screen are drawn in front, so they are tested first.
        const list = this.rm.data.buildings.slice().sort((p, q) => p.y - q.y);
        for (const b of list) {
            const half = ResourceMgr.buildingSize(b.id) / 2;
            if (Math.abs(x - b.x) <= half && Math.abs(y - b.y) <= half) return b;
        }
        return null;
    }

    private rebuild() {
        this.refreshGuideDot();
        this.buildingLayer.destroyAllChildren();
        this.anims.length = 0;
        const list = this.rm.data.buildings.slice().sort((p, q) => q.y - p.y);
        for (const b of list) {
            const def = ConfigMgr.buildingDef(b.id);
            const lv = ConfigMgr.buildingLevel(b.id, b.level);
            const size = ResourceMgr.buildingSize(b.id);
            const n = mk('Building_' + b.id, this.buildingLayer, b.x, b.y, size, size);
            const sp = lv && lv.sprite;
            const frames = sp ? Assets.frames(sp.path, sp.cellW, sp.cellH).slice(0, sp.frames) : [];
            if (frames.length > 0) {
                const s = sprite(n, null, size, size);
                const anim = new SpriteAnim(s);
                anim.play(frames, sp.frameTime || 0.12, true);
                this.anims.push(anim);
            } else {
                // Placeholder block when the sprite sheet is missing.
                panel(n, 0, 0, size - 8, size - 8, def.color || '#888888');
                text(n, def.name, 16, 0, 6, { bold: true, color: '#1b1626', width: size - 16, align: 'center' });
            }
            if (b.uid === this.selectedUid) {
                const sg = mk('Sel', n).addComponent(Graphics);
                sg.lineWidth = 4 / this.zoom;
                sg.strokeColor = hex('#ffffff');
                sg.rect(-size / 2 - 3, -size / 2 - 3, size + 6, size + 6);
                sg.stroke();
                // Level label (prefabs/items/LevelTag): only while the building is selected, just below the white border.
                const tag = PrefabUi.create('items/LevelTag', n);
                tag.setPosition(0, -size / 2 - 3 - 21 / this.zoom, 0);
                tag.setScale(1 / this.zoom, 1 / this.zoom, 1); // keeps its on-screen size
                const tl = PrefabUi.child(tag, 'Label', Label);
                if (tl) tl.string = L('STR_LV_N', { n: b.level });
            }
            // A 6-star hero deployed in the building: badge at its top (same on-screen size at any zoom).
            const hero = this.rm.heroes.heroAt('building', b.uid);
            if (hero) heroBadge(n, hero, size / 2 - 24, size / 2 - 24, 1.3 / this.zoom);
        }
        if (this.selectedUid && !this.rm.building(this.selectedUid)) this.selectedUid = 0;
        this.showMenu();
    }

    private showMenu() {
        this.menuLayer.destroyAllChildren();
        const b = this.rm.building(this.selectedUid);
        if (!b || this.placing) return;
        const def = ConfigMgr.buildingDef(b.id);
        const labels: { [k: string]: string } = { upgrade: L('STR_UPGRADE'), move: L('STR_MOVE'), destroy: L('STR_DESTROY'), info: L('STR_INFO'), recruit: L('STR_RECRUIT'), trade: L('STR_MARKET'), research: L('STR_RESEARCH'),
            craft: L('STR_FORGE_BTN'), fusion: L('STR_GF_BTN'), storage: L('STR_ST_BTN') };
        const colors: { [k: string]: string } = { upgrade: COLORS.buttonOk, destroy: COLORS.buttonDanger };
        // 6-star heroes can be deployed in any building (the action shows once the player has one).
        const actions = (def.actions as string[]).concat(this.rm.heroes.sixStarHeroes().length > 0 ? ['hero'] : []);
        labels.hero = L('STR_DEPLOY');
        colors.hero = COLORS.buttonAlt;
        const items = actions.map(a => ({ label: labels[a] || a, icon: a === 'hero' ? 'recruit' : a, color: colors[a], onClick: () => this.doAction(a, b.uid) }));
        // The arc opens below the building, or above when there is no room on the map.
        const half = ResourceMgr.buildingSize(b.id) / 2;
        const below = b.y - half - 110 / this.zoom > 0;
        const menu = arcMenu(this.menuLayer, b.x, below ? b.y - half + 14 : b.y + half - 14, items, below, 66);
        menu.setScale(1 / this.zoom, 1 / this.zoom, 1); // buttons keep their on-screen size
    }

    // ------------------------------------------------------------------ input
    private onTap(uiX: number, uiY: number) {
        toLocal(this.world, uiX, uiY, this.tmp);
        const x = this.tmp.x, y = this.tmp.y;
        if (this.placing) { this.tryPlace(x, y); return; }
        const b = this.buildingAt(x, y);
        this.selectedUid = b ? b.uid : 0;
        this.rebuild();
    }

    private onHover(uiX: number, uiY: number) {
        if (!this.placing) return;
        toLocal(this.world, uiX, uiY, this.tmp);
        this.drawGhost(this.tmp.x, this.tmp.y);
    }

    /** Grid lines while placing in grid mode: dark line under a light one, so they show on grass and on buildings. */
    private showGrid(on: boolean) {
        this.gridNode.active = on;
        if (!on) return;
        const g = this.gridNode.getComponent(Graphics)!;
        const cell = Placement.castleGrid().cell, lines = Placement.gridLines(Placement.castleGridPoints(), cell, cell);
        g.clear();
        for (const [w, c, a] of [[8, '#1f3d14', 90], [4, '#ffffff', 150]] as Array<[number, string, number]>) {
            g.lineWidth = w;
            g.strokeColor = hex(c, a);
            for (const l of lines) { g.moveTo(l[0], l[1]); g.lineTo(l[2], l[3]); }
            g.stroke();
        }
    }

    /** Grid placement: the pointer snaps to the nearest cell of the castle grid. */
    private snap(x: number, y: number): { x: number; y: number } {
        this.lastHover = { x, y };
        return this.placing && this.modeBtn && this.modeBtn.grid ? Placement.snapBuilding(this.placing.id, x, y) : { x, y };
    }

    private drawGhost(x: number, y: number) {
        if (!this.placing) return;
        ({ x, y } = this.snap(x, y));
        const ok = this.rm.canPlaceBuilding(this.placing.id, x, y, this.placing.uid);
        const size = ResourceMgr.buildingSize(this.placing.id);
        const g = this.ghostG;
        this.ghost.active = true;
        this.ghost.setPosition(x, y, 0);
        g.clear();
        g.fillColor = hex(ok ? '#58d26a' : '#e05252', 130);
        g.rect(-size / 2, -size / 2, size, size);
        g.fill();
        g.lineWidth = 3;
        g.strokeColor = hex('#11101a', 200);
        g.rect(-size / 2, -size / 2, size, size);
        g.stroke();
    }

    private startPlacing(id: string, uid: number) {
        this.placing = { id, uid };
        this.areaNode.active = true;
        this.modeBtn.refresh();
        this.showGrid(this.modeBtn.grid);
        this.buildBtn.setVisible(false);
        this.cancelBtn.setVisible(true);
        this.showMenu();
        toast(this.root, L('STR_PLACE_BUILDING_HINT'), true);
    }

    private stopPlacing() {
        this.placing = null;
        this.ghost.active = false;
        this.areaNode.active = false;
        this.showGrid(false);
        this.buildBtn.setVisible(true);
        this.cancelBtn.setVisible(false);
        this.showMenu();
    }

    private tryPlace(x: number, y: number) {
        const p = this.placing!;
        ({ x, y } = this.snap(x, y));
        const err = p.uid ? this.rm.moveBuilding(p.uid, x, y) : this.rm.buildBuilding(p.id, x, y);
        if (err) { toast(this.root, err); this.drawGhost(x, y); return; }
        G.main.playSfx(p.uid ? 'click' : 'upgrade');
        this.stopPlacing();
    }

    // ------------------------------------------------------------------ actions
    private doAction(action: string, uid: number) {
        const b = this.rm.building(uid);
        if (!b) return;
        const def = ConfigMgr.buildingDef(b.id);
        switch (action) {
            case 'upgrade': {
                const cost = this.rm.buildingUpgradeCost(b);
                if (!cost) { toast(this.root, L('STR_ALREADY_MAX')); return; }
                confirm(this.root, L('STR_UPGRADE_X', { name: def.name }), L('STR_UPGRADE_TO_LV', { lv: b.level + 1 }), () => {
                    const err = this.rm.upgradeBuilding(uid);
                    toast(this.root, err || L('STR_X_UPGRADED', { name: def.name }), !err);
                    if (!err) G.main.playSfx('upgrade');
                }, L('STR_CONFIRM'), L('STR_CANCEL'), { label: L('STR_COST'), cost });
                break;
            }
            case 'move': this.startPlacing(b.id, b.uid); break;
            case 'destroy': {
                const refund = this.rm.refund(def.levels[0].cost);
                confirm(this.root, L('STR_DESTROY_X', { name: def.name }), L('STR_DESTROY_BUILDING_ASK'), () => {
                    const err = this.rm.destroyBuilding(uid);
                    if (err) toast(this.root, err);
                }, L('STR_DESTROY'), L('STR_CANCEL'), { label: L('STR_REFUND'), cost: refund });
                break;
            }
            case 'info': this.showInfo(b); break;
            case 'recruit': G.main.goto('heroes'); break;
            case 'trade': G.main.goto('trade'); break;
            case 'research': G.main.openOverlay('research'); break;
            // Forge: crafting and Gemstone Fusion; Warehouse: the Equipment Storage (and the Gemstone Storage from it).
            case 'craft': forgeWindow(this.root); break;
            case 'fusion': gemFusionWindow(this.root, null); break;
            case 'storage': storageWindow(this.root); break;
            case 'hero': openDeployPicker(this.root, 'building', uid, () => this.rebuild()); break;
        }
    }

    private showInfo(b: BuildingSave) {
        if (b.id === 'base') { this.showBaseInfo(b); return; }
        this.showBuildingInfo(b);
    }

    /**
     * Farm / Lumber & Quarry / Research Lab window (prefabs/popups/BaseInfo, views/BaseInfoWindow.ts): production of
     * this building and of all of its kind, how many are built and their level cap; cards: production breakdown
     * (level base, flat research, % research + heroes) and the next level; the Lab: open tiers, technology levels.
     */
    private showBuildingInfo(b: BuildingSave) {
        const rm = this.rm, def = ConfigMgr.buildingDef(b.id), lv = ConfigMgr.buildingLevel(b.id, b.level);
        const next = ConfigMgr.buildingLevel(b.id, b.level + 1);
        const sp = lv.sprite;
        const frames = sp ? Assets.frames(sp.path, sp.cellW, sp.cellH) : [];
        const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        const COL: { [k: string]: string } = { gold: '#ffd76a', core: '#7fd4ff', food: '#ffb27a', material: '#d8c3a0' };
        const same = rm.data.buildings.filter(x => x.id === b.id);
        const kindName = b.id === 'farm' ? L('STR_BI_KIND_FARM') : b.id === 'material' ? L('STR_BI_KIND_MATERIAL') : def.name;
        const capacity: [string, string][] = [
            [L('STR_BI_BUILT', { name: kindName }), same.length + ' / ' + rm.maxBuildingCount(b.id)],
            [L('STR_BI_LEVEL_CAP'), b.level + ' / ' + Math.min(def.levels.length, rm.baseLevel)],
        ];
        const groups: { title: string; rows: [string, string][] }[] = [];
        const production: { key: string; caption: string; value: string; color: string }[] = [];
        if (lv.production) {
            const prod = rm.production(b);
            const k = Object.keys(lv.production)[0];
            const res = L('STR_BI_SHORT_' + k.toUpperCase());
            const all = same.reduce((a, x) => a + (rm.production(x)[k] || 0), 0);
            production.push({ key: k, caption: L('STR_BI_PER_WAVE', { res }), value: fmt(prod[k] || 0), color: COL[k] || '#ffffff' });
            production.push({ key: k, caption: L('STR_BI_ALL_KIND', { res }), value: fmt(all), color: COL[k] || '#ffffff' });
            // % buffs (research, heroes) + equipment of the hero deployed here (pieces + production set 3/5).
            const flat = rm.buff(k + 'ProductionFlat'), pctB = rm.buff(k + 'Production') + rm.buildings.equipProductionPct(b);
            groups.push({ title: L('STR_BI_BREAKDOWN'), rows: [
                [L('STR_BI_BASE_LV', { lv: b.level }), '+' + lv.production[k]],
                [L('STR_BI_FLAT'), '+' + flat],
                [L('STR_BI_BONUS_PCT'), '+' + Math.round(pctB * 100) / 100 + '%'],
                [L('STR_BI_TOTAL'), fmt(prod[k] || 0)],
            ] });
            groups.push({ title: L('STR_BI_NEXT'), rows: next
                ? [[L('STR_BI_PER_WAVE', { res }), fmt(Math.floor((next.production[k] + flat) * (1 + pctB / 100)))],
                    [L('STR_BI_NEEDS_BASE'), L('STR_RI_LV', { lv: b.level + 1, max: def.levels.length }) + (rm.baseLevel > b.level ? ' ✓' : '')]]
                : [[L('STR_MAX_LEVEL'), '✓']] });
        } else if (b.id === 'research') {
            const finite = (ConfigMgr.research.techs as any[]).filter(t => t.maxLevel > 0);
            const maxed = finite.filter(t => rm.techLevel(t.id) >= t.maxLevel).length;
            capacity.push([L('STR_BI_TIERS'), Math.min(3, b.level) + ' / 3']);
            capacity.push([L('STR_BI_MAX_TECH'), String(lv.maxTechLevel || 0)]);
            groups.push({ title: L('STR_BI_RESEARCH_NOW'), rows: [
                [L('STR_BI_TECH_DONE'), maxed + ' / ' + finite.length],
                [L('STR_BI_DISCOUNT'), '+' + rm.buff('researchCostReduce') + '%'],
            ] });
            groups.push({ title: L('STR_BI_NEXT'), rows: next
                ? [[L('STR_BI_TIERS'), Math.min(3, b.level + 1) + ' / 3'], [L('STR_BI_MAX_TECH'), String(next.maxTechLevel || 0)]]
                : [[L('STR_MAX_LEVEL'), '✓']] });
        }
        baseInfoPopup(this.root, {
            title: def.name, role: L('STR_BI_ROLE_' + b.id.toUpperCase()), level: b.level, maxLevel: def.levels.length,
            icon: frames[0] || null, description: def.description + (b.id === 'research' && b.level < 3 ? L('STR_OPENS_TIER_HALF') : ''),
            production, capacity, groups, count: 0, cost: rm.buildingUpgradeCost(b),
            capTitle: L('STR_BI_BUILDINGS'), buffsTitle: L('STR_BI_DETAILS'), stack: true,
            action: b.id === 'research' ? { text: L('STR_BI_OPEN_TREE'), close: true, onTap: () => G.main.openOverlay('research') } : undefined,
        });
    }

    /**
     * Base window (prefabs/popups/BaseInfo, views/BaseInfoWindow.ts): production per wave, kingdom capacity, the owned
     * heroes' buffs grouped by kind; "View all buffs" lists every buff (research + heroes) in a text window.
     */
    private showBaseInfo(b: BuildingSave) {
        const rm = this.rm, def = ConfigMgr.buildingDef(b.id), lv = ConfigMgr.buildingLevel(b.id, b.level);
        const sp = lv.sprite;
        const prod = rm.production(b);
        const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
        const COL: { [k: string]: string } = { gold: '#ffd76a', core: '#7fd4ff', food: '#ffb27a', material: '#d8c3a0' };
        const production = Object.keys(prod).map(k => ({ key: k, caption: L('STR_BI_PER_WAVE', { res: L('STR_BI_SHORT_' + k.toUpperCase()) }), value: fmt(prod[k]), color: COL[k] || '#ffffff' }));
        const capacity: [string, string][] = [];
        if (lv.towerLimit) capacity.push([L('STR_BI_TOWERS'), rm.towerCount + ' / ' + lv.towerLimit]);
        if (lv.heroLimit) capacity.push([L('STR_BI_HEROES'), rm.data.heroes.length + ' / ' + lv.heroLimit]);
        // Hero buffs by kind (other keys go with the enemy ones).
        const OFF = ['damage', 'attackSpeed', 'attackRange', 'explosionRange', 'critRate', 'critDamage'];
        const ECO = ['goldProduction', 'foodProduction', 'materialProduction', 'killGold', 'researchCostReduce'];
        const totals = rm.heroBuffTotals();
        const rowOf = (t: { key: string; value: number }): [string, string] => {
            const info = ConfigMgr.buffInfo(t.key);
            return [info.name, '+' + Math.round(t.value * 100) / 100 + info.unit];
        };
        const pick = (keys: string[]) => keys.map(k => totals.find(t => t.key === k)).filter(t => !!t).map(t => rowOf(t!));
        const rest = totals.filter(t => OFF.indexOf(t.key) < 0 && ECO.indexOf(t.key) < 0).map(rowOf);
        const frames = sp ? Assets.frames(sp.path, sp.cellW, sp.cellH) : [];
        baseInfoPopup(this.root, {
            title: def.name, role: L('STR_BI_ROLE_BASE'), level: b.level, maxLevel: def.levels.length,
            icon: frames[0] || null, description: def.description, production, capacity,
            groups: [
                { title: L('STR_BI_OFFENSE'), rows: pick(OFF) },
                { title: L('STR_BI_ECONOMY'), rows: pick(ECO) },
                { title: L('STR_BI_ENEMY'), rows: rest },
            ],
            count: totals.length,
            cost: rm.buildingUpgradeCost(b),
            action: { text: L('STR_BI_VIEW_ALL'), onTap: () => buffListPopup(this.root) },
        });
    }

    /** Build popup (PopupTemplate): one row (prefabs/items/BuildRow) per buildable building. */
    private openBuildMenu() {
        const defs: any[] = ConfigMgr.building.buildings.filter((d: any) => d.buildable);
        const step = 70, h = 150 + defs.length * step;
        const v = openPopup(this.root, { title: L('STR_BUILD'), width: 540, height: h, buttons: [{ text: L('STR_CLOSE'), width: 140 }] });
        const top = h / 2 - 62;
        defs.forEach((def, i) => {
            const count = this.rm.countBuildings(def.id), max = this.rm.maxBuildingCount(def.id);
            const cost = def.levels[0].cost;
            const r = PrefabUi.view('items/BuildRow', v.content, BuildRowView);
            r.node.setPosition(0, top - 30 - i * step, 0);
            const sp = def.levels[0].sprite;
            const frames = sp ? Assets.frames(sp.path, sp.cellW, sp.cellH) : [];
            if (frames.length > 0) r.icon!.spriteFrame = frames[0];
            else r.icon!.color = hex(def.color || '#888888');
            // Forge / Warehouse: research first (the title and the button say so; the button stays off).
            const lock = this.rm.buildingLock(def.id);
            r.title!.string = `${def.name}  (${count}/${max})` + (lock ? '  · ' + L('STR_BUILD_NEEDS_TECH') : '');
            costRow(r.cost, cost, 0, 0, { size: 18, fontSize: 13 });
            const btn = slotButton(r.buildButton, lock ? L('STR_BUILD_LOCKED') : L('STR_BUILD'), { color: lock ? COLORS.textDim : COLORS.buttonOk, fontSize: 16, onClick: () => {
                if (lock) { toast(this.root, lock); return; }
                v.close(); this.selectedUid = 0; this.startPlacing(def.id, 0);
            } });
            btn.setEnabled(!lock && count < max && this.rm.canAfford(cost));
        });
    }

    update(dt: number) {
        for (const a of this.anims) a.update(dt);
    }

    destroy() {
        this.unsubscribe();
        this.topBar.destroy();
        this.root.destroy();
    }
}
