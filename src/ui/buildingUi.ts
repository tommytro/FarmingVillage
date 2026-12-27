import { BUILDING_DEFS, isDefenseBuilding, isDemolishableBuilding, type BuildingInstance, type BuildingManager } from '../sim/buildings';
import { BACKPACK_COLS, QUICKBAR_SIZE, type PlayerInventory } from '../sim/inventory';
import { getItemDef, type ItemId } from '../sim/items';
import type { StorageManager } from '../sim/storage';

export interface BuildingUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  onStartBuild: (buildingId: string) => void;
  onCancelRefund: (buildingId: string) => void;
  onRemovePlan: (buildingId: string) => void;
  onQuickRepair?: (buildingId: string) => void;
  onDemolishDefense?: (buildingId: string) => void;
  onDemolishBuilding?: (buildingId: string) => boolean | void;
  getDemolishLockReason?: (buildingId: string) => string | null;
  getHouseholdInfo?: (buildingId: string) => {
    isFamilyHome: boolean;
    isPlayerHome: boolean;
    canClaimAsPlayerHome: boolean;
    occupantsLabel: string;
    bedsLabel: string;
  } | null;
  onClaimPlayerHome?: (buildingId: string) => void;
  onToast: (message: string) => void;
  isInTown?: () => boolean;
}

/**
 * Charming Highland Pixel-Art Building Upgrade & Construction Modal.
 * Opens SIDE-BY-SIDE with the Player's Inventory (Quickbar + Backpack) so players can:
 * - Inspect required resources (`added / needed`) & unlocked tier perks
 * - Move items directly from Player Inventory into the building (1-click or select-and-drop)
 * - Use the per-row **Quick Add** button on each required resource
 * - Click **Start Build** once 100% supplied to raise scaffolding & begin Hammer construction!
 */
export class BuildingUi {
  isOpen = false;
  activeBuildingId: string | null = null;

  private readonly buildings: BuildingManager;
  private readonly inventory: PlayerInventory;
  private readonly storage: StorageManager | undefined;
  private readonly callbacks: BuildingUiCallbacks;

  private readonly backdropEl: HTMLElement;
  private readonly headerTitleEl: HTMLElement;
  private readonly headerSubEl: HTMLElement;
  private readonly leftBodyEl: HTMLElement;
  private readonly rightInvEl: HTMLElement;

  private selectedInvSlot: number | null = null;

  constructor(
    root: HTMLElement,
    buildings: BuildingManager,
    inventory: PlayerInventory,
    callbacks: BuildingUiCallbacks,
    storage?: StorageManager,
  ) {
    this.buildings = buildings;
    this.inventory = inventory;
    this.storage = storage;
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'inv-modal-backdrop bld-modal-backdrop hidden';
    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.close();
    });

    const card = document.createElement('div');
    card.className = 'pixel-panel bld-modal-card';

    // Top Header Bar
    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    const titleWrap = document.createElement('div');
    this.headerTitleEl = document.createElement('div');
    this.headerTitleEl.className = 'inv-modal-title';
    this.headerSubEl = document.createElement('div');
    this.headerSubEl.className = 'inv-capacity-badge';
    titleWrap.append(this.headerTitleEl, this.headerSubEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [Esc]';
    closeBtn.addEventListener('click', () => this.close());
    header.append(titleWrap, closeBtn);

    // Dual-column layout: Building Upgrade Panel (Left) + Player Inventory (Right)
    const columns = document.createElement('div');
    columns.className = 'bld-columns';

    this.leftBodyEl = document.createElement('div');
    this.leftBodyEl.className = 'bld-left-col';

    this.rightInvEl = document.createElement('div');
    this.rightInvEl.className = 'bld-right-col';

    columns.append(this.leftBodyEl, this.rightInvEl);
    card.append(header, columns);
    this.backdropEl.appendChild(card);
    root.appendChild(this.backdropEl);

    this.buildings.subscribe(() => {
      if (this.isOpen) this.render();
    });
    this.inventory.subscribe(() => {
      if (this.isOpen) this.render();
    });
    this.storage?.subscribe(() => {
      if (this.isOpen) this.render();
    });
  }

  openFor(buildingId: string): void {
    const inst = this.buildings.get(buildingId);
    if (!inst) return;
    this.activeBuildingId = buildingId;
    this.selectedInvSlot = null;
    this.isOpen = true;
    this.backdropEl.classList.remove('hidden');
    this.callbacks.onToggleOpen(true);
    this.render();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.activeBuildingId = null;
    this.selectedInvSlot = null;
    this.backdropEl.classList.add('hidden');
    this.callbacks.onToggleOpen(false);
  }

  private getNeededItemSet(inst: BuildingInstance): Set<ItemId> {
    const set = new Set<ItemId>();
    const next = this.buildings.getNextTierDef(inst);
    if (!next?.upgradeCost || inst.state === 'building') return set;
    for (const req of next.upgradeCost) {
      if (this.buildings.getRemainingCount(inst, req.itemId) > 0) {
        set.add(req.itemId);
      }
    }
    return set;
  }

  private handleInventorySlotClick(inst: BuildingInstance, slotIdx: number): void {
    const stack = this.inventory.slots[slotIdx];
    if (!stack || !this.inventory.isSlotUnlocked(slotIdx)) return;

    if (inst.state === 'building') {
      this.callbacks.onToast("Construction is underway — equip Builder's Hammer (Key 4) and strike the site!");
      return;
    }

    const needed = this.buildings.getRemainingCount(inst, stack.itemId);
    if (needed > 0) {
      // Effortless 1-click transfer from Player Inventory directly into the building's material requirements!
      const res = this.buildings.depositFromInventorySlot(inst.id, slotIdx, this.inventory);
      if (res) {
        this.selectedInvSlot = null;
        this.callbacks.onToast(`Added +${res.added} ${getItemDef(res.itemId).name} to build site.`);
      }
      return;
    }

    // Highlight slot if user clicked a non-matching item so they get crisp feedback
    this.selectedInvSlot = this.selectedInvSlot === slotIdx ? null : slotIdx;
    this.callbacks.onToast(`${getItemDef(stack.itemId).name} isn't needed for this upgrade right now.`);
    this.render();
  }

  private render(): void {
    if (!this.activeBuildingId) return;
    const inst = this.buildings.get(this.activeBuildingId);
    if (!inst) return;

    const cur = this.buildings.getCurrentTierDef(inst);
    const next = this.buildings.getNextTierDef(inst);
    const neededSet = this.getNeededItemSet(inst);

    this.headerTitleEl.textContent = next ? `${cur.name} → ${next.name}` : cur.name;
    this.headerSubEl.textContent =
      inst.state === 'building'
        ? `Under Construction · Strike with Builder's Hammer (${inst.workDone} / ${inst.workRequired} hits)`
        : next
          ? `Tier ${cur.tier} → Tier ${next.tier} Upgrade · Footprint ${cur.footprintTiles.w}×${cur.footprintTiles.h} → ${next.footprintTiles.w}×${next.footprintTiles.h} tiles`
          : `Max Tier Reached (Tier ${cur.tier}) · Footprint ${cur.footprintTiles.w}×${cur.footprintTiles.h} tiles`;

    this.renderLeftPanel(inst);
    this.renderRightInventory(inst, neededSet);
  }

  private renderLeftPanel(inst: BuildingInstance): void {
    const cur = this.buildings.getCurrentTierDef(inst);
    const next = this.buildings.getNextTierDef(inst);
    this.leftBodyEl.innerHTML = '';

    // 1. Building Summary & Perks
    const infoBox = document.createElement('div');
    infoBox.className = 'bld-info-box';
    const targetDef = next ?? cur;
    infoBox.innerHTML = `
      <div class="bld-desc">${targetDef.description}</div>
      <ul class="bld-perks">
        ${targetDef.perks.map((p) => `<li>${p}</li>`).join('')}
      </ul>
    `;
    this.leftBodyEl.appendChild(infoBox);

    // 1.25 Household & Family Home Ownership Card (for active Small House / Family Homestead)
    const hh = this.callbacks.getHouseholdInfo?.(inst.id);
    if (hh && hh.isFamilyHome && inst.tier >= 1 && inst.state !== 'building' && inst.state !== 'supplying') {
      const hhBox = document.createElement('div');
      hhBox.className = 'bld-household-box';
      hhBox.innerHTML = `
        <div class="bld-prog-head">
          <span>${hh.isPlayerHome ? '★ YOUR FAMILY HOME' : 'HOUSEHOLD'}</span>
          <strong>${hh.bedsLabel}</strong>
        </div>
        <div class="bld-prog-hint">${hh.occupantsLabel}</div>
      `;
      if (hh.canClaimAsPlayerHome && !hh.isPlayerHome) {
        const claimBtn = document.createElement('button');
        claimBtn.type = 'button';
        claimBtn.className = 'pixel-btn bld-btn-primary ready';
        claimBtn.textContent = 'Claim as Your Family Home';
        claimBtn.addEventListener('click', () => {
          this.callbacks.onClaimPlayerHome?.(inst.id);
          this.render();
        });
        hhBox.appendChild(claimBtn);
      }
      this.leftBodyEl.appendChild(hhBox);
    }

    // 1.5 Structural Damage & Repair Card (shown when damaged or breached!)
    const curHp = this.buildings.getBuildingHp(inst);
    const maxHp = this.buildings.getBuildingMaxHp(inst);
    const isDamaged = inst.state === 'damaged' || (inst.tier >= 1 && inst.state !== 'building' && curHp < maxHp);
    if (isDamaged && maxHp > 0) {
      const hpPct = Math.round((curHp / maxHp) * 100);
      const isBreached = curHp <= 0;
      const inTown = this.callbacks.isInTown?.() ?? false;
      const repairMat: ItemId =
        inst.defId === 'stone_wall' || inst.defId === 'stone_gate' ? 'rough_stone' : 'timber_log';
      const repairDef = getItemDef(repairMat);
      const ownedMat = this.storage
        ? this.storage.getAvailableCount(repairMat, this.inventory, inTown)
        : this.inventory.getTotalCount(repairMat);

      const dmgBox = document.createElement('div');
      dmgBox.className = 'bld-damaged-box';
      dmgBox.innerHTML = `
        <div class="bld-prog-head">
          <span>${isBreached ? '⚠ BREACHED — Offline!' : '⚠ Structural Damage'}</span>
          <strong>${curHp} / ${maxHp} HP (${hpPct}%)</strong>
        </div>
        <div class="bld-prog-track"><div class="bld-prog-fill bld-damaged-fill" style="width:${hpPct}%"></div></div>
        <div class="bld-prog-hint">
          Strike with your <strong>Builder's Hammer (Key 4)</strong> to repair for free, assign <strong>Haul &amp; Build</strong> villagers, or Quick Repair below.
        </div>
      `;
      const repBtn = document.createElement('button');
      repBtn.type = 'button';
      repBtn.className = `pixel-btn bld-btn-primary${ownedMat > 0 ? ' ready' : ''}`;
      repBtn.disabled = ownedMat <= 0;
      repBtn.textContent =
        ownedMat > 0
          ? `Quick Repair (1 ${repairDef.name} → Full HP)`
          : `Need 1 ${repairDef.name} for Quick Repair`;
      repBtn.addEventListener('click', () => {
        this.callbacks.onQuickRepair?.(inst.id);
      });
      dmgBox.appendChild(repBtn);
      this.leftBodyEl.appendChild(dmgBox);
    }

    // 2. Active Hammering Progress View OR Supply Requirements View OR Maxed View
    if (inst.state === 'building' && next) {
      const pct = Math.min(100, Math.round((inst.workDone / Math.max(1, inst.workRequired)) * 100));
      const progBox = document.createElement('div');
      progBox.className = 'bld-progress-box';
      progBox.innerHTML = `
        <div class="bld-prog-head">
          <span>Active Construction</span>
          <strong>${inst.workDone} / ${inst.workRequired} Hammer Hits (${pct}%)</strong>
        </div>
        <div class="bld-prog-track"><div class="bld-prog-fill" style="width:${pct}%"></div></div>
        <div class="bld-prog-hint">
          Close this panel, equip your <strong>Builder's Hammer (Key 4)</strong>, and strike the scaffolding to build!
          <br/>Upgraded hammers increase build speed per hit.
        </div>
      `;
      this.leftBodyEl.appendChild(progBox);

      const actionRow = document.createElement('div');
      actionRow.className = 'bld-action-row';
      const resumeBtn = document.createElement('button');
      resumeBtn.type = 'button';
      resumeBtn.className = 'pixel-btn bld-btn-primary';
      resumeBtn.textContent = 'Back to Hammering';
      resumeBtn.addEventListener('click', () => this.close());

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'pixel-btn bld-btn-danger';
      cancelBtn.textContent = 'Cancel & Refund';
      cancelBtn.addEventListener('click', () => {
        this.callbacks.onCancelRefund(inst.id);
        this.close();
      });
      actionRow.append(resumeBtn, cancelBtn);
      this.leftBodyEl.appendChild(actionRow);
    } else if (next && next.upgradeCost) {
      const inTown = this.callbacks.isInTown?.() ?? false;
      const reqHeader = document.createElement('div');
      reqHeader.className = 'inv-section-label';
      reqHeader.textContent =
        this.storage && inTown
          ? 'Required Resources (Quick Add pulls from Pack + Town Chests)'
          : 'Required Resources (Click item in Inventory or press Quick Add)';
      this.leftBodyEl.appendChild(reqHeader);

      const listEl = document.createElement('div');
      listEl.className = 'bld-req-list';

      let hasAnyDelivered = false;
      for (const req of next.upgradeCost) {
        const def = getItemDef(req.itemId);
        const added = this.buildings.getDeliveredCount(inst, req.itemId);
        const remaining = Math.max(0, req.count - added);
        const owned = this.storage
          ? this.storage.getAvailableCount(req.itemId, this.inventory, inTown)
          : this.inventory.getTotalCount(req.itemId);
        const pct = Math.min(100, Math.round((added / req.count) * 100));
        if (added > 0) hasAnyDelivered = true;

        const row = document.createElement('div');
        row.className = `bld-req-row${remaining === 0 ? ' complete' : ''}`;
        row.title = remaining > 0 ? `Click to deposit ${def.name}` : `${def.name} requirement met`;

        // Allow dropping/clicking a selected inventory item straight onto the row
        row.addEventListener('click', (e) => {
          if ((e.target as HTMLElement).closest('button')) return;
          if (remaining <= 0) return;
          if (this.selectedInvSlot !== null) {
            const stack = this.inventory.slots[this.selectedInvSlot];
            if (stack && stack.itemId === req.itemId) {
              const res = this.buildings.depositFromInventorySlot(inst.id, this.selectedInvSlot, this.inventory);
              if (res) {
                this.selectedInvSlot = null;
                this.callbacks.onToast(`Added +${res.added} ${def.name}`);
                return;
              }
            }
          }
          const moved = this.buildings.quickDepositMaterial(
            inst.id,
            req.itemId,
            this.inventory,
            undefined,
            this.storage,
            inTown,
          );
          if (moved > 0) {
            this.callbacks.onToast(`Added +${moved} ${def.name}`);
          } else {
            this.callbacks.onToast(`Need ${remaining} more ${def.name} (gather wood/stone nearby!).`);
          }
        });

        const iconWrap = document.createElement('div');
        iconWrap.className = 'bld-req-icon';
        iconWrap.innerHTML = `<img src="${def.iconPath}" alt="${def.name}" />`;

        const mid = document.createElement('div');
        mid.className = 'bld-req-mid';
        mid.innerHTML = `
          <div class="bld-req-top">
            <span class="bld-req-name">${def.name}</span>
            <span class="bld-req-count">${added} / ${req.count}</span>
          </div>
          <div class="bld-req-bar"><div class="bld-req-bar-fill" style="width:${pct}%"></div></div>
        `;

        const quickBtn = document.createElement('button');
        quickBtn.type = 'button';
        quickBtn.className = 'pixel-btn bld-quick-btn';
        if (remaining === 0) {
          quickBtn.textContent = 'Ready';
          quickBtn.disabled = true;
        } else {
          quickBtn.textContent = owned > 0 ? `Quick Add (+${Math.min(remaining, owned)})` : 'Need More';
          quickBtn.disabled = owned <= 0;
          quickBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const moved = this.buildings.quickDepositMaterial(
              inst.id,
              req.itemId,
              this.inventory,
              undefined,
              this.storage,
              inTown,
            );
            if (moved > 0) {
              this.callbacks.onToast(`Added +${moved} ${def.name} to build site.`);
            }
          });
        }

        row.append(iconWrap, mid, quickBtn);
        listEl.appendChild(row);
      }
      this.leftBodyEl.appendChild(listEl);

      // Start Build + Optional Refund Controls
      const ready = this.buildings.isFullySupplied(inst);
      const workNeeded = next.buildWorkRequired ?? 12;
      const actionRow = document.createElement('div');
      actionRow.className = 'bld-action-row';

      const startBtn = document.createElement('button');
      startBtn.type = 'button';
      startBtn.className = `pixel-btn bld-btn-primary${ready ? ' ready' : ''}`;
      startBtn.disabled = !ready;
      startBtn.textContent = ready
        ? `Start Build (${workNeeded} Hammer Hits)`
        : `Add All Resources to Start Build`;
      startBtn.addEventListener('click', () => {
        if (!this.buildings.isFullySupplied(inst)) return;
        this.callbacks.onStartBuild(inst.id);
        this.close();
      });
      actionRow.appendChild(startBtn);

      const isPlacedPlan = inst.tier === 0 && BUILDING_DEFS[inst.defId].placeableOnGrid;
      if (isPlacedPlan) {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'pixel-btn bld-btn-danger';
        removeBtn.textContent = hasAnyDelivered ? 'Remove Plan & Refund' : 'Remove Plan';
        removeBtn.addEventListener('click', () => {
          this.callbacks.onRemovePlan(inst.id);
          this.close();
        });
        actionRow.appendChild(removeBtn);
      } else if (hasAnyDelivered) {
        const refundBtn = document.createElement('button');
        refundBtn.type = 'button';
        refundBtn.className = 'pixel-btn bld-btn-danger';
        refundBtn.textContent = 'Return Items';
        refundBtn.addEventListener('click', () => {
          this.callbacks.onCancelRefund(inst.id);
        });
        actionRow.appendChild(refundBtn);
      }
      this.leftBodyEl.appendChild(actionRow);
    } else {
      const lockReason = this.callbacks.getDemolishLockReason?.(inst.id) ?? null;
      const doneBox = document.createElement('div');
      doneBox.className = 'bld-max-box';
      if (inst.defId === 'trade_cart' && lockReason) {
        doneBox.textContent = `${cur.name} is currently in use (${curHp}/${maxHp} HP).`;
      } else if (isDefenseBuilding(inst.defId) || !cur.interiorId) {
        doneBox.textContent = `${cur.name} stands ready (${curHp}/${maxHp} HP).`;
      } else {
        doneBox.textContent = `${cur.name} is fully upgraded! Step inside to explore your expanded interior.`;
      }
      this.leftBodyEl.appendChild(doneBox);

      if (isDemolishableBuilding(inst.defId) && inst.tier >= 1) {
        const demRow = document.createElement('div');
        demRow.className = 'bld-action-row';
        const demBtn = document.createElement('button');
        demBtn.type = 'button';
        demBtn.className = 'pixel-btn bld-btn-danger';
        if (lockReason) {
          demBtn.disabled = true;
          demBtn.textContent = 'Demolish Locked (In Use)';
          demBtn.title = lockReason;
          demRow.appendChild(demBtn);
          this.leftBodyEl.appendChild(demRow);

          const lockHint = document.createElement('div');
          lockHint.className = 'bld-prog-hint';
          lockHint.textContent = lockReason;
          this.leftBodyEl.appendChild(lockHint);
        } else {
          demBtn.textContent = 'Demolish (50% Refund)';
          demBtn.addEventListener('click', () => {
            const result = this.callbacks.onDemolishBuilding
              ? this.callbacks.onDemolishBuilding(inst.id)
              : this.callbacks.onDemolishDefense?.(inst.id);
            if (result !== false) {
              this.close();
            }
          });
          demRow.appendChild(demBtn);
          this.leftBodyEl.appendChild(demRow);
        }
      }
    }

    // 3. Quick tip pointing to the Build Menu when viewing the starter Tent
    if (inst.defId === 'camp_tent') {
      const smallHouse = BUILDING_DEFS.small_house.tiers[1];
      const houseCard = document.createElement('div');
      houseCard.className = 'bld-plan-preview';
      const costSummary = (smallHouse.upgradeCost ?? [])
        .map((r) => `${r.count} ${getItemDef(r.itemId).name}`)
        .join(' · ');
      houseCard.innerHTML = `
        <div class="bld-plan-head">
          <strong>Small House Blueprint</strong>
          <span class="inv-cat-tag">Press B to Place on Grid</span>
        </div>
        <div class="bld-plan-meta">${costSummary} · ${smallHouse.buildWorkRequired} Hammer Hits</div>
      `;
      this.leftBodyEl.appendChild(houseCard);
    }
  }

  private renderRightInventory(inst: BuildingInstance, neededSet: Set<ItemId>): void {
    this.rightInvEl.innerHTML = '';

    const title = document.createElement('div');
    title.className = 'inv-section-label';
    title.textContent = 'Your Inventory (Click highlighted resources to deposit)';
    this.rightInvEl.appendChild(title);

    const buildGrid = (startIdx: number, count: number, label: string) => {
      const secLabel = document.createElement('div');
      secLabel.className = 'bld-sub-label';
      secLabel.textContent = label;
      this.rightInvEl.appendChild(secLabel);

      const grid = document.createElement('div');
      grid.className = 'bld-inv-grid';

      for (let i = startIdx; i < startIdx + count; i++) {
        const unlocked = this.inventory.isSlotUnlocked(i);
        const stack = this.inventory.slots[i];
        const isNeeded = unlocked && stack !== null && neededSet.has(stack.itemId);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `inv-slot bld-inv-slot${!unlocked ? ' locked' : ''}${isNeeded ? ' bld-needed' : ''}${this.selectedInvSlot === i ? ' grabbed' : ''}`;

        if (unlocked && stack) {
          const def = getItemDef(stack.itemId);
          btn.title = isNeeded ? `Click to deposit ${def.name} into building` : def.name;
          btn.innerHTML = `
            <img class="slot-icon" src="${def.iconPath}" alt="${def.name}" style="display:block" />
            <span class="slot-count">${stack.count > 1 ? stack.count : ''}</span>
          `;
          btn.addEventListener('click', () => this.handleInventorySlotClick(inst, i));
        } else if (!unlocked) {
          btn.innerHTML = `<span class="slot-lock">LOCK</span>`;
          btn.disabled = true;
        }
        grid.appendChild(btn);
      }
      this.rightInvEl.appendChild(grid);
    };

    buildGrid(0, QUICKBAR_SIZE, 'Quickbar (1–9)');
    buildGrid(QUICKBAR_SIZE, this.inventory.unlockedBackpackRows * BACKPACK_COLS, 'Backpack');
  }
}
