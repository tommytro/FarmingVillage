import type { FacingDir } from '../art/playerSprites';
import type { PlayerInventory } from './inventory';
import { getItemDef, type ItemId } from './items';
import { TOWN_CENTER_TX, TOWN_CENTER_TY, type StorageManager } from './storage';
import type { CityId, NeighborCitySpec, TilePoint } from './worldgen/types';

/**
 * Pure TypeScript Neighboring Cities, Diplomacy, Barter Trade & Physical Caravans (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Confirmed Design Pillars:
 *  - Neighboring cities start `neutral` and shift `friendly`/`allied` or `hostile` via player actions.
 *  - Barter-based specialty trades per city with Friendly (-15%) and Allied (-25%) discounts.
 *  - Diplomatic gifts (incl. Peace Reparations for Hostile cities), Allied Vanguard reinforcements & supply tributes.
 *  - Physical trade caravans travel curved dirt highways from cities to our village edge — welcome them to trade,
 *    or ambush them for loot at a severe -45 standing penalty (triggering Rival City Warband raids!).
 */

export type DiplomaticStance = 'hostile' | 'neutral' | 'friendly' | 'allied';

export interface TradeOfferDef {
  readonly id: string;
  readonly giveItem: ItemId;
  readonly giveCount: number;
  readonly receiveItem: ItemId;
  readonly receiveCount: number;
  readonly standingGain: number;
  readonly minStance?: 'neutral' | 'friendly' | 'allied';
  readonly label: string;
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
  route: readonly TilePoint[];
  routeIndex: number;
  parkTimerSec: number;
  walkPhase: number;
  cargo: Array<{ itemId: ItemId; count: number }>;
  escortedBonusAwarded: boolean;
}

export interface DiplomacyEvent {
  type:
    | 'stance_changed'
    | 'caravan_arrived'
    | 'caravan_departed'
    | 'allied_tribute'
    | 'caravan_ambushed'
    | 'allied_reinforcements';
  cityId: CityId;
  cityName: string;
  message: string;
  drops?: Array<{ itemId: ItemId; count: number }>;
  tx?: number;
  ty?: number;
}

export interface DiplomacySaveState {
  cities: CityDiplomacyState[];
  caravans: ActiveCaravan[];
  caravanSpawnTimerSec: number;
  nextCaravanCounter: number;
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

export function getEffectiveGiveCount(
  offer: TradeOfferDef,
  stance: DiplomaticStance,
  settlementDiscountBonus = 0,
): number {
  const baseMult = stance === 'allied' ? 0.75 : stance === 'friendly' ? 0.85 : 1.0;
  const finalMult = Math.max(0.55, baseMult - Math.max(0, settlementDiscountBonus));
  return Math.max(1, Math.round(offer.giveCount * finalMult));
}

export const DIPLOMATIC_GIFTS: readonly DiplomaticGiftDef[] = [
  { id: 'timber_gift', label: 'Send Timber Tribute', itemId: 'timber_log', count: 8, standingGain: 14 },
  { id: 'ingot_gift', label: 'Gift Forged Iron', itemId: 'iron_ingot', count: 3, standingGain: 22 },
  { id: 'gold_gift', label: 'Offer Gold Envoy Gift', itemId: 'gold_ingot', count: 1, standingGain: 32 },
];

export const CITY_TRADE_OFFERS: Record<CityId, readonly TradeOfferDef[]> = {
  oakhaven: [
    {
      id: 'oak-turnip-seeds',
      giveItem: 'timber_log',
      giveCount: 6,
      receiveItem: 'turnip_seed',
      receiveCount: 6,
      standingGain: 5,
      label: 'Market Seed Bundle',
    },
    {
      id: 'oak-wheat-seeds',
      giveItem: 'rough_stone',
      giveCount: 6,
      receiveItem: 'wheat_seed',
      receiveCount: 4,
      standingGain: 5,
      label: 'Grain Sacks',
    },
    {
      id: 'oak-stew',
      giveItem: 'iron_ore',
      giveCount: 4,
      receiveItem: 'root_stew',
      receiveCount: 3,
      standingGain: 6,
      label: 'Innkeeper Stew',
    },
    {
      id: 'oak-tarts',
      giveItem: 'wild_hide',
      giveCount: 4,
      receiveItem: 'berry_tart',
      receiveCount: 4,
      standingGain: 7,
      label: 'Baker Berry Tarts',
    },
  ],
  ironhold: [
    {
      id: 'iron-ingots',
      giveItem: 'timber_log',
      giveCount: 10,
      receiveItem: 'iron_ingot',
      receiveCount: 2,
      standingGain: 6,
      label: 'Smelted Iron Bars',
    },
    {
      id: 'iron-ore-grain',
      giveItem: 'wheat',
      giveCount: 6,
      receiveItem: 'iron_ore',
      receiveCount: 4,
      standingGain: 5,
      label: 'Quarry Ore Exchange',
    },
    {
      id: 'iron-silver',
      giveItem: 'roasted_meat',
      giveCount: 3,
      receiveItem: 'silver_ingot',
      receiveCount: 2,
      standingGain: 8,
      label: 'Refined Silver',
    },
    {
      id: 'iron-gold',
      giveItem: 'highland_crystal',
      giveCount: 2,
      receiveItem: 'gold_ingot',
      receiveCount: 1,
      standingGain: 10,
      minStance: 'friendly',
      label: 'Masterwork Gold Bar',
    },
  ],
  thornwatch: [
    {
      id: 'thorn-hides',
      giveItem: 'turnip',
      giveCount: 6,
      receiveItem: 'wild_hide',
      receiveCount: 4,
      standingGain: 5,
      label: 'Cured Ranger Pelts',
    },
    {
      id: 'thorn-meat',
      giveItem: 'rough_stone',
      giveCount: 6,
      receiveItem: 'raw_meat',
      receiveCount: 4,
      standingGain: 5,
      label: 'Hunter Game Cuts',
    },
    {
      id: 'thorn-crystals',
      giveItem: 'iron_ingot',
      giveCount: 3,
      receiveItem: 'highland_crystal',
      receiveCount: 2,
      standingGain: 8,
      label: 'Outpost Crystals',
    },
    {
      id: 'thorn-silver-sword',
      giveItem: 'gold_ingot',
      giveCount: 2,
      receiveItem: 'silver_sword',
      receiveCount: 1,
      standingGain: 12,
      minStance: 'allied',
      label: 'Warden Silver Blade',
    },
  ],
};

const CARAVAN_CARGO_TABLE: Record<CityId, ReadonlyArray<{ itemId: ItemId; count: number }>> = {
  oakhaven: [
    { itemId: 'turnip_seed', count: 5 },
    { itemId: 'wheat_seed', count: 4 },
    { itemId: 'root_stew', count: 2 },
  ],
  ironhold: [
    { itemId: 'iron_ingot', count: 3 },
    { itemId: 'iron_ore', count: 8 },
    { itemId: 'rough_stone', count: 10 },
  ],
  thornwatch: [
    { itemId: 'wild_hide', count: 6 },
    { itemId: 'roasted_meat', count: 3 },
    { itemId: 'highland_crystal', count: 1 },
  ],
};

const CARAVAN_SPAWN_INTERVAL_SEC = 115;
const CARAVAN_PARK_DURATION_SEC = 45;
const CARAVAN_SPEED_TILES_PER_SEC = 2.3;
const ALLIED_AID_COOLDOWN_SEC = 180;
const ALLIED_TRIBUTE_INTERVAL_SEC = 180;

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
  readonly caravans: ActiveCaravan[] = [];
  private caravanSpawnTimerSec = 55;
  private nextCaravanCounter = 1;
  private readonly listeners = new Set<() => void>();

  constructor(cities: readonly NeighborCitySpec[] = []) {
    this.reset(cities);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  setCities(cities: readonly NeighborCitySpec[]): void {
    this.citySpecs = cities;
    for (const c of cities) {
      if (!this.states.has(c.id)) {
        this.states.set(c.id, {
          id: c.id,
          standing: 0,
          tradesCompleted: 0,
          caravansWelcomed: 0,
          caravansAmbushed: 0,
          alliedAidCooldownSec: 0,
          tributeTimerSec: ALLIED_TRIBUTE_INTERVAL_SEC,
        });
      }
    }
    this.emit();
  }

  reset(cities?: readonly NeighborCitySpec[]): void {
    if (cities) this.citySpecs = cities;
    this.states.clear();
    this.caravans.length = 0;
    this.caravanSpawnTimerSec = 55;
    this.nextCaravanCounter = 1;
    for (const c of this.citySpecs) {
      this.states.set(c.id, {
        id: c.id,
        standing: 0,
        tradesCompleted: 0,
        caravansWelcomed: 0,
        caravansAmbushed: 0,
        alliedAidCooldownSec: 0,
        tributeTimerSec: ALLIED_TRIBUTE_INTERVAL_SEC,
      });
    }
    this.emit();
  }

  getCitySpecs(): readonly NeighborCitySpec[] {
    return this.citySpecs;
  }

  getCitySpec(cityId: CityId): NeighborCitySpec | undefined {
    return this.citySpecs.find((c) => c.id === cityId);
  }

  getCityState(cityId: CityId): CityDiplomacyState {
    const existing = this.states.get(cityId);
    if (existing) return existing;
    const created: CityDiplomacyState = {
      id: cityId,
      standing: 0,
      tradesCompleted: 0,
      caravansWelcomed: 0,
      caravansAmbushed: 0,
      alliedAidCooldownSec: 0,
      tributeTimerSec: ALLIED_TRIBUTE_INTERVAL_SEC,
    };
    this.states.set(cityId, created);
    return created;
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

  executeBarterTrade(
    cityId: CityId,
    offerId: string,
    inventory: PlayerInventory,
    storage: StorageManager,
    inTown: boolean,
    settlementDiscountBonus = 0,
  ): { ok: boolean; message: string; stanceChanged?: { oldStance: DiplomaticStance; newStance: DiplomaticStance } } {
    const spec = this.getCitySpec(cityId);
    const cityName = spec?.name ?? cityId;
    const st = this.getCityState(cityId);
    const stance = getStanceFromStanding(st.standing);
    if (stance === 'hostile') {
      return { ok: false, message: `${cityName} is Hostile! Send Gifts/Reparations to restore peace before trading.` };
    }
    const offer = CITY_TRADE_OFFERS[cityId].find((o) => o.id === offerId);
    if (!offer) return { ok: false, message: 'Trade offer unavailable.' };

    if (offer.minStance && STANCE_RANK[stance] < STANCE_RANK[offer.minStance]) {
      return { ok: false, message: `Requires ${offer.minStance.toUpperCase()} standing with ${cityName}.` };
    }

    const giveCount = getEffectiveGiveCount(offer, stance, settlementDiscountBonus);
    const have = storage.getAvailableCount(offer.giveItem, inventory, inTown);
    if (have < giveCount) {
      return {
        ok: false,
        message: `Need ${giveCount}× ${getItemDef(offer.giveItem).name} (have ${have}).`,
      };
    }

    storage.consumeAvailable(offer.giveItem, giveCount, inventory, inTown);
    const leftover = inventory.addItem(offer.receiveItem, offer.receiveCount);
    if (leftover > 0 && inTown) {
      storage.addItemToTownChests(offer.receiveItem, leftover);
    }

    st.tradesCompleted++;
    const change = this.adjustStanding(cityId, offer.standingGain);
    const recName = getItemDef(offer.receiveItem).name;
    const msg =
      change.oldStance !== change.newStance
        ? `Traded with ${cityName} for ${offer.receiveCount}× ${recName}! Stance is now ${change.newStance.toUpperCase()}!`
        : `Traded with ${cityName}: +${offer.receiveCount}× ${recName} (+${offer.standingGain} Standing).`;
    return {
      ok: true,
      message: msg,
      stanceChanged: change.oldStance !== change.newStance ? { oldStance: change.oldStance, newStance: change.newStance } : undefined,
    };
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
    const st = this.getCityState(cityId);
    if (getStanceFromStanding(st.standing) !== 'allied') {
      return { ok: false, message: `Requires ALLIED standing (60+) with ${cityName}.` };
    }
    if (st.alliedAidCooldownSec > 0) {
      return { ok: false, message: `Allied aid ready in ${Math.ceil(st.alliedAidCooldownSec)}s.` };
    }
    st.alliedAidCooldownSec = ALLIED_AID_COOLDOWN_SEC;
    if (raidActive) {
      this.emit();
      return {
        ok: true,
        mode: 'reinforcements',
        message: `${cityName} dispatched 2 Allied Vanguard Guards to defend your village!`,
      };
    }
    const gift: Array<[ItemId, number]> = [
      ['timber_log', 6],
      ['rough_stone', 4],
      ['iron_ingot', 2],
    ];
    for (const [itemId, count] of gift) {
      const left = inTown ? storage.addItemToTownChests(itemId, count) : count;
      if (left > 0) inventory.addItem(itemId, left);
    }
    this.emit();
    return {
      ok: true,
      mode: 'supplies',
      message: `${cityName} sent an Allied Supply Cache (6 Timber, 4 Stone, 2 Iron Ingots)!`,
    };
  }

  ambushCaravan(caravanId: string): DiplomacyEvent | null {
    const idx = this.caravans.findIndex((c) => c.id === caravanId);
    if (idx < 0) return null;
    const [caravan] = this.caravans.splice(idx, 1);
    const st = this.getCityState(caravan.cityId);
    st.caravansAmbushed++;
    st.standing = Math.min(-35, Math.max(-100, st.standing - 45));
    this.emit();
    return {
      type: 'caravan_ambushed',
      cityId: caravan.cityId,
      cityName: caravan.cityName,
      tx: caravan.tx,
      ty: caravan.ty,
      drops: caravan.cargo,
      message: `Ambushed the ${caravan.cityName} Trade Caravan! Seized cargo — ${caravan.cityName} is now HOSTILE!`,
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

  spawnCaravanNow(cityId?: CityId): ActiveCaravan | null {
    const candidates = cityId
      ? this.citySpecs.filter((c) => c.id === cityId)
      : this.citySpecs.filter((c) => this.getStance(c.id) !== 'hostile');
    if (candidates.length === 0) return null;
    const spec = candidates[Math.floor(Math.random() * candidates.length)];
    const start = spec.caravanRoute[0] ?? { tx: spec.centerTx, ty: spec.centerTy + 4.5 };
    const caravan: ActiveCaravan = {
      id: `caravan-${spec.id}-${this.nextCaravanCounter++}`,
      cityId: spec.id,
      cityName: spec.name,
      bannerTintHex: spec.bannerTintHex,
      tx: start.tx,
      ty: start.ty,
      facing: 'SE',
      state: 'to_village',
      route: spec.caravanRoute,
      routeIndex: Math.min(1, spec.caravanRoute.length - 1),
      parkTimerSec: CARAVAN_PARK_DURATION_SEC,
      walkPhase: 0,
      cargo: CARAVAN_CARGO_TABLE[spec.id].map((it) => ({ ...it })),
      escortedBonusAwarded: false,
    };
    this.caravans.push(caravan);
    this.emit();
    return caravan;
  }

  update(dt: number, storage: StorageManager, caravanIntervalMult = 1.0): DiplomacyEvent[] {
    const events: DiplomacyEvent[] = [];

    // 1. Allied cooldowns & periodic supply tributes
    for (const spec of this.citySpecs) {
      const st = this.getCityState(spec.id);
      if (st.alliedAidCooldownSec > 0) {
        st.alliedAidCooldownSec = Math.max(0, st.alliedAidCooldownSec - dt);
      }
      if (getStanceFromStanding(st.standing) === 'allied') {
        st.tributeTimerSec -= dt;
        if (st.tributeTimerSec <= 0) {
          st.tributeTimerSec = ALLIED_TRIBUTE_INTERVAL_SEC;
          const tributeItem: ItemId =
            spec.id === 'ironhold' ? 'iron_ingot' : spec.id === 'thornwatch' ? 'wild_hide' : 'root_stew';
          const tributeCount = spec.id === 'ironhold' ? 2 : 3;
          storage.addItemToTownChests(tributeItem, tributeCount);
          events.push({
            type: 'allied_tribute',
            cityId: spec.id,
            cityName: spec.name,
            message: `Allied city ${spec.name} delivered ${tributeCount}× ${getItemDef(tributeItem).name} to Town Storage!`,
          });
        }
      }
    }

    // 2. Periodic caravan spawning from non-hostile neighboring cities
    if (this.caravans.length === 0 && this.citySpecs.length > 0) {
      this.caravanSpawnTimerSec -= dt;
      if (this.caravanSpawnTimerSec <= 0) {
        this.caravanSpawnTimerSec = Math.max(45, CARAVAN_SPAWN_INTERVAL_SEC * Math.max(0.5, caravanIntervalMult));
        this.spawnCaravanNow();
      }
    }

    // 3. Advance active physical caravans along their curved dirt highways
    for (let i = this.caravans.length - 1; i >= 0; i--) {
      const c = this.caravans[i];
      if (c.state === 'parked') {
        c.parkTimerSec -= dt;
        if (c.parkTimerSec <= 0) {
          c.state = 'to_city';
          c.routeIndex = Math.max(0, c.route.length - 2);
          events.push({
            type: 'caravan_departed',
            cityId: c.cityId,
            cityName: c.cityName,
            message: `The ${c.cityName} Trade Caravan departed back along the highway.`,
          });
        }
        continue;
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
        if (c.state === 'to_village') {
          if (c.routeIndex < c.route.length - 1) {
            c.routeIndex++;
          } else {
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
              message: `${c.cityName} Trade Caravan arrived at camp! Press E beside it to trade (+4 Standing).`,
            });
          }
        } else {
          if (c.routeIndex > 0) {
            c.routeIndex--;
          } else {
            this.caravans.splice(i, 1);
          }
        }
      } else {
        const step = Math.min(dist, CARAVAN_SPEED_TILES_PER_SEC * dt);
        c.tx += (dx / dist) * step;
        c.ty += (dy / dist) * step;
        c.facing = facingFromDelta(dx, dy, c.facing);
        c.walkPhase += dt * 8.5;
      }
    }

    return events;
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
      })),
      caravanSpawnTimerSec: Math.round(this.caravanSpawnTimerSec),
      nextCaravanCounter: this.nextCaravanCounter,
    };
  }

  deserialize(saved?: DiplomacySaveState): void {
    this.caravans.length = 0;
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
            }
          : {
              id: c.id,
              standing: 0,
              tradesCompleted: 0,
              caravansWelcomed: 0,
              caravansAmbushed: 0,
              alliedAidCooldownSec: 0,
              tributeTimerSec: ALLIED_TRIBUTE_INTERVAL_SEC,
            },
      );
    }
    if (Array.isArray(saved.caravans)) {
      for (const c of saved.caravans) {
        this.caravans.push({
          ...c,
          route: c.route.map((p) => ({ ...p })),
          cargo: c.cargo.map((it) => ({ ...it })),
        });
      }
    }
    this.caravanSpawnTimerSec =
      typeof saved.caravanSpawnTimerSec === 'number' ? saved.caravanSpawnTimerSec : 55;
    this.nextCaravanCounter = Math.max(1, Math.floor(saved.nextCaravanCounter ?? 1));
    this.emit();
  }
}
