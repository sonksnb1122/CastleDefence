# Hero equipment

Equipment and gemstones for 6-star heroes, built in parts from the user's design (*Equipment & Gemstone System*, v2).
Part of the [Castle Defense documentation](README.md).

## Parts

| Part | Content | State |
|---|---|---|
| 1 | Raw Gemstones (drop), equipment data (11 sets x 5 pieces), crafting window, inventory | done (v191) |
| 2 | Hero equipment window: equip / unequip the 5 slots, set count (3/5, 5/5) | done (v192) |
| 2b | Equipment Storage: grid of all pieces, filters, sort, lock, sell, equip from the storage | done (v193) |
| 3a | Equipment stats in combat where the hero is deployed (wall for the stats that need tower HP) | done (v194) |
| 2c | Gemstone Storage, Raw Gemstones with a rarity, gem pictures | done (v196) |
| 3b | Set bonuses 3/5 and 5/5 in combat (10 tower sets) | done (v197) |
| 4 | Production set bonuses (Farm, Lumber & Quarry, Base, Research Lab) | done (v198) |
| 5a | Gemstone Awakening | done (v199) |
| 5d | Fusion (2 raw -> 1 raw of the next rarity) | done (v202) |
| 6a | New item stats (*Equipment_Set_Proposal*, 55 pieces, one value per rarity) | done (v205) |
| 6b | New set bonuses of the proposal + rarity needed to activate them (rule H) | done (v211) |
| 5b | Sockets in towers | later |
| 5c | Sockets in buildings | later |
| 5e | Resonance (3 gems of a family in a tower) | later |
| 5f | Boss gemstones | later |

## Raw Gemstones

- Six kinds: Ruby, Sapphire, Emerald, Amethyst, Topaz, Aquamarine (`equipment.json` "gems", "gemColors").
  They are not resources (no top bar): they live in the save (`gems[kind][rarity]`) and in the Gemstone Storage.
- Rarity (v196, user decision): every Raw Gemstone drops with a rarity, Common / Uncommon / Rare / Epic / Legendary
  (`equipment.json` "gemRarities", design 7.1: colors, attributes 1/1/2/2/3 and power 100-200% after Awakening).
  Drop weights (temporary): mutant 60 / 25 / 10 / 4 / 1, boss 30 / 30 / 22 / 13 / 5.
- Crafting needs any gem of the kind and pays the lowest rarity first; dismantling gives back Common gems.
  An older save (a number per kind) loads as Common.
- Drop (`equipment.json` "gemDrop", temporary numbers): every mutant has a 25% chance to drop 1 random gem; every
  boss drops 2 to 4 random gems + 1 per 50 waves. The wave summary shows "Raw Gemstones: n"; the float above the
  enemy takes the color of the best rarity.
- Pictures: `sprites/ui/gem_<kind>` (the user's art `tools/ui/src/gemstones.png`, cut by
  `tools/ui/make_gem_icons.py`), and per rarity `gem_bg_<rarity>` / `gem_frame_<rarity>` (gradient background and
  frame of a gem cell, same tool).

## Gemstone Storage (part 2c)

- Opened from the Equipment Storage ("Gemstones" button at the bottom; "Equipment" goes back). Prefab
  `popups/GemStorage`, code `views/GemStorageWindow.ts`, like the user's reference picture. No capacity.
- One cell per kind + rarity with the count at the bottom right; background and frame in the rarity's gradient.
- Filters: All, the 6 kinds, By rarity. Sort: rarity (best first), kind, quantity. Total at the top.
- Right: kind and type (Offensive, Defensive, Utility, Magic, Economy, Support), rarity, description, the attributes
  it can get with Awakening (design 6.3 values x the rarity's power; preview, `gemInfo` in equipment.json), the
  towers / buildings it can be socketed in later (design 6.4 / 8), the quantity, and Use (opens the Forge; Use and
  Fusion need a Forge built in the castle, v208).

## Hero equipment window (part 2)

- Opened from the Hero screen ("Equipment" at the bottom right) or from a 6-star hero's window
  ("Equipment..." under its 5 slots, or a tap on a slot). Prefab `popups/HeroEquip`, code `views/HeroEquipWindow.ts`.
- Left: the 6-star heroes (small card, set with the most pieces, green from 3/5). Middle: the hero card with its
  5 slots (weapon, gloves, pendant left; armor, ring right) and the effects of the pieces worn ("Stats when deployed":
  they work in the matching tower from part 3). Right: the set with the most pieces (n/5, its 5 pieces with a check
  on the ones worn, its 3/5 and 5/5 bonuses marked when reached), the other sets, the piece of every slot.
- Tap a slot: the pieces of that slot in the inventory (free ones first, "worn by X" on the others), Equip / Take off.
- Rules (`EquipmentService`): only 6-star heroes; only between waves; one piece per slot (a new piece sends the old
  one back to the inventory); one hero per piece (equipping a piece worn by another hero moves it).
- Save: `heroSix[id].equipment[slot]` = item uid or null. Loading drops unknown uids, pieces of another slot and a
  piece listed on two heroes (the first keeps it).

## Equipment Storage (part 2b)

- Opened from the Warehouse (castle building, v208: action "Storage"). Prefab `popups/Storage`,
  code `views/StorageWindow.ts`, like the user's reference picture.
- Left: filters: All, the 5 slots, By set (the sets of one tower, or the production set), each with its count.
- Middle: the crafted pieces in a 5-column grid. Frame in the set color, "E" badge on a worn piece, padlock on a
  locked one. Sort button: by set, by type (slot), newest. Count / capacity above.
- Right: the selected piece: set name, where it works, attributes (the effect sentence split as label / value),
  set bonus (pieces of the set worn by its hero, or different pieces owned; ✔ at 3/5 and 5/5), crafting recipe
  (have / need), and Lock / Dismantle / Equip (choose a 6-star hero). Pieces worn by a hero are not listed (v195):
  they leave the storage while worn and come back when taken off.
- Rules (`equipment.json` "storage"): capacity 100 pieces (+ the "storage" stat), pieces worn by heroes take no room,
  crafting stops when full. Dismantle (was Sell, v195) gives back dismantleRefund 50% of the crafting cost, Raw
  Gemstones and resources, never gold (rounded down: a gem cost of 1 gives nothing back); a locked or worn piece
  cannot be dismantled; only between waves. The lock is saved (`items[].locked`).
- Placeholder pictures `sprites/ui/equip_lock` and `equip_chest` (`tools/ui/make_equipment_icons.py`).

## Pictures (v209, the user's art)

- Every piece has its own picture (`sprites/equipment/<item id>.png`, equipment.json items[].icon), shown untinted
  in the storage, the Forge, the hero windows and the hero list.
- Empty slots show the slot's default picture (`equip_<slot>`, light blue), also used by the slot filters and tabs.
- Rarity cells (pieces and gems): the user's frames (grey / green / blue / purple / orange, a gem at the top and the
  bottom) over the rarity gradient background that was used before (`gem_bg_<rarity>` fills the frame's inner panel).
- Made by `tools/ui/make_equipment_art.py` from `art/equipment/`.

## Equipment stats (v205, *Equipment_Set_Proposal*)

Rules:
- A piece works only where its hero is deployed and only when the place suits it: a tower of the piece's target
  (crossbow pieces in a Crossbow, ...); the production pieces in any castle building (`EquipmentService.suits`).
  The hero's own buffs stay kingdom-wide.
- Rule G: every stat has one value per rarity, Common / Uncommon / Rare / Epic / Legendary (`stats[].values`). Item
  texts use `{0}`, `{1}` for the values; the Forge shows the range (lowest-highest) before crafting.
- Rule A: keys ending in `Mul` are multipliers ("x1.2"): they multiply each other and the stat, apart from the
  research / hero % buffs (attack speed, Halo pulse speed, mending, production, effect damage). The other keys add up.
- Towers have no HP (enemies only attack the wall): the Armor pieces work on the wall for the whole castle, summed
  over every deployed hero (`wallStat`). Damage taken by the wall from equipment goes down to -60% at most.
- Production pieces: at the Base they give the crafting cost cut and the Soul Fragment chance; at the Research Lab
  the endless research cost cut (every resource of the endless technologies); in the other buildings (Farm, Lumber
  & Quarry) the production multiplier.
- Numbers of the rules: `equipment.json` "combat" (knockback 50 px, center 50 px, boss Armor Break 6 s, bolt path
  24 px, resistance cut 5 s). Where each stat works in the code: `combat/EquipCombat.ts`.
- Choices made where the proposal was open (to confirm): "Arcane: slow effect" = the Crystal's Frost Explosion slow;
  "right half of the explosion" = the side away from the wall; the Ballista bolt "on the way" = enemies between the
  tower and its target on the bolt line (Sentinel pendant: their resistance -67% for the rest of their life, only
  from the Ballista whose hero wears it); Master Builder craft discount cuts every cost part (gems too, rounded up).
  The Hunter gloves rule "crit over 100% becomes final damage reduction ignored" belongs to the 5/5 set bonus (6b).
- v205b (user): every value by rarity for Focus Takedown, Siege attack speed, knockback (chance and distance), the
  Restoration ring (timed mending during a wave instead of after it); the Control ring and the Protector pendant
  keep one value for all rarities. Item texts in the Forge show the range, "x1.05 -> x1.3".

| Item | Stat keys | Effect (Common -> Legendary) |
|---|---|---|
| crossbow_hunter_weapon | markPower | Hunter's Mark placed by this tower: +5% -> +30% per stack. |
| crossbow_hunter_armor | towerHp | Wall max HP +1% -> +10%. |
| crossbow_hunter_gloves | critRate | Crit chance +5% -> +30%. |
| crossbow_hunter_ring | attackSpeedMul | Attack speed x1.05 -> x1.3 (separate multiplier). |
| crossbow_hunter_pendant | focusMul | Focus Takedown of this tower x1.5 -> x4. |
| crossbow_rapid_weapon | pierceTargets | Piercing Bolt: +1 -> +5 targets. |
| crossbow_rapid_armor | rangedTaken | Wall damage taken from ranged enemies -2% -> -12%. |
| crossbow_rapid_gloves | attackSpeedMul | Attack speed x1.1 -> x1.4 (separate multiplier). |
| crossbow_rapid_ring | pierceHpMul | Piercing Bolt max HP damage of this tower x1.5 -> x3. |
| crossbow_rapid_pendant | hemoRadius, hemoMul | Hemorrhage from enemies killed by this tower: radius +20% -> +70%, damage x1.1 -> x1.4. |
| crystal_amplifier_weapon | effectDamageMul | Effect damage of this tower x1.1 -> x1.5 (max HP damage of Rupture, Storm and Chain Lightning included). |
| crystal_amplifier_armor | towerHp | Wall max HP +1% -> +10%. |
| crystal_amplifier_gloves | splashRadius | Explosion radius +5% -> +30%. |
| crystal_amplifier_ring | arcaneStacks | Arcane Vulnerability: +1 -> +3 max stacks. |
| crystal_amplifier_pendant | slowPower | Frost Explosion slow +5% -> +50%; its slow ignores the status resistance. |
| crystal_conduit_weapon | chainBounces | Chain Lightning +1 -> +5 jumps. |
| crystal_conduit_armor | rangedTaken | Wall damage taken from ranged enemies -2% -> -12%. |
| crystal_conduit_gloves | attackSpeedMul | Attack speed x1.05 -> x1.3 (separate multiplier). |
| crystal_conduit_ring | chainRange | Chain Lightning jump range +5% -> +30%. |
| crystal_conduit_pendant | chainDamage | Chain Lightning damage +20% -> +70% (once, for the whole chain). |
| catapult_siege_weapon | heavyMul | Heavy Impact max HP damage of this tower x1.1 -> x1.6. |
| catapult_siege_armor | towerHp | Wall max HP +1% -> +10%. |
| catapult_siege_gloves | centerHpPct | Enemies within 50 px of the impact center take 0.5% -> 3% of their max HP more. |
| catapult_siege_ring | heavyHits | Heavy Impact: +1 -> +4 max HP hits per enemy. |
| catapult_siege_pendant | attackSpeedMul | Attack speed x1.05 -> x1.3 (separate multiplier). |
| catapult_control_weapon | knockback, knockbackPx | Knockback: 10% -> 35% chance to push the enemies of the right half of the explosion 50 px -> 100 px (not bosses). |
| catapult_control_armor | meleeTaken | Wall damage taken from melee enemies -3% -> -15%. |
| catapult_control_gloves | stunTime | Shockwave stun +0.2 s -> +0.7 s. |
| catapult_control_ring | firstResist | Shockwave and Armor Break of this tower ignore the first-stack resistance. |
| catapult_control_pendant | stunImmuneHpPct | Hits on stun-immune enemies: +1% -> +5% of their max HP. |
| halo_restoration_weapon | attackSpeedMul | Pulse speed x1.1 -> x1.5 (separate multiplier). |
| halo_restoration_armor | towerHp | Wall max HP +2% -> +12%. |
| halo_restoration_gloves | mendFewer | Wall mending needs 1 -> 5 fewer activations (1 at least). |
| halo_restoration_ring | timedMend, timedMendEvery | During a wave: mends 3% -> 12% of the wall max HP every 60 s -> 40 s. |
| halo_restoration_pendant | healMul | Wall mending x1.05 -> x1.3. |
| halo_protector_weapon | shield | Shield HP +10% -> +50%. |
| halo_protector_armor | towerHp | Wall max HP +2% -> +12%. |
| halo_protector_gloves | healMul | Wall mending x1.05 -> x1.3. |
| halo_protector_ring | haloDefIgnore | Empowering Halo of this spire: the towers it buffs ignore 5 -> 30 physical and magic DEF. |
| halo_protector_pendant | shieldRebuild | The shield rises 1 more time after it breaks (at the next pulse). |
| ballista_piercer_weapon | bossHpPct | Max HP damage on bosses: 6% -> 6.5% -> 9%. |
| ballista_piercer_armor | towerHp | Wall max HP +1% -> +10%. |
| ballista_piercer_gloves | attackSpeedMul | Attack speed x1.05 -> x1.3 (separate multiplier). |
| ballista_piercer_ring | bossShieldCut | Hits on bosses: their shield -10% -> -50% (or the next shield they raise). |
| ballista_piercer_pendant | bossArmorBreak | Hits on bosses: Armor Break -5 -> -30 DEF for 6 s. |
| ballista_sentinel_weapon | pathHits | The bolt also hits 1 -> 3 enemies on its way to the target. |
| ballista_sentinel_armor | towerHp | Wall max HP +1% -> +10%. |
| ballista_sentinel_gloves | attackSpeedMul | Attack speed x1.1 -> x1.4 (separate multiplier). |
| ballista_sentinel_ring | killReload | Kill by a bolt: 5% -> 30% chance to reload at once. |
| ballista_sentinel_pendant | pathResistCut | Normal enemies on the way of the bolt: status resistance -67% for the rest of their life. |
| production_builder_weapon | craftCostCut, prodMul | Base: crafting cost -3% -> -25%. Other buildings: production x1.5 -> x4. |
| production_builder_armor | towerDamageTaken | Wall damage taken -1% -> -10%. |
| production_builder_gloves | endlessCut, prodMul | Research Lab: endless research cost -2% -> -10%. Other buildings: production x1.5 -> x4. |
| production_builder_ring | endlessCut, prodMul | Research Lab: endless research cost -1% -> -7%. Other buildings: production x2 -> x5. |
| production_builder_pendant | soulChance, prodMul | Base: 30% -> 70% chance per wave to get 1 Soul Fragment. Other buildings: production x1.5 -> x4. |

The deploy window lists the pieces that work at that place.

## Set bonuses (v211, *Equipment_Set_Proposal* part 2)

Rule H: the rarities of the set's pieces worn decide the bonus levels (`EquipmentService.setLevels`):

| Pieces worn (rarity or better) | 3/5 bonus | 5/5 bonus |
|---|---|---|
| 5 Rare, or 3 Epic, or 1 Legendary | level 1 | level 1 |
| 5 Epic, or 3 Legendary | level 2 | level 1 |
| 5 Legendary | level 2 | level 2 |
| less | none | none |

- A bonus works where the hero is deployed (the pieces that suit the place). "Lv 2" values in the texts are the
  level 2 numbers; the Siege Breaker 3/5 and Master Builder 3/5 have 5 numbers, read at the lowest rarity of the
  set's pieces worn (user's answer). Numbers: `equipment.json` setRules; code: `combat/SetBonuses.ts`.
- "Normal" enemies = every enemy but bosses (user's answer). Summoned skills (Lightning Cast, Rock Fall, Crater
  Impact, Air Burst) have 50% of their damage / push / stun on normal enemies and 30% on bosses (user's answer).
- Ignoring immuneAll: the statuses of that tower land through the immunity to all effects (the short immunity
  after a stun still blocks); level 2 "never resisted" = the status resistance is ignored.
- Max HP / current HP shares of the set bonuses (Final Verdict on bosses, Arcane Collapse, Shatter Bolt) and the
  executions are true damage: exactly that share (no defense, no final reduction, not raised by the marks).
- Choices to confirm: Armor Crack (Armor Piercer 3/5) is a debuff on the boss (final reduction -10 / -15 points for
  6 s, for every tower); Twin Volley's extra bolts go to other enemies in range first; Master Builder 3/5 production
  +% counts in the building of the hero (Farm, Lumber & Quarry).
- The windows show each bonus as ✔ (with its level) or ○ ("needs better rarity" when there are enough pieces).

| Set | 3/5 | 5/5 |
|---|---|---|
| crossbow_hunter | Relentless Mark: This tower's Hunter's Mark goes through immunity to all effects (Lv 2: never resisted); each landing puts 2 stacks (Lv 2: 3). | Final Verdict: Hits on enemies at full Mark stacks: a normal enemy under 10% HP (Lv 2: 20%) dies; a boss loses 3% (Lv 2: 5%) of its current HP. Crit chance over 100% ignores as many points of final damage reduction. |
| crossbow_rapid | Twin Volley: Every 2nd shot fires 2 bolts at once (Lv 2: 4), at other enemies in range first. | Unstoppable Barrage: This tower's effects go through immunity to all effects (Lv 2: never resisted); its hits ignore 20 points (Lv 2: 40) of the final damage reduction of normal enemies. |
| crystal_amplifier | Deep Resonance: This tower's effects go through immunity to all effects (Lv 2: never resisted); each landing puts 2 stacks (Lv 2: 3). | Arcane Collapse: Every hit of this tower deals 2% (Lv 2: 3%) of the enemy's max HP per Arcane Vulnerability stack (bosses: 0.2% / 0.3% per stack). |
| crystal_conduit | Overcharge: This tower's effects go through immunity to all effects (Lv 2: never resisted); its hits kill normal enemies under 10% HP (Lv 2: 15%). | Thunder Call: Every 10 kills of this tower, its next shot casts Lightning Cast at its impact (50% power on normal enemies, 30% on bosses). |
| catapult_siege | Titan Breaker: Heavy Impact of this tower deals 30/40/50/60/80% more to bosses (by the lowest rarity of the set's pieces worn). | Avalanche: Every 20 kills of this tower, its next shot casts Rock Fall at its impact (50% power on normal enemies, 30% on bosses). |
| catapult_control | Iron Will: This tower's effects go through immunity to all effects (Lv 2: never resisted). | Crater Call: Every 30 s (Lv 2: 20 s) of a wave, Crater Impact is cast (the first one 30 / 20 s after the start; 50% power on normal enemies, 30% on bosses). |
| halo_restoration | Desperate Grace: While the wall is under 40% HP, this spire's mending is doubled (Lv 2: x3). | Last Miracle: Once per wave, when the wall falls under 20% HP: it gets 35% (Lv 2: 50%) of its max HP back at once and the spire's shield rises again with full HP. |
| halo_protector | Guardian Vow: Once per wave, when the wall falls under 20% HP: it heals 10% (Lv 2: 15%) of its max HP 5 times, 10 s (Lv 2: 8 s) apart (the first at once). | Heaven's Wrath: While this spire's shield is broken, Air Burst is cast every 30 s (Lv 2: 25 s; 50% power on normal enemies, 30% on bosses); its Empowering Halo is doubled (Lv 2: x3). |
| ballista_piercer | Armor Crack: Hits on a boss lower its final damage reduction by 10 points (Lv 2: 15) for 6 s. | Executioner's Rhythm: Every 3rd bolt in a row (Lv 2: every 2nd) on the same boss deals twice its max HP share. |
| ballista_sentinel | Silence the Dead: An Undead Mage killed by this Ballista summons only half of its minions (Lv 2: none) when it dies. | Shatter Bolt: The bolt explodes at its target (100 px): normal enemies in it lose 20% (Lv 2: 35%) of their max HP. |
| production_builder | Prosperity Engine: In its building: production +5/10/15/20/25%; in the Research Lab: endless research cost -3/6/9/12/15% (by the lowest rarity of the set's pieces worn). | Royal Treasury: After every wave: 10 Energy Cores, 5 Crystals of Life, 2 Soul Fragments (once, however many buildings have it). |

## Equipment rarity (v201)

- Every crafted piece has a rarity (Common, Uncommon, Rare, Epic, Legendary; `items[].rarity`, older pieces are
  Common). The rarity picks the value of each stat (v205, rule G; it was +15 / 35 / 65 / 100 / 150 % of one value
  before); the texts (storage, hero window, deploy window) show the values of its rarity (`EquipmentService.itemStats`
  / `itemText`).
- Crafting: the player chooses the Raw Gemstones (no auto fill). In the Forge, a tap on a gem tile opens a mini
  storage of that kind (one cell per rarity with what is left; tap = use one, tap a chosen gem = take it back).
  The share of each rarity among all the chosen gems is the chance of the piece to get it (70% Epic gems -> 70%
  Epic); the line above the materials shows the chances. Craft works only when every kind is chosen.
- The equipment cells (storage, hero slots) take the rarity's gradient background and frame, as the gems;
  the storage can sort by rarity. Dismantling gives back Common gems.
- Raw gems have no attribute: what Awakening can give is shown grey in the Gemstone Storage.

## Gemstone Fusion (part 5d, done before 5b / 5c at the user's request)

- Window `popups/GemFusion` (`views/GemFusionWindow.ts`), like the user's reference picture; opened with "Fuse"
  on a raw gem in the Gemstone Storage (that stack chosen).
- User rules: only Raw Gemstones (not awakened) can be fused; 2 gems of the same kind and rarity (the reference
  picture, not 3 as in design 9.1) -> 1 Raw Gemstone of the next rarity. Legendary is the top: its Fuse button is
  grey and only shows a message.
- Cost by the result's rarity (`equipment.json` gemFusion.costs, temporary): Uncommon 500 gold; Rare 1,500 gold +
  2 Crystals of Life; Epic 4,000 + 5; Legendary 10,000 + 10.
- Slots: tap one to choose the stack (the filters on the left choose what the picker shows); both gems come from
  it. The comparison and the result show what Awakening could give at each rarity, grey (a raw gem has no
  attribute). After a fusion the slots stay on the same stack to fuse again.

## Gemstone Awakening (part 5a)

- In the Gemstone Storage, a raw gem's "Awakening" button: 1 Raw Gemstone of that kind and rarity + the cost of its
  rarity (`equipment.json` gemAwakening.costs, design 7.2: Energy Core, Crystal of Life, Soul Fragment, Gold) ->
  an awakened gem. Between waves only.
- Attributes (user decision): only raw gems share a cell; an awakened gem is a single piece (`data.gemItems`:
  uid, kind, rarity, affixes, locked) with its own cell (gold ✦ instead of a count). It gets `attributes` affixes of
  its rarity (1 / 1 / 2 / 2 / 3): the first affix of its kind (★ main) always, the others at random without repeat
  (design 7.1). Value = affix value x rarity power (100 / 125 / 150 / 175 / 200%).
- The detail shows a raw gem's possible attributes (★ main, the random ones dimmed) and an awakened gem's own.
  The attributes work once the gem is socketed (5b / 5c); the "Socket" button is a placeholder.
- Save: gemItems with an unknown kind / rarity, a repeated affix, the wrong number of affixes or a repeated uid are
  dropped when loading.

## Equipment data

- `assets/resources/config/equipment.json`: 11 sets (2 per tower: Crossbow, Crystal, Catapult, Halo, Ballista;
  1 production set), each with 5 pieces (weapon, armor, gloves, ring, pendant), its color, its 3/5 and 5/5 bonuses.
  Item ids are `<set>_<slot>`. Every piece has its effect text, a `stats` entry (key / value, used in part 3) and its
  crafting cost (Raw Gemstones + material + gold; same cost per slot for every set, as in the design).
- Where the design gave a fallback because the game lacks the mechanic, the fallback is used: Windrunner Vest =
  debuff duration on the tower -15%; Channeling Grips = projectile speed +10%. Fracture Ring keeps armor penetration
  (enemies have defense).
- Several stats have no mechanic in the game yet (tower HP / damage taken, knockback, healing and shields, target
  acquisition, energy, storage, build speed): part 3 decides how each one works or what replaces it.
- Texts: `equipment.sets.*` and `equipment.items.*` rows in Text.csv (names stay in English in both languages).

## Crafting

- The Forge (castle building, v208: action "Craft"; "Fusion" opens the Gemstone Fusion) opens the crafting window (`prefabs/popups/Forge`,
  `views/ForgeWindow.ts`), like the user's reference picture:
  - left: the 5 slot tabs;
  - middle: the 11 set chips grouped by tower (A / B), the set name with ◀ ▶, the 5 pieces of the set (owned count);
  - right: the selected piece (picture, set, effect, set bonuses), the Raw Gemstones and resources it needs
    (have / need, red when short) and *Craft*.
- Crafting works between waves only; every crafted piece is a new item in the inventory (`items`, each with a uid).
- Pictures: `sprites/ui/equip_<slot>` placeholders tinted with the set color, until real art.
