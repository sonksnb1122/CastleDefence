import { ConfigMgr } from '../ConfigMgr';
import { L } from '../Loc';
import { Cost, EquipItem } from '../GameTypes';
import type { ResourceMgr } from '../ResourceMgr';

/**
 * Hero equipment (equipment.json, user design v2): Raw Gemstones, crafting, the storage (lock, dismantle), wearing.
 * A crafting cost mixes Raw Gemstones (data.gems) and resources (material, gold). The stats of the pieces work
 * where their hero is deployed when the place suits them (placeStats); the wall stats work for the whole castle
 * (wallStat). Set bonuses come in part 3b.
 */
export class EquipmentService {
    constructor(private rm: ResourceMgr) { }

    /** placeStats results, cleared when the buffs change (equip / deploy invalidate them) or another save is loaded. */
    private statCache: { [key: string]: { [stat: string]: number } } = {};
    private statRev = -1;
    private statData: any = null;

    /** Stat keys that work on the wall (whole castle) instead of the tower they are deployed in. */
    static readonly WALL_STATS = ['towerHp', 'towerDamageTaken', 'buildingDamageTaken', 'knockbackResist', 'effectResist', 'towerDebuffDuration'];

    /** Does a piece of this target ("crossbow", "halo", "production", ...) work in this tower / building? */
    suits(target: string, kind: 'tower' | 'building', uid: number): boolean {
        if (kind === 'tower') { const t = this.rm.data.towers.find(x => x.uid === uid); return !!t && t.id === target; }
        // The production set works in every castle building (Farm, Lumber & Quarry, Research Lab); its production
        // stats only change buildings that produce something.
        return target === 'production' && this.rm.data.buildings.some(x => x.uid === uid);
    }

    /**
     * Equipment stats at a tower / building: the stats of the pieces worn by the hero deployed there whose target
     * suits the place, summed by key (wall stats included; they are read through wallStat). Empty without a hero.
     */
    placeStats(kind: 'tower' | 'building', uid: number): { [stat: string]: number } {
        const rev = this.rm.buffs.revision;
        if (rev !== this.statRev || this.rm.data !== this.statData) { this.statCache = {}; this.statRev = rev; this.statData = this.rm.data; }
        const key = kind + ':' + uid;
        let out = this.statCache[key];
        if (out) return out;
        out = {};
        const hero = this.rm.heroes.heroAt(kind, uid);
        if (hero) {
            const w = this.worn(hero);
            for (const k in w) {
                const it = w[k], d = it ? ConfigMgr.equipItem(it.id) : null;
                if (!d || !this.suits(d.target, kind, uid)) continue;
                for (const s of d.stats) out[s.key] = (out[s.key] || 0) + s.value;
            }
        }
        this.statCache[key] = out;
        return out;
    }

    /**
     * Set pieces worn at a tower / building by its deployed hero (only pieces that suit it): set id -> count.
     * Bonus tiers: setTier.
     */
    placeSets(kind: 'tower' | 'building', uid: number): { [set: string]: number } {
        const st = this.placeStats(kind, uid);   // refreshes the cache revision
        void st;
        const key = 'sets:' + kind + ':' + uid;
        let out = this.statCache[key];
        if (out) return out;
        out = {};
        const hero = this.rm.heroes.heroAt(kind, uid);
        if (hero) {
            const w = this.worn(hero);
            for (const k in w) {
                const it = w[k], d = it ? ConfigMgr.equipItem(it.id) : null;
                if (d && this.suits(d.target, kind, uid)) out[d.set] = (out[d.set] || 0) + 1;
            }
        }
        this.statCache[key] = out;
        return out;
    }

    /** equipment.json setRules of a set (numbers of its bonuses). */
    setRule(set: string): any { const r = ConfigMgr.equipment && ConfigMgr.equipment.setRules; return (r && r[set]) || {}; }

    /**
     * Research Lab with a production hero (research is bought at once and has no energy): research cost -% from
     * the pieces (productionSpeed + resourceYield), Prosperity Engine (3/5: labCostPct, and labCorePct on Energy
     * Cores) and Golden Age (5/5: labCostPct5 more). The best Research Lab counts.
     */
    researchDiscount(): { cost: number; core: number } {
        let best = { cost: 0, core: 0 };
        for (const b of this.rm.data.buildings) {
            if (b.id !== 'research') continue;
            const q = this.placeStats('building', b.uid), tier = this.setTier('building', b.uid, 'production_builder'), r = this.setRule('production_builder');
            const cost = (q.productionSpeed || 0) + (q.resourceYield || 0) + (tier >= 3 ? r.labCostPct || 10 : 0) + (tier >= 5 ? r.labCostPct5 || 5 : 0);
            const core = tier >= 3 ? r.labCorePct || 5 : 0;
            if (cost + core > best.cost + best.core) best = { cost, core };
        }
        return best;
    }

    /** Bonus tier of a set at a place: 5 (5/5 and 3/5 bonuses), 3 (3/5 bonus) or 0. */
    setTier(kind: 'tower' | 'building', uid: number, set: string): number {
        const n = this.placeSets(kind, uid)[set] || 0;
        return n >= 5 ? 5 : n >= 3 ? 3 : 0;
    }

    /** A wall stat summed over every deployed hero (only the pieces that suit their place). */
    wallStat(key: string): number {
        let v = 0;
        const six = this.rm.data.heroSix || {};
        for (const h in six) {
            const dep = six[h].deployed;
            if (dep) v += this.placeStats(dep.kind, dep.uid)[key] || 0;
        }
        return v;
    }

    /**
     * Multiplier of a wall hit from equipment: towerDamageTaken + buildingDamageTaken for every hit, knockbackResist
     * (as less damage) for enemies touching the wall, effectResist + towerDebuffDuration for ranged hits. The
     * reduction stops at equipment.json combat.wallTakenMin %.
     */
    wallTakenMul(kind: string): number {
        let pct = this.wallStat('towerDamageTaken') + this.wallStat('buildingDamageTaken');
        if (kind === 'ranged' || kind === 'bossRanged') pct -= this.wallStat('effectResist') - this.wallStat('towerDebuffDuration');
        else pct -= this.wallStat('knockbackResist');
        const min = (ConfigMgr.equipment.combat && ConfigMgr.equipment.combat.wallTakenMin) || 60;
        return Math.max(1 - min / 100, 1 + pct / 100);
    }

    /** Raw Gemstone kinds, in order (ruby, sapphire, emerald, amethyst, topaz, aquamarine). */
    get gemKinds(): string[] { return ConfigMgr.equipment.gems; }

    /** Rarity ids, lowest first (common, uncommon, rare, epic, legendary). */
    get rarities(): string[] { return (ConfigMgr.equipment.gemRarities as any[]).map(r => r.id); }

    /** The gems of a kind by rarity (a plain number, as tests or older data may set, is taken as Common). */
    private bag(kind: string): { [rarity: string]: number } {
        const d = this.rm.data;
        if (!d.gems) d.gems = {};
        const b: any = d.gems[kind];
        if (typeof b === 'number') d.gems[kind] = b > 0 ? { common: b } : {};
        else if (!b) d.gems[kind] = {};
        return d.gems[kind];
    }

    /** Gems of a kind, every rarity (what crafting can pay with). */
    gem(kind: string): number { const b = this.bag(kind); let n = 0; for (const r in b) n += b[r] || 0; return n; }

    /** Gems of a kind and a rarity. */
    gemAt(kind: string, rarity: string): number { return this.bag(kind)[rarity] || 0; }

    /** Add (or remove, negative) gems of one rarity, Common by default. */
    addGems(g: { [kind: string]: number }, rarity = 'common') {
        for (const k in g) {
            const b = this.bag(k), v = Math.max(0, (b[rarity] || 0) + g[k]);
            if (v > 0) b[rarity] = v; else delete b[rarity];
        }
    }

    /** Pay n gems of a kind, the lowest rarity first. False (nothing paid) when there are not enough. */
    spendGems(kind: string, n: number): boolean {
        if (this.gem(kind) < n) return false;
        const b = this.bag(kind);
        for (const r of this.rarities) {
            if (n <= 0) break;
            const take = Math.min(n, b[r] || 0);
            if (take > 0) { b[r] -= take; n -= take; if (!b[r]) delete b[r]; }
        }
        return true;
    }

    /** Total gems kept (every kind and rarity). */
    get gemTotal(): number { return this.gemKinds.reduce((n, k) => n + this.gem(k), 0); }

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
        // Gems: the lowest rarity first (equipment needs any Raw Gemstone of the kind).
        const res: Cost = {};
        for (const k in it.cost) { if (this.isGem(k)) this.spendGems(k, it.cost[k]); else res[k] = it.cost[k]; }
        const d = this.rm.data;
        if (!d.items) d.items = [];
        this.rm.spend(res);
        d.items.push({ uid: d.nextItemUid || 1, id: itemId });
        d.nextItemUid = (d.nextItemUid || 1) + 1;
        this.rm.notify();
        return null;
    }

    /**
     * Raw Gemstones dropped by an enemy (equipment.json "gemDrop"): mutants mutantChance % for 1 gem; bosses
     * bossMin..bossMax gems + 1 per bossPerWaves waves. Random kinds; the rarity of each gem by the gemRarities
     * mutantWeight / bossWeight. Returns what dropped (may be empty).
     */
    rollDrop(kind: 'boss' | 'mutant', wave: number, rnd: () => number = Math.random): Array<{ kind: string; rarity: string }> {
        const g = ConfigMgr.equipment.gemDrop || {};
        let n = 0;
        if (kind === 'boss') n = (g.bossMin || 0) + Math.floor(rnd() * ((g.bossMax || 0) - (g.bossMin || 0) + 1)) + (g.bossPerWaves > 0 ? Math.floor(wave / g.bossPerWaves) : 0);
        else if (rnd() * 100 < (g.mutantChance || 0)) n = 1;
        const rs = ConfigMgr.equipment.gemRarities as any[], wk = kind === 'boss' ? 'bossWeight' : 'mutantWeight';
        const total = rs.reduce((t, r) => t + (r[wk] || 0), 0);
        const out: Array<{ kind: string; rarity: string }> = [];
        for (let i = 0; i < n; i++) {
            const k = this.gemKinds[Math.floor(rnd() * this.gemKinds.length)];
            let x = rnd() * total, rarity = rs[0].id;
            for (const r of rs) { x -= r[wk] || 0; if (x < 0) { rarity = r.id; break; } }
            out.push({ kind: k, rarity });
        }
        return out;
    }

    /** Add dropped gems (rollDrop). */
    addDrop(list: Array<{ kind: string; rarity: string }>) { for (const g of list) this.addGems({ [g.kind]: 1 }, g.rarity); }

    // ------------------------------------------------------------------ storage
    /**
     * Most pieces kept (equipment.json storage.capacity, 100), + the "storage" stat (%) of the production pieces
     * worn by heroes deployed in castle buildings.
     */
    get capacity(): number {
        const s = ConfigMgr.equipment.storage, base = (s && s.capacity) || 100;
        return Math.floor(base * (1 + this.wallStat('storage') / 100) + 1e-6);
    }

    /** Pieces in the storage: the ones no hero wears (worn pieces take no room). */
    get count(): number { return (this.rm.data.items || []).filter(i => !this.wornBy(i.uid)).length; }

    /** Lock / unlock a piece (a locked piece cannot be sold). */
    toggleLock(uid: number) {
        const it = this.item(uid);
        if (!it) return;
        if (it.locked) delete it.locked; else it.locked = true;
        this.rm.notify();
    }

    /**
     * What dismantling a piece gives back: dismantleRefund % (50) of its crafting cost, Raw Gemstones (Common) and
     * resources, never gold. Gems and resources are apart (gems go to data.gems).
     */
    dismantleValue(uid: number): { gems: { [kind: string]: number }; res: Cost } {
        const it = this.item(uid), def = it ? ConfigMgr.equipItem(it.id) : null, out = { gems: {} as { [kind: string]: number }, res: {} as Cost };
        const s = ConfigMgr.equipment.storage, pct = s && typeof s.dismantleRefund === 'number' ? s.dismantleRefund : 50;
        if (def) for (const k in def.cost) {
            if (k === 'gold') continue;
            const v = Math.floor(def.cost[k] * pct / 100);
            if (v > 0) { if (this.isGem(k)) out.gems[k] = v; else out.res[k] = v; }
        }
        return out;
    }

    /** Why a piece cannot be dismantled (locked, worn, in combat), or null. */
    dismantleBlock(uid: number): string | null {
        const it = this.item(uid);
        if (!it) return L('STR_ERR_NO_TARGET');
        if (!this.rm.isPreparation) return L('STR_EQ_NOT_IN_COMBAT');
        if (it.locked) return L('STR_ST_LOCKED');
        if (this.wornBy(uid)) return L('STR_ST_WORN');
        return null;
    }

    /** Dismantle a piece: it leaves the storage, dismantleValue is given back. Error text or null. */
    dismantle(uid: number): string | null {
        const err = this.dismantleBlock(uid);
        if (err) return err;
        const back = this.dismantleValue(uid);
        this.rm.data.items = this.rm.data.items!.filter(i => i.uid !== uid);
        this.addGems(back.gems);
        this.rm.add(back.res);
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
        this.rm.wall.keepGain(() => {
            if (other && other !== heroId) this.rm.heroes.sixData(other)!.equipment[def.slot] = null;
            six.equipment[def.slot] = uid;
            this.rm.buffs.invalidate();
        });
        this.rm.notify();
        return null;
    }

    /** Take the piece off a slot (it goes back to the inventory). */
    unequip(heroId: string, slot: string) {
        const six = this.rm.heroes.sixData(heroId);
        if (!six || !this.rm.isPreparation) return;
        this.rm.wall.keepGain(() => { six.equipment[slot] = null; this.rm.buffs.invalidate(); });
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
