import type { Texture } from 'pixi.js';
import { PALETTE, type Season } from '../engine/palette';
import { PixelBuffer } from '../engine/pixelCanvas';
import {
  buildCanopyDappleTexture,
  buildGroundShadowAsset,
  buildMeadowGrassTuftTextures,
  type GroundShadowAsset,
} from './grounding';
import {
  buildAnimatedFlameFrames,
  buildBallistaFireFrames,
  buildBannerWaveFrames,
  buildForgeHearthFrames,
  buildReedSwayFrames,
  buildShipSailFrames,
  buildWatchtowerLanternFrames,
  buildWaystoneShimmerFrames,
} from './entityAnimations';
import { buildSpriteTextureFromImage, type RawImageAtlas } from './spriteLoader';

export type EnvPropKind =
  | 'campTent'
  | 'largeTent'
  | 'constructionScaffolding'
  | 'smallHouse'
  | 'smallHouseT2'
  | 'timberLonghouse'
  | 'timberLonghouseT2'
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
  | 'stoneFortWall'
  | 'stoneGateClosed'
  | 'stoneGateOpen'
  | 'watchtower'
  | 'ballistaTower'
  | 'spikeTrap'
  | 'guardPost'
  | 'blacksmithForge'
  | 'infirmary'
  | 'infirmaryT2'
  | 'granary'
  | 'pavedRoad'
  | 'chickenCoop'
  | 'livestockBarn'
  | 'livestockBarnT2'
  | 'horseStable'
  | 'marketChest'
  | 'tradeCart'
  | 'tradeShip'
  | 'lakeDock'
  | 'lakeDockT2'
  | 'banditTreasureChest'
  | 'caveEntranceMossy'
  | 'caveEntranceCrag'
  | 'mountainCragMossy'
  | 'mountainCragSlate'
  | 'pondCattails'
  | 'pondLilyPads'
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
  | 'mushrooms'
  | 'ancientShrine'
  | 'waystoneDormant'
  | 'waystoneActive'
  | 'beehive'
  | 'terraceRampSE'
  | 'terraceRampSW'
  | 'appleTree'
  | 'appleTreeEmpty'
  | 'pearTree'
  | 'pearTreeEmpty';

export interface EnvTextureSet {
  campTent: Texture;
  campTentGlow: Texture;
  largeTent: Texture;
  largeTentGlow: Texture;
  constructionScaffolding: Texture;
  smallHouse: Texture;
  smallHouseGlow: Texture;
  smallHouseT2: Texture;
  smallHouseT2Glow: Texture;
  timberLonghouse: Texture;
  timberLonghouseGlow: Texture;
  timberLonghouseT2: Texture;
  timberLonghouseT2Glow: Texture;
  campfire: Texture;
  campfireFrames: Texture[];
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
  stoneFortWall: Texture;
  stoneGateClosed: Texture;
  stoneGateOpen: Texture;
  watchtower: Texture;
  watchtowerFrames: Texture[];
  watchtowerGlow: Texture;
  ballistaTower: Texture;
  ballistaFrames: Texture[];
  spikeTrap: Texture;
  guardPost: Texture;
  guardPostFrames: Texture[];
  blacksmithForge: Texture;
  blacksmithForgeFrames: Texture[];
  blacksmithForgeGlow: Texture;
  infirmary: Texture;
  infirmaryGlow: Texture;
  infirmaryT2: Texture;
  infirmaryT2Glow: Texture;
  granary: Texture;
  pavedRoad: Texture;
  chickenCoop: Texture;
  livestockBarn: Texture;
  livestockBarnT2: Texture;
  horseStable: Texture;
  marketChest: Texture;
  tradeCart: Texture;
  tradeShip: Texture;
  tradeShipFrames: Texture[];
  lakeDock: Texture;
  lakeDockT2: Texture;
  lakeDockT2Glow: Texture;
  banditTreasureChest: Texture;
  caveEntranceMossy: Texture;
  caveEntranceCrag: Texture;
  mountainCragMossy: Texture;
  mountainCragSlate: Texture;
  pondCattails: Texture;
  pondCattailsFrames: Texture[];
  pondLilyPads: Texture;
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
  ancientShrine: Texture;
  ancientShrineGlow: Texture;
  waystoneDormant: Texture;
  waystoneActive: Texture;
  waystoneActiveFrames: Texture[];
  waystoneActiveGlow: Texture;
  beehive: Texture;
  terraceRampSE: Texture;
  terraceRampSW: Texture;
  appleTree: Texture;
  appleTreeEmpty: Texture;
  pearTree: Texture;
  pearTreeEmpty: Texture;
  soilDry: Texture;
  soilWet: Texture;
  cropSeeded: Texture;
  cropTurnip: [Texture, Texture, Texture];
  cropWheat: [Texture, Texture, Texture];
  cropCarrot: [Texture, Texture, Texture];
  cropMelon: [Texture, Texture, Texture];
  cropPumpkin: [Texture, Texture, Texture];
  cropFrostroot: [Texture, Texture, Texture];
  droppedPack: Texture;
  groundLightPool: Texture;
  canopyDapple: Texture;
  meadowGrassTufts: Texture[];
  mossGrassTufts: Texture[];
  shadows: Record<EnvPropKind, GroundShadowAsset>;
}

/** Helper to paint smooth radial warm glows on measured window/lantern centers */
function buildMeasuredAmberGlow(
  w: number,
  h: number,
  lights: ReadonlyArray<{ cx: number; cy: number; rx: number; ry: number; strength?: number }>,
): Texture {
  const glow = new PixelBuffer(w, h);
  for (const win of lights) {
    const s = win.strength ?? 0.74;
    for (let y = Math.max(0, win.cy - win.ry); y <= Math.min(h - 1, win.cy + win.ry); y++) {
      for (let x = Math.max(0, win.cx - win.rx); x <= Math.min(w - 1, win.cx + win.rx); x++) {
        const d = Math.hypot((x - win.cx) / win.rx, (y - win.cy) / win.ry);
        if (d >= 1) continue;
        const col = d < 0.28 ? PALETTE.ivory : PALETTE.amberBase;
        glow.px(x, y, col, Math.pow(1 - d, 1.7) * s);
      }
    }
  }
  return glow.toTexture();
}

/** Smooth radial warm window glows for Small House (`cottage_tier1.png`, 284x260 1:1 human scale) at dusk & night */
function buildSmallHouseGlow(w: number, h: number): Texture {
  return buildMeasuredAmberGlow(w, h, [
    { cx: 150, cy: 188, rx: 20, ry: 20, strength: 0.72 },
    { cx: 243, cy: 146, rx: 30, ry: 26, strength: 0.72 },
  ]);
}

/** Smooth radial warm glow for Village Infirmary (`infirmary.png`, 275x250) amber windows */
function buildInfirmaryGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  const windows = [
    { cx: 43, cy: 174, rx: 18, ry: 20 },
    { cx: 74, cy: 186, rx: 18, ry: 20 },
  ];
  for (const win of windows) {
    for (let y = Math.max(0, win.cy - win.ry); y <= Math.min(h - 1, win.cy + win.ry); y++) {
      for (let x = Math.max(0, win.cx - win.rx); x <= Math.min(w - 1, win.cx + win.rx); x++) {
        const d = Math.hypot((x - win.cx) / win.rx, (y - win.cy) / win.ry);
        if (d >= 1) continue;
        const col = d < 0.28 ? PALETTE.ivory : PALETTE.amberBase;
        glow.px(x, y, col, Math.pow(1 - d, 1.7) * 0.7);
      }
    }
  }
  return glow.toTexture();
}

/** Smooth radial warm glow for Timber Longhouse (`timber_longhouse.png`, 277x252) shuttered windows */
function buildTimberLonghouseGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  const windows = [
    { cx: 48, cy: 172, rx: 20, ry: 20 },
    { cx: 80, cy: 186, rx: 20, ry: 20 },
  ];
  for (const win of windows) {
    for (let y = Math.max(0, win.cy - win.ry); y <= Math.min(h - 1, win.cy + win.ry); y++) {
      for (let x = Math.max(0, win.cx - win.rx); x <= Math.min(w - 1, win.cx + win.rx); x++) {
        const d = Math.hypot((x - win.cx) / win.rx, (y - win.cy) / win.ry);
        if (d >= 1) continue;
        const col = d < 0.28 ? PALETTE.ivory : PALETTE.amberBase;
        glow.px(x, y, col, Math.pow(1 - d, 1.7) * 0.7);
      }
    }
  }
  return glow.toTexture();
}

/** Smooth radial warm forge furnace glow (`blacksmith_forge.png`, 228x205, hearth at 103, 146) */
function buildBlacksmithForgeGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  const cx = 103;
  const cy = 146;
  const rx = 28;
  const ry = 24;
  for (let y = Math.max(0, cy - ry); y <= Math.min(h - 1, cy + ry); y++) {
    for (let x = Math.max(0, cx - rx); x <= Math.min(w - 1, cx + rx); x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d >= 1) continue;
      const col = d < 0.32 ? PALETTE.ivory : PALETTE.amberBase;
      glow.px(x, y, col, Math.pow(1 - d, 1.55) * 0.86);
    }
  }
  return glow.toTexture();
}

/** Smooth radial warm glow for Timber Watchtower hanging lantern (`watchtower.png`, 104x178, socket at 30, 67) */
function buildWatchtowerGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  const cx = 30;
  const cy = 67;
  const rx = 28;
  const ry = 28;
  for (let y = Math.max(0, cy - ry); y <= Math.min(h - 1, cy + ry); y++) {
    for (let x = Math.max(0, cx - rx); x <= Math.min(w - 1, cx + rx); x++) {
      const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
      if (d >= 1) continue;
      const col = d < 0.25 ? PALETTE.ivory : PALETTE.amberBase;
      glow.px(x, y, col, Math.pow(1 - d, 1.75) * 0.8);
    }
  }
  return glow.toTexture();
}

/** Smooth radial warm glow for Large Expedition Tent (`212x180`, hanging lantern + open entrance spill) */
function buildLargeTentGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  // Hanging amber lantern glow
  for (let y = 44; y <= 116; y++) {
    for (let x = 128; x <= 200; x++) {
      const d = Math.hypot((x - 164) / 36, (y - 80) / 36);
      if (d >= 1) continue;
      const col = d < 0.25 ? PALETTE.ivory : PALETTE.amberBase;
      glow.px(x, y, col, Math.pow(1 - d, 1.7) * 0.78);
    }
  }
  // Warm interior doorway spill
  for (let y = 96; y <= 152; y++) {
    for (let x = 112; x <= 190; x++) {
      const d = Math.hypot((x - 151) / 38, (y - 124) / 28);
      if (d >= 1) continue;
      glow.px(x, y, PALETTE.amberBase, Math.pow(1 - d, 1.8) * 0.5);
    }
  }
  return glow.toTexture();
}

/** Smooth radial warm hearth glow spilling softly from the open tent flap (`camp_tent.png` 168x134) */
function buildTentGlow(w: number, h: number): Texture {
  const glow = new PixelBuffer(w, h);
  const cx = 114;
  const cy = 88;
  for (let y = cy - 23; y <= cy + 23; y++) {
    for (let x = cx - 31; x <= cx + 31; x++) {
      const d = Math.hypot((x - cx) / 31, (y - cy) / 23);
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

  const smallHouseT2 = buildSpriteTextureFromImage(atlas.smallHouseT2, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const campfire = buildSpriteTextureFromImage(atlas.campfire, {
    groundContactAO: true,
  });
  const campfireFrames = buildAnimatedFlameFrames(atlas.campfire, 42);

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

  const stoneFortWall = buildSpriteTextureFromImage(atlas.stoneFortWall, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const stoneGateClosed = buildSpriteTextureFromImage(atlas.stoneGateClosed, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const stoneGateOpen = buildSpriteTextureFromImage(atlas.stoneGateOpen, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const watchtower = buildSpriteTextureFromImage(atlas.watchtower, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const watchtowerFrames = buildWatchtowerLanternFrames(atlas.watchtower);

  const ballistaTower = buildSpriteTextureFromImage(atlas.ballistaTower, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const ballistaFrames = buildBallistaFireFrames(atlas.ballistaTower);

  const spikeTrap = buildSpriteTextureFromImage(atlas.spikeTrap, {
    winterRoofSnow: isWinter,
    groundContactAO: false,
  });

  const guardPost = buildSpriteTextureFromImage(atlas.guardPost, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const guardPostFrames = buildBannerWaveFrames(atlas.guardPost);

  const blacksmithForge = buildSpriteTextureFromImage(atlas.blacksmithForge, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const blacksmithForgeFrames = buildForgeHearthFrames(atlas.blacksmithForge);

  const infirmary = buildSpriteTextureFromImage(atlas.infirmary, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const infirmaryT2 = buildSpriteTextureFromImage(atlas.infirmaryT2, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const granary = buildSpriteTextureFromImage(atlas.granary, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const timberLonghouse = buildSpriteTextureFromImage(atlas.timberLonghouse, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const timberLonghouseT2 = buildSpriteTextureFromImage(atlas.timberLonghouseT2, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const chickenCoop = buildSpriteTextureFromImage(atlas.chickenCoop, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const livestockBarn = buildSpriteTextureFromImage(atlas.livestockBarn, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const livestockBarnT2 = buildSpriteTextureFromImage(atlas.livestockBarnT2, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const horseStable = buildSpriteTextureFromImage(atlas.horseStable, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const marketChest = buildSpriteTextureFromImage(atlas.marketChest, {
    groundContactAO: true,
  });
  const tradeCart = buildSpriteTextureFromImage(atlas.tradeCart, {
    groundContactAO: true,
  });
  const lakeDock = buildSpriteTextureFromImage(atlas.lakeDock, {
    winterRoofSnow: isWinter,
    groundContactAO: false,
  });
  const lakeDockT2 = buildSpriteTextureFromImage(atlas.lakeDockT2, {
    winterRoofSnow: isWinter,
    groundContactAO: false,
  });
  const tradeShip = buildSpriteTextureFromImage(atlas.tradeShipSE, {
    groundContactAO: false,
  });
  const tradeShipFrames = buildShipSailFrames(atlas.tradeShipSE);

  // Paved roads render as baked 'stones' terrain tiles once completed; fallback texture satisfies PropDef map.
  const pavedRoad = buildSpriteTextureFromImage(atlas.constructionScaffolding, {
    winterRoofSnow: isWinter,
    groundContactAO: false,
  });

  const banditTreasureChest = buildSpriteTextureFromImage(atlas.banditTreasureChest, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const caveEntranceMossy = buildSpriteTextureFromImage(atlas.caveEntranceMossy, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const caveEntranceCrag = buildSpriteTextureFromImage(atlas.caveEntranceCrag, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const mountainCragMossy = buildSpriteTextureFromImage(atlas.mountainCragMossy, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const mountainCragSlate = buildSpriteTextureFromImage(atlas.mountainCragSlate, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });

  const pondCattails = buildSpriteTextureFromImage(atlas.pondCattails, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
  });
  const pondCattailsFrames = buildReedSwayFrames(atlas.pondCattails);

  const pondLilyPads = buildSpriteTextureFromImage(atlas.pondLilyPads, {
    seasonFoliage: season,
    winterRoofSnow: isWinter,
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

  const ancientShrine = buildSpriteTextureFromImage(atlas.ancientShrine, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const waystoneDormant = buildSpriteTextureFromImage(atlas.waystoneDormant, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const waystoneActive = buildSpriteTextureFromImage(atlas.waystoneActive, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const waystoneActiveFrames = buildWaystoneShimmerFrames(atlas.waystoneActive);
  const beehive = buildSpriteTextureFromImage(atlas.beehive, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const terraceRampSE = buildSpriteTextureFromImage(atlas.terraceRampSE, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const terraceRampSW = buildSpriteTextureFromImage(atlas.terraceRampSW, {
    winterRoofSnow: isWinter,
    groundContactAO: true,
  });
  const appleTree = buildSpriteTextureFromImage(atlas.appleTree, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: true,
  });
  const appleTreeEmpty = buildSpriteTextureFromImage(atlas.appleTreeEmpty, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: true,
  });
  const pearTree = buildSpriteTextureFromImage(atlas.pearTree, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: true,
  });
  const pearTreeEmpty = buildSpriteTextureFromImage(atlas.pearTreeEmpty, {
    seasonFoliage: season,
    isEvergreen: false,
    groundContactAO: true,
  });

  // Soft teal rune glows for Ancient Shrines & active Waystones at dusk/night
  const buildTealRuneGlow = (w: number, h: number, cyFrac: number, radius: number, alphaMax: number): Texture => {
    const glow = new PixelBuffer(w, h);
    const cx = Math.round(w * 0.5);
    const cy = Math.round(h * cyFrac);
    for (let y = Math.max(0, cy - radius); y <= Math.min(h - 1, cy + radius); y++) {
      for (let x = Math.max(0, cx - radius); x <= Math.min(w - 1, cx + radius); x++) {
        const d = Math.hypot((x - cx) / radius, (y - cy) / (radius * 1.15));
        if (d >= 1) continue;
        glow.px(x, y, d < 0.3 ? '#92C8C8' : '#528C94', Math.pow(1 - d, 1.7) * alphaMax);
      }
    }
    return glow.toTexture();
  };
  const ancientShrineGlow = buildTealRuneGlow(ancientShrine.width, ancientShrine.height, 0.42, 30, 0.58);
  const waystoneActiveGlow = buildTealRuneGlow(waystoneActive.width, waystoneActive.height, 0.48, 34, 0.78);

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
  const cropMelon: [Texture, Texture, Texture] = [
    buildSpriteTextureFromImage(atlas.cropMelon1, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropMelon2, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropMelon3, { winterRoofSnow: isWinter, groundContactAO: true }),
  ];
  const cropPumpkin: [Texture, Texture, Texture] = [
    buildSpriteTextureFromImage(atlas.cropPumpkin1, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropPumpkin2, { winterRoofSnow: isWinter, groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropPumpkin3, { winterRoofSnow: isWinter, groundContactAO: true }),
  ];
  const cropFrostroot: [Texture, Texture, Texture] = [
    buildSpriteTextureFromImage(atlas.cropFrostroot1, { groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropFrostroot2, { groundContactAO: true }),
    buildSpriteTextureFromImage(atlas.cropFrostroot3, { groundContactAO: true }),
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
      maxCastHeight: 76,
      footprints: [
        {
          kind: 'poly',
          pts: [
            [20, 93],
            [85, 123],
            [150, 93],
            [85, 66],
          ],
          sourceBox: { x0: 16, y0: 0, x1: 156, y1: 126 },
          fillAlpha: 152,
        },
        { kind: 'ellipse', cx: 6, cy: 94, rx: 4, ry: 2.5, fillAlpha: 130, contactOnly: true },
        { kind: 'ellipse', cx: 36, cy: 113, rx: 4, ry: 2.5, fillAlpha: 130, contactOnly: true },
        { kind: 'ellipse', cx: 71, cy: 130, rx: 5, ry: 2.8, fillAlpha: 135, contactOnly: true },
        { kind: 'ellipse', cx: 162, cy: 91, rx: 4, ry: 2.5, fillAlpha: 130, contactOnly: true },
      ],
    }),
    largeTent: buildGroundShadowAsset(atlas.largeTent, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.4,
      sunDy: 0.2,
      maxCastHeight: 92,
      footprints: [
        {
          kind: 'poly',
          pts: [
            [25, 121],
            [111, 164],
            [191, 125],
            [105, 83],
          ],
          sourceBox: { x0: 18, y0: 0, x1: 198, y1: 168 },
          fillAlpha: 154,
        },
        { kind: 'ellipse', cx: 7, cy: 122, rx: 4, ry: 2.5, fillAlpha: 130, contactOnly: true },
        { kind: 'ellipse', cx: 47, cy: 148, rx: 4, ry: 2.5, fillAlpha: 130, contactOnly: true },
        { kind: 'ellipse', cx: 93, cy: 173, rx: 5, ry: 2.8, fillAlpha: 135, contactOnly: true },
        { kind: 'ellipse', cx: 206, cy: 121, rx: 4, ry: 2.5, fillAlpha: 130, contactOnly: true },
      ],
    }),
    constructionScaffolding: buildGroundShadowAsset(atlas.constructionScaffolding, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.38,
      sunDy: 0.2,
      maxCastHeight: 84,
      footprints: [
        {
          kind: 'poly',
          pts: [
            [9, 145],
            [77, 180],
            [183, 136],
            [112, 100],
          ],
          fillAlpha: 132,
        },
      ],
    }),
    smallHouse: buildGroundShadowAsset(atlas.smallHouse, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.18,
      maxCastHeight: 112,
      footprints: [
        {
          kind: 'poly',
          pts: [
            [11, 226],
            [63, 256],
            [123, 249],
            [274, 183],
            [211, 137],
            [60, 191],
          ],
          fillAlpha: 156,
        },
      ],
    }),
    smallHouseT2: buildGroundShadowAsset(atlas.smallHouseT2, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.18,
      maxCastHeight: 168,
      southShadowDepth: 12,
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
    ancientShrine: buildGroundShadowAsset(atlas.ancientShrine, 0.5, 0.88, {
      mode: 'grounded',
      sunDx: 0.4,
      sunDy: 0.22,
      maxCastHeight: 62,
      southShadowDepth: 12,
    }),
    waystoneDormant: buildGroundShadowAsset(atlas.waystoneDormant, 0.5, 0.9, {
      mode: 'grounded',
      sunDx: 0.42,
      sunDy: 0.22,
      maxCastHeight: 68,
      southShadowDepth: 8,
    }),
    waystoneActive: buildGroundShadowAsset(atlas.waystoneActive, 0.5, 0.9, {
      mode: 'grounded',
      sunDx: 0.42,
      sunDy: 0.22,
      maxCastHeight: 68,
      southShadowDepth: 8,
    }),
    beehive: buildGroundShadowAsset(atlas.beehive, 0.5, 0.92, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 34,
      southShadowDepth: 6,
    }),
    terraceRampSE: buildGroundShadowAsset(atlas.terraceRampSE, 0.5, 0.85, {
      mode: 'grounded',
      sunDx: 0.25,
      sunDy: 0.14,
      maxCastHeight: 12,
      southShadowDepth: 4,
    }),
    terraceRampSW: buildGroundShadowAsset(atlas.terraceRampSW, 0.5, 0.85, {
      mode: 'grounded',
      sunDx: 0.25,
      sunDy: 0.14,
      maxCastHeight: 12,
      southShadowDepth: 4,
    }),
    appleTree: buildGroundShadowAsset(atlas.appleTree, 0.5, 0.92, {
      mode: 'canopy',
      sunDx: 0.4,
      sunDy: 0.22,
      maxCastHeight: 74,
      trunkCx: 54,
      trunkCy: 118,
      trunkRx: 12,
      trunkRy: 6,
      canopyRx: 42,
      canopyRy: 20,
      canopyOffsetX: 12,
      canopyOffsetY: -2,
    }),
    appleTreeEmpty: buildGroundShadowAsset(atlas.appleTreeEmpty, 0.5, 0.92, {
      mode: 'canopy',
      sunDx: 0.4,
      sunDy: 0.22,
      maxCastHeight: 74,
      trunkCx: 54,
      trunkCy: 118,
      trunkRx: 12,
      trunkRy: 6,
      canopyRx: 42,
      canopyRy: 20,
      canopyOffsetX: 12,
      canopyOffsetY: -2,
    }),
    pearTree: buildGroundShadowAsset(atlas.pearTree, 0.5, 0.92, {
      mode: 'canopy',
      sunDx: 0.4,
      sunDy: 0.22,
      maxCastHeight: 74,
      trunkCx: 51,
      trunkCy: 116,
      trunkRx: 11,
      trunkRy: 5.5,
      canopyRx: 36,
      canopyRy: 18,
      canopyOffsetX: 10,
      canopyOffsetY: -2,
    }),
    pearTreeEmpty: buildGroundShadowAsset(atlas.pearTreeEmpty, 0.5, 0.92, {
      mode: 'canopy',
      sunDx: 0.4,
      sunDy: 0.22,
      maxCastHeight: 74,
      trunkCx: 51,
      trunkCy: 116,
      trunkRx: 11,
      trunkRy: 5.5,
      canopyRx: 36,
      canopyRy: 18,
      canopyOffsetX: 10,
      canopyOffsetY: -2,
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
    palisadeWall: buildGroundShadowAsset(atlas.palisadeWall, 0.5, 0.804, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 62,
      southShadowDepth: 6,
    }),
    banditGateClosed: buildGroundShadowAsset(atlas.banditGateClosed, 0.5, 0.809, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 82,
      southShadowDepth: 8,
    }),
    banditGateOpen: buildGroundShadowAsset(atlas.banditGateOpen, 0.5, 0.809, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 82,
      southShadowDepth: 8,
    }),
    stoneFortWall: buildGroundShadowAsset(atlas.stoneFortWall, 0.5, 0.795, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 96,
      southShadowDepth: 9,
    }),
    stoneGateClosed: buildGroundShadowAsset(atlas.stoneGateClosed, 0.5, 0.828, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 122,
      southShadowDepth: 10,
    }),
    stoneGateOpen: buildGroundShadowAsset(atlas.stoneGateOpen, 0.5, 0.828, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 122,
      southShadowDepth: 10,
    }),
    watchtower: buildGroundShadowAsset(atlas.watchtower, 0.5, 0.89, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 158,
      southShadowDepth: 11,
    }),
    ballistaTower: buildGroundShadowAsset(atlas.ballistaTower, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 74,
      southShadowDepth: 9,
    }),
    spikeTrap: buildGroundShadowAsset(atlas.spikeTrap, 0.5, 0.82, {
      mode: 'grounded',
      sunDx: 0.22,
      sunDy: 0.14,
      maxCastHeight: 8,
      southShadowDepth: 2,
    }),
    guardPost: buildGroundShadowAsset(atlas.guardPost, 0.31, 0.91, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 78,
      southShadowDepth: 6,
    }),
    blacksmithForge: buildGroundShadowAsset(atlas.blacksmithForge, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 158,
      southShadowDepth: 11,
    }),
    infirmary: buildGroundShadowAsset(atlas.infirmary, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 170,
      southShadowDepth: 12,
    }),
    infirmaryT2: buildGroundShadowAsset(atlas.infirmaryT2, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 184,
      southShadowDepth: 12,
    }),
    granary: buildGroundShadowAsset(atlas.granary, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 148,
      southShadowDepth: 11,
    }),
    timberLonghouse: buildGroundShadowAsset(atlas.timberLonghouse, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 172,
      southShadowDepth: 12,
    }),
    timberLonghouseT2: buildGroundShadowAsset(atlas.timberLonghouseT2, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 184,
      southShadowDepth: 12,
    }),
    pavedRoad: buildGroundShadowAsset(atlas.constructionScaffolding, 0.5, 0.88, {
      mode: 'grounded',
      sunDx: 0.1,
      sunDy: 0.1,
      maxCastHeight: 2,
      southShadowDepth: 1,
    }),
    chickenCoop: buildGroundShadowAsset(atlas.chickenCoop, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 112,
      southShadowDepth: 9,
    }),
    livestockBarn: buildGroundShadowAsset(atlas.livestockBarn, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 172,
      southShadowDepth: 12,
    }),
    livestockBarnT2: buildGroundShadowAsset(atlas.livestockBarnT2, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 184,
      southShadowDepth: 12,
    }),
    horseStable: buildGroundShadowAsset(atlas.horseStable, 0.5, 0.86, {
      mode: 'grounded',
      sunDx: 0.36,
      sunDy: 0.2,
      maxCastHeight: 148,
      southShadowDepth: 11,
    }),
    marketChest: buildGroundShadowAsset(atlas.marketChest, 0.5, 0.84, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 38,
      southShadowDepth: 6,
    }),
    tradeCart: buildGroundShadowAsset(atlas.tradeCart, 0.5, 0.82, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 32,
      southShadowDepth: 6,
    }),
    lakeDock: buildGroundShadowAsset(atlas.lakeDock, 0.5, 0.72, {
      mode: 'grounded',
      sunDx: 0.25,
      sunDy: 0.14,
      maxCastHeight: 16,
      southShadowDepth: 4,
    }),
    lakeDockT2: buildGroundShadowAsset(atlas.lakeDockT2, 0.5, 0.72, {
      mode: 'grounded',
      sunDx: 0.25,
      sunDy: 0.14,
      maxCastHeight: 18,
      southShadowDepth: 4,
    }),
    tradeShip: buildGroundShadowAsset(atlas.tradeShipSE, 0.5, 0.72, {
      mode: 'grounded',
      sunDx: 0.24,
      sunDy: 0.14,
      maxCastHeight: 34,
      southShadowDepth: 5,
    }),
    banditTreasureChest: buildGroundShadowAsset(atlas.banditTreasureChest, 0.5, 0.88, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 24,
      southShadowDepth: 5,
    }),
    caveEntranceMossy: buildGroundShadowAsset(atlas.caveEntranceMossy, 0.5, 0.88, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 88,
      southShadowDepth: 10,
    }),
    caveEntranceCrag: buildGroundShadowAsset(atlas.caveEntranceCrag, 0.5, 0.88, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 96,
      southShadowDepth: 11,
    }),
    mountainCragMossy: buildGroundShadowAsset(atlas.mountainCragMossy, 0.5, 0.88, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 98,
      southShadowDepth: 10,
    }),
    mountainCragSlate: buildGroundShadowAsset(atlas.mountainCragSlate, 0.5, 0.88, {
      mode: 'grounded',
      sunDx: 0.34,
      sunDy: 0.18,
      maxCastHeight: 106,
      southShadowDepth: 12,
    }),
    pondCattails: buildGroundShadowAsset(atlas.pondCattails, 0.5, 0.9, {
      mode: 'grounded',
      sunDx: 0.3,
      sunDy: 0.18,
      maxCastHeight: 20,
      southShadowDepth: 4,
    }),
    pondLilyPads: buildGroundShadowAsset(atlas.pondLilyPads, 0.5, 0.5, {
      mode: 'grounded',
      sunDx: 0.1,
      sunDy: 0.1,
      maxCastHeight: 2,
      southShadowDepth: 1,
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
    smallHouseT2,
    smallHouseT2Glow: buildMeasuredAmberGlow(smallHouseT2.width, smallHouseT2.height, [
      { cx: 224, cy: 132, rx: 22, ry: 20, strength: 0.72 },
      { cx: 64, cy: 160, rx: 20, ry: 20, strength: 0.72 },
      { cx: 140, cy: 172, rx: 24, ry: 22, strength: 0.74 },
    ]),
    timberLonghouse,
    timberLonghouseGlow: buildTimberLonghouseGlow(timberLonghouse.width, timberLonghouse.height),
    timberLonghouseT2,
    timberLonghouseT2Glow: buildMeasuredAmberGlow(timberLonghouseT2.width, timberLonghouseT2.height, [
      { cx: 42, cy: 172, rx: 22, ry: 22, strength: 0.72 },
      { cx: 92, cy: 196, rx: 24, ry: 22, strength: 0.72 },
    ]),
    campfire,
    campfireFrames,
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
    stoneFortWall,
    stoneGateClosed,
    stoneGateOpen,
    watchtower,
    watchtowerFrames,
    watchtowerGlow: buildWatchtowerGlow(watchtower.width, watchtower.height),
    ballistaTower,
    ballistaFrames,
    spikeTrap,
    guardPost,
    guardPostFrames,
    blacksmithForge,
    blacksmithForgeFrames,
    blacksmithForgeGlow: buildBlacksmithForgeGlow(blacksmithForge.width, blacksmithForge.height),
    infirmary,
    infirmaryGlow: buildInfirmaryGlow(infirmary.width, infirmary.height),
    infirmaryT2,
    infirmaryT2Glow: buildMeasuredAmberGlow(infirmaryT2.width, infirmaryT2.height, [
      { cx: 32, cy: 140, rx: 18, ry: 18, strength: 0.7 },
      { cx: 73, cy: 162, rx: 20, ry: 20, strength: 0.7 },
      { cx: 191, cy: 183, rx: 20, ry: 20, strength: 0.7 },
      { cx: 119, cy: 215, rx: 18, ry: 18, strength: 0.68 },
      { cx: 59, cy: 219, rx: 24, ry: 22, strength: 0.78 },
    ]),
    granary,
    pavedRoad,
    chickenCoop,
    livestockBarn,
    livestockBarnT2,
    horseStable,
    marketChest,
    tradeCart,
    tradeShip,
    tradeShipFrames,
    lakeDock,
    lakeDockT2,
    lakeDockT2Glow: buildMeasuredAmberGlow(lakeDockT2.width, lakeDockT2.height, [
      { cx: 118, cy: 25, rx: 24, ry: 24, strength: 0.85 },
    ]),
    banditTreasureChest,
    caveEntranceMossy,
    caveEntranceCrag,
    mountainCragMossy,
    mountainCragSlate,
    pondCattails,
    pondCattailsFrames,
    pondLilyPads,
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
    ancientShrine,
    ancientShrineGlow,
    waystoneDormant,
    waystoneActive,
    waystoneActiveFrames,
    waystoneActiveGlow,
    beehive,
    terraceRampSE,
    terraceRampSW,
    appleTree,
    appleTreeEmpty,
    pearTree,
    pearTreeEmpty,
    soilDry,
    soilWet,
    cropSeeded,
    cropTurnip,
    cropWheat,
    cropCarrot,
    cropMelon,
    cropPumpkin,
    cropFrostroot,
    droppedPack,
    groundLightPool: buildGroundLightPool(),
    canopyDapple: buildCanopyDappleTexture(),
    meadowGrassTufts: buildMeadowGrassTuftTextures(season, false),
    mossGrassTufts: buildMeadowGrassTuftTextures(season, true),
    shadows,
  };
}
