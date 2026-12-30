import type { Application, Container } from 'pixi.js';
import type { PixelCamera } from '../engine/camera';
import type { Season } from '../engine/palette';
import type { SaveStorage } from '../engine/saveStorage';
import type { BuildingManager } from '../sim/buildings';
import type { DefenseCombatSystem } from '../sim/defenseCombat';
import type { DiplomacyManager } from '../sim/diplomacy';
import type { EnemyManager } from '../sim/enemies';
import type { ExplorationManager } from '../sim/exploration';
import type { FestivalManager } from '../sim/festivals';
import type { FarmManager } from '../sim/farming';
import type { FishingManager } from '../sim/fishing';
import type { PlayerInventory } from '../sim/inventory';
import type { LivestockManager } from '../sim/livestock';
import type { DroppedPackRecord, PlayerStats } from '../sim/playerStats';
import type { RaidManager } from '../sim/raids';
import { SAVE_SCHEMA_VERSION, type SaveGameData, type SaveSlotId } from '../sim/saveSchema';
import { setTownCenter, type StorageManager } from '../sim/storage';
import type { VillagerManager } from '../sim/villagers';
import {
  createRandomWorldSeed,
  generateWorldBlueprint,
  WORLD_GEN_VERSION,
  type GeneratedWorldBlueprint,
  type WorldGenTuning,
  type WorldSizePreset,
} from '../sim/worldGen';
import type { WorldMapState } from '../sim/worldMapState';
import type { BuildingUi } from '../ui/buildingUi';
import type { BuildMenuUi } from '../ui/buildMenuUi';
import type { CraftingUi } from '../ui/craftingUi';
import type { DiplomacyUi } from '../ui/diplomacyUi';
import type { PrototypeHud } from '../ui/hud';
import type { InventoryUi } from '../ui/inventoryUi';
import type { MapUi } from '../ui/mapUi';
import type { SaveMenuUi } from '../ui/saveMenuUi';
import type { SkillTreeUi } from '../ui/skillTreeUi';
import type { StorageUi } from '../ui/storageUi';
import type { VillageUi } from '../ui/villageUi';
import type { DiplomacyRenderer } from '../world/diplomacyRenderer';
import type { EnemyRenderer } from '../world/enemyRenderer';
import type { FishingRenderer } from '../world/fishingRenderer';
import type { LivestockRenderer } from '../world/livestockRenderer';
import type { EnvironmentSystem } from '../world/environment';
import type { InteriorScene } from '../world/interiorScene';
import type { PickupSystem } from '../world/pickups';
import type { Player } from '../world/player';
import type { VillagerRenderer } from '../world/villagerRenderer';
import type { WorldMap } from '../world/worldMap';
import type { ActiveSceneKind, SceneController } from './sceneController';

export interface SaveControllerDeps {
  app: Application;
  world: WorldMap;
  interiors: Map<string, InteriorScene>;
  overworldRoot: Container;
  interiorRoot: Container;
  caveRoot: Container;
  weatherLayer: Container;
  env: EnvironmentSystem;
  player: Player;
  camera: PixelCamera;
  inventory: PlayerInventory;
  playerStats: PlayerStats;
  enemies: EnemyManager;
  enemyRenderer: EnemyRenderer;
  villagers: VillagerManager;
  villagerRenderer: VillagerRenderer;
  diplomacy: DiplomacyManager;
  diplomacyRenderer: DiplomacyRenderer;
  livestock: LivestockManager;
  livestockRenderer: LivestockRenderer;
  fishing: FishingManager;
  fishingRenderer: FishingRenderer;
  exploration?: ExplorationManager;
  festivals?: FestivalManager;
  festivalRenderer?: import('../world/festivalRenderer').FestivalRenderer;
  festivalUi?: import('../ui/festivalUi').FestivalUi;
  raids: RaidManager;
  defenseCombat: DefenseCombatSystem;
  buildings: BuildingManager;
  farm: FarmManager;
  storage: StorageManager;
  mapState: WorldMapState;
  pickups: PickupSystem;
  saveStorage: SaveStorage;
  scenes: SceneController;
  hud: () => PrototypeHud | null;
  inventoryUi: InventoryUi;
  buildingUi: BuildingUi;
  buildMenuUi: BuildMenuUi;
  storageUi: StorageUi;
  craftingUi: CraftingUi;
  mapUi: MapUi;
  villageUi: VillageUi;
  diplomacyUi: DiplomacyUi;
  livestockUi?: import('../ui/livestockUi').LivestockUi;
  skillTreeUi?: SkillTreeUi;
  getSaveMenuUi: () => SaveMenuUi;
  registerStarterBuildings: () => void;
  exitPlacementMode: () => void;
  isPlacementActive: () => boolean;
  clearPreviewCaches: () => void;
  getCurrentSeason: () => Season;
  setCurrentSeason: (s: Season) => void;
  getCurrentBlueprint: () => GeneratedWorldBlueprint;
  setCurrentBlueprint: (bp: GeneratedWorldBlueprint) => void;
  getTotalPlayTimeSec: () => number;
  setTotalPlayTimeSec: (s: number) => void;
  setAutoSaveTimer: (t: number) => void;
  getDroppedPacks: () => DroppedPackRecord[];
  setDroppedPacks: (packs: DroppedPackRecord[]) => void;
  setNextDroppedPackId: (id: number) => void;
  getActiveScene: () => ActiveSceneKind;
  setActiveScene: (s: ActiveSceneKind) => void;
  getActiveDoorway: () => { buildingId: string } | null;
  setActiveDoorway: (d: import('../world/worldMap').BuildingDoorway | null) => void;
  getActiveCave: () => import('../world/caveScene').CaveScene | null;
  setActiveCave: (c: import('../world/caveScene').CaveScene | null) => void;
  getActiveInterior: () => InteriorScene;
  setActiveInterior: (i: InteriorScene) => void;
}

export function createSaveController(deps: SaveControllerDeps) {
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

  const buildSaveData = (slotId: SaveSlotId): SaveGameData => {
    const activeScene = deps.getActiveScene();
    const activeCave = deps.getActiveCave();
    const activeDoorway = deps.getActiveDoorway();
    const currentBlueprint = deps.getCurrentBlueprint();
    const currentSeason = deps.getCurrentSeason();

    return {
      version: SAVE_SCHEMA_VERSION,
      meta: {
        slotId,
        name: slotDisplayName(slotId),
        savedAtIso: new Date().toISOString(),
        season: currentSeason,
        timeLabel: deps.env.getFormattedTime(),
        locationLabel:
          activeScene === 'cave' && activeCave
            ? activeCave.entrance.name
            : activeScene === 'interior'
              ? deps.getActiveInterior().def.name
              : 'Forest Camp',
        buildingCount: deps.buildings.getAll().length,
        playTimeSec: deps.getTotalPlayTimeSec(),
        version: SAVE_SCHEMA_VERSION,
        worldSeed: currentBlueprint.seed,
      },
      environment: {
        season: currentSeason,
        timeHours: deps.env.timeHours,
        autoCycle: deps.env.autoCycle,
        weather: deps.env.weather,
      },
      world: {
        ...deps.world.serializeWorldState(
          deps.buildings,
          deps.farm,
          deps.storage,
          deps.getDroppedPacks(),
          deps.enemies,
          deps.mapState,
          deps.villagers,
        ),
        raids: deps.raids.serialize(),
        diplomacy: deps.diplomacy.serialize(),
        livestock: deps.livestock.serialize(),
        fishing: deps.fishing.serialize(),
        exploration: deps.exploration?.serialize(),
        festivals: deps.festivals?.serialize(),
        worldSizePreset: currentBlueprint.sizePreset,
        worldGenTuning: currentBlueprint.tuning,
        caves: deps.scenes.serializeAllCaves(),
      },
      buildings: deps.buildings.serialize(),
      players: {
        'local-player': {
          id: 'local-player',
          tx: deps.player.tx,
          ty: deps.player.ty,
          facing: deps.player.facing,
          scene: activeScene,
          interiorBuildingId: activeScene === 'interior' ? activeDoorway?.buildingId : undefined,
          caveId: activeScene === 'cave' ? activeCave?.entrance.id : undefined,
          hp: deps.playerStats.hp,
          maxHp: deps.playerStats.maxHp,
          level: deps.playerStats.level,
          xp: deps.playerStats.xp,
          skillPoints: deps.playerStats.skillPoints,
          bonusAttackPower: deps.playerStats.bonusAttackPower,
          skillRanks: deps.playerStats.serializeSkillRanks(),
          equippedArmor: deps.playerStats.equippedArmor,
          coins: deps.playerStats.coins,
          ownedHouseId: deps.villagers.getPlayerHomeId(deps.buildings) ?? undefined,
          inventory: deps.inventory.serialize(),
        },
      },
      pickups: deps.pickups.serialize(),
    };
  };

  const saveWorldToSlot = (slotId: SaveSlotId, toastMsg?: string): boolean => {
    const ok = deps.saveStorage.saveToSlot(slotId, buildSaveData(slotId));
    if (ok) {
      deps.setAutoSaveTimer(0);
      if (toastMsg) deps.inventoryUi.showToast(toastMsg);
    } else {
      deps.inventoryUi.showToast('Save failed — browser storage may be full.');
    }
    return ok;
  };

  const applyLoadedSave = (data: SaveGameData, toastMsg?: string): void => {
    if (deps.isPlacementActive()) deps.exitPlacementMode();
    if (deps.inventoryUi.isOpen) deps.inventoryUi.setOpen(false);
    if (deps.buildingUi.isOpen) deps.buildingUi.close();
    if (deps.buildMenuUi.isMenuOpen) deps.buildMenuUi.setMenuOpen(false);
    const saveMenuUi = deps.getSaveMenuUi();
    if (saveMenuUi.isOpen) saveMenuUi.setOpen(false);
    if (deps.storageUi.isOpen) deps.storageUi.close();
    if (deps.craftingUi.isOpen) deps.craftingUi.close();
    if (deps.mapUi.isOpen) deps.mapUi.setOpen(false);
    if (deps.villageUi.isOpen) deps.villageUi.close();
    if (deps.diplomacyUi.isOpen) deps.diplomacyUi.close();
    if (deps.livestockUi?.isOpen) deps.livestockUi.close();
    if (deps.festivalUi?.isOpen) deps.festivalUi.close();
    if (deps.skillTreeUi?.isOpen) deps.skillTreeUi.close();
    deps.clearPreviewCaches();

    deps.setCurrentSeason(data.environment.season);
    deps.setTotalPlayTimeSec(data.meta.playTimeSec);
    deps.setAutoSaveTimer(0);

    deps.env.restoreState(data.environment.timeHours, data.environment.autoCycle, data.environment.weather);
    deps.hud()?.setActiveSeason(data.environment.season);
    deps.hud()?.setActiveTime(deps.env.getClosestTimePreset(), deps.env.daySpeed);
    deps.hud()?.setActiveWeather(deps.env.weather);

    const savedMapW = data.world.mapWidth ?? 56;
    const isLegacySmallMap = savedMapW < deps.world.width;
    const isPreProceduralSave = !data.world.worldSeed || (data.world.worldGenVersion ?? 0) < WORLD_GEN_VERSION;
    const shift = isLegacySmallMap ? Math.round((deps.world.width - savedMapW) / 2) : 0;

    const loadedSeed = data.world.worldSeed ?? data.meta.worldSeed ?? 'HIGHLAND-CLASSIC';
    const loadedPreset: WorldSizePreset = data.world.worldSizePreset ?? 'standard';
    const bp = generateWorldBlueprint(loadedSeed, loadedPreset, data.world.worldGenTuning);
    setTownCenter(bp.centerTx, bp.centerTy);
    deps.mapState.resize(bp.width, bp.height);
    deps.setCurrentBlueprint(bp);
    deps.enemies.setSpawnSpecs(bp.enemySpawns);
    deps.villagers.setCaptiveSpawns(bp.captiveSpawns);
    deps.mapState.setPois(bp.pois);

    if (isLegacySmallMap || isPreProceduralSave) {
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
            v.tx = bp.captiveSpawn.tx;
            v.ty = bp.captiveSpawn.ty;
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

    deps.buildings.deserialize(data.buildings);
    deps.farm.deserialize(data.world.farming);
    deps.storage.deserialize(data.world.storage);
    deps.storage.seedBanditLootChests(bp.lootChests);
    if (isLegacySmallMap || isPreProceduralSave) {
      deps.enemies.resetToInitialSpawns(bp.enemySpawns);
    } else {
      deps.enemies.deserialize(data.world.enemies);
    }
    deps.villagers.deserialize(data.world.villagers);
    deps.villagers.ensureWorldCaptivesPresent();
    const pStatePre = data.players['local-player'] ?? Object.values(data.players)[0];
    if (!deps.villagers.playerFamily.homeBuildingId && pStatePre?.ownedHouseId) {
      deps.villagers.playerFamily.homeBuildingId = pStatePre.ownedHouseId;
    }
    deps.playerStats.setHearthBlessingActive(deps.villagers.isHearthBlessingActive());
    const loadedSpouse = deps.villagers.getPlayerSpouse();
    deps.hud()?.updateFamilyStatus(
      loadedSpouse?.name ?? null,
      deps.villagers.playerFamily.spouseFollowing,
      deps.villagers.playerFamily.hearthBlessingTimerSec,
    );
    deps.diplomacy.setCities(bp.neighborCities);
    if (isLegacySmallMap || isPreProceduralSave) {
      deps.diplomacy.reset(bp.neighborCities, bp.ocean);
      deps.livestock.reset(bp.wildAnimalSpawns);
      deps.fishing.rebuildWaterSpots(bp.waterBodies, bp.seedHash);
      deps.fishing.deserialize(undefined);
      deps.raids.reset();
    } else {
      deps.diplomacy.setOcean(bp.ocean);
      deps.diplomacy.deserialize(data.world.diplomacy);
      // Keep diplomacy discovery synced with already-revealed city POIs from saved World Map
      for (const spec of bp.neighborCities) {
        if (deps.mapState.isPoiDiscovered(`poi-city-${spec.id}`)) {
          deps.diplomacy.discoverCity(spec.id, 'player');
        }
      }
      deps.livestock.deserialize(data.world.livestock, deps.storage, bp.wildAnimalSpawns);
      deps.fishing.rebuildWaterSpots(bp.waterBodies, bp.seedHash);
      deps.fishing.deserialize(data.world.fishing);
      deps.raids.deserialize(data.world.raids);
    }
    deps.player.mounted = Boolean(deps.livestock.getMountedHorse());
    deps.player.boating = Boolean(deps.fishing.getBoardedBoat());
    deps.defenseCombat.clear();
    deps.hud()?.updateRaidBanner(deps.raids.getHudSnapshot(deps.enemies));
    const nextPacks = (data.world.droppedPacks ?? []).map((dp) => ({
      id: dp.id,
      tx: dp.tx + shift,
      ty: dp.ty + shift,
      items: dp.items.map((s) => ({ itemId: s.itemId, count: s.count })),
    }));
    deps.setDroppedPacks(nextPacks);
    deps.setNextDroppedPackId(Math.max(1, nextPacks.length + 1));

    deps.world.resetAndRestoreWorld(
      isLegacySmallMap || isPreProceduralSave ? null : data.world,
      data.environment.season,
      deps.buildings,
      deps.farm,
      deps.storage,
      nextPacks,
      bp,
    );
    if (deps.exploration) {
      deps.exploration.deserialize(isLegacySmallMap || isPreProceduralSave ? undefined : data.world.exploration);
      for (const wsId of deps.exploration.attunedWaystoneIds) {
        deps.world.setWaystoneVisualActive(wsId);
      }
    }
    deps.enemyRenderer.reattachToLayer(deps.world.objectLayer);
    deps.villagerRenderer.reattachToLayer(deps.world.objectLayer);
    deps.diplomacyRenderer.reattachToLayer(deps.world.objectLayer);
    deps.livestockRenderer.reattachToLayer(deps.world.objectLayer);
    deps.fishingRenderer.reattachToLayer(deps.world.objectLayer);
    deps.festivalRenderer?.reattachToLayer(deps.world.objectLayer, deps.world.glowLayer);
    if (deps.festivals) {
      if (isLegacySmallMap || isPreProceduralSave) {
        deps.festivals.startFestival(data.environment.season, bp.centerTx, bp.centerTy, (tx, ty) =>
          deps.world.findSafeSpawnPosition(tx, ty),
        );
      } else {
        deps.festivals.deserialize(data.world.festivals);
      }
    }
    deps.enemies.sanitizePositions((tx, ty) => deps.world.findSafeSpawnPosition(tx, ty));
    deps.villagers.sanitizePositions((tx, ty) => deps.world.findSafeSpawnPosition(tx, ty));
    deps.livestock.sanitizePositions((tx, ty) => deps.world.findSafeSpawnPosition(tx, ty));
    deps.pickups.restore(isLegacySmallMap || isPreProceduralSave ? [] : data.pickups);

    const pState = data.players['local-player'] ?? Object.values(data.players)[0];
    if (isLegacySmallMap || isPreProceduralSave) {
      deps.mapState.reset(
        pState.scene === 'overworld' ? pState.tx : 89.2,
        pState.scene === 'overworld' ? pState.ty : 90.2,
        bp.pois,
      );
    } else {
      deps.mapState.deserialize(
        data.world.mapDiscovery,
        pState.scene === 'overworld' ? pState.tx : 89.2,
        pState.scene === 'overworld' ? pState.ty : 90.2,
      );
    }
    deps.playerStats.restore(
      pState.hp,
      pState.maxHp,
      pState.level,
      pState.xp,
      pState.skillPoints,
      pState.bonusAttackPower,
      pState.skillRanks,
      pState.equippedArmor,
      pState.coins,
    );
    deps.inventory.deserialize(pState.inventory);
    const grantedFarmGear = deps.inventory.ensureStarterFarmingGear();

    deps.scenes.clearAllCaveScenes();
    if (!isLegacySmallMap && !isPreProceduralSave && data.world.caves) {
      for (const [cid, cState] of Object.entries(data.world.caves)) {
        deps.scenes.setSavedCaveDelta(cid, cState);
      }
    }

    const targetCaveEnt =
      pState.scene === 'cave' && pState.caveId ? bp.caveEntrances.find((c) => c.id === pState.caveId) : undefined;
    const targetDoor =
      pState.scene === 'interior' && pState.interiorBuildingId
        ? deps.world.doorways.find((d) => d.buildingId === pState.interiorBuildingId)
        : undefined;
    const targetInterior = targetDoor ? deps.interiors.get(targetDoor.interiorId) : undefined;

    if (targetCaveEnt) {
      const caveScene = deps.scenes.getOrCreateCaveScene(targetCaveEnt);
      deps.setActiveScene('cave');
      deps.setActiveDoorway(null);
      deps.setActiveCave(caveScene);
      deps.overworldRoot.visible = false;
      deps.world.glowLayer.visible = false;
      deps.interiorRoot.visible = false;
      for (const scene of deps.interiors.values()) {
        scene.root.visible = false;
        scene.glowLayer.visible = false;
      }
      deps.caveRoot.visible = true;
      caveScene.root.visible = true;
      caveScene.glowLayer.visible = true;
      deps.weatherLayer.visible = false;
      deps.app.renderer.background.color = 0x14161a;
      deps.player.shadowSprite.visible = false;
      caveScene.objectLayer.addChild(deps.player.sprite);
      caveScene.root.addChild(deps.player.vfxLayer);
      const safeCavePos = caveScene.findSafeSpawnPosition(pState.tx, pState.ty);
      deps.player.teleportTo(safeCavePos.tx, safeCavePos.ty, pState.facing);
      deps.camera.setWorldBounds(caveScene.cameraBounds);
      deps.hud()?.setLocation(targetCaveEnt.name);
    } else if (targetDoor && targetInterior) {
      deps.setActiveScene('interior');
      deps.setActiveDoorway(targetDoor);
      deps.setActiveCave(null);
      deps.setActiveInterior(targetInterior);
      deps.overworldRoot.visible = false;
      deps.world.glowLayer.visible = false;
      deps.caveRoot.visible = false;
      deps.interiorRoot.visible = true;
      for (const scene of deps.interiors.values()) {
        const isCur = scene === targetInterior;
        scene.root.visible = isCur;
        scene.glowLayer.visible = isCur;
      }
      deps.weatherLayer.visible = false;
      deps.app.renderer.background.color = 0x16181d;
      deps.player.shadowSprite.visible = false;
      targetInterior.objectLayer.addChild(deps.player.sprite);
      targetInterior.root.addChild(deps.player.vfxLayer);
      deps.player.teleportTo(pState.tx, pState.ty, pState.facing);
      deps.camera.setWorldBounds(targetInterior.cameraBounds);
      deps.hud()?.setLocation(targetInterior.def.name);
    } else {
      deps.scenes.showOverworldImmediate();
      deps.world.syncFarmVisuals(deps.farm);
      deps.player.teleportTo(pState.tx, pState.ty, pState.facing);
      deps.camera.setWorldBounds(deps.world.cameraBounds);
      deps.hud()?.setLocation('Forest Camp');
    }

    const pPos = deps.player.screenPos;
    deps.camera.follow(pPos.x, pPos.y - 10, 1, true);
    deps.inventoryUi.setInteractPrompt(null);
    if (grantedFarmGear) {
      deps.inventoryUi.showToast(
        toastMsg ? `${toastMsg} · Added starter Garden Hoe, Watering Can & Seeds!` : 'Added starter farming tools & seeds!',
      );
    } else if (toastMsg) {
      deps.inventoryUi.showToast(toastMsg);
    }
  };

  const resetToNewWorld = (
    customSeed?: string,
    sizePreset: WorldSizePreset = 'standard',
    tuning?: WorldGenTuning,
  ): void => {
    if (deps.isPlacementActive()) deps.exitPlacementMode();
    if (deps.storageUi.isOpen) deps.storageUi.close();
    if (deps.craftingUi.isOpen) deps.craftingUi.close();
    if (deps.mapUi.isOpen) deps.mapUi.setOpen(false);
    if (deps.villageUi.isOpen) deps.villageUi.close();
    if (deps.diplomacyUi.isOpen) deps.diplomacyUi.close();
    if (deps.livestockUi?.isOpen) deps.livestockUi.close();
    if (deps.festivalUi?.isOpen) deps.festivalUi.close();
    if (deps.skillTreeUi?.isOpen) deps.skillTreeUi.close();
    deps.clearPreviewCaches();
    deps.saveStorage.clearMostRecentPointer();
    deps.setTotalPlayTimeSec(0);
    deps.setAutoSaveTimer(0);
    deps.setCurrentSeason('summer');
    deps.env.setDaySpeed(1);
    deps.env.restoreState(9.5, true, 'clear');
    deps.hud()?.setActiveSeason('summer');
    deps.hud()?.setActiveTime('auto', 1);
    deps.hud()?.setActiveWeather('clear');

    const bp = generateWorldBlueprint(customSeed ?? createRandomWorldSeed(), sizePreset, tuning);
    setTownCenter(bp.centerTx, bp.centerTy);
    deps.mapState.resize(bp.width, bp.height);
    deps.setCurrentBlueprint(bp);

    deps.inventory.resetToStarterLoadout();
    deps.playerStats.reset();
    deps.hud()?.updateFamilyStatus(null, false, 0);
    deps.enemies.resetToInitialSpawns(bp.enemySpawns);
    deps.villagers.setCaptiveSpawns(bp.captiveSpawns);
    deps.villagers.reset();
    deps.diplomacy.reset(bp.neighborCities, bp.ocean);
    deps.livestock.reset(bp.wildAnimalSpawns);
    deps.fishing.rebuildWaterSpots(bp.waterBodies, bp.seedHash);
    deps.fishing.deserialize(undefined);
    deps.exploration?.reset();
    deps.player.mounted = false;
    deps.player.boating = false;
    deps.raids.reset();
    deps.defenseCombat.clear();
    deps.hud()?.updateRaidBanner(deps.raids.getHudSnapshot(deps.enemies));
    deps.setDroppedPacks([]);
    deps.setNextDroppedPackId(1);
    deps.buildings.clearAll();
    deps.registerStarterBuildings();
    deps.farm.clearAll();
    deps.storage.clearAll();
    deps.storage.seedBanditLootChests(bp.lootChests);
    deps.mapState.reset(bp.centerTx - 0.8, bp.centerTy + 0.2, bp.pois);
    deps.pickups.clearAll();
    deps.world.resetAndRestoreWorld(null, 'summer', deps.buildings, deps.farm, deps.storage, [], bp);
    deps.enemyRenderer.reattachToLayer(deps.world.objectLayer);
    deps.villagerRenderer.reattachToLayer(deps.world.objectLayer);
    deps.diplomacyRenderer.reattachToLayer(deps.world.objectLayer);
    deps.livestockRenderer.reattachToLayer(deps.world.objectLayer);
    deps.fishingRenderer.reattachToLayer(deps.world.objectLayer);
    deps.festivalRenderer?.reattachToLayer(deps.world.objectLayer, deps.world.glowLayer);
    deps.festivals?.startFestival('summer', bp.centerTx, bp.centerTy, (tx, ty) =>
      deps.world.findSafeSpawnPosition(tx, ty),
    );
    deps.enemies.sanitizePositions((tx, ty) => deps.world.findSafeSpawnPosition(tx, ty));
    deps.villagers.sanitizePositions((tx, ty) => deps.world.findSafeSpawnPosition(tx, ty));
    deps.livestock.sanitizePositions((tx, ty) => deps.world.findSafeSpawnPosition(tx, ty));

    deps.scenes.clearAllCaveScenes();
    deps.scenes.showOverworldImmediate();
    deps.player.teleportTo(bp.centerTx - 0.8, bp.centerTy + 0.2, 'SE');
    deps.camera.setWorldBounds(deps.world.cameraBounds);
    const pPos = deps.player.screenPos;
    deps.camera.follow(pPos.x, pPos.y - 10, 1, true);
    deps.hud()?.setLocation('Forest Camp');
    deps.inventoryUi.setInteractPrompt(null);
    deps.inventoryUi.showToast(`Generated ${sizePreset.toUpperCase()} Highland world · Seed: ${bp.seed}`);
  };

  return { slotDisplayName, buildSaveData, saveWorldToSlot, applyLoadedSave, resetToNewWorld };
}
