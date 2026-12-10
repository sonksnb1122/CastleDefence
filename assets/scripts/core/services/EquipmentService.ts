import { ConfigMgr } from '../ConfigMgr';
import { L } from '../Loc';
import { Cost, EquipItem, GemItem } from '../GameTypes';
import type { ResourceMgr } from '../ResourceMgr';

/**
 * Hero equipment (equipment.json, user design v2): Raw Gemstones, crafting, the storage (lock, dismantle), wearing.
 * A crafting cost mixes Raw Gemstones (data.gems) and resources (material, gold). The stats of the pieces work
 * where their hero is deployed when the place suits them (placeStats); the wall stats work for the whole castle
 * (wallStat). Item stats have one value per rarity (v205); keys ending in "Mul" are multipliers (multiplied, not
 * summed). Set bonuses: SetBonuses (combat) and setTier.
 */
/** A gem chosen in a window: an awakened gem (uid) or a raw stack (kind + rarity). */
export interface GemRef { uid?: number; kind?: string; rarity?: string; }

export class EquipmentService {
    constructor(private rm: ResourceMgr) { }

    /** placeStats results, cleared when the buffs change (equip / deploy invalidate them) or another save is loaded. */
    private statCache: { [key: string]: { [stat: string]: number } } = {};
    private statRev = -1;
    private statData: any = null;

    /** Stat keys that work on the wall (whole castle) instead of the tower they are deployed in. */
    static readonly WALL_STATS = ['towerHp', 'towerDamageTaken', 'rangedTaken', 'meleeTaken'];

    /** A multiplier stat ("x1.2"): pieces multiply it (1 when absent) instead of adding it. */
    static isMul(key: string): boolean { return /Mul$/.test(key); }

    /** Add a stat value to a stat table (a multiplier multiplies). */
    static addStat(out: { [stat: string]: number }, key: string, value: number) {
        out[key] = EquipmentService.isMul(key) ? (out[key] || 1) * value : (out[key] || 0) + value;
    }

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
                for (const s of this.itemStats(it!)) EquipmentService.addStat(out, s.key, s.value);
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
     * Research Lab with a production hero: `endless` = cost -% of the endless technologies (every resource) from
     * the pieces ("endlessCut") + Master Builder 3/5 (setRules endlessCut by the lowest rarity of the set's pieces).
     * cost / core (finite research) stay 0 since v211. The best Research Lab counts.
     */
    researchDiscount(): { cost: number; core: number; endless: number } {
        const best = { cost: 0, core: 0, endless: 0 };
        for (const b of this.rm.data.buildings) {
            if (b.id !== 'research') continue;
            const q = this.placeStats('building', b.uid), s = this.setInfo('building', b.uid, 'production_builder');
            const v = this.setRule('production_builder').endlessCut;
            const set = s.b3 ? (Array.isArray(v) ? v[Math.min(v.length - 1, s.low)] : v || 0) : 0;
            best.endless = Math.max(best.endless, (q.endlessCut || 0) + set);
        }
        return best;
    }

    /**
     * A stat of the pieces worn at the castle buildings of one kind (production set): "base" (craftCostCut,
     * soulChance), or the production multiplier of a building (buildingProdMul).
     */
    buildingStat(buildingId: string, key: string): number {
        let v = EquipmentService.isMul(key) ? 1 : 0;
        for (const b of this.rm.data.buildings) {
            if (b.id !== buildingId) continue;
            const q = this.placeStats('building', b.uid)[key];
            if (q !== undefined) v = EquipmentService.isMul(key) ? v * q : v + q;
        }
        return v;
    }

    /** Production multiplier of a building from its hero's pieces ("prodMul"; not the Base, not the Research Lab). */
    buildingProdMul(uid: number): number {
        const b = this.rm.data.buildings.find(x => x.uid === uid);
        if (!b || b.id === 'base' || b.id === 'research') return 1;
        return this.placeStats('building', uid).prodMul || 1;
    }

    /**
     * Rule H (v211): levels of a set's bonuses from the rarities of its pieces worn (rarity indexes, 0 Common ..
     * 4 Legendary). Rarity step: 1 = at least 5 Rare+ or 3 Epic+ or 1 Legendary; 2 = at least 5 Epic+ or 3
     * Legendary; 3 = 5 Legendary. b3 (3/5 bonus, 3+ pieces): level 1 at step 1, level 2 from step 2. b5 (5/5 bonus,
     * 5 pieces): level 1 at steps 1-2, level 2 at step 3. Below step 1: no bonus. low: the lowest rarity index of the
     * pieces (bonuses with one number per rarity).
     */
    static setLevels(rar: number[]): { pieces: number; b3: number; b5: number; low: number; step: number } {
        const n = rar.length, ge = (r: number) => rar.filter(x => x >= r).length;
        const step = ge(4) >= 5 ? 3 : ge(3) >= 5 || ge(4) >= 3 ? 2 : ge(2) >= 5 || ge(3) >= 3 || ge(4) >= 1 ? 1 : 0;
        return {
            pieces: n, step,
            b3: n >= 3 && step >= 1 ? (step >= 2 ? 2 : 1) : 0,
            b5: n >= 5 && step >= 1 ? (step >= 3 ? 2 : 1) : 0,
            low: n ? Math.min(...rar) : 0,
        };
    }

    /** Rarity indexes of a hero's worn pieces of a set (`kind` / `uid`: only the ones that suit that place). */
    private setRarities(heroId: string, set: string, kind?: 'tower' | 'building', uid = 0): number[] {
        const out: number[] = [], w = this.worn(heroId);
        for (const k in w) {
            const it = w[k], d = it ? ConfigMgr.equipItem(it.id) : null;
            if (!d || d.set !== set || (kind && !this.suits(d.target, kind, uid))) continue;
            out.push(Math.max(0, this.rarities.indexOf(this.itemRarity(it!))));
        }
        return out;
    }

    /** Rule H levels of a set at a place (the deployed hero's pieces that suit it). */
    setInfo(kind: 'tower' | 'building', uid: number, set: string): { pieces: number; b3: number; b5: number; low: number; step: number } {
        this.placeStats(kind, uid);   // refreshes the cache revision
        const key = 'setinfo:' + kind + ':' + uid + ':' + set;
        let out = this.statCache[key] as any;
        if (out) return out;
        const hero = this.rm.heroes.heroAt(kind, uid);
        out = EquipmentService.setLevels(hero ? this.setRarities(hero, set, kind, uid) : []);
        this.statCache[key] = out;
        return out;
    }

    /** Rule H levels of a set on a hero (every worn piece of it, wherever the hero is). */
    heroSetInfo(heroId: string, set: string) { return EquipmentService.setLevels(this.setRarities(heroId, set)); }

    /** Bonus tier of a set at a place (rule H): 5 (5/5 and 3/5 bonuses), 3 (3/5 bonus) or 0. Levels: setInfo. */
    setTier(kind: 'tower' | 'building', uid: number, set: string): number {
        const s = this.setInfo(kind, uid, set);
        return s.b5 ? 5 : s.b3 ? 3 : 0;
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
     * Multiplier of a wall hit from equipment: towerDamageTaken for every hit, rangedTaken for ranged hits,
     * meleeTaken for the enemies touching the wall (negative values = less damage). The reduction stops at
     * equipment.json combat.wallTakenMin %.
     */
    wallTakenMul(kind: string): number {
        let pct = this.wallStat('towerDamageTaken');
        if (kind === 'ranged' || kind === 'bossRanged') pct += this.wallStat('rangedTaken');
        else pct += this.wallStat('meleeTaken');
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
    get gemTotal(): number { return this.gemKinds.reduce((n, k) => n + this.gem(k), 0) + this.gemItems.length; }

    // ------------------------------------------------------------------ Awakening (part 5a)
    /** Awakened gems (single pieces). */
    get gemItems(): GemItem[] { const d = this.rm.data; if (!d.gemItems) d.gemItems = []; return d.gemItems; }

    gemItem(uid: number): GemItem | null { return this.gemItems.find(g => g.uid === uid) || null; }

    /** Cost of awakening a Raw Gemstone of this rarity (equipment.json gemAwakening.costs). */
    awakenCost(rarity: string): Cost {
        const a = ConfigMgr.equipment.gemAwakening;
        return Object.assign({}, (a && a.costs && a.costs[rarity]) || {});
    }

    /** Why a raw gem cannot be awakened now (combat, no gem, cost), or null. */
    awakenBlock(kind: string, rarity: string): string | null {
        if (!this.rm.isPreparation) return L('STR_EQ_NOT_IN_COMBAT');
        if (this.gemAt(kind, rarity) <= 0) return L('STR_NOT_ENOUGH');
        if (!this.rm.canAfford(this.awakenCost(rarity))) return L('STR_NOT_ENOUGH');
        return null;
    }

    /**
     * Awaken 1 Raw Gemstone of a kind and rarity: pays the cost, the raw gem becomes an awakened gem with
     * gemRarities.attributes affixes: the main one (first of gemInfo[kind].affixes) always, the others at random.
     * Returns the new gem, or the error text.
     */
    awaken(kind: string, rarity: string, rnd: () => number = Math.random): GemItem | string {
        const err = this.awakenBlock(kind, rarity);
        if (err) return err;
        const info = ConfigMgr.equipment.gemInfo[kind], r = (ConfigMgr.equipment.gemRarities as any[]).find(x => x.id === rarity);
        const n = Math.min(r.attributes, info.affixes.length);
        const pool: number[] = [];
        for (let i = 1; i < info.affixes.length; i++) pool.push(i);
        const affixes = [0];
        while (affixes.length < n) affixes.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
        this.rm.spend(this.awakenCost(rarity));
        this.addGems({ [kind]: -1 }, rarity);
        const d = this.rm.data;
        const g: GemItem = { uid: d.nextGemUid || 1, kind, rarity, affixes };
        d.nextGemUid = g.uid + 1;
        this.gemItems.push(g);
        this.rm.notify();
        return g;
    }

    // ------------------------------------------------------------------ Fusion (part 5d)
    /** The rarity after this one, or '' (Legendary). */
    nextRarity(rarity: string): string { const rs = this.rarities, i = rs.indexOf(rarity); return i >= 0 && i < rs.length - 1 ? rs[i + 1] : ''; }

    /** Cost of fusing two gems of this rarity (equipment.json gemFusion.costs of the result's rarity). */
    fusionCost(rarity: string): Cost {
        const f = ConfigMgr.equipment.gemFusion, n = this.nextRarity(rarity);
        return Object.assign({}, (f && f.costs && n && f.costs[n]) || {});
    }

    /**
     * Why two raw stacks cannot be fused, or null. Only Raw Gemstones (user decision): same kind and rarity
     * (2 of the stack), not Legendary, the cost.
     */
    fusionBlock(a: GemRef | null, b: GemRef | null): string | null {
        if (!this.rm.isPreparation) return L('STR_EQ_NOT_IN_COMBAT');
        if (!a || !b || a.uid || b.uid || !a.kind || !a.rarity) return L('STR_GF_PICK_TWO');
        if (a.kind !== b.kind || a.rarity !== b.rarity) return L('STR_GF_SAME');
        if (!this.nextRarity(a.rarity)) return L('STR_GF_MAX');
        if (this.gemAt(a.kind, a.rarity) < 2) return L('STR_NOT_ENOUGH');
        if (!this.rm.canAfford(this.fusionCost(a.rarity))) return L('STR_NOT_ENOUGH');
        return null;
    }

    /** kind / rarity (/ affixes) of a gem reference, or null when it is gone. */
    refGem(r: GemRef): { kind: string; rarity: string; affixes?: number[]; locked?: boolean } | null {
        if (r.uid) return this.gemItem(r.uid);
        return r.kind && r.rarity && this.gemAt(r.kind, r.rarity) > 0 ? { kind: r.kind, rarity: r.rarity } : null;
    }

    /** Fuse 2 Raw Gemstones of a stack (fusionBlock rules) into 1 of the next rarity. The result, or the error. */
    fuse(a: GemRef, b: GemRef): GemRef | string {
        const err = this.fusionBlock(a, b);
        if (err) return err;
        const next = this.nextRarity(a.rarity!);
        this.rm.spend(this.fusionCost(a.rarity!));
        this.addGems({ [a.kind!]: -2 }, a.rarity!);
        this.addGems({ [a.kind!]: 1 }, next);
        this.rm.notify();
        return { kind: a.kind, rarity: next };
    }

    /** The affixes of an awakened gem with their values (affix value x rarity power %). */
    gemAffixes(g: GemItem): Array<{ name: string; text: string; value: number; main: boolean }> {
        const info = ConfigMgr.equipment.gemInfo[g.kind], r = (ConfigMgr.equipment.gemRarities as any[]).find(x => x.id === g.rarity);
        return g.affixes.map((i, k) => {
            const a = info.affixes[i], value = Math.round(a.value * (r ? r.power : 100) / 100 * 10) / 10;
            return { name: a.name, text: String(a.text).replace('{v}', String(value)), value, main: k === 0 };
        });
    }

    /** Is k a Raw Gemstone (and not a resource) in a crafting cost? */
    isGem(k: string): boolean { return this.gemKinds.indexOf(k) >= 0; }

    /**
     * Crafting cost of an item: equipment.json cost - "craftCostCut" % of the production pieces worn at the Base
     * (every part, gems too, rounded up).
     */
    itemCost(itemId: string): Cost {
        const it = ConfigMgr.equipItem(itemId), out: Cost = {};
        if (!it) return out;
        const cut = Math.min(90, this.buildingStat('base', 'craftCostCut'));
        for (const k in it.cost) out[k] = cut > 0 ? Math.ceil(it.cost[k] * (1 - cut / 100) - 1e-9) : it.cost[k];
        return out;
    }

    /** Have / need of every part of an item's crafting cost (itemCost). */
    costParts(itemId: string): Array<{ key: string; need: number; have: number }> {
        const c = this.itemCost(itemId);
        return Object.keys(c).map(k => ({ key: k, need: c[k], have: this.isGem(k) ? this.gem(k) : Math.floor(this.rm.get(k)) }));
    }

    canCraft(itemId: string): boolean { return this.costParts(itemId).every(p => p.have >= p.need); }

    /** Crafted pieces of an item id. */
    owned(itemId: string): EquipItem[] { return (this.rm.data.items || []).filter(i => i.id === itemId); }

    // ------------------------------------------------------------------ equipment rarity (v201)
    /** Rarity of a piece (older pieces: Common). */
    itemRarity(it: EquipItem): string { return it.rarity || 'common'; }

    /** Value of an item stat at a rarity (stats[].values, one per rarity; an old single "value" for all). */
    statValue(s: any, rarity: string): number {
        if (Array.isArray(s.values)) { const i = Math.max(0, this.rarities.indexOf(rarity)); return s.values[Math.min(i, s.values.length - 1)]; }
        return s.value || 0;
    }

    /** Stats of a piece at its rarity (rule G, v205). */
    itemStats(it: EquipItem): Array<{ key: string; value: number }> {
        const d = ConfigMgr.equipItem(it.id), r = this.itemRarity(it);
        return d ? (d.stats as any[]).map(s => ({ key: s.key, value: this.statValue(s, r) })) : [];
    }

    /** A stat value in a text: no sign (the text has it), at most 2 decimals. */
    static fmtStat(v: number): string { return String(Math.round(Math.abs(v) * 100) / 100); }

    /**
     * Effect text of an item before it is crafted (the Forge, the docs): every value from Common to Legendary with
     * its sign and unit, "x1.05 -> x1.3", "+5% -> +30%", "50 -> 100 px".
     */
    itemRangeText(itemId: string): string {
        const d = ConfigMgr.equipItem(itemId);
        if (!d) return '';
        return (d.description as string).replace(/([+\-x]?)\{(\d+)\}(%| s\b| px\b)?/g, (m, pre, i, unit) => {
            const s = d.stats[+i];
            if (!s) return m;
            const vs: number[] = Array.isArray(s.values) ? s.values : [s.value || 0];
            const one = (v: number) => (pre || '') + EquipmentService.fmtStat(v) + (unit || '');
            const lo = one(vs[0]), hi = one(vs[vs.length - 1]);
            return lo === hi ? lo : lo + ' -> ' + hi;
        });
    }

    /** Effect text of a piece: the item description with its stat values of this rarity. */
    itemText(it: EquipItem | { id: string; rarity?: string }): string {
        const d = ConfigMgr.equipItem(it.id);
        if (!d) return '';
        const st = this.itemStats(it as EquipItem);
        return (d.description as string).replace(/\{(\d+)\}/g, (m, i) => st[+i] ? EquipmentService.fmtStat(st[+i].value) : m);
    }

    /**
     * Gems chosen for a crafting ("picks": kind -> rarity -> count). The default choice (tests, quick crafting): for each gem kind of the cost, the lowest rarities first.
     * The Forge makes the player choose (no auto fill).
     */
    autoPicks(itemId: string): { [kind: string]: { [rarity: string]: number } } {
        const cost = this.itemCost(itemId), out: { [kind: string]: { [rarity: string]: number } } = {};
        for (const k in cost) {
            if (!this.isGem(k)) continue;
            let need = cost[k];
            out[k] = {};
            for (const r of this.rarities) { const take = Math.min(need, this.gemAt(k, r)); if (take > 0) { out[k][r] = take; need -= take; } }
        }
        return out;
    }

    /** Chance of each rarity of the crafted piece: the share of each rarity among the chosen gems. */
    rarityChances(picks: { [kind: string]: { [rarity: string]: number } }): Array<{ rarity: string; pct: number }> {
        const n: { [r: string]: number } = {};
        let total = 0;
        for (const k in picks) for (const r in picks[k]) { n[r] = (n[r] || 0) + picks[k][r]; total += picks[k][r]; }
        if (!total) return [];
        return this.rarities.slice().reverse().filter(r => n[r] > 0).map(r => ({ rarity: r, pct: n[r] / total * 100 }));
    }

    /** Why these gems cannot pay the item (wrong count for a kind, not owned), or null. */
    picksBlock(itemId: string, picks: { [kind: string]: { [rarity: string]: number } }): string | null {
        const it = ConfigMgr.equipItem(itemId), cost = this.itemCost(itemId);
        if (!it) return L('STR_ERR_NO_TARGET');
        for (const k in cost) {
            if (!this.isGem(k)) continue;
            const p = picks[k] || {};
            let sum = 0;
            for (const r in p) { if (p[r] > this.gemAt(k, r) || p[r] < 0) return L('STR_NOT_ENOUGH'); sum += p[r]; }
            if (sum !== cost[k]) return L('STR_FORGE_PICK_GEMS');
        }
        return null;
    }

    /** The last piece crafted (Forge result). */
    lastCrafted: EquipItem | null = null;

    /**
     * Craft an item with the chosen Raw Gemstones (`picks`; autoPicks when not given): pays them + the resources,
     * rolls the piece's rarity from their rarities (rarityChances), adds it to the storage. Error text or null
     * (the piece: lastCrafted).
     */
    craft(itemId: string, picks?: { [kind: string]: { [rarity: string]: number } }, rnd: () => number = Math.random): string | null {
        const it = ConfigMgr.equipItem(itemId);
        if (!it) return L('STR_ERR_NO_TARGET');
        if (!this.rm.isPreparation) return L('STR_EQ_NOT_IN_COMBAT');
        if (!this.canCraft(itemId)) return L('STR_NOT_ENOUGH');
        if (this.count >= this.capacity) return L('STR_ST_FULL');
        const p = picks || this.autoPicks(itemId);
        const err = this.picksBlock(itemId, p);
        if (err) return err;
        let x = rnd() * 100, rarity = 'common';
        const ch = this.rarityChances(p);
        for (const c of ch) { x -= c.pct; rarity = c.rarity; if (x < 0) break; }
        const res: Cost = {};
        const cost = this.itemCost(itemId);
        for (const k in cost) if (!this.isGem(k)) res[k] = cost[k];
        for (const k in p) for (const r in p[k]) if (p[k][r] > 0) this.addGems({ [k]: -p[k][r] }, r);
        const d = this.rm.data;
        if (!d.items) d.items = [];
        this.rm.spend(res);
        const piece: EquipItem = { uid: d.nextItemUid || 1, id: itemId, rarity };
        d.items.push(piece);
        d.nextItemUid = piece.uid + 1;
        this.lastCrafted = piece;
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
    /** Most pieces kept (equipment.json storage.capacity, 100). */
    get capacity(): number {
        const s = ConfigMgr.equipment.storage;
        return (s && s.capacity) || 100;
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
