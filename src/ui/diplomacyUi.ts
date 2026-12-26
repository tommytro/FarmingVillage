import {
  CITY_TRADE_OFFERS,
  DIPLOMATIC_GIFTS,
  getEffectiveGiveCount,
  STANCE_RANK,
  type DiplomaticGiftDef,
  type DiplomacyManager,
  type DiplomaticStance,
} from '../sim/diplomacy';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef } from '../sim/items';
import type { StorageManager } from '../sim/storage';
import type { CityId } from '../sim/worldGen';

export interface DiplomacyUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  isInTown: () => boolean;
  isRaidActive: () => boolean;
  isCityDiscovered: (cityId: CityId) => boolean;
  onTradeExecuted: (message: string) => void;
  onGiftSent: (message: string) => void;
  onDeclareRivalry: (cityId: CityId) => void;
  onCallAlliedAid: (cityId: CityId) => void;
  onAmbushCaravan: (caravanId: string) => void;
  getTradeDiscountBonus?: () => number;
  onToast: (message: string) => void;
}

const STANCE_DIALOGUE: Record<DiplomaticStance, string> = {
  allied: '"Our banners fly beside yours, friend! Call on our Vanguard or trade at allied rates anytime."',
  friendly: '"Welcome back, neighbor. Your steady trade and defense of the roads have earned our trust."',
  neutral: '"State your business plainly. Fair barter builds good roads — and better friends."',
  hostile: '"We have no friendship for raiders or oathbreakers! Send peace reparations if you seek truce."',
};

/**
 * Charming Clear-Sky Highland 40 Diplomacy, Neighboring Cities & Barter Trade Hall Modal
 * (`K` hotkey, HUD `Diplo [K]` button, or `[E]` beside any City Envoy / Visiting Trade Caravan).
 */
export class DiplomacyUi {
  isOpen = false;

  private readonly diplomacy: DiplomacyManager;
  private readonly inventory: PlayerInventory;
  private readonly storage: StorageManager;
  private readonly callbacks: DiplomacyUiCallbacks;

  private readonly backdropEl: HTMLElement;
  private readonly metaEl: HTMLElement;
  private readonly cityListEl: HTMLElement;
  private readonly detailEl: HTMLElement;

  private selectedCityId: CityId = 'oakhaven';
  private activeCaravanId: string | null = null;

  constructor(
    root: HTMLElement,
    diplomacy: DiplomacyManager,
    inventory: PlayerInventory,
    storage: StorageManager,
    callbacks: DiplomacyUiCallbacks,
  ) {
    this.diplomacy = diplomacy;
    this.inventory = inventory;
    this.storage = storage;
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'inv-modal-backdrop hidden';
    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.close();
    });

    const card = document.createElement('div');
    card.className = 'pixel-panel diplo-modal-card';

    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    const titleWrap = document.createElement('div');
    titleWrap.innerHTML = `<div class="inv-modal-title">Highland Diplomacy &amp; Trade Hall</div>`;
    this.metaEl = document.createElement('div');
    this.metaEl.className = 'inv-capacity-badge';
    titleWrap.appendChild(this.metaEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [K / Esc]';
    closeBtn.addEventListener('click', () => this.close());
    header.append(titleWrap, closeBtn);

    const body = document.createElement('div');
    body.className = 'diplo-body-grid';

    this.cityListEl = document.createElement('div');
    this.cityListEl.className = 'diplo-city-list';

    this.detailEl = document.createElement('div');
    this.detailEl.className = 'diplo-detail-col';

    body.append(this.cityListEl, this.detailEl);
    card.append(header, body);
    this.backdropEl.appendChild(card);
    root.appendChild(this.backdropEl);

    this.diplomacy.subscribe(() => {
      if (this.isOpen) this.render();
    });
    this.inventory.subscribe(() => {
      if (this.isOpen) this.render();
    });
    this.storage.subscribe(() => {
      if (this.isOpen) this.render();
    });
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  open(): void {
    this.activeCaravanId = null;
    const specs = this.diplomacy.getCitySpecs();
    if (specs.length > 0 && !specs.some((c) => c.id === this.selectedCityId)) {
      this.selectedCityId = specs[0].id;
    }
    this.isOpen = true;
    this.backdropEl.classList.remove('hidden');
    this.render();
    this.callbacks.onToggleOpen(true);
  }

  openForCity(cityId: CityId, caravanId?: string): void {
    this.selectedCityId = cityId;
    this.activeCaravanId = caravanId ?? null;
    this.isOpen = true;
    this.backdropEl.classList.remove('hidden');
    this.render();
    this.callbacks.onToggleOpen(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.activeCaravanId = null;
    this.backdropEl.classList.add('hidden');
    this.callbacks.onToggleOpen(false);
  }

  render(): void {
    const specs = this.diplomacy.getCitySpecs();
    const inTown = this.callbacks.isInTown();
    const raidActive = this.callbacks.isRaidActive();
    const activeCaravanCount = this.diplomacy.caravans.length;
    this.metaEl.textContent = `Cities: ${specs.length} · Active Caravans: ${activeCaravanCount} · Pulling from: ${inTown ? 'Pack + Town Chests' : 'Pack Only'}`;

    // Left Column: City Cards
    this.cityListEl.innerHTML = '';
    for (const city of specs) {
      const st = this.diplomacy.getCityState(city.id);
      const stance = this.diplomacy.getStance(city.id);
      const discovered = this.callbacks.isCityDiscovered(city.id);
      const pct = Math.round(((st.standing + 100) / 200) * 100);

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `diplo-city-card${city.id === this.selectedCityId ? ' selected' : ''}`;
      card.innerHTML = `
        <div class="diplo-city-top">
          <strong>${city.name}</strong>
          <span class="stance-pill stance-${stance}">${stance.toUpperCase()}</span>
        </div>
        <div class="diplo-city-sub">${city.title}</div>
        <div class="diplo-city-meta">
          <span>${city.compassLabel}${discovered ? ' · Discovered' : ' · Unexplored'}</span>
          <strong>${st.standing >= 0 ? `+${st.standing}` : st.standing}</strong>
        </div>
        <div class="diplo-standing-track">
          <div class="diplo-standing-fill stance-${stance}" style="width:${pct}%"></div>
        </div>
      `;
      card.addEventListener('click', () => {
        this.selectedCityId = city.id;
        this.activeCaravanId = null;
        this.render();
      });
      this.cityListEl.appendChild(card);
    }

    // Right Column: Selected City Detail
    const city = this.diplomacy.getCitySpec(this.selectedCityId) ?? specs[0];
    this.detailEl.innerHTML = '';
    if (!city) {
      this.detailEl.innerHTML = `<div class="village-empty-note">No neighboring cities found in this world.</div>`;
      return;
    }

    const st = this.diplomacy.getCityState(city.id);
    const stance = this.diplomacy.getStance(city.id);
    const portrait =
      city.envoyGender === 'female' ? '/assets/sprites/villager_female_se.png' : '/assets/sprites/villager_male_se.png';

    // Envoy Header Card
    const envoyBox = document.createElement('div');
    envoyBox.className = 'diplo-envoy-box';
    envoyBox.innerHTML = `
      <div class="villager-portrait-box">
        <img class="village-portrait-sm" src="${portrait}" alt="${city.envoyName}" />
      </div>
      <div class="diplo-envoy-text">
        <div class="village-roster-name-row">
          <strong>${city.envoyName}</strong>
          <span class="inv-cat-tag">${city.name} Envoy</span>
          <span class="stance-pill stance-${stance}">${stance.toUpperCase()} (${st.standing >= 0 ? `+${st.standing}` : st.standing})</span>
        </div>
        <div class="diplo-dialogue">${STANCE_DIALOGUE[stance]}</div>
      </div>
    `;
    this.detailEl.appendChild(envoyBox);

    // Optional Caravan Road Actions Strip
    const caravan = this.activeCaravanId
      ? this.diplomacy.caravans.find((c) => c.id === this.activeCaravanId && c.cityId === city.id)
      : undefined;
    if (caravan) {
      const cargoHtml = caravan.cargo
        .map((it) => `${it.count}× ${getItemDef(it.itemId).name}`)
        .join(' · ');
      const cBox = document.createElement('div');
      cBox.className = 'diplo-caravan-box';
      cBox.innerHTML = `
        <div>
          <strong>📦 Visiting ${caravan.cityName} Trade Caravan</strong>
          <div class="diplo-city-sub">Cargo: ${cargoHtml}</div>
        </div>
      `;
      const ambushBtn = document.createElement('button');
      ambushBtn.type = 'button';
      ambushBtn.className = 'pixel-btn bld-btn-danger';
      ambushBtn.textContent = 'Ambush Caravan (-45)';
      ambushBtn.addEventListener('click', () => {
        this.callbacks.onAmbushCaravan(caravan.id);
        this.activeCaravanId = null;
        this.close();
      });
      cBox.appendChild(ambushBtn);
      this.detailEl.appendChild(cBox);
    }

    // Diplomatic Actions (Gifts / Peace Reparations / Allied Aid / Declare Rivalry)
    const actionsLabel = document.createElement('div');
    actionsLabel.className = 'inv-section-label';
    actionsLabel.textContent =
      stance === 'hostile'
        ? 'Peace Reparations & Diplomacy'
        : 'Diplomatic Gifts & Alliance Actions';
    this.detailEl.appendChild(actionsLabel);

    const giftRow = document.createElement('div');
    giftRow.className = 'diplo-actions-row';
    for (const gift of DIPLOMATIC_GIFTS) {
      const def = getItemDef(gift.itemId);
      const have = this.storage.getAvailableCount(gift.itemId, this.inventory, inTown);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pixel-btn';
      btn.disabled = have < gift.count;
      btn.innerHTML = `<img class="diplo-mini-icon" src="${def.iconPath}" alt="" /> ${gift.count} ${def.name} (+${gift.standingGain})`;
      btn.title = `${gift.label} — costs ${gift.count} ${def.name} (have ${have})`;
      btn.addEventListener('click', () => {
        const res = this.diplomacy.sendGift(
          city.id,
          gift.id as DiplomaticGiftDef['id'],
          this.inventory,
          this.storage,
          inTown,
        );
        this.callbacks.onGiftSent(res.message);
      });
      giftRow.appendChild(btn);
    }
    this.detailEl.appendChild(giftRow);

    const stanceRow = document.createElement('div');
    stanceRow.className = 'diplo-actions-row';
    const aidBtn = document.createElement('button');
    aidBtn.type = 'button';
    aidBtn.className = `pixel-btn${stance === 'allied' && st.alliedAidCooldownSec <= 0 ? ' village-primary-btn' : ''}`;
    aidBtn.disabled = stance !== 'allied' || st.alliedAidCooldownSec > 0;
    aidBtn.textContent =
      stance !== 'allied'
        ? 'Allied Aid (Requires Allied 60+)'
        : st.alliedAidCooldownSec > 0
          ? `Allied Aid (${Math.ceil(st.alliedAidCooldownSec)}s)`
          : raidActive
            ? 'Call Allied Vanguard (2 Guards!)'
            : 'Request Allied Supply Cache';
    aidBtn.addEventListener('click', () => this.callbacks.onCallAlliedAid(city.id));
    stanceRow.appendChild(aidBtn);

    if (stance !== 'hostile') {
      const rivalBtn = document.createElement('button');
      rivalBtn.type = 'button';
      rivalBtn.className = 'pixel-btn bld-btn-danger';
      rivalBtn.textContent = 'Declare Rivalry (-45)';
      rivalBtn.addEventListener('click', () => this.callbacks.onDeclareRivalry(city.id));
      stanceRow.appendChild(rivalBtn);
    }
    this.detailEl.appendChild(stanceRow);

    // Barter Trade Hall
    const tradeLabel = document.createElement('div');
    tradeLabel.className = 'inv-section-label';
    tradeLabel.textContent =
      stance === 'allied'
        ? 'Barter Trade Hall (Allied -25% Cost Discount!)'
        : stance === 'friendly'
          ? 'Barter Trade Hall (Friendly -15% Cost Discount!)'
          : stance === 'hostile'
            ? 'Barter Trade Hall (Closed — Restore Peace First)'
            : 'Barter Trade Hall';
    this.detailEl.appendChild(tradeLabel);

    const tradeList = document.createElement('div');
    tradeList.className = 'diplo-trade-list';
    for (const offer of CITY_TRADE_OFFERS[city.id]) {
      const giveDef = getItemDef(offer.giveItem);
      const recDef = getItemDef(offer.receiveItem);
      const needCount = getEffectiveGiveCount(offer, stance, this.callbacks.getTradeDiscountBonus?.() ?? 0);
      const have = this.storage.getAvailableCount(offer.giveItem, this.inventory, inTown);
      const stanceOk = !offer.minStance || STANCE_RANK[stance] >= STANCE_RANK[offer.minStance];
      const canTrade = stance !== 'hostile' && stanceOk && have >= needCount;

      const row = document.createElement('div');
      row.className = `diplo-trade-row${!stanceOk || stance === 'hostile' ? ' locked' : ''}`;
      row.innerHTML = `
        <div class="diplo-trade-info">
          <div class="diplo-trade-title">
            <strong>${offer.label}</strong>
            <span class="diplo-gain-pill">+${offer.standingGain} Standing</span>
            ${offer.minStance ? `<span class="inv-cat-tag">${offer.minStance.toUpperCase()}+</span>` : ''}
          </div>
          <div class="diplo-trade-io">
            <span class="${have >= needCount ? 'have-ok' : 'have-short'}">
              <img class="diplo-mini-icon" src="${giveDef.iconPath}" alt="" /> ${needCount} ${giveDef.name}
            </span>
            <span>→</span>
            <span class="receive-col">
              <img class="diplo-mini-icon" src="${recDef.iconPath}" alt="" /> ${offer.receiveCount} ${recDef.name}
            </span>
          </div>
        </div>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pixel-btn${canTrade ? ' bld-btn-primary ready' : ''}`;
      btn.disabled = !canTrade;
      btn.textContent = stance === 'hostile' ? 'Hostile' : !stanceOk ? 'Locked' : 'Trade';
      btn.addEventListener('click', () => {
        const res = this.diplomacy.executeBarterTrade(
          city.id,
          offer.id,
          this.inventory,
          this.storage,
          inTown,
          this.callbacks.getTradeDiscountBonus?.() ?? 0,
        );
        this.callbacks.onTradeExecuted(res.message);
      });
      row.appendChild(btn);
      tradeList.appendChild(row);
    }
    this.detailEl.appendChild(tradeList);
  }
}
