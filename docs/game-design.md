# Game Design Document (Working Title: FarmingVillage)

> **Status**: Pre-Production — Visual Concept Art & Style Exploration

## 1. High-Level Vision
Rebuild a run-down village, starting from only a couple of homes, and grow it into a thriving, bustling city while playing directly as a customizable character with full RPG progression and combat.

## 2. Confirmed Decisions
- **Engine & Tech Stack**: TypeScript + PixiJS + Vite + HTML/CSS UI overlay (see `docs/architecture.md`).
- **Perspective & Art Style**: 2D 2:1 isometric pixel art.
- **Art Direction & Pixel Spec** *(v1.0 Locked — see `docs/art-style.md` for full Art Bible)*:
  - **Anchor Style & Palette**: `E-Expanded` geometry + **`H2 Clear-Sky Highland 40`** palette (`docs/concept-art/palettes/palette_h2_clear_highland.jpg`) — crisp natural daylight, deep anchored slate shadows (`#1E2024`), daylight ivory highlights (`#F5F2E0`), pine/meadow greens, weathered stone/plaster, and rustic brick terracotta.
  - **Resolution & Grid**: `480 × 270` logical viewport (4× on 1080p; integer zoom tiers `320 × 180` close-up and `960 × 540` city overview), `32 × 16` px 2:1 isometric tiles, `8 px` / `16 px` elevation steps.
  - **Dynamic World Visuals**: Full **Day/Night cycle** (with warm emissive window/lantern glow), **Weather conditions** (Clear, Overcast, Rain, Storm, Snow), and **4 Seasons** (Spring, Summer, Autumn, Winter with snow-cap overlays).
  - **Buildings & Interiors**: **Separate interior scene transitions** (keeps exteriors compact for city growth) and **discrete visual upgrade tiers** (Ruined → Repaired → Town → Grand City).
  - **Characters**: `14–16 × 24–26` px in `32 × 32` cells, **4 isometric diagonals** (SE/NE authored + mirrored), layered paper-doll customization architecture (populated incrementally).
  - **UI Aesthetic**: Unique, charming custom pixel-art RPG UI (HTML/CSS 9-slice frames & icons, refined iteratively to taste).
- **Core Progression Arc**: Small run-down village (a couple of homes) -> bustling city.
- **Player Avatar**: Customizable player character (direct control).
- **RPG Systems**:
  - Inventory system
  - Leveling system
  - Skill upgrades
  - Combat
- **Multiplayer Direction** *(Architect now, implement networking after core solo loop)*:
  - **Modes**: Solo first, with optional **2–4 player co-op** (primary multiplayer style) AND support for a **shared persistent friend-group server** (larger drop-in/drop-out friend worlds).
  - **Shared Town, Personal Homes**: All players share town/city rebuilding progress and unlocks together, while each player owns their **own personal house** (plus personal character, inventory, levels, and skill upgrades).

## 3. Open Decisions (Current & Upcoming)
- **Core Gameplay Loop & Pillars**: Exact interplay between village rebuilding, farming/gathering, NPC villager roles, and RPG adventuring.
- **Combat Style**: Real-time action vs. turn-based/tactical (and where combat happens — wilderness zones, dungeons, village defense raids)?
- **RPG Progression**: Leveling curve, skill tree / upgrade branches, inventory & equipment slots, crafting/workstations.
- **Village-to-City Simulation**: Building placement (free grid vs. designated plots), villager recruitment/housing/jobs, economy/currency, city tiers/milestones.
- **Multiplayer Balance Details (Decide Later)**: Sleep/night-skip rules for larger groups, chest/house privacy toggles, shared town stockpile mechanics, and nearby-player combat scaling.
- **Target Desktop Packaging**: Tauri vs. Electron when ready for standalone desktop builds.
- **Official Game Title**: Currently using workspace name `FarmingVillage`.

## 4. Decision Log
| Date | Area | Decision | Notes |
| :--- | :--- | :--- | :--- |
| 2026-12-19 | Vision | 2D isometric pixel-art village-to-city RPG | Customizable hero, inventory, leveling, skills, combat. |
| 2026-12-19 | Workflow | Living docs + workspace skills | Track all decisions in `docs/` and `.agents/skills/` for multi-session continuity. |
| 2026-12-19 | Engine | TypeScript + PixiJS + Vite + HTML/CSS UI | Code-first custom 2D isometric engine; fast iteration, live browser testing, desktop packaging later. |
| 2026-12-19 | Art Direction | Chunky warm isometric pixel art (cow courtyard ref as primary) | Explored 5 distinct styles + C/E deep dive in `docs/concept-art/`. |
| 2026-12-20 | Art Bible | Locked `E-Expanded` + `480×270` viewport + `32×16` tiles + `32×32` char cells | Full sizing, outline, lighting, and layered character rig specs in `docs/art-style.md`. |
| 2026-12-20 | Palette | Locked **`H2 Clear-Sky Highland 40`** | Crisp daylight Highland palette (rich pine/meadow greens, slate stone, rustic brick, deep anchored slate shadows `#1E2024`). |
| 2026-12-20 | Art Systems | Day/Night + Weather + 4 Seasons + Interior Transitions + 4-Diag Chars + Charming Pixel UI + Discrete Building Tiers | Art Bible v1.0 fully locked in `docs/art-style.md`; ready for gameplay design & engine scaffolding. |
| 2026-12-20 | Multiplayer | Single authoritative TS sim (`src/sim/`) + two hosting modes (Host-Auth P2P for 2–4 co-op, Dedicated Node.js WS server for friend groups); shared town progress + individual player homes | Build solo gameplay first on a multiplayer-ready architecture; finer group balance rules (sleep, permissions, combat scaling) deferred until those systems are built. |
