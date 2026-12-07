# Hero equipment

Equipment and gemstones for 6-star heroes, built in parts from the user's design (*Equipment & Gemstone System*, v2).
Part of the [Castle Defense documentation](README.md).

## Parts

| Part | Content | State |
|---|---|---|
| 1 | Raw Gemstones (drop), equipment data (11 sets x 5 pieces), crafting window, inventory | done (v191) |
| 2 | Hero equipment window: equip / unequip the 5 slots, set count (3/5, 5/5) | done (v192) |
| 2b | Equipment Storage: grid of all pieces, filters, sort, lock, sell, equip from the storage | done (v193) |
| 3 | Equipment stats and set bonuses in combat when the hero is deployed in the matching tower | later |
| 4 | Production set (hero deployed in Farm, Lumber & Quarry, Research Lab) | later |
| 5+ | Gemstone awakening, sockets (towers, buildings), fusion, resonance, boss gemstones | later |

## Raw Gemstones

- Six kinds: Ruby, Sapphire, Emerald, Amethyst, Topaz, Aquamarine (`equipment.json` "gems", "gemColors").
  They are not resources (no top bar): they live in the save (`gems`) and are shown where they are used.
- Drop (`equipment.json` "gemDrop", temporary numbers): every mutant has a 25% chance to drop 1 random gem; every
  boss drops 2 to 4 random gems + 1 per 50 waves. The wave summary shows "Raw Gemstones: n".
- Picture: `sprites/ui/gem_raw` (placeholder from `tools/ui/make_equipment_icons.py`), tinted with the gem color.

## Hero equipment window (part 2)

- Opened from the Hero screen ("Equipment" at the bottom right, next to "Forge") or from a 6-star hero's window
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

- Opened from the Hero screen ("Storage", bottom right, before "Forge" and "Equipment"). Prefab `popups/Storage`,
  code `views/StorageWindow.ts`, like the user's reference picture.
- Left: filters: All, the 5 slots, By set (the sets of one tower, or the production set), each with its count.
- Middle: the crafted pieces in a 5-column grid. Frame in the set color, "E" badge on a worn piece, padlock on a
  locked one. Sort button: by set, by type (slot), newest. Count / capacity above.
- Right: the selected piece: set name, where it works, attributes (the effect sentence split as label / value),
  set bonus (pieces of the set worn by its hero, or different pieces owned; ✔ at 3/5 and 5/5), crafting recipe
  (have / need), and Lock / Sell / Equip (choose a 6-star hero; the wearer can take it off there).
- Rules (`equipment.json` "storage", temporary numbers): capacity 200 pieces, crafting stops when full; selling gives
  back sellRefund 50% of the gold and material of the crafting cost (no Raw Gemstones); a locked or worn piece
  cannot be sold; only between waves. The lock is saved (`items[].locked`).
- Placeholder pictures `sprites/ui/equip_lock` and `equip_chest` (`tools/ui/make_equipment_icons.py`).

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

- *Forge* button next to *Back* in the hero screen opens the crafting window (`prefabs/popups/Forge`,
  `views/ForgeWindow.ts`), like the user's reference picture:
  - left: the 5 slot tabs;
  - middle: the 11 set chips grouped by tower (A / B), the set name with ◀ ▶, the 5 pieces of the set (owned count);
  - right: the selected piece (picture, set, effect, set bonuses), the Raw Gemstones and resources it needs
    (have / need, red when short) and *Craft*.
- Crafting works between waves only; every crafted piece is a new item in the inventory (`items`, each with a uid).
- Pictures: `sprites/ui/equip_<slot>` placeholders tinted with the set color, until real art.
