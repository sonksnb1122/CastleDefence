// Progression simulator: a bot plays the real game code (economy + combat) following the
// intended priority: just enough towers -> production -> lab -> research -> upgrades -> repeat.
// Usage: node prog.js <maxWave> [variant] [seed]
//   variant: good (default) | lazy (skips research) | slow (production -25%) | heroes (recruits with leftovers)
const path = require('path');
const SIM = path.resolve(__dirname, '../../sim_build');   // <project>/sim_build (made by tools/sim/build.js)
const cc = require(path.join(SIM, 'node_modules/cc'));
const B = path.join(SIM, 'assets/scripts') + '/';
const { Main } = require(B + 'Main.js');
require(B + 'views/Tutorial.js').Tutorial.enabled = false;   // tutorials are tested on their own (tutorial_test.js)
const { ResourceMgr } = require(B + 'core/ResourceMgr.js');
const { ConfigMgr } = require(B + 'core/ConfigMgr.js');
const { WaveMgr } = require(B + 'combat/WaveMgr.js');
const { SkillManager } = require(B + 'combat/SkillManager.js');
const maxWave = +(process.argv[2] || 40), variant = process.argv[3] || 'good', seed = +(process.argv[4] || 1);
// Deterministic random per seed.
let s0 = seed * 9301 + 49297; Math.random = () => { s0 = (s0 * 16807) % 2147483647; return (s0 - 1) / 2147483646; };
const canvas = new cc.Node('Canvas'); const mainNode = new cc.Node('Main'); canvas.addChild(mainNode); mainNode.setPosition(512, 288);
const main = mainNode.addComponent(Main); main.onLoad(); main.start(); for (const c of mainNode._comps) for (const t of (c._timers || []).splice(0)) t.fn();
const rm = ResourceMgr.inst;
main.newGame();
if (process.env.HPK) { const k = +process.env.HPK, ob = WaveMgr.build; WaveMgr.build = w => { const p = ob(w); for (const e of p.entries) e.hpMul *= k; return p; }; }
if (process.env.HPG) ConfigMgr.waves.growth.hp = +process.env.HPG;
if (process.env.NOBUFF) { const drop = process.env.NOBUFF.split(','); const ob = rm.heroBuffs.bind(rm); rm.heroBuffs = id => ob(id).filter(e => drop.indexOf(e.key) < 0); }
if (variant === 'slow') { const orig = rm.production.bind(rm); rm.production = b => { const p = orig(b); for (const k in p) p[k] = Math.floor(p[k] * 0.75); return p; }; }

// Tower spots: 6 x 6 grid inside the defense area, closest to the wall first.
const a = ConfigMgr.tower.battlefield.constructionArea;
const spots = [];
for (let c = 0; c < 6; c++) for (let r = 0; r < 6; r++) spots.push([Math.round(a.x + a.width - 26 - c * 54), Math.round(a.y + 20 + r * 58 + (c % 2) * 12)]);
// Halo Spires (once researched): 4 of them in the front column, next to the wall, spread over the enemy lane
// (the enemy projectiles all end there; the buff has no range limit). These spots are kept free for them.
const HALO_SPOTS = [[0, 0], [0, 2], [0, 3], [0, 5]].map(([c, r]) => spots[c * 6 + r]);
const NOHALO = !!process.env.NOHALO;
const normalSpots = spots.filter(p => NOHALO || HALO_SPOTS.indexOf(p) < 0);
// Mix by column: crossbow near the wall, then crystal, then catapult.
let typeFor = i => { const c = Math.floor(i / 6); return ['crossbow', 'crystal', 'crossbow', 'crystal', 'catapult', 'catapult'][c] || 'catapult'; };
// MIX=x,c,k : tower ratio (crossbow, crystal, catapult), e.g. 10,10,12. From tower MIXFROM (default 14) each new tower takes the type that is
// furthest below its share; crossbow / crystal take the free spot closest to the wall, catapult the furthest one.
const MIX = process.env.MIX ? process.env.MIX.split(',').map(Number) : null;
const TYPES = ['crossbow', 'crystal', 'catapult'];
const MIXFROM = +(process.env.MIXFROM || 14), typeDefault = typeFor;
if (MIX) typeFor = (i) => {
  if (i < MIXFROM) return typeDefault(i); // early towers: the default columns (Crossbow / Crystal first, fast early waves)
  const have = TYPES.map(t => rm.data.towers.filter(x => x.id === t).length), n = have.reduce((x, y) => x + y, 0) + 1, tot = MIX.reduce((x, y) => x + y, 0);
  let best = 0, gap = -1e9;
  TYPES.forEach((t, k) => { const g = MIX[k] / tot * n - have[k]; if (g > gap + 1e-9) { gap = g; best = k; } });
  return TYPES[best];
};
// Castle building spots.
let bx = 0;
const castleSpot = id => { const p = ResourceMgr.freeSpot(rm.data.buildings, id); return p; };

// Research tree: the tier 1 parents come first (a node needs its parent at max level).
const KEY = ['r_pdef', 'r_mdef', 'r_pdef_2', 'r_mdef_2', 'r_pdef_3', 'r_mdef_3', 'r_dmg_flat', 'r_aspd_flat', 'r_gold_flat', 'r_food_flat', 'r_material_flat', 'r_wallhp_flat', 'r_damage', 'r_aspd', 'r_gold', 'r_food', 'r_material', 'r_wallhp'];
// Hero Scholarship early (heroes learn skills), unless NOSKILL.
if (!process.env.NOSKILL) KEY.push('r_hero_skill');
const EXCL = (process.env.EXCL || '').split(',');
const FULL = variant === 'full';
// Not bought by the normal bot (the full bot buys every technology).
const SKIP = ['r_slowdur', 'r_stundur', 'r_bleed', 'r_burn', 'r_effect', 'r_projspeed', 'r_sp_skill_cd', 'r_sp_twin_cast', 'r_sp_skill_power', 'r_hero_skill', 'r_hero_star', 'r_wallregen', 'r_repaircost', 'r_research_cost', 'r_food_2', 'r_material_2', 'r_gold_2', 'r_killgold_2'];
const EXTRA = ConfigMgr.research.techs.map(t => t.id).filter(id => KEY.indexOf(id) < 0 && (FULL || SKIP.indexOf(id) < 0))
  .filter(id => EXCL.indexOf(id) < 0 && !(process.env.NOFX && /^r_fx/.test(id)));
let towerTarget = 3, lastLoss = 0;
const log = { stage: {}, base: {}, spentResearch: 0, recruits: [] };
const spentOn = { towers: 0, buildings: 0, research: 0, heroes: 0, repair: 0 };
const goldOf = c => (c.gold || 0) + (c.material || 0) + (c.food || 0);

function stageComplete() {
  const lv = rm.baseLevel;
  for (const id of ['farm', 'material', 'research']) {
    if (rm.countBuildings(id) < rm.maxBuildingCount(id)) return false;
  }
  if (rm.data.buildings.some(b => b.id !== 'base' && b.level < lv)) return false;
  if (rm.towerCount < rm.towerLimit) return false;
  if (rm.data.towers.some(t => t.level < Math.min(lv, 3))) return false;
  if (variant !== 'lazy' && KEY.some(id => !rm.techLock(id) && rm.techLevel(id) < keyTarget(id))) return false;
  return true;
}
const flow = {}; let curCat = 'other'; const cumInc = { gold: 0, material: 0, food: 0 }; const incAt = {};
const stageKey = () => 'S' + rm.baseLevel;
{ const oa = rm.add.bind(rm), os = rm.spend.bind(rm);
  rm.add = g => { for (const r in g) if (g[r] > 0 && r in cumInc) cumInc[r] += g[r]; const k = stageKey() + ':income'; flow[k] = flow[k] || { gold: 0, material: 0, food: 0 }; for (const r in g) if (g[r] > 0 && r in flow[k]) flow[k][r] += g[r]; return oa(g); };
  rm.spend = c => { const ok = os(c); if (ok) { const k = stageKey() + ':' + curCat; flow[k] = flow[k] || { gold: 0, material: 0, food: 0 }; for (const r in c) if (r in flow[k]) flow[k][r] += c[r]; } return ok; }; }
function tryDo(fn, cost, cat) { if (!cost || !rm.canAfford(cost)) return false; curCat = cat; const err = fn(); curCat = 'other'; if (!err) { spentOn[cat] += goldOf(cost); return true; } return false; }

function buildTower(any) {
  if (rm.towerCount >= (any ? rm.towerLimit : Math.min(towerTarget, rm.towerLimit))) return false;
  const i = rm.data.towers.filter(t => t.id !== 'halo' && t.id !== 'ballista').length; const id = typeFor(i);
  const free = normalSpots.filter(([x, y]) => rm.canPlaceTower(x, y));
  const sp = MIX && id === 'catapult' ? free[free.length - 1] : free[0]; if (!sp) return false;
  return tryDo(() => rm.buildTower(id, sp[0], sp[1]), ConfigMgr.towerDef(id).buildCost, 'towers');
}
function buildHalo() {
  if (NOHALO || rm.towerBuildLock('halo') || rm.towerCount >= rm.towerLimit) return false;
  const sp = HALO_SPOTS.find(([x, y]) => rm.canPlaceTower(x, y));
  if (!sp) return false;
  return tryDo(() => rm.buildTower('halo', sp[0], sp[1]), ConfigMgr.towerDef('halo').buildCost, 'towers');
}
// Ballista (Crystal of Life research): on its 2 fixed slots, outside the tower limit (NOBALLISTA: never).
function buildBallista() {
  if (process.env.NOBALLISTA || !ConfigMgr.towerDef('ballista') || rm.towerBuildLock('ballista')) return false;
  const sp = (ConfigMgr.tower.battlefield.ballistaSlots || []).find(s => !rm.data.towers.some(t => t.x === s.x && t.y === s.y));
  return !!sp && tryDo(() => rm.buildTower('ballista', sp.x, sp.y), ConfigMgr.towerDef('ballista').buildCost, 'towers');
}
function buildProduction() {
  const opts = ['farm', 'material'].filter(id => rm.countBuildings(id) < rm.maxBuildingCount(id));
  if (!opts.length) return false;
  opts.sort((p, q) => rm.countBuildings(p) - rm.countBuildings(q));
  for (const id of opts) { const p = castleSpot(id); if (p && tryDo(() => rm.buildBuilding(id, p.x, p.y), ConfigMgr.buildingDef(id).levels[0].cost, 'buildings')) return true; }
  return false;
}
function lab() {
  if (rm.countBuildings('research') < rm.maxBuildingCount('research')) { const p = castleSpot('research'); return p && tryDo(() => rm.buildBuilding('research', p.x, p.y), ConfigMgr.buildingDef('research').levels[0].cost, 'buildings'); }
  const l = rm.data.buildings.find(b => b.id === 'research');
  if (l && l.level < rm.baseLevel) return tryDo(() => rm.upgradeBuilding(l.uid), rm.buildingUpgradeCost(l), 'buildings');
  return false;
}
// Main technologies are bought stage by stage like before the tree (2 / 5 / 10 levels at Lab Lv 1 / 2 / 3).
// Tier 1 parents are finished from Lab Lv 2 on (their tier 2 child needs them at max level).
function keyTarget(id) { const t = ConfigMgr.techDef(id); return t.tier === 1 && rm.labLevel >= 2 ? rm.techCap(id) : Math.min(rm.techCap(id), rm.maxTechLevel); }
const T4_EFFECTS = ['r_fxp_piercing_bolt', 'r_fxp_chain_lightning', 'r_fxt_heavy_impact'];
function research(list) {
  if (variant === 'lazy') return false;
  let ids = list.filter(id => ConfigMgr.techDef(id) && !rm.techBlock(id) && (list !== KEY || rm.techLevel(id) < keyTarget(id)));
  // FULL: finish every finite technology before buying endless levels.
  if (FULL) { const fin = ids.filter(id => ConfigMgr.techDef(id).maxLevel > 0); if (fin.length) ids = fin; }
  const cands = ids.map(id => ({ id, cost: rm.techCost(id) }));
  cands.sort((p, q) => goldOf(p.cost) - goldOf(q.cost));
  // Tier 4: the Ballista first; until it is researched the other Crystal of Life technologies wait (crystals saved).
  { const i = cands.findIndex(c => c.id === 'r_ballista');
    if (i >= 0) { const b = cands.splice(i, 1)[0]; if (rm.canAfford(b.cost)) cands.unshift(b); else for (let j = cands.length - 1; j >= 0; j--) if (cands[j].cost.crystal) cands.splice(j, 1); } }
  // Then the Tier 4 tower effect technologies (Rending Bolt, Storm Surge, Relentless Impact), cheapest first; the other
  // Crystal of Life technologies wait while one of them is available but not affordable yet.
  if (rm.techLevel('r_ballista') > 0) {
    const fx = cands.filter(c => T4_EFFECTS.indexOf(c.id) >= 0);
    if (fx.length) { for (const f of fx) cands.splice(cands.indexOf(f), 1);
      const ok = fx.filter(f => rm.canAfford(f.cost));
      if (!ok.length) for (let j = cands.length - 1; j >= 0; j--) if (cands[j].cost.crystal) cands.splice(j, 1);
      cands.unshift(...ok); } }
  if (process.env.SMARTFIRST || FULL) { const i = cands.findIndex(c => c.id === 'r_smart'); if (i >= 0) { if (!rm.canAfford(cands[i].cost)) return false; cands.unshift(cands.splice(i, 1)[0]); } }
  for (const c of cands) if (tryDo(() => rm.doResearch(c.id), c.cost, 'research')) return true;
  return false;
}
function upgrades() {
  const ts = rm.data.towers.slice().sort((p, q) => p.level - q.level);
  for (const t of ts) if (!rm.towerUpgradeBlock(t) && tryDo(() => rm.upgradeTower(t.uid), rm.towerUpgradeCost(t), 'towers')) return true;
  const bs = rm.data.buildings.filter(b => b.id !== 'base' && b.id !== 'research').sort((p, q) => p.level - q.level);
  for (const b of bs) if (b.level < rm.baseLevel && tryDo(() => rm.upgradeBuilding(b.uid), rm.buildingUpgradeCost(b), 'buildings')) return true;
  return false;
}
function baseUp() {
  if (!stageComplete()) return false;
  const b = rm.data.buildings.find(x => x.id === 'base');
  const cost = rm.buildingUpgradeCost(b);
  return cost && tryDo(() => rm.upgradeBuilding(b.uid), cost, 'buildings');
}
function repair(th) {
  if (rm.data.wallHp >= rm.wallMaxHp() * th) return false;
  const c = rm.wallRepairCost();
  // FULL: trade at the Market for the repair when one resource is short.
  if (FULL && !rm.canAfford(c)) tradeFor(c, {});
  return tryDo(() => rm.repairWall(), c, 'repair');
}
// ---------------------------------------------------------------- hero skills
// Books bought / learned / cast (NOSKILL=1 turns it off). Preference order: general passives and the strong
// actives first, then the effect passives and the other actives.
const NOSKILL = !!process.env.NOSKILL;
const SKILL_PREF = ['p_hawks_gaze', 'angel_feather', 'buff_arrow', 'p_giant_slayer', 'holy_heal', 'p_treasure_hunter', 'crater_impact',
  'p_last_stand', 'meteor_strike', 'p_bulwark', 'divine_beam', 'p_time_warp', 'magic_circle_solar', 'p_crusher', 'magic_circle_red',
  'p_aftershock', 'barrier_block', 'p_exposed', 'magic_circle_frost', 'p_bitter_cold', 'magic_circle_spirit', 'p_open_season',
  'p_spoils_of_war', 'holy_sword', 'p_arcane_rupture', 'p_tremor', 'fire_cast', 'ice_cast', 'lightning_cast', 'p_deep_cuts', 'p_hemorrhage',
  'shadow_cast', 'nature_cast', 'arcane_cast', 'p_overload', 'p_conductor', 'gravity_well', 'p_deep_freeze', 'p_sunder', 'fire_tornado',
  'p_long_shot', 'p_skewer', 'air_burst', 'p_prey', 'lightning_strike', 'rock_fall', 'void_rift', 'p_spell_weave'];
// PASSIVES=best (or a comma list): the hero passives are only these, best first (the other passive books are never
// bought); BEST_PASSIVES = the strongest ones for the three damage towers, then the wall / crit ones.
const BEST_PASSIVES = ['p_crusher', 'p_arcane_rupture', 'p_open_season', 'p_hawks_gaze', 'p_sunder', 'p_bitter_cold', 'p_prey',
  'p_giant_slayer', 'p_overload', 'p_long_shot', 'p_last_stand', 'p_bulwark'];
const FORCE_PASSIVES = process.env.FORCE_PASSIVES ? process.env.FORCE_PASSIVES.split(',') : [];
const PASSIVES = !process.env.PASSIVES ? null : process.env.PASSIVES === 'best' ? BEST_PASSIVES : process.env.PASSIVES.split(',');
const prefOf = id => { if (PASSIVES && isPassiveSkill(id)) { const j = PASSIVES.indexOf(id); return j < 0 ? 9999 : j - 100; }
  const i = SKILL_PREF.indexOf(id); return i < 0 ? 999 : i; };
const isPassiveSkill = id => !!ConfigMgr.passiveDef(id) && !ConfigMgr.skillDef(id);
const skillLog = { bought: 0, learned: [], casts: {}, promoted: 0 };
/** Free slots of the owned heroes, by kind ('any' for heroes below 5 stars with no skill yet). */
function slotCapacity() {
  let active = 0, passive = 0;
  for (const h of rm.data.heroes) { const f = rm.skills.freeSlots(h); if (f.indexOf('active') >= 0) active++; if (f.indexOf('passive') >= 0) passive++; }
  return { active, passive };
}
function learnSkills() {
  if (NOSKILL || !rm.skills.learnUnlocked) return false;
  // Best owned book first; a 5-star hero takes it in its slot of that kind, else a hero with an "any" slot.
  const books = rm.skills.ownedBooks().sort((a, b) => prefOf(a) - prefOf(b));
  for (const id of books) {
    if (prefOf(id) >= 9999) continue;
    const kind = isPassiveSkill(id) ? 'passive' : 'active';
    const heroes = rm.data.heroes.filter(h => rm.skills.learnableBooks(h).indexOf(id) >= 0)
      .sort((a, b) => (rm.heroes.stars(b) >= 5 ? 1 : 0) - (rm.heroes.stars(a) >= 5 ? 1 : 0));
    if (!heroes.length) continue;
    if (!rm.canAfford(rm.skills.learnCost)) return false;
    if (!rm.skills.learn(heroes[0], id)) { skillLog.learned.push(rm.data.currentWave + ':' + id); return true; }
  }
  return false;
}
function buyBooks() {
  if (NOSKILL || !rm.skills.learnUnlocked) return false;
  // FORCE_PASSIVES (comma list, test runs): these passive books are given for free as soon as their tower effect
  // is unlocked and a passive slot can take them, so every run has them (books still bought as usual otherwise).
  if (FORCE_PASSIVES.length) {
    const learned = new Set([].concat(...Object.values(rm.data.heroSkills || {})));
    const own = rm.skills.ownedBooks();
    const capP = slotCapacity().passive, ownedP = own.filter(id => isPassiveSkill(id)).length;
    let free = capP - ownedP;
    for (const id of FORCE_PASSIVES) {
      if (free <= 0) break;
      if (learned.has(id) || own.indexOf(id) >= 0) continue;
      const def = ConfigMgr.passiveDef(id);
      if (!def || (def.requiresEffect && rm.buff('effectUnlock:' + def.requiresEffect) <= 0)) continue;
      if (!rm.data.books) rm.data.books = {};
      rm.data.books[id] = (rm.data.books[id] || 0) + 1; free--; skillLog.forced = (skillLog.forced || 0) + 1;
    }
  }
  const cap = slotCapacity();
  const owned = rm.skills.ownedBooks();
  const ownedKind = k => owned.filter(id => (isPassiveSkill(id) ? 'passive' : 'active') === k).length;
  // The better half of the books only (a hero keeps its skill for the whole game).
  const offers = rm.skills.offers().filter(o => (FULL || prefOf(o.skillId) < 30) && prefOf(o.skillId) < 9999).sort((a, b) => prefOf(a.skillId) - prefOf(b.skillId));
  const learnedAll = new Set([].concat(...Object.values(rm.data.heroSkills || {})));
  for (const o of offers) {
    const k = isPassiveSkill(o.skillId) ? 'passive' : 'active';
    if (ownedKind(k) >= cap[k]) continue;
    // A passive works once for the whole army: never a second copy.
    if (k === 'passive' && (learnedAll.has(o.skillId) || owned.indexOf(o.skillId) >= 0)) continue;
    // Keep a repair reserve.
    const rep = rm.wallRepairCost();
    if (!rm.canAfford({ gold: o.price.gold + (rep.gold || 0) })) continue;
    curCat = 'heroes';
    const err = rm.skills.buyBook(o.index);
    curCat = 'other';
    if (!err) { skillLog.bought++; spentOn.heroes += o.price.gold; return true; }
  }
  return false;
}
/** Promotions to 5 stars (2 skill slots, more buffs) once every finite technology is done. */
function promote() {
  if (NOSKILL || !FULL || !rm.heroes.promoteUnlocked) return false;
  if (rm.techLevel('r_awaken') < 1) return false;
  for (const h of rm.data.heroes) {
    if (rm.heroes.promoteBlock(h)) continue;
    const c = rm.heroes.promoteCost(h);
    if (c && !rm.canAfford(c)) tradeFor(c, rm.wallRepairCost());
    if (c && rm.canAfford(c) && !rm.heroes.promote(h).error) { skillLog.promoted++; return true; }
  }
  return false;
}
/** In battle: cast the ready hero skills at good moments. */
function castSkills(s) {
  if (NOSKILL) return;
  const cm = s.combat, wallX = cm.wallRightX;
  const alive = cm.enemies.filter(e => e.alive && e.x < ConfigMgr.tower.battlefield.worldWidth);
  if (!alive.length) return;
  const near = d => alive.filter(e => e.x - wallX < d);
  const boss = alive.find(e => e.boss);
  const wallPct = rm.data.wallHp / rm.wallMaxHp();
  for (const c of rm.skills.castable()) {
    if (rm.skills.usesLeft(c.heroId) <= 0) continue;
    const def = ConfigMgr.skillDef(c.skillId);
    if (!def) continue;
    const ef = def.effect || {};
    let go = false, x = 0, y = 0;
    if (ef.type === 'healWall') go = wallPct < 0.45;
    else if (ef.type === 'barrier') go = wallPct < 0.7 || (boss && boss.x - wallX < 500) || near(150).length >= 6;
    else if (ef.type === 'towerBuff') go = (boss && boss.x - wallX < 800) || near(500).length >= 15;
    else if (ef.type === 'stunAll' || ef.type === 'knockback' || ef.type === 'globalDamage') go = near(260).length >= 8 || (boss && boss.x - wallX < 260);
    else if (def.target === 'area') {
      // The spot with the most enemies inside the zone (a boss counts as 5).
      const r = SkillManager.areaDiameter(def) / 2;
      let best = null, bestN = 0;
      for (const e of alive) {
        if (e.x < wallX + 20) continue;
        let n = 0; for (const o of alive) if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 <= r * r) n += o.boss ? 5 : 1;
        if (n > bestN) { bestN = n; best = e; }
      }
      if (best && (bestN >= 8 || (boss && best === boss && boss.x - wallX < 700))) { go = true; x = best.x; y = best.y; }
    }
    if (!go) continue;
    s.castHeroSkill(c.heroId, def, x, y);
    skillLog.casts[c.skillId] = (skillLog.casts[c.skillId] || 0) + 1;
  }
}

function recruit() {
  if (variant !== 'heroes' && !FULL) return false;
  if (!stageComplete() && rm.baseLevel < 3 && rm.data.heroes.length >= 1) return false;
  const c = rm.recruitCost();
  if (rm.data.heroes.length >= rm.heroLimit) return false;
  // Keep a repair reserve.
  const reserve = rm.wallRepairCost();
  const need = {}; for (const k in c) need[k] = c[k] + (reserve[k] || 0) + 200;
  if (!rm.canAfford(need)) return false;
  const r = rm.recruitHero(); if (r.heroId) { spentOn.heroes += goldOf(c); log.recruits.push(rm.data.currentWave); return true; }
  return false;
}

// FULL: use the Market when one resource blocks the next purchase (trade from the biggest surplus).
let traded = { gold: 0, material: 0, food: 0 };
function tradeFor(cost, reserve) {
  if (!FULL || !cost) return false;
  const have = k => rm.get(k);
  const plan = [];
  const left = { gold: have('gold'), material: have('material'), food: have('food') };
  for (const k of ['gold', 'material', 'food']) {
    const need = (cost[k] || 0) + (reserve[k] || 0) - left[k];
    if (need <= 0) continue;
    // donor: the resource with the largest surplus (in value) after this cost and the reserve
    let best = null, bestVal = 0;
    for (const d of ['gold', 'material', 'food']) {
      if (d === k) continue;
      const surplus = left[d] - (cost[d] || 0) - (reserve[d] || 0);
      const give = Math.ceil(need / rm.trade.rate(d, k)) + 1;
      if (surplus >= give && surplus * rm.trade.price(d) > bestVal) { bestVal = surplus * rm.trade.price(d); best = { d, give }; }
    }
    if (!best) return false;
    plan.push({ from: best.d, to: k, give: best.give });
    left[best.d] -= best.give; left[k] += need;
  }
  if (!plan.length) return false;
  for (const t of plan) { if (rm.trade.trade(t.from, t.to, t.give)) return false; traded[t.from] += t.give; }
  return true;
}
function wishes() {
  const out = [];
  const ids = EXTRA.concat(KEY).filter(id => ConfigMgr.techDef(id) && !rm.techBlock(id));
  const fin = ids.filter(id => ConfigMgr.techDef(id).maxLevel > 0);
  const pick = (fin.length ? fin : ids).map(id => rm.techCost(id)).sort((a, b) => goldOf(a) - goldOf(b));
  if (rm.data.heroes.length < rm.heroLimit && rm.data.heroes.length < ConfigMgr.heroes.heroes.length) out.push(rm.recruitCost());
  if (pick.length) out.push(pick[0]);
  return out;
}

function prep() {
  repair(0.7);
  if (lastLoss > 0 || rm.towerCount < 3) towerTarget = Math.min(rm.towerLimit, rm.towerCount + (lastLoss > 0.2 ? 2 : 1));
  if (stageComplete() || towerTarget < 3) towerTarget = Math.max(towerTarget, 3);
  // When the economy part of the stage is done, fill the tower limit ("loop back").
  const ecoDone = ['farm', 'material', 'research'].every(id => rm.countBuildings(id) >= rm.maxBuildingCount(id)) && rm.data.buildings.every(b => b.id === 'base' || b.level >= rm.baseLevel);
  if (ecoDone) towerTarget = rm.towerLimit;
  let guard = 0;
  while (guard++ < 400) {
    const saving = stageComplete() && rm.baseLevel < 3 && lastLoss === 0; // a finished stage saves up for the next Base level
    if (buildBallista() || buildHalo() || buildTower() || buildProduction() || lab() || (!saving && research(KEY)) || learnSkills() || (!saving && buyBooks()) || upgrades() || baseUp() || (!saving && buildTower(true)) || repair(0.85) || (!saving && recruit()) || (!saving && promote()) || (!saving && research(EXTRA))) continue;
    if (FULL && !saving && rm.baseLevel >= 3 && wishes().some(c => tradeFor(c, rm.wallRepairCost()))) continue;
    break;
  }
}

const rows = [];
let dead = false;
let startWave = 1;
if (process.env.LOAD) { const raw = JSON.parse(require('fs').readFileSync(process.env.LOAD));
  if (process.env.HEROSWAP) { const o = JSON.parse(require('fs').readFileSync(process.env.HEROSWAP)); for (const k of ['heroes', 'heroRolls', 'heroSkills', 'heroStars', 'skillUses', 'skillReady']) raw[k] = o[k]; }
  if (process.env.SKILLMAP) { const m = Object.fromEntries(process.env.SKILLMAP.split(',').map(x => x.split(':'))); for (const h in raw.heroSkills) raw.heroSkills[h] = raw.heroSkills[h].map(id => m[id] || id); }
  if (process.env.READYALL) for (const h in raw.skillReady) raw.skillReady[h] = Math.min(raw.skillReady[h], raw.currentWave);
  if (process.env.RESSWAP) { const o = JSON.parse(require('fs').readFileSync(process.env.RESSWAP)); raw.research = o.research; }
  rm.apply(ResourceMgr.parse(raw).data); startWave = rm.data.currentWave; }
// Wall damage by source (melee hits and ranged shots, after the wall defense), per wave.
const { CombatManager } = require(B + 'combat/CombatManager.js');
const crush = { n: 0, on: 0, after: 0, exp: 0 };
// Wall damage of a hit after the wall defense (what the wall would lose without shields / caps).
const hitAfterDef = e => rm.wall.afterDef(e.wallDamage(), e.def.damageType === 'magic' ? 'magic' : 'physic');
let wallBy = {}, spawned = 0, reached = 0, mutants = 0, skillTot = 0, dmgTot = 0;
// CALIB=1: the enemy HP of every wave is multiplied by K, adjusted after each wave so the share of the enemies that
// reach the wall moves toward the target (6% before wave 50, 10% before 70, 14% after); the wall never falls.
const CALIB = !!process.env.CALIB; let K = +(process.env.K0 || 1); const Ks = {};
const calibTarget = w => w < 50 ? 0.06 : w < 70 ? 0.10 : 0.14;
// CALIBR=<fromWave>: from that wave the final damage reduction is RM (1 - reduction), adjusted after each wave like
// K above (targets 8% before wave 70, 12% after); FDR="w:r,w:r" forces a reduction schedule (linear between points).
const CALIBR = +(process.env.CALIBR || 0); let RM = 0.7; const Rs = {};
if (CALIBR) { const of = WaveMgr.finalReduce; WaveMgr.finalReduce = (w, b) => w >= CALIBR ? Math.round((1 - RM) * 1000) / 10 : of(w, b); }
if (process.env.FDR) { const pts = process.env.FDR.split(',').map(x => x.split(':').map(Number)); const of = WaveMgr.finalReduce;
  WaveMgr.finalReduce = (w, b) => { if (w < pts[0][0]) return of(w, b); let v = pts[pts.length - 1][1];
    for (let i = 0; i + 1 < pts.length; i++) if (w >= pts[i][0] && w <= pts[i + 1][0]) { v = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * (w - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); break; }
    return v; }; }
if (CALIB) {
  const ob = WaveMgr.build; WaveMgr.build = w => { const p = ob(w); for (const e of p.entries) e.hpMul *= K; return p; };
  const od = rm.wall.damage.bind(rm.wall); rm.wall.damage = a => { od(Math.min(a, Math.max(0, rm.data.wallHp - 1))); return false; };
}
{ const P = CombatManager.prototype, oR = P.onEnemyReachedWall, oS = P.enemyShoot;
  const oSp = P.spawn; P.spawn = function (entry, at) { spawned++; if (entry.mutant) mutants++; return oSp.call(this, entry, at); };
  P.onEnemyReachedWall = function (e) { reached++; const k = e.boss ? 'B:' + e.def.id : e.mutant ? 'M:' + e.def.id : e.def.id; wallBy[k] = (wallBy[k] || 0) + hitAfterDef(e); return oR.call(this, e); };
  if (process.env.STATS) { const oH = P.heavyBonus; P.heavyBonus = function (ef, shot, e) { crush.n++; if (e.armorBroken || e.stunned) crush.on++; if (e.aftershock > 0) crush.after++; if (e.exposed > 0) crush.exp++; return oH.call(this, ef, shot, e); }; }
  if (process.env.IMMORTAL) { const oW = P.wallHit; P.wallHit = function (raw, t, y) { wallBy.total = (wallBy.total || 0) + raw; }; }
  P.enemyShoot = function (e) { const k = (e.boss ? 'B:' : '') + e.def.id + '*'; wallBy[k] = (wallBy[k] || 0) + hitAfterDef(e); return oS.call(this, e); }; }
for (let w = startWave; w <= maxWave; w++) {
  if (process.env.SMARTAT && w === +process.env.SMARTAT) { rm.data.research.r_smart = 1; rm.notify(); for (const t of rm.data.towers) t.targetMode = 'Smart'; }
  prep();
  if (FULL && rm.techLevel('r_smart') > 0) for (const t of rm.data.towers) t.targetMode = 'Smart';
  if (FULL) {
    const finite = ConfigMgr.research.techs.filter(t => t.maxLevel > 0);
    if (!log.allFinite && finite.every(t => rm.techLevel(t.id) >= t.maxLevel)) log.allFinite = w;
    if (!log.allHeroes && rm.data.heroes.length >= 12) log.allHeroes = w;
    log.techDone = log.techDone || {}; for (const t of finite) if (!log.techDone[t.id] && rm.techLevel(t.id) >= t.maxLevel) log.techDone[t.id] = w;
    log.tierDone = log.tierDone || {}; for (const tr of [1, 2, 3, 4, 5]) { const ts = finite.filter(t => t.tier === tr); if (ts.length && !log.tierDone[tr] && ts.every(t => rm.techLevel(t.id) >= t.maxLevel)) log.tierDone[tr] = w; }
    if (!log.smartAt && rm.techLevel('r_smart') > 0) log.smartAt = w;
    if (!log.haloAt && rm.data.towers.some(t => t.id === 'halo')) log.haloAt = w;
    if (!log.ballistaAt && rm.data.towers.some(t => t.id === 'ballista')) log.ballistaAt = w;
    if (!log.awakenAt && rm.techLevel('r_awaken') > 0) log.awakenAt = w;
    if (!log.scholarAt && rm.techLevel('r_hero_skill') > 0) log.scholarAt = w;
    if (!log.awakenOpen && !rm.techBlock('r_awaken')) log.awakenOpen = w;
    if (w % 10 === 0) (log.left = log.left || {})[w] = rm.research.missingForAll('r_awaken').length;
    const bmax = () => ['farm', 'material', 'research'].every(id => rm.countBuildings(id) >= rm.maxBuildingCount(id))
      && rm.data.buildings.every(b => b.level >= ConfigMgr.buildingDef(b.id).levels.length);
    if (!log.buildMax && bmax()) log.buildMax = w;
    const nSk = Object.values(rm.data.heroSkills || {}).reduce((p, q) => p + q.length, 0);
    const all5 = rm.data.heroes.length >= 12 && rm.data.heroes.every(h => rm.heroes.stars(h) >= 5);
    if (!log.heroes5 && all5) log.heroes5 = w;
    if (!log.skills24 && nSk >= 24) log.skills24 = w;
    if (!log.everything && log.allFinite && log.buildMax && all5 && nSk >= 24) log.everything = w;
  }
  if (stageComplete() && !log.stage[rm.baseLevel]) log.stage[rm.baseLevel] = w;
  if (!log.base[rm.baseLevel]) log.base[rm.baseLevel] = w;
  if (process.env.SNAP && process.env.SNAP.split(',').map(Number).includes(w)) {
    require('fs').mkdirSync(process.env.SNAPDIR, { recursive: true });
    require('fs').writeFileSync(`${process.env.SNAPDIR}/${variant}_${w}.json`, JSON.stringify(rm.serialize()));
  }
  const before = rm.data.wallHp, maxHp = rm.wallMaxHp(); wallBy = {}; spawned = 0; reached = 0; mutants = 0; Ks[w] = K;
  const res0 = Object.assign({}, rm.data.resources);
  main.goto('outCastle');
  const s = main.screen; s.beginCombat();
  const cast0 = Object.assign({}, skillLog.casts); let t = 0, ct = 0, mnHp = rm.data.wallHp, mnT = 0; while (rm.data.state === 'Combat' && !s.finished && t < 1500) { main.update(1 / 30); if (rm.data.wallHp < mnHp) { mnHp = rm.data.wallHp; mnT = t; } t += 1 / 30; if ((ct += 1 / 30) >= 0.25) { ct = 0; castSkills(s); } }
  if (process.env.STATS) { const st = s.combat.stats; const T = st.totalDamage;
    console.log('STATS w' + w, 'total', (T / 1e6).toFixed(0) + 'M', Object.values(st.towers).map(x => x.id + ':' + (x.damage / T * 100).toFixed(1) + '%').join(' '));
    console.log('EFF', st.effectList(['crossbow', 'crystal', 'catapult']).filter(e => e.damage / T > 0.004).map(e => e.towerId.slice(0, 4) + '/' + e.name + ':' + (e.damage / T * 100).toFixed(1) + '%' + (e.partOfHit ? '(p)' : '') + (process.env.EFFT ? '#' + e.triggers : '')).join(' | '));
    console.log('CRUSH', JSON.stringify(crush), 'armorBroken/stunned share of Heavy Impact hits', crush.n ? (crush.on / crush.n * 100).toFixed(0) + '%' : '-');
    console.log('WALL', JSON.stringify(wallBy), 'casts', JSON.stringify(skillLog.casts), 'wallHP', Math.round(rm.data.wallHp), '/', maxHp, 'time', Math.round(t)); }
  if (process.env.MINHP) console.log('MINHP w=' + w, 'start=' + Math.round(before / maxHp * 100), 'min=' + Math.round(mnHp / maxHp * 100), 'max=' + maxHp, 'at=' + Math.round(mnT) + 's/' + Math.round(t) + 's', 'end=' + Math.round(rm.data.wallHp / maxHp * 100), 'cry=' + rm.data.resources.crystal + '(+' + (s.combat.crystalsFromKills || 0) + ')', 'casts=' + Object.keys(skillLog.casts).filter(k => skillLog.casts[k] !== (cast0[k] || 0)).map(k => k + ':' + (skillLog.casts[k] - (cast0[k] || 0))).join(','));
  const loss = (before - rm.data.wallHp) / maxHp; lastLoss = loss;
  const reach = spawned ? reached / spawned : 0;
  if (CALIB) K *= Math.max(0.8, Math.min(1.25, Math.sqrt((calibTarget(w) + 0.01) / (reach + 0.01))));
  Rs[w] = WaveMgr.finalReduce(w, false);
  if (CALIBR && w >= CALIBR) RM *= Math.max(0.8, Math.min(1.25, Math.sqrt((reach + 0.01) / ((w < 70 ? 0.08 : 0.12) + 0.01))));
  if (w % 10 === 0) incAt[w] = Object.values(cumInc).map(v => Math.round(v / 1000) + 'k').join('/');
  const d = WaveMgr.defense(w);
  const sk = s.combat && s.combat.stats ? s.combat.stats : null; const skD = sk && sk.towers.skill ? sk.towers.skill.damage : 0; skillTot += skD; dmgTot += sk ? sk.totalDamage : 0;
  rows.push({ w, skill: sk && sk.totalDamage ? Math.round(skD / sk.totalDamage * 1000) / 10 : 0, mut: mutants, fdr: Rs[w], reach: Math.round(reach * 100), n: spawned, K: +Ks[w].toPrecision(3), base: rm.baseLevel, towers: rm.data.towers.length, tl: rm.data.towers.map(x => x.level).reduce((p, q) => p + q, 0), loss: Math.round(loss * 100), wall: Math.round(rm.data.wallHp / maxHp * 100), t: Math.round(t), gold: rm.data.resources.gold, mat: rm.data.resources.material, food: rm.data.resources.food,
    pierce: rm.buff('enemyPhysicDefReduce') + '/' + rm.buff('enemyMagicDefReduce'), def: d.physic + '/' + d.magic + (d.hasBoss ? ' B' + d.bossPhysic : ''), dmg: rm.buff('damage'), heroes: rm.data.heroes.length, core: rm.data.resources.core || 0, cf: s.combat ? s.combat.coresFromKills + '/' + s.combat.enemies.filter(e => e.boss).map(e => e.def.id + (e.alive ? 'A' : 'D') + (e.rewarded ? 'R' : '')).join(',') : '?', rng: (() => { const u = s.combat && s.combat.towers.filter(x => x.save.id === 'crossbow'); return u && u.length ? Math.round(Math.max(...u.map(x => x.cx + x.stats().range)) - s.combat.wallRightX) : 0; })(), by: Object.entries(wallBy).map(([k, v]) => k + ':' + Math.round(v / maxHp * 100)).join(','), lab: rm.labLevel, stage: stageComplete() ? 'Y' : '' });
  if (s.finished || rm.data.wallHp <= 0) { dead = true; break; }
  s.root.children.filter(n => n.name === 'Modal').forEach(n => n.destroy());
}
for (const r of rows) console.log(Object.entries(r).map(([k, v]) => `${k}=${v}`).join(' '));
const heroTotals = {}; for (const id of rm.data.heroes) for (const e of rm.heroBuffs(id)) heroTotals[e.key + (e.towerId ? '@' + e.towerId : '')] = (heroTotals[e.key + (e.towerId ? '@' + e.towerId : '')] || 0) + e.value;
console.log('HEROES', JSON.stringify({ heroes: rm.data.heroes.map(id => id + ':' + require(B + 'core/ConfigMgr.js').ConfigMgr.heroDef(id).stars + '*'), totals: heroTotals }));
const stock = rows.filter(r => r.w % 15 === 0).map(r => `w${r.w}:${Math.round(r.gold/1000)}k/${Math.round(r.mat/1000)}k/${Math.round(r.food/1000)}k`).join(' '); console.log('STOCK g/m/f', stock);
if (process.env.FLOW) for (const k of Object.keys(flow).sort()) console.log('FLOW', k.padEnd(16), Object.entries(flow[k]).map(([r, v]) => r[0] + ':' + Math.round(v / 1000) + 'k').join(' '));
console.log('MIXOUT', TYPES.map(t => rm.data.towers.filter(x => x.id === t).length).join('/'));
console.log('INCOME g/m/f cumulative', JSON.stringify(incAt));
console.log('LEFTOVER at end', JSON.stringify(rm.data.resources), 'traded away', JSON.stringify(traded));
console.log('SKILLS', JSON.stringify({ scholarAt: log.scholarAt, bought: skillLog.bought, promoted: skillLog.promoted, learned: skillLog.learned, casts: skillLog.casts, heroSkills: rm.data.heroSkills }));
if (CALIB) console.log('CALIBK', JSON.stringify(Ks));
console.log('SKILLSHARE', JSON.stringify({ total: dmgTot ? Math.round(skillTot / dmgTot * 1000) / 10 : 0 }));
console.log('MILESTONES', JSON.stringify({ awaken: log.awakenAt, buildMax: log.buildMax, allHeroes: log.allHeroes, heroes5: log.heroes5, skills24: log.skills24, allFinite: log.allFinite, everything: log.everything, dead, lastWave: rows.length }));
console.log('FULLLOG', JSON.stringify({ ballistaAt: log.ballistaAt, ballistas: rm.data.towers.filter(t => t.id === 'ballista').map(t => t.level).join(','), crystal: rm.data.resources.crystal, tier4: ConfigMgr.research.techs.filter(t => t.tier === 4).map(t => t.id + ':' + rm.techLevel(t.id)).join(' '), awakenOpen: log.awakenOpen, awakenAt: log.awakenAt, leftByWave: log.left, haloAt: log.haloAt, halos: rm.data.towers.filter(t => t.id === 'halo').map(t => t.level).join(','), allFinite: log.allFinite, allHeroes: log.allHeroes, smartAt: log.smartAt, dmgInf: rm.techLevel('r_damage_inf'), hpInf: rm.techLevel('r_wallhp_inf'), missing: ConfigMgr.research.techs.filter(t => t.maxLevel > 0 && rm.techLevel(t.id) < t.maxLevel).map(t => t.id + ':' + rm.techLevel(t.id)) }));
console.log('TECHDONE', JSON.stringify({ tiers: log.tierDone, techs: log.techDone, infinite: ConfigMgr.research.techs.filter(t => !(t.maxLevel > 0)).map(t => t.id + ':' + rm.techLevel(t.id)).join(' ') }));
console.log('RESULT', JSON.stringify({ variant, seed, dead, lastWave: rows.length, stageDone: log.stage, baseReached: log.base, spentOn, recruits: log.recruits, research: rm.data.research }));
