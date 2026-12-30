import { getCaveBiomeForTier, type CaveTier } from '../caveGen';
import { buildCurvedRoad, compassLabelFromScreen, sampleProceduralWaterAt } from './math';
import { isPropSpotClear, PROP_SPACING_RADIUS } from './spacing';
import type { EnemySpawnSpec, PlacedSectorPoint, WorldGenContext, WorldPropKind } from './types';

export interface WildlifeZones {
  readonly boarHollow: PlacedSectorPoint;
  readonly wolfThicketA: PlacedSectorPoint;
  readonly wolfThicketB: PlacedSectorPoint;
  readonly boarGladeB: PlacedSectorPoint;
}

/**
 * Generates Section 4: Resource Outcrops (Iron Ridge, Timber Glade) & Wildlife Territories.
 */
export function generateResourceAndWildlifeZones(
  ctx: WorldGenContext,
  ironRidge: PlacedSectorPoint,
  timberGlade: PlacedSectorPoint,
): WildlifeZones {
  const { rng, baseRotation, placeInSector, meadowGlades, treeExclusionCircles, enemySpawns, pois } = ctx;
  void rng;

  const boarHollow = placeInSector(baseRotation + Math.PI * 0.28, 0.36, 0.42, 0.68, 8.5, false);
  const wolfThicketA = placeInSector(baseRotation + Math.PI * 0.82, 0.36, 0.44, 0.68, 8.5, false);
  const wolfThicketB = placeInSector(baseRotation + Math.PI * 1.28, 0.36, 0.42, 0.66, 8.5, false);
  const boarGladeB = placeInSector(baseRotation + Math.PI * 1.78, 0.36, 0.42, 0.66, 8.5, false);

  meadowGlades.push(
    { cx: timberGlade.tx, cy: timberGlade.ty, rx: 7.5, ry: 6.5 },
    { cx: ironRidge.tx, cy: ironRidge.ty, rx: 7.5, ry: 6.5 },
    { cx: wolfThicketB.tx, cy: wolfThicketB.ty, rx: 6.8, ry: 6.0 },
    { cx: boarGladeB.tx, cy: boarGladeB.ty, rx: 6.4, ry: 5.8 },
  );
  treeExclusionCircles.push(
    { cx: timberGlade.tx, cy: timberGlade.ty, rx: 6.2, ry: 5.4 },
    { cx: ironRidge.tx, cy: ironRidge.ty, rx: 6.5, ry: 5.4 },
    { cx: boarHollow.tx, cy: boarHollow.ty, rx: 4.2, ry: 4.2 },
    { cx: wolfThicketA.tx, cy: wolfThicketA.ty, rx: 4.0, ry: 4.0 },
    { cx: wolfThicketB.tx, cy: wolfThicketB.ty, rx: 4.2, ry: 4.2 },
    { cx: boarGladeB.tx, cy: boarGladeB.ty, rx: 3.8, ry: 3.8 },
  );

  const wildCount = ctx.tuning.wildlifeAbundance;
  enemySpawns.push(
    { id: 'boar-west-1', kind: 'wild_boar', tx: timberGlade.tx, ty: timberGlade.ty - 0.5 },
    { id: 'boar-nw-1', kind: 'wild_boar', tx: boarHollow.tx, ty: boarHollow.ty },
    { id: 'wolf-se-1', kind: 'highland_wolf', tx: wolfThicketA.tx, ty: wolfThicketA.ty },
    { id: 'wolf-south-1', kind: 'highland_wolf', tx: wolfThicketB.tx, ty: wolfThicketB.ty },
  );
  if (wildCount !== 'low') {
    enemySpawns.push(
      { id: 'boar-nw-2', kind: 'wild_boar', tx: boarHollow.tx - 2.2, ty: boarHollow.ty + 2.4 },
      { id: 'boar-sw-1', kind: 'wild_boar', tx: boarGladeB.tx, ty: boarGladeB.ty },
      { id: 'wolf-south-2', kind: 'highland_wolf', tx: wolfThicketB.tx + 2.6, ty: wolfThicketB.ty + 1.8 },
      { id: 'wolf-east-1', kind: 'highland_wolf', tx: ironRidge.tx + 0.5, ty: ironRidge.ty - 0.5 },
    );
  }
  if (wildCount === 'high') {
    enemySpawns.push(
      { id: 'boar-sw-2', kind: 'wild_boar', tx: boarGladeB.tx + 2.4, ty: boarGladeB.ty - 1.6 },
      { id: 'wolf-se-2', kind: 'highland_wolf', tx: wolfThicketA.tx - 2.2, ty: wolfThicketA.ty + 1.8 },
      { id: 'boar-west-2', kind: 'wild_boar', tx: timberGlade.tx - 2.2, ty: timberGlade.ty + 1.6 },
    );
  }

  pois.push(
    {
      id: 'iron_ridge_east',
      name: `${compassLabelFromScreen(ironRidge.dxScr, ironRidge.dyScr)} Iron Ridge`,
      description: 'Rich hematite-veined ironstone boulders & highland limestone outcrops.',
      category: 'resource',
      tx: ironRidge.tx,
      ty: ironRidge.ty,
      discoverRadius: 8.5,
    },
    {
      id: 'western_timber_glade',
      name: `${compassLabelFromScreen(timberGlade.dxScr, timberGlade.dyScr)} Timber Glade`,
      description: 'Lush sunlit clearing rich with berries, timber, and foraging Wild Boars.',
      category: 'wildlife',
      tx: timberGlade.tx,
      ty: timberGlade.ty,
      discoverRadius: 8.5,
    },
    {
      id: 'boar_woods_nw',
      name: `${compassLabelFromScreen(boarHollow.dxScr, boarHollow.dyScr)} Boar Hollow`,
      description: 'Highland pine thicket patrolled by territorial Wild Boars.',
      category: 'wildlife',
      tx: boarHollow.tx,
      ty: boarHollow.ty,
      discoverRadius: 8.5,
    },
    {
      id: 'wolf_woods_se',
      name: `${compassLabelFromScreen(wolfThicketA.dxScr, wolfThicketA.dyScr)} Deep Pines`,
      description: 'Swift Highland Wolves prowl the deep pine trails here.',
      category: 'wildlife',
      tx: wolfThicketA.tx,
      ty: wolfThicketA.ty,
      discoverRadius: 8.5,
    },
    {
      id: 'wolf_woods_south',
      name: `${compassLabelFromScreen(wolfThicketB.dxScr, wolfThicketB.dyScr)} Wolf Glade`,
      description: 'Shaded woodland clearing hunted by a pack of Highland Wolves.',
      category: 'wildlife',
      tx: wolfThicketB.tx,
      ty: wolfThicketB.ty,
      discoverRadius: 8.5,
    },
  );

  return { boarHollow, wolfThicketA, wolfThicketB, boarGladeB };
}

/**
 * Generates Section 4B: 3–5 Enterable Procedural Cave Outcroppings nestled inside
 * crescent Highland Mountain Ridges with dynamic World Map POIs & Permanent Ore Seams.
 */
export function generateCavesAndMountainRidges(ctx: WorldGenContext): void {
  const {
    seed,
    cx,
    cy,
    rng,
    baseRotation,
    placeInSector,
    clearingPads,
    treeExclusionCircles,
    roads,
    structureProps,
    caveEntrances,
    pois,
  } = ctx;

  const caveCount =
    ctx.tuning.caveDensity === 'low'
      ? rng.int(2, 3)
      : ctx.tuning.caveDensity === 'high'
        ? rng.int(5, 7)
        : rng.int(3, 5);
  const tierPool: readonly CaveTier[] = ['mossy_grotto', 'winding_mine', 'crystal_cavern', 'abyssal_depths'];
  const seamRolls: boolean[] = [];

  for (let ci = 0; ci < caveCount; ci++) {
    const isStarterGrotto = ci === 0;
    const tier: CaveTier = isStarterGrotto
      ? 'mossy_grotto'
      : ci === 1
        ? rng.next() < 0.5
          ? 'abyssal_depths'
          : 'crystal_cavern'
        : ci === 2
          ? 'winding_mine'
          : rng.pick(tierPool);
    const biome = getCaveBiomeForTier(tier);
    const propKind: 'caveEntranceMossy' | 'caveEntranceCrag' =
      tier === 'crystal_cavern' || tier === 'abyssal_depths'
        ? 'caveEntranceCrag'
        : isStarterGrotto
          ? 'caveEntranceMossy'
          : rng.next() < 0.5
            ? 'caveEntranceCrag'
            : 'caveEntranceMossy';
    const seamChance =
      tier === 'abyssal_depths' ? 1.0 : tier === 'crystal_cavern' ? 0.85 : tier === 'winding_mine' ? 0.7 : 0.5;
    seamRolls.push(rng.next() < seamChance);

    const caveAngle = baseRotation + Math.PI * 0.16 + (ci / caveCount) * Math.PI * 2;
    const loc = placeInSector(
      caveAngle,
      0.42,
      isStarterGrotto ? 0.34 : 0.52,
      isStarterGrotto ? 0.5 : 0.84,
      13.5,
      false,
    );
    const caveId = `cave-${ci + 1}`;
    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);
    const caveName =
      tier === 'abyssal_depths'
        ? `${dir} Abyssal Depths`
        : tier === 'crystal_cavern'
          ? `${dir} Crystal Cavern`
          : tier === 'winding_mine'
            ? `${dir} Silver Vein Mine`
            : `${dir} Mossy Grotto`;
    const exitReturnTx = Math.round((loc.tx + 1.6) * 10) / 10;
    const exitReturnTy = Math.round((loc.ty + 1.6) * 10) / 10;

    clearingPads.push({ cx: loc.tx + 1.8, cy: loc.ty + 1.8, rx: 3.3, ry: 3.0, stoneCore: true });
    treeExclusionCircles.push({ cx: loc.tx - 0.6, cy: loc.ty - 0.6, rx: 7.4, ry: 7.4 });
    roads.push(...buildCurvedRoad(rng, cx, cy, exitReturnTx, exitReturnTy, 0, 0.14));

    const ridgeKind: 'mountainCragMossy' | 'mountainCragSlate' =
      propKind === 'caveEntranceCrag' ? 'mountainCragSlate' : 'mountainCragMossy';
    const ridgeOcclude =
      ridgeKind === 'mountainCragSlate'
        ? { dx: -96, dy: -136, w: 192, h: 108 }
        : { dx: -92, dy: -124, w: 184, h: 98 };

    structureProps.push(
      {
        id: `${caveId}-ridge-center`,
        kind: ridgeKind,
        tx: loc.tx - 1.5,
        ty: loc.ty - 1.5,
        anchorX: 0.5,
        anchorY: 0.88,
        depthBias: 95,
        occluder: true,
        occludeBox: ridgeOcclude,
      },
      {
        id: `${caveId}-ridge-left`,
        kind: ridgeKind,
        tx: loc.tx - 2.35,
        ty: loc.ty - 0.45,
        anchorX: 0.5,
        anchorY: 0.88,
        flipX: true,
        depthBias: 95,
        occluder: true,
        occludeBox: ridgeOcclude,
      },
      {
        id: `${caveId}-ridge-right`,
        kind: ridgeKind,
        tx: loc.tx - 0.45,
        ty: loc.ty - 2.35,
        anchorX: 0.5,
        anchorY: 0.88,
        depthBias: 95,
        occluder: true,
        occludeBox: ridgeOcclude,
      },
    );
    if (tier === 'crystal_cavern' || tier === 'abyssal_depths') {
      structureProps.push({
        id: `${caveId}-ridge-summit`,
        kind: ridgeKind,
        tx: loc.tx - 2.6,
        ty: loc.ty - 2.5,
        anchorX: 0.5,
        anchorY: 0.88,
        depthBias: 85,
        occluder: true,
        occludeBox: ridgeOcclude,
      });
    }

    structureProps.push({
      id: caveId,
      kind: propKind,
      tx: loc.tx,
      ty: loc.ty,
      anchorX: 0.5,
      anchorY: 0.88,
      depthBias: 110,
      occluder: true,
      occludeBox:
        propKind === 'caveEntranceCrag'
          ? { dx: -92, dy: -136, w: 184, h: 102 }
          : { dx: -90, dy: -128, w: 180, h: 96 },
    });

    caveEntrances.push({
      id: caveId,
      name: caveName,
      tier,
      biome,
      caveSeed: `${seed}:${caveId}`,
      propKind,
      tx: loc.tx,
      ty: loc.ty,
      exitReturnTx,
      exitReturnTy,
      hasPermanentSeam: seamRolls[ci],
    });

    pois.push({
      id: `poi-${caveId}`,
      name: caveName,
      description:
        tier === 'abyssal_depths'
          ? 'Sprawling subterranean labyrinth with dual Vaults, Crystal/Gold veins, and a Permanent Ore Seam!'
          : tier === 'crystal_cavern'
            ? 'Expansive crag cavern rich with Glowing Highland Crystals, Gold & dual Vaults.'
            : tier === 'winding_mine'
              ? 'Twisting subterranean mine yielding Silver, Gold, and rare Crystals guarded by Goblins & Spiders.'
              : 'Cozy mossy hillside grotto near camp with Silver & Iron veins guarded by Slimes & Goblins.',
      category: 'cave',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: 9.5,
    });
  }

  if (caveEntrances.length > 0 && !caveEntrances.some((c) => c.hasPermanentSeam)) {
    const lastIdx = caveEntrances.length - 1;
    caveEntrances[lastIdx] = { ...caveEntrances[lastIdx], hasPermanentSeam: true };
  }
}

/**
 * Generates Section 5 (cave foothills, starter rim resources, shoreline cattails/lilies)
 * and Section 6 (final spawn safety sanitizer).
 */
export function generateDecorAndSanitizeSpawns(
  ctx: WorldGenContext,
  ironRidge: PlacedSectorPoint,
  timberGlade: PlacedSectorPoint,
  zones: WildlifeZones,
  captiveTx: number,
  captiveTy: number,
): { sanitizedEnemySpawns: EnemySpawnSpec[]; safeCaptive: { tx: number; ty: number } } {
  const {
    seedHash,
    width,
    height,
    cx,
    cy,
    rng,
    waterBodies,
    caveEntrances,
    decorProps,
    structureProps,
    wallRects,
    enemySpawns,
    isInsidePlayableScreen,
  } = ctx;

  let decorCounter = 0;

  const tryAddDecor = (
    kind: WorldPropKind,
    tx: number,
    ty: number,
    extraPad = 0.2,
    checkRoads = true,
    ignoreStructurePrefix?: string,
  ): boolean => {
    const selfRadius = PROP_SPACING_RADIUS[kind] ?? 1.2;
    if (
      !isPropSpotClear({
        tx,
        ty,
        selfRadius,
        width,
        height,
        cx,
        cy,
        waterBodies,
        seedHash,
        wallRects,
        structureProps,
        decorProps,
        lootChests: ctx.lootChests,
        caveEntrances,
        neighborCities: ctx.neighborCities,
        roads: ctx.roads,
        extraPad,
        checkRoads,
        ignoreStructurePrefix,
      })
    ) {
      return false;
    }
    decorProps.push({
      id: `decor-${decorCounter++}`,
      kind,
      tx: Math.round(tx * 10) / 10,
      ty: Math.round(ty * 10) / 10,
      anchorX: 0.5,
      anchorY: 0.92,
      depthBias: kind === 'fernFlowers' || kind === 'mushrooms' ? -14 : 8,
    });
    return true;
  };

  for (const c of caveEntrances) {
    const boulderOffsets: ReadonlyArray<readonly [number, number]> = [
      [-3.1, 0.75],
      [0.85, -3.1],
      [-1.7, 1.25],
    ];
    for (const [ox, oy] of boulderOffsets) {
      const bx = c.tx + ox;
      const by = c.ty + oy;
      if (Math.hypot(bx - c.exitReturnTx, by - c.exitReturnTy) < 2.6) continue;
      tryAddDecor('boulderCluster', bx, by, 0.05, true, c.id);
    }
    const pineOffsets: ReadonlyArray<readonly [number, number, WorldPropKind]> = [
      [-4.1, -1.2, 'forestPine'],
      [-1.1, -4.1, 'forestPine'],
      [-3.5, -3.5, 'cypressTree'],
    ];
    for (const [ox, oy, pKind] of pineOffsets) {
      tryAddDecor(pKind, c.tx + ox, c.ty + oy, 0.05, true, c.id);
    }
    const floraOffsets: ReadonlyArray<readonly [number, number, WorldPropKind]> = [
      [-2.2, 1.55, 'fernFlowers'],
      [1.55, -1.95, 'fernFlowers'],
      [-3.8, 0.35, 'mushrooms'],
      [0.35, -3.7, 'mushrooms'],
    ];
    for (const [ox, oy, fKind] of floraOffsets) {
      if (Math.hypot(c.tx + ox - c.exitReturnTx, c.ty + oy - c.exitReturnTy) < 2.0) continue;
      tryAddDecor(fKind, c.tx + ox, c.ty + oy, 0.0, false, c.id);
    }
  }

  const starterRimItems: WorldPropKind[] = [
    'boulderCluster',
    'boulderCluster',
    'boulderCluster',
    'boulderCluster',
    'ironOreNode',
    'ironOreNode',
    'ironOreNode',
    'ironOreNode',
    'berryBush',
    'berryBush',
    'berryBush',
    'fallenLog',
    'treeStump',
    'mushrooms',
    'mushrooms',
    'fernFlowers',
    'fernFlowers',
    'fernFlowers',
  ];
  const shuffledRim = rng.shuffle(starterRimItems);
  for (let i = 0; i < shuffledRim.length; i++) {
    const kind = shuffledRim[i];
    const baseAngle = (i / shuffledRim.length) * Math.PI * 2 + rng.range(-0.22, 0.22);
    for (let tries = 0; tries < 24; tries++) {
      const a = baseAngle + tries * 0.28;
      const r = rng.range(6.5, 11.8);
      if (tryAddDecor(kind, cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0.25, true)) {
        break;
      }
    }
  }

  for (const kind of ['ironOreNode', 'ironOreNode', 'ironOreNode', 'boulderCluster', 'boulderCluster'] as WorldPropKind[]) {
    for (let tries = 0; tries < 18; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(1.6, 5.2);
      if (tryAddDecor(kind, ironRidge.tx + Math.cos(a) * r, ironRidge.ty + Math.sin(a) * r, 0.2, true)) break;
    }
  }
  for (const kind of ['fallenLog', 'treeStump', 'berryBush', 'berryBush', 'mushrooms', 'fernFlowers'] as WorldPropKind[]) {
    for (let tries = 0; tries < 18; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(1.5, 4.8);
      if (tryAddDecor(kind, timberGlade.tx + Math.cos(a) * r, timberGlade.ty + Math.sin(a) * r, 0.2, true)) break;
    }
  }
  for (const zone of [zones.boarHollow, zones.wolfThicketA, zones.wolfThicketB, zones.boarGladeB]) {
    tryAddDecor('boulderCluster', zone.tx + rng.range(-2.6, 2.6), zone.ty + rng.range(-2.6, 2.6), 0.2, true);
    tryAddDecor('ironOreNode', zone.tx + rng.range(-3.0, 3.0), zone.ty + rng.range(-3.0, 3.0), 0.2, true);
    tryAddDecor('berryBush', zone.tx + rng.range(-3.2, 3.2), zone.ty + rng.range(-3.2, 3.2), 0.15, true);
    tryAddDecor('mushrooms', zone.tx + rng.range(-3.2, 3.2), zone.ty + rng.range(-3.2, 3.2), 0.1, true);
  }

  let shorePropIdx = 0;
  for (const wb of waterBodies) {
    if (wb.kind === 'ocean') continue;
    const reedTarget = wb.kind === 'lake' ? 14 : 5;
    const lilyTarget = wb.kind === 'lake' ? 10 : 3;
    const placedShore: Array<{ tx: number; ty: number }> = [];

    for (let attempt = 0; attempt < reedTarget * 18 && placedShore.length < reedTarget; attempt++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(wb.boundRadius * 0.35, wb.boundRadius * 1.05);
      const tx = wb.centerTx + Math.cos(a) * r;
      const ty = wb.centerTy + Math.sin(a) * r;
      const ws = sampleProceduralWaterAt(waterBodies, tx, ty, seedHash);
      if (!ws.inShore) continue;
      if (placedShore.some((p) => Math.hypot(p.tx - tx, p.ty - ty) < 1.9)) continue;
      placedShore.push({ tx, ty });
      decorProps.push({
        id: `shore-cattail-${shorePropIdx++}`,
        kind: 'pondCattails',
        tx: Math.round(tx * 10) / 10,
        ty: Math.round(ty * 10) / 10,
        anchorX: 0.5,
        anchorY: 0.9,
        depthBias: 4,
      });
    }

    const placedLilies: Array<{ tx: number; ty: number }> = [];
    for (let attempt = 0; attempt < lilyTarget * 18 && placedLilies.length < lilyTarget; attempt++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(0.4, wb.boundRadius * 0.92);
      const tx = wb.centerTx + Math.cos(a) * r;
      const ty = wb.centerTy + Math.sin(a) * r;
      const ws = sampleProceduralWaterAt(waterBodies, tx, ty, seedHash);
      if (!ws.inWater || ws.depth < 0.08 || ws.depth > 0.72) continue;
      if (placedLilies.some((p) => Math.hypot(p.tx - tx, p.ty - ty) < 2.2)) continue;
      placedLilies.push({ tx, ty });
      decorProps.push({
        id: `water-lily-${shorePropIdx++}`,
        kind: 'pondLilyPads',
        tx: Math.round(tx * 10) / 10,
        ty: Math.round(ty * 10) / 10,
        anchorX: 0.5,
        anchorY: 0.5,
        depthBias: -900,
      });
    }
  }

  const nonSolidPropKinds = new Set<WorldPropKind>([
    'fernFlowers',
    'mushrooms',
    'pondLilyPads',
    'pondCattails',
    'berryBush',
    'berryBushEmpty',
  ]);
  const isBlueprintSpawnClear = (tx: number, ty: number, wallPad = 0.65): boolean => {
    if (tx < 12 || ty < 12 || tx > width - 12 || ty > height - 12 || !isInsidePlayableScreen(tx, ty)) {
      return false;
    }
    for (const w of wallRects) {
      if (tx >= w.minTx - wallPad && tx <= w.maxTx + wallPad && ty >= w.minTy - wallPad && ty <= w.maxTy + wallPad) {
        return false;
      }
    }
    const ws = sampleProceduralWaterAt(waterBodies, tx, ty, seedHash);
    if (ws.inWater || ws.inShore) return false;
    for (const p of structureProps) {
      if (nonSolidPropKinds.has(p.kind)) continue;
      if (Math.hypot(tx - p.tx, ty - p.ty) < 1.2) return false;
    }
    for (const p of decorProps) {
      if (nonSolidPropKinds.has(p.kind)) continue;
      if (Math.hypot(tx - p.tx, ty - p.ty) < 1.2) return false;
    }
    return true;
  };
  const findSafeBlueprintSpawn = (tx: number, ty: number): { tx: number; ty: number } => {
    if (isBlueprintSpawnClear(tx, ty)) return { tx, ty };
    for (let r = 0.6; r <= 9.0; r += 0.6) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const candTx = Math.round((tx + Math.cos(a) * r) * 10) / 10;
        const candTy = Math.round((ty + Math.sin(a) * r) * 10) / 10;
        if (isBlueprintSpawnClear(candTx, candTy)) {
          return { tx: candTx, ty: candTy };
        }
      }
    }
    return { tx, ty };
  };

  const sanitizedEnemySpawns = enemySpawns.map((sp) => {
    const safe = findSafeBlueprintSpawn(sp.tx, sp.ty);
    return { ...sp, tx: safe.tx, ty: safe.ty };
  });
  const safeCaptive = findSafeBlueprintSpawn(captiveTx, captiveTy);
  return { sanitizedEnemySpawns, safeCaptive };
}
