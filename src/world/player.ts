import { Sprite } from 'pixi.js';
import {
  buildPlayerTextures,
  DEFAULT_HERO_STYLE,
  type FacingDir,
  type PlayerTextureSet,
} from '../art/playerSprites';
import type { InputManager } from '../engine/input';
import { isoDepth, tileToScreen } from '../engine/iso';
import type { WorldMap } from './worldMap';

export class Player {
  /** Position in continuous isometric tile coordinates */
  tx = 9.5;
  ty = 9.6;
  z = 0;

  facing: FacingDir = 'SE';
  moving = false;

  readonly sprite: Sprite;
  private readonly textures: PlayerTextureSet;
  private animTimer = 0;
  private animFrame = 0;

  private readonly walkSpeed = 3.4; // tiles/sec
  private readonly sprintSpeed = 5.1; // tiles/sec

  constructor() {
    this.textures = buildPlayerTextures(DEFAULT_HERO_STYLE);
    this.sprite = new Sprite(this.textures.idle.SE[0]);
    // Art Bible v1.0: 32x32 cell with feet anchor at (16, 29)
    this.sprite.anchor.set(16 / 32, 29 / 32);
    this.syncVisualPosition();
  }

  get screenPos(): { x: number; y: number } {
    return tileToScreen(this.tx, this.ty, this.z);
  }

  update(dt: number, input: InputManager, world: WorldMap): void {
    const axis = input.getScreenMoveAxis();
    const isMoving = axis.x !== 0 || axis.y !== 0;
    this.moving = isMoving;

    if (isMoving) {
      // Convert screen-space directional input cleanly to 2:1 isometric tile-space motion
      // Screen Right (+x) => +tx, -ty ; Screen Down (+y) => +tx, +ty
      let dtx = axis.x * 0.5 + axis.y;
      let dty = axis.y - axis.x * 0.5;
      const len = Math.hypot(dtx, dty);
      if (len > 0) {
        dtx /= len;
        dty /= len;
      }

      const speed = input.isSprinting() ? this.sprintSpeed : this.walkSpeed;
      const stepX = dtx * speed * dt;
      const stepY = dty * speed * dt;

      // Update 4-diagonal facing direction from screen movement
      if (axis.y < -0.15) {
        this.facing = axis.x < -0.15 ? 'NW' : axis.x > 0.15 ? 'NE' : this.facing === 'SW' || this.facing === 'NW' ? 'NW' : 'NE';
      } else if (axis.y > 0.15) {
        this.facing = axis.x < -0.15 ? 'SW' : axis.x > 0.15 ? 'SE' : this.facing === 'SW' || this.facing === 'NW' ? 'SW' : 'SE';
      } else if (axis.x < 0) {
        this.facing = this.facing === 'NE' || this.facing === 'NW' ? 'NW' : 'SW';
      } else if (axis.x > 0) {
        this.facing = this.facing === 'NE' || this.facing === 'NW' ? 'NE' : 'SE';
      }

      // Smooth axis-separated sliding collision
      const nextTx = this.tx + stepX;
      if (world.canWalkTo(nextTx, this.ty, this.z)) {
        this.tx = nextTx;
      }
      const nextTy = this.ty + stepY;
      if (world.canWalkTo(this.tx, nextTy, this.z)) {
        this.ty = nextTy;
      }

      this.z = world.getElevationAt(this.tx, this.ty);

      // Advance 4-frame walk cycle
      this.animTimer += dt * (input.isSprinting() ? 1.35 : 1.0);
      const frameDur = 0.14;
      if (this.animTimer >= frameDur) {
        this.animTimer -= frameDur;
        this.animFrame = (this.animFrame + 1) % 4;
      }
      this.sprite.texture = this.textures.walk[this.facing][this.animFrame];
    } else {
      // Gentle 2-frame idle breathing bob
      this.animTimer += dt;
      if (this.animTimer >= 0.55) {
        this.animTimer = 0;
        this.animFrame = (this.animFrame + 1) % 2;
      }
      this.sprite.texture = this.textures.idle[this.facing][this.animFrame % 2];
    }

    this.syncVisualPosition();
  }

  private syncVisualPosition(): void {
    const pos = tileToScreen(this.tx, this.ty, this.z);
    this.sprite.x = Math.round(pos.x);
    this.sprite.y = Math.round(pos.y);
    this.sprite.zIndex = isoDepth(this.tx, this.ty, this.z, 20);
  }
}
