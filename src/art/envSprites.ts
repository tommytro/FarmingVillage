import type { Texture } from 'pixi.js';
import {
  PALETTE,
  SEASON_DECIDUOUS_MAP,
  remapColor,
  type Season,
} from '../engine/palette';
import { PixelBuffer } from '../engine/pixelCanvas';

export interface EnvTextureSet {
  cottageTier1: Texture;
  cottageTier1Glow: Texture;
  workshopTier0: Texture;
  workshopTier0Glow: Texture;
  oakTree: Texture;
  cypressTree: Texture;
  bush: Texture;
  well: Texture;
  lanternPost: Texture;
  lanternGlow: Texture;
  barrel: Texture;
  crate: Texture;
  clayPot: Texture;
  firewood: Texture;
  fenceNE: Texture;
  fenceNW: Texture;
  cropSprout: Texture;
  cropCabbage: Texture;
}

/**
 * Tier 1 Repaired Highland Cottage (4x3 tiles footprint, 124x102 px)
 * Matches Clear-Sky Highland 40: sunlit cream plaster, weathered stone corners,
 * rustic brick terracotta tiled roof, stone chimney, climbing ivy, winter snow option.
 */
function buildCottageTier1(season: Season): { base: Texture; glow: Texture } {
  const W = 124;
  const H = 102;
  const buf = new PixelBuffer(W, H);
  const glow = new PixelBuffer(W, H);
  const isWinter = season === 'winter';
  const leafMap = SEASON_DECIDUOUS_MAP[season];

  // Ground cast shadow toward bottom-right
  buf.ellipse(72, 84, 48, 16, PALETTE.ink, 0.28);

  // Anchor corner (front bottom-center of 4x3 box) at (60, 94)
  // Left wall (facing SW, LIT): length 48px along 2:1 up-left, height 28px
  // Right wall (facing SE, SHADED): length 40px along 2:1 up-right, height 28px
  const cx = 60;
  const cyBase = 92;
  const wallH = 28;
  const leftLen = 48;
  const rightLen = 40;

  // Left lit plaster wall (with stone base plinth & corner quoins)
  for (let i = 0; i < leftLen; i++) {
    const x = cx - i;
    const yBot = cyBase - Math.floor(i / 2);
    for (let h = 0; h < wallH; h++) {
      const y = yBot - h;
      let col: string = PALETTE.plasterLight;
      if (h === 0 || i === leftLen - 1) col = PALETTE.ink;
      else if (h <= 4) col = (i % 6 === 0) ? PALETTE.stoneLight : PALETTE.plasterBase;
      else if (i <= 4 && h % 5 < 3) col = PALETTE.plasterBase;
      else if (i >= leftLen - 5 && h % 5 < 3) col = PALETTE.stoneLight;
      else if ((i + h) % 13 === 0) col = PALETTE.plasterBase;
      buf.px(x, y, col);
    }
  }

  // Right shaded plaster wall (with heavy timber door & warm window)
  for (let i = 0; i < rightLen; i++) {
    const x = cx + i;
    const yBot = cyBase - Math.floor(i / 2);
    for (let h = 0; h < wallH; h++) {
      const y = yBot - h;
      let col: string = PALETTE.plasterBase;
      if (h === 0 || i === rightLen - 1) col = PALETTE.ink;
      else if (i === 0) col = PALETTE.stoneLight;
      else if (h <= 4) col = (i % 5 === 0) ? PALETTE.stoneDark : PALETTE.stoneMid;
      else if (i >= rightLen - 4 && h % 5 < 3) col = PALETTE.stoneLight;
      else if (h >= wallH - 3) col = PALETTE.stoneLight; // eave shadow
      buf.px(x, y, col);
    }
  }

  // Door on right wall (centered around i = 14..24)
  for (let i = 13; i <= 24; i++) {
    const x = cx + i;
    const yBot = cyBase - Math.floor(i / 2);
    for (let h = 1; h <= 18; h++) {
      const y = yBot - h;
      const isFrame = i === 13 || i === 24 || h === 18;
      if (isFrame) {
        buf.px(x, y, PALETTE.woodDark);
      } else {
        const plank = i % 3 === 0 ? PALETTE.woodMid : PALETTE.woodBase;
        buf.px(x, y, plank);
      }
    }
    // Stone threshold step
    buf.px(x, yBot + 1, PALETTE.plasterBase);
    buf.px(x, yBot + 2, PALETTE.stoneMid);
  }
  // Door iron handle & warm bottom crack
  buf.px(cx + 22, cyBase - 18, PALETTE.ink);
  glow.rect(cx + 15, cyBase - 9, 8, 2, PALETTE.amberBase, 0.7);

  // Shuttered window on left sunlit wall (i = 16..28)
  for (let i = 16; i <= 28; i++) {
    const x = cx - i;
    const yBot = cyBase - Math.floor(i / 2);
    for (let h = 11; h <= 20; h++) {
      const y = yBot - h;
      if (i === 16 || i === 28 || h === 11 || h === 20) {
        buf.px(x, y, PALETTE.woodDark);
      } else if (i === 17 || i === 18 || i === 26 || i === 27) {
        buf.px(x, y, PALETTE.woodMid); // shutters
      } else {
        const isMullion = i === 22 || h === 15;
        buf.px(x, y, isMullion ? PALETTE.woodDark : PALETTE.slateShadow);
        if (!isMullion) {
          glow.px(x, y, PALETTE.amberBase);
        }
      }
    }
  }
  // Soft warm window halo in emissive buffer
  glow.ellipse(cx - 22, cyBase - 26, 12, 9, PALETTE.amberBase, 0.25);

  // Right gable triangle above right wall
  const roofPeakH = 26;
  for (let i = 0; i < rightLen; i++) {
    const x = cx + i;
    const yEave = cyBase - wallH - Math.floor(i / 2);
    const distFromMid = Math.abs(i - rightLen / 2);
    const gableH = Math.max(0, Math.round(roofPeakH * (1 - distFromMid / (rightLen / 2))));
    for (let h = 0; h < gableH; h++) {
      const y = yEave - h;
      const isBeam = h === 0 || Math.abs(i - rightLen / 2) < 1.5;
      buf.px(x, y, isBeam ? PALETTE.woodMid : PALETTE.plasterBase);
    }
    // Small attic gable window
    if (i >= 18 && i <= 22) {
      for (let h = 8; h <= 13; h++) {
        const y = yEave - h;
        const frame = i === 18 || i === 22 || h === 8 || h === 13;
        buf.px(x, y, frame ? PALETTE.woodDark : PALETTE.slateShadow);
        if (!frame) glow.px(x, y, PALETTE.amberBase);
      }
    }
  }

  // Pitched Rustic Brick Terracotta Roof (sweeping up from left eave to ridge, plus back slope)
  const ridgeSteps = 26;
  for (let r = 0; r <= ridgeSteps; r++) {
    for (let i = -2; i <= leftLen + 2; i++) {
      // Front-left sunlit roof slope rising up-right
      const x = cx - i + Math.round(r * 0.78);
      const y = cyBase - wallH - Math.floor(i / 2) - Math.round(r * 0.96);
      const isBorder = r === 0 || r === ridgeSteps || i === -2 || i === leftLen + 2;
      const isTileRow = r % 4 === 0;
      const isTileCol = (i + (Math.floor(r / 4) % 2) * 3) % 6 === 0;
      let col: string = PALETTE.brickBase;
      if (isBorder) col = PALETTE.ink;
      else if (isWinter && r > 3 && ((i + r) % 7 !== 0)) {
        col = r > ridgeSteps - 7 ? PALETTE.snowLight : PALETTE.snowMid;
      } else if (isTileRow) col = PALETTE.brickDark;
      else if (isTileCol) col = PALETTE.brickMid;
      else if (r > ridgeSteps - 6) col = PALETTE.brickLight;
      else if (r < 4) col = PALETTE.brickMid;
      buf.px(x, y, col);
      // Fill 1px below to prevent diagonal gaps
      if (!isBorder) buf.px(x, y + 1, col);
    }
  }

  // Right gable roof overhang trim
  for (let r = 0; r <= ridgeSteps; r++) {
    const xFront = cx + Math.round(r * 0.78);
    const yFront = cyBase - wallH - Math.round(r * 0.96);
    buf.px(xFront, yFront, PALETTE.ink);
    buf.px(xFront + 1, yFront, PALETTE.brickDark);
    const xBack = cx + rightLen + 1 - Math.round(r * 0.78);
    const yBack = cyBase - wallH - Math.floor(rightLen / 2) - Math.round(r * 0.96);
    buf.px(xBack, yBack, PALETTE.ink);
    buf.px(xBack - 1, yBack, PALETTE.brickDark);
  }

  // Stone Chimney on roof ridge
  const chX = cx - 10;
  const chY = cyBase - wallH - ridgeSteps - 10;
  buf.rect(chX, chY, 10, 14, PALETTE.plasterBase);
  buf.rect(chX + 5, chY, 5, 14, PALETTE.stoneMid);
  buf.rect(chX - 1, chY - 2, 12, 3, isWinter ? PALETTE.snowLight : PALETTE.plasterLight);
  // Chimney ink outline
  for (let y = chY - 2; y <= chY + 13; y++) {
    buf.px(chX - 1, y, PALETTE.ink);
    buf.px(chX + 10, y, PALETTE.ink);
  }
  buf.rect(chX - 1, chY - 3, 12, 1, PALETTE.ink);

  // Climbing green ivy along left sunlit corner (season-reactive!)
  const ivyDark = remapColor(PALETTE.pineMid, leafMap);
  const ivyMid = remapColor(PALETTE.leafMid, leafMap);
  const ivyLit = remapColor(PALETTE.leafLight, leafMap);
  for (let k = 0; k < 14; k++) {
    const ix = cx - leftLen + 3 + (k % 4) + Math.floor(k / 3);
    const iy = cyBase - Math.floor(leftLen / 2) - 2 - k * 1.6;
    buf.px(ix, iy, ivyDark);
    buf.px(ix + 1, iy, ivyMid);
    buf.px(ix, iy - 1, ivyLit);
  }

  return { base: buf.toTexture(), glow: glow.toTexture() };
}

/**
 * Tier 0 Run-Down Timber Workshop (3x3 footprint, 112x92 px)
 * Features weathered cedar shingle roof with missing plank holes showing rafters,
 * striped cloth awning over an outdoor workbench, and lumber side-stack.
 */
function buildWorkshopTier0(season: Season): { base: Texture; glow: Texture } {
  const W = 112;
  const H = 94;
  const buf = new PixelBuffer(W, H);
  const glow = new PixelBuffer(W, H);
  const isWinter = season === 'winter';

  buf.ellipse(58, 78, 42, 14, PALETTE.ink, 0.28);

  const cx = 56;
  const cyBase = 86;
  const wallH = 24;
  const leftLen = 38;
  const rightLen = 36;

  // Left lit timber-and-plaster wall
  for (let i = 0; i < leftLen; i++) {
    const x = cx - i;
    const yBot = cyBase - Math.floor(i / 2);
    for (let h = 0; h < wallH; h++) {
      const y = yBot - h;
      const isPost = i <= 2 || i >= leftLen - 3 || i === 18 || h === 0 || h >= wallH - 2;
      let col: string = PALETTE.plasterBase;
      if (h === 0 || i === leftLen - 1) col = PALETTE.ink;
      else if (isPost) col = PALETTE.woodMid;
      else if (h < 5) col = PALETTE.stoneMid;
      buf.px(x, y, col);
    }
  }

  // Right shaded wall with wooden workshop door
  for (let i = 0; i < rightLen; i++) {
    const x = cx + i;
    const yBot = cyBase - Math.floor(i / 2);
    for (let h = 0; h < wallH; h++) {
      const y = yBot - h;
      const isPost = i <= 1 || i >= rightLen - 2 || h === 0 || h >= wallH - 2;
      let col: string = PALETTE.stoneLight;
      if (h === 0 || i === rightLen - 1) col = PALETTE.ink;
      else if (isPost) col = PALETTE.woodDark;
      else if (i >= 10 && i <= 20 && h <= 16) {
        col = i % 3 === 0 ? PALETTE.woodDark : PALETTE.woodMid;
      }
      buf.px(x, y, col);
    }
  }

  // Right gable
  const roofPeakH = 22;
  for (let i = 0; i < rightLen; i++) {
    const x = cx + i;
    const yEave = cyBase - wallH - Math.floor(i / 2);
    const dist = Math.abs(i - rightLen / 2);
    const gableH = Math.max(0, Math.round(roofPeakH * (1 - dist / (rightLen / 2))));
    for (let h = 0; h < gableH; h++) {
      const y = yEave - h;
      buf.px(x, y, i % 4 === 0 ? PALETTE.woodDark : PALETTE.woodMid);
    }
  }

  // Weathered Cedar Shingle Roof with TWO run-down holes showing dark interior + exposed rafters!
  const ridgeSteps = 22;
  for (let r = 0; r <= ridgeSteps; r++) {
    for (let i = -2; i <= leftLen + 2; i++) {
      const x = cx - i + Math.round(r * 0.78);
      const y = cyBase - wallH - Math.floor(i / 2) - Math.round(r * 0.94);
      const isBorder = r === 0 || r === ridgeSteps || i === -2 || i === leftLen + 2;

      const inHole1 = r >= 7 && r <= 14 && i >= 8 && i <= 15;
      const inHole2 = r >= 11 && r <= 17 && i >= 22 && i <= 28;

      let col: string = PALETTE.woodBase;
      if (isBorder) {
        col = PALETTE.ink;
      } else if (inHole1 || inHole2) {
        // Exposed rafters inside broken roof hole
        col = i % 3 === 0 ? PALETTE.woodLight : PALETTE.ink;
      } else if (isWinter && r > 4 && (i + r) % 6 !== 0) {
        col = r > ridgeSteps - 6 ? PALETTE.snowLight : PALETTE.snowMid;
      } else if (r % 4 === 0) {
        col = PALETTE.woodDark;
      } else if ((i + Math.floor(r / 4) * 3) % 5 === 0) {
        col = PALETTE.woodMid;
      } else if (r > ridgeSteps - 5) {
        col = PALETTE.woodLight;
      }
      buf.px(x, y, col);
      if (!isBorder) buf.px(x, y + 1, col);
    }
  }

  // Striped cloth awning projecting off the sunlit left wall (like E-Expanded workshop!)
  for (let d = 0; d < 12; d++) {
    for (let i = 6; i <= 26; i++) {
      const x = cx - i - Math.round(d * 0.8);
      const y = cyBase - 16 - Math.floor(i / 2) + Math.round(d * 0.45);
      const stripe = Math.floor(i / 3) % 2 === 0;
      const col =
        d === 11
          ? PALETTE.ink
          : stripe
            ? PALETTE.plasterLight
            : PALETTE.brickLight;
      buf.px(x, y, col);
    }
  }
  // Wooden awning support poles
  buf.rect(cx - 15, cyBase - 14, 2, 13, PALETTE.woodDark);
  buf.rect(cx - 35, cyBase - 24, 2, 13, PALETTE.woodDark);

  // Small hanging lantern glow under awning
  buf.rect(cx - 21, cyBase - 18, 3, 4, PALETTE.amberBase);
  glow.rect(cx - 21, cyBase - 18, 3, 4, PALETTE.ivory);
  glow.ellipse(cx - 20, cyBase - 16, 11, 8, PALETTE.amberBase, 0.35);

  return { base: buf.toTexture(), glow: glow.toTexture() };
}

/**
 * Highland Broadleaf Oak Tree (64x76 px, trunk base at (32, 68))
 * Cluster-shaded leaf clouds, upper-left sunlit crown, season-swappable!
 */
function buildOakTree(season: Season): Texture {
  const buf = new PixelBuffer(64, 76);
  const map = SEASON_DECIDUOUS_MAP[season];
  const dark = remapColor(PALETTE.pineDark, map);
  const midShadow = remapColor(PALETTE.pineMid, map);
  const mid = remapColor(PALETTE.leafMid, map);
  const lit = remapColor(PALETTE.leafLight, map);
  const isWinter = season === 'winter';

  // Cast shadow bottom-right
  buf.ellipse(37, 68, 18, 7, PALETTE.ink, 0.32);

  // Trunk & flared roots
  for (let y = 44; y <= 68; y++) {
    const flare = y > 62 ? Math.floor((y - 62) * 0.8) : 0;
    const halfW = 4 + flare;
    for (let dx = -halfW; dx <= halfW; dx++) {
      let col: string = PALETTE.woodBase;
      if (Math.abs(dx) === halfW) col = PALETTE.ink;
      else if (dx < -1) col = PALETTE.woodLight;
      else if (dx > 1) col = PALETTE.woodDark;
      else if (dx === 1) col = PALETTE.woodMid;
      buf.px(32 + dx, y, col);
    }
  }
  // Trunk bottom root contour
  buf.line(24, 68, 40, 68, PALETTE.ink);

  // Clustered leaf lobes (back-to-front, upper-left sunlit!)
  const lobes = [
    { cx: 32, cy: 36, rx: 22, ry: 17 },
    { cx: 20, cy: 31, rx: 14, ry: 12 },
    { cx: 44, cy: 33, rx: 14, ry: 12 },
    { cx: 27, cy: 20, rx: 15, ry: 13 },
    { cx: 38, cy: 22, rx: 13, ry: 11 },
    { cx: 31, cy: 30, rx: 15, ry: 12 },
  ];

  // Silhouette dark pass first
  for (const l of lobes) {
    buf.ellipse(l.cx, l.cy, l.rx + 1, l.ry + 1, PALETTE.ink);
  }
  // Deep canopy base
  for (const l of lobes) {
    buf.ellipse(l.cx, l.cy, l.rx, l.ry, dark);
  }
  // Mid-shadow foliage clusters
  for (const l of lobes) {
    buf.ellipse(l.cx - 1, l.cy - 2, l.rx - 2, l.ry - 2, midShadow);
  }
  // Mid leaf clusters
  for (const l of lobes) {
    buf.ellipse(l.cx - 2, l.cy - 4, l.rx - 4, l.ry - 4, mid);
  }
  // Sunlit upper-left crown highlights
  buf.ellipse(24, 17, 10, 7, lit);
  buf.ellipse(17, 27, 8, 5, lit);
  buf.ellipse(34, 19, 8, 5, lit);
  buf.ellipse(29, 27, 9, 5, lit);
  if (isWinter) {
    buf.ellipse(24, 15, 8, 4, PALETTE.snowLight);
    buf.ellipse(34, 17, 6, 3, PALETTE.snowLight);
  }

  return buf.toTexture();
}

/**
 * Slender Highland Cypress (24x56 px, trunk base at (12, 50))
 * Evergreen year-round (snow-dusted crown in Winter).
 */
function buildCypressTree(season: Season): Texture {
  const buf = new PixelBuffer(24, 56);
  const isWinter = season === 'winter';

  buf.ellipse(15, 50, 7, 3, PALETTE.ink, 0.3);
  buf.rect(10, 44, 4, 7, PALETTE.woodMid);
  buf.rect(9, 45, 1, 6, PALETTE.ink);
  buf.rect(14, 45, 1, 6, PALETTE.ink);

  for (let h = 0; h < 42; h++) {
    const t = h / 42;
    const w = Math.max(1, Math.round(Math.sin(Math.pow(t, 0.72) * Math.PI) * 8));
    const y = 45 - h;
    for (let dx = -w; dx <= w; dx++) {
      let col: string = PALETTE.pineMid;
      if (Math.abs(dx) === w || h === 41) col = PALETTE.ink;
      else if (isWinter && h > 26 && dx < 2 && (h + dx) % 3 !== 0) col = PALETTE.snowLight;
      else if (dx <= -Math.floor(w * 0.45)) col = PALETTE.leafLight;
      else if (dx <= 0) col = PALETTE.leafMid;
      else if (dx >= Math.floor(w * 0.45)) col = PALETTE.pineDark;
      buf.px(12 + dx, y, col);
    }
  }
  return buf.toTexture();
}

function buildBush(season: Season): Texture {
  const buf = new PixelBuffer(24, 18);
  const map = SEASON_DECIDUOUS_MAP[season];
  buf.ellipse(13, 14, 9, 4, PALETTE.ink, 0.26);
  buf.ellipse(11, 10, 9, 6, PALETTE.ink);
  buf.ellipse(11, 10, 8, 5, remapColor(PALETTE.pineDark, map));
  buf.ellipse(10, 9, 7, 4, remapColor(PALETTE.leafMid, map));
  buf.ellipse(8, 7, 5, 3, remapColor(PALETTE.leafLight, map));
  if (season === 'spring') {
    buf.px(7, 7, PALETTE.ivory);
    buf.px(13, 9, PALETTE.amberBase);
  }
  return buf.toTexture();
}

/** Stone Village Well with teal water and timber roof crank (32x40 px, anchor (16, 34)) */
function buildWell(season: Season): Texture {
  const buf = new PixelBuffer(32, 40);
  const isWinter = season === 'winter';
  buf.ellipse(18, 34, 12, 5, PALETTE.ink, 0.3);

  // Stone base cylinder
  for (let y = 22; y <= 34; y++) {
    for (let dx = -10; dx <= 10; dx++) {
      if (y === 34 && Math.abs(dx) > 8) continue;
      let col: string = PALETTE.plasterBase;
      if (Math.abs(dx) === 10 || y === 34) col = PALETTE.ink;
      else if (dx > 2) col = PALETTE.stoneMid;
      else if (dx < -4) col = PALETTE.plasterLight;
      if (y % 4 === 0 && Math.abs(dx) < 10) col = PALETTE.stoneLight;
      buf.px(16 + dx, y, col);
    }
  }

  // Rim & teal water surface
  buf.ellipse(16, 22, 10, 5, PALETTE.ink);
  buf.ellipse(16, 22, 9, 4, PALETTE.plasterLight);
  buf.ellipse(16, 22, 6, 2.6, PALETTE.waterDark);
  buf.ellipse(15, 22, 5, 2, PALETTE.waterBase);
  buf.px(13, 21, PALETTE.waterLight);
  buf.px(14, 21, PALETTE.waterLight);

  // Timber posts + crossbar
  buf.rect(8, 9, 2, 13, PALETTE.woodDark);
  buf.rect(9, 9, 1, 13, PALETTE.woodBase);
  buf.rect(22, 9, 2, 13, PALETTE.woodDark);
  buf.rect(8, 12, 16, 2, PALETTE.woodMid);
  // Hanging rope
  buf.rect(16, 13, 1, 7, PALETTE.dirtBase);

  // Tiny pitched timber roof cap
  for (let h = 0; h < 7; h++) {
    const half = 11 - h;
    for (let dx = -half; dx <= half; dx++) {
      let col: string = dx < 0 ? PALETTE.woodBase : PALETTE.woodMid;
      if (Math.abs(dx) === half || h === 0 || h === 6) col = PALETTE.ink;
      else if (isWinter && h > 2) col = PALETTE.snowLight;
      buf.px(16 + dx, 10 - h, col);
    }
  }
  return buf.toTexture();
}

function buildLanternPost(): { base: Texture; glow: Texture } {
  const buf = new PixelBuffer(20, 38);
  const glow = new PixelBuffer(20, 38);

  buf.ellipse(11, 34, 5, 2, PALETTE.ink, 0.3);
  // Stone plinth + wooden pole
  buf.rect(8, 30, 5, 5, PALETTE.stoneMid);
  buf.rect(8, 30, 2, 4, PALETTE.plasterBase);
  buf.rect(9, 10, 3, 20, PALETTE.woodMid);
  buf.rect(9, 10, 1, 20, PALETTE.woodLight);
  buf.rect(8, 10, 1, 25, PALETTE.ink);
  buf.rect(12, 10, 1, 25, PALETTE.ink);
  // Arm & lantern housing
  buf.rect(10, 9, 7, 2, PALETTE.woodDark);
  buf.rect(14, 11, 4, 6, PALETTE.ink);
  buf.rect(15, 12, 2, 4, PALETTE.amberBase);
  buf.px(15, 13, PALETTE.ivory);

  // Warm dusk/night emissive glow halo
  glow.ellipse(16, 14, 9, 9, PALETTE.amberBase, 0.32);
  glow.ellipse(16, 14, 5, 5, PALETTE.amberBase, 0.55);
  glow.rect(15, 12, 2, 4, PALETTE.ivory);

  return { base: buf.toTexture(), glow: glow.toTexture() };
}

function buildBarrel(): Texture {
  const buf = new PixelBuffer(16, 20);
  buf.ellipse(9, 16, 6, 3, PALETTE.ink, 0.3);
  for (let y = 5; y <= 16; y++) {
    const bulge = y >= 7 && y <= 14 ? 5 : 4;
    for (let dx = -bulge; dx <= bulge; dx++) {
      let col: string = dx < 0 ? PALETTE.woodBase : PALETTE.woodMid;
      if (Math.abs(dx) === bulge || y === 16) col = PALETTE.ink;
      else if (y === 8 || y === 13) col = PALETTE.stoneDark; // iron bands
      else if (dx === -bulge + 1) col = PALETTE.woodLight;
      buf.px(8 + dx, y, col);
    }
  }
  buf.ellipse(8, 5, 4, 2, PALETTE.ink);
  buf.ellipse(8, 5, 3, 1.3, PALETTE.woodLight);
  return buf.toTexture();
}

function buildCrate(): Texture {
  const buf = new PixelBuffer(18, 20);
  buf.ellipse(10, 16, 7, 3, PALETTE.ink, 0.3);
  // Isometric 12x12 crate box
  for (let i = 0; i < 7; i++) {
    for (let h = 0; h < 9; h++) {
      // Left lit face
      const lx = 9 - i;
      const ly = 16 - Math.floor(i / 2) - h;
      const borderL = i === 0 || i === 6 || h === 0 || h === 8;
      buf.px(lx, ly, borderL ? PALETTE.woodDark : PALETTE.woodLight);
      // Right shaded face
      const rx = 9 + i;
      const ry = 16 - Math.floor(i / 2) - h;
      const borderR = i === 0 || i === 6 || h === 0 || h === 8;
      buf.px(rx, ry, borderR ? PALETTE.ink : PALETTE.woodMid);
    }
  }
  // Top face
  for (let u = 0; u < 7; u++) {
    for (let v = 0; v < 7; v++) {
      const tx = 9 + u - v;
      const ty = 8 - Math.floor((u + v) / 2);
      buf.px(tx, ty, u === 0 || v === 0 || u === 6 || v === 6 ? PALETTE.woodMid : PALETTE.woodLight);
    }
  }
  return buf.toTexture();
}

function buildClayPot(): Texture {
  const buf = new PixelBuffer(14, 16);
  buf.ellipse(8, 13, 5, 2, PALETTE.ink, 0.28);
  buf.ellipse(7, 9, 5, 4.5, PALETTE.ink);
  buf.ellipse(7, 9, 4, 3.5, PALETTE.brickMid);
  buf.ellipse(6, 8, 3, 2.5, PALETTE.brickBase);
  buf.px(5, 7, PALETTE.brickLight);
  buf.rect(5, 4, 4, 2, PALETTE.brickDark);
  buf.rect(6, 4, 2, 1, PALETTE.ink);
  return buf.toTexture();
}

function buildFirewood(): Texture {
  const buf = new PixelBuffer(22, 16);
  buf.ellipse(11, 13, 9, 3, PALETTE.ink, 0.25);
  const logs = [
    [5, 11],
    [9, 12],
    [13, 12],
    [7, 8],
    [11, 9],
    [9, 6],
  ];
  for (const [lx, ly] of logs) {
    buf.rect(lx, ly, 7, 3, PALETTE.woodMid);
    buf.rect(lx, ly, 7, 1, PALETTE.woodLight);
    buf.rect(lx - 1, ly, 2, 3, PALETTE.dirtLight);
    buf.px(lx - 1, ly + 1, PALETTE.woodDark);
  }
  return buf.toTexture();
}

function buildFence(mirror: boolean): Texture {
  const buf = new PixelBuffer(32, 24);
  // Two vertical posts along 2:1 SE slope + two horizontal rails
  const drawPost = (px: number, py: number) => {
    buf.rect(px, py - 11, 3, 12, PALETTE.woodMid);
    buf.rect(px, py - 11, 1, 11, PALETTE.woodLight);
    buf.rect(px - 1, py - 11, 1, 12, PALETTE.ink);
    buf.rect(px + 3, py - 11, 1, 12, PALETTE.ink);
    buf.rect(px, py - 12, 3, 1, PALETTE.ink);
  };
  drawPost(6, 14);
  drawPost(22, 22);
  // Rails
  for (let i = 0; i <= 16; i++) {
    const rx = 8 + i;
    const ry = 7 + Math.floor(i / 2);
    buf.px(rx, ry, PALETTE.woodLight);
    buf.px(rx, ry + 1, PALETTE.woodBase);
    buf.px(rx, ry + 2, PALETTE.ink);
    buf.px(rx, ry + 5, PALETTE.woodBase);
    buf.px(rx, ry + 6, PALETTE.woodMid);
    buf.px(rx, ry + 7, PALETTE.ink);
  }
  return (mirror ? buf.mirrorX() : buf).toTexture();
}

function buildCropSprout(): Texture {
  const buf = new PixelBuffer(16, 14);
  buf.ellipse(8, 11, 4, 2, PALETTE.soilDark, 0.4);
  buf.px(8, 10, PALETTE.cropDark);
  buf.px(8, 9, PALETTE.cropDark);
  buf.rect(5, 7, 3, 2, PALETTE.cropBase);
  buf.rect(9, 6, 3, 2, PALETTE.grassLight);
  buf.px(7, 8, PALETTE.ink);
  return buf.toTexture();
}

function buildCropCabbage(): Texture {
  const buf = new PixelBuffer(16, 14);
  buf.ellipse(8, 10, 6, 3, PALETTE.ink, 0.3);
  buf.ellipse(8, 8, 5, 4, PALETTE.ink);
  buf.ellipse(8, 8, 4, 3, PALETTE.cropDark);
  buf.ellipse(7, 7, 3, 2.2, PALETTE.cropBase);
  buf.px(7, 6, PALETTE.grassLight);
  buf.px(8, 7, PALETTE.ivory);
  return buf.toTexture();
}

export function buildEnvTextures(season: Season): EnvTextureSet {
  const cottage = buildCottageTier1(season);
  const workshop = buildWorkshopTier0(season);
  const lantern = buildLanternPost();

  return {
    cottageTier1: cottage.base,
    cottageTier1Glow: cottage.glow,
    workshopTier0: workshop.base,
    workshopTier0Glow: workshop.glow,
    oakTree: buildOakTree(season),
    cypressTree: buildCypressTree(season),
    bush: buildBush(season),
    well: buildWell(season),
    lanternPost: lantern.base,
    lanternGlow: lantern.glow,
    barrel: buildBarrel(),
    crate: buildCrate(),
    clayPot: buildClayPot(),
    firewood: buildFirewood(),
    fenceNE: buildFence(false),
    fenceNW: buildFence(true),
    cropSprout: buildCropSprout(),
    cropCabbage: buildCropCabbage(),
  };
}
