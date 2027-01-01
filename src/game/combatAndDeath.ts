import type { PixelCamera } from '../engine/camera';
import { tileToScreen } from '../engine/iso';
import type { BuildingManager } from '../sim/buildings';
import { ENEMY_DEFS, type EnemyManager } from '../sim/enemies';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef } from '../sim/items';
import {
  extractDroppableResourcesOnDefeat,
  type DroppedPackRecord,
  type PlayerStats,
} from '../sim/playerStats';
import type { VillagerManager } from '../sim/villagers';
import type { BuildingUi } from '../ui/buildingUi';
import type { BuildMenuUi } from '../ui/buildMenuUi';
import type { CraftingUi } from '../ui/craftingUi';
import type { PrototypeHud } from '../ui/hud';
import type { InventoryUi } from '../ui/inventoryUi';
import type { MapUi } from '../ui/mapUi';
import type { SaveMenuUi } from '../ui/saveMenuUi';
import type { SkillTreeUi } from '../ui/skillTreeUi';
import type { StorageUi } from '../ui/storageUi';
import type { VillageUi } from '../ui/villageUi';
import type { CaveScene } from '../world/caveScene';
import type { PickupSystem } from '../world/pickups';
import type { Player } from '../world/player';
import type { BuildingDoorway, WorldMap } from '../world/worldMap';
import type { ActiveSceneKind, SceneController } from './sceneController';

export interface CombatControllerDeps {
  world: WorldMap;
  player: Player;
  camera: PixelCamera;
  inventory: PlayerInventory;
  playerStats: PlayerStats;
  enemies: EnemyManager;
  villagers?: VillagerManager;
  buildings?: BuildingManager;
  pickups: PickupSystem;
  scenes: SceneController;
  hud: () => PrototypeHud | null;
  inventoryUi: InventoryUi;
  buildingUi: BuildingUi;
  buildMenuUi: BuildMenuUi;
  storageUi: StorageUi;
  craftingUi: CraftingUi;
  saveMenuUi: () => SaveMenuUi;
  mapUi: MapUi;
  villageUi: VillageUi;
  skillTreeUi?: SkillTreeUi;
  isPlacementActive: () => boolean;
  exitPlacementMode: () => void;
  saveAutosave: () => void;
  getActiveScene: () => ActiveSceneKind;
  getActiveDoorway: () => BuildingDoorway | null;
  getActiveCave: () => CaveScene | null;
  getIsTransitioning: () => boolean;
  onBeforeDefeatRespawn?: () => void;
  getDroppedPacks: () => DroppedPackRecord[];
  setDroppedPacks: (packs: DroppedPackRecord[]) => void;
  nextDroppedPackId: () => number;
}

export function createCombatController(deps: CombatControllerDeps) {
  const eatItemFromSlot = (slotIdx: number): boolean => {
    if (!deps.inventory.isSlotUnlocked(slotIdx)) return false;
    const stack = deps.inventory.slots[slotIdx];
    if (!stack) return false;
    const def = getItemDef(stack.itemId);
    if (!def.healAmount || def.healAmount <= 0) return false;
    if (deps.playerStats.isFullHp) {
      deps.inventoryUi.showToast('Already at full health!');
      return true;
    }
    deps.inventory.removeFromSlot(slotIdx, 1);
    const healAmt = Math.round(def.healAmount * deps.playerStats.getSkillBonuses().foodHealMult);
    const restored = deps.playerStats.heal(healAmt);
    deps.player.triggerHealFeedback(restored);
    deps.inventoryUi.showToast(`Ate ${def.name} (+${restored} HP)`);
    return true;
  };

  const applyPlayerDamage = (amount: number, bypassInvuln = false): void => {
    if (deps.getIsTransitioning() || deps.playerStats.isDead) return;
    const res = deps.playerStats.takeDamage(amount, bypassInvuln);
    if (res.applied <= 0) return;
    deps.player.triggerDamageFeedback(res.applied);
    deps.player.triggerHitstop(0.035);
    deps.camera.addShake(3.0, 0.18);

    if (res.died) {
      if (deps.isPlacementActive()) deps.exitPlacementMode();
      if (deps.inventoryUi.isOpen) deps.inventoryUi.setOpen(false);
      if (deps.buildingUi.isOpen) deps.buildingUi.close();
      if (deps.buildMenuUi.isMenuOpen) deps.buildMenuUi.setMenuOpen(false);
      if (deps.storageUi.isOpen) deps.storageUi.close();
      if (deps.craftingUi.isOpen) deps.craftingUi.close();
      if (deps.saveMenuUi().isOpen) deps.saveMenuUi().setOpen(false);
      if (deps.mapUi.isOpen) deps.mapUi.setOpen(false);
      if (deps.villageUi.isOpen) deps.villageUi.close();
      if (deps.skillTreeUi?.isOpen) deps.skillTreeUi.close();

      const activeScene = deps.getActiveScene();
      const activeCave = deps.getActiveCave();
      const activeDoorway = deps.getActiveDoorway();
      const dropTx =
        activeScene === 'cave' && activeCave
          ? activeCave.entrance.exitReturnTx
          : activeScene === 'interior' && activeDoorway
            ? activeDoorway.returnTx
            : deps.player.tx;
      const dropTy =
        activeScene === 'cave' && activeCave
          ? activeCave.entrance.exitReturnTy
          : activeScene === 'interior' && activeDoorway
            ? activeDoorway.returnTy
            : deps.player.ty;
      const droppedItems = extractDroppableResourcesOnDefeat(deps.inventory);
      if (droppedItems.length > 0) {
        const next = [
          ...deps.getDroppedPacks(),
          {
            id: `dropped-pack-${Date.now()}-${deps.nextDroppedPackId()}`,
            tx: dropTx,
            ty: dropTy,
            items: droppedItems,
          },
        ];
        deps.setDroppedPacks(next);
        deps.world.syncDroppedPackVisuals(next);
      }

      const playerHomeId = deps.villagers?.getPlayerHomeId(deps.buildings);
      const homeDoor =
        (playerHomeId ? deps.world.doorways.find((d) => d.buildingId === playerHomeId) : undefined) ??
        deps.world.doorways.find((d) => d.interiorId === 'small-house') ??
        deps.world.doorways.find((d) => d.interiorId === 'large-tent') ??
        deps.world.doorways.find((d) => d.interiorId === 'camp-tent');
      const respawnTx = homeDoor?.returnTx ?? 88.8;
      const respawnTy = homeDoor?.returnTy ?? 88.8;
      const respawnFacing = homeDoor?.returnFacing ?? 'SE';

      deps.scenes.runSceneFade(() => {
        deps.onBeforeDefeatRespawn?.();
        deps.scenes.showOverworldImmediate();
        deps.playerStats.revive(1.0);
        deps.player.teleportTo(respawnTx, respawnTy, respawnFacing);
        deps.camera.setWorldBounds(deps.world.cameraBounds);
        const pPos = deps.player.screenPos;
        deps.camera.follow(pPos.x, pPos.y - 10, 1, true);
        deps.hud()?.setLocation('Forest Camp');
        deps.inventoryUi.setInteractPrompt(null);
        deps.saveAutosave();
        deps.inventoryUi.showToast(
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
      const leftover = deps.inventory.addItem(stack.itemId, stack.count);
      if (leftover < stack.count) recoveredStacks++;
      if (leftover > 0) remaining.push({ itemId: stack.itemId, count: leftover });
    }
    const pos = tileToScreen(pack.tx, pack.ty, 0);
    if (remaining.length === 0) {
      const next = deps.getDroppedPacks().filter((p) => p.id !== pack.id);
      deps.setDroppedPacks(next);
      deps.world.syncDroppedPackVisuals(next);
      deps.player.spawnFarmBurst(pos.x, pos.y - 4, 'harvest');
      deps.saveAutosave();
      deps.inventoryUi.showToast('Recovered all dropped resources from your travel pack!');
    } else {
      pack.items.length = 0;
      pack.items.push(...remaining);
      deps.player.spawnFarmBurst(pos.x, pos.y - 4, 'harvest');
      deps.inventoryUi.showToast(
        recoveredStacks > 0
          ? 'Recovered what fits — make space in your Pack to collect the rest!'
          : 'Your Pack is full! Store or clear space to recover your dropped pack.',
      );
    }
  };

  const handlePlayerAttackImpact = (): void => {
    const activeScene = deps.getActiveScene();
    if (activeScene === 'interior') return;
    const sel = deps.inventory.getSelectedEntry();
    if (sel?.def.toolKind !== 'sword') return;

    const activeCave = deps.getActiveCave();
    const targetEnemies = activeScene === 'cave' && activeCave ? activeCave.enemies : deps.enemies;
    const targetPickups = activeScene === 'cave' && activeCave ? activeCave.pickups : deps.pickups;
    const baseDmg = deps.playerStats.getMeleeDamage(sel.def.attackPower ?? 8);
    const parryCritMult = 1.75 + deps.playerStats.getSkillBonuses().parryCritBonus;
    const hits = targetEnemies.applyPlayerSwordArc(
      deps.player.tx,
      deps.player.ty,
      deps.player.facing,
      baseDmg,
      parryCritMult,
    );
    if (hits.length > 0) {
      const anyHeavy = hits.some((h) => h.wasCrit || h.killed);
      const act = deps.player.getActionDir();
      deps.player.triggerHitstop(anyHeavy ? 0.055 : 0.036);
      deps.camera.addShake(
        anyHeavy ? 2.6 : 1.5,
        anyHeavy ? 0.15 : 0.09,
        act.dx + act.dy,
        (act.dy - act.dx) * 0.5,
      );
    }
    for (const hit of hits) {
      const ePos = tileToScreen(hit.enemy.tx, hit.enemy.ty, 0);
      deps.player.spawnHitSparks(ePos.x, ePos.y - 16, hit.wasCrit || hit.killed);
      deps.player.spawnWorldNumber(
        ePos.x,
        ePos.y - 34,
        hit.wasCrit ? `CRIT -${hit.damageDealt}!` : `-${hit.damageDealt}`,
        hit.wasCrit ? 0xf6d878 : 0xf5f2e0,
      );
      if (hit.killed) {
        const def = ENEMY_DEFS[hit.enemy.kind];
        deps.player.spawnFarmBurst(ePos.x, ePos.y - 12, 'harvest');
        for (const drop of hit.drops) {
          targetPickups.spawnDrop(drop.itemId, drop.count, hit.enemy.tx, hit.enemy.ty);
        }
        const lvl = deps.playerStats.addXp(hit.xpReward);
        deps.player.spawnWorldNumber(ePos.x, ePos.y - 48, `+${hit.xpReward} XP`, 0xb0d676);
        if (lvl.leveledUp) {
          deps.player.triggerLevelUpFeedback(lvl.newLevel);
          deps.saveAutosave();
          deps.inventoryUi.showToast(
            `Level Up! Reached Level ${lvl.newLevel} (+15 Max HP, +2 Attack, +1 Skill Point)!`,
          );
        } else {
          deps.inventoryUi.showToast(`Defeated ${def.name}! (+${hit.xpReward} XP)`);
        }
      }
    }
  };

  return { eatItemFromSlot, applyPlayerDamage, recoverDroppedPack, handlePlayerAttackImpact };
}
