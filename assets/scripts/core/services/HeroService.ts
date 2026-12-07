import { L } from '../Loc';
import { ConfigMgr } from '../ConfigMgr';
import { BuffEntry, Cost, HeroDeploy, HeroSixSave } from '../GameTypes';
import type { ResourceMgr } from '../ResourceMgr';

/** Hero recruitment (gacha): limits, price and the random pick. */
export class HeroService {
    constructor(private rm: ResourceMgr) {}

    owns(id: string): boolean { return this.rm.data.heroes.indexOf(id) >= 0; }

    /** Heroes that can be owned at the current Base level. */
    get limit(): number {
        const lv = ConfigMgr.buildingLevel('base', this.rm.baseLevel);
        return lv && typeof lv.heroLimit === 'number' ? lv.heroLimit : ConfigMgr.heroes.heroes.length;
    }

    /** Price of the next recruit: base cost plus a bit more for every hero already owned. */
    recruitCost(): Cost {
        const cfg = ConfigMgr.building;
        const base: Cost = cfg.recruitCost || {};
        const per: Cost = cfg.recruitCostPerHero || {};
        const n = this.rm.data.heroes.length;
        const out: Cost = {};
        for (const k in base) out[k] = Math.round(base[k] + (per[k] || 0) * n);
        for (const k in per) if (!(k in out)) out[k] = Math.round(per[k] * n);
        return out;
    }

    /** Stars of a hero: its card stars plus the promotions. */
    stars(id: string): number {
        const def = ConfigMgr.heroDef(id);
        return (def ? def.stars : 0) + ((this.rm.data.heroStars && this.rm.data.heroStars[id]) || 0);
    }

    /** Research "Ascension" (tier 3) allows promotions. */
    get promoteUnlocked(): boolean { return this.rm.buff('heroStarUnlock') > 0; }

    /** Cost of the promotion to 5 stars (heroes.json "promotion", by current stars), or null at 5 stars. */
    promoteCost(id: string): Cost | null {
        const s = this.stars(id);
        if (s >= 5) return null;
        const c = (ConfigMgr.heroes.promotion || {})[String(s)];
        return c ? Object.assign({}, c) : null;
    }

    /** Why a hero cannot be promoted now (cost aside), or null. */
    promoteBlock(id: string): string | null {
        if (!this.owns(id)) return L('STR_ERR_HERO_NOT_RECRUITED');
        if (this.stars(id) >= 5) return this.stars(id) >= 6 ? L('STR_MAX_STARS') : L('STR_ERR_ALREADY_5');
        if (!this.promoteUnlocked) return L('STR_ERR_NEED_ASCENSION');
        if (!this.promoteCost(id)) return L('STR_ERR_NO_PROMO_COST');
        return null;
    }

    /**
     * Promotion straight to 5 stars: one new random buff (not owned by the hero yet) per star gained,
     * so a 3-star hero gets 2 buffs and a 4-star hero 1. Returns the new buffs, or an error.
     */
    promote(id: string): { buffs?: BuffEntry[]; error?: string } {
        const rm = this.rm;
        if (!rm.isPreparation) return { error: L('STR_NO_PROMOTE_IN_COMBAT') };
        const block = this.promoteBlock(id);
        if (block) return { error: block };
        const cost = this.promoteCost(id)!;
        if (!rm.canAfford(cost)) return { error: L('STR_NOT_ENOUGH') };
        const gain = 5 - this.stars(id);
        const rolls = (rm.data.heroRolls[id] || []).slice();
        const buffs: BuffEntry[] = [];
        for (let i = 0; i < gain; i++) {
            const all: any[] = ConfigMgr.herobuff.buffs;
            const pool = all.filter(b => !rolls.some(r => r.key === b.key));
            const b = pool.length ? pool[Math.floor(Math.random() * pool.length)] : all[Math.floor(Math.random() * all.length)];
            const buff: BuffEntry = { key: b.key, value: b.min + Math.floor(Math.random() * (b.max - b.min + 1)) };
            rolls.push(buff);
            buffs.push(buff);
        }
        rm.wall.keepGain(() => {
            rm.data.heroRolls[id] = rolls;
            if (!rm.data.heroStars) rm.data.heroStars = {};
            rm.data.heroStars[id] = (rm.data.heroStars[id] || 0) + gain;
            rm.buffs.invalidate();
        });
        rm.spend(cost);
        return { buffs };
    }

    // ------------------------------------------------------------------ 6 stars
    /** heroes.json "sixStar": cost, buff boost, equipment slots. */
    private get six(): any { return ConfigMgr.heroes.sixStar || {}; }

    /** Cost of the promotion 5 -> 6 stars (heroes.json "sixStar.cost"). */
    promote6Cost(): Cost { return Object.assign({}, this.six.cost || {}); }

    /** Why a hero cannot go to 6 stars now (cost aside), or null. Needs 5 stars and research "Ascension". */
    promote6Block(id: string): string | null {
        if (!this.owns(id)) return L('STR_ERR_HERO_NOT_RECRUITED');
        const s = this.stars(id);
        if (s >= 6) return L('STR_MAX_STARS');
        if (s < 5) return L('STR_ERR_NEED_5_STARS');
        if (!this.promoteUnlocked) return L('STR_ERR_NEED_ASCENSION');
        return null;
    }

    /** Boost range of the buffs the hero already has at 6 stars ("sixStar.buffBoost" [min, max] %, 20 to 30). */
    get buffBoost(): [number, number] {
        const b = this.six.buffBoost;
        return Array.isArray(b) && b.length === 2 ? [b[0], b[1]] : [20, 30];
    }

    /**
     * Promotion 5 -> 6 stars: every buff rolled for the hero grows by a random 20-30% (each one its own roll,
     * one decimal), plus one new random buff it does not have yet. The hero gets the 6-star data: class formation
     * (placeholder), equipment slots and deployment. Returns the buffs before / after and the new one.
     */
    promote6(id: string): { before?: BuffEntry[]; after?: BuffEntry[]; added?: BuffEntry; error?: string } {
        const rm = this.rm;
        if (!rm.isPreparation) return { error: L('STR_NO_PROMOTE_IN_COMBAT') };
        const block = this.promote6Block(id);
        if (block) return { error: block };
        const cost = this.promote6Cost();
        if (!rm.canAfford(cost)) return { error: L('STR_NOT_ENOUGH') };
        const before = (rm.data.heroRolls[id] || []).map(b => Object.assign({}, b));
        const [lo, hi] = this.buffBoost;
        const after = before.map(b => Object.assign({}, b, { value: Math.round(b.value * (1 + (lo + Math.random() * (hi - lo)) / 100) * 10) / 10 }));
        const all: any[] = ConfigMgr.herobuff.buffs;
        const pool = all.filter(b => !after.some(r => r.key === b.key));
        const pick = pool.length ? pool[Math.floor(Math.random() * pool.length)] : all[Math.floor(Math.random() * all.length)];
        const added: BuffEntry = { key: pick.key, value: pick.min + Math.floor(Math.random() * (pick.max - pick.min + 1)) };
        after.push(added);
        rm.wall.keepGain(() => {
            rm.data.heroRolls[id] = after;
            if (!rm.data.heroStars) rm.data.heroStars = {};
            rm.data.heroStars[id] = (rm.data.heroStars[id] || 0) + 1;
            if (!rm.data.heroSix) rm.data.heroSix = {};
            rm.data.heroSix[id] = this.newSix();
            rm.buffs.invalidate();
        });
        rm.spend(cost);
        return { before, after, added };
    }

    private newSix(): HeroSixSave {
        const equipment: { [k: string]: string | null } = {};
        for (const k of (this.six.equipmentSlots || [])) equipment[k] = null;
        return { formation: null, equipment, deployed: null };
    }

    /** 6-star data of a hero (class formation, equipment, deployment), or null below 6 stars. */
    sixData(id: string): HeroSixSave | null {
        if (this.stars(id) < 6) return null;
        const d = this.rm.data;
        if (!d.heroSix) d.heroSix = {};
        if (!d.heroSix[id]) d.heroSix[id] = this.newSix();
        return d.heroSix[id];
    }

    /** Where the hero is deployed (null when not deployed or when the tower / building is gone). */
    deployment(id: string): HeroDeploy | null {
        const s = this.sixData(id);
        if (!s || !s.deployed) return null;
        const list: any[] = s.deployed.kind === 'tower' ? this.rm.data.towers : this.rm.data.buildings;
        return list.some(t => t.uid === s.deployed!.uid) ? s.deployed : null;
    }

    /** The hero deployed in a tower / building, or null. */
    heroAt(kind: 'tower' | 'building', uid: number): string | null {
        for (const id of this.rm.data.heroes) {
            const dep = this.deployment(id);
            if (dep && dep.kind === kind && dep.uid === uid) return id;
        }
        return null;
    }

    /** 6-star heroes that can be deployed. */
    sixStarHeroes(): string[] { return this.rm.data.heroes.filter(id => this.stars(id) >= 6); }

    /**
     * Deploy a 6-star hero in a tower or building (at most one hero each). A hero already there goes back to the
     * hero list; a hero deployed somewhere else moves. The hero keeps its buffs for the whole kingdom; the
     * equipment stats that suit the tower / building will work there (equipment comes later).
     */
    deploy(id: string, kind: 'tower' | 'building', uid: number): string | null {
        const s = this.sixData(id);
        if (!s) return L('STR_ERR_NEED_6_STARS');
        const list: any[] = kind === 'tower' ? this.rm.data.towers : this.rm.data.buildings;
        if (!list.some(t => t.uid === uid)) return L('STR_ERR_NO_TARGET');
        const other = this.heroAt(kind, uid);
        this.rm.wall.keepGain(() => {
            if (other && other !== id) this.sixData(other)!.deployed = null;
            s.deployed = { kind, uid };
            this.rm.buffs.invalidate();
        });
        this.rm.notify();
        return null;
    }

    /** Take a hero out of its tower / building. */
    undeploy(id: string) {
        const s = this.sixData(id);
        if (!s || !s.deployed) return;
        this.rm.wall.keepGain(() => { s.deployed = null; this.rm.buffs.invalidate(); });
        this.rm.notify();
    }

    /** Pay the recruit cost and get a random hero not owned yet (weighted by stars). */
    recruit(): { heroId?: string; error?: string } {
        const rm = this.rm;
        if (!rm.isPreparation) return { error: L('STR_ERR_RECRUIT_COMBAT') };
        const pool: any[] = ConfigMgr.heroes.heroes.filter((h: any) => !this.owns(h.id));
        if (pool.length === 0) return { error: L('STR_ERR_ALL_RECRUITED') };
        if (rm.data.heroes.length >= this.limit) return { error: L('STR_ERR_HERO_LIMIT', { n: this.limit }) };
        const cost = this.recruitCost();
        if (!rm.canAfford(cost)) return { error: L('STR_NOT_ENOUGH') };
        const weights = ConfigMgr.heroes.starWeights || {};
        let total = 0;
        for (const h of pool) total += weights[String(h.stars)] || 1;
        let roll = Math.random() * total;
        let picked = pool[pool.length - 1];
        for (const h of pool) {
            roll -= weights[String(h.stars)] || 1;
            if (roll <= 0) { picked = h; break; }
        }
        rm.wall.keepGain(() => {
            rm.data.heroes.push(picked.id);
            rm.buffs.invalidate();
        });
        rm.spend(cost);
        return { heroId: picked.id };
    }
}
