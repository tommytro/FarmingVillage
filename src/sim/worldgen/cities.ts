import { buildCurvedRoad, buildOceanSeaRoute, compassLabelFromScreen, findOceanCoastPoint, sampleProceduralWaterAt } from './math';
import { WORLD_SIZE_PRESETS, type CityArchetype, type CityId, type TilePoint, type WaterBodySpec, type WorldGenContext, type WorldRoadSegment } from './types';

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
  readonly isCoastal?: boolean;
  readonly coastAlongPx?: number;
}

const CITY_TEMPLATES: readonly CityTemplate[] = [
  {
    id: 'oakhaven',
    name: 'Oakhaven',
    title: 'Coastal Timber & Grain Port',
    archetype: 'trade_guild',
    description: 'Bustling coastal market port trading seeds, timber, hearty provisions, and fish by land and sea.',
    envoyName: 'Alderman Corwin',
    envoyGender: 'male',
    bannerTintHex: 0xd8e8f8,
    wallStyle: 'timber',
    angleOffset: 0.45,
    isCoastal: true,
    coastAlongPx: -660,
  },
  {
    id: 'saltmere',
    name: 'Saltmere',
    title: 'Coastal Sea-Port & Shipyard City',
    archetype: 'maritime_port',
    description: 'Salt-sprayed stone harbor famed for merchant fleets, Highland Cod, Silver Sea Bass, and deep-sea trade.',
    envoyName: 'Harbor Master Callum',
    envoyGender: 'male',
    bannerTintHex: 0xd0eef4,
    wallStyle: 'stone',
    angleOffset: 1.25,
    isCoastal: true,
    coastAlongPx: 660,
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
    angleOffset: 3.1,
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
    angleOffset: 4.85,
  },
];

function buildCaravanRouteFromRoad(
  roadSegs: readonly WorldRoadSegment[],
  startTx: number,
  startTy: number,
  cx: number,
  cy: number,
  waterBodies: readonly WaterBodySpec[],
  seedHash: number,
): TilePoint[] {
  const isDryParkingSpot = (tx: number, ty: number): boolean => {
    const r = 1.6;
    const offsets: readonly [number, number][] = [
      [0, 0],
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ];
    for (const [ox, oy] of offsets) {
      const ws = sampleProceduralWaterAt(waterBodies, tx + ox, ty + oy, seedHash);
      if (ws.inWater || ws.inShore || ws.field > 0.14) return false;
    }
    return true;
  };

  // roadSegs run from (cx, cy) -> (city.tx, city.ty); walk them backwards from city plaza -> village edge!
  const rawPts: TilePoint[] = [];
  if (roadSegs.length > 0) {
    for (let i = roadSegs.length - 1; i >= 0; i--) {
      const seg = roadSegs[i];
      rawPts.push({ tx: Math.round(seg.x1 * 10) / 10, ty: Math.round(seg.y1 * 10) / 10 });
    }
    const last = roadSegs[0];
    rawPts.push({ tx: Math.round(last.x0 * 10) / 10, ty: Math.round(last.y0 * 10) / 10 });
  } else {
    rawPts.push({ tx: startTx, ty: startTy }, { tx: cx, ty: cy });
  }

  // Stop gracefully at the village edge (~9.5 tiles out from camp center)
  const out: TilePoint[] = [];
  for (const pt of rawPts) {
    const d = Math.hypot(pt.tx - cx, pt.ty - cy);
    if (d <= 9.5 && out.length > 0) {
      const prev = out[out.length - 1];
      const dx = pt.tx - prev.tx;
      const dy = pt.ty - prev.ty;
      const segLen = Math.max(0.01, Math.hypot(dx, dy));
      const dPrev = Math.hypot(prev.tx - cx, prev.ty - cy);
      const frac = Math.max(0, Math.min(1, (dPrev - 9.5) / segLen));
      const candidate = {
        tx: Math.round((prev.tx + dx * frac) * 10) / 10,
        ty: Math.round((prev.ty + dy * frac) * 10) / 10,
      };
      if (isDryParkingSpot(candidate.tx, candidate.ty)) {
        out.push(candidate);
      }
      break;
    }
    out.push(pt);
  }
  // Ensure the final village-side parking spot never sits on the Camp Pond shoreline!
  while (out.length > 1 && !isDryParkingSpot(out[out.length - 1].tx, out[out.length - 1].ty)) {
    out.pop();
  }
  if (out.length === 0) out.push({ tx: startTx, ty: startTy });
  out[0] = { tx: Math.round(startTx * 10) / 10, ty: Math.round(startTy * 10) / 10 };
  return out;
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

  const villageHarborWater = ctx.ocean
    ? findOceanCoastPoint(ctx.ocean, cx, cy, 0, ctx.seedHash, 130)
    : null;

  for (let i = 0; i < CITY_TEMPLATES.length; i++) {
    const tpl = CITY_TEMPLATES[i];
    const isCoastal = Boolean(tpl.isCoastal && ctx.ocean);
    let loc: { tx: number; ty: number; dxScr: number; dyScr: number };
    let harborDockTx: number | undefined;
    let harborDockTy: number | undefined;
    let harborWaterTx: number | undefined;
    let harborWaterTy: number | undefined;
    let seaRoute: TilePoint[] | undefined;

    if (isCoastal && ctx.ocean && villageHarborWater) {
      const presetCfg = WORLD_SIZE_PRESETS[ctx.sizePreset];
      const alongScale = ctx.ocean.side === 'south' ? presetCfg.halfSpanX / 2800 : presetCfg.halfSpanY / 1600;
      const inlandShift = ctx.ocean.side === 'south' ? -220 : -280;
      const alongBase = (tpl.coastAlongPx ?? (i === 0 ? -660 : 660)) * alongScale;
      const alongMax = (ctx.ocean.side === 'south' ? 920 : 580) * alongScale;
      let chosenAlong = Math.max(-alongMax, Math.min(alongMax, alongBase));
      let bestScore = -Infinity;
      const offsets = [0, -120, 120, -240, 240, -360, 360, -480, 480, -600, 600, -720, 720];
      for (const off of offsets) {
        const candAlong = Math.max(-alongMax, Math.min(alongMax, alongBase + off));
        const candLoc = findOceanCoastPoint(ctx.ocean, cx, cy, candAlong, ctx.seedHash, inlandShift);
        const rtx = Math.round(candLoc.tx);
        const rty = Math.round(candLoc.ty);
        const score = ctx.getAnchorClearance(rtx, rty, 14.0);
        if (score >= 0) {
          chosenAlong = candAlong;
          break;
        }
        if (score > bestScore) {
          bestScore = score;
          chosenAlong = candAlong;
        }
      }
      const rawLoc = findOceanCoastPoint(ctx.ocean, cx, cy, chosenAlong, ctx.seedHash, inlandShift);
      loc = {
        tx: Math.round(rawLoc.tx),
        ty: Math.round(rawLoc.ty),
        dxScr: rawLoc.dxScr,
        dyScr: rawLoc.dyScr,
      };
      ctx.registerAnchor(loc.tx, loc.ty, 14.0);
      const dockPt = findOceanCoastPoint(ctx.ocean, cx, cy, chosenAlong, ctx.seedHash, 8);
      const berthPt = findOceanCoastPoint(ctx.ocean, cx, cy, chosenAlong, ctx.seedHash, 130);
      harborDockTx = dockPt.tx;
      harborDockTy = dockPt.ty;
      harborWaterTx = berthPt.tx;
      harborWaterTy = berthPt.ty;
      ctx.registerAnchor(dockPt.tx, dockPt.ty, 8.0);
      seaRoute = buildOceanSeaRoute(
        ctx.ocean,
        berthPt.tx,
        berthPt.ty,
        villageHarborWater.tx,
        villageHarborWater.ty,
        cx,
        cy,
        ctx.seedHash,
        115,
      );
      // Clear path from city plaza down to the Harbor Pier
      const pierRoad = buildCurvedRoad(ctx.rng, loc.tx, loc.ty + 2.5, dockPt.tx, dockPt.ty, 0.9, 0.04);
      for (const seg of pierRoad) roads.push(seg);
      treeExclusionCircles.push({ cx: dockPt.tx, cy: dockPt.ty, rx: 6.0, ry: 5.0 });
    } else {
      // Place inland cities away from the ocean sector
      const inlandBase =
        ctx.ocean?.side === 'south'
          ? -Math.PI * 0.5
          : ctx.ocean?.side === 'east'
            ? Math.PI
            : ctx.ocean?.side === 'west'
              ? 0
              : baseRotation;
      const angle = inlandBase + (tpl.id === 'ironhold' ? -0.68 : 0.68);
      loc = placeInSector(angle, 0.34, 0.56, 0.84, 14.0, true);
    }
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
    const caravanRoute = buildCaravanRouteFromRoad(
      roadSegs,
      loc.tx,
      loc.ty + 4.5,
      cx,
      cy,
      ctx.waterBodies,
      ctx.seedHash,
    );

    // 3. Palette-locked 1:1 human-scale town structures (IDs prefixed `city-` so no home doorways register!)
    const prefix = `city-${tpl.id}`;
    structureProps.push(
      {
        id: `${prefix}-house-nw`,
        kind: 'smallHouse',
        tx: loc.tx - 4.2,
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
        tx: loc.tx + 4.2,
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
        tx: loc.tx - 3.0,
        ty: loc.ty + 1.5,
        anchorX: 0.5,
        anchorY: 0.92,
      },
      {
        id: `${prefix}-bench`,
        kind: 'campBench',
        tx: loc.tx - 1.1,
        ty: loc.ty + 2.8,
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

    if (isCoastal && harborDockTx !== undefined && harborDockTy !== undefined) {
      structureProps.push({
        id: `${prefix}-harbor-dock`,
        kind: 'lakeDock',
        tx: harborDockTx,
        ty: harborDockTy,
        anchorX: 0.5,
        anchorY: 0.62,
        flipX: ctx.ocean?.side === 'west',
        depthBias: -80,
      });
    }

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
      isCoastal,
      harborDockTx,
      harborDockTy,
      harborWaterTx,
      harborWaterTy,
      seaRoute,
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
