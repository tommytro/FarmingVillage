# Game Design Document (Working Title: FarmingVillage)

> **Status**: Pre-Production — Visual Concept Art & Style Exploration

## 1. High-Level Vision
Rebuild a run-down village, starting from only a couple of homes, and grow it into a thriving, bustling city while playing directly as a customizable character with full RPG progression and combat.

## 2. Confirmed Decisions
- **Engine & Tech Stack**: TypeScript + PixiJS + Vite + HTML/CSS UI overlay (see `docs/architecture.md`).
- **Perspective & Art Style**: 2D 2:1 isometric pixel art.
- **Art Direction Anchor**:
  - Primary inspiration: chunky, crisp low-to-medium-resolution pixel art (~240p–270p logical viewport feel) with warm sunlit golden-olive grass, terracotta roof tiles, weathered cobblestones, deep warm purple-brown cast shadows, dark warm outlines, overgrown/weathered details (creeping vines, moss, weeds through flagstones), and cute chibi characters (~2–2.5 heads tall with simple dot eyes).
  - Secondary inspirations: cozy farming-village props/clarity, rounded warm-toned tree canopies, and atmospheric lighting contrast.
- **Core Progression Arc**: Small run-down village (a couple of homes) -> bustling city.
- **Player Avatar**: Customizable player character (direct control).
- **RPG Systems**:
  - Inventory system
  - Leveling system
  - Skill upgrades
  - Combat

## 3. Open Decisions (Current & Upcoming)
- **Visual Style Lock-In**: Comparing 5 distinct isometric pixel-art directions saved in `docs/concept-art/`:
  - `style-a-retro-chunky.jpg` (Ultra-Chunky Retro Diorama)
  - `style-b-storybook-cozy.jpg` (Vibrant Storybook Cozy-Sim)
  - `style-c-painterly-rpg.jpg` (Atmospheric Painterly Fantasy RPG)
  - `style-d-clean-tactics.jpg` (Clean Sunlit Architectural Tactics)
  - `mock-1-starter-hamlet.jpg` / `mock-2` / `mock-3` (Warm Overgrown Courtyard anchored on cow reference)
- **Exact Tile & Sprite Pixel Dimensions**: e.g., 32×16 or 48×24 isometric tile grid, exact character sprite bounding box, native logical viewport resolution.
- **Combat Style**: Real-time action vs. turn-based/tactical?
- **Village-Building & Farming Loop**: How building placement, restoration, resource gathering, farming, and NPC villager routines work together.
- **Target Desktop Packaging**: Tauri vs. Electron when ready for standalone desktop builds.
- **Official Game Title**: Currently using workspace name `FarmingVillage`.

## 4. Decision Log
| Date | Area | Decision | Notes |
| :--- | :--- | :--- | :--- |
| 2026-12-19 | Vision | 2D isometric pixel-art village-to-city RPG | Customizable hero, inventory, leveling, skills, combat. |
| 2026-12-19 | Workflow | Living docs + workspace skills | Track all decisions in `docs/` and `.agents/skills/` for multi-session continuity. |
| 2026-12-19 | Engine | TypeScript + PixiJS + Vite + HTML/CSS UI | Code-first custom 2D isometric engine; fast iteration, live browser testing, desktop packaging later. |
| 2026-12-19 | Art Direction | Chunky warm isometric pixel art (cow courtyard ref as primary) | Exploring concept art mockups before locking exact tile/sprite specs. |
