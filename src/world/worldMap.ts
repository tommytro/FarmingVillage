import { Container, Graphics, Sprite } from 'pixi.js';
import { buildEnvTextures, type EnvTextureSet } from '../art/envSprites';
import type { RawImageAtlas } from '../art/spriteLoader';
import type { CameraBounds } from '../engine/camera';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE, type Season } from '../engine/palette';
import { hash2D } from '../engine/pixelCanvas';
import { bakeForestTerrain } from './terrainBaker';

export type GroundKind = 'grass' | 'moss' | 'dirt' | 'stones';

export interface MapTile {
  kind: GroundKind;
  elevation: 0;
  solid: boolean;
}

export interface PropDef {
  id: string;
  kind:
    | 'campTent'
    | 'campfire'
    | 'campBench'
    | 'campSupplies'
    | 'boulderCluster'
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
  solidTiles?: Array<[number, number]>;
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
}

/** Exact flame pixel socket measured inside public/assets/sprites/campfire.png (43x58) */
const CAMPFIRE_FLAME_SOCKET = { x: 21, y: 36 };

export class WorldMap {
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
  cameraBounds: CameraBounds = { minX: -740, maxX: 740, minY: 290, maxY: 1050 };

  private readonly atlas: RawImageAtlas;
  private envTextures!: EnvTextureSet;
  private spawnedProps: SpawnedProp[] = [];
  private groundGlows: Sprite[] = [];
  private pondRippleLayer = new Graphics();
  private currentSeason: Season = 'summer';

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
          solid: dist > 1.28,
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

    // 3. Inner deep water solid tiles for future NPC pathfinding (exact 360-deg shoreline handled in canMoveBetween!)
    for (let y = 29; y <= 32; y++) {
      for (let x = 32; x <= 36; x++) {
        this.tiles[y][x].solid = true;
      }
    }

    // 4. Spacious Starting Camp Centerpiece Props (generous breathing room around every object!)
    this.props.push({
      id: 'camp-tent',
      kind: 'campTent',
      tx: 25.4,
      ty: 25.4,
      solidTiles: [
        [24, 24],
        [25, 24],
        [26, 24],
        [24, 25],
        [25, 25],
        [26, 25],
        [24, 26],
        [25, 26],
      ],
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
      solidTiles: [[28, 27]],
      anchorX: 0.5,
      anchorY: 0.84,
      depthBias: 24,
    });

    this.props.push({
      id: 'camp-supplies',
      kind: 'campSupplies',
      tx: 23.0,
      ty: 26.8,
      solidTiles: [[23, 26]],
      anchorX: 0.5,
      anchorY: 0.82,
    });

    this.props.push({
      id: 'camp-bench',
      kind: 'campBench',
      tx: 25.8,
      ty: 29.8,
      solidTiles: [
        [25, 29],
        [26, 29],
      ],
      anchorX: 0.5,
      anchorY: 0.82,
    });

    // 5. Light, Intentional Clearing Accents tucked cleanly along pond banks & outer forest edge (zero floor clutter!)
    const clearingDecor: Array<[PropDef['kind'], number, number, boolean]> = [
      ['fallenLog', 21.6, 30.8, true],
      ['treeStump', 22.8, 32.8, true],
      ['boulderCluster', 31.6, 23.4, true],
      ['boulderCluster', 37.6, 29.8, true],
      ['berryBush', 21.8, 23.6, false],
      ['berryBush', 37.2, 33.4, false],
      ['berryBush', 28.6, 22.2, false],
      ['fernFlowers', 31.4, 33.4, false],
      ['fernFlowers', 36.2, 27.8, false],
      ['fernFlowers', 22.0, 28.6, false],
      ['mushrooms', 22.4, 31.6, false],
      ['mushrooms', 36.8, 32.2, false],
    ];

    clearingDecor.forEach(([kind, tx, ty, solid], i) => {
      this.props.push({
        id: `decor-${i}`,
        kind,
        tx,
        ty,
        solidTiles: solid ? [[Math.floor(tx), Math.floor(ty)]] : undefined,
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

        // Slightly sparser right around the clearing edge, denser deeper into the woods
        const roll = hash2D(Math.floor(gx * 7), Math.floor(gy * 7), 307);
        if (clearDist < 1.2 && roll < 0.25) continue;

        const kindIdx = Math.floor(hash2D(Math.floor(gx * 11), Math.floor(gy * 11), 419) * treeKinds.length);
        const kind = treeKinds[kindIdx];
        const ix = Math.floor(tx);
        const iy = Math.floor(ty);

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
          solidTiles: ix >= 0 && iy >= 0 && ix < this.width && iy < this.height ? [[ix, iy]] : undefined,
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

    // Apply all prop solid tiles to collision map
    for (const p of this.props) {
      if (!p.solidTiles) continue;
      for (const [sx, sy] of p.solidTiles) {
        if (sx >= 0 && sy >= 0 && sx < this.width && sy < this.height) {
          this.tiles[sy][sx].solid = true;
        }
      }
    }
  }

  rebuildTextures(season: Season): void {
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

    // Animated water glints overlay inside the forest pond
    this.decalLayer.addChild(this.pondRippleLayer);

    // 3. Spawn all palette-locked forest camp & woodland sprites + campfire/tent glows
    for (const def of this.props) {
      const tex = this.envTextures[def.kind];
      const spr = new Sprite(tex);
      spr.anchor.set(def.anchorX, def.anchorY);
      const pos = tileToScreen(def.tx, def.ty, 0);
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y);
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

      this.spawnedProps.push({ def, sprite: spr, glowSprite });
    }
  }

  getElevationAt(_tx: number, _ty: number): number {
    return 0;
  }

  canMoveBetween(_fromTx: number, _fromTy: number, toTx: number, toTy: number): boolean {
    // 1. Exact 360-degree screen-space elliptical shoreline collision matching forest_pond.png (228x114)
    const pondPos = tileToScreen(this.pondTile.tx, this.pondTile.ty, 0);
    const playerPos = tileToScreen(toTx, toTy, 0);
    const pdx = (playerPos.x - pondPos.x) / 104;
    const pdy = (playerPos.y - (pondPos.y - 2)) / 46;
    if (pdx * pdx + pdy * pdy < 1.0) {
      return false;
    }

    const margin = 0.22;
    const samples: Array<[number, number]> = [
      [toTx - margin, toTy - margin],
      [toTx + margin, toTy - margin],
      [toTx - margin, toTy + margin],
      [toTx + margin, toTy + margin],
    ];
    for (const [sx, sy] of samples) {
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      if (ix < 2 || iy < 2 || ix >= this.width - 2 || iy >= this.height - 2) return false;
      if (this.tiles[iy][ix].solid) return false;
    }
    return true;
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

  update(_dt: number, emissiveStrength: number, timeSec: number): void {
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

    const flicker = 0.88 + Math.sin(timeSec * 7.5) * 0.07 + Math.sin(timeSec * 15.3) * 0.05;
    for (const sp of this.spawnedProps) {
      if (!sp.glowSprite) continue;
      if (sp.def.kind === 'campfire') {
        // Campfire flickers subtly even in daylight and glows vividly at dusk & night!
        sp.glowSprite.alpha = Math.min(1, (0.28 + emissiveStrength * 0.72) * flicker);
      } else {
        sp.glowSprite.alpha = emissiveStrength * flicker * 0.85;
      }
    }
    for (const pool of this.groundGlows) {
      pool.alpha = emissiveStrength * flicker * 0.92;
    }
  }
}
