import { ConfigMgr } from '../ConfigMgr';
import { BuildingSave, TowerSave } from '../GameTypes';

/**
 * Geometry rules for placing buildings inside the castle and towers in the
 * defense area. Pure functions on save data (no state of their own).
 */
export class Placement {
    // ------------------------------------------------------------------ castle buildings
    /** Build area in castle-world pixels (map pixels * map scale). */
    static castleArea(): { x: number; y: number; width: number; height: number } {
        const m = ConfigMgr.building.map;
        const a = m.buildArea, s = m.scale || 1;
        return { x: a.x * s, y: a.y * s, width: a.width * s, height: a.height * s };
    }

    static castleCenter(): { x: number; y: number } {
        const a = Placement.castleArea();
        return { x: Math.round(a.x + a.width / 2), y: Math.round(a.y + a.height / 2) };
    }

    /** Side of the square footprint of a building in castle-world pixels. */
    static buildingSize(id: string): number {
        const def = ConfigMgr.buildingDef(id);
        return ((def && def.footprint) || 128) * (ConfigMgr.building.map.buildingScale || 1);
    }

    /** True when the footprint centered on (x,y) is inside the build area and touches no other building. */
    static placementOk(list: BuildingSave[], id: string, x: number, y: number, ignoreUid: number): boolean {
        const a = Placement.castleArea();
        const half = Placement.buildingSize(id) / 2;
        if (x - half < a.x || x + half > a.x + a.width || y - half < a.y || y + half > a.y + a.height) return false;
        const gap = ConfigMgr.building.map.minGap || 0;
        for (const b of list) {
            if (b.uid === ignoreUid) continue;
            const reach = half + Placement.buildingSize(b.id) / 2 + gap;
            if (Math.abs(b.x - x) < reach && Math.abs(b.y - y) < reach) return false;
        }
        return true;
    }

    /** First free position on rings around the base (used when a saved position is not valid). */
    static freeSpot(list: BuildingSave[], id: string): { x: number; y: number } | null {
        const c = Placement.castleCenter();
        const step = Placement.buildingSize(id) + (ConfigMgr.building.map.minGap || 0) + 16;
        for (let ring = 1; ring < 12; ring++) {
            for (let iy = -ring; iy <= ring; iy++) {
                for (let ix = -ring; ix <= ring; ix++) {
                    if (Math.max(Math.abs(ix), Math.abs(iy)) !== ring) continue;
                    const x = c.x + ix * step, y = c.y + iy * step;
                    if (Placement.placementOk(list, id, x, y, 0)) return { x, y };
                }
            }
        }
        return null;
    }

    // ------------------------------------------------------------------ defense towers
    /** True when (x,y) is inside the defense area, clear of the wall and of every other tower. */
    static towerSpotOk(list: TowerSave[], x: number, y: number, ignoreUid: number): boolean {
        const bf = ConfigMgr.tower.battlefield;
        const a = bf.constructionArea;
        if (x < a.x || x > a.x + a.width || y < a.y || y > a.y + a.height) return false;
        if (x + bf.towerMinSpacing / 2 > bf.wall.x) return false; // must not touch the wall
        for (const t of list) {
            if (t.uid === ignoreUid) continue;
            const dx = t.x - x, dy = t.y - y;
            if (dx * dx + dy * dy < bf.towerMinSpacing * bf.towerMinSpacing) return false;
        }
        return true;
    }

    /** Valid position closest to (x,y); used when a saved tower no longer fits the defense area. */
    static nearestTowerSpot(list: TowerSave[], x: number, y: number): { x: number; y: number } | null {
        const bf = ConfigMgr.tower.battlefield;
        const a = bf.constructionArea;
        const step = Math.max(4, Math.round(bf.towerMinSpacing / 4));
        let best: { x: number; y: number } | null = null;
        let bestD = Infinity;
        for (let py = a.y; py <= a.y + a.height; py += step) {
            for (let px = a.x; px <= a.x + a.width; px += step) {
                const d = (px - x) * (px - x) + (py - y) * (py - y);
                if (d < bestD && Placement.towerSpotOk(list, px, py, 0)) { bestD = d; best = { x: px, y: py }; }
            }
        }
        return best;
    }

    // ------------------------------------------------------------------ ballista slots
    /** Fixed ballista spots (tower.json battlefield.ballistaSlots, foot of the tower). */
    static ballistaSlots(): Array<{ x: number; y: number }> { return ConfigMgr.tower.battlefield.ballistaSlots || []; }

    /** Index of the slot at (x,y) (a few px of tolerance), or -1. */
    static ballistaSlotAt(x: number, y: number): number {
        return Placement.ballistaSlots().findIndex(s => Math.abs(s.x - x) <= 4 && Math.abs(s.y - y) <= 4);
    }

    /** True when no tower stands on this slot. */
    static ballistaSlotFree(list: TowerSave[], i: number, ignoreUid = 0): boolean {
        const s = Placement.ballistaSlots()[i];
        return !!s && !list.some(t => t.uid !== ignoreUid && Math.abs(t.x - s.x) <= 4 && Math.abs(t.y - s.y) <= 4);
    }

    /** The free slot at (x,y), else the first free slot, else null (loading a save). */
    static ballistaSlot(list: TowerSave[], x: number, y: number): { x: number; y: number } | null {
        const slots = Placement.ballistaSlots();
        const at = Placement.ballistaSlotAt(x, y);
        if (at >= 0 && Placement.ballistaSlotFree(list, at)) return { x: slots[at].x, y: slots[at].y };
        const i = slots.findIndex((_s, k) => Placement.ballistaSlotFree(list, k));
        return i >= 0 ? { x: slots[i].x, y: slots[i].y } : null;
    }

    // ------------------------------------------------------------------ grid placement (rows and columns)
    /**
     * Castle grid: square cells of building.json map "gridCell" castle-world px (default: building footprint + minGap), lined up
     * with the center of the Base, so the buildings stand in rows and columns.
     */
    static castleGrid(): { cell: number; ox: number; oy: number } {
        const m = ConfigMgr.building.map;
        const cell = m.gridCell || Placement.buildingSize('farm') + (m.minGap || 0);
        const c = Placement.castleCenter();
        return { cell, ox: c.x, oy: c.y };
    }

    /** Centers of the castle grid cells where a building of this id fits inside the build area. */
    static castleGridPoints(id = 'farm'): Array<{ x: number; y: number }> {
        const a = Placement.castleArea(), g = Placement.castleGrid(), half = Placement.buildingSize(id) / 2;
        const out: Array<{ x: number; y: number }> = [];
        const i0 = Math.ceil((a.x + half - g.ox) / g.cell), i1 = Math.floor((a.x + a.width - half - g.ox) / g.cell);
        const j0 = Math.ceil((a.y + half - g.oy) / g.cell), j1 = Math.floor((a.y + a.height - half - g.oy) / g.cell);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push({ x: g.ox + i * g.cell, y: g.oy + j * g.cell });
        return out;
    }

    /** The castle grid cell nearest to (x,y). */
    static snapBuilding(id: string, x: number, y: number): { x: number; y: number } {
        return Placement.nearest(Placement.castleGridPoints(id), x, y) || { x, y };
    }

    /**
     * Defense area grid (tower.json battlefield "grid": cols x rows square cells, 6 x 6 = the 36 towers): the
     * biggest square cells that fit in the construction area (clear of the wall), centered in it.
     * ox / oy: bottom-left corner of the grid; footY: height of a tower's foot above the bottom of its cell.
     */
    static towerGrid(): { cols: number; rows: number; cell: number; ox: number; oy: number; footY: number } {
        const bf = ConfigMgr.tower.battlefield, a = bf.constructionArea, g = bf.grid || {};
        const cols = g.cols || 6, rows = g.rows || 6;
        const right = Math.min(a.x + a.width, bf.wall.x - bf.towerMinSpacing / 2);
        const cell = Math.max(bf.towerMinSpacing, Math.floor(Math.min((right - a.x) / cols, a.height / rows)));
        const ox = Math.round(a.x + ((right - a.x) - cols * cell) / 2), oy = Math.round(a.y + (a.height - rows * cell) / 2);
        return { cols, rows, cell, ox, oy, footY: g.footY == null ? 6 : g.footY };
    }

    /** Tower spots of the grid: the foot of a tower centered in its cell (middle of the cell, near its bottom). */
    static towerGridPoints(): Array<{ x: number; y: number }> {
        const g = Placement.towerGrid();
        const out: Array<{ x: number; y: number }> = [];
        for (let j = 0; j < g.rows; j++) for (let i = 0; i < g.cols; i++) out.push({ x: Math.round(g.ox + (i + 0.5) * g.cell), y: g.oy + j * g.cell + g.footY });
        return out;
    }

    /** Lines of the tower grid: the borders of its cells, as segments [x1, y1, x2, y2]. */
    static towerGridLines(): number[][] {
        const g = Placement.towerGrid(), w = g.cols * g.cell, h = g.rows * g.cell;
        const out: number[][] = [];
        for (let i = 0; i <= g.cols; i++) out.push([g.ox + i * g.cell, g.oy, g.ox + i * g.cell, g.oy + h]);
        for (let j = 0; j <= g.rows; j++) out.push([g.ox, g.oy + j * g.cell, g.ox + w, g.oy + j * g.cell]);
        return out;
    }

    /** The defense area grid point nearest to (x,y). */
    static snapTower(x: number, y: number): { x: number; y: number } {
        return Placement.nearest(Placement.towerGridPoints(), x, y) || { x, y };
    }

    /**
     * Faint guide lines of a grid: the borders between its cells (half a cell around every point), as segments
     * [x1, y1, x2, y2] spanning the whole grid.
     */
    static gridLines(points: Array<{ x: number; y: number }>, cx: number, cy: number): number[][] {
        if (!points.length) return [];
        const xs = Array.from(new Set(points.map(p => p.x))).sort((a, b) => a - b);
        const ys = Array.from(new Set(points.map(p => p.y))).sort((a, b) => a - b);
        const x0 = xs[0] - cx / 2, x1 = xs[xs.length - 1] + cx / 2, y0 = ys[0] - cy / 2, y1 = ys[ys.length - 1] + cy / 2;
        const out: number[][] = [];
        for (const x of xs) out.push([x - cx / 2, y0, x - cx / 2, y1]);
        out.push([x1, y0, x1, y1]);
        for (const y of ys) out.push([x0, y - cy / 2, x1, y - cy / 2]);
        out.push([x0, y1, x1, y1]);
        return out;
    }

    private static nearest(points: Array<{ x: number; y: number }>, x: number, y: number): { x: number; y: number } | null {
        let best: { x: number; y: number } | null = null, bd = Infinity;
        for (const p of points) { const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y); if (d < bd) { bd = d; best = p; } }
        return best;
    }
}
