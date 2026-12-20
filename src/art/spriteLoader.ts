import { Texture } from 'pixi.js';
import type { Season } from '../engine/palette';

/**
 * Loads raw 1x pixel-art PNG assets from /assets/sprites/ as HTMLImageElements
 * so we can generate crisp nearest-neighbor PixiJS textures, seasonal variants,
 * snow-capped winter roofs, grounded shadows, and mirrored animations cleanly.
 */

export const SPRITE_PATHS = {
  cottageTier1: '/assets/sprites/cottage_tier1.png',
  workshopTier0: '/assets/sprites/workshop_tier0.png',
  treeOak: '/assets/sprites/tree_oak.png',
  treeCypress: '/assets/sprites/tree_cypress.png',
  bush: '/assets/sprites/bush.png',
  well: '/assets/sprites/well.png',
  handcart: '/assets/sprites/handcart.png',
  lanternPost: '/assets/sprites/lantern_post.png',
  barrel: '/assets/sprites/barrel.png',
  crate: '/assets/sprites/crate.png',
  clayPots: '/assets/sprites/clay_pots.png',
  heroSE: '/assets/sprites/hero_se.png',
  heroNE: '/assets/sprites/hero_ne.png',
  terrainGrass: '/assets/terrain/grass.png',
  terrainDirt: '/assets/terrain/dirt.png',
  terrainCobble: '/assets/terrain/cobble.png',
  terrainStoneWall: '/assets/terrain/stone_wall.png',
  stairsSW: '/assets/terrain/stairs_sw.png',
} as const;

export type SpriteKey = keyof typeof SPRITE_PATHS;
export type RawImageAtlas = Record<SpriteKey, HTMLImageElement>;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite asset: ${url}`));
    img.src = url;
  });
}

export async function loadAllSpriteImages(): Promise<RawImageAtlas> {
  const entries = await Promise.all(
    (Object.keys(SPRITE_PATHS) as SpriteKey[]).map(async (key) => {
      const img = await loadImage(SPRITE_PATHS[key]);
      return [key, img] as const;
    }),
  );
  return Object.fromEntries(entries) as RawImageAtlas;
}

export interface SpriteProcessOptions {
  /** Apply seasonal recoloring to green foliage pixels */
  seasonFoliage?: Season;
  /** Keep evergreens green in autumn; add subtle snow frost in winter */
  isEvergreen?: boolean;
  /** Add crisp pixel snow dusting on upper sunlit surfaces in winter */
  winterRoofSnow?: boolean;
  /** Optional grounded cast shadow ellipse underneath the sprite */
  shadow?: { rx: number; ry: number; offsetX?: number; offsetY?: number; alpha?: number };
}

/**
 * Converts a loaded 1x PNG into a crisp nearest-neighbor PixiJS Texture,
 * optionally adding a soft grounded cast shadow and seasonal foliage / winter snow transforms.
 */
export function buildSpriteTextureFromImage(
  img: HTMLImageElement,
  opts: SpriteProcessOptions = {},
): Texture {
  const padBottom = opts.shadow ? Math.ceil(opts.shadow.ry) + 4 : 0;
  const padRight = opts.shadow ? Math.max(0, Math.ceil((opts.shadow.offsetX ?? 0) + opts.shadow.rx - img.width / 2)) + 4 : 0;
  const w = img.width + padRight;
  const h = img.height + padBottom;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = false;

  // 1. Draw grounded cast shadow first (underneath sprite)
  if (opts.shadow) {
    const sx = Math.round(img.width / 2 + (opts.shadow.offsetX ?? 3));
    const sy = Math.round(img.height - 2 + (opts.shadow.offsetY ?? 0));
    const rx = opts.shadow.rx;
    const ry = opts.shadow.ry;
    ctx.fillStyle = '#1E2024';
    ctx.globalAlpha = opts.shadow.alpha ?? 0.3;
    for (let y = Math.floor(sy - ry); y <= Math.ceil(sy + ry); y++) {
      for (let x = Math.floor(sx - rx); x <= Math.ceil(sx + rx); x++) {
        const nx = (x - sx) / rx;
        const ny = (y - sy) / ry;
        if (nx * nx + ny * ny <= 1.0 && x >= 0 && y >= 0 && x < w && y < h) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // 2. Draw sprite into a temp buffer for clean pixel-level seasonal recoloring
  const tmp = document.createElement('canvas');
  tmp.width = img.width;
  tmp.height = img.height;
  const tctx = tmp.getContext('2d');
  if (!tctx) throw new Error('Canvas 2D context unavailable');
  tctx.imageSmoothingEnabled = false;
  tctx.drawImage(img, 0, 0);

  const season = opts.seasonFoliage;
  const needsPixelPass = (season && season !== 'summer') || opts.winterRoofSnow;

  if (needsPixelPass) {
    const imgData = tctx.getImageData(0, 0, tmp.width, tmp.height);
    const d = imgData.data;

    for (let y = 0; y < tmp.height; y++) {
      for (let x = 0; x < tmp.width; x++) {
        const idx = (y * tmp.width + x) * 4;
        const a = d[idx + 3];
        if (a < 128) continue;
        let r = d[idx];
        let g = d[idx + 1];
        let b = d[idx + 2];

        const isGreenish = g > r + 8 && g > b + 6 && g > 48;

        // Seasonal foliage transform (Spring vibrant, Autumn russet-gold, Winter frosted)
        if (season && season !== 'summer' && isGreenish) {
          if (season === 'spring') {
            r = Math.min(255, Math.round(r * 1.04));
            g = Math.min(255, Math.round(g * 1.12));
            b = Math.max(0, Math.round(b * 0.92));
          } else if (season === 'autumn') {
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (!opts.isEvergreen) {
              // Shift deciduous greens smoothly into rich autumn amber/russet/gold
              r = Math.min(255, Math.round(lum * 1.55 + 24));
              g = Math.min(255, Math.round(lum * 0.96 + 8));
              b = Math.max(0, Math.round(lum * 0.45));
            } else {
              // Harmonize evergreens into deeper warm-shaded autumn highland pine
              r = Math.min(255, Math.round(r * 0.96 + 10));
              g = Math.max(0, Math.round(g * 0.88));
              b = Math.max(0, Math.round(b * 0.84));
            }
          } else if (season === 'winter') {
            const topRatio = 1 - y / tmp.height;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (!opts.isEvergreen) {
              // Frosted pale blue-slate foliage with snow clusters on top
              const snowBias = topRatio > 0.42 && lum > 78 ? 0.68 : 0.3;
              r = Math.round(lum * 0.85 * (1 - snowBias) + 226 * snowBias);
              g = Math.round(lum * 0.94 * (1 - snowBias) + 236 * snowBias);
              b = Math.round(lum * 1.05 * (1 - snowBias) + 244 * snowBias);
            } else {
              // Cool frosted highland pine with crisp snow-dusted upper silhouette clusters
              const up3 = y > 3 ? ((y - 3) * tmp.width + x) * 4 : -1;
              const exposedTop = up3 < 0 || d[up3 + 3] < 128;
              if (exposedTop || (topRatio > 0.34 && lum > 68 && ((x * 5 + y * 9) % 5 < 3))) {
                r = Math.round(r * 0.24 + 224 * 0.76);
                g = Math.round(g * 0.24 + 236 * 0.76);
                b = Math.round(b * 0.24 + 244 * 0.76);
              } else {
                r = Math.round(r * 0.84 + 14);
                g = Math.round(g * 0.92 + 16);
                b = Math.min(255, Math.round(b * 1.18 + 22));
              }
            }
          }
        }

        // Winter snow caps on upper roofs, awnings, well eaves, and stone stairs
        if (opts.winterRoofSnow && y < tmp.height * 0.78) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          // Detect upward-facing silhouette rim (transparent pixel 1..4px directly above)
          let depthFromTop = 99;
          for (let dy = 1; dy <= 4; dy++) {
            const upY = y - dy;
            if (upY < 0 || d[(upY * tmp.width + x) * 4 + 3] < 128) {
              depthFromTop = dy;
              break;
            }
          }
          const isDarkOutline = lum < 36;
          const isRoofWarm = r > b + 12 && r > 62 && g > 34;
          const isStoneTop = Math.abs(r - b) < 26 && lum > 135;
          const driftNoise = (x * 7 + y * 11 + Math.floor(x / 3) * 13) % 7;

          if (!isDarkOutline) {
            if (depthFromTop <= 3 && (depthFromTop <= 2 || driftNoise < 5)) {
              // Crisp snow cap hugging roof ridges, eaves, awnings, and top ledges
              const mix = depthFromTop === 1 ? 0.86 : 0.74;
              r = Math.round(r * (1 - mix) + 230 * mix);
              g = Math.round(g * (1 - mix) + 240 * mix);
              b = Math.round(b * (1 - mix) + 246 * mix);
            } else if (y < tmp.height * 0.64 && (isRoofWarm || isStoneTop) && lum > 82) {
              // Layered snow patches resting across sunlit roof shingles and stone treads
              const patch = ((Math.floor(x / 2) * 3 + Math.floor(y / 2) * 5) % 6) < 4;
              if (patch) {
                const mix = lum > 125 ? 0.76 : 0.62;
                r = Math.round(r * (1 - mix) + 224 * mix);
                g = Math.round(g * (1 - mix) + 235 * mix);
                b = Math.round(b * (1 - mix) + 244 * mix);
              }
            }
          }
        }

        d[idx] = r;
        d[idx + 1] = g;
        d[idx + 2] = b;
      }
    }
    tctx.putImageData(imgData, 0, 0);
  }

  ctx.drawImage(tmp, 0, 0);

  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  return tex;
}
