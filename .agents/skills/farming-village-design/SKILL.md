---
name: farming-village-design
description: >-
  Project knowledge, design decisions, and documentation workflow for the
  FarmingVillage 2D isometric pixel-art village-rebuilding RPG. Read this skill
  whenever making gameplay, engine, architecture, art pipeline, or feature
  decisions for this project.
---

# FarmingVillage Design & Continuity Skill

Use this skill to keep game design and technical choices consistent across development sessions.

## Current Snapshot
- **Working Title**: FarmingVillage
- **Genre**: Village-to-city builder + RPG
- **Engine & Stack**: TypeScript + PixiJS + Vite + HTML/CSS UI overlay (desktop packaging later via Tauri/Electron)
- **Visuals & Art Direction**:
  - 2D 2:1 isometric pixel art
  - Primary style anchor: chunky low-to-medium-res pixel art (~240p–270p viewport feel), warm sunlit olive-gold grass, terracotta roofs, weathered stone, deep warm purple-brown cast shadows, dark warm outlines, overgrown run-down charm, and chibi dot-eyed characters
- **Confirmed Pillars**:
  - Rebuild a run-down village from a couple of homes into a bustling city
  - Playable, customizable character
  - Inventory, leveling system, skill upgrades, and combat
- **Current Phase**: Reviewing initial concept art mockups to lock in visual style & pixel resolution before scaffolding the engine.

## Reference Documents
Read these before proposing or implementing features:
- [Game Design Document](../../../docs/game-design.md) — Confirmed pillars, art direction, open questions, and decision log.
- [Technical Architecture](../../../docs/architecture.md) — Confirmed engine stack, pixel-art rendering principles, and open technical decisions.

## Maintenance Protocol
Whenever the user confirms a new decision (art style, tile resolution, combat style, architecture, naming, gameplay systems):
1. Update the relevant section and **Decision Log** in `docs/game-design.md` (and `docs/architecture.md` for technical choices).
2. Update the **Current Snapshot** in this `SKILL.md` so future sessions get an accurate summary immediately.
3. Update `AGENTS.md` if top-level project facts, commands, or repo conventions change.
