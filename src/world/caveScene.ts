import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { buildAnimatedFlameFrames } from '../art/entityAnimations';
import { buildGroundShadowAsset } from '../art/grounding';
import { setSpriteShadowProfile, type PointLightDesc, type SceneAmbientOverride } from './lightingSystem';
import { buildSpriteTextureFromImage, type RawImageAtlas } from '../art/spriteLoader';
import type { FacingDir } from '../art/playerSprites';
import type { CameraBounds } from '../engine/camera';
import { isoDepth, screenToTile, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import { hash2D, PixelBuffer } from '../engine/pixelCanvas';
import {
  CAVE_BIOME_DEFS,
  sampleCaveFloorAt,
  type CaveBlueprint,
  type CaveChestSpec,
  type CaveEntranceSpec,
  type CaveOreKind,
  type CaveOreNodeSpec,
  type CavePermanentSeamSpec,
} from '../sim/caveGen';
import { EnemyManager, type EnemyStrikeEvent } from '../sim/enemies';
import type { PlayerInventory } from '../sim/inventory';
import type { ItemId } from '../sim/items';
import type { CaveSaveState } from '../sim/saveSchema';
import type { StorageManager } from '../sim/storage';
import type { VillagerRecord } from '../sim/villagers';
import { EnemyRenderer } from './enemyRenderer';
import type { WalkableWorld } from './interiorScene';
import { PickupSystem } from './pickups';
import { VillagerRenderer } from './villagerRenderer';

interface CaveOreVisual {
  readonly spec: CaveOreNodeSpec;
  readonly sprite: Sprite;
  readonly colX: number;
  readonly colY: number;
  readonly colRx: number;
  readonly colRy: number;
  hp: number;
  maxHp: number;
  shakeTimer: number;
  removed: boolean;
  /** True for the infinite claimable Permanent Cave Ore Seam (never destroyed!) */
  readonly isPermanentSeam?: boolean;
}

interface CaveTorchVisual {
  readonly sprite: Sprite;
  readonly glow: Sprite;
  readonly phase: number;
}

interface CaveChestVisual {
  readonly spec: CaveChestSpec;
  readonly pos: { x: number; y: number };
}

type CaveCritterKind = 'beetle' | 'rat' | 'glowmoth';

interface CaveCritterVisual {
  readonly kind: CaveCritterKind;
  readonly sprite: Sprite;
  readonly frames: [Texture, Texture];
  readonly glow?: Sprite;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  homeTx: number;
  homeTy: number;
  timer: number;
  animPhase: number;
  startled: boolean;
}

interface DustMote {
  offsetX: number;
  offsetY: number;
  speed: number;
  phase: number;
}

function buildCritterTextures(): Record<CaveCritterKind, [Texture, Texture]> {
  const mk = (w: number, h: number, draw: (b: PixelBuffer) => void): Texture => {
    const buf = new PixelBuffer(w, h);
    draw(buf);
    const tex = buf.toTexture();
    tex.source.scaleMode = 'nearest';
    return tex;
  };
  const outline = PALETTE.ink;

  // Cave Beetle (10x8 px, dark Highland slate/teal shell + scurrying legs)
  const beetle0 = mk(10, 8, (b) => {
    b.rect(2, 2, 6, 4, outline);
    b.rect(3, 3, 4, 2, '#3D7583');
    b.rect(3, 2, 3, 1, '#528C94');
    b.px(4, 3, '#92C8C8');
    b.px(7, 3, outline);
    b.px(8, 3, '#9E9C8E');
    // Legs frame A
    b.px(2, 6, outline);
    b.px(5, 6, outline);
    b.px(7, 6, outline);
    b.px(3, 1, outline);
    b.px(6, 1, outline);
  });
  const beetle1 = mk(10, 8, (b) => {
    b.rect(2, 2, 6, 4, outline);
    b.rect(3, 3, 4, 2, '#3D7583');
    b.rect(3, 2, 3, 1, '#528C94');
    b.px(4, 3, '#92C8C8');
    b.px(7, 3, outline);
    b.px(8, 2, '#9E9C8E');
    // Legs frame B
    b.px(3, 6, outline);
    b.px(6, 6, outline);
    b.px(8, 6, outline);
    b.px(2, 1, outline);
    b.px(5, 1, outline);
  });

  // Cave Scurrier / Rat (14x9 px, warm slate/stone fur + pale ear + flicking tail)
  const rat0 = mk(14, 9, (b) => {
    // Tail
    b.px(0, 5, outline);
    b.px(1, 5, '#805744');
    b.px(2, 4, '#9A6B46');
    // Body silhouette
    b.rect(3, 3, 7, 4, outline);
    b.rect(4, 4, 5, 2, '#6E706C');
    b.rect(4, 3, 4, 1, '#9E9C8E');
    // Head & ear
    b.rect(9, 3, 4, 3, outline);
    b.rect(9, 4, 3, 1, '#6E706C');
    b.px(9, 2, '#A87B5E');
    b.px(11, 4, outline); // eye
    b.px(13, 5, '#D6886E'); // nose
    // Feet frame A
    b.px(4, 7, outline);
    b.px(8, 7, outline);
  });
  const rat1 = mk(14, 9, (b) => {
    b.px(0, 3, outline);
    b.px(1, 4, '#805744');
    b.px(2, 4, '#9A6B46');
    b.rect(3, 3, 7, 4, outline);
    b.rect(4, 4, 5, 2, '#6E706C');
    b.rect(4, 3, 4, 1, '#9E9C8E');
    b.rect(9, 3, 4, 3, outline);
    b.rect(9, 4, 3, 1, '#6E706C');
    b.px(9, 2, '#A87B5E');
    b.px(11, 4, outline);
    b.px(13, 5, '#D6886E');
    // Feet frame B
    b.px(5, 7, outline);
    b.px(9, 7, outline);
  });

  // Cave Glowmoth (8x8 px, glowing teal/ivory Highland wings)
  const moth0 = mk(8, 8, (b) => {
    b.rect(3, 2, 2, 4, outline);
    b.px(3, 3, '#F5F2E0');
    // Wings up
    b.rect(1, 1, 2, 3, '#528C94');
    b.px(1, 1, '#92C8C8');
    b.rect(5, 1, 2, 3, '#528C94');
    b.px(6, 1, '#92C8C8');
  });
  const moth1 = mk(8, 8, (b) => {
    b.rect(3, 2, 2, 4, outline);
    b.px(3, 3, '#F5F2E0');
    // Wings down
    b.rect(1, 3, 2, 3, '#3D7583');
    b.px(2, 3, '#92C8C8');
    b.rect(5, 3, 2, 3, '#3D7583');
    b.px(5, 3, '#92C8C8');
  });

  return {
    beetle: [beetle0, beetle1],
    rat: [rat0, rat1],
    glowmoth: [moth0, moth1],
  };
}

export interface CaveMineResult {
  hitWorldX: number;
  hitWorldY: number;
  shattered: boolean;
  oreKind: CaveOreKind;
  isPermanentSeam?: boolean;
  drops: Array<{ itemId: ItemId; count: number }>;
  dropTx: number;
  dropTy: number;
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a * (1 - ux) * (1 - uy) + b * ux * (1 - uy) + c * (1 - ux) * uy + d * ux * uy;
}

function fbm2D(x: number, y: number, seed: number): number {
  return (
    valueNoise2D(x * 1.35, y * 1.35, seed) * 0.65 +
    valueNoise2D(x * 3.6, y * 3.6, seed + 41) * 0.35
  );
}

function buildTorchGlow(radius = 88): Texture {
  const size = radius * 2;
  const buf = new PixelBuffer(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot((x - radius) / radius, (y - radius) / (radius * 0.72));
      if (d >= 1) continue;
      const col = d < 0.25 ? PALETTE.ivory : PALETTE.amberBase;
      buf.px(x, y, col, Math.pow(1 - d, 1.85) * 0.52);
    }
  }
  return buf.toTexture();
}

function buildDaylightExitGlow(): Texture {
  const w = 128;
  const h = 96;
  const buf = new PixelBuffer(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - 64) / 60, (y - 48) / 44);
      if (d >= 1) continue;
      buf.px(x, y, PALETTE.ivory, Math.pow(1 - d, 1.8) * 0.38);
    }
  }
  return buf.toTexture();
}

/**
 * Unobstructed Cutaway Procedural Cave Scene (`cave:<caveId>`).
 * Renders a crisp dark-slate bevelled cavern slab with ZERO tall foreground rock wall pillars
 * so 100% of ores, permanent seams, chests, torches, monsters, and villagers stay visible!
 */
export class CaveScene implements WalkableWorld {
  readonly blueprint: CaveBlueprint;
  readonly entrance: CaveEntranceSpec;
  readonly root = new Container();
  readonly groundLayer = new Container();
  readonly shadowLayer = new Container();
  readonly objectLayer = new Container();
  readonly glowLayer = new Container();
  readonly cameraBounds: CameraBounds;

  readonly enemies: EnemyManager;
  readonly pickups: PickupSystem;
  private readonly enemyRenderer: EnemyRenderer;
  private readonly villagerRenderer: VillagerRenderer;

  private readonly oreVisuals: CaveOreVisual[] = [];
  private readonly torchVisuals: CaveTorchVisual[] = [];
  private readonly torchFrames: Texture[];
  private readonly chestVisuals: CaveChestVisual[] = [];
  private readonly critters: CaveCritterVisual[] = [];
  private readonly puddleCenters: Array<{ x: number; y: number; phase: number }> = [];
  private readonly dustMotes: DustMote[] = [];
  private readonly overlayGfx = new Graphics();
  private readonly debugLayer = new Graphics();
  private debugContourSprite: Sprite | null = null;

  private readonly chestColRx = 16;
  private readonly chestColRy = 8;
  private readonly exitPos: { x: number; y: number };
  private readonly daylightGlow: Sprite;

  private seamVisual: CaveOreVisual | null = null;
  private seamGlow: Sprite | null = null;
  private seamClaimed = false;
  private seamManualCooldown = 0;

  showDebugHitboxes = false;

  constructor(atlas: RawImageAtlas, blueprint: CaveBlueprint, storage: StorageManager) {
    this.blueprint = blueprint;
    this.entrance = blueprint.entrance;
    this.objectLayer.sortableChildren = true;

    // Register every subterranean treasure chest (1 in small/medium, 2 in expansive caves!)
    for (const ch of blueprint.chests) {
      storage.ensureCaveChest(ch.id, ch.label, ch.tx, ch.ty, ch.items);
    }

    this.root.addChild(this.groundLayer);
    this.root.addChild(this.shadowLayer);
    this.root.addChild(this.objectLayer);

    // 1. Bake clean unobstructed cutaway cavern floor slab with crisp slate bevel lip
    this.bakeCutawayFloor(atlas);

    // Compute snug camera bounds around the cavern bounding box
    const corners = [
      tileToScreen(0, 0, 0),
      tileToScreen(blueprint.width, 0, 0),
      tileToScreen(blueprint.width, blueprint.height, 0),
      tileToScreen(0, blueprint.height, 0),
    ];
    const minX = Math.min(...corners.map((c) => c.x)) - 60;
    const maxX = Math.max(...corners.map((c) => c.x)) + 60;
    const minY = Math.min(...corners.map((c) => c.y)) - 110;
    const maxY = Math.max(...corners.map((c) => c.y)) + 80;
    this.cameraBounds = { minX, maxX, minY, maxY };

    // 2. Daylight Cave Exit Archway along NW entrance wall (never blocks foreground visibility!)
    const exitTex = buildSpriteTextureFromImage(atlas.caveExitArch, { groundContactAO: true });
    this.exitPos = tileToScreen(blueprint.exitArchTx, blueprint.exitArchTy, 0);
    const exitSpr = new Sprite(exitTex);
    exitSpr.anchor.set(0.5, 0.82);
    exitSpr.x = Math.round(this.exitPos.x);
    exitSpr.y = Math.round(this.exitPos.y);
    exitSpr.zIndex = isoDepth(blueprint.exitArchTx, blueprint.exitArchTy, 0, 10);
    setSpriteShadowProfile(exitSpr, { kind: 'none', hasStaticContactAO: true });
    this.objectLayer.addChild(exitSpr);

    this.daylightGlow = new Sprite(buildDaylightExitGlow());
    this.daylightGlow.anchor.set(0.5, 0.5);
    this.daylightGlow.blendMode = 'add';
    this.daylightGlow.x = Math.round(this.exitPos.x);
    this.daylightGlow.y = Math.round(this.exitPos.y - 26);
    this.daylightGlow.alpha = 0.72;
    this.glowLayer.addChild(this.daylightGlow);

    // 3. Flickering Standing Torch Braziers across every chamber hub (4 animated flame frames)
    this.torchFrames = buildAnimatedFlameFrames(atlas.caveTorch, 21);
    const torchGlowTex = buildTorchGlow(96);
    for (let i = 0; i < blueprint.torches.length; i++) {
      const t = blueprint.torches[i];
      const p = tileToScreen(t.tx, t.ty, 0);
      const spr = new Sprite(this.torchFrames[0]);
      spr.anchor.set(0.5, 0.92);
      setSpriteShadowProfile(spr, { kind: 'standard', contactRx: 9, contactRy: 4 });
      spr.x = Math.round(p.x);
      spr.y = Math.round(p.y);
      spr.zIndex = isoDepth(t.tx, t.ty, 0, 18);
      this.objectLayer.addChild(spr);

      const glow = new Sprite(torchGlowTex);
      glow.anchor.set(0.5, 0.5);
      glow.blendMode = 'add';
      glow.x = Math.round(p.x);
      glow.y = Math.round(p.y - 28);
      glow.alpha = 0.72;
      this.glowLayer.addChild(glow);
      this.torchVisuals.push({ sprite: spr, glow, phase: i * 1.9 });
    }

    // 4. Shared Ore Textures & Shadows
    const oreTextures: Record<CaveOreKind, Texture> = {
      ironOreNode: buildSpriteTextureFromImage(atlas.ironOreNode, { groundContactAO: 'strong' }),
      silverOreNode: buildSpriteTextureFromImage(atlas.silverOreNode, { groundContactAO: 'strong' }),
      goldOreNode: buildSpriteTextureFromImage(atlas.goldOreNode, { groundContactAO: 'strong' }),
      crystalNode: buildSpriteTextureFromImage(atlas.crystalNode, { groundContactAO: 'strong' }),
    };
    const oreShadows: Record<CaveOreKind, ReturnType<typeof buildGroundShadowAsset>> = {
      ironOreNode: buildGroundShadowAsset(atlas.ironOreNode, 0.5, 0.92, {
        mode: 'grounded',
        sunDx: 0.25,
        sunDy: 0.16,
        maxCastHeight: 22,
        southShadowDepth: 5,
      }),
      silverOreNode: buildGroundShadowAsset(atlas.silverOreNode, 0.5, 0.92, {
        mode: 'grounded',
        sunDx: 0.25,
        sunDy: 0.16,
        maxCastHeight: 22,
        southShadowDepth: 5,
      }),
      goldOreNode: buildGroundShadowAsset(atlas.goldOreNode, 0.5, 0.92, {
        mode: 'grounded',
        sunDx: 0.25,
        sunDy: 0.16,
        maxCastHeight: 22,
        southShadowDepth: 5,
      }),
      crystalNode: buildGroundShadowAsset(atlas.crystalNode, 0.5, 0.92, {
        mode: 'grounded',
        sunDx: 0.25,
        sunDy: 0.16,
        maxCastHeight: 24,
        southShadowDepth: 5,
      }),
    };
    const crystalGlowTex = buildTorchGlow(60);

    // 5. Regular Mineable Rare Ore Veins
    for (const spec of blueprint.oreNodes) {
      const p = tileToScreen(spec.tx, spec.ty, 0);
      const sh = oreShadows[spec.kind];
      const shSpr = new Sprite(sh.contactTexture);
      shSpr.pivot.set(sh.pivotX, sh.pivotY);
      shSpr.x = Math.round(p.x);
      shSpr.y = Math.round(p.y);
      this.shadowLayer.addChild(shSpr);

      const spr = new Sprite(oreTextures[spec.kind]);
      spr.anchor.set(0.5, 0.92);
      setSpriteShadowProfile(spr, { kind: 'standard', hasStaticContactAO: true, heightScale: 0.85 });
      spr.x = Math.round(p.x);
      spr.y = Math.round(p.y);
      spr.zIndex = isoDepth(spec.tx, spec.ty, 0, 14);
      this.objectLayer.addChild(spr);

      if (spec.kind === 'crystalNode') {
        const cg = new Sprite(crystalGlowTex);
        cg.anchor.set(0.5, 0.5);
        cg.tint = 0x92c8c8;
        cg.blendMode = 'add';
        cg.x = Math.round(p.x);
        cg.y = Math.round(p.y - 16);
        cg.alpha = 0.55;
        this.glowLayer.addChild(cg);
      }

      this.oreVisuals.push({
        spec,
        sprite: spr,
        colX: Math.round(p.x),
        colY: Math.round(p.y - 6),
        colRx: 18,
        colRy: 9,
        hp: spec.maxHp,
        maxHp: spec.maxHp,
        shakeTimer: 0,
        removed: false,
      });
    }

    // 6. Optional Permanent Infinite Ore Seam (claimable with [E] for autonomous villager Cave Mining!)
    if (blueprint.permanentSeam) {
      const seam = blueprint.permanentSeam;
      const p = tileToScreen(seam.tx, seam.ty, 0);
      const sh = oreShadows[seam.kind];
      const shSpr = new Sprite(sh.contactTexture);
      shSpr.pivot.set(sh.pivotX, sh.pivotY);
      shSpr.x = Math.round(p.x);
      shSpr.y = Math.round(p.y);
      this.shadowLayer.addChild(shSpr);

      const spr = new Sprite(oreTextures[seam.kind]);
      spr.anchor.set(0.5, 0.92);
      spr.scale.set(1.18, 1.18);
      setSpriteShadowProfile(spr, { kind: 'standard', hasStaticContactAO: true, heightScale: 0.9 });
      spr.x = Math.round(p.x);
      spr.y = Math.round(p.y);
      spr.zIndex = isoDepth(seam.tx, seam.ty, 0, 15);
      this.objectLayer.addChild(spr);

      const aura = new Sprite(buildTorchGlow(72));
      aura.anchor.set(0.5, 0.5);
      aura.blendMode = 'add';
      aura.tint = seam.kind === 'goldOreNode' ? 0xf6d878 : 0x92c8c8;
      aura.x = Math.round(p.x);
      aura.y = Math.round(p.y - 18);
      aura.alpha = 0.65;
      this.glowLayer.addChild(aura);
      this.seamGlow = aura;

      const vis: CaveOreVisual = {
        spec: { id: seam.id, kind: seam.kind, tx: seam.tx, ty: seam.ty, maxHp: 9999 },
        sprite: spr,
        colX: Math.round(p.x),
        colY: Math.round(p.y - 7),
        colRx: 21,
        colRy: 10.5,
        hp: 9999,
        maxHp: 9999,
        shakeTimer: 0,
        removed: false,
        isPermanentSeam: true,
      };
      this.seamVisual = vis;
      this.oreVisuals.push(vis);
    }

    // 7. Subterranean Vault Chests
    const chestTex = buildSpriteTextureFromImage(atlas.banditTreasureChest, { groundContactAO: true });
    for (const ch of blueprint.chests) {
      const pos = tileToScreen(ch.tx, ch.ty, 0);
      const chestSpr = new Sprite(chestTex);
      chestSpr.anchor.set(0.5, 0.88);
      chestSpr.x = Math.round(pos.x);
      chestSpr.y = Math.round(pos.y);
      chestSpr.zIndex = isoDepth(ch.tx, ch.ty, 0, 16);
      this.objectLayer.addChild(chestSpr);
      this.chestVisuals.push({ spec: ch, pos });
    }

    // 8. Non-Blocking Cave Scenery (mushrooms, entrance ferns, rubble, ambient wall crystal shards)
    const sceneryTex = {
      cave_mushroom: buildSpriteTextureFromImage(atlas.mushrooms, { groundContactAO: true }),
      cave_fern: buildSpriteTextureFromImage(atlas.fernFlowers, { groundContactAO: true }),
      cave_rubble: buildSpriteTextureFromImage(atlas.boulderCluster, { groundContactAO: true }),
      cave_crystal_shard: buildSpriteTextureFromImage(atlas.crystalNode, { groundContactAO: true }),
      cave_glow_shroom: buildSpriteTextureFromImage(atlas.caveGlowShroom, { groundContactAO: true }),
      cave_mine_cart: buildSpriteTextureFromImage(atlas.caveMineCart, { groundContactAO: true }),
    };
    const shardGlowTex = buildTorchGlow(34);
    for (const sc of blueprint.scenery ?? []) {
      const p = tileToScreen(sc.tx, sc.ty, 0);
      const spr = new Sprite(sceneryTex[sc.kind]);
      spr.anchor.set(0.5, 0.9);
      spr.scale.set(sc.flipX ? -sc.scale : sc.scale, sc.scale);
      spr.x = Math.round(p.x);
      spr.y = Math.round(p.y);
      if (sc.kind === 'cave_fern') spr.tint = 0xbfd4c8;
      else if (sc.kind === 'cave_rubble') spr.tint = 0xa8aeb4;
      setSpriteShadowProfile(
        spr,
        sc.kind === 'cave_rubble'
          ? { kind: 'none', hasStaticContactAO: true }
          : { kind: 'standard', contactRx: sc.kind === 'cave_mine_cart' ? 14 : 7, contactRy: sc.kind === 'cave_mine_cart' ? 6.5 : 3.2 },
      );
      spr.zIndex = isoDepth(sc.tx, sc.ty, 0, sc.kind === 'cave_mine_cart' ? 12 : 8);
      this.objectLayer.addChild(spr);

      if (sc.kind === 'cave_crystal_shard' || sc.kind === 'cave_glow_shroom') {
        const g = new Sprite(shardGlowTex);
        g.anchor.set(0.5, 0.5);
        g.tint = sc.kind === 'cave_glow_shroom' ? 0x6fd8c4 : 0x92c8c8;
        g.blendMode = 'add';
        g.x = Math.round(p.x);
        g.y = Math.round(p.y - (sc.kind === 'cave_glow_shroom' ? 11 : 9));
        g.alpha = sc.kind === 'cave_glow_shroom' ? 0.52 : 0.42;
        this.glowLayer.addChild(g);
      }
    }

    // 9. Ambient Scurrying Cave Critters (beetles, cave rats, glowmoths) & sunlit entrance dust motes
    const critterTex = buildCritterTextures();
    const mothGlowTex = buildTorchGlow(22);
    const critterTarget =
      blueprint.entrance.tier === 'abyssal_depths'
        ? 7
        : blueprint.entrance.tier === 'crystal_cavern'
          ? 6
          : blueprint.entrance.tier === 'winding_mine'
            ? 4
            : 3;
    const isCrystalTier =
      blueprint.entrance.tier === 'crystal_cavern' || blueprint.entrance.tier === 'abyssal_depths';
    let cSeed = (blueprint.seedHash & 0xffff) + 409;
    const cRand = () => {
      cSeed = (Math.imul(cSeed, 1664525) + 1013904223) >>> 0;
      return cSeed / 4294967296;
    };
    const safeCritterSpots: Array<{ tx: number; ty: number }> = [];
    for (let gy = 2; gy < blueprint.fieldHeight - 2; gy += 2) {
      for (let gx = 2; gx < blueprint.fieldWidth - 2; gx += 2) {
        const tx = gx / blueprint.fieldScale;
        const ty = gy / blueprint.fieldScale;
        const s = sampleCaveFloorAt(blueprint, tx, ty);
        if (s.walkable && s.depth >= 0.2 && Math.hypot(tx - blueprint.spawnTx, ty - blueprint.spawnTy) > 2.2) {
          safeCritterSpots.push({ tx, ty });
        }
      }
    }
    for (let i = 0; i < critterTarget && safeCritterSpots.length > 0; i++) {
      const spot = safeCritterSpots[Math.floor(cRand() * safeCritterSpots.length)];
      const kind: CaveCritterKind =
        isCrystalTier && i % 3 === 0 ? 'glowmoth' : i % 2 === 0 ? 'beetle' : 'rat';
      const frames = critterTex[kind];
      const spr = new Sprite(frames[0]);
      spr.anchor.set(0.5, kind === 'glowmoth' ? 0.5 : 0.85);
      setSpriteShadowProfile(spr, { kind: 'none', hasStaticContactAO: true });
      const p = tileToScreen(spot.tx, spot.ty, 0);
      spr.x = Math.round(p.x);
      spr.y = Math.round(p.y - (kind === 'glowmoth' ? 14 : 0));
      spr.zIndex = isoDepth(spot.tx, spot.ty, 0, kind === 'glowmoth' ? 22 : 6);
      this.objectLayer.addChild(spr);

      let glow: Sprite | undefined;
      if (kind === 'glowmoth') {
        glow = new Sprite(mothGlowTex);
        glow.anchor.set(0.5, 0.5);
        glow.tint = 0x92c8c8;
        glow.blendMode = 'add';
        glow.x = spr.x;
        glow.y = spr.y;
        glow.alpha = 0.52;
        this.glowLayer.addChild(glow);
      }

      this.critters.push({
        kind,
        sprite: spr,
        frames,
        glow,
        tx: spot.tx,
        ty: spot.ty,
        vx: 0,
        vy: 0,
        homeTx: spot.tx,
        homeTy: spot.ty,
        timer: 0.4 + cRand() * 1.4,
        animPhase: cRand() * 10,
        startled: false,
      });
    }

    for (let i = 0; i < 9; i++) {
      this.dustMotes.push({
        offsetX: (cRand() - 0.5) * 76,
        offsetY: -8 - cRand() * 44,
        speed: 0.45 + cRand() * 0.55,
        phase: cRand() * Math.PI * 2,
      });
    }

    // 10. Pickups, Cave Monsters & Underground Villager Renderer
    this.pickups = new PickupSystem(atlas);
    this.pickups.layer.zIndex = 12;
    this.objectLayer.addChild(this.pickups.layer);

    this.enemies = new EnemyManager(blueprint.enemySpawns);
    this.enemies.sanitizePositions((tx, ty) => this.findSafeSpawnPosition(tx, ty));
    this.enemyRenderer = new EnemyRenderer(atlas, this.objectLayer);
    this.villagerRenderer = new VillagerRenderer(atlas, this.objectLayer);

    this.overlayGfx.zIndex = 999999;
    this.objectLayer.addChild(this.overlayGfx);
    this.debugLayer.zIndex = 1000000;
    this.objectLayer.addChild(this.debugLayer);
  }

  /**
   * Bakes the walkable cavern floor as a smooth, organic, hand-drawn cutaway slate slab with:
   * - continuous scalar-field perimeter matching curved multi-lobe chambers & Bezier tunnels
   * - smooth fBM moss blending + stepped rock-edge rim shading + subtle worn chamber highlights
   * - 1-pass connected-component mask cleanup (zero floating specks in the void)
   * - organically varying 6–10px striated slate bevel cliff lip + crisp `#1E2024` pixel outline
   * - pre-baked smooth organic cyan `F3` contour overlay (replaces square tile diamonds)
   */
  private bakeCutawayFloor(atlas: RawImageAtlas): void {
    const bp = this.blueprint;
    const salt = (bp.seedHash & 0xffff) + 193;
    const corners = [
      tileToScreen(0, 0, 0),
      tileToScreen(bp.width, 0, 0),
      tileToScreen(bp.width, bp.height, 0),
      tileToScreen(0, bp.height, 0),
    ];
    const minX = Math.floor(Math.min(...corners.map((c) => c.x)) - 38);
    const maxX = Math.ceil(Math.max(...corners.map((c) => c.x)) + 38);
    const minY = Math.floor(Math.min(...corners.map((c) => c.y)) - 76);
    const maxY = Math.ceil(Math.max(...corners.map((c) => c.y)) + 44);
    const w = maxX - minX;
    const h = maxY - minY;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const sampleImg = (img: HTMLImageElement): Uint8ClampedArray => {
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const cc = c.getContext('2d')!;
      cc.imageSmoothingEnabled = false;
      cc.drawImage(img, 0, 0);
      return cc.getImageData(0, 0, img.width, img.height).data;
    };
    const stoneData = sampleImg(atlas.caveFloor);
    const mossData = sampleImg(atlas.caveFloorMoss);
    const wallRockData = sampleImg(atlas.caveWallRock);
    const sw = atlas.caveFloor.width;
    const sh = atlas.caveFloor.height;
    const wrW = atlas.caveWallRock.width;
    const wrH = atlas.caveWallRock.height;

    const out = ctx.createImageData(w, h);
    const d = out.data;
    const mask = new Uint8Array(w * h);
    const depthBuf = new Uint8Array(w * h);
    const isMossyTier = bp.biome === 'fungal_grotto';
    const isWarrenTier = bp.biome === 'goblin_warren';
    const isCrystalTier = bp.biome === 'crystal_sanctum';
    const mossThreshold = isMossyTier ? 0.5 : isWarrenTier ? 0.68 : 0.72;

    // Pass 1: Continuous organic floor pixels + smooth fBM moss blending + rim shading
    for (let py = 0; py < h; py++) {
      const wy = minY + py;
      for (let px = 0; px < w; px++) {
        const wx = minX + px;
        const tile = screenToTile(wx, wy, 0);
        const sample = sampleCaveFloorAt(bp, tile.x, tile.y);
        if (!sample.walkable) continue;

        const mIdx = py * w + px;
        mask[mIdx] = 1;
        depthBuf[mIdx] = Math.min(255, Math.round(sample.depth * 255));

        const u = ((wx % sw) + sw) % sw;
        const v = ((wy % sh) + sh) % sh;
        const si = (v * sw + u) * 4;

        let mossN =
          fbm2D(tile.x * 0.55, tile.y * 0.55, salt + 101) +
          (valueNoise2D(tile.x * 2.1, tile.y * 2.1, salt + 137) - 0.5) * 0.24;
        if (isMossyTier && sample.depth < 0.28) {
          mossN += 0.08;
        }
        const src = mossN > mossThreshold ? mossData : stoneData;

        let r = src[si];
        let g = src[si + 1];
        let b = src[si + 2];

        // Stepped rock-edge rim shading so floor feels carved naturally into the cavern slab
        if (sample.depth < 0.08) {
          r = Math.round(r * 0.64 + 44 * 0.36);
          g = Math.round(g * 0.64 + 47 * 0.36);
          b = Math.round(b * 0.64 + 54 * 0.36);
        } else if (sample.depth < 0.18) {
          r = Math.round(r * 0.82 + 44 * 0.18);
          g = Math.round(g * 0.82 + 47 * 0.18);
          b = Math.round(b * 0.82 + 54 * 0.18);
        } else if (sample.depth > 0.55 && fbm2D(tile.x * 0.9, tile.y * 0.9, salt + 173) > 0.52) {
          // Subtle worn-path luma lift guiding the eye through chamber centers
          r = Math.min(255, r + 6);
          g = Math.min(255, g + 6);
          b = Math.min(255, b + 5);
        }

        // Subtle biome floor color grading (purely atmospheric, zero gameplay penalties!)
        if (isMossyTier) {
          r = Math.max(0, r - 6);
          g = Math.min(255, g + 6);
          b = Math.min(255, b + 4);
        } else if (isWarrenTier) {
          r = Math.min(255, r + 10);
          g = Math.min(255, g + 3);
          b = Math.max(0, b - 8);
        } else if (isCrystalTier) {
          r = Math.max(0, r - 8);
          g = Math.min(255, g + 2);
          b = Math.min(255, b + 12);
        }

        const oi = mIdx * 4;
        d[oi] = r;
        d[oi + 1] = g;
        d[oi + 2] = b;
        d[oi + 3] = 255;
      }
    }

    // Pass 1.5: 1-pass connected-component BFS cleanup so ZERO detached noise specks float in void
    const spawnScr = tileToScreen(bp.spawnTx, bp.spawnTy, 0);
    let sx = Math.max(0, Math.min(w - 1, Math.round(spawnScr.x - minX)));
    let sy = Math.max(0, Math.min(h - 1, Math.round(spawnScr.y - minY)));
    if (mask[sy * w + sx] !== 1) {
      let found = false;
      for (let rad = 1; rad <= 16 && !found; rad++) {
        for (let oy = -rad; oy <= rad && !found; oy++) {
          for (let ox = -rad; ox <= rad; ox++) {
            const tx = sx + ox;
            const ty = sy + oy;
            if (tx >= 0 && ty >= 0 && tx < w && ty < h && mask[ty * w + tx] === 1) {
              sx = tx;
              sy = ty;
              found = true;
              break;
            }
          }
        }
      }
    }
    if (mask[sy * w + sx] === 1) {
      const visited = new Uint8Array(w * h);
      const queue = new Int32Array(w * h);
      let qh = 0;
      let qt = 0;
      const start = sy * w + sx;
      visited[start] = 1;
      queue[qt++] = start;
      while (qh < qt) {
        const idx = queue[qh++];
        const px = idx % w;
        const py = (idx - px) / w;
        if (px > 0) {
          const ni = idx - 1;
          if (mask[ni] === 1 && !visited[ni]) {
            visited[ni] = 1;
            queue[qt++] = ni;
          }
        }
        if (px < w - 1) {
          const ni = idx + 1;
          if (mask[ni] === 1 && !visited[ni]) {
            visited[ni] = 1;
            queue[qt++] = ni;
          }
        }
        if (py > 0) {
          const ni = idx - w;
          if (mask[ni] === 1 && !visited[ni]) {
            visited[ni] = 1;
            queue[qt++] = ni;
          }
        }
        if (py < h - 1) {
          const ni = idx + w;
          if (mask[ni] === 1 && !visited[ni]) {
            visited[ni] = 1;
            queue[qt++] = ni;
          }
        }
      }
      for (let i = 0; i < mask.length; i++) {
        if (mask[i] === 1 && !visited[i]) {
          mask[i] = 0;
          depthBuf[i] = 0;
          d[i * 4 + 3] = 0;
        }
      }
    }

    // Pass 1.6: Damp cavern mineral puddles & scattered 2–5px stone pebbles / rubble chips
    const puddleCount =
      bp.entrance.tier === 'abyssal_depths'
        ? 3
        : bp.entrance.tier === 'crystal_cavern'
          ? 2
          : 1 + (bp.seedHash & 1);
    const puddles: Array<{ cx: number; cy: number; rx: number; ry: number }> = [];
    let pSeed = (bp.seedHash & 0xffff) + 773;
    const pRand = () => {
      pSeed = (Math.imul(pSeed, 1664525) + 1013904223) >>> 0;
      return pSeed / 4294967296;
    };
    for (let tries = 0; tries < 90 && puddles.length < puddleCount; tries++) {
      const tx = 2 + pRand() * (bp.width - 4);
      const ty = 2 + pRand() * (bp.height - 4);
      const s = sampleCaveFloorAt(bp, tx, ty);
      if (!s.walkable || s.depth < 0.25) continue;
      if (Math.hypot(tx - bp.spawnTx, ty - bp.spawnTy) < 2.4) continue;
      if (Math.hypot(tx - bp.exitArchTx, ty - bp.exitArchTy) < 2.4) continue;
      if (puddles.some((pd) => Math.hypot(tx - pd.cx, ty - pd.cy) < 4.0)) continue;
      puddles.push({ cx: tx, cy: ty, rx: 0.45 + pRand() * 0.35, ry: 0.42 + pRand() * 0.32 });
    }
    this.puddleCenters.length = 0;
    for (let pi = 0; pi < puddles.length; pi++) {
      const pd = puddles[pi];
      const sc = tileToScreen(pd.cx, pd.cy, 0);
      this.puddleCenters.push({ x: Math.round(sc.x), y: Math.round(sc.y), phase: pi * 1.9 + 0.4 });
    }
    for (const pd of puddles) {
      const scr = tileToScreen(pd.cx, pd.cy, 0);
      const prx = Math.round(pd.rx * 32);
      const pry = Math.round(pd.ry * 16);
      const bx0 = Math.max(0, Math.floor(scr.x - minX - prx - 6));
      const bx1 = Math.min(w - 1, Math.ceil(scr.x - minX + prx + 6));
      const by0 = Math.max(0, Math.floor(scr.y - minY - pry - 6));
      const by1 = Math.min(h - 1, Math.ceil(scr.y - minY + pry + 6));
      for (let py = by0; py <= by1; py++) {
        for (let px = bx0; px <= bx1; px++) {
          const idx = py * w + px;
          if (mask[idx] !== 1) continue;
          const dx = (minX + px - scr.x) / Math.max(1, prx);
          const dy = (minY + py - scr.y) / Math.max(1, pry);
          const warp = (valueNoise2D((minX + px) * 0.12, (minY + py) * 0.12, salt + 313) - 0.5) * 0.32;
          const dd = Math.hypot(dx, dy) + warp;
          if (dd > 1.05) continue;
          const oi = idx * 4;
          if (dd > 0.88) {
            // Wet darkened stone rim (#25272C)
            d[oi] = Math.round(d[oi] * 0.55 + 37 * 0.45);
            d[oi + 1] = Math.round(d[oi + 1] * 0.55 + 39 * 0.45);
            d[oi + 2] = Math.round(d[oi + 2] * 0.55 + 44 * 0.45);
          } else {
            const inner = dd < 0.48 ? [90, 132, 138] : [58, 86, 96];
            d[oi] = Math.round(d[oi] * 0.25 + inner[0] * 0.75);
            d[oi + 1] = Math.round(d[oi + 1] * 0.25 + inner[1] * 0.75);
            d[oi + 2] = Math.round(d[oi + 2] * 0.25 + inner[2] * 0.75);
            if (hash2D(px, py, salt + 509) > 0.985 && dd < 0.65) {
              // Tiny Highland specular glint (#92C8C8)
              d[oi] = 146;
              d[oi + 1] = 200;
              d[oi + 2] = 200;
            }
          }
        }
      }
    }

    const pebbleTarget =
      bp.entrance.tier === 'abyssal_depths'
        ? 140
        : bp.entrance.tier === 'crystal_cavern'
          ? 100
          : bp.entrance.tier === 'winding_mine'
            ? 68
            : 44;
    let pebblesPlaced = 0;
    for (let tries = 0; tries < pebbleTarget * 18 && pebblesPlaced < pebbleTarget; tries++) {
      const px = 2 + Math.floor(pRand() * (w - 4));
      const py = 2 + Math.floor(pRand() * (h - 4));
      const idx = py * w + px;
      if (mask[idx] !== 1) continue;
      // Bias debris concentration near cavern rim bases (depth < 0.35)
      if (depthBuf[idx] >= 90 && pRand() > 0.28) continue;
      const pw = 2 + (pRand() > 0.55 ? 1 : 0) + (pRand() > 0.85 ? 1 : 0);
      const ph = 1 + (pRand() > 0.45 ? 1 : 0);
      // Draw crisp shadow underside + stone pebble body + top-left highlight
      for (let oy = 0; oy < ph + 1; oy++) {
        for (let ox = 0; ox < pw; ox++) {
          const tx = px + ox;
          const ty = py + oy;
          if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
          const pIdx = ty * w + tx;
          if (mask[pIdx] !== 1) continue;
          const oi = pIdx * 4;
          if (oy === ph) {
            d[oi] = 30;
            d[oi + 1] = 32;
            d[oi + 2] = 36;
          } else if (oy === 0 && ox === 0) {
            d[oi] = 110;
            d[oi + 1] = 112;
            d[oi + 2] = 108;
          } else {
            d[oi] = 74;
            d[oi + 1] = 77;
            d[oi + 2] = 80;
          }
        }
      }
      pebblesPlaced++;
    }

    // Pass 2a: Crisp 1px weathered-stone top-lip highlight along south-facing brink
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const idx = py * w + px;
        if (mask[idx] !== 1) continue;
        if (py + 1 >= h || mask[(py + 1) * w + px] === 0) {
          const oi = idx * 4;
          d[oi] = Math.min(255, d[oi] + 12);
          d[oi + 1] = Math.min(255, d[oi + 1] + 12);
          d[oi + 2] = Math.min(255, d[oi + 2] + 11);
        }
      }
    }

    // Linear O(w*h) distance scans for south cutaway lip (distAbove) & north rising back walls (distBelow)
    const maxLipCap = 12;
    const maxWallCap = 54;
    const distAboveArr = new Uint8Array(w * h);
    const distBelowArr = new Uint8Array(w * h);
    for (let px = 0; px < w; px++) {
      let lastFloorY = -999;
      for (let py = 0; py < h; py++) {
        const idx = py * w + px;
        if (mask[idx] === 1) {
          lastFloorY = py;
        } else {
          const da = py - lastFloorY;
          if (da >= 1 && da <= maxLipCap) distAboveArr[idx] = da;
        }
      }
      let nextFloorY = 999999;
      for (let py = h - 1; py >= 0; py--) {
        const idx = py * w + px;
        if (mask[idx] === 1) {
          nextFloorY = py;
        } else {
          const db = nextFloorY - py;
          if (db >= 1 && db <= maxWallCap) distBelowArr[idx] = db;
        }
      }
    }

    // Precompute smooth horizontal northern-rim support so back walls taper gracefully at shoulders!
    const northBaseY = new Int32Array(w * h).fill(-1);
    const wallSupport = new Float32Array(w * h);
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const idx = py * w + px;
        if (mask[idx] === 1 && (py === 0 || mask[idx - w] === 0)) {
          northBaseY[idx] = py;
        }
      }
    }
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const idx = py * w + px;
        if (northBaseY[idx] < 0) continue;
        let hits = 0;
        let total = 0;
        for (let ox = -10; ox <= 10; ox++) {
          const cx = px + ox;
          if (cx < 0 || cx >= w) continue;
          total++;
          for (let oy = -6; oy <= 6; oy++) {
            const cy = py + oy;
            if (cy >= 0 && cy < h && northBaseY[cy * w + cx] >= 0) {
              hits++;
              break;
            }
          }
        }
        wallSupport[idx] = total > 0 ? hits / total : 0;
      }
    }

    // Pass 2b: South cutaway cliff lip (priority) + natural stratified rising north cave back walls!
    for (let py = 0; py < h; py++) {
      const wy = minY + py;
      for (let px = 0; px < w; px++) {
        const idx = py * w + px;
        if (mask[idx] === 1) continue;
        const wx = minX + px;
        const oi = idx * 4;

        const lipDepth = Math.max(
          6,
          Math.min(10, Math.round(7.5 + (valueNoise2D(wx * 0.045, wy * 0.045, salt + 211) - 0.5) * 3.8)),
        );
        const distAbove = distAboveArr[idx];
        if (distAbove > 0 && distAbove <= lipDepth) {
          if (distAbove === lipDepth) {
            d[oi] = 30;
            d[oi + 1] = 32;
            d[oi + 2] = 36;
            d[oi + 3] = 255;
            continue;
          }
          const u = ((wx % sw) + sw) % sw;
          const v = (((wy + distAbove * 2) % sh) + sh) % sh;
          const si = (v * sw + u) * 4;
          const t = distAbove / lipDepth;
          const stoneMul = 0.58 - t * 0.2;
          const baseTone =
            distAbove <= 2
              ? [74, 77, 80] // #4A4D50 upper slate lip
              : distAbove <= Math.ceil(lipDepth * 0.62)
                ? [52, 54, 60] // #34363C mid strata
                : [37, 39, 44]; // #25272C lower lip
          d[oi] = Math.round(stoneData[si] * stoneMul * 0.48 + baseTone[0] * 0.52);
          d[oi + 1] = Math.round(stoneData[si + 1] * stoneMul * 0.48 + baseTone[1] * 0.52);
          d[oi + 2] = Math.round(stoneData[si + 2] * stoneMul * 0.48 + baseTone[2] * 0.52);
          d[oi + 3] = 255;
          continue;
        }

        // Natural stratified rising back walls along NORTH / UPPER cavern rims (ZERO foreground occlusion!)
        const distBelow = distBelowArr[idx];
        if (distBelow > 0) {
          const basePy = py + distBelow;
          const baseIdx = basePy < h ? basePy * w + px : -1;
          const sup = baseIdx >= 0 ? wallSupport[baseIdx] : 0;
          const peakNoise = fbm2D(wx * 0.022, basePy * 0.015, salt + 431);
          const shoulderTaper = Math.max(0.28, Math.min(1, sup * 1.15));
          const localMaxH = Math.round((24 + peakNoise * 28) * shoulderTaper);
          if (distBelow <= localMaxH) {
            if (distBelow <= 3) {
              // Deep shadowed base crease anchoring back wall organically into floor
              const cVal = distBelow === 1 ? [30, 32, 36] : [37, 39, 44];
              d[oi] = cVal[0];
              d[oi + 1] = cVal[1];
              d[oi + 2] = cVal[2];
              d[oi + 3] = 255;
              continue;
            }
            const overhangStart = Math.max(5, localMaxH - 6);
            if (distBelow > overhangStart) {
              // Organic jagged ceiling overhang fading cleanly into #14161A abyss
              const jag = valueNoise2D(wx * 0.14, wy * 0.08, salt + 601);
              const tTop = (distBelow - overhangStart) / Math.max(1, localMaxH - overhangStart);
              if (tTop + (jag - 0.5) * 0.5 > 0.92) continue;
              const col = tTop > 0.55 ? [20, 22, 26] : tTop > 0.25 ? [30, 32, 36] : [37, 39, 44];
              d[oi] = col[0];
              d[oi + 1] = col[1];
              d[oi + 2] = col[2];
              d[oi + 3] = 255;
              continue;
            }
            // Gently warped real cave_wall_rock sample so zero visible tiling repeats
            const warpX = Math.round((fbm2D(wx * 0.03, wy * 0.03, salt + 709) - 0.5) * 14);
            const warpY = Math.round((valueNoise2D(wx * 0.04, wy * 0.04, salt + 719) - 0.5) * 8);
            const u = (((wx + warpX) % wrW) + wrW) % wrW;
            const v = (((wy + warpY) % wrH) + wrH) % wrH;
            const si = (v * wrW + u) * 4;
            const wrA = wallRockData[si + 3];
            const lum =
              wrA >= 128
                ? wallRockData[si] * 0.3 + wallRockData[si + 1] * 0.59 + wallRockData[si + 2] * 0.11
                : 72;
            const ht = distBelow / Math.max(1, localMaxH);
            // Vertical fissure cracks + horizontal strata ledges
            const fissure = valueNoise2D(wx * 0.11, wy * 0.025, salt + 823);
            const strata = Math.sin((distBelow + warpY * 0.6) * 0.48 + valueNoise2D(wx * 0.05, 0, salt + 829) * 3.0);
            let r: number;
            let g: number;
            let b: number;
            if (fissure < 0.16) {
              r = 30;
              g = 32;
              b = 36;
            } else if (strata > 0.72 || lum > 118) {
              r = 108;
              g = 110;
              b = 108;
            } else if (lum > 76 || strata > 0.15) {
              r = 74;
              g = 77;
              b = 80;
            } else {
              r = 52;
              g = 54;
              b = 60;
            }
            // Subtle cool darkening near floor base & upper ceiling overhang
            const envShade = ht < 0.22 ? 0.78 + ht : ht > 0.75 ? 1.0 - (ht - 0.75) * 0.9 : 1.0;
            r = Math.round(r * envShade);
            g = Math.round(g * envShade);
            b = Math.round(b * envShade);

            // Hanging cavern moss tendrils in mossy_grotto/winding_mine, mineral glints in crystal/abyssal!
            if (isMossyTier) {
              const mossStreak = valueNoise2D(wx * 0.16, wy * 0.035, salt + 911);
              if (ht > 0.36 && mossStreak > 0.56) {
                const mu = ((wx % sw) + sw) % sw;
                const mv = ((wy % sh) + sh) % sh;
                const msi = (mv * sw + mu) * 4;
                r = Math.round(mossData[msi] * 0.55 + 50 * 0.45);
                g = Math.round(mossData[msi + 1] * 0.65 + 78 * 0.35);
                b = Math.round(mossData[msi + 2] * 0.55 + 50 * 0.45);
              }
            } else if (fissure > 0.76 && hash2D(wx >> 1, wy >> 1, salt + 947) > 0.94) {
              // Sparse cool Highland teal mineral glint inside deep rock crevices
              r = 146;
              g = 200;
              b = 200;
            } else if (fissure > 0.62 && hash2D(wx >> 2, wy >> 2, salt + 953) > 0.92) {
              r = 78;
              g = 136;
              b = 140;
            }

            d[oi] = r;
            d[oi + 1] = g;
            d[oi + 2] = b;
            d[oi + 3] = 255;
            continue;
          }
        }

        // Crisp 1px #1E2024 outline along side edges
        const adj1 = (px > 0 && mask[idx - 1] === 1) || (px < w - 1 && mask[idx + 1] === 1);
        if (adj1) {
          d[oi] = 30;
          d[oi + 1] = 32;
          d[oi + 2] = 36;
          d[oi + 3] = 255;
        }
      }
    }

    ctx.putImageData(out, 0, 0);
    const floorTex = Texture.from(canvas);
    floorTex.source.scaleMode = 'nearest';
    const floorSprite = new Sprite(floorTex);
    floorSprite.x = minX;
    floorSprite.y = minY;
    this.groundLayer.addChild(floorSprite);

    // Pass 3: Pre-bake smooth organic cyan F3 boundary contour texture
    const contourCanvas = document.createElement('canvas');
    contourCanvas.width = w;
    contourCanvas.height = h;
    const cctx = contourCanvas.getContext('2d');
    if (cctx) {
      cctx.imageSmoothingEnabled = false;
      const cout = cctx.createImageData(w, h);
      const cd = cout.data;
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const idx = py * w + px;
          if (mask[idx] !== 1) continue;
          const border =
            px === 0 ||
            py === 0 ||
            px === w - 1 ||
            py === h - 1 ||
            mask[idx - 1] === 0 ||
            mask[idx + 1] === 0 ||
            mask[idx - w] === 0 ||
            mask[idx + w] === 0;
          if (!border) continue;
          const oi = idx * 4;
          cd[oi] = 82;
          cd[oi + 1] = 200;
          cd[oi + 2] = 232;
          cd[oi + 3] = 225;
        }
      }
      cctx.putImageData(cout, 0, 0);
      const contourTex = Texture.from(contourCanvas);
      contourTex.source.scaleMode = 'nearest';
      const contourSpr = new Sprite(contourTex);
      contourSpr.x = minX;
      contourSpr.y = minY;
      contourSpr.zIndex = 999998;
      contourSpr.visible = this.showDebugHitboxes;
      this.debugContourSprite = contourSpr;
      this.objectLayer.addChild(contourSpr);
    }
  }

  getElevationAt(_tx: number, _ty: number): number {
    return 0;
  }

  private isTileWalkable(tx: number, ty: number): boolean {
    return sampleCaveFloorAt(this.blueprint, tx, ty).walkable;
  }

  resolveMovement(targetTx: number, targetTy: number, fromTx?: number, fromTy?: number): { tx: number; ty: number } {
    const pad = 0.22;
    const diag = pad * 0.72;
    let rtx = targetTx;
    let rty = targetTy;

    const tileBlocked = (tx: number, ty: number): boolean => {
      return (
        !this.isTileWalkable(tx, ty) ||
        !this.isTileWalkable(tx - pad, ty) ||
        !this.isTileWalkable(tx + pad, ty) ||
        !this.isTileWalkable(tx, ty - pad) ||
        !this.isTileWalkable(tx, ty + pad) ||
        !this.isTileWalkable(tx - diag, ty - diag) ||
        !this.isTileWalkable(tx + diag, ty - diag) ||
        !this.isTileWalkable(tx - diag, ty + diag) ||
        !this.isTileWalkable(tx + diag, ty + diag)
      );
    };

    if (fromTx !== undefined && fromTy !== undefined) {
      if (tileBlocked(rtx, rty)) {
        const dx = targetTx - fromTx;
        const dy = targetTy - fromTy;
        const canSlideX = !tileBlocked(targetTx, fromTy);
        const canSlideY = !tileBlocked(fromTx, targetTy);

        let bestTx = fromTx;
        let bestTy = fromTy;
        let bestMoved = 0;

        if (canSlideX) {
          const moved = Math.abs(targetTx - fromTx);
          if (moved > bestMoved) {
            bestMoved = moved;
            bestTx = targetTx;
            bestTy = fromTy;
          }
        }
        if (canSlideY) {
          const moved = Math.abs(targetTy - fromTy);
          if (moved > bestMoved) {
            bestMoved = moved;
            bestTx = fromTx;
            bestTy = targetTy;
          }
        }

        // Curved wall-sliding via numeric gradient of the continuous scalar field
        const stepLen = Math.hypot(dx, dy);
        if (stepLen > 1e-5 && bestMoved < stepLen * 0.55) {
          const eps = 0.12;
          const gx =
            sampleCaveFloorAt(this.blueprint, fromTx + eps, fromTy).field -
            sampleCaveFloorAt(this.blueprint, fromTx - eps, fromTy).field;
          const gy =
            sampleCaveFloorAt(this.blueprint, fromTx, fromTy + eps).field -
            sampleCaveFloorAt(this.blueprint, fromTx, fromTy - eps).field;
          const gLen = Math.hypot(gx, gy);
          if (gLen > 1e-5) {
            const nx = gx / gLen;
            const ny = gy / gLen;
            // Unit tangent perpendicular to the outward/inward normal
            const tanX = -ny;
            const tanY = nx;
            const proj = dx * tanX + dy * tanY;
            if (Math.abs(proj) > 1e-5) {
              for (const nudge of [0, 0.04, 0.08]) {
                const candTx = fromTx + tanX * proj + nx * Math.abs(proj) * nudge;
                const candTy = fromTy + tanY * proj + ny * Math.abs(proj) * nudge;
                if (!tileBlocked(candTx, candTy)) {
                  const moved = Math.hypot(candTx - fromTx, candTy - fromTy);
                  if (moved > bestMoved) {
                    bestMoved = moved;
                    bestTx = candTx;
                    bestTy = candTy;
                  }
                  break;
                }
              }
            }
          }
        }

        rtx = bestTx;
        rty = bestTy;
      }
    } else if (tileBlocked(rtx, rty)) {
      const cx = Math.floor(rtx) + 0.5;
      const cy = Math.floor(rty) + 0.5;
      if (this.isTileWalkable(cx, cy)) {
        rtx = cx;
        rty = cy;
      } else {
        return { tx: this.blueprint.spawnTx, ty: this.blueprint.spawnTy };
      }
    }

    const pos = tileToScreen(rtx, rty, 0);
    let px = pos.x;
    let py = pos.y;
    const prx = 7;
    const pry = 3.5;

    const pushEllipse = (cx: number, cy: number, rx: number, ry: number) => {
      const nx = (px - cx) / rx;
      const ny = (py - cy) / ry;
      const d = Math.hypot(nx, ny);
      if (d < 1.0) {
        if (d < 0.0001) py = cy + ry;
        else {
          px = cx + (nx / d) * rx;
          py = cy + (ny / d) * ry;
        }
      }
    };

    for (const ov of this.oreVisuals) {
      if (ov.removed) continue;
      pushEllipse(ov.colX, ov.colY, ov.colRx + prx, ov.colRy + pry);
    }
    for (const ch of this.chestVisuals) {
      pushEllipse(ch.pos.x, ch.pos.y - 4, this.chestColRx + prx, this.chestColRy + pry);
    }

    const resolved = screenToTile(px, py, 0);
    if (!tileBlocked(resolved.x, resolved.y)) {
      return { tx: resolved.x, ty: resolved.y };
    }
    return { tx: rtx, ty: rty };
  }

  isPositionBlockedForSpawn(tx: number, ty: number): boolean {
    const pad = 0.42;
    const center = sampleCaveFloorAt(this.blueprint, tx, ty);
    if (!center.walkable || center.depth < 0.18) {
      return true;
    }
    if (
      !this.isTileWalkable(tx - pad, ty) ||
      !this.isTileWalkable(tx + pad, ty) ||
      !this.isTileWalkable(tx, ty - pad) ||
      !this.isTileWalkable(tx, ty + pad)
    ) {
      return true;
    }
    for (const ov of this.oreVisuals) {
      if (!ov.removed && Math.hypot(tx - ov.spec.tx, ty - ov.spec.ty) < 1.2) return true;
    }
    for (const ch of this.chestVisuals) {
      if (Math.hypot(tx - ch.spec.tx, ty - ch.spec.ty) < 1.2) return true;
    }
    return false;
  }

  findSafeSpawnPosition(tx: number, ty: number): { tx: number; ty: number } {
    if (!this.isPositionBlockedForSpawn(tx, ty)) return { tx, ty };
    for (let r = 0.5; r <= 7.0; r += 0.5) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const cx = tx + Math.cos(a) * r;
        const cy = ty + Math.sin(a) * r;
        if (!this.isPositionBlockedForSpawn(cx, cy)) return { tx: cx, ty: cy };
      }
    }
    return { tx: this.blueprint.spawnTx, ty: this.blueprint.spawnTy };
  }

  isNearExitArch(playerTx: number, playerTy: number): boolean {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    return Math.hypot(pPos.x - this.exitPos.x, (pPos.y - (this.exitPos.y + 8)) * 1.6) <= 46;
  }

  findNearbyChest(playerTx: number, playerTy: number): { id: string; label: string } | null {
    for (const ch of this.chestVisuals) {
      if (Math.hypot(playerTx - ch.spec.tx, playerTy - ch.spec.ty) <= 1.85) {
        return { id: ch.spec.id, label: ch.spec.label };
      }
    }
    return null;
  }

  findNearbyPermanentSeam(playerTx: number, playerTy: number): { seam: CavePermanentSeamSpec; claimed: boolean } | null {
    if (!this.blueprint.permanentSeam) return null;
    const d = Math.hypot(playerTx - this.blueprint.permanentSeam.tx, playerTy - this.blueprint.permanentSeam.ty);
    if (d <= 2.15) {
      return { seam: this.blueprint.permanentSeam, claimed: this.seamClaimed };
    }
    return null;
  }

  claimPermanentSeam(): boolean {
    if (!this.blueprint.permanentSeam || this.seamClaimed) return false;
    this.seamClaimed = true;
    return true;
  }

  isSeamClaimed(): boolean {
    return this.seamClaimed;
  }

  findMinableInFront(playerTx: number, playerTy: number, facing: FacingDir): CaveOreVisual | null {
    const dirVec: Record<FacingDir, { dx: number; dy: number }> = {
      SE: { dx: 1, dy: 0 },
      SW: { dx: 0, dy: 1 },
      NE: { dx: 0, dy: -1 },
      NW: { dx: -1, dy: 0 },
    };
    const f = dirVec[facing];
    const pPos = tileToScreen(playerTx, playerTy, 0);
    const probePos = tileToScreen(playerTx + f.dx * 0.85, playerTy + f.dy * 0.85, 0);

    let best: CaveOreVisual | null = null;
    let bestScore = Infinity;
    for (const ov of this.oreVisuals) {
      if (ov.removed) continue;
      const distPlayer = Math.hypot(ov.colX - pPos.x, (ov.colY - pPos.y) * 2);
      if (distPlayer > 82) continue;
      const distProbe = Math.hypot(ov.colX - probePos.x, (ov.colY - probePos.y) * 2);
      const score = distProbe * 0.72 + distPlayer * 0.28;
      if ((distProbe <= 62 || distPlayer <= 50) && score < bestScore) {
        bestScore = score;
        best = ov;
      }
    }
    return best;
  }

  mineTarget(ov: CaveOreVisual, minePower: number): CaveMineResult {
    ov.shakeTimer = 0.24;

    if (ov.isPermanentSeam && this.blueprint.permanentSeam) {
      if (this.seamManualCooldown > 0) {
        return {
          hitWorldX: ov.colX,
          hitWorldY: ov.colY - 12,
          shattered: false,
          oreKind: ov.spec.kind,
          isPermanentSeam: true,
          drops: [],
          dropTx: ov.spec.tx,
          dropTy: ov.spec.ty,
        };
      }
      this.seamManualCooldown = 6.0;
      return {
        hitWorldX: ov.colX,
        hitWorldY: ov.colY - 12,
        shattered: true,
        oreKind: ov.spec.kind,
        isPermanentSeam: true,
        drops: [
          { itemId: this.blueprint.permanentSeam.itemId, count: 2 },
          { itemId: 'rough_stone', count: 1 },
        ],
        dropTx: ov.spec.tx,
        dropTy: ov.spec.ty,
      };
    }

    ov.hp = Math.max(0, ov.hp - minePower);
    const drops: Array<{ itemId: ItemId; count: number }> = [];
    let shattered = false;

    if (ov.hp <= 0) {
      shattered = true;
      ov.removed = true;
      ov.sprite.visible = false;
      switch (ov.spec.kind) {
        case 'silverOreNode':
          drops.push({ itemId: 'silver_ore', count: 3 }, { itemId: 'rough_stone', count: 1 });
          break;
        case 'goldOreNode':
          drops.push({ itemId: 'gold_ore', count: 3 }, { itemId: 'rough_stone', count: 1 });
          break;
        case 'crystalNode':
          drops.push({ itemId: 'highland_crystal', count: 2 }, { itemId: 'rough_stone', count: 1 });
          break;
        default:
          drops.push({ itemId: 'iron_ore', count: 3 }, { itemId: 'rough_stone', count: 1 });
          break;
      }
    }

    return {
      hitWorldX: ov.colX,
      hitWorldY: ov.colY - 12,
      shattered,
      oreKind: ov.spec.kind,
      drops,
      dropTx: ov.spec.tx,
      dropTy: ov.spec.ty,
    };
  }

  update(
    dt: number,
    timeSec: number,
    playerTx: number,
    playerTy: number,
    playerAlive: boolean,
    inventory: PlayerInventory,
    onCollected: (label: string) => void,
    combatPaused: boolean,
    villagersInCave: readonly VillagerRecord[] = [],
  ): EnemyStrikeEvent[] {
    let strikes: EnemyStrikeEvent[] = [];
    if (!combatPaused) {
      if (this.seamManualCooldown > 0) this.seamManualCooldown = Math.max(0, this.seamManualCooldown - dt);
      strikes = this.enemies.update(
        dt,
        playerTx,
        playerTy,
        playerAlive,
        (tx, ty, fromTx, fromTy) => this.resolveMovement(tx, ty, fromTx, fromTy),
        (tx, ty) => this.findSafeSpawnPosition(tx, ty),
        false,
      );
      this.pickups.update(dt, playerTx, playerTy, inventory, onCollected);
    }

    this.daylightGlow.alpha = 0.34 + Math.sin(timeSec * 0.9) * 0.04;
    for (const tv of this.torchVisuals) {
      const flicker = 0.88 + Math.sin(timeSec * 8.4 + tv.phase) * 0.08 + Math.sin(timeSec * 15.2 + tv.phase) * 0.04;
      tv.glow.alpha = 0.36 * flicker;
      const fIdx = Math.floor(timeSec * 7.5 + tv.phase) % this.torchFrames.length;
      if (tv.sprite.texture !== this.torchFrames[fIdx]) tv.sprite.texture = this.torchFrames[fIdx];
    }
    if (this.seamGlow) {
      const pulse = 0.3 + Math.sin(timeSec * 2.8) * 0.1;
      this.seamGlow.alpha = this.seamClaimed ? pulse * 1.1 : pulse;
      this.seamGlow.tint = this.seamClaimed ? 0x62f28a : 0xf6d878;
    }

    // Animate ambient scurrying cave critters (idle/scurry loop + startle away from player!)
    for (const cr of this.critters) {
      cr.animPhase += dt * (cr.kind === 'glowmoth' ? 10 : cr.startled ? 18 : 11);
      if (cr.kind === 'glowmoth') {
        const tx = cr.homeTx + Math.sin(timeSec * 0.85 + cr.animPhase * 0.02) * 1.15;
        const ty = cr.homeTy + Math.sin(timeSec * 1.7 + cr.animPhase * 0.02) * 0.55;
        const p = tileToScreen(tx, ty, 0);
        const bobY = Math.sin(timeSec * 3.1 + cr.animPhase * 0.05) * 4;
        cr.sprite.x = Math.round(p.x);
        cr.sprite.y = Math.round(p.y - 16 + bobY);
        cr.sprite.texture = cr.frames[Math.floor(timeSec * 8 + cr.homeTx) % 2];
        cr.sprite.zIndex = isoDepth(tx, ty, 0, 22);
        if (cr.glow) {
          cr.glow.x = cr.sprite.x;
          cr.glow.y = cr.sprite.y;
          cr.glow.alpha = 0.42 + Math.sin(timeSec * 4.5 + cr.homeTy) * 0.14;
        }
        continue;
      }

      if (!combatPaused) {
        const dPlayer = Math.hypot(cr.tx - playerTx, cr.ty - playerTy);
        if (dPlayer < 2.6) {
          const ang = Math.atan2(cr.ty - playerTy, cr.tx - playerTx);
          cr.vx = Math.cos(ang) * 3.4;
          cr.vy = Math.sin(ang) * 3.4;
          cr.startled = true;
          cr.timer = 0.55;
        } else {
          cr.timer -= dt;
          if (cr.timer <= 0) {
            cr.startled = false;
            const moving = Math.hypot(cr.vx, cr.vy) > 0.1;
            if (moving) {
              cr.vx = 0;
              cr.vy = 0;
              cr.timer = 0.7 + ((Math.sin(timeSec * 13.7 + cr.homeTx * 7) * 0.5 + 0.5) * 1.7);
            } else {
              const ang = Math.atan2(
                Math.sin(timeSec * 7.3 + cr.homeTy * 11),
                Math.cos(timeSec * 5.9 + cr.homeTx * 9),
              );
              const spd = 1.8 + (Math.sin(timeSec * 3.3 + cr.homeTx) * 0.5 + 0.5) * 0.7;
              cr.vx = Math.cos(ang) * spd;
              cr.vy = Math.sin(ang) * spd;
              cr.timer = 0.65 + (Math.cos(timeSec * 4.1 + cr.homeTy) * 0.5 + 0.5) * 0.9;
            }
          }
        }
        const spdNow = Math.hypot(cr.vx, cr.vy);
        if (spdNow > 0.05) {
          const nx = cr.tx + cr.vx * dt;
          const ny = cr.ty + cr.vy * dt;
          const s = sampleCaveFloorAt(this.blueprint, nx, ny);
          if (s.walkable && s.depth >= 0.14) {
            cr.tx = nx;
            cr.ty = ny;
          } else {
            cr.vx = -cr.vx * 0.7;
            cr.vy = -cr.vy * 0.7;
            cr.timer = 0.35;
          }
          const scrVelX = (cr.vx - cr.vy) * 24;
          cr.sprite.scale.x = scrVelX < -0.5 ? -1 : 1;
          cr.sprite.texture = cr.frames[Math.floor(cr.animPhase) % 2];
        } else {
          cr.sprite.texture = cr.frames[0];
        }
      }
      const p = tileToScreen(cr.tx, cr.ty, 0);
      cr.sprite.x = Math.round(p.x);
      cr.sprite.y = Math.round(p.y);
      cr.sprite.zIndex = isoDepth(cr.tx, cr.ty, 0, 6);
    }

    this.overlayGfx.clear();

    // Sunlit drifting dust motes / biome spores near Daylight Exit Arch
    const dustColor = CAVE_BIOME_DEFS[this.blueprint.biome].dustHex;
    for (const m of this.dustMotes) {
      const mx = Math.round(this.exitPos.x + m.offsetX + Math.sin(timeSec * m.speed + m.phase) * 9);
      const my = Math.round(this.exitPos.y + m.offsetY + Math.cos(timeSec * m.speed * 0.7 + m.phase) * 5);
      this.overlayGfx.rect(mx, my, 1, 1).fill({
        color: dustColor,
        alpha: 0.34 + Math.sin(timeSec * 1.9 + m.phase) * 0.16,
      });
    }
    // Tiny rising amber embers above standing cavern torches
    for (const tv of this.torchVisuals) {
      const rise = ((timeSec * 18 + tv.phase * 7) % 18);
      const ex = Math.round(tv.sprite.x + Math.sin(timeSec * 4.2 + tv.phase) * 3);
      const ey = Math.round(tv.sprite.y - 31 - rise);
      this.overlayGfx.rect(ex, ey, 1, 1).fill({
        color: PALETTE.amberBase,
        alpha: Math.max(0, 0.72 * (1 - rise / 18)),
      });
    }
    // Periodic concentric ceiling-drip ripples on damp cavern puddles
    for (const pd of this.puddleCenters) {
      const cyc = (timeSec * 0.55 + pd.phase) % 1.0;
      if (cyc < 0.55) {
        const t = cyc / 0.55;
        const rx = Math.round(2 + t * 9);
        const ry = Math.max(1, Math.round(rx * 0.48));
        this.overlayGfx
          .ellipse(pd.x, pd.y, rx, ry)
          .stroke({ color: t < 0.25 ? PALETTE.ivory : PALETTE.waterLight, width: 1, alpha: (1 - t) * 0.52 });
      }
    }
    for (let oi = 0; oi < this.oreVisuals.length; oi++) {
      const ov = this.oreVisuals[oi];
      if (ov.removed) continue;
      // Crystalline sparkle glints on Silver, Gold & Crystal veins
      if (ov.spec.kind !== 'ironOreNode') {
        const gPhase = Math.sin(timeSec * 2.6 + oi * 2.17);
        if (gPhase > 0.78) {
          const sx = Math.round(ov.colX + Math.cos(oi * 3.7) * 9);
          const sy = Math.round(ov.colY - 12 + Math.sin(oi * 2.3) * 6);
          const gCol =
            ov.spec.kind === 'goldOreNode'
              ? PALETTE.amberBase
              : ov.spec.kind === 'crystalNode'
                ? PALETTE.waterLight
                : PALETTE.ivory;
          this.overlayGfx.rect(sx, sy, 1, 1).fill({ color: PALETTE.ivory, alpha: 0.95 });
          this.overlayGfx.rect(sx - 1, sy, 1, 1).fill({ color: gCol, alpha: 0.7 });
          this.overlayGfx.rect(sx + 1, sy, 1, 1).fill({ color: gCol, alpha: 0.7 });
          this.overlayGfx.rect(sx, sy - 1, 1, 1).fill({ color: gCol, alpha: 0.7 });
          this.overlayGfx.rect(sx, sy + 1, 1, 1).fill({ color: gCol, alpha: 0.7 });
        }
      }
      const base = tileToScreen(ov.spec.tx, ov.spec.ty, 0);
      if (ov.shakeTimer > 0) {
        ov.shakeTimer = Math.max(0, ov.shakeTimer - dt);
        ov.sprite.x = Math.round(base.x + Math.sin(ov.shakeTimer * 70) * 2.5);
      } else {
        ov.sprite.x = Math.round(base.x);
      }
      if (!ov.isPermanentSeam && ov.hp < ov.maxHp) {
        const cx = Math.round(ov.colX);
        const cy = Math.round(ov.colY - 8);
        const hits = ov.maxHp - ov.hp;
        this.overlayGfx.rect(cx - 5, cy - 2, 4, 1).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 1, cy - 1, 5, 1).fill({ color: PALETTE.ink });
        if (hits >= 2) {
          this.overlayGfx.rect(cx - 3, cy - 5, 2, 6).fill({ color: PALETTE.ink });
          this.overlayGfx.rect(cx + 2, cy - 4, 2, 5).fill({ color: PALETTE.ivory });
        }
      }
    }

    // Crisp overhead pixel beacon on Permanent Infinite Ore Seam (Amber `!` = Unclaimed, Emerald Diamond = Claimed!)
    if (this.seamVisual && this.blueprint.permanentSeam) {
      const sx = Math.round(this.seamVisual.colX);
      const sy = Math.round(this.seamVisual.colY - 46 + Math.sin(timeSec * 3.8) * 2);
      if (this.seamClaimed) {
        this.overlayGfx.poly([sx, sy - 6, sx + 5, sy, sx, sy + 6, sx - 5, sy]).fill({ color: PALETTE.ink });
        this.overlayGfx.poly([sx, sy - 4, sx + 3, sy, sx, sy + 4, sx - 3, sy]).fill({ color: 0x62f28a });
        this.overlayGfx.rect(sx - 1, sy - 1, 2, 2).fill({ color: PALETTE.ivory });
      } else {
        this.overlayGfx.rect(sx - 4, sy - 9, 8, 12).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(sx - 3, sy - 8, 6, 10).fill({ color: 0xf6d878 });
        this.overlayGfx.rect(sx - 1, sy - 7, 2, 5).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(sx - 1, sy - 1, 2, 2).fill({ color: PALETTE.ink });
      }
    }

    this.enemyRenderer.sync(this.enemies.enemies, timeSec, this.showDebugHitboxes, this.enemies.projectiles);
    this.villagerRenderer.sync(villagersInCave, timeSec, this.showDebugHitboxes, this.entrance.id);

    // Optional F3 Debug Hitbox Overlay (organic cyan contour sprite replaces square tile diamonds!)
    if (this.debugContourSprite) this.debugContourSprite.visible = this.showDebugHitboxes;
    this.debugLayer.clear();
    if (this.showDebugHitboxes) {
      for (const ov of this.oreVisuals) {
        if (ov.removed) continue;
        this.debugLayer
          .ellipse(ov.colX, ov.colY, ov.colRx, ov.colRy)
          .stroke({ color: ov.isPermanentSeam ? (this.seamClaimed ? 0x62f28a : 0xf6d878) : 0xeab444, width: ov.isPermanentSeam ? 1.8 : 1, alpha: 0.95 });
      }
      for (const ch of this.chestVisuals) {
        this.debugLayer
          .ellipse(ch.pos.x, ch.pos.y - 4, this.chestColRx, this.chestColRy)
          .stroke({ color: 0xeab444, width: 1, alpha: 0.95 });
      }
      this.debugLayer.ellipse(this.exitPos.x, this.exitPos.y + 8, 46, 28).stroke({ color: 0xff7733, width: 1.5, alpha: 0.95 });
      const pPos = tileToScreen(playerTx, playerTy, 0);
      this.debugLayer.ellipse(pPos.x, pPos.y, 7, 3.5).stroke({ color: 0x62f28a, width: 1.2, alpha: 1 });
    }

    return strikes;
  }

  getBiomeAmbient(): SceneAmbientOverride {
    const biome = this.entrance.biome ?? 'fungal_grotto';
    if (biome === 'crystal_sanctum') {
      return { ambientRgb: [0.24, 0.32, 0.46], shadowColor: 0x0e1828, shadowAlpha: 0.45, penumbra: 0.42 };
    }
    if (biome === 'goblin_warren') {
      return { ambientRgb: [0.28, 0.24, 0.26], shadowColor: 0x161218, shadowAlpha: 0.45, penumbra: 0.42 };
    }
    return { ambientRgb: [0.24, 0.29, 0.34], shadowColor: 0x101820, shadowAlpha: 0.45, penumbra: 0.42 };
  }

  collectPointLights(out: PointLightDesc[], timeSec: number, exteriorDaylight: number): void {
    const dayCol = exteriorDaylight > 0.2 ? 0xdbeeff : 0x6b84b8;
    out.push({
      x: this.exitPos.x,
      y: this.exitPos.y - 16,
      radius: 145,
      color: dayCol,
      intensity: 0.36 + exteriorDaylight * 0.66,
    });
    for (const tv of this.torchVisuals) {
      const flick = 0.9 + Math.sin(timeSec * 8.4 + tv.phase) * 0.07 + Math.sin(timeSec * 15.2 + tv.phase) * 0.03;
      out.push({
        x: tv.sprite.x,
        y: tv.sprite.y - 20,
        radius: 138 * (0.94 + flick * 0.06),
        color: 0xffaa52,
        intensity: 0.92 * flick,
      });
    }
    if (this.seamVisual && this.seamGlow) {
      const pulse = 0.85 + Math.sin(timeSec * 2.8) * 0.15;
      out.push({
        x: this.seamVisual.sprite.x,
        y: this.seamVisual.sprite.y - 14,
        radius: 112,
        color: this.seamClaimed ? 0x62f28a : 0xf6d878,
        intensity: 0.72 * pulse,
      });
    }
    for (const cr of this.critters) {
      if (cr.kind === 'glowmoth') {
        out.push({
          x: cr.sprite.x,
          y: cr.sprite.y,
          radius: 42,
          color: 0x92d8d8,
          intensity: 0.42,
          squashY: 0.9,
        });
      }
    }
  }

  serializeState(): CaveSaveState {
    return {
      minedNodeIds: this.oreVisuals.filter((o) => !o.isPermanentSeam && o.removed).map((o) => o.spec.id),
      enemies: this.enemies.serialize(),
      seamClaimed: this.seamClaimed,
    };
  }

  restoreState(state: CaveSaveState): void {
    const mined = new Set(state.minedNodeIds ?? []);
    for (const ov of this.oreVisuals) {
      if (ov.isPermanentSeam) continue;
      ov.removed = mined.has(ov.spec.id);
      ov.sprite.visible = !ov.removed;
      ov.hp = ov.removed ? 0 : ov.maxHp;
    }
    this.seamClaimed = Boolean(state.seamClaimed);
    this.enemies.deserialize(state.enemies);
    this.enemies.sanitizePositions((tx, ty) => this.findSafeSpawnPosition(tx, ty));
  }
}
