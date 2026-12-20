# Technical Architecture (FarmingVillage)

> **Status**: Stack Selected — Pre-Scaffolding

## 1. Confirmed Tech Stack
- **Language**: TypeScript (strict mode)
- **Renderer**: PixiJS (WebGL 2D sprite/tile rendering with nearest-neighbor pixel scaling)
- **Build & Dev Tooling**: Vite
- **UI Layer**: HTML/CSS overlay positioned over the game canvas (for crisp RPG menus: inventory, character customization, skill trees, city build menus, HUD, tooltips)
- **Desktop Packaging (Future)**: Tauri or Electron (TBD when targeting standalone desktop distribution)

## 2. Rendering & Pixel-Art Principles (Confirmed Specs — See `docs/art-style.md`)
- **Logical Resolution & Integer Zoom**:
  - Default gameplay viewport: **`480 × 270`** (exact 4× on 1080p, 8× on 4K).
  - Integer zoom tiers: **`320 × 180`** (close-up/interior), **`480 × 270`** (default), **`960 × 540`** (city overview).
- **Isometric Projection**: Classic 2:1 pixel-art isometric diamond grid:
  - Base tile: **`32 × 16` px** (`TILE_W = 32`, `TILE_H = 16`, half-tile `16 × 8`).
  - Elevation steps: **`8 px`** half-step (stairs/curbs) and **`16 px`** full terrace/retaining wall.
- **Entity & Character Rig**:
  - Humanoid sprites: **`14–16 × 24–26` px** inside a **`32 × 32` px** cell, anchor `(16, 29)`, **4 isometric diagonals** (SE & NE authored, mirrored for SW & NW), composited from modular paper-doll layers (`shadow`, `body_base`, `legs_boots`, `torso_outfit`, `hair_headgear`, `held_item`) with palette-LUT swaps for skin/hair customization (starting with a lean preset set and expanding over time).
- **Dynamic Environment Rendering**:
  - **Day/Night & Weather**: Ambient time-of-day color-grading pass (Dawn/Day/Dusk/Night) + additive emissive glow layer for windows, lanterns, forges, and campfires + 1× pixel-snapped weather particle layer (rain, storm, winter snow, overcast).
  - **4 Seasons**: Season-indexed palette/LUT swaps for grass and deciduous foliage + modular winter snow-cap overlay sprites on roofs and structures.
- **World Structure & Building Progression**:
  - **Interior Transitions**: Dedicated interior scene/map transitions when entering building doors so exterior footprints remain compact at city scale.
  - **Building Tiers**: Discrete visual tier sprite definitions (`Tier 0 Ruined` → `Tier 1 Repaired` → `Tier 2 Town` → `Tier 3 Grand City`) per building type.
  - **Tall-Object Occlusion**: Smooth alpha-fade on canopies/roofs occluding the player.
- **UI Layer**:
  - HTML/CSS overlay styled with custom **charming pixel-art 9-slice frames**, pixel icons, and legible pixel typography aligned with the *Clear-Sky Highland 40* palette.
- **Pixel Crispness (Zero Mixels)**: Nearest-neighbor texture scaling (`scaleMode: 'nearest'`), integer camera zoom levels, `image-rendering: pixelated` on `<canvas>`, and integer-snapped sprite coordinates (`Math.round()`).
- **Depth Sorting**: Deterministic isometric depth/topological sorting to cleanly support multi-tile buildings (`3×3` to `5×4`), tall trees (with canopy alpha-fade behind occluders), elevation terraces, and moving NPCs/player avatars.
- **Scalability for Bustling Cities**:
  - Data-driven entity/item/building definitions (JSON / typed TypeScript modules).
  - Chunked static terrain/tile caching and staggered simulation ticks for large villager populations.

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

## 4. Current Project Structure (Scaffolded Prototype)
- `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html` — Vite 6 + TypeScript 5 + PixiJS 8 (`npm run dev`, `npm run build`, `npm run typecheck`).
- `src/engine/` — `palette.ts` (*Clear-Sky Highland 40* + 4-season LUTs), `iso.ts` (`32×16` 2:1 projection + `8px`/`16px` elevation + depth keys), `pixelCanvas.ts` (1× nearest-neighbor `PixelBuffer`), `input.ts` (WASD/Arrows/Shift/zoom keys), `camera.ts` (integer-snapped follow + `320×180`/`480×270`/`960×540` zoom tiers).
- `src/art/` — `tileSprites.ts` (meadow grass, cobble, dirt, soil, animated water, 16px stone terraces, stairs), `envSprites.ts` (Tier 1 Cottage + glow/snow, Tier 0 Workshop + glow/snow, oaks, cypresses, well, lanterns, fences, crops, village props), `playerSprites.ts` (`32×32` 4-diagonal layered paper-doll hero, idle + 4-frame walk).
- `src/world/` — `worldMap.ts` (20×20 starter Highland hamlet, collision, stairs elevation, canopy alpha-fade occlusion), `player.ts` (smooth isometric movement & sliding collision), `environment.ts` (Day/Night multiply grading, emissive lights, 1× rain/snow weather, chimney smoke).
- `src/ui/hud.ts` & `src/style.css` — Charming Highland pixel HUD overlay (Season / Time / Weather / Zoom toggles + controls & live coordinates).

## 5. Open Technical Decisions
- UI framework choice for complex RPG menus (vanilla TS/DOM vs. Preact/React vs. Solid).
- State management & save-file schema design.
- Asset build pipeline (sprite sheets, JSON atlas packaging, palette-swap LUT shader/canvas baker for expanded character customization).
