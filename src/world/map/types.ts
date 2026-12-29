import type { Sprite } from 'pixi.js';
import type { FacingDir } from '../../art/playerSprites';
import type { BuildingDefId, BuildingFacing } from '../../sim/buildings';
import type { ItemId } from '../../sim/items';

export interface BuildingDoorway {
  buildingId: string;
  interiorId: string;
  label: string;
  /** Exact doorway trigger center in world pixels (outside the building entrance) */
  doorWorldX: number;
  doorWorldY: number;
  triggerRadiusPx: number;
  /** Safe return position in overworld tile coords when exiting the building */
  returnTx: number;
  returnTy: number;
  returnFacing: FacingDir;
}

export type GroundKind = 'grass' | 'moss' | 'dirt' | 'stones';

export interface MapTile {
  kind: GroundKind;
  elevation: 0;
  solid: boolean;
}

export interface RawColliderSpec {
  /** Exact center in UNPADDED raw PNG pixel coordinates (immune to cast-shadow padding!) */
  cx: number;
  cy: number;
  /** Tight 2:1 isometric ellipse radii in logical pixels */
  rx: number;
  ry: number;
}

export interface PropDef {
  id: string;
  kind:
    | 'campTent'
    | 'largeTent'
    | 'constructionScaffolding'
    | 'smallHouse'
    | 'smallHouseT2'
    | 'timberLonghouse'
    | 'timberLonghouseT2'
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
    | 'watchtower'
    | 'ballistaTower'
    | 'spikeTrap'
    | 'guardPost'
    | 'blacksmithForge'
    | 'infirmary'
    | 'infirmaryT2'
    | 'granary'
    | 'marketChest'
    | 'tradeCart'
    | 'tradeShip'
    | 'lakeDock'
    | 'lakeDockT2'
    | 'pavedRoad'
    | 'chickenCoop'
    | 'livestockBarn'
    | 'livestockBarnT2'
    | 'horseStable'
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
  tx: number;
  ty: number;
  anchorX: number;
  anchorY: number;
  flipX?: boolean;
  depthBias?: number;
  occluder?: boolean;
  occludeBox?: { dx: number; dy: number; w: number; h: number };
}

/** Pixel-measured ground footprint colliders inside unpadded public/assets/sprites/*.png (1:1 Human Scale!) */
export const SPRITE_COLLIDERS: Partial<Record<PropDef['kind'], RawColliderSpec>> = {
  campTent: { cx: 84, cy: 94, rx: 54, ry: 26 },
  largeTent: { cx: 113, cy: 124, rx: 77, ry: 37 },
  constructionScaffolding: { cx: 95, cy: 142, rx: 68, ry: 32 },
  smallHouse: { cx: 154, cy: 189, rx: 117, ry: 54 },
  smallHouseT2: { cx: 138, cy: 230, rx: 108, ry: 50 },
  timberLonghouse: { cx: 142, cy: 222, rx: 94, ry: 44 },
  timberLonghouseT2: { cx: 146, cy: 224, rx: 98, ry: 46 },
  campfire: { cx: 21, cy: 45, rx: 17, ry: 8 },
  campBench: { cx: 34, cy: 31, rx: 28, ry: 13 },
  campSupplies: { cx: 28, cy: 32, rx: 21, ry: 11 },
  storageChest: { cx: 16, cy: 23, rx: 14, ry: 7 },
  workbench: { cx: 42, cy: 51, rx: 38, ry: 17 },
  townTaskBoard: { cx: 29, cy: 65, rx: 24, ry: 11 },
  watchtower: { cx: 54, cy: 158, rx: 38, ry: 18 },
  ballistaTower: { cx: 46, cy: 76, rx: 32, ry: 15 },
  guardPost: { cx: 13, cy: 80, rx: 10, ry: 5 },
  blacksmithForge: { cx: 100, cy: 138, rx: 68, ry: 32 },
  infirmary: { cx: 142, cy: 222, rx: 94, ry: 44 },
  infirmaryT2: { cx: 118, cy: 226, rx: 92, ry: 44 },
  granary: { cx: 142, cy: 222, rx: 94, ry: 44 },
  marketChest: { cx: 17, cy: 25, rx: 16, ry: 8 },
  tradeCart: { cx: 28, cy: 32, rx: 21, ry: 11 },
  chickenCoop: { cx: 100, cy: 138, rx: 62, ry: 28 },
  livestockBarn: { cx: 142, cy: 222, rx: 96, ry: 46 },
  livestockBarnT2: { cx: 124, cy: 226, rx: 96, ry: 46 },
  horseStable: { cx: 100, cy: 138, rx: 68, ry: 32 },
  captivePost: { cx: 11.5, cy: 38, rx: 10, ry: 5 },
  banditTreasureChest: { cx: 17, cy: 25, rx: 16, ry: 8 },
  caveEntranceMossy: { cx: 84, cy: 120, rx: 52, ry: 22 },
  caveEntranceCrag: { cx: 72, cy: 124, rx: 46, ry: 22 },
  mountainCragMossy: { cx: 84, cy: 104, rx: 64, ry: 28 },
  mountainCragSlate: { cx: 87, cy: 112, rx: 68, ry: 30 },
  boulderCluster: { cx: 28, cy: 31, rx: 21, ry: 10 },
  ironOreNode: { cx: 28, cy: 31, rx: 21, ry: 10 },
  fallenLog: { cx: 29, cy: 31, rx: 24, ry: 11 },
  treeStump: { cx: 25, cy: 27, rx: 13, ry: 6.5 },
  forestOak: { cx: 50, cy: 124, rx: 12, ry: 6 },
  forestWoodland: { cx: 48, cy: 109, rx: 11, ry: 5.5 },
  forestPine: { cx: 37, cy: 118, rx: 10, ry: 5 },
  cypressTree: { cx: 14, cy: 89, rx: 6.5, ry: 3.5 },
  youngTree: { cx: 26, cy: 52, rx: 7, ry: 3.5 },
  ancientShrine: { cx: 48, cy: 96, rx: 32, ry: 15 },
  waystoneDormant: { cx: 32, cy: 88, rx: 18, ry: 9 },
  waystoneActive: { cx: 32, cy: 88, rx: 18, ry: 9 },
  beehive: { cx: 24, cy: 48, rx: 14, ry: 7 },
  appleTree: { cx: 54, cy: 118, rx: 12, ry: 6 },
  appleTreeEmpty: { cx: 54, cy: 118, rx: 12, ry: 6 },
  pearTree: { cx: 51, cy: 116, rx: 11, ry: 5.5 },
  pearTreeEmpty: { cx: 51, cy: 116, rx: 11, ry: 5.5 },
};

/** Exact flame pixel socket measured inside public/assets/sprites/campfire.png (43x58) */
export const CAMPFIRE_FLAME_SOCKET = { x: 21, y: 36 };

export interface PlacementValidation {
  valid: boolean;
  reason: string;
  gridTx: number;
  gridTy: number;
  centerTx: number;
  centerTy: number;
}

export interface PlacedPlanVisual {
  id: string;
  defId: BuildingDefId;
  gridTx: number;
  gridTy: number;
  w: number;
  h: number;
  facing: BuildingFacing;
}

export interface SpawnedProp {
  def: PropDef;
  sprite: Sprite;
  contactShadowSprite?: Sprite;
  castShadowSprite?: Sprite;
  grassFringeSprite?: Sprite;
  fringeBaseX?: number;
  glowSprite?: Sprite;
  baseX: number;
  baseY: number;
  colX: number;
  colY: number;
  colRx: number;
  colRy: number;
  hp: number;
  maxHp: number;
  shakeTimer: number;
  berryRegrowTimer: number;
  growthTimer: number;
  removed: boolean;
}

export interface MeadowGrassTuft {
  sprite: Sprite;
  baseX: number;
  baseY: number;
  phase: number;
  bend: number;
}

export interface ChopResult {
  hitWorldX: number;
  hitWorldY: number;
  felled: boolean;
  wasStump: boolean;
  clearedKind: PropDef['kind'];
  drops: Array<{ itemId: ItemId; count: number }>;
  dropTx: number;
  dropTy: number;
}

export interface ForageResult {
  kind: 'berryBush' | 'mushrooms' | 'appleTree' | 'pearTree';
  hitWorldX: number;
  hitWorldY: number;
  drops: Array<{ itemId: ItemId; count: number }>;
  dropTx: number;
  dropTy: number;
}

export interface SaplingValidation {
  valid: boolean;
  reason: string;
  tileTx: number;
  tileTy: number;
  centerTx: number;
  centerTy: number;
}

export interface FarmActionValidation {
  valid: boolean;
  reason: string;
  tileTx: number;
  tileTy: number;
  centerTx: number;
  centerTy: number;
  isPondRefill?: boolean;
}

export interface FarmPlotVisual {
  tileTx: number;
  tileTy: number;
  soilSprite: Sprite;
  cropSprite?: Sprite;
  isMature: boolean;
  baseX: number;
  baseY: number;
  phase: number;
}

export interface MineResult {
  hitWorldX: number;
  hitWorldY: number;
  shattered: boolean;
  isIron: boolean;
  drops: Array<{ itemId: ItemId; count: number }>;
  dropTx: number;
  dropTy: number;
}

export function getMaxHpForPropKind(kind: PropDef['kind']): number {
  switch (kind) {
    case 'forestOak':
    case 'forestWoodland':
    case 'forestPine':
      return 3;
    case 'cypressTree':
    case 'treeStump':
    case 'youngTree':
    case 'berryBush':
    case 'berryBushEmpty':
      return 2;
    case 'fallenLog':
      return 3;
    case 'plantedSapling':
      return 1;
    case 'boulderCluster':
      return 3;
    case 'ironOreNode':
      return 4;
    default:
      return 0;
  }
}

export function isChoppablePropKind(kind: PropDef['kind']): boolean {
  return (
    kind === 'forestOak' ||
    kind === 'forestWoodland' ||
    kind === 'forestPine' ||
    kind === 'cypressTree' ||
    kind === 'treeStump' ||
    kind === 'fallenLog' ||
    kind === 'berryBush' ||
    kind === 'berryBushEmpty' ||
    kind === 'plantedSapling' ||
    kind === 'youngTree'
  );
}

export function isMinablePropKind(kind: PropDef['kind']): boolean {
  return kind === 'boulderCluster' || kind === 'ironOreNode';
}
