# Systems Spec — Combat, Progression, Gathering & Farming

> Part of *FarmingVillage* docs. See [game-design.md](../game-design.md) & [architecture.md](../architecture.md).

## 1. Real-Time Action RPG Combat (`src/sim/enemies.ts`, `src/game/combatAndDeath.ts`)
- **Controls**: **`LMB`** Attack/Use Tool (aims smoothly toward mouse cursor, falling back to WASD/facing), **`Spacebar`** Dodge Dash (with i-frames, WASD-steered), **`RMB` / `Q`** Parry (with melee weapon equipped, cursor-aimed).
- **Fluid Locomotion, 3-Hit Combo & Impact Juice (`src/world/player.ts`, `src/art/playerRig.ts`, `src/art/playerWeapons.ts`)**: Snappy acceleration/deceleration (~80–90ms ramp, zero slipperiness), velocity-proportional 8-frame walk/run with turn/stop dust puffs, **3-hit alternating sword combo** (`Forehand Diagonal` → `Backhand Reverse` → `Two-Handed Heavy Overhead Cleave`, 0.58s chain window, unchanged DPS/damage) with tapered crescent pixel slash smears, collision-safe forward micro-step-in, subtle **hitstop freeze-frames** (24–65ms on melee/tool/parry impacts), damped pixel-snapped **micro camera shake**, and distinct visuals for all 9 weapon tiers (`rustic`, `iron`, `steel`, `silver`, `runic`, `spiderfang`, `cleaver`, `briar`, `battleaxe`) + 6 tool animations (`axe`, `pickaxe`, `hammer`, `hoe`, `watering_can`, `fishing_cast`).
- **Parry & Riposte**: Timing `RMB` against incoming melee hits or arrows negates all damage, deflects arrows, triggers hitstop + camera shake + metallic sparks + **`PARRY!`** popup, staggers melee attackers, and primes the next counter-strike for **`1.75×` critical damage**.
- **Enemies**:
  - Overworld wildlife: **Wild Forest Boars**, **Highland Wolves**.
  - Bandits: **Swordsmen**, ranged **Archers**, elite **Bandit Heavy Knights**, **Bandit Crossbowmen**, and greatsword **Bandit King** boss (guarding **`Highland Steel Sword`** `24 ATK`).
  - Cave monsters: **Cave Slimes**, **Cave Goblins**, **Cavern Spiders**.
  - 3-layer spawn/movement safety guarantees NPCs and enemies never spawn inside walls.

## 2. Player Vitality, Defeat Recovery & Leveling (`src/sim/playerStats.ts`)
- **No Hunger / No Mandatory Sleep**: Players explore, gather, build, and adventure freely without chore meters.
- **HP & Healing**: Pixel-art HP bar (`100/100+`) + **`DEF %` badge** (when `> 0%`) + floating `+HP/-HP` popups + hit i-frames. Eat food or drink crafted **Herbal Poultice (`+35 HP`) / Apothecary Healing Salve (`+55 HP`) / Highland Crystal Panacea (`+90 HP`)** via Quickbar `LMB`/`Space` or Backpack Right-Click (blocked at full HP; medicines also cure sick/wounded villagers). Bed/Sleeping Bag rest restores full HP.
- **Player Armor Slot (`Adventurer's Pack [I]`)**: Equip any of the 3 crafted armor tiers (**Guard Leather Jerkin** `+20 HP / 15% DEF`, **Soldier Iron Mail** `+45 HP / 30% DEF`, **Highland Plate Armor** `+70 HP / 42% DEF`) via Right-Click in Pack or `LMB`/`Space` on the Quickbar. Armor Defense stacks with *Iron Skin* skill DR (capped at `75%`), survives level-ups/respecs, is kept on fainting, and persists in `players[id].equippedArmor`.
- **Defeat Recovery**: Reaching `0 HP` wakes the hero at Camp/Home keeping **all tools, weapons, and upgrades**; gathered resources/consumables drop in a persistent **`E`-recoverable Dropped Travel Pack** (drops at cave entrance return tile if defeated underground).
- **XP & Leveling**: Defeating enemies grants XP (`Lv. 1+` bar under HP). Each level grants **`+15 Max HP`**, **`+2 Attack`**, full heal, and **`+1 Skill Point`** for the Hero Skill Tree.
- **Player Skill Tree v1 (`T` / `Skills [T]` / Clickable XP Bar — `src/sim/skills.ts`, `src/ui/skillTreeUi.ts`)**:
  - 3 branches × 3 tiers (`9` skills, free **Reset Skills** respec, persisted in `players[id].skillRanks`):
    - **Warrior**: *Blade Mastery* (`+3` Melee ATK/rank, max 3) → *Iron Skin* (`+20` Max HP & `+6%` DR/rank, max 3) → *Duelist's Stride* (`+12%` Move Speed & `+0.25×` Parry Crit/rank, max 2).
    - **Pioneer**: *Woodsman's Grip* (`+1` Axe/Pickaxe Power/rank, max 3) → *Master Mason* (`+1` Hammer Build/Repair Power/rank, max 3) → *Green Harvest* (`+1` Bonus Produce & `+25%` Food Healing/rank, max 2).
    - **Steward**: *Camp Vitality* (`+20%` Food Healing & `+15%` Combat XP/rank, max 3) → *Keen Negotiator* (`+10%` City Barter Discount/rank, max 2) → *Rally Captain* (`+15%` Villager Work Speed & `+15%` Tower/Ballista Dmg/rank, max 2).

## 3. Inventory, Quickbar & Tool-Gated Gathering (`src/sim/inventory.ts`, `src/sim/items.ts`)
- **Quickbar & Backpack**: Minecraft-style bottom hotbar (`1–9`, scroll wheel, click) + upgradeable Backpack (`I`/`Tab`; expandable via Travel Satchel). Unbound items perform no fallback swing.
- **Diegetic Damage**: Trees, rocks, and ore veins show **2–3 crack/fracture stages** directly on the sprite (no floating HP bars).
- **Tools & Gathering**:
  - **Axe**: Chops trees (Timber + Saplings; leaves clearable stumps), fallen logs (Timber + Mushrooms), and berry bushes.
  - **Pickaxe**: Mines boulders (`Highland Stone`), surface **Iron Ore**, and cave **Silver / Gold / Highland Crystal** veins.
  - **Foraging (`E`) & Replanting**: Plucks regrowing **Wild Berries** and **Woodland Mushrooms**; plant **Tree Saplings** on grass/moss to grow full choppable trees.
  - **Hammer**: Advances active construction sites (`buildPower` scales with upgrades).
  - **Fishing Rods (`Woodland Fishing Rod`, `Reinforced Highland Rod` — `src/sim/fishing.ts`, `src/ui/fishingUi.ts`)**: Aim at any procedural Pond or Lake water (`LMB` / `Space` to cast) for active `Cast → Wait → Bite (!) → Reel` fishing with a sweet-spot bar. **4 species** (**Brook Trout**, **Golden Perch**, **Highland Salmon**, **Silver Lake Pike**) scaling with depth, **Lake Docks / Harbor Piers**, **Rowboats**, rain (`-25%` wait), and active ripple spots (`10–16%` sunken ore/coin bonus; Winter pauses slightly slower). Cooks into **Campfire Grilled Fish** (`+38 HP`), **Smoked Highland Salmon** (`+60 HP`), and **Highland Fish Chowder** (`+75 HP`).

## 4. Farming & Crops (`src/sim/farming.ts`)
- **Garden Hoe**: Freeform tilling on open grass/moss into 2:1 isometric soil beds (reversible when empty; blocks building placement until cleared).
- **Watering Can**: Refillable at any procedural pond/lake shore (`12` charges); wet soil grows `~2.2×` faster. **Rain weather** auto-waters every farm tile.
- **Starter & Seasonal Crops (`src/sim/farming.ts`)**: **Highland Turnip** (`Spring +25%`), **Golden Wheat** (`Summer +25%`), **Wild Carrot** (`Autumn +25%`), **Highland Sun Melon** (`Summer +45%`), **Autumn Pumpkin** (`Autumn +50%`), and winter-hardy **Winter Frostroot** (`Winter +40%`, **grows right through Winter!**) — `4` growth stages (`Seeded → Sprout → Growing → Mature`). Pressing **`E`** harvests produce + `1–2` replacement seeds. Standard crops safely pause in Winter; per-plot growth scales with nearby **Wooden Beehive** pollination (`+20%` per hive, max `+40%`).
- **Orchards & Beekeeping (`src/sim/exploration.ts`)**: Harvest **Highland Apples** & **Golden Pears** from wild or planted (`apple_sapling`/`pear_sapling`) orchard trees (`[E]`, `90s` regrowth, paused in Winter). Build **Wooden Beehives** (`beehive`, `1×1`) to collect **Wild Highland Honey** (up to `3` jars, hibernates in Winter) and pollinate nearby crops/orchards.
- **Expanded Boss & Shrine Gear**: **Ironfang Warlord** (`dread_warlord`, `260 HP`, `26 ATK`, `320 XP`), **Broodmother Spider** (`cave_broodmother`, `175 HP`, `19 ATK`), **Goblin Warchief** (`goblin_warchief`, `220 HP`, `22 ATK`), **Crystal Golem** (`crystal_golem`, `300 HP`, `27 ATK`), **Briar Captain** (`briar_captain`, `210 HP`, `20 ATK`, ranged), **Frostpeak Champion** (`frostpeak_champion`, `285 HP`, `28 ATK`), **Runic Highland Blade** (`runic_blade`, `28 ATK`, Forge recipe unlocked at Runeblade Monolith), Forge-craftable & vault loot **`Spiderfang Blade` (`22 ATK`)**, **`Warchief's Cleaver` (`25 ATK`)**, **`Crystal Aegis Armor` (`+85 Max HP, 46% DEF`)**, **`Briar Longblade` (`23 ATK`)**, **`Frostpeak Battleaxe` (`27 ATK`)**, **Frostroot Elixir** (`+100 HP` / T3 panacea), **Honey-Glazed Feast** (`+110 HP`), **Spiced Apple Cider** (`+48 HP`), plus seasonal festival delicacies (**Blossom Cake** `+65 HP`, **Solstice Punch** `+55 HP`, **Harvest Pie** `+80 HP`, **Frosttide Loaf** `+90 HP`).

## 5. Interactive World Map (`src/sim/worldMapState.ts`, `src/ui/mapUi.ts`)
- **`M` World Map Modal** (clean main HUD, no permanent corner minimap), screen-aligned isometric directions (`W/A/S/D`).
- **Exploration Fog of War**, dynamic **POI Discovery** toasts, live player/villager/building/farm/chest/Town Boundary/Dropped Pack markers, teal **Cave** legend dots, and clickable **Custom Waypoint Pins** (all persisted in Save & Load).
