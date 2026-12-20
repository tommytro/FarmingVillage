# Technical Architecture (FarmingVillage)

> **Status**: Stack Selected — Pre-Scaffolding

## 1. Confirmed Tech Stack
- **Language**: TypeScript (strict mode)
- **Renderer**: PixiJS (WebGL 2D sprite/tile rendering with nearest-neighbor pixel scaling)
- **Build & Dev Tooling**: Vite
- **UI Layer**: HTML/CSS overlay positioned over the game canvas (for crisp RPG menus: inventory, character customization, skill trees, city build menus, HUD, tooltips)
- **Desktop Packaging (Future)**: Tauri or Electron (TBD when targeting standalone desktop distribution)

## 2. Rendering & Pixel-Art Principles (Initial Guidelines)
- **Isometric Projection**: Classic 2:1 isometric diamond grid (exact tile pixel dimensions TBD after art style lock-in, likely `32×16` or `48×24`).
- **Pixel Crispness**: Nearest-neighbor texture scaling (`SCALE_MODES.NEAREST` / `scaleMode: 'nearest'`), integer camera zoom levels, `image-rendering: pixelated` on canvas, and pixel-snapped sprite coordinates to prevent shimmer/sub-pixel artifacts.
- **Depth Sorting**: Deterministic isometric depth/topological sorting to cleanly support multi-tile buildings, tall trees, elevation steps, and moving NPCs/player avatars.
- **Scalability for Bustling Cities**:
  - Data-driven entity/item/building definitions (JSON / typed TypeScript modules).
  - Chunked static terrain/tile caching and staggered simulation ticks for large villager populations.

## 3. Open Technical Decisions
- Exact logical viewport resolution & integer scale factor (e.g. `384×216` or `480×270` scaled 3×/4×).
- UI framework choice for the HTML overlay (vanilla TS/DOM vs. Preact/React vs. Solid).
- State management & save-file schema design.
- Asset pipeline (sprite sheets, atlases, Aseprite/JSON metadata, procedural vs. pre-rendered layers for character customization).
