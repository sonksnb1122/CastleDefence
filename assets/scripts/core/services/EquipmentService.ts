import { ConfigMgr } from '../ConfigMgr';
import { L } from '../Loc';
import { Cost, EquipItem } from '../GameTypes';
import type { ResourceMgr } from '../ResourceMgr';

/**
 * Hero equipment (equipment.json, user design v2): Raw Gemstones, crafting, the storage (lock, sell), wearing.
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
        if (this.count >= this.capacity) return L('STR_ST_FULL');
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

    // ------------------------------------------------------------------ storage
    /** Most pieces kept (equipment.json storage.capacity). */
    get capacity(): number { const s = ConfigMgr.equipment.storage; return (s && s.capacity) || 200; }

    /** Pieces in the storage (worn ones included). */
    get count(): number { return (this.rm.data.items || []).length; }

    /** Lock / unlock a piece (a locked piece cannot be sold). */
    toggleLock(uid: number) {
        const it = this.item(uid);
        if (!it) return;
        if (it.locked) delete it.locked; else it.locked = true;
        this.rm.notify();
    }

    /** What selling a piece gives back: sellRefund % of the gold and material of its crafting cost (no gems). */
    sellValue(uid: number): Cost {
        const it = this.item(uid), def = it ? ConfigMgr.equipItem(it.id) : null, out: Cost = {};
        const s = ConfigMgr.equipment.storage, pct = s && typeof s.sellRefund === 'number' ? s.sellRefund : 50;
        if (def) for (const k in def.cost) if (!this.isGem(k)) { const v = Math.floor(def.cost[k] * pct / 100); if (v > 0) out[k] = v; }
        return out;
    }

    /** Why a piece cannot be sold (locked, worn, in combat), or null. */
    sellBlock(uid: number): string | null {
        const it = this.item(uid);
        if (!it) return L('STR_ERR_NO_TARGET');
        if (!this.rm.isPreparation) return L('STR_EQ_NOT_IN_COMBAT');
        if (it.locked) return L('STR_ST_LOCKED');
        if (this.wornBy(uid)) return L('STR_ST_WORN');
        return null;
    }

    /** Sell a piece: it leaves the storage, sellValue is given back. Error text or null. */
    sell(uid: number): string | null {
        const err = this.sellBlock(uid);
        if (err) return err;
        const back = this.sellValue(uid);
        this.rm.data.items = this.rm.data.items!.filter(i => i.uid !== uid);
        this.rm.add(back);
        this.rm.notify();
        return null;
    }

    // ------------------------------------------------------------------ wearing (part 2)
    /** A crafted piece by uid. */
    item(uid: number): EquipItem | null { return (this.rm.data.items || []).find(i => i.uid === uid) || null; }

    /** The 6-star hero wearing a piece, or null. */
    wornBy(uid: number): string | null {
        const six = this.rm.data.heroSix || {};
        for (const h in six) for (const k in six[h].equipment) if (six[h].equipment[k] === uid) return h;
        return null;
    }

    /** What a hero wears: slot -> piece (null = empty). */
    worn(heroId: string): { [slot: string]: EquipItem | null } {
        const six = this.rm.heroes.sixData(heroId), out: { [slot: string]: EquipItem | null } = {};
        for (const k of ConfigMgr.equipment.slots as string[]) out[k] = six && six.equipment[k] ? this.item(six.equipment[k]!) : null;
        return out;
    }

    /** Pieces of a slot in the inventory (worn or not). */
    piecesOf(slot: string): EquipItem[] {
        return (this.rm.data.items || []).filter(i => { const d = ConfigMgr.equipItem(i.id); return d && d.slot === slot; });
    }

    /**
     * Put a piece on a 6-star hero (between waves): it takes the piece's slot (the piece there goes back to the
     * inventory); a piece worn by another hero moves. Error text or null.
     */
    equip(heroId: string, uid: number): string | null {
        const six = this.rm.heroes.sixData(heroId);
        if (!six) return L('STR_ERR_NEED_6_STARS');
        if (!this.rm.isPreparation) return L('STR_EQ_NOT_IN_COMBAT');
        const it = this.item(uid), def = it ? ConfigMgr.equipItem(it.id) : null;
        if (!def) return L('STR_ERR_NO_TARGET');
        const other = this.wornBy(uid);
        if (other && other !== heroId) this.rm.heroes.sixData(other)!.equipment[def.slot] = null;
        six.equipment[def.slot] = uid;
        this.rm.notify();
        return null;
    }

    /** Take the piece off a slot (it goes back to the inventory). */
    unequip(heroId: string, slot: string) {
        const six = this.rm.heroes.sixData(heroId);
        if (!six || !this.rm.isPreparation) return;
        six.equipment[slot] = null;
        this.rm.notify();
    }

    /**
     * Sets on a hero: pieces worn per set, most first. A set bonus works from 3 pieces (3/5) and its second bonus
     * at 5 pieces (5/5); 4 pieces keep the 3/5 bonus. (They act in combat from part 3.)
     */
    setCounts(heroId: string): Array<{ set: string; count: number }> {
        const n: { [set: string]: number } = {};
        const w = this.worn(heroId);
        for (const k in w) { const it = w[k]; const d = it ? ConfigMgr.equipItem(it.id) : null; if (d) n[d.set] = (n[d.set] || 0) + 1; }
        return Object.keys(n).map(set => ({ set, count: n[set] })).sort((a, b) => b.count - a.count);
    }
}
