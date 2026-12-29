import {
  canCraftRecipe,
  executeCraftRecipe,
  getRecipesForStation,
  type CraftingStationKind,
} from '../sim/crafting';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef } from '../sim/items';
import type { StorageManager } from '../sim/storage';

export interface CraftingUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  isInTown: () => boolean;
  onCrafted: (message: string) => void;
  onOpenInfirmaryCabinet?: (buildingId: string) => void;
  onOpenInfirmaryUpgrade?: (buildingId: string) => void;
  getUnlockedRecipes?: () => ReadonlySet<string>;
}

/**
 * Charming Clear-Sky Highland 40 Pixel-Art Crafting & Campfire Cooking Modal.
 * Displays recipes for the active station (Campfire vs. Craftsman's Workbench)
 * and shows live resource counts respecting Town Boundaries (`In Pack + Town Chests` vs. `Pack Only`).
 */
export class CraftingUi {
  isOpen = false;
  activeStation: CraftingStationKind | null = null;
  activeBuildingId: string | null = null;

  private readonly inventory: PlayerInventory;
  private readonly storage: StorageManager;
  private readonly callbacks: CraftingUiCallbacks;

  private readonly backdropEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly subEl: HTMLElement;
  private readonly infCabinetBtn: HTMLButtonElement;
  private readonly infUpgradeBtn: HTMLButtonElement;
  private readonly listEl: HTMLElement;

  constructor(
    root: HTMLElement,
    inventory: PlayerInventory,
    storage: StorageManager,
    callbacks: CraftingUiCallbacks,
  ) {
    this.inventory = inventory;
    this.storage = storage;
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'inv-modal-backdrop hidden';
    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.close();
    });

    const card = document.createElement('div');
    card.className = 'pixel-panel craft-modal-card';

    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    const titleWrap = document.createElement('div');
    this.titleEl = document.createElement('div');
    this.titleEl.className = 'inv-modal-title';
    this.subEl = document.createElement('div');
    this.subEl.className = 'inv-capacity-badge';
    titleWrap.append(this.titleEl, this.subEl);

    this.infCabinetBtn = document.createElement('button');
    this.infCabinetBtn.type = 'button';
    this.infCabinetBtn.className = 'pixel-btn hidden';
    this.infCabinetBtn.textContent = 'Medicine Cabinet';
    this.infCabinetBtn.addEventListener('click', () => {
      const bId = this.activeBuildingId;
      this.close();
      if (bId) this.callbacks.onOpenInfirmaryCabinet?.(bId);
    });

    this.infUpgradeBtn = document.createElement('button');
    this.infUpgradeBtn.type = 'button';
    this.infUpgradeBtn.className = 'pixel-btn hidden';
    this.infUpgradeBtn.textContent = 'Upgrade / Info';
    this.infUpgradeBtn.addEventListener('click', () => {
      const bId = this.activeBuildingId;
      this.close();
      if (bId) this.callbacks.onOpenInfirmaryUpgrade?.(bId);
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [Esc]';
    closeBtn.addEventListener('click', () => this.close());
    const btnGroup = document.createElement('div');
    btnGroup.style.display = 'flex';
    btnGroup.style.gap = '6px';
    btnGroup.append(this.infCabinetBtn, this.infUpgradeBtn, closeBtn);
    header.append(titleWrap, btnGroup);

    this.listEl = document.createElement('div');
    this.listEl.className = 'craft-recipe-list';

    card.append(header, this.listEl);
    this.backdropEl.appendChild(card);
    root.appendChild(this.backdropEl);

    this.inventory.subscribe(() => {
      if (this.isOpen) this.render();
    });
    this.storage.subscribe(() => {
      if (this.isOpen) this.render();
    });
  }

  openStation(station: CraftingStationKind, buildingId?: string): void {
    this.activeStation = station;
    this.activeBuildingId = buildingId ?? null;
    this.isOpen = true;
    this.backdropEl.classList.remove('hidden');
    this.callbacks.onToggleOpen(true);
    this.render();
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.activeStation = null;
    this.activeBuildingId = null;
    this.backdropEl.classList.add('hidden');
    this.callbacks.onToggleOpen(false);
  }

  private render(): void {
    if (!this.activeStation) return;
    const inTown = this.callbacks.isInTown();
    const isInf = this.activeStation === 'infirmary' && Boolean(this.activeBuildingId);
    this.infCabinetBtn.classList.toggle('hidden', !isInf);
    this.infUpgradeBtn.classList.toggle('hidden', !isInf);
    this.titleEl.textContent =
      this.activeStation === 'campfire'
        ? 'Campfire Cooking & Coal Smelting'
        : this.activeStation === 'forge'
          ? 'Blacksmith Forge — Bulk Smelting & Masterwork Gear'
          : this.activeStation === 'infirmary'
            ? 'Village Infirmary — Apothecary & Medicine Brewing'
            : "Craftsman's Workbench";
    this.subEl.textContent = inTown
      ? 'Inside Town Boundary · Pulls materials from Pack + Town Storage Chests'
      : 'Outside Town Boundary · Using items carried in your Pack only';

    const recipes = getRecipesForStation(this.activeStation);
    const unlocked = this.callbacks.getUnlockedRecipes?.();
    this.listEl.innerHTML = '';

    for (const recipe of recipes) {
      const outDef = getItemDef(recipe.outputItemId);
      const check = canCraftRecipe(recipe, this.inventory, this.storage, inTown, unlocked);

      const row = document.createElement('div');
      row.className = `craft-recipe-row${check.ok ? ' craftable' : ''}${check.locked ? ' is-locked' : ''}`;

      const iconWrap = document.createElement('div');
      iconWrap.className = 'craft-out-icon';
      iconWrap.innerHTML = `<img src="${outDef.iconPath}" alt="${outDef.name}" />`;

      const body = document.createElement('div');
      body.className = 'craft-recipe-body';

      const head = document.createElement('div');
      head.className = 'craft-recipe-head';
      head.innerHTML = `
        <strong>${outDef.name}${recipe.outputCount > 1 ? ` ×${recipe.outputCount}` : ''}</strong>
        <span class="inv-cat-tag">${check.locked ? 'Shrine Locked' : outDef.category}</span>
      `;

      const desc = document.createElement('div');
      desc.className = 'bld-desc';
      desc.textContent = recipe.summary;

      const ingRow = document.createElement('div');
      ingRow.className = 'bld-cost-row';
      for (const ing of recipe.ingredients) {
        const iDef = getItemDef(ing.itemId);
        const have = this.storage.getAvailableCount(ing.itemId, this.inventory, inTown);
        const met = have >= ing.count;
        const pill = document.createElement('span');
        pill.className = `bld-cost-pill ${met ? 'ing-met' : 'ing-missing'}`;
        pill.innerHTML = `<img src="${iDef.iconPath}" alt="" /> ${have}/${ing.count} ${iDef.name}`;
        ingRow.appendChild(pill);
      }

      body.append(head, desc, ingRow);

      const craftBtn = document.createElement('button');
      craftBtn.type = 'button';
      craftBtn.className = `pixel-btn bld-btn-primary craft-action-btn${check.ok ? ' ready' : ''}`;
      craftBtn.disabled = !check.ok;
      craftBtn.textContent = check.locked
        ? 'Shrine Locked'
        : recipe.specialAction === 'upgrade_backpack'
          ? check.ok
            ? 'Unlock Row'
            : check.reason === 'Backpack already at maximum capacity!'
              ? 'Maxed'
              : 'Need Mats'
          : check.ok
            ? this.activeStation === 'campfire'
              ? 'Cook / Smelt'
              : this.activeStation === 'forge'
                ? 'Forge'
                : this.activeStation === 'infirmary'
                  ? 'Brew'
                  : 'Craft'
            : 'Need Mats';
      craftBtn.addEventListener('click', () => {
        const res = executeCraftRecipe(recipe, this.inventory, this.storage, inTown, unlocked);
        this.callbacks.onCrafted(res.message);
        this.render();
      });

      row.append(iconWrap, body, craftBtn);
      this.listEl.appendChild(row);
    }
  }
}
