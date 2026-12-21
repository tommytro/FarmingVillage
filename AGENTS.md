# FarmingVillage — Project Rules & Context

## Project Overview
A **2D isometric pixel-art village-rebuilding & RPG game** (working title: *FarmingVillage*).
- **Core Fantasy**: Rebuild a run-down village starting from a couple of homes and grow it into a bustling city.
- **3 Core Gameplay Loops**:
  1. **Character Progression**: Real-time action RPG combat, customizable hero, inventory, leveling, and skill upgrades; outer-world exploration yields recipes, rare materials, unique-trait rescued villagers, and unique farm animals.
  2. **Living Village Upgrading**: Large chunk-streamed open map + hybrid Grid/Plots building; Town Task Board with priorities (building, farming, livestock, physical ambushable/escortable trade caravans); essential specialist roles (e.g., Healer); relationships, marriage (NPCs & player), children, and aging across **Male & Female** `Baby`, `Child`, `Teenager`, `Adult` (immortal adults for now).
  3. **Village Defense & Diplomacy**: Advance-alarm raids from rival cities, bandits, and wild animals (lethal/destructive stakes); player builds walls, defenses & artillery and fights alongside villagers; cities start Neutral and shift Friendly/Hostile via player actions.
- **Multiplayer**: Optional co-op (2–4) + persistent friend-group server; shared town progress with individual player houses. Build solo gameplay first on a multiplayer-ready architecture (pure-TS authoritative simulation decoupled from PixiJS).
- **Engine & Stack**: **TypeScript + PixiJS + Vite + HTML/CSS UI** (purpose-built 2D isometric engine; browser-first dev with optional Tauri/Electron desktop packaging later).
- **Art Bible v1.1 (Locked)**: `E-Expanded` geometry + **`Clear-Sky Highland 40`** palette (`docs/concept-art/palettes/palette_h2_clear_highland.jpg`), **full-viewport adaptive integer scaling** across any aspect ratio (`4:3`, `16:9`, `21:9`, `32:9+`; zero letterboxing, viewport-driven off-screen chunk prefetching for zero pop-in), **`48×24`** 2:1 tiles, `12px`/`24px` elevation, **`26–34 × 48–52` px** characters in **`64×64`** 4-diagonal layered paper-doll cells, Day/Night + Weather + 4 Seasons, separate interior transitions, discrete building upgrade tiers, charming custom pixel-art UI.

## Documentation & Skills Structure
- **Art Bible & Pixel Spec**: `docs/art-style.md` — Locked v1.0 source of truth for resolution, grid geometry, sizing, *Clear-Sky Highland 40* palette, lighting/weather/seasons, interiors, building tiers, character rig, and UI direction.
- **Game Design Document**: `docs/game-design.md` — Source of truth for confirmed game design decisions, core pillars, systems, and open questions.
- **Technical Architecture**: `docs/architecture.md` — Engine stack, rendering/isometric strategy, UI layer, and technical decisions.
- **Project Skill**: `.agents/skills/farming-village-design/SKILL.md` — Read this skill when making design, feature, art, or architecture decisions.

## Multi-Session Workflow Rules
1. **Persist every decision**: Whenever a design, engine, art, tooling, or architectural decision is finalized with the user, update `docs/game-design.md`, `docs/art-style.md`, `docs/architecture.md`, and `.agents/skills/farming-village-design/SKILL.md` so future sessions start with accurate context.
2. **Keep confirmed vs. open separated**: Record finalized choices under confirmed sections and keep unresolved items clearly listed under open questions.
3. **Stay concise and focused**: Put high-level summaries and navigation in `AGENTS.md` and `SKILL.md`, and keep detailed specs in `docs/`.
4. **Enforce the 5 Art Anti-Drift Guardrails (`docs/art-style.md` §9)**: All production art uses the **Agent-Owned Hybrid Pipeline** (reference-locked AI base sheets + mandatory `Clear-Sky Highland 40` palette quantization + pixel-level cleanup). **Zero code-drawn world art**, always anchor generations visually to `docs/concept-art/palettes/palette_h2_clear_highland.jpg`, pass a **1:1 side-by-side Concept Match QA sheet** before integrating any asset, and use explicit `TEMP` placeholders rather than silently improvising off-style art.
5. **Mandatory Live In-Game Functional Verification**: Whenever adding or modifying interactive gameplay mechanics (collisions, hitboxes, building doorways/interiors, tools, pickups, UI flows), **always test how it actually works live in the browser**—walking into every wall, corner, obstacle, entrance, and exit with the **`F3` Debug Hitbox Overlay ON** and visually inspecting the wireframes against the pixel art—before reporting the feature complete. Never trust unverified coordinates or only check the happy path.
