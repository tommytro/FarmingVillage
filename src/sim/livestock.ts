import type { FacingDir } from '../art/playerSprites';
import { getBuildingShelterInfo, type BuildingManager, type ShelterKind } from './buildings';
import type { PlayerInventory } from './inventory';
import { getItemDef, type ItemId } from './items';
import { TOWN_CENTER_TX, TOWN_CENTER_TY, type StorageManager } from './storage';
import type { CityId, WildAnimalSpawnSpec } from './worldgen/types';

/**
 * Pure TypeScript Farm Animals, Livestock, Pack Donkeys & Riding Horses (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Key loops:
 *  - Tame wild animals in procedural Pasture Glades with Animal Feed / Wheat / Crops, or buy from neighboring cities.
 *  - House animals in Wooden Chicken Coops, Timber Livestock Barns (→ Highland Grand Barn), and Horse Stables.
 *  - Happy sheltered adults produce eggs/wool/milk and breed automatically when open shelter capacity exists.
 *  - Pack Donkeys carry 18-slot saddlebags, boost villager hauling loads (+2/trip each on `town_haul`, max +6),
 *    and multiply Trade Route cargo payout (+35% each) & livestock drive capacity.
 *  - Highland Horses carry 18-slot saddlebags, can be ridden (`1.55×` base / `1.75×` on Paved Roads),
 *    and accelerate Trade Route caravans (+30% outgoing speed, -12% incoming interval).
 */

export type LivestockSpecies = 'chicken' | 'sheep' | 'cow' | 'donkey' | 'horse';
export type LivestockLifeStage = 'juvenile' | 'adult';
export type LivestockAssignment = 'shelter' | 'follow_player' | 'town_haul' | 'trade_route';

export interface CityTradeValue {
  readonly itemId: ItemId;
  readonly count: number;
  readonly standingGain: number;
}

export interface LivestockBuyOffer {
  readonly cityId: CityId;
  readonly payItem: ItemId;
  readonly payCount: number;
}

export interface LivestockSpeciesDef {
  readonly species: LivestockSpecies;
  readonly label: string;
  readonly pluralLabel: string;
  readonly shelterKind: ShelterKind;
  readonly feeds: readonly ItemId[];
  readonly produceItem: ItemId | null;
  readonly produceIntervalSec: number;
  readonly growTimeSec: number;
  readonly breedCooldownSec: number;
  readonly hasSaddlebag: boolean;
  readonly canRide: boolean;
  readonly townHaulBonus: number;
  readonly routeCargoBonusPct: number;
  readonly routeSpeedBonusPct: number;
  readonly buyOffers: readonly LivestockBuyOffer[];
  readonly sellRewards: Record<CityId, CityTradeValue>;
}

export const LIVESTOCK_SPECIES_LIST: readonly LivestockSpecies[] = ['chicken', 'sheep', 'cow', 'donkey', 'horse'];

export const LIVESTOCK_DEFS: Record<LivestockSpecies, LivestockSpeciesDef> = {
  chicken: {
    species: 'chicken',
    label: 'Highland Chicken',
    pluralLabel: 'Chickens',
    shelterKind: 'coop',
    feeds: ['animal_feed', 'wheat', 'turnip', 'wild_berries'],
    produceItem: 'fresh_egg',
    produceIntervalSec: 45,
    growTimeSec: 75,
    breedCooldownSec: 120,
    hasSaddlebag: false,
    canRide: false,
    townHaulBonus: 0,
    routeCargoBonusPct: 0,
    routeSpeedBonusPct: 0,
    buyOffers: [{ cityId: 'oakhaven', payItem: 'timber_log', payCount: 8 }],
    sellRewards: {
      oakhaven: { itemId: 'carrot_seed', count: 5, standingGain: 6 },
      ironhold: { itemId: 'iron_ore', count: 3, standingGain: 5 },
      thornwatch: { itemId: 'wild_hide', count: 2, standingGain: 5 },
      saltmere: { itemId: 'highland_cod', count: 3, standingGain: 6 },
    },
  },
  sheep: {
    species: 'sheep',
    label: 'Highland Sheep',
    pluralLabel: 'Sheep',
    shelterKind: 'barn',
    feeds: ['animal_feed', 'wheat', 'carrot'],
    produceItem: 'wool_fleece',
    produceIntervalSec: 65,
    growTimeSec: 90,
    breedCooldownSec: 150,
    hasSaddlebag: false,
    canRide: false,
    townHaulBonus: 0,
    routeCargoBonusPct: 0,
    routeSpeedBonusPct: 0,
    buyOffers: [
      { cityId: 'oakhaven', payItem: 'wheat', payCount: 6 },
      { cityId: 'thornwatch', payItem: 'wild_hide', payCount: 4 },
    ],
    sellRewards: {
      oakhaven: { itemId: 'berry_tart', count: 3, standingGain: 8 },
      ironhold: { itemId: 'iron_ingot', count: 2, standingGain: 7 },
      thornwatch: { itemId: 'wild_hide', count: 4, standingGain: 8 },
      saltmere: { itemId: 'salted_cod', count: 2, standingGain: 8 },
    },
  },
  cow: {
    species: 'cow',
    label: 'Highland Cow',
    pluralLabel: 'Cows',
    shelterKind: 'barn',
    feeds: ['animal_feed', 'wheat', 'turnip'],
    produceItem: 'fresh_milk',
    produceIntervalSec: 75,
    growTimeSec: 105,
    breedCooldownSec: 180,
    hasSaddlebag: false,
    canRide: false,
    townHaulBonus: 0,
    routeCargoBonusPct: 0,
    routeSpeedBonusPct: 0,
    buyOffers: [
      { cityId: 'oakhaven', payItem: 'turnip', payCount: 8 },
      { cityId: 'ironhold', payItem: 'iron_ore', payCount: 6 },
    ],
    sellRewards: {
      oakhaven: { itemId: 'root_stew', count: 4, standingGain: 10 },
      ironhold: { itemId: 'iron_ingot', count: 3, standingGain: 10 },
      thornwatch: { itemId: 'roasted_meat', count: 3, standingGain: 8 },
      saltmere: { itemId: 'sea_bass', count: 3, standingGain: 10 },
    },
  },
  donkey: {
    species: 'donkey',
    label: 'Pack Donkey',
    pluralLabel: 'Donkeys',
    shelterKind: 'stable',
    feeds: ['animal_feed', 'carrot', 'wheat'],
    produceItem: null,
    produceIntervalSec: 0,
    growTimeSec: 95,
    breedCooldownSec: 190,
    hasSaddlebag: true,
    canRide: false,
    townHaulBonus: 2,
    routeCargoBonusPct: 35,
    routeSpeedBonusPct: 0,
    buyOffers: [{ cityId: 'ironhold', payItem: 'iron_ingot', payCount: 4 }],
    sellRewards: {
      oakhaven: { itemId: 'iron_ingot', count: 3, standingGain: 10 },
      ironhold: { itemId: 'silver_ingot', count: 2, standingGain: 14 },
      thornwatch: { itemId: 'highland_crystal', count: 2, standingGain: 12 },
      saltmere: { itemId: 'salted_cod', count: 4, standingGain: 12 },
    },
  },
  horse: {
    species: 'horse',
    label: 'Highland Horse',
    pluralLabel: 'Horses',
    shelterKind: 'stable',
    feeds: ['animal_feed', 'carrot', 'wheat'],
    produceItem: null,
    produceIntervalSec: 0,
    growTimeSec: 110,
    breedCooldownSec: 210,
    hasSaddlebag: true,
    canRide: true,
    townHaulBonus: 0,
    routeCargoBonusPct: 0,
    routeSpeedBonusPct: 30,
    buyOffers: [{ cityId: 'thornwatch', payItem: 'silver_ingot', payCount: 3 }],
    sellRewards: {
      oakhaven: { itemId: 'gold_ingot', count: 1, standingGain: 14 },
      ironhold: { itemId: 'silver_ingot', count: 3, standingGain: 14 },
      thornwatch: { itemId: 'gold_ingot', count: 2, standingGain: 18 },
      saltmere: { itemId: 'highland_salmon', count: 5, standingGain: 16 },
    },
  },
};

const NAME_POOLS: Record<LivestockSpecies, readonly string[]> = {
  chicken: ['Cluck', 'Pip', 'Nutmeg', 'Bramble', 'Hazel', 'Sunny', 'Peck'],
  sheep: ['Woolly', 'Cloud', 'Thistle', 'Moss', 'Floss', 'Bess', 'Fleece'],
  cow: ['Daisy', 'Betsy', 'Buttercup', 'Clover', 'Copper', 'Rosie', 'Bracken'],
  donkey: ['Barnaby', 'Trotter', 'Baggins', 'Pebble', 'Dusk', 'Saddle', 'Gus'],
  horse: ['Star', 'Rowan', 'Gale', 'Highlander', 'Briar', 'Ember', 'Alder'],
};

export interface LivestockRecord {
  readonly id: string;
  name: string;
  species: LivestockSpecies;
  lifeStage: LivestockLifeStage;
  isWild: boolean;
  owned: boolean;
  tx: number;
  ty: number;
  facing: FacingDir;
  homeBuildingId: string | null;
  assignment: LivestockAssignment;
  hunger: number; // 0..100 (higher = fuller)
  happiness: number; // 0..100
  ageSec: number;
  produceTimerSec: number;
  produceReady: boolean;
  breedCooldownSec: number;
  inTransitCaravanId: string | null;
  saddlebagChestId: string | null;
  // Transient runtime AI fields
  homeTx: number;
  homeTy: number;
  targetTx: number;
  targetTy: number;
  wanderTimer: number;
  walkPhase: number;
  heartFlashTimer: number;
  hitchFollowVillagerId?: string | null;
  // Transient A* navigation state
  navPath?: Array<{ tx: number; ty: number }> | null;
  navGoalTx?: number;
  navGoalTy?: number;
  navAgeSec?: number;
}

export interface LivestockSaveRecord {
  id: string;
  name: string;
  species: LivestockSpecies;
  lifeStage: LivestockLifeStage;
  isWild: boolean;
  owned: boolean;
  tx: number;
  ty: number;
  facing: FacingDir;
  homeBuildingId: string | null;
  assignment: LivestockAssignment;
  hunger: number;
  happiness: number;
  ageSec: number;
  produceTimerSec: number;
  produceReady: boolean;
  breedCooldownSec: number;
  inTransitCaravanId: string | null;
  saddlebagChestId: string | null;
}

export interface LivestockSaveState {
  animals: LivestockSaveRecord[];
  mountedAnimalId: string | null;
  nextAnimalCounter: number;
}

export interface ShelterBucketSummary {
  capacity: number;
  used: number;
  shelters: number;
}

export interface ShelterSummary {
  coop: ShelterBucketSummary;
  barn: ShelterBucketSummary;
  stable: ShelterBucketSummary;
  totalCapacity: number;
  totalSheltered: number;
}

export interface TradeRouteBonuses {
  donkeys: number;
  horses: number;
  cargoBonusPct: number;
  outgoingSpeedMult: number;
  incomingIntervalMult: number;
  maxLivestockPerDrive: number;
}

export interface LivestockEvent {
  type: 'matured' | 'born' | 'produce_ready';
  animalId: string;
  name: string;
  species: LivestockSpecies;
  tx: number;
  ty: number;
  message: string;
}

function facingFromDelta(dtx: number, dty: number, fallback: FacingDir): FacingDir {
  const sx = dtx - dty;
  const sy = dtx + dty;
  if (Math.abs(sx) < 0.02 && Math.abs(sy) < 0.02) return fallback;
  if (sy >= 0) return sx >= 0 ? 'SE' : 'SW';
  return sx >= 0 ? 'NE' : 'NW';
}

export function getLivestockSaddlebagChestId(animalId: string): string {
  return `livestock-bag-${animalId}`;
}

export function isFeedItemForSpecies(itemId: ItemId, species: LivestockSpecies): boolean {
  return LIVESTOCK_DEFS[species].feeds.includes(itemId);
}

export class LivestockManager {
  readonly animals: LivestockRecord[] = [];
  mountedAnimalId: string | null = null;
  private nextAnimalCounter = 1;
  private readonly listeners = new Set<() => void>();

  constructor(wildSpawns: readonly WildAnimalSpawnSpec[] = []) {
    this.reset(wildSpawns);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  private pickName(species: LivestockSpecies): string {
    const pool = NAME_POOLS[species];
    return pool[(this.nextAnimalCounter - 1) % pool.length];
  }

  private createRecord(opts: {
    id: string;
    name: string;
    species: LivestockSpecies;
    lifeStage: LivestockLifeStage;
    isWild: boolean;
    owned: boolean;
    tx: number;
    ty: number;
    homeBuildingId?: string | null;
    assignment?: LivestockAssignment;
    saddlebagChestId?: string | null;
  }): LivestockRecord {
    const def = LIVESTOCK_DEFS[opts.species];
    return {
      id: opts.id,
      name: opts.name,
      species: opts.species,
      lifeStage: opts.lifeStage,
      isWild: opts.isWild,
      owned: opts.owned,
      tx: opts.tx,
      ty: opts.ty,
      facing: 'SE',
      homeBuildingId: opts.homeBuildingId ?? null,
      assignment: opts.assignment ?? 'shelter',
      hunger: 85,
      happiness: opts.isWild ? 55 : 80,
      ageSec: opts.lifeStage === 'adult' ? def.growTimeSec : 0,
      produceTimerSec: def.produceIntervalSec > 0 ? def.produceIntervalSec * 0.6 : 0,
      produceReady: false,
      breedCooldownSec: def.breedCooldownSec * 0.5,
      inTransitCaravanId: null,
      saddlebagChestId: opts.saddlebagChestId ?? null,
      homeTx: opts.tx,
      homeTy: opts.ty,
      targetTx: opts.tx,
      targetTy: opts.ty,
      wanderTimer: 1.5 + Math.random() * 2.5,
      walkPhase: 0,
      heartFlashTimer: 0,
    };
  }

  reset(wildSpawns: readonly WildAnimalSpawnSpec[] = []): void {
    this.animals.length = 0;
    this.mountedAnimalId = null;
    this.nextAnimalCounter = 1;
    for (const s of wildSpawns) {
      this.animals.push(
        this.createRecord({
          id: s.id,
          name: `Wild ${LIVESTOCK_DEFS[s.species].label}`,
          species: s.species,
          lifeStage: 'adult',
          isWild: true,
          owned: false,
          tx: s.tx,
          ty: s.ty,
        }),
      );
    }
    this.emit();
  }

  getById(id: string): LivestockRecord | undefined {
    return this.animals.find((a) => a.id === id);
  }

  getOwnedAnimals(): LivestockRecord[] {
    return this.animals.filter((a) => a.owned);
  }

  getWildAnimals(): LivestockRecord[] {
    return this.animals.filter((a) => a.isWild && !a.owned);
  }

  getMountedHorse(): LivestockRecord | null {
    if (!this.mountedAnimalId) return null;
    const h = this.getById(this.mountedAnimalId);
    if (!h || !h.owned || h.inTransitCaravanId || !LIVESTOCK_DEFS[h.species].canRide) {
      this.mountedAnimalId = null;
      return null;
    }
    return h;
  }

  getShelterSummary(buildings: BuildingManager): ShelterSummary {
    const summary: ShelterSummary = {
      coop: { capacity: 0, used: 0, shelters: 0 },
      barn: { capacity: 0, used: 0, shelters: 0 },
      stable: { capacity: 0, used: 0, shelters: 0 },
      totalCapacity: 0,
      totalSheltered: 0,
    };
    const shelterIdsByKind: Record<ShelterKind, Set<string>> = {
      coop: new Set(),
      barn: new Set(),
      stable: new Set(),
    };
    for (const b of buildings.getAll()) {
      const info = getBuildingShelterInfo(b, buildings);
      if (!info.shelterKind || info.animalCapacity <= 0) continue;
      if (buildings.getBuildingHp(b) <= 0) continue;
      summary[info.shelterKind].capacity += info.animalCapacity;
      summary[info.shelterKind].shelters++;
      shelterIdsByKind[info.shelterKind].add(b.id);
    }
    for (const a of this.animals) {
      if (!a.owned || a.inTransitCaravanId || !a.homeBuildingId) continue;
      const sk = LIVESTOCK_DEFS[a.species].shelterKind;
      if (shelterIdsByKind[sk].has(a.homeBuildingId)) {
        summary[sk].used++;
        summary.totalSheltered++;
      }
    }
    summary.totalCapacity = summary.coop.capacity + summary.barn.capacity + summary.stable.capacity;
    return summary;
  }

  findOpenShelterFor(species: LivestockSpecies, buildings: BuildingManager): string | null {
    const want = LIVESTOCK_DEFS[species].shelterKind;
    for (const b of buildings.getAll()) {
      const info = getBuildingShelterInfo(b, buildings);
      if (info.shelterKind !== want || info.animalCapacity <= 0) continue;
      if (buildings.getBuildingHp(b) <= 0) continue;
      const used = this.animals.filter(
        (a) => a.owned && !a.inTransitCaravanId && a.homeBuildingId === b.id,
      ).length;
      if (used < info.animalCapacity) return b.id;
    }
    return null;
  }

  /** Total villager hauling bonus granted by adult Pack Donkeys assigned to `town_haul` (+2 each, max +6). */
  getTownHaulBonus(): number {
    let bonus = 0;
    for (const a of this.animals) {
      if (!a.owned || a.inTransitCaravanId || a.lifeStage !== 'adult') continue;
      if (a.assignment === 'town_haul') {
        bonus += LIVESTOCK_DEFS[a.species].townHaulBonus;
      }
    }
    return Math.min(6, bonus);
  }

  /** Aggregate trade route bonuses from adult Pack Donkeys & Highland Horses assigned to `trade_route`. */
  getTradeRouteBonuses(): TradeRouteBonuses {
    let donkeys = 0;
    let horses = 0;
    for (const a of this.animals) {
      if (!a.owned || a.inTransitCaravanId || a.lifeStage !== 'adult') continue;
      if (a.assignment !== 'trade_route') continue;
      if (a.species === 'donkey') donkeys++;
      if (a.species === 'horse') horses++;
    }
    const cargoBonusPct = donkeys * 35;
    const outgoingSpeedMult = Math.min(2.2, 1 + horses * 0.3);
    const incomingIntervalMult = Math.max(0.6, 1 - horses * 0.12);
    const maxLivestockPerDrive = 1 + donkeys + horses;
    return { donkeys, horses, cargoBonusPct, outgoingSpeedMult, incomingIntervalMult, maxLivestockPerDrive };
  }

  ensureSaddlebagChest(a: LivestockRecord, storage: StorageManager): string | null {
    if (!LIVESTOCK_DEFS[a.species].hasSaddlebag) return null;
    const chestId = a.saddlebagChestId ?? getLivestockSaddlebagChestId(a.id);
    storage.ensureBuiltInChest(chestId, `${a.name}'s Saddlebags`, a.tx, a.ty);
    a.saddlebagChestId = chestId;
    return chestId;
  }

  tameWildAnimal(
    animalId: string,
    feedItemId: ItemId,
    buildings: BuildingManager,
    storage: StorageManager,
  ): { ok: boolean; message: string; animal?: LivestockRecord; sheltered: boolean } {
    const a = this.getById(animalId);
    if (!a || !a.isWild || a.owned) {
      return { ok: false, message: 'Animal cannot be tamed.', sheltered: false };
    }
    const def = LIVESTOCK_DEFS[a.species];
    if (!def.feeds.includes(feedItemId)) {
      const feedNames = def.feeds.map((id) => getItemDef(id).name).join(', ');
      return { ok: false, message: `${def.label} prefers ${feedNames}.`, sheltered: false };
    }
    const openShelter = this.findOpenShelterFor(a.species, buildings);
    a.isWild = false;
    a.owned = true;
    a.name = this.pickName(a.species);
    this.nextAnimalCounter++;
    a.homeBuildingId = openShelter;
    a.assignment = openShelter ? 'shelter' : 'follow_player';
    a.hunger = 100;
    a.happiness = 82;
    a.heartFlashTimer = 1.6;
    if (openShelter) {
      const b = buildings.get(openShelter);
      if (b) {
        a.homeTx = b.tx + 1.6;
        a.homeTy = b.ty + 2.6;
      }
    } else {
      a.homeTx = TOWN_CENTER_TX + 1.5;
      a.homeTy = TOWN_CENTER_TY + 1.5;
    }
    this.ensureSaddlebagChest(a, storage);
    this.emit();
    const msg = openShelter
      ? `Tamed ${a.name} (${def.label})! Headed to your village ${def.shelterKind}.`
      : `Tamed ${a.name} (${def.label})! Following you until you build a ${def.shelterKind}.`;
    return { ok: true, message: msg, animal: a, sheltered: Boolean(openShelter) };
  }

  buyAnimalFromCity(
    species: LivestockSpecies,
    cityId: CityId,
    inventory: PlayerInventory,
    storage: StorageManager,
    buildings: BuildingManager,
    inTown: boolean,
    discountBonus: number,
    spawnTx: number,
    spawnTy: number,
  ): { ok: boolean; message: string; animal?: LivestockRecord } {
    const def = LIVESTOCK_DEFS[species];
    const offer = def.buyOffers.find((o) => o.cityId === cityId);
    if (!offer) {
      return { ok: false, message: `${def.label} is not sold in this city.` };
    }
    const cost = Math.max(1, Math.round(offer.payCount * Math.max(0.55, 1 - Math.max(0, discountBonus))));
    const have = storage.getAvailableCount(offer.payItem, inventory, inTown);
    if (have < cost) {
      return {
        ok: false,
        message: `Need ${cost}× ${getItemDef(offer.payItem).name} (have ${have}).`,
      };
    }
    storage.consumeAvailable(offer.payItem, cost, inventory, inTown);
    const id = `livestock-${species}-${this.nextAnimalCounter++}`;
    const openShelter = this.findOpenShelterFor(species, buildings);
    const anchorBld = openShelter ? buildings.get(openShelter) : undefined;
    const ax = anchorBld ? anchorBld.tx + 1.5 : spawnTx;
    const ay = anchorBld ? anchorBld.ty + 2.6 : spawnTy;
    const animal = this.createRecord({
      id,
      name: this.pickName(species),
      species,
      lifeStage: 'adult',
      isWild: false,
      owned: true,
      tx: ax,
      ty: ay,
      homeBuildingId: openShelter,
      assignment: openShelter ? 'shelter' : 'follow_player',
    });
    this.ensureSaddlebagChest(animal, storage);
    this.animals.push(animal);
    this.emit();
    return {
      ok: true,
      animal,
      message: openShelter
        ? `Bought ${animal.name} (${def.label})! Sheltered at your village ${def.shelterKind}.`
        : `Bought ${animal.name} (${def.label})! Build a ${def.shelterKind} for shelter bonuses.`,
    };
  }

  /** Spawns a purchased adult animal from a real city herd (assigned to an open shelter if available). */
  spawnPurchasedAnimal(
    species: LivestockSpecies,
    buildings: BuildingManager,
    spawnTx: number,
    spawnTy: number,
    storage?: StorageManager,
  ): LivestockRecord {
    const id = `livestock-${species}-${this.nextAnimalCounter++}`;
    const openShelter = this.findOpenShelterFor(species, buildings);
    const anchorBld = openShelter ? buildings.get(openShelter) : undefined;
    const ax = anchorBld ? anchorBld.tx + 1.5 : spawnTx;
    const ay = anchorBld ? anchorBld.ty + 2.6 : spawnTy;
    const animal = this.createRecord({
      id,
      name: this.pickName(species),
      species,
      lifeStage: 'adult',
      isWild: false,
      owned: true,
      tx: ax,
      ty: ay,
      homeBuildingId: openShelter,
      assignment: openShelter ? 'shelter' : 'follow_player',
    });
    if (storage) this.ensureSaddlebagChest(animal, storage);
    this.animals.push(animal);
    this.emit();
    return animal;
  }

  /** Removes a sold owned adult animal safely (evacuating saddlebags & dismounting if needed). */
  removeSoldAnimal(
    animalId: string,
    storage: StorageManager,
    inventory: PlayerInventory,
  ): { ok: boolean; animal?: LivestockRecord; evacuated: number; message?: string } {
    const idx = this.animals.findIndex((a) => a.id === animalId && a.owned && !a.inTransitCaravanId);
    if (idx < 0) {
      return { ok: false, evacuated: 0, message: 'Animal is not available to sell.' };
    }
    const a = this.animals[idx];
    if (a.lifeStage !== 'adult') {
      return { ok: false, evacuated: 0, message: `Wait until ${a.name} grows into an adult before selling.` };
    }
    const evacuated = this.evacuateSaddlebag(a, storage, inventory);
    if (this.mountedAnimalId === a.id) this.mountedAnimalId = null;
    this.animals.splice(idx, 1);
    this.emit();
    return { ok: true, animal: a, evacuated };
  }

  /** F3 debug helper: spawns 1 adult of every species beside the player for rapid verification. */
  spawnDebugHerd(
    buildings: BuildingManager,
    storage: StorageManager,
    nearTx: number,
    nearTy: number,
  ): LivestockRecord[] {
    const created: LivestockRecord[] = [];
    LIVESTOCK_SPECIES_LIST.forEach((species, idx) => {
      const id = `livestock-dbg-${species}-${this.nextAnimalCounter++}`;
      const openShelter = this.findOpenShelterFor(species, buildings);
      const tx = nearTx + (idx - 2) * 1.1;
      const ty = nearTy + 1.5 + (idx % 2) * 0.6;
      const a = this.createRecord({
        id,
        name: this.pickName(species),
        species,
        lifeStage: 'adult',
        isWild: false,
        owned: true,
        tx,
        ty,
        homeBuildingId: openShelter,
        assignment: 'shelter',
      });
      a.produceReady = LIVESTOCK_DEFS[species].produceItem !== null;
      this.ensureSaddlebagChest(a, storage);
      this.animals.push(a);
      created.push(a);
    });
    this.emit();
    return created;
  }

  setAssignment(
    animalId: string,
    assignment: LivestockAssignment,
    buildings: BuildingManager,
  ): { ok: boolean; reason?: string } {
    const a = this.getById(animalId);
    if (!a || !a.owned) return { ok: false, reason: 'Animal not found.' };
    if (a.inTransitCaravanId) return { ok: false, reason: `${a.name} is currently out on a Trade Route.` };
    const def = LIVESTOCK_DEFS[a.species];
    if (assignment === 'town_haul' && def.townHaulBonus <= 0) {
      return { ok: false, reason: 'Only Pack Donkeys can be assigned to Town Hauling.' };
    }
    if (assignment === 'trade_route' && def.routeCargoBonusPct <= 0 && def.routeSpeedBonusPct <= 0) {
      return { ok: false, reason: 'Only Pack Donkeys & Highland Horses pull Trade Routes.' };
    }
    if (assignment !== 'follow_player' && this.mountedAnimalId === a.id) {
      this.mountedAnimalId = null;
    }
    a.assignment = assignment;
    if (assignment === 'shelter' && !a.homeBuildingId) {
      a.homeBuildingId = this.findOpenShelterFor(a.species, buildings);
    }
    this.emit();
    return { ok: true };
  }

  mountHorse(animalId: string): { ok: boolean; reason?: string; animal?: LivestockRecord } {
    const a = this.getById(animalId);
    if (!a || !a.owned) return { ok: false, reason: 'Horse not found.' };
    if (!LIVESTOCK_DEFS[a.species].canRide) return { ok: false, reason: 'Only Highland Horses can be ridden.' };
    if (a.lifeStage !== 'adult') return { ok: false, reason: `${a.name} is still a colt — wait until adulthood!` };
    if (a.inTransitCaravanId) return { ok: false, reason: `${a.name} is away on a Trade Route.` };
    this.mountedAnimalId = a.id;
    a.assignment = 'follow_player';
    this.emit();
    return { ok: true, animal: a };
  }

  dismountHorse(): LivestockRecord | null {
    if (!this.mountedAnimalId) return null;
    const h = this.getById(this.mountedAnimalId) ?? null;
    this.mountedAnimalId = null;
    this.emit();
    return h;
  }

  feedAnimal(animalId: string, happinessBonus = 18): boolean {
    const a = this.getById(animalId);
    if (!a || !a.owned || a.inTransitCaravanId) return false;
    a.hunger = 100;
    a.happiness = Math.min(100, a.happiness + happinessBonus);
    a.heartFlashTimer = 1.4;
    this.emit();
    return true;
  }

  collectProduce(animalId: string, bonusCount = 0): { itemId: ItemId; count: number } | null {
    const a = this.getById(animalId);
    if (!a || !a.owned || !a.produceReady) return null;
    const def = LIVESTOCK_DEFS[a.species];
    if (!def.produceItem) return null;
    a.produceReady = false;
    a.produceTimerSec = def.produceIntervalSec;
    a.happiness = Math.min(100, a.happiness + 6);
    a.heartFlashTimer = 1.0;
    this.emit();
    return { itemId: def.produceItem, count: 1 + Math.max(0, bonusCount) };
  }

  evacuateSaddlebag(a: LivestockRecord, storage: StorageManager, inventory: PlayerInventory): number {
    if (!a.saddlebagChestId) return 0;
    const chest = storage.getChest(a.saddlebagChestId);
    if (!chest) return 0;
    let moved = 0;
    for (let i = 0; i < chest.slots.length; i++) {
      const s = chest.slots[i];
      if (!s) continue;
      let left = storage.addItemToTownChests(s.itemId, s.count);
      if (left > 0) left = inventory.addItem(s.itemId, left);
      moved += s.count - left;
      chest.slots[i] = left > 0 ? { itemId: s.itemId, count: left } : null;
    }
    return moved;
  }

  /**
   * Returns owned adult draft animals eligible to hitch to a Trade Cart.
   * Excludes mounted, following, already in-transit, or staged/hitch-following animals.
   * Prioritizes `trade_route` -> `shelter` -> `town_haul` so assigned route animals are picked first.
   */
  getAvailableDraftAnimals(excludeIds?: ReadonlySet<string>): { donkeys: LivestockRecord[]; horses: LivestockRecord[] } {
    const rank = (a: LivestockRecord): number =>
      a.assignment === 'trade_route' ? 0 : a.assignment === 'shelter' ? 1 : 2;
    const donkeys: LivestockRecord[] = [];
    const horses: LivestockRecord[] = [];
    for (const a of this.animals) {
      if (!a.owned || a.inTransitCaravanId || a.lifeStage !== 'adult') continue;
      if (a.id === this.mountedAnimalId || a.assignment === 'follow_player') continue;
      if (a.hitchFollowVillagerId) continue;
      if (excludeIds?.has(a.id)) continue;
      if (a.species === 'donkey') donkeys.push(a);
      else if (a.species === 'horse') horses.push(a);
    }
    donkeys.sort((a, b) => rank(a) - rank(b));
    horses.sort((a, b) => rank(a) - rank(b));
    return { donkeys, horses };
  }

  setHitchFollower(animalId: string, villagerId: string | null): void {
    const a = this.getById(animalId);
    if (!a || !a.owned) return;
    a.hitchFollowVillagerId = villagerId;
    this.emit();
  }

  clearHitchFollowersForVillager(villagerId: string): void {
    let changed = false;
    for (const a of this.animals) {
      if (a.hitchFollowVillagerId === villagerId) {
        a.hitchFollowVillagerId = null;
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  /**
   * Releases draft animals hitched to a returning village trade caravan back into the village
   * without deleting them (unlike `completeSoldInTransit`, which is only for sold livestock!).
   */
  releaseFromCaravan(caravanId: string, returnTx: number, returnTy: number): number {
    let released = 0;
    for (const a of this.animals) {
      if (a.inTransitCaravanId !== caravanId) continue;
      a.inTransitCaravanId = null;
      a.hitchFollowVillagerId = null;
      a.tx = returnTx + ((released % 3) - 1) * 0.8;
      a.ty = returnTy + 0.8 + Math.floor(released / 3) * 0.7;
      released++;
    }
    if (released > 0) this.emit();
    return released;
  }

  /**
   * Scatters rustled livestock from an overwhelmed trade drive right around the ambush site
   * so animals are NEVER deleted — the player can slay the rustlers and herd them home!
   */
  scatterRustledFromCaravan(
    caravanId: string,
    ambushTx: number,
    ambushTy: number,
    animalIds?: ReadonlySet<string>,
  ): LivestockRecord[] {
    const scattered: LivestockRecord[] = [];
    for (const a of this.animals) {
      if (a.inTransitCaravanId !== caravanId) continue;
      if (animalIds && !animalIds.has(a.id)) continue;
      const idx = scattered.length;
      const tx = ambushTx + ((idx % 3) - 1) * 1.1;
      const ty = ambushTy + 0.9 + Math.floor(idx / 3) * 0.9;
      a.inTransitCaravanId = null;
      a.hitchFollowVillagerId = null;
      a.homeBuildingId = null;
      a.assignment = 'shelter';
      a.happiness = Math.max(20, a.happiness - 25);
      a.tx = tx;
      a.ty = ty;
      a.homeTx = tx;
      a.homeTy = ty;
      a.targetTx = tx;
      a.targetTy = ty;
      scattered.push(a);
    }
    if (scattered.length > 0) this.emit();
    return scattered;
  }

  markInTransit(animalIds: readonly string[], caravanId: string): LivestockRecord[] {
    const marked: LivestockRecord[] = [];
    for (const id of animalIds) {
      const a = this.getById(id);
      if (!a || !a.owned || a.inTransitCaravanId || a.lifeStage !== 'adult') continue;
      if (this.mountedAnimalId === a.id) this.mountedAnimalId = null;
      a.hitchFollowVillagerId = null;
      a.inTransitCaravanId = caravanId;
      marked.push(a);
    }
    if (marked.length > 0) this.emit();
    return marked;
  }

  completeSoldInTransit(
    caravanId: string,
    storage: StorageManager,
    inventory: PlayerInventory,
    onlyAnimalIds?: ReadonlySet<string>,
  ): { soldCount: number; evacuatedItems: number } {
    let soldCount = 0;
    let evacuatedItems = 0;
    for (let i = this.animals.length - 1; i >= 0; i--) {
      const a = this.animals[i];
      if (a.inTransitCaravanId !== caravanId) continue;
      if (onlyAnimalIds && !onlyAnimalIds.has(a.id)) continue;
      evacuatedItems += this.evacuateSaddlebag(a, storage, inventory);
      this.animals.splice(i, 1);
      soldCount++;
    }
    if (soldCount > 0) this.emit();
    return { soldCount, evacuatedItems };
  }

  sellAnimalDirect(
    animalId: string,
    cityId: CityId,
    liveDelivered: boolean,
    inventory: PlayerInventory,
    storage: StorageManager,
    inTown: boolean,
  ): { ok: boolean; message: string; standingGain: number; rewardItem?: ItemId; rewardCount?: number } {
    const idx = this.animals.findIndex((a) => a.id === animalId && a.owned && !a.inTransitCaravanId);
    if (idx < 0) {
      return { ok: false, message: 'Animal is not available to sell.', standingGain: 0 };
    }
    const a = this.animals[idx];
    if (a.lifeStage !== 'adult') {
      return { ok: false, message: `Wait until ${a.name} grows into an adult before selling.`, standingGain: 0 };
    }
    const reward = LIVESTOCK_DEFS[a.species].sellRewards[cityId];
    const finalCount = liveDelivered ? Math.ceil(reward.count * 1.25) : reward.count;
    const evacuated = this.evacuateSaddlebag(a, storage, inventory);
    if (this.mountedAnimalId === a.id) this.mountedAnimalId = null;
    this.animals.splice(idx, 1);

    let left = inventory.addItem(reward.itemId, finalCount);
    if (left > 0 && inTown) left = storage.addItemToTownChests(reward.itemId, left);
    const rewardName = getItemDef(reward.itemId).name;
    this.emit();
    const bonusNote = liveDelivered ? ' (Live Delivery +25%!)' : '';
    const bagNote = evacuated > 0 ? ` · ${evacuated} saddlebag items returned` : '';
    return {
      ok: true,
      standingGain: reward.standingGain,
      rewardItem: reward.itemId,
      rewardCount: finalCount,
      message: `Sold ${a.name} for ${finalCount}× ${rewardName}${bonusNote}${bagNote}!`,
    };
  }

  findNearbyAnimal(playerTx: number, playerTy: number, maxDist = 2.0): LivestockRecord | null {
    let best: LivestockRecord | null = null;
    let bestD = maxDist;
    for (const a of this.animals) {
      if (a.inTransitCaravanId || a.id === this.mountedAnimalId) continue;
      const d = Math.hypot(a.tx - playerTx, a.ty - playerTy);
      if (d < bestD) {
        bestD = d;
        best = a;
      }
    }
    return best;
  }

  sanitizePositions(findSafeSpawn: (tx: number, ty: number) => { tx: number; ty: number }): void {
    for (const a of this.animals) {
      if (a.inTransitCaravanId) continue;
      const safe = findSafeSpawn(a.tx, a.ty);
      a.tx = safe.tx;
      a.ty = safe.ty;
      a.homeTx = safe.tx;
      a.homeTy = safe.ty;
      a.targetTx = safe.tx;
      a.targetTy = safe.ty;
    }
  }

  update(
    dt: number,
    buildings: BuildingManager,
    playerTx: number,
    playerTy: number,
    resolveMove: (tx: number, ty: number, fromTx: number, fromTy: number) => { tx: number; ty: number },
    isOnRoad?: (tx: number, ty: number) => boolean,
    getVillagerPos?: (villagerId: string) => { tx: number; ty: number } | null,
    findPath?: (startTx: number, startTy: number, goalTx: number, goalTy: number) => Array<{ tx: number; ty: number }>,
  ): LivestockEvent[] {
    const steerToward = (a: LivestockRecord, gx: number, gy: number, spd: number, stopDist = 0.25): boolean => {
      const distGoal = Math.hypot(gx - a.tx, gy - a.ty);
      if (distGoal <= stopDist) {
        a.navPath = null;
        return true;
      }
      let tx = gx;
      let ty = gy;
      if (findPath && distGoal > 2.2) {
        a.navAgeSec = (a.navAgeSec ?? 0) + dt;
        const goalMoved = Math.hypot(gx - (a.navGoalTx ?? -999), gy - (a.navGoalTy ?? -999)) > 1.2;
        if (!a.navPath || a.navPath.length === 0 || goalMoved || a.navAgeSec > 2.5) {
          const p = findPath(a.tx, a.ty, gx, gy);
          a.navPath = p.length > 0 ? p : null;
          a.navGoalTx = gx;
          a.navGoalTy = gy;
          a.navAgeSec = 0;
        }
        if (a.navPath && a.navPath.length > 0) {
          while (a.navPath.length > 1 && Math.hypot(a.navPath[0].tx - a.tx, a.navPath[0].ty - a.ty) <= 0.48) {
            a.navPath.shift();
          }
          tx = a.navPath[0].tx;
          ty = a.navPath[0].ty;
        }
      } else {
        a.navPath = null;
      }
      const dx = tx - a.tx;
      const dy = ty - a.ty;
      const dist = Math.hypot(dx, dy);
      if (dist <= 0.01) return false;
      const step = Math.min(dist, spd * dt);
      const nx = a.tx + (dx / dist) * step;
      const ny = a.ty + (dy / dist) * step;
      const res = resolveMove(nx, ny, a.tx, a.ty);
      if (step > 0.004 && Math.hypot(res.tx - a.tx, res.ty - a.ty) < step * 0.4) {
        a.navPath = null;
      }
      a.tx = res.tx;
      a.ty = res.ty;
      a.facing = facingFromDelta(dx, dy, a.facing);
      a.walkPhase += dt * 9;
      return Math.hypot(gx - a.tx, gy - a.ty) <= stopDist;
    };
    const events: LivestockEvent[] = [];
    const newBabies: LivestockRecord[] = [];
    const adultByShelterSpecies = new Map<string, LivestockRecord[]>();

    for (const a of this.animals) {
      if (a.heartFlashTimer > 0) a.heartFlashTimer = Math.max(0, a.heartFlashTimer - dt);
      if (a.inTransitCaravanId) continue;
      const def = LIVESTOCK_DEFS[a.species];

      if (a.owned) {
        // 1. Validate shelter link
        let sheltered = false;
        if (a.homeBuildingId) {
          const b = buildings.get(a.homeBuildingId);
          if (b && getBuildingShelterInfo(b, buildings).shelterKind === def.shelterKind && buildings.getBuildingHp(b) > 0) {
            sheltered = true;
            a.homeTx = b.tx + 1.5;
            a.homeTy = b.ty + 2.6;
          } else {
            a.homeBuildingId = null;
          }
        }
        if (!sheltered && a.assignment === 'shelter') {
          const open = this.findOpenShelterFor(a.species, buildings);
          if (open) {
            a.homeBuildingId = open;
            const b = buildings.get(open);
            if (b) {
              a.homeTx = b.tx + 1.5;
              a.homeTy = b.ty + 2.6;
            }
            sheltered = true;
          }
        }

        // 2. Hunger & happiness
        a.hunger = Math.max(0, a.hunger - dt * 0.24);
        if (a.hunger < 25) a.happiness = Math.max(0, a.happiness - dt * 0.45);
        else if (sheltered && a.hunger > 60) a.happiness = Math.min(100, a.happiness + dt * 0.2);

        // 3. Growth (juvenile -> adult)
        if (a.lifeStage === 'juvenile') {
          a.ageSec += dt * (a.hunger > 25 ? 1.0 : 0.4);
          if (a.ageSec >= def.growTimeSec) {
            a.lifeStage = 'adult';
            events.push({
              type: 'matured',
              animalId: a.id,
              name: a.name,
              species: a.species,
              tx: a.tx,
              ty: a.ty,
              message: `${a.name} (${def.label}) grew into a full-grown adult!`,
            });
          }
        }

        // 4. Passive produce generation (paused if starving; faster when sheltered & happy)
        if (a.lifeStage === 'adult' && def.produceItem && !a.produceReady && a.hunger >= 20) {
          const rateMult = (sheltered ? 1.25 : 0.8) * (a.happiness >= 75 ? 1.2 : 1.0);
          a.produceTimerSec -= dt * rateMult;
          if (a.produceTimerSec <= 0) {
            a.produceReady = true;
            a.produceTimerSec = def.produceIntervalSec;
            events.push({
              type: 'produce_ready',
              animalId: a.id,
              name: a.name,
              species: a.species,
              tx: a.tx,
              ty: a.ty,
              message: `${a.name} has ${getItemDef(def.produceItem).name} ready to collect!`,
            });
          }
        }

        // 5. Track breeding candidates (2+ happy adults sharing a shelter with open capacity)
        if (a.breedCooldownSec > 0) a.breedCooldownSec = Math.max(0, a.breedCooldownSec - dt);
        if (sheltered && a.homeBuildingId && a.lifeStage === 'adult' && a.happiness >= 70 && a.breedCooldownSec <= 0) {
          const key = `${a.homeBuildingId}:${a.species}`;
          const list = adultByShelterSpecies.get(key) ?? [];
          list.push(a);
          adultByShelterSpecies.set(key, list);
        }
      }

      // 6. Movement AI
      if (this.mountedAnimalId === a.id) {
        a.facing = facingFromDelta(playerTx - a.tx, playerTy - a.ty, a.facing);
        if (Math.hypot(playerTx - a.tx, playerTy - a.ty) > 0.04) {
          a.walkPhase += dt * 11;
        }
        a.tx = playerTx;
        a.ty = playerTy;
        continue;
      }

      if (a.owned && a.hitchFollowVillagerId) {
        const vPos = getVillagerPos?.(a.hitchFollowVillagerId);
        if (!vPos) {
          a.hitchFollowVillagerId = null;
        } else {
          const dx = vPos.tx - a.tx;
          const dy = vPos.ty - a.ty;
          const dist = Math.hypot(dx, dy);
          if (dist > 1.35) {
            const spd = 3.3 * (isOnRoad?.(a.tx, a.ty) ? 1.25 : 1.0);
            steerToward(a, vPos.tx, vPos.ty, spd, 0.9);
          }
          continue;
        }
      }

      if (a.owned && a.assignment === 'follow_player') {
        const dx = playerTx - a.tx;
        const dy = playerTy - a.ty;
        const dist = Math.hypot(dx, dy);
        if (dist > 2.2) {
          const spd = (dist > 5 ? 3.8 : 2.9) * (isOnRoad?.(a.tx, a.ty) ? 1.25 : 1.0);
          steerToward(a, playerTx, playerTy, spd, 1.5);
        }
        continue;
      }

      // Local shelter / wild glade gentle wandering
      const dx = a.targetTx - a.tx;
      const dy = a.targetTy - a.ty;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.25) {
        const step = Math.min(dist, 1.15 * dt);
        const res = resolveMove(a.tx + (dx / dist) * step, a.ty + (dy / dist) * step, a.tx, a.ty);
        a.tx = res.tx;
        a.ty = res.ty;
        a.facing = facingFromDelta(dx, dy, a.facing);
        a.walkPhase += dt * 6.5;
      } else {
        a.wanderTimer -= dt;
        if (a.wanderTimer <= 0) {
          a.wanderTimer = 2.5 + Math.random() * 4.0;
          const radius = a.isWild ? 2.6 : 2.4;
          const anchorTx = a.owned ? a.homeTx : a.homeTx;
          const anchorTy = a.owned ? a.homeTy : a.homeTy;
          const ang = Math.random() * Math.PI * 2;
          const r = 0.5 + Math.random() * radius;
          a.targetTx = anchorTx + Math.cos(ang) * r;
          a.targetTy = anchorTy + Math.sin(ang) * r;
        }
      }
    }

    // Automatic shelter breeding
    for (const [key, parents] of adultByShelterSpecies) {
      if (parents.length < 2) continue;
      const [bldId, speciesRaw] = key.split(':');
      const species = speciesRaw as LivestockSpecies;
      const b = buildings.get(bldId);
      if (!b) continue;
      const info = getBuildingShelterInfo(b, buildings);
      const countInShelter =
        this.animals.filter((a) => a.owned && !a.inTransitCaravanId && a.homeBuildingId === bldId).length +
        newBabies.filter((nb) => nb.homeBuildingId === bldId).length;
      if (countInShelter >= info.animalCapacity) continue;

      const p0 = parents[0];
      const p1 = parents[1];
      const def = LIVESTOCK_DEFS[species];
      const baby = this.createRecord({
        id: `livestock-born-${species}-${this.nextAnimalCounter++}`,
        name: this.pickName(species),
        species,
        lifeStage: 'juvenile',
        isWild: false,
        owned: true,
        tx: p0.tx + 0.5,
        ty: p0.ty + 0.4,
        homeBuildingId: bldId,
        assignment: 'shelter',
      });
      newBabies.push(baby);
      p0.breedCooldownSec = def.breedCooldownSec;
      p1.breedCooldownSec = def.breedCooldownSec;
      events.push({
        type: 'born',
        animalId: baby.id,
        name: baby.name,
        species,
        tx: baby.tx,
        ty: baby.ty,
        message: `A baby ${def.label} (${baby.name}) was born at your ${def.shelterKind}!`,
      });
    }
    if (newBabies.length > 0) {
      this.animals.push(...newBabies);
      this.emit();
    }

    return events;
  }

  serialize(): LivestockSaveState {
    return {
      animals: this.animals.map((a) => ({
        id: a.id,
        name: a.name,
        species: a.species,
        lifeStage: a.lifeStage,
        isWild: a.isWild,
        owned: a.owned,
        tx: a.tx,
        ty: a.ty,
        facing: a.facing,
        homeBuildingId: a.homeBuildingId,
        assignment: a.assignment,
        hunger: Math.round(a.hunger),
        happiness: Math.round(a.happiness),
        ageSec: Math.round(a.ageSec),
        produceTimerSec: Math.round(a.produceTimerSec),
        produceReady: a.produceReady,
        breedCooldownSec: Math.round(a.breedCooldownSec),
        inTransitCaravanId: a.inTransitCaravanId,
        saddlebagChestId: a.saddlebagChestId,
      })),
      mountedAnimalId: this.mountedAnimalId,
      nextAnimalCounter: this.nextAnimalCounter,
    };
  }

  deserialize(saved: LivestockSaveState | undefined, storage: StorageManager, fallbackWildSpawns: readonly WildAnimalSpawnSpec[] = []): void {
    this.animals.length = 0;
    if (!saved || !Array.isArray(saved.animals)) {
      this.reset(fallbackWildSpawns);
      return;
    }
    for (const s of saved.animals) {
      if (!(s.species in LIVESTOCK_DEFS)) continue;
      const rec = this.createRecord({
        id: s.id,
        name: s.name,
        species: s.species,
        lifeStage: s.lifeStage === 'juvenile' ? 'juvenile' : 'adult',
        isWild: Boolean(s.isWild),
        owned: Boolean(s.owned),
        tx: s.tx,
        ty: s.ty,
        homeBuildingId: s.homeBuildingId ?? null,
        assignment: s.assignment ?? 'shelter',
        saddlebagChestId: s.saddlebagChestId ?? null,
      });
      rec.facing = s.facing ?? 'SE';
      rec.hunger = typeof s.hunger === 'number' ? Math.max(0, Math.min(100, s.hunger)) : 80;
      rec.happiness = typeof s.happiness === 'number' ? Math.max(0, Math.min(100, s.happiness)) : 75;
      rec.ageSec = typeof s.ageSec === 'number' ? Math.max(0, s.ageSec) : rec.ageSec;
      rec.produceTimerSec = typeof s.produceTimerSec === 'number' ? Math.max(0, s.produceTimerSec) : rec.produceTimerSec;
      rec.produceReady = Boolean(s.produceReady);
      rec.breedCooldownSec = typeof s.breedCooldownSec === 'number' ? Math.max(0, s.breedCooldownSec) : 0;
      rec.inTransitCaravanId = s.inTransitCaravanId ?? null;
      if (rec.owned && LIVESTOCK_DEFS[rec.species].hasSaddlebag) {
        this.ensureSaddlebagChest(rec, storage);
      }
      this.animals.push(rec);
    }
    this.mountedAnimalId = saved.mountedAnimalId ?? null;
    if (this.mountedAnimalId && !this.getMountedHorse()) {
      this.mountedAnimalId = null;
    }
    this.nextAnimalCounter = Math.max(1, Math.floor(saved.nextAnimalCounter ?? 1));
    this.emit();
  }
}
