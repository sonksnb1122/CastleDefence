import { ConfigMgr } from '../ConfigMgr';
import { L } from '../Loc';
import { Cost, EquipItem } from '../GameTypes';
import type { ResourceMgr } from '../ResourceMgr';

/**
 * Hero equipment (equipment.json, user design v2), part 1: Raw Gemstones, crafting and the inventory.
 * A crafting cost mixes Raw Gemstones (data.gems) and resources (material, gold). Equipping, the stats in combat
 * and the set bonuses come in the next parts.
 */
export class EquipmentService {
    constructor(private rm: ResourceMgr) { }

    /** Raw Gemstone kinds, in order (ruby, sapphire, emerald, amethyst, topaz, aquamarine). */
    get gemKinds(): string[] { return ConfigMgr.equipment.gems; }

    gem(kind: string): number { return (this.rm.data.gems && this.rm.data.gems[kind]) || 0; }

    addGems(g: { [kind: string]: number }) {
        const d = this.rm.data;
        if (!d.gems) d.gems = {};
        for (const k in g) d.gems[k] = Math.max(0, (d.gems[k] || 0) + g[k]);
    }

    /** Is k a Raw Gemstone (and not a resource) in a crafting cost? */
    isGem(k: string): boolean { return this.gemKinds.indexOf(k) >= 0; }

    /** Have / need of every part of an item's crafting cost. */
    costParts(itemId: string): Array<{ key: string; need: number; have: number }> {
        const it = ConfigMgr.equipItem(itemId);
        if (!it) return [];
        return Object.keys(it.cost).map(k => ({ key: k, need: it.cost[k], have: this.isGem(k) ? this.gem(k) : Math.floor(this.rm.get(k)) }));
    }

    canCraft(itemId: string): boolean { return this.costParts(itemId).every(p => p.have >= p.need); }

    /** Crafted pieces of an item id. */
    owned(itemId: string): EquipItem[] { return (this.rm.data.items || []).filter(i => i.id === itemId); }

    /** Craft an item: pays the gems + resources, adds the piece to the inventory. Error text or null. */
    craft(itemId: string): string | null {
        const it = ConfigMgr.equipItem(itemId);
        if (!it) return L('STR_ERR_NO_TARGET');
        if (!this.rm.isPreparation) return L('STR_EQ_NOT_IN_COMBAT');
        if (!this.canCraft(itemId)) return L('STR_NOT_ENOUGH');
        const res: Cost = {}, gems: { [k: string]: number } = {};
        for (const k in it.cost) { if (this.isGem(k)) gems[k] = -it.cost[k]; else res[k] = it.cost[k]; }
        const d = this.rm.data;
        if (!d.items) d.items = [];
        this.addGems(gems);
        this.rm.spend(res);
        d.items.push({ uid: d.nextItemUid || 1, id: itemId });
        d.nextItemUid = (d.nextItemUid || 1) + 1;
        this.rm.notify();
        return null;
    }

    /**
     * Raw Gemstones dropped by an enemy (equipment.json "gemDrop"): mutants mutantChance % for 1 gem; bosses
     * bossMin..bossMax gems + 1 per bossPerWaves waves. Random kinds. Returns what dropped (may be empty).
     */
    rollDrop(kind: 'boss' | 'mutant', wave: number, rnd: () => number = Math.random): { [gem: string]: number } {
        const g = ConfigMgr.equipment.gemDrop || {};
        let n = 0;
        if (kind === 'boss') n = (g.bossMin || 0) + Math.floor(rnd() * ((g.bossMax || 0) - (g.bossMin || 0) + 1)) + (g.bossPerWaves > 0 ? Math.floor(wave / g.bossPerWaves) : 0);
        else if (rnd() * 100 < (g.mutantChance || 0)) n = 1;
        const out: { [gem: string]: number } = {};
        for (let i = 0; i < n; i++) { const k = this.gemKinds[Math.floor(rnd() * this.gemKinds.length)]; out[k] = (out[k] || 0) + 1; }
        return out;
    }
}
