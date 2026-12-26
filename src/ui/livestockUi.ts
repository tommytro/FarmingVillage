import type { BuildingManager } from '../sim/buildings';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef } from '../sim/items';
import {
  LIVESTOCK_DEFS,
  type LivestockAssignment,
  type LivestockManager,
} from '../sim/livestock';
import type { StorageManager } from '../sim/storage';

export interface LivestockUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  isInTown: () => boolean;
  onFeedAnimal: (animalId: string) => void;
  onCollectProduce: (animalId: string) => void;
  onSetAssignment: (animalId: string, assignment: LivestockAssignment) => void;
  onOpenSaddlebags: (animalId: string) => void;
  onToggleMountHorse: (animalId: string) => void;
  onToast: (msg: string) => void;
}

/**
 * Barn & Livestock Manager Modal (`L` hotkey, HUD `Barn [L]` button, or `[E]` on any Coop/Barn/Stable).
 * Shows shelter capacities, Pack Donkey town-haul bonus, Trade Route bonuses, and per-animal controls.
 */
export class LivestockUi {
  isOpen = false;

  private readonly livestock: LivestockManager;
  private readonly buildings: BuildingManager;
  private readonly inventory: PlayerInventory;
  private readonly storage: StorageManager;
  private readonly callbacks: LivestockUiCallbacks;

  private readonly backdropEl: HTMLElement;
  private readonly metaEl: HTMLElement;
  private readonly summaryEl: HTMLElement;
  private readonly listEl: HTMLElement;

  constructor(
    root: HTMLElement,
    livestock: LivestockManager,
    buildings: BuildingManager,
    inventory: PlayerInventory,
    storage: StorageManager,
    callbacks: LivestockUiCallbacks,
  ) {
    this.livestock = livestock;
    this.buildings = buildings;
    this.inventory = inventory;
    this.storage = storage;
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'inv-modal-backdrop hidden';
    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.close();
    });

    const card = document.createElement('div');
    card.className = 'pixel-panel village-modal-card';
    card.style.maxWidth = '760px';

    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    const titleWrap = document.createElement('div');
    titleWrap.innerHTML = `<div class="inv-modal-title">Barn &amp; Livestock Manager</div>`;
    this.metaEl = document.createElement('div');
    this.metaEl.className = 'inv-capacity-badge';
    titleWrap.appendChild(this.metaEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [L / Esc]';
    closeBtn.addEventListener('click', () => this.close());
    header.append(titleWrap, closeBtn);

    this.summaryEl = document.createElement('div');
    this.summaryEl.className = 'diplo-caravan-box';

    this.listEl = document.createElement('div');
    this.listEl.className = 'village-roster-list';
    this.listEl.style.maxHeight = '52vh';
    this.listEl.style.overflowY = 'auto';

    card.append(header, this.summaryEl, this.listEl);
    this.backdropEl.appendChild(card);
    root.appendChild(this.backdropEl);

    this.livestock.subscribe(() => {
      if (this.isOpen) this.render();
    });
    this.buildings.subscribe(() => {
      if (this.isOpen) this.render();
    });
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  open(): void {
    this.isOpen = true;
    this.backdropEl.classList.remove('hidden');
    this.render();
    this.callbacks.onToggleOpen(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.backdropEl.classList.add('hidden');
    this.callbacks.onToggleOpen(false);
  }

  render(): void {
    const owned = this.livestock.getOwnedAnimals();
    const shelter = this.livestock.getShelterSummary(this.buildings);
    const haulBonus = this.livestock.getTownHaulBonus();
    const route = this.livestock.getTradeRouteBonuses();
    const inTown = this.callbacks.isInTown();

    this.metaEl.textContent = `Animals: ${owned.length} · Coop ${shelter.coop.used}/${shelter.coop.capacity} · Barn ${shelter.barn.used}/${shelter.barn.capacity} · Stable ${shelter.stable.used}/${shelter.stable.capacity}`;
    this.summaryEl.innerHTML = `
      <div>
        <strong>Town Hauling: +${haulBonus} items/trip</strong> (Pack Donkeys) ·
        <strong>Trade Routes: ${route.donkeys} Donkeys / ${route.horses} Horses</strong>
        (+${route.cargoBonusPct}% Cargo Payout · ${route.outgoingSpeedMult.toFixed(1)}× Outgoing Speed · Max ${route.maxLivestockPerDrive}/Drive)
      </div>
    `;

    this.listEl.innerHTML = '';
    if (owned.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'village-empty-note';
      empty.innerHTML = `
        <strong>No farm animals owned yet!</strong><br/>
        • Build a <strong>Chicken Coop</strong>, <strong>Livestock Barn</strong>, or <strong>Horse Stable</strong> (<code>B</code> Build Menu).<br/>
        • Tame wild herds in <strong>Pasture Glades</strong> (check <code>M</code> World Map) with Animal Feed or Wheat, or buy animals in <strong>Diplo [K]</strong>!
      `;
      this.listEl.appendChild(empty);
      return;
    }

    for (const a of owned) {
      const def = LIVESTOCK_DEFS[a.species];
      const inTransit = Boolean(a.inTransitCaravanId);
      const isMounted = this.livestock.mountedAnimalId === a.id;
      const feedAvailable = def.feeds.some((fid) => this.storage.getAvailableCount(fid, this.inventory, inTown) > 0);
      const card = document.createElement('div');
      card.className = 'village-roster-card';

      const statusBits = [
        `${def.label} (${a.lifeStage})`,
        `Hunger ${Math.round(a.hunger)}%`,
        `Happy ${Math.round(a.happiness)}%`,
        a.homeBuildingId ? `Sheltered (${def.shelterKind})` : 'Unsheltered',
      ];
      if (inTransit) statusBits.push('ON TRADE ROUTE');
      else if (isMounted) statusBits.push('MOUNTED');
      else if (a.produceReady && def.produceItem) statusBits.push(`${getItemDef(def.produceItem).name} READY!`);

      card.innerHTML = `
        <div class="village-roster-top">
          <div class="village-roster-main">
            <div class="village-roster-name-row">
              <strong>${a.name}</strong>
              <span class="inv-cat-tag">${def.shelterKind.toUpperCase()}</span>
              ${a.produceReady ? '<span class="diplo-gain-pill">PRODUCE READY</span>' : ''}
              ${isMounted ? '<span class="village-trait-pill">RIDING</span>' : ''}
            </div>
            <div class="village-roster-sub">${statusBits.join(' · ')}</div>
            <div class="village-duty-bar" data-aid="${a.id}"></div>
          </div>
          <div class="diplo-actions-row" data-act="${a.id}"></div>
        </div>
      `;

      const dutyBar = card.querySelector(`[data-aid="${a.id}"]`) as HTMLDivElement;
      const assignOpts: Array<{ id: LivestockAssignment; label: string }> = [
        { id: 'shelter', label: 'Shelter' },
        { id: 'follow_player', label: 'Follow Me' },
      ];
      if (def.townHaulBonus > 0) assignOpts.push({ id: 'town_haul', label: 'Town Haul (+2)' });
      if (def.routeCargoBonusPct > 0 || def.routeSpeedBonusPct > 0) {
        assignOpts.push({ id: 'trade_route', label: 'Trade Route' });
      }
      for (const opt of assignOpts) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `village-duty-btn${a.assignment === opt.id ? ' active' : ''}`;
        b.disabled = inTransit;
        b.textContent = opt.label;
        b.addEventListener('click', () => this.callbacks.onSetAssignment(a.id, opt.id));
        dutyBar.appendChild(b);
      }

      const actRow = card.querySelector(`[data-act="${a.id}"]`) as HTMLDivElement;
      if (a.produceReady && def.produceItem && !inTransit) {
        const colBtn = document.createElement('button');
        colBtn.type = 'button';
        colBtn.className = 'pixel-btn bld-btn-primary ready';
        colBtn.textContent = 'Collect';
        colBtn.addEventListener('click', () => this.callbacks.onCollectProduce(a.id));
        actRow.appendChild(colBtn);
      }
      const feedBtn = document.createElement('button');
      feedBtn.type = 'button';
      feedBtn.className = 'pixel-btn';
      feedBtn.disabled = inTransit || !feedAvailable;
      feedBtn.textContent = 'Feed';
      feedBtn.title = `Feeds: ${def.feeds.map((f) => getItemDef(f).name).join(', ')}`;
      feedBtn.addEventListener('click', () => this.callbacks.onFeedAnimal(a.id));
      actRow.appendChild(feedBtn);

      if (def.hasSaddlebag && !inTransit) {
        const bagBtn = document.createElement('button');
        bagBtn.type = 'button';
        bagBtn.className = 'pixel-btn';
        bagBtn.textContent = 'Saddlebags';
        bagBtn.addEventListener('click', () => this.callbacks.onOpenSaddlebags(a.id));
        actRow.appendChild(bagBtn);
      }
      if (def.canRide && a.lifeStage === 'adult' && !inTransit) {
        const rideBtn = document.createElement('button');
        rideBtn.type = 'button';
        rideBtn.className = `pixel-btn${isMounted ? ' bld-btn-danger' : ' village-primary-btn'}`;
        rideBtn.textContent = isMounted ? 'Dismount' : 'Mount';
        rideBtn.addEventListener('click', () => this.callbacks.onToggleMountHorse(a.id));
        actRow.appendChild(rideBtn);
      }

      this.listEl.appendChild(card);
    }
  }
}
