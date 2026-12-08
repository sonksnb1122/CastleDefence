// Equipment stats in combat (part 3a), on a real CombatManager: what works where its hero is deployed.
// Usage: node equipment_test.js   (after building the harness, like smoke.js)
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
// The pieces made here have no rarity (Common): its bonus is set to 0 so the checks use the item values
// (the rarity bonus is checked in the harness equip_test).
ConfigMgr.equipment.itemRarity.bonus = Object.assign({}, ConfigMgr.equipment.itemRarity.bonus, { common: 0 });
cm.wave = 1; cm.active = false;
ConfigMgr.waves.wallHitCap = null; ConfigMgr.waves.blessing = null;
function clearField() { for (const e of cm.enemies) { e.alive = false; e.removed = true; } tick(); cm.enemies.length = 0; }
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

// ---------------------------------------------------------------- 1. what works where
{
  wear(H[0], ['crossbow_rapid_weapon', 'crossbow_rapid_ring', 'catapult_siege_gloves', 'crossbow_hunter_armor', 'crossbow_hunter_pendant']);
  ok(Object.keys(eq.placeStats('tower', tw('crossbow').uid)).length === 0, 'nothing before the deploy');
  ok(hs.deploy(H[0], 'tower', tw('crossbow').uid) === null, 'deploy in the crossbow');
  const q = eq.placeStats('tower', tw('crossbow').uid);
  ok(q.attackSpeed === 8 && q.critRate === 4 && q.damageVsElite === 8 && q.towerDamageTaken === -8 && !q.impactDamage, 'crossbow pieces only (' + JSON.stringify(q) + ')');
  ok(eq.wallStat('towerDamageTaken') === -8, 'wall stat from the deployed hero');
  const u = unit('crossbow');
  hs.undeploy(H[0]);
  const base = u.stats().attackSpeed, b = rm.buff('attackSpeed', 'crossbow');
  hs.deploy(H[0], 'tower', tw('crossbow').uid);
  ok(Math.abs(u.stats().attackSpeed - base * (1 + (b + 8) / 100) / (1 + b / 100)) < 1e-6, 'attack speed: (1 + (buff + 8) %)');
  ok(eq.wallStat('towerDamageTaken') === -8 && Math.abs(eq.wallTakenMul('') - 0.92) < 1e-9, 'wall damage taken x0.92');
  // In the catapult: only the catapult piece works.
  hs.undeploy(H[0]);
  wear(H[0], ['crossbow_rapid_ring', 'catapult_siege_weapon']);
  hs.deploy(H[0], 'tower', tw('catapult').uid);
  const c = eq.placeStats('tower', tw('catapult').uid);
  ok(c.splashRadius === 15 && !c.attackSpeed && eq.wallStat('towerDamageTaken') === 0, 'in the catapult: splash radius only');
  const e0 = (() => { hs.undeploy(H[0]); return unit('catapult').stats().explosion; })();
  hs.deploy(H[0], 'tower', tw('catapult').uid);
  ok(unit('catapult').stats().explosion > e0, 'splash radius bigger (' + e0 + ' -> ' + unit('catapult').stats().explosion + ')');
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- 2. damage of a hit
{
  wear(H[0], ['crossbow_hunter_pendant', 'ballista_piercer_ring', 'ballista_piercer_pendant', 'ballista_piercer_weapon', 'ballista_sentinel_pendant']);
  const shot = (q, from) => ({ towerUid: 0, towerId: 'crossbow', level: 1, damage: 100, damageTypes: ['physic'], explosionRange: 0, critRate: 0, critDamage: 200, effects: [], isAoe: false, eq: q, from });
  clearField();
  const n = enemy(600, 300), m = enemy(600, 300, { mutant: true }), bo = enemy(600, 300, { boss: true }), ar = enemy(600, 300, { def: 20 });
  const dmg = (s, e) => cm.computeDamage(s, e).amount;
  ok(dmg(shot({ damageVsElite: 8 }), n) === 100 && dmg(shot({ damageVsElite: 8 }), m) === 108 && dmg(shot({ damageVsElite: 8 }), bo) === 108, 'vs elite: mutants and bosses +8%');
  ok(dmg(shot({ damageVsBoss: 10 }), m) === 100 && dmg(shot({ damageVsBoss: 10 }), bo) === 110, 'vs boss +10%');
  const plain = dmg(shot({}), ar);
  ok(dmg(shot({ damageVsArmored: 12 }), ar) === Math.floor(plain * 1.12 + 1e-6) && dmg(shot({ damageVsArmored: 12 }), n) === 100, 'vs armored (def 20) +12% (' + plain + ')');
  ok(dmg(shot({ armorPen: 10 }), ar) > plain && dmg(shot({ armorPen: 10 }), n) === 100, 'armor penetration: less defense (' + dmg(shot({ armorPen: 10 }), ar) + ' > ' + plain + ')');
  ok(dmg(shot({ damageVsFar: 8 }, { x: 300, y: 300, range: 400 }), n) === 108 && dmg(shot({ damageVsFar: 8 }, { x: 500, y: 300, range: 400 }), n) === 100, 'vs far: outer half of the range');
  let crits = 0; for (let i = 0; i < 400; i++) if (cm.computeDamage(shot({ critRate: 50 }), n).crit) crits++;
  ok(crits > 150 && crits < 250, 'crit rate +50 (' + crits + '/400)');
  // Impact / splash: a catapult explosion.
  clearField();
  const p = enemy(600, 300), o = enemy(630, 300);
  const cat = Object.assign(shot({ impactDamage: 10, splashDamage: 20 }), { towerId: 'catapult', damageTypes: ['physic'], explosionRange: 80, isAoe: true });
  cm.explode(cat, p.x, p.y, p, null);
  ok(p.maxHp - p.hp === 110 && o.maxHp - o.hp === 120, 'impact +10% on the target, splash +20% on the others (' + (p.maxHp - p.hp) + ', ' + (o.maxHp - o.hp) + ')');
  // Ballista: true damage % x (1 + vs %), armor penetration on armored targets.
  clearField();
  const bb = enemy(600, 300, { boss: true, def: 20 });
  const bal = q => ({ towerUid: 0, towerId: 'ballista', level: 1, damage: 0, damageTypes: ['physic'], explosionRange: 0, critRate: 0, critDamage: 0, effects: [], isAoe: false, maxHpPct: { pct: 10, bossPct: 10 }, eq: q });
  const b0 = cm.ballistaDamage(bal(undefined), bb), b1 = cm.ballistaDamage(bal({ damageVsBoss: 10, armorPen: 10 }), bb);
  ok(Math.abs(b1 / b0 - 1.2) < 0.01, 'ballista: +10% boss +10% armor pen on armored (' + b0 + ' -> ' + b1 + ')');
}

// ---------------------------------------------------------------- 3. effects
{
  const { equipEffect } = require(B + 'combat/TowerUnit.js');
  const chain = { kind: 'chain', flat: 100, hitPct: 50, range: 150, firstJumpRange: 200 };
  const c = equipEffect(Object.assign({}, chain), { effectDamage: 12, effectRadius: 10 });
  ok(Math.abs(c.flat - 112) < 1e-9 && Math.abs(c.hitPct - 56) < 1e-9 && Math.abs(c.range - 165) < 1e-9 && Math.abs(c.firstJumpRange - 220) < 1e-9, 'chain: damage +12%, jumps +10% farther');
  const s = equipEffect({ kind: 'status', statusId: 'slow' }, { effectDuration: 15, debuffDuration: 15 });
  ok(Math.abs(s.status.duration - ConfigMgr.statusDef('slow').duration * 1.3) < 1e-9 && ConfigMgr.statusDef('slow').duration === 2.5, 'status: duration +30%, config untouched');
  const b = equipEffect({ kind: 'status', statusId: 'burn' }, { effectDamage: 10 });
  ok(Math.abs(b.status.value - ConfigMgr.statusDef('burn').value * 1.1) < 1e-9, 'burn damage +10%');
  { clearField(); const r = enemy(600, 300); r.def = Object.assign({}, r.def, { statusEffectResistance: { slow: 50 } });
    const keep = Math.random; Math.random = () => 0.45;
    ok(r.resists(ConfigMgr.statusDef('slow')) && !r.resists(ConfigMgr.statusDef('slow'), 15), 'effect resistance 50 -> 42.5 with 15% ignored');
    Math.random = keep;
    wear(H[0], ['crystal_conduit_ring', 'crystal_conduit_armor']); rm.data.towers.push({ uid: 9301, id: 'crystal', level: 1, x: 160, y: 120, targetMode: 'First' });
    main.screen.rebuildTowers(); hs.deploy(H[0], 'tower', 9301);
    const q = eq.placeStats('tower', 9301); ok(q.energyGen === 15 && q.effectCooldown === -8, 'crystal pieces (ignore 15% + 8%)');
    hs.undeploy(H[0]); rm.data.towers = rm.data.towers.filter(t => t.uid !== 9301); main.screen.rebuildTowers(); }
  const same = { kind: 'status', statusId: 'slow' };
  ok(equipEffect(same, {}) === same && !same.status, 'no stat: the effect unchanged');
}

// ---------------------------------------------------------------- 4. tower behaviour: kills, knockback, group hits, acquisition
{
  wear(H[0], ['crossbow_rapid_pendant', 'crossbow_hunter_ring', 'crossbow_rapid_gloves']);
  hs.deploy(H[0], 'tower', tw('crossbow').uid);
  const u = unit('crossbow');
  const a0 = u.stats().attackSpeed;
  u.onKill(); u.onKill(); u.onKill(); u.onKill();
  ok(u.killStacks.length === 3 && Math.abs(u.stats().attackSpeed / a0 - (1 + (rm.buff('attackSpeed', 'crossbow') + 9) / 100) / (1 + rm.buff('attackSpeed', 'crossbow') / 100)) < 1e-6, 'kills: 3 stacks of +3% at most');
  u.update(3.1, null);
  ok(u.killStacks.length === 0 && Math.abs(u.stats().attackSpeed - a0) < 1e-9, 'stacks end after 3 s');
  { const r1 = u.stats().range; hs.undeploy(H[0]); const r0 = u.stats().range, rb = rm.buff('attackRange', 'crossbow'); hs.deploy(H[0], 'tower', tw('crossbow').uid);
    ok(Math.abs(r1 - r0 * (1 + (rb + 12) / 100) / (1 + rb / 100)) < 1e-9, 'acquisition range: max attack range +12%'); }
  // A kill through the combat: the tower that hit gets the stack.
  clearField();
  const k = enemy(600, 300, { hpMul: 1 }); k.hp = 1;
  cm.explode({ towerUid: u.uid, towerId: 'crossbow', level: 1, damage: 100, damageTypes: ['physic'], explosionRange: 0, critRate: 0, critDamage: 200, effects: [], isAoe: false }, k.x, k.y, k, null);
  ok(!k.alive && u.killStacks.length === 1, 'a kill by this tower adds a stack');
  hs.undeploy(H[0]);
  // Knockback: chance per enemy, not bosses.
  clearField();
  const kn = [enemy(600, 300), enemy(610, 300), enemy(620, 300, { boss: true })];
  const s = { towerUid: 0, towerId: 'catapult', level: 1, damage: 1, damageTypes: ['physic'], explosionRange: 80, critRate: 0, critDamage: 200, effects: [], isAoe: true, eq: { knockback: 100, knockbackDistance: 50 } };
  cm.explode(s, 610, 300, kn[1], null);
  ok(kn[0].pushTime > 0 && Math.abs(kn[0].pushVX * kn[0].pushTime - 45) < 1e-6 && kn[2].pushTime === 0, 'knockback 100%: pushed back 30 x 1.5 px, not the boss');
  // Group hits: 3+ enemies cut the wait.
  wear(H[1], ['catapult_control_pendant']);
  hs.deploy(H[1], 'tower', tw('catapult').uid);
  const cu = unit('catapult');
  clearField();
  const g = [enemy(600, 300), enemy(610, 300), enemy(620, 300)];
  cu.cooldown = 1;
  const gs = Object.assign({}, s, { towerUid: cu.uid, eq: eq.placeStats('tower', cu.uid) });
  cm.explode(gs, 610, 300, g[1], null);
  ok(Math.abs(cu.cooldown - (1 - cu.stats().interval * 0.05)) < 1e-9, 'group hit: wait -5% of the interval');
  hs.undeploy(H[1]);
}

// ---------------------------------------------------------------- 5. wall, Halo, production
{
  const max0 = rm.wallMaxHp();
  wear(H[0], ['catapult_siege_armor']);
  hs.deploy(H[0], 'tower', tw('catapult').uid);
  const b = rm.buff('wallHp');
  ok(rm.wallMaxHp() === Math.floor((ConfigMgr.building.wall.hp + rm.buff('wallHpFlat')) * (1 + (b + 15) / 100)), 'wall max HP +15% (' + max0 + ' -> ' + rm.wallMaxHp() + ')');
  hs.undeploy(H[0]);
  wear(H[0], ['catapult_control_armor']);
  hs.deploy(H[0], 'tower', tw('catapult').uid);
  ok(Math.abs(eq.wallTakenMul('') - 0.7) < 1e-9 && eq.wallTakenMul('ranged') === 1, 'touching the wall -30%, ranged hits unchanged');
  hs.undeploy(H[0]);
  ok(rm.wallMaxHp() === max0, 'back without the hero');
  // Halo: shield HP / defense, mending.
  wear(H[1], ['halo_protector_weapon', 'halo_protector_gloves', 'halo_restoration_ring', 'halo_protector_pendant']);
  const h = unit('halo');
  const s0 = cm.shieldPct(h), r0 = h.stats().range;
  hs.deploy(H[1], 'tower', tw('halo').uid);
  const s1 = cm.shieldPct(h);
  ok(Math.abs(s1.hp - s0.hp * 1.15) < 1e-9 && s1.def === s0.def && Math.abs(h.stats().range - r0 * 1.1) < 1e-9, 'Halo: shield HP +15%, radius +10%');
  { const keep = Math.random; Math.random = () => 0.99; ok(cm.waveBarrier() === 3, 'shieldDuration piece: 3 Barrier Block charges at most'); Math.random = () => 0; ok(cm.waveBarrier() === 1, '1 at least'); Math.random = keep;
    cm.startWave(1); ok(cm.barrierCharges >= 1 && cm.barrierCharges <= 3, 'charges at the wave start (' + cm.barrierCharges + ')'); cm.active = false; }
  const max = rm.wallMaxHp();
  rm.data.wallHp = max / 2; cm.active = true;
  h.haloCount = (h.lv.mendEvery || 1) - 1;
  const before = rm.data.wallHp;
  cm.emitHalo(h);
  const healed = rm.data.wallHp - before;
  ok(healed > 0 && Math.abs(healed - (max - before) * (h.lv.mendPct || 0) / 100 * 1.08) < 1e-6, 'mending +8% (' + healed + ')');
  cm.active = false; hs.undeploy(H[1]);
  wear(H[1], ['halo_restoration_pendant', 'halo_restoration_weapon']);
  hs.deploy(H[1], 'tower', tw('halo').uid);
  rm.data.wallHp = max / 2; cm.active = true;
  h.haloCount = (h.lv.mendEvery || 1) - 1;
  const b2 = rm.data.wallHp;
  cm.emitHalo(h);
  ok(Math.abs(rm.data.wallHp - b2 - (max - b2) * (h.lv.mendPct || 0) / 100 * 1.25) < 1e-6, 'mending rate +15% +10%');
  cm.active = false; hs.undeploy(H[1]); rm.data.wallHp = rm.wallMaxHp();
  // Production building.
  rm.data.buildings = rm.data.buildings.filter(x => x.uid !== 9101);
  rm.data.buildings.push({ uid: 9101, id: 'farm', level: 1, x: 0, y: 0 });
  const farm = rm.data.buildings.find(x => x.uid === 9101);
  const p0 = rm.production(farm).food, c0 = rm.buildingUpgradeCost(farm), cap0 = eq.capacity;
  wear(H[0], ['production_builder_gloves', 'production_builder_ring', 'production_builder_weapon', 'production_builder_pendant', 'crossbow_hunter_armor']);
  ok(hs.deploy(H[0], 'building', 9101) === null, 'deploy in the farm');
  const q = eq.placeStats('building', 9101);
  ok(q.productionSpeed === 10 && q.resourceYield === 5 && q.buildSpeed === 8 && !q.towerDamageTaken, 'farm: production pieces only');
  const pb = rm.buff('foodProduction'), lv = ConfigMgr.buildingLevel('farm', 1).production.food + rm.buff('foodProductionFlat');
  ok(rm.production(farm).food === Math.floor(lv * (1 + (pb + 15 + 12) / 100)), 'production +15% (+12% production set 3/5) (' + p0 + ' -> ' + rm.production(farm).food + ')');
  ok(JSON.stringify(rm.buildingUpgradeCost(farm)) === JSON.stringify(c0), 'upgrade cost unchanged (buildSpeed: debuffs later)');
  ok(cap0 === 100 && eq.capacity === 115, 'storage capacity 100 -> 115');
  hs.undeploy(H[0]);
}
console.log('EQUIPMENT TEST PASSED (' + passed + ' checks)');
