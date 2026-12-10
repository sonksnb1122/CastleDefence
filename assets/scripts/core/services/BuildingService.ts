import { L } from '../Loc';
import { ConfigMgr } from '../ConfigMgr';
import { BuildingSave, Cost } from '../GameTypes';
import type { ResourceMgr } from '../ResourceMgr';
import { Placement } from '../state/Placement';

/** Buildings inside the castle: limits, production, build / upgrade / move / destroy. */
export class BuildingService {
    constructor(private rm: ResourceMgr) {}

    private get list(): BuildingSave[] { return this.rm.data.buildings; }

    building(uid: number): BuildingSave | null {
        for (const b of this.list) if (b.uid === uid) return b;
        return null;
    }

    get baseLevel(): number {
        for (const b of this.list) if (b.id === 'base') return b.level;
        return 1;
    }

    count(id: string): number { return this.list.filter(b => b.id === id).length; }

    maxCount(id: string): number {
        const def = ConfigMgr.buildingDef(id);
        if (!def || !def.buildable) return 0;
        return (def.maxCountBase || 0) + (def.maxCountPerBaseLevel || 0) * this.baseLevel;
    }

    canPlace(id: string, x: number, y: number, ignoreUid = 0): boolean {
        return !!ConfigMgr.buildingDef(id) && Placement.placementOk(this.list, id, x, y, ignoreUid);
    }

    /**
     * Production % from Master Builder 3/5 (production set, setRules productionPct by the lowest rarity of its
     * pieces) of the hero deployed in a building (not the Base, not the Research Lab).
     */
    equipProductionPct(b: BuildingSave): number {
        if (b.id === 'base' || b.id === 'research') return 0;
        const eq = this.rm.equipment, s = eq.setInfo('building', b.uid, 'production_builder');
        if (!s.b3) return 0;
        const v = eq.setRule('production_builder').productionPct;
        return Array.isArray(v) ? v[Math.min(v.length - 1, s.low)] : v || 0;
    }

    /**
     * Production of one building per wave, buffs included; the set % of its hero (equipProductionPct) is added to
     * its production % buffs, then the "prodMul" of its pieces multiplies it (not the Base, not the Research Lab).
     * Golden Age (5/5) is rolled when the wave pays (ResourceMgr.completeWave).
     */
    production(b: BuildingSave): Cost {
        const lv = ConfigMgr.buildingLevel(b.id, b.level);
        const out: Cost = {};
        if (lv && lv.production) {
            const eq = this.equipProductionPct(b), mul = this.rm.equipment.buildingProdMul(b.uid);
            for (const r in lv.production) out[r] = Math.floor((lv.production[r] + this.rm.buff(r + 'ProductionFlat')) * (1 + (this.rm.buff(r + 'Production') + eq) / 100) * mul);
        }
        return out;
    }

    upgradeCost(b: BuildingSave): Cost | null {
        const next = ConfigMgr.buildingLevel(b.id, b.level + 1);
        return next ? next.cost : null;
    }

    /** Part of a cost given back when something is destroyed. */
    refund(cost: Cost): Cost {
        const rate = ConfigMgr.building.destroyRefundRate;
        const out: Cost = {};
        for (const k in cost) out[k] = Math.floor(cost[k] * rate);
        return out;
    }

    /** A building that needs research first (building.json "unlockKey" / "unlockTech", e.g. Forge): why, or null. */
    buildLock(id: string): string | null {
        const def = ConfigMgr.buildingDef(id);
        if (!def || !def.unlockKey || this.rm.buff(def.unlockKey) > 0) return null;
        const t = def.unlockTech ? ConfigMgr.techDef(def.unlockTech) : null;
        return L('STR_ERR_RESEARCH_FIRST', { name: t ? t.name : def.name });
    }

    /** Each mutating operation returns null on success or a reason string. */
    build(id: string, x: number, y: number): string | null {
        const rm = this.rm;
        const def = ConfigMgr.buildingDef(id);
        if (!rm.isPreparation) return L('STR_NO_BUILD_IN_COMBAT');
        if (!def || !def.buildable) return L('STR_ERR_CANNOT_BUILD');
        const lock = this.buildLock(id);
        if (lock) return lock;
        if (this.count(id) >= this.maxCount(id)) return L('STR_ERR_BUILD_LIMIT', { name: def.name });
        if (!this.canPlace(id, x, y)) return L('STR_ERR_INVALID_POS');
        const cost = def.levels[0].cost;
        if (!rm.canAfford(cost)) return L('STR_NOT_ENOUGH');
        this.list.push({ uid: rm.nextUid(), id, level: 1, x: Math.round(x), y: Math.round(y) });
        rm.spend(cost);
        return null;
    }

    upgrade(uid: number): string | null {
        const rm = this.rm;
        const b = this.building(uid);
        if (!rm.isPreparation) return L('STR_ERR_UPGRADE_COMBAT');
        if (!b) return L('STR_ERR_BUILDING_NOT_FOUND');
        const cost = this.upgradeCost(b);
        if (!cost) return L('STR_ALREADY_MAX');
        if (b.id !== 'base' && b.level >= this.baseLevel) return L('STR_ERR_UPGRADE_BASE');
        if (!rm.canAfford(cost)) return L('STR_NOT_ENOUGH');
        b.level++;
        rm.spend(cost);
        return null;
    }

    move(uid: number, x: number, y: number): string | null {
        const b = this.building(uid);
        if (!this.rm.isPreparation) return L('STR_ERR_MOVE_COMBAT');
        if (!b) return L('STR_ERR_BUILDING_NOT_FOUND');
        if (ConfigMgr.buildingDef(b.id).fixed) return L('STR_ERR_CANNOT_MOVE');
        if (!this.canPlace(b.id, x, y, uid)) return L('STR_ERR_INVALID_POS');
        b.x = Math.round(x); b.y = Math.round(y);
        this.rm.notify();
        return null;
    }

    destroy(uid: number): string | null {
        const b = this.building(uid);
        if (!this.rm.isPreparation) return L('STR_ERR_DESTROY_COMBAT');
        if (!b) return L('STR_ERR_BUILDING_NOT_FOUND');
        const def = ConfigMgr.buildingDef(b.id);
        if (def.fixed) return L('STR_ERR_CANNOT_DESTROY');
        this.list.splice(this.list.indexOf(b), 1);
        this.rm.add(this.refund(def.levels[0].cost)); // only the construction cost is refunded
        return null;
    }
}
