const path = require('path');
const SIM = path.resolve(__dirname, '../../../sim_build');   // <project>/sim_build (made by tools/sim/build.js)
const cc = require(path.join(SIM, 'node_modules/cc'));
const B = path.join(SIM, 'assets/scripts') + '/';
const { Main } = require(B + 'Main.js');
require(B + 'views/Tutorial.js').Tutorial.enabled = false;   // tutorials are tested on their own (tutorial_test.js)
const { ResourceMgr } = require(B + 'core/ResourceMgr.js');
const { ConfigMgr } = require(B + 'core/ConfigMgr.js');
const { CombatManager } = require(B + 'combat/CombatManager.js');
const { WaveMgr } = require(B + 'combat/WaveMgr.js');
const assert = require('assert');

const canvas = new cc.Node('Canvas');
const mainNode = new cc.Node('Main'); canvas.addChild(mainNode); mainNode.setPosition(512, 288);
const main = mainNode.addComponent(Main);
main.onLoad(); main.start(); if (process.env.LOADSHOT) require('fs').writeFileSync(process.env.LOADSHOT, JSON.stringify({ w: 1024, h: 576, tree: cc.__dump(mainNode) })); for (const c of mainNode._comps) for (const t of (c._timers || []).splice(0)) t.fn();
const rm = ResourceMgr.inst;
let log = (...a) => console.log('  ', ...a);

function walk(n, fn) { if (!n.activeInHierarchy) return; fn(n); for (const c of n.children.slice()) walk(c, fn); }
function labelOf(n) { for (const c of n.children) { const l = c.getComponent(cc.Label); if (l) return l.string; } return ''; }
function buttons(text) { const out = []; walk(mainNode, n => { if ((n.name === 'Button' || n.getComponent(cc.Button)) && (labelOf(n).includes(text) || n.name === 'Arc ' + text)) out.push(n); }); return out; }
function texts() { const out = []; walk(mainNode, n => { const l = n.getComponent(cc.Label); if (l && l.string) out.push(l.string); }); return out; }
function emit(node, type, x = 0, y = 0, dx = 0, dy = 0) {
  const e = { propagationStopped: false, getUILocation: () => new cc.Vec2(x, y), getUIDelta: () => new cc.Vec2(dx, dy), getScrollY: () => 0 };
  let n = node;
  while (n && !e.propagationStopped) { for (const l of (n._l[type] || []).slice()) l.cb.call(l.target, e); n = n.parent; }
}
function tapNode(n, x, y) { emit(n, 'touch-start', x, y); emit(n, 'touch-end', x, y); }
function click(text, index = -1) {
  const bs = buttons(text); assert(bs.length > 0, 'button not found: ' + text + '\n  visible: ' + JSON.stringify(texts().slice(-25)));
  const b = index < 0 ? bs[bs.length - 1] : bs[index];
  tapNode(b, b.worldX, b.worldY);
}
function find(name) { let r = null; walk(mainNode, n => { if (n.name === name) r = n; }); return r; }
function tick(dt = 1 / 30) {
  main.update(dt);
  for (const c of mainNode._comps) { const ts = c._timers || []; for (let i = ts.length - 1; i >= 0; i--) { ts[i].t -= dt; if (ts[i].t <= 0) { const f = ts[i].fn; ts.splice(i, 1); f(); } } }
}
function has(s) { return texts().some(t => t.includes(s)); }
// Outside: "Build Tower" opens the tower list; pick a tower by name (its row's Build button).
function buildPick(name) {
  click('Build Tower');
  let row = null;
  walk(mainNode, n => { if (!row && n.name === 'BuildRow') { const t = n.getChildByName('Title'); const l = t && t.getComponent(cc.Label); if (l && l.string.indexOf(name) === 0) row = n; } });
  assert(row, 'build row ' + name);
  const b = row.getChildByName('BuildButton').children[0];   // the ButtonTemplate in the slot
  tapNode(b, b.worldX, b.worldY);
}

// ---------------------------------------------------------------- boot
assert.deepStrictEqual(ConfigMgr.errors, [], 'config errors');
log('config warnings:', ConfigMgr.warnings);
assert(buttons('New Game').length === 1 && buttons('Quit Game').length === 1);
click('Setting'); click('+', 0); click('-', 1); click('Close');
click('Load Game'); assert(has('Autosave')); click('Back');

// ---------------------------------------------------------------- new game, castle (free placement)
click('New Game');
assert(find('InCastle'), 'in castle screen');
assert.strictEqual(rm.data.buildings.length, 1);
const start = Object.assign({}, rm.data.resources);
const C = ResourceMgr.castleCenter(), A = ResourceMgr.castleArea(), SZ = ResourceMgr.buildingSize('farm');
assert.strictEqual(ResourceMgr.buildingSize('base'), SZ, 'base has the same size as other buildings');
assert.deepStrictEqual([rm.data.buildings[0].x, rm.data.buildings[0].y], [C.x, C.y], 'base in the center');
const Z = ConfigMgr.building.map.zoom || 1;
const cUI = (x, y) => [find('World').worldX + x * Z, find('World').worldY + y * Z];
const tapC = (x, y) => tapNode(find('World'), ...cUI(x, y));
// camera: starts centered on the base, drags inside the map bounds only
const w0 = find('World'); assert.strictEqual(Z, 0.5, 'camera shows twice as much'); assert.strictEqual(w0.position.x, -512 - (C.x * Z - 512));
emit(w0, 'touch-start', 500, 300); emit(w0, 'touch-move', 400, 300, 99999, 99999); emit(w0, 'touch-end', 400, 300);
assert.strictEqual(w0.position.x, -512); assert.strictEqual(w0.position.y, -288);
emit(w0, 'touch-start', 500, 300); emit(w0, 'touch-move', 400, 300, -99999, -99999); emit(w0, 'touch-end', 400, 300);
const mapCfg = ConfigMgr.building.map;
assert.strictEqual(w0.position.x, -512 - (mapCfg.width * mapCfg.scale * Z - 1024)); assert.strictEqual(w0.position.y, -288 - (mapCfg.height * mapCfg.scale * Z - 576));
click('Base'); assert.strictEqual(find('World').position.x, -512 - (C.x * Z - 512));
// build a farm
const F = [C.x - 400, C.y + 20];
click('Build'); click('Build', 1);   // [0]=hud Build, [1]=farm row
assert(has('Cancel placement'));
emit(find('World'), 'mouse-move', ...cUI(...F));
tapC(C.x + 40, C.y);                 // overlaps the base -> invalid
assert.strictEqual(rm.data.buildings.length, 1, 'cannot build on base');
tapC(A.x + 10, C.y);                 // sticks out of the build area -> invalid
assert.strictEqual(rm.data.buildings.length, 1, 'cannot build outside the area');
tapC(...F);
assert.strictEqual(rm.data.buildings.length, 2); assert.strictEqual(rm.data.buildings[1].id, 'farm');
assert.deepStrictEqual([rm.data.buildings[1].x, rm.data.buildings[1].y], F, 'free position kept exactly');
assert.strictEqual(rm.get('gold'), start.gold - 60);
// select farm -> info, upgrade (blocked by base level), move, destroy
tapC(...F); assert(find('ArcMenu'));
click('Info'); assert(has('WAVE PRODUCTION') && has('95') && has('BUILDINGS'), 'farm window'); click('Close');
click('Upgrade'); click('Confirm'); assert.strictEqual(rm.data.buildings[1].level, 1, 'farm cannot exceed base level');
click('Move'); tapC(C.x + 20, C.y - 30); assert.strictEqual(rm.data.buildings[1].x, F[0], 'move onto base rejected'); 
tapC(C.x + 333, C.y - 301); assert.deepStrictEqual([rm.data.buildings[1].x, rm.data.buildings[1].y], [C.x + 333, C.y - 301]);
tapC(C.x + 333, C.y - 301); click('Destroy'); click('Destroy');
assert.strictEqual(rm.data.buildings.length, 1); assert.strictEqual(rm.get('gold'), start.gold - 60 + 30, 'refund 50%');
// base: info / upgrade, cannot be moved
rm.add({ gold: 9000, material: 9000, food: 9000 });
tapC(C.x, C.y); assert(buttons('Move').length === 0, 'base has no move'); click('Info'); assert(has('HERO BUFFS') && has('KINGDOM CAPACITY'), 'Base window'); click('Close');
tapC(C.x + 50, C.y - 50); click('Upgrade'); assert(has('Cost:')); click('Confirm'); assert.strictEqual(rm.baseLevel, 2);
assert.strictEqual(rm.moveBuilding(1, C.x + 500, C.y), 'This building cannot be moved');
// build farm, material, research lab
const spots = [[C.x - 600, C.y + 300], [C.x - 300, C.y + 300], [C.x + 300, C.y + 300]];
[1, 2, 3].forEach((idx, i) => { click('Build'); click('Build', idx); tapC(...spots[i]); });
assert.deepStrictEqual(rm.data.buildings.map(b => b.id), ['base', 'farm', 'material', 'research']);
for (let i = 0; i < 30; i++) tick();
// research
tapC(...spots[2]); click('Research');
assert(has('Research Tree') && find('Tech_r_dmg_flat'), 'tree opens');
assert(!find('ResearchRow'), 'no old technology rows');
const tapTech = id => { const nd = find('Tech_' + id); tapNode(find('View'), nd.worldX, nd.worldY); };
const g0 = rm.get('gold'); tapTech('r_dmg_flat'); assert(has('Hardened Tips') && has('Cost:'), 'confirm window with the cost');
click('Research'); assert.strictEqual(rm.techLevel('r_dmg_flat'), 1); assert(rm.get('gold') < g0);
rm.add({ gold: 90000, material: 90000, food: 90000 });
for (let i = 0; i < 12; i++) { tapTech('r_dmg_flat'); if (has('Cost:')) click('Research'); else click('Close'); }
assert.strictEqual(rm.techLevel('r_dmg_flat'), 10, 'tier 1 flat tech: every level at Lab Lv 1');
assert.strictEqual(rm.buff('damageFlat'), 100);
assert.strictEqual(rm.techBlock('r_damage'), 'Needs Research Lab Lv 2', 'tier 2 needs Lab Lv 2');
assert.strictEqual(rm.techBlock('r_aspd'), 'Needs Research Lab Lv 2');
assert.strictEqual(rm.techCap('r_pdef'), 2, 'Armor Piercing I: 2 levels (II and III open with the Lab tiers)');
// a locked node of tier 2: info window with the lock reason
tapTech('r_damage'); assert(has('Needs Research Lab Lv 2'), 'lock reason shown'); click('Close');
emit(find('View'), 'touch-move', 0, 0, -300, 0);
click('Close');
// heroes: 27 cards, numeric ids, no star row
tapC(C.x, C.y); click('Recruit');
assert(find('HeroRecruit')); assert(has('Not recruited (27)')); assert(!texts().some(t => t.includes('★')), 'no star text');
const H = ConfigMgr.heroes.heroes;
assert.deepStrictEqual(H.map(h => Number(h.id)), Array.from({ length: 27 }, (_, i) => i + 1));
assert.deepStrictEqual(H.filter(h => h.stars === 4).map(h => Number(h.id)), [1, 8, 9, 10, 11, 15, 18, 25, 26]);
assert.deepStrictEqual(H.filter(h => h.stars === 5).map(h => Number(h.id)), [5, 7, 12, 13, 23, 27]);
assert(H.every(h => h.imagePath === `heroes:${h.id}_card_sheet` && rm.data.heroRolls[h.id].length === h.stars));
for (let i = 0; i < 20; i++) tick();
emit(find('ScrollList'), 'touch-move', 0, 0, 0, 900); for (let i = 0; i < 20; i++) tick();
click('Recruit'); assert(has('New Hero!')); for (let i = 0; i < 10; i++) tick(); click('Close'); assert(has('Owned heroes (1/' + rm.heroLimit + ')'));
for (let i = 0; i < 10; i++) tick();
// closing the reveal popup must not free the texture still used by the same card in the owned list
const shown = main.screen.cards.filter(c => c.art.tex);
assert(shown.length > 0 && shown.every(c => !c.art.tex.released), 'card textures in the lists stay alive after the popup closes');
assert(main.screen.cards.some(c => c.list === main.screen.owned && c.art.tex), 'owned card still shows its art');
assert.strictEqual(rm.data.heroes.length, 1);
log('hero buffs:', rm.activeBuffLines(true));
// hero window: tap a card, no Close button, locked icon buttons explain themselves, the veil closes it
{ const hid = rm.data.heroes[0]; main.screen.openHero(hid); assert(has('Skills') && has('Recruited'));
  // the recruit is random: a 5-star hero cannot be promoted at all, the others need the research first
  const why = rm.heroes.stars(hid) >= 5 ? 'Already 5 stars' : 'Research "Ascension" first (Research Lab Lv 3)';
  emit(find('PromoteButton'), 'touch-end'); assert(has(why), 'promotion blocked: ' + why);
  assert.strictEqual(rm.heroes.promote(hid).error, why);
  emit(main.screen.heroWin.v.node.getChildByName('Veil'), 'touch-end'); assert(!main.screen.heroWin, 'tap outside closes'); }
click('Back');
tapC(C.x, C.y); click('Info'); click('Close');

// ---------------------------------------------------------------- outside: towers
click('Go Outside');
const world = find('World'); assert(world);
const wUI = (x, y) => [world.worldX + x, world.worldY + y];
buildPick('Crossbow'); emit(world, 'mouse-move', ...wUI(294, 200));
tapNode(world, ...wUI(840, 200)); assert.strictEqual(rm.data.towers.length, 0, 'outside area rejected');
tapNode(world, ...wUI(464, 250)); assert.strictEqual(rm.data.towers.length, 1);
buildPick('Crossbow'); tapNode(world, ...wUI(474, 260)); assert.strictEqual(rm.data.towers.length, 1, 'overlap rejected'); click('Cancel placement');
buildPick('Crystal'); tapNode(world, ...wUI(464, 150));
buildPick('Catapult'); tapNode(world, ...wUI(374, 330));
// Halo Spire: locked until its research
click('Build Tower'); assert(has('Halo Spire  -  Research "Halo Spire" first'), 'halo locked in the build list'); click('Close');
assert.strictEqual(rm.buildTower('halo', 374, 200), 'Research "Halo Spire" first');
assert.deepStrictEqual(rm.data.towers.map(t => t.id), ['crossbow', 'crystal', 'catapult']);
// select tower: info, target, upgrade, move
tapNode(world, ...wUI(464, 290)); assert(find('ArcMenu'), 'tower menu');
click('Info'); assert(has('Attack range')); click('Close');
click('Target'); assert.strictEqual(rm.data.towers[0].targetMode, 'LowestHP');
click('Upgrade'); assert.strictEqual(rm.data.towers[0].level, 1, 'tower level limited by the base level');
rm.data.buildings[0].level = 2; rm.notify(); tapNode(world, ...wUI(464, 290)); if (!find('ArcMenu')) tapNode(world, ...wUI(464, 290));
click('Upgrade'); click('Confirm'); assert.strictEqual(rm.data.towers[0].level, 2);
tapNode(world, ...wUI(464, 290)); click('Move'); tapNode(world, ...wUI(424, 250)); assert.strictEqual(rm.data.towers[0].x, 424);
// camera drag
emit(world, 'touch-start', 500, 300); emit(world, 'touch-move', 400, 300, -300, 0); emit(world, 'touch-end', 400, 300);
assert.strictEqual(world.position.x, -512 - 300);

// ---------------------------------------------------------------- damage formula unit checks
const cm = new CombatManager(new cc.Node(), new cc.Node(), new cc.Node(), { onWallChanged() { }, onWaveCleared() { }, onGameOver() { } });
const fakeEnemy = (pd, md, red = 0) => ({ physicDef: pd, magicDef: md, defReduction: () => red, markBonus: () => 0, abilityValue: () => 0, alive: true, maxHp: 100, statuses: [], def: {} });
const savedBuff = rm.buff.bind(rm);
rm.buff = () => 0;
assert.strictEqual(+cm.defenseMultiplier(fakeEnemy(0, 15, 40), 'magic').toFixed(4), 1.1, 'spec example: def 15, reduction 40 -> x1.1');
const shot = (types, dmg) => ({ damage: dmg, damageTypes: types, critRate: 0, critDamage: 175, towerId: 'x', effects: [], isAoe: false, explosionRange: 20 });
assert.strictEqual(cm.computeDamage(shot(['physic'], 30), fakeEnemy(60, 15)).amount, 1, 'negative damage -> 1');
assert.strictEqual(cm.computeDamage(shot(['physic'], 30), fakeEnemy(15, 25)).amount, 21);
assert.strictEqual(cm.computeDamage(shot(['physic', 'magic'], 100), fakeEnemy(60, 15)).amount, 70, 'dual type takes the higher');
const critShot = shot(['magic'], 100); critShot.critRate = 100;
{ const r = cm.computeDamage(critShot, fakeEnemy(0, 0)); assert.deepStrictEqual({ amount: r.amount, crit: r.crit, dodged: r.dodged }, { amount: 175, crit: true, dodged: false }); }
rm.buff = savedBuff;
// wave formulas
assert.strictEqual(WaveMgr.enemyCount(1), 24); assert.strictEqual(WaveMgr.enemyCount(4), 30);
assert.strictEqual(WaveMgr.growthStep(3), 0); assert.strictEqual(WaveMgr.growthStep(4), 1); assert.strictEqual(WaveMgr.growthStep(7), 2);
assert(WaveMgr.build(10).entries.some(e => e.boss), 'boss on wave 10');
assert.strictEqual(WaveMgr.build(5).entries.length, 60, 'override wave 5');

// ---------------------------------------------------------------- waves
function playWave(maxSeconds = 400) {
  const wave = rm.data.currentWave;
  click('Start Wave');
  assert.strictEqual(rm.data.state, 'Combat');
  assert(buttons('Enter Castle').length === 0, 'enter castle hidden in combat');
  assert(buttons('Build Tower').length === 0, 'build hidden in combat');
  let t = 0, maxEnemies = 0;
  const screen = main.screen;
  while (rm.data.state === 'Combat' && !screen.finished && t < maxSeconds) { tick(1 / 30); t += 1 / 30; maxEnemies = Math.max(maxEnemies, screen.combat.enemies.length); }
  return { wave, t: Math.round(t), over: screen.finished, maxEnemies };
}
let res = playWave();
log('wave result', res, 'wall', rm.data.wallHp, 'res', JSON.stringify(rm.data.resources));
assert(!res.over && rm.data.state === 'Preparation', 'wave 1 should be cleared');
assert(has('Wave 1 cleared!')); assert.strictEqual(rm.data.currentWave, 2); assert.strictEqual(rm.data.lastRewardedWave, 1);
assert(cc.__store['castle_defense_save_0'], 'autosave written');
const before = JSON.stringify(rm.data.resources);
rm.completeWave(1); assert.strictEqual(JSON.stringify(rm.data.resources), before, 'no double reward');
rm.data.currentWave = 2;
click('Close');

// save / load round trip
tapNode(find('PauseButton'), 0, 0); click('Save Game'); click('Save', 1); click('Back');
assert(cc.__store['castle_defense_save_1']);
const snapshot = JSON.stringify(rm.serialize().towers);
rm.data.towers.length = 0; rm.data.resources.gold = 1;
click('Load Game'); click('Load', 1);
assert(find('InCastle')); assert.strictEqual(JSON.stringify(rm.data.towers), snapshot, 'towers restored');
// corrupted save must not break the running game
cc.__store['castle_defense_save_2'] = '{broken'; cc.__store['castle_defense_save_3'] = JSON.stringify({ saveVersion: 99 });
assert.strictEqual(main.loadFromSlot(2), 'Save file is corrupted'); assert(main.loadFromSlot(3).includes('newer'));
assert.strictEqual(JSON.stringify(rm.data.towers), snapshot);
tapNode(find('PauseButton'), 0, 0); click('Load Game'); assert(has('Corrupted save')); click('Back'); click('Resume');

// ---------------------------------------------------------------- long run with every effect / ability enabled
for (const t of ConfigMgr.tower.towers) for (const lv of t.levels) for (const e of lv.effects) e.enabled = true;
for (const e of ConfigMgr.enemy.enemies) for (const a of e.specialAbilities) a.enabled = true;
ConfigMgr.waves.hpCurve = null;   // the old soft HP growth: 3 towers must survive the 12 waves of this test
ConfigMgr.waves.finalDamageReduction = null;
click('Go Outside');
rm.add({ gold: 20000, material: 20000, food: 20000 });
rm.data.buildings[0].level = 3; for (const t of rm.data.towers.slice()) { while (!rm.upgradeTower(t.uid)) { } }
main.goto('outCastle');
let last;
for (let i = 0; i < 12; i++) {
  if (rm.data.wallHp < rm.wallMaxHp()) { click('Repair'); click('Confirm'); }
  last = playWave(600);
  log('wave', last.wave, 't=' + last.t + 's', 'maxEnemies', last.maxEnemies, 'wall', Math.round(rm.data.wallHp), last.over ? 'GAME OVER' : '');
  if (last.over) break;
  click('Close');
}
// pause during combat: save disabled, game frozen
click('Start Wave'); for (let i = 0; i < 60; i++) tick();
tapNode(find('PauseButton'), 0, 0); const sv = buttons('Save Game')[0]; tapNode(sv, sv.worldX, sv.worldY); assert(!has('Slot 1'), 'save disabled in combat');
const n0 = main.screen.combat.enemies.length ? main.screen.combat.enemies[0].x : 0; for (let i = 0; i < 30; i++) tick();
if (main.screen.combat.enemies.length) assert.strictEqual(main.screen.combat.enemies[0].x, n0, 'paused');
click('Go To Main Menu'); click('Confirm');
assert(find('MainMenu'));

// ---------------------------------------------------------------- game over path
click('New Game'); click('Go Outside'); click('Start Wave'); click('Confirm');
rm.data.wallHp = 10;
let guard = 0; while (!main.screen.finished && guard++ < 30 * 200) tick();
assert(main.screen.finished && has('GAME OVER'), 'game over shown');
click('Close'); assert(find('MainMenu'));
click('Quit Game'); assert(cc.__ended);
log('live nodes at the end:', cc.__stats.nodes);
console.log('SMOKE TEST PASSED');
