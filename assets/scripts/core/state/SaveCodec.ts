import { L } from '../Loc';
import { ConfigMgr } from '../ConfigMgr';
import { BuffEntry, SAVE_VERSION, SaveData } from '../GameTypes';
import { Placement } from './Placement';

/**
 * Left edge of the defense area (tower.json constructionArea.x) used by older save versions.
 * The battlefield has been moved (more castle ground on the left for the tower menus), so towers of
 * an older save move by the same amount as the area. Versions not listed used the current layout.
 */
const AREA_X_OF_VERSION: { [version: number]: number } = { 1: 40, 2: 40, 3: 180, 4: 115, 5: 115, 6: 115, 7: 115 };

/**
 * Creating, validating and copying save data. Never touches the running game:
 * a broken save is rejected without damaging the current progress.
 */
export class SaveCodec {
    /** Fresh progress for a new game (heroRolls come from the caller). */
    static newGame(heroRolls: { [id: string]: BuffEntry[] }): SaveData {
        const cfg = ConfigMgr.building;
        const center = Placement.castleCenter();
        return {
            saveVersion: SAVE_VERSION,
            configVersion: ConfigMgr.version,
            savedAt: 0,
            state: 'Preparation',
            resources: { food: cfg.startResources.food || 0, material: cfg.startResources.material || 0, gold: cfg.startResources.gold || 0, core: cfg.startResources.core || 0, crystal: 0, soul: 0 },
            currentWave: 1,
            highestWave: 0,
            lastRewardedWave: 0,
            wallHp: 0,
            nextUid: 2,
            buildings: [{ uid: 1, id: 'base', level: 1, x: center.x, y: center.y }],
            towers: [],
            heroes: [],
            heroRolls,
            research: {},
            marketSeed: Math.floor(Math.random() * 1e9),
        };
    }

    /** Plain copy ready for JSON.stringify (stamps the time and versions). */
    static serialize(data: SaveData): SaveData {
        data.savedAt = Date.now();
        data.saveVersion = SAVE_VERSION;
        data.configVersion = ConfigMgr.version;
        return JSON.parse(JSON.stringify(data));
    }

    /**
     * Validate a raw save object. Missing / outdated fields get defaults;
     * buildings, towers, heroes and techs removed from the config are dropped.
     */
    static parse(raw: any): { data?: SaveData; error?: string } {
        if (!raw || typeof raw !== 'object') return { error: L('STR_ERR_SAVE_EMPTY') };
        if (typeof raw.saveVersion !== 'number') return { error: L('STR_ERR_SAVE_NOVER') };
        if (raw.saveVersion > SAVE_VERSION) return { error: L('STR_ERR_SAVE_NEWER', { v: raw.saveVersion, g: SAVE_VERSION }) };
        const n = (v: any, def: number, min = 0) => (typeof v === 'number' && !isNaN(v) ? Math.max(min, v) : def);
        const start = ConfigMgr.building.startResources;
        const res = raw.resources || {};
        const d: SaveData = {
            saveVersion: SAVE_VERSION,
            configVersion: n(raw.configVersion, 0),
            savedAt: n(raw.savedAt, 0),
            state: 'Preparation', // saves are only written between waves
            resources: { food: n(res.food, start.food || 0), material: n(res.material, start.material || 0), gold: n(res.gold, start.gold || 0), core: Math.floor(n(res.core, start.core || 0)), crystal: Math.floor(n(res.crystal, 0)), soul: Math.floor(n(res.soul, 0)) },
            currentWave: Math.floor(n(raw.currentWave, 1, 1)),
            highestWave: Math.floor(n(raw.highestWave, 0)),
            lastRewardedWave: Math.floor(n(raw.lastRewardedWave, 0)),
            wallHp: n(raw.wallHp, -1, -1),
            nextUid: Math.floor(n(raw.nextUid, 2, 2)),
            buildings: [],
            towers: [],
            heroes: [],
            heroRolls: {},
            research: {},
            marketSeed: Math.floor(n(raw.marketSeed, Math.floor(Math.random() * 1e9))),
            skillReady: {},
            heroSkills: {},
            books: {},
            skillUses: {},
            boughtBooks: {},
            heroStars: {},
            heroSix: {},
            gems: {},
            items: [],
            nextItemUid: 1,
            gemItems: [],
            nextGemUid: 1,
            passiveReady: {},
            spoilsPending: !!raw.spoilsPending,
        };
        const pr = raw.passiveReady && typeof raw.passiveReady === 'object' ? raw.passiveReady : {};
        for (const id in pr) if (ConfigMgr.passiveDef(id)) d.passiveReady![id] = Math.floor(n(pr[id], 0));
        // Skill cooldowns: only skills that still exist in skills.json.
        const ready = raw.skillReady && typeof raw.skillReady === 'object' ? raw.skillReady : {};
        for (const id in ready) if (ConfigMgr.skillDef(id) || ConfigMgr.heroDef(id)) d.skillReady![id] = Math.floor(n(ready[id], 0));
        // Hero skills, skill books, skill uses and the book offers bought this wave.
        const known = (id: any) => typeof id === 'string' && !!ConfigMgr.anySkillDef(id);
        const hs = raw.heroSkills && typeof raw.heroSkills === 'object' ? raw.heroSkills : {};
        for (const h in hs) if (ConfigMgr.heroDef(h) && Array.isArray(hs[h])) d.heroSkills![h] = hs[h].filter(known);
        const books = raw.books && typeof raw.books === 'object' ? raw.books : {};
        for (const id in books) if (known(id) && n(books[id], 0) > 0) d.books![id] = Math.floor(n(books[id], 0));
        const uses = raw.skillUses && typeof raw.skillUses === 'object' ? raw.skillUses : {};
        for (const h in uses) if (ConfigMgr.heroDef(h)) d.skillUses![h] = Math.floor(n(uses[h], 0));
        const bought = raw.boughtBooks && typeof raw.boughtBooks === 'object' ? raw.boughtBooks : {};
        for (const id in bought) if (known(id)) d.boughtBooks![id] = Math.floor(n(bought[id], 0));
        let maxUid = 1;
        const center = Placement.castleCenter();
        for (const b of (Array.isArray(raw.buildings) ? raw.buildings : [])) {
            const def = b && ConfigMgr.buildingDef(b.id);
            if (!def) continue; // building removed from config
            const level = Math.min(def.levels.length, Math.max(1, Math.floor(n(b.level, 1))));
            const uid = Math.floor(n(b.uid, d.nextUid++));
            maxUid = Math.max(maxUid, uid);
            // The base never moves. Other buildings keep their position when it is still valid;
            // old grid saves (col / row) and invalid positions get a free spot near the base.
            let x = center.x, y = center.y;
            if (b.id !== 'base') {
                const ok = typeof b.x === 'number' && typeof b.y === 'number' && Placement.placementOk(d.buildings, b.id, b.x, b.y, 0);
                const spot = ok ? { x: b.x, y: b.y } : Placement.freeSpot(d.buildings, b.id);
                if (!spot) continue;
                x = spot.x; y = spot.y;
            }
            if (b.id === 'base') d.buildings.unshift({ uid, id: b.id, level, x, y });
            else d.buildings.push({ uid, id: b.id, level, x, y });
        }
        if (!d.buildings.some(b => b.id === 'base')) return { error: L('STR_ERR_SAVE_NOBASE') };
        const modes: string[] = ConfigMgr.tower.targetModes.concat(['Smart']);
        for (const t of (Array.isArray(raw.towers) ? raw.towers : [])) {
            const def = t && ConfigMgr.towerDef(t.id);
            if (!def) continue;
            const uid = Math.floor(n(t.uid, d.nextUid++));
            maxUid = Math.max(maxUid, uid);
            // Ballista: on its fixed slot (the saved one when it is still a free slot, else the first free one).
            if (def.kind === 'ballista') {
                const slot = Placement.ballistaSlot(d.towers, n(t.x, 0), n(t.y, 0));
                if (!slot) continue;
                d.towers.push({ uid, id: t.id, level: Math.min(def.levels.length, Math.max(1, Math.floor(n(t.level, 1)))), x: slot.x, y: slot.y, targetMode: ConfigMgr.tower.defaults.targetMode });
                continue;
            }
            const oldX = AREA_X_OF_VERSION[raw.saveVersion];
            const shift = oldX === undefined ? 0 : ConfigMgr.tower.battlefield.constructionArea.x - oldX;
            let tx = n(t.x, 0) + shift, ty = n(t.y, 0);
            // Saves made with a different defense area: the tower moves to the closest valid spot.
            if (!Placement.towerSpotOk(d.towers, tx, ty, 0)) {
                const spot = Placement.nearestTowerSpot(d.towers, tx, ty);
                if (!spot) continue; // no room left at all
                tx = spot.x; ty = spot.y;
            }
            d.towers.push({
                uid, id: t.id,
                level: Math.min(def.levels.length, Math.max(1, Math.floor(n(t.level, 1)))),
                x: tx, y: ty,
                targetMode: modes.indexOf(t.targetMode) >= 0 ? t.targetMode : ConfigMgr.tower.defaults.targetMode,
            });
        }
        d.nextUid = Math.max(d.nextUid, maxUid + 1);
        for (const rawId of (Array.isArray(raw.heroes) ? raw.heroes : [])) { const id = String(rawId); if (ConfigMgr.heroDef(id) && d.heroes.indexOf(id) < 0) d.heroes.push(id); }
        const rolls = raw.heroRolls || {};
        for (const h of ConfigMgr.heroes.heroes) {
            const r = rolls[h.id];
            if (Array.isArray(r) && r.every((e: any) => e && typeof e.key === 'string' && typeof e.value === 'number')) d.heroRolls[h.id] = r;
        }
        const stars = raw.heroStars && typeof raw.heroStars === 'object' ? raw.heroStars : {};
        for (const h in stars) {
            const def = ConfigMgr.heroDef(h);
            if (def) { const k = Math.min(6 - def.stars, Math.floor(n(stars[h], 0))); if (k > 0) d.heroStars![h] = k; }
        }
        // Raw Gemstones and crafted equipment (only known items; uids unique).
        // Gems by kind and rarity; an older save kept a number per kind: those become Common.
        const gems = raw.gems && typeof raw.gems === 'object' ? raw.gems : {};
        const rarities = (ConfigMgr.equipment.gemRarities as any[]).map(r => r.id);
        for (const g of (ConfigMgr.equipment.gems as string[])) {
            const src = typeof gems[g] === 'number' ? { common: gems[g] } : gems[g] && typeof gems[g] === 'object' ? gems[g] : {};
            const bag: { [rarity: string]: number } = {};
            for (const r of rarities) { const v = Math.floor(n(src[r], 0)); if (v > 0) bag[r] = v; }
            if (Object.keys(bag).length) d.gems![g] = bag;
        }
        const seen: { [uid: number]: boolean } = {};
        for (const it of (Array.isArray(raw.items) ? raw.items : [])) {
            const uid = Math.floor(n(it && it.uid, 0));
            if (uid > 0 && !seen[uid] && ConfigMgr.equipItem(it.id)) {
                seen[uid] = true;
                const e: any = { uid, id: it.id };
                if (typeof it.rarity === 'string' && (ConfigMgr.equipment.gemRarities as any[]).some(r => r.id === it.rarity)) e.rarity = it.rarity;
                if (it.locked === true) e.locked = true;
                d.items!.push(e);
            }
        }
        d.nextItemUid = Math.max(Math.floor(n(raw.nextItemUid, 1)), 1 + d.items!.reduce((m, it) => Math.max(m, it.uid), 0));
        // Awakened gems: known kind and rarity, affixes valid (no repeat, as many as the rarity gives), unique uids.
        const gseen: { [uid: number]: boolean } = {};
        for (const g of (Array.isArray(raw.gemItems) ? raw.gemItems : [])) {
            const uid = Math.floor(n(g && g.uid, 0)), info = g && ConfigMgr.equipment.gemInfo ? ConfigMgr.equipment.gemInfo[g.kind] : null;
            const r = g ? (ConfigMgr.equipment.gemRarities as any[]).find(x => x.id === g.rarity) : null;
            if (uid <= 0 || gseen[uid] || !info || !r || !Array.isArray(g.affixes)) continue;
            const aff = g.affixes.map((x: any) => Math.floor(n(x, -1)));
            if (aff.length !== Math.min(r.attributes, info.affixes.length) || aff.some((x: number, i: number) => x < 0 || x >= info.affixes.length || aff.indexOf(x) !== i)) continue;
            gseen[uid] = true;
            d.gemItems!.push(g.locked === true ? { uid, kind: g.kind, rarity: g.rarity, affixes: aff, locked: true } : { uid, kind: g.kind, rarity: g.rarity, affixes: aff });
        }
        d.nextGemUid = Math.max(Math.floor(n(raw.nextGemUid, 1)), 1 + d.gemItems!.reduce((m, g) => Math.max(m, g.uid), 0));
        // 6-star heroes: class formation, equipment slots (only known slots) and a deployment to an existing target.
        const six = raw.heroSix && typeof raw.heroSix === 'object' ? raw.heroSix : {};
        const worn: { [uid: number]: boolean } = {};
        const slots: string[] = (ConfigMgr.heroes.sixStar && ConfigMgr.heroes.sixStar.equipmentSlots) || [];
        for (const h in six) {
            const def = ConfigMgr.heroDef(h), s = six[h];
            if (!def || !s || typeof s !== 'object' || def.stars + (d.heroStars![h] || 0) < 6) continue;
            const eq: { [k: string]: number | null } = {};
            // A slot keeps a crafted piece (uid) of that slot, worn by one hero only.
            for (const k of slots) {
                const uid = s.equipment ? Math.floor(n(s.equipment[k], 0)) : 0;
                const it = uid > 0 && !worn[uid] ? d.items!.find(x => x.uid === uid) : null;
                const def = it ? ConfigMgr.equipItem(it.id) : null;
                eq[k] = def && def.slot === k ? uid : null;
                if (eq[k]) worn[uid] = true;
            }
            const dep = s.deployed, list: any[] = dep && dep.kind === 'tower' ? d.towers : d.buildings;
            const ok = dep && (dep.kind === 'tower' || dep.kind === 'building') && list.some(t => t.uid === dep.uid);
            d.heroSix![h] = { formation: typeof s.formation === 'string' ? s.formation : null, equipment: eq, deployed: ok ? { kind: dep.kind, uid: Math.floor(dep.uid) } : null };
        }
        let research = raw.research || {};
        if (raw.saveVersion < 5) research = SaveCodec.migrateResearch(research, d);
        if (raw.saveVersion < 6) research = SaveCodec.migrateMastery(research);
        if (raw.saveVersion < 7) research = SaveCodec.migratePiercing(research);
        for (const t of ConfigMgr.research.techs) {
            const lv = research[t.id];
            if (typeof lv === 'number' && lv > 0) d.research[t.id] = t.maxLevel ? Math.min(t.maxLevel, Math.floor(lv)) : Math.floor(lv);
        }
        return { data: d };
    }

    /**
     * Saves made before the research tree (version < 5) keep their technology levels:
     *  - effect research up to Lv 10 is split into the tier 2 rate node (5 levels) and the tier 3 one,
     *    and the effect's "Unlock" node is given;
     *  - every node with a level gets its parents at max level (the tree path is opened for free);
     *  - "Hero Scholarship" is given when the Research Lab is Lv 2 or more (skills could be learned before).
     */
    /**
     * Saves made before the effect Mastery technologies (version < 6): an effect whose two chance
     * technologies are at max level gets its Mastery at max level, so it keeps the full strength it had.
     */
    static migrateMastery(research: any): { [id: string]: number } {
        const out: { [id: string]: number } = Object.assign({}, research);
        for (const t of ConfigMgr.research.techs) {
            if (typeof t.buffKey !== 'string' || t.buffKey.indexOf('effectMastery:') !== 0) continue;
            // The second chance technology of the effect (the Masteries now hang under Tower Awakening).
            const p = ConfigMgr.techDef('r_fx_' + t.buffKey.slice('effectMastery:'.length) + '_2');
            if (p && (out[p.id] || 0) >= p.maxLevel) out[t.id] = t.maxLevel;
        }
        return out;
    }

    /**
     * Saves made before Armor / Spell Piercing were split in 3 nodes (version < 7): the old level (10 at most)
     * goes to I (2 levels), then II (3 more), then III (5 more).
     */
    static migratePiercing(research: any): { [id: string]: number } {
        const out: { [id: string]: number } = Object.assign({}, research);
        for (const id of ['r_pdef', 'r_mdef']) {
            const lv = Math.floor(out[id] || 0);
            if (lv <= 2) continue;
            out[id] = 2;
            out[id + '_2'] = Math.min(3, lv - 2);
            if (lv > 5) out[id + '_3'] = Math.min(5, lv - 5);
        }
        return out;
    }

    static migrateResearch(old: any, d: SaveData): { [id: string]: number } {
        const out: { [id: string]: number } = {};
        for (const id in old) if (typeof old[id] === 'number' && old[id] > 0) out[id] = Math.floor(old[id]);
        for (const id in old) {
            const m = /^r_fx_(.+)$/.exec(id);
            if (!m || !(out[id] > 0) || !ConfigMgr.techDef('r_fxu_' + m[1])) continue;
            const lv = out[id];
            out['r_fxu_' + m[1]] = 1;
            out[id] = Math.min(5, lv);
            if (lv > 5) out[id + '_2'] = lv - 5;
        }
        const lab = d.buildings.filter(b => b.id === 'research').reduce((a, b) => Math.max(a, b.level), 0);
        if (lab >= 2 && ConfigMgr.techDef('r_hero_skill')) out['r_hero_skill'] = 1;
        for (const id of Object.keys(out)) {
            let t = ConfigMgr.techDef(id);
            while (t && t.parent) {
                const p = ConfigMgr.techDef(t.parent);
                if (!p) break;
                out[p.id] = Math.max(out[p.id] || 0, p.maxLevel);
                t = p;
            }
        }
        return out;
    }
}
