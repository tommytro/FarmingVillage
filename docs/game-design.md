# Game Design Document (Working Title: FarmingVillage)

> **Status**: Pre-Production — Core Gameplay Loops & Systems Design

## 1. High-Level Vision
Rebuild a run-down village, starting from only a couple of homes, and grow it into a thriving, bustling city while playing directly as a customizable character with full RPG progression, a living multi-generational villager simulation, and active village defense.

## 2. Confirmed Core Gameplay Loops

### Loop 1 — Character Progression & World Adventuring
- **Real-Time Action RPG Combat**: Direct real-time combat (building on the prototype's movement, planted attacks, dodge dash; expanding to melee weapons, bows, magic, skills, and gear).
- **Leveling & Strength**: Combat and adventuring grant XP, levels, and skill upgrades so the player can venture deeper into dangerous outer regions.
- **Outer World Feeds the Village**: Exploring and overcoming outer-world challenges is the primary source for **recipes/blueprints**, **rare materials**, **rescuing villagers with unique traits**, and **finding unique/exotic animals for farming**.
- **Player Freedom — No Hunger or Mandatory Sleep** *(Confirmed)*: No hunger meter or forced sleep cycle—the player is free to explore, gather, build, and adventure continuously at their own pace (food heals/grants buffs rather than being a chore).
- **Inventory & Quickbar System** *(Confirmed)*:
  - **Minecraft-Style Quickbar**: Always-visible bottom hotbar (`1–9` keys, scroll wheel, or click) for instant selection of equipped tools, weapons, consumables, and buildables.
  - **Upgradeable Main Inventory**: Expandable backpack grid (`I`/`Tab`) starting with a starter capacity and locked extra rows that unlock later via backpack/gear upgrades.
- **Tool-Gated Gathering & Caves**: Gathering resources requires the appropriate tool selected on the Quickbar (no fallback swing on unbound items), and resource nodes show **2–3 diegetic pixel-art crack/fracture stages** directly on the sprite as they break instead of floating health bars:
  - **Woodcutting (Axe)**: Chops forest trees down into collectible **Timber Logs** & **Saplings**, leaving clearable stumps.
  - **Mining (Pickaxe)**: Breaks mossy/limestone **Rock Nodes** for **Highland Stone** and mines surface **Iron Ore Deposits** for **Raw Iron Ore** + stone.
  - **Enterable Caves (Planned)**: Dedicated underground cave entrances (using the separate interior scene transition system) will let the player venture underground to mine **rarer metals and deep materials**.

### Loop 2 — Living Village Upgrading & Generational Simulation
- **Rebuilding & Growth**: The player begins in a **secluded forest clearing camp** (with a starter canvas **tent**, campfire, and nearby **forest pond** surrounded by dense Highland woods) and builds/reclaims the surrounding area into a thriving, bustling city; buildings upgrade across discrete visual tiers with separate interior transitions.
- **Chill, Explorative Early-Game Pacing** *(Confirmed)*: The opening first few in-game days are intentionally **relaxed, unhurried, and discovery-driven** (no harsh timers or forced early raids). The player explores the forest clearing and nearby trails at their own pace—learning gathering, crafting, combat, and building naturally—while bigger threats (bandit/rival raids) only escalate once the settlement grows or the player ventures into riskier territory.
- **Building Construction & Upgrade System** *(Confirmed)*:
  - **Starting Upgrades**: Triggered either by interacting with a building in-world or via the **Town Task Board / Overview** (showing next-tier preview, blueprint/recipe + material requirements, and Task Board priority).
  - **Physical Hauling (`Plan → Haul → Build`)**: Queuing a build/upgrade places a construction site & Task Board job; **villagers (and the player) must physically carry required materials from storage/inventory to the site** before/during construction—making town logistics and warehouse placement meaningful.
  - **Scaling Build Time & Difficulty**: Early starter builds (e.g., Tent → Tier 1 Cottage) can be finished solo by the player, while higher-tier town/city upgrades scale steeply in time and labor so the player **cannot realistically finish them alone** and relies on Builder/Hauler villagers (while still able to pitch in).
  - **Offline During Construction**: Buildings under active scaffolding are **temporarily unusable** until finished, creating real timing strategy around raids, sickness, and production. *(Raid-damaged building repairs share the same physical haul + build flow at reduced material cost.)*
  - **Footprints**: Standard upgrades generally **keep the same exterior footprint** (growing taller/richer outside with expanded separate interiors), while **major milestone upgrades may increase footprint size** (validating/previewing required adjacent space before confirming).
- **Hybrid Grid + Handcrafted Plots**: Combines **artistically composed anchor terrain/ruined foundations** (for the starter hamlet, landmarks, and natural geography) with **free isometric grid placement** (for expanding homes, roads, farms, workshops, and defenses—blended organically by the terrain baker so player layouts stay painterly and cohesive).
- **Task Board & Priorities**: The player posts tasks and priorities on a **Town Task Board** (building, farming crops, raising animals, gathering, trade caravans) and available/qualified villagers automatically claim work. *(Direct individual NPC task assignments planned as an optional extra feature later.)*
- **Physical Trade Caravans & Ambush Risk**: On the large connected open map, villagers physically travel between the player's village and neighboring towns to trade and bring back resources; caravans **can be ambushed** and **followed/escorted by the player**.
- **Essential Specialist Roles**: The player cannot do everything alone; specialized roles are required for survival and growth.
  - *Example*: A **Village Healer** is needed to cure sicknesses and treat injuries — without a healer, villagers can die.
  - *(Open for later)*: Exact mechanics for how villagers learn or train into specialized roles.
- **Relationships, Families & Aging**:
  - Both **NPC villagers** and the **player** can develop relationships, **get married**, and **have children**.
  - Villagers grow up across **4 life stages**, each with **Male and Female** visual variants: **Baby**, **Child**, **Teenager**, and **Adult**.
  - **Lifespan (Current Scope)**: Adults **live indefinitely** (can only die from untreated sickness or combat/raids); old-age Elder stage & natural death deferred as a potential later feature.

### Loop 3 — Village Defense & Regional Diplomacy
- **External Threats**: Attacks come from **rival cities**, **bandit factions**, and **wild animals**.
- **Advance Alarms**: Raids always trigger **advance alarms/warnings** (never unfair blindside attacks; timing and risk will be tuned for balanced tension).
- **High Stakes**: Villagers can be **wounded** (needing the Healer) or **permanently killed**; buildings can be **damaged or destroyed**, and **stockpiled resources can be looted**.
- **Player-Built Fortifications & Combined Defense**: The player can construct **walls, gates, defenses, watchtowers, traps, and artillery** (e.g., ballistae/catapults). Villagers actively defend the town, and the player's direct combat strength is needed alongside them to win.
- **Dynamic City Diplomacy**: Neighboring cities start **Neutral** and dynamically shift toward **Friendly/Allied** or **Hostile/Rival** based on the player's actions (trade, aid, disputes, raids).

## 3. Confirmed Technical, Art & Multiplayer Decisions
- **World Structure**: **Large connected open world map** (chunk-streamed so your village, surrounding wilderness, bandit camps, and neighboring cities live in one continuous world — supporting physical escorted/ambushed caravans and seamless defense).
- **Engine & Tech Stack**: TypeScript + PixiJS + Vite + HTML/CSS UI overlay (see `docs/architecture.md`).
- **Perspective & Art Style**: 2D 2:1 isometric pixel art.
- **Art Direction & Pixel Spec** *(v1.1 Locked — see `docs/art-style.md` for full Art Bible)*:
  - **Anchor Style & Palette**: `E-Expanded` geometry + **`H2 Clear-Sky Highland 40`** palette (`docs/concept-art/palettes/palette_h2_clear_highland.jpg`) — crisp natural daylight, deep anchored slate shadows (`#1E2024`), daylight ivory highlights (`#F5F2E0`), pine/meadow greens, weathered stone/plaster, and rustic brick terracotta.
  - **Full-Viewport Adaptive Resolution & Grid**: Fills 100% of any monitor aspect ratio (`4:3`, `16:9`, `21:9`, `32:9+`) with exact integer pixel scaling (zero letterboxing, zero stretching); sprite/tile density anchored at `48 × 24` px 2:1 isometric tiles (`12 px`/`24 px` elevation), zoom tiers targeting `~270 px` (Close-Up default), `~360 px` (Standard), and `~540 px` (City Overview) vertical logical height, with viewport-driven off-screen chunk prefetching so tiles never pop in visibly at screen edges.
  - **Dynamic World Visuals**: Full **Day/Night cycle** (with post-multiply emissive window/lantern glows & warm ground light pools), **Weather conditions** (Clear, Overcast, Rain, Storm, Snow), and **4 Seasons** (Spring, Summer, Autumn, Winter with snow-cap overlays & frozen water).
  - **Buildings & Interiors**: **Separate interior scene transitions** (keeps exteriors compact for city growth) and **discrete visual upgrade tiers** (Ruined → Repaired → Town → Grand City).
  - **Characters & Villagers**: Adult humanoids `26–34 × 48–52` px in `64 × 64` cells (`80 × 80` action cell), **4 isometric diagonals** (SE/NE authored + mirrored), layered paper-doll customization architecture, plus **Male & Female** villager variants across **Baby, Child, Teenager, and Adult** life stages.
  - **UI Aesthetic**: Unique, charming custom pixel-art RPG UI (HTML/CSS 9-slice frames & icons, refined iteratively to taste).
  - **Agent-Owned Hybrid Art Pipeline & 5 Anti-Drift Guardrails** *(Locked — see `docs/art-style.md` §9)*: All art produced by the agent via reference-locked AI base sheets + hard `Clear-Sky Highland 40` palette quantization + pixel-level cleanup; enforces (1) zero code-drawn world art, (2) mandatory 40-color palette snapping, (3) visual reference anchoring + batch sheets, (4) mandatory 1:1 side-by-side QA gate against `palette_h2_clear_highland.jpg`, and (5) honest `TEMP` placeholders instead of off-style programmer art.
- **Multiplayer Direction** *(Architect now, implement networking after core solo loop)*:
  - **Modes**: Solo first, with optional **2–4 player co-op** (primary multiplayer style) AND support for a **shared persistent friend-group server** (larger drop-in/drop-out friend worlds).
  - **Shared Town, Personal Homes**: All players share town/city rebuilding progress and unlocks together, while each player owns their **own personal house** (plus personal character, inventory, levels, and skill upgrades).

## 4. Open Decisions (Current & Upcoming)
- **World Map Scale & Generation**: Handcrafted authored region map vs. procedurally seeded open map (and exact world dimensions, biome layout, and fast-travel/mounts options)?
- **Aging Pace**: How many in-game days/seasons should it take for a Baby → Child → Teenager → Adult so players meaningfully experience children growing up?
- **Villager Recruitment & Role Learning**: Exact mechanics for attracting new villagers (beyond rescued travelers with unique traits) and how villagers learn/train into specialist roles (apprenticeships, schools/guilds, workstation XP — deferred to design next).
- **Hybrid Grid + Plot Rules**: Exact rules for curated starter/landmark plots vs. free-grid buildable districts (e.g., road auto-blending, terrain flattening/terracing, building repair vs. rebuild after raid destruction).
- **RPG Progression**: Leveling curve, attributes/skill tree branches, weapon/magic archetypes, inventory & equipment slots, crafting/workstations, and player defeat/respawn penalty.
- **Diplomacy & Trade Mechanics**: Specific actions that shift city relations (trade volume, quests, bounties, skirmishes, tribute) and alliance benefits (reinforcements, exclusive recipes/goods).
- **Economy & City Milestones**: Currency vs. barter/stockpile, city tier milestones (Hamlet → Village → Town → Fortified City), and resource sinks.
- **Multiplayer Balance Details (Decide Later)**: Sleep/night-skip rules for larger groups, chest/house privacy toggles, shared town stockpile mechanics, and nearby-player combat scaling.
- **Target Desktop Packaging**: Tauri vs. Electron when ready for standalone desktop builds.
- **Official Game Title**: Currently using workspace name `FarmingVillage`.

## 5. Decision Log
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
| 2026-12-20 | Resolution & Asset Pipeline | Upgraded Art Bible to v1.1: **`640×360`** density (`480×270` default Close-Up zoom), **`48×24`** tiles, **`64×64`** hero (`~50px` tall) + Hybrid AI-to-Pixel PNG pipeline (`scripts/process-sprites.ps1`) | Measured directly against concept art hero crop (`1344×756 ÷ 2 ≈ 640×360`); integer-scales cleanly to 720p/1080p/1440p/4K and preserves full concept-art character & building detail. |
| 2026-12-20 | Core Gameplay Loops | Locked 3 interlocking gameplay loops: (1) Combat/Leveling & outer-world progression, (2) Living Village Upgrading (player-set tasks, building/farming/livestock, inter-town trade, vital specialist roles like Healer where sickness can kill, villager relationships/marriage/children & aging across M/F Baby, Child, Teenager, Adult), (3) Village Defense against rival cities, bandits, and wild animals (villagers + player fight together) | Role-learning mechanics deferred for later detailing. |
| 2026-12-20 | Core Systems Alignment | Locked: large connected open world map (chunk-streamed), physical escortable/ambushable trade caravans, immortal adults for now (old age later), player marriage & children, Task Board with priorities (individual NPC assignment later), hybrid Grid + curated Plots placement, advance raid alarms, lethal/destructive raid stakes + walls/defenses/artillery, dynamic Neutral→Friendly/Hostile city diplomacy, real-time combat, and outer-world exploration as source for recipes/rare mats/unique-trait rescued villagers/unique farm animals | Architectural chunk-streaming & hybrid grid+plot plan documented in `docs/architecture.md`. |
| 2026-12-20 | Rendering & Streaming | Full-viewport adaptive rendering across all aspect ratios (`4:3`, `16:9`, `21:9`, `32:9+`) using integer height-derived pixel scale + dynamic viewport-driven off-screen chunk prefetching & scenic world borders | Guarantees zero letterboxing, crisp integer pixels on every screen, and zero visible tile/chunk pop-in while moving. |
| 2026-12-20 | Art Pipeline & Guardrails | Locked Agent-Owned Hybrid Art Pipeline (reference-locked AI base + hard `Clear-Sky Highland 40` palette quantization + pixel cleanup) and 5 Anti-Drift Guardrails | Zero code-drawn world art, mandatory palette snapping, reference-anchored batch sheets, 1:1 side-by-side Concept Match QA gate, and honest placeholders over off-style art (`docs/art-style.md` §9). |
| 2026-12-20 | Starting Location & Building Upgrades | Locked Forest Clearing starting camp (tent, campfire, nearby pond, surrounding dense forest) and 3-stage `Plan → Haul → Build` upgrade system | Villagers physically haul materials to sites; build time/difficulty scales so late builds require villagers; buildings are unusable under scaffolding; footprints stay mostly constant except on major milestone upgrades. |
| 2026-12-20 | Early-Game Pacing | Chill, unhurried, explorative opening first few days (player-paced discovery, no rushed timers or forced early raids) | Threats and raids escalate naturally only after the settlement grows or the player ventures into riskier outer territory. |
| 2026-12-20 | Survival, Inventory & Tools | No hunger or mandatory sleep (free exploration); Minecraft-style Quickbar + upgradeable main Inventory; tool-gated gathering starting with a default Axe for chopping trees | First playable gameplay slice: pure-TS Inventory/Quickbar + Axe tree chopping with physical pickups. |
| 2026-12-21 | Resource Gathering & Caves | Expanded tool-gated gathering with **Pickaxe rock mining** and surface **Iron Ore deposits** (with diegetic rock fracture cracks); **enterable caves** confirmed as future underground zones for rarer metals & materials | Builds directly on the separate interior transition system (proven by Tent Interior) and the pure-TS item/pickup pipeline. |
