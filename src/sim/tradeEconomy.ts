import type { ItemId } from './items';
import type { LivestockSpecies } from './livestock';
import type { CityId, NeighborCitySpec, TilePoint } from './worldgen/types';

/**
 * Pure TypeScript Real-Resource Trade Economy, Scarcity Pricing & Smart Cart Logistics (`src/sim/`).
 * Zero PixiJS / DOM dependencies — solo-first, multiplayer & headless server ready!
 *
 * Confirmed Design Rules:
 *  - Every traded item comes from a city's REAL stockpile or the player's built Market Chest.
 *  - Fees are computed strictly from SCARCITY (local supply vs. reserve + regional supply/demand),
 *    NEVER from hardcoded item rarity tiers.
 *  - Nothing dispatches automatically unless there is a VAST SUPPLY (player >= 30 in Market Chest,
 *    NPC city >= 36 surplus above reserve, allied tribute >= 24 surplus).
 *  - Outgoing village shipments use built Trade Carts & hitched Horses/Donkeys (or hand-pushed by NPC
 *    at 10 cap / 0.72x speed when no draft animals are available).
 */

export const TRADABLE_MARKET_ITEMS: readonly ItemId[] = [
  'timber_log',
  'rough_stone',
  'iron_ore',
  'iron_ingot',
  'silver_ore',
  'silver_ingot',
  'gold_ore',
  'gold_ingot',
  'highland_crystal',
  'wild_hide',
  'raw_meat',
  'roasted_meat',
  'turnip_seed',
  'wheat_seed',
  'carrot_seed',
  'turnip',
  'wheat',
  'carrot',
  'root_stew',
  'berry_tart',
  'fresh_egg',
  'wool_fleece',
  'fresh_milk',
  'highland_cheese',
  'highland_omelet',
  'animal_feed',
  'brook_trout',
  'pond_perch',
  'highland_salmon',
  'silver_pike',
  'grilled_fish',
  'smoked_salmon',
  'fish_chowder',
  'highland_cod',
  'sea_bass',
  'salted_cod',
  'herbal_poultice',
  'healing_salve',
  'crystal_elixir',
  'melon_seed',
  'sun_melon',
  'pumpkin_seed',
  'autumn_pumpkin',
  'frostroot_seed',
  'winter_frostroot',
  'apple_sapling',
  'highland_apple',
  'pear_sapling',
  'golden_pear',
  'wild_honey',
  'spiced_cider',
];

/** Identical neutral base fee for EVERY item — zero rarity weighting! */
export const BASE_SCARCITY_UNIT_FEE = 10;

/** Vast-supply thresholds required before any automatic trade dispatch can occur */
export const VAST_SUPPLY_PLAYER_THRESHOLD = 30;
export const VAST_SURPLUS_CITY_THRESHOLD = 36;
export const ALLIED_TRIBUTE_SURPLUS_THRESHOLD = 24;

/** Real cart capacities & travel speed multipliers */
export const HAND_PUSH_CART_CAPACITY = 10;
export const HAND_PUSH_SPEED_MULT = 0.72;
export const HORSE_CART_CAPACITY = 20;
export const HORSE_SPEED_MULT = 1.5;
export const DONKEY_CART_CAPACITY = 30;
export const DONKEY_SPEED_MULT = 1.15;

export const MAX_CITY_STOCK_PER_ITEM = 120;
export const MAX_OPEN_REQUESTS_PER_CITY = 3;

export const CITY_LIVESTOCK_SPECIES: readonly LivestockSpecies[] = ['chicken', 'sheep', 'cow', 'donkey', 'horse'];
/** Identical neutral base fee for EVERY livestock species — zero rarity weighting! */
export const BASE_LIVESTOCK_SCARCITY_FEE = 45;
export const MAX_CITY_HERD_PER_SPECIES = 16;
export const MIN_CITY_CARTS = 1;
export const MAX_CITY_CARTS = 5;
export const CITY_CART_BUILD_COST = {
  timber_log: 10,
  iron_ingot: 2,
  wild_hide: 2,
  coins: 35,
} as const;

export const SHIP_CARGO_CAPACITY = 50;
export const SHIP_SPEED_MULT = 1.65;
export const MIN_CITY_SHIPS = 1;
export const MAX_CITY_SHIPS = 3;
export const CITY_SHIP_BUILD_COST = {
  timber_log: 18,
  iron_ingot: 4,
  wool_fleece: 6,
  coins: 60,
} as const;

export type ScarcityLabel = 'Vast Surplus' | 'Abundant' | 'Balanced' | 'Tight' | 'Scarce' | 'Critical';

export interface CityEconomyState {
  cityId: CityId;
  stock: Partial<Record<ItemId, number>>;
  reserveTargets: Partial<Record<ItemId, number>>;
  herds: Record<LivestockSpecies, number>;
  herdReserveTargets: Record<LivestockSpecies, number>;
  coins: number;
  cartsTotal: number;
  shipsTotal?: number;
  cycleCount: number;
}

export interface MarketRequest {
  id: string;
  requesterCityId: CityId;
  itemId: ItemId;
  quantityRequested: number;
  quantityInTransit: number;
  quantityFulfilled: number;
  createdAtSec: number;
  status: 'open' | 'fulfilled' | 'cancelled';
}

export interface PlayerBuyRequest {
  id: string;
  itemId: ItemId;
  quantityRequested: number;
  quantityInTransit: number;
  quantityFulfilled: number;
  maxUnitFee: number;
  createdAtSec: number;
  status: 'open' | 'fulfilled' | 'cancelled';
}

export type TradeLedgerKind =
  | 'inter_city'
  | 'player_import'
  | 'player_export'
  | 'allied_tribute'
  | 'ambush'
  | 'discovery'
  | 'barter';

export interface TradeLedgerEntry {
  id: string;
  timeSec: number;
  kind: TradeLedgerKind;
  summary: string;
}

export interface CityBottleneck {
  cityId: CityId;
  outputItemId: ItemId;
  missingInputs: Array<{ itemId: ItemId; have: number; need: number }>;
}

export interface MarketStockRule {
  itemId: ItemId;
  enabled: boolean;
  keepInTown: number;
}

export interface CargoManifestEntry {
  readonly requestId: string;
  readonly itemId: ItemId;
  count: number;
}

export interface PendingPlayerTradeOrder {
  id: string;
  requestId: string;
  destCityId: CityId;
  itemId: ItemId;
  requestedQty: number;
  items: CargoManifestEntry[];
  assignedVillagerId: string | null;
  autoTriggered: boolean;
  createdAtSec: number;
  // Physical staging fields (cart fetching & animal hitching)
  stagedCartIds?: string[];
  stagedAnimalIds?: string[];
  stagedHitchedIds?: string[];
  stagedCartsFetched?: boolean;
  handPushed?: boolean;
  speedMult?: number;
  requestedEscorts?: number;
  transportMode?: 'land' | 'sea';
  stagedShipId?: string;
}

export interface ScarcityQuote {
  readonly unitFee: number;
  readonly scarcityLabel: ScarcityLabel;
  readonly scarcityMult: number;
  readonly regionalSurplus: number;
  readonly regionalDemand: number;
  readonly explanation: string;
}

export interface LogisticsPlanSuccess {
  readonly ok: true;
  readonly totalLoad: number;
  readonly cartIds: string[];
  readonly donkeyIds: string[];
  readonly horseIds: string[];
  readonly handPushed: boolean;
  readonly speedMult: number;
  readonly summary: string;
}

export interface LogisticsPlanFailure {
  readonly ok: false;
  readonly reason: string;
}

export type LogisticsPlan = LogisticsPlanSuccess | LogisticsPlanFailure;

interface CityEconomyTemplate {
  readonly coins: number;
  readonly cartsTotal: number;
  readonly shipsTotal?: number;
  readonly stock: Partial<Record<ItemId, number>>;
  readonly reserveTargets: Partial<Record<ItemId, number>>;
  readonly herds: Record<LivestockSpecies, number>;
  readonly herdReserveTargets: Record<LivestockSpecies, number>;
  readonly production: ReadonlyArray<{ itemId: ItemId; amount: number; everyCycles?: number }>;
  readonly refinements: ReadonlyArray<{
    inputs: ReadonlyArray<{ itemId: ItemId; amount: number }>;
    output: { itemId: ItemId; amount: number };
  }>;
  readonly consumption: ReadonlyArray<{ itemId: ItemId; amount: number }>;
}

const CITY_ECONOMY_TEMPLATES: Record<CityId, CityEconomyTemplate> = {
  oakhaven: {
    coins: 260,
    cartsTotal: 2,
    shipsTotal: 2,
    herds: { chicken: 7, sheep: 4, cow: 5, donkey: 4, horse: 2 },
    herdReserveTargets: { chicken: 3, sheep: 2, cow: 2, donkey: 2, horse: 2 },
    stock: {
      timber_log: 54,
      wheat: 46,
      turnip: 32,
      carrot: 28,
      turnip_seed: 26,
      wheat_seed: 24,
      carrot_seed: 18,
      fresh_egg: 26,
      root_stew: 18,
      berry_tart: 16,
      animal_feed: 18,
      brook_trout: 10,
      highland_salmon: 6,
      herbal_poultice: 10,
      melon_seed: 12,
      pumpkin_seed: 12,
      apple_sapling: 6,
      pear_sapling: 6,
      wild_honey: 12,
      highland_apple: 14,
      golden_pear: 10,
      rough_stone: 5,
      iron_ore: 3,
      iron_ingot: 2,
      wild_hide: 3,
      raw_meat: 2,
    },
    reserveTargets: {
      timber_log: 16,
      wheat: 14,
      turnip: 10,
      carrot: 10,
      turnip_seed: 8,
      wheat_seed: 8,
      carrot_seed: 6,
      fresh_egg: 8,
      root_stew: 6,
      berry_tart: 6,
      animal_feed: 6,
      brook_trout: 6,
      highland_salmon: 4,
      herbal_poultice: 4,
      melon_seed: 4,
      pumpkin_seed: 4,
      apple_sapling: 2,
      pear_sapling: 2,
      wild_honey: 4,
      highland_apple: 6,
      golden_pear: 4,
      rough_stone: 14,
      iron_ore: 12,
      iron_ingot: 8,
      wild_hide: 10,
      raw_meat: 8,
    },
    production: [
      { itemId: 'timber_log', amount: 5 },
      { itemId: 'wheat', amount: 5 },
      { itemId: 'turnip', amount: 4 },
      { itemId: 'carrot', amount: 3 },
      { itemId: 'turnip_seed', amount: 2 },
      { itemId: 'wheat_seed', amount: 2 },
      { itemId: 'carrot_seed', amount: 1, everyCycles: 2 },
      { itemId: 'herbal_poultice', amount: 1, everyCycles: 2 },
      { itemId: 'melon_seed', amount: 1, everyCycles: 2 },
      { itemId: 'pumpkin_seed', amount: 1, everyCycles: 2 },
      { itemId: 'wild_honey', amount: 1, everyCycles: 2 },
      { itemId: 'highland_apple', amount: 2, everyCycles: 2 },
    ],
    refinements: [
      {
        inputs: [
          { itemId: 'turnip', amount: 1 },
          { itemId: 'carrot', amount: 1 },
        ],
        output: { itemId: 'root_stew', amount: 1 },
      },
      {
        inputs: [{ itemId: 'wheat', amount: 2 }],
        output: { itemId: 'berry_tart', amount: 1 },
      },
      {
        inputs: [
          { itemId: 'wheat', amount: 1 },
          { itemId: 'turnip', amount: 1 },
        ],
        output: { itemId: 'animal_feed', amount: 2 },
      },
      {
        inputs: [{ itemId: 'fresh_milk', amount: 2 }],
        output: { itemId: 'highland_cheese', amount: 1 },
      },
      {
        inputs: [
          { itemId: 'highland_salmon', amount: 1 },
          { itemId: 'timber_log', amount: 1 },
        ],
        output: { itemId: 'smoked_salmon', amount: 1 },
      },
    ],
    consumption: [
      { itemId: 'timber_log', amount: 2 },
      { itemId: 'wheat', amount: 2 },
      { itemId: 'rough_stone', amount: 1 },
      { itemId: 'iron_ore', amount: 1 },
      { itemId: 'wild_hide', amount: 1 },
      { itemId: 'brook_trout', amount: 1 },
    ],
  },
  saltmere: {
    coins: 290,
    cartsTotal: 1,
    shipsTotal: 2,
    herds: { chicken: 4, sheep: 4, cow: 2, donkey: 2, horse: 2 },
    herdReserveTargets: { chicken: 2, sheep: 2, cow: 2, donkey: 2, horse: 1 },
    stock: {
      highland_cod: 44,
      sea_bass: 28,
      salted_cod: 20,
      timber_log: 36,
      wool_fleece: 26,
      highland_salmon: 16,
      frostroot_seed: 10,
      winter_frostroot: 12,
      spiced_cider: 8,
      iron_ingot: 2,
      silver_ingot: 1,
      healing_salve: 2,
      wheat: 4,
      highland_cheese: 1,
      wild_hide: 3,
      root_stew: 2,
    },
    reserveTargets: {
      highland_cod: 12,
      sea_bass: 8,
      salted_cod: 6,
      timber_log: 14,
      wool_fleece: 10,
      highland_salmon: 6,
      frostroot_seed: 4,
      winter_frostroot: 4,
      spiced_cider: 4,
      iron_ingot: 10,
      silver_ingot: 6,
      healing_salve: 6,
      wheat: 14,
      highland_cheese: 6,
      wild_hide: 10,
      root_stew: 8,
    },
    production: [
      { itemId: 'highland_cod', amount: 6 },
      { itemId: 'sea_bass', amount: 4 },
      { itemId: 'timber_log', amount: 4 },
      { itemId: 'highland_salmon', amount: 2, everyCycles: 2 },
      { itemId: 'frostroot_seed', amount: 1, everyCycles: 2 },
      { itemId: 'winter_frostroot', amount: 2, everyCycles: 2 },
    ],
    refinements: [
      {
        inputs: [
          { itemId: 'highland_cod', amount: 1 },
          { itemId: 'timber_log', amount: 1 },
        ],
        output: { itemId: 'salted_cod', amount: 1 },
      },
    ],
    consumption: [
      { itemId: 'wheat', amount: 2 },
      { itemId: 'iron_ingot', amount: 1 },
      { itemId: 'wild_hide', amount: 1 },
      { itemId: 'salted_cod', amount: 1 },
      { itemId: 'healing_salve', amount: 1 },
    ],
  },
  ironhold: {
    coins: 300,
    cartsTotal: 2,
    herds: { chicken: 2, sheep: 2, cow: 1, donkey: 6, horse: 2 },
    herdReserveTargets: { chicken: 2, sheep: 2, cow: 2, donkey: 3, horse: 2 },
    stock: {
      rough_stone: 58,
      iron_ore: 48,
      silver_ore: 26,
      gold_ore: 16,
      iron_ingot: 24,
      silver_ingot: 14,
      gold_ingot: 8,
      timber_log: 6,
      wheat: 4,
      turnip: 3,
      root_stew: 2,
      wild_hide: 3,
      highland_cheese: 1,
      grilled_fish: 2,
      smoked_salmon: 1,
      herbal_poultice: 2,
      crystal_elixir: 0,
      autumn_pumpkin: 1,
      highland_apple: 1,
      wild_honey: 1,
    },
    reserveTargets: {
      rough_stone: 16,
      iron_ore: 14,
      silver_ore: 8,
      gold_ore: 6,
      iron_ingot: 8,
      silver_ingot: 4,
      gold_ingot: 2,
      timber_log: 16,
      wheat: 14,
      turnip: 10,
      root_stew: 8,
      wild_hide: 10,
      highland_cheese: 6,
      grilled_fish: 10,
      smoked_salmon: 8,
      herbal_poultice: 8,
      crystal_elixir: 4,
      autumn_pumpkin: 8,
      highland_apple: 8,
      wild_honey: 6,
    },
    production: [
      { itemId: 'rough_stone', amount: 6 },
      { itemId: 'iron_ore', amount: 5 },
      { itemId: 'silver_ore', amount: 3 },
      { itemId: 'gold_ore', amount: 2, everyCycles: 2 },
    ],
    refinements: [
      {
        inputs: [
          { itemId: 'iron_ore', amount: 2 },
          { itemId: 'timber_log', amount: 1 },
        ],
        output: { itemId: 'iron_ingot', amount: 1 },
      },
      {
        inputs: [
          { itemId: 'silver_ore', amount: 2 },
          { itemId: 'timber_log', amount: 1 },
        ],
        output: { itemId: 'silver_ingot', amount: 1 },
      },
      {
        inputs: [
          { itemId: 'gold_ore', amount: 2 },
          { itemId: 'timber_log', amount: 1 },
        ],
        output: { itemId: 'gold_ingot', amount: 1 },
      },
    ],
    consumption: [
      { itemId: 'wheat', amount: 2 },
      { itemId: 'turnip', amount: 1 },
      { itemId: 'root_stew', amount: 1 },
      { itemId: 'timber_log', amount: 2 },
      { itemId: 'wild_hide', amount: 1 },
      { itemId: 'rough_stone', amount: 2 },
      { itemId: 'herbal_poultice', amount: 1 },
    ],
  },
  thornwatch: {
    coins: 240,
    cartsTotal: 2,
    herds: { chicken: 2, sheep: 6, cow: 2, donkey: 2, horse: 6 },
    herdReserveTargets: { chicken: 2, sheep: 3, cow: 2, donkey: 2, horse: 3 },
    stock: {
      wild_hide: 52,
      raw_meat: 40,
      timber_log: 38,
      wool_fleece: 30,
      highland_crystal: 18,
      roasted_meat: 22,
      wheat: 4,
      rough_stone: 5,
      iron_ingot: 2,
      iron_ore: 3,
      root_stew: 2,
      fresh_milk: 1,
      pond_perch: 8,
      fish_chowder: 1,
      smoked_salmon: 1,
      healing_salve: 2,
      golden_pear: 1,
      sun_melon: 1,
      wild_honey: 2,
    },
    reserveTargets: {
      wild_hide: 14,
      raw_meat: 12,
      timber_log: 12,
      wool_fleece: 8,
      highland_crystal: 6,
      roasted_meat: 8,
      wheat: 14,
      rough_stone: 14,
      iron_ingot: 10,
      iron_ore: 10,
      root_stew: 8,
      fresh_milk: 6,
      pond_perch: 6,
      fish_chowder: 8,
      smoked_salmon: 6,
      healing_salve: 8,
      golden_pear: 6,
      sun_melon: 6,
      wild_honey: 6,
    },
    production: [
      { itemId: 'wild_hide', amount: 5 },
      { itemId: 'raw_meat', amount: 4 },
      { itemId: 'timber_log', amount: 4 },
      { itemId: 'highland_crystal', amount: 2, everyCycles: 2 },
    ],
    refinements: [
      {
        inputs: [
          { itemId: 'raw_meat', amount: 1 },
          { itemId: 'timber_log', amount: 1 },
        ],
        output: { itemId: 'roasted_meat', amount: 1 },
      },
    ],
    consumption: [
      { itemId: 'wheat', amount: 2 },
      { itemId: 'rough_stone', amount: 2 },
      { itemId: 'iron_ingot', amount: 1 },
      { itemId: 'iron_ore', amount: 1 },
      { itemId: 'roasted_meat', amount: 1 },
      { itemId: 'healing_salve', amount: 1 },
    ],
  },
};

export function createInitialCityEconomy(cityId: CityId): CityEconomyState {
  const tpl = CITY_ECONOMY_TEMPLATES[cityId];
  return {
    cityId,
    stock: { ...tpl.stock },
    reserveTargets: { ...tpl.reserveTargets },
    herds: { ...tpl.herds },
    herdReserveTargets: { ...tpl.herdReserveTargets },
    coins: tpl.coins,
    cartsTotal: tpl.cartsTotal,
    shipsTotal: tpl.shipsTotal ?? 0,
    cycleCount: 0,
  };
}

export function getCityHerd(city: CityEconomyState, species: LivestockSpecies): number {
  return Math.max(0, Math.floor(city.herds?.[species] ?? 0));
}

export function getCityHerdReserve(city: CityEconomyState, species: LivestockSpecies): number {
  return Math.max(0, Math.floor(city.herdReserveTargets?.[species] ?? 0));
}

export function getCityHerdAvailableForTrade(city: CityEconomyState, species: LivestockSpecies): number {
  return Math.max(0, getCityHerd(city, species) - getCityHerdReserve(city, species));
}

export function addCityHerd(city: CityEconomyState, species: LivestockSpecies, count: number): number {
  if (count <= 0) return 0;
  const cur = getCityHerd(city, species);
  const next = Math.min(MAX_CITY_HERD_PER_SPECIES, cur + Math.floor(count));
  city.herds[species] = next;
  return next - cur;
}

export function takeCityHerd(city: CityEconomyState, species: LivestockSpecies, count: number): number {
  if (count <= 0) return 0;
  const cur = getCityHerd(city, species);
  const taken = Math.min(cur, Math.floor(count));
  city.herds[species] = cur - taken;
  return taken;
}

export function getCityStock(city: CityEconomyState, itemId: ItemId): number {
  return Math.max(0, Math.floor(city.stock[itemId] ?? 0));
}

export function getCityReserve(city: CityEconomyState, itemId: ItemId): number {
  return Math.max(0, Math.floor(city.reserveTargets[itemId] ?? 0));
}

export function getCityAvailableForTrade(city: CityEconomyState, itemId: ItemId): number {
  return Math.max(0, getCityStock(city, itemId) - getCityReserve(city, itemId));
}

export function getCityShortfall(city: CityEconomyState, itemId: ItemId): number {
  return Math.max(0, getCityReserve(city, itemId) - getCityStock(city, itemId));
}

export function addCityStock(city: CityEconomyState, itemId: ItemId, amount: number): void {
  if (amount <= 0) return;
  const next = Math.min(MAX_CITY_STOCK_PER_ITEM, getCityStock(city, itemId) + Math.floor(amount));
  city.stock[itemId] = next;
}

export function takeCityStock(city: CityEconomyState, itemId: ItemId, amount: number): number {
  if (amount <= 0) return 0;
  const cur = getCityStock(city, itemId);
  const taken = Math.min(cur, Math.floor(amount));
  city.stock[itemId] = cur - taken;
  return taken;
}

/**
 * Advances real production, herd-driven produce, input-gated refinement, consumption,
 * feed-gated herd breeding, and dynamic cart construction for every city economy.
 * Refinements ONLY run when all real input items are present in `city.stock`.
 */
export function tickCityEconomyCycle(cities: Iterable<CityEconomyState>): string[] {
  const notices: string[] = [];
  for (const city of cities) {
    const tpl = CITY_ECONOMY_TEMPLATES[city.cityId];
    if (!tpl) continue;
    city.cycleCount += 1;

    // 1. Primary production
    for (const prod of tpl.production) {
      if (prod.everyCycles && city.cycleCount % prod.everyCycles !== 0) continue;
      addCityStock(city, prod.itemId, prod.amount);
    }

    // 1b. Real herd-driven produce (runs before refinements so cows' fresh_milk feeds cheese pressing)
    const chickens = getCityHerd(city, 'chicken');
    if (chickens >= 1) addCityStock(city, 'fresh_egg', Math.min(4, Math.ceil(chickens / 2)));
    const sheep = getCityHerd(city, 'sheep');
    if (sheep >= 1) addCityStock(city, 'wool_fleece', Math.min(4, Math.ceil(sheep / 2)));
    const cows = getCityHerd(city, 'cow');
    if (cows >= 1) addCityStock(city, 'fresh_milk', Math.min(3, Math.ceil(cows / 2)));

    // 2. Real input-gated refinement (e.g. Iron Ore + Timber -> Iron Ingot, Fresh Milk -> Cheese)
    for (const ref of tpl.refinements) {
      const canRun = ref.inputs.every((inp) => getCityStock(city, inp.itemId) >= inp.amount);
      if (!canRun) continue;
      for (const inp of ref.inputs) {
        takeCityStock(city, inp.itemId, inp.amount);
      }
      addCityStock(city, ref.output.itemId, ref.output.amount);
    }

    // 3. Real local consumption (creates ongoing need & demand pressure!)
    for (const cons of tpl.consumption) {
      takeCityStock(city, cons.itemId, cons.amount);
    }

    // 4. Feed-gated city herd breeding (every 3 cycles, at most 1 species per city)
    if (city.cycleCount % 3 === 0) {
      const candidates = CITY_LIVESTOCK_SPECIES.map((species) => {
        const herd = getCityHerd(city, species);
        const reserve = getCityHerdReserve(city, species);
        return { species, herd, reserve, surplus: herd - reserve };
      })
        .filter((c) => c.herd >= 2 && c.herd < MAX_CITY_HERD_PER_SPECIES)
        .sort((a, b) => a.surplus - b.surplus);
      if (candidates.length > 0) {
        let fed = false;
        if (getCityStock(city, 'animal_feed') >= 1) {
          takeCityStock(city, 'animal_feed', 1);
          fed = true;
        } else if (getCityStock(city, 'wheat') >= 2) {
          takeCityStock(city, 'wheat', 2);
          fed = true;
        }
        if (fed) {
          addCityHerd(city, candidates[0].species, 1);
        }
      }
    }

    // 5. Dynamic cart fleet construction from real surplus materials, coins, and draft animals
    if (city.cycleCount % 2 === 0 && city.cartsTotal < MAX_CITY_CARTS) {
      const draftTotal = getCityHerd(city, 'donkey') + getCityHerd(city, 'horse');
      if (
        draftTotal >= city.cartsTotal + 1 &&
        city.coins >= 120 &&
        getCityStock(city, 'timber_log') >= CITY_CART_BUILD_COST.timber_log + 4 &&
        getCityStock(city, 'iron_ingot') >= CITY_CART_BUILD_COST.iron_ingot &&
        getCityStock(city, 'wild_hide') >= CITY_CART_BUILD_COST.wild_hide
      ) {
        takeCityStock(city, 'timber_log', CITY_CART_BUILD_COST.timber_log);
        takeCityStock(city, 'iron_ingot', CITY_CART_BUILD_COST.iron_ingot);
        takeCityStock(city, 'wild_hide', CITY_CART_BUILD_COST.wild_hide);
        city.coins -= CITY_CART_BUILD_COST.coins;
        city.cartsTotal += 1;
        const label = city.cityId.charAt(0).toUpperCase() + city.cityId.slice(1);
        notices.push(`${label} constructed Trade Cart #${city.cartsTotal} from surplus timber, iron, and hides.`);
      }
    }

    // 5b. Dynamic coastal ship fleet construction from real surplus materials & coins
    const shipsTotal = city.shipsTotal ?? 0;
    if ((tpl.shipsTotal ?? 0) > 0 && city.cycleCount % 3 === 0 && shipsTotal < MAX_CITY_SHIPS) {
      if (
        city.coins >= 160 &&
        getCityStock(city, 'timber_log') >= CITY_SHIP_BUILD_COST.timber_log + 6 &&
        getCityStock(city, 'iron_ingot') >= CITY_SHIP_BUILD_COST.iron_ingot &&
        getCityStock(city, 'wool_fleece') >= CITY_SHIP_BUILD_COST.wool_fleece
      ) {
        takeCityStock(city, 'timber_log', CITY_SHIP_BUILD_COST.timber_log);
        takeCityStock(city, 'iron_ingot', CITY_SHIP_BUILD_COST.iron_ingot);
        takeCityStock(city, 'wool_fleece', CITY_SHIP_BUILD_COST.wool_fleece);
        city.coins -= CITY_SHIP_BUILD_COST.coins;
        city.shipsTotal = shipsTotal + 1;
        const label = city.cityId.charAt(0).toUpperCase() + city.cityId.slice(1);
        notices.push(`${label} launched Merchant Ship #${city.shipsTotal} from its coastal shipyard!`);
      }
    }

    // Gentle civic coin circulation so cities stay liquid without printing runaway wealth
    if (city.coins < 120) {
      city.coins = Math.min(180, city.coins + 8);
    } else if (city.coins < 400) {
      city.coins += 2;
    }
  }
  return notices;
}

export function getRequestRemaining(req: MarketRequest): number {
  return Math.max(0, req.quantityRequested - req.quantityFulfilled - req.quantityInTransit);
}

export function getPlayerBuyRequestRemaining(req: PlayerBuyRequest): number {
  return Math.max(0, req.quantityRequested - req.quantityFulfilled - req.quantityInTransit);
}

/**
 * Inspects every real input-gated refinement recipe for a city and reports any that are
 * currently stalled due to missing real inputs (e.g. Ironhold smelting stalled without Timber).
 */
export function getCityBottlenecks(city: CityEconomyState): CityBottleneck[] {
  const tpl = CITY_ECONOMY_TEMPLATES[city.cityId];
  if (!tpl) return [];
  const bottlenecks: CityBottleneck[] = [];
  for (const ref of tpl.refinements) {
    const missingInputs: Array<{ itemId: ItemId; have: number; need: number }> = [];
    for (const inp of ref.inputs) {
      const have = getCityStock(city, inp.itemId);
      if (have < inp.amount) {
        missingInputs.push({ itemId: inp.itemId, have, need: inp.amount });
      }
    }
    if (missingInputs.length > 0) {
      bottlenecks.push({
        cityId: city.cityId,
        outputItemId: ref.output.itemId,
        missingInputs,
      });
    }
  }
  return bottlenecks;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function classifyScarcityLabel(mult: number): ScarcityLabel {
  if (mult <= 0.62) return 'Vast Surplus';
  if (mult <= 0.88) return 'Abundant';
  if (mult <= 1.22) return 'Balanced';
  if (mult <= 1.65) return 'Tight';
  if (mult <= 2.2) return 'Scarce';
  return 'Critical';
}

/**
 * Pure scarcity-based unit fee calculation (ZERO rarity weighting!).
 * Two completely different items with identical stock, reserve, and regional demand
 * produce the EXACT same unit fee.
 */
export function computeScarcityQuote(
  itemId: ItemId,
  targetCity: CityEconomyState,
  allCities: readonly CityEconomyState[],
  openRequests: readonly MarketRequest[],
  playerMarketStock: Partial<Record<ItemId, number>>,
  mode: 'buy_from_city' | 'sell_to_city',
  discountBonus = 0,
): ScarcityQuote {
  const stock = getCityStock(targetCity, itemId);
  const reserve = getCityReserve(targetCity, itemId);
  const surplus = Math.max(0, stock - reserve);

  let localMult: number;
  if (mode === 'buy_from_city') {
    if (surplus >= 30) localMult = 0.5;
    else if (surplus >= 15) localMult = 0.8;
    else if (surplus >= 6) localMult = 1.1;
    else if (surplus >= 1) localMult = 1.6 + (6 - surplus) * 0.08;
    else {
      // Below reserve or out of stock
      const deficitRatio = reserve > 0 ? clamp((reserve - stock) / reserve, 0, 1) : 1;
      localMult = 1.5 + deficitRatio * 1.3;
    }
  } else {
    // Selling to target city: higher payout when city is short of this item
    if (stock < reserve) {
      const deficitRatio = reserve > 0 ? clamp((reserve - stock) / reserve, 0, 1) : 1;
      localMult = 1.5 + deficitRatio * 1.3;
    } else if (surplus >= 30) {
      localMult = 0.5;
    } else if (surplus >= 15) {
      localMult = 0.8;
    } else if (surplus >= 6) {
      localMult = 1.1;
    } else {
      localMult = 1.45;
    }
  }

  let regionalSurplus = Math.max(0, Math.floor(playerMarketStock[itemId] ?? 0));
  for (const c of allCities) {
    regionalSurplus += getCityAvailableForTrade(c, itemId);
  }
  let regionalDemand = 0;
  for (const r of openRequests) {
    if (r.status === 'open' && r.itemId === itemId) {
      regionalDemand += getRequestRemaining(r);
    }
  }

  const regionalMult = Math.sqrt(clamp((regionalDemand + 4) / (regionalSurplus + 4), 0.65, 2.25));
  const rawMult = clamp(localMult * regionalMult, 0.35, 4.2);
  const effectiveMult =
    mode === 'buy_from_city'
      ? Math.max(0.35, rawMult * Math.max(0.55, 1 - Math.max(0, discountBonus)))
      : rawMult * (1 + Math.max(0, discountBonus) * 0.25);

  const unitFee = Math.max(1, Math.round(BASE_SCARCITY_UNIT_FEE * effectiveMult));
  const scarcityLabel = classifyScarcityLabel(rawMult);

  const explanation =
    mode === 'buy_from_city'
      ? `Local surplus: ${surplus} (stock ${stock} / reserve ${reserve}) · Regional surplus: ${regionalSurplus} vs demand: ${regionalDemand}`
      : `City stock: ${stock} / reserve ${reserve} · Regional surplus: ${regionalSurplus} vs demand: ${regionalDemand}`;

  return {
    unitFee,
    scarcityLabel,
    scarcityMult: Math.round(rawMult * 100) / 100,
    regionalSurplus,
    regionalDemand,
    explanation,
  };
}

/**
 * Pure scarcity-based unit Coin fee for buying or selling city livestock (ZERO rarity weighting!).
 * Two different species with identical herd/reserve and regional supply/demand produce the exact same fee.
 */
export function computeLivestockScarcityQuote(
  species: LivestockSpecies,
  targetCity: CityEconomyState,
  allCities: readonly CityEconomyState[],
  mode: 'buy_from_city' | 'sell_to_city',
  discountBonus = 0,
): ScarcityQuote {
  const herd = getCityHerd(targetCity, species);
  const reserve = getCityHerdReserve(targetCity, species);
  const surplus = Math.max(0, herd - reserve);

  let localMult: number;
  if (mode === 'buy_from_city') {
    if (surplus >= 5) localMult = 0.65;
    else if (surplus >= 3) localMult = 0.85;
    else if (surplus >= 2) localMult = 1.05;
    else if (surplus === 1) localMult = 1.35;
    else localMult = 1.8;
  } else {
    if (herd < reserve) {
      const deficitRatio = reserve > 0 ? clamp((reserve - herd) / reserve, 0, 1) : 1;
      localMult = 1.55 + deficitRatio * 0.85;
    } else if (surplus === 0) {
      localMult = 1.25;
    } else if (surplus <= 2) {
      localMult = 0.95;
    } else if (surplus <= 4) {
      localMult = 0.75;
    } else {
      localMult = 0.55;
    }
  }

  let regionalSurplus = 0;
  let regionalDemand = 0;
  for (const c of allCities) {
    regionalSurplus += getCityHerdAvailableForTrade(c, species);
    regionalDemand += Math.max(0, getCityHerdReserve(c, species) - getCityHerd(c, species));
  }

  const regionalMult = Math.sqrt(clamp((regionalDemand + 3) / (regionalSurplus + 3), 0.7, 1.9));
  const rawMult = clamp(localMult * regionalMult, 0.4, 3.6);
  const effectiveMult =
    mode === 'buy_from_city'
      ? Math.max(0.4, rawMult * Math.max(0.55, 1 - Math.max(0, discountBonus)))
      : rawMult * (1 + Math.max(0, discountBonus) * 0.25);

  const unitFee = Math.max(1, Math.round(BASE_LIVESTOCK_SCARCITY_FEE * effectiveMult));
  const scarcityLabel = classifyScarcityLabel(rawMult);

  const explanation =
    mode === 'buy_from_city'
      ? `Herd: ${herd}/${reserve} (${surplus} surplus) · Regional surplus: ${regionalSurplus} vs demand: ${regionalDemand}`
      : `City herd: ${herd}/${reserve} · Regional surplus: ${regionalSurplus} vs demand: ${regionalDemand}`;

  return {
    unitFee,
    scarcityLabel,
    scarcityMult: Math.round(rawMult * 100) / 100,
    regionalSurplus,
    regionalDemand,
    explanation,
  };
}

/**
 * Smart real-logistics planner for outgoing village trade carts.
 *
 * Rules:
 *  - Requires at least 1 idle built Trade Cart.
 *  - If 0 Horses & 0 Donkeys are available, allocates 1 cart pushed by hand by the NPC
 *    (cap 10, speed 0.72x).
 *  - Otherwise picks the minimum number of built carts and exact right number of
 *    Donkeys (30 cap, 1.15x, preferred when remaining cargo > 20) and Horses (20 cap, 1.50x).
 *  - Never hitches extra unused animals.
 */
export function planCaravanLogistics(
  desiredQty: number,
  availableInMarketChest: number,
  idleCartIds: readonly string[],
  availableDonkeyIds: readonly string[],
  availableHorseIds: readonly string[],
): LogisticsPlan {
  if (idleCartIds.length === 0) {
    return { ok: false, reason: 'Build a Trade Cart (B Build Menu) first!' };
  }
  const target = Math.min(Math.floor(desiredQty), Math.floor(availableInMarketChest));
  if (target <= 0) {
    return { ok: false, reason: 'No matching cargo available in your Market Chest!' };
  }

  // No draft animals available -> NPC pushes 1 cart themselves!
  if (availableDonkeyIds.length === 0 && availableHorseIds.length === 0) {
    const totalLoad = Math.min(target, HAND_PUSH_CART_CAPACITY);
    return {
      ok: true,
      totalLoad,
      cartIds: [idleCartIds[0]],
      donkeyIds: [],
      horseIds: [],
      handPushed: true,
      speedMult: HAND_PUSH_SPEED_MULT,
      summary: `1 Cart · NPC Hand-Pushed (${totalLoad}/${HAND_PUSH_CART_CAPACITY} · ${HAND_PUSH_SPEED_MULT.toFixed(2)}×)`,
    };
  }

  const cartIds: string[] = [];
  const donkeyIds: string[] = [];
  const horseIds: string[] = [];
  let remaining = target;
  let speedSum = 0;
  let freeCartIdx = 0;
  let freeDonkeyIdx = 0;
  let freeHorseIdx = 0;

  while (remaining > 0 && freeCartIdx < idleCartIds.length) {
    const hasDonkey = freeDonkeyIdx < availableDonkeyIds.length;
    const hasHorse = freeHorseIdx < availableHorseIds.length;

    if (hasDonkey && (remaining > HORSE_CART_CAPACITY || !hasHorse)) {
      cartIds.push(idleCartIds[freeCartIdx++]);
      donkeyIds.push(availableDonkeyIds[freeDonkeyIdx++]);
      remaining -= Math.min(remaining, DONKEY_CART_CAPACITY);
      speedSum += DONKEY_SPEED_MULT;
    } else if (hasHorse) {
      cartIds.push(idleCartIds[freeCartIdx++]);
      horseIds.push(availableHorseIds[freeHorseIdx++]);
      remaining -= Math.min(remaining, HORSE_CART_CAPACITY);
      speedSum += HORSE_SPEED_MULT;
    } else {
      // Animals exhausted, load one final hand-pushed cart if cargo remains
      cartIds.push(idleCartIds[freeCartIdx++]);
      remaining -= Math.min(remaining, HAND_PUSH_CART_CAPACITY);
      speedSum += HAND_PUSH_SPEED_MULT;
      break;
    }
  }

  const totalLoad = target - remaining;
  const avgSpeed = cartIds.length > 0 ? Math.round((speedSum / cartIds.length) * 100) / 100 : 1;
  const parts: string[] = [`${cartIds.length} Cart${cartIds.length === 1 ? '' : 's'}`];
  if (donkeyIds.length > 0) parts.push(`${donkeyIds.length} Donkey${donkeyIds.length === 1 ? '' : 's'}`);
  if (horseIds.length > 0) parts.push(`${horseIds.length} Horse${horseIds.length === 1 ? '' : 's'}`);
  const handCount = cartIds.length - donkeyIds.length - horseIds.length;
  if (handCount > 0) parts.push('Hand-Pushed');

  return {
    ok: true,
    totalLoad,
    cartIds,
    donkeyIds,
    horseIds,
    handPushed: donkeyIds.length === 0 && horseIds.length === 0,
    speedMult: avgSpeed,
    summary: `${parts.join(' · ')} (${totalLoad} load · ${avgSpeed.toFixed(2)}×)`,
  };
}

/**
 * Packs a list of candidate mixed-cargo request entries into `maxCapacity`,
 * preserving order across item types so one Donkey/Horse cart can carry multiple requested items.
 */
export function planMixedCargoManifest(
  entries: readonly CargoManifestEntry[],
  maxCapacity: number,
): { packed: CargoManifestEntry[]; totalPacked: number } {
  const packed: CargoManifestEntry[] = [];
  let remainingCap = Math.max(0, Math.floor(maxCapacity));
  let totalPacked = 0;
  for (const e of entries) {
    if (remainingCap <= 0) break;
    const take = Math.min(remainingCap, Math.max(0, Math.floor(e.count)));
    if (take <= 0) continue;
    packed.push({ requestId: e.requestId, itemId: e.itemId, count: take });
    remainingCap -= take;
    totalPacked += take;
  }
  return { packed, totalPacked };
}

/**
 * Splits a manifest across multiple simultaneous hand-pushed batches (10 cap each, 0.72x speed)
 * when 0 draft animals are available and multiple built Trade Carts + idle NPCs exist!
 * When at least 1 Donkey or Horse is available, keeps everything together in 1 smart hitched batch.
 */
export function computeOrderBatchPlan(
  entries: readonly CargoManifestEntry[],
  idleCartIds: readonly string[],
  availableDonkeyIds: readonly string[],
  availableHorseIds: readonly string[],
  maxHandPushers = 1,
): {
  ok: boolean;
  reason?: string;
  batches: Array<{ items: CargoManifestEntry[]; totalLoad: number; handPushed: boolean; speedMult: number }>;
  summary: string;
} {
  if (idleCartIds.length === 0) {
    return { ok: false, reason: 'Build a Trade Cart (B Build Menu) first!', batches: [] , summary: 'Build a Trade Cart first!' };
  }
  const totalDesired = entries.reduce((sum, e) => sum + Math.max(0, Math.floor(e.count)), 0);
  if (totalDesired <= 0) {
    return { ok: false, reason: 'No matching cargo available in your Market Chest!', batches: [], summary: 'Stock Market Chest first!' };
  }

  // Animals available -> 1 smart hitched caravan batch using minimum carts & exact animals needed
  if (availableDonkeyIds.length > 0 || availableHorseIds.length > 0) {
    const plan = planCaravanLogistics(totalDesired, totalDesired, idleCartIds, availableDonkeyIds, availableHorseIds);
    if (!plan.ok) return { ok: false, reason: plan.reason, batches: [], summary: plan.reason };
    const { packed, totalPacked } = planMixedCargoManifest(entries, plan.totalLoad);
    return {
      ok: true,
      batches: [{ items: packed, totalLoad: totalPacked, handPushed: plan.handPushed, speedMult: plan.speedMult }],
      summary: plan.summary,
    };
  }

  // 0 animals available -> split across up to min(idleCarts, maxHandPushers) simultaneous hand-pushed NPCs!
  const maxBatches = Math.min(idleCartIds.length, Math.max(1, Math.floor(maxHandPushers)));
  const pool = entries.map((e) => ({ ...e }));
  const batches: Array<{ items: CargoManifestEntry[]; totalLoad: number; handPushed: boolean; speedMult: number }> = [];

  for (let b = 0; b < maxBatches; b++) {
    const { packed, totalPacked } = planMixedCargoManifest(pool, HAND_PUSH_CART_CAPACITY);
    if (totalPacked <= 0) break;
    batches.push({
      items: packed,
      totalLoad: totalPacked,
      handPushed: true,
      speedMult: HAND_PUSH_SPEED_MULT,
    });
    for (const p of packed) {
      const target = pool.find((x) => x.requestId === p.requestId && x.itemId === p.itemId);
      if (target) target.count -= p.count;
    }
  }

  if (batches.length === 0) {
    return { ok: false, reason: 'No matching cargo available in your Market Chest!', batches: [], summary: 'Stock Market Chest first!' };
  }
  const grandTotal = batches.reduce((s, b) => s + b.totalLoad, 0);
  const summary =
    batches.length === 1
      ? `1 Cart · NPC Hand-Pushed (${grandTotal}/${HAND_PUSH_CART_CAPACITY} · ${HAND_PUSH_SPEED_MULT.toFixed(2)}×)`
      : `${batches.length} NPCs × 1 Hand-Pushed Cart (${grandTotal} load · ${HAND_PUSH_SPEED_MULT.toFixed(2)}×)`;
  return { ok: true, batches, summary };
}

/**
 * Builds a smooth curved 9-point route directly between two Neighboring City plazas
 * so NPC cities send real physical caravans to one another along the Highland roads.
 */
export function buildInterCityRoute(
  fromCity: NeighborCitySpec,
  toCity: NeighborCitySpec,
  seedSalt = 17,
): TilePoint[] {
  const startTx = fromCity.centerTx;
  const startTy = fromCity.centerTy + 4.0;
  const endTx = toCity.centerTx;
  const endTy = toCity.centerTy + 4.0;

  const dx = endTx - startTx;
  const dy = endTy - startTy;
  const len = Math.max(0.01, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  const bend = (((seedSalt + fromCity.centerTx + toCity.centerTy) % 13) - 6) * 0.7;

  const pts: TilePoint[] = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const arch = Math.sin(t * Math.PI) * bend;
    pts.push({
      tx: Math.round((startTx + dx * t + nx * arch) * 10) / 10,
      ty: Math.round((startTy + dy * t + ny * arch) * 10) / 10,
    });
  }
  return pts;
}
