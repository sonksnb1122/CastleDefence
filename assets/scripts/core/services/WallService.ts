import { L } from '../Loc';
import { ConfigMgr } from '../ConfigMgr';
import { Cost, DamageType } from '../GameTypes';
import type { ResourceMgr } from '../ResourceMgr';

/** The castle wall: max HP and defense (buffs included), damage and repairs. */
export class WallService {
    constructor(private rm: ResourceMgr) {}

    /** Max HP: base + flat research, then the % buffs (research, heroes) and the equipment "towerHp" (added). */
    maxHp(): number {
        return Math.floor((ConfigMgr.building.wall.hp + this.rm.buff('wallHpFlat')) * (1 + (this.rm.buff('wallHp') + this.rm.equipment.wallStat('towerHp')) / 100));
    }

    def(type: DamageType): number {
        const w = ConfigMgr.building.wall;
        const base = type === 'physic' ? w.physicDef : w.magicDef;
        // Runic Plating (Crystal of Life tier, "wallDefPlus") adds above the max of Wall Plating, up to maxDefPlus.
        return Math.min(w.maxDefPlus || w.maxDef, Math.min(w.maxDef, base + this.rm.buff('wallDef')) + this.rm.buff('wallDefPlus'));
    }

    /**
     * Damage left of a hit on the wall (or a Halo shield) with this defense: DEF points come off the damage
     * (damage - DEF); with the research Spirit of Guardian ("wallGuardian") DEF is a % (damage x (1 - DEF / 100)).
     */
    static afterDef(raw: number, def: number, guardian: boolean): number {
        return Math.max(0, Math.floor(guardian ? raw * (1 - def / 100) : raw - def));
    }

    /** Damage a hit of `raw` would leave on the wall now (player's defense and Spirit of Guardian). */
    afterDef(raw: number, type: DamageType): number { return WallService.afterDef(raw, this.def(type), this.rm.buff('wallGuardian') > 0); }

    /** Apply damage to the wall. Returns true when the wall is destroyed. */
    damage(amount: number): boolean {
        const d = this.rm.data;
        d.wallHp = Math.max(0, d.wallHp - amount);
        return d.wallHp <= 0;
    }

    repairCost(): Cost {
        const missing = this.maxHp() - this.rm.data.wallHp;
        const wall = ConfigMgr.building.wall;
        const per = wall.repairCostPerHp || {};
        // Repairs get more expensive with every Base level (wall.repairCostMul, one value per level).
        const muls: number[] = wall.repairCostMul || [];
        const mul = muls.length ? muls[Math.min(muls.length, this.rm.baseLevel) - 1] : 1;
        // Research "Masonry Guild" makes repairs cheaper (at most -90%).
        const discount = 1 - Math.min(90, this.rm.buff('wallRepairCostReduce')) / 100;
        const out: Cost = {};
        for (const k in per) out[k] = Math.ceil(missing * per[k] * mul * discount);
        return out;
    }

    /** Research "Self-Mending Stone": the wall gets back a part of its max HP after each wave. */
    regenAfterWave() {
        const pct = this.rm.buff('wallRegen');
        const d = this.rm.data;
        if (pct > 0 && d.wallHp > 0) d.wallHp = Math.min(this.maxHp(), d.wallHp + Math.floor(this.maxHp() * pct / 100));
        this.haloMendAfterWave();
    }

    /**
     * Research "Mending Halo", out of combat: after each wave every Halo Spire restores "mendAfterWavePct" % of
     * the wall max HP (tower.json, 5 / 10 / 15% at Lv 1 / 2 / 3), never above the max.
     */
    haloMendAfterWave() {
        const d = this.rm.data;
        if (!(this.rm.buff('haloMend') > 0) || d.wallHp <= 0) return;
        const max = this.maxHp();
        for (const t of d.towers) {
            if (t.id !== 'halo') continue;
            const lv = ConfigMgr.towerLevel('halo', t.level);
            const p = (lv && lv.mendAfterWavePct) || 0;
            if (p > 0) d.wallHp = Math.min(max, d.wallHp + Math.floor(max * p / 100));
        }
    }

    repair(): string | null {
        const rm = this.rm;
        if (!rm.isPreparation) return L('STR_ERR_REPAIR_COMBAT');
        if (rm.data.wallHp >= this.maxHp()) return L('STR_ERR_WALL_FULL');
        const cost = this.repairCost();
        if (!rm.canAfford(cost)) return L('STR_NOT_ENOUGH');
        rm.data.wallHp = this.maxHp();
        rm.spend(cost);
        return null;
    }

    /**
     * Run a change that may raise the max HP (research, heroes) so the wall
     * keeps the HP it gained.
     */
    keepGain(change: () => void) {
        const before = this.maxHp();
        change();
        this.rm.data.wallHp += Math.max(0, this.maxHp() - before);
    }
}
