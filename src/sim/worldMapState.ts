import type { MapDiscoverySaveState } from './saveSchema';

/**
 * Pure TypeScript World Map Fog-of-War, POI Discovery & Custom Waypoint Pins (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & chunk-streamed open-world ready!
 */

export type PoiCategory = 'settlement' | 'landmark' | 'danger' | 'resource' | 'wildlife';

export interface WorldPoiDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly category: PoiCategory;
  readonly tx: number;
  readonly ty: number;
  readonly discoverRadius: number;
  readonly discoveredByDefault?: boolean;
}

export interface CustomMapPin {
  readonly id: string;
  readonly tx: number;
  readonly ty: number;
  label: string;
}

export const WORLD_POIS: readonly WorldPoiDef[] = [
  {
    id: 'forest_camp',
    name: 'Forest Clearing Camp',
    description: 'Your safe frontier starting camp, hearth, and growing village center.',
    category: 'settlement',
    tx: 26.8,
    ty: 27.0,
    discoverRadius: 8.5,
    discoveredByDefault: true,
  },
  {
    id: 'forest_pond',
    name: 'Highland Forest Pond',
    description: 'Clear spring-fed woodland pond — refill your Watering Can along its shore.',
    category: 'landmark',
    tx: 34.0,
    ty: 30.8,
    discoverRadius: 6.8,
  },
  {
    id: 'bandit_camp_ne',
    name: 'NE Bandit Scout Camp',
    description: 'Crimson-hooded Bandit Scouts guard a campfire and stolen iron along the NE trail.',
    category: 'danger',
    tx: 37.0,
    ty: 18.6,
    discoverRadius: 7.2,
  },
  {
    id: 'iron_ridge_east',
    name: 'Eastern Iron Outcrops',
    description: 'Rich hematite-veined surface boulders ready for Pickaxe mining.',
    category: 'resource',
    tx: 36.6,
    ty: 26.2,
    discoverRadius: 5.8,
  },
  {
    id: 'boar_woods_sw',
    name: 'Mossy Boar Hollow',
    description: 'Wild Forest Boars forage along the mossy southwest woodland trail.',
    category: 'wildlife',
    tx: 19.2,
    ty: 35.6,
    discoverRadius: 6.2,
  },
  {
    id: 'boar_woods_nw',
    name: 'Northern Boar Thicket',
    description: 'Dense pine thicket patrolled by a territorial Wild Forest Boar.',
    category: 'wildlife',
    tx: 19.4,
    ty: 20.6,
    discoverRadius: 6.2,
  },
  {
    id: 'wolf_woods_se',
    name: 'Wolf Pines',
    description: 'A swift Highland Wolf stalks the southeastern woods beyond the pond.',
    category: 'wildlife',
    tx: 39.0,
    ty: 35.8,
    discoverRadius: 6.2,
  },
  {
    id: 'wolf_woods_south',
    name: 'Southern Wolf Glade',
    description: 'Shaded southern woods hunted by a Highland Wolf.',
    category: 'wildlife',
    tx: 28.0,
    ty: 38.6,
    discoverRadius: 6.2,
  },
];

export const MAX_CUSTOM_PINS = 12;

export class WorldMapState {
  readonly width: number;
  readonly height: number;
  private readonly revealed: Uint8Array;
  private readonly discoveredPois = new Set<string>();
  private readonly customPins: CustomMapPin[] = [];
  private nextPinCounter = 1;
  private lastRevealTileX = -999;
  private lastRevealTileY = -999;

  constructor(width = 56, height = 56) {
    this.width = width;
    this.height = height;
    this.revealed = new Uint8Array(width * height);
    this.reset(27.2, 28.2);
  }

  reset(startTx = 27.2, startTy = 28.2): void {
    this.revealed.fill(0);
    this.discoveredPois.clear();
    this.customPins.length = 0;
    this.nextPinCounter = 1;
    this.lastRevealTileX = -999;
    this.lastRevealTileY = -999;

    for (const poi of WORLD_POIS) {
      if (poi.discoveredByDefault) {
        this.discoveredPois.add(poi.id);
      }
    }
    this.updateExploration(startTx, startTy, 7.6);
  }

  isTileRevealed(tx: number, ty: number): boolean {
    const ix = Math.floor(tx);
    const iy = Math.floor(ty);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return false;
    return this.revealed[iy * this.width + ix] === 1;
  }

  isPoiDiscovered(poiId: string): boolean {
    return this.discoveredPois.has(poiId);
  }

  getDiscoveredPois(): WorldPoiDef[] {
    return WORLD_POIS.filter((p) => this.discoveredPois.has(p.id));
  }

  getCustomPins(): readonly CustomMapPin[] {
    return this.customPins;
  }

  /**
   * Reveals Fog-of-War tiles around the player and checks whether any new POIs were just discovered!
   * Returns any newly discovered POIs on this step so the HUD can show an RPG discovery toast.
   */
  updateExploration(playerTx: number, playerTy: number, revealRadius = 7.2): WorldPoiDef[] {
    const cx = Math.floor(playerTx);
    const cy = Math.floor(playerTy);
    if (cx !== this.lastRevealTileX || cy !== this.lastRevealTileY) {
      this.lastRevealTileX = cx;
      this.lastRevealTileY = cy;
      const rCeil = Math.ceil(revealRadius);
      const r2 = revealRadius * revealRadius;
      for (let dy = -rCeil; dy <= rCeil; dy++) {
        const ty = cy + dy;
        if (ty < 0 || ty >= this.height) continue;
        for (let dx = -rCeil; dx <= rCeil; dx++) {
          const tx = cx + dx;
          if (tx < 0 || tx >= this.width) continue;
          if (dx * dx + dy * dy <= r2) {
            this.revealed[ty * this.width + tx] = 1;
          }
        }
      }
    }

    const newlyDiscovered: WorldPoiDef[] = [];
    for (const poi of WORLD_POIS) {
      if (this.discoveredPois.has(poi.id)) continue;
      if (Math.hypot(playerTx - poi.tx, playerTy - poi.ty) <= poi.discoverRadius) {
        this.discoveredPois.add(poi.id);
        newlyDiscovered.push(poi);
      }
    }
    return newlyDiscovered;
  }

  /** Computes explored percentage across the playable inner forest bounds (tiles 10..46) */
  getExploredPercent(): number {
    let total = 0;
    let seen = 0;
    const min = 10;
    const maxW = this.width - 10;
    const maxH = this.height - 10;
    for (let y = min; y < maxH; y++) {
      for (let x = min; x < maxW; x++) {
        total++;
        if (this.revealed[y * this.width + x] === 1) seen++;
      }
    }
    return total > 0 ? Math.min(100, Math.round((seen / total) * 100)) : 0;
  }

  /** Adds a custom Waypoint Pin (or removes an existing pin if clicked right on top of one!) */
  toggleOrAddPin(tx: number, ty: number): { action: 'added' | 'removed' | 'limit'; pin?: CustomMapPin } {
    const existingIdx = this.customPins.findIndex((p) => Math.hypot(p.tx - tx, p.ty - ty) <= 1.65);
    if (existingIdx >= 0) {
      const [removed] = this.customPins.splice(existingIdx, 1);
      return { action: 'removed', pin: removed };
    }
    if (this.customPins.length >= MAX_CUSTOM_PINS) {
      return { action: 'limit' };
    }
    const num = this.nextPinCounter++;
    const pin: CustomMapPin = {
      id: `pin-${num}`,
      tx: Math.round(tx * 10) / 10,
      ty: Math.round(ty * 10) / 10,
      label: `Waypoint #${num}`,
    };
    this.customPins.push(pin);
    return { action: 'added', pin };
  }

  removePinNear(tx: number, ty: number, radius = 2.0): CustomMapPin | null {
    let bestIdx = -1;
    let bestDist = Infinity;
    for (let i = 0; i < this.customPins.length; i++) {
      const d = Math.hypot(this.customPins[i].tx - tx, this.customPins[i].ty - ty);
      if (d <= radius && d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) return null;
    const [removed] = this.customPins.splice(bestIdx, 1);
    return removed;
  }

  clearAllPins(): void {
    this.customPins.length = 0;
  }

  /** Compact RLE-encoded fog bitmap (`0`/`1` runs) for lightweight JSON Save & Load! */
  private encodeRevealedRle(): string {
    const out: string[] = [];
    let i = 0;
    const n = this.revealed.length;
    while (i < n) {
      const val = this.revealed[i];
      let run = 1;
      while (i + run < n && this.revealed[i + run] === val) run++;
      out.push(`${val === 1 ? 'R' : 'F'}${run}`);
      i += run;
    }
    return out.join('');
  }

  private decodeRevealedRle(encoded: string): boolean {
    this.revealed.fill(0);
    const regex = /([RF])(\d+)/g;
    let match: RegExpExecArray | null;
    let idx = 0;
    while ((match = regex.exec(encoded)) !== null) {
      const v = match[1] === 'R' ? 1 : 0;
      const count = parseInt(match[2], 10);
      for (let k = 0; k < count && idx < this.revealed.length; k++) {
        this.revealed[idx++] = v;
      }
    }
    return idx > 0;
  }

  serialize(): MapDiscoverySaveState {
    return {
      revealedRle: this.encodeRevealedRle(),
      discoveredPoiIds: Array.from(this.discoveredPois),
      customPins: this.customPins.map((p) => ({ id: p.id, tx: p.tx, ty: p.ty, label: p.label })),
      nextPinCounter: this.nextPinCounter,
    };
  }

  deserialize(saved?: MapDiscoverySaveState, fallbackPlayerTx = 27.2, fallbackPlayerTy = 28.2): void {
    if (!saved) {
      this.reset(fallbackPlayerTx, fallbackPlayerTy);
      return;
    }
    this.discoveredPois.clear();
    this.customPins.length = 0;
    this.lastRevealTileX = -999;
    this.lastRevealTileY = -999;

    if (!saved.revealedRle || !this.decodeRevealedRle(saved.revealedRle)) {
      this.revealed.fill(0);
      this.updateExploration(fallbackPlayerTx, fallbackPlayerTy, 7.6);
    }
    for (const id of saved.discoveredPoiIds) {
      this.discoveredPois.add(id);
    }
    for (const poi of WORLD_POIS) {
      if (poi.discoveredByDefault) this.discoveredPois.add(poi.id);
    }
    for (const pin of saved.customPins) {
      this.customPins.push({ id: pin.id, tx: pin.tx, ty: pin.ty, label: pin.label });
    }
    this.nextPinCounter = Math.max(1, saved.nextPinCounter);
    this.updateExploration(fallbackPlayerTx, fallbackPlayerTy, 7.2);
  }
}
