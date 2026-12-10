# Gameplay

How a run works: the two phases, resources, saving, tutorials and the castle buildings. Part of the [Castle Defense documentation](README.md).

The game always runs in landscape. One run is a loop of two phases:

1. **Preparation.** Nothing attacks you.
   - **Inside the castle:** build, upgrade, move or destroy buildings on a large scrolling map.
   - **Outside the wall:** place, move, upgrade or destroy defense towers in the defense area behind the wall.
   - Recruit heroes, research technologies, repair the wall and save the game.
   - **Build modes** (the button next to *Cancel placement*, shown while placing; the choice is kept with the
     settings):
     - **Free placement**: tap anywhere inside the area (the default).
     - **Grid placement**: the ghost snaps to the nearest grid spot, so towers and buildings line up in rows and
       columns; while placing, row / column lines show the grid (a dark line under a light one). Inside the castle
       the cells are lined up with the Base (building.json `map.gridCell`, 264 px = a building + the gap), drawn
       above the buildings. In the defense area the grid has 6 x 6 square cells (the 36 towers; tower.json
       `battlefield.grid`, 52 px cells centered in the area): a tower stands in the middle of its cell, its foot
       `footY` 6 px above the bottom of the cell, where a dot is drawn. Towers and buildings already placed freely
       stay where they are.
     - While placing a tower (both modes) the ghost is the tower itself (base + weapon, see-through, red where it
       cannot stand) with a dot in the middle of its bottom edge, its cell (grid mode) and its attack range.
2. **Combat.** Press **Start Wave**. Monsters walk from the right towards the wall and the towers
   fire by themselves. You can pause, change the game speed (x1 / x2 / x3 / x5 / x10), change a tower's
   target mode and open its info. Building and saving are locked until the wave is over.

When every monster of the wave is dead:
- the gold from kills and the production of every building are added to your resources;
- the game saves automatically;
- the next wave is ready.

If the wall's HP reaches 0, the game is over.

**Starting resources:** 600 food, 700 material, 700 gold.

**Crystal of Life:** a fifth resource, dropped by the late bosses (see [Active skills](active-skills.md)); shown only once you have one.

**Soul Fragment:** a sixth resource, dropped by every boss from wave 150 (`waves.json` "bossSoulDrop": base 3
+ 1 per 25 waves after 150, temporary numbers). It is used to promote heroes to 6 stars (see [Heroes](heroes.md)).
For now it uses the Crystal of Life icon tinted purple (`building.json` "resourceIcons.tints"); shown in the top bar
only once you have one, and in the wave summary rewards.

**Energy Core:** a fourth resource: the Base makes 1 per wave and bosses drop more (see [Hero skills and Energy Cores](heroes.md#hero-skills-and-energy-cores)). It is shown in the top bar and cannot be traded in the Market.

**Saving:** one autosave slot (written after every wave and when the app goes to the background)
and three manual slots. Saving is only possible during preparation.

**Tutorials** (`config/guide.json`, `views/Tutorial.ts`): the first time the player opens a part of the game
(castle, battlefield, first battle, heroes, hero window, Market, skill books, research tree), notes pop up one after
the other. The part a note is about gets a red frame and the rest of the screen is dimmed; *Next* goes to the next
note, *Got it* gives the game back (the game is paused meanwhile). Which tutorials were seen is kept on the device,
not in the saves. The **Tutorials** button of the main menu and of the pause menu lists them all; *Show again* makes
them pop up again. Prefabs: `items/TutorialFrame` (dark boxes and red border, sized in code around the framed part)
and `popups/Tutorials` (Tutorials window; its topics are ButtonTemplate buttons with a "NEW" mark); each note is a
PopupTemplate (see below) without its veil.

**Guide** (`views/Guide.ts`, `config/guide.json` "stages"): the "i" button at the bottom right of the castle opens
the goals of a game by stage, in the order a good player reaches them (like the progression bot):

| Stage | Goals (priority) |
|---|---|
| Every wave | Enemy armor of the next wave: Armor / Spell Piercing (5), wall above 70% (4) |
| Before wave 30: Build the castle | Base at max level, Farms, Workshops, Research Lab (5); all towers, towers at Lv 3 (4); buildings at the Base level, Hero Scholarship, 35 technologies at max level (3); 2 heroes (2) |
| Before wave 50: Finish the research tree | Every technology above the Awakening line, Tower Awakening (5); 12 heroes, 4 Halo Spires, Smart Targeting (4); a skill for every hero (3) |
| Before wave 70: Masteries and 5-star heroes | Effect Masteries (5); 5-star heroes, rest of the tree (4); every skill slot (3); endless research Lv 20 (2) |
| Before wave 90: Endless research | Masterwork Ammunition Lv 50 (5), Living Stone Lv 50 (4) |
| Before wave 140: Crystals of Life (Tier 4) | Collect Crystals of Life (5); the order to spend them: step 1 Ballista (5), step 2 Rending Bolt / Storm Surge / Relentless Impact (4), step 3 Halo Overload / Halo Awakening (3), step 4 Armor / Spell Piercing IV (3), step 5 Runic Plating (2) |
| After wave 140 | Masterwork Ammunition Lv 70 (5), Living Stone Lv 70 (4) |

The priority 1-5 is shown as stars (5 = do it first). The current stage is marked *now*; when all its goals are
reached early, the next stage becomes the current one. Unfinished goals of a past stage move to the current stage,
marked *late*. Reached goals are greyed out with a tick; a red dot marks the goals of the current and past stages
that can be done right now (not the future ones), and the castle button gets a red dot when there is at least one.
The window is `popups/GuideWindow`: overall progress bar (goals of every stage up to the current one), then each stage
as a section that a tap on its head collapses / expands (past stages start collapsed), its goals in a card. A tap on a
goal closes the Guide and opens what it needs: the research tree centred on the technology with its window open, the
castle building (selected) or the Build menu, the battlefield (with the Build Tower menu) or the heroes
(`GuideItem.target`, `Guide.go`). A tap on the stars shows what the priority means. `items/GuideButton` is the
castle button. Stages, goals and priorities are tuned in guide.json.

**Popup and button templates**: `prefabs/popups/PopupTemplate` (`views/common/PopupTemplate.ts`) is the one prefab of
every simple popup (confirm, message, info windows, learn a skill, the build menus, the tutorial
notes, the Guide). It has the popup frame, the title scroll, a text (`Body`), a free area for content made in code
(`Content`) and a button bar; `openPopup(parent, { title, body, width, height, veil, buttons: [{ text, color, width,
onClick, keepOpen }] })` sets the texts and adds the buttons side by side, centered. `prefabs/items/ButtonTemplate`
(`views/common/ButtonTemplate.ts`) is the one text button of the items: popup buttons, save slot Load / X buttons,
build row Build buttons (the item prefabs keep an empty slot node: `slotButton(slot, text, options)`), the Build Tower
button and the skill book price buttons (`costButton`: text over a cost row), the Tutorials topics
(`templateButton(parent, text, { color, width, height, fontSize, onClick })`). The popups with their own layout
(Pause, Settings, Save / Load, Hero window, research tree, New Hero, Tutorials) keep their prefab.

---

## Castle buildings

Buildings are placed freely inside the castle's build area. They do not snap to a grid and
cannot overlap. Every building has 3 levels, and the Base level limits everything else.
Destroying a building refunds 50% of its build cost.

| Building | Produces after each wave (Lv 1 / 2 / 3) | Limit | Notes |
|---|---|---|---|
| **Base** | 120 / 250 / 900 gold | 1 (fixed in the centre) | Raises the tower limit (10 / 20 / 36), the hero limit (3 / 7 / 12), the number of other buildings and the max tower level. Upgrade: 900 gold + 500 material + 400 food, then 4000 gold + 6000 material + 6000 food. |
| **Farm** | 95 / 150 / 495 food | 5 per Base level | Build: 60 gold + 100 material |
| **Lumber & Quarry** | 115 / 180 / 480 material | 5 per Base level | Build: 80 gold + 80 food |
| **Research Lab** | nothing | 1 | Opens the research tree. Lab Lv 1 / 2 / 3 opens tier 1 / 2 / 3 of the tree (see [Research](research.md)). |
| **Forge** | nothing (1 level) | 1 | Needs the *Forge* research (tier 5). Actions: Craft (hero equipment), Fusion (gems). Build: 2000 gold + 3000 material + 1500 food (temporary). |
| **Warehouse** | nothing (1 level) | 1 | Needs the *Warehouse* research (tier 5). Action: Storage (Equipment Storage, and the Gemstone Storage from it). Build: 1500 gold + 2500 material + 1500 food (temporary). |
