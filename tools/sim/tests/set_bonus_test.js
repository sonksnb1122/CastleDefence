// Equipment set bonuses in combat (v211: Equipment_Set_Proposal part 2 + rule H), on a real CombatManager.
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
// Pieces worn by a hero (its other slots emptied); rarity: one for all, or one per piece.
const wear = (hero, ids, rarity = 'legendary') => { for (const s of ConfigMgr.equipment.slots) hs.sixData(hero).equipment[s] = null; ids.forEach((id, i) => { rm.data.items.push({ uid: rm.data.nextItemUid, id, rarity: Array.isArray(rarity) ? rarity[i] : rarity }); ok(eq.equip(hero, rm.data.nextItemUid++) === null, 'equip ' + id); }); };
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
// Wear the first n pieces of a set (rarity: Legendary unless said) and deploy the hero in a tower.
const deploy = (hero, set, n, towerId, rarity = 'legendary') => {
  hs.undeploy(hero);
  wear(hero, ConfigMgr.equipSet(set).items.slice(0, n), rarity);
  ok(hs.deploy(hero, 'tower', tw(towerId).uid) === null, 'deploy ' + set + ' in ' + towerId);
  const u = unit(towerId); u.setState = {}; u.clock = 100; return u;
};
const shotOf = (u, extra = {}) => Object.assign({ towerUid: u.uid, towerId: u.save.id, level: 1, damage: 100, damageTypes: ['physic'], explosionRange: 0, critRate: 0, critDamage: 200, effects: [], isAoe: false, eq: eq.placeStats('tower', u.uid), from: { x: u.cx, y: u.cy, range: u.stats().range } }, extra);
const lost = e => e.maxHp - e.hp;
// Time passes without the towers shooting (only the set bonus timers run).
const quiet = n => { for (let i = 0; i < n; i++) { for (const t of cm.towers) t.cooldown = 99; tick(1 / 30); } };
let keepRandom = Math.random; const forceRandom = v => { Math.random = () => v; }; const restore = () => { Math.random = keepRandom; };
cm.active = true; cm.elapsed = 0;
const E = 'epic', LG = 'legendary';
const St = id => ConfigMgr.statusDef(id);
// Count summoned skills (cm.skills.cast with a scale).
const casts = []; { const orig = cm.skills.cast.bind(cm.skills); cm.skills.cast = (def, x, y, scale) => { if (scale) casts.push({ id: def.id, scale }); return orig(def, x, y, scale); }; }
const immuneAllEnemy = (x = 600, y = 300, o = {}) => { const e = enemy(x, y, o); e.immuneAll = true; return e; };

// ---------------------------------------------------------------- rule H
{
  const L = (...r) => require(B + 'core/services/EquipmentService.js').EquipmentService.setLevels(r);
  const t = (lv, b3, b5, m) => ok(lv.b3 === b3 && lv.b5 === b5, m + ' ' + JSON.stringify(lv));
  t(L(4, 4, 4, 4, 4), 2, 2, '5 Legendary: both Lv 2');
  t(L(3, 3, 3, 3, 3), 2, 1, '5 Epic: 3/5 Lv 2, 5/5 Lv 1');
  t(L(4, 4, 4, 0, 0), 2, 1, '3 Legendary: 3/5 Lv 2, 5/5 Lv 1');
  t(L(2, 2, 2, 2, 2), 1, 1, '5 Rare: Lv 1 / Lv 1');
  t(L(3, 3, 3, 0, 0), 1, 1, '3 Epic: Lv 1');
  t(L(4, 0, 0, 0, 0), 1, 1, '1 Legendary: Lv 1');
  t(L(2, 2, 2, 2, 1), 0, 0, '4 Rare + 1 Uncommon: nothing');
  t(L(1, 1, 1, 1, 1), 0, 0, 'Uncommon: nothing');
  t(L(4, 4, 4), 2, 0, '3 Legendary pieces: 3/5 Lv 2, no 5/5');
  t(L(4, 4), 0, 0, '2 pieces: nothing');
  ok(L(4, 2, 3).low === 2, 'lowest rarity');
  const u = deploy(H[0], 'crossbow_hunter', 3, 'crossbow', 'common');
  ok(u.setTier('crossbow_hunter') === 0, '3 Common pieces: no bonus');
  deploy(H[0], 'crossbow_hunter', 3, 'crossbow', [E, E, E]);
  ok(u.setTier('crossbow_hunter') === 3 && u.setInfo('crossbow_hunter').b3 === 1, '3 Epic: 3/5 Lv 1');
  deploy(H[0], 'crossbow_hunter', 5, 'crossbow');
  ok(u.setTier('crossbow_hunter') === 5 && u.setInfo('crossbow_hunter').b5 === 2, '5 Legendary: 5/5 Lv 2');
  hs.undeploy(H[0]); hs.deploy(H[0], 'tower', tw('catapult').uid);
  ok(unit('catapult').setTier('crossbow_hunter') === 0, 'a crossbow set in a catapult: nothing');
  const { setBonusLines } = require(B + 'views/ForgeWindow.js');
  const sd = ConfigMgr.equipSet('crossbow_hunter');
  const { L: Loc } = require(B + 'core/Loc.js'), lines = setBonusLines(sd, { pieces: 5, b3: 1, b5: 0 }).split('\n');
  ok(lines[0].startsWith('✔ 3/5') && lines[0].includes(Loc('STR_SET_LEVEL', { n: 1 })) && lines[1].startsWith('○ 5/5') && lines[1].includes(Loc('STR_SET_NO_RARITY')), 'bonus lines: level / needs rarity ' + lines);
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- statuses: immuneAll, resistance, stacks
{
  clearField();
  let u = deploy(H[0], 'crossbow_hunter', 3, 'crossbow', [E, E, E]);
  let e = immuneAllEnemy();
  ok(cm.applyStatusFromTower(e, St('hunter_mark'), u.uid) === 'landed' && e.stacksOf('hunter_mark') === 2, "Hunter 3/5 Lv 1: Mark through immuneAll, 2 stacks");
  ok(cm.applyStatusFromTower(e, St('bleed'), u.uid) === 'immune', 'Hunter 3/5: only its Mark');
  e = immuneAllEnemy(); e.def = Object.assign({}, e.def, { statusEffectResistance: { mark: 95 } });
  let land = 0; for (let i = 0; i < 40; i++) { e.statuses.length = 0; if (cm.applyStatusFromTower(e, St('hunter_mark'), u.uid) === 'landed') land++; }
  ok(land < 10, 'Lv 1: still resisted (' + land + ')');
  deploy(H[0], 'crossbow_hunter', 5, 'crossbow', [E, E, E, E, E]);
  land = 0; for (let i = 0; i < 40; i++) { e.statuses.length = 0; if (cm.applyStatusFromTower(e, St('hunter_mark'), u.uid) === 'landed') land++; }
  ok(land === 40 && e.stacksOf('hunter_mark') === 3, 'Lv 2: never resisted, 3 stacks');
  // Rapid Execution 5/5, Arcane Amplifier 3/5, Efficient Conduit 3/5, Crowd Controller 3/5: every status.
  u = deploy(H[0], 'crossbow_rapid', 5, 'crossbow', [E, E, E, E, E]);
  e = immuneAllEnemy();
  ok(cm.applyStatusFromTower(e, St('bleed'), u.uid) === 'landed', 'Rapid 5/5: Bleed through immuneAll');
  u = deploy(H[0], 'crystal_amplifier', 3, 'crystal', [E, E, E]);
  e = immuneAllEnemy();
  ok(cm.applyStatusFromTower(e, St('arcane_mark'), u.uid) === 'landed' && e.stacksOf('arcane_mark') === 2, 'Amplifier 3/5: through immuneAll, 2 stacks');
  u = deploy(H[0], 'crystal_conduit', 3, 'crystal', [E, E, E]);
  e = immuneAllEnemy();
  ok(cm.applyStatusFromTower(e, St('slow'), u.uid) === 'landed', 'Conduit 3/5: through immuneAll');
  u = deploy(H[0], 'catapult_control', 3, 'catapult', [E, E, E]);
  e = immuneAllEnemy();
  ok(cm.applyStatusFromTower(e, St('stun'), u.uid) === 'landed', 'Control 3/5: Stun through immuneAll');
  ok(cm.applyStatusFromTower(e, St('stun'), u.uid) === 'immune', 'the short immunity after a stun still blocks');
  hs.undeploy(H[0]);
  e = immuneAllEnemy();
  ok(cm.applyStatusFromTower(e, St('stun'), u.uid) === 'immune', 'without the set: blocked');
}

// ---------------------------------------------------------------- Precision Hunter 5/5, Rapid Execution
{
  clearField();
  let u = deploy(H[0], 'crossbow_hunter', 5, 'crossbow', [E, E, E, E, E]);
  const full = e => { e.statuses.push({ def: St('hunter_mark'), remaining: 9, value: St('hunter_mark').value, stacks: 5, tick: 0, sourceUid: u.uid }); };
  let e = enemy(600, 300); full(e); e.hp = e.maxHp * 0.08;
  cm.sets.afterHit(shotOf(u), u, e);
  ok(!e.alive, 'Hunter 5/5 Lv 1: full Mark under 10% HP: killed');
  e = enemy(600, 300); full(e); e.hp = e.maxHp * 0.15; cm.sets.afterHit(shotOf(u), u, e);
  ok(e.alive, 'at 15%: alive (Lv 1)');
  e = enemy(600, 300); e.hp = e.maxHp * 0.05; cm.sets.afterHit(shotOf(u), u, e);
  ok(e.alive, 'without full Mark: alive');
  const b = enemy(600, 300, { boss: true }); full(b); const h0 = b.hp; cm.sets.afterHit(shotOf(u), u, b);
  ok(h0 - b.hp === Math.floor(h0 * 0.03), 'boss: -3% current HP, raised by the Mark (' + (h0 - b.hp) + ' / ' + Math.floor(h0 * 0.03) + ')');
  ok(cm.sets.finalIgnore(u, e, 30) === 30, 'crit over 100%: ignores the final reduction');
  deploy(H[0], 'crossbow_hunter', 5, 'crossbow', LG);
  e = enemy(600, 300); full(e); e.hp = e.maxHp * 0.15; cm.sets.afterHit(shotOf(u), u, e);
  ok(!e.alive, 'Lv 2: under 20% killed');
  // Rapid 3/5: every 2nd shot 2 (Lv 2: 4) projectiles.
  u = deploy(H[0], 'crossbow_rapid', 3, 'crossbow', [E, E, E]);
  ok(JSON.stringify([1, 2, 3, 4].map(() => cm.sets.shotsNow(u))) === '[1,2,1,2]', 'Rapid 3/5 Lv 1: 1, 2, 1, 2');
  deploy(H[0], 'crossbow_rapid', 3, 'crossbow', LG);
  ok(JSON.stringify([1, 2].map(() => cm.sets.shotsNow(u))) === '[1,4]', 'Lv 2: 4 on the 2nd');
  clearField();
  const t1 = enemy(u.cx + 80, u.cy), t2 = enemy(u.cx + 90, u.cy + 20), t3 = enemy(u.cx + 100, u.cy - 20);
  let spawned = []; const sp = cm.spawnProjectile.bind(cm); cm.spawnProjectile = (tower, shot, target, ...r) => { spawned.push(target); return sp(tower, shot, target, ...r); };
  u.setState = {}; u.target = t1; u['fire'](cm); u.target = t1; u['fire'](cm);
  cm.spawnProjectile = sp;
  ok(spawned.length === 5 && new Set(spawned.slice(1)).size === 3, 'shots: 1 then 4 at different enemies (' + spawned.length + ')');
  // Rapid 5/5: final reduction ignored on normal enemies.
  u = deploy(H[0], 'crossbow_rapid', 5, 'crossbow', [E, E, E, E, E]);
  ok(cm.sets.finalIgnore(u, enemy(600, 300), 0) === 20 && cm.sets.finalIgnore(u, enemy(600, 300, { boss: true }), 0) === 0, 'Rapid 5/5: 20 points on normal enemies, none on bosses');
  const n = enemy(600, 300); n.finalReduce = 50;
  cm.ctxTowerUid = u.uid; const red = cm.reduceFinal(n, 1000, 'crossbow'); cm.ctxTowerUid = 0;
  ok(red === 700, 'final reduction 50 - 20 = 30 (' + red + ')');
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- crystal sets
{
  clearField();
  let u = deploy(H[0], 'crystal_amplifier', 5, 'crystal', [E, E, E, E, E]);
  const arc = (e, n) => e.statuses.push({ def: St('arcane_mark'), remaining: 9, value: St('arcane_mark').value, stacks: n, tick: 0, sourceUid: u.uid });
  let e = enemy(600, 300); arc(e, 3); let l0 = lost(e); cm.sets.afterHit(shotOf(u), u, e);
  ok(lost(e) - l0 === Math.floor(e.maxHp * 0.06), 'Amplifier 5/5 Lv 1: 2% max HP x 3 stacks');
  const b = enemy(600, 300, { boss: true }); arc(b, 3); l0 = lost(b); cm.sets.afterHit(shotOf(u), u, b);
  ok(lost(b) - l0 === Math.floor(b.maxHp * 0.006), 'boss: 0.2% x 3');
  u = deploy(H[0], 'crystal_conduit', 3, 'crystal', [E, E, E]);
  e = enemy(600, 300); e.hp = e.maxHp * 0.09; cm.sets.afterHit(shotOf(u), u, e);
  ok(!e.alive, 'Conduit 3/5: under 10% killed');
  const bb = enemy(600, 300, { boss: true }); bb.hp = bb.maxHp * 0.05; cm.sets.afterHit(shotOf(u), u, bb);
  ok(bb.alive, 'not a boss');
  u = deploy(H[0], 'crystal_conduit', 5, 'crystal', [E, E, E, E, E]);
  casts.length = 0;
  for (let i = 0; i < 9; i++) cm.sets.onKill(u);
  cm.sets.afterExplode(u, 600, 300); ok(casts.length === 0, '9 kills: nothing yet');
  cm.sets.onKill(u); cm.sets.afterExplode(u, 600, 300);
  ok(casts.length === 1 && casts[0].id === 'lightning_cast' && casts[0].scale.normal === 0.5 && casts[0].scale.boss === 0.3, 'Conduit 5/5: 10 kills -> Lightning Cast at the next impact (50% / 30%)');
  cm.sets.afterExplode(u, 600, 300); ok(casts.length === 1, 'only once');
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- catapult sets
{
  clearField();
  let u = deploy(H[0], 'catapult_siege', 5, 'catapult', 'rare');
  const b = enemy(600, 300, { boss: true }), n = enemy(600, 300);
  ok(Math.abs(cm.sets.heavyBossMul(u, b) - 1.5) < 1e-9 && cm.sets.heavyBossMul(u, n) === 1, 'Siege 3/5 with Rare pieces: Heavy Impact x1.5 on bosses');
  deploy(H[0], 'catapult_siege', 3, 'catapult', LG);
  ok(Math.abs(cm.sets.heavyBossMul(u, b) - 1.8) < 1e-9, 'Legendary pieces: x1.8');
  deploy(H[0], 'catapult_siege', 5, 'catapult', [LG, LG, LG, LG, 'rare']);
  ok(Math.abs(cm.sets.heavyBossMul(u, b) - 1.5) < 1e-9, 'by the lowest rarity (Rare)');
  casts.length = 0;
  for (let i = 0; i < 20; i++) cm.sets.onKill(u);
  cm.sets.afterExplode(u, 600, 300);
  ok(casts.length === 1 && casts[0].id === 'rock_fall', 'Siege 5/5: 20 kills -> Rock Fall');
  // Crowd Controller 5/5: Crater Impact every 30 s (Lv 2: 20 s).
  u = deploy(H[0], 'catapult_control', 5, 'catapult', [E, E, E, E, E]);
  cm.sets.reset(); casts.length = 0;
  for (let i = 0; i < 29; i++) cm.sets.update(1);
  ok(casts.length === 0, 'nothing before 30 s');
  cm.sets.update(1.01); ok(casts.length === 1 && casts[0].id === 'crater_impact', 'Control 5/5 Lv 1: at 30 s');
  deploy(H[0], 'catapult_control', 5, 'catapult', LG);
  cm.sets.reset(); casts.length = 0;
  for (let i = 0; i < 41; i++) cm.sets.update(1);
  ok(casts.length === 2, 'Lv 2: every 20 s (' + casts.length + ')');
  // Scaled skill: damage x0.5 on normal enemies, x0.3 on bosses.
  clearField();
  const ne = enemy(600, 300), be = enemy(620, 300, { boss: true });
  const p0 = [lost(ne), lost(be)];
  const def = ConfigMgr.skillDef('crater_impact');
  cm.skills.cast(def, 0, 0, { normal: 0.5, boss: 0.3 }); for (let i = 0; i < 60; i++) cm.skills.update(1 / 30);
  const full = (e, pct) => Math.floor(e.maxHp * pct / 100 * (e.boss ? (ConfigMgr.skills.bossDamageMul || 0.5) : 1) * (1 + rm.buff('skillDamage') / 100));
  ok(lost(ne) - p0[0] === full(ne, def.effect.damagePct * 0.5) && lost(be) - p0[1] === full(be, def.effect.damagePct * 0.3), 'summoned skill: 50% / 30% damage');
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- ballista sets
{
  clearField();
  let u = deploy(H[0], 'ballista_piercer', 5, 'ballista', [E, E, E, E, E]);
  const b = enemy(600, 380, { boss: true });
  cm.sets.afterBallista(shotOf(u), u, b);
  // 5 Epic pieces: 3/5 at level 2 (-15), 5/5 at level 1.
  ok(b.finalCut === 15 && Math.abs(b.finalCutTime - 6) < 1e-9, 'Piercer 3/5 Lv 2: boss final reduction -15 for 6 s');
  b.finalReduce = 40; ok(b.finalReduceNow === 25, 'final reduction 40 -> 25');
  const pcts = [1, 2, 3, 4, 5, 6].map(() => cm.sets.ballistaPct(u, b));
  ok(JSON.stringify(pcts) === '[0,0,100,0,0,100]', 'Piercer 5/5 Lv 1: every 3rd bolt x2 ' + pcts);
  const other = enemy(600, 300, { boss: true });
  cm.sets.ballistaPct(u, b); cm.sets.ballistaPct(u, other); ok(cm.sets.ballistaPct(u, b) === 0, 'another boss breaks the row');
  deploy(H[0], 'ballista_piercer', 5, 'ballista', LG);
  ok(JSON.stringify([1, 2].map(() => cm.sets.ballistaPct(u, b))) === '[0,100]', 'Lv 2: every 2nd');
  // Long Range Sentinel.
  u = deploy(H[0], 'ballista_sentinel', 3, 'ballista', [E, E, E]);
  ok(cm.sets.summonMul(u) === 0.5, 'Sentinel 3/5 Lv 1: half the summons');
  deploy(H[0], 'ballista_sentinel', 3, 'ballista', LG); ok(cm.sets.summonMul(u) === 0, 'Lv 2: none');
  const mage = enemy(600, 300); cm.ctxTowerUid = u.uid; mage.alive = false; cm.onEnemyKilled(mage); cm.ctxTowerUid = 0;
  ok(mage.summonMul === 0, 'killed by this Ballista: no summon');
  deploy(H[0], 'ballista_sentinel', 5, 'ballista', [E, E, E, E, E]);
  clearField();
  const tgt = enemy(600, 300), near = enemy(660, 300), far = enemy(760, 300), boss = enemy(620, 300, { boss: true });
  const l = [tgt, near, far, boss].map(lost);
  cm.sets.afterBallista(shotOf(u), u, tgt);
  const d = [tgt, near, far, boss].map((e, i) => lost(e) - l[i]);
  ok(d[1] === Math.floor(near.maxHp * 0.2) && d[2] === 0 && d[3] === 0, 'Sentinel 5/5: blast 100 px, -20% max HP on normal enemies ' + d);
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- Halo sets (wall)
{
  clearField();
  // The armor of the sets raises the wall max HP: M() reads it now.
  const h = unit('halo'), M = () => rm.wallMaxHp();
  let u = deploy(H[1], 'halo_restoration', 3, 'halo', [E, E, E]);
  rm.data.wallHp = M() * 0.5; ok(cm.sets.mendMul(u) === 1, 'Restoration 3/5: wall at 50%: x1');
  rm.data.wallHp = M() * 0.3; ok(cm.sets.mendMul(u) === 2, 'under 40%: x2');
  deploy(H[1], 'halo_restoration', 3, 'halo', LG); ok(cm.sets.mendMul(u) === 3, 'Lv 2: x3');
  deploy(H[1], 'halo_restoration', 5, 'halo', [E, E, E, E, E]);
  cm.sets.reset(); cm.shieldRaised.clear(); cm.shields.length = 0;
  rm.data.wallHp = M() * 0.25; cm.sets.afterWallHit(); ok(rm.data.wallHp === M() * 0.25, 'at 25%: nothing');
  rm.data.wallHp = M() * 0.15; cm.sets.afterWallHit();
  ok(Math.abs(rm.data.wallHp - (M() * 0.15 + Math.floor(M() * 0.35))) <= 1, 'Restoration 5/5: under 20% -> +35% at once');
  ok(cm.shields.some(s => s.t === h && s.hp === s.max), 'the shield rises again with full HP');
  rm.data.wallHp = M() * 0.1; cm.sets.afterWallHit(); ok(rm.data.wallHp === M() * 0.1, 'once per wave');
  // Celestial Protector 3/5: 5 heals of 10%, 10 s apart.
  u = deploy(H[1], 'halo_protector', 3, 'halo', [E, E, E]);
  cm.sets.reset(); rm.data.wallHp = Math.floor(M() * 0.1);
  const w0 = rm.data.wallHp, step = Math.floor(M() * 0.1);
  cm.sets.afterWallHit(); ok(rm.data.wallHp === w0 + step, 'Protector 3/5: under 20% -> +10% at once');
  for (let i = 0; i < 20; i++) cm.sets.update(1);
  ok(rm.data.wallHp === w0 + step * 3, 'then every 10 s (3 heals after 20 s)');
  for (let i = 0; i < 25; i++) cm.sets.update(1);
  ok(rm.data.wallHp === w0 + step * 5, '5 heals in all');
  // Celestial Protector 5/5: Empowering Halo x2, Air Burst while the shield is broken.
  u = deploy(H[1], 'halo_protector', 5, 'halo', [E, E, E, E, E]);
  ok(cm.sets.haloMul(u) === 2, 'Protector 5/5 Lv 1: Empowering Halo x2');
  cm.sets.reset(); casts.length = 0; cm.shields.length = 0; cm.shieldRaised.clear();
  for (let i = 0; i < 40; i++) cm.sets.update(1); ok(casts.length === 0, 'shield never raised: no Air Burst');
  cm.shieldRaised.add(u);
  for (let i = 0; i < 31; i++) cm.sets.update(1); ok(casts.length === 1 && casts[0].id === 'air_burst', 'broken shield: Air Burst after 30 s');
  cm.refreshHaloShield(u); for (let i = 0; i < 40; i++) cm.sets.update(1); ok(casts.length === 1, 'shield up again: no more');
  rm.data.research.r_halo_aura = 1; rm.buffs.invalidate(); cm.assignHalos();
  const buffed = cm.towers.find(t => t.halo.from === u.uid);
  const a = ConfigMgr.tower.towers.find(t => t.id === 'halo').aura || {};
  if (buffed) ok(buffed.halo.damagePct > 0, 'Empowering Halo active: ' + buffed.halo.damagePct);
  delete rm.data.research.r_halo_aura; rm.buffs.invalidate();
  hs.undeploy(H[1]); rm.data.wallHp = M();
}

// ---------------------------------------------------------------- production_builder
{
  rm.data.state = 'Preparation';
  rm.data.buildings = rm.data.buildings.filter(b => b.uid !== 9501 && b.uid !== 9502 && b.uid !== 9503);
  rm.data.buildings.push({ uid: 9501, id: 'farm', level: 1, x: 0, y: 0 }, { uid: 9502, id: 'research', level: 1, x: 0, y: 0 }, { uid: 9503, id: 'farm', level: 1, x: 0, y: 0 });
  const farm = rm.data.buildings.find(b => b.uid === 9501);
  const put = (hero, n, uid, rarity) => { hs.undeploy(hero); wear(hero, ConfigMgr.equipSet('production_builder').items.slice(0, n), rarity); ok(hs.deploy(hero, 'building', uid) === null, 'deploy builder'); };
  const lvFood = ConfigMgr.buildingLevel('farm', 1).production.food + rm.buff('foodProductionFlat'), pb = rm.buff('foodProduction');
  put(H[0], 3, 9501, 'common');
  const mul = eq.buildingProdMul(9501);
  ok(rm.production(farm).food === Math.floor(lvFood * (1 + pb / 100) * mul), 'Common pieces: no set bonus');
  put(H[0], 3, 9501, [E, E, E]);
  ok(rm.production(farm).food === Math.floor(lvFood * (1 + (pb + 20) / 100) * eq.buildingProdMul(9501)), 'Builder 3/5 with Epic pieces: production +20%');
  put(H[1], 3, 9502, [E, E, LG]);
  ok(eq.researchDiscount().endless === (eq.placeStats('building', 9502).endlessCut || 0) + 12, 'Research Lab: endless research -12% (lowest: Epic) + the pieces');
  put(H[0], 5, 9501, [E, E, E, E, E]); put(H[1], 5, 9503, [E, E, E, E, E]);
  const before = { core: rm.get('core'), crystal: rm.get('crystal'), soul: rm.get('soul') };
  rm.data.state = 'Combat'; const got = rm.completeWave(rm.data.lastRewardedWave + 1);
  ok(got.core >= 10 && got.crystal >= 5 && got.soul >= 2 && rm.builderBonus.core === 10, 'Builder 5/5: +10 cores, +5 crystals, +2 souls');
  ok(rm.get('crystal') - before.crystal === got.crystal && got.crystal === 5, 'once for two buildings (' + got.crystal + ')');
  rm.data.state = 'Preparation';
  hs.undeploy(H[0]); hs.undeploy(H[1]);
}
console.log('SET BONUS TEST PASSED (' + passed + ' checks)');
