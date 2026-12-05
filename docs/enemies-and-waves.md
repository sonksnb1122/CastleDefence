# Enemies and waves

Monsters, bosses and how the waves grow. Part of the [Castle Defense documentation](README.md).

**Sharp Eye** (button under *Enter Castle*, outside): a window with every enemy kind of the next wave (the running
one during a battle) and its numbers against your research: count (exact, or the average "~" of a random wave),
HP, speed, gold, defense and the share of damage your towers deal through it, final reduction, wall hit (after the
wall defense), ranged attack, status resistance, spells, mutant multipliers, Gift from Death and a
Ballista bolt; then what each number means (`views/SharpEye.ts`, `WaveMgr.preview`: no random roll).

| Enemy | Role | HP | Wall damage | Speed | Phys / Magic def | Gold |
|---|---|---|---|---|---|---|
| **Scorpion** (Berserker) | Hits the wall hard | 97.5 | 55 physical | 40 | 5 / 8 | 10 |
| **Firebug** (Runner) | Very fast, fragile | 60 | 15 magic | 85 | 3 / 3 | 8 |
| **Clampbeetle** (Tank) | High HP and physical defense, resists stun | 240 | 25 physical | 25 | 20 / 5 | 12 |
| **Magma Crab** (Juggernaut) | Slow, tough, resists stun and slow | 210 | 50 magic | 20 (boss ×0.5) | 15 / 15 | 25 |
| **Flying Demon** (Caster) | Flies, fast, attacks from range (a fireball every 1.3 s) | 70 | 6 magic per fireball | 68 | 6 / 22 | 14 |
| **Lich King** (boss from wave 50) | Floats, Soul Bolt from anywhere, spells below 30% HP | 450 (x4 as boss) | 60 magic per Soul Bolt (x4) | 10 (boss ×0.5, like the Magma Crab boss) | 25 / 25 | 30 (x8) |
| **Undead Mage** (from wave 50) | Small Lich: teleports, summons minions, makes mutants | 180 | 130 magic (on the wall) | 20 (2x the Lich King) | 15 / 25 | 30 |

Values are for wave 1. All stats grow with the wave number.

**Flying enemies** (enemy.json `"flying"`): towers with `"hitsFlying": false` in tower.json (the Catapult) never aim
at them, and their explosions pass under them. Crossbows, Crystals and hero skills hit them normally.

**Lich King** (boss from wave 50; enemy.json `"lich"`): it floats a little above the ground but is not a flying
enemy (Catapult stones hit it). It is half size at wave 50 and grows at every boss wave after it (+0.1, up to 1.2;
waves.json `bossRule.byWave` "scale", "scaleGrowth", "maxScale"). It moves as fast as the Magma Crab boss and walks
to the wall like the other bosses (it hits the wall when it gets there), but:
- **Soul Bolt** every 5 s (first after 3 s), from anywhere on the field: the bolt always reaches the wall
  (enemy.json `"ranged"."anyRange"`).
- **Teleport** every 30 s (first after 5 s): it vanishes and appears 150 px closer to the wall.
- Below **30% HP**, once each (enemy.json spell `"hpBelowPct"`), the boss stops and casts:
  - **Spell shield**: a frost burst at its feet, then a magic shield that absorbs damage equal to 20% of its max HP
    for 12 s (light blue damage numbers, light blue HP bar). When it breaks or ends it collapses with dust.
  - **Summoning circle** (right after the shield): a circle at its feet, 4 minions (Firebug, Scorpion,
    Clampbeetle or Flying Demon, with the stats of the wave and half gold) appear around it, and every enemy
    within 280 px (the minions too) moves 40% faster for 6 s.
A stun pauses its casting.

**Ranged enemies** (enemy.json `"ranged"`): the Flying Demon stops about 640 px in front of the wall (560 to 720 px, so
the front Crossbows / Crystals with range research reach it) and attacks every 1.3 s: attack animation, then a fireball flies to the wall and deals the
enemy's damage there (wall defense, Barrier Block, Last Stand and Bulwark apply as for a contact hit). Unlike the
other enemies it does not die on the wall: it keeps attacking until it is killed, so the wave only ends when it is
dead. A stun stops its attacks; a knockback (Air Burst) pushes it back and it flies in again. While it has no sound
files of its own, it uses the Firebug death sound and the Catapult shot sound (enemy.json `"sfx"`).

**How waves scale:**
- **Enemy count:** starts at 24 and grows by 2 every wave. A new enemy every 0.18 s (0.15 s at least; x1.5 from
  wave 100, waves.json `"spawnIntervalMul"`): the field outside the wall is long (worldWidth 2350 px), so the waves
  arrive as a stream.
- **Stats:** HP follows a curve tuned by segments (`waves.json` "hpCurve", written by `tools/balance/set_curve.py`):
  about ×2 at wave 1, ×12 at 10, ×200 at 20, ×1,100 at 30, ×2,000 at 40, ×3,300 at 50, ×13,500 at 70 and
  ×55,000 at 70, ×74,000 at 100 and ×82,000 at 120, with the *final damage reduction* (below, 70% at most) on top. Speed (x1.025, was x1.03) and gold grow every 3 waves.
- **Damage** (`waves.json` "enemyDamage"): base damage of the enemy kind (enemy.json: 100 to 150 for the walking
  enemies) + a flat add that grows every wave: +6 per wave below wave 50, a jump of +200 at wave 50, +20 per wave below 100, +90 below 150,
  then +160 (wave 49: +288, wave 50: +488, wave 100: +1558, wave 150: +6128). The late steps are steep because the wall takes only 10% of a hit with Spirit
  of Guardian and 90 defense (with +12 the bot never fell). The Flying Demon gets half of the add and the
  Lich all of it (enemy.json `"damagePerWave"` 0.5 / 1).
  Bosses ×4 and mutants ×2 (up to ×4 at wave 130), add included. There is no wall hit cap any more (`_wallHitCapOff` keeps the old values).
- **Mutants** (`waves.json` "mutants"): from wave 5, about 4% of the walking enemies (not bosses, not Flying
  Demons) are mutants: bigger (×1.35) and tinted red. For now there is one kind, the **Swift Mutant**: ×2.6 speed,
  ×6 HP, ×2 damage, ×4 gold. They are the main source of wall damage: tough and fast, some of them get through, but
  their hits are small (4% at most each).
- **Enemy types:**

  | Waves | Enemies |
  |---|---|
  | 1–3 | Scorpions and Firebugs |
  | from 4 | Clampbeetles join |
  | from 7 | Magma Crabs join |
  | from 50 | Flying Demons join (about 1/6 of the wave; they attack the wall from range) |

- **Wave 5, "Swarm":** a special wave with many weak Firebugs and Scorpions.
- **Bosses:** every 10th wave adds a giant Magma Crab boss with ×4 HP, ×4 damage and ×8 gold. From wave 50 the
  boss is the **Lich King** instead (×4 HP, ×4 damage, ×8 gold; waves.json `bossRule.byWave`). From wave 100
  (`bossRule.late`) every other wave is a boss wave (100, 102, 104...), with one more boss every 20 waves (1 until
  119, 2 from 120, 3 from 140...; milestone waves keep their own count). From 3 bosses they come spread over the
  whole wave instead of together in its middle.
- **Undead Mage** (enemy.json `"undeadmage"`, waves.json `"undeadMage"`; the Blood palette of the Lich pack, 60%
  size, `tools/boss/prepare_lich.py --palette Blood --prefix undeadmage --scale 0.6`): replaces 2% of the normal
  enemies from wave 50, 4% from 70, 8% from 115, anywhere in the stream; from wave 110 a fixed number more, spread
  over the wave: +2 at 110, +4 at 115, +6 at 120... Slow: always
  twice the speed of the Lich King boss (20, both grow with the waves); it walks to the wall and hits it (no Soul Bolt). Its spells (one at a time, it stops to cast):
  - **Teleport** as soon as it enters the field, then every 30 s: 225 px forward (1.5x the Lich King's jump).
  - **Summon** every 50 s (first after 50 s) and when it is killed, at most 2 / 3 / 4 times per mage before
    wave 70 / 100 / after (the one on death included, enemy.json `"maxCastsByWave"`) (summon animation, then its death): 5 / 10 / 15 minions (from
    wave 50 / 70 / 100), random normal enemies (never an Undead Mage), x2 speed, immune to every status, half gold.
  - **Mutate** every 20 s (first after 10 s): the 1 / 2 / 3 nearest walking enemies become Swift Mutants (blood
    burst on them); the Ballista shoots them before everything else.
- **Mutants:** damage x1 until wave 20, up evenly to x2 at wave 40, x2 until wave 110, then up evenly to x4 at wave 130 (waves.json `mutants.types[].damageMulPoints`).
- **Blessing of Goddess** (new players, waves.json `"blessing"`): before wave 30 one wall hit takes at most 4% of the
  wall max HP; every hit shows the Barrier Block effect on the wall. Shown under the enemy armor tab while it lasts.
- **Milestones:** waves 10, 30 and 70 are sieges with more enemies and extra bosses.
  - Wave 10: **Siege**
  - Wave 30: **Great Siege**
  - Wave 70: **Doom Siege**
- **Enemy armour:**
  - From wave 12, enemy defense rises by 5 every 3 waves, up to 70 (bosses up to 90): Armor / Spell Piercing I, II
    and III (Research Lab Lv 1 / 2 / 3) are needed to keep up.
  - The *Enemy armor* tab in the top left corner of the battlefield (and the castle Guide) shows how much Armor / Spell Piercing the next wave needs
    compared with what you have.
- **Status limits** (so enemies are never stunned or slowed without a break):
  - After a Stun, an enemy cannot be stunned again for the stun time + 0.5 s (`"immunityAfter"` in `effects.json`).
  - From wave 60, enemies resist stun, slow, bleed, marks and armor break: +2.3% per wave, 70% from wave 90; bosses
    get +20% more (`"statusResistance"` in `waves.json`). This adds to the enemy's own resistance.
- **Final damage reduction** (`"finalDamageReduction"` in `waves.json`): from wave 10 every enemy takes less damage
  from every tower hit, effect and damage over time: 1% at wave 10, 20% at wave 50, 30% at most before wave 55, then
  50% at wave 60, 62% at 65 and 70% (its maximum) from wave 70 (linear in between). It is applied last, after defense and every bonus. **Hero skills deal true damage**: they ignore it,
  like they ignore defense, so later waves need the skills and passives that work together. The *Enemy armor* tab
  shows it.
- **Enemy abilities:** they are implemented but switched off (`"enabled": false` in `enemy.json`).
  - Iron Skin
  - Rage
  - Evasion
  - Sprint
  - Fortified Body
  - …
