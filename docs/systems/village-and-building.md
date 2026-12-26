# Systems Spec — Village Building, Villagers, Economy & Defense

> Part of *FarmingVillage* docs. See [game-design.md](../game-design.md) & [architecture.md](../architecture.md).

## 1. Building Construction, Upgrades & Grid Placement (`src/sim/buildings.ts`, `src/world/map/placement.ts`)
- **Starter Lineup**:
  - **Adventurer's Tent**: Stays a tent with **1 size upgrade** (`Tier 0 Adventurer's Tent` → `Tier 1 Large Expedition Tent`, expanding both exterior and separate interior scene).
  - **Small House** (`3×3` tiles): Separate permanent starter home (`16` Timber + `12` Stone + `4` Iron Ore, `15` Hammer hits, `2` Villager Beds, cozy interior + built-in chest).
  - **Craftsman's Workbench** (`2×1` buildable station).
- **3-Stage `Plan → Supply → Build` State Machine**:
  - States: `active | supplying | building | damaged`.
  - Interacting opens the **Building Supply UI alongside Player Inventory** (item transfer + **Quick Add** buttons + **`Start Build`**).
  - Placed plans render as walkable **wooden corner stakes + rope** (`supplying`, cancelable for full material refund).
  - Clicking **`Start Build`** raises solid **Timber Scaffolding** (building offline/unusable) and requires **Hammer** hits (`buildPower` scales with hammer upgrades; early builds take `~10–15` hits).
  - Late-game upgrades scale steeply in labor so the player relies on villagers hauling materials and hammering alongside them.
  - Completed permanent buildings auto-blend a **dirt/cobble doorstep pad** into the terrain baker.
- **Hybrid Grid + Curated Plots Placement**:
  - **`B` / `BUILD`** button (`I`/`Tab` for Backpack), **`R`** rotates between **SE** and **SW** front-facing doorways, **`RMB`/`Esc`** cancels.
  - Near-player placement reach (`~6` tiles); valid green vs. blocked/out-of-range red preview.
  - All solid & resource-bearing obstacles block placement until manually cleared (only cosmetic grass/ferns auto-clear).

## 2. Storage Chests & Crafting (`src/sim/storage.ts`, `src/sim/crafting.ts`)
- **Independent 18-Slot Chests**: Craftable/placeable **Wooden Storage Chests** (`1×1`), built-in Large Tent / Small House interior chests, bandit loot chests, and cave Vault chests. Supports Click-to-Move, Shift+Click Quick Transfer, and **Deposit Matching**.
- **Town-Boundary Storage Pulling**: Inside Town Boundaries, Crafting and Building Supply (`Quick Add`) display and pull from **Pack + Town Chests** (Pack first). Outside Town Boundaries, Pack-only.
- **Workstations**:
  - **Campfire (`E`)**: Cooking (**Hearty Campfire Stew**, **Highland Berry Tart**, **Roasted Meat**) and starter **Iron/Silver/Gold** smelting.
  - **Craftsman's Workbench**: Wooden Storage Chests, **Iron Builder's Hammer** (`buildPower: 2`), **Tempered Iron Axe** (`chopPower: 2`), **Reinforced Pickaxe** (`minePower: 2`), **Tempered Iron Sword**, **Silver-Edged Highland Sword** (`20 ATK`), and **Travel Satchel** backpack expansions (`+9` slots/upgrade).

## 3. Villagers v1, Roles & Social Simulation (`src/sim/villagers.ts`, `src/ui/villageUi.ts`)
- **Recruitment**: Completing a **Small House** adds `2` Villager Beds and attracts wandering travelers; outer-world captive rescues join immediately (starting with **Elara** at the NE Bandit Scout Outpost).
- **Town Task Board (`E` at Board or `V` Hotkey)**: `HIGH / NORMAL / OFF` priorities for:
  - **Haul & Build** (hauls from Town Chests to staked plans & hammers active builds)
  - **Farm & Water** (waters dry soil & harvests ripe crops into Town Chests)
  - **Woodcut & Gather** (gathers nearby timber & berries into Town Chests)
  - **Cave Mining** (villagers physically travel to claimed Permanent Ore Seams, enter the cave, mine rare ores underground, and haul them back to Town Chests)
  - **Village Guard** (patrols & defends against nearby enemies)
- **Traits & Learn-by-Doing Role XP**: Unique trait affinities (*Sturdy Mason*, *Green Thumb*, *Keen Forester*, *Gentle Hands*, *Stalwart Heart*) + ranks (`Novice → Apprentice → Journeyman → Master`) earned through work.
- **Social Foundations**: Male & Female Adult villagers with **`E` Talk**, **Item Gifting**, **Friendship Hearts (`0–5 ♥`)**, Roster cards (gender, stage, trait, HP, role ranks, task), live World Map icons (`Mining Underground` when inside caves), and full Save/Load persistence.
- **Planned Expansion**: Essential specialist roles (e.g., **Village Healer** — without one, sickness can kill), NPC & player **marriage/children**, aging across M/F **`Baby → Child → Teenager → Adult`** (immortal adults for now), and **physical escortable/ambushable trade caravans** between towns.

## 4. Village Defense & Diplomacy (Loop 3 — Planned)
- **External Threats**: Rival cities, bandits, and wild animals attack with **advance alarms** (never unfair blindside raids).
- **High Stakes**: Villagers can be wounded or permanently killed; buildings can be damaged/destroyed; stockpiled resources can be looted.
- **Fortifications & Combined Defense**: Player builds walls, gates, defenses, watchtowers, traps, and artillery and fights alongside villagers.
- **Dynamic City Diplomacy**: Neighboring cities start **Neutral** and shift **Friendly/Allied** or **Hostile/Rival** based on player actions.
