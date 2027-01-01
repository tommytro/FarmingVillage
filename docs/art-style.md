# Art Bible & Pixel Specification (FarmingVillage)

> **Status**: **v1.1 Locked** — Concept-Matched `640×360` Resolution & `48×24` Isometric Grid
> **Visual References**:
> - Primary Color & Style Anchor: `docs/concept-art/palettes/palette_h2_clear_highland.jpg`
> - Geometry & Detail Anchor: `docs/concept-art/e-expanded-natural-hamlet.jpg`
> - Palette & Scale Reference Sheet: `docs/concept-art/art-bible-reference-sheet.png`
> - Dusk / Night Emissive Lighting Reference: `docs/concept-art/c-expanded-dusk-town.jpg`
> - Seasonal Mood References: `docs/concept-art/palettes/palette_1_spring_meadow.jpg` (Spring), `palette_h2_clear_highland.jpg` (Summer/Core), `palette_2_autumn_harvest.jpg` (Autumn)

This document is the authoritative source of truth for resolution, grid geometry, sizing, palette, lighting, seasons, interiors, character rigs, building tiers, and UI aesthetics across all sessions.

---

## 1. Resolution, Full-Viewport Adaptation & Integer Scaling Rules

- **Full-Viewport Adaptive Rendering (Zero Letterboxing — 4:3, 16:9, 21:9, 32:9+)**:
  - The game canvas MUST **always fill 100% of the player's screen/window** regardless of aspect ratio (`4:3`, `16:10`, `16:9`, `21:9` ultrawide, `32:9` super-ultrawide) — never black letterbox bars and never stretched pixels.
  - **Exact Integer Pixel Scale (`S`)**: Derived from the window height and the active zoom tier's target vertical logical height (`targetH`), then logical viewport dimensions expand to match the full screen:
    - `viewW = Math.ceil(window.innerWidth / S)`
    - `viewH = Math.ceil(window.innerHeight / S)`
  - Every art pixel stays a razor-sharp exact `S × S` square; wider monitors simply reveal more panoramic world to the left and right while vertical art density stays consistent.
- **Pixel Density & Integer Zoom Tiers** *(anchored to ~2× of our `1344×756` concept art)*:
  - **Close-Up (Default Gameplay)**: Target height **`~270 px`** (`480 × 270` at 16:9 — 4× on 1080p, 8× on 4K; expands horizontally on ultrawide, e.g. `960 × 270` at 32:9)
  - **Standard / Medium View**: Target height **`~360 px`** (`640 × 360` at 16:9 — 2× on 720p, 3× on 1080p, 4× on 1440p, 6× on 4K)
  - **City Overview (Late-Game)**: Target height **`~540 px`** (`960 × 540` at 16:9 — 2× on 1080p, 4× on 4K)
- **Zero-Pop-In Seamless World Edges**:
  - Players must **never** see world tiles/chunks popping in at screen edges while moving—even on `32:9` ultrawide displays. Chunk streaming radius is computed dynamically from the actual `(viewW, viewH)` with an off-screen prefetch buffer, and true world boundaries are framed naturally with impassable scenic terrain (dense forest, mountains, deep water) extending beyond camera reach.
- **Zero-Mixel Rule**:
  - Every world sprite, tile, building, prop, and weather/VFX particle MUST be authored/processed at **1× logical pixel scale**.
  - Never scale sprites by fractional values, never freely rotate pixel sprites in PixiJS, and always snap draw coordinates cleanly to integer physical pixels.
  - Always use `scaleMode: 'nearest'` in PixiJS and `image-rendering: pixelated` on `<canvas>`.

---

## 2. 2:1 Isometric Grid & Elevation Geometry

- **Projection**: Classic **2:1 pixel-art isometric diamond** (slope = 2 horizontal px per 1 vertical px).
- **Base Ground Tile**: **`48 × 24` px** (`TILE_W = 48`, `TILE_H = 24`, half-tile `24 × 12`).
- **Vertical Elevation Steps (Z-Axis)**:
  - **Half-Step** *(curbs, stair treads, low borders)*: **`12 px`** vertical.
  - **Full Elevation Step** *(stone retaining walls, terraces, cliffs)*: **`24 px`** vertical.
  - **1:1 Human-Scale Architecture Standard *(Confirmed)***: Every structure (tents, cottages, town buildings, palisades, stone walls, gatehouses, workbenches) MUST be authored at true **1:1 human proportion** against the `~50 px` tall adult character (never miniature/dollhouse scale!).
    - **1-Story Exterior Wall Height**: **`58–68 px`** (doorways **`~30–36 × 48–54 px`** so a `50 px` hero fits naturally through doors!).
    - **2-Story Exterior Wall Height**: **`105–125 px`** + pitched roof.
    - **Fortifications**: Timber palisade walls `~64–70 px` tall (above human head height), Stone Fortress battlement walls `~88–100 px` tall, Stone Gatehouse archways `~74–82 px` clear height.

---

## 3. Asset Sizing & Pivot Standards

| Asset Category | Grid Footprint | Visual Pixel Bounds (W × H) | Pivot / Anchor | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Ground Tile** | `1 × 1` | `48 × 24` (+ `12–24 px` cliff skirt) | Center `(24, 12)` | Low-contrast, no dark outlines; rounded flagstones; season-swappable |
| **Player & Adult Villagers (M/F)** | `~0.5 × 0.5` collision | **`26–34 × 48–52` px** in **`64 × 64` cell** | Bottom-center `(32, 58)` | Matches concept art ~50px character fidelity (1×2px/2×3px dot eyes, detailed hair/tunic/gear) |
| **Teenager / Child / Baby Villagers (M/F)** | `~0.4 × 0.4` collision | **Teen `~40–44px`**, **Child `~30–34px`**, **Baby `~16–20px`** (cradled/crib) | Bottom-center | Male & female variants across all 4 life stages as villagers grow up over time |
| **Small Creatures / Farm Animals** | `0.5 × 0.5` to `1 × 1` | `20–42 × 20–34` px (in `48 × 48` cell) | Bottom-center | Chickens ~16×16px, dogs/sheep ~30×26px, cows ~42×34px |
| **Enemies / Bosses** | `1 × 1` to `2 × 2` | `64 × 64` up to `96 × 96` cell | Bottom-center | Distinct silhouettes & combat readability accents |
| **Small Props** *(barrel, crate, pot, crop)* | `1 × 1` (or sub-tile) | `22–34 × 24–32` px | Bottom-center | Barrel ~22×30px, crate ~28×30px, pots ~32×30px |
| **Medium Props** *(well, cart, lantern, stall)* | `1 × 1` to `2 × 2` | `29–64 × 46–64` px | Footprint bottom-center | Well ~47×58px, handcart ~57×46px, lantern post ~29×60px |
| **Starter Camp Tent / Large Tent** | `3 × 3` / `4 × 3` | **`~168 × 134`** / **`~212 × 180`** px | Footprint bottom-center | True 1:1 human-scale flaps & pavilions (`~45–60 px` entrance height) |
| **Starter Cottage (1-Story Small House)** | `4 × 4` | **`~284 × 260`** px | Footprint bottom-center | True 1:1 doorway (`~50 px` tall matching hero); spacious interior via transition |
| **Town / City Building (2-Story)** | `5 × 5` to `6 × 5` | **`~320–400 × 300–360`** px | Footprint bottom-center | Inn, smithy, guild hall, market hall, manor — monumental 1:1 scale |
| **Timber Palisade / Timber Gate** | `~2.8` tiles / `3` tiles | **`96 × 102`** / **`162 × 175`** px | Diagonal base center (`0.804`/`0.809`) | Towering above `50 px` warriors; clear `~64 px` war-gate archway |
| **Stone Fortress Wall / Stone Gatehouse** | `~3.8` tiles / `4` tiles | **`138 × 154`** / **`196 × 262`** px | Diagonal base center (`0.795`/`0.828`) | Massive medieval stone battlements & twin-towered gatehouse (`~76 px` archway) |
| **Cypress / Slender Tree** | `1 × 1` | `~28–34 × 92–100` px | Trunk base center | Vertical accent without blocking streets |
| **Olive Oak / Broadleaf Tree** | `1 × 1` trunk (`2 × 2` canopy) | `~100–116 × 120–132` px | Trunk base center | Alpha-fades smoothly when player walks behind canopy |

---

## 4. Master Color Palette — *"Clear-Sky Highland 40"*

Sampled and unified from `palette_h2_clear_highland.jpg`. **Color Character**: crisp natural daylight with **anchored deep slate shadows** (no milky haze, no dusk gloom), fresh pine-and-meadow greens, cool weathered limestone/slate, rustic brick-terracotta roofs, and dark weathered timber. Every ramp is **hue-shifted** (warmer toward `#F5F2E0` in sunlight; cooler toward `#1E2024` / `#1E322C` in shadow). **Never use pure `#000000` black or pure `#FFFFFF` white.**

| Ramp | Darkest / Shadow | Mid-Shadow | Base / Midtone | Light | Highlight |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Ink & Daylight Specular** | `#1E2024` *(Primary Outline)* | `#34363C` *(Slate Interior)* | `#585856` *(Soft Line)* | — | `#F5F2E0` *(Sun Specular)* |
| **Highland Meadow Grass** | `#325432` | `#4E7B3C` | `#72A44C` *(Dominant)* | `#98C462` | — |
| **Pine, Cypress & Canopy** | `#1E322C` | `#2E4E38` | `#446E3C` | `#669448` | — |
| **Earth & Tilled Soil** | `#503B2E` | `#7E644C` | `#B4A078` | `#D8CCA4` | — |
| **Slate, Cobble & Plaster** | `#4A4D50` | `#6E706C` | `#9E9C8E` | `#CFCBB6` | `#ECEAD8` |
| **Rustic Brick & Clay** | `#542826` | `#843E34` | `#B45E4A` | `#D6886E` | — |
| **Weathered Timber** | `#3A2522` | `#5C3C32` | `#805744` | `#A87B5E` | — |
| **Highland Water Teal** | `#2E5664` | — | `#528C94` | `#92C8C8` | — |
| **Accent: Frontier Cobalt** | `#2A4C72` | — | `#4678A8` | — | — |
| **Accent: Banner Crimson** | `#842C2C` | — | `#C24A44` | — | — |
| **Accent: Hearth Amber** | `#BD7E26` | — | `#EAB444` | — | — |
| **Accent: Crop / Ranger Green** | `#486E34` | — | `#749C4C` | — | — |

---

## 5. Lighting, Day/Night Cycle, Weather & Seasons

### Static Asset Craft Rules
- **Fixed Upper-Left Sunlight**: Left-facing building walls = lit; right-facing walls = 1–2 steps cooler/darker; cast ground shadows fall bottom-right in deep cool slate (`#1E2024` / `#1E322C` at ~35–45% opacity).
- **Outline Hierarchy**: 1px `#1E2024` outer outlines on characters/NPCs/enemies/interactive props; hue-shifted outer outlines + softer selective interior lines on buildings/trees; **no dark outlines on ground tiles**.
- **Cluster Shading**: Paint readable clusters (roof tile bands, leaf clumps, masonry blocks) using 4–5 tones per material max; avoid single-pixel noise or pillow-shading.

### Dynamic Day / Night Cycle & Weather *(Confirmed)*
- **Base Textures**: Always authored in clean **Clear-Sky Highland** daytime lighting.
- **Time-of-Day Grading**: Smooth ambient color-grading across **Dawn** (cool rose-gold) → **Day** (crisp neutral Clear-Sky Highland) → **Dusk** (warm amber highlights + deep cool-plum shadows) → **Night** (deep cool indigo-slate ambient, anchored crisp, never unreadable).
- **Emissive Glow Masks**: Buildings (windows, hearths, forges) and light props (lanterns, campfires, braziers) pair with lightweight additive glow sprites in Hearth Amber (`#EAB444`) that fade in automatically at dusk/night and during heavy storms.
- **Weather Conditions**: Clear, Overcast (soft cool desaturation), Rain (1× diagonal pixel rain streaks + puddle ripple splashes), Storm (deeper cloud tint + occasional lightning flash), and Winter Snow (1× drifting pixel flakes).

### Four Seasons *(Confirmed)*
- **Palette-Swappable Natural Assets**: Grass tiles, deciduous tree canopies, bushes, and wildflower tufts are authored against indexed seasonal ramps so they shift cleanly across all 4 seasons:
  - **Spring**: Brighter, fresher meadow greens + subtle wildflower blooms.
  - **Summer**: Core **Clear-Sky Highland 40** anchor palette.
  - **Autumn**: Golden-ochre grass & warm amber/russet deciduous foliage (evergreen pines/cypresses remain deep Highland pine!).
  - **Winter**: Frosted pale-slate grass/snowground + modular **snow-cap overlays** on building roofs, walls, fences, and bare/snow-dusted deciduous trees.

---

## 6. Interiors, Occlusion & Building Visual Tiers *(Confirmed)*

- **Separate Interior Transitions**: Stepping through a building's doorway transitions cleanly into a dedicated interior isometric room map. This lets exterior buildings stay compact for a sprawling city while interiors can feel generously sized and richly furnished.
- **Exterior Tall-Object Occlusion**: Tall tree canopies and building peaks smoothly **alpha-fade** (~45–55% opacity) when the player walks behind them.
- **Discrete Building Visual Tiers**: Instead of patching individual broken tiles, buildings upgrade across distinct pre-authored visual tier sprites as the village grows into a bustling city:
  - **Tier 0 — Ruined / Overgrown**: Weathered stone/timber, broken roof holes, moss/vines, debris.
  - **Tier 1 — Basic Repaired**: Cleanly patched rustic starter cottage / workshop.
  - **Tier 2 — Upgraded Town**: Expanded details, sturdier masonry, awnings, chimneys, flower boxes, lanterns.
  - **Tier 3 — Grand City**: Multi-story architecture, refined slate/brick stonework, banners, ornate trim.

---

## 7. Customizable Character Paper-Doll Sprite Spec *(Confirmed)*

- **Base Standing Canvas**: **`64 × 64` px** (`~26–34 × 48–52` px character, feet anchor `(32, 58)`).
- **Runtime Animation Cell**: **`96 × 96` px** (`+16 px` margin on every side, feet anchor `(48, 74)`) so wide 3-hit sword-slash smears, overhead tool swings, two-handed cleaves, and crouched forward sprint/dodge leans never clip.
- **Directions**: **4 isometric diagonals** (**SE, SW, NE, NW**) — authored as **SE** (front-right) + **NE** (back-right) and mirrored horizontally for SW/NW.
- **Real-PNG Fidelity + Articulated Pixel-Layer Rig (`src/art/playerRig.ts`, `src/art/playerWeapons.ts`, `src/art/playerSprites.ts`)**: NEVER replace real concept-matched PNG character art with code-drawn `ellipse`/`capsule` shapes (which breaks art-style cohesion). Real processed `64×64` PNG turnarounds (`hero_se.png`, `hero_ne.png`) are decomposed into anatomical pixel layers (rigid head + bouncing hair crown, twisting/squashing torso with cleanly inpainted arm sockets, independently bouncing backpack, 2-bone articulated front & back arms sampled directly from the hero's real sleeve/cuff/bracer/hand pixels, 2-segment knee-bending legs), paired with 1px-outlined oriented weapons (`9` tiers) & tools (`6` kinds) and tapered crescent pixel smear ribbons.
  1. `shadow` (live GPU silhouette shadow + grounded contact AO)
  2. `body_base` (skin tone ramp via palette LUT)
  3. `legs_boots` (pants / skirt / boots with 2-segment knee bend)
  4. `torso_outfit` (tunic / apron / armor / cloak with twist & squash)
  5. `hair_headgear` (rigid face + hair bounce)
  6. `held_item` (9 distinct weapons, 6 tools, fishing rod, rowboat oar)
- **Villager Lifecycle Sprite Variants *(Confirmed)***:
  - **Male & Female** character types required across **4 life stages**: **Baby**, **Child**, **Teenager**, and **Adult** (proportionally scaled to the `~50px` adult hero standard; Elder stage TBD).
- **Implemented Player Animation States (10 States × 4 Diagonals)**:
  - `idle`: 8-frame sinusoidal breathing cycle + secondary backpack lag + periodic natural eye blink on SE/SW
  - `walk`: **8-frame** genuine hand-drawn, palette-locked PNG sprite strips (`hero_walk_se.png`, `hero_walk_ne.png`, mirrored for `SW`/`NW`, Contact/Down/Passing/Up × 2 steps) modeled after modern isometric RPGs (*Octopath Traveler*, *Sea of Stars*, *Ragnarok Online*)
  - `run`: **6-frame** genuine hand-drawn, palette-locked PNG sprite strips (`hero_run_se.png`, `hero_run_ne.png`, mirrored for `SW`/`NW`, phase-locked across walk ↔ run transitions) with forward athletic lean, pumping elbows & airborne sprint reach
  - `attack`: 3-hit alternating melee combo (`Forehand Diagonal` → `Backhand Reverse` → `Two-Handed Heavy Overhead Cleave`, 6 frames each, pure animation/feel with unchanged DPS), tapered pixel crescent smears, collision-safe micro-step-in, and cursor aiming
  - `tool`: 6 distinct 6-frame animations (`axe`, `pickaxe`, `hammer`, `hoe`, `watering_can`, `fishing_cast`) with accurate contact frames & pouring water droplets
  - `dodge`: **4-frame** genuine hand-drawn, palette-locked PNG sprite strips (`hero_dodge_se.png`, `hero_dodge_ne.png`, mirrored for `SW`/`NW`: Crouch Launch → Forward Dash Lunge → Extended Glide → Skid Landing) with dash afterimage trails
  - `parry`: 4-frame braced cross-chest weapon guard rendered with the equipped weapon tier & angled pixel glint cross
  - `fish` / `ride` / `row`: 6-frame smooth cycles with flexing rod, saddle posting bounce, and pulling/recovering oar

---

## 8. UI Art Direction *(Confirmed — Style Tuning Ongoing)*

- **Charming Custom Pixel-Art RPG UI** rendered in the HTML/CSS overlay:
  - Crisp pixel-art 9-slice panels inspired by our Highland palette (weathered slate/timber borders, warm ivory/parchment accents, subtle beveled pixel corners, custom pixel icons, and legible pixel typography).
  - Designed to feel handcrafted, unique, and cohesive with the world—specific visual styling, borders, and layout feel will be mocked up and tuned directly with the user once we begin building UI screens.

---

## 9. Agent-Owned Hybrid Art Pipeline & Anti-Drift Guardrails *(Locked — Hard Rules)*

All production art is produced end-to-end by the AI agent using a **Hybrid Pipeline** (**reference-locked AI base sheets → hard `Clear-Sky Highland 40` palette quantization → pixel-level script/grid cleanup** for silhouettes, faces, tile seams, and animation frames). To prevent future visual drift away from `docs/concept-art/palettes/palette_h2_clear_highland.jpg`, the following **5 guardrails are mandatory**:

1. **Zero Code-Drawn World Art**: Never draw world objects (buildings, props, fences, crops, ponds, soil beds, characters, or enemies) with Canvas/PixiJS geometric primitives (`rect`/`ellipse`). Every visible world element MUST come from the unified sprite/tileset pipeline. *(Code is strictly for layout, lighting/day-night grading, VFX particles, and UI.)*
2. **Mandatory Palette Quantization (`Clear-Sky Highland 40`)**: Every processed sprite and terrain texture MUST pass through a hard palette-quantization step snapping every pixel to our locked 40-color ramps (plus controlled seasonal LUT tables)—eliminating muddy AI gradients and guaranteeing unified stone, wood, roof, grass, and skin ramps across every asset.
3. **Visual Reference Anchor & Batch Sheets**: Never generate an asset from text prompts alone. Always pass `docs/concept-art/palettes/palette_h2_clear_highland.jpg` (and an already-approved in-game sprite of matching scale) as visual style anchors, and generate related sets together on themed sheets (e.g., all garden crops/fences together, all villager life stages together) so line weight, contrast, and isometric angle stay identical.
4. **Mandatory 1:1 Side-by-Side Concept Match Gate**: Before any new sprite or tileset enters the game, generate and inspect a **1:1 pixel-scale QA sheet** placing the processed asset directly beside a native-scale crop of `docs/concept-art/palettes/palette_h2_clear_highland.jpg`. Reject and rework immediately if pixel crispness, outline thickness, proportions, or palette harmony clash.
5. **Honest Placeholders Over Off-Style Art**: If image generation hits quota or a gameplay system needs fast greyboxing before art is ready, **never** silently substitute off-style programmer art or replace real sprites with code shapes. Flag the blocker or use an explicitly marked temporary placeholder until the real asset passes the Concept Match Gate.
