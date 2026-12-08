/** Shared plain types used across the game. No engine dependency. */

export type Cost = { [resource: string]: number };
export type DamageType = 'physic' | 'magic';
export type GameState = 'Preparation' | 'Combat';

export const RESOURCE_KEYS = ['food', 'material', 'gold', 'core', 'crystal', 'soul'];
/** Resources that the Market trades (Energy Core and Crystal of Life are not traded). */
export const TRADE_KEYS = ['food', 'material', 'gold'];
/** 5: research tree (old saves get their technologies moved into the tree, see SaveCodec). */
export const SAVE_VERSION = 8;

export interface BuffEntry { key: string; value: number; towerId?: string; }

/** Equipment slots of a 6-star hero (heroes.json "sixStar.equipmentSlots"): uid of the crafted piece (SaveData.items), null = empty. */
export type EquipmentSlots = { [slot: string]: number | null };
/**
 * An awakened gemstone: kind, rarity, affixes = indexes in equipment.json gemInfo[kind].affixes (the first is the
 * main one), locked.
 */
export interface GemItem { uid: number; kind: string; rarity: string; affixes: number[]; locked?: boolean; }

/**
 * A crafted equipment piece: uid, item id, rarity (gemRarities id; none = Common, older saves), locked (a locked
 * piece cannot be dismantled).
 */
export interface EquipItem { uid: number; id: string; rarity?: string; locked?: boolean; }
/** Where a 6-star hero is deployed: a tower or a building (by uid), at most one hero per tower / building. */
export interface HeroDeploy { kind: 'tower' | 'building'; uid: number; }
/** What a 6-star hero has more than the others: class formation (placeholder), equipment, deployment. */
export interface HeroSixSave { formation: string | null; equipment: EquipmentSlots; deployed: HeroDeploy | null; }

/** A castle building. x / y are the center of its footprint in castle-world pixels. */
export interface BuildingSave { uid: number; id: string; level: number; x: number; y: number; }
export interface TowerSave { uid: number; id: string; level: number; x: number; y: number; targetMode: string; }

/** Everything that is written into a save file. */
export interface SaveData {
    saveVersion: number;
    configVersion: number;
    savedAt: number;
    state: GameState;
    /**
     * core = Energy Core, dropped by bosses (special research, hero skills); crystal = Crystal of Life, dropped by
     * the bosses with Gift from Death (tier 4 research).
     */
    resources: { food: number; material: number; gold: number; core: number; crystal: number; soul: number };
    /** Wave number that will be played next (1-based). */
    currentWave: number;
    highestWave: number;
    /** Last wave whose rewards were already paid (prevents double rewards). */
    lastRewardedWave: number;
    wallHp: number;
    nextUid: number;
    buildings: BuildingSave[];
    towers: TowerSave[];
    heroes: string[];
    heroRolls: { [heroId: string]: BuffEntry[] };
    research: { [techId: string]: number };
    /** Seed of the Market price changes (one random number per game). */
    marketSeed?: number;
    /** Active skills: wave from which each skill can be cast again (cooldown in waves). */
    skillReady?: { [skillId: string]: number };
    /** Skills learned by each hero (skills.json ids: active skills and passives). */
    heroSkills?: { [heroId: string]: string[] };
    /** Skill books owned (skill id -> count). */
    books?: { [skillId: string]: number };
    /** Hero skill uses since the skill was last ready (Twin Cast allows more than one). */
    skillUses?: { [heroId: string]: number };
    /** Skill books bought in the Market (skill id -> wave): a bought skill is never offered again. */
    boughtBooks?: { [skillId: string]: number };
    /** Stars added to each hero by promotions (research "Ascension"). */
    heroStars?: { [heroId: string]: number };
    /** 6-star heroes: class formation, equipment and deployment. */
    heroSix?: { [heroId: string]: HeroSixSave };
    /** Raw Gemstones (equipment crafting): ruby, sapphire, emerald, amethyst, topaz, aquamarine. */
    /** Raw Gemstones by kind, then by rarity (equipment.json gemRarities): gems.ruby.rare = 3. */
    gems?: { [gem: string]: { [rarity: string]: number } };
    /** Crafted equipment (equipment.json items), each with its own uid; equipped ones are in heroSix equipment. */
    items?: EquipItem[];
    nextItemUid?: number;
    /** Awakened gemstones (single pieces; raw ones stack in `gems`). */
    gemItems?: GemItem[];
    nextGemUid?: number;
    /** Passives that recharge (Last Stand, Bulwark): wave from which each one works again. */
    passiveReady?: { [passiveId: string]: number };
    /** Spoils of War: a boss was defeated, the next building production is multiplied. */
    spoilsPending?: boolean;
}

/** Result of one damage calculation (see CombatManager). */
export interface DamageResult {
    amount: number; crit: boolean; dodged: boolean;
    /** Part of `amount` that comes from the flat bonus (Heavy Impact, Hunter's Mark x5), for the wave statistics. */
    flat?: number;
    /** Part of `amount` added by a damage mark (Hunter's Mark, Arcane Vulnerability), and which one. */
    amp?: number; ampType?: DamageType;
    /** `amp` split by its sources (Hunter's Mark, Arcane Vulnerability, Grievous Wound, Hemorrhage moved stacks). */
    ampParts?: Array<{ key: string; name: string; amount: number }>;
}

/** Snapshot of a tower's effective stats at the moment it fires. */
export interface ShotInfo {
    towerUid: number;
    towerId: string;
    level: number;
    damage: number;
    damageTypes: DamageType[];
    explosionRange: number;
    critRate: number;
    critDamage: number;
    effects: any[];
    /** True for towers whose explosion counts as area damage. */
    isAoe: boolean;
    /**
     * tower.json "statusArea" (Crossbow): only the target takes the damage; when Hunter's Mark / Grievous Wound
     * trigger on it they land on every enemy in the explosion radius too. ringColor: colour of its explosion ring.
     */
    statusArea?: boolean;
    ringColor?: string;
    /** Ballista bolt: true damage, this % of the target's max HP (bossPct for a boss), only on its target. */
    maxHpPct?: { pct: number; bossPct: number };
    /**
     * Equipment stats of the tower that fired (its deployed hero's pieces, equipment.json), absent without any;
     * from: where it fired and its range (damageVsFar: the outer half of the range).
     */
    eq?: { [stat: string]: number };
    from?: { x: number; y: number; range: number };
    /** Extra damage % of this shot from set bonuses (Predator's Focus / Apex Predator). */
    setPct?: number;
}
