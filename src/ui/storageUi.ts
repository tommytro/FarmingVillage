import { BACKPACK_COLS, QUICKBAR_SIZE, type PlayerInventory } from '../sim/inventory';
import { getItemDef } from '../sim/items';
import { CHEST_SLOTS, isInsideTownBoundary, type StorageManager } from '../sim/storage';
import { isMarketChestId } from '../sim/buildings';

export interface StorageUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  onPickupChest?: (chestId: string) => void;
  onOpenMarket?: () => void;
  onToast: (message: string) => void;
}

type GrabSelection = { container: 'chest' | 'inv'; index: number };

/**
 * Charming Clear-Sky Highland 40 Pixel-Art Storage Chest Modal.
 * Opens an independent 18-slot (3×6) chest side-by-side with your Quickbar & Backpack:
 * - Click two slots (within chest, within pack, or across both) to move, swap, or stack
 * - Shift+Click any slot to instant quick-transfer between Chest <-> Inventory
 * - One-click "Deposit Matching" button to neatly sort matching resources into the chest
 * - Shows a crisp "Town Storage Active" vs. "Wilderness Chest (Outside Town)" badge!
 */
export class StorageUi {
  isOpen = false;
  activeChestId: string | null = null;

  private readonly storage: StorageManager;
  private readonly inventory: PlayerInventory;
  private readonly callbacks: StorageUiCallbacks;

  private readonly backdropEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly subEl: HTMLElement;
  private readonly chestGridEl: HTMLElement;
  private readonly invColEl: HTMLElement;
  private readonly depositBtn: HTMLButtonElement;
  private readonly pickupBtn: HTMLButtonElement;
  private readonly marketBtn: HTMLButtonElement;

  private grabbed: GrabSelection | null = null;

  constructor(
    root: HTMLElement,
    storage: StorageManager,
    inventory: PlayerInventory,
    callbacks: StorageUiCallbacks,
  ) {
    this.storage = storage;
    this.inventory = inventory;
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'inv-modal-backdrop hidden';
    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.close();
    });

    const card = document.createElement('div');
    card.className = 'pixel-panel bld-modal-card storage-modal-card';

    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    const titleWrap = document.createElement('div');
    this.titleEl = document.createElement('div');
    this.titleEl.className = 'inv-modal-title';
    this.subEl = document.createElement('div');
    this.subEl.className = 'inv-capacity-badge';
    titleWrap.append(this.titleEl, this.subEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [Esc]';
    closeBtn.addEventListener('click', () => this.close());
    header.append(titleWrap, closeBtn);

    const cols = document.createElement('div');
    cols.className = 'storage-columns';

    // Left Column: 18-Slot Chest Grid + Quick Actions
    const leftCol = document.createElement('div');
    leftCol.className = 'bld-left-col';

    const leftLabel = document.createElement('div');
    leftLabel.className = 'inv-section-label';
    leftLabel.textContent = 'Chest Storage (18 Slots · Click to Move · Shift+Click to Transfer)';

    this.chestGridEl = document.createElement('div');
    this.chestGridEl.className = 'chest-grid';

    const chestActions = document.createElement('div');
    chestActions.className = 'bld-action-row';

    this.depositBtn = document.createElement('button');
    this.depositBtn.type = 'button';
    this.depositBtn.className = 'pixel-btn bld-btn-primary ready';
    this.depositBtn.textContent = 'Deposit Matching';
    this.depositBtn.title = 'Quickly deposit all matching items from your Pack into this chest';
    this.depositBtn.addEventListener('click', () => {
      if (!this.activeChestId) return;
      const moved = this.storage.depositMatching(this.activeChestId, this.inventory);
      if (moved > 0) {
        this.callbacks.onToast(`Deposited ${moved} matching item${moved === 1 ? '' : 's'} into chest.`);
      } else {
        this.callbacks.onToast('No matching items in your pack to deposit.');
      }
    });

    this.pickupBtn = document.createElement('button');
    this.pickupBtn.type = 'button';
    this.pickupBtn.className = 'pixel-btn bld-btn-danger';
    this.pickupBtn.textContent = 'Pick Up Chest';
    this.pickupBtn.title = 'Empty the chest first to pick it back up into your inventory';
    this.pickupBtn.addEventListener('click', () => {
      if (!this.activeChestId) return;
      if (!this.storage.isChestEmpty(this.activeChestId)) {
        this.callbacks.onToast('Empty all items from this chest before picking it up!');
        return;
      }
      const id = this.activeChestId;
      this.close();
      this.callbacks.onPickupChest?.(id);
    });

    this.marketBtn = document.createElement('button');
    this.marketBtn.type = 'button';
    this.marketBtn.className = 'pixel-btn village-primary-btn';
    this.marketBtn.textContent = 'Open Market & Rules [K]';
    this.marketBtn.style.display = 'none';
    this.marketBtn.addEventListener('click', () => {
      this.close();
      this.callbacks.onOpenMarket?.();
    });

    chestActions.append(this.depositBtn, this.marketBtn, this.pickupBtn);
    leftCol.append(leftLabel, this.chestGridEl, chestActions);

    // Right Column: Player Quickbar + Backpack
    this.invColEl = document.createElement('div');
    this.invColEl.className = 'bld-right-col';

    cols.append(leftCol, this.invColEl);
    card.append(header, cols);
    this.backdropEl.appendChild(card);
    root.appendChild(this.backdropEl);

    this.storage.subscribe(() => {
      if (this.isOpen) this.render();
    });
    this.inventory.subscribe(() => {
      if (this.isOpen) this.render();
    });
  }

  openFor(chestId: string): void {
    const chest = this.storage.getChest(chestId);
    if (!chest) return;
    this.activeChestId = chestId;
    this.grabbed = null;
    this.isOpen = true;
    this.backdropEl.classList.remove('hidden');
    this.callbacks.onToggleOpen(true);
    this.render();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.activeChestId = null;
    this.grabbed = null;
    this.backdropEl.classList.add('hidden');
    this.callbacks.onToggleOpen(false);
  }

  private handleSlotClick(container: 'chest' | 'inv', index: number, shiftKey: boolean): void {
    if (!this.activeChestId) return;
    if (container === 'inv' && !this.inventory.isSlotUnlocked(index)) return;

    if (shiftKey) {
      this.grabbed = null;
      if (container === 'inv') {
        const moved = this.storage.quickTransferToChest(this.activeChestId, index, this.inventory);
        if (moved <= 0 && this.inventory.slots[index]) {
          this.callbacks.onToast('Chest is full!');
        }
      } else {
        const moved = this.storage.quickTransferToInventory(this.activeChestId, index, this.inventory);
        if (moved <= 0 && this.storage.getChest(this.activeChestId)?.slots[index]) {
          this.callbacks.onToast('Your pack is full!');
        }
      }
      return;
    }

    if (!this.grabbed) {
      const hasItem =
        container === 'chest'
          ? this.storage.getChest(this.activeChestId)?.slots[index] !== null
          : this.inventory.slots[index] !== null;
      if (hasItem) {
        this.grabbed = { container, index };
        this.render();
      }
      return;
    }

    const from = this.grabbed;
    this.grabbed = null;
    if (from.container === container && from.index === index) {
      this.render();
      return;
    }

    if (from.container === 'chest' && container === 'chest') {
      this.storage.swapOrMergeChestSlots(this.activeChestId, from.index, index);
    } else if (from.container === 'inv' && container === 'inv') {
      this.inventory.swapOrMergeSlots(from.index, index);
    } else if (from.container === 'chest' && container === 'inv') {
      this.storage.swapOrMergeBetween(this.activeChestId, from.index, index, this.inventory, true);
    } else {
      this.storage.swapOrMergeBetween(this.activeChestId, index, from.index, this.inventory, false);
    }
    this.render();
  }

  private render(): void {
    if (!this.activeChestId) return;
    const chest = this.storage.getChest(this.activeChestId);
    if (!chest) return;

    const inTown = isInsideTownBoundary(chest.tx, chest.ty, chest.scene);
    const isMarket = isMarketChestId(chest.id);
    this.titleEl.textContent = chest.label;
    this.subEl.textContent = isMarket
      ? 'Dedicated Market Chest · Isolated from crafting — fulfills City Requests & receives deliveries!'
      : inTown
        ? 'Inside Town Boundary · Feeds Crafting & Building Supply automatically'
        : 'Outside Town Boundary · Wilderness stash (does not auto-pull into town)';

    this.marketBtn.style.display = isMarket ? 'inline-flex' : 'none';
    this.pickupBtn.style.display = chest.scene === 'overworld' ? 'inline-flex' : 'none';
    this.pickupBtn.disabled = !this.storage.isChestEmpty(chest.id);

    // 1. Render 18-slot Chest Grid (3×6)
    this.chestGridEl.innerHTML = '';
    for (let i = 0; i < CHEST_SLOTS; i++) {
      const stack = chest.slots[i];
      const isGrabbed = this.grabbed?.container === 'chest' && this.grabbed.index === i;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `inv-slot bld-inv-slot${isGrabbed ? ' grabbed' : ''}`;
      if (stack) {
        const def = getItemDef(stack.itemId);
        btn.title = `${def.name} · Click to move · Shift+Click to send to Pack`;
        btn.innerHTML = `
          <img class="slot-icon" src="${def.iconPath}" alt="${def.name}" style="display:block" />
          <span class="slot-count">${stack.count > 1 ? stack.count : ''}</span>
        `;
      }
      btn.addEventListener('click', (e) => this.handleSlotClick('chest', i, e.shiftKey));
      this.chestGridEl.appendChild(btn);
    }

    // 2. Render Player Inventory Grid (Quickbar + Unlocked Backpack)
    this.invColEl.innerHTML = '';
    const invTitle = document.createElement('div');
    invTitle.className = 'inv-section-label';
    invTitle.textContent = 'Your Pack (Click to Move · Shift+Click to Store)';
    this.invColEl.appendChild(invTitle);

    const buildGrid = (startIdx: number, count: number, label: string) => {
      const sub = document.createElement('div');
      sub.className = 'bld-sub-label';
      sub.textContent = label;
      this.invColEl.appendChild(sub);

      const grid = document.createElement('div');
      grid.className = 'bld-inv-grid';
      for (let i = startIdx; i < startIdx + count; i++) {
        const unlocked = this.inventory.isSlotUnlocked(i);
        const stack = this.inventory.slots[i];
        const isGrabbed = this.grabbed?.container === 'inv' && this.grabbed.index === i;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `inv-slot bld-inv-slot${!unlocked ? ' locked' : ''}${isGrabbed ? ' grabbed' : ''}`;
        if (unlocked && stack) {
          const def = getItemDef(stack.itemId);
          btn.title = `${def.name} · Click to move · Shift+Click to send to Chest`;
          btn.innerHTML = `
            <img class="slot-icon" src="${def.iconPath}" alt="${def.name}" style="display:block" />
            <span class="slot-count">${stack.count > 1 ? stack.count : ''}</span>
          `;
        } else if (!unlocked) {
          btn.innerHTML = `<span class="slot-lock">LOCK</span>`;
          btn.disabled = true;
        }
        if (unlocked) {
          btn.addEventListener('click', (e) => this.handleSlotClick('inv', i, e.shiftKey));
        }
        grid.appendChild(btn);
      }
      this.invColEl.appendChild(grid);
    };

    buildGrid(0, QUICKBAR_SIZE, 'Quickbar (1–9)');
    buildGrid(QUICKBAR_SIZE, this.inventory.unlockedBackpackRows * BACKPACK_COLS, 'Backpack');
  }
}
