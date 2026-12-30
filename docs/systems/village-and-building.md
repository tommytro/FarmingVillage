# Systems Spec — Village Building, Villagers, Economy & Defense

> Part of *FarmingVillage* docs. See [game-design.md](../game-design.md) & [architecture.md](../architecture.md).

## 1. Building Construction, Upgrades & Grid Placement (`src/sim/buildings.ts`, `src/world/map/placement.ts`)
- **Starter Lineup**:
  - **Adventurer's Tent**: Stays a tent with **1 size upgrade** (`Tier 0 Adventurer's Tent` → `Tier 1 Large Expedition Tent`, expanding both exterior and separate interior scene).
  - **Small House** (`3×3` / `4×4` footprint, **`3` Beds**, `family_home`) → upgrades to **Family Homestead** (**`5` Beds**, `340 HP`, `20` Timber + `16` Stone + `4` Iron Ingot). Separate permanent home with cozy interior + built-in chest.
  - **Timber Longhouse** (`4×4`, **`6` Beds**, `group_dwelling`, `24` Timber + `16` Stone + `4` Iron Ore; currently `TEMP` cool slate-tinted `cottage_tier1.png` pending dedicated sprite) → upgrades to **Highland Longhall** (**`10` Beds**, `420 HP`, `30` Timber + `24` Stone + `6` Iron Ingot). Shared dormitory for single settlers & guards.
  - **Shop Worker Beds (`shop_quarters`)**: **Blacksmith Forge** includes **`1` worker loft bed**; **Village Granary** includes **`2` farmhand loft beds**.
  - **Home-Gated Marriage, Children & Aging**: Single recruits prefer Shop Quarters & Group Dwellings so private Family Homes remain open. Villagers can **only marry** if an **available private Family Home** (`Small House` / `Family Homestead` without a married couple) exists, and can **only have children** if their shared Family Home has open bed capacity (`3` beds = `1` child; upgrading to `Family Homestead` `5` beds fits up to `3`). Children age automatically (`Baby → Child → Teenager → Adult`); only adults take `Guard`/`Soldier` duty or combat gear.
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
  - **Frontier Scouting** (`scout` duty / `Scout` crest, amber compass chevron; explores uncharted Fog of War via A* to uncover landmarks, caves & neighboring cities for trade, retreating when wounded; `Novice → Master` perks increase travel speed `1.08–1.32×` and vision radius `6.8–10.5t`)
- **Per-NPC Duty Assignments (`Civilian | Guard | Soldier`)**: Segmented toggle on every resident card in the Town Roster and inside the Talk modal (`src/sim/villagers.ts`), persisted across Save/Load. Duty strictly governs **behavior & stationing** — zero innate HP/defense/attack bonuses come from role assignment. All NPCs share **`100` Base Max HP** (`VILLAGER_BASE_MAX_HP`), augmented by **Traits** (`+0` to `+25` Max HP), **Guard Experience** (`+10` Max HP & `+2` ATK per rank), and **Equipped Gear** (Armor HP/DEF & Weapon ATK):
  - **Civilian**: standard worker following Town Task Board priorities.
  - **Guard**: overhead Frontier Cobalt shield crest; prioritizes stationing near **Watchtowers** & **Garrison Banner Posts** (`+manning` fire-rate/damage bonus).
  - **Soldier**: overhead crimson/amber diamond crest; prioritizes stationing near **Heavy Ballistas** & **Garrison Banner Posts**.
  - Dedicated Guards and Soldiers ignore Town Task Board `Village Guard: OFF` and engage threats within an expanded radius (`20` tiles peace / `28` tiles raid). Allied Vanguard reinforcements spawned by Diplomacy equip **`Tempered Iron Sword` + `Soldier Iron Mail`** (`100` base + `25` trait + `20` Journeyman XP + `45` armor = `190 HP`, `30%` DEF).
- **NPC Equipment System (`src/sim/items.ts`, `src/sim/crafting.ts`, `src/sim/villagers.ts`)**:
  - Two slots per resident (`weapon` & `armor`), managed in the **Talk Modal** pulling from Pack + Town Chests (fallen villagers drop equipped gear onto the ground).
  - **Craftable Armor Tiers** (Workbench; `TEMP` reused icons pending image-generator quota reset):
    - **Guard Leather Jerkin** (`guard_leather_armor`): `+20 Max HP`, `15% DEF` (`4` Wild Hide + `2` Timber).
    - **Soldier Iron Mail** (`soldier_iron_armor`): `+45 Max HP`, `30% DEF` (`3` Iron Ingot + `3` Wild Hide).
    - **Highland Plate Armor** (`knight_plate_armor`): `+70 Max HP`, `42% DEF` (`4` Iron Ingot + `2` Silver Ingot + `2` Wild Hide).
  - **Weapon Slot**: accepts any sword (`Frontier Short Sword` craftable at Workbench, `Tempered Iron Sword`, `Silver-Edged Highland Sword`, `Highland Steel Sword`). Formula: `4 + weaponATK + guardRank*2 + (stalwart_heart ? 3 : 0)`.
- **Traits & Learn-by-Doing Role XP**: Unique trait affinities (*Sturdy Mason*, *Green Thumb*, *Keen Forester*, *Gentle Hands*, *Stalwart Heart*) + ranks (`Novice → Apprentice → Journeyman → Master`) earned through work.
- **Social Foundations**: Male & Female Adult villagers with **`E` Talk**, **Item Gifting**, **Friendship Hearts (`0–5 ♥`)**, Roster cards (gender, stage, trait, HP, role ranks, task), live World Map icons (`Mining Underground` when inside caves), and full Save/Load persistence.
- **Smart A* Pathfinding & Navigation (`src/sim/pathfinding.ts`)**: Villagers, Trade Caravans, Livestock (`follow_player` / hitched animals), and Enemies steer around walls, buildings, trees, boulders, and ponds via a pure-TS `WorldNavGrid` binary-heap A* grid (`preferRoads: true` on long hauls/trade routes, `allowPlayerGates: true` for friendlies and `false` for enemies). Navigation marks dirty automatically on prop removal and building/wall/gate changes, triggering mid-route repathing plus tangent steering & stuck recovery.
- **Planned Expansion**: **Guard Barracks / Guild Hall / Tavern / Windmill** specialist buildings and additional interior scenes. *(Village Infirmary & Healer role, Player Marriage/Family, Wooden Beehive & Highland Waystone all implemented!)*

## 4. Village Defense & Raids v1 (`src/sim/raids.ts`, `src/sim/buildings.ts`, `src/sim/enemies.ts`)
- **Player-Built Fortifications** *(in `B` Build Menu, `category: 'defense'`, oriented `SE`/`SW` via `R` & flush tile-to-tile snapping)*:
  - **Timber Palisade Wall** (`3×1`, `140 HP`, `6` Timber + `2` Stone, `4` Hammer hits) & **Timber Palisade Gate** (`3×1`, `180 HP`, `8` Timber + `4` Stone + `2` Iron Ore, `6` Hammer hits).
  - **Highland Stone Wall** (`4×1`, `300 HP`, `10` Stone + `4` Timber + `2` Iron Ore, `8` Hammer hits) & **Stone Fortress Gate** (`4×1`, `360 HP`, `14` Stone + `4` Timber + `4` Iron Ore, `10` Hammer hits).
  - **Timber Watchtower** (`2×2`, `220 HP`, `8` Hammer hits, dusk/night amber lantern glow) — auto-fires arrows (`range 10.5`, base `1.75s / 12 dmg`; manned within `3.0` tiles: `1.08s / 18 dmg` Guard, `1.32s / 18 dmg` Soldier).
  - **Heavy Ballista** (`2×2`, `240 HP`, `10` Hammer hits) — fires siege bolts prioritizing raiders, `bandit_knight`, and `bandit_king` (`range 13.5`, base `2.9s / 32 dmg`; manned: `2.0s / 38 dmg` Soldier, `2.35s / 38 dmg` Guard).
  - **Iron Spike Trap** (`1×1`, `80 HP`, `3` Hammer hits, **walkable — zero collider**, flush snapping) — deals `16 dmg` per `1.6s` per enemy with `10 HP` structural wear (repairable with Hammer).
  - **Garrison Banner Post** (`1×1`, `130 HP`, `4` Hammer hits) — rallying post for Guards/Soldiers with faster HP regen within `5.5` tiles.
  - Press **`E`** on completed player gates to swing open / bar shut against raiders; friendly villagers pass through village gates freely. Built defenses can be demolished for a `50%` material refund.
- **Active Fortification Combat (`src/sim/defenseCombat.ts`)**: Friendly arrows/bolts hit within `0.92` tiles (granting `50%` XP & full loot drops on kills) and stop on solid walls. Watchtowers, Heavy Ballistas, and Garrison Banner Posts display cobalt markers on the `M` World Map (crimson when damaged).
- **Advance-Alarm Raids**:
  - Early-game safety: raids only unlock once `Lv. 2+`, `≥ 1` resident villager, a completed building, or an upgraded tent.
  - Every raid gives a **`40s` advance alarm** (top-center banner + pulsing `M` World Map warning diamond & approach line) naming the faction (**Wild Pack Stampede**, **Bandit Raiders**, **Ironclad Warband**), wave number, compass direction, and optional **`Start Now`** button.
- **High Stakes & Repair**:
  - Raiders ignore the camp sanctuary, attack the player, **permanently kill villagers** (recorded in Town Board Fallen Defenders memorial), **damage & breach** walls/gates/buildings (`damaged` state; `0 HP` breaches defenses & disables doorways), and **loot unprotected Town Chests** (stolen stacks drop back onto the field when the raider is slain).
  - Damaged structures show diegetic cracks + overhead HP bar and can be repaired via **Builder's Hammer**, **`Haul & Build` villagers**, or **Quick Repair** (`1` Timber / Stone in Building UI).
  - Victory awards player XP (`45 + wave × 20`) plus `+15` Guard XP & `+6` Friendship to surviving residents. Full raid/building HP/stolen-loot state persists in delta JSON Save/Load.

## 5. Neighboring Cities, Real-Resource Trade Routes & Diplomacy (`src/sim/diplomacy.ts`, `src/sim/tradeEconomy.ts`, `src/sim/worldgen/cities.ts`, `src/ui/diplomacyUi.ts`)
- **3 Seeded Neighboring Cities** (`WORLD_GEN_VERSION = 4`+, curved Caravan Highways + inter-city trade roads):
  - **Oakhaven** (*Timber & Grain Market Town*, Envoy **Alderman Corwin**): produces timber, crops, seeds, eggs; refines stew/tarts/feed from real inputs; needs stone, ore, ingots, hides, meat.
  - **Ironhold** (*Highland Quarry & Smithy Town*, Envoy **Warden Astrid**): produces stone, iron/silver/gold ore; smelts ingots from real ore + timber; needs timber, crops, stew, hides, cheese.
  - **Thornwatch** (*Border Keep & Ranger Town*, Envoy **Captain Torin**): produces hides, meat, timber, wool, crystals; roasts meat from real meat + timber; needs wheat, stone, iron, stew, milk.
- **Strict Real-Resource & Scarcity Economy (`src/sim/tradeEconomy.ts`)**:
  - Zero fabricated trade items or rarity-weighted prices. Every city tracks real `stock`, `reserveTargets`, **`herds` & `herdReserveTargets`**, `coins`, and dynamic **`cartsTotal` (`1–5`)** (`20s` production/refinement/consumption cycle).
  - **Pure Scarcity Fee Pricing**: Identical `BASE_SCARCITY_UNIT_FEE = 10` for every item and `BASE_LIVESTOCK_SCARCITY_FEE = 45` for every livestock species, scaled strictly by local surplus/shortfall vs. reserve and regional supply/demand pressure.
  - **Real City Livestock Herds & Dynamic Cart Fleets**: Chickens, Sheep, and Cows produce each city's real `fresh_egg`, `wool_fleece`, and `fresh_milk` (feeding Oakhaven's `highland_cheese` press); herds breed via real `animal_feed`/`wheat` every `3` cycles; buying/selling livestock transfers real animals and scarcity Coins between player and city herds/treasury. Cities construct extra carts (`10 timber_log + 2 iron_ingot + 2 wild_hide + 35c`, up to `5`) from real surplus & draft animals, assign real free Donkeys (`30` cap) / Horses (`20` cap) / hand-pushed carts (`10` cap, `0.72×` speed) to outgoing routes, and **lose `1` cart** (down to `1`) when a city caravan is ambushed.
  - **Inter-City Fulfillment**: Non-hostile cities post up to `3` open `MarketRequest`s for genuine shortfalls and dispatch physical `inter_city` caravans to supply one another using real surplus and real coin payments.
  - **Vast-Supply Auto-Only Thresholds**: Unsolicited city Surplus Peddlers only depart at **`≥ 36`** surplus above reserve; Allied supply tributes only fire at **`≥ 24`** surplus; Player Market Chest requests only auto-queue at **`≥ 30`** matching stock.
- **Player-Built Market Depot Chest & Trade Carts (`B` Build Menu, `category: 'economy'`, `TEMP` sprites pending 429 quota reset)**:
  - **Market Depot Chest** (`2×2`, `180 HP`, `8` hits, `12` Timber + `6` Stone + `2` Iron Ingot): isolated 18-slot trade chest excluded from crafting/building storage pulls. Required to receive ordered city goods and fulfill City Requests. Includes **NPC Market Chest Stocking Rules** (`Off` / `Keep 0, 5, 10, 20`) inside **`Market [K]`**.
  - **Wooden Trade Cart** (`2×1`, `120 HP`, `6` hits, `10` Timber + `2` Iron Ingot + `2` Wild Hide): each built cart provides 1 physical cart for outgoing NPC caravans (dimmed in town while out on the road). Idle built carts can be demolished for a `50%` material refund; **cart demolish guards** lock demolition with an explanation while a cart is staged or out on a trade route, and shield away-from-town carts from town raid targeting/damage (`hp <= 0` on a parked cart cancels pending staging cleanly).
- **Smart NPC Cart & Draft Animal Logistics (`Trader` Duty & `Market & Trade` Task Board Priority)**:
  - Traders stock the Market Chest from regular Town Chest excess, then **physically stage each trip**: walk to the built **`trade_cart` bay** to roll it out (`trade_fetch_cart`), walk to each needed **Horse/Donkey** to hitch it (`trade_hitch_animals`, with hitched animals trailing behind the NPC), walk to the **Market Chest** to load crates (`trade_load_cart`, showing the pushed cart sprite in front of the NPC), and launch right from the Market Chest (`trade_caravan`).
  - **Mixed-Cargo Bundling & Multi-NPC Hand-Pushing**: Multiple open requests for the same city can be bundled into one mixed-cargo cart (`Bundle & Dispatch` in `Market [K]`, crediting all bundled requests on arrival). With zero free Horses/Donkeys, large orders split across multiple idle built carts and NPCs pushing 10-cap carts simultaneously (`0.72×` speed). Staged orders can be cancelled cleanly before departure, releasing carts & animals, and ambushing a caravan cleanly releases reserved `quantityInTransit`.
  - **Exact Animal Hitching**: Minimum built carts & exact **Pack Donkeys (`30` cap, `1.15×` speed)** / **Highland Horses (`20` cap, `1.50×` speed)** needed for the cargo — never wasting idle animals.
  - **Hand-Pushed Fallback**: With zero free Horses or Donkeys, the NPC **pushes 1 built cart themselves** (`10–16` cap scaling with Trader rank, `0.72×` base speed), rendered directly in front of the NPC.
  - **Trader Skill Perks (`roleSkills.trade`, `getTraderPerks`)**: Ranks (`Novice → Apprentice → Journeyman → Master`, earned from stocking Market Chests `+5 XP` & completing caravans `+14 XP`) grant tangible logistics bonuses: **`10 / 12 / 14 / 16` hand-push capacity**, **`1.0× / 1.25× / 1.50× / 1.75×` cart loading speed**, **`+0% / +6% / +12% / +18%` caravan travel speed**, **`+0% / +5% / +10% / +15%` negotiated scarcity payout** (still capped by real city treasury), and **`+0 / +1 / +2 / +3` bonus Standing** per delivered shipment. Shown in `Town [V]` roster chips and Talk modal.
- **Dynamic Diplomatic Stances** (`-100..+100`, opened via **`K` / `Market [K]`** or **`[E]`** at Envoys / Caravans): Allied/Friendly scarcity fee discounts, real-stock Diplomatic Gifts/Peace Reparations, Allied Vanguard raid reinforcements & **physical real-surplus tribute caravans** (no teleporting!), Rival City Warband raids, and Caravan Ambush (`-45` Hostile, works on passing `inter_city` caravans too).
- **Discovery-Gated First Contact, Scouts & AoE-Style Resource Barter (`src/sim/diplomacy.ts`, `src/sim/worldMapState.ts`, `src/sim/villagers.ts`, `src/ui/diplomacyUi.ts`)**:
  - **Zero Blind Caravans**: Undiscovered cities never send Surplus Peddlers, Allied Tributes, or Buy-Request deliveries to the player's town, and remain veiled behind Fog of War across `Market [K]` (`Uncharted Frontier` state) and `M` World Map until first contact (`discovered` persisted in Save/Load with legacy-save migration).
  - **3 Ways to Make First Contact**: (1) Explore outward along frontier highways yourself, (2) assign a villager to **`Scout`** duty (`Town [V]` → rolls back Fog of War via `revealArea`/`findNearestUnexploredTarget` & earns Scout XP), or (3) await a **City Military Scout** patrolling out from undiscovered cities (`65s` initial / `95s` repeat, max `2` active, `F3` **`+City Scout`** debug button) — pressing `[E]` beside a passing Envoy/inter-city caravan also establishes contact.
  - **Resource-for-Resource Barter (`Diplomacy & Barter` tab)**: Pure scarcity-ratio swap between real player stock (Pack/Town Chests) and real city surplus (no hardcoded rarity!), with a **`+3` Standing shortfall bonus** when offering a resource the city needs. Swaps instantly beside an Envoy/Caravan or dispatches a physical **Barter Caravan** remotely from Town. Every barter improves Standing (`Neutral 0 → Friendly 20+ → Allied 60+`) and logs under `'discovery'`/`'barter'` in the Trade Ledger.
- **Standing Buy Requests, Direct Exports & Trade Ledger (`Market [K]` 4-Tab Hall)**:
  - **Standing Player Buy Requests** (`Market Exchange`): post up to `6` open Buy Requests with a max Coin unit fee; non-hostile cities fulfill automatically from real surplus once scarcity fee `≤ maxUnitFee`.
  - **Direct Surplus Export** (`City Requests & Market Chest`): sell any real unrequested item in your Market Chest to any non-hostile city at scarcity payout using physical carts & NPCs.
  - **Trade Ledger Tab**: live **City Industry Bottlenecks** (flags stalled input-gated refineries with missing inputs), live highway caravans list (w/ escort counts & `UNDER AMBUSH!` alerts), and rolling last-`25` trade event ledger. Full economy, stocks, requests, buy requests, trade ledger, stocking rules, pending orders, caravans, and player `coins` persist in delta JSON Save/Load.
- **Highway Bandit Ambushes, Rival Privateers, Livestock Drive Raids & Guard/Soldier Escorts (`src/sim/diplomacy.ts`, `src/sim/enemies.ts`, `src/sim/villagers.ts`, `src/sim/livestock.ts`)**:
  - Outgoing cargo caravans **and livestock drives** can assign **`0 / 1 / 2` Guard or Soldier Escorts** inside **`Market [K]`**. Escorts march physically beside the caravan (`trade_escort`, cobalt/crimson duty crests) and fight ambushers using their real equipped sword & Guard XP damage.
  - **Camp-Driven Route Danger & Loot Return**: Ambush chance scales directly with proximity to living **active bandit camps** (`28%` within `16t`, `18%` `≤28t`, `10%` `≤45t`, dropping to `3%` when roads are cleared; `Route Risk` shown in `Market [K]`). Overwhelmed highway bandits flee back to their camp's real loot chest and **deposit the stolen cargo inside it** if unintercepted (still recoverable on kill during the chase!).
  - **Rival City Road Privateers**: Hostile neighboring cities add `+16%` danger to outgoing caravans and deploy privateer swordsmen/crossbowmen (`RIVAL RAID!` beacons on the world & `M` map). Unintercepted privateers haul stolen cargo back into the rival city's **real warehouse stockpile**.
  - **Livestock Drive Ambushes**: Outgoing animal drives can be ambushed on frontier roads; if overwhelmed without rescue, rustled animals **scatter around the ambush site** (`-25` happiness, still owned & recoverable — never deleted). Defeating ambushers resumes the route (`+10` Standing for rescuing a city caravan, `+5` outgoing; escorts earn `+14` Guard XP on return).

## 6. Village-to-City Expansion & Settlement Milestones (`src/sim/settlement.ts`, `src/sim/buildings.ts`)
  - **Blacksmith Forge** (`3×3`, `240 HP`, `12` hits, `12` Timber + `14` Stone + `4` Iron Ingot; uses `workshop_tier0.png`): unlocks **bulk smelting (`3` Ore → `2` Ingots)**, **`Highland Steel Sword` (`24 ATK`)**, and full forged arms/armor crafting (`[E]`).
  - **Village Granary** (`3×3`, `240 HP`, `12` hits, `16` Timber + `10` Stone + `6` Wheat; currently `TEMP` warm-tinted `cottage_tier1.png` pending dedicated sprite after quota reset): built-in **18-slot Granary Vault**, **`+45%` crop growth speed** (stacks to `+90%` w/ 2 Granaries), and **`+1` bonus produce** on every crop harvest.
  - **Paved Stone Road** (`2×2`, `2` hits, `4` Stone): **100% walkable** cobblestone segment baked smoothly into `'stones'` terrain tiles; grants **`+30%` move speed** to hero & villagers.
  - **5-Tier Settlement Milestones (`Camp → Hamlet → Village → Town → City`)** tracked inside `Town [V]` and HUD badge:
    - **Forest Camp**: `15`-tile Town Boundary, `+0` bonus beds, `1.0×` work speed, `0%` trade discount.
    - **Highland Hamlet**: `19t` boundary, `+1` bed, `-5%` barter cost, `0.92×` caravan interval.
    - **Frontier Village**: `24t` boundary, `+2` beds, `+8%` work speed, `-10%` barter cost, `0.82×` caravan interval.
    - **Market Town**: `30t` boundary, `+4` beds, `+15%` work speed, `-15%` barter cost, `0.75×` caravan interval.
    - **Highland City**: `38t` boundary, `+6` beds, `+25%` work speed, `-20%` barter cost, `0.68×` caravan interval.

## 7. Farm Animals, Livestock, NPC Ranchers & Trade-Route Animals (`src/sim/livestock.ts`, `src/ui/livestockUi.ts`, `src/world/livestockRenderer.ts`)
- **5 Livestock Species** *(currently honest Guardrail-#5 `TEMP` placeholders reusing tinted `enemy_boar_*` / `enemy_wolf_*` & `workshop_tier0` / `cottage_tier1` PNGs pending 429 image-gen quota reset)*:
  - **Highland Chicken** (Coop): produces **Fresh Farm Egg** (`45s`); cooks into **Highland Omelet** (`+40 HP`).
  - **Highland Sheep** (Barn): produces **Highland Wool Fleece** (`65s`); crafts wool **Travel Satchel** & high-value barter trades.
  - **Highland Cow** (Barn): produces **Fresh Highland Milk** (`75s`); presses into **Highland Cheese** (`+55 HP`, high barter value).
  - **Pack Donkey** (Stable): built-in **18-slot Saddlebag chest**; boosts villager hauling loads (**`+2` items/trip per `town_haul` adult**, max `+6`); boosts Trade Route cargo payout (**`+35%` each**) & livestock drive capacity (`+1`).
  - **Highland Horse** (Stable): built-in **18-slot Saddlebag chest**; **mountable (`[E]`/`Barn [L]`, `[Q]` dismount, `1.55×` speed / `1.75×` on Paved Roads; auto-dismounts before entering interiors/caves)**; speeds outgoing Trade Route caravans (**`+30%` each**) & tightens incoming caravan intervals (`-12%` each).
- **Shelters (`B` Build Menu, `category: 'livestock'`, `[E]` opens Barn & Livestock Manager `[L]`)**:
  - **Wooden Chicken Coop** (`3×2`, `160 HP`, `4` Chickens).
  - **Timber Livestock Barn** (`4×3`, `260 HP`, `4` Sheep/Cows, `1` Rancher bed) → upgrades to **Highland Grand Barn** (`360 HP`, `8` Sheep/Cows, `2` beds).
  - **Highland Horse Stable** (`4×3`, `260 HP`, `4` Donkeys/Horses, `1` Stablehand bed).
- **Care, Breeding & NPC Rancher Management**:
  - Tame wild herds in **3 seeded Pasture Glades** with **Animal Feed** (crafted from Wheat + Turnip/Carrot) or matching crops, or buy from neighboring cities in **`Diplo [K]`**.
  - Happy (`>= 70`) sheltered adults of the same species automatically **breed juveniles** (`juvenile → adult`) when open shelter capacity exists.
  - **Town Task Board (`V`)** adds **`Tend Livestock`** priority & **`Rancher`** NPC duty (`Civilian | Rancher | Guard | Soldier` toggle, pasture-green/amber crest, **`Gentle Hands`** `1.5×` speed synergy). Ranchers automatically collect ready produce into Town Chests (`Master` rank `+1`), pull feed from Town Chests for hungry animals, and groom herds for happiness/breeding.
- **Livestock Market & Outgoing Trade Route Caravans (`src/sim/diplomacy.ts`, `src/ui/diplomacyUi.ts`)**:
  - Buy/sell raised adult animals directly from **real city-owned herds** in `Market [K]` (`Diplomacy & Livestock`) at pure scarcity Coin prices (`BASE_LIVESTOCK_SCARCITY_FEE = 45`, zero rarity weighting), with **`+25% Live Delivery Bonus`** when selling an animal following you directly to a City Envoy or visiting Caravan (saddlebags safely evacuate to Town Storage/Pack first).
  - Dispatch physical **`outgoing` Village Trade Caravans** along curved highways pulling trailing Pack Donkeys & Horses, delivering livestock/cargo to the city plaza and returning home with boosted barter rewards & Standing.
  - Persists cleanly in delta JSON Save/Load (`world.livestock`, backwards-compatible with legacy saves).

## 8. Fishing, Lake Docks, Rowboats & NPC Fishers (`src/sim/fishing.ts`, `src/world/fishingRenderer.ts`, `src/ui/fishingUi.ts`)
- **Genuine Palette-Locked Clear-Sky Highland 40 Art**: `lake_dock.png`, `wooden_rowboat_se.png`/`ne.png`, `icon_fishing_rod.png`, and all 7 fish/dish icons (zero `TEMP` placeholders; passed 1:1 QA sheet).
- **Walkable Shoreline Docks (`B` Build Menu, `category: 'infrastructure'`)**:
  - **Timber Lake Dock** (`3×2` SE/SW straddling any Pond or Lake shoreline, `180 HP`, `12` Timber + `4` Stone + `2` Iron Ore, `8` hits): 100% walkable deck over water (depth-sorted beneath characters, auto-clears shoreline cattails/lilies), `+20%` faster bites & boosted **Highland Salmon** odds, boat mooring.
  - **Highland Harbor Pier** (T2 upgrade, `280 HP`, `16` Timber + `10` Stone + `4` Iron Ingot, `12` hits): built-in **18-slot Tackle & Fish Crate**, `+35%` faster bites & strong **Silver Lake Pike** odds.
- **Highland Rowboats (`wooden_rowboat`, crafted at Workbench)**:
  - Launch onto any Pond/Lake water from Quickbar (`LMB`/`Space`), board with **`[E]`**, row smoothly across water basins (`1.45×` speed, `0.65×` in Winter; glides alongside piers without clipping), disembark cleanly onto Docks or shorelines with **`[Q]`**, and pack moored boats back into your Pack with **`[R]`**. Auto-disembarks before entering interiors/caves or defeat respawn.
- **NPC `Fisher` Duty & `Lake Fishing` Task Board Priority (`V`)**:
  - Segmented duty toggle (`Civilian | Rancher | Trader | Fisher | Guard | Soldier`, seafoam/teal crest, `1×` rod line during `fish_cast`). Fishers prioritize completed **Lake Docks** (depositing into Harbor Pier Tackle Crates when T2) or safe shoreline spots, earn `roleSkills.fish` XP (`Master` rank `+1` bonus fish), and haul fresh catches to storage.
- **Fish Trade Economy (`src/sim/tradeEconomy.ts`)**: All 4 fish species and 3 cooked dishes (**Grilled Fish**, **Smoked Highland Salmon**, **Fish Chowder**) participate in pure scarcity Market trading (`Oakhaven` smokes salmon, `Ironhold` & `Thornwatch` import cooked fish & chowder).
- **World Map (`M`) & Save/Load**: Completed Docks, moored/active Rowboats, and revealed active **Fishing Ripple Spots** render with tooltips on `M`, and `world.fishing` persists in delta JSON Save/Load.

## 9. Oceans, Coastal Harbors & Water Trade Routes (`src/sim/worldgen/cities.ts`, `src/sim/diplomacy.ts`, `src/sim/tradeEconomy.ts`, `WORLD_GEN_VERSION = 6`)
- **Coastal Merchant Ship (`trade_ship`, `B` Build Menu, `category: 'economy'`, `TEMP` reusing `wooden_rowboat_se.png`)**: `2×2` ocean-moored cog placed in Ocean water within `7` tiles of an active **Ocean Harbor Dock** (`220 HP`, `18` Timber + `4` Iron Ingot + `6` Wool Fleece, `10` hits). **`50`-unit cargo hold** (no Horses/Donkeys required), **`1.65×` sailing speed**, immune to land bandit camp ambushes (rare `5%` corsairs / `18%` Hostile coastal privateers), demolish/raid protection while away on a Sea Route.
- **4th Coastal Port City — Saltmere** (*Harbor Master Callum*): rich in **Highland Ocean Cod**, **Silver Sea Bass**, **Salted Ocean Cod** (`+50 HP`), timber & wool; **Oakhaven** & **Saltmere** start with **`2` real Merchant Ships** (max `3`, built from surplus timber/iron/wool/coins) and built-in walkable **Harbor Piers**.
- **Water Trade Routes (`transportMode: 'sea'`)**: `Oakhaven ↔ Saltmere` sail inter-city Merchant Ships along curved deep-water `buildOceanSeaRoute` sea lanes; players dispatch `50`-cap ships via **`Sail Ship`** buttons in **`Market [K]`** (NPC Traders load at Market Chest and launch straight down the sea lane, with optional `0–2` Marine escorts). Ships render with mast/stance pennant, whitecap wakes, Marine shield pips, dashed aqua Sea Lanes on **`M` World Map**, and **`Go Coast`** `F3` debug warp.
- **Saltwater Ocean Fishing**: `6` deterministic coastal & deep-sea ripple spots per world yielding **Highland Ocean Cod**, **Silver Sea Bass**, **Highland Salmon**, and deep-sea **Silver Lake Pike**. *(Saltwater fish icons & `trade_ship` sprite are honest Guardrail-#5 `TEMP` placeholders pending 429 quota reset.)*

## 10. Village Infirmary, Sickness & Healer Specialist Role (`src/sim/health.ts`, `src/sim/villagers.ts`, `src/sim/buildings.ts`)
- **Village Infirmary (`infirmary`, `B` Build Menu, `category: 'workstation'`, `4×4`, `TEMP` mint-tinted `cottage_tier1.png` pending 429 quota reset)**:
  - **Tier 1 (`Village Infirmary`)**: `260 HP`, `1` Healer loft bed (`shop_quarters`), `16` Timber + `12` Stone + `4` Woodland Mushroom + `4` Wild Berries (`12` hits), built-in **Apothecary Bench (`[E]`)**, **18-slot Medicine Cabinet** (Town Storage linked), **2 Triage Beds**, `+50%` faster Healer treatment, `-15%` town sickness risk.
  - **Tier 2 (`Highland Apothecary Hall`)**: `360 HP`, `2` Apothecary loft beds, `20` Timber + `16` Stone + `4` Iron Ingot + `2` Highland Crystal (`16` hits), **4 Triage Beds**, `-35%` town sickness risk, **`+3.5 HP/s` villager / `+2.5 HP/s` hero aura**, and **idle Healers auto-brew Herbal Poultices** from Town Storage.
- **3 Tiered Herbal Medicines** (`TEMP` icons reusing `icon_berries.png` / `icon_slime_gel.png` / `icon_highland_crystal.png` pending 429 quota reset; tradable on `Market [K]` pure scarcity exchange):
  - **Highland Herbal Poultice** (`T1`, `+35 HP` player / `+45 HP` villager; Campfire `1×`, Infirmary `2×`): cures **Battle Wounds** & **Highland Fever**.
  - **Apothecary Healing Salve** (`T2`, `+55 HP` / `+75 HP`; Infirmary cave-gel or farm-milk recipe): cures up to **Highland Chills**.
  - **Highland Crystal Panacea** (`T3`, `+90 HP` / `+150 HP`; Infirmary crystal + silk + mushroom + milk): cures **Highland Blight**.
- **Sickness, Post-Raid Injury & Contagion (`src/sim/health.ts`)**:
  - Early-game safety: outbreaks only trigger with **`≥ 2` residents** during peace. Rain/Winter raise frequency (`1.25×`).
  - Surviving raiders below `55%` HP risks **Battle Wounds** (`38%`). Contagious fevers/chills/blight spread to close neighbors unless resting/isolated at an Infirmary.
  - Reaching `100%` ailment progression or `0 HP` is **permanently fatal** (drops equipped gear & records villager in Fallen Defenders). Lower-tier medicine stabilizes & slows severity (`-35%`, `25s` hold).
- **`Healer` Specialist Duty & `Tend Sick & Wounded` Task Board Priority (`V`)**:
  - Segmented duty toggle (`Civilian | Healer | Rancher | Trader | Fisher | Guard | Soldier`, emerald `+` crest). Healers fetch optimal medicine from Medicine Cabinets/Town Chests (never wasting T3 panacea on T1 fever), perform bare-handed triage stabilization when out of stock, earn `roleSkills.healer` XP (`Novice → Master`: triage speed, HP restore, `10–40%` save-dose chance, `+0–90s` immunity, T1 auto-brew at Master), and auto-brew poultices at T2.
  - Afflicted villagers render sickly olive tint, pulsing overhead cross, sickness progress bar, `M` World Map halo, clickable HUD alert pill, direct **`Treat:`** buttons in Talk modal (plus medicine gifting), and `F3` **`+Sickness`** debug button. Full `ailment`, `immunityTimerSec`, `sicknessTimerSec`, and `taskPriorities.heal` persist in delta JSON Save/Load.

## 11. Player Marriage, Family & Children v1 (`src/sim/family.ts`, `src/sim/villagers.ts`, `src/world/interiorScene.ts`)
- **Highland Promise Ring (`wedding_ring`)**: Crafted at **Craftsman's Workbench** or **Blacksmith Forge** (`1` Gold Ingot + `1` Silver Ingot; `TEMP` reusing `icon_gold_ingot.png` pending 429 quota reset).
- **Home Ownership & Courtship**:
  - Claim any vacant completed **Small House (`3` beds)** or **Family Homestead (`5` beds)** via the Building UI **`HOUSEHOLD`** card (`Claim as Your Family Home`). Claimed homes are protected from demolition and reserve `1` bed for the player (`findOpenBedForSingle` keeps strangers out). Defeat respawns prioritize the player's claimed Family Home.
  - Proposing marriage (`E` Talk → **`Propose Marriage`** or gifting a Promise Ring) requires: unmarried adult resident outside the player's immediate family, **`4+` Hearts (`80+` friendship)**, **`1×` Highland Promise Ring**, and an available/claimed private **Family Home**. High-friendship (`4+♥`) unmarried villagers are protected from automatic NPC-to-NPC elopement.
- **Spouse Perks & Companion**:
  - Overhead heart crest (overworld & interior), rose-gold `M` World Map marker (`Your Spouse`), and clickable HUD family pill.
  - **`Adventure Together (Follow)`** toggles companion AI (`spouse_follow`) following the player on the overworld and fighting nearby threats alongside them.
  - **Care Package** (`180s` cooldown): spouse gifts trait/context-aware meals or Herbal Poultices (`Root Stew`, `Berry Tart`, `Roasted Meat`, `Highland Omelet`, `Highland Cheese`, `Herbal Poultice`).
  - **Hearthside Blessing** (`5 min`): granted on wedding day or by interacting with the **Hearth / Bed** inside your claimed Family Home (`+2 ATK`, `+15% XP`, `+1.0 HP/s` gentle regen).
- **Children, Aging & Mentorship**:
  - Open beds in the shared Family Home allow welcoming children with **custom sanitized names** and **Boy / Girl / Random** gender (`Baby → Child → Teenager → Adult`). Babies & children shelter at home during raids (excluded from raider targeting) and age automatically.
  - **Mentorship Focus** (`Build / Farm / Heal / Herd / Trade / Fish / Wood / Guard`): player children earn **`+6` role XP every `20s`** through `Child` & `Teenager` stages (plus inline Rename in Talk modal & growth progress bars in `Town [V]`). Close-relative marriage checks (`areCloseRelatives`) protect family trees and grandchildren surface in the Family card.
- **Interior Family Presence**: Entering a **Small House** renders residents living there (spouse & children, excluding anyone away on caravans or following you) in fixed non-colliding indoor slots with `[E]` Talk prompts.
- **Debug & Save/Load**: `F3` **`+Family`** button prepares a Small House, `5♥` resident, Promise Ring & Stew for 1-click testing. Full `playerFamily` state, `ownedHouseId`, `parentIds`, and `mentorshipFocus` persist in delta JSON Save/Load.

## 12. Seasonal World Events & Village Festivals (`src/sim/festivals.ts`, `src/world/festivalRenderer.ts`, `src/ui/festivalUi.ts`)
- **4 Peaceful Rotating Festivals** (automatic on season change, `240s` duration, zero passive stat debuffs):
  - **Spring Blossom Fair** (*Merchant Flora*): `Blossom Cake`, turnip seeds, apple saplings, honey, poultices + 3 peaceful bounties.
  - **Summer Solstice Market** (*Merchant Bramwell*): `Solstice Punch`, melon seeds, Highland Rod, Rowboat, silver ingots + 3 peaceful bounties.
  - **Autumn Harvest Festival** (*Merchant Maren*): `Harvest Pie`, pumpkin seeds, pear saplings, spiced cider, cheese + 3 peaceful bounties.
  - **Winter Frosttide Market** (*Merchant Torvald*): `Frosttide Loaf`, frostroot seeds, Frostroot Elixir, Highland crystals, gold ingots + 3 peaceful bounties.
- **Festival Grounds & Rewards**: Genuine Clear-Sky Highland 40 `festival_stall`, 2 season-tinted `festival_banner` poles (dusk/night lantern glows), and traveling merchant (`[E]` opens `FestivalUi`). Offers limited stock purchases (Coins), **Seasonal Bounties** (Pack + Town Chests → Coins, XP, `+10♥` village cheer, bonus items), once-per-season **Celebrate Together** (`+8♥` + complimentary delicacy), clickable HUD festival pill, `M` map diamond marker, `F3` **`+Festival`** debug button, and Save/Load persistence (`world.festivals`).
