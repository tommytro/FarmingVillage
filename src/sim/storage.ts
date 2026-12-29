import { getMarketChestId, getActiveMarketBuildings, isMarketChestId, type BuildingManager } from './buildings';
import { QUICKBAR_SIZE, type ItemStack, type PlayerInventory } from './inventory';
import { getItemDef, type ItemId } from './items';
import type { StorageChestSaveState, StorageSaveState } from './saveSchema';

/**
 * Pure TypeScript Independent Storage Chests & Town-Boundary Resource Pulling (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Confirmed Design Rules:
 * - Each chest is an independent 18-slot (3×6) container (placeable Wooden Chests + built-in Tent/House chests).
 * - Supports Click-to-Move/Swap, Shift+Click Quick Transfer, and one-click "Deposit Matching".
 * - Town-Boundary Rule: While inside Town Boundaries (village clearing & town interiors), Crafting & Building Supply
 *   can inspect and pull resources from both the player's Pack and Town Storage Chests (Pack first, then Chests).
 *   Outside Town Boundaries, only items carried in the player's personal Pack are available!
 */

export const CHEST_COLS = 6;
export const CHEST_ROWS = 3;
export const CHEST_SLOTS = CHEST_COLS * CHEST_ROWS; // 18 slots

/** Center and dynamic radius of the village boundary (updates on Large/Huge maps & Settlement Tiers!) */
export let TOWN_CENTER_TX = 90;
export let TOWN_CENTER_TY = 90;
export const TOWN_BOUNDARY_RADIUS_TILES = 15.0;

let activeTownBoundaryRadius = TOWN_BOUNDARY_RADIUS_TILES;

export function setTownCenter(tx: number, ty: number): void {
  TOWN_CENTER_TX = Math.round(tx);
  TOWN_CENTER_TY = Math.round(ty);
}

export function getTownCenterTx(): number {
  return TOWN_CENTER_TX;
}

export function getTownCenterTy(): number {
  return TOWN_CENTER_TY;
}

export function getTownBoundaryRadius(): number {
  return activeTownBoundaryRadius;
}

export function setTownBoundaryRadius(radius: number): void {
  activeTownBoundaryRadius = Math.max(TOWN_BOUNDARY_RADIUS_TILES, Math.min(48, radius));
}

/** Fixed IDs & tile coordinates of the 4 Bandit Stronghold & Camp Treasure Chests around the 180x180 Valley */
export const BANDIT_CHEST_ID = 'bandit-fortress-chest';
export const BANDIT_CHEST_TX = 96.0;
export const BANDIT_CHEST_TY = 35.2;

export const BANDIT_WEST_CHEST_ID = 'bandit-west-chest';
export const BANDIT_SOUTH_CHEST_ID = 'bandit-south-chest';
export const BANDIT_EAST_CHEST_ID = 'bandit-east-chest';

export const BANDIT_LOOT_CHEST_IDS = new Set<string>([
  BANDIT_CHEST_ID,
  BANDIT_WEST_CHEST_ID,
  BANDIT_SOUTH_CHEST_ID,
  BANDIT_EAST_CHEST_ID,
]);

export function isBanditLootChestId(id: string): boolean {
  return BANDIT_LOOT_CHEST_IDS.has(id) || id.startsWith('bandit-');
}

export function isInsideTownBoundary(tx: number, ty: number, scene: 'overworld' | 'interior' | 'cave'): boolean {
  if (scene === 'interior') return true;
  if (scene === 'cave') return false;
  return Math.hypot(tx - TOWN_CENTER_TX, ty - TOWN_CENTER_TY) <= activeTownBoundaryRadius;
}

export interface StorageChest {
  readonly id: string;
  label: string;
  readonly scene: 'overworld' | 'interior' | 'cave';
  /** Overworld tile center (for placed chests) or building anchor (for interior chests) */
  readonly tx: number;
  readonly ty: number;
  readonly slots: Array<ItemStack | null>;
}

export type StorageListener = () => void;

export class StorageManager {
  private readonly chests = new Map<string, StorageChest>();
  private readonly listeners = new Set<StorageListener>();
  private nextChestCounter = 1;

  subscribe(listener: StorageListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  /** Ensures a built-in interior chest (e.g. Large Expedition Tent or Small House) exists cleanly */
  ensureBuiltInChest(id: string, label: string, tx = TOWN_CENTER_TX, ty = TOWN_CENTER_TY): StorageChest {
    const existing = this.chests.get(id);
    if (existing) return existing;
    const chest: StorageChest = {
      id,
      label,
      scene: 'interior',
      tx,
      ty,
      slots: new Array(CHEST_SLOTS).fill(null),
    };
    this.chests.set(id, chest);
    this.emit();
    return chest;
  }

  /** Places a brand-new overworld Wooden Storage Chest at `(tileTx + 0.5, tileTy + 0.5)` */
  placeOverworldChest(tileTx: number, tileTy: number): StorageChest {
    const id = `chest-${this.nextChestCounter++}`;
    const chest: StorageChest = {
      id,
      label: `Wooden Chest #${this.nextChestCounter - 1}`,
      scene: 'overworld',
      tx: tileTx + 0.5,
      ty: tileTy + 0.5,
      slots: new Array(CHEST_SLOTS).fill(null),
    };
    this.chests.set(id, chest);
    this.emit();
    return chest;
  }

  getChest(id: string): StorageChest | undefined {
    return this.chests.get(id);
  }

  getAllChests(): StorageChest[] {
    return Array.from(this.chests.values());
  }

  getOverworldChests(): StorageChest[] {
    return Array.from(this.chests.values()).filter((c) => c.scene === 'overworld');
  }

  /** Returns true if a chest has zero items stored inside (safe to pick up cleanly) */
  isChestEmpty(id: string): boolean {
    const chest = this.chests.get(id);
    if (!chest) return true;
    return chest.slots.every((s) => s === null);
  }

  removeOverworldChest(id: string): boolean {
    if (isBanditLootChestId(id)) return false;
    const chest = this.chests.get(id);
    if (!chest || chest.scene !== 'overworld') return false;
    this.chests.delete(id);
    this.emit();
    return true;
  }

  /** Adds `count` of `itemId` into a chest (merging partial stacks first). Returns leftover unstored count. */
  addItemToChest(chestId: string, itemId: ItemId, count: number): number {
    const chest = this.chests.get(chestId);
    if (!chest || count <= 0) return count;
    const def = getItemDef(itemId);
    let remaining = count;

    if (def.maxStack > 1) {
      for (let i = 0; i < chest.slots.length && remaining > 0; i++) {
        const s = chest.slots[i];
        if (s && s.itemId === itemId && s.count < def.maxStack) {
          const add = Math.min(remaining, def.maxStack - s.count);
          s.count += add;
          remaining -= add;
        }
      }
    }
    for (let i = 0; i < chest.slots.length && remaining > 0; i++) {
      if (chest.slots[i] === null) {
        const add = Math.min(remaining, def.maxStack);
        chest.slots[i] = { itemId, count: add };
        remaining -= add;
      }
    }

    if (remaining !== count) this.emit();
    return remaining;
  }

  /** Ensures a cave interior treasure chest exists cleanly (never auto-pulled as a town chest!) */
  ensureCaveChest(
    id: string,
    label: string,
    tx: number,
    ty: number,
    items: ReadonlyArray<readonly [ItemId, number]>,
  ): StorageChest {
    const existing = this.chests.get(id);
    if (existing) return existing;
    const chest: StorageChest = {
      id,
      label,
      scene: 'cave',
      tx,
      ty,
      slots: new Array(CHEST_SLOTS).fill(null),
    };
    this.chests.set(id, chest);
    for (const [itemId, count] of items) {
      this.addItemToChest(id, itemId, count);
    }
    this.emit();
    return chest;
  }

  /** Seeds all Bandit Fortress & Camp Treasure Chests from the current seeded world blueprint! */
  seedBanditLootChests(
    specs?: ReadonlyArray<{
      readonly id: string;
      readonly label: string;
      readonly tx: number;
      readonly ty: number;
      readonly items: ReadonlyArray<readonly [ItemId, number]>;
    }>,
  ): void {
    const ensureLoot = (
      id: string,
      label: string,
      tx: number,
      ty: number,
      items: ReadonlyArray<readonly [ItemId, number]>,
    ) => {
      if (this.chests.has(id)) return;
      const chest: StorageChest = {
        id,
        label,
        scene: 'overworld',
        tx,
        ty,
        slots: new Array(CHEST_SLOTS).fill(null),
      };
      this.chests.set(id, chest);
      for (const [itemId, count] of items) {
        this.addItemToChest(id, itemId, count);
      }
    };

    if (specs && specs.length > 0) {
      for (const spec of specs) {
        ensureLoot(spec.id, spec.label, spec.tx, spec.ty, spec.items);
      }
      this.emit();
      return;
    }

    // Fallback default positions if invoked without a blueprint
    ensureLoot(BANDIT_CHEST_ID, "Bandit King's Treasure Chest", BANDIT_CHEST_TX, BANDIT_CHEST_TY, [
      ['steel_sword', 1],
      ['iron_ingot', 6],
      ['iron_ore', 10],
      ['timber_log', 18],
      ['rough_stone', 14],
      ['roasted_meat', 4],
    ]);
    ensureLoot(BANDIT_WEST_CHEST_ID, 'Western Raider Loot Chest', 53.4, 80.4, [
      ['timber_log', 28],
      ['rough_stone', 12],
      ['wild_hide', 8],
      ['turnip_seed', 6],
      ['root_stew', 3],
    ]);
    ensureLoot(BANDIT_SOUTH_CHEST_ID, 'Southern Toll Loot Chest', 81.2, 127.0, [
      ['iron_ore', 16],
      ['rough_stone', 10],
      ['iron_ingot', 4],
      ['carrot_seed', 6],
      ['berry_tart', 4],
    ]);
    ensureLoot(BANDIT_EAST_CHEST_ID, 'Eastern Quarry Loot Chest', 133.2, 86.6, [
      ['steel_pickaxe', 1],
      ['iron_ore', 20],
      ['iron_ingot', 8],
      ['rough_stone', 18],
      ['roasted_meat', 4],
    ]);

    this.emit();
  }

  /** Returns only chests belonging to the player's Town (excludes Bandit loot chests & dedicated Market Chests!) */
  getTownChests(): StorageChest[] {
    return Array.from(this.chests.values()).filter(
      (c) =>
        !isBanditLootChestId(c.id) &&
        !isMarketChestId(c.id) &&
        isInsideTownBoundary(c.tx, c.ty, c.scene),
    );
  }

  /** Returns all dedicated built-in Market Depot Chests for completed, standing `market_chest` buildings */
  getMarketChests(buildings: BuildingManager): StorageChest[] {
    const out: StorageChest[] = [];
    for (const b of getActiveMarketBuildings(buildings)) {
      const id = getMarketChestId(b.id);
      const chest = this.ensureBuiltInChest(id, `Market Depot Chest #${out.length + 1}`, b.tx + 1.0, b.ty + 1.0);
      out.push(chest);
    }
    return out;
  }

  /** Aggregates exact real item counts currently stored inside built Market Depot Chests */
  getMarketStockCounts(buildings: BuildingManager): Partial<Record<ItemId, number>> {
    const counts: Partial<Record<ItemId, number>> = {};
    for (const chest of this.getMarketChests(buildings)) {
      for (const s of chest.slots) {
        if (!s || s.count <= 0) continue;
        counts[s.itemId] = (counts[s.itemId] ?? 0) + s.count;
      }
    }
    return counts;
  }

  /** Counts `itemId` across regular Town Storage Chests (excluding Market Chests & Bandit loot chests) */
  getTownChestItemCount(itemId: ItemId): number {
    let total = 0;
    for (const chest of this.getTownChests()) {
      for (const s of chest.slots) {
        if (s && s.itemId === itemId) total += s.count;
      }
    }
    return total;
  }

  /** Withdraws up to `count` of `itemId` from built Market Chests. Returns actual amount removed. */
  takeFromMarketChests(buildings: BuildingManager, itemId: ItemId, count: number): number {
    let remaining = Math.max(0, Math.floor(count));
    if (remaining <= 0) return 0;
    for (const chest of this.getMarketChests(buildings)) {
      if (remaining <= 0) break;
      const taken = this.removeItemFromChest(chest.id, itemId, remaining);
      remaining -= taken;
    }
    return Math.max(0, Math.floor(count)) - remaining;
  }

  /** Deposits items across built Market Chests; returns leftover count that did not fit. */
  addItemToMarketChests(buildings: BuildingManager, itemId: ItemId, count: number): number {
    let remaining = Math.max(0, Math.floor(count));
    for (const chest of this.getMarketChests(buildings)) {
      if (remaining <= 0) break;
      remaining = this.addItemToChest(chest.id, itemId, remaining);
    }
    return remaining;
  }

  /** Finds the first Town Storage Chest containing at least 1 of `itemId` (for hauling Villagers) */
  findChestWithItem(itemId: ItemId): StorageChest | undefined {
    for (const chest of this.getTownChests()) {
      for (const s of chest.slots) {
        if (s && s.itemId === itemId && s.count > 0) return chest;
      }
    }
    return undefined;
  }

  /** Removes up to `count` of `itemId` from a specific Storage Chest, returning actual amount removed */
  removeItemFromChest(chestId: string, itemId: ItemId, count: number): number {
    const chest = this.chests.get(chestId);
    if (!chest || count <= 0) return 0;
    let remaining = count;
    for (let i = 0; i < chest.slots.length && remaining > 0; i++) {
      const s = chest.slots[i];
      if (!s || s.itemId !== itemId) continue;
      const take = Math.min(remaining, s.count);
      s.count -= take;
      remaining -= take;
      if (s.count <= 0) chest.slots[i] = null;
    }
    const taken = count - remaining;
    if (taken > 0) this.emit();
    return taken;
  }

  /** Deposits items across any available Town Storage Chests (overworld chests first); returns leftover count */
  addItemToTownChests(itemId: ItemId, count: number): number {
    let remaining = count;
    const townChests = this.getTownChests();
    const ordered = [
      ...townChests.filter((c) => c.scene === 'overworld'),
      ...townChests.filter((c) => c.scene !== 'overworld'),
    ];
    for (const chest of ordered) {
      if (remaining <= 0) break;
      remaining = this.addItemToChest(chest.id, itemId, remaining);
    }
    return remaining;
  }

  /** Swaps or merges two slots within the SAME chest */
  swapOrMergeChestSlots(chestId: string, fromIdx: number, toIdx: number): void {
    if (fromIdx === toIdx) return;
    const chest = this.chests.get(chestId);
    if (!chest || fromIdx < 0 || toIdx < 0 || fromIdx >= CHEST_SLOTS || toIdx >= CHEST_SLOTS) return;
    const from = chest.slots[fromIdx];
    const to = chest.slots[toIdx];
    if (!from && !to) return;

    if (from && to && from.itemId === to.itemId) {
      const max = getItemDef(from.itemId).maxStack;
      if (to.count < max) {
        const move = Math.min(from.count, max - to.count);
        to.count += move;
        from.count -= move;
        if (from.count <= 0) chest.slots[fromIdx] = null;
        this.emit();
        return;
      }
    }
    chest.slots[fromIdx] = to;
    chest.slots[toIdx] = from;
    this.emit();
  }

  /** Swaps or merges a slot between PlayerInventory and a StorageChest cleanly */
  swapOrMergeBetween(
    chestId: string,
    chestIdx: number,
    invIdx: number,
    inventory: PlayerInventory,
    sourceIsChest: boolean,
  ): void {
    const chest = this.chests.get(chestId);
    if (!chest || chestIdx < 0 || chestIdx >= CHEST_SLOTS || !inventory.isSlotUnlocked(invIdx)) return;

    const cStack = chest.slots[chestIdx];
    const iStack = inventory.slots[invIdx];
    if (!cStack && !iStack) return;

    if (cStack && iStack && cStack.itemId === iStack.itemId) {
      const max = getItemDef(cStack.itemId).maxStack;
      const src = sourceIsChest ? cStack : iStack;
      const dst = sourceIsChest ? iStack : cStack;
      if (dst.count < max) {
        const move = Math.min(src.count, max - dst.count);
        dst.count += move;
        src.count -= move;
        if (src.count <= 0) {
          if (sourceIsChest) chest.slots[chestIdx] = null;
          else inventory.slots[invIdx] = null;
        }
        // Trigger both listeners cleanly
        inventory.swapOrMergeSlots(invIdx, invIdx);
        inventory.addItem(dst.itemId, 0);
        this.notifyBoth(inventory);
        return;
      }
    }

    chest.slots[chestIdx] = iStack;
    inventory.slots[invIdx] = cStack;
    this.notifyBoth(inventory);
  }

  /** Shift+Click from PlayerInventory -> StorageChest */
  quickTransferToChest(chestId: string, invSlotIdx: number, inventory: PlayerInventory): number {
    if (!inventory.isSlotUnlocked(invSlotIdx)) return 0;
    const src = inventory.slots[invSlotIdx];
    if (!src) return 0;
    const leftover = this.addItemToChest(chestId, src.itemId, src.count);
    const moved = src.count - leftover;
    if (moved > 0) {
      inventory.removeFromSlot(invSlotIdx, moved);
    }
    return moved;
  }

  /** Shift+Click from StorageChest -> PlayerInventory */
  quickTransferToInventory(chestId: string, chestSlotIdx: number, inventory: PlayerInventory): number {
    const chest = this.chests.get(chestId);
    if (!chest || chestSlotIdx < 0 || chestSlotIdx >= CHEST_SLOTS) return 0;
    const src = chest.slots[chestSlotIdx];
    if (!src) return 0;
    const leftover = inventory.addItem(src.itemId, src.count);
    const moved = src.count - leftover;
    if (moved > 0) {
      if (leftover <= 0) chest.slots[chestSlotIdx] = null;
      else src.count = leftover;
      this.emit();
    }
    return moved;
  }

  /**
   * One-click "Deposit Matching": moves every item stack from the player's Pack & Quickbar
   * whose itemId already exists in this chest (skipping equipped tools/weapons so you never lose your axe!).
   */
  depositMatching(chestId: string, inventory: PlayerInventory): number {
    const chest = this.chests.get(chestId);
    if (!chest) return 0;
    const existingIds = new Set<ItemId>();
    for (const s of chest.slots) {
      if (s) existingIds.add(s.itemId);
    }
    if (existingIds.size === 0) return 0;

    let totalMoved = 0;
    // Scan backpack first, then non-tool quickbar stacks
    for (let i = inventory.unlockedSlotCount - 1; i >= 0; i--) {
      const s = inventory.slots[i];
      if (!s || !existingIds.has(s.itemId)) continue;
      const def = getItemDef(s.itemId);
      if (i < QUICKBAR_SIZE && (def.category === 'tool' || def.category === 'weapon' || def.category === 'armor')) continue;
      totalMoved += this.quickTransferToChest(chestId, i, inventory);
    }
    return totalMoved;
  }

  /** Counts total `itemId` stored inside all chests within Town Boundaries */
  getTownStoredCount(itemId: ItemId): number {
    let total = 0;
    for (const chest of this.chests.values()) {
      if (!isInsideTownBoundary(chest.tx, chest.ty, chest.scene)) continue;
      for (const s of chest.slots) {
        if (s && s.itemId === itemId) total += s.count;
      }
    }
    return total;
  }

  /** Total count available to Crafting / Building Supply respecting Town Boundaries! */
  getAvailableCount(itemId: ItemId, inventory: PlayerInventory, inTown: boolean): number {
    return inventory.getTotalCount(itemId) + (inTown ? this.getTownStoredCount(itemId) : 0);
  }

  /** Consumes `count` of `itemId` from Pack first, then Town Storage Chests if `inTown === true` */
  consumeAvailable(itemId: ItemId, count: number, inventory: PlayerInventory, inTown: boolean): number {
    if (count <= 0) return 0;
    let remaining = count;
    const fromPack = inventory.removeItem(itemId, remaining);
    remaining -= fromPack;

    if (remaining > 0 && inTown) {
      let chestMutated = false;
      for (const chest of this.chests.values()) {
        if (remaining <= 0) break;
        if (isBanditLootChestId(chest.id) || isMarketChestId(chest.id)) continue;
        if (!isInsideTownBoundary(chest.tx, chest.ty, chest.scene)) continue;
        for (let i = chest.slots.length - 1; i >= 0 && remaining > 0; i--) {
          const s = chest.slots[i];
          if (!s || s.itemId !== itemId) continue;
          const take = Math.min(remaining, s.count);
          s.count -= take;
          remaining -= take;
          chestMutated = true;
          if (s.count <= 0) chest.slots[i] = null;
        }
      }
      if (chestMutated) this.emit();
    }

    return count - remaining;
  }

  /** Steals up to `maxItems` from a non-tool stack inside a chest (used by raiders looting town storage). */
  stealRandomItemFromChest(chestId: string, maxItems = 3): ItemStack | null {
    const chest = this.chests.get(chestId);
    if (!chest) return null;
    const candidates: number[] = [];
    for (let i = 0; i < chest.slots.length; i++) {
      const s = chest.slots[i];
      if (!s || s.count <= 0) continue;
      const def = getItemDef(s.itemId);
      if (def.category === 'tool' || def.category === 'weapon' || def.category === 'armor') continue;
      candidates.push(i);
    }
    if (candidates.length === 0) return null;
    const slotIdx = candidates[Math.floor(Math.random() * candidates.length)];
    const stack = chest.slots[slotIdx]!;
    const take = Math.max(1, Math.min(stack.count, maxItems));
    const stolen: ItemStack = { itemId: stack.itemId, count: take };
    stack.count -= take;
    if (stack.count <= 0) chest.slots[slotIdx] = null;
    this.emit();
    return stolen;
  }

  private notifyBoth(inventory: PlayerInventory): void {
    // Force inventory UI refresh without altering selection
    const cur = inventory.selectedQuickbarIndex;
    inventory.selectQuickbar((cur + 1) % QUICKBAR_SIZE);
    inventory.selectQuickbar(cur);
    this.emit();
  }

  clearAll(): void {
    this.chests.clear();
    this.nextChestCounter = 1;
    this.emit();
  }

  serialize(): StorageSaveState {
    const chests: StorageChestSaveState[] = Array.from(this.chests.values()).map((c) => ({
      id: c.id,
      label: c.label,
      scene: c.scene,
      tx: c.tx,
      ty: c.ty,
      slots: c.slots.map((s) => (s ? { itemId: s.itemId, count: s.count } : null)),
    }));
    return {
      chests,
      nextChestCounter: this.nextChestCounter,
    };
  }

  deserialize(state?: StorageSaveState): void {
    this.chests.clear();
    if (!state) {
      this.nextChestCounter = 1;
      this.emit();
      return;
    }
    this.nextChestCounter = Math.max(1, Math.floor(state.nextChestCounter));
    for (const c of state.chests) {
      const slots: Array<ItemStack | null> = new Array(CHEST_SLOTS).fill(null);
      for (let i = 0; i < CHEST_SLOTS && i < c.slots.length; i++) {
        const s = c.slots[i];
        slots[i] = s && s.count > 0 ? { itemId: s.itemId, count: Math.floor(s.count) } : null;
      }
      this.chests.set(c.id, {
        id: c.id,
        label: c.label,
        scene: c.scene === 'interior' ? 'interior' : 'overworld',
        tx: c.tx,
        ty: c.ty,
        slots,
      });
    }
    this.emit();
  }
}
