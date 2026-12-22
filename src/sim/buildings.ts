import type { PlayerInventory } from './inventory';
import type { ItemId } from './items';
import type { BuildingsSaveState } from './saveSchema';
import type { StorageManager } from './storage';

/**
 * Pure TypeScript Building Catalog & 3-Stage Construction / Upgrade State Machine (`src/sim/`).
 * Zero PixiJS or DOM dependencies so solo play, 2-4 co-op, and dedicated friend servers share one source of truth!
 *
 * Lifecycle:
 *   1. `active`    — Usable building (e.g. enterable doorway). If a next tier exists, players can open its Upgrade UI
 *                    alongside their Inventory and deposit materials via item transfer or Quick Add.
 *   2. `supplying` — Placed building plan (or partially supplied upgrade) awaiting required materials + "Start Build".
 *   3. `building`  — Active scaffolding! Building is offline until hammered to completion (`workDone >= workRequired`).
 *                    Player Hammer `buildPower` (scales with hammer upgrades) & future Builder villagers advance `workDone`.
 */

export type BuildingDefId = 'camp_tent' | 'small_house' | 'workbench';
export type BuildingLifecycleState = 'active' | 'supplying' | 'building' | 'damaged';
/** 2 front-facing isometric doorway orientations (always clearly visible in 2:1 isometric view!) */
export type BuildingFacing = 'SE' | 'SW';

export interface ResourceRequirement {
  readonly itemId: ItemId;
  readonly count: number;
}

export interface BuildingTierDef {
  readonly tier: number;
  readonly name: string;
  readonly description: string;
  /** Exterior isometric tile footprint (used by Grid Placement & expansion checks) */
  readonly footprintTiles: { readonly w: number; readonly h: number };
  readonly exteriorPropKind: 'campTent' | 'largeTent' | 'smallHouse' | 'workbench';
  readonly interiorId?: 'camp-tent' | 'large-tent' | 'small-house';
  readonly perks: readonly string[];
  /** Materials needed to construct / upgrade INTO this tier */
  readonly upgradeCost?: readonly ResourceRequirement[];
  /** Total hammer work needed at starter Hammer buildPower = 1 (early game ~10-15 hits) */
  readonly buildWorkRequired?: number;
}

export interface BuildingDef {
  readonly id: BuildingDefId;
  readonly category: 'camp' | 'housing' | 'workstation' | 'defense';
  /** Whether this building can be placed as a new plan via the isometric Grid Placement system */
  readonly placeableOnGrid: boolean;
  readonly tiers: readonly BuildingTierDef[];
}

export const BUILDING_DEFS: Record<BuildingDefId, BuildingDef> = {
  camp_tent: {
    id: 'camp_tent',
    category: 'camp',
    placeableOnGrid: false,
    tiers: [
      {
        tier: 0,
        name: "Adventurer's Tent",
        description: 'Compact canvas expedition tent for your opening nights in the forest clearing.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'campTent',
        interiorId: 'camp-tent',
        perks: ['Cozy starter camp shelter', 'Hanging travel pack access'],
      },
      {
        tier: 1,
        name: 'Large Expedition Tent',
        description:
          'Expanded canvas pavilion with side awning, warm camp lantern, and a much roomier interior with storage.',
        footprintTiles: { w: 3, h: 2 },
        exteriorPropKind: 'largeTent',
        interiorId: 'large-tent',
        upgradeCost: [
          { itemId: 'timber_log', count: 8 },
          { itemId: 'rough_stone', count: 4 },
        ],
        buildWorkRequired: 12,
        perks: [
          'Noticeably larger camp footprint & roomy interior',
          'Built-in camp storage chest & warm lantern glow',
          'Max tent upgrade (build a Small House for permanent living)',
        ],
      },
    ],
  },
  small_house: {
    id: 'small_house',
    category: 'housing',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Small House Plan',
        description: 'Staked foundation plan awaiting timber, highland stone, and iron fittings.',
        footprintTiles: { w: 3, h: 3 },
        exteriorPropKind: 'smallHouse',
        perks: ['Ready for material delivery'],
      },
      {
        tier: 1,
        name: 'Small House',
        description:
          'A sturdy permanent highland cottage with stone foundation, plaster walls, and tiled roof.',
        footprintTiles: { w: 3, h: 3 },
        exteriorPropKind: 'smallHouse',
        interiorId: 'small-house',
        upgradeCost: [
          { itemId: 'timber_log', count: 16 },
          { itemId: 'rough_stone', count: 12 },
          { itemId: 'iron_ore', count: 4 },
        ],
        buildWorkRequired: 15,
        perks: [
          'Permanent timber & stone home for player or villagers',
          'Spacious cottage interior for furniture & storage',
          'Upgradeable into larger town & city tiers later',
        ],
      },
    ],
  },
  workbench: {
    id: 'workbench',
    category: 'workstation',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: "Craftsman's Workbench Plan",
        description: 'Staked spot for an outdoor carpenter & toolmaking bench.',
        footprintTiles: { w: 2, h: 1 },
        exteriorPropKind: 'workbench',
        perks: ['Ready for timber & stone delivery'],
      },
      {
        tier: 1,
        name: "Craftsman's Workbench",
        description:
          'Sturdy oak workstation for crafting Storage Chests, upgraded Iron Tools (2× speed), Iron Ingots, and Backpack Satchels.',
        footprintTiles: { w: 2, h: 1 },
        exteriorPropKind: 'workbench',
        upgradeCost: [
          { itemId: 'timber_log', count: 8 },
          { itemId: 'rough_stone', count: 4 },
        ],
        buildWorkRequired: 6,
        perks: [
          'Craft placeable 18-slot Wooden Storage Chests',
          'Forge Iron Hammer, Iron Axe & Reinforced Pickaxe (2× speed)',
          'Craft Leather Travel Satchels to unlock extra Backpack rows',
        ],
      },
    ],
  },
};

export interface BuildingInstance {
  readonly id: string;
  readonly defId: BuildingDefId;
  tier: number;
  state: BuildingLifecycleState;
  /** Isometric tile anchor (center for legacy camp tent; top-left integer grid tile for grid-placed plans) */
  tx: number;
  ty: number;
  facing: BuildingFacing;
  /** Materials already deposited toward the next tier */
  delivered: Partial<Record<ItemId, number>>;
  /** Hammer work accumulated once `Start Build` is pressed */
  workDone: number;
  workRequired: number;
}

export interface HammerHitOutcome {
  applied: boolean;
  workDone: number;
  workRequired: number;
  completed: boolean;
  newTierName?: string;
}

export type BuildingListener = () => void;

export class BuildingManager {
  private readonly instances = new Map<string, BuildingInstance>();
  private readonly listeners = new Set<BuildingListener>();
  private nextPlanCounter = 1;

  subscribe(listener: BuildingListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  registerBuilding(inst: BuildingInstance): void {
    this.instances.set(inst.id, inst);
    this.emit();
  }

  /** Places a new walkable building plan (`state: 'supplying'`, free to place & cancelable!) on the isometric grid */
  placePlan(defId: BuildingDefId, gridTx: number, gridTy: number, facing: BuildingFacing): BuildingInstance {
    const id = `${defId.replace('_', '-')}-${this.nextPlanCounter++}`;
    const inst: BuildingInstance = {
      id,
      defId,
      tier: 0,
      state: 'supplying',
      tx: gridTx,
      ty: gridTy,
      facing,
      delivered: {},
      workDone: 0,
      workRequired: 0,
    };
    this.instances.set(id, inst);
    this.emit();
    return inst;
  }

  /** Removes an unbuilt placed building plan (`tier === 0`), refunding any deposited materials cleanly */
  removePlan(instId: string, inventory: PlayerInventory): boolean {
    const inst = this.instances.get(instId);
    if (!inst || inst.tier > 0 || !BUILDING_DEFS[inst.defId].placeableOnGrid) return false;
    for (const [key, qty] of Object.entries(inst.delivered)) {
      if (qty && qty > 0) inventory.addItem(key as ItemId, qty);
    }
    this.instances.delete(instId);
    this.emit();
    return true;
  }

  get(id: string): BuildingInstance | undefined {
    return this.instances.get(id);
  }

  getAll(): BuildingInstance[] {
    return Array.from(this.instances.values());
  }

  getCurrentTierDef(inst: BuildingInstance): BuildingTierDef {
    const def = BUILDING_DEFS[inst.defId];
    return def.tiers[Math.min(inst.tier, def.tiers.length - 1)];
  }

  getNextTierDef(inst: BuildingInstance): BuildingTierDef | null {
    const def = BUILDING_DEFS[inst.defId];
    return def.tiers[inst.tier + 1] ?? null;
  }

  getDeliveredCount(inst: BuildingInstance, itemId: ItemId): number {
    return inst.delivered[itemId] ?? 0;
  }

  getRemainingCount(inst: BuildingInstance, itemId: ItemId): number {
    const next = this.getNextTierDef(inst);
    if (!next?.upgradeCost) return 0;
    const req = next.upgradeCost.find((r) => r.itemId === itemId);
    if (!req) return 0;
    return Math.max(0, req.count - this.getDeliveredCount(inst, itemId));
  }

  isFullySupplied(inst: BuildingInstance): boolean {
    const next = this.getNextTierDef(inst);
    if (!next?.upgradeCost || next.upgradeCost.length === 0) return false;
    return next.upgradeCost.every((r) => this.getDeliveredCount(inst, r.itemId) >= r.count);
  }

  /**
   * Deposits up to `amount` of `itemId` toward the building's next tier.
   * Respects Town Boundaries: pulls from PlayerInventory first, then Town Storage Chests when `inTown === true`!
   */
  quickDepositMaterial(
    instId: string,
    itemId: ItemId,
    inventory: PlayerInventory,
    maxAmount?: number,
    storage?: StorageManager,
    inTown = false,
  ): number {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building') return 0;
    const needed = this.getRemainingCount(inst, itemId);
    if (needed <= 0) return 0;
    const want = maxAmount !== undefined ? Math.min(needed, maxAmount) : needed;
    const removed = storage
      ? storage.consumeAvailable(itemId, want, inventory, inTown)
      : inventory.removeItem(itemId, want);
    if (removed <= 0) return 0;
    inst.delivered[itemId] = (inst.delivered[itemId] ?? 0) + removed;
    this.emit();
    return removed;
  }

  /** Moves matching items directly from a clicked PlayerInventory slot into the building's upgrade requirements */
  depositFromInventorySlot(instId: string, slotIdx: number, inventory: PlayerInventory): { itemId: ItemId; added: number } | null {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building') return null;
    const stack = inventory.slots[slotIdx];
    if (!stack) return null;
    const needed = this.getRemainingCount(inst, stack.itemId);
    if (needed <= 0) return null;
    const take = Math.min(needed, stack.count);
    const removed = inventory.removeFromSlot(slotIdx, take);
    if (removed <= 0) return null;
    inst.delivered[stack.itemId] = (inst.delivered[stack.itemId] ?? 0) + removed;
    this.emit();
    return { itemId: stack.itemId, added: removed };
  }

  /** Direct material deposit used by hauling Villagers delivering supplies from Town Storage Chests */
  depositDirect(instId: string, itemId: ItemId, count: number): number {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building' || count <= 0) return 0;
    const needed = this.getRemainingCount(inst, itemId);
    if (needed <= 0) return 0;
    const added = Math.min(needed, count);
    inst.delivered[itemId] = (inst.delivered[itemId] ?? 0) + added;
    this.emit();
    return added;
  }

  /** Starts active scaffolding construction once 100% of required resources have been delivered! */
  startBuild(instId: string): boolean {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building') return false;
    const next = this.getNextTierDef(inst);
    if (!next || !this.isFullySupplied(inst)) return false;
    inst.state = 'building';
    inst.workDone = 0;
    inst.workRequired = next.buildWorkRequired ?? 12;
    this.emit();
    return true;
  }

  /**
   * Applies a Hammer hit (player or future Builder villager) to an actively building site.
   * Scales cleanly with upgraded hammers via `buildPower`!
   */
  applyHammerHit(instId: string, buildPower: number): HammerHitOutcome {
    const inst = this.instances.get(instId);
    if (!inst || inst.state !== 'building') {
      return { applied: false, workDone: 0, workRequired: 0, completed: false };
    }
    const next = this.getNextTierDef(inst);
    if (!next) {
      return { applied: false, workDone: 0, workRequired: 0, completed: false };
    }
    inst.workDone = Math.min(inst.workRequired, inst.workDone + Math.max(1, buildPower));
    if (inst.workDone >= inst.workRequired) {
      inst.tier = next.tier;
      inst.state = 'active';
      inst.delivered = {};
      inst.workDone = 0;
      inst.workRequired = 0;
      this.emit();
      return {
        applied: true,
        workDone: next.buildWorkRequired ?? 12,
        workRequired: next.buildWorkRequired ?? 12,
        completed: true,
        newTierName: next.name,
      };
    }
    this.emit();
    return {
      applied: true,
      workDone: inst.workDone,
      workRequired: inst.workRequired,
      completed: false,
    };
  }

  /** Refunds any deposited materials back to PlayerInventory & cancels active construction (safety valve) */
  cancelAndRefund(instId: string, inventory: PlayerInventory): boolean {
    const inst = this.instances.get(instId);
    if (!inst) return false;
    let refundedAny = false;
    for (const [key, qty] of Object.entries(inst.delivered)) {
      if (qty && qty > 0) {
        inventory.addItem(key as ItemId, qty);
        refundedAny = true;
      }
    }
    inst.delivered = {};
    inst.workDone = 0;
    inst.workRequired = 0;
    if (inst.state === 'building') {
      inst.state = inst.tier > 0 || inst.defId === 'camp_tent' ? 'active' : 'supplying';
    }
    this.emit();
    return refundedAny;
  }

  clearAll(): void {
    this.instances.clear();
    this.nextPlanCounter = 1;
    this.emit();
  }

  serialize(): BuildingsSaveState {
    return {
      instances: Array.from(this.instances.values()).map((inst) => ({
        ...inst,
        delivered: { ...inst.delivered },
      })),
      nextPlanCounter: this.nextPlanCounter,
    };
  }

  deserialize(state: BuildingsSaveState): void {
    this.instances.clear();
    for (const inst of state.instances) {
      this.instances.set(inst.id, {
        ...inst,
        delivered: { ...inst.delivered },
      });
    }
    this.nextPlanCounter = Math.max(1, state.nextPlanCounter);
    this.emit();
  }
}
