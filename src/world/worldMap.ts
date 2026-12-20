import { Container, Sprite } from 'pixi.js';
import { buildEnvTextures, type EnvTextureSet } from '../art/envSprites';
import { buildTileTextures, type TileTextureSet } from '../art/tileSprites';
import { isoDepth, tileToScreen } from '../engine/iso';
import type { Season } from '../engine/palette';
import { hash2D } from '../engine/pixelCanvas';

export type GroundKind = 'grass' | 'cobble' | 'dirt' | 'soil' | 'water' | 'stairs_se';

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
    | 'lanternPost'
    | 'barrel'
    | 'crate'
    | 'clayPot'
    | 'firewood'
    | 'fenceNE'
    | 'fenceNW'
    | 'cropSprout'
    | 'cropCabbage';
  tx: number;
  ty: number;
  z: number;
  /** Footprint tiles that block movement */
  solidTiles?: Array<[number, number]>;
  /** Sprite anchor relative to texture (0..1) */
  anchorX: number;
  anchorY: number;
  /** Depth bias adjustment for fine sorting */
  depthBias?: number;
  /** Whether tall foliage/roof fades when player walks behind it */
  occluder?: boolean;
  /** Occlusion screen-space bounding box relative to prop screen anchor */
  occludeBox?: { dx: number; dy: number; w: number; h: number };
}

export interface SpawnedProp {
  def: PropDef;
  sprite: Sprite;
  glowSprite?: Sprite;
  baseAlpha: number;
}

export class WorldMap {
  readonly width = 20;
  readonly height = 20;
  readonly tiles: MapTile[][] = [];
  readonly props: PropDef[] = [];

  readonly groundLayer = new Container();
  readonly objectLayer = new Container();
  readonly glowLayer = new Container();

  private tileTextures!: TileTextureSet;
  private envTextures!: EnvTextureSet;
  private tileSprites: Array<{ sprite: Sprite; x: number; y: number; tile: MapTile }> = [];
  private spawnedProps: SpawnedProp[] = [];
  private waterAnimTimer = 0;
  private waterFrame = 0;

  /** Chimney world-pixel emission point for smoke particles */
  readonly chimneyWorldPos = { x: 0, y: 0 };

  constructor(season: Season) {
    this.objectLayer.sortableChildren = true;
    this.glowLayer.sortableChildren = true;

    this.generateStarterHamletLayout();
    this.rebuildTextures(season);
  }

  private generateStarterHamletLayout(): void {
    // Initialize 20x20 Highland clearing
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

    // 1. Raised Northwest Stone Terrace (z = 1, 16px elevation!) for the Repaired Cottage
    for (let y = 2; y <= 7; y++) {
      for (let x = 2; x <= 9; x++) {
        this.tiles[y][x].elevation = 1;
        this.tiles[y][x].kind = y >= 6 || x >= 8 ? 'cobble' : 'grass';
      }
    }

    // Stone Stairs connecting terrace (y=7, z=1) smoothly down to main plaza (y=9, z=0)
    // Placed at x=6,7, y=8
    this.tiles[8][6] = { kind: 'stairs_se', elevation: 0, solid: false, variant: 0 };
    this.tiles[8][7] = { kind: 'stairs_se', elevation: 0, solid: false, variant: 0 };

    // 2. Main Cobblestone & Packed-Dirt Village Crossroads
    for (let x = 3; x <= 17; x++) {
      this.tiles[9][x].kind = (x + 9) % 3 === 0 ? 'dirt' : 'cobble';
      this.tiles[10][x].kind = (x + 10) % 4 === 0 ? 'dirt' : 'cobble';
    }
    for (let y = 8; y <= 17; y++) {
      if (y === 8) continue;
      this.tiles[y][9].kind = y % 3 === 0 ? 'dirt' : 'cobble';
      this.tiles[y][10].kind = y % 4 === 0 ? 'dirt' : 'cobble';
    }
    // Dirt lane curving toward the Run-Down Workshop on the east
    for (let y = 4; y <= 8; y++) {
      this.tiles[y][11].kind = 'dirt';
      this.tiles[y][12].kind = 'cobble';
    }

    // 3. Starter Fenced Garden Plot (southwest: x=4..7, y=13..15)
    for (let y = 13; y <= 15; y++) {
      for (let x = 4; x <= 7; x++) {
        this.tiles[y][x].kind = 'soil';
      }
    }

    // 4. Small Highland Teal Pond (southeast: x=14..16, y=14..15)
    for (let y = 14; y <= 15; y++) {
      for (let x = 14; x <= 16; x++) {
        this.tiles[y][x].kind = 'water';
        this.tiles[y][x].solid = true;
      }
    }

    // 5. Place Buildings, Trees & Village Props
    // Tier 1 Repaired Cottage on raised terrace
    const cottageSolid: Array<[number, number]> = [];
    for (let y = 3; y <= 5; y++) {
      for (let x = 3; x <= 6; x++) cottageSolid.push([x, y]);
    }
    this.props.push({
      id: 'cottage-1',
      kind: 'cottageTier1',
      tx: 5.0,
      ty: 5.5,
      z: 1,
      solidTiles: cottageSolid,
      anchorX: 0.48,
      anchorY: 0.9,
      depthBias: 150,
      occluder: true,
      occludeBox: { dx: -56, dy: -88, w: 112, h: 74 },
    });

    const cottagePos = tileToScreen(5.0, 5.5, 1);
    this.chimneyWorldPos.x = cottagePos.x - 10;
    this.chimneyWorldPos.y = cottagePos.y - 84;

    // Tier 0 Run-Down Workshop on east side
    const workshopSolid: Array<[number, number]> = [];
    for (let y = 5; y <= 7; y++) {
      for (let x = 13; x <= 15; x++) workshopSolid.push([x, y]);
    }
    this.props.push({
      id: 'workshop-0',
      kind: 'workshopTier0',
      tx: 14.5,
      ty: 7.4,
      z: 0,
      solidTiles: workshopSolid,
      anchorX: 0.5,
      anchorY: 0.91,
      depthBias: 140,
      occluder: true,
      occludeBox: { dx: -50, dy: -80, w: 100, h: 66 },
    });

    // Village Well near lower crossroads
    this.props.push({
      id: 'well-1',
      kind: 'well',
      tx: 12.2,
      ty: 12.2,
      z: 0,
      solidTiles: [[12, 12]],
      anchorX: 0.5,
      anchorY: 0.86,
    });

    // Lantern Posts along the village square (glow warmly at dusk/night!)
    const lanterns: Array<[number, number, number]> = [
      [8.3, 7.6, 1],
      [11.2, 10.6, 0],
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
        anchorX: 0.5,
        anchorY: 0.9,
      });
    });

    // Props around Cottage & Workshop (barrels, crates, clay pots, firewood)
    const propItems: Array<[PropDef['kind'], number, number, number, boolean]> = [
      ['barrel', 7.3, 5.2, 1, true],
      ['clayPot', 7.6, 5.8, 1, false],
      ['clayPot', 3.4, 6.4, 1, false],
      ['crate', 12.6, 7.6, 0, true],
      ['barrel', 13.1, 8.2, 0, true],
      ['firewood', 16.3, 7.5, 0, true],
      ['crate', 11.4, 12.6, 0, false],
      ['barrel', 3.4, 13.4, 0, true],
    ];
    propItems.forEach(([kind, tx, ty, z, solid], i) => {
      this.props.push({
        id: `prop-${i}`,
        kind,
        tx,
        ty,
        z,
        solidTiles: solid ? [[Math.floor(tx), Math.floor(ty)]] : undefined,
        anchorX: 0.5,
        anchorY: 0.85,
      });
    });

    // Garden Fences framing the tilled crop plot
    for (let x = 4; x <= 7; x++) {
      this.props.push({
        id: `fence-n-${x}`,
        kind: 'fenceNE',
        tx: x + 0.1,
        ty: 12.6,
        z: 0,
        solidTiles: x === 5 ? undefined : [[x, 12]], // leave gate opening at x=5!
        anchorX: 0.5,
        anchorY: 0.78,
      });
    }
    for (let y = 13; y <= 15; y++) {
      this.props.push({
        id: `fence-w-${y}`,
        kind: 'fenceNW',
        tx: 3.4,
        ty: y + 0.1,
        z: 0,
        solidTiles: [[3, y]],
        anchorX: 0.5,
        anchorY: 0.78,
      });
    }

    // Crops inside the garden
    for (let y = 13; y <= 15; y++) {
      for (let x = 4; x <= 7; x++) {
        this.props.push({
          id: `crop-${x}-${y}`,
          kind: x <= 5 ? 'cropCabbage' : 'cropSprout',
          tx: x + 0.2,
          ty: y + 0.2,
          z: 0,
          anchorX: 0.5,
          anchorY: 0.78,
          depthBias: -100,
        });
      }
    }

    // Slender Highland Cypress accents (like E-Expanded!)
    const cypressCoords: Array<[number, number, number]> = [
      [10.4, 4.2, 0],
      [15.4, 4.0, 0],
      [2.6, 11.4, 0],
      [13.4, 16.4, 0],
    ];
    cypressCoords.forEach(([tx, ty, z], i) => {
      this.props.push({
        id: `cypress-${i}`,
        kind: 'cypressTree',
        tx,
        ty,
        z,
        solidTiles: [[Math.floor(tx), Math.floor(ty)]],
        anchorX: 0.5,
        anchorY: 0.9,
        occluder: true,
        occludeBox: { dx: -12, dy: -50, w: 24, h: 42 },
      });
    });

    // Lush Highland Oak Trees framing the clearing (with alpha-fade occlusion!)
    const oakCoords: Array<[number, number, number]> = [
      [1.4, 3.2, 0],
      [1.4, 7.6, 0],
      [7.4, 1.4, 0],
      [12.4, 2.2, 0],
      [17.4, 4.4, 0],
      [17.6, 10.6, 0],
      [17.2, 16.6, 0],
      [1.8, 15.6, 0],
      [6.4, 17.6, 0],
      [11.4, 17.2, 0],
    ];
    oakCoords.forEach(([tx, ty, z], i) => {
      this.props.push({
        id: `oak-${i}`,
        kind: 'oakTree',
        tx,
        ty,
        z,
        solidTiles: [[Math.floor(tx), Math.floor(ty)]],
        anchorX: 0.5,
        anchorY: 0.9,
        occluder: true,
        occludeBox: { dx: -28, dy: -66, w: 56, h: 52 },
      });
    });

    // Shrubs & bushes
    const bushCoords: Array<[number, number, number]> = [
      [2.5, 6.4, 1],
      [13.4, 13.6, 0],
      [16.5, 13.2, 0],
      [8.3, 15.8, 0],
      [15.4, 11.4, 0],
    ];
    bushCoords.forEach(([tx, ty, z], i) => {
      this.props.push({
        id: `bush-${i}`,
        kind: 'bush',
        tx,
        ty,
        z,
        anchorX: 0.5,
        anchorY: 0.82,
      });
    });

    // Bake solid flags from all placed props into tile grid
    for (const p of this.props) {
      if (!p.solidTiles) continue;
      for (const [sx, sy] of p.solidTiles) {
        if (sx >= 0 && sy >= 0 && sx < this.width && sy < this.height) {
          this.tiles[sy][sx].solid = true;
        }
      }
    }
  }

  /** Rebuilds all season-sensitive textures and updates live sprites cleanly */
  rebuildTextures(season: Season): void {
    this.tileTextures = buildTileTextures(season);
    this.envTextures = buildEnvTextures(season);

    // Clear existing sprite displays
    this.groundLayer.removeChildren();
    this.tileSprites = [];
    for (const sp of this.spawnedProps) {
      this.objectLayer.removeChild(sp.sprite);
      if (sp.glowSprite) this.glowLayer.removeChild(sp.glowSprite);
    }
    this.spawnedProps = [];

    // 1. Render ground tiles back-to-front (y then x ensures correct 16px terrace skirt overlap)
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const tile = this.tiles[y][x];
        const pos = tileToScreen(x, y, tile.elevation);
        const tex = this.getTileTexture(tile);
        const spr = new Sprite(tex);
        spr.anchor.set(0.5, 0);
        spr.x = Math.round(pos.x);
        // Align diamond center at pos.y => top of 32x16 diamond is pos.y - 8
        spr.y = Math.round(pos.y - 8);
        if (tile.kind === 'stairs_se') {
          // Stairs sprite is 32x32 rising 16px above ground level
          spr.y = Math.round(pos.y - 24);
        }
        this.groundLayer.addChild(spr);
        this.tileSprites.push({ sprite: spr, x, y, tile });
      }
    }

    // 2. Spawn all environment props, buildings, trees & emissive dusk/night glow masks
    for (const def of this.props) {
      const tex = this.envTextures[def.kind];
      const spr = new Sprite(tex);
      spr.anchor.set(def.anchorX, def.anchorY);
      const pos = tileToScreen(def.tx, def.ty, def.z);
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y);
      spr.zIndex = isoDepth(def.tx, def.ty, def.z, def.depthBias ?? 0);
      this.objectLayer.addChild(spr);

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
      }

      this.spawnedProps.push({
        def,
        sprite: spr,
        glowSprite,
        baseAlpha: 1,
      });
    }
  }

  private getTileTexture(tile: MapTile) {
    if (tile.elevation === 1) {
      return tile.kind === 'cobble' ? this.tileTextures.terraceCobble : this.tileTextures.terraceGrass;
    }
    switch (tile.kind) {
      case 'grass':
        return this.tileTextures.grass[tile.variant % this.tileTextures.grass.length];
      case 'cobble':
        return this.tileTextures.cobble[tile.variant % this.tileTextures.cobble.length];
      case 'dirt':
        return this.tileTextures.dirt[tile.variant % this.tileTextures.dirt.length];
      case 'soil':
        return this.tileTextures.soil;
      case 'water':
        return this.tileTextures.water[this.waterFrame];
      case 'stairs_se':
        return this.tileTextures.stairsSE;
    }
  }

  /** Continuous elevation lookup (smooth linear ramp on stair tiles from z=1 at y=7.5 to z=0 at y=8.5) */
  getElevationAt(tx: number, ty: number): number {
    const ix = Math.floor(tx);
    const iy = Math.floor(ty);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return 0;
    const tile = this.tiles[iy][ix];
    if (tile.kind === 'stairs_se') {
      const frac = Math.max(0, Math.min(1, ty - iy));
      return 1 - frac;
    }
    return tile.elevation;
  }

  /** Checks whether a tile coordinate (tx, ty) is walkable from current elevation z */
  canWalkTo(tx: number, ty: number, currentZ: number): boolean {
    const margin = 0.22;
    const samples: Array<[number, number]> = [
      [tx - margin, ty - margin],
      [tx + margin, ty - margin],
      [tx - margin, ty + margin],
      [tx + margin, ty + margin],
    ];

    for (const [sx, sy] of samples) {
      const ix = Math.floor(sx);
      const iy = Math.floor(sy);
      if (ix < 1 || iy < 1 || ix >= this.width - 1 || iy >= this.height - 1) {
        return false;
      }
      const tile = this.tiles[iy][ix];
      if (tile.solid) return false;

      // Prevent jumping straight over 16px stone terrace cliffs without using stairs!
      const targetZ = this.getElevationAt(sx, sy);
      if (Math.abs(targetZ - currentZ) > 0.45 && tile.kind !== 'stairs_se') {
        return false;
      }
    }
    return true;
  }

  /** Smooth alpha-fade occlusion when the player stands behind tall trees or cottage roofs */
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
        playerScreenY - 12 >= top &&
        playerScreenY - 12 <= top + box.h;

      const targetAlpha = overlaps ? 0.48 : 1.0;
      sp.sprite.alpha += (targetAlpha - sp.sprite.alpha) * speed;
    }
  }

  /** Updates animated water ripples & dusk/night emissive window/lantern glow */
  update(dt: number, emissiveStrength: number, timeSec: number): void {
    this.waterAnimTimer += dt;
    if (this.waterAnimTimer >= 0.55) {
      this.waterAnimTimer = 0;
      this.waterFrame = (this.waterFrame + 1) % 2;
      const waterTex = this.tileTextures.water[this.waterFrame];
      for (const ts of this.tileSprites) {
        if (ts.tile.kind === 'water') {
          ts.sprite.texture = waterTex;
        }
      }
    }

    // Subtle warm hearth/lantern flicker when lights are on
    const flicker = 0.92 + Math.sin(timeSec * 6.5) * 0.05 + Math.sin(timeSec * 13.7) * 0.03;
    for (const sp of this.spawnedProps) {
      if (sp.glowSprite) {
        sp.glowSprite.alpha = emissiveStrength * flicker;
      }
    }
  }
}
