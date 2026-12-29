import type { MapDiscoverySaveState } from './saveSchema';

/**
 * Pure TypeScript World Map Fog-of-War, POI Discovery & Custom Waypoint Pins (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & chunk-streamed open-world ready!
 */

export type PoiCategory = 'settlement' | 'landmark' | 'danger' | 'resource' | 'wildlife' | 'cave' | 'city' | 'shrine' | 'waystone';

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
    tx: 88.8,
    ty: 89.0,
    discoverRadius: 11.0,
    discoveredByDefault: true,
  },
  {
    id: 'forest_pond',
    name: 'Highland Forest Pond',
    description: 'Clear spring-fed woodland pond — refill your Watering Can along its shore.',
    category: 'landmark',
    tx: 96.0,
    ty: 92.8,
    discoverRadius: 8.0,
  },
  {
    id: 'bandit_outpost_ne',
    name: 'NE Bandit Scout Outpost',
    description: 'Roadside scout camp along the NE highway where bandits hold a captive traveler.',
    category: 'danger',
    tx: 93.5,
    ty: 69.0,
    discoverRadius: 9.0,
  },
  {
    id: 'bandit_fortress_ne',
    name: "Bandit King's Fortress",
    description: 'Walled timber stronghold deep to the northeast — guarded by Swordsmen, Archers & the Bandit King!',
    category: 'danger',
    tx: 96.0,
    ty: 38.0,
    discoverRadius: 12.0,
  },
  {
    id: 'bandit_west_stockade',
    name: 'Western Raider Stockade',
    description: 'Fortified lumber-raider camp hidden in the northwest pines with a stocked timber & supply chest.',
    category: 'danger',
    tx: 54.0,
    ty: 82.0,
    discoverRadius: 10.5,
  },
  {
    id: 'bandit_south_toll',
    name: 'Southern Toll Camp',
    description: 'Palisade roadblock camp along the southwest frontier trail guarding stolen ore and provisions.',
    category: 'danger',
    tx: 82.0,
    ty: 128.0,
    discoverRadius: 10.5,
  },
  {
    id: 'bandit_east_quarry',
    name: 'Eastern Quarry Camp',
    description: 'Raider mining encampment in the southeastern quarry hills holding iron ingots and a Reinforced Pickaxe.',
    category: 'danger',
    tx: 132.0,
    ty: 88.0,
    discoverRadius: 10.5,
  },
  {
    id: 'iron_ridge_east',
    name: 'Eastern Quarry Ridge',
    description: 'Rich hematite-veined ironstone boulders & highland limestone outcrops.',
    category: 'resource',
    tx: 116.0,
    ty: 92.0,
    discoverRadius: 8.5,
  },
  {
    id: 'western_timber_glade',
    name: 'Western Timber Glade',
    description: 'Lush sunlit western clearing rich with berries, timber, and foraging Wild Boars.',
    category: 'wildlife',
    tx: 66.0,
    ty: 96.0,
    discoverRadius: 8.5,
  },
  {
    id: 'boar_woods_nw',
    name: 'Northern Pine Hollow',
    description: 'Highland pine thicket north-west of camp patrolled by territorial Wild Boars.',
    category: 'wildlife',
    tx: 70.5,
    ty: 62.5,
    discoverRadius: 8.5,
  },
  {
    id: 'wolf_woods_se',
    name: 'Southeastern Deep Pines',
    description: 'Swift Highland Wolves prowl the deep pine trails far beyond the forest pond.',
    category: 'wildlife',
    tx: 113.5,
    ty: 111.0,
    discoverRadius: 8.5,
  },
  {
    id: 'wolf_woods_south',
    name: 'Southern Wolf Glade',
    description: 'Shaded southern woods hunted by a pack of Highland Wolves.',
    category: 'wildlife',
    tx: 92.0,
    ty: 117.5,
    discoverRadius: 8.5,
  },
];

export const MAX_CUSTOM_PINS = 12;

export class WorldMapState {
  width: number;
  height: number;
  private revealed: Uint8Array;
  private pois: readonly WorldPoiDef[] = WORLD_POIS;
  private readonly discoveredPois = new Set<string>();
  private readonly customPins: CustomMapPin[] = [];
  private nextPinCounter = 1;
  private lastRevealTileX = -999;
  private lastRevealTileY = -999;

  constructor(width = 180, height = 180, pois: readonly WorldPoiDef[] = WORLD_POIS) {
    this.width = width;
    this.height = height;
    this.pois = pois;
    this.revealed = new Uint8Array(width * height);
    this.reset(89.2, 90.2);
  }

  /** Reallocates the Fog-of-War grid when switching between Standard (180), Large (240), and Huge (300) maps. */
  resize(width: number, height: number): void {
    if (this.width === width && this.height === height) return;
    this.width = width;
    this.height = height;
    this.revealed = new Uint8Array(width * height);
    this.lastRevealTileX = -999;
    this.lastRevealTileY = -999;
  }

  /** Replaces active map POIs with the current seeded world's dynamically generated landmarks! */
  setPois(pois: readonly WorldPoiDef[]): void {
    this.pois = pois;
    for (const poi of this.pois) {
      if (poi.discoveredByDefault) {
        this.discoveredPois.add(poi.id);
      }
    }
  }

  getPois(): readonly WorldPoiDef[] {
    return this.pois;
  }

  reset(startTx = 89.2, startTy = 90.2, pois?: readonly WorldPoiDef[]): void {
    if (pois) this.pois = pois;
    this.revealed.fill(0);
    this.discoveredPois.clear();
    this.customPins.length = 0;
    this.nextPinCounter = 1;
    this.lastRevealTileX = -999;
    this.lastRevealTileY = -999;

    for (const poi of this.pois) {
      if (poi.discoveredByDefault) {
        this.discoveredPois.add(poi.id);
      }
    }
    this.updateExploration(startTx, startTy, 11.2);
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
    return this.pois.filter((p) => this.discoveredPois.has(p.id));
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
    for (const poi of this.pois) {
      if (this.discoveredPois.has(poi.id)) continue;
      if (Math.hypot(playerTx - poi.tx, playerTy - poi.ty) <= poi.discoverRadius) {
        this.discoveredPois.add(poi.id);
        newlyDiscovered.push(poi);
      }
    }
    return newlyDiscovered;
  }

  /**
   * Reveals Fog-of-War tiles around an arbitrary world position (used by Town Scouts & first-contact events)
   * without touching the player's cached reveal tile.
   */
  revealArea(tx: number, ty: number, revealRadius = 6.5): WorldPoiDef[] {
    const cx = Math.floor(tx);
    const cy = Math.floor(ty);
    const rCeil = Math.ceil(revealRadius);
    const r2 = revealRadius * revealRadius;
    for (let dy = -rCeil; dy <= rCeil; dy++) {
      const y = cy + dy;
      if (y < 0 || y >= this.height) continue;
      for (let dx = -rCeil; dx <= rCeil; dx++) {
        const x = cx + dx;
        if (x < 0 || x >= this.width) continue;
        if (dx * dx + dy * dy <= r2) {
          this.revealed[y * this.width + x] = 1;
        }
      }
    }

    const newlyDiscovered: WorldPoiDef[] = [];
    for (const poi of this.pois) {
      if (this.discoveredPois.has(poi.id)) continue;
      if (Math.hypot(tx - poi.tx, ty - poi.ty) <= Math.max(poi.discoverRadius, revealRadius * 0.9)) {
        this.discoveredPois.add(poi.id);
        newlyDiscovered.push(poi);
      }
    }
    return newlyDiscovered;
  }

  /**
   * Marks a specific POI discovered (e.g., when a City Military Scout contacts camp) and lifts fog around it.
   */
  revealPoi(poiId: string, revealRadius = 8.0): WorldPoiDef | null {
    const poi = this.pois.find((p) => p.id === poiId);
    if (!poi) return null;
    const wasNew = !this.discoveredPois.has(poi.id);
    this.discoveredPois.add(poi.id);
    this.revealArea(poi.tx, poi.ty, revealRadius);
    return wasNew ? poi : null;
  }

  /**
   * Picks a nearby unrevealed passable frontier tile for Town Scouts to roll back Fog of War like AoE scouts.
   */
  findNearestUnexploredTarget(
    fromTx: number,
    fromTy: number,
    isPassable?: (tx: number, ty: number) => boolean,
  ): { tx: number; ty: number } | null {
    const min = 16;
    const maxW = this.width - 16;
    const maxH = this.height - 16;
    const step = 6;

    // Slight bonus toward undiscovered cities so scouts naturally follow roads into neighboring towns
    const undiscoveredCities = this.pois.filter(
      (p) => p.category === 'city' && !this.discoveredPois.has(p.id),
    );

    let best: { tx: number; ty: number } | null = null;
    let bestScore = Infinity;

    for (let y = min; y <= maxH; y += step) {
      for (let x = min; x <= maxW; x += step) {
        if (this.revealed[y * this.width + x] === 1) continue;
        const tx = x + 0.5;
        const ty = y + 0.5;
        if (isPassable && !isPassable(tx, ty)) continue;
        const distSelf = Math.hypot(tx - fromTx, ty - fromTy);
        let cityBias = 0;
        for (const c of undiscoveredCities) {
          if (Math.hypot(tx - c.tx, ty - c.ty) <= 22) {
            cityBias = 12;
            break;
          }
        }
        const score = distSelf - cityBias;
        if (score < bestScore) {
          bestScore = score;
          best = { tx, ty };
        }
      }
    }
    return best;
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
    for (const poi of this.pois) {
      if (poi.discoveredByDefault) this.discoveredPois.add(poi.id);
    }
    for (const pin of saved.customPins) {
      this.customPins.push({ id: pin.id, tx: pin.tx, ty: pin.ty, label: pin.label });
    }
    this.nextPinCounter = Math.max(1, saved.nextPinCounter);
    this.updateExploration(fallbackPlayerTx, fallbackPlayerTy, 7.2);
  }
}
