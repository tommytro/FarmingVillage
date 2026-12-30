# Technical Architecture (FarmingVillage)

> Concise module map & rendering spec. Detailed system specs live in [docs/systems/](systems/).

## 1. Tech Stack
- **Core**: TypeScript (strict) + PixiJS v8 (WebGL, `scaleMode: 'nearest'`) + Vite 6 + HTML/CSS UI overlay.
- **Hosting**: Cloudflare Workers Static Assets via `cf` CLI (`npm run deploy` → `https://farmingvillage.trovinger.us`).
- **Future Desktop**: Tauri or Electron (TBD).

## 2. Core Rendering Principles (See [art-style.md](art-style.md))
- **Adaptive Full-Viewport Integer Scaling**: Zero letterboxing on `4:3`–`32:9+`; integer `S` derived from height & zoom tier (`~270`/`~360`/`~540` logical px height); physical-pixel camera snapping (zero diagonal judder).
- **2:1 Isometric Grid**: `48×24` px tiles, `12px`/`24px` elevation; `26–34×48–52` px humanoids in `64×64` cells (4 diagonals, SE/NE authored + mirrored).
- **Grounding & Lighting**: Dedicated `shadowLayer` hosting static ground `contactShadowSprite` AO + the unified GPU `LightingSystem` offscreen `RenderTexture` (exact live model-based silhouette shadows with soft logical-res penumbra blur, zero overlap double-darkening, pre-measured 2-half sloped projections for wide 2:1 buildings/diagonal walls, dynamic Contact AO pool, and seamless drifting cloud shadows), per-prop foreground grass fringes (never on dirt/stone), astronomical 12-min real-time Day/Night cycle (`1×/4×/16×` speed + presets) driving a half-resolution **2D deferred `multiply` lightmap** (carved by campfires, forges, glowing windows, lanterns, waystones, shrines, cave torches, interior hearths, fireflies, villager night-lanterns & player lantern + golden-hour sun wash), restrained additive emissive bloom, 1× weather particles & 4-season LUTs.
- **Chunk Streaming**: `ForestTerrainStreamer` (`src/world/terrainBaker.ts`) lazily bakes `800×800` px organic ground chunks from hand-painted swatches + bilinear/fractal blending with viewport-driven off-screen prefetching.
- **Exact Sockets & Sub-Tile Colliders**: Measured in unpadded source PNG pixels; tight 2:1 elliptical footprints (`F3` debug overlay).

## 3. Module Map
- **`src/engine/`**: `palette.ts`, `iso.ts`, `pixelCanvas.ts`, `input.ts`, `camera.ts`, `saveStorage.ts`.
- **`src/art/`**: `rgbaGrid.ts`, `grounding.ts`, `playerSprites.ts`, `spriteLoader.ts`, `envSprites.ts`.
- **`src/sim/`** *(pure TS — zero PixiJS/DOM, multiplayer/headless ready)*:
  - `worldGen.ts` + `worldgen/{types,math,banditCamps,cavesAndDecor,cities}.ts` — seeded `180×180` blueprint generator.
  - `caveGen.ts` — continuous organic scalar-field cave generator (`sampleCaveFloorAt`, 4 size tiers, permanent seams, scenery).
  - `buildings.ts`, `crafting.ts`, `defenseCombat.ts`, `diplomacy.ts`, `enemies.ts`, `farming.ts`, `fishing.ts`, `inventory.ts`, `items.ts`, `playerStats.ts`, `raids.ts`, `saveSchema.ts`, `settlement.ts`, `skills.ts`, `storage.ts`, `villagers.ts`, `worldMapState.ts`.
- **`src/world/`**:
  - `worldMap.ts` + `map/{types,collision,placement,overlays}.ts` — overworld rendering, interactions, props, occlusion & streaming.
  - `caveScene.ts` — organic cutaway cave renderer, rising stratified back walls, puddles/pebbles/scenery, live critters, curved wall-sliding.
  - `interiorScene.ts`, `terrainBaker.ts`, `player.ts`, `environment.ts`, `lightingSystem.ts`, `enemyRenderer.ts`, `villagerRenderer.ts`, `diplomacyRenderer.ts`, `fishingRenderer.ts`, `pickups.ts`.
- **`src/game/`** — app controllers extracted from `main.ts`: `sceneController.ts`, `saveController.ts`, `combatAndDeath.ts`, `interactions.ts`.
- **`src/ui/`** — `hud.ts`, `inventoryUi.ts`, `buildingUi.ts`, `buildMenuUi.ts`, `storageUi.ts`, `craftingUi.ts`, `mapUi.ts`, `villageUi.ts`, `diplomacyUi.ts`, `fishingUi.ts`, `saveMenuUi.ts`, `skillTreeUi.ts`.
- **`src/main.ts`** — bootstrapper wiring layers, managers, controllers, shortcuts, and `app.ticker`.
- **`scripts/`** — offline PowerShell asset processors (`Clear-Sky Highland 40` quantization + QA sheets).

## 4. Detailed System Docs
- [worldgen-and-caves.md](systems/worldgen-and-caves.md) · [village-and-building.md](systems/village-and-building.md) · [combat-and-progression.md](systems/combat-and-progression.md) · [save-and-multiplayer.md](systems/save-and-multiplayer.md)
