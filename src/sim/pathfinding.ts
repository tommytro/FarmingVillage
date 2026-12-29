import { sampleProceduralWaterAt } from './worldgen/math';
import type { TilePoint, WallColliderRect, WaterBodySpec } from './worldgen/types';

/**
 * Pure TypeScript 2D Navigation Grid & Zero-Allocation Binary-Heap A* Pathfinder (`src/sim/`).
 * Zero PixiJS or DOM dependencies — shared cleanly by Villagers, Trade Caravans, Livestock,
 * Enemies, and multiplayer headless servers!
 */

export const NAV_BLOCKED = 0;
export const NAV_ROAD = 1;
export const NAV_OPEN = 2;
export const NAV_PLAYER_GATE = 3;
export const NAV_DOCK = 4;

export interface NavObstacleCircle {
  readonly tx: number;
  readonly ty: number;
  readonly radiusTiles: number;
}

export interface NavWallRect extends WallColliderRect {
  readonly isPlayerGate?: boolean;
  readonly isOpen?: boolean;
}

export interface NavDockRect {
  readonly minTx: number;
  readonly maxTx: number;
  readonly minTy: number;
  readonly maxTy: number;
}

export interface NavGridTileLike {
  readonly kind: string;
}

export interface NavGridBuildInput {
  readonly width: number;
  readonly height: number;
  readonly tiles: ReadonlyArray<ReadonlyArray<NavGridTileLike>>;
  readonly waterBodies: readonly WaterBodySpec[];
  readonly seedHash: number;
  readonly wallRects: readonly WallColliderRect[];
  readonly openGateIds: ReadonlySet<string>;
  readonly playerWallRects?: readonly NavWallRect[];
  readonly walkableDockRects?: readonly NavDockRect[];
  readonly solidCircles: readonly NavObstacleCircle[];
  readonly pavedRoadCoords?: ReadonlyArray<{ readonly tx: number; readonly ty: number; readonly w: number; readonly h: number }>;
}

export interface NavPathOptions {
  readonly allowPlayerGates?: boolean;
  readonly preferRoads?: boolean;
  readonly maxNodes?: number;
  readonly allowDocks?: boolean;
  readonly smoothMaxStep?: number;
}

const NEIGHBORS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1.0],
  [-1, 0, 1.0],
  [0, 1, 1.0],
  [0, -1, 1.0],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

const SQRT2_MINUS_1 = Math.SQRT2 - 1;

export class WorldNavGrid {
  width = 0;
  height = 0;
  version = 0;

  private cells = new Uint8Array(0);
  private gScore = new Float32Array(0);
  private parent = new Int32Array(0);
  private closedStamp = new Uint32Array(0);
  private openStamp = new Uint32Array(0);
  private heapIdx = new Int32Array(0);
  private heapF = new Float32Array(0);
  private heapPos = new Int32Array(0);
  private stamp = 0;

  private ensureCapacity(size: number): void {
    if (this.cells.length === size) return;
    this.cells = new Uint8Array(size);
    this.gScore = new Float32Array(size);
    this.parent = new Int32Array(size);
    this.closedStamp = new Uint32Array(size);
    this.openStamp = new Uint32Array(size);
    this.heapIdx = new Int32Array(size);
    this.heapF = new Float32Array(size);
    this.heapPos = new Int32Array(size);
    this.stamp = 0;
  }

  rebuild(input: NavGridBuildInput): void {
    const w = input.width;
    const h = input.height;
    const total = w * h;
    this.width = w;
    this.height = h;
    this.ensureCapacity(total);
    this.cells.fill(NAV_OPEN);

    const { tiles, waterBodies, seedHash, wallRects, openGateIds, playerWallRects, walkableDockRects, solidCircles, pavedRoadCoords } = input;

    // 1. Borders, road markings, and organic pond/lake/ocean water
    for (let y = 0; y < h; y++) {
      const row = tiles[y];
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        if (x < 4 || y < 4 || x >= w - 4 || y >= h - 4) {
          this.cells[rowOff + x] = NAV_BLOCKED;
          continue;
        }
        const ws = sampleProceduralWaterAt(waterBodies, x + 0.5, y + 0.5, seedHash);
        if (ws.inWater) {
          this.cells[rowOff + x] = NAV_BLOCKED;
          continue;
        }
        const kind = row?.[x]?.kind;
        if (kind === 'dirt' || kind === 'stones') {
          this.cells[rowOff + x] = NAV_ROAD;
        }
      }
    }

    // 2. Player-built paved cobblestone roads always receive road preference
    if (pavedRoadCoords) {
      for (const pr of pavedRoadCoords) {
        const x0 = Math.max(4, Math.floor(pr.tx));
        const y0 = Math.max(4, Math.floor(pr.ty));
        const x1 = Math.min(w - 5, Math.ceil(pr.tx + pr.w - 1));
        const y1 = Math.min(h - 5, Math.ceil(pr.ty + pr.h - 1));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const idx = y * w + x;
            if (this.cells[idx] !== NAV_BLOCKED) {
              this.cells[idx] = NAV_ROAD;
            }
          }
        }
      }
    }

    // 3. Walkable Lake Docks / Harbor Piers bridge over water
    if (walkableDockRects) {
      for (const d of walkableDockRects) {
        const x0 = Math.max(4, Math.floor(d.minTx));
        const y0 = Math.max(4, Math.floor(d.minTy));
        const x1 = Math.min(w - 5, Math.floor(d.maxTx));
        const y1 = Math.min(h - 5, Math.floor(d.maxTy));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            this.cells[y * w + x] = NAV_DOCK;
          }
        }
      }
    }

    // 4. World fortress walls & gates
    const wallPad = 0.25;
    for (const r of wallRects) {
      if (r.gateId && openGateIds.has(r.gateId)) continue;
      const x0 = Math.max(0, Math.floor(r.minTx - wallPad));
      const y0 = Math.max(0, Math.floor(r.minTy - wallPad));
      const x1 = Math.min(w - 1, Math.floor(r.maxTx + wallPad));
      const y1 = Math.min(h - 1, Math.floor(r.maxTy + wallPad));
      for (let y = y0; y <= y1; y++) {
        const rowOff = y * w;
        for (let x = x0; x <= x1; x++) {
          this.cells[rowOff + x] = NAV_BLOCKED;
        }
      }
    }

    // 5. Player-built walls first, then interactive gates so flush-snapped walls never seal a gate lane
    if (playerWallRects) {
      for (let pass = 0; pass < 2; pass++) {
        for (const r of playerWallRects) {
          const isGate = Boolean(r.isPlayerGate);
          if ((pass === 0 && isGate) || (pass === 1 && !isGate)) continue;
          if (isGate && r.isOpen) continue;
          const val = isGate ? NAV_PLAYER_GATE : NAV_BLOCKED;
          const pad = isGate ? 0.05 : wallPad;
          const x0 = Math.max(0, Math.floor(r.minTx - pad));
          const y0 = Math.max(0, Math.floor(r.minTy - pad));
          const x1 = Math.min(w - 1, Math.floor(r.maxTx + pad));
          const y1 = Math.min(h - 1, Math.floor(r.maxTy + pad));
          for (let y = y0; y <= y1; y++) {
            const rowOff = y * w;
            for (let x = x0; x <= x1; x++) {
              this.cells[rowOff + x] = val;
            }
          }
        }
      }
    }

    // 6. Active solid prop/building circular colliders
    for (const c of solidCircles) {
      const r = Math.max(0.25, c.radiusTiles);
      const rSq = r * r;
      const x0 = Math.max(0, Math.floor(c.tx - r));
      const y0 = Math.max(0, Math.floor(c.ty - r));
      const x1 = Math.min(w - 1, Math.floor(c.tx + r));
      const y1 = Math.min(h - 1, Math.floor(c.ty + r));
      for (let y = y0; y <= y1; y++) {
        const cy = y + 0.5;
        const dy = cy - c.ty;
        const rowOff = y * w;
        for (let x = x0; x <= x1; x++) {
          const cx = x + 0.5;
          const dx = cx - c.tx;
          if (dx * dx + dy * dy <= rSq) {
            // Do not seal off explicit walkable dock tiles or open player gate lanes unnecessarily
            const cur = this.cells[rowOff + x];
            if (cur === NAV_DOCK || cur === NAV_PLAYER_GATE) continue;
            this.cells[rowOff + x] = NAV_BLOCKED;
          }
        }
      }
    }

    this.version++;
  }

  private isCellPassable(cx: number, cy: number, allowPlayerGates: boolean, allowDocks: boolean): boolean {
    if (cx < 0 || cy < 0 || cx >= this.width || cy >= this.height) return false;
    const val = this.cells[cy * this.width + cx];
    if (val === NAV_BLOCKED) return false;
    if (val === NAV_PLAYER_GATE && !allowPlayerGates) return false;
    if (val === NAV_DOCK && !allowDocks) return false;
    return true;
  }

  isPassable(tx: number, ty: number, allowPlayerGates = true, allowDocks = true): boolean {
    return this.isCellPassable(Math.floor(tx), Math.floor(ty), allowPlayerGates, allowDocks);
  }

  findNearestPassable(
    tx: number,
    ty: number,
    allowPlayerGates = true,
    maxRadius = 6,
    allowDocks = true,
  ): TilePoint | null {
    const sx = Math.floor(tx);
    const sy = Math.floor(ty);
    if (this.isCellPassable(sx, sy, allowPlayerGates, allowDocks)) {
      return { tx: sx + 0.5, ty: sy + 0.5 };
    }
    const maxR = Math.max(1, Math.ceil(maxRadius));
    for (let r = 1; r <= maxR; r++) {
      let bestX = -1;
      let bestY = -1;
      let bestDistSq = Infinity;
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const nx = sx + dx;
          const ny = sy + dy;
          if (!this.isCellPassable(nx, ny, allowPlayerGates, allowDocks)) continue;
          const dSq = (nx + 0.5 - tx) * (nx + 0.5 - tx) + (ny + 0.5 - ty) * (ny + 0.5 - ty);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            bestX = nx;
            bestY = ny;
          }
        }
      }
      if (bestX >= 0) return { tx: bestX + 0.5, ty: bestY + 0.5 };
    }
    return null;
  }

  hasLineOfSight(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    allowPlayerGates = true,
    allowDocks = true,
  ): boolean {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.1) return true;
    const steps = Math.max(2, Math.ceil(dist / 0.35));
    let prevCx = Math.floor(x0);
    let prevCy = Math.floor(y0);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const cx = Math.floor(x0 + dx * t);
      const cy = Math.floor(y0 + dy * t);
      if (!this.isCellPassable(cx, cy, allowPlayerGates, allowDocks)) return false;
      // Prevent diagonal corner clipping through solid walls/trees
      if (cx !== prevCx && cy !== prevCy) {
        if (
          !this.isCellPassable(cx, prevCy, allowPlayerGates, allowDocks) ||
          !this.isCellPassable(prevCx, cy, allowPlayerGates, allowDocks)
        ) {
          return false;
        }
      }
      prevCx = cx;
      prevCy = cy;
    }
    return true;
  }

  findPath(
    startTx: number,
    startTy: number,
    goalTx: number,
    goalTy: number,
    opts?: NavPathOptions,
  ): TilePoint[] {
    if (this.width === 0 || this.height === 0) return [{ tx: goalTx, ty: goalTy }];
    const allowPlayerGates = opts?.allowPlayerGates ?? true;
    const preferRoads = opts?.preferRoads ?? false;
    const allowDocks = opts?.allowDocks ?? true;
    const maxNodes = opts?.maxNodes ?? 2600;
    const smoothMaxStep = opts?.smoothMaxStep ?? (preferRoads ? 6 : 16);

    const startSnap = this.findNearestPassable(startTx, startTy, allowPlayerGates, 6, allowDocks);
    const goalSnap = this.findNearestPassable(goalTx, goalTy, allowPlayerGates, 7, allowDocks);
    if (!startSnap || !goalSnap) return [];

    const sX = Math.floor(startSnap.tx);
    const sY = Math.floor(startSnap.ty);
    const gX = Math.floor(goalSnap.tx);
    const gY = Math.floor(goalSnap.ty);

    if (sX === gX && sY === gY) {
      return [{ tx: goalTx, ty: goalTy }];
    }

    const straightDist = Math.hypot(goalSnap.tx - startSnap.tx, goalSnap.ty - startSnap.ty);
    const directLosLimit = preferRoads ? 5 : 14;
    if (
      straightDist < directLosLimit &&
      this.hasLineOfSight(startSnap.tx, startSnap.ty, goalSnap.tx, goalSnap.ty, allowPlayerGates, allowDocks)
    ) {
      return [{ tx: goalTx, ty: goalTy }];
    }

    // Advance stamp for O(1) open/closed set reset (handle uint32 wrap cleanly)
    this.stamp++;
    if (this.stamp >= 0xfffffff0) {
      this.closedStamp.fill(0);
      this.openStamp.fill(0);
      this.stamp = 1;
    }
    const curStamp = this.stamp;
    const w = this.width;
    const startIdx = sY * w + sX;
    const goalIdx = gY * w + gX;

    let heapSize = 0;
    const swapHeap = (a: number, b: number) => {
      const ia = this.heapIdx[a];
      const ib = this.heapIdx[b];
      const fa = this.heapF[a];
      const fb = this.heapF[b];
      this.heapIdx[a] = ib;
      this.heapIdx[b] = ia;
      this.heapF[a] = fb;
      this.heapF[b] = fa;
      this.heapPos[ib] = a;
      this.heapPos[ia] = b;
    };
    const siftUp = (pos: number) => {
      while (pos > 0) {
        const p = (pos - 1) >> 1;
        if (this.heapF[pos] < this.heapF[p]) {
          swapHeap(pos, p);
          pos = p;
        } else {
          break;
        }
      }
    };
    const siftDown = (pos: number) => {
      while (true) {
        const l = pos * 2 + 1;
        const r = l + 1;
        let smallest = pos;
        if (l < heapSize && this.heapF[l] < this.heapF[smallest]) smallest = l;
        if (r < heapSize && this.heapF[r] < this.heapF[smallest]) smallest = r;
        if (smallest !== pos) {
          swapHeap(pos, smallest);
          pos = smallest;
        } else {
          break;
        }
      }
    };
    const pushOrUpdate = (idx: number, f: number) => {
      if (this.openStamp[idx] === curStamp) {
        const pos = this.heapPos[idx];
        this.heapF[pos] = f;
        siftUp(pos);
      } else {
        this.openStamp[idx] = curStamp;
        const pos = heapSize++;
        this.heapIdx[pos] = idx;
        this.heapF[pos] = f;
        this.heapPos[idx] = pos;
        siftUp(pos);
      }
    };
    const popMin = (): number => {
      const top = this.heapIdx[0];
      heapSize--;
      if (heapSize > 0) {
        const lastIdx = this.heapIdx[heapSize];
        this.heapIdx[0] = lastIdx;
        this.heapF[0] = this.heapF[heapSize];
        this.heapPos[lastIdx] = 0;
        siftDown(0);
      }
      return top;
    };

    const octileH = (x: number, y: number): number => {
      const dx = Math.abs(gX - x);
      const dy = Math.abs(gY - y);
      const base = dx > dy ? dx + SQRT2_MINUS_1 * dy : dy + SQRT2_MINUS_1 * dx;
      // Near-admissible weighted octile heuristic keeps cross-map A* fast while road cost pulls onto highways
      return base * (preferRoads ? 0.94 : 0.96);
    };

    this.gScore[startIdx] = 0;
    this.parent[startIdx] = -1;
    pushOrUpdate(startIdx, octileH(sX, sY));

    let bestIdx = startIdx;
    let bestH = octileH(sX, sY);
    let expanded = 0;
    let found = false;

    while (heapSize > 0 && expanded < maxNodes) {
      const cur = popMin();
      if (cur === goalIdx) {
        bestIdx = cur;
        found = true;
        break;
      }
      this.closedStamp[cur] = curStamp;
      expanded++;

      const cx = cur % w;
      const cy = (cur - cx) / w;
      const curG = this.gScore[cur];

      for (let i = 0; i < 8; i++) {
        const [dx, dy, baseStep] = NEIGHBORS[i];
        const nx = cx + dx;
        const ny = cy + dy;
        if (!this.isCellPassable(nx, ny, allowPlayerGates, allowDocks)) continue;
        // Strict no diagonal corner-cutting
        if (dx !== 0 && dy !== 0) {
          if (
            !this.isCellPassable(cx + dx, cy, allowPlayerGates, allowDocks) ||
            !this.isCellPassable(cx, cy + dy, allowPlayerGates, allowDocks)
          ) {
            continue;
          }
        }
        const nIdx = ny * w + nx;
        if (this.closedStamp[nIdx] === curStamp) continue;

        const cellVal = this.cells[nIdx];
        const terrainCost =
          cellVal === NAV_ROAD
            ? preferRoads
              ? 0.65
              : 0.78
            : cellVal === NAV_PLAYER_GATE
              ? 0.85
              : cellVal === NAV_DOCK
                ? 0.9
                : 1.0;

        const tentativeG = curG + baseStep * terrainCost;
        if (this.openStamp[nIdx] !== curStamp || tentativeG < this.gScore[nIdx]) {
          this.parent[nIdx] = cur;
          this.gScore[nIdx] = tentativeG;
          const h = octileH(nx, ny);
          pushOrUpdate(nIdx, tentativeG + h);
          if (h < bestH) {
            bestH = h;
            bestIdx = nIdx;
          }
        }
      }
    }

    if (bestIdx === startIdx && !found) return [];

    // Reconstruct reversed raw tile centers
    const raw: TilePoint[] = [];
    let walk = bestIdx;
    let safety = 0;
    while (walk !== -1 && walk !== startIdx && safety < maxNodes + 64) {
      const x = walk % w;
      const y = (walk - x) / w;
      raw.push({ tx: x + 0.5, ty: y + 0.5 });
      walk = this.parent[walk];
      safety++;
    }
    raw.reverse();
    if (found && raw.length > 0) {
      // Preserve exact sub-tile goal when passable
      if (this.isPassable(goalTx, goalTy, allowPlayerGates, allowDocks)) {
        raw[raw.length - 1] = { tx: goalTx, ty: goalTy };
      }
    }
    if (raw.length <= 2) return raw;

    // LOS string-pulling path smoother (keeps caravans gently hugging curved highways!)
    const smoothed: TilePoint[] = [];
    let anchor: TilePoint = startSnap;
    let i = 0;
    while (i < raw.length) {
      const limit = Math.min(raw.length - 1, i + smoothMaxStep);
      let farthest = i;
      for (let j = limit; j > i; j--) {
        if (this.hasLineOfSight(anchor.tx, anchor.ty, raw[j].tx, raw[j].ty, allowPlayerGates, allowDocks)) {
          farthest = j;
          break;
        }
      }
      smoothed.push(raw[farthest]);
      anchor = raw[farthest];
      i = farthest + 1;
    }

    return smoothed;
  }
}
