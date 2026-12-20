---
name: farming-village-design
description: >-
  Project knowledge, design decisions, art bible parameters, and documentation
  workflow for the FarmingVillage 2D isometric pixel-art village-rebuilding RPG.
  Read this skill whenever making gameplay, engine, architecture, art pipeline,
  or feature decisions for this project.
---

# FarmingVillage Design & Continuity Skill

Use this skill to keep game design, art parameters, and technical choices consistent across development sessions.

## Current Snapshot
- **Working Title**: FarmingVillage
- **Genre**: Village-to-city builder + RPG
- **Engine & Stack**: TypeScript + PixiJS + Vite + HTML/CSS UI overlay (desktop packaging later via Tauri/Electron)
- **Art Bible v1.0 (Locked — see `docs/art-style.md`)**:
  - **Style & Palette**: `E-Expanded` geometry + **`H2 Clear-Sky Highland 40`** palette (`docs/concept-art/palettes/palette_h2_clear_highland.jpg`) — crisp daylight, `#1E2024` deep slate ink, `#F5F2E0` daylight ivory highlight, upper-left sunlight, zero mixels.
  - **Resolution & Grid**: `480 × 270` default (4× on 1080p; integer zoom tiers `320 × 180` & `960 × 540`), `32 × 16` px 2:1 diamond tiles, `8 px` / `16 px` elevation steps.
  - **Dynamic Environment**: Full **Day/Night cycle** (with warm emissive window/lantern masks), **Weather** (Clear/Overcast/Rain/Storm/Snow), and **4 Seasons** (season-swappable foliage/ground + winter snow-cap overlays).
  - **Buildings & Interiors**: **Separate interior scene transitions**, **discrete building upgrade tiers** (Ruined → Repaired → Town → Grand City), and alpha-fade occlusion behind tall canopies/roofs.
  - **Characters**: `14–16 × 24–26` px in `32 × 32` cells (anchor `(16, 29)`), **4 isometric diagonals** (SE/NE authored + mirrored), modular layered paper-doll customization rig (built incrementally).
  - **UI Direction**: Unique, charming custom pixel-art RPG UI (HTML/CSS 9-slice frames & pixel icons, refined iteratively with user).
- **Confirmed Pillars**:
  - Rebuild a run-down village from a couple of homes into a bustling city
  - Playable, customizable character
  - Inventory, leveling system, skill upgrades, and combat
  - **Optional Multiplayer**: Solo-first build on a multiplayer-ready architecture (pure-TS authoritative sim decoupled from PixiJS) supporting both **2–4 player host/join co-op** and **dedicated Node.js friend-group servers**; shared town progress with **individual player houses**.
- **Current Phase**: Live **TypeScript + PixiJS v8 + Vite** Highland Sandbox prototype scaffolded (`src/engine/`, `src/art/`, `src/world/`, `src/ui/`). Verified clean `tsc && vite build`. Ready for playtest feedback, visual polish, and core gameplay systems!

## Reference Documents
Read these before proposing or implementing features or art:
- [Art Bible & Pixel Specification](../../../docs/art-style.md) — Locked v1.0 resolution, `32×16` grid, sizing table, *Clear-Sky Highland 40* palette, day/night, weather, 4 seasons, interiors, building tiers, character rig, and UI direction.
- [Game Design Document](../../../docs/game-design.md) — Confirmed pillars, open gameplay questions, and decision log.
- [Technical Architecture](../../../docs/architecture.md) — Confirmed engine stack, pixel-art rendering architecture, and open technical decisions.

## Maintenance Protocol
Whenever the user confirms a new decision (gameplay systems, combat, village mechanics, architecture, naming):
1. Update the relevant spec (`docs/game-design.md`, `docs/art-style.md`, or `docs/architecture.md`) and append to the **Decision Log** in `docs/game-design.md`.
2. Update the **Current Snapshot** in this `SKILL.md` so future sessions get an accurate summary immediately.
3. Update `AGENTS.md` if top-level project facts, commands, or repo conventions change.
