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
- **Art Bible v1.1 (Locked — see `docs/art-style.md`)**:
  - **Style & Palette**: `E-Expanded` geometry + **`H2 Clear-Sky Highland 40`** palette (`docs/concept-art/palettes/palette_h2_clear_highland.jpg`) — crisp daylight, `#1E2024` deep slate ink, `#F5F2E0` daylight ivory highlight, upper-left sunlight, zero mixels.
  - **Full-Viewport Resolution & Grid**: Fills **100% of any screen aspect ratio (`4:3`, `16:9`, `21:9`, `32:9+`)** via integer height-derived pixel scale (zero letterboxing/stretching), targeting `~270 px` (Close-Up default), `~360 px` (Standard), and `~540 px` (City) vertical logical height with viewport-driven off-screen chunk prefetching (zero visible tile pop-in); **`48 × 24`** px 2:1 diamond tiles, `12 px` / `24 px` elevation steps.
  - **Dynamic Environment**: Full **Day/Night cycle** (with warm emissive window/lantern masks), **Weather** (Clear/Overcast/Rain/Storm/Snow), and **4 Seasons** (season-swappable foliage/ground + winter snow-cap overlays).
  - **Buildings & Interiors**: **Separate interior scene transitions**, **discrete building upgrade tiers** (Ruined → Repaired → Town → Grand City), and alpha-fade occlusion behind tall canopies/roofs.
  - **Characters**: **`26–34 × 48–52` px** in **`64 × 64` cells** (anchor `(32, 58)`), **4 isometric diagonals** (SE/NE authored + mirrored), modular layered paper-doll customization rig (built incrementally).
  - **UI Direction**: Unique, charming custom pixel-art RPG UI (HTML/CSS 9-slice frames & pixel icons, refined iteratively with user).
  - **Agent-Owned Hybrid Art Pipeline & 5 Anti-Drift Guardrails (Mandatory — see `docs/art-style.md` §9)**:
    1. **Zero code-drawn world art** (no Canvas/PixiJS primitives for fences, crops, ponds, buildings, or characters).
    2. **Mandatory `Clear-Sky Highland 40` palette quantization** on every processed sprite/tile.
    3. **Visual reference anchoring** (`palette_h2_clear_highland.jpg` + approved in-game sprite) & themed batch sheets—never text-only solo generations.
    4. **Mandatory 1:1 side-by-side Concept Match QA sheet** against `palette_h2_clear_highland.jpg` before integrating any new asset.
    5. **Honest `TEMP` placeholders** when blocked or greyboxing—never silently improvise off-style programmer art.
- **Confirmed Core Gameplay Loops (3 Pillars)**:
  1. **Character Progression & Outer-World Adventuring**: Real-time action RPG combat (**`LMB` Attack/Use, `Spacebar` Dodge Dash with i-frames, `RMB` Parry** that negates hits, staggers enemies & primes `1.75×` counter-crits; safe central camp clearing with outer-woods **Wild Boars**, **Highland Wolves**, and an NE trail **Bandit Scout Camp**), **XP & Leveling** (`Lv.`/XP bar beneath HP; `+15 Max HP`, `+2 Attack`, `+1 Skill Point` per level), customizable hero, **no hunger/mandatory sleep** (free exploration), **Player HP (`100/100+` pixel HUD bar + floating `+HP`/`-HP` popups; eat food via Quickbar `LMB` or Backpack Right-Click; Bed rest heals full; at `0 HP` wake at Camp/Home keeping tools & weapons while gathered resources drop in a persistent `E`-recoverable Dropped Travel Pack)**, **Minecraft-style Quickbar + upgradeable Inventory**, tool-gated gathering (**Axe** for trees, stumps, fallen logs & clearing bushes; **Pickaxe** for boulders & surface **Iron Ore deposits**; **`E` foraging** for regrowing berry bushes & mushrooms; **Tree Sapling planting** on grass/moss that grows into full trees; **Farming** with **Garden Hoe** freeform tilling, **Watering Can** refillable at the pond + **Rain** auto-watering, 3 starter crops **Turnip / Wheat / Carrot** across 4 stages with **Winter dormancy**; **Hammer** for building; diegetic crack stages instead of HP bars; **enterable caves** planned later for rarer metals & deep materials), and skill upgrades; outer-world exploration is the source for **recipes, rare materials, rescuing villagers with unique traits, and unique farm animals**.
  2. **Living Village Upgrading & Generational Simulation**: Start in a **forest clearing camp** (tent with 1 **Large Tent** size upgrade, campfire, nearby pond) and place permanent buildings (**Small House** and more) on a **large connected open world** (chunk-streamed) using **hybrid Grid + curated Plots** (`B` / `BUILD` menu, `R` SE/SW rotation, near-player reach, all resource/solid obstacles block until cleared, walkable staked plans → scaffolding → auto-blended dirt/cobble doorstep pads); interacting opens a **Building Supply UI alongside Player Inventory** (item transfer + Quick Add + `Start Build`), followed by **Hammer** building (~10–15 hits early-game, faster with upgraded hammers) and **Town Task Board** villager hauling/building (buildings unusable under scaffolding; late upgrades require villagers); farming, livestock, and **physical escortable/ambushable trade caravans**; essential specialist roles (e.g., Healer required or villagers can die; role-learning TBD); relationships, marriage (NPCs **and** player), children, and aging across **Male & Female** `Baby`, `Child`, `Teenager`, `Adult` (adults live indefinitely for now; old age later).
  3. **Village Defense & Diplomacy**: Rival cities, bandits, and wild animals attack with **advance alarms** and real stakes (villagers wounded/killed, buildings damaged/destroyed, resources looted); player builds **walls, defenses, and artillery** and fights alongside villagers; neighboring cities start **Neutral** and shift **Friendly or Hostile** via player actions.
  - **Optional Multiplayer**: Solo-first build on a multiplayer-ready architecture (pure-TS authoritative sim decoupled from PixiJS) supporting both **2–4 player host/join co-op** and **dedicated Node.js friend-group servers**; shared town progress with **individual player houses**.
  - **Save & Load Persistence (`src/sim/saveSchema.ts` & `src/engine/saveStorage.ts`)**: Versioned pure-TS delta-based JSON save format (3 Manual Slots + Auto-Save + JSON Export/Import), compact System Menu (`Esc` / HUD `Menu`), `F5` Quick Save / `F9` Quick Load, periodic + milestone auto-saves, and auto-resume of the most recent save on refresh (`New World` reset in menu).
  - **Storage Chests & Crafting (`src/sim/storage.ts` & `src/sim/crafting.ts`)**: Independent 18-slot Storage Chests (craftable/placeable Wooden Chests + built-in Large Tent & Small House interior chests) with Shift+Click & Deposit Matching; Campfire Cooking (`E` at campfire) + buildable `2×1` Craftsman's Workbench (`B` Build Menu) for chests, Iron Hammer/Axe/Pickaxe upgrades (`2×` power), Iron Ingots, and Travel Satchel backpack row unlocks; **Town-Boundary Storage Pulling** (pulls from Pack + Town Chests inside town boundaries, Pack-only outside).
  - **Interactive World Map (`src/sim/worldMapState.ts` & `src/ui/mapUi.ts`)**: Openable **`M` World Map Modal** (no corner minimap, clean main HUD) with **Exploration Fog of War**, automatic **POI Discovery** toasts, live player/villagers/buildings/farms/chests/Town Boundary/Dropped Pack markers, and clickable **Custom Waypoint Pins** persisted in Save & Load.
  - **Villagers v1 & Town Task Board (`src/sim/villagers.ts` & `src/ui/villageUi.ts`)**: **Housing + Outer-World Rescues** (Small House = 2 beds attracting wandering travelers + unique-trait captive **Elara** at the NE Bandit Scout Camp); physical **Town Task Board (`E`)** + **`V`** hotkey with `HIGH/NORMAL/OFF` priorities (**Haul & Build**, **Farm & Water**, **Woodcut & Gather**, **Village Guard**); **Natural Traits + Learn-by-Doing Role XP**; Male & Female Adult villagers with **`E` Talk**, **Item Gifting**, **Friendship Hearts (`0–5 ♥`)**, live World Map icons, and Save/Load persistence.
- **Current Phase**: Playable Highland Frontier prototype (`src/`) with Gathering, Mining, Foraging, Planting, Farming, Storage Chests & Crafting, Player HP & Defeat Recovery, Real-Time Combat/Parry/Enemies/Leveling, Interactive World Map, Villagers v1 & Town Task Board, Building Upgrades, Isometric Grid Placement, Interiors, and Save/Load.

## Reference Documents
Read these before proposing or implementing features or art:
- [Art Bible & Pixel Specification](../../../docs/art-style.md) — Locked v1.1 resolution (`640×360` density, `480×270` default Close-Up), `48×24` grid, sizing table (including M/F Baby/Child/Teen/Adult villagers), *Clear-Sky Highland 40* palette, day/night, weather, 4 seasons, interiors, building tiers, character rig, and UI direction.
- [Game Design Document](../../../docs/game-design.md) — Confirmed pillars, open gameplay questions, and decision log.
- [Technical Architecture](../../../docs/architecture.md) — Confirmed engine stack, pixel-art rendering architecture, and open technical decisions.

## Maintenance & Verification Protocol
Whenever the user confirms a new decision (gameplay systems, combat, village mechanics, architecture, naming):
1. Update the relevant spec (`docs/game-design.md`, `docs/art-style.md`, or `docs/architecture.md`) and append to the **Decision Log** in `docs/game-design.md`.
2. Update the **Current Snapshot** in this `SKILL.md` so future sessions get an accurate summary immediately.
3. Update `AGENTS.md` if top-level project facts, commands, or repo conventions change.

Whenever implementing interactive gameplay additions (collisions, doorways, interiors, tools, pickups, UI controls):
1. **Verify live in-game** before reporting done: walk into every wall, furniture edge, doorway entrance, and exit in the live browser build.
2. **Inspect with `F3` Hitbox Overlay ON**: visually confirm every walkable polygon, obstacle collider, doorway trigger, and player footprint aligns pixel-for-pixel with the rendered art—never guess isometric axes or assume a trigger sits in the right place without seeing the wireframe live.
