import type { Texture } from 'pixi.js';
import { PALETTE, type Season } from '../engine/palette';
import { PixelBuffer } from '../engine/pixelCanvas';
import {
  buildCanopyDappleTexture,
  buildGroundShadowAsset,
  buildMeadowGrassTuftTextures,
  type GroundShadowAsset,
} from './grounding';
import { buildSpriteTextureFromImage, type RawImageAtlas } from './spriteLoader';

export type EnvPropKind =
  | 'campTent'
  | 'largeTent'
  | 'constructionScaffolding'
  | 'smallHouse'
  | 'campfire'
  | 'campBench'
  | 'campSupplies'
  | 'storageChest'
  | 'workbench'
  | 'townTaskBoard'
  | 'captivePost'
  | 'palisadeWall'
  | 'banditGateClosed'
  | 'banditGateOpen'
  | 'banditTreasureChest'
  | 'boulderCluster'
  | 'ironOreNode'
  | 'fallenLog'
  | 'treeStump'
  | 'forestOak'
  | 'forestWoodland'
  | 'forestPine'
  | 'cypressTree'
  | 'berryBush'
  | 'berryBushEmpty'
  | 'plantedSapling'
  | 'youngTree'
  | 'fernFlowers'
  | 'mushrooms';

export interface EnvTextureSet {
  campTent: Texture;
  campTentGlow: Texture;
  largeTent: Texture;
  largeTentGlow: Texture;
  constructionScaffolding: Texture;
  smallHouse: Texture;
  smallHouseGlow: Texture;
  campfire: Texture;
  campfireGlow: Texture;
  campBench: Texture;
  campSupplies: Texture;
  storageChest: Texture;
  workbench: Texture;
  townTaskBoard: Texture;
  captivePost: Texture;
  palisadeWall: Texture;
  banditGateClosed: Texture;
  banditGateOpen: Texture;
  banditTreasureChest: Texture;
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
  berryBushEmpty: Texture;
  plantedSapling: Texture;
  youngTree: Texture;
  fernFlowers: Texture;
  mushrooms: Texture;
  soilDry: Texture;
  soilWet: Texture;
  cropSeeded: Texture;
  cropTurnip: [Texture, Texture, Texture];
  cropWheat: [Texture, Texture, Texture];
  cropCarrot: [Texture, Texture, Texture];
  droppedPack: Texture;
  groundLightPool: Texture;
  canopyDapple: Texture;
  meadowGrassTufts: Texture[];
  mossGrassTufts: Texture[];
  shadows: Record<EnvPropKind, GroundShadowAsset>;
}

/** Smooth radial warm window glows for Small House (`cottage_tier1.png`, 199x182) at dusk & night */
function buildSmallHouseGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  const windows = [
    { cx: 105, cy: 132, rx: 14, ry: 14 },
    { cx: 170, cy: 102, rx: 22, ry: 18 },
  ];
  for (const win of windows) {
    for (let y = win.cy - win.ry; y <= win.cy + win.ry; y++) {
      for (let x = win.cx - win.rx; x <= win.cx + win.rx; x++) {
        const d = Math.hypot((x - win.cx) / win.rx, (y - win.cy) / win.ry);
        if (d >= 1) continue;
        const col = d < 0.28 ? PALETTE.ivory : PALETTE.amberBase;
        glow.px(x, y, col, Math.pow(1 - d, 1.7) * 0.72);
      }
    }
  }
  return glow.toTexture();
}

/** Smooth radial warm glow for Large Expedition Tent (hanging lantern at (111, 54) + open entrance spill at (102, 84)) */
function buildLargeTentGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  // Hanging amber lantern glow
  for (let y = 30; y <= 78; y++) {
    for (let x = 87; x <= 135; x++) {
      const d = Math.hypot((x - 111) / 24, (y - 54) / 24);
      if (d >= 1) continue;
      const col = d < 0.25 ? PALETTE.ivory : PALETTE.amberBase;
      glow.px(x, y, col, Math.pow(1 - d, 1.7) * 0.78);
    }
  }
  // Warm interior doorway spill
  for (let y = 66; y <= 104; y++) {
    for (let x = 76; x <= 128; x++) {
      const d = Math.hypot((x - 102) / 26, (y - 84) / 19);
      if (d >= 1) continue;
      glow.px(x, y, PALETTE.amberBase, Math.pow(1 - d, 1.8) * 0.5);
    }
  }
  return glow.toTexture();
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

/** Smooth radial crackling Hearth Amber flame glow centered on exact flame socket (21, 38) of campfire.png */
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
  const w = 188;
  const h = 104;
  const buf = new PixelBuffer(w, h);
  const cx = w / 2;
  const cy = h / 2;
  const rx = 90;
  const ry = 48;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d >= 1) continue;
      const falloff = Math.pow(1 - d, 1.85);
      const col = d < 0.28 ? PALETTE.ivory : PALETTE.amberBase;
      buf.px(x, y, col, falloff * 0.48);
    }
  }
  return buf.toTexture();
}

/**
 * Builds all palette-locked Clear-Sky Highland forest clearing sprite textures,
 * grounded contact AO, dynamic silhouette-projected shadow assets, and seasonal foreground grass tufts.
 */
export function buildEnvTextures(atlas: RawImageAtlas, season: Season): EnvTextureSet {
  const isWinter = season === 'winter';

  const campTent = buildSpriteTextureFromImage(atlas.campTent, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const largeTent = buildSpriteTextureFromImage(atlas.largeTent, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const constructionScaffolding = buildSpriteTextureFromImage(atlas.constructionScaffolding, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const smallHouse = buildSpriteTextureFromImage(atlas.smallHouse, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const campfire = buildSpriteTextureFromImage(atlas.campfire, {
    groundContactAO: true,
  });

  const campBench = buildSpriteTextureFromImage(atlas.campBench, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const campSupplies = buildSpriteTextureFromImage(atlas.campSupplies, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const storageChest = buildSpriteTextureFromImage(atlas.storageChest, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const workbench = buildSpriteTextureFromImage(atlas.workbench, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const townTaskBoard = buildSpriteTextureFromImage(atlas.townTaskBoard, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const captivePost = buildSpriteTextureFromImage(atlas.captivePost, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const palisadeWall = buildSpriteTextureFromImage(atlas.palisadeWall, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const banditGateClosed = buildSpriteTextureFromImage(atlas.banditGateClosed, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const banditGateOpen = buildSpriteTextureFromImage(atlas.banditGateOpen, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const banditTreasureChest = buildSpriteTextureFromImage(atlas.banditTreasureChest, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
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
    groundContactAO: 'strong',
  });

  const ironOreNode = buildSpriteTextureFromImage(atlas.ironOreNode, {
    winterRoofSnow: isWinter,
    groundContactAO: 'strong',
  });

  const fallenLog = buildSpriteTextureFromImage(atlas.fallenLog, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
    groundContactAO: 'strong',
  });

  const treeStump = buildSpriteTextureFromImage(atlas.treeStump, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
    groundContactAO: 'strong',
  });

  const forestOak = buildSpriteTextureFromImage(atlas.forestOak, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: true,
  });

  const forestWoodland = buildSpriteTextureFromImage(atlas.forestWoodland, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: true,
  });

  const forestPine = buildSpriteTextureFromImage(atlas.forestPine, {
    seasonFoliage: season,
    isEvergreen: true,
    groundContactAO: true,
  });

  const cypressTree = buildSpriteTextureFromImage(atlas.treeCypress, {
    seasonFoliage: season,
    isEvergreen: true,
    groundContactAO: true,
  });

  const berryBush = buildSpriteTextureFromImage(atlas.berryBush, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: 'strong',
  });

  const berryBushEmpty = buildSpriteTextureFromImage(atlas.berryBushEmpty, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: 'strong',
  });

  const plantedSapling = buildSpriteTextureFromImage(atlas.plantedSapling, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: 'strong',
  });

  const youngTree = buildSpriteTextureFromImage(atlas.youngTree, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: true,
  });

  const fernFlowers = buildSpriteTextureFromImage(atlas.fernFlowers, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: 'strong',
  });

  const mushrooms = buildSpriteTextureFromImage(atlas.mushrooms, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: 'strong',
  });

  // Palette-locked farming beds & 4-stage starter crops (frost-dusted gently during Winter dormancy!)
  const soilDry = buildSpriteTextureFromImage(atlas.soilDry, {
    winterRoofSnow: isWinter,
  });
  const soilWet = buildSpriteTextureFromImage(atlas.soilWet, {});
  const cropSeeded = buildSpriteTextureFromImage(atlas.cropSeeded, {
    winterRoofSnow: isWinter,
  });
  const cropTurnip: [Texture, Texture, Texture] = [
    buildSpriteTextureFromImage(atlas.cropTurnip1, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropTurnip2, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropTurnip3, { winterRoofSnow: isWinter, groundContactAO: true }),
  ];
  const cropWheat: [Texture, Texture, Texture] = [
    buildSpriteTextureFromImage(atlas.cropWheat1, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropWheat2, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropWheat3, { winterRoofSnow: isWinter, groundContactAO: true }),
  ];
  const cropCarrot: [Texture, Texture, Texture] = [
    buildSpriteTextureFromImage(atlas.cropCarrot1, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropCarrot2, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropCarrot3, { winterRoofSnow: isWinter, groundContactAO: true }),
  ];

  const droppedPack = buildSpriteTextureFromImage(atlas.droppedPack, {
    shadow: { rx: 9, ry: 4, offsetX: 0, offsetY: -1, alpha: 0.36 },
  });

  // Dedicated dual-layer 2.5D ground shadows (rigid Contact AO / under-object occlusion + unified 2:1 Sun Cast!)
  const shadows: Record<EnvPropKind, GroundShadowAsset> = {
    campTent: buildGroundShadowAsset(atlas.campTent, 0.48, 0.92, {
      mode: 'grounded',
      sunDx: 0.4,
      sunDy: 0.2,
      maxCastHeight: 54,
      footprints: [
        {
          kind: 'poly',
          pts: [
            [14, 65],
            [60, 86],
            [105, 65],
            [60, 46],
          ],
          sourceBox: { x0: 11, y0: 0, x1: 110, y1: 88 },
          fillAlpha: 152,
        },
        { kind: 'ellipse', cx: 4, cy: 66, rx: 3, ry: 1.8, fillAlpha: 130, contactOnly: true },
        { kind: 'ellipse', cx: 25, cy: 79, rx: 3, ry: 1.8, fillAlpha: 130, contactOnly: true },
        { kind: 'ellipse', cx: 50, cy: 91, rx: 3.5, ry: 2, fillAlpha: 135, contactOnly: true },
        { kind: 'ellipse', cx: 114, cy: 64, rx: 3, ry: 1.8, fillAlpha: 130, contactOnly: true },
      ],
    }),
    largeTent: buildGroundShadowAsset(atlas.largeTent, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.4,
      sunDy: 0.2,
      maxCastHeight: 62,
      footprints: [
        {
          kind: 'poly',
          pts: [
            [17, 82],
            [75, 111],
            [129, 85],
            [71, 56],
          ],
          sourceBox: { x0: 12, y0: 0, x1: 134, y1: 114 },
          fillAlpha: 154,
        },
        { kind: 'ellipse', cx: 5, cy: 83, rx: 3, ry: 1.8, fillAlpha: 130, contactOnly: true },
        { kind: 'ellipse', cx: 32, cy: 100, rx: 3, ry: 1.8, fillAlpha: 130, contactOnly: true },
        { kind: 'ellipse', cx: 63, cy: 117, rx: 3.5, ry: 2, fillAlpha: 135, contactOnly: true },
        { kind: 'ellipse', cx: 140, cy: 82, rx: 3, ry: 1.8, fillAlpha: 130, contactOnly: true },
      ],
    }),
    constructionScaffolding: buildGroundShadowAsset(atlas.constructionScaffolding, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.38,
      sunDy: 0.2,
      maxCastHeight: 56,
      footprints: [
        {
          kind: 'poly',
          pts: [
            [6, 98],
            [52, 122],
            [124, 92],
            [76, 68],
          ],
          fillAlpha: 132,
        },
      ],
    }),
    smallHouse: buildGroundShadowAsset(atlas.smallHouse, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.18,
      maxCastHeight: 78,
      footprints: [
        {
          kind: 'poly',
          pts: [
            [8, 158],
            [44, 179],
            [86, 174],
            [192, 128],
            [148, 96],
            [42, 134],
          ],
          fillAlpha: 156,
        },
      ],
    }),
    campfire: buildGroundShadowAsset(atlas.campfire, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.18,
      maxCastHeight: 42,
      footprints: [{ kind: 'ellipse', cx: 21, cy: 48, rx: 19, ry: 9.5, fillAlpha: 152 }],
    }),
    campBench: buildGroundShadowAsset(atlas.campBench, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.42,
      sunDy: 0.21,
      maxCastHeight: 34,
      footprints: [
        // Full under-bench ground plane connecting front-left log leg to back-right log leg!
        {
          kind: 'poly',
          pts: [
            [4, 28],
            [15, 33],
            [44, 21],
            [35, 16],
          ],
          sourceBox: { x0: 0, y0: 0, x1: 46, y1: 33 },
          fillAlpha: 152,
        },
        // Stacked firewood pile ground footprint
        {
          kind: 'poly',
          pts: [
            [19, 36],
            [31, 44],
            [47, 34],
            [34, 26],
          ],
          sourceBox: { x0: 19, y0: 25, x1: 47, y1: 45 },
          fillAlpha: 148,
        },
        // Chopping stump + overhanging axe handle (casts cleanly down onto dirt beside stump!)
        {
          kind: 'ellipse',
          cx: 54,
          cy: 32,
          rx: 10,
          ry: 5,
          sourceBox: { x0: 45, y0: 0, x1: 70, y1: 36 },
          fillAlpha: 154,
        },
      ],
    }),
    campSupplies: buildGroundShadowAsset(atlas.campSupplies, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.42,
      sunDy: 0.21,
      maxCastHeight: 36,
      southShadowDepth: 5,
    }),
    storageChest: buildGroundShadowAsset(atlas.storageChest, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.4,
      sunDy: 0.2,
      maxCastHeight: 30,
      southShadowDepth: 5,
    }),
    workbench: buildGroundShadowAsset(atlas.workbench, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.42,
      sunDy: 0.21,
      maxCastHeight: 42,
      footprints: [
        {
          kind: 'poly',
          pts: [
            [6, 36],
            [42, 52],
            [58, 42],
            [22, 26],
          ],
          fillAlpha: 148,
        },
      ],
    }),
    boulderCluster: buildGroundShadowAsset(atlas.boulderCluster, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.42,
      sunDy: 0.24,
      maxCastHeight: 38,
      southShadowDepth: 7,
    }),
    ironOreNode: buildGroundShadowAsset(atlas.ironOreNode, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.42,
      sunDy: 0.24,
      maxCastHeight: 38,
      southShadowDepth: 7,
    }),
    fallenLog: buildGroundShadowAsset(atlas.fallenLog, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.4,
      sunDy: 0.22,
      maxCastHeight: 28,
      southShadowDepth: 6,
    }),
    treeStump: buildGroundShadowAsset(atlas.treeStump, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.42,
      sunDy: 0.22,
      maxCastHeight: 26,
      southShadowDepth: 5,
    }),
    forestOak: buildGroundShadowAsset(atlas.forestOak, 0.48, 0.95, {
      mode: 'canopy',
      sunDx: 0.38,
      sunDy: 0.2,
      maxCastHeight: 74,
      trunkCx: 50,
      trunkCy: 124,
      trunkRx: 14,
      trunkRy: 7,
      canopyRx: 40,
      canopyRy: 16,
      canopyOffsetX: 12,
      canopyOffsetY: -2,
    }),
    forestWoodland: buildGroundShadowAsset(atlas.forestWoodland, 0.48, 0.95, {
      mode: 'canopy',
      sunDx: 0.38,
      sunDy: 0.2,
      maxCastHeight: 70,
      trunkCx: 48,
      trunkCy: 109,
      trunkRx: 13,
      trunkRy: 6.5,
      canopyRx: 34,
      canopyRy: 14,
      canopyOffsetX: 10,
      canopyOffsetY: -2,
    }),
    forestPine: buildGroundShadowAsset(atlas.forestPine, 0.48, 0.95, {
      mode: 'canopy',
      sunDx: 0.42,
      sunDy: 0.2,
      maxCastHeight: 74,
      trunkCx: 37,
      trunkCy: 118,
      trunkRx: 11,
      trunkRy: 5.5,
      canopyRx: 26,
      canopyRy: 11,
      canopyOffsetX: 10,
      canopyOffsetY: -2,
    }),
    cypressTree: buildGroundShadowAsset(atlas.treeCypress, 0.48, 0.95, {
      mode: 'canopy',
      sunDx: 0.44,
      sunDy: 0.2,
      maxCastHeight: 64,
      trunkCx: 14,
      trunkCy: 89,
      trunkRx: 8,
      trunkRy: 4,
      canopyRx: 15,
      canopyRy: 6,
      canopyOffsetX: 9,
      canopyOffsetY: -1,
    }),
    berryBush: buildGroundShadowAsset(atlas.berryBush, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.4,
      sunDy: 0.24,
      maxCastHeight: 34,
      southShadowDepth: 7,
    }),
    berryBushEmpty: buildGroundShadowAsset(atlas.berryBushEmpty, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.4,
      sunDy: 0.24,
      maxCastHeight: 34,
      southShadowDepth: 7,
    }),
    plantedSapling: buildGroundShadowAsset(atlas.plantedSapling, 0.5, 0.88, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 18,
      southShadowDepth: 4,
    }),
    youngTree: buildGroundShadowAsset(atlas.youngTree, 0.5, 0.93, {
      mode: 'canopy',
      sunDx: 0.38,
      sunDy: 0.2,
      maxCastHeight: 42,
      trunkCx: 26,
      trunkCy: 52,
      trunkRx: 7,
      trunkRy: 3.5,
      canopyRx: 18,
      canopyRy: 8,
      canopyOffsetX: 6,
      canopyOffsetY: -1,
    }),
    fernFlowers: buildGroundShadowAsset(atlas.fernFlowers, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.28,
      sunDy: 0.18,
      maxCastHeight: 18,
      southShadowDepth: 5,
    }),
    mushrooms: buildGroundShadowAsset(atlas.mushrooms, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.28,
      sunDy: 0.18,
      maxCastHeight: 14,
      southShadowDepth: 4,
    }),
    townTaskBoard: buildGroundShadowAsset(atlas.townTaskBoard, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 38,
      southShadowDepth: 5,
    }),
    captivePost: buildGroundShadowAsset(atlas.captivePost, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 28,
      southShadowDepth: 4,
    }),
    palisadeWall: buildGroundShadowAsset(atlas.palisadeWall, 0.5, 0.8, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 42,
      southShadowDepth: 5,
    }),
    banditGateClosed: buildGroundShadowAsset(atlas.banditGateClosed, 0.5, 0.8, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 54,
      southShadowDepth: 6,
    }),
    banditGateOpen: buildGroundShadowAsset(atlas.banditGateOpen, 0.5, 0.8, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 54,
      southShadowDepth: 6,
    }),
    banditTreasureChest: buildGroundShadowAsset(atlas.banditTreasureChest, 0.5, 0.88, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 24,
      southShadowDepth: 5,
    }),
  };

  return {
    campTent,
    campTentGlow: buildTentGlow(campTent.width, campTent.height),
    largeTent,
    largeTentGlow: buildLargeTentGlow(largeTent.width, largeTent.height),
    constructionScaffolding,
    smallHouse,
    smallHouseGlow: buildSmallHouseGlow(smallHouse.width, smallHouse.height),
    campfire,
    campfireGlow: buildCampfireGlow(campfire.width, campfire.height),
    campBench,
    campSupplies,
    storageChest,
    workbench,
    townTaskBoard,
    captivePost,
    palisadeWall,
    banditGateClosed,
    banditGateOpen,
    banditTreasureChest,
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
    berryBushEmpty,
    plantedSapling,
    youngTree,
    fernFlowers,
    mushrooms,
    soilDry,
    soilWet,
    cropSeeded,
    cropTurnip,
    cropWheat,
    cropCarrot,
    droppedPack,
    groundLightPool: buildGroundLightPool(),
    canopyDapple: buildCanopyDappleTexture(),
    meadowGrassTufts: buildMeadowGrassTuftTextures(season, false),
    mossGrassTufts: buildMeadowGrassTuftTextures(season, true),
    shadows,
  };
}
