import { BUILDING_DEFS, isDefenseBuilding, type BuildingDefId, type BuildingFacing } from '../sim/buildings';
import { getItemDef } from '../sim/items';

export interface BuildMenuCallbacks {
  onToggleMenuOpen: (open: boolean) => void;
  onSelectBlueprint: (defId: BuildingDefId) => void;
  onRotatePlacement: () => void;
  onCancelPlacement: () => void;
}

const BLUEPRINT_THUMBNAILS: Partial<Record<BuildingDefId, string>> = {
  small_house: '/assets/sprites/cottage_tier1.png',
  timber_longhouse: '/assets/sprites/timber_longhouse.png',
  workbench: '/assets/sprites/workbench.png',
  blacksmith_forge: '/assets/sprites/blacksmith_forge.png',
  infirmary: '/assets/sprites/infirmary.png',
  granary: '/assets/sprites/granary.png',
  market_chest: '/assets/sprites/market_chest.png',
  trade_cart: '/assets/sprites/trade_cart.png',
  trade_ship: '/assets/sprites/trade_ship_se.png',
  chicken_coop: '/assets/sprites/chicken_coop.png',
  livestock_barn: '/assets/sprites/livestock_barn.png',
  horse_stable: '/assets/sprites/horse_stable.png',
  beehive: '/assets/sprites/beehive.png',
  waystone: '/assets/sprites/waystone_active.png',
  paved_road: '/assets/icons/icon_stone.png',
  lake_dock: '/assets/sprites/lake_dock.png',
  palisade_wall: '/assets/sprites/palisade_wall.png',
  palisade_gate: '/assets/sprites/bandit_gate_closed.png',
  stone_wall: '/assets/sprites/stone_fort_wall.png',
  stone_gate: '/assets/sprites/stone_gate_closed.png',
  watchtower: '/assets/sprites/watchtower.png',
  ballista_tower: '/assets/sprites/ballista_tower.png',
  spike_trap: '/assets/sprites/spike_trap.png',
  guard_post: '/assets/sprites/guard_post.png',
};

/**
 * Charming Highland Pixel-Art Build Menu (`B` key or `BUILD` button beside `BAG`)
 * + Live Grid Placement HUD Banner (`[R] Rotate SE/SW`, `[LMB] Place`, `[Esc/RMB] Cancel`).
 */
export class BuildMenuUi {
  isMenuOpen = false;
  isPlacing = false;

  private readonly callbacks: BuildMenuCallbacks;
  private readonly backdropEl: HTMLElement;
  private readonly bannerEl: HTMLElement;
  private readonly bannerTitleEl: HTMLElement;
  private readonly bannerFacingEl: HTMLElement;
  private readonly bannerStatusEl: HTMLElement;

  constructor(root: HTMLElement, callbacks: BuildMenuCallbacks) {
    this.callbacks = callbacks;

    // 1. Build Menu Blueprint Catalog Modal
    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'inv-modal-backdrop hidden';
    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.setMenuOpen(false);
    });

    const card = document.createElement('div');
    card.className = 'pixel-panel bld-menu-card';

    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    header.innerHTML = `
      <div>
        <div class="inv-modal-title">Village Build Plans</div>
        <div class="inv-capacity-badge">Place plans on open ground near you · Press R to rotate doorway (SE / SW)</div>
      </div>
    `;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [Esc]';
    closeBtn.addEventListener('click', () => this.setMenuOpen(false));
    header.appendChild(closeBtn);

    const listEl = document.createElement('div');
    listEl.className = 'bld-catalog-grid';

    for (const def of Object.values(BUILDING_DEFS)) {
      if (!def.placeableOnGrid) continue;
      const t1 = def.tiers[1] ?? def.tiers[0];
      const thumb = BLUEPRINT_THUMBNAILS[def.id] ?? '';
      const costsHtml = (t1.upgradeCost ?? [])
        .map((r) => {
          const item = getItemDef(r.itemId);
          return `<span class="bld-cost-pill"><img src="${item.iconPath}" alt="" /> ${r.count} ${item.name}</span>`;
        })
        .join('');

      const tileCard = document.createElement('div');
      tileCard.className = 'bld-catalog-item';
      const isDef = isDefenseBuilding(def.id);
      const hpTag = isDef && t1.maxHp ? ` · ${t1.maxHp} HP` : '';
      const bedTag =
        t1.bedCapacity && t1.housingKind
          ? ` · ${t1.bedCapacity} ${t1.bedCapacity === 1 ? 'Bed' : 'Beds'} (${
              t1.housingKind === 'family_home'
                ? 'Family Home'
                : t1.housingKind === 'group_dwelling'
                  ? 'Group Dwelling'
                  : 'Shop Quarters'
            })`
          : '';
      const catTag = def.category.toUpperCase();
      tileCard.innerHTML = `
        <div class="bld-catalog-thumb">
          ${thumb ? `<img src="${thumb}" alt="${t1.name}" />` : ''}
        </div>
        <div class="bld-catalog-body">
          <div class="bld-catalog-head">
            <strong>${t1.name}</strong>
            <span class="inv-cat-tag${isDef ? ' bld-cat-defense' : ''}">${catTag} · ${t1.footprintTiles.w}×${t1.footprintTiles.h} · ${t1.buildWorkRequired ?? 15} Hits${hpTag}${bedTag}</span>
          </div>
          <div class="bld-desc">${t1.description}</div>
          <div class="bld-cost-row">${costsHtml}</div>
        </div>
      `;

      const placeBtn = document.createElement('button');
      placeBtn.type = 'button';
      placeBtn.className = 'pixel-btn bld-btn-primary ready bld-place-btn';
      placeBtn.textContent = 'Place Plan';
      placeBtn.addEventListener('click', () => {
        this.setMenuOpen(false);
        this.callbacks.onSelectBlueprint(def.id);
      });
      tileCard.appendChild(placeBtn);
      listEl.appendChild(tileCard);
    }

    const soonNote = document.createElement('div');
    soonNote.className = 'bld-soon-note';
    soonNote.textContent =
      'Upcoming Village Blueprints: Guard Barracks · Guild Hall';

    card.append(header, listEl, soonNote);
    this.backdropEl.appendChild(card);
    root.appendChild(this.backdropEl);

    // 2. Live Top-Center Grid Placement Mode Banner
    this.bannerEl = document.createElement('div');
    this.bannerEl.className = 'pixel-panel placement-banner hidden';

    this.bannerTitleEl = document.createElement('span');
    this.bannerTitleEl.className = 'placement-title';

    this.bannerFacingEl = document.createElement('span');
    this.bannerFacingEl.className = 'placement-facing';

    this.bannerStatusEl = document.createElement('span');
    this.bannerStatusEl.className = 'placement-status';

    const rotBtn = document.createElement('button');
    rotBtn.type = 'button';
    rotBtn.className = 'pixel-btn';
    rotBtn.innerHTML = `<span class="keycap">R</span> Rotate`;
    rotBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onRotatePlacement();
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'pixel-btn bld-btn-danger';
    cancelBtn.innerHTML = `<span class="keycap">Esc</span> Cancel`;
    cancelBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onCancelPlacement();
    });

    this.bannerEl.append(this.bannerTitleEl, this.bannerFacingEl, this.bannerStatusEl, rotBtn, cancelBtn);
    root.appendChild(this.bannerEl);
  }

  toggleMenu(): void {
    this.setMenuOpen(!this.isMenuOpen);
  }

  setMenuOpen(open: boolean): void {
    if (this.isMenuOpen === open) return;
    this.isMenuOpen = open;
    this.backdropEl.classList.toggle('hidden', !open);
    this.callbacks.onToggleMenuOpen(open);
  }

  setPlacementBanner(
    active: boolean,
    label = '',
    facing: BuildingFacing = 'SE',
    valid = false,
    statusText = '',
    isDefense = false,
  ): void {
    this.isPlacing = active;
    this.bannerEl.classList.toggle('hidden', !active);
    if (!active) return;
    this.bannerTitleEl.textContent = `Placing: ${label}`;
    this.bannerFacingEl.textContent = isDefense ? `Facing: ${facing}` : `Door: ${facing}`;
    this.bannerStatusEl.textContent = statusText;
    this.bannerStatusEl.classList.toggle('valid', valid);
    this.bannerStatusEl.classList.toggle('invalid', !valid);
  }
}
