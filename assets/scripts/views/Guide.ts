import { Node, Sprite, Label, BlockInputEvents, instantiate, isValid } from 'cc';
import { L } from '../core/Loc';
import { WaveMgr } from '../combat/WaveMgr';
import { ResearchService } from '../core/services/ResearchService';
import { ConfigMgr } from '../core/ConfigMgr';
import { G } from '../core/Globals';
import { ResourceMgr } from '../core/ResourceMgr';
import { DefTab } from './common/DefTab';
import type { IOverlay } from './Overlays';
import { GuideWindowView } from './popups/GuideWindowView';
import { templateButton } from './common/ButtonTemplate';
import { FillBar, PrefabUi } from './common/PrefabUi';
import { ScrollList, hex } from './common/UIKit';

/**
 * One goal of the guide: done (greyed, ticked), or to do; `ready` = it can be done right now (red dot);
 * `priority` 1-5 (stars, 5 = first); `late` = a goal of a past stage that is still not reached.
 */
export interface GuideItem { title: string; detail: string; done: boolean; ready: boolean; warn?: boolean; priority: number; late?: boolean; target?: GuideTarget; }

/**
 * Where a tap on a goal takes the player: a technology of the research tree (centred and opened), a castle building
 * (selected; "build": the castle Build menu), the battlefield ("towerBuild": its Build Tower menu) or the heroes.
 */
export interface GuideTarget { tech?: string; building?: string; build?: boolean; screen?: 'outCastle' | 'heroes'; towerBuild?: boolean; }

/** A stage of the guide (guide.json "stages"): its goals, and whether it is the current / a past stage. */
export interface GuideStage { key: string; title: string; note: string; until: number | null; current: boolean; past: boolean; items: GuideItem[]; }

type Goal = Omit<GuideItem, 'priority' | 'late'>;

/**
 * Guide (castle, button at the bottom right): the goals of a game by stage (before wave 30, 50, 70, 90, after),
 * in the order a good player reaches them, like the progression bot (tools/harness/prog.js). Stages, goals and
 * their priority (1-5 stars) are in guide.json "stages". Reached goals are greyed out with a tick; a red dot marks
 * the goals of the current (and past) stages that can be done right now, and the castle button gets a red dot
 * when there is at least one. The Enemy armor needed for the next wave (Armor / Spell Piercing) is a goal of
 * every wave.
 */
export class Guide {
    /** Every stage with its goals; unfinished goals of past stages are moved to the current stage (late). */
    static stages(): GuideStage[] {
        const rm = ResourceMgr.inst;
        const defs: any[] = (ConfigMgr.guide && ConfigMgr.guide.stages) || [];
        if (!rm.data) return [];
        const wave = rm.data.currentWave;
        // Current stage: the first one whose "until" wave is not passed yet (null: the last stage).
        let cur = defs.findIndex(s => s.until === null || (s.until > 0 && wave <= s.until));
        if (cur < 0) cur = defs.length - 1;
        const out: GuideStage[] = defs.map((s, i) => ({
            key: 'stage' + i, note: s.until === 0 ? '' : s.title,
            title: s.until === 0 ? s.title : s.until === null ? L('STR_G_AFTER_WAVE_SHORT', { n: Guide.lastUntil(defs) }) : L('STR_G_BEFORE_WAVE_SHORT', { n: s.until }),
            until: s.until, current: i === cur, past: s.until !== 0 && i < cur,
            items: (s.goals || []).map((g: any) => {
                const it = Guide.goal(g) as GuideItem;
                it.priority = Math.max(1, Math.min(5, g.priority || 3));
                return it;
            }).filter((it: GuideItem) => !!it.title),
        }));
        // A stage whose goals are all reached early: the next stage is the current one.
        while (cur < out.length - 1 && out[cur].items.every(it => it.done)) cur++;
        out.forEach((s, i) => { s.current = i === cur; s.past = s.until !== 0 && i < cur; });
        // Late goals: from the past stages into the current one.
        for (const s of out) {
            if (!s.past) continue;
            const late = s.items.filter(it => !it.done);
            s.items = s.items.filter(it => it.done);
            for (const it of late) { it.late = true; it.warn = true; out[cur].items.push(it); }
        }
        // Future stages: no red dot (do the goals of the current stage first).
        for (const s of out) if (s.until !== 0 && !s.past && !s.current) for (const it of s.items) it.ready = false;
        // Order inside a stage: goals to do (higher priority first, those that can be done now first), then reached.
        for (const s of out) {
            s.items.sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || b.priority - a.priority || (b.ready ? 1 : 0) - (a.ready ? 1 : 0));
        }
        return out;
    }

    /** Every goal, all stages together. */
    static items(): GuideItem[] {
        return Guide.stages().reduce((a: GuideItem[], s) => a.concat(s.items), []);
    }

    /** True when at least one goal can be done right now (red dot of the castle button). */
    static hasReady(): boolean { return Guide.items().some(i => i.ready); }

    /** Closes the guide and opens what a goal needs (GuideTarget). */
    static go(t: GuideTarget) {
        const main: any = G.main;
        main.closeOverlay();
        if (t.tech) { main.openOverlay('research', t.tech); return; }
        if (t.screen === 'heroes') { main.goto('heroes'); return; }
        if (t.screen === 'outCastle') {
            if (main.screenName !== 'outCastle') main.goto('outCastle');
            if (t.towerBuild && main.screen && main.screen.guideFocus) main.screen.guideFocus('towerBuild');
            return;
        }
        if (t.building || t.build) {
            if (main.screenName !== 'inCastle') main.goto('inCastle');
            if (main.screen && main.screen.guideFocus) main.screen.guideFocus(t.build ? '' : t.building);
        }
    }

    private static lastUntil(defs: any[]): number {
        return defs.reduce((m, s) => (s.until ? Math.max(m, s.until) : m), 0);
    }

    /** One goal of guide.json: title, progress, reached, can be done now. */
    private static goal(g: any): Goal {
        const rm = ResourceMgr.inst;
        const d = rm.data;
        const tech = (id: string) => rm.techLevel(id);
        const maxed = (id: string) => { const t = ConfigMgr.techDef(id); return !!t && rm.techLevel(id) >= t.maxLevel; };
        const canResearch = (id: string) => !!ConfigMgr.techDef(id) && !rm.techBlock(id) && rm.canAfford(rm.techCost(id));
        const make = (title: string, detail: string, done: boolean, ready: boolean, warn = false, target?: GuideTarget): Goal => ({ title, detail, done, ready: !done && ready, warn: !done && warn, target });
        // First technology of a list to research: one that can be bought now, else one not at max level.
        const firstTech = (ids: string[]) => ids.find(id => !maxed(id) && canResearch(id)) || ids.find(id => !maxed(id) && !rm.techBlock(id)) || ids.find(id => !maxed(id)) || ids[0];
        const techT = (ids: string[]): GuideTarget => ({ tech: firstTech(ids) });
        const baseMax = ConfigMgr.buildingDef('base').levels.length;
        const towers = rm.towerCount, limit = rm.towerLimit;
        // Most heroes a player can own (hero limit of the highest Base level).
        const allHeroes = ConfigMgr.buildingDef('base').levels.reduce((m: number, l: any) => Math.max(m, l.heroLimit || 0), 0) || ConfigMgr.heroes.heroes.length;
        const finite = () => ConfigMgr.research.techs.filter((t: any) => t.maxLevel > 0 && !t.afterAwakening && t.id !== 'r_awaken' && !ResearchService.outsideAwakening(t));
        switch (g.id) {
            case 'armor': {
                const wave = d.currentWave, def = WaveMgr.defense(wave);
                const have = [rm.buff('enemyPhysicDefReduce'), rm.buff('enemyMagicDefReduce')];
                const need = [DefTab.needed(def.physic), DefTab.needed(def.magic)];
                const short = have[0] < need[0] || have[1] < need[1];
                const pierce = ['r_pdef', 'r_pdef_2', 'r_pdef_3', 'r_mdef', 'r_mdef_2', 'r_mdef_3'];
                const next = WaveMgr.nextDefenseWave(wave);
                return make(L('STR_G_ARMOR', { n: wave }),
                    L('STR_G_ARMOR_STATE', { p: have[0], pn: need[0], m: have[1], mn: need[1] }) + (short && !pierce.some(id => !rm.techBlock(id)) ? L('STR_G_UPGRADE_LAB') : next ? L('STR_G_DEF_RISES', { n: next }) : ''),
                    !short, short && pierce.some(canResearch), short, techT(pierce));
            }
            case 'wall': {
                const pct = Math.round(d.wallHp / rm.wallMaxHp() * 100);
                return make(L('STR_G_WALL'), L('STR_G_WALL_STATE', { n: pct }), pct >= 70, pct < 70 && rm.canAfford(rm.wallRepairCost()), pct < 50, { screen: 'outCastle' });
            }
            case 'base': {
                const base = d.buildings.find(b => b.id === 'base');
                const bc = base ? rm.buildingUpgradeCost(base) : null;
                return make(rm.baseLevel >= baseMax ? L('STR_G_BASE_MAX', { n: baseMax }) : L('STR_G_BASE_UP', { n: baseMax }),
                    L('STR_G_BASE_STATE', { lv: rm.baseLevel, max: baseMax }), rm.baseLevel >= baseMax, !!bc && rm.canAfford(bc), false, { building: 'base' });
            }
            case 'farms': case 'workshops': case 'lab': {
                const id = g.id === 'farms' ? 'farm' : g.id === 'workshops' ? 'material' : 'research';
                const name = g.id === 'farms' ? L('STR_G_FARMS') : g.id === 'workshops' ? L('STR_G_WORKSHOPS') : L('STR_G_THE_LAB');
                const n = rm.countBuildings(id), m = rm.maxBuildingCount(id);
                return make(L('STR_G_BUILD_X', { name }), `${n} / ${m}` + (rm.baseLevel < baseMax ? L('STR_G_MORE_PER_BASE') : ''), n >= m, n < m && rm.canAfford(ConfigMgr.buildingDef(id).levels[0].cost), false, n < m ? { build: true } : { building: id });
            }
            case 'buildings': {
                const behind = d.buildings.filter(b => b.id !== 'base' && b.level < rm.baseLevel);
                return make(L('STR_G_UP_BUILDINGS', { n: rm.baseLevel }), behind.length ? L('STR_G_BUILDINGS_LEFT', { n: behind.length }) : L('STR_ALL_DONE'),
                    behind.length === 0 && rm.baseLevel >= baseMax, behind.some(b => { const c = rm.buildingUpgradeCost(b); return !!c && rm.canAfford(c); }),
                    false, { building: behind.length ? behind.slice().sort((p, q) => p.level - q.level)[0].id : 'base' });
            }
            case 'towers': {
                const cheapest = ['crossbow', 'crystal', 'catapult'].map(id => ConfigMgr.towerDef(id).buildCost).find(c => rm.canAfford(c));
                return make(L('STR_G_BUILD_TOWERS'), L('STR_G_TOWERS_STATE', { n: towers, max: limit }), towers >= limit && rm.baseLevel >= baseMax, !!cheapest && towers < limit, false, { screen: 'outCastle', towerBuild: towers < limit });
            }
            case 'towerLevel': {
                const tl = Math.min(3, rm.baseLevel);
                const low = d.towers.filter(t => t.level < tl);
                return make(L('STR_G_UP_TOWERS', { n: tl }), low.length ? L('STR_G_TOWERS_LOW', { n: low.length, lv: tl }) : L('STR_ALL_DONE'),
                    low.length === 0 && tl >= 3 && towers > 0, low.some(t => { const c = rm.towerUpgradeCost(t); return !rm.towerUpgradeBlock(t) && !!c && rm.canAfford(c); }), false, { screen: 'outCastle' });
            }
            case 'scholarship':
                return make(L('STR_G_SCHOLARSHIP'), L('STR_G_SCHOLARSHIP_TEXT'), tech('r_hero_skill') > 0, canResearch('r_hero_skill'), false, { tech: 'r_hero_skill' });
            case 'smart':
                return make(L('STR_G_SMART'), L('STR_G_SMART_TEXT'), tech('r_smart') > 0, canResearch('r_smart'), false, { tech: 'r_smart' });
            case 'research': case 'researchAll': {
                const f = finite(), left = f.filter((t: any) => !maxed(t.id));
                const target = g.id === 'researchAll' ? f.length : Math.min(f.length, g.target || f.length);
                const n = f.length - left.length;
                return make(g.id === 'researchAll' ? L('STR_G_RESEARCH_ALL') : L('STR_G_RESEARCH_N', { n: target }),
                    L('STR_G_N_MAX', { n, max: target }), n >= target, left.some((t: any) => canResearch(t.id)), false, left.length ? techT(left.map((t: any) => t.id)) : undefined);
            }
            case 'heroes': {
                const n = d.heroes.length, target = Math.min(allHeroes, g.target || allHeroes);
                return make(L('STR_G_RECRUIT', { n: target }), `${n} / ${target}` + (rm.heroLimit < target ? L('STR_G_HERO_LIMIT', { n: rm.heroLimit }) : ''),
                    n >= target, n < rm.heroLimit && rm.canAfford(rm.recruitCost()), false, { screen: 'heroes' });
            }
            case 'skills': {
                if (tech('r_hero_skill') <= 0) return make(g.perHero === 'full' ? L('STR_G_FILL_SLOTS') : L('STR_G_TEACH'), L('STR_G_SCHOLARSHIP_FIRST'), false, false, false, { tech: 'r_hero_skill' });
                const learned = d.heroes.reduce((a, h) => a + rm.skills.learned(h).length, 0);
                const free = d.heroes.filter(h => rm.skills.canLearnMore(h));
                const canTeach = free.some(h => rm.skills.learnableBooks(h).length > 0) && rm.canAfford(rm.skills.learnCost);
                const books = L('STR_G_BOOKS', { n: rm.skills.ownedBooks().length });
                if (g.perHero === 'full') {
                    const five = d.heroes.filter(h => rm.heroes.stars(h) >= 5).length;
                    return make(L('STR_G_FILL_SLOTS_5'), L('STR_G_SLOTS_STATE', { n: learned, free: free.length, books }),
                        free.length === 0 && d.heroes.length >= allHeroes && five >= d.heroes.length, canTeach, false, { screen: 'heroes' });
                }
                const without = d.heroes.filter(h => rm.skills.learned(h).length === 0).length;
                return make(L('STR_G_TEACH'), L('STR_G_TEACH_STATE', { n: d.heroes.length - without, max: d.heroes.length, books }),
                    without === 0 && d.heroes.length >= allHeroes, canTeach, false, { screen: 'heroes' });
            }
            case 'halo': {
                const halos = d.towers.filter(t => t.id === 'halo').length;
                return make(L('STR_G_HALO'), tech('r_halo') > 0 ? L('STR_G_HALO_STATE', { n: halos }) : L('STR_G_HALO_RESEARCH'),
                    halos >= 4, tech('r_halo') > 0 ? towers < limit && rm.canAfford(ConfigMgr.towerDef('halo').buildCost) : canResearch('r_halo'), false,
                    tech('r_halo') > 0 ? { screen: 'outCastle', towerBuild: true } : { tech: 'r_halo' });
            }
            case 'awaken':
                return make(L('STR_G_AWAKENING'), L('STR_G_AWAKENING_TEXT'), tech('r_awaken') > 0, canResearch('r_awaken'), false, { tech: 'r_awaken' });
            case 'masteries': {
                const mast = ConfigMgr.research.techs.filter((t: any) => /^r_fxm_/.test(t.id));
                const n = mast.filter((t: any) => maxed(t.id)).length;
                return make(L('STR_G_MASTERIES'), tech('r_awaken') > 0 ? L('STR_G_N_MAX', { n, max: mast.length }) : L('STR_G_AFTER_AWAKENING'), n >= mast.length, mast.some((t: any) => canResearch(t.id)), false, techT(mast.map((t: any) => t.id)));
            }
            case 'treeRest': {
                const after = ConfigMgr.research.techs.filter((t: any) => t.maxLevel > 0 && t.afterAwakening && !/^r_fxm_/.test(t.id));
                const n = after.filter((t: any) => maxed(t.id)).length;
                return make(L('STR_G_REST'), tech('r_awaken') > 0 ? L('STR_G_N_MAX', { n, max: after.length }) : L('STR_G_AFTER_AWAKENING'), n >= after.length, after.some((t: any) => canResearch(t.id)), false, techT(after.map((t: any) => t.id)));
            }
            case 'promote': {
                const n = d.heroes.length, five = d.heroes.filter(h => rm.heroes.stars(h) >= 5).length;
                return make(L('STR_G_PROMOTE'), L('STR_G_PROMOTE_STATE', { n: five, max: n }), n >= allHeroes && five >= n,
                    d.heroes.some(h => !rm.heroes.promoteBlock(h) && !!rm.heroes.promoteCost(h) && rm.canAfford(rm.heroes.promoteCost(h)!)), false, { screen: 'heroes' });
            }
            case 'crystals': {
                // Crystals of Life: dropped by the bosses with Gift from Death (waves.json crystalDrop); they pay the Tier 4.
                const have = rm.get('crystal'), spent = ConfigMgr.research.techs.some((t: any) => t.tier === 4 && tech(t.id) > 0);
                return make(L('STR_G_CRYSTALS'), L('STR_G_CRYSTALS_STATE', { n: have }), have > 0 || spent, false, false, { tech: 'r_ballista' });
            }
            case 'crystalTech': {
                // Tier 4 order (guide.json "step"): what to buy first with the Crystals of Life.
                const t = ConfigMgr.techDef(g.tech);
                if (!t) return make('', '', true, false);
                const lv = tech(g.tech), cost = rm.techCost(g.tech), block = rm.techBlock(g.tech);
                const need = cost && cost.crystal ? L('STR_G_T4_COST', { c: cost.crystal, have: rm.get('crystal') }) : '';
                const why = g.why ? ' - ' + L('STR_G_T4_WHY_' + String(g.why).toUpperCase()) : '';
                return make(L('STR_G_T4_STEP', { n: g.step || 1, name: t.name }),
                    L('STR_G_T4_STATE', { lv, max: t.maxLevel }) + (lv < t.maxLevel ? (block && block !== L('STR_ALREADY_MAX') && block !== L('STR_ERR_NEED_CRYSTAL') ? ' - ' + block : need ? ' - ' + need : '') : '') + why,
                    lv >= t.maxLevel, canResearch(g.tech), false, { tech: g.tech });
            }
            case 'endless': {
                const t = ConfigMgr.techDef(g.tech);
                if (!t) return make('', '', true, false);
                const lv = tech(g.tech), target = g.target || 1;
                return make(L('STR_G_ENDLESS', { name: t.name, n: target }), L('STR_G_ENDLESS_STATE', { lv, max: target, label: t.label || '' }), lv >= target, canResearch(g.tech), false, { tech: g.tech });
            }
        }
        return make('', '', true, false);
    }
}

/**
 * The guide window (prefabs/popups/GuideWindow): overall progress, then the stages (every wave, the current one,
 * the next ones, the stages done) as collapsible sections (tap the head) with their goals in a card. Tap a goal:
 * the guide closes and opens what it needs (Guide.go). Tap the stars: a tooltip says what the priority means.
 */
export class GuideOverlay implements IOverlay {
    root: Node;
    /** Collapsed stages (key), kept while the game runs; past stages start collapsed. */
    private static collapsed: { [key: string]: boolean } = {};
    private v: GuideWindowView;
    private list: ScrollList;
    private tip: Node | null = null;
    private bar: FillBar | null = null;

    constructor(parent: Node) {
        const v = this.v = PrefabUi.view('popups/GuideWindow', parent, GuideWindowView);
        const size = PrefabUi.size(v.node);
        const W = Math.min(size.width, G.main.W - 20), H = Math.min(size.height, G.main.H - 20);
        if (W !== size.width || H !== size.height) v.resize(W, H);
        v.setTitle(L('STR_G_WINDOW'));
        this.root = v.node;
        if (v.backing) v.backing.addComponent(BlockInputEvents);
        const veil = v.node.getChildByName('Veil');
        if (veil) veil.on(Node.EventType.TOUCH_END, () => G.main.closeOverlay(), this);
        if (v.buttonBar) templateButton(v.buttonBar, L('STR_CLOSE'), { width: 160, onClick: () => G.main.closeOverlay() });
        if (v.progressBar) this.bar = new FillBar(v.progressBar, '#7bd66a');
        const area = PrefabUi.size(v.listArea!);
        this.list = new ScrollList(v.listArea!, 0, 0, area.width, area.height, false);
        this.render();
    }

    /** Builds the progress bar and the list again (after a stage is collapsed / expanded). */
    private render() {
        const v = this.v, list = this.list;
        const keepScroll = list.scroll;
        list.clear();
        this.hideTip();
        const stages = Guide.stages();
        const order = stages.filter(s => s.until === 0).concat(stages.filter(s => s.current), stages.filter(s => s.until !== 0 && !s.past && !s.current), stages.filter(s => s.past));
        // Overall progress: the goals of every stage up to the current one.
        const counted = stages.filter(s => s.until === 0 || s.past || s.current).reduce((a: GuideItem[], s) => a.concat(s.items), []);
        const done = counted.filter(i => i.done).length;
        if (v.progressLabel) v.progressLabel.string = L('STR_G_PROGRESS');
        if (v.progressText) v.progressText.string = done + ' / ' + counted.length;
        if (this.bar) this.bar.set(counted.length ? done / counted.length : 0);
        const tpl = v.templates!;
        const headT = tpl.getChildByName('StageHead')!, cardT = tpl.getChildByName('Card')!, rowT = tpl.getChildByName('GoalRow')!;
        const rowH = PrefabUi.size(rowT).height;
        let y = -4;
        for (const s of order) {
            if (s.items.length === 0) continue;
            const key = s.key;
            if (GuideOverlay.collapsed[key] === undefined) GuideOverlay.collapsed[key] = s.past;
            const closed = GuideOverlay.collapsed[key];
            // Stage head: arrow, title, note, reached count.
            const head = instantiate(headT);
            list.content.addChild(head);
            head.active = true;
            const hh = PrefabUi.size(head).height;
            head.setPosition(0, y - hh / 2, 0);
            y -= hh;
            const own = s.items.filter(i => !i.late);
            const reached = own.filter(i => i.done).length;
            const lab = (n: Node, name: string) => PrefabUi.child(n, name, Label);
            const arrow = lab(head, 'Arrow'), title = lab(head, 'Title'), note = lab(head, 'Note');
            if (arrow) arrow.string = closed ? '►' : '▼';
            if (title) {
                title.string = (s.title + (s.current ? L('STR_G_NOW') : '')).toUpperCase();
                title.color = hex(s.past ? '#a8a2b8' : '#f2c14e');
            }
            if (note) {
                note.string = s.note + (s.past ? ' · ' + L('STR_G_COMPLETED') : '');
                note.node.active = !!note.string;
            }
            const count = head.getChildByName('Count');
            if (count) {
                const cl = lab(count, 'Label');
                if (cl) cl.string = reached + ' / ' + own.length;
                const bg = PrefabUi.child(count, 'Bg', Sprite);
                if (bg) bg.color = hex(own.length && reached >= own.length ? '#3f8f5b' : s.current || s.until === 0 ? '#b0802a' : '#5a6385');
            }
            list.tap(head, () => { GuideOverlay.collapsed[key] = !GuideOverlay.collapsed[key]; G.main.playSfx('click'); this.render(); });
            if (closed) { y -= 6; continue; }
            // Goal card.
            const card = instantiate(cardT);
            list.content.addChild(card);
            card.active = true;
            card.setPosition(0, y, 0);
            const pad = 6, ch = s.items.length * rowH + pad * 2;
            const cbg = card.getChildByName('Bg');
            if (cbg) { PrefabUi.setSize(cbg, PrefabUi.size(card).width / (cbg.scale.x || 1), ch / (cbg.scale.y || 1)); cbg.setPosition(0, -ch / 2, 0); }
            s.items.forEach((it, i) => {
                const row = instantiate(rowT);
                card.addChild(row);
                row.active = true;
                row.setPosition(0, -pad - rowH / 2 - i * rowH, 0);
                const t = lab(row, 'Title'), d = lab(row, 'Detail');
                if (t) {
                    t.string = it.title + (it.late ? L('STR_G_LATE') : '');
                    t.color = hex(it.done ? '#c4c8d8' : it.warn ? '#ffb0a8' : '#ffffff');
                }
                if (d) { d.string = it.detail; d.color = hex(it.done ? '#b4b8c8' : it.warn ? '#ffd0c8' : '#e0e4f4'); }
                // Long texts: a smaller font so they stay left of the stars.
                const room = PrefabUi.size(row).width - 38 - 110;
                for (const l of [t, d]) if (l && l.string.length * l.fontSize * 0.55 > room) l.fontSize = Math.max(11, Math.floor(room / (l.string.length * 0.55)));
                const check = row.getChildByName('Check');
                const tick = check ? check.getChildByName('Tick') : null;
                if (tick) tick.active = it.done;
                const dot = row.getChildByName('Dot');
                if (dot) dot.active = it.ready;
                const div = row.getChildByName('Divider');
                if (div) div.active = i < s.items.length - 1;
                const stars = row.getChildByName('Stars');
                const sl = stars ? lab(stars, 'Label') : null;
                if (sl) {
                    sl.string = '★'.repeat(it.priority) + '☆'.repeat(5 - it.priority);
                    sl.color = hex(it.done ? '#c9b98a' : '#ffd35a');
                }
                // (a tap on the stars shows the tooltip instead of following the goal)
                let onStars = false;
                if (stars) {
                    stars.on(Node.EventType.TOUCH_START, () => { onStars = true; }, this);
                    list.tap(stars, () => this.showTip(stars, it.priority));
                }
                // Tap the goal: go where it can be done.
                if (it.target) {
                    const target = it.target;
                    list.tap(row, () => { const stars = onStars; onStars = false; if (stars) return; G.main.playSfx('click'); Guide.go(target); });
                }
            });
            y -= ch + 10;
        }
        list.setContentHeight(-y + 4);
        list.scrollBy(keepScroll);
    }

    /** Tooltip of the priority stars, next to them; a tap anywhere else (or 3 s) hides it. */
    private showTip(stars: Node, priority: number) {
        this.hideTip();
        const tpl = this.v.templates!.getChildByName('Tooltip');
        if (!tpl) return;
        const tip = instantiate(tpl);
        this.v.box!.addChild(tip);
        tip.active = true;
        const l = PrefabUi.child(tip, 'Label', Label);
        if (l) l.string = L('STR_G_PRIORITY_' + priority);
        // Position: left of the stars, inside the window.
        const w = stars.worldPosition, b = this.v.box!.worldPosition;
        const tw = PrefabUi.size(tip).width, th = PrefabUi.size(tip).height, bw = PrefabUi.size(this.v.box!).width / 2, bh = PrefabUi.size(this.v.box!).height / 2;
        const x = Math.max(-bw + tw / 2 + 20, Math.min(bw - tw / 2 - 20, w.x - b.x - tw / 2));
        const y = Math.max(-bh + th / 2 + 60, Math.min(bh - th / 2 - 20, w.y - b.y + th / 2 + 18));
        tip.setPosition(x, y, 0);
        tip.addComponent(BlockInputEvents);
        tip.on(Node.EventType.TOUCH_END, () => this.hideTip(), this);
        this.tip = tip;
        G.main.after(3, () => { if (this.tip === tip) this.hideTip(); });
    }

    private hideTip() { if (this.tip && isValid(this.tip)) this.tip.destroy(); this.tip = null; }

    destroy() { this.root.destroy(); }
}
