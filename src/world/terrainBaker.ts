import { Texture } from 'pixi.js';
import type { RawImageAtlas } from '../art/spriteLoader';
import { screenToTile } from '../engine/iso';
import type { Season } from '../engine/palette';
import { hash2D } from '../engine/pixelCanvas';
import {
  sampleBiomeAt,
  sampleProceduralWaterAt,
  type BiomeId,
  type ElevationTerraceSpec,
  type WaterBodySpec,
} from '../sim/worldGen';
import type { GroundKind, MapTile } from './worldMap';

interface PixelSource {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export interface BakedTerrainChunk {
  key: string;
  col: number;
  row: number;
  texture: Texture;
  originX: number;
  originY: number;
  width: number;
  height: number;
}

export interface ChunkedTerrainConfig {
  readonly minWorldX: number;
  readonly maxWorldX: number;
  readonly minWorldY: number;
  readonly maxWorldY: number;
  readonly chunkSize: number;
  readonly cols: number;
  readonly rows: number;
  readonly bounds: { minX: number; maxX: number; minY: number; maxY: number };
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
 * Shared exact terrain classifier used by both `ForestTerrainStreamer` and foreground grass grounding,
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
 * Viewport-driven seamless chunk-baked forest terrain streamer!
 * Covers a massive 5600x3200 world region (7x4 grid of 800x800px WebGL chunks) with instant startup
 * and zero visible tile/chunk pop-in across any monitor aspect ratio (4:3, 16:9, 21:9, 32:9+).
 */
function applyBiomeGroundTint(
  r: number,
  g: number,
  b: number,
  biome: BiomeId,
  season: Season,
): [number, number, number] {
  if (biome === 'highland_meadow' || season === 'winter') return [r, g, b];
  if (biome === 'ancient_woods') {
    return [
      Math.max(0, Math.round(r * 0.86)),
      Math.max(0, Math.round(g * 0.92)),
      Math.max(0, Math.round(b * 0.9)),
    ];
  }
  if (biome === 'moorland_fen') {
    return [
      Math.min(255, Math.round(r * 1.04 + 6)),
      Math.max(0, Math.round(g * 0.9)),
      Math.max(0, Math.round(b * 0.78)),
    ];
  }
  // alpine_peaks: cool weathered limestone-slate grass tint
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const t = 0.34;
  return [
    Math.round(r * (1 - t) + (lum * 0.94 + 12) * t),
    Math.round(g * (1 - t) + (lum * 0.96 + 10) * t),
    Math.round(b * (1 - t) + (lum * 1.0 + 12) * t),
  ];
}

export class ForestTerrainStreamer {
  readonly config: ChunkedTerrainConfig;
  private readonly grassSrc: PixelSource;
  private readonly mossSrc: PixelSource;
  private readonly dirtSrc: PixelSource;
  private readonly stonesSrc: PixelSource;
  private readonly waterSrc: PixelSource;
  private readonly waterShoreSrc: PixelSource;
  private readonly chunks = new Map<string, BakedTerrainChunk>();
  private waterBodies: readonly WaterBodySpec[] = [];
  private waterSeedHash = 1;
  private terraces: readonly ElevationTerraceSpec[] = [];
  private centerTx = 90;
  private centerTy = 90;

  constructor(
    atlas: RawImageAtlas,
    centerWorldX: number,
    centerWorldY: number,
    halfSpanX = 2800,
    halfSpanY = 1600,
  ) {
    this.grassSrc = readPixels(atlas.forestGrass);
    this.mossSrc = readPixels(atlas.forestMoss);
    this.dirtSrc = readPixels(atlas.forestDirt);
    this.stonesSrc = readPixels(atlas.forestStones);
    this.waterSrc = readPixels(atlas.forestWater);
    this.waterShoreSrc = readPixels(atlas.forestWaterShore);

    const minWorldX = Math.round(centerWorldX - halfSpanX);
    const maxWorldX = Math.round(centerWorldX + halfSpanX);
    const minWorldY = Math.round(centerWorldY - halfSpanY);
    const maxWorldY = Math.round(centerWorldY + halfSpanY);
    const chunkSize = 800;
    const cols = Math.ceil((maxWorldX - minWorldX) / chunkSize);
    const rows = Math.ceil((maxWorldY - minWorldY) / chunkSize);

    this.config = {
      minWorldX,
      maxWorldX,
      minWorldY,
      maxWorldY,
      chunkSize,
      cols,
      rows,
      bounds: {
        minX: minWorldX + 48,
        maxX: maxWorldX - 48,
        minY: minWorldY + 48,
        maxY: maxWorldY - 48,
      },
    };
  }

  setWaterBodies(waterBodies: readonly WaterBodySpec[], seedHash: number): void {
    this.waterBodies = waterBodies;
    this.waterSeedHash = seedHash;
  }

  setBiomeAndTerraces(terraces: readonly ElevationTerraceSpec[], centerTx: number, centerTy: number): void {
    this.terraces = terraces;
    this.centerTx = centerTx;
    this.centerTy = centerTy;
  }

  clearAll(): void {
    for (const ch of this.chunks.values()) {
      ch.texture.destroy(true);
    }
    this.chunks.clear();
  }

  /**
   * Ensures every 800x800 chunk intersecting `[focusX - marginX, focusX + marginX] x [focusY - marginY, focusY + marginY]`
   * is baked and returned so `WorldMap` can attach newly streamed chunks with zero visible pop-in!
   */
  ensureChunksNear(
    tiles: MapTile[][],
    mapW: number,
    mapH: number,
    season: Season,
    focusWorldX: number,
    focusWorldY: number,
    marginX: number,
    marginY: number,
    maxNewPerCall = 4,
  ): BakedTerrainChunk[] {
    const cfg = this.config;
    const c0 = Math.max(0, Math.floor((focusWorldX - marginX - cfg.minWorldX) / cfg.chunkSize));
    const c1 = Math.min(cfg.cols - 1, Math.floor((focusWorldX + marginX - cfg.minWorldX) / cfg.chunkSize));
    const r0 = Math.max(0, Math.floor((focusWorldY - marginY - cfg.minWorldY) / cfg.chunkSize));
    const r1 = Math.min(cfg.rows - 1, Math.floor((focusWorldY + marginY - cfg.minWorldY) / cfg.chunkSize));

    // Sort missing chunks closest-to-camera first so the player's immediate view is always baked first
    const missing: Array<{ col: number; row: number; distSq: number }> = [];
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const key = `${col},${row}`;
        if (this.chunks.has(key)) continue;
        const cx = cfg.minWorldX + (col + 0.5) * cfg.chunkSize;
        const cy = cfg.minWorldY + (row + 0.5) * cfg.chunkSize;
        missing.push({ col, row, distSq: (cx - focusWorldX) ** 2 + (cy - focusWorldY) ** 2 });
      }
    }
    if (missing.length === 0) return [];
    missing.sort((a, b) => a.distSq - b.distSq);

    const created: BakedTerrainChunk[] = [];
    const limit = Math.min(missing.length, maxNewPerCall);
    for (let i = 0; i < limit; i++) {
      const { col, row } = missing[i];
      const baked = this.bakeChunk(tiles, mapW, mapH, season, col, row);
      this.chunks.set(baked.key, baked);
      created.push(baked);
    }
    return created;
  }

  private bakeChunk(
    tiles: MapTile[][],
    mapW: number,
    mapH: number,
    season: Season,
    col: number,
    row: number,
  ): BakedTerrainChunk {
    const cfg = this.config;
    const cx0 = cfg.minWorldX + col * cfg.chunkSize;
    const cy0 = cfg.minWorldY + row * cfg.chunkSize;
    const cw = Math.min(cfg.chunkSize, cfg.maxWorldX - cx0);
    const ch = Math.min(cfg.chunkSize, cfg.maxWorldY - cy0);

    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.imageSmoothingEnabled = false;

    const imgData = ctx.createImageData(cw, ch);
    const out = imgData.data;

    for (let py = 0; py < ch; py++) {
      const wy = py + cy0;
      for (let px = 0; px < cw; px++) {
        const wx = px + cx0;
        const tile = screenToTile(wx, wy, 0);

        let r = 0;
        let g = 0;
        let b = 0;
        let handledTerrace = false;

        // Elevation terrace stone-cliff plateau tops & vertical cliff skirts (uses real stone swatch!)
        if (this.terraces.length > 0) {
          for (let ti = 0; ti < this.terraces.length; ti++) {
            const tr = this.terraces[ti];
            const skirtPx = Math.round(tr.elevation * 24);
            const topTile = screenToTile(wx, wy, tr.elevation);
            if (
              topTile.x >= tr.minTx &&
              topTile.x <= tr.maxTx &&
              topTile.y >= tr.minTy &&
              topTile.y <= tr.maxTy
            ) {
              const nearEdge =
                topTile.x - tr.minTx < 0.22 ||
                tr.maxTx - topTile.x < 0.22 ||
                topTile.y - tr.minTy < 0.22 ||
                tr.maxTy - topTile.y < 0.22;
              const isGrassCap =
                topTile.x - tr.minTx > 0.65 &&
                tr.maxTx - topTile.x > 0.65 &&
                topTile.y - tr.minTy > 0.65 &&
                tr.maxTy - topTile.y > 0.65;
              if (nearEdge) {
                r = 30;
                g = 32;
                b = 36;
              } else if (isGrassCap) {
                [r, g, b] = sampleWrapped(this.grassSrc, wx, wy);
                [r, g, b] = applyForestGroundSeason(r, g, b, season, false);
                [r, g, b] = applyBiomeGroundTint(r, g, b, tr.biome, season);
              } else {
                [r, g, b] = sampleWrapped(this.stonesSrc, wx, wy);
                if (season === 'winter') {
                  r = Math.round(r * 0.5 + 214 * 0.5);
                  g = Math.round(g * 0.5 + 226 * 0.5);
                  b = Math.round(b * 0.5 + 236 * 0.5);
                }
              }
              handledTerrace = true;
              break;
            }
            // Check visible south-facing cliff face directly below the plateau lip
            const belowTop = screenToTile(wx, wy - skirtPx, tr.elevation);
            if (
              belowTop.x >= tr.minTx &&
              belowTop.x <= tr.maxTx &&
              belowTop.y >= tr.minTy &&
              belowTop.y <= tr.maxTy
            ) {
              const hitBase =
                Math.abs(tile.x - tr.maxTx) < 0.14 ||
                Math.abs(tile.y - tr.maxTy) < 0.14;
              if (hitBase) {
                r = 30;
                g = 32;
                b = 36;
              } else {
                // SE-facing cliff (+tx > maxTx) is right-shaded; SW-facing cliff (+ty > maxTy) catches upper-left daylight
                const isSeFace = topTile.x > tr.maxTx;
                [r, g, b] = sampleWrapped(this.stonesSrc, wx, wy + Math.round(topTile.y * 5));
                const shade = isSeFace ? 0.58 : 0.82;
                r = Math.max(30, Math.round(r * shade));
                g = Math.max(32, Math.round(g * shade));
                b = Math.max(36, Math.round(b * shade * 1.04));
              }
              handledTerrace = true;
              break;
            }
          }
        }

        if (!handledTerrace) {
        const ws =
          this.waterBodies.length > 0
            ? sampleProceduralWaterAt(this.waterBodies, tile.x, tile.y, this.waterSeedHash, this.centerTx, this.centerTy)
            : null;

        if (ws && ws.inWater) {
          const isOcean = ws.body?.kind === 'ocean';
          if (isOcean) {
            if (ws.depth < 0.045) {
              // Warm sunlit surf break separating beach from sea
              r = season === 'winter' ? 216 : 196;
              g = season === 'winter' ? 230 : 226;
              b = season === 'winter' ? 238 : 224;
            } else if (ws.depth < 0.13) {
              // Bright foaming coastal wave crest
              r = season === 'winter' ? 214 : 158;
              g = season === 'winter' ? 230 : 210;
              b = season === 'winter' ? 238 : 214;
            } else {
              [r, g, b] = sampleWrapped(this.waterSrc, wx, wy);
              if (season === 'winter' && ws.depth < 0.22) {
                // Only shallow coastal surf freezes in Winter; deep Ocean stays navigable year-round!
                const t = 0.54;
                r = Math.round(r * (1 - t) + 194 * t);
                g = Math.round(g * (1 - t) + 220 * t);
                b = Math.round(b * (1 - t) + 232 * t);
              } else {
                const deepT = Math.min(0.68, Math.max(0, (ws.depth - 0.16) * 0.72));
                const targetR = season === 'winter' ? 32 : 34;
                const targetG = season === 'winter' ? 60 : 70;
                const targetB = season === 'winter' ? 92 : 102;
                r = Math.round(r * (1 - deepT) + targetR * deepT);
                g = Math.round(g * (1 - deepT) + targetG * deepT);
                b = Math.round(b * (1 - deepT) + targetB * deepT);
              }
            }
          } else if (ws.depth < 0.065) {
            // Crisp dark sunken embankment edge separating rocky bank from water surface
            r = 30;
            g = 32;
            b = 36;
          } else if (ws.depth < 0.145) {
            // Bright Highland shallow-water foam / sunlit shoreline meniscus
            if (season === 'winter') {
              r = 216;
              g = 230;
              b = 238;
            } else {
              r = 146;
              g = 200;
              b = 200;
            }
          } else {
            [r, g, b] = sampleWrapped(this.waterSrc, wx, wy);
            if (season === 'winter') {
              // Frozen crystalline Highland winter ice across ponds & lakes!
              const iceNoise = valueNoise2D(tile.x * 2.4, tile.y * 2.4, 521);
              const t = 0.56 + iceNoise * 0.22;
              r = Math.round(r * (1 - t) + 194 * t);
              g = Math.round(g * (1 - t) + 220 * t);
              b = Math.round(b * (1 - t) + 232 * t);
            } else if (ws.depth > 0.55) {
              // Deep lake center subtly deepens toward rich Highland slate-teal (boat-navigable depth!)
              const deepT = Math.min(0.38, (ws.depth - 0.55) * 0.85);
              r = Math.round(r * (1 - deepT) + 42 * deepT);
              g = Math.round(g * (1 - deepT) + 82 * deepT);
              b = Math.round(b * (1 - deepT) + 98 * deepT);
            }
          }
        } else if (ws && ws.inShore) {
          // Hand-painted wet pebble & sandy embankment surrounding ponds, lakes & ocean beaches
          [r, g, b] = sampleWrapped(this.waterShoreSrc, wx, wy);
          if (ws.body?.kind === 'ocean' && season !== 'winter') {
            // Warm sunlit golden Highland beach sand blend
            r = Math.round(r * 0.45 + 216 * 0.55);
            g = Math.round(g * 0.45 + 204 * 0.55);
            b = Math.round(b * 0.45 + 164 * 0.55);
          }
          if (season === 'winter') {
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            r = Math.round(lum * 0.55 + 214 * 0.45);
            g = Math.round(lum * 0.58 + 226 * 0.42);
            b = Math.round(lum * 0.62 + 236 * 0.38);
          }
        } else {
          const { kind, trailScore } = classifyForestGroundAt(tiles, mapW, mapH, wx, wy);
          if (kind === 'stones' || kind === 'dirt') {
            [r, g, b] = kind === 'stones' ? sampleWrapped(this.stonesSrc, wx, wy) : sampleWrapped(this.dirtSrc, wx, wy);
            if (season === 'winter') {
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              const edgeSnow = Math.max(0, Math.min(1, (0.7 - trailScore) * 2.1));
              const frost = Math.min(
                0.84,
                0.34 + edgeSnow * 0.48 + valueNoise2D(tile.x * 4.5, tile.y * 4.5, 313) * 0.24,
              );
              r = Math.round(lum * 0.92 * (1 - frost) + 214 * frost);
              g = Math.round(lum * 0.97 * (1 - frost) + 226 * frost);
              b = Math.round(lum * 1.04 * (1 - frost) + 236 * frost);
            }
          } else if (kind === 'moss') {
            const [mr, mg, mb] = sampleWrapped(this.mossSrc, wx, wy);
            [r, g, b] = applyForestGroundSeason(mr, mg, mb, season, true);
            const biome = sampleBiomeAt(this.waterSeedHash, this.centerTx, this.centerTy, mapW, tile.x, tile.y);
            [r, g, b] = applyBiomeGroundTint(r, g, b, biome, season);
          } else {
            const [gr, gg, gb] = sampleWrapped(this.grassSrc, wx, wy);
            [r, g, b] = applyForestGroundSeason(gr, gg, gb, season, false);
            const biome = sampleBiomeAt(this.waterSeedHash, this.centerTx, this.centerTy, mapW, tile.x, tile.y);
            [r, g, b] = applyBiomeGroundTint(r, g, b, biome, season);
          }
        }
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
      key: `${col},${row}`,
      col,
      row,
      texture: tex,
      originX: cx0,
      originY: cy0,
      width: cw,
      height: ch,
    };
  }
}
