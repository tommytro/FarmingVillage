import {
  getActiveMarketBuildings,
  getActiveOceanDockBuildings,
  getActiveTradeCartBuildings,
  getActiveTradeShipBuildings,
  type BuildingManager,
} from '../sim/buildings';
import {
  DIPLOMATIC_GIFTS,
  type DiplomaticGiftDef,
  type DiplomacyManager,
  type DiplomaticStance,
  type RouteDangerSummary,
} from '../sim/diplomacy';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef, type ItemId } from '../sim/items';
import {
  LIVESTOCK_DEFS,
  LIVESTOCK_SPECIES_LIST,
  type LivestockManager,
  type LivestockSpecies,
} from '../sim/livestock';
import type { PlayerStats } from '../sim/playerStats';
import type { StorageManager } from '../sim/storage';
import {
  getCityAvailableForTrade,
  getCityBottlenecks,
  getPlayerBuyRequestRemaining,
  getRequestRemaining,
  TRADABLE_MARKET_ITEMS,
  VAST_SUPPLY_PLAYER_THRESHOLD,
} from '../sim/tradeEconomy';
import type { CityId } from '../sim/worldGen';

export type DiplomacyTabId = 'market' | 'requests' | 'ledger' | 'diplomacy';

export interface DiplomacyUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  isInTown: () => boolean;
  isRaidActive: () => boolean;
  isCityDiscovered: (cityId: CityId) => boolean;
  onFirstContact?: (cityId: CityId, source: 'player' | 'town_scout' | 'city_scout' | 'envoy') => void;
  onTradeExecuted: (message: string) => void;
  onGiftSent: (message: string) => void;
  onDeclareRivalry: (cityId: CityId) => void;
  onCallAlliedAid: (cityId: CityId) => void;
  onAmbushCaravan: (caravanId: string) => void;
  getTradeDiscountBonus?: () => number;
  getLivestockManager?: () => LivestockManager;
  getBuildingsManager?: () => BuildingManager;
  getPlayerStats?: () => PlayerStats;
  getTraderCount?: () => number;
  getAvailableHandPushers?: () => number;
  getAvailableEscortCount?: () => number;
  getRouteDangerSummary?: () => RouteDangerSummary;
  getVillagerStageLabel?: (villagerId: string) => string;
  onCancelTradeOrder?: (orderId: string) => void;
  onBuyLivestock?: (cityId: CityId, species: LivestockSpecies) => void;
  onSellLivestockLive?: (cityId: CityId, animalId: string) => void;
  onDispatchVillageCaravan?: (cityId: CityId, animalIds: string[], requestedEscorts?: number) => void;
  isPlayerNearCityOrCaravan?: (cityId: CityId) => boolean;
  isOceanTile?: (tx: number, ty: number) => boolean;
  onToast: (message: string) => void;
}

const STANCE_DIALOGUE: Record<DiplomaticStance, string> = {
  allied: '"Our banners fly beside yours, friend! Call on our Vanguard or trade from our surplus anytime."',
  friendly: '"Welcome back, neighbor. Your steady trade and defense of the roads have earned our trust."',
  neutral: '"State your business plainly. Fair scarcity pricing builds honest roads between our towns."',
  hostile: '"We have no friendship for raiders or oathbreakers! Send peace reparations if you seek truce."',
};

/**
 * Charming Clear-Sky Highland 40 3-Tab Market Exchange, City Requests & Diplomacy Hall (`[K]`):
 *  - Tab 1: **Market Exchange** (request real surplus goods from neighboring cities, priced purely by scarcity)
 *  - Tab 2: **City Requests & Market Chest** (fulfill real city requests with NPC-loaded Trade Carts + stocking rules)
 *  - Tab 3: **Diplomacy & Livestock** (envoys, real city warehouse inspector, gifts, allied aid, surplus caravans, livestock)
 */
export class DiplomacyUi {
  isOpen = false;

  private readonly diplomacy: DiplomacyManager;
  private readonly inventory: PlayerInventory;
  private readonly storage: StorageManager;
  private readonly callbacks: DiplomacyUiCallbacks;

  private readonly backdropEl: HTMLElement;
  private readonly metaEl: HTMLElement;
  private readonly tabsEl: HTMLElement;
  private readonly contentEl: HTMLElement;

  private activeTab: DiplomacyTabId = 'market';
  private selectedCityId: CityId = 'oakhaven';
  private activeCaravanId: string | null = null;
  private selectedSellIds = new Set<string>();
  private orderQtyByKey = new Map<string, number>();
  private buyReqItemId: ItemId = 'iron_ingot';
  private buyReqQty = 10;
  private buyReqMaxFee = 12;
  private directExportCityId: CityId = 'oakhaven';
  private directExportItemId: ItemId | null = null;
  private directExportQty = 5;
  private selectedEscortCount = 0;
  private barterOfferItemId: ItemId | null = null;
  private barterWantItemId: ItemId | null = null;
  private barterWantQty = 5;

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
    titleWrap.innerHTML = `<div class="inv-modal-title">Highland Market &amp; Diplomacy Hall</div>`;
    this.metaEl = document.createElement('div');
    this.metaEl.className = 'inv-capacity-badge';
    titleWrap.appendChild(this.metaEl);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [K / Esc]';
    closeBtn.addEventListener('click', () => this.close());
    header.append(titleWrap, closeBtn);

    this.tabsEl = document.createElement('div');
    this.tabsEl.className = 'diplo-tabs-bar';

    this.contentEl = document.createElement('div');
    this.contentEl.className = 'diplo-tab-content';

    card.append(header, this.tabsEl, this.contentEl);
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

  open(tab: DiplomacyTabId = 'market'): void {
    this.activeTab = tab;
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
    this.callbacks.onFirstContact?.(cityId, 'envoy');
    this.selectedCityId = cityId;
    this.activeCaravanId = caravanId ?? null;
    this.activeTab = 'diplomacy';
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

  private scarcityBadgeClass(label: string): string {
    switch (label) {
      case 'Vast Surplus':
        return 'scarcity-vast';
      case 'Abundant':
        return 'scarcity-abundant';
      case 'Balanced':
        return 'scarcity-balanced';
      case 'Tight':
        return 'scarcity-tight';
      case 'Scarce':
        return 'scarcity-scarce';
      default:
        return 'scarcity-critical';
    }
  }

  render(): void {
    const specs = this.diplomacy.getCitySpecs();
    const buildings = this.callbacks.getBuildingsManager?.();
    const livestock = this.callbacks.getLivestockManager?.();
    const playerStats = this.callbacks.getPlayerStats?.();
    const coins = playerStats?.coins ?? 0;
    const marketsBuilt = buildings ? getActiveMarketBuildings(buildings).length : 0;
    const cartsTotal = buildings ? getActiveTradeCartBuildings(buildings).length : 0;
    const cartsIdle = buildings ? this.diplomacy.getIdleTradeCartIds(buildings).length : 0;
    const shipsTotal = buildings ? getActiveTradeShipBuildings(buildings).length : 0;
    const shipsIdle = buildings ? this.diplomacy.getIdleTradeShipIds(buildings).length : 0;
    const oceanDocksBuilt =
      buildings && this.callbacks.isOceanTile
        ? getActiveOceanDockBuildings(buildings, this.callbacks.isOceanTile).length
        : 0;
    const draft = livestock?.getAvailableDraftAnimals() ?? { donkeys: [], horses: [] };
    const traderCount = this.callbacks.getTraderCount?.() ?? 0;
    const discoveredSpecs = specs.filter((s) => this.callbacks.isCityDiscovered(s.id));
    if (discoveredSpecs.length > 0 && !discoveredSpecs.some((s) => s.id === this.selectedCityId)) {
      this.selectedCityId = discoveredSpecs[0].id;
    }
    if (discoveredSpecs.length > 0 && !discoveredSpecs.some((s) => s.id === this.directExportCityId)) {
      this.directExportCityId = discoveredSpecs[0].id;
    }
    const visibleCaravans = this.diplomacy.caravans.filter(
      (c) => c.direction === 'outgoing' || this.callbacks.isCityDiscovered(c.cityId),
    );
    const visibleLedger = this.diplomacy.tradeLedger.filter((entry) => {
      if (discoveredSpecs.length === specs.length) return true;
      if (entry.kind === 'inter_city' && discoveredSpecs.length === 0) return false;
      if (entry.kind === 'inter_city') {
        return discoveredSpecs.some((s) => entry.summary.includes(s.name));
      }
      return true;
    });
    const openReqs = this.diplomacy.getOpenRequests().filter((r) => this.callbacks.isCityDiscovered(r.requesterCityId));

    this.metaEl.textContent =
      `Discovered: ${discoveredSpecs.length}/${specs.length} · Coins: ${coins} · Markets: ${marketsBuilt} · Carts: ${cartsIdle}/${cartsTotal} · Ships: ${shipsIdle}/${shipsTotal} (${oceanDocksBuilt} Ocean Dock${oceanDocksBuilt === 1 ? '' : 's'}) · Draft: ${draft.donkeys.length}D/${draft.horses.length}H · Traders: ${traderCount} · Active: ${visibleCaravans.length}`;

    // Tabs Bar
    this.tabsEl.innerHTML = '';
    const tabs: Array<{ id: DiplomacyTabId; label: string }> = [
      { id: 'market', label: 'Market Exchange' },
      { id: 'requests', label: `City Requests (${openReqs.length}) & Market Chest` },
      { id: 'ledger', label: `Trade Ledger (${visibleLedger.length})` },
      { id: 'diplomacy', label: 'Diplomacy & Barter' },
    ];
    for (const t of tabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `pixel-btn diplo-tab-btn${this.activeTab === t.id ? ' active' : ''}`;
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        this.activeTab = t.id;
        this.render();
      });
      this.tabsEl.appendChild(btn);
    }

    this.contentEl.innerHTML = '';
    if (specs.length === 0) {
      this.contentEl.innerHTML = `<div class="village-empty-note">No neighboring cities found in this world.</div>`;
      return;
    }

    if (this.activeTab === 'market') {
      this.renderMarketExchangeTab(discoveredSpecs, buildings, playerStats);
    } else if (this.activeTab === 'requests') {
      this.renderRequestsAndChestTab(discoveredSpecs, buildings, livestock);
    } else if (this.activeTab === 'ledger') {
      this.renderTradeLedgerTab(discoveredSpecs, visibleCaravans, visibleLedger);
    } else {
      this.renderDiplomacyTab(discoveredSpecs, specs.length, buildings, livestock, playerStats);
    }
  }

  private renderUnchartedBanner(totalCities: number): void {
    const box = document.createElement('div');
    box.className = 'diplo-warning-box';
    box.innerHTML = `
      <strong>Uncharted Frontier (0/${totalCities} Cities Discovered)</strong>
      <div class="diplo-city-sub" style="margin-top:4px;">
        No trade caravans will visit your town until first contact is made! Discover neighboring cities by:<br/>
        • Exploring outward along the frontier highways yourself<br/>
        • Assigning a villager to <strong>Scout</strong> duty in <strong>Town [V]</strong><br/>
        • Waiting for a <strong>City Military Scout</strong> patrolling the roads to spot your settlement
      </div>
    `;
    this.contentEl.appendChild(box);
  }

  private renderMarketExchangeTab(
    specs: ReturnType<DiplomacyManager['getCitySpecs']>,
    buildings: BuildingManager | undefined,
    playerStats: PlayerStats | undefined,
  ): void {
    if (specs.length === 0) {
      this.renderUnchartedBanner(this.diplomacy.getCitySpecs().length);
      return;
    }
    const marketsBuilt = buildings ? getActiveMarketBuildings(buildings).length : 0;
    if (marketsBuilt === 0) {
      const warn = document.createElement('div');
      warn.className = 'diplo-warning-box';
      warn.innerHTML = `<strong>Build a Market Depot Chest first!</strong> Open the Build Menu (<strong>B</strong>) and build a <strong>Market Depot Chest</strong> to receive deliveries requested from neighboring cities.`;
      this.contentEl.appendChild(warn);
    }

    // Standing Player Buy Requests (auto-fulfilled by cities once surplus <= maxUnitFee)
    const buyReqHead = document.createElement('div');
    buyReqHead.className = 'inv-section-label';
    buyReqHead.textContent = 'Standing Buy Requests (Cities deliver automatically when real surplus ≤ max fee)';
    this.contentEl.appendChild(buyReqHead);

    const formRow = document.createElement('div');
    formRow.className = 'diplo-caravan-box diplo-inline-form';

    const itemSel = document.createElement('select');
    itemSel.className = 'diplo-rule-select';
    for (const id of TRADABLE_MARKET_ITEMS) {
      const op = document.createElement('option');
      op.value = id;
      op.textContent = getItemDef(id).name;
      if (id === this.buyReqItemId) op.selected = true;
      itemSel.appendChild(op);
    }
    itemSel.addEventListener('change', () => {
      this.buyReqItemId = itemSel.value as ItemId;
    });

    const qtySel = document.createElement('select');
    qtySel.className = 'diplo-rule-select';
    for (const q of [5, 10, 20]) {
      const op = document.createElement('option');
      op.value = String(q);
      op.textContent = `${q} units`;
      if (q === this.buyReqQty) op.selected = true;
      qtySel.appendChild(op);
    }
    qtySel.addEventListener('change', () => {
      this.buyReqQty = Number(qtySel.value);
    });

    const feeSel = document.createElement('select');
    feeSel.className = 'diplo-rule-select';
    for (const f of [8, 12, 18, 25]) {
      const op = document.createElement('option');
      op.value = String(f);
      op.textContent = `Max ${f}c/ea`;
      if (f === this.buyReqMaxFee) op.selected = true;
      feeSel.appendChild(op);
    }
    feeSel.addEventListener('change', () => {
      this.buyReqMaxFee = Number(feeSel.value);
    });

    const postBtn = document.createElement('button');
    postBtn.type = 'button';
    postBtn.className = `pixel-btn${marketsBuilt > 0 ? ' village-primary-btn' : ''}`;
    postBtn.disabled = marketsBuilt === 0 || !buildings;
    postBtn.textContent = 'Post Buy Request';
    postBtn.addEventListener('click', () => {
      if (!buildings) return;
      const res = this.diplomacy.postPlayerBuyRequest(this.buyReqItemId, this.buyReqQty, this.buyReqMaxFee, buildings);
      this.callbacks.onTradeExecuted(res.message);
    });

    formRow.append(itemSel, qtySel, feeSel, postBtn);
    this.contentEl.appendChild(formRow);

    const openBuyReqs = this.diplomacy.getOpenPlayerBuyRequests();
    if (openBuyReqs.length > 0) {
      const bList = document.createElement('div');
      bList.className = 'diplo-trade-list';
      for (const req of openBuyReqs) {
        const def = getItemDef(req.itemId);
        const rem = getPlayerBuyRequestRemaining(req);
        const row = document.createElement('div');
        row.className = 'diplo-trade-row';
        row.innerHTML = `
          <div class="diplo-trade-info">
            <div class="diplo-trade-title">
              <img class="diplo-mini-icon" src="${def.iconPath}" alt="" />
              <strong>Want ${req.quantityRequested}× ${def.name} (max ${req.maxUnitFee}c/ea)</strong>
            </div>
            <div class="diplo-trade-io">
              <span>Fulfilled: ${req.quantityFulfilled} · In Transit: ${req.quantityInTransit} · Remaining: ${rem}</span>
            </div>
          </div>
        `;
        const cBtn = document.createElement('button');
        cBtn.type = 'button';
        cBtn.className = 'pixel-btn bld-btn-danger';
        cBtn.textContent = 'Cancel';
        cBtn.addEventListener('click', () => {
          this.diplomacy.cancelPlayerBuyRequest(req.id);
          this.callbacks.onToast(`Cancelled Buy Request for ${def.name}.`);
        });
        row.appendChild(cBtn);
        bList.appendChild(row);
      }
      this.contentEl.appendChild(bList);
    }

    const intro = document.createElement('div');
    intro.className = 'diplo-city-sub';
    intro.textContent =
      'Every listing below comes strictly from a city’s REAL surplus above reserve. Fees depend solely on scarcity (local surplus & regional demand) — never hardcoded rarity.';
    this.contentEl.appendChild(intro);

    const marketStock = buildings ? this.storage.getMarketStockCounts(buildings) : {};
    const discountBonus = this.callbacks.getTradeDiscountBonus?.() ?? 0;
    const list = document.createElement('div');
    list.className = 'diplo-trade-list';

    let offerCount = 0;
    for (const city of specs) {
      const stance = this.diplomacy.getStance(city.id);
      if (stance === 'hostile') continue;
      const eco = this.diplomacy.getCityEconomy(city.id);
      for (const itemId of TRADABLE_MARKET_ITEMS) {
        const avail = getCityAvailableForTrade(eco, itemId);
        if (avail <= 0) continue;
        offerCount++;
        const def = getItemDef(itemId);
        const quote = this.diplomacy.quoteItem(itemId, city.id, 'buy_from_city', marketStock, discountBonus);
        const key = `${city.id}:${itemId}`;
        const curQty = Math.max(1, Math.min(avail, this.orderQtyByKey.get(key) ?? Math.min(5, avail)));
        const totalFee = quote.unitFee * curQty;
        const canAfford = (playerStats?.coins ?? 0) >= totalFee && marketsBuilt > 0 && Boolean(buildings && playerStats);

        const row = document.createElement('div');
        row.className = 'diplo-trade-row';
        row.innerHTML = `
          <div class="diplo-trade-info">
            <div class="diplo-trade-title">
              <img class="diplo-mini-icon" src="${def.iconPath}" alt="" />
              <strong>${def.name}</strong>
              <span class="inv-cat-tag">${city.name}</span>
              <span class="scarcity-pill ${this.scarcityBadgeClass(quote.scarcityLabel)}" title="${quote.explanation}">${quote.scarcityLabel}</span>
            </div>
            <div class="diplo-trade-io">
              <span>Surplus: <strong>${avail}</strong></span>
              <span>Fee: <strong>${quote.unitFee}</strong> Coins/ea</span>
              <span class="diplo-city-sub" title="${quote.explanation}">(${quote.scarcityMult.toFixed(2)}×)</span>
            </div>
          </div>
        `;

        const controls = document.createElement('div');
        controls.className = 'diplo-qty-controls';
        for (const preset of [1, 5, 10]) {
          const val = Math.min(avail, preset);
          const qBtn = document.createElement('button');
          qBtn.type = 'button';
          qBtn.className = `pixel-btn diplo-qty-btn${curQty === val ? ' active' : ''}`;
          qBtn.textContent = `${val}`;
          qBtn.addEventListener('click', () => {
            this.orderQtyByKey.set(key, val);
            this.render();
          });
          controls.appendChild(qBtn);
        }
        const maxBtn = document.createElement('button');
        maxBtn.type = 'button';
        maxBtn.className = `pixel-btn diplo-qty-btn${curQty === avail ? ' active' : ''}`;
        maxBtn.textContent = 'Max';
        maxBtn.addEventListener('click', () => {
          this.orderQtyByKey.set(key, avail);
          this.render();
        });
        controls.appendChild(maxBtn);

        const reqBtn = document.createElement('button');
        reqBtn.type = 'button';
        reqBtn.className = `pixel-btn${canAfford ? ' bld-btn-primary ready' : ''}`;
        reqBtn.disabled = !canAfford;
        reqBtn.textContent = `Request (${totalFee}c)`;
        reqBtn.addEventListener('click', () => {
          if (!buildings || !playerStats) return;
          const res = this.diplomacy.requestGoodsFromCity(
            city.id,
            itemId,
            curQty,
            playerStats,
            buildings,
            this.storage,
            discountBonus,
          );
          this.callbacks.onTradeExecuted(res.message);
        });
        controls.appendChild(reqBtn);
        row.appendChild(controls);
        list.appendChild(row);
      }
    }

    if (offerCount === 0) {
      list.innerHTML = `<div class="village-empty-note">All cities are currently keeping their goods in reserve. Check back after their next production cycle!</div>`;
    }
    this.contentEl.appendChild(list);
  }

  private renderRequestsAndChestTab(
    discoveredSpecs: ReturnType<DiplomacyManager['getCitySpecs']>,
    buildings: BuildingManager | undefined,
    livestock: LivestockManager | undefined,
  ): void {
    if (discoveredSpecs.length === 0) {
      this.renderUnchartedBanner(this.diplomacy.getCitySpecs().length);
      return;
    }
    const marketsBuilt = buildings ? getActiveMarketBuildings(buildings).length : 0;
    const cartsTotal = buildings ? this.diplomacy.getTotalBuiltTradeCartCount(buildings) : 0;
    const cartsIdle = buildings ? this.diplomacy.getIdleTradeCartIds(buildings).length : 0;
    const shipsIdle = buildings ? this.diplomacy.getIdleTradeShipIds(buildings).length : 0;
    const oceanDocksBuilt =
      buildings && this.callbacks.isOceanTile
        ? getActiveOceanDockBuildings(buildings, this.callbacks.isOceanTile).length
        : 0;
    const marketStock = buildings ? this.storage.getMarketStockCounts(buildings) : {};
    const discountBonus = this.callbacks.getTradeDiscountBonus?.() ?? 0;
    const maxHandPushers = Math.max(1, this.callbacks.getAvailableHandPushers?.() ?? 1);
    const availableEscorts = this.callbacks.getAvailableEscortCount?.() ?? 0;
    const effectiveEscorts = Math.min(this.selectedEscortCount, availableEscorts);
    const danger = this.callbacks.getRouteDangerSummary?.();

    if (danger) {
      const riskBox = document.createElement('div');
      riskBox.className = danger.level === 'High' ? 'diplo-warning-box' : 'diplo-caravan-box';
      const hostileText = danger.hostileCityNames.length > 0 ? ` · Hostile: ${danger.hostileCityNames.join(', ')}` : '';
      riskBox.innerHTML = `<strong>Route Risk: ${danger.level}</strong> <span class="diplo-city-sub">(${danger.activeCampCount} active bandit camp${danger.activeCampCount === 1 ? '' : 's'}${hostileText}) — ${danger.note}</span>`;
      this.contentEl.appendChild(riskBox);
    }

    // Guard / Soldier Escort toggle strip (protects outgoing caravans against highway bandit ambushes!)
    const escortBar = document.createElement('div');
    escortBar.className = 'diplo-caravan-box diplo-inline-form';
    escortBar.innerHTML = `<strong>Guard Escorts:</strong><span class="diplo-city-sub">(Available Guards/Soldiers: ${availableEscorts})</span>`;
    for (const n of [0, 1, 2]) {
      const eBtn = document.createElement('button');
      eBtn.type = 'button';
      eBtn.className = `pixel-btn diplo-qty-btn${this.selectedEscortCount === n ? ' active' : ''}`;
      eBtn.disabled = n > availableEscorts && n > 0;
      eBtn.textContent = n === 0 ? 'None' : `${n} Guard${n === 1 ? '' : 's'}`;
      eBtn.addEventListener('click', () => {
        this.selectedEscortCount = n;
        this.render();
      });
      escortBar.appendChild(eBtn);
    }
    this.contentEl.appendChild(escortBar);

    if (marketsBuilt === 0 || cartsTotal === 0) {
      const warn = document.createElement('div');
      warn.className = 'diplo-warning-box';
      const missing: string[] = [];
      if (marketsBuilt === 0) missing.push('a Market Depot Chest');
      if (cartsTotal === 0) missing.push('a Wooden Trade Cart');
      warn.innerHTML = `<strong>Build ${missing.join(' &amp; ')} first!</strong> Open the Build Menu (<strong>B</strong>) to construct them before NPCs can fulfill City Requests.`;
      this.contentEl.appendChild(warn);
    }

    // Active Staging & Queued Orders Strip (shows live Fetching Cart / Hitching Animals / Loading / Cancel!)
    if (this.diplomacy.pendingPlayerOrders.length > 0) {
      const stageHead = document.createElement('div');
      stageHead.className = 'inv-section-label';
      stageHead.textContent = `Active Staging & Queued Orders (${this.diplomacy.pendingPlayerOrders.length})`;
      this.contentEl.appendChild(stageHead);

      const stageList = document.createElement('div');
      stageList.className = 'diplo-trade-list';
      for (const order of this.diplomacy.pendingPlayerOrders) {
        const destName = this.diplomacy.getCitySpec(order.destCityId)?.name ?? order.destCityId;
        const manifestText = order.items.map((it) => `${it.count}× ${getItemDef(it.itemId).name}`).join(' + ');
        const stageText = order.assignedVillagerId
          ? (this.callbacks.getVillagerStageLabel?.(order.assignedVillagerId) ?? 'Preparing Cart…')
          : 'Waiting for available Trader/Villager…';
        const modeTag = order.handPushed
          ? 'HAND-PUSH'
          : `${order.stagedAnimalIds?.length ?? 0} ANIMAL${(order.stagedAnimalIds?.length ?? 0) === 1 ? '' : 'S'}`;
        const sRow = document.createElement('div');
        sRow.className = 'diplo-caravan-box';
        sRow.innerHTML = `
          <div>
            <strong>${manifestText} → ${destName}</strong>
            <span class="inv-cat-tag">${modeTag}</span>
            ${order.autoTriggered ? '<span class="diplo-gain-pill">AUTO</span>' : ''}
            <div class="diplo-city-sub">${stageText}</div>
          </div>
        `;
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'pixel-btn bld-btn-danger';
        cancelBtn.textContent = 'Cancel';
        cancelBtn.addEventListener('click', () => {
          this.callbacks.onCancelTradeOrder?.(order.id);
          this.render();
        });
        sRow.appendChild(cancelBtn);
        stageList.appendChild(sRow);
      }
      this.contentEl.appendChild(stageList);
    }

    // Per-City Mixed-Cargo Bundle Bars (shown when a city has 2+ ready open requests!)
    const openReqs = this.diplomacy.getOpenRequests().filter((r) => this.callbacks.isCityDiscovered(r.requesterCityId));
    const byCity = new Map<CityId, typeof openReqs[number][]>();
    for (const r of openReqs) {
      const list = byCity.get(r.requesterCityId) ?? [];
      list.push(r);
      byCity.set(r.requesterCityId, list);
    }
    for (const [cityId, reqs] of byCity.entries()) {
      const stance = this.diplomacy.getStance(cityId);
      if (stance === 'hostile' || !buildings || !livestock) continue;
      const readyReqs = reqs.filter((r) => {
        const unq = getRequestRemaining(r) - this.diplomacy.getQueuedQtyForRequest(r.id);
        return unq > 0 && (marketStock[r.itemId] ?? 0) > 0;
      });
      if (readyReqs.length < 2 || cartsIdle === 0 || marketsBuilt === 0) continue;
      const cityName = this.diplomacy.getCitySpec(cityId)?.name ?? cityId;
      const summaryItems = readyReqs
        .map((r) => `${Math.min(getRequestRemaining(r) - this.diplomacy.getQueuedQtyForRequest(r.id), marketStock[r.itemId] ?? 0)}× ${getItemDef(r.itemId).name}`)
        .join(' + ');
      const bundleBox = document.createElement('div');
      bundleBox.className = 'diplo-caravan-box';
      bundleBox.innerHTML = `
        <div>
          <strong>Mixed-Cargo Bundle → ${cityName}</strong>
          <div class="diplo-city-sub">${summaryItems} (packs together on 1 hitched cart, or splits across hand-pushers!)</div>
        </div>
      `;
      const bundleBtn = document.createElement('button');
      bundleBtn.type = 'button';
      bundleBtn.className = 'pixel-btn village-primary-btn';
      bundleBtn.textContent = `Bundle & Dispatch (${readyReqs.length})`;
      bundleBtn.addEventListener('click', () => {
        const res = this.diplomacy.queueCityBundleOrder(
          cityId,
          buildings,
          this.storage,
          livestock,
          readyReqs.map((r) => r.id),
          false,
          maxHandPushers,
          effectiveEscorts,
        );
        this.callbacks.onTradeExecuted(res.message);
      });
      bundleBox.appendChild(bundleBtn);
      const cSpec = this.diplomacy.getCitySpec(cityId);
      if (cSpec?.isCoastal && buildings && this.callbacks.isOceanTile && shipsIdle > 0 && oceanDocksBuilt > 0) {
        const sailBtn = document.createElement('button');
        sailBtn.type = 'button';
        sailBtn.className = 'pixel-btn bld-btn-primary ready';
        sailBtn.textContent = 'Sail Ship (50 cap)';
        sailBtn.addEventListener('click', () => {
          const res = this.diplomacy.queueSeaTradeOrder(cityId, buildings, this.storage, this.callbacks.isOceanTile!, {
            requestIds: readyReqs.map((r) => r.id),
            requestedEscorts: effectiveEscorts,
          });
          this.callbacks.onTradeExecuted(res.message);
        });
        bundleBox.appendChild(sailBtn);
      }
      this.contentEl.appendChild(bundleBox);
    }

    const reqHead = document.createElement('div');
    reqHead.className = 'inv-section-label';
    reqHead.textContent = `Open City Requests (Auto-dispatches only on Vast Supply ≥ ${VAST_SUPPLY_PLAYER_THRESHOLD} in Market Chest)`;
    this.contentEl.appendChild(reqHead);

    const reqList = document.createElement('div');
    reqList.className = 'diplo-trade-list';
    if (openReqs.length === 0) {
      reqList.innerHTML = `<div class="village-empty-note">No cities currently have open shortfall requests.</div>`;
    } else {
      for (const req of openReqs) {
        const city = this.diplomacy.getCitySpec(req.requesterCityId);
        const cityName = city?.name ?? req.requesterCityId;
        const stance = this.diplomacy.getStance(req.requesterCityId);
        const def = getItemDef(req.itemId);
        const rem = getRequestRemaining(req);
        const queuedQty = this.diplomacy.getQueuedQtyForRequest(req.id);
        const unqueuedRem = Math.max(0, rem - queuedQty);
        const haveMarket = marketStock[req.itemId] ?? 0;
        const quote = this.diplomacy.quoteItem(req.itemId, req.requesterCityId, 'sell_to_city', marketStock, discountBonus);
        const plan =
          buildings && livestock
            ? this.diplomacy.previewRequestLogistics(req, buildings, this.storage, livestock, maxHandPushers)
            : null;
        const canQueue =
          unqueuedRem > 0 &&
          stance !== 'hostile' &&
          marketsBuilt > 0 &&
          cartsIdle > 0 &&
          haveMarket > 0;

        const row = document.createElement('div');
        row.className = 'diplo-trade-row';
        row.innerHTML = `
          <div class="diplo-trade-info">
            <div class="diplo-trade-title">
              <img class="diplo-mini-icon" src="${def.iconPath}" alt="" />
              <strong>${cityName} needs ${rem}× ${def.name}</strong>
              <span class="scarcity-pill ${this.scarcityBadgeClass(quote.scarcityLabel)}" title="${quote.explanation}">${quote.scarcityLabel}</span>
              ${queuedQty > 0 ? `<span class="inv-cat-tag">${queuedQty} QUEUED</span>` : ''}
              ${haveMarket >= VAST_SUPPLY_PLAYER_THRESHOLD ? '<span class="diplo-gain-pill">AUTO (Vast Supply)</span>' : ''}
            </div>
            <div class="diplo-trade-io">
              <span>Pays <strong>${quote.unitFee}</strong> Coins/ea</span>
              <span class="${haveMarket > 0 ? 'have-ok' : 'have-short'}">Market Chest: <strong>${haveMarket}</strong></span>
              <span class="diplo-city-sub">${plan ? (plan.ok ? plan.summary : plan.reason) : ''}</span>
            </div>
          </div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `pixel-btn${canQueue ? ' bld-btn-primary ready' : ''}`;
        btn.disabled = !canQueue;
        btn.textContent = unqueuedRem <= 0
          ? 'All Queued'
          : stance === 'hostile'
            ? 'Hostile'
            : marketsBuilt === 0
              ? 'Need Market'
              : cartsIdle === 0
                ? 'Need Cart'
                : haveMarket <= 0
                  ? 'Stock Chest'
                  : 'Dispatch NPC';
        btn.addEventListener('click', () => {
          if (!buildings) return;
          const res = this.diplomacy.queuePlayerTradeOrder(
            req.id,
            buildings,
            this.storage,
            false,
            livestock,
            maxHandPushers,
            effectiveEscorts,
          );
          this.callbacks.onTradeExecuted(res.message);
        });
        row.appendChild(btn);
        reqList.appendChild(row);
      }
    }
    this.contentEl.appendChild(reqList);

    // Direct Surplus Export (sell any real Market Chest item even without an open City Request!)
    const stockedItems = TRADABLE_MARKET_ITEMS.filter((id) => (marketStock[id] ?? 0) > 0);
    if (stockedItems.length > 0 && buildings) {
      if (!this.directExportItemId || !stockedItems.includes(this.directExportItemId)) {
        this.directExportItemId = stockedItems[0];
      }
      const dHead = document.createElement('div');
      dHead.className = 'inv-section-label';
      dHead.textContent = 'Direct Surplus Export (Sell unrequested Market Chest stock at scarcity payout)';
      this.contentEl.appendChild(dHead);

      const dRow = document.createElement('div');
      dRow.className = 'diplo-caravan-box diplo-inline-form';

      const dItemSel = document.createElement('select');
      dItemSel.className = 'diplo-rule-select';
      for (const id of stockedItems) {
        const op = document.createElement('option');
        op.value = id;
        op.textContent = `${getItemDef(id).name} (${marketStock[id]} in chest)`;
        if (id === this.directExportItemId) op.selected = true;
        dItemSel.appendChild(op);
      }
      dItemSel.addEventListener('change', () => {
        this.directExportItemId = dItemSel.value as ItemId;
        this.render();
      });

      const dCitySel = document.createElement('select');
      dCitySel.className = 'diplo-rule-select';
      for (const c of discoveredSpecs) {
        if (this.diplomacy.getStance(c.id) === 'hostile') continue;
        const op = document.createElement('option');
        op.value = c.id;
        op.textContent = c.name;
        if (c.id === this.directExportCityId) op.selected = true;
        dCitySel.appendChild(op);
      }
      dCitySel.addEventListener('change', () => {
        this.directExportCityId = dCitySel.value as CityId;
        this.render();
      });

      const maxAvail = marketStock[this.directExportItemId] ?? 1;
      const dQty = Math.max(1, Math.min(maxAvail, this.directExportQty));
      const dQtySel = document.createElement('select');
      dQtySel.className = 'diplo-rule-select';
      for (const q of [1, 5, 10, maxAvail].filter((v, i, a) => v <= maxAvail && a.indexOf(v) === i)) {
        const op = document.createElement('option');
        op.value = String(q);
        op.textContent = q === maxAvail ? `All (${q})` : `${q}`;
        if (q === dQty) op.selected = true;
        dQtySel.appendChild(op);
      }
      dQtySel.addEventListener('change', () => {
        this.directExportQty = Number(dQtySel.value);
        this.render();
      });

      const quote = this.diplomacy.quoteItem(this.directExportItemId, this.directExportCityId, 'sell_to_city', marketStock, discountBonus);
      const payout = quote.unitFee * dQty;
      const dBtn = document.createElement('button');
      dBtn.type = 'button';
      dBtn.className = `pixel-btn${cartsIdle > 0 && marketsBuilt > 0 ? ' bld-btn-primary ready' : ''}`;
      dBtn.disabled = cartsIdle === 0 || marketsBuilt === 0;
      dBtn.textContent = `Export (+${payout}c · ${quote.scarcityLabel})`;
      dBtn.addEventListener('click', () => {
        const res = this.diplomacy.queueDirectExportOrder(
          this.directExportCityId,
          this.directExportItemId!,
          dQty,
          buildings,
          this.storage,
          livestock,
          maxHandPushers,
          effectiveEscorts,
        );
        this.callbacks.onTradeExecuted(res.message);
      });

      dRow.append(dItemSel, dCitySel, dQtySel, dBtn);
      const dCitySpec = this.diplomacy.getCitySpec(this.directExportCityId);
      if (dCitySpec?.isCoastal && this.callbacks.isOceanTile && shipsIdle > 0 && oceanDocksBuilt > 0 && marketsBuilt > 0) {
        const dSailBtn = document.createElement('button');
        dSailBtn.type = 'button';
        dSailBtn.className = 'pixel-btn bld-btn-primary ready';
        dSailBtn.textContent = `Sail Ship (+${payout}c)`;
        dSailBtn.addEventListener('click', () => {
          const res = this.diplomacy.queueSeaTradeOrder(
            this.directExportCityId,
            buildings,
            this.storage,
            this.callbacks.isOceanTile!,
            {
              directItemId: this.directExportItemId!,
              directQty: dQty,
              requestedEscorts: effectiveEscorts,
            },
          );
          this.callbacks.onTradeExecuted(res.message);
        });
        dRow.appendChild(dSailBtn);
      }
      this.contentEl.appendChild(dRow);
    }

    // NPC Market Chest Stocking Rules
    const rulesHead = document.createElement('div');
    rulesHead.className = 'inv-section-label';
    rulesHead.textContent = 'NPC Market Chest Stocking Rules (Traders haul Town Chest excess into Market Chest)';
    this.contentEl.appendChild(rulesHead);

    const rulesGrid = document.createElement('div');
    rulesGrid.className = 'diplo-rules-grid';
    for (const itemId of TRADABLE_MARKET_ITEMS) {
      const def = getItemDef(itemId);
      const townCount = this.storage.getTownChestItemCount(itemId);
      const mktCount = marketStock[itemId] ?? 0;
      const existing = this.diplomacy.getMarketStockRules().find((r) => r.itemId === itemId);
      const enabled = existing?.enabled ?? false;
      const keep = existing?.keepInTown ?? 10;

      const cell = document.createElement('div');
      cell.className = `diplo-rule-cell${enabled ? ' enabled' : ''}`;
      cell.innerHTML = `
        <div class="diplo-rule-top">
          <img class="diplo-mini-icon" src="${def.iconPath}" alt="" />
          <strong>${def.name}</strong>
          <span class="diplo-city-sub">T:${townCount} · M:${mktCount}</span>
        </div>
      `;
      const select = document.createElement('select');
      select.className = 'diplo-rule-select';
      const opts = [
        { val: 'off', label: 'Off' },
        { val: '0', label: 'Stock All (Keep 0)' },
        { val: '5', label: 'Keep 5 in Town' },
        { val: '10', label: 'Keep 10 in Town' },
        { val: '20', label: 'Keep 20 in Town' },
      ];
      for (const o of opts) {
        const op = document.createElement('option');
        op.value = o.val;
        op.textContent = o.label;
        if (!enabled && o.val === 'off') op.selected = true;
        if (enabled && o.val === String(keep)) op.selected = true;
        select.appendChild(op);
      }
      select.addEventListener('change', () => {
        if (select.value === 'off') this.diplomacy.setMarketStockRule(itemId, false, keep);
        else this.diplomacy.setMarketStockRule(itemId, true, Number(select.value));
      });
      cell.appendChild(select);
      rulesGrid.appendChild(cell);
    }
    this.contentEl.appendChild(rulesGrid);
  }

  private renderTradeLedgerTab(
    specs: ReturnType<DiplomacyManager['getCitySpecs']>,
    visibleCaravans: DiplomacyManager['caravans'] = this.diplomacy.caravans,
    visibleLedger: DiplomacyManager['tradeLedger'] = this.diplomacy.tradeLedger,
  ): void {
    if (specs.length === 0) {
      this.renderUnchartedBanner(this.diplomacy.getCitySpecs().length);
      return;
    }
    const danger = this.callbacks.getRouteDangerSummary?.();
    if (danger) {
      const riskBox = document.createElement('div');
      riskBox.className = danger.level === 'High' ? 'diplo-warning-box' : 'diplo-caravan-box';
      const hostileText = danger.hostileCityNames.length > 0 ? ` · Hostile: ${danger.hostileCityNames.join(', ')}` : '';
      riskBox.innerHTML = `<strong>Route Risk: ${danger.level}</strong> <span class="diplo-city-sub">(${danger.activeCampCount} active bandit camp${danger.activeCampCount === 1 ? '' : 's'}${hostileText}) — ${danger.note}</span>`;
      this.contentEl.appendChild(riskBox);
    }

    // 0. City Fleets & Herds
    const fleetHead = document.createElement('div');
    fleetHead.className = 'inv-section-label';
    fleetHead.textContent = 'City Cart Fleets & Draft Herds';
    this.contentEl.appendChild(fleetHead);

    const fleetList = document.createElement('div');
    fleetList.className = 'diplo-trade-list';
    for (const city of specs) {
      const eco = this.diplomacy.getCityEconomy(city.id);
      const fleet = this.diplomacy.getCityFleetSummary(city.id);
      const row = document.createElement('div');
      row.className = 'diplo-trade-row';
      const shipNote = city.isCoastal ? ` · Ships: ${fleet.shipsIdle}/${fleet.shipsTotal}` : '';
      row.innerHTML = `<div class="diplo-trade-info"><strong>${city.name}${city.isCoastal ? ' (Coastal Port)' : ''}</strong><div class="diplo-city-sub">Carts: ${fleet.cartsIdle}/${fleet.cartsTotal} idle${shipNote} · Draft: ${fleet.donkeysFree}/${fleet.donkeysTotal} Donkeys, ${fleet.horsesFree}/${fleet.horsesTotal} Horses · Treasury: ${eco.coins}c</div></div>`;
      fleetList.appendChild(row);
    }
    this.contentEl.appendChild(fleetList);

    // 1. City Industry Bottlenecks
    const bnHead = document.createElement('div');
    bnHead.className = 'inv-section-label';
    bnHead.textContent = 'City Industry Bottlenecks (Real Input-Gated Refinements)';
    this.contentEl.appendChild(bnHead);

    const bnList = document.createElement('div');
    bnList.className = 'diplo-trade-list';
    for (const city of specs) {
      const eco = this.diplomacy.getCityEconomy(city.id);
      const bottlenecks = getCityBottlenecks(eco);
      const row = document.createElement('div');
      row.className = 'diplo-trade-row';
      if (bottlenecks.length === 0) {
        row.innerHTML = `<div class="diplo-trade-info"><strong>${city.name}</strong><div class="diplo-city-sub have-ok">All local workshops &amp; refineries running smoothly.</div></div>`;
      } else {
        const lines = bottlenecks
          .map((b) => {
            const outName = getItemDef(b.outputItemId).name;
            const miss = b.missingInputs.map((m) => `${getItemDef(m.itemId).name} (${m.have}/${m.need})`).join(', ');
            return `${outName} stalled — needs ${miss}`;
          })
          .join(' · ');
        row.innerHTML = `<div class="diplo-trade-info"><strong>${city.name} <span class="scarcity-pill scarcity-tight">${bottlenecks.length} Stalled</span></strong><div class="diplo-city-sub have-short">${lines}</div></div>`;
      }
      bnList.appendChild(row);
    }
    this.contentEl.appendChild(bnList);

    // 2. Live Caravans on the Roads
    const carHead = document.createElement('div');
    carHead.className = 'inv-section-label';
    carHead.textContent = `Live Caravans on the Roads (${visibleCaravans.length})`;
    this.contentEl.appendChild(carHead);

    const carList = document.createElement('div');
    carList.className = 'diplo-trade-list';
    if (visibleCaravans.length === 0) {
      carList.innerHTML = `<div class="village-empty-note">No known caravans are currently traveling the highways.</div>`;
    } else {
      for (const c of visibleCaravans) {
        const destName = c.destCityId ? (this.diplomacy.getCitySpec(c.destCityId)?.name ?? c.destCityId) : 'Your Village';
        const cargoText = c.cargo.map((it) => `${it.count}× ${getItemDef(it.itemId).name}`).join(', ') || 'Returning empty';
        const mode =
          c.transportMode === 'sea'
            ? c.direction === 'inter_city'
              ? 'SEA INTER-CITY'
              : 'SEA SHIP'
            : c.direction === 'inter_city'
              ? 'INTER-CITY'
              : c.direction === 'outgoing'
                ? (c.handPushed ? 'HAND-PUSH' : 'OUTGOING')
                : c.isAlliedTribute
                  ? 'TRIBUTE'
                  : c.isSurplusPeddler
                    ? 'SURPLUS'
                    : 'DELIVERY';
        const row = document.createElement('div');
        row.className = `diplo-trade-row${c.underAmbush ? ' locked' : ''}`;
        const escBadge = c.escorts && c.escorts.length > 0 ? `<span class="diplo-gain-pill">${c.escorts.length} ESCORT${c.escorts.length === 1 ? '' : 'S'}</span>` : '';
        const ambushBadge = c.underAmbush
          ? `<span class="scarcity-pill scarcity-critical">${c.ambushSource === 'rival_privateer' ? 'RIVAL RAID!' : 'UNDER AMBUSH!'}</span>`
          : '';
        row.innerHTML = `
          <div class="diplo-trade-info">
            <div class="diplo-trade-title">
              <strong>${c.direction === 'outgoing' ? `${c.driverName ?? 'Village'} → ${destName}` : `${c.cityName} → ${destName}`}</strong>
              <span class="inv-cat-tag">${mode}</span>
              ${escBadge}
              ${ambushBadge}
            </div>
            <div class="diplo-city-sub">Cargo: ${cargoText}</div>
          </div>
        `;
        carList.appendChild(row);
      }
    }
    this.contentEl.appendChild(carList);

    // 3. Recent Trade Ledger
    const ledHead = document.createElement('div');
    ledHead.className = 'inv-section-label';
    ledHead.textContent = 'Recent Trade Ledger (Last 25 Real Events)';
    this.contentEl.appendChild(ledHead);

    const ledList = document.createElement('div');
    ledList.className = 'diplo-trade-list';
    if (visibleLedger.length === 0) {
      ledList.innerHTML = `<div class="village-empty-note">No completed trades recorded yet.</div>`;
    } else {
      for (const entry of visibleLedger) {
        const row = document.createElement('div');
        row.className = 'diplo-trade-row';
        row.innerHTML = `
          <div class="diplo-trade-info">
            <div class="diplo-trade-title">
              <span class="ledger-pill ledger-${entry.kind}">${entry.kind.replace('_', ' ').toUpperCase()}</span>
              <span class="diplo-city-sub">${entry.timeSec}s</span>
            </div>
            <div class="diplo-city-sub">${entry.summary}</div>
          </div>
        `;
        ledList.appendChild(row);
      }
    }
    this.contentEl.appendChild(ledList);
  }

  private renderDiplomacyTab(
    specs: ReturnType<DiplomacyManager['getCitySpecs']>,
    totalCities: number,
    buildings: BuildingManager | undefined,
    livestock: LivestockManager | undefined,
    playerStats: PlayerStats | undefined,
  ): void {
    if (specs.length === 0) {
      this.renderUnchartedBanner(totalCities);
      return;
    }
    const inTown = this.callbacks.isInTown();
    const raidActive = this.callbacks.isRaidActive();
    const discountBonus = this.callbacks.getTradeDiscountBonus?.() ?? 0;

    const body = document.createElement('div');
    body.className = 'diplo-body-grid';
    const cityListEl = document.createElement('div');
    cityListEl.className = 'diplo-city-list';
    const detailEl = document.createElement('div');
    detailEl.className = 'diplo-detail-col';

    for (const city of specs) {
      const st = this.diplomacy.getCityState(city.id);
      const eco = this.diplomacy.getCityEconomy(city.id);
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
        <div class="diplo-city-sub">${city.title} · ${eco.coins} Coins</div>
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
      cityListEl.appendChild(card);
    }
    if (specs.length < totalCities) {
      const rem = totalCities - specs.length;
      const hint = document.createElement('div');
      hint.className = 'diplo-city-sub';
      hint.style.padding = '6px';
      hint.textContent = `+${rem} undiscovered cit${rem === 1 ? 'y' : 'ies'} veiled in Fog of War. Explore or send a Scout [V]!`;
      cityListEl.appendChild(hint);
    }

    const city = this.diplomacy.getCitySpec(this.selectedCityId) ?? specs[0];
    const st = this.diplomacy.getCityState(city.id);
    const eco = this.diplomacy.getCityEconomy(city.id);
    const stance = this.diplomacy.getStance(city.id);
    const portrait =
      city.envoyGender === 'female' ? '/assets/sprites/villager_female_se.png' : '/assets/sprites/villager_male_se.png';

    const envoyBox = document.createElement('div');
    envoyBox.className = 'diplo-envoy-box';
    envoyBox.innerHTML = `
      <div class="villager-portrait-box">
        <img class="village-portrait-sm" src="${portrait}" alt="${city.envoyName}" />
      </div>
      <div class="diplo-envoy-text">
        <div class="village-roster-name-row">
          <strong>${city.envoyName}</strong>
          <span class="inv-cat-tag">${city.name} Envoy · ${eco.coins} Coins</span>
          <span class="stance-pill stance-${stance}">${stance.toUpperCase()} (${st.standing >= 0 ? `+${st.standing}` : st.standing})</span>
        </div>
        <div class="diplo-dialogue">${STANCE_DIALOGUE[stance]}</div>
      </div>
    `;
    detailEl.appendChild(envoyBox);

    // Optional Visiting Caravan Road Actions
    const caravan = this.activeCaravanId
      ? this.diplomacy.caravans.find((c) => c.id === this.activeCaravanId && c.cityId === city.id)
      : undefined;
    if (caravan) {
      const cBox = document.createElement('div');
      cBox.className = 'diplo-caravan-box';
      const cargoHtml = caravan.cargo
        .map((it) => `${it.count}× ${getItemDef(it.itemId).name}`)
        .join(' · ');
      const destLabel = caravan.destCityId ? (this.diplomacy.getCitySpec(caravan.destCityId)?.name ?? caravan.destCityId) : 'Your Village';
      const titleText = caravan.direction === 'inter_city'
        ? `Passing ${caravan.cityName} → ${destLabel} Inter-City Caravan`
        : caravan.isAlliedTribute
          ? `Allied Tribute Caravan from ${caravan.cityName}`
          : `Visiting ${caravan.cityName} ${caravan.isSurplusPeddler ? 'Surplus Caravan' : 'Caravan'}`;
      cBox.innerHTML = `
        <div>
          <strong>${titleText}</strong>
          <div class="diplo-city-sub">Cargo: ${cargoHtml || 'Empty (Delivered)'}</div>
        </div>
      `;
      const btnGroup = document.createElement('div');
      btnGroup.className = 'diplo-actions-row';
      if (caravan.isSurplusPeddler && buildings && playerStats && caravan.cargo.length > 0 && stance !== 'hostile') {
        const slot = caravan.cargo[0];
        const quote = this.diplomacy.quoteItem(slot.itemId, city.id, 'buy_from_city', this.storage.getMarketStockCounts(buildings), discountBonus);
        const buyBtn = document.createElement('button');
        buyBtn.type = 'button';
        buyBtn.className = 'pixel-btn bld-btn-primary ready';
        buyBtn.textContent = `Buy 1 ${getItemDef(slot.itemId).name} (${quote.unitFee}c)`;
        buyBtn.disabled = playerStats.coins < quote.unitFee;
        buyBtn.addEventListener('click', () => {
          const res = this.diplomacy.buyFromSurplusCaravan(
            caravan.id,
            slot.itemId,
            1,
            playerStats,
            buildings,
            this.storage,
            this.inventory,
            discountBonus,
          );
          this.callbacks.onTradeExecuted(res.message);
        });
        btnGroup.appendChild(buyBtn);
      }
      const ambushBtn = document.createElement('button');
      ambushBtn.type = 'button';
      ambushBtn.className = 'pixel-btn bld-btn-danger';
      ambushBtn.textContent = 'Ambush (-45)';
      ambushBtn.addEventListener('click', () => {
        this.callbacks.onAmbushCaravan(caravan.id);
        this.activeCaravanId = null;
        this.close();
      });
      btnGroup.appendChild(ambushBtn);
      cBox.appendChild(btnGroup);
      detailEl.appendChild(cBox);
    }

    // Age-of-Empires-Style Resource-for-Resource Barter (real stock conservation + Standing gain!)
    if (stance !== 'hostile' && buildings) {
      const marketStock = this.storage.getMarketStockCounts(buildings);
      const offerCandidates = TRADABLE_MARKET_ITEMS.filter(
        (id) => this.storage.getAvailableCount(id, this.inventory, inTown) > 0,
      );
      const wantCandidates = TRADABLE_MARKET_ITEMS.filter((id) => getCityAvailableForTrade(eco, id) > 0);
      const barterLabel = document.createElement('div');
      barterLabel.className = 'inv-section-label';
      barterLabel.textContent = 'Resource Barter (Trade Surplus to Improve Standing)';
      detailEl.appendChild(barterLabel);

      const bBox = document.createElement('div');
      bBox.className = 'diplo-caravan-box';
      if (offerCandidates.length === 0 || wantCandidates.length === 0) {
        bBox.innerHTML = `<div class="diplo-city-sub">${offerCandidates.length === 0 ? 'Gather tradable items in your Pack/Town Chests to barter.' : `${city.name} has no spare stock above reserve right now.`}</div>`;
      } else {
        if (!this.barterOfferItemId || !offerCandidates.includes(this.barterOfferItemId)) {
          this.barterOfferItemId = offerCandidates[0];
        }
        if (!this.barterWantItemId || !wantCandidates.includes(this.barterWantItemId) || this.barterWantItemId === this.barterOfferItemId) {
          this.barterWantItemId = wantCandidates.find((id) => id !== this.barterOfferItemId) ?? wantCandidates[0];
        }
        const availWant = getCityAvailableForTrade(eco, this.barterWantItemId);
        const wantQty = Math.max(1, Math.min(availWant, this.barterWantQty));
        const quote = this.diplomacy.quoteBarter(
          city.id,
          this.barterOfferItemId,
          this.barterWantItemId,
          wantQty,
          marketStock,
          discountBonus,
        );
        const haveOffer = this.storage.getAvailableCount(this.barterOfferItemId, this.inventory, inTown);
        const nearNow = Boolean(this.activeCaravanId || this.callbacks.isPlayerNearCityOrCaravan?.(city.id));
        const canBarter =
          this.barterOfferItemId !== this.barterWantItemId &&
          haveOffer >= quote.offerQtyRequired &&
          availWant >= wantQty;

        const form = document.createElement('div');
        form.className = 'diplo-inline-form';
        form.style.flexWrap = 'wrap';
        form.style.gap = '6px';

        const offerSel = document.createElement('select');
        offerSel.className = 'diplo-rule-select';
        for (const id of offerCandidates) {
          const op = document.createElement('option');
          op.value = id;
          const cnt = this.storage.getAvailableCount(id, this.inventory, inTown);
          const needTag = (eco.reserveTargets[id] ?? 0) > (eco.stock[id] ?? 0) ? ' ★Needs!' : '';
          op.textContent = `Give: ${getItemDef(id).name} (${cnt})${needTag}`;
          if (id === this.barterOfferItemId) op.selected = true;
          offerSel.appendChild(op);
        }
        offerSel.addEventListener('change', () => {
          this.barterOfferItemId = offerSel.value as ItemId;
          this.render();
        });

        const wantSel = document.createElement('select');
        wantSel.className = 'diplo-rule-select';
        for (const id of wantCandidates) {
          const op = document.createElement('option');
          op.value = id;
          op.textContent = `Get: ${getItemDef(id).name} (${getCityAvailableForTrade(eco, id)})`;
          if (id === this.barterWantItemId) op.selected = true;
          wantSel.appendChild(op);
        }
        wantSel.addEventListener('change', () => {
          this.barterWantItemId = wantSel.value as ItemId;
          this.render();
        });

        const qtyWrap = document.createElement('div');
        qtyWrap.className = 'diplo-qty-controls';
        for (const q of [1, 5, 10]) {
          const qVal = Math.min(availWant, q);
          const qb = document.createElement('button');
          qb.type = 'button';
          qb.className = `pixel-btn diplo-qty-btn${wantQty === qVal ? ' active' : ''}`;
          qb.textContent = `${qVal}`;
          qb.addEventListener('click', () => {
            this.barterWantQty = qVal;
            this.render();
          });
          qtyWrap.appendChild(qb);
        }

        const goBtn = document.createElement('button');
        goBtn.type = 'button';
        goBtn.className = `pixel-btn${canBarter ? ' bld-btn-primary ready' : ''}`;
        goBtn.disabled = !canBarter;
        goBtn.textContent = nearNow ? `Swap Now (+${quote.standingGain})` : `Barter & Send (+${quote.standingGain})`;
        goBtn.addEventListener('click', () => {
          if (!this.barterOfferItemId || !this.barterWantItemId) return;
          const res = this.diplomacy.barterWithCity(
            city.id,
            this.barterOfferItemId,
            this.barterWantItemId,
            wantQty,
            this.inventory,
            this.storage,
            buildings,
            inTown,
            nearNow,
            discountBonus,
          );
          this.callbacks.onTradeExecuted(res.message);
        });

        form.append(offerSel, wantSel, qtyWrap, goBtn);
        const info = document.createElement('div');
        info.className = 'diplo-city-sub';
        info.style.marginTop = '4px';
        info.innerHTML = `${quote.explanation} · You have <strong>${haveOffer}</strong>/${quote.offerQtyRequired} · ${nearNow ? 'Instant Envoy/Caravan swap' : 'Dispatches Barter Caravan to Market Chest'}`;
        bBox.append(form, info);
      }
      detailEl.appendChild(bBox);
    }

    // Diplomatic Actions
    const actionsLabel = document.createElement('div');
    actionsLabel.className = 'inv-section-label';
    actionsLabel.textContent = stance === 'hostile' ? 'Peace Reparations & Diplomacy' : 'Diplomatic Gifts & Alliance Actions';
    detailEl.appendChild(actionsLabel);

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
      btn.addEventListener('click', () => {
        const res = this.diplomacy.sendGift(city.id, gift.id as DiplomaticGiftDef['id'], this.inventory, this.storage, inTown);
        this.callbacks.onGiftSent(res.message);
      });
      giftRow.appendChild(btn);
    }
    detailEl.appendChild(giftRow);

    const stanceRow = document.createElement('div');
    stanceRow.className = 'diplo-actions-row';
    const aidBtn = document.createElement('button');
    aidBtn.type = 'button';
    aidBtn.className = `pixel-btn${stance === 'allied' && st.alliedAidCooldownSec <= 0 ? ' village-primary-btn' : ''}`;
    aidBtn.disabled = stance !== 'allied' || st.alliedAidCooldownSec > 0;
    aidBtn.textContent =
      stance !== 'allied'
        ? 'Allied Aid (Allied 60+)'
        : st.alliedAidCooldownSec > 0
          ? `Allied Aid (${Math.ceil(st.alliedAidCooldownSec)}s)`
          : raidActive
            ? 'Call Allied Vanguard (2 Guards!)'
            : 'Request Real Surplus Supplies';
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
    detailEl.appendChild(stanceRow);

    // Fleet & Draft Status + Real City Warehouse Stock Inspector
    const fleet = this.diplomacy.getCityFleetSummary(city.id);
    const cityEco = this.diplomacy.getCityEconomy(city.id);
    const fleetHint = document.createElement('div');
    fleetHint.className = 'bld-prog-hint';
    const shipHint = city.isCoastal ? ` · Ships: ${fleet.shipsIdle}/${fleet.shipsTotal} (max 3)` : '';
    fleetHint.textContent = `Carts: ${fleet.cartsIdle}/${fleet.cartsTotal} idle (max 5)${shipHint} · Draft: ${fleet.donkeysFree}/${fleet.donkeysTotal} Donkeys, ${fleet.horsesFree}/${fleet.horsesTotal} Horses · Treasury: ${cityEco.coins} Coins`;
    detailEl.appendChild(fleetHint);

    const stockHead = document.createElement('div');
    stockHead.className = 'inv-section-label';
    stockHead.textContent = `${city.name} Real Warehouse Stock (Surplus = Stock above Reserve)`;
    detailEl.appendChild(stockHead);

    const stockGrid = document.createElement('div');
    stockGrid.className = 'diplo-stock-grid';
    for (const s of this.diplomacy.getCityStockSummary(city.id)) {
      const def = getItemDef(s.itemId);
      const chip = document.createElement('div');
      chip.className = `diplo-stock-chip${s.available > 0 ? ' surplus' : s.stock < s.reserve ? ' short' : ''}`;
      chip.title = `${def.name}: ${s.stock} in stock, ${s.reserve} reserved (${s.available} available to trade)`;
      chip.innerHTML = `<img class="diplo-mini-icon" src="${def.iconPath}" alt="" /> <span>${s.stock}/${s.reserve}</span>`;
      stockGrid.appendChild(chip);
    }
    detailEl.appendChild(stockGrid);

    // Real City Herds Inspector & Scarcity Livestock Market
    if (livestock) {
      const mktLabel = document.createElement('div');
      mktLabel.className = 'inv-section-label';
      mktLabel.textContent = `${city.name} Real Livestock Herds (Scarcity Coin Market)`;
      detailEl.appendChild(mktLabel);

      const herdGrid = document.createElement('div');
      herdGrid.className = 'diplo-stock-grid';
      for (const h of this.diplomacy.getCityHerdSummary(city.id)) {
        const def = LIVESTOCK_DEFS[h.species];
        const chip = document.createElement('div');
        chip.className = `diplo-stock-chip${h.available > 0 ? ' surplus' : h.herd < h.reserve ? ' short' : ''}`;
        chip.title = `${def.label}: ${h.herd} owned, ${h.reserve} reserved (${h.available} surplus available)`;
        chip.textContent = `${def.label}: ${h.herd}/${h.reserve}`;
        herdGrid.appendChild(chip);
      }
      detailEl.appendChild(herdGrid);

      const playerCoins = playerStats?.coins ?? 0;
      const buyRow = document.createElement('div');
      buyRow.className = 'diplo-actions-row';
      for (const sp of LIVESTOCK_SPECIES_LIST) {
        const def = LIVESTOCK_DEFS[sp];
        const summary = this.diplomacy.getCityHerdSummary(city.id).find((h) => h.species === sp)!;
        const quote = this.diplomacy.getLivestockQuote(city.id, sp, 'buy_from_city', discountBonus);
        const btn = document.createElement('button');
        btn.type = 'button';
        const canBuy = stance !== 'hostile' && summary.available >= 1 && playerCoins >= quote.unitFee;
        btn.className = `pixel-btn${canBuy ? ' bld-btn-primary ready' : ''}`;
        btn.disabled = !canBuy;
        btn.title = quote.explanation;
        btn.textContent =
          summary.available >= 1
            ? `Buy ${def.label} (${quote.unitFee}c · ${summary.available} avail)`
            : `${def.label} (No Surplus ${summary.herd}/${summary.reserve})`;
        btn.addEventListener('click', () => this.callbacks.onBuyLivestock?.(city.id, def.species));
        buyRow.appendChild(btn);
      }
      detailEl.appendChild(buyRow);

      const sellable = livestock
        .getOwnedAnimals()
        .filter((a) => a.lifeStage === 'adult' && !a.inTransitCaravanId);
      if (sellable.length > 0) {
        const nearCityOrCaravan = Boolean(this.callbacks.isPlayerNearCityOrCaravan?.(city.id) || this.activeCaravanId);
        const routeBar = document.createElement('div');
        routeBar.className = 'diplo-caravan-box';
        const chosenIds = Array.from(this.selectedSellIds).filter((id) => {
          const a = livestock.getById(id);
          return a && a.owned && a.lifeStage === 'adult' && !a.inTransitCaravanId;
        });
        const availableEscorts = this.callbacks.getAvailableEscortCount?.() ?? 0;
        routeBar.innerHTML = `<div><strong>Sell Raised Livestock</strong><div class="diplo-city-sub">Select adult animals to drive to ${city.name}</div></div>`;
        const escWrap = document.createElement('div');
        escWrap.className = 'diplo-inline-form';
        for (const n of [0, 1, 2]) {
          const eBtn = document.createElement('button');
          eBtn.type = 'button';
          eBtn.className = `pixel-btn diplo-qty-btn${this.selectedEscortCount === n ? ' active' : ''}`;
          eBtn.disabled = n > availableEscorts && n > 0;
          eBtn.textContent = n === 0 ? 'No Escort' : `${n} Escort${n === 1 ? '' : 's'}`;
          eBtn.addEventListener('click', () => {
            this.selectedEscortCount = n;
            this.render();
          });
          escWrap.appendChild(eBtn);
        }
        routeBar.appendChild(escWrap);
        const dispatchBtn = document.createElement('button');
        dispatchBtn.type = 'button';
        dispatchBtn.className = `pixel-btn${stance !== 'hostile' && chosenIds.length > 0 ? ' village-primary-btn' : ''}`;
        dispatchBtn.disabled = stance === 'hostile' || chosenIds.length === 0;
        dispatchBtn.textContent = `Dispatch Drive (${chosenIds.length})`;
        dispatchBtn.addEventListener('click', () => {
          this.callbacks.onDispatchVillageCaravan?.(city.id, chosenIds, Math.min(this.selectedEscortCount, availableEscorts));
          this.selectedSellIds.clear();
          this.render();
        });
        routeBar.appendChild(dispatchBtn);
        detailEl.appendChild(routeBar);

        const sellList = document.createElement('div');
        sellList.className = 'diplo-trade-list';
        for (const a of sellable) {
          const quote = this.diplomacy.getLivestockQuote(city.id, a.species, 'sell_to_city', discountBonus);
          const isFollowing = a.assignment === 'follow_player';
          const payout = isFollowing && nearCityOrCaravan ? Math.ceil(quote.unitFee * 1.25) : quote.unitFee;
          const selected = this.selectedSellIds.has(a.id);
          const sRow = document.createElement('div');
          sRow.className = 'diplo-trade-row';
          sRow.innerHTML = `
            <div class="diplo-trade-info">
              <div class="diplo-trade-title"><strong>${a.name} (${LIVESTOCK_DEFS[a.species].label})</strong></div>
              <div class="diplo-trade-io"><span>Pays ~${payout} Coins${isFollowing && nearCityOrCaravan ? ' (+25% Live!)' : ''} · ${quote.scarcityLabel} (Treasury: ${cityEco.coins}c)</span></div>
            </div>
          `;
          if (isFollowing && nearCityOrCaravan && stance !== 'hostile') {
            const liveBtn = document.createElement('button');
            liveBtn.type = 'button';
            liveBtn.className = 'pixel-btn bld-btn-primary ready';
            liveBtn.textContent = 'Sell Live (+25%)';
            liveBtn.addEventListener('click', () => {
              this.selectedSellIds.delete(a.id);
              this.callbacks.onSellLivestockLive?.(city.id, a.id);
            });
            sRow.appendChild(liveBtn);
          } else {
            const pickBtn = document.createElement('button');
            pickBtn.type = 'button';
            pickBtn.className = `pixel-btn${selected ? ' village-primary-btn' : ''}`;
            pickBtn.disabled = stance === 'hostile';
            pickBtn.textContent = selected ? 'Selected ✓' : 'Select';
            pickBtn.addEventListener('click', () => {
              if (this.selectedSellIds.has(a.id)) this.selectedSellIds.delete(a.id);
              else this.selectedSellIds.add(a.id);
              this.render();
            });
            sRow.appendChild(pickBtn);
          }
          sellList.appendChild(sRow);
        }
        detailEl.appendChild(sellList);
      }
    }

    body.append(cityListEl, detailEl);
    this.contentEl.appendChild(body);
  }
}
