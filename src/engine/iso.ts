/**
 * 2:1 Pixel-Exact Isometric Grid Math (Art Bible v1.1 — Concept-Matched 640x360)
 * Base Tile: 48 x 24 px (half 24 x 12)
 * Elevation: 12 px half-step, 24 px full stone terrace step
 */

export const TILE_W = 48;
export const TILE_H = 24;
export const HALF_W = TILE_W / 2; // 24
export const HALF_H = TILE_H / 2; // 12
export const ELEV_HALF = 12;
export const ELEV_FULL = 24;

export interface Vec2 {
  x: number;
  y: number;
}

export function tileToScreen(tx: number, ty: number, z = 0): Vec2 {
  return {
    x: (tx - ty) * HALF_W,
    y: (tx + ty) * HALF_H - z * ELEV_FULL,
  };
}

export function screenToTile(sx: number, sy: number, z = 0): Vec2 {
  const adjY = sy + z * ELEV_FULL;
  const tx = (sx / HALF_W + adjY / HALF_H) * 0.5;
  const ty = (adjY / HALF_H - sx / HALF_W) * 0.5;
  return { x: tx, y: ty };
}

export function isoDepth(tx: number, ty: number, z = 0, bias = 0): number {
  return Math.round((tx + ty) * 1000 + z * 120 + bias);
}
