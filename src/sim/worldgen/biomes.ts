import { compassLabelFromScreen, pureValueNoise2D, sampleProceduralWaterAt } from './math';
import {
  WORLD_SIZE_PRESETS,
  type BiomeId,
  type ElevationTerraceSpec,
  type WorldGenContext,
} from './types';

export interface BiomeDef {
  readonly id: BiomeId;
  readonly name: string;
  readonly description: string;
  /** Clear-Sky Highland 40-aligned cartography wash hex */
  readonly mapHex: string;
}

export const BIOME_DEFS: Record<BiomeId, BiomeDef> = {
  highland_meadow: {
    id: 'highland_meadow',
    name: 'Highland Meadow',
    description: 'Sunlit rolling grasslands surrounding the starting village clearing.',
    mapHex: '#72A44C',
  },
  ancient_woods: {
    id: 'ancient_woods',
    name: 'Ancient Woods',
    description: 'Deep old-growth timberland rich with wild orchards, mushrooms, and hidden shrines.',
    mapHex: '#446E3C',
  },
  moorland_fen: {
    id: 'moorland_fen',
    name: 'Moorland Fen',
    description: 'Peaty olive-heather lowlands tucked between woodland trails and ridges.',
    mapHex: '#7E6E46',
  },
  alpine_peaks: {
    id: 'alpine_peaks',
    name: 'Alpine Crags',
    description: 'Weathered limestone ridges & windswept terraces rich in stone, ores, and ancient ruins.',
    mapHex: '#7E827C',
  },
};

/**
 * Deterministic contiguous biome sampler shared by terrain baking, map cartography,
 * farming modifiers, HUD biome badge, and world-gen feature placement.
 */
export function sampleBiomeAt(
  seedHash: number,
  cx: number,
  cy: number,
  mapWidth: number,
  tx: number,
  ty: number,
): BiomeId {
  const dx = tx - cx;
  const dy = ty - cy;
  const dist = Math.hypot(dx, dy);
  const salt = (seedHash & 0xffff) + 331;
  const nWarp = (pureValueNoise2D(tx * 0.045, ty * 0.045, salt) - 0.5) * 14.0;
  const safeMeadowRadius = 21 + Math.max(0, (mapWidth - 180) * 0.04);
  if (dist + nWarp * 0.45 <= safeMeadowRadius) {
    return 'highland_meadow';
  }

  // Rotate angular sectors deterministically per seed + organic domain warp
  const rot = ((seedHash >>> 8) & 0xff) / 255 * Math.PI * 2;
  const warpAngle = (pureValueNoise2D(tx * 0.035, ty * 0.035, salt + 71) - 0.5) * 1.15;
  const ang = (((Math.atan2(dy, dx) + rot + warpAngle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const edgeBoost = dist / Math.max(60, mapWidth * 0.42);
  const ridgeNoise = pureValueNoise2D(tx * 0.06, ty * 0.06, salt + 137);

  if (ridgeNoise > 0.72 && edgeBoost > 0.52) return 'alpine_peaks';
  if (ang < Math.PI * 0.62) return 'ancient_woods';
  if (ang < Math.PI * 1.24) return 'moorland_fen';
  if (ang < Math.PI * 1.72) return 'alpine_peaks';
  return 'highland_meadow';
}

/**
 * Computes exact terrain elevation (`0`, `0.5` = 12px half-step, or `1.0` = 24px full cliff terrace)
 * at tile `(tx, ty)`, linearly interpolating smoothly along each terrace's walkable ramp stairs.
 */
export function sampleElevationAt(
  terraces: readonly ElevationTerraceSpec[],
  tx: number,
  ty: number,
): number {
  let maxZ = 0;
  for (let i = 0; i < terraces.length; i++) {
    const t = terraces[i];
    if (tx >= t.minTx && tx <= t.maxTx && ty >= t.minTy && ty <= t.maxTy) {
      if (t.elevation > maxZ) maxZ = t.elevation;
      continue;
    }
    const rampDepth = 2.4;
    if (t.rampSide === 'se') {
      // +tx faces SE (down-right) in 2:1 iso
      if (ty >= t.rampStart - 0.35 && ty <= t.rampEnd + 0.35 && tx > t.maxTx && tx <= t.maxTx + rampDepth) {
        const frac = 1 - (tx - t.maxTx) / rampDepth;
        const z = t.elevation * Math.max(0, Math.min(1, frac));
        if (z > maxZ) maxZ = z;
      }
    } else {
      // +ty faces SW (down-left) in 2:1 iso
      if (tx >= t.rampStart - 0.35 && tx <= t.rampEnd + 0.35 && ty > t.maxTy && ty <= t.maxTy + rampDepth) {
        const frac = 1 - (ty - t.maxTy) / rampDepth;
        const z = t.elevation * Math.max(0, Math.min(1, frac));
        if (z > maxZ) maxZ = z;
      }
    }
  }
  return maxZ;
}

/**
 * Generates non-overlapping isometric stone-cliff Elevation Terraces with walkable stair ramps
 * (`3` Standard, `5` Large, `7` Huge). All 4 cliff edges emit `wallRects` except the open ramp gap.
 */
export function generateElevationTerraces(ctx: WorldGenContext): void {
  const { rng, cx, cy, width, seedHash, waterBodies, placeInSector, baseRotation } = ctx;
  const targetCount = WORLD_SIZE_PRESETS[ctx.sizePreset].terraceCount;

  const isFootprintClear = (minTx: number, maxTx: number, minTy: number, maxTy: number): boolean => {
    for (let y = minTy - 2; y <= maxTy + 3; y += 2) {
      for (let x = minTx - 2; x <= maxTx + 3; x += 2) {
        const ws = sampleProceduralWaterAt(waterBodies, x, y, seedHash, cx, cy);
        if (ws.inWater || ws.inShore) return false;
      }
    }
    for (const other of ctx.terraces) {
      if (
        minTx <= other.maxTx + 5 &&
        maxTx >= other.minTx - 5 &&
        minTy <= other.maxTy + 5 &&
        maxTy >= other.minTy - 5
      ) {
        return false;
      }
    }
    for (const w of ctx.wallRects) {
      if (minTx <= w.maxTx + 3 && maxTx >= w.minTx - 3 && minTy <= w.maxTy + 3 && maxTy >= w.minTy - 3) {
        return false;
      }
    }
    for (const c of ctx.neighborCities) {
      if (
        minTx <= c.centerTx + 12 &&
        maxTx >= c.centerTx - 12 &&
        minTy <= c.centerTy + 12 &&
        maxTy >= c.centerTy - 12
      ) {
        return false;
      }
    }
    return true;
  };

  for (let i = 0; i < targetCount; i++) {
    const angle = baseRotation + 0.35 + (i / targetCount) * Math.PI * 2;
    const w = rng.int(9, 13);
    const h = rng.int(8, 11);
    const selfRadius = Math.max(w, h) * 0.72 + 4.5;

    let placed: ElevationTerraceSpec | null = null;
    for (let tries = 0; tries < 10; tries++) {
      const tw = tries < 5 ? w : Math.max(7, w - 2);
      const th = tries < 5 ? h : Math.max(7, h - 2);
      const tryR = tries < 5 ? selfRadius : Math.max(tw, th) * 0.65 + 2.5;
      const loc = placeInSector(angle + tries * 0.55, 0.55, 0.30, 0.84, tryR, true);
      const minTx = Math.round(loc.tx - tw * 0.5);
      const maxTx = minTx + tw;
      const minTy = Math.round(loc.ty - th * 0.5);
      const maxTy = minTy + th;
      if (!isFootprintClear(minTx, maxTx, minTy, maxTy)) continue;

      const biome = sampleBiomeAt(seedHash, cx, cy, width, loc.tx, loc.ty);
      const elevation: 0.5 | 1.0 = biome === 'alpine_peaks' || rng.next() < 0.58 ? 1.0 : 0.5;
      const rampSide: 'se' | 'sw' = rng.next() < 0.5 ? 'se' : 'sw';
      const rampWidth = 2.6;
      const rampMid = rampSide === 'se' ? Math.round((minTy + maxTy) * 0.5) : Math.round((minTx + maxTx) * 0.5);
      const rampStart = rampMid - rampWidth * 0.5;
      const rampEnd = rampMid + rampWidth * 0.5;
      const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);
      const suffix = elevation >= 1.0 ? 'High Mesa' : 'Stone Terrace';

      placed = {
        id: `terrace-${i + 1}`,
        name: `${dir} ${suffix}`,
        minTx,
        maxTx,
        minTy,
        maxTy,
        elevation,
        rampSide,
        rampStart,
        rampEnd,
        biome,
      };
      break;
    }
    if (!placed) {
      // Deterministic grid-sweep fallback so even dense seeds get their full terrace count
      const tw = 8;
      const th = 7;
      for (let gy = 28; gy <= ctx.height - 28 && !placed; gy += 8) {
        for (let gx = 28; gx <= width - 28 && !placed; gx += 8) {
          if (Math.hypot(gx - cx, gy - cy) < 22) continue;
          const minTx = gx - 4;
          const maxTx = minTx + tw;
          const minTy = gy - 3;
          const maxTy = minTy + th;
          if (!isFootprintClear(minTx, maxTx, minTy, maxTy)) continue;
          const dxScr = (gx - cx - (gy - cy)) * 24;
          const dyScr = (gx - cx + (gy - cy)) * 12;
          if (Math.abs(dxScr) > 1750 || Math.abs(dyScr) > 860) continue;
          const biome = sampleBiomeAt(seedHash, cx, cy, width, gx, gy);
          const elevation: 0.5 | 1.0 = biome === 'alpine_peaks' || rng.next() < 0.58 ? 1.0 : 0.5;
          const rampSide: 'se' | 'sw' = rng.next() < 0.5 ? 'se' : 'sw';
          const rampMid = rampSide === 'se' ? Math.round((minTy + maxTy) * 0.5) : Math.round((minTx + maxTx) * 0.5);
          placed = {
            id: `terrace-${i + 1}`,
            name: `${compassLabelFromScreen(dxScr, dyScr)} ${elevation >= 1.0 ? 'High Mesa' : 'Stone Terrace'}`,
            minTx,
            maxTx,
            minTy,
            maxTy,
            elevation,
            rampSide,
            rampStart: rampMid - 1.3,
            rampEnd: rampMid + 1.3,
            biome,
          };
        }
      }
    }
    if (!placed) continue;

    ctx.terraces.push(placed);
    ctx.treeExclusionBoxes.push({
      minTx: placed.minTx - 1.5,
      maxTx: placed.maxTx + 2.8,
      minTy: placed.minTy - 1.5,
      maxTy: placed.maxTy + 2.8,
    });
    // Slight grass-free stone lip & gentle approach clearing pad
    const rampCenterTx =
      placed.rampSide === 'se' ? placed.maxTx + 1.1 : (placed.rampStart + placed.rampEnd) * 0.5;
    const rampCenterTy =
      placed.rampSide === 'se' ? (placed.rampStart + placed.rampEnd) * 0.5 : placed.maxTy + 1.1;
    ctx.clearingPads.push({ cx: rampCenterTx, cy: rampCenterTy, rx: 3.0, ry: 3.0, stoneCore: true });

    // Place 2:1 isometric stair ramp sprite cleanly anchored at ramp base
    ctx.structureProps.push({
      id: `${placed.id}-ramp`,
      kind: placed.rampSide === 'se' ? 'terraceRampSE' : 'terraceRampSW',
      tx: rampCenterTx,
      ty: rampCenterTy,
      anchorX: 0.5,
      anchorY: 0.85,
      depthBias: -8,
    });

    // Cliff-edge colliders around all 4 sides leaving the walkable stair ramp completely open!
    const t = 0.36;
    // Back edges: NE (minTy) & NW (minTx)
    ctx.wallRects.push(
      { minTx: placed.minTx - t, maxTx: placed.maxTx + t, minTy: placed.minTy - t, maxTy: placed.minTy + t },
      { minTx: placed.minTx - t, maxTx: placed.minTx + t, minTy: placed.minTy - t, maxTy: placed.maxTy + t },
    );
    if (placed.rampSide === 'se') {
      // SW edge solid (maxTy)
      ctx.wallRects.push({
        minTx: placed.minTx - t,
        maxTx: placed.maxTx + t,
        minTy: placed.maxTy - t,
        maxTy: placed.maxTy + t,
      });
      // SE edge (+tx, maxTx) split cleanly around ramp gap
      if (placed.rampStart > placed.minTy + 0.4) {
        ctx.wallRects.push({
          minTx: placed.maxTx - t,
          maxTx: placed.maxTx + t,
          minTy: placed.minTy - t,
          maxTy: placed.rampStart,
        });
      }
      if (placed.maxTy > placed.rampEnd + 0.4) {
        ctx.wallRects.push({
          minTx: placed.maxTx - t,
          maxTx: placed.maxTx + t,
          minTy: placed.rampEnd,
          maxTy: placed.maxTy + t,
        });
      }
    } else {
      // SE edge solid (maxTx)
      ctx.wallRects.push({
        minTx: placed.maxTx - t,
        maxTx: placed.maxTx + t,
        minTy: placed.minTy - t,
        maxTy: placed.maxTy + t,
      });
      // SW edge (+ty, maxTy) split cleanly around ramp gap
      if (placed.rampStart > placed.minTx + 0.4) {
        ctx.wallRects.push({
          minTx: placed.minTx - t,
          maxTx: placed.rampStart,
          minTy: placed.maxTy - t,
          maxTy: placed.maxTy + t,
        });
      }
      if (placed.maxTx > placed.rampEnd + 0.4) {
        ctx.wallRects.push({
          minTx: placed.rampEnd,
          maxTx: placed.maxTx + t,
          minTy: placed.maxTy - t,
          maxTy: placed.maxTy + t,
        });
      }
    }

    ctx.pois.push({
      id: `poi-${placed.id}`,
      name: placed.name,
      description: `Elevated ${BIOME_DEFS[placed.biome].name} limestone plateau (${placed.elevation >= 1 ? 'High Cliff' : 'Low Terrace'}) with climbable stone stairs.`,
      category: 'landmark',
      tx: (placed.minTx + placed.maxTx) * 0.5,
      ty: (placed.minTy + placed.maxTy) * 0.5,
      discoverRadius: 9.0,
    });
  }
}
