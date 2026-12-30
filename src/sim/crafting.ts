import { MAX_BACKPACK_ROWS, type PlayerInventory } from './inventory';
import { getItemDef, type ItemId } from './items';
import type { StorageManager } from './storage';

/**
 * Pure TypeScript Workstation Crafting & Campfire Cooking Catalog (`src/sim/`).
 * Respects Town-Boundary Storage Pulling: pulls from Pack + Town Chests when inside town,
 * and strictly from Pack when crafting outside town boundaries!
 */

export type CraftingStationKind = 'campfire' | 'workbench' | 'forge' | 'infirmary';

export interface RecipeIngredient {
  readonly itemId: ItemId;
  readonly count: number;
}

export interface CraftingRecipe {
  readonly id: string;
  readonly station: CraftingStationKind;
  readonly outputItemId: ItemId;
  readonly outputCount: number;
  readonly ingredients: readonly RecipeIngredient[];
  readonly summary: string;
  /** Special instant-apply upgrade recipe (e.g. Leather Travel Satchel unlocks Backpack Row 3/4!) */
  readonly specialAction?: 'upgrade_backpack';
  /** Optional Ancient Recipe Shrine unlock ID required before crafting */
  readonly requiredUnlockId?: string;
}

export const CRAFTING_RECIPES: readonly CraftingRecipe[] = [
  // Campfire Cooking & Starter Coal Smelting
  {
    id: 'cook_root_stew',
    station: 'campfire',
    outputItemId: 'root_stew',
    outputCount: 1,
    ingredients: [
      { itemId: 'turnip', count: 1 },
      { itemId: 'carrot', count: 1 },
      { itemId: 'red_mushroom', count: 1 },
    ],
    summary: 'Hearty highland vegetable stew (+35 HP when consumed).',
  },
  {
    id: 'cook_berry_tart',
    station: 'campfire',
    outputItemId: 'berry_tart',
    outputCount: 1,
    ingredients: [
      { itemId: 'wheat', count: 2 },
      { itemId: 'wild_berries', count: 3 },
    ],
    summary: 'Warm golden berry pastry (+30 HP when consumed).',
  },
  {
    id: 'cook_roasted_meat',
    station: 'campfire',
    outputItemId: 'roasted_meat',
    outputCount: 1,
    ingredients: [
      { itemId: 'raw_meat', count: 1 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Sear fresh wild meat over oak coals (+45 HP when eaten!).',
  },
  {
    id: 'cook_highland_omelet',
    station: 'campfire',
    outputItemId: 'highland_omelet',
    outputCount: 1,
    ingredients: [
      { itemId: 'fresh_egg', count: 2 },
      { itemId: 'red_mushroom', count: 1 },
    ],
    summary: 'Fold fresh farm eggs with mushrooms over oak embers (+40 HP when eaten).',
  },
  {
    id: 'cook_highland_cheese',
    station: 'campfire',
    outputItemId: 'highland_cheese',
    outputCount: 1,
    ingredients: [
      { itemId: 'fresh_milk', count: 2 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Warm and press fresh milk into aged golden cheese (+55 HP · high barter value!).',
  },
  {
    id: 'cook_grilled_trout',
    station: 'campfire',
    outputItemId: 'grilled_fish',
    outputCount: 1,
    ingredients: [
      { itemId: 'brook_trout', count: 1 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Skewer and grill fresh Brook Trout over oak coals (+38 HP).',
  },
  {
    id: 'cook_grilled_perch',
    station: 'campfire',
    outputItemId: 'grilled_fish',
    outputCount: 1,
    ingredients: [
      { itemId: 'pond_perch', count: 1 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Grill Golden Perch crispy over campfire embers (+38 HP).',
  },
  {
    id: 'cook_smoked_salmon',
    station: 'campfire',
    outputItemId: 'smoked_salmon',
    outputCount: 1,
    ingredients: [
      { itemId: 'highland_salmon', count: 1 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Slow-smoke Highland Salmon for rich flavor & strong trade value (+60 HP).',
  },
  {
    id: 'cook_fish_chowder',
    station: 'campfire',
    outputItemId: 'fish_chowder',
    outputCount: 1,
    ingredients: [
      { itemId: 'silver_pike', count: 1 },
      { itemId: 'turnip', count: 1 },
      { itemId: 'fresh_milk', count: 1 },
    ],
    summary: 'Creamy Silver Lake Pike chowder simmered with farm turnip & milk (+75 HP).',
  },
  {
    id: 'cook_salmon_chowder',
    station: 'campfire',
    outputItemId: 'fish_chowder',
    outputCount: 1,
    ingredients: [
      { itemId: 'highland_salmon', count: 1 },
      { itemId: 'turnip', count: 1 },
      { itemId: 'fresh_milk', count: 1 },
    ],
    summary: 'Rich Highland Salmon chowder simmered with turnip & fresh milk (+75 HP).',
  },
  {
    id: 'cook_salted_cod',
    station: 'campfire',
    outputItemId: 'salted_cod',
    outputCount: 1,
    ingredients: [
      { itemId: 'highland_cod', count: 1 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Salt-cure and roast Highland Ocean Cod for voyaging (+50 HP).',
  },
  {
    id: 'craft_animal_feed_campfire',
    station: 'campfire',
    outputItemId: 'animal_feed',
    outputCount: 3,
    ingredients: [
      { itemId: 'wheat', count: 1 },
      { itemId: 'turnip', count: 1 },
    ],
    summary: 'Mix wheat and turnips into 3× Animal Feed for taming & feeding livestock.',
  },
  {
    id: 'cook_herbal_poultice_campfire',
    station: 'campfire',
    outputItemId: 'herbal_poultice',
    outputCount: 1,
    ingredients: [
      { itemId: 'wild_berries', count: 2 },
      { itemId: 'red_mushroom', count: 1 },
    ],
    summary: 'Steep crushed berries & mushrooms into a starter Herbal Poultice (+35 HP · cures Tier 1 Fever/Wounds).',
  },
  {
    id: 'smelt_iron_campfire',
    station: 'campfire',
    outputItemId: 'iron_ingot',
    outputCount: 1,
    ingredients: [
      { itemId: 'iron_ore', count: 2 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Smelt raw hematite ironstone over hot oak embers into a usable Iron Ingot.',
  },
  {
    id: 'smelt_silver_campfire',
    station: 'campfire',
    outputItemId: 'silver_ingot',
    outputCount: 1,
    ingredients: [
      { itemId: 'silver_ore', count: 2 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Smelt raw cave silver ore into a refined Silver Ingot.',
  },
  {
    id: 'smelt_gold_campfire',
    station: 'campfire',
    outputItemId: 'gold_ingot',
    outputCount: 1,
    ingredients: [
      { itemId: 'gold_ore', count: 2 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Smelt raw cavern gold ore into a gleaming Gold Ingot.',
  },

  // Craftsman's Workbench Recipes (Storage, Iron Tool Upgrades, Backpack Expansion)
  {
    id: 'craft_storage_chest',
    station: 'workbench',
    outputItemId: 'storage_chest',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 6 },
      { itemId: 'rough_stone', count: 1 },
    ],
    summary: 'Placeable 18-slot wooden storage chest. Chests inside town feed crafting & building!',
  },
  {
    id: 'smelt_iron_workbench',
    station: 'workbench',
    outputItemId: 'iron_ingot',
    outputCount: 1,
    ingredients: [
      { itemId: 'iron_ore', count: 2 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Refine raw iron ore into a solid Iron Ingot for upgraded tools.',
  },
  {
    id: 'smelt_silver_workbench',
    station: 'workbench',
    outputItemId: 'silver_ingot',
    outputCount: 1,
    ingredients: [
      { itemId: 'silver_ore', count: 2 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Refine raw cave silver ore into a lustrous Silver Ingot.',
  },
  {
    id: 'smelt_gold_workbench',
    station: 'workbench',
    outputItemId: 'gold_ingot',
    outputCount: 1,
    ingredients: [
      { itemId: 'gold_ore', count: 2 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'Refine raw cave gold ore into a solid Gold Ingot.',
  },
  {
    id: 'craft_rustic_sword',
    station: 'workbench',
    outputItemId: 'rustic_sword',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 1 },
    ],
    summary: 'Reliable starter blade (8 Attack Power) to arm Village Guards or Soldiers.',
  },
  {
    id: 'craft_iron_sword',
    station: 'workbench',
    outputItemId: 'iron_sword',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 3 },
      { itemId: 'wild_hide', count: 2 },
    ],
    summary: 'Upgraded forged Highland longsword (15 Attack Power — nearly 2× starter sword!).',
  },
  {
    id: 'craft_silver_sword',
    station: 'workbench',
    outputItemId: 'silver_sword',
    outputCount: 1,
    ingredients: [
      { itemId: 'silver_ingot', count: 3 },
      { itemId: 'highland_crystal', count: 1 },
      { itemId: 'spider_silk', count: 2 },
    ],
    summary: 'Silver-edged crystal-pommel blade (20 Attack Power — forged from rare cave spoils!).',
  },
  {
    id: 'craft_guard_leather_armor',
    station: 'workbench',
    outputItemId: 'guard_leather_armor',
    outputCount: 1,
    ingredients: [
      { itemId: 'wild_hide', count: 4 },
      { itemId: 'timber_log', count: 2 },
    ],
    summary: 'Light quilted leather armor (+20 Max HP, 15% Defense) for Village Guards.',
  },
  {
    id: 'craft_soldier_iron_armor',
    station: 'workbench',
    outputItemId: 'soldier_iron_armor',
    outputCount: 1,
    ingredients: [
      { itemId: 'iron_ingot', count: 3 },
      { itemId: 'wild_hide', count: 3 },
    ],
    summary: 'Iron chainmail & pauldrons (+45 Max HP, 30% Defense) for frontline Soldiers.',
  },
  {
    id: 'craft_knight_plate_armor',
    station: 'workbench',
    outputItemId: 'knight_plate_armor',
    outputCount: 1,
    ingredients: [
      { itemId: 'iron_ingot', count: 4 },
      { itemId: 'silver_ingot', count: 2 },
      { itemId: 'wild_hide', count: 2 },
    ],
    summary: 'Masterwork steel cuirass (+70 Max HP, 42% Defense) for elite village defenders.',
  },
  {
    id: 'craft_iron_hammer',
    station: 'workbench',
    outputItemId: 'iron_hammer',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 2 },
    ],
    summary: 'Upgraded Hammer with 2× build speed (+2 progress per strike!).',
  },
  {
    id: 'craft_iron_axe',
    station: 'workbench',
    outputItemId: 'iron_axe',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 2 },
    ],
    summary: 'Upgraded Axe with 2× woodcutting power (fells trees & logs twice as fast!).',
  },
  {
    id: 'craft_steel_pickaxe',
    station: 'workbench',
    outputItemId: 'steel_pickaxe',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 2 },
    ],
    summary: 'Upgraded Pickaxe with 2× mining power (shatters boulders & iron ore in half the hits!).',
  },
  {
    id: 'craft_pack_satchel',
    station: 'workbench',
    outputItemId: 'pack_satchel',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 4 },
      { itemId: 'wheat', count: 4 },
      { itemId: 'iron_ingot', count: 2 },
    ],
    summary: 'Immediately unlocks the next locked Backpack row (+9 permanent inventory slots)!',
    specialAction: 'upgrade_backpack',
  },
  {
    id: 'craft_animal_feed_workbench',
    station: 'workbench',
    outputItemId: 'animal_feed',
    outputCount: 4,
    ingredients: [
      { itemId: 'wheat', count: 1 },
      { itemId: 'carrot', count: 1 },
    ],
    summary: 'Prepares 4× balanced Animal Feed from wheat & carrots for taming and raising herds.',
  },
  {
    id: 'craft_wool_satchel',
    station: 'workbench',
    outputItemId: 'pack_satchel',
    outputCount: 1,
    ingredients: [
      { itemId: 'wool_fleece', count: 4 },
      { itemId: 'wild_hide', count: 2 },
      { itemId: 'iron_ingot', count: 2 },
    ],
    summary: 'Soft wool-lined Travel Satchel unlocking the next Backpack row (+9 permanent slots)!',
    specialAction: 'upgrade_backpack',
  },
  {
    id: 'craft_wooden_fishing_rod',
    station: 'workbench',
    outputItemId: 'wooden_fishing_rod',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 4 },
      { itemId: 'iron_ore', count: 1 },
    ],
    summary: 'Starter ash Fishing Rod for catching Trout, Perch & Salmon along ponds and lakes.',
  },
  {
    id: 'craft_highland_fishing_rod',
    station: 'workbench',
    outputItemId: 'highland_fishing_rod',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 2 },
      { itemId: 'spider_silk', count: 2 },
    ],
    summary: 'Spider-silk rigged rod: faster bites, wider reel sweet spot & stronger Salmon/Pike odds!',
  },
  {
    id: 'craft_wooden_rowboat',
    station: 'workbench',
    outputItemId: 'wooden_rowboat',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 10 },
      { itemId: 'iron_ingot', count: 2 },
      { itemId: 'wild_hide', count: 2 },
    ],
    summary: 'Placeable Highland Rowboat for exploring deep lakes & fishing open water spots.',
  },
  {
    id: 'craft_wedding_ring',
    station: 'workbench',
    outputItemId: 'wedding_ring',
    outputCount: 1,
    ingredients: [
      { itemId: 'gold_ingot', count: 1 },
      { itemId: 'silver_ingot', count: 1 },
    ],
    summary: 'Braided Highland Promise Ring to propose marriage to a 4+ Heart adult resident (requires a private Family Home).',
  },

  // Blacksmith Forge Recipes (Bulk Smelting + Masterwork Arms & Armor)
  {
    id: 'forge_bulk_iron',
    station: 'forge',
    outputItemId: 'iron_ingot',
    outputCount: 2,
    ingredients: [
      { itemId: 'iron_ore', count: 3 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'High-heat bellows smelting: yields 2× Iron Ingots from 3 raw ore.',
  },
  {
    id: 'forge_bulk_silver',
    station: 'forge',
    outputItemId: 'silver_ingot',
    outputCount: 2,
    ingredients: [
      { itemId: 'silver_ore', count: 3 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'High-heat bellows smelting: yields 2× Silver Ingots from 3 raw ore.',
  },
  {
    id: 'forge_bulk_gold',
    station: 'forge',
    outputItemId: 'gold_ingot',
    outputCount: 2,
    ingredients: [
      { itemId: 'gold_ore', count: 3 },
      { itemId: 'timber_log', count: 1 },
    ],
    summary: 'High-heat bellows smelting: yields 2× Gold Ingots from 3 raw ore.',
  },
  {
    id: 'forge_iron_sword',
    station: 'forge',
    outputItemId: 'iron_sword',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 3 },
      { itemId: 'wild_hide', count: 2 },
    ],
    summary: 'Forged Highland longsword (15 Attack Power).',
  },
  {
    id: 'forge_silver_sword',
    station: 'forge',
    outputItemId: 'silver_sword',
    outputCount: 1,
    ingredients: [
      { itemId: 'silver_ingot', count: 3 },
      { itemId: 'highland_crystal', count: 1 },
      { itemId: 'spider_silk', count: 2 },
    ],
    summary: 'Silver-edged crystal-pommel blade (20 Attack Power).',
  },
  {
    id: 'forge_steel_sword',
    station: 'forge',
    outputItemId: 'steel_sword',
    outputCount: 1,
    ingredients: [
      { itemId: 'iron_ingot', count: 4 },
      { itemId: 'silver_ingot', count: 2 },
      { itemId: 'highland_crystal', count: 2 },
    ],
    summary: 'Masterwork Highland Steel Sword (24 Attack Power — peak forged blade!).',
  },
  {
    id: 'forge_soldier_iron_armor',
    station: 'forge',
    outputItemId: 'soldier_iron_armor',
    outputCount: 1,
    ingredients: [
      { itemId: 'iron_ingot', count: 3 },
      { itemId: 'wild_hide', count: 3 },
    ],
    summary: 'Iron chainmail & pauldrons (+45 Max HP, 30% Defense).',
  },
  {
    id: 'forge_knight_plate_armor',
    station: 'forge',
    outputItemId: 'knight_plate_armor',
    outputCount: 1,
    ingredients: [
      { itemId: 'iron_ingot', count: 4 },
      { itemId: 'silver_ingot', count: 2 },
      { itemId: 'wild_hide', count: 2 },
    ],
    summary: 'Masterwork steel cuirass (+70 Max HP, 42% Defense).',
  },
  {
    id: 'forge_iron_hammer',
    station: 'forge',
    outputItemId: 'iron_hammer',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 2 },
    ],
    summary: 'Upgraded Hammer with 2× build speed.',
  },
  {
    id: 'forge_iron_axe',
    station: 'forge',
    outputItemId: 'iron_axe',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 2 },
    ],
    summary: 'Upgraded Axe with 2× woodcutting power.',
  },
  {
    id: 'forge_steel_pickaxe',
    station: 'forge',
    outputItemId: 'steel_pickaxe',
    outputCount: 1,
    ingredients: [
      { itemId: 'timber_log', count: 3 },
      { itemId: 'iron_ingot', count: 2 },
    ],
    summary: 'Upgraded Pickaxe with 2× mining power.',
  },
  {
    id: 'forge_wedding_ring',
    station: 'forge',
    outputItemId: 'wedding_ring',
    outputCount: 1,
    ingredients: [
      { itemId: 'gold_ingot', count: 1 },
      { itemId: 'silver_ingot', count: 1 },
    ],
    summary: 'Masterwork braided Highland Promise Ring to propose marriage to a 4+ Heart adult resident.',
  },

  // Village Infirmary / Apothecary Recipes (Medicines & Tonics)
  {
    id: 'brew_herbal_poultice',
    station: 'infirmary',
    outputItemId: 'herbal_poultice',
    outputCount: 2,
    ingredients: [
      { itemId: 'wild_berries', count: 2 },
      { itemId: 'red_mushroom', count: 1 },
    ],
    summary: 'Apothecary batch: brews 2× Herbal Poultices (+35 HP · cures Battle Wounds & Highland Fever).',
  },
  {
    id: 'brew_healing_salve_cave',
    station: 'infirmary',
    outputItemId: 'healing_salve',
    outputCount: 2,
    ingredients: [
      { itemId: 'slime_gel', count: 1 },
      { itemId: 'red_mushroom', count: 2 },
      { itemId: 'wild_berries', count: 1 },
    ],
    summary: 'Soothing slime-gel balm (+55 HP · cures up to Tier 2 Highland Chills).',
  },
  {
    id: 'brew_healing_salve_farm',
    station: 'infirmary',
    outputItemId: 'healing_salve',
    outputCount: 1,
    ingredients: [
      { itemId: 'fresh_milk', count: 1 },
      { itemId: 'wild_berries', count: 2 },
      { itemId: 'carrot', count: 1 },
    ],
    summary: 'Farmstead cream salve (+55 HP · cures up to Tier 2 Highland Chills).',
  },
  {
    id: 'brew_crystal_elixir',
    station: 'infirmary',
    outputItemId: 'crystal_elixir',
    outputCount: 2,
    ingredients: [
      { itemId: 'highland_crystal', count: 1 },
      { itemId: 'spider_silk', count: 1 },
      { itemId: 'red_mushroom', count: 2 },
      { itemId: 'fresh_milk', count: 1 },
    ],
    summary: 'Masterwork tonic brewed from deep-cave spoils (+90 HP · cures Tier 3 Highland Blight).',
  },
  // Expanded Orchard, Beehive & Shrine-Unlocked Recipes
  {
    id: 'cook_spiced_cider',
    station: 'campfire',
    outputItemId: 'spiced_cider',
    outputCount: 1,
    ingredients: [
      { itemId: 'highland_apple', count: 2 },
      { itemId: 'wild_honey', count: 1 },
    ],
    summary: 'Warm spiced orchard apple cider sweetened with hive honey (+48 HP).',
  },
  {
    id: 'cook_honey_feast',
    station: 'campfire',
    outputItemId: 'honey_feast',
    outputCount: 1,
    requiredUnlockId: 'honey_glazed_feast',
    ingredients: [
      { itemId: 'autumn_pumpkin', count: 1 },
      { itemId: 'highland_apple', count: 1 },
      { itemId: 'wild_honey', count: 1 },
      { itemId: 'roasted_meat', count: 1 },
    ],
    summary: 'Ancient Harvest Shrine banquet (+110 HP when eaten!).',
  },
  {
    id: 'brew_frostroot_elixir',
    station: 'infirmary',
    outputItemId: 'frostroot_elixir',
    outputCount: 1,
    requiredUnlockId: 'frostroot_elixir',
    ingredients: [
      { itemId: 'winter_frostroot', count: 2 },
      { itemId: 'wild_honey', count: 1 },
      { itemId: 'highland_crystal', count: 1 },
    ],
    summary: 'Ancient Frostroot Shrine tonic (+100 HP · Tier 3 panacea cures any sickness!).',
  },
  {
    id: 'refine_waystone_crystal',
    station: 'workbench',
    outputItemId: 'highland_crystal',
    outputCount: 2,
    requiredUnlockId: 'waystone_crystal_charm',
    ingredients: [
      { itemId: 'gold_ore', count: 2 },
      { itemId: 'silver_ore', count: 2 },
      { itemId: 'rough_stone', count: 2 },
    ],
    summary: 'Wayfarer Shrine rite: refines gold & silver ore into 2× Highland Crystals for Waystones.',
  },
  {
    id: 'forge_runic_blade',
    station: 'forge',
    outputItemId: 'runic_blade',
    outputCount: 1,
    requiredUnlockId: 'runic_highland_blade',
    ingredients: [
      { itemId: 'silver_ingot', count: 2 },
      { itemId: 'gold_ingot', count: 2 },
      { itemId: 'highland_crystal', count: 2 },
      { itemId: 'iron_ingot', count: 2 },
    ],
    summary: 'Runeblade Monolith greatsword humming with ancient power (28 ATK!).',
  },
  {
    id: 'forge_spiderfang_blade',
    station: 'forge',
    outputItemId: 'spiderfang_blade',
    outputCount: 1,
    ingredients: [
      { itemId: 'spider_silk', count: 4 },
      { itemId: 'silver_ingot', count: 2 },
      { itemId: 'slime_gel', count: 2 },
    ],
    summary: 'Serrated fang blade crafted from Fungal Grotto spoils (22 ATK).',
  },
  {
    id: 'forge_warchief_cleaver',
    station: 'forge',
    outputItemId: 'warchief_cleaver',
    outputCount: 1,
    ingredients: [
      { itemId: 'iron_ingot', count: 4 },
      { itemId: 'gold_ingot', count: 2 },
      { itemId: 'wild_hide', count: 2 },
    ],
    summary: 'Heavy notched iron cleaver matching the Goblin Warchief (25 ATK).',
  },
  {
    id: 'forge_crystal_aegis_armor',
    station: 'forge',
    outputItemId: 'crystal_aegis_armor',
    outputCount: 1,
    ingredients: [
      { itemId: 'highland_crystal', count: 4 },
      { itemId: 'silver_ingot', count: 3 },
      { itemId: 'iron_ingot', count: 4 },
      { itemId: 'wild_hide', count: 2 },
    ],
    summary: 'Crystal-inlaid slate plate armor (+85 Max HP, 46% DEF).',
  },
  {
    id: 'forge_briar_longblade',
    station: 'forge',
    outputItemId: 'briar_longblade',
    outputCount: 1,
    ingredients: [
      { itemId: 'silver_ingot', count: 2 },
      { itemId: 'iron_ingot', count: 2 },
      { itemId: 'wild_hide', count: 3 },
    ],
    summary: 'Slender ranger longblade of the Briarwood Keep (23 ATK).',
  },
  {
    id: 'forge_frostpeak_battleaxe',
    station: 'forge',
    outputItemId: 'frostpeak_battleaxe',
    outputCount: 1,
    ingredients: [
      { itemId: 'gold_ingot', count: 2 },
      { itemId: 'iron_ingot', count: 4 },
      { itemId: 'winter_frostroot', count: 2 },
    ],
    summary: 'Alpine twin-bladed greataxe of Frostpeak Bastion (27 ATK).',
  },
];

export function getRecipesForStation(station: CraftingStationKind): CraftingRecipe[] {
  return CRAFTING_RECIPES.filter((r) => r.station === station);
}

export function canCraftRecipe(
  recipe: CraftingRecipe,
  inventory: PlayerInventory,
  storage: StorageManager,
  inTown: boolean,
  unlockedRecipeIds?: ReadonlySet<string>,
): { ok: boolean; reason?: string; locked?: boolean } {
  if (recipe.requiredUnlockId && (!unlockedRecipeIds || !unlockedRecipeIds.has(recipe.requiredUnlockId))) {
    return { ok: false, locked: true, reason: 'Discover at an Ancient Shrine' };
  }
  if (recipe.specialAction === 'upgrade_backpack' && inventory.unlockedBackpackRows >= MAX_BACKPACK_ROWS) {
    return { ok: false, reason: 'Backpack already at maximum capacity!' };
  }
  for (const ing of recipe.ingredients) {
    const have = storage.getAvailableCount(ing.itemId, inventory, inTown);
    if (have < ing.count) {
      return { ok: false, reason: `Need ${ing.count} ${getItemDef(ing.itemId).name}` };
    }
  }
  return { ok: true };
}

export function executeCraftRecipe(
  recipe: CraftingRecipe,
  inventory: PlayerInventory,
  storage: StorageManager,
  inTown: boolean,
  unlockedRecipeIds?: ReadonlySet<string>,
): { crafted: boolean; message: string } {
  const check = canCraftRecipe(recipe, inventory, storage, inTown, unlockedRecipeIds);
  if (!check.ok) {
    return { crafted: false, message: check.reason ?? 'Missing ingredients.' };
  }

  for (const ing of recipe.ingredients) {
    storage.consumeAvailable(ing.itemId, ing.count, inventory, inTown);
  }

  if (recipe.specialAction === 'upgrade_backpack') {
    inventory.upgradeBackpackRow();
    return {
      crafted: true,
      message: `Crafted Leather Travel Satchel! Unlocked Backpack Row ${inventory.unlockedBackpackRows} (+9 slots)!`,
    };
  }

  const leftover = inventory.addItem(recipe.outputItemId, recipe.outputCount);
  const outName = getItemDef(recipe.outputItemId).name;
  if (leftover > 0) {
    return {
      crafted: true,
      message: `Crafted ${outName} (Pack full — make space before crafting more!).`,
    };
  }
  return {
    crafted: true,
    message: `Crafted ${recipe.outputCount > 1 ? `${recipe.outputCount}× ` : ''}${outName}!`,
  };
}
