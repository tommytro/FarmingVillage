import { buildCurvedRoad, compassLabelFromScreen } from './math';
import type { CityArchetype, CityId, TilePoint, WorldGenContext } from './types';

interface CityTemplate {
  readonly id: CityId;
  readonly name: string;
  readonly title: string;
  readonly archetype: CityArchetype;
  readonly description: string;
  readonly envoyName: string;
  readonly envoyGender: 'male' | 'female';
  readonly bannerTintHex: number;
  readonly wallStyle: 'timber' | 'stone';
  readonly angleOffset: number;
}

const CITY_TEMPLATES: readonly CityTemplate[] = [
  {
    id: 'oakhaven',
    name: 'Oakhaven',
    title: 'Timber & Grain Market Town',
    archetype: 'trade_guild',
    description: 'Bustling frontier market town trading seeds, hearty provisions, and lumber along the Highland roads.',
    envoyName: 'Alderman Corwin',
    envoyGender: 'male',
    bannerTintHex: 0xd8e8f8,
    wallStyle: 'timber',
    angleOffset: 0.45,
  },
  {
    id: 'ironhold',
    name: 'Ironhold',
    title: 'Highland Quarry & Smithy Town',
    archetype: 'industrial',
    description: 'Stone-backed mining settlement prized for forged iron, silver ingots, and rare crystal smelting.',
    envoyName: 'Warden Astrid',
    envoyGender: 'female',
    bannerTintHex: 0xdce2ec,
    wallStyle: 'stone',
    angleOffset: 2.55,
  },
  {
    id: 'thornwatch',
    name: 'Thornwatch',
    title: 'Border Keep & Ranger Town',
    archetype: 'frontier_keep',
    description: 'Warden outpost patrolling the outer pine frontier. Trades wild hides, crystals, and masterwork steel.',
    envoyName: 'Captain Torin',
    envoyGender: 'male',
    bannerTintHex: 0xdcf0d8,
    wallStyle: 'timber',
    angleOffset: 4.65,
  },
];

function buildCaravanRoute(
  startTx: number,
  startTy: number,
  cx: number,
  cy: number,
  seedSalt: number,
): TilePoint[] {
  const dx = cx - startTx;
  const dy = cy - startTy;
  const dist = Math.max(0.01, Math.hypot(dx, dy));
  const endTx = cx - (dx / dist) * 9.5;
  const endTy = cy - (dy / dist) * 9.5;

  const midDx = endTx - startTx;
  const midDy = endTy - startTy;
  const len = Math.max(0.01, Math.hypot(midDx, midDy));
  const nx = -midDy / len;
  const ny = midDx / len;
  const bend = ((seedSalt % 11) - 5) * 0.65;

  const pts: TilePoint[] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const arch = Math.sin(t * Math.PI) * bend;
    pts.push({
      tx: Math.round((startTx + midDx * t + nx * arch) * 10) / 10,
      ty: Math.round((startTy + midDy * t + ny * arch) * 10) / 10,
    });
  }
  return pts;
}

/**
 * Generates 3 procedural Neighboring Highland Cities connected by curved Caravan Highways,
 * using 100% existing palette-locked Clear-Sky Highland 40 structures (`city-<id>-*` IDs).
 */
export function generateNeighboringCities(ctx: WorldGenContext): void {
  const {
    cx,
    cy,
    baseRotation,
    placeInSector,
    structureProps,
    wallRects,
    roads,
    clearingPads,
    rectPads,
    treeExclusionCircles,
    treeExclusionBoxes,
    pois,
    neighborCities,
  } = ctx;

  for (let i = 0; i < CITY_TEMPLATES.length; i++) {
    const tpl = CITY_TEMPLATES[i];
    const loc = placeInSector(baseRotation + tpl.angleOffset, 0.38, 0.56, 0.89, 10.5, true);
    const compassLabel = compassLabelFromScreen(loc.dxScr, loc.dyScr);

    // 1. Stone & dirt plaza + generous clearing exclusions so zero trees block structures or envoy
    rectPads.push({
      minTx: loc.tx - 5,
      maxTx: loc.tx + 5,
      minTy: loc.ty - 5,
      maxTy: loc.ty + 5,
      stoneMinTx: loc.tx - 3,
      stoneMaxTx: loc.tx + 3,
      stoneMinTy: loc.ty - 3,
      stoneMaxTy: loc.ty + 3,
    });
    clearingPads.push({ cx: loc.tx, cy: loc.ty, rx: 8.5, ry: 8.0, stoneCore: false });
    treeExclusionCircles.push({ cx: loc.tx, cy: loc.ty, rx: 10.5, ry: 9.5 });
    treeExclusionBoxes.push({
      minTx: loc.tx - 8,
      maxTx: loc.tx + 8,
      minTy: loc.ty - 8,
      maxTy: loc.ty + 8,
    });

    // 2. Curved Caravan Highway connecting city plaza to our village edge
    const roadSegs = buildCurvedRoad(ctx.rng, cx, cy, loc.tx, loc.ty, 1.0, 0.14);
    for (const seg of roadSegs) roads.push(seg);
    const caravanRoute = buildCaravanRoute(loc.tx, loc.ty + 4.5, cx, cy, ctx.seedHash + i * 37);

    // 3. Palette-locked 1:1 human-scale town structures (IDs prefixed `city-` so no home doorways register!)
    const prefix = `city-${tpl.id}`;
    structureProps.push(
      {
        id: `${prefix}-house-nw`,
        kind: 'smallHouse',
        tx: loc.tx - 3.6,
        ty: loc.ty - 2.6,
        anchorX: 0.5,
        anchorY: 0.86,
        depthBias: 140,
        occluder: true,
        occludeBox: { dx: -136, dy: -224, w: 272, h: 175 },
      },
      {
        id: `${prefix}-house-ne`,
        kind: 'smallHouse',
        tx: loc.tx + 3.4,
        ty: loc.ty - 2.6,
        anchorX: 0.5,
        anchorY: 0.86,
        flipX: true,
        depthBias: 140,
        occluder: true,
        occludeBox: { dx: -136, dy: -224, w: 272, h: 175 },
      },
      {
        id: `${prefix}-campfire`,
        kind: 'campfire',
        tx: loc.tx,
        ty: loc.ty - 0.3,
        anchorX: 0.5,
        anchorY: 0.92,
        depthBias: 24,
      },
      {
        id: `${prefix}-market-stall`,
        kind: 'workbench',
        tx: loc.tx + 2.6,
        ty: loc.ty + 1.8,
        anchorX: 0.5,
        anchorY: 0.92,
        depthBias: 20,
      },
      {
        id: `${prefix}-supplies`,
        kind: 'campSupplies',
        tx: loc.tx - 2.8,
        ty: loc.ty + 1.8,
        anchorX: 0.5,
        anchorY: 0.92,
      },
      {
        id: `${prefix}-bench`,
        kind: 'campBench',
        tx: loc.tx - 1.4,
        ty: loc.ty + 2.6,
        anchorX: 0.5,
        anchorY: 0.92,
      },
    );

    // Decorative rear fortification wall backdrop (keeps SE/SW/E/W approaches completely open!)
    const isStone = tpl.wallStyle === 'stone';
    const wallKind = isStone ? 'stoneFortWall' : 'palisadeWall';
    const wallAnchorY = isStone ? 0.795 : 0.804;
    const wallY = loc.ty - 6.2;
    const wallOffsets = isStone ? [-3.4, 0, 3.4] : [-3.9, -1.3, 1.3, 3.9];
    for (let wi = 0; wi < wallOffsets.length; wi++) {
      structureProps.push({
        id: `${prefix}-wall-${wi}`,
        kind: wallKind,
        tx: loc.tx + wallOffsets[wi],
        ty: wallY,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        depthBias: 8,
      });
    }
    wallRects.push({
      minTx: loc.tx - 5.2,
      maxTx: loc.tx + 5.2,
      minTy: wallY - (isStone ? 0.5 : 0.36),
      maxTy: wallY + (isStone ? 0.5 : 0.36),
    });

    const envoyTx = loc.tx + 0.6;
    const envoyTy = loc.ty + 1.5;

    neighborCities.push({
      id: tpl.id,
      name: tpl.name,
      title: tpl.title,
      archetype: tpl.archetype,
      description: tpl.description,
      envoyName: tpl.envoyName,
      envoyGender: tpl.envoyGender,
      bannerTintHex: tpl.bannerTintHex,
      compassLabel,
      centerTx: loc.tx,
      centerTy: loc.ty,
      envoyTx,
      envoyTy,
      caravanRoute,
    });

    pois.push({
      id: `poi-city-${tpl.id}`,
      name: `${tpl.name} (${compassLabel})`,
      description: `${tpl.title} — ${tpl.description}`,
      category: 'city',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: 11.5,
    });
  }

  // 4. Curved Inter-City Trade Roads connecting neighboring cities directly (0<->1, 1<->2, 2<->0)
  for (let i = 0; i < neighborCities.length; i++) {
    const a = neighborCities[i];
    const b = neighborCities[(i + 1) % neighborCities.length];
    const icSegs = buildCurvedRoad(ctx.rng, a.centerTx, a.centerTy + 4.0, b.centerTx, b.centerTy + 4.0, 0.85, 0.12);
    for (const seg of icSegs) roads.push(seg);
  }
}
