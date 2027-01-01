import { getSwordVisualTierForItem } from '../art/playerSprites';
import type { PixelCamera } from '../engine/camera';
import type { InputManager } from '../engine/input';
import { tileToScreen } from '../engine/iso';
import type { Season } from '../engine/palette';
import {
  BUILDING_DEFS,
  getActiveGranaryCount,
  getDockChestId,
  getGranaryChestId,
  getMarketChestId,
  isLivestockShelter,
  isPointOnActiveDock,
  type BuildingManager,
} from '../sim/buildings';
import type { DiplomacyManager } from '../sim/diplomacy';
import type { ExplorationManager } from '../sim/exploration';
import type { FestivalManager } from '../sim/festivals';
import { isCropSeedItem, WATERING_CAN_MAX_CHARGES, type FarmManager } from '../sim/farming';
import { MAX_FISHING_CAST_RANGE, type FishingManager } from '../sim/fishing';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef } from '../sim/items';
import { isFeedItemForSpecies, LIVESTOCK_DEFS, type LivestockManager } from '../sim/livestock';
import type { DroppedPackRecord, PlayerStats } from '../sim/playerStats';
import type { StorageManager } from '../sim/storage';
import type { VillagerManager } from '../sim/villagers';
import type { BuildingUi } from '../ui/buildingUi';
import type { CraftingUi } from '../ui/craftingUi';
import type { DiplomacyUi } from '../ui/diplomacyUi';
import type { InventoryUi } from '../ui/inventoryUi';
import type { MapUi } from '../ui/mapUi';
import type { SaveMenuUi } from '../ui/saveMenuUi';
import type { StorageUi } from '../ui/storageUi';
import type { VillageUi } from '../ui/villageUi';
import type { CaveScene } from '../world/caveScene';
import type { EnvironmentSystem } from '../world/environment';
import type { InteriorScene } from '../world/interiorScene';
import type { PickupSystem } from '../world/pickups';
import type { Player } from '../world/player';
import type { FarmActionValidation, SaplingValidation, WorldMap } from '../world/worldMap';
import type { ActiveSceneKind, SceneController } from './sceneController';

export interface InteractionControllerDeps {
  world: WorldMap;
  player: Player;
  input: InputManager;
  camera: PixelCamera;
  env: EnvironmentSystem;
  inventory: PlayerInventory;
  playerStats: PlayerStats;
  buildings: BuildingManager;
  farm: FarmManager;
  storage: StorageManager;
  villagers: VillagerManager;
  diplomacy: DiplomacyManager;
  livestock?: LivestockManager;
  fishing: FishingManager;
  exploration?: ExplorationManager;
  festivals?: FestivalManager;
  festivalRenderer?: import('../world/festivalRenderer').FestivalRenderer;
  festivalUi?: { isOpen: boolean; open: () => void };
  pickups: PickupSystem;
  scenes: SceneController;
  inventoryUi: InventoryUi;
  buildingUi: BuildingUi;
  storageUi: StorageUi;
  craftingUi: CraftingUi;
  mapUi: MapUi;
  saveMenuUi: () => SaveMenuUi;
  villageUi: VillageUi;
  diplomacyUi: DiplomacyUi;
  livestockUi?: { isOpen: boolean; open: () => void };
  eatItemFromSlot: (slotIdx: number) => boolean;
  equipArmorFromSlot?: (slotIdx: number) => boolean;
  recoverDroppedPack: (pack: DroppedPackRecord) => void;
  setSeason: (season: Season) => void;
  saveAutosave: () => void;
  getCurrentSeason: () => Season;
  getActiveScene: () => ActiveSceneKind;
  getActiveDoorway: () => { buildingId: string } | null;
  getActiveCave: () => CaveScene | null;
  getActiveInterior: () => InteriorScene;
  getIsTransitioning: () => boolean;
  getDroppedPacks: () => DroppedPackRecord[];
  getLastFarmCheck: () => FarmActionValidation | null;
  clearLastFarmCheck: () => void;
  getLastChestCheck: () => SaplingValidation | null;
  clearLastChestCheck: () => void;
  getLastSaplingCheck: () => SaplingValidation | null;
  clearLastSaplingCheck: () => void;
}

export function createInteractionController(deps: InteractionControllerDeps) {
  const computeFarmTarget = (mode: 'till' | 'water' | 'seed'): FarmActionValidation => {
    const facingVec =
      deps.player.facing === 'SE'
        ? { dx: 1.05, dy: 0 }
        : deps.player.facing === 'SW'
          ? { dx: 0, dy: 1.05 }
          : deps.player.facing === 'NE'
            ? { dx: 0, dy: -1.05 }
            : { dx: -1.05, dy: 0 };
    const fallbackPos = tileToScreen(deps.player.tx + facingVec.dx, deps.player.ty + facingVec.dy, 0);
    const targetWorld = deps.input.hasMouse
      ? deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY)
      : fallbackPos;
    return deps.world.validateFarmAction(
      mode,
      targetWorld.x,
      targetWorld.y,
      deps.player.tx,
      deps.player.ty,
      deps.buildings,
      deps.farm,
    );
  };

  const handleContextInteract = () => {
    if (
      deps.getIsTransitioning() ||
      deps.buildingUi.isOpen ||
      deps.storageUi.isOpen ||
      deps.craftingUi.isOpen ||
      deps.mapUi.isOpen ||
      deps.saveMenuUi().isOpen ||
      deps.villageUi.isOpen ||
      deps.diplomacyUi.isOpen ||
      deps.livestockUi?.isOpen ||
      deps.festivalUi?.isOpen
    ) {
      return;
    }
    const activeScene = deps.getActiveScene();
    const activeCave = deps.getActiveCave();

    if (activeScene === 'overworld') {
      if (deps.fishing.session?.phase === 'biting') {
        deps.fishing.onReelInputPressed();
        return;
      }
      const nearPack = deps.world.findNearbyDroppedPack(deps.player.tx, deps.player.ty, deps.getDroppedPacks());
      if (nearPack) {
        deps.recoverDroppedPack(nearPack);
        return;
      }
      if (deps.festivals && deps.festivalRenderer?.getInteractTarget(deps.festivals, deps.player.tx, deps.player.ty)) {
        deps.festivalUi?.open();
        return;
      }
      const nearCaravan = deps.diplomacy.findNearbyCaravan(deps.player.tx, deps.player.ty);
      if (nearCaravan) {
        deps.diplomacyUi.openForCity(nearCaravan.cityId, nearCaravan.id);
        return;
      }
      const nearEnvoy = deps.diplomacy.findNearbyEnvoy(deps.player.tx, deps.player.ty);
      if (nearEnvoy) {
        deps.diplomacyUi.openForCity(nearEnvoy.id);
        return;
      }
      const nearVillager = deps.villagers.findNearbyVillager(deps.player.tx, deps.player.ty);
      if (nearVillager) {
        if (nearVillager.status === 'captive') {
          const res = deps.villagers.rescueCaptive(nearVillager.id);
          if (res.rescued && res.villager) {
            const vPos = tileToScreen(res.villager.tx, res.villager.ty, deps.world.getElevationAt(res.villager.tx, res.villager.ty));
            deps.player.spawnFarmBurst(vPos.x, vPos.y - 12, 'harvest');
            const lvl = deps.playerStats.addXp(res.xpReward);
            deps.player.spawnWorldNumber(vPos.x, vPos.y - 46, `+${res.xpReward} XP`, 0xb0d676);
            if (lvl.leveledUp) deps.player.triggerLevelUpFeedback(lvl.newLevel);
            deps.saveAutosave();
            const pron = res.villager.gender === 'male' ? 'He' : 'She';
            deps.inventoryUi.showToast(
              `Rescued ${res.villager.name}! ${pron} joined your village and is heading back to camp (+${res.xpReward} XP)!`,
            );
          }
          return;
        }
        deps.villageUi.openTalk(nearVillager.id);
        return;
      }
      const nearAnimal = deps.livestock?.findNearbyAnimal(deps.player.tx, deps.player.ty);
      if (nearAnimal && deps.livestock) {
        const def = LIVESTOCK_DEFS[nearAnimal.species];
        const sel = deps.inventory.getSelectedEntry();
    if (deps.fishing.session) {
      const res = deps.fishing.onReelInputPressed();
      if (res.earlyPull && res.message) {
        deps.inventoryUi.showToast(res.message);
      }
      return;
    }
    if (sel?.def.toolKind === 'fishing_rod') {
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1 }
              : { dx: -1, dy: 0 };
      let castTx: number | null = null;
      let castTy: number | null = null;
      if (deps.input.hasMouse) {
        const targetWorld = deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY);
        if (deps.world.isPointOverWater(targetWorld.x, targetWorld.y)) {
          const wb = deps.world.blueprint;
          const tileX = (targetWorld.x / 48 + targetWorld.y / 24);
          const tileY = (targetWorld.y / 24 - targetWorld.x / 48);
          if (Math.hypot(tileX - deps.player.tx, tileY - deps.player.ty) <= MAX_FISHING_CAST_RANGE) {
            const ws = deps.world.sampleWaterAtTile(tileX, tileY);
            if (ws.inWater && wb.waterBodies.length > 0) {
              castTx = tileX;
              castTy = tileY;
            }
          }
        }
      }
      if (castTx === null || castTy === null) {
        for (const dist of [1.6, 2.2, 2.9, 3.6]) {
          const ptx = deps.player.tx + facingVec.dx * dist;
          const pty = deps.player.ty + facingVec.dy * dist;
          if (deps.world.sampleWaterAtTile(ptx, pty).inWater) {
            castTx = ptx;
            castTy = pty;
            break;
          }
        }
      }
      if (castTx === null || castTy === null) {
        deps.inventoryUi.showToast('Aim at Pond or Lake water to cast your Fishing Rod!');
        return;
      }
      const dockInst = isPointOnActiveDock(deps.player.tx, deps.player.ty, deps.buildings);
      const castRes = deps.fishing.startCast({
        rodItemId: sel.stack.itemId,
        fishPower: sel.def.fishPower ?? 1,
        bobberTx: castTx,
        bobberTy: castTy,
        waterBodies: deps.world.blueprint.waterBodies,
        seedHash: deps.world.blueprint.seedHash,
        onDock: Boolean(dockInst),
        dockTier: dockInst?.tier ?? 0,
        inBoat: deps.player.boating,
        season: deps.getCurrentSeason(),
        isRaining: deps.env.weather === 'rain',
      });
      if (castRes.ok) {
        deps.player.triggerAction('tool', deps.input, 'fishing_cast');
        if (deps.getCurrentSeason() === 'winter') {
          deps.inventoryUi.showToast('Cast through winter ice — fish bite a little slower in Winter!');
        }
      } else if (castRes.reason) {
        deps.inventoryUi.showToast(castRes.reason);
      }
      return;
    }
    if (sel?.stack.itemId === 'wooden_rowboat') {
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1.9, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1.9 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1.9 }
              : { dx: -1.9, dy: 0 };
      const fallbackPos = tileToScreen(deps.player.tx + facingVec.dx, deps.player.ty + facingVec.dy, 0);
      const targetWorld = deps.input.hasMouse
        ? deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY)
        : fallbackPos;
      let check = deps.world.validateBoatLaunch(targetWorld.x, targetWorld.y, deps.player.tx, deps.player.ty);
      if (!check.valid) {
        check = deps.world.validateBoatLaunch(fallbackPos.x, fallbackPos.y, deps.player.tx, deps.player.ty);
      }
      if (check.valid) {
        deps.inventory.removeFromSlot(deps.inventory.selectedQuickbarIndex, 1);
        const boat = deps.fishing.launchBoat(check.tx, check.ty, check.waterBodyId, deps.player.facing);
        const bPos = tileToScreen(check.tx, check.ty, 0);
        deps.player.spawnFarmBurst(bPos.x, bPos.y, 'water');
        deps.saveAutosave();
        deps.inventoryUi.showToast(`Launched ${boat.name}! Press E nearby to board.`);
      } else {
        deps.inventoryUi.showToast(`Cannot launch boat: ${check.reason}`);
      }
      return;
    }
        if (nearAnimal.isWild) {
          if (sel && isFeedItemForSpecies(sel.stack.itemId, nearAnimal.species)) {
            const res = deps.livestock.tameWildAnimal(nearAnimal.id, sel.stack.itemId, deps.buildings, deps.storage);
            if (res.ok) {
              deps.inventory.removeFromSlot(deps.inventory.selectedQuickbarIndex, 1);
              const aPos = tileToScreen(nearAnimal.tx, nearAnimal.ty, 0);
              deps.player.spawnFarmBurst(aPos.x, aPos.y - 8, 'harvest');
              deps.saveAutosave();
            }
            deps.inventoryUi.showToast(res.message);
          } else {
            const feedNames = def.feeds.map((fid) => getItemDef(fid).name).join(' / ');
            deps.inventoryUi.showToast(`Select ${feedNames} on your Quickbar to tame this ${def.label}!`);
          }
          return;
        }
        if (nearAnimal.produceReady && def.produceItem) {
          const got = deps.livestock.collectProduce(nearAnimal.id);
          if (got) {
            const left = deps.inventory.addItem(got.itemId, got.count);
            if (left > 0) deps.pickups.spawnDrop(got.itemId, left, nearAnimal.tx, nearAnimal.ty);
            const aPos = tileToScreen(nearAnimal.tx, nearAnimal.ty, 0);
            deps.player.spawnFarmBurst(aPos.x, aPos.y - 8, 'harvest');
            deps.inventoryUi.showToast(`Collected ${got.count}× ${getItemDef(got.itemId).name} from ${nearAnimal.name}!`);
            return;
          }
        }
        if (sel && isFeedItemForSpecies(sel.stack.itemId, nearAnimal.species)) {
          deps.inventory.removeFromSlot(deps.inventory.selectedQuickbarIndex, 1);
          deps.livestock.feedAnimal(nearAnimal.id, 20);
          deps.inventoryUi.showToast(`Fed ${nearAnimal.name} with ${sel.def.name}! (+Happiness)`);
          return;
        }
        if (nearAnimal.species === 'donkey' && def.hasSaddlebag) {
          const bagId = deps.livestock.ensureSaddlebagChest(nearAnimal, deps.storage);
          if (bagId) {
            deps.storageUi.openFor(bagId);
            return;
          }
        }
        if (def.canRide && nearAnimal.lifeStage === 'adult') {
          const res = deps.livestock.mountHorse(nearAnimal.id);
          if (res.ok) {
            deps.player.mounted = true;
            deps.inventoryUi.showToast(`Mounted ${nearAnimal.name}! Press Q to dismount.`);
          } else if (res.reason) {
            deps.inventoryUi.showToast(res.reason);
          }
          return;
        }
        deps.livestockUi?.open();
        return;
      }
      const nearGate = deps.world.findNearbyBanditGate(deps.player.tx, deps.player.ty);
      if (nearGate) {
        const opened = deps.world.toggleGate(nearGate.id);
        const gPos = tileToScreen(nearGate.tx, nearGate.ty, 0);
        deps.player.spawnBuildBurst(gPos.x, gPos.y - 16, false);
        deps.inventoryUi.showToast(
          opened ? `Swung open the ${nearGate.label}!` : `Barred the ${nearGate.label} shut!`,
        );
        return;
      }
      const nearPlayerGate = deps.world.findNearbyPlayerGate(deps.player.tx, deps.player.ty, deps.buildings);
      if (nearPlayerGate) {
        const opened = deps.buildings.togglePlayerGate(nearPlayerGate.id);
        if (opened !== null) {
          deps.world.syncBuildingVisual(nearPlayerGate, deps.buildings);
          const gPos = tileToScreen(nearPlayerGate.tx, nearPlayerGate.ty, 0);
          const gName = deps.buildings.getCurrentTierDef(nearPlayerGate).name;
          deps.player.spawnBuildBurst(gPos.x, gPos.y - 12, false);
          deps.inventoryUi.showToast(
            opened ? `Swung open your ${gName}!` : `Barred your ${gName} shut against raiders!`,
          );
          return;
        }
      }
      if (deps.world.findNearbyTaskBoard(deps.player.tx, deps.player.ty)) {
        deps.villageUi.openBoard();
        return;
      }
      const nearCave = deps.world.findNearbyCaveEntrance(deps.player.tx, deps.player.ty);
      if (nearCave) {
        deps.scenes.enterCave(nearCave);
        return;
      }
      const door = deps.world.findNearbyDoorway(deps.player.tx, deps.player.ty);
      if (door) {
        deps.scenes.enterBuilding(door);
        return;
      }
      const nearBoat = !deps.player.boating ? deps.fishing.findNearbyBoat(deps.player.tx, deps.player.ty) : null;
      if (nearBoat) {
        if (deps.livestock?.getMountedHorse()) {
          deps.livestock.dismountHorse();
          deps.player.mounted = false;
        }
        if (deps.fishing.session) deps.fishing.cancelFishing();
        deps.fishing.boardBoat(nearBoat.id);
        deps.player.boating = true;
        deps.player.teleportTo(nearBoat.tx, nearBoat.ty, nearBoat.facing);
        deps.saveAutosave();
        deps.inventoryUi.showToast(`Boarded ${nearBoat.name}! Row across the waters · [Q] Disembark`);
        return;
      }
      if (deps.exploration) {
        // 1. Ancient Recipe Shrine discovery
        for (const shrine of deps.world.blueprint.shrines) {
          if (Math.hypot(deps.player.tx - shrine.tx, deps.player.ty - shrine.ty) <= 2.6) {
            const res = deps.exploration.discoverShrine(shrine);
            const sp = tileToScreen(shrine.tx, shrine.ty, deps.world.getElevationAt(shrine.tx, shrine.ty));
            if (res.newlyDiscovered) {
              deps.player.spawnFarmBurst(sp.x, sp.y - 26, 'harvest');
              const lvl = deps.playerStats.addXp(75);
              deps.player.spawnWorldNumber(sp.x, sp.y - 54, '+75 XP', 0x92c8c8);
              if (lvl.leveledUp) deps.player.triggerLevelUpFeedback(lvl.newLevel);
              deps.saveAutosave();
              deps.inventoryUi.showToast(`Shrine Discovered: ${shrine.name}! Unlocked lost recipe "${shrine.recipeId.replace(/_/g, ' ')}"!`);
            } else {
              deps.inventoryUi.showToast(`${shrine.name} — recipe already unlocked.`);
            }
            return;
          }
        }
        // 2. Wild Waystone attunement or Fast-Travel map prompt
        for (const ws of deps.world.blueprint.wildWaystones) {
          if (Math.hypot(deps.player.tx - ws.tx, deps.player.ty - ws.ty) <= 2.5) {
            if (!deps.exploration.isWaystoneAttuned(ws.id)) {
              deps.exploration.attuneWaystone(ws.id);
              deps.world.setWaystoneVisualActive(ws.id);
              const sp = tileToScreen(ws.tx, ws.ty, deps.world.getElevationAt(ws.tx, ws.ty));
              deps.player.spawnFarmBurst(sp.x, sp.y - 28, 'harvest');
              const lvl = deps.playerStats.addXp(40);
              deps.player.spawnWorldNumber(sp.x, sp.y - 54, '+40 XP', 0x92c8c8);
              if (lvl.leveledUp) deps.player.triggerLevelUpFeedback(lvl.newLevel);
              deps.saveAutosave();
              deps.inventoryUi.showToast(`Attuned ${ws.name}! Click glowing Waystones on Map [M] to Fast Travel.`);
            } else {
              deps.mapUi.setOpen(true);
              deps.inventoryUi.showToast('Click any glowing attuned Waystone on the Map to Fast Travel!');
            }
            return;
          }
        }
      }
      const nearBld = deps.world.findNearbyBuilding(deps.player.tx, deps.player.ty, deps.buildings);
      if (nearBld) {
        const inst = deps.buildings.get(nearBld.id);
        if (inst?.defId === 'waystone' && inst.state === 'active') {
          deps.mapUi.setOpen(true);
          deps.inventoryUi.showToast('Village Waystone — click any glowing Waystone on the Map to Fast Travel!');
          return;
        }
        if (inst?.defId === 'beehive' && inst.state === 'active' && deps.exploration) {
          const collected = deps.exploration.collectBeehiveHoney(inst.id);
          if (collected > 0) {
            const leftover = deps.inventory.addItem('wild_honey', collected);
            const sp = tileToScreen(inst.tx, inst.ty, deps.world.getElevationAt(inst.tx, inst.ty));
            deps.player.spawnFarmBurst(sp.x, sp.y - 16, 'harvest');
            deps.player.spawnWorldNumber(sp.x, sp.y - 36, `+${collected} Honey`, 0xeab444);
            if (leftover > 0) deps.pickups.spawnDrop('wild_honey', leftover, inst.tx, inst.ty + 0.5);
            deps.inventoryUi.showToast(`Harvested ${collected}× Wild Highland Honey!`);
            return;
          }
          if (deps.getCurrentSeason() === 'winter') {
            deps.inventoryUi.showToast('Bees are hibernating safely through Winter.');
            return;
          }
        }
        if (inst?.defId === 'lake_dock' && inst.tier >= 2 && inst.state === 'active') {
          const chest = deps.storage.ensureBuiltInChest(
            getDockChestId(inst.id),
            'Harbor Pier Tackle Crate',
            inst.tx + 1.5,
            inst.ty + 1.0,
          );
          deps.storageUi.openFor(chest.id);
          return;
        }
        if (inst?.defId === 'workbench' && inst.state === 'active' && inst.tier >= 1) {
          deps.craftingUi.openStation('workbench');
          return;
        }
        if (inst?.defId === 'blacksmith_forge' && inst.state === 'active' && inst.tier >= 1) {
          deps.craftingUi.openStation('forge');
          return;
        }
        if (inst?.defId === 'infirmary' && inst.state === 'active' && inst.tier >= 1) {
          deps.craftingUi.openStation('infirmary', inst.id);
          return;
        }
        if (inst?.defId === 'granary' && inst.state === 'active' && inst.tier >= 1) {
          const chest = deps.storage.ensureBuiltInChest(
            getGranaryChestId(inst.id),
            'Village Granary Vault',
            inst.tx + 1.5,
            inst.ty + 1.5,
          );
          deps.storageUi.openFor(chest.id);
          return;
        }
        if (inst?.defId === 'market_chest' && inst.state === 'active' && inst.tier >= 1) {
          const chest = deps.storage.ensureBuiltInChest(
            getMarketChestId(inst.id),
            'Market Depot Chest',
            inst.tx + 1.0,
            inst.ty + 1.0,
          );
          deps.storageUi.openFor(chest.id);
          return;
        }
        if (inst?.defId === 'trade_cart' && inst.state === 'active' && inst.tier >= 1) {
          if (deps.diplomacy.isCartInUse(inst.id)) {
            deps.inventoryUi.showToast('This Trade Cart is currently out on a Trade Route!');
            return;
          }
        }
        if (inst && isLivestockShelter(inst.defId) && inst.state === 'active' && inst.tier >= 1 && deps.livestockUi) {
          deps.livestockUi.open();
          return;
        }
        deps.buildingUi.openFor(nearBld.id);
        return;
      }
      const nearChest = deps.world.findNearbyStorageChest(deps.player.tx, deps.player.ty, deps.storage);
      if (nearChest) {
        deps.storageUi.openFor(nearChest.id);
        return;
      }
      if (deps.world.findNearbyCampfire(deps.player.tx, deps.player.ty)) {
        deps.craftingUi.openStation('campfire');
        return;
      }
      const ripeCrop = deps.world.findHarvestableCropNearby(deps.player.tx, deps.player.ty, deps.farm);
      if (ripeCrop) {
        const granaryBonus = getActiveGranaryCount(deps.buildings) > 0 ? 1 : 0;
        const skillBonus = deps.playerStats.getSkillBonuses().bonusHarvestProduce;
        const res = deps.farm.harvestPlot(ripeCrop.tileTx, ripeCrop.tileTy, granaryBonus + skillBonus);
        if (res.harvested && res.cropDef) {
          deps.world.syncFarmVisuals(deps.farm);
          const pos = tileToScreen(ripeCrop.tileTx + 0.5, ripeCrop.tileTy + 0.5, 0);
          deps.player.spawnFarmBurst(pos.x, pos.y - 6, 'harvest');
          for (const drop of res.drops) {
            deps.pickups.spawnDrop(drop.itemId, drop.count, ripeCrop.tileTx + 0.5, ripeCrop.tileTy + 0.5);
          }
          deps.inventoryUi.showToast(`Harvested ${res.cropDef.name}! Collect your produce & seeds.`);
          return;
        }
      }
      const selEntry = deps.inventory.getSelectedEntry();
      if (
        selEntry?.def.toolKind === 'watering_can' &&
        deps.farm.waterCharges < WATERING_CAN_MAX_CHARGES &&
        deps.world.isNearPondShore(deps.player.tx, deps.player.ty)
      ) {
        if (deps.farm.refillWateringCan()) {
          const pPos = deps.player.screenPos;
          deps.player.spawnFarmBurst(pPos.x, pPos.y - 4, 'water');
          deps.inventoryUi.showToast(`Refilled Watering Can (${WATERING_CAN_MAX_CHARGES}/${WATERING_CAN_MAX_CHARGES})!`);
          return;
        }
      }
      const forage = deps.world.findForageableNearby(deps.player.tx, deps.player.ty);
      if (forage) {
        const res = deps.world.forageTarget(forage);
        const burstKind =
          res.kind === 'berryBush' || res.kind === 'appleTree' || res.kind === 'pearTree' ? 'berries' : 'mushroom';
        deps.player.spawnForageBurst(res.hitWorldX, res.hitWorldY, burstKind);
        for (const drop of res.drops) {
          deps.pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
        }
        deps.inventoryUi.showToast(
          res.kind === 'berryBush'
            ? 'Foraged Wild Berries! The bush will regrow over time.'
            : 'Foraged Woodland Mushrooms!',
        );
      }
      return;
    }

    if (activeScene === 'cave' && activeCave) {
      if (activeCave.isNearExitArch(deps.player.tx, deps.player.ty)) {
        deps.scenes.exitCave();
        return;
      }
      const nearSeam = activeCave.findNearbyPermanentSeam(deps.player.tx, deps.player.ty);
      if (nearSeam) {
        if (!nearSeam.claimed && activeCave.claimPermanentSeam()) {
          deps.villagers.registerClaimedCaveSeam({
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
          deps.player.spawnBuildBurst(sPos.x, sPos.y - 12, true);
          deps.saveAutosave();
          deps.inventoryUi.showToast(
            `Claimed Permanent ${nearSeam.seam.label} Seam! Villagers with Cave Mining enabled will haul ores back to Town.`,
          );
        } else {
          deps.inventoryUi.showToast(
            `Permanent ${nearSeam.seam.label} Seam is claimed — villagers travel here automatically to mine!`,
          );
        }
        return;
      }
      const caveChest = activeCave.findNearbyChest(deps.player.tx, deps.player.ty);
      if (caveChest) deps.storageUi.openFor(caveChest.id);
      return;
    }

    const activeInterior = deps.getActiveInterior();
    const nearResident = activeInterior.findNearbyResident(deps.player.tx, deps.player.ty);
    if (nearResident) {
      deps.villageUi.openTalk(nearResident.id);
      return;
    }
    const nearby = activeInterior.findNearbyInteractable(deps.player.tx, deps.player.ty);
    if (!nearby) return;
    const activeDoorway = deps.getActiveDoorway();
    const isInPlayerFamilyHome = Boolean(
      activeDoorway && activeDoorway.buildingId === deps.villagers.getPlayerHomeId(deps.buildings),
    );
    const hasSpouse = deps.villagers.getPlayerSpouse() !== null;
    if (nearby.action === 'exit') {
      deps.scenes.exitBuilding();
    } else if (nearby.action === 'open_pack') {
      deps.inventoryUi.setOpen(true);
    } else if (nearby.action === 'open_chest') {
      const chestId = `interior-${activeDoorway?.buildingId ?? activeInterior.def.id}-chest`;
      const chest = deps.storage.ensureBuiltInChest(chestId, `${activeInterior.def.name} Chest`);
      deps.storageUi.openFor(chest.id);
    } else if (nearby.action === 'inspect_hearth') {
      if (isInPlayerFamilyHome && hasSpouse && deps.villagers.grantHearthsideBlessing()) {
        deps.playerStats.setHearthBlessingActive(true);
        const restored = deps.playerStats.heal(25);
        deps.player.triggerHealFeedback(restored > 0 ? restored : 1);
        deps.inventoryUi.showToast(
          'Hearthside Blessing! (+2 ATK, +15% XP & gentle HP regen for 5 min beside your family hearth!)',
        );
      } else {
        deps.inventoryUi.showToast('A warm stone hearth crackling softly inside your Highland home.');
      }
    } else if (nearby.action === 'inspect_bed') {
      let blessed = false;
      if (isInPlayerFamilyHome && hasSpouse && deps.villagers.grantHearthsideBlessing()) {
        deps.playerStats.setHearthBlessingActive(true);
        blessed = true;
      }
      if (deps.playerStats.isFullHp) {
        deps.inventoryUi.showToast(
          blessed
            ? 'Feeling refreshed & blessed by your family hearth! (+2 ATK, +15% XP, HP regen)'
            : 'Already feeling rested at full health!',
        );
      } else {
        const restored = deps.playerStats.fullHeal();
        deps.player.triggerHealFeedback(restored);
        deps.inventoryUi.showToast(
          blessed
            ? `Rested soundly — restored +${restored} HP & granted Hearthside Blessing!`
            : `Rested soundly — restored +${restored} HP!`,
        );
      }
    }
  };

  const handleToolImpact = () => {
    if (deps.player.activeToolKind === 'fishing_cast') return;
    const activeScene = deps.getActiveScene();
    const activeCave = deps.getActiveCave();
    if (activeScene === 'cave' && activeCave) {
      const sel = deps.inventory.getSelectedEntry();
    if (deps.fishing.session) {
      const res = deps.fishing.onReelInputPressed();
      if (res.earlyPull && res.message) {
        deps.inventoryUi.showToast(res.message);
      }
      return;
    }
    if (sel?.def.toolKind === 'fishing_rod') {
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1 }
              : { dx: -1, dy: 0 };
      let castTx: number | null = null;
      let castTy: number | null = null;
      if (deps.input.hasMouse) {
        const targetWorld = deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY);
        if (deps.world.isPointOverWater(targetWorld.x, targetWorld.y)) {
          const wb = deps.world.blueprint;
          const tileX = (targetWorld.x / 48 + targetWorld.y / 24);
          const tileY = (targetWorld.y / 24 - targetWorld.x / 48);
          if (Math.hypot(tileX - deps.player.tx, tileY - deps.player.ty) <= MAX_FISHING_CAST_RANGE) {
            const ws = deps.world.sampleWaterAtTile(tileX, tileY);
            if (ws.inWater && wb.waterBodies.length > 0) {
              castTx = tileX;
              castTy = tileY;
            }
          }
        }
      }
      if (castTx === null || castTy === null) {
        for (const dist of [1.6, 2.2, 2.9, 3.6]) {
          const ptx = deps.player.tx + facingVec.dx * dist;
          const pty = deps.player.ty + facingVec.dy * dist;
          if (deps.world.sampleWaterAtTile(ptx, pty).inWater) {
            castTx = ptx;
            castTy = pty;
            break;
          }
        }
      }
      if (castTx === null || castTy === null) {
        deps.inventoryUi.showToast('Aim at Pond or Lake water to cast your Fishing Rod!');
        return;
      }
      const dockInst = isPointOnActiveDock(deps.player.tx, deps.player.ty, deps.buildings);
      const castRes = deps.fishing.startCast({
        rodItemId: sel.stack.itemId,
        fishPower: sel.def.fishPower ?? 1,
        bobberTx: castTx,
        bobberTy: castTy,
        waterBodies: deps.world.blueprint.waterBodies,
        seedHash: deps.world.blueprint.seedHash,
        onDock: Boolean(dockInst),
        dockTier: dockInst?.tier ?? 0,
        inBoat: deps.player.boating,
        season: deps.getCurrentSeason(),
        isRaining: deps.env.weather === 'rain',
      });
      if (castRes.ok) {
        deps.player.triggerAction('tool', deps.input, 'fishing_cast');
        if (deps.getCurrentSeason() === 'winter') {
          deps.inventoryUi.showToast('Cast through winter ice — fish bite a little slower in Winter!');
        }
      } else if (castRes.reason) {
        deps.inventoryUi.showToast(castRes.reason);
      }
      return;
    }
    if (sel?.stack.itemId === 'wooden_rowboat') {
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1.9, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1.9 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1.9 }
              : { dx: -1.9, dy: 0 };
      const fallbackPos = tileToScreen(deps.player.tx + facingVec.dx, deps.player.ty + facingVec.dy, 0);
      const targetWorld = deps.input.hasMouse
        ? deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY)
        : fallbackPos;
      let check = deps.world.validateBoatLaunch(targetWorld.x, targetWorld.y, deps.player.tx, deps.player.ty);
      if (!check.valid) {
        check = deps.world.validateBoatLaunch(fallbackPos.x, fallbackPos.y, deps.player.tx, deps.player.ty);
      }
      if (check.valid) {
        deps.inventory.removeFromSlot(deps.inventory.selectedQuickbarIndex, 1);
        const boat = deps.fishing.launchBoat(check.tx, check.ty, check.waterBodyId, deps.player.facing);
        const bPos = tileToScreen(check.tx, check.ty, 0);
        deps.player.spawnFarmBurst(bPos.x, bPos.y, 'water');
        deps.saveAutosave();
        deps.inventoryUi.showToast(`Launched ${boat.name}! Press E nearby to board.`);
      } else {
        deps.inventoryUi.showToast(`Cannot launch boat: ${check.reason}`);
      }
      return;
    }
      if (sel?.def.toolKind === 'pickaxe') {
        const rock = activeCave.findMinableInFront(deps.player.tx, deps.player.ty, deps.player.facing);
        if (rock) {
          const minePower = (sel.def.minePower ?? 1) + deps.playerStats.getSkillBonuses().bonusGatherPower;
          const res = activeCave.mineTarget(rock, minePower);
          deps.player.spawnMineBurst(res.hitWorldX, res.hitWorldY, res.shattered, res.oreKind !== 'ironOreNode');
          deps.player.triggerHitstop(res.shattered ? 0.045 : 0.028);
          deps.camera.addShake(res.shattered ? 2.3 : 1.2, res.shattered ? 0.14 : 0.08);
          if (res.isPermanentSeam) {
            if (res.drops.length > 0) {
              for (const drop of res.drops) {
                activeCave.pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
              }
              deps.inventoryUi.showToast('Extracted rare ore from the Permanent Seam (recharges in 6s)!');
            } else {
              deps.inventoryUi.showToast('Permanent Seam is recharging — try again in a few seconds!');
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
            deps.inventoryUi.showToast(label);
          }
        }
      }
      return;
    }
    if (activeScene !== 'overworld') return;

    const sel = deps.inventory.getSelectedEntry();
    if (deps.fishing.session) {
      const res = deps.fishing.onReelInputPressed();
      if (res.earlyPull && res.message) {
        deps.inventoryUi.showToast(res.message);
      }
      return;
    }
    if (sel?.def.toolKind === 'fishing_rod') {
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1 }
              : { dx: -1, dy: 0 };
      let castTx: number | null = null;
      let castTy: number | null = null;
      if (deps.input.hasMouse) {
        const targetWorld = deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY);
        if (deps.world.isPointOverWater(targetWorld.x, targetWorld.y)) {
          const wb = deps.world.blueprint;
          const tileX = (targetWorld.x / 48 + targetWorld.y / 24);
          const tileY = (targetWorld.y / 24 - targetWorld.x / 48);
          if (Math.hypot(tileX - deps.player.tx, tileY - deps.player.ty) <= MAX_FISHING_CAST_RANGE) {
            const ws = deps.world.sampleWaterAtTile(tileX, tileY);
            if (ws.inWater && wb.waterBodies.length > 0) {
              castTx = tileX;
              castTy = tileY;
            }
          }
        }
      }
      if (castTx === null || castTy === null) {
        for (const dist of [1.6, 2.2, 2.9, 3.6]) {
          const ptx = deps.player.tx + facingVec.dx * dist;
          const pty = deps.player.ty + facingVec.dy * dist;
          if (deps.world.sampleWaterAtTile(ptx, pty).inWater) {
            castTx = ptx;
            castTy = pty;
            break;
          }
        }
      }
      if (castTx === null || castTy === null) {
        deps.inventoryUi.showToast('Aim at Pond or Lake water to cast your Fishing Rod!');
        return;
      }
      const dockInst = isPointOnActiveDock(deps.player.tx, deps.player.ty, deps.buildings);
      const castRes = deps.fishing.startCast({
        rodItemId: sel.stack.itemId,
        fishPower: sel.def.fishPower ?? 1,
        bobberTx: castTx,
        bobberTy: castTy,
        waterBodies: deps.world.blueprint.waterBodies,
        seedHash: deps.world.blueprint.seedHash,
        onDock: Boolean(dockInst),
        dockTier: dockInst?.tier ?? 0,
        inBoat: deps.player.boating,
        season: deps.getCurrentSeason(),
        isRaining: deps.env.weather === 'rain',
      });
      if (castRes.ok) {
        deps.player.triggerAction('tool', deps.input, 'fishing_cast');
        if (deps.getCurrentSeason() === 'winter') {
          deps.inventoryUi.showToast('Cast through winter ice — fish bite a little slower in Winter!');
        }
      } else if (castRes.reason) {
        deps.inventoryUi.showToast(castRes.reason);
      }
      return;
    }
    if (sel?.stack.itemId === 'wooden_rowboat') {
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1.9, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1.9 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1.9 }
              : { dx: -1.9, dy: 0 };
      const fallbackPos = tileToScreen(deps.player.tx + facingVec.dx, deps.player.ty + facingVec.dy, 0);
      const targetWorld = deps.input.hasMouse
        ? deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY)
        : fallbackPos;
      let check = deps.world.validateBoatLaunch(targetWorld.x, targetWorld.y, deps.player.tx, deps.player.ty);
      if (!check.valid) {
        check = deps.world.validateBoatLaunch(fallbackPos.x, fallbackPos.y, deps.player.tx, deps.player.ty);
      }
      if (check.valid) {
        deps.inventory.removeFromSlot(deps.inventory.selectedQuickbarIndex, 1);
        const boat = deps.fishing.launchBoat(check.tx, check.ty, check.waterBodyId, deps.player.facing);
        const bPos = tileToScreen(check.tx, check.ty, 0);
        deps.player.spawnFarmBurst(bPos.x, bPos.y, 'water');
        deps.saveAutosave();
        deps.inventoryUi.showToast(`Launched ${boat.name}! Press E nearby to board.`);
      } else {
        deps.inventoryUi.showToast(`Cannot launch boat: ${check.reason}`);
      }
      return;
    }
    if (sel?.def.toolKind === 'hammer') {
      const site = deps.world.findBuildingToHammer(deps.player.tx, deps.player.ty, deps.buildings);
      if (site) {
        if (site.isRepair) {
          const buildPower = (sel.def.buildPower ?? 1) + deps.playerStats.getSkillBonuses().bonusBuildPower;
          const rep = deps.buildings.applyRepairHit(site.id, buildPower);
          if (rep.applied) {
            deps.world.shakeBuilding(site.id);
            deps.player.spawnBuildBurst(site.hitX, site.hitY, rep.fullyRepaired);
            deps.player.triggerHitstop(rep.fullyRepaired ? 0.045 : 0.024);
            deps.camera.addShake(rep.fullyRepaired ? 2.2 : 1.0, rep.fullyRepaired ? 0.14 : 0.07);
            const inst = deps.buildings.get(site.id);
            if (inst) {
              deps.world.syncBuildingVisual(inst, deps.buildings);
              const bName = deps.buildings.getCurrentTierDef(inst).name;
              if (rep.fullyRepaired) {
                deps.saveAutosave();
                deps.inventoryUi.showToast(`Repaired ${bName} back to full strength (${rep.hp}/${rep.maxHp} HP)!`);
              } else {
                deps.inventoryUi.showToast(`Repairing ${bName}... (${rep.hp}/${rep.maxHp} HP)`);
              }
            }
          }
          return;
        }
        const buildPower = (sel.def.buildPower ?? 1) + deps.playerStats.getSkillBonuses().bonusBuildPower;
        const outcome = deps.buildings.applyHammerHit(site.id, buildPower);
        if (outcome.applied) {
          deps.world.shakeBuilding(site.id);
          deps.player.spawnBuildBurst(site.hitX, site.hitY, outcome.completed);
          deps.player.triggerHitstop(outcome.completed ? 0.045 : 0.024);
          deps.camera.addShake(outcome.completed ? 2.2 : 1.0, outcome.completed ? 0.14 : 0.07);
          const inst = deps.buildings.get(site.id);
          if (inst) {
            const needsTerrainRebake = deps.world.syncBuildingVisual(inst, deps.buildings);
            if (needsTerrainRebake) deps.setSeason(deps.getCurrentSeason());
          }
          if (outcome.completed) {
            deps.villagers.sanitizePositions((tx, ty) => deps.world.findSafeSpawnPosition(tx, ty));
            if (inst?.defId === 'small_house') {
              deps.villagers.notifyHousingBuilt();
              deps.inventoryUi.showToast(
                `Construction Complete! ${outcome.newTierName} built (+2 Villager Beds — a traveler will arrive soon)!`,
              );
            } else {
              deps.inventoryUi.showToast(`Construction Complete! ${outcome.newTierName} built!`);
            }
            deps.saveAutosave();
          } else {
            deps.inventoryUi.showToast(`Building... (${outcome.workDone} / ${outcome.workRequired} hits)`);
          }
        }
      } else {
        const nearBld = deps.world.findNearbyBuilding(deps.player.tx, deps.player.ty, deps.buildings);
        const nearInst = nearBld ? deps.buildings.get(nearBld.id) : undefined;
        if (nearInst && deps.buildings.getNextTierDef(nearInst)) {
          deps.inventoryUi.showToast('Open the Building UI to supply materials & Start Build before hammering!');
        } else if (nearInst && BUILDING_DEFS[nearInst.defId].category === 'defense') {
          deps.inventoryUi.showToast('Structure is at full HP — no repairs needed.');
        }
      }
      return;
    }

    if (sel?.def.toolKind === 'axe') {
      const tree = deps.world.findChoppableInFront(deps.player.tx, deps.player.ty, deps.player.facing);
      if (tree) {
        const chopPower = (sel.def.chopPower ?? 1) + deps.playerStats.getSkillBonuses().bonusGatherPower;
        const res = deps.world.chopTarget(tree, chopPower);
        deps.player.spawnChopBurst(res.hitWorldX, res.hitWorldY, res.felled);
        deps.player.triggerHitstop(res.felled ? 0.045 : 0.026);
        deps.camera.addShake(res.felled ? 2.2 : 1.1, res.felled ? 0.14 : 0.08);
        if (res.felled) {
          for (const drop of res.drops) {
            deps.pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
          }
          if (res.clearedKind === 'treeStump') deps.inventoryUi.showToast('Stump cleared! (+1 Timber Log)');
          else if (res.clearedKind === 'fallenLog') {
            deps.inventoryUi.showToast('Fallen log cleared! Collect Timber Logs & Woodland Mushroom.');
          } else if (res.clearedKind === 'berryBush') {
            deps.inventoryUi.showToast('Berry bush cleared! Collect Wild Berries & Timber Log.');
          } else if (res.clearedKind === 'berryBushEmpty') {
            deps.inventoryUi.showToast('Bush cleared! (+1 Timber Log)');
          } else if (res.clearedKind === 'plantedSapling') {
            deps.inventoryUi.showToast('Sapling uprooted! (+1 Tree Sapling)');
          } else if (res.clearedKind === 'youngTree') {
            deps.inventoryUi.showToast('Young tree cleared! Collect Timber Log & Tree Sapling.');
          } else {
            deps.inventoryUi.showToast('Tree felled! Collect the Timber Logs & Sapling.');
          }
        }
      } else if (deps.world.findBuildingToHammer(deps.player.tx, deps.player.ty, deps.buildings)) {
        deps.inventoryUi.showToast("Equip Builder's Hammer (Key 4) to build!");
      } else if (deps.world.findMinableInFront(deps.player.tx, deps.player.ty, deps.player.facing)) {
        deps.inventoryUi.showToast('Equip Iron Pickaxe (Key 2) to mine rocks & iron ore!');
      }
      return;
    }

    if (sel?.def.toolKind === 'pickaxe') {
      const rock = deps.world.findMinableInFront(deps.player.tx, deps.player.ty, deps.player.facing);
      if (rock) {
        const minePower = (sel.def.minePower ?? 1) + deps.playerStats.getSkillBonuses().bonusGatherPower;
        const res = deps.world.mineTarget(rock, minePower);
        deps.player.spawnMineBurst(res.hitWorldX, res.hitWorldY, res.shattered, res.isIron);
        deps.player.triggerHitstop(res.shattered ? 0.045 : 0.028);
        deps.camera.addShake(res.shattered ? 2.3 : 1.2, res.shattered ? 0.14 : 0.08);
        if (res.shattered) {
          for (const drop of res.drops) {
            deps.pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
          }
          deps.inventoryUi.showToast(
            res.isIron
              ? 'Iron deposit mined! Collect Raw Iron Ore & Stone.'
              : 'Boulder broken! Collect the Highland Stone.',
          );
        }
      } else if (deps.world.findBuildingToHammer(deps.player.tx, deps.player.ty, deps.buildings)) {
        deps.inventoryUi.showToast("Equip Builder's Hammer (Key 4) to build!");
      } else if (deps.world.findChoppableInFront(deps.player.tx, deps.player.ty, deps.player.facing)) {
        deps.inventoryUi.showToast("Equip Woodsman's Axe (Key 1) to chop trees!");
      } else {
        const emptyPlot = deps.world.findEmptyFarmPlotInFront(deps.player.tx, deps.player.ty, deps.player.facing, deps.farm);
        if (emptyPlot && deps.farm.untillTile(emptyPlot.tileTx, emptyPlot.tileTy)) {
          deps.world.syncFarmVisuals(deps.farm);
          const pos = tileToScreen(emptyPlot.tileTx + 0.5, emptyPlot.tileTy + 0.5, 0);
          deps.player.spawnFarmBurst(pos.x, pos.y, 'till');
          deps.inventoryUi.showToast('Cleared empty farmland plot back to meadow.');
        }
      }
      return;
    }

    if (sel?.def.toolKind === 'hoe') {
      const check = deps.getLastFarmCheck() ?? computeFarmTarget('till');
      if (check.valid) {
        deps.world.clearCosmeticAtTile(check.tileTx, check.tileTy);
        deps.farm.tillTile(check.tileTx, check.tileTy, deps.env.weather === 'rain');
        deps.world.syncFarmVisuals(deps.farm);
        const pos = tileToScreen(check.centerTx, check.centerTy, 0);
        deps.player.spawnFarmBurst(pos.x, pos.y, 'till');
        deps.inventoryUi.showToast('Tilled soil! Plant seeds (Keys 7–9) & water to grow faster.');
      } else {
        deps.inventoryUi.showToast(`Cannot till here: ${check.reason}`);
      }
      return;
    }

    if (sel?.def.toolKind === 'watering_can') {
      const check = deps.getLastFarmCheck() ?? computeFarmTarget('water');
      if (check.isPondRefill) {
        if (deps.farm.refillWateringCan()) {
          const pPos = deps.player.screenPos;
          deps.player.spawnFarmBurst(pPos.x, pPos.y - 4, 'water');
          deps.inventoryUi.showToast(`Refilled Watering Can (${WATERING_CAN_MAX_CHARGES}/${WATERING_CAN_MAX_CHARGES})!`);
        } else {
          deps.inventoryUi.showToast(`Watering Can is already full (${WATERING_CAN_MAX_CHARGES}/${WATERING_CAN_MAX_CHARGES}).`);
        }
        return;
      }
      if (check.valid) {
        const res = deps.farm.waterTile(check.tileTx, check.tileTy);
        if (res.watered) {
          deps.world.syncFarmVisuals(deps.farm);
          const pos = tileToScreen(check.centerTx, check.centerTy, 0);
          deps.player.spawnFarmBurst(pos.x, pos.y - 2, 'water');
          deps.inventoryUi.showToast(`Watered soil (${deps.farm.waterCharges}/${WATERING_CAN_MAX_CHARGES} water left)`);
        } else if (res.outOfWater) {
          deps.inventoryUi.showToast('Watering Can empty — walk to the Forest Pond to refill!');
        }
      } else {
        deps.inventoryUi.showToast(check.reason);
      }
    }
  };

  const handleUseAction = () => {
    const activeScene = deps.getActiveScene();
    if (activeScene === 'interior') return;
    const sel = deps.inventory.getSelectedEntry();
    if (deps.fishing.session) {
      const res = deps.fishing.onReelInputPressed();
      if (res.earlyPull && res.message) {
        deps.inventoryUi.showToast(res.message);
      }
      return;
    }
    if (sel?.def.toolKind === 'fishing_rod') {
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1 }
              : { dx: -1, dy: 0 };
      let castTx: number | null = null;
      let castTy: number | null = null;
      if (deps.input.hasMouse) {
        const targetWorld = deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY);
        if (deps.world.isPointOverWater(targetWorld.x, targetWorld.y)) {
          const wb = deps.world.blueprint;
          const tileX = (targetWorld.x / 48 + targetWorld.y / 24);
          const tileY = (targetWorld.y / 24 - targetWorld.x / 48);
          if (Math.hypot(tileX - deps.player.tx, tileY - deps.player.ty) <= MAX_FISHING_CAST_RANGE) {
            const ws = deps.world.sampleWaterAtTile(tileX, tileY);
            if (ws.inWater && wb.waterBodies.length > 0) {
              castTx = tileX;
              castTy = tileY;
            }
          }
        }
      }
      if (castTx === null || castTy === null) {
        for (const dist of [1.6, 2.2, 2.9, 3.6]) {
          const ptx = deps.player.tx + facingVec.dx * dist;
          const pty = deps.player.ty + facingVec.dy * dist;
          if (deps.world.sampleWaterAtTile(ptx, pty).inWater) {
            castTx = ptx;
            castTy = pty;
            break;
          }
        }
      }
      if (castTx === null || castTy === null) {
        deps.inventoryUi.showToast('Aim at Pond or Lake water to cast your Fishing Rod!');
        return;
      }
      const dockInst = isPointOnActiveDock(deps.player.tx, deps.player.ty, deps.buildings);
      const castRes = deps.fishing.startCast({
        rodItemId: sel.stack.itemId,
        fishPower: sel.def.fishPower ?? 1,
        bobberTx: castTx,
        bobberTy: castTy,
        waterBodies: deps.world.blueprint.waterBodies,
        seedHash: deps.world.blueprint.seedHash,
        onDock: Boolean(dockInst),
        dockTier: dockInst?.tier ?? 0,
        inBoat: deps.player.boating,
        season: deps.getCurrentSeason(),
        isRaining: deps.env.weather === 'rain',
      });
      if (castRes.ok) {
        deps.player.triggerAction('tool', deps.input, 'fishing_cast');
        if (deps.getCurrentSeason() === 'winter') {
          deps.inventoryUi.showToast('Cast through winter ice — fish bite a little slower in Winter!');
        }
      } else if (castRes.reason) {
        deps.inventoryUi.showToast(castRes.reason);
      }
      return;
    }
    if (sel?.stack.itemId === 'wooden_rowboat') {
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1.9, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1.9 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1.9 }
              : { dx: -1.9, dy: 0 };
      const fallbackPos = tileToScreen(deps.player.tx + facingVec.dx, deps.player.ty + facingVec.dy, 0);
      const targetWorld = deps.input.hasMouse
        ? deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY)
        : fallbackPos;
      let check = deps.world.validateBoatLaunch(targetWorld.x, targetWorld.y, deps.player.tx, deps.player.ty);
      if (!check.valid) {
        check = deps.world.validateBoatLaunch(fallbackPos.x, fallbackPos.y, deps.player.tx, deps.player.ty);
      }
      if (check.valid) {
        deps.inventory.removeFromSlot(deps.inventory.selectedQuickbarIndex, 1);
        const boat = deps.fishing.launchBoat(check.tx, check.ty, check.waterBodyId, deps.player.facing);
        const bPos = tileToScreen(check.tx, check.ty, 0);
        deps.player.spawnFarmBurst(bPos.x, bPos.y, 'water');
        deps.saveAutosave();
        deps.inventoryUi.showToast(`Launched ${boat.name}! Press E nearby to board.`);
      } else {
        deps.inventoryUi.showToast(`Cannot launch boat: ${check.reason}`);
      }
      return;
    }
    if (activeScene === 'cave') {
      if (sel?.def.toolKind === 'pickaxe') deps.player.triggerAction('tool', deps.input, 'pickaxe');
      else if (sel?.def.toolKind === 'sword') {
        deps.player.triggerAction('attack', deps.input, getSwordVisualTierForItem(sel.stack.itemId));
      }
      else if (sel?.def.category === 'armor') deps.equipArmorFromSlot?.(deps.inventory.selectedQuickbarIndex);
      else if (sel?.def.healAmount && sel.def.healAmount > 0) deps.eatItemFromSlot(deps.inventory.selectedQuickbarIndex);
      return;
    }
    if (
      sel?.def.toolKind === 'axe' ||
      sel?.def.toolKind === 'pickaxe' ||
      sel?.def.toolKind === 'hammer' ||
      sel?.def.toolKind === 'hoe' ||
      sel?.def.toolKind === 'watering_can'
    ) {
      deps.player.triggerAction('tool', deps.input, sel.def.toolKind);
      return;
    }
    if (sel?.def.toolKind === 'sword') {
      if (deps.world.findBuildingToHammer(deps.player.tx, deps.player.ty, deps.buildings)) {
        deps.inventoryUi.showToast("Equip Builder's Hammer (Key 4) to build!");
      } else if (deps.world.findChoppableInFront(deps.player.tx, deps.player.ty, deps.player.facing)) {
        deps.inventoryUi.showToast("Equip Woodsman's Axe (Key 1) to chop trees!");
      } else if (deps.world.findMinableInFront(deps.player.tx, deps.player.ty, deps.player.facing)) {
        deps.inventoryUi.showToast('Equip Iron Pickaxe (Key 2) to mine rocks & iron ore!');
      }
      deps.player.triggerAction('attack', deps.input, getSwordVisualTierForItem(sel.stack.itemId));
      return;
    }
    if (sel && isCropSeedItem(sel.stack.itemId)) {
      const check = deps.getLastFarmCheck() ?? computeFarmTarget('seed');
      if (check.valid) {
        const res = deps.farm.plantSeed(check.tileTx, check.tileTy, sel.stack.itemId);
        if (res.planted && res.cropDef) {
          deps.inventory.removeFromSlot(deps.inventory.selectedQuickbarIndex, 1);
          deps.world.syncFarmVisuals(deps.farm);
          const pos = tileToScreen(check.centerTx, check.centerTy, 0);
          deps.player.spawnFarmBurst(pos.x, pos.y, 'seed');
          deps.inventoryUi.showToast(
            deps.getCurrentSeason() === 'winter'
              ? `Planted ${res.cropDef.name} (dormant until Spring!).`
              : `Planted ${res.cropDef.name}! Water it to speed up growth.`,
          );
          if (!deps.inventory.getSelectedEntry()) {
            deps.clearLastFarmCheck();
            deps.world.updateFarmPreview(false, 'seed', 0, 0, deps.player.tx, deps.player.ty, deps.buildings, deps.farm);
          }
        }
      } else {
        deps.inventoryUi.showToast(`Cannot plant here: ${check.reason}`);
      }
      return;
    }
    if (sel?.def.category === 'armor') {
      deps.equipArmorFromSlot?.(deps.inventory.selectedQuickbarIndex);
      return;
    }
    if (sel?.def.healAmount && sel.def.healAmount > 0) {
      deps.eatItemFromSlot(deps.inventory.selectedQuickbarIndex);
      return;
    }
    if (sel?.stack.itemId === 'storage_chest') {
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1.15, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1.15 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1.15 }
              : { dx: -1.15, dy: 0 };
      const fallbackPos = tileToScreen(deps.player.tx + facingVec.dx, deps.player.ty + facingVec.dy, 0);
      const targetWorld = deps.input.hasMouse
        ? deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY)
        : fallbackPos;
      const check =
        deps.getLastChestCheck() ??
        deps.world.validateChestPlacement(
          targetWorld.x,
          targetWorld.y,
          deps.player.tx,
          deps.player.ty,
          deps.buildings,
          deps.farm,
        );
      if (check.valid) {
        deps.inventory.removeFromSlot(deps.inventory.selectedQuickbarIndex, 1);
        const chest = deps.storage.placeOverworldChest(check.tileTx, check.tileTy);
        deps.world.syncStorageVisuals(deps.storage);
        const pos = tileToScreen(chest.tx, chest.ty, 0);
        deps.player.spawnBuildBurst(pos.x, pos.y - 6, false);
        deps.saveAutosave();
        deps.inventoryUi.showToast(`Placed ${chest.label}! Walk up and press E to store items.`);
        if (!deps.inventory.getSelectedEntry()) {
          deps.clearLastChestCheck();
          deps.world.updateChestPreview(false, 0, 0, deps.player.tx, deps.player.ty, deps.buildings, deps.farm);
        }
      } else {
        deps.inventoryUi.showToast(`Cannot place chest: ${check.reason}`);
      }
      return;
    }
    if (sel?.stack.itemId === 'tree_sapling' || sel?.stack.itemId === 'apple_sapling' || sel?.stack.itemId === 'pear_sapling') {
      const sapItemId = sel.stack.itemId;
      const facingVec =
        deps.player.facing === 'SE'
          ? { dx: 1.25, dy: 0 }
          : deps.player.facing === 'SW'
            ? { dx: 0, dy: 1.25 }
            : deps.player.facing === 'NE'
              ? { dx: 0, dy: -1.25 }
              : { dx: -1.25, dy: 0 };
      const fallbackPos = tileToScreen(deps.player.tx + facingVec.dx, deps.player.ty + facingVec.dy, 0);
      const targetWorld = deps.input.hasMouse
        ? deps.camera.clientToWorld(deps.input.mouseClientX, deps.input.mouseClientY)
        : fallbackPos;
      const check =
        deps.getLastSaplingCheck() ??
        deps.world.validateSaplingPlanting(
          targetWorld.x,
          targetWorld.y,
          deps.player.tx,
          deps.player.ty,
          deps.buildings,
        );
      if (check.valid) {
        deps.inventory.removeFromSlot(deps.inventory.selectedQuickbarIndex, 1);
        const planted =
          sapItemId === 'apple_sapling'
            ? deps.world.plantOrchardTree(check.centerTx, check.centerTy, 'appleTree')
            : sapItemId === 'pear_sapling'
              ? deps.world.plantOrchardTree(check.centerTx, check.centerTy, 'pearTree')
              : deps.world.plantSapling(check.centerTx, check.centerTy);
        deps.player.spawnForageBurst(planted.worldX, planted.worldY, 'plant');
        deps.inventoryUi.showToast(
          sapItemId === 'apple_sapling'
            ? 'Planted a Highland Apple Tree!'
            : sapItemId === 'pear_sapling'
              ? 'Planted a Golden Pear Tree!'
              : 'Planted a Tree Sapling — it will grow into a forest tree!',
        );
        if (!deps.inventory.getSelectedEntry()) {
          deps.clearLastSaplingCheck();
          deps.world.updateSaplingPreview(false, 0, 0, deps.player.tx, deps.player.ty, deps.buildings);
        }
      } else {
        deps.inventoryUi.showToast(`Cannot plant here: ${check.reason}`);
      }
      return;
    }
    if (deps.world.findBuildingToHammer(deps.player.tx, deps.player.ty, deps.buildings)) {
      deps.inventoryUi.showToast("Requires Builder's Hammer (Key 4) to build!");
    } else if (deps.world.findChoppableInFront(deps.player.tx, deps.player.ty, deps.player.facing)) {
      deps.inventoryUi.showToast("Requires Woodsman's Axe (Key 1) to chop trees!");
    } else if (deps.world.findMinableInFront(deps.player.tx, deps.player.ty, deps.player.facing)) {
      deps.inventoryUi.showToast('Requires Iron Pickaxe (Key 2) to mine rocks & iron ore!');
    }
  };

  return { computeFarmTarget, handleContextInteract, handleToolImpact, handleUseAction };
}
