# Technical Architecture (FarmingVillage)

> **Status**: Stack Selected — Pre-Scaffolding

## 1. Confirmed Tech Stack
- **Language**: TypeScript (strict mode)
- **Renderer**: PixiJS (WebGL 2D sprite/tile rendering with nearest-neighbor pixel scaling)
- **Build & Dev Tooling**: Vite
- **UI Layer**: HTML/CSS overlay positioned over the game canvas (for crisp RPG menus: inventory, character customization, skill trees, city build menus, HUD, tooltips)
- **Desktop Packaging (Future)**: Tauri or Electron (TBD when targeting standalone desktop distribution)

## 2. Rendering & Pixel-Art Principles (Confirmed Specs — See `docs/art-style.md`)
- **Full-Viewport Adaptive Aspect Ratio & Integer Zoom**:
  - **Fills 100% of any screen (`4:3`, `16:10`, `16:9`, `21:9`, `32:9+`)** with zero black bars and zero pixel stretching.
  - Compute exact integer pixel scale `S` from window height + active zoom tier's target vertical height (`~270 px` Close-Up default, `~360 px` Standard, `~540 px` City Overview), then size logical viewport dynamically (`viewW = ceil(innerWidth / S)`, `viewH = ceil(innerHeight / S)`) so ultrawide monitors naturally show wider panoramic scenery while preserving identical crisp `S × S` art pixels.
  - HTML/CSS HUD and menus anchor cleanly to screen edges/safe margins across all aspect ratios.
- **Isometric Projection**: Classic 2:1 pixel-art isometric diamond grid:
  - Base tile: **`48 × 24` px** (`TILE_W = 48`, `TILE_H = 24`, half-tile `24 × 12`).
  - Elevation steps: **`12 px`** half-step (stairs/curbs) and **`24 px`** full terrace/retaining wall.
- **Entity & Character Rig**:
  - Humanoid sprites: **`26–34 × 48–52` px** inside a **`64 × 64` px** cell, feet anchor `(32, 58)`, **4 isometric diagonals** (SE & NE authored, mirrored for SW & NW), modular paper-doll layers (`shadow`, `body_base`, `legs_boots`, `torso_outfit`, `hair_headgear`, `held_item`) with palette-LUT swaps for skin/hair customization (starting with a lean preset set and expanding over time).
- **Dynamic Environment Rendering**:
  - **Day/Night & Weather**: Ambient time-of-day color-grading pass (Dawn/Day/Dusk/Night) + additive emissive glow layer for windows, lanterns, forges, and campfires + 1× pixel-snapped weather particle layer (rain, storm, winter snow, overcast).
  - **Grounding, Silhouette Shadows & Layered Foreground Grass (`src/art/grounding.ts`)**:
    - **Dedicated `shadowLayer`** (strictly between `groundLayer` and `objectLayer`): true 2.5D ground-plane shadow engine pairing rigid per-object **Contact AO & under-object ground occlusion** (via explicit multi-part 2D ground footprints for elevated/composite props like benches, tents, campfires, tables, and carts, or automatic Lower Convex Hulls for rocks, logs, crates, and bushes) with a unified upper-left 2:1 SE **Cast Shadow** that softens dynamically with Time of Day & Weather alongside drifting canopy dapples around the forest rim.
    - **Bottom-Contact Sprite AO**: `groundContactAO` subtly shades the lowest 3px of grounded world sprites so bases visually weld into the earth rather than floating.
    - **Per-Prop Foreground Grass Fringes + Interactive Y-Sorted Meadow Tufts**: scans each prop's exact bottom silhouette and samples the exact `classifyForestGroundAt` terrain mask per column so crisp seasonal `Clear-Sky Highland 40` grass blades rise 2–5px **in front of** sprites standing on grass/moss (and never on sandy dirt or stone paths), paired with Y-sorted meadow tufts that rise in front of player boots and gently sway/rustle when walked through.
  - **4 Seasons**: Season-indexed palette/LUT swaps for grass and deciduous foliage + modular winter snow-cap overlay sprites on roofs and structures.
- **World Structure & Building Progression**:
  - **Interior Transitions**: Dedicated interior scene/map transitions when entering building doors so exterior footprints remain compact at city scale.
  - **Building Tiers**: Discrete visual tier sprite definitions (`Tier 0 Ruined` → `Tier 1 Repaired` → `Tier 2 Town` → `Tier 3 Grand City`) per building type.
  - **Tall-Object Occlusion**: Smooth alpha-fade on canopies/roofs occluding the player.
- **UI Layer**:
  - HTML/CSS overlay styled with custom **charming pixel-art 9-slice frames**, pixel icons, and legible pixel typography aligned with the *Clear-Sky Highland 40* palette.
- **Pixel Crispness & Zero-Jitter Smooth Camera**: Nearest-neighbor texture scaling (`scaleMode: 'nearest'`) and exact integer art scaling (`worldContainer.scale.set(renderScale)` on a `(viewW * renderScale) × (viewH * renderScale)` canvas). Every art pixel stays a razor-sharp `scale × scale` square (zero mixels/blur), while camera panning and moving entities snap at exact **physical display pixel** precision (`Math.round((viewW / 2 - camX) * scale)`) instead of coarse 1-logical-pixel jumps—eliminating full-screen diagonal judder.
- **Organic Chunk-Baked Terrain (No Blocky Tile Grids)**: Static ground renders via `src/world/terrainBaker.ts` onto crisp 1× nearest-neighbor chunk canvases using real hand-painted PNG terrain swatches (`grass.png`, `dirt.png`, `cobble.png`, `stone_wall.png`) blended with smooth bilinear distance fields + fractal edge noise so roads, grass verges, and masonry retaining walls read as continuous hand-painted art (1 draw call per chunk).
- **Exact Sprite Attachment Sockets & Sub-Tile Colliders**: Particle emitters, lanterns, chimneys, doorway triggers, AND solid ground colliders MUST use pixel coordinates measured directly inside the **unpadded** source PNG (`worldPos = spritePos - textureSize * anchor + socketPx`), making them immune to cast-shadow texture padding. Trees, props, and characters use tight **2:1 sub-tile elliptical footprints** with smooth tangential circle-slide resolution (`F3` toggles live wireframe hitbox debug overlay) instead of coarse `1×1` whole-tile forcefields.
- **Directional Stair Axis & Side-Wall Collision**: Isometric staircases MUST match the exact retaining wall normal (`+ty` SW vs. `+tx` SE) and enforce directional entry (open only at top/bottom landings; solid side cheeks block side-approach snagging).
- **Depth Sorting**: Deterministic isometric depth/topological sorting to cleanly support multi-tile buildings (`3×3` to `5×4`), tall trees (with canopy alpha-fade behind occluders), elevation terraces, and moving NPCs/player avatars.
- **Scalability for Bustling Cities & Large Connected Open World**:
  - **Viewport-Driven Seamless Chunk Streaming (Zero Pop-In on Any Aspect Ratio)**:
    - Partition the open world into chunks (e.g., `16×16` tile chunks, 1 baked ground texture per loaded chunk via `terrainBaker.ts`).
    - Compute the required loaded chunk region **dynamically from the actual `(viewW, viewH)` camera frustum** plus a generous **off-screen prefetch buffer** (`+1` to `+2` full chunks past all 4 screen edges + vertical margin for tall roofs/trees up to `~250px`), biased ahead of player movement velocity.
    - Guarantees players **never see world tiles/chunks popping in** while running or sprinting—even on `32:9` super-ultrawide monitors.
    - Frame outer edges of the full world map with deep impassable scenic borders (dense forest, mountain cliffs, coastline) extending well past camera bounds so the viewport never exposes an empty void edge.
  - **2-Tier Simulation LOD**: Entities near any player (active chunks) run full per-frame tile pathing, animation, and real-time combat; distant caravans, neighboring towns, and raid marches run lightweight macro-road simulation along world waypoints and seamlessly materialize into full isometric actors the moment they enter a player's active chunks (enabling live caravan escorts & mid-road ambushes across a huge map!).
  - **Hybrid Grid + Curated Plots & Live Placement (`src/world/worldMap.ts`)**: Curated starter/landmark zones define artistic anchor terraces/foundations, while surrounding land supports free isometric tile-grid placement (`B` Build Menu, `R` SE/SW doorway rotation, ~6-tile near-player reach, strict obstacle/resource collision checks with cosmetic-only auto-clear). Placed plans render as walkable staked rope boundaries until `Start Build` raises solid scaffolding; upon building completion, `terrainBaker.ts` dynamically blends a weathered dirt/cobble foundation & doorstep pad into the terrain so player-built city districts look hand-painted and cohesive.
  - **3-Stage Construction & Upgrade State Machine (`src/sim/buildings.ts`)**: Every building instance tracks `defId`, `tier`, `state` (`active` | `supplying` | `building` | `damaged`), `deliveredMaterials` vs. `requiredMaterials`, `workDone` vs. `workRequired` (~10–15 starter hits, advanced by player **Hammer** `buildPower` hits and future Builder villagers), and footprint bounds (validating adjacent tiles when upgrades expand footprint). While `supplying`/`building`, building services/entrances are disabled; interacting opens the **Building Supply UI** side-by-side with Player Inventory (item transfer + Quick Add + `Start Build`).
  - Data-driven entity/item/building/recipe/faction definitions (JSON / typed TypeScript modules) and staggered simulation ticks for large villager populations.

## 3. Multiplayer-Ready Architecture Strategy *(Confirmed — Solo First, Network Later)*
- **Single Authoritative Simulation (`src/sim/`)**: Keep world state, tiles, buildings, crops, NPCs, combat, time/weather, and players in pure TypeScript with **zero PixiJS / DOM dependencies**. Avoid mesh/lockstep P2P.
  - **Solo**: Runs `WorldSim` locally in-process (zero network overhead).
  - **Quick Co-op (2–4 players)**: One player acts as authoritative **Host** running `WorldSim`, with friends connecting via WebRTC DataChannels (or Steam P2P if packaged for desktop).
  - **Persistent Friend-Group Server (4–16+ players)**: Import the exact same `src/sim/` into a headless **Node.js + WebSocket server** (`server/`) so friends can drop in/out anytime with zero rewrite.
- **Intent / Command Boundary**: Player actions (`Move`, `Interact`, `PlaceBuilding`, `Attack`, `UseItem`) flow as serializable typed commands; clients predict their own movement locally while the authoritative sim resolves conflicts (loot, placement, combat) and broadcasts compact deltas.
- **Multi-Player-Native World State**:
  - `players: Record<PlayerId, PlayerState>` (never a single global player singleton), tracking each player's current scene/interior (`overworld` vs. `interior:<buildingId>`) and owned personal house ID.
  - Per-scene/chunk interest filtering so independent interior visits and larger friend groups stay low-bandwidth.
  - Finer multiplayer rules (sleep voting, pause-when-empty, chest permissions, nearby-player combat scaling) will be finalized as each corresponding gameplay system is built.

## 4. Save & Load Persistence Architecture *(Confirmed)*
- **Pure-TS Versioned Schema (`src/sim/saveSchema.ts`)**: `SAVE_SCHEMA_VERSION = 1` with `migrateSaveData(raw)` validation & safe forward-compatible defaults (`extensions?: Record<string, unknown>`) so future systems (villagers, tasks, crops, diplomacy, combat stats) never break existing worlds.
- **Delta-Based World Persistence**: Saves compact world deltas (`removedPropIds`, `propOverrides` for felled stumps / picked berry bushes / damaged cracks, `dynamicProps` for planted saplings / young trees / mature player-grown trees, and `blendedBuildingIds`) rather than dumping every static forest tree—keeping saves tiny, fast, and resilient across future map updates.
- **Multiplayer-Native Player Records**: `players: Record<PlayerId, PlayerSaveState>` stores each player's coordinates, facing, active scene/interior (`overworld` vs. `interior` + `interiorBuildingId`), owned house ID, and full Quickbar/Backpack inventory (`'local-player'` in solo play).
- **Swappable Storage Adapter (`src/engine/saveStorage.ts`)**: Browser `localStorage` adapter managing **`autosave` + 3 manual world slots (`slot-1`..`slot-3`)**, **`JSON` file Export / Import** (for backups, sharing, or moving saves to desktop/dedicated servers), and `lastSlot` pointer for **automatic resume of the most recent save on page refresh** (with `"New World"` reset in the System Menu).
- **Access & Auto-Save Cadence**: Compact pixel-art System Menu (`Esc` / HUD **`Menu`** button), **`F5` Quick Save / `F9` Quick Load**, periodic 60s auto-save, plus milestone auto-saves on building completion, plan placement, and interior entry/exit.

## 5. Current Project Structure & Agent-Owned Hybrid PNG Asset Pipeline
- `scripts/process-sprites.ps1` & `scripts/process-terrain.ps1` — **Agent-Owned Hybrid AI-to-Pixel Asset Processors**: process reference-locked `#FF00FF` sheets into exact 1× Art Bible pixel grids with outline-preserving binary alpha, **mandatory `Clear-Sky Highland 40` palette quantization** (planned pipeline upgrade to enforce hard 40-color lock), pixel-level cleanup passes, and **1:1 side-by-side Concept Match QA sheets** against `docs/concept-art/palettes/palette_h2_clear_highland.jpg`. Zero code-drawn Canvas/PixiJS world art allowed.
- `public/assets/sprites/` & `public/assets/terrain/` — Processed 1× PNG sprites (`cottage_tier1.png`, `workshop_tier0.png`, `tree_oak.png`, `tree_cypress.png`, `bush.png`, `well.png`, `handcart.png`, `lantern_post.png`, `barrel.png`, `crate.png`, `clay_pots.png`, `hero_se.png`, `hero_ne.png`) and hand-painted terrain swatches (`grass.png`, `dirt.png`, `cobble.png`, `stone_wall.png`, `stairs_sw.png`).
- `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html` — Vite 6 + TypeScript 5 + PixiJS 8 (`npm run dev`, `npm run build`, `npm run typecheck`).
- `src/engine/` — `palette.ts` (*Clear-Sky Highland 40* + 4-season LUTs), `iso.ts` (`48×24` 2:1 projection + `12px`/`24px` elevation + depth keys), `pixelCanvas.ts` (1× nearest-neighbor `PixelBuffer`), `input.ts` (WASD/Arrows/Shift/zoom keys), `camera.ts` (integer-snapped follow + `480×270`/`640×360`/`960×540` zoom tiers).
- `src/art/` — `rgbaGrid.ts` (zero-DOM 1× pixel rasterizer + connected-island QA), `playerSprites.ts` (animates real concept-matched `64×64` PNG turnarounds `hero_se.png`/`hero_ne.png` via continuous gap-free inverse-mapped pixel warping into `80×80` action cells across 6 states × 4 diagonals; reusable for any real-PNG villager turnaround), `spriteLoader.ts` (async PNG loader + runtime seasonal foliage/winter-roof pixel grading + grounded cast shadows), `envSprites.ts` (loads real PNG buildings/trees/props + emissive dusk/night glow masks).
- `src/world/` — `terrainBaker.ts` (chunk-baked seamless organic ground using real PNG grass/dirt/cobble/stone_wall textures + fractal road blending), `worldMap.ts` (20×20 starter Highland hamlet, exact sprite sockets, directional SW stair collision, canopy alpha-fade occlusion), `player.ts` (full 6-state animation machine, input buffering, directional lunge/dodge, 1× dust/spark particles & dash afterimages), `environment.ts` (Day/Night multiply grading, emissive lights, 1× rain/snow weather, chimney smoke).
- `src/ui/hud.ts` & `src/style.css` — Charming Highland pixel HUD overlay (Season / Time / Weather / Zoom toggles + controls & live coordinates).

## 6. Open Technical Decisions
- UI framework choice for complex RPG menus (vanilla TS/DOM vs. Preact/React vs. Solid).
- Asset build pipeline (sprite sheets, JSON atlas packaging, palette-swap LUT shader/canvas baker for expanded character customization).
