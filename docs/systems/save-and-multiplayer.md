# Systems Spec — Save/Load, Multiplayer & Hosting

> Part of *FarmingVillage* docs. See [game-design.md](../game-design.md) & [architecture.md](../architecture.md).

## 1. Multiplayer-Ready Architecture Strategy (Solo First, Network Later)
- **Single Authoritative Simulation (`src/sim/`)**: All world state, tiles, buildings, crops, NPCs, combat, time/weather, caves, and players live in pure TypeScript with **zero PixiJS / DOM dependencies**.
- **Two Future Hosting Modes**:
  - **2–4 Player Co-op**: Host-authoritative P2P (`WorldSim` on host, friends via WebRTC/Steam P2P).
  - **Persistent Friend-Group Server (4–16+)**: Import the exact same `src/sim/` into a headless Node.js + WebSocket server (`server/`).
- **Shared Town, Personal Homes**: Shared village/city progress and unlocks; each player owns their own house, character, inventory, level, and skills.
- **Command Boundary & Interest Filtering**: Actions flow as serializable commands (`Move`, `Interact`, `PlaceBuilding`, `Attack`, `UseItem`); `players: Record<PlayerId, PlayerState>` tracks each player's scene (`overworld | interior | cave`).

## 2. Save & Load Persistence (`src/sim/saveSchema.ts`, `src/engine/saveStorage.ts`)
- **Versioned Pure-TS JSON Schema**: `SAVE_SCHEMA_VERSION = 1` with `migrateSaveData(raw)` validation, persisted **`worldSeed` + `worldGenVersion`**, and forward-compatible `extensions?: Record<string, unknown>`.
- **Compact Delta-Based Storage**: Reconstructs the deterministic seeded base world from `(worldSeed, worldGenVersion)` and applies player-made deltas:
  - `removedPropIds`, `propOverrides` (stumps, picked bushes, cracks), `dynamicProps` (saplings/planted trees), `banditGateOpen`, `blendedBuildingIds`
  - `world.farming`, `world.storage` (incl. cave chests), `world.enemies`, `world.villagers` (incl. `claimedCaveSeams`), `world.caves` (mined veins, monster states, `seamClaimed`), `world.droppedPacks`, `world.mapDiscovery`
  - `players: Record<PlayerId, PlayerSaveState>` (coordinates, facing, `scene`, `interiorBuildingId`, `caveId`, HP/XP/level/SP, inventory)
- **Storage Adapter & UX**: Browser `localStorage` managing `autosave` + 3 manual slots (`slot-1`..`slot-3`), **JSON Export / Import**, auto-resume of most recent save on refresh (`New World` seed picker in `Menu [Esc]`), **`F5` Quick Save / `F9` Quick Load**, `60s` periodic auto-save, and milestone auto-saves (building completion, plan placement, scene transitions).

## 3. Cloud Hosting & Deployment
- **Cloudflare Workers Static Assets** via official `cf` CLI (`cloudflare.config.ts`, `npm run deploy` -> `https://farmingvillage.trovinger.us`).
- Serves `dist/` globally over HTTPS with custom-domain TLS and a clean upgrade path to Workers/Durable Objects when multiplayer launches.
- **Desktop Packaging (Future)**: Tauri or Electron (TBD).
