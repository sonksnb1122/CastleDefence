# Active skills

Active skills and the Crystal of Life. Part of the [Castle Defense documentation](README.md).

Skills are defined in `config/skills.json` (`combat/SkillManager.ts`). The **skill circle** has the
diameter of the enemy lane (top to bottom of the path, `battlefield.enemyLaneY`); targeted skills use a
zone that is a share of it (`areaScale`). Skill damage is a share of each enemy's max HP, ignores
defense, and bosses take only 50% of it (`bossDamageMul`). It is **true damage**: no defense, no final damage
reduction, but one hit never deals more than the enemy's max HP (`trueDamageMaxHpPct` 100). Cooldowns are counted
in waves and kept in the save.

**Gift from Death** (`waves.json` "giftFromDeath"): because the hero skills killed the late bosses too easily,
from wave 100 every boss takes less true damage: 20% at wave 100, up to 70% at wave 125 and after (linear). Its
value floats over the boss when it comes. A boss with Gift from Death drops **6 Crystals of Life** (`crystalDrop`).

**Crystal of Life:** the fifth resource, only dropped by bosses with Gift from Death; it pays the tier 4 research.
It cannot be traded, and the top bar shows it only once the player has one (icon `sprites/ui/icon_crystal`).

**Testing (temporary):** during a wave, the green button at the bottom left casts the skills one after
another, ignoring cooldowns. Targeted skills wait for a tap on the enemy path (tap the button again to
cancel); `<<` and `>>` go to the previous / next skill.

| Skill | Cooldown (waves) | Effect |
|---|---|---|
| Air Burst | 5 | A blast of wind along the wall throws every enemy back, away from the wall. |
| Crater Impact | 8 | Every enemy is stunned for 5 s (even when immune; the time is never reduced) and loses 20% of its max HP. |
| Fire Cast | 5 | Calls a small fire zone (half of the skill circle) at the chosen spot: enemies inside lose 80% of their max HP. |
| Ice Cast | 5 | Calls a small ice zone (half of the skill circle) at the chosen spot: enemies inside lose 80% of their max HP. |
| Lightning Cast | 5 | Calls a small lightning zone (half of the skill circle) at the chosen spot: enemies inside lose 80% of their max HP. |
| Shadow Cast | 5 | Calls a small shadow zone (half of the skill circle) at the chosen spot: enemies inside lose 80% of their max HP. |
| Nature Cast | 5 | Calls a small nature zone (half of the skill circle) at the chosen spot: enemies inside lose 80% of their max HP. |
| Arcane Cast | 5 | Calls a small arcane zone (half of the skill circle) at the chosen spot: enemies inside lose 80% of their max HP. |
| Holy Sword Hit | 7 | Holy swords strike the whole battlefield: every enemy loses 40% of its max HP. |
| Divine Beam | 10 | A beam of light falls on the chosen spot. Enemies in a small zone (3/8 of the skill circle) lose 100% of their max HP. |
| Frost Circle | 10 | A frost magic circle opens on the chosen spot. Enemies in a small zone (3/8 of the skill circle) lose 100% of their max HP. |
| Solar Circle | 10 | A solar magic circle opens on the chosen spot. Enemies in a small zone (3/8 of the skill circle) lose 100% of their max HP. |
| Spirit Circle | 10 | A spirit magic circle opens on the chosen spot. Enemies in a small zone (3/8 of the skill circle) lose 100% of their max HP. |
| Crimson Circle | 10 | A crimson magic circle opens on the chosen spot. Enemies in a small zone (3/8 of the skill circle) lose 100% of their max HP. |
| Meteor Strike | 10 | A meteor crashes on the chosen spot. Enemies in a small zone (9/16 of the skill circle) lose 100% of their max HP. |
| Angel Feather | 5 | Doubles the damage of every tower (+100% of the current damage) for 15 s. |
| Gravity Well | 5 | A gravity well on the chosen spot pulls the enemies of the skill circle to its center, then they lose 20% of their max HP. |
| Fire Tornado | 2 | Fire tornadoes sweep the whole battlefield: every enemy loses 20% of its max HP. |
| Buff Arrow | 5 | Doubles the attack speed of every tower (+100% of the current speed) for 15 s. |
| Holy Heal | 12 | Holy light runs along the wall and restores it to full HP. |
| Barrier Block | 5 | Blocks the next 20 hits on the wall. Only lasts for the wave it is cast in. |
| Lightning Strike | 5 | Lightning bolts rain on the chosen spot. Enemies inside the skill circle lose 50% of their max HP. |
| Rock Fall | 5 | Rocks fall on the chosen spot. Enemies inside the skill circle lose 50% of their max HP. |
| Void Rift | 5 | Void rifts tear open on the chosen spot. Enemies inside the skill circle lose 50% of their max HP. |
