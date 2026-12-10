// Equipment set bonuses in combat (part 3b), on a real CombatManager.
// Usage: node set_bonus_test.js   (after building the harness, like smoke.js)
const path = require('path');
const SIM = path.resolve(__dirname, '../../../sim_build');   // <project>/sim_build (made by tools/sim/build.js)
const cc = require(path.join(SIM, 'node_modules/cc'));
const B = path.join(SIM, 'assets/scripts') + '/';
const { Main } = require(B + 'Main.js');
require(B + 'views/Tutorial.js').Tutorial.enabled = false;   // tutorials are tested on their own (tutorial_test.js)
const { ResourceMgr } = require(B + 'core/ResourceMgr.js');
const { ConfigMgr } = require(B + 'core/ConfigMgr.js');
const { EffectScaling } = require(B + 'combat/EffectScaling.js');
const { SaveCodec } = require(B + 'core/state/SaveCodec.js');
const { CombatManager } = require(B + 'combat/CombatManager.js');
const assert = require('assert');

const canvas = new cc.Node('Canvas');
const mainNode = new cc.Node('Main'); canvas.addChild(mainNode); mainNode.setPosition(512, 288);
const main = mainNode.addComponent(Main);
main.onLoad(); main.start();
const rm = ResourceMgr.inst;
function tick(dt = 1 / 30) {
  main.update(dt);
  for (const c of mainNode._comps) { const ts = c._timers || []; for (let i = ts.length - 1; i >= 0; i--) { ts[i].t -= dt; if (ts[i].t <= 0) { const f = ts[i].fn; ts.splice(i, 1); f(); } } }
}
for (let i = 0; i < 30; i++) tick();
assert.deepStrictEqual(ConfigMgr.errors, [], 'config errors');
function walk(n, fn) { if (!n.activeInHierarchy) return; fn(n); for (const c of n.children.slice()) walk(c, fn); }
function labelOf(n) { for (const c of n.children) { const l = c.getComponent(cc.Label); if (l) return l.string; } return ''; }
function buttons(text) { const out = []; walk(mainNode, n => { if ((n.name === 'Button' || n.getComponent(cc.Button)) && (labelOf(n).includes(text) || n.name === 'Arc ' + text)) out.push(n); }); return out; }
function emit(node, type, x = 0, y = 0) {
  const e = { propagationStopped: false, getUILocation: () => new cc.Vec2(x, y), getUIDelta: () => new cc.Vec2(0, 0), getScrollY: () => 0 };
  let n = node;
  while (n && !e.propagationStopped) { for (const l of (n._l[type] || []).slice()) l.cb.call(l.target, e); n = n.parent; }
}
function press(text) { const bs = buttons(text); assert(bs.length > 0, 'button ' + text); const b = bs[bs.length - 1]; emit(b, 'touch-start', b.worldX, b.worldY); emit(b, 'touch-end', b.worldX, b.worldY); }
press('New Game'); for (let i = 0; i < 5; i++) tick();
press('Go Outside'); for (let i = 0; i < 5; i++) tick();
const cm = main.screen.combat;
assert(cm && !cm.demo, 'combat manager');
// The tests place towers and enemies for the field before v135 (moved 140 px right for the Ballista slots).
{ const bf = ConfigMgr.tower.battlefield; bf.constructionArea.x = 115; bf.wall.x = 469; cm.wallRightX = 508; }
let passed = 0;
const ok = (c, m) => { assert(c, m); passed++; };
Math.random = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
const eq = rm.equipment, hs = rm.heroes;
cm.wave = 1; cm.active = false;
ConfigMgr.waves.wallHitCap = null; ConfigMgr.waves.blessing = null;
// The wave must stay active while ticking (a field without enemies ends it): a still enemy far away.
function clearField() { for (const e of cm.enemies) { e.alive = false; e.removed = true; } tick(); cm.enemies.length = 0; cm.active = true; enemy(1500, 100); }
function enemy(x, y, opts = {}) {
  cm.spawnDemo(opts.id || 'tank', opts.hpMul || 100, 0);
  const e = cm.enemies[cm.enemies.length - 1];
  e.x = x; e.y = y; e.physicDef = opts.def || 0; e.magicDef = 0; e.boss = !!opts.boss; e.mutant = !!opts.mutant;
  e.def = Object.assign({}, e.def, { statusEffectResistance: {}, abilities: [] });
  e.waveResist = { types: [], value: 0 };
  return e;
}
// Two 6-star heroes; pieces made by id; towers and buildings.
rm.data.state = 'Preparation';
const H = ConfigMgr.heroes.heroes.slice(0, 2).map(h => h.id);
rm.data.heroes = H.slice(); rm.data.heroStars = {}; rm.data.heroRolls = {}; rm.data.heroSkills = {};
for (const id of H) { rm.data.heroStars[id] = 6 - ConfigMgr.heroDef(id).stars; rm.data.heroRolls[id] = []; }
rm.data.items = []; rm.data.nextItemUid = 1; rm.data.heroSix = {};
const wear = (hero, ids) => { for (const s of ConfigMgr.equipment.slots) hs.sixData(hero).equipment[s] = null; for (const id of ids) { rm.data.items.push({ uid: rm.data.nextItemUid, id }); ok(eq.equip(hero, rm.data.nextItemUid++) === null, 'equip ' + id); } };
rm.data.research = { r_halo: 1, r_halo_block: 1, r_halo_mend: 1 }; rm.buffs.invalidate();
rm.add({ gold: 1e7, material: 1e7, food: 1e7 });
rm.data.towers = [];
for (const [id, x, y] of [['crossbow', 300, 320], ['catapult', 300, 180], ['halo', 160, 250]]) ok(rm.buildTower(id, x, y) === null || rm.data.towers.some(t => t.id === id), 'build ' + id);
const tw = id => rm.data.towers.find(t => t.id === id);
main.screen.rebuildTowers();
const unit = id => cm.towers.find(u => u.save.id === id);

rm.data.towers.push({ uid: 9401, id: 'crystal', level: 1, x: 160, y: 120, targetMode: 'First' }, { uid: 9402, id: 'ballista', level: 1, x: 160, y: 380, targetMode: 'First' });
main.screen.rebuildTowers();
const SB = require(B + 'combat/SetBonuses.js').SetBonuses;
const R = id => SB.rule(id);
// Wear the first n pieces of a set and deploy the hero in a tower.
const deploy = (hero, set, n, towerId) => {
  hs.undeploy(hero);
  wear(hero, ConfigMgr.equipSet(set).items.slice(0, n));
  ok(hs.deploy(hero, 'tower', tw(towerId).uid) === null, 'deploy ' + set + ' in ' + towerId);
  const u = unit(towerId); u.setState = {}; u.clock = 100; return u;
};
const shotOf = (u, extra = {}) => Object.assign({ towerUid: u.uid, towerId: u.save.id, level: 1, damage: 100, damageTypes: ['physic'], explosionRange: 0, critRate: 0, critDamage: 200, effects: [], isAoe: false, eq: eq.placeStats('tower', u.uid), from: { x: u.cx, y: u.cy, range: u.stats().range } }, extra);
const lost = e => e.maxHp - e.hp;
// Time passes without the towers shooting (only the set bonus timers run).
const quiet = n => { for (let i = 0; i < n; i++) { for (const t of cm.towers) t.cooldown = 99; tick(1 / 30); } };
let keepRandom = Math.random; const forceRandom = v => { Math.random = () => v; }; const restore = () => { Math.random = keepRandom; };
cm.active = true; cm.elapsed = 0;

// ---------------------------------------------------------------- tiers
{
  const u = deploy(H[0], 'crossbow_hunter', 2, 'crossbow');
  ok(u.setTier('crossbow_hunter') === 0, '2 pieces: no bonus');
  deploy(H[0], 'crossbow_hunter', 3, 'crossbow');
  ok(u.setTier('crossbow_hunter') === 3, '3 pieces: 3/5');
  deploy(H[0], 'crossbow_hunter', 5, 'crossbow');
  ok(u.setTier('crossbow_hunter') === 5, '5 pieces: 5/5');
  hs.undeploy(H[0]); hs.deploy(H[0], 'tower', tw('catapult').uid);
  ok(unit('catapult').setTier('crossbow_hunter') === 0, 'a crossbow set in a catapult: nothing');
}

// ---------------------------------------------------------------- crossbow_hunter
{
  const u = deploy(H[0], 'crossbow_hunter', 3, 'crossbow'), r = R('crossbow_hunter');
  clearField(); const a = enemy(600, 300), b = enemy(620, 300);
  const seq = []; for (let i = 0; i < 7; i++) { seq.push(cm.sets.onFire(u, a)); u.clock += 0.5; }
  ok(JSON.stringify(seq) === JSON.stringify([0, 2, 4, 6, 8, 10, 10]), "Predator's Focus: +2% per hit, 5 stacks (" + seq + ')');
  ok(cm.sets.onFire(u, b) === 0, 'new target clears the stacks');
  u.clock += 3; ok(cm.sets.onFire(u, b) === 0, 'stopping clears the stacks');
  deploy(H[0], 'crossbow_hunter', 5, 'crossbow');
  const s2 = []; for (let i = 0; i < 7; i++) { s2.push(cm.sets.onFire(u, a)); u.clock += 0.5; }
  ok(s2[5] === 10 + r.apexPct && s2[6] === 0, 'Apex Predator: full stacks used for +25% (' + s2 + ')');
  const s3 = []; for (let i = 0; i < 7; i++) { s3.push(cm.sets.onFire(u, a)); u.clock += 0.5; }
  ok(s3[5] === 10 && s3[6] === 10, 'Apex: 8 s cooldown on the same target (' + s3 + ')');
  // Through the damage pipeline.
  ok(cm.computeDamage(Object.assign(shotOf(u), { setPct: 35 }), a).amount === 135, 'setPct adds to the damage %');
}

// ---------------------------------------------------------------- crossbow_rapid
{
  const u = deploy(H[0], 'crossbow_rapid', 3, 'crossbow');
  u.cooldown = 2; cm.sets.onKill(u); ok(Math.abs(u.cooldown - 1.5) < 1e-9, 'Relentless Volley: kill -0.5 s');
  cm.sets.onKill(u); ok(Math.abs(u.cooldown - 1.5) < 1e-9, 'internal cooldown 1 s');
  u.clock += 1.1; cm.sets.onKill(u); ok(Math.abs(u.cooldown - 1) < 1e-9, 'after 1 s again');
  deploy(H[0], 'crossbow_rapid', 5, 'crossbow');
  u.cooldown = 2; forceRandom(0.1); cm.sets.onKill(u); ok(u.cooldown === 0, 'Endless Barrage: reload at once');
  u.cooldown = 2; cm.sets.onKill(u); ok(Math.abs(u.cooldown - 1.5) < 1e-9, 'reload cooldown 4 s: the 3/5 cut instead');
  restore();
}

// ---------------------------------------------------------------- crystal sets
{
  const u = deploy(H[1], 'crystal_amplifier', 3, 'crystal');
  const { equipEffect } = require(B + 'combat/TowerUnit.js');
  ok(Math.abs(cm.sets.effectPower(u) - 1.2) < 1e-9, 'Arcane Overload: effects x1.2');
  const sl = equipEffect({ kind: 'status', statusId: 'slow' }, {}, 1.2); ok(Math.abs(sl.status.value - ConfigMgr.statusDef('slow').value * 1.2) < 1e-9, 'slow value x1.2');
  const ch = equipEffect({ kind: 'chain', flat: 100 }, {}, 1.2); ok(Math.abs(ch.flat - 120) < 1e-9, 'chain damage x1.2');
  deploy(H[1], 'crystal_amplifier', 5, 'crystal');
  clearField(); const a = enemy(600, 300), b = enemy(640, 300), far = enemy(900, 300);
  cm.sets.afterExplode(shotOf(u, { explosionRange: 50 }), u, 600, 300, [a], true);
  ok(lost(a) === 20 && lost(b) === 20 && lost(far) === 0, 'Cataclysmic Resonance: 20% of the shot around (' + lost(a) + ', ' + lost(b) + ')');
  cm.sets.afterExplode(shotOf(u, { explosionRange: 50 }), u, 600, 300, [a], true);
  ok(lost(a) === 20, '8 s cooldown');
  cm.sets.afterExplode(shotOf(u, { explosionRange: 50 }), u, 600, 300, [a], false);
  // Conduit: resistance ignored.
  const c = deploy(H[1], 'crystal_conduit', 3, 'crystal');
  for (let i = 0; i < 4; i++) cm.sets.afterExplode(shotOf(c), c, 600, 300, [], true);
  ok(cm.sets.resistPen(c) === 9, 'Sustained Resonance: 3 stacks x 3%');
  c.clock += 6; ok(cm.sets.resistPen(c) === 0, 'stacks last 5 s');
  deploy(H[1], 'crystal_conduit', 5, 'crystal');
  for (let i = 0; i < 3; i++) cm.sets.afterExplode(shotOf(c), c, 600, 300, [], true);
  ok(cm.sets.resistPen(c) === 29 && cm.sets.resistPen(c) === 9, 'Infinite Circuit: +20% once, then 10 s cooldown');
  hs.undeploy(H[1]);
}

// ---------------------------------------------------------------- catapult sets
{
  hs.undeploy(H[0]);
  const u = unit('catapult'); const e0 = u.stats().explosion;
  deploy(H[0], 'catapult_siege', 3, 'catapult');
  const rb = rm.buff('explosionRange', 'catapult');
  ok(Math.abs(u.stats().explosion / e0 - (1 + (rb + 15) / 100) / (1 + rb / 100)) < 1e-6, 'Crater Maker: area +15% (' + e0 + ' -> ' + u.stats().explosion + ')');
  clearField(); const c = enemy(600, 300), edge = enemy(670, 300);
  // eq {}: the item stats (gloves: max HP damage at the center) are left out, only the set bonus is checked.
  cm.explode(shotOf(u, { explosionRange: 80, isAoe: true, eq: {} }), 600, 300, c, null);
  ok(lost(c) === 110 && lost(edge) === 100, 'center (35% of the radius) +10% (' + lost(c) + ', ' + lost(edge) + ')');
  deploy(H[0], 'catapult_siege', 5, 'catapult');
  clearField(); const d = enemy(600, 300);
  cm.explode(shotOf(u, { explosionRange: 80, isAoe: true }), 600, 300, d, null);
  const after = lost(d); quiet(70);
  ok(Math.abs(lost(d) - after - 20) <= 1, 'Grand Impact: 20% over 2 s (' + (lost(d) - after) + ')');
  cm.explode(shotOf(u, { explosionRange: 80, isAoe: true }), 600, 300, d, null); cm.explode(shotOf(u, { explosionRange: 80, isAoe: true }), 600, 300, d, null);
  const a2 = lost(d); quiet(70);
  ok(Math.abs(lost(d) - a2 - 20) <= 1, 'aftershocks do not stack');
  // Control: Aftershock, Seismic Collapse.
  deploy(H[0], 'catapult_control', 3, 'catapult');
  clearField(); const g = [enemy(600, 300), enemy(610, 300), enemy(620, 300)];
  forceRandom(0.01); cm.explode(shotOf(u, { explosionRange: 80, isAoe: true }), 610, 300, g[1], null); restore();
  const l0 = g.map(lost); quiet(25);
  ok(g.every((e, i) => lost(e) - l0[i] === 15) && g.every(e => e.slowed), 'Aftershock after 0.6 s: 15% and a slow (' + g.map((e, i) => lost(e) - l0[i]) + ')');
  deploy(H[0], 'catapult_control', 5, 'catapult');
  clearField(); const h = [enemy(600, 300), enemy(610, 300), enemy(620, 300)];
  forceRandom(0.01); cm.explode(shotOf(u, { explosionRange: 80, isAoe: true }), 610, 300, h[1], null); restore();
  const m0 = h.map(lost); quiet(25);
  ok(h.every((e, i) => lost(e) - m0[i] === 30), 'Seismic Collapse: 3+ enemies, +15% tremor (' + h.map((e, i) => lost(e) - m0[i]) + ')');
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- ballista sets
{
  const u = deploy(H[0], 'ballista_piercer', 3, 'ballista');
  clearField(); const a = enemy(600, 300, { def: 20 });
  const bs = () => Object.assign(shotOf(u), { maxHpPct: { pct: 1, bossPct: 1 } });
  for (let i = 0; i < 4; i++) cm.explode(bs(), a.x, a.y, a, null);
  const br = a.statuses.find(s => s.def.id === 'set_breach');
  ok(br && br.stacks === 3 && a.defReduction('physic') === 18, 'Breach Protocol: 3 stacks, -6 defense each (' + (br && br.stacks) + ')');
  deploy(H[0], 'ballista_piercer', 5, 'ballista');
  const bd0 = cm.ballistaDamage(bs(), a), before = lost(a); cm.explode(bs(), a.x, a.y, a, null); const hit = lost(a) - before;
  ok(Math.abs(hit - Math.floor(bd0 * 1.2)) <= 1 && !a.statuses.some(s => s.def.id === 'set_breach'), 'Execution Breach: +20%, stacks used (' + hit + ')');
  cm.explode(bs(), a.x, a.y, a, null); ok(!a.statuses.some(s => s.def.id === 'set_breach'), 'no Breach for 3 s');
  cm.elapsed += 3.1; cm.explode(bs(), a.x, a.y, a, null); ok(a.statuses.some(s => s.def.id === 'set_breach'), 'Breach again after 3 s');
  const s = deploy(H[0], 'ballista_sentinel', 3, 'ballista');
  // Only the set bonus: the item stats (the weapon's bolt hits the enemies on its way) are left out.
  const bsSet = bs; const bs2 = () => Object.assign(bsSet(), { eq: {} });
  clearField(); const near = enemy(s.cx + 20, s.cy), far = enemy(s.cx + s.stats().range * 0.9, s.cy);
  const bn = cm.ballistaDamage(bs2(), near), bf = cm.ballistaDamage(bs2(), far);
  cm.explode(bs2(), near.x, near.y, near, null); cm.explode(bs2(), far.x, far.y, far, null);
  ok(lost(near) === bn && Math.abs(lost(far) - Math.floor(bf * 1.15)) <= 1, 'Farshot Discipline: outer half +15% (' + lost(near) + ', ' + lost(far) + ')');
  deploy(H[0], 'ballista_sentinel', 5, 'ballista');
  clearField(); const f2 = enemy(s.cx + s.stats().range * 0.9, s.cy);
  const base = Math.floor(cm.ballistaDamage(bs2(), f2) * 1.15);
  forceRandom(0.01); cm.explode(bs2(), f2.x, f2.y, f2, null); restore();
  ok(Math.abs(lost(f2) - base - Math.floor(base * 0.3)) <= 2, "Horizon's Judgment: extra 30% hit (" + lost(f2) + ')');
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- Halo sets (wall)
{
  clearField();
  const h = deploy(H[1], 'halo_restoration', 3, 'halo');
  // Activations before the next mending (the gloves' "mendFewer" makes it sooner).
  const nextMend = t => { const ev = Math.max(1, (t.lv.mendEvery || 1) - (t.eq().mendFewer || 0)); t.haloCount = ev - 1; };
  const max = rm.wallMaxHp();
  rm.data.wallHp = max * 0.8; ok(cm.sets.mendPct(h) === 0, 'Renewed Grace: not above 40%');
  rm.data.wallHp = max * 0.3; ok(cm.sets.mendPct(h) === 20, 'under 40%: +20% mending');
  nextMend(h); const w0 = rm.data.wallHp; cm.emitHalo(h);
  ok(Math.abs(rm.data.wallHp - w0 - (max - w0) * h.lv.mendPct / 100 * 1.2) < 1e-6 && cm.sets.shields.length === 0, 'mending +20%, no shield at 3/5');
  deploy(H[1], 'halo_restoration', 5, 'halo');
  rm.data.wallHp = max * 0.3; nextMend(h); cm.emitHalo(h);
  ok(cm.sets.shields.length === 1 && cm.sets.shields[0].hp === Math.floor(max * 0.05), 'Miracle of Renewal: shield 5% of the wall');
  nextMend(h); cm.emitHalo(h); ok(cm.sets.shields.length === 1, 'once per 10 s');
  const hp = rm.data.wallHp; ok(cm.sets.absorb(10) === 0 && rm.data.wallHp === hp, 'the shield absorbs wall damage');
  quiet(130); ok(cm.sets.shields.length === 0, 'it lasts 4 s');
  // Protector.
  const p = deploy(H[1], 'halo_protector', 3, 'halo');
  cm.emitHalo(p); ok(cm.sets.shields.length === 1 && cm.sets.shields[0].kind === 'aegis', 'Divine Aegis after a pulse');
  cm.emitHalo(p); ok(cm.sets.shields.length === 1, 'no new shield while one is up');
  deploy(H[1], 'halo_protector', 5, 'halo'); cm.sets.shields.length = 0; p.setState = {};
  cm.emitHalo(p); const left = cm.sets.shields[0].hp; rm.data.wallHp = max * 0.5; const w1 = rm.data.wallHp;
  quiet(190);
  ok(cm.sets.shields.length === 0 && Math.abs(rm.data.wallHp - w1 - Math.floor(left * 0.3)) <= 1, 'Sanctuary Network: 30% of the shield heals the wall (' + (rm.data.wallHp - w1) + ')');
  // A real wall hit goes through the shields first.
  cm.sets.shields.push({ kind: 'miracle', hp: 50, left: 4, spire: p.uid });
  cm.barrierCharges = 0; const w2 = rm.data.wallHp; cm.wallHit(3000, 'physic', 300, ''); ok(cm.sets.shields.length === 0 && w2 - rm.data.wallHp > 0, 'wallHit: the shield takes 50 first (' + (w2 - rm.data.wallHp) + ')');
  hs.undeploy(H[1]); rm.data.wallHp = rm.wallMaxHp(); cm.sets.reset();
}
// ---------------------------------------------------------------- production_builder (part 4)
{
  cm.active = false; rm.data.state = 'Preparation';
  rm.data.buildings = rm.data.buildings.filter(x => x.uid !== 9501 && x.uid !== 9502);
  rm.data.buildings.push({ uid: 9501, id: 'farm', level: 1, x: 0, y: 0 }, { uid: 9502, id: 'research', level: 3, x: 0, y: 0 });
  const farm = rm.data.buildings.find(x => x.uid === 9501);
  const items = ConfigMgr.equipSet('production_builder').items;   // weapon, armor, gloves, ring, pendant
  const put = (n, uid) => { hs.undeploy(H[0]); wear(H[0], items.slice(0, n)); ok(hs.deploy(H[0], 'building', uid) === null, 'deploy in ' + uid); };
  const lvFood = ConfigMgr.buildingLevel('farm', 1).production.food + rm.buff('foodProductionFlat'), pb = rm.buff('foodProduction');
  // The pieces' production multipliers (weapon, gloves, ring, pendant: "prodMul", Common) multiply the production.
  put(2, 9501); ok(rm.production(farm).food === Math.floor(lvFood * (1 + pb / 100) * 1.5), 'weapon + armor: no set bonus (weapon x1.5)');
  put(3, 9501); ok(rm.production(farm).food === Math.floor(lvFood * (1 + (pb + 12) / 100) * 2.25), 'Prosperity Engine: +12% (x1.5 x1.5 pieces)');
  put(5, 9501);
  const p5 = rm.production(farm).food;
  ok(p5 === Math.floor(lvFood * (1 + (pb + 12) / 100) * 6.75), '5 pieces: +12%, x6.75');
  forceRandom(0.05); const w = rm.data.lastRewardedWave + 1; const g = rm.completeWave(w); restore();
  ok(rm.goldenAge.indexOf('farm') >= 0, 'Golden Age rolled (10%)');
  const others = rm.data.buildings.filter(b => b !== farm).reduce((n, b) => n + (rm.production(b).food || 0), 0);
  ok(g.food === Math.floor(p5 * 1.5) + others, 'Golden Age: +50% food (' + g.food + ')');
  forceRandom(0.5); const g2 = rm.completeWave(rm.data.lastRewardedWave + 1); restore();
  ok(rm.goldenAge.length === 0 && g2.food === p5 + others, 'no Golden Age at 90%');
  rm.data.state = 'Preparation';
  // Research Lab: cost -% (pieces + set), Energy Cores -5% at 3/5.
  hs.undeploy(H[0]);
  // Finite technologies (the pieces' "endlessCut" is for the endless ones: equipment_test).
  const techG = ConfigMgr.research.techs.find(t => t.maxLevel && t.baseCost.gold && !t.baseCost.core), techC = ConfigMgr.research.techs.find(t => t.maxLevel && t.baseCost.core);
  const g0 = rm.research.cost(techG.id).gold, c0 = rm.research.cost(techC.id).core, d0 = Math.min(90, rm.buff('researchCostReduce'));
  put(3, 9502);
  ok(eq.researchDiscount().cost === 10 && eq.researchDiscount().core === 5, 'Lab 3/5: cost -10% (set), cores -5%');
  ok(Math.abs(rm.research.cost(techG.id).gold - g0 * (1 - (d0 + 10) / 100) / (1 - d0 / 100)) <= 1, 'research gold cost -10% (' + g0 + ' -> ' + rm.research.cost(techG.id).gold + ')');
  ok(Math.abs(rm.research.cost(techC.id).core - c0 * 0.95) <= 1, 'Energy Core cost -5% (' + c0 + ' -> ' + rm.research.cost(techC.id).core + ')');
  put(5, 9502); ok(eq.researchDiscount().cost === 15, 'Lab 5/5: -15% (set 10 + 5)');
  hs.undeploy(H[0]); ok(eq.researchDiscount().cost === 0, 'nothing without the hero');
}
cm.active = false;
console.log('SET BONUS TEST PASSED (' + passed + ' checks)');
