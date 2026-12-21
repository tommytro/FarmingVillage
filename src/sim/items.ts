/**
 * Pure TypeScript Item Catalog (zero PixiJS / DOM dependencies — multiplayer-ready `src/sim/`).
 * Every item icon originates from our palette-locked Clear-Sky Highland 40 PNG sprite pipeline.
 */

export type ItemCategory = 'tool' | 'weapon' | 'resource' | 'consumable' | 'seed';
export type ToolKind = 'axe' | 'pickaxe' | 'hammer' | 'sword' | 'hoe' | 'watering_can';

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
  readonly attackPower?: number;
  readonly healAmount?: number;
}

export type ItemId =
  | 'hand_axe'
  | 'rustic_sword'
  | 'stone_pickaxe'
  | 'wooden_hammer'
  | 'iron_hoe'
  | 'watering_can'
  | 'timber_log'
  | 'rough_stone'
  | 'iron_ore'
  | 'tree_sapling'
  | 'turnip_seed'
  | 'wheat_seed'
  | 'carrot_seed'
  | 'turnip'
  | 'wheat'
  | 'carrot'
  | 'wild_berries'
  | 'red_mushroom';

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
    description: 'Dense hematite-veined ironstone mined from highland outcrops. Smelt into iron bars at a forge.',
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
};

export function getItemDef(id: ItemId): ItemDef {
  return ITEM_DEFS[id];
}
