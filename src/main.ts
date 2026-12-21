import './style.css';
import { Application, Container, TextureSource } from 'pixi.js';
import { loadAllSpriteImages } from './art/spriteLoader';
import { PixelCamera, type ZoomTier } from './engine/camera';
import { InputManager } from './engine/input';
import type { Season } from './engine/palette';
import { PrototypeHud } from './ui/hud';
import { EnvironmentSystem, type TimePreset, type WeatherKind } from './world/environment';
import { Player } from './world/player';
import { WorldMap } from './world/worldMap';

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
  const player = new Player(atlas);

  world.objectLayer.addChild(player.sprite);

  worldContainer.addChild(world.groundLayer);
  worldContainer.addChild(world.decalLayer);
  worldContainer.addChild(world.objectLayer);
  worldContainer.addChild(player.vfxLayer);
  worldContainer.addChild(worldEffectsLayer);
  worldGlowContainer.addChild(world.glowLayer);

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

  // Wire combat, tool swing, and dodge dash actions!
  input.onAction('attack', () => player.triggerAction('attack', input));
  input.onAction('tool', () => player.triggerAction('tool', input));
  input.onAction('dodge', () => player.triggerAction('dodge', input));

  // Snap camera immediately onto player on first frame
  const startPos = player.screenPos;
  camera.follow(startPos.x, startPos.y - 10, 1, true);

  const setZoom = (tier: ZoomTier) => {
    camera.applyTier(tier);
    hud?.setActiveZoom(tier, camera.viewportWidth, camera.viewportHeight);
  };

  const setSeason = (season: Season) => {
    currentSeason = season;
    world.rebuildTextures(season);
    camera.setWorldBounds(world.cameraBounds);
    // Keep player inside objectLayer after rebuild
    if (!world.objectLayer.children.includes(player.sprite)) {
      world.objectLayer.addChild(player.sprite);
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

  // Keyboard shortcuts for integer zoom tiers
  input.onPress('Digit1', () => setZoom('closeup'));
  input.onPress('Digit2', () => setZoom('standard'));
  input.onPress('Digit3', () => setZoom('overview'));

  let elapsedSec = 0;

  app.ticker.add((ticker) => {
    const dt = Math.min(0.05, ticker.deltaMS / 1000);
    elapsedSec += dt;

    player.update(dt, input, world);

    const pPos = player.screenPos;
    camera.follow(pPos.x, pPos.y - 10, dt);

    world.updateOcclusion(pPos.x, pPos.y, player.sprite.zIndex, dt);
    env.update(
      dt,
      camera.viewportWidth,
      camera.viewportHeight,
      camera.x,
      camera.y,
      world.campfireWorldPos.x,
      world.campfireWorldPos.y,
    );
    world.update(dt, env.emissiveStrength, elapsedSec);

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
