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
  getOrientedFootprint,
  isDefenseBuilding,
  isGateBuilding,
  isWalkableDock,
  isWalkableRoad,
  isWallOrGateBuilding,
  type BuildingDefId,
  type BuildingFacing,
  type BuildingInstance,
  type BuildingManager,
} from '../sim/buildings';
import type { CaveEntranceSpec } from '../sim/caveGen';
import type { EnemyManager } from '../sim/enemies';
import { CROP_DEFS, getCropStage, type FarmManager, type FarmPlotState } from '../sim/farming';
import type { ItemId } from '../sim/items';
import type { DroppedPackRecord } from '../sim/playerStats';
import type { DynamicPropSaveState, PropOverrideSaveState, WorldSaveState } from '../sim/saveSchema';
import { isBanditLootChestId, type StorageChest, type StorageManager } from '../sim/storage';
import type { VillagerManager } from '../sim/villagers';
import {
  generateWorldBlueprint,
  sampleElevationAt,
  sampleProceduralWaterAt,
  WORLD_SIZE_PRESETS,
  type FortressGateSpec,
  type GeneratedWorldBlueprint,
  type TilePoint,
} from '../sim/worldGen';
import { isPropSpotClear, PROP_SPACING_RADIUS } from '../sim/worldgen/spacing';
import { WorldNavGrid, type NavObstacleCircle, type NavPathOptions } from '../sim/pathfinding';
import type { WorldMapState } from '../sim/worldMapState';
import type { ShadowLightState } from './environment';
import type { WalkableWorld } from './interiorScene';
import {
  getOrMeasureBuildingProfile,
  setSpriteShadowProfile,
  type PointLightDesc,
} from './lightingSystem';

const NO_SHADOW_KINDS = new Set<PropDef['kind']>([
  'pavedRoad',
  'pondLilyPads',
  'spikeTrap',
  'terraceRampSE',
  'terraceRampSW',
]);

const WALL_SHADOW_KINDS = new Set<PropDef['kind']>([
  'palisadeWall',
  'banditGateClosed',
  'banditGateOpen',
  'stoneFortWall',
  'stoneGateClosed',
  'stoneGateOpen',
]);

const BUILDING_SHADOW_KINDS = new Set<PropDef['kind']>([
  'campTent',
  'largeTent',
  'constructionScaffolding',
  'smallHouse',
  'smallHouseT2',
  'timberLonghouse',
  'timberLonghouseT2',
  'watchtower',
  'ballistaTower',
  'blacksmithForge',
  'infirmary',
  'infirmaryT2',
  'granary',
  'chickenCoop',
  'livestockBarn',
  'livestockBarnT2',
  'horseStable',
  'caveEntranceMossy',
  'caveEntranceCrag',
  'mountainCragMossy',
  'mountainCragSlate',
  'lakeDock',
  'lakeDockT2',
]);

function assignPropShadowProfile(spr: Sprite, kind: PropDef['kind']): void {
  if (NO_SHADOW_KINDS.has(kind)) {
    setSpriteShadowProfile(spr, { kind: 'none', hasStaticContactAO: true });
    return;
  }
  if (WALL_SHADOW_KINDS.has(kind)) {
    setSpriteShadowProfile(spr, getOrMeasureBuildingProfile(spr.texture, 'wall'));
    return;
  }
  if (BUILDING_SHADOW_KINDS.has(kind)) {
    setSpriteShadowProfile(spr, getOrMeasureBuildingProfile(spr.texture, 'building'));
    return;
  }
  setSpriteShadowProfile(spr, { kind: 'standard', hasStaticContactAO: true });
}
import { classifyForestGroundAt, ForestTerrainStreamer } from './terrainBaker';
import {
  findSafeDisembarkTile,
  findSafeWorldSpawnPosition,
  isNearPondShoreTile,
  isPointOverPondWater,
  isWorldPositionBlockedForSpawn,
  resolveBoatMovement as resolveBoatWorldMovement,
  resolveWorldMovement,
  validateBoatLaunchOnMap,
  type PlayerWallColliderRect,
  type WalkableDockRect,
  type WorldCollisionContext,
} from './map/collision';
import { buildCartographySnapshot, drawPropDamageCracks, drawWorldDebugHitboxes } from './map/overlays';
import {
  redrawStakedPlansOnMap,
  updateChestPreviewOnMap,
  updateFarmPreviewOnMap,
  updatePlacementPreviewOnMap,
  updateSaplingPreviewOnMap,
  validateChestPlacementOnMap,
  validateFarmActionOnMap,
  validatePlanPlacementOnMap,
  validateSaplingPlantingOnMap,
  type WorldPlacementContext,
} from './map/placement';
import {
  CAMPFIRE_FLAME_SOCKET,
  getMaxHpForPropKind,
  isChoppablePropKind,
  isMinablePropKind,
  SPRITE_COLLIDERS,
  type BuildingDoorway,
  type ChopResult,
  type FarmActionValidation,
  type FarmPlotVisual,
  type ForageResult,
  type GroundKind,
  type MapTile,
  type MeadowGrassTuft,
  type MineResult,
  type PlacedPlanVisual,
  type PlacementValidation,
  type PropDef,
  type SaplingValidation,
  type SpawnedProp,
} from './map/types';

export * from './map/types';

export class WorldMap implements WalkableWorld {
  width = 180;
  height = 180;
  centerTx = 90;
  centerTy = 90;
  readonly tiles: MapTile[][] = [];
  readonly props: PropDef[] = [];
  /** Tracks which interactive Timber & Stone Fortress Gates are swung open */
  readonly openGateIds = new Set<string>();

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
  private readonly buildingHealth = new Map<string, { hp: number; maxHp: number; damaged: boolean }>();
  private playerWallRects: PlayerWallColliderRect[] = [];
  private walkableDockRects: WalkableDockRect[] = [];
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
  private ambientVfxLayer = new Graphics();
  private readonly ballistaRecoilTimers = new Map<string, number>();
  private damageBarLayer = new Graphics();
  private debugHitboxLayer = new Graphics();
  private currentSeason: Season = 'summer';
  private nextSaplingId = 1;
  readonly navGrid = new WorldNavGrid();
  private navDirty = true;
  showDebugHitboxes = false;

  /** Tight player boots footprint in 2:1 logical pixels (matches 17px wide hero_se boots!) */
  readonly playerCollider = { rx: 7, ry: 3.5 };

  /** Active deterministic seeded procedural world blueprint (`src/sim/worldGen.ts`) */
  blueprint: GeneratedWorldBlueprint;

  // Forest pond anchor (seeded cleanly along the central clearing rim per world!)
  private pondTile = { tx: 96.0, ty: 92.8 };

  constructor(atlas: RawImageAtlas, season: Season, blueprint?: GeneratedWorldBlueprint) {
    this.atlas = atlas;
    this.blueprint = blueprint ?? generateWorldBlueprint('HIGHLAND-1001', 'standard');
    this.width = this.blueprint.width;
    this.height = this.blueprint.height;
    this.centerTx = this.blueprint.centerTx;
    this.centerTy = this.blueprint.centerTy;
    this.pondTile = { tx: this.blueprint.pondTile.tx, ty: this.blueprint.pondTile.ty };
    this.objectLayer.sortableChildren = true;
    this.glowLayer.sortableChildren = true;
    this.placementGhostSprite.visible = false;
    this.placementOverlayLayer.addChild(this.placementGridGfx);
    this.placementOverlayLayer.addChild(this.placementGhostSprite);

    const preset = WORLD_SIZE_PRESETS[this.blueprint.sizePreset ?? 'standard'];
    const centerScr = tileToScreen(this.centerTx, this.centerTy, 0);
    this.terrainStreamer = new ForestTerrainStreamer(atlas, centerScr.x, centerScr.y, preset.halfSpanX, preset.halfSpanY);
    this.cameraBounds = this.terrainStreamer.config.bounds;

    this.generateForestClearingLayout();
    this.rebuildTextures(season);
  }

  getElevationAt(tx: number, ty: number): number {
    return sampleElevationAt(this.blueprint.terraces, tx, ty);
  }

  /** Switches a dormant wild Waystone prop sprite & dusk glow to its glowing attuned state */
  setWaystoneVisualActive(propId: string): void {
    const sp = this.spawnedProps.find((p) => p.def.id === propId);
    if (!sp || sp.def.kind === 'waystoneActive') return;
    sp.def.kind = 'waystoneActive';
    sp.sprite.texture = this.envTextures.waystoneActive;
    assignPropShadowProfile(sp.sprite, 'waystoneActive');
    if (!sp.glowSprite) {
      const g = new Sprite(this.envTextures.waystoneActiveGlow);
      g.anchor.set(sp.def.anchorX, sp.def.anchorY);
      g.x = sp.sprite.x;
      g.y = sp.sprite.y;
      g.blendMode = 'add';
      g.alpha = 0.45;
      this.glowLayer.addChild(g);
      sp.glowSprite = g;
    }
  }

  countOrchardTreesNear(tx: number, ty: number, radius: number): number {
    let n = 0;
    for (const sp of this.spawnedProps) {
      if (sp.removed) continue;
      const k = sp.def.kind;
      if (k === 'appleTree' || k === 'appleTreeEmpty' || k === 'pearTree' || k === 'pearTreeEmpty') {
        if (Math.hypot(sp.def.tx - tx, sp.def.ty - ty) <= radius) n++;
      }
    }
    return n;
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
    const bp = this.blueprint;
    const cx = this.centerTx;
    const cy = this.centerTy;
    this.pondTile = { tx: bp.pondTile.tx, ty: bp.pondTile.ty };
    const seedSalt = bp.seedHash & 0xffff;

    // 1. Base terrain: seeded 180x180 Highland Valley (5600x3200 world px) with central clearing & seeded meadow glades!
    for (let y = 0; y < this.height; y++) {
      const row: MapTile[] = [];
      for (let x = 0; x < this.width; x++) {
        const dx = (x - (cx + 0.8)) / 14.5;
        const dy = (y - (cy + 0.5)) / 12.5;
        const n = (hash2D(x, y, 31 + seedSalt) - 0.5) * 0.24;
        const dist = Math.hypot(dx, dy) + n;
        let isMeadow = dist <= 0.96;
        if (!isMeadow) {
          for (const g of bp.meadowGlades) {
            if (Math.hypot((x - g.cx) / g.rx, (y - g.cy) / g.ry) + n <= 0.9) {
              isMeadow = true;
              break;
            }
          }
        }
        row.push({
          kind: isMeadow ? 'grass' : 'moss',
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
        const r = Math.ceil(halfWidth);
        for (let oy = -r; oy <= r; oy++) {
          for (let ox = -r; ox <= r; ox++) {
            const nx = tx + ox;
            const ny = ty + oy;
            if (nx >= 2 && ny >= 2 && nx < this.width - 2 && ny < this.height - 2) {
              if (Math.hypot(ox, oy) <= halfWidth + 0.2) {
                // Keep every procedural pond & lake basin clean and untouched by roads!
                const ws = sampleProceduralWaterAt(bp.waterBodies, nx + 0.5, ny + 0.5, bp.seedHash);
                if (ws.inWater || ws.inShore) continue;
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

    // 3. Paint all procedurally routed organic curved dirt roads & camp courtyards
    for (const seg of bp.roads) {
      paintDirtRoad(seg.x0, seg.y0, seg.x1, seg.y1, seg.halfWidth);
    }
    for (const pad of bp.clearingPads) {
      paintClearingPad(pad.cx, pad.cy, pad.rx, pad.ry, pad.stoneCore);
    }
    for (const rect of bp.rectPads) {
      for (let fy = Math.max(2, rect.minTy); fy <= Math.min(this.height - 3, rect.maxTy); fy++) {
        for (let fx = Math.max(2, rect.minTx); fx <= Math.min(this.width - 3, rect.maxTx); fx++) {
          this.tiles[fy][fx].kind = rect.fullStoneCourtyard ? 'stones' : 'dirt';
        }
      }
      if (
        !rect.fullStoneCourtyard &&
        rect.stoneMinTx !== undefined &&
        rect.stoneMaxTx !== undefined &&
        rect.stoneMinTy !== undefined &&
        rect.stoneMaxTy !== undefined
      ) {
        for (let fy = Math.max(2, rect.stoneMinTy); fy <= Math.min(this.height - 3, rect.stoneMaxTy); fy++) {
          for (let fx = Math.max(2, rect.stoneMinTx); fx <= Math.min(this.width - 3, rect.stoneMaxTx); fx++) {
            this.tiles[fy][fx].kind = 'stones';
          }
        }
      }
      if (rect.gateApproachTiles) {
        for (const gt of rect.gateApproachTiles) {
          if (gt.tx >= 2 && gt.ty >= 2 && gt.tx < this.width - 2 && gt.ty < this.height - 2) {
            this.tiles[gt.ty][gt.tx].kind = 'stones';
          }
        }
      }
    }

    // 4. Spawn all Seeded Structure Props (Central Camp, Captive Outpost, Timber & Stone Fortresses, Raider Camps!)
    const gateById = new Map(bp.gates.map((g) => [g.propId, g]));
    for (const sp of bp.structureProps) {
      const gSpec = gateById.get(sp.id);
      let kind: PropDef['kind'] = sp.kind;
      if (gSpec) {
        const isOpen = this.openGateIds.has(gSpec.id);
        kind = gSpec.style === 'stone' ? (isOpen ? 'stoneGateOpen' : 'stoneGateClosed') : isOpen ? 'banditGateOpen' : 'banditGateClosed';
      }
      this.props.push({
        id: sp.id,
        kind,
        tx: sp.tx,
        ty: sp.ty,
        anchorX: sp.anchorX,
        anchorY: sp.anchorY,
        flipX: sp.flipX,
        depthBias: sp.depthBias,
        occluder: sp.occluder,
        occludeBox: sp.occludeBox ? { ...sp.occludeBox } : undefined,
      });
    }

    // 5. Spawn all Seeded Clearing Accents, Boulders, Iron Ore Ridges & Foraging Spots
    const rockSites: Array<{ tx: number; ty: number }> = [];
    for (const dp of bp.decorProps) {
      if (dp.kind === 'boulderCluster' || dp.kind === 'ironOreNode') {
        rockSites.push({ tx: dp.tx, ty: dp.ty });
      }
      this.props.push({
        id: dp.id,
        kind: dp.kind,
        tx: dp.tx,
        ty: dp.ty,
        anchorX: dp.anchorX,
        anchorY: dp.anchorY,
        depthBias: dp.depthBias,
      });
    }

    // 6. Seeded Multi-Layered Highland Forest Filling the 5600x3200 World
    const centerScreen = tileToScreen(cx, cy, 0);
    const treeKinds: Array<PropDef['kind']> = ['forestOak', 'forestWoodland', 'forestPine', 'forestOak', 'cypressTree'];
    const placedTreePositions: Array<{ tx: number; ty: number }> = [];

    const step = 3.75;
    let treeId = 0;
    for (let gy = 8; gy < this.height - 8; gy += step) {
      for (let gx = 8; gx < this.width - 8; gx += step) {
        const jx = (hash2D(Math.floor(gx * 3), Math.floor(gy * 3), 101 + seedSalt) - 0.5) * 1.8;
        const jy = (hash2D(Math.floor(gx * 3), Math.floor(gy * 3), 211 + seedSalt) - 0.5) * 1.8;
        const tx = gx + jx;
        const ty = gy + jy;

        const scr = tileToScreen(tx, ty, 0);
        if (Math.abs(scr.x - centerScreen.x) > 2860 || Math.abs(scr.y - centerScreen.y) > 1660) {
          continue;
        }

        // Check all seeded exclusion circles (camp clearing, pond, camps, glades, quarries, hunting pockets)
        let excluded = false;
        for (const c of bp.treeExclusionCircles) {
          if (Math.hypot((tx - c.cx) / c.rx, (ty - c.cy) / c.ry) < 1.0) {
            excluded = true;
            break;
          }
        }
        if (excluded) continue;

        // Check all seeded exclusion boxes (Bandit King's Fortress perimeter buffer)
        for (const b of bp.treeExclusionBoxes) {
          if (tx >= b.minTx && tx <= b.maxTx && ty >= b.minTy && ty <= b.maxTy) {
            excluded = true;
            break;
          }
        }
        if (excluded) continue;

        const txIdx = Math.floor(tx);
        const tyIdx = Math.floor(ty);
        const onDirtTile =
          txIdx >= 0 &&
          tyIdx >= 0 &&
          txIdx < this.width &&
          tyIdx < this.height &&
          (this.tiles[tyIdx][txIdx].kind === 'dirt' || this.tiles[tyIdx][txIdx].kind === 'stones');

        if (onDirtTile) continue;
        if (rockSites.some((r) => Math.hypot(tx - r.tx, ty - r.ty) < 2.6)) continue;

        const wsTree = sampleProceduralWaterAt(bp.waterBodies, tx, ty, bp.seedHash);
        if (wsTree.inWater || wsTree.inShore || wsTree.field > 0.14) continue;

        const kindIdx = Math.floor(hash2D(Math.floor(gx * 11), Math.floor(gy * 11), 419 + seedSalt) * treeKinds.length);
        const kind = treeKinds[kindIdx];
        const treeSelfR = (PROP_SPACING_RADIUS as Record<string, number>)[kind] ?? 1.25;

        // Allow lush tree groves (>= 1.85 trunk-to-trunk) while strictly clearing structures, walls, roads, chests & decor!
        if (placedTreePositions.some((pt) => Math.hypot(tx - pt.tx, ty - pt.ty) < 1.85)) continue;
        let blockedByFeature = false;
        for (const sp of bp.structureProps) {
          if (Math.hypot(tx - sp.tx, ty - sp.ty) < (PROP_SPACING_RADIUS[sp.kind] ?? 1.5) + 1.3) {
            blockedByFeature = true;
            break;
          }
        }
        if (blockedByFeature) continue;
        for (const dp of bp.decorProps) {
          if (Math.hypot(tx - dp.tx, ty - dp.ty) < (PROP_SPACING_RADIUS[dp.kind] ?? 1.1) + 1.1) {
            blockedByFeature = true;
            break;
          }
        }
        if (blockedByFeature) continue;
        for (const w of bp.wallRects) {
          if (tx >= w.minTx - 1.5 && tx <= w.maxTx + 1.5 && ty >= w.minTy - 1.5 && ty <= w.maxTy + 1.5) {
            blockedByFeature = true;
            break;
          }
        }
        if (blockedByFeature) continue;
        for (const ch of bp.lootChests) {
          if (Math.hypot(tx - ch.tx, ty - ch.ty) < 2.0) {
            blockedByFeature = true;
            break;
          }
        }
        if (blockedByFeature) continue;

        const clearDist = Math.hypot((tx - (cx + 1.0)) / 12.6, (ty - (cy + 0.6)) / 10.8);
        const roll = hash2D(Math.floor(gx * 7), Math.floor(gy * 7), 307 + seedSalt);
        if (clearDist < 1.25 && roll < 0.25) continue;

        const occludeBox =
          kind === 'forestOak'
            ? { dx: -50, dy: -120, w: 100, h: 96 }
            : kind === 'forestWoodland'
              ? { dx: -46, dy: -106, w: 92, h: 84 }
              : kind === 'forestPine'
                ? { dx: -32, dy: -116, w: 64, h: 96 }
                : { dx: -16, dy: -88, w: 32, h: 74 };

        placedTreePositions.push({ tx, ty });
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
          const fKind: PropDef['kind'] = roll > 0.84 ? 'berryBush' : 'fernFlowers';
          const ftx = tx + (tx < cx ? 1.15 : -1.15);
          const fty = ty + (ty < cy ? 0.95 : -0.95);
          const ftxIdx = Math.floor(ftx);
          const ftyIdx = Math.floor(fty);
          const fOnRoad =
            ftxIdx >= 0 &&
            ftyIdx >= 0 &&
            ftxIdx < this.width &&
            ftyIdx < this.height &&
            (this.tiles[ftyIdx][ftxIdx].kind === 'dirt' || this.tiles[ftyIdx][ftxIdx].kind === 'stones');
          if (
            !fOnRoad &&
            isPropSpotClear({
              tx: ftx,
              ty: fty,
              selfRadius: Math.max(0.95, PROP_SPACING_RADIUS[fKind] ?? 1.0),
              width: this.width,
              height: this.height,
              cx,
              cy,
              waterBodies: bp.waterBodies,
              seedHash: bp.seedHash,
              wallRects: bp.wallRects,
              structureProps: bp.structureProps,
              decorProps: bp.decorProps,
              lootChests: bp.lootChests,
              caveEntrances: bp.caveEntrances,
              neighborCities: bp.neighborCities,
              roads: bp.roads,
              checkRoads: true,
              extraPad: 0.2,
            }) &&
            !placedTreePositions.some((pt) => Math.hypot(ftx - pt.tx, fty - pt.ty) < treeSelfR * 0.7)
          ) {
            this.props.push({
              id: `edge-foliage-${treeId}`,
              kind: fKind,
              tx: ftx,
              ty: fty,
              anchorX: 0.5,
              anchorY: 0.92,
              depthBias: -8,
            });
          }
        }
      }
    }

    this.basePropKinds.clear();
    for (const p of this.props) {
      this.basePropKinds.set(p.id, p.kind);
    }
  }

  private getRawImageForKind(kind: PropDef['kind']): HTMLImageElement {
    if (kind === 'cypressTree') return this.atlas.treeCypress;
    if (kind === 'tradeShip') return this.atlas.tradeShipSE;
    if (kind === 'pavedRoad') return this.atlas.constructionScaffolding;
    return this.atlas[kind];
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
    if (k === 'campfire' || k === 'fernFlowers' || k === 'mushrooms' || k === 'pondCattails' || k === 'pondLilyPads') return;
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
    setSpriteShadowProfile(fringe, { kind: 'none', hasStaticContactAO: true });
    this.objectLayer.addChild(fringe);
    sp.grassFringeSprite = fringe;
    sp.fringeBaseX = fx;
  }

  private syncPropCollider(sp: SpawnedProp): void {
    const spec = SPRITE_COLLIDERS[sp.def.kind];
    if (!spec || sp.removed) {
      sp.colX = sp.baseX;
      sp.colY = sp.baseY;
      sp.colRx = 0;
      sp.colRy = 0;
      return;
    }
    const w = sp.sprite.texture.width;
    const h = sp.sprite.texture.height;
    const effCx = sp.def.flipX ? w - spec.cx : spec.cx;
    const topLeftX = sp.baseX - w * sp.def.anchorX;
    const topLeftY = sp.baseY - h * sp.def.anchorY;
    const elevOffsetPx = Math.round(this.getElevationAt(sp.def.tx, sp.def.ty) * 24);
    sp.colX = topLeftX + effCx;
    // Keep collider centered on z=0 ground plane so resolveWorldMovement aligns 1:1 on elevated terraces
    sp.colY = topLeftY + spec.cy + elevOffsetPx;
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
    this.markNavDirty();
    this.meadowTufts = [];
    this.canopyDapples = [];
    this.groundGlows = [];
    this.doorways.length = 0;

    // 1. Reset & pre-stream initial 800x800 terrain chunks (with procedural Ponds, Lakes, Biomes & Terraces baked seamlessly!)
    this.terrainStreamer.setWaterBodies(this.blueprint.waterBodies, this.blueprint.seedHash);
    this.terrainStreamer.setBiomeAndTerraces(this.blueprint.terraces, this.centerTx, this.centerTy);
    this.terrainStreamer.clearAll();
    this.terrainChunkLayer.removeChildren();
    this.groundLayer.addChild(this.terrainChunkLayer);
    this.cameraBounds = this.terrainStreamer.config.bounds;
    const centerScr = tileToScreen(this.centerTx, this.centerTy, 0);
    this.streamTerrainForViewport(centerScr.x, centerScr.y, 1100, 720, 6);

    // Animated water glints overlay across all procedural ponds/lakes, tilled farm soil beds, staked plans, damage cracks & F3 debug layer
    this.decalLayer.addChild(this.pondRippleLayer);
    this.decalLayer.addChild(this.farmSoilLayer);
    this.decalLayer.addChild(this.stakedPlanLayer);
    this.damageBarLayer.zIndex = 999999;
    this.objectLayer.addChild(this.damageBarLayer);
    this.ambientVfxLayer.zIndex = 999996;
    this.objectLayer.addChild(this.ambientVfxLayer);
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
      const elevZ = this.getElevationAt(def.tx, def.ty);
      const pos = tileToScreen(def.tx, def.ty, elevZ);
      const bx = Math.round(pos.x);
      const by = Math.round(pos.y);
      spr.x = bx;
      spr.y = by;
      spr.zIndex = isoDepth(def.tx, def.ty, elevZ, def.depthBias ?? 0);
      assignPropShadowProfile(spr, def.kind);
      this.objectLayer.addChild(spr);

      // Static bottom-contour Contact AO only — directional cast shadows are projected live on GPU!
      const shAsset = this.envTextures.shadows[def.kind];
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
      } else if (def.kind === 'smallHouseT2') {
        glowSprite = new Sprite(this.envTextures.smallHouseT2Glow);
      } else if (def.kind === 'infirmary') {
        glowSprite = new Sprite(this.envTextures.infirmaryGlow);
      } else if (def.kind === 'infirmaryT2') {
        glowSprite = new Sprite(this.envTextures.infirmaryT2Glow);
      } else if (def.kind === 'timberLonghouse') {
        glowSprite = new Sprite(this.envTextures.timberLonghouseGlow);
      } else if (def.kind === 'timberLonghouseT2') {
        glowSprite = new Sprite(this.envTextures.timberLonghouseT2Glow);
      } else if (def.kind === 'blacksmithForge') {
        glowSprite = new Sprite(this.envTextures.blacksmithForgeGlow);
      } else if (def.kind === 'watchtower') {
        glowSprite = new Sprite(this.envTextures.watchtowerGlow);
      } else if (def.kind === 'lakeDockT2') {
        glowSprite = new Sprite(this.envTextures.lakeDockT2Glow);
      } else if (def.kind === 'ancientShrine') {
        glowSprite = new Sprite(this.envTextures.ancientShrineGlow);
      } else if (def.kind === 'waystoneActive') {
        glowSprite = new Sprite(this.envTextures.waystoneActiveGlow);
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

    // 4. Subtle dappled forest canopy shadows resting along the central woodland clearing rim
    const cx = this.centerTx;
    const cy = this.centerTy;
    const tuftSalt = this.blueprint.seedHash & 0xffff;
    const dappleOffsets: Array<[number, number]> = [
      [-7.0, -6.5],
      [-1.0, -8.5],
      [6.5, -7.5],
      [11.5, -2.5],
      [12.0, 5.0],
      [6.5, 10.5],
      [-2.5, 9.5],
      [-8.5, 5.5],
      [-9.2, -1.2],
    ];
    dappleOffsets.forEach(([ox, oy], i) => {
      const p = tileToScreen(cx + ox, cy + oy, 0);
      const dap = new Sprite(this.envTextures.canopyDapple);
      dap.anchor.set(0.5, 0.5);
      dap.x = Math.round(p.x);
      dap.y = Math.round(p.y);
      dap.alpha = 0.72;
      this.shadowLayer.addChild(dap);
      this.canopyDapples.push({ sprite: dap, baseX: dap.x, baseY: dap.y, phase: i * 1.15 });
    });

    // 5. Interactive Y-sorted Meadow Grass Tufts across the clearing (rises in front of player boots & rustles!)
    for (let gy = cy - 13; gy <= cy + 13; gy += 1.45) {
      for (let gx = cx - 13; gx <= cx + 13; gx += 1.45) {
        const roll = hash2D(Math.floor(gx * 5), Math.floor(gy * 5), 547 + tuftSalt);
        if (roll < 0.58) continue;
        const jx = (hash2D(Math.floor(gx * 7), Math.floor(gy * 7), 619 + tuftSalt) - 0.5) * 1.1;
        const jy = (hash2D(Math.floor(gx * 7), Math.floor(gy * 7), 701 + tuftSalt) - 0.5) * 1.1;
        const tx = gx + jx;
        const ty = gy + jy;
        const p = tileToScreen(tx, ty, 0);
        const bx = Math.round(p.x);
        const by = Math.round(p.y);

        // Strictly avoid any procedural pond/lake water or wet pebbled shoreline!
        const wSample = sampleProceduralWaterAt(this.blueprint.waterBodies, tx, ty, this.blueprint.seedHash);
        if (wSample.inWater || wSample.inShore) continue;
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
        setSpriteShadowProfile(tuft, { kind: 'none', hasStaticContactAO: true });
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
    return getMaxHpForPropKind(kind);
  }

  private isChoppableKind(kind: PropDef['kind']): boolean {
    return isChoppablePropKind(kind);
  }

  private isMinableKind(kind: PropDef['kind']): boolean {
    return isMinablePropKind(kind);
  }

  private collisionCtx(): WorldCollisionContext {
    return {
      width: this.width,
      height: this.height,
      cameraBounds: this.cameraBounds,
      playerCollider: this.playerCollider,
      blueprint: this.blueprint,
      spawnedProps: this.spawnedProps,
      openGateIds: this.openGateIds,
      playerWallRects: this.playerWallRects,
      walkableDockRects: this.walkableDockRects,
    };
  }

  private placementCtx(): WorldPlacementContext {
    return {
      ...this.collisionCtx(),
      envTextures: this.envTextures,
      placementGridGfx: this.placementGridGfx,
      placementGhostSprite: this.placementGhostSprite,
      stakedPlanLayer: this.stakedPlanLayer,
      placedPlans: this.placedPlans,
      sampleGroundKind: (wx, wy) => this.sampleGroundKind(wx, wy),
    };
  }

  private removePropCleanly(sp: SpawnedProp): void {
    sp.removed = true;
    this.removedPropIds.add(sp.def.id);
    this.syncPropCollider(sp);
    this.markNavDirty();
    this.objectLayer.removeChild(sp.sprite);
    if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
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
      if (
        sp.def.kind !== 'berryBush' &&
        sp.def.kind !== 'mushrooms' &&
        sp.def.kind !== 'appleTree' &&
        sp.def.kind !== 'pearTree'
      ) {
        continue;
      }
      const gp = tileToScreen(sp.def.tx, sp.def.ty, 0);
      const dist = Math.hypot(gp.x - pPos.x, (gp.y - 6 - pPos.y) * 2);
      if (dist <= 52 && dist < bestDist) {
        bestDist = dist;
        best = sp;
      }
    }
    return best;
  }

  /** Forages Wild Berries, Woodland Mushrooms, or ripe Highland Orchard fruit (Apples/Pears) */
  forageTarget(sp: SpawnedProp): ForageResult {
    const k = sp.def.kind;
    const kind: ForageResult['kind'] =
      k === 'berryBush'
        ? 'berryBush'
        : k === 'appleTree'
          ? 'appleTree'
          : k === 'pearTree'
            ? 'pearTree'
            : 'mushrooms';
    const hitWorldX = sp.baseX;
    const hitWorldY = sp.baseY - 12;
    const drops: Array<{ itemId: ItemId; count: number }> = [];

    if (kind === 'berryBush') {
      const berryAmt = 2 + (Math.abs(Math.round(sp.baseX + sp.baseY)) % 2); // 2 or 3 Wild Berries
      drops.push({ itemId: 'wild_berries', count: berryAmt });
      sp.def.kind = 'berryBushEmpty';
      sp.sprite.texture = this.envTextures.berryBushEmpty;
      assignPropShadowProfile(sp.sprite, 'berryBushEmpty');
      sp.berryRegrowTimer = 45;
      sp.shakeTimer = 0.24;
      const sh = this.envTextures.shadows.berryBushEmpty;
      if (sp.contactShadowSprite) {
        sp.contactShadowSprite.texture = sh.contactTexture;
        sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
      }
      this.attachPropGrassFringe(sp, Math.round(sp.baseX * 3 + sp.baseY));
    } else if (kind === 'appleTree' || kind === 'pearTree') {
      const isApple = kind === 'appleTree';
      const fruitAmt = 2 + (Math.abs(Math.round(sp.baseX + sp.baseY)) % 2);
      drops.push({ itemId: isApple ? 'highland_apple' : 'golden_pear', count: fruitAmt });
      if (Math.abs(Math.round(sp.baseX * 7 + sp.baseY * 3)) % 3 === 0) {
        drops.push({ itemId: isApple ? 'apple_sapling' : 'pear_sapling', count: 1 });
      }
      sp.def.kind = isApple ? 'appleTreeEmpty' : 'pearTreeEmpty';
      sp.sprite.texture = isApple ? this.envTextures.appleTreeEmpty : this.envTextures.pearTreeEmpty;
      sp.berryRegrowTimer = 90;
      sp.shakeTimer = 0.26;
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
        assignPropShadowProfile(sp.sprite, sp.def.kind);
        const sh = this.envTextures.shadows.treeStump;
        if (sp.contactShadowSprite) {
          sp.contactShadowSprite.texture = sh.contactTexture;
          sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
          sp.contactShadowSprite.x = sp.baseX;
          sp.contactShadowSprite.y = sp.baseY;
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

  /** Rebuilds dynamic tile wall/gate colliders and walkable Lake Dock decks for all standing buildings. */
  rebuildPlayerWallRects(buildings: BuildingManager): void {
    const next: PlayerWallColliderRect[] = [];
    const nextDocks: WalkableDockRect[] = [];
    for (const inst of buildings.getAll()) {
      if (isWalkableDock(inst.defId) && inst.tier >= 1 && inst.state === 'active' && buildings.getBuildingHp(inst) > 0) {
        const curTier = buildings.getCurrentTierDef(inst);
        const { w, h } = getOrientedFootprint(inst.defId, curTier, inst.facing);
        nextDocks.push({
          buildingId: inst.id,
          minTx: inst.tx,
          maxTx: inst.tx + w,
          minTy: inst.ty,
          maxTy: inst.ty + h,
        });
        continue;
      }
      if (!isWallOrGateBuilding(inst.defId) || inst.tier < 1 || inst.state === 'building' || inst.state === 'supplying') {
        continue;
      }
      if (buildings.getBuildingHp(inst) <= 0) continue;
      const curTier = buildings.getCurrentTierDef(inst);
      const { w, h } = getOrientedFootprint(inst.defId, curTier, inst.facing);
      const isStone = inst.defId === 'stone_wall' || inst.defId === 'stone_gate';
      const halfThick = isStone ? 0.42 : 0.32;
      const isGate = isGateBuilding(inst.defId);
      if (inst.facing === 'SE') {
        next.push({
          buildingId: inst.id,
          minTx: inst.tx + 0.05,
          maxTx: inst.tx + w - 0.05,
          minTy: inst.ty + 0.5 - halfThick,
          maxTy: inst.ty + 0.5 + halfThick,
          isPlayerGate: isGate || undefined,
          isOpen: isGate ? Boolean(inst.gateOpen) : undefined,
        });
      } else {
        next.push({
          buildingId: inst.id,
          minTx: inst.tx + 0.5 - halfThick,
          maxTx: inst.tx + 0.5 + halfThick,
          minTy: inst.ty + 0.05,
          maxTy: inst.ty + h - 0.05,
          isPlayerGate: isGate || undefined,
          isOpen: isGate ? Boolean(inst.gateOpen) : undefined,
        });
      }
    }
    // Include built-in coastal City Harbor Piers so players can walk straight onto Oakhaven & Saltmere docks!
    for (const sp of this.blueprint.structureProps) {
      if (sp.kind === 'lakeDock') {
        nextDocks.push({
          buildingId: sp.id,
          minTx: sp.tx - 1.6,
          maxTx: sp.tx + 1.6,
          minTy: sp.ty - 1.2,
          maxTy: sp.ty + 1.2,
        });
      }
    }
    this.playerWallRects = next;
    this.walkableDockRects = nextDocks;
    this.markNavDirty();
  }

  /** Finds the nearest standing player-built gate within `[E]` interact range. */
  findNearbyPlayerGate(playerTx: number, playerTy: number, buildings: BuildingManager): BuildingInstance | null {
    let best: BuildingInstance | null = null;
    let bestDist = Infinity;
    for (const inst of buildings.getAll()) {
      if (!isGateBuilding(inst.defId) || inst.tier < 1 || inst.state === 'building' || inst.state === 'supplying') {
        continue;
      }
      if (buildings.getBuildingHp(inst) <= 0) continue;
      const curTier = buildings.getCurrentTierDef(inst);
      const { w, h } = getOrientedFootprint(inst.defId, curTier, inst.facing);
      const cx = inst.tx + w / 2;
      const cy = inst.ty + h / 2;
      const reach = inst.defId === 'stone_gate' ? 2.75 : 2.35;
      const d = Math.hypot(playerTx - cx, playerTy - cy);
      if (d <= reach && d < bestDist) {
        bestDist = d;
        best = inst;
      }
    }
    return best;
  }

  /** Registers or updates a building's doorway trigger (offline automatically while under construction, breached, or belonging to a neighboring city!) */
  private refreshBuildingDoorway(sp: SpawnedProp, isBreached = false): void {
    const idx = this.doorways.findIndex((d) => d.buildingId === sp.def.id);
    if (idx >= 0) this.doorways.splice(idx, 1);
    if (isBreached || sp.def.id.startsWith('city-')) return;

    if (sp.def.kind === 'campTent') {
      const doorWorldX = sp.colX + 37;
      const doorWorldY = sp.colY + 17;
      const ret = screenToTile(sp.colX + 52, sp.colY + 28, 0);
      this.doorways.push({
        buildingId: sp.def.id,
        interiorId: 'camp-tent',
        label: 'Enter Tent',
        doorWorldX,
        doorWorldY,
        triggerRadiusPx: 42,
        returnTx: ret.x,
        returnTy: ret.y,
        returnFacing: 'SE',
      });
    } else if (sp.def.kind === 'largeTent') {
      const doorWorldX = sp.colX + 50;
      const doorWorldY = sp.colY + 22;
      const ret = screenToTile(sp.colX + 66, sp.colY + 35, 0);
      this.doorways.push({
        buildingId: sp.def.id,
        interiorId: 'large-tent',
        label: 'Enter Large Tent',
        doorWorldX,
        doorWorldY,
        triggerRadiusPx: 48,
        returnTx: ret.x,
        returnTy: ret.y,
        returnFacing: 'SE',
      });
    } else if (sp.def.kind === 'smallHouse' || sp.def.kind === 'smallHouseT2') {
      const isSW = Boolean(sp.def.flipX);
      const isT2 = sp.def.kind === 'smallHouseT2';
      const doorWorldX = sp.colX + (isSW ? -60 : 60);
      const doorWorldY = sp.colY + (isT2 ? 32 : 34);
      const ret = screenToTile(sp.colX + (isSW ? -78 : 78), sp.colY + (isT2 ? 46 : 48), 0);
      this.doorways.push({
        buildingId: sp.def.id,
        interiorId: 'small-house',
        label: isT2 ? 'Enter Family Homestead' : 'Enter Small House',
        doorWorldX,
        doorWorldY,
        triggerRadiusPx: 54,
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
    facing: BuildingFacing = 'SE',
  ): PlacementValidation {
    return validatePlanPlacementOnMap(this.placementCtx(), defId, gridTx, gridTy, playerTx, playerTy, buildings, farm, facing);
  }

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
    return updatePlacementPreviewOnMap(
      this.placementCtx(),
      active,
      defId,
      facing,
      mouseWorldX,
      mouseWorldY,
      playerTx,
      playerTy,
      buildings,
      farm,
    );
  }

  validateSaplingPlanting(
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
  ): SaplingValidation {
    return validateSaplingPlantingOnMap(this.placementCtx(), worldX, worldY, playerTx, playerTy, buildings);
  }

  updateSaplingPreview(
    active: boolean,
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
  ): SaplingValidation | null {
    return updateSaplingPreviewOnMap(this.placementCtx(), active, worldX, worldY, playerTx, playerTy, buildings);
  }

  isNearPondShore(playerTx: number, playerTy: number): boolean {
    return isNearPondShoreTile(this.collisionCtx(), playerTx, playerTy);
  }

  validateFarmAction(
    mode: 'till' | 'water' | 'seed',
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
    farm: FarmManager,
  ): FarmActionValidation {
    return validateFarmActionOnMap(this.placementCtx(), mode, worldX, worldY, playerTx, playerTy, buildings, farm);
  }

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
    return updateFarmPreviewOnMap(this.placementCtx(), active, mode, worldX, worldY, playerTx, playerTy, buildings, farm);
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
                : plot.cropId === 'melon'
                  ? this.envTextures.cropMelon[stage - 1]
                  : plot.cropId === 'pumpkin'
                    ? this.envTextures.cropPumpkin[stage - 1]
                    : plot.cropId === 'frostroot'
                      ? this.envTextures.cropFrostroot[stage - 1]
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
        setSpriteShadowProfile(
          vis.cropSprite,
          stage === 0 ? { kind: 'none', hasStaticContactAO: true } : { kind: 'standard', contactRx: 7, contactRy: 3.5 },
        );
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

  validateChestPlacement(
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
    farm: FarmManager,
  ): SaplingValidation {
    return validateChestPlacementOnMap(this.placementCtx(), worldX, worldY, playerTx, playerTy, buildings, farm);
  }

  updateChestPreview(
    active: boolean,
    worldX: number,
    worldY: number,
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
    farm: FarmManager,
  ): SaplingValidation | null {
    return updateChestPreviewOnMap(this.placementCtx(), active, worldX, worldY, playerTx, playerTy, buildings, farm);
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

  /** Finds the closest interactive Timber or Stone Fortress Gate within interact range (`[E] Open / Close Gate`) */
  findNearbyBanditGate(playerTx: number, playerTy: number): FortressGateSpec | null {
    let best: FortressGateSpec | null = null;
    let bestDist = Infinity;
    for (const g of this.blueprint.gates) {
      const reach = g.style === 'stone' ? 2.75 : 2.35;
      const d = Math.hypot(playerTx - g.tx, playerTy - g.ty);
      if (d <= reach && d < bestDist) {
        bestDist = d;
        best = g;
      }
    }
    return best;
  }

  isGateOpen(gateId: string): boolean {
    return this.openGateIds.has(gateId);
  }

  /** Swings any Timber or Stone Fortress Gate between Closed (solid) and Open (walkable archway) */
  setGateOpen(gateId: string, open: boolean): void {
    const gSpec = this.blueprint.gates.find((g) => g.id === gateId);
    if (!gSpec) return;
    if (open) this.openGateIds.add(gateId);
    else this.openGateIds.delete(gateId);

    const desiredKind: PropDef['kind'] =
      gSpec.style === 'stone'
        ? open
          ? 'stoneGateOpen'
          : 'stoneGateClosed'
        : open
          ? 'banditGateOpen'
          : 'banditGateClosed';
    const def = this.props.find((p) => p.id === gSpec.propId);
    if (def) def.kind = desiredKind;
    const sp = this.spawnedProps.find((p) => p.def.id === gSpec.propId);
    if (sp) {
      sp.def.kind = desiredKind;
      sp.sprite.texture = this.envTextures[desiredKind];
      assignPropShadowProfile(sp.sprite, desiredKind);
      const shAsset = this.envTextures.shadows[desiredKind];
      if (sp.contactShadowSprite) {
        sp.contactShadowSprite.texture = shAsset.contactTexture;
        sp.contactShadowSprite.pivot.set(shAsset.pivotX, shAsset.pivotY);
      }
    }
    this.markNavDirty();
  }

  markNavDirty(): void {
    this.navDirty = true;
  }

  private ensureNavGridFresh(): void {
    if (!this.navDirty) return;
    this.navDirty = false;
    const solidCircles: NavObstacleCircle[] = [];
    for (const sp of this.spawnedProps) {
      if (sp.removed || sp.colRx <= 0) continue;
      const center = screenToTile(sp.colX, sp.colY, 0);
      const radiusTiles = Math.max(sp.colRx / 24, sp.colRy / 12) + 0.12;
      solidCircles.push({ tx: center.x, ty: center.y, radiusTiles });
    }
    this.navGrid.rebuild({
      width: this.width,
      height: this.height,
      tiles: this.tiles,
      waterBodies: this.blueprint.waterBodies,
      seedHash: this.blueprint.seedHash,
      wallRects: this.blueprint.wallRects,
      openGateIds: this.openGateIds,
      playerWallRects: this.playerWallRects,
      walkableDockRects: this.walkableDockRects,
      solidCircles,
    });
  }

  getNavGridVersion(): number {
    this.ensureNavGridFresh();
    return this.navGrid.version;
  }

  isNpcTilePassable(tx: number, ty: number, allowPlayerGates = true): boolean {
    this.ensureNavGridFresh();
    return this.navGrid.isPassable(tx, ty, allowPlayerGates);
  }

  hasClearNpcLineOfSight(x0: number, y0: number, x1: number, y1: number, allowPlayerGates = true): boolean {
    this.ensureNavGridFresh();
    return this.navGrid.hasLineOfSight(x0, y0, x1, y1, allowPlayerGates);
  }

  findNpcPath(startTx: number, startTy: number, goalTx: number, goalTy: number, opts?: NavPathOptions): TilePoint[] {
    this.ensureNavGridFresh();
    return this.navGrid.findPath(startTx, startTy, goalTx, goalTy, opts);
  }

  toggleGate(gateId: string): boolean {
    const next = !this.openGateIds.has(gateId);
    this.setGateOpen(gateId, next);
    return next;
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
      setSpriteShadowProfile(spr, { kind: 'standard', contactRx: 8, contactRy: 3.5 });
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

  /** Plants an Orchard fruit tree (Apple or Pear) cleanly on open ground */
  plantOrchardTree(centerTx: number, centerTy: number, kind: 'appleTree' | 'pearTree'): { worldX: number; worldY: number } {
    this.clearCosmeticFoliageInFootprint(Math.floor(centerTx), Math.floor(centerTy), 1, 1);
    const def: PropDef = {
      id: `planted-orchard-${this.nextSaplingId++}`,
      kind,
      tx: centerTx,
      ty: centerTy,
      anchorX: 0.5,
      anchorY: 0.92,
      depthBias: 16,
    };
    this.props.push(def);
    const spr = new Sprite(this.envTextures[kind]);
    spr.anchor.set(def.anchorX, def.anchorY);
    const z = this.getElevationAt(def.tx, def.ty);
    const pos = tileToScreen(def.tx, def.ty, z);
    const bx = Math.round(pos.x);
    const by = Math.round(pos.y);
    spr.x = bx;
    spr.y = by;
    spr.zIndex = isoDepth(def.tx, def.ty, z, def.depthBias ?? 0);
    assignPropShadowProfile(spr, kind);
    this.objectLayer.addChild(spr);

    const sh = this.envTextures.shadows[kind];
    const contactShadowSprite = new Sprite(sh.contactTexture);
    contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
    contactShadowSprite.x = bx;
    contactShadowSprite.y = by;
    this.shadowLayer.addChild(contactShadowSprite);

    const sp: SpawnedProp = {
      def,
      sprite: spr,
      contactShadowSprite,
      baseX: bx,
      baseY: by,
      colX: bx,
      colY: by,
      colRx: 0,
      colRy: 0,
      hp: 4,
      maxHp: 4,
      shakeTimer: 0.22,
      berryRegrowTimer: 0,
      growthTimer: 0,
      removed: false,
    };
    this.syncPropCollider(sp);
    this.attachPropGrassFringe(sp, Math.round(bx * 7 + by));
    this.spawnedProps.push(sp);
    return { worldX: bx, worldY: by - 4 };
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
    assignPropShadowProfile(spr, 'plantedSapling');
    this.objectLayer.addChild(spr);

    const sh = this.envTextures.shadows.plantedSapling;
    const contactShadowSprite = new Sprite(sh.contactTexture);
    contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
    contactShadowSprite.x = bx;
    contactShadowSprite.y = by;
    this.shadowLayer.addChild(contactShadowSprite);

    const sp: SpawnedProp = {
      def,
      sprite: spr,
      contactShadowSprite,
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
    assignPropShadowProfile(sp.sprite, sp.def.kind);
    if (sp.contactShadowSprite) {
      sp.contactShadowSprite.texture = sh.contactTexture;
      sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
      sp.contactShadowSprite.x = sp.baseX;
      sp.contactShadowSprite.y = sp.baseY;
    }
    this.syncPropCollider(sp);
    if (sp.colRy > 0) {
      const footTile = screenToTile(sp.colX, sp.colY, 0);
      sp.sprite.zIndex = isoDepth(footTile.x, footTile.y, 0, sp.def.depthBias ?? 0);
    }
    this.attachPropGrassFringe(sp, Math.round(sp.baseX * 7 + sp.baseY));
  }

  private redrawStakedPlans(): void {
    redrawStakedPlansOnMap(this.stakedPlanLayer, this.placedPlans);
  }

  /** Auto-clears ONLY non-resource cosmetic foliage (ferns, grass tufts, and shoreline cattails/lilies for Lake Docks) */
  private clearCosmeticFoliageInFootprint(gridTx: number, gridTy: number, w: number, h: number, includeShoreDecor = false): void {
    for (const sp of this.spawnedProps) {
      if (sp.removed) continue;
      const isCosmetic =
        sp.def.kind === 'fernFlowers' ||
        (includeShoreDecor && (sp.def.kind === 'pondCattails' || sp.def.kind === 'pondLilyPads'));
      if (!isCosmetic) continue;
      if (sp.def.tx >= gridTx - 0.3 && sp.def.tx <= gridTx + w + 0.3 && sp.def.ty >= gridTy - 0.3 && sp.def.ty <= gridTy + h + 0.3) {
        sp.removed = true;
        this.removedPropIds.add(sp.def.id);
        this.objectLayer.removeChild(sp.sprite);
        if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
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
    const { w, h } = getOrientedFootprint(inst.defId, tNext, inst.facing);
    this.clearCosmeticFoliageInFootprint(inst.tx, inst.ty, w, h, isWalkableDock(inst.defId));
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

  /** Removes a cancelled/deleted building plan or demolished defense/road cleanly from the map */
  removeBuildingPlanVisual(buildingId: string, buildings?: BuildingManager): boolean {
    const inst = buildings?.get(buildingId);
    let needsRebake = false;
    if (inst && isWalkableRoad(inst.defId) && inst.tier >= 1 && inst.state === 'active') {
      this.stampPavedRoadTiles(inst, buildings!, true);
      needsRebake = true;
    }
    this.placedPlans.delete(buildingId);
    this.buildingProgress.delete(buildingId);
    this.buildingHealth.delete(buildingId);
    this.redrawStakedPlans();

    const pIdx = this.props.findIndex((p) => p.id === buildingId);
    if (pIdx >= 0) this.props.splice(pIdx, 1);

    const spIdx = this.spawnedProps.findIndex((p) => p.def.id === buildingId);
    if (spIdx >= 0) {
      const sp = this.spawnedProps[spIdx];
      sp.removed = true;
      this.objectLayer.removeChild(sp.sprite);
      if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
      if (sp.glowSprite) this.glowLayer.removeChild(sp.glowSprite);
      if (sp.grassFringeSprite) {
        this.objectLayer.removeChild(sp.grassFringeSprite);
        sp.grassFringeSprite.destroy();
      }
      this.spawnedProps.splice(spIdx, 1);
    }

    const dIdx = this.doorways.findIndex((d) => d.buildingId === buildingId);
    if (dIdx >= 0) this.doorways.splice(dIdx, 1);

    if (buildings) {
      this.rebuildPlayerWallRects(buildings);
    } else {
      this.playerWallRects = this.playerWallRects.filter((w) => w.buildingId !== buildingId);
      this.walkableDockRects = this.walkableDockRects.filter((d) => d.buildingId !== buildingId);
    }
    return needsRebake;
  }

  /** Stamps cobblestone `'stones'` (or reverts to `'grass'`) tiles beneath a 2×2 Paved Stone Road segment. */
  private stampPavedRoadTiles(inst: BuildingInstance, buildings: BuildingManager, revertToGrass = false): void {
    const tier = buildings.getCurrentTierDef(inst);
    const w = tier.footprintTiles.w;
    const h = tier.footprintTiles.h;
    const gx0 = Math.floor(inst.tx);
    const gy0 = Math.floor(inst.ty);
    const targetKind: GroundKind = revertToGrass ? 'grass' : 'stones';
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = gx0 + dx;
        const ty = gy0 + dy;
        if (tx >= 0 && ty >= 0 && tx < this.width && ty < this.height) {
          this.tiles[ty][tx].kind = targetKind;
        }
      }
    }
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
    assignPropShadowProfile(spr, def.kind);
    this.objectLayer.addChild(spr);

    const sh = this.envTextures.shadows[def.kind];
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
    if (
      def.kind === 'campTent' ||
      def.kind === 'largeTent' ||
      def.kind === 'smallHouse' ||
      def.kind === 'smallHouseT2' ||
      def.kind === 'timberLonghouse' ||
      def.kind === 'timberLonghouseT2' ||
      def.kind === 'infirmary' ||
      def.kind === 'infirmaryT2' ||
      def.kind === 'blacksmithForge' ||
      def.kind === 'watchtower' ||
      def.kind === 'lakeDockT2'
    ) {
      const gTex =
        def.kind === 'smallHouse'
          ? this.envTextures.smallHouseGlow
          : def.kind === 'smallHouseT2'
            ? this.envTextures.smallHouseT2Glow
            : def.kind === 'timberLonghouse'
              ? this.envTextures.timberLonghouseGlow
              : def.kind === 'timberLonghouseT2'
                ? this.envTextures.timberLonghouseT2Glow
                : def.kind === 'infirmary'
                  ? this.envTextures.infirmaryGlow
                  : def.kind === 'infirmaryT2'
                    ? this.envTextures.infirmaryT2Glow
                    : def.kind === 'blacksmithForge'
                      ? this.envTextures.blacksmithForgeGlow
                      : def.kind === 'lakeDockT2'
                        ? this.envTextures.lakeDockT2Glow
                        : def.kind === 'watchtower'
                          ? this.envTextures.watchtowerGlow
                          : def.kind === 'largeTent'
                            ? this.envTextures.largeTentGlow
                            : this.envTextures.campTentGlow;
      const g = new Sprite(gTex);
      g.anchor.set(def.anchorX, def.anchorY);
      if (def.flipX) g.scale.x = -1;
      g.x = bx;
      g.y = by;
      g.blendMode = 'add';
      g.alpha = 0;
      this.glowLayer.addChild(g);
      sp.glowSprite = g;
    }
    this.syncPropCollider(sp);
    if (sp.colRy > 0) {
      const footTile = screenToTile(sp.colX, sp.colY, 0);
      spr.zIndex = isoDepth(footTile.x, footTile.y, 0, def.depthBias ?? 0);
    } else {
      spr.zIndex = isoDepth(def.tx, def.ty, 0, def.depthBias ?? 0);
    }
    if (def.kind !== 'spikeTrap' && def.kind !== 'lakeDock' && def.kind !== 'lakeDockT2') {
      this.attachPropGrassFringe(sp, Math.round(bx * 5 + by));
    }
    this.spawnedProps.push(sp);
    return sp;
  }

  /**
   * Synchronizes a building's live visual state (staked plan -> timber scaffolding -> completed tier sprite,
   * collider, ground shadows, glow mask, foreground grass fringe, doorway & organic terrain blending!).
   */
  syncBuildingVisual(inst: BuildingInstance, buildings: BuildingManager): boolean {
    const curHp = buildings.getBuildingHp(inst);
    const maxHp = buildings.getBuildingMaxHp(inst);
    const isBreached = inst.state === 'damaged' && curHp <= 0;
    this.buildingProgress.set(inst.id, {
      workDone: inst.workDone,
      workRequired: inst.workRequired,
      isBuilding: inst.state === 'building',
    });
    this.buildingHealth.set(inst.id, {
      hp: curHp,
      maxHp,
      damaged: inst.state === 'damaged' || curHp < maxHp,
    });

    const bDef = BUILDING_DEFS[inst.defId];
    const curTier = buildings.getCurrentTierDef(inst);

    // Case 1: Grid-placed unbuilt plan awaiting materials (`tier === 0 && state === 'supplying'`)
    if (bDef.placeableOnGrid && inst.tier === 0 && inst.state === 'supplying') {
      const existing = this.spawnedProps.find((p) => p.def.id === inst.id);
      if (existing) this.removeBuildingPlanVisual(inst.id, buildings);
      this.placeBuildingPlanVisual(inst, buildings);
      this.rebuildPlayerWallRects(buildings);
      return false;
    }

    // Remove staked plan lines once scaffolding or completed building is up
    if (this.placedPlans.has(inst.id)) {
      this.placedPlans.delete(inst.id);
      this.redrawStakedPlans();
    }

    // Completed Paved Stone Roads bake directly into 'stones' terrain tiles with zero blocking sprite!
    if (isWalkableRoad(inst.defId) && inst.tier >= 1 && inst.state === 'active') {
      const existing = this.spawnedProps.find((p) => p.def.id === inst.id);
      if (existing) {
        existing.removed = true;
        this.objectLayer.removeChild(existing.sprite);
        if (existing.contactShadowSprite) this.shadowLayer.removeChild(existing.contactShadowSprite);
        if (existing.glowSprite) this.glowLayer.removeChild(existing.glowSprite);
        if (existing.grassFringeSprite) {
          this.objectLayer.removeChild(existing.grassFringeSprite);
          existing.grassFringeSprite.destroy();
        }
        const idx = this.spawnedProps.indexOf(existing);
        if (idx >= 0) this.spawnedProps.splice(idx, 1);
      }
      if (!this.blendedBuildings.has(inst.id)) {
        this.blendedBuildings.add(inst.id);
        this.stampPavedRoadTiles(inst, buildings, false);
        return true;
      }
      this.stampPavedRoadTiles(inst, buildings, false);
      return false;
    }

    let desiredKind: PropDef['kind'] =
      inst.state === 'building' ? 'constructionScaffolding' : curTier.exteriorPropKind;
    if (inst.state !== 'building' && isGateBuilding(inst.defId)) {
      desiredKind =
        inst.defId === 'stone_gate'
          ? inst.gateOpen
            ? 'stoneGateOpen'
            : 'stoneGateClosed'
          : inst.gateOpen
            ? 'banditGateOpen'
            : 'banditGateClosed';
    }
    const wantFlipX =
      desiredKind !== 'guardPost' &&
      (desiredKind === 'smallHouse' ||
        desiredKind === 'smallHouseT2' ||
        desiredKind === 'timberLonghouse' ||
        desiredKind === 'timberLonghouseT2' ||
        desiredKind === 'infirmary' ||
        desiredKind === 'infirmaryT2' ||
        desiredKind === 'workbench' ||
        desiredKind === 'lakeDock' ||
        desiredKind === 'lakeDockT2' ||
        isWallOrGateBuilding(inst.defId)) &&
      inst.facing === 'SW';
    const wantAnchorX = desiredKind === 'guardPost' ? 0.31 : desiredKind === 'campTent' ? 0.48 : 0.5;
    const wantAnchorY =
      desiredKind === 'smallHouse' ||
      desiredKind === 'smallHouseT2' ||
      desiredKind === 'timberLonghouse' ||
      desiredKind === 'timberLonghouseT2' ||
      desiredKind === 'blacksmithForge' ||
      desiredKind === 'infirmary' ||
      desiredKind === 'infirmaryT2' ||
      desiredKind === 'granary' ||
      desiredKind === 'chickenCoop' ||
      desiredKind === 'livestockBarn' ||
      desiredKind === 'livestockBarnT2' ||
      desiredKind === 'horseStable'
        ? 0.86
        : desiredKind === 'watchtower'
          ? 0.89
          : desiredKind === 'ballistaTower'
            ? 0.86
                    : desiredKind === 'spikeTrap'
                    ? 0.82
                    : desiredKind === 'lakeDock' || desiredKind === 'lakeDockT2'
                      ? 0.62
                      : desiredKind === 'tradeShip'
                        ? 0.64
                        : desiredKind === 'guardPost'
                ? 0.91
                : desiredKind === 'palisadeWall'
                  ? 0.804
                  : desiredKind === 'banditGateClosed' || desiredKind === 'banditGateOpen'
                    ? 0.809
                    : desiredKind === 'stoneFortWall'
                      ? 0.795
                      : desiredKind === 'stoneGateClosed' || desiredKind === 'stoneGateOpen'
                        ? 0.828
                        : 0.92;
    const wantDepthBias =
      desiredKind === 'smallHouse' || desiredKind === 'smallHouseT2'
        ? 140
        : desiredKind === 'blacksmithForge' ||
            desiredKind === 'infirmary' ||
            desiredKind === 'infirmaryT2' ||
            desiredKind === 'granary' ||
            desiredKind === 'timberLonghouse' ||
            desiredKind === 'timberLonghouseT2' ||
            desiredKind === 'chickenCoop' ||
            desiredKind === 'livestockBarn' ||
            desiredKind === 'livestockBarnT2' ||
            desiredKind === 'horseStable'
          ? 130
          : desiredKind === 'spikeTrap'
          ? -12
          : desiredKind === 'lakeDock' || desiredKind === 'lakeDockT2'
            ? -80
            : desiredKind === 'watchtower' || desiredKind === 'ballistaTower'
            ? 28
            : desiredKind === 'guardPost' || isGateBuilding(inst.defId)
              ? 18
              : desiredKind === 'marketChest' || desiredKind === 'tradeCart'
                ? 20
                : desiredKind === 'tradeShip'
                  ? 16
                  : isWallOrGateBuilding(inst.defId)
                  ? 10
                  : 110;

    let sp = this.spawnedProps.find((p) => p.def.id === inst.id);
    if (!sp) {
      const targetTier = inst.state === 'building' ? buildings.getNextTierDef(inst) ?? curTier : curTier;
      const tFoot = getOrientedFootprint(inst.defId, targetTier, inst.facing);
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
        depthBias: wantDepthBias,
        occluder:
          desiredKind !== 'constructionScaffolding' &&
          desiredKind !== 'spikeTrap' &&
          desiredKind !== 'lakeDock' &&
          desiredKind !== 'lakeDockT2',
        occludeBox:
          desiredKind === 'smallHouse' ||
          desiredKind === 'smallHouseT2' ||
          desiredKind === 'timberLonghouse' ||
          desiredKind === 'timberLonghouseT2' ||
          desiredKind === 'infirmary' ||
          desiredKind === 'infirmaryT2'
            ? { dx: -136, dy: -224, w: 272, h: 175 }
            : desiredKind === 'blacksmithForge'
              ? { dx: -110, dy: -175, w: 220, h: 135 }
              : desiredKind === 'granary'
                ? { dx: -96, dy: -180, w: 192, h: 135 }
                : desiredKind === 'livestockBarn' || desiredKind === 'livestockBarnT2'
                  ? { dx: -115, dy: -206, w: 230, h: 155 }
                  : desiredKind === 'horseStable'
                    ? { dx: -120, dy: -178, w: 240, h: 130 }
                    : desiredKind === 'chickenCoop'
                      ? { dx: -80, dy: -130, w: 160, h: 95 }
                      : desiredKind === 'watchtower'
                        ? { dx: -48, dy: -162, w: 96, h: 120 }
                        : desiredKind === 'largeTent'
                          ? { dx: -102, dy: -160, w: 204, h: 126 }
                          : desiredKind === 'campTent'
                            ? { dx: -80, dy: -118, w: 160, h: 96 }
                            : desiredKind === 'stoneGateClosed' || desiredKind === 'stoneGateOpen'
                              ? { dx: -94, dy: -214, w: 188, h: 162 }
                              : desiredKind === 'banditGateClosed' || desiredKind === 'banditGateOpen'
                                ? { dx: -76, dy: -136, w: 152, h: 100 }
                                : undefined,
      });
    }

    let needsTerrainRebake = false;
    if (
      (desiredKind === 'smallHouse' ||
        desiredKind === 'smallHouseT2' ||
        desiredKind === 'timberLonghouse' ||
        desiredKind === 'timberLonghouseT2' ||
        desiredKind === 'blacksmithForge' ||
        desiredKind === 'infirmary' ||
        desiredKind === 'infirmaryT2' ||
        desiredKind === 'granary' ||
        desiredKind === 'chickenCoop' ||
        desiredKind === 'livestockBarn' ||
        desiredKind === 'livestockBarnT2' ||
        desiredKind === 'horseStable') &&
      inst.tier >= 1 &&
      inst.state === 'active' &&
      !this.blendedBuildings.has(inst.id)
    ) {
      this.blendPermanentBuildingGround(inst, buildings);
      needsTerrainRebake = true;
    }

    if (sp.def.kind !== desiredKind || Boolean(sp.def.flipX) !== wantFlipX) {
      sp.def.kind = desiredKind;
      sp.def.anchorX = wantAnchorX;
      sp.def.anchorY = wantAnchorY;
      sp.def.flipX = wantFlipX;
      sp.def.depthBias = wantDepthBias;
      sp.def.occluder =
        desiredKind !== 'constructionScaffolding' &&
        desiredKind !== 'spikeTrap' &&
        desiredKind !== 'lakeDock' &&
        desiredKind !== 'lakeDockT2';
      sp.def.occludeBox =
        desiredKind === 'smallHouse' ||
        desiredKind === 'smallHouseT2' ||
        desiredKind === 'timberLonghouse' ||
        desiredKind === 'timberLonghouseT2' ||
        desiredKind === 'infirmary' ||
        desiredKind === 'infirmaryT2'
          ? { dx: -136, dy: -224, w: 272, h: 175 }
          : desiredKind === 'blacksmithForge'
            ? { dx: -110, dy: -175, w: 220, h: 135 }
            : desiredKind === 'granary'
              ? { dx: -96, dy: -180, w: 192, h: 135 }
              : desiredKind === 'livestockBarn' || desiredKind === 'livestockBarnT2'
                ? { dx: -115, dy: -206, w: 230, h: 155 }
                : desiredKind === 'horseStable'
                  ? { dx: -120, dy: -178, w: 240, h: 130 }
                  : desiredKind === 'chickenCoop'
                    ? { dx: -80, dy: -130, w: 160, h: 95 }
                    : desiredKind === 'watchtower'
                      ? { dx: -48, dy: -162, w: 96, h: 120 }
                      : desiredKind === 'largeTent'
                        ? { dx: -102, dy: -160, w: 204, h: 126 }
                        : desiredKind === 'campTent'
                          ? { dx: -80, dy: -118, w: 160, h: 96 }
                          : desiredKind === 'stoneGateClosed' || desiredKind === 'stoneGateOpen'
                            ? { dx: -94, dy: -214, w: 188, h: 162 }
                            : desiredKind === 'banditGateClosed' || desiredKind === 'banditGateOpen'
                              ? { dx: -76, dy: -136, w: 152, h: 100 }
                              : undefined;

      sp.sprite.texture = this.envTextures[desiredKind];
      sp.sprite.anchor.set(sp.def.anchorX, sp.def.anchorY);
      sp.sprite.scale.x = wantFlipX ? -1 : 1;

      if (sp.glowSprite) {
        this.glowLayer.removeChild(sp.glowSprite);
        sp.glowSprite = undefined;
      }
      if (
        desiredKind === 'campTent' ||
        desiredKind === 'largeTent' ||
        desiredKind === 'smallHouse' ||
        desiredKind === 'smallHouseT2' ||
        desiredKind === 'infirmary' ||
        desiredKind === 'infirmaryT2' ||
        desiredKind === 'timberLonghouse' ||
        desiredKind === 'timberLonghouseT2' ||
        desiredKind === 'blacksmithForge' ||
        desiredKind === 'watchtower' ||
        desiredKind === 'lakeDockT2' ||
        desiredKind === 'waystoneActive'
      ) {
        const gTex =
          desiredKind === 'smallHouse'
            ? this.envTextures.smallHouseGlow
            : desiredKind === 'smallHouseT2'
              ? this.envTextures.smallHouseT2Glow
              : desiredKind === 'infirmary'
                ? this.envTextures.infirmaryGlow
                : desiredKind === 'infirmaryT2'
                  ? this.envTextures.infirmaryT2Glow
                  : desiredKind === 'timberLonghouse'
                    ? this.envTextures.timberLonghouseGlow
                    : desiredKind === 'timberLonghouseT2'
                      ? this.envTextures.timberLonghouseT2Glow
                      : desiredKind === 'blacksmithForge'
                        ? this.envTextures.blacksmithForgeGlow
                        : desiredKind === 'watchtower'
                          ? this.envTextures.watchtowerGlow
                          : desiredKind === 'lakeDockT2'
                            ? this.envTextures.lakeDockT2Glow
                            : desiredKind === 'waystoneActive'
                              ? this.envTextures.waystoneActiveGlow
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
      assignPropShadowProfile(sp.sprite, desiredKind);
      if (sp.contactShadowSprite) {
        sp.contactShadowSprite.texture = sh.contactTexture;
        sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
        sp.contactShadowSprite.scale.x = wantFlipX ? -1 : 1;
        sp.contactShadowSprite.x = sp.baseX;
        sp.contactShadowSprite.y = sp.baseY;
      }

      this.syncPropCollider(sp);
      const footTile = screenToTile(sp.colX, sp.colY, 0);
      sp.sprite.zIndex =
        desiredKind === 'lakeDock' || desiredKind === 'lakeDockT2'
          ? isoDepth(sp.def.tx, sp.def.ty, 0, sp.def.depthBias ?? -80)
          : isoDepth(footTile.x, footTile.y, 0, sp.def.depthBias ?? 0);
      if (desiredKind !== 'spikeTrap' && desiredKind !== 'lakeDock' && desiredKind !== 'lakeDockT2') {
        this.attachPropGrassFringe(sp, Math.round(sp.baseX * 5 + sp.baseY));
      }
    }

    // Visual structural wear & breach tint (clear instant readability during raids!)
    if (isBreached) {
      sp.sprite.tint = 0x8c7e76;
      sp.sprite.alpha = isDefenseBuilding(inst.defId) ? 0.62 : 0.92;
    } else if (inst.state === 'damaged') {
      sp.sprite.tint = 0xebd6c8;
      sp.sprite.alpha = 1;
    } else {
      sp.sprite.tint = 0xffffff;
      sp.sprite.alpha = 1;
    }

    this.refreshBuildingDoorway(sp, isBreached);
    this.rebuildPlayerWallRects(buildings);
    this.markNavDirty();
    return needsTerrainRebake;
  }

  /** Dims parked `trade_cart` and `trade_ship` sprites while an NPC caravan/ship is actively out on a trade route. */
  syncTradeCartUsage(diplomacy: import('../sim/diplomacy').DiplomacyManager, buildings: BuildingManager): void {
    for (const inst of buildings.getAll()) {
      if ((inst.defId !== 'trade_cart' && inst.defId !== 'trade_ship') || inst.tier < 1 || inst.state === 'building' || inst.state === 'supplying') continue;
      const sp = this.spawnedProps.find((p) => p.def.id === inst.id && !p.removed);
      if (!sp) continue;
      const inUse =
        inst.defId === 'trade_ship'
          ? diplomacy.isShipPhysicallyAway(inst.id)
          : diplomacy.isCartPhysicallyAway(inst.id);
      sp.sprite.alpha = inUse ? 0.28 : 1;
      if (sp.contactShadowSprite) sp.contactShadowSprite.alpha = inUse ? 0.25 : 1;
    }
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

  /** Finds an actively building scaffolding site OR damaged structure within Hammer swing reach */
  findBuildingToHammer(
    playerTx: number,
    playerTy: number,
    buildings: BuildingManager,
  ): { id: string; hitX: number; hitY: number; isRepair: boolean } | null {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    let best: { id: string; hitX: number; hitY: number; isRepair: boolean } | null = null;
    let bestDist = Infinity;

    for (const inst of buildings.getAll()) {
      const isRepair =
        inst.state === 'damaged' &&
        buildings.getBuildingHp(inst) < buildings.getBuildingMaxHp(inst);
      if (inst.state !== 'building' && !isRepair) continue;
      const sp = this.spawnedProps.find((p) => p.def.id === inst.id && !p.removed);
      if (!sp) continue;
      const rx = Math.max(36, sp.colRx) + 42;
      const ry = Math.max(20, sp.colRy) + 26;
      const normD = Math.hypot((pPos.x - sp.colX) / rx, (pPos.y - sp.colY) / ry);
      if (normD <= 1.0 && normD < bestDist) {
        bestDist = normD;
        best = { id: inst.id, hitX: sp.colX, hitY: sp.colY - 24, isRepair };
      }
    }
    return best;
  }

  shakeBuilding(buildingId: string): void {
    const sp = this.spawnedProps.find((p) => p.def.id === buildingId);
    if (sp) sp.shakeTimer = 0.24;
  }

  /** Returns all procedurally placed rocky cave outcroppings in this world */
  getCaveEntrances(): readonly CaveEntranceSpec[] {
    return this.blueprint.caveEntrances;
  }

  /** Finds a nearby rocky cave outcropping mouth archway for `[E] Enter Cave` */
  findNearbyCaveEntrance(playerTx: number, playerTy: number): CaveEntranceSpec | null {
    let best: CaveEntranceSpec | null = null;
    let bestDist = Infinity;
    for (const c of this.blueprint.caveEntrances) {
      const mx = c.exitReturnTx - 0.35;
      const my = c.exitReturnTy - 0.35;
      const d = Math.hypot(playerTx - mx, playerTy - my);
      if (d <= 2.25 && d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
    return best;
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

  resolveMovement(
    targetTx: number,
    targetTy: number,
    fromTx?: number,
    fromTy?: number,
    allowPlayerGates = false,
  ): { tx: number; ty: number } {
    return resolveWorldMovement(this.collisionCtx(), targetTx, targetTy, fromTx, fromTy, allowPlayerGates);
  }

  isPositionBlockedForSpawn(tx: number, ty: number, wallPad = 0.45): boolean {
    return isWorldPositionBlockedForSpawn(this.collisionCtx(), tx, ty, wallPad);
  }

  findSafeSpawnPosition(tx: number, ty: number, maxRadius = 8.5): { tx: number; ty: number } {
    return findSafeWorldSpawnPosition(this.collisionCtx(), tx, ty, maxRadius);
  }

  resolveBoatMovement(targetTx: number, targetTy: number, fromTx?: number, fromTy?: number): { tx: number; ty: number } {
    return resolveBoatWorldMovement(this.collisionCtx(), targetTx, targetTy, fromTx, fromTy);
  }

  findSafeDisembarkPosition(boatTx: number, boatTy: number, maxRadius = 3.4): { tx: number; ty: number; onDock: boolean } | null {
    return findSafeDisembarkTile(this.collisionCtx(), boatTx, boatTy, maxRadius);
  }

  isPointOverWater(wx: number, wy: number): boolean {
    return isPointOverPondWater(this.collisionCtx(), wx, wy);
  }

  sampleWaterAtTile(tx: number, ty: number) {
    return sampleProceduralWaterAt(this.blueprint.waterBodies, tx, ty, this.blueprint.seedHash);
  }

  validateBoatLaunch(worldX: number, worldY: number, playerTx: number, playerTy: number) {
    return validateBoatLaunchOnMap(this.collisionCtx(), worldX, worldY, playerTx, playerTy);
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

  /** Triggers a crisp 3-frame snap-fire & reload recoil on a Heavy Ballista sprite */
  triggerBallistaRecoil(buildingId: string): void {
    this.ballistaRecoilTimers.set(buildingId, 0.36);
  }

  update(
    dt: number,
    emissiveStrength: number,
    timeSec: number,
    shadowState: ShadowLightState,
    playerScreenX: number,
    playerScreenY: number,
    camX = playerScreenX,
    camY = playerScreenY,
    viewW = 640,
    viewH = 360,
  ): void {
    const cullCenterX = camX;
    const cullCenterY = camY;
    const cullHalfW = viewW * 0.5 + 220;
    const cullHalfH = viewH * 0.5 + 260;
    this.ambientVfxLayer.clear();
    for (const [bid, rem] of this.ballistaRecoilTimers) {
      const next = rem - dt;
      if (next <= 0) this.ballistaRecoilTimers.delete(bid);
      else this.ballistaRecoilTimers.set(bid, next);
    }
    // Gentle animated pixel glints across ALL unfrozen procedural Ponds, Highland Lakes & Ocean waves!
    this.pondRippleLayer.clear();
    const nightDim = 1 - emissiveStrength * 0.72;
    for (let wi = 0; wi < this.blueprint.waterBodies.length; wi++) {
      const wb = this.blueprint.waterBodies[wi];
      if (wb.kind === 'ocean') {
        const cTx = Math.floor(playerScreenX / 48 + playerScreenY / 24);
        const cTy = Math.floor(playerScreenY / 24 - playerScreenX / 48);
        for (let oy = -14; oy <= 14; oy += 3) {
          for (let ox = -14; ox <= 14; ox += 3) {
            const ws = sampleProceduralWaterAt(this.blueprint.waterBodies, cTx + ox, cTy + oy, this.blueprint.seedHash);
            if (!ws.inWater || ws.body?.kind !== 'ocean') continue;
            const pt = tileToScreen(cTx + ox, cTy + oy, 0);
            if (Math.abs(pt.x - playerScreenX) > 640 || Math.abs(pt.y - playerScreenY) > 420) continue;
            const shift = Math.round(Math.sin(timeSec * 2.1 + (cTx + ox) * 0.7 + (cTy + oy) * 0.5) * 5);
            const col = ws.depth < 0.16 ? PALETTE.ivory : PALETTE.waterLight;
            const w = ws.depth < 0.16 ? 12 : 9;
            this.pondRippleLayer
              .rect(Math.round(pt.x - w * 0.5 + shift), Math.round(pt.y), w, 1)
              .fill({ color: col, alpha: (ws.depth < 0.16 ? 0.65 : 0.44) * nightDim });
          }
        }
        continue;
      }
      if (this.currentSeason === 'winter') continue;
      for (let li = 0; li < wb.lobes.length; li++) {
        const lobe = wb.lobes[li];
        const pCenter = tileToScreen(lobe.tx, lobe.ty, 0);
        if (Math.abs(pCenter.x - playerScreenX) > 680 || Math.abs(pCenter.y - playerScreenY) > 460) continue;
        const phase = wi * 1.7 + li * 2.3;
        const shift = Math.round(Math.sin(timeSec * 1.9 + phase) * 4);
        this.pondRippleLayer
          .rect(Math.round(pCenter.x - 16 + shift), Math.round(pCenter.y - 4), 8, 1)
          .fill({ color: PALETTE.waterLight, alpha: 0.58 * nightDim });
        this.pondRippleLayer
          .rect(Math.round(pCenter.x + 10 - shift), Math.round(pCenter.y + 6), 10, 1)
          .fill({ color: PALETTE.waterLight, alpha: 0.52 * nightDim });
      }
    }

    // Subtle sunlit woodland canopy dapples drifting gently along the forest rim (frustum culled)
    const dappleAlpha = Math.max(0.08, shadowState.alpha * 0.42);
    for (const d of this.canopyDapples) {
      const near =
        Math.abs(d.baseX - cullCenterX) <= cullHalfW &&
        Math.abs(d.baseY - cullCenterY) <= cullHalfH;
      d.sprite.visible = near;
      if (!near) continue;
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

      // Berry bush & Orchard fruit tree organic regrowth timers (paused during Winter!)
      if (
        (sp.def.kind === 'berryBushEmpty' || sp.def.kind === 'appleTreeEmpty' || sp.def.kind === 'pearTreeEmpty') &&
        sp.berryRegrowTimer > 0 &&
        this.currentSeason !== 'winter'
      ) {
        sp.berryRegrowTimer -= dt;
        if (sp.berryRegrowTimer <= 0) {
          sp.berryRegrowTimer = 0;
          const nextKind =
            sp.def.kind === 'berryBushEmpty'
              ? 'berryBush'
              : sp.def.kind === 'appleTreeEmpty'
                ? 'appleTree'
                : 'pearTree';
          sp.def.kind = nextKind;
          sp.sprite.texture = this.envTextures[nextKind];
          assignPropShadowProfile(sp.sprite, nextKind);
          sp.shakeTimer = 0.16;
          const sh = this.envTextures.shadows[nextKind];
          if (sp.contactShadowSprite) {
            sp.contactShadowSprite.texture = sh.contactTexture;
            sp.contactShadowSprite.pivot.set(sh.pivotX, sh.pivotY);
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
        const nearCam =
          Math.abs(sp.sprite.x - cullCenterX) <= cullHalfW &&
          Math.abs(sp.sprite.y - cullCenterY) <= cullHalfH;
        sp.contactShadowSprite.visible = nearCam;
        if (nearCam) {
          sp.contactShadowSprite.x = sp.sprite.x;
          // Contact AO stays firmly locked 1:1 to the sprite's true ground base (never skews/detaches!)
          sp.contactShadowSprite.alpha = Math.max(0.72, Math.min(1, 0.65 + shadowState.alpha * 0.35));
        }
      }
      if (sp.grassFringeSprite && sp.fringeBaseX !== undefined) {
        const shakeDx = sp.sprite.x - sp.baseX;
        sp.grassFringeSprite.x = sp.fringeBaseX + Math.round(shakeDx * 0.35);
      }

      // Diegetic 2-to-3 stage pixel-art cracks carved directly onto damaged trees, stumps, logs, bushes, boulders & iron ore!
      if (sp.maxHp > 0 && sp.hp > 0 && sp.hp < sp.maxHp) {
        drawPropDamageCracks(this.damageBarLayer, sp);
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

      // Crisp 1x pixel structural HP bar & fracture cracks above any damaged or breached building!
      const bHp = this.buildingHealth.get(sp.def.id);
      if (bHp && bHp.damaged && bHp.maxHp > 0 && !bProg?.isBuilding) {
        const shakeDx = sp.sprite.x - sp.baseX;
        const barW = 46;
        const barH = 5;
        const bx = Math.round(sp.colX + shakeDx - barW / 2);
        const by = Math.round(sp.baseY - sp.sprite.texture.height * sp.def.anchorY - 10);
        const ratio = Math.max(0, Math.min(1, bHp.hp / bHp.maxHp));
        const fillW = Math.round(ratio * (barW - 2));
        this.damageBarLayer.rect(bx, by, barW, barH).fill({ color: PALETTE.ink });
        this.damageBarLayer.rect(bx + 1, by + 1, barW - 2, barH - 2).fill({ color: PALETTE.slateShadow });
        if (fillW > 0) {
          this.damageBarLayer
            .rect(bx + 1, by + 1, fillW, barH - 2)
            .fill({ color: ratio <= 0.3 ? 0xc24a44 : PALETTE.amberBase });
        }
        // Subtle dark damage crack mark near structure center
        const cx = Math.round(sp.colX + shakeDx);
        const cy = Math.round(sp.colY - 22);
        this.damageBarLayer.rect(cx - 2, cy - 5, 2, 4).fill({ color: PALETTE.ink, alpha: 0.85 });
        this.damageBarLayer.rect(cx, cy - 2, 2, 4).fill({ color: PALETTE.ink, alpha: 0.85 });
        if (ratio <= 0.35) {
          this.damageBarLayer.rect(cx - 5, cy, 4, 2).fill({ color: PALETTE.ink, alpha: 0.85 });
        }
      }

      if (sp.def.kind === 'campfire' && this.envTextures.campfireFrames.length > 0) {
        const fIdx = Math.floor(timeSec * 7.5 + sp.def.tx * 0.7) % this.envTextures.campfireFrames.length;
        const nextTex = this.envTextures.campfireFrames[fIdx];
        if (sp.sprite.texture !== nextTex) sp.sprite.texture = nextTex;
      } else if (sp.def.kind === 'blacksmithForge' && this.envTextures.blacksmithForgeFrames.length > 0) {
        const fIdx = Math.floor(timeSec * 7.0 + sp.def.tx * 0.5) % this.envTextures.blacksmithForgeFrames.length;
        const nextTex = this.envTextures.blacksmithForgeFrames[fIdx];
        if (sp.sprite.texture !== nextTex) sp.sprite.texture = nextTex;
      } else if (sp.def.kind === 'guardPost' && this.envTextures.guardPostFrames.length > 0) {
        const fIdx = Math.floor(timeSec * 4.5 + sp.def.tx * 0.9) % this.envTextures.guardPostFrames.length;
        const nextTex = this.envTextures.guardPostFrames[fIdx];
        if (sp.sprite.texture !== nextTex) sp.sprite.texture = nextTex;
      } else if (sp.def.kind === 'waystoneActive' && this.envTextures.waystoneActiveFrames.length > 0) {
        const fIdx = Math.floor(timeSec * 3.5 + sp.def.tx * 0.4) % this.envTextures.waystoneActiveFrames.length;
        const nextTex = this.envTextures.waystoneActiveFrames[fIdx];
        if (sp.sprite.texture !== nextTex) sp.sprite.texture = nextTex;
      } else if (sp.def.kind === 'watchtower' && this.envTextures.watchtowerFrames.length > 0) {
        const fIdx = Math.floor(timeSec * 5.5 + sp.def.tx * 0.6) % this.envTextures.watchtowerFrames.length;
        const nextTex = this.envTextures.watchtowerFrames[fIdx];
        if (sp.sprite.texture !== nextTex) sp.sprite.texture = nextTex;
      } else if (sp.def.kind === 'pondCattails' && this.envTextures.pondCattailsFrames.length > 0 && this.currentSeason !== 'winter') {
        const fIdx = Math.floor(timeSec * 2.2 + sp.def.tx * 0.8) % this.envTextures.pondCattailsFrames.length;
        const nextTex = this.envTextures.pondCattailsFrames[fIdx];
        if (sp.sprite.texture !== nextTex) sp.sprite.texture = nextTex;
      } else if (sp.def.kind === 'tradeShip' && this.envTextures.tradeShipFrames.length > 0) {
        const fIdx = Math.floor(timeSec * 3.0 + sp.def.tx * 0.5) % this.envTextures.tradeShipFrames.length;
        const nextTex = this.envTextures.tradeShipFrames[fIdx];
        if (sp.sprite.texture !== nextTex) sp.sprite.texture = nextTex;
        sp.sprite.y = Math.round(sp.baseY + Math.sin(timeSec * 2.4 + sp.baseX * 0.04) * 1.2);
      } else if (sp.def.kind === 'pondLilyPads' && this.currentSeason !== 'winter') {
        sp.sprite.y = Math.round(sp.baseY + Math.sin(timeSec * 1.8 + sp.baseX * 0.06) * 0.8);
      } else if (sp.def.kind === 'ballistaTower' && this.envTextures.ballistaFrames.length >= 3) {
        const rec = this.ballistaRecoilTimers.get(sp.def.id) ?? 0;
        const fIdx = rec > 0.2 ? 1 : rec > 0 ? 2 : 0;
        const nextTex = this.envTextures.ballistaFrames[fIdx];
        if (sp.sprite.texture !== nextTex) sp.sprite.texture = nextTex;
      }

      // Culled crisp 1x ambient world particles (bees, chimney smoke, forge sparks, rune motes, seasonal leaves!)
      const inAmbientView =
        Math.abs(sp.baseX - playerScreenX) <= 580 && Math.abs(sp.baseY - playerScreenY) <= 380;
      if (inAmbientView) {
        if (sp.def.kind === 'beehive' && this.currentSeason !== 'winter') {
          for (let bi = 0; bi < 3; bi++) {
            const ang = timeSec * (2.8 + bi * 0.6) + bi * 2.1 + sp.baseX * 0.05;
            const bx = Math.round(sp.baseX + Math.cos(ang) * (10 + bi * 3));
            const by = Math.round(sp.baseY - 22 + Math.sin(ang * 1.5) * 6);
            this.ambientVfxLayer.rect(bx, by, 2, 1).fill({ color: PALETTE.amberBase, alpha: 0.95 });
            this.ambientVfxLayer.rect(bx + 1, by, 1, 1).fill({ color: PALETTE.ink, alpha: 0.95 });
          }
        } else if (sp.def.kind === 'waystoneActive' || sp.def.kind === 'ancientShrine') {
          const moteCount = sp.def.kind === 'waystoneActive' ? 3 : 2;
          for (let mi = 0; mi < moteCount; mi++) {
            const rise = (timeSec * 12 + mi * 18 + sp.baseX * 0.3) % 48;
            const mx = Math.round(sp.baseX + Math.sin(timeSec * 1.4 + mi * 2.2 + sp.baseX) * 14);
            const my = Math.round(sp.baseY - 18 - rise);
            this.ambientVfxLayer.rect(mx, my, 1, 1).fill({
              color: mi === 0 ? PALETTE.ivory : PALETTE.waterLight,
              alpha: Math.max(0, (1 - rise / 48) * 0.8),
            });
          }
        } else if (sp.def.kind === 'blacksmithForge') {
          // Continuous forge chimney smoke + occasional warm ember sparks from furnace
          for (let si = 0; si < 3; si++) {
            const age = (timeSec * 0.55 + si * 0.33 + sp.baseX * 0.01) % 1;
            const sx = Math.round(sp.baseX - 60 + age * 18 + Math.sin(timeSec * 1.6 + si) * 3);
            const sy = Math.round(sp.baseY - 170 - age * 28);
            this.ambientVfxLayer.rect(sx, sy, 2, 2).fill({
              color: PALETTE.plasterLight,
              alpha: Math.max(0, (1 - age) * 0.45),
            });
          }
          const eAge = (timeSec * 1.4 + sp.baseX * 0.07) % 1;
          const ex = Math.round(sp.baseX - 8 + Math.sin(timeSec * 7) * 5);
          const ey = Math.round(sp.baseY - 40 - eAge * 24);
          this.ambientVfxLayer.rect(ex, ey, 1, 1).fill({
            color: eAge < 0.35 ? PALETTE.ivory : PALETTE.amberBase,
            alpha: (1 - eAge) * 0.85,
          });
        } else if (
          (sp.def.kind === 'smallHouse' ||
            sp.def.kind === 'smallHouseT2' ||
            sp.def.kind === 'timberLonghouse' ||
            sp.def.kind === 'timberLonghouseT2' ||
            sp.def.kind === 'infirmary' ||
            sp.def.kind === 'infirmaryT2') &&
          (emissiveStrength > 0.25 || this.currentSeason === 'winter')
        ) {
          const chX = sp.def.kind === 'smallHouseT2' ? 42 : sp.def.kind === 'infirmaryT2' ? 28 : 56;
          const chY = sp.def.kind === 'smallHouseT2' ? 226 : sp.def.kind === 'infirmaryT2' ? 214 : 196;
          for (let si = 0; si < 2; si++) {
            const age = (timeSec * 0.4 + si * 0.5 + sp.baseX * 0.02) % 1;
            const sx = Math.round(sp.baseX + (sp.def.flipX ? -chX : chX) + age * 14);
            const sy = Math.round(sp.baseY - chY - age * 22);
            this.ambientVfxLayer.rect(sx, sy, 2, 2).fill({
              color: PALETTE.plasterLight,
              alpha: Math.max(0, (1 - age) * 0.38),
            });
          }
        } else if (
          (this.currentSeason === 'spring' || this.currentSeason === 'autumn') &&
          (sp.def.kind === 'forestOak' ||
            sp.def.kind === 'forestWoodland' ||
            sp.def.kind === 'appleTree' ||
            sp.def.kind === 'pearTree') &&
          Math.abs(Math.round(sp.baseX + sp.baseY)) % 3 === 0
        ) {
          const fall = (timeSec * 0.32 + (sp.baseX * 0.13) % 1) % 1;
          const lx = Math.round(sp.baseX - 18 + Math.sin(timeSec * 1.9 + sp.baseX) * 14 + fall * 18);
          const ly = Math.round(sp.baseY - 92 + fall * 84);
          const col =
            this.currentSeason === 'spring'
              ? PALETTE.ivory
              : Math.abs(Math.round(sp.baseX)) % 2 === 0
                ? PALETTE.amberBase
                : PALETTE.brickBase;
          this.ambientVfxLayer.rect(lx, ly, 1, 1).fill({
            color: col,
            alpha: Math.sin(fall * Math.PI) * 0.78,
          });
        }
      }

      if (!sp.glowSprite) continue;
      // Restrained post-multiply bloom accent (the 2D deferred lightmap now handles main light carving!)
      if (sp.def.kind === 'campfire') {
        sp.glowSprite.alpha = Math.min(0.65, (0.16 + emissiveStrength * 0.36) * flicker);
      } else if (sp.def.kind === 'blacksmithForge') {
        // Forge hearth furnace glows steadily day & night with warm flicker
        sp.glowSprite.alpha = Math.min(0.65, (0.2 + emissiveStrength * 0.32) * flicker);
      } else if (sp.def.kind === 'waystoneActive' || sp.def.kind === 'ancientShrine') {
        const pulse = 0.85 + Math.sin(timeSec * 2.2 + sp.baseX * 0.05) * 0.15;
        sp.glowSprite.alpha = Math.min(0.62, (0.16 + emissiveStrength * 0.28) * pulse);
      } else if (sp.def.kind === 'largeTent' || sp.def.kind === 'watchtower' || sp.def.kind === 'lakeDockT2') {
        // Hanging lantern glows gently even at dusk & warmly at night
        sp.glowSprite.alpha = Math.min(0.62, (0.08 + emissiveStrength * 0.42) * flicker);
      } else {
        sp.glowSprite.alpha = emissiveStrength * flicker * 0.42;
      }
    }
    for (const pool of this.groundGlows) {
      pool.alpha = emissiveStrength * flicker * 0.44;
    }

    // Optional F3 Debug Hitbox Overlay (exact visual audit of trunks, props, procedural ponds/lakes, walls & player feet)
    this.debugHitboxLayer.clear();
    if (this.showDebugHitboxes) {
      drawWorldDebugHitboxes(
        this.debugHitboxLayer,
        this.blueprint,
        this.spawnedProps,
        this.doorways,
        this.openGateIds,
        playerScreenX,
        playerScreenY,
        this.playerWallRects,
        this.walkableDockRects,
      );
    }
  }

  /** Collects visible overworld emissive point lights for the 2D deferred lightmap pass. */
  collectPointLights(
    out: PointLightDesc[],
    camLeft: number,
    camRight: number,
    camTop: number,
    camBottom: number,
    emissiveStrength: number,
    timeSec: number,
  ): void {
    const pad = 160;
    const flickA = 0.93 + Math.sin(timeSec * 8.2) * 0.045 + Math.sin(timeSec * 14.1) * 0.025;
    for (let i = 0; i < this.spawnedProps.length; i++) {
      const sp = this.spawnedProps[i];
      if (sp.removed) continue;
      const x = sp.sprite.x;
      const y = sp.sprite.y;
      if (x < camLeft - pad || x > camRight + pad || y < camTop - pad || y > camBottom + pad) continue;

      const kind = sp.def.kind;
      if (kind === 'campfire') {
        const flick = 0.92 + Math.sin(timeSec * 9.1 + x * 0.03) * 0.05 + Math.sin(timeSec * 17.3) * 0.03;
        out.push({
          x,
          y: y - 10,
          radius: 118 * (0.94 + flick * 0.06),
          color: 0xffb862,
          intensity: (0.28 + emissiveStrength * 0.78) * flick,
        });
      } else if (kind === 'blacksmithForge') {
        out.push({
          x: x - 6,
          y: y - 22,
          radius: 116,
          color: 0xff9444,
          intensity: (0.34 + emissiveStrength * 0.68) * flickA,
        });
      } else if (kind === 'waystoneActive') {
        const pulse = 0.88 + Math.sin(timeSec * 2.4 + x * 0.05) * 0.12;
        out.push({
          x,
          y: y - 22,
          radius: 96,
          color: 0x7ad4d8,
          intensity: (0.22 + emissiveStrength * 0.64) * pulse,
        });
      } else if (kind === 'ancientShrine') {
        const pulse = 0.88 + Math.sin(timeSec * 2.0 + x * 0.05) * 0.12;
        out.push({
          x,
          y: y - 24,
          radius: 100,
          color: 0x72ccce,
          intensity: (0.2 + emissiveStrength * 0.56) * pulse,
        });
      } else if (emissiveStrength > 0.06) {
        if (
          kind === 'smallHouse' ||
          kind === 'smallHouseT2' ||
          kind === 'timberLonghouse' ||
          kind === 'timberLonghouseT2' ||
          kind === 'infirmary' ||
          kind === 'infirmaryT2'
        ) {
          out.push({
            x,
            y: y - 34,
            radius: kind.endsWith('T2') ? 132 : 114,
            color: 0xffbe68,
            intensity: emissiveStrength * 0.76 * flickA,
          });
        } else if (kind === 'campTent' || kind === 'largeTent') {
          out.push({
            x,
            y: y - 24,
            radius: kind === 'largeTent' ? 104 : 84,
            color: 0xffb862,
            intensity: emissiveStrength * 0.72 * flickA,
          });
        } else if (kind === 'watchtower' || kind === 'lakeDockT2') {
          out.push({
            x,
            y: y - 48,
            radius: 112,
            color: 0xffc26c,
            intensity: (0.12 + emissiveStrength * 0.8) * flickA,
          });
        }
      }
    }
  }

  drawPlayerDebugHitbox(playerScreenX: number, playerScreenY: number): void {
    if (!this.showDebugHitboxes) return;
    this.debugHitboxLayer
      .ellipse(playerScreenX, playerScreenY, this.playerCollider.rx, this.playerCollider.ry)
      .stroke({ color: 0x62f28a, width: 1, alpha: 1 });
  }

  /** Lightweight read-only world snapshot for the interactive World Map modal */
  getCartographySnapshot(): ReturnType<typeof buildCartographySnapshot> {
    return buildCartographySnapshot(
      this.currentSeason,
      this.cameraBounds,
      this.pondTile,
      this.blueprint,
      this.spawnedProps,
      (wx: number, wy: number) => this.sampleGroundKind(wx, wy),
    );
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
      banditGateOpen: this.openGateIds.has('bandit-fortress-gate'),
      openGateIds: Array.from(this.openGateIds),
      mapWidth: this.width,
      worldSeed: this.blueprint.seed,
      worldGenVersion: this.blueprint.genVersion,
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

  /** Resets map completely and restores either a saved world state or a brand-new seeded procedural world */
  resetAndRestoreWorld(
    worldState: WorldSaveState | null,
    season: Season,
    buildings: BuildingManager,
    farm?: FarmManager,
    storage?: StorageManager,
    droppedPacks?: readonly DroppedPackRecord[],
    nextBlueprint?: GeneratedWorldBlueprint,
  ): void {
    if (nextBlueprint) {
      const sizeChanged = nextBlueprint.width !== this.width || nextBlueprint.height !== this.height;
      this.blueprint = nextBlueprint;
      this.width = nextBlueprint.width;
      this.height = nextBlueprint.height;
      this.centerTx = nextBlueprint.centerTx;
      this.centerTy = nextBlueprint.centerTy;
      this.pondTile = { tx: nextBlueprint.pondTile.tx, ty: nextBlueprint.pondTile.ty };
      if (sizeChanged) {
        const preset = WORLD_SIZE_PRESETS[nextBlueprint.sizePreset ?? 'standard'];
        const centerScr = tileToScreen(this.centerTx, this.centerTy, 0);
        this.terrainStreamer.clearAll();
        this.terrainStreamer = new ForestTerrainStreamer(
          this.atlas,
          centerScr.x,
          centerScr.y,
          preset.halfSpanX,
          preset.halfSpanY,
        );
        this.cameraBounds = this.terrainStreamer.config.bounds;
      }
    }
    // Clear existing live visual layers before regenerating base world
    for (const sp of this.spawnedProps) {
      this.objectLayer.removeChild(sp.sprite);
      if (sp.contactShadowSprite) this.shadowLayer.removeChild(sp.contactShadowSprite);
      if (sp.grassFringeSprite) {
        this.objectLayer.removeChild(sp.grassFringeSprite);
        sp.grassFringeSprite.destroy();
      }
      if (sp.glowSprite) this.glowLayer.removeChild(sp.glowSprite);
    }
    this.spawnedProps = [];
    this.markNavDirty();

    this.tiles.length = 0;
    this.props.length = 0;
    this.removedPropIds.clear();
    this.placedPlans.clear();
    this.blendedBuildings.clear();
    this.buildingProgress.clear();
    this.buildingHealth.clear();
    this.playerWallRects = [];
    this.nextSaplingId = 1;
    this.openGateIds.clear();
    if (worldState?.openGateIds) {
      for (const gid of worldState.openGateIds) this.openGateIds.add(gid);
    } else if (worldState?.banditGateOpen) {
      this.openGateIds.add('bandit-fortress-gate');
    }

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

      // Pre-blend permanent completed building yards & paved stone roads into tiles BEFORE baking terrain once!
      for (const inst of buildings.getAll()) {
        if (isWalkableRoad(inst.defId) && inst.tier >= 1 && inst.state === 'active') {
          this.blendedBuildings.add(inst.id);
          this.stampPavedRoadTiles(inst, buildings, false);
          continue;
        }
        const tier = buildings.getCurrentTierDef(inst);
        if (
          ((tier.exteriorPropKind === 'smallHouse' ||
            tier.exteriorPropKind === 'smallHouseT2' ||
            tier.exteriorPropKind === 'timberLonghouse' ||
            tier.exteriorPropKind === 'timberLonghouseT2' ||
            tier.exteriorPropKind === 'blacksmithForge' ||
            tier.exteriorPropKind === 'infirmary' ||
            tier.exteriorPropKind === 'infirmaryT2' ||
            tier.exteriorPropKind === 'granary') &&
            inst.tier >= 1 &&
            inst.state === 'active') ||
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
