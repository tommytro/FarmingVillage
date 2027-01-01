import { Container, Graphics, Sprite, Text } from 'pixi.js';
import {
  buildPlayerTextures,
  getWeaponAccentColors,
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
import { setSpriteShadowProfile } from './lightingSystem';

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

const TOOL_DURATIONS: Record<PlayerToolAnimKind, number[]> = {
  axe: [0.075, 0.055, 0.05, 0.075, 0.06, 0.055],
  pickaxe: [0.08, 0.06, 0.05, 0.085, 0.06, 0.05],
  hammer: [0.055, 0.045, 0.04, 0.065, 0.05, 0.045],
  hoe: [0.065, 0.05, 0.065, 0.075, 0.055, 0.045],
  watering_can: [0.05, 0.065, 0.095, 0.09, 0.055, 0.045],
  fishing_cast: [0.065, 0.05, 0.045, 0.06, 0.055, 0.05],
};

const COMBO_DURATIONS: readonly [number[], number[], number[]] = [
  [0.05, 0.042, 0.058, 0.05, 0.048, 0.042], // Forehand (~0.29s)
  [0.048, 0.042, 0.058, 0.05, 0.048, 0.044], // Backhand (~0.29s)
  [0.075, 0.052, 0.072, 0.055, 0.048, 0.043], // Heavy Overhead Cleave (~0.345s)
];

const DODGE_DURATIONS = [0.045, 0.085, 0.085, 0.065]; // 4 hand-drawn frames (~0.28s total)

const TOOL_IMPACT_FRAME: Record<PlayerToolAnimKind, number> = {
  axe: 3,
  pickaxe: 3,
  hammer: 3,
  hoe: 2,
  watering_can: 2,
  fishing_cast: -1, // Cast session already launched immediately on input
};

const SWORD_TIER_SET = new Set<string>([
  'rustic',
  'iron',
  'steel',
  'silver',
  'runic',
  'spiderfang',
  'cleaver',
  'briar',
  'battleaxe',
]);

const TOOL_KIND_SET = new Set<string>([
  'axe',
  'pickaxe',
  'hammer',
  'hoe',
  'watering_can',
  'fishing_cast',
]);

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
  private velTx = 0;
  private velTy = 0;
  private prevMoveScreenX = 0;
  private prevMoveScreenY = 0;
  private wasSprinting = false;
  private blinkCooldown = 2.8;
  private blinkTimer = 0;
  private dodgeCooldown = 0;
  private damageFlashTimer = 0;
  private parryWindowTimer = 0;
  private parryCooldown = 0;
  private parryFrameIdx = 0;
  private slashArcTimer = 0;
  private slashArcCombo: 0 | 1 | 2 = 0;
  private slashArcFacing: FacingDir = 'SE';
  private hitstopTimer = 0;
  private hitstopRattleX = 0;
  private comboStep: 0 | 1 | 2 = 0;
  private activeAttackCombo: 0 | 1 | 2 = 0;
  private comboResetTimer = 0;
  private queuedAction: 'attack' | 'tool' | 'dodge' | null = null;
  private queuedVisual: PlayerToolAnimKind | PlayerSwordVisualTier | undefined = undefined;
  private actionDir = { dx: 1, dy: 0 };
  private aimResolver: ((clientX: number, clientY: number) => { x: number; y: number }) | null = null;
  onToolImpact?: () => void;
  onAttackImpact?: () => void;

  private readonly walkSpeed = 3.2; // tiles/sec
  private readonly runSpeed = 5.0; // tiles/sec
  private readonly dodgeSpeed = 8.8; // tiles/sec

  constructor(atlas: RawImageAtlas) {
    this.textures = buildPlayerTextures(atlas);
    this.sprite = new Sprite(this.textures.idle.SE[0]);
    this.sprite.anchor.set(PLAYER_ANCHOR_X, PLAYER_ANCHOR_Y);

    // Legacy shadowSprite kept hidden for scene-graph compatibility; shadows are rendered live on GPU!
    this.shadowSprite = new Sprite();
    this.shadowSprite.visible = false;
    setSpriteShadowProfile(this.sprite, {
      kind: 'standard',
      contactRx: 11,
      contactRy: 5,
    });

    this.vfxLayer.addChild(this.particleGraphics);
    this.syncVisualPosition();
  }

  updateShadowLight(_state: ShadowLightState): void {
    this.shadowSprite.visible = false;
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

  /** Registers a screen-to-world mouse coordinate resolver for crisp cursor aiming */
  setAimResolver(resolver: (clientX: number, clientY: number) => { x: number; y: number }): void {
    this.aimResolver = resolver;
  }

  /** Triggers a brief tactile impact freeze-frame (hitstop) */
  triggerHitstop(durationSec: number): void {
    const capped = Math.min(0.08, Math.max(0, durationSec));
    if (capped > this.hitstopTimer) this.hitstopTimer = capped;
  }

  isInHitstop(): boolean {
    return this.hitstopTimer > 0;
  }

  get currentComboStep(): 0 | 1 | 2 {
    return this.activeAttackCombo;
  }

  getActionDir(): { dx: number; dy: number } {
    return this.actionDir;
  }

  private resolveAim(
    input: InputManager | undefined,
    preferWasd: boolean,
  ): { dx: number; dy: number; facing: FacingDir } {
    const axis = input ? input.getScreenMoveAxis() : { x: 0, y: 0 };
    if (preferWasd && (axis.x !== 0 || axis.y !== 0)) {
      const facing = this.facingFromVector(axis.x, axis.y);
      let dtx = axis.x * 0.5 + axis.y;
      let dty = axis.y - axis.x * 0.5;
      const len = Math.hypot(dtx, dty) || 1;
      return { dx: dtx / len, dy: dty / len, facing };
    }

    if (input?.hasMouse && this.aimResolver) {
      const worldTarget = this.aimResolver(input.mouseClientX, input.mouseClientY);
      const pos = this.screenPos;
      const sx = worldTarget.x - pos.x;
      const sy = worldTarget.y - (pos.y - 16);
      if (Math.hypot(sx, sy) >= 6) {
        const facing = this.facingFromVector(sx, sy);
        let dtx = sx * 0.5 + sy;
        let dty = sy - sx * 0.5;
        const len = Math.hypot(dtx, dty) || 1;
        return { dx: dtx / len, dy: dty / len, facing };
      }
    }

    if (axis.x !== 0 || axis.y !== 0) {
      const facing = this.facingFromVector(axis.x, axis.y);
      let dtx = axis.x * 0.5 + axis.y;
      let dty = axis.y - axis.x * 0.5;
      const len = Math.hypot(dtx, dty) || 1;
      return { dx: dtx / len, dy: dty / len, facing };
    }

    const f = FACING_TILE_VECTORS[this.facing];
    return { dx: f.dx, dy: f.dy, facing: this.facing };
  }

  private facingFromVector(sx: number, sy: number): FacingDir {
    if (sy < -0.1) {
      return sx < 0 ? 'NW' : 'NE';
    }
    if (sy > 0.1) {
      return sx < 0 ? 'SW' : 'SE';
    }
    return sx < 0 ? (this.facing === 'NE' || this.facing === 'NW' ? 'NW' : 'SW') : this.facing === 'NE' || this.facing === 'NW' ? 'NE' : 'SE';
  }

  triggerAction(
    action: 'attack' | 'tool' | 'dodge',
    input: InputManager,
    visualOverride?: PlayerToolAnimKind | PlayerSwordVisualTier,
  ): void {
    if (action === 'dodge' && this.dodgeCooldown > 0) return;

    if (action === 'tool' && visualOverride && TOOL_KIND_SET.has(visualOverride)) {
      this.activeToolKind = visualOverride as PlayerToolAnimKind;
    } else if (action === 'attack' && visualOverride && SWORD_TIER_SET.has(visualOverride)) {
      this.activeSwordTier = visualOverride as PlayerSwordVisualTier;
    }

    // Buffer action cleanly if we're in the middle of an active swing/dash
    if (this.state === 'attack' || this.state === 'tool' || this.state === 'dodge') {
      this.queuedAction = action;
      this.queuedVisual = visualOverride;
      return;
    }

    this.startAction(action, input, visualOverride);
  }

  private startAction(
    action: 'attack' | 'tool' | 'dodge',
    input: InputManager,
    visualOverride?: PlayerToolAnimKind | PlayerSwordVisualTier,
  ): void {
    if (action === 'tool' && visualOverride && TOOL_KIND_SET.has(visualOverride)) {
      this.activeToolKind = visualOverride as PlayerToolAnimKind;
    } else if (action === 'attack' && visualOverride && SWORD_TIER_SET.has(visualOverride)) {
      this.activeSwordTier = visualOverride as PlayerSwordVisualTier;
    }

    // Dodge prioritizes WASD steering; attack & tool aim smoothly toward the mouse cursor!
    const aim = this.resolveAim(input, action === 'dodge');
    this.facing = aim.facing;
    this.actionDir = { dx: aim.dx, dy: aim.dy };

    this.state = action;
    this.animFrame = 0;
    this.animTimer = 0;
    this.velTx *= 0.25;
    this.velTy *= 0.25;

    if (action === 'attack') {
      this.activeAttackCombo = this.comboStep;
      this.comboStep = ((this.comboStep + 1) % 3) as 0 | 1 | 2;
      this.comboResetTimer = 0.58;
    } else if (action === 'dodge') {
      this.dodgeCooldown = 0.42;
      this.spawnDustBurst(7, 1.35);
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

  /** Initiates a crisp 0.30s melee Parry stance (`RMB` / `Q` with Sword equipped), aiming toward cursor */
  triggerParry(input?: InputManager, swordTier?: PlayerSwordVisualTier): boolean {
    if (this.parryCooldown > 0 || this.state === 'dodge') return false;
    if (swordTier) this.activeSwordTier = swordTier;
    const aim = this.resolveAim(input, false);
    this.facing = aim.facing;
    this.actionDir = { dx: aim.dx, dy: aim.dy };
    this.parryWindowTimer = 0.3;
    this.parryCooldown = 0.55;
    this.parryFrameIdx = 0;
    // Brief subtle glint burst signaling active parry timing
    const p = tileToScreen(this.tx + this.actionDir.dx * 0.45, this.ty + this.actionDir.dy * 0.45, this.z);
    for (let i = 0; i < 8; i++) {
      this.particles.push({
        x: p.x + (Math.random() - 0.5) * 10,
        y: p.y - 17 + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 38,
        vy: -(10 + Math.random() * 18),
        gravity: 34,
        age: 0,
        life: 0.22,
        size: i % 3 === 0 ? 2 : 1,
        color: i % 2 === 0 ? PALETTE.ivory : PALETTE.amberBase,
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

  /** Spawns directional hit sparks right at a struck enemy position */
  spawnHitSparks(worldX: number, worldY: number, crit = false): void {
    const accent = getWeaponAccentColors(this.activeSwordTier);
    const count = crit ? 14 : 8;
    const baseAng = Math.atan2(this.actionDir.dy - this.actionDir.dx * 0.5, this.actionDir.dx + this.actionDir.dy);
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 1.4;
      const spd = (crit ? 68 : 46) + Math.random() * 42;
      this.particles.push({
        x: worldX + (Math.random() - 0.5) * 8,
        y: worldY + (Math.random() - 0.5) * 8,
        vx: Math.cos(baseAng + spread) * spd,
        vy: Math.sin(baseAng + spread) * spd * 0.7 - 10,
        gravity: 95,
        age: 0,
        life: (crit ? 0.34 : 0.24) + Math.random() * 0.14,
        size: crit && i % 3 === 0 ? 2 : i % 2 === 0 ? 2 : 1,
        color: i % 3 === 0 ? PALETTE.ivory : i % 3 === 1 ? (crit ? PALETTE.amberBase : accent.mid) : accent.trail,
      });
    }
  }

  private spawnStrikeSparks(kind: 'slash' | 'tool'): void {
    const impact = tileToScreen(
      this.tx + this.actionDir.dx * 0.65,
      this.ty + this.actionDir.dy * 0.65,
      this.z,
    );
    const accent = getWeaponAccentColors(this.activeSwordTier);
    const count = kind === 'slash' ? (this.activeAttackCombo === 2 ? 11 : 7) : 8;
    for (let i = 0; i < count; i++) {
      const col =
        kind === 'slash'
          ? i % 3 === 0
            ? PALETTE.ivory
            : i % 3 === 1
              ? accent.mid
              : accent.trail
          : i % 3 === 0
            ? PALETTE.woodLight
            : i % 3 === 1
              ? PALETTE.dirtLight
              : PALETTE.amberBase;
      this.particles.push({
        x: impact.x + (Math.random() - 0.5) * 12,
        y: impact.y - (kind === 'slash' ? 14 : 4) + (Math.random() - 0.5) * 8,
        vx: (Math.random() - 0.5) * 58,
        vy: -(16 + Math.random() * 32),
        gravity: 98,
        age: 0,
        life: 0.24 + Math.random() * 0.18,
        size: Math.random() > 0.5 ? 2 : 1,
        color: col,
      });
    }
  }

  private spawnDashGhost(): void {
    const ghost = new Sprite(this.sprite.texture);
    ghost.anchor.set(PLAYER_ANCHOR_X, PLAYER_ANCHOR_Y);
    ghost.x = this.sprite.x;
    ghost.y = this.sprite.y;
    ghost.tint = 0x92c8c8;
    ghost.alpha = 0.44;
    this.vfxLayer.addChild(ghost);
    this.ghosts.push({ sprite: ghost, age: 0, life: 0.22 });
  }

  update(dt: number, input: InputManager, world: WalkableWorld, speedMult = 1.0): void {
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.parryWindowTimer > 0) this.parryWindowTimer = Math.max(0, this.parryWindowTimer - dt);
    if (this.parryCooldown > 0) this.parryCooldown = Math.max(0, this.parryCooldown - dt);
    if (this.slashArcTimer > 0) this.slashArcTimer = Math.max(0, this.slashArcTimer - dt);
    if (this.comboResetTimer > 0 && this.state !== 'attack') {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer <= 0) this.comboStep = 0;
    }

    // Impact hitstop freeze-frame with crisp 1px horizontal rattle on heavier strikes!
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.hitstopRattleX =
        this.hitstopTimer > 0.008 ? (Math.sin(performance.now() * 0.22) >= 0 ? 1 : -1) : 0;
      this.syncVisualPosition();
      this.updateVfx(dt * 0.35);
      return;
    }
    this.hitstopRattleX = 0;

    // 1. Handle active one-shot animations (3-hit Attack Combo / Per-Tool / 6-frame Dodge)
    if (this.state === 'attack' || this.state === 'tool' || this.state === 'dodge') {
      const durations =
        this.state === 'attack'
          ? COMBO_DURATIONS[this.activeAttackCombo]
          : this.state === 'tool'
            ? TOOL_DURATIONS[this.activeToolKind]
            : DODGE_DURATIONS;
      this.animTimer += dt;

      // Apply forward dash velocity on Dodge; subtle collision-safe micro-step-in on Melee Combos!
      if (this.state === 'dodge') {
        const dashFactors = [0.55, 1.25, 1.15, 0.35];
        const dashFactor = dashFactors[Math.min(this.animFrame, dashFactors.length - 1)];
        this.moveWithSlide(
          this.actionDir.dx * this.dodgeSpeed * dashFactor * dt,
          this.actionDir.dy * this.dodgeSpeed * dashFactor * dt,
          world,
        );
      } else if (
        this.state === 'attack' &&
        !this.mounted &&
        !this.boating &&
        (this.animFrame === 1 || this.animFrame === 2)
      ) {
        const stepSpeed = this.activeAttackCombo === 2 ? 1.8 : 1.15;
        this.moveWithSlide(
          this.actionDir.dx * stepSpeed * dt,
          this.actionDir.dy * stepSpeed * dt,
          world,
        );
      }

      if (this.animTimer >= durations[this.animFrame]) {
        this.animTimer -= durations[this.animFrame];
        this.animFrame++;

        if (this.state === 'attack' && this.animFrame === 2) {
          this.slashArcTimer = this.activeAttackCombo === 2 ? 0.19 : 0.15;
          this.slashArcCombo = this.activeAttackCombo;
          this.slashArcFacing = this.facing;
          this.spawnStrikeSparks('slash');
          this.onAttackImpact?.();
        } else if (
          this.state === 'tool' &&
          this.animFrame === TOOL_IMPACT_FRAME[this.activeToolKind]
        ) {
          if (this.activeToolKind !== 'watering_can') {
            this.spawnStrikeSparks('tool');
          }
          this.onToolImpact?.();
        } else if (this.state === 'dodge' && (this.animFrame === 1 || this.animFrame === 2)) {
          this.spawnDashGhost();
          this.spawnDustBurst(2, 0.85);
        }

        if (this.animFrame >= durations.length) {
          const nextQueued = this.queuedAction;
          const nextVisual = this.queuedVisual;
          this.queuedAction = null;
          this.queuedVisual = undefined;
          this.state = 'idle';
          this.animFrame = 0;
          this.animTimer = 0;
          if (nextQueued) {
            this.startAction(nextQueued, input, nextVisual);
          }
        }
      }

      if (this.state === 'attack' || this.state === 'tool' || this.state === 'dodge') {
        const frames =
          this.state === 'tool'
            ? this.textures.getToolFrames(this.activeToolKind, this.facing)
            : this.state === 'attack'
              ? this.textures.getAttackFrames(this.activeSwordTier, this.activeAttackCombo, this.facing)
              : this.textures.dodge[this.facing];
        this.sprite.texture = frames[Math.min(this.animFrame, frames.length - 1)];
        this.syncVisualPosition();
        this.updateVfx(dt);
        return;
      }
    }

    // 2. Locomotion states with snappy acceleration/deceleration (~80-90ms ramp, never slippery!)
    const axis = input.getScreenMoveAxis();
    const hasInput = axis.x !== 0 || axis.y !== 0;
    const sprinting = hasInput && input.isSprinting();
    const maxSpeed = (sprinting ? this.runSpeed : this.walkSpeed) * Math.max(0.5, speedMult);

    let targetVx = 0;
    let targetVy = 0;
    if (hasInput) {
      let dtx = axis.x * 0.5 + axis.y;
      let dty = axis.y - axis.x * 0.5;
      const len = Math.hypot(dtx, dty) || 1;
      targetVx = (dtx / len) * maxSpeed;
      targetVy = (dty / len) * maxSpeed;

      // Crisp turn-dust puff on sharp direction reversal while sprinting
      const dot = axis.x * this.prevMoveScreenX + axis.y * this.prevMoveScreenY;
      if (!this.boating && this.wasSprinting && dot < -0.4) {
        this.spawnDustBurst(4, 1.0);
      }
      this.prevMoveScreenX = axis.x;
      this.prevMoveScreenY = axis.y;
      this.updateFacingFromAxis(axis.x, axis.y);
    } else if (!this.boating && this.wasSprinting && Math.hypot(this.velTx, this.velTy) > 2.8) {
      // Subtle sprint-stop skid dust puff
      this.spawnDustBurst(3, 0.85);
    }
    this.wasSprinting = sprinting;

    const rate = hasInput ? 22 : 24;
    const blend = 1 - Math.exp(-rate * dt);
    this.velTx += (targetVx - this.velTx) * blend;
    this.velTy += (targetVy - this.velTy) * blend;
    const curSpeed = Math.hypot(this.velTx, this.velTy);
    if (!hasInput && curSpeed < 0.08) {
      this.velTx = 0;
      this.velTy = 0;
    }

    const isMoving = curSpeed > 0.08 || hasInput;
    if (curSpeed > 0.04) {
      this.moveWithSlide(this.velTx * dt, this.velTy * dt, world);
    }

    if (isMoving) {
      const targetState: PlayerAnimState = sprinting || curSpeed > this.walkSpeed * 1.15 * Math.max(0.5, speedMult) ? 'run' : 'walk';
      const frames = targetState === 'run' ? this.textures.run[this.facing] : this.textures.walk[this.facing];
      const wasLocomotion = this.state === 'walk' || this.state === 'run';
      if (this.state !== targetState) {
        if (wasLocomotion) {
          const prevLen = this.state === 'run' ? this.textures.run[this.facing].length : this.textures.walk[this.facing].length;
          this.animFrame = Math.floor((this.animFrame / Math.max(1, prevLen)) * frames.length) % frames.length;
        } else {
          this.animFrame = 0;
          this.animTimer = 0;
        }
        this.state = targetState;
      }

      const speedRatio = Math.max(0.55, Math.min(1.3, curSpeed / Math.max(0.5, maxSpeed)));
      const frameDur = (targetState === 'run' ? 0.072 : 0.095) / speedRatio;
      this.animTimer += dt;
      while (this.animTimer >= frameDur) {
        this.animTimer -= frameDur;
        this.animFrame = (this.animFrame + 1) % frames.length;
        const isContact = targetState === 'run' ? this.animFrame === 0 || this.animFrame === 3 : this.animFrame === 0 || this.animFrame === 4;
        if (!this.boating && isContact && (targetState === 'run' || Math.random() < 0.42)) {
          this.spawnDustBurst(targetState === 'run' ? 2 : 1, targetState === 'run' ? 0.9 : 0.5);
        }
      }

      this.sprite.texture = frames[this.animFrame % frames.length];
    } else {
      if (this.state !== 'idle') {
        this.state = 'idle';
        this.animFrame = 0;
        this.animTimer = 0;
      }

      // 8-frame sinusoidal organic breathing idle
      this.animTimer += dt;
      if (this.animTimer >= 0.17) {
        this.animTimer -= 0.17;
        this.animFrame = (this.animFrame + 1) % 8;
      }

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
    const movingFast = this.state === 'run';
    if (this.parryWindowTimer > 0) {
      this.state = 'parry';
      this.parryFrameIdx =
        this.parryWindowTimer > 0.24 ? 0 : this.parryWindowTimer > 0.15 ? 1 : this.parryWindowTimer > 0.06 ? 2 : 3;
      const pFrames = this.textures.getParryFrames(this.activeSwordTier, this.facing);
      this.sprite.texture = pFrames[this.parryFrameIdx];
    } else if (this.fishing) {
      this.state = 'fish';
      const ff = Math.floor(performance.now() / 220) % 6;
      this.sprite.texture = this.textures.fish[this.facing][ff];
    } else if (this.mounted) {
      const speedMs = movingFast ? 95 : isMoving ? 130 : 280;
      this.state = 'ride';
      const rf = Math.floor(performance.now() / speedMs) % 6;
      this.sprite.texture = this.textures.ride[this.facing][rf];
    } else if (this.boating) {
      this.state = 'row';
      const speedMs = isMoving ? 135 : 320;
      const wf = Math.floor(performance.now() / speedMs) % 6;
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

    // Update crisp 1x pixel dust, combat sparks, tapered crescent slash ribbon & angled parry glint!
    this.particleGraphics.clear();

    if (this.slashArcTimer > 0) {
      const accent = getWeaponAccentColors(this.activeSwordTier);
      const life = this.slashArcCombo === 2 ? 0.19 : 0.15;
      const progress = 1 - this.slashArcTimer / life;
      const fade = Math.max(0, 1 - progress * progress);
      const mirrorSign = this.slashArcFacing === 'SW' || this.slashArcFacing === 'NW' ? -1 : 1;
      const pos = this.screenPos;
      const cx = pos.x + mirrorSign * 14;
      const cy = pos.y - (this.slashArcCombo === 2 ? 20 : 17);
      const rx = this.slashArcCombo === 2 ? 28 : 23;
      const ry = this.slashArcCombo === 2 ? 19 : 12;

      const s0 = this.slashArcCombo === 1 ? 62 : this.slashArcCombo === 2 ? -105 : -76;
      const s1 = this.slashArcCombo === 1 ? -68 : this.slashArcCombo === 2 ? 62 : 58;
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const deg = s0 + (s1 - s0) * t;
        const rad = (deg * Math.PI) / 180;
        const px = Math.round(cx + Math.cos(rad) * rx * mirrorSign);
        const py = Math.round(cy + Math.sin(rad) * ry);
        const sz = t > 0.45 && t < 0.92 ? 2 : 1;
        this.particleGraphics
          .rect(px, py, sz, sz)
          .fill({ color: t > 0.55 ? accent.edge : accent.mid, alpha: fade * (0.35 + t * 0.6) });
        if (t > 0.25 && t < 0.95) {
          const tx = Math.round(cx + Math.cos(rad) * (rx - 3) * mirrorSign);
          const ty = Math.round(cy + Math.sin(rad) * (ry - 2));
          this.particleGraphics
            .rect(tx, ty, 1, 1)
            .fill({ color: accent.trail, alpha: fade * t * 0.65 });
        }
      }
    }

    if (this.parryWindowTimer > 0) {
      const f = FACING_TILE_VECTORS[this.facing];
      const c = tileToScreen(this.tx + f.dx * 0.36, this.ty + f.dy * 0.36, this.z);
      const alpha = Math.min(1, this.parryWindowTimer / 0.14);
      const gx = Math.round(c.x);
      const gy = Math.round(c.y - 22);
      // Crisp 1x angled pixel parry glint cross (no crude ellipse!)
      this.particleGraphics
        .rect(gx - 6, gy, 13, 1)
        .fill({ color: PALETTE.amberBase, alpha: alpha * 0.85 });
      this.particleGraphics
        .rect(gx, gy - 8, 1, 17)
        .fill({ color: PALETTE.ivory, alpha: alpha * 0.95 });
      this.particleGraphics
        .rect(gx - 2, gy - 2, 5, 5)
        .fill({ color: PALETTE.ivory, alpha: alpha * 0.55 });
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
    this.velTx = 0;
    this.velTy = 0;
    this.wasSprinting = false;
    this.hitstopTimer = 0;
    this.hitstopRattleX = 0;
    if (facing) this.facing = facing;
    this.state = 'idle';
    this.animFrame = 0;
    this.animTimer = 0;
    this.comboStep = 0;
    this.comboResetTimer = 0;
    this.queuedAction = null;
    this.queuedVisual = undefined;
    this.sprite.texture = this.textures.idle[this.facing][0];
    this.syncVisualPosition();
  }

  private syncVisualPosition(): void {
    const pos = tileToScreen(this.tx, this.ty, this.z);
    const mountOffsetY = this.mounted
      ? -11 - Math.abs(Math.sin(this.mountBobPhase)) * 1.4
      : this.boating
        ? -4 + Math.sin(this.mountBobPhase) * 1.1
        : 0;
    this.sprite.x = pos.x + this.hitstopRattleX;
    this.sprite.y = pos.y + mountOffsetY;
    this.sprite.zIndex = isoDepth(this.tx, this.ty, this.z, this.mounted || this.boating ? 21 : 20);
    setSpriteShadowProfile(this.sprite, {
      kind: this.boating ? 'none' : 'standard',
      contactRx: this.mounted || this.boating ? 0 : 11,
      contactRy: 5,
      liftY: this.mounted ? 11 : 0,
    });
    this.shadowSprite.visible = false;
  }
}
