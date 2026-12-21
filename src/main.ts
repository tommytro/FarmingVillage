import './style.css';
import { Application, Container, TextureSource } from 'pixi.js';
import { loadAllSpriteImages } from './art/spriteLoader';
import { PixelCamera, type ZoomTier } from './engine/camera';
import { InputManager } from './engine/input';
import type { Season } from './engine/palette';
import { PlayerInventory, QUICKBAR_SIZE } from './sim/inventory';
import { PrototypeHud } from './ui/hud';
import { InventoryUi } from './ui/inventoryUi';
import { EnvironmentSystem, type TimePreset, type WeatherKind } from './world/environment';
import { InteriorScene, TENT_INTERIOR_DEF } from './world/interiorScene';
import { PickupSystem } from './world/pickups';
import { Player } from './world/player';
import { WorldMap, type BuildingDoorway } from './world/worldMap';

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
  const world = new WorldMap(atlas, currentSeason);
  const tentInterior = new InteriorScene(atlas, TENT_INTERIOR_DEF);
  const player = new Player(atlas);
  const inventory = new PlayerInventory();
  const pickups = new PickupSystem(atlas);

  // Separate scene roots inside worldContainer so Overworld <-> Interior swaps cleanly!
  const overworldRoot = new Container();
  overworldRoot.addChild(world.groundLayer);
  overworldRoot.addChild(world.decalLayer);
  overworldRoot.addChild(pickups.layer);
  overworldRoot.addChild(world.objectLayer);
  overworldRoot.addChild(player.vfxLayer);
  overworldRoot.addChild(worldEffectsLayer);

  const interiorRoot = new Container();
  interiorRoot.visible = false;
  interiorRoot.addChild(tentInterior.root);

  world.objectLayer.addChild(player.sprite);

  worldContainer.addChild(overworldRoot);
  worldContainer.addChild(interiorRoot);
  worldGlowContainer.addChild(world.glowLayer);
  tentInterior.glowLayer.visible = false;
  worldGlowContainer.addChild(tentInterior.glowLayer);

  // Smooth dark-ink curtain for RPG exterior <-> interior scene transitions
  const fadeCurtain = document.createElement('div');
  fadeCurtain.className = 'scene-fade-curtain';
  document.body.appendChild(fadeCurtain);

  let activeScene: 'overworld' | 'interior' = 'overworld';
  let activeDoorway: BuildingDoorway | null = null;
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
    if (activeScene === 'overworld') {
      camera.setWorldBounds(world.cameraBounds);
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
  hud = new PrototypeHud(hudEl, {
    onSeasonChange: setSeason,
    onTimePreset: setTimePreset,
    onToggleAutoCycle: () => {
      env.autoCycle = !env.autoCycle;
      hud?.setActiveTime(env.autoCycle ? 'auto' : 'day');
    },
    onWeatherChange: setWeather,
    onZoomChange: setZoom,
  });

  // Initialize active HUD pills
  hud.setActiveSeason('summer');
  hud.setActiveTime('day');
  hud.setActiveWeather('clear');
  hud.setActiveZoom('closeup', camera.viewportWidth, camera.viewportHeight);

  const inventoryUi = new InventoryUi(hudEl, inventory, (open) => {
    input.uiBlocking = open;
  });

  const runSceneFade = (onSwap: () => void) => {
    if (isTransitioning) return;
    isTransitioning = true;
    input.uiBlocking = true;
    fadeCurtain.classList.add('active');
    window.setTimeout(() => {
      onSwap();
      fadeCurtain.classList.remove('active');
      window.setTimeout(() => {
        isTransitioning = false;
        input.uiBlocking = inventoryUi.isOpen;
      }, 200);
    }, 200);
  };

  const enterBuilding = (doorway: BuildingDoorway) => {
    runSceneFade(() => {
      activeScene = 'interior';
      activeDoorway = doorway;

      overworldRoot.visible = false;
      world.glowLayer.visible = false;
      interiorRoot.visible = true;
      tentInterior.glowLayer.visible = true;
      weatherLayer.visible = false; // Sheltered & dry inside!

      app.renderer.background.color = 0x16181d;
      tentInterior.objectLayer.addChild(player.sprite);
      player.teleportTo(tentInterior.def.spawnTx, tentInterior.def.spawnTy, tentInterior.def.spawnFacing);

      camera.setWorldBounds(tentInterior.cameraBounds);
      const pPos = player.screenPos;
      camera.follow(pPos.x, pPos.y - 10, 1, true);
      hud?.setLocation(tentInterior.def.name);
      inventoryUi.setInteractPrompt(null);
    });
  };

  const exitBuilding = () => {
    if (!activeDoorway) return;
    const door = activeDoorway;
    runSceneFade(() => {
      activeScene = 'overworld';
      activeDoorway = null;

      interiorRoot.visible = false;
      tentInterior.glowLayer.visible = false;
      overworldRoot.visible = true;
      world.glowLayer.visible = true;
      weatherLayer.visible = true;

      app.renderer.background.color = 0x1e322c;
      world.objectLayer.addChild(player.sprite);
      player.teleportTo(door.returnTx, door.returnTy, door.returnFacing);

      camera.setWorldBounds(world.cameraBounds);
      const pPos = player.screenPos;
      camera.follow(pPos.x, pPos.y - 10, 1, true);
      hud?.setLocation('Forest Camp');
      inventoryUi.setInteractPrompt(null);
    });
  };

  const handleContextInteract = () => {
    if (isTransitioning) return;
    if (activeScene === 'overworld') {
      const door = world.findNearbyDoorway(player.tx, player.ty);
      if (door) {
        enterBuilding(door);
      }
      return;
    }
    const nearby = tentInterior.findNearbyInteractable(player.tx, player.ty);
    if (!nearby) return;
    if (nearby.action === 'exit') {
      exitBuilding();
    } else if (nearby.action === 'open_pack') {
      inventoryUi.setOpen(true);
    } else if (nearby.action === 'inspect_bed') {
      inventoryUi.showToast('Your warm wool sleeping bag — ready whenever you need a breather.');
    }
  };

  // Wire active Quickbar tool/weapon usage: Axe -> trees/stumps, Pickaxe -> rocks & iron ore deposits!
  player.onToolImpact = () => {
    if (activeScene !== 'overworld') return;
    const sel = inventory.getSelectedEntry();
    if (sel?.def.toolKind === 'axe') {
      const tree = world.findChoppableInFront(player.tx, player.ty, player.facing);
      if (tree) {
        const res = world.chopTarget(tree, sel.def.chopPower ?? 1);
        player.spawnChopBurst(res.hitWorldX, res.hitWorldY, res.felled);
        if (res.felled) {
          for (const drop of res.drops) {
            pickups.spawnDrop(drop.itemId, drop.count, res.dropTx, res.dropTy);
          }
          if (!res.wasStump) {
            inventoryUi.showToast('Tree felled! Collect the Timber Logs & Sapling.');
          } else {
            inventoryUi.showToast('Stump cleared! (+1 Timber Log)');
          }
        }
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
      } else if (world.findChoppableInFront(player.tx, player.ty, player.facing)) {
        inventoryUi.showToast("Equip Woodsman's Axe (Key 1) to chop trees!");
      }
    }
  };

  input.onAction('interact', () => {
    handleContextInteract();
  });

  input.onAction('use', () => {
    if (activeScene !== 'overworld') return;
    const sel = inventory.getSelectedEntry();
    if (sel?.def.toolKind === 'axe' || sel?.def.toolKind === 'pickaxe') {
      player.triggerAction('tool', input);
      return;
    }
    if (sel?.def.toolKind === 'sword') {
      if (world.findChoppableInFront(player.tx, player.ty, player.facing)) {
        inventoryUi.showToast("Equip Woodsman's Axe (Key 1) to chop trees!");
      } else if (world.findMinableInFront(player.tx, player.ty, player.facing)) {
        inventoryUi.showToast('Equip Iron Pickaxe (Key 2) to mine rocks & iron ore!');
      }
      player.triggerAction('attack', input);
      return;
    }
    // No action bound to this item (or empty slot): never trigger a fallback tool/axe swing!
    if (world.findChoppableInFront(player.tx, player.ty, player.facing)) {
      inventoryUi.showToast("Requires Woodsman's Axe (Key 1) to chop trees!");
    } else if (world.findMinableInFront(player.tx, player.ty, player.facing)) {
      inventoryUi.showToast('Requires Iron Pickaxe (Key 2) to mine rocks & iron ore!');
    }
  });
  input.onAction('dodge', () => {
    if (activeScene === 'overworld') player.triggerAction('dodge', input);
  });

  // Minecraft-style Quickbar selection (Keys 1-9 & Scroll Wheel) + Pack toggle (I / Tab / B / Esc)
  for (let i = 0; i < QUICKBAR_SIZE; i++) {
    input.onPress(`Digit${i + 1}`, () => {
      if (!inventoryUi.isOpen) inventory.selectQuickbar(i);
    });
  }
  input.onScroll((dir) => inventory.cycleQuickbar(dir));
  input.onPress('KeyI', () => inventoryUi.toggle());
  input.onPress('KeyB', () => inventoryUi.toggle());
  input.onPress('Tab', () => inventoryUi.toggle());
  input.onPress('Escape', () => {
    if (inventoryUi.isOpen) inventoryUi.setOpen(false);
  });
  input.onPress('F3', () => {
    const next = !world.showDebugHitboxes;
    world.showDebugHitboxes = next;
    tentInterior.showDebugHitboxes = next;
    inventoryUi.showToast(next ? 'Hitbox Debug Overlay: ON (F3)' : 'Hitbox Debug Overlay: OFF');
  });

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

    const activeWorld = activeScene === 'overworld' ? world : tentInterior;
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

    if (activeScene === 'overworld') {
      pickups.update(dt, player.tx, player.ty, inventory, (label) => inventoryUi.showToast(label));
      world.updateOcclusion(pPos.x, pPos.y, player.sprite.zIndex, dt);
      world.update(dt, env.emissiveStrength, elapsedSec);
      world.drawPlayerDebugHitbox(pPos.x, pPos.y);

      const nearDoor = !isTransitioning && !inventoryUi.isOpen ? world.findNearbyDoorway(player.tx, player.ty) : null;
      inventoryUi.setInteractPrompt(nearDoor ? nearDoor.label : null, nearDoor ? () => enterBuilding(nearDoor) : undefined);
    } else {
      tentInterior.update(env.emissiveStrength, elapsedSec, pPos.x, pPos.y);

      // Explicit Interact (E) required to exit as well as enter (no accidental walk-out!)
      const nearProp = !isTransitioning && !inventoryUi.isOpen ? tentInterior.findNearbyInteractable(player.tx, player.ty) : null;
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
