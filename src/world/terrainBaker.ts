import { Texture } from 'pixi.js';
import type { RawImageAtlas } from '../art/spriteLoader';
import { screenToTile } from '../engine/iso';
import type { Season } from '../engine/palette';
import { hash2D } from '../engine/pixelCanvas';
import type { GroundKind, MapTile } from './worldMap';

interface PixelSource {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export interface BakedTerrainResult {
  texture: Texture;
  originX: number;
  originY: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

function readPixels(img: HTMLImageElement): PixelSource {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  return { w: img.width, h: img.height, data: ctx.getImageData(0, 0, img.width, img.height).data };
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
}

function fbm2D(x: number, y: number, seed: number): number {
  return (
    valueNoise2D(x * 1.35, y * 1.35, seed) * 0.65 +
    valueNoise2D(x * 3.6, y * 3.6, seed + 41) * 0.35
  );
}

function sampleWrapped(src: PixelSource, x: number, y: number): [number, number, number] {
  const wx = ((Math.floor(x) % src.w) + src.w) % src.w;
  const wy = ((Math.floor(y) % src.h) + src.h) % src.h;
  const i = (wy * src.w + wx) * 4;
  return [src.data[i], src.data[i + 1], src.data[i + 2]];
}

function applyForestGroundSeason(
  r: number,
  g: number,
  b: number,
  season: Season,
  isForestFloor: boolean,
): [number, number, number] {
  if (season === 'summer') return [r, g, b];
  if (season === 'spring') {
    return [
      Math.min(255, Math.round(r * 1.03)),
      Math.min(255, Math.round(g * 1.1)),
      Math.max(0, Math.round(b * 0.92)),
    ];
  }
  if (season === 'autumn') {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    if (isForestFloor) {
      return [
        Math.min(255, Math.round(lum * 1.24 + 14)),
        Math.min(255, Math.round(lum * 0.92 + 4)),
        Math.max(0, Math.round(lum * 0.5)),
      ];
    }
    return [
      Math.min(255, Math.round(lum * 1.32 + 18)),
      Math.min(255, Math.round(lum * 1.0 + 4)),
      Math.max(0, Math.round(lum * 0.52)),
    ];
  }
  // Winter frosted Highland snowground
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const t = isForestFloor ? 0.58 : 0.76;
  return [
    Math.round(lum * 0.86 * (1 - t) + 216 * t),
    Math.round(lum * 0.96 * (1 - t) + 228 * t),
    Math.round(lum * 1.06 * (1 - t) + 236 * t),
  ];
}

function sampleBilinearMask(
  tiles: MapTile[][],
  mapW: number,
  mapH: number,
  tx: number,
  ty: number,
  predicate: (t: MapTile) => boolean,
  outsideVal: number,
): number {
  const fx = tx - 0.5;
  const fy = ty - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const ux = fx - x0;
  const uy = fy - y0;

  const val = (ix: number, iy: number): number => {
    if (ix < 0 || iy < 0 || ix >= mapW || iy >= mapH) return outsideVal;
    return predicate(tiles[iy][ix]) ? 1 : 0;
  };

  const a = val(x0, y0);
  const b = val(x0 + 1, y0);
  const c = val(x0, y0 + 1);
  const d = val(x0 + 1, y0 + 1);
  return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
}

/**
 * Shared exact terrain classifier used by both `bakeForestTerrain` and foreground grass grounding,
 * guaranteeing grass blades never accidentally spawn on curved sandy dirt clearings or stone paths!
 */
export function classifyForestGroundAt(
  tiles: MapTile[][],
  mapW: number,
  mapH: number,
  wx: number,
  wy: number,
): { kind: GroundKind; trailScore: number } {
  const tile = screenToTile(wx, wy, 0);
  const tx = tile.x;
  const ty = tile.y;

  const nBroad = fbm2D(tx, ty, 17) - 0.5;
  const nEdge = valueNoise2D(tx * 6.0, ty * 6.0, 91) - 0.5;

  const trailW = sampleBilinearMask(tiles, mapW, mapH, tx, ty, (t) => t.kind === 'dirt' || t.kind === 'stones', 0);
  const stoneW = sampleBilinearMask(tiles, mapW, mapH, tx, ty, (t) => t.kind === 'stones', 0);
  const mossW = sampleBilinearMask(tiles, mapW, mapH, tx, ty, (t) => t.kind === 'moss', 1);

  const trailScore = trailW + nBroad * 0.34 + nEdge * 0.14;
  if (trailScore > 0.44) {
    const stoneScore = stoneW + nBroad * 0.36 + nEdge * 0.12;
    return { kind: stoneScore > 0.5 ? 'stones' : 'dirt', trailScore };
  }
  if (mossW + nBroad * 0.36 + nEdge * 0.12 > 0.5) {
    return { kind: 'moss', trailScore };
  }
  return { kind: 'grass', trailScore };
}

/**
 * Bakes a continuous, full-bleed forest clearing ground texture using our palette-locked
 * Clear-Sky Highland 40 seamless PNG swatches (`forest_grass`, `forest_moss`, `forest_dirt`, `forest_stones`).
 * Covers a generous 1600x880 rectangular world region so ANY aspect ratio (4:3, 16:9, 21:9, 32:9+)
 * is 100% filled with living forest floor with zero exposed map edges or void!
 */
export function bakeForestTerrain(
  atlas: RawImageAtlas,
  tiles: MapTile[][],
  mapW: number,
  mapH: number,
  centerWorldX: number,
  centerWorldY: number,
  season: Season,
): BakedTerrainResult {
  const grassSrc = readPixels(atlas.forestGrass);
  const mossSrc = readPixels(atlas.forestMoss);
  const dirtSrc = readPixels(atlas.forestDirt);
  const stonesSrc = readPixels(atlas.forestStones);

  const halfSpanX = 800; // 1600px wide — fills 32:9 ultrawide even in Overview zoom!
  const halfSpanY = 440; // 880px tall
  const minWorldX = Math.round(centerWorldX - halfSpanX);
  const maxWorldX = Math.round(centerWorldX + halfSpanX);
  const minWorldY = Math.round(centerWorldY - halfSpanY);
  const maxWorldY = Math.round(centerWorldY + halfSpanY);

  const cw = maxWorldX - minWorldX;
  const ch = maxWorldY - minWorldY;

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = false;

  const imgData = ctx.createImageData(cw, ch);
  const out = imgData.data;

  for (let py = 0; py < ch; py++) {
    const wy = py + minWorldY;
    for (let px = 0; px < cw; px++) {
      const wx = px + minWorldX;
      const { kind, trailScore } = classifyForestGroundAt(tiles, mapW, mapH, wx, wy);

      let r: number;
      let g: number;
      let b: number;

      if (kind === 'stones' || kind === 'dirt') {
        [r, g, b] = kind === 'stones' ? sampleWrapped(stonesSrc, wx, wy) : sampleWrapped(dirtSrc, wx, wy);
        if (season === 'winter') {
          const tile = screenToTile(wx, wy, 0);
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          const edgeSnow = Math.max(0, Math.min(1, (0.7 - trailScore) * 2.1));
          const frost = Math.min(0.84, 0.34 + edgeSnow * 0.48 + valueNoise2D(tile.x * 4.5, tile.y * 4.5, 313) * 0.24);
          r = Math.round(lum * 0.92 * (1 - frost) + 214 * frost);
          g = Math.round(lum * 0.97 * (1 - frost) + 226 * frost);
          b = Math.round(lum * 1.04 * (1 - frost) + 236 * frost);
        }
      } else if (kind === 'moss') {
        const [mr, mg, mb] = sampleWrapped(mossSrc, wx, wy);
        [r, g, b] = applyForestGroundSeason(mr, mg, mb, season, true);
      } else {
        const [gr, gg, gb] = sampleWrapped(grassSrc, wx, wy);
        [r, g, b] = applyForestGroundSeason(gr, gg, gb, season, false);
      }

      const idx = (py * cw + px) * 4;
      out[idx] = r;
      out[idx + 1] = g;
      out[idx + 2] = b;
      out[idx + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';

  return {
    texture: tex,
    originX: minWorldX,
    originY: minWorldY,
    bounds: {
      minX: minWorldX + 48,
      maxX: maxWorldX - 48,
      minY: minWorldY + 48,
      maxY: maxWorldY - 48,
    },
  };
}
