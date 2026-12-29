import type { CaveEntranceSpec } from '../caveGen';
import { sampleProceduralWaterAt } from './math';
import type {
  BlueprintPropSpec,
  LootChestSpec,
  NeighborCitySpec,
  WallColliderRect,
  WaterBodySpec,
  WorldPropKind,
  WorldRoadSegment,
} from './types';

/**
 * Pure-TS asset spacing radii (in tile units) calibrated from 1:1 `SPRITE_COLLIDERS`
 * (`src/world/map/types.ts`) so procedural world-gen never spawns structures, bushes,
 * boulders, logs, chests, or trees on top of each other, doorways, roads, or water.
 */
export const PROP_SPACING_RADIUS: Record<WorldPropKind, number> = {
  campTent: 3.2,
  largeTent: 3.7,
  constructionScaffolding: 3.0,
  smallHouse: 4.0,
  campfire: 1.45,
  campBench: 1.55,
  campSupplies: 1.55,
  storageChest: 1.35,
  workbench: 2.0,
  townTaskBoard: 1.55,
  captivePost: 1.2,
  palisadeWall: 1.45,
  banditGateClosed: 2.0,
  banditGateOpen: 2.0,
  stoneFortWall: 1.65,
  stoneGateClosed: 2.2,
  stoneGateOpen: 2.2,
  marketChest: 1.4,
  tradeCart: 1.5,
  lakeDock: 2.6,
  banditTreasureChest: 1.35,
  caveEntranceMossy: 3.2,
  caveEntranceCrag: 3.2,
  mountainCragMossy: 3.0,
  mountainCragSlate: 3.0,
  pondCattails: 0.85,
  pondLilyPads: 0.9,
  boulderCluster: 1.5,
  ironOreNode: 1.5,
  fallenLog: 1.6,
  treeStump: 1.15,
  forestOak: 1.3,
  forestWoodland: 1.25,
  forestPine: 1.2,
  cypressTree: 1.0,
  berryBush: 1.3,
  berryBushEmpty: 1.3,
  plantedSapling: 0.9,
  youngTree: 1.0,
  fernFlowers: 0.95,
  mushrooms: 0.95,
  ancientShrine: 2.2,
  waystoneDormant: 1.65,
  waystoneActive: 1.65,
  beehive: 1.25,
  terraceRampSE: 2.1,
  terraceRampSW: 2.1,
  appleTree: 1.35,
  appleTreeEmpty: 1.35,
  pearTree: 1.3,
  pearTreeEmpty: 1.3,
};

/** Shortest Euclidean distance from point `(px, py)` to segment `(x0, y0) -> (x1, y1)`. */
export function distPointToSegment(
  px: number,
  py: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): number {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.000001) return Math.hypot(px - x0, py - y0);
  const t = Math.max(0, Math.min(1, ((px - x0) * dx + (py - y0) * dy) / lenSq));
  return Math.hypot(px - (x0 + t * dx), py - (y0 + t * dy));
}

export interface PropSpotClearOptions {
  readonly tx: number;
  readonly ty: number;
  readonly selfRadius: number;
  readonly width: number;
  readonly height: number;
  readonly cx: number;
  readonly cy: number;
  readonly waterBodies: readonly WaterBodySpec[];
  readonly seedHash: number;
  readonly wallRects: readonly WallColliderRect[];
  readonly structureProps: readonly BlueprintPropSpec[];
  readonly decorProps: readonly BlueprintPropSpec[];
  readonly lootChests: readonly LootChestSpec[];
  readonly caveEntrances: readonly CaveEntranceSpec[];
  readonly neighborCities: readonly NeighborCitySpec[];
  readonly roads?: readonly WorldRoadSegment[];
  readonly allowWater?: boolean;
  readonly extraPad?: number;
  readonly checkRoads?: boolean;
  readonly ignoreStructurePrefix?: string;
}

/**
 * Validates that a candidate prop/decor/tree position has clean spacing from:
 * map borders, water/shores, walls, structures (plus the starter tent doorway),
 * loot chests, cave entrances/exits, city envoys, roads, and existing decor props.
 */
export function isPropSpotClear(opts: PropSpotClearOptions): boolean {
  const {
    tx,
    ty,
    selfRadius,
    width,
    height,
    cx,
    cy,
    waterBodies,
    seedHash,
    wallRects,
    structureProps,
    decorProps,
    lootChests,
    caveEntrances,
    neighborCities,
    roads,
    allowWater = false,
    extraPad = 0.2,
    checkRoads = false,
    ignoreStructurePrefix,
  } = opts;

  if (tx < 12 || ty < 12 || tx > width - 12 || ty > height - 12) return false;

  if (!allowWater) {
    const r = Math.max(1.25, selfRadius + 0.35);
    const d = r * 0.72;
    const offsets: readonly [number, number][] = [
      [0, 0],
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
      [d, -d],
      [-d, d],
      [d, d],
      [-d, -d],
    ];
    for (const [ox, oy] of offsets) {
      const ws = sampleProceduralWaterAt(waterBodies, tx + ox, ty + oy, seedHash);
      if (ws.inWater || ws.inShore || ws.field > 0.14) return false;
    }
  }

  const wallPad = selfRadius + 0.55;
  for (const w of wallRects) {
    if (tx >= w.minTx - wallPad && tx <= w.maxTx + wallPad && ty >= w.minTy - wallPad && ty <= w.maxTy + wallPad) {
      return false;
    }
  }

  // Keep the starter camp tent's front doorway & player spawn apron completely open
  if (Math.hypot(tx - (cx - 1.4), ty - (cy - 1.4)) < selfRadius + 2.4) return false;
  if (Math.hypot(tx - (cx - 0.8), ty - (cy + 0.2)) < selfRadius + 1.4) return false;

  for (const sp of structureProps) {
    if (ignoreStructurePrefix && sp.id.startsWith(ignoreStructurePrefix)) continue;
    const spR = PROP_SPACING_RADIUS[sp.kind] ?? 1.5;
    if (Math.hypot(tx - sp.tx, ty - sp.ty) < selfRadius + spR + extraPad) return false;
  }

  for (const ch of lootChests) {
    if (Math.hypot(tx - ch.tx, ty - ch.ty) < selfRadius + 1.35 + extraPad) return false;
  }

  for (const c of caveEntrances) {
    if (!ignoreStructurePrefix || c.id !== ignoreStructurePrefix) {
      if (Math.hypot(tx - c.tx, ty - c.ty) < selfRadius + 3.0) return false;
    }
    if (Math.hypot(tx - c.exitReturnTx, ty - c.exitReturnTy) < selfRadius + 2.2) return false;
  }

  for (const city of neighborCities) {
    if (Math.hypot(tx - city.envoyTx, ty - city.envoyTy) < selfRadius + 2.2) return false;
  }

  for (const dp of decorProps) {
    const dpR = PROP_SPACING_RADIUS[dp.kind] ?? 1.1;
    if (Math.hypot(tx - dp.tx, ty - dp.ty) < selfRadius + dpR + extraPad * 0.5) return false;
  }

  if (checkRoads && roads && roads.length > 0) {
    for (const seg of roads) {
      if (distPointToSegment(tx, ty, seg.x0, seg.y0, seg.x1, seg.y1) < seg.halfWidth + selfRadius * 0.7 + 0.35) {
        return false;
      }
    }
  }

  return true;
}
