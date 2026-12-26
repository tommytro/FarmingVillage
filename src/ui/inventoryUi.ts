import {
  BACKPACK_COLS,
  MAX_BACKPACK_ROWS,
  QUICKBAR_SIZE,
  type PlayerInventory,
} from '../sim/inventory';
import { getItemDef, type ItemDef, type ItemId } from '../sim/items';

/**
 * Charming Highland Pixel-Art Quickbar (Minecraft-style bottom hotbar) + Expandable Backpack Modal.
 * Supports:
 * - Keys 1–9, Scroll Wheel, or Click to select Quickbar slots
 * - Keys I / Tab / B or Bag button to toggle the Backpack Inventory
 * - Click-to-pick-up & swap/stack between Quickbar & Backpack, plus Shift+Click quick-transfer
 * - Locked upgradeable Backpack rows visibly previewing future pack expansion
 */
export class InventoryUi {
  isOpen = false;

  private readonly inventory: PlayerInventory;
  private readonly onToggleCallback: (open: boolean) => void;
  private readonly onOpenBuildMenu?: () => void;
  private readonly getWaterLevel?: () => { current: number; max: number };
  private readonly onEatSlot?: (slotIdx: number) => void;

  private readonly quickbarDock: HTMLElement;
  private readonly activeLabelEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly promptRowEl: HTMLElement;
  private readonly interactPromptEl: HTMLButtonElement;
  private readonly secondaryPromptEl: HTMLButtonElement;
  private readonly quickbarSlotEls: HTMLButtonElement[] = [];
  private onInteractPromptClick?: () => void;
  private onSecondaryPromptClick?: () => void;

  private readonly modalBackdrop: HTMLElement;
  private readonly capacityBadgeEl: HTMLElement;
  private readonly equipBarEl: HTMLElement;
  private readonly modalSlotEls: HTMLButtonElement[] = [];
  private readonly tooltipEl: HTMLElement;

  private getArmorSummary?: () => {
    armorId: ItemId | null;
    totalDefensePct: number;
    maxHp: number;
    bonusAttack: number;
  };
  private onEquipArmorFromSlot?: (slotIdx: number) => void;
  private onUnequipArmor?: () => void;

  private grabbedSlotIdx: number | null = null;
  private toastTimer = 0;

  constructor(
    root: HTMLElement,
    inventory: PlayerInventory,
    onToggle: (open: boolean) => void,
    onOpenBuildMenu?: () => void,
    getWaterLevel?: () => { current: number; max: number },
    onEatSlot?: (slotIdx: number) => void,
  ) {
    this.inventory = inventory;
    this.onToggleCallback = onToggle;
    this.onOpenBuildMenu = onOpenBuildMenu;
    this.getWaterLevel = getWaterLevel;
    this.onEatSlot = onEatSlot;

    // 1. Bottom-center Minecraft-style Quickbar Dock
    this.quickbarDock = document.createElement('div');
    this.quickbarDock.className = 'quickbar-dock';

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-toast';
    this.toastEl.style.opacity = '0';

    this.promptRowEl = document.createElement('div');
    this.promptRowEl.className = 'interact-prompt-row';

    this.interactPromptEl = document.createElement('button');
    this.interactPromptEl.type = 'button';
    this.interactPromptEl.className = 'interact-prompt hidden';
    this.interactPromptEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.interactPromptEl.blur();
      this.onInteractPromptClick?.();
    });

    this.secondaryPromptEl = document.createElement('button');
    this.secondaryPromptEl.type = 'button';
    this.secondaryPromptEl.className = 'interact-prompt interact-prompt-secondary hidden';
    this.secondaryPromptEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.secondaryPromptEl.blur();
      this.onSecondaryPromptClick?.();
    });
    this.promptRowEl.append(this.interactPromptEl, this.secondaryPromptEl);

    this.activeLabelEl = document.createElement('div');
    this.activeLabelEl.className = 'quickbar-item-name';

    const barFrame = document.createElement('div');
    barFrame.className = 'pixel-panel quickbar-panel';

    for (let i = 0; i < QUICKBAR_SIZE; i++) {
      const btn = this.createSlotElement(i, true);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        btn.blur();
        if (this.isOpen) {
          this.handleModalSlotClick(i, e.shiftKey);
        } else {
          this.inventory.selectQuickbar(i);
        }
      });
      this.quickbarSlotEls.push(btn);
      barFrame.appendChild(btn);
    }

    // Bag & Build toggle buttons right beside slot 9
    const bagBtn = document.createElement('button');
    bagBtn.type = 'button';
    bagBtn.className = 'inv-slot inv-bag-btn';
    bagBtn.title = 'Open Backpack (I / Tab)';
    bagBtn.innerHTML = `<span class="bag-title">BAG</span><span class="slot-key">I</span>`;
    bagBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      bagBtn.blur();
      this.toggle();
    });
    barFrame.appendChild(bagBtn);

    const buildBtn = document.createElement('button');
    buildBtn.type = 'button';
    buildBtn.className = 'inv-slot inv-build-btn';
    buildBtn.title = 'Open Build Plans (B)';
    buildBtn.innerHTML = `<span class="bag-title">BUILD</span><span class="slot-key">B</span>`;
    buildBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      buildBtn.blur();
      this.onOpenBuildMenu?.();
    });
    barFrame.appendChild(buildBtn);

    this.quickbarDock.append(this.toastEl, this.promptRowEl, this.activeLabelEl, barFrame);
    root.appendChild(this.quickbarDock);

    // 2. Expandable Backpack Inventory Modal
    this.modalBackdrop = document.createElement('div');
    this.modalBackdrop.className = 'inv-modal-backdrop hidden';
    this.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.modalBackdrop) this.setOpen(false);
    });

    const modalCard = document.createElement('div');
    modalCard.className = 'pixel-panel inv-modal-card';

    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    const titleWrap = document.createElement('div');
    titleWrap.innerHTML = `<div class="inv-modal-title">Adventurer's Pack</div>`;
    this.capacityBadgeEl = document.createElement('div');
    this.capacityBadgeEl.className = 'inv-capacity-badge';
    titleWrap.appendChild(this.capacityBadgeEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [Esc]';
    closeBtn.addEventListener('click', () => this.setOpen(false));
    header.append(titleWrap, closeBtn);

    const packSectionLabel = document.createElement('div');
    packSectionLabel.className = 'inv-section-label';
    packSectionLabel.textContent = 'Backpack — Click to Move/Swap · Shift+Click to Quick-Transfer';

    const packGrid = document.createElement('div');
    packGrid.className = 'inv-grid';

    const quickSectionLabel = document.createElement('div');
    quickSectionLabel.className = 'inv-section-label';
    quickSectionLabel.textContent = 'Quickbar (Keys 1–9)';

    const quickGrid = document.createElement('div');
    quickGrid.className = 'inv-grid inv-grid-quickbar';

    // Allocate modal slot references indexed identically to PlayerInventory.slots (0..44)
    this.modalSlotEls = new Array(QUICKBAR_SIZE + BACKPACK_COLS * MAX_BACKPACK_ROWS);

    for (let i = QUICKBAR_SIZE; i < this.modalSlotEls.length; i++) {
      const btn = this.createSlotElement(i, false);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.handleModalSlotClick(i, e.shiftKey);
      });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const st = this.inventory.slots[i];
        if (st && getItemDef(st.itemId).category === 'armor') {
          this.onEquipArmorFromSlot?.(i);
        } else {
          this.onEatSlot?.(i);
        }
      });
      this.modalSlotEls[i] = btn;
      packGrid.appendChild(btn);
    }

    for (let i = 0; i < QUICKBAR_SIZE; i++) {
      const btn = this.createSlotElement(i, true);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.handleModalSlotClick(i, e.shiftKey);
      });
      btn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const st = this.inventory.slots[i];
        if (st && getItemDef(st.itemId).category === 'armor') {
          this.onEquipArmorFromSlot?.(i);
        } else {
          this.onEatSlot?.(i);
        }
      });
      this.modalSlotEls[i] = btn;
      quickGrid.appendChild(btn);
    }

    this.equipBarEl = document.createElement('div');
    this.equipBarEl.className = 'inv-equip-bar';

    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'inv-tooltip';
    this.tooltipEl.innerHTML = `<span class="inv-tooltip-muted">Hover an item to inspect its details.</span>`;

    modalCard.append(header, this.equipBarEl, packSectionLabel, packGrid, quickSectionLabel, quickGrid, this.tooltipEl);
    this.modalBackdrop.appendChild(modalCard);
    root.appendChild(this.modalBackdrop);

    this.inventory.subscribe(() => this.render());
    this.render();
  }

  private createSlotElement(slotIdx: number, showNumber: boolean): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'inv-slot';
    btn.dataset.slot = String(slotIdx);

    if (showNumber) {
      const key = document.createElement('span');
      key.className = 'slot-key';
      key.textContent = String(slotIdx + 1);
      btn.appendChild(key);
    }

    const icon = document.createElement('img');
    icon.className = 'slot-icon';
    icon.draggable = false;
    icon.alt = '';
    btn.appendChild(icon);

    const count = document.createElement('span');
    count.className = 'slot-count';
    btn.appendChild(count);

    const meter = document.createElement('div');
    meter.className = 'slot-water-meter hidden';
    const meterFill = document.createElement('div');
    meterFill.className = 'slot-water-fill';
    meter.appendChild(meterFill);
    btn.appendChild(meter);

    const lock = document.createElement('span');
    lock.className = 'slot-lock';
    lock.textContent = 'LOCK';
    btn.appendChild(lock);

    btn.addEventListener('mouseenter', () => this.showTooltipForSlot(slotIdx));
    btn.addEventListener('mouseleave', () => this.resetTooltip());

    return btn;
  }

  private handleModalSlotClick(slotIdx: number, shiftKey: boolean): void {
    if (!this.inventory.isSlotUnlocked(slotIdx)) {
      this.showToast('Upgrade your Backpack later to unlock extra rows!');
      return;
    }

    if (shiftKey) {
      this.grabbedSlotIdx = null;
      this.inventory.quickTransfer(slotIdx);
      return;
    }

    if (this.grabbedSlotIdx === null) {
      if (this.inventory.slots[slotIdx] !== null) {
        this.grabbedSlotIdx = slotIdx;
        this.render();
      }
    } else {
      const from = this.grabbedSlotIdx;
      this.grabbedSlotIdx = null;
      this.inventory.swapOrMergeSlots(from, slotIdx);
      this.render();
    }
  }

  private showTooltipForSlot(slotIdx: number): void {
    if (!this.inventory.isSlotUnlocked(slotIdx)) {
      this.tooltipEl.innerHTML = `
        <div class="inv-tooltip-head"><strong>Locked Backpack Slot</strong><span class="inv-cat-tag">Upgradeable</span></div>
        <div class="inv-tooltip-desc">Craft or find a larger Pack later to unlock these extra storage rows.</div>
      `;
      return;
    }
    const stack = this.inventory.slots[slotIdx];
    if (!stack) {
      this.resetTooltip();
      return;
    }
    const def: ItemDef = getItemDef(stack.itemId);
    const statBits: string[] = [];
    if (def.chopPower) statBits.push(`Woodcutting +${def.chopPower}`);
    if (def.minePower) statBits.push(`Mining +${def.minePower}`);
    if (def.buildPower) statBits.push(`Build Speed +${def.buildPower}/hit`);
    if (def.attackPower) statBits.push(`Damage ${def.attackPower}`);
    if (def.bonusMaxHp) statBits.push(`Max HP +${def.bonusMaxHp}`);
    if (def.defense) statBits.push(`Defense ${def.defense}% · Right-Click to Equip`);
    if (def.healAmount) statBits.push(`Heals +${def.healAmount} HP · Right-Click to Eat`);
    const statLine = statBits.length > 0 ? `<div class="inv-tooltip-stats">${statBits.join(' · ')}</div>` : '';

    this.tooltipEl.innerHTML = `
      <div class="inv-tooltip-head">
        <strong>${def.name}</strong>
        <span class="inv-cat-tag">${def.category}</span>
      </div>
      ${statLine}
      <div class="inv-tooltip-desc">${def.description}</div>
    `;
  }

  private resetTooltip(): void {
    this.tooltipEl.innerHTML = `<span class="inv-tooltip-muted">Hover an item to inspect · Click two slots to swap or stack · Shift+Click to transfer.</span>`;
  }

  setArmorHandlers(handlers: {
    getArmorSummary: () => {
      armorId: ItemId | null;
      totalDefensePct: number;
      maxHp: number;
      bonusAttack: number;
    };
    onEquipArmorFromSlot: (slotIdx: number) => void;
    onUnequipArmor: () => void;
  }): void {
    this.getArmorSummary = handlers.getArmorSummary;
    this.onEquipArmorFromSlot = handlers.onEquipArmorFromSlot;
    this.onUnequipArmor = handlers.onUnequipArmor;
    this.render();
  }

  toggle(): void {
    this.setOpen(!this.isOpen);
  }

  setOpen(open: boolean): void {
    if (this.isOpen === open) return;
    this.isOpen = open;
    this.grabbedSlotIdx = null;
    this.modalBackdrop.classList.toggle('hidden', !open);
    this.onToggleCallback(open);
    this.render();
  }

  setInteractPrompt(
    label: string | null,
    onClick?: () => void,
    secondary?: { key: string; label: string; onClick: () => void } | null,
  ): void {
    this.onInteractPromptClick = onClick;
    if (!label) {
      this.interactPromptEl.classList.add('hidden');
    } else {
      this.interactPromptEl.innerHTML = `<span class="keycap">E</span> <span>${label}</span>`;
      this.interactPromptEl.classList.remove('hidden');
    }

    this.onSecondaryPromptClick = secondary?.onClick;
    if (!secondary) {
      this.secondaryPromptEl.classList.add('hidden');
    } else {
      this.secondaryPromptEl.innerHTML = `<span class="keycap">${secondary.key}</span> <span>${secondary.label}</span>`;
      this.secondaryPromptEl.classList.remove('hidden');
    }
  }

  showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.style.opacity = '1';
    this.toastTimer = 2.4;
  }

  update(dt: number): void {
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) {
        this.toastEl.style.opacity = '0';
      }
    }
  }

  private renderSlot(el: HTMLButtonElement, slotIdx: number, isQuickbarDock: boolean): void {
    const unlocked = this.inventory.isSlotUnlocked(slotIdx);
    const stack = this.inventory.slots[slotIdx];
    const isSelected = slotIdx === this.inventory.selectedQuickbarIndex;
    const isGrabbed = this.isOpen && this.grabbedSlotIdx === slotIdx;

    el.classList.toggle('selected', isQuickbarDock && isSelected);
    el.classList.toggle('active-qb', !isQuickbarDock && isSelected);
    el.classList.toggle('grabbed', isGrabbed);
    el.classList.toggle('locked', !unlocked);

    const icon = el.querySelector('.slot-icon') as HTMLImageElement;
    const count = el.querySelector('.slot-count') as HTMLElement;
    const meter = el.querySelector('.slot-water-meter') as HTMLElement | null;
    const meterFill = el.querySelector('.slot-water-fill') as HTMLElement | null;

    if (unlocked && stack) {
      const def = getItemDef(stack.itemId);
      if (icon.getAttribute('src') !== def.iconPath) {
        icon.src = def.iconPath;
      }
      icon.style.display = 'block';
      count.textContent = stack.count > 1 ? String(stack.count) : '';
      if (meter && meterFill && stack.itemId === 'watering_can' && this.getWaterLevel) {
        const wl = this.getWaterLevel();
        const pct = Math.max(0, Math.min(100, Math.round((wl.current / Math.max(1, wl.max)) * 100)));
        meter.classList.remove('hidden');
        meterFill.style.width = `${pct}%`;
        meterFill.classList.toggle('empty', wl.current <= 0);
      } else if (meter) {
        meter.classList.add('hidden');
      }
    } else {
      icon.style.display = 'none';
      count.textContent = '';
      if (meter) meter.classList.add('hidden');
    }
  }

  render(): void {
    for (let i = 0; i < QUICKBAR_SIZE; i++) {
      this.renderSlot(this.quickbarSlotEls[i], i, true);
    }
    for (let i = 0; i < this.modalSlotEls.length; i++) {
      this.renderSlot(this.modalSlotEls[i], i, false);
    }

    const sel = this.inventory.getSelectedEntry();
    if (sel) {
      if (sel.stack.itemId === 'watering_can' && this.getWaterLevel) {
        const wl = this.getWaterLevel();
        this.activeLabelEl.textContent =
          wl.current > 0
            ? `${sel.def.name} (${wl.current}/${wl.max} Water)`
            : `${sel.def.name} (Empty — Refill at Pond)`;
      } else {
        const qty = sel.stack.count > 1 ? ` ×${sel.stack.count}` : '';
        this.activeLabelEl.textContent = `${sel.def.name}${qty}`;
      }
      this.activeLabelEl.style.opacity = '1';
    } else {
      this.activeLabelEl.textContent = 'Empty Hand';
      this.activeLabelEl.style.opacity = '0.68';
    }

    const unlockedPack = this.inventory.unlockedBackpackRows * BACKPACK_COLS;
    const totalPack = MAX_BACKPACK_ROWS * BACKPACK_COLS;
    this.capacityBadgeEl.textContent = `${unlockedPack} / ${totalPack} Backpack Slots Unlocked (Upgradeable)`;

    if (this.getArmorSummary) {
      const s = this.getArmorSummary();
      const armorDef = s.armorId ? getItemDef(s.armorId) : null;
      this.equipBarEl.style.display = 'flex';
      this.equipBarEl.innerHTML = `
        <div class="inv-armor-slot">
          <span class="inv-equip-lbl">ARMOR:</span>
          ${
            armorDef
              ? `<img src="${armorDef.iconPath}" alt="" /><strong>${armorDef.name}</strong><small>+${armorDef.bonusMaxHp ?? 0} HP · ${armorDef.defense ?? 0}% DEF</small><button type="button" class="pixel-btn inv-unequip-btn" id="inv-unequip-armor">Unequip</button>`
              : `<span class="inv-equip-empty">None Equipped (Right-click armor in pack)</span>`
          }
        </div>
        <div class="inv-equip-stats">
          <span>Max HP: <strong>${s.maxHp}</strong></span>
          <span>DEF: <strong>${s.totalDefensePct}%</strong></span>
          <span>Bonus ATK: <strong>+${s.bonusAttack}</strong></span>
        </div>
      `;
      const uneqBtn = this.equipBarEl.querySelector('#inv-unequip-armor') as HTMLButtonElement | null;
      if (uneqBtn) {
        uneqBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.onUnequipArmor?.();
        });
      }
    } else {
      this.equipBarEl.style.display = 'none';
    }
  }
}
