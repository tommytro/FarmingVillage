import { getItemDef, type ItemDef, type ItemId } from './items';
import type { InventorySaveState } from './saveSchema';

/**
 * Pure TypeScript Player Inventory & Minecraft-Style Quickbar (`src/sim/`).
 * - Slots `0..8`: Always-visible Quickbar (Hotbar)
 * - Slots `9..44`: Expandable Backpack (4 rows x 9 cols; starts with 2 rows unlocked,
 *   remaining rows unlockable later via backpack upgrades!)
 */

export const QUICKBAR_SIZE = 9;
export const BACKPACK_COLS = 9;
export const MAX_BACKPACK_ROWS = 4;
export const INITIAL_BACKPACK_ROWS = 2;
export const TOTAL_SLOTS = QUICKBAR_SIZE + BACKPACK_COLS * MAX_BACKPACK_ROWS; // 45

export interface ItemStack {
  itemId: ItemId;
  count: number;
}

export type InventoryListener = () => void;

export class PlayerInventory {
  readonly slots: Array<ItemStack | null> = new Array(TOTAL_SLOTS).fill(null);
  selectedQuickbarIndex = 0;
  unlockedBackpackRows = INITIAL_BACKPACK_ROWS;

  private readonly listeners = new Set<InventoryListener>();

  constructor() {
    this.resetToStarterLoadout();
  }

  get unlockedSlotCount(): number {
    return QUICKBAR_SIZE + this.unlockedBackpackRows * BACKPACK_COLS;
  }

  isSlotUnlocked(index: number): boolean {
    return index >= 0 && index < this.unlockedSlotCount;
  }

  subscribe(listener: InventoryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  selectQuickbar(index: number): void {
    const clamped = ((index % QUICKBAR_SIZE) + QUICKBAR_SIZE) % QUICKBAR_SIZE;
    if (clamped === this.selectedQuickbarIndex) return;
    this.selectedQuickbarIndex = clamped;
    this.emit();
  }

  cycleQuickbar(delta: number): void {
    this.selectQuickbar(this.selectedQuickbarIndex + delta);
  }

  getSelectedEntry(): { stack: ItemStack; def: ItemDef } | null {
    const stack = this.slots[this.selectedQuickbarIndex];
    if (!stack) return null;
    return { stack, def: getItemDef(stack.itemId) };
  }

  hasSelectedTool(toolKind: 'axe' | 'pickaxe' | 'hammer' | 'sword' | 'hoe' | 'watering_can'): boolean {
    const sel = this.getSelectedEntry();
    return sel?.def.toolKind === toolKind;
  }

  /**
   * Adds `count` of `itemId` across unlocked slots (merging existing partial stacks first,
   * then filling open quickbar slots, then open backpack slots). Returns leftover uncollected count.
   */
  addItem(itemId: ItemId, count: number): number {
    if (count <= 0) return 0;
    const def = getItemDef(itemId);
    let remaining = count;
    const limit = this.unlockedSlotCount;

    // 1. Merge into existing matching stacks
    if (def.maxStack > 1) {
      for (let i = 0; i < limit && remaining > 0; i++) {
        const s = this.slots[i];
        if (s && s.itemId === itemId && s.count < def.maxStack) {
          const add = Math.min(remaining, def.maxStack - s.count);
          s.count += add;
          remaining -= add;
        }
      }
    }

    // 2. Fill empty unlocked slots (quickbar first, then backpack)
    for (let i = 0; i < limit && remaining > 0; i++) {
      if (this.slots[i] === null) {
        const add = Math.min(remaining, def.maxStack);
        this.slots[i] = { itemId, count: add };
        remaining -= add;
      }
    }

    if (remaining !== count) {
      this.emit();
    }
    return remaining;
  }

  /** Swaps or merges two unlocked inventory slots cleanly */
  swapOrMergeSlots(fromIdx: number, toIdx: number): void {
    if (fromIdx === toIdx) return;
    if (!this.isSlotUnlocked(fromIdx) || !this.isSlotUnlocked(toIdx)) return;

    const from = this.slots[fromIdx];
    const to = this.slots[toIdx];
    if (!from && !to) return;

    if (from && to && from.itemId === to.itemId) {
      const max = getItemDef(from.itemId).maxStack;
      if (to.count < max) {
        const move = Math.min(from.count, max - to.count);
        to.count += move;
        from.count -= move;
        if (from.count <= 0) this.slots[fromIdx] = null;
        this.emit();
        return;
      }
    }

    this.slots[fromIdx] = to;
    this.slots[toIdx] = from;
    this.emit();
  }

  /** Shift-click transfer between Quickbar (0..8) and unlocked Backpack (9..unlockedSlotCount-1) */
  quickTransfer(slotIdx: number): void {
    if (!this.isSlotUnlocked(slotIdx)) return;
    const src = this.slots[slotIdx];
    if (!src) return;

    const fromQuickbar = slotIdx < QUICKBAR_SIZE;
    const targetStart = fromQuickbar ? QUICKBAR_SIZE : 0;
    const targetEnd = fromQuickbar ? this.unlockedSlotCount : QUICKBAR_SIZE;
    const def = getItemDef(src.itemId);

    // 1. Merge into matching target stacks
    if (def.maxStack > 1) {
      for (let i = targetStart; i < targetEnd && src.count > 0; i++) {
        const dst = this.slots[i];
        if (dst && dst.itemId === src.itemId && dst.count < def.maxStack) {
          const move = Math.min(src.count, def.maxStack - dst.count);
          dst.count += move;
          src.count -= move;
        }
      }
    }

    // 2. Move into first empty target slot
    if (src.count > 0) {
      for (let i = targetStart; i < targetEnd; i++) {
        if (this.slots[i] === null) {
          this.slots[i] = { itemId: src.itemId, count: src.count };
          src.count = 0;
          break;
        }
      }
    }

    if (src.count <= 0) {
      this.slots[slotIdx] = null;
    }
    this.emit();
  }

  /** Unlocks the next backpack row (9 extra slots) when the player upgrades their pack */
  upgradeBackpackRow(): boolean {
    if (this.unlockedBackpackRows >= MAX_BACKPACK_ROWS) return false;
    this.unlockedBackpackRows++;
    this.emit();
    return true;
  }

  getTotalCount(itemId: ItemId): number {
    let total = 0;
    for (let i = 0; i < this.unlockedSlotCount; i++) {
      const s = this.slots[i];
      if (s && s.itemId === itemId) total += s.count;
    }
    return total;
  }

  /** Removes up to `count` of `itemId` across unlocked slots (backpack first, then quickbar). Returns actual removed count. */
  removeItem(itemId: ItemId, count: number): number {
    if (count <= 0) return 0;
    let remaining = count;
    // Drain from backpack first so quickbar stays tidy, then quickbar
    for (let i = this.unlockedSlotCount - 1; i >= 0 && remaining > 0; i--) {
      const s = this.slots[i];
      if (!s || s.itemId !== itemId) continue;
      const take = Math.min(remaining, s.count);
      s.count -= take;
      remaining -= take;
      if (s.count <= 0) this.slots[i] = null;
    }
    const removed = count - remaining;
    if (removed > 0) this.emit();
    return removed;
  }

  /** Removes up to `count` items from a specific unlocked slot index. Returns actual removed count. */
  removeFromSlot(slotIdx: number, count: number): number {
    if (!this.isSlotUnlocked(slotIdx) || count <= 0) return 0;
    const s = this.slots[slotIdx];
    if (!s) return 0;
    const take = Math.min(count, s.count);
    s.count -= take;
    if (s.count <= 0) this.slots[slotIdx] = null;
    this.emit();
    return take;
  }

  resetToStarterLoadout(): void {
    this.slots.fill(null);
    // Starter Quickbar: Axe(1), Pickaxe(2), Sword(3), Hammer(4), Hoe(5), Watering Can(6), Turnip/Wheat/Carrot Seeds(7-9)
    this.slots[0] = { itemId: 'hand_axe', count: 1 };
    this.slots[1] = { itemId: 'stone_pickaxe', count: 1 };
    this.slots[2] = { itemId: 'rustic_sword', count: 1 };
    this.slots[3] = { itemId: 'wooden_hammer', count: 1 };
    this.slots[4] = { itemId: 'iron_hoe', count: 1 };
    this.slots[5] = { itemId: 'watering_can', count: 1 };
    this.slots[6] = { itemId: 'turnip_seed', count: 6 };
    this.slots[7] = { itemId: 'wheat_seed', count: 6 };
    this.slots[8] = { itemId: 'carrot_seed', count: 6 };
    // Starter snack tucked in Backpack Row 1 Col 1
    this.slots[9] = { itemId: 'wild_berries', count: 4 };
    this.selectedQuickbarIndex = 0;
    this.unlockedBackpackRows = INITIAL_BACKPACK_ROWS;
    this.emit();
  }

  /** Grants starter farming gear + seed packs when resuming an older pre-farming save */
  ensureStarterFarmingGear(): boolean {
    if (this.getTotalCount('iron_hoe') > 0 || this.getTotalCount('watering_can') > 0) {
      return false;
    }
    this.addItem('iron_hoe', 1);
    this.addItem('watering_can', 1);
    this.addItem('turnip_seed', 6);
    this.addItem('wheat_seed', 6);
    this.addItem('carrot_seed', 6);
    return true;
  }

  serialize(): InventorySaveState {
    return {
      slots: this.slots.map((s) => (s ? { itemId: s.itemId, count: s.count } : null)),
      selectedQuickbarIndex: this.selectedQuickbarIndex,
      unlockedBackpackRows: this.unlockedBackpackRows,
    };
  }

  deserialize(state: InventorySaveState): void {
    this.slots.fill(null);
    for (let i = 0; i < TOTAL_SLOTS && i < state.slots.length; i++) {
      const s = state.slots[i];
      this.slots[i] = s && s.count > 0 ? { itemId: s.itemId, count: s.count } : null;
    }
    this.selectedQuickbarIndex = Math.max(0, Math.min(QUICKBAR_SIZE - 1, state.selectedQuickbarIndex));
    this.unlockedBackpackRows = Math.max(1, Math.min(MAX_BACKPACK_ROWS, state.unlockedBackpackRows));
    this.emit();
  }
}
