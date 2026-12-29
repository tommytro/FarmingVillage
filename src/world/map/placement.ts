import type { Graphics, Sprite } from 'pixi.js';
import type { EnvTextureSet } from '../../art/envSprites';
import type { CameraBounds } from '../../engine/camera';
import { screenToTile, tileToScreen } from '../../engine/iso';
import { PALETTE } from '../../engine/palette';
import {
  BUILDING_DEFS,
  getOrientedFootprint,
  isDefenseBuilding,
  isWalkableDock,
  isWalkableRoad,
  isWalkableTrap,
  isWaterBuilding,
  type BuildingDefId,
  type BuildingFacing,
  type BuildingManager,
} from '../../sim/buildings';
import type { FarmManager } from '../../sim/farming';
import { sampleProceduralWaterAt, type GeneratedWorldBlueprint } from '../../sim/worldGen';
import { isNearPondShoreTile, isPointOverPondWater, type WorldCollisionContext } from './collision';
import type {
  FarmActionValidation,
  GroundKind,
  PlacedPlanVisual,
  PlacementValidation,
  SaplingValidation,
  SpawnedProp,
} from './types';

export interface WorldPlacementContext extends WorldCollisionContext {
  readonly envTextures: EnvTextureSet;
  readonly placementGridGfx: Graphics;
  readonly placementGhostSprite: Sprite;
  readonly stakedPlanLayer: Graphics;
  readonly placedPlans: ReadonlyMap<string, PlacedPlanVisual>;
  readonly sampleGroundKind: (wx: number, wy: number) => GroundKind;
}

export function validatePlanPlacementOnMap(
  ctx: WorldPlacementContext,
  defId: BuildingDefId,
  gridTx: number,
  gridTy: number,
  playerTx: number,
  playerTy: number,
  buildings: BuildingManager,
  farm?: FarmManager,
  facing: BuildingFacing = 'SE',
): PlacementValidation {
  const def = BUILDING_DEFS[defId];
  const tTarget = def.tiers[1] ?? def.tiers[0];
  const { w, h } = getOrientedFootprint(defId, tTarget, facing);
  const centerTx = gridTx + w / 2;
  const centerTy = gridTy + h / 2;
  const fail = (reason: string): PlacementValidation => ({ valid: false, reason, gridTx, gridTy, centerTx, centerTy });

  const reach = isDefenseBuilding(defId) ? 7.5 : 6.2;
  if (Math.hypot(centerTx - playerTx, centerTy - playerTy) > reach) return fail('Too far — move closer');

  const centerScr = tileToScreen(centerTx, centerTy, 0);
  if (
    gridTx < 10 ||
    gridTy < 10 ||
    gridTx + w > ctx.width - 10 ||
    gridTy + h > ctx.height - 10 ||
    centerScr.x < ctx.cameraBounds.minX + 120 ||
    centerScr.x > ctx.cameraBounds.maxX - 120 ||
    centerScr.y < ctx.cameraBounds.minY + 120 ||
    centerScr.y > ctx.cameraBounds.maxY - 120
  ) {
    return fail('Out of buildable bounds');
  }

  if (isWaterBuilding(defId)) {
    const centerSample = sampleProceduralWaterAt(ctx.blueprint.waterBodies, centerTx, centerTy, ctx.blueprint.seedHash);
    if (!centerSample.inWater || centerSample.body?.kind !== 'ocean') {
      return fail('Place in Ocean water beside a built Harbor Dock');
    }
    const hasNearDock = buildings.getAll().some((b) => {
      if (b.defId !== 'lake_dock' || b.tier < 1 || b.state !== 'active') return false;
      const bTier = buildings.getCurrentTierDef(b);
      const { w: bw, h: bh } = getOrientedFootprint(b.defId, bTier, b.facing);
      return Math.hypot(centerTx - (b.tx + bw * 0.5), centerTy - (b.ty + bh * 0.5)) <= 7.0;
    });
    if (!hasNearDock) {
      return fail('Build a Timber Lake Dock on the Ocean shore first');
    }
  } else if (isWalkableDock(defId)) {
    let waterSamples = 0;
    let landOrShoreSamples = 0;
    for (let dy = 0; dy <= h; dy += 0.5) {
      for (let dx = 0; dx <= w; dx += 0.5) {
        const ws = sampleProceduralWaterAt(ctx.blueprint.waterBodies, gridTx + dx, gridTy + dy, ctx.blueprint.seedHash);
        if (ws.inWater) waterSamples++;
        else landOrShoreSamples++;
      }
    }
    if (waterSamples === 0) return fail('Place straddling a Pond or Lake shoreline');
    if (landOrShoreSamples === 0) return fail('Anchor one end on the shoreline');
  } else {
    for (let dy = 0; dy <= h; dy += 0.5) {
      for (let dx = 0; dx <= w; dx += 0.5) {
        const ws = sampleProceduralWaterAt(ctx.blueprint.waterBodies, gridTx + dx, gridTy + dy, ctx.blueprint.seedHash);
        if (ws.inWater || ws.inShore) return fail(ws.body?.kind === 'lake' ? 'Blocked by Lake' : 'Blocked by Pond');
      }
    }
  }

  const candidateIsDef = isDefenseBuilding(defId);
  for (const inst of buildings.getAll()) {
    const bDef = BUILDING_DEFS[inst.defId];
    const bTier = bDef.tiers[Math.min(inst.tier, bDef.tiers.length - 1)];
    const { w: bw, h: bh } = getOrientedFootprint(inst.defId, bTier, inst.facing);
    const bx0 = bDef.placeableOnGrid ? inst.tx : inst.tx - bw / 2;
    const by0 = bDef.placeableOnGrid ? inst.ty : inst.ty - bh / 2;
    // Allow player-built walls, gates, spike traps & paved roads to snap flush tile-to-tile with zero gap!
    const margin =
      (candidateIsDef && isDefenseBuilding(inst.defId)) ||
      isWalkableTrap(defId) ||
      isWalkableTrap(inst.defId) ||
      isWalkableRoad(defId) ||
      isWalkableRoad(inst.defId)
        ? -0.02
        : 0.3;
    if (gridTx < bx0 + bw + margin && gridTx + w + margin > bx0 && gridTy < by0 + bh + margin && gridTy + h + margin > by0) {
      return fail('Blocked by Building');
    }
  }

  const padTiles = 0.22;
  const allowShoreDecor = isWalkableDock(defId);
  for (const sp of ctx.spawnedProps) {
    if (sp.removed || sp.def.kind === 'fernFlowers') continue;
    if (allowShoreDecor && (sp.def.kind === 'pondCattails' || sp.def.kind === 'pondLilyPads')) continue;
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

export function updatePlacementPreviewOnMap(
  ctx: WorldPlacementContext,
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
  ctx.placementGridGfx.clear();
  if (!active || !defId) {
    ctx.placementGhostSprite.visible = false;
    return null;
  }

  const def = BUILDING_DEFS[defId];
  const tTarget = def.tiers[1] ?? def.tiers[0];
  const { w, h } = getOrientedFootprint(defId, tTarget, facing);
  const reach = isDefenseBuilding(defId) ? 7.5 : 6.2;

  const rawTile = screenToTile(mouseWorldX, mouseWorldY, 0);
  const gridTx = Math.floor(rawTile.x - w / 2 + 0.5);
  const gridTy = Math.floor(rawTile.y - h / 2 + 0.5);
  const check = validatePlanPlacementOnMap(ctx, defId, gridTx, gridTy, playerTx, playerTy, buildings, farm, facing);

  const pScr = tileToScreen(playerTx, playerTy, 0);
  ctx.placementGridGfx
    .ellipse(pScr.x, pScr.y, reach * 34, reach * 17)
    .stroke({ color: 0xf5f2e0, width: 1, alpha: 0.24 });

  for (let gy = gridTy - 2; gy <= gridTy + h + 1; gy++) {
    for (let gx = gridTx - 2; gx <= gridTx + w + 1; gx++) {
      const a = tileToScreen(gx, gy, 0);
      const b = tileToScreen(gx + 1, gy, 0);
      const c = tileToScreen(gx + 1, gy + 1, 0);
      const d = tileToScreen(gx, gy + 1, 0);
      ctx.placementGridGfx
        .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
        .stroke({ color: 0xf5f2e0, width: 1, alpha: 0.14 });
    }
  }

  const fillCol = check.valid ? 0x72a44c : 0xc24a44;
  const strokeCol = check.valid ? 0xb0d676 : 0xf08878;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const a = tileToScreen(gridTx + dx, gridTy + dy, 0);
      const b = tileToScreen(gridTx + dx + 1, gridTy + dy, 0);
      const c = tileToScreen(gridTx + dx + 1, gridTy + dy + 1, 0);
      const d = tileToScreen(gridTx + dx, gridTy + dy + 1, 0);
      ctx.placementGridGfx
        .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
        .fill({ color: fillCol, alpha: 0.34 })
        .stroke({ color: strokeCol, width: 1, alpha: 0.85 });
    }
  }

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
  ctx.placementGridGfx
    .moveTo(doorBase.x, doorBase.y)
    .lineTo(doorTip.x, doorTip.y)
    .stroke({ color: 0xf6d878, width: 2, alpha: 0.95 });
  ctx.placementGridGfx
    .poly([doorTip.x, doorTip.y, arrowLeft.x, arrowLeft.y, arrowRight.x, arrowRight.y])
    .fill({ color: 0xf6d878, alpha: 0.95 });

  if (isWalkableRoad(defId)) {
    ctx.placementGhostSprite.visible = false;
    return check;
  }

  const ghostTex = ctx.envTextures[tTarget.exteriorPropKind];
  const centerPos = tileToScreen(check.centerTx, check.centerTy, 0);
  const gAnchorX = tTarget.exteriorPropKind === 'guardPost' ? 0.31 : 0.5;
  const gAnchorY =
    tTarget.exteriorPropKind === 'smallHouse' ||
    tTarget.exteriorPropKind === 'smallHouseT2' ||
    tTarget.exteriorPropKind === 'timberLonghouse' ||
    tTarget.exteriorPropKind === 'timberLonghouseT2' ||
    tTarget.exteriorPropKind === 'blacksmithForge' ||
    tTarget.exteriorPropKind === 'infirmary' ||
    tTarget.exteriorPropKind === 'infirmaryT2' ||
    tTarget.exteriorPropKind === 'granary' ||
    tTarget.exteriorPropKind === 'chickenCoop' ||
    tTarget.exteriorPropKind === 'livestockBarn' ||
    tTarget.exteriorPropKind === 'livestockBarnT2' ||
    tTarget.exteriorPropKind === 'horseStable'
      ? 0.86
      : tTarget.exteriorPropKind === 'palisadeWall'
        ? 0.804
        : tTarget.exteriorPropKind === 'banditGateClosed'
          ? 0.809
          : tTarget.exteriorPropKind === 'stoneFortWall'
            ? 0.795
            : tTarget.exteriorPropKind === 'stoneGateClosed'
              ? 0.828
              : tTarget.exteriorPropKind === 'watchtower'
                ? 0.89
                : tTarget.exteriorPropKind === 'ballistaTower'
                  ? 0.86
                  : tTarget.exteriorPropKind === 'spikeTrap'
                    ? 0.82
                    : tTarget.exteriorPropKind === 'guardPost'
                      ? 0.91
                      : tTarget.exteriorPropKind === 'marketChest'
                        ? 0.84
                        : tTarget.exteriorPropKind === 'tradeCart'
                          ? 0.82
                          : tTarget.exteriorPropKind === 'tradeShip'
                            ? 0.64
                            : tTarget.exteriorPropKind === 'lakeDock' || tTarget.exteriorPropKind === 'lakeDockT2'
                            ? 0.62
                            : 0.92;
  ctx.placementGhostSprite.texture = ghostTex;
  ctx.placementGhostSprite.anchor.set(gAnchorX, gAnchorY);
  ctx.placementGhostSprite.scale.set(
    facing === 'SW' && tTarget.exteriorPropKind !== 'guardPost' ? -1 : 1,
    1,
  );
  ctx.placementGhostSprite.x = Math.round(centerPos.x);
  ctx.placementGhostSprite.y = Math.round(centerPos.y);
  ctx.placementGhostSprite.tint = check.valid ? 0xd8f8c4 : 0xff9a8a;
  ctx.placementGhostSprite.alpha = 0.62;
  ctx.placementGhostSprite.visible = true;

  return check;
}

export function validateSaplingPlantingOnMap(
  ctx: WorldPlacementContext,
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
  const fail = (reason: string): SaplingValidation => ({ valid: false, reason, tileTx, tileTy, centerTx, centerTy });

  if (Math.hypot(centerTx - playerTx, centerTy - playerTy) > 4.0) return fail('Move closer to plant');

  const centerPos = tileToScreen(centerTx, centerTy, 0);
  if (
    tileTx < 10 ||
    tileTy < 10 ||
    tileTx >= ctx.width - 10 ||
    tileTy >= ctx.height - 10 ||
    centerPos.x < ctx.cameraBounds.minX + 80 ||
    centerPos.x > ctx.cameraBounds.maxX - 80 ||
    centerPos.y < ctx.cameraBounds.minY + 80 ||
    centerPos.y > ctx.cameraBounds.maxY - 80
  ) {
    return fail('Out of plantable bounds');
  }

  const ws = sampleProceduralWaterAt(ctx.blueprint.waterBodies, centerTx, centerTy, ctx.blueprint.seedHash);
  if (ws.inWater || ws.inShore) return fail('Cannot plant in water or shoreline');

  const gKind = ctx.sampleGroundKind(centerPos.x, centerPos.y);
  if (gKind !== 'grass' && gKind !== 'moss') return fail('Plant saplings on open grass or moss');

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

  for (const sp of ctx.spawnedProps) {
    if (sp.removed || sp.def.kind === 'fernFlowers') continue;
    const pt = sp.colRx > 0 ? screenToTile(sp.colX, sp.colY, 0) : { x: sp.def.tx, y: sp.def.ty };
    const minDist = sp.colRx > 0 ? Math.max(0.7, sp.colRx / 34) : 0.72;
    if (Math.hypot(centerTx - pt.x, centerTy - pt.y) < minDist) {
      return fail('Space occupied by another plant or obstacle');
    }
  }

  return { valid: true, reason: 'Ready to Plant Sapling', tileTx, tileTy, centerTx, centerTy };
}

export function updateSaplingPreviewOnMap(
  ctx: WorldPlacementContext,
  active: boolean,
  worldX: number,
  worldY: number,
  playerTx: number,
  playerTy: number,
  buildings: BuildingManager,
): SaplingValidation | null {
  ctx.placementGridGfx.clear();
  if (!active) {
    ctx.placementGhostSprite.visible = false;
    return null;
  }

  const check = validateSaplingPlantingOnMap(ctx, worldX, worldY, playerTx, playerTy, buildings);
  const pScr = tileToScreen(playerTx, playerTy, 0);
  ctx.placementGridGfx
    .ellipse(pScr.x, pScr.y, 4.0 * 34, 4.0 * 17)
    .stroke({ color: 0xf5f2e0, width: 1, alpha: 0.18 });

  const fillCol = check.valid ? 0x72a44c : 0xc24a44;
  const strokeCol = check.valid ? 0xb0d676 : 0xf08878;
  const a = tileToScreen(check.tileTx, check.tileTy, 0);
  const b = tileToScreen(check.tileTx + 1, check.tileTy, 0);
  const c = tileToScreen(check.tileTx + 1, check.tileTy + 1, 0);
  const d = tileToScreen(check.tileTx, check.tileTy + 1, 0);
  ctx.placementGridGfx
    .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
    .fill({ color: fillCol, alpha: 0.32 })
    .stroke({ color: strokeCol, width: 1, alpha: 0.88 });

  const centerPos = tileToScreen(check.centerTx, check.centerTy, 0);
  ctx.placementGhostSprite.texture = ctx.envTextures.plantedSapling;
  ctx.placementGhostSprite.anchor.set(0.5, 0.88);
  ctx.placementGhostSprite.scale.set(1, 1);
  ctx.placementGhostSprite.x = Math.round(centerPos.x);
  ctx.placementGhostSprite.y = Math.round(centerPos.y);
  ctx.placementGhostSprite.tint = check.valid ? 0xd8f8c4 : 0xff9a8a;
  ctx.placementGhostSprite.alpha = 0.72;
  ctx.placementGhostSprite.visible = true;

  return check;
}

export function validateFarmActionOnMap(
  ctx: WorldPlacementContext,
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
  const fail = (reason: string): FarmActionValidation => ({ valid: false, reason, tileTx, tileTy, centerTx, centerTy });

  if (mode === 'water' && (isPointOverPondWater(ctx, worldX, worldY) || isNearPondShoreTile(ctx, playerTx, playerTy))) {
    if (isNearPondShoreTile(ctx, playerTx, playerTy) && !farm.hasPlot(tileTx, tileTy)) {
      return { valid: true, reason: 'Refill Watering Can at Pond', tileTx, tileTy, centerTx, centerTy, isPondRefill: true };
    }
    if (isPointOverPondWater(ctx, worldX, worldY)) {
      return isNearPondShoreTile(ctx, playerTx, playerTy)
        ? { valid: true, reason: 'Refill Watering Can at Pond', tileTx, tileTy, centerTx, centerTy, isPondRefill: true }
        : fail('Walk closer to the pond to refill');
    }
  }

  if (Math.hypot(centerTx - playerTx, centerTy - playerTy) > 3.2) return fail('Move closer to farm this tile');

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

  if (farm.hasPlot(tileTx, tileTy)) return fail('Soil already tilled');
  if (
    tileTx < 10 ||
    tileTy < 10 ||
    tileTx >= ctx.width - 10 ||
    tileTy >= ctx.height - 10 ||
    centerPos.x < ctx.cameraBounds.minX + 80 ||
    centerPos.x > ctx.cameraBounds.maxX - 80 ||
    centerPos.y < ctx.cameraBounds.minY + 80 ||
    centerPos.y > ctx.cameraBounds.maxY - 80
  ) {
    return fail('Out of farmable bounds');
  }
  const ws = sampleProceduralWaterAt(ctx.blueprint.waterBodies, centerTx, centerTy, ctx.blueprint.seedHash);
  if (ws.inWater || ws.inShore) return fail('Cannot till water or shoreline');
  const gKind = ctx.sampleGroundKind(centerPos.x, centerPos.y);
  if (gKind !== 'grass' && gKind !== 'moss') return fail('Till open grass or moss');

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
  for (const sp of ctx.spawnedProps) {
    if (sp.removed || sp.def.kind === 'fernFlowers') continue;
    const pt = sp.colRx > 0 ? screenToTile(sp.colX, sp.colY, 0) : { x: sp.def.tx, y: sp.def.ty };
    const minDist = sp.colRx > 0 ? Math.max(0.68, sp.colRx / 34) : 0.65;
    if (Math.hypot(centerTx - pt.x, centerTy - pt.y) < minDist) return fail('Clear obstacle first');
  }

  return { valid: true, reason: 'Till Soil', tileTx, tileTy, centerTx, centerTy };
}

export function updateFarmPreviewOnMap(
  ctx: WorldPlacementContext,
  active: boolean,
  mode: 'till' | 'water' | 'seed',
  worldX: number,
  worldY: number,
  playerTx: number,
  playerTy: number,
  buildings: BuildingManager,
  farm: FarmManager,
): FarmActionValidation | null {
  ctx.placementGridGfx.clear();
  if (!active) {
    ctx.placementGhostSprite.visible = false;
    return null;
  }

  const check = validateFarmActionOnMap(ctx, mode, worldX, worldY, playerTx, playerTy, buildings, farm);
  const fillCol = check.isPondRefill ? 0x528c94 : check.valid ? 0x72a44c : 0xc24a44;
  const strokeCol = check.isPondRefill ? 0x92c8c8 : check.valid ? 0xb0d676 : 0xf08878;

  const a = tileToScreen(check.tileTx, check.tileTy, 0);
  const b = tileToScreen(check.tileTx + 1, check.tileTy, 0);
  const c = tileToScreen(check.tileTx + 1, check.tileTy + 1, 0);
  const d = tileToScreen(check.tileTx, check.tileTy + 1, 0);
  ctx.placementGridGfx
    .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
    .fill({ color: fillCol, alpha: 0.3 })
    .stroke({ color: strokeCol, width: 1, alpha: 0.88 });

  const centerPos = tileToScreen(check.centerTx, check.centerTy, 0);
  if (mode === 'till') {
    ctx.placementGhostSprite.texture = ctx.envTextures.soilDry;
    ctx.placementGhostSprite.anchor.set(0.5, 0.5);
    ctx.placementGhostSprite.scale.set(1, 1);
    ctx.placementGhostSprite.x = Math.round(centerPos.x);
    ctx.placementGhostSprite.y = Math.round(centerPos.y);
    ctx.placementGhostSprite.tint = check.valid ? 0xd8f8c4 : 0xff9a8a;
    ctx.placementGhostSprite.alpha = 0.56;
    ctx.placementGhostSprite.visible = true;
  } else if (mode === 'seed' && check.valid) {
    ctx.placementGhostSprite.texture = ctx.envTextures.cropSeeded;
    ctx.placementGhostSprite.anchor.set(0.5, 0.65);
    ctx.placementGhostSprite.scale.set(1, 1);
    ctx.placementGhostSprite.x = Math.round(centerPos.x);
    ctx.placementGhostSprite.y = Math.round(centerPos.y);
    ctx.placementGhostSprite.tint = 0xd8f8c4;
    ctx.placementGhostSprite.alpha = 0.78;
    ctx.placementGhostSprite.visible = true;
  } else {
    ctx.placementGhostSprite.visible = false;
  }

  return check;
}

export function validateChestPlacementOnMap(
  ctx: WorldPlacementContext,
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
  const fail = (reason: string): SaplingValidation => ({ valid: false, reason, tileTx, tileTy, centerTx, centerTy });

  if (Math.hypot(centerTx - playerTx, centerTy - playerTy) > 4.2) return fail('Move closer to place chest');

  const centerPos = tileToScreen(centerTx, centerTy, 0);
  if (
    tileTx < 10 ||
    tileTy < 10 ||
    tileTx >= ctx.width - 10 ||
    tileTy >= ctx.height - 10 ||
    centerPos.x < ctx.cameraBounds.minX + 80 ||
    centerPos.x > ctx.cameraBounds.maxX - 80 ||
    centerPos.y < ctx.cameraBounds.minY + 80 ||
    centerPos.y > ctx.cameraBounds.maxY - 80
  ) {
    return fail('Out of placeable bounds');
  }

  const ws = sampleProceduralWaterAt(ctx.blueprint.waterBodies, centerTx, centerTy, ctx.blueprint.seedHash);
  if (ws.inWater || ws.inShore) return fail('Cannot place in water or shoreline');
  if (farm.hasPlot(tileTx, tileTy)) return fail('Blocked by tilled farmland');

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

  for (const sp of ctx.spawnedProps) {
    if (sp.removed || sp.def.kind === 'fernFlowers') continue;
    const pt = sp.colRx > 0 ? screenToTile(sp.colX, sp.colY, 0) : { x: sp.def.tx, y: sp.def.ty };
    const minDist = sp.colRx > 0 ? Math.max(0.7, sp.colRx / 34) : 0.65;
    if (Math.hypot(centerTx - pt.x, centerTy - pt.y) < minDist) return fail('Space occupied by obstacle');
  }

  return { valid: true, reason: 'Ready to Place Chest', tileTx, tileTy, centerTx, centerTy };
}

export function updateChestPreviewOnMap(
  ctx: WorldPlacementContext,
  active: boolean,
  worldX: number,
  worldY: number,
  playerTx: number,
  playerTy: number,
  buildings: BuildingManager,
  farm: FarmManager,
): SaplingValidation | null {
  ctx.placementGridGfx.clear();
  if (!active) {
    ctx.placementGhostSprite.visible = false;
    return null;
  }

  const check = validateChestPlacementOnMap(ctx, worldX, worldY, playerTx, playerTy, buildings, farm);
  const fillCol = check.valid ? 0x72a44c : 0xc24a44;
  const strokeCol = check.valid ? 0xb0d676 : 0xf08878;

  const a = tileToScreen(check.tileTx, check.tileTy, 0);
  const b = tileToScreen(check.tileTx + 1, check.tileTy, 0);
  const c = tileToScreen(check.tileTx + 1, check.tileTy + 1, 0);
  const d = tileToScreen(check.tileTx, check.tileTy + 1, 0);
  ctx.placementGridGfx
    .poly([a.x, a.y, b.x, b.y, c.x, c.y, d.x, d.y])
    .fill({ color: fillCol, alpha: 0.3 })
    .stroke({ color: strokeCol, width: 1, alpha: 0.88 });

  const centerPos = tileToScreen(check.centerTx, check.centerTy, 0);
  ctx.placementGhostSprite.texture = ctx.envTextures.storageChest;
  ctx.placementGhostSprite.anchor.set(0.5, 0.92);
  ctx.placementGhostSprite.scale.set(1, 1);
  ctx.placementGhostSprite.x = Math.round(centerPos.x);
  ctx.placementGhostSprite.y = Math.round(centerPos.y);
  ctx.placementGhostSprite.tint = check.valid ? 0xd8f8c4 : 0xff9a8a;
  ctx.placementGhostSprite.alpha = 0.72;
  ctx.placementGhostSprite.visible = true;

  return check;
}

export function redrawStakedPlansOnMap(stakedPlanLayer: Graphics, placedPlans: ReadonlyMap<string, PlacedPlanVisual>): void {
  stakedPlanLayer.clear();
  for (const plan of placedPlans.values()) {
    const p0 = tileToScreen(plan.gridTx, plan.gridTy, 0);
    const p1 = tileToScreen(plan.gridTx + plan.w, plan.gridTy, 0);
    const p2 = tileToScreen(plan.gridTx + plan.w, plan.gridTy + plan.h, 0);
    const p3 = tileToScreen(plan.gridTx, plan.gridTy + plan.h, 0);

    stakedPlanLayer
      .poly([p0.x, p0.y, p1.x, p1.y, p2.x, p2.y, p3.x, p3.y])
      .fill({ color: PALETTE.dirtBase, alpha: 0.32 })
      .stroke({ color: PALETTE.plasterLight, width: 1, alpha: 0.85 });

    stakedPlanLayer
      .moveTo(p0.x, p0.y - 4)
      .lineTo(p1.x, p1.y - 4)
      .lineTo(p2.x, p2.y - 4)
      .lineTo(p3.x, p3.y - 4)
      .lineTo(p0.x, p0.y - 4)
      .stroke({ color: PALETTE.dirtLight, width: 1, alpha: 0.9 });

    for (const c of [p0, p1, p2, p3]) {
      const sx = Math.round(c.x);
      const sy = Math.round(c.y);
      stakedPlanLayer.rect(sx - 1, sy, 4, 2).fill({ color: PALETTE.ink, alpha: 0.5 });
      stakedPlanLayer.rect(sx - 1, sy - 7, 3, 8).fill({ color: PALETTE.ink });
      stakedPlanLayer.rect(sx, sy - 6, 1, 6).fill({ color: PALETTE.woodLight });
    }

    const dm =
      plan.facing === 'SE'
        ? tileToScreen(plan.gridTx + plan.w, plan.gridTy + plan.h / 2, 0)
        : tileToScreen(plan.gridTx + plan.w / 2, plan.gridTy + plan.h, 0);
    stakedPlanLayer
      .rect(Math.round(dm.x - 4), Math.round(dm.y - 1), 8, 3)
      .fill({ color: PALETTE.amberBase, alpha: 0.85 });
  }
}

export type { CameraBounds, GeneratedWorldBlueprint, SpawnedProp };
