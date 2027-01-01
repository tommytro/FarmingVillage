import './style.css';
import { Application, Container, TextureSource } from 'pixi.js';
import { getSwordVisualTierForItem } from './art/playerSprites';
import { loadAllSpriteImages } from './art/spriteLoader';
import { PixelCamera, type ZoomTier } from './engine/camera';
import { InputManager } from './engine/input';
import { tileToScreen } from './engine/iso';
import type { Season } from './engine/palette';
import { SaveStorage } from './engine/saveStorage';
import {
  BUILDING_DEFS,
  BuildingManager,
  getActiveGranaryCount,
  getActiveInfirmaryBuildings,
  getBuildingBedInfo,
  getDockChestId,
  getGranaryChestId,
  getInfirmaryChestId,
  getMarketChestId,
  getOrientedFootprint,
  isDefenseBuilding,
  isLivestockShelter,
  isPointOnPavedRoad,
  isWalkableRoad,
  type BuildingDefId,
  type BuildingFacing,
} from './sim/buildings';
import { DefenseCombatSystem } from './sim/defenseCombat';
import { DiplomacyManager } from './sim/diplomacy';
import { EnemyManager, type RaidCombatContext } from './sim/enemies';
import { ExplorationManager } from './sim/exploration';
import { FestivalManager } from './sim/festivals';
import { FarmManager, isCropSeedItem, WATERING_CAN_MAX_CHARGES } from './sim/farming';
import { HEARTH_BLESSING_HP_REGEN_PER_SEC } from './sim/family';
import { FISH_SPECIES, FishingManager } from './sim/fishing';
import { PlayerInventory, QUICKBAR_SIZE } from './sim/inventory';
import { getItemDef, ITEM_DEFS, MEDICINE_ITEM_IDS, type ItemId } from './sim/items';
import { isFeedItemForSpecies, LIVESTOCK_DEFS, LivestockManager } from './sim/livestock';
import { PlayerStats, type DroppedPackRecord } from './sim/playerStats';
import { RaidManager } from './sim/raids';
import { evaluateSettlementProgress } from './sim/settlement';
import {
  isBanditLootChestId,
  isInsideTownBoundary,
  setTownBoundaryRadius,
  setTownCenter,
  StorageManager,
  TOWN_CENTER_TX,
  TOWN_CENTER_TY,
} from './sim/storage';
import { VILLAGER_TRAITS, VillagerManager } from './sim/villagers';
import {
  BIOME_DEFS,
  createRandomWorldSeed,
  generateWorldBlueprint,
  sampleBiomeAt,
  type GeneratedWorldBlueprint,
  type WorldGenTuning,
  type WorldSizePreset,
} from './sim/worldGen';
import { WorldMapState } from './sim/worldMapState';
import { createCombatController } from './game/combatAndDeath';
import { createInteractionController } from './game/interactions';
import { createSaveController } from './game/saveController';
import { createSceneController, type ActiveSceneKind } from './game/sceneController';
import { BuildingUi } from './ui/buildingUi';
import { BuildMenuUi } from './ui/buildMenuUi';
import { CraftingUi } from './ui/craftingUi';
import { FestivalUi } from './ui/festivalUi';
import { FestivalRenderer } from './world/festivalRenderer';
import { DiplomacyUi } from './ui/diplomacyUi';
import { FishingUi } from './ui/fishingUi';
import { PrototypeHud } from './ui/hud';
import { InventoryUi } from './ui/inventoryUi';
import { LivestockUi } from './ui/livestockUi';
import { MapUi } from './ui/mapUi';
import { SaveMenuUi } from './ui/saveMenuUi';
import { SkillTreeUi } from './ui/skillTreeUi';
import { StorageUi } from './ui/storageUi';
import { VillageUi } from './ui/villageUi';
import { CaveScene } from './world/caveScene';
import { DiplomacyRenderer } from './world/diplomacyRenderer';
import { EnemyRenderer } from './world/enemyRenderer';
import { FishingRenderer } from './world/fishingRenderer';
import { LivestockRenderer } from './world/livestockRenderer';
import { VillagerRenderer } from './world/villagerRenderer';
import { EnvironmentSystem, type TimePreset, type WeatherKind } from './world/environment';
import { LightingSystem, type PointLightDesc } from './world/lightingSystem';
import {
  InteriorScene,
  LARGE_TENT_INTERIOR_DEF,
  SMALL_HOUSE_INTERIOR_DEF,
  TENT_INTERIOR_DEF,
} from './world/interiorScene';
import { PickupSystem } from './world/pickups';
import { Player } from './world/player';
import {
  WorldMap,
  type BuildingDoorway,
  type FarmActionValidation,
  type PlacementValidation,
  type SaplingValidation,
} from './world/worldMap';

async function bootstrap(): Promise<void> {
  // Art Bible v1.0: enforce nearest-neighbor scaling on EVERY texture (zero mixels!)
  TextureSource.defaultOptions.scaleMode = 'nearest';

  const stageEl = document.getElementById('canvas-stage');
  const hudEl = document.getElementById('hud-root');
  if (!stageEl || !hudEl) {
    throw new Error('Missing #canvas-stage or #hud-root container');
  }

  const [app, atlas] = await Promise.all([
    (async () => {
      const a = new Application();
      await a.init({
        width: 480,
        height: 270,
        backgroundColor: 0x1e322c,
        antialias: false,
        roundPixels: true,
        resolution: 1,
      });
      return a;
    })(),
    loadAllSpriteImages(),
  ]);

  stageEl.appendChild(app.canvas);

  // Scene hierarchy (strictly ordered for post-multiply additive emissive lighting!):
  // 1. worldContainer (moves with camera)
  //      â”œâ”€â”€ groundLayer (organic terrain, diorama skirt, retaining walls, stone stairs)
  //      â”œâ”€â”€ decalLayer (pond water ripples)
  //      â”œâ”€â”€ objectLayer (y-sorted real PNG buildings, trees, props, player)
  //      â”œâ”€â”€ player.vfxLayer (crisp 1x slash sparks, dust & dash afterimages)
  //      â””â”€â”€ worldEffectsLayer (chimney smoke, ground rain splashes)
  // 2. lightingLayer (screen-space day/night multiply grade)
  // 3. worldGlowContainer (synced to camera; additive window/lantern glows & warm ground light pools!)
  // 4. weatherLayer (screen-space 1x rain/snow clipped over village island)
  const worldContainer = new Container();
  const worldEffectsLayer = new Container();
  const lightingLayer = new Container();
  const worldGlowContainer = new Container();
  const weatherLayer = new Container();

  let currentSeason: Season = 'summer'; // Core Clear-Sky Highland 40 anchor!
  let currentBlueprint: GeneratedWorldBlueprint = generateWorldBlueprint(createRandomWorldSeed());
  setTownCenter(currentBlueprint.centerTx, currentBlueprint.centerTy);
  const world = new WorldMap(atlas, currentSeason, currentBlueprint);
  const interiors = new Map<string, InteriorScene>([
    ['camp-tent', new InteriorScene(atlas, TENT_INTERIOR_DEF)],
    ['large-tent', new InteriorScene(atlas, LARGE_TENT_INTERIOR_DEF)],
    ['small-house', new InteriorScene(atlas, SMALL_HOUSE_INTERIOR_DEF)],
  ]);
  let activeInterior: InteriorScene = interiors.get('camp-tent')!;
  const player = new Player(atlas);
  const inventory = new PlayerInventory();
  const playerStats = new PlayerStats();
  const enemies = new EnemyManager(currentBlueprint.enemySpawns);
  const enemyRenderer = new EnemyRenderer(atlas, world.objectLayer);
  const villagers = new VillagerManager(currentBlueprint.captiveSpawn);
  villagers.setCaptiveSpawns(currentBlueprint.captiveSpawns);
  villagers.ensureWorldCaptivesPresent();
  const villagerRenderer = new VillagerRenderer(atlas, world.objectLayer);
  const diplomacy = new DiplomacyManager(currentBlueprint.neighborCities, currentBlueprint.ocean);
  const diplomacyRenderer = new DiplomacyRenderer(atlas, world.objectLayer);
  const livestock = new LivestockManager(currentBlueprint.wildAnimalSpawns);
  const livestockRenderer = new LivestockRenderer(atlas, world.objectLayer);
  const fishing = new FishingManager(currentBlueprint.waterBodies, currentBlueprint.seedHash);
  const fishingRenderer = new FishingRenderer(atlas, world.objectLayer);
  const exploration = new ExplorationManager();
  const festivals = new FestivalManager();
  const festivalRenderer = new FestivalRenderer(atlas, world.objectLayer, world.glowLayer);
  let debugCaveIdx = 0;
  const raids = new RaidManager();
  const defenseCombat = new DefenseCombatSystem();
  let droppedPacks: DroppedPackRecord[] = [];
  let nextDroppedPackId = 1;
  const buildings = new BuildingManager();
  const farm = new FarmManager();
  const storage = new StorageManager();
  const mapState = new WorldMapState(world.width, world.height, currentBlueprint.pois);
  const saveStorage = new SaveStorage();
  let lastSettlementRank = 0;
  let settlementSyncTimer = 0;
  const syncSettlementTier = (announce = false) => {
    const snap = evaluateSettlementProgress(buildings, villagers, diplomacy);
    setTownBoundaryRadius(snap.townBoundaryRadius);
    for (const b of buildings.getAll()) {
      if (b.defId === 'granary' && b.tier >= 1 && b.state === 'active') {
        storage.ensureBuiltInChest(getGranaryChestId(b.id), 'Village Granary Vault', b.tx + 1.5, b.ty + 1.5);
      } else if (b.defId === 'infirmary' && b.tier >= 1 && b.state === 'active') {
        storage.ensureBuiltInChest(getInfirmaryChestId(b.id), 'Medicine Cabinet', b.tx + 2.0, b.ty + 2.0);
      } else if (b.defId === 'market_chest' && b.tier >= 1 && b.state === 'active') {
        storage.ensureBuiltInChest(getMarketChestId(b.id), 'Market Depot Chest', b.tx + 1.0, b.ty + 1.0);
      }
    }
    hud?.setSettlementTier(snap.tier.name);
    if (announce && snap.tier.rank > lastSettlementRank) {
      inventoryUi?.showToast(
        `Settlement Milestone! Your camp is now a ${snap.tier.name}! (Town Boundary: ${snap.townBoundaryRadius}t, +${snap.bonusBeds} Beds)`,
      );
      saveWorldToSlot('autosave');
    }
    lastSettlementRank = snap.tier.rank;
    return snap;
  };
  const registerStarterBuildings = () => {
    buildings.registerBuilding({
      id: 'camp-tent',
      defId: 'camp_tent',
      tier: 0,
      state: 'active',
      tx: 86.8,
      ty: 86.8,
      facing: 'SE',
      delivered: {},
      workDone: 0,
      workRequired: 0,
    });
  };
  registerStarterBuildings();
  storage.seedBanditLootChests(currentBlueprint.lootChests);
  world.syncStorageVisuals(storage);
  enemies.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
  villagers.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
  livestock.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
  const pickups = new PickupSystem(atlas);

  // Separate scene roots inside worldContainer so Overworld <-> Interior swaps cleanly!
  const overworldRoot = new Container();
  overworldRoot.addChild(world.groundLayer);
  overworldRoot.addChild(world.decalLayer);
  overworldRoot.addChild(world.shadowLayer);
  overworldRoot.addChild(pickups.layer);
  overworldRoot.addChild(world.objectLayer);
  overworldRoot.addChild(world.placementOverlayLayer);
  overworldRoot.addChild(player.vfxLayer);
  overworldRoot.addChild(worldEffectsLayer);

  const interiorRoot = new Container();
  interiorRoot.visible = false;
  for (const scene of interiors.values()) {
    scene.root.visible = false;
    scene.glowLayer.visible = false;
    interiorRoot.addChild(scene.root);
    worldGlowContainer.addChild(scene.glowLayer);
  }

  const caveRoot = new Container();
  caveRoot.visible = false;

  world.shadowLayer.addChild(player.shadowSprite);
  world.objectLayer.addChild(player.sprite);

  worldContainer.addChild(overworldRoot);
  worldContainer.addChild(interiorRoot);
  worldContainer.addChild(caveRoot);
  worldGlowContainer.addChild(world.glowLayer);

  let activeScene: ActiveSceneKind = 'overworld';
  let activeDoorway: BuildingDoorway | null = null;
  let activeCave: CaveScene | null = null;
  let isTransitioning = false;
  let applyPlayerDamageRef: (amt: number, bypassInvuln?: boolean) => void = () => {};
  let eatItemFromSlotRef: (slotIdx: number) => boolean = () => false;
  let saveWorldToSlotRef: (slotId: import('./sim/saveSchema').SaveSlotId, toastMsg?: string) => boolean = () => false;
  let applyLoadedSaveRef: (data: import('./sim/saveSchema').SaveGameData, toastMsg?: string) => void = () => {};
  let slotDisplayNameRef: (slotId: import('./sim/saveSchema').SaveSlotId) => string = (s) => s;
  let resetToNewWorldRef: (customSeed?: string, sizePreset?: WorldSizePreset, tuning?: WorldGenTuning) => void = () => {};
  let runSceneFadeRef: (onSwap: () => void) => void = (cb) => cb();
  const saveWorldToSlot = (slotId: import('./sim/saveSchema').SaveSlotId, toastMsg?: string) => saveWorldToSlotRef(slotId, toastMsg);
  const applyLoadedSave = (data: import('./sim/saveSchema').SaveGameData, toastMsg?: string) => applyLoadedSaveRef(data, toastMsg);
  const slotDisplayName = (slotId: import('./sim/saveSchema').SaveSlotId) => slotDisplayNameRef(slotId);
  const resetToNewWorld = (customSeed?: string, sizePreset?: WorldSizePreset, tuning?: WorldGenTuning) => resetToNewWorldRef(customSeed, sizePreset, tuning);
  const runSceneFade = (onSwap: () => void) => runSceneFadeRef(onSwap);
  const applyPlayerDamage = (amt: number, bypassInvuln = false) => applyPlayerDamageRef(amt, bypassInvuln);
  const eatItemFromSlot = (slotIdx: number) => eatItemFromSlotRef(slotIdx);

  app.stage.addChild(worldContainer);
  app.stage.addChild(lightingLayer);
  app.stage.addChild(worldGlowContainer);
  app.stage.addChild(weatherLayer);

  let hud: PrototypeHud | null = null;
  let lighting: LightingSystem | null = null;
  const camera = new PixelCamera(
    app,
    worldContainer,
    worldGlowContainer,
    lightingLayer,
    weatherLayer,
    (viewW, viewH) => {
      hud?.setActiveZoom(camera.tier, viewW, viewH);
      lighting?.resize(viewW, viewH);
    },
  );
  camera.setWorldBounds(world.cameraBounds);
  const input = new InputManager(app.canvas);
  const env = new EnvironmentSystem(lightingLayer, weatherLayer, worldEffectsLayer);
  lighting = new LightingSystem(app, lightingLayer, worldEffectsLayer);
  lighting.resize(camera.viewportWidth, camera.viewportHeight);
  lighting.attachToScene(world.shadowLayer, 'overworld');
  const frameLights: PointLightDesc[] = [];
  const frameLanternDots: Array<{ x: number; y: number; flicker?: number }> = [];
  const setZoom = (tier: ZoomTier) => {
    camera.applyTier(tier);
    hud?.setActiveZoom(tier, camera.viewportWidth, camera.viewportHeight);
  };

  const setSeason = (season: Season) => {
    const seasonChanged = season !== currentSeason;
    currentSeason = season;
    world.rebuildTextures(season);
    for (const inst of buildings.getAll()) {
      world.syncBuildingVisual(inst, buildings);
    }
    world.syncFarmVisuals(farm);
    world.syncStorageVisuals(storage);
    world.syncDroppedPackVisuals(droppedPacks);
    enemyRenderer.reattachToLayer(world.objectLayer);
    villagerRenderer.reattachToLayer(world.objectLayer);
    diplomacyRenderer.reattachToLayer(world.objectLayer);
    livestockRenderer.reattachToLayer(world.objectLayer);
    fishingRenderer.reattachToLayer(world.objectLayer);
    festivalRenderer.reattachToLayer(world.objectLayer, world.glowLayer);
    if (seasonChanged) {
      const fDef = festivals.startFestival(season, currentBlueprint.centerTx, currentBlueprint.centerTy, (tx, ty) =>
        world.findSafeSpawnPosition(tx, ty),
      );
      inventoryUi?.showToast(`${fDef.name} has begun in town! Visit Merchant ${fDef.merchantName}.`);
    }
    if (activeScene === 'overworld') {
      camera.setWorldBounds(world.cameraBounds);
      if (!world.shadowLayer.children.includes(player.shadowSprite)) {
        world.shadowLayer.addChild(player.shadowSprite);
      }
      if (!world.objectLayer.children.includes(player.sprite)) {
        world.objectLayer.addChild(player.sprite);
      }
    }
    hud?.setActiveSeason(season);
    if (season === 'winter' && env.weather === 'rain') {
      env.setWeather('snow');
      hud?.setActiveWeather('snow');
    }
  };

  const setTimePreset = (preset: TimePreset) => {
    env.setTimePreset(preset);
    hud?.setActiveTime(preset, env.daySpeed);
  };

  const setWeather = (weather: WeatherKind) => {
    env.setWeather(weather);
    hud?.setActiveWeather(weather);
  };

  // Mount PrototypeHud BEFORE InventoryUi so hudEl.innerHTML='' never clears the Quickbar/Backpack!
  let saveMenuUi!: SaveMenuUi;
  let mapUi!: MapUi;
  let villageUi!: VillageUi;
  let diplomacyUi!: DiplomacyUi;
  let livestockUi!: LivestockUi;
  let festivalUi!: FestivalUi;
  let skillTreeUi!: SkillTreeUi;
  const fishingUi = new FishingUi(hudEl);
  hud = new PrototypeHud(hudEl, {
    onSeasonChange: setSeason,
    onTimePreset: setTimePreset,
    onToggleAutoCycle: () => {
      env.autoCycle = !env.autoCycle;
      hud?.setActiveTime(env.getClosestTimePreset(), env.daySpeed);
    },
    onCycleSpeed: () => {
      const sp = env.cycleDaySpeed();
      hud?.setActiveTime('auto', sp);
    },
    onWeatherChange: setWeather,
    onZoomChange: setZoom,
    onOpenSystemMenu: () => saveMenuUi.toggle(),
    onOpenMap: () => mapUi.toggle(),
    onOpenTownBoard: () => villageUi.toggleBoard(),
    onOpenDiplomacy: () => diplomacyUi.toggle(),
    onOpenLivestock: () => livestockUi.toggle(),
    onOpenSkills: () => skillTreeUi.toggle(),
    onOpenFestival: () => festivalUi.open(),
    onStartRaidNow: () => {
      const ev = raids.startWarningImmediately(enemies, (tx, ty) => world.findSafeSpawnPosition(tx, ty));
      if (ev) {
        inventoryUi.showToast(ev.message);
        hud?.updateRaidBanner(raids.getHudSnapshot(enemies));
      }
    },
    onDebugDamage: (amt) => applyPlayerDamage(amt, true),
    onDebugGrantXp: () => {
      const lvl = playerStats.addXp(100);
      if (lvl.leveledUp) {
        player.triggerLevelUpFeedback(lvl.newLevel);
        inventoryUi.showToast(
          `Level Up! Reached Level ${lvl.newLevel} (+${lvl.levelsGained} SP â€” press T for Skill Tree)!`,
        );
      } else {
        inventoryUi.showToast('Granted +100 XP (F3 Debug).');
      }
    },
    onDebugTriggerRaid: () => {
      if (raids.phase !== 'peace') {
        inventoryUi.showToast('A raid alarm or attack is already underway!');
        return;
      }
      const ev = raids.triggerWarningNow(
        5,
        (tx, ty) => world.findSafeSpawnPosition(tx, ty),
        undefined,
        diplomacy.getHostileCities(),
      );
      inventoryUi.showToast(ev.message);
      hud?.updateRaidBanner(raids.getHudSnapshot(enemies));
    },
    onDebugEndRaid: () => {
      raids.cancelActiveRaid(enemies);
      hud?.updateRaidBanner(raids.getHudSnapshot(enemies));
      inventoryUi.showToast('Cleared active raid wave.');
    },
    onDebugSpawnCaravan: () => {
      if (diplomacy.getDiscoveredCities().length === 0) {
        inventoryUi.showToast('No cities discovered yet! Explore, assign a Town Scout [V], or click +City Scout first.');
        return;
      }
      const c = diplomacy.spawnCaravanNow();
      inventoryUi.showToast(
        c
          ? `Dispatched ${c.cityName} Trade Caravan along the highway! Check World Map [M].`
          : 'No discovered non-hostile cities with vast surplus ready to send a caravan.',
      );
    },
    onDebugSpawnCityScout: () => {
      const scout = diplomacy.spawnCityScoutNow();
      if (!scout) {
        inventoryUi.showToast('All neighboring cities are already discovered or have active scouts patrolling.');
        return;
      }
      saveWorldToSlot('autosave');
      inventoryUi.showToast(`${scout.cityName} dispatched a Military Scout along the frontier road!`);
    },
    onDebugSpawnHerd: () => {
      const spawned = livestock.spawnDebugHerd(buildings, storage, player.tx, player.ty);
      livestock.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
      saveWorldToSlot('autosave');
      inventoryUi.showToast(`Spawned debug herd (${spawned.length} adults: Chicken, Sheep, Cow, Donkey, Horse)!`);
    },
    onDebugSpawnFishing: () => {
      if (inventory.getTotalCount('wooden_fishing_rod') === 0) {
        inventory.addItem('wooden_fishing_rod', 1);
      }
      if (inventory.getTotalCount('wooden_rowboat') === 0) {
        inventory.addItem('wooden_rowboat', 1);
      }
      const boat = fishing.spawnDebugBoat(currentBlueprint.waterBodies, currentBlueprint.seedHash, player.tx, player.ty);
      saveWorldToSlot('autosave');
      inventoryUi.showToast(
        boat
          ? `Granted Fishing Rod & launched ${boat.name} in the nearest pond/lake!`
          : 'Granted Woodland Fishing Rod & Highland Rowboat!',
      );
    },
    onDebugGoCoast: () => {
      if (!currentBlueprint.ocean) {
        inventoryUi.showToast('No Ocean coastline in this world.');
        return;
      }
      if (inventory.getTotalCount('wooden_fishing_rod') === 0) inventory.addItem('wooden_fishing_rod', 1);
      if (inventory.getTotalCount('wooden_rowboat') === 0) inventory.addItem('wooden_rowboat', 1);
      const safe = world.findSafeSpawnPosition(currentBlueprint.ocean.villageCoveTx, currentBlueprint.ocean.villageCoveTy, 6);
      player.teleportTo(safe.tx, safe.ty, 'SE');
      saveWorldToSlot('autosave');
      inventoryUi.showToast('Arrived at the Ocean Cove beach! Build a Lake Dock & Merchant Ship to sail sea routes.');
    },
    onDebugWarpTerrace: () => {
      const tr = currentBlueprint.terraces[0];
      if (!tr) {
        inventoryUi.showToast('No Elevation Terraces in this world.');
        return;
      }
      const rtx = tr.rampSide === 'se' ? tr.maxTx + 2.4 : (tr.rampStart + tr.rampEnd) * 0.5;
      const rty = tr.rampSide === 'se' ? (tr.rampStart + tr.rampEnd) * 0.5 : tr.maxTy + 2.4;
      scenes.showOverworldImmediate();
      player.teleportTo(rtx, rty, tr.rampSide === 'se' ? 'NW' : 'NE');
      player.z = world.getElevationAt(player.tx, player.ty);
      camera.follow(player.screenPos.x, player.screenPos.y - 10, 1, true);
      inventoryUi.showToast(`Warped to ${tr.name} ramp base (${tr.rampSide.toUpperCase()} stairs)!`);
    },
    onDebugWarpShrine: () => {
      const sh = currentBlueprint.shrines[0];
      if (!sh) {
        inventoryUi.showToast('No Ancient Shrines in this world.');
        return;
      }
      scenes.showOverworldImmediate();
      const safe = world.findSafeSpawnPosition(sh.tx + 1.2, sh.ty + 1.6, 5);
      player.teleportTo(safe.tx, safe.ty, 'NW');
      player.z = world.getElevationAt(player.tx, player.ty);
      camera.follow(player.screenPos.x, player.screenPos.y - 10, 1, true);
      inventoryUi.showToast(`Warped beside ${sh.name}! Press [E] to discover its lost recipe.`);
    },
    onDebugWarpStronghold: () => {
      const gate = currentBlueprint.gates.find((g) => g.id === 'ironfang-stronghold-gate');
      if (!gate) {
        inventoryUi.showToast('No Ironfang Stronghold in this world.');
        return;
      }
      scenes.showOverworldImmediate();
      const safe = world.findSafeSpawnPosition(gate.tx, gate.ty + 2.8, 5);
      player.teleportTo(safe.tx, safe.ty, 'NE');
      player.z = world.getElevationAt(player.tx, player.ty);
      camera.follow(player.screenPos.x, player.screenPos.y - 10, 1, true);
      inventoryUi.showToast('Warped outside Ironfang Stronghold! Open the gate to challenge the Ironfang Warlord.');
    },
    onDebugWarpBriar: () => {
      const gate = currentBlueprint.gates.find((g) => g.id === 'briarwood-keep-gate');
      if (!gate) {
        inventoryUi.showToast('No Briarwood Marauder Keep in this world.');
        return;
      }
      scenes.showOverworldImmediate();
      const safe = world.findSafeSpawnPosition(gate.tx, gate.ty + 2.8, 5);
      player.teleportTo(safe.tx, safe.ty, 'NE');
      player.z = world.getElevationAt(player.tx, player.ty);
      camera.follow(player.screenPos.x, player.screenPos.y - 10, 1, true);
      inventoryUi.showToast('Warped outside Briarwood Marauder Keep! Open the gate to face the Briar Captain.');
    },
    onDebugWarpFrost: () => {
      const gate = currentBlueprint.gates.find((g) => g.id === 'frostpeak-bastion-gate');
      if (!gate) {
        inventoryUi.showToast('No Frostpeak Raider Bastion in this world.');
        return;
      }
      scenes.showOverworldImmediate();
      const safe = world.findSafeSpawnPosition(gate.tx, gate.ty + 2.8, 5);
      player.teleportTo(safe.tx, safe.ty, 'NE');
      player.z = world.getElevationAt(player.tx, player.ty);
      camera.follow(player.screenPos.x, player.screenPos.y - 10, 1, true);
      inventoryUi.showToast('Warped outside Frostpeak Raider Bastion! Open the gate to face the Frostpeak Champion.');
    },
    onDebugWarpCave: () => {
      if (currentBlueprint.caveEntrances.length === 0) {
        inventoryUi.showToast('No caves found in this world.');
        return;
      }
      const ent = currentBlueprint.caveEntrances[debugCaveIdx % currentBlueprint.caveEntrances.length];
      debugCaveIdx = (debugCaveIdx + 1) % currentBlueprint.caveEntrances.length;
      scenes.showOverworldImmediate();
      const safe = world.findSafeSpawnPosition(ent.exitReturnTx, ent.exitReturnTy, 5);
      player.teleportTo(safe.tx, safe.ty, 'NW');
      player.z = world.getElevationAt(player.tx, player.ty);
      camera.follow(player.screenPos.x, player.screenPos.y - 10, 1, true);
      inventoryUi.showToast(`Warped outside ${ent.name} (${ent.biome ?? ent.tier})! Press [E] to enter.`);
    },
    onDebugStartFestival: () => {
      scenes.showOverworldImmediate();
      const fDef = festivals.startFestival(currentSeason, currentBlueprint.centerTx, currentBlueprint.centerTy, (tx, ty) =>
        world.findSafeSpawnPosition(tx, ty),
      );
      const safe = world.findSafeSpawnPosition(festivals.stallTx, festivals.stallTy + 1.8, 4);
      player.teleportTo(safe.tx, safe.ty, 'NE');
      camera.follow(player.screenPos.x, player.screenPos.y - 10, 1, true);
      inventoryUi.showToast(`Started ${fDef.name}! Press [E] at the stall to trade.`);
    },
    onDebugTriggerSickness: () => {
      let res = villagers.getResidents();
      if (res.length === 0) {
        const elara = villagers.getById('villager-elara');
        if (elara) {
          villagers.rescueCaptive(elara.id);
          const safe = world.findSafeSpawnPosition(TOWN_CENTER_TX + 1.6, TOWN_CENTER_TY + 1.8, 4);
          elara.tx = safe.tx;
          elara.ty = safe.ty;
        }
        res = villagers.getResidents();
      }
      const victim = res[0];
      if (!victim) {
        inventoryUi.showToast('No resident villager available to test sickness.');
        return;
      }
      villagers.inflictAilment(victim.id, 'highland_fever', 35, true);
      inventory.addItem('herbal_poultice', 2);
      inventory.addItem('healing_salve', 1);
      saveWorldToSlot('autosave');
      inventoryUi.showToast(
        `${victim.name} caught Highland Fever (35%)! Granted 2Ã— Herbal Poultice & 1Ã— Healing Salve to test treatment.`,
      );
    },
    onDebugSpawnFamily: () => {
      // 1. Ensure a resident adult (Elara) is at camp with 100 friendship (5 Hearts)
      let candidate = villagers.getResidents().find((r) => r.lifeStage === 'adult' && !r.spouseId && !villagers.isPlayerChild(r));
      if (!candidate) {
        const elara = villagers.getById('villager-elara');
        if (elara && elara.status === 'captive') {
          villagers.rescueCaptive(elara.id);
          const safe = world.findSafeSpawnPosition(TOWN_CENTER_TX + 1.6, TOWN_CENTER_TY + 1.6, 5);
          elara.tx = safe.tx;
          elara.ty = safe.ty;
          candidate = elara;
        }
      }
      if (candidate) {
        candidate.friendship = 100;
        const safeNear = world.findSafeSpawnPosition(player.tx + 1.2, player.ty + 0.6, 4);
        candidate.tx = safeNear.tx;
        candidate.ty = safeNear.ty;
      }
      // 2. Grant Highland Promise Ring & Hearty Root Stew if missing
      if (inventory.getTotalCount('wedding_ring') === 0) inventory.addItem('wedding_ring', 1);
      if (inventory.getTotalCount('root_stew') === 0) inventory.addItem('root_stew', 1);
      // 3. Ensure at least one completed Small House exists nearby
      let house = buildings.getAll().find((b) => b.defId === 'small_house' && b.tier >= 1 && b.state !== 'building' && b.state !== 'supplying');
      if (!house) {
        let placed = null;
        outer: for (let r = 3; r <= 14; r++) {
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
              const tx = Math.round(TOWN_CENTER_TX + dx);
              const ty = Math.round(TOWN_CENTER_TY + dy);
              for (const facing of ['SE', 'SW'] as const) {
                if (world.validatePlanPlacement('small_house', tx, ty, tx, ty, buildings, farm, facing).valid) {
                  placed = buildings.placePlan('small_house', tx, ty, facing);
                  break outer;
                }
              }
            }
          }
        }
        if (!placed) {
          inventoryUi.showToast('No dry clear 4Ã—4 plot found near camp for the debug Small House.');
          return;
        }
        placed.tier = 1;
        placed.state = 'active';
        placed.hp = 260;
        placed.maxHp = 260;
        placed.workDone = placed.workRequired;
        house = placed;
        const rebake = world.syncBuildingVisual(placed, buildings);
        if (rebake && activeScene === 'overworld') setSeason(currentSeason);
        syncSettlementTier(true);
      }
      villagers.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
      saveWorldToSlot('autosave');
      inventoryUi.showToast(
        candidate
          ? `Family test ready! Small House built, ${candidate.name} at 5â™¥ & granted Promise Ring â€” press E to Talk & Propose!`
          : `Family test ready! Small House built & granted Promise Ring!`,
      );
    },
  });

  // Initialize active HUD pills
  hud.setActiveSeason('summer');
  hud.setActiveTime('auto', env.daySpeed);
  hud.setActiveWeather('clear');
  hud.setActiveZoom('closeup', camera.viewportWidth, camera.viewportHeight);
  hud.updateHealth(playerStats.hp, playerStats.maxHp, playerStats.getTotalDefensePct());
  hud.updateProgression(playerStats.level, playerStats.xp, playerStats.xpToNextLevel, playerStats.skillPoints);
  hud.updateCoins(playerStats.coins);
  playerStats.subscribe(() => {
    hud?.updateHealth(playerStats.hp, playerStats.maxHp, playerStats.getTotalDefensePct());
    hud?.updateProgression(playerStats.level, playerStats.xp, playerStats.xpToNextLevel, playerStats.skillPoints);
    hud?.updateCoins(playerStats.coins);
  });

  let buildingUi!: BuildingUi;
  let buildMenuUi!: BuildMenuUi;
  let storageUi!: StorageUi;
  let craftingUi!: CraftingUi;
  let placementDefId: BuildingDefId | null = null;
  let placementFacing: BuildingFacing = 'SE';
  let lastPlacementCheck: PlacementValidation | null = null;
  let lastSaplingCheck: SaplingValidation | null = null;
  let lastChestCheck: SaplingValidation | null = null;
  let lastFarmCheck: FarmActionValidation | null = null;
  let lastFarmMode: 'till' | 'water' | 'seed' | null = null;

  const isPlayerInTown = (): boolean => isInsideTownBoundary(player.tx, player.ty, activeScene);

  const syncUiBlocking = () => {
    input.uiBlocking =
      isTransitioning ||
      inventoryUi.isOpen ||
      buildingUi.isOpen ||
      buildMenuUi.isMenuOpen ||
      saveMenuUi.isOpen ||
      storageUi.isOpen ||
      craftingUi.isOpen ||
      mapUi.isOpen ||
      villageUi.isOpen ||
      diplomacyUi.isOpen ||
      livestockUi.isOpen ||
      festivalUi.isOpen ||
      skillTreeUi.isOpen;
    input.placementMode = placementDefId !== null && !input.uiBlocking && activeScene === 'overworld';
  };

  const exitPlacementMode = () => {
    placementDefId = null;
    lastPlacementCheck = null;
    buildMenuUi.setPlacementBanner(false);
    world.updatePlacementPreview(false, null, placementFacing, 0, 0, player.tx, player.ty, buildings);
    syncUiBlocking();
  };

  const enterPlacementMode = (defId: BuildingDefId) => {
    if (activeScene !== 'overworld') {
      inventoryUi.showToast('Step outside to place building plans on the ground!');
      return;
    }
    placementDefId = defId;
    placementFacing = 'SE';
    lastSaplingCheck = null;
    lastChestCheck = null;
    lastFarmCheck = null;
    lastFarmMode = null;
    syncUiBlocking();
    inventoryUi.showToast('Move cursor to choose a spot Â· Press R to rotate Â· Left-click to place plan.');
  };

  const inventoryUi = new InventoryUi(
    hudEl,
    inventory,
    (open) => {
      if (open) {
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (craftingUi.isOpen) craftingUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (villageUi.isOpen) villageUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    () => {
      if (activeScene !== 'overworld') {
        inventoryUi.showToast('Step outside to open Village Build Plans!');
        return;
      }
      buildMenuUi.toggleMenu();
    },
    () => ({ current: farm.waterCharges, max: WATERING_CAN_MAX_CHARGES }),
    (slotIdx) => {
      eatItemFromSlot(slotIdx);
    },
  );
  farm.subscribe(() => inventoryUi.render());
  const equipArmorFromSlot = (slotIdx: number): boolean => {
    if (!inventory.isSlotUnlocked(slotIdx)) return false;
    const stack = inventory.slots[slotIdx];
    if (!stack) return false;
    const def = getItemDef(stack.itemId);
    if (def.category !== 'armor') return false;
    const res = playerStats.equipArmor(stack.itemId);
    if (!res.ok) {
      if (res.reason) inventoryUi.showToast(res.reason);
      return false;
    }
    inventory.removeFromSlot(slotIdx, 1);
    if (res.previousArmor) {
      const left = inventory.addItem(res.previousArmor, 1);
      const chestLeft = left > 0 ? storage.addItemToTownChests(res.previousArmor, left) : 0;
      if (chestLeft > 0) pickups.spawnDrop(res.previousArmor, chestLeft, player.tx, player.ty);
    }
    saveWorldToSlot('autosave');
    inventoryUi.showToast(`Equipped ${def.name} (+${def.bonusMaxHp ?? 0} Max HP, ${def.defense ?? 0}% DEF)!`);
    return true;
  };
  const unequipPlayerArmor = (): void => {
    if (!playerStats.equippedArmor) return;
    const prevDef = getItemDef(playerStats.equippedArmor);
    const left = inventory.addItem(playerStats.equippedArmor, 1);
    if (left > 0) {
      inventoryUi.showToast('Pack is full â€” clear 1 slot before unequipping armor.');
      return;
    }
    playerStats.equipArmor(null);
    saveWorldToSlot('autosave');
    inventoryUi.showToast(`Unequipped ${prevDef.name} into your Pack.`);
  };
  inventoryUi.setArmorHandlers({
    getArmorSummary: () => ({
      armorId: playerStats.equippedArmor,
      totalDefensePct: playerStats.getTotalDefensePct(),
      maxHp: playerStats.maxHp,
      bonusAttack: playerStats.bonusAttackPower + playerStats.getSkillBonuses().bonusMeleeAttack,
    }),
    onEquipArmorFromSlot: equipArmorFromSlot,
    onUnequipArmor: unequipPlayerArmor,
  });
  playerStats.subscribe(() => {
    if (inventoryUi.isOpen) inventoryUi.render();
  });

  buildMenuUi = new BuildMenuUi(hudEl, {
    onToggleMenuOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (craftingUi.isOpen) craftingUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (villageUi.isOpen) villageUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    onSelectBlueprint: (defId) => enterPlacementMode(defId),
    onRotatePlacement: () => {
      if (!placementDefId) return;
      placementFacing = placementFacing === 'SE' ? 'SW' : 'SE';
    },
    onCancelPlacement: () => exitPlacementMode(),
  });

  buildingUi = new BuildingUi(
    hudEl,
    buildings,
    inventory,
    {
      onToggleOpen: (open) => {
        if (open) {
          if (inventoryUi.isOpen) inventoryUi.setOpen(false);
          if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
          if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
          if (storageUi.isOpen) storageUi.close();
          if (craftingUi.isOpen) craftingUi.close();
          if (mapUi.isOpen) mapUi.setOpen(false);
          if (placementDefId) exitPlacementMode();
        }
        syncUiBlocking();
      },
      onStartBuild: (buildingId) => {
        if (buildings.startBuild(buildingId)) {
          const inst = buildings.get(buildingId);
          if (inst) {
            world.syncBuildingVisual(inst, buildings);
            inventoryUi.showToast(
              `Construction started! Equip Builder's Hammer (Key 4) and strike the site (0/${inst.workRequired}).`,
            );
          }
        }
      },
      onCancelRefund: (buildingId) => {
        buildings.cancelAndRefund(buildingId, inventory);
        const inst = buildings.get(buildingId);
        if (inst) world.syncBuildingVisual(inst, buildings);
        inventoryUi.showToast('Construction cancelled â€” materials returned to your pack.');
      },
      onRemovePlan: (buildingId) => {
        if (buildings.removePlan(buildingId, inventory)) {
          world.removeBuildingPlanVisual(buildingId, buildings);
          inventoryUi.showToast('Building plan removed â€” any deposited materials returned.');
        }
      },
      onQuickRepair: (buildingId) => {
        const inst = buildings.get(buildingId);
        if (!inst) return;
        const repairMat =
          inst.defId === 'stone_wall' || inst.defId === 'stone_gate' ? 'rough_stone' : 'timber_log';
        const used = storage.consumeAvailable(repairMat, 1, inventory, isPlayerInTown());
        if (used <= 0) {
          inventoryUi.showToast(`Need 1 ${getItemDef(repairMat).name} to Quick Repair.`);
          return;
        }
        if (buildings.repairToFull(buildingId)) {
          world.syncBuildingVisual(inst, buildings);
          saveWorldToSlot('autosave');
          inventoryUi.showToast(
            `Repaired ${buildings.getCurrentTierDef(inst).name} to full HP (${buildings.getBuildingMaxHp(inst)}/${buildings.getBuildingMaxHp(inst)})!`,
          );
        }
      },
      getDemolishLockReason: (buildingId) => {
        const inst = buildings.get(buildingId);
        return inst?.defId === 'trade_cart'
          ? diplomacy.getCartDemolishBlockReason(buildingId)
          : inst?.defId === 'trade_ship' && diplomacy.isShipInUse(buildingId)
            ? 'Cannot demolish a Merchant Ship while it is queued or sailing on a Sea Route!'
            : inst?.defId === 'small_house'
              ? villagers.getHouseDemolishBlockReason(buildingId)
              : null;
      },
      onDemolishBuilding: (buildingId) => {
        const inst = buildings.get(buildingId);
        const name = inst ? buildings.getCurrentTierDef(inst).name : 'structure';
        const res = buildings.demolishBuilding(buildingId, inventory, (b) =>
          b.defId === 'trade_cart'
            ? diplomacy.getCartDemolishBlockReason(b.id)
            : b.defId === 'trade_ship' && diplomacy.isShipInUse(b.id)
              ? 'Cannot demolish a Merchant Ship while it is queued or sailing on a Sea Route!'
              : b.defId === 'small_house'
                ? villagers.getHouseDemolishBlockReason(b.id)
                : null,
        );
        if (!res.ok) {
          inventoryUi.showToast(res.reason ?? 'Cannot demolish this structure right now.');
          return false;
        }
        const rebake = world.removeBuildingPlanVisual(buildingId, buildings);
        if (rebake && activeScene === 'overworld') setSeason(currentSeason);
        syncSettlementTier(false);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(`Demolished ${name} (50% materials refunded to Pack).`);
        return true;
      },
      onDemolishDefense: (buildingId) => {
        if (buildings.demolishDefense(buildingId, inventory)) {
          const rebake = world.removeBuildingPlanVisual(buildingId, buildings);
          if (rebake && activeScene === 'overworld') setSeason(currentSeason);
          syncSettlementTier(false);
          saveWorldToSlot('autosave');
          inventoryUi.showToast('Demolished fortification (50% materials refunded to Pack).');
        }
      },
      getHouseholdInfo: (buildingId) => {
        const inst = buildings.get(buildingId);
        if (!inst) return null;
        const info = getBuildingBedInfo(inst, buildings);
        if (info.housingKind !== 'family_home' || info.beds <= 0) return null;
        const isPlayerHome = villagers.getPlayerHomeId(buildings) === inst.id;
        const residentsHere = villagers.getResidents().filter((r) => r.homeBuildingId === inst.id);
        const names = [
          ...(isPlayerHome ? ['You'] : []),
          ...residentsHere.map((r) => r.name),
        ];
        const occ = villagers.getHomeOccupantCount(inst.id);
        const hasOtherCouple = residentsHere.some((r) => r.spouseId !== null && !villagers.isPlayerSpouse(r));
        return {
          isFamilyHome: true,
          isPlayerHome,
          canClaimAsPlayerHome: !hasOtherCouple,
          bedsLabel: `${occ} / ${info.beds} Beds`,
          occupantsLabel: names.length > 0 ? `Residents: ${names.join(', ')}` : 'Vacant â€” ready for a family or to claim as your home.',
        };
      },
      onClaimPlayerHome: (buildingId) => {
        const res = villagers.claimPlayerHome(buildingId, buildings);
        if (res.ok) {
          saveWorldToSlot('autosave');
          inventoryUi.showToast(res.message ?? 'Claimed as your Family Home!');
        } else if (res.reason) {
          inventoryUi.showToast(res.reason);
        }
      },
      onToast: (msg) => inventoryUi.showToast(msg),
      isInTown: isPlayerInTown,
    },
    storage,
  );

  storageUi = new StorageUi(hudEl, storage, inventory, {
    onToggleOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (craftingUi.isOpen) craftingUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (villageUi.isOpen) villageUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    onPickupChest: (chestId) => {
      if (storage.removeOverworldChest(chestId)) {
        world.syncStorageVisuals(storage);
        inventory.addItem('storage_chest', 1);
        inventoryUi.showToast('Picked up Wooden Storage Chest.');
      }
    },
    onOpenMarket: () => diplomacyUi.open('requests'),
    onToast: (msg) => inventoryUi.showToast(msg),
  });

  craftingUi = new CraftingUi(hudEl, inventory, storage, {
    onToggleOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (villageUi.isOpen) villageUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    isInTown: isPlayerInTown,
    onCrafted: (msg) => inventoryUi.showToast(msg),
    getUnlockedRecipes: () => exploration.unlockedRecipeIds,
    onOpenInfirmaryCabinet: (buildingId) => {
      const b = buildings.get(buildingId);
      const chest = storage.ensureBuiltInChest(
        getInfirmaryChestId(buildingId),
        'Medicine Cabinet',
        b ? b.tx + 2.0 : TOWN_CENTER_TX,
        b ? b.ty + 2.0 : TOWN_CENTER_TY,
      );
      storageUi.openFor(chest.id);
    },
    onOpenInfirmaryUpgrade: (buildingId) => buildingUi.openFor(buildingId),
  });

  mapUi = new MapUi(hudEl, mapState, {
    onToggleOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (craftingUi.isOpen) craftingUi.close();
        if (villageUi.isOpen) villageUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    getSnapshot: () => {
      const cart = world.getCartographySnapshot();
      const overworldTx =
        activeScene === 'cave' && activeCave
          ? activeCave.entrance.exitReturnTx
          : activeScene === 'interior' && activeDoorway
            ? activeDoorway.returnTx
            : player.tx;
      const overworldTy =
        activeScene === 'cave' && activeCave
          ? activeCave.entrance.exitReturnTy
          : activeScene === 'interior' && activeDoorway
            ? activeDoorway.returnTy
            : player.ty;
      return {
        ...cart,
        centerTx: currentBlueprint.centerTx,
        centerTy: currentBlueprint.centerTy,
        mapWidth: currentBlueprint.width,
        terraces: currentBlueprint.terraces,
        exploration,
        festivals,
        playerTx: overworldTx,
        playerTy: overworldTy,
        playerFacing: player.facing,
        activeScene,
        locationLabel:
          activeScene === 'cave' && activeCave
            ? activeCave.entrance.name
            : activeScene === 'interior'
              ? activeInterior.def.name
              : 'Forest Camp',
        buildings,
        farm,
        storage,
        villagers,
        droppedPacks,
        raids,
        enemies,
        diplomacy,
        livestock,
        fishing,
      };
    },
    onToast: (msg) => inventoryUi.showToast(msg),
    onFastTravelWaystone: (waystoneId) => {
      if (activeScene !== 'overworld') {
        inventoryUi.showToast('Step outside before using Waystone Fast Travel.');
        return;
      }
      if (player.boating) {
        inventoryUi.showToast('Disembark your Rowboat [Q] before Fast Traveling.');
        return;
      }
      if (raids.phase === 'active') {
        inventoryUi.showToast('Cannot Fast Travel while a Raid is actively attacking Town!');
        return;
      }
      const list = exploration.getAttunedWaystones(currentBlueprint, buildings);
      const dest = list.find((w) => w.id === waystoneId);
      if (!dest) {
        inventoryUi.showToast('That Waystone is not attuned yet.');
        return;
      }
      const nearAny = list.some((w) => Math.hypot(player.tx - w.tx, player.ty - w.ty) <= 4.5);
      const villageHasWaystone = list.some((w) => w.isBuilt);
      if (!nearAny && !(isPlayerInTown() && villageHasWaystone)) {
        inventoryUi.showToast('Stand near an attuned Waystone (or in Town with a Village Waystone) to Fast Travel!');
        return;
      }
      mapUi.setOpen(false);
      runSceneFade(() => {
        const safe = world.findSafeSpawnPosition(dest.tx + 1.1, dest.ty + 1.2, 5);
        player.teleportTo(safe.tx, safe.ty, 'SE');
        player.z = world.getElevationAt(player.tx, player.ty);
        const pPos = player.screenPos;
        player.spawnFarmBurst(pPos.x, pPos.y - 20, 'harvest');
        camera.follow(pPos.x, pPos.y - 10, 1, true);
        mapState.updateExploration(player.tx, player.ty, 9.5);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(`Fast-traveled to ${dest.name}!`);
      });
    },
  });

  villageUi = new VillageUi(hudEl, villagers, buildings, inventory, {
    onToggleOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (craftingUi.isOpen) craftingUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    getSeasonWeather: () => ({ season: currentSeason, weather: env.weather }),
    onRecruitVillager: (villagerId) => {
      const bonusBeds = evaluateSettlementProgress(buildings, villagers, diplomacy).bonusBeds;
      const res = villagers.recruitVisitor(villagerId, buildings, bonusBeds);
      if (res.recruited && res.villager) {
        syncSettlementTier(true);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(`${res.villager.name} joined your village! Set their priorities on the Town Task Board.`);
      } else if (res.reason) {
        inventoryUi.showToast(res.reason);
      }
    },
    onDeclineVisitor: (villagerId) => {
      if (villagers.declineVisitor(villagerId)) {
        inventoryUi.showToast('You politely wished the traveler safe roads ahead.');
      }
    },
    onGiftSelectedItem: (villagerId) => {
      const sel = inventory.getSelectedEntry();
      if (!sel) return { ok: false, reaction: '' };
      if (sel.stack.itemId === 'wedding_ring') {
        const check = villagers.canProposeTo(villagerId, buildings);
        if (!check.ok) {
          if (check.reason) inventoryUi.showToast(check.reason);
          return { ok: false, reaction: '' };
        }
        const mRes = villagers.marryPlayerToVillager(villagerId, buildings, totalPlayTimeSec);
        if (!mRes.ok) {
          if (mRes.reason) inventoryUi.showToast(mRes.reason);
          return { ok: false, reaction: '' };
        }
        storage.consumeAvailable('wedding_ring', 1, inventory, isPlayerInTown());
        playerStats.setHearthBlessingActive(true);
        const lvl = playerStats.addXp(50);
        if (activeScene === 'overworld') {
          const pPos = player.screenPos;
          player.spawnBuildBurst(pPos.x, pPos.y - 16, true);
          player.spawnWorldNumber(pPos.x, pPos.y - 44, 'MARRIED! +50 XP', 0xf6d878);
        }
        if (lvl.leveledUp) player.triggerLevelUpFeedback(lvl.newLevel);
        syncSettlementTier(true);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(mRes.message ?? 'Wedding celebrated!');
        return {
          ok: true,
          reaction: `"Yes! A thousand times yes! I can't wait to build our life and family together in the Highlands!"`,
        };
      }
      const res = villagers.giftItem(villagerId, sel.stack.itemId);
      if (!res.ok) {
        if (res.reason) inventoryUi.showToast(res.reason);
        return { ok: false, reaction: '' };
      }
      inventory.removeFromSlot(inventory.selectedQuickbarIndex, 1);
      inventoryUi.showToast(`Gifted ${sel.def.name}! (+${res.pointsGained} Friendship Â· ${res.newHearts}â™¥)`);
      return { ok: true, reaction: res.reaction };
    },
    onSetVillagerDuty: (villagerId, duty) => {
      const v = villagers.villagers.find((rec) => rec.id === villagerId);
      if (villagers.setVillagerDuty(villagerId, duty)) {
        saveWorldToSlot('autosave');
        const label =
          duty === 'soldier'
            ? 'Soldier'
            : duty === 'guard'
              ? 'Guard'
              : duty === 'healer'
                ? 'Healer'
                : duty === 'rancher'
                  ? 'Rancher'
                  : duty === 'trader'
                    ? 'Trader'
                    : duty === 'fisher'
                      ? 'Fisher'
                      : 'Civilian';
        inventoryUi.showToast(`${v?.name ?? 'Villager'} assigned to ${label} duty!`);
      }
    },
    getAvailableEquipment: (slot) => {
      const inTown = isInsideTownBoundary(player.tx, player.ty, activeScene);
      const list: Array<{ itemId: ItemId; count: number }> = [];
      for (const def of Object.values(ITEM_DEFS)) {
        if (def.category !== slot) continue;
        const count = storage.getAvailableCount(def.id, inventory, inTown);
        if (count > 0) list.push({ itemId: def.id, count });
      }
      return list;
    },
    onEquipVillagerItem: (villagerId, slot, itemId) => {
      const v = villagers.getById(villagerId);
      if (!v) return;
      const inTown = isInsideTownBoundary(player.tx, player.ty, activeScene);
      if (itemId !== null) {
        if (storage.getAvailableCount(itemId, inventory, inTown) <= 0) {
          inventoryUi.showToast(`No ${getItemDef(itemId).name} available in Pack or Town Chests.`);
          return;
        }
        storage.consumeAvailable(itemId, 1, inventory, inTown);
      }
      const res = villagers.equipVillagerItem(villagerId, slot, itemId);
      if (!res.ok) {
        if (itemId !== null) {
          const left = inventory.addItem(itemId, 1);
          if (left > 0) storage.addItemToTownChests(itemId, left);
        }
        if (res.reason) inventoryUi.showToast(res.reason);
        return;
      }
      if (res.previousItemId) {
        const left = inventory.addItem(res.previousItemId, 1);
        const chestLeft = left > 0 ? storage.addItemToTownChests(res.previousItemId, left) : 0;
        if (chestLeft > 0) pickups.spawnDrop(res.previousItemId, chestLeft, player.tx, player.ty);
      }
      saveWorldToSlot('autosave');
      if (itemId) {
        inventoryUi.showToast(`Equipped ${getItemDef(itemId).name} on ${v.name}!`);
      } else if (res.previousItemId) {
        inventoryUi.showToast(`Unequipped ${getItemDef(res.previousItemId).name} from ${v.name}.`);
      }
    },
    getAvailableMedicines: () => {
      const inTown = isInsideTownBoundary(player.tx, player.ty, activeScene);
      const list: Array<{ itemId: ItemId; count: number }> = [];
      for (const id of MEDICINE_ITEM_IDS) {
        const count = storage.getAvailableCount(id, inventory, inTown);
        if (count > 0) list.push({ itemId: id, count });
      }
      return list;
    },
    onTreatVillager: (villagerId, itemId) => {
      const v = villagers.getById(villagerId);
      if (!v) return;
      const inTown = isInsideTownBoundary(player.tx, player.ty, activeScene);
      if (storage.getAvailableCount(itemId, inventory, inTown) <= 0) {
        inventoryUi.showToast(`No ${getItemDef(itemId).name} available in Pack or Town Chests.`);
        return;
      }
      storage.consumeAvailable(itemId, 1, inventory, inTown);
      const res = villagers.treatVillagerWithItem(villagerId, itemId);
      if (!res.ok) {
        const left = inventory.addItem(itemId, 1);
        if (left > 0) storage.addItemToTownChests(itemId, left);
      } else {
        const vPos = tileToScreen(v.tx, v.ty, 0);
        if (activeScene === 'overworld') {
          player.spawnFarmBurst(vPos.x, vPos.y - 10, 'harvest');
          player.spawnWorldNumber(vPos.x, vPos.y - 44, res.cured ? 'CURED!' : `+${res.healedHp} HP`, 0x72a44c);
        }
        saveWorldToSlot('autosave');
      }
      inventoryUi.showToast(res.message);
    },
    onMarryVillager: (villagerId, partnerId) => {
      const res = villagers.tryMarryVillagers(villagerId, partnerId, buildings);
      if (res.ok) {
        saveWorldToSlot('autosave');
        inventoryUi.showToast(res.message ?? 'Marriage celebrated!');
      } else if (res.reason) {
        inventoryUi.showToast(res.reason);
      }
    },
    onHaveChild: (villagerId) => {
      const res = villagers.tryHaveChild(villagerId, buildings);
      if (res.ok) {
        syncSettlementTier(true);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(res.message ?? 'A new child joined the village!');
      } else if (res.reason) {
        inventoryUi.showToast(res.reason);
      }
    },
    getPromiseRingCount: () => storage.getAvailableCount('wedding_ring', inventory, isPlayerInTown()),
    onProposeMarriage: (villagerId) => {
      const inTown = isPlayerInTown();
      if (storage.getAvailableCount('wedding_ring', inventory, inTown) <= 0) {
        inventoryUi.showToast('Craft a Highland Promise Ring (1 Gold + 1 Silver Ingot) at the Workbench or Forge first!');
        return;
      }
      const res = villagers.marryPlayerToVillager(villagerId, buildings, totalPlayTimeSec);
      if (!res.ok) {
        if (res.reason) inventoryUi.showToast(res.reason);
        return;
      }
      storage.consumeAvailable('wedding_ring', 1, inventory, inTown);
      playerStats.setHearthBlessingActive(true);
      const lvl = playerStats.addXp(50);
      const pPos = player.screenPos;
      if (activeScene === 'overworld') {
        player.spawnBuildBurst(pPos.x, pPos.y - 16, true);
        player.spawnWorldNumber(pPos.x, pPos.y - 44, 'MARRIED! +50 XP', 0xf6d878);
      }
      if (lvl.leveledUp) player.triggerLevelUpFeedback(lvl.newLevel);
      syncSettlementTier(true);
      saveWorldToSlot('autosave');
      inventoryUi.showToast(res.message ?? 'Wedding celebrated!');
    },
    onHavePlayerChild: (customName, gender) => {
      const res = villagers.tryHavePlayerChild(buildings, customName, gender);
      if (res.ok) {
        const pPos = player.screenPos;
        if (activeScene === 'overworld') {
          player.spawnBuildBurst(pPos.x, pPos.y - 14, true);
          player.spawnWorldNumber(pPos.x, pPos.y - 44, 'NEW CHILD!', 0xf6d878);
        }
        syncSettlementTier(true);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(res.message ?? 'A new child joined your family!');
      } else if (res.reason) {
        inventoryUi.showToast(res.reason);
      }
    },
    onToggleSpouseFollow: () => {
      const next = !villagers.playerFamily.spouseFollowing;
      const res = villagers.setSpouseFollowing(next);
      if (!res.ok) {
        if (res.reason) inventoryUi.showToast(res.reason);
        return;
      }
      const spouse = villagers.getPlayerSpouse();
      saveWorldToSlot('autosave');
      inventoryUi.showToast(
        next
          ? `${spouse?.name ?? 'Your spouse'} is now adventuring alongside you!`
          : `${spouse?.name ?? 'Your spouse'} returned to village duties & home.`,
      );
    },
    onClaimSpouseCarePackage: () => {
      const res = villagers.claimSpouseCarePackage(playerStats.hp / Math.max(1, playerStats.maxHp));
      if (!res.ok || !res.itemId || !res.count) {
        if (res.reason) inventoryUi.showToast(res.reason);
        return;
      }
      const leftover = inventory.addItem(res.itemId, res.count);
      if (leftover > 0) {
        const chestLeft = storage.addItemToTownChests(res.itemId, leftover);
        if (chestLeft > 0) pickups.spawnDrop(res.itemId, chestLeft, player.tx, player.ty);
      }
      saveWorldToSlot('autosave');
      inventoryUi.showToast(`Received ${res.count}Ã— ${getItemDef(res.itemId).name}! ${res.quote ?? ''}`);
    },
    onSetChildMentorship: (childId, focus) => {
      if (villagers.setChildMentorship(childId, focus)) {
        saveWorldToSlot('autosave');
        inventoryUi.showToast(`Updated mentorship focus to ${focus.toUpperCase()}!`);
      }
    },
    onRenameChild: (childId, newName) => {
      const res = villagers.renamePlayerChild(childId, newName);
      if (res.ok && res.newName) {
        saveWorldToSlot('autosave');
        inventoryUi.showToast(`Renamed child to ${res.newName}!`);
      }
    },
    getSettlementSnapshot: () => evaluateSettlementProgress(buildings, villagers, diplomacy),
    getLivestockSummary: () => {
      const s = livestock.getShelterSummary(buildings);
      return {
        owned: livestock.getOwnedAnimals().length,
        sheltered: s.totalSheltered,
        capacity: s.totalCapacity,
        haulBonus: livestock.getTownHaulBonus(),
      };
    },
    onOpenLivestock: () => livestockUi.open(),
    onToast: (msg) => inventoryUi.showToast(msg),
  }, raids);

  diplomacyUi = new DiplomacyUi(hudEl, diplomacy, inventory, storage, {
    onToggleOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (craftingUi.isOpen) craftingUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (villageUi.isOpen) villageUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    isInTown: isPlayerInTown,
    isRaidActive: () => raids.phase === 'active',
    isCityDiscovered: (cityId) => diplomacy.isCityDiscovered(cityId) || mapState.isPoiDiscovered(`poi-city-${cityId}`),
    onFirstContact: (cityId, source) => {
      const ev = diplomacy.discoverCity(cityId, source);
      mapState.revealPoi(`poi-city-${cityId}`, 9.0);
      if (ev) {
        saveWorldToSlot('autosave');
        inventoryUi.showToast(ev.message);
      }
    },
    onTradeExecuted: (msg) => {
      saveWorldToSlot('autosave');
      inventoryUi.showToast(msg);
    },
    onGiftSent: (msg) => {
      saveWorldToSlot('autosave');
      inventoryUi.showToast(msg);
    },
    onDeclareRivalry: (cityId) => {
      const res = diplomacy.declareRivalry(cityId);
      saveWorldToSlot('autosave');
      inventoryUi.showToast(res.message);
    },
    onCallAlliedAid: (cityId) => {
      const res = diplomacy.callAlliedAid(cityId, raids.phase === 'active', storage, inventory, isPlayerInTown());
      if (res.ok && res.mode === 'reinforcements') {
        const spec = diplomacy.getCitySpec(cityId);
        if (spec) {
          villagers.spawnAlliedReinforcements(spec.name, spec.bannerTintHex, (tx, ty) =>
            world.findSafeSpawnPosition(tx, ty),
          );
        }
      }
      if (res.ok) saveWorldToSlot('autosave');
      inventoryUi.showToast(res.message);
    },
    onAmbushCaravan: (caravanId) => {
      const ev = diplomacy.ambushCaravan(caravanId);
      if (ev) {
        if (ev.drops && ev.tx !== undefined && ev.ty !== undefined) {
          for (const d of ev.drops) pickups.spawnDrop(d.itemId, d.count, ev.tx, ev.ty);
        }
        saveWorldToSlot('autosave');
        inventoryUi.showToast(ev.message);
      }
    },
    getTradeDiscountBonus: () =>
      evaluateSettlementProgress(buildings, villagers, diplomacy).tradeDiscountBonus +
      playerStats.getSkillBonuses().tradeDiscountBonus,
    getLivestockManager: () => livestock,
    getBuildingsManager: () => buildings,
    getPlayerStats: () => playerStats,
    getTraderCount: () => villagers.getDutyCounts().traders,
    getAvailableHandPushers: () =>
      villagers
        .getResidents()
        .filter(
          (v) =>
            v.lifeStage === 'adult' &&
            v.temporaryAllyTimer === undefined &&
            (v.duty === 'trader' || v.duty === 'civilian') &&
            v.activity !== 'trade_caravan',
        ).length || 1,
    getAvailableEscortCount: () => villagers.getAvailableEscortCount(),
    getVillagerStageLabel: (villagerId) => {
      const v = villagers.getById(villagerId);
      return v ? `${v.name}: ${v.taskLabel}` : 'Preparing Cartâ€¦';
    },
    onCancelTradeOrder: (orderId) => {
      if (diplomacy.cancelPlayerTradeOrder(orderId, livestock)) {
        saveWorldToSlot('autosave');
        inventoryUi.showToast('Cancelled trade order and released cart/animals.');
      }
    },
    onBuyLivestock: (cityId, species) => {
      const disc =
        evaluateSettlementProgress(buildings, villagers, diplomacy).tradeDiscountBonus +
        playerStats.getSkillBonuses().tradeDiscountBonus;
      const res = diplomacy.buyLivestockFromCity(
        cityId,
        species,
        livestock,
        buildings,
        playerStats,
        disc,
        player.tx + 1.2,
        player.ty + 1.2,
        storage,
      );
      if (res.ok) {
        livestock.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
        saveWorldToSlot('autosave');
      }
      inventoryUi.showToast(res.message);
    },
    onSellLivestockLive: (cityId, animalId) => {
      const disc =
        evaluateSettlementProgress(buildings, villagers, diplomacy).tradeDiscountBonus +
        playerStats.getSkillBonuses().tradeDiscountBonus;
      const res = diplomacy.sellLivestockDirectToCity(
        cityId,
        animalId,
        true,
        livestock,
        storage,
        inventory,
        playerStats,
        disc,
      );
      if (res.ok) {
        player.mounted = Boolean(livestock.getMountedHorse());
        saveWorldToSlot('autosave');
      }
      inventoryUi.showToast(res.message);
    },
    getRouteDangerSummary: () => diplomacy.getRouteDangerSummary(enemies, storage),
    onDispatchVillageCaravan: (cityId, animalIds, requestedEscorts = 0) => {
      const disc =
        evaluateSettlementProgress(buildings, villagers, diplomacy).tradeDiscountBonus +
        playerStats.getSkillBonuses().tradeDiscountBonus;
      const res = diplomacy.dispatchVillageCaravan(cityId, livestock, animalIds, buildings, disc);
      if (res.ok && res.caravan) {
        let escortNote = '';
        if (requestedEscorts > 0) {
          const escorts = villagers.claimEscortsForCaravan(requestedEscorts, res.caravan.id, res.caravan.cityName);
          if (escorts.length > 0) {
            diplomacy.attachEscortsToCaravan(res.caravan.id, escorts);
            escortNote = ` (${escorts.length} escort${escorts.length === 1 ? '' : 's'} assigned)`;
          }
        }
        player.mounted = Boolean(livestock.getMountedHorse());
        saveWorldToSlot('autosave');
        inventoryUi.showToast(`${res.message}${escortNote}`);
        return;
      }
      inventoryUi.showToast(res.message);
    },
    isPlayerNearCityOrCaravan: (cityId) => {
      const spec = diplomacy.getCitySpec(cityId);
      if (spec && Math.hypot(player.tx - spec.envoyTx, player.ty - spec.envoyTy) <= 8.5) return true;
      return diplomacy.caravans.some(
        (c) => c.cityId === cityId && c.direction !== 'outgoing' && Math.hypot(player.tx - c.tx, player.ty - c.ty) <= 8.5,
      );
    },
    isOceanTile: (tx, ty) => world.sampleWaterAtTile(tx, ty).body?.kind === 'ocean',
    onToast: (msg) => inventoryUi.showToast(msg),
  });

  livestockUi = new LivestockUi(hudEl, livestock, buildings, inventory, storage, {
    onToggleOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (craftingUi.isOpen) craftingUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (villageUi.isOpen) villageUi.close();
        if (diplomacyUi.isOpen) diplomacyUi.close();
        if (skillTreeUi.isOpen) skillTreeUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    isInTown: isPlayerInTown,
    onFeedAnimal: (animalId) => {
      const a = livestock.getById(animalId);
      if (!a) return;
      const inTown = isPlayerInTown();
      const feedId = LIVESTOCK_DEFS[a.species].feeds.find((fid) => storage.getAvailableCount(fid, inventory, inTown) > 0);
      if (!feedId) {
        inventoryUi.showToast('No matching feed available in Pack or Town Chests.');
        return;
      }
      storage.consumeAvailable(feedId, 1, inventory, inTown);
      livestock.feedAnimal(animalId, 20);
      saveWorldToSlot('autosave');
      inventoryUi.showToast(`Fed ${a.name} with ${getItemDef(feedId).name}!`);
    },
    onCollectProduce: (animalId) => {
      const a = livestock.getById(animalId);
      if (!a) return;
      const got = livestock.collectProduce(animalId);
      if (!got) return;
      const left = inventory.addItem(got.itemId, got.count);
      if (left > 0) storage.addItemToTownChests(got.itemId, left);
      saveWorldToSlot('autosave');
      inventoryUi.showToast(`Collected ${got.count}Ã— ${getItemDef(got.itemId).name} from ${a.name}!`);
    },
    onSetAssignment: (animalId, assignment) => {
      const res = livestock.setAssignment(animalId, assignment, buildings);
      if (!res.ok && res.reason) {
        inventoryUi.showToast(res.reason);
      } else {
        player.mounted = Boolean(livestock.getMountedHorse());
        saveWorldToSlot('autosave');
      }
    },
    onOpenSaddlebags: (animalId) => {
      const a = livestock.getById(animalId);
      if (!a) return;
      const bagId = livestock.ensureSaddlebagChest(a, storage);
      if (!bagId) return;
      livestockUi.close();
      storageUi.openFor(bagId);
    },
    onToggleMountHorse: (animalId) => {
      if (livestock.mountedAnimalId === animalId) {
        const h = livestock.dismountHorse();
        player.mounted = false;
        if (h) inventoryUi.showToast(`Dismounted ${h.name}.`);
      } else {
        const res = livestock.mountHorse(animalId);
        if (res.ok && res.animal) {
          player.mounted = true;
          livestockUi.close();
          inventoryUi.showToast(`Mounted ${res.animal.name}! Press Q to dismount.`);
        } else if (res.reason) {
          inventoryUi.showToast(res.reason);
        }
      }
    },
    onToast: (msg) => inventoryUi.showToast(msg),
  });

  festivalUi = new FestivalUi(hudEl, festivals, inventory, storage, {
    onToggleOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (craftingUi.isOpen) craftingUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (villageUi.isOpen) villageUi.close();
        if (diplomacyUi.isOpen) diplomacyUi.close();
        if (livestockUi.isOpen) livestockUi.close();
        if (skillTreeUi.isOpen) skillTreeUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    getPlayerCoins: () => playerStats.coins,
    isInTown: isPlayerInTown,
    onBuyItem: (itemId) => {
      const res = festivals.buyItem(itemId, inventory, (amt) => playerStats.spendCoins(amt), playerStats.coins);
      inventoryUi.showToast(res.message);
      if (res.ok) saveWorldToSlot('autosave');
    },
    onCompleteBounty: (bountyId) => {
      const res = festivals.completeBounty(bountyId, inventory, storage, isPlayerInTown());
      if (res.ok && res.bounty) {
        playerStats.addCoins(res.bounty.coinReward);
        const lvl = playerStats.addXp(res.bounty.xpReward);
        if (lvl.leveledUp) player.triggerLevelUpFeedback(lvl.newLevel);
        for (const v of villagers.getResidents()) {
          v.friendship = Math.min(100, v.friendship + res.bounty.friendshipBonus);
        }
        saveWorldToSlot('autosave');
      }
      inventoryUi.showToast(res.message);
    },
    onCelebrate: () => {
      const res = festivals.celebrate(inventory);
      if (res.ok) {
        for (const v of villagers.getResidents()) {
          v.friendship = Math.min(100, v.friendship + 8);
        }
        saveWorldToSlot('autosave');
      }
      inventoryUi.showToast(res.message);
    },
  });

  skillTreeUi = new SkillTreeUi(hudEl, playerStats, {
    onToggleOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (craftingUi.isOpen) craftingUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (villageUi.isOpen) villageUi.close();
        if (diplomacyUi.isOpen) diplomacyUi.close();
        if (livestockUi.isOpen) livestockUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    onSkillUnlocked: (msg) => {
      saveWorldToSlot('autosave');
      inventoryUi.showToast(msg);
    },
    onSkillsReset: (refunded) => {
      saveWorldToSlot('autosave');
      inventoryUi.showToast(`Reset all skills â€” refunded ${refunded} Skill Points!`);
    },
  });

  let totalPlayTimeSec = 0;
  let autoSaveTimer = 0;
  const AUTO_SAVE_INTERVAL_SEC = 60;

  // Wire modular game controllers (scene transitions, save/load, combat/defeat, interactions)
  const scenes = createSceneController({
    app,
    atlas,
    world,
    storage,
    farm,
    buildings,
    player,
    camera,
    interiors,
    overworldRoot,
    interiorRoot,
    caveRoot,
    worldGlowContainer,
    weatherLayer,
    lighting,
    getHud: () => hud,
    getInventoryUi: () => inventoryUi,
    syncUiBlocking,
    saveAutosave: () => saveWorldToSlot('autosave'),
    getActiveScene: () => activeScene,
    setActiveScene: (s) => {
      activeScene = s;
    },
    getActiveDoorway: () => activeDoorway,
    setActiveDoorway: (d) => {
      activeDoorway = d;
    },
    getActiveCave: () => activeCave,
    setActiveCave: (c) => {
      activeCave = c;
    },
    getActiveInterior: () => activeInterior,
    setActiveInterior: (i) => {
      activeInterior = i;
    },
    getIsTransitioning: () => isTransitioning,
    setIsTransitioning: (t) => {
      isTransitioning = t;
    },
    onBeforeEnterSubscene: () => {
      if (livestock.getMountedHorse()) {
        livestock.dismountHorse();
        player.mounted = false;
      }
      if (fishing.getBoardedBoat()) {
        fishing.disembarkBoat();
        player.boating = false;
      }
      fishing.cancelFishing();
      if (inventoryUi.isOpen) inventoryUi.setOpen(false);
      if (buildingUi.isOpen) buildingUi.close();
      if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
      if (storageUi.isOpen) storageUi.close();
      if (craftingUi.isOpen) craftingUi.close();
      if (mapUi.isOpen) mapUi.setOpen(false);
      if (villageUi.isOpen) villageUi.close();
      if (diplomacyUi.isOpen) diplomacyUi.close();
      if (livestockUi.isOpen) livestockUi.close();
      if (festivalUi.isOpen) festivalUi.close();
      if (skillTreeUi.isOpen) skillTreeUi.close();
      if (placementDefId) exitPlacementMode();
      syncUiBlocking();
    },
  });
  const { caveScenes, enterBuilding, enterCave, exitCave } = scenes;
  runSceneFadeRef = scenes.runSceneFade;

  const saves = createSaveController({
    app,
    world,
    interiors,
    overworldRoot,
    interiorRoot,
    caveRoot,
    weatherLayer,
    env,
    player,
    camera,
    inventory,
    playerStats,
    enemies,
    enemyRenderer,
    villagers,
    villagerRenderer,
    diplomacy,
    diplomacyRenderer,
    livestock,
    livestockRenderer,
    fishing,
    fishingRenderer,
    exploration,
    festivals,
    festivalRenderer,
    raids,
    defenseCombat,
    buildings,
    farm,
    storage,
    mapState,
    pickups,
    saveStorage,
    scenes,
    hud: () => hud,
    inventoryUi,
    buildingUi,
    buildMenuUi,
    storageUi,
    craftingUi,
    mapUi,
    villageUi,
    diplomacyUi,
    livestockUi,
    festivalUi,
    skillTreeUi,
    getSaveMenuUi: () => saveMenuUi,
    registerStarterBuildings,
    exitPlacementMode,
    isPlacementActive: () => Boolean(placementDefId),
    clearPreviewCaches: () => {
      lastSaplingCheck = null;
      lastChestCheck = null;
      lastFarmCheck = null;
      lastFarmMode = null;
    },
    getCurrentSeason: () => currentSeason,
    setCurrentSeason: (s) => {
      currentSeason = s;
    },
    getCurrentBlueprint: () => currentBlueprint,
    setCurrentBlueprint: (bp) => {
      currentBlueprint = bp;
    },
    getTotalPlayTimeSec: () => totalPlayTimeSec,
    setTotalPlayTimeSec: (s) => {
      totalPlayTimeSec = s;
    },
    setAutoSaveTimer: (t) => {
      autoSaveTimer = t;
    },
    getDroppedPacks: () => droppedPacks,
    setDroppedPacks: (packs) => {
      droppedPacks = packs;
    },
    setNextDroppedPackId: (id) => {
      nextDroppedPackId = id;
    },
    getActiveScene: () => activeScene,
    setActiveScene: (s) => {
      activeScene = s;
    },
    getActiveDoorway: () => activeDoorway,
    setActiveDoorway: (d) => {
      activeDoorway = d;
    },
    getActiveCave: () => activeCave,
    setActiveCave: (c) => {
      activeCave = c;
    },
    getActiveInterior: () => activeInterior,
    setActiveInterior: (i) => {
      activeInterior = i;
    },
  });
  slotDisplayNameRef = saves.slotDisplayName;
  saveWorldToSlotRef = saves.saveWorldToSlot;
  applyLoadedSaveRef = saves.applyLoadedSave;
  resetToNewWorldRef = saves.resetToNewWorld;

  saveMenuUi = new SaveMenuUi(hudEl, {
    getSlotSummaries: () => saveStorage.listSlotSummaries(),
    getCurrentWorldSeed: () => currentBlueprint.seed,
    onToggleOpen: (open) => {
      if (open) {
        if (inventoryUi.isOpen) inventoryUi.setOpen(false);
        if (buildingUi.isOpen) buildingUi.close();
        if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
        if (storageUi.isOpen) storageUi.close();
        if (craftingUi.isOpen) craftingUi.close();
        if (mapUi.isOpen) mapUi.setOpen(false);
        if (villageUi.isOpen) villageUi.close();
        if (placementDefId) exitPlacementMode();
      }
      syncUiBlocking();
    },
    onSaveSlot: (slotId) => {
      saveWorldToSlot(slotId, `Saved world to ${slotDisplayName(slotId)}!`);
    },
    onLoadSlot: (slotId) => {
      const loaded = saveStorage.loadFromSlot(slotId);
      if (!loaded) {
        inventoryUi.showToast('Could not load that save slot.');
        return;
      }
      runSceneFade(() => {
        applyLoadedSave(loaded, `Loaded ${slotDisplayName(slotId)}!`);
      });
    },
    onDeleteSlot: (slotId) => {
      saveStorage.deleteSlot(slotId);
      inventoryUi.showToast(`Deleted ${slotDisplayName(slotId)}.`);
    },
    onExportSlot: (slotId) => {
      const data = saveStorage.loadFromSlot(slotId);
      if (!data) return;
      saveStorage.exportSaveJson(data);
      inventoryUi.showToast(`Exported ${slotDisplayName(slotId)} to JSON file.`);
    },
    onImportJsonText: (jsonText) => {
      const parsed = saveStorage.parseImportedSaveJson(jsonText);
      if (!parsed) {
        inventoryUi.showToast('Invalid save JSON file â€” could not import.');
        return;
      }
      saveMenuUi.setOpen(false);
      runSceneFade(() => {
        applyLoadedSave(parsed, 'Imported world save successfully!');
        saveWorldToSlot('autosave');
      });
    },
    onNewWorld: (customSeed, sizePreset, tuning) => {
      runSceneFade(() => resetToNewWorld(customSeed, sizePreset, tuning));
    },
  });

  const combat = createCombatController({
    world,
    player,
    camera,
    inventory,
    playerStats,
    enemies,
    villagers,
    buildings,
    pickups,
    scenes,
    hud: () => hud,
    inventoryUi,
    buildingUi,
    buildMenuUi,
    storageUi,
    craftingUi,
    saveMenuUi: () => saveMenuUi,
    mapUi,
    villageUi,
    skillTreeUi,
    isPlacementActive: () => Boolean(placementDefId),
    exitPlacementMode,
    saveAutosave: () => saveWorldToSlot('autosave'),
    getActiveScene: () => activeScene,
    getActiveDoorway: () => activeDoorway,
    getActiveCave: () => activeCave,
    getIsTransitioning: () => isTransitioning,
    onBeforeDefeatRespawn: () => {
      fishing.cancelFishing();
      if (fishing.getBoardedBoat()) {
        fishing.disembarkBoat();
        player.boating = false;
      }
    },
    getDroppedPacks: () => droppedPacks,
    setDroppedPacks: (packs) => {
      droppedPacks = packs;
    },
    nextDroppedPackId: () => nextDroppedPackId++,
  });
  eatItemFromSlotRef = combat.eatItemFromSlot;
  applyPlayerDamageRef = combat.applyPlayerDamage;
  const recoverDroppedPack = combat.recoverDroppedPack;
  player.onAttackImpact = combat.handlePlayerAttackImpact;
  player.setAimResolver((cx, cy) => camera.clientToWorld(cx, cy));

  if ((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) {
    (window as unknown as Record<string, unknown>).__farmingVillageDebug = {
      damagePlayer: (amt: number, bypassInvuln = true) => applyPlayerDamage(amt, bypassInvuln),
      getHp: () => ({ hp: playerStats.hp, maxHp: playerStats.maxHp }),
      getDroppedPackCount: () => droppedPacks.length,
      getWorldSnapshot: () => ({
        activeScene,
        activeCaveId: activeCave?.entrance.id ?? null,
        caveCount: currentBlueprint.caveEntrances.length,
        timeHours: env.timeHours,
        timeLabel: env.getFormattedTime(),
        villagers: villagers.villagers.map((v) => ({ id: v.id, tx: v.tx, ty: v.ty })),
        overworldEnemies: enemies.enemies.slice(0, 6).map((e) => ({ id: e.id, tx: e.tx, ty: e.ty })),
      }),
      triggerTestRaid: (sec = 5) => {
        const ev = raids.triggerWarningNow(
          sec,
          (tx, ty) => world.findSafeSpawnPosition(tx, ty),
          undefined,
          diplomacy.getHostileCities(),
        );
        hud?.updateRaidBanner(raids.getHudSnapshot(enemies));
        return ev;
      },
      endRaid: () => {
        raids.cancelActiveRaid(enemies);
        hud?.updateRaidBanner(raids.getHudSnapshot(enemies));
      },
      getRaidState: () => raids.getHudSnapshot(enemies),
      spawnCaravan: (cityId?: import('./sim/worldGen').CityId) => diplomacy.spawnCaravanNow(cityId),
      setCityStanding: (cityId: import('./sim/worldGen').CityId, val: number) => {
        const st = diplomacy.getCityState(cityId);
        st.standing = Math.max(-100, Math.min(100, val));
        return diplomacy.getStance(cityId);
      },
      getDiplomacyState: () => diplomacy.serialize(),
    };
  }

  const interactions = createInteractionController({
    world,
    player,
    input,
    camera,
    env,
    inventory,
    playerStats,
    buildings,
    farm,
    storage,
    villagers,
    diplomacy,
    livestock,
    fishing,
    exploration,
    festivals,
    festivalRenderer,
    festivalUi,
    pickups,
    scenes,
    inventoryUi,
    buildingUi,
    storageUi,
    craftingUi,
    mapUi,
    saveMenuUi: () => saveMenuUi,
    villageUi,
    diplomacyUi,
    livestockUi,
    eatItemFromSlot,
    equipArmorFromSlot,
    recoverDroppedPack,
    setSeason,
    saveAutosave: () => saveWorldToSlot('autosave'),
    getCurrentSeason: () => currentSeason,
    getActiveScene: () => activeScene,
    getActiveDoorway: () => activeDoorway,
    getActiveCave: () => activeCave,
    getActiveInterior: () => activeInterior,
    getIsTransitioning: () => isTransitioning,
    getDroppedPacks: () => droppedPacks,
    getLastFarmCheck: () => lastFarmCheck,
    clearLastFarmCheck: () => {
      lastFarmCheck = null;
      lastFarmMode = null;
    },
    getLastChestCheck: () => lastChestCheck,
    clearLastChestCheck: () => {
      lastChestCheck = null;
    },
    getLastSaplingCheck: () => lastSaplingCheck,
    clearLastSaplingCheck: () => {
      lastSaplingCheck = null;
    },
  });
  const handleContextInteract = interactions.handleContextInteract;
  player.onToolImpact = interactions.handleToolImpact;

  input.onAction('interact', () => {
    handleContextInteract();
  });

  input.onPress('KeyU', () => {
    if (activeScene !== 'overworld' || isTransitioning || saveMenuUi.isOpen || buildMenuUi.isMenuOpen || storageUi.isOpen || craftingUi.isOpen || mapUi.isOpen || villageUi.isOpen) return;
    if (buildingUi.isOpen) {
      buildingUi.close();
      return;
    }
    const nearBld = world.findNearbyBuilding(player.tx, player.ty, buildings);
    if (nearBld) {
      buildingUi.openFor(nearBld.id);
    }
  });

  input.onAction('use', () => {
    interactions.handleUseAction();
  });
  input.onAction('dodge', () => {
    if (activeScene === 'interior') return;
    if (fishing.session) {
      const res = fishing.onReelInputPressed();
      if (res.earlyPull && res.message) inventoryUi.showToast(res.message);
      return;
    }
    if (player.boating) return;
    player.triggerAction('dodge', input);
  });

  input.onAction('parry', () => {
    if (activeScene === 'interior') return;
    const sel = inventory.getSelectedEntry();
    if (sel?.def.toolKind === 'sword') {
      player.triggerParry(input, getSwordVisualTierForItem(sel.stack.itemId));
    } else {
      inventoryUi.showToast('Equip Sword (Key 3) to Parry incoming attacks with RMB!');
    }
  });

  input.onAction('place', () => {
    if (!placementDefId || !lastPlacementCheck) return;
    if (!lastPlacementCheck.valid) {
      inventoryUi.showToast(`Cannot place here: ${lastPlacementCheck.reason}`);
      return;
    }
    const placed = buildings.placePlan(
      placementDefId,
      lastPlacementCheck.gridTx,
      lastPlacementCheck.gridTy,
      placementFacing,
    );
    world.placeBuildingPlanVisual(placed, buildings);
    const tName = (BUILDING_DEFS[placed.defId].tiers[1] ?? BUILDING_DEFS[placed.defId].tiers[0]).name;
    exitPlacementMode();
    saveWorldToSlot('autosave');
    inventoryUi.showToast(`${tName} plan placed! Walk up and press E to supply materials.`);
  });

  input.onAction('cancel_place', () => {
    if (placementDefId) exitPlacementMode();
  });

  input.onPress('KeyR', () => {
    if (input.uiBlocking) return;
    if (placementDefId) {
      placementFacing = placementFacing === 'SE' ? 'SW' : 'SE';
      return;
    }
    if (!player.boating && activeScene === 'overworld') {
      const nearBoat = fishing.findNearbyBoat(player.tx, player.ty);
      if (nearBoat) {
        const packed = fishing.packBoat(nearBoat.id);
        if (packed) {
          const left = inventory.addItem('wooden_rowboat', 1);
          if (left > 0) pickups.spawnDrop('wooden_rowboat', left, packed.tx, packed.ty);
          saveWorldToSlot('autosave');
          inventoryUi.showToast(`Packed ${packed.name} into your pack!`);
        }
      }
    }
  });

  // Minecraft-style Quickbar selection (Keys 1-9 & Scroll Wheel) + Pack (I / Tab) + Build Menu (B) + Esc System Menu + F5/F9 Quick Save/Load
  for (let i = 0; i < QUICKBAR_SIZE; i++) {
    input.onPress(`Digit${i + 1}`, () => {
      if (
        !inventoryUi.isOpen &&
        !buildingUi.isOpen &&
        !buildMenuUi.isMenuOpen &&
        !saveMenuUi.isOpen &&
        !storageUi.isOpen &&
        !craftingUi.isOpen &&
        !mapUi.isOpen &&
        !villageUi.isOpen &&
        !diplomacyUi.isOpen &&
        !livestockUi.isOpen
      ) {
        inventory.selectQuickbar(i);
      }
    });
  }
  input.onScroll((dir) => {
    if (
      !buildingUi.isOpen &&
      !buildMenuUi.isMenuOpen &&
      !saveMenuUi.isOpen &&
      !storageUi.isOpen &&
      !craftingUi.isOpen &&
      !mapUi.isOpen &&
      !villageUi.isOpen &&
      !diplomacyUi.isOpen &&
      !livestockUi.isOpen
    ) {
      inventory.cycleQuickbar(dir);
    }
  });
  input.onPress('KeyM', () => {
    if (isTransitioning) return;
    mapUi.toggle();
  });
  input.onPress('KeyV', () => {
    if (isTransitioning) return;
    villageUi.toggleBoard();
  });
  input.onPress('KeyK', () => {
    if (isTransitioning) return;
    diplomacyUi.toggle();
  });
  input.onPress('KeyL', () => {
    if (isTransitioning) return;
    livestockUi.toggle();
  });
  input.onPress('KeyQ', () => {
    if (isTransitioning || input.uiBlocking) return;
    const boarded = fishing.getBoardedBoat();
    if (boarded) {
      const safe = world.findSafeDisembarkPosition(player.tx, player.ty);
      if (safe) {
        fishing.cancelFishing();
        fishing.disembarkBoat();
        player.boating = false;
        player.teleportTo(safe.tx, safe.ty);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(
          safe.onDock
            ? `Disembarked ${boarded.name} onto the Lake Dock!`
            : `Stepped ashore from ${boarded.name}.`,
        );
      } else {
        inventoryUi.showToast('Row closer to a shoreline or Lake Dock to disembark!');
      }
      return;
    }
    const h = livestock.dismountHorse();
    if (h) {
      player.mounted = false;
      inventoryUi.showToast(`Dismounted ${h.name}.`);
    }
  });
  input.onPress('KeyT', () => {
    if (isTransitioning) return;
    skillTreeUi.toggle();
  });
  input.onPress('KeyI', () => {
    if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
    else if (skillTreeUi.isOpen) skillTreeUi.close();
    else if (mapUi.isOpen) mapUi.setOpen(false);
    else if (diplomacyUi.isOpen) diplomacyUi.close();
    else if (livestockUi.isOpen) livestockUi.close();
    else if (festivalUi.isOpen) festivalUi.close();
    else if (villageUi.isOpen) villageUi.close();
    else if (storageUi.isOpen) storageUi.close();
    else if (craftingUi.isOpen) craftingUi.close();
    else if (buildingUi.isOpen) buildingUi.close();
    else if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
    else inventoryUi.toggle();
  });
  input.onPress('Tab', () => {
    if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
    else if (skillTreeUi.isOpen) skillTreeUi.close();
    else if (mapUi.isOpen) mapUi.setOpen(false);
    else if (diplomacyUi.isOpen) diplomacyUi.close();
    else if (livestockUi.isOpen) livestockUi.close();
    else if (festivalUi.isOpen) festivalUi.close();
    else if (villageUi.isOpen) villageUi.close();
    else if (storageUi.isOpen) storageUi.close();
    else if (craftingUi.isOpen) craftingUi.close();
    else if (buildingUi.isOpen) buildingUi.close();
    else if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
    else inventoryUi.toggle();
  });
  input.onPress('KeyB', () => {
    if (activeScene !== 'overworld' || isTransitioning || saveMenuUi.isOpen || storageUi.isOpen || craftingUi.isOpen || mapUi.isOpen || villageUi.isOpen || diplomacyUi.isOpen || livestockUi.isOpen || festivalUi.isOpen || skillTreeUi.isOpen) return;
    if (placementDefId) {
      exitPlacementMode();
      return;
    }
    buildMenuUi.toggleMenu();
  });
  input.onPress('Escape', () => {
    if (placementDefId) exitPlacementMode();
    else if (fishing.session) {
      fishing.cancelFishing();
      inventoryUi.showToast('Fishing line reeled in.');
    } else if (skillTreeUi.isOpen) skillTreeUi.close();
    else if (diplomacyUi.isOpen) diplomacyUi.close();
    else if (livestockUi.isOpen) livestockUi.close();
    else if (festivalUi.isOpen) festivalUi.close();
    else if (villageUi.isOpen) villageUi.close();
    else if (mapUi.isOpen) mapUi.setOpen(false);
    else if (storageUi.isOpen) storageUi.close();
    else if (craftingUi.isOpen) craftingUi.close();
    else if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
    else if (buildingUi.isOpen) buildingUi.close();
    else if (inventoryUi.isOpen) inventoryUi.setOpen(false);
    else if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
    else if (!isTransitioning) saveMenuUi.setOpen(true);
  });
  input.onPress('F5', () => {
    if (isTransitioning) return;
    saveWorldToSlot('autosave', 'Quick Saved (Auto-Save)!');
    if (saveMenuUi.isOpen) saveMenuUi.render();
  });
  input.onPress('F9', () => {
    if (isTransitioning) return;
    const recentSlot = saveStorage.getMostRecentSlotId();
    if (!recentSlot) {
      inventoryUi.showToast('No saved world found to quick-load.');
      return;
    }
    const loaded = saveStorage.loadFromSlot(recentSlot);
    if (!loaded) {
      inventoryUi.showToast('Could not read saved world.');
      return;
    }
    runSceneFade(() => {
      applyLoadedSave(loaded, `Quick Loaded (${slotDisplayName(recentSlot)})!`);
    });
  });
  input.onPress('F3', () => {
    const next = !world.showDebugHitboxes;
    world.showDebugHitboxes = next;
    for (const scene of interiors.values()) scene.showDebugHitboxes = next;
    for (const cs of caveScenes.values()) cs.showDebugHitboxes = next;
    hud?.setDebugVisible(next);
    inventoryUi.showToast(next ? 'Hitbox Debug Overlay: ON (F3)' : 'Hitbox Debug Overlay: OFF');
  });

  // Auto-resume the most recent saved world on page refresh (players can start fresh via Menu -> New World!)
  const startupSlot = saveStorage.getMostRecentSlotId();
  let loadedStartup = false;
  if (startupSlot) {
    const startupSave = saveStorage.loadFromSlot(startupSlot);
    if (startupSave) {
      applyLoadedSave(startupSave, `Resumed ${slotDisplayName(startupSlot)}`);
      loadedStartup = true;
    }
  }
  if (!loadedStartup && !festivals.isActive) {
    festivals.startFestival(currentSeason, currentBlueprint.centerTx, currentBlueprint.centerTy, (tx, ty) =>
      world.findSafeSpawnPosition(tx, ty),
    );
  }

  // Snap camera immediately onto player on first frame
  const startPos = player.screenPos;
  camera.follow(startPos.x, startPos.y - 10, 1, true);

  // Zoom cycle shortcuts (- / =) so keys 1â€“9 stay dedicated to the Minecraft-style Quickbar
  const zoomOrder: ZoomTier[] = ['closeup', 'standard', 'overview'];
  input.onPress('Minus', () => {
    const idx = zoomOrder.indexOf(camera.tier);
    setZoom(zoomOrder[Math.min(zoomOrder.length - 1, idx + 1)]);
  });
  input.onPress('Equal', () => {
    const idx = zoomOrder.indexOf(camera.tier);
    setZoom(zoomOrder[Math.max(0, idx - 1)]);
  });

  let elapsedSec = 0;

  app.ticker.add((ticker) => {
    const dt = Math.min(0.05, ticker.deltaMS / 1000);
    elapsedSec += dt;
    totalPlayTimeSec += dt;
    if (!isTransitioning) {
      autoSaveTimer += dt;
      if (autoSaveTimer >= AUTO_SAVE_INTERVAL_SEC) {
        autoSaveTimer = 0;
        saveWorldToSlot('autosave', 'World Auto-Saved');
      }
    }

    const skillBonuses = playerStats.getSkillBonuses();
    const boardedBoat = activeScene === 'overworld' ? fishing.getBoardedBoat() : null;
    player.boating = Boolean(boardedBoat);
    player.fishing = activeScene === 'overworld' && Boolean(fishing.session);
    const activeWorld =
      activeScene === 'cave' && activeCave
        ? activeCave
        : activeScene === 'overworld'
          ? player.boating
            ? {
                resolveMovement: (tx: number, ty: number, fromTx?: number, fromTy?: number) =>
                  world.resolveBoatMovement(tx, ty, fromTx, fromTy),
                getElevationAt: (tx: number, ty: number) => world.getElevationAt(tx, ty),
              }
            : world
          : activeInterior;
    const onPavedRoad = !player.boating && activeScene === 'overworld' && isPointOnPavedRoad(player.tx, player.ty, buildings);
    const mountedHorse = !player.boating && activeScene === 'overworld' ? livestock.getMountedHorse() : null;
    player.mounted = Boolean(mountedHorse);
    const mountMult = player.boating
      ? currentSeason === 'winter'
        ? 0.65
        : 1.45
      : mountedHorse
        ? onPavedRoad
          ? 1.75
          : 1.55
        : onPavedRoad
          ? 1.3
          : 1.0;
    hud?.updateMountedStatus(boardedBoat ? boardedBoat.name : mountedHorse ? mountedHorse.name : null, Boolean(boardedBoat));
    const prevPlayerTx = player.tx;
    const prevPlayerTy = player.ty;
    playerStats.update(dt);
    player.update(dt, input, activeWorld, mountMult * skillBonuses.moveSpeedMult);
    const playerMoved = Math.hypot(player.tx - prevPlayerTx, player.ty - prevPlayerTy) > 0.01;
    if (boardedBoat) {
      fishing.syncBoardedBoat(player.tx, player.ty, player.facing);
    }
    if (activeScene === 'overworld') {
      const fishEv = fishing.update(dt, {
        holdingReel: input.mouseDown || input.isDown('Space'),
        season: currentSeason,
        isRaining: env.weather === 'rain',
        playerTx: player.tx,
        playerTy: player.ty,
        playerMoved,
      });
      if (fishEv.event === 'bite') {
        const bPos = tileToScreen(fishEv.bobberTx, fishEv.bobberTy, 0);
        player.spawnFarmBurst(bPos.x, bPos.y, 'water');
      } else if (fishEv.event === 'caught') {
        const bPos = tileToScreen(fishEv.bobberTx, fishEv.bobberTy, 0);
        player.spawnFarmBurst(bPos.x, bPos.y - 6, 'water');
        const fishName = FISH_SPECIES[fishEv.fishId].name;
        const left = inventory.addItem(fishEv.fishId, 1);
        if (left > 0) pickups.spawnDrop(fishEv.fishId, left, player.tx, player.ty);
        let extraMsg = '';
        if (fishEv.bonusCoins > 0) {
          playerStats.addCoins(fishEv.bonusCoins);
          extraMsg += ` + ${fishEv.bonusCoins}c`;
        }
        if (fishEv.bonusTreasure) {
          const tLeft = inventory.addItem(fishEv.bonusTreasure, 1);
          if (tLeft > 0) pickups.spawnDrop(fishEv.bonusTreasure, tLeft, player.tx, player.ty);
          extraMsg += ` + ${getItemDef(fishEv.bonusTreasure).name}`;
        }
        const lvl = playerStats.addXp(fishEv.xpReward);
        player.spawnWorldNumber(bPos.x, bPos.y - 26, `+${fishEv.xpReward} XP`, 0xb0d676);
        if (lvl.leveledUp) player.triggerLevelUpFeedback(lvl.newLevel);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(`Caught ${fishName}! (+${fishEv.xpReward} XP${extraMsg})`);
      } else if (fishEv.event === 'missed' || fishEv.event === 'escaped') {
        inventoryUi.showToast(fishEv.message);
      }
      fishingUi.update(fishing.session);
    } else {
      if (fishing.session) fishing.cancelFishing();
      fishingUi.update(null);
    }
    inventoryUi.update(dt);

    const pPos = player.screenPos;
    camera.follow(pPos.x, pPos.y - 10, dt);

    env.update(
      dt,
      camera.viewportWidth,
      camera.viewportHeight,
      camera.x,
      camera.y,
      world.campfireWorldPos.x,
      world.campfireWorldPos.y,
    );

    // CRITICAL: Keep overworld simulation (crops, NPCs & enemies) running LIVE even while inside a cave or interior!
    const combatPaused =
      isTransitioning ||
      saveMenuUi.isOpen ||
      mapUi.isOpen ||
      villageUi.isOpen ||
      storageUi.isOpen ||
      diplomacyUi.isOpen ||
      livestockUi.isOpen ||
      festivalUi.isOpen ||
      skillTreeUi.isOpen;
    if (!combatPaused) {
      settlementSyncTimer -= dt;
      if (settlementSyncTimer <= 0) {
        settlementSyncTimer = 1.0;
        syncSettlementTier(true);
      }
      const settlementSnap = evaluateSettlementProgress(buildings, villagers, diplomacy);
      const granaryCount = getActiveGranaryCount(buildings);
      const cropGrowthMult = 1 + Math.min(2, granaryCount) * 0.45;
      if (
        farm.update(dt, currentSeason, env.weather, cropGrowthMult, (tx, ty) =>
          exploration.getBeehivePollinationMult(tx, ty, buildings),
        ) &&
        activeScene === 'overworld'
      ) {
        world.syncFarmVisuals(farm);
      }
      exploration.updateBeehives(
        dt,
        currentSeason,
        buildings,
        (tx, ty, r) => farm.getAllPlots().filter((p) => p.cropId && Math.hypot(p.tileTx - tx, p.tileTy - ty) <= r).length,
        (tx, ty, r) => world.countOrchardTreesNear(tx, ty, r),
      );
      const festEv = festivals.update(dt);
      if (festEv.endedName) {
        inventoryUi.showToast(`${festEv.endedName} has concluded — see you next season!`);
      }
      const festDef = festivals.getActiveDef();
      hud?.updateFestivalStatus(festDef && festivals.isActive ? festDef.name : null, festivals.timeRemainingSec);

      const ovPlayerTx =
        activeScene === 'cave' && activeCave
          ? activeCave.entrance.exitReturnTx
          : activeScene === 'interior' && activeDoorway
            ? activeDoorway.returnTx
            : player.tx;
      const ovPlayerTy =
        activeScene === 'cave' && activeCave
          ? activeCave.entrance.exitReturnTy
          : activeScene === 'interior' && activeDoorway
            ? activeDoorway.returnTy
            : player.ty;

      const raidEvents = raids.update(
        dt,
        buildings,
        villagers,
        enemies,
        playerStats.level,
        (tx, ty) => world.findSafeSpawnPosition(tx, ty),
        diplomacy.getHostileCities(),
      );
      for (const rEv of raidEvents) {
        if (rEv.type === 'raid_victory') {
          if (rEv.xpReward) {
            const lvl = playerStats.addXp(rEv.xpReward);
            if (lvl.leveledUp) player.triggerLevelUpFeedback(lvl.newLevel);
          }
          villagers.awardRaidDefenseVictory();
          if (raids.faction !== 'wildlife') {
            diplomacy.onBanditRaidRepelled();
          }
          saveWorldToSlot('autosave');
        } else if (rEv.type === 'raid_ended') {
          saveWorldToSlot('autosave');
        }
        inventoryUi.showToast(rEv.message);
      }

      const diploEvents = diplomacy.update(
        dt,
        storage,
        settlementSnap.caravanIntervalMult,
        livestock,
        inventory,
        buildings,
        playerStats,
        enemies,
        (tx, ty) => world.findSafeSpawnPosition(tx, ty),
        {
          findLandRoute: (sx, sy, gx, gy) =>
            world.findNpcPath(sx, sy, gx, gy, {
              allowPlayerGates: true,
              preferRoads: true,
              smoothMaxStep: 6,
              maxNodes: 12000,
            }),
          isBlocked: (tx, ty) => !world.isNpcTilePassable(tx, ty, true),
          getVersion: () => world.getNavGridVersion(),
        },
        {
          playerTx: player.tx,
          playerTy: player.ty,
          residentPositions: villagers
            .getResidents()
            .filter((r) => !r.inCaveId && r.activity !== 'trade_caravan' && r.activity !== 'trade_escort')
            .map((r) => ({ tx: r.tx, ty: r.ty })),
        },
      );
      for (const dEv of diploEvents) {
        if (dEv.type === 'city_discovered') {
          mapState.revealPoi(`poi-city-${dEv.cityId}`, 9.0);
          saveWorldToSlot('autosave');
        }
        // Do not leak undiscovered city names in background inter-city trade toasts
        if (dEv.type === 'inter_city_trade' && !diplomacy.isCityDiscovered(dEv.cityId)) {
          continue;
        }
        inventoryUi.showToast(dEv.message);
      }

      const livestockEvents = livestock.update(
        dt,
        buildings,
        ovPlayerTx,
        ovPlayerTy,
        (tx, ty, fromTx, fromTy) => world.resolveMovement(tx, ty, fromTx, fromTy, true),
        (tx, ty) => isPointOnPavedRoad(tx, ty, buildings),
        (villagerId) => {
          const v = villagers.getById(villagerId);
          return v ? { tx: v.tx, ty: v.ty } : null;
        },
        (sx, sy, gx, gy) => world.findNpcPath(sx, sy, gx, gy, { allowPlayerGates: true, maxNodes: 1600 }),
      );
      for (const lEv of livestockEvents) {
        if (lEv.type === 'born' || lEv.type === 'matured') {
          inventoryUi.showToast(lEv.message);
        }
      }

      const raidContext: RaidCombatContext | undefined =
        raids.phase === 'active'
          ? {
              buildings: buildings
                .getAll()
                .filter(
                  (b) =>
                    !isWalkableRoad(b.defId) &&
                    !(b.defId === 'trade_cart' && diplomacy.isCartPhysicallyAway(b.id)) &&
                    !(b.defId === 'trade_ship' && diplomacy.isShipPhysicallyAway(b.id)) &&
                    (b.tier >= 1 || b.defId === 'camp_tent') &&
                    b.state !== 'building' &&
                    b.state !== 'supplying' &&
                    buildings.getBuildingHp(b) > 0,
                )
                .map((b) => {
                  const def = BUILDING_DEFS[b.defId];
                  const tier = buildings.getCurrentTierDef(b);
                  const fp = getOrientedFootprint(b.defId, tier, b.facing);
                  const cx = def.placeableOnGrid ? b.tx + fp.w / 2 : b.tx;
                  const cy = def.placeableOnGrid ? b.ty + fp.h / 2 : b.ty;
                  return {
                    id: b.id,
                    tx: cx,
                    ty: cy,
                    radius: Math.max(fp.w, fp.h) * 0.5,
                    isDefense: isDefenseBuilding(b.defId),
                  };
                }),
              villagers: villagers.villagers
                .filter(
                  (v) =>
                    v.status === 'resident' &&
                    !v.inCaveId &&
                    v.lifeStage !== 'baby' &&
                    v.lifeStage !== 'child' &&
                    v.activity !== 'trade_caravan' &&
                    v.activity !== 'trade_escort',
                )
                .map((v) => ({ id: v.id, tx: v.tx, ty: v.ty })),
              chests: storage
                .getOverworldChests()
                .filter((c) => !isBanditLootChestId(c.id) && isInsideTownBoundary(c.tx, c.ty, 'overworld'))
                .map((c) => ({ id: c.id, tx: c.tx, ty: c.ty })),
              townCenterTx: TOWN_CENTER_TX,
              townCenterTy: TOWN_CENTER_TY,
            }
          : undefined;

      const combatDt = player.isInHitstop() ? 0 : dt;
      const ovStrikes = enemies.update(
        combatDt,
        ovPlayerTx,
        ovPlayerTy,
        activeScene === 'overworld' && !playerStats.isDead,
        (tx, ty, fromTx, fromTy) => world.resolveMovement(tx, ty, fromTx, fromTy),
        (tx, ty) => world.findSafeSpawnPosition(tx, ty),
        true,
        raidContext,
        storage,
        (ev) => {
          if (ev.kind === 'bandit_camp') {
            const msg = `Highway bandits stashed stolen caravan cargo in ${ev.chestLabel ?? 'a bandit camp chest'}!`;
            inventoryUi.showToast(msg);
          } else if (ev.kind === 'rival_city' && ev.rivalCityId) {
            const msg = diplomacy.depositRivalPrivateerLoot(ev.rivalCityId, ev.items);
            inventoryUi.showToast(msg);
          }
        },
        (sx, sy, gx, gy) => world.findNpcPath(sx, sy, gx, gy, { allowPlayerGates: false, maxNodes: 1800 }),
      );
      for (const strike of ovStrikes) {
        if (strike.targetKind === 'villager' && strike.targetId) {
          const vRes = villagers.applyDamageToVillager(strike.targetId, strike.damage);
          if (vRes.villager && activeScene === 'overworld') {
            const vPos = tileToScreen(vRes.villager.tx, vRes.villager.ty, 0);
            player.spawnWorldNumber(vPos.x, vPos.y - 34, `-${vRes.applied}`, 0xc24a44);
          }
          if (vRes.killed && vRes.villager) {
            for (const eqId of vRes.droppedEquipment) {
              pickups.spawnDrop(eqId, 1, vRes.villager.tx, vRes.villager.ty);
            }
            const rSnap = raids.getHudSnapshot(enemies);
            raids.recordFallenVillager({
              id: vRes.villager.id,
              name: vRes.villager.name,
              trait: VILLAGER_TRAITS[vRes.villager.trait].name,
              waveNumber: rSnap.waveNumber,
              factionLabel: rSnap.factionLabel,
            });
            inventoryUi.showToast(`${vRes.villager.name} fell defending the village!`);
          }
          continue;
        }
        if (strike.targetKind === 'building' && strike.targetId) {
          const inst = buildings.get(strike.targetId);
          if (inst) {
            const bRes = buildings.applyBuildingDamage(
              inst.id,
              strike.damage,
              (b) =>
                (b.defId === 'trade_cart' && diplomacy.isCartPhysicallyAway(b.id)) ||
                (b.defId === 'trade_ship' && diplomacy.isShipPhysicallyAway(b.id)),
            );
            if (bRes.applied > 0) {
              world.syncBuildingVisual(inst, buildings);
              if (activeScene === 'overworld') {
                world.shakeBuilding(inst.id);
                const def = BUILDING_DEFS[inst.defId];
                const fp = getOrientedFootprint(inst.defId, buildings.getCurrentTierDef(inst), inst.facing);
                const bPos = tileToScreen(def.placeableOnGrid ? inst.tx + fp.w / 2 : inst.tx, def.placeableOnGrid ? inst.ty + fp.h / 2 : inst.ty, 0);
                player.spawnWorldNumber(bPos.x, bPos.y - 28, `-${bRes.applied}`, 0xeab444);
              }
              if (bRes.breached) {
                inventoryUi.showToast(
                  `${buildings.getCurrentTierDef(inst).name} was breached by raiders! Repair it with your Hammer.`,
                );
              }
            }
          }
          continue;
        }
        if (strike.targetKind === 'chest' && strike.targetId) {
          const stolen = storage.stealRandomItemFromChest(strike.targetId, 3);
          if (stolen) {
            strike.enemy.stolenLoot = [...(strike.enemy.stolenLoot ?? []), stolen];
            inventoryUi.showToast(
              `Raiders looted ${stolen.count}Ã— ${getItemDef(stolen.itemId).name} from Town Storage â€” defeat them to recover it!`,
            );
          }
          continue;
        }
        if (activeScene === 'overworld') {
          if (player.isParrying()) {
            player.triggerHitstop(0.065);
            camera.addShake(2.8, 0.16);
            if (strike.isProjectile) {
              player.triggerParrySuccessFeedback();
              inventoryUi.showToast('DEFLECTED ARROW with your Parry!');
            } else {
              enemies.applyParryStagger(strike.enemy, player.tx, player.ty);
              player.triggerParrySuccessFeedback();
              inventoryUi.showToast('PARRIED! Strike now for a 1.75× Counter-Crit!');
            }
          } else if (player.isDodgeInvulnerable()) {
            player.spawnWorldNumber(pPos.x, pPos.y - 44, 'DODGE!', 0x92c8c8);
          } else {
            applyPlayerDamage(strike.damage);
          }
        }
      }

      const villagerEvents = villagers.update(
        dt,
        buildings,
        farm,
        storage,
        enemies,
        (tx, ty, fromTx, fromTy) => {
          const moved = world.resolveMovement(tx, ty, fromTx, fromTy, true);
          return { x: moved.tx, y: moved.ty };
        },
        (tx, ty) => world.findSafeSpawnPosition(tx, ty),
        { phase: raids.phase, rallyTx: raids.spawnTx, rallyTy: raids.spawnTy },
        {
          bonusBeds: settlementSnap.bonusBeds,
          workSpeedMult: settlementSnap.workSpeedMult * skillBonuses.villagerWorkSpeedMult,
          granaryBonusProduce: granaryCount > 0 ? 1 : 0,
          season: currentSeason,
          weather: env.weather,
          raidsDefended: raids.raidsDefended,
          isOnRoad: (tx, ty) => isPointOnPavedRoad(tx, ty, buildings),
          playerTx: player.tx,
          playerTy: player.ty,
          playerOnOverworld: activeScene === 'overworld',
          findPath: (sx, sy, gx, gy, opts) => world.findNpcPath(sx, sy, gx, gy, opts),
          hasLineOfSight: (x0, y0, x1, y1, allowGates) => world.hasClearNpcLineOfSight(x0, y0, x1, y1, allowGates),
          getNavVersion: () => world.getNavGridVersion(),
          pickUnexploredScoutTarget: (fromTx, fromTy) =>
            mapState.findNearestUnexploredTarget(fromTx, fromTy, (tx, ty) => world.isNpcTilePassable(tx, ty, true)),
          onScoutReveal: (sx, sy, radius, scoutName) => {
            const newlyFound = mapState.revealArea(sx, sy, radius);
            for (const poi of newlyFound) {
              if (poi.category === 'city') {
                const cid = poi.id.replace('poi-city-', '') as import('./sim/worldGen').CityId;
                const ev = diplomacy.discoverCity(cid, 'town_scout', scoutName);
                if (ev) {
                  saveWorldToSlot('autosave');
                  inventoryUi.showToast(ev.message);
                }
              } else {
                inventoryUi.showToast(`${scoutName} discovered: ${poi.name}!`);
              }
            }
            return newlyFound.length;
          },
          findNearestFishingSpot: (fromTx, fromTy) => {
            let bestDock: { tx: number; ty: number; waterKind: 'pond' | 'lake' | 'ocean'; onDock: boolean; dockTier: number; dockBuildingId?: string } | null = null;
            let bestDockDist = Infinity;
            for (const b of buildings.getAll()) {
              if (b.defId !== 'lake_dock' || b.tier < 1 || b.state !== 'active') continue;
              const tier = buildings.getCurrentTierDef(b);
              const { w, h } = getOrientedFootprint(b.defId, tier, b.facing);
              const dtx = b.tx + w * 0.5;
              const dty = b.ty + h * 0.5;
              const d = Math.hypot(dtx - fromTx, dty - fromTy);
              if (d < bestDockDist) {
                bestDockDist = d;
                const ws = world.sampleWaterAtTile(dtx, dty);
                bestDock = {
                  tx: dtx,
                  ty: dty,
                  waterKind: ws.body?.kind ?? 'pond',
                  onDock: true,
                  dockTier: b.tier,
                  dockBuildingId: b.id,
                };
              }
            }
            if (bestDock) return bestDock;
            let bestBody = null;
            let bestBodyDist = 45;
            for (const wb of currentBlueprint.waterBodies) {
              const d = Math.hypot(wb.centerTx - fromTx, wb.centerTy - fromTy);
              if (d < bestBodyDist) {
                bestBodyDist = d;
                bestBody = wb;
              }
            }
            if (!bestBody) return null;
            const ang = Math.atan2(fromTy - bestBody.centerTy, fromTx - bestBody.centerTx);
            const stx = bestBody.centerTx + Math.cos(ang) * (bestBody.boundRadius * 0.85);
            const sty = bestBody.centerTy + Math.sin(ang) * (bestBody.boundRadius * 0.85);
            const safe = world.findSafeSpawnPosition(stx, sty, 6.0);
            return { tx: safe.tx, ty: safe.ty, waterKind: bestBody.kind, onDock: false, dockTier: 0 };
          },
        },
        livestock,
        diplomacy,
      );
      const sickList = villagers.getSickOrWoundedResidents();
      const criticalSickCount = sickList.filter((r) => r.ailment && r.ailment.progress >= 65).length;
      hud?.updateVillageHealthAlert(sickList.length, criticalSickCount);
      const blessingActive = villagers.isHearthBlessingActive();
      playerStats.setHearthBlessingActive(blessingActive);
      const curSpouse = villagers.getPlayerSpouse();
      hud?.updateFamilyStatus(
        curSpouse?.name ?? null,
        villagers.playerFamily.spouseFollowing,
        villagers.playerFamily.hearthBlessingTimerSec,
      );
      if (blessingActive && !playerStats.isDead && playerStats.hp < playerStats.maxHp) {
        playerStats.heal(HEARTH_BLESSING_HP_REGEN_PER_SEC * dt);
      }
      if (activeScene === 'overworld' && playerStats.hp < playerStats.maxHp && !playerStats.isDead) {
        const nearT2Inf = getActiveInfirmaryBuildings(buildings).some(
          (b) => b.tier >= 2 && Math.hypot(b.tx + 2.0 - player.tx, b.ty + 2.0 - player.ty) <= 5.0,
        );
        if (nearT2Inf) {
          playerStats.heal(2.5 * dt);
        }
      }
      hud?.updateRaidBanner(raids.getHudSnapshot(enemies));
      for (const ev of villagerEvents) {
        const evPos = tileToScreen(ev.tx, ev.ty, 0);
        if (ev.type === 'visitor_arrived' && ev.message) {
          inventoryUi.showToast(ev.message);
        } else if (ev.type === 'villager_sick' && ev.message) {
          if (activeScene === 'overworld') player.spawnWorldNumber(evPos.x, evPos.y - 44, 'SICK!', 0xeab444);
          saveWorldToSlot('autosave');
          inventoryUi.showToast(ev.message);
        } else if (ev.type === 'villager_cured' && ev.message) {
          if (activeScene === 'overworld') {
            player.spawnFarmBurst(evPos.x, evPos.y - 10, 'harvest');
            player.spawnWorldNumber(evPos.x, evPos.y - 44, 'CURED!', 0x72a44c);
          }
          saveWorldToSlot('autosave');
          inventoryUi.showToast(ev.message);
        } else if (ev.type === 'healer_brewed' && ev.message) {
          inventoryUi.showToast(ev.message);
        } else if (ev.type === 'villager_died_sickness' && ev.message) {
          if (ev.drops) {
            for (const d of ev.drops) pickups.spawnDrop(d.itemId, d.count, ev.tx, ev.ty);
          }
          raids.recordFallenVillager({
            id: ev.villagerId,
            name: ev.villagerName,
            trait: 'Resident',
            waveNumber: raids.waveNumber,
            factionLabel: ev.ailmentName ?? 'Sickness',
          });
          syncSettlementTier(true);
          saveWorldToSlot('autosave');
          inventoryUi.showToast(ev.message);
        } else if (
          (ev.type === 'villagers_married' ||
            ev.type === 'player_married' ||
            ev.type === 'child_born' ||
            ev.type === 'player_child_born' ||
            ev.type === 'villager_aged_up') &&
          ev.message
        ) {
          syncSettlementTier(true);
          saveWorldToSlot('autosave');
          inventoryUi.showToast(ev.message);
        } else if (ev.type === 'hauled_material') {
          if (activeScene === 'overworld') player.spawnBuildBurst(evPos.x, evPos.y - 8, false);
          if (ev.message) inventoryUi.showToast(ev.message);
        } else if (ev.type === 'hammer_hit' || ev.type === 'build_complete' || ev.type === 'building_repaired') {
          if (ev.buildingId) {
            if (activeScene === 'overworld') world.shakeBuilding(ev.buildingId);
            const inst = buildings.get(ev.buildingId);
            if (inst) {
              const rebake = world.syncBuildingVisual(inst, buildings);
              if (rebake && activeScene === 'overworld') setSeason(currentSeason);
              if (ev.type === 'build_complete') {
                villagers.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
              }
              if (ev.type === 'build_complete' && inst.defId === 'small_house') {
                villagers.notifyHousingBuilt();
              }
              if (ev.type === 'build_complete') {
                syncSettlementTier(true);
              }
            }
          }
          if (activeScene === 'overworld') {
            player.spawnBuildBurst(evPos.x, evPos.y - 12, ev.type === 'build_complete' || ev.type === 'building_repaired');
          }
          if ((ev.type === 'build_complete' || ev.type === 'building_repaired') && ev.message) {
            saveWorldToSlot('autosave');
            inventoryUi.showToast(ev.message);
          }
        } else if (ev.type === 'farm_watered') {
          if (activeScene === 'overworld') {
            world.syncFarmVisuals(farm);
            player.spawnFarmBurst(evPos.x, evPos.y - 2, 'water');
          }
        } else if (ev.type === 'farm_harvested') {
          if (activeScene === 'overworld') {
            world.syncFarmVisuals(farm);
            player.spawnFarmBurst(evPos.x, evPos.y - 6, 'harvest');
          }
          if (ev.drops) {
            for (const d of ev.drops) pickups.spawnDrop(d.itemId, d.count, ev.tx, ev.ty);
          }
          if (ev.message) inventoryUi.showToast(ev.message);
        } else if (ev.type === 'gathered_resource') {
          if (ev.drops) {
            for (const d of ev.drops) pickups.spawnDrop(d.itemId, d.count, ev.tx, ev.ty);
          }
          if (ev.message) inventoryUi.showToast(ev.message);
        } else if (ev.type === 'guard_hit' || ev.type === 'guard_kill') {
          if (activeScene === 'overworld' && ev.damage) {
            player.spawnWorldNumber(evPos.x, evPos.y - 34, `-${ev.damage}`, 0x92c8c8);
          }
          if (ev.drops) {
            for (const d of ev.drops) pickups.spawnDrop(d.itemId, d.count, ev.tx, ev.ty);
          }
          if (ev.type === 'guard_kill' && ev.message) {
            inventoryUi.showToast(ev.message);
          }
        }
      }

      const defEvents = defenseCombat.update(
        dt,
        buildings,
        villagers,
        enemies,
        (tx, ty) => world.resolveMovement(tx, ty),
        skillBonuses.towerDamageMult,
      );
      for (const bid of defenseCombat.lastBallistaFiredIds) {
        world.triggerBallistaRecoil(bid);
      }
      for (const ev of defEvents) {
        const evPos = tileToScreen(ev.tx, ev.ty, 0);
        if (ev.trapBreached) {
          const trapInst = buildings.get(ev.buildingId);
          if (trapInst) {
            world.syncBuildingVisual(trapInst, buildings);
          }
        }
        if (activeScene === 'overworld' && ev.damage > 0) {
          player.spawnWorldNumber(
            evPos.x,
            evPos.y - (ev.type === 'trap_hit' ? 22 : 34),
            `-${ev.damage}`,
            ev.type === 'trap_hit' ? 0xeab444 : 0x92c8c8,
          );
        }
        if (ev.type === 'defense_kill') {
          if (activeScene === 'overworld') {
            player.spawnBuildBurst(evPos.x, evPos.y - 8, false);
          }
          for (const d of ev.drops) pickups.spawnDrop(d.itemId, d.count, ev.tx, ev.ty);
          const leveledUp = ev.xpReward > 0 ? playerStats.addXp(ev.xpReward) : false;
          if (leveledUp) {
            inventoryUi.showToast(`Level Up! You are now Level ${playerStats.level}!`);
          }
        }
      }
    }

    if (activeScene === 'overworld') {
      world.streamTerrainForViewport(camera.x, camera.y, camera.viewportWidth, camera.viewportHeight, 2);
      const newlyDiscovered = mapState.updateExploration(player.tx, player.ty);
      for (const poi of newlyDiscovered) {
        if (poi.category === 'city') {
          const cid = poi.id.replace('poi-city-', '') as import('./sim/worldGen').CityId;
          const ev = diplomacy.discoverCity(cid, 'player');
          if (ev) {
            saveWorldToSlot('autosave');
            inventoryUi.showToast(ev.message);
            continue;
          }
        }
        inventoryUi.showToast(`Discovered: ${poi.name}! (Press M to view on World Map)`);
      }

      player.z = world.getElevationAt(player.tx, player.ty);
      enemyRenderer.sync(
        enemies.enemies,
        elapsedSec,
        world.showDebugHitboxes,
        enemies.projectiles,
        defenseCombat.projectiles,
        (tx, ty) => world.getElevationAt(tx, ty),
      );
      villagerRenderer.sync(villagers.villagers, elapsedSec, world.showDebugHitboxes);
      diplomacyRenderer.sync(currentBlueprint.neighborCities, diplomacy, elapsedSec, world.showDebugHitboxes);
      world.syncTradeCartUsage(diplomacy, buildings);
      livestockRenderer.sync(livestock.animals, livestock.mountedAnimalId, elapsedSec, world.showDebugHitboxes);
      festivalRenderer.sync(
        festivals,
        elapsedSec,
        env.emissiveStrength,
        world.showDebugHitboxes,
        (tx, ty) => world.getElevationAt(tx, ty),
      );
      fishingRenderer.sync(
        fishing,
        player.tx,
        player.ty,
        playerMoved,
        currentSeason,
        elapsedSec,
        world.showDebugHitboxes,
        pPos.x,
        pPos.y,
      );

      pickups.update(dt, player.tx, player.ty, inventory, (label) => inventoryUi.showToast(label));
      player.updateShadowLight(env.shadowState);
      world.updateOcclusion(pPos.x, pPos.y, player.sprite.zIndex, dt);
      world.update(
        dt,
        env.emissiveStrength,
        elapsedSec,
        env.shadowState,
        pPos.x,
        pPos.y,
        camera.x,
        camera.y,
        camera.viewportWidth,
        camera.viewportHeight,
      );
      world.drawPlayerDebugHitbox(pPos.x, pPos.y);

      const blocked =
        isTransitioning ||
        inventoryUi.isOpen ||
        buildingUi.isOpen ||
        buildMenuUi.isMenuOpen ||
        saveMenuUi.isOpen ||
        storageUi.isOpen ||
        craftingUi.isOpen ||
        mapUi.isOpen ||
        festivalUi.isOpen ||
        villageUi.isOpen;
      if (placementDefId && !blocked) {
        const worldMouse = input.hasMouse
          ? camera.clientToWorld(input.mouseClientX, input.mouseClientY)
          : { x: pPos.x + 48, y: pPos.y + 24 };
        lastPlacementCheck = world.updatePlacementPreview(
          true,
          placementDefId,
          placementFacing,
          worldMouse.x,
          worldMouse.y,
          player.tx,
          player.ty,
          buildings,
          farm,
        );
        const tLabel = (BUILDING_DEFS[placementDefId].tiers[1] ?? BUILDING_DEFS[placementDefId].tiers[0]).name;
        buildMenuUi.setPlacementBanner(
          true,
          tLabel,
          placementFacing,
          Boolean(lastPlacementCheck?.valid),
          lastPlacementCheck?.reason ?? '',
          isDefenseBuilding(placementDefId),
        );
        inventoryUi.setInteractPrompt(null);
      } else {
        if (lastPlacementCheck) {
          lastPlacementCheck = null;
          world.updatePlacementPreview(false, null, placementFacing, 0, 0, player.tx, player.ty, buildings);
        }
        const selEntry = !blocked ? inventory.getSelectedEntry() : null;
        const desiredFarmMode: 'till' | 'water' | 'seed' | null =
          selEntry?.def.toolKind === 'hoe'
            ? 'till'
            : selEntry?.def.toolKind === 'watering_can'
              ? 'water'
              : selEntry && isCropSeedItem(selEntry.stack.itemId)
                ? 'seed'
                : null;

        if (selEntry?.stack.itemId === 'storage_chest') {
          lastSaplingCheck = null;
          lastFarmCheck = null;
          lastFarmMode = null;
          const facingVec =
            player.facing === 'SE'
              ? { dx: 1.15, dy: 0 }
              : player.facing === 'SW'
                ? { dx: 0, dy: 1.15 }
                : player.facing === 'NE'
                  ? { dx: 0, dy: -1.15 }
                  : { dx: -1.15, dy: 0 };
          const fallbackPos = tileToScreen(player.tx + facingVec.dx, player.ty + facingVec.dy, 0);
          const worldTarget = input.hasMouse
            ? camera.clientToWorld(input.mouseClientX, input.mouseClientY)
            : fallbackPos;
          lastChestCheck = world.updateChestPreview(
            true,
            worldTarget.x,
            worldTarget.y,
            player.tx,
            player.ty,
            buildings,
            farm,
          );
        } else if (selEntry?.stack.itemId === 'tree_sapling' || selEntry?.stack.itemId === 'apple_sapling' || selEntry?.stack.itemId === 'pear_sapling') {
          lastChestCheck = null;
          lastFarmCheck = null;
          lastFarmMode = null;
          const facingVec =
            player.facing === 'SE'
              ? { dx: 1.25, dy: 0 }
              : player.facing === 'SW'
                ? { dx: 0, dy: 1.25 }
                : player.facing === 'NE'
                  ? { dx: 0, dy: -1.25 }
                  : { dx: -1.25, dy: 0 };
          const fallbackPos = tileToScreen(player.tx + facingVec.dx, player.ty + facingVec.dy, 0);
          const worldTarget = input.hasMouse
            ? camera.clientToWorld(input.mouseClientX, input.mouseClientY)
            : fallbackPos;
          lastSaplingCheck = world.updateSaplingPreview(
            true,
            worldTarget.x,
            worldTarget.y,
            player.tx,
            player.ty,
            buildings,
          );
        } else if (desiredFarmMode) {
          lastSaplingCheck = null;
          lastChestCheck = null;
          lastFarmMode = desiredFarmMode;
          const facingVec =
            player.facing === 'SE'
              ? { dx: 1.05, dy: 0 }
              : player.facing === 'SW'
                ? { dx: 0, dy: 1.05 }
                : player.facing === 'NE'
                  ? { dx: 0, dy: -1.05 }
                  : { dx: -1.05, dy: 0 };
          const fallbackPos = tileToScreen(player.tx + facingVec.dx, player.ty + facingVec.dy, 0);
          const worldTarget = input.hasMouse
            ? camera.clientToWorld(input.mouseClientX, input.mouseClientY)
            : fallbackPos;
          lastFarmCheck = world.updateFarmPreview(
            true,
            desiredFarmMode,
            worldTarget.x,
            worldTarget.y,
            player.tx,
            player.ty,
            buildings,
            farm,
          );
        } else if (lastSaplingCheck || lastChestCheck || lastFarmCheck || lastFarmMode) {
          lastSaplingCheck = null;
          lastChestCheck = null;
          lastFarmCheck = null;
          lastFarmMode = null;
          world.updateSaplingPreview(false, 0, 0, player.tx, player.ty, buildings);
        }
        const nearPack = !blocked ? world.findNearbyDroppedPack(player.tx, player.ty, droppedPacks) : null;
        const nearCaravan = !blocked && !nearPack ? diplomacy.findNearbyCaravan(player.tx, player.ty) : null;
        const nearEnvoy = !blocked && !nearPack && !nearCaravan ? diplomacy.findNearbyEnvoy(player.tx, player.ty) : null;
        const nearVillager =
          !blocked && !nearPack && !nearCaravan && !nearEnvoy ? villagers.findNearbyVillager(player.tx, player.ty) : null;
        const nearAnimal =
          !blocked && !nearPack && !nearCaravan && !nearEnvoy && !nearVillager
            ? livestock.findNearbyAnimal(player.tx, player.ty)
            : null;
        const nearBanditGate =
          !blocked && !nearPack && !nearVillager ? world.findNearbyBanditGate(player.tx, player.ty) : null;
        const nearPlayerGate =
          !blocked && !nearPack && !nearVillager && !nearBanditGate
            ? world.findNearbyPlayerGate(player.tx, player.ty, buildings)
            : null;
        const nearTaskBoard =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearPlayerGate
            ? world.findNearbyTaskBoard(player.tx, player.ty)
            : false;
        const nearCave =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearPlayerGate && !nearTaskBoard
            ? world.findNearbyCaveEntrance(player.tx, player.ty)
            : null;
        const nearDoor =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearPlayerGate && !nearTaskBoard && !nearCave
            ? world.findNearbyDoorway(player.tx, player.ty)
            : null;
        const nearBld =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearPlayerGate && !nearTaskBoard
            ? world.findNearbyBuilding(player.tx, player.ty, buildings)
            : null;
        const nearInst = nearBld ? buildings.get(nearBld.id) : undefined;
        const nearChest =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearPlayerGate && !nearTaskBoard && !nearDoor && !nearInst
            ? world.findNearbyStorageChest(player.tx, player.ty, storage)
            : null;
        const nearCampfire =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearPlayerGate && !nearTaskBoard && !nearDoor && !nearInst && !nearChest
            ? world.findNearbyCampfire(player.tx, player.ty)
            : false;
        const nearHarvest =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearPlayerGate && !nearTaskBoard && !nearDoor && !nearInst && !nearChest && !nearCampfire
            ? world.findHarvestableCropNearby(player.tx, player.ty, farm)
            : null;
        const canRefillPond =
          !blocked &&
          !nearPack &&
          !nearVillager &&
          !nearBanditGate &&
          !nearPlayerGate &&
          !nearTaskBoard &&
          !nearDoor &&
          !nearInst &&
          !nearChest &&
          !nearCampfire &&
          !nearHarvest &&
          selEntry?.def.toolKind === 'watering_can' &&
          farm.waterCharges < WATERING_CAN_MAX_CHARGES &&
          world.isNearPondShore(player.tx, player.ty);
        const nearForage =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearPlayerGate && !nearTaskBoard && !nearDoor && !nearInst && !nearChest && !nearCampfire && !nearHarvest && !canRefillPond
            ? world.findForageableNearby(player.tx, player.ty)
            : null;

        const nearBoat =
          !blocked && !player.boating ? fishing.findNearbyBoat(player.tx, player.ty) : null;
        const nearFestival = !blocked ? festivalRenderer.getInteractTarget(festivals, player.tx, player.ty) : null;
        if (nearBoat && !nearPack && !nearCaravan && !nearEnvoy && !nearVillager && !nearAnimal) {
          inventoryUi.setInteractPrompt(
            `Board ${nearBoat.name}`,
            () => handleContextInteract(),
            {
              key: 'R',
              label: 'Pack Rowboat',
              onClick: () => {
                const packed = fishing.packBoat(nearBoat.id);
                if (packed) {
                  const left = inventory.addItem('wooden_rowboat', 1);
                  if (left > 0) pickups.spawnDrop('wooden_rowboat', left, packed.tx, packed.ty);
                  saveWorldToSlot('autosave');
                  inventoryUi.showToast(`Packed ${packed.name} into your pack!`);
                }
              },
            },
          );
        } else if (nearPack) {
          const totalItems = nearPack.items.reduce((sum, s) => sum + s.count, 0);
          inventoryUi.setInteractPrompt(
            `Recover Dropped Pack (${totalItems} item${totalItems === 1 ? '' : 's'})`,
            () => recoverDroppedPack(nearPack),
          );
        } else if (nearFestival) {
          inventoryUi.setInteractPrompt(nearFestival.label, () => festivalUi.open());
        } else if (nearCaravan) {
          inventoryUi.setInteractPrompt(
            `Trade with ${nearCaravan.cityName} Caravan`,
            () => diplomacyUi.openForCity(nearCaravan.cityId, nearCaravan.id),
          );
        } else if (nearEnvoy) {
          inventoryUi.setInteractPrompt(
            `Speak with ${nearEnvoy.envoyName} (${nearEnvoy.name})`,
            () => diplomacyUi.openForCity(nearEnvoy.id),
          );
        } else if (nearVillager) {
          if (nearVillager.status === 'captive') {
            inventoryUi.setInteractPrompt(`Rescue Captive ${nearVillager.name}!`, () => handleContextInteract());
          } else if (nearVillager.status === 'visiting') {
            inventoryUi.setInteractPrompt(`Greet Traveler ${nearVillager.name}`, () => villageUi.openTalk(nearVillager.id));
          } else {
            inventoryUi.setInteractPrompt(`Talk to ${nearVillager.name}`, () => villageUi.openTalk(nearVillager.id));
          }
        } else if (nearAnimal) {
          const def = LIVESTOCK_DEFS[nearAnimal.species];
          if (nearAnimal.isWild) {
            const canTame = Boolean(selEntry && isFeedItemForSpecies(selEntry.stack.itemId, nearAnimal.species));
            inventoryUi.setInteractPrompt(
              canTame ? `Tame ${def.label} with ${selEntry!.def.name}` : `Wild ${def.label} (Hold Feed/Crop to Tame)`,
              () => handleContextInteract(),
            );
          } else if (nearAnimal.produceReady && def.produceItem) {
            inventoryUi.setInteractPrompt(`Collect ${getItemDef(def.produceItem).name} from ${nearAnimal.name}`, () =>
              handleContextInteract(),
            );
          } else if (nearAnimal.species === 'donkey') {
            inventoryUi.setInteractPrompt(`Open ${nearAnimal.name}'s Saddlebags`, () => handleContextInteract());
          } else if (def.canRide && nearAnimal.lifeStage === 'adult') {
            inventoryUi.setInteractPrompt(`Mount ${nearAnimal.name}`, () => handleContextInteract());
          } else {
            inventoryUi.setInteractPrompt(`Tend ${nearAnimal.name} (${def.label})`, () => livestockUi.open());
          }
        } else if (nearBanditGate) {
          const isOpen = world.isGateOpen(nearBanditGate.id);
          inventoryUi.setInteractPrompt(
            isOpen ? `Close ${nearBanditGate.label}` : `Open ${nearBanditGate.label}`,
            () => handleContextInteract(),
          );
        } else if (nearPlayerGate) {
          const gName = buildings.getCurrentTierDef(nearPlayerGate).name;
          inventoryUi.setInteractPrompt(
            nearPlayerGate.gateOpen ? `Bar Shut ${gName}` : `Open ${gName}`,
            () => handleContextInteract(),
            { key: 'U', label: 'Gate Info / Repair', onClick: () => buildingUi.openFor(nearPlayerGate.id) },
          );
        } else if (
          currentBlueprint.shrines.find((s) => Math.hypot(player.tx - s.tx, player.ty - s.ty) <= 2.6)
        ) {
          const sh = currentBlueprint.shrines.find((s) => Math.hypot(player.tx - s.tx, player.ty - s.ty) <= 2.6)!;
          inventoryUi.setInteractPrompt(
            exploration.isShrineDiscovered(sh.id) ? `${sh.name} (Discovered)` : `Discover ${sh.name}`,
            () => handleContextInteract(),
          );
        } else if (
          currentBlueprint.wildWaystones.find((w) => Math.hypot(player.tx - w.tx, player.ty - w.ty) <= 2.5)
        ) {
          const ws = currentBlueprint.wildWaystones.find((w) => Math.hypot(player.tx - w.tx, player.ty - w.ty) <= 2.5)!;
          inventoryUi.setInteractPrompt(
            exploration.isWaystoneAttuned(ws.id) ? `Fast Travel — ${ws.name}` : `Attune ${ws.name}`,
            () => handleContextInteract(),
          );
        } else if (nearInst?.defId === 'beehive' && nearInst.state === 'active' && exploration.getBeehiveState(nearInst.id).honeyCount > 0) {
          const hc = exploration.getBeehiveState(nearInst.id).honeyCount;
          inventoryUi.setInteractPrompt(`Harvest ${hc}× Wild Highland Honey`, () => handleContextInteract());
        } else if (nearInst?.defId === 'waystone' && nearInst.state === 'active') {
          inventoryUi.setInteractPrompt('Fast Travel — Village Waystone', () => handleContextInteract());
        } else if (nearTaskBoard) {
          inventoryUi.setInteractPrompt('Open Town Task Board & Roster', () => villageUi.openBoard());
        } else if (nearCave) {
          inventoryUi.setInteractPrompt(`Enter ${nearCave.name}`, () => enterCave(nearCave));
        } else if (nearDoor && nearInst) {
          const nextTier = buildings.getNextTierDef(nearInst);
          inventoryUi.setInteractPrompt(
            nearDoor.label,
            () => enterBuilding(nearDoor),
            nextTier
              ? { key: 'U', label: `Upgrade → ${nextTier.name}`, onClick: () => buildingUi.openFor(nearInst.id) }
              : { key: 'U', label: nearInst.state === 'damaged' ? 'Repair Building' : 'Building Info', onClick: () => buildingUi.openFor(nearInst.id) },
          );
        } else if (nearInst) {
          if (nearInst.state === 'building') {
            inventoryUi.setInteractPrompt(
              `Inspect Build Site (${nearInst.workDone}/${nearInst.workRequired} Hammer Hits)`,
              () => buildingUi.openFor(nearInst.id),
            );
          } else if (nearInst.state === 'damaged') {
            const hp = buildings.getBuildingHp(nearInst);
            const maxHp = buildings.getBuildingMaxHp(nearInst);
            inventoryUi.setInteractPrompt(
              `Repair ${buildings.getCurrentTierDef(nearInst).name} (${hp}/${maxHp} HP)`,
              () => buildingUi.openFor(nearInst.id),
            );
          } else if (nearInst.state === 'supplying') {
            const nextTier = buildings.getNextTierDef(nearInst);
            inventoryUi.setInteractPrompt(
              `Supply ${nextTier?.name ?? 'Building'} Plan`,
              () => buildingUi.openFor(nearInst.id),
            );
          } else if (nearInst.defId === 'workbench' && nearInst.state === 'active' && nearInst.tier >= 1) {
            inventoryUi.setInteractPrompt("Use Craftsman's Workbench", () => craftingUi.openStation('workbench'));
          } else if (nearInst.defId === 'blacksmith_forge' && nearInst.state === 'active' && nearInst.tier >= 1) {
            inventoryUi.setInteractPrompt('Use Blacksmith Forge', () => craftingUi.openStation('forge'));
          } else if (nearInst.defId === 'infirmary' && nearInst.state === 'active' && nearInst.tier >= 1) {
            inventoryUi.setInteractPrompt('Use Village Infirmary / Apothecary', () =>
              craftingUi.openStation('infirmary', nearInst.id),
            );
          } else if (nearInst.defId === 'granary' && nearInst.state === 'active' && nearInst.tier >= 1) {
            inventoryUi.setInteractPrompt('Open Granary Storage Vault', () => {
              const chest = storage.ensureBuiltInChest(
                getGranaryChestId(nearInst.id),
                'Village Granary Vault',
                nearInst.tx + 1.5,
                nearInst.ty + 1.5,
              );
              storageUi.openFor(chest.id);
            });
          } else if (nearInst.defId === 'lake_dock' && nearInst.state === 'active' && nearInst.tier >= 2) {
            inventoryUi.setInteractPrompt('Open Harbor Pier Tackle Crate', () => {
              const chest = storage.ensureBuiltInChest(
                getDockChestId(nearInst.id),
                'Harbor Pier Tackle Crate',
                nearInst.tx + 1.5,
                nearInst.ty + 1.0,
              );
              storageUi.openFor(chest.id);
            });
          } else if (isLivestockShelter(nearInst.defId) && nearInst.state === 'active' && nearInst.tier >= 1) {
            inventoryUi.setInteractPrompt('Manage Barn & Livestock [L]', () => livestockUi.open());
          } else if (nearInst.defId === 'trade_cart' && nearInst.tier >= 1 && nearInst.state === 'active') {
            const label = diplomacy.isCartPhysicallyAway(nearInst.id)
              ? 'Inspect Trade Cart (Away on Route)'
              : diplomacy.isCartInUse(nearInst.id)
                ? 'Inspect Trade Cart (Staged)'
                : 'Inspect Trade Cart';
            inventoryUi.setInteractPrompt(label, () => buildingUi.openFor(nearInst.id));
          } else if (nearInst.defId === 'trade_ship' && nearInst.tier >= 1 && nearInst.state === 'active') {
            const label = diplomacy.isShipPhysicallyAway(nearInst.id)
              ? 'Inspect Merchant Ship (Sailing Sea Route)'
              : diplomacy.isShipInUse(nearInst.id)
                ? 'Inspect Merchant Ship (Loading)'
                : 'Inspect Merchant Ship';
            inventoryUi.setInteractPrompt(label, () => buildingUi.openFor(nearInst.id));
          } else {
            const nextTier = buildings.getNextTierDef(nearInst);
            inventoryUi.setInteractPrompt(
              nextTier ? `Upgrade → ${nextTier.name}` : 'Building Info',
              () => buildingUi.openFor(nearInst.id),
            );
          }
        } else if (nearChest) {
          inventoryUi.setInteractPrompt(`Open ${nearChest.label}`, () => storageUi.openFor(nearChest.id));
        } else if (nearCampfire) {
          inventoryUi.setInteractPrompt('Campfire Cooking & Smelting', () => craftingUi.openStation('campfire'));
        } else if (nearHarvest) {
          inventoryUi.setInteractPrompt(`Harvest ${world.getCropDisplayName(nearHarvest)}`, () => handleContextInteract());
        } else if (canRefillPond) {
          inventoryUi.setInteractPrompt('Refill Watering Can', () => handleContextInteract());
        } else if (nearForage) {
          inventoryUi.setInteractPrompt(
            nearForage.def.kind === 'berryBush' ? 'Forage Wild Berries' : 'Forage Mushrooms',
            () => handleContextInteract(),
          );
        } else {
          inventoryUi.setInteractPrompt(null);
        }
      }
    } else if (activeScene === 'cave' && activeCave) {
      const combatDt = player.isInHitstop() ? 0 : dt;
      const caveStrikes = activeCave.update(
        combatDt,
        elapsedSec,
        player.tx,
        player.ty,
        !playerStats.isDead,
        inventory,
        (label) => inventoryUi.showToast(label),
        combatPaused,
        villagers.villagers,
      );
      for (const strike of caveStrikes) {
        if (player.isParrying()) {
          activeCave.enemies.applyParryStagger(strike.enemy, player.tx, player.ty);
          player.triggerParrySuccessFeedback();
          player.triggerHitstop(0.065);
          camera.addShake(2.8, 0.16);
          inventoryUi.showToast('PARRIED! Strike now for a 1.75× Counter-Crit!');
        } else if (player.isDodgeInvulnerable()) {
          player.spawnWorldNumber(pPos.x, pPos.y - 44, 'DODGE!', 0x92c8c8);
        } else {
          applyPlayerDamage(strike.damage);
        }
      }
      const blockedCave =
        isTransitioning || inventoryUi.isOpen || storageUi.isOpen || saveMenuUi.isOpen || mapUi.isOpen || villageUi.isOpen;
      if (!blockedCave && activeCave.isNearExitArch(player.tx, player.ty)) {
        inventoryUi.setInteractPrompt(`Exit ${activeCave.entrance.name}`, () => exitCave());
      } else if (!blockedCave) {
        const nearSeam = activeCave.findNearbyPermanentSeam(player.tx, player.ty);
        if (nearSeam) {
          inventoryUi.setInteractPrompt(
            nearSeam.claimed
              ? `Permanent ${nearSeam.seam.label} Seam (Claimed â€” Villagers Mining)`
              : `Claim Permanent ${nearSeam.seam.label} Seam for Village Mining`,
            () => handleContextInteract(),
          );
        } else {
          const cc = activeCave.findNearbyChest(player.tx, player.ty);
          inventoryUi.setInteractPrompt(cc ? `Open ${cc.label}` : null, cc ? () => storageUi.openFor(cc.id) : undefined);
        }
      } else {
        inventoryUi.setInteractPrompt(null);
      }
    } else {
      activeInterior.update(env.emissiveStrength, elapsedSec, pPos.x, pPos.y);
      const homeBuildingId = activeDoorway?.buildingId;
      const indoorResidents = homeBuildingId
        ? villagers
            .getResidents()
            .filter(
              (r) =>
                r.homeBuildingId === homeBuildingId &&
                !r.inCaveId &&
                r.activity !== 'trade_caravan' &&
                r.activity !== 'trade_escort' &&
                !(villagers.isPlayerSpouse(r) && villagers.playerFamily.spouseFollowing),
            )
            .map((r) => ({
              id: r.id,
              name: r.name,
              gender: r.gender,
              lifeStage: r.lifeStage,
              tintHex: r.tintHex,
              isPlayerSpouse: villagers.isPlayerSpouse(r),
              isPlayerChild: villagers.isPlayerChild(r),
            }))
        : [];
      activeInterior.syncResidents(indoorResidents, player.tx, player.ty, elapsedSec);

      // Explicit Interact (E) required to exit as well as enter (no accidental walk-out!)
      const blockedInt =
        isTransitioning || inventoryUi.isOpen || storageUi.isOpen || saveMenuUi.isOpen || villageUi.isOpen;
      const nearRes = !blockedInt ? activeInterior.findNearbyResident(player.tx, player.ty) : null;
      const nearProp = !blockedInt && !nearRes ? activeInterior.findNearbyInteractable(player.tx, player.ty) : null;
      if (nearRes) {
        inventoryUi.setInteractPrompt(
          nearRes.isPlayerSpouse ? `Talk to ${nearRes.name} (â™¥ Spouse)` : `Talk to ${nearRes.name}`,
          () => villageUi.openTalk(nearRes.id),
        );
      } else {
        inventoryUi.setInteractPrompt(nearProp ? nearProp.label : null, nearProp ? handleContextInteract : undefined);
      }
    }

    // Unified HD-2D GPU Model-Based Shadow & 2D Deferred Lightmap pass
    if (lighting) {
      frameLights.length = 0;
      frameLanternDots.length = 0;
      const camL = camera.x - camera.viewportWidth * 0.5;
      const camR = camera.x + camera.viewportWidth * 0.5;
      const camT = camera.y - camera.viewportHeight * 0.5;
      const camB = camera.y + camera.viewportHeight * 0.5;

      if (activeScene === 'overworld') {
        world.collectPointLights(frameLights, camL, camR, camT, camB, env.emissiveStrength, elapsedSec);
        festivalRenderer.collectPointLights(frameLights, festivals, env.emissiveStrength, elapsedSec);
        villagerRenderer.collectNightLanterns(
          frameLights,
          frameLanternDots,
          villagers.villagers,
          camL,
          camR,
          camT,
          camB,
          env.emissiveStrength,
          elapsedSec,
        );
        if (env.emissiveStrength > 0.25 && !playerStats.isDead) {
          const pAlpha = Math.min(1, (env.emissiveStrength - 0.25) / 0.5);
          const pFlick = 0.94 + Math.sin(elapsedSec * 6.5) * 0.06;
          frameLights.push({
            x: pPos.x,
            y: pPos.y - 18,
            radius: 108,
            color: 0xffc670,
            intensity: pAlpha * 0.72 * pFlick,
          });
        }
        lighting.renderFrame({
          dt,
          elapsedSec,
          sceneMode: 'overworld',
          season: currentSeason,
          sunState: env.sunState,
          emissiveStrength: env.emissiveStrength,
          camX: camera.x,
          camY: camera.y,
          viewW: camera.viewportWidth,
          viewH: camera.viewportHeight,
          casterContainers: [world.objectLayer, pickups.layer],
          lights: frameLights,
          villagerLanterns: frameLanternDots,
        });
      } else if (activeScene === 'cave' && activeCave) {
        activeCave.collectPointLights(frameLights, elapsedSec, env.sunState.daylightFactor);
        if (!playerStats.isDead) {
          const pFlick = 0.94 + Math.sin(elapsedSec * 7.2) * 0.06;
          frameLights.push({
            x: pPos.x,
            y: pPos.y - 18,
            radius: 128,
            color: 0xffc878,
            intensity: 0.78 * pFlick,
          });
        }
        lighting.renderFrame({
          dt,
          elapsedSec,
          sceneMode: 'cave',
          season: currentSeason,
          sunState: env.sunState,
          emissiveStrength: 1,
          camX: camera.x,
          camY: camera.y,
          viewW: camera.viewportWidth,
          viewH: camera.viewportHeight,
          casterContainers: [activeCave.objectLayer, activeCave.pickups.layer],
          lights: frameLights,
          villagerLanterns: frameLanternDots,
          ambientOverride: activeCave.getBiomeAmbient(),
        });
      } else {
        activeInterior.collectPointLights(
          frameLights,
          env.emissiveStrength,
          elapsedSec,
          env.sunState.ambientHex,
          env.sunState.daylightFactor,
        );
        lighting.renderFrame({
          dt,
          elapsedSec,
          sceneMode: 'interior',
          season: currentSeason,
          sunState: env.sunState,
          emissiveStrength: env.emissiveStrength,
          camX: camera.x,
          camY: camera.y,
          viewW: camera.viewportWidth,
          viewH: camera.viewportHeight,
          casterContainers: [activeInterior.objectLayer],
          lights: frameLights,
          villagerLanterns: frameLanternDots,
          ambientOverride: activeInterior.getInteriorAmbient(env.emissiveStrength),
        });
      }
    }

    if (activeScene === 'overworld') {
      const curBiome = sampleBiomeAt(
        currentBlueprint.seedHash,
        currentBlueprint.centerTx,
        currentBlueprint.centerTy,
        currentBlueprint.width,
        player.tx,
        player.ty,
      );
      hud?.setBiomeLabel(BIOME_DEFS[curBiome].name);
    }
    hud?.updateStatus(
      env.getFormattedTime(),
      player.tx,
      player.ty,
      player.z,
      player.facing,
      player.stateLabel,
      env.isNightPhase(),
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to initialize FarmingVillage:', err);
});
