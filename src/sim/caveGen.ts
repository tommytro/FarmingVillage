import type { EnemyKind } from './enemies';
import type { ItemId } from './items';

/**
 * Pure TypeScript Deterministic Procedural Cave Generator (`src/sim/caveGen.ts`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Uses a **continuous organic scalar field** (`fieldGrid` at 0.5-tile spacing + multi-octave
 * rock-contour noise via `sampleCaveFloorAt`) combining multi-lobe karst chambers with meandering
 * curved Bezier tunnels blended via polynomial smooth-max (`smax`). Every cave has natural rock
 * curves and organic alcoves matching the overworld's paths and ponds — zero square blockiness!
 *
 * Supports 4 distinct size tiers ranging from cozy grottos to very expansive multi-hall labyrinths:
 * - `mossy_grotto` (`16×14`): small starter grotto near camp (3 chambers, 6 ore veins, 1 vault chest)
 * - `winding_mine` (`24×20`): medium twisting gallery mine (4–5 chambers, 11 ore veins, 1 vault chest)
 * - `crystal_cavern` (`34×28`): large expansive cavern (6 halls + loops, 16 rare ore veins, 2 vault chests)
 * - `abyssal_depths` (`44×36`): very expansive subterranean labyrinth (8–9 halls + loops, 24 rare ore veins, 2 vault chests)
 *
 * Also supports optional **Permanent Infinite Ore Seams** (`permanentSeam`) that the player can claim
 * (`[E]`) so village miners physically travel to the cave, mine rare ores underground, and haul them home!
 */

export type CaveTier = 'mossy_grotto' | 'winding_mine' | 'crystal_cavern' | 'abyssal_depths';
export type CaveBiomeId = 'fungal_grotto' | 'goblin_warren' | 'crystal_sanctum';
export type CaveOreKind = 'ironOreNode' | 'silverOreNode' | 'goldOreNode' | 'crystalNode';
export type CaveSceneryKind =
  | 'cave_mushroom'
  | 'cave_fern'
  | 'cave_rubble'
  | 'cave_crystal_shard'
  | 'cave_glow_shroom'
  | 'cave_mine_cart';

export interface CaveBiomeDef {
  readonly id: CaveBiomeId;
  readonly name: string;
  readonly bossKind: EnemyKind;
  readonly bossName: string;
  readonly signatureLoot: ItemId;
  readonly dustHex: number;
}

export const CAVE_BIOME_DEFS: Record<CaveBiomeId, CaveBiomeDef> = {
  fungal_grotto: {
    id: 'fungal_grotto',
    name: 'Fungal Grotto',
    bossKind: 'cave_broodmother',
    bossName: 'Broodmother Spider',
    signatureLoot: 'spiderfang_blade',
    dustHex: 0x92c8c8,
  },
  goblin_warren: {
    id: 'goblin_warren',
    name: 'Goblin Mine Warren',
    bossKind: 'goblin_warchief',
    bossName: 'Goblin Warchief',
    signatureLoot: 'warchief_cleaver',
    dustHex: 0xeab444,
  },
  crystal_sanctum: {
    id: 'crystal_sanctum',
    name: 'Crystal Sanctum',
    bossKind: 'crystal_golem',
    bossName: 'Crystal Golem',
    signatureLoot: 'crystal_aegis_armor',
    dustHex: 0xc2e6e6,
  },
};

export function getCaveBiomeForTier(tier: CaveTier): CaveBiomeId {
  switch (tier) {
    case 'mossy_grotto':
      return 'fungal_grotto';
    case 'winding_mine':
      return 'goblin_warren';
    case 'crystal_cavern':
    case 'abyssal_depths':
      return 'crystal_sanctum';
  }
}

export interface CaveBossChamberSpec {
  readonly tx: number;
  readonly ty: number;
  readonly radius: number;
  readonly biome: CaveBiomeId;
  readonly bossKind: EnemyKind;
  readonly bossName: string;
}

export interface CaveScenerySpec {
  readonly id: string;
  readonly kind: CaveSceneryKind;
  readonly tx: number;
  readonly ty: number;
  readonly scale: number;
  readonly flipX: boolean;
}

export const CAVE_FLOOR_THRESHOLD = 0.5;

export interface CaveFloorSample {
  readonly walkable: boolean;
  /** Normalized interior depth (`0` = contour rim, `1` = deep chamber interior) */
  readonly depth: number;
  /** Smooth continuous scalar field value (`>= CAVE_FLOOR_THRESHOLD` is walkable) */
  readonly field: number;
}

export interface CaveEntranceSpec {
  readonly id: string;
  readonly name: string;
  readonly tier: CaveTier;
  readonly biome?: CaveBiomeId;
  readonly caveSeed: string;
  readonly propKind: 'caveEntranceMossy' | 'caveEntranceCrag';
  /** Overworld tile position of the cave outcropping prop */
  readonly tx: number;
  readonly ty: number;
  /** Exact walkable overworld tile where the player appears when exiting the cave */
  readonly exitReturnTx: number;
  readonly exitReturnTy: number;
  /** Whether this cave rolled a claimable Permanent Infinite Ore Seam inside */
  readonly hasPermanentSeam?: boolean;
}

export interface CaveOreNodeSpec {
  readonly id: string;
  readonly kind: CaveOreKind;
  readonly tx: number;
  readonly ty: number;
  readonly maxHp: number;
}

export interface CavePermanentSeamSpec {
  readonly id: string;
  readonly kind: CaveOreKind;
  readonly itemId: ItemId;
  readonly label: string;
  readonly tx: number;
  readonly ty: number;
}

export interface CaveTorchSpec {
  readonly id: string;
  readonly tx: number;
  readonly ty: number;
}

export interface CaveChestSpec {
  readonly id: string;
  readonly label: string;
  readonly tx: number;
  readonly ty: number;
  readonly items: ReadonlyArray<readonly [ItemId, number]>;
}

export interface CaveEnemySpawnSpec {
  readonly id: string;
  readonly kind: EnemyKind;
  readonly tx: number;
  readonly ty: number;
}

export interface CaveBlueprint {
  readonly entrance: CaveEntranceSpec;
  readonly biome: CaveBiomeId;
  readonly bossChamber: CaveBossChamberSpec;
  readonly width: number;
  readonly height: number;
  /** Sub-tile resolution multiplier for `fieldGrid` (`2` => `0.5`-tile spacing) */
  readonly fieldScale: number;
  readonly fieldWidth: number;
  readonly fieldHeight: number;
  /** Precomputed continuous base scalar field (pre-noise) sampled bilinearly by `sampleCaveFloorAt` */
  readonly fieldGrid: Float32Array;
  /** Back-compat boolean grid sampled at tile centers `(x + 0.5, y + 0.5)` */
  readonly walkable: boolean[];
  /** Non-walkable rock wall tiles bordering walkable cavern floor (back-compat) */
  readonly wallTiles: ReadonlyArray<{ readonly tx: number; readonly ty: number }>;
  /** Exact tile coordinate of the cave exit archway along the NW chamber edge */
  readonly exitArchTx: number;
  readonly exitArchTy: number;
  /** Exact tile coordinate where the hero spawns upon entering the cave */
  readonly spawnTx: number;
  readonly spawnTy: number;
  readonly torches: readonly CaveTorchSpec[];
  readonly oreNodes: readonly CaveOreNodeSpec[];
  /** Primary vault chest (back-compat convenience alias for `chests[0]`) */
  readonly chest: CaveChestSpec;
  /** All subterranean vault chests (`1` in small/medium, `2` in expansive caves!) */
  readonly chests: readonly CaveChestSpec[];
  /** Optional Permanent Infinite Ore Seam for player claiming & autonomous villager Cave Mining */
  readonly permanentSeam: CavePermanentSeamSpec | null;
  readonly enemySpawns: readonly CaveEnemySpawnSpec[];
  /** Non-blocking interior cave scenery (mushrooms, entrance ferns, rubble, ambient crystal shards) */
  readonly scenery: readonly CaveScenerySpec[];
  readonly seedHash: number;
}

interface OrganicLobe {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  cosR: number;
  sinR: number;
}

interface CurvedSegment {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  r: number;
}

function hashString(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function pureHash2D(x: number, y: number, salt: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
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

function smax(a: number, b: number, k = 0.26): number {
  if (a <= 0) return b;
  if (b <= 0) return a;
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + h * h * k * 0.25;
}

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const ab2 = abx * abx + aby * aby;
  if (ab2 <= 1e-8) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / ab2));
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  return Math.hypot(px - cx, py - cy);
}

class CaveRng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
  int(min: number, max: number): number {
    return Math.floor(this.range(min, max + 1));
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

function sampleFieldBilinear(bp: CaveBlueprint, tx: number, ty: number): number {
  const fx = tx * bp.fieldScale;
  const fy = ty * bp.fieldScale;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const maxX = bp.fieldWidth - 1;
  const maxY = bp.fieldHeight - 1;
  if (x0 < 0 || y0 < 0 || x0 >= maxX || y0 >= maxY) {
    const cx = Math.max(0, Math.min(maxX, x0));
    const cy = Math.max(0, Math.min(maxY, y0));
    return bp.fieldGrid[cy * bp.fieldWidth + cx];
  }
  const ux = fx - x0;
  const uy = fy - y0;
  const fw = bp.fieldWidth;
  const a = bp.fieldGrid[y0 * fw + x0];
  const b = bp.fieldGrid[y0 * fw + (x0 + 1)];
  const c = bp.fieldGrid[(y0 + 1) * fw + x0];
  const d = bp.fieldGrid[(y0 + 1) * fw + (x0 + 1)];
  return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
}

/**
 * Evaluates the smooth continuous organic cave floor scalar field at any fractional tile `(tx, ty)`.
 * Shared identically by procedural placement, `CaveScene` floor baking, wall-sliding collision,
 * and `F3` organic boundary contours — zero grid blockiness anywhere!
 */
export function sampleCaveFloorAt(bp: CaveBlueprint, tx: number, ty: number): CaveFloorSample {
  if (tx < 0.25 || ty < 0.25 || tx > bp.width - 0.25 || ty > bp.height - 0.25) {
    return { walkable: false, depth: 0, field: 0 };
  }
  const base = sampleFieldBilinear(bp, tx, ty);
  if (base <= 0.14) {
    return { walkable: false, depth: 0, field: base };
  }
  const salt = (bp.seedHash & 0xffff) + 193;
  const nBroad = (pureValueNoise2D(tx * 0.72, ty * 0.72, salt) - 0.5) * 0.18;
  const nMed = (pureValueNoise2D(tx * 1.85, ty * 1.85, salt + 29) - 0.5) * 0.08;
  const nFine = (pureValueNoise2D(tx * 4.2, ty * 4.2, salt + 71) - 0.5) * 0.03;
  const edgeFade = Math.min(1, Math.max(0, (base - 0.14) / 0.18));
  const field = base + (nBroad + nMed + nFine) * edgeFade;
  const walkable = field >= CAVE_FLOOR_THRESHOLD;
  const depth = walkable ? Math.min(1, (field - CAVE_FLOOR_THRESHOLD) / 0.45) : 0;
  return { walkable, depth, field };
}

export function getCaveOreMaxHp(kind: CaveOreKind): number {
  switch (kind) {
    case 'ironOreNode':
      return 4;
    case 'silverOreNode':
      return 5;
    case 'goldOreNode':
      return 6;
    case 'crystalNode':
      return 5;
  }
}

function seamInfoForKind(kind: CaveOreKind): { itemId: ItemId; label: string } {
  switch (kind) {
    case 'crystalNode':
      return { itemId: 'highland_crystal', label: 'Highland Crystal' };
    case 'goldOreNode':
      return { itemId: 'gold_ore', label: 'Raw Gold Ore' };
    case 'silverOreNode':
      return { itemId: 'silver_ore', label: 'Raw Silver Ore' };
    default:
      return { itemId: 'iron_ore', label: 'Raw Iron Ore' };
  }
}

export function generateCaveBlueprint(entrance: CaveEntranceSpec): CaveBlueprint {
  const seedHash = hashString(entrance.caveSeed);
  const rng = new CaveRng(seedHash);
  const biome: CaveBiomeId = entrance.biome ?? getCaveBiomeForTier(entrance.tier);
  const biomeDef = CAVE_BIOME_DEFS[biome];

  const dims: Record<CaveTier, { w: number; h: number }> = {
    mossy_grotto: { w: 16, h: 14 },
    winding_mine: { w: 24, h: 20 },
    crystal_cavern: { w: 34, h: 28 },
    abyssal_depths: { w: 44, h: 36 },
  };
  const { w: width, h: height } = dims[entrance.tier];
  const fieldScale = 2;
  const fieldWidth = width * fieldScale + 1;
  const fieldHeight = height * fieldScale + 1;
  const fieldGrid = new Float32Array(fieldWidth * fieldHeight);

  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

  const lobes: OrganicLobe[] = [];
  const segments: CurvedSegment[] = [];

  const addLobe = (cx: number, cy: number, rx: number, ry: number, angle = 0) => {
    lobes.push({
      cx,
      cy,
      rx,
      ry,
      cosR: Math.cos(angle),
      sinR: Math.sin(angle),
    });
  };

  const addOrganicChamber = (cx: number, cy: number, rx: number, ry: number) => {
    addLobe(cx, cy, rx, ry, rng.range(0, Math.PI));
    const subCount = rng.int(2, 3);
    const baseAngle = rng.range(0, Math.PI * 2);
    for (let i = 0; i < subCount; i++) {
      const a = baseAngle + (i / subCount) * Math.PI * 2 + rng.range(-0.45, 0.45);
      const subRx = rx * rng.range(0.48, 0.75);
      const subRy = ry * rng.range(0.48, 0.75);
      const offDist = rng.range(0.35, 0.65) * Math.min(rx, ry);
      const sx = clamp(cx + Math.cos(a) * offDist, 2.2, width - 2.2);
      const sy = clamp(cy + Math.sin(a) * offDist, 2.2, height - 2.2);
      addLobe(sx, sy, subRx, subRy, rng.range(0, Math.PI));
    }
  };

  const addCurvedTunnel = (x0: number, y0: number, x1: number, y1: number, baseRadius: number) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.max(0.01, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    const maxBend = entrance.tier === 'mossy_grotto' ? rng.range(0.9, 1.5) : rng.range(1.2, 2.5);
    const sign = rng.next() < 0.5 ? -1 : 1;
    const bend = maxBend * sign;
    const mx = clamp((x0 + x1) * 0.5 + nx * bend, 2.5, width - 2.5);
    const my = clamp((y0 + y1) * 0.5 + ny * bend, 2.5, height - 2.5);

    const segCount = clamp(Math.round(len * 0.85), 6, 10);
    const phase = rng.range(0, Math.PI * 2);
    let prevX = x0;
    let prevY = y0;
    for (let i = 1; i <= segCount; i++) {
      const t = i / segCount;
      const omt = 1 - t;
      const px = omt * omt * x0 + 2 * omt * t * mx + t * t * x1;
      const py = omt * omt * y0 + 2 * omt * t * my + t * t * y1;
      const r = Math.max(1.55, baseRadius * (0.92 + 0.18 * Math.sin(t * Math.PI * 2 + phase)));
      segments.push({ ax: prevX, ay: prevY, bx: px, by: py, r });
      prevX = px;
      prevY = py;
    }
  };

  interface Chamber {
    x: number;
    y: number;
    rx: number;
    ry: number;
  }

  const chambers: Chamber[] = [];
  const startChamber: Chamber = { x: 3.8, y: 3.1, rx: 2.75, ry: 2.45 };
  chambers.push(startChamber);

  if (entrance.tier === 'mossy_grotto') {
    const mid: Chamber = {
      x: width * 0.52 + rng.range(-1.0, 1.0),
      y: height * 0.48 + rng.range(-0.9, 0.9),
      rx: 3.4,
      ry: 3.0,
    };
    const end: Chamber = { x: width - 4.4, y: height - 4.4, rx: 3.3, ry: 2.95 };
    chambers.push(mid, end);
    addCurvedTunnel(startChamber.x, startChamber.y, mid.x, mid.y, 1.75);
    addCurvedTunnel(mid.x, mid.y, end.x, end.y, 1.75);
  } else if (entrance.tier === 'winding_mine') {
    const c1: Chamber = { x: 11.5 + rng.range(-1.2, 1.2), y: 6.0 + rng.range(-0.8, 0.8), rx: 3.3, ry: 2.9 };
    const c2: Chamber = { x: 12.5 + rng.range(-1.4, 1.4), y: 12.5 + rng.range(-1.0, 1.0), rx: 3.6, ry: 3.2 };
    const c3: Chamber = { x: width - 5.0, y: 6.5 + rng.range(-1.0, 1.0), rx: 3.2, ry: 2.8 };
    const end: Chamber = { x: width - 5.0, y: height - 4.8, rx: 3.6, ry: 3.2 };
    chambers.push(c1, c2, c3, end);
    addCurvedTunnel(startChamber.x, startChamber.y, c1.x, c1.y, 1.75);
    addCurvedTunnel(c1.x, c1.y, c2.x, c2.y, 1.8);
    addCurvedTunnel(c1.x, c1.y, c3.x, c3.y, 1.68);
    addCurvedTunnel(c2.x, c2.y, end.x, end.y, 1.8);
    addCurvedTunnel(c3.x, c3.y, end.x, end.y, 1.6);
  } else if (entrance.tier === 'crystal_cavern') {
    const c1: Chamber = { x: 13 + rng.range(-1.5, 1.5), y: 7 + rng.range(-1.2, 1.2), rx: 3.8, ry: 3.3 };
    const c2: Chamber = { x: 7 + rng.range(-1.0, 1.5), y: 15 + rng.range(-1.5, 1.5), rx: 3.6, ry: 3.2 };
    const c3: Chamber = { x: 18 + rng.range(-2.0, 2.0), y: 15 + rng.range(-1.5, 1.5), rx: 4.3, ry: 3.8 };
    const c4: Chamber = { x: width - 6, y: 7 + rng.range(-1.2, 1.4), rx: 3.8, ry: 3.3 };
    const end: Chamber = { x: width - 6, y: height - 6, rx: 4.1, ry: 3.6 };
    chambers.push(c1, c2, c3, c4, end);
    addCurvedTunnel(startChamber.x, startChamber.y, c1.x, c1.y, 1.85);
    addCurvedTunnel(startChamber.x, startChamber.y, c2.x, c2.y, 1.72);
    addCurvedTunnel(c1.x, c1.y, c3.x, c3.y, 1.9);
    addCurvedTunnel(c2.x, c2.y, c3.x, c3.y, 1.8);
    addCurvedTunnel(c1.x, c1.y, c4.x, c4.y, 1.75);
    addCurvedTunnel(c3.x, c3.y, end.x, end.y, 1.9);
    addCurvedTunnel(c4.x, c4.y, end.x, end.y, 1.72);
  } else {
    // abyssal_depths (44x36 sprawling organic labyrinth!)
    const c1: Chamber = { x: 14 + rng.range(-1.8, 1.8), y: 8 + rng.range(-1.4, 1.4), rx: 4.0, ry: 3.4 };
    const c2: Chamber = { x: 26 + rng.range(-2.0, 2.0), y: 7 + rng.range(-1.2, 1.4), rx: 4.1, ry: 3.4 };
    const c3: Chamber = { x: 8 + rng.range(-1.2, 1.8), y: 18 + rng.range(-2.0, 2.0), rx: 3.8, ry: 3.4 };
    const c4: Chamber = { x: 22 + rng.range(-2.2, 2.2), y: 18 + rng.range(-1.8, 1.8), rx: 4.8, ry: 4.1 };
    const c5: Chamber = { x: width - 7, y: 10 + rng.range(-1.5, 2.0), rx: 4.0, ry: 3.4 };
    const c6: Chamber = { x: 12 + rng.range(-1.8, 1.8), y: height - 7, rx: 4.0, ry: 3.4 };
    const c7: Chamber = { x: 26 + rng.range(-2.0, 2.0), y: height - 7, rx: 4.1, ry: 3.4 };
    const end: Chamber = { x: width - 7, y: height - 7, rx: 4.5, ry: 3.9 };
    chambers.push(c1, c2, c3, c4, c5, c6, c7, end);
    addCurvedTunnel(startChamber.x, startChamber.y, c1.x, c1.y, 1.9);
    addCurvedTunnel(startChamber.x, startChamber.y, c3.x, c3.y, 1.75);
    addCurvedTunnel(c1.x, c1.y, c2.x, c2.y, 1.85);
    addCurvedTunnel(c1.x, c1.y, c4.x, c4.y, 1.98);
    addCurvedTunnel(c2.x, c2.y, c5.x, c5.y, 1.8);
    addCurvedTunnel(c3.x, c3.y, c4.x, c4.y, 1.9);
    addCurvedTunnel(c3.x, c3.y, c6.x, c6.y, 1.8);
    addCurvedTunnel(c4.x, c4.y, c5.x, c5.y, 1.8);
    addCurvedTunnel(c4.x, c4.y, c7.x, c7.y, 1.95);
    addCurvedTunnel(c6.x, c6.y, c7.x, c7.y, 1.85);
    addCurvedTunnel(c5.x, c5.y, end.x, end.y, 1.85);
    addCurvedTunnel(c7.x, c7.y, end.x, end.y, 2.0);
  }

  // Smooth organic Entrance Grotto cluster (replaces hard 4×4 square!)
  const exitArchTx = 3.0;
  const exitArchTy = 2.0;
  const spawnTx = 4.2;
  const spawnTy = 3.2;
  addLobe(3.8, 3.1, 2.75, 2.45, rng.range(-0.25, 0.25));
  addLobe(3.0, 2.2, 1.55, 1.35, rng.range(-0.2, 0.2));

  // Expand final chamber cleanly into a spacious dedicated Cave Boss Chamber!
  const finalRoom = chambers[chambers.length - 1];
  finalRoom.rx += 1.1;
  finalRoom.ry += 1.0;

  // Add rotated multi-lobe organic chambers for all subsequent rooms
  for (let i = 1; i < chambers.length; i++) {
    const ch = chambers[i];
    addOrganicChamber(ch.x, ch.y, ch.rx, ch.ry);
  }

  // Precompute bounding boxes for fast scalar field evaluation across even 44x36 Abyssal Depths
  const lobeBounds = lobes.map((l) => {
    const r = Math.max(l.rx, l.ry) * 2.6;
    return { l, minX: l.cx - r, maxX: l.cx + r, minY: l.cy - r, maxY: l.cy + r };
  });
  const segBounds = segments.map((s) => {
    const pad = s.r * 2.6;
    return {
      s,
      minX: Math.min(s.ax, s.bx) - pad,
      maxX: Math.max(s.ax, s.bx) + pad,
      minY: Math.min(s.ay, s.by) - pad,
      maxY: Math.max(s.ay, s.by) + pad,
    };
  });

  // Evaluate continuous scalar field with polynomial smooth-max (`smax`)
  for (let gy = 0; gy < fieldHeight; gy++) {
    if (gy === 0 || gy === fieldHeight - 1) continue;
    const ty = gy / fieldScale;
    for (let gx = 0; gx < fieldWidth; gx++) {
      if (gx === 0 || gx === fieldWidth - 1) continue;
      const tx = gx / fieldScale;
      let acc = 0;

      for (let i = 0; i < lobeBounds.length; i++) {
        const b = lobeBounds[i];
        if (tx < b.minX || tx > b.maxX || ty < b.minY || ty > b.maxY) continue;
        const l = b.l;
        const dx = tx - l.cx;
        const dy = ty - l.cy;
        const lx = dx * l.cosR + dy * l.sinR;
        const ly = -dx * l.sinR + dy * l.cosR;
        const d2 = (lx * lx) / (l.rx * l.rx) + (ly * ly) / (l.ry * l.ry);
        if (d2 < 6.5) {
          const val = Math.exp(-d2 * 0.69315);
          acc = smax(acc, val, 0.26);
        }
      }

      for (let i = 0; i < segBounds.length; i++) {
        const b = segBounds[i];
        if (tx < b.minX || tx > b.maxX || ty < b.minY || ty > b.maxY) continue;
        const s = b.s;
        const d = distToSegment(tx, ty, s.ax, s.ay, s.bx, s.by) / s.r;
        const d2 = d * d;
        if (d2 < 6.5) {
          const val = Math.exp(-d2 * 0.69315);
          acc = smax(acc, val, 0.26);
        }
      }

      fieldGrid[gy * fieldWidth + gx] = acc;
    }
  }

  // BFS 1: Flood-fill pre-noise scalar field (`>= 0.26`) so no disconnected lobe pocket survives
  const startGx = Math.max(1, Math.min(fieldWidth - 2, Math.round(spawnTx * fieldScale)));
  const startGy = Math.max(1, Math.min(fieldHeight - 2, Math.round(spawnTy * fieldScale)));
  const baseVisited = new Uint8Array(fieldWidth * fieldHeight);
  const bfsQueue = new Int32Array(fieldWidth * fieldHeight);
  let qHead = 0;
  let qTail = 0;
  const startIdx = startGy * fieldWidth + startGx;
  baseVisited[startIdx] = 1;
  bfsQueue[qTail++] = startIdx;
  while (qHead < qTail) {
    const idx = bfsQueue[qHead++];
    const gx = idx % fieldWidth;
    const gy = (idx - gx) / fieldWidth;
    if (gx > 1) {
      const ni = idx - 1;
      if (!baseVisited[ni] && fieldGrid[ni] >= 0.26) {
        baseVisited[ni] = 1;
        bfsQueue[qTail++] = ni;
      }
    }
    if (gx < fieldWidth - 2) {
      const ni = idx + 1;
      if (!baseVisited[ni] && fieldGrid[ni] >= 0.26) {
        baseVisited[ni] = 1;
        bfsQueue[qTail++] = ni;
      }
    }
    if (gy > 1) {
      const ni = idx - fieldWidth;
      if (!baseVisited[ni] && fieldGrid[ni] >= 0.26) {
        baseVisited[ni] = 1;
        bfsQueue[qTail++] = ni;
      }
    }
    if (gy < fieldHeight - 2) {
      const ni = idx + fieldWidth;
      if (!baseVisited[ni] && fieldGrid[ni] >= 0.26) {
        baseVisited[ni] = 1;
        bfsQueue[qTail++] = ni;
      }
    }
  }
  for (let i = 0; i < fieldGrid.length; i++) {
    if (!baseVisited[i]) fieldGrid[i] = 0;
  }

  // Construct temporary blueprint view so we can evaluate post-noise `sampleCaveFloorAt`
  const tempBp: CaveBlueprint = {
    entrance,
    biome,
    bossChamber: {
      tx: 0,
      ty: 0,
      radius: 4.5,
      biome,
      bossKind: biomeDef.bossKind,
      bossName: biomeDef.bossName,
    },
    width,
    height,
    fieldScale,
    fieldWidth,
    fieldHeight,
    fieldGrid,
    walkable: [],
    wallTiles: [],
    exitArchTx,
    exitArchTy,
    spawnTx,
    spawnTy,
    torches: [],
    oreNodes: [],
    chest: { id: '', label: '', tx: 0, ty: 0, items: [] },
    chests: [],
    permanentSeam: null,
    enemySpawns: [],
    scenery: [],
    seedHash,
  };

  // BFS 2: Flood-fill the POST-NOISE continuous field so 100% of placed props & monsters are reachable!
  const reachableSubGrid = new Uint8Array(fieldWidth * fieldHeight);
  qHead = 0;
  qTail = 0;
  reachableSubGrid[startIdx] = 1;
  bfsQueue[qTail++] = startIdx;
  while (qHead < qTail) {
    const idx = bfsQueue[qHead++];
    const gx = idx % fieldWidth;
    const gy = (idx - gx) / fieldWidth;
    const neighbors = [
      gx > 1 ? idx - 1 : -1,
      gx < fieldWidth - 2 ? idx + 1 : -1,
      gy > 1 ? idx - fieldWidth : -1,
      gy < fieldHeight - 2 ? idx + fieldWidth : -1,
    ];
    for (let k = 0; k < 4; k++) {
      const ni = neighbors[k];
      if (ni < 0 || reachableSubGrid[ni]) continue;
      const ngx = ni % fieldWidth;
      const ngy = (ni - ngx) / fieldWidth;
      if (sampleCaveFloorAt(tempBp, ngx / fieldScale, ngy / fieldScale).walkable) {
        reachableSubGrid[ni] = 1;
        bfsQueue[qTail++] = ni;
      }
    }
  }

  const isInteriorClear = (tx: number, ty: number, minDepth = 0.22, pad = 0.45): boolean => {
    const gx = Math.max(0, Math.min(fieldWidth - 1, Math.round(tx * fieldScale)));
    const gy = Math.max(0, Math.min(fieldHeight - 1, Math.round(ty * fieldScale)));
    if (!reachableSubGrid[gy * fieldWidth + gx]) return false;
    const s = sampleCaveFloorAt(tempBp, tx, ty);
    if (!s.walkable || s.depth < minDepth) return false;
    if (
      !sampleCaveFloorAt(tempBp, tx + pad, ty).walkable ||
      !sampleCaveFloorAt(tempBp, tx - pad, ty).walkable ||
      !sampleCaveFloorAt(tempBp, tx, ty + pad).walkable ||
      !sampleCaveFloorAt(tempBp, tx, ty - pad).walkable
    ) {
      return false;
    }
    return true;
  };

  const snapToInterior = (tx: number, ty: number, minDepth = 0.22, pad = 0.45): { tx: number; ty: number } => {
    if (isInteriorClear(tx, ty, minDepth, pad)) return { tx, ty };
    for (let r = 0.35; r <= 4.5; r += 0.35) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const cx = tx + Math.cos(a) * r;
        const cy = ty + Math.sin(a) * r;
        if (isInteriorClear(cx, cy, minDepth, pad)) return { tx: cx, ty: cy };
      }
    }
    return { tx: spawnTx, ty: spawnTy };
  };

  // Back-compat boolean tile grid sampled at tile centers
  const walkable = new Array<boolean>(width * height).fill(false);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      walkable[y * width + x] = sampleCaveFloorAt(tempBp, x + 0.5, y + 0.5).walkable;
    }
  }
  const isWalkTile = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    return walkable[y * width + x];
  };
  const wallTiles: Array<{ tx: number; ty: number }> = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (isWalkTile(x, y)) continue;
      let touchesFloor = false;
      for (let oy = -1; oy <= 1 && !touchesFloor; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (isWalkTile(x + ox, y + oy)) {
            touchesFloor = true;
            break;
          }
        }
      }
      if (touchesFloor) wallTiles.push({ tx: x, ty: y });
    }
  }

  // Standing torches lighting every chamber hub across small AND sprawling caves
  const entryTorch = snapToInterior(exitArchTx + 1.45, exitArchTy + 0.65, 0.16, 0.3);
  const torches: CaveTorchSpec[] = [{ id: `${entrance.id}-torch-entry`, tx: entryTorch.tx, ty: entryTorch.ty }];
  for (let i = 1; i < chambers.length; i++) {
    const ch = chambers[i];
    const tp = snapToInterior(ch.x + 0.2, ch.y - 1.2, 0.2, 0.38);
    torches.push({
      id: `${entrance.id}-torch-${i}`,
      tx: tp.tx,
      ty: tp.ty,
    });
  }

  // Vault Chests (`1` in small/medium, `2` in expansive Crystal Caverns & Abyssal Depths!)
  const endChamber = chambers[chambers.length - 1];
  const mainChestPos = snapToInterior(endChamber.x, endChamber.y - 0.3, 0.25, 0.55);
  const chests: CaveChestSpec[] = [
    {
      id: `cave-chest-${entrance.id}`,
      label: `${entrance.name} Vault`,
      tx: mainChestPos.tx,
      ty: mainChestPos.ty,
      items:
        entrance.tier === 'abyssal_depths'
          ? [
              [biomeDef.signatureLoot, 1],
              ['highland_crystal', 5],
              ['gold_ore', 10],
              ['silver_ore', 12],
              ['roasted_meat', 5],
              ['root_stew', 3],
            ]
          : entrance.tier === 'crystal_cavern'
            ? [
                [biomeDef.signatureLoot, 1],
                ['highland_crystal', 3],
                ['gold_ore', 6],
                ['silver_ore', 8],
                ['roasted_meat', 4],
                ['root_stew', 2],
              ]
            : entrance.tier === 'winding_mine'
              ? [
                  [biomeDef.signatureLoot, 1],
                  ['highland_crystal', 1],
                  ['gold_ore', 4],
                  ['silver_ore', 6],
                  ['iron_ore', 6],
                  ['roasted_meat', 3],
                ]
              : [
                  [biomeDef.signatureLoot, 1],
                  ['silver_ore', 5],
                  ['gold_ore', 2],
                  ['iron_ore', 6],
                  ['root_stew', 2],
                ],
    },
  ];
  if ((entrance.tier === 'crystal_cavern' || entrance.tier === 'abyssal_depths') && chambers.length >= 4) {
    const sideCh = chambers[Math.min(chambers.length - 2, 4)];
    const sideChestPos = snapToInterior(sideCh.x, sideCh.y + 0.4, 0.25, 0.55);
    chests.push({
      id: `cave-chest-2-${entrance.id}`,
      label: `${entrance.name} Stash`,
      tx: sideChestPos.tx,
      ty: sideChestPos.ty,
      items: [
        ['silver_ore', 6],
        ['gold_ore', 4],
        ['highland_crystal', 2],
        ['berry_tart', 3],
      ],
    });
  }

  // Collect interior candidate floor tiles well clear of walls, spawn, torches, and chests
  const candidates: Array<{ tx: number; ty: number }> = [];
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const tx = x + 0.5;
      const ty = y + 0.5;
      if (!isInteriorClear(tx, ty, 0.24, 0.55)) continue;
      if (Math.hypot(tx - spawnTx, ty - spawnTy) < 2.8) continue;
      if (chests.some((ch) => Math.hypot(tx - ch.tx, ty - ch.ty) < 2.0)) continue;
      if (torches.some((t) => Math.hypot(tx - t.tx, ty - t.ty) < 1.5)) continue;
      candidates.push({ tx, ty });
    }
  }
  const shuffledCandidates = rng.shuffle(candidates);

  // Optional Permanent Infinite Ore Seam for player claiming & autonomous villager Cave Mining!
  let permanentSeam: CavePermanentSeamSpec | null = null;
  if (entrance.hasPermanentSeam) {
    const seamKind: CaveOreKind =
      entrance.tier === 'abyssal_depths' || entrance.tier === 'crystal_cavern'
        ? rng.next() < 0.55
          ? 'crystalNode'
          : 'goldOreNode'
        : entrance.tier === 'winding_mine'
          ? rng.next() < 0.55
            ? 'silverOreNode'
            : 'goldOreNode'
          : rng.next() < 0.6
            ? 'silverOreNode'
            : 'ironOreNode';
    const info = seamInfoForKind(seamKind);
    const farCandidates = shuffledCandidates.filter((c) => Math.hypot(c.tx - spawnTx, c.ty - spawnTy) >= 4.8);
    const roomySeamCandidates = farCandidates.filter((c) => isInteriorClear(c.tx, c.ty, 0.28, 0.85));
    const chosen = roomySeamCandidates[0] ?? farCandidates[0] ?? shuffledCandidates[0];
    if (chosen) {
      permanentSeam = {
        id: `${entrance.id}-perm-seam`,
        kind: seamKind,
        itemId: info.itemId,
        label: info.label,
        tx: chosen.tx,
        ty: chosen.ty,
      };
    }
  }

  // Place rare mineable ore veins scaled by cave size
  const orePlan: CaveOreKind[] =
    entrance.tier === 'abyssal_depths'
      ? [
          ...Array<CaveOreKind>(6).fill('crystalNode'),
          ...Array<CaveOreKind>(7).fill('goldOreNode'),
          ...Array<CaveOreKind>(7).fill('silverOreNode'),
          ...Array<CaveOreKind>(4).fill('ironOreNode'),
        ]
      : entrance.tier === 'crystal_cavern'
        ? [
            ...Array<CaveOreKind>(4).fill('crystalNode'),
            ...Array<CaveOreKind>(5).fill('goldOreNode'),
            ...Array<CaveOreKind>(5).fill('silverOreNode'),
            ...Array<CaveOreKind>(2).fill('ironOreNode'),
          ]
        : entrance.tier === 'winding_mine'
          ? [
              'crystalNode',
              'goldOreNode',
              'goldOreNode',
              'silverOreNode',
              'silverOreNode',
              'silverOreNode',
              'silverOreNode',
              'ironOreNode',
              'ironOreNode',
              'ironOreNode',
              'ironOreNode',
            ]
          : ['goldOreNode', 'silverOreNode', 'silverOreNode', 'ironOreNode', 'ironOreNode', 'ironOreNode'];

  const oreNodes: CaveOreNodeSpec[] = [];
  for (const kind of orePlan) {
    for (const c of shuffledCandidates) {
      if (permanentSeam && Math.hypot(c.tx - permanentSeam.tx, c.ty - permanentSeam.ty) < 2.3) continue;
      if (oreNodes.some((o) => Math.hypot(c.tx - o.tx, c.ty - o.ty) < 2.2)) continue;
      oreNodes.push({
        id: `${entrance.id}-ore-${oreNodes.length + 1}`,
        kind,
        tx: c.tx,
        ty: c.ty,
        maxHp: getCaveOreMaxHp(kind),
      });
      break;
    }
  }

  // Place cave monsters scaled by cave size (strict safe zone >= 4.4 tiles from spawn!)
  const monsterPool: EnemyKind[] =
    entrance.tier === 'abyssal_depths'
      ? [
          ...Array<EnemyKind>(4).fill('cave_slime'),
          ...Array<EnemyKind>(5).fill('cave_goblin'),
          ...Array<EnemyKind>(5).fill('cave_spider'),
        ]
      : entrance.tier === 'crystal_cavern'
        ? [
            ...Array<EnemyKind>(3).fill('cave_slime'),
            ...Array<EnemyKind>(4).fill('cave_goblin'),
            ...Array<EnemyKind>(3).fill('cave_spider'),
          ]
        : entrance.tier === 'winding_mine'
          ? ['cave_slime', 'cave_slime', 'cave_goblin', 'cave_goblin', 'cave_goblin', 'cave_spider', 'cave_spider']
          : ['cave_slime', 'cave_slime', 'cave_goblin', 'cave_goblin'];

  const isSpawnClear = (tx: number, ty: number): boolean => {
    if (!isInteriorClear(tx, ty, 0.24, 0.48)) return false;
    if (Math.hypot(tx - spawnTx, ty - spawnTy) < 4.4) return false;
    if (chests.some((ch) => Math.hypot(tx - ch.tx, ty - ch.ty) < 1.5)) return false;
    if (torches.some((t) => Math.hypot(tx - t.tx, ty - t.ty) < 1.2)) return false;
    if (permanentSeam && Math.hypot(tx - permanentSeam.tx, ty - permanentSeam.ty) < 1.65) return false;
    if (oreNodes.some((o) => Math.hypot(tx - o.tx, ty - o.ty) < 1.35)) return false;
    return true;
  };

  const monsterCandidates = rng.shuffle(candidates.filter((c) => isSpawnClear(c.tx, c.ty)));
  const enemySpawns: CaveEnemySpawnSpec[] = [];

  // Place the biome's dedicated Cave Boss inside the spacious final Boss Chamber!
  const bossRawTx = endChamber.x - 0.8;
  const bossRawTy = endChamber.y + 1.1;
  let bossPos = snapToInterior(bossRawTx, bossRawTy, 0.24, 0.6);
  if (Math.hypot(bossPos.tx - spawnTx, bossPos.ty - spawnTy) < 5.5 || Math.hypot(bossPos.tx - mainChestPos.tx, bossPos.ty - mainChestPos.ty) < 1.6) {
    bossPos = snapToInterior(endChamber.x + 1.1, endChamber.y + 0.9, 0.2, 0.45);
  }
  const bossChamber: CaveBossChamberSpec = {
    tx: endChamber.x,
    ty: endChamber.y,
    radius: Math.max(endChamber.rx, endChamber.ry),
    biome,
    bossKind: biomeDef.bossKind,
    bossName: biomeDef.bossName,
  };
  enemySpawns.push({
    id: `${entrance.id}-boss-${biomeDef.bossKind}`,
    kind: biomeDef.bossKind,
    tx: bossPos.tx,
    ty: bossPos.ty,
  });

  for (const kind of monsterPool) {
    for (const c of monsterCandidates) {
      if (enemySpawns.some((e) => Math.hypot(c.tx - e.tx, c.ty - e.ty) < 1.9)) continue;
      enemySpawns.push({
        id: `${entrance.id}-${kind}-${enemySpawns.length + 1}`,
        kind,
        tx: c.tx,
        ty: c.ty,
      });
      break;
    }
  }

  // Place non-blocking ambient cave scenery scaled by tier (ferns, mushrooms, rubble, crystal shards)
  const sceneryTarget =
    entrance.tier === 'abyssal_depths'
      ? 50
      : entrance.tier === 'crystal_cavern'
        ? 36
        : entrance.tier === 'winding_mine'
          ? 24
          : 16;
  const allowCrystals = entrance.tier === 'crystal_cavern' || entrance.tier === 'abyssal_depths';
  const scenery: CaveScenerySpec[] = [];

  // Build dense sub-tile candidate pool favoring rim alcoves & entrance ferns
  const sceneryPool: Array<{ tx: number; ty: number; depth: number; distSpawn: number }> = [];
  for (let gy = 1; gy < fieldHeight - 1; gy++) {
    for (let gx = 1; gx < fieldWidth - 1; gx++) {
      if (!reachableSubGrid[gy * fieldWidth + gx]) continue;
      const tx = gx / fieldScale;
      const ty = gy / fieldScale;
      const s = sampleCaveFloorAt(tempBp, tx, ty);
      if (!s.walkable || s.depth < 0.08 || s.depth > 0.45) continue;
      if (Math.hypot(tx - spawnTx, ty - spawnTy) < 1.5) continue;
      if (Math.hypot(tx - exitArchTx, ty - exitArchTy) < 1.6) continue;
      if (chests.some((ch) => Math.hypot(tx - ch.tx, ty - ch.ty) < 1.3)) continue;
      if (oreNodes.some((o) => Math.hypot(tx - o.tx, ty - o.ty) < 1.15)) continue;
      if (permanentSeam && Math.hypot(tx - permanentSeam.tx, ty - permanentSeam.ty) < 1.35) continue;
      if (torches.some((t) => Math.hypot(tx - t.tx, ty - t.ty) < 0.95)) continue;
      sceneryPool.push({ tx, ty, depth: s.depth, distSpawn: Math.hypot(tx - spawnTx, ty - spawnTy) });
    }
  }
  const shuffledScenery = rng.shuffle(sceneryPool);
  for (const c of shuffledScenery) {
    if (scenery.length >= sceneryTarget) break;
    if (scenery.some((sc) => Math.hypot(c.tx - sc.tx, c.ty - sc.ty) < 0.95)) continue;

    let kind: CaveSceneryKind;
    let scale: number;
    const roll = rng.next();
    if (biome === 'fungal_grotto' && roll < 0.36) {
      kind = 'cave_glow_shroom';
      scale = rng.range(0.75, 0.98);
    } else if (biome === 'goblin_warren' && c.depth >= 0.16 && roll < 0.22 && !scenery.some((sc) => sc.kind === 'cave_mine_cart' && Math.hypot(c.tx - sc.tx, c.ty - sc.ty) < 4.5)) {
      kind = 'cave_mine_cart';
      scale = rng.range(0.84, 0.98);
    } else if (c.distSpawn < 6.8 && roll < 0.42) {
      kind = 'cave_fern';
      scale = rng.range(0.58, 0.82);
    } else if ((allowCrystals || biome === 'crystal_sanctum') && c.depth <= 0.36 && roll < 0.44) {
      kind = 'cave_crystal_shard';
      scale = rng.range(0.36, 0.48);
    } else if (c.depth <= 0.32 && roll < 0.62) {
      kind = 'cave_rubble';
      scale = rng.range(0.38, 0.56);
    } else {
      kind = 'cave_mushroom';
      scale = rng.range(0.62, 0.88);
    }
    scenery.push({
      id: `${entrance.id}-sc-${scenery.length + 1}`,
      kind,
      tx: c.tx,
      ty: c.ty,
      scale,
      flipX: rng.next() < 0.5,
    });
  }

  return {
    entrance,
    biome,
    bossChamber,
    width,
    height,
    fieldScale,
    fieldWidth,
    fieldHeight,
    fieldGrid,
    walkable,
    wallTiles,
    exitArchTx,
    exitArchTy,
    spawnTx,
    spawnTy,
    torches,
    oreNodes,
    chest: chests[0],
    chests,
    permanentSeam,
    enemySpawns,
    scenery,
    seedHash,
  };
}
