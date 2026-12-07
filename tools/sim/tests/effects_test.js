// Tower effects (levels + Mastery) and the 24 hero passives, on a real CombatManager.
// Usage: node effects_test.js   (after building the harness, like smoke.js)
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

// ---------------------------------------------------------------- helpers
Math.random = (() => { let s = 99; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; })();
const setResearch = (o) => { rm.data.research = Object.assign({}, o); rm.buffs.invalidate(); };
const setPassives = (...ids) => { rm.data.heroes = ['1']; rm.data.heroRolls = { 1: [] }; rm.data.heroSkills = { 1: ids }; rm.buffs.invalidate(); };
const lvl = (id, L, M = 0) => {
  const o = { ['r_fxu_' + id]: 1, ['r_fx_' + id]: Math.min(5, L) };
  if (L > 5) o['r_fx_' + id + '_2'] = L - 5;
  if (M) o['r_fxm_' + id] = M;
  return o;
};
const resolve = (id, L, M, towerLevel = 1, pas = []) => EffectScaling.resolve(ConfigMgr.towerEffectDef(id), { level: L, mastery: M, towerLevel, has: p => pas.indexOf(p) >= 0 });
function clearField() { for (const e of cm.enemies) { e.alive = false; e.removed = true; } tick(); cm.enemies.length = 0; }
function enemy(x, y, opts = {}) {
  cm.spawnDemo(opts.id || 'tank', opts.hpMul || 100, 0);
  const e = cm.enemies[cm.enemies.length - 1];
  e.x = x; e.y = y; e.physicDef = 0; e.magicDef = 0; e.boss = !!opts.boss;
  e.def = Object.assign({}, e.def, { statusEffectResistance: {}, abilities: [] });
  e.waveResist = { types: [], value: 0 };
  return e;
}
function shot(towerId, effectIds, damage = 100, crit = 0) {
  const t = ConfigMgr.towerDef(towerId);
  const effects = effectIds.map(([id, L, M, tl, plus]) => Object.assign({}, EffectScaling.resolve(ConfigMgr.towerEffectDef(id), {
    level: L, mastery: M || 0, towerLevel: tl || 1, plus: plus || 0, has: p => rm.buff('passive:' + p) > 0,
  }), { unlocked: true, chance: 100, maxChance: 100 }));
  return { towerUid: 0, towerId, level: 1, damage, damageTypes: t.damageTypes, explosionRange: 0, critRate: crit, critDamage: 200, effects, isAoe: false };
}
const lost = e => e.maxHp - e.hp;
// A Crossbow for the Piercing Bolt tests (its path starts at the tower): shots with towerUid PIERCER come from it.
const PIERCER = -77, PT = { uid: PIERCER, cx: 300, cy: 300, effectCooldowns: {}, save: { id: 'crossbow', level: 1 }, stats: () => ({ range: 1500 }) };
{ const o = cm.towerByUid.bind(cm); cm.towerByUid = uid => uid === PIERCER ? PT : o(uid); }
const pshot = (...a) => Object.assign(shot(...a), { towerUid: PIERCER });
cm.wave = 1; cm.active = false;
const WALLCAP = ConfigMgr.waves.wallHitCap; ConfigMgr.waves.wallHitCap = null;
const BLESS = ConfigMgr.waves.blessing; ConfigMgr.waves.blessing = null;   // big test hits on wave 1 (blessing tested in 12)

// ---------------------------------------------------------------- 1. resolved numbers (levels, Mastery, tower level)
{
  let r = resolve('piercing_bolt', 1, 0); ok(r.maxTargets === 2 && r.flat === 20 && r.hitPct === 0, 'pierce L1');
  r = resolve('piercing_bolt', 10, 0); ok(r.flat === 200, 'pierce L10 flat 200');
  r = resolve('piercing_bolt', 10, 1); ok(r.maxTargets === 3 && r.hitPct === 75, 'pierce M1: 3 more enemies, 75%');
  r = resolve('piercing_bolt', 10, 2); ok(r.maxTargets === 4 && r.hitPct === 100, 'pierce M2: 4 more enemies, 100%');
  r = resolve('piercing_bolt', 10, 3); ok(r.maxTargets === 5 && r.hitPct === 125, 'pierce M3: 5 more enemies, 125%');
  r = resolve('piercing_bolt', 4, 0, 3); ok(r.flat === 160, 'tower level 3 x2');
  r = resolve('piercing_bolt', 4, 0, 2); ok(r.flat === 120, 'tower level 2 x1.5');
  r = resolve('bleeding_bolt', 10, 0); ok(r.flat === 80 && r.status.maxStacks === 3 && r.status.duration === 6 && r.status.physicTakenPct === 10 && !r.status.burstAtMaxStacks, 'wound L10: 3 stacks, 6 s, +10% physical taken per stack');
  r = resolve('bleeding_bolt', 1, 0); ok(r.status.physicTakenPct === 1 && r.status.maxStacks === 3, 'wound L1: +1% per stack');
  r = resolve('bleeding_bolt', 10, 1); ok(r.status.maxStacks === 4 && r.status.physicTakenPct === 15 && r.status.duration === 8, 'wound M1: 4 stacks, 15%, 8 s');
  r = resolve('bleeding_bolt', 10, 3); ok(r.status.maxStacks === 6 && r.status.physicTakenPct === 25 && r.hitPct === 0 && !r.status.burstAtMaxStacks, 'wound M3: 6 stacks, 25%');
  r = resolve('hunters_mark', 10, 0); ok(r.status.value === 15 && r.status.maxStacks === 1 && !r.status.atMaxStacks, 'mark L10 (weaker than Mastery 1)');
  r = resolve('hunters_mark', 1, 3); ok(r.status.value === 40 && r.status.maxStacks === 6 && r.status.duration === 10 && !r.status.atMaxStacks, 'mark M3: 6 stacks, 10 s, 40%');
  r = resolve('hunters_mark', 1, 2); ok(r.status.value === 30 && r.status.maxStacks === 4 && r.status.duration === 8, 'mark M2: 4 stacks, 8 s, 30%');
  r = resolve('hunters_mark', 1, 0); ok(r.status.duration === 4, 'mark base: 4 s');
  r = resolve('hunters_mark', 1, 1); ok(r.status.value === 20 && r.status.maxStacks === 2 && r.status.duration === 6, 'mark M1: 2 stacks, 6 s, 20%');
  r = EffectScaling.resolve(ConfigMgr.towerEffectDef('hunters_mark'), { level: 1, mastery: 3, plus: 5, towerLevel: 1, has: () => false }); ok(r.status.atMaxStacks && r.status.atMaxStacks.currentHpPct === 1.5, "Hunter's Instinct 5: 1.5% current HP at full stacks");
  r = resolve('frost_explosion', 1, 0); ok(r.status.value === 10 && r.status.duration === 1.5, 'frost L1');
  r = resolve('frost_explosion', 10, 3); ok(r.status.value === 35 && r.status.duration === 2.5, 'frost M3');
  r = resolve('chain_lightning', 10, 3); ok(r.maxTargets === 5 && r.hitPct === 80 && !r.hpPct && r.flat === 150, 'chain M3 (no max HP share without Storm Surge)');
  r = EffectScaling.resolve(ConfigMgr.towerEffectDef('chain_lightning'), { level: 10, mastery: 3, plus: 3, towerLevel: 1, has: () => false }); ok(r.hpPct === 1.4 && r.hitPct === 80, 'Storm Surge 3: +1.4% max HP per jump');
  r = EffectScaling.resolve(ConfigMgr.towerEffectDef('piercing_bolt'), { level: 10, mastery: 3, plus: 1, towerLevel: 1, has: () => false }); ok(r.hpPct === 1.5 && r.hitPct === 125, 'Rending Bolt 1: +1.5% max HP per pierced enemy');
  r = resolve('arcane_vulnerability', 10, 0); ok(r.status.value === 8 && r.status.maxStacks === 1, 'arcane L10 (weaker than Mastery 1)');
  r = resolve('arcane_vulnerability', 10, 3); ok(r.status.value === 50 && r.status.maxStacks === 4 && r.status.duration === 8, 'arcane M3: 4 stacks, 8 s, 50%');
  r = resolve('arcane_vulnerability', 10, 1); ok(r.status.value === 30 && r.status.maxStacks === 2 && r.status.duration === 4, 'arcane M1: 2 stacks, 4 s, 30%');
  r = EffectScaling.resolve(ConfigMgr.towerEffectDef('arcane_vulnerability'), { level: 10, mastery: 3, plus: 3, towerLevel: 1, has: () => false }); ok(r.chainTargets === 3 && r.chainDmgPct === 25, 'Arcane Conduit 3: 3 chain targets, +25% jumps');
  r = resolve('shockwave', 1, 0); ok(r.status.duration === 0.1 && !r.status.immuneHit && r.flat === 15, 'shock L1');
  r = resolve('shockwave', 1, 3); ok(r.status.duration === 0.3 && r.status.immuneHit.maxHpPct === 4, 'shock M3');
  r = resolve('heavy_impact', 10, 0); ok(r.flat === 80 && r.value === 0, 'heavy L10: 80 flat (weaker than Mastery 1)');
  r = resolve('heavy_impact', 10, 3); ok(r.value === 1.8 && r.flat === 300 && !r.capHitMul && r.bossMul === 0.3 && r.hpHitsPerEnemy === 7, 'heavy M3: +300 or 1.8%, no limit, 30% on bosses, first 7 hits per enemy');
  r = EffectScaling.resolve(ConfigMgr.towerEffectDef('heavy_impact'), { level: 10, mastery: 3, plus: 5, towerLevel: 1, has: () => false }); ok(!r.capHitMul && r.bossMul === 1, 'Crushing Weight 5: 100% on bosses, no limit');
  r = resolve('armor_break', 1, 0); ok(r.status.value === 2 && r.status.duration === 2, 'armor L1');
  r = resolve('armor_break', 10, 0); ok(r.status.value === 12, 'armor L10');
  r = resolve('armor_break', 5, 1); ok(r.status.value === 20 && r.status.duration === 4, 'armor M1: -20 for 4 s');
  r = resolve('armor_break', 5, 2); ok(r.status.value === 30 && r.status.duration === 5, 'armor M2: -30 for 5 s');
  r = resolve('armor_break', 10, 3); ok(r.status.value === 40 && r.status.duration === 6, 'armor M3: -40 for 6 s');
  ok(ConfigMgr.statusDef('bleed').maxStacks === 3 && ConfigMgr.statusDef('slow').value === 35, 'config defs untouched');
  // effect level from research, through TowerUnit
  setResearch(Object.assign(lvl('piercing_bolt', 7, 2)));
  ok(rm.buff('lvl:effect:piercing_bolt') === 7 && rm.buff('effectMastery:piercing_bolt') === 2, 'level / mastery from research');
}

// ---------------------------------------------------------------- 2. effects in combat
setPassives();
{
  clearField();
  const a = enemy(600, 300), b = enemy(640, 300), c = enemy(680, 300), d = enemy(720, 300);
  cm.explode(pshot('crossbow', [['piercing_bolt', 5, 0]]), a.x, a.y, a, null);
  ok(lost(b) === 100 && lost(c) === 100 && lost(d) === 0, 'pierce L5: 2 enemies, 100 flat each (' + [lost(b), lost(c), lost(d)] + ')');
  clearField();
  const p = enemy(600, 300), q = enemy(640, 300);
  cm.explode(pshot('crossbow', [['piercing_bolt', 1, 3]], 1000), p.x, p.y, p, null);
  ok(lost(q) === 1250, 'pierce M3: 125% of the hit beats the flat damage (' + lost(q) + ')');
  { clearField(); const p2 = enemy(600, 300), q2 = enemy(640, 300);
    cm.explode(pshot('crossbow', [['piercing_bolt', 1, 3, 1, 3]], 1000), p2.x, p2.y, p2, null);
    ok(lost(q2) === 1250 + Math.floor(q2.maxHp * 0.021), 'Rending Bolt 3: + 2.1% max HP per pierced enemy (' + lost(q2) + ')'); }
  // The path: enemies on the line tower -> target -> end of the range, also between the tower and the target;
  // not the ones off the line (24 px + their size).
  clearField();
  const t = enemy(800, 300), before = enemy(500, 300), off = enemy(900, 300 + 24 + 60), after = enemy(1300, 310);
  cm.explode(pshot('crossbow', [['piercing_bolt', 1, 3]], 1000), t.x, t.y, t, null);
  ok(lost(before) === 1250 && lost(after) === 1250 && lost(off) === 0, 'Piercing Bolt path: before and after the target on the line, not off it (' + [lost(before), lost(after), lost(off)] + ')');
  clearField();
  const t2 = enemy(800, 300), far = enemy(1900, 300);   // the range ends at x 1800
  cm.explode(pshot('crossbow', [['piercing_bolt', 1, 3]], 1000), t2.x, t2.y, t2, null);
  ok(lost(far) === 0, 'Piercing Bolt path: stops at the end of the tower range');
}
{
  clearField();
  const e = enemy(600, 300);
  const s = shot('crossbow', [['bleeding_bolt', 10, 0]]);
  for (let i = 0; i < 4; i++) cm.explode(s, e.x, e.y, e, null);
  const st = e.statusOf('bleed');
  ok(st && st.stacks === 3 && Math.round(st.value) === 80, 'bleed L10: 3 stacks of 80');
  const before = e.hp; for (let i = 0; i < 31; i++) e.update(1 / 30, cm);
  ok(before - e.hp === 240, 'bleed ticks 80 x 3 stacks (' + (before - e.hp) + ')');
  clearField();
  const f = enemy(600, 300);
  const s3 = shot('crossbow', [['bleeding_bolt', 10, 3]], 1);
  for (let i = 0; i < 7; i++) cm.explode(s3, f.x, f.y, f, null);
  ok(f.stacksOf('bleed') === 6, 'wound M3: 6 stacks, no burst');
  ok(cm.computeDamage(shot('crossbow', [], 100), f).amount === 250 && cm.computeDamage(shot('crystal', [], 100), f).amount === 100, 'wound M3: physical hits +150% (6 x 25%), magic hits not');
  { const r0 = cm.computeDamage(shot('crossbow', [], 100), f); ok(r0.ampParts && r0.ampParts.length === 1 && r0.ampParts[0].key === 'amp_wound_crossbow' && Math.round(r0.ampParts[0].amount) === 150, 'wound: its bonus damage counted as Grievous Wound'); }
  // Crossbow explosion (statusArea): no damage around the target; Hunter's Mark / Grievous Wound that trigger on the
  // target land on every enemy in the radius
  clearField();
  { const t = enemy(600, 300), n1 = enemy(640, 300), n2 = enemy(600, 340), out = enemy(700, 300);
    const sa = Object.assign(shot('crossbow', [['hunters_mark', 10, 3], ['bleeding_bolt', 10, 0]], 100), { explosionRange: 60, statusArea: true });
    cm.explode(sa, t.x, t.y, t, null);
    ok(lost(t) > 0 && lost(n1) === 0 && lost(n2) === 0, 'Crossbow explosion: only the target takes damage');
    ok(n1.stacksOf('hunter_mark') === 1 && n2.stacksOf('bleed') === 1 && out.stacksOf('hunter_mark') === 0, 'Crossbow explosion: the triggered mark / wound land on every enemy in the radius'); }
  // Grievous Wound raises the Crossbow's effect damage too (Piercing Bolt flat): 3 stacks x 10% = +30%
  clearField();
  { const a1 = enemy(600, 300), b1 = enemy(640, 300);
    for (let i = 0; i < 3; i++) cm.explode(shot('crossbow', [['bleeding_bolt', 10, 0]], 1), b1.x, b1.y, b1, null);
    const l0 = lost(b1); cm.explode(pshot('crossbow', [['piercing_bolt', 10, 0]], 1), a1.x, a1.y, a1, null);
    ok(lost(b1) - l0 === Math.floor(200 * 1.3), 'Grievous Wound: Piercing Bolt flat 200 -> 260 on a wounded enemy (' + (lost(b1) - l0) + ')'); }
  // Hunter's Mark: only the first stack can be resisted
  clearField(); const mk = enemy(600, 300); const ms = shot('crossbow', [['hunters_mark', 10, 3]], 1);
  cm.explode(ms, mk.x, mk.y, mk, null); mk.waveResist = { types: ['mark'], value: 95 };
  for (let i = 0; i < 5; i++) cm.explode(ms, mk.x, mk.y, mk, null);
  ok(mk.stacksOf('hunter_mark') === 6, "Hunter's Mark: a marked enemy takes every new stack, even at 95% resistance");
}
{
  clearField();
  const e = enemy(600, 300);
  cm.explode(shot('catapult', [['heavy_impact', 10, 0]]), e.x, e.y, e, null);
  ok(lost(e) === 180, 'heavy L10: 100 + 80 flat (' + lost(e) + ')');
  clearField();
  const ed = enemy(600, 300); ed.physicDef = 25; ed.magicDef = 25;
  cm.explode(shot('catapult', [['heavy_impact', 10, 0]]), ed.x, ed.y, ed, null);
  ok(lost(ed) === 50 + 40, 'heavy L10 vs DEF 25: the flat bonus goes through defense too (' + lost(ed) + ')');
  clearField();
  const f = enemy(600, 300);
  cm.explode(shot('catapult', [['heavy_impact', 1, 3]], 100), f.x, f.y, f, null);
  ok(Math.abs(lost(f) - 100 - Math.max(300, f.maxHp * 0.018)) <= 1, 'heavy M3: 1.8% max HP (no limit), or +300 (' + lost(f) + ')');
  { const hs = shot('catapult', [['heavy_impact', 10, 3]], 100), hef = hs.effects[0], big = enemy(600, 300); big.maxHp = big.hp = 1e7;
    const v = []; for (let i = 0; i < 8; i++) v.push(cm.heavyBonus(hef, hs, big));
    ok(Math.abs(v[6] - 1e7 * 0.018 * cm.percentHpMul(big)) < 1 && v[7] < 1000 && big.heavyHits === 7, 'Heavy Impact: max HP share on the first 7 hits of an enemy, then only the flat bonus (' + Math.round(v[6]) + ' -> ' + Math.round(v[7]) + ')');
    const r4 = EffectScaling.resolve(ConfigMgr.towerEffectDef('heavy_impact'), { level: 10, mastery: 3, plus: 5, t4: 3, towerLevel: 1, has: () => false }), r42 = EffectScaling.resolve(ConfigMgr.towerEffectDef('heavy_impact'), { level: 10, mastery: 3, t4: 2, towerLevel: 1, has: () => false });
    ok(r4.hpHitsPerEnemy === 11 && r4.bossMul === 1 && r42.hpHitsPerEnemy === 10, 'Relentless Impact: 10 hits at Lv 2, 11 at Lv 3 (with Crushing Weight 5 too)'); }
}
{
  clearField();
  const e = enemy(600, 300);
  cm.explode(shot('catapult', [['shockwave', 10, 0]]), e.x, e.y, e, null);
  ok(lost(e) === 250 && e.stunned, 'shockwave L10: hit + 150 flat, stunned (' + lost(e) + ')');
}
{
  clearField();
  const e = enemy(600, 300);
  cm.explode(shot('crystal', [['frost_explosion', 10, 0]]), e.x, e.y, e, null);
  ok(Math.round(e.statusOf('slow').value) === 25 && Math.abs(e.statusOf('slow').remaining - 1.5) < 0.01, 'frost L10: 25% for 1.5 s');
  cm.explode(shot('catapult', [['armor_break', 1, 0]]), e.x, e.y, e, null);
  ok(e.defReduction('physic') === 2, 'armor break L1: -2');
}

// ---------------------------------------------------------------- 2b. techs under the Masteries (effectPlus)
{
  clearField();
  const e = enemy(600, 300);
  const s = shot('crossbow', [['hunters_mark', 10, 1, 1, 5]], 1);
  cm.explode(s, e.x, e.y, e, null); cm.explode(s, e.x, e.y, e, null);
  ok(e.stacksOf('hunter_mark') === 2, "Hunter's Instinct: full stacks at Mastery 1 (2)");
  const hp0 = e.hp; cm.explode(s, e.x, e.y, e, null);
  ok(hp0 - e.hp >= 1 && hp0 - e.hp <= Math.min(10 * 1.4, hp0 * 0.015) * 1.4 + 2, "Hunter's Instinct: current-HP share capped to 10 hits, then raised by the mark (" + (hp0 - e.hp) + ')');
  const s2 = shot('crossbow', [['hunters_mark', 10, 1, 1, 5]], 50);
  const hp1 = e.hp; cm.explode(s2, e.x, e.y, e, null);
  ok(Math.abs(hp1 - e.hp - (50 + hp1 * 0.015) * 1.4) <= 2, "Hunter's Instinct 5: (hit + 1.5% of the current HP) x1.4 (2 x 20%, the mark raises the effect bonus too) (" + (hp1 - e.hp) + ' of ' + hp1 + ')');

  clearField();
  const o = enemy(600, 300), j1 = enemy(640, 300), j2 = enemy(680, 300);
  const sc = shot('crystal', [['chain_lightning', 10, 0], ['arcane_vulnerability', 10, 3, 1, 1]], 1);
  cm.explode(sc, o.x, o.y, o, null);
  ok(lost(j1) === Math.floor(150 * 1.1) && j1.stacksOf('arcane_mark') === 1 && j2.stacksOf('arcane_mark') === 0, 'Arcane Conduit 1: +10% jump damage, mark on the first jump only (' + [lost(j1), j1.stacksOf('arcane_mark'), j2.stacksOf('arcane_mark')] + ')');
  clearField();
  const p = enemy(600, 300), k1 = enemy(640, 300), k2 = enemy(680, 300);
  cm.explode(shot('crystal', [['chain_lightning', 10, 0], ['arcane_vulnerability', 10, 3]], 1), p.x, p.y, p, null);
  ok(k1.stacksOf('arcane_mark') === 0 && k2.stacksOf('arcane_mark') === 0 && lost(k1) === 150, 'Arcane Vulnerability without Conduit: not on chain targets');

  clearField();
  const b = enemy(600, 300, { boss: true });
  cm.explode(shot('catapult', [['heavy_impact', 10, 3]], 100), b.x, b.y, b, null);
  const l3 = lost(b);
  clearField();
  const b2 = enemy(600, 300, { boss: true });
  cm.explode(shot('catapult', [['heavy_impact', 10, 3, 1, 5]], 100), b2.x, b2.y, b2, null);
  ok(lost(b2) > l3, 'Crushing Weight 5: more on bosses (' + [l3, lost(b2)] + ')');
}
// ---------------------------------------------------------------- 3. passives
const P = (...ids) => setPassives(...ids);
{
  // Piercing Shot (p_long_shot): Crossbow damage ignores 20 points of the final reduction
  P('p_long_shot'); clearField();
  { const e = enemy(600, 300); e.finalReduce = 70;
    ok(cm.reduceFinal(e, 1000, 'crossbow') === 500 && cm.reduceFinal(e, 1000, 'crystal') === 300, 'Piercing Shot: Crossbow 70% -> 50% final reduction, other towers not'); }
  // Skewer: 4 / 6 / 7 / 8 enemies, flat / 100 / 125 / 150% by Piercing Bolt Mastery
  P('p_skewer');
  { const t = m => resolve('piercing_bolt', 10, m, 1, ['p_skewer']);
    ok(t(0).maxTargets === 4 && t(0).hitPct === 0 && t(1).maxTargets === 6 && t(1).hitPct === 100 && t(2).maxTargets === 7 && t(2).hitPct === 125 && t(3).maxTargets === 8 && t(3).hitPct === 150, 'Skewer: 4 / 6 / 7 / 8 enemies, flat / 100 / 125 / 150%'); }
  P(); clearField();
  let r;
  const a = enemy(600, 300), b = enemy(640, 300);
  cm.explode(pshot('crossbow', [['piercing_bolt', 1, 0], ['bleeding_bolt', 1, 0]]), a.x, a.y, a, null);
  ok(b.stacksOf('bleed') === 1, 'Piercing Bolt (no passive): the pierced enemy rolls Grievous Wound too');
  cm.explode(pshot('crossbow', [['piercing_bolt', 1, 0], ['bleeding_bolt', 1, 0]]), a.x, a.y, a, null);
  ok(b.stacksOf('bleed') === 1 && a.stacksOf('bleed') === 2, 'Piercing Bolt: no new roll on a pierced enemy that already has the effect (target 2 stacks, pierced 1)');
  // Hemorrhage: an enemy dying with wound stacks bursts for 5% max HP per stack within 150 px (no limit)
  P('p_hemorrhage'); clearField();
  { const h = enemy(600, 300, { hpMul: 1 }), n = enemy(700, 300), far = enemy(800, 300);
    const sh = shot('crossbow', [['bleeding_bolt', 10, 0]], 1);
    for (let i = 0; i < 3; i++) cm.explode(sh, h.x, h.y, h, null);
    cm.stats.reset(1, []);
    cm.explode(shot('crossbow', [], 99999), h.x, h.y, h, null);
    const hm = cm.stats.effects.hemorrhage;
    ok(!h.alive && lost(n) === Math.floor(n.maxHp * 0.15) && lost(far) === 0 && hm && hm.damage > 0, 'Hemorrhage: 3 stacks -> 15% max HP to the enemies within 150 px (' + lost(n) + ' of ' + n.maxHp + ')'); }
  // Sky Hunter (p_deep_cuts): every Crossbow hit on a flying enemy (target + pierced) deals 10% max HP as true damage
  P('p_deep_cuts'); clearField();
  { const fl = enemy(600, 300, { id: 'demon', hpMul: 1000 }), gr = enemy(600, 400, { hpMul: 1000 });
    fl.finalReduce = 70; fl.physicDef = 90; gr.finalReduce = 70;
    cm.stats.reset(1, []);
    for (const x of [fl, gr]) cm.explode(shot('crossbow', [], 1), x.x, x.y, x, null);
    const sk = cm.stats.effects.sky_hunter;
    ok(lost(fl) - 1 === Math.floor(fl.maxHp * 0.1) && lost(gr) === 1 && sk && sk.damage > 0,
      'Sky Hunter: a 1-damage Crossbow hit takes 10% max HP from a flying enemy (true damage: 70% final reduction and DEF ignored), nothing extra on a ground enemy (' + lost(fl) + ' of ' + fl.maxHp + ')');
    const m = enemy(600, 300, { id: 'demon', hpMul: 1000 }); m.immuneAll = true;
    cm.explode(shot('catapult', [], 1), m.x, m.y, m, null); const l0 = lost(m);
    cm.explode(shot('crossbow', [], 1), m.x, m.y, m, null);
    ok(l0 <= 1 && lost(m) - l0 >= Math.floor(m.maxHp * 0.1), 'Sky Hunter: Crossbow only, and it hits status-immune minions too');
    clearField(); const t = enemy(600, 300, { hpMul: 1000 }), pf = enemy(700, 300, { id: 'demon', hpMul: 1000 });
    cm.explode(pshot('crossbow', [['piercing_bolt', 1, 0]], 1), t.x, t.y, t, null);
    ok(lost(pf) >= Math.floor(pf.maxHp * 0.1), 'Sky Hunter: a flying enemy pierced by Piercing Bolt takes it too (' + lost(pf) + ')'); }
}
{
  // Cull the Weak (p_prey): ignore 5 / 10 / 20 points of the final reduction under 50 / 30 / 10% HP (normal enemies, Crossbow)
  P('p_prey'); clearField();
  const c = enemy(600, 300); c.finalReduce = 70;
  const at = pct => { c.hp = c.maxHp * pct / 100; return cm.reduceFinal(c, 1000, 'crossbow'); };
  ok(at(60) === 300 && at(40) === 350 && at(20) === 400 && at(5) === 500, 'Cull the Weak: 70% / 65% / 60% / 50% final reduction at 60 / 40 / 20 / 5% HP');
  c.boss = true; ok(at(5) === 300, 'Cull the Weak: not on bosses'); c.boss = false;
  ok(cm.reduceFinal(c, 1000, 'catapult') === 300, 'Cull the Weak: Crossbow only');
  // Focus Takedown (p_open_season): +2% of the max HP per Hunter's Mark stack on every Crossbow hit (no limit)
  P('p_open_season'); clearField();
  const a = enemy(600, 300);
  const s = shot('crossbow', [['hunters_mark', 10, 3]], 1);
  cm.explode(s, a.x, a.y, a, null);
  ok(Math.abs(cm.markHpBonus(shot('crossbow', [], 1), a) - a.maxHp * 0.02) < 1, 'Focus Takedown: 1 stack -> 2% of the max HP, even on a 1-damage hit (no limit)');
  for (let i = 0; i < 5; i++) cm.explode(s, a.x, a.y, a, null);
  ok(a.stacksOf('hunter_mark') === 6 && Math.abs(cm.markHpBonus(shot('crossbow', [], 1), a) - a.maxHp * 0.12) < 1, 'Focus Takedown: 6 stacks -> 12%');
  ok(cm.markHpBonus(shot('crystal', [], 1), a) === 0, 'Focus Takedown: Crossbow only');
  // the mark raises the bonus of the hit too: (1 + 12% max HP) x (1 + 6 x 40%)
  { a.hp = a.maxHp; const hp0 = a.hp; cm.explode(shot('crossbow', [], 1), a.x, a.y, a, null);
    ok(Math.abs((hp0 - a.hp) - (1 + a.maxHp * 0.12) * 3.4) <= 2, 'Hunter\'s Mark raises the Focus Takedown bonus (' + (hp0 - a.hp) + ')'); }
}
{
  P('p_deep_freeze'); clearField();
  const e = enemy(600, 300); const s = shot('crystal', [['frost_explosion', 1, 0]], 1);
  cm.explode(s, e.x, e.y, e, null); ok(!e.stunned, 'first frost: slowed only');
  cm.explode(s, e.x, e.y, e, null); ok(!e.stunned, 'second frost');
  cm.explode(s, e.x, e.y, e, null); ok(e.stunned, 'Deep Freeze: frozen');
  P('p_bitter_cold'); ok(resolve('frost_explosion', 10, 3, 1, ['p_bitter_cold']).status.value === 70, 'Bitter Cold: 35 + 35');
  clearField(); const f = enemy(600, 300), fj = enemy(640, 300);
  cm.explode(shot('crystal', [['frost_explosion', 1, 0]], 1), fj.x, fj.y, fj, null);
  ok(Math.abs(fj.chilled - 8) < 0.01, 'Bitter Cold: 8 s after the slow');
  const h0 = fj.hp; cm.explode(shot('crystal', [], 100), fj.x, fj.y, fj, null); ok(h0 - fj.hp === 100, 'Bitter Cold: Crystal normal hits not raised (' + (h0 - fj.hp) + ')');
  { fj.hp = fj.maxHp; const sc = shot('crystal', [['chain_lightning', 10, 0]], 1); sc.effects[0].maxTargets = 1;
    cm.explode(sc, f.x, f.y, f, null); ok(lost(fj) === Math.floor(150 * 1.5), 'Bitter Cold: Chain Lightning +50% on the chilled enemy (' + lost(fj) + ')'); }
  for (let i = 0; i < 9 * 30; i++) fj.update(1 / 30, cm);
  ok(fj.chilled <= 0, 'Bitter Cold: gone 8 s later');
}
{
  P('p_conductor'); clearField();
  const a = enemy(600, 300), near = enemy(640, 300), slow = enemy(700, 300);
  cm.explode(shot('crystal', [['frost_explosion', 1, 0]], 1), slow.x, slow.y, slow, null);
  slow.hp = slow.maxHp;
  const s = shot('crystal', [['chain_lightning', 1, 0]], 1); s.effects[0].maxTargets = 1;
  cm.explode(s, a.x, a.y, a, null);
  ok(lost(slow) > 0 && lost(near) === 0 && slow.stunned, 'Conductor: slowed enemy first, stunned');
  P('p_overload'); clearField();
  const o = enemy(600, 300), j1 = enemy(640, 300), j2 = enemy(680, 300);
  cm.explode(shot('crystal', [['chain_lightning', 10, 0]], 1), o.x, o.y, o, null);
  ok(lost(j1) === 270 && lost(j2) === 270, 'Overload: +80% on every jump (' + [lost(j1), lost(j2)] + ')');
  ok(resolve('chain_lightning', 10, 3, 1, ['p_overload']).maxTargets === 8, 'Overload: 3 more jumps (5 -> 8)');
}
{
  // Arcane Rupture: an enemy dying with Arcane Vulnerability bursts for 4% max HP per stack within 150 px, raised by the
  // marks of the enemies it hits (Crystal effect damage)
  P('p_arcane_rupture'); clearField();
  const e = enemy(600, 300, { hpMul: 1 }), n = enemy(700, 300), far = enemy(800, 300);
  const s3 = shot('crystal', [['arcane_vulnerability', 10, 3]], 1);
  for (let i = 0; i < 4; i++) cm.explode(s3, e.x, e.y, e, null);
  ok(e.stacksOf('arcane_mark') === 4 && n.stacksOf('arcane_mark') === 0, 'no burst at full stacks any more');
  cm.explode(shot('crystal', [], 99999), e.x, e.y, e, null);
  ok(!e.alive && lost(n) === Math.floor(n.maxHp * 0.12) && lost(far) === 0, 'Arcane Rupture: 4 stacks -> 12% max HP within 150 px (' + lost(n) + ' of ' + n.maxHp + ')');
  // Arcane Storm (p_spell_weave): a Chain Lightning jump on a marked enemy + 3% max HP per stack; the mark raises it (+2 x 50%)
  P('p_spell_weave'); clearField();
  const a0 = enemy(600, 300), w = enemy(640, 300);
  for (let i = 0; i < 2; i++) cm.explode(s3, w.x, w.y, w, null);
  { const sc = shot('crystal', [['chain_lightning', 10, 0]], 1); sc.effects[0].maxTargets = 1;
    const h0 = w.hp; cm.explode(sc, a0.x, a0.y, a0, null);
    ok(Math.abs((h0 - w.hp) - (Math.floor(150 * 2) + Math.floor(Math.floor(w.maxHp * 0.06) * 2))) <= 2, 'Arcane Storm: jump 150 + 6% max HP, both x2 by 2 x 50% (' + (h0 - w.hp) + ')'); }
  P(); clearField();
  { const sk = enemy(600, 300); for (let i = 0; i < 3; i++) cm.explode(s3, sk.x, sk.y, sk, null);
    const h1 = sk.hp; cm.skillHit(sk, 1000, { id: 'x', name: 'x' }); ok(h1 - sk.hp === 1000, 'skills are not raised by Arcane Vulnerability any more (Spell Weave gone)'); }
}
{
  P('p_aftershock'); clearField();
  const e = enemy(600, 300);
  cm.explode(shot('catapult', [['shockwave', 1, 0]], 1), e.x, e.y, e, null);
  ok(Math.abs(e.aftershock - 7) < 0.01, 'Aftershock timer: 7 s');
  const h0 = e.hp; cm.explode(shot('catapult', [], 100), e.x, e.y, e, null); ok(h0 - e.hp === 150, 'Aftershock +50%');
  for (let i = 0; i < 6 * 30; i++) cm.update(1 / 30); ok(e.aftershock > 0 && e.aftershock < 1.1, 'Aftershock still on 6 s later (stun long over)');
  P('p_tremor');
  let r = resolve('shockwave', 1, 3, 1, ['p_tremor']); ok(Math.abs(r.status.duration - 0.5) < 1e-9 && Math.abs(r.status.immuneHit.maxHpPct - 6) < 1e-9, 'Tremor M3: 0.5 s, 6%');
  r = resolve('shockwave', 10, 0, 1, ['p_tremor']); ok(r.flat === 225, 'Tremor before M2: +50% flat');
  P('p_crusher'); clearField();
  const c = enemy(600, 300);
  cm.explode(shot('catapult', [['armor_break', 1, 0]], 1), c.x, c.y, c, null);
  const hs = shot('catapult', [['heavy_impact', 10, 3]], 100), hef = hs.effects[0];
  const withC = cm.heavyBonus(hef, hs, c);
  ok(Math.abs(withC - c.maxHp * 0.036 * cm.percentHpMul(c)) < 1, 'Crusher vs armor broken: 3.6% max HP, no limit (' + Math.round(withC) + ', max HP ' + c.maxHp + ')');
  c.clearStatus('armor_break');
  const noC = cm.heavyBonus(hef, hs, c);
  ok(Math.abs(noC - Math.max(c.maxHp * 0.018, cm.flatHit(c, 300, ['physic', 'magic']).amount)) < 1, 'without Armor Break: 1.8% max HP, no limit (' + Math.round(noC) + ')');
  P('p_giant_slayer'); clearField();
  const g = enemy(600, 300, { boss: true });
  cm.explode(shot('catapult', [['heavy_impact', 10, 0]], 0.0001), g.x, g.y, g, null);
  ok(lost(g) >= 120 && lost(g) <= 121, 'Giant Slayer: +50% on bosses (' + lost(g) + ')');
  P('p_sunder'); clearField();
  const s = enemy(600, 300);
  for (let i = 0; i < 4; i++) cm.explode(shot('catapult', [['armor_break', 10, 0]], 1), s.x, s.y, s, null);
  ok(s.defReduction('physic') === 36, 'Sunder: 3 stacks of 12');
  P('p_exposed'); clearField();
  const x = enemy(600, 300);
  cm.explode(shot('catapult', [['armor_break', 1, 0]], 1), x.x, x.y, x, null);
  const h2 = x.hp; cm.explode(shot('catapult', [], 100, 100), x.x, x.y, x, null);
  ok(h2 - x.hp === Math.floor(102 * 2.5), 'Exposed: crit 200% + 50% (x1.02 from -2 def) (' + (h2 - x.hp) + ')');
  ok(Math.abs(x.exposed - 7) < 0.01, 'Exposed: 7 s');
  x.clearStatus('armor_break'); const h3 = x.hp; cm.explode(shot('catapult', [], 100, 100), x.x, x.y, x, null);
  ok(h3 - x.hp === Math.floor(100 * 2.5), 'Exposed lasts after the Armor Break is over (' + (h3 - x.hp) + ')');
  // Armor Break: only the first one can be resisted
  clearField(); const rz = enemy(600, 300); rz.waveResist = { types: ['armorBreak'], value: 95 };
  const ab = ConfigMgr.statusDef('armor_break'); let got = 0; for (let i = 0; i < 200 && !got; i++) if (rz.applyStatus(ab, 0)) got = i + 1;
  let all = true; for (let i = 0; i < 50; i++) if (!rz.applyStatus(ab, 0)) all = false;
  ok(got > 0 && all, 'Armor Break: resisted only before the first one lands, never after (' + got + ' tries)');
}
{
  // Custom passives
  P('p_hawks_gaze'); ok(rm.buff('critRate') === 35, "Hawk's Gaze +35% crit");
  P('p_treasure_hunter'); clearField();
  const g0 = rm.data.resources.gold, c0 = rm.data.resources.core;
  const e = enemy(600, 300, { hpMul: 0.001 }); e.goldReward = 5;
  cm.explode(shot('crossbow', [], 99999), e.x, e.y, e, null);
  ok(rm.data.resources.gold - g0 === rm.killGold(5) + 1, 'Treasure Hunter +1 gold');
  const g1 = rm.data.resources.gold;
  const b = enemy(600, 300, { boss: true, hpMul: 0.001 }); b.goldReward = 0;
  cm.explode(shot('crossbow', [], 99999), b.x, b.y, b, null);
  ok(rm.data.resources.gold - g1 >= 8888 && rm.data.resources.core - c0 >= 1, 'Treasure Hunter boss: +8888 gold, +1 core');
  P('p_spoils_of_war'); clearField();
  const s = enemy(600, 300, { boss: true, hpMul: 0.001 });
  cm.explode(shot('crossbow', [], 99999), s.x, s.y, s, null);
  ok(rm.data.spoilsPending === true, 'Spoils pending');
  const prod = {}; for (const bl of rm.data.buildings) { const p = rm.production(bl); for (const k in p) prod[k] = (prod[k] || 0) + p[k]; }
  const w = rm.data.currentWave; rm.data.lastRewardedWave = w - 1;
  const got = rm.completeWave(w);
  ok(Object.keys(prod).every(k => got[k] === Math.floor(prod[k] * 10)) && !rm.data.spoilsPending, 'Spoils of War: production x10 ' + JSON.stringify(got));
  P('p_time_warp');
  rm.data.heroSkills = { 1: ['p_time_warp', 'meteor_strike'] }; rm.buffs.invalidate();
  rm.data.skillReady = { 1: rm.data.currentWave + 4 };
  const w2 = rm.data.currentWave; rm.completeWave(w2);
  ok(rm.data.skillReady[1] === w2 + 4 - 1, 'Time Warp: -1 wave (' + rm.data.skillReady[1] + ' vs ' + (w2 + 4) + ')');
  rm.completeWave(w2); ok(rm.data.skillReady[1] === w2 + 3, 'Time Warp once per wave');
  // Last Stand / Bulwark
  P('p_last_stand', 'p_bulwark'); clearField();
  cm.active = true; cm.lastStandTime = 0; cm.bulwarkTime = 0; rm.data.passiveReady = {};
  rm.data.wallHp = 600;
  const hit = (dmg) => { const z = enemy(cm.wallRightX, 300); z.wallDamage = () => dmg; cm.onEnemyReachedWall(z); delete z.wallDamage; };
  hit(200); ok(cm.bulwarkTime > 29 && rm.data.passiveReady.p_bulwark === rm.data.currentWave + 10, 'Bulwark triggers below 50%');
  hit(5000); ok(rm.data.wallHp === 1 && cm.lastStandTime > 19 && !main.screen.finished, 'Last Stand: 1 HP');
  hit(5000); ok(rm.data.wallHp === 1, 'Last Stand holds');
  enemy(1500, 300); for (let i = 0; i < 21 * 30; i++) { cm.update(1 / 30); }
  ok(cm.lastStandTime <= 0, 'Last Stand ends');
  ok(!rm.skills.passiveReady('p_last_stand') && rm.data.passiveReady.p_last_stand === rm.data.currentWave + 15, 'Last Stand recharges 15 waves');
  cm.active = false;
}

// ---------------------------------------------------------------- 4. books and saves
{
  setPassives(); setResearch({});
  rm.data.boughtBooks = {};
  let all = new Set();
  for (let w = 1; w < 200; w++) { rm.data.currentWave = w; for (const o of rm.skills.offers()) all.add(o.skillId); }
  ok(!all.has('p_skewer') && all.has('p_hawks_gaze'), 'no effect passive book before the effect is unlocked');
  setResearch({ r_fxu_piercing_bolt: 1 });
  all = new Set(); for (let w = 1; w < 300; w++) { rm.data.currentWave = w; for (const o of rm.skills.offers()) all.add(o.skillId); }
  ok(all.has('p_skewer') && !all.has('p_sunder'), 'Piercing Bolt passives sold once unlocked');
  ok(!ConfigMgr.passiveDef('p_eagle_eye') && ConfigMgr.skills.passives.length === 24, '24 passives, old ones removed');
  const raw = JSON.parse(JSON.stringify(SaveCodec.serialize ? SaveCodec.serialize(rm.data) : rm.data));
  raw.saveVersion = 5;
  raw.research = { r_fxu_shockwave: 1, r_fx_shockwave: 5, r_fx_shockwave_2: 5, r_fxu_armor_break: 1, r_fx_armor_break: 5, r_fx_armor_break_2: 3 };
  raw.heroSkills = { 1: ['p_eagle_eye', 'meteor_strike'] }; raw.books = { p_war_chest: 1 };
  const d = SaveCodec.parse(raw).data;
  ok(d.research.r_fxm_shockwave === 3 && !d.research.r_fxm_armor_break, 'old save: maxed effects get Mastery 3');
  { const r7 = JSON.parse(JSON.stringify(raw)); r7.saveVersion = 6; r7.research = { r_pdef: 7, r_mdef: 2 };
    const d7 = SaveCodec.parse(r7).data.research;
    ok(d7.r_pdef === 2 && d7.r_pdef_2 === 3 && d7.r_pdef_3 === 2 && d7.r_mdef === 2 && !d7.r_mdef_2, 'old save: Armor Piercing 7 -> I 2 + II 3 + III 2'); }
  ok(d.heroSkills[1].join() === 'meteor_strike' && !d.books.p_war_chest, 'old passives dropped');
}
// ---------------------------------------------------------------- 5. Flying Demon (flying, ranged)
{
  setPassives(); setResearch({}); clearField();
  cm.active = true; cm.lastStandTime = 0; cm.bulwarkTime = 0; cm.barrierCharges = 0;
  rm.data.wallHp = rm.wallMaxHp();
  const keep = enemy(1400, 300); keep.baseSpeed = 0;        // keeps the wave going
  cm.spawnDemo('demon', 1, 1);
  const d = cm.enemies[cm.enemies.length - 1];
  d.x = 700; d.y = 300; d.waveResist = { types: [], value: 0 };
  d.damage = rm.wallDef('magic') + 30;   // above the wall's base defense (50): damage - DEF
  ok(d.flying && d.def.ranged, 'demon is flying and ranged');
  const cat = { def: ConfigMgr.towerDef('catapult'), cx: 300, cy: 300, save: { id: 'catapult', targetMode: 'First' }, stats: () => ({ range: 2000 }) };
  const cross = { def: ConfigMgr.towerDef('crossbow'), cx: 300, cy: 300, save: { id: 'crossbow', targetMode: 'First' }, stats: () => ({ range: 2000 }) };
  ok(!cm.isValidTarget(cat, d) && cm.isValidTarget(cross, d), 'Catapult cannot target it, Crossbow can');
  const hp0 = d.hp;
  cm.explode(shot('catapult', [], 500), d.x, d.y, d, null);
  ok(d.hp === hp0, 'Catapult explosion does not hit it');
  cm.explode(shot('crossbow', [], 5), d.x, d.y, d, null);
  ok(d.hp < hp0, 'Crossbow hits it');
  const wall0 = rm.data.wallHp;
  let shots = 0, t = 0, stopX = 0;
  for (; t < 40 && shots < 2; t += 1 / 30) {
    const before = rm.data.wallHp;
    cm.update(1 / 30);
    if (rm.data.wallHp < before) shots++;
    if (d.inPosition && !stopX) stopX = d.x;
  }
  ok(d.alive && stopX > cm.wallRightX + 150, 'demon stops in front of the wall (' + Math.round(stopX - cm.wallRightX) + ' px)');
  ok(shots === 2 && rm.data.wallHp < wall0, 'two fireballs hit the wall (' + (wall0 - rm.data.wallHp) + ' damage, ' + t.toFixed(1) + ' s)');
  ok(Math.abs(d.x - stopX) < 1, 'it stays there');
  d.applyStatus(Object.assign({}, ConfigMgr.statusDef('stun'), { duration: 5 }), 0);
  const w1 = rm.data.wallHp; for (let i = 0; i < 4 * 30; i++) cm.update(1 / 30);
  ok(rm.data.wallHp === w1, 'stunned: no attack');
  cm.explode(shot('crossbow', [], 99999), d.x, d.y, d, null);
  ok(!d.alive, 'killed by the Crossbow');
  cm.active = false;
}
// ---------------------------------------------------------------- 6. Lich King boss (from wave 50)
{
  const { WaveMgr } = require(B + 'combat/WaveMgr.js');
  ok(WaveMgr.bossRule(40).enemyId === 'juggernaut' && WaveMgr.bossRule(50).enemyId === 'lich' && WaveMgr.bossRule(120).enemyId === 'lich', 'boss: Magma Crab before 50, Lich from 50');
  const sc = w => WaveMgr.bossRule(w).scale;
  ok(sc(50) === 0.5 && Math.abs(sc(60) - 0.6) < 1e-9 && Math.abs(sc(80) - 0.8) < 1e-9 && sc(200) === 1.2, 'Lich size: 0.5 at wave 50, +0.1 per boss wave, max 1.2');
  ok(sc(40) === 1.7, 'Magma Crab boss keeps its size');
  const bosses = WaveMgr.build(50).entries.filter(x => x.boss);
  ok(bosses.length >= 1 && bosses.every(x => x.enemyId === 'lich' && x.scale === 0.5), 'wave 50 bosses are small Liches (' + bosses.length + ')');
  setPassives(); setResearch({}); clearField();
  cm.active = true; cm.barrierCharges = 0; cm.lastStandTime = 0; cm.bulwarkTime = 0;
  rm.data.wallHp = rm.wallMaxHp();
  cm.spawnDemo('lich', 50, 1);
  const L = cm.enemies[cm.enemies.length - 1];
  L.x = 1400; L.y = 300; L.waveResist = { types: [], value: 0 };
  { const cat = { def: ConfigMgr.towerDef('catapult'), cx: 300, cy: 300, save: { id: 'catapult', targetMode: 'First' }, stats: () => ({ range: 5000 }) };
    ok(!L.flying && cm.isValidTarget(cat, L), 'Lich floats but the Catapult can hit it'); }
  const x0 = L.x, n0 = cm.enemies.length;
  let bolts = [], hits = 0, tpAt = -1, lastX = L.x;
  for (let t = 0; t < 45 && L.alive; t += 1 / 30) {
    const w = rm.data.wallHp, ns = cm.enemyShots.length;
    cm.update(1 / 30);
    if (cm.enemyShots.length > ns) bolts.push({ t, from: Math.round(L.x - cm.wallRightX) });
    if (rm.data.wallHp < w && L.alive) hits++;
    if (tpAt < 0 && lastX - L.x > 100) tpAt = t;
    lastX = L.x;
  }
  ok(bolts.length >= 2 && hits >= 2 && bolts[0].t > 3 && bolts[0].t < 5 && Math.abs(bolts[1].t - bolts[0].t - 5) < 0.2,
     'Soul Bolt every 5 s from far away (' + bolts.map(b => b.t.toFixed(1) + 's @' + b.from + 'px').join(', ') + ')');
  ok(bolts[0].from > 350, 'it does not stop to shoot (' + bolts[0].from + ' px from the wall)');
  ok(tpAt > 5 && tpAt < 9, 'teleport forward (' + tpAt.toFixed(2) + ' s)');
  ok(L.shieldHp === 0 && cm.enemies.length === n0, 'no shield, no summon above 30% HP');
  ok(L.x < x0 - 150, 'still walking / teleporting to the wall');
  // below 30%: shield, then summon, once each
  L.x = 1500; L.hp = Math.floor(L.maxHp * 0.29);
  let shieldAt = -1, summonAt = -1;
  for (let t = 0; t < 6; t += 1 / 30) {
    cm.update(1 / 30);
    if (shieldAt < 0 && L.shieldHp > 0) shieldAt = t;
    if (summonAt < 0 && cm.enemies.length > n0) summonAt = t;
  }
  ok(shieldAt > 0 && shieldAt < 1.5, 'shield at < 30% HP (' + shieldAt.toFixed(2) + ' s)');
  ok(summonAt > shieldAt && summonAt < 4, 'then summon (' + summonAt.toFixed(2) + ' s)');
  const minions = cm.enemies.filter(e => e !== L && e.alive);
  ok(minions.length === 4 && minions.every(m => m.hasteTime > 0 && m.hastePct === 40), '4 minions, hasted (' + minions.map(m => m.def.id + ':' + Math.round(m.x) + ':' + m.hasteTime.toFixed(1)) + ')');
  for (const m of minions) m.kill();
  L.shieldHp = 0; L.hp = Math.floor(L.maxHp * 0.1); L.x = 1400;
  const n1 = cm.enemies.filter(e => e.alive).length;
  for (let t = 0; t < 25; t += 1 / 30) cm.update(1 / 30);
  ok(L.alive && L.shieldHp === 0 && cm.enemies.filter(e => e.alive && e !== L).length === 0, 'shield and summon only once');
  // shield absorbs
  L.raiseShield(1000, 10, null, null);
  const hp0 = L.hp;
  L.takeDamage(600);
  ok(L.hp === hp0 && L.shieldHp === 400, 'shield absorbs 600');
  L.takeDamage(600);
  ok(L.shieldHp === 0 && hp0 - L.hp === 200, 'shield breaks, the rest hits the HP');
  // walks into the wall like the other bosses
  rm.data.wallHp = rm.wallMaxHp();   // the summoned Bats may have broken it
  L.x = cm.wallRightX + 40; const w2 = rm.data.wallHp;
  for (let t = 0; t < 30 && L.alive; t += 1 / 30) cm.update(1 / 30);
  ok(!L.alive && rm.data.wallHp < w2, 'reaches the wall and hits it');
  cm.active = false;
}
// ---------------------------------------------------------------- 7. Halo Spire
{
  setPassives(); clearField(); cm.active = false;
  const RS = { r_wallhp_flat: 5, r_walldef: 10, r_wallregen: 5 };
  // the lab must be high enough for tier 3
  rm.data.buildings.push({ uid: 9001, id: 'research', level: 3, x: 0, y: 0 });
  setResearch(RS);
  ok(/Masonry Guild/.test(rm.techBlock('r_halo') || ''), 'Halo Spire research also needs Masonry Guild (' + rm.techBlock('r_halo') + ')');
  setResearch(Object.assign({}, RS, { r_repaircost: 5 }));
  ok(rm.techBlock('r_halo') === null, 'then it can be researched');
  ok(/Halo Spire/.test(rm.techBlock('r_halo_block') || ''), 'Warding Halo is under it');
  ok(/Warding Halo/.test(rm.techBlock('r_halo_aura') || '') && /Warding Halo/.test(rm.techBlock('r_halo_mend') || ''), 'Empowering / Mending Halo are under Warding Halo');
  ok(rm.towerLimit >= 0 && ConfigMgr.buildingLevel('base', 3).towerLimit === 36, 'Base Lv 3: 36 towers');
  rm.data.state = 'Preparation';
  rm.data.towers = [];
  ok(rm.buildTower('halo', 300, 250) === 'Research "Halo Spire" first', 'locked before the research');
  setResearch(Object.assign({}, RS, { r_repaircost: 5, r_halo: 1 }));
  rm.add({ gold: 1e6, material: 1e6, food: 1e6 });
  ok(rm.buildTower('halo', 300, 250) === null, 'Halo Spire built');
  ok(rm.buildTower('crossbow', 300, 320) === null && rm.buildTower('crossbow', 300, 180) === null && rm.buildTower('crossbow', 160, 250) === null, '3 crossbows');
  main.screen.rebuildTowers();
  const units = cm.towers;
  const H = units.find(u => u.isHalo), C = units.filter(u => !u.isHalo);
  ok(H && C.length === 3, 'units');
  cm.assignHalos();
  ok(C.every(c => c.halo.damagePct === 0), 'no buff without Empowering Halo');
  const d0 = C[0].stats().damage, s0 = C[0].stats().attackSpeed;
  setResearch(Object.assign({}, RS, { r_repaircost: 5, r_halo: 1, r_halo_block: 2, r_halo_aura: 5, r_damage: 4, r_dmg_flat: 10, r_aspd_flat: 10 }));
  cm.assignHalos();
  const buffed = C.filter(c => c.halo.damagePct > 0);
  const far = C.find(c => c.save.x === 160);
  ok(buffed.length === 2 && far.halo.damagePct === 0, 'Lv 1 spire buffs its 2 closest towers (not the far one)');
  const dmgPct = rm.buff('damage', 'crossbow');
  const c0 = buffed[0];
  const flatD = rm.buff('damageFlat', 'crossbow'), flatS = rm.buff('attackSpeedFlat', 'crossbow');
  ok(Math.abs(c0.stats().damage - (c0.lv.damage + flatD) * 1.3 * (1 + dmgPct / 100)) < 1e-6, 'base damage (level + flat research) +30% (5 x 6%), then the % buffs (' + c0.stats().damage.toFixed(1) + ')');
  ok(Math.abs(c0.stats().attackSpeed - (c0.lv.attackSpeed + flatS) * 1.2 * (1 + rm.buff('attackSpeed', 'crossbow') / 100)) < 1e-6, 'base attack speed (level + flat research) +20%');
  // shield: HP and defense from the wall, stops projectiles (boss ones too), breaks, comes back
  setResearch(Object.assign({}, RS, { r_repaircost: 5, r_halo: 1 }));
  rm.data.wallHp = rm.wallMaxHp();
  H.save.x = 420; H.save.level = 1; H.refresh();    // a Halo Spire belongs close to the wall
  clearField(); cm.shields.length = 0; cm.shieldRaised.clear(); cm.enemyShots.length = 0; cm.active = true;
  cm.spawnDemo('berserker', 1e9, 0); { const k = cm.enemies[cm.enemies.length - 1]; k.x = 1400; k.speed = 0; }   // keeps the wave going
  cm.emitHalo(H);
  let sh = cm.shieldOf(H);
  const wmax = rm.wallMaxHp(), wdef = rm.wallDef('magic');
  ok(sh && sh.max === Math.floor(wmax * 0.2) && sh.defPct === 20, 'Lv 1 shield: 20% of the wall HP and defense (' + (sh && sh.max) + ' / ' + wmax + ')');
  const fire = (dmg, boss) => { const f = cm.takeFx('impact'); cm.enemyShots.push({ f, x: H.cx + sh.r - 4, y: H.cy, tx: -1e9, tipX: 0, speed: 0, damage: dmg, type: 'magic', impact: null, boss }); };
  const w0 = rm.data.wallHp;
  ok(!H.firing, 'the crystal stays idle while nothing hits the shield');
  fire(100, true);
  cm.update(1 / 30);
  ok(H.firing, 'it flashes when the shield is hit');
  ok(cm.enemyShots.length === 0 && sh.hp === sh.max - Math.floor(100 * (1 - wdef * 0.2 / 100)) && rm.data.wallHp === w0,
     'a boss projectile hits the shield, reduced by its defense (' + (sh.max - sh.hp) + ' of 100, wall def ' + wdef + ')');
  ok(sh.state === 'loop', 'no hit animation: the shield keeps its loop');
  { const f = cm.takeFx('impact'); const hp0 = sh.hp;
    cm.enemyShots.push({ f, x: H.cx - sh.r + 6, y: H.cy, tx: -1e9, tipX: 0, speed: 0, damage: 50, type: 'magic', impact: null, boss: false });
    cm.update(1 / 30);
    ok(cm.enemyShots.length === 1 && sh.hp === hp0, 'only the right part of the bubble blocks (a shot on the left side goes on)');
    cm.enemyShots.length = 0; f.node.active = false; }
  fire(1e7, false);
  cm.update(1 / 30);
  ok(sh.state === 'collapse' && !cm.shieldOf(H) && rm.data.wallHp === w0, 'too much damage: the shield breaks (the projectile is still stopped)');
  for (let i = 0; i < 20; i++) cm.update(1 / 30);
  ok(cm.shields.includes(sh), 'the collapse plays in real time, not with the game steps');
  for (let i = 0; i < 90; i++) cm.updateShieldVisuals(1 / 30);
  ok(!cm.shields.includes(sh), 'collapse over: the broken shield is gone');
  ok(ConfigMgr.towerLevel('halo', 1).sprite.shield.loop.frameTime >= 0.27, 'slow shield loop (x3)');
  const n0 = H.haloCount;
  cm.emitHalo(H);
  ok(!cm.shieldOf(H) && H.haloCount === n0 + 1, 'one shield per wave: the next activation raises none (it still counts for mending)');
  cm.startWave(rm.data.currentWave); cm.queue.length = 0;
  cm.emitHalo(H);
  ok(cm.shieldOf(H) && cm.shieldOf(H).hp === cm.shieldOf(H).max, 'the next wave raises a new one at full HP');
  setResearch(Object.assign({}, RS, { r_repaircost: 5, r_halo: 1, r_halo_block: 4 }));
  H.save.level = 3; H.refresh();
  const p3 = cm.shieldPct(H);
  ok(p3.hp === 100 && p3.def === 100, 'Lv 3 + Warding Halo 4: 100% of the wall HP and defense');
  H.save.level = 1; H.refresh();
  // over 30 s, demon fireballs: the spire keeps the wall safe while its shield stands (Spirit of Guardian: DEF in %)
  setResearch(Object.assign({}, RS, { r_repaircost: 5, r_halo: 1, r_wall_guardian: 1 }));
  clearField(); cm.shields.length = 0; cm.shieldRaised.clear(); cm.enemyShots.length = 0; cm.active = true;
  rm.data.wallHp = rm.wallMaxHp();
  cm.spawnDemo('demon', 1e6, 0);
  const dm = cm.enemies[cm.enemies.length - 1];
  dm.x = cm.wallRightX + 150; dm.y = H.cy; dm.waveResist = { types: [], value: 0 };
  delete dm.wallDamage;   // pooled enemy: drop the override of the Last Stand test
  dm.damage = 8;   // Bats throw a fireball every 0.65 s: small hits, so the shield holds for the whole test
  let hits = 0;
  for (let t = 0; t < 30; t += 1 / 30) { const w = rm.data.wallHp; cm.update(1 / 30); if (rm.data.wallHp < w) { hits++; } }
  const keep = cm.towers.splice(cm.towers.indexOf(H), 1);
  cm.shields.length = 0; cm.shieldRaised.clear();
  let hits2 = 0;
  for (let t = 0; t < 30; t += 1 / 30) { const w = rm.data.wallHp; cm.update(1 / 30); if (rm.data.wallHp < w) hits2++; }
  cm.towers.push(H);
  ok(hits2 >= 12 && hits === 0, 'fireballs: none reaches the wall behind the shield (' + hits + '), ' + hits2 + ' without the spire');
  H.save.level = 1; H.refresh(); cm.enemyShots.length = 0; cm.active = true;
  setResearch(Object.assign({}, RS, { r_repaircost: 5, r_halo: 1, r_halo_mend: 1 }));
  rm.data.wallHp = rm.wallMaxHp() - 1000;
  H.haloCount = 0;
  for (let i = 0; i < 29; i++) cm.emitHalo(H);
  ok(rm.data.wallHp === rm.wallMaxHp() - 1000, 'no mending before 30 activations');
  cm.emitHalo(H);
  ok(Math.abs(rm.data.wallHp - (rm.wallMaxHp() - 995)) < 1e-6, '30th activation: +0.5% of the missing 1000 HP');
  cm.active = false; clearField();
  rm.data.buildings = rm.data.buildings.filter(b => b.uid !== 9001);
}
// ---------------------------------------------------------------- 8. Tower Awakening
{
  console.log('8. Tower Awakening');
  ok(!ConfigMgr.techDef('r_bleed') && !ConfigMgr.techDef('r_burn'), 'Serrated Tips and Wildfire are gone');
  const masteries = ConfigMgr.research.techs.filter(t => /^r_fxm_/.test(t.id));
  ok(masteries.length === 9 && masteries.every(t => t.parent === 'r_awaken'), 'the 9 effect Masteries are under Tower Awakening');
  rm.data.buildings.push({ uid: 9002, id: 'research', level: 3, x: 0, y: 0 });
  const all = {};
  for (const t of ConfigMgr.research.techs) if (t.maxLevel > 0 && t.id !== 'r_awaken' && t.parent !== 'r_awaken') all[t.id] = t.maxLevel;
  setResearch(Object.assign({}, all, { r_chance_crystal: 4 }));
  ok(/awakening line.*1 left/.test(rm.techBlock('r_awaken') || ''), 'locked while one technology is missing (' + rm.techBlock('r_awaken') + ')');
  setResearch(Object.assign({}, all, { r_halo_block: 0, r_halo_aura: 0, r_halo_mend: 0 }));
  ok(rm.techBlock('r_awaken') === null, 'Warding / Empowering / Mending Halo are not needed (below the awakening line)');
  ok(/Tower Awakening/.test(rm.techBlock('r_fxm_shockwave') || ''), 'a Mastery needs Tower Awakening');
  setResearch(all);
  ok(rm.buff('effectChance') === 25 && rm.buff('effectChance', 'crystal') === 50 && rm.buff('effectChance', 'catapult') === 50, 'each Attunement: +25% effect chance for its tower at max (on top of Arcane Mastery 25%)');
  ok(!ConfigMgr.towerLevel('crystal', 3).effectChanceMul, 'the Crystal has no built-in chance bonus any more');
  ok(['crossbow', 'crystal', 'catapult'].every(k => ConfigMgr.techDef('r_chance_' + k).parent === 'r_effect'), 'the Attunements are under Arcane Mastery');
  ok(rm.techBlock('r_awaken') === null, 'open once every other finite technology is maxed (endless ones and Masteries aside)');
  setResearch(Object.assign({}, all, { r_awaken: 1 }));
  ok(rm.techBlock('r_fxm_shockwave') === null, 'then the Masteries open');
  const { SaveCodec } = require(B + 'core/state/SaveCodec.js');
  const mig = SaveCodec.migrateMastery({ r_fx_shockwave_2: 5, r_fx_armor_break_2: 3 });
  ok(mig.r_fxm_shockwave === 3 && !mig.r_fxm_armor_break, 'old saves: Mastery migration still finds the effect technology');
  { const T = cm.towers.find(t => !t.isHalo);
    if (T) { const TU = T.constructor; const d1 = T.makeShot().damage; TU.skillMul.damage = 2; const d2 = T.makeShot().damage; TU.skillMul.damage = 1;
      ok(Math.abs(d2 - 2 * d1) < 1e-9, 'Angel Feather (skill x2 damage) doubles the damage of the shots (' + d1 + ' -> ' + d2 + ')'); } }
  { clearField(); const prevFx = require(B + 'core/Display.js').Display.effects;
    const T = cm.towers.find(t => t.save.id === 'catapult' || t.save.id === 'crossbow');
    const e = cm.enemies.length ? null : null;
    cm.spawnDemo('berserker', 1e6, 0); const tg = cm.enemies[cm.enemies.length - 1]; tg.x = 700; tg.y = 300;
    const sh = { towerUid: 0, towerId: 'catapult', level: 1, damage: 1, damageTypes: ['physic'], explosionRange: 60, critRate: 0, critDamage: 150, effects: [], isAoe: true,
      impact: ConfigMgr.towerLevel('catapult', 3).sprite.impact };
    const mine = () => cm.fx.filter(f => f.owner === tg).length;
    cm.explode(sh, tg.x, tg.y, tg, null); cm.explode(sh, tg.x, tg.y, tg, null); cm.explode(sh, tg.x, tg.y, tg, null);
    ok(mine() === 1 && tg.hitFx, 'one hit effect per enemy, whatever the number of hits (' + mine() + ')');
    for (let i = 0; i < 60; i++) cm.update(1 / 30);
    ok(mine() === 0 && !tg.hitFx, 'the enemy can show a new one once it is over');
    ok(!ConfigMgr.towerLevel('crystal', 1).sprite.impact && ConfigMgr.towerLevel('catapult', 1).sprite.impact.path === ConfigMgr.towerLevel('catapult', 3).sprite.impact.path, 'no Crystal hit effect; one Catapult effect for every level');
    clearField(); }
  const base = rm.data.buildings.find(b => b.id === 'base');
  ok(rm.production(base).core === 1, 'the Base makes 1 Energy Core per wave');
  rm.data.buildings = rm.data.buildings.filter(b => b.uid !== 9002);
  setResearch({});
}
// ---------------------------------------------------------------- 9. late waves: status resistance, final damage reduction, Bat priority
{
  const { WaveMgr } = require(B + 'combat/WaveMgr.js');
  ok(WaveMgr.statusResist(59, false).value === 0 && WaveMgr.statusResist(60, false).value > 0 && WaveMgr.statusResist(89, false).value < 70 && WaveMgr.statusResist(90, false).value === 70 && WaveMgr.statusResist(120, false).value === 70,
     'status resistance: from wave 60, max 70% at wave 90 (' + [60, 75, 89, 90].map(w => WaveMgr.statusResist(w, false).value) + ')');
  ok(WaveMgr.finalReduce(9, false) === 0 && WaveMgr.finalReduce(10, false) === 1 && WaveMgr.finalReduce(50, false) === 20 && WaveMgr.finalReduce(54, false) <= 30 && WaveMgr.finalReduce(70, false) === 70 && WaveMgr.finalReduce(150, false) === 70, 'final damage reduction: 1% at wave 10, 20% at 50, 30% at most before 55, 70% at most after');
  setPassives(); setResearch({}); clearField();
  const e = enemy(600, 300); e.finalReduce = 40;
  cm.explode(shot('crystal', [], 100), e.x, e.y, e, null);
  const td = lost(e), ed = Math.floor(100 * cm.defenseMultiplier(e, 'magic') * 0.6);
  ok(Math.abs(td - ed) <= 1, 'final reduction 40%: tower hit x0.6 after defense (' + td + ' vs ' + ed + ')');
  const h0 = e.hp; cm.skillHit(e, 1000, { id: 'x', name: 'x' });
  ok(h0 - e.hp === 1000, 'hero skills: true damage, no final reduction (' + (h0 - e.hp) + ')');
  const SC = require(B + 'views/SkillCards.js');
  ok(SC.skillDescription('meteor_strike').indexOf('True damage') >= 0 && SC.skillDescription('p_prey').indexOf('True damage') < 0, 'damage skills carry the true damage note');
  { cm.stats.reset(1, []); const h = enemy(600, 300); h.finalReduce = 50;
    cm.explode(shot('catapult', [['heavy_impact', 10, 0]], 100), h.x, h.y, h, null);
    const hi = cm.stats.effects.heavy_impact;
    ok(hi && hi.damage > 0, 'wave stats: Heavy Impact keeps its share under the final damage reduction (' + (hi ? Math.round(hi.damage) : 0) + ' of ' + Math.round(cm.stats.totalDamage) + ')'); }
  e.finalReduce = 0;
  // Smart Crossbow: Bats first unless a standing Halo shield covers their lane
  clearField(); cm.shields.length = 0;
  const near = enemy(cm.wallRightX + 50, 200);
  cm.spawnDemo('demon', 1, 0);
  const bat = cm.enemies[cm.enemies.length - 1]; bat.x = cm.wallRightX + 600; bat.y = 300;
  const cb = { def: ConfigMgr.towerDef('crossbow'), cx: 400, cy: 300, save: { id: 'crossbow', targetMode: 'Smart' }, stats: () => ({ range: 5000, explosion: 0 }), baseDamage: () => 10 };
  ok(cm.smartTarget(cb) === bat, 'Smart Crossbow: the Bat before the enemy at the wall');
  cm.shields.push({ x: 400, y: 300, r: 100, state: 'loop', cfg: {} });
  ok(cm.smartTarget(cb) === near, 'Smart Crossbow: a shield covers the Bat lane, the enemy at the wall first');
  { cm.shields.length = 0; bat.kill(); for (let t = 0; t < 2; t += 1 / 30) cm.update(1 / 30);
    const lone = enemy(cm.wallRightX + 60, 150);   // closest to the wall, alone on its line
    const line = [0, 1, 2].map(i => enemy(1000 + i * 120, 420));   // three on one line (y 420) from the tower
    const cp = Object.assign({}, cb, { cy: 420, pierce: () => ({ maxTargets: 4, width: 24 }) });
    const t = cm.smartTarget(cp);
    ok(line.indexOf(t) >= 0, 'Smart Crossbow with Piercing Bolt: the target whose path goes through the most enemies');
    const nt = cm.smartTarget(cb); ok(nt === near || nt === lone, 'without Piercing Bolt: the enemy closest to the wall'); }
  cm.shields.length = 0; clearField();
  // Smart Catapult: the biggest crowd first, a boss only once it has done half of the way (smartBossFrom 0.5)
  { const boss = enemy(cm.wallRightX + 40, 300); boss.boss = true; boss.maxHp = boss.hp = 1e6;
    const crowd = [0, 1, 2, 3].map(i => enemy(cm.wallRightX + 700 + i * 10, 250 + i * 10));
    const cp = { def: ConfigMgr.towerDef('catapult'), cx: 300, cy: 300, save: { id: 'catapult', targetMode: 'Smart' }, stats: () => ({ range: 5000, explosion: 80 }), baseDamage: () => 10 };
    const t = cm.smartTarget(cp);
    ok(t === boss, 'Smart Catapult: a boss past half of the way before the crowd');
    boss.x = cm.wallRightX + (ConfigMgr.tower.battlefield.worldWidth - cm.wallRightX) * 0.6;   // 40% of the way done
    ok(crowd.indexOf(cm.smartTarget(cp)) >= 0, 'Smart Catapult: a boss before half of the way counts as one enemy, the crowd first'); clearField(); }
  // Undead Mage: always 2x the speed of the Lich King boss
  { const plan = WaveMgr.preview(120); const L = plan.rows.find(r => r.entry.boss && r.entry.enemyId === 'lich'), M = plan.rows.find(r => r.entry.enemyId === 'undeadmage');
    const sp = r => CombatManager.spawnStats(r.entry, 120, () => 0).moveSpeed;
    ok(L && M && Math.abs(sp(M) - 2 * sp(L)) < 0.01, 'Undead Mage speed = 2x the Lich boss at wave 120 (' + (M && sp(M)).toFixed(1) + ' / ' + (L && sp(L)).toFixed(1) + ')'); }
}
// ---------------------------------------------------------------- 10. Halo Spire mending out of combat
{
  const keepT = rm.data.towers; const keepR = Object.assign({}, rm.data.research);
  rm.data.towers = [{ uid: 9901, id: 'halo', level: 3, x: 400, y: 200 }, { uid: 9902, id: 'halo', level: 1, x: 400, y: 300 }];
  rm.data.research.r_halo_mend = 1; rm.buffs.invalidate();
  const max = rm.wallMaxHp(); rm.data.wallHp = max - Math.floor(max / 2); rm.wall.haloMendAfterWave();
  ok(rm.data.wallHp === max - Math.floor(max / 2) + Math.floor(max * 0.15) + Math.floor(max * 0.05), 'out of combat: Lv 3 +15% of the max HP, Lv 1 +5% (' + (rm.data.wallHp - max) + ')');
  rm.data.research.r_halo_mend = 0; rm.buffs.invalidate(); rm.data.wallHp = max - 500; rm.wall.haloMendAfterWave();
  ok(rm.data.wallHp === max - 500, 'no Mending Halo research: no mending');
  rm.data.towers = keepT; rm.data.research = keepR; rm.buffs.invalidate(); rm.data.wallHp = max;
}
// ---------------------------------------------------------------- 11. mutants and the wall hit cap
{
  const { WaveMgr } = require(B + 'combat/WaveMgr.js');
  let n = 0, m = 0, sw = null;
  for (let i = 0; i < 20; i++) for (const e of WaveMgr.build(40).entries) { if (e.boss) continue; n++; if (e.mutant) { m++; sw = e; } }
  ok(m / n > 0.02 && m / n < 0.07 && sw.mutant === 'swift' && sw.scale > 1.3, 'mutants: about 4% of the enemies, Swift Mutant bigger (' + (m / n * 100).toFixed(1) + '%)');
  ok(!WaveMgr.build(3).entries.some(e => e.mutant), 'no mutant before wave 5');
  setPassives(); setResearch({}); clearField(); ConfigMgr.waves.wallHitCap = WALLCAP;
  cm.active = true; cm.lastStandTime = 0; cm.bulwarkTime = 0; cm.barrierCharges = 0;
  const max = rm.wallMaxHp(); rm.data.wallHp = max;
  if (WALLCAP) {
    cm.wallHit(1e6, 'physic', 300, ''); ok(max - rm.data.wallHp === Math.floor(max * WALLCAP.pct / 100), 'wall hit cap: a normal hit takes at most ' + WALLCAP.pct + '%');
    rm.data.wallHp = max; cm.wallHit(1e6, 'physic', 300, 'mutant'); ok(max - rm.data.wallHp === Math.floor(max * WALLCAP.mutantPct / 100), 'mutant hit at most ' + WALLCAP.mutantPct + '%');
    rm.data.wallHp = max; cm.wallHit(1e6, 'physic', 300, 'boss'); ok(max - rm.data.wallHp === Math.floor(max * WALLCAP.bossPct / 100), 'boss hit at most ' + WALLCAP.bossPct + '%');
  }
  // wall defense: DEF points off each hit, DEF % with Spirit of Guardian
  setResearch({ r_walldef: 5 }); rm.data.wallHp = max;
  cm.wallHit(300, 'physic', 300, ''); ok(max - rm.data.wallHp === 300 - 65, 'DEF 50 + 15: a hit of 300 takes 235 (' + (max - rm.data.wallHp) + ')');
  setResearch({ r_walldef: 5, r_wall_guardian: 1 }); rm.data.wallHp = max;
  cm.wallHit(300, 'physic', 300, ''); ok(max - rm.data.wallHp === 105, 'Spirit of Guardian: DEF 65 = -65%, 300 -> 105 (' + (max - rm.data.wallHp) + ')');
  setResearch({});
  // enemy damage: base + flat add per wave (+6 below 50, +200 at 50, +20 below 100, +90 below 150, +160 after), boss x4, mutant x1 -> x2 (waves 20-40)
  { const add = WaveMgr.damageAdd; ok(add(1) === 0 && add(2) === 6 && add(49) === 288 && add(50) === 488 && add(51) === 508 && add(100) === 1558 && add(150) === 6128, 'damage add: 0 / 6 / 288 / +200 at 50 / 508 / 1558 / 6128 (' + [add(2), add(100), add(150)] + ')');
    const st = (e) => CombatManager.spawnStats(e, 50, () => 0);
    const plan = WaveMgr.preview(50); const b = plan.rows.find(r => r.entry.enemyId === 'berserker' && !r.entry.mutant), m = plan.rows.find(r => r.entry.mutant), bo = plan.rows.find(r => r.entry.boss);
    const base = (id) => ConfigMgr.enemyDef(id).damage;
    ok(st(b.entry).damage === base('berserker') + 488, 'wave 50 Berserker: ' + st(b.entry).damage);
    ok(st(m.entry).damage === (base(m.entry.enemyId) + 488) * 2, 'wave 50 mutant x2 (x1 -> x2 over waves 20-40, add included): ' + st(m.entry).damage);
    ok(st(bo.entry).damage === Math.round((base('lich') + 488 * ConfigMgr.enemyDef('lich').damagePerWave) * 4), 'Lich boss x4 with its share of the add: ' + st(bo.entry).damage); }
  rm.data.wallHp = max; cm.active = false;
}
// ---------------------------------------------------------------- 12. Crystal of Life tier, Ballista, Halo Overload, Runic Plating
{
  const { WaveMgr } = require(B + 'combat/WaveMgr.js');
  const { TowerUnit } = require(B + 'combat/TowerUnit.js');
  const keepT = rm.data.towers, keepR = Object.assign({}, rm.data.research), keepC = rm.data.resources.crystal;
  setPassives(); setResearch({}); clearField();
  const keepB = rm.data.buildings.slice(); if (rm.labLevel < 3) rm.data.buildings.push({ uid: 9003, id: 'research', level: 3, x: 0, y: 0 });
  // hidden tier: only with a Crystal of Life (or one of its technologies researched); never needed by the Awakening
  rm.data.resources.crystal = 0;
  const t5 = ConfigMgr.techDef('r_ballista');
  ok(rm.research.hidden(t5) && /Crystal of Life/.test(rm.techBlock('r_ballista') || ''), 'Tier 4 hidden without a crystal (' + rm.techBlock('r_ballista') + ')');
  rm.data.resources.crystal = 3;
  ok(!rm.research.hidden(t5), 'shown with a crystal');
  ok(!rm.research.missingForAll('r_awaken').some(t => rm.research.constructor.outsideAwakening(t)), 'Awakening does not need the Crystal of Life tier');
  const c = rm.techCost('r_pdef_4'); ok(c.crystal === 2 && c.core === 3 && !c.gold, 'costs crystals + cores (' + JSON.stringify(c) + ')');
  { const all = id => { const out = []; for (let l = 0; l < ConfigMgr.techDef(id).maxLevel; l++) { setResearch({ [id]: l }); const k = rm.techCost(id); out.push(k.crystal + '/' + k.core); } setResearch({}); return out.join(' '); };
    ok(all('r_pdef_4') === '2/3 3/4 4/6 6/9 8/14', 'Piercing IV: crystals and cores x1.5 per level (' + all('r_pdef_4') + ')');
    ok(all('r_fxt_heavy_impact') === '3/3 5/4 7/6', 'Relentless Impact: 3/5/7 crystals (' + all('r_fxt_heavy_impact') + ')');
    ok(ConfigMgr.research.techs.filter(t => t.tier === 4).every(t => { for (let l = 0; l < t.maxLevel; l++) { setResearch({ [t.id]: l }); if (!(rm.techCost(t.id).crystal >= 1)) return false; } setResearch({}); return true; }), 'every Tier 4 level costs at least 1 Crystal of Life');
    ok(all('r_ballista') === '4/6', 'Ballista: 4 crystals + 6 cores (' + all('r_ballista') + ')'); }
  // Energy Cores of a boss: 2 + floor(wave / 50), +3 from wave 70 (the Lich King too)
  { P(); const keep = cm.wave, c0 = rm.data.resources.core || 0;
    const core = w => { cm.wave = w; const L = enemy(1500, 300, { id: 'lich' }); L.boss = true; const before = rm.data.resources.core || 0; cm.onEnemyKilled(L); return (rm.data.resources.core || 0) - before; };
    ok(core(69) === 3 && core(70) === 6 && core(100) === 7, 'boss cores: 3 at wave 69, 6 at 70, 7 at 100 (Lich King)');
    cm.wave = keep; rm.data.resources.core = c0; clearField(); }
  // Halo Awakening: +40% of the wall max HP per level on every Halo shield (HP only)
  { const hu = { lv: ConfigMgr.towerLevel('halo', 3), eq: () => ({}) }; setResearch({});
    const p0 = cm.shieldPct(hu); setResearch({ r_halo_awakening: 3 }); const p3 = cm.shieldPct(hu);
    ok(p3.hp - p0.hp === 120 && p3.def === p0.def, 'Halo Awakening Lv 3: shield +120% of the wall HP, same defense (' + p0.hp + ' -> ' + p3.hp + ')'); setResearch({}); }
  // Runic Plating: wall def above 70, at most 80
  setResearch({ r_walldef: 10, r_walldef_2: 5 });
  ok(rm.wallDef('physic') === 90, 'Wall Plating 80 + Runic Plating 10 = 90 (' + rm.wallDef('physic') + ')');
  // Ballista: unlock, slots only, outside the tower limit, 2 at most, no Move
  rm.data.state = 'Preparation'; rm.data.towers = []; rm.add({ gold: 1e7, material: 1e7, food: 1e7 });
  const slots = ConfigMgr.tower.battlefield.ballistaSlots;
  ok(/Ballista/.test(rm.buildTower('ballista', slots[0].x, slots[0].y) || ''), 'Ballista locked before its research');
  setResearch({ r_ballista: 1 });
  ok(rm.buildTower('ballista', 300, 250) === 'Build it on a free Ballista slot', 'not in the defense area');
  ok(rm.buildTower('ballista', slots[0].x, slots[0].y) === null && rm.buildTower('ballista', slots[1].x + 2, slots[1].y) === null, '2 Ballistas on the slots');
  ok(rm.buildTower('ballista', slots[2].x, slots[2].y) === null && rm.buildTower('ballista', slots[0].x, slots[0].y) === 'Build it on a free Ballista slot', '3 slots, no fourth one');
  ok(rm.towerCount === 0 && rm.data.towers.length === 3, 'not counted in the tower limit');
  ok(rm.moveTower(rm.data.towers[0].uid, slots[1].x, slots[1].y + 50) === 'A Ballista stays on its slot', 'cannot be moved');
  // combat: mutant first, true damage 100% max HP (final reduction ignored), boss 10% less the Gift, shots per wave
  const B1 = new TowerUnit(new cc.Node(), rm.data.towers[0]);
  ok(Math.abs(B1.scale - ConfigMgr.tower.battlefield.towerScale * 1.5) < 1e-9 && Math.abs(B1.weaponScale - 1.8) < 1e-9, 'base x1.5, weapon x2.7 of the other towers');
  cm.towers.push(B1); cm.wave = 120; cm.active = true; cm.startWave(120); cm.queue.length = 0;
  ok(B1.shotsLeft === Infinity, 'no shot limit');
  ok(Math.abs(B1.stats().attackSpeed - 0.1) < 1e-9, 'Lv 1: 0.1 shot / s');
  setResearch({ r_ballista: 1, r_aspd: 10, r_aspd_flat: 10 }); B1.refresh && B1.refresh();
  ok(Math.abs(B1.stats().attackSpeed - (0.1 + 0.05 * 10 * 0.1) * (1 + ConfigMgr.techDef('r_aspd').valuePerLevel * 10 / 100)) < 1e-9, 'attack speed % research applies, Quick Hands at 10% (+0.05 at Lv 10: ' + B1.stats().attackSpeed.toFixed(3) + ')');
  { const a0 = B1.stats().attackSpeed; B1.halo.attackSpeedPct = 50; B1.statCache = null; const a1 = B1.stats().attackSpeed; B1.halo.attackSpeedPct = 0; B1.statCache = null;
    ok(Math.abs(a1 - a0) < 1e-12, 'Ballista: no Halo Spire attack speed buff'); }
  { const st = CombatManager.spawnStats(WaveMgr.entryMaker(120).entry(0, 'demon', null, 1, false), 120, () => 0);
    ok(st.damage === Math.round(ConfigMgr.enemyDef('demon').damage + WaveMgr.damageAdd(120) * 0.5), 'Flying Demon: half of the damage add (' + st.damage + ')'); }
  setResearch({ r_ballista: 1 });
  const n1 = enemy(1500, 300, { hpMul: 1000 }); n1.finalReduce = 70;
  ok(cm.selectTarget(B1) === null, 'no mutant / boss: the Ballista holds its shots');
  const mu = enemy(1700, 300, { hpMul: 1000 }); mu.mutant = 'swift'; mu.finalReduce = 70; mu.physicDef = 90;
  const bo = enemy(1200, 300, { hpMul: 50000, boss: true }); bo.gift = Math.round(WaveMgr.giftFromDeath(120, true)); bo.finalReduce = 70;
  ok(cm.selectTarget(B1) === mu, 'mutant first (even behind the boss)');
  const shotOf = (t) => ({ towerUid: t.uid, towerId: 'ballista', level: 1, damage: 0, damageTypes: [], explosionRange: 0, critRate: 0, critDamage: 0, effects: [], isAoe: false, maxHpPct: { pct: 100, bossPct: ConfigMgr.towerLevel('ballista', 1).bossMaxHpPct } });
  cm.explode(shotOf(B1), mu.x, mu.y, mu, null);
  ok(!mu.alive, 'a bolt kills a mutant (100% max HP, through DEF 90 and 70% final reduction)');
  const h0 = bo.hp; cm.explode(shotOf(B1), bo.x, bo.y, bo, null);
  ok(h0 - bo.hp === Math.floor(bo.maxHp * 0.06 * (1 - bo.gift / 100)), 'boss: 6% max HP less the Gift ' + bo.gift + '% (' + (h0 - bo.hp) + ')');
  ok(cm.selectTarget(B1) === bo, 'then the boss');
  { const fw = ConfigMgr.tower.battlefield.worldWidth - cm.wallRightX, bx = bo.x;
    const mu3 = enemy(cm.wallRightX + 100, 260); mu3.mutant = 'swift';
    bo.x = cm.wallRightX + fw * 0.5; ok(cm.selectTarget(B1) === mu3, 'Ballista: a boss at half of the way after the mutants');
    bo.x = cm.wallRightX + fw * 0.3; ok(cm.selectTarget(B1) === bo, 'Ballista: a boss past 2/3 of the way before the mutants');
    bo.x = bx; mu3.kill(); }
  B1.shotsLeft = 0; ok(cm.selectTarget(B1) === null, 'no shot left: no target');
  B1.shotsLeft = Infinity;
  // Two Ballistas aim at the same mutant: the first bolt reserves its kill, the second one shoots another target
  { clearField(); cm.projectiles.length = 0;
    rm.data.towers.push({ uid: 9951, id: 'ballista', level: 1, x: slots[1].x, y: slots[1].y });
    const B2 = new TowerUnit(new cc.Node(), rm.data.towers[rm.data.towers.length - 1]); cm.towers.push(B2);
    const m1 = enemy(1500, 300), m2 = enemy(1700, 250); m1.mutant = 'swift'; m2.mutant = 'swift'; m1.baseSpeed = m2.baseSpeed = 0;
    B1.target = B2.target = m1; B1.cooldown = B2.cooldown = 0;
    let n = 0; for (let t = 0; t < 4 && n < 2; t += 1 / 30) { B1.update(1 / 30, cm); B2.update(1 / 30, cm); n = cm.projectiles.length; }
    const at = cm.projectiles.map(p => p.target);
    ok(n === 2 && at.indexOf(m1) >= 0 && at.indexOf(m2) >= 0, 'two Ballistas aiming at one mutant: one bolt each on two mutants (' + at.map(e => e === m1 ? 'm1' : e === m2 ? 'm2' : '?') + ')');
    cm.projectiles.length = 0; cm.towers.splice(cm.towers.indexOf(B2), 1); rm.data.towers.pop(); clearField(); }
  // Undead Mage: "mutate" turns the nearest walking enemies into mutants (x4 damage after wave 100), Ballista shoots them first
  { clearField(); cm.active = true;
    const mage = enemy(1500, 300, { id: 'undeadmage' }); mage.baseSpeed = 0;
    const near = enemy(1520, 300, { id: 'berserker' }), far = enemy(1900, 300, { id: 'berserker' }), mu2 = enemy(1300, 300, { id: 'tank' });
    mu2.mutant = 'swift'; const d0 = near.damage, h0n = near.maxHp;
    const sp = mage.def.spells.find(x => x.type === 'mutate');
    cm.wave = 120; cm.mutateSpell(mage, sp);
    ok(near.empowered && near.mutant === 'swift' && near.damage === Math.round(d0 * 3) && near.maxHp === h0n * 6, 'mutate: nearest Berserker -> mutant, damage x3 at wave 120 (' + near.damage + ')');
    ok(far.empowered && !mage.mutant, 'wave 120: 3 enemies (here the 2 Berserkers; never itself, never a mutant already)');
    ok(cm.selectTarget(B1) === near, 'Ballista: the empowered enemy closest to the wall before the other mutant');
    // summon on death: summon animation, then the spell, then death; minions x2 speed, immune to every status
    const n0 = cm.enemies.length; mage.kill();
    for (let t = 0; t < 3; t += 1 / 30) cm.update(1 / 30);
    const minions = cm.enemies.filter(e => e.immuneAll);   // the fast Firebugs may already be on the wall
    ok(minions.length === 15, 'on death at wave 120: 15 minions (' + minions.length + ')');
    ok(minions.every(e => e.def.id !== 'undeadmage' && e.isImmune('stun') && e.isImmune('slow')), 'minions: no Undead Mage, immune to every status');
    { const si = mage.def.spells.findIndex(x => x.type === 'summon');
      const mx = w => CombatManager.spawnStats(WaveMgr.entryMaker(w).entry(0, 'undeadmage', null, 1, false), w, () => 0).spellMax[si];
      ok(mx(60) === 2 && mx(69) === 2 && mx(70) === 3 && mx(99) === 3 && mx(100) === 4 && mx(130) === 4, 'summons per Undead Mage: 2 / 3 / 4 before wave 70 / 100 / after');
      for (const m of minions) m.kill(); for (let t = 0; t < 2; t += 1 / 30) cm.update(1 / 30);
      const m2 = enemy(1500, 300, { id: 'undeadmage' }); m2.baseSpeed = 0; m2.spellMax[si] = 2; m2.spellCasts[si] = 2; m2.kill();
      for (let t = 0; t < 3; t += 1 / 30) cm.update(1 / 30);
      ok(!cm.enemies.some(e => e.immuneAll && e.alive), 'a mage that used all its summons summons nothing on death'); }
    ok(WaveMgr.mageShare(49) === 0 && WaveMgr.mageShare(50) === 2 && WaveMgr.mageShare(70) === 4 && WaveMgr.mageShare(114) === 4 && WaveMgr.mageShare(115) === 8 && WaveMgr.mageShare(130) === 8, 'Undead Mage share 2 / 4 / 8 % from wave 50 / 70 / 115');
    ok(WaveMgr.mageExtra(109) === 0 && WaveMgr.mageExtra(110) === 2 && WaveMgr.mageExtra(114) === 2 && WaveMgr.mageExtra(115) === 4, 'from wave 110: +2 Undead Mages, +2 more every 5 waves (fixed number)');
    { const id = ConfigMgr.waves.undeadMage.enemyId, r = Math.random; Math.random = () => 0.99;   // no random Mage, no mutant
      const n = WaveMgr.build(116).entries.filter(e => e.enemyId === id).length; Math.random = r;
      ok(n === 4, 'wave 116 without the random share: 4 extra Undead Mages (' + n + ')'); }
    { const mm = w => WaveMgr.mutantDamageMul(WaveMgr.mutantDef('swift'), w);
      ok(mm(10) === 1 && mm(20) === 1 && mm(30) === 1.5 && mm(40) === 2 && mm(70) === 2 && mm(100) === 2 && mm(110) === 2 && mm(120) === 3 && mm(130) === 4 && mm(150) === 4, 'mutant damage x1 until 20, x2 at 40, x2 until 110, x3 at 120, x4 from 130'); }
    ConfigMgr.waves.blessing = BLESS;
    ok(WaveMgr.blessingPct(29) === 4 && WaveMgr.blessingPct(30) === 0, 'Blessing of Goddess: 4% until wave 29');
    { const w0 = cm.wave, max = rm.wallMaxHp(); cm.wave = 20; rm.data.wallHp = max; cm.lastStandTime = 0; cm.bulwarkTime = 0; cm.barrierCharges = 0;
      cm.wallHit(1e6, 'physic', 300, 'boss'); ok(max - rm.data.wallHp === Math.floor(max * 0.04), 'wave 20: a huge hit takes 4% of the wall (' + (max - rm.data.wallHp) + ')');
      cm.wave = 30; rm.data.wallHp = max; cm.wallHit(1e6, 'physic', 300, 'boss'); ok(rm.data.wallHp < max * 0.5 || cm.lastStandTime > 0, 'wave 30: no blessing');
      cm.wave = w0; rm.data.wallHp = max; cm.lastStandTime = 0; }
    ConfigMgr.waves.blessing = null;
    ok(WaveMgr.isBossWave(90) && !WaveMgr.isBossWave(95) && WaveMgr.isBossWave(100) && !WaveMgr.isBossWave(101) && WaveMgr.isBossWave(102), 'boss waves: every 10, from wave 100 every 2');
    ok(WaveMgr.bossCount(102, null) === 1 && WaveMgr.bossCount(120, null) === 2 && WaveMgr.bossCount(140, null) === 3, 'bosses: +1 every 20 waves from 100');
    const p = WaveMgr.build(140), bt = p.entries.filter(e => e.boss).map(e => e.time), last = Math.max(...p.entries.map(e => e.time));
    ok(bt.length === 3 && bt[0] < last * 0.25 && bt[2] > last * 0.75, '3 bosses spread over the wave (' + bt.map(Math.round) + ' / ' + Math.round(last) + ')');
    clearField(); cm.enemyShots.length = 0; cm.summons.length = 0; }   // minion fireballs still flying
  // Focus Fire: the enemy of the tapped area nearest to its centre first, the usual mode when there is none
  { clearField(); cm.focus = null;
    const X = new TowerUnit(new cc.Node(), { uid: 9960, id: 'crossbow', level: 1, x: 400, y: 250, targetMode: 'First' });
    const near = enemy(560, 250), far = enemy(760, 260), far2 = enemy(800, 300);
    ok(cm.selectTarget(X) === near, 'Focus Fire off: First = closest to the wall');
    cm.focus = { x: 800, y: 295 }; X.target = near; X.focusTimer = 0;
    ok(cm.selectTarget(X) === far2 && cm.shouldRetarget(X), 'Focus Fire: the enemy nearest to the tapped point, and the tower turns to it');
    cm.focus = { x: 1500, y: 250 };
    ok(cm.selectTarget(X) === near, 'nothing in the area: the usual mode');
    cm.focus = { x: 560, y: 250 };
    ok(cm.selectTarget(B1) === null, 'Ballista: a normal enemy in the area is not a target');
    cm.focus = null; clearField(); }
  // Halo Overload: a broken shield rises again once per wave, 5 s later
  setResearch({ r_repaircost: 5, r_halo: 1, r_halo_overload: 1 });
  const H = new TowerUnit(new cc.Node(), { uid: 9950, id: 'halo', level: 1, x: 420, y: 250, targetMode: 'First' });
  cm.towers.length = 0; cm.towers.push(H); cm.shields.length = 0; cm.startWave(120); cm.queue.length = 0;
  rm.data.wallHp = rm.wallMaxHp(); clearField();
  cm.spawnDemo('berserker', 1e9, 0); { const k = cm.enemies[cm.enemies.length - 1]; k.x = 1400; k.speed = 0; k.baseSpeed = 0; }   // keeps the wave going
  cm.active = true;
  cm.emitHalo(H); let s1 = cm.shieldOf(H);
  const fire = (dmg) => { const f = cm.takeFx('impact'); cm.enemyShots.push({ f, x: H.cx + s1.r - 4, y: H.cy, tx: -1e9, tipX: 0, speed: 0, damage: dmg, type: 'magic', impact: null, boss: true }); };
  fire(1e9); cm.update(1 / 30);
  ok(!cm.shieldOf(H) && cm.overloadAt.has(H), 'shield broken: Overload counts down');
  cm.emitHalo(H); ok(!cm.shieldOf(H), 'not before 5 s');
  for (let t = 0; t < 5 + H.stats().interval + 0.1; t += 1 / 30) cm.update(1 / 30);   // next activation after 5 s
  ok(!!cm.shieldOf(H) && cm.shieldOf(H).hp === cm.shieldOf(H).max, 'after 5 s the spire raises it again at full HP (next activation)');
  s1 = cm.shieldOf(H); fire(1e9); cm.update(1 / 30);
  for (let t = 0; t < 8; t += 1 / 30) cm.update(1 / 30);
  ok(!cm.shieldOf(H) && !cm.overloadAt.has(H), 'only once per wave');
  // Sharp Eye preview: counts without rolling the wave, boss row
  const pv = WaveMgr.preview(100);
  ok(pv.rows.some(r => r.entry.boss && r.count === 2 && r.exact) && pv.rows.some(r => r.entry.mutant), 'Sharp Eye preview: the 2 bosses of wave 100 and mutant rows');
  cm.towers.length = 0; clearField(); cm.active = false; cm.shields.length = 0; cm.enemyShots.length = 0;
  // saves before version 8: the towers move 140 px right with the field; a Ballista stays on its slot
  { const bf = ConfigMgr.tower.battlefield; bf.constructionArea.x = 255; bf.wall.x = 609;
    const raw = JSON.parse(JSON.stringify(rm.data)); raw.saveVersion = 7;
    raw.towers = [{ uid: 501, id: 'crossbow', level: 1, x: 200, y: 250, targetMode: 'First' }];
    const d7 = SaveCodec.parse(raw).data; ok(d7.towers[0].x === 340, 'v7 save: tower x 200 -> 340 (' + d7.towers[0].x + ')');
    raw.saveVersion = 8; raw.towers = [{ uid: 502, id: 'ballista', level: 2, x: slots[1].x, y: slots[1].y }, { uid: 503, id: 'ballista', level: 1, x: 0, y: 0 }, { uid: 504, id: 'ballista', level: 1, x: 0, y: 0 }, { uid: 505, id: 'ballista', level: 1, x: 0, y: 0 }];
    const d8 = SaveCodec.parse(raw).data.towers; ok(d8.length === 3 && d8[0].y === slots[1].y && d8[1].y === slots[0].y && d8[2].y === slots[2].y, 'Ballistas loaded on free slots, a fourth one dropped');
    bf.constructionArea.x = 115; bf.wall.x = 469; }
  rm.data.towers = keepT; rm.data.buildings = keepB; rm.data.research = keepR; rm.data.resources.crystal = keepC; rm.buffs.invalidate(); rm.data.wallHp = rm.wallMaxHp();
}
console.log('EFFECTS TEST PASSED (' + passed + ' checks)');
