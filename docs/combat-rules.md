# Combat rules

Exact formulas of a battle: tower stats, damage, effect chance, enemy defense, rewards and the wall. Part of the [Castle Defense documentation](README.md).

## Tower stats

Flat bonuses are added to the value of the tower level first, then the % bonuses multiply the result
(`TowerUnit.stats`). Research and hero buffs of the same kind are added together before they are used.

| Stat | Formula |
|---|---|
| Damage | (level damage + flat damage) × (1 + Halo %) × (1 + damage %) × active skill (Angel Feather ×2) |
| Attack speed | (level speed + flat speed) × (1 + Halo %) × (1 + attack speed %) × active skill (Buff Arrow ×2) |
| Attack range | (level range + flat range) × (1 + range %); the Halo Spire radius is fixed |
| Explosion radius | level radius × (1 + explosion %) (the Crossbow radius is fixed) |
| Crit rate / crit damage | level value + research + heroes (crit rate 100% at most) |

- Flat damage: *Hardened Tips* (+20 per level, +200 at max), *Masterwork Ammunition* (+5 per level, endless) and
  hero flat damage. Damage %: *Sharpened Ammunition* and hero buffs.
- Halo %: *Empowering Halo*, on the whole base (level value + flat bonuses).
- The Halo Spire itself uses the attack speed formula for its activations (flat and % attack speed research apply).
- Example: a Lv 3 Catapult (230) with +100 flat and +30% damage hits for (230 + 100) × 1.3 = 429 before defense.

## Damage of a hit

Every tower hit goes through one pipeline (`DamagePipeline.computeDamage`):

1. **Dodge:** enemies with the dodge ability may avoid the hit ("MISS").
2. **Base damage** = tower damage (above) × the hit share (100% for a normal hit; less for a chain jump).
3. **Effective defense** = enemy defense × 2 − reductions (*Armor / Spell Piercing*, Armor Break, heroes).
   It can go below 0: the enemy then takes more damage. Multiplier = 1 − effective defense / 100.
4. **Damage types:** a tower with two types (Catapult) computes both and keeps the higher one.
5. **Marks:** Hunter's Mark and Grievous Wound (Crossbow damage, its effect damage too) and Arcane Vulnerability
   (magic) add their % per stack; the wave statistics show each one apart.
6. **Enemy abilities:** physical damage reduction, area damage reduction (area shots only).
7. **Passives:** Aftershock (7 s after a Shockwave stun). Bitter Cold raises the Crystal effect damage (step 5, with
   the Arcane Vulnerability stacks) for 8 s after a slow.
8. **Effect bonus** is added: Heavy Impact (its flat bonus after defense, or its share of the max HP), Hunter's
   Instinct (share of the current HP at full Hunter's Mark stacks), Focus Takedown (2% of the max HP per mark stack);
   for the Crossbow this bonus is raised by its marks too.
9. **Critical hit:** a roll on the crit rate; a crit multiplies everything by the crit damage
   (Exposed passive: +50% crit damage for 7 s after an Armor Break).
10. Round down, at least 1.
11. **Final damage reduction** of the wave (from wave 10, see How waves scale): the result × (1 − reduction %),
    at least 1. Damage over time and effect damage get it too; hero skills do not (true damage). A spell shield
    (Lich) absorbs the damage first.

**Other damage:**
- **Effect damage** (Chain Lightning, Shockwave and other flat effect damage): goes through defense (best of the
  tower's damage types), never crits. The flat Heavy Impact bonus also goes through defense, then it is added to the
  hit (so it can crit with it). Flat effect damage is ×1.5 on Lv 2 towers and ×2 on Lv 3 towers.
- **Damage over time** (Grievous Wound, Burn): goes through defense, never crits.
- **Damage based on HP** (Heavy Impact Mastery, Hunter's Instinct, stun-immune hit; Focus Takedown, Hemorrhage,
  Arcane Rupture and Arcane Storm have no limit): bosses take 1/3 of it (`effects.json` "bossPercentHpMul"), and it is never more than 4× the damage of the hit
  that caused it (10× for the Crossbow, no limit for the Catapult; "percentHpCapHitMul" / "percentHpCapByTower"). That hit damage is the
  full tower damage before defense: base (level + flat research, Masterwork included) × Halo × damage %.
  Heavy Impact Mastery has no limit (an effect "capHitMul" would limit it to that many base hits) and uses its own
  boss share ("bossMul": 30%, up to 100% with Crushing Weight).
- **Sky Hunter** (passive): every Crossbow hit on a flying enemy (its target and every enemy a Piercing Bolt goes
  through) also deals 10% of its max HP as true damage (skills.json `p_deep_cuts` "flyingMaxHpPct"): no defense, no
  final reduction, no crit, no mark bonus; Gift from Death applies. It is damage, not a status, so the Undead Mage
  minions (immune to every status) take it too.
- **Hero skills:** true damage, a share of the max HP (bosses take half), +*Arcane Amplifier* %; no defense,
  no final damage reduction, no crit. Their description says so ("True damage: ignores every defense and damage
  reduction").

**Explosions:** a shot hits its target and every enemy whose center is inside the explosion radius; damage and
crits are rolled for each enemy. The Crossbow radius is fixed (explosion research does not apply).

**Hit effects:** the Crossbow and the Catapult show one hit effect (the same for every level) where the shot lands;
an enemy shows at most one at a time, and a new one starts only when the last one is over. The Crystal has no hit
effect (its explosion ring shows the hit).

## Special effect chance

The chance of an effect on each hit = its two chance technologies (+5% per level, 50% at most) + *Arcane Mastery*
(all towers, +25% at max) + the tower's *Attunement* (+25% at max) + hero effect-chance buffs, **100% at most**.
The tower Info window shows where the chance comes from. Some effects have a cooldown per tower.

**Status effects** (slow, stun, bleed, burn, armor break, marks) have a duration and a stacking rule (replace if
stronger, refresh, or stack). Enemies may resist them:
- some enemies resist some effects (`enemy.json` "statusEffectResistance");
- from wave 60 every enemy gets +2.3% resistance per wave to stun, slow, bleed, marks and armor break (70% from
  wave 90, bosses +20% more, 95% at most in total; `waves.json` "statusResistance");
- Grievous Wound, Hunter's Mark and Armor Break: only the first one can be resisted (an enemy that already has it gets every new stack or refresh). Stun: a short immunity follows every stun.
- *Lingering Frost* / *Concussion* make slows / stuns last longer.

## Enemy defense

Enemy defense grows by +5 every 6 waves from wave 10 (70 at most, bosses +10 and 90 at most;
`waves.json` "defenseGrowth"). The panel at the top left of the battlefield shows the defense of the wave.

## Gold, cores and the end of a wave

- **Gold per kill** = (enemy gold + flat kill gold) × (1 + kill gold %); bosses give ×8.
- **Energy Cores:** each boss killed (the Lich King too) drops `2 + floor(wave / 50)`, +3 from wave 70; the Base makes 1 after every wave. A boss that
  reaches the wall dies **without** dropping cores.
- A wave ends when every enemy is dead or has reached the wall. After it: building production, wall regen
  (*Self-Mending Stone*, then the Halo Spires' out-of-combat mending), then the "Wave cleared" window
  (`prefabs/popups/WaveStats`, `views/WaveStatsWindow.ts`):
  - **Battle Summary**: gold from kills, Energy Cores from bosses, Crystals of Life (Gift from Death).
  - **Info card**: production of the buildings (with icons), the autosave line, then time, kills and damage dealt.
  - **Towers table**: one row per tower type (with its picture) plus Skills, showing count, damage, share of the
    damage, shots and hit rate.
  - **Effects table**, every row shown (the whole window scrolls): the damage sources, meaning one *Normal hits* row per
    tower type plus every effect and skill, each with triggered, resisted, damage and share.
  - The rows are grouped by tower. A group row shows the tower picture, the number of effects, the tower's total
    damage, its share and a bar. Tap it to collapse or expand the group; the choice is kept until the game is closed.
  - In a group, the damage rows come first (biggest first). The rows that deal no damage (they only count the times
    a status landed or was resisted) are dimmed and come last.
  - Tap an effect row to see a tooltip: what the effect does (its tower effect, hero passive, skill or tower text from
    the configs) and what the row counts. Tap it again, tap the tooltip or wait 8 s to hide it.
  - The shares add up to 100%. Mark bonus rows are shown in brackets because they are part of the normal hits.
  - A bar after the share compares each source with the biggest one, in the color of its tower.
  - The 3 biggest damage sources get a gold / silver / bronze rank badge and a tinted row.
  - Resisted shows the count and the share of the tries, for example `460 (45%)`; it is red above 30%.

## The wall

- **HP:** 2500, + *Stone Blocks* (+500 per level), then × (1 + wall HP %) (*Reinforced Wall*, *Living Stone*,
  heroes). Raising the max HP also gives the new HP.
- **Defense:** physical and magic, 50 base + *Wall Plating* (+3 per level) and heroes, 80 at most, + *Runic Plating*
  (Crystal of Life research) up to 90 (Bulwark passive: ×3, 90 at most).
- **Damage taken** = enemy damage − wall defense (points). With *Spirit of Guardian* (Fortification tier 3, under
  Wall Plating) = enemy damage × (1 − wall defense / 100) instead. Rounded down, never below 0. The Halo Spire
  shields use the same rule with their own defense.
  - An enemy that touches the wall hits it once (its damage, + abilities like more damage at low HP or vs walls)
    and dies.
  - Ranged enemies (Flying Demon, Lich) shoot projectiles at it from afar; a Halo Spire shield stops them (boss
    ones too) until it breaks. Barrier Block stops whole hits.
  - Last Stand passive: the wall stays at 1 HP for a while instead of falling.
- **Repair** (preparation only): missing HP × (0.2 gold + 0.2 material), the same at every Base level
  × (1 − *Masonry Guild* discount).
- **Mending:** *Self-Mending Stone* gives back 2% of the max HP per level after each wave; *Mending Halo*
  heals during the wave.
- The game is over when the wall reaches 0 HP.
