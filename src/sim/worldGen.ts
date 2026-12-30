import type { CaveEntranceSpec } from './caveGen';
import type { WorldPoiDef } from './worldMapState';
import { generateBanditCampsAndFortresses } from './worldgen/banditCamps';
import { generateElevationTerraces } from './worldgen/biomes';
import {
  generateCavesAndMountainRidges,
  generateDecorAndSanitizeSpawns,
  generateResourceAndWildlifeZones,
} from './worldgen/cavesAndDecor';
import { generateNeighboringCities } from './worldgen/cities';
import { generateExplorationFeatures } from './worldgen/exploration';
import { generateWildLivestockGlades } from './worldgen/livestock';
import {
  buildCurvedRoad,
  compassLabelFromScreen,
  hashSeedString,
  makeOceanWaterBody,
  makeWaterBody,
  normalizeWorldSeed,
  roundHalf,
  sampleOceanCoastShiftPx,
  screenOffsetToTile,
  SeededRng,
  tileToScreenOffset,
} from './worldgen/math';
import {
  DEFAULT_WORLD_HEIGHT,
  DEFAULT_WORLD_WIDTH,
  normalizeWorldGenTuning,
  WORLD_GEN_VERSION,
  WORLD_SIZE_PRESETS,
  type BlueprintPropSpec,
  type CaptiveSpawnSpec,
  type ClearingPadSpec,
  type ElevationTerraceSpec,
  type EnemySpawnSpec,
  type ExclusionBox,
  type ExclusionCircle,
  type FortressGateSpec,
  type FortressOutlineSpec,
  type GeneratedWorldBlueprint,
  type LootChestSpec,
  type MeadowGladeSpec,
  type NeighborCitySpec,
  type RecipeShrineSpec,
  type RectPadSpec,
  type WallColliderRect,
  type WaterBodySpec,
  type WildWaystoneSpec,
  type WorldGenContext,
  type WorldGenTuning,
  type WorldRoadSegment,
  type WorldSizePreset,
} from './worldgen/types';

export * from './worldgen/types';
export { BIOME_DEFS, sampleBiomeAt, sampleElevationAt } from './worldgen/biomes';
export {
  createRandomWorldSeed,
  normalizeWorldSeed,
  hashSeedString,
  SeededRng,
  sampleProceduralWaterAt,
} from './worldgen/math';

/**
 * Deterministically builds a complete, playable, non-overlapping `GeneratedWorldBlueprint`
 * for any seed string and size preset (`standard`, `large`, `huge`)!
 */
export function generateWorldBlueprint(
  seedInput: string,
  widthOrPreset: number | WorldSizePreset = DEFAULT_WORLD_WIDTH,
  heightOrTuning: number | Partial<WorldGenTuning> = DEFAULT_WORLD_HEIGHT,
  tuningArg?: Partial<WorldGenTuning>,
): GeneratedWorldBlueprint {
  const sizePreset: WorldSizePreset =
    typeof widthOrPreset === 'string'
      ? widthOrPreset
      : widthOrPreset >= 280
        ? 'huge'
        : widthOrPreset >= 220
          ? 'large'
          : 'standard';
  const presetCfg = WORLD_SIZE_PRESETS[sizePreset];
  const width = typeof widthOrPreset === 'string' ? presetCfg.width : widthOrPreset;
  const height =
    typeof widthOrPreset === 'string'
      ? presetCfg.height
      : typeof heightOrTuning === 'number'
        ? heightOrTuning
        : presetCfg.height;
  const tuning = normalizeWorldGenTuning(typeof heightOrTuning === 'object' ? heightOrTuning : tuningArg);

  const seed = normalizeWorldSeed(seedInput);
  const seedHash = hashSeedString(seed);
  const rng = new SeededRng(seedHash);

  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);

  // 1. Guaranteed Safe Central Camp + Variable-Shape/Size Camp Pond
  const campPondScale = rng.range(0.85, 1.28);
  const pondClearDist = 6.2 + campPondScale * 2.1;
  const pondDirAngles = [Math.PI * 0.14, -Math.PI * 0.16, Math.PI * 0.48, Math.PI * 0.82];
  const pondAngle = rng.pick(pondDirAngles) + rng.range(-0.14, 0.14);
  const pondCenterTx = roundHalf(cx + Math.cos(pondAngle) * pondClearDist);
  const pondCenterTy = roundHalf(cy + Math.sin(pondAngle) * pondClearDist);

  const waterBodies: WaterBodySpec[] = [];
  const campPond = makeWaterBody(rng, 'camp-pond', 'Highland Forest Pond', 'pond', pondCenterTx, pondCenterTy, campPondScale);
  waterBodies.push(campPond);

  // 1b. Procedural Highland Ocean Coastline bordering one outer edge of the valley
  const oceanBody = makeOceanWaterBody(rng, cx, cy, seedHash, presetCfg.halfSpanX, presetCfg.halfSpanY);
  const ocean = oceanBody.ocean!;
  waterBodies.push(oceanBody);

  const isSafeFromOcean = (tx: number, ty: number, inlandPadPx = 110): boolean => {
    const { dxScr, dyScr } = tileToScreenOffset(cx, cy, tx, ty);
    const alongPx = ocean.side === 'south' ? dxScr : dyScr;
    const shift = sampleOceanCoastShiftPx(ocean, alongPx, tx, ty, seedHash);
    if (ocean.side === 'south') return dyScr < ocean.baseOffsetPx + shift - inlandPadPx;
    if (ocean.side === 'east') return dxScr < ocean.baseOffsetPx + shift - inlandPadPx;
    return dxScr > ocean.baseOffsetPx - shift + inlandPadPx;
  };

  const placedAnchors: Array<{ tx: number; ty: number; radius: number }> = [
    { tx: cx, ty: cy, radius: 20.5 },
    { tx: campPond.centerTx, ty: campPond.centerTy, radius: campPond.boundRadius + 4.0 },
    { tx: ocean.villageCoveTx, ty: ocean.villageCoveTy, radius: 9.5 },
  ];

  const registerAnchor = (tx: number, ty: number, radius: number): void => {
    placedAnchors.push({ tx, ty, radius });
  };

  const getAnchorClearance = (tx: number, ty: number, selfRadius: number): number => {
    let minClear = Infinity;
    for (const a of placedAnchors) {
      const c = Math.hypot(tx - a.tx, ty - a.ty) - (a.radius + selfRadius);
      if (c < minClear) minClear = c;
    }
    return minClear;
  };

  const defMarginX = presetCfg.maxRxScr + 80;
  const defMarginY = presetCfg.maxRyScr + 40;
  const isInsidePlayableScreen = (
    tx: number,
    ty: number,
    marginX = defMarginX,
    marginY = defMarginY,
    oceanPadPx = 185,
  ): boolean => {
    if (tx < 18 || ty < 18 || tx > width - 18 || ty > height - 18) return false;
    const { dxScr, dyScr } = tileToScreenOffset(cx, cy, tx, ty);
    if (Math.abs(dxScr) > marginX || Math.abs(dyScr) > marginY) return false;
    return isSafeFromOcean(tx, ty, oceanPadPx);
  };

  const isDryFromWaterBodies = (tx: number, ty: number, pad = 2.0): boolean => {
    for (const wb of waterBodies) {
      if (wb.kind === 'ocean') continue;
      if (Math.hypot(tx - wb.centerTx, ty - wb.centerTy) < wb.boundRadius + pad) return false;
    }
    return true;
  };

  const placeInSector = (
    angleCenter: number,
    angleSpread: number,
    minNormR: number,
    maxNormR: number,
    selfRadius: number,
    snapInt = false,
  ): { tx: number; ty: number; dxScr: number; dyScr: number } => {
    const maxRxScr = presetCfg.maxRxScr;
    const maxRyScr = presetCfg.maxRyScr;
    // Pass 1: strict sector angle, water-free, full anchor clearance
    for (let attempt = 0; attempt < 120; attempt++) {
      const angle = angleCenter + rng.range(-angleSpread, angleSpread);
      const rNorm = rng.range(minNormR, maxNormR);
      const raw = screenOffsetToTile(cx, cy, Math.cos(angle) * maxRxScr * rNorm, Math.sin(angle) * maxRyScr * rNorm);
      const tx = snapInt ? Math.round(raw.tx) : roundHalf(raw.tx);
      const ty = snapInt ? Math.round(raw.ty) : roundHalf(raw.ty);
      if (!isInsidePlayableScreen(tx, ty, defMarginX, defMarginY, 140 + selfRadius * 12)) continue;
      if (!isDryFromWaterBodies(tx, ty, selfRadius * 0.35 + 1.5)) continue;
      if (placedAnchors.some((a) => Math.hypot(tx - a.tx, ty - a.ty) < a.radius + selfRadius)) continue;
      placedAnchors.push({ tx, ty, radius: selfRadius });
      const scr = tileToScreenOffset(cx, cy, tx, ty);
      return { tx, ty, dxScr: scr.dxScr, dyScr: scr.dyScr };
    }
    // Pass 2: full 360-degree ring with slight radial slack
    for (let attempt = 0; attempt < 80; attempt++) {
      const angle = angleCenter + rng.range(-Math.PI, Math.PI);
      const rNorm = rng.range(Math.max(0.32, minNormR * 0.9), 0.9);
      const raw = screenOffsetToTile(cx, cy, Math.cos(angle) * maxRxScr * rNorm, Math.sin(angle) * maxRyScr * rNorm);
      const tx = snapInt ? Math.round(raw.tx) : roundHalf(raw.tx);
      const ty = snapInt ? Math.round(raw.ty) : roundHalf(raw.ty);
      if (!isInsidePlayableScreen(tx, ty, defMarginX, defMarginY, 140 + selfRadius * 12)) continue;
      if (!isDryFromWaterBodies(tx, ty, 2.0)) continue;
      if (placedAnchors.some((a) => Math.hypot(tx - a.tx, ty - a.ty) < a.radius + selfRadius * 0.9)) continue;
      placedAnchors.push({ tx, ty, radius: selfRadius });
      const scr = tileToScreenOffset(cx, cy, tx, ty);
      return { tx, ty, dxScr: scr.dxScr, dyScr: scr.dyScr };
    }
    // Final deterministic grid-sweep maximizing minimum clearance across all anchors
    let bestTx = cx + 32;
    let bestTy = cy - 22;
    let bestClear = -Infinity;
    for (let gy = 20; gy <= height - 20; gy += 6) {
      for (let gx = 20; gx <= width - 20; gx += 6) {
        const tx = snapInt ? Math.round(gx) : roundHalf(gx);
        const ty = snapInt ? Math.round(gy) : roundHalf(gy);
        if (!isInsidePlayableScreen(tx, ty, defMarginX, defMarginY, 140 + selfRadius * 12)) continue;
        if (!isDryFromWaterBodies(tx, ty, 2.0)) continue;
        if (Math.hypot(tx - cx, ty - cy) < 20.5 + selfRadius) continue;
        const clear = getAnchorClearance(tx, ty, selfRadius);
        if (clear > bestClear) {
          bestClear = clear;
          bestTx = tx;
          bestTy = ty;
        }
      }
    }
    placedAnchors.push({ tx: bestTx, ty: bestTy, radius: selfRadius });
    const scr = tileToScreenOffset(cx, cy, bestTx, bestTy);
    return { tx: bestTx, ty: bestTy, dxScr: scr.dxScr, dyScr: scr.dyScr };
  };

  // 2. Outer-World Procedural Ponds & Highland Lakes (tuned by waterAbundance)
  const baseRotation = rng.range(0, Math.PI * 2);
  const lakeRoll = rng.next();
  const greatLakeChance =
    tuning.waterAbundance === 'low' ? 0.4 : tuning.waterAbundance === 'high' ? 0.92 : 0.72;
  const spawnGreatLake = lakeRoll < greatLakeChance;
  const outerWaterCount =
    tuning.waterAbundance === 'low'
      ? rng.int(0, 1)
      : tuning.waterAbundance === 'high'
        ? rng.int(2, 3)
        : rng.int(1, 2);

  const pois: WorldPoiDef[] = [
    {
      id: 'forest_camp',
      name: 'Forest Clearing Camp',
      description: 'Your safe frontier starting camp, hearth, and growing village center.',
      category: 'settlement',
      tx: cx - 1.2,
      ty: cy - 1.0,
      discoverRadius: 11.0,
      discoveredByDefault: true,
    },
    {
      id: 'forest_pond',
      name: campPondScale > 1.12 ? 'Wide Highland Pond' : 'Highland Forest Pond',
      description: 'Organic spring-fed woodland pond — refill your Watering Can along its pebbled shore.',
      category: 'landmark',
      tx: campPond.centerTx,
      ty: campPond.centerTy,
      discoverRadius: Math.max(8.0, campPond.boundRadius + 3.5),
    },
    {
      id: 'poi-ocean-coast',
      name: `${ocean.side === 'south' ? 'Southern' : ocean.side === 'east' ? 'Eastern' : 'Western'} Ocean Cove`,
      description: 'Open Highland Ocean shore — build a Timber Lake Dock & Coastal Merchant Ship to launch sea trade routes!',
      category: 'landmark',
      tx: ocean.villageCoveTx,
      ty: ocean.villageCoveTy,
      discoverRadius: 12.0,
    },
  ];

  for (let wi = 0; wi < outerWaterCount; wi++) {
    const isLake = wi === 0 && spawnGreatLake;
    const wScale = isLake ? rng.range(1.05, 1.42) : rng.range(0.95, 1.35);
    const estR = isLake ? 13.5 * wScale : 6.2 * wScale;
    const angle = baseRotation + (wi === 0 ? Math.PI * 0.72 : Math.PI * 1.62);
    const loc = placeInSector(angle, 0.4, isLake ? 0.5 : 0.42, isLake ? 0.78 : 0.76, estR + 2.5, false);
    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);
    const wName = isLake ? `${dir} Highland Lake` : `${dir} Woodland Pond`;
    const body = makeWaterBody(rng, `water-${wi + 1}`, wName, isLake ? 'lake' : 'pond', loc.tx, loc.ty, wScale);
    waterBodies.push(body);
    if (body.boundRadius + 3.5 > estR + 2.5) {
      registerAnchor(body.centerTx, body.centerTy, body.boundRadius + 3.5);
    }
    pois.push({
      id: `poi-water-${wi + 1}`,
      name: wName,
      description: isLake
        ? 'Expansive deep Highland lake with rocky coves — prime waters for Lake Docks, Rowboats, Salmon & Pike!'
        : 'Secluded spring-fed pond tucked deep in the timberlands — great for shoreline fishing & Rowboats.',
      category: 'landmark',
      tx: body.centerTx,
      ty: body.centerTy,
      discoverRadius: Math.max(9.0, body.boundRadius + 3.5),
    });
  }

  // 3. Bandit Camp Count & Shared Builder Context (tuned by banditDensity)
  const totalBanditCamps =
    tuning.banditDensity === 'low'
      ? rng.int(3, 4)
      : tuning.banditDensity === 'high'
        ? rng.int(6, 9)
        : rng.int(4, 7);
  const primaryIsStoneFort = rng.next() < 0.62;
  const hasSecondaryFort = totalBanditCamps >= 6 && rng.next() < 0.65;
  const secondaryIsStone = hasSecondaryFort && (!primaryIsStoneFort || rng.next() < 0.45);
  const raiderCampCount = Math.max(2, totalBanditCamps - 1 - (hasSecondaryFort ? 2 : 1));

  const structureProps: BlueprintPropSpec[] = [
    {
      id: 'camp-tent',
      kind: 'campTent',
      tx: cx - 3.2,
      ty: cy - 3.2,
      anchorX: 0.48,
      anchorY: 0.92,
      depthBias: 110,
      occluder: true,
      occludeBox: { dx: -80, dy: -118, w: 160, h: 96 },
    },
    { id: 'camp-fire', kind: 'campfire', tx: cx + 0.8, ty: cy - 0.2, anchorX: 0.5, anchorY: 0.92, depthBias: 24 },
    { id: 'camp-supplies', kind: 'campSupplies', tx: cx - 6.0, ty: cy - 1.2, anchorX: 0.5, anchorY: 0.92 },
    { id: 'camp-bench', kind: 'campBench', tx: cx - 2.4, ty: cy + 2.4, anchorX: 0.5, anchorY: 0.92 },
    { id: 'town-task-board', kind: 'townTaskBoard', tx: cx + 2.2, ty: cy - 3.4, anchorX: 0.5, anchorY: 0.92, depthBias: 18 },
  ];
  const decorProps: BlueprintPropSpec[] = [];
  const wallRects: WallColliderRect[] = [];
  const gates: FortressGateSpec[] = [];
  const fortressOutlines: FortressOutlineSpec[] = [];
  const roads: WorldRoadSegment[] = [...buildCurvedRoad(rng, cx, cy, ocean.villageCoveTx, ocean.villageCoveTy, 1.0, 0.1)];
  const meadowGlades: MeadowGladeSpec[] = [];
  const clearingPads: ClearingPadSpec[] = [{ cx: ocean.villageCoveTx, cy: ocean.villageCoveTy, rx: 5.5, ry: 4.5, stoneCore: false }];
  const rectPads: RectPadSpec[] = [];
  const treeExclusionCircles: ExclusionCircle[] = [
    { cx: cx + 1.0, cy: cy + 0.6, rx: 12.6, ry: 10.8 },
    { cx: ocean.villageCoveTx, cy: ocean.villageCoveTy, rx: 7.5, ry: 6.5 },
    ...waterBodies
      .filter((wb) => wb.kind !== 'ocean')
      .map((wb) => ({ cx: wb.centerTx, cy: wb.centerTy, rx: wb.boundRadius + 1.4, ry: wb.boundRadius + 1.4 })),
  ];
  const treeExclusionBoxes: ExclusionBox[] = [];
  const enemySpawns: EnemySpawnSpec[] = [];
  const wildAnimalSpawns: import('./worldgen/types').WildAnimalSpawnSpec[] = [];
  const lootChests: LootChestSpec[] = [];
  const captiveSpawns: CaptiveSpawnSpec[] = [];
  const caveEntrances: CaveEntranceSpec[] = [];
  const neighborCities: NeighborCitySpec[] = [];
  const terraces: ElevationTerraceSpec[] = [];
  const shrines: RecipeShrineSpec[] = [];
  const wildWaystones: WildWaystoneSpec[] = [];

  const ctx: WorldGenContext = {
    seed,
    seedHash,
    width,
    height,
    cx,
    cy,
    sizePreset,
    tuning,
    rng,
    baseRotation,
    waterBodies,
    ocean,
    pois,
    structureProps,
    decorProps,
    wallRects,
    gates,
    fortressOutlines,
    roads,
    meadowGlades,
    clearingPads,
    rectPads,
    treeExclusionCircles,
    treeExclusionBoxes,
    enemySpawns,
    wildAnimalSpawns,
    lootChests,
    captiveSpawns,
    caveEntrances,
    neighborCities,
    terraces,
    shrines,
    wildWaystones,
    isInsidePlayableScreen,
    placeInSector,
    registerAnchor,
    getAnchorClearance,
  };

  // Sections 3, 4, 4B, 5, 6 in exact deterministic RNG order!
  generateNeighboringCities(ctx);
  const { captiveTx, captiveTy, ironRidge, timberGlade } = generateBanditCampsAndFortresses(
    ctx,
    primaryIsStoneFort,
    hasSecondaryFort,
    secondaryIsStone,
    raiderCampCount,
  );
  const zones = generateResourceAndWildlifeZones(ctx, ironRidge, timberGlade);
  generateCavesAndMountainRidges(ctx);
  generateWildLivestockGlades(ctx);
  generateElevationTerraces(ctx);
  generateExplorationFeatures(ctx);
  const { sanitizedEnemySpawns, safeCaptive } = generateDecorAndSanitizeSpawns(
    ctx,
    ironRidge,
    timberGlade,
    zones,
    captiveTx,
    captiveTy,
  );
  const elaraSpec: CaptiveSpawnSpec = {
    id: 'villager-elara',
    name: 'Elara',
    tx: safeCaptive.tx,
    ty: safeCaptive.ty,
    gender: 'female',
    traitId: 'green_thumb',
  };
  const allCaptives: CaptiveSpawnSpec[] = [elaraSpec, ...captiveSpawns];

  return {
    seed,
    seedHash,
    genVersion: WORLD_GEN_VERSION,
    sizePreset,
    tuning,
    width,
    height,
    centerTx: cx,
    centerTy: cy,
    pondTile: { tx: campPond.centerTx, ty: campPond.centerTy },
    waterBodies,
    ocean,
    gates,
    fortressOutlines,
    banditCampCount: totalBanditCamps,
    hasStoneFortress: primaryIsStoneFort || secondaryIsStone,
    safeCampRadius: 10.5,
    meadowGlades,
    roads,
    clearingPads,
    rectPads,
    wallRects,
    treeExclusionCircles,
    treeExclusionBoxes,
    structureProps,
    decorProps,
    enemySpawns: sanitizedEnemySpawns,
    wildAnimalSpawns,
    lootChests,
    captiveSpawn: elaraSpec,
    captiveSpawns: allCaptives,
    caveEntrances,
    neighborCities,
    terraces,
    shrines,
    wildWaystones,
    pois,
  };
}
