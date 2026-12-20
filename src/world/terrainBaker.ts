import { Texture } from 'pixi.js';
import type { RawImageAtlas } from '../art/spriteLoader';
import { ELEV_FULL, HALF_H, HALF_W, screenToTile, tileToScreen } from '../engine/iso';
import { PALETTE, type Season } from '../engine/palette';
import { hash2D } from '../engine/pixelCanvas';
import type { MapTile } from './worldMap';

interface PixelSource {
  w: number;
  h: number;
  data: Uint8ClampedArray;
}

export interface BakedTerrainResult {
  texture: Texture;
  originX: number;
  originY: number;
}

function readPixels(img: HTMLImageElement): PixelSource {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, img.width, img.height).data;
  return { w: img.width, h: img.height, data: d };
}

/** Smooth deterministic 2D value noise in [0, 1] for organic road-edge contours */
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
    valueNoise2D(x * 1.4, y * 1.4, seed) * 0.65 +
    valueNoise2D(x * 3.8, y * 3.8, seed + 41) * 0.35
  );
}

function sampleWrapped(src: PixelSource, x: number, y: number): [number, number, number] {
  const wx = ((Math.floor(x) % src.w) + src.w) % src.w;
  const wy = ((Math.floor(y) % src.h) + src.h) % src.h;
  const i = (wy * src.w + wx) * 4;
  return [src.data[i], src.data[i + 1], src.data[i + 2]];
}

function applyGrassSeason(r: number, g: number, b: number, season: Season): [number, number, number] {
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
    return [
      Math.min(255, Math.round(lum * 1.28 + 16)),
      Math.min(255, Math.round(lum * 0.98 + 4)),
      Math.max(0, Math.round(lum * 0.52)),
    ];
  }
  // Winter frosted meadow snowground
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  const t = 0.72;
  return [
    Math.round(lum * 0.85 * (1 - t) + 216 * t),
    Math.round(lum * 0.95 * (1 - t) + 228 * t),
    Math.round(lum * 1.05 * (1 - t) + 234 * t),
  ];
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Bakes the entire starter hamlet ground into ONE crisp 1x nearest-neighbor PixiJS Texture:
 * - Seamless hand-painted PNG Highland meadow grass (ZERO tile seams!)
 * - Organic wavy noise-blended sandy dirt & weathered rounded cobblestone roads
 * - Weathered PNG ashlar stone retaining walls sheared smoothly along 2:1 isometric slopes
 * - Sunken tilled garden beds & recessed stone-rimmed Highland pond
 */
export function bakeOrganicTerrain(
  atlas: RawImageAtlas,
  tiles: MapTile[][],
  mapW: number,
  mapH: number,
  season: Season,
): BakedTerrainResult {
  const grassSrc = readPixels(atlas.terrainGrass);
  const dirtSrc = readPixels(atlas.terrainDirt);
  const cobbleSrc = readPixels(atlas.terrainCobble);
  const wallSrc = readPixels(atlas.terrainStoneWall);

  // World-pixel bounds of the 20x20 isometric diamond + 24px elevation & 14px diorama skirt margin
  const minWorldX = -mapH * HALF_W - 24;
  const maxWorldX = mapW * HALF_W + 24;
  const minWorldY = -ELEV_FULL - 24;
  const maxWorldY = (mapW + mapH) * HALF_H + 36;

  const cw = Math.ceil(maxWorldX - minWorldX);
  const ch = Math.ceil(maxWorldY - minWorldY);

  const canvas = document.createElement('canvas');
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = false;

  const imgData = ctx.createImageData(cw, ch);
  const out = imgData.data;

  const soilDark = hexToRgb(PALETTE.soilDark);
  const soilMid = hexToRgb(PALETTE.soilMid);
  const dirtBaseRgb = hexToRgb(PALETTE.dirtBase);
  const waterDark = hexToRgb(PALETTE.waterDark);
  const waterBase = hexToRgb(PALETTE.waterBase);
  const waterLight = hexToRgb(PALETTE.waterLight);
  const stoneMid = hexToRgb(PALETTE.stoneMid);
  const plasterBase = hexToRgb(PALETTE.plasterBase);
  const inkRgb = hexToRgb(PALETTE.ink);

  const setOutPx = (px: number, py: number, r: number, g: number, b: number, a = 255) => {
    if (px < 0 || py < 0 || px >= cw || py >= ch) return;
    const idx = (py * cw + px) * 4;
    out[idx] = r;
    out[idx + 1] = g;
    out[idx + 2] = b;
    out[idx + 3] = a;
  };

  const sampleBilinearMask = (
    tx: number,
    ty: number,
    predicate: (t: MapTile) => boolean,
    clampRect?: { minX: number; maxX: number; minY: number; maxY: number },
  ): number => {
    const fx = tx - 0.5;
    const fy = ty - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const ux = fx - x0;
    const uy = fy - y0;

    const val = (ix: number, iy: number): number => {
      if (clampRect) {
        const cx = Math.max(clampRect.minX, Math.min(clampRect.maxX, ix));
        const cy = Math.max(clampRect.minY, Math.min(clampRect.maxY, iy));
        return predicate(tiles[cy][cx]) ? 1 : 0;
      }
      if (ix < 0 || iy < 0 || ix >= mapW || iy >= mapH) return 0;
      return predicate(tiles[iy][ix]) ? 1 : 0;
    };

    const a = val(x0, y0);
    const b = val(x0 + 1, y0);
    const c = val(x0, y0 + 1);
    const d = val(x0 + 1, y0 + 1);
    return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
  };

  const TERRACE_RECT = { minX: 2, maxX: 9, minY: 2, maxY: 7 };

  const paintGroundPixel = (
    px: number,
    py: number,
    wx: number,
    wy: number,
    tx: number,
    ty: number,
    targetElev: 0 | 1,
  ) => {
    const nBroad = fbm2D(tx, ty, 13) - 0.5; // -0.5 .. +0.5
    const nEdge = valueNoise2D(tx * 6.5, ty * 6.5, 97) - 0.5;
    const clamp = targetElev === 1 ? TERRACE_RECT : undefined;

    // Evaluate organic masks for this elevation plane (clamped inside terrace so ZERO grass creeps onto stair top/wall lip!)
    const inPlane = (t: MapTile) => t.elevation === targetElev;
    const isRoadTile = (t: MapTile) =>
      inPlane(t) && (t.kind === 'cobble' || t.kind === 'dirt' || (targetElev === 0 && t.kind === 'stairs_sw'));
    const isCobbleTile = (t: MapTile) =>
      inPlane(t) && (t.kind === 'cobble' || (targetElev === 0 && t.kind === 'stairs_sw'));

    const roadW = sampleBilinearMask(tx, ty, isRoadTile, clamp);
    const cobbleW = sampleBilinearMask(tx, ty, isCobbleTile, clamp);
    const soilW = sampleBilinearMask(tx, ty, (t) => inPlane(t) && t.kind === 'soil', clamp);

    // 1. Organic curved Highland pond basin with smooth elliptical stone shoreline (zero straight clipped edges!)
    if (targetElev === 0) {
      const pdx = (tx - 15.35) / 1.48;
      const pdy = (ty - 15.05) / 1.12;
      const pondDist = Math.hypot(pdx, pdy) + nBroad * 0.22 + nEdge * 0.06;
      if (pondDist < 1.07) {
        if (pondDist >= 0.91) {
          // Curved weathered stone shoreline rim with subtle dark ink contour
          if (pondDist > 1.03) {
            setOutPx(px, py, inkRgb[0], inkRgb[1], inkRgb[2]);
          } else {
            const stoneVar = valueNoise2D(tx * 7.5, ty * 7.5, 55);
            const rimShade = stoneVar > 0.52 ? plasterBase : stoneMid;
            if (season === 'winter') {
              setOutPx(
                px,
                py,
                Math.round(rimShade[0] * 0.55 + 220 * 0.45),
                Math.round(rimShade[1] * 0.55 + 232 * 0.45),
                Math.round(rimShade[2] * 0.55 + 240 * 0.45),
              );
            } else {
              setOutPx(px, py, rimShade[0], rimShade[1], rimShade[2]);
            }
          }
        } else if (season === 'winter') {
          // Crisp frozen winter ice pond with subtle diagonal crystalline sheen
          const sheen = Math.abs((wx + wy * 2) % 29) < 2;
          if (pondDist >= 0.78) {
            setOutPx(px, py, 146, 178, 196);
          } else if (sheen) {
            setOutPx(px, py, 224, 238, 246);
          } else {
            setOutPx(px, py, 184, 212, 226);
          }
        } else if (pondDist >= 0.77) {
          setOutPx(px, py, waterDark[0], waterDark[1], waterDark[2]);
        } else {
          const ripple = (px + Math.floor(py / 2) * 3) % 19 === 0 && py % 5 === 0;
          const col = ripple ? waterLight : waterBase;
          setOutPx(px, py, col[0], col[1], col[2]);
        }
        return;
      }
    }

    // 2. Tilled garden soil bed with isometric diagonal furrows parallel to the north fence!
    if (soilW + nBroad * 0.08 > 0.54) {
      const furrow = Math.floor(ty * 4) % 4;
      let col =
        soilW < 0.64
          ? soilDark
          : furrow === 0
            ? soilDark
            : furrow === 2
              ? dirtBaseRgb
              : soilMid;
      if (season === 'winter') {
        const frostMix = furrow === 2 ? 0.52 : 0.3;
        col = [
          Math.round(col[0] * (1 - frostMix) + 216 * frostMix),
          Math.round(col[1] * (1 - frostMix) + 228 * frostMix),
          Math.round(col[2] * (1 - frostMix) + 236 * frostMix),
        ];
      }
      setOutPx(px, py, col[0], col[1], col[2]);
      return;
    }

    // 3. Organic road (Cobblestone core -> Sandy Dirt verge -> Grass-creeping meadow edge!)
    const roadEdgeScore = roadW + nBroad * 0.32 + nEdge * 0.14;
    if (roadEdgeScore > 0.42) {
      const cobbleScore = cobbleW + nBroad * 0.36 + nEdge * 0.12;
      let r: number;
      let g: number;
      let b: number;
      if (cobbleScore > 0.48) {
        [r, g, b] = sampleWrapped(cobbleSrc, wx, wy);
      } else {
        [r, g, b] = sampleWrapped(dirtSrc, wx, wy);
      }

      if (season === 'winter') {
        // Harmonize winter cobble & dirt smoothly into frosted highland stone + snow-dusted mortar
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        const edgeSnow = Math.max(0, Math.min(1, (0.68 - roadEdgeScore) * 2.2));
        const frost = Math.min(0.86, 0.36 + edgeSnow * 0.48 + valueNoise2D(tx * 4.5, ty * 4.5, 313) * 0.26);
        r = Math.round((lum * 0.92) * (1 - frost) + 214 * frost);
        g = Math.round((lum * 0.97) * (1 - frost) + 226 * frost);
        b = Math.round((lum * 1.04) * (1 - frost) + 236 * frost);
      }
      setOutPx(px, py, r, g, b);
      return;
    }

    // 4. Seamless hand-painted Highland meadow grass!
    const [gr, gg, gb] = sampleWrapped(grassSrc, wx, wy);
    const [sr, sg, sb] = applyGrassSeason(gr, gg, gb, season);
    setOutPx(px, py, sr, sg, sb);
  };

  // PASS 1: Bake z = 0 ground plane continuously across the whole 20x20 clearing
  for (let py = 0; py < ch; py++) {
    const wy = py + minWorldY;
    for (let px = 0; px < cw; px++) {
      const wx = px + minWorldX;
      const tile = screenToTile(wx, wy, 0);
      if (tile.x < 0 || tile.y < 0 || tile.x >= mapW || tile.y >= mapH) continue;
      paintGroundPixel(px, py, wx, wy, tile.x, tile.y, 0);
    }
  }

  // PASS 1.5: Handcrafted 14px Isometric Diorama Island Skirt along front SW (ty=mapH) & SE (tx=mapW) edges
  const skirtH = 14;
  const drawSkirtColumn = (px: number, topPy: number, u: number, shaded: boolean, isCorner: boolean) => {
    const shadeMul = shaded ? 0.72 : 1.0;
    for (let dz = 0; dz <= skirtH; dz++) {
      const py = topPy + dz;
      if (dz === skirtH || isCorner) {
        setOutPx(px, py, inkRgb[0], inkRgb[1], inkRgb[2]);
      } else if (dz <= 1) {
        // Turf / snow overhang lip
        const lipR = season === 'winter' ? 216 : season === 'autumn' ? 168 : 98;
        const lipG = season === 'winter' ? 228 : season === 'autumn' ? 132 : 138;
        const lipB = season === 'winter' ? 236 : season === 'autumn' ? 68 : 74;
        setOutPx(px, py, Math.round(lipR * shadeMul), Math.round(lipG * shadeMul), Math.round(lipB * shadeMul));
      } else if (dz <= 5) {
        // Warm Highland earth strata
        const earthCol = (u + dz * 3) % 7 < 3 ? soilDark : soilMid;
        setOutPx(
          px,
          py,
          Math.round(earthCol[0] * shadeMul),
          Math.round(earthCol[1] * shadeMul),
          Math.round(earthCol[2] * shadeMul),
        );
      } else {
        // Weathered slate bedrock strata
        const [wr, wg, wb] = sampleWrapped(wallSrc, u * 1.1, dz * 1.5);
        setOutPx(
          px,
          py,
          Math.round(wr * 0.62 * shadeMul),
          Math.round(wg * 0.66 * shadeMul),
          Math.round(wb * 0.72 * shadeMul),
        );
      }
    }
  };

  for (let u = 0; u <= mapW * 24; u++) {
    const tx = u / 24;
    const pos = tileToScreen(tx, mapH, 0);
    drawSkirtColumn(Math.round(pos.x - minWorldX), Math.round(pos.y - minWorldY), u, false, u === 0 || u === mapW * 24);
  }
  for (let v = 0; v <= mapH * 24; v++) {
    const ty = v / 24;
    const pos = tileToScreen(mapW, ty, 0);
    drawSkirtColumn(Math.round(pos.x - minWorldX), Math.round(pos.y - minWorldY), v + 50, true, v === 0 || v === mapH * 24);
  }

  // PASS 2: Draw weathered PNG ashlar stone retaining walls along exposed edges of z = 1 terrace!
  // Terrace spans x in [2..9], y in [2..7] (so SW cliff face is along ty = 8, SE cliff face is along tx = 10)
  // Soft ground cast shadow right in front of the SE & SW retaining walls
  for (let py = 0; py < ch; py++) {
    const wy = py + minWorldY;
    for (let px = 0; px < cw; px++) {
      const wx = px + minWorldX;
      const t0 = screenToTile(wx, wy, 0);
      const inShadowSE = t0.x >= 9.95 && t0.x <= 10.42 && t0.y >= 2.1 && t0.y <= 8.2;
      const inShadowSW =
        t0.y >= 7.95 &&
        t0.y <= 8.22 &&
        t0.x >= 2.0 &&
        t0.x <= 10.1 &&
        !(t0.x >= 6.25 && t0.x <= 7.75);
      if (inShadowSE || inShadowSW) {
        const idx = (py * cw + px) * 4;
        if (out[idx + 3] > 0) {
          out[idx] = Math.round(out[idx] * 0.72);
          out[idx + 1] = Math.round(out[idx + 1] * 0.74);
          out[idx + 2] = Math.round(out[idx + 2] * 0.78);
        }
      }
    }
  }

  // Draw SW sunlit retaining wall face along ty = 8.0 (x from 2.0 to 10.0, snug opening 6.34..7.66 behind stairs_sw cheeks!)
  const wallH = ELEV_FULL; // 24px
  for (let u = 0; u <= 8 * 24; u++) {
    const tx = 2.0 + u / 24;
    if (tx > 6.34 && tx < 7.66) continue;
    const isWallCorner = u === 0 || u === 8 * 24 || Math.abs(tx - 6.34) < 0.05 || Math.abs(tx - 7.66) < 0.05;
    const topPos = tileToScreen(tx, 8.0, 1);
    const px = Math.round(topPos.x - minWorldX);
    const topPy = Math.round(topPos.y - minWorldY);
    for (let dz = 0; dz <= wallH; dz++) {
      const py = topPy + dz;
      if (dz === wallH || isWallCorner) {
        setOutPx(px, py, inkRgb[0], inkRgb[1], inkRgb[2]);
      } else {
        const [wr, wg, wb] = sampleWrapped(wallSrc, u * 1.1, dz * 1.6);
        setOutPx(px, py, wr, wg, wb);
      }
    }
  }

  // Draw SE shaded retaining wall face along tx = 10.0 (y from 2.0 to 8.0)
  for (let v = 0; v <= 6 * 24; v++) {
    const ty = 2.0 + v / 24;
    const isWallCorner = v === 0 || v === 6 * 24;
    const topPos = tileToScreen(10.0, ty, 1);
    const px = Math.round(topPos.x - minWorldX);
    const topPy = Math.round(topPos.y - minWorldY);
    for (let dz = 0; dz <= wallH; dz++) {
      const py = topPy + dz;
      if (dz === wallH || isWallCorner) {
        setOutPx(px, py, inkRgb[0], inkRgb[1], inkRgb[2]);
      } else {
        const [wr, wg, wb] = sampleWrapped(wallSrc, v * 1.1 + 40, dz * 1.6);
        setOutPx(
          px,
          py,
          Math.round(wr * 0.72),
          Math.round(wg * 0.75),
          Math.round(wb * 0.8),
        );
      }
    }
  }

  // PASS 3: Paint seamless z = 1 terrace top surface cleanly over the retaining walls!
  // Inside the stair landing opening (t1.x in 6.32..7.68), extend cobbles to t1.y < 8.32
  // so they tuck seamlessly underneath the back lip of stairs_sw.png's top tread (ZERO z=0 grass gap!)
  for (let py = 0; py < ch; py++) {
    const wy = py + minWorldY;
    for (let px = 0; px < cw; px++) {
      const wx = px + minWorldX;
      const t1 = screenToTile(wx, wy, 1);
      const inStairOpening = t1.x >= 6.32 && t1.x <= 7.68;
      const maxY = inStairOpening ? 8.32 : 8.0;
      if (t1.x < 2.0 || t1.y < 2.0 || t1.x >= 10.0 || t1.y >= maxY) continue;
      paintGroundPixel(px, py, wx, wy, t1.x, t1.y, 1);
    }
  }

  // PASS 3.5: Crisp 1px sunlit stone coping bevel along the exposed top rim of SW & SE retaining walls
  for (let u = 1; u < 8 * 24; u++) {
    const tx = 2.0 + u / 24;
    if (tx >= 6.32 && tx <= 7.68) continue; // open stair landing flows directly onto terrace cobbles!
    const topPos = tileToScreen(tx, 8.0, 1);
    const px = Math.round(topPos.x - minWorldX);
    const py = Math.round(topPos.y - minWorldY);
    if (season === 'winter') {
      setOutPx(px, py, 224, 236, 244);
    } else {
      const [wr, wg, wb] = sampleWrapped(wallSrc, u * 1.2, 2);
      setOutPx(px, py, Math.min(255, wr + 22), Math.min(255, wg + 22), Math.min(255, wb + 18));
    }
  }
  for (let v = 1; v < 6 * 24; v++) {
    const ty = 2.0 + v / 24;
    const topPos = tileToScreen(10.0, ty, 1);
    const px = Math.round(topPos.x - minWorldX);
    const py = Math.round(topPos.y - minWorldY);
    if (season === 'winter') {
      setOutPx(px, py, 204, 218, 230);
    } else {
      const [wr, wg, wb] = sampleWrapped(wallSrc, v * 1.2 + 40, 2);
      setOutPx(px, py, Math.round(wr * 0.9), Math.round(wg * 0.92), Math.round(wb * 0.95));
    }
  }

  ctx.putImageData(imgData, 0, 0);

  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  return {
    texture: tex,
    originX: Math.round(minWorldX),
    originY: Math.round(minWorldY),
  };
}
