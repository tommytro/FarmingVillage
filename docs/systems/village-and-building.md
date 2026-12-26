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

## 4. Village Defense & Raids v1 (`src/sim/raids.ts`, `src/sim/buildings.ts`, `src/sim/enemies.ts`)
- **Player-Built Fortifications** *(in `B` Build Menu, `category: 'defense'`, oriented `SE`/`SW` via `R` & flush tile-to-tile snapping)*:
  - **Timber Palisade Wall** (`3×1`, `140 HP`, `6` Timber + `2` Stone, `4` Hammer hits) & **Timber Palisade Gate** (`3×1`, `180 HP`, `8` Timber + `4` Stone + `2` Iron Ore, `6` Hammer hits).
  - **Highland Stone Wall** (`4×1`, `300 HP`, `10` Stone + `4` Timber + `2` Iron Ore, `8` Hammer hits) & **Stone Fortress Gate** (`4×1`, `360 HP`, `14` Stone + `4` Timber + `4` Iron Ore, `10` Hammer hits).
  - Press **`E`** on completed player gates to swing open / bar shut against raiders; friendly villagers pass through village gates freely. Built defenses can be demolished for a `50%` material refund.
- **Advance-Alarm Raids**:
  - Early-game safety: raids only unlock once `Lv. 2+`, `≥ 1` resident villager, a completed building, or an upgraded tent.
  - Every raid gives a **`40s` advance alarm** (top-center banner + pulsing `M` World Map warning diamond & approach line) naming the faction (**Wild Pack Stampede**, **Bandit Raiders**, **Ironclad Warband**), wave number, compass direction, and optional **`Start Now`** button.
- **High Stakes & Repair**:
  - Raiders ignore the camp sanctuary, attack the player, **permanently kill villagers** (recorded in Town Board Fallen Defenders memorial), **damage & breach** walls/gates/buildings (`damaged` state; `0 HP` breaches defenses & disables doorways), and **loot unprotected Town Chests** (stolen stacks drop back onto the field when the raider is slain).
  - Damaged structures show diegetic cracks + overhead HP bar and can be repaired via **Builder's Hammer**, **`Haul & Build` villagers**, or **Quick Repair** (`1` Timber / Stone in Building UI).
  - Victory awards player XP (`45 + wave × 20`) plus `+15` Guard XP & `+6` Friendship to surviving residents. Full raid/building HP/stolen-loot state persists in delta JSON Save/Load.
- **Planned Defense Expansion**: Watchtowers, traps, and artillery.

## 5. Neighboring Cities, Trade Caravans & Diplomacy v1 (`src/sim/diplomacy.ts`, `src/sim/worldgen/cities.ts`, `src/ui/diplomacyUi.ts`)
- **3 Seeded Neighboring Cities** (`WORLD_GEN_VERSION = 4`), connected by curved dirt **Caravan Highways**:
  - **Oakhaven** (*Timber & Grain Market Town*, Envoy **Alderman Corwin**): seeds & cooked provisions.
  - **Ironhold** (*Highland Quarry & Smithy Town*, Envoy **Warden Astrid**): iron/silver/gold ingots & ore.
  - **Thornwatch** (*Border Keep & Ranger Town*, Envoy **Captain Torin**): hides, game meat, crystals & **`Silver-Edged Highland Sword`** (Allied).
- **Dynamic Diplomatic Stances** (`-100..+100`, opened via **`K` / `Diplo [K]`** or **`[E]`** at Envoys / Caravans):
  - **Allied (`60+`)**: `-25%` barter cost, periodic supply tributes to Town Storage, and **`Call Allied Aid`** (dispatches **2 temporary Allied Vanguard Guards** during active raids, or an immediate supply cache in peace; `180s` cooldown).
  - **Friendly (`20..59`)**: `-15%` barter cost, unlocks higher-tier specialty trades.
  - **Neutral (`-24..19`)**: standard barter rates; welcome passing caravans for `+4` standing; repelling bandit raids grants `+5` (`+8` Thornwatch).
  - **Hostile (`≤ -25`)**: trade locked; launches **`Rival City Warband`** raids from the city's compass direction via `RaidManager`; restore peace with **Gold/Iron/Timber Peace Reparations**.
- **Physical Trade Caravans**: Travel along curved highways from non-hostile cities to the village edge (`~115s` interval), park for `45s` to trade (`[E]`), or can be **Ambushed** for their cargo loot at a `-45` standing penalty (instantly turns the city Hostile). Full standing/caravan/cooldown state persists in delta JSON Save/Load.
