# Research

The research tree: branches, tiers, technologies and costs. Part of the [Castle Defense documentation](README.md).

Research is a **tree** (`research.json`): 6 branches side by side, 3 tiers from top to bottom.
- **Tier N needs Research Lab Lv N.**
- **A node needs its parent** (the node above it in the same branch) **at max level.**
- Some tier 2 nodes give only **half of their levels** until the Lab reaches Lv 3 (`"halfCap"`).
  *Armor Piercing* and *Spell Piercing* have three nodes each: I (tier 1, 2 levels), II (tier 2, 3 levels) and
  III (tier 3, 5 levels), -10 enemy def per level (100 in all). Old saves get their level split over the three.
- The tree window (`prefabs/popups/ResearchTree`): the whole height of the tree fits on screen at first. Drag to
  move around; zoom with the **- / +** buttons, the mouse wheel or two fingers; the branch buttons at the top jump to
  a branch. Tap a node: a confirm window shows what it does, its level and its cost (*Research* / *Cancel*); a locked
  or finished node shows an info window with the reason. Lines light up in the branch color once the parent is done.
- Layout: tiers are well apart (dashed line between two tiers), nodes of a branch 34 px apart, and two branches twice
  as far (68 px) with a frame bar (the top bar frame, standing up) between them.
- Nodes: the branch color as a dark-to-bright band gradient (like the hero card backgrounds) with a darker frame of
  the same color; open nodes are a little darker than finished ones, locked nodes are grey. Pictures come from
  `"icon"` (`sprites/research/<name>`, served by the research atlas, see Tools); nodes without a picture show a short
  text (`"label"`).

| Branch | Tier 1 (Lab Lv 1) | Tier 2 (Lab Lv 2) | Tier 3 (Lab Lv 3) |
|---|---|---|---|
| Offense | Flat bonuses: +10 damage, +0.05 attacks/s (Ballista 10%), +4 px range (10 levels each); Armor / Spell Piercing I | Damage % (+3%), Attack speed % (+3%), Range %, Crit rate (+2%), Explosion radius; Armor / Spell Piercing II | Aerodynamics, Smart Targeting (then Focus Fire), Crit damage; Armor / Spell Piercing III |
| Economy | +25 food / material per building per wave, +150 gold per wave (only the Base makes gold), +5 gold per kill (4 levels each) | Food / material / gold production %, gold from kills % | One more % node for each, Scholarship (-4% research cost per level) |
| Fortification | +500 wall HP per level (5 levels) | Wall HP %, Wall defense (+3 per level, half levels) | Spirit of Guardian (wall defense in %), Self-Mending Stone (+2% max HP back after each wave), Masonry Guild (-8% repair cost); Halo Spire (unlocks the tower, needs both at max), then Warding Halo (4 levels, shield HP and defense), then Empowering Halo (5 levels) and Mending Halo |
| Tower Effects | - | Unlock each of the 9 effects, then its first 5 rate levels | 5 more rate levels per effect; Arcane Mastery; Crossbow / Crystal / Catapult Attunement under it (+5% effect chance per level for that tower, 5 levels); Tower Awakening, then the 9 effect Masteries (3 levels each) |
| Heroes | - | Hero Scholarship (heroes can learn skills) | Ascension (hero promotion), Battle Tactics, Twin Cast, Arcane Amplifier |
| Curses | - | Weakening Hex, Withering Curse, Slow / Stun duration (half levels) | (full levels) |

**Tier 4 - Crystal of Life** (Research Lab Lv 3, the row above the endless row; research.json tier 4, `"hiddenUntil": "crystal"`):
hidden with its row until the player owns a Crystal of Life (or has researched one of its nodes). Its nodes cost
Crystals of Life + Energy Cores (never discounted), are not needed by Tower Awakening and the Guide does not
count them (`"outsideAwakening"`):
*Armor Piercing IV* / *Spell Piercing IV* (-10 enemy def per level, 5 levels), *Ballista* (unlocks the tower),
(every level costs Crystals of Life, which grow with the level like the cores: Piercing IV / Spell Piercing IV 2 / 3 / 4 / 6 / 8 crystals + 3 / 4 / 6 / 9 / 14 cores, Runic Plating 2 / 3 / 4 / 5 / 6 + 3 / 4 / 5 / 6 / 8, Ballista and Halo Overload 4 + 6, Halo Awakening 3 / 5 / 7 + 6 / 8 / 12, the three effect technologies 3 / 5 / 7 + 3 / 4 / 6; 134 crystals in all, the bot finishes the tier before wave 140),
*Runic Plating* (+2 wall def per level above the max 80 of Wall Plating, 5 levels, 90 at most: building.json
`wall.maxDefPlus`), *Halo Overload* (a Halo Spire shield broken by the enemies rises again once per wave, 5 s
later, at full HP) and, below it, *Halo Awakening* (every Halo Spire shield +40% of the wall max HP per level, 3 levels:
+40 / +80 / +120%; icon to come, it uses the Halo Overload one), and in the effects branch *Rending Bolt* / *Storm Surge* (below the Piercing Bolt / Chain Lightning Mastery: the max HP share of the pierced enemies / jumps, 3 levels) and *Relentless Impact* (below Crushing Weight: more Heavy Impact max HP hits per enemy); icons to come, they use their parent ones. Their icons are the parent icons with a crystal badge (`tools/research/badge_icon.py`).

**Tier 5 - Castle buildings** (Research Lab Lv 3, between tier 4 and the endless row; research.json tier 5, outside
the Tower Awakening rules): in the economy branch, *Forge* and *Warehouse* (1 level each, no parent node, no icon yet:
the node shows its label) unlock these castle buildings (`buildingUnlock:forge` / `buildingUnlock:warehouse`; cost
800 gold + 1200 material + 1200 food, temporary).

**Endless row** (Research Lab Lv 3, at the bottom of the tree; research.json tier 6): *Masterwork Ammunition* (+5 base damage per level,
added before the % bonuses, under the Damage % node) and *Living Stone* (+5% wall HP per level, under the Wall HP % node) have no max level.

**Tower Awakening** (Tower Effects, tier 3, 1 level, `"requiresAll"`): the last step of the tree, below a line of
its own at the end of tier 3. It needs every technology above that line at max level (endless ones aside): the
lowest node of every column is linked to it. Below it: the 9 effect Masteries (each under its effect's column; Armor Break comes before Heavy Impact so the three
Masteries with a second step are evenly spaced) and,
in the Fortification branch, Warding Halo, then Empowering Halo and Mending Halo (`"afterAwakening"`: not needed for
Tower Awakening, and they do not need it either). Its info window counts the technologies still missing.

Flat bonuses are added to the base value before the % bonuses. Research costs are much lower than in earlier
versions so the whole tree above the awakening line, Tower Awakening and every building can be done before wave 50,
and the rest before wave 80: technologies above the awakening line x0.18, Tower Awakening x0.4, the ones under it
x0.5, rounded to nice numbers (`baseCost`; Energy Cores and the endless technologies unchanged;
`tools/balance/scale_costs.py`).

**Old saves** (before the tree) keep their technology levels: every node with a level gets its parents at max
level for free, effect research is split into the Unlock node + the two rate nodes, and *Hero Scholarship* is
given when the Research Lab is Lv 2 or more. Saves made before the Mastery technologies get Mastery 3 for every
effect whose two rate technologies are at max level, so those effects keep their full strength.
