import type { PlayerInventory } from './inventory';
import type { ItemId } from './items';
import type { BuildingsSaveState } from './saveSchema';
import type { StorageManager } from './storage';

/**
 * Pure TypeScript Building Catalog & 3-Stage Construction / Upgrade State Machine (`src/sim/`).
 * Zero PixiJS or DOM dependencies so solo play, 2-4 co-op, and dedicated friend servers share one source of truth!
 *
 * Lifecycle:
 *   1. `active`    — Usable building (e.g. enterable doorway). If a next tier exists, players can open its Upgrade UI
 *                    alongside their Inventory and deposit materials via item transfer or Quick Add.
 *   2. `supplying` — Placed building plan (or partially supplied upgrade) awaiting required materials + "Start Build".
 *   3. `building`  — Active scaffolding! Building is offline until hammered to completion (`workDone >= workRequired`).
 *                    Player Hammer `buildPower` (scales with hammer upgrades) & future Builder villagers advance `workDone`.
 */

export type BuildingDefId =
  | 'camp_tent'
  | 'small_house'
  | 'timber_longhouse'
  | 'workbench'
  | 'palisade_wall'
  | 'palisade_gate'
  | 'stone_wall'
  | 'stone_gate'
  | 'watchtower'
  | 'ballista_tower'
  | 'spike_trap'
  | 'guard_post'
  | 'blacksmith_forge'
  | 'infirmary'
  | 'granary'
  | 'market_chest'
  | 'trade_cart'
  | 'trade_ship'
  | 'paved_road'
  | 'lake_dock'
  | 'chicken_coop'
  | 'livestock_barn'
  | 'horse_stable'
  | 'beehive'
  | 'waystone';
export type BuildingLifecycleState = 'active' | 'supplying' | 'building' | 'damaged';
/** 2 front-facing isometric doorway orientations (always clearly visible in 2:1 isometric view!) */
export type BuildingFacing = 'SE' | 'SW';
export type HousingKind = 'family_home' | 'group_dwelling' | 'shop_quarters';
export type ShelterKind = 'coop' | 'barn' | 'stable';

export interface ResourceRequirement {
  readonly itemId: ItemId;
  readonly count: number;
}

export interface BuildingTierDef {
  readonly tier: number;
  readonly name: string;
  readonly description: string;
  /** Exterior isometric tile footprint (used by Grid Placement & expansion checks) */
  readonly footprintTiles: { readonly w: number; readonly h: number };
  readonly exteriorPropKind:
    | 'campTent'
    | 'largeTent'
    | 'smallHouse'
    | 'smallHouseT2'
    | 'timberLonghouse'
    | 'timberLonghouseT2'
    | 'workbench'
    | 'palisadeWall'
    | 'banditGateClosed'
    | 'stoneFortWall'
    | 'stoneGateClosed'
    | 'watchtower'
    | 'ballistaTower'
    | 'spikeTrap'
    | 'guardPost'
    | 'blacksmithForge'
    | 'infirmary'
    | 'infirmaryT2'
    | 'granary'
    | 'marketChest'
    | 'tradeCart'
    | 'tradeShip'
    | 'pavedRoad'
    | 'lakeDock'
    | 'lakeDockT2'
    | 'chickenCoop'
    | 'livestockBarn'
    | 'livestockBarnT2'
    | 'horseStable'
    | 'beehive'
    | 'waystoneActive';
  readonly interiorId?: 'camp-tent' | 'large-tent' | 'small-house';
  readonly perks: readonly string[];
  /** Materials needed to construct / upgrade INTO this tier */
  readonly upgradeCost?: readonly ResourceRequirement[];
  /** Total hammer work needed at starter Hammer buildPower = 1 (early game ~10-15 hits) */
  readonly buildWorkRequired?: number;
  /** Structural durability (HP) during raids */
  readonly maxHp?: number;
  /** Number of resident villager beds provided by this tier */
  readonly bedCapacity?: number;
  /** Housing role: private family home (allows marriage/kids), group dwelling, or shop worker loft */
  readonly housingKind?: HousingKind;
  /** Livestock shelter type and animal capacity */
  readonly shelterKind?: ShelterKind;
  readonly animalCapacity?: number;
}

export interface BuildingDef {
  readonly id: BuildingDefId;
  readonly category: 'camp' | 'housing' | 'workstation' | 'economy' | 'livestock' | 'infrastructure' | 'defense';
  /** Whether this building can be placed as a new plan via the isometric Grid Placement system */
  readonly placeableOnGrid: boolean;
  readonly tiers: readonly BuildingTierDef[];
}

export const BUILDING_DEFS: Record<BuildingDefId, BuildingDef> = {
  camp_tent: {
    id: 'camp_tent',
    category: 'camp',
    placeableOnGrid: false,
    tiers: [
      {
        tier: 0,
        name: "Adventurer's Tent",
        description: 'Compact canvas expedition tent for your opening nights in the forest clearing.',
        footprintTiles: { w: 3, h: 3 },
        exteriorPropKind: 'campTent',
        interiorId: 'camp-tent',
        maxHp: 120,
        perks: ['Cozy starter camp shelter', 'Hanging travel pack access'],
      },
      {
        tier: 1,
        name: 'Large Expedition Tent',
        description:
          'Expanded canvas pavilion with side awning, warm camp lantern, and a much roomier interior with storage.',
        footprintTiles: { w: 4, h: 3 },
        exteriorPropKind: 'largeTent',
        interiorId: 'large-tent',
        maxHp: 180,
        upgradeCost: [
          { itemId: 'timber_log', count: 8 },
          { itemId: 'rough_stone', count: 4 },
        ],
        buildWorkRequired: 12,
        perks: [
          'Noticeably larger camp footprint & roomy interior',
          'Built-in camp storage chest & warm lantern glow',
          'Max tent upgrade (build a Small House for permanent living)',
        ],
      },
    ],
  },
  small_house: {
    id: 'small_house',
    category: 'housing',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Small House Plan',
        description: 'Staked foundation plan awaiting timber, highland stone, and iron fittings.',
        footprintTiles: { w: 4, h: 4 },
        exteriorPropKind: 'smallHouse',
        perks: ['Ready for material delivery'],
      },
      {
        tier: 1,
        name: 'Small House',
        description:
          'A cozy private Highland family home with stone foundation, plaster walls, and tiled roof.',
        footprintTiles: { w: 4, h: 4 },
        exteriorPropKind: 'smallHouse',
        interiorId: 'small-house',
        maxHp: 260,
        bedCapacity: 3,
        housingKind: 'family_home',
        upgradeCost: [
          { itemId: 'timber_log', count: 16 },
          { itemId: 'rough_stone', count: 12 },
          { itemId: 'iron_ore', count: 4 },
        ],
        buildWorkRequired: 15,
        perks: [
          'Private Family Home (3 Beds — 2 adults + 1 child)',
          'Allows a villager couple to marry & start a family',
          'Upgrades into a Family Homestead (5 Beds)',
        ],
      },
      {
        tier: 2,
        name: 'Family Homestead',
        description:
          'Expanded two-story Highland family cottage with hearth loft and generous room for a growing household.',
        footprintTiles: { w: 4, h: 4 },
        exteriorPropKind: 'smallHouseT2',
        interiorId: 'small-house',
        maxHp: 340,
        bedCapacity: 5,
        housingKind: 'family_home',
        upgradeCost: [
          { itemId: 'timber_log', count: 20 },
          { itemId: 'rough_stone', count: 16 },
          { itemId: 'iron_ingot', count: 4 },
        ],
        buildWorkRequired: 18,
        perks: [
          'Private Family Home (5 Beds — room for up to 3 children)',
          'Sturdier 340 HP masonry walls against raids',
          'Cozy expanded family living quarters',
        ],
      },
    ],
  },
  timber_longhouse: {
    id: 'timber_longhouse',
    category: 'housing',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Timber Longhouse Plan',
        description: 'Staked foundation for a shared group bunkhouse housing single villagers, guards, and recruits.',
        footprintTiles: { w: 4, h: 4 },
        exteriorPropKind: 'timberLonghouse',
        perks: ['Rapidly boosts village bed capacity (6–10 Beds)'],
      },
      {
        tier: 1,
        name: 'Timber Longhouse',
        description:
          'Spacious shared Highland bunkhouse for unmarried settlers, laborers, and garrison guards. (Marriage requires a private Family Home.)',
        footprintTiles: { w: 4, h: 4 },
        exteriorPropKind: 'timberLonghouse',
        maxHp: 300,
        bedCapacity: 6,
        housingKind: 'group_dwelling',
        upgradeCost: [
          { itemId: 'timber_log', count: 24 },
          { itemId: 'rough_stone', count: 16 },
          { itemId: 'iron_ore', count: 4 },
        ],
        buildWorkRequired: 16,
        perks: [
          'Group Dwelling (6 shared beds for single settlers)',
          'Upgrades into Highland Longhall (10 Beds)',
          'Cannot house married couples — build Small Houses for families',
        ],
      },
      {
        tier: 2,
        name: 'Highland Longhall',
        description:
          'Grand vaulted timber barracks & dormitory hall sheltering up to 10 residents in warm bunks.',
        footprintTiles: { w: 4, h: 4 },
        exteriorPropKind: 'timberLonghouseT2',
        maxHp: 420,
        bedCapacity: 10,
        housingKind: 'group_dwelling',
        upgradeCost: [
          { itemId: 'timber_log', count: 30 },
          { itemId: 'rough_stone', count: 24 },
          { itemId: 'iron_ingot', count: 6 },
        ],
        buildWorkRequired: 22,
        perks: [
          'Group Dwelling (10 shared beds for a booming town)',
          'Reinforced 420 HP timber-and-stone hall',
          'Counts toward Village / Town / City milestones',
        ],
      },
    ],
  },
  workbench: {
    id: 'workbench',
    category: 'workstation',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: "Craftsman's Workbench Plan",
        description: 'Staked spot for an outdoor carpenter & toolmaking bench.',
        footprintTiles: { w: 2, h: 1 },
        exteriorPropKind: 'workbench',
        perks: ['Ready for timber & stone delivery'],
      },
      {
        tier: 1,
        name: "Craftsman's Workbench",
        description:
          'Sturdy oak workstation for crafting Storage Chests, upgraded Iron Tools (2× speed), Iron Ingots, and Backpack Satchels.',
        footprintTiles: { w: 2, h: 1 },
        exteriorPropKind: 'workbench',
        maxHp: 110,
        upgradeCost: [
          { itemId: 'timber_log', count: 8 },
          { itemId: 'rough_stone', count: 4 },
        ],
        buildWorkRequired: 6,
        perks: [
          'Craft placeable 18-slot Wooden Storage Chests',
          'Forge Iron Hammer, Iron Axe & Reinforced Pickaxe (2× speed)',
          'Craft Leather Travel Satchels to unlock extra Backpack rows',
        ],
      },
    ],
  },
  palisade_wall: {
    id: 'palisade_wall',
    category: 'defense',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Timber Palisade Plan',
        description: 'Staked timber wall line awaiting logs and stone footings.',
        footprintTiles: { w: 3, h: 1 },
        exteriorPropKind: 'palisadeWall',
        perks: ['Blocks raiders and wild beasts once raised'],
      },
      {
        tier: 1,
        name: 'Timber Palisade Wall',
        description: 'Sharpened Highland pine stakes lashed tight into a tall defensive wall segment.',
        footprintTiles: { w: 3, h: 1 },
        exteriorPropKind: 'palisadeWall',
        maxHp: 140,
        upgradeCost: [
          { itemId: 'timber_log', count: 6 },
          { itemId: 'rough_stone', count: 2 },
        ],
        buildWorkRequired: 4,
        perks: [
          '140 HP defensive barrier against raiders & beasts',
          'Snaps flush alongside neighboring walls & gates',
          'Repairable with Hammer or Builder villagers',
        ],
      },
    ],
  },
  palisade_gate: {
    id: 'palisade_gate',
    category: 'defense',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Timber Gate Plan',
        description: 'Staked gateway opening awaiting timber, stone, and iron hinges.',
        footprintTiles: { w: 3, h: 1 },
        exteriorPropKind: 'banditGateClosed',
        perks: ['Interactive gate that villagers pass through freely'],
      },
      {
        tier: 1,
        name: 'Timber Palisade Gate',
        description: 'Heavy iron-hinged timber war gate. Press E to swing open or bar shut during raids.',
        footprintTiles: { w: 3, h: 1 },
        exteriorPropKind: 'banditGateClosed',
        maxHp: 180,
        upgradeCost: [
          { itemId: 'timber_log', count: 8 },
          { itemId: 'rough_stone', count: 4 },
          { itemId: 'iron_ore', count: 2 },
        ],
        buildWorkRequired: 6,
        perks: [
          '180 HP barred gate — stops raiders while closed',
          'Press E to open/close; friendly villagers pass through',
          'Repairable with Hammer or Builder villagers',
        ],
      },
    ],
  },
  stone_wall: {
    id: 'stone_wall',
    category: 'defense',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Stone Wall Plan',
        description: 'Marked masonry foundation awaiting dressed Highland stone, timber & iron ties.',
        footprintTiles: { w: 4, h: 1 },
        exteriorPropKind: 'stoneFortWall',
        perks: ['Heavy fortified curtain wall against warbands'],
      },
      {
        tier: 1,
        name: 'Highland Stone Wall',
        description: 'Thick battlemented masonry wall built to shrug off crossbow bolts and heavy knights.',
        footprintTiles: { w: 4, h: 1 },
        exteriorPropKind: 'stoneFortWall',
        maxHp: 300,
        upgradeCost: [
          { itemId: 'rough_stone', count: 10 },
          { itemId: 'timber_log', count: 4 },
          { itemId: 'iron_ore', count: 2 },
        ],
        buildWorkRequired: 8,
        perks: [
          '300 HP heavy masonry fortification',
          'Snaps flush alongside neighboring walls & gates',
          'Repairable with Hammer or Builder villagers',
        ],
      },
    ],
  },
  stone_gate: {
    id: 'stone_gate',
    category: 'defense',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Stone Gate Plan',
        description: 'Marked twin-tower archway foundation awaiting masonry and forged ironwork.',
        footprintTiles: { w: 4, h: 1 },
        exteriorPropKind: 'stoneGateClosed',
        perks: ['Monumental fortified village gateway'],
      },
      {
        tier: 1,
        name: 'Stone Fortress Gate',
        description: 'Twin-towered stone gatehouse with iron-bound doors. Press E to raise or seal shut.',
        footprintTiles: { w: 4, h: 1 },
        exteriorPropKind: 'stoneGateClosed',
        maxHp: 360,
        upgradeCost: [
          { itemId: 'rough_stone', count: 14 },
          { itemId: 'timber_log', count: 4 },
          { itemId: 'iron_ore', count: 4 },
        ],
        buildWorkRequired: 10,
        perks: [
          '360 HP heavy stone gatehouse',
          'Press E to open/close; friendly villagers pass through',
          'Repairable with Hammer or Builder villagers',
        ],
      },
    ],
  },
  watchtower: {
    id: 'watchtower',
    category: 'defense',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Timber Watchtower Plan',
        description: 'Staked foundation for an elevated wooden lookout & archer tower.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'watchtower',
        perks: ['Auto-fires arrows at approaching enemies once built'],
      },
      {
        tier: 1,
        name: 'Timber Watchtower',
        description:
          'Tall timber lookout tower with warm lantern & railed archer deck. Fires arrows automatically — assign a Village Guard to boost fire rate & damage!',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'watchtower',
        maxHp: 220,
        upgradeCost: [
          { itemId: 'timber_log', count: 12 },
          { itemId: 'rough_stone', count: 6 },
          { itemId: 'iron_ore', count: 2 },
        ],
        buildWorkRequired: 8,
        perks: [
          '220 HP lookout tower · Auto-fires arrows (10.5 tiles)',
          'Manned by Guard: +60% fire rate & 18 arrow damage',
          'Casts warm dusk/night amber lantern glow',
        ],
      },
    ],
  },
  ballista_tower: {
    id: 'ballista_tower',
    category: 'defense',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Heavy Ballista Plan',
        description: 'Staked masonry base for a heavy rotating siege crossbow emplacement.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'ballistaTower',
        perks: ['Launches heavy iron bolts at armored raiders & bosses'],
      },
      {
        tier: 1,
        name: 'Heavy Ballista',
        description:
          'Heavy iron-and-timber siege turret firing armor-piercing bolts across the clearing. Assign a Garrison Soldier to reload 45% faster!',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'ballistaTower',
        maxHp: 240,
        upgradeCost: [
          { itemId: 'timber_log', count: 10 },
          { itemId: 'rough_stone', count: 10 },
          { itemId: 'iron_ingot', count: 4 },
        ],
        buildWorkRequired: 10,
        perks: [
          '240 HP siege artillery · 32 bolt dmg (13.5 tiles)',
          'Prioritizes Heavy Knights, Bosses & Raiders',
          'Manned by Soldier: +45% reload speed',
        ],
      },
    ],
  },
  spike_trap: {
    id: 'spike_trap',
    category: 'defense',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Iron Spike Trap Plan',
        description: 'Marked kill-zone spot for a low barricade of iron-tipped stakes.',
        footprintTiles: { w: 1, h: 1 },
        exteriorPropKind: 'spikeTrap',
        perks: ['Walkable for hero & villagers; impales enemies'],
      },
      {
        tier: 1,
        name: 'Iron Spike Trap',
        description:
          'Low iron-tipped wooden stake cluster laid along wall approaches. Walkable for allies; damages and knocks back enemies stepping across it.',
        footprintTiles: { w: 1, h: 1 },
        exteriorPropKind: 'spikeTrap',
        maxHp: 80,
        upgradeCost: [
          { itemId: 'timber_log', count: 4 },
          { itemId: 'iron_ore', count: 2 },
        ],
        buildWorkRequired: 3,
        perks: [
          '80 HP walkable trap · 16 dmg + stagger on contact',
          'Snaps flush beside walls, gates & chokepoints',
          'Takes 10 wear/trigger — repair with Hammer',
        ],
      },
    ],
  },
  guard_post: {
    id: 'guard_post',
    category: 'defense',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Garrison Banner Plan',
        description: 'Staked rally point for Village Guards and Garrison Soldiers.',
        footprintTiles: { w: 1, h: 1 },
        exteriorPropKind: 'guardPost',
        perks: ['Sets patrol & rally station for defenders'],
      },
      {
        tier: 1,
        name: 'Garrison Banner Post',
        description:
          'Frontier Cobalt rally banner & shield post. Guards and Soldiers patrol here between raids and recover HP faster nearby.',
        footprintTiles: { w: 1, h: 1 },
        exteriorPropKind: 'guardPost',
        maxHp: 130,
        upgradeCost: [
          { itemId: 'timber_log', count: 6 },
          { itemId: 'rough_stone', count: 4 },
        ],
        buildWorkRequired: 4,
        perks: [
          '130 HP patrol & rally anchor for Guards/Soldiers',
          'Boosts defender HP recovery within 5.5 tiles',
          'Assign duties per villager in Town Board [V]',
        ],
      },
    ],
  },
  blacksmith_forge: {
    id: 'blacksmith_forge',
    category: 'workstation',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Blacksmith Forge Plan',
        description: 'Staked stone hearth & timber workshop plan awaiting masonry, logs, and iron ingots.',
        footprintTiles: { w: 3, h: 3 },
        exteriorPropKind: 'blacksmithForge',
        perks: ['Unlocks bulk smelting & masterwork forging'],
      },
      {
        tier: 1,
        name: 'Blacksmith Forge',
        description:
          'Dedicated Highland smithy for 2× bulk ore smelting, Highland Steel Swords, and forged Iron/Plate Armor.',
        footprintTiles: { w: 3, h: 3 },
        exteriorPropKind: 'blacksmithForge',
        maxHp: 240,
        bedCapacity: 1,
        housingKind: 'shop_quarters',
        upgradeCost: [
          { itemId: 'timber_log', count: 12 },
          { itemId: 'rough_stone', count: 14 },
          { itemId: 'iron_ingot', count: 4 },
        ],
        buildWorkRequired: 12,
        perks: [
          'Includes 1 Shop Worker Bed (loft above the smithy)',
          'Bulk smelt 3 Ore → 2 Ingots (Iron, Silver & Gold)',
          'Forge Highland Steel Swords (24 ATK) & Plate Armor',
        ],
      },
    ],
  },
  infirmary: {
    id: 'infirmary',
    category: 'workstation',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Village Infirmary Plan',
        description: 'Staked foundation for a Highland apothecary & healing hall treating sick or wounded villagers.',
        footprintTiles: { w: 4, h: 4 },
        exteriorPropKind: 'infirmary',
        perks: ['Enables medicine brewing, triage beds & Healer stationing'],
      },
      {
        tier: 1,
        name: 'Village Infirmary',
        description:
          'Cozy Highland herbarium & sickroom with an apothecary bench, 18-slot Medicine Cabinet, and 2 triage beds. Healers stationed here tend sick neighbors +50% faster.',
        footprintTiles: { w: 4, h: 4 },
        exteriorPropKind: 'infirmary',
        maxHp: 260,
        bedCapacity: 1,
        housingKind: 'shop_quarters',
        upgradeCost: [
          { itemId: 'timber_log', count: 16 },
          { itemId: 'rough_stone', count: 12 },
          { itemId: 'red_mushroom', count: 4 },
          { itemId: 'wild_berries', count: 4 },
        ],
        buildWorkRequired: 12,
        perks: [
          'Includes 1 Shop Worker Bed (Healer loft)',
          'Apothecary Bench [E]: brew Poultices, Salves & Crystal Panaceas',
          'Built-in 18-slot Medicine Cabinet (Town Storage linked)',
          '2 Patient Triage Beds · +50% faster Healer treatment & -15% sickness risk',
        ],
      },
      {
        tier: 2,
        name: 'Highland Apothecary Hall',
        description:
          'Reinforced apothecary manor with 4 triage beds, a soothing aura, and idle Healers who automatically brew Herbal Poultices from Town Storage.',
        footprintTiles: { w: 4, h: 4 },
        exteriorPropKind: 'infirmaryT2',
        maxHp: 360,
        bedCapacity: 2,
        housingKind: 'shop_quarters',
        upgradeCost: [
          { itemId: 'timber_log', count: 20 },
          { itemId: 'rough_stone', count: 16 },
          { itemId: 'iron_ingot', count: 4 },
          { itemId: 'highland_crystal', count: 2 },
        ],
        buildWorkRequired: 16,
        perks: [
          'Includes 2 Shop Worker Beds (Apothecary loft)',
          '4 Patient Triage Beds · -35% town sickness risk',
          '+3.5 HP/s recovery aura nearby (Hero +2.5 HP/s)',
          'Idle Healers auto-brew Herbal Poultices from Town Storage',
        ],
      },
    ],
  },
  granary: {
    id: 'granary',
    category: 'economy',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Village Granary Plan',
        description: 'Staked harvest storehouse plan awaiting timber, stone footings, and golden wheat.',
        footprintTiles: { w: 3, h: 3 },
        exteriorPropKind: 'granary',
        perks: ['Boosts farm growth & harvest yield across town'],
      },
      {
        tier: 1,
        name: 'Village Granary',
        description:
          'Raised Highland storehouse with a built-in 18-slot harvest vault that accelerates crop growth and boosts yields.',
        footprintTiles: { w: 3, h: 3 },
        exteriorPropKind: 'granary',
        maxHp: 240,
        bedCapacity: 2,
        housingKind: 'shop_quarters',
        upgradeCost: [
          { itemId: 'timber_log', count: 16 },
          { itemId: 'rough_stone', count: 10 },
          { itemId: 'wheat', count: 6 },
        ],
        buildWorkRequired: 12,
        perks: [
          'Includes 2 Shop Worker Beds (farmhand loft)',
          'Built-in 18-slot Town Storage Granary Vault (press E)',
          '+45% crop growth speed & +1 bonus produce per harvest',
        ],
      },
    ],
  },
  market_chest: {
    id: 'market_chest',
    category: 'economy',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Market Depot Chest Plan',
        description: 'Staked foundation for a dedicated trade chest isolated from town crafting storage.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'marketChest',
        perks: ['Enables buying from cities & fulfilling City Requests'],
      },
      {
        tier: 1,
        name: 'Market Depot Chest',
        description:
          'Dedicated 18-slot trading chest kept separate from crafting/building chests. Store goods here for cities to request, or tell NPCs what surplus to haul in.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'marketChest',
        maxHp: 180,
        upgradeCost: [
          { itemId: 'timber_log', count: 12 },
          { itemId: 'rough_stone', count: 6 },
          { itemId: 'iron_ingot', count: 2 },
        ],
        buildWorkRequired: 8,
        perks: [
          '18-slot dedicated Market Chest (isolated from crafting pulls)',
          'Required to receive goods requested from neighboring cities',
          'NPCs load outgoing Trade Carts directly from this chest',
        ],
      },
    ],
  },
  trade_cart: {
    id: 'trade_cart',
    category: 'economy',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Wooden Trade Cart Plan',
        description: 'Staked bay awaiting timber, forged iron axle fittings, and leather harness straps.',
        footprintTiles: { w: 2, h: 1 },
        exteriorPropKind: 'tradeCart',
        perks: ['Provides 1 physical Trade Cart for NPC caravans'],
      },
      {
        tier: 1,
        name: 'Wooden Trade Cart',
        description:
          'Sturdy oak cargo cart hitched to your Horses (20 cap, 1.5× speed) or Donkeys (30 cap, 1.15× speed) — or hand-pushed by an NPC (10 cap, 0.72× speed) when no draft animals are free.',
        footprintTiles: { w: 2, h: 1 },
        exteriorPropKind: 'tradeCart',
        maxHp: 120,
        upgradeCost: [
          { itemId: 'timber_log', count: 10 },
          { itemId: 'iron_ingot', count: 2 },
          { itemId: 'wild_hide', count: 2 },
        ],
        buildWorkRequired: 6,
        perks: [
          '1 physical cart per structure for outgoing trade routes',
          'NPCs hitch only the right number of Horses / Donkeys needed',
          'Can be pushed by hand (10 cap) if no animals are available',
        ],
      },
    ],
  },
  trade_ship: {
    id: 'trade_ship',
    category: 'economy',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Merchant Trade Ship Keel Plan',
        description: 'Ocean-moored keel frame placed in Ocean water beside a built Harbor Dock.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'tradeShip',
        perks: ['50-unit sea cargo hold · Zero land bandit ambush risk'],
      },
      {
        tier: 1,
        name: 'Coastal Merchant Ship',
        description:
          'Sturdy Highland sailing cog moored off your Ocean Dock. Carries up to 50 goods at 1.65× speed along Ocean Sea Lanes without needing draft animals or risking land bandit ambushes.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'tradeShip',
        maxHp: 220,
        upgradeCost: [
          { itemId: 'timber_log', count: 18 },
          { itemId: 'iron_ingot', count: 4 },
          { itemId: 'wool_fleece', count: 6 },
        ],
        buildWorkRequired: 10,
        perks: [
          '50-unit cargo hold — no Horses or Donkeys required',
          '1.65× sailing speed to Oakhaven & Saltmere Harbor Piers',
          'Immune to land bandit camp ambushes (rare Sea Privateers only)',
        ],
      },
    ],
  },
  paved_road: {
    id: 'paved_road',
    category: 'infrastructure',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Paved Stone Road Plan',
        description: 'Marked 2×2 cobblestone walkway ready for dressed Highland stone.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'pavedRoad',
        perks: ['Walkable stone path granting +30% move speed'],
      },
      {
        tier: 1,
        name: 'Paved Stone Road',
        description:
          'Fitted Highland cobblestone plaza segment baked smoothly into the terrain. Speeds hero & villager travel by +30%.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'pavedRoad',
        maxHp: 200,
        upgradeCost: [{ itemId: 'rough_stone', count: 4 }],
        buildWorkRequired: 2,
        perks: [
          '100% walkable baked cobblestone path',
          '+30% movement speed for hero & villagers',
          'Counts toward Village / Town / City milestones',
        ],
      },
    ],
  },
  lake_dock: {
    id: 'lake_dock',
    category: 'infrastructure',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Timber Lake Dock Plan',
        description: 'Staked pier foundation straddling a Pond or Lake shoreline for fishing & boat mooring.',
        footprintTiles: { w: 3, h: 2 },
        exteriorPropKind: 'lakeDock',
        perks: ['Walk out over water · Boosts fishing bites & boat mooring'],
      },
      {
        tier: 1,
        name: 'Timber Lake Dock',
        description:
          'Weathered oak plank pier extending out over Highland waters. Walkable deck for faster fishing (+20%), Highland Salmon odds, mooring Rowboats & NPC Fisher stationing.',
        footprintTiles: { w: 3, h: 2 },
        exteriorPropKind: 'lakeDock',
        maxHp: 180,
        upgradeCost: [
          { itemId: 'timber_log', count: 12 },
          { itemId: 'rough_stone', count: 4 },
          { itemId: 'iron_ore', count: 2 },
        ],
        buildWorkRequired: 8,
        perks: [
          'Walk out directly over water · Moor Rowboats alongside',
          '+20% faster fishing bites & boosted Highland Salmon odds',
          'Upgrades to Highland Harbor Pier (18-slot Tackle Crate)',
        ],
      },
      {
        tier: 2,
        name: 'Highland Harbor Pier',
        description:
          'Reinforced timber-and-stone harbor pier with a built-in 18-slot Tackle & Fish Crate, +35% faster fishing bites, and superior Silver Lake Pike odds.',
        footprintTiles: { w: 3, h: 2 },
        exteriorPropKind: 'lakeDockT2',
        maxHp: 280,
        upgradeCost: [
          { itemId: 'timber_log', count: 16 },
          { itemId: 'rough_stone', count: 10 },
          { itemId: 'iron_ingot', count: 4 },
        ],
        buildWorkRequired: 12,
        perks: [
          'Built-in 18-slot Tackle & Fish Crate (Town Storage linked)',
          '+35% faster fishing bites & strong Silver Lake Pike odds',
          'Fishers prefer Harbor Piers & deposit catches directly',
        ],
      },
    ],
  },
  chicken_coop: {
    id: 'chicken_coop',
    category: 'livestock',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Chicken Coop Plan',
        description: 'Staked foundation for a cozy timber poultry coop with nest boxes.',
        footprintTiles: { w: 3, h: 2 },
        exteriorPropKind: 'chickenCoop',
        perks: ['Shelters up to 4 Highland Chickens for eggs & breeding'],
      },
      {
        tier: 1,
        name: 'Wooden Chicken Coop',
        description:
          'Cozy weathered timber coop sheltering up to 4 Highland Chickens. Happy hens lay Fresh Farm Eggs & hatch chicks automatically!',
        footprintTiles: { w: 3, h: 2 },
        exteriorPropKind: 'chickenCoop',
        maxHp: 160,
        shelterKind: 'coop',
        animalCapacity: 4,
        upgradeCost: [
          { itemId: 'timber_log', count: 10 },
          { itemId: 'rough_stone', count: 4 },
        ],
        buildWorkRequired: 6,
        perks: [
          'Shelters up to 4 Highland Chickens',
          'Boosts egg production & enables hatching',
          'Press E to open the Barn & Livestock Manager [L]',
        ],
      },
    ],
  },
  beehive: {
    id: 'beehive',
    category: 'livestock',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Wooden Beehive Plan',
        description: 'Staked spot for a Highland apiary hive box.',
        footprintTiles: { w: 1, h: 1 },
        exteriorPropKind: 'beehive',
        perks: ['Produces Wild Highland Honey & boosts nearby crop/orchard growth +20%!'],
      },
      {
        tier: 1,
        name: 'Wooden Beehive',
        description: 'Rustic gable-roofed apiary producing golden Wild Highland Honey and pollinating crops & orchards within 6.5 tiles (+20% growth, stacks to +40%).',
        footprintTiles: { w: 1, h: 1 },
        exteriorPropKind: 'beehive',
        maxHp: 110,
        upgradeCost: [
          { itemId: 'timber_log', count: 6 },
          { itemId: 'wheat', count: 2 },
          { itemId: 'wild_berries', count: 1 },
        ],
        buildWorkRequired: 4,
        perks: [
          'Produces Wild Highland Honey (holds up to 3 jars; hibernates in Winter)',
          'Boosts nearby crop & orchard regrowth +20% per hive (max +40%)',
          'Press [E] to harvest ready golden honey!',
        ],
      },
    ],
  },
  waystone: {
    id: 'waystone',
    category: 'infrastructure',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Highland Waystone Plan',
        description: 'Marked stone plinth for a fast-travel Waystone obelisk.',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'waystoneActive',
        perks: ['Links your village directly to every attuned Wild Waystone!'],
      },
      {
        tier: 1,
        name: 'Highland Waystone',
        description: 'Runic slate obelisk linked to the ancient Highland Waystone network. Lets you fast-travel directly from the World Map [M]!',
        footprintTiles: { w: 2, h: 2 },
        exteriorPropKind: 'waystoneActive',
        maxHp: 260,
        upgradeCost: [
          { itemId: 'rough_stone', count: 12 },
          { itemId: 'highland_crystal', count: 2 },
          { itemId: 'silver_ingot', count: 1 },
        ],
        buildWorkRequired: 10,
        perks: [
          'Automatically attuned on completion',
          'Enables Fast Travel to any attuned Wild Waystone via Map [M]',
          'Sturdy 260 HP landmark beacon',
        ],
      },
    ],
  },
  livestock_barn: {
    id: 'livestock_barn',
    category: 'livestock',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Livestock Barn Plan',
        description: 'Staked foundation for a sturdy timber barn housing Highland Sheep and Cows.',
        footprintTiles: { w: 4, h: 3 },
        exteriorPropKind: 'livestockBarn',
        perks: ['Shelters 4–8 Sheep & Cows + includes Rancher loft beds'],
      },
      {
        tier: 1,
        name: 'Timber Livestock Barn',
        description:
          'Sturdy Highland barn with stone foundation and hay loft. Shelters up to 4 Sheep or Cows and includes 1 Rancher worker bed.',
        footprintTiles: { w: 4, h: 3 },
        exteriorPropKind: 'livestockBarn',
        maxHp: 260,
        bedCapacity: 1,
        housingKind: 'shop_quarters',
        shelterKind: 'barn',
        animalCapacity: 4,
        upgradeCost: [
          { itemId: 'timber_log', count: 18 },
          { itemId: 'rough_stone', count: 12 },
          { itemId: 'wheat', count: 4 },
        ],
        buildWorkRequired: 12,
        perks: [
          'Shelters up to 4 Highland Sheep or Cows',
          'Includes 1 Shop Worker Bed (Rancher loft)',
          'Upgrades to Highland Grand Barn (8 Animals, 2 Beds)',
        ],
      },
      {
        tier: 2,
        name: 'Highland Grand Barn',
        description:
          'Expanded iron-braced Highland barn housing up to 8 Sheep & Cows with a full hay loft for 2 Ranchers.',
        footprintTiles: { w: 4, h: 3 },
        exteriorPropKind: 'livestockBarnT2',
        maxHp: 360,
        bedCapacity: 2,
        housingKind: 'shop_quarters',
        shelterKind: 'barn',
        animalCapacity: 8,
        upgradeCost: [
          { itemId: 'timber_log', count: 22 },
          { itemId: 'rough_stone', count: 16 },
          { itemId: 'iron_ingot', count: 4 },
        ],
        buildWorkRequired: 16,
        perks: [
          'Shelters up to 8 Highland Sheep or Cows',
          'Includes 2 Shop Worker Beds (Rancher loft)',
          'Reinforced 360 HP stone-and-timber structure',
        ],
      },
    ],
  },
  horse_stable: {
    id: 'horse_stable',
    category: 'livestock',
    placeableOnGrid: true,
    tiers: [
      {
        tier: 0,
        name: 'Horse Stable Plan',
        description: 'Staked foundation for a timber stable housing Pack Donkeys and Highland Horses.',
        footprintTiles: { w: 4, h: 3 },
        exteriorPropKind: 'horseStable',
        perks: ['Shelters up to 4 Pack Donkeys & Highland Horses'],
      },
      {
        tier: 1,
        name: 'Highland Horse Stable',
        description:
          'Shaded timber stable with wide stalls and trough. Shelters up to 4 Pack Donkeys or Riding Horses and includes 1 Stablehand bed.',
        footprintTiles: { w: 4, h: 3 },
        exteriorPropKind: 'horseStable',
        maxHp: 260,
        bedCapacity: 1,
        housingKind: 'shop_quarters',
        shelterKind: 'stable',
        animalCapacity: 4,
        upgradeCost: [
          { itemId: 'timber_log', count: 18 },
          { itemId: 'rough_stone', count: 10 },
          { itemId: 'iron_ore', count: 4 },
        ],
        buildWorkRequired: 12,
        perks: [
          'Shelters up to 4 Pack Donkeys or Highland Horses',
          'Includes 1 Shop Worker Bed (Stablehand loft)',
          'Assign animals to Town Hauling or Trade Routes',
        ],
      },
    ],
  },
};

export function isLivestockShelter(defId: BuildingDefId): boolean {
  return BUILDING_DEFS[defId].category === 'livestock';
}

export function getBuildingShelterInfo(
  inst: BuildingInstance,
  buildings: BuildingManager,
): { shelterKind: ShelterKind | null; animalCapacity: number } {
  if (inst.tier < 1 || inst.state === 'building' || inst.state === 'supplying') {
    return { shelterKind: null, animalCapacity: 0 };
  }
  const tier = buildings.getCurrentTierDef(inst);
  return {
    shelterKind: tier.shelterKind ?? null,
    animalCapacity: tier.animalCapacity ?? 0,
  };
}

export function isDefenseBuilding(defId: BuildingDefId): boolean {
  return BUILDING_DEFS[defId].category === 'defense';
}

export function isDemolishableBuilding(defId: BuildingDefId): boolean {
  return isDefenseBuilding(defId) || defId === 'trade_cart' || defId === 'trade_ship';
}

export function isWaterBuilding(defId: BuildingDefId): boolean {
  return defId === 'trade_ship';
}

export function isGateBuilding(defId: BuildingDefId): boolean {
  return defId === 'palisade_gate' || defId === 'stone_gate';
}

export function isWallOrGateBuilding(defId: BuildingDefId): boolean {
  return (
    defId === 'palisade_wall' ||
    defId === 'palisade_gate' ||
    defId === 'stone_wall' ||
    defId === 'stone_gate'
  );
}

export function isWalkableTrap(defId: BuildingDefId): boolean {
  return defId === 'spike_trap';
}

export function isWalkableRoad(defId: BuildingDefId): boolean {
  return defId === 'paved_road';
}

export function isWalkableDock(defId: BuildingDefId): boolean {
  return defId === 'lake_dock';
}

export function getDockChestId(buildingId: string): string {
  return `dock-chest-${buildingId}`;
}

export function isPointOnActiveDock(
  tx: number,
  ty: number,
  buildings: BuildingManager,
): BuildingInstance | null {
  for (const b of buildings.getAll()) {
    if (b.defId !== 'lake_dock' || b.tier < 1 || b.state !== 'active') continue;
    const tier = buildings.getCurrentTierDef(b);
    const { w, h } = getOrientedFootprint(b.defId, tier, b.facing);
    if (tx >= b.tx - 0.15 && tx <= b.tx + w + 0.15 && ty >= b.ty - 0.15 && ty <= b.ty + h + 0.15) {
      return b;
    }
  }
  return null;
}

export function getBuildingBedInfo(
  inst: BuildingInstance,
  buildings: BuildingManager,
): { beds: number; housingKind: HousingKind | null } {
  if (inst.tier < 1 || inst.state === 'building' || inst.state === 'supplying') {
    return { beds: 0, housingKind: null };
  }
  const tier = buildings.getCurrentTierDef(inst);
  return {
    beds: tier.bedCapacity ?? 0,
    housingKind: tier.housingKind ?? null,
  };
}

export function getGranaryChestId(buildingId: string): string {
  return `granary-chest-${buildingId}`;
}

export function getInfirmaryChestId(buildingId: string): string {
  return `infirmary-chest-${buildingId}`;
}

export function getActiveInfirmaryBuildings(buildings: BuildingManager): BuildingInstance[] {
  const list: BuildingInstance[] = [];
  for (const b of buildings.getAll()) {
    if (b.defId !== 'infirmary' || b.tier < 1 || b.state === 'building' || b.state === 'supplying') continue;
    if (buildings.getBuildingHp(b) > 0) list.push(b);
  }
  return list;
}

export function getInfirmaryStats(buildings: BuildingManager): {
  count: number;
  maxTier: number;
  triageBeds: number;
  sicknessResistance: number;
} {
  const list = getActiveInfirmaryBuildings(buildings);
  let maxTier = 0;
  let triageBeds = 0;
  for (const b of list) {
    if (b.tier > maxTier) maxTier = b.tier;
    triageBeds += b.tier >= 2 ? 4 : 2;
  }
  const sicknessResistance = maxTier >= 2 ? 0.35 : maxTier === 1 ? 0.15 : 0;
  return { count: list.length, maxTier, triageBeds, sicknessResistance };
}

export function getMarketChestId(buildingId: string): string {
  return `market-chest-${buildingId}`;
}

export function isMarketChestId(chestId: string): boolean {
  return chestId.startsWith('market-chest-');
}

export function getActiveMarketBuildings(buildings: BuildingManager): BuildingInstance[] {
  const list: BuildingInstance[] = [];
  for (const b of buildings.getAll()) {
    if (b.defId !== 'market_chest' || b.tier < 1 || b.state === 'building' || b.state === 'supplying') continue;
    if (buildings.getBuildingHp(b) > 0) list.push(b);
  }
  return list;
}

export function getActiveTradeCartBuildings(buildings: BuildingManager): BuildingInstance[] {
  const list: BuildingInstance[] = [];
  for (const b of buildings.getAll()) {
    if (b.defId !== 'trade_cart' || b.tier < 1 || b.state === 'building' || b.state === 'supplying') continue;
    if (buildings.getBuildingHp(b) > 0) list.push(b);
  }
  return list;
}

export function getActiveTradeShipBuildings(buildings: BuildingManager): BuildingInstance[] {
  const list: BuildingInstance[] = [];
  for (const b of buildings.getAll()) {
    if (b.defId !== 'trade_ship' || b.tier < 1 || b.state === 'building' || b.state === 'supplying') continue;
    if (buildings.getBuildingHp(b) > 0) list.push(b);
  }
  return list;
}

export function getActiveOceanDockBuildings(
  buildings: BuildingManager,
  isOceanTile: (tx: number, ty: number) => boolean,
): BuildingInstance[] {
  const list: BuildingInstance[] = [];
  for (const b of buildings.getAll()) {
    if (b.defId !== 'lake_dock' || b.tier < 1 || b.state !== 'active') continue;
    if (buildings.getBuildingHp(b) <= 0) continue;
    const tier = buildings.getCurrentTierDef(b);
    const { w, h } = getOrientedFootprint(b.defId, tier, b.facing);
    let touchesOcean = false;
    for (let dy = -0.5; dy <= h + 0.5 && !touchesOcean; dy += 1) {
      for (let dx = -0.5; dx <= w + 0.5 && !touchesOcean; dx += 1) {
        if (isOceanTile(b.tx + dx, b.ty + dy)) touchesOcean = true;
      }
    }
    if (touchesOcean) list.push(b);
  }
  return list;
}

export function getActiveGranaryCount(buildings: BuildingManager): number {
  let count = 0;
  for (const b of buildings.getAll()) {
    if (b.defId !== 'granary' || b.tier < 1 || b.state === 'building' || b.state === 'supplying') continue;
    if (buildings.getBuildingHp(b) > 0) count++;
  }
  return count;
}

export function isPointOnPavedRoad(tx: number, ty: number, buildings: BuildingManager): boolean {
  for (const b of buildings.getAll()) {
    if (b.defId !== 'paved_road' || b.tier < 1 || b.state !== 'active') continue;
    if (tx >= b.tx - 0.15 && tx <= b.tx + 2.15 && ty >= b.ty - 0.15 && ty <= b.ty + 2.15) {
      return true;
    }
  }
  return false;
}

/** Returns tile footprint rotated for linear walls/gates (`SE` runs along +X, `SW` runs along +Y) */
export function getOrientedFootprint(
  defId: BuildingDefId,
  tierDef: BuildingTierDef,
  facing: BuildingFacing,
): { w: number; h: number } {
  if ((isWallOrGateBuilding(defId) || defId === 'lake_dock') && facing === 'SW') {
    return { w: tierDef.footprintTiles.h, h: tierDef.footprintTiles.w };
  }
  return { w: tierDef.footprintTiles.w, h: tierDef.footprintTiles.h };
}

export interface BuildingInstance {
  readonly id: string;
  readonly defId: BuildingDefId;
  tier: number;
  state: BuildingLifecycleState;
  /** Isometric tile anchor (center for legacy camp tent; top-left integer grid tile for grid-placed plans) */
  tx: number;
  ty: number;
  facing: BuildingFacing;
  /** Materials already deposited toward the next tier */
  delivered: Partial<Record<ItemId, number>>;
  /** Hammer work accumulated once `Start Build` is pressed */
  workDone: number;
  workRequired: number;
  /** Structural HP for raid damage & repair */
  hp?: number;
  maxHp?: number;
  /** Open/closed state for player-built gates */
  gateOpen?: boolean;
}

export interface HammerHitOutcome {
  applied: boolean;
  workDone: number;
  workRequired: number;
  completed: boolean;
  newTierName?: string;
}

export type BuildingListener = () => void;

export class BuildingManager {
  private readonly instances = new Map<string, BuildingInstance>();
  private readonly listeners = new Set<BuildingListener>();
  private nextPlanCounter = 1;

  subscribe(listener: BuildingListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  registerBuilding(inst: BuildingInstance): void {
    const def = BUILDING_DEFS[inst.defId];
    const curTier = def.tiers[Math.min(inst.tier, def.tiers.length - 1)];
    const maxHp = inst.maxHp ?? curTier.maxHp ?? 120;
    this.instances.set(inst.id, {
      ...inst,
      maxHp,
      hp: inst.hp ?? maxHp,
      gateOpen: isGateBuilding(inst.defId) ? Boolean(inst.gateOpen) : undefined,
    });
    this.emit();
  }

  /** Places a new walkable building plan (`state: 'supplying'`, free to place & cancelable!) on the isometric grid */
  placePlan(defId: BuildingDefId, gridTx: number, gridTy: number, facing: BuildingFacing): BuildingInstance {
    const id = `${defId.replace(/_/g, '-')}-${this.nextPlanCounter++}`;
    const targetTier = BUILDING_DEFS[defId].tiers[1] ?? BUILDING_DEFS[defId].tiers[0];
    const maxHp = targetTier.maxHp ?? 120;
    const inst: BuildingInstance = {
      id,
      defId,
      tier: 0,
      state: 'supplying',
      tx: gridTx,
      ty: gridTy,
      facing,
      delivered: {},
      workDone: 0,
      workRequired: 0,
      hp: maxHp,
      maxHp,
      gateOpen: isGateBuilding(defId) ? false : undefined,
    };
    this.instances.set(id, inst);
    this.emit();
    return inst;
  }

  getBuildingMaxHp(inst: BuildingInstance): number {
    const cur = this.getCurrentTierDef(inst);
    return inst.maxHp ?? cur.maxHp ?? 120;
  }

  getBuildingHp(inst: BuildingInstance): number {
    const maxHp = this.getBuildingMaxHp(inst);
    return Math.max(0, Math.min(maxHp, Math.round(inst.hp ?? maxHp)));
  }

  /** Toggles a player-built gate open or closed (only when completed & standing) */
  togglePlayerGate(instId: string): boolean | null {
    const inst = this.instances.get(instId);
    if (!inst || !isGateBuilding(inst.defId) || inst.tier < 1 || inst.state === 'building') return null;
    if (this.getBuildingHp(inst) <= 0) return null;
    inst.gateOpen = !inst.gateOpen;
    this.emit();
    return Boolean(inst.gateOpen);
  }

  /** Applies raid damage to a standing building/wall/gate. Transitions to `damaged` below max HP. */
  applyBuildingDamage(
    instId: string,
    amount: number,
    isProtected?: (inst: BuildingInstance) => boolean,
  ): { applied: number; hp: number; maxHp: number; breached: boolean; becameDamaged: boolean } {
    const inst = this.instances.get(instId);
    if (!inst || amount <= 0 || inst.state === 'building' || inst.state === 'supplying') {
      return { applied: 0, hp: 0, maxHp: 0, breached: false, becameDamaged: false };
    }
    if (isProtected?.(inst)) {
      return {
        applied: 0,
        hp: this.getBuildingHp(inst),
        maxHp: this.getBuildingMaxHp(inst),
        breached: false,
        becameDamaged: false,
      };
    }
    if (inst.tier < 1 && inst.defId !== 'camp_tent') {
      return { applied: 0, hp: 0, maxHp: 0, breached: false, becameDamaged: false };
    }
    const maxHp = this.getBuildingMaxHp(inst);
    const prevHp = this.getBuildingHp(inst);
    if (prevHp <= 0) {
      return { applied: 0, hp: 0, maxHp, breached: false, becameDamaged: false };
    }
    const dmg = Math.max(1, Math.round(amount));
    const nextHp = Math.max(0, prevHp - dmg);
    const wasDamaged = inst.state === 'damaged';
    inst.maxHp = maxHp;
    inst.hp = nextHp;
    if (nextHp < maxHp) {
      inst.state = 'damaged';
    }
    if (nextHp === 0 && isGateBuilding(inst.defId)) {
      inst.gateOpen = true;
    }
    this.emit();
    return {
      applied: prevHp - nextHp,
      hp: nextHp,
      maxHp,
      breached: nextHp === 0,
      becameDamaged: !wasDamaged && inst.state === 'damaged',
    };
  }

  /** Repairs a damaged/breached building via Hammer strike (player or Builder villager). */
  applyRepairHit(
    instId: string,
    buildPower: number,
  ): { applied: boolean; hp: number; maxHp: number; fullyRepaired: boolean } {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building' || inst.state === 'supplying') {
      return { applied: false, hp: 0, maxHp: 0, fullyRepaired: false };
    }
    const maxHp = this.getBuildingMaxHp(inst);
    const prevHp = this.getBuildingHp(inst);
    if (inst.state !== 'damaged' && prevHp >= maxHp) {
      return { applied: false, hp: prevHp, maxHp, fullyRepaired: false };
    }
    const restore = Math.max(15, Math.round(maxHp * 0.18 * Math.max(1, buildPower)));
    const nextHp = Math.min(maxHp, prevHp + restore);
    inst.maxHp = maxHp;
    inst.hp = nextHp;
    const fullyRepaired = nextHp >= maxHp;
    if (fullyRepaired) {
      inst.state = 'active';
    }
    this.emit();
    return { applied: true, hp: nextHp, maxHp, fullyRepaired };
  }

  /** Instantly restores a damaged building to full HP (used by Quick Repair material action) */
  repairToFull(instId: string): boolean {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building' || inst.state === 'supplying') return false;
    const maxHp = this.getBuildingMaxHp(inst);
    if (inst.state !== 'damaged' && this.getBuildingHp(inst) >= maxHp) return false;
    inst.maxHp = maxHp;
    inst.hp = maxHp;
    inst.state = 'active';
    this.emit();
    return true;
  }

  /** Removes a demolishable building (defenses & idle trade carts), refunding 50% of built cost or 100% of unbuilt plan deliveries. */
  demolishBuilding(
    instId: string,
    inventory: PlayerInventory,
    getLockReason?: (inst: BuildingInstance) => string | null,
  ): { ok: boolean; reason?: string } {
    const inst = this.instances.get(instId);
    if (!inst || !isDemolishableBuilding(inst.defId)) {
      return { ok: false, reason: 'This structure cannot be demolished.' };
    }
    if (inst.tier === 0) {
      return { ok: this.removePlan(instId, inventory) };
    }
    if (inst.state === 'building') {
      return { ok: false, reason: 'Cancel active construction before demolishing.' };
    }
    const lockReason = getLockReason?.(inst) ?? null;
    if (lockReason) {
      return { ok: false, reason: lockReason };
    }
    const t1 = BUILDING_DEFS[inst.defId].tiers[1];
    if (t1?.upgradeCost) {
      for (const req of t1.upgradeCost) {
        const refund = Math.max(1, Math.floor(req.count * 0.5));
        inventory.addItem(req.itemId, refund);
      }
    }
    this.instances.delete(instId);
    this.emit();
    return { ok: true };
  }

  /** Removes a player-built defense wall or gate, refunding 50% of built cost or 100% of unbuilt plan deliveries. */
  demolishDefense(instId: string, inventory: PlayerInventory): boolean {
    const inst = this.instances.get(instId);
    if (!inst || !isDefenseBuilding(inst.defId)) return false;
    return this.demolishBuilding(instId, inventory).ok;
  }

  /** Removes an unbuilt placed building plan (`tier === 0`), refunding any deposited materials cleanly */
  removePlan(instId: string, inventory: PlayerInventory): boolean {
    const inst = this.instances.get(instId);
    if (!inst || inst.tier > 0 || !BUILDING_DEFS[inst.defId].placeableOnGrid) return false;
    for (const [key, qty] of Object.entries(inst.delivered)) {
      if (qty && qty > 0) inventory.addItem(key as ItemId, qty);
    }
    this.instances.delete(instId);
    this.emit();
    return true;
  }

  get(id: string): BuildingInstance | undefined {
    return this.instances.get(id);
  }

  getAll(): BuildingInstance[] {
    return Array.from(this.instances.values());
  }

  getCurrentTierDef(inst: BuildingInstance): BuildingTierDef {
    const def = BUILDING_DEFS[inst.defId];
    return def.tiers[Math.min(inst.tier, def.tiers.length - 1)];
  }

  getNextTierDef(inst: BuildingInstance): BuildingTierDef | null {
    const def = BUILDING_DEFS[inst.defId];
    return def.tiers[inst.tier + 1] ?? null;
  }

  getDeliveredCount(inst: BuildingInstance, itemId: ItemId): number {
    return inst.delivered[itemId] ?? 0;
  }

  getRemainingCount(inst: BuildingInstance, itemId: ItemId): number {
    const next = this.getNextTierDef(inst);
    if (!next?.upgradeCost) return 0;
    const req = next.upgradeCost.find((r) => r.itemId === itemId);
    if (!req) return 0;
    return Math.max(0, req.count - this.getDeliveredCount(inst, itemId));
  }

  isFullySupplied(inst: BuildingInstance): boolean {
    const next = this.getNextTierDef(inst);
    if (!next?.upgradeCost || next.upgradeCost.length === 0) return false;
    return next.upgradeCost.every((r) => this.getDeliveredCount(inst, r.itemId) >= r.count);
  }

  /**
   * Deposits up to `amount` of `itemId` toward the building's next tier.
   * Respects Town Boundaries: pulls from PlayerInventory first, then Town Storage Chests when `inTown === true`!
   */
  quickDepositMaterial(
    instId: string,
    itemId: ItemId,
    inventory: PlayerInventory,
    maxAmount?: number,
    storage?: StorageManager,
    inTown = false,
  ): number {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building') return 0;
    const needed = this.getRemainingCount(inst, itemId);
    if (needed <= 0) return 0;
    const want = maxAmount !== undefined ? Math.min(needed, maxAmount) : needed;
    const removed = storage
      ? storage.consumeAvailable(itemId, want, inventory, inTown)
      : inventory.removeItem(itemId, want);
    if (removed <= 0) return 0;
    inst.delivered[itemId] = (inst.delivered[itemId] ?? 0) + removed;
    this.emit();
    return removed;
  }

  /** Moves matching items directly from a clicked PlayerInventory slot into the building's upgrade requirements */
  depositFromInventorySlot(instId: string, slotIdx: number, inventory: PlayerInventory): { itemId: ItemId; added: number } | null {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building') return null;
    const stack = inventory.slots[slotIdx];
    if (!stack) return null;
    const needed = this.getRemainingCount(inst, stack.itemId);
    if (needed <= 0) return null;
    const take = Math.min(needed, stack.count);
    const removed = inventory.removeFromSlot(slotIdx, take);
    if (removed <= 0) return null;
    inst.delivered[stack.itemId] = (inst.delivered[stack.itemId] ?? 0) + removed;
    this.emit();
    return { itemId: stack.itemId, added: removed };
  }

  /** Direct material deposit used by hauling Villagers delivering supplies from Town Storage Chests */
  depositDirect(instId: string, itemId: ItemId, count: number): number {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building' || count <= 0) return 0;
    const needed = this.getRemainingCount(inst, itemId);
    if (needed <= 0) return 0;
    const added = Math.min(needed, count);
    inst.delivered[itemId] = (inst.delivered[itemId] ?? 0) + added;
    this.emit();
    return added;
  }

  /** Starts active scaffolding construction once 100% of required resources have been delivered! */
  startBuild(instId: string): boolean {
    const inst = this.instances.get(instId);
    if (!inst || inst.state === 'building') return false;
    const next = this.getNextTierDef(inst);
    if (!next || !this.isFullySupplied(inst)) return false;
    inst.state = 'building';
    inst.workDone = 0;
    inst.workRequired = next.buildWorkRequired ?? 12;
    this.emit();
    return true;
  }

  /**
   * Applies a Hammer hit (player or future Builder villager) to an actively building site.
   * Scales cleanly with upgraded hammers via `buildPower`!
   */
  applyHammerHit(instId: string, buildPower: number): HammerHitOutcome {
    const inst = this.instances.get(instId);
    if (!inst || inst.state !== 'building') {
      return { applied: false, workDone: 0, workRequired: 0, completed: false };
    }
    const next = this.getNextTierDef(inst);
    if (!next) {
      return { applied: false, workDone: 0, workRequired: 0, completed: false };
    }
    inst.workDone = Math.min(inst.workRequired, inst.workDone + Math.max(1, buildPower));
    if (inst.workDone >= inst.workRequired) {
      const maxHp = next.maxHp ?? inst.maxHp ?? 120;
      inst.tier = next.tier;
      inst.state = 'active';
      inst.delivered = {};
      inst.workDone = 0;
      inst.workRequired = 0;
      inst.maxHp = maxHp;
      inst.hp = maxHp;
      if (isGateBuilding(inst.defId) && inst.gateOpen === undefined) {
        inst.gateOpen = false;
      }
      this.emit();
      return {
        applied: true,
        workDone: next.buildWorkRequired ?? 12,
        workRequired: next.buildWorkRequired ?? 12,
        completed: true,
        newTierName: next.name,
      };
    }
    this.emit();
    return {
      applied: true,
      workDone: inst.workDone,
      workRequired: inst.workRequired,
      completed: false,
    };
  }

  /** Refunds any deposited materials back to PlayerInventory & cancels active construction (safety valve) */
  cancelAndRefund(instId: string, inventory: PlayerInventory): boolean {
    const inst = this.instances.get(instId);
    if (!inst) return false;
    let refundedAny = false;
    for (const [key, qty] of Object.entries(inst.delivered)) {
      if (qty && qty > 0) {
        inventory.addItem(key as ItemId, qty);
        refundedAny = true;
      }
    }
    inst.delivered = {};
    inst.workDone = 0;
    inst.workRequired = 0;
    if (inst.state === 'building') {
      inst.state = inst.tier > 0 || inst.defId === 'camp_tent' ? 'active' : 'supplying';
    }
    this.emit();
    return refundedAny;
  }

  clearAll(): void {
    this.instances.clear();
    this.nextPlanCounter = 1;
    this.emit();
  }

  serialize(): BuildingsSaveState {
    return {
      instances: Array.from(this.instances.values()).map((inst) => ({
        ...inst,
        delivered: { ...inst.delivered },
      })),
      nextPlanCounter: this.nextPlanCounter,
    };
  }

  deserialize(state: BuildingsSaveState): void {
    this.instances.clear();
    for (const inst of state.instances) {
      const def = BUILDING_DEFS[inst.defId];
      if (!def) continue;
      const curTier = def.tiers[Math.min(inst.tier, def.tiers.length - 1)];
      const maxHp = inst.maxHp ?? curTier.maxHp ?? 120;
      this.instances.set(inst.id, {
        ...inst,
        delivered: { ...inst.delivered },
        maxHp,
        hp: typeof inst.hp === 'number' ? Math.max(0, Math.min(maxHp, inst.hp)) : maxHp,
        gateOpen: isGateBuilding(inst.defId) ? Boolean(inst.gateOpen) : undefined,
      });
    }
    this.nextPlanCounter = Math.max(1, state.nextPlanCounter);
    this.emit();
  }
}
