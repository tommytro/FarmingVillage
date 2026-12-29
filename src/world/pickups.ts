import { Container, Sprite, type Texture } from 'pixi.js';
import { buildSpriteTextureFromImage, type RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef, type ItemId } from '../sim/items';
import type { PickupSaveState } from '../sim/saveSchema';

interface WorldPickup {
  itemId: ItemId;
  count: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  hopZ: number;
  hopVz: number;
  age: number;
  sprite: Sprite;
}

/**
 * Manages physical 1x pixel-art collectible pickups dropped when chopping trees or foraging.
 * Items pop out in a crisp parabolic arc, gently bob on the ground, and magnetize smoothly
 * into the player's Quickbar/Backpack when approached.
 */
export class PickupSystem {
  readonly layer = new Container();
  private readonly textures: Partial<Record<ItemId, Texture>> = {};
  private readonly items: WorldPickup[] = [];

  constructor(atlas: RawImageAtlas) {
    this.layer.sortableChildren = true;
    const shadow = { rx: 6, ry: 2.5, offsetX: 0, offsetY: -1, alpha: 0.28 };
    this.textures.timber_log = buildSpriteTextureFromImage(atlas.pickupWood, { shadow });
    this.textures.tree_sapling = buildSpriteTextureFromImage(atlas.pickupSapling, { shadow });
    this.textures.rough_stone = buildSpriteTextureFromImage(atlas.pickupStone, { shadow });
    this.textures.iron_ore = buildSpriteTextureFromImage(atlas.pickupIronOre, { shadow });
    this.textures.wild_berries = buildSpriteTextureFromImage(atlas.pickupBerries, { shadow });
    this.textures.red_mushroom = buildSpriteTextureFromImage(atlas.pickupMushroom, { shadow });
    this.textures.turnip = buildSpriteTextureFromImage(atlas.pickupTurnip, { shadow });
    this.textures.wheat = buildSpriteTextureFromImage(atlas.pickupWheat, { shadow });
    this.textures.carrot = buildSpriteTextureFromImage(atlas.pickupCarrot, { shadow });
    this.textures.turnip_seed = buildSpriteTextureFromImage(atlas.pickupTurnipSeed, { shadow });
    this.textures.wheat_seed = buildSpriteTextureFromImage(atlas.pickupWheatSeed, { shadow });
    this.textures.carrot_seed = buildSpriteTextureFromImage(atlas.pickupCarrotSeed, { shadow });
    this.textures.wild_hide = buildSpriteTextureFromImage(atlas.pickupWildHide, { shadow });
    this.textures.raw_meat = buildSpriteTextureFromImage(atlas.pickupRawMeat, { shadow });
    this.textures.silver_ore = buildSpriteTextureFromImage(atlas.pickupSilverOre, { shadow });
    this.textures.silver_ingot = buildSpriteTextureFromImage(atlas.pickupSilverIngot, { shadow });
    this.textures.gold_ore = buildSpriteTextureFromImage(atlas.pickupGoldOre, { shadow });
    this.textures.gold_ingot = buildSpriteTextureFromImage(atlas.pickupGoldIngot, { shadow });
    this.textures.highland_crystal = buildSpriteTextureFromImage(atlas.pickupHighlandCrystal, { shadow });
    this.textures.slime_gel = buildSpriteTextureFromImage(atlas.pickupSlimeGel, { shadow });
    this.textures.spider_silk = buildSpriteTextureFromImage(atlas.pickupSpiderSilk, { shadow });
    this.textures.silver_sword = buildSpriteTextureFromImage(atlas.pickupSilverSword, { shadow });
    // Livestock products, armor & promise ring (Palette-Locked Clear-Sky Highland 40)
    this.textures.animal_feed = buildSpriteTextureFromImage(atlas.pickupAnimalFeed, { shadow });
    this.textures.fresh_egg = buildSpriteTextureFromImage(atlas.pickupFreshEgg, { shadow });
    this.textures.wool_fleece = buildSpriteTextureFromImage(atlas.pickupWoolFleece, { shadow });
    this.textures.fresh_milk = buildSpriteTextureFromImage(atlas.pickupFreshMilk, { shadow });
    this.textures.highland_cheese = buildSpriteTextureFromImage(atlas.pickupHighlandCheese, { shadow });
    this.textures.highland_omelet = buildSpriteTextureFromImage(atlas.pickupHighlandOmelet, { shadow });
    this.textures.guard_leather_armor = buildSpriteTextureFromImage(atlas.pickupGuardLeatherArmor, { shadow });
    this.textures.soldier_iron_armor = buildSpriteTextureFromImage(atlas.pickupSoldierIronArmor, { shadow });
    this.textures.knight_plate_armor = buildSpriteTextureFromImage(atlas.pickupKnightPlateArmor, { shadow });
    this.textures.wedding_ring = buildSpriteTextureFromImage(atlas.pickupWeddingRing, { shadow });
    // Fishing rods, rowboats & catches (Palette-Locked Clear-Sky Highland 40)
    this.textures.wooden_fishing_rod = buildSpriteTextureFromImage(atlas.pickupFishingRod, { shadow });
    this.textures.highland_fishing_rod = buildSpriteTextureFromImage(atlas.pickupHighlandFishingRod, { shadow });
    this.textures.wooden_rowboat = buildSpriteTextureFromImage(atlas.pickupWoodenRowboat, { shadow });
    this.textures.hand_axe = buildSpriteTextureFromImage(atlas.pickupHandAxe, { shadow });
    this.textures.rustic_sword = buildSpriteTextureFromImage(atlas.pickupRusticSword, { shadow });
    this.textures.stone_pickaxe = buildSpriteTextureFromImage(atlas.pickupStonePickaxe, { shadow });
    this.textures.wooden_hammer = buildSpriteTextureFromImage(atlas.pickupWoodenHammer, { shadow });
    this.textures.iron_hoe = buildSpriteTextureFromImage(atlas.pickupIronHoe, { shadow });
    this.textures.watering_can = buildSpriteTextureFromImage(atlas.pickupWateringCan, { shadow });
    this.textures.iron_hammer = buildSpriteTextureFromImage(atlas.pickupIronHammer, { shadow });
    this.textures.iron_axe = buildSpriteTextureFromImage(atlas.pickupIronAxe, { shadow });
    this.textures.steel_pickaxe = buildSpriteTextureFromImage(atlas.pickupSteelPickaxe, { shadow });
    this.textures.iron_sword = buildSpriteTextureFromImage(atlas.pickupIronSword, { shadow });
    this.textures.steel_sword = buildSpriteTextureFromImage(atlas.pickupSteelSword, { shadow });
    this.textures.iron_ingot = buildSpriteTextureFromImage(atlas.pickupIronIngot, { shadow });
    this.textures.storage_chest = buildSpriteTextureFromImage(atlas.pickupStorageChest, { shadow });
    this.textures.pack_satchel = buildSpriteTextureFromImage(atlas.pickupPackSatchel, { shadow });
    this.textures.root_stew = buildSpriteTextureFromImage(atlas.pickupRootStew, { shadow });
    this.textures.berry_tart = buildSpriteTextureFromImage(atlas.pickupBerryTart, { shadow });
    this.textures.roasted_meat = buildSpriteTextureFromImage(atlas.pickupRoastedMeat, { shadow });
    this.textures.brook_trout = buildSpriteTextureFromImage(atlas.pickupBrookTrout, { shadow });
    this.textures.pond_perch = buildSpriteTextureFromImage(atlas.pickupPondPerch, { shadow });
    this.textures.highland_salmon = buildSpriteTextureFromImage(atlas.pickupHighlandSalmon, { shadow });
    this.textures.silver_pike = buildSpriteTextureFromImage(atlas.pickupSilverPike, { shadow });
    this.textures.grilled_fish = buildSpriteTextureFromImage(atlas.pickupGrilledFish, { shadow });
    this.textures.smoked_salmon = buildSpriteTextureFromImage(atlas.pickupSmokedSalmon, { shadow });
    this.textures.fish_chowder = buildSpriteTextureFromImage(atlas.pickupFishChowder, { shadow });
    // Saltwater fish pickups (Palette-Locked Clear-Sky Highland 40)
    this.textures.highland_cod = buildSpriteTextureFromImage(atlas.pickupHighlandCod, { shadow });
    this.textures.sea_bass = buildSpriteTextureFromImage(atlas.pickupSeaBass, { shadow });
    this.textures.salted_cod = buildSpriteTextureFromImage(atlas.pickupSaltedCod, { shadow });
    // Herbal medicine pickups (Palette-Locked Clear-Sky Highland 40)
    this.textures.herbal_poultice = buildSpriteTextureFromImage(atlas.pickupHerbalPoultice, { shadow });
    this.textures.healing_salve = buildSpriteTextureFromImage(atlas.pickupHealingSalve, { shadow });
    this.textures.crystal_elixir = buildSpriteTextureFromImage(atlas.pickupCrystalElixir, { shadow });
    // Biomes, orchards, seasonal crops, beehives & shrine loot (Clear-Sky Highland 40)
    this.textures.melon_seed = buildSpriteTextureFromImage(atlas.pickupMelonSeed, { shadow });
    this.textures.sun_melon = buildSpriteTextureFromImage(atlas.pickupSunMelon, { shadow });
    this.textures.pumpkin_seed = buildSpriteTextureFromImage(atlas.pickupPumpkinSeed, { shadow });
    this.textures.autumn_pumpkin = buildSpriteTextureFromImage(atlas.pickupAutumnPumpkin, { shadow });
    this.textures.frostroot_seed = buildSpriteTextureFromImage(atlas.pickupFrostrootSeed, { shadow });
    this.textures.winter_frostroot = buildSpriteTextureFromImage(atlas.pickupWinterFrostroot, { shadow });
    this.textures.apple_sapling = buildSpriteTextureFromImage(atlas.pickupAppleSapling, { shadow });
    this.textures.highland_apple = buildSpriteTextureFromImage(atlas.pickupHighlandApple, { shadow });
    this.textures.pear_sapling = buildSpriteTextureFromImage(atlas.pickupPearSapling, { shadow });
    this.textures.golden_pear = buildSpriteTextureFromImage(atlas.pickupGoldenPear, { shadow });
    this.textures.wild_honey = buildSpriteTextureFromImage(atlas.pickupWildHoney, { shadow });
    this.textures.spiced_cider = buildSpriteTextureFromImage(atlas.pickupSpicedCider, { shadow });
    this.textures.honey_feast = buildSpriteTextureFromImage(atlas.pickupHoneyFeast, { shadow });
    this.textures.frostroot_elixir = buildSpriteTextureFromImage(atlas.pickupFrostrootElixir, { shadow });
    this.textures.runic_blade = buildSpriteTextureFromImage(atlas.pickupRunicBlade, { shadow });
  }

  spawnDrop(itemId: ItemId, count: number, originTx: number, originTy: number): void {
    const tex = this.textures[itemId];
    if (!tex) return;

    // Split multi-item drops into distinct playful bouncy pickups (max 4 visual drops per burst)
    const visualCount = Math.min(count, 4);
    const basePer = Math.floor(count / visualCount);
    const extra = count % visualCount;

    for (let i = 0; i < visualCount; i++) {
      const qty = basePer + (i < extra ? 1 : 0);
      const angle = (Math.PI * 2 * i) / visualCount + (Math.random() - 0.5) * 0.65;
      const speed = 1.2 + Math.random() * 0.9;

      const spr = new Sprite(tex);
      spr.anchor.set(0.5, 0.85);
      const pos = tileToScreen(originTx, originTy, 0);
      spr.x = pos.x;
      spr.y = pos.y;
      spr.zIndex = isoDepth(originTx, originTy, 0, 12);
      this.layer.addChild(spr);

      this.items.push({
        itemId,
        count: qty,
        tx: originTx,
        ty: originTy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        hopZ: 6,
        hopVz: 68 + Math.random() * 24,
        age: 0,
        sprite: spr,
      });
    }
  }

  update(
    dt: number,
    playerTx: number,
    playerTy: number,
    inventory: PlayerInventory,
    onCollected: (label: string) => void,
  ): void {
    const collectedBatch = new Map<ItemId, number>();

    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.age += dt;

      // Parabolic scatter & bounce physics
      if (p.hopZ > 0 || p.hopVz > 0) {
        p.tx += p.vx * dt;
        p.ty += p.vy * dt;
        p.hopZ += p.hopVz * dt;
        p.hopVz -= 260 * dt;
        if (p.hopZ <= 0) {
          p.hopZ = 0;
          if (Math.abs(p.hopVz) > 22) {
            p.hopVz = -p.hopVz * 0.36;
            p.vx *= 0.45;
            p.vy *= 0.45;
          } else {
            p.hopVz = 0;
            p.vx = 0;
            p.vy = 0;
          }
        }
      }

      // Smooth magnetic pull into the player after a brief 0.32s pop-out grace period
      const dx = playerTx - p.tx;
      const dy = playerTy - p.ty;
      const dist = Math.hypot(dx, dy);

      if (p.age > 0.32 && dist < 1.85) {
        const pull = (1 - dist / 1.85) * 8.5 + 2.8;
        p.tx += (dx / Math.max(0.01, dist)) * pull * dt;
        p.ty += (dy / Math.max(0.01, dist)) * pull * dt;

        if (dist < 0.42) {
          const leftover = inventory.addItem(p.itemId, p.count);
          const added = p.count - leftover;
          if (added > 0) {
            collectedBatch.set(p.itemId, (collectedBatch.get(p.itemId) ?? 0) + added);
          }
          if (leftover <= 0) {
            this.layer.removeChild(p.sprite);
            p.sprite.destroy();
            this.items.splice(i, 1);
            continue;
          } else {
            p.count = leftover;
          }
        }
      }

      const pos = tileToScreen(p.tx, p.ty, 0);
      const bob = p.hopZ === 0 ? Math.sin(p.age * 4.5 + i) * 1.5 : 0;
      p.sprite.x = pos.x;
      p.sprite.y = pos.y - p.hopZ - bob;
      p.sprite.zIndex = isoDepth(p.tx, p.ty, 0, 14);
    }

    if (collectedBatch.size > 0) {
      const parts: string[] = [];
      for (const [id, qty] of collectedBatch) {
        parts.push(`+${qty} ${getItemDef(id).name}`);
      }
      onCollected(parts.join(' · '));
    }
  }

  clearAll(): void {
    for (const p of this.items) {
      this.layer.removeChild(p.sprite);
      p.sprite.destroy();
    }
    this.items.length = 0;
  }

  serialize(): PickupSaveState[] {
    return this.items.map((p) => ({
      itemId: p.itemId,
      count: p.count,
      tx: p.tx,
      ty: p.ty,
    }));
  }

  restore(saved: PickupSaveState[]): void {
    this.clearAll();
    for (const entry of saved) {
      const tex = this.textures[entry.itemId];
      if (!tex || entry.count <= 0) continue;
      const spr = new Sprite(tex);
      spr.anchor.set(0.5, 0.85);
      const pos = tileToScreen(entry.tx, entry.ty, 0);
      spr.x = pos.x;
      spr.y = pos.y;
      spr.zIndex = isoDepth(entry.tx, entry.ty, 0, 14);
      this.layer.addChild(spr);
      this.items.push({
        itemId: entry.itemId,
        count: entry.count,
        tx: entry.tx,
        ty: entry.ty,
        vx: 0,
        vy: 0,
        hopZ: 0,
        hopVz: 0,
        age: 1.0,
        sprite: spr,
      });
    }
  }
}
