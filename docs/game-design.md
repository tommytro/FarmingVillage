# Game Design Document (FarmingVillage)

> Master index — detailed specs live in `docs/systems/` so sessions only load the doc relevant to the task.

## 1. High-Level Vision
Rebuild a run-down Highland village starting from a couple of homes/tents into a bustling city while playing directly as a customizable hero with real-time RPG combat, a living multi-generational villager simulation, and active village defense.

## 2. Core Gameplay Loops (Confirmed)
1. **Character Progression & World Adventuring**: Real-time combat (`LMB`, `RMB` Parry w/ `1.75×` riposte crit, `Space` Dodge), XP/leveling, free exploration (no hunger/mandatory sleep), HP & Dropped Travel Pack recovery, Quickbar/Backpack inventory, tool-gated gathering/mining/foraging/planting, farming w/ winter dormancy, and enterable organic caves. → [combat-and-progression.md](systems/combat-and-progression.md)
2. **Living Village Upgrading**: Hybrid Grid + curated Plots building (`Plan → Supply → Build` w/ Hammer & villagers), storage chests & Town-Boundary crafting, Town Task Board (`V`), recruitable/rescuable villagers with traits & role XP (incl. **Cave Mining**), specialist roles (Healer), relationships/marriage/children & M/F `Baby → Child → Teenager → Adult` aging (immortal adults for now), and escortable/ambushable trade caravans. → [village-and-building.md](systems/village-and-building.md)
3. **Village Defense & Diplomacy**: Advance-alarm raids from rival cities, bandits, and wild animals with lethal/destructive stakes; player builds walls, defenses & artillery and fights alongside villagers; Neutral cities shift Friendly/Hostile via player actions. → [village-and-building.md](systems/village-and-building.md)

## 3. World, Art & Technical Links
- **Art Bible v1.1 (Locked)**: [art-style.md](art-style.md) — `E-Expanded` + `Clear-Sky Highland 40`, adaptive integer scaling, `48×24` tiles, `64×64` characters, 5 Anti-Drift Guardrails.
- **World-Gen & Caves**: [worldgen-and-caves.md](systems/worldgen-and-caves.md) — `180×180` seeded Highland Valley, lakes/ponds, bandit camps & stone citadels, mountain-backed organic caves & Permanent Ore Seams.
- **Save/Load, Multiplayer & Hosting**: [save-and-multiplayer.md](systems/save-and-multiplayer.md) — Pure-TS `src/sim/`, delta JSON saves, co-op/dedicated server plan, `farmingvillage.trovinger.us`.
- **Technical Architecture**: [architecture.md](architecture.md).

## 4. Open Decisions
- **World-Gen Tuning**: Map size presets (`Standard`/`Large`/`Huge`), biome layout, optional sliders, mounts/fast-travel.
- **Aging & Specialist Stations**: Days/seasons per life stage, Village Infirmary/Healer station, marriage/childbirth pacing.
- **Hybrid Grid + Plot Rules**: Anchor plot vs. free-grid district boundaries, road auto-blending, raid repair vs. rebuild.
- **RPG Progression**: Skill tree branches, magic/weapon archetypes, equipment slots.
- **Diplomacy, Economy & Milestones**: City tiers (`Hamlet → City`), currency option beyond barter, deeper quest/treaty chains.
- **Multiplayer Details**: Sleep voting, chest/house privacy, combat scaling.
- **Packaging & Title**: Tauri vs. Electron; final game title.

## 5. Compact Decision Log
- `2026-12-19`: Vision (2D iso village-to-city RPG), TS + PixiJS + Vite + HTML/CSS UI, living docs workflow.
- `2026-12-20`: Art Bible v1.1 locked (`Clear-Sky Highland 40`, adaptive integer scaling, `48×24` tiles, `64×64` chars, Day/Night/Weather/4 Seasons, interior transitions, 5 Anti-Drift Guardrails); 3 core gameplay loops & multiplayer-ready pure-TS `src/sim/` architecture; Forest Clearing start & chill early pacing.
- `2026-12-21`: No hunger/sleep; Quickbar/Inventory, Axe/Pickaxe/Hammer/Hoe/Watering Can, foraging & sapling planting, Farming (winter dormancy), Storage Chests & Town-Boundary Crafting, Player HP & Dropped Packs, Real-Time Combat/Parry/XP, `M` World Map & Fog of War, Villagers v1 & `V` Task Board, Building Supply/Upgrades & Grid Placement, Save/Load delta JSON schema.
- `2026-12-22`: Deployed on Cloudflare Workers Static Assets (`farmingvillage.trovinger.us`).
- `2026-12-25`: Expanded `180×180` seeded procedural world-gen (`worldGen.ts`, `v3`), lakes/ponds, random-count/shape bandit camps & stone citadels, 1:1 human-scale structures, 3-layer spawn/wall safety, and organic mountain-backed enterable caves w/ rising back walls, scenery, critters, and claimable Permanent Ore Seams feeding villager `Cave Mining`.
- `2026-12-26`: Implemented **Village Defense & Raids v1** (`src/sim/raids.ts`, Core Loop 3): placeable oriented Timber/Stone Walls & Gates (`B` Build Menu, `[E]` toggle, villager pass-through), `40s` advance-alarm raids (`Wild Pack Stampede` / `Bandit Raiders` / `Ironclad Warband`), building HP/damage/breach & Hammer/villager/Quick Repair, Town Chest looting & drop recovery, permanent villager casualties, `M` map raid markers, `F3` raid debug tools, and Save/Load persistence.
- `2026-12-26`: Implemented **Neighboring Cities, Trade Caravans & Diplomacy v1** (`src/sim/diplomacy.ts`, `src/sim/worldgen/cities.ts`, `WORLD_GEN_VERSION = 4`): 3 seeded cities (**Oakhaven**, **Ironhold**, **Thornwatch**) with Envoys & curved Caravan Highways, barter trade with Friendly/Allied discounts, gifts & Peace Reparations, physical highway caravans (welcome or ambush for cargo + `-45` Hostile penalty), Allied Vanguard raid reinforcements & supply tributes, Hostile Rival City Warband raids, `K` Diplomacy UI, stance-colored `M` map shields/caravans, and Save/Load persistence.
- `2026-12-26`: Implemented **Fortifications, Guard/Soldier Assignments & Active Defense v2** (`src/sim/defenseCombat.ts`, `src/sim/villagers.ts`, `src/sim/buildings.ts`): reference-anchored, palette-locked sprites for **Timber Watchtower** (lantern glow + auto-arrows), **Heavy Ballista** (siege bolts prioritizing armored/boss/raider targets), **Iron Spike Trap** (walkable, enemy dmg + wear + Hammer repair), and **Garrison Banner Post** (rallying + regen aura); per-NPC **`Civilian | Guard | Soldier`** duty toggle in Village Roster & Talk modal with overhead duty crests, tower/ballista manning bonuses, and Save/Load persistence.
- `2026-12-26`: Refactored NPC stats to **Unified `100` Base HP + Trait/XP/Equipment Scaling** (`src/sim/villagers.ts`, `src/sim/items.ts`, `src/sim/crafting.ts`): duty/role (`Civilian | Guard | Soldier`) grants zero stat bonuses and controls behavior & stationing only; all NPCs share `100` base HP augmented by traits, combat experience (`+10 HP` & `+2 ATK` per Guard rank), and equipped gear (**Guard Leather Jerkin**, **Soldier Iron Mail**, **Highland Plate Armor**, and swords). Allied Vanguard reinforcements use the exact same system (`iron_sword` + `soldier_iron_armor`).
