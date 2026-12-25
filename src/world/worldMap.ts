import { Container, Graphics, Sprite } from 'pixi.js';
import { buildEnvTextures, type EnvTextureSet } from '../art/envSprites';
import { buildPropGrassFringeTexture } from '../art/grounding';
import type { RawImageAtlas } from '../art/spriteLoader';
import type { FacingDir } from '../art/playerSprites';
import type { CameraBounds } from '../engine/camera';
import { isoDepth, screenToTile, tileToScreen } from '../engine/iso';
import { PALETTE, type Season } from '../engine/palette';
import { hash2D } from '../engine/pixelCanvas';
import {
  BUILDING_DEFS,
  type BuildingDefId,
  type BuildingFacing,
  type BuildingInstance,
  type BuildingManager,
} from '../sim/buildings';
import type { EnemyManager } from '../sim/enemies';
import { CROP_DEFS, getCropStage, type FarmManager, type FarmPlotState } from '../sim/farming';
import type { ItemId } from '../sim/items';
import type { DroppedPackRecord } from '../sim/playerStats';
import type { DynamicPropSaveState, PropOverrideSaveState, WorldSaveState } from '../sim/saveSchema';
import { isBanditLootChestId, type StorageChest, type StorageManager } from '../sim/storage';
import { CAPTIVE_CAMP_TX, CAPTIVE_CAMP_TY, TASK_BOARD_TX, TASK_BOARD_TY, type VillagerManager } from '../sim/villagers';
import type { WorldMapState } from '../sim/worldMapState';
import type { ShadowLightState } from './environment';
import type { WalkableWorld } from './interiorScene';
import { classifyForestGroundAt, ForestTerrainStreamer } from './terrainBaker';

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

/** Pixel-measured ground footprint colliders inside unpadded public/assets/sprites/*.png */
const SPRITE_COLLIDERS: Partial<Record<PropDef['kind'], RawColliderSpec>> = {
  campTent: { cx: 59, cy: 66, rx: 38, ry: 18 },
  largeTent: { cx: 76, cy: 84, rx: 52, ry: 25 },
  constructionScaffolding: { cx: 64, cy: 96, rx: 46, ry: 22 },
  smallHouse: { cx: 108, cy: 132, rx: 82, ry: 38 },
  campfire: { cx: 21, cy: 45, rx: 17, ry: 8 },
  campBench: { cx: 34, cy: 31, rx: 28, ry: 13 },
  campSupplies: { cx: 28, cy: 32, rx: 21, ry: 11 },
  storageChest: { cx: 16, cy: 23, rx: 14, ry: 7 },
  workbench: { cx: 32, cy: 38, rx: 29, ry: 13 },
  townTaskBoard: { cx: 21, cy: 48, rx: 18, ry: 8 },
  captivePost: { cx: 11.5, cy: 38, rx: 10, ry: 5 },
  banditTreasureChest: { cx: 17, cy: 25, rx: 16, ry: 8 },
  boulderCluster: { cx: 28, cy: 31, rx: 21, ry: 10 },
  ironOreNode: { cx: 28, cy: 31, rx: 21, ry: 10 },
  fallenLog: { cx: 29, cy: 31, rx: 24, ry: 11 },
  treeStump: { cx: 25, cy: 27, rx: 13, ry: 6.5 },
  forestOak: { cx: 50, cy: 124, rx: 12, ry: 6 },
  forestWoodland: { cx: 48, cy: 109, rx: 11, ry: 5.5 },
  forestPine: { cx: 37, cy: 118, rx: 10, ry: 5 },
  cypressTree: { cx: 14, cy: 89, rx: 6.5, ry: 3.5 },
  youngTree: { cx: 26, cy: 52, rx: 7, ry: 3.5 },
};

export interface PropDef {
  id: string;
  kind:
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
    | 'banditTreasureChest'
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
    | 'mushrooms';
  tx: number;
  ty: number;
  anchorX: number;
  anchorY: number;
  flipX?: boolean;
  depthBias?: number;
  occluder?: boolean;
  occludeBox?: { dx: number; dy: number; w: number; h: number };
}

export interface PlacementValidation {
  valid: boolean;
  reason: string;
  gridTx: number;
  gridTy: number;
  centerTx: number;
  centerTy: number;
}

interface PlacedPlanVisual {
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
  /** Rigid 1:1 ground-contour Contact AO (NEVER detaches or skews away from angled walls!) */
  contactShadowSprite?: Sprite;
  /** Directional upper-left sun Cast Shadow (softens dynamically with Time of Day & Weather) */
  castShadowSprite?: Sprite;
  grassFringeSprite?: Sprite;
  fringeBaseX?: number;
  glowSprite?: Sprite;
  baseX: number;
  baseY: number;
  /** Resolved world-pixel collider center (computed from unpadded PNG top-left + SPRITE_COLLIDERS!) */
  colX: number;
  colY: number;
  colRx: number;
  colRy: number;
  hp: number;
  maxHp: number;
  shakeTimer: number;
  /** Seconds remaining until an empty berry bush regrows ripe berries */
  berryRegrowTimer: number;
  /** Seconds remaining until a planted sapling / young tree advances to its next growth stage */
  growthTimer: number;
  removed: boolean;
}

interface MeadowGrassTuft {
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
  kind: 'berryBush' | 'mushrooms';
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

interface FarmPlotVisual {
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

/** Exact flame pixel socket measured inside public/assets/sprites/campfire.png (43x58) */
const CAMPFIRE_FLAME_SOCKET = { x: 21, y: 36 };

export class WorldMap implements WalkableWorld {
  readonly width = 180;
  readonly height = 180;
  readonly centerTx = 90;
  readonly centerTy = 90;
  readonly tiles: MapTile[][] = [];
  readonly props: PropDef[] = [];
  banditGateOpen = false;

  readonly groundLayer = new Container();
  readonly terrainChunkLayer = new Container();
  readonly decalLayer = new Container();
  readonly shadowLayer = new Container();
  readonly objectLayer = new Container();
  readonly placementOverlayLayer = new Container();
  readonly glowLayer = new Container();

  readonly campfireWorldPos = { x: 0, y: 0 };
  readonly doorways: BuildingDoorway[] = [];
  cameraBounds: CameraBounds = { minX: -740, maxX: 740, minY: 290, maxY: 1050 };

  private readonly atlas: RawImageAtlas;
  private terrainStreamer!: ForestTerrainStreamer;
  private envTextures!: EnvTextureSet;
  private spawnedProps: SpawnedProp[] = [];
  private readonly basePropKinds = new Map<string, PropDef['kind']>();
  private readonly removedPropIds = new Set<string>();
  private readonly buildingProgress = new Map<string, { workDone: number; workRequired: number; isBuilding: boolean }>();
  private readonly placedPlans = new Map<string, PlacedPlanVisual>();
  private readonly blendedBuildings = new Set<string>();
  private meadowTufts: MeadowGrassTuft[] = [];
  private canopyDapples: Array<{ sprite: Sprite; baseX: number; baseY: number; phase: number }> = [];
  private groundGlows: Sprite[] = [];
  private pondRippleLayer = new Graphics();
  private farmSoilLayer = new Container();
  private farmPlotVisuals = new Map<string, FarmPlotVisual>();
  private droppedPackVisuals = new Map<string, { sprite: Sprite; baseX: number; baseY: number; phase: number }>();
  private stakedPlanLayer = new Graphics();
  private placementGridGfx = new Graphics();
  private placementGhostSprite = new Sprite();
  private damageBarLayer = new Graphics();
  private debugHitboxLayer = new Graphics();
  private currentSeason: Season = 'summer';
  private nextSaplingId = 1;
  showDebugHitboxes = false;

  /** Tight player boots footprint in 2:1 logical pixels (matches 17px wide hero_se boots!) */
  readonly playerCollider = { rx: 7, ry: 3.5 };

  // Forest pond anchor (spaced peacefully southeast of camp with open meadow & path between!)
  private readonly pondTile = { tx: 96.0, ty: 92.8 };

  constructor(atlas: RawImageAtlas, season: Season) {
    this.atlas = atlas;
    this.objectLayer.sortableChildren = true;
    this.glowLayer.sortableChildren = true;
    this.placementGhostSprite.visible = false;
    this.placementOverlayLayer.addChild(this.placementGridGfx);
    this.placementOverlayLayer.addChild(this.placementGhostSprite);

    const centerScr = tileToScreen(this.centerTx, this.centerTy, 0);
    this.terrainStreamer = new ForestTerrainStreamer(atlas, centerScr.x, centerScr.y);
    this.cameraBounds = this.terrainStreamer.config.bounds;

    this.generateForestClearingLayout();
    this.rebuildTextures(season);
  }

  /** Lazily streams 800x800 terrain chunks around the active viewport (+500px off-screen prefetch buffer) */
  streamTerrainForViewport(camX: number, camY: number, viewW: number, viewH: number, maxNewPerFrame = 2): void {
    const marginX = viewW * 0.55 + 520;
    const marginY = viewH * 0.55 + 420;
    const added = this.terrainStreamer.ensureChunksNear(
      this.tiles,
      this.width,
      this.height,
      this.currentSeason,
      camX,
      camY,
      marginX,
      marginY,
      maxNewPerFrame,
    );
    for (const chunk of added) {
      const spr = new Sprite(chunk.texture);
      spr.x = chunk.originX;
      spr.y = chunk.originY;
      this.terrainChunkLayer.addChild(spr);
    }
  }

  private generateForestClearingLayout(): void {
    const cx = this.centerTx;
    const cy = this.centerTy;

    // 1. Base terrain: massive 180x180 Highland Valley (5600x3200 world px) with huge uncrowded wilderness between every camp & glade!
    for (let y = 0; y < this.height; y++) {
      const row: MapTile[] = [];
      for (let x = 0; x < this.width; x++) {
        const dx = (x - (cx + 0.8)) / 14.5;
        const dy = (y - (cy + 0.5)) / 12.5;
        const n = (hash2D(x, y, 31) - 0.5) * 0.22;
        const dist = Math.hypot(dx, dy) + n;
        const westGlade = Math.hypot((x - 66) / 7.5, (y - 96) / 6.5) + n;
        const eastQuarry = Math.hypot((x - 116) / 7.5, (y - 92) / 6.5) + n;
        const southGlade = Math.hypot((x - 92) / 6.8, (y - 117) / 6.0) + n;
        const kind: GroundKind =
          dist <= 0.96 || westGlade <= 0.92 || eastQuarry <= 0.88 || southGlade <= 0.85 ? 'grass' : 'moss';
        row.push({
          kind,
          elevation: 0,
          solid: false,
        });
      }
      this.tiles.push(row);
    }

    // 2. Open warm sandy camp clearing floor around tent & campfire + hearth stepping stones
    for (let y = cy - 4; y <= cy + 2; y++) {
      for (let x = cx - 4; x <= cx + 2; x++) {
        const d = Math.hypot((x - (cx - 1.0)) / 3.4, (y - (cy - 0.8)) / 2.9);
        if (d <= 1.05) {
          this.tiles[y][x].kind = 'dirt';
        }
      }
    }
    const stoneCoords: Array<[number, number]> = [
      [cx, cy - 1],
      [cx + 1, cy - 1],
      [cx + 1, cy],
      [cx + 2, cy],
      [cx + 3, cy + 1],
    ];
    for (const [sx, sy] of stoneCoords) {
      this.tiles[sy][sx].kind = 'stones';
    }

    const paintDirtRoad = (x0: number, y0: number, x1: number, y1: number, halfWidth = 1) => {
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const tx = Math.round(x0 + (x1 - x0) * t);
        const ty = Math.round(y0 + (y1 - y0) * t);
        for (let oy = -halfWidth; oy <= halfWidth; oy++) {
          for (let ox = -halfWidth; ox <= halfWidth; ox++) {
            const nx = tx + ox;
            const ny = ty + oy;
            if (nx >= 2 && ny >= 2 && nx < this.width - 2 && ny < this.height - 2) {
              if (Math.hypot(ox, oy) <= halfWidth + 0.2) {
                this.tiles[ny][nx].kind = 'dirt';
                this.tiles[ny][nx].solid = false;
              }
            }
          }
        }
      }
    };

    const paintClearingPad = (cx0: number, cy0: number, rx: number, ry: number, stoneCore = false) => {
      for (let fy = Math.floor(cy0 - ry); fy <= Math.ceil(cy0 + ry); fy++) {
        for (let fx = Math.floor(cx0 - rx); fx <= Math.ceil(cx0 + rx); fx++) {
          if (fx < 2 || fy < 2 || fx >= this.width - 2 || fy >= this.height - 2) continue;
          const d = Math.hypot((fx - cx0) / rx, (fy - cy0) / ry);
          if (d <= 1.0) {
            this.tiles[fy][fx].kind = stoneCore && d <= 0.45 ? 'stones' : 'dirt';
          }
        }
      }
    };

    // Main winding Highland Roads connecting Camp (90,90) outward to all 5 Bandit Camps & Glades!
    // NE Highway: Camp (90,90) -> Mid-NE Scout Outpost (93,69) -> Far-NE Bandit King's Fortress Gate (96,43)
    paintDirtRoad(cx + 1, cy - 2, 93, 69, 1);
    paintDirtRoad(93, 69, 96, 43, 1);
    // NW / West Trail: Camp -> Western Timber Glade (66,96) -> Western Raider Stockade (54,82)
    paintDirtRoad(cx - 4, cy, 66, 94, 0);
    paintDirtRoad(66, 94, 54, 83, 1);
    // South / SW Frontier Trail: Camp -> Southern Wolf Glade (90,115) -> Southern Toll Camp (82,128)
    paintDirtRoad(cx - 1, cy + 4, 88, 114, 0);
    paintDirtRoad(88, 114, 82, 128, 1);
    // East / SE Quarry Road: Camp -> Eastern Quarry Ridge (116,92) -> Eastern Quarry Raider Camp (132,88)
    paintDirtRoad(cx + 5, cy + 1, 116, 92, 0);
    paintDirtRoad(116, 92, 132, 88, 1);

    // Bandit Camp Courtyard Pads
    // Camp #1: Mid-NE Scout Outpost
    paintClearingPad(93.5, 69.0, 4.0, 3.6, false);
    // Camp #2: Far-NE Walled Bandit King's Fortress (tx 91..101, ty 33..43)
    for (let fy = 33; fy <= 43; fy++) {
      for (let fx = 91; fx <= 101; fx++) {
        this.tiles[fy][fx].kind = 'dirt';
      }
    }
    for (let fy = 35; fy <= 39; fy++) {
      for (let fx = 94; fx <= 98; fx++) {
        this.tiles[fy][fx].kind = 'stones';
      }
    }
    this.tiles[43][95].kind = 'stones';
    this.tiles[43][96].kind = 'stones';
    this.tiles[43][97].kind = 'stones';
    this.tiles[44][96].kind = 'stones';

    // Camp #3: Western Raider Stockade (54, 82)
    paintClearingPad(54.0, 82.0, 4.6, 4.2, true);
    // Camp #4: Southern Toll Camp (82, 128)
    paintClearingPad(82.0, 128.0, 4.6, 4.2, true);
    // Camp #5: Eastern Quarry Raider Camp (132, 88)
    paintClearingPad(132.0, 88.0, 4.8, 4.4, true);

    // 4. Spacious Starting Camp Centerpiece Props (centered around 90, 90!)
    this.props.push({
      id: 'camp-tent',
      kind: 'campTent',
      tx: 87.4,
      ty: 87.4,
      anchorX: 0.48,
      anchorY: 0.92,
      depthBias: 110,
      occluder: true,
      occludeBox: { dx: -56, dy: -82, w: 112, h: 66 },
    });

    this.props.push({
      id: 'camp-fire',
      kind: 'campfire',
      tx: 90.6,
      ty: 89.4,
      anchorX: 0.5,
      anchorY: 0.92,
      depthBias: 24,
    });

    this.props.push({
      id: 'camp-supplies',
      kind: 'campSupplies',
      tx: 85.0,
      ty: 88.8,
      anchorX: 0.5,
      anchorY: 0.92,
    });

    this.props.push({
      id: 'camp-bench',
      kind: 'campBench',
      tx: 87.8,
      ty: 91.8,
      anchorX: 0.5,
      anchorY: 0.92,
    });

    // Rustic Highland Town Task Board (E to manage Villager Priorities & Roster, or press V anytime!)
    this.props.push({
      id: 'town-task-board',
      kind: 'townTaskBoard',
      tx: TASK_BOARD_TX,
      ty: TASK_BOARD_TY,
      anchorX: 0.5,
      anchorY: 0.92,
      depthBias: 18,
    });

    // =========================================================================
    // BANDIT CAMP #1 — Mid-NE Bandit Scout Outpost (Captive Elara at ~92.2, 69.2)
    // =========================================================================
    this.props.push({
      id: 'bandit-outpost-fire',
      kind: 'campfire',
      tx: 93.8,
      ty: 68.8,
      anchorX: 0.5,
      anchorY: 0.92,
      depthBias: 20,
    });
    this.props.push({
      id: 'bandit-outpost-supplies',
      kind: 'campSupplies',
      tx: 93.0,
      ty: 68.0,
      anchorX: 0.5,
      anchorY: 0.92,
    });
    this.props.push({
      id: 'bandit-captive-post',
      kind: 'captivePost',
      tx: CAPTIVE_CAMP_TX + 0.45,
      ty: CAPTIVE_CAMP_TY - 0.15,
      anchorX: 0.5,
      anchorY: 0.92,
      depthBias: 12,
    });

    // =========================================================================
    // BANDIT CAMP #2 — FAR-NE WALLED BANDIT KING'S FORTRESS (tx 91..101, ty 33..43)
    // =========================================================================
    for (const wx of [92.0, 94.0, 96.0, 98.0, 100.0]) {
      this.props.push({
        id: `fort-wall-nw-${wx}`,
        kind: 'palisadeWall',
        tx: wx,
        ty: 33.0,
        anchorX: 0.5,
        anchorY: 0.8,
        depthBias: 8,
      });
    }
    for (const wy of [34.0, 36.0, 38.0, 40.0, 42.0]) {
      this.props.push({
        id: `fort-wall-sw-${wy}`,
        kind: 'palisadeWall',
        tx: 91.0,
        ty: wy,
        anchorX: 0.5,
        anchorY: 0.8,
        flipX: true,
        depthBias: 8,
      });
    }
    for (const wy of [34.0, 36.0, 38.0, 40.0, 42.0]) {
      this.props.push({
        id: `fort-wall-ne-${wy}`,
        kind: 'palisadeWall',
        tx: 101.0,
        ty: wy,
        anchorX: 0.5,
        anchorY: 0.8,
        flipX: true,
        depthBias: 8,
      });
    }
    for (const wx of [92.0, 93.5, 98.5, 100.0]) {
      this.props.push({
        id: `fort-wall-se-${wx}`,
        kind: 'palisadeWall',
        tx: wx,
        ty: 43.0,
        anchorX: 0.5,
        anchorY: 0.8,
        depthBias: 10,
      });
    }
    this.props.push({
      id: 'bandit-fortress-gate',
      kind: this.banditGateOpen ? 'banditGateOpen' : 'banditGateClosed',
      tx: 96.0,
      ty: 43.0,
      anchorX: 0.5,
      anchorY: 0.8,
      depthBias: 16,
      occluder: true,
      occludeBox: { dx: -52, dy: -94, w: 104, h: 68 },
    });
    this.props.push({
      id: 'fort-war-campfire',
      kind: 'campfire',
      tx: 96.0,
      ty: 38.6,
      anchorX: 0.5,
      anchorY: 0.92,
      depthBias: 20,
    });
    this.props.push({
      id: 'fort-supplies-w',
      kind: 'campSupplies',
      tx: 93.0,
      ty: 35.0,
      anchorX: 0.5,
      anchorY: 0.92,
    });
    this.props.push({
      id: 'fort-supplies-e',
      kind: 'campSupplies',
      tx: 99.2,
      ty: 35.2,
      anchorX: 0.5,
      anchorY: 0.92,
    });
    this.props.push({
      id: 'fort-bench-e',
      kind: 'campBench',
      tx: 99.0,
      ty: 40.4,
      anchorX: 0.5,
      anchorY: 0.92,
    });

    // =========================================================================
    // BANDIT CAMP #3 — WESTERN RAIDER STOCKADE (54.0, 82.0 — NW Timberlands!)
    // =========================================================================
    for (const wx of [52.0, 54.0, 56.0]) {
      this.props.push({
        id: `west-camp-wall-nw-${wx}`,
        kind: 'palisadeWall',
        tx: wx,
        ty: 79.0,
        anchorX: 0.5,
        anchorY: 0.8,
        depthBias: 8,
      });
    }
    for (const wy of [80.0, 82.0, 84.0]) {
      this.props.push({
        id: `west-camp-wall-sw-${wy}`,
        kind: 'palisadeWall',
        tx: 51.0,
        ty: wy,
        anchorX: 0.5,
        anchorY: 0.8,
        flipX: true,
        depthBias: 8,
      });
    }
    this.props.push({ id: 'west-camp-fire', kind: 'campfire', tx: 54.2, ty: 82.2, anchorX: 0.5, anchorY: 0.92, depthBias: 20 });
    this.props.push({ id: 'west-camp-supplies', kind: 'campSupplies', tx: 55.8, ty: 80.6, anchorX: 0.5, anchorY: 0.92 });
    this.props.push({ id: 'west-camp-bench', kind: 'campBench', tx: 52.4, ty: 82.8, anchorX: 0.5, anchorY: 0.92 });

    // =========================================================================
    // BANDIT CAMP #4 — SOUTHERN TOLL CAMP (82.0, 128.0 — SW Frontier Trail!)
    // =========================================================================
    this.props.push({ id: 'south-camp-wall-l', kind: 'palisadeWall', tx: 80.0, ty: 125.5, anchorX: 0.5, anchorY: 0.8, depthBias: 8 });
    this.props.push({ id: 'south-camp-wall-r', kind: 'palisadeWall', tx: 85.2, ty: 125.5, anchorX: 0.5, anchorY: 0.8, depthBias: 8 });
    for (const wy of [126.5, 128.5, 130.5]) {
      this.props.push({
        id: `south-camp-wall-sw-${wy}`,
        kind: 'palisadeWall',
        tx: 79.0,
        ty: wy,
        anchorX: 0.5,
        anchorY: 0.8,
        flipX: true,
        depthBias: 8,
      });
    }
    this.props.push({ id: 'south-camp-fire', kind: 'campfire', tx: 82.4, ty: 128.2, anchorX: 0.5, anchorY: 0.92, depthBias: 20 });
    this.props.push({ id: 'south-camp-supplies', kind: 'campSupplies', tx: 84.2, ty: 127.6, anchorX: 0.5, anchorY: 0.92 });
    this.props.push({ id: 'south-camp-bench', kind: 'campBench', tx: 83.2, ty: 130.2, anchorX: 0.5, anchorY: 0.92 });

    // =========================================================================
    // BANDIT CAMP #5 — EASTERN QUARRY RAIDER CAMP (132.0, 88.0 — SE Quarry!)
    // =========================================================================
    for (const wx of [130.5, 132.5, 134.5]) {
      this.props.push({
        id: `east-camp-wall-nw-${wx}`,
        kind: 'palisadeWall',
        tx: wx,
        ty: 85.0,
        anchorX: 0.5,
        anchorY: 0.8,
        depthBias: 8,
      });
    }
    for (const wy of [86.0, 88.0, 90.0]) {
      this.props.push({
        id: `east-camp-wall-ne-${wy}`,
        kind: 'palisadeWall',
        tx: 135.5,
        ty: wy,
        anchorX: 0.5,
        anchorY: 0.8,
        flipX: true,
        depthBias: 8,
      });
    }
    this.props.push({ id: 'east-camp-fire', kind: 'campfire', tx: 132.2, ty: 88.2, anchorX: 0.5, anchorY: 0.92, depthBias: 20 });
    this.props.push({ id: 'east-camp-supplies', kind: 'campSupplies', tx: 130.6, ty: 86.6, anchorX: 0.5, anchorY: 0.92 });
    this.props.push({ id: 'east-camp-bench', kind: 'campBench', tx: 133.8, ty: 89.8, anchorX: 0.5, anchorY: 0.92 });

    // 5. Clearing Accents + Sprawling Highland Valley Boulders, Surface Iron Ore & Foraging Spots
    const clearingDecor: Array<[PropDef['kind'], number, number]> = [
      // Starter Clearing perimeter (around 90, 90)
      ['fallenLog', 83.6, 92.8],
      ['treeStump', 84.8, 94.8],
      ['boulderCluster', 93.6, 85.4],
      ['boulderCluster', 99.6, 91.8],
      ['boulderCluster', 82.6, 87.8],
      ['boulderCluster', 94.6, 97.8],
      ['ironOreNode', 92.2, 83.4],
      ['ironOreNode', 98.6, 88.2],
      ['ironOreNode', 82.0, 94.8],
      ['ironOreNode', 97.2, 97.6],
      ['berryBush', 83.8, 85.6],
      ['berryBush', 99.2, 95.4],
      ['berryBush', 89.4, 83.8],
      ['fernFlowers', 93.4, 95.4],
      ['fernFlowers', 98.2, 89.8],
      ['fernFlowers', 84.0, 90.6],
      ['mushrooms', 84.4, 93.6],
      ['mushrooms', 98.8, 94.2],
      // Eastern Quarry Ridge (116, 92) & Eastern Quarry Camp rim
      ['boulderCluster', 114.2, 90.2],
      ['boulderCluster', 118.4, 93.6],
      ['ironOreNode', 113.8, 93.4],
      ['ironOreNode', 117.2, 89.6],
      ['ironOreNode', 120.5, 92.2],
      ['ironOreNode', 128.8, 89.4],
      ['boulderCluster', 129.6, 91.8],
      // Western Timber Glade (66, 96)
      ['fallenLog', 65.0, 95.4],
      ['treeStump', 67.5, 97.6],
      ['berryBush', 64.2, 97.0],
      ['berryBush', 68.4, 94.2],
      ['mushrooms', 66.8, 98.6],
      ['fernFlowers', 65.8, 93.8],
      // Northern Pine Hollow (70, 62) & NE Highway
      ['boulderCluster', 71.4, 64.0],
      ['ironOreNode', 69.0, 61.2],
      ['berryBush', 88.2, 62.5],
      ['fallenLog', 97.5, 56.5],
      ['mushrooms', 91.2, 54.0],
      // Southern Wolf Glade (92, 117) & SE Pines (114, 111)
      ['mushrooms', 90.4, 116.4],
      ['berryBush', 94.0, 119.2],
      ['boulderCluster', 112.4, 112.6],
      ['ironOreNode', 115.6, 110.2],
      ['berryBush', 111.5, 108.8],
    ];

    const rockSites: Array<{ tx: number; ty: number }> = [];
    clearingDecor.forEach(([kind, tx, ty], i) => {
      if (kind === 'boulderCluster' || kind === 'ironOreNode') {
        rockSites.push({ tx, ty });
      }
      this.props.push({
        id: `decor-${i}`,
        kind,
        tx,
        ty,
        anchorX: 0.5,
        anchorY: 0.92,
        depthBias: kind === 'fernFlowers' || kind === 'mushrooms' ? -14 : 8,
      });
    });

    // 6. Dense Multi-Layered Highland Forest Filling the Expanded 5600x3200 World
    const centerScreen = tileToScreen(cx, cy, 0);
    const treeKinds: Array<PropDef['kind']> = ['forestOak', 'forestWoodland', 'forestPine', 'forestOak', 'cypressTree'];

    // Deterministic forest tree grid with spacious organic rhythm (keeps FPS fast across 5600x3200!)
    const step = 3.75;
    let treeId = 0;
    for (let gy = 8; gy < this.height - 8; gy += step) {
      for (let gx = 8; gx < this.width - 8; gx += step) {
        const jx = (hash2D(Math.floor(gx * 3), Math.floor(gy * 3), 101) - 0.5) * 1.8;
        const jy = (hash2D(Math.floor(gx * 3), Math.floor(gy * 3), 211) - 0.5) * 1.8;
        const tx = gx + jx;
        const ty = gy + jy;

        const scr = tileToScreen(tx, ty, 0);
        if (Math.abs(scr.x - centerScreen.x) > 2860 || Math.abs(scr.y - centerScreen.y) > 1660) {
          continue;
        }

        // Keep central sunlit clearing & full pond shoreline generously open!
        const clearDist = Math.hypot((tx - (cx + 1.0)) / 12.6, (ty - (cy + 0.6)) / 10.8);
        if (clearDist < 1.0) continue;
        const pondClear = Math.hypot((tx - 97.0) / 5.6, (ty - 95.2) / 5.4);
        if (pondClear < 1.0) continue;

        // Keep ALL 5 Bandit Camps & Fortresses (plus clean perimeter buffers around walls/gates!) free of trees!
        const inNeFortress = tx >= 88.0 && tx <= 104.0 && ty >= 30.0 && ty <= 46.5;
        const inScoutOutpost = Math.hypot(tx - 93.5, ty - 69.0) < 5.0;
        const inWestCamp = Math.hypot(tx - 54.0, ty - 82.0) < 6.2;
        const inSouthCamp = Math.hypot(tx - 82.0, ty - 128.0) < 6.2;
        const inEastCamp = Math.hypot(tx - 132.0, ty - 88.0) < 6.4;
        if (inNeFortress || inScoutOutpost || inWestCamp || inSouthCamp || inEastCamp) continue;

        // Keep glades, hunting pockets & all dirt/stone roads open for comfortable navigation!
        const inWestGlade = Math.hypot((tx - 66.0) / 6.2, (ty - 96.0) / 5.4) < 1.0;
        const inEastQuarry = Math.hypot((tx - 116.5) / 6.5, (ty - 92.0) / 5.4) < 1.0;
        const inWildPocket =
          Math.hypot(tx - 70.5, ty - 62.5) < 4.0 ||
          Math.hypot(tx - 72.5, ty - 112.0) < 3.6 ||
          Math.hypot(tx - 113.5, ty - 111.0) < 3.8 ||
          Math.hypot(tx - 92.0, ty - 117.5) < 4.2;

        const txIdx = Math.floor(tx);
        const tyIdx = Math.floor(ty);
        const onDirtTile =
          txIdx >= 0 &&
          tyIdx >= 0 &&
          txIdx < this.width &&
          tyIdx < this.height &&
          (this.tiles[tyIdx][txIdx].kind === 'dirt' || this.tiles[tyIdx][txIdx].kind === 'stones');

        if (inWestGlade || inEastQuarry || inWildPocket || onDirtTile) continue;
        if (rockSites.some((r) => Math.hypot(tx - r.tx, ty - r.ty) < 2.6)) continue;

        const roll = hash2D(Math.floor(gx * 7), Math.floor(gy * 7), 307);
        if (clearDist < 1.25 && roll < 0.25) continue;

        const kindIdx = Math.floor(hash2D(Math.floor(gx * 11), Math.floor(gy * 11), 419) * treeKinds.length);
        const kind = treeKinds[kindIdx];

        const occludeBox =
          kind === 'forestOak'
            ? { dx: -50, dy: -120, w: 100, h: 96 }
            : kind === 'forestWoodland'
              ? { dx: -46, dy: -106, w: 92, h: 84 }
              : kind === 'forestPine'
                ? { dx: -32, dy: -116, w: 64, h: 96 }
                : { dx: -16, dy: -88, w: 32, h: 74 };

        this.props.push({
          id: `forest-tree-${treeId++}`,
          kind,
          tx,
          ty,
          anchorX: 0.48,
          anchorY: 0.95,
          occluder: true,
          occludeBox,
        });

        if (clearDist < 1.4 && roll > 0.68) {
          this.props.push({
            id: `edge-foliage-${treeId}`,
            kind: roll > 0.84 ? 'berryBush' : 'fernFlowers',
            tx: tx + (tx < cx ? 0.8 : -0.8),
            ty: ty + (ty < cy ? 0.7 : -0.7),
            anchorX: 0.5,
            anchorY: 0.92,
            depthBias: -8,
          });
        }
      }
    }

    this.basePropKinds.clear();
    for (const p of this.props) {
      this.basePropKinds.set(p.id, p.kind);
    }
  }

  private getRawImageForKind(kind: PropDef['kind']): HTMLImageElement {
    return kind === 'cypressTree' ? this.atlas.treeCypress : this.atlas[kind];
  }

  private sampleGroundKind(wx: number, wy: number): GroundKind {
    return classifyForestGroundAt(this.tiles, this.width, this.height, wx, wy).kind;
  }

  private attachPropGrassFringe(sp: SpawnedProp, seed: number): void {
    if (sp.grassFringeSprite) {
      this.objectLayer.removeChild(sp.grassFringeSprite);
      sp.grassFringeSprite.destroy();
      sp.grassFringeSprite = undefined;
    }
    const k = sp.def.kind;
    if (k === 'campfire' || k === 'fernFlowers' || k === 'mushrooms') return;
    const rawImg = this.getRawImageForKind(k);
    const isTree =
      k === 'forestOak' || k === 'forestWoodland' || k === 'forestPine' || k === 'cypressTree' || k === 'youngTree';
    const trunkSpec = isTree ? SPRITE_COLLIDERS[k] : undefined;
    const density =
      k === 'boulderCluster' || k === 'ironOreNode' || k === 'berryBush' || k === 'berryBushEmpty'
        ? 1.45
        : k === 'campTent' || k === 'largeTent'
          ? 1.05
          : k === 'campBench' || k === 'campSupplies' || k === 'constructionScaffolding' || k === 'storageChest' || k === 'workbench'
            ? 0.9
            : 1.18;
    const fringeTex = buildPropGrassFringeTexture(
      rawImg,
      sp.def.anchorX,
      sp.def.anchorY,
      sp.baseX,
      sp.baseY,
      this.currentSeason,
      seed,
      (wx, wy) => this.sampleGroundKind(wx, wy),
      {
        density,
        trunkCenterX: trunkSpec?.cx,
        trunkHalfWidth: trunkSpec ? trunkSpec.rx + 4 : undefined,
      },
    );
    if (!fringeTex) return;
    const fx = Math.round(sp.baseX - sp.sprite.texture.width * sp.def.anchorX);
    const fy = Math.round(sp.baseY - sp.sprite.texture.height * sp.def.anchorY);
    const fringe = new Sprite(fringeTex);
    fringe.x = fx;
    fringe.y = fy;
    fringe.zIndex = sp.sprite.zIndex + 2;
    this.objectLayer.addChild(fringe);
    sp.grassFringeSprite = fringe;
    sp.fringeBaseX = fx;
  }

  private syncPropCollider(sp: SpawnedProp): void {
    const spec = SPRITE_COLLIDERS[sp.def.kind];
    if (!spec || sp.removed) {
      sp.colRx = 0;
      sp.colRy = 0;
      return;
    }
    const w = sp.sprite.texture.width;
    const h = sp.sprite.texture.height;
    const effCx = sp.def.flipX ? w - spec.cx : spec.cx;
    const topLeftX = sp.baseX - w * sp.def.anchorX;
    const topLeftY = sp.baseY - h * sp.def.anchorY;
    sp.colX = topLeftX + effCx;
    sp.colY = topLeftY + spec.cy;
    sp.colRx = spec.rx;
    sp.colRy = spec.ry;
  }

  rebuildTextures(
    season: Season,
    overrideStates?: Map<
      string,
      {
        kind: PropDef['kind'];
        hp: number;
        maxHp: number;
        berryRegrowTimer: number;
        growthTimer: number;
        removed: boolean;
      }
    >,
  ): void {
    // Save felled/damaged tree, regrowing bush & growing sapling states BEFORE clearing spawnedProps!
    const prevState =
      overrideStates ??
      new Map<
        string,
        {
          kind: PropDef['kind'];
          hp: number;
          maxHp: number;
          berryRegrowTimer: number;
          growthTimer: number;
          removed: boolean;
        }
      >();
    if (!overrideStates) {
      for (const sp of this.spawnedProps) {
        prevState.set(sp.def.id, {
          kind: sp.def.kind,
          hp: sp.hp,
          maxHp: sp.maxHp,
          berryRegrowTimer: sp.berryRegrowTimer,
          growthTimer: sp.growthTimer,
          removed: sp.removed,
        });
      }
    }

    this.currentSeason = season;
    this.envTextures = buildEnvTextures(this.atlas, season);

    this.groundLayer.removeChildren();
    this.decalLayer.removeChildren();
    for (const sp of this.spawnedProps) {
      this.objectLayer.removeChild(sp.sprite);
      if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
      if (sp.castShadowSprite) this.shadowLayer.removeChild(sp.castShadowSprite);
      if (sp.grassFringeSprite) {
        this.objectLayer.removeChild(sp.grassFringeSprite);
        sp.grassFringeSprite.destroy();
      }
      if (sp.glowSprite) this.glowLayer.removeChild(sp.glowSprite);
    }
    for (const t of this.meadowTufts) {
      this.objectLayer.removeChild(t.sprite);
    }
    for (const d of this.canopyDapples) {
      this.shadowLayer.removeChild(d.sprite);
    }
    for (const g of this.groundGlows) {
      this.glowLayer.removeChild(g);
    }
    for (const fv of this.farmPlotVisuals.values()) {
      this.farmSoilLayer.removeChild(fv.soilSprite);
      if (fv.cropSprite) this.objectLayer.removeChild(fv.cropSprite);
    }
    this.farmPlotVisuals.clear();
    for (const dv of this.droppedPackVisuals.values()) {
      this.objectLayer.removeChild(dv.sprite);
    }
    this.droppedPackVisuals.clear();
    this.spawnedProps = [];
    this.meadowTufts = [];
    this.canopyDapples = [];
    this.groundGlows = [];
    this.doorways.length = 0;

    // 1. Reset & pre-stream initial 800x800 terrain chunks around camp for instant startup (outer chunks stream silently off-screen!)
    this.terrainStreamer.clearAll();
    this.terrainChunkLayer.removeChildren();
    this.groundLayer.addChild(this.terrainChunkLayer);
    this.cameraBounds = this.terrainStreamer.config.bounds;
    const centerScr = tileToScreen(this.centerTx, this.centerTy, 0);
    this.streamTerrainForViewport(centerScr.x, centerScr.y, 1100, 720, 6);

    // 2. Place complete handcrafted pixel-art Forest Pond sprite flush on groundLayer
    const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
    const pondSprite = new Sprite(this.envTextures.forestPond);
    pondSprite.anchor.set(0.5, 0.54);
    pondSprite.x = Math.round(pondPos.x);
    pondSprite.y = Math.round(pondPos.y);
    this.groundLayer.addChild(pondSprite);

    // Animated water glints overlay inside the forest pond, tilled farm soil beds, staked building plans, tree damage cracks & optional F3 hitbox debug layer
    this.decalLayer.addChild(this.pondRippleLayer);
    this.decalLayer.addChild(this.farmSoilLayer);
    this.decalLayer.addChild(this.stakedPlanLayer);
    this.damageBarLayer.zIndex = 999999;
    this.objectLayer.addChild(this.damageBarLayer);
    this.debugHitboxLayer.zIndex = 1000000;
    this.objectLayer.addChild(this.debugHitboxLayer);
    this.redrawStakedPlans();

    // 3. Spawn all palette-locked forest camp & woodland sprites, dynamic ground-projected shadows & foreground grass fringes
    let propSeed = 11;
    for (const def of this.props) {
      propSeed += 37;
      const saved = prevState.get(def.id);
      if (this.removedPropIds.has(def.id) || saved?.removed) continue;
      if (saved) def.kind = saved.kind;

      const tex = this.envTextures[def.kind];
      const spr = new Sprite(tex);
      spr.anchor.set(def.anchorX, def.anchorY);
      if (def.flipX) spr.scale.x = -1;
      const pos = tileToScreen(def.tx, def.ty, 0);
      const bx = Math.round(pos.x);
      const by = Math.round(pos.y);
      spr.x = bx;
      spr.y = by;
      spr.zIndex = isoDepth(def.tx, def.ty, 0, def.depthBias ?? 0);
      this.objectLayer.addChild(spr);

      // Dual-layer ground shadows on dedicated shadowLayer:
      // 1) castShadowSprite (directional sun cast shadow — softens/shifts with Time of Day & Weather)
      // 2) contactShadowSprite (rigid 1:1 bottom-contour Contact AO — NEVER skews or detaches from angled walls!)
      const shAsset = this.envTextures.shadows[def.kind];
      const castShadowSprite = new Sprite(shAsset.castTexture);
      castShadowSprite.pivot.set(shAsset.pivotX, shAsset.pivotY);
      if (def.flipX) castShadowSprite.scale.x = -1;
      castShadowSprite.x = bx;
      castShadowSprite.y = by;
      this.shadowLayer.addChild(castShadowSprite);

      const contactShadowSprite = new Sprite(shAsset.contactTexture);
      contactShadowSprite.pivot.set(shAsset.pivotX, shAsset.pivotY);
      if (def.flipX) contactShadowSprite.scale.x = -1;
      contactShadowSprite.x = bx;
      contactShadowSprite.y = by;
      this.shadowLayer.addChild(contactShadowSprite);

      if (def.id === 'camp-fire') {
        const spriteTopLeftX = spr.x - spr.texture.width * def.anchorX;
        const spriteTopLeftY = spr.y - spr.texture.height * def.anchorY;
        this.campfireWorldPos.x = Math.round(spriteTopLeftX + CAMPFIRE_FLAME_SOCKET.x);
        this.campfireWorldPos.y = Math.round(spriteTopLeftY + CAMPFIRE_FLAME_SOCKET.y);
      }

      let glowSprite: Sprite | undefined;
      if (def.kind === 'campfire') {
        glowSprite = new Sprite(this.envTextures.campfireGlow);
      } else if (def.kind === 'campTent') {
        glowSprite = new Sprite(this.envTextures.campTentGlow);
      } else if (def.kind === 'largeTent') {
        glowSprite = new Sprite(this.envTextures.largeTentGlow);
      } else if (def.kind === 'smallHouse') {
        glowSprite = new Sprite(this.envTextures.smallHouseGlow);
      }

      if (glowSprite) {
        glowSprite.anchor.set(def.anchorX, def.anchorY);
        if (def.flipX) glowSprite.scale.x = -1;
        glowSprite.x = spr.x;
        glowSprite.y = spr.y;
        glowSprite.blendMode = 'add';
        glowSprite.alpha = def.kind === 'campfire' ? 0.32 : 0;
        this.glowLayer.addChild(glowSprite);

        if (def.kind === 'campfire') {
          const pool = new Sprite(this.envTextures.groundLightPool);
          pool.anchor.set(0.5, 0.5);
          pool.x = spr.x;
          pool.y = spr.y - 2;
          pool.blendMode = 'add';
          pool.alpha = 0;
          this.glowLayer.addChild(pool);
          this.groundGlows.push(pool);
        }
      }

      const maxHp = saved?.maxHp ?? this.getMaxHpForKind(def.kind);
      const hp = saved?.hp ?? maxHp;
      const spawned: SpawnedProp = {
        def,
        sprite: spr,
        contactShadowSprite,
        castShadowSprite,
        glowSprite,
        baseX: bx,
        baseY: by,
        colX: bx,
        colY: by,
        colRx: 0,
        colRy: 0,
        hp,
        maxHp,
        shakeTimer: 0,
        berryRegrowTimer: saved?.berryRegrowTimer ?? 0,
        growthTimer: saved?.growthTimer ?? 0,
        removed: false,
      };
      this.syncPropCollider(spawned);
      this.refreshBuildingDoorway(spawned);
      // Sort depth cleanly by true grounded footprint Y so player never clips behind/in front incorrectly!
      if (spawned.colRy > 0) {
        const footTile = screenToTile(spawned.colX, spawned.colY, 0);
        spr.zIndex = isoDepth(footTile.x, footTile.y, 0, def.depthBias ?? 0);
      }
      // Weave crisp seasonal foreground grass blades right in front of grounded sprite bases (on grass/moss only!)
      this.attachPropGrassFringe(spawned, propSeed);
      this.spawnedProps.push(spawned);
    }

    // 4. Subtle dappled forest canopy shadows resting along the woodland clearing rim
    const dappleCoords: Array<[number, number]> = [
      [21.0, 21.5],
      [27.0, 19.5],
      [34.5, 20.5],
      [39.5, 25.5],
      [40.0, 33.0],
      [34.5, 38.5],
      [25.5, 37.5],
      [19.5, 33.5],
      [18.8, 26.8],
    ];
    dappleCoords.forEach(([tx, ty], i) => {
      const p = tileToScreen(tx, ty, 0);
      const dap = new Sprite(this.envTextures.canopyDapple);
      dap.anchor.set(0.5, 0.5);
      dap.x = Math.round(p.x);
      dap.y = Math.round(p.y);
      dap.alpha = 0.72;
      this.shadowLayer.addChild(dap);
      this.canopyDapples.push({ sprite: dap, baseX: dap.x, baseY: dap.y, phase: i * 1.15 });
    });

    // 5. Interactive Y-sorted Meadow Grass Tufts across the clearing (rises in front of player boots & rustles!)
    const pondPosCenter = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
    for (let gy = 16; gy <= 42; gy += 1.45) {
      for (let gx = 16; gx <= 42; gx += 1.45) {
        const roll = hash2D(Math.floor(gx * 5), Math.floor(gy * 5), 547);
        if (roll < 0.58) continue;
        const jx = (hash2D(Math.floor(gx * 7), Math.floor(gy * 7), 619) - 0.5) * 1.1;
        const jy = (hash2D(Math.floor(gx * 7), Math.floor(gy * 7), 701) - 0.5) * 1.1;
        const tx = gx + jx;
        const ty = gy + jy;
        const p = tileToScreen(tx, ty, 0);
        const bx = Math.round(p.x);
        const by = Math.round(p.y);

        // Strictly avoid the curved pond shoreline & sandy dirt/stone camp hearth
        if (Math.hypot((bx - pondPosCenter.x) / 106, (by - (pondPosCenter.y - 2)) / 50) < 1.0) continue;
        const gKind = this.sampleGroundKind(bx, by);
        if (gKind !== 'grass' && gKind !== 'moss') continue;

        // Avoid spawning tufts buried inside solid camp/boulder cores or placed building plans!
        let insideSolid = false;
        for (const sp of this.spawnedProps) {
          if (sp.colRx <= 0) continue;
          if (Math.hypot((bx - sp.colX) / (sp.colRx + 4), (by - sp.colY) / (sp.colRy + 3)) < 1.0) {
            insideSolid = true;
            break;
          }
        }
        if (!insideSolid) {
          for (const plan of this.placedPlans.values()) {
            if (tx >= plan.gridTx - 0.15 && tx <= plan.gridTx + plan.w + 0.15 && ty >= plan.gridTy - 0.15 && ty <= plan.gridTy + plan.h + 0.15) {
              insideSolid = true;
              break;
            }
          }
        }
        if (insideSolid) continue;

        const variants = gKind === 'moss' ? this.envTextures.mossGrassTufts : this.envTextures.meadowGrassTufts;
        const tex = variants[Math.floor(hash2D(bx, by, 881) * variants.length)];
        const tuft = new Sprite(tex);
        tuft.anchor.set(0.5, 0.88);
        tuft.x = bx;
        tuft.y = by;
        tuft.zIndex = isoDepth(tx, ty, 0, 20);
        this.objectLayer.addChild(tuft);
        this.meadowTufts.push({
          sprite: tuft,
          baseX: bx,
          baseY: by,
          phase: hash2D(bx, by, 997) * Math.PI * 2,
          bend: 0,
        });
      }
    }
  }

  private getMaxHpForKind(kind: PropDef['kind']): number {
    switch (kind) {
      case 'forestOak':
      case 'forestWoodland':
      case 'forestPine':
        return 3; // 2 visible trunk crack stages -> fells cleanly on 3rd chop!
      case 'cypressTree':
      case 'treeStump':
      case 'youngTree':
      case 'berryBush':
      case 'berryBushEmpty':
        return 2; // 1 visible crack/slash stage -> clears cleanly on 2nd chop!
      case 'fallenLog':
        return 3; // 2 visible log chop crack stages -> clears cleanly on 3rd chop!
      case 'plantedSapling':
        return 1; // Uproots in 1 quick axe swing if the player changes their mind!
      case 'boulderCluster':
        return 3; // 2 visible stone fracture stages -> shatters cleanly on 3rd pickaxe strike!
      case 'ironOreNode':
        return 4; // 3 visible fracture stages -> rich ironstone shatters on 4th pickaxe strike!
      default:
        return 0;
    }
  }

  private isChoppableKind(kind: PropDef['kind']): boolean {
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

  private isMinableKind(kind: PropDef['kind']): boolean {
    return kind === 'boulderCluster' || kind === 'ironOreNode';
  }

  private removePropCleanly(sp: SpawnedProp): void {
    sp.removed = true;
    this.removedPropIds.add(sp.def.id);
    this.syncPropCollider(sp);
    this.objectLayer.removeChild(sp.sprite);
    if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
    if (sp.castShadowSprite) this.shadowLayer.removeChild(sp.castShadowSprite);
    if (sp.grassFringeSprite) {
      this.objectLayer.removeChild(sp.grassFringeSprite);
      sp.grassFringeSprite.destroy();
      sp.grassFringeSprite = undefined;
    }
  }

  /** Finds the nearest ripe berry bush or woodland mushroom patch for `[E]` hand foraging */
  findForageableNearby(playerTx: number, playerTy: number): SpawnedProp | null {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    let best: SpawnedProp | null = null;
    let bestDist = Infinity;

    for (const sp of this.spawnedProps) {
      if (sp.removed) continue;
      if (sp.def.kind !== 'berryBush' && sp.def.kind !== 'mushrooms') continue;
      const dist = Math.hypot(sp.baseX - pPos.x, (sp.baseY - 6 - pPos.y) * 2);
      if (dist <= 48 && dist < bestDist) {
        bestDist = dist;
        best = sp;
      }
    }
    return best;
  }

  /** Forages Wild Berries from a ripe bush (regrows over time) or harvests a Woodland Mushroom patch cleanly */
  forageTarget(sp: SpawnedProp): ForageResult {
    const kind = sp.def.kind === 'berryBush' ? 'berryBush' : 'mushrooms';
    const hitWorldX = sp.baseX;
    const hitWorldY = sp.baseY - 12;
    const drops: Array<{ itemId: ItemId; count: number }> = [];

    if (kind === 'berryBush') {
      const berryAmt = 2 + (Math.abs(Math.round(sp.baseX + sp.baseY)) % 2); // 2 or 3 Wild Berries
      drops.push({ itemId: 'wild_berries', count: berryAmt });
      sp.def.kind = 'berryBushEmpty';
      sp.sprite.texture = this.envTextures.berryBushEmpty;
      sp.berryRegrowTimer = 45;
      sp.shakeTimer = 0.24;
      const sh = this.envTextures.shadows.berryBushEmpty;
      if (sp.contactShadowSprite) {
        sp.contactShadowSprite.texture = sh.contactTexture;
        sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
      }
      if (sp.castShadowSprite) {
        sp.castShadowSprite.texture = sh.castTexture;
        sp.castShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
      }
      this.attachPropGrassFringe(sp, Math.round(sp.baseX * 3 + sp.baseY));
    } else {
      drops.push({ itemId: 'red_mushroom', count: 2 });
      this.removePropCleanly(sp);
    }

    const dropTile = screenToTile(sp.baseX, sp.baseY - 4, 0);
    return {
      kind,
      hitWorldX,
      hitWorldY,
      drops,
      dropTx: dropTile.x,
      dropTy: dropTile.y,
    };
  }

  /** Finds the closest minable boulder or iron ore deposit in front of the player */
  findMinableInFront(playerTx: number, playerTy: number, facing: FacingDir): SpawnedProp | null {
    const dirVec: Record<FacingDir, { dx: number; dy: number }> = {
      SE: { dx: 1, dy: 0 },
      SW: { dx: 0, dy: 1 },
      NE: { dx: 0, dy: -1 },
      NW: { dx: -1, dy: 0 },
    };
    const f = dirVec[facing];
    const pPos = tileToScreen(playerTx, playerTy, 0);
    const probePos = tileToScreen(playerTx + f.dx * 0.85, playerTy + f.dy * 0.85, 0);

    let bestInCone: SpawnedProp | null = null;
    let bestConeScore = Infinity;
    let bestAdjacent: SpawnedProp | null = null;
    let bestAdjDist = Infinity;

    for (const sp of this.spawnedProps) {
      if (sp.removed || !this.isMinableKind(sp.def.kind)) continue;
      // Boulders have wider grounded footprints (rx=21px), so allow comfortable adjacent pickaxe reach
      const distPlayer = Math.hypot(sp.colX - pPos.x, (sp.colY - pPos.y) * 2);
      if (distPlayer > 78) continue;

      if (distPlayer < 50 && distPlayer < bestAdjDist) {
        bestAdjDist = distPlayer;
        bestAdjacent = sp;
      }

      const distProbe = Math.hypot(sp.colX - probePos.x, (sp.colY - probePos.y) * 2);
      if (distProbe <= 62) {
        const score = distProbe * 0.72 + distPlayer * 0.28;
        if (score < bestConeScore) {
          bestConeScore = score;
          bestInCone = sp;
        }
      }
    }
    return bestInCone ?? bestAdjacent;
  }

  /** Applies a Pickaxe strike to a boulder or iron ore deposit; shatters & returns stone/ore drops! */
  mineTarget(sp: SpawnedProp, minePower: number): MineResult {
    const isIron = sp.def.kind === 'ironOreNode';
    sp.hp = Math.max(0, sp.hp - minePower);
    sp.shakeTimer = 0.24;

    const hitWorldX = sp.colX;
    const hitWorldY = sp.colY - 12;
    const drops: Array<{ itemId: ItemId; count: number }> = [];
    let shattered = false;

    if (sp.hp <= 0) {
      shattered = true;
      if (isIron) {
        drops.push({ itemId: 'iron_ore', count: 3 });
        drops.push({ itemId: 'rough_stone', count: 2 });
      } else {
        drops.push({ itemId: 'rough_stone', count: 3 });
      }
      sp.removed = true;
      this.removedPropIds.add(sp.def.id);
      this.syncPropCollider(sp);
      this.objectLayer.removeChild(sp.sprite);
      if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
      if (sp.castShadowSprite) this.shadowLayer.removeChild(sp.castShadowSprite);
      if (sp.grassFringeSprite) {
        this.objectLayer.removeChild(sp.grassFringeSprite);
        sp.grassFringeSprite.destroy();
        sp.grassFringeSprite = undefined;
      }
    }

    const dropTile = screenToTile(sp.colX, sp.colY, 0);
    return {
      hitWorldX,
      hitWorldY,
      shattered,
      isIron,
      drops,
      dropTx: dropTile.x,
      dropTy: dropTile.y,
    };
  }

  /** Finds the closest choppable tree, stump, fallen log, berry bush, or sapling in front of the player */
  findChoppableInFront(playerTx: number, playerTy: number, facing: FacingDir): SpawnedProp | null {
    const dirVec: Record<FacingDir, { dx: number; dy: number }> = {
      SE: { dx: 1, dy: 0 },
      SW: { dx: 0, dy: 1 },
      NE: { dx: 0, dy: -1 },
      NW: { dx: -1, dy: 0 },
    };
    const f = dirVec[facing];
    const pPos = tileToScreen(playerTx, playerTy, 0);
    const probePos = tileToScreen(playerTx + f.dx * 0.75, playerTy + f.dy * 0.75, 0);

    let bestInCone: SpawnedProp | null = null;
    let bestConeScore = Infinity;
    let bestAdjacent: SpawnedProp | null = null;
    let bestAdjDist = Infinity;

    for (const sp of this.spawnedProps) {
      if (sp.removed || !this.isChoppableKind(sp.def.kind)) continue;
      const cx = sp.colRx > 0 ? sp.colX : sp.baseX;
      const cy = sp.colRx > 0 ? sp.colY : sp.baseY - 6;
      const extraReach = sp.colRx > 18 ? 14 : 0;
      // Measure 2:1 isometric radial distance in pixels from player feet to actual target base
      const distPlayer = Math.hypot(cx - pPos.x, (cy - pPos.y) * 2);
      if (distPlayer > 68 + extraReach) continue;

      if (distPlayer < 42 + extraReach && distPlayer < bestAdjDist) {
        bestAdjDist = distPlayer;
        bestAdjacent = sp;
      }

      const distProbe = Math.hypot(cx - probePos.x, (cy - probePos.y) * 2);
      if (distProbe <= 54 + extraReach) {
        const score = distProbe * 0.72 + distPlayer * 0.28;
        if (score < bestConeScore) {
          bestConeScore = score;
          bestInCone = sp;
        }
      }
    }
    return bestInCone ?? bestAdjacent;
  }

  /** Applies an Axe chop to a tree, stump, fallen log, bush, or sapling & returns resource drops! */
  chopTarget(sp: SpawnedProp, chopPower: number): ChopResult {
    const origKind = sp.def.kind;
    const wasStump = origKind === 'treeStump';
    const isFullTree =
      origKind === 'forestOak' ||
      origKind === 'forestWoodland' ||
      origKind === 'forestPine' ||
      origKind === 'cypressTree';
    sp.hp = Math.max(0, sp.hp - chopPower);
    sp.shakeTimer = 0.24;

    const targetX = sp.colRx > 0 ? sp.colX : sp.baseX;
    const targetY = sp.colRx > 0 ? sp.colY : sp.baseY - 6;
    const hitWorldX = targetX;
    const hitWorldY = targetY - (isFullTree ? 16 : 8);
    const drops: Array<{ itemId: ItemId; count: number }> = [];
    let felled = false;

    if (sp.hp <= 0) {
      felled = true;
      if (isFullTree) {
        // Tree falls -> converts cleanly into a real palette-locked tree_stump.png at exact trunk base!
        const woodAmt = origKind === 'forestOak' ? 4 : origKind === 'cypressTree' ? 2 : 3;
        drops.push({ itemId: 'timber_log', count: woodAmt });
        if (origKind !== 'cypressTree') {
          drops.push({ itemId: 'tree_sapling', count: 1 });
        }
        const prevColX = sp.colX;
        const prevColY = sp.colY;
        sp.def.kind = 'treeStump';
        sp.def.anchorX = 0.5;
        sp.def.anchorY = 0.92;
        sp.def.occluder = false;
        sp.def.occludeBox = undefined;
        sp.sprite.texture = this.envTextures.treeStump;
        sp.sprite.anchor.set(0.5, 0.92);
        // Align stump's grounded socket right onto the felled tree's exact trunk base!
        const stumpSpec = SPRITE_COLLIDERS.treeStump!;
        sp.baseX = Math.round(prevColX - stumpSpec.cx + sp.sprite.texture.width * sp.def.anchorX);
        sp.baseY = Math.round(prevColY - stumpSpec.cy + sp.sprite.texture.height * sp.def.anchorY);
        const alignedStumpTile = screenToTile(sp.baseX, sp.baseY, 0);
        sp.def.tx = alignedStumpTile.x;
        sp.def.ty = alignedStumpTile.y;
        sp.sprite.x = sp.baseX;
        sp.sprite.y = sp.baseY;
        sp.sprite.alpha = 1;
        sp.maxHp = 2;
        sp.hp = 2;
        this.syncPropCollider(sp);
        const sh = this.envTextures.shadows.treeStump;
        if (sp.contactShadowSprite) {
          sp.contactShadowSprite.texture = sh.contactTexture;
          sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
          sp.contactShadowSprite.x = sp.baseX;
          sp.contactShadowSprite.y = sp.baseY;
        }
        if (sp.castShadowSprite) {
          sp.castShadowSprite.texture = sh.castTexture;
          sp.castShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
          sp.castShadowSprite.x = sp.baseX;
          sp.castShadowSprite.y = sp.baseY;
        }
        this.attachPropGrassFringe(sp, Math.round(sp.baseX * 3 + sp.baseY));
      } else {
        // Clearing stumps, fallen logs, berry bushes, planted saplings & young trees removes them cleanly!
        if (origKind === 'fallenLog') {
          drops.push({ itemId: 'timber_log', count: 3 });
          drops.push({ itemId: 'red_mushroom', count: 1 });
        } else if (origKind === 'berryBush') {
          drops.push({ itemId: 'wild_berries', count: 2 });
          drops.push({ itemId: 'timber_log', count: 1 });
        } else if (origKind === 'berryBushEmpty') {
          drops.push({ itemId: 'timber_log', count: 1 });
        } else if (origKind === 'plantedSapling') {
          drops.push({ itemId: 'tree_sapling', count: 1 });
        } else if (origKind === 'youngTree') {
          drops.push({ itemId: 'timber_log', count: 1 });
          drops.push({ itemId: 'tree_sapling', count: 1 });
        } else {
          drops.push({ itemId: 'timber_log', count: 1 });
        }
        this.removePropCleanly(sp);
      }
    }

    const dropTile = screenToTile(targetX, targetY, 0);
    return {
      hitWorldX,
      hitWorldY,
      felled,
      wasStump,
      clearedKind: origKind,
      drops,
      dropTx: dropTile.x,
      dropTy: dropTile.y,
    };
  }

  /** Registers or updates a building's doorway trigger (offline automatically while under construction!) */
  private refreshBuildingDoorway(sp: SpawnedProp): void {
    const idx = this.doorways.findIndex((d) => d.buildingId === sp.def.id);
    if (idx >= 0) this.doorways.splice(idx, 1);

    if (sp.def.kind === 'campTent') {
      const doorWorldX = sp.colX + 26;
      const doorWorldY = sp.colY + 12;
      const ret = screenToTile(sp.colX + 34, sp.colY + 20, 0);
      this.doorways.push({
        buildingId: sp.def.id,
        interiorId: 'camp-tent',
        label: 'Enter Tent',
        doorWorldX,
        doorWorldY,
        triggerRadiusPx: 34,
        returnTx: ret.x,
        returnTy: ret.y,
        returnFacing: 'SE',
      });
    } else if (sp.def.kind === 'largeTent') {
      const doorWorldX = sp.colX + 34;
      const doorWorldY = sp.colY + 15;
      const ret = screenToTile(sp.colX + 44, sp.colY + 24, 0);
      this.doorways.push({
        buildingId: sp.def.id,
        interiorId: 'large-tent',
        label: 'Enter Large Tent',
        doorWorldX,
        doorWorldY,
        triggerRadiusPx: 38,
        returnTx: ret.x,
        returnTy: ret.y,
        returnFacing: 'SE',
      });
    } else if (sp.def.kind === 'smallHouse') {
      const isSW = Boolean(sp.def.flipX);
      const doorWorldX = sp.colX + (isSW ? -42 : 42);
      const doorWorldY = sp.colY + 24;
      const ret = screenToTile(sp.colX + (isSW ? -56 : 56), sp.colY + 34, 0);
      this.doorways.push({
        buildingId: sp.def.id,
        interiorId: 'small-house',
        label: 'Enter Small House',
        doorWorldX,
        doorWorldY,
        triggerRadiusPx: 42,
        returnTx: ret.x,
        returnTy: ret.y,
        returnFacing: isSW ? 'SW' : 'SE',
      });
    }
  }

  /**
   * Validates placing a new building plan at integer isometric tile `(gridTx, gridTy)`:
   * - Must be within ~6.2 tiles of the player (Near-Player Placement Range)
   * - All solid & resource-bearing obstacles (trees, stumps, boulders, iron ore, berry bushes,
   *   mushrooms, fallen logs, water, camp structures & existing buildings/plans) strictly BLOCK placement!
   * - Only tiny cosmetic foliage (ferns/wildflowers & meadow grass tufts) auto-clear on placement.
   */
  validatePlanPlacement(
    defId: BuildingDefId,
    gridTx: number,
    gridTy: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
    farm?: FarmManager,
  ): PlacementValidation {
    const def = BUILDING_DEFS[defId];
    const tTarget = def.tiers[1] ?? def.tiers[0];
    const w = tTarget.footprintTiles.w;
    const h = tTarget.footprintTiles.h;
    const centerTx = gridTx + w / 2;
    const centerTy = gridTy + h / 2;

    const fail = (reason: string): PlacementValidation => ({
      valid: false,
      reason,
      gridTx,
      gridTy,
      centerTx,
      centerTy,
    });

    // 1. Near-player reach (~6.2 tiles)
    if (Math.hypot(centerTx - playerTx, centerTy - playerTy) > 6.2) {
      return fail('Too far — move closer');
    }

    // 2. Playable clearing & forest world bounds
    const centerScr = tileToScreen(centerTx, centerTy, 0);
    if (
      gridTx < 10 ||
      gridTy < 10 ||
      gridTx + w > this.width - 10 ||
      gridTy + h > this.height - 10 ||
      centerScr.x < this.cameraBounds.minX + 120 ||
      centerScr.x > this.cameraBounds.maxX - 120 ||
      centerScr.y < this.cameraBounds.minY + 120 ||
      centerScr.y > this.cameraBounds.maxY - 120
    ) {
      return fail('Out of buildable bounds');
    }

    // 3. Curved Forest Pond shoreline check (sample every tile center + corners of the footprint)
    const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
    for (let dy = 0; dy <= h; dy += 0.5) {
      for (let dx = 0; dx <= w; dx += 0.5) {
        const pt = tileToScreen(gridTx + dx, gridTy + dy, 0);
        if (Math.hypot((pt.x - pondPos.x) / 108, (pt.y - (pondPos.y - 2)) / 50) < 1.0) {
          return fail('Blocked by Pond');
        }
      }
    }

    // 4. Existing buildings & staked plans overlap check
    for (const inst of buildings.getAll()) {
      const bDef = BUILDING_DEFS[inst.defId];
      const bTier = bDef.tiers[Math.min(inst.tier, bDef.tiers.length - 1)];
      const bw = bTier.footprintTiles.w;
      const bh = bTier.footprintTiles.h;
      const bx0 = bDef.placeableOnGrid ? inst.tx : inst.tx - bw / 2;
      const by0 = bDef.placeableOnGrid ? inst.ty : inst.ty - bh / 2;
      if (gridTx < bx0 + bw + 0.3 && gridTx + w + 0.3 > bx0 && gridTy < by0 + bh + 0.3 && gridTy + h + 0.3 > by0) {
        return fail('Blocked by Building');
      }
    }

    // 5. ALL solid & resource-bearing props block until manually cleared (only cosmetic `fernFlowers` auto-clears!)
    const padTiles = 0.22;
    for (const sp of this.spawnedProps) {
      if (sp.removed || sp.def.kind === 'fernFlowers') continue;
      // Compute prop's exact tile position from its grounded socket (or def.tx/ty for non-colliding berry bushes/mushrooms)
      const pt = sp.colRx > 0 ? screenToTile(sp.colX, sp.colY, 0) : { x: sp.def.tx, y: sp.def.ty };
      const extraR = sp.colRx > 0 ? Math.max(0.35, sp.colRx / 46) : 0.45;
      if (
        pt.x >= gridTx - padTiles - extraR &&
        pt.x <= gridTx + w + padTiles + extraR &&
        pt.y >= gridTy - padTiles - extraR &&
        pt.y <= gridTy + h + padTiles + extraR
      ) {
        const k = sp.def.kind;
        if (k === 'forestOak' || k === 'forestWoodland' || k === 'forestPine' || k === 'cypressTree') {
          return fail('Blocked by Tree (chop with Axe)');
        }
        if (k === 'treeStump') return fail('Blocked by Stump (clear with Axe)');
        if (k === 'boulderCluster' || k === 'ironOreNode') return fail('Blocked by Rock / Ore (mine with Pickaxe)');
        if (k === 'mushrooms') return fail('Blocked by Mushrooms (forage with E)');
        if (k === 'berryBush' || k === 'berryBushEmpty' || k === 'fallenLog') {
          return fail('Blocked by Obstacle (clear with Axe)');
        }
        if (k === 'plantedSapling' || k === 'youngTree') return fail('Blocked by Sapling (clear with Axe)');
        return fail('Blocked by Camp Structure');
      }
    }

    // 6. Tilled farmland plots block building placement until cleared!
    if (farm) {
      for (let dy = 0; dy < h; dy++) {
        for (let dx = 0; dx < w; dx++) {
          if (farm.hasPlot(gridTx + dx, gridTy + dy)) {
            return fail('Blocked by Farmland (clear empty plot with Pickaxe)');
          }
        }
      }
    }

    return { valid: true, reason: 'Ready to Place', gridTx, gridTy, centerTx, centerTy };
  }

  /** Renders live tile-snapped isometric grid preview, near-player range ring, doorway arrow & ghost building! */
  updatePlacementPreview(
    active: boolean,
    defId: BuildingDefId | null,
    facing: BuildingFacing,
    mouseWorldX: number,
    mouseWorldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
    farm?: FarmManager,
  ): PlacementValidation | null {
    this.placementGridGfx.clear();
    if (!active || !defId) {
      this.placementGhostSprite.visible = false;
      return null;
    }

    const def = BUILDING_DEFS[defId];
    const tTarget = def.tiers[1] ?? def.tiers[0];
    const w = tTarget.footprintTiles.w;
    const h = tTarget.footprintTiles.h;

    const rawTile = screenToTile(mouseWorldX, mouseWorldY, 0);
    const gridTx = Math.floor(rawTile.x - w / 2 + 0.5);
    const gridTy = Math.floor(rawTile.y - h / 2 + 0.5);
    const check = this.validatePlanPlacement(defId, gridTx, gridTy, playerTx, playerTy, buildings, farm);

    // 1. Subtle near-player 6-tile placement range ellipse around hero
    const pScr = tileToScreen(playerTx, playerTy, 0);
    this.placementGridGfx
      .ellipse(pScr.x, pScr.y, 6.2 * 34, 6.2 * 17)
      .stroke({ color: 0xf5f2e0, width: 1, alpha: 0.24 });

    // 2. Subtle surrounding isometric tile grid right around cursor so snapping feels crisp!
    for (let gy = gridTy - 2; gy <= gridTy + h + 1; gy++) {
      for (let gx = gridTx - 2; gx <= gridTx + w + 1; gx++) {
        const a = tileToScreen(gx, gy, 0);
        const b = tileToScreen(gx + 1, gy, 0);
        const c = tileToScreen(gx + 1, gy + 1, 0);
        const d = tileToScreen(gx, gy + 1, 0);
        this.placementGridGfx
          .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
          .stroke({ color: 0xf5f2e0, width: 1, alpha: 0.14 });
      }
    }

    // 3. Highlighted WxH building footprint diamond (Emerald Green = valid, Crimson Red = blocked)
    const fillCol = check.valid ? 0x72a44c : 0xc24a44;
    const strokeCol = check.valid ? 0xb0d676 : 0xf08878;
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const a = tileToScreen(gridTx + dx, gridTy + dy, 0);
        const b = tileToScreen(gridTx + dx + 1, gridTy + dy, 0);
        const c = tileToScreen(gridTx + dx + 1, gridTy + dy + 1, 0);
        const d = tileToScreen(gridTx + dx, gridTy + dy + 1, 0);
        this.placementGridGfx
          .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
          .fill({ color: fillCol, alpha: 0.34 })
          .stroke({ color: strokeCol, width: 1, alpha: 0.85 });
      }
    }

    // 4. Crisp Doorway Direction Arrow pointing out SE or SW so orientation is unmistakable!
    const doorBase =
      facing === 'SE'
        ? tileToScreen(gridTx + w, gridTy + h / 2, 0)
        : tileToScreen(gridTx + w / 2, gridTy + h, 0);
    const doorTip =
      facing === 'SE'
        ? tileToScreen(gridTx + w + 0.85, gridTy + h / 2, 0)
        : tileToScreen(gridTx + w / 2, gridTy + h + 0.85, 0);
    const arrowLeft =
      facing === 'SE'
        ? tileToScreen(gridTx + w + 0.35, gridTy + h / 2 - 0.32, 0)
        : tileToScreen(gridTx + w / 2 + 0.32, gridTy + h + 0.35, 0);
    const arrowRight =
      facing === 'SE'
        ? tileToScreen(gridTx + w + 0.35, gridTy + h / 2 + 0.32, 0)
        : tileToScreen(gridTx + w / 2 - 0.32, gridTy + h + 0.35, 0);
    this.placementGridGfx
      .moveTo(doorBase.x, doorBase.y)
      .lineTo(doorTip.x, doorTip.y)
      .stroke({ color: 0xf6d878, width: 2, alpha: 0.95 });
    this.placementGridGfx
      .poly([doorTip.x, doorTip.y, arrowLeft.x, arrowLeft.y, arrowRight.x, arrowRight.y])
      .fill({ color: 0xf6d878, alpha: 0.95 });

    // 5. Translucent building ghost sprite showing exact visual size & SE/SW flip!
    const ghostTex = this.envTextures[tTarget.exteriorPropKind];
    const centerPos = tileToScreen(check.centerTx, check.centerTy, 0);
    this.placementGhostSprite.texture = ghostTex;
    this.placementGhostSprite.anchor.set(0.5, tTarget.exteriorPropKind === 'smallHouse' ? 0.86 : 0.92);
    this.placementGhostSprite.scale.set(facing === 'SW' ? -1 : 1, 1);
    this.placementGhostSprite.x = Math.round(centerPos.x);
    this.placementGhostSprite.y = Math.round(centerPos.y);
    this.placementGhostSprite.tint = check.valid ? 0xd8f8c4 : 0xff9a8a;
    this.placementGhostSprite.alpha = 0.62;
    this.placementGhostSprite.visible = true;

    return check;
  }

  /**
   * Validates planting a Tree Sapling on an isometric tile near the player:
   * - Within 4.0 tiles of the hero
   * - Open Highland `grass` or `moss` (never sandy camp dirt, stepping stones, or pond water)
   * - Clear of buildings, staked plans, trees, rocks, and other plants/obstacles
   */
  validateSaplingPlanting(
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
  ): SaplingValidation {
    const rawTile = screenToTile(worldX, worldY, 0);
    const tileTx = Math.floor(rawTile.x);
    const tileTy = Math.floor(rawTile.y);
    const centerTx = tileTx + 0.5;
    const centerTy = tileTy + 0.5;

    const fail = (reason: string): SaplingValidation => ({
      valid: false,
      reason,
      tileTx,
      tileTy,
      centerTx,
      centerTy,
    });

    if (Math.hypot(centerTx - playerTx, centerTy - playerTy) > 4.0) {
      return fail('Move closer to plant');
    }

    const centerPos = tileToScreen(centerTx, centerTy, 0);
    if (
      tileTx < 10 ||
      tileTy < 10 ||
      tileTx >= this.width - 10 ||
      tileTy >= this.height - 10 ||
      centerPos.x < this.cameraBounds.minX + 80 ||
      centerPos.x > this.cameraBounds.maxX - 80 ||
      centerPos.y < this.cameraBounds.minY + 80 ||
      centerPos.y > this.cameraBounds.maxY - 80
    ) {
      return fail('Out of plantable bounds');
    }

    const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
    if (Math.hypot((centerPos.x - pondPos.x) / 106, (centerPos.y - (pondPos.y - 2)) / 50) < 1.0) {
      return fail('Cannot plant in the pond');
    }

    const gKind = this.sampleGroundKind(centerPos.x, centerPos.y);
    if (gKind !== 'grass' && gKind !== 'moss') {
      return fail('Plant saplings on open grass or moss');
    }

    // Keep clear of buildings & staked building plans
    for (const inst of buildings.getAll()) {
      const bDef = BUILDING_DEFS[inst.defId];
      const bTier = bDef.tiers[Math.min(inst.tier, bDef.tiers.length - 1)];
      const bw = bTier.footprintTiles.w;
      const bh = bTier.footprintTiles.h;
      const bx0 = bDef.placeableOnGrid ? inst.tx : inst.tx - bw / 2;
      const by0 = bDef.placeableOnGrid ? inst.ty : inst.ty - bh / 2;
      if (centerTx >= bx0 - 0.35 && centerTx <= bx0 + bw + 0.35 && centerTy >= by0 - 0.35 && centerTy <= by0 + bh + 0.35) {
        return fail('Too close to a building or plan');
      }
    }

    // Keep clear of all other non-cosmetic props
    for (const sp of this.spawnedProps) {
      if (sp.removed || sp.def.kind === 'fernFlowers') continue;
      const pt = sp.colRx > 0 ? screenToTile(sp.colX, sp.colY, 0) : { x: sp.def.tx, y: sp.def.ty };
      const minDist = sp.colRx > 0 ? Math.max(0.7, sp.colRx / 34) : 0.72;
      if (Math.hypot(centerTx - pt.x, centerTy - pt.y) < minDist) {
        return fail('Space occupied by another plant or obstacle');
      }
    }

    return { valid: true, reason: 'Ready to Plant Sapling', tileTx, tileTy, centerTx, centerTy };
  }

  /** Renders live 1-tile isometric sapling planting preview when `Tree Sapling` is selected on Quickbar */
  updateSaplingPreview(
    active: boolean,
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
  ): SaplingValidation | null {
    this.placementGridGfx.clear();
    if (!active) {
      this.placementGhostSprite.visible = false;
      return null;
    }

    const check = this.validateSaplingPlanting(worldX, worldY, playerTx, playerTy, buildings);

    // Subtle 4-tile planting reach ring around hero
    const pScr = tileToScreen(playerTx, playerTy, 0);
    this.placementGridGfx
      .ellipse(pScr.x, pScr.y, 4.0 * 34, 4.0 * 17)
      .stroke({ color: 0xf5f2e0, width: 1, alpha: 0.18 });

    // Highlighted 1x1 isometric tile diamond (Emerald Green = plantable grass/moss, Crimson Red = invalid)
    const fillCol = check.valid ? 0x72a44c : 0xc24a44;
    const strokeCol = check.valid ? 0xb0d676 : 0xf08878;
    const a = tileToScreen(check.tileTx, check.tileTy, 0);
    const b = tileToScreen(check.tileTx + 1, check.tileTy, 0);
    const c = tileToScreen(check.tileTx + 1, check.tileTy + 1, 0);
    const d = tileToScreen(check.tileTx, check.tileTy + 1, 0);
    this.placementGridGfx
      .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
      .fill({ color: fillCol, alpha: 0.32 })
      .stroke({ color: strokeCol, width: 1, alpha: 0.88 });

    // Translucent planted sapling preview sprite seated on the tile center
    const centerPos = tileToScreen(check.centerTx, check.centerTy, 0);
    this.placementGhostSprite.texture = this.envTextures.plantedSapling;
    this.placementGhostSprite.anchor.set(0.5, 0.88);
    this.placementGhostSprite.scale.set(1, 1);
    this.placementGhostSprite.x = Math.round(centerPos.x);
    this.placementGhostSprite.y = Math.round(centerPos.y);
    this.placementGhostSprite.tint = check.valid ? 0xd8f8c4 : 0xff9a8a;
    this.placementGhostSprite.alpha = 0.72;
    this.placementGhostSprite.visible = true;

    return check;
  }

  /** Checks whether the hero is standing right beside the Forest Pond shoreline to refill their Watering Can */
  isNearPondShore(playerTx: number, playerTy: number): boolean {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
    return Math.hypot((pPos.x - pondPos.x) / 138, (pPos.y - (pondPos.y - 2)) / 70) <= 1.0;
  }

  /** Checks if a world point lies over the Forest Pond water */
  private isPointOverPond(wx: number, wy: number): boolean {
    const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
    return Math.hypot((wx - pondPos.x) / 106, (wy - (pondPos.y - 2)) / 50) < 1.0;
  }

  /** Validates Garden Hoe tilling, Watering Can watering/refill, or Crop Seed planting on a 1x1 isometric tile */
  validateFarmAction(
    mode: 'till' | 'water' | 'seed',
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
    farm: FarmManager,
  ): FarmActionValidation {
    const rawTile = screenToTile(worldX, worldY, 0);
    const tileTx = Math.floor(rawTile.x);
    const tileTy = Math.floor(rawTile.y);
    const centerTx = tileTx + 0.5;
    const centerTy = tileTy + 0.5;
    const centerPos = tileToScreen(centerTx, centerTy, 0);

    const fail = (reason: string): FarmActionValidation => ({
      valid: false,
      reason,
      tileTx,
      tileTy,
      centerTx,
      centerTy,
    });

    // Pond refill check takes priority when holding Watering Can near the Forest Pond!
    if (mode === 'water' && (this.isPointOverPond(worldX, worldY) || this.isNearPondShore(playerTx, playerTy))) {
      if (this.isNearPondShore(playerTx, playerTy) && !farm.hasPlot(tileTx, tileTy)) {
        return {
          valid: true,
          reason: 'Refill Watering Can at Pond',
          tileTx,
          tileTy,
          centerTx,
          centerTy,
          isPondRefill: true,
        };
      }
      if (this.isPointOverPond(worldX, worldY)) {
        return this.isNearPondShore(playerTx, playerTy)
          ? {
              valid: true,
              reason: 'Refill Watering Can at Pond',
              tileTx,
              tileTy,
              centerTx,
              centerTy,
              isPondRefill: true,
            }
          : fail('Walk closer to the pond to refill');
      }
    }

    if (Math.hypot(centerTx - playerTx, centerTy - playerTy) > 3.2) {
      return fail('Move closer to farm this tile');
    }

    if (mode === 'water') {
      if (!farm.hasPlot(tileTx, tileTy)) return fail('Water tilled farmland (or refill at Pond)');
      if (farm.waterCharges <= 0) return fail('Watering Can empty — refill at the Forest Pond!');
      return { valid: true, reason: 'Water Farmland', tileTx, tileTy, centerTx, centerTy };
    }

    if (mode === 'seed') {
      const plot = farm.getPlot(tileTx, tileTy);
      if (!plot) return fail('Till open grass with Garden Hoe (Key 5) first');
      if (plot.cropId) return fail('A crop is already growing here');
      return { valid: true, reason: 'Plant Crop Seeds', tileTx, tileTy, centerTx, centerTy };
    }

    // Mode: 'till' (Garden Hoe)
    if (farm.hasPlot(tileTx, tileTy)) {
      return fail('Soil already tilled');
    }
    if (
      tileTx < 10 ||
      tileTy < 10 ||
      tileTx >= this.width - 10 ||
      tileTy >= this.height - 10 ||
      centerPos.x < this.cameraBounds.minX + 80 ||
      centerPos.x > this.cameraBounds.maxX - 80 ||
      centerPos.y < this.cameraBounds.minY + 80 ||
      centerPos.y > this.cameraBounds.maxY - 80
    ) {
      return fail('Out of farmable bounds');
    }
    if (this.isPointOverPond(centerPos.x, centerPos.y)) {
      return fail('Cannot till the pond');
    }
    const gKind = this.sampleGroundKind(centerPos.x, centerPos.y);
    if (gKind !== 'grass' && gKind !== 'moss') {
      return fail('Till open grass or moss');
    }
    for (const inst of buildings.getAll()) {
      const bDef = BUILDING_DEFS[inst.defId];
      const bTier = bDef.tiers[Math.min(inst.tier, bDef.tiers.length - 1)];
      const bw = bTier.footprintTiles.w;
      const bh = bTier.footprintTiles.h;
      const bx0 = bDef.placeableOnGrid ? inst.tx : inst.tx - bw / 2;
      const by0 = bDef.placeableOnGrid ? inst.ty : inst.ty - bh / 2;
      if (centerTx >= bx0 - 0.25 && centerTx <= bx0 + bw + 0.25 && centerTy >= by0 - 0.25 && centerTy <= by0 + bh + 0.25) {
        return fail('Blocked by building or plan');
      }
    }
    for (const sp of this.spawnedProps) {
      if (sp.removed || sp.def.kind === 'fernFlowers') continue;
      const pt = sp.colRx > 0 ? screenToTile(sp.colX, sp.colY, 0) : { x: sp.def.tx, y: sp.def.ty };
      const minDist = sp.colRx > 0 ? Math.max(0.68, sp.colRx / 34) : 0.65;
      if (Math.hypot(centerTx - pt.x, centerTy - pt.y) < minDist) {
        return fail('Clear obstacle first');
      }
    }

    return { valid: true, reason: 'Till Soil', tileTx, tileTy, centerTx, centerTy };
  }

  /** Renders live 1-tile isometric highlight when holding Garden Hoe, Watering Can, or Crop Seeds */
  updateFarmPreview(
    active: boolean,
    mode: 'till' | 'water' | 'seed',
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
    farm: FarmManager,
  ): FarmActionValidation | null {
    this.placementGridGfx.clear();
    if (!active) {
      this.placementGhostSprite.visible = false;
      return null;
    }

    const check = this.validateFarmAction(mode, worldX, worldY, playerTx, playerTy, buildings, farm);
    const fillCol = check.isPondRefill ? 0x528c94 : check.valid ? 0x72a44c : 0xc24a44;
    const strokeCol = check.isPondRefill ? 0x92c8c8 : check.valid ? 0xb0d676 : 0xf08878;

    const a = tileToScreen(check.tileTx, check.tileTy, 0);
    const b = tileToScreen(check.tileTx + 1, check.tileTy, 0);
    const c = tileToScreen(check.tileTx + 1, check.tileTy + 1, 0);
    const d = tileToScreen(check.tileTx, check.tileTy + 1, 0);
    this.placementGridGfx
      .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
      .fill({ color: fillCol, alpha: 0.3 })
      .stroke({ color: strokeCol, width: 1, alpha: 0.88 });

    const centerPos = tileToScreen(check.centerTx, check.centerTy, 0);
    if (mode === 'till') {
      this.placementGhostSprite.texture = this.envTextures.soilDry;
      this.placementGhostSprite.anchor.set(0.5, 0.5);
      this.placementGhostSprite.scale.set(1, 1);
      this.placementGhostSprite.x = Math.round(centerPos.x);
      this.placementGhostSprite.y = Math.round(centerPos.y);
      this.placementGhostSprite.tint = check.valid ? 0xd8f8c4 : 0xff9a8a;
      this.placementGhostSprite.alpha = 0.56;
      this.placementGhostSprite.visible = true;
    } else if (mode === 'seed' && check.valid) {
      this.placementGhostSprite.texture = this.envTextures.cropSeeded;
      this.placementGhostSprite.anchor.set(0.5, 0.65);
      this.placementGhostSprite.scale.set(1, 1);
      this.placementGhostSprite.x = Math.round(centerPos.x);
      this.placementGhostSprite.y = Math.round(centerPos.y);
      this.placementGhostSprite.tint = 0xd8f8c4;
      this.placementGhostSprite.alpha = 0.78;
      this.placementGhostSprite.visible = true;
    } else {
      this.placementGhostSprite.visible = false;
    }

    return check;
  }

  /** Clears cosmetic ferns/tufts when tilling a new 1x1 farm bed */
  clearCosmeticAtTile(tileTx: number, tileTy: number): void {
    this.clearCosmeticFoliageInFootprint(tileTx, tileTy, 1, 1);
  }

  /** Finds the nearest Mature (Stage 3) crop within `[E]` harvest reach */
  findHarvestableCropNearby(playerTx: number, playerTy: number, farm: FarmManager): FarmPlotState | null {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    let best: FarmPlotState | null = null;
    let bestDist = Infinity;
    for (const plot of farm.getAllPlots()) {
      if (!plot.cropId || getCropStage(plot) < 3) continue;
      const cPos = tileToScreen(plot.tileTx + 0.5, plot.tileTy + 0.5, 0);
      const dist = Math.hypot(cPos.x - pPos.x, (cPos.y - pPos.y) * 2);
      if (dist <= 48 && dist < bestDist) {
        bestDist = dist;
        best = plot;
      }
    }
    return best;
  }

  /** Finds an empty tilled farmland tile right in front of the player (for Pickaxe untilling!) */
  findEmptyFarmPlotInFront(playerTx: number, playerTy: number, facing: FacingDir, farm: FarmManager): FarmPlotState | null {
    const dirVec: Record<FacingDir, { dx: number; dy: number }> = {
      SE: { dx: 1, dy: 0 },
      SW: { dx: 0, dy: 1 },
      NE: { dx: 0, dy: -1 },
      NW: { dx: -1, dy: 0 },
    };
    const f = dirVec[facing];
    const probeTx = Math.floor(playerTx + f.dx * 0.85);
    const probeTy = Math.floor(playerTy + f.dy * 0.85);
    const direct = farm.getPlot(probeTx, probeTy);
    if (direct && !direct.cropId) return direct;
    const under = farm.getPlot(Math.floor(playerTx), Math.floor(playerTy));
    if (under && !under.cropId) return under;
    return null;
  }

  /** Synchronizes all tilled soil bed sprites & 4-stage Y-sorted crop sprites with `FarmManager` */
  syncFarmVisuals(farm: FarmManager): void {
    const activeKeys = new Set<string>();

    for (const plot of farm.getAllPlots()) {
      const key = `${plot.tileTx},${plot.tileTy}`;
      activeKeys.add(key);

      const centerTx = plot.tileTx + 0.5;
      const centerTy = plot.tileTy + 0.5;
      const pos = tileToScreen(centerTx, centerTy, 0);
      const bx = Math.round(pos.x);
      const by = Math.round(pos.y);

      const soilTex = plot.wateredTimer > 0 ? this.envTextures.soilWet : this.envTextures.soilDry;
      let vis = this.farmPlotVisuals.get(key);
      if (!vis) {
        const soilSprite = new Sprite(soilTex);
        soilSprite.anchor.set(0.5, 0.5);
        soilSprite.x = bx;
        soilSprite.y = by;
        this.farmSoilLayer.addChild(soilSprite);
        vis = {
          tileTx: plot.tileTx,
          tileTy: plot.tileTy,
          soilSprite,
          isMature: false,
          baseX: bx,
          baseY: by,
          phase: hash2D(plot.tileTx, plot.tileTy, 733) * Math.PI * 2,
        };
        this.farmPlotVisuals.set(key, vis);
      } else {
        vis.soilSprite.texture = soilTex;
      }

      if (plot.cropId) {
        const stage = getCropStage(plot);
        const cropTex =
          stage === 0
            ? this.envTextures.cropSeeded
            : plot.cropId === 'turnip'
              ? this.envTextures.cropTurnip[stage - 1]
              : plot.cropId === 'wheat'
                ? this.envTextures.cropWheat[stage - 1]
                : this.envTextures.cropCarrot[stage - 1];
        if (!vis.cropSprite) {
          const cs = new Sprite(cropTex);
          cs.x = bx;
          cs.y = by + 3;
          cs.zIndex = isoDepth(centerTx, centerTy, 0, 14);
          this.objectLayer.addChild(cs);
          vis.cropSprite = cs;
        } else {
          vis.cropSprite.texture = cropTex;
        }
        vis.cropSprite.anchor.set(0.5, stage === 0 ? 0.62 : 0.86);
        vis.isMature = stage >= 3;
      } else if (vis.cropSprite) {
        this.objectLayer.removeChild(vis.cropSprite);
        vis.cropSprite.destroy();
        vis.cropSprite = undefined;
        vis.isMature = false;
      }
    }

    for (const [key, vis] of this.farmPlotVisuals) {
      if (!activeKeys.has(key)) {
        this.farmSoilLayer.removeChild(vis.soilSprite);
        vis.soilSprite.destroy();
        if (vis.cropSprite) {
          this.objectLayer.removeChild(vis.cropSprite);
          vis.cropSprite.destroy();
        }
        this.farmPlotVisuals.delete(key);
      }
    }
  }

  /** Validates placing a crafted Wooden Storage Chest (1×1 tile, near player, grass/moss/dirt/stones OK!) */
  validateChestPlacement(
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
    farm: FarmManager,
  ): SaplingValidation {
    const rawTile = screenToTile(worldX, worldY, 0);
    const tileTx = Math.floor(rawTile.x);
    const tileTy = Math.floor(rawTile.y);
    const centerTx = tileTx + 0.5;
    const centerTy = tileTy + 0.5;

    const fail = (reason: string): SaplingValidation => ({
      valid: false,
      reason,
      tileTx,
      tileTy,
      centerTx,
      centerTy,
    });

    if (Math.hypot(centerTx - playerTx, centerTy - playerTy) > 4.2) {
      return fail('Move closer to place chest');
    }

    const centerPos = tileToScreen(centerTx, centerTy, 0);
    if (
      tileTx < 10 ||
      tileTy < 10 ||
      tileTx >= this.width - 10 ||
      tileTy >= this.height - 10 ||
      centerPos.x < this.cameraBounds.minX + 80 ||
      centerPos.x > this.cameraBounds.maxX - 80 ||
      centerPos.y < this.cameraBounds.minY + 80 ||
      centerPos.y > this.cameraBounds.maxY - 80
    ) {
      return fail('Out of placeable bounds');
    }

    if (this.isPointOverPond(centerPos.x, centerPos.y)) {
      return fail('Cannot place in the pond');
    }

    if (farm.hasPlot(tileTx, tileTy)) {
      return fail('Blocked by tilled farmland');
    }

    for (const inst of buildings.getAll()) {
      const bDef = BUILDING_DEFS[inst.defId];
      const bTier = bDef.tiers[Math.min(inst.tier, bDef.tiers.length - 1)];
      const bw = bTier.footprintTiles.w;
      const bh = bTier.footprintTiles.h;
      const bx0 = bDef.placeableOnGrid ? inst.tx : inst.tx - bw / 2;
      const by0 = bDef.placeableOnGrid ? inst.ty : inst.ty - bh / 2;
      if (centerTx >= bx0 - 0.2 && centerTx <= bx0 + bw + 0.2 && centerTy >= by0 - 0.2 && centerTy <= by0 + bh + 0.2) {
        return fail('Blocked by building or plan');
      }
    }

    for (const sp of this.spawnedProps) {
      if (sp.removed || sp.def.kind === 'fernFlowers') continue;
      const pt = sp.colRx > 0 ? screenToTile(sp.colX, sp.colY, 0) : { x: sp.def.tx, y: sp.def.ty };
      const minDist = sp.colRx > 0 ? Math.max(0.7, sp.colRx / 34) : 0.65;
      if (Math.hypot(centerTx - pt.x, centerTy - pt.y) < minDist) {
        return fail('Space occupied by obstacle');
      }
    }

    return { valid: true, reason: 'Ready to Place Chest', tileTx, tileTy, centerTx, centerTy };
  }

  /** Renders live 1-tile isometric preview when holding a crafted Wooden Storage Chest */
  updateChestPreview(
    active: boolean,
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
    farm: FarmManager,
  ): SaplingValidation | null {
    this.placementGridGfx.clear();
    if (!active) {
      this.placementGhostSprite.visible = false;
      return null;
    }

    const check = this.validateChestPlacement(worldX, worldY, playerTx, playerTy, buildings, farm);
    const fillCol = check.valid ? 0x72a44c : 0xc24a44;
    const strokeCol = check.valid ? 0xb0d676 : 0xf08878;

    const a = tileToScreen(check.tileTx, check.tileTy, 0);
    const b = tileToScreen(check.tileTx + 1, check.tileTy, 0);
    const c = tileToScreen(check.tileTx + 1, check.tileTy + 1, 0);
    const d = tileToScreen(check.tileTx, check.tileTy + 1, 0);
    this.placementGridGfx
      .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
      .fill({ color: fillCol, alpha: 0.3 })
      .stroke({ color: strokeCol, width: 1, alpha: 0.88 });

    const centerPos = tileToScreen(check.centerTx, check.centerTy, 0);
    this.placementGhostSprite.texture = this.envTextures.storageChest;
    this.placementGhostSprite.anchor.set(0.5, 0.92);
    this.placementGhostSprite.scale.set(1, 1);
    this.placementGhostSprite.x = Math.round(centerPos.x);
    this.placementGhostSprite.y = Math.round(centerPos.y);
    this.placementGhostSprite.tint = check.valid ? 0xd8f8c4 : 0xff9a8a;
    this.placementGhostSprite.alpha = 0.72;
    this.placementGhostSprite.visible = true;

    return check;
  }

  /** Synchronizes all placed overworld Wooden Storage Chests (sprites, colliders, shadows & grass fringes!) */
  syncStorageVisuals(storage: StorageManager): void {
    const chests = storage.getOverworldChests();
    const activeIds = new Set(chests.map((c) => c.id));

    // Remove picked-up / deleted chests cleanly
    for (let i = this.spawnedProps.length - 1; i >= 0; i--) {
      const sp = this.spawnedProps[i];
      if (sp.def.kind !== 'storageChest' && sp.def.kind !== 'banditTreasureChest') continue;
      if (!activeIds.has(sp.def.id)) {
        this.objectLayer.removeChild(sp.sprite);
        if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
        if (sp.castShadowSprite) this.shadowLayer.removeChild(sp.castShadowSprite);
        if (sp.grassFringeSprite) {
          this.objectLayer.removeChild(sp.grassFringeSprite);
          sp.grassFringeSprite.destroy();
        }
        this.spawnedProps.splice(i, 1);
        const pIdx = this.props.findIndex((p) => p.id === sp.def.id);
        if (pIdx >= 0) this.props.splice(pIdx, 1);
      }
    }

    // Spawn any newly placed overworld chests (all 4 Bandit Camp & Fortress loot chests get the ornate iron-banded loot sprite!)
    for (const chest of chests) {
      if (this.spawnedProps.some((sp) => sp.def.id === chest.id && !sp.removed)) continue;
      this.clearCosmeticFoliageInFootprint(Math.floor(chest.tx), Math.floor(chest.ty), 1, 1);
      const isBanditLoot = isBanditLootChestId(chest.id);
      this.spawnDynamicBuildingProp({
        id: chest.id,
        kind: isBanditLoot ? 'banditTreasureChest' : 'storageChest',
        tx: chest.tx,
        ty: chest.ty,
        anchorX: 0.5,
        anchorY: isBanditLoot ? 0.88 : 0.92,
        depthBias: 16,
      });
    }
  }

  /** Finds the nearest placed overworld Wooden Storage Chest within `[E]` interact reach */
  findNearbyStorageChest(playerTx: number, playerTy: number, storage: StorageManager): StorageChest | null {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    let best: StorageChest | null = null;
    let bestDist = Infinity;
    for (const chest of storage.getOverworldChests()) {
      const sp = this.spawnedProps.find((p) => p.def.id === chest.id && !p.removed);
      const cx = sp ? sp.colX : tileToScreen(chest.tx, chest.ty, 0).x;
      const cy = sp ? sp.colY : tileToScreen(chest.tx, chest.ty, 0).y;
      const dist = Math.hypot(cx - pPos.x, (cy - pPos.y) * 2);
      if (dist <= 52 && dist < bestDist) {
        bestDist = dist;
        best = chest;
      }
    }
    return best;
  }

  /** Checks whether the hero is standing right beside the Campfire for `[E] Campfire Cooking & Smelting` */
  findNearbyCampfire(playerTx: number, playerTy: number): boolean {
    const sp = this.spawnedProps.find((p) => p.def.id === 'camp-fire' && !p.removed);
    if (!sp) return false;
    const pPos = tileToScreen(playerTx, playerTy, 0);
    return Math.hypot(sp.colX - pPos.x, (sp.colY - pPos.y) * 2) <= 58;
  }

  /** Checks whether the hero is standing beside the rustic Town Task Board (`[E] Open Town Task Board`) */
  findNearbyTaskBoard(playerTx: number, playerTy: number): boolean {
    const sp = this.spawnedProps.find((p) => p.def.id === 'town-task-board' && !p.removed);
    if (!sp) return false;
    const pPos = tileToScreen(playerTx, playerTy, 0);
    return Math.hypot(sp.colX - pPos.x, (sp.colY - pPos.y) * 2) <= 62;
  }

  /** Checks whether the hero is standing right in front of or behind the NE Bandit Fortress Gate (`[E] Open / Close Gate`) */
  findNearbyBanditGate(playerTx: number, playerTy: number): boolean {
    return Math.hypot(playerTx - 96.0, playerTy - 43.0) <= 2.35;
  }

  /** Swings the NE Bandit Fortress Gate between Closed (solid) and Open (walkable archway) */
  setBanditGateOpen(open: boolean): void {
    this.banditGateOpen = open;
    const desiredKind: PropDef['kind'] = open ? 'banditGateOpen' : 'banditGateClosed';
    const def = this.props.find((p) => p.id === 'bandit-fortress-gate');
    if (def) def.kind = desiredKind;
    const sp = this.spawnedProps.find((p) => p.def.id === 'bandit-fortress-gate');
    if (sp) {
      sp.def.kind = desiredKind;
      sp.sprite.texture = this.envTextures[desiredKind];
      const shAsset = this.envTextures.shadows[desiredKind];
      if (sp.castShadowSprite) {
        sp.castShadowSprite.texture = shAsset.castTexture;
        sp.castShadowSprite.pivot.set(shAsset.pivotX, shAsset.pivotY);
      }
      if (sp.contactShadowSprite) {
        sp.contactShadowSprite.texture = shAsset.contactTexture;
        sp.contactShadowSprite.pivot.set(shAsset.pivotX, shAsset.pivotY);
      }
    }
  }

  toggleBanditGate(): boolean {
    this.setBanditGateOpen(!this.banditGateOpen);
    return this.banditGateOpen;
  }

  /** Synchronizes persistent Dropped Travel Packs left behind on player defeat for corpse-run recovery */
  syncDroppedPackVisuals(packs: readonly DroppedPackRecord[]): void {
    const activeIds = new Set(packs.map((p) => p.id));
    for (const [id, vis] of this.droppedPackVisuals) {
      if (!activeIds.has(id)) {
        this.objectLayer.removeChild(vis.sprite);
        vis.sprite.destroy();
        this.droppedPackVisuals.delete(id);
      }
    }
    for (const pack of packs) {
      const existing = this.droppedPackVisuals.get(pack.id);
      if (existing) {
        existing.sprite.texture = this.envTextures.droppedPack;
        continue;
      }
      const pos = tileToScreen(pack.tx, pack.ty, 0);
      const bx = Math.round(pos.x);
      const by = Math.round(pos.y);
      const spr = new Sprite(this.envTextures.droppedPack);
      spr.anchor.set(0.5, 0.85);
      spr.x = bx;
      spr.y = by;
      spr.zIndex = isoDepth(pack.tx, pack.ty, 0, 16);
      this.objectLayer.addChild(spr);
      this.droppedPackVisuals.set(pack.id, {
        sprite: spr,
        baseX: bx,
        baseY: by,
        phase: hash2D(bx, by, 911) * Math.PI * 2,
      });
    }
  }

  /** Finds the nearest Dropped Travel Pack within `[E]` recovery reach */
  findNearbyDroppedPack(playerTx: number, playerTy: number, packs: readonly DroppedPackRecord[]): DroppedPackRecord | null {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    let best: DroppedPackRecord | null = null;
    let bestDist = Infinity;
    for (const pack of packs) {
      const pos = tileToScreen(pack.tx, pack.ty, 0);
      const dist = Math.hypot(pos.x - pPos.x, (pos.y - pPos.y) * 2);
      if (dist <= 52 && dist < bestDist) {
        bestDist = dist;
        best = pack;
      }
    }
    return best;
  }

  /** Helper returning the display name of a crop for HUD prompts/toasts */
  getCropDisplayName(plot: FarmPlotState): string {
    return plot.cropId ? CROP_DEFS[plot.cropId].name : 'Crop';
  }

  /** Plants a live Tree Sapling on the overworld that grows organically into a mature choppable tree! */
  plantSapling(centerTx: number, centerTy: number): { worldX: number; worldY: number } {
    this.clearCosmeticFoliageInFootprint(Math.floor(centerTx), Math.floor(centerTy), 1, 1);

    const def: PropDef = {
      id: `planted-sapling-${this.nextSaplingId++}`,
      kind: 'plantedSapling',
      tx: centerTx,
      ty: centerTy,
      anchorX: 0.5,
      anchorY: 0.88,
      depthBias: 8,
    };
    this.props.push(def);

    const spr = new Sprite(this.envTextures.plantedSapling);
    spr.anchor.set(def.anchorX, def.anchorY);
    const pos = tileToScreen(def.tx, def.ty, 0);
    const bx = Math.round(pos.x);
    const by = Math.round(pos.y);
    spr.x = bx;
    spr.y = by;
    spr.zIndex = isoDepth(def.tx, def.ty, 0, def.depthBias ?? 0);
    this.objectLayer.addChild(spr);

    const sh = this.envTextures.shadows.plantedSapling;
    const castShadowSprite = new Sprite(sh.castTexture);
    castShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
    castShadowSprite.x = bx;
    castShadowSprite.y = by;
    this.shadowLayer.addChild(castShadowSprite);

    const contactShadowSprite = new Sprite(sh.contactTexture);
    contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
    contactShadowSprite.x = bx;
    contactShadowSprite.y = by;
    this.shadowLayer.addChild(contactShadowSprite);

    const sp: SpawnedProp = {
      def,
      sprite: spr,
      contactShadowSprite,
      castShadowSprite,
      baseX: bx,
      baseY: by,
      colX: bx,
      colY: by,
      colRx: 0,
      colRy: 0,
      hp: 1,
      maxHp: 1,
      shakeTimer: 0.18,
      berryRegrowTimer: 0,
      growthTimer: 25,
      removed: false,
    };
    this.syncPropCollider(sp);
    this.attachPropGrassFringe(sp, Math.round(bx * 7 + by));
    this.spawnedProps.push(sp);
    return { worldX: bx, worldY: by - 4 };
  }

  /** Upgrades a planted sapling -> youngTree -> mature choppable woodland/oak tree cleanly in-place */
  private advanceSaplingGrowth(sp: SpawnedProp): void {
    if (sp.def.kind === 'plantedSapling') {
      sp.def.kind = 'youngTree';
      sp.def.anchorX = 0.5;
      sp.def.anchorY = 0.93;
      sp.sprite.texture = this.envTextures.youngTree;
      sp.sprite.anchor.set(0.5, 0.93);
      sp.maxHp = 2;
      sp.hp = 2;
      sp.growthTimer = 25;
      sp.shakeTimer = 0.2;
    } else if (sp.def.kind === 'youngTree') {
      const idNum = parseInt(sp.def.id.replace(/\D+/g, ''), 10) || 0;
      const matureKind: PropDef['kind'] = idNum % 2 === 0 ? 'forestOak' : 'forestWoodland';
      sp.def.kind = matureKind;
      sp.def.anchorX = 0.48;
      sp.def.anchorY = 0.95;
      sp.def.occluder = true;
      sp.def.occludeBox =
        matureKind === 'forestOak'
          ? { dx: -50, dy: -120, w: 100, h: 96 }
          : { dx: -46, dy: -106, w: 92, h: 84 };
      sp.sprite.texture = this.envTextures[matureKind];
      sp.sprite.anchor.set(0.48, 0.95);
      sp.maxHp = 3;
      sp.hp = 3;
      sp.growthTimer = 0;
      sp.shakeTimer = 0.24;
    } else {
      return;
    }

    const sh = this.envTextures.shadows[sp.def.kind];
    if (sp.contactShadowSprite) {
      sp.contactShadowSprite.texture = sh.contactTexture;
      sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
      sp.contactShadowSprite.x = sp.baseX;
      sp.contactShadowSprite.y = sp.baseY;
    }
    if (sp.castShadowSprite) {
      sp.castShadowSprite.texture = sh.castTexture;
      sp.castShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
      sp.castShadowSprite.x = sp.baseX;
      sp.castShadowSprite.y = sp.baseY;
    }
    this.syncPropCollider(sp);
    if (sp.colRy > 0) {
      const footTile = screenToTile(sp.colX, sp.colY, 0);
      sp.sprite.zIndex = isoDepth(footTile.x, footTile.y, 0, sp.def.depthBias ?? 0);
    }
    this.attachPropGrassFringe(sp, Math.round(sp.baseX * 7 + sp.baseY));
  }

  /** Draws crisp 1x pixel-art wooden corner stakes, taut rope perimeter & doorway marker for all unbuilt plans */
  private redrawStakedPlans(): void {
    this.stakedPlanLayer.clear();
    for (const plan of this.placedPlans.values()) {
      const p0 = tileToScreen(plan.gridTx, plan.gridTy, 0);
      const p1 = tileToScreen(plan.gridTx + plan.w, plan.gridTy, 0);
      const p2 = tileToScreen(plan.gridTx + plan.w, plan.gridTy + plan.h, 0);
      const p3 = tileToScreen(plan.gridTx, plan.gridTy + plan.h, 0);

      // Soft foundation blueprint pad on the ground (walkable!)
      this.stakedPlanLayer
        .poly([p0.x, p0.y, p1.x, p1.y, p2.x, p2.y, p3.x, p3.y])
        .fill({ color: PALETTE.dirtBase, alpha: 0.32 })
        .stroke({ color: PALETTE.plasterLight, width: 1, alpha: 0.85 });

      // Inner taut rope line
      this.stakedPlanLayer
        .moveTo(p0.x, p0.y - 4)
        .lineTo(p1.x, p1.y - 4)
        .lineTo(p2.x, p2.y - 4)
        .lineTo(p3.x, p3.y - 4)
        .lineTo(p0.x, p0.y - 4)
        .stroke({ color: PALETTE.dirtLight, width: 1, alpha: 0.9 });

      // 4 crisp 1x pixel wooden corner stakes with grounded shadow
      for (const c of [p0, p1, p2, p3]) {
        const sx = Math.round(c.x);
        const sy = Math.round(c.y);
        this.stakedPlanLayer.rect(sx - 1, sy, 4, 2).fill({ color: PALETTE.ink, alpha: 0.5 });
        this.stakedPlanLayer.rect(sx - 1, sy - 7, 3, 8).fill({ color: PALETTE.ink });
        this.stakedPlanLayer.rect(sx, sy - 6, 1, 6).fill({ color: PALETTE.woodLight });
      }

      // Doorway threshold marker on SE or SW front edge
      const dm =
        plan.facing === 'SE'
          ? tileToScreen(plan.gridTx + plan.w, plan.gridTy + plan.h / 2, 0)
          : tileToScreen(plan.gridTx + plan.w / 2, plan.gridTy + plan.h, 0);
      this.stakedPlanLayer
        .rect(Math.round(dm.x - 4), Math.round(dm.y - 1), 8, 3)
        .fill({ color: PALETTE.amberBase, alpha: 0.85 });
    }
  }

  /** Auto-clears ONLY non-resource cosmetic foliage (ferns & grass tufts) inside a newly placed plan */
  private clearCosmeticFoliageInFootprint(gridTx: number, gridTy: number, w: number, h: number): void {
    for (const sp of this.spawnedProps) {
      if (sp.removed || sp.def.kind !== 'fernFlowers') continue;
      if (sp.def.tx >= gridTx - 0.3 && sp.def.tx <= gridTx + w + 0.3 && sp.def.ty >= gridTy - 0.3 && sp.def.ty <= gridTy + h + 0.3) {
        sp.removed = true;
        this.removedPropIds.add(sp.def.id);
        this.objectLayer.removeChild(sp.sprite);
        if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
        if (sp.castShadowSprite) this.shadowLayer.removeChild(sp.castShadowSprite);
      }
    }
    for (let i = this.meadowTufts.length - 1; i >= 0; i--) {
      const t = this.meadowTufts[i];
      const tile = screenToTile(t.baseX, t.baseY, 0);
      if (tile.x >= gridTx - 0.15 && tile.x <= gridTx + w + 0.15 && tile.y >= gridTy - 0.15 && tile.y <= gridTy + h + 0.15) {
        this.objectLayer.removeChild(t.sprite);
        this.meadowTufts.splice(i, 1);
      }
    }
  }

  /** Registers a newly placed building plan on the ground (walkable wooden stakes + rope boundary!) */
  placeBuildingPlanVisual(inst: BuildingInstance, buildings: BuildingManager): void {
    const tNext = buildings.getNextTierDef(inst) ?? buildings.getCurrentTierDef(inst);
    const w = tNext.footprintTiles.w;
    const h = tNext.footprintTiles.h;
    this.clearCosmeticFoliageInFootprint(inst.tx, inst.ty, w, h);
    this.placedPlans.set(inst.id, {
      id: inst.id,
      defId: inst.defId,
      gridTx: inst.tx,
      gridTy: inst.ty,
      w,
      h,
      facing: inst.facing,
    });
    this.redrawStakedPlans();
  }

  /** Removes a cancelled/deleted building plan (and its scaffolding/prop if any) cleanly from the map */
  removeBuildingPlanVisual(buildingId: string): void {
    this.placedPlans.delete(buildingId);
    this.buildingProgress.delete(buildingId);
    this.redrawStakedPlans();

    const pIdx = this.props.findIndex((p) => p.id === buildingId);
    if (pIdx >= 0) this.props.splice(pIdx, 1);

    const spIdx = this.spawnedProps.findIndex((p) => p.def.id === buildingId);
    if (spIdx >= 0) {
      const sp = this.spawnedProps[spIdx];
      sp.removed = true;
      this.objectLayer.removeChild(sp.sprite);
      if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
      if (sp.castShadowSprite) this.shadowLayer.removeChild(sp.castShadowSprite);
      if (sp.glowSprite) this.glowLayer.removeChild(sp.glowSprite);
      if (sp.grassFringeSprite) {
        this.objectLayer.removeChild(sp.grassFringeSprite);
        sp.grassFringeSprite.destroy();
      }
      this.spawnedProps.splice(spIdx, 1);
    }

    const dIdx = this.doorways.findIndex((d) => d.buildingId === buildingId);
    if (dIdx >= 0) this.doorways.splice(dIdx, 1);
  }

  /**
   * Organically blends a weathered dirt foundation & stone doorstep pad underneath a completed
   * permanent building (e.g. Small House) and re-bakes the seamless terrain!
   */
  private blendPermanentBuildingGround(inst: BuildingInstance, buildings: BuildingManager): void {
    if (this.blendedBuildings.has(inst.id)) return;
    this.blendedBuildings.add(inst.id);

    const tier = buildings.getCurrentTierDef(inst);
    const w = tier.footprintTiles.w;
    const h = tier.footprintTiles.h;
    const gx0 = Math.floor(inst.tx);
    const gy0 = Math.floor(inst.ty);

    // Stamp weathered dirt yard directly beneath the foundation
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = gx0 + dx;
        const ty = gy0 + dy;
        if (tx >= 0 && ty >= 0 && tx < this.width && ty < this.height) {
          this.tiles[ty][tx].kind = 'dirt';
        }
      }
    }

    // Stamp weathered stepping stones right outside the SE or SW front doorway!
    const doorPads: Array<[number, number]> =
      inst.facing === 'SE'
        ? [
            [gx0 + w, gy0 + Math.floor(h / 2)],
            [gx0 + w, gy0 + Math.floor(h / 2) + 1],
          ]
        : [
            [gx0 + Math.floor(w / 2), gy0 + h],
            [gx0 + Math.floor(w / 2) + 1, gy0 + h],
          ];
    for (const [tx, ty] of doorPads) {
      if (tx >= 0 && ty >= 0 && tx < this.width && ty < this.height) {
        this.tiles[ty][tx].kind = 'stones';
      }
    }
  }

  /** Spawns a brand-new dynamic building prop (e.g. scaffolding for a newly started Small House plan!) */
  private spawnDynamicBuildingProp(def: PropDef): SpawnedProp {
    this.props.push(def);
    const tex = this.envTextures[def.kind];
    const spr = new Sprite(tex);
    spr.anchor.set(def.anchorX, def.anchorY);
    if (def.flipX) spr.scale.x = -1;
    const pos = tileToScreen(def.tx, def.ty, 0);
    const bx = Math.round(pos.x);
    const by = Math.round(pos.y);
    spr.x = bx;
    spr.y = by;
    this.objectLayer.addChild(spr);

    const sh = this.envTextures.shadows[def.kind];
    const castShadowSprite = new Sprite(sh.castTexture);
    castShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
    if (def.flipX) castShadowSprite.scale.x = -1;
    castShadowSprite.x = bx;
    castShadowSprite.y = by;
    this.shadowLayer.addChild(castShadowSprite);

    const contactShadowSprite = new Sprite(sh.contactTexture);
    contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
    if (def.flipX) contactShadowSprite.scale.x = -1;
    contactShadowSprite.x = bx;
    contactShadowSprite.y = by;
    this.shadowLayer.addChild(contactShadowSprite);

    const sp: SpawnedProp = {
      def,
      sprite: spr,
      contactShadowSprite,
      castShadowSprite,
      baseX: bx,
      baseY: by,
      colX: bx,
      colY: by,
      colRx: 0,
      colRy: 0,
      hp: 0,
      maxHp: 0,
      shakeTimer: 0,
      berryRegrowTimer: 0,
      growthTimer: 0,
      removed: false,
    };
    this.syncPropCollider(sp);
    if (sp.colRy > 0) {
      const footTile = screenToTile(sp.colX, sp.colY, 0);
      spr.zIndex = isoDepth(footTile.x, footTile.y, 0, def.depthBias ?? 0);
    }
    this.attachPropGrassFringe(sp, Math.round(bx * 5 + by));
    this.spawnedProps.push(sp);
    return sp;
  }

  /**
   * Synchronizes a building's live visual state (staked plan -> timber scaffolding -> completed tier sprite,
   * collider, ground shadows, glow mask, foreground grass fringe, doorway & organic terrain blending!).
   */
  syncBuildingVisual(inst: BuildingInstance, buildings: BuildingManager): boolean {
    this.buildingProgress.set(inst.id, {
      workDone: inst.workDone,
      workRequired: inst.workRequired,
      isBuilding: inst.state === 'building',
    });

    const bDef = BUILDING_DEFS[inst.defId];
    const curTier = buildings.getCurrentTierDef(inst);

    // Case 1: Grid-placed unbuilt plan awaiting materials (`tier === 0 && state === 'supplying'`)
    if (bDef.placeableOnGrid && inst.tier === 0 && inst.state === 'supplying') {
      // If reverting from cancelled scaffolding back to staked plan, remove the scaffolding prop
      const existing = this.spawnedProps.find((p) => p.def.id === inst.id);
      if (existing) this.removeBuildingPlanVisual(inst.id);
      this.placeBuildingPlanVisual(inst, buildings);
      return false;
    }

    // Remove staked plan lines once scaffolding or completed building is up
    if (this.placedPlans.has(inst.id)) {
      this.placedPlans.delete(inst.id);
      this.redrawStakedPlans();
    }

    const desiredKind: PropDef['kind'] =
      inst.state === 'building' ? 'constructionScaffolding' : curTier.exteriorPropKind;
    const wantFlipX = (desiredKind === 'smallHouse' || desiredKind === 'workbench') && inst.facing === 'SW';
    const wantAnchorX = desiredKind === 'campTent' ? 0.48 : 0.5;
    const wantAnchorY = desiredKind === 'smallHouse' ? 0.86 : 0.92;

    let sp = this.spawnedProps.find((p) => p.def.id === inst.id);
    if (!sp) {
      const tFoot = (buildings.getNextTierDef(inst) ?? curTier).footprintTiles;
      const centerTx = bDef.placeableOnGrid ? inst.tx + tFoot.w / 2 : inst.tx;
      const centerTy = bDef.placeableOnGrid ? inst.ty + tFoot.h / 2 : inst.ty;
      sp = this.spawnDynamicBuildingProp({
        id: inst.id,
        kind: desiredKind,
        tx: centerTx,
        ty: centerTy,
        anchorX: wantAnchorX,
        anchorY: wantAnchorY,
        flipX: wantFlipX,
        depthBias: desiredKind === 'smallHouse' ? 140 : 110,
        occluder: desiredKind !== 'constructionScaffolding',
        occludeBox: desiredKind === 'smallHouse' ? { dx: -96, dy: -158, w: 192, h: 122 } : undefined,
      });
    }

    let needsTerrainRebake = false;
    if (desiredKind === 'smallHouse' && inst.tier >= 1 && inst.state === 'active' && !this.blendedBuildings.has(inst.id)) {
      this.blendPermanentBuildingGround(inst, buildings);
      needsTerrainRebake = true;
    }

    if (sp.def.kind !== desiredKind || Boolean(sp.def.flipX) !== wantFlipX) {
      sp.def.kind = desiredKind;
      sp.def.anchorX = wantAnchorX;
      sp.def.anchorY = wantAnchorY;
      sp.def.flipX = wantFlipX;
      sp.def.depthBias = desiredKind === 'smallHouse' ? 140 : 110;
      sp.def.occluder = desiredKind !== 'constructionScaffolding';
      sp.def.occludeBox =
        desiredKind === 'smallHouse'
          ? { dx: -96, dy: -158, w: 192, h: 122 }
          : desiredKind === 'largeTent'
            ? { dx: -70, dy: -108, w: 140, h: 86 }
            : desiredKind === 'campTent'
              ? { dx: -56, dy: -82, w: 112, h: 66 }
              : undefined;

      sp.sprite.texture = this.envTextures[desiredKind];
      sp.sprite.anchor.set(sp.def.anchorX, sp.def.anchorY);
      sp.sprite.scale.x = wantFlipX ? -1 : 1;
      sp.sprite.alpha = 1;

      if (sp.glowSprite) {
        this.glowLayer.removeChild(sp.glowSprite);
        sp.glowSprite = undefined;
      }
      if (desiredKind === 'campTent' || desiredKind === 'largeTent' || desiredKind === 'smallHouse') {
        const gTex =
          desiredKind === 'smallHouse'
            ? this.envTextures.smallHouseGlow
            : desiredKind === 'largeTent'
              ? this.envTextures.largeTentGlow
              : this.envTextures.campTentGlow;
        const g = new Sprite(gTex);
        g.anchor.set(sp.def.anchorX, sp.def.anchorY);
        g.scale.x = wantFlipX ? -1 : 1;
        g.x = sp.baseX;
        g.y = sp.baseY;
        g.blendMode = 'add';
        g.alpha = 0;
        this.glowLayer.addChild(g);
        sp.glowSprite = g;
      }

      const sh = this.envTextures.shadows[desiredKind];
      if (sp.contactShadowSprite) {
        sp.contactShadowSprite.texture = sh.contactTexture;
        sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
        sp.contactShadowSprite.scale.x = wantFlipX ? -1 : 1;
        sp.contactShadowSprite.x = sp.baseX;
        sp.contactShadowSprite.y = sp.baseY;
      }
      if (sp.castShadowSprite) {
        sp.castShadowSprite.texture = sh.castTexture;
        sp.castShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
        sp.castShadowSprite.scale.x = wantFlipX ? -1 : 1;
        sp.castShadowSprite.x = sp.baseX;
        sp.castShadowSprite.y = sp.baseY;
      }

      this.syncPropCollider(sp);
      if (sp.colRy > 0) {
        const footTile = screenToTile(sp.colX, sp.colY, 0);
        sp.sprite.zIndex = isoDepth(footTile.x, footTile.y, 0, sp.def.depthBias ?? 0);
      }
      this.attachPropGrassFringe(sp, Math.round(sp.baseX * 5 + sp.baseY));
    }

    this.refreshBuildingDoorway(sp);
    return needsTerrainRebake;
  }

  /** Finds a nearby building OR placed staked plan (for `[E] Supply Plan` / `[U] Upgrade` / `[E] Inspect Build Site`) */
  findNearbyBuilding(playerTx: number, playerTy: number, buildings: BuildingManager): { id: string; worldX: number; worldY: number } | null {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    let best: { id: string; worldX: number; worldY: number } | null = null;
    let bestDist = Infinity;

    for (const inst of buildings.getAll()) {
      const sp = this.spawnedProps.find((p) => p.def.id === inst.id && !p.removed);
      if (sp) {
        const rx = Math.max(24, sp.colRx) + 36;
        const ry = Math.max(12, sp.colRy) + 22;
        const normD = Math.hypot((pPos.x - sp.colX) / rx, (pPos.y - sp.colY) / ry);
        if (normD <= 1.0 && normD < bestDist) {
          bestDist = normD;
          best = { id: inst.id, worldX: sp.colX, worldY: sp.colY - 22 };
        }
        continue;
      }
      const plan = this.placedPlans.get(inst.id);
      if (plan) {
        const cPos = tileToScreen(plan.gridTx + plan.w / 2, plan.gridTy + plan.h / 2, 0);
        const rx = plan.w * 24 + 28;
        const ry = plan.h * 12 + 18;
        const normD = Math.hypot((pPos.x - cPos.x) / rx, (pPos.y - cPos.y) / ry);
        if (normD <= 1.0 && normD < bestDist) {
          bestDist = normD;
          best = { id: inst.id, worldX: cPos.x, worldY: cPos.y - 12 };
        }
      }
    }
    return best;
  }

  /** Finds an actively building scaffolding site within Hammer swing reach */
  findBuildingToHammer(playerTx: number, playerTy: number, buildings: BuildingManager): { id: string; hitX: number; hitY: number } | null {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    let best: { id: string; hitX: number; hitY: number } | null = null;
    let bestDist = Infinity;

    for (const inst of buildings.getAll()) {
      if (inst.state !== 'building') continue;
      const sp = this.spawnedProps.find((p) => p.def.id === inst.id && !p.removed);
      if (!sp) continue;
      const rx = Math.max(24, sp.colRx) + 38;
      const ry = Math.max(12, sp.colRy) + 24;
      const normD = Math.hypot((pPos.x - sp.colX) / rx, (pPos.y - sp.colY) / ry);
      if (normD <= 1.0 && normD < bestDist) {
        bestDist = normD;
        best = { id: inst.id, hitX: sp.colX, hitY: sp.colY - 24 };
      }
    }
    return best;
  }

  shakeBuilding(buildingId: string): void {
    const sp = this.spawnedProps.find((p) => p.def.id === buildingId);
    if (sp) sp.shakeTimer = 0.24;
  }

  /** Finds an enterable building doorway (e.g. Camp Tent flap) near the player */
  findNearbyDoorway(playerTx: number, playerTy: number): BuildingDoorway | null {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    let best: BuildingDoorway | null = null;
    let bestDist = Infinity;
    for (const d of this.doorways) {
      const dist = Math.hypot(pPos.x - d.doorWorldX, (pPos.y - d.doorWorldY) * 1.6);
      if (dist <= d.triggerRadiusPx && dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }
    return best;
  }

  getElevationAt(_tx: number, _ty: number): number {
    return 0;
  }

  /**
   * Smooth sub-tile elliptical collision & tangential slide resolution in 2:1 screen-pixel space.
   * Matches every tree trunk, prop base, and curved pond shoreline to the pixel—zero invisible tile forcefields!
   */
  resolveMovement(targetTx: number, targetTy: number): { tx: number; ty: number } {
    const pos = tileToScreen(targetTx, targetTy, 0);
    let px = Math.max(this.cameraBounds.minX + 20, Math.min(this.cameraBounds.maxX - 20, pos.x));
    let py = Math.max(this.cameraBounds.minY + 20, Math.min(this.cameraBounds.maxY - 20, pos.y));

    const prx = this.playerCollider.rx;
    const pry = this.playerCollider.ry;
    const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);

    const pushOutEllipse = (cx: number, cy: number, rx: number, ry: number) => {
      const nx = (px - cx) / rx;
      const ny = (py - cy) / ry;
      const d = Math.hypot(nx, ny);
      if (d < 1.0) {
        if (d < 0.0001) {
          py = cy + ry;
        } else {
          px = cx + (nx / d) * rx;
          py = cy + (ny / d) * ry;
        }
      }
    };

    for (let iter = 0; iter < 2; iter++) {
      // 1. Curved 360-degree forest pond shoreline
      pushOutEllipse(pondPos.x, pondPos.y - 2, 98 + prx, 43 + pry);

      // 2. Tight sub-tile trunks & camp prop bases (exact raw-PNG grounded sockets!)
      for (const sp of this.spawnedProps) {
        if (sp.removed || sp.colRx <= 0) continue;
        const rx = sp.colRx + prx;
        const ry = sp.colRy + pry;
        if (Math.abs(px - sp.colX) >= rx || Math.abs(py - sp.colY) >= ry) continue;
        pushOutEllipse(sp.colX, sp.colY, rx, ry);
      }
    }

    const resolved = screenToTile(px, py, 0);
    let rtx = resolved.x;
    let rty = resolved.y;

    // 3. Exact 2:1 isometric tile-axis collision for the Walled NE Bandit Fortress AND the 3 outer Bandit Camp palisades!
    const pushOutTileRect = (minTx: number, maxTx: number, minTy: number, maxTy: number) => {
      if (rtx > minTx && rtx < maxTx && rty > minTy && rty < maxTy) {
        const dLeft = rtx - minTx;
        const dRight = maxTx - rtx;
        const dTop = rty - minTy;
        const dBot = maxTy - rty;
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dLeft) rtx = minTx;
        else if (m === dRight) rtx = maxTx;
        else if (m === dTop) rty = minTy;
        else rty = maxTy;
      }
    };

    // Far-NE Bandit King's Fortress (tx 91..101, ty 33..43)
    if (rtx > 89.5 && rtx < 102.5 && rty > 31.5 && rty < 44.5) {
      pushOutTileRect(90.7, 101.3, 32.74, 33.26);
      pushOutTileRect(90.74, 91.26, 32.74, 43.26);
      pushOutTileRect(100.74, 101.26, 32.74, 43.26);
      pushOutTileRect(90.7, 95.05, 42.74, 43.26);
      pushOutTileRect(96.95, 101.3, 42.74, 43.26);
      if (!this.banditGateOpen) {
        pushOutTileRect(94.95, 97.05, 42.74, 43.26);
      }
    }
    // Western Raider Stockade (54, 82)
    if (rtx > 49.5 && rtx < 58.5 && rty > 77.5 && rty < 86.5) {
      pushOutTileRect(50.7, 57.3, 78.74, 79.26);
      pushOutTileRect(50.74, 51.26, 78.74, 85.26);
    }
    // Southern Toll Camp (82, 128)
    if (rtx > 77.5 && rtx < 88.5 && rty > 124.0 && rty < 132.5) {
      pushOutTileRect(78.6, 81.4, 125.24, 125.76);
      pushOutTileRect(83.8, 86.6, 125.24, 125.76);
      pushOutTileRect(78.74, 79.26, 125.24, 131.76);
    }
    // Eastern Quarry Raider Camp (132, 88)
    if (rtx > 128.0 && rtx < 137.0 && rty > 83.5 && rty < 92.5) {
      pushOutTileRect(129.2, 135.8, 84.74, 85.26);
      pushOutTileRect(135.24, 135.76, 84.74, 91.26);
    }

    return { tx: rtx, ty: rty };
  }

  updateOcclusion(playerScreenX: number, playerScreenY: number, playerZIndex: number, dt: number): void {
    const speed = 1 - Math.exp(-12 * dt);
    for (const sp of this.spawnedProps) {
      if (!sp.def.occluder || !sp.def.occludeBox) continue;
      if (Math.abs(sp.baseX - playerScreenX) > 320 || Math.abs(sp.baseY - playerScreenY) > 260) {
        if (sp.sprite.alpha < 0.99) {
          sp.sprite.alpha = 1.0;
          if (sp.grassFringeSprite) sp.grassFringeSprite.alpha = 1.0;
        }
        continue;
      }
      const box = sp.def.occludeBox;
      const inFrontOfPlayer = sp.sprite.zIndex > playerZIndex;
      const left = sp.sprite.x + box.dx;
      const top = sp.sprite.y + box.dy;
      const overlaps =
        inFrontOfPlayer &&
        playerScreenX >= left &&
        playerScreenX <= left + box.w &&
        playerScreenY - 16 >= top &&
        playerScreenY - 16 <= top + box.h;

      const targetAlpha = overlaps ? 0.48 : 1.0;
      sp.sprite.alpha += (targetAlpha - sp.sprite.alpha) * speed;
      if (sp.grassFringeSprite) {
        sp.grassFringeSprite.alpha = sp.sprite.alpha;
      }
    }
  }

  update(
    dt: number,
    emissiveStrength: number,
    timeSec: number,
    shadowState: ShadowLightState,
    playerScreenX: number,
    playerScreenY: number,
  ): void {
    // Gentle animated pixel glints across the unfrozen forest pond
    this.pondRippleLayer.clear();
    if (this.currentSeason !== 'winter') {
      const pCenter = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
      const shift = Math.round(Math.sin(timeSec * 2.0) * 4);
      const nightDim = 1 - emissiveStrength * 0.72;
      this.pondRippleLayer
        .rect(Math.round(pCenter.x - 24 + shift), Math.round(pCenter.y - 6), 8, 1)
        .fill({ color: PALETTE.waterLight, alpha: 0.62 * nightDim });
      this.pondRippleLayer
        .rect(Math.round(pCenter.x + 12 - shift), Math.round(pCenter.y + 8), 10, 1)
        .fill({ color: PALETTE.waterLight, alpha: 0.56 * nightDim });
    }

    // Subtle sunlit woodland canopy dapples drifting gently along the forest rim
    const dappleAlpha = Math.max(0.15, shadowState.alpha * 0.72);
    for (const d of this.canopyDapples) {
      d.sprite.x = Math.round(d.baseX + Math.sin(timeSec * 0.65 + d.phase) * 2.5);
      d.sprite.y = Math.round(d.baseY + Math.cos(timeSec * 0.5 + d.phase) * 1.2);
      d.sprite.alpha = dappleAlpha;
    }

    // Interactive Y-sorted meadow grass tufts: soft Highland breeze + footstep rustle when walked through!
    const rustleRecovery = 1 - Math.exp(-9 * dt);
    for (const t of this.meadowTufts) {
      const dx = t.baseX - playerScreenX;
      const dy = (t.baseY - playerScreenY) * 1.8;
      const dist = Math.hypot(dx, dy);
      let targetBend = 0;
      if (dist < 14) {
        const pushDir = dx >= 0 ? 1 : -1;
        targetBend = pushDir * (1 - dist / 14) * 0.42;
      }
      t.bend += (targetBend - t.bend) * rustleRecovery;
      const breeze = Math.sin(timeSec * 1.9 + t.phase + t.baseX * 0.035) * 0.1;
      t.sprite.skew.x = breeze + t.bend;
    }

    // Update tree/rock shake, dynamic Time-of-Day shadows & crisp 1x pixel diegetic damage cracks
    this.damageBarLayer.clear();

    // Gentle Highland breeze sway + crisp golden sparkle glint on Mature Ready-to-Harvest crops!
    for (const fv of this.farmPlotVisuals.values()) {
      if (!fv.cropSprite) continue;
      if (fv.cropSprite.texture !== this.envTextures.cropSeeded) {
        fv.cropSprite.skew.x = Math.sin(timeSec * 2.1 + fv.phase) * 0.055;
      } else {
        fv.cropSprite.skew.x = 0;
      }
      if (fv.isMature) {
        const pulse = Math.sin(timeSec * 4.2 + fv.phase);
        if (pulse > 0.35) {
          const sx = fv.baseX + Math.round(Math.cos(timeSec * 1.6 + fv.phase) * 7);
          const sy = fv.baseY - 18 - Math.round((pulse - 0.35) * 6);
          this.damageBarLayer.rect(sx, sy, 2, 2).fill({ color: PALETTE.ivory, alpha: 0.9 });
          this.damageBarLayer.rect(sx - 1, sy, 1, 1).fill({ color: PALETTE.amberBase, alpha: 0.75 });
          this.damageBarLayer.rect(sx + 2, sy + 1, 1, 1).fill({ color: PALETTE.amberBase, alpha: 0.75 });
        }
      }
    }

    // Gentle golden recovery beacon glint above any Dropped Travel Pack so players can spot where they fell!
    for (const dv of this.droppedPackVisuals.values()) {
      const bob = Math.sin(timeSec * 3.2 + dv.phase) * 1.6;
      dv.sprite.y = Math.round(dv.baseY + bob);
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 4.5 + dv.phase);
      const bx = dv.baseX;
      const by = Math.round(dv.baseY - 24 - pulse * 5);
      this.damageBarLayer.rect(bx - 1, by, 3, 3).fill({ color: PALETTE.amberBase, alpha: 0.55 + pulse * 0.4 });
      this.damageBarLayer.rect(bx, by + 1, 1, 1).fill({ color: PALETTE.ivory, alpha: 0.95 });
    }

    const flicker = 0.88 + Math.sin(timeSec * 7.5) * 0.07 + Math.sin(timeSec * 15.3) * 0.05;
    for (const sp of this.spawnedProps) {
      if (sp.removed) continue;

      // Berry bush organic regrowth timer (picked empty bush regrows ripe berries over ~45s)
      if (sp.def.kind === 'berryBushEmpty' && sp.berryRegrowTimer > 0) {
        sp.berryRegrowTimer -= dt;
        if (sp.berryRegrowTimer <= 0) {
          sp.berryRegrowTimer = 0;
          sp.def.kind = 'berryBush';
          sp.sprite.texture = this.envTextures.berryBush;
          sp.shakeTimer = 0.16;
          const sh = this.envTextures.shadows.berryBush;
          if (sp.contactShadowSprite) {
            sp.contactShadowSprite.texture = sh.contactTexture;
            sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
          }
          if (sp.castShadowSprite) {
            sp.castShadowSprite.texture = sh.castTexture;
            sp.castShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
          }
        }
      }

      // Planted sapling organic growth cycle (plantedSapling -> youngTree -> mature choppable forest tree!)
      if ((sp.def.kind === 'plantedSapling' || sp.def.kind === 'youngTree') && sp.growthTimer > 0) {
        sp.growthTimer -= dt;
        if (sp.growthTimer <= 0) {
          this.advanceSaplingGrowth(sp);
        }
      }

      if (sp.shakeTimer > 0) {
        sp.shakeTimer = Math.max(0, sp.shakeTimer - dt);
        const amp = (sp.shakeTimer / 0.24) * 3.2;
        sp.sprite.x = sp.baseX + Math.round(Math.sin(sp.shakeTimer * 68) * amp);
      } else if (sp.sprite.x !== sp.baseX) {
        sp.sprite.x = sp.baseX;
      }

      if (sp.contactShadowSprite) {
        sp.contactShadowSprite.x = sp.sprite.x;
        // Contact AO stays firmly locked 1:1 to the sprite's true ground base (never skews/detaches!)
        sp.contactShadowSprite.alpha = Math.max(0.72, Math.min(1, 0.65 + shadowState.alpha * 0.35));
      }
      if (sp.castShadowSprite) {
        sp.castShadowSprite.x = sp.sprite.x;
        // Directional cast shadow softly modulates with Time of Day & Weather without detaching from base
        sp.castShadowSprite.alpha = shadowState.alpha;
      }
      if (sp.grassFringeSprite && sp.fringeBaseX !== undefined) {
        const shakeDx = sp.sprite.x - sp.baseX;
        sp.grassFringeSprite.x = sp.fringeBaseX + Math.round(shakeDx * 0.35);
      }

      // Diegetic 2-to-3 stage pixel-art cracks carved directly onto damaged trees, stumps, logs, bushes, boulders & iron ore!
      if (sp.maxHp > 0 && sp.hp > 0 && sp.hp < sp.maxHp) {
        const hitsTaken = sp.maxHp - sp.hp;
        const isRock = this.isMinableKind(sp.def.kind);
        const isStump = sp.def.kind === 'treeStump';
        const isLog = sp.def.kind === 'fallenLog';
        const isBush = sp.def.kind === 'berryBush' || sp.def.kind === 'berryBushEmpty';
        const shakeDx = sp.sprite.x - sp.baseX;
        const baseCx = sp.colRx > 0 ? sp.colX : sp.baseX;
        const baseCy = sp.colRx > 0 ? sp.colY : sp.baseY - 8;
        const cx = Math.round(baseCx + shakeDx);
        const cy = Math.round(baseCy - (isRock ? 13 : isStump ? 8 : isLog ? 5 : isBush ? 8 : 10));

        if (isRock) {
          // Stage 1: Initial jagged stone fracture from upper crest down the rock face
          const stage = sp.maxHp >= 4 ? Math.min(3, hitsTaken) : Math.min(2, hitsTaken);
          const chipCol = sp.def.kind === 'ironOreNode' ? PALETTE.ivory : PALETTE.plasterBase;
          this.damageBarLayer.rect(cx - 2, cy - 7, 1, 4).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 1, cy - 4, 2, 2).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx, cy - 2, 1, 4).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 1, cy - 6, 1, 2).fill({ color: chipCol });
          this.damageBarLayer.rect(cx + 1, cy - 2, 1, 2).fill({ color: chipCol });

          // Stage 2: Deep branching fault line splitting left & right faces of the boulder
          if (stage >= 2) {
            this.damageBarLayer.rect(cx - 7, cy - 3, 5, 1).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 10, cy - 2, 4, 1).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 9, cy - 1, 3, 1).fill({ color: chipCol });
            this.damageBarLayer.rect(cx + 1, cy - 1, 5, 1).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 5, cy, 4, 1).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 4, cy + 1, 3, 1).fill({ color: chipCol });
            this.damageBarLayer.rect(cx - 1, cy + 2, 2, 4).fill({ color: PALETTE.ink });
          }

          // Stage 3 (Iron Ore heavy seam): Webbed shatter cracks ready to burst open on the next strike!
          if (stage >= 3) {
            this.damageBarLayer.rect(cx - 5, cy + 1, 4, 2).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 4, cy + 2, 3, 1).fill({ color: PALETTE.brickLight });
            this.damageBarLayer.rect(cx + 4, cy - 6, 1, 4).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 5, cy - 5, 1, 2).fill({ color: chipCol });
            this.damageBarLayer.rect(cx - 7, cy - 7, 2, 3).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 2, cy + 3, 5, 1).fill({ color: PALETTE.ink });
          }
        } else if (isStump) {
          // Crisp splitting crack across the cut rings of the stump
          this.damageBarLayer.rect(cx - 5, cy - 1, 4, 1).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 1, cy, 4, 1).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx + 2, cy + 1, 4, 1).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 4, cy, 3, 1).fill({ color: PALETTE.dirtLight });
          this.damageBarLayer.rect(cx, cy + 1, 3, 1).fill({ color: PALETTE.dirtLight });
        } else if (isLog) {
          // 2-stage diagonal axe cleft across the horizontal fallen log with bright heartwood chips!
          const stage = hitsTaken >= 2 ? 2 : 1;
          this.damageBarLayer.rect(cx - 3, cy - 4, 2, 7).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 2, cy - 3, 1, 5).fill({ color: PALETTE.dirtLight });
          this.damageBarLayer.rect(cx - 1, cy - 2, 2, 4).fill({ color: PALETTE.ink });
          if (stage >= 2) {
            this.damageBarLayer.rect(cx - 5, cy - 5, 5, 9).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 4, cy - 4, 3, 7).fill({ color: PALETTE.dirtLight });
            this.damageBarLayer.rect(cx - 3, cy - 3, 2, 4).fill({ color: PALETTE.ivory });
            this.damageBarLayer.rect(cx + 2, cy - 2, 4, 2).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 9, cy + 1, 4, 2).fill({ color: PALETTE.ink });
          }
        } else if (isBush) {
          // Pruned axe slash notch through bush branches
          this.damageBarLayer.rect(cx - 5, cy - 2, 4, 2).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 2, cy, 5, 2).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 4, cy - 1, 3, 1).fill({ color: PALETTE.woodLight });
          this.damageBarLayer.rect(cx - 1, cy + 1, 3, 1).fill({ color: PALETTE.woodLight });
        } else {
          const stage = sp.maxHp <= 2 ? 2 : hitsTaken >= 2 ? 2 : 1;
          // Stage 1: Fresh diagonal axe bite on left side of trunk with exposed pale heartwood
          this.damageBarLayer.rect(cx - 6, cy - 1, 5, 3).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 5, cy, 4, 1).fill({ color: PALETTE.dirtLight });
          this.damageBarLayer.rect(cx - 1, cy - 2, 2, 1).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx, cy + 2, 2, 1).fill({ color: PALETTE.ink });

          // Stage 2: Deep wedge cleft cutting across trunk + jagged vertical bark cracks (ready to fall!)
          if (stage >= 2) {
            this.damageBarLayer.rect(cx - 6, cy - 1, 10, 3).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 5, cy, 7, 2).fill({ color: PALETTE.dirtLight });
            this.damageBarLayer.rect(cx - 4, cy, 4, 1).fill({ color: PALETTE.ivory });
            this.damageBarLayer.rect(cx + 3, cy - 3, 1, 2).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 4, cy - 5, 1, 2).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 1, cy + 2, 2, 3).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 2, cy + 2, 1, 3).fill({ color: PALETTE.ink });
          }
        }
      }

      // Crisp 1x pixel construction hammer progress bar hovering neatly above active scaffolding
      const bProg = this.buildingProgress.get(sp.def.id);
      if (bProg?.isBuilding && bProg.workRequired > 0) {
        const shakeDx = sp.sprite.x - sp.baseX;
        const barW = 46;
        const barH = 5;
        const bx = Math.round(sp.colX + shakeDx - barW / 2);
        const by = Math.round(sp.baseY - sp.sprite.texture.height * sp.def.anchorY - 8);
        const fillW = Math.round((bProg.workDone / bProg.workRequired) * (barW - 2));
        this.damageBarLayer.rect(bx, by, barW, barH).fill({ color: PALETTE.ink });
        this.damageBarLayer.rect(bx + 1, by + 1, barW - 2, barH - 2).fill({ color: PALETTE.slateShadow });
        if (fillW > 0) {
          this.damageBarLayer
            .rect(bx + 1, by + 1, fillW, barH - 2)
            .fill({ color: fillW >= barW - 4 ? PALETTE.grassBase : PALETTE.amberBase });
        }
      }

      if (!sp.glowSprite) continue;
      if (sp.def.kind === 'campfire') {
        sp.glowSprite.alpha = Math.min(1, (0.28 + emissiveStrength * 0.72) * flicker);
      } else if (sp.def.kind === 'largeTent') {
        // Hanging lantern glows gently even at dusk & warmly at night
        sp.glowSprite.alpha = Math.min(1, (0.14 + emissiveStrength * 0.86) * flicker);
      } else {
        sp.glowSprite.alpha = emissiveStrength * flicker * 0.85;
      }
    }
    for (const pool of this.groundGlows) {
      pool.alpha = emissiveStrength * flicker * 0.92;
    }

    // Optional F3 Debug Hitbox Overlay (exact visual audit of trunks, props, pond & player feet)
    this.debugHitboxLayer.clear();
    if (this.showDebugHitboxes) {
      const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
      this.debugHitboxLayer
        .ellipse(pondPos.x, pondPos.y - 2, 98, 43)
        .stroke({ color: 0x52c8e8, width: 1, alpha: 0.9 });

      for (const sp of this.spawnedProps) {
        if (sp.removed || sp.colRx <= 0) continue;
        this.debugHitboxLayer
          .ellipse(sp.colX, sp.colY, sp.colRx, sp.colRy)
          .stroke({ color: 0xeab444, width: 1, alpha: 0.9 });
      }
      for (const d of this.doorways) {
        this.debugHitboxLayer
          .ellipse(d.doorWorldX, d.doorWorldY, d.triggerRadiusPx, d.triggerRadiusPx / 1.6)
          .stroke({ color: 0xff7733, width: 1, alpha: 0.95 });
      }
      // Draw exact Walled NE Bandit Fortress perimeter walls & Closed/Open Gate hitboxes!
      const drawTileRectWire = (minTx: number, maxTx: number, minTy: number, maxTy: number, color: number) => {
        const p1 = tileToScreen(minTx, minTy, 0);
        const p2 = tileToScreen(maxTx, minTy, 0);
        const p3 = tileToScreen(maxTx, maxTy, 0);
        const p4 = tileToScreen(minTx, maxTy, 0);
        this.debugHitboxLayer
          .poly([p1.x, p1.y, p2.x, p2.y, p3.x, p3.y, p4.x, p4.y])
          .stroke({ color, width: 1.5, alpha: 0.95 });
      };
      // Draw exact Bandit Fortress & Raider Camp palisade wall wireframes!
      drawTileRectWire(90.7, 101.3, 32.74, 33.26, 0xeab444);
      drawTileRectWire(90.74, 91.26, 32.74, 43.26, 0xeab444);
      drawTileRectWire(100.74, 101.26, 32.74, 43.26, 0xeab444);
      drawTileRectWire(90.7, 95.05, 42.74, 43.26, 0xeab444);
      drawTileRectWire(96.95, 101.3, 42.74, 43.26, 0xeab444);
      drawTileRectWire(94.95, 97.05, 42.74, 43.26, this.banditGateOpen ? 0x62f28a : 0xff5a5a);
      // Outer Bandit Camp palisades
      drawTileRectWire(50.7, 57.3, 78.74, 79.26, 0xeab444);
      drawTileRectWire(50.74, 51.26, 78.74, 85.26, 0xeab444);
      drawTileRectWire(78.6, 81.4, 125.24, 125.76, 0xeab444);
      drawTileRectWire(83.8, 86.6, 125.24, 125.76, 0xeab444);
      drawTileRectWire(78.74, 79.26, 125.24, 131.76, 0xeab444);
      drawTileRectWire(129.2, 135.8, 84.74, 85.26, 0xeab444);
      drawTileRectWire(135.24, 135.76, 84.74, 91.26, 0xeab444);
    }
  }

  drawPlayerDebugHitbox(playerScreenX: number, playerScreenY: number): void {
    if (!this.showDebugHitboxes) return;
    this.debugHitboxLayer
      .ellipse(playerScreenX, playerScreenY, this.playerCollider.rx, this.playerCollider.ry)
      .stroke({ color: 0x62f28a, width: 1, alpha: 1 });
  }

  /** Lightweight read-only world snapshot for the interactive World Map modal */
  getCartographySnapshot(): {
    season: Season;
    bounds: CameraBounds;
    pondTile: { tx: number; ty: number };
    sampleGroundAtWorld: (wx: number, wy: number) => GroundKind;
    trees: Array<{ tx: number; ty: number; isYoung: boolean }>;
  } {
    const trees: Array<{ tx: number; ty: number; isYoung: boolean }> = [];
    for (const sp of this.spawnedProps) {
      if (sp.removed) continue;
      const k = sp.def.kind;
      if (
        k === 'forestOak' ||
        k === 'forestWoodland' ||
        k === 'forestPine' ||
        k === 'cypressTree' ||
        k === 'youngTree'
      ) {
        trees.push({ tx: sp.def.tx, ty: sp.def.ty, isYoung: k === 'youngTree' });
      }
    }
    return {
      season: this.currentSeason,
      bounds: this.cameraBounds,
      pondTile: this.pondTile,
      sampleGroundAtWorld: (wx: number, wy: number) => this.sampleGroundKind(wx, wy),
      trees,
    };
  }

  /** Serializes compact world deltas (removed props, mutated stumps/bushes/damage, planted saplings, farmland, chests, dropped packs, enemies, map discovery, villagers & blended ground) */
  serializeWorldState(
    buildings: BuildingManager,
    farm?: FarmManager,
    storage?: StorageManager,
    droppedPacks?: readonly DroppedPackRecord[],
    enemies?: EnemyManager,
    mapState?: WorldMapState,
    villagers?: VillagerManager,
  ): WorldSaveState {
    const buildingIds = new Set(buildings.getAll().map((b) => b.id));
    const chestIds = new Set(storage ? storage.getOverworldChests().map((c) => c.id) : []);
    const propOverrides: PropOverrideSaveState[] = [];
    const dynamicProps: DynamicPropSaveState[] = [];

    for (const sp of this.spawnedProps) {
      if (sp.removed || buildingIds.has(sp.def.id) || chestIds.has(sp.def.id)) continue;
      if (sp.def.id.startsWith('planted-sapling-')) {
        dynamicProps.push({
          id: sp.def.id,
          kind: sp.def.kind,
          tx: sp.def.tx,
          ty: sp.def.ty,
          hp: sp.hp,
          maxHp: sp.maxHp,
          berryRegrowTimer: sp.berryRegrowTimer,
          growthTimer: sp.growthTimer,
        });
        continue;
      }

      const baseKind = this.basePropKinds.get(sp.def.id);
      const kindChanged = baseKind !== undefined && sp.def.kind !== baseKind;
      const damaged = sp.maxHp > 0 && sp.hp < sp.maxHp;
      if (kindChanged || damaged || sp.berryRegrowTimer > 0 || sp.growthTimer > 0) {
        propOverrides.push({
          id: sp.def.id,
          kind: sp.def.kind,
          hp: sp.hp,
          maxHp: sp.maxHp,
          tx: kindChanged ? sp.def.tx : undefined,
          ty: kindChanged ? sp.def.ty : undefined,
          berryRegrowTimer: sp.berryRegrowTimer,
          growthTimer: sp.growthTimer,
        });
      }
    }

    return {
      removedPropIds: Array.from(this.removedPropIds),
      propOverrides,
      dynamicProps,
      nextSaplingId: this.nextSaplingId,
      blendedBuildingIds: Array.from(this.blendedBuildings),
      farming: farm?.serialize(),
      storage: storage?.serialize(),
      droppedPacks: droppedPacks?.map((dp) => ({
        id: dp.id,
        tx: dp.tx,
        ty: dp.ty,
        items: dp.items.map((s) => ({ itemId: s.itemId, count: s.count })),
      })),
      enemies: enemies?.serialize(),
      mapDiscovery: mapState?.serialize(),
      villagers: villagers?.serialize(),
      banditGateOpen: this.banditGateOpen,
      mapWidth: this.width,
    };
  }

  private applyPropKindMetadata(def: PropDef, kind: PropDef['kind']): void {
    def.kind = kind;
    if (kind === 'plantedSapling') {
      def.anchorX = 0.5;
      def.anchorY = 0.88;
      def.occluder = false;
      def.occludeBox = undefined;
    } else if (kind === 'youngTree') {
      def.anchorX = 0.5;
      def.anchorY = 0.93;
      def.occluder = false;
      def.occludeBox = undefined;
    } else if (kind === 'forestOak' || kind === 'forestWoodland' || kind === 'forestPine' || kind === 'cypressTree') {
      def.anchorX = 0.48;
      def.anchorY = 0.95;
      def.occluder = true;
      def.occludeBox =
        kind === 'forestOak'
          ? { dx: -50, dy: -120, w: 100, h: 96 }
          : kind === 'forestWoodland'
            ? { dx: -46, dy: -106, w: 92, h: 84 }
            : kind === 'forestPine'
              ? { dx: -32, dy: -116, w: 64, h: 96 }
              : { dx: -16, dy: -88, w: 32, h: 74 };
    } else {
      def.anchorX = 0.5;
      def.anchorY = 0.92;
      def.occluder = false;
      def.occludeBox = undefined;
    }
  }

  /** Resets map completely and restores either a saved world state or a brand-new starting forest clearing */
  resetAndRestoreWorld(
    worldState: WorldSaveState | null,
    season: Season,
    buildings: BuildingManager,
    farm?: FarmManager,
    storage?: StorageManager,
    droppedPacks?: readonly DroppedPackRecord[],
  ): void {
    // Clear existing live visual layers before regenerating base world
    for (const sp of this.spawnedProps) {
      this.objectLayer.removeChild(sp.sprite);
      if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
      if (sp.castShadowSprite) this.shadowLayer.removeChild(sp.castShadowSprite);
      if (sp.grassFringeSprite) {
        this.objectLayer.removeChild(sp.grassFringeSprite);
        sp.grassFringeSprite.destroy();
      }
      if (sp.glowSprite) this.glowLayer.removeChild(sp.glowSprite);
    }
    this.spawnedProps = [];

    this.tiles.length = 0;
    this.props.length = 0;
    this.removedPropIds.clear();
    this.placedPlans.clear();
    this.blendedBuildings.clear();
    this.buildingProgress.clear();
    this.nextSaplingId = 1;
    this.banditGateOpen = Boolean(worldState?.banditGateOpen);

    this.generateForestClearingLayout();

    const overrideMap = new Map<
      string,
      {
        kind: PropDef['kind'];
        hp: number;
        maxHp: number;
        berryRegrowTimer: number;
        growthTimer: number;
        removed: boolean;
      }
    >();

    if (worldState) {
      for (const id of worldState.removedPropIds) {
        this.removedPropIds.add(id);
      }
      this.nextSaplingId = Math.max(1, worldState.nextSaplingId);

      // Apply base prop overrides (felled trees -> stumps, picked bushes, damaged cracks)
      for (const ov of worldState.propOverrides) {
        const def = this.props.find((p) => p.id === ov.id);
        if (!def) continue;
        const kind = ov.kind as PropDef['kind'];
        if (!(kind in this.atlas) && kind !== 'cypressTree') continue;
        this.applyPropKindMetadata(def, kind);
        if (ov.tx !== undefined) def.tx = ov.tx;
        if (ov.ty !== undefined) def.ty = ov.ty;
        overrideMap.set(ov.id, {
          kind,
          hp: ov.hp,
          maxHp: ov.maxHp,
          berryRegrowTimer: ov.berryRegrowTimer,
          growthTimer: ov.growthTimer,
          removed: false,
        });
      }

      // Restore dynamic player-planted saplings / young trees / mature trees
      for (const dp of worldState.dynamicProps) {
        const kind = dp.kind as PropDef['kind'];
        if (!(kind in this.atlas) && kind !== 'cypressTree') continue;
        const def: PropDef = {
          id: dp.id,
          kind,
          tx: dp.tx,
          ty: dp.ty,
          anchorX: 0.5,
          anchorY: 0.88,
          depthBias: 8,
        };
        this.applyPropKindMetadata(def, kind);
        this.props.push(def);
        overrideMap.set(dp.id, {
          kind,
          hp: dp.hp,
          maxHp: dp.maxHp,
          berryRegrowTimer: dp.berryRegrowTimer,
          growthTimer: dp.growthTimer,
          removed: false,
        });
      }

      // Pre-blend permanent completed building yards into tiles BEFORE baking terrain once!
      for (const inst of buildings.getAll()) {
        const tier = buildings.getCurrentTierDef(inst);
        if (
          (tier.exteriorPropKind === 'smallHouse' && inst.tier >= 1 && inst.state === 'active') ||
          worldState.blendedBuildingIds.includes(inst.id)
        ) {
          this.blendPermanentBuildingGround(inst, buildings);
        }
      }
    }

    this.rebuildTextures(season, overrideMap);

    // Synchronize all buildings (camp tent tier, staked plans, scaffolding, completed houses, doorways!), farmland & storage chests
    for (const inst of buildings.getAll()) {
      this.syncBuildingVisual(inst, buildings);
    }
    if (farm) {
      this.syncFarmVisuals(farm);
    }
    if (storage) {
      this.syncStorageVisuals(storage);
    }
    if (droppedPacks) {
      this.syncDroppedPackVisuals(droppedPacks);
    }
  }
}
