# Defense towers

The five towers, their levels and their special effects. Part of the [Castle Defense documentation](README.md).

There are five towers, and each has 3 levels: three attack towers, the Halo Spire (a support tower) and the
Ballista (Crystal of Life research, on its own 2 slots).
- **Building:** outside, the *Build Tower* button (it also shows towers built / tower limit) opens the list of
  towers with their cost, like the Build button inside the castle; pick one, then tap a free spot.
- **Placement:** towers stand in the defense area and keep a minimum distance from each other. In grid placement they snap to a 6 x 6 grid (see [Gameplay](gameplay.md)). The field starts with
  castle ground on the left: the 2 fixed Ballista slots, then the defense area, then the wall (all moved 140 px
  right in v135; older saves move their towers with it, save version 8). Towers are drawn at `towerScale` 0.62.
- **Prefab:** every tower is `prefabs/items/Tower` (`TowerView`: Range, Body > Base + Weapon), filled by
  `combat/TowerUnit.ts` from tower.json.
- **Aiming:** each tower has a rotating weapon that turns to face its target before it fires.
- **Level cap:** a tower can never have a higher level than the Base.

| | **Crossbow** | **Crystal** | **Catapult** |
|---|---|---|---|
| Role | Fast single target | Magic area damage | Slow long-range siege |
| Damage type | Physical | Magic | Physical or magic, whichever hurts more |
| Build cost | 100 gold, 40 material | 140 gold, 60 material | 240 gold, 120 material |
| Damage (Lv 1 / 2 / 3) | 90 / 170 / 240 | 90 / 180 / 360 | 70 / 150 / 550 |
| Attacks per second | 0.75 / 1.5 / 3 | 0.375 / 0.75 / 1.5 | 0.25 / 0.5 / 1 |
| Range (px) | 384 / 461 / 553 | 384 / 461 / 553 | 600 / 750 / 900 |
| Explosion radius (px) | 20 (fixed) | 40 / 60 / 80 | 70 / 95 / 120 |
| Crit rate / crit damage | 5–25% / 175–250% | 5–25% / 175–225% | 10–40% / 200–300% |

From Lv 2 the Catapult throws its 2 loaded stones together: they fly side by side and land as one hit (same damage).
The Crossbow is strong early on. The Catapult starts weak but becomes the main damage dealer late in the game.

**Ballista** (tower.json `"ballista"`, kind `"ballista"`): unlocked by the research *Ballista* (Tier 4 - Crystal
of Life). It is built only on the 3 fixed slots behind the defense area (`battlefield.ballistaSlots`; tap an empty
slot, or pick it in the Build Tower list) and never counts against the tower limit; it cannot be moved. Its bolt
deals **true damage**: 100% of the target's max HP (6% for a boss), through defense and final reduction (the
Gift from Death of late bosses still applies). Global range, slow: **0.1 / 0.2 / 0.3 shots/s** (Lv 1 / 2 / 3), no limit of shots;
the attack speed % buffs apply (research, heroes, skills; not the Halo Spires); the flat attack speed research Quick
Hands counts at 10% (+0.005 shots/s per level, tower.json `"flatAttackSpeedShare"`).
Its upgrades cost Crystals of Life and Energy Cores (Lv 2: 2 + 4, Lv 3: 3 + 6). It shoots only, in this order, a
boss that has done 2/3 of the way to the wall (`"bossFirstFrom"` 0.667), the enemies an Undead Mage made mutants, the
other mutants and the bosses, the one closest to the wall; no shot goes to
an enemy the bolts in flight already kill, so two Ballistas never aim at the same enemy (a boss aside). Its base is drawn 1.5x and its weapon 2.7x the size of the other towers (`baseScale`, `weaponScale`), its bolts 2.5x the Ballista size (`projectileScale`).

**Halo Spire** (support, tower.json `"halo"`, kind `"halo"`): it has no target and deals no damage. It must be
unlocked first (research *Halo Spire*, Fortification tier 3, needs Self-Mending Stone and Masonry Guild at max
level). While enemies are on the field it activates regularly; without a shield, an activation raises a magic
**shield** around the spire:

| | Lv 1 | Lv 2 | Lv 3 |
|---|---|---|---|
| Build / upgrade cost | 300 gold, 200 material, 100 food | 420 gold, 500 material, 320 food | 2600 gold, 2900 material, 2200 food |
| Activations per second | 0.8 | 1.0 | 1.25 |
| Shield radius (px, fixed: range research and buffs never change it) | 200 | 200 | 200 |
| Shield HP (% of the wall max HP; *Warding Halo* Lv 0 / 4) | 20% / 60% | 40% / 80% | 60% / 100% |
| Shield defense (% of the wall defense, 90 at most; *Warding Halo* Lv 0 / 4) | 20% / 60% | 40% / 80% | 60% / 100% |
| Towers buffed (*Empowering Halo*) | 2 | 4 | 8 |
| Wall mending (*Mending Halo*) | every 30 activations, 0.5% of the missing HP | every 20, 1% | every 10, 2% |

- **Shield** (always): an enemy projectile (Flying Demon fireball, Lich Soul Bolt: boss ones too) that reaches the
  bubble is stopped there. Its damage, minus the shield defense, comes off the shield HP (blue number). At 0 HP
  the shield breaks ("collapse" animation; that projectile is still stopped) and stays down until the next wave
  (with *Halo Overload*: it rises again once, at full HP, at the first activation 5 s later; *Halo Awakening*: +40% of
  the wall max HP per level on its HP);
  the spire still buffs the towers and mends the wall. Enemies on foot are not stopped. The shields go down when a wave ends; the Info
  window of the spire shows its shield HP now.
- **Warding Halo** (research under *Halo Spire*, 4 levels): +10% of the wall HP and +10% of the wall defense for
  every shield per level. *Empowering Halo* and *Mending Halo* are under it.
- **Empowering Halo** (research under *Warding Halo*, 5 levels): each Halo Spire buffs up to 2 / 4 / 8 towers of the
  defense area (by spire level; not the Halo Spires, not the Ballistas behind it) with +6% base damage and +4% base
  attack speed per level, wherever they stand: the closest spire-tower pairs first, and a tower already buffed by a
  spire is never buffed by another one (no stacking), so four Lv 3 spires buff 32 different towers. The base is the
  tower level value plus the flat research and hero bonuses; the % buffs come after. Their Info window shows it.
- **Mending Halo** (research under *Warding Halo*): every N activations the spire restores a share of the missing
  wall HP. Time between two mends = activations needed / activations per second (the spire's attack speed, flat
  and % research included): at the base speed Lv 1 30 / 0.65 = 46 s, Lv 2 20 / 0.8 = 25 s, Lv 3 10 / 1 = 10 s.
  The spire's Info window and the research node show the time with the current buffs. Several spires mend one
  after the other (each one from what the previous one left), so it does not add up to more than the missing HP.
  **Out of combat**, after each wave, every spire also restores 5% / 10% / 15% (Lv 1 / 2 / 3) of the wall **max**
  HP (tower.json `"mendAfterWavePct"`): four Lv 3 spires give back 60% of it.
- The crystal of the spire stays idle and flashes only when its shield is hit.
- The shield sheets (`art/halo/shield_loop.png`, `shield_collapse.png`, atlas `sprites/atlas/halo`)
  are scaled so the bubble fits the shield radius (tower.json `"shield"`: `ringRadius`). Only the right 2/5 of the
  bubble is kept (the side the projectiles come from; the rest covered the towers): it is drawn and it blocks. They play
  slowly (0.27 s / 0.21 s per frame) and in real time: the game speed (x2..x10) does not make the shields flicker
  faster. A broken shield's collapse is only a picture (the game does not wait for it).

**Target modes** (switch with the *Target* button of a selected tower):
- **First:** the enemy closest to the wall.
- **Lowest HP**, **Highest HP**, **Nearest** (to the tower).
- **Smart:** unlocked by research. The tower picks the target where its damage is most useful.
  - Area towers aim at groups: the Catapult picks the spot with the most enemies, a boss counts like any enemy
    until it has done half of the way to the wall; from there it comes first (`tower.json` `"smartBossFrom"` 0.5;
    `"smartBossBonus"` 0, above 0 a boss weighs more and more as it gets close to the wall).
  - Crossbow explosion (`tower.json` `"statusArea"`, the Crystal radius 40 / 60 / 80, red ring): it deals no damage,
    only the target is hit; a Hunter's Mark or Grievous Wound that triggers on the target lands on every enemy in it.
  - A Crossbow with Piercing Bolt aims where its bolt path goes through the most enemies (up to its maximum), then
    as before (Bats, the enemy closest to the wall).
  - Shots never waste damage on an enemy that is already going to die.
  - Enemies near the wall get priority.
  - A Crossbow with Smart mode hits the Flying Demons first when no standing Halo Spire shield covers their lane
    (their fireballs would hit the wall), otherwise the enemy closest to the wall.

**Focus Fire** (research *Focus Fire*, tier 3, drawn below the awakening line in the Smart Targeting column (`"afterAwakening"`:
only the place, it needs Smart Targeting, not the Tower Awakening, which does not wait for it either); 1 level; icon to come, it uses the Smart Targeting
one): during a wave a *Focus Fire* button sits at the bottom right (where *Start Wave* is between waves).
- Tap it to turn it on: until the player taps the battlefield the towers keep their own modes.
- A tap (not a drag) on the battlefield puts a red aiming circle there (`tower.json` battlefield `"focusRadius"` 110 px);
  every tower shoots the enemy of that circle nearest to its centre first (TargetingService.focusTarget), the Ballista
  only its mutants and bosses. A tower with nothing it can hit there uses its own mode. A tower shooting outside
  the circle turns to it within 6 frames.
- Tap another place to move the circle; tap the button again to stop. Everything is off at the end of the wave.

**No wasted shots:**
- Every shot reserves its expected damage (no crit) on its target; an area shot (Crystal, Catapult) also reserves it
  on the enemies close around the target, which its explosion will most likely hit.
- In every target mode, the Crossbow and the Crystal (`"avoidOverkill": true` in `tower.json`) skip an enemy once the
  shots already flying at it are enough to kill it, and fire at the next enemy right away.
- If the target still dies before a shot lands (a crit, another tower, bleeding), the shot flies on to the nearest
  living enemy that is not already doomed (or, when all are, to the nearest one).

## Special effects
Every tower has three special effects. An effect does nothing until its **Unlock** technology is researched
(Tower Effects branch, Research Lab Lv 2). Its chance then comes from two rate technologies: +5% per level,
5 levels in tier 2 and 5 more in tier 3, up to 50%.
*Arcane Mastery*, the three tower *Attunements* (Crossbow / Crystal / Catapult Attunement, tier 3, under Arcane Mastery, 5 levels:
+5% per level for that tower) and hero effect-chance buffs add their points on top of every unlocked effect,
above the 50% limit (100% at most): 50% + 25% (Arcane Mastery) + 25% (Attunement) = 100%.

**Effect level and Mastery.** The levels of the two rate technologies are also the effect's **level (1-10)**:
every level adds flat damage or makes the debuff stronger. The damage parts based on HP (max HP, current HP),
longer debuffs and more stacks come from the **Mastery** technology (tier 3, 3 levels, under *Tower Awakening*);
Mastery 3 gives the full effect. Flat damage is multiplied by the tower level (x1 / x1.5 / x2), goes
through defense and never crits; the effect-chance research applies, the tower damage % does not.
Numbers: `effects.json` "effectScaling" and the `"scaling"` of each effect.
The tower's *Info* window lists its three effects with their current chance and what they do at their level.

| Tower | Effect | Level 1 to 10 | Mastery 1 / 2 / 3 |
|---|---|---|---|
| Crossbow | Piercing Bolt | 2 more enemies on the bolt's path (the line tower -> target -> end of the range, 24 px on each side + the enemy size, also before the target), 20 to 200 damage; every pierced enemy rolls the Crossbow's effects with its own chance, unless it already has that effect | 3 more enemies, 75% of the hit / 4 more, 100% / 5 more, 125% (max HP share: Tier 4 *Rending Bolt*) |
| Crossbow | Grievous Wound (was Bleeding Bolt) | 8 to 80 physical damage per second per stack and +1% to +10% Crossbow damage taken per stack (its effects too), 3 stacks, 6 s; only the first stack can be resisted | 4 stacks, +15% per stack / 5 stacks, +20% / 6 stacks, +25% (8 s) |
| Crossbow | Hunter's Mark | +1.5% to +15% Crossbow damage (its effects too), 1 stack, 4 s; only the first stack can be resisted | 2 stacks, 6 s, +20% per stack / 4 stacks, 8 s, +30% / 6 stacks, 10 s, +40% |
| Crystal | Frost Explosion | Slow 10% to 25%, 1.5 s | 2 s / 2.5 s / slow 35% |
| Crystal | Chain Lightning | 2 jumps, 15 to 150 damage | 3 jumps, 40% of the hit / 4 jumps, 60% / 5 jumps, 80% (max HP share: Tier 4 *Storm Surge*) |
| Crystal | Arcane Vulnerability | +1% to +8% magic damage (the Crystal effect damage too), 1 stack, 3 s (not on Chain Lightning targets) | 2 stacks, 4 s, +30% per stack / 3 stacks, 6 s, +40% / 4 stacks, 8 s, +50% |
| Catapult | Shockwave | 15 to 150 damage, 0.1 s stun | 0.3 s stun / 2% max HP when immune to stun / 4% |
| Catapult | Heavy Impact | +8 to +80 damage | +100 or 0.6% max HP / +200 or 1.2% / +300 or 1.8% (no limit, bosses 30%); the max HP share only on the first 7 hits on each enemy (effects.json "hpHitsPerEnemy"; Tier 4 *Relentless Impact*: up to 11), then the flat bonus |
| Catapult | Armor Break | -2 to -12 defense, 2 s | -20 defense 4 s / -30 5 s / -40 6 s |

Where a Mastery level gives a share of the hit, the effect uses that share or the flat damage, whichever is bigger.

Chain Lightning jumps only to enemies the shot has not hit yet. Its first jump reaches past the explosion (the
enemies inside it are already hit): `firstJumpRange` 200 px + `firstJumpExplosionPct` 50% of the explosion radius
from the impact; the next jumps go up to `range` 150 px from enemy to enemy, or back to an enemy of the explosion
(not one the lightning already struck) between `explodedJumpMin` 100 and `explodedJumpMax` 200 px (`effects.json`).
With a 140 px range from the impact, a Crystal with a 120 px explosion found almost no enemy to jump to (0.8% of the
damage at wave 100 of the seed 1 bot; 3.6% now, 11.7k jumps instead of 2.7k).

Three effects have one more technology under their Mastery (5 levels, `effects.json` scaling `"plus"`, buff
`effectPlus:<effect>`):

| Technology | Effect | Level 1 / 2 / 3 / 4 / 5 |
|---|---|---|
| Hunter's Instinct | Hunter's Mark | at full stacks every Crossbow hit also deals 0.3 / 0.6 / 0.9 / 1.2 / 1.5% of the current HP |
| Arcane Conduit | Arcane Vulnerability | also applies to the first 1 / 2 / 3 / 4 / 5 Chain Lightning targets; jumps deal +10 / 15 / 25 / 30 / 40% |
| Crushing Weight | Heavy Impact | bosses take 40 / 55 / 70 / 85 / 100% |
| Rending Bolt (Tier 4: 3 / 5 / 7 crystals + 3 / 4 / 6 cores) | Piercing Bolt | every pierced enemy also loses 1.5 / 1.8 / 2.1% of its max HP (1/3 on bosses) |
| Storm Surge (Tier 4: 3 / 5 / 7 crystals + 3 / 4 / 6 cores) | Chain Lightning | every jump also deals 1 / 1.2 / 1.4% of the max HP (x Overload, 1/3 on bosses) |
| Relentless Impact (Tier 4: 3 / 5 / 7 crystals + 3 / 4 / 6 cores; below Crushing Weight, research "effectT4:heavy_impact", effects.json scaling "tier4") | Heavy Impact | the max HP share works on the first 9 / 10 / 11 hits of each enemy (7 with Mastery only) |
