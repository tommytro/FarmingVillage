import { Container, Graphics, Sprite } from 'pixi.js';
import { buildEnvTextures, type EnvTextureSet } from '../art/envSprites';
import { buildSpriteTextureFromImage, type RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE, type Season } from '../engine/palette';
import { hash2D } from '../engine/pixelCanvas';
import { bakeOrganicTerrain } from './terrainBaker';

export type GroundKind = 'grass' | 'cobble' | 'dirt' | 'soil' | 'water' | 'stairs_sw';

export interface MapTile {
  kind: GroundKind;
  elevation: 0 | 1;
  solid: boolean;
  variant: number;
}

export interface PropDef {
  id: string;
  kind:
    | 'cottageTier1'
    | 'workshopTier0'
    | 'oakTree'
    | 'cypressTree'
    | 'bush'
    | 'well'
    | 'handcart'
    | 'lanternPost'
    | 'barrel'
    | 'crate'
    | 'clayPots'
    | 'fenceNE'
    | 'fenceNW'
    | 'cropSprout'
    | 'cropCabbage';
  tx: number;
  ty: number;
  z: number;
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
  baseAlpha: number;
}

/** Exact pixel socket of the chimney flue hole measured inside public/assets/sprites/cottage_tier1.png */
const COTTAGE_CHIMNEY_SOCKET = { x: 157, y: 15 };

export class WorldMap {
  readonly width = 20;
  readonly height = 20;
  readonly tiles: MapTile[][] = [];
  readonly props: PropDef[] = [];

  readonly groundLayer = new Container();
  readonly decalLayer = new Container();
  readonly objectLayer = new Container();
  readonly glowLayer = new Container();

  private readonly atlas: RawImageAtlas;
  private envTextures!: EnvTextureSet;
  private spawnedProps: SpawnedProp[] = [];
  private groundGlows: Sprite[] = [];
  private pondRippleLayer = new Graphics();
  private currentSeason: Season = 'summer';

  readonly chimneyWorldPos = { x: 0, y: 0 };

  constructor(atlas: RawImageAtlas, season: Season) {
    this.atlas = atlas;
    this.objectLayer.sortableChildren = true;
    this.glowLayer.sortableChildren = true;

    this.generateStarterHamletLayout();
    this.rebuildTextures(season);
  }

  private generateStarterHamletLayout(): void {
    for (let y = 0; y < this.height; y++) {
      const row: MapTile[] = [];
      for (let x = 0; x < this.width; x++) {
        const variant = Math.floor(hash2D(x, y, 77) * 4);
        row.push({
          kind: 'grass',
          elevation: 0,
          solid: false,
          variant,
        });
      }
      this.tiles.push(row);
    }

    // 1. Raised Northwest Stone Terrace (z = 1, 24px stone retaining wall!)
    for (let y = 2; y <= 7; y++) {
      for (let x = 2; x <= 9; x++) {
        this.tiles[y][x].elevation = 1;
        this.tiles[y][x].kind = y >= 6 || x >= 8 ? 'cobble' : 'grass';
      }
    }

    // Properly oriented SW Stone Stairs descending down-left (+ty) from terrace (y=7, z=1) to lane (y=9, z=0)
    this.tiles[8][6] = { kind: 'stairs_sw', elevation: 0, solid: false, variant: 0 };
    this.tiles[8][7] = { kind: 'stairs_sw', elevation: 0, solid: false, variant: 0 };

    // 2. Winding Cobblestone & Packed-Dirt Village Crossroads (no isolated pebble islands!)
    for (let x = 6; x <= 17; x++) {
      this.tiles[9][x].kind = (x + 9) % 4 === 0 ? 'dirt' : 'cobble';
      this.tiles[10][x].kind = (x + 10) % 4 === 0 ? 'dirt' : 'cobble';
    }
    // Warm dirt lane branching cleanly from crossroads to the garden gate (x=6, y=12)
    for (let y = 10; y <= 12; y++) {
      this.tiles[y][6].kind = 'dirt';
      this.tiles[y][7].kind = 'dirt';
    }
    this.tiles[11][8].kind = 'dirt';
    for (let y = 9; y <= 18; y++) {
      this.tiles[y][9].kind = y % 4 === 0 ? 'dirt' : 'cobble';
      this.tiles[y][10].kind = y % 4 === 1 ? 'dirt' : 'cobble';
    }
    for (let y = 4; y <= 8; y++) {
      this.tiles[y][11].kind = y % 2 === 0 ? 'dirt' : 'cobble';
    }

    // 3. Fenced Starter Garden Plot (southwest)
    for (let y = 13; y <= 15; y++) {
      for (let x = 4; x <= 7; x++) {
        this.tiles[y][x].kind = 'soil';
      }
    }

    // 4. Small Highland Teal Pond (southeast)
    for (let y = 14; y <= 15; y++) {
      for (let x = 14; x <= 16; x++) {
        this.tiles[y][x].kind = 'water';
        this.tiles[y][x].solid = true;
      }
    }

    // 5. Place Real PNG Buildings, Trees & Village Props
    const cottageSolid: Array<[number, number]> = [];
    for (let y = 3; y <= 5; y++) {
      for (let x = 3; x <= 6; x++) cottageSolid.push([x, y]);
    }
    // Include side porch footprint so the player cannot walk inside/hide behind the porch roof
    cottageSolid.push([3, 6], [4, 6]);
    this.props.push({
      id: 'cottage-1',
      kind: 'cottageTier1',
      tx: 5.1,
      ty: 5.2,
      z: 1,
      solidTiles: cottageSolid,
      anchorX: 0.48,
      anchorY: 0.82,
      depthBias: 150,
      occluder: true,
      occludeBox: { dx: -96, dy: -152, w: 192, h: 136 },
    });

    const workshopSolid: Array<[number, number]> = [];
    // Include striped awning, workbench & log-shed footprint (x=12..15, y=5..8)
    for (let y = 5; y <= 8; y++) {
      for (let x = 12; x <= 15; x++) workshopSolid.push([x, y]);
    }
    this.props.push({
      id: 'workshop-0',
      kind: 'workshopTier0',
      tx: 14.4,
      ty: 7.2,
      z: 0,
      solidTiles: workshopSolid,
      anchorX: 0.48,
      anchorY: 0.82,
      depthBias: 140,
      occluder: true,
      occludeBox: { dx: -94, dy: -140, w: 188, h: 124 },
    });

    this.props.push({
      id: 'well-1',
      kind: 'well',
      tx: 12.2,
      ty: 12.3,
      z: 0,
      solidTiles: [[12, 12]],
      anchorX: 0.48,
      anchorY: 0.84,
    });

    // Wooden handcart parked cleanly beside the workshop road (unobstructed!)
    this.props.push({
      id: 'handcart-1',
      kind: 'handcart',
      tx: 15.0,
      ty: 10.6,
      z: 0,
      solidTiles: [[15, 10]],
      anchorX: 0.5,
      anchorY: 0.8,
    });

    // Lantern Posts spaced cleanly from well, awning & stairs
    const lanterns: Array<[number, number, number]> = [
      [8.5, 7.4, 1],
      [11.2, 9.7, 0],
      [8.4, 12.2, 0],
    ];
    lanterns.forEach(([tx, ty, z], i) => {
      this.props.push({
        id: `lantern-${i}`,
        kind: 'lanternPost',
        tx,
        ty,
        z,
        solidTiles: [[Math.floor(tx), Math.floor(ty)]],
        anchorX: 0.52,
        anchorY: 0.88,
      });
    });

    const propItems: Array<[PropDef['kind'], number, number, number, boolean]> = [
      ['barrel', 7.3, 5.2, 1, true],
      ['clayPots', 7.6, 5.8, 1, false],
      ['clayPots', 3.3, 7.2, 1, false],
      ['crate', 16.4, 8.2, 0, true],
      ['barrel', 16.0, 8.9, 0, true],
      ['crate', 11.4, 12.6, 0, false],
      ['barrel', 8.3, 13.4, 0, true],
    ];
    propItems.forEach(([kind, tx, ty, z, solid], i) => {
      this.props.push({
        id: `prop-${i}`,
        kind,
        tx,
        ty,
        z,
        solidTiles: solid ? [[Math.floor(tx), Math.floor(ty)]] : undefined,
        anchorX: 0.48,
        anchorY: 0.84,
      });
    });

    // Garden fence with a genuine open gate at x=6 (all drawn fence segments are solid!)
    for (const x of [4, 5, 7]) {
      this.props.push({
        id: `fence-n-${x}`,
        kind: 'fenceNE',
        tx: x + 0.1,
        ty: 12.6,
        z: 0,
        solidTiles: [[x, 12]],
        anchorX: 0.5,
        anchorY: 0.78,
      });
    }
    for (let y = 13; y <= 15; y++) {
      this.props.push({
        id: `fence-w-${y}`,
        kind: 'fenceNW',
        tx: 3.55,
        ty: y + 0.1,
        z: 0,
        solidTiles: [[3, y]],
        anchorX: 0.5,
        anchorY: 0.78,
      });
    }

    for (let y = 13; y <= 15; y++) {
      for (let x = 4; x <= 7; x++) {
        this.props.push({
          id: `crop-${x}-${y}`,
          kind: x <= 5 ? 'cropCabbage' : 'cropSprout',
          tx: x + 0.35,
          ty: y + 0.35,
          z: 0,
          anchorX: 0.5,
          anchorY: 0.78,
          depthBias: -18,
        });
      }
    }

    // Tall Cypress Trees positioned clearly along skyline & perimeter (zero awkward overlap behind foreground oaks!)
    const cypressCoords: Array<[number, number, number]> = [
      [2.5, 11.2, 0],
      [10.8, 2.8, 0],
      [17.2, 2.8, 0],
      [17.6, 15.2, 0],
    ];
    cypressCoords.forEach(([tx, ty, z], i) => {
      this.props.push({
        id: `cypress-${i}`,
        kind: 'cypressTree',
        tx,
        ty,
        z,
        solidTiles: [[Math.floor(tx), Math.floor(ty)]],
        anchorX: 0.46,
        anchorY: 0.9,
        occluder: true,
        occludeBox: { dx: -18, dy: -86, w: 36, h: 74 },
      });
    });

    // Lush Highland Oak Trees cleanly framing the perimeter (zero overlap with pond, garden, handcart, or roads!)
    const oakCoords: Array<[number, number, number]> = [
      [1.3, 5.2, 0],
      [1.4, 7.8, 0],
      [8.6, 1.9, 0],
      [12.6, 2.3, 0],
      [17.6, 4.4, 0],
      [18.8, 10.8, 0],
      [1.7, 13.4, 0],
      [3.4, 18.2, 0],
      [14.2, 18.8, 0],
    ];
    oakCoords.forEach(([tx, ty, z], i) => {
      this.props.push({
        id: `oak-${i}`,
        kind: 'oakTree',
        tx,
        ty,
        z,
        solidTiles: [[Math.floor(tx), Math.floor(ty)]],
        anchorX: 0.46,
        anchorY: 0.9,
        occluder: true,
        occludeBox: { dx: -48, dy: -112, w: 96, h: 86 },
      });
    });

    const bushCoords: Array<[number, number, number]> = [
      [2.5, 6.4, 1],
      [13.4, 13.6, 0],
      [16.5, 13.2, 0],
      [7.8, 17.8, 0],
      [3.2, 8.6, 0],
    ];
    bushCoords.forEach(([tx, ty, z], i) => {
      this.props.push({
        id: `bush-${i}`,
        kind: 'bush',
        tx,
        ty,
        z,
        anchorX: 0.48,
        anchorY: 0.84,
      });
    });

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

    // 1. Bake seamless organic hand-painted terrain chunk (single crisp nearest-neighbor texture!)
    const baked = bakeOrganicTerrain(this.atlas, this.tiles, this.width, this.height, season);
    const groundSprite = new Sprite(baked.texture);
    groundSprite.x = baked.originX;
    groundSprite.y = baked.originY;
    this.groundLayer.addChild(groundSprite);

    // 2. Place 70x60 SW Stone Stairs flush into the 6.34..7.66 retaining wall opening
    // Exact pixel match: rightCheek bottom (66, 42) aligns to wall bottom (-8, 188) => top-left (-74, 146)!
    const stairsTex = buildSpriteTextureFromImage(this.atlas.stairsSW, {
      winterRoofSnow: season === 'winter',
    });
    const stairsSprite = new Sprite(stairsTex);
    stairsSprite.anchor.set(0, 0);
    stairsSprite.x = -74;
    stairsSprite.y = 146;
    this.groundLayer.addChild(stairsSprite);

    // Animated water shimmer overlay inside pond
    this.decalLayer.addChild(this.pondRippleLayer);

    // 3. Spawn all real PNG buildings, trees, props & emissive glow overlays
    for (const def of this.props) {
      const tex = this.envTextures[def.kind];
      const spr = new Sprite(tex);
      spr.anchor.set(def.anchorX, def.anchorY);
      const pos = tileToScreen(def.tx, def.ty, def.z);
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y);
      spr.zIndex = isoDepth(def.tx, def.ty, def.z, def.depthBias ?? 0);
      this.objectLayer.addChild(spr);

      // Compute exact chimney flue world position from measured PNG sprite socket!
      if (def.id === 'cottage-1') {
        const spriteTopLeftX = spr.x - spr.texture.width * def.anchorX;
        const spriteTopLeftY = spr.y - spr.texture.height * def.anchorY;
        this.chimneyWorldPos.x = Math.round(spriteTopLeftX + COTTAGE_CHIMNEY_SOCKET.x);
        this.chimneyWorldPos.y = Math.round(spriteTopLeftY + COTTAGE_CHIMNEY_SOCKET.y);
      }

      let glowSprite: Sprite | undefined;
      if (def.kind === 'cottageTier1') {
        glowSprite = new Sprite(this.envTextures.cottageTier1Glow);
      } else if (def.kind === 'workshopTier0') {
        glowSprite = new Sprite(this.envTextures.workshopTier0Glow);
      } else if (def.kind === 'lanternPost') {
        glowSprite = new Sprite(this.envTextures.lanternGlow);
      }

      if (glowSprite) {
        glowSprite.anchor.set(def.anchorX, def.anchorY);
        glowSprite.x = spr.x;
        glowSprite.y = spr.y;
        glowSprite.blendMode = 'add';
        glowSprite.alpha = 0;
        this.glowLayer.addChild(glowSprite);

        // Cast a warm radial ground light pool onto cobbles & surroundings at dusk/night
        const pool = new Sprite(this.envTextures.groundLightPool);
        pool.anchor.set(0.5, 0.5);
        pool.blendMode = 'add';
        pool.alpha = 0;
        if (def.kind === 'lanternPost') {
          pool.x = spr.x - 6;
          pool.y = spr.y + 2;
        } else if (def.kind === 'cottageTier1') {
          pool.x = spr.x + 28;
          pool.y = spr.y - 6;
          pool.scale.set(1.3, 1.15);
        } else {
          pool.x = spr.x - 16;
          pool.y = spr.y + 8;
          pool.scale.set(1.15, 1.0);
        }
        this.glowLayer.addChild(pool);
        this.groundGlows.push(pool);
      }

      this.spawnedProps.push({
        def,
        sprite: spr,
        glowSprite,
        baseAlpha: 1,
      });
    }
  }

  /** Continuous elevation lookup: smooth SW ramp on stair tiles from z=1 (ty=8.0) down to z=0 (ty=9.0) */
  getElevationAt(tx: number, ty: number): number {
    const ix = Math.floor(tx);
    const iy = Math.floor(ty);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return 0;
    const tile = this.tiles[iy][ix];
    if (tile.kind === 'stairs_sw') {
      const frac = Math.max(0, Math.min(1, ty - iy));
      return 1 - frac;
    }
    return tile.elevation;
  }

  private isStairTile(tx: number, ty: number): boolean {
    const ix = Math.floor(tx);
    const iy = Math.floor(ty);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return false;
    return this.tiles[iy][ix].kind === 'stairs_sw';
  }

  /**
   * Directional walkability & stair side-wall collision:
   * - Prevents walking through buildings, trees, water, or 24px terrace cliffs.
   * - Prevents entering/exiting stairs through their solid stone side walls (x=6 / x=8 edges),
   *   so approaching the stairs from the side slides smoothly along the stone balustrade and NEVER traps the player!
   */
  canMoveBetween(fromTx: number, fromTy: number, toTx: number, toTy: number): boolean {
    const margin = 0.2;
    const fromOnStair = this.isStairTile(fromTx, fromTy);
    const toOnStair = this.isStairTile(toTx, toTy);
    const fromZ = this.getElevationAt(fromTx, fromTy);
    const toZ = this.getElevationAt(toTx, toTy);

    // Block crossing sideways across the stone side walls of the SW staircase (x < 6.2 or x > 7.8 while inside y in 8..9)
    if (fromOnStair !== toOnStair) {
      const crossingSideWall =
        (fromTx < 6.0 && toTx >= 6.0) ||
        (fromTx >= 6.0 && toTx < 6.0) ||
        (fromTx > 8.0 && toTx <= 8.0) ||
        (fromTx <= 8.0 && toTx > 8.0);
      if (crossingSideWall) {
        return false;
      }
      // Also require smooth elevation match when stepping onto/off top or bottom of stairs
      if (Math.abs(toZ - fromZ) > 0.35) {
        return false;
      }
    }

    // Keep player centered cleanly on the stone treads between the two balustrades
    if (toOnStair && (toTx < 6.42 || toTx > 7.58)) {
      return false;
    }

    const samples: Array<[number, number]> = [
      [toTx - margin, toTy - margin],
      [toTx + margin, toTy - margin],
      [toTx - margin, toTy + margin],
      [toTx + margin, toTy + margin],
    ];

    for (const [sx, sy] of samples) {
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      if (ix < 1 || iy < 1 || ix >= this.width - 1 || iy >= this.height - 1) {
        return false;
      }
      const tile = this.tiles[iy][ix];
      if (tile.solid) return false;

      // Ignore cliff mismatch on footprint corners ONLY while smoothly traversing stairs top/bottom
      if (!fromOnStair && !toOnStair) {
        if (tile.kind === 'stairs_sw') {
          // Don't let side-approaching corners snag on stair side walls
          if (fromTx < 6.0 || fromTx > 8.0) return false;
        } else {
          const sampleZ = this.getElevationAt(sx, sy);
          if (Math.abs(sampleZ - fromZ) > 0.45) {
            return false;
          }
        }
      }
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
    // Gentle animated pixel ripples on the unfrozen Highland pond (dimmed at night, frozen in winter)
    this.pondRippleLayer.clear();
    if (this.currentSeason !== 'winter') {
      const pCenter = tileToScreen(15.35, 15.05, 0);
      const shift = Math.round(Math.sin(timeSec * 2.2) * 3);
      const nightDim = 1 - emissiveStrength * 0.72;
      this.pondRippleLayer
        .rect(Math.round(pCenter.x - 14 + shift), Math.round(pCenter.y - 3), 7, 1)
        .fill({ color: PALETTE.waterLight, alpha: 0.65 * nightDim });
      this.pondRippleLayer
        .rect(Math.round(pCenter.x + 4 - shift), Math.round(pCenter.y + 3), 8, 1)
        .fill({ color: PALETTE.waterLight, alpha: 0.58 * nightDim });
    }

    const flicker = 0.92 + Math.sin(timeSec * 6.5) * 0.05 + Math.sin(timeSec * 13.7) * 0.03;
    for (const sp of this.spawnedProps) {
      if (sp.glowSprite) {
        sp.glowSprite.alpha = emissiveStrength * flicker;
      }
    }
    for (const pool of this.groundGlows) {
      pool.alpha = emissiveStrength * flicker * 0.85;
    }
  }
}
