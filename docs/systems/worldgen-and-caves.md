# Systems Spec — Procedural World-Gen & Enterable Caves

> Part of *FarmingVillage* docs. See [game-design.md](../game-design.md) & [architecture.md](../architecture.md).

## 1. Seeded Procedural World Generation (`src/sim/worldGen.ts` + `src/sim/worldgen/*`)
- **Deterministic Open Map**: Every new world starts from a shareable random or custom **`worldSeed`** + `WORLD_GEN_VERSION = 9` across selectable **Map Size Presets** (`Standard 180×180`, `Large 240×240`, `Huge 300×300`, viewport-streamed `800 × 800` chunks) and 4 **World-Gen Tuning Sliders** (`Cave Density`, `Strongholds/Bandits`, `Lakes & Water`, `Wildlife & Orchards` — `Low / Normal / High` in `Menu [Esc]`). Pure TypeScript (zero PixiJS/DOM), deterministic PRNG (`SeededRng`) + 2D value noise. Dynamic `TOWN_CENTER_TX`/`TY` (`setTownCenter`) and `OceanCoastSpec.worldCenterTx/Ty` scale cleanly across all 3 presets.
- **Distance-Ring & Guarantee Architecture**:
  1. **Center Safe Hub**: Forest Clearing Camp (Tent, Campfire, Bench, Supplies, Town Task Board, flat buildable meadow, and spring-fed Camp Pond) with guaranteed safe radius free of hostile spawns.
  2. **Procedural Water Bodies (`WaterBodySpec[]`)**: Variable multi-lobe organic shapes/sizes — guaranteed reachable Camp Pond plus outer woodland ponds and sprawling **Highland Lakes** (shallow bank + deep boat-ready basin) baked via `forest_water.png` + `forest_water_shore.png` swatches in `ForestTerrainStreamer`.
  3. **Radial Road & Trail Network**: Organic dirt splines connecting camp to resource ridges, caves, bandit camps, and future neighboring cities (queried by both `terrainBaker.ts` and future physical trade caravans).
  4. **Bandit Camps & Stone Fortresses (`4–7` random count & shapes)**:
     - Guaranteed mid-ring **Bandit Scout Captive Outpost** holding unique-trait captive **Elara** (optional light back-wall palisade).
     - Variable `2–4` mid-ring **Raider Camps** (`open_outpost`, `l_stockade`, `horseshoe_stockade`, `toll_roadblock`, `east_bastion`) with palisades & themed loot chests.
     - Primary outer-ring **Walled Fortress** — either timber palisade or **Massive Stone-Walled Citadel** (`14×14+` masonry walls, heavy iron-bound Stone Gates, **Bandit Heavy Knights**, **Bandit Crossbowmen**, Swordsmen, Archers, greatsword **Bandit King** boss, and multi-chest vault with **`Highland Steel Sword`** `24 ATK`).
  5. **Resource Outcrops & Wildlife**: Limestone boulder clusters, hematite **Iron Ore Ridges**, **Wild Boar** glades, and **Highland Wolf** pine thickets in outer rings.
  6. **Dynamic `M` World Map POIs**: Every generated pond/lake, cave, camp, fortress, ridge, and territory emits a dynamic `WorldPoiDef` into `WorldMapState` (zero static hardcoded coordinates).
- **World-Gen Plug-In Checklist (Mandatory)**: Register every new overworld feature as a pure-TS rule/template with spacing & safety exclusions, integrate terrain/roads, emit dynamic POIs/spawns, and guard `worldGenVersion`.
- **Asset Spacing & Navigation (`WORLD_GEN_VERSION = 7`, `src/sim/worldgen/spacing.ts`, `src/sim/pathfinding.ts`)**:
  - `PROP_SPACING_RADIUS` + `isPropSpotClear` enforce non-overlapping placement across all structures (plus starter `camp-tent` doorway apron), walls, chests, cave entrances/exits, city envoys, water/shores, roads, and decor (while still permitting lush tree groves `>= 1.85` trunk-to-trunk outside structures/roads/water).
  - Macro-anchor separation via `registerAnchor`/`getAnchorClearance` and upgraded `placeInSector` (120 sector + 80 full-ring + deterministic 6-tile grid-sweep maximizing clearance) prevents overlapping camps, fortresses, caves, lakes, pastures, and both inland and **coastal cities (`Oakhaven`, `Saltmere` + docks)**.
  - Caravan routes (`buildCaravanRouteFromRoad`) trace carved `roadSegs` back to town instead of separate sine arcs.
  - Pure-TS `WorldNavGrid` (`Uint8Array` grid + monotonic-stamp zero-alloc binary min-heap 8-dir A* with octile heuristic, strict corner-cutting prevention, road preference, player-gate awareness, and LOS string-pulling) powers live dynamic rerouting when buildings/walls/gates change.

## 2. Mountain-Backed Enterable Procedural Caves (`src/sim/caveGen.ts` + `src/world/caveScene.ts`)
- **Placement (`3–5` per world seed)**: Mixed tiers (`cave-1` guaranteed small `mossy_grotto`; `cave-2` guaranteed expansive `crystal_cavern` or `abyssal_depths`).
  - **Size Tiers**: `mossy_grotto` (`16×14`, 1 Vault), `winding_mine` (`24×20`, 1 Vault), `crystal_cavern` (`34×28`, 2 Vaults), `abyssal_depths` (`44×36`, 2 Vaults).
  - **Overworld Mountain Ridges**: Each cave entrance (`caveEntranceMossy` repaired `165×150`, `caveEntranceCrag`) sits inside a crescent Highland mountain ridge (`mountainCragMossy` / `mountainCragSlate`, rear summit peak on expansive tiers) framed by flanking boulders, alpine evergreens (`forestPine`/`cypressTree`), ferns, mushrooms, and a clear SE doorway dirt apron.
- **Organic Continuous Scalar-Field Interiors**:
  - `sampleCaveFloorAt(bp, tx, ty)` evaluates a `0.5`-tile `fieldGrid` + 3-octave rock-contour noise over rotated multi-lobe karst chambers & quadratic-Bezier meandering tunnels blended via polynomial smooth-max (`smax`). Post-noise sub-tile BFS guarantees 100% reachability.
  - **Visuals & Scenery**: Unobstructed cutaway floor with smooth fBM moss blending, stepped edge shading, 1-pass connected-component cleanup (zero floating specks), striated 6–10px south cutaway lip, **natural stratified rising northern back walls** (hanging moss on mossy tiers, cool teal mineral glints on crystal/abyssal tiers, jagged overhangs into `#14161A`, solid interior cliff islands, zero foreground occlusion), damp mineral puddles, scattered pebbles, mushrooms, entrance ferns, rubble, ambient crystal shards, sunlit arch dust motes, rising torch embers, and live scurrying 2-frame **Cave Beetles, Cave Rats & Glowmoths**.
  - **Collision & `F3`**: Curved numeric-gradient wall-sliding collision (`resolveMovement`) + pre-baked organic cyan `F3` contour outline sprite (zero square tile diamonds).
- **Gameplay, Live Outer World & Permanent Ore Seams**:
  - **Non-Paused Outer World**: NPCs, enemies, crops, and the clock continue running live above while underground (overworld enemies cannot harm underground players).
  - **Rare Ores, Crafting & Monsters**: Iron, **Silver**, **Gold**, and **Highland Crystal** veins, smelting recipes, **`Silver-Edged Highland Sword`** (`20 ATK`), and **Cave Slimes / Cave Goblins / Cavern Spiders** *(Goblin & Spider currently honest Guardrail-#5 `TEMP` placeholders pending image-gen 429 quota reset)*.
  - **Permanent Infinite Ore Seams**: Guaranteed `>= 1` per world seed. Claim with **`[E]`** (amber `!` → emerald diamond/aura) so villagers assigned **`Cave Mining`** physically travel to the cave, mine underground, and haul rare ores back to Town Storage Chests. Manual Pickaxe hits have a `6s` cooldown.

## 3. Neighboring Frontier Cities & Coastal Ports (`src/sim/worldgen/cities.ts`, `WORLD_GEN_VERSION = 7`)
- Places **4 non-overlapping Highland cities**:
  - **Oakhaven** (*Coastal Timber & Grain Port*, Envoy **Alderman Corwin**) & **Saltmere** (*Coastal Sea-Port & Shipyard City*, Envoy **Harbor Master Callum**) along opposite stretches of the procedural **Highland Ocean** coastline with built-in walkable **Harbor Piers** (`city-*-harbor-dock`) and curved deep-water **Ocean Sea Lanes**.
  - **Ironhold** (*Highland Quarry & Smithy Town*, Envoy **Warden Astrid**) & **Thornwatch** (*Border Keep & Ranger Town*, Envoy **Captain Torin**) safely inland.
- **Highland Ocean Coastline (`makeOceanWaterBody`)**: Borders one outer edge (`south` 50%, `east`/`west` 25% each) with organic dual-sine + noise bays, sunlit sandy beaches, foaming surf, deep cobalt ocean water (unfrozen year-round beyond `depth >= 0.22`), and a curved coastal dirt trail + POI from camp to the **Village Ocean Cove**. All inland camps, caves, lakes, and pastures enforce ocean exclusion so zero land features spawn underwater.

## 3B. Wild Pasture Glades (`src/sim/worldgen/livestock.ts`, `WORLD_GEN_VERSION = 5`)
- Places **3 deterministic Wild Pasture Glades** outside camp/water/walls with meadow clearings and dynamic `wildlife` World Map POIs:
  - **Meadow Flock Glade**: `2` wild Chickens + `2` wild Sheep
  - **Highland Grazing Vale**: `2` wild Cows + `1` wild Sheep
  - **Wild Steed Steppe**: `2` wild Highland Horses + `2` wild Pack Donkeys

## 4. Multi-Biome Regions, Elevation Terraces & Exploration POIs (`WORLD_GEN_VERSION = 8`, `src/sim/worldgen/biomes.ts`, `src/sim/worldgen/exploration.ts`, `src/sim/exploration.ts`)
- **4 Contiguous Biomes (`sampleBiomeAt`)**: **Highland Meadow** (safe center), **Ancient Woods** (old-growth canopy tint, wild orchards, shrines), **Moorland Fen** (olive-peat lowlands), and **Alpine Crags** (weathered limestone ridges & stone mesas). Purely visual/exploration regions with zero positive or negative stat modifiers; rendered with biome tints in `ForestTerrainStreamer`, `M` World Map washes, and a live HUD subtitle Biome badge.
- **Stone-Cliff Elevation Terraces (`generateElevationTerraces`, `sampleElevationAt`)**: Non-overlapping `12px` (`0.5`) / `24px` (`1.0`) isometric limestone plateaus (`3` Standard, `5` Large, `7` Huge) with hand-painted stone cliff skirts, upper-left sunlight shading, cliff-edge `wallRects`, and open walkable **`SE`/`SW` stone stair ramps** (`terrace_ramp_se`/`sw`). Player, props, and enemies lift smoothly onto `z = getElevationAt(tx, ty)` with teal `F3` wireframe contours.
- **4 Ancient Recipe Shrines**: Moss-draped rune monoliths (`ancient_shrine`, preferring scenic terraces) unlocking lost recipes when discovered (`[E]`, `+75 XP`): **Frostroot Elixir** (`frostroot_elixir`), **Honey-Glazed Feast** (`honey_glazed_feast`), **Wayfarer Crystal Refinement** (`waystone_crystal_charm`), and **Runic Highland Blade** (`runic_highland_blade`).
- **Fast-Travel Waystone Network**: `3–5` dormant **Ancient Wild Waystones** (`waystone_dormant` → glowing teal `waystone_active` on `[E]` attunement, `+40 XP`) plus player-buildable **Highland Waystones** (`waystone`, auto-attuned). Click any glowing attuned Waystone on **`M` World Map** while standing near a Waystone (or in peaceful Town with a Village Waystone) to Fast Travel!
- **2 Extra Rescuable Unique Captives**: **Bram** (male, `sturdy_mason`, Mason Captive Camp) and **Freya** (female, `stalwart_heart` w/ `rustic_sword`, Warden Captive Camp) join **Elara**.
- **Outer-Ring Ironfang Stronghold & World Boss**: Stone-walled bastion guarded by Knights, Crossbowmen, and the horned battleaxe **`Ironfang Warlord`** boss (`dread_warlord`, `260 HP`, `26 ATK`, `320 XP`), protecting the **Ironfang Reliquary Chest** (`knight_plate_armor`, rare seeds, orchard saplings, gold, crystals & honey).
- **Wild Orchard Glades**: `2–4` sunlit fruit groves (plus starter camp-rim trees) bearing harvestable **Highland Apples** & **Golden Pears** (`[E]`, regrows `90s` paused in Winter, boosted by nearby beehives).

## 5. Cave Biomes, Dedicated Boss Chambers & Extra Outer-Ring Strongholds (`WORLD_GEN_VERSION = 9`)
- **3 Underground Cave Biomes (`src/sim/caveGen.ts`, `src/world/caveScene.ts`)**: Guaranteed across worlds with `≥ 3` caves; purely visual/atmosphere grading with **zero passive debuffs**:
  - **Fungal Grotto** (`mossy_grotto`): richer mossy floors, bioluminescent `cave_glow_shroom` clusters w/ teal additive glow, expanded Boss Chamber guarded by **Broodmother Spider** (`cave_broodmother`, vault holds **`Spiderfang Blade`** `22 ATK`).
  - **Goblin Mine Warren** (`winding_mine`): warm ochre rock floor tint, `cave_mine_cart` props, expanded Boss Chamber guarded by **Goblin Warchief** (`goblin_warchief`, vault holds **`Warchief's Cleaver`** `25 ATK`).
  - **Crystal Sanctum** (`crystal_cavern` / `abyssal_depths`): deep cobalt/slate stone floor, shimmering crystal shards, expanded Boss Chamber guarded by **Crystal Golem** (`crystal_golem`, vault holds **`Crystal Aegis Armor`** `+85 Max HP, 46% DEF`).
- **2 Additional Outer-Ring Faction Strongholds (`src/sim/worldgen/exploration.ts`)**:
  - **Briarwood Marauder Keep**: Timber palisade ranger citadel commanded by **Briar Captain** (`briar_captain`, ranged warbow boss) + archers & scouts; guards **`Briarwood Ranger Vault`** (**`Briar Longblade`** `23 ATK`, orchard saplings, melon seeds, honey, silver, hides).
  - **Frostpeak Raider Bastion**: Alpine stone fortress held by **Frostpeak Champion** (`frostpeak_champion`, twin-bladed greataxe boss) + knights & crossbowmen; guards **`Frostpeak Raider Vault`** (**`Frostpeak Battleaxe`** `27 ATK`, frostroot seeds, gold/silver, crystals, Frostroot Elixir).
- **World-Gen Tuning Sliders (`WorldGenTuning`)**: Persisted in `world.worldGenTuning` across Save/Load — `caveDensity` (`2–3` / `3–5` / `5–7`), `banditDensity` (`3–4` / `4–7` / `6–9` camps), `waterAbundance` (`0–1` / `1–2` / `2–3` outer lakes/ponds), `wildlifeAbundance` (pasture glades `2/3/4`, orchards, wild boar/wolf counts).

## 6. Planned World-Gen Plug-Ins
- Further regional landmarks, deep dungeon floors, and multi-stage exploration chains.
