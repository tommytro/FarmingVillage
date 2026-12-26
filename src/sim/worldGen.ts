import type { CaveEntranceSpec, CaveTier } from './caveGen';
import type { EnemyKind } from './enemies';
import type { ItemId } from './items';
import type { WorldPoiDef } from './worldMapState';

/**
 * Pure TypeScript Deterministic Seeded Procedural World Generator (`src/sim/worldGen.ts`).
 * Zero PixiJS / DOM dependencies — shared identically by solo play, Save & Load deltas,
 * 2-4 player co-op hosts, and future dedicated Node.js friend-group servers!
 *
 * Layered Pipeline:
 *  1. Seed Hashing & Deterministic PRNG (`mulberry32`) + 2D Fractal Noise
 *  2. Guaranteed Safe Central Forest Clearing Camp + Variable-Shape/Size Procedural Water Bodies
 *     (organic multi-lobe Camp Pond + outer-world Woodland Ponds & massive Highland Lakes ready for Boats!)
 *  3. Screen-Space Radial Distance-Ring Placement (min-spacing validated):
 *     - Random count (`4–7`) & varied shapes of Bandit Camps (`open_outpost`, `l_stockade`,
 *       `horseshoe_stockade`, `toll_roadblock`, `timber_fortress`, `massive_stone_fortress`)
 *     - Guaranteed mid-ring Captive Scout Outpost (captive Elara)
 *     - Massive Stone-Walled Fortresses (`14x14`) with Stone Walls, Twin-Towered Stone Gatehouses,
 *       Bandit Heavy Knights, Bandit Crossbowmen, Bandit King Boss & double Treasure Vaults!
 *     - Resource Outcrops (Iron Ridges, Timber Glades) & Wildlife Territories (Boars, Wolves)
 *  4. Organic Curved Dirt Trail / Road Network connecting Camp -> Camps & Ridges (water-avoiding)
 *  5. Dynamic Emission of `WaterBodySpec[]`, `FortressGateSpec[]`, `WorldPoiDef[]`, `EnemySpawnSpec[]`,
 *     `LootChestSpec[]`, `WallColliderRect[]` & Shoreline/Forest Ecology
 */

export const WORLD_GEN_VERSION = 3;
export const DEFAULT_WORLD_WIDTH = 180;
export const DEFAULT_WORLD_HEIGHT = 180;
export const DEFAULT_WORLD_CENTER_TX = 90;
export const DEFAULT_WORLD_CENTER_TY = 90;

export interface TilePoint {
  readonly tx: number;
  readonly ty: number;
}

export interface WaterLobe {
  readonly tx: number;
  readonly ty: number;
  readonly rx: number;
  readonly ry: number;
  readonly cosR: number;
  readonly sinR: number;
}

export interface WaterBodySpec {
  readonly id: string;
  readonly name: string;
  readonly kind: 'pond' | 'lake';
  readonly centerTx: number;
  readonly centerTy: number;
  readonly lobes: readonly WaterLobe[];
  /** Width of shallow wet-pebble shore ring around the water basin (in metaball field units) */
  readonly shoreThreshold: number;
  readonly waterThreshold: number;
  /** Conservative outer bounding radius in tiles for fast broadphase & placement exclusion */
  readonly boundRadius: number;
}

export interface WallColliderRect {
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
  /** Present on interactive Fortress Gate colliders (solid when closed, open when swung open) */
  readonly gateId?: string;
}

export interface FortressGateSpec {
  readonly id: string;
  readonly propId: string;
  readonly label: string;
  readonly style: 'timber' | 'stone';
  readonly tx: number;
  readonly ty: number;
}

export interface FortressOutlineSpec {
  readonly id: string;
  readonly style: 'timber' | 'stone';
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
}

export interface WorldRoadSegment {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
  readonly halfWidth: number;
}

export interface ClearingPadSpec {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly stoneCore: boolean;
}

export interface RectPadSpec {
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
  readonly stoneMinTx?: number;
  readonly stoneMaxTx?: number;
  readonly stoneMinTy?: number;
  readonly stoneMaxTy?: number;
  readonly fullStoneCourtyard?: boolean;
  readonly gateApproachTiles?: ReadonlyArray<{ readonly tx: number; readonly ty: number }>;
}

export interface MeadowGladeSpec {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export type WorldPropKind =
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
  | 'stoneFortWall'
  | 'stoneGateClosed'
  | 'stoneGateOpen'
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
  | 'mushrooms';

export interface BlueprintPropSpec {
  readonly id: string;
  readonly kind: WorldPropKind;
  readonly tx: number;
  readonly ty: number;
  readonly anchorX: number;
  readonly anchorY: number;
  readonly flipX?: boolean;
  readonly depthBias?: number;
  readonly occluder?: boolean;
  readonly occludeBox?: { readonly dx: number; readonly dy: number; readonly w: number; readonly h: number };
}

export interface EnemySpawnSpec {
  readonly id: string;
  readonly kind: EnemyKind;
  readonly tx: number;
  readonly ty: number;
}

export interface LootChestSpec {
  readonly id: string;
  readonly label: string;
  readonly tx: number;
  readonly ty: number;
  readonly items: ReadonlyArray<readonly [ItemId, number]>;
}

export interface CaptiveSpawnSpec {
  readonly id: string;
  readonly name: string;
  readonly tx: number;
  readonly ty: number;
}

export interface ExclusionCircle {
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
}

export interface ExclusionBox {
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
}

export interface GeneratedWorldBlueprint {
  readonly seed: string;
  readonly seedHash: number;
  readonly genVersion: number;
  readonly width: number;
  readonly height: number;
  readonly centerTx: number;
  readonly centerTy: number;
  /** Primary camp pond center (guaranteed nearby for Watering Can refills!) */
  readonly pondTile: TilePoint;
  /** All procedural variable-shape/size water bodies (starter Camp Pond + outer Ponds & Highland Lakes!) */
  readonly waterBodies: readonly WaterBodySpec[];
  /** All interactive fortress gates (timber or heavy iron-bound stone gatehouses) */
  readonly gates: readonly FortressGateSpec[];
  /** Perimeter outlines for all walled fortresses rendered on the M World Map once revealed */
  readonly fortressOutlines: readonly FortressOutlineSpec[];
  /** Total procedurally rolled bandit camps & strongholds in this seed */
  readonly banditCampCount: number;
  /** True if this seed rolled at least one Massive Stone-Walled Fortress */
  readonly hasStoneFortress: boolean;
  /** Guaranteed safe central camp clearing radius */
  readonly safeCampRadius: number;
  /** Grassy meadow glades carved into the surrounding mossy Highland woods */
  readonly meadowGlades: readonly MeadowGladeSpec[];
  /** Curved organic dirt trails linking central camp to camps, ridges & future cities */
  readonly roads: readonly WorldRoadSegment[];
  /** Circular camp/outpost dirt courtyards */
  readonly clearingPads: readonly ClearingPadSpec[];
  /** Rectangular fortified courtyards (Timber & Massive Stone Fortresses) */
  readonly rectPads: readonly RectPadSpec[];
  /** Exact tile-axis palisade, stone wall & gate colliders (movement physics & F3 debug wireframes) */
  readonly wallRects: readonly WallColliderRect[];
  /** Tree exclusion circles & boxes keeping camps, fortresses, lakes & glades clear */
  readonly treeExclusionCircles: readonly ExclusionCircle[];
  readonly treeExclusionBoxes: readonly ExclusionBox[];
  /** All camp, fortress, shoreline & resource props */
  readonly structureProps: readonly BlueprintPropSpec[];
  readonly decorProps: readonly BlueprintPropSpec[];
  /** Dynamic spawns for EnemyManager, StorageManager, VillagerManager & WorldMapState */
  readonly enemySpawns: readonly EnemySpawnSpec[];
  readonly lootChests: readonly LootChestSpec[];
  readonly captiveSpawn: CaptiveSpawnSpec;
  /** Procedurally placed enterable rocky Cave Outcroppings across the valley */
  readonly caveEntrances: readonly CaveEntranceSpec[];
  readonly pois: readonly WorldPoiDef[];
}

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
function pureHash2D(x: number, y: number, salt: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function pureValueNoise2D(x: number, y: number, salt: number): number {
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

export interface WaterSampleResult {
  readonly inWater: boolean;
  readonly inShore: boolean;
  /** Smooth 0..1+ depth inside water (0 = shoreline edge, 1 = deep lake center) */
  readonly depth: number;
  /** Smooth scalar field value (higher = deeper inside water) */
  readonly field: number;
  readonly body: WaterBodySpec | null;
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
): WaterSampleResult {
  let bestField = 0;
  let bestBody: WaterBodySpec | null = null;
  const salt = (seedHash & 0xffff) + 73;

  for (let i = 0; i < waterBodies.length; i++) {
    const body = waterBodies[i];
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
      // Crisp organic shoreline ripple noise so every pond & lake edge feels hand-drawn!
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

  if (!bestBody) {
    return { inWater: false, inShore: false, depth: 0, field: 0, body: null };
  }
  const inWater = bestField >= bestBody.waterThreshold;
  const inShore = !inWater && bestField >= bestBody.shoreThreshold;
  const depth = inWater ? Math.min(1, (bestField - bestBody.waterThreshold) / 0.52) : 0;
  return { inWater, inShore, depth, field: bestField, body: bestBody };
}

function screenOffsetToTile(
  centerTx: number,
  centerTy: number,
  dxScr: number,
  dyScr: number,
): { tx: number; ty: number } {
  const dtx = dxScr / 48 + dyScr / 24;
  const dty = dyScr / 24 - dxScr / 48;
  return { tx: centerTx + dtx, ty: centerTy + dty };
}

function tileToScreenOffset(
  centerTx: number,
  centerTy: number,
  tx: number,
  ty: number,
): { dxScr: number; dyScr: number } {
  const dtx = tx - centerTx;
  const dty = ty - centerTy;
  return { dxScr: (dtx - dty) * 24, dyScr: (dtx + dty) * 12 };
}

function compassLabelFromScreen(dxScr: number, dyScr: number): string {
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

function roundHalf(v: number): number {
  return Math.round(v * 2) / 2;
}

function makeWaterBody(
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

  // Add connected organic bays/coves/lobes to create kidney, crescent, forked, or sprawling lake shapes!
  const shapeStyle = rng.int(0, 2); // 0 = elongated crescent/kidney, 1 = clover/bays, 2 = wide sprawling basin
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

function buildCurvedRoad(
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

type RaiderCampShape = 'open_outpost' | 'l_stockade' | 'horseshoe_stockade' | 'toll_roadblock' | 'east_bastion';

interface RaiderLootTheme {
  readonly key: string;
  readonly nameSuffix: string;
  readonly description: string;
  readonly items: ReadonlyArray<readonly [ItemId, number]>;
}

const RAIDER_LOOT_THEMES: readonly RaiderLootTheme[] = [
  {
    key: 'stockade',
    nameSuffix: 'Raider Stockade',
    description: 'Fortified timber-raider camp hidden in the pines with a stocked supply chest.',
    items: [
      ['timber_log', 28],
      ['rough_stone', 12],
      ['wild_hide', 8],
      ['turnip_seed', 6],
      ['root_stew', 3],
    ],
  },
  {
    key: 'toll',
    nameSuffix: 'Toll Camp',
    description: 'Palisade roadblock camp along the frontier trail guarding stolen ore and provisions.',
    items: [
      ['iron_ore', 16],
      ['rough_stone', 10],
      ['iron_ingot', 4],
      ['carrot_seed', 6],
      ['berry_tart', 4],
    ],
  },
  {
    key: 'quarry',
    nameSuffix: 'Quarry Camp',
    description: 'Raider mining encampment holding iron ingots and a Reinforced Pickaxe.',
    items: [
      ['steel_pickaxe', 1],
      ['iron_ore', 20],
      ['iron_ingot', 8],
      ['rough_stone', 18],
      ['roasted_meat', 4],
    ],
  },
  {
    key: 'hunters',
    nameSuffix: 'Poacher Encampment',
    description: 'Outlaw hunting camp stocked with cured hides, roasted game, and salvaged iron.',
    items: [
      ['wild_hide', 14],
      ['roasted_meat', 6],
      ['iron_ingot', 5],
      ['wheat_seed', 8],
      ['timber_log', 16],
    ],
  },
  {
    key: 'forge',
    nameSuffix: 'Smuggler Outpost',
    description: 'Bandit supply post packed with smelted bars, lumber, and trail rations.',
    items: [
      ['iron_ingot', 10],
      ['iron_ore', 14],
      ['rough_stone', 16],
      ['root_stew', 4],
      ['berry_tart', 4],
    ],
  },
];

/**
 * Deterministically builds a complete, playable, non-overlapping `GeneratedWorldBlueprint`
 * for any seed string!
 */
export function generateWorldBlueprint(
  seedInput: string,
  width = DEFAULT_WORLD_WIDTH,
  height = DEFAULT_WORLD_HEIGHT,
): GeneratedWorldBlueprint {
  const seed = normalizeWorldSeed(seedInput);
  const seedHash = hashSeedString(seed);
  const rng = new SeededRng(seedHash);

  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);

  // =========================================================================
  // 1. GUARANTEED SAFE CENTRAL CAMP + RANDOM-SHAPE/SIZE CAMP POND
  // =========================================================================
  const campPondScale = rng.range(0.85, 1.28); // Cozy pond -> wide multi-cove pond!
  const pondClearDist = 6.2 + campPondScale * 2.1;
  const pondDirAngles = [
    Math.PI * 0.14, // SE meadow
    -Math.PI * 0.16, // East clearing rim
    Math.PI * 0.48, // South spring
    Math.PI * 0.82, // SW mossy cove
  ];
  const pondAngle = rng.pick(pondDirAngles) + rng.range(-0.14, 0.14);
  const pondCenterTx = roundHalf(cx + Math.cos(pondAngle) * pondClearDist);
  const pondCenterTy = roundHalf(cy + Math.sin(pondAngle) * pondClearDist);

  const waterBodies: WaterBodySpec[] = [];
  const campPond = makeWaterBody(rng, 'camp-pond', 'Highland Forest Pond', 'pond', pondCenterTx, pondCenterTy, campPondScale);
  waterBodies.push(campPond);

  const placedAnchors: Array<{ tx: number; ty: number; radius: number }> = [
    { tx: cx, ty: cy, radius: 19.5 }, // Safe central village clearing
    { tx: campPond.centerTx, ty: campPond.centerTy, radius: campPond.boundRadius + 3.0 },
  ];

  const isInsidePlayableScreen = (tx: number, ty: number, marginX = 1980, marginY = 1010): boolean => {
    if (tx < 18 || ty < 18 || tx > width - 18 || ty > height - 18) return false;
    const { dxScr, dyScr } = tileToScreenOffset(cx, cy, tx, ty);
    return Math.abs(dxScr) <= marginX && Math.abs(dyScr) <= marginY;
  };

  const placeInSector = (
    angleCenter: number,
    angleSpread: number,
    minNormR: number,
    maxNormR: number,
    selfRadius: number,
    snapInt = false,
  ): { tx: number; ty: number; dxScr: number; dyScr: number } => {
    const maxRxScr = 1900;
    const maxRyScr = 970;

    for (let attempt = 0; attempt < 95; attempt++) {
      const spread = attempt < 50 ? angleSpread : Math.PI;
      const angle = angleCenter + rng.range(-spread, spread);
      const rNorm = rng.range(minNormR, maxNormR);
      const dxScr = Math.cos(angle) * maxRxScr * rNorm;
      const dyScr = Math.sin(angle) * maxRyScr * rNorm;
      const raw = screenOffsetToTile(cx, cy, dxScr, dyScr);
      const tx = snapInt ? Math.round(raw.tx) : roundHalf(raw.tx);
      const ty = snapInt ? Math.round(raw.ty) : roundHalf(raw.ty);

      if (!isInsidePlayableScreen(tx, ty)) continue;
      let tooClose = false;
      for (const a of placedAnchors) {
        if (Math.hypot(tx - a.tx, ty - a.ty) < a.radius + selfRadius) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        placedAnchors.push({ tx, ty, radius: selfRadius });
        const scr = tileToScreenOffset(cx, cy, tx, ty);
        return { tx, ty, dxScr: scr.dxScr, dyScr: scr.dyScr };
      }
    }

    const fallbackAngle = angleCenter;
    const rNorm = (minNormR + maxNormR) * 0.5;
    const raw = screenOffsetToTile(
      cx,
      cy,
      Math.cos(fallbackAngle) * 1600 * rNorm,
      Math.sin(fallbackAngle) * 840 * rNorm,
    );
    const tx = snapInt ? Math.round(raw.tx) : roundHalf(raw.tx);
    const ty = snapInt ? Math.round(raw.ty) : roundHalf(raw.ty);
    placedAnchors.push({ tx, ty, radius: selfRadius });
    const scr = tileToScreenOffset(cx, cy, tx, ty);
    return { tx, ty, dxScr: scr.dxScr, dyScr: scr.dyScr };
  };

  // =========================================================================
  // 2. OUTER-WORLD PROCEDURAL PONDS & MASSIVE HIGHLAND LAKES (BOATS READY!)
  // =========================================================================
  const baseRotation = rng.range(0, Math.PI * 2);
  const lakeRoll = rng.next();
  const spawnGreatLake = lakeRoll < 0.72; // 72% chance every world features a sprawling Highland Lake!
  const outerWaterCount = spawnGreatLake ? rng.int(1, 2) : rng.int(1, 2);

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
    pois.push({
      id: `poi-water-${wi + 1}`,
      name: wName,
      description: isLake
        ? 'Expansive deep Highland lake with rocky coves — prime waters for future docks and boats!'
        : 'Secluded spring-fed pond tucked deep in the timberlands.',
      category: 'landmark',
      tx: body.centerTx,
      ty: body.centerTy,
      discoverRadius: Math.max(9.0, body.boundRadius + 3.5),
    });
  }

  // =========================================================================
  // 3. RANDOM NUMBER (4–7) & RANDOM SHAPES OF BANDIT CAMPS + STONE FORTRESSES!
  // =========================================================================
  const totalBanditCamps = rng.int(4, 7);
  // Primary Warlord Fortress rolls Massive Stone-Walled Citadel (~60%) vs Timber Fortress (~40%)
  const primaryIsStoneFort = rng.next() < 0.62;
  // On bigger worlds (6-7 camps), also allow a 2nd outer Fortress (timber or stone bastion)!
  const hasSecondaryFort = totalBanditCamps >= 6 && rng.next() < 0.65;
  const secondaryIsStone = hasSecondaryFort && (!primaryIsStoneFort || rng.next() < 0.45);
  const raiderCampCount = Math.max(2, totalBanditCamps - 1 - (hasSecondaryFort ? 2 : 1));

  const structureProps: BlueprintPropSpec[] = [];
  const decorProps: BlueprintPropSpec[] = [];
  const wallRects: WallColliderRect[] = [];
  const gates: FortressGateSpec[] = [];
  const fortressOutlines: FortressOutlineSpec[] = [];
  const roads: WorldRoadSegment[] = [];
  const meadowGlades: MeadowGladeSpec[] = [];
  const clearingPads: ClearingPadSpec[] = [];
  const rectPads: RectPadSpec[] = [];
  const treeExclusionCircles: ExclusionCircle[] = [
    { cx: cx + 1.0, cy: cy + 0.6, rx: 12.6, ry: 10.8 },
  ];
  const treeExclusionBoxes: ExclusionBox[] = [];
  const enemySpawns: EnemySpawnSpec[] = [];
  const lootChests: LootChestSpec[] = [];

  for (const wb of waterBodies) {
    treeExclusionCircles.push({
      cx: wb.centerTx,
      cy: wb.centerTy,
      rx: wb.boundRadius + 1.4,
      ry: wb.boundRadius + 1.4,
    });
  }

  // Central Safe Forest Camp Props (generous 1:1 human-scale spacing around camp tent & hearth!)
  structureProps.push(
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
    {
      id: 'camp-fire',
      kind: 'campfire',
      tx: cx + 0.8,
      ty: cy - 0.2,
      anchorX: 0.5,
      anchorY: 0.92,
      depthBias: 24,
    },
    {
      id: 'camp-supplies',
      kind: 'campSupplies',
      tx: cx - 6.0,
      ty: cy - 1.2,
      anchorX: 0.5,
      anchorY: 0.92,
    },
    {
      id: 'camp-bench',
      kind: 'campBench',
      tx: cx - 2.4,
      ty: cy + 2.4,
      anchorX: 0.5,
      anchorY: 0.92,
    },
    {
      id: 'town-task-board',
      kind: 'townTaskBoard',
      tx: cx + 2.2,
      ty: cy - 3.4,
      anchorX: 0.5,
      anchorY: 0.92,
      depthBias: 18,
    },
  );

  // Helper to stamp either a 1:1 Timber Fortress (12x12) OR a Massive 1:1 Stone-Walled Citadel (18x18)!
  const stampFortress = (
    fortId: string,
    isPrimary: boolean,
    isStone: boolean,
    sectorAngle: number,
  ): { tx: number; ty: number; gateTx: number; gateTy: number } => {
    const halfSpan = isStone ? 9 : 6; // 18x18 monumental 1:1 stone citadel vs 12x12 timber fortress!
    const loc = placeInSector(sectorAngle, 0.34, 0.68, 0.87, halfSpan + 6.5, true);
    const minTx = loc.tx - halfSpan;
    const maxTx = loc.tx + halfSpan;
    const minTy = loc.ty - halfSpan;
    const maxTy = loc.ty + halfSpan;
    const gateTx = loc.tx;
    const gateTy = maxTy;
    const gateId = isPrimary ? 'bandit-fortress-gate' : `${fortId}-gate`;
    const wallKind: WorldPropKind = isStone ? 'stoneFortWall' : 'palisadeWall';
    const gateKind: WorldPropKind = isStone ? 'stoneGateClosed' : 'banditGateClosed';
    const wallAnchorY = isStone ? 0.795 : 0.804;
    const gateAnchorY = isStone ? 0.828 : 0.809;
    const wallStep = isStone ? 3.4 : 2.6;

    rectPads.push({
      minTx,
      maxTx,
      minTy,
      maxTy,
      fullStoneCourtyard: isStone,
      stoneMinTx: minTx + 3,
      stoneMaxTx: maxTx - 3,
      stoneMinTy: minTy + 2,
      stoneMaxTy: maxTy - 3,
      gateApproachTiles: [
        { tx: gateTx - 1, ty: gateTy },
        { tx: gateTx, ty: gateTy },
        { tx: gateTx + 1, ty: gateTy },
        { tx: gateTx, ty: gateTy + 1 },
        { tx: gateTx, ty: gateTy + 2 },
      ],
    });
    fortressOutlines.push({
      id: fortId,
      style: isStone ? 'stone' : 'timber',
      minTx,
      maxTx,
      minTy,
      maxTy,
    });
    treeExclusionBoxes.push({
      minTx: minTx - 4.0,
      maxTx: maxTx + 4.0,
      minTy: minTy - 4.0,
      maxTy: maxTy + 4.5,
    });

    const sampleSpan = (start: number, end: number, maxStep: number): number[] => {
      if (end < start) return [];
      const segments = Math.max(1, Math.ceil((end - start) / maxStep));
      const pts: number[] = [];
      for (let i = 0; i <= segments; i++) {
        pts.push(Math.round((start + ((end - start) * i) / segments) * 10) / 10);
      }
      return pts;
    };
    const cornerMargin = isStone ? 1.4 : 1.0;

    // NW Top Wall (along minTy)
    for (const x of sampleSpan(minTx + cornerMargin, maxTx - cornerMargin, wallStep)) {
      structureProps.push({
        id: `${fortId}-nw-${Math.round(x * 10)}`,
        kind: wallKind,
        tx: x,
        ty: minTy,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        depthBias: 8,
      });
    }
    // SW Left Wall (along minTx)
    for (const y of sampleSpan(minTy + cornerMargin, maxTy - cornerMargin, wallStep)) {
      structureProps.push({
        id: `${fortId}-sw-${Math.round(y * 10)}`,
        kind: wallKind,
        tx: minTx,
        ty: y,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        flipX: true,
        depthBias: 8,
      });
    }
    // NE Right Wall (along maxTx)
    for (const y of sampleSpan(minTy + cornerMargin, maxTy - cornerMargin, wallStep)) {
      structureProps.push({
        id: `${fortId}-ne-${Math.round(y * 10)}`,
        kind: wallKind,
        tx: maxTx,
        ty: y,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        flipX: true,
        depthBias: 8,
      });
    }
    // SE Front Wall (along maxTy, leaving central archway for the 1:1 Gatehouse!)
    const gateClear = isStone ? 3.5 : 2.5;
    for (const x of sampleSpan(minTx + cornerMargin, gateTx - gateClear, wallStep)) {
      structureProps.push({
        id: `${fortId}-sel-${Math.round(x * 10)}`,
        kind: wallKind,
        tx: x,
        ty: maxTy,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        depthBias: 10,
      });
    }
    for (const x of sampleSpan(gateTx + gateClear, maxTx - cornerMargin, wallStep)) {
      structureProps.push({
        id: `${fortId}-ser-${Math.round(x * 10)}`,
        kind: wallKind,
        tx: x,
        ty: maxTy,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        depthBias: 10,
      });
    }

    // Interactive 1:1 Gatehouse
    const gateLabel = isStone ? 'Stone Fortress Gate' : 'Bandit Fortress Gate';
    structureProps.push({
      id: gateId,
      kind: gateKind,
      tx: gateTx,
      ty: gateTy,
      anchorX: 0.5,
      anchorY: gateAnchorY,
      depthBias: 18,
      occluder: true,
      occludeBox: isStone
        ? { dx: -94, dy: -214, w: 188, h: 162 }
        : { dx: -76, dy: -136, w: 152, h: 100 },
    });
    gates.push({
      id: gateId,
      propId: gateId,
      label: gateLabel,
      style: isStone ? 'stone' : 'timber',
      tx: gateTx,
      ty: gateTy,
    });

    // Exact tile-axis solid perimeter & gate colliders (thick enough to block dodge dashes cleanly!)
    const wallHalfThick = isStone ? 0.5 : 0.36;
    const gateHalfOpen = isStone ? 1.65 : 1.4;
    wallRects.push(
      { minTx: minTx - 0.55, maxTx: maxTx + 0.55, minTy: minTy - wallHalfThick, maxTy: minTy + wallHalfThick },
      { minTx: minTx - wallHalfThick, maxTx: minTx + wallHalfThick, minTy: minTy - wallHalfThick, maxTy: maxTy + wallHalfThick },
      { minTx: maxTx - wallHalfThick, maxTx: maxTx + wallHalfThick, minTy: minTy - wallHalfThick, maxTy: maxTy + wallHalfThick },
      { minTx: minTx - 0.55, maxTx: gateTx - gateHalfOpen + 0.1, minTy: maxTy - wallHalfThick, maxTy: maxTy + wallHalfThick },
      { minTx: gateTx + gateHalfOpen - 0.1, maxTx: maxTx + 0.55, minTy: maxTy - wallHalfThick, maxTy: maxTy + wallHalfThick },
      {
        minTx: gateTx - gateHalfOpen,
        maxTx: gateTx + gateHalfOpen,
        minTy: maxTy - wallHalfThick,
        maxTy: maxTy + wallHalfThick,
        gateId,
      },
    );

    // Inner Courtyard Props
    structureProps.push(
      {
        id: `${fortId}-campfire`,
        kind: 'campfire',
        tx: loc.tx,
        ty: loc.ty + 0.8,
        anchorX: 0.5,
        anchorY: 0.92,
        depthBias: 20,
      },
      {
        id: `${fortId}-supplies-w`,
        kind: 'campSupplies',
        tx: minTx + 2.4,
        ty: minTy + 2.4,
        anchorX: 0.5,
        anchorY: 0.92,
      },
      {
        id: `${fortId}-supplies-e`,
        kind: 'campSupplies',
        tx: maxTx - 2.2,
        ty: minTy + 2.6,
        anchorX: 0.5,
        anchorY: 0.92,
      },
      {
        id: `${fortId}-bench-e`,
        kind: 'campBench',
        tx: maxTx - 2.6,
        ty: minTy + 5.2,
        anchorX: 0.5,
        anchorY: 0.92,
      },
    );
    if (isStone) {
      structureProps.push({
        id: `${fortId}-bench-w`,
        kind: 'campBench',
        tx: minTx + 2.6,
        ty: minTy + 5.2,
        anchorX: 0.5,
        anchorY: 0.92,
      });
    }

    // Garrison Spawns (Stone Fortresses feature Heavy Knights & Crossbowmen!)
    if (isStone) {
      enemySpawns.push(
        { id: `${fortId}-knight-1`, kind: 'bandit_knight', tx: loc.tx - 2.8, ty: loc.ty + 3.2 },
        { id: `${fortId}-knight-2`, kind: 'bandit_knight', tx: loc.tx + 2.8, ty: loc.ty + 3.2 },
        { id: `${fortId}-sword-1`, kind: 'bandit_swordsman', tx: loc.tx, ty: loc.ty + 2.4 },
        { id: `${fortId}-xbow-1`, kind: 'bandit_crossbowman', tx: loc.tx - 3.8, ty: loc.ty - 1.4 },
        { id: `${fortId}-xbow-2`, kind: 'bandit_crossbowman', tx: loc.tx + 3.8, ty: loc.ty - 1.4 },
        { id: `${fortId}-archer-1`, kind: 'bandit_archer', tx: loc.tx - 1.6, ty: loc.ty - 3.0 },
      );
      if (isPrimary) {
        enemySpawns.push(
          { id: `${fortId}-knight-3`, kind: 'bandit_knight', tx: loc.tx + 1.8, ty: loc.ty - 2.6 },
          { id: 'bandit-king', kind: 'bandit_king', tx: loc.tx, ty: loc.ty - 1.2 },
        );
      } else {
        enemySpawns.push({ id: `${fortId}-knight-boss`, kind: 'bandit_knight', tx: loc.tx, ty: loc.ty - 1.2 });
      }
    } else {
      enemySpawns.push(
        { id: `${fortId}-sword-1`, kind: 'bandit_swordsman', tx: loc.tx - 2.0, ty: loc.ty + 2.6 },
        { id: `${fortId}-sword-2`, kind: 'bandit_swordsman', tx: loc.tx + 2.0, ty: loc.ty + 2.6 },
        { id: `${fortId}-sword-3`, kind: 'bandit_swordsman', tx: loc.tx, ty: loc.ty + 1.3 },
        { id: `${fortId}-archer-1`, kind: 'bandit_archer', tx: loc.tx - 2.8, ty: loc.ty - 1.0 },
        { id: `${fortId}-archer-2`, kind: 'bandit_archer', tx: loc.tx + 2.8, ty: loc.ty - 1.0 },
      );
      if (isPrimary) {
        enemySpawns.push({ id: 'bandit-king', kind: 'bandit_king', tx: loc.tx, ty: loc.ty - 0.9 });
      } else {
        enemySpawns.push({ id: `${fortId}-xbow-lead`, kind: 'bandit_crossbowman', tx: loc.tx, ty: loc.ty - 1.0 });
      }
    }

    // Treasure Vault Chests
    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);
    if (isPrimary) {
      lootChests.push({
        id: 'bandit-fortress-chest',
        label: isStone ? "Warlord Citadel's Vault" : "Bandit King's Treasure Chest",
        tx: loc.tx,
        ty: minTy + 2.4,
        items: [
          ['steel_sword', 1],
          ['iron_ingot', isStone ? 10 : 6],
          ['iron_ore', isStone ? 16 : 10],
          ['timber_log', 18],
          ['rough_stone', isStone ? 24 : 14],
          ['roasted_meat', 5],
        ],
      });
      if (isStone) {
        lootChests.push({
          id: 'bandit-citadel-armory',
          label: 'Stone Citadel Armory Chest',
          tx: loc.tx + 2.6,
          ty: minTy + 2.6,
          items: [
            ['steel_pickaxe', 1],
            ['iron_ingot', 8],
            ['root_stew', 4],
            ['berry_tart', 4],
            ['wild_hide', 10],
          ],
        });
      }
    } else {
      lootChests.push({
        id: `bandit-${fortId}-chest`,
        label: isStone ? `${dir} Stone Keep Chest` : `${dir} Timber Fort Chest`,
        tx: loc.tx,
        ty: minTy + 2.4,
        items: [
          ['iron_axe', 1],
          ['iron_ingot', isStone ? 9 : 6],
          ['rough_stone', isStone ? 20 : 12],
          ['roasted_meat', 4],
        ],
      });
    }

    pois.push({
      id: isPrimary ? 'bandit_fortress_ne' : `poi-${fortId}`,
      name: isPrimary
        ? isStone
          ? "Bandit King's Stone Citadel"
          : "Bandit King's Fortress"
        : isStone
          ? `${dir} Stone Bastion`
          : `${dir} Timber Fort`,
      description: isStone
        ? `Massive stone-walled fortress in the ${dir.toLowerCase()} wilds — garrisoned by Bandit Heavy Knights, Crossbowmen${isPrimary ? ' & the Bandit King!' : '!'}`
        : `Walled timber stronghold in the ${dir.toLowerCase()} wilds — guarded by Swordsmen, Archers${isPrimary ? ' & the Bandit King!' : '!'}`,
      category: 'danger',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: isStone ? 14.5 : 12.0,
    });

    return { tx: loc.tx, ty: loc.ty, gateTx, gateTy };
  };

  // 3A. Mid-Ring Captive Outpost (holding Elara along Sector 0 approach!)
  const captiveCamp = placeInSector(baseRotation + rng.range(-0.18, 0.18), 0.24, 0.34, 0.44, 8.5, false);
  const captiveTx = roundHalf(captiveCamp.tx - 1.3);
  const captiveTy = roundHalf(captiveCamp.ty + 0.2);
  clearingPads.push({ cx: captiveCamp.tx, cy: captiveCamp.ty, rx: 4.1, ry: 3.7, stoneCore: false });
  treeExclusionCircles.push({ cx: captiveCamp.tx, cy: captiveCamp.ty, rx: 5.4, ry: 5.4 });
  structureProps.push(
    { id: 'bandit-outpost-fire', kind: 'campfire', tx: captiveCamp.tx + 0.4, ty: captiveCamp.ty + 0.0, anchorX: 0.5, anchorY: 0.92, depthBias: 20 },
    { id: 'bandit-outpost-supplies', kind: 'campSupplies', tx: captiveCamp.tx - 1.8, ty: captiveCamp.ty - 1.8, anchorX: 0.5, anchorY: 0.92 },
    { id: 'bandit-captive-post', kind: 'captivePost', tx: captiveTx + 0.45, ty: captiveTy - 0.15, anchorX: 0.5, anchorY: 0.92, depthBias: 12 },
  );
  // 50% chance the Captive Outpost also has a light back-wall palisade screen!
  if (rng.next() < 0.5) {
    for (const ox of [-1.4, 1.2]) {
      structureProps.push({
        id: `captive-screen-${ox}`,
        kind: 'palisadeWall',
        tx: captiveCamp.tx + ox,
        ty: captiveCamp.ty - 3.4,
        anchorX: 0.5,
        anchorY: 0.8,
        depthBias: 8,
      });
    }
    wallRects.push({
      minTx: captiveCamp.tx - 2.8,
      maxTx: captiveCamp.tx + 2.6,
      minTy: captiveCamp.ty - 3.75,
      maxTy: captiveCamp.ty - 3.05,
    });
  }
  enemySpawns.push(
    { id: 'bandit-outpost-1', kind: 'bandit_scout', tx: captiveCamp.tx + 0.8, ty: captiveCamp.ty + 1.2 },
    { id: 'bandit-outpost-2', kind: 'bandit_scout', tx: captiveCamp.tx + 2.0, ty: captiveCamp.ty - 0.4 },
  );
  const outpostDir = compassLabelFromScreen(captiveCamp.dxScr, captiveCamp.dyScr);
  pois.push({
    id: 'bandit_outpost_ne',
    name: `${outpostDir} Scout Outpost`,
    description: 'Roadside scout camp where bandits hold a captive traveler.',
    category: 'danger',
    tx: captiveCamp.tx,
    ty: captiveCamp.ty,
    discoverRadius: 9.0,
  });

  // 3B. Primary Outer-Ring Fortress (Massive Stone Citadel OR Walled Timber Fortress)
  const primaryFort = stampFortress('fort-primary', true, primaryIsStoneFort, baseRotation);
  roads.push(
    ...buildCurvedRoad(rng, cx, cy, captiveCamp.tx, captiveCamp.ty, 1, 0.12),
    ...buildCurvedRoad(rng, captiveCamp.tx, captiveCamp.ty, primaryFort.gateTx, primaryFort.gateTy + 1.8, 1, 0.13),
  );

  // Optional 2nd Outer Fortress when rolling 6-7 bandit camps
  if (hasSecondaryFort) {
    const secFort = stampFortress('fort-secondary', false, secondaryIsStone, baseRotation + Math.PI);
    roads.push(...buildCurvedRoad(rng, cx, cy, secFort.gateTx, secFort.gateTy + 1.8, 1, 0.14));
  }

  // 3C. Variable Count (`2–4`) & Random Shapes of Raider Camps!
  const shapesPool: readonly RaiderCampShape[] = [
    'l_stockade',
    'horseshoe_stockade',
    'toll_roadblock',
    'east_bastion',
    'open_outpost',
  ];
  const shuffledThemes = rng.shuffle(RAIDER_LOOT_THEMES);

  // Pre-place Iron Ridge & Timber Glade so roads can weave naturally through them
  const ironRidgeAngle = baseRotation + Math.PI * 1.48;
  const timberGladeAngle = baseRotation + Math.PI * 0.52;
  const ironRidge = placeInSector(ironRidgeAngle, 0.3, 0.34, 0.48, 8.2, false);
  const timberGlade = placeInSector(timberGladeAngle, 0.3, 0.33, 0.46, 8.0, false);

  for (let i = 0; i < raiderCampCount; i++) {
    const frac = (i + 1) / (raiderCampCount + 1);
    const campAngle = baseRotation + frac * Math.PI * 2;
    const loc = placeInSector(campAngle, 0.36, 0.54, 0.84, 10.2, true);
    const shape = rng.pick(shapesPool);
    const theme = shuffledThemes[i % shuffledThemes.length];
    const campId = `raider-${i + 1}`;
    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);

    clearingPads.push({ cx: loc.tx, cy: loc.ty, rx: 4.7, ry: 4.3, stoneCore: shape !== 'open_outpost' });
    treeExclusionCircles.push({ cx: loc.tx, cy: loc.ty, rx: 6.5, ry: 6.5 });

    // Stamp walls based on randomly rolled camp shape (1:1 human-scale ~2.8-tile palisade spacing!)
    if (shape === 'l_stockade') {
      for (const ox of [-2.4, 0.4, 3.0]) {
        structureProps.push({ id: `${campId}-nw-${ox}`, kind: 'palisadeWall', tx: loc.tx + ox, ty: loc.ty - 3.6, anchorX: 0.5, anchorY: 0.804, depthBias: 8 });
      }
      for (const oy of [-2.4, 0.4, 3.0]) {
        structureProps.push({ id: `${campId}-sw-${oy}`, kind: 'palisadeWall', tx: loc.tx - 3.6, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
      }
      wallRects.push(
        { minTx: loc.tx - 4.0, maxTx: loc.tx + 4.4, minTy: loc.ty - 3.95, maxTy: loc.ty - 3.25 },
        { minTx: loc.tx - 3.95, maxTx: loc.tx - 3.25, minTy: loc.ty - 3.95, maxTy: loc.ty + 4.4 },
      );
    } else if (shape === 'horseshoe_stockade') {
      for (const ox of [-2.8, 0.0, 2.8]) {
        structureProps.push({ id: `${campId}-nw-${ox}`, kind: 'palisadeWall', tx: loc.tx + ox, ty: loc.ty - 3.8, anchorX: 0.5, anchorY: 0.804, depthBias: 8 });
      }
      for (const oy of [-2.4, 0.4, 3.0]) {
        structureProps.push({ id: `${campId}-sw-${oy}`, kind: 'palisadeWall', tx: loc.tx - 4.0, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
        structureProps.push({ id: `${campId}-ne-${oy}`, kind: 'palisadeWall', tx: loc.tx + 4.2, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
      }
      wallRects.push(
        { minTx: loc.tx - 4.4, maxTx: loc.tx + 4.6, minTy: loc.ty - 4.15, maxTy: loc.ty - 3.45 },
        { minTx: loc.tx - 4.35, maxTx: loc.tx - 3.65, minTy: loc.ty - 4.15, maxTy: loc.ty + 4.4 },
        { minTx: loc.tx + 3.85, maxTx: loc.tx + 4.55, minTy: loc.ty - 4.15, maxTy: loc.ty + 4.4 },
      );
    } else if (shape === 'toll_roadblock') {
      structureProps.push(
        { id: `${campId}-wl`, kind: 'palisadeWall', tx: loc.tx - 2.4, ty: loc.ty - 3.2, anchorX: 0.5, anchorY: 0.804, depthBias: 8 },
        { id: `${campId}-wr`, kind: 'palisadeWall', tx: loc.tx + 3.4, ty: loc.ty - 3.2, anchorX: 0.5, anchorY: 0.804, depthBias: 8 },
      );
      for (const oy of [-2.0, 0.8, 3.4]) {
        structureProps.push({ id: `${campId}-sw-${oy}`, kind: 'palisadeWall', tx: loc.tx - 3.6, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
      }
      wallRects.push(
        { minTx: loc.tx - 4.0, maxTx: loc.tx - 0.8, minTy: loc.ty - 3.55, maxTy: loc.ty - 2.85 },
        { minTx: loc.tx + 1.8, maxTx: loc.tx + 5.0, minTy: loc.ty - 3.55, maxTy: loc.ty - 2.85 },
        { minTx: loc.tx - 3.95, maxTx: loc.tx - 3.25, minTy: loc.ty - 3.55, maxTy: loc.ty + 4.8 },
      );
    } else if (shape === 'east_bastion') {
      for (const ox of [-2.2, 0.6, 3.2]) {
        structureProps.push({ id: `${campId}-nw-${ox}`, kind: 'palisadeWall', tx: loc.tx + ox, ty: loc.ty - 3.6, anchorX: 0.5, anchorY: 0.804, depthBias: 8 });
      }
      for (const oy of [-2.2, 0.6, 3.2]) {
        structureProps.push({ id: `${campId}-ne-${oy}`, kind: 'palisadeWall', tx: loc.tx + 4.2, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
      }
      wallRects.push(
        { minTx: loc.tx - 3.8, maxTx: loc.tx + 4.6, minTy: loc.ty - 3.95, maxTy: loc.ty - 3.25 },
        { minTx: loc.tx + 3.85, maxTx: loc.tx + 4.55, minTy: loc.ty - 3.95, maxTy: loc.ty + 4.6 },
      );
    }

    structureProps.push(
      { id: `${campId}-fire`, kind: 'campfire', tx: loc.tx + 0.2, ty: loc.ty + 0.2, anchorX: 0.5, anchorY: 0.92, depthBias: 20 },
      { id: `${campId}-supplies`, kind: 'campSupplies', tx: loc.tx + 1.8, ty: loc.ty - 1.4, anchorX: 0.5, anchorY: 0.92 },
      { id: `${campId}-bench`, kind: 'campBench', tx: loc.tx - 1.6, ty: loc.ty + 1.4, anchorX: 0.5, anchorY: 0.92 },
    );

    // Variable Garrison per Raider Camp (with harder outer-camp chance for a Crossbowman or Heavy Knight!)
    const distFromCenter = Math.hypot(loc.tx - cx, loc.ty - cy);
    const hasEliteLead = distFromCenter > 38 && rng.next() < 0.55;
    enemySpawns.push(
      { id: `${campId}-sword-1`, kind: hasEliteLead ? 'bandit_knight' : 'bandit_swordsman', tx: loc.tx + 1.2, ty: loc.ty + 1.4 },
      { id: `${campId}-sword-2`, kind: 'bandit_swordsman', tx: loc.tx - 1.2, ty: loc.ty + 1.2 },
      { id: `${campId}-range-1`, kind: hasEliteLead ? 'bandit_crossbowman' : 'bandit_archer', tx: loc.tx + 0.4, ty: loc.ty - 1.4 },
    );
    if (shape === 'horseshoe_stockade' || rng.next() < 0.45) {
      enemySpawns.push({ id: `${campId}-range-2`, kind: 'bandit_archer', tx: loc.tx + 2.2, ty: loc.ty - 0.2 });
    }

    lootChests.push({
      id: `bandit-camp-${i + 1}-chest`,
      label: `${dir} ${theme.nameSuffix} Chest`,
      tx: loc.tx - 0.8,
      ty: loc.ty - 1.4,
      items: theme.items,
    });

    pois.push({
      id: `poi-${campId}`,
      name: `${dir} ${theme.nameSuffix}`,
      description: theme.description,
      category: 'danger',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: 10.5,
    });

    // Connect camp to central camp (routing through Iron Ridge or Timber Glade when nearby!)
    if (i === 0) {
      roads.push(
        ...buildCurvedRoad(rng, cx, cy, timberGlade.tx, timberGlade.ty, 0, 0.14),
        ...buildCurvedRoad(rng, timberGlade.tx, timberGlade.ty, loc.tx, loc.ty, 1, 0.12),
      );
    } else if (i === raiderCampCount - 1) {
      roads.push(
        ...buildCurvedRoad(rng, cx, cy, ironRidge.tx, ironRidge.ty, 0, 0.12),
        ...buildCurvedRoad(rng, ironRidge.tx, ironRidge.ty, loc.tx, loc.ty, 1, 0.12),
      );
    } else {
      roads.push(...buildCurvedRoad(rng, cx, cy, loc.tx, loc.ty, 0, 0.14));
    }
  }

  // =========================================================================
  // 4. RESOURCE OUTCROPS & WILDLIFE TERRITORIES
  // =========================================================================
  const boarHollow = placeInSector(baseRotation + Math.PI * 0.28, 0.36, 0.42, 0.68, 7.5, false);
  const wolfThicketA = placeInSector(baseRotation + Math.PI * 0.82, 0.36, 0.44, 0.68, 7.5, false);
  const wolfThicketB = placeInSector(baseRotation + Math.PI * 1.28, 0.36, 0.42, 0.66, 7.5, false);
  const boarGladeB = placeInSector(baseRotation + Math.PI * 1.78, 0.36, 0.42, 0.66, 7.5, false);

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

  enemySpawns.push(
    { id: 'boar-west-1', kind: 'wild_boar', tx: timberGlade.tx, ty: timberGlade.ty - 0.5 },
    { id: 'boar-nw-1', kind: 'wild_boar', tx: boarHollow.tx, ty: boarHollow.ty },
    { id: 'boar-nw-2', kind: 'wild_boar', tx: boarHollow.tx - 2.2, ty: boarHollow.ty + 2.4 },
    { id: 'boar-sw-1', kind: 'wild_boar', tx: boarGladeB.tx, ty: boarGladeB.ty },
    { id: 'wolf-se-1', kind: 'highland_wolf', tx: wolfThicketA.tx, ty: wolfThicketA.ty },
    { id: 'wolf-south-1', kind: 'highland_wolf', tx: wolfThicketB.tx, ty: wolfThicketB.ty },
    { id: 'wolf-south-2', kind: 'highland_wolf', tx: wolfThicketB.tx + 2.6, ty: wolfThicketB.ty + 1.8 },
    { id: 'wolf-east-1', kind: 'highland_wolf', tx: ironRidge.tx + 0.5, ty: ironRidge.ty - 0.5 },
  );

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

  // =========================================================================
  // 4B. PROCEDURAL ENTERABLE CAVE OUTCROPPINGS (SMALL TO VERY EXPANSIVE!)
  // =========================================================================
  const caveCount = rng.int(3, 5);
  const caveEntrances: CaveEntranceSpec[] = [];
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
        : rng.pick(tierPool);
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
      isStarterGrotto ? 0.28 : 0.52,
      isStarterGrotto ? 0.44 : 0.84,
      9.8,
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

    // Bright dirt doorway apron in front (SE), lush natural moss behind the mountain ridge!
    clearingPads.push({ cx: loc.tx + 1.8, cy: loc.ty + 1.8, rx: 3.3, ry: 3.0, stoneCore: true });
    treeExclusionCircles.push({ cx: loc.tx - 0.6, cy: loc.ty - 0.6, rx: 7.4, ry: 7.4 });
    roads.push(...buildCurvedRoad(rng, cx, cy, exitReturnTx, exitReturnTy, 0, 0.14));

    // Crescent Highland Mountain Ridge embracing every cave entrance!
    const ridgeKind: 'mountainCragMossy' | 'mountainCragSlate' =
      propKind === 'caveEntranceCrag' ? 'mountainCragSlate' : 'mountainCragMossy';
    const ridgeOcclude =
      ridgeKind === 'mountainCragSlate'
        ? { dx: -96, dy: -136, w: 192, h: 108 }
        : { dx: -92, dy: -124, w: 184, h: 98 };

    // Center-back peak + seamless left/right shoulders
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
    // Larger expansive caves get an extra towering rear summit peak!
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

  // Guarantee at least one claimable Permanent Ore Seam exists per world seed!
  if (caveEntrances.length > 0 && !caveEntrances.some((c) => c.hasPermanentSeam)) {
    const lastIdx = caveEntrances.length - 1;
    caveEntrances[lastIdx] = { ...caveEntrances[lastIdx], hasPermanentSeam: true };
  }

  // =========================================================================
  // 5. SEEDED RESOURCE NODES, SHORELINE CATTAILS/LILY PADS & CLEARING ACCENTS
  // =========================================================================
  let decorCounter = 0;
  const occupiedDecor: Array<{ tx: number; ty: number }> = [
    { tx: cx - 2.6, ty: cy - 2.6 },
    { tx: cx + 0.6, ty: cy - 0.6 },
    { tx: cx - 5.0, ty: cy - 1.2 },
    { tx: cx - 2.2, ty: cy + 1.8 },
    { tx: cx + 1.4, ty: cy - 3.0 },
    { tx: cx - 0.8, ty: cy + 0.2 },
  ];

  const tryAddDecor = (kind: WorldPropKind, tx: number, ty: number, minGap = 2.1): boolean => {
    if (tx < 12 || ty < 12 || tx > width - 12 || ty > height - 12) return false;
    // Never place land rocks/logs/bushes inside or clipping any procedural pond or lake shoreline!
    const r = kind === 'fallenLog' || kind === 'boulderCluster' || kind === 'ironOreNode' ? 2.15 : 1.55;
    const d = r * 0.72;
    const shoreOffsets: readonly [number, number][] = [
      [0, 0],
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
      [d, -d],
      [-d, d],
      [d, d],
      [-d, -d],
      [d * 0.55, -d * 0.55],
      [-d * 0.55, d * 0.55],
    ];
    for (const [ox, oy] of shoreOffsets) {
      const wSample = sampleProceduralWaterAt(waterBodies, tx + ox, ty + oy, seedHash);
      if (wSample.inWater || wSample.inShore || wSample.field > 0.14) return false;
    }
    for (const o of occupiedDecor) {
      if (Math.hypot(tx - o.tx, ty - o.ty) < minGap) return false;
    }
    occupiedDecor.push({ tx, ty });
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

  // Frame every procedural cave mountain ridge with flanking boulders, alpine evergreens & mossy undergrowth!
  for (const c of caveEntrances) {
    // 2–3 flanking boulders hugging the outer mountain base (strictly clear of SE doorway!)
    const boulderOffsets: ReadonlyArray<readonly [number, number]> = [
      [-2.9, 0.55],
      [0.65, -2.9],
      [-1.45, 0.95],
    ];
    for (const [ox, oy] of boulderOffsets) {
      const bx = c.tx + ox;
      const by = c.ty + oy;
      if (Math.hypot(bx - c.exitReturnTx, by - c.exitReturnTy) < 2.2) continue;
      tryAddDecor('boulderCluster', bx, by, 1.35);
    }
    // 2–3 alpine evergreens framing the upper-left & upper-right mountain shoulders
    const pineOffsets: ReadonlyArray<readonly [number, number, WorldPropKind]> = [
      [-3.6, -1.1, 'forestPine'],
      [-1.0, -3.7, 'forestPine'],
      [-3.1, -3.2, 'cypressTree'],
    ];
    for (const [ox, oy, pKind] of pineOffsets) {
      tryAddDecor(pKind, c.tx + ox, c.ty + oy, 1.6);
    }
    // 3–4 ferns & mushrooms softening the transition from crag base into woodland floor
    const floraOffsets: ReadonlyArray<readonly [number, number, WorldPropKind]> = [
      [-2.0, 1.35, 'fernFlowers'],
      [1.35, -1.75, 'fernFlowers'],
      [-3.5, 0.2, 'mushrooms'],
      [0.2, -3.4, 'mushrooms'],
    ];
    for (const [ox, oy, fKind] of floraOffsets) {
      if (Math.hypot(c.tx + ox - c.exitReturnTx, c.ty + oy - c.exitReturnTy) < 1.8) continue;
      tryAddDecor(fKind, c.tx + ox, c.ty + oy, 1.1);
    }
  }

  // Starter Clearing Rim Resources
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
    for (let tries = 0; tries < 12; tries++) {
      const a = baseAngle + tries * 0.35;
      const r = rng.range(5.6, 11.2);
      if (tryAddDecor(kind, cx + Math.cos(a) * r, cy + Math.sin(a) * r, kind === 'fernFlowers' ? 1.6 : 2.3)) {
        break;
      }
    }
  }

  // Iron Ridge & Timber Glade & Wildlife Zones accents
  for (const kind of ['ironOreNode', 'ironOreNode', 'ironOreNode', 'boulderCluster', 'boulderCluster'] as WorldPropKind[]) {
    for (let tries = 0; tries < 12; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(1.5, 4.6);
      if (tryAddDecor(kind, ironRidge.tx + Math.cos(a) * r, ironRidge.ty + Math.sin(a) * r, 2.3)) break;
    }
  }
  for (const kind of ['fallenLog', 'treeStump', 'berryBush', 'berryBush', 'mushrooms', 'fernFlowers'] as WorldPropKind[]) {
    for (let tries = 0; tries < 12; tries++) {
      const a = rng.range(0, Math.PI * 2);
      const r = rng.range(1.4, 4.2);
      if (tryAddDecor(kind, timberGlade.tx + Math.cos(a) * r, timberGlade.ty + Math.sin(a) * r, 2.0)) break;
    }
  }
  for (const zone of [boarHollow, wolfThicketA, wolfThicketB, boarGladeB]) {
    tryAddDecor('boulderCluster', zone.tx + rng.range(-2.6, 2.6), zone.ty + rng.range(-2.6, 2.6), 2.2);
    tryAddDecor('ironOreNode', zone.tx + rng.range(-3.0, 3.0), zone.ty + rng.range(-3.0, 3.0), 2.2);
    tryAddDecor('berryBush', zone.tx + rng.range(-3.2, 3.2), zone.ty + rng.range(-3.2, 3.2), 2.0);
    tryAddDecor('mushrooms', zone.tx + rng.range(-3.2, 3.2), zone.ty + rng.range(-3.2, 3.2), 1.8);
  }

  // Shoreline Cattails & Floating Lily Pads around EVERY procedural Pond & Highland Lake!
  let shorePropIdx = 0;
  for (const wb of waterBodies) {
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

  // =========================================================================
  // 6. FINAL SPAWN SAFETY SANITIZER (GUARANTEES ZERO WALL / WATER / PROP OVERLAPS!)
  // =========================================================================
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

  return {
    seed,
    seedHash,
    genVersion: WORLD_GEN_VERSION,
    width,
    height,
    centerTx: cx,
    centerTy: cy,
    pondTile: { tx: campPond.centerTx, ty: campPond.centerTy },
    waterBodies,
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
    lootChests,
    captiveSpawn: { id: 'villager-elara', name: 'Elara', tx: safeCaptive.tx, ty: safeCaptive.ty },
    caveEntrances,
    pois,
  };
}
