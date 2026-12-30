import type { Season } from '../engine/palette';
import type { PlayerInventory } from './inventory';
import { getItemDef, type ItemId } from './items';
import type { StorageManager } from './storage';

/**
 * Pure TypeScript Peaceful Seasonal World Events & Village Festivals (`src/sim/festivals.ts`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Confirmed Design Rules:
 *  - 4 peaceful village festivals rotating across Spring, Summer, Autumn & Winter:
 *      - Spring: Blossom Fair (Merchant Flora)
 *      - Summer: Solstice Market (Merchant Bramwell)
 *      - Autumn: Harvest Festival (Merchant Maren)
 *      - Winter: Frosttide Market (Merchant Torvald)
 *  - Rewards are Coins, XP, villager friendship hearts, and seasonal goods/delicacies ONLY —
 *    zero passive biome/event stat penalties or debuffs!
 */

export const FESTIVAL_DURATION_SEC = 240;

export interface FestivalStockEntry {
  readonly itemId: ItemId;
  readonly price: number;
  readonly initialStock: number;
}

export interface FestivalBountyDef {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly itemId: ItemId;
  readonly count: number;
  readonly coinReward: number;
  readonly xpReward: number;
  readonly friendshipBonus: number;
  readonly bonusItemId?: ItemId;
  readonly bonusItemCount?: number;
}

export interface FestivalDef {
  readonly season: Season;
  readonly name: string;
  readonly merchantName: string;
  readonly merchantGender: 'female' | 'male';
  readonly bannerTintHex: number;
  readonly greeting: string;
  readonly delicacyItemId: ItemId;
  readonly stock: readonly FestivalStockEntry[];
  readonly bounties: readonly FestivalBountyDef[];
}

export interface FestivalSaveState {
  activeSeason: Season | null;
  timeRemainingSec: number;
  festivalCount: number;
  stallTx: number;
  stallTy: number;
  stockRemaining: Partial<Record<ItemId, number>>;
  completedBountyIds: string[];
  celebrated: boolean;
}

export const FESTIVAL_DEFS: Record<Season, FestivalDef> = {
  spring: {
    season: 'spring',
    name: 'Spring Blossom Fair',
    merchantName: 'Flora',
    merchantGender: 'female',
    bannerTintHex: 0xd6886e,
    greeting: 'Welcome to the Blossom Fair! Fresh sprouts, wild honey, and warm blossom cake await.',
    delicacyItemId: 'blossom_cake',
    stock: [
      { itemId: 'blossom_cake', price: 24, initialStock: 4 },
      { itemId: 'turnip_seed', price: 8, initialStock: 10 },
      { itemId: 'apple_sapling', price: 28, initialStock: 3 },
      { itemId: 'wild_honey', price: 18, initialStock: 6 },
      { itemId: 'herbal_poultice', price: 20, initialStock: 4 },
    ],
    bounties: [
      {
        id: 'spring-blossom-harvest',
        title: 'Blossom Harvest Basket',
        description: 'Deliver fresh Highland Turnips to adorn the fair tables.',
        itemId: 'turnip',
        count: 6,
        coinReward: 48,
        xpReward: 40,
        friendshipBonus: 10,
        bonusItemId: 'blossom_cake',
        bonusItemCount: 1,
      },
      {
        id: 'spring-pond-catch',
        title: 'Spring Brook Catch',
        description: 'Bring freshly caught Brook Trout for the riverside grill.',
        itemId: 'brook_trout',
        count: 3,
        coinReward: 55,
        xpReward: 45,
        friendshipBonus: 10,
      },
      {
        id: 'spring-honey-offering',
        title: 'Golden Hive Offering',
        description: 'Share raw Wild Highland Honey with traveling confectioners.',
        itemId: 'wild_honey',
        count: 2,
        coinReward: 62,
        xpReward: 50,
        friendshipBonus: 10,
        bonusItemId: 'apple_sapling',
        bonusItemCount: 1,
      },
    ],
  },
  summer: {
    season: 'summer',
    name: 'Summer Solstice Market',
    merchantName: 'Bramwell',
    merchantGender: 'male',
    bannerTintHex: 0xeab444,
    greeting: 'Happy Solstice! Cool spiced punch, sweet melon seeds, and fine lake gear are on offer.',
    delicacyItemId: 'solstice_punch',
    stock: [
      { itemId: 'solstice_punch', price: 22, initialStock: 4 },
      { itemId: 'melon_seed', price: 12, initialStock: 8 },
      { itemId: 'highland_fishing_rod', price: 65, initialStock: 1 },
      { itemId: 'wooden_rowboat', price: 85, initialStock: 1 },
      { itemId: 'silver_ingot', price: 26, initialStock: 4 },
    ],
    bounties: [
      {
        id: 'summer-melon-crate',
        title: 'Sun-Melon Crate',
        description: 'Supply juicy Highland Sun Melons for the town square.',
        itemId: 'sun_melon',
        count: 4,
        coinReward: 60,
        xpReward: 50,
        friendshipBonus: 10,
        bonusItemId: 'solstice_punch',
        bonusItemCount: 1,
      },
      {
        id: 'summer-deep-catch',
        title: 'Solstice Salmon Catch',
        description: 'Provide bright Highland Salmon for the evening banquet.',
        itemId: 'highland_salmon',
        count: 2,
        coinReward: 65,
        xpReward: 55,
        friendshipBonus: 10,
      },
      {
        id: 'summer-hearth-feast',
        title: 'Summer Campfire Stew',
        description: 'Contribute hearty Root Stew for visiting market travelers.',
        itemId: 'root_stew',
        count: 3,
        coinReward: 58,
        xpReward: 48,
        friendshipBonus: 10,
        bonusItemId: 'melon_seed',
        bonusItemCount: 3,
      },
    ],
  },
  autumn: {
    season: 'autumn',
    name: 'Autumn Harvest Festival',
    merchantName: 'Maren',
    merchantGender: 'female',
    bannerTintHex: 0xc24a44,
    greeting: 'The fields are golden! Stock up on pumpkin pie, cider, and pear saplings for the season.',
    delicacyItemId: 'harvest_pie',
    stock: [
      { itemId: 'harvest_pie', price: 28, initialStock: 4 },
      { itemId: 'pumpkin_seed', price: 12, initialStock: 8 },
      { itemId: 'pear_sapling', price: 28, initialStock: 3 },
      { itemId: 'spiced_cider', price: 20, initialStock: 5 },
      { itemId: 'highland_cheese', price: 24, initialStock: 4 },
    ],
    bounties: [
      {
        id: 'autumn-pumpkin-basket',
        title: 'Autumn Pumpkin Basket',
        description: 'Bring plump Autumn Pumpkins for the Harvest lantern row.',
        itemId: 'autumn_pumpkin',
        count: 4,
        coinReward: 64,
        xpReward: 55,
        friendshipBonus: 10,
        bonusItemId: 'harvest_pie',
        bonusItemCount: 1,
      },
      {
        id: 'autumn-orchard-press',
        title: 'Orchard Cider Press',
        description: 'Deliver crisp Highland Apples to press sweet festival cider.',
        itemId: 'highland_apple',
        count: 6,
        coinReward: 52,
        xpReward: 45,
        friendshipBonus: 10,
        bonusItemId: 'pear_sapling',
        bonusItemCount: 1,
      },
      {
        id: 'autumn-wheat-sheaves',
        title: 'Golden Wheat Sheaves',
        description: 'Gather Golden Wheat bundles for the village bakers.',
        itemId: 'wheat',
        count: 8,
        coinReward: 50,
        xpReward: 42,
        friendshipBonus: 10,
      },
    ],
  },
  winter: {
    season: 'winter',
    name: 'Winter Frosttide Market',
    merchantName: 'Torvald',
    merchantGender: 'male',
    bannerTintHex: 0x4678a8,
    greeting: 'Warm greetings at Frosttide! Pick up braided loaves, winter seeds, and rare alpine crystals.',
    delicacyItemId: 'frosttide_loaf',
    stock: [
      { itemId: 'frosttide_loaf', price: 30, initialStock: 4 },
      { itemId: 'frostroot_seed', price: 14, initialStock: 8 },
      { itemId: 'frostroot_elixir', price: 52, initialStock: 2 },
      { itemId: 'highland_crystal', price: 34, initialStock: 4 },
      { itemId: 'gold_ingot', price: 32, initialStock: 4 },
    ],
    bounties: [
      {
        id: 'winter-frostroot-harvest',
        title: 'Winter Frostroot Crate',
        description: 'Deliver winter-hardy Frostroot harvested in the snow.',
        itemId: 'winter_frostroot',
        count: 4,
        coinReward: 70,
        xpReward: 60,
        friendshipBonus: 10,
        bonusItemId: 'frosttide_loaf',
        bonusItemCount: 1,
      },
      {
        id: 'winter-warm-provisions',
        title: 'Warm Hearth Timber',
        description: 'Bring split Timber Logs to keep every Frosttide lantern burning.',
        itemId: 'timber_log',
        count: 14,
        coinReward: 56,
        xpReward: 45,
        friendshipBonus: 10,
      },
      {
        id: 'winter-crystal-lantern',
        title: 'Frosttide Crystal Ore',
        description: 'Supply glowing Highland Crystals for the winter market arch.',
        itemId: 'highland_crystal',
        count: 2,
        coinReward: 82,
        xpReward: 65,
        friendshipBonus: 10,
        bonusItemId: 'frostroot_seed',
        bonusItemCount: 3,
      },
    ],
  },
};

export class FestivalManager {
  activeSeason: Season | null = null;
  timeRemainingSec = 0;
  festivalCount = 0;
  stallTx = 91.5;
  stallTy = 92.2;
  stockRemaining: Partial<Record<ItemId, number>> = {};
  completedBountyIds = new Set<string>();
  celebrated = false;
  private readonly listeners = new Set<() => void>();

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  getActiveDef(): FestivalDef | null {
    return this.activeSeason ? FESTIVAL_DEFS[this.activeSeason] : null;
  }

  get isActive(): boolean {
    return this.activeSeason !== null && this.timeRemainingSec > 0;
  }

  startFestival(season: Season, townCx: number, townCy: number, safeSpotFn?: (tx: number, ty: number) => { tx: number; ty: number }): FestivalDef {
    const def = FESTIVAL_DEFS[season];
    this.activeSeason = season;
    this.timeRemainingSec = FESTIVAL_DURATION_SEC;
    this.festivalCount++;
    this.celebrated = false;
    this.completedBountyIds.clear();
    this.stockRemaining = {};
    for (const entry of def.stock) {
      this.stockRemaining[entry.itemId] = entry.initialStock;
    }
    const rawTx = townCx + 4.8;
    const rawTy = townCy + 3.8;
    const safe = safeSpotFn ? safeSpotFn(rawTx, rawTy) : { tx: rawTx, ty: rawTy };
    this.stallTx = Math.round(safe.tx * 10) / 10;
    this.stallTy = Math.round(safe.ty * 10) / 10;
    this.emit();
    return def;
  }

  update(dt: number): { endedName: string | null } {
    if (!this.activeSeason || this.timeRemainingSec <= 0) return { endedName: null };
    this.timeRemainingSec -= dt;
    if (this.timeRemainingSec <= 0) {
      const endedName = FESTIVAL_DEFS[this.activeSeason].name;
      this.activeSeason = null;
      this.timeRemainingSec = 0;
      this.emit();
      return { endedName };
    }
    return { endedName: null };
  }

  buyItem(
    itemId: ItemId,
    inventory: PlayerInventory,
    spendCoins: (amt: number) => boolean,
    playerCoins: number,
  ): { ok: boolean; message: string } {
    const def = this.getActiveDef();
    if (!def) return { ok: false, message: 'No festival is currently active.' };
    const entry = def.stock.find((s) => s.itemId === itemId);
    if (!entry) return { ok: false, message: 'Item is not stocked at this festival.' };
    const left = this.stockRemaining[itemId] ?? 0;
    if (left <= 0) return { ok: false, message: 'Sold out for this festival!' };
    if (playerCoins < entry.price) {
      return { ok: false, message: `Need ${entry.price}c (you have ${playerCoins}c).` };
    }
    if (!spendCoins(entry.price)) return { ok: false, message: 'Not enough Coins.' };
    const leftover = inventory.addItem(itemId, 1);
    this.stockRemaining[itemId] = left - 1;
    this.emit();
    const label = getItemDef(itemId).name;
    return {
      ok: true,
      message: leftover > 0 ? `Bought ${label} (Pack full — clear space!)` : `Bought ${label} for ${entry.price}c!`,
    };
  }

  completeBounty(
    bountyId: string,
    inventory: PlayerInventory,
    storage: StorageManager,
    inTown: boolean,
  ): { ok: boolean; message: string; bounty?: FestivalBountyDef } {
    const def = this.getActiveDef();
    if (!def) return { ok: false, message: 'No festival is currently active.' };
    const bounty = def.bounties.find((b) => b.id === bountyId);
    if (!bounty) return { ok: false, message: 'Bounty not found.' };
    if (this.completedBountyIds.has(bounty.id)) {
      return { ok: false, message: 'Already completed this season!' };
    }
    const have = storage.getAvailableCount(bounty.itemId, inventory, inTown);
    if (have < bounty.count) {
      return { ok: false, message: `Need ${bounty.count}× ${getItemDef(bounty.itemId).name} (have ${have}).` };
    }
    storage.consumeAvailable(bounty.itemId, bounty.count, inventory, inTown);
    this.completedBountyIds.add(bounty.id);
    if (bounty.bonusItemId && bounty.bonusItemCount) {
      inventory.addItem(bounty.bonusItemId, bounty.bonusItemCount);
    }
    this.emit();
    return {
      ok: true,
      bounty,
      message: `Completed "${bounty.title}"! +${bounty.coinReward}c · +${bounty.xpReward} XP · +${bounty.friendshipBonus}♥ village cheer!`,
    };
  }

  celebrate(inventory: PlayerInventory): { ok: boolean; message: string; delicacyName?: string } {
    const def = this.getActiveDef();
    if (!def) return { ok: false, message: 'No festival is currently active.' };
    if (this.celebrated) {
      return { ok: false, message: `You already celebrated the ${def.name}!` };
    }
    this.celebrated = true;
    inventory.addItem(def.delicacyItemId, 1);
    const delicacyName = getItemDef(def.delicacyItemId).name;
    this.emit();
    return {
      ok: true,
      delicacyName,
      message: `Celebrated ${def.name}! +8♥ with all villagers & received ${delicacyName}!`,
    };
  }

  reset(): void {
    this.activeSeason = null;
    this.timeRemainingSec = 0;
    this.festivalCount = 0;
    this.stockRemaining = {};
    this.completedBountyIds.clear();
    this.celebrated = false;
    this.emit();
  }

  serialize(): FestivalSaveState {
    return {
      activeSeason: this.activeSeason,
      timeRemainingSec: Math.max(0, Math.round(this.timeRemainingSec * 10) / 10),
      festivalCount: this.festivalCount,
      stallTx: this.stallTx,
      stallTy: this.stallTy,
      stockRemaining: { ...this.stockRemaining },
      completedBountyIds: Array.from(this.completedBountyIds),
      celebrated: this.celebrated,
    };
  }

  deserialize(data?: FestivalSaveState): void {
    this.completedBountyIds.clear();
    if (!data || !data.activeSeason || !FESTIVAL_DEFS[data.activeSeason]) {
      this.activeSeason = null;
      this.timeRemainingSec = 0;
      this.festivalCount = data?.festivalCount ?? 0;
      this.stockRemaining = {};
      this.celebrated = false;
      this.emit();
      return;
    }
    this.activeSeason = data.activeSeason;
    this.timeRemainingSec = Math.max(0, data.timeRemainingSec ?? 0);
    this.festivalCount = data.festivalCount ?? 1;
    this.stallTx = data.stallTx ?? this.stallTx;
    this.stallTy = data.stallTy ?? this.stallTy;
    this.stockRemaining = { ...(data.stockRemaining ?? {}) };
    for (const id of data.completedBountyIds ?? []) this.completedBountyIds.add(id);
    this.celebrated = Boolean(data.celebrated);
    this.emit();
  }
}
