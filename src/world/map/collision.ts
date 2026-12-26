import type { CameraBounds } from '../../engine/camera';
import { screenToTile, tileToScreen } from '../../engine/iso';
import { sampleProceduralWaterAt, type GeneratedWorldBlueprint, type WallColliderRect } from '../../sim/worldGen';
import type { SpawnedProp } from './types';

export interface PlayerWallColliderRect extends WallColliderRect {
  readonly buildingId: string;
  readonly isPlayerGate?: boolean;
  readonly isOpen?: boolean;
}

export interface WorldCollisionContext {
  readonly width: number;
  readonly height: number;
  readonly cameraBounds: CameraBounds;
  readonly playerCollider: { readonly rx: number; readonly ry: number };
  readonly blueprint: GeneratedWorldBlueprint;
  readonly spawnedProps: readonly SpawnedProp[];
  readonly openGateIds: ReadonlySet<string>;
  readonly playerWallRects?: readonly PlayerWallColliderRect[];
}

/** Checks whether the hero is standing beside ANY procedural Pond or Lake shoreline */
export function isNearPondShoreTile(ctx: WorldCollisionContext, playerTx: number, playerTy: number): boolean {
  const centerSample = sampleProceduralWaterAt(ctx.blueprint.waterBodies, playerTx, playerTy, ctx.blueprint.seedHash);
  if (centerSample.inWater || centerSample.inShore) return true;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const s = sampleProceduralWaterAt(
      ctx.blueprint.waterBodies,
      playerTx + Math.cos(a) * 1.45,
      playerTy + Math.sin(a) * 1.45,
      ctx.blueprint.seedHash,
    );
    if (s.inWater) return true;
  }
  return false;
}

/** Checks if a world point lies over ANY procedural Pond or Lake water */
export function isPointOverPondWater(ctx: WorldCollisionContext, wx: number, wy: number): boolean {
  const t = screenToTile(wx, wy, 0);
  return sampleProceduralWaterAt(ctx.blueprint.waterBodies, t.x, t.y, ctx.blueprint.seedHash).inWater;
}

/**
 * Smooth sub-tile elliptical collision, organic shoreline push-out & axis-separated swept
 * fortress wall/gate resolution in 2:1 screen-pixel space.
 */
export function resolveWorldMovement(
  ctx: WorldCollisionContext,
  targetTx: number,
  targetTy: number,
  fromTx?: number,
  fromTy?: number,
  allowPlayerGates = false,
): { tx: number; ty: number } {
  const pos = tileToScreen(targetTx, targetTy, 0);
  let px = Math.max(ctx.cameraBounds.minX + 20, Math.min(ctx.cameraBounds.maxX - 20, pos.x));
  let py = Math.max(ctx.cameraBounds.minY + 20, Math.min(ctx.cameraBounds.maxY - 20, pos.y));

  const prx = ctx.playerCollider.rx;
  const pry = ctx.playerCollider.ry;

  const pushOutEllipse = (cx: number, cy: number, rx: number, ry: number) => {
    const nx = (px - cx) / rx;
    const ny = (py - cy) / ry;
    const d = Math.hypot(nx, ny);
    if (d < 1.0) {
      if (d < 0.0001) py = cy + ry;
      else {
        px = cx + (nx / d) * rx;
        py = cy + (ny / d) * ry;
      }
    }
  };

  for (let iter = 0; iter < 2; iter++) {
    for (const sp of ctx.spawnedProps) {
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

  // Smooth organic shoreline collision against every procedural pond & lake
  for (let step = 0; step < 3; step++) {
    const ws = sampleProceduralWaterAt(ctx.blueprint.waterBodies, rtx, rty, ctx.blueprint.seedHash);
    if (!ws.inWater || !ws.body) break;
    const eps = 0.12;
    const fx =
      sampleProceduralWaterAt(ctx.blueprint.waterBodies, rtx + eps, rty, ctx.blueprint.seedHash).field -
      sampleProceduralWaterAt(ctx.blueprint.waterBodies, rtx - eps, rty, ctx.blueprint.seedHash).field;
    const fy =
      sampleProceduralWaterAt(ctx.blueprint.waterBodies, rtx, rty + eps, ctx.blueprint.seedHash).field -
      sampleProceduralWaterAt(ctx.blueprint.waterBodies, rtx, rty - eps, ctx.blueprint.seedHash).field;
    let gx = -fx;
    let gy = -fy;
    const gl = Math.hypot(gx, gy);
    if (gl > 0.0001) {
      gx /= gl;
      gy /= gl;
    } else {
      const dx = rtx - ws.body.centerTx;
      const dy = rty - ws.body.centerTy;
      const dl = Math.hypot(dx, dy) || 1;
      gx = dx / dl;
      gy = dy / dl;
    }
    const pushDist = Math.max(0.14, (ws.field - ws.body.waterThreshold) * 1.45 + 0.08);
    rtx += gx * pushDist;
    rty += gy * pushDist;
  }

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

  const isRectOpen = (w: WallColliderRect | PlayerWallColliderRect): boolean => {
    if ('isPlayerGate' in w && w.isPlayerGate && (w.isOpen || allowPlayerGates)) return true;
    if (w.gateId && ctx.openGateIds.has(w.gateId)) return true;
    return false;
  };
  const allWalls: ReadonlyArray<WallColliderRect | PlayerWallColliderRect> =
    ctx.playerWallRects && ctx.playerWallRects.length > 0
      ? [...ctx.blueprint.wallRects, ...ctx.playerWallRects]
      : ctx.blueprint.wallRects;

  const wallPad = 0.22;
  if (fromTx !== undefined && fromTy !== undefined) {
    for (const w of allWalls) {
      if (isRectOpen(w)) continue;
      const wMinTx = w.minTx - wallPad;
      const wMaxTx = w.maxTx + wallPad;
      const wMinTy = w.minTy - wallPad;
      const wMaxTy = w.maxTy + wallPad;
      if (fromTy > wMinTy && fromTy < wMaxTy && rtx > wMinTx && rtx < wMaxTx) {
        if (fromTx <= wMinTx) rtx = wMinTx;
        else if (fromTx >= wMaxTx) rtx = wMaxTx;
      }
    }
    for (const w of allWalls) {
      if (isRectOpen(w)) continue;
      const wMinTx = w.minTx - wallPad;
      const wMaxTx = w.maxTx + wallPad;
      const wMinTy = w.minTy - wallPad;
      const wMaxTy = w.maxTy + wallPad;
      if (rtx > wMinTx && rtx < wMaxTx && rty > wMinTy && rty < wMaxTy) {
        if (fromTy <= wMinTy) rty = wMinTy;
        else if (fromTy >= wMaxTy) rty = wMaxTy;
      }
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const w of allWalls) {
      if (isRectOpen(w)) continue;
      const wMinTx = w.minTx - wallPad;
      const wMaxTx = w.maxTx + wallPad;
      const wMinTy = w.minTy - wallPad;
      const wMaxTy = w.maxTy + wallPad;
      if (rtx > wMinTx && rtx < wMaxTx && rty > wMinTy && rty < wMaxTy) {
        pushOutTileRect(wMinTx, wMaxTx, wMinTy, wMaxTy);
      }
    }
  }

  return { tx: rtx, ty: rty };
}

/** Returns true if `(tx, ty)` overlaps walls, water, solid props, or sits outside map bounds */
export function isWorldPositionBlockedForSpawn(
  ctx: WorldCollisionContext,
  tx: number,
  ty: number,
  wallPad = 0.45,
): boolean {
  if (tx < 10 || ty < 10 || tx > ctx.width - 10 || ty > ctx.height - 10) {
    return true;
  }
  const pos = tileToScreen(tx, ty, 0);
  if (
    pos.x < ctx.cameraBounds.minX + 28 ||
    pos.x > ctx.cameraBounds.maxX - 28 ||
    pos.y < ctx.cameraBounds.minY + 28 ||
    pos.y > ctx.cameraBounds.maxY - 28
  ) {
    return true;
  }
  for (const w of ctx.blueprint.wallRects) {
    if (tx >= w.minTx - wallPad && tx <= w.maxTx + wallPad && ty >= w.minTy - wallPad && ty <= w.maxTy + wallPad) {
      return true;
    }
  }
  if (ctx.playerWallRects) {
    for (const w of ctx.playerWallRects) {
      if (w.isPlayerGate && w.isOpen) continue;
      if (tx >= w.minTx - wallPad && tx <= w.maxTx + wallPad && ty >= w.minTy - wallPad && ty <= w.maxTy + wallPad) {
        return true;
      }
    }
  }
  const ws = sampleProceduralWaterAt(ctx.blueprint.waterBodies, tx, ty, ctx.blueprint.seedHash);
  if (ws.inWater) return true;
  for (const sp of ctx.spawnedProps) {
    if (sp.removed || sp.colRx <= 0) continue;
    const rx = sp.colRx + ctx.playerCollider.rx + 4;
    const ry = sp.colRy + ctx.playerCollider.ry + 2;
    if (Math.hypot((pos.x - sp.colX) / rx, (pos.y - sp.colY) / ry) < 1.0) {
      return true;
    }
  }
  return false;
}

/** Spirals outward from `(tx, ty)` to find the nearest guaranteed unobstructed spawn tile */
export function findSafeWorldSpawnPosition(
  ctx: WorldCollisionContext,
  tx: number,
  ty: number,
  maxRadius = 8.5,
): { tx: number; ty: number } {
  if (!isWorldPositionBlockedForSpawn(ctx, tx, ty)) {
    return { tx, ty };
  }
  for (let r = 0.5; r <= maxRadius; r += 0.5) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const candTx = tx + Math.cos(a) * r;
      const candTy = ty + Math.sin(a) * r;
      if (!isWorldPositionBlockedForSpawn(ctx, candTx, candTy)) {
        return { tx: candTx, ty: candTy };
      }
    }
  }
  return resolveWorldMovement(ctx, tx, ty);
}
