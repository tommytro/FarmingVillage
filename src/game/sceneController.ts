import type { Application, Container } from 'pixi.js';
import type { RawImageAtlas } from '../art/spriteLoader';
import type { PixelCamera } from '../engine/camera';
import type { BuildingManager } from '../sim/buildings';
import { CAVE_BIOME_DEFS, generateCaveBlueprint, type CaveEntranceSpec } from '../sim/caveGen';
import type { FarmManager } from '../sim/farming';
import type { CaveSaveState } from '../sim/saveSchema';
import type { StorageManager } from '../sim/storage';
import type { PrototypeHud } from '../ui/hud';
import type { InventoryUi } from '../ui/inventoryUi';
import { CaveScene } from '../world/caveScene';
import type { InteriorScene } from '../world/interiorScene';
import type { LightingSystem } from '../world/lightingSystem';
import type { Player } from '../world/player';
import type { BuildingDoorway, WorldMap } from '../world/worldMap';

export type ActiveSceneKind = 'overworld' | 'interior' | 'cave';

export interface SceneControllerDeps {
  app: Application;
  atlas: RawImageAtlas;
  world: WorldMap;
  storage: StorageManager;
  farm: FarmManager;
  buildings: BuildingManager;
  player: Player;
  camera: PixelCamera;
  interiors: Map<string, InteriorScene>;
  overworldRoot: Container;
  interiorRoot: Container;
  caveRoot: Container;
  worldGlowContainer: Container;
  weatherLayer: Container;
  lighting: LightingSystem;
  getHud: () => PrototypeHud | null;
  getInventoryUi: () => InventoryUi;
  syncUiBlocking: () => void;
  saveAutosave: () => void;
  // Shared mutable scene pointers stored on the host state object
  getActiveScene: () => ActiveSceneKind;
  setActiveScene: (s: ActiveSceneKind) => void;
  getActiveDoorway: () => BuildingDoorway | null;
  setActiveDoorway: (d: BuildingDoorway | null) => void;
  getActiveCave: () => CaveScene | null;
  setActiveCave: (c: CaveScene | null) => void;
  getActiveInterior: () => InteriorScene;
  setActiveInterior: (i: InteriorScene) => void;
  getIsTransitioning: () => boolean;
  setIsTransitioning: (t: boolean) => void;
  onBeforeEnterSubscene?: () => void;
}

export function createSceneController(deps: SceneControllerDeps) {
  const caveScenes = new Map<string, CaveScene>();
  const savedCaveDeltas = new Map<string, CaveSaveState>();

  const fadeCurtain = document.createElement('div');
  fadeCurtain.className = 'scene-fade-curtain';
  document.body.appendChild(fadeCurtain);

  const getOrCreateCaveScene = (entrance: CaveEntranceSpec): CaveScene => {
    const existing = caveScenes.get(entrance.id);
    if (existing) return existing;
    const bp = generateCaveBlueprint(entrance);
    const scene = new CaveScene(deps.atlas, bp, deps.storage);
    scene.showDebugHitboxes = deps.world.showDebugHitboxes;
    const pending = savedCaveDeltas.get(entrance.id);
    if (pending) scene.restoreState(pending);
    scene.root.visible = false;
    scene.glowLayer.visible = false;
    deps.caveRoot.addChild(scene.root);
    deps.worldGlowContainer.addChild(scene.glowLayer);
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

  const serializeAllCaves = (): Record<string, CaveSaveState> => {
    const out: Record<string, CaveSaveState> = {};
    for (const [id, st] of savedCaveDeltas) out[id] = st;
    for (const [id, scene] of caveScenes) out[id] = scene.serializeState();
    return out;
  };

  const setSavedCaveDelta = (caveId: string, state: CaveSaveState): void => {
    savedCaveDeltas.set(caveId, state);
  };

  const runSceneFade = (onSwap: () => void) => {
    if (deps.getIsTransitioning()) return;
    deps.setIsTransitioning(true);
    deps.syncUiBlocking();
    fadeCurtain.classList.add('active');
    window.setTimeout(() => {
      onSwap();
      fadeCurtain.classList.remove('active');
      window.setTimeout(() => {
        deps.setIsTransitioning(false);
        deps.syncUiBlocking();
      }, 200);
    }, 200);
  };

  const showOverworldImmediate = () => {
    deps.setActiveScene('overworld');
    deps.setActiveDoorway(null);
    deps.setActiveCave(null);
    deps.caveRoot.visible = false;
    for (const cs of caveScenes.values()) {
      cs.root.visible = false;
      cs.glowLayer.visible = false;
    }
    deps.interiorRoot.visible = false;
    for (const scene of deps.interiors.values()) {
      scene.root.visible = false;
      scene.glowLayer.visible = false;
    }
    deps.overworldRoot.visible = true;
    deps.world.glowLayer.visible = true;
    deps.weatherLayer.visible = true;
    deps.app.renderer.background.color = 0x1e322c;
    deps.player.shadowSprite.visible = true;
    if (!deps.world.shadowLayer.children.includes(deps.player.shadowSprite)) {
      deps.world.shadowLayer.addChild(deps.player.shadowSprite);
    }
    deps.world.objectLayer.addChild(deps.player.sprite);
    deps.overworldRoot.addChild(deps.player.vfxLayer);
    deps.lighting.attachToScene(deps.world.shadowLayer, 'overworld');
  };

  const enterBuilding = (doorway: BuildingDoorway) => {
    const targetInterior = deps.interiors.get(doorway.interiorId);
    if (!targetInterior) return;
    deps.onBeforeEnterSubscene?.();
    runSceneFade(() => {
      deps.setActiveScene('interior');
      deps.setActiveDoorway(doorway);
      deps.setActiveInterior(targetInterior);

      deps.overworldRoot.visible = false;
      deps.world.glowLayer.visible = false;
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
      deps.lighting.attachToScene(targetInterior.shadowLayer, 'interior');
      deps.player.teleportTo(targetInterior.def.spawnTx, targetInterior.def.spawnTy, targetInterior.def.spawnFacing);

      deps.camera.setWorldBounds(targetInterior.cameraBounds);
      const pPos = deps.player.screenPos;
      deps.camera.follow(pPos.x, pPos.y - 10, 1, true);
      deps.getHud()?.setLocation(targetInterior.def.name);
      deps.getInventoryUi().setInteractPrompt(null);
      deps.saveAutosave();
    });
  };

  const enterCave = (entrance: CaveEntranceSpec) => {
    const caveScene = getOrCreateCaveScene(entrance);
    deps.onBeforeEnterSubscene?.();
    runSceneFade(() => {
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
      for (const cs of caveScenes.values()) {
        const isCur = cs === caveScene;
        cs.root.visible = isCur;
        cs.glowLayer.visible = isCur;
      }
      deps.caveRoot.visible = true;
      deps.weatherLayer.visible = false;

      deps.app.renderer.background.color = 0x14161a;
      deps.player.shadowSprite.visible = false;
      caveScene.objectLayer.addChild(deps.player.sprite);
      caveScene.root.addChild(deps.player.vfxLayer);
      deps.lighting.attachToScene(caveScene.shadowLayer, 'cave');
      const safe = caveScene.findSafeSpawnPosition(caveScene.blueprint.spawnTx, caveScene.blueprint.spawnTy);
      deps.player.teleportTo(safe.tx, safe.ty, 'SE');

      deps.camera.setWorldBounds(caveScene.cameraBounds);
      const pPos = deps.player.screenPos;
      deps.camera.follow(pPos.x, pPos.y - 10, 1, true);
      deps.getHud()?.setLocation(entrance.name);
      deps.getHud()?.setBiomeLabel(CAVE_BIOME_DEFS[caveScene.blueprint.biome].name);
      deps.getInventoryUi().setInteractPrompt(null);
      deps.saveAutosave();
      deps.getInventoryUi().showToast(`Entered ${entrance.name} (${CAVE_BIOME_DEFS[caveScene.blueprint.biome].name}) — outer world continues live!`);
    });
  };

  const exitCave = () => {
    const activeCave = deps.getActiveCave();
    if (!activeCave) return;
    const ent = activeCave.entrance;
    runSceneFade(() => {
      showOverworldImmediate();
      deps.world.syncFarmVisuals(deps.farm);
      deps.world.syncStorageVisuals(deps.storage);
      for (const inst of deps.buildings.getAll()) {
        deps.world.syncBuildingVisual(inst, deps.buildings);
      }
      deps.player.teleportTo(ent.exitReturnTx, ent.exitReturnTy, 'SE');
      deps.camera.setWorldBounds(deps.world.cameraBounds);
      const pPos = deps.player.screenPos;
      deps.camera.follow(pPos.x, pPos.y - 10, 1, true);
      deps.getHud()?.setLocation('Forest Camp');
      deps.getInventoryUi().setInteractPrompt(null);
      deps.saveAutosave();
    });
  };

  const exitBuilding = () => {
    const activeDoorway = deps.getActiveDoorway();
    if (!activeDoorway) return;
    const door = activeDoorway;
    runSceneFade(() => {
      showOverworldImmediate();
      deps.world.syncFarmVisuals(deps.farm);
      deps.player.teleportTo(door.returnTx, door.returnTy, door.returnFacing);
      deps.camera.setWorldBounds(deps.world.cameraBounds);
      const pPos = deps.player.screenPos;
      deps.camera.follow(pPos.x, pPos.y - 10, 1, true);
      deps.getHud()?.setLocation('Forest Camp');
      deps.getInventoryUi().setInteractPrompt(null);
      deps.saveAutosave();
    });
  };

  return {
    caveScenes,
    getOrCreateCaveScene,
    clearAllCaveScenes,
    serializeAllCaves,
    setSavedCaveDelta,
    runSceneFade,
    showOverworldImmediate,
    enterBuilding,
    enterCave,
    exitCave,
    exitBuilding,
  };
}

export type SceneController = ReturnType<typeof createSceneController>;
