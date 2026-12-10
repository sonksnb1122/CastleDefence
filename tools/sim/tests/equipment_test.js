// Equipment item stats (v205, Equipment_Set_Proposal; one value per rarity), on a real CombatManager: what works
// where its hero is deployed, and every stat in combat / in the castle.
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
// Pieces of a rarity (default Common) worn by a hero (its other slots emptied).
const wear = (hero, ids, rarity = 'common') => { for (const s of ConfigMgr.equipment.slots) hs.sixData(hero).equipment[s] = null; for (const id of ids) { rm.data.items.push({ uid: rm.data.nextItemUid, id, rarity }); ok(eq.equip(hero, rm.data.nextItemUid++) === null, 'equip ' + id); } };
rm.data.research = { r_halo: 1, r_halo_block: 1, r_halo_mend: 1 }; rm.buffs.invalidate();
rm.add({ gold: 1e7, material: 1e7, food: 1e7 });
rm.data.towers = [];
for (const [id, x, y] of [['crossbow', 300, 320], ['catapult', 300, 180], ['halo', 160, 250]]) ok(rm.buildTower(id, x, y) === null || rm.data.towers.some(t => t.id === id), 'build ' + id);
const tw = id => rm.data.towers.find(t => t.id === id);
main.screen.rebuildTowers();
const unit = id => cm.towers.find(u => u.save.id === id);

rm.data.towers.push({ uid: 9401, id: 'crystal', level: 1, x: 160, y: 120, targetMode: 'First' }, { uid: 9402, id: 'ballista', level: 1, x: 160, y: 380, targetMode: 'First' });
main.screen.rebuildTowers();
const lost = e => e.maxHp - e.hp;
const shotOf = (u, extra = {}) => Object.assign({ towerUid: u.uid, towerId: u.save.id, level: 1, damage: 100, damageTypes: ['physic'], explosionRange: 0, critRate: 0, critDamage: 200, effects: [], isAoe: false, eq: eq.placeStats('tower', u.uid) }, extra);
const near = (a, b, m) => { ok(Math.abs(a - b) < 1e-6, m + ' (' + a + ' vs ' + b + ')'); };
const { equipEffect } = require(B + 'combat/TowerUnit.js');
const R5 = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
const one = (hero, id, towerId, rarity = 'common') => { hs.undeploy(hero); wear(hero, [id], rarity); ok(hs.deploy(hero, 'tower', tw(towerId).uid) === null, 'deploy ' + id); return eq.placeStats('tower', tw(towerId).uid); };

// ---------------------------------------------------------------- 1. rule G: one value per rarity, texts, what works where
{
  const vals = R5.map(r => eq.itemStats({ id: 'crossbow_hunter_gloves', rarity: r })[0].value);
  ok(JSON.stringify(vals) === '[5,10,15,20,30]', 'crit chance by rarity ' + vals);
  ok(eq.itemText({ id: 'crossbow_hunter_gloves', rarity: 'epic' }) === 'Crit chance +20%.', 'text of an Epic piece: ' + eq.itemText({ id: 'crossbow_hunter_gloves', rarity: 'epic' }));
  ok(eq.itemText({ id: 'crossbow_rapid_armor', rarity: 'legendary' }) === 'Wall damage taken from ranged enemies -12%.', 'negative value shown without its sign twice');
  ok(eq.itemRangeText('crossbow_rapid_pendant') === 'Hemorrhage from enemies killed by this tower: radius +20% -> +70%, damage x1.1 -> x1.4.', 'Forge text: ranges (' + eq.itemRangeText('crossbow_rapid_pendant') + ')');
  ok(eq.itemRangeText('catapult_control_weapon') === 'Knockback: 10% -> 35% chance to push the enemies of the right half of the explosion 50 px -> 100 px (not bosses).', 'ranges with units (' + eq.itemRangeText('catapult_control_weapon') + ')');
  ok(eq.itemRangeText('halo_protector_pendant') === 'The shield rises 1 more time after it breaks (at the next pulse).', 'one value: no range');
  ok(eq.itemText({ id: 'crossbow_hunter_gloves' }) === 'Crit chance +5%.', 'old piece without rarity: Common');
  for (const it of ConfigMgr.equipment.items) {
    ok(it.stats.every(s => Array.isArray(s.values) && s.values.length === 5), it.id + ': 5 values per stat');
    ok(!/\{\d\}/.test(eq.itemText({ id: it.id, rarity: 'rare' })) && (it.description.match(/\{\d\}/g) || []).length === it.stats.filter(s => s.key !== 'firstResist').length, it.id + ': every value in its text');
  }
  // Only the pieces that suit the place work; multipliers multiply.
  hs.undeploy(H[0]);
  wear(H[0], ['crossbow_rapid_weapon', 'crossbow_rapid_ring', 'catapult_siege_gloves', 'crossbow_hunter_armor', 'crossbow_hunter_pendant']);
  ok(Object.keys(eq.placeStats('tower', tw('crossbow').uid)).length === 0, 'nothing before the deploy');
  hs.deploy(H[0], 'tower', tw('crossbow').uid);
  const q = eq.placeStats('tower', tw('crossbow').uid);
  ok(q.pierceTargets === 1 && q.pierceHpMul === 1.5 && q.focusMul === 1.5 && q.towerHp === 1 && q.centerHpPct === undefined, 'crossbow pieces only ' + JSON.stringify(q));
  ok(eq.wallStat('towerHp') === 1, 'wall stat from the deployed hero');
  hs.undeploy(H[0]);
  wear(H[1], ['halo_restoration_pendant', 'halo_protector_gloves'], 'legendary');
  hs.deploy(H[1], 'tower', tw('halo').uid);
  near(eq.placeStats('tower', tw('halo').uid).healMul, 1.3 * 1.3, 'two healMul pieces multiply');
  hs.undeploy(H[1]);
}

// ---------------------------------------------------------------- 2. attack speed: a separate multiplier (rule A)
{
  const u = unit('crossbow');
  hs.undeploy(H[0]);
  const base = u.stats().attackSpeed;
  one(H[0], 'crossbow_rapid_gloves', 'crossbow', 'legendary');
  near(u.stats().attackSpeed, base * 1.4, 'crossbow attack speed x1.4');
  const bal = unit('ballista'); hs.undeploy(H[0]); const b0 = bal.stats().attackSpeed;
  one(H[0], 'ballista_sentinel_gloves', 'ballista', 'rare');
  near(bal.stats().attackSpeed, b0 * 1.2, 'ballista attack speed x1.2');
  const h = unit('halo'); hs.undeploy(H[0]); const h0 = h.stats().attackSpeed;
  one(H[0], 'halo_restoration_weapon', 'halo', 'legendary');
  near(h.stats().attackSpeed, h0 * 1.5, 'Halo pulse speed x1.5');
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- 3. special effects of the tower (equipEffect)
{
  const E = id => JSON.parse(JSON.stringify(ConfigMgr.effects.towerEffects.find(x => x.id === id)));
  const pb = Object.assign(E('piercing_bolt'), { hpPct: 2, maxTargets: 4 });
  const p2 = equipEffect(pb, { pierceTargets: 3, pierceHpMul: 2.1 });
  ok(p2.maxTargets === 7 && Math.abs(p2.hpPct - 4.2) < 1e-9, 'Piercing Bolt: +3 targets, max HP x2.1');
  const cl = Object.assign(E('chain_lightning'), { flat: 100, hitPct: 50, hpPct: 1 });
  const c2 = equipEffect(cl, { chainBounces: 4, chainRange: 20, chainDamage: 50, effectDamageMul: 1.5 });
  ok(c2.maxTargets === 9 && Math.abs(c2.range - 180) < 1e-9 && Math.abs(c2.firstJumpRange - 240) < 1e-9 && Math.abs(c2.flat - 225) < 1e-9 && Math.abs(c2.hpPct - 2.25) < 1e-9, 'Chain Lightning: +4 jumps, range +20%, damage +50% x1.5 (' + [c2.maxTargets, c2.range, c2.flat, c2.hpPct] + ')');
  const hi = Object.assign(E('heavy_impact'), { value: 1.8, hpHitsPerEnemy: 7 });
  const h2 = equipEffect(hi, { heavyMul: 1.6, heavyHits: 4 });
  ok(Math.abs(h2.value - 2.88) < 1e-9 && h2.hpHitsPerEnemy === 11, 'Heavy Impact: max HP x1.6, +4 hits');
  const hm = equipEffect(E('hunters_mark'), { markPower: 30 });
  near(hm.status.value, ConfigMgr.statusDef('hunter_mark').value * 1.3, "Hunter's Mark +30% per stack");
  const av = equipEffect(E('arcane_vulnerability'), { arcaneStacks: 3 });
  ok(av.status.maxStacks === ConfigMgr.statusDef('arcane_mark').maxStacks + 3, 'Arcane Vulnerability +3 max stacks');
  const fe = equipEffect(E('frost_explosion'), { slowPower: 50 });
  near(fe.status.value, ConfigMgr.statusDef('slow').value * 1.5, 'Frost Explosion slow +50%');
  const sw = equipEffect(E('shockwave'), { stunTime: 0.7 });
  near(sw.status.duration, ConfigMgr.statusDef('stun').duration + 0.7, 'Shockwave stun +0.7 s');
  ok(ConfigMgr.statusDef('stun').duration === 0.3 && pb !== null, 'the config is not changed');
}

// ---------------------------------------------------------------- 4. hits: crit, Focus Takedown, DEF ignore, resistance, explosion
{
  clearField();
  const u = unit('crossbow'); one(H[0], 'crossbow_hunter_gloves', 'crossbow', 'legendary');
  const n = enemy(600, 300);
  let crits = 0; for (let i = 0; i < 400; i++) if (cm.computeDamage(shotOf(u, { critRate: 0 }), n).crit) crits++;
  ok(crits > 90 && crits < 150, 'crit chance +30 (' + crits + '/400)');
  // Focus Takedown (p_open_season) x3.
  const hp0 = cm.hasPassive; cm.hasPassive = id => id === 'p_open_season';
  n.statuses.push({ def: ConfigMgr.statusDef('hunter_mark'), remaining: 9, value: 50, stacks: 2, tick: 0, sourceUid: u.uid });
  const f1 = cm.effects.markHpParts(shotOf(u, { eq: {} }), n).find(p => p.key === 'focus_takedown').amount;
  const f3 = cm.effects.markHpParts(shotOf(u, { eq: { focusMul: 3 } }), n).find(p => p.key === 'focus_takedown').amount;
  near(f3, f1 * 3, 'Focus Takedown x3');
  cm.hasPassive = hp0; hs.undeploy(H[0]);
  // Empowering Halo + haloDefIgnore: the buffed towers ignore DEF.
  rm.data.research.r_halo_aura = 1; rm.buffs.invalidate();
  const ar = enemy(600, 300, { def: 30 });
  cm.assignHalos(); const plain = cm.computeDamage(shotOf(u, { eq: {} }), ar).amount;
  one(H[1], 'halo_protector_ring', 'halo', 'legendary'); cm.assignHalos();
  const buffed = cm.towers.filter(t => t.halo.from === tw('halo').uid);
  ok(buffed.length > 0 && buffed.every(t => t.halo.defIgnore === 30), 'Empowering Halo: buffed towers ignore 30 DEF (' + buffed.length + ')');
  ok(u.halo.from && cm.computeDamage(shotOf(u, { eq: {} }), ar).amount > plain, 'the crossbow is buffed: less defense on its hit');
  hs.undeploy(H[1]); cm.assignHalos(); delete rm.data.research.r_halo_aura; rm.buffs.invalidate();
  // Resistance: slowPower (slow) and firstResist (stun, Armor Break) cannot be resisted.
  const res = enemy(600, 300);
  res.def = Object.assign({}, res.def, { statusEffectResistance: { slow: 95, stun: 95, armorBreak: 95 } });
  const cry = unit('crystal'), cat = unit('catapult');
  const tries = (uid, st) => { let n2 = 0; for (let i = 0; i < 40; i++) { res.statuses.length = 0; res.immune = {}; if (cm.applyStatusFromTower(res, ConfigMgr.statusDef(st), uid) === 'landed') n2++; } return n2; };
  hs.undeploy(H[0]); ok(tries(cry.uid, 'slow') < 10 && tries(cat.uid, 'stun') < 10, 'resisted without the pieces');
  one(H[0], 'crystal_amplifier_pendant', 'crystal'); ok(tries(cry.uid, 'slow') === 40, 'slowPower: the slow ignores the resistance');
  one(H[0], 'catapult_control_ring', 'catapult'); ok(tries(cat.uid, 'stun') === 40 && tries(cat.uid, 'armor_break') === 40, 'firstResist: Stun and Armor Break cannot be resisted');
  res.immuneAll = true; ok(tries(cat.uid, 'stun') === 0, 'immuneAll still blocks'); res.immuneAll = false;
  // Catapult explosion: center max HP, stun-immune max HP, knockback of the right half.
  clearField();
  hs.undeploy(H[0]); wear(H[0], ['catapult_siege_gloves', 'catapult_control_pendant', 'catapult_control_weapon'], 'legendary');
  hs.deploy(H[0], 'tower', tw('catapult').uid);
  const cq = eq.placeStats('tower', tw('catapult').uid);
  ok(cq.centerHpPct === 3 && cq.stunImmuneHpPct === 5 && cq.knockback === 35 && cq.knockbackPx === 100, 'catapult pieces ' + JSON.stringify(cq));
  const c0 = enemy(600, 300), c1 = enemy(680, 300), c2 = enemy(530, 300), im = enemy(600, 340);
  im.immune = { stun: 5 };
  Math.random = () => 0.1;
  const before = [c0, c1, c2, im].map(lost);
  cm.explode(shotOf(cat, { towerId: 'catapult', damage: 1, explosionRange: 100, isAoe: true }), 600, 300, c0, null);
  const got = [c0, c1, c2, im].map((e, i) => lost(e) - before[i]);
  ok(got[0] >= Math.floor(c0.maxHp * 0.03) && got[1] < c1.maxHp * 0.03 && got[3] >= Math.floor(im.maxHp * 0.08), 'center +3% max HP, stun-immune +5% (' + got + ')');
  ok(c1.pushTime > 0 && Math.abs(c1.pushVX * c1.pushTime - 100) < 1e-6 && !(c2.pushTime > 0), 'knockback 100 px: right half only (' + [c1.pushTime, c2.pushTime] + ')');
  Math.random = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- 5. Ballista: boss share, shield cut, Armor Break, bolt path, reload
{
  clearField();
  const u = unit('ballista');
  one(H[0], 'ballista_piercer_weapon', 'ballista', 'legendary');
  const shot = u['makeShot']();
  ok(shot.maxHpPct.bossPct === 9, 'boss share 6% -> 9% (' + shot.maxHpPct.bossPct + ')');
  hs.undeploy(H[0]); wear(H[0], ['ballista_piercer_ring', 'ballista_piercer_pendant'], 'legendary'); hs.deploy(H[0], 'tower', tw('ballista').uid);
  const boss = enemy(600, 380, { boss: true, def: 40 });
  boss.shieldHp = 1000; boss.shieldMax = 1000;
  cm.effects.bossEquip(eq.placeStats('tower', u.uid), boss, u.uid);
  ok(boss.shieldHp === 500, 'shield -50% (' + boss.shieldHp + ')');
  const br = boss.statuses.find(s => s.def.type === 'armorBreak');
  ok(br && br.value === 30 && Math.abs(br.remaining - 6) < 1e-9, 'Armor Break -30 DEF for 6 s');
  boss.shieldHp = 0; cm.effects.bossEquip(eq.placeStats('tower', u.uid), boss, u.uid);
  ok(boss.shieldCutNext === 50, 'no shield: the next one');
  boss.raiseShield(800, 5, null, null);
  ok(boss.shieldHp === 400 && boss.shieldCutNext === 0, 'next shield -50% (' + boss.shieldHp + ')');
  // Bolt path: the enemies between the tower and the target.
  clearField();
  hs.undeploy(H[0]); wear(H[0], ['ballista_sentinel_weapon', 'ballista_sentinel_pendant', 'ballista_sentinel_ring'], 'legendary'); hs.deploy(H[0], 'tower', tw('ballista').uid);
  const t = enemy(700, u.cy, { mutant: true }), p1 = enemy(400, u.cy), p2 = enemy(500, u.cy), p3 = enemy(550, u.cy), p4 = enemy(600, u.cy), behind = enemy(800, u.cy);
  const bs = Object.assign(shotOf(u), { maxHpPct: { pct: 1, bossPct: 1 } });
  const l0 = [p1, p2, p3, p4, behind].map(lost);
  cm.explode(bs, t.x, t.y, t, null);
  const hits = [p1, p2, p3, p4, behind].map((e, i) => lost(e) - l0[i] > 0);
  ok(JSON.stringify(hits) === '[true,true,true,false,false]', 'bolt hits the 3 first enemies on its way (' + hits + ')');
  ok([p1, p2, p3, p4].every(e => e.resistCut === 67 && e.resistCutTime === Infinity) && behind.resistCutTime === 0, 'status resistance -67% for good on the way');
  for (let i = 0; i < 300; i++) p1.update(1 / 30, cm); ok(p1.resistCutTime === Infinity, 'still cut 10 s later');
  // Kill reload: 30%.
  u.cooldown = 5; Math.random = () => 0.2; u.onKill(); ok(u.cooldown === 0, 'kill: reload at once'); u.cooldown = 5; Math.random = () => 0.5; u.onKill(); ok(u.cooldown === 5, 'no reload at 50 > 30');
  Math.random = (() => { let s = 9; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
  hs.undeploy(H[0]);
}

// ---------------------------------------------------------------- 6. kills: Hemorrhage and Rupture of the killing tower
{
  clearField();
  const hp0 = cm.hasPassive; cm.hasPassive = id => id === 'p_hemorrhage' || id === 'p_arcane_rupture';
  const P = id => require(B + 'combat/EffectScaling.js').passiveParams(id);
  const dead = enemy(600, 300), mid = enemy(600 + (P('p_hemorrhage').range || 150) * 1.5, 300);
  dead.deathStatuses = [{ def: ConfigMgr.statusDef('bleed'), stacks: 2 }];
  let m0 = lost(mid); cm.onKillPassives(dead, null); ok(lost(mid) === m0, 'Hemorrhage: out of its radius');
  m0 = lost(mid); cm.onKillPassives(dead, { hemoRadius: 70, hemoMul: 1.4 });
  near(lost(mid) - m0, Math.max(1, Math.floor(mid.maxHp * (P('p_hemorrhage').pctPerStack || 7) * 2 * 1.4 / 100 * cm.percentHpMul(mid))), 'Hemorrhage: radius +70% reaches it, damage x1.4');
  const close = enemy(620, 300);
  dead.deathStatuses = [{ def: ConfigMgr.statusDef('arcane_mark'), stacks: 2 }];
  m0 = lost(close); cm.onKillPassives(dead, null); const r1 = lost(close) - m0;
  m0 = lost(close); cm.onKillPassives(dead, { effectDamageMul: 1.5 }); const r2 = lost(close) - m0;
  ok(r1 > 0 && Math.abs(r2 - r1 * 1.5) <= 1, 'Rupture x1.5 (' + r1 + ' -> ' + r2 + ')');
  cm.hasPassive = hp0;
}

// ---------------------------------------------------------------- 7. Halo: shield, mending, shield rebuild, wave mending
{
  const h = unit('halo');
  hs.undeploy(H[1]); const s0 = cm.shieldPct(h);
  wear(H[1], ['halo_protector_weapon', 'halo_protector_pendant', 'halo_restoration_gloves', 'halo_restoration_ring'], 'epic');
  hs.deploy(H[1], 'tower', tw('halo').uid);
  near(cm.shieldPct(h).hp, s0.hp * 1.4, 'shield HP +40%');
  const max = rm.wallMaxHp(); cm.active = true;
  const every = Math.max(1, (h.lv.mendEvery || 0) - 4);
  rm.data.wallHp = max / 2; h.haloCount = every - 1;
  const b = rm.data.wallHp; cm.emitHalo(h);
  ok(rm.data.wallHp > b, 'mending after ' + every + ' activations (mendEvery ' + h.lv.mendEvery + ' - 4)');
  hs.undeploy(H[1]); wear(H[1], ['halo_protector_gloves'], 'legendary'); hs.deploy(H[1], 'tower', tw('halo').uid);
  rm.data.wallHp = max / 2; h.haloCount = (h.lv.mendEvery || 1) - 1;
  const b2 = rm.data.wallHp; cm.emitHalo(h);
  near(rm.data.wallHp - b2, (max - b2) * (h.lv.mendPct || 0) / 100 * 1.3, 'mending x1.3');
  // Shield rebuild: once per wave.
  hs.undeploy(H[1]); wear(H[1], ['halo_protector_pendant']); hs.deploy(H[1], 'tower', tw('halo').uid);
  cm.startWave(1);
  cm.shieldRaised.add(h); cm.rebuildShield(h); ok(!cm.shieldRaised.has(h), 'broken shield: rises again at the next pulse');
  cm.shieldRaised.add(h); cm.rebuildShield(h); ok(cm.shieldRaised.has(h), 'only once per wave');
  cm.active = false; cm.enemies.length = 0; cm.queue = [];
  // Timed mending: Legendary 12% of the wall max HP every 40 s of a wave.
  hs.undeploy(H[1]); wear(H[1], ['halo_restoration_ring'], 'legendary'); hs.deploy(H[1], 'tower', tw('halo').uid);
  const m = rm.wallMaxHp(); rm.data.wallHp = m / 2; cm.mendTimers.clear();
  cm.updateTimedMend(39.9); near(rm.data.wallHp, m / 2, 'nothing before 40 s');
  cm.updateTimedMend(0.2); near(rm.data.wallHp, m / 2 + m * 0.12, 'at 40 s: +12% of the wall max HP');
  cm.updateTimedMend(40); near(rm.data.wallHp, m / 2 + m * 0.24, 'again 40 s later');
  rm.data.wallHp = m - 1; cm.updateTimedMend(40); near(rm.data.wallHp, m, 'never above the max');
  hs.undeploy(H[1]); wear(H[1], ['halo_restoration_ring']); hs.deploy(H[1], 'tower', tw('halo').uid);
  ok(eq.placeStats('tower', tw('halo').uid).timedMend === 3 && eq.placeStats('tower', tw('halo').uid).timedMendEvery === 60, 'Common: 3% every 60 s');
  hs.undeploy(H[1]); rm.data.wallHp = rm.wallMaxHp();
}

// ---------------------------------------------------------------- 8. wall
{
  const max0 = rm.wallMaxHp();
  one(H[0], 'halo_protector_armor', 'halo', 'legendary');
  const b = rm.buff('wallHp');
  ok(rm.wallMaxHp() === Math.floor((ConfigMgr.building.wall.hp + rm.buff('wallHpFlat')) * (1 + (b + 12) / 100)), 'wall max HP +12% (' + max0 + ' -> ' + rm.wallMaxHp() + ')');
  one(H[0], 'catapult_control_armor', 'catapult', 'legendary');
  near(eq.wallTakenMul('melee'), 0.85, 'melee -15%'); near(eq.wallTakenMul('ranged'), 1, 'ranged unchanged');
  one(H[0], 'crystal_conduit_armor', 'crystal', 'epic');
  near(eq.wallTakenMul('ranged'), 0.91, 'ranged -9%'); near(eq.wallTakenMul('bossRanged'), 0.91, 'boss ranged -9%'); near(eq.wallTakenMul('melee'), 1, 'melee unchanged');
  hs.undeploy(H[0]); ok(rm.wallMaxHp() === max0, 'back without the hero');
}

// ---------------------------------------------------------------- 9. castle buildings (production set)
{
  rm.data.buildings = rm.data.buildings.filter(x => x.uid !== 9101 && x.uid !== 9102);
  rm.data.buildings.push({ uid: 9101, id: 'farm', level: 1, x: 0, y: 0 }, { uid: 9102, id: 'research', level: 1, x: 0, y: 0 });
  const farm = rm.data.buildings.find(x => x.uid === 9101), base = rm.data.buildings.find(x => x.id === 'base');
  const p0 = rm.production(farm).food, g0 = rm.production(base).gold;
  hs.undeploy(H[0]);
  wear(H[0], ['production_builder_gloves', 'production_builder_ring', 'production_builder_weapon', 'production_builder_pendant', 'crossbow_hunter_armor']);
  ok(hs.deploy(H[0], 'building', 9101) === null, 'deploy in the farm');
  const q = eq.placeStats('building', 9101);
  near(q.prodMul, 1.5 * 1.5 * 2 * 1.5, 'farm: the 4 production multipliers multiply');
  ok(q.towerHp === undefined, 'farm: production pieces only');
  const lv = ConfigMgr.buildingLevel('farm', 1).production.food + rm.buff('foodProductionFlat'), pb = rm.buff('foodProduction');
  // 4 Common pieces of the set: no set bonus (rule H needs rarity).
  ok(rm.production(farm).food === Math.floor(lv * (1 + pb / 100) * 6.75), 'production x6.75, no set bonus with Common pieces (' + p0 + ' -> ' + rm.production(farm).food + ')');
  // Base: no production multiplier; crafting cost and Soul Fragments.
  hs.undeploy(H[0]); wear(H[0], ['production_builder_weapon', 'production_builder_pendant'], 'legendary');
  ok(base && hs.deploy(H[0], 'building', base.uid) === null, 'deploy in the Base');
  ok(rm.production(base).gold === g0, 'Base production unchanged');
  const cost = ConfigMgr.equipItem('crossbow_hunter_weapon').cost, c = eq.itemCost('crossbow_hunter_weapon');
  ok(Object.keys(cost).every(k => c[k] === Math.ceil(cost[k] * 0.75 - 1e-9)), 'crafting cost -25% ' + JSON.stringify(c));
  ok(eq.costParts('crossbow_hunter_weapon').every(p => p.need === c[p.key]), 'the Forge asks the cut cost');
  const soul0 = rm.get('soul'); rm.data.state = 'Combat';
  Math.random = () => 0.5; const w = rm.data.lastRewardedWave; const got = rm.completeWave(w + 1);
  ok(got.soul === 1 && rm.get('soul') === soul0 + 1, 'Base: 70% chance of a Soul Fragment (rolled 50)');
  Math.random = () => 0.8; rm.data.state = 'Combat'; const got2 = rm.completeWave(w + 2); ok(!got2.soul, 'no fragment at 80 > 70');
  rm.data.state = 'Preparation';
  // Research Lab: endless research cheaper, finite research unchanged.
  const RS = require(B + 'core/services/ResearchService.js').ResearchService;
  const endless = ConfigMgr.research.techs.find(t => RS.isEndless(t)), fin = ConfigMgr.research.techs.find(t => !RS.isEndless(t));
  hs.undeploy(H[0]);
  const e0 = rm.research.cost(endless.id), f0 = rm.research.cost(fin.id);
  wear(H[0], ['production_builder_gloves', 'production_builder_ring'], 'legendary');
  ok(hs.deploy(H[0], 'building', 9102) === null, 'deploy in the Research Lab');
  ok(eq.researchDiscount().endless === 17, 'endless research -10% -7%');
  const e1 = rm.research.cost(endless.id);
  ok(Object.keys(e0).every(k => e1[k] <= e0[k]) && Object.keys(e0).some(k => e1[k] < e0[k]), 'endless research cost cut ' + JSON.stringify(e0) + ' -> ' + JSON.stringify(e1));
  ok(JSON.stringify(rm.research.cost(fin.id)) === JSON.stringify(f0), 'finite research unchanged');
  ok(eq.buildingProdMul(9102) === 1 && eq.buildingProdMul(base.uid) === 1, 'no production multiplier in the Lab or the Base');
  hs.undeploy(H[0]);
}
console.log('EQUIPMENT TEST PASSED (' + passed + ' checks)');
