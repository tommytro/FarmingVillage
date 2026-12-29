import { Container, Graphics, Sprite, Text } from 'pixi.js';
import { buildGroundShadowAsset } from '../art/grounding';
import {
  buildPlayerTextures,
  PLAYER_ANCHOR_X,
  PLAYER_ANCHOR_Y,
  type FacingDir,
  type PlayerAnimState,
  type PlayerSwordVisualTier,
  type PlayerTextureSet,
  type PlayerToolAnimKind,
} from '../art/playerSprites';
import type { RawImageAtlas } from '../art/spriteLoader';
import type { InputManager } from '../engine/input';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import type { ShadowLightState } from './environment';
import type { WalkableWorld } from './interiorScene';

interface PixelParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  age: number;
  life: number;
  size: number;
  color: string;
}

interface DashGhost {
  sprite: Sprite;
  age: number;
  life: number;
}

interface FloatingTextPopup {
  text: Text;
  vy: number;
  age: number;
  life: number;
}

const FACING_TILE_VECTORS: Record<FacingDir, { dx: number; dy: number }> = {
  SE: { dx: 1, dy: 0 },
  SW: { dx: 0, dy: 1 },
  NE: { dx: 0, dy: -1 },
  NW: { dx: -1, dy: 0 },
};

const ACTION_DURATIONS: Record<'attack' | 'tool' | 'dodge', number[]> = {
  attack: [0.06, 0.085, 0.08, 0.065],
  tool: [0.09, 0.065, 0.11, 0.08],
  dodge: [0.05, 0.09, 0.08, 0.06],
};

export class Player {
  /** Position in continuous isometric tile coordinates (starts in the open forest camp clearing) */
  tx = 89.2;
  ty = 90.2;
  z = 0;

  facing: FacingDir = 'SE';
  state: PlayerAnimState = 'idle';
  activeToolKind: PlayerToolAnimKind = 'axe';
  activeSwordTier: PlayerSwordVisualTier = 'rustic';
  mounted = false;
  boating = false;
  fishing = false;
  private mountBobPhase = 0;

  readonly sprite: Sprite;
  readonly shadowSprite: Sprite;
  readonly vfxLayer = new Container();

  private readonly textures: PlayerTextureSet;
  private readonly particleGraphics = new Graphics();
  private readonly particles: PixelParticle[] = [];
  private readonly ghosts: DashGhost[] = [];
  private readonly popups: FloatingTextPopup[] = [];

  private animTimer = 0;
  private animFrame = 0;
  private blinkCooldown = 2.8;
  private blinkTimer = 0;
  private dodgeCooldown = 0;
  private damageFlashTimer = 0;
  private parryWindowTimer = 0;
  private parryCooldown = 0;
  private slashArcTimer = 0;
  private queuedAction: 'attack' | 'tool' | 'dodge' | null = null;
  private actionDir = { dx: 1, dy: 0 };
  onToolImpact?: () => void;
  onAttackImpact?: () => void;

  private readonly walkSpeed = 3.2; // tiles/sec
  private readonly runSpeed = 5.0; // tiles/sec
  private readonly dodgeSpeed = 8.4; // tiles/sec

  constructor(atlas: RawImageAtlas) {
    this.textures = buildPlayerTextures(atlas);
    this.sprite = new Sprite(this.textures.idle.SE[0]);
    this.sprite.anchor.set(PLAYER_ANCHOR_X, PLAYER_ANCHOR_Y);

    // Dynamic ground-projected hero cast shadow (lives on world.shadowLayer beneath all sprites!)
    const sh = buildGroundShadowAsset(atlas.heroSE, 0.5, 58 / 64, {
      mode: 'canopy',
      sunDx: 0.42,
      sunDy: 0.2,
      maxCastHeight: 44,
      trunkCx: 32,
      trunkCy: 58,
      trunkRx: 8,
      trunkRy: 3.5,
    });
    this.shadowSprite = new Sprite(sh.castTexture);
    this.shadowSprite.pivot.set(sh.pivotX, sh.pivotY);

    this.vfxLayer.addChild(this.particleGraphics);
    this.syncVisualPosition();
  }

  updateShadowLight(state: ShadowLightState): void {
    this.shadowSprite.skew.x = state.skewX;
    this.shadowSprite.scale.y = state.scaleY;
    this.shadowSprite.alpha = state.alpha * 0.88;
  }

  get screenPos(): { x: number; y: number } {
    return tileToScreen(this.tx, this.ty, this.z);
  }

  get stateLabel(): string {
    switch (this.state) {
      case 'idle':
        return 'Idle';
      case 'walk':
        return 'Walk';
      case 'run':
        return 'Sprint';
      case 'attack':
        return 'Slash';
      case 'tool':
        return 'Tool';
      case 'dodge':
        return 'Dodge';
      case 'parry':
        return 'Parry';
      case 'fish':
        return 'Fish';
      case 'ride':
        return 'Ride';
      case 'row':
        return 'Row';
    }
  }

  triggerAction(
    action: 'attack' | 'tool' | 'dodge',
    input: InputManager,
    visualOverride?: PlayerToolAnimKind | PlayerSwordVisualTier,
  ): void {
    if (action === 'dodge' && this.dodgeCooldown > 0) return;

    if (action === 'tool' && visualOverride && (visualOverride === 'axe' || visualOverride === 'pickaxe' || visualOverride === 'hammer' || visualOverride === 'hoe' || visualOverride === 'watering_can')) {
      this.activeToolKind = visualOverride;
    } else if (action === 'attack' && visualOverride && (visualOverride === 'rustic' || visualOverride === 'iron' || visualOverride === 'steel' || visualOverride === 'silver' || visualOverride === 'runic')) {
      this.activeSwordTier = visualOverride;
    }

    // Buffer action cleanly if we're near the end of an active animation
    if (this.state === 'attack' || this.state === 'tool' || this.state === 'dodge') {
      this.queuedAction = action;
      return;
    }

    this.startAction(action, input);
  }

  private startAction(action: 'attack' | 'tool' | 'dodge', input: InputManager): void {
    // Allow aiming action immediately toward held directional keys
    const axis = input.getScreenMoveAxis();
    if (axis.x !== 0 || axis.y !== 0) {
      this.updateFacingFromAxis(axis.x, axis.y);
      let dtx = axis.x * 0.5 + axis.y;
      let dty = axis.y - axis.x * 0.5;
      const len = Math.hypot(dtx, dty) || 1;
      this.actionDir = { dx: dtx / len, dy: dty / len };
    } else {
      const f = FACING_TILE_VECTORS[this.facing];
      this.actionDir = { dx: f.dx, dy: f.dy };
    }

    this.state = action;
    this.animFrame = 0;
    this.animTimer = 0;

    if (action === 'dodge') {
      this.dodgeCooldown = 0.42;
      this.spawnDustBurst(6, 1.3);
      this.spawnDashGhost();
    }
  }

  private updateFacingFromAxis(ax: number, ay: number): void {
    if (ay < -0.15) {
      this.facing = ax < -0.15 ? 'NW' : ax > 0.15 ? 'NE' : this.facing === 'SW' || this.facing === 'NW' ? 'NW' : 'NE';
    } else if (ay > 0.15) {
      this.facing = ax < -0.15 ? 'SW' : ax > 0.15 ? 'SE' : this.facing === 'SW' || this.facing === 'NW' ? 'SW' : 'SE';
    } else if (ax < 0) {
      this.facing = this.facing === 'NE' || this.facing === 'NW' ? 'NW' : 'SW';
    } else if (ax > 0) {
      this.facing = this.facing === 'NE' || this.facing === 'NW' ? 'NE' : 'SE';
    }
  }

  private moveWithSlide(stepX: number, stepY: number, world: WalkableWorld): void {
    const dist = Math.hypot(stepX, stepY);
    const steps = dist > 0.16 ? Math.ceil(dist / 0.14) : 1;
    const dx = stepX / steps;
    const dy = stepY / steps;
    for (let i = 0; i < steps; i++) {
      const resolved = world.resolveMovement(this.tx + dx, this.ty + dy, this.tx, this.ty);
      this.tx = resolved.tx;
      this.ty = resolved.ty;
    }
    this.z = world.getElevationAt(this.tx, this.ty);
  }

  private spawnDustBurst(count: number, spread = 1.0): void {
    const pos = this.screenPos;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: pos.x + (Math.random() - 0.5) * 10 * spread,
        y: pos.y + (Math.random() - 0.5) * 4,
        vx: (Math.random() - 0.5) * 26 * spread,
        vy: -(8 + Math.random() * 14),
        gravity: 34,
        age: 0,
        life: 0.28 + Math.random() * 0.18,
        size: Math.random() > 0.5 ? 2 : 1,
        color: Math.random() > 0.4 ? PALETTE.dirtLight : PALETTE.plasterBase,
      });
    }
  }

  /** Burst wood chips & canopy leaves right at a chopped tree trunk */
  spawnChopBurst(worldX: number, worldY: number, felled: boolean): void {
    const count = felled ? 16 : 9;
    for (let i = 0; i < count; i++) {
      const isLeaf = i % 3 === 0;
      const col = isLeaf
        ? i % 2 === 0
          ? PALETTE.grassLight
          : PALETTE.leafMid
        : i % 2 === 0
          ? PALETTE.woodLight
          : PALETTE.dirtLight;
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * (felled ? 24 : 12),
        y: worldY + (Math.random() - 0.5) * (felled ? 18 : 8),
        vx: (Math.random() - 0.5) * (felled ? 76 : 54),
        vy: -(18 + Math.random() * (felled ? 44 : 26)),
        gravity: isLeaf ? 38 : 115,
        age: 0,
        life: (isLeaf ? 0.45 : 0.3) + Math.random() * 0.2,
        size: Math.random() > 0.45 ? 2 : 1,
        color: col,
      });
    }
  }

  /** Burst crisp wood chips, sawdust & golden sparks when hammering a building under construction */
  spawnBuildBurst(worldX: number, worldY: number, completed: boolean): void {
    const count = completed ? 28 : 11;
    for (let i = 0; i < count; i++) {
      const isGold = completed ? i % 2 === 0 : i % 3 === 0;
      const col = isGold
        ? i % 4 === 0
          ? PALETTE.ivory
          : PALETTE.amberBase
        : i % 2 === 0
          ? PALETTE.woodLight
          : PALETTE.dirtLight;
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * (completed ? 54 : 20),
        y: worldY + (Math.random() - 0.5) * (completed ? 28 : 12),
        vx: (Math.random() - 0.5) * (completed ? 110 : 62),
        vy: -(24 + Math.random() * (completed ? 68 : 34)),
        gravity: isGold ? 68 : 128,
        age: 0,
        life: (completed ? 0.52 : 0.3) + Math.random() * 0.22,
        size: completed && i % 3 === 0 ? 2 : Math.random() > 0.5 ? 2 : 1,
        color: col,
      });
    }
  }

  /** Brief crimson hit flash, impact particles & floating `-HP` popup on taking damage */
  triggerDamageFeedback(amount: number): void {
    this.damageFlashTimer = 0.24;
    const pos = this.screenPos;
    for (let i = 0; i < 10; i++) {
      this.particles.push({
        x: pos.x + (Math.random() - 0.5) * 12,
        y: pos.y - 16 + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 62,
        vy: -(18 + Math.random() * 28),
        gravity: 110,
        age: 0,
        life: 0.28 + Math.random() * 0.16,
        size: Math.random() > 0.45 ? 2 : 1,
        color: i % 3 === 0 ? PALETTE.ivory : i % 2 === 0 ? PALETTE.brickLight : '#C24A44',
      });
    }
    this.spawnFloatingNumber(`-${amount} HP`, 'damage');
  }

  /** Joyful emerald healing sparkle burst & floating `+HP` popup when eating or resting */
  triggerHealFeedback(amount: number): void {
    const pos = this.screenPos;
    for (let i = 0; i < 12; i++) {
      this.particles.push({
        x: pos.x + (Math.random() - 0.5) * 18,
        y: pos.y - 8 - Math.random() * 16,
        vx: (Math.random() - 0.5) * 20,
        vy: -(16 + Math.random() * 22),
        gravity: -8,
        age: 0,
        life: 0.42 + Math.random() * 0.2,
        size: i % 3 === 0 ? 2 : 1,
        color: i % 3 === 0 ? PALETTE.ivory : i % 2 === 0 ? PALETTE.grassLight : PALETTE.grassBase,
      });
    }
    this.spawnFloatingNumber(`+${amount} HP`, 'heal');
  }

  /** Returns true while mid-dodge dash i-frames are active (lets Spacebar dodge through enemy strikes!) */
  isDodgeInvulnerable(): boolean {
    return this.state === 'dodge' && this.animFrame <= 2;
  }

  /** Returns true while active RMB Parry stance window is open */
  isParrying(): boolean {
    return this.parryWindowTimer > 0;
  }

  /** Initiates a crisp 0.30s melee Parry stance (`RMB` with Sword equipped) */
  triggerParry(): boolean {
    if (this.parryCooldown > 0 || this.state === 'dodge') return false;
    this.parryWindowTimer = 0.3;
    this.parryCooldown = 0.55;
    // Brief subtle glint burst signaling active parry timing
    const f = FACING_TILE_VECTORS[this.facing];
    const p = tileToScreen(this.tx + f.dx * 0.45, this.ty + f.dy * 0.45, this.z);
    for (let i = 0; i < 6; i++) {
      this.particles.push({
        x: p.x + (Math.random() - 0.5) * 10,
        y: p.y - 16 + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 32,
        vy: -(8 + Math.random() * 16),
        gravity: 30,
        age: 0,
        life: 0.22,
        size: 1,
        color: i % 2 === 0 ? PALETTE.ivory : PALETTE.waterLight,
      });
    }
    return true;
  }

  /** Celebratory metallic clang spark burst + `PARRY!` popup when deflecting an enemy blow! */
  triggerParrySuccessFeedback(): void {
    this.parryWindowTimer = 0;
    this.parryCooldown = 0.2;
    const pos = this.screenPos;
    for (let i = 0; i < 18; i++) {
      const ang = (Math.PI * 2 * i) / 18;
      const spd = 48 + Math.random() * 44;
      this.particles.push({
        x: pos.x,
        y: pos.y - 16,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd * 0.65 - 12,
        gravity: 65,
        age: 0,
        life: 0.34 + Math.random() * 0.14,
        size: i % 2 === 0 ? 2 : 1,
        color: i % 3 === 0 ? PALETTE.ivory : i % 3 === 1 ? PALETTE.amberBase : PALETTE.waterLight,
      });
    }
    this.spawnWorldNumber(pos.x, pos.y - 46, 'PARRY!', 0xf6d878);
  }

  /** Joyful gold/ivory fountain + `LEVEL UP!` popup on gaining an RPG level! */
  triggerLevelUpFeedback(newLevel: number): void {
    const pos = this.screenPos;
    for (let i = 0; i < 24; i++) {
      this.particles.push({
        x: pos.x + (Math.random() - 0.5) * 22,
        y: pos.y - 6 - Math.random() * 18,
        vx: (Math.random() - 0.5) * 56,
        vy: -(28 + Math.random() * 42),
        gravity: 34,
        age: 0,
        life: 0.55 + Math.random() * 0.28,
        size: i % 2 === 0 ? 2 : 1,
        color: i % 3 === 0 ? PALETTE.ivory : i % 3 === 1 ? PALETTE.amberBase : PALETTE.grassLight,
      });
    }
    this.spawnWorldNumber(pos.x, pos.y - 54, `LEVEL ${newLevel}!`, 0xf6d878);
  }

  /** Spawns a crisp floating combat/XP/crit number at any world screen coordinate */
  spawnWorldNumber(worldX: number, worldY: number, label: string, fillHex: number): void {
    const txt = new Text({
      text: label,
      style: {
        fontFamily: 'monospace',
        fontSize: 10,
        fontWeight: 'bold',
        fill: fillHex,
        stroke: { color: 0x1e2024, width: 3 },
      },
      resolution: 2,
    });
    txt.anchor.set(0.5, 0.5);
    txt.x = Math.round(worldX + (Math.random() - 0.5) * 8);
    txt.y = Math.round(worldY);
    this.vfxLayer.addChild(txt);
    this.popups.push({ text: txt, vy: -22, age: 0, life: 0.95 });
  }

  spawnFloatingNumber(label: string, kind: 'heal' | 'damage'): void {
    const pos = this.screenPos;
    this.spawnWorldNumber(pos.x, pos.y - 44, label, kind === 'heal' ? 0xb0d676 : 0xf08878);
  }

  /** Burst crisp earth clods, sparkling water droplets, seed flecks, or harvest leaves for farming actions */
  spawnFarmBurst(worldX: number, worldY: number, kind: 'till' | 'water' | 'seed' | 'harvest'): void {
    const count = kind === 'harvest' ? 16 : kind === 'water' ? 14 : 11;
    for (let i = 0; i < count; i++) {
      let col: string;
      let gravity = 105;
      if (kind === 'till') {
        col = i % 3 === 0 ? PALETTE.grassBase : i % 2 === 0 ? PALETTE.dirtBase : PALETTE.woodBase;
        gravity = 128;
      } else if (kind === 'water') {
        col = i % 3 === 0 ? PALETTE.ivory : i % 2 === 0 ? PALETTE.waterLight : PALETTE.waterBase;
        gravity = 92;
      } else if (kind === 'seed') {
        col = i % 2 === 0 ? PALETTE.amberBase : PALETTE.dirtLight;
        gravity = 88;
      } else {
        col = i % 3 === 0 ? PALETTE.amberBase : i % 2 === 0 ? PALETTE.grassLight : PALETTE.ivory;
        gravity = 58;
      }
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * 18,
        y: worldY + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * (kind === 'harvest' ? 68 : 48),
        vy: -(16 + Math.random() * (kind === 'water' ? 24 : 32)),
        gravity,
        age: 0,
        life: (kind === 'harvest' ? 0.42 : 0.3) + Math.random() * 0.2,
        size: Math.random() > 0.48 ? 2 : 1,
        color: col,
      });
    }
  }

  /** Burst berries/leaves, mushroom caps, or rich planting soil right at a foraged or planted spot */
  spawnForageBurst(worldX: number, worldY: number, kind: 'berries' | 'mushroom' | 'plant'): void {
    const count = kind === 'mushroom' ? 10 : 12;
    for (let i = 0; i < count; i++) {
      let col: string;
      let gravity = 72;
      if (kind === 'berries') {
        const isBerry = i % 3 === 0;
        col = isBerry
          ? i % 2 === 0
            ? PALETTE.brickLight
            : PALETTE.brickBase
          : i % 2 === 0
            ? PALETTE.grassLight
            : PALETTE.leafMid;
        gravity = isBerry ? 112 : 44;
      } else if (kind === 'mushroom') {
        col = i % 3 === 0 ? PALETTE.brickLight : i % 3 === 1 ? PALETTE.ivory : PALETTE.dirtLight;
        gravity = 92;
      } else {
        const isSprout = i % 3 === 0;
        col = isSprout
          ? i % 2 === 0
            ? PALETTE.grassLight
            : PALETTE.grassBase
          : i % 2 === 0
            ? PALETTE.dirtLight
            : PALETTE.dirtBase;
        gravity = isSprout ? 48 : 118;
      }
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * 16,
        y: worldY + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 56,
        vy: -(16 + Math.random() * 28),
        gravity,
        age: 0,
        life: 0.3 + Math.random() * 0.22,
        size: Math.random() > 0.45 ? 2 : 1,
        color: col,
      });
    }
  }

  /** Burst crisp stone chips, metallic pickaxe sparks & hematite ore flecks at a mined rock/ore node */
  spawnMineBurst(worldX: number, worldY: number, shattered: boolean, isIron: boolean): void {
    const count = shattered ? 18 : 10;
    for (let i = 0; i < count; i++) {
      const isSpark = i % 4 === 0;
      const col = isSpark
        ? i % 8 === 0
          ? PALETTE.ivory
          : PALETTE.amberBase
        : isIron && i % 3 === 1
          ? i % 2 === 0
            ? PALETTE.brickLight
            : PALETTE.brickBase
          : i % 2 === 0
            ? PALETTE.stoneLight
            : PALETTE.stoneMid;
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * (shattered ? 26 : 14),
        y: worldY + (Math.random() - 0.5) * (shattered ? 16 : 8),
        vx: (Math.random() - 0.5) * (shattered ? 84 : 60),
        vy: -(22 + Math.random() * (shattered ? 48 : 30)),
        gravity: isSpark ? 75 : 145,
        age: 0,
        life: (isSpark ? 0.24 : 0.32) + Math.random() * 0.18,
        size: isSpark ? 1 : Math.random() > 0.4 ? 2 : 1,
        color: col,
      });
    }
  }

  private spawnStrikeSparks(kind: 'slash' | 'tool'): void {
    const f = FACING_TILE_VECTORS[this.facing];
    const impact = tileToScreen(this.tx + f.dx * 0.65, this.ty + f.dy * 0.65, this.z);
    const count = kind === 'slash' ? 6 : 8;
    for (let i = 0; i < count; i++) {
      const col =
        kind === 'slash'
          ? i % 2 === 0
            ? PALETTE.ivory
            : PALETTE.waterLight
          : i % 3 === 0
            ? PALETTE.woodLight
            : i % 3 === 1
              ? PALETTE.dirtLight
              : PALETTE.amberBase;
      this.particles.push({
        x: impact.x + (Math.random() - 0.5) * 10,
        y: impact.y - (kind === 'slash' ? 14 : 4) + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 48,
        vy: -(16 + Math.random() * 28),
        gravity: 95,
        age: 0,
        life: 0.26 + Math.random() * 0.18,
        size: Math.random() > 0.55 ? 2 : 1,
        color: col,
      });
    }
  }

  private spawnDashGhost(): void {
    const ghost = new Sprite(this.sprite.texture);
    ghost.anchor.set(PLAYER_ANCHOR_X, PLAYER_ANCHOR_Y);
    ghost.x = this.sprite.x;
    ghost.y = this.sprite.y;
    ghost.tint = 0x7cb8e8;
    ghost.alpha = 0.48;
    this.vfxLayer.addChild(ghost);
    this.ghosts.push({ sprite: ghost, age: 0, life: 0.2 });
  }

  update(dt: number, input: InputManager, world: WalkableWorld, speedMult = 1.0): void {
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.parryWindowTimer > 0) this.parryWindowTimer = Math.max(0, this.parryWindowTimer - dt);
    if (this.parryCooldown > 0) this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    if (this.slashArcTimer > 0) this.slashArcTimer = Math.max(0, this.slashArcTimer - dt);

    // 1. Handle active one-shot animations (Attack / Tool / Dodge)
    if (this.state === 'attack' || this.state === 'tool' || this.state === 'dodge') {
      const durations = ACTION_DURATIONS[this.state];
      this.animTimer += dt;

      // Apply forward dash velocity on Dodge only (attack stays firmly planted in place!)
      if (this.state === 'dodge') {
        const dashFactor = this.animFrame === 0 ? 0.5 : this.animFrame === 1 ? 1.0 : this.animFrame === 2 ? 0.75 : 0.2;
        this.moveWithSlide(
          this.actionDir.dx * this.dodgeSpeed * dashFactor * dt,
          this.actionDir.dy * this.dodgeSpeed * dashFactor * dt,
          world,
        );
      }

      if (this.animTimer >= durations[this.animFrame]) {
        this.animTimer -= durations[this.animFrame];
        this.animFrame++;

        // Trigger crisp VFX & combat/tool hit callbacks on impact frames!
        if (this.state === 'attack' && this.animFrame === 1) {
          this.slashArcTimer = 0.14;
          this.spawnStrikeSparks('slash');
          this.onAttackImpact?.();
        } else if (this.state === 'tool' && this.animFrame === 2) {
          this.spawnStrikeSparks('tool');
          this.onToolImpact?.();
        } else if (this.state === 'dodge' && (this.animFrame === 1 || this.animFrame === 2)) {
          this.spawnDashGhost();
          this.spawnDustBurst(2, 0.8);
        }

        if (this.animFrame >= durations.length) {
          // Action complete — execute buffered action if queued, otherwise return cleanly to locomotion
          const nextQueued = this.queuedAction;
          this.queuedAction = null;
          this.state = 'idle';
          this.animFrame = 0;
          this.animTimer = 0;
          if (nextQueued) {
            this.startAction(nextQueued, input);
          }
        }
      }

      if (this.state === 'attack' || this.state === 'tool' || this.state === 'dodge') {
        const frames =
          this.state === 'tool'
            ? this.textures.toolByKind[this.activeToolKind][this.facing]
            : this.state === 'attack'
              ? this.textures.attackByTier[this.activeSwordTier][this.facing]
              : this.textures[this.state][this.facing];
        this.sprite.texture = frames[Math.min(this.animFrame, frames.length - 1)];
        this.syncVisualPosition();
        this.updateVfx(dt);
        return;
      }
    }

    // 2. Locomotion states (Idle / Walk / Sprint)
    const axis = input.getScreenMoveAxis();
    const isMoving = axis.x !== 0 || axis.y !== 0;

    if (isMoving) {
      const sprinting = input.isSprinting();
      const targetState: PlayerAnimState = sprinting ? 'run' : 'walk';
      if (this.state !== targetState) {
        this.state = targetState;
        this.animFrame = 0;
        this.animTimer = 0;
      }

      let dtx = axis.x * 0.5 + axis.y;
      let dty = axis.y - axis.x * 0.5;
      const len = Math.hypot(dtx, dty) || 1;
      dtx /= len;
      dty /= len;

      this.updateFacingFromAxis(axis.x, axis.y);

      const speed = (sprinting ? this.runSpeed : this.walkSpeed) * Math.max(0.5, speedMult);
      this.moveWithSlide(dtx * speed * dt, dty * speed * dt, world);

      const frameDur = sprinting ? 0.085 : 0.115;
      this.animTimer += dt;
      if (this.animTimer >= frameDur) {
        this.animTimer -= frameDur;
        this.animFrame = (this.animFrame + 1) % 6;
        // Kick up subtle footstep dust on contact frames during sprint (suppressed when boating!)
        if (!this.boating && (this.animFrame === 1 || this.animFrame === 4) && (sprinting || Math.random() < 0.35)) {
          this.spawnDustBurst(sprinting ? 2 : 1, sprinting ? 0.9 : 0.5);
        }
      }

      const frames = sprinting ? this.textures.run[this.facing] : this.textures.walk[this.facing];
      this.sprite.texture = frames[this.animFrame];
    } else {
      if (this.state !== 'idle') {
        this.state = 'idle';
        this.animFrame = 0;
        this.animTimer = 0;
      }

      // 4-frame organic breathing idle
      this.animTimer += dt;
      if (this.animTimer >= 0.34) {
        this.animTimer -= 0.34;
        this.animFrame = (this.animFrame + 1) % 4;
      }

      // Natural eye blink every ~3.2-4.8s
      if (this.blinkTimer > 0) {
        this.blinkTimer -= dt;
      } else {
        this.blinkCooldown -= dt;
        if (this.blinkCooldown <= 0) {
          this.blinkTimer = 0.13;
          this.blinkCooldown = 2.8 + Math.random() * 2.2;
        }
      }

      if (this.blinkTimer > 0 && (this.facing === 'SE' || this.facing === 'SW')) {
        this.sprite.texture = this.textures.idleBlink[this.facing];
      } else {
        this.sprite.texture = this.textures.idle[this.facing][this.animFrame];
      }
    }

    // Override locomotion/idle sprite with specialized Parry, Fish, Ride & Row animation poses
    const wasSprinting = this.state === 'run';
    if (this.parryWindowTimer > 0) {
      this.state = 'parry';
      const pf = this.parryWindowTimer > 0.16 ? 0 : 1;
      this.sprite.texture = this.textures.parry[this.facing][pf];
    } else if (this.fishing) {
      this.state = 'fish';
      const ff = Math.floor(performance.now() / 280) % 4;
      this.sprite.texture = this.textures.fish[this.facing][ff];
    } else if (this.mounted) {
      const speedMs = wasSprinting ? 120 : isMoving ? 165 : 380;
      this.state = 'ride';
      const rf = Math.floor(performance.now() / speedMs) % 4;
      this.sprite.texture = this.textures.ride[this.facing][rf];
    } else if (this.boating) {
      this.state = 'row';
      const speedMs = isMoving ? 170 : 420;
      const wf = Math.floor(performance.now() / speedMs) % 4;
      this.sprite.texture = this.textures.row[this.facing][wf];
    }

    if ((this.mounted || this.boating) && isMoving) {
      this.mountBobPhase += dt * (this.boating ? 6.5 : 11);
    } else if (this.mounted || this.boating) {
      this.mountBobPhase = this.boating ? this.mountBobPhase + dt * 2.4 : 0;
    }
    this.syncVisualPosition();
    this.updateVfx(dt);
  }

  private updateVfx(dt: number): void {
    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - dt);
      this.sprite.tint = this.damageFlashTimer > 0 ? 0xff8880 : 0xffffff;
    } else if (this.sprite.tint !== 0xffffff) {
      this.sprite.tint = 0xffffff;
    }

    // Update floating +HP / -HP world popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.age += dt;
      if (pop.age >= pop.life) {
        this.vfxLayer.removeChild(pop.text);
        pop.text.destroy();
        this.popups.splice(i, 1);
      } else {
        pop.text.y += pop.vy * dt;
        pop.vy *= Math.exp(-2.2 * dt);
        const fadeStart = pop.life * 0.55;
        pop.text.alpha = pop.age > fadeStart ? Math.max(0, 1 - (pop.age - fadeStart) / (pop.life - fadeStart)) : 1;
      }
    }

    // Update dash afterimages
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i];
      g.age += dt;
      if (g.age >= g.life) {
        this.vfxLayer.removeChild(g.sprite);
        g.sprite.destroy();
        this.ghosts.splice(i, 1);
      } else {
        g.sprite.alpha = (1 - g.age / g.life) * 0.45;
      }
    }

    // Update crisp 1x pixel dust, combat sparks, sword slash sweep & active Parry stance arc
    this.particleGraphics.clear();

    if (this.slashArcTimer > 0) {
      const f = FACING_TILE_VECTORS[this.facing];
      const c = tileToScreen(this.tx + f.dx * 0.55, this.ty + f.dy * 0.55, this.z);
      const alpha = Math.min(1, this.slashArcTimer / 0.14);
      this.particleGraphics
        .ellipse(Math.round(c.x), Math.round(c.y - 14), 16, 8)
        .stroke({ color: 0xf5f2e0, width: 2, alpha: alpha * 0.85 });
      this.particleGraphics
        .ellipse(Math.round(c.x), Math.round(c.y - 14), 13, 6)
        .stroke({ color: 0x92c8c8, width: 1, alpha: alpha * 0.7 });
    }

    if (this.parryWindowTimer > 0) {
      const f = FACING_TILE_VECTORS[this.facing];
      const c = tileToScreen(this.tx + f.dx * 0.42, this.ty + f.dy * 0.42, this.z);
      const alpha = Math.min(1, this.parryWindowTimer / 0.12);
      this.particleGraphics
        .ellipse(Math.round(c.x), Math.round(c.y - 17), 12, 14)
        .stroke({ color: 0xf6d878, width: 2, alpha: alpha * 0.9 });
      this.particleGraphics
        .ellipse(Math.round(c.x), Math.round(c.y - 17), 10, 12)
        .stroke({ color: 0xf5f2e0, width: 1, alpha: alpha * 0.75 });
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const alpha = Math.max(0, 1 - p.age / p.life);
      this.particleGraphics
        .rect(Math.round(p.x), Math.round(p.y), p.size, p.size)
        .fill({ color: p.color, alpha });
    }
  }

  /** Instant teleport helper for clean scene transitions (entering/exiting buildings) */
  teleportTo(tx: number, ty: number, facing?: FacingDir): void {
    this.tx = tx;
    this.ty = ty;
    this.z = 0;
    if (facing) this.facing = facing;
    this.state = 'idle';
    this.animFrame = 0;
    this.animTimer = 0;
    this.queuedAction = null;
    this.sprite.texture = this.textures.idle[this.facing][0];
    this.syncVisualPosition();
  }

  private syncVisualPosition(): void {
    const pos = tileToScreen(this.tx, this.ty, this.z);
    // Keep continuous logical coordinates; PixiJS snaps cleanly to exact physical display pixels
    // so the player glides in perfect lockstep with the smooth physical-pixel camera (zero vibration!).
    const mountOffsetY = this.mounted
      ? -11 - Math.abs(Math.sin(this.mountBobPhase)) * 1.4
      : this.boating
        ? -4 + Math.sin(this.mountBobPhase) * 1.1
        : 0;
    this.sprite.x = pos.x;
    this.sprite.y = pos.y + mountOffsetY;
    this.sprite.zIndex = isoDepth(this.tx, this.ty, this.z, this.mounted || this.boating ? 21 : 20);
    this.shadowSprite.visible = !this.boating;
    this.shadowSprite.x = pos.x;
    this.shadowSprite.y = pos.y;
  }
}
