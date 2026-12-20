/**
 * 2:1 Pixel-Exact Isometric Grid Math (Art Bible v1.0)
 * Base Tile: 32 x 16 px (half 16 x 8)
 * Elevation: 8 px half-step, 16 px full terrace step
 */

export const TILE_W = 32;
export const TILE_H = 16;
export const HALF_W = TILE_W / 2; // 16
export const HALF_H = TILE_H / 2; // 8
export const ELEV_HALF = 8;
export const ELEV_FULL = 16;

export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Converts continuous tile coordinates (tx, ty) and elevation level z (0 = ground, 1 = 16px terrace)
 * into logical pixel screen coordinates (center of the tile diamond).
 */
export function tileToScreen(tx: number, ty: number, z = 0): Vec2 {
  return {
    x: (tx - ty) * HALF_W,
    y: (tx + ty) * HALF_H - z * ELEV_FULL,
  };
}

/**
 * Converts logical pixel screen coordinates (with optional elevation z) back into tile coordinates.
 */
export function screenToTile(sx: number, sy: number, z = 0): Vec2 {
  const adjY = sy + z * ELEV_FULL;
  const tx = (sx / HALF_W + adjY / HALF_H) * 0.5;
  const ty = (adjY / HALF_H - sx / HALF_W) * 0.5;
  return { x: tx, y: ty };
}

/**
 * Deterministic isometric depth sorting key.
 * Entities further down-right (higher tx + ty) draw in front.
 * Elevation adds a subtle tie-breaker so objects sitting ON a terrace draw in front of its wall.
 */
export function isoDepth(tx: number, ty: number, z = 0, bias = 0): number {
  return Math.round((tx + ty) * 1000 + z * 120 + bias);
}
