# Art Bible & Pixel Specification (FarmingVillage)

> **Status**: **v1.0 Locked** — Ready for Gameplay Design & Engine Scaffolding
> **Visual References**:
> - Primary Color & Style Anchor: `docs/concept-art/palettes/palette_h2_clear_highland.jpg`
> - Geometry & Detail Anchor: `docs/concept-art/e-expanded-natural-hamlet.jpg`
> - Palette & Scale Reference Sheet: `docs/concept-art/art-bible-reference-sheet.png`
> - Dusk / Night Emissive Lighting Reference: `docs/concept-art/c-expanded-dusk-town.jpg`
> - Seasonal Mood References: `docs/concept-art/palettes/palette_1_spring_meadow.jpg` (Spring), `palette_h2_clear_highland.jpg` (Summer/Core), `palette_2_autumn_harvest.jpg` (Autumn)

This document is the authoritative source of truth for resolution, grid geometry, sizing, palette, lighting, seasons, interiors, character rigs, building tiers, and UI aesthetics across all sessions.

---

## 1. Resolution & Integer Scaling Rules

- **Native Logical Viewport (Default Gameplay)**: **`480 × 270` px** (exact 16:9)
  - Scales cleanly by exact integers with **zero shimmer or uneven pixel columns**:
    - `1920 × 1080` (1080p) = **4× exact**
    - `1440 × 810` = **3× exact**
    - `960 × 540` = **2× exact**
    - `3840 × 2160` (4K) = **8× exact**
- **Supported Integer Zoom Tiers**:
  - **Close-Up / Interior**: `320 × 180` (6× on 1080p)
  - **Standard Gameplay (Default)**: `480 × 270` (4× on 1080p)
  - **City Overview (Late-Game)**: `960 × 540` (2× on 1080p)
- **Zero-Mixel Rule**:
  - Every world sprite, tile, building, prop, and weather/VFX particle MUST be authored at **1× logical pixel scale**.
  - Never scale sprites by fractional values, never freely rotate pixel sprites in PixiJS, and always snap draw coordinates to integers (`Math.round()`).
  - Always use `scaleMode: 'nearest'` in PixiJS and `image-rendering: pixelated` on `<canvas>`.

---

## 2. 2:1 Isometric Grid & Elevation Geometry

- **Projection**: Classic **2:1 pixel-art isometric diamond** (slope = 2 horizontal px per 1 vertical px).
- **Base Ground Tile**: **`32 × 16` px** (`TILE_W = 32`, `TILE_H = 16`, half-tile `16 × 8`).
- **Vertical Elevation Steps (Z-Axis)**:
  - **Half-Step** *(curbs, stair treads, low borders)*: **`8 px`** vertical.
  - **Full Elevation Step** *(stone retaining walls, terraces, cliffs)*: **`16 px`** vertical.
  - **1-Story Exterior Wall Height**: **`24–28 px`** (doorways ~`14 × 20` px).
  - **2-Story Exterior Wall Height**: **`48–56 px`** + pitched roof.

---

## 3. Asset Sizing & Pivot Standards

| Asset Category | Grid Footprint | Visual Pixel Bounds (W × H) | Pivot / Anchor | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Ground Tile** | `1 × 1` | `32 × 16` (+ `8–16 px` cliff skirt) | Center `(16, 8)` | Low-contrast, no dark outlines; season-swappable |
| **Player & Villager NPCs** | `~0.5 × 0.5` collision | **`14–16 × 24–26` px** in **`32 × 32` cell** | Bottom-center `(16, 29)` | ~2.5 heads tall, 1×2px dark dot eyes, 1px `#1E2024` outline |
| **Small Creatures / Farm Animals** | `0.5 × 0.5` to `1 × 1` | `12–24 × 12–20` px (in `32 × 32` cell) | Bottom-center | Chickens ~10×10px, dogs/sheep ~18×16px, cows ~26×20px |
| **Enemies / Bosses** | `1 × 1` to `2 × 2` | `32 × 32` up to `64 × 64` cell | Bottom-center | Distinct silhouettes & combat readability accents |
| **Small Props** *(barrel, crate, pot, crop)* | `1 × 1` (or sub-tile) | `10–20 × 12–22` px | Bottom-center | Barrel ~12×16px, crate ~14×16px, lantern post ~12×32px |
| **Medium Props** *(well, cart, stall, anvil)* | `1 × 1` to `2 × 2` | `28–48 × 28–44` px | Footprint bottom-center | Well ~28×30px; workbench/awning ~44×36px |
| **Starter Cottage (1-Story)** | `3 × 3` or `4 × 3` | `~104–136 × 88–112` px | Footprint bottom-center | Compact exterior; interior handled via scene transition |
| **Town / City Building (2-Story)** | `4 × 4` to `5 × 4` | `~144–176 × 128–160` px | Footprint bottom-center | Inn, smithy, guild hall, market hall, manor |
| **Cypress / Slender Tree** | `1 × 1` | `~18–24 × 46–56` px | Trunk base center | Vertical accent without blocking streets |
| **Olive Oak / Broadleaf Tree** | `1 × 1` trunk (`2 × 2` canopy) | `~56–68 × 68–80` px | Trunk base center | Alpha-fades smoothly when player walks behind canopy |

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

- **Canvas Size**: `32 × 32` px per frame, anchor at `(16, 29)`.
- **Directions**: **4 isometric diagonals** (**SE, SW, NE, NW**) — authored as **SE** (front-right) + **NE** (back-right) and mirrored horizontally for SW/NW.
- **Modular Composited Layers** *(architected into the engine from Day 1; populated incrementally starting with a clean core starter set)*:
  1. `shadow` (grounded oval contact shadow)
  2. `body_base` (skin tone ramp via palette LUT)
  3. `legs_boots` (pants / skirt / boots)
  4. `torso_outfit` (tunic / apron / armor / cloak)
  5. `hair_headgear` (hairstyles with palette-swapped hair colors, hoods, hats, helms)
  6. `held_item` (sword, axe, hoe, hammer, bow, shield, watering can)
- **Animation Frame Targets**: `idle` (2–4f), `walk` (4–6f), `action/attack` (3–4f), `hurt/dodge` (2–3f).

---

## 8. UI Art Direction *(Confirmed — Style Tuning Ongoing)*

- **Charming Custom Pixel-Art RPG UI** rendered in the HTML/CSS overlay:
  - Crisp pixel-art 9-slice panels inspired by our Highland palette (weathered slate/timber borders, warm ivory/parchment accents, subtle beveled pixel corners, custom pixel icons, and legible pixel typography).
  - Designed to feel handcrafted, unique, and cohesive with the world—specific visual styling, borders, and layout feel will be mocked up and tuned directly with the user once we begin building UI screens.
