/**
 * Pure TypeScript Item Catalog (zero PixiJS / DOM dependencies — multiplayer-ready `src/sim/`).
 * Every item icon originates from our palette-locked Clear-Sky Highland 40 PNG sprite pipeline.
 */

export type ItemCategory = 'tool' | 'weapon' | 'armor' | 'resource' | 'consumable' | 'seed' | 'placeable' | 'upgrade';
export type ToolKind = 'axe' | 'pickaxe' | 'hammer' | 'sword' | 'hoe' | 'watering_can' | 'fishing_rod';

export interface ItemDef {
  readonly id: ItemId;
  readonly name: string;
  readonly category: ItemCategory;
  readonly toolKind?: ToolKind;
  readonly maxStack: number;
  readonly iconPath: string;
  readonly description: string;
  readonly chopPower?: number;
  readonly minePower?: number;
  readonly buildPower?: number;
  readonly fishPower?: number;
  readonly attackPower?: number;
  readonly bonusMaxHp?: number;
  readonly defense?: number;
  readonly healAmount?: number;
  /** Medicine tier (1 = Poultice, 2 = Salve, 3 = Crystal Panacea) for curing villager ailments */
  readonly medicineTier?: 1 | 2 | 3;
  /** Direct HP restored when administering this medicine to a villager */
  readonly villagerHealAmount?: number;
}

export type ItemId =
  | 'hand_axe'
  | 'rustic_sword'
  | 'stone_pickaxe'
  | 'wooden_hammer'
  | 'iron_hoe'
  | 'watering_can'
  | 'iron_hammer'
  | 'iron_axe'
  | 'steel_pickaxe'
  | 'iron_sword'
  | 'steel_sword'
  | 'silver_sword'
  | 'guard_leather_armor'
  | 'soldier_iron_armor'
  | 'knight_plate_armor'
  | 'timber_log'
  | 'rough_stone'
  | 'iron_ore'
  | 'iron_ingot'
  | 'silver_ore'
  | 'silver_ingot'
  | 'gold_ore'
  | 'gold_ingot'
  | 'highland_crystal'
  | 'slime_gel'
  | 'spider_silk'
  | 'wild_hide'
  | 'raw_meat'
  | 'storage_chest'
  | 'pack_satchel'
  | 'tree_sapling'
  | 'turnip_seed'
  | 'wheat_seed'
  | 'carrot_seed'
  | 'turnip'
  | 'wheat'
  | 'carrot'
  | 'wild_berries'
  | 'red_mushroom'
  | 'root_stew'
  | 'berry_tart'
  | 'roasted_meat'
  | 'animal_feed'
  | 'fresh_egg'
  | 'wool_fleece'
  | 'fresh_milk'
  | 'highland_cheese'
  | 'highland_omelet'
  | 'wooden_fishing_rod'
  | 'highland_fishing_rod'
  | 'wooden_rowboat'
  | 'brook_trout'
  | 'pond_perch'
  | 'highland_salmon'
  | 'silver_pike'
  | 'grilled_fish'
  | 'smoked_salmon'
  | 'fish_chowder'
  | 'highland_cod'
  | 'sea_bass'
  | 'salted_cod'
  | 'herbal_poultice'
  | 'healing_salve'
  | 'crystal_elixir'
  | 'wedding_ring'
  | 'melon_seed'
  | 'sun_melon'
  | 'pumpkin_seed'
  | 'autumn_pumpkin'
  | 'frostroot_seed'
  | 'winter_frostroot'
  | 'apple_sapling'
  | 'highland_apple'
  | 'pear_sapling'
  | 'golden_pear'
  | 'wild_honey'
  | 'spiced_cider'
  | 'honey_feast'
  | 'frostroot_elixir'
  | 'runic_blade'
  | 'spiderfang_blade'
  | 'warchief_cleaver'
  | 'crystal_aegis_armor'
  | 'briar_longblade'
  | 'frostpeak_battleaxe'
  | 'blossom_cake'
  | 'solstice_punch'
  | 'harvest_pie'
  | 'frosttide_loaf';

export const ITEM_DEFS: Record<ItemId, ItemDef> = {
  hand_axe: {
    id: 'hand_axe',
    name: "Woodsman's Axe",
    category: 'tool',
    toolKind: 'axe',
    maxStack: 1,
    iconPath: '/assets/icons/icon_axe.png',
    description: 'Sturdy forged iron hand axe. Required to chop down forest trees for timber.',
    chopPower: 1,
  },
  rustic_sword: {
    id: 'rustic_sword',
    name: 'Frontier Short Sword',
    category: 'weapon',
    toolKind: 'sword',
    maxStack: 1,
    iconPath: '/assets/icons/icon_sword.png',
    description: 'Balanced steel blade for defending camp against wild beasts and bandits.',
    attackPower: 8,
  },
  stone_pickaxe: {
    id: 'stone_pickaxe',
    name: 'Iron Pickaxe',
    category: 'tool',
    toolKind: 'pickaxe',
    maxStack: 1,
    iconPath: '/assets/icons/icon_pickaxe.png',
    description: 'Heavy forged pick for breaking highland boulders and mining surface iron ore deposits.',
    minePower: 1,
  },
  wooden_hammer: {
    id: 'wooden_hammer',
    name: "Builder's Hammer",
    category: 'tool',
    toolKind: 'hammer',
    maxStack: 1,
    iconPath: '/assets/icons/icon_hammer.png',
    description: 'Sturdy carpenter hammer for constructing and upgrading buildings. Upgraded hammers build faster.',
    buildPower: 1,
  },
  iron_hoe: {
    id: 'iron_hoe',
    name: 'Garden Hoe',
    category: 'tool',
    toolKind: 'hoe',
    maxStack: 1,
    iconPath: '/assets/icons/icon_hoe.png',
    description: 'Forged highland hoe for tilling open grass and moss into rich farmland beds.',
  },
  watering_can: {
    id: 'watering_can',
    name: 'Watering Can',
    category: 'tool',
    toolKind: 'watering_can',
    maxStack: 1,
    iconPath: '/assets/icons/icon_watering_can.png',
    description: 'Rustic tin watering can. Water tilled crops to speed growth; refill anytime at the forest pond.',
  },
  iron_hammer: {
    id: 'iron_hammer',
    name: "Iron Builder's Hammer",
    category: 'tool',
    toolKind: 'hammer',
    maxStack: 1,
    iconPath: '/assets/icons/icon_iron_hammer.png',
    description: 'Heavy iron-headed carpenter hammer with brass bands. Builds and upgrades structures 2× faster.',
    buildPower: 2,
  },
  iron_axe: {
    id: 'iron_axe',
    name: 'Tempered Iron Axe',
    category: 'tool',
    toolKind: 'axe',
    maxStack: 1,
    iconPath: '/assets/icons/icon_iron_axe.png',
    description: 'Keen forged iron axe that fells trees, stumps, and fallen logs twice as fast.',
    chopPower: 2,
  },
  steel_pickaxe: {
    id: 'steel_pickaxe',
    name: 'Reinforced Pickaxe',
    category: 'tool',
    toolKind: 'pickaxe',
    maxStack: 1,
    iconPath: '/assets/icons/icon_steel_pickaxe.png',
    description: 'Heavy double-pointed iron pick that shatters highland stone and iron ore deposits 2× faster.',
    minePower: 2,
  },
  iron_sword: {
    id: 'iron_sword',
    name: 'Tempered Iron Sword',
    category: 'weapon',
    toolKind: 'sword',
    maxStack: 1,
    iconPath: '/assets/icons/icon_iron_sword.png',
    description: 'Keen forged highland longsword with brass crossguard. Deals heavy melee damage and parries bandit steel cleanly.',
    attackPower: 15,
  },
  steel_sword: {
    id: 'steel_sword',
    name: 'Highland Steel Sword',
    category: 'weapon',
    toolKind: 'sword',
    maxStack: 1,
    iconPath: '/assets/icons/icon_steel_sword.png',
    description: 'Masterwork folded-steel blade claimed from the Bandit King’s fortress chest. Cleaves foes with devastating power.',
    attackPower: 24,
  },
  silver_sword: {
    id: 'silver_sword',
    name: 'Silver-Edged Highland Sword',
    category: 'weapon',
    toolKind: 'sword',
    maxStack: 1,
    iconPath: '/assets/icons/icon_silver_sword.png',
    description: 'Gleaming forged silver blade inlaid with a cavern crystal pommel. Slices cleanly through cave monsters.',
    attackPower: 20,
  },
  guard_leather_armor: {
    id: 'guard_leather_armor',
    name: 'Guard Leather Jerkin',
    category: 'armor',
    maxStack: 1,
    iconPath: '/assets/icons/icon_guard_leather_armor.png',
    description: 'Quilted walnut leather armor with brass buckles. Light protection for Village Guards.',
    bonusMaxHp: 20,
    defense: 15,
  },
  soldier_iron_armor: {
    id: 'soldier_iron_armor',
    name: 'Soldier Iron Mail',
    category: 'armor',
    maxStack: 1,
    iconPath: '/assets/icons/icon_soldier_iron_armor.png',
    description: 'Sturdy slate iron chainmail with shoulder pauldrons. Reliable frontline armor for Soldiers.',
    bonusMaxHp: 45,
    defense: 30,
  },
  knight_plate_armor: {
    id: 'knight_plate_armor',
    name: 'Highland Plate Armor',
    category: 'armor',
    maxStack: 1,
    iconPath: '/assets/icons/icon_knight_plate_armor.png',
    description: 'Masterwork silver-steel cuirass trimmed with gold rivets and cobalt tabard. Heavy battlefield protection.',
    bonusMaxHp: 70,
    defense: 42,
  },
  timber_log: {
    id: 'timber_log',
    name: 'Timber Log',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_wood.png',
    description: 'Freshly felled highland timber used for building homes, walls, and campfires.',
  },
  rough_stone: {
    id: 'rough_stone',
    name: 'Highland Stone',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_stone.png',
    description: 'Weathered grey limestone chunks for hearths, foundations, and stonework.',
  },
  iron_ore: {
    id: 'iron_ore',
    name: 'Raw Iron Ore',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_iron_ore.png',
    description: 'Dense hematite-veined ironstone mined from highland outcrops. Smelt into iron bars at a campfire or workbench.',
  },
  iron_ingot: {
    id: 'iron_ingot',
    name: 'Iron Ingot',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_iron_ingot.png',
    description: 'Refined highland iron bar forged for upgraded tools, reinforced chests, and sturdy hardware.',
  },
  silver_ore: {
    id: 'silver_ore',
    name: 'Raw Silver Ore',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_silver_ore.png',
    description: 'Pale gleaming silver veins mined deep inside highland caves. Smelt into Silver Ingots.',
  },
  silver_ingot: {
    id: 'silver_ingot',
    name: 'Silver Ingot',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_silver_ingot.png',
    description: 'Refined lustrous silver bar prized for fine blades, warded gear, and highland trade.',
  },
  gold_ore: {
    id: 'gold_ore',
    name: 'Raw Gold Ore',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_gold_ore.png',
    description: 'Rich amber-gold ore nuggets chipped from deep cavern walls. Smelt into Gold Ingots.',
  },
  gold_ingot: {
    id: 'gold_ingot',
    name: 'Gold Ingot',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_gold_ingot.png',
    description: 'Heavy gleaming gold bar sought by merchants, artisans, and rival cities.',
  },
  highland_crystal: {
    id: 'highland_crystal',
    name: 'Highland Crystal',
    category: 'resource',
    maxStack: 50,
    iconPath: '/assets/icons/icon_highland_crystal.png',
    description: 'Rare glowing teal mineral harvested from deep crystal caverns. Used in masterwork weapons and future lamps.',
  },
  slime_gel: {
    id: 'slime_gel',
    name: 'Cave Slime Gel',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_slime_gel.png',
    description: 'Bouncy translucent teal jelly dropped by Cave Slimes. Useful for alchemical poultices and waterproofing.',
  },
  spider_silk: {
    id: 'spider_silk',
    name: 'Cavern Spider Silk',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_spider_silk.png',
    description: 'Strong ivory webbing spun by Cavern Spiders. Ideal for sturdy sword wraps, bowstrings, and sutures.',
  },
  wild_hide: {
    id: 'wild_hide',
    name: 'Wild Hide',
    category: 'resource',
    maxStack: 50,
    iconPath: '/assets/icons/icon_wild_hide.png',
    description: 'Tough woodland pelt gathered from wild boars and highland wolves. Used for leatherwork and weapon grips.',
  },
  raw_meat: {
    id: 'raw_meat',
    name: 'Raw Wild Meat',
    category: 'resource',
    maxStack: 30,
    iconPath: '/assets/icons/icon_raw_meat.png',
    description: 'Fresh cut of wild game. Sear over a campfire to cook a hearty Roasted Frontier Steak.',
  },
  storage_chest: {
    id: 'storage_chest',
    name: 'Wooden Storage Chest',
    category: 'placeable',
    maxStack: 10,
    iconPath: '/assets/icons/icon_storage_chest.png',
    description: 'Select on Quickbar and click open ground to place an 18-slot storage chest. Chests inside town feed crafting & building!',
  },
  pack_satchel: {
    id: 'pack_satchel',
    name: 'Leather Travel Satchel',
    category: 'upgrade',
    maxStack: 1,
    iconPath: '/assets/icons/icon_pack_satchel.png',
    description: 'Sturdy stitched expansion pouch that permanently unlocks an extra row (+9 slots) in your Backpack.',
  },
  tree_sapling: {
    id: 'tree_sapling',
    name: 'Tree Sapling',
    category: 'seed',
    maxStack: 50,
    iconPath: '/assets/icons/icon_sapling.png',
    description: 'A hardy woodland sprout. Can be replanted to regrow the surrounding forest.',
  },
  turnip_seed: {
    id: 'turnip_seed',
    name: 'Turnip Seeds',
    category: 'seed',
    maxStack: 50,
    iconPath: '/assets/icons/icon_turnip_seed.png',
    description: 'Fast-growing highland turnip seeds. Plant on tilled soil; grows fastest when watered.',
  },
  wheat_seed: {
    id: 'wheat_seed',
    name: 'Wheat Seeds',
    category: 'seed',
    maxStack: 50,
    iconPath: '/assets/icons/icon_wheat_seed.png',
    description: 'Hardy golden highland wheat grain. Thrives in tilled plots for future milling & baking.',
  },
  carrot_seed: {
    id: 'carrot_seed',
    name: 'Carrot Seeds',
    category: 'seed',
    maxStack: 50,
    iconPath: '/assets/icons/icon_carrot_seed.png',
    description: 'Crisp wild highland carrot seeds. Plant on tilled soil and water for a sweet harvest.',
  },
  turnip: {
    id: 'turnip',
    name: 'Highland Turnip',
    category: 'consumable',
    maxStack: 50,
    iconPath: '/assets/icons/icon_turnip.png',
    description: 'Plump, earthy highland turnip freshly pulled from tilled soil.',
    healAmount: 14,
  },
  wheat: {
    id: 'wheat',
    name: 'Golden Wheat',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_wheat.png',
    description: 'Sun-ripened highland wheat sheaf. Essential staple for village bakeries & livestock.',
  },
  carrot: {
    id: 'carrot',
    name: 'Wild Carrot',
    category: 'consumable',
    maxStack: 50,
    iconPath: '/assets/icons/icon_carrot.png',
    description: 'Sweet, crisp highland carrots harvested straight from the garden.',
    healAmount: 12,
  },
  wild_berries: {
    id: 'wild_berries',
    name: 'Wild Berries',
    category: 'consumable',
    maxStack: 30,
    iconPath: '/assets/icons/icon_berries.png',
    description: 'Sweet highland berries gathered from forest bushes. Restores a touch of health.',
    healAmount: 10,
  },
  red_mushroom: {
    id: 'red_mushroom',
    name: 'Woodland Mushroom',
    category: 'consumable',
    maxStack: 30,
    iconPath: '/assets/icons/icon_mushroom.png',
    description: 'Earthy forest cap found beside mossy logs. Useful for campfire stews and tonics.',
    healAmount: 8,
  },
  root_stew: {
    id: 'root_stew',
    name: 'Hearty Campfire Stew',
    category: 'consumable',
    maxStack: 20,
    iconPath: '/assets/icons/icon_root_stew.png',
    description: 'Warm highland turnip, carrot, and mushroom stew simmered over oak coals. Restores generous health.',
    healAmount: 35,
  },
  berry_tart: {
    id: 'berry_tart',
    name: 'Highland Berry Tart',
    category: 'consumable',
    maxStack: 20,
    iconPath: '/assets/icons/icon_berry_tart.png',
    description: 'Flaky golden wheat pastry filled with sweet wild berries. A frontier favorite.',
    healAmount: 30,
  },
  roasted_meat: {
    id: 'roasted_meat',
    name: 'Roasted Frontier Steak',
    category: 'consumable',
    maxStack: 20,
    iconPath: '/assets/icons/icon_roasted_meat.png',
    description: 'Sizzling oak-seared highland steak garnished with woodland herbs. Restores substantial health.',
    healAmount: 45,
  },
  animal_feed: {
    id: 'animal_feed',
    name: 'Animal Feed',
    category: 'resource',
    maxStack: 99,
    iconPath: '/assets/icons/icon_animal_feed.png',
    description: 'Balanced highland grain & root mix for feeding or taming any farm animal.',
  },
  fresh_egg: {
    id: 'fresh_egg',
    name: 'Fresh Farm Egg',
    category: 'consumable',
    maxStack: 50,
    iconPath: '/assets/icons/icon_fresh_egg.png',
    description: 'Warm speckled egg gathered from a Highland Chicken. Cook over the campfire into a Highland Omelet.',
    healAmount: 10,
  },
  wool_fleece: {
    id: 'wool_fleece',
    name: 'Highland Wool Fleece',
    category: 'resource',
    maxStack: 50,
    iconPath: '/assets/icons/icon_wool_fleece.png',
    description: 'Soft, thick sheep fleece prized by weavers, neighboring cities, and satchel makers.',
  },
  fresh_milk: {
    id: 'fresh_milk',
    name: 'Fresh Highland Milk',
    category: 'consumable',
    maxStack: 30,
    iconPath: '/assets/icons/icon_fresh_milk.png',
    description: 'Rich, creamy milk from a Highland Cow. Simmer over a campfire to make Highland Cheese.',
    healAmount: 20,
  },
  highland_cheese: {
    id: 'highland_cheese',
    name: 'Highland Cheese',
    category: 'consumable',
    maxStack: 30,
    iconPath: '/assets/icons/icon_highland_cheese.png',
    description: 'Aged golden wheel of rich farmstead cheese. High trade value & restores generous health.',
    healAmount: 55,
  },
  highland_omelet: {
    id: 'highland_omelet',
    name: 'Highland Omelet',
    category: 'consumable',
    maxStack: 30,
    iconPath: '/assets/icons/icon_highland_omelet.png',
    description: 'Fluffy folded farm eggs cooked with woodland mushrooms over oak embers.',
    healAmount: 40,
  },
  wooden_fishing_rod: {
    id: 'wooden_fishing_rod',
    name: 'Woodland Fishing Rod',
    category: 'tool',
    toolKind: 'fishing_rod',
    maxStack: 1,
    iconPath: '/assets/icons/icon_fishing_rod.png',
    description: 'Flexible carved ash fishing rod with cork bobber. Aim at Pond or Lake water and click to cast!',
    fishPower: 1,
  },
  highland_fishing_rod: {
    id: 'highland_fishing_rod',
    name: 'Reinforced Highland Rod',
    category: 'tool',
    toolKind: 'fishing_rod',
    maxStack: 1,
    iconPath: '/assets/icons/icon_highland_fishing_rod.png',
    description: 'Spider-silk rigged ironwood rod. Attracts faster bites, widens the reel bar & boosts rare lake catches!',
    fishPower: 2,
  },
  wooden_rowboat: {
    id: 'wooden_rowboat',
    name: 'Highland Rowboat',
    category: 'placeable',
    maxStack: 1,
    iconPath: '/assets/icons/icon_wooden_rowboat.png',
    description: 'Hand-crafted cedar rowboat with oars. Select on your Quickbar and click shoreline or dock water to launch!',
  },
  brook_trout: {
    id: 'brook_trout',
    name: 'Brook Trout',
    category: 'resource',
    maxStack: 30,
    iconPath: '/assets/icons/icon_brook_trout.png',
    description: 'Speckled Highland pond trout. Grill over a campfire for a hearty Campfire Grilled Fish.',
  },
  pond_perch: {
    id: 'pond_perch',
    name: 'Golden Perch',
    category: 'resource',
    maxStack: 30,
    iconPath: '/assets/icons/icon_pond_perch.png',
    description: 'Striped amber perch common in woodland ponds and shallow lake coves.',
  },
  highland_salmon: {
    id: 'highland_salmon',
    name: 'Highland Salmon',
    category: 'resource',
    maxStack: 30,
    iconPath: '/assets/icons/icon_highland_salmon.png',
    description: 'Prized silver-pink river and lake salmon. Smoke over oak coals or simmer in Fish Chowder.',
  },
  silver_pike: {
    id: 'silver_pike',
    name: 'Silver Lake Pike',
    category: 'resource',
    maxStack: 20,
    iconPath: '/assets/icons/icon_silver_pike.png',
    description: 'Formidable deep-lake predator caught from Lake Docks and Rowboats. High trade value & chowder ingredient!',
  },
  grilled_fish: {
    id: 'grilled_fish',
    name: 'Campfire Grilled Fish',
    category: 'consumable',
    maxStack: 20,
    iconPath: '/assets/icons/icon_grilled_fish.png',
    description: 'Fresh pond fish skewered and charred crisp over oak embers (+38 HP).',
    healAmount: 38,
  },
  smoked_salmon: {
    id: 'smoked_salmon',
    name: 'Smoked Highland Salmon',
    category: 'consumable',
    maxStack: 20,
    iconPath: '/assets/icons/icon_smoked_salmon.png',
    description: 'Tender hardwood-smoked salmon fillet prized by Ironhold and Thornwatch (+60 HP).',
    healAmount: 60,
  },
  fish_chowder: {
    id: 'fish_chowder',
    name: 'Highland Fish Chowder',
    category: 'consumable',
    maxStack: 20,
    iconPath: '/assets/icons/icon_fish_chowder.png',
    description: 'Rich creamy lake chowder simmered with turnip and fresh milk (+75 HP).',
    healAmount: 75,
  },
  highland_cod: {
    id: 'highland_cod',
    name: 'Highland Ocean Cod',
    category: 'resource',
    maxStack: 30,
    iconPath: '/assets/icons/icon_highland_cod.png',
    description: 'Plump cold-water ocean cod landed along the Highland coast or from deep-sea boats.',
  },
  sea_bass: {
    id: 'sea_bass',
    name: 'Silver Sea Bass',
    category: 'resource',
    maxStack: 25,
    iconPath: '/assets/icons/icon_sea_bass.png',
    description: 'Gleaming saltwater bass prized by coastal port cities like Saltmere and Oakhaven.',
  },
  salted_cod: {
    id: 'salted_cod',
    name: 'Salted Ocean Cod',
    category: 'consumable',
    maxStack: 25,
    iconPath: '/assets/icons/icon_salted_cod.png',
    description: 'Cured and grilled ocean cod fillet built for long voyages (+50 HP).',
    healAmount: 50,
  },
  herbal_poultice: {
    id: 'herbal_poultice',
    name: 'Highland Herbal Poultice',
    category: 'consumable',
    maxStack: 25,
    iconPath: '/assets/icons/icon_herbal_poultice.png',
    description: 'Warm crushed berry and mushroom wrap. Restores +35 HP and cures Battle Wounds or Highland Fever (Tier 1).',
    healAmount: 35,
    villagerHealAmount: 45,
    medicineTier: 1,
  },
  healing_salve: {
    id: 'healing_salve',
    name: 'Apothecary Healing Salve',
    category: 'consumable',
    maxStack: 25,
    iconPath: '/assets/icons/icon_healing_salve.png',
    description: 'Soothing medicinal balm brewed at the Infirmary. Restores +55 HP and cures up to Highland Chills (Tier 2).',
    healAmount: 55,
    villagerHealAmount: 75,
    medicineTier: 2,
  },
  crystal_elixir: {
    id: 'crystal_elixir',
    name: 'Highland Crystal Panacea',
    category: 'consumable',
    maxStack: 15,
    iconPath: '/assets/icons/icon_crystal_elixir.png',
    description: 'Radiant cavern crystal tonic crafted at the Infirmary. Restores +90 HP and cures even Highland Blight (Tier 3).',
    healAmount: 90,
    villagerHealAmount: 150,
    medicineTier: 3,
  },
  wedding_ring: {
    id: 'wedding_ring',
    name: 'Highland Promise Ring',
    category: 'upgrade',
    maxStack: 5,
    iconPath: '/assets/icons/icon_wedding_ring.png',
    description:
      'A gleaming braided gold-and-silver band. Propose marriage to an unmarried adult resident with 4+ Hearts and a private Family Home!',
  },
  melon_seed: {
    id: 'melon_seed',
    name: 'Sun Melon Seeds',
    category: 'seed',
    maxStack: 50,
    iconPath: '/assets/icons/icon_melon_seed.png',
    description: 'Plant in tilled soil. Thrives in Summer (+45% growth) and yields plump Sun Melons.',
  },
  sun_melon: {
    id: 'sun_melon',
    name: 'Highland Sun Melon',
    category: 'consumable',
    maxStack: 30,
    iconPath: '/assets/icons/icon_sun_melon.png',
    description: 'Sweet striped summer melon packed with cool juice (+32 HP).',
    healAmount: 32,
  },
  pumpkin_seed: {
    id: 'pumpkin_seed',
    name: 'Autumn Pumpkin Seeds',
    category: 'seed',
    maxStack: 50,
    iconPath: '/assets/icons/icon_pumpkin_seed.png',
    description: 'Plant in tilled soil. Thrives in Autumn (+50% growth) for hearty harvest gourds.',
  },
  autumn_pumpkin: {
    id: 'autumn_pumpkin',
    name: 'Autumn Pumpkin',
    category: 'resource',
    maxStack: 30,
    iconPath: '/assets/icons/icon_autumn_pumpkin.png',
    description: 'Plump ribbed harvest pumpkin prized for feasts and autumn trade.',
  },
  frostroot_seed: {
    id: 'frostroot_seed',
    name: 'Frostroot Seeds',
    category: 'seed',
    maxStack: 50,
    iconPath: '/assets/icons/icon_frostroot_seed.png',
    description: 'Winter-hardy Highland herb seeds. Grows straight through Winter (+40% faster in snow!).',
  },
  winter_frostroot: {
    id: 'winter_frostroot',
    name: 'Winter Frostroot',
    category: 'resource',
    maxStack: 30,
    iconPath: '/assets/icons/icon_winter_frostroot.png',
    description: 'Luminous pale ice-teal herb brewed into potent elixirs and winter tonics.',
  },
  apple_sapling: {
    id: 'apple_sapling',
    name: 'Apple Tree Sapling',
    category: 'placeable',
    maxStack: 20,
    iconPath: '/assets/icons/icon_apple_sapling.png',
    description: 'Plant on open meadow grass to grow a permanent harvestable Highland Apple Tree.',
  },
  highland_apple: {
    id: 'highland_apple',
    name: 'Highland Apple',
    category: 'consumable',
    maxStack: 30,
    iconPath: '/assets/icons/icon_highland_apple.png',
    description: 'Crisp crimson orchard apple (+22 HP). Brews into warm Spiced Cider with honey.',
    healAmount: 22,
  },
  pear_sapling: {
    id: 'pear_sapling',
    name: 'Pear Tree Sapling',
    category: 'placeable',
    maxStack: 20,
    iconPath: '/assets/icons/icon_pear_sapling.png',
    description: 'Plant on open meadow grass to grow a permanent harvestable Golden Pear Tree.',
  },
  golden_pear: {
    id: 'golden_pear',
    name: 'Golden Pear',
    category: 'consumable',
    maxStack: 30,
    iconPath: '/assets/icons/icon_golden_pear.png',
    description: 'Fragrant golden-amber orchard pear (+26 HP). High value at frontier markets.',
    healAmount: 26,
  },
  wild_honey: {
    id: 'wild_honey',
    name: 'Wild Highland Honey',
    category: 'consumable',
    maxStack: 30,
    iconPath: '/assets/icons/icon_wild_honey.png',
    description: 'Raw golden honey harvested from Wooden Beehives (+28 HP). Key to feasts & elixirs.',
    healAmount: 28,
  },
  spiced_cider: {
    id: 'spiced_cider',
    name: 'Spiced Apple Cider',
    category: 'consumable',
    maxStack: 20,
    iconPath: '/assets/icons/icon_spiced_cider.png',
    description: 'Steaming tankard of honey-spiced orchard cider (+48 HP).',
    healAmount: 48,
  },
  honey_feast: {
    id: 'honey_feast',
    name: 'Honey-Glazed Feast',
    category: 'consumable',
    maxStack: 10,
    iconPath: '/assets/icons/icon_honey_feast.png',
    description: 'Legendary shrine banquet of roast, pumpkin, apple & honey (+110 HP!).',
    healAmount: 110,
  },
  frostroot_elixir: {
    id: 'frostroot_elixir',
    name: 'Frostroot Elixir',
    category: 'consumable',
    maxStack: 15,
    iconPath: '/assets/icons/icon_frostroot_elixir.png',
    description: 'Ancient shrine tonic distilled from Winter Frostroot (+100 HP · Tier 3 panacea cures any ailment!).',
    healAmount: 100,
    villagerHealAmount: 140,
    medicineTier: 3,
  },
  runic_blade: {
    id: 'runic_blade',
    name: 'Runic Highland Blade',
    category: 'weapon',
    toolKind: 'sword',
    maxStack: 1,
    iconPath: '/assets/icons/icon_runic_blade.png',
    description: 'Masterwork shrine-inscribed greatsword humming with pale Highland runes (28 ATK!).',
    attackPower: 28,
  },
  spiderfang_blade: {
    id: 'spiderfang_blade',
    name: 'Spiderfang Blade',
    category: 'weapon',
    toolKind: 'sword',
    maxStack: 1,
    iconPath: '/assets/icons/icon_spiderfang_blade.png',
    description: 'Serrated fang blade taken from the Broodmother Spider (22 ATK).',
    attackPower: 22,
  },
  warchief_cleaver: {
    id: 'warchief_cleaver',
    name: "Warchief's Cleaver",
    category: 'weapon',
    toolKind: 'sword',
    maxStack: 1,
    iconPath: '/assets/icons/icon_warchief_cleaver.png',
    description: 'Notched heavy iron cleaver wielded by the Goblin Warchief (25 ATK).',
    attackPower: 25,
  },
  crystal_aegis_armor: {
    id: 'crystal_aegis_armor',
    name: 'Crystal Aegis Armor',
    category: 'armor',
    maxStack: 1,
    iconPath: '/assets/icons/icon_crystal_aegis_armor.png',
    description: 'Slate breastplate inlaid with Highland crystals (+85 Max HP, 46% DEF).',
    bonusMaxHp: 85,
    defense: 46,
  },
  briar_longblade: {
    id: 'briar_longblade',
    name: 'Briar Longblade',
    category: 'weapon',
    toolKind: 'sword',
    maxStack: 1,
    iconPath: '/assets/icons/icon_briar_longblade.png',
    description: 'Balanced ranger longblade carried by the Briar Captain (23 ATK).',
    attackPower: 23,
  },
  frostpeak_battleaxe: {
    id: 'frostpeak_battleaxe',
    name: 'Frostpeak Battleaxe',
    category: 'weapon',
    toolKind: 'sword',
    maxStack: 1,
    iconPath: '/assets/icons/icon_frostpeak_battleaxe.png',
    description: 'Twin-bladed alpine greataxe forged for the Frostpeak Champion (27 ATK).',
    attackPower: 27,
  },
  blossom_cake: {
    id: 'blossom_cake',
    name: 'Blossom Cake',
    category: 'consumable',
    maxStack: 15,
    iconPath: '/assets/icons/icon_blossom_cake.png',
    description: 'Cream-iced Spring Blossom Fair cake drizzled with honey (+65 HP).',
    healAmount: 65,
  },
  solstice_punch: {
    id: 'solstice_punch',
    name: 'Solstice Punch',
    category: 'consumable',
    maxStack: 15,
    iconPath: '/assets/icons/icon_solstice_punch.png',
    description: 'Chilled spiced tankard brewed for the Summer Solstice Market (+55 HP).',
    healAmount: 55,
  },
  harvest_pie: {
    id: 'harvest_pie',
    name: 'Harvest Pie',
    category: 'consumable',
    maxStack: 15,
    iconPath: '/assets/icons/icon_harvest_pie.png',
    description: 'Golden lattice-crust pumpkin pie from the Autumn Harvest Festival (+80 HP).',
    healAmount: 80,
  },
  frosttide_loaf: {
    id: 'frosttide_loaf',
    name: 'Frosttide Loaf',
    category: 'consumable',
    maxStack: 15,
    iconPath: '/assets/icons/icon_frosttide_loaf.png',
    description: 'Hearty braided winter loaf served at the Frosttide Market (+90 HP).',
    healAmount: 90,
  },
};

export function getItemDef(id: ItemId): ItemDef {
  return ITEM_DEFS[id];
}

export function isVillagerWeapon(id: ItemId): boolean {
  return id in ITEM_DEFS && ITEM_DEFS[id].category === 'weapon';
}

export function isVillagerArmor(id: ItemId): boolean {
  return id in ITEM_DEFS && ITEM_DEFS[id].category === 'armor';
}

export function isArmorItem(id: ItemId): boolean {
  return isVillagerArmor(id);
}

export const MEDICINE_ITEM_IDS: readonly ItemId[] = ['crystal_elixir', 'frostroot_elixir', 'healing_salve', 'herbal_poultice'];

export function isMedicineItem(id: ItemId): boolean {
  return Boolean(ITEM_DEFS[id]?.medicineTier);
}
