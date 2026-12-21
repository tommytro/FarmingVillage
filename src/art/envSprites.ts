import type { Texture } from 'pixi.js';
import { PALETTE, type Season } from '../engine/palette';
import { PixelBuffer } from '../engine/pixelCanvas';
import { buildSpriteTextureFromImage, type RawImageAtlas } from './spriteLoader';

export interface EnvTextureSet {
  campTent: Texture;
  campTentGlow: Texture;
  campfire: Texture;
  campfireGlow: Texture;
  campBench: Texture;
  campSupplies: Texture;
  forestPond: Texture;
  boulderCluster: Texture;
  ironOreNode: Texture;
  fallenLog: Texture;
  treeStump: Texture;
  forestOak: Texture;
  forestWoodland: Texture;
  forestPine: Texture;
  cypressTree: Texture;
  berryBush: Texture;
  fernFlowers: Texture;
  mushrooms: Texture;
  groundLightPool: Texture;
}

/** Smooth radial warm hearth glow spilling softly from the open tent flap (camp_tent.png 118x94) */
function buildTentGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  const cx = 80;
  const cy = 62;
  for (let y = cy - 16; y <= cy + 16; y++) {
    for (let x = cx - 22; x <= cx + 22; x++) {
      const d = Math.hypot((x - cx) / 22, (y - cy) / 16);
      if (d >= 1) continue;
      glow.px(x, y, PALETTE.amberBase, Math.pow(1 - d, 1.8) * 0.55);
    }
  }
  return glow.toTexture();
}

/** Smooth radial crackling Hearth Amber flame glow centered on exact flame socket (21, 39) of campfire.png */
function buildCampfireGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  const cx = 21;
  const cy = 38;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - cx) / 20, (y - cy) / 16);
      if (d >= 1) continue;
      const falloff = Math.pow(1 - d, 1.7);
      const col = d < 0.3 ? PALETTE.ivory : PALETTE.amberBase;
      glow.px(x, y, col, falloff * 0.85);
    }
  }
  return glow.toTexture();
}

/** Smooth 2:1 isometric warm ground light pool cast across the clearing by the campfire at dusk & night */
function buildGroundLightPool(): Texture {
  const w = 176;
  const h = 96;
  const buf = new PixelBuffer(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const rx = 84;
  const ry = 44;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d >= 1) continue;
      const falloff = Math.pow(1 - d, 1.9);
      const col = d < 0.28 ? PALETTE.ivory : PALETTE.amberBase;
      buf.px(x, y, col, falloff * 0.44);
    }
  }
  return buf.toTexture();
}

/**
 * Builds all palette-locked Clear-Sky Highland forest clearing sprite textures.
 * Zero code-drawn world objects: every sprite originates from reference-anchored PNGs!
 */
export function buildEnvTextures(atlas: RawImageAtlas, season: Season): EnvTextureSet {
  const isWinter = season === 'winter';

  const campTent = buildSpriteTextureFromImage(atlas.campTent, {
    winterRoofSnow: isWinter,
    shadow: { rx: 46, ry: 17, offsetX: 8, offsetY: -10, alpha: 0.3 },
  });

  const campfire = buildSpriteTextureFromImage(atlas.campfire, {
    shadow: { rx: 18, ry: 7, offsetX: 3, offsetY: -3, alpha: 0.28 },
  });

  const campBench = buildSpriteTextureFromImage(atlas.campBench, {
    winterRoofSnow: isWinter,
    shadow: { rx: 28, ry: 10, offsetX: 5, offsetY: -4, alpha: 0.28 },
  });

  const campSupplies = buildSpriteTextureFromImage(atlas.campSupplies, {
    winterRoofSnow: isWinter,
    shadow: { rx: 22, ry: 8, offsetX: 4, offsetY: -3, alpha: 0.28 },
  });

  // Handcrafted isometric forest pond sprite (sits flush in ground layer—no cast shadow!)
  const forestPond = buildSpriteTextureFromImage(atlas.forestPond, {
    seasonFoliage: season,
    isEvergreen: false,
    winterWaterIce: isWinter,
    winterRoofSnow: isWinter,
  });

  const boulderCluster = buildSpriteTextureFromImage(atlas.boulderCluster, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
    shadow: { rx: 24, ry: 9, offsetX: 5, offsetY: -4, alpha: 0.28 },
  });

  const ironOreNode = buildSpriteTextureFromImage(atlas.ironOreNode, {
    winterRoofSnow: isWinter,
    shadow: { rx: 24, ry: 9, offsetX: 5, offsetY: -4, alpha: 0.28 },
  });

  const fallenLog = buildSpriteTextureFromImage(atlas.fallenLog, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
    shadow: { rx: 26, ry: 9, offsetX: 5, offsetY: -5, alpha: 0.28 },
  });

  const treeStump = buildSpriteTextureFromImage(atlas.treeStump, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
    shadow: { rx: 18, ry: 7, offsetX: 4, offsetY: -3, alpha: 0.28 },
  });

  const forestOak = buildSpriteTextureFromImage(atlas.forestOak, {
    seasonFoliage: season,
    isEvergreen: false,
    shadow: { rx: 38, ry: 14, offsetX: 9, offsetY: -5, alpha: 0.32 },
  });

  const forestWoodland = buildSpriteTextureFromImage(atlas.forestWoodland, {
    seasonFoliage: season,
    isEvergreen: false,
    shadow: { rx: 32, ry: 12, offsetX: 8, offsetY: -4, alpha: 0.3 },
  });

  const forestPine = buildSpriteTextureFromImage(atlas.forestPine, {
    seasonFoliage: season,
    isEvergreen: true,
    shadow: { rx: 24, ry: 9, offsetX: 7, offsetY: -4, alpha: 0.3 },
  });

  const cypressTree = buildSpriteTextureFromImage(atlas.treeCypress, {
    seasonFoliage: season,
    isEvergreen: true,
    shadow: { rx: 12, ry: 5, offsetX: 5, offsetY: -2, alpha: 0.28 },
  });

  const berryBush = buildSpriteTextureFromImage(atlas.berryBush, {
    seasonFoliage: season,
    isEvergreen: false,
    shadow: { rx: 18, ry: 7, offsetX: 4, offsetY: -2, alpha: 0.26 },
  });

  const fernFlowers = buildSpriteTextureFromImage(atlas.fernFlowers, {
    seasonFoliage: season,
    isEvergreen: false,
    shadow: { rx: 14, ry: 5, offsetX: 2, offsetY: -2, alpha: 0.2 },
  });

  const mushrooms = buildSpriteTextureFromImage(atlas.mushrooms, {
    seasonFoliage: season,
    isEvergreen: false,
    shadow: { rx: 14, ry: 5, offsetX: 2, offsetY: -2, alpha: 0.22 },
  });

  return {
    campTent,
    campTentGlow: buildTentGlow(campTent.width, campTent.height),
    campfire,
    campfireGlow: buildCampfireGlow(campfire.width, campfire.height),
    campBench,
    campSupplies,
    forestPond,
    boulderCluster,
    ironOreNode,
    fallenLog,
    treeStump,
    forestOak,
    forestWoodland,
    forestPine,
    cypressTree,
    berryBush,
    fernFlowers,
    mushrooms,
    groundLightPool: buildGroundLightPool(),
  };
}
