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

/** Center and current radius of the starter village boundary (expands as town grows later!) */
export const TOWN_CENTER_TX = 28;
export const TOWN_CENTER_TY = 28;
export const TOWN_BOUNDARY_RADIUS_TILES = 14.5;

export function isInsideTownBoundary(tx: number, ty: number, scene: 'overworld' | 'interior'): boolean {
  if (scene === 'interior') return true;
  return Math.hypot(tx - TOWN_CENTER_TX, ty - TOWN_CENTER_TY) <= TOWN_BOUNDARY_RADIUS_TILES;
}

export interface StorageChest {
  readonly id: string;
  label: string;
  readonly scene: 'overworld' | 'interior';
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

  /** Finds the first Town Storage Chest containing at least 1 of `itemId` (for hauling Villagers) */
  findChestWithItem(itemId: ItemId): StorageChest | undefined {
    for (const chest of this.chests.values()) {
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
    const ordered = [
      ...this.getOverworldChests(),
      ...Array.from(this.chests.values()).filter((c) => c.scene !== 'overworld'),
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
      if (i < QUICKBAR_SIZE && (def.category === 'tool' || def.category === 'weapon')) continue;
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
