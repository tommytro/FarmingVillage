import type { Texture } from 'pixi.js';
import {
  PALETTE,
  SEASON_GRASS_MAP,
  remapColor,
  type Season,
} from '../engine/palette';
import { PixelBuffer, hash2D } from '../engine/pixelCanvas';

export interface TileTextureSet {
  grass: Texture[];
  cobble: Texture[];
  dirt: Texture[];
  soil: Texture;
  water: Texture[];
  terraceGrass: Texture;
  terraceCobble: Texture;
  stairsSE: Texture;
  stairsSW: Texture;
}

function drawGrassDiamond(
  buf: PixelBuffer,
  cx: number,
  topY: number,
  season: Season,
  variant: number,
): void {
  const gMap = SEASON_GRASS_MAP[season];
  const base = remapColor(PALETTE.grassBase, gMap);
  const light = remapColor(PALETTE.grassLight, gMap);
  const mid = remapColor(PALETTE.grassMid, gMap);
  const dark = remapColor(PALETTE.grassDark, gMap);

  buf.isoDiamond(cx, topY, (lx, ly) => {
    const h = hash2D(lx, ly, variant * 31 + 7);
    if (h > 0.88) return light;
    if (h < 0.14) return mid;
    if (h < 0.04) return dark;
    return base;
  });

  // Subtle clustered grass blades (zero dark outlines on ground!)
  for (let i = 0; i < 4; i++) {
    const rx = Math.floor(hash2D(i, variant, 101) * 16) - 8;
    const ry = Math.floor(hash2D(i, variant, 202) * 8) + 4;
    if (Math.abs(rx) / 14 + Math.abs(ry - 8) / 7 <= 0.85) {
      buf.px(cx + rx, topY + ry, light);
      buf.px(cx + rx + 1, topY + ry + 1, mid);
    }
  }

  // Occasional seasonal tiny wildflower dots in Spring/Summer
  if ((season === 'spring' || season === 'summer') && variant === 2) {
    buf.px(cx - 3, topY + 7, PALETTE.ivory);
    buf.px(cx - 2, topY + 7, PALETTE.amberBase);
    if (season === 'spring') {
      buf.px(cx + 4, topY + 10, PALETTE.ivory);
      buf.px(cx + 5, topY + 9, PALETTE.brickLight);
    }
  }
}

function drawCobbleDiamond(
  buf: PixelBuffer,
  cx: number,
  topY: number,
  season: Season,
  variant: number,
): void {
  const gMap = SEASON_GRASS_MAP[season];
  const grassEdge = remapColor(PALETTE.grassMid, gMap);
  const isWinter = season === 'winter';

  buf.isoDiamond(cx, topY, (lx, ly, isEdge) => {
    // Isometric paving pattern
    const u = Math.floor((lx + ly * 2) / 7);
    const v = Math.floor((lx - ly * 2 + 40) / 7);
    const isCrack = (lx + ly * 2) % 7 === 0 || (lx - ly * 2 + 40) % 7 === 0;
    if (isCrack) {
      if (isWinter && hash2D(lx, ly, 9) > 0.55) return PALETTE.snowMid;
      return PALETTE.stoneLight;
    }
    if (isEdge && hash2D(lx, ly, variant + 3) > 0.72) {
      return isWinter ? PALETTE.snowLight : grassEdge;
    }
    const stoneHash = hash2D(u, v, variant * 17 + 5);
    if (stoneHash > 0.68) return PALETTE.plasterLight;
    if (stoneHash < 0.24) return PALETTE.stoneLight;
    return PALETTE.plasterBase;
  });
}

function drawDirtDiamond(
  buf: PixelBuffer,
  cx: number,
  topY: number,
  season: Season,
  variant: number,
): void {
  const isWinter = season === 'winter';
  buf.isoDiamond(cx, topY, (lx, ly) => {
    const h = hash2D(lx, ly, variant * 53 + 11);
    if (isWinter && h > 0.74) return PALETTE.snowMid;
    if (h > 0.76) return PALETTE.dirtLight;
    if (h < 0.14) return PALETTE.soilMid;
    return PALETTE.dirtBase;
  });
  // Small pebble cluster
  if (variant === 1) {
    buf.px(cx + 2, topY + 7, PALETTE.stoneLight);
    buf.px(cx + 3, topY + 7, PALETTE.stoneMid);
    buf.px(cx - 5, topY + 9, PALETTE.soilMid);
  }
}

function drawSoilDiamond(buf: PixelBuffer, cx: number, topY: number, season: Season): void {
  const isWinter = season === 'winter';
  buf.isoDiamond(cx, topY, (lx, ly, isEdge) => {
    if (isEdge) return PALETTE.soilDark;
    const furrow = (lx + ly * 2) % 5;
    if (furrow === 0) return PALETTE.soilDark;
    if (furrow === 1 && isWinter) return PALETTE.snowShadow;
    if (furrow === 2) return PALETTE.dirtBase;
    return PALETTE.soilMid;
  });
}

function drawWaterDiamond(buf: PixelBuffer, cx: number, topY: number, frame: number): void {
  buf.isoDiamond(cx, topY, (lx, ly, isEdge) => {
    if (isEdge) return PALETTE.waterDark;
    const wave = (lx + frame * 3 + (ly % 3) * 2) % 10;
    if ((ly === 5 || ly === 10) && wave >= 1 && wave <= 3) return PALETTE.waterLight;
    if ((lx + ly) % 7 === 0) return PALETTE.waterDark;
    return PALETTE.waterBase;
  });
}

/** Draws the 16px stone retaining-wall skirt beneath a raised terrace diamond (upper-left lit!) */
function drawStoneSkirt(buf: PixelBuffer, cx: number, topY: number): void {
  for (let dz = 1; dz <= 16; dz++) {
    // Left sunlit face (16px wide along 2:1 slope)
    for (let i = 0; i < 16; i++) {
      const px = cx - 16 + i;
      const py = topY + 8 + Math.floor(i / 2) + dz;
      const isMortarH = dz === 5 || dz === 11;
      const isMortarV = (i + (dz > 5 && dz <= 11 ? 4 : 0)) % 6 === 0;
      let col: string = PALETTE.plasterBase;
      if (dz === 16) col = PALETTE.stoneDark;
      else if (i === 0) col = PALETTE.stoneMid;
      else if (isMortarH || isMortarV) col = PALETTE.stoneLight;
      else if (dz <= 4 && i > 2) col = PALETTE.plasterLight;
      buf.px(px, py, col);
    }

    // Right shaded face (cool slate shadow)
    for (let i = 0; i < 16; i++) {
      const px = cx + i;
      const py = topY + 15 - Math.floor(i / 2) + dz;
      const isMortarH = dz === 5 || dz === 11;
      const isMortarV = (i + (dz > 5 && dz <= 11 ? 3 : 0)) % 6 === 0;
      let col: string = PALETTE.stoneMid;
      if (dz === 16 || i === 15) col = PALETTE.slateShadow;
      else if (isMortarH || isMortarV) col = PALETTE.stoneDark;
      else if (i === 0) col = PALETTE.stoneLight;
      buf.px(px, py, col);
    }
  }
}

/** Draws a crisp 4-step stone staircase rising 16px along the SE axis (descending toward +x/+y) */
function createStairsTexture(mirror: boolean): Texture {
  const buf = new PixelBuffer(32, 32);
  // 4 steps: each step rises 4px vertically and steps 4px along the isometric slope
  for (let step = 0; step < 4; step++) {
    const zTop = 16 - step * 4; // 16, 12, 8, 4
    const startU = step * 4;
    const endU = startU + 4;
    // Draw tread (top) and riser (front face) for this step
    for (let u = startU; u < endU; u++) {
      for (let v = 0; v < 16; v++) {
        // Map (u, v) in [0..15]x[0..15] into 2:1 diamond space
        const sx = 16 + (u - v);
        const syBase = Math.floor((u + v) * 0.5) + 16;
        const treadY = syBase - zTop;
        const treadCol = u === startU ? PALETTE.plasterLight : PALETTE.plasterBase;
        buf.px(sx, treadY, treadCol);
        // Riser face on front edge of step
        if (u === endU - 1) {
          for (let r = 1; r <= 4; r++) {
            buf.px(sx, treadY + r, r === 4 ? PALETTE.stoneDark : PALETTE.stoneMid);
          }
        }
        // Right exposed stone side wall
        if (v === 0) {
          for (let h = 1; h <= zTop; h++) {
            buf.px(sx, treadY + h, h === zTop ? PALETTE.slateShadow : PALETTE.stoneMid);
          }
        }
        // Left exposed sunlit side wall
        if (v === 15) {
          for (let h = 1; h <= zTop; h++) {
            buf.px(sx, treadY + h, h === zTop ? PALETTE.stoneDark : PALETTE.plasterBase);
          }
        }
      }
    }
  }
  return (mirror ? buf.mirrorX() : buf).toTexture();
}

export function buildTileTextures(season: Season): TileTextureSet {
  const grass: Texture[] = [];
  for (let v = 0; v < 4; v++) {
    const b = new PixelBuffer(32, 16);
    drawGrassDiamond(b, 16, 0, season, v);
    grass.push(b.toTexture());
  }

  const cobble: Texture[] = [];
  for (let v = 0; v < 2; v++) {
    const b = new PixelBuffer(32, 16);
    drawCobbleDiamond(b, 16, 0, season, v);
    cobble.push(b.toTexture());
  }

  const dirt: Texture[] = [];
  for (let v = 0; v < 2; v++) {
    const b = new PixelBuffer(32, 16);
    drawDirtDiamond(b, 16, 0, season, v);
    dirt.push(b.toTexture());
  }

  const soilBuf = new PixelBuffer(32, 16);
  drawSoilDiamond(soilBuf, 16, 0, season);

  const water: Texture[] = [];
  for (let f = 0; f < 2; f++) {
    const b = new PixelBuffer(32, 16);
    drawWaterDiamond(b, 16, 0, f);
    water.push(b.toTexture());
  }

  const terrGrass = new PixelBuffer(32, 32);
  drawGrassDiamond(terrGrass, 16, 0, season, 0);
  drawStoneSkirt(terrGrass, 16, 0);

  const terrCobble = new PixelBuffer(32, 32);
  drawCobbleDiamond(terrCobble, 16, 0, season, 0);
  drawStoneSkirt(terrCobble, 16, 0);

  return {
    grass,
    cobble,
    dirt,
    soil: soilBuf.toTexture(),
    water,
    terraceGrass: terrGrass.toTexture(),
    terraceCobble: terrCobble.toTexture(),
    stairsSE: createStairsTexture(false),
    stairsSW: createStairsTexture(true),
  };
}
