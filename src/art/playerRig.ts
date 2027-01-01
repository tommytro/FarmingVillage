import { PALETTE } from '../engine/palette.ts';
import { RgbaGrid } from './rgbaGrid.ts';
import {
  drawOrientedTool,
  drawOrientedWeapon,
  drawTaperedSlashSmear,
  drawToolMotionSmear,
  type PlayerSwordVisualTier,
  type PlayerToolAnimKind,
} from './playerWeapons.ts';

export const PLAYER_CELL_SIZE = 96;
export const PLAYER_ANCHOR_X = 48 / 96;
export const PLAYER_ANCHOR_Y = 74 / 96;

/** Offset placing the 64x64 source hero cleanly inside the 96x96 runtime frame (feet y=58 -> y=74) */
const SRC_OX = 16;
const SRC_OY = 16;

export interface ArmPose {
  elbowDx: number;
  elbowDy: number;
  handDx: number;
  handDy: number;
  /** When true, draw behind torso (e.g. winding up behind body) */
  behindTorso?: boolean;
  /** Optional override to keep resting pixel arm pose untouched when idle-static */
  restBlend?: boolean;
}

export interface LegPose {
  /** Forward/backward stride along the 2:1 isometric facing axis (+ = forward, - = behind) */
  forward: number;
  /** Vertical height lifted off the ground in pixels (>= 0) */
  lift: number;
  /** Boot pitch in radians (+ = toe up / heel strike, - = toe down / push-off) */
  pitch?: number;
  /** Optional lateral offset perpendicular to stride (e.g. wide combat/riding stance) */
  spread?: number;
  /** When true, draw the exact resting pixel legs from hero_se/hero_ne (idle) */
  restBlend?: boolean;
}

export interface RigSmear {
  kind: 'sword' | 'tool';
  startDeg: number;
  endDeg: number;
  rx: number;
  ry: number;
  cxOff: number;
  cyOff: number;
  intensity: number;
  color?: string;
}

export interface RigPose {
  bobY: number;
  shiftX: number;
  leanX: number;
  torsoSquash: number;
  /** Subtle horizontal shoulder/chest twist (-1.5 .. +1.5 px) */
  twistX: number;
  headLagY: number;
  hairBounceY: number;
  packX: number;
  packY: number;
  blink?: boolean;
  hideHipSword?: boolean;
  leftLeg: LegPose;
  rightLeg: LegPose;
  nearArm: ArmPose;
  farArm: ArmPose;
  weaponMode?: 'none' | 'sword' | 'tool' | 'parry' | 'fish' | 'row';
  weaponHand?: 'near' | 'far' | 'twohand';
  /** Degrees in screen space (0 = +X right, 90 = +Y down, -90 = up, 180 = left) */
  weaponAngleDeg?: number;
  weaponBright?: boolean;
  weaponFrame?: number;
  /** Draw weapon behind torso/head (e.g. overhead back-windup) */
  weaponBehind?: boolean;
  /** Optional off-hand grip offset along weapon shaft in pixels */
  offHandGripDist?: number;
  smear?: RigSmear;
  dodgeStreaks?: number;
}

interface ArmColorRamp {
  sleeveLit: string;
  sleeveBase: string;
  sleeveShade: string;
  cuff: string;
  bracerLit: string;
  bracerBase: string;
  bracerShade: string;
  skinLit: string;
  skinShade: string;
}

interface LegTrack {
  hipX: number;
  hipY: number;
  groundX: number;
  groundY: number;
  isFarBase: boolean;
}

export interface HeroLayers {
  facing: 'SE' | 'NE';
  width: number;
  height: number;
  /** Upper body core (head + torso + tunic skirt hem, y <= 44) with resting arms removed & inpainted */
  bodyCore: RgbaGrid;
  /** Exact resting legs (y >= 44, excluding hip sword) used verbatim on idle frames */
  restingLegs: RgbaGrid;
  /** Separate backpack layer so it bounces organically behind (SE) or over (NE) the torso */
  backpack: RgbaGrid;
  /** Exact resting hip sword layer (hidden when swinging an active sword/tool) */
  hipSword: RgbaGrid;
  /** Original resting arms captured intact (blended seamlessly when resting!) */
  restingNearArm: RgbaGrid;
  restingFarArm: RgbaGrid;
  /** Shoulder socket anchors in 64x64 local coords */
  nearShoulder: { x: number; y: number };
  farShoulder: { x: number; y: number };
  /** 2:1 isometric forward & lateral ground unit vectors */
  isoFwd: { x: number; y: number };
  isoPerp: { x: number; y: number };
  /** Left & right hip sockets and standing ground centers in 64x64 local coords */
  leftTrack: LegTrack;
  rightTrack: LegTrack;
  /** Vertical seams in 64x64 local coords */
  neckY: number;
  hipY: number;
  /** Color ramp sampled directly from the hero's real pixels */
  armColors: ArmColorRamp;
}

const THIGH_LEN = 7.2;
const SHIN_LEN = 6.8;

function rgbToHex(r: number, g: number, b: number): string {
  const h = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

function copySrcPixel(
  src: Uint8ClampedArray,
  w: number,
  x: number,
  y: number,
): [number, number, number, number] {
  const i = (y * w + x) * 4;
  return [src[i], src[i + 1], src[i + 2], src[i + 3]];
}

function setGridPx(g: RgbaGrid, x: number, y: number, r: number, gr: number, b: number, a = 255): void {
  if (!g.inBounds(x, y)) return;
  const idx = (y * g.width + x) * 4;
  g.data[idx] = r;
  g.data[idx + 1] = gr;
  g.data[idx + 2] = b;
  g.data[idx + 3] = a;
}

function isHipSwordMask(facing: 'SE' | 'NE', x: number, y: number): boolean {
  if (facing === 'SE') return x >= 17 && x <= 25 && y >= 42 && y <= 49;
  return x >= 17 && x <= 24 && y >= 42 && y <= 50;
}

function isBackpackMask(facing: 'SE' | 'NE', x: number, y: number): boolean {
  if (facing === 'SE') {
    return y >= 21 && y <= 38 && x >= 19 && x <= 24;
  }
  return y >= 26 && y <= 40 && x >= 21 && x <= 35;
}

function isNearArmMask(facing: 'SE' | 'NE', x: number, y: number): boolean {
  if (facing === 'SE') {
    if (y >= 26 && y <= 30) return x >= 25 && x <= 28;
    if (y >= 31 && y <= 35) return x >= 24 && x <= 28;
    if (y >= 36 && y <= 42) return x >= 22 && x <= 28;
    return false;
  }
  if (y >= 28 && y <= 33) return x >= 37 && x <= 42;
  if (y >= 34 && y <= 38) return x >= 38 && x <= 43;
  if (y >= 39 && y <= 44) return x >= 39 && x <= 44;
  return false;
}

function isFarArmMask(facing: 'SE' | 'NE', x: number, y: number): boolean {
  if (facing === 'SE') {
    if (y >= 29 && y <= 33) return x >= 40 && x <= 43;
    if (y >= 34 && y <= 38) return x >= 40 && x <= 44;
    if (y >= 39 && y <= 42) return x >= 40 && x <= 44;
    return false;
  }
  if (y >= 38 && y <= 44) return x >= 22 && x <= 26;
  return false;
}

/** Sample median non-ink color from a region so articulated limbs match hero_se/hero_ne identically */
function sampleRegionColor(
  src: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  fallback: string,
): string {
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  for (let y = Math.max(0, y0); y <= Math.min(h - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(w - 1, x1); x++) {
      const [r, g, b, a] = copySrcPixel(src, w, x, y);
      if (a < 128) continue;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum < 42) continue;
      rs.push(r);
      gs.push(g);
      bs.push(b);
    }
  }
  if (rs.length === 0) return fallback;
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  const mid = Math.floor(rs.length / 2);
  return rgbToHex(rs[mid], gs[mid], bs[mid]);
}

function shadeHex(hex: string, mult: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * mult)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * mult)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * mult)));
  return rgbToHex(r, g, b);
}

/**
 * Decomposes `hero_se.png` or `hero_ne.png` (64x64) into clean anatomical pixel layers
 * with neighboring-pixel torso edge inpainting so swinging arms & IK legs never leave holes.
 */
export function extractHeroLayers(
  srcData: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  facing: 'SE' | 'NE',
): HeroLayers {
  const bodyCore = new RgbaGrid(srcW, srcH);
  const restingLegs = new RgbaGrid(srcW, srcH);
  const backpack = new RgbaGrid(srcW, srcH);
  const hipSword = new RgbaGrid(srcW, srcH);
  const restingNearArm = new RgbaGrid(srcW, srcH);
  const restingFarArm = new RgbaGrid(srcW, srcH);

  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const [r, g, b, a] = copySrcPixel(srcData, srcW, x, y);
      if (a < 128) continue;

      if (isHipSwordMask(facing, x, y)) {
        setGridPx(hipSword, x, y, r, g, b);
        continue;
      }
      if (isBackpackMask(facing, x, y)) {
        setGridPx(backpack, x, y, r, g, b);
        continue;
      }
      if (isNearArmMask(facing, x, y)) {
        setGridPx(restingNearArm, x, y, r, g, b);
        continue;
      }
      if (isFarArmMask(facing, x, y)) {
        setGridPx(restingFarArm, x, y, r, g, b);
        continue;
      }
      if (y >= 45) {
        setGridPx(restingLegs, x, y, r, g, b);
        continue;
      }
      if (y === 44) {
        // Keep tunic hem on both core & resting legs so idle stays pixel-identical
        setGridPx(restingLegs, x, y, r, g, b);
      }
      setGridPx(bodyCore, x, y, r, g, b);
    }
  }

  // Fill narrow seam pixels between torso and removed arms on SE
  if (facing === 'SE') {
    for (let y = 26; y <= 38; y++) {
      if (bodyCore.getAlpha(29, y) < 128 && bodyCore.getAlpha(30, y) >= 128) {
        const idx = (y * srcW + 30) * 4;
        setGridPx(bodyCore, 29, y, bodyCore.data[idx], bodyCore.data[idx + 1], bodyCore.data[idx + 2]);
      }
      if (bodyCore.getAlpha(39, y) < 128 && bodyCore.getAlpha(38, y) >= 128) {
        const idx = (y * srcW + 38) * 4;
        setGridPx(bodyCore, 39, y, bodyCore.data[idx], bodyCore.data[idx + 1], bodyCore.data[idx + 2]);
      }
    }
  }

  const sleeveBase =
    facing === 'SE'
      ? sampleRegionColor(srcData, srcW, srcH, 25, 27, 29, 31, PALETTE.cobaltBase)
      : sampleRegionColor(srcData, srcW, srcH, 37, 28, 41, 32, PALETTE.cobaltBase);
  const bracerBase =
    facing === 'SE'
      ? sampleRegionColor(srcData, srcW, srcH, 23, 35, 27, 38, PALETTE.woodMid)
      : sampleRegionColor(srcData, srcW, srcH, 40, 36, 43, 40, PALETTE.woodMid);
  const skinBase =
    facing === 'SE'
      ? sampleRegionColor(srcData, srcW, srcH, 33, 21, 39, 23, '#F2BE8A')
      : sampleRegionColor(srcData, srcW, srcH, 36, 20, 38, 22, '#F2BE8A');

  const armColors: ArmColorRamp = {
    sleeveLit: shadeHex(sleeveBase, 1.16),
    sleeveBase,
    sleeveShade: PALETTE.cobaltDark,
    cuff: PALETTE.plasterBase,
    bracerLit: shadeHex(bracerBase, 1.18),
    bracerBase,
    bracerShade: PALETTE.woodDark,
    skinLit: skinBase,
    skinShade: shadeHex(skinBase, 0.8),
  };

  const packOutline = new RgbaGrid(srcW, srcH);
  packOutline.blit(backpack, 0, 0);
  if (facing === 'NE') {
    packOutline.addOutline(PALETTE.ink);
  }

  const isSE = facing === 'SE';
  return {
    facing,
    width: srcW,
    height: srcH,
    bodyCore,
    restingLegs,
    backpack: facing === 'NE' ? packOutline : backpack,
    hipSword,
    restingNearArm,
    restingFarArm,
    nearShoulder: isSE ? { x: 27.5, y: 27.5 } : { x: 37.5, y: 28.5 },
    farShoulder: isSE ? { x: 39.0, y: 28.5 } : { x: 25.0, y: 31.0 },
    isoFwd: isSE ? { x: 0.8944, y: 0.4472 } : { x: 0.8944, y: -0.4472 },
    isoPerp: isSE ? { x: -0.4472, y: 0.8944 } : { x: 0.4472, y: 0.8944 },
    leftTrack: isSE
      ? { hipX: 30.0, hipY: 44.0, groundX: 29.8, groundY: 56.6, isFarBase: false }
      : { hipX: 29.0, hipY: 43.5, groundX: 29.2, groundY: 55.2, isFarBase: true },
    rightTrack: isSE
      ? { hipX: 35.5, hipY: 43.5, groundX: 35.6, groundY: 55.2, isFarBase: true }
      : { hipX: 35.0, hipY: 44.0, groundX: 35.2, groundY: 56.6, isFarBase: false },
    neckY: 24,
    hipY: 44,
    armColors,
  };
}

/**
 * Exact analytical 2-bone law-of-cosines IK solver for legs.
 * Always selects the knee bend pointing forward (+X) so knees bend naturally at every stride phase!
 */
function solveTwoBoneLegIK(
  hx: number,
  hy: number,
  ax: number,
  ay: number,
  l1: number,
  l2: number,
): { kx: number; ky: number } {
  const dx = ax - hx;
  const dy = ay - hy;
  const rawDist = Math.hypot(dx, dy);
  const dist = Math.max(2.6, Math.min(l1 + l2 - 0.12, rawDist));

  const ux = rawDist > 0.001 ? dx / rawDist : 0;
  const uy = rawDist > 0.001 ? dy / rawDist : 1;

  const a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const hSq = Math.max(0, l1 * l1 - a * a);
  const h = Math.sqrt(hSq);

  const mx = hx + ux * a;
  const my = hy + uy * a;

  const px = -uy;
  const py = ux;
  const k1x = mx + px * h;
  const k1y = my + py * h;
  const k2x = mx - px * h;
  const k2y = my - py * h;

  // Always prefer the knee bending toward the facing direction (+X)!
  return k1x >= k2x ? { kx: k1x, ky: k1y } : { kx: k2x, ky: k2y };
}

/**
 * Renders one articulated 2-bone leg (dark slate trousers + rolled leather boot shaft + solid oriented boot foot)
 * using the exact sampled Clear-Sky Highland 40 colors from hero_se.png / hero_ne.png.
 */
function drawArticulatedLeg(
  dst: RgbaGrid,
  hx: number,
  hy: number,
  ax: number,
  ay: number,
  isoFwd: { x: number; y: number },
  pitchRad: number,
  isFar: boolean,
): void {
  const tmp = new RgbaGrid(PLAYER_CELL_SIZE, PLAYER_CELL_SIZE);
  const { kx, ky } = solveTwoBoneLegIK(hx, hy, ax, ay, THIGH_LEN, SHIN_LEN);

  // Exact sampled Highland colors from hero_se.png & hero_ne.png
  const trouserBase = isFar ? '#2A2C31' : PALETTE.slateShadow; // #34363C
  const trouserLit = isFar ? PALETTE.slateShadow : PALETTE.stoneDark; // #4A4D50
  const trouserShade = PALETTE.ink; // #1E2024

  const bootLit = isFar ? PALETTE.woodMid : PALETTE.woodBase; // #805744
  const bootMid = isFar ? PALETTE.brickDark : PALETTE.woodMid; // #5C3C32
  const bootShade = isFar ? PALETTE.woodDark : PALETTE.brickDark; // #542826
  const bootSole = PALETTE.woodDark; // #3A2522

  // 1. Thigh (hip -> knee): rounded dark slate trousers tucked cleanly inside tunic hem
  tmp.capsule(hx, hy, kx, ky, isFar ? 1.95 : 2.1, trouserBase, trouserShade, trouserLit);

  // 2. Upper shin trousers (knee -> mid-calf)
  const cuffX = kx + (ax - kx) * 0.34;
  const cuffY = ky + (ay - ky) * 0.34;
  tmp.capsule(kx, ky, cuffX, cuffY, isFar ? 1.75 : 1.9, trouserBase, trouserShade, trouserLit);

  // 3. Rolled leather boot cuff + shaft (mid-calf -> ankle)
  const cuffEndX = kx + (ax - kx) * 0.56;
  const cuffEndY = ky + (ay - ky) * 0.56;
  tmp.capsule(cuffX, cuffY, cuffEndX, cuffEndY, isFar ? 1.9 : 2.05, bootLit, bootShade, bootLit);
  tmp.capsule(cuffEndX, cuffEndY, ax, ay, isFar ? 1.7 : 1.85, bootMid, bootSole, bootLit);

  // 4. Solid undistorted oriented leather boot foot (ankle -> toe along 2:1 isoFwd rotated by pitch!)
  const cosP = Math.cos(pitchRad);
  const sinP = Math.sin(pitchRad);
  // Positive pitch tilts toe UP (counter-clockwise in screen space since +Y is down)
  const dirX = isoFwd.x * cosP + isoFwd.y * sinP;
  const dirY = -isoFwd.x * sinP + isoFwd.y * cosP;
  const heelX = ax - dirX * 1.1;
  const heelY = ay - dirY * 1.1 + 0.5;
  const toeX = ax + dirX * 3.1;
  const toeY = ay + dirY * 3.1 + 0.5;
  tmp.capsule(heelX, heelY, toeX, toeY, isFar ? 1.45 : 1.6, bootMid, bootSole, bootLit);
  // Warm sunlit toe cap pixel & grounded sole shadow
  tmp.px(toeX - dirX * 0.4, toeY - 0.8, bootLit);
  tmp.px(ax + dirX * 0.8, ay + dirY * 0.8 + 1.5, bootSole);

  tmp.addOutline(PALETTE.ink);
  dst.blit(tmp, 0, 0);
}

/**
 * Renders a continuous 2-bone articulated pixel arm directly onto a local scratch buffer,
 * adds a razor-sharp 1px `#1E2024` outer contour, and composites onto `dst`.
 */
function drawArticulatedArm(
  dst: RgbaGrid,
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  hx: number,
  hy: number,
  colors: ArmColorRamp,
  isFar: boolean,
): void {
  const tmp = new RgbaGrid(PLAYER_CELL_SIZE, PLAYER_CELL_SIZE);
  const sLit = isFar ? colors.sleeveShade : colors.sleeveLit;
  const sBase = isFar ? colors.sleeveShade : colors.sleeveBase;
  const bBase = isFar ? colors.bracerShade : colors.bracerBase;
  const bLit = isFar ? colors.bracerBase : colors.bracerLit;
  const skin = isFar ? colors.skinShade : colors.skinLit;

  tmp.capsule(sx, sy, ex, ey, isFar ? 1.8 : 2.15, sBase, colors.sleeveShade, sLit);
  const cuffX = ex + (hx - ex) * 0.16;
  const cuffY = ey + (hy - ey) * 0.16;
  tmp.capsule(ex, ey, cuffX, cuffY, isFar ? 1.55 : 1.75, colors.cuff, PALETTE.stoneLight);
  const wristX = ex + (hx - ex) * 0.82;
  const wristY = ey + (hy - ey) * 0.82;
  tmp.capsule(cuffX, cuffY, wristX, wristY, isFar ? 1.5 : 1.75, bBase, colors.bracerShade, bLit);
  tmp.ellipse(hx, hy, isFar ? 1.6 : 1.9, isFar ? 1.5 : 1.8, skin);
  tmp.px(hx + 0.5, hy + 0.5, colors.skinShade);

  tmp.addOutline(PALETTE.ink);
  dst.blit(tmp, 0, 0);
}

/**
 * Renders one cohesive, 1x pixel-art hero frame onto a 96x96 `RgbaGrid`.
 * Uses true 2:1 isometric 2-bone IK legs and depth-sorted front/back leg swapping!
 */
export function renderHeroRigFrame(
  layers: HeroLayers,
  pose: RigPose,
  mirror: boolean,
  swordTier: PlayerSwordVisualTier = 'rustic',
  toolKind: PlayerToolAnimKind = 'axe',
): RgbaGrid {
  const isSE = layers.facing === 'SE';
  const grid = new RgbaGrid(PLAYER_CELL_SIZE, PLAYER_CELL_SIZE);
  const w = layers.width;
  const h = layers.height;

  const hipDstY = layers.hipY + pose.bobY + pose.torsoSquash;
  const neckDstY = layers.neckY + pose.bobY;

  // Compute live world-space shoulder sockets tracking torso lean, bob & twist
  const nearShX =
    SRC_OX + layers.nearShoulder.x + pose.shiftX + pose.leanX * 0.72 + pose.twistX * (isSE ? 0.9 : 0.7);
  const nearShY = SRC_OY + layers.nearShoulder.y + pose.bobY + pose.torsoSquash * 0.3;
  const nearElX = nearShX + pose.nearArm.elbowDx;
  const nearElY = nearShY + pose.nearArm.elbowDy;
  const nearHdX = nearShX + pose.nearArm.handDx;
  const nearHdY = nearShY + pose.nearArm.handDy;

  const farShX =
    SRC_OX + layers.farShoulder.x + pose.shiftX + pose.leanX * 0.72 - pose.twistX * 0.65;
  const farShY = SRC_OY + layers.farShoulder.y + pose.bobY + pose.torsoSquash * 0.3;
  const farElX = farShX + pose.farArm.elbowDx;
  const farElY = farShY + pose.farArm.elbowDy;
  let farHdX = farShX + pose.farArm.handDx;
  let farHdY = farShY + pose.farArm.handDy;

  const weaponMode = pose.weaponMode ?? 'none';
  const weaponAngleRad = ((pose.weaponAngleDeg ?? 0) * Math.PI) / 180;
  const primaryHand =
    pose.weaponHand === 'far' ? { x: farHdX, y: farHdY } : { x: nearHdX, y: nearHdY };

  if (pose.weaponHand === 'twohand' && weaponMode !== 'none') {
    const gripDist = pose.offHandGripDist ?? 2.8;
    farHdX = nearHdX + Math.cos(weaponAngleRad) * gripDist;
    farHdY = nearHdY + Math.sin(weaponAngleRad) * gripDist;
  }

  const drawFarArmNow = () => {
    if (pose.farArm.restBlend) {
      grid.blit(
        layers.restingFarArm,
        Math.round(SRC_OX + pose.shiftX + pose.leanX * 0.7),
        Math.round(SRC_OY + pose.bobY + pose.torsoSquash * 0.35),
      );
    } else {
      drawArticulatedArm(
        grid,
        farShX,
        farShY,
        farElX,
        farElY,
        farHdX,
        farHdY,
        layers.armColors,
        true,
      );
    }
  };

  const drawNearArmNow = () => {
    if (pose.nearArm.restBlend) {
      grid.blit(
        layers.restingNearArm,
        Math.round(SRC_OX + pose.shiftX + pose.leanX * 0.7),
        Math.round(SRC_OY + pose.bobY + pose.torsoSquash * 0.35),
      );
    } else {
      drawArticulatedArm(
        grid,
        nearShX,
        nearShY,
        nearElX,
        nearElY,
        nearHdX,
        nearHdY,
        layers.armColors,
        false,
      );
    }
  };

  const drawWeaponNow = () => {
    if (weaponMode === 'none') return;
    if (weaponMode === 'sword' || weaponMode === 'parry') {
      drawOrientedWeapon(
        grid,
        primaryHand.x,
        primaryHand.y,
        weaponAngleRad,
        swordTier,
        Boolean(pose.weaponBright),
      );
    } else if (weaponMode === 'tool') {
      drawOrientedTool(grid, primaryHand.x, primaryHand.y, weaponAngleRad, toolKind, pose.weaponFrame ?? 0);
    } else if (weaponMode === 'fish') {
      drawOrientedTool(grid, primaryHand.x, primaryHand.y, weaponAngleRad, 'fish', pose.weaponFrame ?? 0);
    } else if (weaponMode === 'row') {
      drawOrientedTool(grid, primaryHand.x, primaryHand.y, weaponAngleRad, 'row', pose.weaponFrame ?? 0);
    }
  };

  // 1. Far arm (behind body)
  if (pose.farArm.behindTorso || pose.weaponHand !== 'twohand') {
    drawFarArmNow();
  }

  // 2. Behind-body weapon (high overhead windup / backhand coil)
  if (pose.weaponBehind) {
    drawWeaponNow();
  }

  // 3. Backpack behind torso on SE view (tightly strapped to spine)
  const packDx = Math.round(
    SRC_OX + pose.shiftX + pose.leanX * 0.9 + pose.twistX * 0.5 + (isSE ? 1 : 0),
  );
  const packDy = Math.round(SRC_OY + pose.bobY + pose.packY * 0.55);
  if (isSE) {
    grid.blit(layers.backpack, packDx, packDy);
  }

  // 4. Legs — exact resting PNG on idle, or depth-sorted 2:1 isometric 2-bone IK legs in motion!
  if (pose.leftLeg.restBlend && pose.rightLeg.restBlend) {
    grid.blit(
      layers.restingLegs,
      Math.round(SRC_OX + pose.shiftX + pose.leanX * 0.12),
      Math.round(SRC_OY + pose.bobY * 0.35),
    );
  } else {
    const evalTrack = (track: LegTrack, leg: LegPose) => {
      const spread = leg.spread ?? 0;
      const gx = track.groundX + leg.forward * layers.isoFwd.x + spread * layers.isoPerp.x;
      const gy = track.groundY + leg.forward * layers.isoFwd.y + spread * layers.isoPerp.y;
      return {
        hx: SRC_OX + track.hipX + pose.shiftX + pose.twistX * 0.25,
        // Start thigh 0.7px inside tunic skirt hem so hips never tear open!
        hy: SRC_OY + track.hipY + pose.bobY + pose.torsoSquash * 0.65 - 0.7,
        ax: SRC_OX + gx + pose.shiftX,
        ay: SRC_OY + gy - leg.lift,
        depthY: gy,
        pitch: leg.pitch ?? 0,
        isFarBase: track.isFarBase,
      };
    };

    const lLeg = evalTrack(layers.leftTrack, pose.leftLeg);
    const rLeg = evalTrack(layers.rightTrack, pose.rightLeg);

    // Painter's order: draw further leg (smaller ground Y) FIRST, closer leg (larger ground Y) IN FRONT!
    if (lLeg.depthY <= rLeg.depthY) {
      drawArticulatedLeg(grid, lLeg.hx, lLeg.hy, lLeg.ax, lLeg.ay, layers.isoFwd, lLeg.pitch, true);
      drawArticulatedLeg(grid, rLeg.hx, rLeg.hy, rLeg.ax, rLeg.ay, layers.isoFwd, rLeg.pitch, false);
    } else {
      drawArticulatedLeg(grid, rLeg.hx, rLeg.hy, rLeg.ax, rLeg.ay, layers.isoFwd, rLeg.pitch, true);
      drawArticulatedLeg(grid, lLeg.hx, lLeg.hy, lLeg.ax, lLeg.ay, layers.isoFwd, lLeg.pitch, false);
    }
  }

  // 5. Torso (smooth shear + twist + squash) & Rigid Head (zero distortion to face/eyes!)
  const body = new RgbaGrid(PLAYER_CELL_SIZE, PLAYER_CELL_SIZE);
  const sampleCore = (sx: number, sy: number): [number, number, number, number] => {
    const ix = Math.round(sx);
    const iy = Math.round(sy);
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return [0, 0, 0, 0];
    const i = (iy * w + ix) * 4;
    return [layers.bodyCore.data[i], layers.bodyCore.data[i + 1], layers.bodyCore.data[i + 2], layers.bodyCore.data[i + 3]];
  };

  for (let dy = 0; dy < PLAYER_CELL_SIZE; dy++) {
    const ly = dy - SRC_OY;
    if (ly > hipDstY + 0.5) continue;
    for (let dx = 0; dx < PLAYER_CELL_SIZE; dx++) {
      const lx = dx - SRC_OX - pose.shiftX;
      let sx = lx;
      let sy = ly;

      if (ly <= neckDstY + pose.headLagY) {
        const hairLift = ly <= 15 + pose.bobY + pose.headLagY ? pose.hairBounceY : 0;
        sx = lx - pose.leanX - pose.twistX * 0.25;
        sy = ly - pose.bobY - pose.headLagY - hairLift;
      } else {
        const t = Math.max(0, Math.min(1, (ly - neckDstY) / Math.max(1, hipDstY - neckDstY)));
        const shoulderFactor = 1 - t;
        sx = lx - pose.leanX * shoulderFactor - pose.twistX * shoulderFactor;
        sy = layers.neckY + t * (layers.hipY - layers.neckY);
      }

      const [r, g, b, a] = sampleCore(sx, sy);
      if (a >= 128) {
        const idx = (dy * PLAYER_CELL_SIZE + dx) * 4;
        body.data[idx] = r;
        body.data[idx + 1] = g;
        body.data[idx + 2] = b;
        body.data[idx + 3] = 255;
      }
    }
  }

  // Natural eye blink on SE face
  if (pose.blink && isSE) {
    const bx = Math.round(SRC_OX + pose.shiftX + pose.leanX + pose.twistX * 0.25);
    const by = Math.round(SRC_OY + pose.bobY + pose.headLagY);
    body.px(bx + 34, by + 19, '#F9C792');
    body.px(bx + 38, by + 19, '#F9C792');
    body.px(bx + 34, by + 20, '#C48A62');
    body.px(bx + 38, by + 20, '#C48A62');
  }

  grid.blit(body, 0, 0);

  // 6. Hip sword (only visible when not holding active sword/tool)
  if (!pose.hideHipSword) {
    grid.blit(
      layers.hipSword,
      Math.round(SRC_OX + pose.shiftX + pose.leanX * 0.55),
      Math.round(SRC_OY + pose.bobY + pose.torsoSquash * 0.5),
    );
  }

  // 7. Backpack OVER torso on NE view
  if (!isSE) {
    grid.blit(layers.backpack, packDx, packDy);
  }

  // 8. Two-handed off-arm gripping forward onto hilt/shaft
  if (!pose.farArm.behindTorso && pose.weaponHand === 'twohand') {
    drawFarArmNow();
  }

  // 9. Active foreground weapon/tool anchored cleanly to primary hand
  if (!pose.weaponBehind) {
    drawWeaponNow();
  }

  // 10. Near foreground arm gripping hilt/shaft naturally over torso
  drawNearArmNow();

  // 11. Optional tapered pixel-art smear arc & dodge speed wisps
  const final = new RgbaGrid(PLAYER_CELL_SIZE, PLAYER_CELL_SIZE);
  final.blit(grid, 0, 0);

  if (pose.smear) {
    const scx = SRC_OX + 32 + pose.shiftX + pose.smear.cxOff;
    const scy = SRC_OY + 34 + pose.bobY + pose.smear.cyOff;
    if (pose.smear.kind === 'sword') {
      drawTaperedSlashSmear(
        final,
        scx,
        scy,
        pose.smear.rx,
        pose.smear.ry,
        pose.smear.startDeg,
        pose.smear.endDeg,
        swordTier,
        pose.smear.intensity,
      );
    } else {
      drawToolMotionSmear(
        final,
        scx,
        scy,
        pose.smear.rx,
        pose.smear.ry,
        pose.smear.startDeg,
        pose.smear.endDeg,
        pose.smear.color ?? PALETTE.plasterLight,
        pose.smear.intensity,
      );
    }
  }

  if (pose.dodgeStreaks && pose.dodgeStreaks > 0) {
    const a = pose.dodgeStreaks;
    final.rect(18, 42, 11, 1, PALETTE.ivory, 0.72 * a);
    final.rect(14, 52, 15, 1, PALETTE.waterLight, 0.62 * a);
    final.rect(20, 62, 10, 1, PALETTE.ivory, 0.52 * a);
  }

  return mirror ? final.mirrorX() : final;
}
