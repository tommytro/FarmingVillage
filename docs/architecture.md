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

## 3. Open Technical Decisions
- UI framework choice for the HTML overlay (vanilla TS/DOM vs. Preact/React vs. Solid).
- State management & save-file schema design.
- Asset build pipeline (sprite sheets, JSON atlas packaging, palette-swap LUT shader/canvas baker for character customization).
