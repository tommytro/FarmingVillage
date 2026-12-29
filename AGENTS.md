# FarmingVillage — Project Rules & Index

## Overview
2D isometric pixel-art village-to-city RPG (`TypeScript + PixiJS v8 + Vite + HTML/CSS UI`, solo-first on pure-TS multiplayer-ready `src/sim/`, deployed at `https://farmingvillage.trovinger.us`).
- **Art Bible v1.1 (Locked)**: `E-Expanded` + `Clear-Sky Highland 40`, adaptive integer scaling (`4:3`–`32:9+`), `48×24` tiles, `26–34×48–52` px chars in `64×64` cells, 1:1 human-scale structures, Day/Night + Weather + 4 Seasons, separate interior & cave transitions.

## Documentation Index (Read Only What You Need)
- [docs/game-design.md](docs/game-design.md) — Vision, 3 loops, open decisions, decision log.
- [docs/architecture.md](docs/architecture.md) — Stack, rendering rules, module map.
- [docs/art-style.md](docs/art-style.md) — Locked Art Bible v1.1 & §9 Anti-Drift Guardrails.
- `docs/systems/`: [worldgen-and-caves.md](docs/systems/worldgen-and-caves.md) · [village-and-building.md](docs/systems/village-and-building.md) · [combat-and-progression.md](docs/systems/combat-and-progression.md) · [save-and-multiplayer.md](docs/systems/save-and-multiplayer.md)
- [.agents/skills/farming-village-design/SKILL.md](.agents/skills/farming-village-design/SKILL.md) — Continuity & verification skill.

## Workflow Rules
1. **Persist Decisions**: Record finalized choices in the matching `docs/systems/*.md` (and summarize in `docs/game-design.md` / `SKILL.md`), keeping confirmed vs. open separated.
2. **5 Art Anti-Drift Guardrails (`docs/art-style.md` §9)**: Zero code-drawn world art; hard `Clear-Sky Highland 40` quantization; reference-anchor generations to `docs/concept-art/palettes/palette_h2_clear_highland.jpg`; pass a 1:1 QA sheet before integrating; use honest `TEMP` placeholders when blocked.
3. **Procedural World-Gen First**: Never hardcode static world coordinates. Register new world features as pure-TS rules/templates in `src/sim/worldgen/` (and `src/sim/caveGen.ts` for caves) and emit dynamic World Map POIs.
4. **Milestone-Batched Live Verification (`F3` + Screenshots)**: Iterate quickly with `npm run build` + offline seed/invariant audits. Run **one consolidated live browser pass** (`F3` Hitbox Overlay ON, checking walls/corners/doorways/exits, with 1+ screenshots copied into the root artifacts dir and shown to the user) **per completed feature milestone** or when explicitly requested—not on every micro-tweak.
5. **Ask Before Inventing Feature Content & Mechanics**: Before adding or implementing any new feature (e.g., biomes, crops, buildings, enemies, items, names, or stat modifiers/bonuses/penalties), **ask clarifying questions first** to confirm exactly what the user wants included and what fits the game. Never silently invent unasked content types or gameplay stat modifiers.
