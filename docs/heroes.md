# Heroes

Hero recruiting, stars, buffs, the Market, hero skills and Energy Cores. Part of the [Castle Defense documentation](README.md).

Heroes are recruited at the Base. Each recruit is a random pick among the heroes you do not own yet.

- **Pool:** 27 heroes: twelve 3★, nine 4★, six 5★. Each is shown as an animated card.
- **Card layers** (`CardArt`, heroes.json `"card"`), bottom to top: the hero's background
  (`sprites/cards/bg_<color>`, hero `card.bg`), the idle animation of the hero (`bundles/heroes/N_card_sheet`:
  transparent background, 212 x 334 cells, 5 x 5 grid, hero `card.frames` + `card.frameTime` or `card.durations` in
  ms per frame) and the frame of its stars (`sprites/cards/frame_<n>star`, 3 to 6, 288 x 408). Background and sprite
  are centred on the frame (offset 0, -1). The frame follows the stars the hero has now, so a promoted hero shows
  the 5-star frame. New art: `tools/atlas/import_hero_cards.py <folder>` (see Tools).
- **Drop rate:** 3★ 60%, 4★ 30%, 5★ 10%.
- **Buffs:** a hero gets one random buff per star (3 to 5 buffs). Buffs are rolled when a new game
  starts, so every game is a little different.
- **Buff types:**
  - Tower damage, attack speed, range, explosion radius
  - Crit rate and crit damage
  - Food, material and gold production; gold from kills
  - Research cost
  - Enemy physical / magic defense, damage, speed and HP reduction
- **Passives:** some 5★ heroes have an extra skill.
  - *Crossbow Specialist*
  - *Crystal Guardian*
  - *Siege Commander*
  - *Treasurer*
- **Limits:** the Base level limits how many heroes you can own (3 / 7 / 12).
- **Hero window** (`prefabs/popups/HeroInfo`): tap a hero card to open it: animated card on the left; on the right
  the buffs and the learned skills with their description, stacked from the top in a scroll area; under them two icon
  buttons, *Learn skill* and *Promote*. A locked button is grey and says why when tapped. Tap outside the window to
  close it.
- **Promotion** (research *Ascension*, Research Lab Lv 3): a hero below 5 stars goes straight to 5 stars and gets
  1 random buff it does not have yet per star gained: **2 buffs from 3 stars, 1 buff from 4 stars**. Cost (`heroes.json`
  "promotion"): from 3 stars 12,000 gold + 15,000 material + 15,000 food + 5 Energy Cores; from 4 stars 8,000 gold
  + 10,000 material + 10,000 food + 3 Energy Cores. A promoted hero gets the 5-star skill slots (1 active + 1 passive),
  and its card gets the 5-star frame.
- **Price:** each recruit costs 600 gold + 600 material + 600 food, plus 400 of each per hero you already own.

The buffs of every owned hero are permanent and stack with research.

## 6-star heroes

- **Promotion 5 → 6 stars** (research *Ascension*, between waves): open a 5★ hero (printed or promoted), then
  *Promote to 6★*. The window (`prefabs/popups/HeroPromote`, `views/HeroPromoteWindow.ts`) shows the card, the buffs
  at 5 stars and the range they get at 6, what 6 stars unlock, the materials (have / need, red when short) and the
  gold cost. Cost (`heroes.json` "sixStar.cost", temporary numbers): 500,000 gold + 100 Crystals of Life + 70 Energy
  Cores + 120 Soul Fragments.
- **What changes:**
  - every buff the hero rolled grows by a random 20-30% (each buff its own roll, one decimal; "sixStar.buffBoost");
  - the hero gets 1 new random buff of a kind it does not have yet;
  - the card gets the 6-star frame;
  - the 6-star data is created: class formation (placeholder, "coming soon"), equipment slots (weapon, armor, gloves
    and the two accessories ring + pendant, "sixStar.equipmentSlots"; items come later), deployment.
- **Result window** (`prefabs/popups/HeroUpgraded`): every buff before → after, the new buff and the other unlocks.
- **Hero window** of a 6★ hero: class formation, the 5 equipment slots (empty) and where the hero is deployed
  (*Recall* takes it out).
- **Deploy:** select a tower or building, then *Hero* in its menu (shown once you have a 6★ hero). The window
  (`prefabs/popups/HeroDeploy`, `views/HeroDeploy.ts`) lists every 6★ hero as a card: animated card, where it is now,
  what **works here** (only the stats of the hero's equipment: designed later, empty for now), the hero's buffs
  (**kingdom-wide**: they always work for the whole kingdom, deployed or not), its equipment count and a Deploy /
  Recall button; the hero that is here comes first, with a gold tint.
  At most one hero per tower / building and one place per hero: deploying a hero where another one stands sends the
  other back, and a hero deployed elsewhere moves. The hero's buffs always work for the whole kingdom; only the stats
  of its equipment work in the tower / building (equipment designed later). A purple star badge marks the tower / building
  (with the hero's name on buildings). A deployment to a tower or building that is destroyed is dropped.
- Saved in `heroSix` (class formation, equipment, deployment) next to `heroStars`.

## Market

The Base also opens the **Market** (*Market* button), a screen to trade one resource for another.
- **Trade Amount** (left): pick the resource to give; its button shows the amount you trade.
- **Receive Amount** (right): pick the resource to get (one of the three); its button shows the amount you receive.
- Any resource can be traded for any other. Set the amount with the buttons in the middle
  (-1K / -100 / +100 / +1K / +10K / Max), then *Trade*.
- Gold is worth 2, material and food 1 each. The market keeps a fee: 30% / 25% / 20% at Base Lv 1 / 2 / 3.
- Prices change every wave by up to ±20% per resource (shown on the screen), so it can pay to wait for a better wave.
  The changes come from a random seed stored in the save, so reopening the Market does not change them.
  The rate line is green when this wave's rate is better than usual and red when it is worse.
- Only between waves. Rates and fees are in `building.json` (`"trade"`).

---

## Hero skills and Energy Cores

**Energy Cores** drop from every boss (the Lich King too): `2 + floor(wave / 50)` cores per boss, +3 from wave 70
(`waves.json` "bossCoreDrop", `"bonus"`),
so later bosses give more, and the Base makes **1 Energy Core after every wave** (`building.json` base
"production"). The cores of a wave are listed in the "Wave cleared" window.

**Skill books** are sold in the Market of the Base, tab **Skill Books** (bottom right): books owned on the
left, this wave's offers on the right. Every wave brings a new random choice of 4-6 books, paid in gold
(`skills.json` "bookShop": price = 2000 x (1 + 5% per wave), +/- 20%). A book can teach any of the active
skills above or a passive skill.

**Learning** (research *Hero Scholarship*, Research Lab Lv 2): in the hero recruitment, owned heroes with a free
skill slot can learn from the *Learn skill* button of the hero window (tap the hero card). It opens
a popup listing the books the hero can learn; learning costs **1 Energy Core** and
uses up the book. 5-star heroes learn 1 active + 1 passive skill, the other heroes 1 skill (active or
passive). Learned skills are listed on the hero card.

**In battle:** when a wave starts, the Build Tower button is replaced by small cards of the heroes that
learned an active skill. The card bar is centred, 80% of its prefab width; when the cards do not fit, drag
sideways to scroll them. The skill name stays on one line: a long one slides back and forth. Tap a card to
highlight it and read its skill on the right side of the screen; drag it up out of the card bar to cast the
skill (the description hides as soon as the card is lifted). For an area skill the card goes back to its place
and the player taps the enemy path to choose where it lands (tap the card again to cancel).
An active hero skill can be used **once every 5 waves**.

**Passive skills** (`skills.json` "passives", 24) work while a hero has learned them. Each skill can only be bought
once per game, so each passive is owned by one hero at most. The books of the effect passives are only sold once
that effect is unlocked. Numbers are in each passive's `"params"`.

| Effect | Passive | What it does |
|---|---|---|
| Piercing Bolt | Skewer | Piercing Bolt goes through 4 enemies (flat damage) without Mastery, then 6 / 7 / 8 at 100 / 125 / 150% of the hit with Mastery 1 / 2 / 3. |
| Piercing Bolt | Piercing Shot (id p_long_shot) | Crossbow damage ignores 20 points of the final damage reduction (70% -> 50%). |
| Grievous Wound | Hemorrhage | An enemy dying with wound stacks bursts: every enemy within 150 px loses 5% of its max HP per stack (1/3 on bosses, no other limit). |
| Grievous Wound | Sky Hunter (id p_deep_cuts) | Every Crossbow hit on a flying enemy (the target and every enemy a Piercing Bolt goes through) also deals 10% of its max HP as true damage (no defense, no final reduction; Undead Mage minions too). |
| Hunter's Mark | Cull the Weak (id p_prey) | Crossbow damage ignores 5 / 10 / 20 points of the final damage reduction of a normal enemy under 50 / 30 / 10% HP. |
| Hunter's Mark | Focus Takedown (id p_open_season) | Every Crossbow hit also deals 2% of the max HP per Hunter's Mark stack (1/3 on bosses, no other limit). |
| Frost Explosion | Deep Freeze | A slowed enemy hit by Frost 2 more times is frozen (stunned) for 1 s. |
| Frost Explosion | Bitter Cold | Slow +35%; an enemy slowed takes +50% damage from the Crystal effects for 8 s (started again by every new slow). |
| Chain Lightning | Conductor | Jumps to slowed enemies first and stuns them for 0.3 s. |
| Chain Lightning | Overload | 3 more jumps, every jump deals +80%. |
| Arcane Vulnerability | Arcane Rupture | An enemy dying with Arcane stacks bursts: every enemy within 150 px loses 3% of its max HP per stack (1/3 on bosses, no other limit). |
| Arcane Vulnerability | Arcane Storm (id p_spell_weave) | A Chain Lightning jump on an enemy with Arcane stacks also deals 3% of its max HP per stack (1/3 on bosses, no other limit). |
| Shockwave | Aftershock | A stunned enemy takes +50% damage for 7 s; every new stun starts the 7 s again. |
| Shockwave | Tremor | Stun +0.2 s, stun-immune hit 4% to 6% max HP (before Mastery 2: +50% Shockwave damage). |
| Heavy Impact | Crusher | On an enemy that has Armor Break or is stunned at that moment: Heavy Impact's max HP share x2 (1.8% -> 3.6%). |
| Heavy Impact | Giant Slayer | +50% on bosses. |
| Armor Break | Sunder | Stacks up to 3 times. |
| Armor Break | Exposed | An enemy that gets Armor Break takes +50% critical damage for 7 s; every new or refreshed Armor Break starts the 7 s again. |
| - | Last Stand | The wall stays at 1 HP for 20 s instead of falling. Recharges in 15 waves. |
| - | Bulwark | Below 50% HP the wall defense is tripled (max 90) for 30 s. Recharges in 10 waves. |
| - | Spoils of War | After a boss is defeated, the next building production is x10. |
| - | Time Warp | After every wave, a random recharging hero skill needs 1 wave less. |
| - | Treasure Hunter | +1 gold per normal kill; +1 Energy Core and +8888 gold per boss. |
| - | Hawk's Gaze | +35% critical chance for every tower. |

The skill card of a passive that recharges shows how many waves are left.

**Special research** (Research Lab Lv 3, paid with Energy Cores as well):

| Technology | Effect | Energy Cores |
|---|---|---|
| Battle Tactics | Hero skills recharge 1 wave faster (5 -> 4 waves) | 4 |
| Twin Cast | Every hero skill can be used one more time before it recharges | 5 |
| Arcane Amplifier | +10% skill damage per level (5 levels) | 1 per level |

The research cost discount never applies to Energy Cores.
