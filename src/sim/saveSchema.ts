import type { FacingDir } from '../art/playerSprites';
import type { Season } from '../engine/palette';
import type { BuildingInstance } from './buildings';
import type { ItemStack } from './inventory';
import type { ItemId } from './items';
import type { DiplomacySaveState } from './diplomacy';
import type { ExplorationSaveState } from './exploration';
import type { FestivalSaveState } from './festivals';
import type { FishingSaveState } from './fishing';
import type { LivestockSaveState } from './livestock';
import type { VillagersSaveState } from './villagers';
import type { RaidSaveState } from './raids';
import type { WorldGenTuning, WorldSizePreset } from './worldgen/types';

/**
 * Pure TypeScript Versioned Save-File Schema & Migration Pipeline (`src/sim/`).
 * Zero PixiJS / DOM dependencies so browser localStorage, desktop files, 2-4 co-op hosts,
 * and future persistent Node.js friend servers all serialize & migrate the exact same format!
 */

export const SAVE_SCHEMA_VERSION = 1;

export type SaveSlotId = 'autosave' | 'slot-1' | 'slot-2' | 'slot-3';
export type SaveWeatherKind = 'clear' | 'overcast' | 'rain' | 'snow';

export interface SaveMetadata {
  slotId: SaveSlotId;
  name: string;
  savedAtIso: string;
  season: Season;
  timeLabel: string;
  locationLabel: string;
  buildingCount: number;
  playTimeSec: number;
  version: number;
  /** Shareable deterministic world seed used to generate this world */
  worldSeed?: string;
}

export interface EnvironmentSaveState {
  season: Season;
  timeHours: number;
  autoCycle: boolean;
  weather: SaveWeatherKind;
}

export interface PropOverrideSaveState {
  id: string;
  kind: string;
  hp: number;
  maxHp: number;
  /** Stored when a prop shifts anchor/socket (e.g. felled tree -> aligned stump) */
  tx?: number;
  ty?: number;
  berryRegrowTimer: number;
  growthTimer: number;
}

export interface DynamicPropSaveState {
  id: string;
  kind: string;
  tx: number;
  ty: number;
  hp: number;
  maxHp: number;
  berryRegrowTimer: number;
  growthTimer: number;
}

export interface FarmPlotSaveState {
  tileTx: number;
  tileTy: number;
  wateredTimer: number;
  cropId: string | null;
  growthProgress: number;
}

export interface FarmingSaveState {
  plots: FarmPlotSaveState[];
  waterCharges: number;
}

export interface StorageChestSaveState {
  id: string;
  label: string;
  scene: 'overworld' | 'interior' | 'cave';
  tx: number;
  ty: number;
  slots: Array<ItemStack | null>;
}

export interface StorageSaveState {
  chests: StorageChestSaveState[];
  nextChestCounter: number;
}

export interface DroppedPackSaveState {
  id: string;
  tx: number;
  ty: number;
  items: ItemStack[];
}

export interface EnemySaveState {
  id: string;
  kind: string;
  tx: number;
  ty: number;
  hp: number;
  dead: boolean;
  respawnTimer: number;
  isRaider?: boolean;
  stolenLoot?: ItemStack[];
}

export interface MapDiscoverySaveState {
  revealedRle: string;
  discoveredPoiIds: string[];
  customPins: Array<{ id: string; tx: number; ty: number; label: string }>;
  nextPinCounter: number;
}

export interface CaveSaveState {
  minedNodeIds: string[];
  enemies: EnemySaveState[];
  /** True once the player claims this cave's Permanent Infinite Ore Seam for villagers */
  seamClaimed?: boolean;
}

export interface WorldSaveState {
  /** Base map props permanently cleared (trees/stumps/rocks/ore/logs/bushes/mushrooms/ferns) */
  removedPropIds: string[];
  /** Base map props whose state mutated (felled->stump, picked berry bush, damaged cracks) */
  propOverrides: PropOverrideSaveState[];
  /** Player-created dynamic world props (planted saplings -> young trees -> mature trees) */
  dynamicProps: DynamicPropSaveState[];
  nextSaplingId: number;
  /** Completed permanent buildings whose dirt/cobble doorstep pads are blended into terrain */
  blendedBuildingIds: string[];
  /** Tilled farmland plots, soil moisture timers, crop growth stages & watering can charges */
  farming?: FarmingSaveState;
  /** Independent 18-slot Wooden Storage Chests (placed overworld chests & interior chests) */
  storage?: StorageSaveState;
  /** Persistent Dropped Travel Packs left behind on defeat for corpse-run recovery */
  droppedPacks?: DroppedPackSaveState[];
  /** Wild animal & Bandit Scout HP/positions/respawn timers */
  enemies?: EnemySaveState[];
  /** Fog-of-war exploration mask, discovered POIs & player custom Waypoint Pins */
  mapDiscovery?: MapDiscoverySaveState;
  /** Recruited/visiting/captive villagers & Town Task Board priority settings */
  villagers?: VillagersSaveState;
  /** Village Defense raid alarm/wave state & fallen villager memorial */
  raids?: RaidSaveState;
  /** Neighboring cities diplomatic standing, cooldowns & active trade caravans */
  diplomacy?: DiplomacySaveState;
  /** Farm animals, livestock shelters, pack donkeys, riding horses & saddlebag links */
  livestock?: LivestockSaveState;
  /** Fishing ripple spots stats, launched Rowboats & boarded boat ID */
  fishing?: FishingSaveState;
  /** Recipe shrines, attuned fast-travel Waystones & active Beehive states */
  exploration?: ExplorationSaveState;
  /** Active seasonal festival state (merchant stock, bounties, celebration) */
  festivals?: FestivalSaveState;
  /** World map size preset (`standard` 180×180 | `large` 240×240 | `huge` 300×300) */
  worldSizePreset?: WorldSizePreset;
  /** World-gen tuning sliders chosen when creating this world */
  worldGenTuning?: WorldGenTuning;
  /** Whether the primary Bandit Fortress gate is swung open (legacy boolean) */
  banditGateOpen?: boolean;
  /** IDs of all swung-open Fortress Gates (supports multiple Timber & Stone Fortresses) */
  openGateIds?: string[];
  /** Per-cave persistent state (mined rare ore veins + cave monster HP/respawns) */
  caves?: Record<string, CaveSaveState>;
  /** Map grid width for forward-compatible world-expansion migration (56 -> 120 -> 180) */
  mapWidth?: number;
  /** Deterministic shareable seed & generator version for procedural world reconstruction */
  worldSeed?: string;
  worldGenVersion?: number;
}

export interface BuildingsSaveState {
  instances: BuildingInstance[];
  nextPlanCounter: number;
}

export interface InventorySaveState {
  slots: Array<ItemStack | null>;
  selectedQuickbarIndex: number;
  unlockedBackpackRows: number;
}

export interface PlayerSaveState {
  id: string;
  tx: number;
  ty: number;
  facing: FacingDir;
  scene: 'overworld' | 'interior' | 'cave';
  /** Present when saved inside a building interior so reload wires the exact return doorway */
  interiorBuildingId?: string;
  /** Present when saved inside a procedural cave so reload places the player right back underground */
  caveId?: string;
  hp?: number;
  maxHp?: number;
  level?: number;
  xp?: number;
  skillPoints?: number;
  bonusAttackPower?: number;
  skillRanks?: Record<string, number>;
  equippedArmor?: ItemId | null;
  coins?: number;
  inventory: InventorySaveState;
  ownedHouseId?: string;
}

export interface PickupSaveState {
  itemId: ItemId;
  count: number;
  tx: number;
  ty: number;
}

export interface SaveGameData {
  version: number;
  meta: SaveMetadata;
  environment: EnvironmentSaveState;
  world: WorldSaveState;
  buildings: BuildingsSaveState;
  /** Multiplayer-native map keyed by player ID (`'local-player'` in solo play) */
  players: Record<string, PlayerSaveState>;
  pickups: PickupSaveState[];
  /** Extensible forward-compatible hooks for upcoming systems (villagers, tasks, crops, diplomacy) */
  extensions?: Record<string, unknown>;
}

const VALID_SEASONS = new Set<Season>(['spring', 'summer', 'autumn', 'winter']);
const VALID_WEATHERS = new Set<SaveWeatherKind>(['clear', 'overcast', 'rain', 'snow']);
const VALID_FACINGS = new Set<FacingDir>(['SE', 'SW', 'NE', 'NW']);
const VALID_SLOTS = new Set<SaveSlotId>(['autosave', 'slot-1', 'slot-2', 'slot-3']);

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

/**
 * Validates and migrates any loaded/imported save payload into the latest `SaveGameData` schema.
 * Returns `null` if the payload is malformed or unrecognizable.
 */
export function migrateSaveData(raw: unknown): SaveGameData | null {
  if (!isRecord(raw)) return null;
  const version = typeof raw.version === 'number' ? raw.version : 0;
  if (version < 1 || version > SAVE_SCHEMA_VERSION) return null;

  if (
    !isRecord(raw.meta) ||
    !isRecord(raw.environment) ||
    !isRecord(raw.world) ||
    !isRecord(raw.buildings) ||
    !isRecord(raw.players)
  ) {
    return null;
  }

  const slotId = VALID_SLOTS.has(raw.meta.slotId as SaveSlotId)
    ? (raw.meta.slotId as SaveSlotId)
    : 'slot-1';
  const season = VALID_SEASONS.has(raw.environment.season as Season)
    ? (raw.environment.season as Season)
    : 'summer';
  const weather = VALID_WEATHERS.has(raw.environment.weather as SaveWeatherKind)
    ? (raw.environment.weather as SaveWeatherKind)
    : 'clear';

  const timeHours =
    typeof raw.environment.timeHours === 'number' && Number.isFinite(raw.environment.timeHours)
      ? ((raw.environment.timeHours % 24) + 24) % 24
      : 12.5;

  // Validate players dictionary (must contain at least 1 valid player)
  const players: Record<string, PlayerSaveState> = {};
  for (const [pid, pRaw] of Object.entries(raw.players)) {
    if (!isRecord(pRaw) || !isRecord(pRaw.inventory)) continue;
    const facing = VALID_FACINGS.has(pRaw.facing as FacingDir) ? (pRaw.facing as FacingDir) : 'SE';
    const slotsRaw = Array.isArray(pRaw.inventory.slots) ? pRaw.inventory.slots : [];
    const slots: Array<ItemStack | null> = slotsRaw.map((entry) => {
      if (isRecord(entry) && typeof entry.itemId === 'string' && typeof entry.count === 'number' && entry.count > 0) {
        return { itemId: entry.itemId as ItemId, count: Math.floor(entry.count) };
      }
      return null;
    });
    players[pid] = {
      id: typeof pRaw.id === 'string' ? pRaw.id : pid,
      tx: typeof pRaw.tx === 'number' && Number.isFinite(pRaw.tx) ? pRaw.tx : 89.2,
      ty: typeof pRaw.ty === 'number' && Number.isFinite(pRaw.ty) ? pRaw.ty : 90.2,
      facing,
      scene: pRaw.scene === 'interior' ? 'interior' : 'overworld',
      interiorBuildingId: typeof pRaw.interiorBuildingId === 'string' ? pRaw.interiorBuildingId : undefined,
      hp: typeof pRaw.hp === 'number' && Number.isFinite(pRaw.hp) ? Math.max(1, Math.round(pRaw.hp)) : undefined,
      maxHp:
        typeof pRaw.maxHp === 'number' && Number.isFinite(pRaw.maxHp) ? Math.max(10, Math.round(pRaw.maxHp)) : undefined,
      level: typeof pRaw.level === 'number' && Number.isFinite(pRaw.level) ? Math.max(1, Math.floor(pRaw.level)) : undefined,
      xp: typeof pRaw.xp === 'number' && Number.isFinite(pRaw.xp) ? Math.max(0, Math.floor(pRaw.xp)) : undefined,
      skillPoints:
        typeof pRaw.skillPoints === 'number' && Number.isFinite(pRaw.skillPoints)
          ? Math.max(0, Math.floor(pRaw.skillPoints))
          : undefined,
      bonusAttackPower:
        typeof pRaw.bonusAttackPower === 'number' && Number.isFinite(pRaw.bonusAttackPower)
          ? Math.max(0, Math.floor(pRaw.bonusAttackPower))
          : undefined,
      skillRanks: isRecord(pRaw.skillRanks)
        ? Object.fromEntries(
            Object.entries(pRaw.skillRanks).filter(
              (entry): entry is [string, number] =>
                typeof entry[1] === 'number' && Number.isFinite(entry[1]) && entry[1] > 0,
            ),
          )
        : undefined,
      equippedArmor: typeof pRaw.equippedArmor === 'string' ? (pRaw.equippedArmor as ItemId) : null,
      ownedHouseId: typeof pRaw.ownedHouseId === 'string' ? pRaw.ownedHouseId : undefined,
      inventory: {
        slots,
        selectedQuickbarIndex:
          typeof pRaw.inventory.selectedQuickbarIndex === 'number'
            ? Math.max(0, Math.min(8, Math.floor(pRaw.inventory.selectedQuickbarIndex)))
            : 0,
        unlockedBackpackRows:
          typeof pRaw.inventory.unlockedBackpackRows === 'number'
            ? Math.max(1, Math.min(4, Math.floor(pRaw.inventory.unlockedBackpackRows)))
            : 2,
      },
    };
  }
  if (Object.keys(players).length === 0) return null;

  const instances = Array.isArray(raw.buildings.instances)
    ? (raw.buildings.instances.filter((b) => isRecord(b) && typeof b.id === 'string' && typeof b.defId === 'string') as unknown as BuildingInstance[])
    : [];

  const pickups: PickupSaveState[] = Array.isArray(raw.pickups)
    ? raw.pickups
        .filter(
          (p): p is Record<string, unknown> =>
            isRecord(p) &&
            typeof p.itemId === 'string' &&
            typeof p.count === 'number' &&
            p.count > 0 &&
            typeof p.tx === 'number' &&
            typeof p.ty === 'number',
        )
        .map((p) => ({
          itemId: p.itemId as ItemId,
          count: Math.floor(p.count as number),
          tx: p.tx as number,
          ty: p.ty as number,
        }))
    : [];

  const removedPropIds = Array.isArray(raw.world.removedPropIds)
    ? raw.world.removedPropIds.filter((id): id is string => typeof id === 'string')
    : [];

  const propOverrides: PropOverrideSaveState[] = Array.isArray(raw.world.propOverrides)
    ? raw.world.propOverrides
        .filter((o): o is Record<string, unknown> => isRecord(o) && typeof o.id === 'string' && typeof o.kind === 'string')
        .map((o) => ({
          id: o.id as string,
          kind: o.kind as string,
          hp: typeof o.hp === 'number' ? o.hp : 0,
          maxHp: typeof o.maxHp === 'number' ? o.maxHp : 0,
          tx: typeof o.tx === 'number' ? o.tx : undefined,
          ty: typeof o.ty === 'number' ? o.ty : undefined,
          berryRegrowTimer: typeof o.berryRegrowTimer === 'number' ? o.berryRegrowTimer : 0,
          growthTimer: typeof o.growthTimer === 'number' ? o.growthTimer : 0,
        }))
    : [];

  const dynamicProps: DynamicPropSaveState[] = Array.isArray(raw.world.dynamicProps)
    ? raw.world.dynamicProps
        .filter(
          (d): d is Record<string, unknown> =>
            isRecord(d) &&
            typeof d.id === 'string' &&
            typeof d.kind === 'string' &&
            typeof d.tx === 'number' &&
            typeof d.ty === 'number',
        )
        .map((d) => ({
          id: d.id as string,
          kind: d.kind as string,
          tx: d.tx as number,
          ty: d.ty as number,
          hp: typeof d.hp === 'number' ? d.hp : 1,
          maxHp: typeof d.maxHp === 'number' ? d.maxHp : 1,
          berryRegrowTimer: typeof d.berryRegrowTimer === 'number' ? d.berryRegrowTimer : 0,
          growthTimer: typeof d.growthTimer === 'number' ? d.growthTimer : 0,
        }))
    : [];

  const blendedBuildingIds = Array.isArray(raw.world.blendedBuildingIds)
    ? raw.world.blendedBuildingIds.filter((id): id is string => typeof id === 'string')
    : [];

  let farming: FarmingSaveState | undefined;
  if (isRecord(raw.world.farming)) {
    const plotsRaw = Array.isArray(raw.world.farming.plots) ? raw.world.farming.plots : [];
    const plots: FarmPlotSaveState[] = plotsRaw
      .filter(
        (p): p is Record<string, unknown> =>
          isRecord(p) && typeof p.tileTx === 'number' && typeof p.tileTy === 'number',
      )
      .map((p) => ({
        tileTx: Math.floor(p.tileTx as number),
        tileTy: Math.floor(p.tileTy as number),
        wateredTimer: typeof p.wateredTimer === 'number' ? Math.max(0, p.wateredTimer) : 0,
        cropId: typeof p.cropId === 'string' ? p.cropId : null,
        growthProgress: typeof p.growthProgress === 'number' ? Math.max(0, Math.min(1, p.growthProgress)) : 0,
      }));
    farming = {
      plots,
      waterCharges:
        typeof raw.world.farming.waterCharges === 'number' ? Math.max(0, Math.floor(raw.world.farming.waterCharges)) : 12,
    };
  }

  let storage: StorageSaveState | undefined;
  if (isRecord(raw.world.storage)) {
    const chestsRaw = Array.isArray(raw.world.storage.chests) ? raw.world.storage.chests : [];
    const chests: StorageChestSaveState[] = chestsRaw
      .filter(
        (c): c is Record<string, unknown> =>
          isRecord(c) && typeof c.id === 'string' && typeof c.tx === 'number' && typeof c.ty === 'number',
      )
      .map((c) => {
        const slotsRaw = Array.isArray(c.slots) ? c.slots : [];
        const slots: Array<ItemStack | null> = slotsRaw.map((entry) => {
          if (isRecord(entry) && typeof entry.itemId === 'string' && typeof entry.count === 'number' && entry.count > 0) {
            return { itemId: entry.itemId as ItemId, count: Math.floor(entry.count) };
          }
          return null;
        });
        return {
          id: c.id as string,
          label: typeof c.label === 'string' ? c.label : 'Wooden Chest',
          scene: c.scene === 'interior' ? 'interior' : 'overworld',
          tx: c.tx as number,
          ty: c.ty as number,
          slots,
        };
      });
    storage = {
      chests,
      nextChestCounter:
        typeof raw.world.storage.nextChestCounter === 'number'
          ? Math.max(1, Math.floor(raw.world.storage.nextChestCounter))
          : 1,
    };
  }

  const droppedPacks: DroppedPackSaveState[] = Array.isArray(raw.world.droppedPacks)
    ? raw.world.droppedPacks
        .filter(
          (dp): dp is Record<string, unknown> =>
            isRecord(dp) && typeof dp.id === 'string' && typeof dp.tx === 'number' && typeof dp.ty === 'number',
        )
        .map((dp) => ({
          id: dp.id as string,
          tx: dp.tx as number,
          ty: dp.ty as number,
          items: (Array.isArray(dp.items) ? dp.items : [])
            .filter(
              (s): s is Record<string, unknown> =>
                isRecord(s) && typeof s.itemId === 'string' && typeof s.count === 'number' && s.count > 0,
            )
            .map((s) => ({ itemId: s.itemId as ItemId, count: Math.floor(s.count as number) })),
        }))
        .filter((dp) => dp.items.length > 0)
    : [];

  const enemies: EnemySaveState[] = Array.isArray(raw.world.enemies)
    ? raw.world.enemies
        .filter(
          (e): e is Record<string, unknown> =>
            isRecord(e) && typeof e.id === 'string' && typeof e.kind === 'string' && typeof e.tx === 'number' && typeof e.ty === 'number',
        )
        .map((e) => ({
          id: e.id as string,
          kind: e.kind as string,
          tx: e.tx as number,
          ty: e.ty as number,
          hp: typeof e.hp === 'number' ? Math.max(0, Math.round(e.hp)) : 20,
          dead: Boolean(e.dead),
          respawnTimer: typeof e.respawnTimer === 'number' ? Math.max(0, e.respawnTimer) : 0,
          isRaider: e.isRaider ? true : undefined,
          stolenLoot: Array.isArray(e.stolenLoot)
            ? e.stolenLoot
                .filter(
                  (s): s is Record<string, unknown> =>
                    isRecord(s) && typeof s.itemId === 'string' && typeof s.count === 'number' && s.count > 0,
                )
                .map((s) => ({ itemId: s.itemId as ItemId, count: Math.floor(s.count as number) }))
            : undefined,
        }))
    : [];

  let mapDiscovery: MapDiscoverySaveState | undefined;
  if (isRecord(raw.world.mapDiscovery)) {
    const md = raw.world.mapDiscovery;
    const discoveredPoiIds = Array.isArray(md.discoveredPoiIds)
      ? md.discoveredPoiIds.filter((id): id is string => typeof id === 'string')
      : [];
    const customPins = Array.isArray(md.customPins)
      ? md.customPins
          .filter(
            (p): p is Record<string, unknown> =>
              isRecord(p) && typeof p.id === 'string' && typeof p.tx === 'number' && typeof p.ty === 'number',
          )
          .map((p) => ({
            id: p.id as string,
            tx: p.tx as number,
            ty: p.ty as number,
            label: typeof p.label === 'string' ? p.label : 'Waypoint',
          }))
      : [];
    mapDiscovery = {
      revealedRle: typeof md.revealedRle === 'string' ? md.revealedRle : '',
      discoveredPoiIds,
      customPins,
      nextPinCounter:
        typeof md.nextPinCounter === 'number' ? Math.max(1, Math.floor(md.nextPinCounter)) : customPins.length + 1,
    };
  }

  return {
    version: SAVE_SCHEMA_VERSION,
    meta: {
      slotId,
      name: typeof raw.meta.name === 'string' ? raw.meta.name : slotId === 'autosave' ? 'Auto-Save' : 'World Save',
      savedAtIso: typeof raw.meta.savedAtIso === 'string' ? raw.meta.savedAtIso : new Date().toISOString(),
      season,
      timeLabel: typeof raw.meta.timeLabel === 'string' ? raw.meta.timeLabel : '12:30',
      locationLabel: typeof raw.meta.locationLabel === 'string' ? raw.meta.locationLabel : 'Forest Camp',
      buildingCount: typeof raw.meta.buildingCount === 'number' ? raw.meta.buildingCount : instances.length,
      playTimeSec: typeof raw.meta.playTimeSec === 'number' ? raw.meta.playTimeSec : 0,
      version: SAVE_SCHEMA_VERSION,
      worldSeed: typeof raw.meta.worldSeed === 'string' ? raw.meta.worldSeed : undefined,
    },
    environment: {
      season,
      timeHours,
      autoCycle: Boolean(raw.environment.autoCycle),
      weather,
    },
    world: {
      removedPropIds,
      propOverrides,
      dynamicProps,
      nextSaplingId: typeof raw.world.nextSaplingId === 'number' ? Math.max(1, Math.floor(raw.world.nextSaplingId)) : 1,
      blendedBuildingIds,
      farming,
      storage,
      droppedPacks,
      enemies,
      mapDiscovery,
      villagers: isRecord(raw.world.villagers) ? (raw.world.villagers as unknown as VillagersSaveState) : undefined,
      raids: isRecord(raw.world.raids) ? (raw.world.raids as unknown as RaidSaveState) : undefined,
      diplomacy: isRecord(raw.world.diplomacy) ? (raw.world.diplomacy as unknown as DiplomacySaveState) : undefined,
      livestock: isRecord(raw.world.livestock) ? (raw.world.livestock as unknown as LivestockSaveState) : undefined,
      fishing: isRecord(raw.world.fishing) ? (raw.world.fishing as unknown as FishingSaveState) : undefined,
      exploration: isRecord(raw.world.exploration) ? (raw.world.exploration as unknown as ExplorationSaveState) : undefined,
      worldSizePreset:
        raw.world.worldSizePreset === 'large' || raw.world.worldSizePreset === 'huge' || raw.world.worldSizePreset === 'standard'
          ? raw.world.worldSizePreset
          : undefined,
      banditGateOpen: Boolean(raw.world.banditGateOpen),
      openGateIds: Array.isArray(raw.world.openGateIds)
        ? raw.world.openGateIds.filter((id): id is string => typeof id === 'string')
        : undefined,
      mapWidth: typeof raw.world.mapWidth === 'number' ? raw.world.mapWidth : 56,
      worldSeed: typeof raw.world.worldSeed === 'string' ? raw.world.worldSeed : undefined,
      worldGenVersion:
        typeof raw.world.worldGenVersion === 'number' && Number.isFinite(raw.world.worldGenVersion)
          ? Math.floor(raw.world.worldGenVersion)
          : undefined,
    },
    buildings: {
      instances,
      nextPlanCounter:
        typeof raw.buildings.nextPlanCounter === 'number' ? Math.max(1, Math.floor(raw.buildings.nextPlanCounter)) : 1,
    },
    players,
    pickups,
    extensions: isRecord(raw.extensions) ? raw.extensions : undefined,
  };
}
