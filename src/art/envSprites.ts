import type { Texture } from 'pixi.js';
import { PALETTE, type Season } from '../engine/palette';
import { PixelBuffer } from '../engine/pixelCanvas';
import { buildSpriteTextureFromImage, type RawImageAtlas } from './spriteLoader';

export interface EnvTextureSet {
  cottageTier1: Texture;
  cottageTier1Glow: Texture;
  workshopTier0: Texture;
  workshopTier0Glow: Texture;
  oakTree: Texture;
  cypressTree: Texture;
  bush: Texture;
  well: Texture;
  handcart: Texture;
  lanternPost: Texture;
  lanternGlow: Texture;
  groundLightPool: Texture;
  barrel: Texture;
  crate: Texture;
  clayPots: Texture;
  fenceNE: Texture;
  fenceNW: Texture;
  cropSprout: Texture;
  cropCabbage: Texture;
}

/** Warm Hearth Amber emissive window glow mask sized to match padded cottageTex exactly */
function buildCottageGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  // Shuttered front-right window (exact pixel box x=156..171, y=97..114 in cottage_tier1.png)
  glow.rect(158, 99, 12, 13, PALETTE.amberBase, 0.92);
  glow.ellipse(164, 105, 22, 16, PALETTE.amberBase, 0.32);
  // Smaller window left of door (exact pixel box x=100..110, y=125..135 in cottage_tier1.png)
  glow.rect(101, 125, 9, 10, PALETTE.amberBase, 0.88);
  glow.ellipse(105, 130, 15, 12, PALETTE.amberBase, 0.28);
  return glow.toTexture();
}

/** Warm emissive glow sized to match padded workshopTex exactly */
function buildWorkshopGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  // Exact dark window pane under striped awning (measured x=62..72, y=104..113 in workshop_tier0.png)
  glow.rect(63, 105, 9, 8, PALETTE.amberBase, 0.92);
  glow.ellipse(67, 109, 17, 12, PALETTE.amberBase, 0.34);
  // Exact attic gable window on right timber face (measured x=150..157, y=71..80 in workshop_tier0.png)
  glow.rect(150, 71, 8, 9, PALETTE.amberBase, 0.86);
  glow.ellipse(154, 75, 13, 10, PALETTE.amberBase, 0.28);
  return glow.toTexture();
}

/** Warm radiant lantern glow sized to match padded lanternTex cleanly without clipping the left edge (glass center (7, 30)) */
function buildLanternGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  glow.ellipse(7, 30, 7, 7, PALETTE.amberBase, 0.42);
  glow.ellipse(7, 30, 5, 5, PALETTE.amberBase, 0.72);
  glow.rect(5, 28, 4, 5, PALETTE.ivory, 0.94);
  return glow.toTexture();
}

/** Soft 2:1 isometric warm ground light pool cast onto cobbles & walls by lanterns/windows at dusk & night */
function buildGroundLightPool(): Texture {
  const w = 108;
  const h = 58;
  const buf = new PixelBuffer(w, h);
  const cx = w / 2;
  const cy = h / 2;
  buf.ellipse(cx, cy, 50, 26, PALETTE.amberBase, 0.14);
  buf.ellipse(cx, cy, 34, 17, PALETTE.amberBase, 0.2);
  buf.ellipse(cx, cy, 18, 9, PALETTE.ivory, 0.2);
  return buf.toTexture();
}

/** 48x34 Isometric timber fence segment scaled cleanly for 48x24 grid */
function buildFence(mirror: boolean, isWinter: boolean): Texture {
  const buf = new PixelBuffer(48, 34);
  const drawPost = (px: number, py: number) => {
    buf.rect(px, py - 16, 4, 17, PALETTE.woodMid);
    buf.rect(px, py - 16, 2, 16, PALETTE.woodLight);
    buf.rect(px - 1, py - 16, 1, 17, PALETTE.ink);
    buf.rect(px + 4, py - 16, 1, 17, PALETTE.ink);
    buf.rect(px, py - 17, 4, 1, PALETTE.ink);
    if (isWinter) {
      buf.rect(px, py - 16, 4, 2, '#DCE8EE');
    }
  };
  drawPost(9, 20);
  drawPost(33, 32);
  for (let i = 0; i <= 24; i++) {
    const rx = 12 + i;
    const ry = 10 + Math.floor(i / 2);
    buf.px(rx, ry, PALETTE.ink);
    buf.px(rx, ry + 1, isWinter ? '#DCE8EE' : PALETTE.woodLight);
    buf.px(rx, ry + 2, PALETTE.woodBase);
    buf.px(rx, ry + 3, PALETTE.ink);
    buf.px(rx, ry + 7, PALETTE.ink);
    buf.px(rx, ry + 8, PALETTE.woodBase);
    buf.px(rx, ry + 9, PALETTE.woodMid);
    buf.px(rx, ry + 10, PALETTE.ink);
  }
  return (mirror ? buf.mirrorX() : buf).toTexture();
}

/** Crisp outlined young leafy root-crop tuft (clearly readable against dark plowed soil!) */
function buildCropSprout(isWinter: boolean): Texture {
  const buf = new PixelBuffer(22, 18);
  buf.ellipse(11, 14, 6.5, 2.5, PALETTE.ink, 0.32);
  // Outer dark ink silhouette for three leafy shoots
  buf.ellipse(7, 10, 4.5, 3, PALETTE.ink);
  buf.ellipse(15, 10, 4.5, 3, PALETTE.ink);
  buf.ellipse(11, 8, 4, 4, PALETTE.ink);
  // Inner lush foliage + sunlit highlights (or frosted winter shoots)
  const darkCol = isWinter ? '#6E8890' : PALETTE.cropDark;
  const baseCol = isWinter ? '#9BB6BE' : PALETTE.cropBase;
  const hiCol = isWinter ? '#DCE8EE' : PALETTE.grassLight;
  buf.ellipse(7, 10, 3.5, 2, darkCol);
  buf.ellipse(15, 10, 3.5, 2, baseCol);
  buf.ellipse(11, 8, 3, 3, baseCol);
  buf.ellipse(10, 7, 2, 1.5, hiCol);
  buf.px(14, 9, hiCol);
  // Tiny carrot/turnip crown peeking from soil
  buf.rect(10, 12, 2, 2, PALETTE.brickBase);
  buf.px(10, 12, PALETTE.amberBase);
  return buf.toTexture();
}

function buildCropCabbage(isWinter: boolean): Texture {
  const buf = new PixelBuffer(22, 18);
  buf.ellipse(11, 13, 8, 3.5, PALETTE.ink, 0.3);
  buf.ellipse(11, 10, 7.5, 5.5, PALETTE.ink);
  buf.ellipse(11, 10, 6.5, 4.5, isWinter ? '#6C848E' : PALETTE.cropDark);
  buf.ellipse(10, 9, 5, 3.5, isWinter ? '#A4BEC6' : PALETTE.cropBase);
  buf.ellipse(9, 8, 3, 2, isWinter ? '#DCE8EE' : PALETTE.grassLight);
  buf.px(10, 8, PALETTE.ivory);
  if (isWinter) {
    buf.rect(8, 6, 5, 2, '#E2EEF4');
  }
  return buf.toTexture();
}

export function buildEnvTextures(atlas: RawImageAtlas, season: Season): EnvTextureSet {
  const isWinter = season === 'winter';

  const cottageTex = buildSpriteTextureFromImage(atlas.cottageTier1, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
    shadow: { rx: 76, ry: 24, offsetX: 12, offsetY: -18, alpha: 0.28 },
  });

  const workshopTex = buildSpriteTextureFromImage(atlas.workshopTier0, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
    shadow: { rx: 72, ry: 22, offsetX: 12, offsetY: -14, alpha: 0.28 },
  });

  const oakTex = buildSpriteTextureFromImage(atlas.treeOak, {
    seasonFoliage: season,
    isEvergreen: false,
    shadow: { rx: 32, ry: 12, offsetX: 8, offsetY: -4, alpha: 0.3 },
  });

  const cypressTex = buildSpriteTextureFromImage(atlas.treeCypress, {
    seasonFoliage: season,
    isEvergreen: true,
    shadow: { rx: 12, ry: 5, offsetX: 5, offsetY: -2, alpha: 0.28 },
  });

  const bushTex = buildSpriteTextureFromImage(atlas.bush, {
    seasonFoliage: season,
    isEvergreen: false,
    shadow: { rx: 16, ry: 6, offsetX: 4, offsetY: -2, alpha: 0.26 },
  });

  const wellTex = buildSpriteTextureFromImage(atlas.well, {
    winterRoofSnow: isWinter,
    shadow: { rx: 20, ry: 8, offsetX: 4, offsetY: -3, alpha: 0.3 },
  });

  const handcartTex = buildSpriteTextureFromImage(atlas.handcart, {
    winterRoofSnow: isWinter,
    shadow: { rx: 22, ry: 7.5, offsetX: 4, offsetY: -3, alpha: 0.28 },
  });

  const lanternTex = buildSpriteTextureFromImage(atlas.lanternPost, {
    winterRoofSnow: isWinter,
    shadow: { rx: 9, ry: 3.5, offsetX: 4, offsetY: -2, alpha: 0.28 },
  });

  const barrelTex = buildSpriteTextureFromImage(atlas.barrel, {
    winterRoofSnow: isWinter,
    shadow: { rx: 9, ry: 3.5, offsetX: 3, offsetY: -2, alpha: 0.28 },
  });

  const crateTex = buildSpriteTextureFromImage(atlas.crate, {
    winterRoofSnow: isWinter,
    shadow: { rx: 12, ry: 5, offsetX: 3, offsetY: -2, alpha: 0.28 },
  });

  const potsTex = buildSpriteTextureFromImage(atlas.clayPots, {
    shadow: { rx: 12, ry: 4.5, offsetX: 3, offsetY: -2, alpha: 0.26 },
  });

  return {
    cottageTier1: cottageTex,
    cottageTier1Glow: buildCottageGlow(cottageTex.width, cottageTex.height),
    workshopTier0: workshopTex,
    workshopTier0Glow: buildWorkshopGlow(workshopTex.width, workshopTex.height),
    oakTree: oakTex,
    cypressTree: cypressTex,
    bush: bushTex,
    well: wellTex,
    handcart: handcartTex,
    lanternPost: lanternTex,
    lanternGlow: buildLanternGlow(lanternTex.width, lanternTex.height),
    groundLightPool: buildGroundLightPool(),
    barrel: barrelTex,
    crate: crateTex,
    clayPots: potsTex,
    fenceNE: buildFence(false, isWinter),
    fenceNW: buildFence(true, isWinter),
    cropSprout: buildCropSprout(isWinter),
    cropCabbage: buildCropCabbage(isWinter),
  };
}
