# Systems Spec — Procedural World-Gen & Enterable Caves

> Part of *FarmingVillage* docs. See [game-design.md](../game-design.md) & [architecture.md](../architecture.md).

## 1. Seeded Procedural World Generation (`src/sim/worldGen.ts` + `src/sim/worldgen/*`)
- **Deterministic Open Map**: Every new world starts from a shareable random or custom **`worldSeed`** + `WORLD_GEN_VERSION = 5` across **`180 × 180` tiles** (`5600 × 3200` world px, viewport-streamed `800 × 800` chunks). Pure TypeScript (zero PixiJS/DOM), deterministic PRNG (`SeededRng`) + 2D value noise.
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

## 3. Neighboring Frontier Cities & Coastal Ports (`src/sim/worldgen/cities.ts`, `WORLD_GEN_VERSION = 6`)
- Places **4 non-overlapping Highland cities**:
  - **Oakhaven** (*Coastal Timber & Grain Port*, Envoy **Alderman Corwin**) & **Saltmere** (*Coastal Sea-Port & Shipyard City*, Envoy **Harbor Master Callum**) along opposite stretches of the procedural **Highland Ocean** coastline with built-in walkable **Harbor Piers** (`city-*-harbor-dock`) and curved deep-water **Ocean Sea Lanes**.
  - **Ironhold** (*Highland Quarry & Smithy Town*, Envoy **Warden Astrid**) & **Thornwatch** (*Border Keep & Ranger Town*, Envoy **Captain Torin**) safely inland.
- **Highland Ocean Coastline (`makeOceanWaterBody`)**: Borders one outer edge (`south` 50%, `east`/`west` 25% each) with organic dual-sine + noise bays, sunlit sandy beaches, foaming surf, deep cobalt ocean water (unfrozen year-round beyond `depth >= 0.22`), and a curved coastal dirt trail + POI from camp to the **Village Ocean Cove**. All inland camps, caves, lakes, and pastures enforce ocean exclusion so zero land features spawn underwater.

## 3B. Wild Pasture Glades (`src/sim/worldgen/livestock.ts`, `WORLD_GEN_VERSION = 5`)
- Places **3 deterministic Wild Pasture Glades** outside camp/water/walls with meadow clearings and dynamic `wildlife` World Map POIs:
  - **Meadow Flock Glade**: `2` wild Chickens + `2` wild Sheep
  - **Highland Grazing Vale**: `2` wild Cows + `1` wild Sheep
  - **Wild Steed Steppe**: `2` wild Highland Horses + `2` wild Pack Donkeys

## 4. Planned World-Gen Plug-Ins
- Boats & Highland Lake docks, multi-biome regions & `12px`/`24px` elevation terraces, additional rescuable unique-trait villagers, rare/exotic tameable farm animals, hidden recipe shrines, and outer-ring faction strongholds.
