import type { Season } from '../engine/palette';
import type { ItemId } from './items';
import type { FarmPlotSaveState, FarmingSaveState, SaveWeatherKind } from './saveSchema';

/**
 * Pure TypeScript Farming & Crop Growth Simulation (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Confirmed Design Rules:
 * - Freeform Garden Hoe tilling on unobstructed grass/moss tiles (empty tilled tiles reversible).
 * - Watering Can (12 charges, refillable at Forest Pond) wets soil for ~2.2x faster growth;
 *   Rain weather automatically waters every farm plot across the map!
 * - 3 starter Highland crops (Turnip, Golden Wheat, Wild Carrot) across 4 visual stages
 *   (0 = seeded, 1 = young sprout, 2 = growing, 3 = mature & harvestable with E).
 * - Harvesting ripe crops returns produce + 1–2 replacement seeds (self-sustaining farm!).
 * - Winter Dormancy: crops safely pause growth in Winter rather than withering.
 */

export type CropId = 'turnip' | 'wheat' | 'carrot' | 'melon' | 'pumpkin' | 'frostroot';
export type CropGrowthStage = 0 | 1 | 2 | 3;

export const WATERING_CAN_MAX_CHARGES = 12;
export const SOIL_WET_DURATION_SEC = 95;

export interface CropDef {
  readonly id: CropId;
  readonly name: string;
  readonly seedItemId: ItemId;
  readonly harvestItemId: ItemId;
  readonly harvestCount: number;
  readonly seedReturnMin: number;
  readonly seedReturnMax: number;
  /** Seconds from planting to maturity when DRY */
  readonly dryGrowSeconds: number;
  /** Growth multiplier while soil is watered (e.g. 2.25x -> Turnip ~27s watered!) */
  readonly wateredSpeedMult: number;
  /** Season where this crop gets a vigorous growth bonus */
  readonly preferredSeason?: Season;
  readonly preferredSeasonMult?: number;
  /** True for cold-adapted crops (Winter Frostroot) that grow straight through Winter */
  readonly winterHardy?: boolean;
}

export const CROP_DEFS: Record<CropId, CropDef> = {
  turnip: {
    id: 'turnip',
    name: 'Highland Turnip',
    seedItemId: 'turnip_seed',
    harvestItemId: 'turnip',
    harvestCount: 2,
    seedReturnMin: 1,
    seedReturnMax: 2,
    dryGrowSeconds: 62,
    wateredSpeedMult: 2.25,
    preferredSeason: 'spring',
    preferredSeasonMult: 1.25,
  },
  carrot: {
    id: 'carrot',
    name: 'Wild Carrot',
    seedItemId: 'carrot_seed',
    harvestItemId: 'carrot',
    harvestCount: 2,
    seedReturnMin: 1,
    seedReturnMax: 2,
    dryGrowSeconds: 74,
    wateredSpeedMult: 2.2,
    preferredSeason: 'autumn',
    preferredSeasonMult: 1.25,
  },
  wheat: {
    id: 'wheat',
    name: 'Golden Wheat',
    seedItemId: 'wheat_seed',
    harvestItemId: 'wheat',
    harvestCount: 2,
    seedReturnMin: 1,
    seedReturnMax: 2,
    dryGrowSeconds: 86,
    wateredSpeedMult: 2.2,
    preferredSeason: 'summer',
    preferredSeasonMult: 1.25,
  },
  melon: {
    id: 'melon',
    name: 'Highland Sun Melon',
    seedItemId: 'melon_seed',
    harvestItemId: 'sun_melon',
    harvestCount: 2,
    seedReturnMin: 1,
    seedReturnMax: 2,
    dryGrowSeconds: 82,
    wateredSpeedMult: 2.3,
    preferredSeason: 'summer',
    preferredSeasonMult: 1.45,
  },
  pumpkin: {
    id: 'pumpkin',
    name: 'Autumn Pumpkin',
    seedItemId: 'pumpkin_seed',
    harvestItemId: 'autumn_pumpkin',
    harvestCount: 2,
    seedReturnMin: 1,
    seedReturnMax: 2,
    dryGrowSeconds: 92,
    wateredSpeedMult: 2.25,
    preferredSeason: 'autumn',
    preferredSeasonMult: 1.5,
  },
  frostroot: {
    id: 'frostroot',
    name: 'Winter Frostroot',
    seedItemId: 'frostroot_seed',
    harvestItemId: 'winter_frostroot',
    harvestCount: 2,
    seedReturnMin: 1,
    seedReturnMax: 2,
    dryGrowSeconds: 76,
    wateredSpeedMult: 2.15,
    preferredSeason: 'winter',
    preferredSeasonMult: 1.4,
    winterHardy: true,
  },
};

export const SEED_TO_CROP: Partial<Record<ItemId, CropId>> = {
  turnip_seed: 'turnip',
  wheat_seed: 'wheat',
  carrot_seed: 'carrot',
  melon_seed: 'melon',
  pumpkin_seed: 'pumpkin',
  frostroot_seed: 'frostroot',
};

export interface FarmPlotState {
  readonly tileTx: number;
  readonly tileTy: number;
  wateredTimer: number;
  cropId: CropId | null;
  /** 0.0 -> 1.0 (stage 0: <0.33, stage 1: <0.66, stage 2: <1.0, stage 3: >=1.0 mature!) */
  growthProgress: number;
}

export function getCropStage(plot: FarmPlotState): CropGrowthStage {
  if (!plot.cropId) return 0;
  if (plot.growthProgress >= 1.0) return 3;
  if (plot.growthProgress >= 0.66) return 2;
  if (plot.growthProgress >= 0.33) return 1;
  return 0;
}

export function isCropSeedItem(itemId: ItemId): boolean {
  return itemId in SEED_TO_CROP;
}

export type FarmListener = () => void;

export class FarmManager {
  private readonly plots = new Map<string, FarmPlotState>();
  private readonly listeners = new Set<FarmListener>();
  waterCharges = WATERING_CAN_MAX_CHARGES;

  private key(tx: number, ty: number): string {
    return `${tx},${ty}`;
  }

  subscribe(listener: FarmListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  getPlot(tx: number, ty: number): FarmPlotState | undefined {
    return this.plots.get(this.key(tx, ty));
  }

  hasPlot(tx: number, ty: number): boolean {
    return this.plots.has(this.key(tx, ty));
  }

  getAllPlots(): FarmPlotState[] {
    return Array.from(this.plots.values());
  }

  tillTile(tx: number, ty: number, isRaining = false): FarmPlotState | null {
    const k = this.key(tx, ty);
    if (this.plots.has(k)) return null;
    const plot: FarmPlotState = {
      tileTx: tx,
      tileTy: ty,
      wateredTimer: isRaining ? SOIL_WET_DURATION_SEC : 0,
      cropId: null,
      growthProgress: 0,
    };
    this.plots.set(k, plot);
    this.emit();
    return plot;
  }

  /** Reverts an empty tilled plot back to open meadow (or clears a crop if `force = true`) */
  untillTile(tx: number, ty: number, force = false): boolean {
    const k = this.key(tx, ty);
    const plot = this.plots.get(k);
    if (!plot) return false;
    if (plot.cropId && !force) return false;
    this.plots.delete(k);
    this.emit();
    return true;
  }

  waterTile(tx: number, ty: number): { watered: boolean; outOfWater: boolean; alreadyWet: boolean } {
    const plot = this.plots.get(this.key(tx, ty));
    if (!plot) return { watered: false, outOfWater: false, alreadyWet: false };
    if (this.waterCharges <= 0) {
      return { watered: false, outOfWater: true, alreadyWet: plot.wateredTimer > 0 };
    }
    const alreadyWet = plot.wateredTimer > SOIL_WET_DURATION_SEC * 0.8;
    plot.wateredTimer = SOIL_WET_DURATION_SEC;
    this.waterCharges = Math.max(0, this.waterCharges - 1);
    this.emit();
    return { watered: true, outOfWater: false, alreadyWet };
  }

  /** Waters a tilled plot on behalf of a Farmer villager without consuming player Watering Can charges */
  waterTileByVillager(tx: number, ty: number): boolean {
    const plot = this.plots.get(this.key(tx, ty));
    if (!plot) return false;
    plot.wateredTimer = SOIL_WET_DURATION_SEC;
    this.emit();
    return true;
  }

  refillWateringCan(): boolean {
    if (this.waterCharges >= WATERING_CAN_MAX_CHARGES) return false;
    this.waterCharges = WATERING_CAN_MAX_CHARGES;
    this.emit();
    return true;
  }

  plantSeed(tx: number, ty: number, seedItemId: ItemId): { planted: boolean; cropDef?: CropDef } {
    const cropId = SEED_TO_CROP[seedItemId];
    if (!cropId) return { planted: false };
    const plot = this.plots.get(this.key(tx, ty));
    if (!plot || plot.cropId !== null) return { planted: false };
    plot.cropId = cropId;
    plot.growthProgress = 0;
    this.emit();
    return { planted: true, cropDef: CROP_DEFS[cropId] };
  }

  harvestPlot(
    tx: number,
    ty: number,
    bonusProduce = 0,
  ): { harvested: boolean; cropDef?: CropDef; drops: Array<{ itemId: ItemId; count: number }> } {
    const plot = this.plots.get(this.key(tx, ty));
    if (!plot || !plot.cropId || plot.growthProgress < 1.0) {
      return { harvested: false, drops: [] };
    }
    const def = CROP_DEFS[plot.cropId];
    const seedExtra = (Math.abs(tx * 7 + ty * 13) % 2 === 0) ? 1 : 0;
    const seedCount = Math.min(def.seedReturnMax, def.seedReturnMin + seedExtra);
    const drops: Array<{ itemId: ItemId; count: number }> = [
      { itemId: def.harvestItemId, count: def.harvestCount + Math.max(0, bonusProduce) },
      { itemId: def.seedItemId, count: seedCount },
    ];
    plot.cropId = null;
    plot.growthProgress = 0;
    this.emit();
    return { harvested: true, cropDef: def, drops };
  }

  /**
   * Advances crop growth and soil moisture timers.
   * Accepts optional per-plot growth multiplier callback (used for nearby Beehive pollination).
   * Returns `true` if any plot's wet/dry state or visual growth stage changed this tick.
   */
  update(
    dt: number,
    season: Season,
    weather: SaveWeatherKind,
    growthSpeedMult = 1.0,
    getPlotGrowthMult?: (tx: number, ty: number) => number,
  ): boolean {
    let visualChanged = false;
    const isRaining = weather === 'rain';
    const isWinter = season === 'winter';
    const clampedMult = Math.max(0.5, growthSpeedMult);

    for (const plot of this.plots.values()) {
      const plotGrowthMult = getPlotGrowthMult ? getPlotGrowthMult(plot.tileTx, plot.tileTy) : 1.0;
      const wasWet = plot.wateredTimer > 0;
      if (isRaining) {
        plot.wateredTimer = Math.max(plot.wateredTimer, SOIL_WET_DURATION_SEC);
      } else if (plot.wateredTimer > 0) {
        plot.wateredTimer = Math.max(0, plot.wateredTimer - dt);
      }
      const isWetNow = plot.wateredTimer > 0;
      if (wasWet !== isWetNow) visualChanged = true;

      // Winter Dormancy: standard crops safely pause growth in Winter; Frostroot thrives in snow!
      if (plot.cropId && plot.growthProgress < 1.0) {
        const def = CROP_DEFS[plot.cropId];
        if (isWinter && !def.winterHardy) continue;
        const prevStage = getCropStage(plot);
        const seasonMult = def.preferredSeason === season ? (def.preferredSeasonMult ?? 1.25) : 1.0;
        const speedMult = (isWetNow ? def.wateredSpeedMult : 1.0) * clampedMult * seasonMult * Math.max(0.5, plotGrowthMult);
        plot.growthProgress = Math.min(1.0, plot.growthProgress + (dt * speedMult) / def.dryGrowSeconds);
        if (getCropStage(plot) !== prevStage) {
          visualChanged = true;
        }
      }
    }

    if (visualChanged) this.emit();
    return visualChanged;
  }

  clearAll(): void {
    this.plots.clear();
    this.waterCharges = WATERING_CAN_MAX_CHARGES;
    this.emit();
  }

  serialize(): FarmingSaveState {
    const plots: FarmPlotSaveState[] = Array.from(this.plots.values()).map((p) => ({
      tileTx: p.tileTx,
      tileTy: p.tileTy,
      wateredTimer: p.wateredTimer,
      cropId: p.cropId,
      growthProgress: p.growthProgress,
    }));
    return {
      plots,
      waterCharges: this.waterCharges,
    };
  }

  deserialize(state?: FarmingSaveState): void {
    this.plots.clear();
    if (!state) {
      this.waterCharges = WATERING_CAN_MAX_CHARGES;
      this.emit();
      return;
    }
    this.waterCharges = Math.max(0, Math.min(WATERING_CAN_MAX_CHARGES, Math.floor(state.waterCharges)));
    for (const p of state.plots) {
      const validCrop = p.cropId && p.cropId in CROP_DEFS ? (p.cropId as CropId) : null;
      this.plots.set(this.key(p.tileTx, p.tileTy), {
        tileTx: Math.floor(p.tileTx),
        tileTy: Math.floor(p.tileTy),
        wateredTimer: Math.max(0, p.wateredTimer),
        cropId: validCrop,
        growthProgress: validCrop ? Math.max(0, Math.min(1, p.growthProgress)) : 0,
      });
    }
    this.emit();
  }
}
