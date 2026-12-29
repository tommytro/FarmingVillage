import type { Season } from '../engine/palette';
import type { BuildingManager } from './buildings';
import type { GeneratedWorldBlueprint, LostRecipeId, RecipeShrineSpec } from './worldgen/types';

/**
 * Pure TypeScript Exploration, Recipe Shrines, Waystone Fast Travel & Beekeeping Manager (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 */

export interface BeehiveState {
  honeyCount: number;
  timerSec: number;
}

export interface ExplorationSaveState {
  discoveredShrineIds: string[];
  unlockedRecipeIds: string[];
  attunedWaystoneIds: string[];
  beehiveStates: Record<string, BeehiveState>;
}

export interface AttunedWaystoneEntry {
  readonly id: string;
  readonly name: string;
  readonly tx: number;
  readonly ty: number;
  readonly isBuilt: boolean;
}

export const BEEHIVE_MAX_HONEY = 3;
export const BEEHIVE_BASE_INTERVAL_SEC = 58;
export const BEEHIVE_POLLINATION_RADIUS = 6.5;

export class ExplorationManager {
  readonly discoveredShrineIds = new Set<string>();
  readonly unlockedRecipeIds = new Set<LostRecipeId>();
  readonly attunedWaystoneIds = new Set<string>();
  private readonly beehiveStates = new Map<string, BeehiveState>();
  private readonly listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  reset(): void {
    this.discoveredShrineIds.clear();
    this.unlockedRecipeIds.clear();
    this.attunedWaystoneIds.clear();
    this.beehiveStates.clear();
    this.emit();
  }

  discoverShrine(shrine: RecipeShrineSpec): { newlyDiscovered: boolean; recipeId: LostRecipeId } {
    if (this.discoveredShrineIds.has(shrine.id)) {
      return { newlyDiscovered: false, recipeId: shrine.recipeId };
    }
    this.discoveredShrineIds.add(shrine.id);
    this.unlockedRecipeIds.add(shrine.recipeId);
    this.emit();
    return { newlyDiscovered: true, recipeId: shrine.recipeId };
  }

  isShrineDiscovered(shrineId: string): boolean {
    return this.discoveredShrineIds.has(shrineId);
  }

  isRecipeUnlocked(recipeId?: string): boolean {
    if (!recipeId) return true;
    return this.unlockedRecipeIds.has(recipeId as LostRecipeId);
  }

  attuneWaystone(id: string): boolean {
    if (this.attunedWaystoneIds.has(id)) return false;
    this.attunedWaystoneIds.add(id);
    this.emit();
    return true;
  }

  isWaystoneAttuned(id: string): boolean {
    return this.attunedWaystoneIds.has(id);
  }

  /** Returns all attuned wild waystones plus all completed player-built Village Waystones */
  getAttunedWaystones(bp: GeneratedWorldBlueprint, buildings: BuildingManager): AttunedWaystoneEntry[] {
    const out: AttunedWaystoneEntry[] = [];
    for (const ws of bp.wildWaystones) {
      if (this.attunedWaystoneIds.has(ws.id)) {
        out.push({ id: ws.id, name: ws.name, tx: ws.tx, ty: ws.ty, isBuilt: false });
      }
    }
    for (const inst of buildings.getAll()) {
      if (inst.defId === 'waystone' && inst.state === 'active') {
        out.push({
          id: inst.id,
          name: 'Village Waystone',
          tx: inst.tx,
          ty: inst.ty,
          isBuilt: true,
        });
      }
    }
    return out;
  }

  getBeehiveState(buildingId: string): BeehiveState {
    let st = this.beehiveStates.get(buildingId);
    if (!st) {
      st = { honeyCount: 0, timerSec: 0 };
      this.beehiveStates.set(buildingId, st);
    }
    return st;
  }

  collectBeehiveHoney(buildingId: string): number {
    const st = this.getBeehiveState(buildingId);
    const amount = st.honeyCount;
    if (amount <= 0) return 0;
    st.honeyCount = 0;
    this.emit();
    return amount;
  }

  /** Growth/regrowth boost multiplier (`1.0`..`1.4`) from active beehives within pollination radius */
  getBeehivePollinationMult(tx: number, ty: number, buildings: BuildingManager): number {
    let nearby = 0;
    for (const inst of buildings.getAll()) {
      if (inst.defId !== 'beehive' || inst.state !== 'active') continue;
      if (Math.hypot(inst.tx - tx, inst.ty - ty) <= BEEHIVE_POLLINATION_RADIUS) {
        nearby++;
        if (nearby >= 2) break;
      }
    }
    return 1.0 + nearby * 0.2;
  }

  updateBeehives(
    dt: number,
    season: Season,
    buildings: BuildingManager,
    nearCropCountAt: (tx: number, ty: number, radius: number) => number,
    nearOrchardCountAt: (tx: number, ty: number, radius: number) => number,
  ): void {
    if (season === 'winter') return; // Bees hibernate cleanly through Winter!
    let changed = false;
    for (const inst of buildings.getAll()) {
      if (inst.defId !== 'beehive' || inst.state !== 'active') continue;
      const st = this.getBeehiveState(inst.id);
      if (st.honeyCount >= BEEHIVE_MAX_HONEY) continue;
      const floraBonus =
        Math.min(0.6, nearCropCountAt(inst.tx, inst.ty, BEEHIVE_POLLINATION_RADIUS) * 0.08) +
        Math.min(0.4, nearOrchardCountAt(inst.tx, inst.ty, BEEHIVE_POLLINATION_RADIUS) * 0.2);
      const seasonMult = season === 'spring' ? 1.25 : season === 'summer' ? 1.15 : 0.9;
      st.timerSec += dt * (1 + floraBonus) * seasonMult;
      if (st.timerSec >= BEEHIVE_BASE_INTERVAL_SEC) {
        st.timerSec -= BEEHIVE_BASE_INTERVAL_SEC;
        st.honeyCount = Math.min(BEEHIVE_MAX_HONEY, st.honeyCount + 1);
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  serialize(): ExplorationSaveState {
    const beehiveStates: Record<string, BeehiveState> = {};
    for (const [id, st] of this.beehiveStates.entries()) {
      beehiveStates[id] = { honeyCount: st.honeyCount, timerSec: st.timerSec };
    }
    return {
      discoveredShrineIds: Array.from(this.discoveredShrineIds),
      unlockedRecipeIds: Array.from(this.unlockedRecipeIds),
      attunedWaystoneIds: Array.from(this.attunedWaystoneIds),
      beehiveStates,
    };
  }

  deserialize(data?: ExplorationSaveState): void {
    this.discoveredShrineIds.clear();
    this.unlockedRecipeIds.clear();
    this.attunedWaystoneIds.clear();
    this.beehiveStates.clear();
    if (!data) {
      this.emit();
      return;
    }
    for (const id of data.discoveredShrineIds ?? []) this.discoveredShrineIds.add(id);
    for (const id of data.unlockedRecipeIds ?? []) this.unlockedRecipeIds.add(id as LostRecipeId);
    for (const id of data.attunedWaystoneIds ?? []) this.attunedWaystoneIds.add(id);
    if (data.beehiveStates) {
      for (const [id, st] of Object.entries(data.beehiveStates)) {
        if (st && typeof st.honeyCount === 'number' && typeof st.timerSec === 'number') {
          this.beehiveStates.set(id, {
            honeyCount: Math.max(0, Math.min(BEEHIVE_MAX_HONEY, Math.floor(st.honeyCount))),
            timerSec: Math.max(0, st.timerSec),
          });
        }
      }
    }
    this.emit();
  }
}
