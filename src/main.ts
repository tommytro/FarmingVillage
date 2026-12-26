import './style.css';
import { Application, Container, TextureSource } from 'pixi.js';
import { loadAllSpriteImages } from './art/spriteLoader';
import { PixelCamera, type ZoomTier } from './engine/camera';
import { InputManager } from './engine/input';
import { tileToScreen } from './engine/iso';
import type { Season } from './engine/palette';
import { SaveStorage } from './engine/saveStorage';
import { BUILDING_DEFS, BuildingManager, type BuildingDefId, type BuildingFacing } from './sim/buildings';
import { ENEMY_DEFS, EnemyManager } from './sim/enemies';
import { FarmManager, isCropSeedItem, WATERING_CAN_MAX_CHARGES } from './sim/farming';
import { PlayerInventory, QUICKBAR_SIZE } from './sim/inventory';
import { getItemDef } from './sim/items';
import {
  extractDroppableResourcesOnDefeat,
  PlayerStats,
  type DroppedPackRecord,
} from './sim/playerStats';
import { SAVE_SCHEMA_VERSION, type CaveSaveState, type SaveGameData, type SaveSlotId } from './sim/saveSchema';
import { isInsideTownBoundary, StorageManager } from './sim/storage';
import { VillagerManager } from './sim/villagers';
import { generateCaveBlueprint, type CaveEntranceSpec } from './sim/caveGen';
import {
  createRandomWorldSeed,
  generateWorldBlueprint,
  WORLD_GEN_VERSION,
  type GeneratedWorldBlueprint,
} from './sim/worldGen';
import { WorldMapState } from './sim/worldMapState';
import { BuildingUi } from './ui/buildingUi';
import { BuildMenuUi } from './ui/buildMenuUi';
import { CraftingUi } from './ui/craftingUi';
import { PrototypeHud } from './ui/hud';
import { InventoryUi } from './ui/inventoryUi';
import { MapUi } from './ui/mapUi';
import { SaveMenuUi } from './ui/saveMenuUi';
import { StorageUi } from './ui/storageUi';
import { VillageUi } from './ui/villageUi';
import { CaveScene } from './world/caveScene';
import { EnemyRenderer } from './world/enemyRenderer';
import { VillagerRenderer } from './world/villagerRenderer';
import { EnvironmentSystem, type TimePreset, type WeatherKind } from './world/environment';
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
  //      ├── groundLayer (organic terrain, diorama skirt, retaining walls, stone stairs)
  //      ├── decalLayer (pond water ripples)
  //      ├── objectLayer (y-sorted real PNG buildings, trees, props, player)
  //      ├── player.vfxLayer (crisp 1x slash sparks, dust & dash afterimages)
  //      └── worldEffectsLayer (chimney smoke, ground rain splashes)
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
  const villagerRenderer = new VillagerRenderer(atlas, world.objectLayer);
  let droppedPacks: DroppedPackRecord[] = [];
  let nextDroppedPackId = 1;
  const buildings = new BuildingManager();
  const farm = new FarmManager();
  const storage = new StorageManager();
  const mapState = new WorldMapState(world.width, world.height, currentBlueprint.pois);
  const saveStorage = new SaveStorage();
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
  const caveScenes = new Map<string, CaveScene>();
  const savedCaveDeltas = new Map<string, CaveSaveState>();
  const getOrCreateCaveScene = (entrance: CaveEntranceSpec): CaveScene => {
    const existing = caveScenes.get(entrance.id);
    if (existing) return existing;
    const bp = generateCaveBlueprint(entrance);
    const scene = new CaveScene(atlas, bp, storage);
    scene.showDebugHitboxes = world.showDebugHitboxes;
    const pending = savedCaveDeltas.get(entrance.id);
    if (pending) scene.restoreState(pending);
    scene.root.visible = false;
    scene.glowLayer.visible = false;
    caveRoot.addChild(scene.root);
    worldGlowContainer.addChild(scene.glowLayer);
    caveScenes.set(entrance.id, scene);
    return scene;
  };
  const clearAllCaveScenes = (): void => {
    for (const scene of caveScenes.values()) {
      scene.root.removeFromParent();
      scene.glowLayer.removeFromParent();
      scene.root.destroy({ children: true });
      scene.glowLayer.destroy({ children: true });
    }
    caveScenes.clear();
    savedCaveDeltas.clear();
  };

  world.shadowLayer.addChild(player.shadowSprite);
  world.objectLayer.addChild(player.sprite);

  worldContainer.addChild(overworldRoot);
  worldContainer.addChild(interiorRoot);
  worldContainer.addChild(caveRoot);
  worldGlowContainer.addChild(world.glowLayer);

  // Smooth dark-ink curtain for RPG exterior <-> interior / cave scene transitions
  const fadeCurtain = document.createElement('div');
  fadeCurtain.className = 'scene-fade-curtain';
  document.body.appendChild(fadeCurtain);

  let activeScene: 'overworld' | 'interior' | 'cave' = 'overworld';
  let activeDoorway: BuildingDoorway | null = null;
  let activeCave: CaveScene | null = null;
  let isTransitioning = false;

  app.stage.addChild(worldContainer);
  app.stage.addChild(lightingLayer);
  app.stage.addChild(worldGlowContainer);
  app.stage.addChild(weatherLayer);

  let hud: PrototypeHud | null = null;
  const camera = new PixelCamera(
    app,
    worldContainer,
    worldGlowContainer,
    lightingLayer,
    weatherLayer,
    (viewW, viewH) => {
      hud?.setActiveZoom(camera.tier, viewW, viewH);
    },
  );
  camera.setWorldBounds(world.cameraBounds);
  const input = new InputManager(app.canvas);
  const env = new EnvironmentSystem(lightingLayer, weatherLayer, worldEffectsLayer);
  const setZoom = (tier: ZoomTier) => {
    camera.applyTier(tier);
    hud?.setActiveZoom(tier, camera.viewportWidth, camera.viewportHeight);
  };

  const setSeason = (season: Season) => {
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
    hud?.setActiveTime(preset);
  };

  const setWeather = (weather: WeatherKind) => {
    env.setWeather(weather);
    hud?.setActiveWeather(weather);
  };

  // Mount PrototypeHud BEFORE InventoryUi so hudEl.innerHTML='' never clears the Quickbar/Backpack!
  let saveMenuUi!: SaveMenuUi;
  let mapUi!: MapUi;
  let villageUi!: VillageUi;
  hud = new PrototypeHud(hudEl, {
    onSeasonChange: setSeason,
    onTimePreset: setTimePreset,
    onToggleAutoCycle: () => {
      env.autoCycle = !env.autoCycle;
      hud?.setActiveTime(env.autoCycle ? 'auto' : 'day');
    },
    onWeatherChange: setWeather,
    onZoomChange: setZoom,
    onOpenSystemMenu: () => saveMenuUi.toggle(),
    onOpenMap: () => mapUi.toggle(),
    onOpenTownBoard: () => villageUi.toggleBoard(),
    onDebugDamage: (amt) => applyPlayerDamage(amt, true),
  });

  // Initialize active HUD pills
  hud.setActiveSeason('summer');
  hud.setActiveTime('day');
  hud.setActiveWeather('clear');
  hud.setActiveZoom('closeup', camera.viewportWidth, camera.viewportHeight);
  hud.updateHealth(playerStats.hp, playerStats.maxHp);
  hud.updateProgression(playerStats.level, playerStats.xp, playerStats.xpToNextLevel, playerStats.skillPoints);
  playerStats.subscribe(() => {
    hud?.updateHealth(playerStats.hp, playerStats.maxHp);
    hud?.updateProgression(playerStats.level, playerStats.xp, playerStats.xpToNextLevel, playerStats.skillPoints);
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
      villageUi.isOpen;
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
    inventoryUi.showToast('Move cursor to choose a spot · Press R to rotate · Left-click to place plan.');
  };

  const eatItemFromSlot = (slotIdx: number): boolean => {
    if (!inventory.isSlotUnlocked(slotIdx)) return false;
    const stack = inventory.slots[slotIdx];
    if (!stack) return false;
    const def = getItemDef(stack.itemId);
    if (!def.healAmount || def.healAmount <= 0) return false;
    if (playerStats.isFullHp) {
      inventoryUi.showToast('Already at full health!');
      return true;
    }
    inventory.removeFromSlot(slotIdx, 1);
    const restored = playerStats.heal(def.healAmount);
    player.triggerHealFeedback(restored);
    inventoryUi.showToast(`Ate ${def.name} (+${restored} HP)`);
    return true;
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
        inventoryUi.showToast('Construction cancelled — materials returned to your pack.');
      },
      onRemovePlan: (buildingId) => {
        if (buildings.removePlan(buildingId, inventory)) {
          world.removeBuildingPlanVisual(buildingId);
          inventoryUi.showToast('Building plan removed — any deposited materials returned.');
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
      };
    },
    onToast: (msg) => inventoryUi.showToast(msg),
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
      const res = villagers.recruitVisitor(villagerId, buildings);
      if (res.recruited && res.villager) {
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
      const res = villagers.giftItem(villagerId, sel.stack.itemId);
      if (!res.ok) {
        if (res.reason) inventoryUi.showToast(res.reason);
        return { ok: false, reaction: '' };
      }
      inventory.removeFromSlot(inventory.selectedQuickbarIndex, 1);
      inventoryUi.showToast(`Gifted ${sel.def.name}! (+${res.pointsGained} Friendship · ${res.newHearts}♥)`);
      return { ok: true, reaction: res.reaction };
    },
    onToast: (msg) => inventoryUi.showToast(msg),
  });

  let totalPlayTimeSec = 0;
  let autoSaveTimer = 0;
  const AUTO_SAVE_INTERVAL_SEC = 60;

  const slotDisplayName = (slotId: SaveSlotId): string => {
    switch (slotId) {
      case 'autosave':
        return 'Auto-Save';
      case 'slot-1':
        return 'World Slot 1';
      case 'slot-2':
        return 'World Slot 2';
      case 'slot-3':
        return 'World Slot 3';
    }
  };

  const serializeAllCaves = (): Record<string, CaveSaveState> => {
    const out: Record<string, CaveSaveState> = {};
    for (const [id, st] of savedCaveDeltas) out[id] = st;
    for (const [id, scene] of caveScenes) out[id] = scene.serializeState();
    return out;
  };

  const buildSaveData = (slotId: SaveSlotId): SaveGameData => ({
    version: SAVE_SCHEMA_VERSION,
    meta: {
      slotId,
      name: slotDisplayName(slotId),
      savedAtIso: new Date().toISOString(),
      season: currentSeason,
      timeLabel: env.getFormattedTime(),
      locationLabel:
        activeScene === 'cave' && activeCave
          ? activeCave.entrance.name
          : activeScene === 'interior'
            ? activeInterior.def.name
            : 'Forest Camp',
      buildingCount: buildings.getAll().length,
      playTimeSec: totalPlayTimeSec,
      version: SAVE_SCHEMA_VERSION,
      worldSeed: currentBlueprint.seed,
    },
    environment: {
      season: currentSeason,
      timeHours: env.timeHours,
      autoCycle: env.autoCycle,
      weather: env.weather,
    },
    world: {
      ...world.serializeWorldState(buildings, farm, storage, droppedPacks, enemies, mapState, villagers),
      caves: serializeAllCaves(),
    },
    buildings: buildings.serialize(),
    players: {
      'local-player': {
        id: 'local-player',
        tx: player.tx,
        ty: player.ty,
        facing: player.facing,
        scene: activeScene,
        interiorBuildingId: activeScene === 'interior' ? activeDoorway?.buildingId : undefined,
        caveId: activeScene === 'cave' ? activeCave?.entrance.id : undefined,
        hp: playerStats.hp,
        maxHp: playerStats.maxHp,
        level: playerStats.level,
        xp: playerStats.xp,
        skillPoints: playerStats.skillPoints,
        bonusAttackPower: playerStats.bonusAttackPower,
        inventory: inventory.serialize(),
      },
    },
    pickups: pickups.serialize(),
  });

  const saveWorldToSlot = (slotId: SaveSlotId, toastMsg?: string): boolean => {
    const ok = saveStorage.saveToSlot(slotId, buildSaveData(slotId));
    if (ok) {
      autoSaveTimer = 0;
      if (toastMsg) inventoryUi.showToast(toastMsg);
    } else {
      inventoryUi.showToast('Save failed — browser storage may be full.');
    }
    return ok;
  };

  const applyLoadedSave = (data: SaveGameData, toastMsg?: string): void => {
    if (placementDefId) exitPlacementMode();
    if (inventoryUi.isOpen) inventoryUi.setOpen(false);
    if (buildingUi.isOpen) buildingUi.close();
    if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
    if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
    if (storageUi.isOpen) storageUi.close();
    if (craftingUi.isOpen) craftingUi.close();
    if (mapUi.isOpen) mapUi.setOpen(false);
    if (villageUi.isOpen) villageUi.close();
    lastSaplingCheck = null;
    lastChestCheck = null;
    lastFarmCheck = null;
    lastFarmMode = null;

    currentSeason = data.environment.season;
    totalPlayTimeSec = data.meta.playTimeSec;
    autoSaveTimer = 0;

    env.restoreState(data.environment.timeHours, data.environment.autoCycle, data.environment.weather);
    hud?.setActiveSeason(currentSeason);
    hud?.setActiveTime(env.getClosestTimePreset());
    hud?.setActiveWeather(env.weather);

    const savedMapW = data.world.mapWidth ?? 56;
    const isLegacySmallMap = savedMapW < world.width;
    const isPreProceduralSave = !data.world.worldSeed || (data.world.worldGenVersion ?? 0) < WORLD_GEN_VERSION;
    const shift = isLegacySmallMap ? Math.round((world.width - savedMapW) / 2) : 0;

    // Reconstruct exact seeded procedural blueprint for this save (or assign a deterministic classic seed for pre-procedural saves!)
    const loadedSeed = data.world.worldSeed ?? data.meta.worldSeed ?? 'HIGHLAND-CLASSIC';
    currentBlueprint = generateWorldBlueprint(loadedSeed, world.width, world.height);
    enemies.setSpawnSpecs(currentBlueprint.enemySpawns);
    villagers.setCaptiveSpawn(currentBlueprint.captiveSpawn.tx, currentBlueprint.captiveSpawn.ty);
    mapState.setPois(currentBlueprint.pois);

    if (isLegacySmallMap || isPreProceduralSave) {
      // Smoothly migrate pre-expansion or pre-procedural saves into the seeded 180x180 Highland Valley!
      for (const inst of data.buildings.instances) {
        inst.tx += shift;
        inst.ty += shift;
      }
      if (data.world.farming) {
        for (const p of data.world.farming.plots) {
          p.tileTx += shift;
          p.tileTy += shift;
        }
      }
      if (data.world.storage) {
        data.world.storage.chests = data.world.storage.chests.filter((c) => !c.id.startsWith('bandit-'));
        for (const c of data.world.storage.chests) {
          c.tx += shift;
          c.ty += shift;
        }
      }
      if (data.world.villagers) {
        for (const v of data.world.villagers.villagers) {
          if (v.status === 'captive') {
            v.tx = currentBlueprint.captiveSpawn.tx;
            v.ty = currentBlueprint.captiveSpawn.ty;
          } else {
            v.tx += shift;
            v.ty += shift;
          }
        }
      }
      for (const p of Object.values(data.players)) {
        if (p.scene === 'overworld') {
          p.tx += shift;
          p.ty += shift;
        }
      }
    }

    const campTentInst = data.buildings.instances.find((b) => b.id === 'camp-tent');
    if (campTentInst && Math.hypot(campTentInst.tx - 86.8, campTentInst.ty - 86.8) > 0.05) {
      campTentInst.tx = 86.8;
      campTentInst.ty = 86.8;
    }

    buildings.deserialize(data.buildings);
    farm.deserialize(data.world.farming);
    storage.deserialize(data.world.storage);
    storage.seedBanditLootChests(currentBlueprint.lootChests);
    if (isLegacySmallMap || isPreProceduralSave) {
      enemies.resetToInitialSpawns(currentBlueprint.enemySpawns);
    } else {
      enemies.deserialize(data.world.enemies);
    }
    villagers.deserialize(data.world.villagers);
    droppedPacks = (data.world.droppedPacks ?? []).map((dp) => ({
      id: dp.id,
      tx: dp.tx + shift,
      ty: dp.ty + shift,
      items: dp.items.map((s) => ({ itemId: s.itemId, count: s.count })),
    }));
    nextDroppedPackId = Math.max(1, droppedPacks.length + 1);
    world.resetAndRestoreWorld(
      isLegacySmallMap || isPreProceduralSave ? null : data.world,
      currentSeason,
      buildings,
      farm,
      storage,
      droppedPacks,
      currentBlueprint,
    );
    enemyRenderer.reattachToLayer(world.objectLayer);
    villagerRenderer.reattachToLayer(world.objectLayer);
    enemies.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
    villagers.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
    pickups.restore(isLegacySmallMap || isPreProceduralSave ? [] : data.pickups);

    const pState = data.players['local-player'] ?? Object.values(data.players)[0];
    if (isLegacySmallMap || isPreProceduralSave) {
      mapState.reset(
        pState.scene === 'overworld' ? pState.tx : 89.2,
        pState.scene === 'overworld' ? pState.ty : 90.2,
        currentBlueprint.pois,
      );
    } else {
      mapState.deserialize(
        data.world.mapDiscovery,
        pState.scene === 'overworld' ? pState.tx : 89.2,
        pState.scene === 'overworld' ? pState.ty : 90.2,
      );
    }
    playerStats.restore(
      pState.hp,
      pState.maxHp,
      pState.level,
      pState.xp,
      pState.skillPoints,
      pState.bonusAttackPower,
    );
    inventory.deserialize(pState.inventory);
    const grantedFarmGear = inventory.ensureStarterFarmingGear();

    clearAllCaveScenes();
    if (!isLegacySmallMap && !isPreProceduralSave && data.world.caves) {
      for (const [cid, cState] of Object.entries(data.world.caves)) {
        savedCaveDeltas.set(cid, cState);
      }
    }

    // Restore scene cleanly (supports resuming directly inside an interior, cave, OR overworld!)
    const targetCaveEnt =
      pState.scene === 'cave' && pState.caveId
        ? currentBlueprint.caveEntrances.find((c) => c.id === pState.caveId)
        : undefined;
    const targetDoor =
      pState.scene === 'interior' && pState.interiorBuildingId
        ? world.doorways.find((d) => d.buildingId === pState.interiorBuildingId)
        : undefined;
    const targetInterior = targetDoor ? interiors.get(targetDoor.interiorId) : undefined;

    if (targetCaveEnt) {
      const caveScene = getOrCreateCaveScene(targetCaveEnt);
      activeScene = 'cave';
      activeDoorway = null;
      activeCave = caveScene;
      overworldRoot.visible = false;
      world.glowLayer.visible = false;
      interiorRoot.visible = false;
      for (const scene of interiors.values()) {
        scene.root.visible = false;
        scene.glowLayer.visible = false;
      }
      caveRoot.visible = true;
      caveScene.root.visible = true;
      caveScene.glowLayer.visible = true;
      weatherLayer.visible = false;
      app.renderer.background.color = 0x14161a;
      player.shadowSprite.visible = false;
      caveScene.objectLayer.addChild(player.sprite);
      caveScene.root.addChild(player.vfxLayer);
      const safeCavePos = caveScene.findSafeSpawnPosition(pState.tx, pState.ty);
      player.teleportTo(safeCavePos.tx, safeCavePos.ty, pState.facing);
      camera.setWorldBounds(caveScene.cameraBounds);
      hud?.setLocation(targetCaveEnt.name);
    } else if (targetDoor && targetInterior) {
      activeScene = 'interior';
      activeDoorway = targetDoor;
      activeCave = null;
      activeInterior = targetInterior;
      overworldRoot.visible = false;
      world.glowLayer.visible = false;
      caveRoot.visible = false;
      interiorRoot.visible = true;
      for (const scene of interiors.values()) {
        const isCur = scene === activeInterior;
        scene.root.visible = isCur;
        scene.glowLayer.visible = isCur;
      }
      weatherLayer.visible = false;
      app.renderer.background.color = 0x16181d;
      player.shadowSprite.visible = false;
      activeInterior.objectLayer.addChild(player.sprite);
      activeInterior.root.addChild(player.vfxLayer);
      player.teleportTo(pState.tx, pState.ty, pState.facing);
      camera.setWorldBounds(activeInterior.cameraBounds);
      hud?.setLocation(activeInterior.def.name);
    } else {
      activeScene = 'overworld';
      activeDoorway = null;
      activeCave = null;
      caveRoot.visible = false;
      interiorRoot.visible = false;
      for (const scene of interiors.values()) {
        scene.root.visible = false;
        scene.glowLayer.visible = false;
      }
      overworldRoot.visible = true;
      world.glowLayer.visible = true;
      weatherLayer.visible = true;
      world.syncFarmVisuals(farm);
      app.renderer.background.color = 0x1e322c;
      player.shadowSprite.visible = true;
      if (!world.shadowLayer.children.includes(player.shadowSprite)) {
        world.shadowLayer.addChild(player.shadowSprite);
      }
      world.objectLayer.addChild(player.sprite);
      overworldRoot.addChild(player.vfxLayer);
      player.teleportTo(pState.tx, pState.ty, pState.facing);
      camera.setWorldBounds(world.cameraBounds);
      hud?.setLocation('Forest Camp');
    }

    const pPos = player.screenPos;
    camera.follow(pPos.x, pPos.y - 10, 1, true);
    inventoryUi.setInteractPrompt(null);
    if (grantedFarmGear) {
      inventoryUi.showToast(
        toastMsg ? `${toastMsg} · Added starter Garden Hoe, Watering Can & Seeds!` : 'Added starter farming tools & seeds!',
      );
    } else if (toastMsg) {
      inventoryUi.showToast(toastMsg);
    }
  };

  const resetToNewWorld = (customSeed?: string): void => {
    if (placementDefId) exitPlacementMode();
    if (storageUi.isOpen) storageUi.close();
    if (craftingUi.isOpen) craftingUi.close();
    if (mapUi.isOpen) mapUi.setOpen(false);
    if (villageUi.isOpen) villageUi.close();
    lastSaplingCheck = null;
    lastChestCheck = null;
    lastFarmCheck = null;
    lastFarmMode = null;
    saveStorage.clearMostRecentPointer();
    totalPlayTimeSec = 0;
    autoSaveTimer = 0;
    currentSeason = 'summer';
    env.restoreState(12.5, false, 'clear');
    hud?.setActiveSeason('summer');
    hud?.setActiveTime('day');
    hud?.setActiveWeather('clear');

    // Generate brand-new deterministic procedural world from custom or freshly rolled seed!
    currentBlueprint = generateWorldBlueprint(customSeed ?? createRandomWorldSeed(), world.width, world.height);

    inventory.resetToStarterLoadout();
    playerStats.reset();
    enemies.resetToInitialSpawns(currentBlueprint.enemySpawns);
    villagers.reset(currentBlueprint.captiveSpawn);
    droppedPacks = [];
    nextDroppedPackId = 1;
    buildings.clearAll();
    registerStarterBuildings();
    farm.clearAll();
    storage.clearAll();
    storage.seedBanditLootChests(currentBlueprint.lootChests);
    mapState.reset(89.2, 90.2, currentBlueprint.pois);
    pickups.clearAll();
    world.resetAndRestoreWorld(null, 'summer', buildings, farm, storage, droppedPacks, currentBlueprint);
    enemyRenderer.reattachToLayer(world.objectLayer);
    villagerRenderer.reattachToLayer(world.objectLayer);
    enemies.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
    villagers.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));

    activeScene = 'overworld';
    activeDoorway = null;
    activeCave = null;
    clearAllCaveScenes();
    caveRoot.visible = false;
    interiorRoot.visible = false;
    for (const scene of interiors.values()) {
      scene.root.visible = false;
      scene.glowLayer.visible = false;
    }
    overworldRoot.visible = true;
    world.glowLayer.visible = true;
    weatherLayer.visible = true;
    app.renderer.background.color = 0x1e322c;
    player.shadowSprite.visible = true;
    if (!world.shadowLayer.children.includes(player.shadowSprite)) {
      world.shadowLayer.addChild(player.shadowSprite);
    }
    world.objectLayer.addChild(player.sprite);
    overworldRoot.addChild(player.vfxLayer);
    player.teleportTo(89.2, 90.2, 'SE');
    camera.setWorldBounds(world.cameraBounds);
    const pPos = player.screenPos;
    camera.follow(pPos.x, pPos.y - 10, 1, true);
    hud?.setLocation('Forest Camp');
    inventoryUi.setInteractPrompt(null);
    inventoryUi.showToast(`Generated new Highland world · Seed: ${currentBlueprint.seed}`);
  };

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
        inventoryUi.showToast('Invalid save JSON file — could not import.');
        return;
      }
      saveMenuUi.setOpen(false);
      runSceneFade(() => {
        applyLoadedSave(parsed, 'Imported world save successfully!');
        saveWorldToSlot('autosave');
      });
    },
    onNewWorld: (customSeed) => {
      runSceneFade(() => resetToNewWorld(customSeed));
    },
  });

  const runSceneFade = (onSwap: () => void) => {
    if (isTransitioning) return;
    isTransitioning = true;
    syncUiBlocking();
    fadeCurtain.classList.add('active');
    window.setTimeout(() => {
      onSwap();
      fadeCurtain.classList.remove('active');
      window.setTimeout(() => {
        isTransitioning = false;
        syncUiBlocking();
      }, 200);
    }, 200);
  };

  const enterBuilding = (doorway: BuildingDoorway) => {
    const targetInterior = interiors.get(doorway.interiorId);
    if (!targetInterior) return;
    runSceneFade(() => {
      activeScene = 'interior';
      activeDoorway = doorway;
      activeInterior = targetInterior;

      overworldRoot.visible = false;
      world.glowLayer.visible = false;
      interiorRoot.visible = true;
      for (const scene of interiors.values()) {
        const isCur = scene === activeInterior;
        scene.root.visible = isCur;
        scene.glowLayer.visible = isCur;
      }
      weatherLayer.visible = false; // Sheltered & dry inside!

      app.renderer.background.color = 0x16181d;
      player.shadowSprite.visible = false;
      activeInterior.objectLayer.addChild(player.sprite);
      activeInterior.root.addChild(player.vfxLayer);
      player.teleportTo(activeInterior.def.spawnTx, activeInterior.def.spawnTy, activeInterior.def.spawnFacing);

      camera.setWorldBounds(activeInterior.cameraBounds);
      const pPos = player.screenPos;
      camera.follow(pPos.x, pPos.y - 10, 1, true);
      hud?.setLocation(activeInterior.def.name);
      inventoryUi.setInteractPrompt(null);
      saveWorldToSlot('autosave');
    });
  };

  const enterCave = (entrance: CaveEntranceSpec) => {
    const caveScene = getOrCreateCaveScene(entrance);
    runSceneFade(() => {
      activeScene = 'cave';
      activeDoorway = null;
      activeCave = caveScene;

      overworldRoot.visible = false;
      world.glowLayer.visible = false;
      interiorRoot.visible = false;
      for (const scene of interiors.values()) {
        scene.root.visible = false;
        scene.glowLayer.visible = false;
      }
      for (const cs of caveScenes.values()) {
        const isCur = cs === caveScene;
        cs.root.visible = isCur;
        cs.glowLayer.visible = isCur;
      }
      caveRoot.visible = true;
      weatherLayer.visible = false;

      app.renderer.background.color = 0x14161a;
      player.shadowSprite.visible = false;
      caveScene.objectLayer.addChild(player.sprite);
      caveScene.root.addChild(player.vfxLayer);
      const safe = caveScene.findSafeSpawnPosition(caveScene.blueprint.spawnTx, caveScene.blueprint.spawnTy);
      player.teleportTo(safe.tx, safe.ty, 'SE');

      camera.setWorldBounds(caveScene.cameraBounds);
      const pPos = player.screenPos;
      camera.follow(pPos.x, pPos.y - 10, 1, true);
      hud?.setLocation(entrance.name);
      inventoryUi.setInteractPrompt(null);
      saveWorldToSlot('autosave');
      inventoryUi.showToast(`Entered ${entrance.name} — the outer world continues live above!`);
    });
  };

  const exitCave = () => {
    if (!activeCave) return;
    const ent = activeCave.entrance;
    runSceneFade(() => {
      activeScene = 'overworld';
      activeCave = null;
      caveRoot.visible = false;
      for (const cs of caveScenes.values()) {
        cs.root.visible = false;
        cs.glowLayer.visible = false;
      }
      overworldRoot.visible = true;
      world.glowLayer.visible = true;
      weatherLayer.visible = true;
      world.syncFarmVisuals(farm);
      world.syncStorageVisuals(storage);
      for (const inst of buildings.getAll()) {
        world.syncBuildingVisual(inst, buildings);
      }

      app.renderer.background.color = 0x1e322c;
      player.shadowSprite.visible = true;
      if (!world.shadowLayer.children.includes(player.shadowSprite)) {
        world.shadowLayer.addChild(player.shadowSprite);
      }
      world.objectLayer.addChild(player.sprite);
      overworldRoot.addChild(player.vfxLayer);
      player.teleportTo(ent.exitReturnTx, ent.exitReturnTy, 'SE');

      camera.setWorldBounds(world.cameraBounds);
      const pPos = player.screenPos;
      camera.follow(pPos.x, pPos.y - 10, 1, true);
      hud?.setLocation('Forest Camp');
      inventoryUi.setInteractPrompt(null);
      saveWorldToSlot('autosave');
    });
  };

  const exitBuilding = () => {
    if (!activeDoorway) return;
    const door = activeDoorway;
    runSceneFade(() => {
      activeScene = 'overworld';
      activeDoorway = null;

      interiorRoot.visible = false;
      for (const scene of interiors.values()) {
        scene.root.visible = false;
        scene.glowLayer.visible = false;
      }
      overworldRoot.visible = true;
      world.glowLayer.visible = true;
      weatherLayer.visible = true;
      world.syncFarmVisuals(farm);

      app.renderer.background.color = 0x1e322c;
      player.shadowSprite.visible = true;
      if (!world.shadowLayer.children.includes(player.shadowSprite)) {
        world.shadowLayer.addChild(player.shadowSprite);
      }
      world.objectLayer.addChild(player.sprite);
      overworldRoot.addChild(player.vfxLayer);
      player.teleportTo(door.returnTx, door.returnTy, door.returnFacing);

      camera.setWorldBounds(world.cameraBounds);
      const pPos = player.screenPos;
      camera.follow(pPos.x, pPos.y - 10, 1, true);
      hud?.setLocation('Forest Camp');
      inventoryUi.setInteractPrompt(null);
      saveWorldToSlot('autosave');
    });
  };

  const applyPlayerDamage = (amount: number, bypassInvuln = false): void => {
    if (isTransitioning || playerStats.isDead) return;
    const res = playerStats.takeDamage(amount, bypassInvuln);
    if (res.applied <= 0) return;
    player.triggerDamageFeedback(res.applied);

    if (res.died) {
      if (placementDefId) exitPlacementMode();
      if (inventoryUi.isOpen) inventoryUi.setOpen(false);
      if (buildingUi.isOpen) buildingUi.close();
      if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
      if (storageUi.isOpen) storageUi.close();
      if (craftingUi.isOpen) craftingUi.close();
      if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
      if (mapUi.isOpen) mapUi.setOpen(false);
      if (villageUi.isOpen) villageUi.close();

      const dropTx =
        activeScene === 'cave' && activeCave
          ? activeCave.entrance.exitReturnTx
          : activeScene === 'interior' && activeDoorway
            ? activeDoorway.returnTx
            : player.tx;
      const dropTy =
        activeScene === 'cave' && activeCave
          ? activeCave.entrance.exitReturnTy
          : activeScene === 'interior' && activeDoorway
            ? activeDoorway.returnTy
            : player.ty;
      const droppedItems = extractDroppableResourcesOnDefeat(inventory);
      if (droppedItems.length > 0) {
        droppedPacks.push({
          id: `dropped-pack-${Date.now()}-${nextDroppedPackId++}`,
          tx: dropTx,
          ty: dropTy,
          items: droppedItems,
        });
        world.syncDroppedPackVisuals(droppedPacks);
      }

      // Respawn safely at Small House doorway if built, otherwise Large Tent or Camp Tent doorway!
      const homeDoor =
        world.doorways.find((d) => d.interiorId === 'small-house') ??
        world.doorways.find((d) => d.interiorId === 'large-tent') ??
        world.doorways.find((d) => d.interiorId === 'camp-tent');
      const respawnTx = homeDoor?.returnTx ?? 88.8;
      const respawnTy = homeDoor?.returnTy ?? 88.8;
      const respawnFacing = homeDoor?.returnFacing ?? 'SE';

      runSceneFade(() => {
        activeScene = 'overworld';
        activeDoorway = null;
        activeCave = null;
        caveRoot.visible = false;
        for (const cs of caveScenes.values()) {
          cs.root.visible = false;
          cs.glowLayer.visible = false;
        }
        interiorRoot.visible = false;
        for (const scene of interiors.values()) {
          scene.root.visible = false;
          scene.glowLayer.visible = false;
        }
        overworldRoot.visible = true;
        world.glowLayer.visible = true;
        weatherLayer.visible = true;
        app.renderer.background.color = 0x1e322c;
        player.shadowSprite.visible = true;
        if (!world.shadowLayer.children.includes(player.shadowSprite)) {
          world.shadowLayer.addChild(player.shadowSprite);
        }
        world.objectLayer.addChild(player.sprite);
        overworldRoot.addChild(player.vfxLayer);
        playerStats.revive(1.0);
        player.teleportTo(respawnTx, respawnTy, respawnFacing);
        camera.setWorldBounds(world.cameraBounds);
        const pPos = player.screenPos;
        camera.follow(pPos.x, pPos.y - 10, 1, true);
        hud?.setLocation('Forest Camp');
        inventoryUi.setInteractPrompt(null);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(
          droppedItems.length > 0
            ? 'You fainted and woke up at camp! Tools are safe — recover your dropped pack where you fell.'
            : 'You fainted and woke up safely back at camp!',
        );
      });
    }
  };

  const recoverDroppedPack = (pack: DroppedPackRecord): void => {
    const remaining: typeof pack.items = [];
    let recoveredStacks = 0;
    for (const stack of pack.items) {
      const leftover = inventory.addItem(stack.itemId, stack.count);
      if (leftover < stack.count) recoveredStacks++;
      if (leftover > 0) {
        remaining.push({ itemId: stack.itemId, count: leftover });
      }
    }
    const pos = tileToScreen(pack.tx, pack.ty, 0);
    if (remaining.length === 0) {
      droppedPacks = droppedPacks.filter((p) => p.id !== pack.id);
      world.syncDroppedPackVisuals(droppedPacks);
      player.spawnFarmBurst(pos.x, pos.y - 4, 'harvest');
      saveWorldToSlot('autosave');
      inventoryUi.showToast('Recovered all dropped resources from your travel pack!');
    } else {
      pack.items.length = 0;
      pack.items.push(...remaining);
      player.spawnFarmBurst(pos.x, pos.y - 4, 'harvest');
      inventoryUi.showToast(
        recoveredStacks > 0
          ? 'Recovered what fits — make space in your Pack to collect the rest!'
          : 'Your Pack is full! Store or clear space to recover your dropped pack.',
      );
    }
  };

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
    };
  }

  const handleContextInteract = () => {
    if (
      isTransitioning ||
      buildingUi.isOpen ||
      storageUi.isOpen ||
      craftingUi.isOpen ||
      mapUi.isOpen ||
      saveMenuUi.isOpen ||
      villageUi.isOpen
    ) {
      return;
    }
    if (activeScene === 'overworld') {
      const nearPack = world.findNearbyDroppedPack(player.tx, player.ty, droppedPacks);
      if (nearPack) {
        recoverDroppedPack(nearPack);
        return;
      }
      const nearVillager = villagers.findNearbyVillager(player.tx, player.ty);
      if (nearVillager) {
        if (nearVillager.status === 'captive') {
          const res = villagers.rescueCaptive(nearVillager.id);
          if (res.rescued && res.villager) {
            const vPos = tileToScreen(res.villager.tx, res.villager.ty, 0);
            player.spawnFarmBurst(vPos.x, vPos.y - 12, 'harvest');
            const lvl = playerStats.addXp(res.xpReward);
            player.spawnWorldNumber(vPos.x, vPos.y - 46, `+${res.xpReward} XP`, 0xb0d676);
            if (lvl.leveledUp) {
              player.triggerLevelUpFeedback(lvl.newLevel);
            }
            saveWorldToSlot('autosave');
            inventoryUi.showToast(
              `Rescued ${res.villager.name}! She joined your village and is heading back to camp (+${res.xpReward} XP)!`,
            );
          }
          return;
        }
        villageUi.openTalk(nearVillager.id);
        return;
      }
      const nearGate = world.findNearbyBanditGate(player.tx, player.ty);
      if (nearGate) {
        const opened = world.toggleGate(nearGate.id);
        const gPos = tileToScreen(nearGate.tx, nearGate.ty, 0);
        player.spawnBuildBurst(gPos.x, gPos.y - 16, false);
        inventoryUi.showToast(
          opened ? `Swung open the ${nearGate.label}!` : `Barred the ${nearGate.label} shut!`,
        );
        return;
      }
      if (world.findNearbyTaskBoard(player.tx, player.ty)) {
        villageUi.openBoard();
        return;
      }
      const nearCave = world.findNearbyCaveEntrance(player.tx, player.ty);
      if (nearCave) {
        enterCave(nearCave);
        return;
      }
      const door = world.findNearbyDoorway(player.tx, player.ty);
      if (door) {
        enterBuilding(door);
        return;
      }
      const nearBld = world.findNearbyBuilding(player.tx, player.ty, buildings);
      if (nearBld) {
        const inst = buildings.get(nearBld.id);
        if (inst?.defId === 'workbench' && inst.state === 'active' && inst.tier >= 1) {
          craftingUi.openStation('workbench');
          return;
        }
        buildingUi.openFor(nearBld.id);
        return;
      }
      const nearChest = world.findNearbyStorageChest(player.tx, player.ty, storage);
      if (nearChest) {
        storageUi.openFor(nearChest.id);
        return;
      }
      if (world.findNearbyCampfire(player.tx, player.ty)) {
        craftingUi.openStation('campfire');
        return;
      }
      const ripeCrop = world.findHarvestableCropNearby(player.tx, player.ty, farm);
      if (ripeCrop) {
        const res = farm.harvestPlot(ripeCrop.tileTx, ripeCrop.tileTy);
        if (res.harvested && res.cropDef) {
          world.syncFarmVisuals(farm);
          const pos = tileToScreen(ripeCrop.tileTx + 0.5, ripeCrop.tileTy + 0.5, 0);
          player.spawnFarmBurst(pos.x, pos.y - 6, 'harvest');
          for (const drop of res.drops) {
            pickups.spawnDrop(drop.itemId, drop.count, ripeCrop.tileTx + 0.5, ripeCrop.tileTy + 0.5);
          }
          inventoryUi.showToast(`Harvested ${res.cropDef.name}! Collect your produce & seeds.`);
          return;
        }
      }
      const selEntry = inventory.getSelectedEntry();
      if (
        selEntry?.def.toolKind === 'watering_can' &&
        farm.waterCharges < WATERING_CAN_MAX_CHARGES &&
        world.isNearPondShore(player.tx, player.ty)
      ) {
        if (farm.refillWateringCan()) {
          const pPos = player.screenPos;
          player.spawnFarmBurst(pPos.x, pPos.y - 4, 'water');
          inventoryUi.showToast(`Refilled Watering Can (${WATERING_CAN_MAX_CHARGES}/${WATERING_CAN_MAX_CHARGES})!`);
          return;
        }
      }
      const forage = world.findForageableNearby(player.tx, player.ty);
      if (forage) {
        const res = world.forageTarget(forage);
        player.spawnForageBurst(res.hitWorldX, res.hitWorldY, res.kind === 'berryBush' ? 'berries' : 'mushroom');
        for (const drop of res.drops) {
          pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
        }
        inventoryUi.showToast(
          res.kind === 'berryBush'
            ? 'Foraged Wild Berries! The bush will regrow over time.'
            : 'Foraged Woodland Mushrooms!',
        );
      }
      return;
    }
    if (activeScene === 'cave' && activeCave) {
      if (activeCave.isNearExitArch(player.tx, player.ty)) {
        exitCave();
        return;
      }
      const nearSeam = activeCave.findNearbyPermanentSeam(player.tx, player.ty);
      if (nearSeam) {
        if (!nearSeam.claimed && activeCave.claimPermanentSeam()) {
          villagers.registerClaimedCaveSeam({
            caveId: activeCave.entrance.id,
            caveName: activeCave.entrance.name,
            entranceTx: activeCave.entrance.exitReturnTx,
            entranceTy: activeCave.entrance.exitReturnTy,
            seamTx: nearSeam.seam.tx,
            seamTy: nearSeam.seam.ty,
            oreItemId: nearSeam.seam.itemId,
            oreLabel: nearSeam.seam.label,
          });
          const sPos = tileToScreen(nearSeam.seam.tx, nearSeam.seam.ty, 0);
          player.spawnBuildBurst(sPos.x, sPos.y - 12, true);
          saveWorldToSlot('autosave');
          inventoryUi.showToast(
            `Claimed Permanent ${nearSeam.seam.label} Seam! Villagers with Cave Mining enabled will haul ores back to Town.`,
          );
        } else {
          inventoryUi.showToast(
            `Permanent ${nearSeam.seam.label} Seam is claimed — villagers travel here automatically to mine!`,
          );
        }
        return;
      }
      const caveChest = activeCave.findNearbyChest(player.tx, player.ty);
      if (caveChest) {
        storageUi.openFor(caveChest.id);
      }
      return;
    }
    const nearby = activeInterior.findNearbyInteractable(player.tx, player.ty);
    if (!nearby) return;
    if (nearby.action === 'exit') {
      exitBuilding();
    } else if (nearby.action === 'open_pack') {
      inventoryUi.setOpen(true);
    } else if (nearby.action === 'open_chest') {
      const chestId = `interior-${activeDoorway?.buildingId ?? activeInterior.def.id}-chest`;
      const chest = storage.ensureBuiltInChest(chestId, `${activeInterior.def.name} Chest`);
      storageUi.openFor(chest.id);
    } else if (nearby.action === 'inspect_hearth') {
      inventoryUi.showToast('A warm stone hearth crackling softly inside your Highland home.');
    } else if (nearby.action === 'inspect_bed') {
      if (playerStats.isFullHp) {
        inventoryUi.showToast('Already feeling rested at full health!');
      } else {
        const restored = playerStats.fullHeal();
        player.triggerHealFeedback(restored);
        inventoryUi.showToast(`Rested soundly — restored +${restored} HP!`);
      }
    }
  };

  // Wire real-time melee sword impact against Overworld Enemies OR Cave Monsters (with Parry Riposte 1.75× Crits + XP/Leveling!)
  player.onAttackImpact = () => {
    if (activeScene === 'interior') return;
    const sel = inventory.getSelectedEntry();
    if (sel?.def.toolKind !== 'sword') return;

    const targetEnemies = activeScene === 'cave' && activeCave ? activeCave.enemies : enemies;
    const targetPickups = activeScene === 'cave' && activeCave ? activeCave.pickups : pickups;
    const baseDmg = playerStats.getMeleeDamage(sel.def.attackPower ?? 8);
    const hits = targetEnemies.applyPlayerSwordArc(player.tx, player.ty, player.facing, baseDmg);
    for (const hit of hits) {
      const ePos = tileToScreen(hit.enemy.tx, hit.enemy.ty, 0);
      player.spawnWorldNumber(
        ePos.x,
        ePos.y - 34,
        hit.wasCrit ? `CRIT -${hit.damageDealt}!` : `-${hit.damageDealt}`,
        hit.wasCrit ? 0xf6d878 : 0xf5f2e0,
      );
      if (hit.killed) {
        const def = ENEMY_DEFS[hit.enemy.kind];
        player.spawnFarmBurst(ePos.x, ePos.y - 12, 'harvest');
        for (const drop of hit.drops) {
          targetPickups.spawnDrop(drop.itemId, drop.count, hit.enemy.tx, hit.enemy.ty);
        }
        const lvl = playerStats.addXp(hit.xpReward);
        player.spawnWorldNumber(ePos.x, ePos.y - 48, `+${hit.xpReward} XP`, 0xb0d676);
        if (lvl.leveledUp) {
          player.triggerLevelUpFeedback(lvl.newLevel);
          saveWorldToSlot('autosave');
          inventoryUi.showToast(
            `Level Up! Reached Level ${lvl.newLevel} (+15 Max HP, +2 Attack, +1 Skill Point)!`,
          );
        } else {
          inventoryUi.showToast(`Defeated ${def.name}! (+${hit.xpReward} XP)`);
        }
      }
    }
  };

  // Wire active Quickbar tool/weapon usage: Axe -> trees, Pickaxe -> rocks/ore (incl. Cave Silver/Gold/Crystal!), Hammer -> build!
  player.onToolImpact = () => {
    if (activeScene === 'cave' && activeCave) {
      const sel = inventory.getSelectedEntry();
      if (sel?.def.toolKind === 'pickaxe') {
        const rock = activeCave.findMinableInFront(player.tx, player.ty, player.facing);
        if (rock) {
          const res = activeCave.mineTarget(rock, sel.def.minePower ?? 1);
          player.spawnMineBurst(res.hitWorldX, res.hitWorldY, res.shattered, res.oreKind !== 'ironOreNode');
          if (res.isPermanentSeam) {
            if (res.drops.length > 0) {
              for (const drop of res.drops) {
                activeCave.pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
              }
              inventoryUi.showToast('Extracted rare ore from the Permanent Seam (recharges in 6s)!');
            } else {
              inventoryUi.showToast('Permanent Seam is recharging — try again in a few seconds!');
            }
          } else if (res.shattered) {
            for (const drop of res.drops) {
              activeCave.pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
            }
            const label =
              res.oreKind === 'crystalNode'
                ? 'Highland Crystal harvested!'
                : res.oreKind === 'goldOreNode'
                  ? 'Gold vein mined! Collect Raw Gold Ore.'
                  : res.oreKind === 'silverOreNode'
                    ? 'Silver vein mined! Collect Raw Silver Ore.'
                    : 'Iron deposit mined! Collect Raw Iron Ore.';
            inventoryUi.showToast(label);
          }
        }
      }
      return;
    }
    if (activeScene !== 'overworld') return;
    const sel = inventory.getSelectedEntry();
    if (sel?.def.toolKind === 'hammer') {
      const site = world.findBuildingToHammer(player.tx, player.ty, buildings);
      if (site) {
        const outcome = buildings.applyHammerHit(site.id, sel.def.buildPower ?? 1);
        if (outcome.applied) {
          world.shakeBuilding(site.id);
          player.spawnBuildBurst(site.hitX, site.hitY, outcome.completed);
          const inst = buildings.get(site.id);
          if (inst) {
            const needsTerrainRebake = world.syncBuildingVisual(inst, buildings);
            if (needsTerrainRebake) {
              // Organic ground blending! Re-bake terrain so dirt yard & cobble doorstep blend seamlessly!
              setSeason(currentSeason);
            }
          }
          if (outcome.completed) {
            villagers.sanitizePositions((tx, ty) => world.findSafeSpawnPosition(tx, ty));
            if (inst?.defId === 'small_house') {
              villagers.notifyHousingBuilt();
              inventoryUi.showToast(
                `Construction Complete! ${outcome.newTierName} built (+2 Villager Beds — a traveler will arrive soon)!`,
              );
            } else {
              inventoryUi.showToast(`Construction Complete! ${outcome.newTierName} built!`);
            }
            saveWorldToSlot('autosave');
          } else {
            inventoryUi.showToast(`Building... (${outcome.workDone} / ${outcome.workRequired} hits)`);
          }
        }
      } else {
        const nearBld = world.findNearbyBuilding(player.tx, player.ty, buildings);
        const nearInst = nearBld ? buildings.get(nearBld.id) : undefined;
        if (nearInst && buildings.getNextTierDef(nearInst)) {
          inventoryUi.showToast('Open the Building UI to supply materials & Start Build before hammering!');
        }
      }
      return;
    }

    if (sel?.def.toolKind === 'axe') {
      const tree = world.findChoppableInFront(player.tx, player.ty, player.facing);
      if (tree) {
        const res = world.chopTarget(tree, sel.def.chopPower ?? 1);
        player.spawnChopBurst(res.hitWorldX, res.hitWorldY, res.felled);
        if (res.felled) {
          for (const drop of res.drops) {
            pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
          }
          if (res.clearedKind === 'treeStump') {
            inventoryUi.showToast('Stump cleared! (+1 Timber Log)');
          } else if (res.clearedKind === 'fallenLog') {
            inventoryUi.showToast('Fallen log cleared! Collect Timber Logs & Woodland Mushroom.');
          } else if (res.clearedKind === 'berryBush') {
            inventoryUi.showToast('Berry bush cleared! Collect Wild Berries & Timber Log.');
          } else if (res.clearedKind === 'berryBushEmpty') {
            inventoryUi.showToast('Bush cleared! (+1 Timber Log)');
          } else if (res.clearedKind === 'plantedSapling') {
            inventoryUi.showToast('Sapling uprooted! (+1 Tree Sapling)');
          } else if (res.clearedKind === 'youngTree') {
            inventoryUi.showToast('Young tree cleared! Collect Timber Log & Tree Sapling.');
          } else {
            inventoryUi.showToast('Tree felled! Collect the Timber Logs & Sapling.');
          }
        }
      } else if (world.findBuildingToHammer(player.tx, player.ty, buildings)) {
        inventoryUi.showToast("Equip Builder's Hammer (Key 4) to build!");
      } else if (world.findMinableInFront(player.tx, player.ty, player.facing)) {
        inventoryUi.showToast('Equip Iron Pickaxe (Key 2) to mine rocks & iron ore!');
      }
      return;
    }

    if (sel?.def.toolKind === 'pickaxe') {
      const rock = world.findMinableInFront(player.tx, player.ty, player.facing);
      if (rock) {
        const res = world.mineTarget(rock, sel.def.minePower ?? 1);
        player.spawnMineBurst(res.hitWorldX, res.hitWorldY, res.shattered, res.isIron);
        if (res.shattered) {
          for (const drop of res.drops) {
            pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
          }
          if (res.isIron) {
            inventoryUi.showToast('Iron deposit mined! Collect Raw Iron Ore & Stone.');
          } else {
            inventoryUi.showToast('Boulder broken! Collect the Highland Stone.');
          }
        }
      } else if (world.findBuildingToHammer(player.tx, player.ty, buildings)) {
        inventoryUi.showToast("Equip Builder's Hammer (Key 4) to build!");
      } else if (world.findChoppableInFront(player.tx, player.ty, player.facing)) {
        inventoryUi.showToast("Equip Woodsman's Axe (Key 1) to chop trees!");
      } else {
        const emptyPlot = world.findEmptyFarmPlotInFront(player.tx, player.ty, player.facing, farm);
        if (emptyPlot && farm.untillTile(emptyPlot.tileTx, emptyPlot.tileTy)) {
          world.syncFarmVisuals(farm);
          const pos = tileToScreen(emptyPlot.tileTx + 0.5, emptyPlot.tileTy + 0.5, 0);
          player.spawnFarmBurst(pos.x, pos.y, 'till');
          inventoryUi.showToast('Cleared empty farmland plot back to meadow.');
        }
      }
      return;
    }

    if (sel?.def.toolKind === 'hoe') {
      const check = lastFarmCheck ?? computeFarmTarget('till');
      if (check.valid) {
        world.clearCosmeticAtTile(check.tileTx, check.tileTy);
        farm.tillTile(check.tileTx, check.tileTy, env.weather === 'rain');
        world.syncFarmVisuals(farm);
        const pos = tileToScreen(check.centerTx, check.centerTy, 0);
        player.spawnFarmBurst(pos.x, pos.y, 'till');
        inventoryUi.showToast('Tilled soil! Plant seeds (Keys 7–9) & water to grow faster.');
      } else {
        inventoryUi.showToast(`Cannot till here: ${check.reason}`);
      }
      return;
    }

    if (sel?.def.toolKind === 'watering_can') {
      const check = lastFarmCheck ?? computeFarmTarget('water');
      if (check.isPondRefill) {
        if (farm.refillWateringCan()) {
          const pPos = player.screenPos;
          player.spawnFarmBurst(pPos.x, pPos.y - 4, 'water');
          inventoryUi.showToast(`Refilled Watering Can (${WATERING_CAN_MAX_CHARGES}/${WATERING_CAN_MAX_CHARGES})!`);
        } else {
          inventoryUi.showToast(`Watering Can is already full (${WATERING_CAN_MAX_CHARGES}/${WATERING_CAN_MAX_CHARGES}).`);
        }
        return;
      }
      if (check.valid) {
        const res = farm.waterTile(check.tileTx, check.tileTy);
        if (res.watered) {
          world.syncFarmVisuals(farm);
          const pos = tileToScreen(check.centerTx, check.centerTy, 0);
          player.spawnFarmBurst(pos.x, pos.y - 2, 'water');
          inventoryUi.showToast(`Watered soil (${farm.waterCharges}/${WATERING_CAN_MAX_CHARGES} water left)`);
        } else if (res.outOfWater) {
          inventoryUi.showToast('Watering Can empty — walk to the Forest Pond to refill!');
        }
      } else {
        inventoryUi.showToast(check.reason);
      }
    }
  };

  const computeFarmTarget = (mode: 'till' | 'water' | 'seed'): FarmActionValidation => {
    const facingVec =
      player.facing === 'SE'
        ? { dx: 1.05, dy: 0 }
        : player.facing === 'SW'
          ? { dx: 0, dy: 1.05 }
          : player.facing === 'NE'
            ? { dx: 0, dy: -1.05 }
            : { dx: -1.05, dy: 0 };
    const fallbackPos = tileToScreen(player.tx + facingVec.dx, player.ty + facingVec.dy, 0);
    const targetWorld = input.hasMouse ? camera.clientToWorld(input.mouseClientX, input.mouseClientY) : fallbackPos;
    return world.validateFarmAction(mode, targetWorld.x, targetWorld.y, player.tx, player.ty, buildings, farm);
  };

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
    if (activeScene === 'interior') return;
    const sel = inventory.getSelectedEntry();
    if (activeScene === 'cave') {
      if (sel?.def.toolKind === 'pickaxe') {
        player.triggerAction('tool', input);
      } else if (sel?.def.toolKind === 'sword') {
        player.triggerAction('attack', input);
      } else if (sel?.def.healAmount && sel.def.healAmount > 0) {
        eatItemFromSlot(inventory.selectedQuickbarIndex);
      }
      return;
    }
    if (
      sel?.def.toolKind === 'axe' ||
      sel?.def.toolKind === 'pickaxe' ||
      sel?.def.toolKind === 'hammer' ||
      sel?.def.toolKind === 'hoe' ||
      sel?.def.toolKind === 'watering_can'
    ) {
      player.triggerAction('tool', input);
      return;
    }
    if (sel?.def.toolKind === 'sword') {
      if (world.findBuildingToHammer(player.tx, player.ty, buildings)) {
        inventoryUi.showToast("Equip Builder's Hammer (Key 4) to build!");
      } else if (world.findChoppableInFront(player.tx, player.ty, player.facing)) {
        inventoryUi.showToast("Equip Woodsman's Axe (Key 1) to chop trees!");
      } else if (world.findMinableInFront(player.tx, player.ty, player.facing)) {
        inventoryUi.showToast('Equip Iron Pickaxe (Key 2) to mine rocks & iron ore!');
      }
      player.triggerAction('attack', input);
      return;
    }
    if (sel && isCropSeedItem(sel.stack.itemId)) {
      const check = lastFarmCheck ?? computeFarmTarget('seed');
      if (check.valid) {
        const res = farm.plantSeed(check.tileTx, check.tileTy, sel.stack.itemId);
        if (res.planted && res.cropDef) {
          inventory.removeFromSlot(inventory.selectedQuickbarIndex, 1);
          world.syncFarmVisuals(farm);
          const pos = tileToScreen(check.centerTx, check.centerTy, 0);
          player.spawnFarmBurst(pos.x, pos.y, 'seed');
          inventoryUi.showToast(
            currentSeason === 'winter'
              ? `Planted ${res.cropDef.name} (dormant until Spring!).`
              : `Planted ${res.cropDef.name}! Water it to speed up growth.`,
          );
          if (!inventory.getSelectedEntry()) {
            lastFarmCheck = null;
            lastFarmMode = null;
            world.updateFarmPreview(false, 'seed', 0, 0, player.tx, player.ty, buildings, farm);
          }
        }
      } else {
        inventoryUi.showToast(`Cannot plant here: ${check.reason}`);
      }
      return;
    }
    if (sel?.def.healAmount && sel.def.healAmount > 0) {
      eatItemFromSlot(inventory.selectedQuickbarIndex);
      return;
    }
    if (sel?.stack.itemId === 'storage_chest') {
      const facingVec =
        player.facing === 'SE'
          ? { dx: 1.15, dy: 0 }
          : player.facing === 'SW'
            ? { dx: 0, dy: 1.15 }
            : player.facing === 'NE'
              ? { dx: 0, dy: -1.15 }
              : { dx: -1.15, dy: 0 };
      const fallbackPos = tileToScreen(player.tx + facingVec.dx, player.ty + facingVec.dy, 0);
      const targetWorld = input.hasMouse ? camera.clientToWorld(input.mouseClientX, input.mouseClientY) : fallbackPos;
      const check =
        lastChestCheck ?? world.validateChestPlacement(targetWorld.x, targetWorld.y, player.tx, player.ty, buildings, farm);
      if (check.valid) {
        inventory.removeFromSlot(inventory.selectedQuickbarIndex, 1);
        const chest = storage.placeOverworldChest(check.tileTx, check.tileTy);
        world.syncStorageVisuals(storage);
        const pos = tileToScreen(chest.tx, chest.ty, 0);
        player.spawnBuildBurst(pos.x, pos.y - 6, false);
        saveWorldToSlot('autosave');
        inventoryUi.showToast(`Placed ${chest.label}! Walk up and press E to store items.`);
        if (!inventory.getSelectedEntry()) {
          lastChestCheck = null;
          world.updateChestPreview(false, 0, 0, player.tx, player.ty, buildings, farm);
        }
      } else {
        inventoryUi.showToast(`Cannot place chest: ${check.reason}`);
      }
      return;
    }
    if (sel?.stack.itemId === 'tree_sapling') {
      const facingVec =
        player.facing === 'SE'
          ? { dx: 1.25, dy: 0 }
          : player.facing === 'SW'
            ? { dx: 0, dy: 1.25 }
            : player.facing === 'NE'
              ? { dx: 0, dy: -1.25 }
              : { dx: -1.25, dy: 0 };
      const fallbackPos = tileToScreen(player.tx + facingVec.dx, player.ty + facingVec.dy, 0);
      const targetWorld = input.hasMouse
        ? camera.clientToWorld(input.mouseClientX, input.mouseClientY)
        : fallbackPos;
      const check =
        lastSaplingCheck ??
        world.validateSaplingPlanting(targetWorld.x, targetWorld.y, player.tx, player.ty, buildings);
      if (check.valid) {
        inventory.removeFromSlot(inventory.selectedQuickbarIndex, 1);
        const planted = world.plantSapling(check.centerTx, check.centerTy);
        player.spawnForageBurst(planted.worldX, planted.worldY, 'plant');
        inventoryUi.showToast('Planted a Tree Sapling — it will grow into a forest tree!');
        if (!inventory.getSelectedEntry()) {
          lastSaplingCheck = null;
          world.updateSaplingPreview(false, 0, 0, player.tx, player.ty, buildings);
        }
      } else {
        inventoryUi.showToast(`Cannot plant here: ${check.reason}`);
      }
      return;
    }
    // No action bound to this item (or empty slot): never trigger a fallback tool/axe swing!
    if (world.findBuildingToHammer(player.tx, player.ty, buildings)) {
      inventoryUi.showToast("Requires Builder's Hammer (Key 4) to build!");
    } else if (world.findChoppableInFront(player.tx, player.ty, player.facing)) {
      inventoryUi.showToast("Requires Woodsman's Axe (Key 1) to chop trees!");
    } else if (world.findMinableInFront(player.tx, player.ty, player.facing)) {
      inventoryUi.showToast('Requires Iron Pickaxe (Key 2) to mine rocks & iron ore!');
    }
  });
  input.onAction('dodge', () => {
    if (activeScene === 'overworld') player.triggerAction('dodge', input);
  });

  input.onAction('parry', () => {
    if (activeScene !== 'overworld') return;
    const sel = inventory.getSelectedEntry();
    if (sel?.def.toolKind === 'sword') {
      player.triggerParry();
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
    if (placementDefId && !input.uiBlocking) {
      placementFacing = placementFacing === 'SE' ? 'SW' : 'SE';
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
        !villageUi.isOpen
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
      !villageUi.isOpen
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
  input.onPress('KeyI', () => {
    if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
    else if (mapUi.isOpen) mapUi.setOpen(false);
    else if (villageUi.isOpen) villageUi.close();
    else if (storageUi.isOpen) storageUi.close();
    else if (craftingUi.isOpen) craftingUi.close();
    else if (buildingUi.isOpen) buildingUi.close();
    else if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
    else inventoryUi.toggle();
  });
  input.onPress('Tab', () => {
    if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
    else if (mapUi.isOpen) mapUi.setOpen(false);
    else if (villageUi.isOpen) villageUi.close();
    else if (storageUi.isOpen) storageUi.close();
    else if (craftingUi.isOpen) craftingUi.close();
    else if (buildingUi.isOpen) buildingUi.close();
    else if (buildMenuUi.isMenuOpen) buildMenuUi.setMenuOpen(false);
    else inventoryUi.toggle();
  });
  input.onPress('KeyB', () => {
    if (activeScene !== 'overworld' || isTransitioning || saveMenuUi.isOpen || storageUi.isOpen || craftingUi.isOpen || mapUi.isOpen || villageUi.isOpen) return;
    if (placementDefId) {
      exitPlacementMode();
      return;
    }
    buildMenuUi.toggleMenu();
  });
  input.onPress('Escape', () => {
    if (placementDefId) exitPlacementMode();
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
  if (startupSlot) {
    const startupSave = saveStorage.loadFromSlot(startupSlot);
    if (startupSave) {
      applyLoadedSave(startupSave, `Resumed ${slotDisplayName(startupSlot)}`);
    }
  }

  // Snap camera immediately onto player on first frame
  const startPos = player.screenPos;
  camera.follow(startPos.x, startPos.y - 10, 1, true);

  // Zoom cycle shortcuts (- / =) so keys 1–9 stay dedicated to the Minecraft-style Quickbar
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

    const activeWorld = activeScene === 'cave' && activeCave ? activeCave : activeScene === 'overworld' ? world : activeInterior;
    playerStats.update(dt);
    player.update(dt, input, activeWorld);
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
    const combatPaused = isTransitioning || saveMenuUi.isOpen || mapUi.isOpen || villageUi.isOpen || storageUi.isOpen;
    if (!combatPaused) {
      if (farm.update(dt, currentSeason, env.weather) && activeScene === 'overworld') {
        world.syncFarmVisuals(farm);
      }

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

      const ovStrikes = enemies.update(
        dt,
        ovPlayerTx,
        ovPlayerTy,
        activeScene === 'overworld' && !playerStats.isDead,
        (tx, ty, fromTx, fromTy) => world.resolveMovement(tx, ty, fromTx, fromTy),
        (tx, ty) => world.findSafeSpawnPosition(tx, ty),
        true,
      );
      if (activeScene === 'overworld') {
        for (const strike of ovStrikes) {
          if (player.isParrying()) {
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
          const moved = world.resolveMovement(tx, ty, fromTx, fromTy);
          return { x: moved.tx, y: moved.ty };
        },
        (tx, ty) => world.findSafeSpawnPosition(tx, ty),
      );
      for (const ev of villagerEvents) {
        const evPos = tileToScreen(ev.tx, ev.ty, 0);
        if (ev.type === 'visitor_arrived' && ev.message) {
          inventoryUi.showToast(ev.message);
        } else if (ev.type === 'hauled_material') {
          if (activeScene === 'overworld') player.spawnBuildBurst(evPos.x, evPos.y - 8, false);
          if (ev.message) inventoryUi.showToast(ev.message);
        } else if (ev.type === 'hammer_hit' || ev.type === 'build_complete') {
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
            }
          }
          if (activeScene === 'overworld') player.spawnBuildBurst(evPos.x, evPos.y - 12, ev.type === 'build_complete');
          if (ev.type === 'build_complete' && ev.message) {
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
    }

    if (activeScene === 'overworld') {
      world.streamTerrainForViewport(camera.x, camera.y, camera.viewportWidth, camera.viewportHeight, 2);
      const newlyDiscovered = mapState.updateExploration(player.tx, player.ty);
      for (const poi of newlyDiscovered) {
        inventoryUi.showToast(`Discovered: ${poi.name}! (Press M to view on World Map)`);
      }

      enemyRenderer.sync(enemies.enemies, elapsedSec, world.showDebugHitboxes, enemies.projectiles);
      villagerRenderer.sync(villagers.villagers, elapsedSec, world.showDebugHitboxes);

      pickups.update(dt, player.tx, player.ty, inventory, (label) => inventoryUi.showToast(label));
      player.updateShadowLight(env.shadowState);
      world.updateOcclusion(pPos.x, pPos.y, player.sprite.zIndex, dt);
      world.update(dt, env.emissiveStrength, elapsedSec, env.shadowState, pPos.x, pPos.y);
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
        } else if (selEntry?.stack.itemId === 'tree_sapling') {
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
        const nearVillager = !blocked && !nearPack ? villagers.findNearbyVillager(player.tx, player.ty) : null;
        const nearBanditGate =
          !blocked && !nearPack && !nearVillager ? world.findNearbyBanditGate(player.tx, player.ty) : null;
        const nearTaskBoard =
          !blocked && !nearPack && !nearVillager && !nearBanditGate ? world.findNearbyTaskBoard(player.tx, player.ty) : false;
        const nearCave =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearTaskBoard
            ? world.findNearbyCaveEntrance(player.tx, player.ty)
            : null;
        const nearDoor =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearTaskBoard && !nearCave
            ? world.findNearbyDoorway(player.tx, player.ty)
            : null;
        const nearBld = !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearTaskBoard ? world.findNearbyBuilding(player.tx, player.ty, buildings) : null;
        const nearInst = nearBld ? buildings.get(nearBld.id) : undefined;
        const nearChest =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearTaskBoard && !nearDoor && !nearInst ? world.findNearbyStorageChest(player.tx, player.ty, storage) : null;
        const nearCampfire =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearTaskBoard && !nearDoor && !nearInst && !nearChest ? world.findNearbyCampfire(player.tx, player.ty) : false;
        const nearHarvest =
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearTaskBoard && !nearDoor && !nearInst && !nearChest && !nearCampfire
            ? world.findHarvestableCropNearby(player.tx, player.ty, farm)
            : null;
        const canRefillPond =
          !blocked &&
          !nearPack &&
          !nearVillager &&
          !nearBanditGate &&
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
          !blocked && !nearPack && !nearVillager && !nearBanditGate && !nearTaskBoard && !nearDoor && !nearInst && !nearChest && !nearCampfire && !nearHarvest && !canRefillPond
            ? world.findForageableNearby(player.tx, player.ty)
            : null;

        if (nearPack) {
          const totalItems = nearPack.items.reduce((sum, s) => sum + s.count, 0);
          inventoryUi.setInteractPrompt(
            `Recover Dropped Pack (${totalItems} item${totalItems === 1 ? '' : 's'})`,
            () => recoverDroppedPack(nearPack),
          );
        } else if (nearVillager) {
          if (nearVillager.status === 'captive') {
            inventoryUi.setInteractPrompt(`Rescue Captive ${nearVillager.name}!`, () => handleContextInteract());
          } else if (nearVillager.status === 'visiting') {
            inventoryUi.setInteractPrompt(`Greet Traveler ${nearVillager.name}`, () => villageUi.openTalk(nearVillager.id));
          } else {
            inventoryUi.setInteractPrompt(`Talk to ${nearVillager.name}`, () => villageUi.openTalk(nearVillager.id));
          }
        } else if (nearBanditGate) {
          const isOpen = world.isGateOpen(nearBanditGate.id);
          inventoryUi.setInteractPrompt(
            isOpen ? `Close ${nearBanditGate.label}` : `Open ${nearBanditGate.label}`,
            () => handleContextInteract(),
          );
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
              : { key: 'U', label: 'Building Info', onClick: () => buildingUi.openFor(nearInst.id) },
          );
        } else if (nearInst) {
          if (nearInst.state === 'building') {
            inventoryUi.setInteractPrompt(
              `Inspect Build Site (${nearInst.workDone}/${nearInst.workRequired} Hammer Hits)`,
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
      const caveStrikes = activeCave.update(
        dt,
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
              ? `Permanent ${nearSeam.seam.label} Seam (Claimed — Villagers Mining)`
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

      // Explicit Interact (E) required to exit as well as enter (no accidental walk-out!)
      const nearProp =
        !isTransitioning && !inventoryUi.isOpen && !storageUi.isOpen && !saveMenuUi.isOpen
          ? activeInterior.findNearbyInteractable(player.tx, player.ty)
          : null;
      inventoryUi.setInteractPrompt(nearProp ? nearProp.label : null, nearProp ? handleContextInteract : undefined);
    }

    hud?.updateStatus(
      env.getFormattedTime(),
      player.tx,
      player.ty,
      player.z,
      player.facing,
      player.stateLabel,
    );
  });
}

bootstrap().catch((err) => {
  console.error('Failed to initialize FarmingVillage:', err);
});
