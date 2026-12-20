import './style.css';
import { Application, Container, TextureSource } from 'pixi.js';
import { PixelCamera, ZOOM_TIERS, type ZoomTier } from './engine/camera';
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

  const app = new Application();
  await app.init({
    width: ZOOM_TIERS.standard.width,
    height: ZOOM_TIERS.standard.height,
    backgroundColor: 0x243428,
    antialias: false,
    roundPixels: true,
    resolution: 1,
  });

  stageEl.appendChild(app.canvas);

  // Scene hierarchy:
  // worldContainer (moves with camera)
  //   ├── groundLayer (32x16 tiles + 16px stone terraces + stairs)
  //   ├── objectLayer (y-sorted buildings, trees, props, player)
  //   ├── worldEffectsLayer (chimney smoke)
  //   └── glowLayer (additive emissive window & lantern glows)
  // screenEffectsLayer (day/night multiply ambient tint + 1x pixel weather)
  const worldContainer = new Container();
  const worldEffectsLayer = new Container();
  const screenEffectsLayer = new Container();

  let currentSeason: Season = 'summer'; // Core Clear-Sky Highland 40 anchor!
  const world = new WorldMap(currentSeason);
  const player = new Player();

  world.objectLayer.addChild(player.sprite);

  worldContainer.addChild(world.groundLayer);
  worldContainer.addChild(world.objectLayer);
  worldContainer.addChild(worldEffectsLayer);
  worldContainer.addChild(world.glowLayer);

  app.stage.addChild(worldContainer);
  app.stage.addChild(screenEffectsLayer);

  const camera = new PixelCamera(app, worldContainer);
  const input = new InputManager();
  const env = new EnvironmentSystem(screenEffectsLayer, worldEffectsLayer);

  // Snap camera immediately onto player on first frame
  const startPos = player.screenPos;
  camera.follow(startPos.x, startPos.y - 10, 1, true);

  const setZoom = (tier: ZoomTier) => {
    camera.applyTier(tier);
    hud.setActiveZoom(tier);
  };

  const setSeason = (season: Season) => {
    currentSeason = season;
    world.rebuildTextures(season);
    // Keep player inside objectLayer after rebuild
    if (!world.objectLayer.children.includes(player.sprite)) {
      world.objectLayer.addChild(player.sprite);
    }
    hud.setActiveSeason(season);
    // Match cozy winter ambiance if switching into Winter from Clear
    if (season === 'winter' && env.weather === 'rain') {
      env.setWeather('snow');
      hud.setActiveWeather('snow');
    }
  };

  const setTimePreset = (preset: TimePreset) => {
    env.setTimePreset(preset);
    hud.setActiveTime(preset);
  };

  const setWeather = (weather: WeatherKind) => {
    env.setWeather(weather);
    hud.setActiveWeather(weather);
  };

  const hud = new PrototypeHud(hudEl, {
    onSeasonChange: setSeason,
    onTimePreset: setTimePreset,
    onToggleAutoCycle: () => {
      env.autoCycle = !env.autoCycle;
      hud.setActiveTime(env.autoCycle ? 'auto' : 'day');
    },
    onWeatherChange: setWeather,
    onZoomChange: setZoom,
  });

  // Initialize active HUD pills
  hud.setActiveSeason('summer');
  hud.setActiveTime('day');
  hud.setActiveWeather('clear');
  hud.setActiveZoom('standard');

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
      world.chimneyWorldPos.x,
      world.chimneyWorldPos.y,
    );
    world.update(dt, env.emissiveStrength, elapsedSec);

    hud.updateStatus(env.getFormattedTime(), player.tx, player.ty, player.z, player.facing);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to initialize FarmingVillage:', err);
});
