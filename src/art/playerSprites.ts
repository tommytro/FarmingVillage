import { Texture } from 'pixi.js';
import { PALETTE } from '../engine/palette.ts';
import {
  extractHeroLayers,
  PLAYER_ANCHOR_X,
  PLAYER_ANCHOR_Y,
  PLAYER_CELL_SIZE,
  renderHeroRigFrame,
  type ArmPose,
  type HeroLayers,
  type LegPose,
  type RigPose,
} from './playerRig.ts';
import {
  getSwordVisualTierForItem,
  getWeaponAccentColors,
  type PlayerSwordVisualTier,
  type PlayerToolAnimKind,
} from './playerWeapons.ts';
import { RgbaGrid } from './rgbaGrid.ts';
import type { RawImageAtlas } from './spriteLoader.ts';

export {
  getSwordVisualTierForItem,
  getWeaponAccentColors,
  PLAYER_ANCHOR_X,
  PLAYER_ANCHOR_Y,
  PLAYER_CELL_SIZE,
  type PlayerSwordVisualTier,
  type PlayerToolAnimKind,
};

export type FacingDir = 'SE' | 'SW' | 'NE' | 'NW';
export type PlayerAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'attack'
  | 'tool'
  | 'dodge'
  | 'parry'
  | 'fish'
  | 'ride'
  | 'row';

export interface PlayerTextureSet {
  idle: Record<FacingDir, Texture[]>;
  idleBlink: Record<FacingDir, Texture>;
  walk: Record<FacingDir, Texture[]>;
  run: Record<FacingDir, Texture[]>;
  attack: Record<FacingDir, Texture[]>;
  dodge: Record<FacingDir, Texture[]>;
  parry: Record<FacingDir, Texture[]>;
  fish: Record<FacingDir, Texture[]>;
  ride: Record<FacingDir, Texture[]>;
  row: Record<FacingDir, Texture[]>;
  getAttackFrames: (tier: PlayerSwordVisualTier, comboStep: 0 | 1 | 2, facing: FacingDir) => Texture[];
  getToolFrames: (kind: PlayerToolAnimKind, facing: FacingDir) => Texture[];
  getParryFrames: (tier: PlayerSwordVisualTier, facing: FacingDir) => Texture[];
}

const REST_LEGS: LegPose = { forward: 0, lift: 0, pitch: 0, restBlend: true };
const REST_NEAR_ARM: ArmPose = { elbowDx: -2, elbowDy: 6, handDx: -2.5, handDy: 12, restBlend: true };
const REST_FAR_ARM: ArmPose = { elbowDx: 1.5, elbowDy: 6, handDx: 2, handDy: 11.5, restBlend: true, behindTorso: true };

function rp(overrides: Partial<RigPose>): RigPose {
  return {
    bobY: 0,
    shiftX: 0,
    leanX: 0,
    torsoSquash: 0,
    twistX: 0,
    headLagY: 0,
    hairBounceY: 0,
    packX: 0,
    packY: 0,
    leftLeg: REST_LEGS,
    rightLeg: REST_LEGS,
    nearArm: REST_NEAR_ARM,
    farArm: REST_FAR_ARM,
    ...overrides,
  };
}

function leg(forward: number, lift = 0, pitch = 0, spread = 0): LegPose {
  return { forward, lift, pitch, spread };
}

function arm(
  elbowDx: number,
  elbowDy: number,
  handDx: number,
  handDy: number,
  behindTorso = false,
): ArmPose {
  return { elbowDx, elbowDy, handDx, handDy, behindTorso };
}

/**
 * Hand-crafted pose tables for stationary/action states (`idle`, `attackCombos`, `toolByKind`, `parry`, `fish`, `ride`, `row`).
 * Movement states (`walk`, `run`, `dodge`) use genuine hand-drawn, palette-locked PNG sprite strips!
 */
export const HERO_RIG_POSES = {
  // 8-frame organic sinusoidal idle breathing (keeps exact pixel-identical resting hero legs!)
  idle: [
    rp({ bobY: 0, torsoSquash: 0, headLagY: 0, packY: 0 }),
    rp({ bobY: 0, torsoSquash: 0.4, headLagY: 0, packY: 0 }),
    rp({ bobY: 0.6, torsoSquash: 0.8, headLagY: -0.2, packY: 0.3 }),
    rp({ bobY: 1.0, torsoSquash: 1.0, headLagY: 0.2, packY: 0.6 }),
    rp({ bobY: 1.0, torsoSquash: 0.9, headLagY: 0.4, packY: 0.8 }),
    rp({ bobY: 0.6, torsoSquash: 0.5, headLagY: 0.2, packY: 0.5 }),
    rp({ bobY: 0.1, torsoSquash: 0.2, headLagY: 0, packY: 0.2 }),
    rp({ bobY: 0, torsoSquash: 0, headLagY: 0, packY: 0 }),
  ],
  idleBlink: rp({ blink: true }),

  // 3-Hit Alternating Melee Combo (6 frames each — pure feel/animation, identical DPS!)
  attackCombos: [
    // Combo 0: Forehand Diagonal Slash
    [
      rp({
        shiftX: -1.5, bobY: 0.4, leanX: -1.4, twistX: -1.5, packX: -0.6, hideHipSword: true,
        leftLeg: leg(-2.8, 0, -0.1, 0.8), rightLeg: leg(2.4, 0, 0.1, -0.8),
        nearArm: arm(-4.8, -1.6, -8.5, -5.2), farArm: arm(2.4, 4.8, 5.0, 8.2, true),
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: -148, weaponBehind: true,
      }),
      rp({
        shiftX: 0.5, bobY: 0.6, leanX: 0.8, twistX: 0.2, hideHipSword: true,
        leftLeg: leg(-3.4, 0, -0.15, 0.8), rightLeg: leg(3.6, 0, 0.1, -0.8),
        nearArm: arm(2.6, -2.8, 7.0, -4.2), farArm: arm(-1.2, 5.2, -2.4, 9.2, true),
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: -56, weaponBright: true,
        smear: { kind: 'sword', startDeg: -128, endDeg: -38, rx: 22, ry: 14, cxOff: 12, cyOff: -2, intensity: 0.72 },
      }),
      rp({
        shiftX: 2.2, bobY: 1.4, torsoSquash: 0.8, leanX: 2.2, twistX: 1.6, packX: -0.8, hideHipSword: true,
        leftLeg: leg(-4.2, 0, -0.22, 1.0), rightLeg: leg(4.8, 0, 0.08, -1.0),
        nearArm: arm(6.2, 1.8, 12.6, 4.0), farArm: arm(-2.6, 4.8, -5.2, 8.4, true),
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: 18, weaponBright: true,
        smear: { kind: 'sword', startDeg: -72, endDeg: 54, rx: 25, ry: 15, cxOff: 14, cyOff: 2, intensity: 1.0 },
      }),
      rp({
        shiftX: 2.0, bobY: 1.5, torsoSquash: 0.9, leanX: 1.8, twistX: 1.4, hideHipSword: true,
        leftLeg: leg(-3.6, 0, -0.18, 0.8), rightLeg: leg(4.2, 0, 0.05, -0.8),
        nearArm: arm(5.8, 4.2, 11.4, 8.4), farArm: arm(-2.0, 5.2, -4.2, 9.0, true),
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: 46,
        smear: { kind: 'sword', startDeg: -10, endDeg: 66, rx: 22, ry: 13, cxOff: 12, cyOff: 5, intensity: 0.45 },
      }),
      rp({
        shiftX: 1.0, bobY: 0.8, leanX: 0.8, twistX: 0.6, hideHipSword: true,
        leftLeg: leg(-2.2, 0, -0.05, 0.4), rightLeg: leg(2.6, 0, 0, -0.4),
        nearArm: arm(4.0, 5.0, 8.8, 9.6), farArm: arm(-1.0, 5.6, -2.0, 10.2, true),
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: 38,
      }),
      rp({
        shiftX: 0.2, bobY: 0.2, leanX: 0.2, hideHipSword: true,
        leftLeg: REST_LEGS, rightLeg: REST_LEGS,
        nearArm: arm(1.8, 5.8, 4.6, 10.8), farArm: REST_FAR_ARM,
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: 22,
      }),
    ],

    // Combo 1: Backhand Reverse Sweep
    [
      rp({
        shiftX: -1.0, bobY: 1.2, torsoSquash: 0.7, leanX: -1.0, twistX: 1.4, hideHipSword: true,
        leftLeg: leg(-2.8, 0, -0.1, 0.8), rightLeg: leg(3.0, 0, 0.08, -0.8),
        nearArm: arm(4.2, 6.2, 8.4, 10.6), farArm: arm(-1.8, 4.6, -4.0, 8.4, true),
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: 138,
      }),
      rp({
        shiftX: 0.8, bobY: 0.8, leanX: 1.0, twistX: 0.4, hideHipSword: true,
        leftLeg: leg(-3.4, 0, -0.15, 0.8), rightLeg: leg(3.8, 0, 0.1, -0.8),
        nearArm: arm(5.6, 3.8, 11.8, 6.2), farArm: arm(-2.2, 4.4, -4.8, 8.2, true),
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: 32, weaponBright: true,
        smear: { kind: 'sword', startDeg: 95, endDeg: 12, rx: 23, ry: 14, cxOff: 13, cyOff: 5, intensity: 0.78 },
      }),
      rp({
        shiftX: 2.2, bobY: 0.4, leanX: 2.0, twistX: -1.4, packX: -0.4, hideHipSword: true,
        leftLeg: leg(-4.2, 0, -0.2, 1.0), rightLeg: leg(4.8, 0, 0.08, -1.0),
        nearArm: arm(5.0, -2.2, 11.0, -5.8), farArm: arm(-2.8, 5.2, -5.8, 9.0, true),
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: -34, weaponBright: true,
        smear: { kind: 'sword', startDeg: 64, endDeg: -68, rx: 26, ry: 15, cxOff: 13, cyOff: -2, intensity: 1.0 },
      }),
      rp({
        shiftX: 1.6, bobY: 0.2, leanX: 1.2, twistX: -1.5, hideHipSword: true,
        leftLeg: leg(-3.2, 0, -0.12, 0.8), rightLeg: leg(3.6, 0, 0.05, -0.8),
        nearArm: arm(4.8, -3.8, 9.6, -7.8), farArm: arm(-2.2, 5.6, -4.2, 9.6, true),
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: -64,
        smear: { kind: 'sword', startDeg: -10, endDeg: -86, rx: 22, ry: 13, cxOff: 12, cyOff: -5, intensity: 0.45 },
      }),
      rp({
        shiftX: 0.8, bobY: 0.4, leanX: 0.6, twistX: -0.6, hideHipSword: true,
        leftLeg: leg(-1.8, 0, 0, 0.4), rightLeg: leg(2.2, 0, 0, -0.4),
        nearArm: arm(2.6, 2.2, 6.2, 4.8), farArm: REST_FAR_ARM,
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: -18,
      }),
      rp({
        shiftX: 0.2, bobY: 0.2, hideHipSword: true,
        leftLeg: REST_LEGS, rightLeg: REST_LEGS,
        nearArm: arm(1.6, 5.4, 4.4, 10.2), farArm: REST_FAR_ARM,
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: 18,
      }),
    ],

    // Combo 2: Two-Handed Heavy Overhead Cleave
    [
      rp({
        shiftX: -1.2, bobY: -1.6, leanX: -1.2, twistX: -0.8, hairBounceY: -0.8, packY: -0.6, hideHipSword: true,
        leftLeg: leg(-3.0, 0, -0.1, 0.8), rightLeg: leg(3.2, 0.6, 0.15, -0.8),
        nearArm: arm(0.8, -6.2, 0.2, -12.6), farArm: arm(-1.6, -5.8, -1.8, -11.4),
        weaponMode: 'sword', weaponHand: 'twohand', offHandGripDist: -2.2, weaponAngleDeg: -116, weaponBehind: true,
      }),
      rp({
        shiftX: 0.6, bobY: -0.6, leanX: 1.0, twistX: 0.4, hideHipSword: true,
        leftLeg: leg(-4.0, 0, -0.2, 1.0), rightLeg: leg(4.6, 0, 0.1, -1.0),
        nearArm: arm(4.6, -5.2, 8.8, -9.8), farArm: arm(1.0, -5.2, 6.0, -9.2),
        weaponMode: 'sword', weaponHand: 'twohand', offHandGripDist: -2.2, weaponAngleDeg: -48, weaponBright: true,
        smear: { kind: 'sword', startDeg: -120, endDeg: -22, rx: 28, ry: 22, cxOff: 8, cyOff: -4, intensity: 0.85 },
      }),
      rp({
        shiftX: 2.6, bobY: 2.2, torsoSquash: 1.3, leanX: 2.8, twistX: 1.6, headLagY: 0.8, packY: 1.4, hideHipSword: true,
        leftLeg: leg(-5.2, 0, -0.28, 1.2), rightLeg: leg(5.8, 0, 0.08, -1.2),
        nearArm: arm(6.8, 3.0, 12.8, 7.6), farArm: arm(3.4, 2.8, 9.6, 6.8),
        weaponMode: 'sword', weaponHand: 'twohand', offHandGripDist: -2.2, weaponAngleDeg: 32, weaponBright: true,
        smear: { kind: 'sword', startDeg: -98, endDeg: 58, rx: 30, ry: 23, cxOff: 12, cyOff: 2, intensity: 1.0 },
      }),
      rp({
        shiftX: 2.4, bobY: 2.4, torsoSquash: 1.3, leanX: 2.6, twistX: 1.4, hideHipSword: true,
        leftLeg: leg(-4.8, 0, -0.24, 1.2), rightLeg: leg(5.4, 0, 0.05, -1.2),
        nearArm: arm(6.4, 4.4, 12.0, 9.8), farArm: arm(3.2, 4.0, 9.0, 9.0),
        weaponMode: 'sword', weaponHand: 'twohand', offHandGripDist: -2.2, weaponAngleDeg: 44,
        smear: { kind: 'sword', startDeg: -32, endDeg: 66, rx: 26, ry: 18, cxOff: 12, cyOff: 4, intensity: 0.5 },
      }),
      rp({
        shiftX: 1.2, bobY: 1.0, torsoSquash: 0.6, leanX: 1.2, twistX: 0.6, hideHipSword: true,
        leftLeg: leg(-2.8, 0, -0.1, 0.6), rightLeg: leg(3.0, 0, 0, -0.6),
        nearArm: arm(4.2, 4.8, 8.6, 9.6), farArm: arm(1.6, 4.6, 5.4, 9.2),
        weaponMode: 'sword', weaponHand: 'twohand', offHandGripDist: -2.2, weaponAngleDeg: 28,
      }),
      rp({
        shiftX: 0.2, bobY: 0.2, hideHipSword: true,
        leftLeg: REST_LEGS, rightLeg: REST_LEGS,
        nearArm: arm(1.8, 5.6, 4.6, 10.6), farArm: REST_FAR_ARM,
        weaponMode: 'sword', weaponHand: 'near', weaponAngleDeg: 18,
      }),
    ],
  ] as readonly [RigPose[], RigPose[], RigPose[]],

  // 6 distinct 6-frame tool animations planted along the 2:1 isometric diagonal!
  toolByKind: {
    axe: [
      rp({ shiftX: -1.4, bobY: -1.0, leanX: -1.4, twistX: -1.2, hideHipSword: true, leftLeg: leg(-2.6, 0, -0.1, 0.6), rightLeg: leg(2.6, 0, 0.08, -0.6), nearArm: arm(-2.6, -5.4, -4.2, -11.4), farArm: arm(-3.8, -4.8, -4.6, -10.2), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.2, weaponAngleDeg: -118, weaponFrame: 0, weaponBehind: true }),
      rp({ shiftX: -0.6, bobY: -1.2, leanX: -0.8, twistX: -0.8, hideHipSword: true, leftLeg: leg(-3.0, 0, -0.12, 0.6), rightLeg: leg(3.0, 0, 0.1, -0.6), nearArm: arm(-0.4, -6.2, 2.2, -12.8), farArm: arm(-1.8, -5.4, 0.8, -11.4), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.2, weaponAngleDeg: -76, weaponFrame: 1, weaponBehind: true }),
      rp({ shiftX: 1.2, bobY: 0.4, leanX: 1.2, twistX: 0.6, hideHipSword: true, leftLeg: leg(-3.6, 0, -0.18, 0.8), rightLeg: leg(4.0, 0, 0.08, -0.8), nearArm: arm(5.4, -1.6, 10.2, -2.8), farArm: arm(2.2, -1.6, 7.6, -2.2), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.2, weaponAngleDeg: -18, weaponFrame: 2, smear: { kind: 'tool', startDeg: -102, endDeg: 18, rx: 24, ry: 18, cxOff: 10, cyOff: -2, intensity: 0.85 } }),
      rp({ shiftX: 2.2, bobY: 2.0, torsoSquash: 1.1, leanX: 2.4, twistX: 1.4, packY: 1.2, hideHipSword: true, leftLeg: leg(-4.2, 0, -0.22, 1.0), rightLeg: leg(4.8, 0, 0.06, -1.0), nearArm: arm(6.2, 3.0, 11.4, 7.0), farArm: arm(3.0, 2.8, 8.6, 6.4), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.2, weaponAngleDeg: 32, weaponFrame: 3, smear: { kind: 'tool', startDeg: -38, endDeg: 46, rx: 23, ry: 15, cxOff: 12, cyOff: 4, intensity: 0.48 } }),
      rp({ shiftX: 1.4, bobY: 1.4, torsoSquash: 0.7, leanX: 1.4, twistX: 0.8, hideHipSword: true, leftLeg: leg(-3.0, 0, -0.12, 0.6), rightLeg: leg(3.2, 0, 0, -0.6), nearArm: arm(4.8, 3.8, 9.4, 8.0), farArm: arm(2.0, 3.6, 6.8, 7.4), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.2, weaponAngleDeg: 28, weaponFrame: 4 }),
      rp({ shiftX: 0.4, bobY: 0.3, leanX: 0.3, hideHipSword: true, nearArm: arm(2.4, 5.2, 5.6, 9.8), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 18, weaponFrame: 5 }),
    ],
    pickaxe: [
      rp({ shiftX: -1.2, bobY: -1.4, leanX: -1.2, twistX: -0.6, hideHipSword: true, leftLeg: leg(-2.8, 0, -0.1, 0.6), rightLeg: leg(2.6, 0, 0.08, -0.6), nearArm: arm(-2.2, -6.0, -3.4, -12.6), farArm: arm(-3.2, -5.4, -4.0, -11.2), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.0, weaponAngleDeg: -108, weaponFrame: 0, weaponBehind: true }),
      rp({ shiftX: -0.6, bobY: -1.6, leanX: -0.8, hairBounceY: -0.6, hideHipSword: true, leftLeg: leg(-3.0, 0, -0.12, 0.6), rightLeg: leg(3.0, 0, 0.1, -0.6), nearArm: arm(-0.2, -6.6, 1.4, -13.6), farArm: arm(-1.6, -5.8, 0.2, -12.0), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.0, weaponAngleDeg: -80, weaponFrame: 1, weaponBehind: true }),
      rp({ shiftX: 1.4, bobY: 0.6, leanX: 1.6, twistX: 0.8, hideHipSword: true, leftLeg: leg(-3.8, 0, -0.18, 0.8), rightLeg: leg(4.0, 0, 0.08, -0.8), nearArm: arm(5.6, -1.4, 10.6, -1.8), farArm: arm(2.6, -1.2, 7.8, -1.4), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.0, weaponAngleDeg: -6, weaponFrame: 2, smear: { kind: 'tool', startDeg: -96, endDeg: 28, rx: 24, ry: 20, cxOff: 10, cyOff: -2, intensity: 0.88, color: PALETTE.amberBase } }),
      rp({ shiftX: 2.2, bobY: 2.2, torsoSquash: 1.2, leanX: 2.6, twistX: 1.2, packY: 1.3, hideHipSword: true, leftLeg: leg(-4.2, 0, -0.22, 1.0), rightLeg: leg(4.8, 0, 0.06, -1.0), nearArm: arm(6.2, 3.6, 11.4, 8.2), farArm: arm(3.2, 3.2, 8.6, 7.4), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.0, weaponAngleDeg: 38, weaponFrame: 3 }),
      rp({ shiftX: 1.4, bobY: 1.2, torsoSquash: 0.6, leanX: 1.2, hideHipSword: true, leftLeg: leg(-2.8, 0, -0.1, 0.6), rightLeg: leg(3.0, 0, 0, -0.6), nearArm: arm(5.0, 2.4, 9.6, 5.2), farArm: arm(2.2, 2.2, 7.0, 4.6), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.0, weaponAngleDeg: 18, weaponFrame: 4 }),
      rp({ shiftX: 0.4, bobY: 0.2, hideHipSword: true, nearArm: arm(2.2, 5.2, 5.4, 9.8), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 14, weaponFrame: 5 }),
    ],
    hammer: [
      rp({ shiftX: -0.6, bobY: -0.4, leanX: -0.6, twistX: -0.6, hideHipSword: true, nearArm: arm(1.4, -3.8, 1.8, -8.4), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: -88, weaponFrame: 0 }),
      rp({ shiftX: 0.2, bobY: -0.8, leanX: -0.2, hideHipSword: true, nearArm: arm(2.4, -4.4, 4.0, -9.2), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: -66, weaponFrame: 1 }),
      rp({ shiftX: 1.4, bobY: 0.8, torsoSquash: 0.6, leanX: 1.2, twistX: 0.6, hideHipSword: true, leftLeg: leg(-1.8, 0, -0.05, 0.4), rightLeg: leg(2.2, 0, 0, -0.4), nearArm: arm(5.0, 0.6, 9.6, 2.4), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 6, weaponFrame: 2, smear: { kind: 'tool', startDeg: -76, endDeg: 24, rx: 19, ry: 14, cxOff: 10, cyOff: 0, intensity: 0.65, color: PALETTE.amberBase } }),
      rp({ shiftX: 1.6, bobY: 1.4, torsoSquash: 0.8, leanX: 1.6, twistX: 0.8, hideHipSword: true, leftLeg: leg(-2.2, 0, -0.08, 0.4), rightLeg: leg(2.4, 0, 0, -0.4), nearArm: arm(5.4, 2.8, 10.2, 6.2), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 30, weaponFrame: 3 }),
      rp({ shiftX: 0.8, bobY: 0.4, leanX: 0.6, hideHipSword: true, nearArm: arm(4.2, 0.4, 8.2, 1.8), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: -4, weaponFrame: 4 }),
      rp({ shiftX: 0.2, bobY: 0.2, hideHipSword: true, nearArm: arm(2.4, 4.4, 5.8, 8.6), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 10, weaponFrame: 5 }),
    ],
    hoe: [
      rp({ shiftX: -0.8, bobY: -0.4, leanX: -0.6, twistX: -0.8, hideHipSword: true, leftLeg: leg(-2.4, 0, -0.08, 0.6), rightLeg: leg(2.6, 0, 0.06, -0.6), nearArm: arm(1.2, -4.4, 2.4, -9.2), farArm: arm(-0.8, -3.6, 0.8, -8.2), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.6, weaponAngleDeg: -68, weaponFrame: 0 }),
      rp({ shiftX: 0.6, bobY: 0.4, leanX: 1.2, hideHipSword: true, leftLeg: leg(-3.2, 0, -0.14, 0.8), rightLeg: leg(3.6, 0, 0.08, -0.8), nearArm: arm(5.2, -1.8, 10.2, -2.4), farArm: arm(2.2, -1.2, 7.6, -1.6), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.6, weaponAngleDeg: -8, weaponFrame: 1, smear: { kind: 'tool', startDeg: -66, endDeg: 28, rx: 22, ry: 15, cxOff: 12, cyOff: 2, intensity: 0.62, color: PALETTE.dirtLight } }),
      rp({ shiftX: 1.8, bobY: 1.8, torsoSquash: 1.0, leanX: 2.4, twistX: 0.8, hideHipSword: true, leftLeg: leg(-3.8, 0, -0.18, 0.8), rightLeg: leg(4.2, 0, 0.06, -0.8), nearArm: arm(6.2, 3.2, 11.4, 8.2), farArm: arm(3.2, 2.8, 8.8, 7.2), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.6, weaponAngleDeg: 38, weaponFrame: 2 }),
      rp({ shiftX: 1.0, bobY: 2.0, torsoSquash: 1.0, leanX: 1.8, hideHipSword: true, leftLeg: leg(-3.4, 0, -0.14, 0.8), rightLeg: leg(3.6, 0, 0, -0.8), nearArm: arm(4.6, 4.4, 8.4, 9.6), farArm: arm(2.0, 4.2, 5.8, 8.8), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.6, weaponAngleDeg: 46, weaponFrame: 3 }),
      rp({ shiftX: 0.6, bobY: 1.0, leanX: 0.8, hideHipSword: true, leftLeg: leg(-1.8, 0, -0.05, 0.4), rightLeg: leg(2.2, 0, 0, -0.4), nearArm: arm(3.2, 4.8, 6.8, 9.8), farArm: arm(1.2, 4.4, 4.2, 9.0), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 3.6, weaponAngleDeg: 30, weaponFrame: 4 }),
      rp({ shiftX: 0.2, bobY: 0.2, hideHipSword: true, nearArm: arm(2.0, 5.4, 4.8, 10.2), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 22, weaponFrame: 5 }),
    ],
    watering_can: [
      rp({ shiftX: 0.4, bobY: 0.2, leanX: 0.6, hideHipSword: true, leftLeg: leg(-1.6, 0, 0, 0.4), rightLeg: leg(1.8, 0, 0, -0.4), nearArm: arm(3.6, 3.2, 7.6, 5.8), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 0, weaponFrame: 0 }),
      rp({ shiftX: 1.2, bobY: 1.0, torsoSquash: 0.5, leanX: 1.6, hideHipSword: true, leftLeg: leg(-2.4, 0, -0.08, 0.4), rightLeg: leg(2.6, 0, 0.04, -0.4), nearArm: arm(5.0, 2.8, 10.0, 5.2), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 24, weaponFrame: 1 }),
      rp({ shiftX: 1.4, bobY: 1.4, torsoSquash: 0.7, leanX: 2.0, hideHipSword: true, leftLeg: leg(-2.6, 0, -0.1, 0.4), rightLeg: leg(2.8, 0, 0.04, -0.4), nearArm: arm(5.4, 3.4, 10.6, 6.2), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 34, weaponFrame: 2 }),
      rp({ shiftX: 1.4, bobY: 1.2, torsoSquash: 0.6, leanX: 1.8, hideHipSword: true, leftLeg: leg(-2.4, 0, -0.08, 0.4), rightLeg: leg(2.6, 0, 0.04, -0.4), nearArm: arm(5.2, 3.0, 10.2, 5.6), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 30, weaponFrame: 3 }),
      rp({ shiftX: 0.8, bobY: 0.6, leanX: 1.0, hideHipSword: true, leftLeg: leg(-1.2, 0, 0, 0.2), rightLeg: leg(1.6, 0, 0, -0.2), nearArm: arm(4.0, 3.6, 8.2, 6.8), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 14, weaponFrame: 4 }),
      rp({ shiftX: 0.2, bobY: 0.2, hideHipSword: true, nearArm: arm(2.2, 4.8, 5.4, 9.2), farArm: REST_FAR_ARM, weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: 4, weaponFrame: 5 }),
    ],
    fishing_cast: [
      rp({ shiftX: -1.2, bobY: -0.6, leanX: -1.4, twistX: -1.0, hideHipSword: true, leftLeg: leg(-2.0, 0, -0.06, 0.4), rightLeg: leg(2.0, 0, 0.06, -0.4), nearArm: arm(-2.4, -4.4, -5.2, -9.2), farArm: arm(1.6, 4.6, 4.0, 8.4, true), weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: -138, weaponFrame: 0 }),
      rp({ shiftX: -0.6, bobY: -0.8, leanX: -1.0, twistX: -0.6, hideHipSword: true, leftLeg: leg(-2.2, 0, -0.08, 0.4), rightLeg: leg(2.2, 0, 0.06, -0.4), nearArm: arm(-0.4, -5.4, -1.2, -10.8), farArm: arm(1.4, 4.8, 3.8, 8.6, true), weaponMode: 'tool', weaponHand: 'near', weaponAngleDeg: -116, weaponFrame: 1 }),
      rp({ shiftX: 1.4, bobY: 0.6, leanX: 1.6, twistX: 0.8, hideHipSword: true, leftLeg: leg(-3.0, 0, -0.14, 0.6), rightLeg: leg(3.2, 0, 0.06, -0.6), nearArm: arm(4.6, -2.0, 9.4, -3.2), farArm: arm(2.0, -1.2, 6.8, -1.8), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 2.5, weaponAngleDeg: -26, weaponFrame: 2 }),
      rp({ shiftX: 1.8, bobY: 1.0, leanX: 1.8, twistX: 0.8, hideHipSword: true, leftLeg: leg(-3.2, 0, -0.16, 0.6), rightLeg: leg(3.6, 0, 0.04, -0.6), nearArm: arm(5.4, 0.8, 10.2, 2.2), farArm: arm(2.4, 1.0, 7.6, 2.4), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 2.5, weaponAngleDeg: -14, weaponFrame: 3 }),
      rp({ shiftX: 0.8, bobY: 0.4, leanX: 0.8, hideHipSword: true, leftLeg: leg(-1.8, 0, 0, 0.4), rightLeg: leg(2.0, 0, 0, -0.4), nearArm: arm(4.0, 2.2, 8.2, 4.8), farArm: arm(1.6, 2.2, 5.8, 4.6), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 2.5, weaponAngleDeg: -28, weaponFrame: 4 }),
      rp({ shiftX: 0.2, bobY: 0, hideHipSword: true, nearArm: arm(2.8, 3.6, 6.2, 7.2), farArm: arm(1.0, 3.8, 3.8, 7.2), weaponMode: 'tool', weaponHand: 'twohand', offHandGripDist: 2.5, weaponAngleDeg: -34, weaponFrame: 5 }),
    ],
  } as Record<PlayerToolAnimKind, RigPose[]>,

  // 6-frame crouched forward dodge dash along the 2:1 isometric diagonal
  dodge: [
    rp({ shiftX: -1, bobY: 2.2, torsoSquash: 1.2, leanX: 1.2, leftLeg: leg(-3.6, 0, -0.2, 0.6), rightLeg: leg(3.8, 0, 0.1, -0.6), nearArm: arm(-2.6, 4.6, -5.2, 8.2), farArm: arm(2.2, 4.4, 5.0, 7.6, true) }),
    rp({ shiftX: 2.5, bobY: 1.4, torsoSquash: 1.1, leanX: 3.4, hairBounceY: -0.6, packX: -1.6, leftLeg: leg(-7.6, 3.2, -0.4, 0.4), rightLeg: leg(7.2, 3.8, 0.2, -0.4), nearArm: arm(-5.4, 3.6, -9.2, 5.2), farArm: arm(2.4, 3.4, 6.2, 4.8, true), dodgeStreaks: 0.9 }),
    rp({ shiftX: 4.0, bobY: 1.2, torsoSquash: 1.0, leanX: 3.8, hairBounceY: -0.8, packX: -2.0, leftLeg: leg(-6.8, 4.0, -0.35, 0.4), rightLeg: leg(6.8, 3.4, 0.25, -0.4), nearArm: arm(-6.0, 3.2, -10.2, 4.6), farArm: arm(2.8, 3.2, 6.8, 4.4, true), dodgeStreaks: 1.0 }),
    rp({ shiftX: 3.2, bobY: 1.8, torsoSquash: 1.1, leanX: 2.8, packX: -1.4, leftLeg: leg(-5.2, 1.8, -0.25, 0.6), rightLeg: leg(5.4, 0.8, 0.18, -0.6), nearArm: arm(-4.6, 3.8, -7.8, 6.2), farArm: arm(2.2, 3.8, 5.2, 6.4, true), dodgeStreaks: 0.65 }),
    rp({ shiftX: 1.6, bobY: 2.2, torsoSquash: 1.2, leanX: 1.6, packY: 0.8, leftLeg: leg(-3.8, 0, -0.15, 0.8), rightLeg: leg(4.0, 0, 0.05, -0.8), nearArm: arm(-2.0, 4.8, -3.4, 8.8), farArm: arm(1.4, 4.8, 3.2, 8.4, true), dodgeStreaks: 0.25 }),
    rp({ shiftX: 0.4, bobY: 0.6, leanX: 0.5, leftLeg: REST_LEGS, rightLeg: REST_LEGS, nearArm: REST_NEAR_ARM, farArm: REST_FAR_ARM }),
  ],

  // 4-frame braced defensive cross-chest sword parry (keeps hero face clear!)
  parry: [
    rp({ shiftX: -0.6, bobY: 1.2, torsoSquash: 0.8, leanX: -0.8, twistX: 0.6, hideHipSword: true, leftLeg: leg(-3.0, 0, -0.12, 0.8), rightLeg: leg(3.2, 0, 0.08, -0.8), nearArm: arm(5.0, 2.4, 9.8, 2.2), farArm: arm(1.2, 3.0, 6.2, 2.6, true), weaponMode: 'parry', weaponHand: 'near', weaponAngleDeg: -82, weaponBright: true }),
    rp({ shiftX: -0.8, bobY: 1.4, torsoSquash: 0.9, leanX: -1.2, twistX: 0.8, hideHipSword: true, leftLeg: leg(-3.4, 0, -0.14, 0.8), rightLeg: leg(3.6, 0, 0.08, -0.8), nearArm: arm(5.4, 2.0, 10.4, 1.8), farArm: arm(1.4, 2.8, 6.8, 2.2, true), weaponMode: 'parry', weaponHand: 'near', weaponAngleDeg: -86, weaponBright: true }),
    rp({ shiftX: -0.6, bobY: 1.3, torsoSquash: 0.8, leanX: -1.0, twistX: 0.6, hideHipSword: true, leftLeg: leg(-3.2, 0, -0.12, 0.8), rightLeg: leg(3.4, 0, 0.06, -0.8), nearArm: arm(5.2, 2.2, 10.0, 2.0), farArm: arm(1.2, 2.8, 6.4, 2.4, true), weaponMode: 'parry', weaponHand: 'near', weaponAngleDeg: -84, weaponBright: false }),
    rp({ shiftX: -0.2, bobY: 0.8, torsoSquash: 0.5, leanX: -0.4, hideHipSword: true, leftLeg: leg(-2.0, 0, -0.04, 0.4), rightLeg: leg(2.2, 0, 0, -0.4), nearArm: arm(4.2, 3.4, 8.2, 4.8), farArm: REST_FAR_ARM, weaponMode: 'parry', weaponHand: 'near', weaponAngleDeg: -72 }),
  ],

  // 6-frame calm planted fishing stance with gentle rod bob & breathing
  fish: [0, 1, 2, 3, 4, 5].map((i) => {
    const wave = Math.sin((i / 6) * Math.PI * 2);
    return rp({
      bobY: wave * 0.6,
      torsoSquash: Math.max(0, wave * 0.5),
      leanX: wave * 0.3,
      hideHipSword: true,
      leftLeg: leg(-1.8, 0, 0, 0.4),
      rightLeg: leg(1.8, 0, 0, -0.4),
      nearArm: arm(3.0, 3.6, 6.6, 6.8 + wave * 0.5),
      farArm: arm(0.8, 3.8, 4.0, 7.0 + wave * 0.5),
      weaponMode: 'fish',
      weaponHand: 'twohand',
      offHandGripDist: 2.6,
      weaponAngleDeg: -34 + wave * 3.2,
      weaponFrame: i,
    });
  }),

  // 6-frame astride-saddle riding posture with natural posting bounce
  ride: [0, 1, 2, 3, 4, 5].map((i) => {
    const wave = Math.sin((i / 6) * Math.PI * 2);
    return rp({
      bobY: 1.8 + wave * 0.9,
      torsoSquash: 0.9,
      leanX: 0.9 + Math.max(0, wave * 0.5),
      hairBounceY: -wave * 0.4,
      packY: -wave * 0.5,
      leftLeg: leg(2.4, 3.6, -0.25, 2.8),
      rightLeg: leg(2.4, 3.6, -0.25, -2.8),
      nearArm: arm(2.8, 3.8, 6.8, 6.6 + wave * 0.6),
      farArm: arm(1.2, 4.0, 4.8, 6.8 + wave * 0.6, true),
    });
  }),

  // 6-frame seated rowboat rowing stroke (reach -> catch -> pull -> recover)
  row: [0, 1, 2, 3, 4, 5].map((i) => {
    const phase = (i / 6) * Math.PI * 2;
    const pull = Math.sin(phase);
    return rp({
      bobY: 2.8 + Math.cos(phase) * 0.4,
      torsoSquash: 1.0,
      leanX: pull * 1.8,
      packX: -pull * 0.5,
      hideHipSword: true,
      leftLeg: leg(3.2, 5.2, 0.15, 1.4),
      rightLeg: leg(3.2, 5.2, 0.15, -1.4),
      nearArm: arm(2.6 + pull * 2.2, 4.2, 6.2 + pull * 3.8, 7.6),
      farArm: arm(0.8 + pull * 1.8, 4.4, 4.0 + pull * 3.2, 7.8),
      weaponMode: 'row',
      weaponHand: 'twohand',
      offHandGripDist: 2.8,
      weaponAngleDeg: 38 - pull * 18,
      weaponFrame: i,
    });
  }),
};

function imageToRgba(img: HTMLImageElement): Uint8ClampedArray {
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  return ctx.getImageData(0, 0, img.width, img.height).data;
}

/**
 * Slices a horizontal 64x64 sprite strip PNG into crisp nearest-neighbor 96x96 PixiJS Textures
 * centered at (ox=16, oy=16) so feet at y=58 align identically with `PLAYER_ANCHOR_Y = 74 / 96`.
 */
function sliceStripToCellTextures(
  img: HTMLImageElement,
  frameCount: number,
  mirror: boolean,
): Texture[] {
  const frameW = Math.floor(img.width / frameCount);
  const frameH = img.height;
  const fullData = imageToRgba(img);
  const textures: Texture[] = [];
  const ox = Math.floor((PLAYER_CELL_SIZE - frameW) / 2);
  const oy = Math.floor((PLAYER_CELL_SIZE - frameH) / 2);

  for (let f = 0; f < frameCount; f++) {
    const grid = new RgbaGrid(PLAYER_CELL_SIZE, PLAYER_CELL_SIZE);
    const sxBase = f * frameW;
    for (let y = 0; y < frameH; y++) {
      for (let x = 0; x < frameW; x++) {
        const si = (y * img.width + sxBase + x) * 4;
        const a = fullData[si + 3];
        if (a < 128) continue;
        const dx = ox + x;
        const dy = oy + y;
        if (dx < 0 || dy < 0 || dx >= PLAYER_CELL_SIZE || dy >= PLAYER_CELL_SIZE) continue;
        const di = (dy * PLAYER_CELL_SIZE + dx) * 4;
        grid.data[di] = fullData[si];
        grid.data[di + 1] = fullData[si + 1];
        grid.data[di + 2] = fullData[si + 2];
        grid.data[di + 3] = 255;
      }
    }
    textures.push((mirror ? grid.mirrorX() : grid).toTexture());
  }
  return textures;
}

export function buildPlayerTextures(atlas: RawImageAtlas): PlayerTextureSet {
  const seLayers: HeroLayers = extractHeroLayers(
    imageToRgba(atlas.heroSE),
    atlas.heroSE.width,
    atlas.heroSE.height,
    'SE',
  );
  const neLayers: HeroLayers = extractHeroLayers(
    imageToRgba(atlas.heroNE),
    atlas.heroNE.width,
    atlas.heroNE.height,
    'NE',
  );

  const bakeDirSet = (
    poses: RigPose[],
    swordTier: PlayerSwordVisualTier = 'rustic',
    toolKind: PlayerToolAnimKind = 'axe',
  ): Record<FacingDir, Texture[]> => ({
    SE: poses.map((p) => renderHeroRigFrame(seLayers, p, false, swordTier, toolKind).toTexture()),
    SW: poses.map((p) => renderHeroRigFrame(seLayers, p, true, swordTier, toolKind).toTexture()),
    NE: poses.map((p) => renderHeroRigFrame(neLayers, p, false, swordTier, toolKind).toTexture()),
    NW: poses.map((p) => renderHeroRigFrame(neLayers, p, true, swordTier, toolKind).toTexture()),
  });

  const idle = bakeDirSet(HERO_RIG_POSES.idle);
  const idleBlink: Record<FacingDir, Texture> = {
    SE: renderHeroRigFrame(seLayers, HERO_RIG_POSES.idleBlink, false).toTexture(),
    SW: renderHeroRigFrame(seLayers, HERO_RIG_POSES.idleBlink, true).toTexture(),
    NE: renderHeroRigFrame(neLayers, HERO_RIG_POSES.idleBlink, false).toTexture(),
    NW: renderHeroRigFrame(neLayers, HERO_RIG_POSES.idleBlink, true).toTexture(),
  };

  // Genuine hand-drawn, palette-locked movement sprite strips (zero procedural limbs!)
  const walk: Record<FacingDir, Texture[]> = {
    SE: sliceStripToCellTextures(atlas.heroWalkSE, 8, false),
    SW: sliceStripToCellTextures(atlas.heroWalkSE, 8, true),
    NE: sliceStripToCellTextures(atlas.heroWalkNE, 8, false),
    NW: sliceStripToCellTextures(atlas.heroWalkNE, 8, true),
  };
  const run: Record<FacingDir, Texture[]> = {
    SE: sliceStripToCellTextures(atlas.heroRunSE, 6, false),
    SW: sliceStripToCellTextures(atlas.heroRunSE, 6, true),
    NE: sliceStripToCellTextures(atlas.heroRunNE, 6, false),
    NW: sliceStripToCellTextures(atlas.heroRunNE, 6, true),
  };
  const dodge: Record<FacingDir, Texture[]> = {
    SE: sliceStripToCellTextures(atlas.heroDodgeSE, 4, false),
    SW: sliceStripToCellTextures(atlas.heroDodgeSE, 4, true),
    NE: sliceStripToCellTextures(atlas.heroDodgeNE, 4, false),
    NW: sliceStripToCellTextures(atlas.heroDodgeNE, 4, true),
  };

  const parry = bakeDirSet(HERO_RIG_POSES.parry, 'rustic');
  const fish = bakeDirSet(HERO_RIG_POSES.fish);
  const ride = bakeDirSet(HERO_RIG_POSES.ride);
  const row = bakeDirSet(HERO_RIG_POSES.row);

  const attackCache = new Map<string, Texture[]>();
  const toolCache = new Map<string, Texture[]>();
  const parryCache = new Map<string, Texture[]>();

  const layerFor = (facing: FacingDir): { layers: HeroLayers; mirror: boolean } =>
    facing === 'SE'
      ? { layers: seLayers, mirror: false }
      : facing === 'SW'
        ? { layers: seLayers, mirror: true }
        : facing === 'NE'
          ? { layers: neLayers, mirror: false }
          : { layers: neLayers, mirror: true };

  const getAttackFrames = (
    tier: PlayerSwordVisualTier,
    comboStep: 0 | 1 | 2,
    facing: FacingDir,
  ): Texture[] => {
    const key = `${tier}:${comboStep}:${facing}`;
    let cached = attackCache.get(key);
    if (!cached) {
      const { layers, mirror } = layerFor(facing);
      cached = HERO_RIG_POSES.attackCombos[comboStep].map((p) =>
        renderHeroRigFrame(layers, p, mirror, tier).toTexture(),
      );
      attackCache.set(key, cached);
    }
    return cached;
  };

  const getToolFrames = (kind: PlayerToolAnimKind, facing: FacingDir): Texture[] => {
    const key = `${kind}:${facing}`;
    let cached = toolCache.get(key);
    if (!cached) {
      const { layers, mirror } = layerFor(facing);
      cached = HERO_RIG_POSES.toolByKind[kind].map((p) =>
        renderHeroRigFrame(layers, p, mirror, 'rustic', kind).toTexture(),
      );
      toolCache.set(key, cached);
    }
    return cached;
  };

  const getParryFrames = (tier: PlayerSwordVisualTier, facing: FacingDir): Texture[] => {
    if (tier === 'rustic') return parry[facing];
    const key = `${tier}:${facing}`;
    let cached = parryCache.get(key);
    if (!cached) {
      const { layers, mirror } = layerFor(facing);
      cached = HERO_RIG_POSES.parry.map((p) =>
        renderHeroRigFrame(layers, p, mirror, tier).toTexture(),
      );
      parryCache.set(key, cached);
    }
    return cached;
  };

  const defaultAttack: Record<FacingDir, Texture[]> = {
    SE: getAttackFrames('rustic', 0, 'SE'),
    SW: getAttackFrames('rustic', 0, 'SW'),
    NE: getAttackFrames('rustic', 0, 'NE'),
    NW: getAttackFrames('rustic', 0, 'NW'),
  };
  for (const dir of ['SE', 'SW', 'NE', 'NW'] as FacingDir[]) {
    getToolFrames('axe', dir);
  }

  return {
    idle,
    idleBlink,
    walk,
    run,
    attack: defaultAttack,
    dodge,
    parry,
    fish,
    ride,
    row,
    getAttackFrames,
    getToolFrames,
    getParryFrames,
  };
}
