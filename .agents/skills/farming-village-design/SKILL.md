---
name: farming-village-design
description: >-
  Project knowledge, design decisions, art bible parameters, and documentation
  workflow for FarmingVillage (2D isometric pixel-art village-rebuilding RPG).
  Read when making gameplay, engine, architecture, art pipeline, or feature decisions.
---

# FarmingVillage Continuity Skill

## Snapshot
- **Stack**: TypeScript + PixiJS v8 + Vite + HTML/CSS UI (pure-TS authoritative `src/sim/`, solo-first multiplayer-ready, Cloudflare Workers hosting at `https://farmingvillage.trovinger.us`).
- **Art Bible v1.1 (Locked — [art-style.md](../../../docs/art-style.md))**: `E-Expanded` + `Clear-Sky Highland 40` (`docs/concept-art/palettes/palette_h2_clear_highland.jpg`), adaptive integer scaling (`~270`/`~360`/`~540` logical px height, zero letterboxing), `48×24` tiles, `64×64` chars (`~50px` tall, 4 diagonals), 1:1 human-scale structures, Day/Night + Weather + 4 Seasons, separate interior/cave scenes.
- **5 Art Anti-Drift Guardrails**: (1) Zero code-drawn world art, (2) hard `Clear-Sky Highland 40` quantization, (3) visual reference anchoring + batch sheets, (4) 1:1 QA sheet gate before integration, (5) honest `TEMP` placeholders when blocked (`enemy_goblin_*`, `enemy_spider_*`, and armor item icons `guard_leather_armor`/`soldier_iron_armor`/`knight_plate_armor` + `granary` / `timber_longhouse` exteriors reusing tinted `cottage_tier1.png` currently `TEMP` pending 429 quota reset).
- **Implemented Systems**: `180×180` seeded procedural Highland Valley (`WORLD_GEN_VERSION = 4`), lakes/ponds, `4–7` random-shape bandit camps & stone citadels, **3 neighboring cities** (**Oakhaven**, **Ironhold**, **Thornwatch**) on curved caravan highways, `3–5` mountain-backed organic enterable caves (`16×14`–`44×36`, rising back walls, scenery, critters, Permanent Ore Seams + `Cave Mining`), real-time combat/Parry/Dodge/XP/**Skill Tree v1 (`T`, Warrior/Pioneer/Steward)**/**Player Armor Slot (`I`, `DEF %` badge)**, HP & Dropped Packs, Quickbar/Backpack, Gathering/Mining/Foraging/Planting, Farming (winter dormancy), Storage Chests & Town-Boundary Crafting, Building Upgrades & Grid Placement, **Village Defense & Raids v1**, **Fortifications, Guard/Soldier Assignments & Active Defense v2** (`Watchtower`, `Heavy Ballista`, `Iron Spike Trap`, `Garrison Banner Post`, per-NPC `Civilian | Guard | Soldier` duty w/ manning boosts & crests, **unified `100` base NPC HP + Trait/XP/Equipment scaling (role = behavior only)**), **Village-to-City Expansion & Settlement Milestones v1** (`Blacksmith Forge` `1` bed, `Village Granary` `2` beds, `Paved Stone Road`, **`Small House` (`3`→`5` Family Home)**, **`Timber Longhouse` (`6`→`10` Group Dwelling)**, **home-gated Marriage/Children/Aging**, **`Camp → Hamlet → Village → Town → City`** expanding boundary/beds/work/trade/caravans), **Diplomacy & Trade Caravans v1** (`K` Trade Hall, barter discounts, physical caravans, ambush/rival raids, Allied Vanguard reinforcements & tributes), Villagers v1 & `V` Task Board, `M` World Map & Fog of War, and delta JSON Save/Load.

## Focused Reference Docs (Load Only What You Need)
- [Game Design Overview](../../../docs/game-design.md) & [Technical Architecture](../../../docs/architecture.md)
- [World-Gen & Caves](../../../docs/systems/worldgen-and-caves.md)
- [Village, Building & Villagers](../../../docs/systems/village-and-building.md)
- [Combat, Progression, Gathering & Farming](../../../docs/systems/combat-and-progression.md)
- [Save/Load, Multiplayer & Hosting](../../../docs/systems/save-and-multiplayer.md)

## Maintenance & Verification
- **Docs**: Update the relevant `docs/systems/*.md` (and `docs/game-design.md` decision log if major) whenever finalizing a design decision.
- **Procedural World-Gen First**: Register any new overworld feature as a pure-TS rule/template in `src/sim/worldgen/` (emitting dynamic POIs and guarding `worldGenVersion`).
- **Verification**: Use fast `npm run build` + offline seed/invariant audits while iterating. Run **one consolidated live browser pass** with **`F3` Hitbox Overlay ON** (walking into walls, corners, doorways & exits) + copy screenshot(s) to the root artifacts directory **once per completed feature milestone** or when explicitly requested.
