import type { CaveEntranceSpec } from '../caveGen';
import type { EnemyKind } from '../enemies';
import type { ItemId } from '../items';
import type { WorldPoiDef } from '../worldMapState';
import type { SeededRng } from './math';

export const WORLD_GEN_VERSION = 9;
export type WorldSizePreset = 'standard' | 'large' | 'huge';
export type WorldGenDensity = 'low' | 'normal' | 'high';

export interface WorldGenTuning {
  readonly caveDensity: WorldGenDensity;
  readonly banditDensity: WorldGenDensity;
  readonly waterAbundance: WorldGenDensity;
  readonly wildlifeAbundance: WorldGenDensity;
}

export const DEFAULT_WORLD_GEN_TUNING: WorldGenTuning = {
  caveDensity: 'normal',
  banditDensity: 'normal',
  waterAbundance: 'normal',
  wildlifeAbundance: 'normal',
};

export function normalizeWorldGenTuning(raw?: Partial<WorldGenTuning>): WorldGenTuning {
  const norm = (v: unknown): WorldGenDensity =>
    v === 'low' || v === 'normal' || v === 'high' ? v : 'normal';
  return {
    caveDensity: norm(raw?.caveDensity),
    banditDensity: norm(raw?.banditDensity),
    waterAbundance: norm(raw?.waterAbundance),
    wildlifeAbundance: norm(raw?.wildlifeAbundance),
  };
}

export interface WorldSizePresetConfig {
  readonly id: WorldSizePreset;
  readonly label: string;
  readonly width: number;
  readonly height: number;
  readonly halfSpanX: number;
  readonly halfSpanY: number;
  readonly maxRxScr: number;
  readonly maxRyScr: number;
  readonly scaleMult: number;
  readonly terraceCount: number;
  readonly waystoneCount: number;
  readonly orchardCount: number;
}

export const WORLD_SIZE_PRESETS: Record<WorldSizePreset, WorldSizePresetConfig> = {
  standard: {
    id: 'standard',
    label: 'Standard (180×180)',
    width: 180,
    height: 180,
    halfSpanX: 2800,
    halfSpanY: 1600,
    maxRxScr: 1900,
    maxRyScr: 970,
    scaleMult: 1.0,
    terraceCount: 3,
    waystoneCount: 3,
    orchardCount: 2,
  },
  large: {
    id: 'large',
    label: 'Large (240×240)',
    width: 240,
    height: 240,
    halfSpanX: 3600,
    halfSpanY: 2080,
    maxRxScr: 2550,
    maxRyScr: 1320,
    scaleMult: 1.34,
    terraceCount: 5,
    waystoneCount: 4,
    orchardCount: 3,
  },
  huge: {
    id: 'huge',
    label: 'Huge (300×300)',
    width: 300,
    height: 300,
    halfSpanX: 4400,
    halfSpanY: 2560,
    maxRxScr: 3200,
    maxRyScr: 1660,
    scaleMult: 1.68,
    terraceCount: 7,
    waystoneCount: 5,
    orchardCount: 4,
  },
};

export const DEFAULT_WORLD_WIDTH = 180;
export const DEFAULT_WORLD_HEIGHT = 180;
export const DEFAULT_WORLD_CENTER_TX = 90;
export const DEFAULT_WORLD_CENTER_TY = 90;

export type BiomeId = 'highland_meadow' | 'ancient_woods' | 'moorland_fen' | 'alpine_peaks';

export interface ElevationTerraceSpec {
  readonly id: string;
  readonly name: string;
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
  /** `0.5` = 12px half-step terrace, `1.0` = 24px full stone-cliff terrace */
  readonly elevation: 0.5 | 1.0;
  readonly rampSide: 'se' | 'sw';
  /** Walkable ramp opening along the edge perpendicular to the cliff (`tx` for `se`, `ty` for `sw`) */
  readonly rampStart: number;
  readonly rampEnd: number;
  readonly biome: BiomeId;
}

export type LostRecipeId =
  | 'frostroot_elixir'
  | 'honey_glazed_feast'
  | 'waystone_crystal_charm'
  | 'runic_highland_blade';

export interface RecipeShrineSpec {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly tx: number;
  readonly ty: number;
  readonly recipeId: LostRecipeId;
  readonly biome: BiomeId;
  readonly terraceId?: string;
}

export interface WildWaystoneSpec {
  readonly id: string;
  readonly name: string;
  readonly tx: number;
  readonly ty: number;
  readonly biome: BiomeId;
  readonly terraceId?: string;
}

export interface TilePoint {
  readonly tx: number;
  readonly ty: number;
}

export interface WaterLobe {
  readonly tx: number;
  readonly ty: number;
  readonly rx: number;
  readonly ry: number;
  readonly cosR: number;
  readonly sinR: number;
}

export type OceanSide = 'south' | 'east' | 'west';

export interface OceanCoastSpec {
  readonly side: OceanSide;
  /** Baseline screen offset from map center where surf line sits (`+` south/east, `-` west) */
  readonly baseOffsetPx: number;
  readonly waveAmp1: number;
  readonly waveFreq1: number;
  readonly wavePhase1: number;
  readonly waveAmp2: number;
  readonly waveFreq2: number;
  readonly wavePhase2: number;
  /** Safe dry beach tile directly accessible from our starting village via dirt trail */
  readonly villageCoveTx: number;
  readonly villageCoveTy: number;
  /** Active map center tiles so `sampleProceduralWaterAt` scales properly on Large/Huge maps */
  readonly worldCenterTx?: number;
  readonly worldCenterTy?: number;
}

export interface WaterBodySpec {
  readonly id: string;
  readonly name: string;
  readonly kind: 'pond' | 'lake' | 'ocean';
  readonly centerTx: number;
  readonly centerTy: number;
  readonly lobes: readonly WaterLobe[];
  /** Width of shallow wet-pebble shore ring around the water basin (in metaball field units) */
  readonly shoreThreshold: number;
  readonly waterThreshold: number;
  /** Conservative outer bounding radius in tiles for fast broadphase & placement exclusion */
  readonly boundRadius: number;
  /** Present only when `kind === 'ocean'` */
  readonly ocean?: OceanCoastSpec;
}

export interface WallColliderRect {
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
  /** Present on interactive Fortress Gate colliders (solid when closed, open when swung open) */
  readonly gateId?: string;
}

export interface FortressGateSpec {
  readonly id: string;
  readonly propId: string;
  readonly label: string;
  readonly style: 'timber' | 'stone';
  readonly tx: number;
  readonly ty: number;
}

export interface FortressOutlineSpec {
  readonly id: string;
  readonly style: 'timber' | 'stone';
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
}

export interface WorldRoadSegment {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly halfWidth: number;
}

export interface ClearingPadSpec {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly stoneCore: boolean;
}

export interface RectPadSpec {
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
  readonly stoneMinTx?: number;
  readonly stoneMaxTx?: number;
  readonly stoneMinTy?: number;
  readonly stoneMaxTy?: number;
  readonly fullStoneCourtyard?: boolean;
  readonly gateApproachTiles?: ReadonlyArray<{ readonly tx: number; readonly ty: number }>;
}

export interface MeadowGladeSpec {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export type WorldPropKind =
  | 'campTent'
  | 'largeTent'
  | 'constructionScaffolding'
  | 'smallHouse'
  | 'campfire'
  | 'campBench'
  | 'campSupplies'
  | 'storageChest'
  | 'workbench'
  | 'townTaskBoard'
  | 'captivePost'
  | 'palisadeWall'
  | 'banditGateClosed'
  | 'banditGateOpen'
  | 'stoneFortWall'
  | 'stoneGateClosed'
  | 'stoneGateOpen'
  | 'marketChest'
  | 'tradeCart'
  | 'lakeDock'
  | 'banditTreasureChest'
  | 'caveEntranceMossy'
  | 'caveEntranceCrag'
  | 'mountainCragMossy'
  | 'mountainCragSlate'
  | 'pondCattails'
  | 'pondLilyPads'
  | 'boulderCluster'
  | 'ironOreNode'
  | 'fallenLog'
  | 'treeStump'
  | 'forestOak'
  | 'forestWoodland'
  | 'forestPine'
  | 'cypressTree'
  | 'berryBush'
  | 'berryBushEmpty'
  | 'plantedSapling'
  | 'youngTree'
  | 'fernFlowers'
  | 'mushrooms'
  | 'ancientShrine'
  | 'waystoneDormant'
  | 'waystoneActive'
  | 'beehive'
  | 'terraceRampSE'
  | 'terraceRampSW'
  | 'appleTree'
  | 'appleTreeEmpty'
  | 'pearTree'
  | 'pearTreeEmpty';

export interface BlueprintPropSpec {
  readonly id: string;
  readonly kind: WorldPropKind;
  readonly tx: number;
  readonly ty: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly flipX?: boolean;
  readonly depthBias?: number;
  readonly occluder?: boolean;
  readonly occludeBox?: { readonly dx: number; readonly dy: number; readonly w: number; readonly h: number };
}

export interface EnemySpawnSpec {
  readonly id: string;
  readonly kind: EnemyKind;
  readonly tx: number;
  readonly ty: number;
}

export type WildAnimalSpecies = 'chicken' | 'sheep' | 'cow' | 'donkey' | 'horse';

export interface WildAnimalSpawnSpec {
  readonly id: string;
  readonly species: WildAnimalSpecies;
  readonly tx: number;
  readonly ty: number;
}

export interface LootChestSpec {
  readonly id: string;
  readonly label: string;
  readonly tx: number;
  readonly ty: number;
  readonly items: ReadonlyArray<readonly [ItemId, number]>;
}

export interface CaptiveSpawnSpec {
  readonly id: string;
  readonly name: string;
  readonly tx: number;
  readonly ty: number;
  readonly gender?: 'male' | 'female';
  readonly traitId?: string;
  readonly starterWeapon?: ItemId;
}

export interface ExclusionCircle {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export interface ExclusionBox {
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
}

export interface WaterSampleResult {
  readonly inWater: boolean;
  readonly inShore: boolean;
  /** Smooth 0..1+ depth inside water (0 = shoreline edge, 1 = deep lake center) */
  readonly depth: number;
  /** Smooth scalar field value (higher = deeper inside water) */
  readonly field: number;
  readonly body: WaterBodySpec | null;
}

export type CityId = 'oakhaven' | 'ironhold' | 'thornwatch' | 'saltmere';
export type CityArchetype = 'trade_guild' | 'industrial' | 'frontier_keep' | 'maritime_port';

export interface NeighborCitySpec {
  readonly id: CityId;
  readonly name: string;
  readonly title: string;
  readonly archetype: CityArchetype;
  readonly description: string;
  readonly envoyName: string;
  readonly envoyGender: 'male' | 'female';
  readonly bannerTintHex: number;
  readonly compassLabel: string;
  readonly centerTx: number;
  readonly centerTy: number;
  readonly envoyTx: number;
  readonly envoyTy: number;
  /** Waypoints from city plaza along the dirt highway to our village edge */
  readonly caravanRoute: readonly TilePoint[];
  /** Optional coastal harbor & ocean sea-lane metadata */
  readonly isCoastal?: boolean;
  readonly harborDockTx?: number;
  readonly harborDockTy?: number;
  readonly harborWaterTx?: number;
  readonly harborWaterTy?: number;
  readonly seaRoute?: readonly TilePoint[];
}

export interface GeneratedWorldBlueprint {
  readonly seed: string;
  readonly seedHash: number;
  readonly genVersion: number;
  readonly sizePreset: WorldSizePreset;
  readonly tuning: WorldGenTuning;
  readonly width: number;
  readonly height: number;
  readonly centerTx: number;
  readonly centerTy: number;
  readonly pondTile: TilePoint;
  readonly waterBodies: readonly WaterBodySpec[];
  readonly ocean?: OceanCoastSpec;
  readonly gates: readonly FortressGateSpec[];
  readonly fortressOutlines: readonly FortressOutlineSpec[];
  readonly banditCampCount: number;
  readonly hasStoneFortress: boolean;
  readonly safeCampRadius: number;
  readonly meadowGlades: readonly MeadowGladeSpec[];
  readonly roads: readonly WorldRoadSegment[];
  readonly clearingPads: readonly ClearingPadSpec[];
  readonly rectPads: readonly RectPadSpec[];
  readonly wallRects: readonly WallColliderRect[];
  readonly treeExclusionCircles: readonly ExclusionCircle[];
  readonly treeExclusionBoxes: readonly ExclusionBox[];
  readonly structureProps: readonly BlueprintPropSpec[];
  readonly decorProps: readonly BlueprintPropSpec[];
  readonly enemySpawns: readonly EnemySpawnSpec[];
  readonly wildAnimalSpawns: readonly WildAnimalSpawnSpec[];
  readonly lootChests: readonly LootChestSpec[];
  readonly captiveSpawn: CaptiveSpawnSpec;
  readonly captiveSpawns: readonly CaptiveSpawnSpec[];
  readonly caveEntrances: readonly CaveEntranceSpec[];
  readonly neighborCities: readonly NeighborCitySpec[];
  readonly terraces: readonly ElevationTerraceSpec[];
  readonly shrines: readonly RecipeShrineSpec[];
  readonly wildWaystones: readonly WildWaystoneSpec[];
  readonly pois: readonly WorldPoiDef[];
}

export interface PlacedSectorPoint {
  tx: number;
  ty: number;
  dxScr: number;
  dyScr: number;
}

/** Shared mutable builder state passed across worldgen submodules in strict RNG order */
export interface WorldGenContext {
  readonly seed: string;
  readonly seedHash: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
  readonly sizePreset: WorldSizePreset;
  readonly tuning: WorldGenTuning;
  readonly rng: SeededRng;
  readonly baseRotation: number;
  readonly waterBodies: WaterBodySpec[];
  readonly ocean?: OceanCoastSpec;
  readonly pois: WorldPoiDef[];
  readonly structureProps: BlueprintPropSpec[];
  readonly decorProps: BlueprintPropSpec[];
  readonly wallRects: WallColliderRect[];
  readonly gates: FortressGateSpec[];
  readonly fortressOutlines: FortressOutlineSpec[];
  readonly roads: WorldRoadSegment[];
  readonly meadowGlades: MeadowGladeSpec[];
  readonly clearingPads: ClearingPadSpec[];
  readonly rectPads: RectPadSpec[];
  readonly treeExclusionCircles: ExclusionCircle[];
  readonly treeExclusionBoxes: ExclusionBox[];
  readonly enemySpawns: EnemySpawnSpec[];
  readonly wildAnimalSpawns: WildAnimalSpawnSpec[];
  readonly lootChests: LootChestSpec[];
  readonly captiveSpawns: CaptiveSpawnSpec[];
  readonly caveEntrances: CaveEntranceSpec[];
  readonly neighborCities: NeighborCitySpec[];
  readonly terraces: ElevationTerraceSpec[];
  readonly shrines: RecipeShrineSpec[];
  readonly wildWaystones: WildWaystoneSpec[];
  readonly isInsidePlayableScreen: (tx: number, ty: number, marginX?: number, marginY?: number) => boolean;
  readonly placeInSector: (
    angleCenter: number,
    angleSpread: number,
    minNormR: number,
    maxNormR: number,
    selfRadius: number,
    snapInt?: boolean,
  ) => PlacedSectorPoint;
  readonly registerAnchor: (tx: number, ty: number, radius: number) => void;
  readonly getAnchorClearance: (tx: number, ty: number, selfRadius: number) => number;
}
