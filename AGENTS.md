# FarmingVillage — Project Rules & Context

## Project Overview
A **2D isometric pixel-art village-rebuilding & RPG game** (working title: *FarmingVillage*).
- **Core Fantasy**: Rebuild a run-down village starting from a couple of homes and grow it into a bustling city.
- **Player & RPG Systems**: Customizable player character, inventory, leveling system, skill upgrades, and combat.
- **Engine & Stack**: **TypeScript + PixiJS + Vite + HTML/CSS UI** (purpose-built 2D isometric engine; browser-first dev with optional Tauri/Electron desktop packaging later).
- **Art Style**: Crisp chunky 2:1 isometric pixel art with warm sunlit olive/terracotta palettes, deep warm-brown shadows, dark warm outlines, overgrown weathered charm, and chibi dot-eyed characters.

## Documentation & Skills Structure
- **Game Design Document**: `docs/game-design.md` — Source of truth for confirmed game design decisions, art direction, core pillars, systems, and open questions.
- **Technical Architecture**: `docs/architecture.md` — Engine stack, rendering/isometric strategy, UI layer, and technical decisions.
- **Project Skill**: `.agents/skills/farming-village-design/SKILL.md` — Read this skill when making design, feature, art, or architecture decisions.

## Multi-Session Workflow Rules
1. **Persist every decision**: Whenever a design, engine, art, tooling, or architectural decision is finalized with the user, update `docs/game-design.md`, `docs/architecture.md`, and `.agents/skills/farming-village-design/SKILL.md` so future sessions start with accurate context.
2. **Keep confirmed vs. open separated**: Record finalized choices under confirmed sections and keep unresolved items clearly listed under open questions.
3. **Stay concise and focused**: Put high-level summaries and navigation in `AGENTS.md` and `SKILL.md`, and keep detailed specs in `docs/`.
