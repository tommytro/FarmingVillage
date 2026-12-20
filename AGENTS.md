# FarmingVillage — Project Rules & Context

## Project Overview
A **2D isometric pixel-art village-rebuilding & RPG game** (working title: *FarmingVillage*).
- **Core Fantasy**: Rebuild a run-down village starting from a couple of homes and grow it into a bustling city.
- **Player & RPG Systems**: Customizable player character, inventory, leveling system, skill upgrades, and combat.
- **Multiplayer**: Optional co-op (2–4) + persistent friend-group server; shared town progress with individual player houses. Build solo gameplay first on a multiplayer-ready architecture (pure-TS authoritative simulation decoupled from PixiJS).
- **Engine & Stack**: **TypeScript + PixiJS + Vite + HTML/CSS UI** (purpose-built 2D isometric engine; browser-first dev with optional Tauri/Electron desktop packaging later).
- **Art Bible v1.0 (Locked)**: `E-Expanded` geometry + **`Clear-Sky Highland 40`** palette (`docs/concept-art/palettes/palette_h2_clear_highland.jpg`), `480×270` logical viewport (4× = 1080p), `32×16` 2:1 tiles, `8px`/`16px` elevation, `14–16 × 24–26` px characters in `32×32` 4-diagonal layered paper-doll cells, Day/Night + Weather + 4 Seasons, separate interior transitions, discrete building upgrade tiers, charming custom pixel-art UI.

## Documentation & Skills Structure
- **Art Bible & Pixel Spec**: `docs/art-style.md` — Locked v1.0 source of truth for resolution, grid geometry, sizing, *Clear-Sky Highland 40* palette, lighting/weather/seasons, interiors, building tiers, character rig, and UI direction.
- **Game Design Document**: `docs/game-design.md` — Source of truth for confirmed game design decisions, core pillars, systems, and open questions.
- **Technical Architecture**: `docs/architecture.md` — Engine stack, rendering/isometric strategy, UI layer, and technical decisions.
- **Project Skill**: `.agents/skills/farming-village-design/SKILL.md` — Read this skill when making design, feature, art, or architecture decisions.

## Multi-Session Workflow Rules
1. **Persist every decision**: Whenever a design, engine, art, tooling, or architectural decision is finalized with the user, update `docs/game-design.md`, `docs/art-style.md`, `docs/architecture.md`, and `.agents/skills/farming-village-design/SKILL.md` so future sessions start with accurate context.
2. **Keep confirmed vs. open separated**: Record finalized choices under confirmed sections and keep unresolved items clearly listed under open questions.
3. **Stay concise and focused**: Put high-level summaries and navigation in `AGENTS.md` and `SKILL.md`, and keep detailed specs in `docs/`.
