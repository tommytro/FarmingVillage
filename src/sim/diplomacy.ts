import type { FacingDir } from '../art/playerSprites';
import {
  getActiveMarketBuildings,
  getActiveOceanDockBuildings,
  getActiveTradeCartBuildings,
  getActiveTradeShipBuildings,
  type BuildingManager,
} from './buildings';
import type { EnemyManager } from './enemies';
import type { PlayerInventory } from './inventory';
import { getItemDef, type ItemId } from './items';
import { LIVESTOCK_DEFS, type LivestockManager, type LivestockSpecies } from './livestock';
import type { PlayerStats } from './playerStats';
import { TOWN_CENTER_TX, TOWN_CENTER_TY, type StorageManager } from './storage';
import {
  addCityHerd,
  addCityStock,
  ALLIED_TRIBUTE_SURPLUS_THRESHOLD,
  buildInterCityRoute,
  CITY_LIVESTOCK_SPECIES,
  computeLivestockScarcityQuote,
  computeOrderBatchPlan,
  computeScarcityQuote,
  createInitialCityEconomy,
  DONKEY_CART_CAPACITY,
  DONKEY_SPEED_MULT,
  getCityAvailableForTrade,
  getCityHerd,
  getCityHerdAvailableForTrade,
  getCityHerdReserve,
  getCityReserve,
  getCityShortfall,
  getCityStock,
  getPlayerBuyRequestRemaining,
  getRequestRemaining,
  HAND_PUSH_CART_CAPACITY,
  HAND_PUSH_SPEED_MULT,
  HORSE_CART_CAPACITY,
  HORSE_SPEED_MULT,
  MAX_CITY_HERD_PER_SPECIES,
  MAX_OPEN_REQUESTS_PER_CITY,
  MIN_CITY_CARTS,
  planCaravanLogistics,
  planMixedCargoManifest,
  SHIP_CARGO_CAPACITY,
  SHIP_SPEED_MULT,
  takeCityHerd,
  takeCityStock,
  tickCityEconomyCycle,
  TRADABLE_MARKET_ITEMS,
  VAST_SUPPLY_PLAYER_THRESHOLD,
  VAST_SURPLUS_CITY_THRESHOLD,
  type CargoManifestEntry,
  type CityEconomyState,
  type LogisticsPlan,
  type MarketRequest,
  type MarketStockRule,
  type PendingPlayerTradeOrder,
  type PlayerBuyRequest,
  type ScarcityQuote,
  type TradeLedgerEntry,
  type TradeLedgerKind,
} from './tradeEconomy';
import { buildOceanSeaRoute, findOceanCoastPoint } from './worldgen/math';
import type { CityId, NeighborCitySpec, OceanCoastSpec, TilePoint } from './worldgen/types';

/**
 * Pure TypeScript Neighboring Cities, Real-Resource Trade Economy, Diplomacy & Physical Caravans (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Confirmed Design Pillars:
 *  - Every traded item comes from a city's REAL stockpile or the player's built Market Chest.
 *  - Fees are computed strictly from SCARCITY (zero rarity weighting).
 *  - Cities trade surplus with each other along curved inter-city routes based on open requests.
 *  - Nothing dispatches automatically unless there is a VAST SUPPLY (>= 30 player, >= 36 city).
 *  - Outgoing village shipments use built Market Chests, built Trade Carts, and real NPC drivers
 *    who hitch the right number of Horses/Donkeys — or push a cart themselves if none are available!
 */

export type DiplomaticStance = 'hostile' | 'neutral' | 'friendly' | 'allied';
export type CityDiscoverySource = 'player' | 'town_scout' | 'city_scout' | 'envoy';

export interface ActiveCityScout {
  id: string;
  cityId: CityId;
  cityName: string;
  bannerTintHex: number;
  tx: number;
  ty: number;
  facing: FacingDir;
  walkPhase: number;
  state: 'patrolling' | 'returning';
  waypointTx: number;
  waypointTy: number;
  patrolStepsLeft: number;
  lingerTimerSec: number;
  /** Transient A* waypoints (not serialized) */
  navPath?: TilePoint[];
  navAgeSec?: number;
}

export interface BarterQuote {
  readonly offerItemId: ItemId;
  readonly wantItemId: ItemId;
  readonly wantQty: number;
  readonly offerQtyRequired: number;
  readonly offerUnitFee: number;
  readonly wantUnitFee: number;
  readonly cityShortfallBonus: boolean;
  readonly standingGain: number;
  readonly explanation: string;
}

export interface DiplomaticGiftDef {
  readonly id: 'timber_gift' | 'ingot_gift' | 'gold_gift';
  readonly label: string;
  readonly itemId: ItemId;
  readonly count: number;
  readonly standingGain: number;
}

export interface CityDiplomacyState {
  id: CityId;
  standing: number; // -100..+100
  discovered: boolean;
  discoveredBy?: CityDiscoverySource;
  discoveredAtSec?: number;
  tradesCompleted: number;
  caravansWelcomed: number;
  caravansAmbushed: number;
  alliedAidCooldownSec: number;
  tributeTimerSec: number;
}

export interface ActiveCaravan {
  id: string;
  cityId: CityId;
  cityName: string;
  bannerTintHex: number;
  tx: number;
  ty: number;
  facing: FacingDir;
  state: 'to_village' | 'parked' | 'to_city';
  direction?: 'incoming' | 'outgoing' | 'inter_city';
  transportMode?: 'land' | 'sea';
  shipBuildingId?: string;
  // Real-resource & logistics fields
  originCityId?: CityId;
  destCityId?: CityId;
  requestId?: string;
  driverVillagerId?: string;
  driverName?: string;
  driverGender?: 'male' | 'female';
  driverTintHex?: number;
  cartBuildingIds?: string[];
  hitchedAnimalIds?: string[];
  handPushed?: boolean;
  speedMult?: number;
  paymentCoins?: number;
  isSurplusPeddler?: boolean;
  isAlliedTribute?: boolean;
  isBarterDelivery?: boolean;
  playerBuyRequestId?: string;
  directExport?: boolean;
  deliverToMarketChest?: boolean;
  // Pack & manifest fields
  packDonkeys?: number;
  draftHorses?: number;
  livestockManifest?: Array<{ animalId: string; species: LivestockSpecies; name: string }>;
  expectedRewards?: Array<{ itemId: ItemId; count: number }>;
  expectedStandingGain?: number;
  route: readonly TilePoint[];
  routeIndex: number;
  parkTimerSec: number;
  walkPhase: number;
  cargo: Array<{ itemId: ItemId; count: number }>;
  /** Transient A* nav version so caravans automatically reroute when roads/walls/houses change */
  navVersion?: number;
  cargoManifest?: CargoManifestEntry[];
  escortVillagerIds?: string[];
  escorts?: EscortVillagerInfo[];
  underAmbush?: boolean;
  ambushChecked?: boolean;
  ambushTimerSec?: number;
  escortCombatTimerSec?: number;
  ambushRepelled?: boolean;
  ambushSource?: 'bandit' | 'rival_privateer';
  ambushRivalCityId?: CityId;
  ambushRivalCityName?: string;
  ambushCampChestId?: string;
  ambushCampTx?: number;
  ambushCampTy?: number;
  escortedBonusAwarded: boolean;
}

export interface RouteDangerSummary {
  level: 'Low' | 'Moderate' | 'High';
  activeCampCount: number;
  hostileCityNames: string[];
  note: string;
}

export interface DiplomacyEvent {
  type:
    | 'city_discovered'
    | 'barter_completed'
    | 'stance_changed'
    | 'caravan_arrived'
    | 'caravan_departed'
    | 'allied_tribute'
    | 'caravan_ambushed'
    | 'allied_reinforcements'
    | 'village_caravan_delivered'
    | 'village_caravan_returned'
    | 'inter_city_trade'
    | 'player_order_queued';
  cityId: CityId;
  cityName: string;
  message: string;
  drops?: Array<{ itemId: ItemId; count: number }>;
  tx?: number;
  ty?: number;
  driverVillagerId?: string;
  discoveredBy?: CityDiscoverySource;
}

export interface TradeEconomySaveState {
  economies: CityEconomyState[];
  openRequests: MarketRequest[];
  playerBuyRequests?: PlayerBuyRequest[];
  tradeLedger?: TradeLedgerEntry[];
  marketStockRules: MarketStockRule[];
  pendingPlayerOrders: PendingPlayerTradeOrder[];
  economyTimerSec: number;
  interCityTimerSec: number;
  surplusCheckTimerSec: number;
  nextRequestCounter: number;
  nextOrderCounter: number;
  nextBuyReqCounter?: number;
  nextLedgerCounter?: number;
}

export interface DiplomacySaveState {
  cities: CityDiplomacyState[];
  caravans: ActiveCaravan[];
  cityScouts?: ActiveCityScout[];
  cityScoutTimerSec?: number;
  caravanSpawnTimerSec: number;
  nextCaravanCounter: number;
  economy?: TradeEconomySaveState;
}

export interface DriverVillagerInfo {
  readonly id: string;
  readonly name: string;
  readonly gender: 'male' | 'female';
  readonly tintHex: number;
  readonly tradeRank?: number;
}

export interface EscortVillagerInfo {
  readonly id: string;
  readonly name: string;
  readonly gender: 'male' | 'female';
  readonly tintHex: number;
  readonly duty: 'guard' | 'soldier';
  readonly attackDamage: number;
  readonly defense: number;
}

export const STANCE_RANK: Record<DiplomaticStance, number> = {
  hostile: 0,
  neutral: 1,
  friendly: 2,
  allied: 3,
};

export function getStanceFromStanding(standing: number): DiplomaticStance {
  if (standing >= 60) return 'allied';
  if (standing >= 20) return 'friendly';
  if (standing <= -25) return 'hostile';
  return 'neutral';
}

export const DIPLOMATIC_GIFTS: readonly DiplomaticGiftDef[] = [
  { id: 'timber_gift', label: 'Send Timber Tribute', itemId: 'timber_log', count: 8, standingGain: 14 },
  { id: 'ingot_gift', label: 'Gift Forged Iron', itemId: 'iron_ingot', count: 3, standingGain: 22 },
  { id: 'gold_gift', label: 'Offer Gold Envoy Gift', itemId: 'gold_ingot', count: 1, standingGain: 32 },
];

const CARAVAN_PARK_DURATION_SEC = 45;
const CARAVAN_SPEED_TILES_PER_SEC = 2.4;
const ALLIED_AID_COOLDOWN_SEC = 180;
const ALLIED_TRIBUTE_INTERVAL_SEC = 180;
const ECONOMY_CYCLE_INTERVAL_SEC = 20;
const INTER_CITY_FULFILL_INTERVAL_SEC = 12;
const SURPLUS_PEDDLER_CHECK_INTERVAL_SEC = 35;
const CITY_SCOUT_FIRST_INTERVAL_SEC = 65;
const CITY_SCOUT_REPEAT_INTERVAL_SEC = 95;
const CITY_SCOUT_SPEED_TILES_PER_SEC = 3.1;

function facingFromDelta(dtx: number, dty: number, fallback: FacingDir): FacingDir {
  const sx = dtx - dty;
  const sy = dtx + dty;
  if (Math.abs(sx) < 0.02 && Math.abs(sy) < 0.02) return fallback;
  if (sy >= 0) return sx >= 0 ? 'SE' : 'SW';
  return sx >= 0 ? 'NE' : 'NW';
}

export class DiplomacyManager {
  private citySpecs: readonly NeighborCitySpec[] = [];
  private readonly states = new Map<CityId, CityDiplomacyState>();
  private readonly economies = new Map<CityId, CityEconomyState>();
  private ocean?: OceanCoastSpec;
  readonly openRequests: MarketRequest[] = [];
  readonly playerBuyRequests: PlayerBuyRequest[] = [];
  readonly tradeLedger: TradeLedgerEntry[] = [];
  readonly marketStockRules: MarketStockRule[] = [];
  readonly pendingPlayerOrders: PendingPlayerTradeOrder[] = [];
  readonly caravans: ActiveCaravan[] = [];
  readonly cityScouts: ActiveCityScout[] = [];

  private economyTimerSec = ECONOMY_CYCLE_INTERVAL_SEC;
  private interCityTimerSec = 6;
  private surplusCheckTimerSec = 22;
  private cityScoutTimerSec = CITY_SCOUT_FIRST_INTERVAL_SEC;
  private ambushRollTimerSec = 8;
  private nextCaravanCounter = 1;
  private nextScoutCounter = 1;
  private nextRequestCounter = 1;
  private nextOrderCounter = 1;
  private nextBuyReqCounter = 1;
  private nextLedgerCounter = 1;
  private simTimeSec = 0;
  private readonly listeners = new Set<() => void>();

  constructor(cities: readonly NeighborCitySpec[] = [], ocean?: OceanCoastSpec) {
    this.ocean = ocean;
    this.reset(cities, ocean);
  }

  setOcean(ocean?: OceanCoastSpec): void {
    this.ocean = ocean;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  private recordLedger(kind: TradeLedgerKind, summary: string): void {
    this.tradeLedger.unshift({
      id: `led-${this.nextLedgerCounter++}`,
      timeSec: Math.round(this.simTimeSec),
      kind,
      summary,
    });
    if (this.tradeLedger.length > 25) {
      this.tradeLedger.length = 25;
    }
  }

  private ensureCityEconomy(cityId: CityId): CityEconomyState {
    const existing = this.economies.get(cityId);
    if (existing) return existing;
    const created = createInitialCityEconomy(cityId);
    this.economies.set(cityId, created);
    return created;
  }

  setCities(cities: readonly NeighborCitySpec[]): void {
    this.citySpecs = cities;
    for (const c of cities) {
      if (!this.states.has(c.id)) {
        this.states.set(c.id, {
          id: c.id,
          standing: 0,
          discovered: false,
          tradesCompleted: 0,
          caravansWelcomed: 0,
          caravansAmbushed: 0,
          alliedAidCooldownSec: 0,
          tributeTimerSec: ALLIED_TRIBUTE_INTERVAL_SEC,
        });
      }
      this.ensureCityEconomy(c.id);
    }
    this.refreshOpenRequests();
    this.emit();
  }

  reset(cities?: readonly NeighborCitySpec[], ocean?: OceanCoastSpec): void {
    if (cities) this.citySpecs = cities;
    if (ocean !== undefined) this.ocean = ocean;
    this.states.clear();
    this.economies.clear();
    this.openRequests.length = 0;
    this.playerBuyRequests.length = 0;
    this.tradeLedger.length = 0;
    this.marketStockRules.length = 0;
    this.pendingPlayerOrders.length = 0;
    this.caravans.length = 0;
    this.cityScouts.length = 0;
    this.economyTimerSec = ECONOMY_CYCLE_INTERVAL_SEC;
    this.interCityTimerSec = 6;
    this.surplusCheckTimerSec = 22;
    this.cityScoutTimerSec = CITY_SCOUT_FIRST_INTERVAL_SEC;
    this.nextCaravanCounter = 1;
    this.nextScoutCounter = 1;
    this.nextRequestCounter = 1;
    this.nextOrderCounter = 1;
    this.nextBuyReqCounter = 1;
    this.nextLedgerCounter = 1;
    this.simTimeSec = 0;
    for (const c of this.citySpecs) {
      this.states.set(c.id, {
        id: c.id,
        standing: 0,
        discovered: false,
        tradesCompleted: 0,
        caravansWelcomed: 0,
        caravansAmbushed: 0,
        alliedAidCooldownSec: 0,
        tributeTimerSec: ALLIED_TRIBUTE_INTERVAL_SEC,
      });
      this.economies.set(c.id, createInitialCityEconomy(c.id));
    }
    this.refreshOpenRequests();
    this.emit();
  }

  getCitySpecs(): readonly NeighborCitySpec[] {
    return this.citySpecs;
  }

  getCitySpec(cityId: CityId): NeighborCitySpec | undefined {
    return this.citySpecs.find((c) => c.id === cityId);
  }

  getCityEconomy(cityId: CityId): CityEconomyState {
    return this.ensureCityEconomy(cityId);
  }

  getAllCityEconomies(): CityEconomyState[] {
    return this.citySpecs.map((c) => this.ensureCityEconomy(c.id));
  }

  getCityState(cityId: CityId): CityDiplomacyState {
    const existing = this.states.get(cityId);
    if (existing) return existing;
    const created: CityDiplomacyState = {
      id: cityId,
      standing: 0,
      discovered: false,
      tradesCompleted: 0,
      caravansWelcomed: 0,
      caravansAmbushed: 0,
      alliedAidCooldownSec: 0,
      tributeTimerSec: ALLIED_TRIBUTE_INTERVAL_SEC,
    };
    this.states.set(cityId, created);
    return created;
  }

  isCityDiscovered(cityId: CityId): boolean {
    return Boolean(this.getCityState(cityId).discovered);
  }

  getDiscoveredCities(): NeighborCitySpec[] {
    return this.citySpecs.filter((c) => this.isCityDiscovered(c.id));
  }

  getUndiscoveredCities(): NeighborCitySpec[] {
    return this.citySpecs.filter((c) => !this.isCityDiscovered(c.id));
  }

  private undiscoveredCityMessage(cityId: CityId): string {
    const spec = this.getCitySpec(cityId);
    const label = spec?.name ?? cityId;
    return `Discover ${label} first — explore the frontier, assign a Town Scout in Town [V], or await a City Military Scout!`;
  }

  discoverCity(
    cityId: CityId,
    by: CityDiscoverySource,
    scoutName?: string,
  ): DiplomacyEvent | null {
    const spec = this.getCitySpec(cityId);
    if (!spec) return null;
    const st = this.getCityState(cityId);
    if (st.discovered) return null;
    st.discovered = true;
    st.discoveredBy = by;
    st.discoveredAtSec = Math.round(this.simTimeSec);
    const msg =
      by === 'city_scout'
        ? `A military scout from ${spec.name} reached your settlement! Diplomatic contact & trade routes are now open.`
        : by === 'town_scout'
          ? `${scoutName ?? 'Your Town Scout'} discovered ${spec.name}! Trade & barter routes are now open.`
          : by === 'envoy'
            ? `Established first contact with ${spec.name}! Trade & barter routes are now open.`
            : `Discovered ${spec.name}! Trade routes & resource bartering are now open in Market [K].`;
    this.recordLedger('discovery', msg);
    this.emit();
    return {
      type: 'city_discovered',
      cityId: spec.id,
      cityName: spec.name,
      discoveredBy: by,
      tx: spec.centerTx,
      ty: spec.centerTy,
      message: msg,
    };
  }

  /** Computes a pure scarcity-based Age-of-Empires-style resource-for-resource barter quote. */
  quoteBarter(
    cityId: CityId,
    offerItemId: ItemId,
    wantItemId: ItemId,
    wantQty: number,
    marketStock: Partial<Record<ItemId, number>>,
    discountBonus = 0,
  ): BarterQuote {
    const eco = this.ensureCityEconomy(cityId);
    const cleanWant = Math.max(1, Math.floor(wantQty));
    const offerQuote = this.quoteItem(offerItemId, cityId, 'sell_to_city', marketStock, discountBonus);
    const wantQuote = this.quoteItem(wantItemId, cityId, 'buy_from_city', marketStock, discountBonus);
    const offerQtyRequired = Math.max(
      1,
      Math.ceil((wantQuote.unitFee * cleanWant) / Math.max(2, offerQuote.unitFee)),
    );
    const cityShortfallBonus = getCityShortfall(eco, offerItemId) > 0;
    const standingGain = Math.min(12, Math.max(4, Math.round(cleanWant * 0.8) + (cityShortfallBonus ? 3 : 0)));
    const bonusNote = cityShortfallBonus ? ' (+3 shortfall bonus!)' : '';
    return {
      offerItemId,
      wantItemId,
      wantQty: cleanWant,
      offerQtyRequired,
      offerUnitFee: offerQuote.unitFee,
      wantUnitFee: wantQuote.unitFee,
      cityShortfallBonus,
      standingGain,
      explanation: `Scarcity barter: ${offerQtyRequired}× ${getItemDef(offerItemId).name} for ${cleanWant}× ${getItemDef(wantItemId).name} (+${standingGain} Standing${bonusNote})`,
    };
  }

  /**
   * Executes a real resource-for-resource barter with a discovered non-hostile city.
   * - Standing beside the Envoy or visiting Caravan swaps instantly.
   * - Remote barter from Town dispatches a physical Barter Caravan to your Market Chest.
   */
  barterWithCity(
    cityId: CityId,
    offerItemId: ItemId,
    wantItemId: ItemId,
    wantQty: number,
    inventory: PlayerInventory,
    storage: StorageManager,
    buildings: BuildingManager,
    inTown: boolean,
    nearCityOrCaravan: boolean,
    discountBonus = 0,
  ): { ok: boolean; message: string; standingGain: number; caravan?: ActiveCaravan } {
    const spec = this.getCitySpec(cityId);
    if (!spec) return { ok: false, message: 'City not found.', standingGain: 0 };
    if (!this.isCityDiscovered(cityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(cityId), standingGain: 0 };
    }
    if (this.getStance(cityId) === 'hostile') {
      return { ok: false, message: `${spec.name} is Hostile! Restore peace before bartering.`, standingGain: 0 };
    }
    if (offerItemId === wantItemId) {
      return { ok: false, message: 'Choose two different resources to barter.', standingGain: 0 };
    }
    const cleanWant = Math.max(1, Math.floor(wantQty));
    const eco = this.ensureCityEconomy(cityId);
    const avail = getCityAvailableForTrade(eco, wantItemId);
    if (avail < cleanWant) {
      return {
        ok: false,
        message: `${spec.name} only has ${avail}× ${getItemDef(wantItemId).name} available above reserve.`,
        standingGain: 0,
      };
    }
    const marketStock = storage.getMarketStockCounts(buildings);
    const quote = this.quoteBarter(cityId, offerItemId, wantItemId, cleanWant, marketStock, discountBonus);
    const have = storage.getAvailableCount(offerItemId, inventory, inTown);
    if (have < quote.offerQtyRequired) {
      return {
        ok: false,
        message: `Need ${quote.offerQtyRequired}× ${getItemDef(offerItemId).name} (have ${have}${inTown ? ' in Pack + Town' : ' in Pack'}).`,
        standingGain: 0,
      };
    }

    let transport: ReturnType<DiplomacyManager['planCityCaravanTransport']> | null = null;
    if (!nearCityOrCaravan) {
      transport = this.planCityCaravanTransport(cityId, cleanWant);
      if (!transport.canDispatch) {
        return {
          ok: false,
          message: `All of ${spec.name}'s ${eco.cartsTotal} trade carts are currently out on routes.`,
          standingGain: 0,
        };
      }
    }

    // Real conservation: player items -> city stock; city stock -> player or Barter Caravan
    storage.consumeAvailable(offerItemId, quote.offerQtyRequired, inventory, inTown);
    addCityStock(eco, offerItemId, quote.offerQtyRequired);
    const taken = takeCityStock(eco, wantItemId, cleanWant);

    let caravan: ActiveCaravan | undefined;
    if (nearCityOrCaravan) {
      let left = inTown ? storage.addItemToTownChests(wantItemId, taken) : taken;
      if (left > 0) left = inventory.addItem(wantItemId, left);
      if (left > 0) storage.addItemToTownChests(wantItemId, left);
    } else if (transport) {
      const start = spec.caravanRoute[0] ?? { tx: spec.centerTx, ty: spec.centerTy + 4.5 };
      caravan = {
        id: `caravan-barter-${spec.id}-${this.nextCaravanCounter++}`,
        cityId: spec.id,
        cityName: spec.name,
        bannerTintHex: spec.bannerTintHex,
        tx: start.tx,
        ty: start.ty,
        facing: 'SE',
        state: 'to_village',
        direction: 'incoming',
        originCityId: spec.id,
        deliverToMarketChest: true,
        isBarterDelivery: true,
        packDonkeys: transport.packDonkeys,
        draftHorses: transport.draftHorses,
        handPushed: transport.handPushed,
        speedMult: transport.speedMult,
        route: spec.caravanRoute,
        routeIndex: Math.min(1, spec.caravanRoute.length - 1),
        parkTimerSec: 12,
        walkPhase: 0,
        cargo: [{ itemId: wantItemId, count: taken }],
        escortedBonusAwarded: false,
      };
      this.caravans.push(caravan);
    }

    const change = this.adjustStanding(cityId, quote.standingGain);
    this.getCityState(cityId).tradesCompleted += 1;
    const deliveryNote = nearCityOrCaravan ? 'swapped in person' : 'Barter Caravan dispatched';
    const stanceNote = change.oldStance !== change.newStance ? ` — Stance shifted to ${change.newStance.toUpperCase()}!` : '';
    const msg = `Bartered ${quote.offerQtyRequired}× ${getItemDef(offerItemId).name} for ${taken}× ${getItemDef(wantItemId).name} with ${spec.name} (+${quote.standingGain} Standing, ${deliveryNote})${stanceNote}`;
    this.recordLedger('barter', msg);
    this.emit();
    return { ok: true, message: msg, standingGain: quote.standingGain, caravan };
  }

  /**
   * Dispatches a City Military Scout from an undiscovered city to patrol toward camp & establish first contact!
   */
  spawnCityScoutNow(cityId?: CityId): ActiveCityScout | null {
    const candidates = cityId
      ? this.citySpecs.filter((c) => c.id === cityId)
      : this.getUndiscoveredCities().filter((c) => !this.cityScouts.some((s) => s.cityId === c.id));
    if (candidates.length === 0) return null;
    const spec = candidates[Math.floor(Math.random() * candidates.length)];
    const start = spec.caravanRoute[0] ?? { tx: spec.centerTx, ty: spec.centerTy + 4.5 };
    const frac = 0.38;
    const scout: ActiveCityScout = {
      id: `city-scout-${spec.id}-${this.nextScoutCounter++}`,
      cityId: spec.id,
      cityName: spec.name,
      bannerTintHex: spec.bannerTintHex,
      tx: start.tx,
      ty: start.ty,
      facing: facingFromDelta(TOWN_CENTER_TX - start.tx, TOWN_CENTER_TY - start.ty, 'SE'),
      walkPhase: 0,
      state: 'patrolling',
      waypointTx: start.tx + (TOWN_CENTER_TX - start.tx) * frac,
      waypointTy: start.ty + (TOWN_CENTER_TY - start.ty) * frac,
      patrolStepsLeft: 3,
      lingerTimerSec: 0,
    };
    this.cityScouts.push(scout);
    this.emit();
    return scout;
  }

  getStance(cityId: CityId): DiplomaticStance {
    return getStanceFromStanding(this.getCityState(cityId).standing);
  }

  getHostileCities(): NeighborCitySpec[] {
    return this.citySpecs.filter((c) => this.getStance(c.id) === 'hostile');
  }

  getAlliedCities(): NeighborCitySpec[] {
    return this.citySpecs.filter((c) => this.getStance(c.id) === 'allied');
  }

  getOpenRequests(): readonly MarketRequest[] {
    return this.openRequests.filter((r) => r.status === 'open' && getRequestRemaining(r) > 0);
  }

  getOpenPlayerBuyRequests(): readonly PlayerBuyRequest[] {
    return this.playerBuyRequests.filter((r) => r.status === 'open');
  }

  /** Posts a standing player Buy Request fulfilled automatically whenever a non-hostile city has surplus <= maxUnitFee */
  postPlayerBuyRequest(
    itemId: ItemId,
    qty: number,
    maxUnitFee: number,
    buildings: BuildingManager,
  ): { ok: boolean; message: string; request?: PlayerBuyRequest } {
    if (getActiveMarketBuildings(buildings).length === 0) {
      return { ok: false, message: 'Build a Market Depot Chest (B Build Menu) first!' };
    }
    const openCount = this.playerBuyRequests.filter((r) => r.status === 'open').length;
    if (openCount >= 6) {
      return { ok: false, message: 'Maximum of 6 open Buy Requests active — cancel or wait for one first.' };
    }
    const cleanQty = Math.max(1, Math.min(50, Math.floor(qty)));
    const cleanMaxFee = Math.max(1, Math.floor(maxUnitFee));
    const req: PlayerBuyRequest = {
      id: `preq-${this.nextBuyReqCounter++}`,
      itemId,
      quantityRequested: cleanQty,
      quantityInTransit: 0,
      quantityFulfilled: 0,
      maxUnitFee: cleanMaxFee,
      createdAtSec: this.simTimeSec,
      status: 'open',
    };
    this.playerBuyRequests.push(req);
    this.emit();
    return {
      ok: true,
      request: req,
      message: `Posted Buy Request: ${cleanQty}× ${getItemDef(itemId).name} (max ${cleanMaxFee}c/ea).`,
    };
  }

  cancelPlayerBuyRequest(requestId: string): boolean {
    const idx = this.playerBuyRequests.findIndex((r) => r.id === requestId && r.status === 'open');
    if (idx < 0) return false;
    this.playerBuyRequests.splice(idx, 1);
    this.emit();
    return true;
  }

  /** Allows exporting any real item currently in the player's Market Chest to any non-hostile city even without an open request */
  queueDirectExportOrder(
    destCityId: CityId,
    itemId: ItemId,
    qty: number,
    buildings: BuildingManager,
    storage: StorageManager,
    livestock?: LivestockManager,
    maxHandPushers = 1,
    requestedEscorts = 0,
  ): { ok: boolean; message: string; orders?: PendingPlayerTradeOrder[] } {
    const spec = this.getCitySpec(destCityId);
    if (!spec) return { ok: false, message: 'Destination city not found.' };
    if (!this.isCityDiscovered(destCityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(destCityId) };
    }
    if (this.getStance(destCityId) === 'hostile') {
      return { ok: false, message: `${spec.name} is Hostile! Restore peace first.` };
    }
    if (getActiveMarketBuildings(buildings).length === 0) {
      return { ok: false, message: 'Build a Market Depot Chest (B Build Menu) first!' };
    }
    const idleCarts = this.getIdleTradeCartIds(buildings);
    if (idleCarts.length === 0) {
      return { ok: false, message: 'Build a Trade Cart (B Build Menu) first!' };
    }
    const marketStock = storage.getMarketStockCounts(buildings);
    const have = marketStock[itemId] ?? 0;
    const alreadyQueued = this.pendingPlayerOrders.reduce(
      (s, o) => s + o.items.filter((it) => it.itemId === itemId).reduce((a, b) => a + b.count, 0),
      0,
    );
    const avail = Math.max(0, have - alreadyQueued);
    const cleanQty = Math.min(Math.max(1, Math.floor(qty)), avail);
    if (cleanQty <= 0) {
      return { ok: false, message: `No unqueued ${getItemDef(itemId).name} available in your Market Chest.` };
    }
    const directId = `direct-${destCityId}-${itemId}-${this.nextOrderCounter}`;
    const draft = livestock?.getAvailableDraftAnimals(this.getReservedAnimalIds()) ?? { donkeys: [], horses: [] };
    const batchPlan = computeOrderBatchPlan(
      [{ requestId: directId, itemId, count: cleanQty }],
      idleCarts,
      draft.donkeys.map((d) => d.id),
      draft.horses.map((h) => h.id),
      maxHandPushers,
    );
    if (!batchPlan.ok) return { ok: false, message: batchPlan.reason ?? 'Cannot queue export.' };

    const created: PendingPlayerTradeOrder[] = [];
    for (const batch of batchPlan.batches) {
      const order: PendingPlayerTradeOrder = {
        id: `porder-${this.nextOrderCounter++}`,
        requestId: directId,
        destCityId,
        itemId,
        requestedQty: batch.totalLoad,
        items: batch.items.map((it) => ({ ...it })),
        assignedVillagerId: null,
        autoTriggered: false,
        createdAtSec: this.simTimeSec,
        handPushed: batch.handPushed,
        speedMult: batch.speedMult,
        requestedEscorts: Math.max(0, Math.min(2, Math.floor(requestedEscorts))),
      };
      this.pendingPlayerOrders.push(order);
      created.push(order);
    }
    this.emit();
    return {
      ok: true,
      orders: created,
      message: `Queued Direct Surplus Export: ${cleanQty}× ${getItemDef(itemId).name} → ${spec.name}!`,
    };
  }

  tryFulfillPlayerBuyRequests(
    buildings: BuildingManager,
    storage: StorageManager,
    playerStats: PlayerStats,
    discountBonus = 0,
  ): DiplomacyEvent[] {
    const events: DiplomacyEvent[] = [];
    if (getActiveMarketBuildings(buildings).length === 0) return events;
    const marketStock = storage.getMarketStockCounts(buildings);

    for (let i = this.playerBuyRequests.length - 1; i >= 0; i--) {
      const req = this.playerBuyRequests[i];
      if (req.status !== 'open') continue;
      const rem = getPlayerBuyRequestRemaining(req);
      if (rem <= 0) {
        if (req.quantityFulfilled >= req.quantityRequested) req.status = 'fulfilled';
        continue;
      }

      // Pick cheapest non-hostile city with real surplus and a free cart that fits maxUnitFee
      let best: {
        spec: NeighborCitySpec;
        eco: CityEconomyState;
        avail: number;
        unitFee: number;
        transport: { canDispatch: boolean; maxLoad: number; packDonkeys: number; draftHorses: number; handPushed: boolean; speedMult: number };
      } | null = null;
      for (const spec of this.citySpecs) {
        if (!this.isCityDiscovered(spec.id)) continue;
        if (this.getStance(spec.id) === 'hostile') continue;
        const eco = this.ensureCityEconomy(spec.id);
        const avail = getCityAvailableForTrade(eco, req.itemId);
        if (avail <= 0) continue;
        const transport = this.planCityCaravanTransport(spec.id, Math.min(rem, avail, 14));
        if (!transport.canDispatch) continue;
        const quote = this.quoteItem(req.itemId, spec.id, 'buy_from_city', marketStock, discountBonus);
        if (quote.unitFee > req.maxUnitFee) continue;
        if (!best || quote.unitFee < best.unitFee) {
          best = { spec, eco, avail, unitFee: quote.unitFee, transport };
        }
      }
      if (!best) continue;

      const affordable = Math.floor(playerStats.coins / best.unitFee);
      const qty = Math.min(rem, best.avail, affordable, 14, best.transport.maxLoad);
      if (qty <= 0) continue;

      const totalFee = qty * best.unitFee;
      playerStats.spendCoins(totalFee);
      best.eco.coins += totalFee;
      const taken = takeCityStock(best.eco, req.itemId, qty);
      req.quantityInTransit += taken;

      const start = best.spec.caravanRoute[0] ?? { tx: best.spec.centerTx, ty: best.spec.centerTy + 4.5 };
      this.caravans.push({
        id: `caravan-breq-${best.spec.id}-${this.nextCaravanCounter++}`,
        cityId: best.spec.id,
        cityName: best.spec.name,
        bannerTintHex: best.spec.bannerTintHex,
        tx: start.tx,
        ty: start.ty,
        facing: 'SE',
        state: 'to_village',
        direction: 'incoming',
        originCityId: best.spec.id,
        playerBuyRequestId: req.id,
        deliverToMarketChest: true,
        packDonkeys: best.transport.packDonkeys,
        draftHorses: best.transport.draftHorses,
        handPushed: best.transport.handPushed,
        speedMult: best.transport.speedMult,
        route: best.spec.caravanRoute,
        routeIndex: Math.min(1, best.spec.caravanRoute.length - 1),
        parkTimerSec: 12,
        walkPhase: 0,
        cargo: [{ itemId: req.itemId, count: taken }],
        escortedBonusAwarded: false,
      });

      const msg = `${best.spec.name} accepted your Buy Request: ${taken}× ${getItemDef(req.itemId).name} for ${totalFee}c (${best.unitFee}c/ea)!`;
      this.recordLedger('player_import', msg);
      events.push({
        type: 'caravan_arrived',
        cityId: best.spec.id,
        cityName: best.spec.name,
        message: msg,
      });
      this.emit();
    }
    return events;
  }

  getMarketStockRules(): readonly MarketStockRule[] {
    return this.marketStockRules;
  }

  setMarketStockRule(itemId: ItemId, enabled: boolean, keepInTown: number): void {
    const cleanKeep = Math.max(0, Math.floor(keepInTown));
    const existing = this.marketStockRules.find((r) => r.itemId === itemId);
    if (existing) {
      existing.enabled = enabled;
      existing.keepInTown = cleanKeep;
    } else {
      this.marketStockRules.push({ itemId, enabled, keepInTown: cleanKeep });
    }
    this.emit();
  }

  getPendingOrders(): readonly PendingPlayerTradeOrder[] {
    return this.pendingPlayerOrders;
  }

  getClaimablePlayerOrder(villagerId: string): PendingPlayerTradeOrder | null {
    const mine = this.pendingPlayerOrders.find((o) => o.assignedVillagerId === villagerId);
    if (mine) return mine;
    return this.pendingPlayerOrders.find((o) => o.assignedVillagerId === null) ?? null;
  }

  assignVillagerToOrder(orderId: string, villagerId: string | null): void {
    const o = this.pendingPlayerOrders.find((x) => x.id === orderId);
    if (!o) return;
    o.assignedVillagerId = villagerId;
  }

  getCaravanById(caravanId: string): ActiveCaravan | undefined {
    return this.caravans.find((c) => c.id === caravanId);
  }

  /** True if a built `trade_cart` building is reserved by an active caravan OR staged order */
  isCartInUse(buildingId: string): boolean {
    if (this.caravans.some((c) => c.cartBuildingIds?.includes(buildingId))) return true;
    return this.pendingPlayerOrders.some((o) => o.stagedCartIds?.includes(buildingId));
  }

  /** True once a built `trade_cart` has been physically rolled out of its bay (staging fetched or on road) */
  isCartPhysicallyAway(buildingId: string): boolean {
    if (this.caravans.some((c) => c.cartBuildingIds?.includes(buildingId))) return true;
    return this.pendingPlayerOrders.some((o) => o.stagedCartsFetched && o.stagedCartIds?.includes(buildingId));
  }

  isShipInUse(buildingId: string): boolean {
    if (this.caravans.some((c) => c.shipBuildingId === buildingId)) return true;
    return this.pendingPlayerOrders.some((o) => o.stagedShipId === buildingId);
  }

  isShipPhysicallyAway(buildingId: string): boolean {
    return this.caravans.some((c) => c.shipBuildingId === buildingId);
  }

  getIdleTradeShipIds(buildings: BuildingManager): string[] {
    return getActiveTradeShipBuildings(buildings)
      .filter((b) => !this.isShipInUse(b.id))
      .map((b) => b.id);
  }

  getCityShipsInUse(cityId: CityId): number {
    let count = 0;
    for (const c of this.caravans) {
      if (c.transportMode !== 'sea') continue;
      if (c.direction === 'inter_city' && c.originCityId === cityId) count++;
      else if (c.direction === 'incoming' && c.cityId === cityId) count++;
    }
    return count;
  }

  /** Explains why a built `trade_cart` cannot currently be demolished, or `null` if it is idle. */
  getCartDemolishBlockReason(buildingId: string): string | null {
    const active = this.caravans.find((c) => c.cartBuildingIds?.includes(buildingId));
    if (active) {
      const cityName = active.cityName || this.getCitySpec(active.cityId)?.name || 'a neighboring city';
      const motion =
        active.state === 'to_village'
          ? 'returning from'
          : active.state === 'parked'
            ? 'unloading at'
            : 'heading to';
      return `Cannot demolish: cart is currently on a trade route (${motion} ${cityName}).`;
    }
    if (this.pendingPlayerOrders.some((o) => o.stagedCartIds?.includes(buildingId))) {
      return 'Cannot demolish: a Trader NPC is currently staging or loading this cart.';
    }
    return null;
  }

  /** Returns IDs of draft animals currently staged by any pending order */
  getReservedAnimalIds(): Set<string> {
    const set = new Set<string>();
    for (const o of this.pendingPlayerOrders) {
      if (o.stagedAnimalIds) {
        for (const id of o.stagedAnimalIds) set.add(id);
      }
    }
    return set;
  }

  /** Sums quantity already queued (not yet launched) for a specific `MarketRequest` */
  getQueuedQtyForRequest(requestId: string): number {
    let total = 0;
    for (const o of this.pendingPlayerOrders) {
      for (const entry of o.items) {
        if (entry.requestId === requestId) total += entry.count;
      }
    }
    return total;
  }

  getIdleTradeCartIds(buildings: BuildingManager): string[] {
    return getActiveTradeCartBuildings(buildings)
      .filter((b) => !this.isCartInUse(b.id))
      .map((b) => b.id);
  }

  getTotalBuiltTradeCartCount(buildings: BuildingManager): number {
    return getActiveTradeCartBuildings(buildings).length;
  }

  getCityCartsInUse(cityId: CityId): number {
    let count = 0;
    for (const c of this.caravans) {
      if (c.direction === 'inter_city' && c.originCityId === cityId) count++;
      else if (c.direction === 'incoming' && c.cityId === cityId) count++;
    }
    return count;
  }

  getCityDraftAnimalsInUse(cityId: CityId): { donkeys: number; horses: number } {
    let donkeys = 0;
    let horses = 0;
    for (const c of this.caravans) {
      const fromCity =
        (c.direction === 'inter_city' && c.originCityId === cityId) ||
        (c.direction === 'incoming' && c.cityId === cityId);
      if (!fromCity) continue;
      donkeys += c.packDonkeys ?? 0;
      horses += c.draftHorses ?? 0;
    }
    return { donkeys, horses };
  }

  getCityFleetSummary(cityId: CityId): {
    cartsTotal: number;
    cartsInUse: number;
    cartsIdle: number;
    shipsTotal: number;
    shipsInUse: number;
    shipsIdle: number;
    donkeysTotal: number;
    donkeysFree: number;
    horsesTotal: number;
    horsesFree: number;
  } {
    const eco = this.ensureCityEconomy(cityId);
    const cartsInUse = this.getCityCartsInUse(cityId);
    const shipsTotal = eco.shipsTotal ?? 0;
    const shipsInUse = this.getCityShipsInUse(cityId);
    const inUse = this.getCityDraftAnimalsInUse(cityId);
    const donkeysTotal = getCityHerd(eco, 'donkey');
    const horsesTotal = getCityHerd(eco, 'horse');
    return {
      cartsTotal: eco.cartsTotal,
      cartsInUse,
      cartsIdle: Math.max(0, eco.cartsTotal - cartsInUse),
      shipsTotal,
      shipsInUse,
      shipsIdle: Math.max(0, shipsTotal - shipsInUse),
      donkeysTotal,
      donkeysFree: Math.max(0, donkeysTotal - inUse.donkeys),
      horsesTotal,
      horsesFree: Math.max(0, horsesTotal - inUse.horses),
    };
  }

  getCityHerdSummary(cityId: CityId): Array<{
    species: LivestockSpecies;
    herd: number;
    reserve: number;
    available: number;
  }> {
    const eco = this.ensureCityEconomy(cityId);
    return CITY_LIVESTOCK_SPECIES.map((species) => ({
      species,
      herd: getCityHerd(eco, species),
      reserve: getCityHerdReserve(eco, species),
      available: getCityHerdAvailableForTrade(eco, species),
    }));
  }

  getLivestockQuote(
    cityId: CityId,
    species: LivestockSpecies,
    mode: 'buy_from_city' | 'sell_to_city',
    discountBonus = 0,
  ): ScarcityQuote {
    const target = this.ensureCityEconomy(cityId);
    return computeLivestockScarcityQuote(species, target, this.getAllCityEconomies(), mode, discountBonus);
  }

  planCityCaravanTransport(
    cityId: CityId,
    desiredQty: number,
  ): {
    canDispatch: boolean;
    maxLoad: number;
    packDonkeys: number;
    draftHorses: number;
    handPushed: boolean;
    speedMult: number;
  } {
    const eco = this.ensureCityEconomy(cityId);
    if (this.getCityCartsInUse(cityId) >= eco.cartsTotal) {
      return { canDispatch: false, maxLoad: 0, packDonkeys: 0, draftHorses: 0, handPushed: false, speedMult: 1 };
    }
    const inUse = this.getCityDraftAnimalsInUse(cityId);
    const freeDonkeys = Math.max(0, getCityHerd(eco, 'donkey') - inUse.donkeys);
    const freeHorses = Math.max(0, getCityHerd(eco, 'horse') - inUse.horses);

    if (freeDonkeys > 0 && (desiredQty > HORSE_CART_CAPACITY || freeHorses === 0)) {
      return {
        canDispatch: true,
        maxLoad: DONKEY_CART_CAPACITY,
        packDonkeys: 1,
        draftHorses: 0,
        handPushed: false,
        speedMult: DONKEY_SPEED_MULT,
      };
    }
    if (freeHorses > 0) {
      return {
        canDispatch: true,
        maxLoad: HORSE_CART_CAPACITY,
        packDonkeys: 0,
        draftHorses: 1,
        handPushed: false,
        speedMult: HORSE_SPEED_MULT,
      };
    }
    return {
      canDispatch: true,
      maxLoad: HAND_PUSH_CART_CAPACITY,
      packDonkeys: 0,
      draftHorses: 0,
      handPushed: true,
      speedMult: HAND_PUSH_SPEED_MULT,
    };
  }

  /** Buys a real animal from a city's herd surplus using scarcity-priced Coins. */
  buyLivestockFromCity(
    cityId: CityId,
    species: LivestockSpecies,
    livestock: LivestockManager,
    buildings: BuildingManager,
    playerStats: PlayerStats,
    discountBonus: number,
    spawnTx: number,
    spawnTy: number,
    storage?: StorageManager,
  ): { ok: boolean; message: string; animalId?: string } {
    const spec = this.getCitySpec(cityId);
    if (!spec) return { ok: false, message: 'City not found.' };
    if (!this.isCityDiscovered(cityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(cityId) };
    }
    if (this.getStance(cityId) === 'hostile') {
      return { ok: false, message: `${spec.name} is Hostile! Restore peace before buying livestock.` };
    }
    const def = LIVESTOCK_DEFS[species];
    const eco = this.ensureCityEconomy(cityId);
    const herd = getCityHerd(eco, species);
    const reserve = getCityHerdReserve(eco, species);
    const avail = getCityHerdAvailableForTrade(eco, species);
    if (avail < 1) {
      return {
        ok: false,
        message: `${spec.name} has no surplus ${def.label}s above reserve (${herd}/${reserve}).`,
      };
    }
    const quote = this.getLivestockQuote(cityId, species, 'buy_from_city', discountBonus);
    if (playerStats.coins < quote.unitFee) {
      return {
        ok: false,
        message: `Need ${quote.unitFee} Coins (${quote.scarcityLabel}), have ${playerStats.coins}.`,
      };
    }
    playerStats.spendCoins(quote.unitFee);
    eco.coins += quote.unitFee;
    takeCityHerd(eco, species, 1);
    const animal = livestock.spawnPurchasedAnimal(species, buildings, spawnTx, spawnTy, storage);
    const st = this.getCityState(cityId);
    st.tradesCompleted += 1;
    const msg = `Bought ${animal.name} (${def.label}) from ${spec.name} for ${quote.unitFee} Coins (${quote.scarcityLabel})!`;
    this.recordLedger('player_import', msg);
    this.emit();
    return { ok: true, message: msg, animalId: animal.id };
  }

  /** Sells an adult owned animal directly to a city's real herd for scarcity-priced Coins. */
  sellLivestockDirectToCity(
    cityId: CityId,
    animalId: string,
    liveDelivered: boolean,
    livestock: LivestockManager,
    storage: StorageManager,
    inventory: PlayerInventory,
    playerStats: PlayerStats,
    discountBonus = 0,
  ): { ok: boolean; message: string; standingGain: number } {
    const spec = this.getCitySpec(cityId);
    if (!spec) return { ok: false, message: 'City not found.', standingGain: 0 };
    if (!this.isCityDiscovered(cityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(cityId), standingGain: 0 };
    }
    if (this.getStance(cityId) === 'hostile') {
      return { ok: false, message: `${spec.name} is Hostile! Restore peace before selling livestock.`, standingGain: 0 };
    }
    const animal = livestock.getById(animalId);
    if (!animal || !animal.owned || animal.inTransitCaravanId) {
      return { ok: false, message: 'Animal is not available to sell.', standingGain: 0 };
    }
    if (animal.lifeStage !== 'adult') {
      return { ok: false, message: `Wait until ${animal.name} grows into an adult before selling.`, standingGain: 0 };
    }
    const eco = this.ensureCityEconomy(cityId);
    if (getCityHerd(eco, animal.species) >= MAX_CITY_HERD_PER_SPECIES) {
      return {
        ok: false,
        message: `${spec.name}'s ${LIVESTOCK_DEFS[animal.species].label} herd is at capacity (${MAX_CITY_HERD_PER_SPECIES}).`,
        standingGain: 0,
      };
    }
    const quote = this.getLivestockQuote(cityId, animal.species, 'sell_to_city', discountBonus);
    const payout = liveDelivered ? Math.ceil(quote.unitFee * 1.25) : quote.unitFee;
    const paid = Math.min(eco.coins, payout);
    if (paid < Math.max(10, Math.floor(payout * 0.5))) {
      return {
        ok: false,
        message: `${spec.name}'s treasury is too low (${eco.coins}c) to buy ${animal.name} right now.`,
        standingGain: 0,
      };
    }
    const removed = livestock.removeSoldAnimal(animalId, storage, inventory);
    if (!removed.ok) {
      return { ok: false, message: removed.message ?? 'Could not sell animal.', standingGain: 0 };
    }
    addCityHerd(eco, animal.species, 1);
    eco.coins -= paid;
    playerStats.addCoins(paid);
    const standingGain = liveDelivered ? 8 : 6;
    this.adjustStanding(cityId, standingGain);
    this.getCityState(cityId).tradesCompleted += 1;
    const bonusNote = liveDelivered ? ' (+25% Live Delivery!)' : '';
    const bagNote = removed.evacuated > 0 ? ` · ${removed.evacuated} saddlebag items returned` : '';
    const msg = `Sold ${animal.name} (${LIVESTOCK_DEFS[animal.species].label}) to ${spec.name} for ${paid} Coins${bonusNote}${bagNote}!`;
    this.recordLedger('player_export', msg);
    this.emit();
    return { ok: true, message: msg, standingGain };
  }

  previewRequestLogistics(
    request: MarketRequest,
    buildings: BuildingManager,
    storage: StorageManager,
    livestock: LivestockManager,
    maxHandPushers = 1,
  ): LogisticsPlan {
    const marketStock = storage.getMarketStockCounts(buildings);
    const have = marketStock[request.itemId] ?? 0;
    const queued = this.getQueuedQtyForRequest(request.id);
    const unqueuedNeed = Math.max(0, getRequestRemaining(request) - queued);
    const idleCarts = this.getIdleTradeCartIds(buildings);
    const draft = livestock.getAvailableDraftAnimals(this.getReservedAnimalIds());
    if (draft.donkeys.length === 0 && draft.horses.length === 0 && maxHandPushers > 1 && idleCarts.length > 1) {
      const batch = computeOrderBatchPlan(
        [{ requestId: request.id, itemId: request.itemId, count: Math.min(unqueuedNeed, have) }],
        idleCarts,
        [],
        [],
        maxHandPushers,
      );
      if (batch.ok && batch.batches.length > 1) {
        const totalLoad = batch.batches.reduce((s, b) => s + b.totalLoad, 0);
        return {
          ok: true,
          totalLoad,
          cartIds: idleCarts.slice(0, batch.batches.length),
          donkeyIds: [],
          horseIds: [],
          handPushed: true,
          speedMult: batch.batches[0].speedMult,
          summary: batch.summary,
        };
      }
    }
    return planCaravanLogistics(
      unqueuedNeed,
      have,
      idleCarts,
      draft.donkeys.map((d) => d.id),
      draft.horses.map((h) => h.id),
    );
  }

  quoteItem(
    itemId: ItemId,
    cityId: CityId,
    mode: 'buy_from_city' | 'sell_to_city',
    playerMarketStock: Partial<Record<ItemId, number>>,
    discountBonus = 0,
  ): ScarcityQuote {
    const stance = this.getStance(cityId);
    const stanceDisc = stance === 'allied' ? 0.2 : stance === 'friendly' ? 0.1 : 0;
    return computeScarcityQuote(
      itemId,
      this.ensureCityEconomy(cityId),
      this.getAllCityEconomies(),
      this.openRequests,
      playerMarketStock,
      mode,
      discountBonus + stanceDisc,
    );
  }

  /**
   * Generates/refreshes real `MarketRequest`s for items where a city is genuinely below its reserve target.
   */
  refreshOpenRequests(): void {
    for (const spec of this.citySpecs) {
      const eco = this.ensureCityEconomy(spec.id);

      // Clean up completed or no-longer-needed requests
      for (let i = this.openRequests.length - 1; i >= 0; i--) {
        const r = this.openRequests[i];
        if (r.requesterCityId !== spec.id) continue;
        if (r.status !== 'open' || r.quantityFulfilled >= r.quantityRequested) {
          r.status = 'fulfilled';
          this.openRequests.splice(i, 1);
        }
      }

      const existingForCity = this.openRequests.filter((r) => r.requesterCityId === spec.id && r.status === 'open');
      if (existingForCity.length >= MAX_OPEN_REQUESTS_PER_CITY) continue;

      const existingItems = new Set(existingForCity.map((r) => r.itemId));
      const shortfalls = TRADABLE_MARKET_ITEMS.map((itemId) => ({
        itemId,
        shortfall: getCityShortfall(eco, itemId),
      }))
        .filter((x) => x.shortfall >= 3 && !existingItems.has(x.itemId))
        .sort((a, b) => b.shortfall - a.shortfall);

      const slots = MAX_OPEN_REQUESTS_PER_CITY - existingForCity.length;
      for (let i = 0; i < Math.min(slots, shortfalls.length); i++) {
        const s = shortfalls[i];
        this.openRequests.push({
          id: `req-${spec.id}-${this.nextRequestCounter++}`,
          requesterCityId: spec.id,
          itemId: s.itemId,
          quantityRequested: Math.max(4, Math.min(24, s.shortfall)),
          quantityInTransit: 0,
          quantityFulfilled: 0,
          createdAtSec: this.simTimeSec,
          status: 'open',
        });
      }
    }
  }

  /**
   * Player requests real surplus goods from a neighboring city on the Market Exchange.
   * Immediately transfers scarcity-priced Coins to the city, deducts real stock from the city,
   * and dispatches an incoming physical caravan delivering straight to the player's Market Chest!
   */
  requestGoodsFromCity(
    cityId: CityId,
    itemId: ItemId,
    qty: number,
    playerStats: PlayerStats,
    buildings: BuildingManager,
    storage: StorageManager,
    discountBonus = 0,
  ): { ok: boolean; message: string; caravan?: ActiveCaravan } {
    const spec = this.getCitySpec(cityId);
    if (!spec) return { ok: false, message: 'City not found.' };
    if (!this.isCityDiscovered(cityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(cityId) };
    }
    if (this.getStance(cityId) === 'hostile') {
      return { ok: false, message: `${spec.name} is Hostile! Restore peace before ordering goods.` };
    }
    if (getActiveMarketBuildings(buildings).length === 0) {
      return { ok: false, message: 'Build a Market Depot Chest (B Build Menu) first to receive deliveries!' };
    }
    const cleanQty = Math.max(1, Math.floor(qty));
    const eco = this.ensureCityEconomy(cityId);
    const avail = getCityAvailableForTrade(eco, itemId);
    if (avail < cleanQty) {
      return {
        ok: false,
        message: `${spec.name} only has ${avail}× ${getItemDef(itemId).name} available above reserve.`,
      };
    }
    const transport = this.planCityCaravanTransport(cityId, cleanQty);
    if (!transport.canDispatch) {
      return {
        ok: false,
        message: `All of ${spec.name}'s ${eco.cartsTotal} trade carts are currently out on routes.`,
      };
    }
    const finalQty = Math.min(cleanQty, transport.maxLoad);
    const marketStock = storage.getMarketStockCounts(buildings);
    const quote = this.quoteItem(itemId, cityId, 'buy_from_city', marketStock, discountBonus);
    const totalFee = quote.unitFee * finalQty;
    if (playerStats.coins < totalFee) {
      return {
        ok: false,
        message: `Need ${totalFee} Coins (${quote.unitFee} each · ${quote.scarcityLabel}), have ${playerStats.coins}.`,
      };
    }

    // Real conservation: Coins player -> city; Items city -> caravan
    playerStats.spendCoins(totalFee);
    eco.coins += totalFee;
    const taken = takeCityStock(eco, itemId, finalQty);
    const start = spec.caravanRoute[0] ?? { tx: spec.centerTx, ty: spec.centerTy + 4.5 };
    const caravan: ActiveCaravan = {
      id: `caravan-order-${spec.id}-${this.nextCaravanCounter++}`,
      cityId: spec.id,
      cityName: spec.name,
      bannerTintHex: spec.bannerTintHex,
      tx: start.tx,
      ty: start.ty,
      facing: 'SE',
      state: 'to_village',
      direction: 'incoming',
      originCityId: spec.id,
      deliverToMarketChest: true,
      packDonkeys: transport.packDonkeys,
      draftHorses: transport.draftHorses,
      handPushed: transport.handPushed,
      speedMult: transport.speedMult,
      route: spec.caravanRoute,
      routeIndex: Math.min(1, spec.caravanRoute.length - 1),
      parkTimerSec: 18,
      walkPhase: 0,
      cargo: [{ itemId, count: taken }],
      escortedBonusAwarded: false,
    };
    this.caravans.push(caravan);
    this.emit();
    return {
      ok: true,
      caravan,
      message: `Ordered ${taken}× ${getItemDef(itemId).name} from ${spec.name} for ${totalFee} Coins (${quote.scarcityLabel})! Caravan dispatched.`,
    };
  }

  /**
   * Player purchases real cargo straight from a visiting Surplus Peddler caravan parked at camp.
   */
  buyFromSurplusCaravan(
    caravanId: string,
    itemId: ItemId,
    qty: number,
    playerStats: PlayerStats,
    buildings: BuildingManager,
    storage: StorageManager,
    inventory: PlayerInventory,
    discountBonus = 0,
  ): { ok: boolean; message: string } {
    const c = this.caravans.find((x) => x.id === caravanId && x.isSurplusPeddler);
    if (!c) return { ok: false, message: 'Visiting surplus caravan is no longer available.' };
    if (this.getStance(c.cityId) === 'hostile') {
      return { ok: false, message: `${c.cityName} is Hostile.` };
    }
    const slot = c.cargo.find((x) => x.itemId === itemId);
    const cleanQty = Math.max(1, Math.floor(qty));
    if (!slot || slot.count < cleanQty) {
      return { ok: false, message: `Caravan only carries ${slot?.count ?? 0}× ${getItemDef(itemId).name}.` };
    }
    const quote = this.quoteItem(itemId, c.cityId, 'buy_from_city', storage.getMarketStockCounts(buildings), discountBonus);
    const totalFee = quote.unitFee * cleanQty;
    if (playerStats.coins < totalFee) {
      return { ok: false, message: `Need ${totalFee} Coins (have ${playerStats.coins}).` };
    }
    playerStats.spendCoins(totalFee);
    this.ensureCityEconomy(c.cityId).coins += totalFee;
    slot.count -= cleanQty;
    if (slot.count <= 0) c.cargo = c.cargo.filter((x) => x.count > 0);
    let left = storage.addItemToMarketChests(buildings, itemId, cleanQty);
    if (left > 0) left = storage.addItemToTownChests(itemId, left);
    if (left > 0) inventory.addItem(itemId, left);
    this.adjustStanding(c.cityId, 3);
    this.getCityState(c.cityId).tradesCompleted++;
    this.emit();
    return {
      ok: true,
      message: `Bought ${cleanQty}× ${getItemDef(itemId).name} from ${c.cityName} Caravan for ${totalFee} Coins!`,
    };
  }

  /**
   * Queues one or more outgoing NPC trade orders fulfilling a real city `MarketRequest` from the Market Chest.
   * When 0 draft animals are free and >10 items are requested with multiple idle carts & villagers,
   * splits into simultaneous 10-cap hand-pushed orders so multiple NPCs push carts together!
   */
  queuePlayerTradeOrder(
    requestId: string,
    buildings: BuildingManager,
    storage: StorageManager,
    autoTriggered = false,
    livestock?: LivestockManager,
    maxHandPushers = 1,
    requestedEscorts = 0,
  ): { ok: boolean; message: string; order?: PendingPlayerTradeOrder; orders?: PendingPlayerTradeOrder[] } {
    const req = this.openRequests.find((r) => r.id === requestId && r.status === 'open');
    if (!req) return { ok: false, message: 'City request is no longer open.' };
    const spec = this.getCitySpec(req.requesterCityId);
    if (!spec) return { ok: false, message: 'Destination city not found.' };
    if (!this.isCityDiscovered(req.requesterCityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(req.requesterCityId) };
    }
    if (this.getStance(req.requesterCityId) === 'hostile') {
      return { ok: false, message: `${spec.name} is Hostile! Restore peace before shipping.` };
    }
    if (getActiveMarketBuildings(buildings).length === 0) {
      return { ok: false, message: 'Build a Market Depot Chest (B Build Menu) first!' };
    }
    const idleCarts = this.getIdleTradeCartIds(buildings);
    if (idleCarts.length === 0) {
      return { ok: false, message: 'Build a Trade Cart (B Build Menu) first!' };
    }
    const marketStock = storage.getMarketStockCounts(buildings);
    const have = marketStock[req.itemId] ?? 0;
    const alreadyQueued = this.getQueuedQtyForRequest(req.id);
    const unqueuedNeed = Math.max(0, getRequestRemaining(req) - alreadyQueued);
    const availForNew = Math.max(0, have - alreadyQueued);
    const requestedQty = Math.min(unqueuedNeed, availForNew);
    if (have <= 0) {
      return { ok: false, message: `Store ${getItemDef(req.itemId).name} in your Market Chest first!` };
    }
    if (requestedQty <= 0) {
      return { ok: false, message: 'All available stock for this request is already queued.' };
    }

    const draft = livestock?.getAvailableDraftAnimals(this.getReservedAnimalIds()) ?? { donkeys: [], horses: [] };
    const batchPlan = computeOrderBatchPlan(
      [{ requestId: req.id, itemId: req.itemId, count: requestedQty }],
      idleCarts,
      draft.donkeys.map((d) => d.id),
      draft.horses.map((h) => h.id),
      maxHandPushers,
    );
    if (!batchPlan.ok) return { ok: false, message: batchPlan.reason ?? 'Cannot queue trade order.' };

    const created: PendingPlayerTradeOrder[] = [];
    for (const batch of batchPlan.batches) {
      const first = batch.items[0];
      const order: PendingPlayerTradeOrder = {
        id: `porder-${this.nextOrderCounter++}`,
        requestId: first.requestId,
        destCityId: req.requesterCityId,
        itemId: first.itemId,
        requestedQty: batch.totalLoad,
        items: batch.items.map((it) => ({ ...it })),
        assignedVillagerId: null,
        autoTriggered,
        createdAtSec: this.simTimeSec,
        handPushed: batch.handPushed,
        speedMult: batch.speedMult,
        requestedEscorts: Math.max(0, Math.min(2, Math.floor(requestedEscorts))),
      };
      this.pendingPlayerOrders.push(order);
      created.push(order);
    }
    this.emit();
    const totalQueued = created.reduce((s, o) => s + o.requestedQty, 0);
    const splitNote = created.length > 1 ? ` split across ${created.length} hand-pushed carts` : '';
    return {
      ok: true,
      order: created[0],
      orders: created,
      message: `${autoTriggered ? 'Auto-queued (Vast Supply)' : 'Queued'} ${totalQueued}× ${getItemDef(req.itemId).name} → ${spec.name}${splitNote}!`,
    };
  }

  /**
   * Bundles multiple open City Requests for the SAME destination city into mixed-cargo cart(s)!
   * With Horses/Donkeys available, packs items across requests together in 1 smart hitched caravan.
   * With 0 draft animals and multiple idle carts + NPCs, splits across simultaneous hand-pushed carts.
   */
  queueCityBundleOrder(
    destCityId: CityId,
    buildings: BuildingManager,
    storage: StorageManager,
    livestock: LivestockManager,
    requestIds?: readonly string[],
    autoTriggered = false,
    maxHandPushers = 1,
    requestedEscorts = 0,
  ): { ok: boolean; message: string; orders?: PendingPlayerTradeOrder[] } {
    const spec = this.getCitySpec(destCityId);
    if (!spec) return { ok: false, message: 'Destination city not found.' };
    if (!this.isCityDiscovered(destCityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(destCityId) };
    }
    if (this.getStance(destCityId) === 'hostile') {
      return { ok: false, message: `${spec.name} is Hostile! Restore peace before shipping.` };
    }
    if (getActiveMarketBuildings(buildings).length === 0) {
      return { ok: false, message: 'Build a Market Depot Chest (B Build Menu) first!' };
    }
    const idleCarts = this.getIdleTradeCartIds(buildings);
    if (idleCarts.length === 0) {
      return { ok: false, message: 'Build a Trade Cart (B Build Menu) first!' };
    }

    const marketStock = storage.getMarketStockCounts(buildings);
    const remainingMarket: Partial<Record<ItemId, number>> = { ...marketStock };
    // Subtract items already promised to existing pending orders
    for (const o of this.pendingPlayerOrders) {
      for (const e of o.items) {
        remainingMarket[e.itemId] = Math.max(0, (remainingMarket[e.itemId] ?? 0) - e.count);
      }
    }

    const candidates = this.getOpenRequests().filter(
      (r) => r.requesterCityId === destCityId && (!requestIds || requestIds.includes(r.id)),
    );
    const entries: CargoManifestEntry[] = [];
    for (const req of candidates) {
      const need = Math.max(0, getRequestRemaining(req) - this.getQueuedQtyForRequest(req.id));
      const avail = remainingMarket[req.itemId] ?? 0;
      const take = Math.min(need, avail);
      if (take <= 0) continue;
      entries.push({ requestId: req.id, itemId: req.itemId, count: take });
      remainingMarket[req.itemId] = avail - take;
    }
    if (entries.length === 0) {
      return { ok: false, message: `No unqueued Market Chest stock matches ${spec.name}'s open requests.` };
    }

    const draft = livestock.getAvailableDraftAnimals(this.getReservedAnimalIds());
    const batchPlan = computeOrderBatchPlan(
      entries,
      idleCarts,
      draft.donkeys.map((d) => d.id),
      draft.horses.map((h) => h.id),
      maxHandPushers,
    );
    if (!batchPlan.ok) return { ok: false, message: batchPlan.reason ?? 'Cannot bundle orders.' };

    const created: PendingPlayerTradeOrder[] = [];
    for (const batch of batchPlan.batches) {
      const first = batch.items[0];
      const order: PendingPlayerTradeOrder = {
        id: `porder-${this.nextOrderCounter++}`,
        requestId: first.requestId,
        destCityId,
        itemId: first.itemId,
        requestedQty: batch.totalLoad,
        items: batch.items.map((it) => ({ ...it })),
        assignedVillagerId: null,
        autoTriggered,
        createdAtSec: this.simTimeSec,
        handPushed: batch.handPushed,
        speedMult: batch.speedMult,
        requestedEscorts: Math.max(0, Math.min(2, Math.floor(requestedEscorts))),
      };
      this.pendingPlayerOrders.push(order);
      created.push(order);
    }
    this.emit();
    const label = created.length > 1 ? ` (${created.length} hand-pushed carts)` : ` (${entries.length} item types)`;
    return {
      ok: true,
      orders: created,
      message: `${autoTriggered ? 'Auto-bundled (Vast Supply)' : 'Bundled'} mixed cargo for ${spec.name}${label}: ${batchPlan.summary}!`,
    };
  }

  /** Cancels a pending/staged trade order and cleanly releases its reserved cart & hitch-following animals */
  cancelPlayerTradeOrder(orderId: string, livestock?: LivestockManager): boolean {
    const idx = this.pendingPlayerOrders.findIndex((o) => o.id === orderId);
    if (idx < 0) return false;
    const [order] = this.pendingPlayerOrders.splice(idx, 1);
    if (livestock) {
      if (order.assignedVillagerId) {
        livestock.clearHitchFollowersForVillager(order.assignedVillagerId);
      }
      if (order.stagedAnimalIds) {
        for (const id of order.stagedAnimalIds) {
          livestock.setHitchFollower(id, null);
        }
      }
    }
    this.emit();
    return true;
  }

  /**
   * Reserves built Trade Cart(s) and exact draft Horses/Donkeys for a villager who is about to
   * physically walk to fetch the cart bay and hitch each animal before loading at the Market Chest.
   */
  beginOrderStaging(
    orderId: string,
    villagerId: string,
    buildings: BuildingManager,
    storage: StorageManager,
    livestock: LivestockManager,
  ): { ok: boolean; cartIds: string[]; animalIds: string[]; handPushed: boolean; reason?: string } {
    const order = this.pendingPlayerOrders.find((o) => o.id === orderId);
    if (!order) return { ok: false, cartIds: [], animalIds: [], handPushed: false, reason: 'Order not found.' };
    if (order.stagedCartIds && order.stagedCartIds.length > 0) {
      order.assignedVillagerId = villagerId;
      return {
        ok: true,
        cartIds: [...order.stagedCartIds],
        animalIds: [...(order.stagedAnimalIds ?? [])],
        handPushed: Boolean(order.handPushed),
      };
    }

    const idleCarts = this.getIdleTradeCartIds(buildings);
    const marketStock = storage.getMarketStockCounts(buildings);
    const totalAvail = order.items.reduce((sum, e) => sum + Math.min(e.count, marketStock[e.itemId] ?? 0), 0);
    const draft = livestock.getAvailableDraftAnimals(this.getReservedAnimalIds());
    const plan = planCaravanLogistics(
      order.requestedQty,
      totalAvail,
      idleCarts,
      draft.donkeys.map((d) => d.id),
      draft.horses.map((h) => h.id),
    );
    if (!plan.ok) {
      return { ok: false, cartIds: [], animalIds: [], handPushed: false, reason: plan.reason };
    }
    order.assignedVillagerId = villagerId;
    order.stagedCartIds = [...plan.cartIds];
    order.stagedAnimalIds = [...plan.donkeyIds, ...plan.horseIds];
    order.stagedHitchedIds = [];
    order.stagedCartsFetched = false;
    order.handPushed = plan.handPushed;
    order.speedMult = plan.speedMult;
    this.emit();
    return {
      ok: true,
      cartIds: [...order.stagedCartIds],
      animalIds: [...order.stagedAnimalIds],
      handPushed: plan.handPushed,
    };
  }

  markOrderCartsFetched(orderId: string): void {
    const order = this.pendingPlayerOrders.find((o) => o.id === orderId);
    if (!order || order.stagedCartsFetched) return;
    order.stagedCartsFetched = true;
    this.emit();
  }

  /** Marks one staged animal hitched so it physically falls in line behind the Trader villager; returns next animal ID or null */
  markOrderAnimalHitched(
    orderId: string,
    animalId: string,
    villagerId: string,
    livestock: LivestockManager,
  ): string | null {
    const order = this.pendingPlayerOrders.find((o) => o.id === orderId);
    if (!order) return null;
    if (!order.stagedHitchedIds) order.stagedHitchedIds = [];
    if (!order.stagedHitchedIds.includes(animalId)) {
      order.stagedHitchedIds.push(animalId);
    }
    livestock.setHitchFollower(animalId, villagerId);
    const next = (order.stagedAnimalIds ?? []).find((id) => !order.stagedHitchedIds!.includes(id)) ?? null;
    this.emit();
    return next;
  }

  /**
   * Queues a high-capacity (50-unit) Coastal Merchant Ship trade order to a Coastal Port City
   * (`Oakhaven` or `Saltmere`). Requires a built Market Chest, an Ocean Lake Dock, and an idle Trade Ship.
   */
  queueSeaTradeOrder(
    destCityId: CityId,
    buildings: BuildingManager,
    storage: StorageManager,
    isOceanTile: (tx: number, ty: number) => boolean,
    opts?: {
      requestIds?: readonly string[];
      directItemId?: ItemId;
      directQty?: number;
      requestedEscorts?: number;
    },
  ): { ok: boolean; message: string; order?: PendingPlayerTradeOrder } {
    const spec = this.getCitySpec(destCityId);
    if (!spec) return { ok: false, message: 'Destination port not found.' };
    if (!spec.isCoastal) return { ok: false, message: `${spec.name} is an inland city — ship by land Trade Cart instead.` };
    if (!this.isCityDiscovered(destCityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(destCityId) };
    }
    if (this.getStance(destCityId) === 'hostile') {
      return { ok: false, message: `${spec.name} is Hostile! Restore peace before sailing.` };
    }
    if (getActiveMarketBuildings(buildings).length === 0) {
      return { ok: false, message: 'Build a Market Depot Chest (B Build Menu) first!' };
    }
    if (getActiveOceanDockBuildings(buildings, isOceanTile).length === 0) {
      return { ok: false, message: 'Build a Timber Lake Dock on the Ocean shore first!' };
    }
    const idleShips = this.getIdleTradeShipIds(buildings);
    if (idleShips.length === 0) {
      return { ok: false, message: 'Build a Coastal Merchant Ship (B Build Menu) beside your Ocean Dock first!' };
    }

    const marketStock = storage.getMarketStockCounts(buildings);
    const remainingMarket: Partial<Record<ItemId, number>> = { ...marketStock };
    for (const o of this.pendingPlayerOrders) {
      for (const e of o.items) {
        remainingMarket[e.itemId] = Math.max(0, (remainingMarket[e.itemId] ?? 0) - e.count);
      }
    }

    const entries: CargoManifestEntry[] = [];
    if (opts?.directItemId) {
      const avail = remainingMarket[opts.directItemId] ?? 0;
      const take = Math.min(SHIP_CARGO_CAPACITY, avail, Math.max(1, Math.floor(opts.directQty ?? avail)));
      if (take <= 0) {
        return { ok: false, message: `No unqueued ${getItemDef(opts.directItemId).name} available in Market Chest.` };
      }
      entries.push({
        requestId: `direct-${destCityId}-${opts.directItemId}-${this.nextOrderCounter}`,
        itemId: opts.directItemId,
        count: take,
      });
    } else {
      const candidates = this.getOpenRequests().filter(
        (r) => r.requesterCityId === destCityId && (!opts?.requestIds || opts.requestIds.includes(r.id)),
      );
      let used = 0;
      for (const req of candidates) {
        if (used >= SHIP_CARGO_CAPACITY) break;
        const need = Math.max(0, getRequestRemaining(req) - this.getQueuedQtyForRequest(req.id));
        const avail = remainingMarket[req.itemId] ?? 0;
        const take = Math.min(need, avail, SHIP_CARGO_CAPACITY - used);
        if (take <= 0) continue;
        entries.push({ requestId: req.id, itemId: req.itemId, count: take });
        remainingMarket[req.itemId] = avail - take;
        used += take;
      }
    }

    if (entries.length === 0) {
      return { ok: false, message: `No matching Market Chest cargo to load onto the ship for ${spec.name}.` };
    }
    const totalLoad = entries.reduce((sum, e) => sum + e.count, 0);
    const order: PendingPlayerTradeOrder = {
      id: `porder-${this.nextOrderCounter++}`,
      requestId: entries[0].requestId,
      destCityId,
      itemId: entries[0].itemId,
      requestedQty: totalLoad,
      items: entries,
      assignedVillagerId: null,
      autoTriggered: false,
      createdAtSec: this.simTimeSec,
      handPushed: false,
      speedMult: SHIP_SPEED_MULT,
      requestedEscorts: Math.max(0, Math.min(2, Math.floor(opts?.requestedEscorts ?? 0))),
      transportMode: 'sea',
      stagedShipId: idleShips[0],
    };
    this.pendingPlayerOrders.push(order);
    this.emit();
    return {
      ok: true,
      order,
      message: `Queued Sea Shipment (${totalLoad} units) to ${spec.name} via Coastal Merchant Ship!`,
    };
  }

  /**
   * Called by a villager once they physically arrive at the built Market Depot Chest with their cart/team.
   * Uses the staged carts/animals (or plans fresh if invoked directly without staging), withdraws REAL
   * mixed cargo from Market Chest, hitches the animals, and launches the caravan directly from `(startTx, startTy)`.
   */
  launchNpcTradeCaravan(
    orderId: string,
    driver: DriverVillagerInfo,
    buildings: BuildingManager,
    storage: StorageManager,
    livestock: LivestockManager,
    discountBonus = 0,
    startTx?: number,
    startTy?: number,
    escorts?: EscortVillagerInfo[],
  ): { ok: boolean; reason?: string; caravan?: ActiveCaravan } {
    const idx = this.pendingPlayerOrders.findIndex((o) => o.id === orderId);
    if (idx < 0) return { ok: false, reason: 'Order no longer queued.' };
    const order = this.pendingPlayerOrders[idx];
    const spec = this.getCitySpec(order.destCityId);
    if (!spec || this.getStance(order.destCityId) === 'hostile') {
      livestock.clearHitchFollowersForVillager(driver.id);
      this.pendingPlayerOrders.splice(idx, 1);
      this.emit();
      return { ok: false, reason: 'Destination hostile or unavailable.' };
    }

    const marketStock = storage.getMarketStockCounts(buildings);
    const entries = (order.items && order.items.length > 0
      ? order.items
      : [{ requestId: order.requestId, itemId: order.itemId, count: order.requestedQty }]
    )
      .map((e) => {
        if (e.requestId.startsWith('direct-')) {
          return { requestId: e.requestId, itemId: e.itemId, count: Math.min(e.count, marketStock[e.itemId] ?? 0) };
        }
        const req = this.openRequests.find((r) => r.id === e.requestId && r.status === 'open');
        const cap = req ? Math.min(e.count, getRequestRemaining(req), marketStock[e.itemId] ?? 0) : 0;
        return { requestId: e.requestId, itemId: e.itemId, count: cap };
      })
      .filter((e) => e.count > 0);

    if (entries.length === 0) {
      livestock.clearHitchFollowersForVillager(driver.id);
      this.pendingPlayerOrders.splice(idx, 1);
      this.emit();
      return { ok: false, reason: 'Market Chest ran empty or requests closed before loading.' };
    }

    const rankBonus = Math.max(0, Math.min(3, Math.floor((driver.tradeRank ?? 1) - 1)));
    if (order.transportMode === 'sea') {
      const shipId = order.stagedShipId ?? this.getIdleTradeShipIds(buildings)[0];
      if (!shipId) {
        this.pendingPlayerOrders.splice(idx, 1);
        this.emit();
        return { ok: false, reason: 'No Coastal Merchant Ship available.' };
      }
      const { packed } = planMixedCargoManifest(entries, SHIP_CARGO_CAPACITY);
      if (packed.length === 0) {
        this.pendingPlayerOrders.splice(idx, 1);
        this.emit();
        return { ok: false, reason: 'Nothing fit into the ship hold.' };
      }
      const cargoManifest: CargoManifestEntry[] = [];
      const cargoByItem = new Map<ItemId, number>();
      let paymentCoins = 0;
      let totalTaken = 0;
      for (const p of packed) {
        const taken = storage.takeFromMarketChests(buildings, p.itemId, p.count);
        if (taken <= 0) continue;
        cargoManifest.push({ requestId: p.requestId, itemId: p.itemId, count: taken });
        cargoByItem.set(p.itemId, (cargoByItem.get(p.itemId) ?? 0) + taken);
        const quote = this.quoteItem(p.itemId, order.destCityId, 'sell_to_city', marketStock, discountBonus);
        paymentCoins += Math.max(1, quote.unitFee * taken);
        totalTaken += taken;
        const req = this.openRequests.find((r) => r.id === p.requestId);
        if (req) req.quantityInTransit += taken;
      }
      if (totalTaken <= 0) {
        this.pendingPlayerOrders.splice(idx, 1);
        this.emit();
        return { ok: false, reason: 'Market Chest ran empty before loading the ship.' };
      }
      paymentCoins = Math.round(paymentCoins * (1 + rankBonus * 0.05));
      const standingGain =
        Math.max(5, Math.min(16, 4 + Math.floor(totalTaken / 5) + (cargoManifest.length > 1 ? 2 : 0))) + rankBonus;
      const caravanId = `vship-${spec.id}-${this.nextCaravanCounter++}`;
      this.pendingPlayerOrders.splice(idx, 1);

      const destBerth: TilePoint =
        spec.harborWaterTx !== undefined && spec.harborWaterTy !== undefined
          ? { tx: spec.harborWaterTx, ty: spec.harborWaterTy }
          : { tx: spec.centerTx, ty: spec.centerTy };
      const originBerth: TilePoint =
        startTx !== undefined && startTy !== undefined
          ? { tx: Math.round(startTx * 10) / 10, ty: Math.round(startTy * 10) / 10 }
          : this.ocean
            ? (() => {
                const pt = findOceanCoastPoint(this.ocean, 90, 90, 0, 13, 130);
                return { tx: pt.tx, ty: pt.ty };
              })()
            : { tx: TOWN_CENTER_TX, ty: TOWN_CENTER_TY + 20 };
      const route: TilePoint[] = this.ocean
        ? buildOceanSeaRoute(this.ocean, destBerth.tx, destBerth.ty, originBerth.tx, originBerth.ty, 90, 90, 13, 115)
        : [destBerth, originBerth];
      const launchPt = route[route.length - 1] ?? originBerth;

      const ship: ActiveCaravan = {
        id: caravanId,
        cityId: spec.id,
        cityName: spec.name,
        bannerTintHex: 0x92c8c8,
        tx: launchPt.tx,
        ty: launchPt.ty,
        facing: 'SE',
        state: 'to_city',
        direction: 'outgoing',
        transportMode: 'sea',
        shipBuildingId: shipId,
        destCityId: spec.id,
        requestId: cargoManifest[0].requestId,
        driverVillagerId: driver.id,
        driverName: driver.name,
        driverGender: driver.gender,
        driverTintHex: driver.tintHex,
        handPushed: false,
        speedMult: Math.round(SHIP_SPEED_MULT * (1 + rankBonus * 0.06) * 100) / 100,
        paymentCoins,
        expectedRewards: [],
        expectedStandingGain: standingGain,
        route,
        routeIndex: Math.max(0, route.length - 2),
        parkTimerSec: 8,
        walkPhase: 0,
        cargo: Array.from(cargoByItem.entries()).map(([itemId, count]) => ({ itemId, count })),
        cargoManifest,
        escortVillagerIds: escorts && escorts.length > 0 ? escorts.map((e) => e.id) : undefined,
        escorts: escorts && escorts.length > 0 ? escorts.map((e) => ({ ...e })) : undefined,
        escortedBonusAwarded: true,
      };
      this.caravans.push(ship);
      this.emit();
      return { ok: true, caravan: ship };
    }

    const totalWanted = entries.reduce((sum, e) => sum + e.count, 0);
    let cartIds: string[];
    let donkeyIds: string[];
    let horseIds: string[];
    let handPushed: boolean;
    let speedMult: number;
    let maxCapacity: number;

    if (order.stagedCartIds && order.stagedCartIds.length > 0) {
      cartIds = [...order.stagedCartIds];
      const stagedAnimals = order.stagedAnimalIds ?? [];
      donkeyIds = stagedAnimals.filter((id) => livestock.getById(id)?.species === 'donkey');
      horseIds = stagedAnimals.filter((id) => livestock.getById(id)?.species === 'horse');
      handPushed = donkeyIds.length === 0 && horseIds.length === 0;
      speedMult = order.speedMult ?? (handPushed ? 0.72 : 1.15);
      maxCapacity = handPushed
        ? HAND_PUSH_CART_CAPACITY + rankBonus * 2
        : donkeyIds.length * DONKEY_CART_CAPACITY + horseIds.length * HORSE_CART_CAPACITY;
    } else {
      const idleCarts = this.getIdleTradeCartIds(buildings);
      const draft = livestock.getAvailableDraftAnimals(this.getReservedAnimalIds());
      const plan = planCaravanLogistics(
        totalWanted,
        totalWanted,
        idleCarts,
        draft.donkeys.map((d) => d.id),
        draft.horses.map((h) => h.id),
      );
      if (!plan.ok) {
        this.pendingPlayerOrders.splice(idx, 1);
        this.emit();
        return { ok: false, reason: plan.reason };
      }
      cartIds = plan.cartIds;
      donkeyIds = plan.donkeyIds;
      horseIds = plan.horseIds;
      handPushed = plan.handPushed;
      speedMult = plan.speedMult;
      maxCapacity = plan.handPushed ? HAND_PUSH_CART_CAPACITY + rankBonus * 2 : plan.totalLoad;
    }
    speedMult = Math.round(speedMult * (1 + rankBonus * 0.06) * 100) / 100;

    const { packed } = planMixedCargoManifest(entries, maxCapacity);
    if (packed.length === 0) {
      livestock.clearHitchFollowersForVillager(driver.id);
      this.pendingPlayerOrders.splice(idx, 1);
      this.emit();
      return { ok: false, reason: 'Nothing fit onto the staged cart.' };
    }

    // Withdraw EXACT real mixed cargo from built Market Chest(s)
    const cargoManifest: CargoManifestEntry[] = [];
    const cargoByItem = new Map<ItemId, number>();
    let paymentCoins = 0;
    let totalTaken = 0;
    for (const p of packed) {
      const taken = storage.takeFromMarketChests(buildings, p.itemId, p.count);
      if (taken <= 0) continue;
      cargoManifest.push({ requestId: p.requestId, itemId: p.itemId, count: taken });
      cargoByItem.set(p.itemId, (cargoByItem.get(p.itemId) ?? 0) + taken);
      const quote = this.quoteItem(p.itemId, order.destCityId, 'sell_to_city', marketStock, discountBonus);
      paymentCoins += Math.max(1, quote.unitFee * taken);
      totalTaken += taken;
      const req = this.openRequests.find((r) => r.id === p.requestId);
      if (req) req.quantityInTransit += taken;
    }

    if (totalTaken <= 0) {
      livestock.clearHitchFollowersForVillager(driver.id);
      this.pendingPlayerOrders.splice(idx, 1);
      this.emit();
      return { ok: false, reason: 'Market Chest ran empty before loading.' };
    }

    paymentCoins = Math.round(paymentCoins * (1 + rankBonus * 0.05));
    const standingGain =
      Math.max(4, Math.min(14, 3 + Math.floor(totalTaken / 4) + (cargoManifest.length > 1 ? 2 : 0))) + rankBonus;
    const caravanId = `vcaravan-${spec.id}-${this.nextCaravanCounter++}`;
    const hitchedIds = [...donkeyIds, ...horseIds];
    livestock.clearHitchFollowersForVillager(driver.id);
    if (hitchedIds.length > 0) {
      livestock.markInTransit(hitchedIds, caravanId);
    }

    this.pendingPlayerOrders.splice(idx, 1);

    const baseRoute = spec.caravanRoute;
    const launchPt: TilePoint =
      startTx !== undefined && startTy !== undefined
        ? { tx: Math.round(startTx * 10) / 10, ty: Math.round(startTy * 10) / 10 }
        : baseRoute[baseRoute.length - 1] ?? { tx: TOWN_CENTER_TX + 6, ty: TOWN_CENTER_TY + 6 };
    const route: TilePoint[] =
      startTx !== undefined && startTy !== undefined ? [...baseRoute, launchPt] : [...baseRoute];

    const caravan: ActiveCaravan = {
      id: caravanId,
      cityId: spec.id,
      cityName: spec.name,
      bannerTintHex: 0xf6d878,
      tx: launchPt.tx,
      ty: launchPt.ty,
      facing: 'NE',
      state: 'to_city',
      direction: 'outgoing',
      destCityId: spec.id,
      requestId: cargoManifest[0].requestId,
      driverVillagerId: driver.id,
      driverName: driver.name,
      driverGender: driver.gender,
      driverTintHex: driver.tintHex,
      cartBuildingIds: cartIds,
      hitchedAnimalIds: hitchedIds,
      handPushed,
      speedMult,
      paymentCoins,
      packDonkeys: donkeyIds.length,
      draftHorses: horseIds.length,
      expectedRewards: [],
      expectedStandingGain: standingGain,
      route,
      routeIndex: Math.max(0, route.length - 2),
      parkTimerSec: 8,
      walkPhase: 0,
      cargo: Array.from(cargoByItem.entries()).map(([itemId, count]) => ({ itemId, count })),
      cargoManifest,
      escortVillagerIds: escorts && escorts.length > 0 ? escorts.map((e) => e.id) : undefined,
      escorts: escorts && escorts.length > 0 ? escorts.map((e) => ({ ...e })) : undefined,
      escortedBonusAwarded: true,
    };
    this.caravans.push(caravan);
    this.emit();
    return { ok: true, caravan };
  }

  /** Attaches claimed Guard/Soldier escorts to an active caravan cleanly */
  attachEscortsToCaravan(caravanId: string, escorts: EscortVillagerInfo[]): void {
    const c = this.caravans.find((x) => x.id === caravanId);
    if (!c || escorts.length === 0) return;
    c.escorts = escorts.map((e) => ({ ...e }));
    c.escortVillagerIds = escorts.map((e) => e.id);
    this.emit();
  }

  /**
   * Triggers a live road bandit ambush on a physical Trade Caravan in the outer frontier.
   * Halts the caravan and spawns 1–2 highwaymen attacking it.
   */
  getRouteDangerSummary(enemies?: EnemyManager, storage?: StorageManager): RouteDangerSummary {
    const activeCampCount = enemies && storage ? enemies.getActiveBanditCamps(storage).length : 0;
    const hostileCityNames = this.citySpecs
      .filter((c) => this.getStance(c.id) === 'hostile')
      .map((c) => c.name);
    const level: 'Low' | 'Moderate' | 'High' =
      hostileCityNames.length > 0 || activeCampCount >= 4
        ? 'High'
        : activeCampCount >= 2
          ? 'Moderate'
          : 'Low';
    const note =
      hostileCityNames.length > 0
        ? `Rival privateers from ${hostileCityNames.join(', ')} hunt outgoing caravans. Clearing bandit camps & making peace lowers risk.`
        : activeCampCount > 0
          ? `${activeCampCount} active bandit camp${activeCampCount === 1 ? '' : 's'} threaten nearby highways. Clear camps to make trade roads safer.`
          : 'Roads are clear of active bandit camps and hostile privateers.';
    return { level, activeCampCount, hostileCityNames, note };
  }

  computeRouteAmbushAssessment(
    tx: number,
    ty: number,
    enemies: EnemyManager,
    storage: StorageManager,
    isOutgoing: boolean,
  ): {
    chance: number;
    nearestCamp: { chestId: string; label: string; tx: number; ty: number; defendersAlive: number } | null;
    rivalSpec: NeighborCitySpec | null;
  } {
    const camps = enemies.getActiveBanditCamps(storage);
    let nearestCamp: { chestId: string; label: string; tx: number; ty: number; defendersAlive: number } | null = null;
    let nearestDist = Infinity;
    for (const camp of camps) {
      const d = Math.hypot(camp.tx - tx, camp.ty - ty);
      if (d < nearestDist) {
        nearestDist = d;
        nearestCamp = camp;
      }
    }
    let chance =
      nearestDist <= 16
        ? 0.28
        : nearestDist <= 28
          ? 0.18
          : nearestDist <= 45
            ? 0.1
            : 0.03;

    let rivalSpec: NeighborCitySpec | null = null;
    if (isOutgoing) {
      let bestRivalDist = Infinity;
      for (const s of this.citySpecs) {
        if (this.getStance(s.id) !== 'hostile') continue;
        const d = Math.hypot(s.centerTx - tx, s.centerTy - ty);
        if (d < bestRivalDist) {
          bestRivalDist = d;
          rivalSpec = s;
        }
      }
      if (rivalSpec) {
        chance = Math.min(0.42, chance + 0.16);
      }
    }
    return { chance, nearestCamp, rivalSpec };
  }

  /** Deposits cargo seized by hostile rival privateers into that rival city's real warehouse stockpile. */
  depositRivalPrivateerLoot(
    rivalCityId: CityId,
    items: ReadonlyArray<{ itemId: ItemId; count: number }>,
  ): string {
    const eco = this.ensureCityEconomy(rivalCityId);
    const cityName = this.getCitySpec(rivalCityId)?.name ?? rivalCityId;
    const parts: string[] = [];
    for (const it of items) {
      if (it.count <= 0) continue;
      addCityStock(eco, it.itemId, it.count);
      parts.push(`${it.count}× ${getItemDef(it.itemId).name}`);
    }
    const msg = `${cityName} privateers stashed stolen cargo (${parts.join(', ') || 'supplies'}) in ${cityName}'s warehouse!`;
    this.recordLedger('ambush', msg);
    this.emit();
    return msg;
  }

  triggerCaravanAmbush(
    caravanId: string,
    enemies: EnemyManager,
    findSafeSpawn?: (tx: number, ty: number) => { tx: number; ty: number },
    options?: {
      source?: 'bandit' | 'rival_privateer';
      rivalCityId?: CityId;
      campChestId?: string;
      campTx?: number;
      campTy?: number;
    },
  ): DiplomacyEvent | null {
    const c = this.caravans.find((x) => x.id === caravanId);
    const hasLivestock = Boolean(c?.livestockManifest && c.livestockManifest.length > 0);
    if (!c || c.underAmbush || (c.cargo.length === 0 && !hasLivestock)) return null;

    const source = options?.source ?? 'bandit';
    const isPrivateer = source === 'rival_privateer' && Boolean(options?.rivalCityId);
    const rivalName = isPrivateer && options?.rivalCityId ? (this.getCitySpec(options.rivalCityId)?.name ?? options.rivalCityId) : undefined;
    const totalCargo = c.cargo.reduce((s, it) => s + it.count, 0);
    const count = isPrivateer
      ? 2
      : c.direction === 'inter_city'
        ? 1
        : totalCargo >= 12 || (c.livestockManifest?.length ?? 0) >= 2
          ? 2
          : 1;

    enemies.spawnCaravanAmbushers(
      c.id,
      c.tx,
      c.ty,
      count,
      findSafeSpawn,
      isPrivateer && options?.rivalCityId ? { rivalCityId: options.rivalCityId } : undefined,
    );
    c.underAmbush = true;
    c.ambushChecked = true;
    c.ambushTimerSec = 28;
    c.escortCombatTimerSec = 0.8;
    c.ambushSource = isPrivateer ? 'rival_privateer' : 'bandit';
    c.ambushRivalCityId = isPrivateer ? options?.rivalCityId : undefined;
    c.ambushRivalCityName = rivalName;
    c.ambushCampChestId = !isPrivateer ? options?.campChestId : undefined;
    c.ambushCampTx = !isPrivateer ? options?.campTx : undefined;
    c.ambushCampTy = !isPrivateer ? options?.campTy : undefined;

    const targetLabel =
      hasLivestock && c.cargo.length === 0
        ? `livestock drive (${c.livestockManifest!.map((m) => m.name).join(', ')})`
        : `${c.direction === 'outgoing' ? `${c.driverName ?? 'Village'}` : c.cityName} caravan`;
    const attackerLabel = isPrivateer ? `${rivalName} privateers` : 'Highway bandits';
    const escortNote = c.escorts?.length
      ? ` (${c.escorts.length} escort${c.escorts.length === 1 ? '' : 's'} fighting!)`
      : ' Ride out to rescue it!';
    const msg = `${attackerLabel} ambushed the ${targetLabel}!${escortNote}`;
    this.recordLedger('ambush', msg);
    this.emit();
    return {
      type: 'caravan_ambushed',
      cityId: c.cityId,
      cityName: c.cityName,
      tx: c.tx,
      ty: c.ty,
      message: msg,
    };
  }

  adjustStanding(
    cityId: CityId,
    delta: number,
  ): { oldStance: DiplomaticStance; newStance: DiplomaticStance; standing: number } {
    const st = this.getCityState(cityId);
    const oldStance = getStanceFromStanding(st.standing);
    st.standing = Math.max(-100, Math.min(100, Math.round(st.standing + delta)));
    const newStance = getStanceFromStanding(st.standing);
    this.emit();
    return { oldStance, newStance, standing: st.standing };
  }

  sendGift(
    cityId: CityId,
    giftId: DiplomaticGiftDef['id'],
    inventory: PlayerInventory,
    storage: StorageManager,
    inTown: boolean,
  ): { ok: boolean; message: string; oldStance: DiplomaticStance; newStance: DiplomaticStance } {
    const spec = this.getCitySpec(cityId);
    const cityName = spec?.name ?? cityId;
    if (!this.isCityDiscovered(cityId)) {
      const s = this.getStance(cityId);
      return { ok: false, message: this.undiscoveredCityMessage(cityId), oldStance: s, newStance: s };
    }
    const gift = DIPLOMATIC_GIFTS.find((g) => g.id === giftId);
    if (!gift) {
      const s = this.getStance(cityId);
      return { ok: false, message: 'Gift unavailable.', oldStance: s, newStance: s };
    }
    const have = storage.getAvailableCount(gift.itemId, inventory, inTown);
    if (have < gift.count) {
      const s = this.getStance(cityId);
      return {
        ok: false,
        message: `Need ${gift.count}× ${getItemDef(gift.itemId).name} (have ${have}).`,
        oldStance: s,
        newStance: s,
      };
    }

    storage.consumeAvailable(gift.itemId, gift.count, inventory, inTown);
    // Real conservation: gifted items enter the receiving city's actual stockpile!
    addCityStock(this.ensureCityEconomy(cityId), gift.itemId, gift.count);
    const wasHostile = this.getStance(cityId) === 'hostile';
    const change = this.adjustStanding(cityId, gift.standingGain);
    const verb = wasHostile ? 'Peace reparations delivered to' : 'Sent gift to';
    const msg =
      change.oldStance !== change.newStance
        ? `${verb} ${cityName} (+${gift.standingGain}) — Stance shifted to ${change.newStance.toUpperCase()}!`
        : `${verb} ${cityName} (+${gift.standingGain} Standing · now ${change.standing}).`;
    return { ok: true, message: msg, oldStance: change.oldStance, newStance: change.newStance };
  }

  declareRivalry(cityId: CityId): { oldStance: DiplomaticStance; newStance: DiplomaticStance; message: string } {
    const spec = this.getCitySpec(cityId);
    const cityName = spec?.name ?? cityId;
    if (!this.isCityDiscovered(cityId)) {
      const s = this.getStance(cityId);
      return { oldStance: s, newStance: s, message: this.undiscoveredCityMessage(cityId) };
    }
    const st = this.getCityState(cityId);
    const oldStance = getStanceFromStanding(st.standing);
    st.standing = Math.min(-35, Math.max(-100, st.standing - 45));
    const newStance = getStanceFromStanding(st.standing);
    this.emit();
    return {
      oldStance,
      newStance,
      message: `Declared rivalry with ${cityName}! Expect ${cityName} Warband raids from the ${spec?.compassLabel ?? 'frontier'}!`,
    };
  }

  callAlliedAid(
    cityId: CityId,
    raidActive: boolean,
    storage: StorageManager,
    inventory: PlayerInventory,
    inTown: boolean,
  ): { ok: boolean; mode?: 'reinforcements' | 'supplies'; message: string } {
    const spec = this.getCitySpec(cityId);
    const cityName = spec?.name ?? cityId;
    if (!this.isCityDiscovered(cityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(cityId) };
    }
    const st = this.getCityState(cityId);
    if (getStanceFromStanding(st.standing) !== 'allied') {
      return { ok: false, message: `Requires ALLIED standing (60+) with ${cityName}.` };
    }
    if (st.alliedAidCooldownSec > 0) {
      return { ok: false, message: `Allied aid ready in ${Math.ceil(st.alliedAidCooldownSec)}s.` };
    }
    if (raidActive) {
      st.alliedAidCooldownSec = ALLIED_AID_COOLDOWN_SEC;
      this.emit();
      return {
        ok: true,
        mode: 'reinforcements',
        message: `${cityName} dispatched 2 Allied Vanguard Guards to defend your village!`,
      };
    }

    // Draw supplies strictly from the allied city's REAL surplus
    const eco = this.ensureCityEconomy(cityId);
    const shipped: Array<[ItemId, number]> = [];
    for (const itemId of TRADABLE_MARKET_ITEMS) {
      const avail = getCityAvailableForTrade(eco, itemId);
      if (avail >= 4) {
        const take = Math.min(6, avail);
        takeCityStock(eco, itemId, take);
        shipped.push([itemId, take]);
        if (shipped.length >= 2) break;
      }
    }
    if (shipped.length === 0) {
      return { ok: false, message: `${cityName} has no surplus stock to spare right now.` };
    }
    st.alliedAidCooldownSec = ALLIED_AID_COOLDOWN_SEC;
    const parts: string[] = [];
    for (const [itemId, count] of shipped) {
      const left = inTown ? storage.addItemToTownChests(itemId, count) : count;
      if (left > 0) inventory.addItem(itemId, left);
      parts.push(`${count}× ${getItemDef(itemId).name}`);
    }
    this.emit();
    return {
      ok: true,
      mode: 'supplies',
      message: `${cityName} sent real surplus supplies (${parts.join(', ')})!`,
    };
  }

  ambushCaravan(caravanId: string): DiplomacyEvent | null {
    const idx = this.caravans.findIndex((c) => c.id === caravanId);
    if (idx < 0) return null;
    const [caravan] = this.caravans.splice(idx, 1);
    // Cleanly release reserved `quantityInTransit` on any linked MarketRequest(s) or PlayerBuyRequest
    if (caravan.playerBuyRequestId) {
      const breq = this.playerBuyRequests.find((r) => r.id === caravan.playerBuyRequestId);
      if (breq) {
        const qty = caravan.cargo.reduce((s, it) => s + (it.itemId === breq.itemId ? it.count : 0), 0);
        breq.quantityInTransit = Math.max(0, breq.quantityInTransit - qty);
      }
    }
    if (caravan.cargoManifest && caravan.cargoManifest.length > 0) {
      for (const m of caravan.cargoManifest) {
        const req = this.openRequests.find((r) => r.id === m.requestId);
        if (req) req.quantityInTransit = Math.max(0, req.quantityInTransit - m.count);
      }
    } else if (caravan.requestId) {
      const req = this.openRequests.find((r) => r.id === caravan.requestId);
      if (req) {
        const qty = caravan.cargo.reduce((s, it) => s + (it.itemId === req.itemId ? it.count : 0), 0);
        req.quantityInTransit = Math.max(0, req.quantityInTransit - qty);
      }
    }
    const st = this.getCityState(caravan.cityId);
    st.caravansAmbushed++;
    st.standing = Math.min(-35, Math.max(-100, st.standing - 45));
    let cartLossNote = '';
    if (caravan.direction !== 'outgoing') {
      const originEco = this.ensureCityEconomy(caravan.originCityId ?? caravan.cityId);
      if (originEco.cartsTotal > MIN_CITY_CARTS) {
        originEco.cartsTotal -= 1;
        cartLossNote = ` Lost 1 cart (${originEco.cartsTotal} left).`;
      }
    }
    const msg = `Ambushed the ${caravan.cityName} Trade Caravan! Seized cargo — ${caravan.cityName} is now HOSTILE!${cartLossNote}`;
    this.recordLedger('ambush', msg);
    this.emit();
    return {
      type: 'caravan_ambushed',
      cityId: caravan.cityId,
      cityName: caravan.cityName,
      tx: caravan.tx,
      ty: caravan.ty,
      drops: caravan.cargo,
      message: msg,
    };
  }

  onBanditRaidRepelled(): void {
    let changed = false;
    for (const c of this.citySpecs) {
      if (this.getStance(c.id) === 'hostile') continue;
      const gain = c.id === 'thornwatch' ? 8 : 5;
      const st = this.getCityState(c.id);
      st.standing = Math.min(100, st.standing + gain);
      changed = true;
    }
    if (changed) this.emit();
  }

  /**
   * Spawns a real Surplus Peddler caravan ONLY if the city genuinely holds >= VAST_SURPLUS_CITY_THRESHOLD
   * above its reserve on at least one item (deducts the real batch from city stock!).
   */
  spawnCaravanNow(cityId?: CityId): ActiveCaravan | null {
    const candidates = cityId
      ? this.citySpecs.filter((c) => c.id === cityId && this.isCityDiscovered(c.id))
      : this.citySpecs.filter((c) => this.isCityDiscovered(c.id) && this.getStance(c.id) !== 'hostile');
    if (candidates.length === 0) return null;

    for (const spec of candidates) {
      const eco = this.ensureCityEconomy(spec.id);
      const surplusItem = TRADABLE_MARKET_ITEMS.map((itemId) => ({
        itemId,
        avail: getCityAvailableForTrade(eco, itemId),
      }))
        .filter((x) => x.avail >= VAST_SURPLUS_CITY_THRESHOLD)
        .sort((a, b) => b.avail - a.avail)[0];
      if (!surplusItem) continue;

      const transport = this.planCityCaravanTransport(spec.id, Math.min(12, surplusItem.avail));
      if (!transport.canDispatch) continue;
      const batch = takeCityStock(eco, surplusItem.itemId, Math.min(12, surplusItem.avail, transport.maxLoad));
      const start = spec.caravanRoute[0] ?? { tx: spec.centerTx, ty: spec.centerTy + 4.5 };
      const caravan: ActiveCaravan = {
        id: `caravan-surplus-${spec.id}-${this.nextCaravanCounter++}`,
        cityId: spec.id,
        cityName: spec.name,
        bannerTintHex: spec.bannerTintHex,
        tx: start.tx,
        ty: start.ty,
        facing: 'SE',
        state: 'to_village',
        direction: 'incoming',
        originCityId: spec.id,
        isSurplusPeddler: true,
        packDonkeys: transport.packDonkeys,
        draftHorses: transport.draftHorses,
        handPushed: transport.handPushed,
        speedMult: transport.speedMult,
        route: spec.caravanRoute,
        routeIndex: Math.min(1, spec.caravanRoute.length - 1),
        parkTimerSec: CARAVAN_PARK_DURATION_SEC,
        walkPhase: 0,
        cargo: [{ itemId: surplusItem.itemId, count: batch }],
        escortedBonusAwarded: false,
      };
      this.caravans.push(caravan);
      this.emit();
      return caravan;
    }
    return null;
  }

  /**
   * Dispatches an outgoing Village Trade Caravan selling raised livestock (uses real built Trade Cart
   * if available, otherwise Pack Donkey/Horse herd drive). Hitched draft animals return safely!
   */
  dispatchVillageCaravan(
    cityId: CityId,
    livestock: LivestockManager,
    animalIdsToSell: readonly string[],
    buildings?: BuildingManager,
    discountBonus = 0,
    escorts?: EscortVillagerInfo[],
  ): { ok: boolean; message: string; caravan?: ActiveCaravan } {
    const spec = this.getCitySpec(cityId);
    if (!spec) return { ok: false, message: 'City not found.' };
    if (!this.isCityDiscovered(cityId)) {
      return { ok: false, message: this.undiscoveredCityMessage(cityId) };
    }
    if (this.getStance(cityId) === 'hostile') {
      return { ok: false, message: `${spec.name} is Hostile! Restore peace before dispatching a caravan.` };
    }
    const routeBonus = livestock.getTradeRouteBonuses();
    const trimmedIds = animalIdsToSell.slice(0, routeBonus.maxLivestockPerDrive);
    if (trimmedIds.length === 0) {
      return {
        ok: false,
        message: 'Select a raised adult animal to sell! For item trade routes, use the City Requests tab.',
      };
    }
    const idleCarts = buildings ? this.getIdleTradeCartIds(buildings) : [];
    const caravanId = `vcaravan-live-${spec.id}-${this.nextCaravanCounter++}`;
    const manifested = livestock.markInTransit(trimmedIds, caravanId);
    let paymentCoins = 0;
    for (const a of manifested) {
      const q = this.getLivestockQuote(cityId, a.species, 'sell_to_city', discountBonus);
      paymentCoins += q.unitFee;
    }
    const standingGain = manifested.length * 6;
    const route = spec.caravanRoute;
    const start = route[route.length - 1] ?? { tx: TOWN_CENTER_TX + 6, ty: TOWN_CENTER_TY + 6 };
    const caravan: ActiveCaravan = {
      id: caravanId,
      cityId: spec.id,
      cityName: spec.name,
      bannerTintHex: 0xf6d878,
      tx: start.tx,
      ty: start.ty,
      facing: 'NE',
      state: 'to_city',
      direction: 'outgoing',
      destCityId: spec.id,
      cartBuildingIds: idleCarts.length > 0 ? [idleCarts[0]] : [],
      hitchedAnimalIds: [],
      packDonkeys: routeBonus.donkeys,
      draftHorses: routeBonus.horses,
      speedMult: routeBonus.outgoingSpeedMult,
      paymentCoins,
      livestockManifest: manifested.map((m) => ({ animalId: m.id, species: m.species, name: m.name })),
      expectedRewards: [],
      expectedStandingGain: standingGain,
      route,
      routeIndex: Math.max(0, route.length - 2),
      parkTimerSec: 8,
      walkPhase: 0,
      cargo: [],
      escortVillagerIds: escorts && escorts.length > 0 ? escorts.map((e) => e.id) : undefined,
      escorts: escorts && escorts.length > 0 ? escorts.map((e) => ({ ...e })) : undefined,
      escortedBonusAwarded: true,
    };
    this.caravans.push(caravan);
    this.emit();
    return {
      ok: true,
      caravan,
      message: `Dispatched livestock drive to ${spec.name} carrying ${manifested.map((m) => m.name).join(', ')}!`,
    };
  }

  private tryDispatchInterCityCaravan(): DiplomacyEvent | null {
    const open = this.getOpenRequests();
    if (open.length === 0) return null;

    for (const req of open) {
      const destSpec = this.getCitySpec(req.requesterCityId);
      if (!destSpec || this.getStance(destSpec.id) === 'hostile') continue;
      const destEco = this.ensureCityEconomy(destSpec.id);
      const remaining = getRequestRemaining(req);
      if (remaining <= 0) continue;

      for (const originSpec of this.citySpecs) {
        if (originSpec.id === destSpec.id) continue;
        if (this.getStance(originSpec.id) === 'hostile') continue;
        const originEco = this.ensureCityEconomy(originSpec.id);
        const avail = getCityAvailableForTrade(originEco, req.itemId);
        if (avail < 3) continue;

        const useSeaRoute = Boolean(
          this.ocean &&
            originSpec.isCoastal &&
            destSpec.isCoastal &&
            originSpec.harborWaterTx !== undefined &&
            originSpec.harborWaterTy !== undefined &&
            destSpec.harborWaterTx !== undefined &&
            destSpec.harborWaterTy !== undefined &&
            (originEco.shipsTotal ?? 0) > this.getCityShipsInUse(originSpec.id),
        );
        const transport = useSeaRoute
          ? {
              canDispatch: true,
              maxLoad: SHIP_CARGO_CAPACITY,
              packDonkeys: 0,
              draftHorses: 0,
              handPushed: false,
              speedMult: SHIP_SPEED_MULT,
            }
          : this.planCityCaravanTransport(originSpec.id, Math.min(remaining, avail, 14));
        if (!transport.canDispatch) continue;

        const capLimit = useSeaRoute ? SHIP_CARGO_CAPACITY : 14;
        const shipQty = Math.min(remaining, avail, capLimit, transport.maxLoad);
        const quote = computeScarcityQuote(
          req.itemId,
          destEco,
          this.getAllCityEconomies(),
          this.openRequests,
          {},
          'sell_to_city',
        );
        const maxAffordable = quote.unitFee > 0 ? Math.floor(destEco.coins / quote.unitFee) : shipQty;
        const finalQty = Math.min(shipQty, maxAffordable > 0 ? maxAffordable : 0);
        if (finalQty < 2) continue;

        // Real conservation: deduct from origin city stockpile now!
        takeCityStock(originEco, req.itemId, finalQty);
        req.quantityInTransit += finalQty;
        const paymentCoins = finalQty * quote.unitFee;
        const route =
          useSeaRoute && this.ocean
            ? buildOceanSeaRoute(
                this.ocean,
                originSpec.harborWaterTx!,
                originSpec.harborWaterTy!,
                destSpec.harborWaterTx!,
                destSpec.harborWaterTy!,
                90,
                90,
                this.nextCaravanCounter * 17,
                145,
              )
            : buildInterCityRoute(originSpec, destSpec, this.nextCaravanCounter * 19);
        const start = route[0] ?? { tx: originSpec.centerTx, ty: originSpec.centerTy + 4 };
        const caravan: ActiveCaravan = {
          id: `${useSeaRoute ? 'iship' : 'icaravan'}-${originSpec.id}-${destSpec.id}-${this.nextCaravanCounter++}`,
          cityId: originSpec.id,
          cityName: originSpec.name,
          bannerTintHex: originSpec.bannerTintHex,
          tx: start.tx,
          ty: start.ty,
          facing: 'SE',
          state: 'to_city',
          direction: 'inter_city',
          transportMode: useSeaRoute ? 'sea' : 'land',
          originCityId: originSpec.id,
          destCityId: destSpec.id,
          requestId: req.id,
          packDonkeys: transport.packDonkeys,
          draftHorses: transport.draftHorses,
          handPushed: transport.handPushed,
          speedMult: transport.speedMult,
          paymentCoins,
          route,
          routeIndex: 1,
          parkTimerSec: 4,
          walkPhase: 0,
          cargo: [{ itemId: req.itemId, count: finalQty }],
          escortedBonusAwarded: true,
        };
        this.caravans.push(caravan);
        this.emit();
        return {
          type: 'inter_city_trade',
          cityId: originSpec.id,
          cityName: originSpec.name,
          tx: caravan.tx,
          ty: caravan.ty,
          message: `${originSpec.name} ${useSeaRoute ? 'sailed a Merchant Ship with' : 'dispatched'} ${finalQty}× ${getItemDef(req.itemId).name} to fulfill ${destSpec.name}'s request.`,
        };
      }
    }
    return null;
  }

  private tryAutoQueueVastSupplyPlayerOrders(
    buildings: BuildingManager,
    storage: StorageManager,
    livestock?: LivestockManager,
  ): DiplomacyEvent[] {
    const events: DiplomacyEvent[] = [];
    if (getActiveMarketBuildings(buildings).length === 0) return events;
    if (this.getIdleTradeCartIds(buildings).length === 0) return events;

    const marketStock = storage.getMarketStockCounts(buildings);
    const byCity = new Map<CityId, string[]>();
    for (const req of this.getOpenRequests()) {
      if (!this.isCityDiscovered(req.requesterCityId)) continue;
      if (this.getStance(req.requesterCityId) === 'hostile') continue;
      const have = marketStock[req.itemId] ?? 0;
      if (have < VAST_SUPPLY_PLAYER_THRESHOLD) continue;
      if (this.getQueuedQtyForRequest(req.id) >= getRequestRemaining(req)) continue;
      const list = byCity.get(req.requesterCityId) ?? [];
      list.push(req.id);
      byCity.set(req.requesterCityId, list);
    }

    for (const [cityId, reqIds] of byCity.entries()) {
      if (this.getIdleTradeCartIds(buildings).length === 0) break;
      const res =
        livestock && reqIds.length > 1
          ? this.queueCityBundleOrder(cityId, buildings, storage, livestock, reqIds, true, 1)
          : this.queuePlayerTradeOrder(reqIds[0], buildings, storage, true, livestock, 1);
      if (res.ok) {
        const spec = this.getCitySpec(cityId);
        events.push({
          type: 'player_order_queued',
          cityId,
          cityName: spec?.name ?? cityId,
          message: res.message,
        });
      }
    }
    return events;
  }

  update(
    dt: number,
    storage: StorageManager,
    _caravanIntervalMult = 1.0,
    livestock?: LivestockManager,
    inventory?: PlayerInventory,
    buildings?: BuildingManager,
    playerStats?: PlayerStats,
    enemies?: EnemyManager,
    findSafeSpawn?: (tx: number, ty: number) => { tx: number; ty: number },
    nav?: {
      findLandRoute: (startTx: number, startTy: number, goalTx: number, goalTy: number) => TilePoint[];
      isBlocked: (tx: number, ty: number) => boolean;
      getVersion: () => number;
    },
    scoutContext?: {
      playerTx: number;
      playerTy: number;
      residentPositions: ReadonlyArray<{ tx: number; ty: number }>;
    },
  ): DiplomacyEvent[] {
    const events: DiplomacyEvent[] = [];
    this.simTimeSec += dt;

    // 1. Allied cooldowns & real-surplus-only tributes
    for (const spec of this.citySpecs) {
      const st = this.getCityState(spec.id);
      if (st.alliedAidCooldownSec > 0) {
        st.alliedAidCooldownSec = Math.max(0, st.alliedAidCooldownSec - dt);
      }
      if (st.discovered && getStanceFromStanding(st.standing) === 'allied') {
        st.tributeTimerSec -= dt;
        if (st.tributeTimerSec <= 0) {
          st.tributeTimerSec = ALLIED_TRIBUTE_INTERVAL_SEC;
          const eco = this.ensureCityEconomy(spec.id);
          const surplus = TRADABLE_MARKET_ITEMS.map((itemId) => ({
            itemId,
            avail: getCityAvailableForTrade(eco, itemId),
          }))
            .filter((x) => x.avail >= ALLIED_TRIBUTE_SURPLUS_THRESHOLD)
            .sort((a, b) => b.avail - a.avail)[0];
          const transport = surplus ? this.planCityCaravanTransport(spec.id, Math.min(4, surplus.avail)) : null;
          if (surplus && transport?.canDispatch) {
            const count = Math.min(4, surplus.avail, transport.maxLoad);
            takeCityStock(eco, surplus.itemId, count);
            const start = spec.caravanRoute[0] ?? { tx: spec.centerTx, ty: spec.centerTy + 4.5 };
            this.caravans.push({
              id: `caravan-tribute-${spec.id}-${this.nextCaravanCounter++}`,
              cityId: spec.id,
              cityName: spec.name,
              bannerTintHex: spec.bannerTintHex,
              tx: start.tx,
              ty: start.ty,
              facing: 'SE',
              state: 'to_village',
              direction: 'incoming',
              originCityId: spec.id,
              isAlliedTribute: true,
              deliverToMarketChest: true,
              packDonkeys: transport.packDonkeys,
              draftHorses: transport.draftHorses,
              handPushed: transport.handPushed,
              speedMult: transport.speedMult,
              route: spec.caravanRoute,
              routeIndex: Math.min(1, spec.caravanRoute.length - 1),
              parkTimerSec: 10,
              walkPhase: 0,
              cargo: [{ itemId: surplus.itemId, count }],
              escortedBonusAwarded: true,
            });
            const msg = `Allied city ${spec.name} dispatched a tribute caravan (${count}× ${getItemDef(surplus.itemId).name}) from its surplus!`;
            this.recordLedger('allied_tribute', msg);
            events.push({
              type: 'allied_tribute',
              cityId: spec.id,
              cityName: spec.name,
              message: msg,
            });
          }
        }
      }
    }

    // 2. Real City Production / Refinement / Consumption Cycle & Open Requests
    this.economyTimerSec -= dt;
    if (this.economyTimerSec <= 0) {
      this.economyTimerSec = ECONOMY_CYCLE_INTERVAL_SEC;
      const civicNotices = tickCityEconomyCycle(this.economies.values());
      for (const notice of civicNotices) {
        this.recordLedger('inter_city', notice);
      }
      this.refreshOpenRequests();
      if (buildings) {
        events.push(...this.tryAutoQueueVastSupplyPlayerOrders(buildings, storage, livestock));
      }
      this.emit();
    }

    // 3. Inter-City Real-Resource Fulfillment & Standing Player Buy Requests
    this.interCityTimerSec -= dt;
    if (this.interCityTimerSec <= 0) {
      this.interCityTimerSec = INTER_CITY_FULFILL_INTERVAL_SEC;
      if (buildings && playerStats) {
        events.push(...this.tryFulfillPlayerBuyRequests(buildings, storage, playerStats));
      }
      const icEv = this.tryDispatchInterCityCaravan();
      if (icEv) events.push(icEv);
    }

    // 4. Unsolicited Surplus Peddler ONLY when a city is DISCOVERED and has VAST SURPLUS (>= 36 above reserve)
    this.surplusCheckTimerSec -= dt;
    if (this.surplusCheckTimerSec <= 0) {
      this.surplusCheckTimerSec = SURPLUS_PEDDLER_CHECK_INTERVAL_SEC;
      const hasIncoming = this.caravans.some((c) => c.direction === 'incoming' && c.isSurplusPeddler);
      if (!hasIncoming && this.getDiscoveredCities().length > 0) {
        this.spawnCaravanNow();
      }
    }

    // 4b. City Military Scouts patrolling outward from undiscovered cities to establish first contact!
    if (this.getUndiscoveredCities().length > 0) {
      this.cityScoutTimerSec -= dt;
      if (this.cityScoutTimerSec <= 0) {
        this.cityScoutTimerSec = CITY_SCOUT_REPEAT_INTERVAL_SEC;
        if (this.cityScouts.length < 2) {
          this.spawnCityScoutNow();
        }
      }
    }

    for (let si = this.cityScouts.length - 1; si >= 0; si--) {
      const scout = this.cityScouts[si];
      const spec = this.getCitySpec(scout.cityId);
      if (!spec) {
        this.cityScouts.splice(si, 1);
        continue;
      }

      if (scout.lingerTimerSec > 0) {
        scout.lingerTimerSec = Math.max(0, scout.lingerTimerSec - dt);
        continue;
      }

      // First-contact check while patrolling (if player, resident, or town camp spots the scout!)
      if (scout.state === 'patrolling') {
        const nearCamp = Math.hypot(scout.tx - TOWN_CENTER_TX, scout.ty - TOWN_CENTER_TY) <= 11.5;
        const nearPlayer = scoutContext
          ? Math.hypot(scout.tx - scoutContext.playerTx, scout.ty - scoutContext.playerTy) <= 7.5
          : false;
        const nearResident = scoutContext
          ? scoutContext.residentPositions.some((r) => Math.hypot(scout.tx - r.tx, scout.ty - r.ty) <= 6.5)
          : false;

        if (this.isCityDiscovered(scout.cityId)) {
          scout.state = 'returning';
          scout.waypointTx = spec.centerTx;
          scout.waypointTy = spec.centerTy + 4.5;
          scout.navPath = undefined;
        } else if (nearCamp || nearPlayer || nearResident) {
          const ev = this.discoverCity(scout.cityId, 'city_scout');
          if (ev) {
            events.push({ ...ev, tx: scout.tx, ty: scout.ty });
          }
          scout.state = 'returning';
          scout.lingerTimerSec = 4.0;
          scout.waypointTx = spec.centerTx;
          scout.waypointTy = spec.centerTy + 4.5;
          scout.navPath = undefined;
          continue;
        }
      }

      // Move scout cleanly via A* toward current waypoint
      const goalDx = scout.waypointTx - scout.tx;
      const goalDy = scout.waypointTy - scout.ty;
      const goalDist = Math.hypot(goalDx, goalDy);
      if (goalDist <= 1.2) {
        scout.navPath = undefined;
        if (scout.state === 'returning') {
          this.cityScouts.splice(si, 1);
          this.emit();
          continue;
        }
        // Advance patrol inward toward camp clearing edge
        scout.patrolStepsLeft--;
        if (scout.patrolStepsLeft <= 0) {
          const angle = Math.atan2(scout.ty - TOWN_CENTER_TY, scout.tx - TOWN_CENTER_TX);
          scout.waypointTx = TOWN_CENTER_TX + Math.cos(angle) * 7.0;
          scout.waypointTy = TOWN_CENTER_TY + Math.sin(angle) * 7.0;
        } else {
          const frac = 0.48;
          scout.waypointTx = scout.tx + (TOWN_CENTER_TX - scout.tx) * frac;
          scout.waypointTy = scout.ty + (TOWN_CENTER_TY - scout.ty) * frac;
        }
        continue;
      }

      scout.navAgeSec = (scout.navAgeSec ?? 0) + dt;
      if (nav && (!scout.navPath || scout.navPath.length === 0 || scout.navAgeSec >= 2.5)) {
        scout.navPath = nav.findLandRoute(scout.tx, scout.ty, scout.waypointTx, scout.waypointTy);
        scout.navAgeSec = 0;
      }
      const nextPt =
        scout.navPath && scout.navPath.length > 0
          ? scout.navPath[0]
          : { tx: scout.waypointTx, ty: scout.waypointTy };
      const dx = nextPt.tx - scout.tx;
      const dy = nextPt.ty - scout.ty;
      const d = Math.hypot(dx, dy);
      if (d <= 0.35 && scout.navPath && scout.navPath.length > 0) {
        scout.navPath.shift();
      } else if (d > 0.01) {
        const step = Math.min(d, CITY_SCOUT_SPEED_TILES_PER_SEC * dt);
        scout.tx += (dx / d) * step;
        scout.ty += (dy / d) * step;
        scout.facing = facingFromDelta(dx, dy, scout.facing);
        scout.walkPhase += dt * 9.5;
      }
    }

    // 5. Advance active physical caravans along highways & inter-city routes
    if (enemies) {
      this.ambushRollTimerSec -= dt;
    }
    const canRollAmbush = Boolean(enemies && this.ambushRollTimerSec <= 0);
    if (canRollAmbush) this.ambushRollTimerSec = 8;

    for (let i = this.caravans.length - 1; i >= 0; i--) {
      const c = this.caravans[i];
      const isOutgoing = c.direction === 'outgoing';
      const isInterCity = c.direction === 'inter_city';

      // Active highway bandit ambush resolution (escorts fight with real equipped stats; player can rescue!)
      if (c.underAmbush) {
        const living = enemies ? enemies.getAmbushersForCaravan(c.id) : [];
        if (living.length === 0) {
          const attacker =
            c.ambushSource === 'rival_privateer' && c.ambushRivalCityName
              ? `${c.ambushRivalCityName} privateers`
              : 'the bandit ambush';
          c.underAmbush = false;
          c.ambushRepelled = true;
          c.ambushSource = undefined;
          c.ambushRivalCityId = undefined;
          c.ambushRivalCityName = undefined;
          const bonus = isOutgoing ? 5 : 10;
          this.adjustStanding(c.cityId, bonus);
          const msg = `${isOutgoing ? `${c.driverName ?? 'Village'} caravan` : `${c.cityName} caravan`} defeated ${attacker} and resumed its route (+${bonus} Standing)!`;
          this.recordLedger(isOutgoing ? 'player_export' : 'inter_city', msg);
          events.push({
            type: 'caravan_arrived',
            cityId: c.cityId,
            cityName: c.cityName,
            tx: c.tx,
            ty: c.ty,
            message: msg,
          });
          this.emit();
        } else {
          if (c.escorts && c.escorts.length > 0 && enemies) {
            c.escortCombatTimerSec = (c.escortCombatTimerSec ?? 0.9) - dt;
            if (c.escortCombatTimerSec <= 0) {
              c.escortCombatTimerSec = 1.1;
              for (const esc of c.escorts) {
                const target = enemies.getAmbushersForCaravan(c.id)[0];
                if (!target) break;
                enemies.applyDirectDamage(target.id, esc.attackDamage, c.tx, c.ty);
              }
            }
          }
          c.ambushTimerSec = (c.ambushTimerSec ?? 28) - dt;
          if (c.ambushTimerSec <= 0 && enemies && enemies.getAmbushersForCaravan(c.id).length > 0) {
            // Determine fleeing retreat target: rival city or nearest active bandit camp chest!
            let retreatTarget:
              | { kind: 'bandit_camp' | 'rival_city'; chestId?: string; rivalCityId?: CityId; tx: number; ty: number }
              | undefined;
            if (c.ambushSource === 'rival_privateer' && c.ambushRivalCityId) {
              const rivalSpec = this.getCitySpec(c.ambushRivalCityId);
              if (rivalSpec) {
                retreatTarget = {
                  kind: 'rival_city',
                  rivalCityId: rivalSpec.id,
                  tx: rivalSpec.centerTx,
                  ty: rivalSpec.centerTy + 4,
                };
              }
            } else if (c.ambushCampChestId && c.ambushCampTx !== undefined && c.ambushCampTy !== undefined) {
              retreatTarget = {
                kind: 'bandit_camp',
                chestId: c.ambushCampChestId,
                tx: c.ambushCampTx,
                ty: c.ambushCampTy,
              };
            } else {
              const camps = enemies.getActiveBanditCamps(storage);
              if (camps.length > 0) {
                camps.sort((a, b) => Math.hypot(a.tx - c.tx, a.ty - c.ty) - Math.hypot(b.tx - c.tx, b.ty - c.ty));
                retreatTarget = {
                  kind: 'bandit_camp',
                  chestId: camps[0].chestId,
                  tx: camps[0].tx,
                  ty: camps[0].ty,
                };
              }
            }

            // Bandits/privateers overwhelm the caravan & flee with stolen cargo (recoverable by slaying them!)
            enemies.attachStolenLootToAmbushers(c.id, c.cargo, retreatTarget);
            if (c.playerBuyRequestId) {
              const breq = this.playerBuyRequests.find((r) => r.id === c.playerBuyRequestId);
              if (breq) {
                const qty = c.cargo.reduce((s, it) => s + (it.itemId === breq.itemId ? it.count : 0), 0);
                breq.quantityInTransit = Math.max(0, breq.quantityInTransit - qty);
              }
            }
            if (c.cargoManifest && c.cargoManifest.length > 0) {
              for (const m of c.cargoManifest) {
                const req = this.openRequests.find((r) => r.id === m.requestId);
                if (req) req.quantityInTransit = Math.max(0, req.quantityInTransit - m.count);
              }
            } else if (c.requestId) {
              const req = this.openRequests.find((r) => r.id === c.requestId);
              if (req) {
                const qty = c.cargo.reduce((s, it) => s + (it.itemId === req.itemId ? it.count : 0), 0);
                req.quantityInTransit = Math.max(0, req.quantityInTransit - qty);
              }
            }
            const lostParts: string[] = [];
            if (c.cargo.length > 0) {
              lostParts.push(c.cargo.map((it) => `${it.count}× ${getItemDef(it.itemId).name}`).join(', '));
            }
            if (c.livestockManifest && c.livestockManifest.length > 0 && livestock) {
              const soldIds = new Set(c.livestockManifest.map((m) => m.animalId));
              const scattered = livestock.scatterRustledFromCaravan(c.id, c.tx, c.ty, soldIds);
              if (scattered.length > 0) {
                lostParts.push(`scattered ${scattered.map((a) => a.name).join(', ')}`);
              }
              c.livestockManifest = [];
            }
            const lostText = lostParts.join('; ') || 'cargo';
            let cartLossNote = '';
            if (!isOutgoing) {
              const originEco = this.ensureCityEconomy(c.originCityId ?? c.cityId);
              if (originEco.cartsTotal > MIN_CITY_CARTS) {
                originEco.cartsTotal -= 1;
                cartLossNote = ` Lost 1 cart (${originEco.cartsTotal} left).`;
              }
            }
            const raiderLabel =
              c.ambushSource === 'rival_privateer' && c.ambushRivalCityName
                ? `${c.ambushRivalCityName} privateers`
                : 'Bandits';
            c.cargo = [];
            c.cargoManifest = [];
            c.paymentCoins = 0;
            c.underAmbush = false;
            c.ambushSource = undefined;
            c.ambushRivalCityId = undefined;
            c.ambushRivalCityName = undefined;
            c.state = isOutgoing ? 'to_village' : 'to_city';
            const msg = `${raiderLabel} looted the ${isOutgoing ? `${c.driverName ?? 'Village'}` : c.cityName} caravan (${lostText})! Intercept them before they escape!${cartLossNote}`;
            this.recordLedger('ambush', msg);
            events.push({
              type: 'caravan_ambushed',
              cityId: c.cityId,
              cityName: c.cityName,
              tx: c.tx,
              ty: c.ty,
              message: msg,
            });
            this.emit();
          }
        }
        continue;
      }

      // Dynamic camp/rival-driven frontier road ambush check (cargo OR outgoing livestock drives, max once per trip)
      const hasRaidablePayload =
        c.cargo.length > 0 || (isOutgoing && c.state === 'to_city' && (c.livestockManifest?.length ?? 0) > 0);
      if (canRollAmbush && enemies && !c.ambushChecked && hasRaidablePayload && c.state !== 'parked') {
        const distTown = Math.hypot(c.tx - TOWN_CENTER_TX, c.ty - TOWN_CENTER_TY);
        const nearCity = this.citySpecs.some((s) => Math.hypot(c.tx - s.centerTx, c.ty - s.centerTy) <= 12);
        if (distTown > 18 && !nearCity) {
          if (c.transportMode === 'sea') {
            // Sea vessels are immune to land bandit camp ambushes — only hostile coastal privateers or rare corsairs!
            const hostileCoastal = this.citySpecs.find(
              (s) => s.isCoastal && s.id !== c.cityId && this.getStance(s.id) === 'hostile',
            );
            const seaRisk = hostileCoastal ? 0.18 : 0.05;
            if (Math.random() < seaRisk) {
              const ev = this.triggerCaravanAmbush(
                c.id,
                enemies,
                findSafeSpawn,
                hostileCoastal
                  ? { source: 'rival_privateer', rivalCityId: hostileCoastal.id }
                  : { source: 'bandit' },
              );
              if (ev) events.push(ev);
              continue;
            }
          } else {
            const assessment = this.computeRouteAmbushAssessment(c.tx, c.ty, enemies, storage, isOutgoing);
            if (Math.random() < assessment.chance) {
              const usePrivateer =
                Boolean(assessment.rivalSpec) && (assessment.nearestCamp === null || Math.random() < 0.65);
              const ev = this.triggerCaravanAmbush(
                c.id,
                enemies,
                findSafeSpawn,
                usePrivateer && assessment.rivalSpec
                  ? { source: 'rival_privateer', rivalCityId: assessment.rivalSpec.id }
                  : {
                      source: 'bandit',
                      campChestId: assessment.nearestCamp?.chestId,
                      campTx: assessment.nearestCamp?.tx,
                      campTy: assessment.nearestCamp?.ty,
                    },
              );
              if (ev) events.push(ev);
              continue;
            }
          }
        }
      }

      if (c.state === 'parked') {
        c.parkTimerSec -= dt;
        if (c.parkTimerSec <= 0) {
          if (isOutgoing) {
            c.state = 'to_village';
            c.routeIndex = Math.min(1, c.route.length - 1);
          } else {
            c.state = 'to_city';
            c.routeIndex = Math.max(0, c.route.length - 2);
            events.push({
              type: 'caravan_departed',
              cityId: c.cityId,
              cityName: c.cityName,
              message: `The ${c.cityName} Trade Caravan departed back along the highway.`,
            });
          }
        }
        continue;
      }

      // Keep land caravans routed cleanly around water, walls, buildings & player-built fortifications!
      if (nav && c.transportMode !== 'sea' && (c.state === 'to_village' || c.state === 'to_city') && c.route.length >= 2) {
        const curVer = nav.getVersion();
        const headingToEnd = isInterCity || c.state === 'to_village';
        const destPt = headingToEnd ? c.route[c.route.length - 1] : c.route[0];
        const oppPt = headingToEnd ? c.route[0] : c.route[c.route.length - 1];
        const nextWp = c.route[c.routeIndex];
        const wpBlocked = nextWp ? nav.isBlocked(nextWp.tx, nextWp.ty) : true;
        if (c.navVersion !== curVer || wpBlocked) {
          const routed = nav.findLandRoute(c.tx, c.ty, destPt.tx, destPt.ty);
          c.navVersion = curVer;
          if (routed.length > 0) {
            if (headingToEnd) {
              c.route = [oppPt, ...routed];
              c.routeIndex = 1;
            } else {
              c.route = [...routed.slice().reverse(), oppPt];
              c.routeIndex = Math.max(0, c.route.length - 2);
            }
          }
        }
      }

      const wp = c.route[c.routeIndex];
      if (!wp) {
        this.caravans.splice(i, 1);
        continue;
      }
      const dx = wp.tx - c.tx;
      const dy = wp.ty - c.ty;
      const dist = Math.hypot(dx, dy);

      if (dist <= 0.35) {
        c.tx = wp.tx;
        c.ty = wp.ty;

        if (isInterCity) {
          if (c.routeIndex < c.route.length - 1) {
            c.routeIndex++;
          } else {
            // Inter-city caravan arrived at destination city!
            const destId = c.destCityId ?? c.cityId;
            const origId = c.originCityId ?? c.cityId;
            const destEco = this.ensureCityEconomy(destId);
            const origEco = this.ensureCityEconomy(origId);
            const paid = Math.min(destEco.coins, c.paymentCoins ?? 0);
            destEco.coins -= paid;
            origEco.coins += paid;
            const itemParts: string[] = [];
            for (const item of c.cargo) {
              addCityStock(destEco, item.itemId, item.count);
              itemParts.push(`${item.count}× ${getItemDef(item.itemId).name}`);
              if (c.requestId) {
                const req = this.openRequests.find((r) => r.id === c.requestId);
                if (req) {
                  req.quantityInTransit = Math.max(0, req.quantityInTransit - item.count);
                  req.quantityFulfilled += item.count;
                  if (req.quantityFulfilled >= req.quantityRequested) req.status = 'fulfilled';
                }
              }
            }
            const destName = this.getCitySpec(destId)?.name ?? destId;
            this.recordLedger(
              'inter_city',
              `${c.cityName} → ${destName}: ${itemParts.join(', ')} (${paid}c)`,
            );
            this.caravans.splice(i, 1);
            this.emit();
          }
          continue;
        }

        if (c.state === 'to_village') {
          if (c.routeIndex < c.route.length - 1) {
            c.routeIndex++;
          } else if (isOutgoing) {
            // Outgoing Village Caravan returned home!
            if (livestock) {
              livestock.releaseFromCaravan(c.id, c.tx, c.ty);
            }
            const summaryParts: string[] = [];
            if ((c.paymentCoins ?? 0) > 0 && playerStats) {
              playerStats.addCoins(c.paymentCoins!);
              summaryParts.push(`+${c.paymentCoins} Coins`);
            }
            const rewards = c.expectedRewards ?? [];
            for (const r of rewards) {
              let left = storage.addItemToTownChests(r.itemId, r.count);
              if (left > 0 && inventory) inventory.addItem(r.itemId, left);
              summaryParts.push(`${r.count}× ${getItemDef(r.itemId).name}`);
            }
            const gain = c.expectedStandingGain ?? 5;
            this.adjustStanding(c.cityId, gain);
            this.getCityState(c.cityId).tradesCompleted++;
            events.push({
              type: 'village_caravan_returned',
              cityId: c.cityId,
              cityName: c.cityName,
              tx: c.tx,
              ty: c.ty,
              driverVillagerId: c.driverVillagerId,
              message: `Village Caravan returned from ${c.cityName}! ${summaryParts.join(', ')} (+${gain} Standing).`,
            });
            this.caravans.splice(i, 1);
            this.emit();
          } else if (c.deliverToMarketChest) {
            // Ordered goods delivered directly into player's built Market Chest!
            const deliveredParts: string[] = [];
            for (const item of c.cargo) {
              let left = c.isAlliedTribute
                ? storage.addItemToTownChests(item.itemId, item.count)
                : buildings
                  ? storage.addItemToMarketChests(buildings, item.itemId, item.count)
                  : item.count;
              if (left > 0) left = storage.addItemToTownChests(item.itemId, left);
              if (left > 0 && inventory) inventory.addItem(item.itemId, left);
              deliveredParts.push(`${item.count}× ${getItemDef(item.itemId).name}`);
              if (c.playerBuyRequestId) {
                const breq = this.playerBuyRequests.find((r) => r.id === c.playerBuyRequestId);
                if (breq) {
                  breq.quantityInTransit = Math.max(0, breq.quantityInTransit - item.count);
                  breq.quantityFulfilled += item.count;
                  if (breq.quantityFulfilled >= breq.quantityRequested) breq.status = 'fulfilled';
                }
              }
            }
            c.cargo = [];
            if (!c.isAlliedTribute && !c.isBarterDelivery) this.adjustStanding(c.cityId, 3);
            this.getCityState(c.cityId).caravansWelcomed++;
            const msg = c.isAlliedTribute
              ? `Allied tribute caravan from ${c.cityName} delivered ${deliveredParts.join(', ')} to Town Storage!`
              : c.isBarterDelivery
                ? `${c.cityName} Barter Caravan delivered ${deliveredParts.join(', ')} to Market Chest!`
                : `${c.cityName} delivered your order (${deliveredParts.join(', ')}) to Market Chest (+3 Standing)!`;
            this.recordLedger(
              c.isAlliedTribute ? 'allied_tribute' : c.isBarterDelivery ? 'barter' : 'player_import',
              msg,
            );
            events.push({
              type: c.isAlliedTribute ? 'allied_tribute' : 'caravan_arrived',
              cityId: c.cityId,
              cityName: c.cityName,
              tx: c.tx,
              ty: c.ty,
              message: msg,
            });
            c.state = 'to_city';
            c.routeIndex = Math.max(0, c.route.length - 2);
            this.emit();
          } else {
            // Surplus Peddler arrived and parks to sell its REAL cargo
            c.state = 'parked';
            c.parkTimerSec = CARAVAN_PARK_DURATION_SEC;
            const st = this.getCityState(c.cityId);
            st.caravansWelcomed++;
            if (!c.escortedBonusAwarded) {
              c.escortedBonusAwarded = true;
              this.adjustStanding(c.cityId, 4);
            }
            events.push({
              type: 'caravan_arrived',
              cityId: c.cityId,
              cityName: c.cityName,
              tx: c.tx,
              ty: c.ty,
              message: `${c.cityName} Surplus Caravan arrived! Press E beside it to buy real surplus stock (+4 Standing).`,
            });
          }
        } else {
          // state === 'to_city'
          if (c.routeIndex > 0) {
            c.routeIndex--;
          } else if (isOutgoing) {
            // Outgoing caravan reached destination city!
            const destEco = this.ensureCityEconomy(c.destCityId ?? c.cityId);
            if (c.livestockManifest && c.livestockManifest.length > 0 && livestock && inventory) {
              const soldIds = new Set(c.livestockManifest.map((m) => m.animalId));
              const res = livestock.completeSoldInTransit(c.id, storage, inventory, soldIds);
              if (res.soldCount > 0) {
                for (const m of c.livestockManifest) {
                  addCityHerd(destEco, m.species, 1);
                }
                this.recordLedger(
                  'player_export',
                  `Livestock Drive → ${c.cityName}: ${res.soldCount} animal${res.soldCount === 1 ? '' : 's'} (+${Math.min(destEco.coins, c.paymentCoins ?? 0)}c)`,
                );
                events.push({
                  type: 'village_caravan_delivered',
                  cityId: c.cityId,
                  cityName: c.cityName,
                  tx: c.tx,
                  ty: c.ty,
                  message: `Village Caravan delivered ${res.soldCount} animal${res.soldCount === 1 ? '' : 's'} to ${c.cityName} — heading home!`,
                });
              }
            }
            // Deliver REAL item cargo (mixed-cargo manifest aware!) into destination city's stockpile & draw real coin payment!
            const deliveredParts: string[] = [];
            for (const item of c.cargo) {
              addCityStock(destEco, item.itemId, item.count);
              deliveredParts.push(`${item.count}× ${getItemDef(item.itemId).name}`);
            }
            if (c.cargoManifest && c.cargoManifest.length > 0) {
              for (const m of c.cargoManifest) {
                const req = this.openRequests.find((r) => r.id === m.requestId);
                if (req) {
                  req.quantityInTransit = Math.max(0, req.quantityInTransit - m.count);
                  req.quantityFulfilled += m.count;
                  if (req.quantityFulfilled >= req.quantityRequested) req.status = 'fulfilled';
                }
              }
            } else if (c.requestId) {
              for (const item of c.cargo) {
                const req = this.openRequests.find((r) => r.id === c.requestId);
                if (req) {
                  req.quantityInTransit = Math.max(0, req.quantityInTransit - item.count);
                  req.quantityFulfilled += item.count;
                  if (req.quantityFulfilled >= req.quantityRequested) req.status = 'fulfilled';
                }
              }
            }
            if ((c.paymentCoins ?? 0) > 0) {
              const paid = Math.min(destEco.coins, c.paymentCoins!);
              destEco.coins -= paid;
              c.paymentCoins = paid;
            }
            if (deliveredParts.length > 0) {
              const msg = `Delivered ${deliveredParts.join(', ')} to ${c.cityName} — returning home with ${c.paymentCoins ?? 0} Coins!`;
              this.recordLedger('player_export', `Export → ${c.cityName}: ${deliveredParts.join(', ')} (+${c.paymentCoins ?? 0}c)`);
              events.push({
                type: 'village_caravan_delivered',
                cityId: c.cityId,
                cityName: c.cityName,
                tx: c.tx,
                ty: c.ty,
                message: msg,
              });
            }
            c.cargo = [];
            c.state = 'parked';
            c.parkTimerSec = 6;
            this.emit();
          } else {
            // Returning incoming Surplus Peddler returns any unsold real cargo to its home city!
            if (c.isSurplusPeddler && c.cargo.length > 0) {
              const origEco = this.ensureCityEconomy(c.originCityId ?? c.cityId);
              for (const item of c.cargo) {
                addCityStock(origEco, item.itemId, item.count);
              }
            }
            this.caravans.splice(i, 1);
            this.emit();
          }
        }
      } else {
        const mult = c.speedMult ?? 1.0;
        const speed = CARAVAN_SPEED_TILES_PER_SEC * mult;
        const step = Math.min(dist, speed * dt);
        c.tx += (dx / dist) * step;
        c.ty += (dy / dist) * step;
        c.facing = facingFromDelta(dx, dy, c.facing);
        c.walkPhase += dt * 8.5 * Math.max(0.75, Math.min(1.4, mult));
      }
    }

    return events;
  }

  getCityStockSummary(cityId: CityId): Array<{ itemId: ItemId; stock: number; reserve: number; available: number }> {
    const eco = this.ensureCityEconomy(cityId);
    return TRADABLE_MARKET_ITEMS.map((itemId) => ({
      itemId,
      stock: getCityStock(eco, itemId),
      reserve: getCityReserve(eco, itemId),
      available: getCityAvailableForTrade(eco, itemId),
    })).filter((x) => x.stock > 0 || x.reserve > 0);
  }

  findNearbyEnvoy(playerTx: number, playerTy: number, maxDist = 2.2): NeighborCitySpec | null {
    let best: NeighborCitySpec | null = null;
    let bestD = maxDist;
    for (const c of this.citySpecs) {
      const d = Math.hypot(c.envoyTx - playerTx, c.envoyTy - playerTy);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  findNearbyCaravan(playerTx: number, playerTy: number, maxDist = 2.4): ActiveCaravan | null {
    let best: ActiveCaravan | null = null;
    let bestD = maxDist;
    for (const c of this.caravans) {
      const d = Math.hypot(c.tx - playerTx, c.ty - playerTy);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  getTownEdgeSpawn(): { tx: number; ty: number } {
    return { tx: TOWN_CENTER_TX + 6, ty: TOWN_CENTER_TY + 6 };
  }

  serialize(): DiplomacySaveState {
    return {
      cities: Array.from(this.states.values()).map((s) => ({ ...s })),
      caravans: this.caravans.map((c) => ({
        ...c,
        route: c.route.map((p) => ({ ...p })),
        cargo: c.cargo.map((it) => ({ ...it })),
        cargoManifest: c.cargoManifest ? c.cargoManifest.map((m) => ({ ...m })) : undefined,
        cartBuildingIds: c.cartBuildingIds ? [...c.cartBuildingIds] : undefined,
        hitchedAnimalIds: c.hitchedAnimalIds ? [...c.hitchedAnimalIds] : undefined,
        escortVillagerIds: c.escortVillagerIds ? [...c.escortVillagerIds] : undefined,
        escorts: c.escorts ? c.escorts.map((e) => ({ ...e })) : undefined,
      })),
      cityScouts: this.cityScouts.map((s) => ({
        id: s.id,
        cityId: s.cityId,
        cityName: s.cityName,
        bannerTintHex: s.bannerTintHex,
        tx: s.tx,
        ty: s.ty,
        facing: s.facing,
        walkPhase: s.walkPhase,
        state: s.state,
        waypointTx: s.waypointTx,
        waypointTy: s.waypointTy,
        patrolStepsLeft: s.patrolStepsLeft,
        lingerTimerSec: s.lingerTimerSec,
      })),
      cityScoutTimerSec: Math.round(this.cityScoutTimerSec),
      caravanSpawnTimerSec: Math.round(this.surplusCheckTimerSec),
      nextCaravanCounter: this.nextCaravanCounter,
      economy: {
        economies: this.getAllCityEconomies().map((e) => ({
          ...e,
          stock: { ...e.stock },
          reserveTargets: { ...e.reserveTargets },
          herds: { ...e.herds },
          herdReserveTargets: { ...e.herdReserveTargets },
        })),
        openRequests: this.openRequests.map((r) => ({ ...r })),
        playerBuyRequests: this.playerBuyRequests.map((r) => ({ ...r })),
        tradeLedger: this.tradeLedger.map((l) => ({ ...l })),
        marketStockRules: this.marketStockRules.map((r) => ({ ...r })),
        pendingPlayerOrders: this.pendingPlayerOrders.map((o) => ({
          ...o,
          items: o.items.map((it) => ({ ...it })),
          stagedCartIds: o.stagedCartIds ? [...o.stagedCartIds] : undefined,
          stagedAnimalIds: o.stagedAnimalIds ? [...o.stagedAnimalIds] : undefined,
          stagedHitchedIds: o.stagedHitchedIds ? [...o.stagedHitchedIds] : undefined,
        })),
        economyTimerSec: Math.round(this.economyTimerSec),
        interCityTimerSec: Math.round(this.interCityTimerSec),
        surplusCheckTimerSec: Math.round(this.surplusCheckTimerSec),
        nextRequestCounter: this.nextRequestCounter,
        nextOrderCounter: this.nextOrderCounter,
        nextBuyReqCounter: this.nextBuyReqCounter,
        nextLedgerCounter: this.nextLedgerCounter,
      },
    };
  }

  deserialize(saved?: DiplomacySaveState): void {
    this.caravans.length = 0;
    this.cityScouts.length = 0;
    this.openRequests.length = 0;
    this.playerBuyRequests.length = 0;
    this.tradeLedger.length = 0;
    this.marketStockRules.length = 0;
    this.pendingPlayerOrders.length = 0;
    this.economies.clear();

    if (!saved) {
      this.reset();
      return;
    }
    for (const c of this.citySpecs) {
      const found = saved.cities?.find((s) => s.id === c.id);
      this.states.set(
        c.id,
        found
          ? {
              ...found,
              standing: Math.max(-100, Math.min(100, Math.round(found.standing ?? 0))),
              discovered:
                typeof found.discovered === 'boolean'
                  ? found.discovered
                  : (found.tradesCompleted > 0 || found.caravansWelcomed > 0 || (found.standing ?? 0) !== 0),
            }
          : {
              id: c.id,
              standing: 0,
              discovered: false,
              tradesCompleted: 0,
              caravansWelcomed: 0,
              caravansAmbushed: 0,
              alliedAidCooldownSec: 0,
              tributeTimerSec: ALLIED_TRIBUTE_INTERVAL_SEC,
            },
      );
      const savedEco = saved.economy?.economies?.find((e) => e.cityId === c.id);
      if (savedEco) {
        const defaults = createInitialCityEconomy(c.id);
        this.economies.set(c.id, {
          ...savedEco,
          shipsTotal: typeof savedEco.shipsTotal === 'number' ? savedEco.shipsTotal : defaults.shipsTotal,
          stock: { ...savedEco.stock },
          reserveTargets: { ...savedEco.reserveTargets },
          herds: savedEco.herds ? { ...defaults.herds, ...savedEco.herds } : { ...defaults.herds },
          herdReserveTargets: savedEco.herdReserveTargets
            ? { ...defaults.herdReserveTargets, ...savedEco.herdReserveTargets }
            : { ...defaults.herdReserveTargets },
        });
      } else {
        this.economies.set(c.id, createInitialCityEconomy(c.id));
      }
    }

    if (saved.economy) {
      if (Array.isArray(saved.economy.openRequests)) {
        for (const r of saved.economy.openRequests) this.openRequests.push({ ...r });
      }
      if (Array.isArray(saved.economy.playerBuyRequests)) {
        for (const r of saved.economy.playerBuyRequests) this.playerBuyRequests.push({ ...r });
      }
      if (Array.isArray(saved.economy.tradeLedger)) {
        for (const l of saved.economy.tradeLedger) this.tradeLedger.push({ ...l });
      }
      if (Array.isArray(saved.economy.marketStockRules)) {
        for (const r of saved.economy.marketStockRules) this.marketStockRules.push({ ...r });
      }
      if (Array.isArray(saved.economy.pendingPlayerOrders)) {
        for (const o of saved.economy.pendingPlayerOrders) {
          this.pendingPlayerOrders.push({
            ...o,
            items:
              Array.isArray(o.items) && o.items.length > 0
                ? o.items.map((it) => ({ ...it }))
                : [{ requestId: o.requestId, itemId: o.itemId, count: o.requestedQty }],
            stagedCartIds: o.stagedCartIds ? [...o.stagedCartIds] : undefined,
            stagedAnimalIds: o.stagedAnimalIds ? [...o.stagedAnimalIds] : undefined,
            stagedHitchedIds: o.stagedHitchedIds ? [...o.stagedHitchedIds] : undefined,
          });
        }
      }
      this.economyTimerSec =
        typeof saved.economy.economyTimerSec === 'number'
          ? saved.economy.economyTimerSec
          : ECONOMY_CYCLE_INTERVAL_SEC;
      this.interCityTimerSec =
        typeof saved.economy.interCityTimerSec === 'number'
          ? saved.economy.interCityTimerSec
          : INTER_CITY_FULFILL_INTERVAL_SEC;
      this.surplusCheckTimerSec =
        typeof saved.economy.surplusCheckTimerSec === 'number'
          ? saved.economy.surplusCheckTimerSec
          : SURPLUS_PEDDLER_CHECK_INTERVAL_SEC;
      this.nextRequestCounter = Math.max(1, Math.floor(saved.economy.nextRequestCounter ?? 1));
      this.nextOrderCounter = Math.max(1, Math.floor(saved.economy.nextOrderCounter ?? 1));
      this.nextBuyReqCounter = Math.max(1, Math.floor(saved.economy.nextBuyReqCounter ?? 1));
      this.nextLedgerCounter = Math.max(1, Math.floor(saved.economy.nextLedgerCounter ?? 1));
    } else {
      this.refreshOpenRequests();
    }

    if (Array.isArray(saved.caravans)) {
      for (const c of saved.caravans) {
        this.caravans.push({
          ...c,
          route: c.route.map((p) => ({ ...p })),
          cargo: c.cargo.map((it) => ({ ...it })),
          cargoManifest: c.cargoManifest ? c.cargoManifest.map((m) => ({ ...m })) : undefined,
          cartBuildingIds: c.cartBuildingIds ? [...c.cartBuildingIds] : undefined,
          hitchedAnimalIds: c.hitchedAnimalIds ? [...c.hitchedAnimalIds] : undefined,
          escortVillagerIds: c.escortVillagerIds ? [...c.escortVillagerIds] : undefined,
          escorts: c.escorts ? c.escorts.map((e) => ({ ...e })) : undefined,
          underAmbush: false,
        });
      }
    }
    if (Array.isArray(saved.cityScouts)) {
      for (const s of saved.cityScouts) {
        this.cityScouts.push({ ...s, navPath: undefined, navAgeSec: 0 });
      }
    }
    this.cityScoutTimerSec =
      typeof saved.cityScoutTimerSec === 'number'
        ? saved.cityScoutTimerSec
        : CITY_SCOUT_FIRST_INTERVAL_SEC;
    this.nextCaravanCounter = Math.max(1, Math.floor(saved.nextCaravanCounter ?? 1));
    this.emit();
  }
}
