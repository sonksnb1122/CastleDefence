import { Tutorial } from './Tutorial';
import { L } from '../core/Loc';
import { Node, Label, Graphics, Mask, EventTouch, EventMouse, Vec3, Sprite, Color, isValid, UITransform } from 'cc';
import { ResearchService } from '../core/services/ResearchService';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { ResearchTreeView } from './popups/ResearchTreeView';
import { IOverlay } from './Overlays';
import { PrefabButton, PrefabUi } from './common/PrefabUi';
import { toast } from './common/Popups';
import { TechRequirement, TechValue, techInfoPopup } from './TechInfoWindow';
import { effectOfTech, techEffectLines, towerOfEffect } from './EffectInfo';
import { COLORS, drawBox, hex, mk, registerRedraw, sprite, text, toLocal } from './common/UIKit';
import { Assets } from '../core/Assets';

/** Size of a node square, distance between two columns / two rows of the same tier. */
const NODE = 52;
const COL = 86;
const ROW = 74;
/** Gap between two nodes of a branch; two branches are 4x as far apart, with a frame bar in the middle. */
const NODE_GAP = COL - NODE;
const BRANCH_GAP = NODE_GAP * 4;
/** Frame bars: the bottom strip of the top bar frame (rows BAR_Y.. of the picture), drawn at BAR_SCALE. */
const BAR_Y = 7;
const BAR_SCALE = 2;
/** Extra space between two tiers. */
const TIER_GAP = 40;
/** Space above the first row (branch names) and left of the first column (tier names). */
const HEAD = 34;
const GUTTER = 56;
const ZOOM_MAX = 1.6;

interface TreeNode { id: string; t: any; x: number; y: number; label: Label; level: Label; color: string; icon: Sprite | null; bg: Sprite; frame: Sprite; }

/** "#rrggbb" scaled by k (0 = black, 1 = same color). */
function shade(c: string, k: number): string {
    const v = parseInt(c.slice(1, 7), 16);
    const f = (x: number) => Math.max(0, Math.min(255, Math.round(x * k))).toString(16).padStart(2, '0');
    return '#' + f((v >> 16) & 255) + f((v >> 8) & 255) + f(v & 255);
}

/** Blend of two "#rrggbb" colors (t = 0: a, 1: b). */
function mix(a: string, b: string, t: number): string {
    const va = parseInt(a.slice(1, 7), 16), vb = parseInt(b.slice(1, 7), 16);
    const ch = (sh: number) => Math.round(((va >> sh) & 255) * (1 - t) + ((vb >> sh) & 255) * t).toString(16).padStart(2, '0');
    return '#' + ch(16) + ch(8) + ch(0);
}

/**
 * Research tree (prefabs/popups/ResearchTree). Branches side by side (research.json "branches"), separated
 * by a frame bar; tiers from top to bottom: tier N needs the Research Lab Lv N, and a node needs its parent
 * at max level. Lines between nodes light up in the branch color once the parent is done.
 * Drag to move around, zoom with the +/- buttons, the mouse wheel or two fingers; the branch buttons at
 * the top jump to a branch. Tap a node: confirm window with its cost (or an info window when locked).
 */
export class ResearchOverlay implements IOverlay {
    root: Node;
    private rm = ResourceMgr.inst;
    private nodes: TreeNode[] = [];
    /** Screen parts under the window (map, HUD buttons): hidden while the tree is open (covered, but still drawn). */
    private hidden: Node[] = [];
    private iconLayer: Node;
    /** Lines (links, tier separators): pooled sprites of the research atlas, placed again on every refresh. */
    private linkLayer: Node;
    private linkPool: Sprite[] = [];
    private linkUsed = 0;
    private textLayer: Node;
    private headLayer: Node;
    private byId: { [id: string]: TreeNode } = {};
    private content: Node;
    private tierLabels: Array<{ label: Label; y: number }> = [];
    private viewW: number;
    private viewH: number;
    private treeW = 0;
    private treeH = 0;
    private panX = 0;
    private panY = 0;
    private zoom = 1;
    private zoomMin = 0.5;
    private branchX: { [id: string]: number } = {};
    private selected = '';
    private capLabel: Label;
    private unsubscribe: () => void;
    private tmp = new Vec3();

    /** `focus`: a technology id (Guide) to centre and open; otherwise the first open technology is centred. */
    constructor(parent: Node, focus?: string) {
        // Almost the whole screen; the top bar (resources) stays visible above it.
        const W = G.main.W - 24, H = G.main.H - 46;
        const v = PrefabUi.view('popups/ResearchTree', parent, ResearchTreeView);
        // Only the background and the top bar (resources) stay visible around the window.
        const scr: any = (G.main as any).screen;
        const sroot: Node | null = scr ? (scr.root || scr.node || null) : null;
        if (sroot && isValid(sroot)) for (const c of sroot.children) {
            if (!c.active || c.name === 'Background' || c.name === 'TopBarSlot') continue;
            c.active = false;
            this.hidden.push(c);
        }
        this.root = v.node;
        v.resize(W, H);
        v.node.setPosition(0, -20, 0);
        this.capLabel = v.capLabel!;
        new PrefabButton(v.closeButton, () => G.main.closeOverlay());
        new PrefabButton(v.zoomInButton, () => this.zoomBy(1.25));
        new PrefabButton(v.zoomOutButton, () => this.zoomBy(1 / 1.25));

        // Tree viewport: the prefab TreeArea (stretched by its widget).
        const area = v.treeArea!;
        const a = PrefabUi.size(area);
        this.viewW = a.width;
        this.viewH = a.height;
        const frame = mk('TreeFrame', area, 0, 0, this.viewW, this.viewH);
        const fg = frame.addComponent(Graphics);
        drawBox(fg, this.viewW, this.viewH, '#15121d', COLORS.border);
        registerRedraw(frame, () => drawBox(fg, this.viewW, this.viewH, '#15121d', COLORS.border));
        const view = mk('View', area, 0, 0, this.viewW - 6, this.viewH - 6);
        view.addComponent(Mask);
        this.content = mk('Content', view, 0, 0, 0, 0, 0, 1);
        // Draw order (few draw calls and triangles for ~90 nodes): the lines and separators, then the node squares,
        // frames and icons, all sprites of the research atlas (one batch, 2 triangles each, no Graphics), then all
        // the node texts (CHAR cache, one batch).
        this.linkLayer = mk('Links', this.content);
        registerRedraw(this.linkLayer, () => this.refresh());
        this.iconLayer = mk('NodeIcons', this.content);
        this.textLayer = mk('NodeTexts', this.content);
        this.headLayer = mk('BranchNames', this.content);
        const gutter = mk('Tiers', view, -(this.viewW - 6) / 2, 0, GUTTER, this.viewH - 6, 0, 0.5);
        this.build(gutter);
        this.bindInput(view);
        // Branch buttons ("Tab_<branch id>") jump to their branch.
        if (v.tabs) for (const child of v.tabs.children) {
            const id = child.name.replace(/^Tab_/, '');
            if (this.branchX[id] !== undefined) new PrefabButton(child, () => this.showBranch(id));
        }

        // Whole height of the tree on screen at first (at most 100%), then the first open technology.
        this.zoomMin = Math.min(0.6, (this.viewH - 6) / this.treeH);
        this.zoom = Math.max(this.zoomMin, Math.min(1, (this.viewH - 6) / this.treeH));
        this.unsubscribe = this.rm.onChange(() => this.refresh());
        const want = focus ? this.nodes.find(n => n.id === focus) : null;
        const first = want || this.nodes.find(n => !this.rm.techBlock(n.id)) || this.nodes[0];
        if (first) { this.selected = first.id; this.centerOn(first); } else this.panTo(0, 0);
        this.refresh();
        // A technology asked by the Guide: its window opens at once (a hidden Tier 4 node is not in the tree).
        if (want) this.select(want.id);
        Tutorial.show('research', { tree: () => v.treeArea, tabs: () => v.tabs, cap: () => v.capLabel ? v.capLabel.node : null, zoom: () => v.zoomInButton });
    }

    // ------------------------------------------------------------------ layout
    private build(gutter: Node) {
        const cfg = ConfigMgr.research;
        // A hidden tier (Crystal of Life, "hiddenUntil") is left out of the tree with its row until it shows.
        const techs: any[] = cfg.techs.filter((t: any) => !this.rm.research.hidden(t));
        const childrenOf: { [id: string]: any[] } = {};
        for (const t of techs) if (t.parent) (childrenOf[t.parent] = childrenOf[t.parent] || []).push(t);
        // Awakening band (end of tier 3, below a line of its own): the "requiresAll" node (Tower Awakening) on
        // its first row, then the "afterAwakening" nodes (one row below their parent when it is in the band too).
        const band = (t: any) => !!(t && (t.afterAwakening || t.requiresAll));
        // Rows: a node one row below its parent when both are in the same tier (and band).
        const depth: { [id: string]: number } = {};
        const depthOf = (t: any): number => {
            if (depth[t.id] !== undefined) return depth[t.id];
            const p = t.parent ? ConfigMgr.techDef(t.parent) : null;
            if (band(t)) return (depth[t.id] = t.requiresAll ? 0 : p && band(p) ? depthOf(p) + 1 : 1);
            return (depth[t.id] = p && p.tier === t.tier && !band(p) ? depthOf(p) + 1 : 0);
        };
        // Tiers 1-3 (then the awakening band), then tier 4: the endless technologies, in a row of their own.
        const lastTier = techs.reduce((m: number, t: any) => Math.max(m, t.tier), 3);
        const maxDepth: number[] = [], tierRow: number[] = [];
        for (let i = 0; i <= lastTier; i++) { maxDepth.push(0); tierRow.push(0); }
        let bandMax = -1;
        for (const t of techs) {
            if (band(t)) bandMax = Math.max(bandMax, depthOf(t));
            else maxDepth[t.tier] = Math.max(maxDepth[t.tier], depthOf(t));
        }
        let bandRow = -1;
        for (let tier = 2; tier <= lastTier; tier++) {
            tierRow[tier] = tierRow[tier - 1] + maxDepth[tier - 1] + 1;
            if (tier === 4 && bandMax >= 0) { bandRow = tierRow[tier]; tierRow[tier] += bandMax + 1; }
        }
        if (bandMax >= 0 && bandRow < 0) bandRow = tierRow[lastTier] + maxDepth[lastTier] + 1;
        const rows = Math.max(tierRow[lastTier] + maxDepth[lastTier] + 1, bandRow + bandMax + 1);
        const rowOf = (t: any) => band(t) ? bandRow + depthOf(t) : tierRow[t.tier] + depthOf(t);
        // Rows are ROW apart; every line above a row (new tier, awakening band) adds TIER_GAP.
        const starts: number[] = [];
        for (let tier = 2; tier <= lastTier; tier++) starts.push(tierRow[tier]);
        if (bandRow >= 0) starts.push(bandRow);
        const linesAbove = (r: number) => starts.filter(v => v <= r).length;
        const rowY = (r: number) => -(HEAD + NODE / 2 + 10 + r * ROW + linesAbove(r) * TIER_GAP);

        // Columns: depth-first, a parent above its first child, leaves side by side. A node with "column" takes
        // the column of that technology; a "requiresAll" node sits in the middle of its children.
        // A frame bar before the first branch and after the last one too, half a branch gap from the nodes.
        let x = GUTTER + BRANCH_GAP;
        const bars: number[] = [GUTTER + BRANCH_GAP / 2];
        const colOf: { [id: string]: number } = {};
        const pos: { [id: string]: number } = {};
        for (const b of (cfg.branches || [])) {
            let col = 0;
            const place = (t: any): number => {
                const kids = (childrenOf[t.id] || []).filter(k => !k.column);
                for (const k of (childrenOf[t.id] || [])) if (k.column) place(k);
                if (t.column) return -1;
                if (kids.length === 0) {
                    if (t.requiresAll && (childrenOf[t.id] || []).length) return -1;
                    return (colOf[t.id] = col++);
                }
                const first = place(kids[0]);
                for (let i = 1; i < kids.length; i++) place(kids[i]);
                return (colOf[t.id] = first);
            };
            const roots = techs.filter(t => t.branch === b.id && !t.parent);
            for (const r of roots) place(r);
            const left = x;
            const own = techs.filter(t => t.branch === b.id);
            for (const t of own) if (t.column && colOf[t.column] !== undefined) colOf[t.id] = colOf[t.column];
            for (const t of own) if (colOf[t.id] !== undefined) pos[t.id] = left + NODE / 2 + colOf[t.id] * COL;
            for (const t of own) if (pos[t.id] === undefined) {
                const kx = (childrenOf[t.id] || []).map(k => pos[k.id]).filter(v => v !== undefined);
                pos[t.id] = kx.length ? (Math.min(...kx) + Math.max(...kx)) / 2 : left + NODE / 2;
            }
            for (const t of own) this.makeNode(t, pos[t.id], rowY(rowOf(t)), b.color);
            const w = NODE + (col - 1) * COL;
            const head = text(this.headLayer, b.name, 20, left + w / 2, -HEAD / 2 - 2, { color: b.color });
            head.cacheMode = Label.CacheMode.CHAR;     // one batch for the 6 names; outline instead of bold
            head.enableOutline = true; head.outlineColor = new Color(10, 8, 16, 255); head.outlineWidth = 1;
            this.branchX[b.id] = left + w / 2;
            x += w + BRANCH_GAP;
            bars.push(x - BRANCH_GAP / 2);
        }
        // The awakening line, and the nodes that feed the "requiresAll" node: the lowest node of every column
        // above the line (endless ones aside).
        if (bandRow >= 0) {
            const y = (rowY(bandRow - 1) + rowY(bandRow)) / 2;
            this.separators.push(y);
            this.awakenLineY = y;
            const low: { [x: number]: TreeNode } = {};
            for (const n of this.nodes) {
                // Only the nodes above the line (the Crystal of Life tier is below it and outside the rule).
                if (band(n.t) || !n.t.maxLevel || n.y < y || ResearchService.outsideAwakening(n.t)) continue;
                if (!low[n.x] || n.y < low[n.x].y) low[n.x] = n;
            }
            this.feeders = Object.keys(low).map(k => low[+k]);
        }
        this.treeW = x;
        this.treeH = -rowY(rows - 1) + NODE / 2 + 24;

        // Branches: a frame bar in the middle of the gap: only the bottom strip of the top bar frame of the UI,
        // standing up, stretched between its two ornamented ends.
        const tb = ConfigMgr.topBarStyle();
        const barH = tb ? tb.height - BAR_Y : 0;
        const barFrame = tb ? Assets.slicedPart(tb.path, { x: 0, y: BAR_Y, w: tb.width, h: barH }, { left: tb.insets.left, right: tb.insets.right, top: 0, bottom: 0 }) : null;
        for (const bx of bars) {
            if (!barFrame) break;
            const sp = sprite(this.content, barFrame, (this.treeH - 16) / BAR_SCALE, barH, bx, -this.treeH / 2 - 4);
            sp.type = Sprite.Type.SLICED;
            sp.node.angle = 90;
            sp.node.setScale(BAR_SCALE, BAR_SCALE, 1);
            sp.node.name = 'BranchBar';
            sp.node.setSiblingIndex(0);   // under the lines (and out of the batch of the tree sprites)
        }

        // Tier bands: a dashed line between two tiers, the tier name in the fixed gutter on the left.
        for (let tier = 2; tier <= lastTier; tier++) {
            const y = (rowY(tierRow[tier] - 1) + rowY(tierRow[tier])) / 2;
            this.separators.push(y);
            this.tierLineY[tier] = y;
        }
        const tiers: any[] = cfg.tiers || [];
        for (let tier = 1; tier <= lastTier; tier++) {
            const r0 = tierRow[tier], r1 = tier === 3 && bandRow >= 0 ? bandRow + bandMax : tierRow[tier] + maxDepth[tier];
            const y = (rowY(r0) + rowY(r1)) / 2;
            const def = tiers.find(t => t.tier === tier) || { labLevel: Math.min(3, tier) };
            const l = text(gutter, `${def.short || 'T' + tier}\n${L('STR_LAB_N', { n: def.labLevel })}`, 12, GUTTER / 2, 0, { color: COLORS.textDim });
            l.cacheMode = Label.CacheMode.CHAR;     // one batch for the tier names; outline instead of bold
            l.enableOutline = true; l.outlineColor = new Color(10, 8, 16, 255); l.outlineWidth = 1;
            this.tierLabels.push({ label: l, y });
        }
        const bg = gutter.addComponent(Graphics);
        bg.fillColor = hex('#15121d');
        bg.rect(0, -(this.viewH - 6) / 2, GUTTER, this.viewH - 6);
        bg.fill();
        bg.fillColor = hex(COLORS.border, 120);
        bg.rect(GUTTER - 2, -(this.viewH - 6) / 2, 2, this.viewH - 6);
        bg.fill();
    }

    private makeNode(t: any, x: number, y: number, color: string) {
        // "Tech_<id>": an empty node at the node position (taps are matched by position; tests find it by name).
        mk('Tech_' + t.id, this.content, x, y, NODE, NODE);
        // Picture: the node icon (research.json "icon"), or a short text for now ("label").
        const size = ConfigMgr.research.iconSize || 96;
        const bg = sprite(this.iconLayer, Assets.frames('sprites/research/tree_node_bg', NODE, NODE)[0] || null, NODE, NODE, x, y);
        const frame = sprite(this.iconLayer, Assets.frames('sprites/research/tree_node_frame', 58, 58)[0] || null, 58, 58, x, y);
        const frames = t.icon ? Assets.frames(t.icon, size, size) : [];
        const icon = frames.length ? sprite(this.iconLayer, frames[0], NODE - 6, NODE - 6, x, y) : null;
        const label = this.nodeText(t.label || t.name.slice(0, 5), 12, x, y + 8);
        label.node.active = !icon;
        // Level on a dark strip at the bottom of the square (the strip is drawn with the node square).
        const level = this.nodeText('', 11, x, y - NODE / 2 + 8);
        const node: TreeNode = { id: t.id, t, x, y, label, level, color, icon, bg, frame };
        this.nodes.push(node);
        this.byId[t.id] = node;
    }

    /** A node text: CHAR cache so every node text shares one glyph texture (one batch); outline instead of bold. */
    private nodeText(str: string, size: number, x: number, y: number): Label {
        const l = text(this.textLayer, str, size, x, y);
        l.cacheMode = Label.CacheMode.CHAR;
        l.enableOutline = true;
        l.outlineColor = new Color(10, 8, 16, 255);
        l.outlineWidth = 1;
        return l;
    }

    // ------------------------------------------------------------------ drawing
    private state(id: string): 'max' | 'open' | 'locked' {
        const t = ConfigMgr.techDef(id);
        const lv = this.rm.techLevel(id);
        if (t.maxLevel && lv >= t.maxLevel) return 'max';
        return this.rm.techLock(id) ? 'locked' : 'open';
    }

    /**
     * Node square: the grayscale band picture (level strip included) tinted with the node color: bands from 22% of
     * the color at the top to the full color. Finished nodes are brightest, open ones a little darker, locked ones
     * grey. Frame: the branch color, darker (white and thicker when selected).
     */
    private drawNode(n: TreeNode) {
        const st = this.state(n.id);
        const base = st === 'locked' ? '#4a4656' : st === 'open' ? shade(n.color, 0.75) : n.color;
        n.bg.color = hex(base);
        const sel = n.id === this.selected;
        n.frame.color = hex(sel ? '#ffffff' : st === 'locked' ? '#2e2b36' : shade(n.color, 0.5));
        const fs = sel ? 60 : 58;
        n.frame.node.getComponent(UITransform)!.setContentSize(fs, fs);
        if (n.icon) n.icon.color = st === 'locked' ? new Color(110, 110, 120, 255) : Color.WHITE;
        n.label.color = hex(st === 'locked' ? '#8a8598' : '#ffffff');
        const lv = this.rm.techLevel(n.id);
        n.level.string = n.t.maxLevel ? `${lv}/${n.t.maxLevel}` : `${lv}`;
        n.level.color = hex(st === 'max' ? '#ffe08a' : st === 'locked' ? '#8a8598' : '#ffffff');
    }

    /** A pooled line sprite: the middle cell of tree_white (no edge blur), or the dashed separator picture. */
    private linkSprite(dash: boolean): Sprite {
        const frame = dash ? Assets.frames('sprites/research/tree_dash', 288, 4)[0] : Assets.frames('sprites/research/tree_white', 2, 2)[4];
        let sp = this.linkPool[this.linkUsed];
        if (!sp) { sp = sprite(this.linkLayer, frame || null, 1, 1); this.linkPool.push(sp); }
        this.linkUsed++;
        sp.spriteFrame = frame || null;
        sp.node.active = true;
        return sp;
    }

    /** Axis-aligned line from (x1, y1) to (x2, y2), `w` px wide (square ends, so corners join). */
    private seg(x1: number, y1: number, x2: number, y2: number, w: number, color: string, alpha = 255) {
        const sp = this.linkSprite(false);
        sp.node.setPosition((x1 + x2) / 2, (y1 + y2) / 2, 0);
        sp.node.getComponent(UITransform)!.setContentSize(Math.abs(x2 - x1) + w, Math.abs(y2 - y1) + w);
        sp.color = hex(color, alpha);
    }

    /** A polyline of axis-aligned segments. */
    private path(pts: number[], w: number, color: string) {
        for (let i = 0; i + 3 < pts.length; i += 2) this.seg(pts[i], pts[i + 1], pts[i + 2], pts[i + 3], w, color);
    }

    private drawLines() {
        // Every column above the awakening line leads to the "requiresAll" node: down to the dashed line, along
        // it, and down into the node. Lit for a finished node; the last part once all are done.
        const gate = this.nodes.find(n => n.t.requiresAll);
        if (gate && this.feeders.length) {
            const busY = this.awakenLineY;
            for (const f of this.feeders) {
                const done = this.rm.techLevel(f.id) >= f.t.maxLevel;
                this.seg(f.x, f.y - NODE / 2, f.x, busY, done ? 3 : 2, done ? f.color : '#5a5468');
            }
            const all = this.rm.research.missingForAll(gate.id).length === 0;
            const xs = this.feeders.map(f => f.x).concat(gate.x);
            const c = all ? gate.color : '#5a5468', w = all ? 3 : 2;
            this.seg(Math.min(...xs), busY, Math.max(...xs), busY, w, c);
            this.seg(gate.x, busY, gate.x, gate.y + NODE / 2, w, c);
        }
        for (const n of this.nodes) {
            if (!n.t.parent) continue;
            const p = this.byId[n.t.parent];
            if (!p) continue;
            const done = this.rm.techLevel(p.id) >= p.t.maxLevel;
            const w = done ? 4 : 2, c = done ? n.color : '#5a5468';
            if (p.x === n.x) { this.seg(p.x, p.y - NODE / 2, n.x, n.y + NODE / 2, w, c); continue; }
            // Down from the parent, across, then down into the child. The across part follows the tier line
            // above the child when the child is in a lower tier, else it runs halfway between the two rows.
            const lineY = n.t.tier !== p.t.tier ? this.tierLineY[n.t.tier] : undefined;
            const midY = lineY !== undefined ? lineY : (p.y + n.y) / 2;
            this.path([p.x, p.y - NODE / 2, p.x, midY, n.x, midY, n.x, n.y + NODE / 2], w, c);
        }
    }

    private refresh() {
        const lab = this.rm.labLevel;
        this.capLabel.string = lab === 0
            ? L('STR_BUILD_LAB_FIRST')
            : L('STR_LAB_TIERS_OPEN', { lv: lab, tiers: lab > 1 ? '1-' + Math.min(3, lab) : '1' }) + (lab < 3 ? L('STR_LAB_UPGRADE_MORE') : '');
        // Lines: redraw everything (tier separators included) so lit connections follow the progress.
        this.linkUsed = 0;
        this.redrawSeparators();
        this.drawLines();
        for (let i = this.linkUsed; i < this.linkPool.length; i++) this.linkPool[i].node.active = false;
        for (const n of this.nodes) this.drawNode(n);
    }

    private separators: number[] = [];
    /** Awakening band: y of its line, and the lowest node of every column above it (they lead to the "requiresAll" node). */
    private awakenLineY = 0;
    private feeders: TreeNode[] = [];
    /** y of the dashed line above each tier (from tier 2). */
    private tierLineY: { [tier: number]: number } = {};
    /** Dashed tier lines: pieces of the dash picture (288 px = 16 dashes each), white at 1/3. */
    private redrawSeparators() {
        for (const y of this.separators) for (let sx = GUTTER; sx < this.treeW; sx += 288) {
            const sp = this.linkSprite(true);
            sp.node.setPosition(sx + 144, y, 0);
            sp.node.getComponent(UITransform)!.setContentSize(288, 4);
            sp.color = hex('#ffffff', 85);
        }
    }

    // ------------------------------------------------------------------ selection
    /**
     * Mending Halo timing for the 3 Halo Spire levels: every "mendEvery" activations, i.e. mendEvery / activations
     * per second (the spire's attack speed with the research and hero buffs: flat + %).
     */
    private mendTiming(): string {
        const def = ConfigMgr.towerDef('halo');
        if (!def) return '';
        const rm = this.rm;
        const parts = def.levels.map((lv: any) => {
            const speed = (lv.attackSpeed + rm.buff('attackSpeedFlat', 'halo')) * (1 + rm.buff('attackSpeed', 'halo') / 100);
            return L('STR_MEND_LEVEL', { lv: lv.level, every: lv.mendEvery, aps: Math.round(speed * 100) / 100, sec: Math.round(lv.mendEvery / speed * 10) / 10, pct: lv.mendPct });
        });
        return L('STR_MEND_NOW', { list: parts.join('; ') });
    }

    /**
     * Tap on a node: it is highlighted and a window tells what it does. A technology that can be researched
     * opens a confirm window with its cost (like an upgrade); a locked or finished one an info window.
     */
    private select(id: string) {
        this.selected = id;
        this.refresh();
        const t = ConfigMgr.techDef(id);
        if (!t) return;
        const rm = this.rm;
        const lv = rm.techLevel(id);
        const endless = ResourceMgr.isEndless(t);
        const info = ConfigMgr.buffInfo(t.buffKey);
        const branch = ((ConfigMgr.research.branches || []) as any[]).find(b => b.id === t.branch);
        const tierDef = ((ConfigMgr.research.tiers || []) as any[]).find(x => x.tier === t.tier);
        const lab = tierDef ? tierDef.labLevel : Math.min(3, t.tier);
        const cap = rm.techCap(id);
        const capText = !endless && cap < t.maxLevel && cap > 0 ? L('STR_TECH_CAP', { n: cap }) : '';
        const maxed = !endless && lv >= t.maxLevel;
        const fx = effectOfTech(t);
        const r2 = (v: number) => Math.round(v * 100) / 100;
        const block = rm.techBlock(id);
        const lvText = (q: any) => L('STR_RI_LV', { lv: rm.techLevel(q.id), max: q.maxLevel });
        // Requirements: Research Lab level, Crystal of Life (Tier 4), the parent node, "requires", "requiresAll".
        const reqs: TechRequirement[] = [{ name: L('STR_RI_LAB', { n: lab }), met: rm.labLevel >= lab, state: L('STR_RI_LAB_NOW', { n: rm.labLevel }) }];
        if (tierDef && tierDef.hiddenUntil) reqs.push({ name: L('STR_RI_CRYSTAL'), met: !rm.research.hidden(t), state: L('STR_RI_NONE_YET') });
        for (const rid of (t.parent ? [t.parent] : []).concat(t.requires || [])) {
            const q = ConfigMgr.techDef(rid);
            if (q) reqs.push({ name: L('STR_RI_MAXED', { name: q.name }), met: rm.techLevel(q.id) >= q.maxLevel, state: lvText(q) });
        }
        if (t.requiresAll) {
            const left = rm.research.missingForAll(t.id);
            reqs.push({ name: L('STR_RI_ALL'), met: left.length === 0, state: L('STR_RI_LEFT', { n: left.length }) });
        }
        // Effect card: what it raises and its numbers now / after the next level / per level.
        const values: TechValue[] = [];
        const per = t.valuePerLevel;
        const plus = (x: number) => (x > 0 ? '+' : '') + r2(x) + info.unit;
        if (t.maxLevel === 1 && !endless) values.push({ value: lv > 0 ? L('STR_RI_ON') : L('STR_RI_OFF'), caption: L('STR_RI_STATUS'), color: lv > 0 ? '#8ff07e' : '#ffb3a8' });
        else if (typeof per === 'number') {
            values.push({ value: lv > 0 ? plus(per * lv) : '-', caption: L('STR_RI_NOW') });
            if (!maxed) values.push({ value: plus(per * (lv + 1)), caption: L('STR_RI_NEXT'), color: '#ffe08a' });
            values.push({ value: plus(per), caption: L('STR_RI_PER_LEVEL'), color: '#c9e6ff' });
        } else values.push({ value: endless ? String(lv) : lv + ' / ' + t.maxLevel, caption: L('STR_RI_LEVEL') });
        const fxDef = fx ? ConfigMgr.towerEffectDef(fx.id) : null, fxTower = fx ? towerOfEffect(fx.id) : null;
        // Details: the long effect texts (their first line names the effect, already on the card).
        let details = techEffectLines(t).filter(l => l !== '');
        if (fxDef && details.length && details[0].indexOf(fxDef.name + ' (') === 0) details[0] = details[0].slice(details[0].indexOf('): ') + 3);
        if (t.buffKey === 'haloMend') details.push(this.mendTiming());
        if (!details.length) details = [t.description];
        const status = maxed ? { text: L('STR_RI_COMPLETED'), color: '#8fe07e' }
            : block ? { text: L('STR_RI_LOCKED'), color: '#ff9a8a' }
            : endless ? { text: L('STR_RI_ENDLESS'), color: '#9fc3d6' }
            : lv > 0 ? { text: L('STR_RI_IN_PROGRESS'), color: '#f2c14e' } : { text: L('STR_RI_AVAILABLE'), color: '#9fc3d6' };
        const size = ConfigMgr.research.iconSize || 96;
        techInfoPopup(this.root, {
            title: t.name,
            where: L('STR_RI_WHERE', { branch: branch ? branch.name : t.branch, tier: tierDef && tierDef.name ? tierDef.name.replace(/ \(.*\)$/, '').replace(/ - .*$/, '') : L('STR_TIER_N', { n: t.tier }), lab }),
            status,
            level: endless ? L('STR_RI_LEVEL_N', { lv }) : L('STR_TI_LEVEL', { lv, max: t.maxLevel }),
            segments: endless ? null : { total: t.maxLevel, done: lv, cap: cap > 0 ? cap : t.maxLevel },
            progressText: endless ? '' : lv + ' / ' + t.maxLevel,
            progressNote: endless ? L('STR_RI_ENDLESS_LV', { lv }) : (capText ? capText.trim().replace(/^\(|\)$/g, '') : undefined),
            requirements: reqs,
            block: !maxed && block ? block : undefined,
            icon: t.icon ? (Assets.frames(t.icon, size, size)[0] || null) : null,
            effectName: fxDef ? fxDef.name : info.name,
            effectSub: fxTower ? L('STR_RI_TOWERS', { name: fxTower.name }) : t.description,
            values,
            note: fx && t.description && t.description.length <= 60 ? t.description : undefined,
            detailsHead: L('STR_RI_HOW'),
            details,
            cost: maxed ? null : rm.techCost(id),
            costLabel: block ? L('STR_NEXT_LEVEL_COST') : L('STR_COST'),
            onResearch: block || maxed ? undefined : () => this.research(id),
        });
    }

    private research(id: string) {
        if (!id) return;
        const err = this.rm.doResearch(id);
        if (err) toast(this.root, err);
        else { toast(this.root, L('STR_RESEARCH_COMPLETE'), true); G.main.playSfx('upgrade'); }
    }

    // ------------------------------------------------------------------ moving around
    private bindInput(view: Node) {
        let moved = 0, pinch = 0;
        view.on(Node.EventType.TOUCH_START, (e: EventTouch) => { e.propagationStopped = true; moved = 0; pinch = 0; }, this);
        view.on(Node.EventType.TOUCH_MOVE, (e: EventTouch) => {
            e.propagationStopped = true;
            // Two fingers: zoom around their middle.
            const all: any[] = (e as any).getAllTouches ? (e as any).getAllTouches() : [];
            if (all.length >= 2) {
                const p0 = all[0].getUILocation(), p1 = all[1].getUILocation();
                const dist = Math.hypot(p0.x - p1.x, p0.y - p1.y);
                if (pinch > 0 && dist > 0) this.zoomAt(this.zoom * dist / pinch, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2);
                pinch = dist;
                moved = 99;
                return;
            }
            const d = e.getUIDelta();
            moved += Math.abs(d.x) + Math.abs(d.y);
            this.panTo(this.panX - d.x, this.panY + d.y);
        }, this);
        view.on(Node.EventType.TOUCH_END, (e: EventTouch) => {
            e.propagationStopped = true;
            if (moved > 8) return;
            const p = e.getUILocation();
            toLocal(this.content, p.x, p.y, this.tmp);
            const hit = this.nodes.find(n => Math.abs(this.tmp.x - n.x) <= NODE / 2 + 4 && Math.abs(this.tmp.y - n.y) <= NODE / 2 + 4);
            if (hit) this.select(hit.id);
        }, this);
        // Mouse wheel: zoom around the pointer.
        view.on(Node.EventType.MOUSE_WHEEL, (e: EventMouse) => {
            const p = e.getUILocation();
            this.zoomAt(this.zoom * (e.getScrollY() > 0 ? 1.1 : 1 / 1.1), p.x, p.y);
        }, this);
        this.view = view;
    }
    private view: Node | null = null;

    /** Scroll position: panX / panY = part of the (zoomed) tree hidden on the left / at the top. */
    private panTo(x: number, y: number) {
        const vw = this.viewW - 6, vh = this.viewH - 6, z = this.zoom;
        this.panX = Math.max(0, Math.min(Math.max(0, this.treeW * z - vw), x));
        this.panY = Math.max(0, Math.min(Math.max(0, this.treeH * z - vh), y));
        this.content.setScale(z, z, 1);
        this.content.setPosition(-vw / 2 - this.panX, vh / 2 + this.panY, 0);
        for (const t of this.tierLabels) t.label.node.setPosition(GUTTER / 2, vh / 2 + this.panY + t.y * z, 0);
    }

    /** Zoom keeping the tree point under (uiX, uiY) in place. */
    private zoomAt(z: number, uiX: number, uiY: number) {
        z = Math.max(this.zoomMin, Math.min(ZOOM_MAX, z));
        if (!this.view) return;
        toLocal(this.view, uiX, uiY, this.tmp);
        const vw = this.viewW - 6, vh = this.viewH - 6;
        const cx = -vw / 2 - this.panX, cy = vh / 2 + this.panY;
        const tx = (this.tmp.x - cx) / this.zoom, ty = (this.tmp.y - cy) / this.zoom;
        this.zoom = z;
        this.panTo(-vw / 2 - (this.tmp.x - tx * z), (this.tmp.y - ty * z) - vh / 2);
    }

    /** Zoom buttons: around the middle of the view. */
    private zoomBy(k: number) {
        const vw = this.viewW - 6, vh = this.viewH - 6, z0 = this.zoom;
        const z = Math.max(this.zoomMin, Math.min(ZOOM_MAX, z0 * k));
        const tx = (this.panX + vw / 2) / z0, ty = (this.panY + vh / 2) / z0;
        this.zoom = z;
        this.panTo(tx * z - vw / 2, ty * z - vh / 2);
    }

    /** Branch button: that branch in the middle of the view. */
    private showBranch(id: string) {
        const vw = this.viewW - 6;
        this.panTo(this.branchX[id] * this.zoom - vw / 2, 0);
    }

    private centerOn(n: TreeNode) {
        const vw = this.viewW - 6, vh = this.viewH - 6;
        this.panTo(n.x * this.zoom - vw / 2, -n.y * this.zoom - vh / 2);
    }

    destroy() {
        this.unsubscribe();
        for (const c of this.hidden) if (isValid(c)) c.active = true;
        this.hidden.length = 0;
        this.root.destroy();
    }
}
