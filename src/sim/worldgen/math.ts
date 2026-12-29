import type { OceanCoastSpec, OceanSide, TilePoint, WaterBodySpec, WaterLobe, WaterSampleResult, WorldRoadSegment } from './types';

const SEED_WORDS = [
  'HIGHLAND',
  'OAKVALE',
  'PINECREST',
  'BRIARWOOD',
  'HEATHER',
  'IRONRIDGE',
  'MEADOWRUN',
  'THORNWICK',
  'CLEARSKY',
  'ASHFORD',
  'FERNHOLLOW',
  'STONEBROOK',
] as const;

export function createRandomWorldSeed(): string {
  const word = SEED_WORDS[Math.floor(Math.random() * SEED_WORDS.length)];
  const num = 1000 + Math.floor(Math.random() * 9000);
  return `${word}-${num}`;
}

export function normalizeWorldSeed(raw?: string | null): string {
  const cleaned = (raw ?? '').trim().replace(/\s+/g, '-').toUpperCase().slice(0, 32);
  return cleaned.length > 0 ? cleaned : createRandomWorldSeed();
}

export function hashSeedString(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h === 0 ? 0x9e3779b9 : h;
}

export class SeededRng {
  private state: number;

  constructor(seedInt: number) {
    this.state = seedInt >>> 0;
  }

  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + (max - min) * this.next();
  }

  int(minInclusive: number, maxInclusive: number): number {
    return minInclusive + Math.floor(this.next() * (maxInclusive - minInclusive + 1));
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }

  shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }
}

/** Deterministic lightweight 2D value noise in pure TS (zero canvas/DOM dependencies) */
export function pureHash2D(x: number, y: number, salt: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export function pureValueNoise2D(x: number, y: number, salt: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = pureHash2D(ix, iy, salt);
  const b = pureHash2D(ix + 1, iy, salt);
  const c = pureHash2D(ix, iy + 1, salt);
  const d = pureHash2D(ix + 1, iy + 1, salt);
  return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
}

/** Computes organic dual-sine + noise coastline shift (in screen pixels) at an along-shore coordinate */
export function sampleOceanCoastShiftPx(
  ocean: OceanCoastSpec,
  alongPx: number,
  tx: number,
  ty: number,
  seedHash: number,
): number {
  const salt = (seedHash & 0xffff) + 911;
  const w1 = Math.sin(alongPx * ocean.waveFreq1 + ocean.wavePhase1) * ocean.waveAmp1;
  const w2 = Math.sin(alongPx * ocean.waveFreq2 + ocean.wavePhase2) * ocean.waveAmp2;
  const n = (pureValueNoise2D(tx * 0.22, ty * 0.22, salt) - 0.5) * 44;
  return w1 + w2 + n;
}

/**
 * Returns the exact tile & screen offset at `alongPx` along the coastline,
 * displaced by `seaOffsetPx` (`< 0` = dry land/beach, `0` = surf line, `> 0` = open ocean water).
 */
export function findOceanCoastPoint(
  ocean: OceanCoastSpec,
  cx: number,
  cy: number,
  alongPx: number,
  _seedHash: number,
  seaOffsetPx: number,
): { tx: number; ty: number; dxScr: number; dyScr: number } {
  const w1 = Math.sin(alongPx * ocean.waveFreq1 + ocean.wavePhase1) * ocean.waveAmp1;
  const w2 = Math.sin(alongPx * ocean.waveFreq2 + ocean.wavePhase2) * ocean.waveAmp2;
  const shift = w1 + w2;
  let dxScr = 0;
  let dyScr = 0;
  if (ocean.side === 'south') {
    dxScr = alongPx;
    dyScr = ocean.baseOffsetPx + shift + seaOffsetPx;
  } else if (ocean.side === 'east') {
    dxScr = ocean.baseOffsetPx + shift + seaOffsetPx;
    dyScr = alongPx;
  } else {
    dxScr = ocean.baseOffsetPx - shift - seaOffsetPx;
    dyScr = alongPx;
  }
  const t = screenOffsetToTile(cx, cy, dxScr, dyScr);
  return { tx: Math.round(t.tx * 10) / 10, ty: Math.round(t.ty * 10) / 10, dxScr, dyScr };
}

/** Generates a navigable Highland Ocean coastline bordering one edge of the valley */
export function makeOceanWaterBody(
  rng: SeededRng,
  cx: number,
  cy: number,
  seedHash: number,
  halfSpanX = 2800,
  halfSpanY = 1600,
): WaterBodySpec {
  const scaleX = halfSpanX / 2800;
  const scaleY = halfSpanY / 1600;
  const sides: readonly OceanSide[] = ['south', 'south', 'east', 'west'];
  const side = rng.pick(sides);
  const baseOffsetPx =
    side === 'south'
      ? rng.range(800, 880) * scaleY
      : side === 'east'
        ? rng.range(1380, 1520) * scaleX
        : rng.range(-1520, -1380) * scaleX;
  const waveAmp1 = rng.range(52, 86);
  const waveFreq1 = rng.range(0.0021, 0.0031);
  const wavePhase1 = rng.range(0, Math.PI * 2);
  const waveAmp2 = rng.range(24, 42);
  const waveFreq2 = rng.range(0.0046, 0.0068);
  const wavePhase2 = rng.range(0, Math.PI * 2);

  const rawOcean: OceanCoastSpec = {
    side,
    baseOffsetPx,
    waveAmp1,
    waveFreq1,
    wavePhase1,
    waveAmp2,
    waveFreq2,
    wavePhase2,
    villageCoveTx: cx,
    villageCoveTy: cy,
    worldCenterTx: cx,
    worldCenterTy: cy,
  };
  const cove = findOceanCoastPoint(rawOcean, cx, cy, 0, seedHash, -72);
  const ocean: OceanCoastSpec = {
    ...rawOcean,
    villageCoveTx: cove.tx,
    villageCoveTy: cove.ty,
  };
  const coastName =
    side === 'south'
      ? 'Southern Highland Ocean'
      : side === 'east'
        ? 'Eastern Highland Ocean'
        : 'Western Highland Ocean';
  const anchor = findOceanCoastPoint(ocean, cx, cy, 0, seedHash, 180);
  return {
    id: 'highland-ocean',
    name: coastName,
    kind: 'ocean',
    centerTx: anchor.tx,
    centerTy: anchor.ty,
    lobes: [],
    waterThreshold: 0.44,
    shoreThreshold: 0.27,
    boundRadius: 999,
    ocean,
  };
}

/** Builds a curved deep-water ocean sea lane between two coastal harbor berths */
export function buildOceanSeaRoute(
  ocean: OceanCoastSpec,
  startTx: number,
  startTy: number,
  endTx: number,
  endTy: number,
  cx: number,
  cy: number,
  seedHash: number,
  outwardBowPx = 110,
): TilePoint[] {
  const sScr = tileToScreenOffset(cx, cy, startTx, startTy);
  const eScr = tileToScreenOffset(cx, cy, endTx, endTy);
  const pts: TilePoint[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const arch = Math.sin(t * Math.PI) * outwardBowPx;
    const lx = sScr.dxScr + (eScr.dxScr - sScr.dxScr) * t;
    const ly = sScr.dyScr + (eScr.dyScr - sScr.dyScr) * t;
    const alongPx = ocean.side === 'south' ? lx : ly;
    const rawTile = screenOffsetToTile(cx, cy, lx, ly);
    const shift = sampleOceanCoastShiftPx(ocean, alongPx, rawTile.tx, rawTile.ty, seedHash);
    let dxScr = lx;
    let dyScr = ly;
    if (ocean.side === 'south') {
      const minY = ocean.baseOffsetPx + shift + 135 + arch;
      dyScr = Math.max(ly + arch * 0.55, minY);
    } else if (ocean.side === 'east') {
      const minX = ocean.baseOffsetPx + shift + 135 + arch;
      dxScr = Math.max(lx + arch * 0.55, minX);
    } else {
      const maxX = ocean.baseOffsetPx - shift - 135 - arch;
      dxScr = Math.min(lx - arch * 0.55, maxX);
    }
    const p = screenOffsetToTile(cx, cy, dxScr, dyScr);
    pts.push({
      tx: Math.round(p.tx * 10) / 10,
      ty: Math.round(p.ty * 10) / 10,
    });
  }
  return pts;
}

/**
 * Evaluates the exact organic multi-lobe procedural water & shoreline field at tile `(tx, ty)`.
 * Shared identically by `ForestTerrainStreamer`, `WorldMap` collisions/refills, and `MapUi` cartography!
 */
export function sampleProceduralWaterAt(
  waterBodies: readonly WaterBodySpec[],
  tx: number,
  ty: number,
  seedHash: number,
  worldCenterTx = 90,
  worldCenterTy = 90,
): WaterSampleResult {
  let bestField = 0;
  let bestBody: WaterBodySpec | null = null;
  let oceanResult: WaterSampleResult | null = null;
  const salt = (seedHash & 0xffff) + 73;

  for (let i = 0; i < waterBodies.length; i++) {
    const body = waterBodies[i];
    if (body.kind === 'ocean' && body.ocean) {
      const oCx = body.ocean.worldCenterTx ?? worldCenterTx;
      const oCy = body.ocean.worldCenterTy ?? worldCenterTy;
      const { dxScr, dyScr } = tileToScreenOffset(oCx, oCy, tx, ty);
      const alongPx = body.ocean.side === 'south' ? dxScr : dyScr;
      const shift = sampleOceanCoastShiftPx(body.ocean, alongPx, tx, ty, seedHash);
      const seaDistPx =
        body.ocean.side === 'south'
          ? dyScr - (body.ocean.baseOffsetPx + shift)
          : body.ocean.side === 'east'
            ? dxScr - (body.ocean.baseOffsetPx + shift)
            : body.ocean.baseOffsetPx - shift - dxScr;
      const inWater = seaDistPx >= 0;
      const inShore = !inWater && seaDistPx >= -58;
      if (inWater || inShore) {
        const depth = inWater ? Math.min(1.5, seaDistPx / 260) : 0;
        const field = body.waterThreshold + seaDistPx / 180;
        oceanResult = { inWater, inShore, depth, field, body };
      }
      continue;
    }

    const bdx = tx - body.centerTx;
    const bdy = ty - body.centerTy;
    const maxR = body.boundRadius + 2.5;
    if (bdx * bdx + bdy * bdy > maxR * maxR) continue;

    let sum = 0;
    for (let j = 0; j < body.lobes.length; j++) {
      const l = body.lobes[j];
      const dx = tx - l.tx;
      const dy = ty - l.ty;
      const lx = dx * l.cosR + dy * l.sinR;
      const ly = -dx * l.sinR + dy * l.cosR;
      const d2 = (lx * lx) / (l.rx * l.rx) + (ly * ly) / (l.ry * l.ry);
      if (d2 < 3.6) {
        sum += Math.exp(-d2 * 1.38);
      }
    }
    if (sum > 0.08) {
      const n =
        (pureValueNoise2D(tx * 0.55, ty * 0.55, salt + i * 19) - 0.5) * 0.16 +
        (pureValueNoise2D(tx * 1.45, ty * 1.45, salt + i * 19 + 7) - 0.5) * 0.07;
      const val = sum + n;
      if (val > bestField) {
        bestField = val;
        bestBody = body;
      }
    }
  }

  if (oceanResult && (!bestBody || oceanResult.inWater || oceanResult.field >= bestField)) {
    return oceanResult;
  }
  if (!bestBody) {
    return { inWater: false, inShore: false, depth: 0, field: 0, body: null };
  }
  const inWater = bestField >= bestBody.waterThreshold;
  const inShore = !inWater && bestField >= bestBody.shoreThreshold;
  const depth = inWater ? Math.min(1, (bestField - bestBody.waterThreshold) / 0.52) : 0;
  return { inWater, inShore, depth, field: bestField, body: bestBody };
}

export function screenOffsetToTile(
  centerTx: number,
  centerTy: number,
  dxScr: number,
  dyScr: number,
): { tx: number; ty: number } {
  const dtx = dxScr / 48 + dyScr / 24;
  const dty = dyScr / 24 - dxScr / 48;
  return { tx: centerTx + dtx, ty: centerTy + dty };
}

export function tileToScreenOffset(
  centerTx: number,
  centerTy: number,
  tx: number,
  ty: number,
): { dxScr: number; dyScr: number } {
  const dtx = tx - centerTx;
  const dty = ty - centerTy;
  return { dxScr: (dtx - dty) * 24, dyScr: (dtx + dty) * 12 };
}

export function compassLabelFromScreen(dxScr: number, dyScr: number): string {
  const angle = Math.atan2(dyScr, dxScr);
  const deg = ((angle * 180) / Math.PI + 360) % 360;
  if (deg >= 337.5 || deg < 22.5) return 'Eastern';
  if (deg < 67.5) return 'Southeastern';
  if (deg < 112.5) return 'Southern';
  if (deg < 157.5) return 'Southwestern';
  if (deg < 202.5) return 'Western';
  if (deg < 247.5) return 'Northwestern';
  if (deg < 292.5) return 'Northern';
  return 'Northeastern';
}

export function roundHalf(v: number): number {
  return Math.round(v * 2) / 2;
}

export function makeWaterBody(
  rng: SeededRng,
  id: string,
  name: string,
  kind: 'pond' | 'lake',
  centerTx: number,
  centerTy: number,
  sizeScale: number,
): WaterBodySpec {
  const lobeCount = kind === 'lake' ? rng.int(4, 6) : rng.int(2, 4);
  const lobes: WaterLobe[] = [];
  const baseRx = (kind === 'lake' ? rng.range(4.6, 6.4) : rng.range(2.2, 3.2)) * sizeScale;
  const baseRy = (kind === 'lake' ? rng.range(4.0, 5.8) : rng.range(1.9, 2.9)) * sizeScale;
  const baseRot = rng.range(0, Math.PI);
  lobes.push({
    tx: centerTx,
    ty: centerTy,
    rx: baseRx,
    ry: baseRy,
    cosR: Math.cos(baseRot),
    sinR: Math.sin(baseRot),
  });

  const shapeStyle = rng.int(0, 2);
  let maxExtent = Math.max(baseRx, baseRy);
  for (let i = 1; i < lobeCount; i++) {
    const a =
      shapeStyle === 0
        ? baseRot + (i % 2 === 0 ? 0.35 : Math.PI - 0.35) + rng.range(-0.45, 0.45)
        : (i / (lobeCount - 1)) * Math.PI * 2 + rng.range(-0.5, 0.5);
    const offsetDist =
      kind === 'lake'
        ? rng.range(2.6, 5.8) * sizeScale
        : rng.range(1.1, 2.3) * sizeScale;
    const ltx = centerTx + Math.cos(a) * offsetDist;
    const lty = centerTy + Math.sin(a) * offsetDist;
    const lrx = (kind === 'lake' ? rng.range(3.2, 5.2) : rng.range(1.5, 2.5)) * sizeScale;
    const lry = (kind === 'lake' ? rng.range(2.8, 4.8) : rng.range(1.4, 2.3)) * sizeScale;
    const rot = rng.range(0, Math.PI);
    lobes.push({
      tx: ltx,
      ty: lty,
      rx: lrx,
      ry: lry,
      cosR: Math.cos(rot),
      sinR: Math.sin(rot),
    });
    const ext = Math.hypot(ltx - centerTx, lty - centerTy) + Math.max(lrx, lry);
    if (ext > maxExtent) maxExtent = ext;
  }

  return {
    id,
    name,
    kind,
    centerTx,
    centerTy,
    lobes,
    waterThreshold: 0.44,
    shoreThreshold: 0.27,
    boundRadius: maxExtent + 1.8,
  };
}

export function buildCurvedRoad(
  rng: SeededRng,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  halfWidth: number,
  bowScale = 0.14,
): WorldRoadSegment[] {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const dist = Math.hypot(dx, dy);
  if (dist < 10) {
    return [{ x0, y0, x1, y1, halfWidth }];
  }
  const nx = -dy / dist;
  const ny = dx / dist;
  const sign = rng.next() < 0.5 ? -1 : 1;
  const bow1 = dist * rng.range(bowScale * 0.45, bowScale) * sign;
  const bow2 = dist * rng.range(bowScale * 0.2, bowScale * 0.7) * -sign;

  if (dist > 34) {
    const m1x = x0 + dx * 0.34 + nx * bow1;
    const m1y = y0 + dy * 0.34 + ny * bow1;
    const m2x = x0 + dx * 0.68 + nx * bow2;
    const m2y = y0 + dy * 0.68 + ny * bow2;
    return [
      { x0, y0, x1: m1x, y1: m1y, halfWidth },
      { x0: m1x, y0: m1y, x1: m2x, y1: m2y, halfWidth },
      { x0: m2x, y0: m2y, x1, y1, halfWidth },
    ];
  }

  const mx = x0 + dx * 0.5 + nx * bow1;
  const my = y0 + dy * 0.5 + ny * bow1;
  return [
    { x0, y0, x1: mx, y1: my, halfWidth },
    { x0: mx, y0: my, x1, y1, halfWidth },
  ];
}
