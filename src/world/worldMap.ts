import { Container, Graphics, Sprite } from 'pixi.js';
import { buildEnvTextures, type EnvTextureSet } from '../art/envSprites';
import type { RawImageAtlas } from '../art/spriteLoader';
import type { FacingDir } from '../art/playerSprites';
import type { CameraBounds } from '../engine/camera';
import { isoDepth, screenToTile, tileToScreen } from '../engine/iso';
import { PALETTE, type Season } from '../engine/palette';
import { hash2D } from '../engine/pixelCanvas';
import type { ItemId } from '../sim/items';
import type { WalkableWorld } from './interiorScene';
import { bakeForestTerrain } from './terrainBaker';

export interface BuildingDoorway {
  buildingId: string;
  interiorId: string;
  label: string;
  /** Exact doorway trigger center in world pixels (outside the building entrance) */
  doorWorldX: number;
  doorWorldY: number;
  triggerRadiusPx: number;
  /** Safe return position in overworld tile coords when exiting the building */
  returnTx: number;
  returnTy: number;
  returnFacing: FacingDir;
}

export type GroundKind = 'grass' | 'moss' | 'dirt' | 'stones';

export interface MapTile {
  kind: GroundKind;
  elevation: 0;
  solid: boolean;
}

export interface RawColliderSpec {
  /** Exact center in UNPADDED raw PNG pixel coordinates (immune to cast-shadow padding!) */
  cx: number;
  cy: number;
  /** Tight 2:1 isometric ellipse radii in logical pixels */
  rx: number;
  ry: number;
}

/** Pixel-measured ground footprint colliders inside unpadded public/assets/sprites/*.png */
const SPRITE_COLLIDERS: Partial<Record<PropDef['kind'], RawColliderSpec>> = {
  campTent: { cx: 59, cy: 66, rx: 38, ry: 18 },
  campfire: { cx: 21, cy: 45, rx: 17, ry: 8 },
  campBench: { cx: 34, cy: 31, rx: 28, ry: 13 },
  campSupplies: { cx: 28, cy: 32, rx: 21, ry: 11 },
  boulderCluster: { cx: 28, cy: 31, rx: 21, ry: 10 },
  ironOreNode: { cx: 28, cy: 31, rx: 21, ry: 10 },
  fallenLog: { cx: 29, cy: 31, rx: 24, ry: 11 },
  treeStump: { cx: 25, cy: 27, rx: 13, ry: 6.5 },
  forestOak: { cx: 50, cy: 124, rx: 12, ry: 6 },
  forestWoodland: { cx: 48, cy: 109, rx: 11, ry: 5.5 },
  forestPine: { cx: 37, cy: 118, rx: 10, ry: 5 },
  cypressTree: { cx: 14, cy: 89, rx: 6.5, ry: 3.5 },
};

export interface PropDef {
  id: string;
  kind:
    | 'campTent'
    | 'campfire'
    | 'campBench'
    | 'campSupplies'
    | 'boulderCluster'
    | 'ironOreNode'
    | 'fallenLog'
    | 'treeStump'
    | 'forestOak'
    | 'forestWoodland'
    | 'forestPine'
    | 'cypressTree'
    | 'berryBush'
    | 'fernFlowers'
    | 'mushrooms';
  tx: number;
  ty: number;
  anchorX: number;
  anchorY: number;
  depthBias?: number;
  occluder?: boolean;
  occludeBox?: { dx: number; dy: number; w: number; h: number };
}

export interface SpawnedProp {
  def: PropDef;
  sprite: Sprite;
  glowSprite?: Sprite;
  baseX: number;
  baseY: number;
  /** Resolved world-pixel collider center (computed from unpadded PNG top-left + SPRITE_COLLIDERS!) */
  colX: number;
  colY: number;
  colRx: number;
  colRy: number;
  hp: number;
  maxHp: number;
  shakeTimer: number;
  removed: boolean;
}

export interface ChopResult {
  hitWorldX: number;
  hitWorldY: number;
  felled: boolean;
  wasStump: boolean;
  drops: Array<{ itemId: ItemId; count: number }>;
  dropTx: number;
  dropTy: number;
}

export interface MineResult {
  hitWorldX: number;
  hitWorldY: number;
  shattered: boolean;
  isIron: boolean;
  drops: Array<{ itemId: ItemId; count: number }>;
  dropTx: number;
  dropTy: number;
}

/** Exact flame pixel socket measured inside public/assets/sprites/campfire.png (43x58) */
const CAMPFIRE_FLAME_SOCKET = { x: 21, y: 36 };

export class WorldMap implements WalkableWorld {
  readonly width = 56;
  readonly height = 56;
  readonly centerTx = 28;
  readonly centerTy = 28;
  readonly tiles: MapTile[][] = [];
  readonly props: PropDef[] = [];

  readonly groundLayer = new Container();
  readonly decalLayer = new Container();
  readonly objectLayer = new Container();
  readonly glowLayer = new Container();

  readonly campfireWorldPos = { x: 0, y: 0 };
  readonly doorways: BuildingDoorway[] = [];
  cameraBounds: CameraBounds = { minX: -740, maxX: 740, minY: 290, maxY: 1050 };

  private readonly atlas: RawImageAtlas;
  private envTextures!: EnvTextureSet;
  private spawnedProps: SpawnedProp[] = [];
  private readonly removedPropIds = new Set<string>();
  private groundGlows: Sprite[] = [];
  private pondRippleLayer = new Graphics();
  private damageBarLayer = new Graphics();
  private debugHitboxLayer = new Graphics();
  private currentSeason: Season = 'summer';
  showDebugHitboxes = false;

  /** Tight player boots footprint in 2:1 logical pixels (matches 17px wide hero_se boots!) */
  readonly playerCollider = { rx: 7, ry: 3.5 };

  // Forest pond anchor (spaced peacefully southeast of camp with open meadow & path between!)
  private readonly pondTile = { tx: 34.0, ty: 30.8 };

  constructor(atlas: RawImageAtlas, season: Season) {
    this.atlas = atlas;
    this.objectLayer.sortableChildren = true;
    this.glowLayer.sortableChildren = true;

    this.generateForestClearingLayout();
    this.rebuildTextures(season);
  }

  private generateForestClearingLayout(): void {
    const cx = this.centerTx;
    const cy = this.centerTy;

    // 1. Base terrain: spacious sunlit Highland meadow clearing surrounded by deep shaded mossy forest floor
    // Note: ZERO invisible grass walls! Only actual physical trunks, props, pond shoreline, and outer map limits block movement.
    for (let y = 0; y < this.height; y++) {
      const row: MapTile[] = [];
      for (let x = 0; x < this.width; x++) {
        const dx = (x - (cx + 0.8)) / 12.2;
        const dy = (y - (cy + 0.5)) / 10.6;
        const n = (hash2D(x, y, 31) - 0.5) * 0.22;
        const dist = Math.hypot(dx, dy) + n;
        const kind: GroundKind = dist > 0.96 ? 'moss' : 'grass';
        row.push({
          kind,
          elevation: 0,
          solid: false,
        });
      }
      this.tiles.push(row);
    }

    // 2. Open warm sandy camp clearing floor around tent & campfire + hearth stepping stones
    for (let y = cy - 4; y <= cy + 2; y++) {
      for (let x = cx - 4; x <= cx + 2; x++) {
        const d = Math.hypot((x - (cx - 1.0)) / 3.4, (y - (cy - 0.8)) / 2.9);
        if (d <= 1.05) {
          this.tiles[y][x].kind = 'dirt';
        }
      }
    }
    // Gentle stepping stones right around the campfire hearth and curving toward the pond
    const stoneCoords: Array<[number, number]> = [
      [cx, cy - 1],
      [cx + 1, cy - 1],
      [cx + 1, cy],
      [cx + 2, cy],
      [cx + 3, cy + 1],
    ];
    for (const [sx, sy] of stoneCoords) {
      this.tiles[sy][sx].kind = 'stones';
    }

    // Winding sandy woodland trails branching into the NE/SW forest and down to the pond bank
    const dirtTrail: Array<[number, number]> = [
      [cx + 2, cy - 2],
      [cx + 3, cy - 3],
      [cx + 4, cy - 4],
      [cx + 5, cy - 5],
      [cx + 6, cy - 6],
      [cx + 7, cy - 7],
      [cx + 8, cy - 8],
      [cx - 2, cy + 2],
      [cx - 3, cy + 3],
      [cx - 4, cy + 4],
      [cx - 5, cy + 5],
      [cx - 6, cy + 6],
      [cx - 7, cy + 7],
      [cx + 3, cy + 2],
      [cx + 4, cy + 2],
      [cx + 5, cy + 2],
    ];
    for (const [tx, ty] of dirtTrail) {
      if (tx >= 0 && ty >= 0 && tx < this.width && ty < this.height) {
        this.tiles[ty][tx].kind = 'dirt';
        this.tiles[ty][tx].solid = false;
      }
    }

    // 3. Pond collision is handled via exact 360-deg screen-space elliptical shoreline in resolveMovement/canStandAt

    // 4. Spacious Starting Camp Centerpiece Props (hitboxes auto-resolved from exact raw PNG sockets!)
    this.props.push({
      id: 'camp-tent',
      kind: 'campTent',
      tx: 25.4,
      ty: 25.4,
      anchorX: 0.48,
      anchorY: 0.82,
      depthBias: 110,
      occluder: true,
      occludeBox: { dx: -56, dy: -78, w: 112, h: 66 },
    });

    this.props.push({
      id: 'camp-fire',
      kind: 'campfire',
      tx: 28.6,
      ty: 27.4,
      anchorX: 0.5,
      anchorY: 0.84,
      depthBias: 24,
    });

    this.props.push({
      id: 'camp-supplies',
      kind: 'campSupplies',
      tx: 23.0,
      ty: 26.8,
      anchorX: 0.5,
      anchorY: 0.82,
    });

    this.props.push({
      id: 'camp-bench',
      kind: 'campBench',
      tx: 25.8,
      ty: 29.8,
      anchorX: 0.5,
      anchorY: 0.82,
    });

    // 5. Light, Intentional Clearing Accents + Minable Highland Rock Boulders & Surface Iron Ore Deposits
    const clearingDecor: Array<[PropDef['kind'], number, number]> = [
      ['fallenLog', 21.6, 30.8],
      ['treeStump', 22.8, 32.8],
      // Minable Highland Stone boulders
      ['boulderCluster', 31.6, 23.4],
      ['boulderCluster', 37.6, 29.8],
      ['boulderCluster', 20.6, 25.8],
      ['boulderCluster', 32.6, 35.8],
      // Minable surface Iron Ore outcrops (rarer metals await in enterable caves later!)
      ['ironOreNode', 30.2, 21.4],
      ['ironOreNode', 36.6, 26.2],
      ['ironOreNode', 20.0, 32.8],
      ['ironOreNode', 35.2, 35.6],
      // Natural woodland foliage
      ['berryBush', 21.8, 23.6],
      ['berryBush', 37.2, 33.4],
      ['berryBush', 27.4, 21.8],
      ['fernFlowers', 31.4, 33.4],
      ['fernFlowers', 36.2, 27.8],
      ['fernFlowers', 22.0, 28.6],
      ['mushrooms', 22.4, 31.6],
      ['mushrooms', 36.8, 32.2],
    ];

    const rockSites: Array<{ tx: number; ty: number }> = [];
    clearingDecor.forEach(([kind, tx, ty], i) => {
      if (kind === 'boulderCluster' || kind === 'ironOreNode') {
        rockSites.push({ tx, ty });
      }
      this.props.push({
        id: `decor-${i}`,
        kind,
        tx,
        ty,
        anchorX: 0.5,
        anchorY: 0.84,
        depthBias: kind === 'fernFlowers' || kind === 'mushrooms' ? -14 : 8,
      });
    });

    // 6. Dense Multi-Layered Highland Forest Surrounding the Clearing
    // Populates the ENTIRE visible world rectangle so even 32:9 ultrawide in Overview zoom
    // sees rich lush forest canopy on every edge—never bare ground or void!
    const centerScreen = tileToScreen(cx, cy, 0);
    const treeKinds: Array<PropDef['kind']> = ['forestOak', 'forestWoodland', 'forestPine', 'forestOak', 'cypressTree'];

    // Deterministic forest tree grid with organic jitter
    const step = 2.6;
    let treeId = 0;
    for (let gy = 4; gy < this.height - 4; gy += step) {
      for (let gx = 4; gx < this.width - 4; gx += step) {
        const jx = (hash2D(Math.floor(gx * 3), Math.floor(gy * 3), 101) - 0.5) * 1.45;
        const jy = (hash2D(Math.floor(gx * 3), Math.floor(gy * 3), 211) - 0.5) * 1.45;
        const tx = gx + jx;
        const ty = gy + jy;

        const scr = tileToScreen(tx, ty, 0);
        // Only spawn trees inside our 1600x880 baked forest terrain (+140px crown margin)
        if (
          Math.abs(scr.x - centerScreen.x) > 840 ||
          Math.abs(scr.y - centerScreen.y) > 490
        ) {
          continue;
        }

        // Keep central sunlit clearing & full pond shoreline generously open!
        const clearDist = Math.hypot((tx - (cx + 1.0)) / 10.8, (ty - (cy + 0.6)) / 9.2);
        if (clearDist < 1.0) continue;
        const pondClear = Math.hypot((tx - 35.0) / 5.4, (ty - 33.2) / 5.2);
        if (pondClear < 1.0) continue;

        // Keep the two winding woodland trails (NE and SW) open so the forest invites exploration!
        const onNeTrail = tx > cx + 1 && ty < cy - 1 && Math.abs((tx - cx) + (ty - cy)) < 2.2 && clearDist < 1.55;
        const onSwTrail = tx < cx - 1 && ty > cy + 1 && Math.abs((tx - cx) + (ty - cy)) < 2.2 && clearDist < 1.55;
        if (onNeTrail || onSwTrail) continue;

        // Keep trees clear of manually placed minable boulders & iron ore deposits
        if (rockSites.some((r) => Math.hypot(tx - r.tx, ty - r.ty) < 2.2)) continue;

        // Slightly sparser right around the clearing edge, denser deeper into the woods
        const roll = hash2D(Math.floor(gx * 7), Math.floor(gy * 7), 307);
        if (clearDist < 1.2 && roll < 0.25) continue;

        const kindIdx = Math.floor(hash2D(Math.floor(gx * 11), Math.floor(gy * 11), 419) * treeKinds.length);
        const kind = treeKinds[kindIdx];

        const occludeBox =
          kind === 'forestOak'
            ? { dx: -50, dy: -120, w: 100, h: 96 }
            : kind === 'forestWoodland'
              ? { dx: -46, dy: -106, w: 92, h: 84 }
              : kind === 'forestPine'
                ? { dx: -32, dy: -116, w: 64, h: 96 }
                : { dx: -16, dy: -88, w: 32, h: 74 };

        this.props.push({
          id: `forest-tree-${treeId++}`,
          kind,
          tx,
          ty,
          anchorX: 0.48,
          anchorY: 0.9,
          occluder: true,
          occludeBox,
        });

        // Add occasional woodland bush or fern nestled along the forest edge
        if (clearDist < 1.38 && roll > 0.62) {
          this.props.push({
            id: `edge-foliage-${treeId}`,
            kind: roll > 0.8 ? 'berryBush' : 'fernFlowers',
            tx: tx + (tx < cx ? 0.8 : -0.8),
            ty: ty + (ty < cy ? 0.7 : -0.7),
            anchorX: 0.5,
            anchorY: 0.86,
            depthBias: -8,
          });
        }
      }
    }
  }

  private syncPropCollider(sp: SpawnedProp): void {
    const spec = SPRITE_COLLIDERS[sp.def.kind];
    if (!spec || sp.removed) {
      sp.colRx = 0;
      sp.colRy = 0;
      return;
    }
    const topLeftX = sp.baseX - sp.sprite.texture.width * sp.def.anchorX;
    const topLeftY = sp.baseY - sp.sprite.texture.height * sp.def.anchorY;
    sp.colX = topLeftX + spec.cx;
    sp.colY = topLeftY + spec.cy;
    sp.colRx = spec.rx;
    sp.colRy = spec.ry;
  }

  rebuildTextures(season: Season): void {
    // Save felled/damaged tree states BEFORE clearing spawnedProps so seasonal switches keep chopped trees!
    const prevState = new Map<
      string,
      { kind: PropDef['kind']; hp: number; maxHp: number; removed: boolean }
    >();
    for (const sp of this.spawnedProps) {
      prevState.set(sp.def.id, {
        kind: sp.def.kind,
        hp: sp.hp,
        maxHp: sp.maxHp,
        removed: sp.removed,
      });
    }

    this.currentSeason = season;
    this.envTextures = buildEnvTextures(this.atlas, season);

    this.groundLayer.removeChildren();
    this.decalLayer.removeChildren();
    for (const sp of this.spawnedProps) {
      this.objectLayer.removeChild(sp.sprite);
      if (sp.glowSprite) this.glowLayer.removeChild(sp.glowSprite);
    }
    for (const g of this.groundGlows) {
      this.glowLayer.removeChild(g);
    }
    this.spawnedProps = [];
    this.groundGlows = [];
    this.doorways.length = 0;

    // 1. Bake full-bleed seamless palette-locked forest clearing terrain
    const centerScr = tileToScreen(this.centerTx, this.centerTy, 0);
    const baked = bakeForestTerrain(
      this.atlas,
      this.tiles,
      this.width,
      this.height,
      centerScr.x,
      centerScr.y,
      season,
    );
    this.cameraBounds = baked.bounds;

    const groundSprite = new Sprite(baked.texture);
    groundSprite.x = baked.originX;
    groundSprite.y = baked.originY;
    this.groundLayer.addChild(groundSprite);

    // 2. Place complete handcrafted pixel-art Forest Pond sprite flush on groundLayer
    const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
    const pondSprite = new Sprite(this.envTextures.forestPond);
    pondSprite.anchor.set(0.5, 0.54);
    pondSprite.x = Math.round(pondPos.x);
    pondSprite.y = Math.round(pondPos.y);
    this.groundLayer.addChild(pondSprite);

    // Animated water glints overlay inside the forest pond, tree damage cracks & optional F3 hitbox debug layer
    this.decalLayer.addChild(this.pondRippleLayer);
    this.damageBarLayer.zIndex = 999999;
    this.objectLayer.addChild(this.damageBarLayer);
    this.debugHitboxLayer.zIndex = 1000000;
    this.objectLayer.addChild(this.debugHitboxLayer);

    // 3. Spawn all palette-locked forest camp & woodland sprites + campfire/tent glows
    for (const def of this.props) {
      const saved = prevState.get(def.id);
      if (this.removedPropIds.has(def.id) || saved?.removed) continue;
      if (saved) def.kind = saved.kind;

      const tex = this.envTextures[def.kind];
      const spr = new Sprite(tex);
      spr.anchor.set(def.anchorX, def.anchorY);
      const pos = tileToScreen(def.tx, def.ty, 0);
      const bx = Math.round(pos.x);
      const by = Math.round(pos.y);
      spr.x = bx;
      spr.y = by;
      spr.zIndex = isoDepth(def.tx, def.ty, 0, def.depthBias ?? 0);
      this.objectLayer.addChild(spr);

      if (def.id === 'camp-fire') {
        const spriteTopLeftX = spr.x - spr.texture.width * def.anchorX;
        const spriteTopLeftY = spr.y - spr.texture.height * def.anchorY;
        this.campfireWorldPos.x = Math.round(spriteTopLeftX + CAMPFIRE_FLAME_SOCKET.x);
        this.campfireWorldPos.y = Math.round(spriteTopLeftY + CAMPFIRE_FLAME_SOCKET.y);
      }

      let glowSprite: Sprite | undefined;
      if (def.kind === 'campfire') {
        glowSprite = new Sprite(this.envTextures.campfireGlow);
      } else if (def.kind === 'campTent') {
        glowSprite = new Sprite(this.envTextures.campTentGlow);
      }

      if (glowSprite) {
        glowSprite.anchor.set(def.anchorX, def.anchorY);
        glowSprite.x = spr.x;
        glowSprite.y = spr.y;
        glowSprite.blendMode = 'add';
        glowSprite.alpha = def.kind === 'campfire' ? 0.32 : 0;
        this.glowLayer.addChild(glowSprite);

        if (def.kind === 'campfire') {
          const pool = new Sprite(this.envTextures.groundLightPool);
          pool.anchor.set(0.5, 0.5);
          pool.x = spr.x;
          pool.y = spr.y - 2;
          pool.blendMode = 'add';
          pool.alpha = 0;
          this.glowLayer.addChild(pool);
          this.groundGlows.push(pool);
        }
      }

      const maxHp = saved?.maxHp ?? this.getMaxHpForKind(def.kind);
      const hp = saved?.hp ?? maxHp;
      const spawned: SpawnedProp = {
        def,
        sprite: spr,
        glowSprite,
        baseX: bx,
        baseY: by,
        colX: bx,
        colY: by,
        colRx: 0,
        colRy: 0,
        hp,
        maxHp,
        shakeTimer: 0,
        removed: false,
      };
      this.syncPropCollider(spawned);
      // Register enterable building doorway triggers (starting with the Adventurer's Camp Tent SE flap!)
      if (def.id === 'camp-tent') {
        const doorWorldX = spawned.colX + 26;
        const doorWorldY = spawned.colY + 12;
        const ret = screenToTile(spawned.colX + 34, spawned.colY + 20, 0);
        this.doorways.push({
          buildingId: 'camp-tent',
          interiorId: 'camp-tent',
          label: 'Enter Tent',
          doorWorldX,
          doorWorldY,
          triggerRadiusPx: 34,
          returnTx: ret.x,
          returnTy: ret.y,
          returnFacing: 'SE',
        });
      }
      // Sort depth cleanly by true grounded footprint Y so player never clips behind/in front incorrectly!
      if (spawned.colRy > 0) {
        const footTile = screenToTile(spawned.colX, spawned.colY, 0);
        spr.zIndex = isoDepth(footTile.x, footTile.y, 0, def.depthBias ?? 0);
      }
      this.spawnedProps.push(spawned);
    }
  }

  private getMaxHpForKind(kind: PropDef['kind']): number {
    switch (kind) {
      case 'forestOak':
      case 'forestWoodland':
      case 'forestPine':
        return 3; // 2 visible trunk crack stages -> fells cleanly on 3rd chop!
      case 'cypressTree':
      case 'treeStump':
        return 2; // 1 visible crack stage -> fells/clears on 2nd chop!
      case 'boulderCluster':
        return 3; // 2 visible stone fracture stages -> shatters cleanly on 3rd pickaxe strike!
      case 'ironOreNode':
        return 4; // 3 visible fracture stages -> rich ironstone shatters on 4th pickaxe strike!
      default:
        return 0;
    }
  }

  private isChoppableKind(kind: PropDef['kind']): boolean {
    return (
      kind === 'forestOak' ||
      kind === 'forestWoodland' ||
      kind === 'forestPine' ||
      kind === 'cypressTree' ||
      kind === 'treeStump'
    );
  }

  private isMinableKind(kind: PropDef['kind']): boolean {
    return kind === 'boulderCluster' || kind === 'ironOreNode';
  }

  /** Finds the closest minable boulder or iron ore deposit in front of the player */
  findMinableInFront(playerTx: number, playerTy: number, facing: FacingDir): SpawnedProp | null {
    const dirVec: Record<FacingDir, { dx: number; dy: number }> = {
      SE: { dx: 1, dy: 0 },
      SW: { dx: 0, dy: 1 },
      NE: { dx: 0, dy: -1 },
      NW: { dx: -1, dy: 0 },
    };
    const f = dirVec[facing];
    const pPos = tileToScreen(playerTx, playerTy, 0);
    const probePos = tileToScreen(playerTx + f.dx * 0.85, playerTy + f.dy * 0.85, 0);

    let bestInCone: SpawnedProp | null = null;
    let bestConeScore = Infinity;
    let bestAdjacent: SpawnedProp | null = null;
    let bestAdjDist = Infinity;

    for (const sp of this.spawnedProps) {
      if (sp.removed || !this.isMinableKind(sp.def.kind)) continue;
      // Boulders have wider grounded footprints (rx=21px), so allow comfortable adjacent pickaxe reach
      const distPlayer = Math.hypot(sp.colX - pPos.x, (sp.colY - pPos.y) * 2);
      if (distPlayer > 78) continue;

      if (distPlayer < 50 && distPlayer < bestAdjDist) {
        bestAdjDist = distPlayer;
        bestAdjacent = sp;
      }

      const distProbe = Math.hypot(sp.colX - probePos.x, (sp.colY - probePos.y) * 2);
      if (distProbe <= 62) {
        const score = distProbe * 0.72 + distPlayer * 0.28;
        if (score < bestConeScore) {
          bestConeScore = score;
          bestInCone = sp;
        }
      }
    }
    return bestInCone ?? bestAdjacent;
  }

  /** Applies a Pickaxe strike to a boulder or iron ore deposit; shatters & returns stone/ore drops! */
  mineTarget(sp: SpawnedProp, minePower: number): MineResult {
    const isIron = sp.def.kind === 'ironOreNode';
    sp.hp = Math.max(0, sp.hp - minePower);
    sp.shakeTimer = 0.24;

    const hitWorldX = sp.colX;
    const hitWorldY = sp.colY - 12;
    const drops: Array<{ itemId: ItemId; count: number }> = [];
    let shattered = false;

    if (sp.hp <= 0) {
      shattered = true;
      if (isIron) {
        drops.push({ itemId: 'iron_ore', count: 3 });
        drops.push({ itemId: 'rough_stone', count: 2 });
      } else {
        drops.push({ itemId: 'rough_stone', count: 3 });
      }
      sp.removed = true;
      this.removedPropIds.add(sp.def.id);
      this.syncPropCollider(sp);
      this.objectLayer.removeChild(sp.sprite);
    }

    const dropTile = screenToTile(sp.colX, sp.colY, 0);
    return {
      hitWorldX,
      hitWorldY,
      shattered,
      isIron,
      drops,
      dropTx: dropTile.x,
      dropTy: dropTile.y,
    };
  }

  /** Finds the closest choppable tree or stump using exact raw-PNG grounded trunk centers */
  findChoppableInFront(playerTx: number, playerTy: number, facing: FacingDir): SpawnedProp | null {
    const dirVec: Record<FacingDir, { dx: number; dy: number }> = {
      SE: { dx: 1, dy: 0 },
      SW: { dx: 0, dy: 1 },
      NE: { dx: 0, dy: -1 },
      NW: { dx: -1, dy: 0 },
    };
    const f = dirVec[facing];
    const pPos = tileToScreen(playerTx, playerTy, 0);
    const probePos = tileToScreen(playerTx + f.dx * 0.75, playerTy + f.dy * 0.75, 0);

    let bestInCone: SpawnedProp | null = null;
    let bestConeScore = Infinity;
    let bestAdjacent: SpawnedProp | null = null;
    let bestAdjDist = Infinity;

    for (const sp of this.spawnedProps) {
      if (sp.removed || !this.isChoppableKind(sp.def.kind)) continue;
      // Measure 2:1 isometric radial distance in pixels from player feet to actual trunk center
      const distPlayer = Math.hypot(sp.colX - pPos.x, (sp.colY - pPos.y) * 2);
      if (distPlayer > 68) continue;

      if (distPlayer < 42 && distPlayer < bestAdjDist) {
        bestAdjDist = distPlayer;
        bestAdjacent = sp;
      }

      const distProbe = Math.hypot(sp.colX - probePos.x, (sp.colY - probePos.y) * 2);
      if (distProbe <= 54) {
        const score = distProbe * 0.72 + distPlayer * 0.28;
        if (score < bestConeScore) {
          bestConeScore = score;
          bestInCone = sp;
        }
      }
    }
    return bestInCone ?? bestAdjacent;
  }

  /** Applies an Axe chop to a tree or stump; converts felled trees into stumps & returns drops! */
  chopTarget(sp: SpawnedProp, chopPower: number): ChopResult {
    const wasStump = sp.def.kind === 'treeStump';
    sp.hp = Math.max(0, sp.hp - chopPower);
    sp.shakeTimer = 0.24;

    const hitWorldX = sp.colX;
    const hitWorldY = sp.colY - (wasStump ? 6 : 16);
    const drops: Array<{ itemId: ItemId; count: number }> = [];
    let felled = false;

    if (sp.hp <= 0) {
      felled = true;
      if (!wasStump) {
        // Tree falls -> converts cleanly into a real palette-locked tree_stump.png at exact trunk base!
        const woodAmt = sp.def.kind === 'forestOak' ? 4 : sp.def.kind === 'cypressTree' ? 2 : 3;
        drops.push({ itemId: 'timber_log', count: woodAmt });
        if (sp.def.kind !== 'cypressTree') {
          drops.push({ itemId: 'tree_sapling', count: 1 });
        }
        const prevColX = sp.colX;
        const prevColY = sp.colY;
        sp.def.kind = 'treeStump';
        sp.def.anchorX = 0.5;
        sp.def.anchorY = 0.84;
        sp.def.occluder = false;
        sp.def.occludeBox = undefined;
        sp.sprite.texture = this.envTextures.treeStump;
        sp.sprite.anchor.set(0.5, 0.84);
        // Align stump's grounded socket right onto the felled tree's exact trunk base!
        const stumpSpec = SPRITE_COLLIDERS.treeStump!;
        sp.baseX = Math.round(prevColX - stumpSpec.cx + sp.sprite.texture.width * sp.def.anchorX);
        sp.baseY = Math.round(prevColY - stumpSpec.cy + sp.sprite.texture.height * sp.def.anchorY);
        sp.sprite.x = sp.baseX;
        sp.sprite.y = sp.baseY;
        sp.sprite.alpha = 1;
        sp.maxHp = 2;
        sp.hp = 2;
        this.syncPropCollider(sp);
      } else {
        // Chopping the remaining stump removes its collider & clears the ground cleanly for building!
        drops.push({ itemId: 'timber_log', count: 1 });
        sp.removed = true;
        this.removedPropIds.add(sp.def.id);
        this.syncPropCollider(sp);
        this.objectLayer.removeChild(sp.sprite);
      }
    }

    const dropTile = screenToTile(sp.colX, sp.colY, 0);
    return {
      hitWorldX,
      hitWorldY,
      felled,
      wasStump,
      drops,
      dropTx: dropTile.x,
      dropTy: dropTile.y,
    };
  }

  /** Finds an enterable building doorway (e.g. Camp Tent flap) near the player */
  findNearbyDoorway(playerTx: number, playerTy: number): BuildingDoorway | null {
    const pPos = tileToScreen(playerTx, playerTy, 0);
    let best: BuildingDoorway | null = null;
    let bestDist = Infinity;
    for (const d of this.doorways) {
      const dist = Math.hypot(pPos.x - d.doorWorldX, (pPos.y - d.doorWorldY) * 1.6);
      if (dist <= d.triggerRadiusPx && dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }
    return best;
  }

  getElevationAt(_tx: number, _ty: number): number {
    return 0;
  }

  /**
   * Smooth sub-tile elliptical collision & tangential slide resolution in 2:1 screen-pixel space.
   * Matches every tree trunk, prop base, and curved pond shoreline to the pixel—zero invisible tile forcefields!
   */
  resolveMovement(targetTx: number, targetTy: number): { tx: number; ty: number } {
    const pos = tileToScreen(targetTx, targetTy, 0);
    let px = Math.max(this.cameraBounds.minX + 20, Math.min(this.cameraBounds.maxX - 20, pos.x));
    let py = Math.max(this.cameraBounds.minY + 20, Math.min(this.cameraBounds.maxY - 20, pos.y));

    const prx = this.playerCollider.rx;
    const pry = this.playerCollider.ry;
    const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);

    const pushOutEllipse = (cx: number, cy: number, rx: number, ry: number) => {
      const nx = (px - cx) / rx;
      const ny = (py - cy) / ry;
      const d = Math.hypot(nx, ny);
      if (d < 1.0) {
        if (d < 0.0001) {
          py = cy + ry;
        } else {
          px = cx + (nx / d) * rx;
          py = cy + (ny / d) * ry;
        }
      }
    };

    for (let iter = 0; iter < 2; iter++) {
      // 1. Curved 360-degree forest pond shoreline
      pushOutEllipse(pondPos.x, pondPos.y - 2, 98 + prx, 43 + pry);

      // 2. Tight sub-tile trunks & camp prop bases (exact raw-PNG grounded sockets!)
      for (const sp of this.spawnedProps) {
        if (sp.removed || sp.colRx <= 0) continue;
        const rx = sp.colRx + prx;
        const ry = sp.colRy + pry;
        if (Math.abs(px - sp.colX) >= rx || Math.abs(py - sp.colY) >= ry) continue;
        pushOutEllipse(sp.colX, sp.colY, rx, ry);
      }
    }

    const resolved = screenToTile(px, py, 0);
    return { tx: resolved.x, ty: resolved.y };
  }

  updateOcclusion(playerScreenX: number, playerScreenY: number, playerZIndex: number, dt: number): void {
    const speed = 1 - Math.exp(-12 * dt);
    for (const sp of this.spawnedProps) {
      if (!sp.def.occluder || !sp.def.occludeBox) continue;
      const box = sp.def.occludeBox;
      const inFrontOfPlayer = sp.sprite.zIndex > playerZIndex;
      const left = sp.sprite.x + box.dx;
      const top = sp.sprite.y + box.dy;
      const overlaps =
        inFrontOfPlayer &&
        playerScreenX >= left &&
        playerScreenX <= left + box.w &&
        playerScreenY - 16 >= top &&
        playerScreenY - 16 <= top + box.h;

      const targetAlpha = overlaps ? 0.48 : 1.0;
      sp.sprite.alpha += (targetAlpha - sp.sprite.alpha) * speed;
    }
  }

  update(dt: number, emissiveStrength: number, timeSec: number): void {
    // Gentle animated pixel glints across the unfrozen forest pond
    this.pondRippleLayer.clear();
    if (this.currentSeason !== 'winter') {
      const pCenter = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
      const shift = Math.round(Math.sin(timeSec * 2.0) * 4);
      const nightDim = 1 - emissiveStrength * 0.72;
      this.pondRippleLayer
        .rect(Math.round(pCenter.x - 24 + shift), Math.round(pCenter.y - 6), 8, 1)
        .fill({ color: PALETTE.waterLight, alpha: 0.62 * nightDim });
      this.pondRippleLayer
        .rect(Math.round(pCenter.x + 12 - shift), Math.round(pCenter.y + 8), 10, 1)
        .fill({ color: PALETTE.waterLight, alpha: 0.56 * nightDim });
    }

    // Update tree chop shudder & crisp 1x pixel damage bars for damaged trees/stumps
    this.damageBarLayer.clear();
    const flicker = 0.88 + Math.sin(timeSec * 7.5) * 0.07 + Math.sin(timeSec * 15.3) * 0.05;
    for (const sp of this.spawnedProps) {
      if (sp.removed) continue;

      if (sp.shakeTimer > 0) {
        sp.shakeTimer = Math.max(0, sp.shakeTimer - dt);
        const amp = (sp.shakeTimer / 0.24) * 3.2;
        sp.sprite.x = sp.baseX + Math.round(Math.sin(sp.shakeTimer * 68) * amp);
      } else if (sp.sprite.x !== sp.baseX) {
        sp.sprite.x = sp.baseX;
      }

      // Diegetic 2-to-3 stage pixel-art cracks carved directly onto damaged trees, stumps, boulders & iron ore!
      if (sp.maxHp > 0 && sp.hp > 0 && sp.hp < sp.maxHp) {
        const hitsTaken = sp.maxHp - sp.hp;
        const isRock = this.isMinableKind(sp.def.kind);
        const isStump = sp.def.kind === 'treeStump';
        const shakeDx = sp.sprite.x - sp.baseX;
        const cx = Math.round(sp.colX + shakeDx);
        const cy = Math.round(sp.colY - (isRock ? 13 : isStump ? 8 : 10));

        if (isRock) {
          // Stage 1: Initial jagged stone fracture from upper crest down the rock face
          const stage = sp.maxHp >= 4 ? Math.min(3, hitsTaken) : Math.min(2, hitsTaken);
          const chipCol = sp.def.kind === 'ironOreNode' ? PALETTE.ivory : PALETTE.plasterBase;
          this.damageBarLayer.rect(cx - 2, cy - 7, 1, 4).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 1, cy - 4, 2, 2).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx, cy - 2, 1, 4).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 1, cy - 6, 1, 2).fill({ color: chipCol });
          this.damageBarLayer.rect(cx + 1, cy - 2, 1, 2).fill({ color: chipCol });

          // Stage 2: Deep branching fault line splitting left & right faces of the boulder
          if (stage >= 2) {
            this.damageBarLayer.rect(cx - 7, cy - 3, 5, 1).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 10, cy - 2, 4, 1).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 9, cy - 1, 3, 1).fill({ color: chipCol });
            this.damageBarLayer.rect(cx + 1, cy - 1, 5, 1).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 5, cy, 4, 1).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 4, cy + 1, 3, 1).fill({ color: chipCol });
            this.damageBarLayer.rect(cx - 1, cy + 2, 2, 4).fill({ color: PALETTE.ink });
          }

          // Stage 3 (Iron Ore heavy seam): Webbed shatter cracks ready to burst open on the next strike!
          if (stage >= 3) {
            this.damageBarLayer.rect(cx - 5, cy + 1, 4, 2).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 4, cy + 2, 3, 1).fill({ color: PALETTE.brickLight });
            this.damageBarLayer.rect(cx + 4, cy - 6, 1, 4).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 5, cy - 5, 1, 2).fill({ color: chipCol });
            this.damageBarLayer.rect(cx - 7, cy - 7, 2, 3).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 2, cy + 3, 5, 1).fill({ color: PALETTE.ink });
          }
        } else if (isStump) {
          // Crisp splitting crack across the cut rings of the stump
          this.damageBarLayer.rect(cx - 5, cy - 1, 4, 1).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 1, cy, 4, 1).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx + 2, cy + 1, 4, 1).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 4, cy, 3, 1).fill({ color: PALETTE.dirtLight });
          this.damageBarLayer.rect(cx, cy + 1, 3, 1).fill({ color: PALETTE.dirtLight });
        } else {
          const stage = sp.maxHp <= 2 ? 2 : hitsTaken >= 2 ? 2 : 1;
          // Stage 1: Fresh diagonal axe bite on left side of trunk with exposed pale heartwood
          this.damageBarLayer.rect(cx - 6, cy - 1, 5, 3).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx - 5, cy, 4, 1).fill({ color: PALETTE.dirtLight });
          this.damageBarLayer.rect(cx - 1, cy - 2, 2, 1).fill({ color: PALETTE.ink });
          this.damageBarLayer.rect(cx, cy + 2, 2, 1).fill({ color: PALETTE.ink });

          // Stage 2: Deep wedge cleft cutting across trunk + jagged vertical bark cracks (ready to fall!)
          if (stage >= 2) {
            this.damageBarLayer.rect(cx - 6, cy - 1, 10, 3).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 5, cy, 7, 2).fill({ color: PALETTE.dirtLight });
            this.damageBarLayer.rect(cx - 4, cy, 4, 1).fill({ color: PALETTE.ivory });
            this.damageBarLayer.rect(cx + 3, cy - 3, 1, 2).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 4, cy - 5, 1, 2).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx - 1, cy + 2, 2, 3).fill({ color: PALETTE.ink });
            this.damageBarLayer.rect(cx + 2, cy + 2, 1, 3).fill({ color: PALETTE.ink });
          }
        }
      }

      if (!sp.glowSprite) continue;
      if (sp.def.kind === 'campfire') {
        sp.glowSprite.alpha = Math.min(1, (0.28 + emissiveStrength * 0.72) * flicker);
      } else {
        sp.glowSprite.alpha = emissiveStrength * flicker * 0.85;
      }
    }
    for (const pool of this.groundGlows) {
      pool.alpha = emissiveStrength * flicker * 0.92;
    }

    // Optional F3 Debug Hitbox Overlay (exact visual audit of trunks, props, pond & player feet)
    this.debugHitboxLayer.clear();
    if (this.showDebugHitboxes) {
      const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
      this.debugHitboxLayer
        .ellipse(pondPos.x, pondPos.y - 2, 98, 43)
        .stroke({ color: 0x52c8e8, width: 1, alpha: 0.9 });

      for (const sp of this.spawnedProps) {
        if (sp.removed || sp.colRx <= 0) continue;
        this.debugHitboxLayer
          .ellipse(sp.colX, sp.colY, sp.colRx, sp.colRy)
          .stroke({ color: 0xeab444, width: 1, alpha: 0.9 });
      }
      for (const d of this.doorways) {
        this.debugHitboxLayer
          .ellipse(d.doorWorldX, d.doorWorldY, d.triggerRadiusPx, d.triggerRadiusPx / 1.6)
          .stroke({ color: 0xff7733, width: 1, alpha: 0.95 });
      }
    }
  }

  drawPlayerDebugHitbox(playerScreenX: number, playerScreenY: number): void {
    if (!this.showDebugHitboxes) return;
    this.debugHitboxLayer
      .ellipse(playerScreenX, playerScreenY, this.playerCollider.rx, this.playerCollider.ry)
      .stroke({ color: 0x62f28a, width: 1, alpha: 1 });
  }
}
