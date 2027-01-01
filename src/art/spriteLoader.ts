import { Texture } from 'pixi.js';
import type { Season } from '../engine/palette';

/**
 * Loads raw 1x pixel-art PNG assets from /assets/sprites/ as HTMLImageElements
 * so we can generate crisp nearest-neighbor PixiJS textures, seasonal variants,
 * snow-capped winter roofs, grounded shadows, and mirrored animations cleanly.
 */

export const SPRITE_PATHS = {
  // Forest Starting Camp & Wilderness Sprites (Palette-Locked Clear-Sky Highland 40)
  campTent: '/assets/sprites/camp_tent.png',
  largeTent: '/assets/sprites/large_tent.png',
  constructionScaffolding: '/assets/sprites/construction_scaffolding.png',
  smallHouse: '/assets/sprites/cottage_tier1.png',
  smallHouseT2: '/assets/sprites/small_house_t2.png',
  campfire: '/assets/sprites/campfire.png',
  campBench: '/assets/sprites/camp_bench.png',
  campSupplies: '/assets/sprites/camp_supplies.png',
  storageChest: '/assets/sprites/storage_chest.png',
  workbench: '/assets/sprites/workbench.png',
  forestPond: '/assets/sprites/forest_pond.png',
  boulderCluster: '/assets/sprites/boulder_cluster.png',
  ironOreNode: '/assets/sprites/iron_ore_node.png',
  fallenLog: '/assets/sprites/fallen_log.png',
  treeStump: '/assets/sprites/tree_stump.png',
  forestOak: '/assets/sprites/forest_oak.png',
  forestWoodland: '/assets/sprites/forest_woodland.png',
  forestPine: '/assets/sprites/forest_pine.png',
  treeCypress: '/assets/sprites/tree_cypress.png',
  berryBush: '/assets/sprites/berry_bush.png',
  berryBushEmpty: '/assets/sprites/berry_bush_empty.png',
  plantedSapling: '/assets/sprites/planted_sapling.png',
  youngTree: '/assets/sprites/young_tree.png',
  fernFlowers: '/assets/sprites/fern_flowers.png',
  mushrooms: '/assets/sprites/mushrooms.png',
  // Playable Hero Turnarounds & Movement Sprite Strips (Palette-Locked)
  heroSE: '/assets/sprites/hero_se.png',
  heroNE: '/assets/sprites/hero_ne.png',
  heroWalkSE: '/assets/sprites/hero_walk_se.png',
  heroWalkNE: '/assets/sprites/hero_walk_ne.png',
  heroRunSE: '/assets/sprites/hero_run_se.png',
  heroRunNE: '/assets/sprites/hero_run_ne.png',
  heroDodgeSE: '/assets/sprites/hero_dodge_se.png',
  heroDodgeNE: '/assets/sprites/hero_dodge_ne.png',
  // Highland Villagers (Male & Female Adult Turnarounds) & Village Props (Palette-Locked Clear-Sky Highland 40)
  villagerFemaleSE: '/assets/sprites/villager_female_se.png',
  villagerFemaleNE: '/assets/sprites/villager_female_ne.png',
  villagerMaleSE: '/assets/sprites/villager_male_se.png',
  villagerMaleNE: '/assets/sprites/villager_male_ne.png',
  villagerTeenFemaleSE: '/assets/sprites/villager_teen_female_se.png',
  villagerTeenFemaleNE: '/assets/sprites/villager_teen_female_ne.png',
  villagerTeenMaleSE: '/assets/sprites/villager_teen_male_se.png',
  villagerTeenMaleNE: '/assets/sprites/villager_teen_male_ne.png',
  villagerChildFemaleSE: '/assets/sprites/villager_child_female_se.png',
  villagerChildFemaleNE: '/assets/sprites/villager_child_female_ne.png',
  villagerChildMaleSE: '/assets/sprites/villager_child_male_se.png',
  villagerChildMaleNE: '/assets/sprites/villager_child_male_ne.png',
  villagerBabySE: '/assets/sprites/villager_baby_se.png',
  villagerBabyNE: '/assets/sprites/villager_baby_ne.png',
  townTaskBoard: '/assets/sprites/town_task_board.png',
  captivePost: '/assets/sprites/captive_post.png',
  // Walled Bandit Fortress Structures, Stone Citadels, Shoreline Accents & Loot Chest (Palette-Locked Clear-Sky Highland 40)
  palisadeWall: '/assets/sprites/palisade_wall.png',
  banditGateClosed: '/assets/sprites/bandit_gate_closed.png',
  banditGateOpen: '/assets/sprites/bandit_gate_open.png',
  stoneFortWall: '/assets/sprites/stone_fort_wall.png',
  stoneGateClosed: '/assets/sprites/stone_gate_closed.png',
  stoneGateOpen: '/assets/sprites/stone_gate_open.png',
  watchtower: '/assets/sprites/watchtower.png',
  ballistaTower: '/assets/sprites/ballista_tower.png',
  spikeTrap: '/assets/sprites/spike_trap.png',
  guardPost: '/assets/sprites/guard_post.png',
  blacksmithForge: '/assets/sprites/blacksmith_forge.png',
  infirmary: '/assets/sprites/infirmary.png',
  infirmaryT2: '/assets/sprites/infirmary_t2.png',
  granary: '/assets/sprites/granary.png',
  timberLonghouse: '/assets/sprites/timber_longhouse.png',
  timberLonghouseT2: '/assets/sprites/timber_longhouse_t2.png',
  chickenCoop: '/assets/sprites/chicken_coop.png',
  livestockBarn: '/assets/sprites/livestock_barn.png',
  livestockBarnT2: '/assets/sprites/livestock_barn_t2.png',
  horseStable: '/assets/sprites/horse_stable.png',
  marketChest: '/assets/sprites/market_chest.png',
  tradeCart: '/assets/sprites/trade_cart.png',
  // Fishing, Lake Docks, Rowboats & Merchant Ships (Palette-Locked Clear-Sky Highland 40)
  lakeDock: '/assets/sprites/lake_dock.png',
  lakeDockT2: '/assets/sprites/lake_dock_t2.png',
  woodenRowboatSE: '/assets/sprites/wooden_rowboat_se.png',
  woodenRowboatNE: '/assets/sprites/wooden_rowboat_ne.png',
  tradeShip: '/assets/sprites/trade_ship_se.png',
  tradeShipSE: '/assets/sprites/trade_ship_se.png',
  tradeShipNE: '/assets/sprites/trade_ship_ne.png',
  // Farm Animals & Livestock Turnarounds (Palette-Locked Clear-Sky Highland 40)
  animalChickenSE: '/assets/sprites/animal_chicken_se.png',
  animalChickenNE: '/assets/sprites/animal_chicken_ne.png',
  animalSheepSE: '/assets/sprites/animal_sheep_se.png',
  animalSheepNE: '/assets/sprites/animal_sheep_ne.png',
  animalCowSE: '/assets/sprites/animal_cow_se.png',
  animalCowNE: '/assets/sprites/animal_cow_ne.png',
  animalDonkeySE: '/assets/sprites/animal_donkey_se.png',
  animalDonkeyNE: '/assets/sprites/animal_donkey_ne.png',
  animalHorseSE: '/assets/sprites/animal_horse_se.png',
  animalHorseNE: '/assets/sprites/animal_horse_ne.png',
  animalChickenJuvSE: '/assets/sprites/animal_chicken_juv_se.png',
  animalChickenJuvNE: '/assets/sprites/animal_chicken_juv_ne.png',
  animalSheepJuvSE: '/assets/sprites/animal_sheep_juv_se.png',
  animalSheepJuvNE: '/assets/sprites/animal_sheep_juv_ne.png',
  animalCowJuvSE: '/assets/sprites/animal_cow_juv_se.png',
  animalCowJuvNE: '/assets/sprites/animal_cow_juv_ne.png',
  animalDonkeyJuvSE: '/assets/sprites/animal_donkey_juv_se.png',
  animalDonkeyJuvNE: '/assets/sprites/animal_donkey_juv_ne.png',
  animalHorseJuvSE: '/assets/sprites/animal_horse_juv_se.png',
  animalHorseJuvNE: '/assets/sprites/animal_horse_juv_ne.png',
  banditTreasureChest: '/assets/sprites/bandit_treasure_chest.png',
  // Enterable Procedural Caves, Ores, Torches & Monsters (Palette-Locked Clear-Sky Highland 40)
  caveEntranceMossy: '/assets/sprites/cave_entrance_mossy.png',
  caveEntranceCrag: '/assets/sprites/cave_entrance_crag.png',
  mountainCragMossy: '/assets/sprites/mountain_crag_mossy.png',
  mountainCragSlate: '/assets/sprites/mountain_crag_slate.png',
  caveExitArch: '/assets/sprites/cave_exit_arch.png',
  caveWallRock: '/assets/sprites/cave_wall_rock.png',
  caveTorch: '/assets/sprites/cave_torch.png',
  silverOreNode: '/assets/sprites/silver_ore_node.png',
  goldOreNode: '/assets/sprites/gold_ore_node.png',
  crystalNode: '/assets/sprites/crystal_node.png',
  pondCattails: '/assets/sprites/pond_cattails.png',
  pondLilyPads: '/assets/sprites/pond_lily_pads.png',
  // Wild Animals, Bandit Swordsmen, Archers, Elite Knights, Crossbowmen & Bandit King Boss Turnarounds
  enemyBoarSE: '/assets/sprites/enemy_boar_se.png',
  enemyBoarNE: '/assets/sprites/enemy_boar_ne.png',
  enemyWolfSE: '/assets/sprites/enemy_wolf_se.png',
  enemyWolfNE: '/assets/sprites/enemy_wolf_ne.png',
  enemyBanditSE: '/assets/sprites/enemy_bandit_se.png',
  enemyBanditNE: '/assets/sprites/enemy_bandit_ne.png',
  enemyBanditScoutSE: '/assets/sprites/enemy_bandit_scout_se.png',
  enemyBanditScoutNE: '/assets/sprites/enemy_bandit_scout_ne.png',
  enemyArcherSE: '/assets/sprites/enemy_archer_se.png',
  enemyArcherNE: '/assets/sprites/enemy_archer_ne.png',
  enemyBanditKnightSE: '/assets/sprites/enemy_bandit_knight_se.png',
  enemyBanditKnightNE: '/assets/sprites/enemy_bandit_knight_ne.png',
  enemyCrossbowSE: '/assets/sprites/enemy_crossbow_se.png',
  enemyCrossbowNE: '/assets/sprites/enemy_crossbow_ne.png',
  enemyBanditKingSE: '/assets/sprites/enemy_bandit_king_se.png',
  enemyBanditKingNE: '/assets/sprites/enemy_bandit_king_ne.png',
  enemyWarlordSE: '/assets/sprites/enemy_warlord_se.png',
  enemyWarlordNE: '/assets/sprites/enemy_warlord_ne.png',
  enemyBroodmotherSE: '/assets/sprites/enemy_broodmother_se.png',
  enemyBroodmotherNE: '/assets/sprites/enemy_broodmother_ne.png',
  enemyGoblinWarchiefSE: '/assets/sprites/enemy_goblin_warchief_se.png',
  enemyGoblinWarchiefNE: '/assets/sprites/enemy_goblin_warchief_ne.png',
  enemyCrystalGolemSE: '/assets/sprites/enemy_crystal_golem_se.png',
  enemyCrystalGolemNE: '/assets/sprites/enemy_crystal_golem_ne.png',
  enemyBriarCaptainSE: '/assets/sprites/enemy_briar_captain_se.png',
  enemyBriarCaptainNE: '/assets/sprites/enemy_briar_captain_ne.png',
  enemyFrostpeakChampionSE: '/assets/sprites/enemy_frostpeak_champion_se.png',
  enemyFrostpeakChampionNE: '/assets/sprites/enemy_frostpeak_champion_ne.png',
  festivalStall: '/assets/sprites/festival_stall.png',
  festivalBanner: '/assets/sprites/festival_banner.png',
  caveGlowShroom: '/assets/sprites/cave_glow_shroom.png',
  caveMineCart: '/assets/sprites/cave_mine_cart.png',
  ancientShrine: '/assets/sprites/ancient_shrine.png',
  waystoneDormant: '/assets/sprites/waystone_dormant.png',
  waystoneActive: '/assets/sprites/waystone_active.png',
  beehive: '/assets/sprites/beehive.png',
  terraceRampSE: '/assets/sprites/terrace_ramp_se.png',
  terraceRampSW: '/assets/sprites/terrace_ramp_sw.png',
  appleTree: '/assets/sprites/apple_tree.png',
  appleTreeEmpty: '/assets/sprites/apple_tree_empty.png',
  pearTree: '/assets/sprites/pear_tree.png',
  pearTreeEmpty: '/assets/sprites/pear_tree_empty.png',
  enemySlimeSE: '/assets/sprites/enemy_slime_se.png',
  enemySlimeNE: '/assets/sprites/enemy_slime_ne.png',
  enemyGoblinSE: '/assets/sprites/enemy_goblin_se.png',
  enemyGoblinNE: '/assets/sprites/enemy_goblin_ne.png',
  enemySpiderSE: '/assets/sprites/enemy_spider_se.png',
  enemySpiderNE: '/assets/sprites/enemy_spider_ne.png',
  // 1x Palette-Locked Collectible World Pickups
  pickupWood: '/assets/sprites/pickup_wood.png',
  pickupSapling: '/assets/sprites/pickup_sapling.png',
  pickupStone: '/assets/sprites/pickup_stone.png',
  pickupIronOre: '/assets/sprites/pickup_iron_ore.png',
  pickupBerries: '/assets/sprites/pickup_berries.png',
  pickupMushroom: '/assets/sprites/pickup_mushroom.png',
  pickupTurnip: '/assets/sprites/pickup_turnip.png',
  pickupWheat: '/assets/sprites/pickup_wheat.png',
  pickupCarrot: '/assets/sprites/pickup_carrot.png',
  pickupTurnipSeed: '/assets/icons/icon_turnip_seed.png',
  pickupWheatSeed: '/assets/icons/icon_wheat_seed.png',
  pickupCarrotSeed: '/assets/icons/icon_carrot_seed.png',
  pickupWildHide: '/assets/icons/icon_wild_hide.png',
  pickupRawMeat: '/assets/icons/icon_raw_meat.png',
  pickupSilverOre: '/assets/icons/icon_silver_ore.png',
  pickupSilverIngot: '/assets/icons/icon_silver_ingot.png',
  pickupGoldOre: '/assets/icons/icon_gold_ore.png',
  pickupGoldIngot: '/assets/icons/icon_gold_ingot.png',
  pickupHighlandCrystal: '/assets/icons/icon_highland_crystal.png',
  pickupSlimeGel: '/assets/icons/icon_slime_gel.png',
  pickupSpiderSilk: '/assets/icons/icon_spider_silk.png',
  pickupSilverSword: '/assets/icons/icon_silver_sword.png',
  pickupFishingRod: '/assets/icons/icon_fishing_rod.png',
  pickupHighlandFishingRod: '/assets/icons/icon_highland_fishing_rod.png',
  pickupWoodenRowboat: '/assets/icons/icon_wooden_rowboat.png',
  pickupHandAxe: '/assets/icons/icon_axe.png',
  pickupRusticSword: '/assets/icons/icon_sword.png',
  pickupStonePickaxe: '/assets/icons/icon_pickaxe.png',
  pickupWoodenHammer: '/assets/icons/icon_hammer.png',
  pickupIronHoe: '/assets/icons/icon_hoe.png',
  pickupWateringCan: '/assets/icons/icon_watering_can.png',
  pickupIronHammer: '/assets/icons/icon_iron_hammer.png',
  pickupIronAxe: '/assets/icons/icon_iron_axe.png',
  pickupSteelPickaxe: '/assets/icons/icon_steel_pickaxe.png',
  pickupIronSword: '/assets/icons/icon_iron_sword.png',
  pickupSteelSword: '/assets/icons/icon_steel_sword.png',
  pickupIronIngot: '/assets/icons/icon_iron_ingot.png',
  pickupStorageChest: '/assets/icons/icon_storage_chest.png',
  pickupPackSatchel: '/assets/icons/icon_pack_satchel.png',
  pickupRootStew: '/assets/icons/icon_root_stew.png',
  pickupBerryTart: '/assets/icons/icon_berry_tart.png',
  pickupRoastedMeat: '/assets/icons/icon_roasted_meat.png',
  pickupBrookTrout: '/assets/icons/icon_brook_trout.png',
  pickupPondPerch: '/assets/icons/icon_pond_perch.png',
  pickupHighlandSalmon: '/assets/icons/icon_highland_salmon.png',
  pickupSilverPike: '/assets/icons/icon_silver_pike.png',
  pickupGrilledFish: '/assets/icons/icon_grilled_fish.png',
  pickupSmokedSalmon: '/assets/icons/icon_smoked_salmon.png',
  pickupFishChowder: '/assets/icons/icon_fish_chowder.png',
  pickupAnimalFeed: '/assets/icons/icon_animal_feed.png',
  pickupFreshEgg: '/assets/icons/icon_fresh_egg.png',
  pickupWoolFleece: '/assets/icons/icon_wool_fleece.png',
  pickupFreshMilk: '/assets/icons/icon_fresh_milk.png',
  pickupHighlandCheese: '/assets/icons/icon_highland_cheese.png',
  pickupHighlandOmelet: '/assets/icons/icon_highland_omelet.png',
  pickupHighlandCod: '/assets/icons/icon_highland_cod.png',
  pickupSeaBass: '/assets/icons/icon_sea_bass.png',
  pickupSaltedCod: '/assets/icons/icon_salted_cod.png',
  pickupHerbalPoultice: '/assets/icons/icon_herbal_poultice.png',
  pickupHealingSalve: '/assets/icons/icon_healing_salve.png',
  pickupCrystalElixir: '/assets/icons/icon_crystal_elixir.png',
  pickupWeddingRing: '/assets/icons/icon_wedding_ring.png',
  pickupGuardLeatherArmor: '/assets/icons/icon_guard_leather_armor.png',
  pickupSoldierIronArmor: '/assets/icons/icon_soldier_iron_armor.png',
  pickupKnightPlateArmor: '/assets/icons/icon_knight_plate_armor.png',
  pickupMelonSeed: '/assets/icons/icon_melon_seed.png',
  pickupSunMelon: '/assets/icons/icon_sun_melon.png',
  pickupPumpkinSeed: '/assets/icons/icon_pumpkin_seed.png',
  pickupAutumnPumpkin: '/assets/icons/icon_autumn_pumpkin.png',
  pickupFrostrootSeed: '/assets/icons/icon_frostroot_seed.png',
  pickupWinterFrostroot: '/assets/icons/icon_winter_frostroot.png',
  pickupAppleSapling: '/assets/icons/icon_apple_sapling.png',
  pickupHighlandApple: '/assets/icons/icon_highland_apple.png',
  pickupPearSapling: '/assets/icons/icon_pear_sapling.png',
  pickupGoldenPear: '/assets/icons/icon_golden_pear.png',
  pickupWildHoney: '/assets/icons/icon_wild_honey.png',
  pickupSpicedCider: '/assets/icons/icon_spiced_cider.png',
  pickupHoneyFeast: '/assets/icons/icon_honey_feast.png',
  pickupFrostrootElixir: '/assets/icons/icon_frostroot_elixir.png',
  pickupRunicBlade: '/assets/icons/icon_runic_blade.png',
  pickupSpiderfangBlade: '/assets/icons/icon_spiderfang_blade.png',
  pickupWarchiefCleaver: '/assets/icons/icon_warchief_cleaver.png',
  pickupCrystalAegisArmor: '/assets/icons/icon_crystal_aegis_armor.png',
  pickupBriarLongblade: '/assets/icons/icon_briar_longblade.png',
  pickupFrostpeakBattleaxe: '/assets/icons/icon_frostpeak_battleaxe.png',
  pickupBlossomCake: '/assets/icons/icon_blossom_cake.png',
  pickupSolsticePunch: '/assets/icons/icon_solstice_punch.png',
  pickupHarvestPie: '/assets/icons/icon_harvest_pie.png',
  pickupFrosttideLoaf: '/assets/icons/icon_frosttide_loaf.png',
  droppedPack: '/assets/icons/icon_pack_satchel.png',
  // Palette-Locked Farming Tilled Soil & 4-Stage Crops
  soilDry: '/assets/sprites/soil_dry.png',
  soilWet: '/assets/sprites/soil_wet.png',
  cropSeeded: '/assets/sprites/crop_seeded.png',
  cropTurnip1: '/assets/sprites/crop_turnip_1.png',
  cropTurnip2: '/assets/sprites/crop_turnip_2.png',
  cropTurnip3: '/assets/sprites/crop_turnip_3.png',
  cropWheat1: '/assets/sprites/crop_wheat_1.png',
  cropWheat2: '/assets/sprites/crop_wheat_2.png',
  cropWheat3: '/assets/sprites/crop_wheat_3.png',
  cropCarrot1: '/assets/sprites/crop_carrot_1.png',
  cropCarrot2: '/assets/sprites/crop_carrot_2.png',
  cropCarrot3: '/assets/sprites/crop_carrot_3.png',
  cropMelon1: '/assets/sprites/crop_melon_1.png',
  cropMelon2: '/assets/sprites/crop_melon_2.png',
  cropMelon3: '/assets/sprites/crop_melon_3.png',
  cropPumpkin1: '/assets/sprites/crop_pumpkin_1.png',
  cropPumpkin2: '/assets/sprites/crop_pumpkin_2.png',
  cropPumpkin3: '/assets/sprites/crop_pumpkin_3.png',
  cropFrostroot1: '/assets/sprites/crop_frostroot_1.png',
  cropFrostroot2: '/assets/sprites/crop_frostroot_2.png',
  cropFrostroot3: '/assets/sprites/crop_frostroot_3.png',
  // Seamless Palette-Locked Forest Ground & Procedural Water Swatches
  forestGrass: '/assets/terrain/forest_grass.png',
  forestMoss: '/assets/terrain/forest_moss.png',
  forestDirt: '/assets/terrain/forest_dirt.png',
  forestStones: '/assets/terrain/forest_stones.png',
  forestWater: '/assets/terrain/forest_water.png',
  forestWaterShore: '/assets/terrain/forest_water_shore.png',
  caveFloor: '/assets/terrain/cave_floor.png',
  caveFloorMoss: '/assets/terrain/cave_floor_moss.png',
  // Palette-Locked Building Interiors (Separate Interior Scene Transitions)
  tentInterior: '/assets/interiors/tent_interior.png',
  largeTentInterior: '/assets/interiors/large_tent_interior.png',
  smallHouseInterior: '/assets/interiors/small_house_interior.png',
} as const;

export type SpriteKey = keyof typeof SPRITE_PATHS;
export type RawImageAtlas = Record<SpriteKey, HTMLImageElement>;

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite asset: ${url}`));
    img.src = url;
  });
}

export async function loadAllSpriteImages(): Promise<RawImageAtlas> {
  const entries = await Promise.all(
    (Object.keys(SPRITE_PATHS) as SpriteKey[]).map(async (key) => {
      const img = await loadImage(SPRITE_PATHS[key]);
      return [key, img] as const;
    }),
  );
  return Object.fromEntries(entries) as RawImageAtlas;
}

export interface SpriteProcessOptions {
  /** Apply seasonal recoloring to green foliage pixels */
  seasonFoliage?: Season;
  /** Keep evergreens green in autumn; add subtle snow frost in winter */
  isEvergreen?: boolean;
  /** Add crisp pixel snow dusting on upper sunlit surfaces in winter */
  winterRoofSnow?: boolean;
  /** Freeze Highland teal pond water into crystalline winter ice */
  winterWaterIce?: boolean;
  /**
   * Bottom-edge ground contact ambient occlusion darkening so grounded sprites weld into the earth:
   * - `true`: crisp 3px base seam for structures/furniture/trunks
   * - `'strong'`: deeper 7px curved underside shading (directional upper-left sun bias) for rounded rocks, ore & bushes
   */
  groundContactAO?: boolean | 'strong';
  /** Optional grounded cast shadow ellipse underneath the sprite */
  shadow?: { rx: number; ry: number; offsetX?: number; offsetY?: number; alpha?: number };
}

/**
 * Converts a loaded 1x PNG into a crisp nearest-neighbor PixiJS Texture,
 * optionally adding a soft grounded cast shadow and seasonal foliage / winter snow transforms.
 */
export function buildSpriteTextureFromImage(
  img: HTMLImageElement,
  opts: SpriteProcessOptions = {},
): Texture {
  const padBottom = opts.shadow ? Math.ceil(opts.shadow.ry) + 4 : 0;
  const padRight = opts.shadow ? Math.max(0, Math.ceil((opts.shadow.offsetX ?? 0) + opts.shadow.rx - img.width / 2)) + 4 : 0;
  const w = img.width + padRight;
  const h = img.height + padBottom;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = false;

  // 1. Draw grounded cast shadow first (underneath sprite)
  if (opts.shadow) {
    const sx = Math.round(img.width / 2 + (opts.shadow.offsetX ?? 3));
    const sy = Math.round(img.height - 2 + (opts.shadow.offsetY ?? 0));
    const rx = opts.shadow.rx;
    const ry = opts.shadow.ry;
    ctx.fillStyle = '#1E2024';
    ctx.globalAlpha = opts.shadow.alpha ?? 0.3;
    for (let y = Math.floor(sy - ry); y <= Math.ceil(sy + ry); y++) {
      for (let x = Math.floor(sx - rx); x <= Math.ceil(sx + rx); x++) {
        const nx = (x - sx) / rx;
        const ny = (y - sy) / ry;
        if (nx * nx + ny * ny <= 1.0 && x >= 0 && y >= 0 && x < w && y < h) {
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  // 2. Draw sprite into a temp buffer for clean pixel-level seasonal recoloring
  const tmp = document.createElement('canvas');
  tmp.width = img.width;
  tmp.height = img.height;
  const tctx = tmp.getContext('2d');
  if (!tctx) throw new Error('Canvas 2D context unavailable');
  tctx.imageSmoothingEnabled = false;
  tctx.drawImage(img, 0, 0);

  const season = opts.seasonFoliage;
  const needsPixelPass =
    (season && season !== 'summer') ||
    opts.winterRoofSnow ||
    opts.winterWaterIce ||
    opts.groundContactAO;

  if (needsPixelPass) {
    const imgData = tctx.getImageData(0, 0, tmp.width, tmp.height);
    const d = imgData.data;

    // Precompute per-column bottom-most opaque pixel for crisp bottom-contact ground AO
    let colBottom: Int16Array | null = null;
    let lowestOpaqueY = 0;
    if (opts.groundContactAO) {
      colBottom = new Int16Array(tmp.width).fill(-1);
      for (let y = 0; y < tmp.height; y++) {
        for (let x = 0; x < tmp.width; x++) {
          if (d[(y * tmp.width + x) * 4 + 3] >= 128) {
            colBottom[x] = y;
            if (y > lowestOpaqueY) lowestOpaqueY = y;
          }
        }
      }
    }

    for (let y = 0; y < tmp.height; y++) {
      for (let x = 0; x < tmp.width; x++) {
        const idx = (y * tmp.width + x) * 4;
        const a = d[idx + 3];
        if (a < 128) continue;
        let r = d[idx];
        let g = d[idx + 1];
        let b = d[idx + 2];

        const isGreenish = g > r + 8 && g > b + 6 && g > 48;

        // Seasonal foliage transform (Spring vibrant, Autumn russet-gold, Winter frosted)
        if (season && season !== 'summer' && isGreenish) {
          if (season === 'spring') {
            r = Math.min(255, Math.round(r * 1.04));
            g = Math.min(255, Math.round(g * 1.12));
            b = Math.max(0, Math.round(b * 0.92));
          } else if (season === 'autumn') {
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (!opts.isEvergreen) {
              // Shift deciduous greens smoothly into rich autumn amber/russet/gold
              r = Math.min(255, Math.round(lum * 1.55 + 24));
              g = Math.min(255, Math.round(lum * 0.96 + 8));
              b = Math.max(0, Math.round(lum * 0.45));
            } else {
              // Harmonize evergreens into deeper warm-shaded autumn highland pine
              r = Math.min(255, Math.round(r * 0.96 + 10));
              g = Math.max(0, Math.round(g * 0.88));
              b = Math.max(0, Math.round(b * 0.84));
            }
          } else if (season === 'winter') {
            const topRatio = 1 - y / tmp.height;
            const lum = 0.299 * r + 0.587 * g + 0.114 * b;
            if (!opts.isEvergreen) {
              // Frosted pale blue-slate foliage with snow clusters on top
              const snowBias = topRatio > 0.42 && lum > 78 ? 0.68 : 0.3;
              r = Math.round(lum * 0.85 * (1 - snowBias) + 226 * snowBias);
              g = Math.round(lum * 0.94 * (1 - snowBias) + 236 * snowBias);
              b = Math.round(lum * 1.05 * (1 - snowBias) + 244 * snowBias);
            } else {
              // Cool frosted highland pine with crisp snow-dusted upper silhouette clusters
              const up3 = y > 3 ? ((y - 3) * tmp.width + x) * 4 : -1;
              const exposedTop = up3 < 0 || d[up3 + 3] < 128;
              if (exposedTop || (topRatio > 0.34 && lum > 68 && ((x * 5 + y * 9) % 5 < 3))) {
                r = Math.round(r * 0.24 + 224 * 0.76);
                g = Math.round(g * 0.24 + 236 * 0.76);
                b = Math.round(b * 0.24 + 244 * 0.76);
              } else {
                r = Math.round(r * 0.84 + 14);
                g = Math.round(g * 0.92 + 16);
                b = Math.min(255, Math.round(b * 1.18 + 22));
              }
            }
          }
        }

        // Freeze Highland teal water pixels into smooth pale crystalline winter ice
        if (opts.winterWaterIce) {
          const isWaterTeal = b > r + 14 && g > r + 10 && b >= 85;
          if (isWaterTeal) {
            const band = (x + y * 2) % 37;
            if (band === 0 || band === 1) {
              r = 232;
              g = 240;
              b = 242;
            } else if (b < 110) {
              r = 143;
              g = 162;
              b = 178;
            } else {
              r = 198;
              g = 214;
              b = 224;
            }
          }
        }

        // Winter snow caps on upper roofs, tent ridge, boulders, and props
        if (opts.winterRoofSnow && y < tmp.height * 0.72) {
          const lum = 0.299 * r + 0.587 * g + 0.114 * b;
          let depthFromTop = 99;
          for (let dy = 1; dy <= 5; dy++) {
            const upY = y - dy;
            if (upY < 0 || d[(upY * tmp.width + x) * 4 + 3] < 128) {
              depthFromTop = dy;
              break;
            }
          }
          const isDarkOutline = lum < 36;
          const isWaterTeal = b > r + 14 && g > r + 10 && b >= 85;
          if (!isDarkOutline && !isWaterTeal) {
            const driftWave = Math.sin(x * 0.45) * 1.4;
            if (depthFromTop <= 3.2 + driftWave) {
              const mix = depthFromTop <= 2 ? 0.86 : 0.72;
              r = Math.round(r * (1 - mix) + 230 * mix);
              g = Math.round(g * (1 - mix) + 240 * mix);
              b = Math.round(b * (1 - mix) + 246 * mix);
            } else if (y < tmp.height * 0.55 && lum > 150) {
              // Gentle smooth snow layer resting on sunlit upper tent/roof slopes
              const mix = 0.55;
              r = Math.round(r * (1 - mix) + 226 * mix);
              g = Math.round(g * (1 - mix) + 236 * mix);
              b = Math.round(b * (1 - mix) + 244 * mix);
            }
          }
        }

        // Bottom-rim ground contact ambient occlusion (directional upper-left sunlight -> deeper underside rounding!)
        if (colBottom) {
          const by = colBottom[x];
          const isStrong = opts.groundContactAO === 'strong';
          const maxRimOffset = isStrong ? 20 : 14;
          if (by >= 0 && lowestOpaqueY - by <= maxRimOffset) {
            const distFromBottom = by - y;
            const maxDepth = isStrong ? 7 : 3;
            if (isStrong && distFromBottom === 0) {
              // Softly harmonize the very bottom 1px outline into deep pine/earth shadow so rocks & bushes meld into the grass bed!
              if (isGreenish || (r < 45 && g < 45 && b < 45)) {
                r = 26;
                g = 40;
                b = 34;
              }
            } else if (distFromBottom >= 1 && distFromBottom <= maxDepth) {
              const lum = 0.299 * r + 0.587 * g + 0.114 * b;
              if (lum > 38) {
                let ao = 0;
                if (isStrong) {
                  // Smooth curved underside shading: stronger on the right/shaded side opposite upper-left sunlight!
                  const t = 1 - (distFromBottom - 1) / maxDepth; // 1.0 at bottom -> ~0.14 at depth 7
                  const sideBias = 0.72 + 0.42 * (x / Math.max(1, tmp.width - 1));
                  ao = Math.min(0.42, t * t * 0.36 * sideBias);
                } else {
                  ao = distFromBottom === 1 ? 0.22 : distFromBottom === 2 ? 0.13 : 0.06;
                }
                // Preserve lush cool pine shadows on green foliage; deep Highland slate on stone/wood
                const tr = isGreenish ? 22 : 26;
                const tg = isGreenish ? 38 : 32;
                const tb = isGreenish ? 34 : 38;
                r = Math.round(r * (1 - ao) + tr * ao);
                g = Math.round(g * (1 - ao) + tg * ao);
                b = Math.round(b * (1 - ao) + tb * ao);
              }
            }
          }
        }

        d[idx] = r;
        d[idx + 1] = g;
        d[idx + 2] = b;
      }
    }
    tctx.putImageData(imgData, 0, 0);
  }

  ctx.drawImage(tmp, 0, 0);

  const tex = Texture.from(canvas);
  tex.source.scaleMode = 'nearest';
  return tex;
}
